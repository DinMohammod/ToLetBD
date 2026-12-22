import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import {
  Bookmark,
  Building2,
  CalendarCheck,
  ChevronDown,
  Crown,
  Flag,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { homePathFor, useAuth, useRole } from '@/auth/context';
import { useI18n, msg } from '@/i18n';
import { RouteMeta } from '@/lib/meta';
import { scrollToLinkHash } from '@/lib/scroll';
import { LanguageToggle } from './LanguageToggle';
import { cn } from '@/lib/utils';
import { SiteFooter } from './SiteFooter';
import { DemoBanner } from './DemoBanner';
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
        alt={user?.name ? `${user.name} avatar` : msg('Profile avatar')}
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

/**
 * Navigation per account type. "bar" links sit in the header; "menu" links go in the Account
 * dropdown (and the phone menu) to keep the bar short.
 */
function useNavLinks() {
  const { isAdmin, isOwner: ownerAccount } = useRole();
  const { t } = useI18n();
  const isOwner = !isAdmin && ownerAccount;
  const planLabel = useOwnerPlanLabel(isOwner);

  if (isAdmin) {
    return {
      bar: [
        { to: '/listings', label: t('nav.browse') },
        { to: '/categories', label: t('nav.categories') },
        { to: '/admin', label: t('nav.admin'), end: true },
        { to: '/admin/complaints', label: t('nav.complaintReviews') },
      ],
      menu: [],
    };
  }
  if (isOwner) {
    // Core owner work stays one click away; browsing and settings move to the menu.
    return {
      bar: [
        { to: '/owner', label: t('nav.ownerDashboard'), end: true },
        { to: '/owner/listings', label: t('nav.myListings') },
        { to: '/owner/visits', label: t('nav.visitRequests') },
      ],
      menu: [
        { to: '/owner/subscription', label: planLabel, icon: Crown },
        { to: '/listings', label: t('nav.browse'), icon: Search },
        { to: '/categories', label: t('nav.categories'), icon: LayoutGrid },
        { to: '/complaints', label: t('nav.complaints'), icon: Flag },
      ],
    };
  }
  return {
    bar: [
      { to: '/listings', label: t('nav.browse') },
      { to: '/categories', label: t('nav.categories') },
      { to: '/dashboard', label: t('nav.dashboard'), end: true },
      { to: '/subscriptions', label: t('nav.packs') },
    ],
    menu: [
      { to: '/dashboard#saved', label: t('nav.savedProperties'), icon: Bookmark },
      { to: '/dashboard#visits', label: t('nav.visitRequests'), icon: CalendarCheck },
      { to: '/complaints', label: t('nav.complaints'), icon: Flag },
    ],
  };
}

function AccountMenu({ user, items, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { t } = useI18n();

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
    <div ref={ref} className="relative ml-1">
      <button
        type="button"
        className={cn(
          'flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm font-medium shadow-soft transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-lift',
          open && 'border-primary/40 ring-3 ring-ring/15',
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('nav.accountMenu')}
        onClick={() => setOpen((v) => !v)}
      >
        <UserAvatar user={user} />
        <span>{t('nav.account')}</span>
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
          aria-label={t('nav.account')}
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
            {items.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  scrollToLinkHash(to);
                }}
                className={itemClass}
              >
                <Icon className="size-4 text-muted-foreground" aria-hidden /> {label}
              </Link>
            ))}
            <Link
              to="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={itemClass}
            >
              <User className="size-4 text-muted-foreground" aria-hidden /> {t('nav.myAccount')}
            </Link>
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2 lg:hidden">
            <span className="text-xs text-muted-foreground">{t('lang.switchTo')}</span>
            <LanguageToggle />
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
              <LogOut className="size-4" aria-hidden /> {t('common.signOut')}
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
  const { t } = useI18n();
  const navigate = useNavigate();
  const { bar, menu } = useNavLinks();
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
      <RouteMeta />
      <DemoBanner />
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
            aria-label={t('nav.home')}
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
              {/* Tablet and desktop: core links in the bar, the rest in the Account dropdown */}
              <nav className="hidden items-center gap-1 md:flex" aria-label={msg('Main')}>
                {bar.map((l) => (
                  <NavLink key={l.to} to={l.to} end={l.end} className={navClass}>
                    {l.label}
                  </NavLink>
                ))}
                <LanguageToggle className="ml-1 hidden lg:flex" />
                <NotificationBell className="ml-1" />
                <AccountMenu user={user} items={menu} onSignOut={signOut} />
              </nav>
              {/* Phone: bell + menu button */}
              <div className="flex items-center gap-1 md:hidden">
                <NotificationBell />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
                  aria-expanded={menuOpen}
                  aria-controls="mobile-menu"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
                </Button>
              </div>
            </>
          ) : (
            <nav className="flex shrink-0 items-center gap-1" aria-label={msg('Main')}>
              <NavLink to="/listings" className={(s) => cn(navClass(s), 'hidden sm:block')}>
                {t('nav.browse')}
              </NavLink>
              <NavLink to="/categories" className={(s) => cn(navClass(s), 'hidden sm:block')}>
                {t('nav.categories')}
              </NavLink>
              <NavLink to="/subscriptions" className={(s) => cn(navClass(s), 'hidden md:block')}>
                {t('nav.packs')}
              </NavLink>
              <LanguageToggle className="mx-1" />
              <Button variant="ghost" size="sm" asChild className="hidden min-[420px]:inline-flex">
                <Link to="/login">{t('common.signIn')}</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/register">{t('common.register')}</Link>
              </Button>
            </nav>
          )}
        </div>

        {isAuthenticated && menuOpen && (
          <nav
            id="mobile-menu"
            className="animate-in border-t bg-background px-4 pt-2 pb-4 shadow-lift duration-150 fade-in slide-in-from-top-1 md:hidden"
            aria-label={msg('Main')}
          >
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-secondary/60 px-3 py-2.5">
              <UserAvatar user={user} className="size-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">{t('nav.signedIn')}</p>
              </div>
            </div>
            {[...bar, ...menu].map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={mobileNavClass}
                onClick={() => {
                  setMenuOpen(false);
                  scrollToLinkHash(l.to);
                }}
              >
                {l.label}
              </NavLink>
            ))}
            <NavLink to="/account" className={mobileNavClass} onClick={() => setMenuOpen(false)}>
              {t('nav.myAccount')}
            </NavLink>
            <div className="flex items-center justify-between gap-2 px-3 py-3">
              <span className="text-sm text-muted-foreground">{t('lang.switchTo')}</span>
              <LanguageToggle />
            </div>
            <button
              type="button"
              onClick={signOut}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-3 text-left text-base font-medium text-destructive transition-colors duration-150 hover:bg-destructive/5"
            >
              <LogOut className="size-4" aria-hidden /> {t('common.signOut')}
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
