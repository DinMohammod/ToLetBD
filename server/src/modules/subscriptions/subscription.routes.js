import { Router } from 'express';
import { z } from 'zod';
import {
  SUBSCRIPTION_PLAN_SLUGS,
  adminCreditRefundSchema,
  adminUpdatePlanSchema,
  autoRenewSchema,
  subscribeSchema,
} from '@pp/shared';
import { SEEKER_ONLY_MESSAGES, requireAuth, requireSeeker } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as adminSvc from './subscription.admin.service.js';
import * as svc from './subscription.service.js';

const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Mounted at /api/v1/subscriptions */
export const subscriptionsRouter = Router();

// Public: plans and the unlock price of every property type.
subscriptionsRouter.get('/plans', async (_req, res) => {
  res.json(await svc.listPlans());
});

subscriptionsRouter.get('/me', requireAuth, noStore, async (req, res) => {
  res.json(await svc.getMySubscription(req.user));
});

subscriptionsRouter.post(
  '/subscribe',
  requireAuth,
  requireSeeker(SEEKER_ONLY_MESSAGES.packs),
  validate({ body: subscribeSchema }),
  async (req, res) => {
    res.status(201).json(await svc.startSubscription(req.user, req.body, req));
  },
);

subscriptionsRouter.patch(
  '/auto-renew',
  requireAuth,
  validate({ body: autoRenewSchema }),
  async (req, res) => {
    res.json(await svc.setAutoRenew(req.user, req.body, req));
  },
);

/** POST /api/v1/listings/:id/unlock: credit unlock, or "already unlocked", or "needs payment". */
export const listingUnlockRouter = Router({ mergeParams: true });
listingUnlockRouter.post(
  '/',
  requireAuth,
  requireSeeker(SEEKER_ONLY_MESSAGES.unlock),
  noStore,
  validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') }) }),
  async (req, res) => {
    res.json(await svc.unlockListing(req.user, req.validated.params.id, req));
  },
);

/** Mounted at /api/v1/admin/credit-refund (the admin router requires the admin role). */
export const adminCreditRefundRouter = Router();
adminCreditRefundRouter.post('/', validate({ body: adminCreditRefundSchema }), async (req, res) => {
  res.json(await svc.refundCredit(req.body, req));
});

/** Mounted at /api/v1/admin/subscriptions (the admin router requires the admin role). */
export const adminSubscriptionsRouter = Router();
adminSubscriptionsRouter.use(noStore);

adminSubscriptionsRouter.get('/plans', async (_req, res) => {
  res.json({ plans: await adminSvc.adminListPlans() });
});

adminSubscriptionsRouter.patch(
  '/plans/:slug',
  validate({
    params: z.object({ slug: z.enum(SUBSCRIPTION_PLAN_SLUGS) }),
    body: adminUpdatePlanSchema,
  }),
  async (req, res) => {
    res.json({ plan: await adminSvc.adminUpdatePlan(req.validated.params.slug, req.body, req) });
  },
);

adminSubscriptionsRouter.get('/stats', async (_req, res) => {
  res.json(await adminSvc.adminSubscriptionStats());
});

adminSubscriptionsRouter.get(
  '/users/:id/credit',
  validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') }) }),
  async (req, res) => {
    res.json(await adminSvc.adminUserCredit(req.validated.params.id));
  },
);
