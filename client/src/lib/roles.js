/**
 * Account-type checks, in one place. Every account has the "user" role; owners and agents are the
 * property side (Owner accounts), admins run the site, everyone else is a property seeker.
 * The server enforces all of this; these only decide what to show.
 */
export const isAdminAccount = (user) => Boolean(user?.roles?.includes('admin'));

/** Owner or agent: the property side. */
export const isOwnerAccount = (user) =>
  Boolean(user?.roles?.some((r) => r === 'owner' || r === 'agent'));

/** "owner" or "seeker" for a list of roles (fixed at sign-up). */
export const accountTypeOf = (roles = []) =>
  roles.includes('owner') || roles.includes('agent') ? 'owner' : 'seeker';
