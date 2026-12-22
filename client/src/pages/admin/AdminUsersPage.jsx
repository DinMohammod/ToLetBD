import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { maskPhone } from '@pp/shared';
import { useAuth } from '@/auth/context';
import { accountTypeOf } from '@/lib/roles';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { api } from '@/lib/api';
import { AdminNav } from './AdminNav';
import { LoadingState } from '@/components/ui/feedback';
import { formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

const ACCOUNT_TYPE_LABEL = { seeker: msg('Seeker'), owner: msg('Owner') };

/**
 * Roles an admin may still change. The owner role is never editable, and agent only on owner
 * accounts that keep the owner role (so the account stays on the owner side).
 */
const editableRolesFor = (roles) => (roles.includes('owner') ? ['agent', 'admin'] : ['admin']);

function AccountTypeBadge({ roles }) {
  const type = accountTypeOf(roles);
  return (
    <Badge variant="outline" title={msg('Account type is fixed at sign-up')}>
      {ACCOUNT_TYPE_LABEL[type]}
    </Badge>
  );
}

function RoleBadges({ roles }) {
  return (
    <div className="flex flex-wrap gap-1">
      <AccountTypeBadge roles={roles} />
      {roles
        .filter((r) => r === 'agent' || r === 'admin')
        .map((r) => (
          <Badge key={r} variant={r === 'admin' ? 'default' : 'secondary'}>
            {r}
          </Badge>
        ))}
    </div>
  );
}

const StatusBadge = ({ status }) => (
  <Badge variant={status === 'active' ? 'free' : 'danger'}>{status}</Badge>
);

function UserManagePanel({ user, isSelf, onDone, onFeedback }) {
  const queryClient = useQueryClient();
  const [selectedRoles, setSelectedRoles] = useState(() => [...user.roles]);
  const [roleReason, setRoleReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [panelError, setPanelError] = useState('');

  const updateRoles = useMutation({
    mutationFn: () =>
      api(`/admin/users/${user.id}/roles`, {
        method: 'PATCH',
        body: {
          roles: Array.from(new Set(['user', ...selectedRoles])),
          reason: roleReason.trim(),
        },
      }),
    onSuccess: () => {
      setRoleReason('');
      setPanelError('');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      onFeedback({ ok: true, text: msg('Updated roles for {name}.', { name: user.name }) });
      onDone();
    },
    onError: (err) => setPanelError(err.details?.[0]?.message || err.message),
  });

  const nextStatus = user.status === 'active' ? 'suspended' : 'active';
  const updateStatus = useMutation({
    mutationFn: () =>
      api(`/admin/users/${user.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, reason: statusReason.trim() },
      }),
    onSuccess: () => {
      setStatusReason('');
      setPanelError('');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      onFeedback({
        ok: true,
        text: msg('{name} is now {nextStatus}.', { name: user.name, nextStatus }),
      });
      onDone();
    },
    onError: (err) => setPanelError(err.details?.[0]?.message || err.message),
  });

  const toggleRole = (role, checked) => {
    if (isSelf && role === 'admin' && !checked) return;
    setSelectedRoles((prev) =>
      checked ? Array.from(new Set([...prev, role])) : prev.filter((r) => r !== role),
    );
  };

  return (
    <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
      {panelError && (
        <Alert variant="destructive" className="sm:col-span-2">
          {panelError}
        </Alert>
      )}

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPanelError('');
          updateRoles.mutate();
        }}
      >
        <p className="font-medium">{msg('Account type')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <AccountTypeBadge roles={user.roles} />
          <span className="text-xs text-muted-foreground">
            {msg("Fixed at sign-up. Seeker and Owner accounts can't be switched.")}
          </span>
        </div>
        <p className="mt-1 font-medium">{msg('Roles')}</p>
        <div className="flex flex-wrap gap-2 py-1">
          {editableRolesFor(user.roles).map((r) => {
            const locked = isSelf && r === 'admin';
            return (
              <CheckboxField
                key={r}
                id={`role-${user.id}-${r}`}
                label={r}
                className="min-h-9 px-2.5 py-1.5 capitalize"
                checked={selectedRoles.includes(r)}
                disabled={locked}
                onChange={(e) => toggleRole(r, e.target.checked)}
              />
            );
          })}
        </div>
        <Input
          placeholder={msg('Reason for role change (min 3 chars)')}
          value={roleReason}
          onChange={(e) => setRoleReason(e.target.value)}
          aria-label={msg('Reason for role change')}
        />
        <div>
          <Button
            type="submit"
            size="sm"
            disabled={updateRoles.isPending || roleReason.trim().length < 3}
          >
            {updateRoles.isPending ? msg('Saving...') : msg('Save roles')}
          </Button>
        </div>
      </form>

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPanelError('');
          updateStatus.mutate();
        }}
      >
        <p className="font-medium">{msg('Account status')}</p>
        <p className="text-xs text-muted-foreground">
          {isSelf
            ? msg('You cannot change your own account status.')
            : user.status === 'active'
              ? msg('Suspending signs this user out immediately.')
              : msg('Reactivating allows this user to sign in again.')}
        </p>
        <Input
          placeholder={msg('Reason to {value} (min 3 chars)', {
            value: nextStatus === 'suspended' ? 'suspend' : 'reactivate',
          })}
          value={statusReason}
          disabled={isSelf}
          onChange={(e) => setStatusReason(e.target.value)}
          aria-label={msg('Reason for status change')}
        />
        <div className="flex gap-2">
          <Button
            type="submit"
            size="sm"
            variant={nextStatus === 'suspended' ? 'destructive' : 'outline'}
            disabled={isSelf || updateStatus.isPending || statusReason.trim().length < 3}
          >
            {updateStatus.isPending
              ? msg('Updating...')
              : nextStatus === 'suspended'
                ? msg('Suspend user')
                : msg('Reactivate user')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            {msg('Close')}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** M12 admin view: user search, filters, and audited role/status management. */
export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  // ?q= lets other admin pages (e.g. complaint reviews) open this list already searched.
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [managingId, setManagingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const params = new URLSearchParams({
    page: String(page),
    limit: '20',
    ...(search ? { search } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-users', page, search, role, status],
    queryFn: () => api(`/admin/users?${params}`),
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const empty = !isLoading && data?.items.length === 0;

  return (
    <div className="grid gap-5 sm:gap-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Users')}</h1>
        <p className="text-sm text-muted-foreground">
          {msg(
            'Manage roles and account status. Every change requires a reason and is recorded in the audit log.',
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          type="search"
          placeholder={msg('Search by name, email or phone')}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-full sm:max-w-sm"
          aria-label={msg('Search users')}
        />
        <NativeSelect
          aria-label={msg('Filter by role')}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          className="w-full sm:w-40"
        >
          <option value="">{msg('All roles')}</option>
          <option value="user">{msg('user')}</option>
          <option value="owner">{msg('owner')}</option>
          <option value="agent">{msg('agent')}</option>
          <option value="admin">{msg('admin')}</option>
        </NativeSelect>
        <NativeSelect
          aria-label={msg('Filter by status')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="w-full sm:w-40"
        >
          <option value="">{msg('All statuses')}</option>
          <option value="active">{msg('active')}</option>
          <option value="suspended">{msg('suspended')}</option>
        </NativeSelect>
      </div>

      {feedback && <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>}
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {isLoading && <LoadingState />}
      {empty && (
        <p className="py-6 text-center text-sm text-muted-foreground">{msg('No users found.')}</p>
      )}

      {/* Phones: one card per user */}
      <ul className="grid gap-3 md:hidden">
        {data?.items.map((u) => (
          <li key={u.id} className="grid gap-3 rounded-2xl border bg-card shadow-soft p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{u.name}</p>
                <p className="font-mono text-sm text-muted-foreground">
                  {[u.phone ? maskPhone(u.phone) : null, u.email].filter(Boolean).join(' · ')}
                </p>
              </div>
              <StatusBadge status={u.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <RoleBadges roles={u.roles} />
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-xs text-muted-foreground">
                  {msg('Joined {date}', { date: formatDate(u.createdAt) })}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setManagingId((cur) => (cur === u.id ? null : u.id))}
                >
                  {managingId === u.id ? msg('Close') : msg('Manage')}
                </Button>
              </div>
            </div>
            {managingId === u.id && (
              <UserManagePanel
                user={u}
                isSelf={u.id === currentUser?.id}
                onDone={() => setManagingId(null)}
                onFeedback={setFeedback}
              />
            )}
          </li>
        ))}
      </ul>

      {/* Tablet and desktop: table */}
      {!!data?.items.length && (
        <div className="hidden overflow-x-auto rounded-xl border md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">{msg('Name')}</th>
                <th className="px-4 py-3 font-medium">{msg('Contact')}</th>
                <th className="px-4 py-3 font-medium">{msg('Account type & roles')}</th>
                <th className="px-4 py-3 font-medium">{msg('Status')}</th>
                <th className="px-4 py-3 font-medium">{msg('Listings')}</th>
                <th className="px-4 py-3 font-medium">{msg('Joined')}</th>
                <th className="px-4 py-3 text-right font-medium">{msg('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <Fragment key={u.id}>
                  <tr className="border-t">
                    <td className="px-4 py-3">{u.name}</td>
                    <td className="px-4 py-3 font-mono">
                      {[u.phone ? maskPhone(u.phone) : null, u.email].filter(Boolean).join(' · ')}
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadges roles={u.roles} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3">
                      {u.listings?.total ? (
                        <Link
                          to={`/admin/listings?owner=${u.id}&status=all`}
                          className="font-medium text-primary hover:underline"
                          title={
                            u.listings.byType?.map((t) => `${t.name}: ${t.total}`).join(', ') ||
                            msg("See this owner's listings")
                          }
                        >
                          {u.listings.total}
                          <span className="font-normal text-muted-foreground">
                            {msg('({live} live)', { live: u.listings.live })}
                          </span>
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setManagingId((cur) => (cur === u.id ? null : u.id))}
                      >
                        {managingId === u.id ? msg('Close') : msg('Manage')}
                      </Button>
                    </td>
                  </tr>
                  {managingId === u.id && (
                    <tr className="border-t">
                      <td colSpan={7} className="p-3">
                        <UserManagePanel
                          user={u}
                          isSelf={u.id === currentUser?.id}
                          onDone={() => setManagingId(null)}
                          onFeedback={setFeedback}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 text-sm sm:justify-start">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          {msg('Previous')}
        </Button>
        <span>{msg('Page {page} of {pages}', { page, pages })}</span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
        >
          {msg('Next')}
        </Button>
      </div>
    </div>
  );
}
