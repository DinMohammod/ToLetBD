import { Router } from 'express';
import { z } from 'zod';
import { CATEGORY_PACK_SLUGS, adminUpdatePackSchema, buyPackSchema } from '@pp/shared';
import { SEEKER_ONLY_MESSAGES, requireAuth, requireSeeker } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './categoryPack.service.js';

const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Seekers: mounted at /api/v1/user */
export const userPacksRouter = Router();

// Public: packs on sale, grouped by category.
userPacksRouter.get('/subscriptions/plans', async (_req, res) => {
  res.json(await svc.listPackPlans());
});

userPacksRouter.post(
  '/subscriptions/subscribe',
  requireAuth,
  requireSeeker(SEEKER_ONLY_MESSAGES.packs),
  validate({ body: buyPackSchema }),
  async (req, res) => {
    res.status(201).json(await svc.buyPack(req.user, req.body, req));
  },
);

// The signed-in user's own packs and unlocks only.
userPacksRouter.get('/dashboard', requireAuth, noStore, async (req, res) => {
  res.json(await svc.getUserDashboard(req.user));
});

/** Admin: mounted at /api/v1/admin/category-packs (the admin router requires the admin role). */
export const adminCategoryPacksRouter = Router();
adminCategoryPacksRouter.use(noStore);
adminCategoryPacksRouter.get('/', async (_req, res) => {
  res.json({ packs: await svc.adminListPacks() });
});
adminCategoryPacksRouter.patch(
  '/:slug',
  validate({
    params: z.object({ slug: z.enum(CATEGORY_PACK_SLUGS) }),
    body: adminUpdatePackSchema,
  }),
  async (req, res) => {
    res.json({ pack: await svc.adminUpdatePack(req.validated.params.slug, req.body, req) });
  },
);
