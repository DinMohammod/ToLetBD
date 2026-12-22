import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { FormVersion, Subcategory } from '../src/modules/catalog/catalog.model.js';
import {
  ensureCatalogSeeded,
  validateListingDetails,
} from '../src/modules/catalog/catalog.service.js';
import { adminToken, makeApp, signUp } from './helpers.js';

const admin = (req, token) => req.set('Authorization', `Bearer ${token}`);

beforeEach(async () => {
  await ensureCatalogSeeded();
});

async function currentApartmentForm(app, token) {
  const res = await admin(request(app).get('/api/v1/admin/catalog/subcategories/apartment'), token);
  return res.body;
}

describe('seeding', () => {
  it('adds all built-in subcategories once, with form version 1', async () => {
    expect(await Subcategory.countDocuments()).toBe(16);
    expect(await FormVersion.countDocuments({ version: 1 })).toBe(16);
    expect(await ensureCatalogSeeded()).toBe(0); // second run adds nothing
    expect(await Subcategory.countDocuments()).toBe(16);
  });

  it('does not overwrite admin changes on restart', async () => {
    await Subcategory.updateOne({ key: 'shop' }, { $set: { active: false } });
    await ensureCatalogSeeded();
    expect((await Subcategory.findOne({ key: 'shop' })).active).toBe(false);
  });
});

describe('public catalog', () => {
  it('lists categories with their subcategories and no form fields', async () => {
    const res = await request(makeApp()).get('/api/v1/catalog').expect(200);
    expect(res.headers['cache-control']).toContain('max-age=60');
    const { categories } = res.body;
    expect(categories.map((c) => c.key)).toEqual([
      'residential',
      'commercial',
      'event',
      'billboard',
    ]);
    expect(categories.flatMap((c) => c.subcategories)).toHaveLength(16);
    expect(categories[0].subcategories[0]).toEqual({
      key: 'family_house',
      categoryKey: 'residential',
      name: { en: 'Family House', bn: 'ফ্যামিলি বাসা' },
      icon: 'house',
      order: 0,
      priceUnits: ['month'],
    });
    expect(JSON.stringify(res.body)).not.toContain('"fields"');
  });

  it('returns a subcategory form with its version', async () => {
    const res = await request(makeApp()).get('/api/v1/catalog/apartment/form').expect(200);
    expect(res.body.version).toBe(1);
    expect(res.body.fields.map((f) => f.key)).toContain('bedrooms');
    expect(res.body.subcategory.active).toBeUndefined();
  });

  it('hides switched-off subcategories and categories', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    await admin(request(app).patch('/api/v1/admin/catalog/subcategories/shop'), token)
      .send({ active: false })
      .expect(200);
    await admin(request(app).patch('/api/v1/admin/catalog/categories/billboard'), token)
      .send({ active: false })
      .expect(200);

    const res = await request(app).get('/api/v1/catalog').expect(200);
    const keys = res.body.categories.flatMap((c) => c.subcategories.map((s) => s.key));
    expect(keys).not.toContain('shop');
    expect(res.body.categories.map((c) => c.key)).not.toContain('billboard');
    await request(app).get('/api/v1/catalog/shop/form').expect(404);
    await request(app).get('/api/v1/catalog/digital_billboard/form').expect(404);

    // Admins still see everything.
    const all = await admin(request(app).get('/api/v1/admin/catalog'), token).expect(200);
    expect(all.body.categories).toHaveLength(4);
  });

  it('returns 404 for unknown or malformed keys', async () => {
    const app = makeApp();
    await request(app).get('/api/v1/catalog/castle/form').expect(404);
    await request(app).get('/api/v1/catalog/BAD-KEY/form').expect(400);
  });
});

describe('admin catalog access', () => {
  it('is admin only', async () => {
    const app = makeApp();
    const { token } = await signUp(app);
    await request(app).get('/api/v1/admin/catalog').expect(401);
    await admin(request(app).get('/api/v1/admin/catalog'), token).expect(403);
    await admin(request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'), token)
      .send({})
      .expect(403);
  });
});

describe('editing a form', () => {
  it('saves a new version, keeps the old one, and records it in the audit log', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const form = await currentApartmentForm(app, token);
    const fields = [
      ...form.fields,
      {
        key: 'generator_hours',
        label: { en: 'Generator backup hours', bn: 'জেনারেটর ব্যাকআপ ঘণ্টা' },
        type: 'number',
        min: 0,
        max: 24,
        locked: true, // admins cannot lock fields: the server ignores this
      },
    ];
    const res = await admin(
      request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'),
      token,
    )
      .send({ fields, expectedVersion: 1, note: 'Add generator hours' })
      .expect(200);
    expect(res.body.version).toBe(2);
    expect(res.body.fields.find((f) => f.key === 'generator_hours').locked).toBe(false);

    const versions = await admin(
      request(app).get('/api/v1/admin/catalog/subcategories/apartment/versions'),
      token,
    ).expect(200);
    expect(versions.body.items.map((v) => v.version)).toEqual([2, 1]);

    const v1 = await admin(
      request(app).get('/api/v1/admin/catalog/subcategories/apartment/versions/1'),
      token,
    ).expect(200);
    expect(v1.body.version.fields.map((f) => f.key)).not.toContain('generator_hours');

    const log = await AuditLog.findOne({ action: 'catalog.form_updated' }).lean();
    expect(log.meta).toMatchObject({ fromVersion: 1, toVersion: 2, added: ['generator_hours'] });
  });

  it('refuses a stale version so two admins cannot overwrite each other', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const form = await currentApartmentForm(app, token);
    const relabeled = form.fields.map((f) =>
      f.key === 'balconies' ? { ...f, label: { en: 'Balcony count', bn: 'বারান্দা সংখ্যা' } } : f,
    );
    const put = () =>
      admin(request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'), token);
    await put().send({ fields: relabeled, expectedVersion: 1, note: 'Relabel' }).expect(200);
    const res = await put()
      .send({ fields: form.fields, expectedVersion: 1, note: 'Old copy' })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('protects built-in fields: no removing, no type change, must stay required', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const form = await currentApartmentForm(app, token);
    const put = (fields) =>
      admin(request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'), token).send({
        fields,
        expectedVersion: 1,
        note: 'Try it',
      });

    const withoutBedrooms = form.fields.filter((f) => f.key !== 'bedrooms');
    const removed = await put(withoutBedrooms).expect(400);
    expect(removed.body.error.details[0].message).toMatch(/cannot be removed/);

    const optional = form.fields.map((f) => (f.key === 'bedrooms' ? { ...f, required: false } : f));
    await put(optional).expect(400);

    const asText = form.fields.map((f) =>
      f.key === 'size_sqft'
        ? { ...f, type: 'text', min: undefined, max: undefined, unit: undefined }
        : f,
    );
    await put(JSON.parse(JSON.stringify(asText))).expect(400);

    // Relabeling a built-in field is fine.
    const relabeled = form.fields.map((f) =>
      f.key === 'bedrooms' ? { ...f, label: { en: 'Bedrooms (total)', bn: 'মোট শোবার ঘর' } } : f,
    );
    await put(relabeled).expect(200);
  });

  it('never accepts a field for restricted information', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const form = await currentApartmentForm(app, token);
    const put = (field) =>
      admin(request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'), token).send({
        fields: [...form.fields, field],
        expectedVersion: 1,
        note: 'Add a field',
      });
    await put({ key: 'owner_phone', label: { en: 'Number' }, type: 'text' }).expect(400);
    await put({ key: 'landmark', label: { en: 'Exact address' }, type: 'text' }).expect(400);
    await put({
      key: 'landmark',
      label: { en: 'Landmark', bn: 'বাসার ঠিকানা' },
      type: 'text',
    }).expect(400);
    expect((await Subcategory.findOne({ key: 'apartment' })).currentVersion).toBe(1);
  });

  it('rejects a save with no changes', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const form = await currentApartmentForm(app, token);
    await admin(request(app).put('/api/v1/admin/catalog/subcategories/apartment/form'), token)
      .send({ fields: form.fields, expectedVersion: 1, note: 'Nothing' })
      .expect(400);
  });

  it('updates price units and audits the change', async () => {
    const app = makeApp();
    const { token } = await adminToken();
    const res = await admin(
      request(app).patch('/api/v1/admin/catalog/subcategories/community_center'),
      token,
    )
      .send({ priceUnits: ['day'] })
      .expect(200);
    expect(res.body.subcategory.priceUnits).toEqual(['day']);
    await admin(request(app).patch('/api/v1/admin/catalog/subcategories/community_center'), token)
      .send({ priceUnits: ['year'] })
      .expect(400);
    expect(await AuditLog.countDocuments({ action: 'catalog.subcategory_updated' })).toBe(1);
  });
});

describe('form versions', () => {
  it('cannot be edited or deleted', async () => {
    await expect(FormVersion.updateOne({ version: 1 }, { note: 'x' })).rejects.toThrow(/immutable/);
    await expect(FormVersion.deleteMany({})).rejects.toThrow(/immutable/);
  });
});

describe('validating listing details', () => {
  it('checks details against the form version the listing used', async () => {
    const details = await validateListingDetails('mess_hostel', 1, {
      gender: 'female',
      total_seats: '40',
      available_seats: '5',
      meal_system: 'included',
      facilities: ['wifi'],
      house_rules: '',
    });
    expect(details).toEqual({
      gender: 'female',
      total_seats: 40,
      available_seats: 5,
      meal_system: 'included',
      facilities: ['wifi'],
    });

    await expect(
      validateListingDetails('mess_hostel', 1, { gender: 'female', owner_phone: '017' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(validateListingDetails('mess_hostel', 9, {})).rejects.toMatchObject({
      status: 404,
    });
  });
});
