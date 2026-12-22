import { Router } from 'express';
import mongoose from 'mongoose';
import {
  ROLES,
  USER_STATUS,
  adminAuditQuerySchema,
  adminListUsersQuerySchema,
  adminUpdateRolesSchema,
  adminUpdateStatusSchema,
} from '@pp/shared';
import { badRequest, notFound } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AuditLog } from '../audit/audit.model.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import { revokeAllSessions } from '../auth/session.service.js';
import { User } from '../users/user.model.js';
import { adminCatalogRouter } from '../catalog/catalog.routes.js';
import { adminLocationsRouter } from '../locations/location.routes.js';
import { adminListingsRouter, adminOwnersRouter } from '../listings/listing.routes.js';
import { countListingsByOwner } from '../listings/listing.service.js';
import { adminOwnerSubscriptionsRouter } from '../ownerPlans/ownerPlan.routes.js';
import { adminCategoryPacksRouter } from '../categoryPacks/categoryPack.routes.js';
import { adminRevenueRouter } from '../revenue/revenue.routes.js';
import {
  adminCreditRefundRouter,
  adminSubscriptionsRouter,
} from '../subscriptions/subscription.routes.js';
import { adminPricingRouter } from '../pricing/pricing.routes.js';
import { adminTrustRouter } from '../trust/trust.routes.js';
import { adminComplaintsRouter } from '../trust/complaintReview.routes.js';
import { adminOwnerVerificationsRouter } from '../verification/ownerVerification.routes.js';
import { attachActorNames, getAdminOverview } from './admin.overview.service.js';
import { assertAccountTypeUnchanged } from '../../lib/roles.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole(ROLES.ADMIN));
adminRouter.use('/catalog', adminCatalogRouter);
adminRouter.use('/locations', adminLocationsRouter);
adminRouter.use('/listings', adminListingsRouter);
adminRouter.use('/owners', adminOwnersRouter);
adminRouter.use('/credit-refund', adminCreditRefundRouter);
adminRouter.use('/subscriptions', adminSubscriptionsRouter);
adminRouter.use('/owner-subscriptions', adminOwnerSubscriptionsRouter);
adminRouter.use('/category-packs', adminCategoryPacksRouter);
adminRouter.use('/revenue', adminRevenueRouter);
adminRouter.use('/pricing', adminPricingRouter);
adminRouter.use('/trust', adminTrustRouter);
adminRouter.use('/complaints', adminComplaintsRouter);
adminRouter.use('/verifications', adminOwnerVerificationsRouter);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

adminRouter.get('/overview', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getAdminOverview());
});

async function findUserOr404(id) {
  if (!mongoose.isValidObjectId(id)) throw notFound('User not found');
  const user = await User.findById(id);
  if (!user) throw notFound('User not found');
  return user;
}

adminRouter.get('/users', validate({ query: adminListUsersQuerySchema }), async (req, res) => {
  const { page, limit, search, role, status } = req.validated.query;
  const filter = {};
  if (role) filter.roles = role;
  if (status) filter.status = status;
  if (search) {
    const digits = search.replace(/\D/g, '');
    // RegExp values and a trusted $or: built by the server from validated input, so the global
    // sanitizeFilter (which strips client-sent operators) leaves them alone.
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = mongoose.trusted([
      { name: rx },
      { email: rx },
      ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits)) }] : []),
    ]);
  }
  const query = User.find(filter);
  const [items, total] = await Promise.all([
    query
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);
  // Admin only (this router requires the admin role): each user's listing count.
  const counts = await countListingsByOwner(items.map((u) => u._id));
  res.json({
    items: items.map((u) => ({
      ...u.toJSON(),
      listings: counts.get(u._id.toString()) ?? { total: 0, live: 0, byType: [] },
    })),
    page,
    limit,
    total,
  });
});

adminRouter.get('/users/:id', async (req, res) => {
  res.json({ user: await findUserOr404(req.params.id) });
});

adminRouter.patch(
  '/users/:id/roles',
  validate({ body: adminUpdateRolesSchema }),
  async (req, res) => {
    const user = await findUserOr404(req.params.id);
    const roles = Array.from(new Set([ROLES.USER, ...req.body.roles]));
    if (user._id.equals(req.user._id) && !roles.includes(ROLES.ADMIN)) {
      throw badRequest('You cannot remove your own admin role');
    }
    // Seeker vs owner is fixed at sign-up; only admin (and agent on owner accounts) can change.
    assertAccountTypeUnchanged(user.roles, roles);
    const before = [...user.roles];
    user.roles = roles;
    user.tokenVersion += 1; // signs the user out everywhere so new permissions apply at once
    await user.save();
    await revokeAllSessions(user._id, 'roles_changed');
    await audit(req, {
      actorId: req.user._id,
      action: AUDIT_ACTIONS.ADMIN_ROLES_CHANGED,
      targetType: 'user',
      targetId: user._id,
      meta: { before, after: roles, reason: req.body.reason },
    });
    res.json({ user });
  },
);

adminRouter.patch(
  '/users/:id/status',
  validate({ body: adminUpdateStatusSchema }),
  async (req, res) => {
    const user = await findUserOr404(req.params.id);
    if (user._id.equals(req.user._id))
      throw badRequest('You cannot change your own account status');
    const before = user.status;
    user.status = req.body.status;
    if (req.body.status === USER_STATUS.SUSPENDED) user.tokenVersion += 1;
    await user.save();
    if (req.body.status === USER_STATUS.SUSPENDED) await revokeAllSessions(user._id, 'suspended');
    await audit(req, {
      actorId: req.user._id,
      action: AUDIT_ACTIONS.ADMIN_STATUS_CHANGED,
      targetType: 'user',
      targetId: user._id,
      meta: { before, after: user.status, reason: req.body.reason },
    });
    res.json({ user });
  },
);

adminRouter.get('/audit-logs', validate({ query: adminAuditQuerySchema }), async (req, res) => {
  const { page, limit, actorId, action } = req.validated.query;
  const filter = {};
  if (actorId) filter.actorId = actorId;
  if (action) filter.action = action;
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ items: await attachActorNames(items), page, limit, total });
});
