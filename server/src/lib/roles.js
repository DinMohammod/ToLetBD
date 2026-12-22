import { ERROR_CODES, ROLES } from '@pp/shared';
import { forbidden } from './errors.js';

/**
 * Property seeker (User) accounts only. Owners, agents and admins also hold the base "user" role,
 * so the check is that the account has none of those roles (account types are fixed at sign-up).
 */
export const isSeekerAccount = (user) =>
  Boolean(user?.roles) &&
  user.roles.includes(ROLES.USER) &&
  ![ROLES.OWNER, ROLES.AGENT, ROLES.ADMIN].some((r) => user.roles.includes(r));

export const SEEKER_ONLY_MESSAGES = Object.freeze({
  packs: 'Only property seeker accounts can purchase seeker packs.',
  unlock: 'Only property seeker accounts can unlock contact details.',
});

/** 403 SEEKER_ONLY for a seeker purchase attempted by an owner, agent or admin account. */
export const seekerOnly = (message = SEEKER_ONLY_MESSAGES.packs) =>
  forbidden(message, ERROR_CODES.SEEKER_ONLY);

/** "owner" for property-side accounts (owner or agent role), otherwise "seeker". */
export const accountTypeOf = (roles = []) =>
  roles.includes(ROLES.OWNER) || roles.includes(ROLES.AGENT) ? 'owner' : 'seeker';

export const ACCOUNT_TYPE_LOCKED_MESSAGE =
  'Account type (user/owner) is permanent and cannot be changed.';

/**
 * Account types are fixed at sign-up (decision #46). A role change may not add or remove the owner
 * role, nor move an account between seeker and owner (e.g. by granting agent to a seeker). Admin
 * privileges, and agent on an owner account, can still be managed.
 */
export function assertAccountTypeUnchanged(before, after) {
  const ownerRoleChanged = before.includes(ROLES.OWNER) !== after.includes(ROLES.OWNER);
  if (ownerRoleChanged || accountTypeOf(before) !== accountTypeOf(after)) {
    throw forbidden(ACCOUNT_TYPE_LOCKED_MESSAGE, ERROR_CODES.ROLE_LOCKED);
  }
}
