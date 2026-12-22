import { Router } from 'express';
import { z } from 'zod';
import { adminUpdatePriceSchema, catalogKeySchema } from '@pp/shared';
import { validate } from '../../middleware/validate.js';
import {
  getPriceHistory,
  listAdminPrices,
  listPublicPrices,
  updatePrice,
} from './pricing.service.js';

const keyParams = z.object({ key: catalogKeySchema });

/** Public: GET /pricing lists unlock fees for active subcategories. */
export const pricingRouter = Router();

pricingRouter.get('/', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ items: await listPublicPrices() });
});

/** Admin: mounted at /admin/pricing behind requireAuth + requireRole(admin). */
export const adminPricingRouter = Router();

adminPricingRouter.get('/', async (_req, res) => {
  res.json({ items: await listAdminPrices() });
});

adminPricingRouter.get('/:key/history', validate({ params: keyParams }), async (req, res) => {
  res.json(await getPriceHistory(req.validated.params.key));
});

adminPricingRouter.patch(
  '/:key',
  validate({ params: keyParams, body: adminUpdatePriceSchema }),
  async (req, res) => {
    const price = await updatePrice(req.validated.params.key, req.body, req);
    res.json({ price });
  },
);
