import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Building2, ChevronDown, LogOut, Menu, ShieldCheck, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { homePathFor, useAuth } from '@/auth/context';
import { cn } from '@/lib/utils';
import { SiteFooter } from './SiteFooter';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { useOwnerPlanLabel } from '@/lib/ownerPlans';

const navClass = ({ isActive }) =>
  cn(
    'rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground',
    isActive && 'bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground',
  );

/** Same links, laid out in a column: used in the phone menu. */
const mobileNavClass = ({ isActive }) =>
  cn(
    'block rounded-lg px-3 py-3 text-base font-medium transition-colors duration-150 hover:bg-secondary',
    isActive && 'bg-accent text-accent-foreground',
  );

function getInitials(name) {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function UserAvatar({ user, srcOverride, className }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = srcOverride || user?.avatarUrl;
  const showImage = Boolean(src && failedSrc !== src);
  const initials = getInitials(user?.name);

  if (showImage) {
    return (
      <img
        src={src}
        alt={user?.name ? `${user.name} avatar` : 'Profile avatar'}
        onError={() => setFailedSrc(src)}
        className={cn('size-8 shrink-0 rounded-full border object-cover', className)}
      />
    );
  }
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/15 bg-primary/10 text-xs font-semibold text-primary',
        className,
      )}
      aria-hidden
    >
      {initials || <User className="size-3.5" />}
    </span>
  );
}

function useNavLinks() {
  const { hasRole } = useAuth();
  const isOwner = !hasRole('admin') && (hasRole('owner') || hasRole('agent'));
  const isSeeker = !hasRole('admin') && !isOwner;
  const planLabel = useOwnerPlanLabel(isOwner);
  return [
    { to: '/listings', label: 'Browse' },
    { to: '/categories', label: 'Categories' },
    // Seekers only (not owners, not admins): their unlock dashboard and the category packs.
    ...(isSeeker
      ? [
          { to: '/dashboard', label: 'Dashboard', end: true },
          { to: '/subscriptions', label: 'Packs' },
        ]
      : []),
    ...(isOwner
      ? [
          { to: '/owner', label: 'Owner Dashboard', end: true },
          { to: '/owner/listings', label: 'My listings' },
          { to: '/owner/subscription', label: planLabel },
        ]
      : []),
    ...(hasRole('admin') ? [{ to: '/admin', label: 'Admin', end: true }] : []),
    // Only signed-in users get these links: the navbar shows a separate, shorter set to guests.
    // Admins review complaints; everyone else files them.
    hasRole('admin')
      ? { to: '/admin/complaints', label: 'Complaint Reviews' }
      : { to: '/complaints', label: 'Complaints' },
  ];
}

function AccountMenu({ user, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const itemClass =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors duration-150 hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none';

  return (
    <div ref={ref} className="relative ml-2">
      <button
        type="button"
        className={cn(
          'flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm font-medium shadow-soft transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-lift',
          open && 'border-primary/40 ring-3 ring-ring/15',
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
      >
        <UserAvatar user={user} />
        <span>Account</span>
        <ChevronDown
          className={cn(
            'size-4 text-muted-foreground transition-transform duration-200',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right animate-in rounded-2xl border bg-popover p-1.5 shadow-lift duration-150 fade-in zoom-in-95"
        >
          <div className="flex items-center gap-3 border-b px-3 pt-2 pb-3">
            <UserAvatar user={user} className="size-10 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email || user?.phone}</p>
            </div>
          </div>
          <div className="grid gap-0.5 pt-1.5">
            <Link
              to="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={itemClass}
            >
              <User className="size-4 text-muted-foreground" aria-hidden /> My Account
            </Link>
          </div>
          <div className="mt-1.5 border-t pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
              className={cn(itemClass, 'text-destructive hover:bg-destructive/5')}
            >
              <LogOut className="size-4" aria-hidden /> Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** True once the page has scrolled a little: the header then gets a shadow. */
function useScrolled(offset = 4) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > offset);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [offset]);
  return scrolled;
}

export function AppLayout() {
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const links = useNavLinks();
  const [menuOpen, setMenuOpen] = useState(false);
  const scrolled = useScrolled();

  // Escape closes the phone menu.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const signOut = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header
        className={cn(
          'sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md transition-[box-shadow,border-color] duration-200 supports-[backdrop-filter]:bg-background/75',
          scrolled ? 'border-border shadow-soft' : 'border-transparent',
        )}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link
            to={isAuthenticated ? homePathFor(user) : '/'}
            className="flex min-w-0 items-center gap-2.5 rounded-lg"
            onClick={() => setMenuOpen(false)}
            aria-label="ToLetBD home"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
              <Building2 className="size-5" aria-hidden />
            </span>
            <span className="truncate text-lg font-bold tracking-tight">
              ToLet<span className="text-primary">BD</span>
            </span>
          </Link>

          {isAuthenticated ? (
            <>
              {/* Tablet and desktop: links in the bar + top-right Account dropdown */}
              <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
                {links.map((l) => (
                  <NavLink key={l.to} to={l.to} end={l.end} className={navClass}>
                    {l.label}
                  </NavLink>
                ))}
                <NotificationBell className="ml-1" />
                <AccountMenu user={user} onSignOut={signOut} />
              </nav>
              {/* Phone: bell + menu button */}
              <div className="flex items-center gap-1 md:hidden">
                <NotificationBell />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                  aria-expanded={menuOpen}
                  aria-controls="mobile-menu"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
                </Button>
              </div>
            </>
          ) : (
            <nav className="flex shrink-0 items-center gap-1" aria-label="Main">
              <NavLink to="/listings" className={(s) => cn(navClass(s), 'hidden sm:block')}>
                Browse
              </NavLink>
              <NavLink to="/categories" className={(s) => cn(navClass(s), 'hidden sm:block')}>
                Categories
              </NavLink>
              <NavLink to="/subscriptions" className={(s) => cn(navClass(s), 'hidden md:block')}>
                Packs
              </NavLink>
              <Button variant="ghost" size="sm" asChild className="ml-1">
                <Link to="/login">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/register">Register</Link>
              </Button>
            </nav>
          )}
        </div>

        {isAuthenticated && menuOpen && (
          <nav
            id="mobile-menu"
            className="animate-in border-t bg-background px-4 pt-2 pb-4 shadow-lift duration-150 fade-in slide-in-from-top-1 md:hidden"
            aria-label="Main"
          >
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-secondary/60 px-3 py-2.5">
              <UserAvatar user={user} className="size-10 text-sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">Signed in</p>
              </div>
            </div>
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={mobileNavClass}
                onClick={() => setMenuOpen(false)}
              >
                {l.label}
              </NavLink>
            ))}
            <NavLink to="/account" className={mobileNavClass} onClick={() => setMenuOpen(false)}>
              My Account
            </NavLink>
            <button
              type="button"
              onClick={signOut}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-3 text-left text-base font-medium text-destructive transition-colors duration-150 hover:bg-destructive/5"
            >
              <LogOut className="size-4" aria-hidden /> Sign Out
            </button>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:py-10">
        <Outlet context={{ homePath: homePathFor(user) }} />
      </main>
      <SiteFooter />
    </div>
  );
}

export function AuthCard({ title, description, badge, children, footer }) {
  return (
    <div className="mx-auto w-full max-w-md py-2 sm:py-6">
      <div className="rounded-2xl border bg-card p-6 shadow-lift sm:p-9">
        <div className="mb-5 flex items-center justify-between gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="size-5" aria-hidden />
          </span>
          {badge}
        </div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-7">{children}</div>
      </div>
      {footer && <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>}
    </div>
  );
}
