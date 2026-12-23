import { Navigate, Outlet, useLocation } from 'react-router';
import { homePathFor, useAuth, useRole } from './context';
import { msg } from '@/i18n';

function FullPageLoader() {
  return (
    <div
      className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground"
      role="status"
    >
      {msg('Loading...')}
    </div>
  );
}

/**
 * Client-side guards only decide what to show. Every protected API call is still checked by the server.
 */
export function RequireAuth({ roles }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status !== 'authenticated')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.some((r) => user.roles.includes(r)))
    return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}

/** Pages like login and register: signed-in users are sent to their dashboard. */
export function GuestOnly() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}

/** Seeker packs: owners have their own plans, so they are sent there. Use inside RequireAuth. */
export function NotOwner({ redirectTo = '/owner' }) {
  const { isAdmin, isOwner } = useRole();
  if (isOwner && !isAdmin) return <Navigate to={redirectTo} replace />;
  return <Outlet />;
}

/**
 * Pages admins must not use, like filing a complaint: admins review complaints instead, so they are
 * sent to the review page. Use inside RequireAuth.
 */
export function NotAdmin({ redirectTo = '/admin' }) {
  const { user } = useAuth();
  if (user?.roles?.includes('admin')) return <Navigate to={redirectTo} replace />;
  return <Outlet />;
}
