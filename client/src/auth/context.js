import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Where a user lands after signing in. */
export function homePathFor(user) {
  if (user?.roles?.includes('admin')) return '/admin';
  if (user?.roles?.includes('owner') || user?.roles?.includes('agent')) return '/owner';
  return '/dashboard';
}
