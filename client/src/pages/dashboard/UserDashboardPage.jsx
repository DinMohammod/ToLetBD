import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  Building2,
  Camera,
  KeyRound,
  CalendarDays,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  VISIT_STATUS_LABELS,
  VISIT_TIME_SLOT_LABELS,
  changePasswordSchema,
  normalizeBdPhone,
  updateProfileSchema,
} from '@pp/shared';
import { OwnerContactCard } from '@/components/owner/OwnerContactCard';
import { UserAvatar } from '@/components/layout/AppLayout';
import { FormField } from '@/components/FormField';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/auth/context';
import { cn } from '@/lib/utils';
import { api, applyFieldErrors, setAccessToken } from '@/lib/api';
import { LoadingState, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toastContext';

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

function ProfileHeaderCard() {
  const { user, updateUser } = useAuth();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const onPickAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarFeedback(null);
    if (!AVATAR_TYPES.includes(file.type)) {
      setAvatarFeedback({ ok: false, text: 'Choose a JPG, PNG or WebP image.' });
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setAvatarFeedback({ ok: false, text: 'Profile photo must be under 5 MB.' });
      return;
    }
    const nextPreview = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextPreview;
    });
    setAvatarBusy(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const data = await api('/users/me/avatar', { method: 'POST', body: form });
      updateUser(data.user);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setAvatarFeedback({ ok: true, text: 'Profile photo updated.' });
    } catch (err) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setAvatarFeedback({ ok: false, text: err.message });
    } finally {
      setAvatarBusy(false);
    }
  };

  const onRemoveAvatar = async () => {
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      const data = await api('/users/me/avatar', { method: 'DELETE' });
      updateUser(data.user);
      setAvatarFeedback({ ok: true, text: 'Profile photo removed.' });
    } catch (err) {
      setAvatarFeedback({ ok: false, text: err.message });
    } finally {
      setAvatarBusy(false);
    }
  };

  const role = primaryRole(user);

  return (
    <section
      aria-labelledby="account-title"
      className="overflow-hidden rounded-2xl border bg-card shadow-soft"
    >
      <div className="h-20 bg-gradient-to-r from-primary/80 via-primary/60 to-accent sm:h-24" />
      <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:gap-5 sm:px-6 sm:pb-6">
        <div className="relative -mt-10 w-fit shrink-0 sm:-mt-12">
          <UserAvatar
            user={user}
            srcOverride={previewUrl}
            className="size-20 border-4 border-card text-2xl shadow-soft sm:size-24"
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={onPickAvatar}
          />
          <button
            type="button"
            disabled={avatarBusy}
            onClick={() => fileRef.current?.click()}
            aria-label={user.avatarUrl ? 'Change profile photo' : 'Upload profile photo'}
            className="absolute right-0 bottom-0 flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-soft transition-colors duration-150 hover:bg-primary/90 disabled:opacity-60"
          >
            <Camera className="size-4" aria-hidden />
          </button>
        </div>
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="account-title" className="text-2xl font-semibold sm:text-3xl">
              {user.name}
            </h1>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                role.className,
              )}
            >
              <role.icon className="size-3.5" aria-hidden />
              {role.label}
            </span>
          </div>
          {user.createdAt && (
            <p className="text-sm text-muted-foreground">
              Member since{' '}
              {new Date(user.createdAt).toLocaleDateString('en-GB', {
                month: 'long',
                year: 'numeric',
              })}
            </p>
          )}
        </div>
        <div className="grid gap-1.5 sm:justify-items-end">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={avatarBusy}
              onClick={() => fileRef.current?.click()}
            >
              <Camera aria-hidden />
              {avatarBusy ? 'Uploading...' : user.avatarUrl ? 'Change photo' : 'Upload photo'}
            </Button>
            {user.avatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={avatarBusy}
                onClick={onRemoveAvatar}
              >
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">JPG, PNG or WebP, max 5 MB.</p>
        </div>
      </div>
      {avatarFeedback && (
        <div className="px-5 pb-5 sm:px-6">
          <Alert variant={avatarFeedback.ok ? 'success' : 'destructive'}>
            {avatarFeedback.text}
          </Alert>
        </div>
      )}
    </section>
  );
}

/** Read-only value row used for details that cannot be edited here. */
function InfoRow({ icon: Icon, label, value, verified }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex min-h-10 items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className={cn('min-w-0 flex-1 truncate', !value && 'text-muted-foreground')}>
          {value || 'Not added'}
        </span>
        {value && verified && (
          <BadgeCheck className="size-4 shrink-0 text-info" aria-label="Verified" />
        )}
      </div>
    </div>
  );
}

const PHONE_HINT = 'Bangladeshi mobile number, e.g. 01712345678';

/** Name (editable), email, account type and member-since date. */
function ProfileInfoCard() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: zodResolver(updateProfileSchema), values: { name: user.name } });
  const role = primaryRole(user);

  const onSubmit = async (values) => {
    try {
      const data = await api('/users/me', { method: 'PATCH', body: values });
      updateUser(data.user);
      toast('Profile saved.');
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserRound className="size-5 text-primary" aria-hidden /> Profile information
        </CardTitle>
        <CardDescription>Your name is shown to owners when you request a visit.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
          {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
          <FormField
            id="name"
            label="Full name"
            autoComplete="name"
            placeholder="e.g. Rahim Ahmed"
            registration={register('name')}
            error={errors.name?.message}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <InfoRow
              icon={Mail}
              label="Email address"
              value={user.email}
              verified={user.emailVerified}
            />
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Account type</span>
              <span
                className={cn(
                  'inline-flex h-10 w-fit items-center gap-1.5 rounded-full px-3 text-xs font-semibold',
                  role.className,
                )}
              >
                <role.icon className="size-3.5" aria-hidden /> {role.label}
              </span>
            </div>
            <InfoRow
              icon={CalendarDays}
              label="Member since"
              value={
                user.createdAt
                  ? new Date(user.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : ''
              }
            />
          </div>
          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={!isDirty || isSubmitting}
              onClick={() => reset({ name: user.name })}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!isDirty || isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * The account's mobile number. While SMS verification is postponed the server saves it straight away
 * as an unverified contact number (it can't be used to sign in). Once an SMS gateway is set up, the
 * server sends a code instead and the number is saved only after the code is entered.
 */
function MobileNumberField() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setEditing(false);
    setPhone('');
    setSentTo(null);
    setCode('');
    setError('');
  };
  const send = async () => {
    setError('');
    const normalized = normalizeBdPhone(phone);
    if (!normalized) return setError(`Enter a valid ${PHONE_HINT}.`);
    setBusy(true);
    try {
      const res = await api('/users/me/phone', { method: 'POST', body: { phone: normalized } });
      if (res.saved) {
        updateUser(res.user);
        toast('Mobile number saved. It is not verified yet.');
        reset();
      } else {
        setSentTo(res.phone);
        toast(`We sent a 6-digit code to ${res.phone}.`);
      }
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  const confirm = async () => {
    setError('');
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from the SMS.');
    setBusy(true);
    try {
      const res = await api('/users/me/phone/verify', {
        method: 'POST',
        body: { phone: sentTo, code: code.trim() },
      });
      updateUser(res.user);
      toast('Mobile number updated. Use it to sign in from now on.');
      reset();
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <div className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <span className="text-sm font-medium">Mobile number</span>
          <span className="flex items-center gap-2 font-mono text-base">
            <Phone className="size-4 text-muted-foreground" aria-hidden />
            {user.phone || (
              <span className="font-sans text-sm text-muted-foreground">Not added</span>
            )}
            {user.phone && user.phoneVerified && (
              <Badge variant="verified">
                <BadgeCheck aria-hidden /> Verified
              </Badge>
            )}
            {user.phone && !user.phoneVerified && (
              <Badge variant="outline" className="font-sans">
                Not verified
              </Badge>
            )}
          </span>
        </div>
        {!editing && (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {user.phone ? 'Change' : 'Add number'}
          </Button>
        )}
      </div>
      {editing && (
        <div className="grid gap-3 border-t pt-3">
          {!sentTo ? (
            <div className="grid gap-1.5">
              <Label htmlFor="new-phone">New mobile number</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="new-phone"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="e.g. 01712345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-invalid={Boolean(error)}
                />
                <Button type="button" disabled={busy} onClick={send} className="shrink-0">
                  {busy ? <Spinner /> : null} Save number
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                SMS verification is coming soon. Until then the number is saved as an unverified
                contact number and can&apos;t be used to sign in.
              </p>
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="phone-code">Code sent to {sentTo}</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="phone-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-invalid={Boolean(error)}
                />
                <Button type="button" disabled={busy} onClick={confirm} className="shrink-0">
                  {busy ? <Spinner /> : null} Confirm number
                </Button>
              </div>
              <button
                type="button"
                className="justify-self-start text-xs text-primary hover:underline"
                onClick={() => {
                  setSentTo(null);
                  setCode('');
                }}
              >
                Use a different number
              </button>
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={reset}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

/** The sign-in number for everyone; owners also manage the numbers renters see after unlocking. */
function ContactNumbersCard({ isOwner }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Phone className="size-5 text-primary" aria-hidden /> Contact numbers
        </CardTitle>
        <CardDescription>
          {isOwner
            ? 'Your sign-in number, and the contact and WhatsApp numbers renters get when they unlock your listings.'
            : 'The number you use to sign in.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <MobileNumberField />
        {isOwner && (
          <div id="owner-contact" className="scroll-mt-24">
            <OwnerContactCard bare />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const VERIFY_STATUS = {
  verified: { label: 'Verified', variant: 'free', note: 'Your ID has been approved.' },
  pending: { label: 'Pending', variant: 'locked', note: 'Our team is checking your documents.' },
  rejected: { label: 'Rejected', variant: 'danger', note: 'Please send new documents.' },
  unverified: {
    label: 'Unverified',
    variant: 'outline',
    note: 'Verify your NID to list properties and earn a badge.',
  },
};

/** Owners: one-line verification status with a link to act on it. Details live on /owner/verification. */
function VerificationStatusCard() {
  const { data, isLoading } = useQuery({
    queryKey: ['owner-verification'],
    queryFn: () => api('/owner/verification'),
    select: (d) => d.verification,
  });
  const key = !data
    ? null
    : data.tier !== 'unverified' || data.identity.status === 'approved'
      ? 'verified'
      : [data.identity.status, data.ownership.status].includes('pending')
        ? 'pending'
        : [data.identity.status, data.ownership.status].includes('rejected')
          ? 'rejected'
          : 'unverified';
  const s = key && VERIFY_STATUS[key];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" aria-hidden /> Verification
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {isLoading || !s ? (
          <LoadingState className="justify-start py-1" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={s.variant}>{s.label}</Badge>
              {key === 'verified' && data.tier === 'fully_verified' && (
                <Badge variant="free">Fully Verified</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{s.note}</p>
            <Button
              asChild
              size="sm"
              variant={key === 'verified' ? 'outline' : 'default'}
              className="justify-self-start"
            >
              <Link to="/owner/verification">
                {key === 'verified'
                  ? 'View details'
                  : key === 'pending'
                    ? 'See status'
                    : 'Verify now'}
              </Link>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PasswordCard() {
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = async (values) => {
    setDone(false);
    try {
      const data = await api('/auth/password/change', { method: 'POST', body: values });
      setAccessToken(data.accessToken);
      reset();
      setDone(true);
    } catch (err) {
      if (!applyFieldErrors(err, setError)) setError('root', { message: err.message });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-5 text-primary" aria-hidden /> Security
        </CardTitle>
        <CardDescription>
          Change your password. Your other devices will be signed out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          {done && <Alert variant="success">Password changed.</Alert>}
          {errors.root && <Alert variant="destructive">{errors.root.message}</Alert>}
          <FormField
            id="currentPassword"
            label="Current password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your current password"
            registration={register('currentPassword')}
            error={errors.currentPassword?.message}
          />
          <FormField
            id="newPassword"
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="e.g. ToLet@2026"
            hint="At least 8 characters, with a letter and a number."
            registration={register('newPassword')}
            error={errors.newPassword?.message}
          />
          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Link to="/forgot-password" className="text-sm text-primary hover:underline">
              Forgot your current password?
            </Link>
            <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
              {isSubmitting ? 'Changing...' : 'Change password'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

const ROLE_INFO = {
  admin: {
    label: 'Admin',
    icon: ShieldCheck,
    className: 'bg-foreground text-background',
  },
  owner: {
    label: 'Property Owner',
    icon: Building2,
    className: 'bg-primary text-primary-foreground',
  },
  agent: {
    label: 'Agent',
    icon: Building2,
    className: 'bg-info text-white',
  },
  user: {
    label: 'User',
    icon: UserRound,
    className: 'border border-primary/25 bg-accent text-accent-foreground',
  },
};

/** The most powerful role decides how the account is labelled. */
function primaryRole(user) {
  const roles = user?.roles ?? [];
  const key = ['admin', 'owner', 'agent'].find((r) => roles.includes(r)) ?? 'user';
  return ROLE_INFO[key];
}

/**
 * My Account: personal details only — profile, contact numbers, security and (owners) a short
 * verification status. Listings, packs, unlocks and plans live on their dashboards.
 */
export default function UserDashboardPage() {
  const { hasRole } = useAuth();
  const { hash } = useLocation();
  // Links like /account#owner-contact: scroll to that section once it is on the page.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  const isOwner = hasRole('owner') || hasRole('agent');

  const pointer = isOwner ? (
    <>
      Listings, visits, plans and analytics are on your{' '}
      <Link to="/owner" className="font-medium text-primary hover:underline">
        owner dashboard
      </Link>
      .
    </>
  ) : (
    <>
      Packs, unlocked contacts, saved properties and visits are on your{' '}
      <Link to="/dashboard" className="font-medium text-primary hover:underline">
        dashboard
      </Link>
      .
    </>
  );
  const main = (
    <div className="grid min-w-0 gap-6">
      <ProfileInfoCard />
      <ContactNumbersCard isOwner={isOwner} />
      <PasswordCard />
    </div>
  );

  return (
    <div className={cn('mx-auto grid w-full grid-cols-1 gap-6 sm:gap-8', !isOwner && 'max-w-3xl')}>
      <ProfileHeaderCard />
      {isOwner ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
          <div className="min-w-0 lg:col-span-2">{main}</div>
          <div className="min-w-0 lg:sticky lg:top-24">
            <VerificationStatusCard />
          </div>
        </div>
      ) : (
        main
      )}
      {/* Admins reach the admin panel from the navbar; no pointer needed. */}
      {!hasRole('admin') && <p className="text-center text-sm text-muted-foreground">{pointer}</p>}
    </div>
  );
}
