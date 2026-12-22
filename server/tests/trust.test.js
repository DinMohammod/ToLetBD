import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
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
    expect(c.attachmentUrl).toMatch(/^\/api\/v1\/media\/complaints\/[a-f0-9]{32}\.webp$/);
    expect(c.listingId).toBeNull();

    // Attachment is served as WebP.
    const imgRes = await request(app).get(c.attachmentUrl).expect(200);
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
