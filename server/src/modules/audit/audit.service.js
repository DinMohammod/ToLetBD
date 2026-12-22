import { AuditLog } from './audit.model.js';
import { logger } from '../../lib/logger.js';
import { requestContext } from '../../lib/request.js';

/**
 * Records an audit entry. Never put raw phone numbers, passwords, codes or tokens in meta.
 * Failures are logged but do not break the user's request.
 */
export async function audit(req, { actorId, action, targetType, targetId, meta = {} }) {
  try {
    await AuditLog.create({
      actorId,
      action,
      targetType,
      targetId: targetId?.toString(),
      meta,
      ...(req ? requestContext(req) : {}),
    });
  } catch (err) {
    logger.error({ err, action }, 'Failed to write audit log');
  }
}

export const AUDIT_ACTIONS = Object.freeze({
  REGISTER: 'auth.register',
  PHONE_VERIFIED: 'auth.phone_verified',
  EMAIL_VERIFIED: 'auth.email_verified',
  LOGIN_SUCCESS: 'auth.login_success',
  LOGIN_FAILED: 'auth.login_failed',
  ACCOUNT_LOCKED: 'auth.account_locked',
  LOGOUT: 'auth.logout',
  REFRESH_REUSE: 'auth.refresh_token_reuse',
  PASSWORD_RESET: 'auth.password_reset',
  PASSWORD_CHANGED: 'auth.password_changed',
  TWO_FACTOR_ENABLED: 'auth.2fa_enabled',
  TWO_FACTOR_FAILED: 'auth.2fa_failed',
  BECAME_OWNER: 'user.became_owner',
  PROFILE_UPDATED: 'user.profile_updated',
  ADMIN_ROLES_CHANGED: 'admin.user_roles_changed',
  ADMIN_STATUS_CHANGED: 'admin.user_status_changed',
  ADMIN_SEEDED: 'admin.seeded',
  CATALOG_CATEGORY_UPDATED: 'catalog.category_updated',
  CATALOG_SUBCATEGORY_UPDATED: 'catalog.subcategory_updated',
  CATALOG_FORM_UPDATED: 'catalog.form_updated',
  PRICING_UPDATED: 'pricing.updated',
  PAYMENT_INITIATED: 'payment.initiated',
  PAYMENT_SUCCEEDED: 'payment.succeeded',
  PAYMENT_FAILED: 'payment.failed',
  LISTING_UNLOCKED: 'listing.unlocked',
  VISIT_REQUESTED: 'visit.requested',
  VISIT_UPDATED: 'visit.updated',
  LOCATION_CREATED: 'location.created',
  LOCATION_UPDATED: 'location.updated',
  LISTING_SUBMITTED: 'listing.submitted',
  LISTING_PRIVATE_UPDATED: 'listing.private_updated',
  LISTING_PRIVATE_VIEWED: 'listing.private_viewed_by_admin',
  LISTING_APPROVED: 'listing.approved',
  LISTING_REJECTED: 'listing.rejected',
  LISTING_ARCHIVED: 'listing.archived',
  LISTING_RESTORED: 'listing.restored',
  LISTING_DELETED: 'listing.deleted',
  AVAILABILITY_UPDATED: 'listing.availability_updated',
  VERIFICATION_SUBMITTED: 'verification.submitted',
  VERIFICATION_REVIEWED: 'verification.reviewed',
  VERIFICATION_DOCUMENT_VIEWED: 'verification.document_viewed',
  COMPLAINT_ATTACHMENT_VIEWED: 'complaint.attachment_viewed',
  REVIEW_CREATED: 'review.created',
  REVIEW_DELETED: 'review.deleted',
  LISTING_NAMEPLATE_UPDATED: 'listing.nameplate_updated',
  COMPLAINT_FILED: 'complaint.filed',
  COMPLAINT_UPDATED: 'complaint.updated',
  COMPLAINT_ACTION_TAKEN: 'complaint.action_taken',
  SUBSCRIPTION_STARTED: 'subscription.payment_started',
  SUBSCRIPTION_ACTIVATED: 'subscription.activated',
  SUBSCRIPTION_EXPIRED: 'subscription.expired',
  SUBSCRIPTION_AUTORENEW_CHANGED: 'subscription.autorenew_changed',
  SUBSCRIPTION_PLAN_UPDATED: 'subscription.plan_updated',
  OWNER_PLAN_PAYMENT_STARTED: 'owner_plan.payment_started',
  OWNER_PLAN_CHANGED: 'owner_plan.changed',
  OWNER_PLAN_UPDATED: 'owner_plan.plan_updated',
  PACK_PAYMENT_STARTED: 'category_pack.payment_started',
  PACK_UNLOCK: 'category_pack.unlock',
  PACK_PLAN_UPDATED: 'category_pack.plan_updated',
  REVENUE_EXPORTED: 'revenue.exported',
  CREDIT_UNLOCK: 'credit.unlock',
  CREDIT_REFUNDED: 'credit.refunded',
  USER_WARNED: 'user.warned',
});
