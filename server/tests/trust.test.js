import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from '../src/config/env.js';
import { PrivateDocument } from '../src/lib/storage/privateDocument.model.js';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { Complaint } from '../src/modules/trust/trust.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  subcategoryKey: 'apartment',
  title: 'Verified test flat near Kandirpar',
  description: 'Bright corner flat with lift, generator backup and gas line.',
  rent: { amount: 16000, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1150,
    furnishing: 'semi_furnished',
    tenant_type: 'family',
  },
};

const PRIVATE = {
  phones: [
    { number: '01755512345', whatsapp: true },
    { number: '01855598765', whatsapp: false },
  ],
  address: 'House 12, Road 3, Kandirpar, Cumilla',
  geo: { lat: 23.4618, lng: 91.1806 },
};

const tinyPhoto = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#0f766e' } })
    .jpeg()
    .toBuffer();

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
});

async function createPublishedListing(ownerTok, adminTok) {
  const created = await auth(request(app).post(`${API}/owner/listings`), ownerTok)
    .send(BASICS)
    .expect(201);
  const id = created.body.listing.id;
  await auth(request(app).post(`${API}/owner/listings/${id}/photos`), ownerTok)
    .attach('photo', await tinyPhoto(), { filename: 'flat.jpg', contentType: 'image/jpeg' })
    .expect(201);
  await auth(request(app).put(`${API}/owner/listings/${id}/private`), ownerTok)
    .send(PRIVATE)
    .expect(200);
  const sub = await auth(request(app).post(`${API}/owner/listings/${id}/submit`), ownerTok).expect(
    200,
  );
  await auth(request(app).post(`${API}/admin/listings/${id}/approve`), adminTok)
    .send({ revision: sub.body.listing.revision })
    .expect(200);
  return id;
}

describe('verification and complaints (M9)', () => {
  it('does not grant a verification badge from phone verification alone, and grants it after admin approval', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();

    // Phone-verified owner starts unverified and cannot create a listing yet.
    const initialOwner = await auth(request(app).get(`${API}/owner/verifications`), o.token).expect(
      200,
    );
    expect(initialOwner.body.accountLevel).toBe('none');
    await auth(request(app).post(`${API}/owner/listings`), o.token)
      .send(BASICS)
      .expect(403);

    // Once eligible (numbers + approved identity), owner can create a listing and upgrade it to ownership-verified.
    await makeOwnerEligible(o.user.id, { verificationLevel: 'identity' });
    const id = await createPublishedListing(o.token, adminTok);

    // Non-admins blocked from admin trust routes.
    await auth(request(app).get(`${API}/admin/trust/verifications`), renter.token).expect(403);
    await auth(request(app).get(`${API}/admin/trust/verifications`), o.token).expect(403);

    // Owner submits listing ownership verification request.
    const submitted = await auth(request(app).post(`${API}/owner/verifications`), o.token)
      .send({
        targetType: 'listing',
        listingId: id,
        requestedLevel: 'ownership',
        note: 'Holding tax receipt and electricity bill are ready for review.',
      })
      .expect(201);
    const reqId = submitted.body.verification.id;

    // Duplicate pending request blocked.
    await auth(request(app).post(`${API}/owner/verifications`), o.token)
      .send({
        targetType: 'listing',
        listingId: id,
        requestedLevel: 'ownership',
        note: 'Submitting a duplicate request while pending.',
      })
      .expect(409);

    // Admin approves request.
    const reviewed = await auth(
      request(app).post(`${API}/admin/trust/verifications/${reqId}/review`),
      adminTok,
    )
      .send({ action: 'approve', note: 'Ownership documents matched.' })
      .expect(200);
    expect(reviewed.body.verification.status).toBe('approved');

    // Public listing now displays verified status.
    const pub = await request(app).get(`${API}/listings/${id}`).expect(200);
    expect(pub.body.listing.verified).toBe(true);
    expect(pub.body.listing.verificationLevel).toBe('ownership');

    // Double review blocked.
    await auth(request(app).post(`${API}/admin/trust/verifications/${reqId}/review`), adminTok)
      .send({ action: 'reject', note: 'Should not allow second review.' })
      .expect(409);

    expect(await AuditLog.countDocuments({ action: 'verification.submitted' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'verification.reviewed' })).toBe(1);
  });

  it('handles complaints, blocks own-listing and duplicate open reports, and allows admin to archive a listing', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    await makeOwnerEligible(o.user.id);
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const id = await createPublishedListing(o.token, adminTok);

    // Owner cannot report their own listing.
    await auth(request(app).post(`${API}/complaints/listing/${id}`), o.token)
      .send({
        reason: 'misleading_info',
        details: 'Trying to report my own listing should be blocked.',
      })
      .expect(400);

    // Non-admins blocked from admin complaints routes.
    await auth(request(app).get(`${API}/admin/trust/complaints`), renter.token).expect(403);

    // Renter files complaint.
    const filed = await auth(request(app).post(`${API}/complaints/listing/${id}`), renter.token)
      .send({
        reason: 'fraud_suspected',
        details: 'Owner asked for advance payment before allowing a visit.',
      })
      .expect(201);
    const complaintId = filed.body.complaint.id;

    // Duplicate open complaint blocked.
    await auth(request(app).post(`${API}/complaints/listing/${id}`), renter.token)
      .send({
        reason: 'fraud_suspected',
        details: 'Submitting another complaint while the first is still open.',
      })
      .expect(409);

    // Reporter sees it in /complaints/my.
    const mine = await auth(request(app).get(`${API}/complaints/my`), renter.token).expect(200);
    expect(mine.body.items).toHaveLength(1);

    // Admin resolves and hides listing.
    const resolved = await auth(
      request(app).post(`${API}/admin/trust/complaints/${complaintId}/update`),
      adminTok,
    )
      .send({
        status: 'resolved',
        resolutionNote: 'Verified complaint and hid listing from public view.',
        archiveListing: true,
      })
      .expect(200);
    expect(resolved.body.complaint.status).toBe('resolved');

    // Listing is now archived and hidden publicly.
    await request(app).get(`${API}/listings/${id}`).expect(404);
    expect(await AuditLog.countDocuments({ action: 'complaint.filed' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'complaint.updated' })).toBe(1);
  });

  it('supports general complaints with screenshot attachments, role tracking, and admin filtering', async () => {
    const o = await signUp(app, { phone: '01712345678', accountType: 'owner' });
    const renter = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();

    // Owner submits a general payment complaint with screenshot attachment.
    const created = await auth(request(app).post(`${API}/complaints`), o.token)
      .field('reason', 'payment_issue')
      .field('subject', 'Unlock fee charged twice')
      .field('details', 'Payment deducted twice while unlocking a listing contact.')
      .attach('attachment', await tinyPhoto(), {
        filename: 'receipt.jpg',
        contentType: 'image/jpeg',
      })
      .expect(201);

    const c = created.body.complaint;
    expect(c.reporterRole).toBe('owner');
    expect(c.subject).toBe('Unlock fee charged twice');
    // No file address is ever sent out: the screenshot is private.
    expect(c.hasAttachment).toBe(true);
    expect(c).not.toHaveProperty('attachmentUrl');
    expect(c.listingId).toBeNull();

    // The reporter can view it through the checked endpoint.
    const imgRes = await auth(
      request(app).get(`${API}/complaints/${c.id}/attachment`),
      o.token,
    ).expect(200);
    expect(imgRes.headers['content-type']).toMatch(/^image\/webp/);

    // Renter submits a different category complaint.
    await auth(request(app).post(`${API}/complaints`), renter.token)
      .send({
        reason: 'technical_bug',
        subject: 'Filter reset issue',
        details: 'Area filter clears unexpectedly when sorting by lowest rent.',
      })
      .expect(201);

    // Owner sees only their own complaint in /complaints/my.
    const mine = await auth(request(app).get(`${API}/complaints/my`), o.token).expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].id).toBe(c.id);

    // Admin filters by reporterRole + reason + status.
    const filtered = await auth(
      request(app).get(
        `${API}/admin/trust/complaints?status=open&reporterRole=owner&reason=payment_issue`,
      ),
      adminTok,
    ).expect(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].id).toBe(c.id);

    // Admin resolves general complaint with reply (no listing needed).
    const resolved = await auth(
      request(app).post(`${API}/admin/trust/complaints/${c.id}/update`),
      adminTok,
    )
      .send({
        status: 'resolved',
        resolutionNote: 'Refunded the duplicate transaction and confirmed receipt.',
      })
      .expect(200);
    expect(resolved.body.complaint.status).toBe('resolved');
    expect(resolved.body.complaint.resolutionNote).toContain('Refunded');
  });
});

describe('complaint screenshots are private', () => {
  async function fileWithScreenshot(tok) {
    const res = await auth(request(app).post(`${API}/complaints`), tok)
      .field('reason', 'payment_issue')
      .field('subject', 'Charged twice')
      .field('details', 'The unlock fee was taken twice from my bKash account.')
      .attach('attachment', await tinyPhoto(), { filename: 'r.jpg', contentType: 'image/jpeg' })
      .expect(201);
    return res.body.complaint;
  }
  const attachmentOf = (id, tok) =>
    auth(request(app).get(`${API}/complaints/${id}/attachment`), tok);
  const adminAttachmentOf = (id, tok) =>
    auth(request(app).get(`${API}/admin/complaints/${id}/attachment`), tok);

  it('stores the screenshot encrypted, with no public address', async () => {
    const r = await signUp(app, { phone: '01812345678' });
    const c = await fileWithScreenshot(r.token);
    expect(c).toMatchObject({ hasAttachment: true });
    expect(JSON.stringify(c)).not.toMatch(/media|\.webp|storageKey/i);

    const stored = await Complaint.findById(c.id)
      .select('+attachmentStorageKey attachmentUrl')
      .lean();
    expect(stored.attachmentUrl).toBeNull();
    const doc = await PrivateDocument.findById(stored.attachmentStorageKey).lean();
    // Encrypted text, not a readable WebP (base64 of "RIFF" is "UklGR").
    expect(doc.data).not.toMatch(/^UklGR/);
    await expect(fs.access(path.join(getEnv().UPLOAD_DIR, 'complaints'))).rejects.toThrow();
  });

  it('lets only the reporter and admins view it', async () => {
    const r = await signUp(app, { phone: '01812345678' });
    const other = await signUp(app, { phone: '01912345678', accountType: 'owner' });
    const { token: adminTok } = await adminToken();
    const c = await fileWithScreenshot(r.token);

    const own = await attachmentOf(c.id, r.token).expect(200);
    expect(own.headers['content-type']).toMatch(/^image\/webp/);
    expect(own.headers['cache-control']).toBe('private, no-store');
    expect(own.headers['x-content-type-options']).toBe('nosniff');

    await attachmentOf(c.id, other.token).expect(404);
    await request(app).get(`${API}/complaints/${c.id}/attachment`).expect(401);
    await adminAttachmentOf(c.id, r.token).expect(403);

    const before = await AuditLog.countDocuments({ action: 'complaint.attachment_viewed' });
    await adminAttachmentOf(c.id, adminTok).expect(200);
    expect(await AuditLog.countDocuments({ action: 'complaint.attachment_viewed' })).toBe(
      before + 1,
    );
  });

  it('serves nothing for complaints without a screenshot or with an old public one', async () => {
    const r = await signUp(app, { phone: '01812345678' });
    const { token: adminTok } = await adminToken();
    const plain = await auth(request(app).post(`${API}/complaints`), r.token)
      .send({
        reason: 'technical_bug',
        subject: 'Filter bug',
        details: 'The area filter resets itself.',
      })
      .expect(201);
    expect(plain.body.complaint.hasAttachment).toBe(false);
    await attachmentOf(plain.body.complaint.id, r.token).expect(404);
    await adminAttachmentOf(plain.body.complaint.id, adminTok).expect(404);

    // A complaint from before private storage: it points at an old public file.
    const legacy = await Complaint.create({
      reporter: r.user.id,
      reason: 'payment_issue',
      subject: 'Old one',
      details: 'Filed before attachments were private.',
      attachmentUrl: '/api/v1/media/complaints/0123456789abcdef0123456789abcdef.webp',
      attachmentStorageKey: '0123456789abcdef0123456789abcdef',
    });
    await attachmentOf(legacy._id.toString(), r.token).expect(404);
    await adminAttachmentOf(legacy._id.toString(), adminTok).expect(404);
  });

  it('never serves the old public folder, while avatars still load', async () => {
    const dir = path.join(getEnv().UPLOAD_DIR, 'complaints');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'leftover.webp'), await tinyPhoto());
    await request(app).get(`${API}/media/complaints/leftover.webp`).expect(404);
    await fs.rm(dir, { recursive: true, force: true });

    const r = await signUp(app, { phone: '01812345678' });
    const avatar = await auth(request(app).post(`${API}/users/me/avatar`), r.token)
      .attach('avatar', await tinyPhoto(), { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(200);
    await request(app).get(avatar.body.user.avatarUrl).expect(200);
  });
});
