import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_UNLOCK_PRICES } from '@pp/shared';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { ensureCatalogSeeded } from '../src/modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from '../src/modules/locations/location.service.js';
import { ensurePricingSeeded } from '../src/modules/pricing/pricing.service.js';
import { adminToken, makeApp, signUp } from './helpers.js';

const API = '/api/v1';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

let app;
beforeEach(async () => {
  app = makeApp();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
});

describe('pricing', () => {
  it('seeds all 16 subcategory default prices idempotently and exposes them publicly', async () => {
    const res = await request(app).get(`${API}/pricing`).expect(200);
    expect(res.body.items).toHaveLength(16);
    const apartment = res.body.items.find((i) => i.subcategoryKey === 'apartment');
    expect(apartment.amountBdt).toBe(DEFAULT_UNLOCK_PRICES.apartment);
    expect(apartment.currency).toBe('BDT');
    expect(apartment.version).toBe(1);

    // Re-seeding adds nothing.
    expect(await ensurePricingSeeded()).toBe(0);
  });

  it('blocks non-admins from admin pricing endpoints', async () => {
    const user = await signUp(app, { phone: '01700000099' });
    await auth(request(app).get(`${API}/admin/pricing`), user.token).expect(403);
    await auth(request(app).patch(`${API}/admin/pricing/apartment`), user.token)
      .send({ amountBdt: 75, expectedVersion: 1, note: 'Attempted edit' })
      .expect(403);
  });

  it('lets admins update prices with versioning, history, audit log and optimistic locking', async () => {
    const { token } = await adminToken();
    const updated = await auth(request(app).patch(`${API}/admin/pricing/apartment`), token)
      .send({ amountBdt: 75, expectedVersion: 1, note: 'Launch pricing update' })
      .expect(200);
    expect(updated.body.price.amountBdt).toBe(75);
    expect(updated.body.price.version).toBe(2);

    // Re-seeding never overwrites admin changes.
    await ensurePricingSeeded();
    const pub = await request(app).get(`${API}/pricing`).expect(200);
    expect(pub.body.items.find((i) => i.subcategoryKey === 'apartment').amountBdt).toBe(75);

    // Stale expectedVersion is rejected with 409.
    await auth(request(app).patch(`${API}/admin/pricing/apartment`), token)
      .send({ amountBdt: 90, expectedVersion: 1, note: 'Stale edit' })
      .expect(409);

    // Unchanged amount is rejected with 400.
    await auth(request(app).patch(`${API}/admin/pricing/apartment`), token)
      .send({ amountBdt: 75, expectedVersion: 2, note: 'Same price' })
      .expect(400);

    // History and audit log record the change.
    const hist = await auth(
      request(app).get(`${API}/admin/pricing/apartment/history`),
      token,
    ).expect(200);
    expect(hist.body.history).toHaveLength(2);
    expect(hist.body.history[0].amountBdt).toBe(75);
    expect(await AuditLog.countDocuments({ action: 'pricing.updated' })).toBe(1);
  });
});
