import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getEnv } from '../src/config/env.js';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { Listing, ListingPrivate } from '../src/modules/listings/listing.model.js';
import { adminToken, makeApp, makeOwnerEligible, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const BASICS = {
  title: 'Two bedroom flat near Kandirpar',
  description: 'Bright flat on the third floor with lift, generator and gas line. Family only.',
  rent: { amount: 15000, unit: 'month' },
  availableFrom: '2027-01-01',
  locationKey: 'chattogram.cumilla.adarsha_sadar.kandirpar',
  details: {
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1100,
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
  geo: { lat: 23.4612, lng: 91.1801 },
};

/** A small JPEG carrying GPS and owner text in its EXIF data, like a phone photo. */
const photoWithGps = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#4a8' } })
    .withExif({
      IFD0: { Copyright: 'secret-owner-name' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '23/1 27/1 40/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '91/1 10/1 48/1',
      },
    })
    .jpeg()
    .toBuffer();

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
});

const owner = async (phone = '01712345678') => {
  const o = await signUp(app, { phone, accountType: 'owner' });
  await makeOwnerEligible(o.user.id);
  return o;
};

async function draft(token, body = { subcategoryKey: 'apartment', ...BASICS }) {
  const res = await auth(request(app).post(`${API}/owner/listings`), token)
    .send(body)
    .expect(201);
  return res.body.listing;
}

async function addPhoto(token, id) {
  return auth(request(app).post(`${API}/owner/listings/${id}/photos`), token)
    .attach('photo', await photoWithGps(), { filename: 'flat.jpg', contentType: 'image/jpeg' })
    .expect(201);
}

/** Owner fills everything in and submits; admin approves. Returns the live listing. */
async function liveListing(ownerToken, adminTok) {
  const l = await draft(ownerToken);
  await addPhoto(ownerToken, l.id);
  await auth(request(app).put(`${API}/owner/listings/${l.id}/private`), ownerToken)
    .send(PRIVATE)
    .expect(200);
  const sub = await auth(
    request(app).post(`${API}/owner/listings/${l.id}/submit`),
    ownerToken,
  ).expect(200);
  await auth(request(app).post(`${API}/admin/listings/${l.id}/approve`), adminTok)
    .send({ revision: sub.body.listing.revision })
    .expect(200);
  return sub.body.listing;
}

describe('locations', () => {
  it('lists divisions, districts and Cumilla upazilas', async () => {
    const div = await request(app).get(`${API}/locations`).expect(200);
    expect(div.body.items).toHaveLength(8);
    const dist = await request(app).get(`${API}/locations?parent=chattogram`).expect(200);
    expect(dist.body.items.map((d) => d.key)).toContain('chattogram.cumilla');
    const upa = await request(app).get(`${API}/locations?parent=chattogram.cumilla`).expect(200);
    expect(upa.body.items).toHaveLength(17);
    expect(upa.body.items[0].type).toBe('upazila');
  });

  it('includes expanded built-in areas for Cumilla and Dhaka', async () => {
    const adarsha = await request(app)
      .get(`${API}/locations?parent=chattogram.cumilla.adarsha_sadar`)
      .expect(200);
    expect(adarsha.body.items.map((a) => a.key)).toContain(
      'chattogram.cumilla.adarsha_sadar.badurtola',
    );
    const dakshin = await request(app)
      .get(`${API}/locations?parent=chattogram.cumilla.sadar_dakshin`)
      .expect(200);
    expect(dakshin.body.items.map((a) => a.key)).toEqual(
      expect.arrayContaining([
        'chattogram.cumilla.sadar_dakshin.kotbari',
        'chattogram.cumilla.sadar_dakshin.cumilla_epz',
      ]),
    );
    const dhaka = await request(app).get(`${API}/locations?parent=dhaka.dhaka`).expect(200);
    expect(dhaka.body.items.map((a) => a.key)).toContain('dhaka.dhaka.dhanmondi');
  });

  it('lets admins add and hide areas, and nobody else', async () => {
    const { token } = await adminToken();
    const body = {
      parentKey: 'chattogram.cumilla.barura',
      name: { en: 'Barura Bazar', bn: 'বরুড়া বাজার' },
    };
    const res = await auth(request(app).post(`${API}/admin/locations`), token)
      .send(body)
      .expect(201);
    expect(res.body.location.key).toBe('chattogram.cumilla.barura.barura_bazar');
    await auth(request(app).post(`${API}/admin/locations`), token)
      .send(body)
      .expect(409);
    await auth(request(app).post(`${API}/admin/locations`), token)
      .send({ parentKey: 'chattogram', name: { en: 'New district' } })
      .expect(400);

    await auth(request(app).patch(`${API}/admin/locations/${res.body.location.key}`), token)
      .send({ active: false })
      .expect(200);
    const pub = await request(app)
      .get(`${API}/locations?parent=chattogram.cumilla.barura`)
      .expect(200);
    expect(pub.body.items).toHaveLength(0);

    const user = await owner();
    await auth(request(app).post(`${API}/admin/locations`), user.token)
      .send(body)
      .expect(403);
  });
});

describe('owner drafts', () => {
  it('only owners and agents can list, and only their own listings are visible to them', async () => {
    const renter = await signUp(app, { phone: '01700000001' });
    await auth(request(app).post(`${API}/owner/listings`), renter.token)
      .send({ subcategoryKey: 'apartment' })
      .expect(403);

    const a = await owner();
    const b = await owner('01700000002');
    const l = await draft(a.token);
    await auth(request(app).get(`${API}/owner/listings/${l.id}`), b.token).expect(404);
    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), b.token)
      .send({ title: 'x'.repeat(12) })
      .expect(404);
    const mine = await auth(request(app).get(`${API}/owner/listings`), b.token).expect(200);
    expect(mine.body.items).toHaveLength(0);
  });

  it('saves partial drafts but checks every value that is sent', async () => {
    const { token } = await owner();
    const l = await draft(token, { subcategoryKey: 'apartment', title: BASICS.title });
    expect(l.status).toBe('draft');
    expect(l.formVersion).toBe(1);
    expect(l.missing).toEqual(['basics', 'location', 'photos', 'contact']);

    const bad = await auth(request(app).patch(`${API}/owner/listings/${l.id}`), token)
      .send({ details: { bedrooms: 'many' } })
      .expect(400);
    expect(bad.body.error.details[0].path).toBe('details.bedrooms');

    const phone = await auth(request(app).patch(`${API}/owner/listings/${l.id}`), token)
      .send({ description: `${BASICS.description} Call ০১৭১২৩৪৫৬৭৮` })
      .expect(400);
    expect(phone.body.error.details[0].message).toMatch(/phone number/);

    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), token)
      .send({ rent: { amount: 500, unit: 'shift' } })
      .expect(400);
    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), token)
      .send({ locationKey: 'chattogram.cumilla' })
      .expect(400); // Cumilla has upazilas: one must be picked
    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), token)
      .send({ locationKey: 'dhaka.gazipur' })
      .expect(200); // districts without upazilas yet are enough
  });

  it('will not submit until everything is filled in', async () => {
    const { token } = await owner();
    const l = await draft(token);
    const res = await auth(request(app).post(`${API}/owner/listings/${l.id}/submit`), token).expect(
      400,
    );
    expect(res.body.error.details.map((d) => d.path)).toEqual(['photos', 'private']);
  });
});

describe('locked information', () => {
  it('is stored encrypted and never appears in public responses', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await liveListing(o.token, adminTok);

    const raw = await ListingPrivate.findOne({ listing: l.id }).lean();
    expect(JSON.stringify(raw)).not.toMatch(/01755512345|Kandirpar|23\.4612/);

    const pub = await request(app).get(`${API}/listings/${l.id}`).expect(200);
    const list = await request(app).get(`${API}/listings`).expect(200);
    for (const body of [pub.body, list.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toMatch(/017555|018555|House 12|Road 3|23\.461|91\.180|"owner"|01712345678/);
    }
    // Cards carry the public key specs (bedrooms, bathrooms, size), nothing else from the details.
    expect(list.body.items.find((i) => i.id === l.id).specs).toEqual({
      bedrooms: 2,
      bathrooms: 2,
      sizeSqft: 1100,
    });
    expect(pub.body.listing.locked).toEqual({
      phones: 2,
      whatsapp: true,
      address: true,
      map: true,
      nameplate: false,
    });
    expect(pub.body.listing.location.map((x) => x.name.en)).toEqual([
      'Chattogram',
      'Cumilla',
      'Cumilla Adarsha Sadar',
      'Kandirpar',
    ]);

    // The owner sees it; the admin sees it and the view is audited.
    const mine = await auth(request(app).get(`${API}/owner/listings/${l.id}`), o.token).expect(200);
    expect(mine.body.listing.private.phones[0].number).toBe('01755512345');
    const adm = await auth(request(app).get(`${API}/admin/listings/${l.id}`), adminTok).expect(200);
    expect(adm.body.listing.private.address).toBe(PRIVATE.address);
    expect(await AuditLog.countDocuments({ action: 'listing.private_viewed_by_admin' })).toBe(1);
  });

  it('needs two numbers with a WhatsApp and a pin inside Bangladesh', async () => {
    const { token } = await owner();
    const l = await draft(token);
    const put = (body) =>
      auth(request(app).put(`${API}/owner/listings/${l.id}/private`), token).send(body);
    await put({ ...PRIVATE, phones: [PRIVATE.phones[0]] }).expect(400);
    await put({
      ...PRIVATE,
      phones: PRIVATE.phones.map((p) => ({ ...p, whatsapp: false })),
    }).expect(400);
    await put({ ...PRIVATE, geo: { lat: 40.7, lng: -74 } }).expect(400);
    await put(PRIVATE).expect(200);
  });
});

describe('photos', () => {
  it('removes GPS and other metadata and keeps a thumbnail', async () => {
    const { token } = await owner();
    const l = await draft(token);
    const res = await addPhoto(token, l.id);
    const photo = res.body.listing.photos[0];
    expect(photo.url).toMatch(/^\/api\/v1\/media\/listings\/[a-f0-9]{32}\.webp$/);

    const file = path.join(getEnv().UPLOAD_DIR, 'listings', path.basename(photo.url));
    const meta = await sharp(await fs.readFile(file)).metadata();
    expect(meta.exif).toBeUndefined();
    expect((await fs.readFile(file)).toString('latin1')).not.toContain('secret-owner-name');

    const served = await request(app).get(photo.thumbUrl).expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
  });

  it('rejects files that are not photos, and can remove and reorder photos', async () => {
    const { token } = await owner();
    const l = await draft(token);
    await auth(request(app).post(`${API}/owner/listings/${l.id}/photos`), token)
      .attach('photo', Buffer.from('not an image at all'), {
        filename: 'x.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    await auth(request(app).post(`${API}/owner/listings/${l.id}/photos`), token)
      .attach('photo', Buffer.from('%PDF-1.4'), {
        filename: 'x.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    await addPhoto(token, l.id);
    const two = await addPhoto(token, l.id);
    const [p1, p2] = two.body.listing.photos;
    const re = await auth(request(app).put(`${API}/owner/listings/${l.id}/photos/order`), token)
      .send({ ids: [p2.id, p1.id] })
      .expect(200);
    expect(re.body.listing.photos.map((p) => p.id)).toEqual([p2.id, p1.id]);
    const del = await auth(
      request(app).delete(`${API}/owner/listings/${l.id}/photos/${p1.id}`),
      token,
    ).expect(200);
    expect(del.body.listing.photos).toHaveLength(1);
  });
});

describe('review', () => {
  it('keeps listings hidden until approved, and an approval is for one revision only', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await draft(o.token);
    await addPhoto(o.token, l.id);
    await auth(request(app).put(`${API}/owner/listings/${l.id}/private`), o.token)
      .send(PRIVATE)
      .expect(200);
    const sub = await auth(
      request(app).post(`${API}/owner/listings/${l.id}/submit`),
      o.token,
    ).expect(200);
    expect(sub.body.listing.status).toBe('pending');
    await request(app).get(`${API}/listings/${l.id}`).expect(404);

    const queue = await auth(
      request(app).get(`${API}/admin/listings?status=pending`),
      adminTok,
    ).expect(200);
    expect(queue.body.items.map((i) => i.id)).toEqual([l.id]);

    // The owner edits while the admin is looking: the old revision can no longer be approved.
    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), o.token)
      .send({ title: 'Two bedroom flat, Kandirpar' })
      .expect(200);
    await auth(request(app).post(`${API}/admin/listings/${l.id}/approve`), adminTok)
      .send({ revision: sub.body.listing.revision })
      .expect(409);

    const fresh = await auth(request(app).get(`${API}/admin/listings/${l.id}`), adminTok).expect(
      200,
    );
    await auth(request(app).post(`${API}/admin/listings/${l.id}/approve`), adminTok)
      .send({ revision: fresh.body.listing.revision })
      .expect(200);
    await request(app).get(`${API}/listings/${l.id}`).expect(200);
    expect(await AuditLog.countDocuments({ action: 'listing.approved' })).toBe(1);
  });

  it('sends an edited live listing back to review, but not an availability change', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await liveListing(o.token, adminTok);

    const av = await auth(request(app).patch(`${API}/owner/listings/${l.id}/availability`), o.token)
      .send({ availability: 'under_discussion' })
      .expect(200);
    expect(av.body.listing.status).toBe('published');
    const pub = await request(app).get(`${API}/listings/${l.id}`).expect(200);
    expect(pub.body.listing.availability).toBe('under_discussion');

    const ed = await auth(request(app).patch(`${API}/owner/listings/${l.id}`), o.token)
      .send({ rent: { amount: 16000, unit: 'month' } })
      .expect(200);
    expect(ed.body.listing.status).toBe('pending');
    await request(app).get(`${API}/listings/${l.id}`).expect(404);

    // A live listing must stay complete: removing the only photo is refused.
    const again = await auth(request(app).get(`${API}/owner/listings/${l.id}`), o.token);
    const photoId = again.body.listing.photos[0].id;
    await auth(
      request(app).delete(`${API}/owner/listings/${l.id}/photos/${photoId}`),
      o.token,
    ).expect(400);
  });

  it('tells the owner why a listing was rejected and lets them resubmit', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await draft(o.token);
    await addPhoto(o.token, l.id);
    await auth(request(app).put(`${API}/owner/listings/${l.id}/private`), o.token)
      .send(PRIVATE)
      .expect(200);
    const sub = await auth(
      request(app).post(`${API}/owner/listings/${l.id}/submit`),
      o.token,
    ).expect(200);
    await auth(request(app).post(`${API}/admin/listings/${l.id}/reject`), adminTok)
      .send({ revision: sub.body.listing.revision, reason: 'Photos are blurry' })
      .expect(200);
    const mine = await auth(request(app).get(`${API}/owner/listings/${l.id}`), o.token).expect(200);
    expect(mine.body.listing.status).toBe('rejected');
    expect(mine.body.listing.rejectionReason).toBe('Photos are blurry');
    await auth(request(app).post(`${API}/owner/listings/${l.id}/submit`), o.token).expect(200);
  });
});

describe('hide, restore and delete', () => {
  it('restores an unchanged listing to live, and deletes only drafts', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await liveListing(o.token, adminTok);
    await auth(request(app).delete(`${API}/owner/listings/${l.id}`), o.token).expect(409);

    await auth(request(app).post(`${API}/owner/listings/${l.id}/archive`), o.token).expect(200);
    await request(app).get(`${API}/listings/${l.id}`).expect(404);
    await auth(request(app).patch(`${API}/owner/listings/${l.id}`), o.token)
      .send({ title: BASICS.title })
      .expect(409);
    const back = await auth(
      request(app).post(`${API}/owner/listings/${l.id}/restore`),
      o.token,
    ).expect(200);
    expect(back.body.listing.status).toBe('published');

    const d = await draft(o.token);
    await addPhoto(o.token, d.id);
    await auth(request(app).delete(`${API}/owner/listings/${d.id}`), o.token).expect(204);
    expect(await Listing.countDocuments({ _id: d.id })).toBe(0);
  });
});

describe('public listings', () => {
  it('filters by place and type and hides switched-off types', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await liveListing(o.token, adminTok);

    const byPlace = await request(app)
      .get(`${API}/listings?location=chattogram.cumilla`)
      .expect(200);
    expect(byPlace.body.items.map((i) => i.id)).toEqual([l.id]);
    const elsewhere = await request(app).get(`${API}/listings?location=dhaka`).expect(200);
    expect(elsewhere.body.items).toHaveLength(0);
    const byType = await request(app).get(`${API}/listings?subcategory=shop`).expect(200);
    expect(byType.body.items).toHaveLength(0);

    await auth(request(app).patch(`${API}/admin/catalog/subcategories/apartment`), adminTok)
      .send({ active: false })
      .expect(200);
    await request(app).get(`${API}/listings/${l.id}`).expect(404);
    const all = await request(app).get(`${API}/listings`).expect(200);
    expect(all.body.items).toHaveLength(0);
  });

  it('keeps the form version a listing was made with', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const l = await draft(o.token);
    const form = await auth(
      request(app).get(`${API}/admin/catalog/subcategories/apartment`),
      adminTok,
    );
    const fields = [
      ...form.body.fields,
      {
        key: 'generator_hours',
        label: { en: 'Generator hours', bn: '' },
        type: 'number',
        required: true,
      },
    ];
    await auth(request(app).put(`${API}/admin/catalog/subcategories/apartment/form`), adminTok)
      .send({ fields, expectedVersion: 1, note: 'Add generator hours' })
      .expect(200);

    const mine = await auth(request(app).get(`${API}/owner/listings/${l.id}`), o.token).expect(200);
    expect(mine.body.listing.formVersion).toBe(1);
    expect(mine.body.listing.fields.some((f) => f.key === 'generator_hours')).toBe(false);
    const fresh = await draft(o.token, { subcategoryKey: 'apartment' });
    expect(fresh.formVersion).toBe(2);
  });

  it('supports keyword search, rent/availability/detail filters, and sorting without leaking private text', async () => {
    const o = await owner();
    const { token: adminTok } = await adminToken();
    const first = await liveListing(o.token, adminTok); // 15000, Kandirpar, 2 bed, semi_furnished, available

    const secondDraft = await draft(o.token, {
      subcategoryKey: 'apartment',
      title: 'Three bedroom luxury flat in Uttara',
      description: 'Corner family flat with rooftop garden and backup power.',
      rent: { amount: 35000, unit: 'month' },
      availableFrom: '2027-02-01',
      locationKey: 'dhaka.dhaka.uttara',
      details: {
        bedrooms: 3,
        bathrooms: 3,
        size_sqft: 1500,
        furnishing: 'furnished',
        tenant_type: 'family',
      },
    });
    await addPhoto(o.token, secondDraft.id);
    await auth(request(app).put(`${API}/owner/listings/${secondDraft.id}/private`), o.token)
      .send({
        phones: [
          { number: '01955511111', whatsapp: true },
          { number: '01655522222', whatsapp: false },
        ],
        address: 'House 99, Secret Lane 7, Uttara, Dhaka',
        geo: { lat: 23.8696, lng: 90.4001 },
      })
      .expect(200);
    const sub2 = await auth(
      request(app).post(`${API}/owner/listings/${secondDraft.id}/submit`),
      o.token,
    ).expect(200);
    await auth(request(app).post(`${API}/admin/listings/${secondDraft.id}/approve`), adminTok)
      .send({ revision: sub2.body.listing.revision })
      .expect(200);
    await auth(request(app).patch(`${API}/owner/listings/${secondDraft.id}/availability`), o.token)
      .send({ availability: 'under_discussion' })
      .expect(200);

    // Keyword search matches title/description, never private address/phone.
    const byKeyword = await request(app).get(`${API}/listings?q=rooftop`).expect(200);
    expect(byKeyword.body.items.map((i) => i.id)).toEqual([secondDraft.id]);
    const byPrivate = await request(app).get(`${API}/listings?q=Secret%20Lane`).expect(200);
    expect(byPrivate.body.items).toHaveLength(0);
    const byPhone = await request(app).get(`${API}/listings?q=01955511111`).expect(200);
    expect(byPhone.body.items).toHaveLength(0);

    // Rent range and invalid rent range.
    const byRent = await request(app)
      .get(`${API}/listings?minRent=20000&maxRent=40000`)
      .expect(200);
    expect(byRent.body.items.map((i) => i.id)).toEqual([secondDraft.id]);
    await request(app).get(`${API}/listings?minRent=40000&maxRent=20000`).expect(400);

    // Availability, bedrooms, furnishing filters.
    const byAvail = await request(app)
      .get(`${API}/listings?availability=under_discussion`)
      .expect(200);
    expect(byAvail.body.items.map((i) => i.id)).toEqual([secondDraft.id]);
    const byBeds = await request(app).get(`${API}/listings?bedrooms=3`).expect(200);
    expect(byBeds.body.items.map((i) => i.id)).toEqual([secondDraft.id]);
    const byFurn = await request(app).get(`${API}/listings?furnishing=semi_furnished`).expect(200);
    expect(byFurn.body.items.map((i) => i.id)).toEqual([first.id]);

    // Sorting.
    const asc = await request(app).get(`${API}/listings?sort=rent_asc`).expect(200);
    expect(asc.body.items.map((i) => i.id)).toEqual([first.id, secondDraft.id]);
    const desc = await request(app).get(`${API}/listings?sort=rent_desc`).expect(200);
    expect(desc.body.items.map((i) => i.id)).toEqual([secondDraft.id, first.id]);
  });
});
