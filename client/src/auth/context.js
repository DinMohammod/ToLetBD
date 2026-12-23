import { createContext, useContext } from 'react';
import { isAdminAccount, isOwnerAccount } from '@/lib/roles';

export const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Where a user lands after signing in. */
export function homePathFor(user) {
  if (isAdminAccount(user)) return '/admin';
  if (isOwnerAccount(user)) return '/owner';
  return '/dashboard';
}

/**
 * The signed-in account's type. isSeeker is true for a signed-in user who is neither an owner nor an
 * admin; guests are not seekers, so they don't see seeker links such as Packs.
 */
export function useRole() {
  const { user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const isOwner = isOwnerAccount(user);
  return { isAdmin, isOwner, isSeeker: Boolean(user) && !isAdmin && !isOwner };
}
