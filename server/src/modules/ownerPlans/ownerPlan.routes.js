import { Router } from 'express';
import { z } from 'zod';
import {
  OWNER_PLAN_SLUGS,
  ROLES,
  adminOwnerSubsQuerySchema,
  adminUpdateOwnerPlanSchema,
  featureListingSchema,
  ownerSubscribeSchema,
} from '@pp/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as admin from './ownerPlan.admin.service.js';
import * as svc from './ownerPlan.service.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');
const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Owners and agents: mounted at /api/v1/owner/subscription */
export const ownerSubscriptionRouter = Router();
ownerSubscriptionRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT), noStore);

ownerSubscriptionRouter.get('/plans', async (_req, res) => {
  res.json(await svc.listOwnerPlans());
});
ownerSubscriptionRouter.get('/me', async (req, res) => {
  res.json(await svc.getMyOwnerPlan(req.user));
});
ownerSubscriptionRouter.post(
  '/subscribe',
  validate({ body: ownerSubscribeSchema }),
  async (req, res) => {
    res.status(201).json(await svc.subscribeOwner(req.user, req.body, req));
  },
);
ownerSubscriptionRouter.post(
  '/downgrade',
  validate({ body: ownerSubscribeSchema }),
  async (req, res) => {
    res.json(await svc.scheduleDowngrade(req.user, req.body, req));
  },
);
ownerSubscriptionRouter.post('/cancel', async (req, res) => {
  res.json(await svc.cancelOwnerPlan(req.user, req));
});

/** POST /api/v1/owner/listings/:id/feature (mounted before the owner listings router). */
export const featureListingRouter = Router({ mergeParams: true });
featureListingRouter.post(
  '/',
  requireAuth,
  requireRole(ROLES.OWNER, ROLES.AGENT),
  validate({ params: z.object({ id: objectId }), body: featureListingSchema }),
  async (req, res) => {
    res.status(201).json(await svc.startFeatured(req.user, req.validated.params.id, req.body, req));
  },
);

/** Admin: mounted at /api/v1/admin/owner-subscriptions (admin role required by the admin router). */
export const adminOwnerSubscriptionsRouter = Router();
adminOwnerSubscriptionsRouter.use(noStore);

adminOwnerSubscriptionsRouter.get('/overview', async (_req, res) => {
  res.json(await admin.ownerPlansOverview());
});
adminOwnerSubscriptionsRouter.get(
  '/transactions',
  validate({
    query: z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  }),
  async (req, res) => {
    res.json(await admin.listOwnerSubTransactions(req.validated.query));
  },
);
adminOwnerSubscriptionsRouter.get('/plans', async (_req, res) => {
  res.json({ plans: await admin.adminListOwnerPlans() });
});
adminOwnerSubscriptionsRouter.patch(
  '/plans/:slug',
  validate({
    params: z.object({ slug: z.enum(OWNER_PLAN_SLUGS) }),
    body: adminUpdateOwnerPlanSchema,
  }),
  async (req, res) => {
    res.json({ plan: await admin.adminUpdateOwnerPlan(req.validated.params.slug, req.body, req) });
  },
);
adminOwnerSubscriptionsRouter.get(
  '/',
  validate({ query: adminOwnerSubsQuerySchema }),
  async (req, res) => {
    res.json(await admin.listOwnerSubscriptions(req.validated.query));
  },
);
adminOwnerSubscriptionsRouter.post(
  '/:id/cancel',
  validate({
    params: z.object({ id: objectId }),
    body: z.object({ reason: z.string().trim().max(200).optional() }).strict(),
  }),
  async (req, res) => {
    res.json(await admin.adminCancelOwnerSubscription(req.validated.params.id, req.body, req));
  },
);
