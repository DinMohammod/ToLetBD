import { Link } from 'react-router';
import { Building2, Mail, MapPin, Phone, ShieldAlert } from 'lucide-react';
import { SITE } from '@/lib/site';
import { useRole } from '@/auth/context';
import { useI18n, msg } from '@/i18n';

/** Simple brand marks (lucide no longer ships brand logos). */
const SOCIAL_ICONS = {
  Facebook: (
    <path d="M14 8h2.5V4.5H14c-2.5 0-4 1.6-4 4V11H7.5v3.5H10V21h3.5v-6.5H16l.5-3.5h-3V8.8c0-.5.3-.8.5-.8Z" />
  ),
  YouTube: (
    <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z" />
  ),
  Instagram: (
    <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 3c-2.4 0-2.7 0-3.7.1C5.6 3.2 3.2 5.6 3.1 8.3 3 9.3 3 9.6 3 12s0 2.7.1 3.7c.1 2.7 2.5 5.1 5.2 5.2 1 .1 1.3.1 3.7.1s2.7 0 3.7-.1c2.7-.1 5.1-2.5 5.2-5.2.1-1 .1-1.3.1-3.7s0-2.7-.1-3.7c-.1-2.7-2.5-5.1-5.2-5.2C14.7 3 14.4 3 12 3Z" />
  ),
};

const linkClass =
  'rounded-sm text-sm text-muted-foreground transition-colors duration-150 hover:text-primary';

function FooterColumn({ title, children }) {
  return (
    <div className="grid content-start gap-3">
      <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">{title}</h2>
      <ul className="grid gap-2.5">{children}</ul>
    </div>
  );
}

const QUICK_LINKS = [
  { to: '/', label: 'footer.home' },
  { to: '/listings', label: 'footer.browseProperties' },
  { to: '/subscriptions', label: 'footer.unlockPacks', seekersOnly: true },
  { to: '/categories#residential', label: 'footer.residential' },
  { to: '/categories#commercial', label: 'footer.commercial' },
  { to: '/categories#event', label: 'footer.eventVenues' },
  { to: '/categories#billboard', label: 'footer.billboards' },
  { to: '/help#how-it-works', label: 'footer.howItWorks' },
];

const SUPPORT_LINKS = [
  { to: '/help#faq', label: 'footer.help' },
  { to: '/complaints', label: 'footer.report', hideForAdmin: true },
  { to: '/help#contact', label: 'footer.contactUs' },
  { to: '/help#safety', label: 'footer.safety' },
  { to: '/help#privacy', label: 'footer.privacy' },
  { to: '/help#terms', label: 'footer.terms' },
];

export function SiteFooter() {
  // Admins review complaints instead of filing them.
  // Seeker-only links (unlock packs) are hidden from guests, owners and admins.
  const { isAdmin, isSeeker } = useRole();
  const { t } = useI18n();
  const socials = SITE.social.filter((s) => s.url);
  return (
    <footer className="mt-12 border-t bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr] lg:gap-8">
        <div className="grid content-start gap-4">
          <Link
            to="/"
            className="flex w-fit items-center gap-2.5 rounded-lg"
            aria-label={t('nav.home')}
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
              <Building2 className="size-5" aria-hidden />
            </span>
            <span className="text-lg font-bold tracking-tight">
              ToLet<span className="text-primary">BD</span>
            </span>
          </Link>
          <p className="max-w-xs text-sm text-muted-foreground">{t('footer.tagline')}</p>
          {socials.length > 0 && (
            <ul className="flex gap-2" aria-label={t('footer.social')}>
              {socials.map((s) => (
                <li key={s.name}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={s.name}
                    className="flex size-9 items-center justify-center rounded-full border text-muted-foreground transition-colors duration-150 hover:border-primary/40 hover:text-primary"
                  >
                    <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden>
                      {SOCIAL_ICONS[s.name]}
                    </svg>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <FooterColumn title={t('footer.quickLinks')}>
          {QUICK_LINKS.filter((l) => isSeeker || !l.seekersOnly).map((l) => (
            <li key={t(l.label)}>
              <Link to={l.to} className={linkClass}>
                {t(l.label)}
              </Link>
            </li>
          ))}
        </FooterColumn>

        <FooterColumn title={t('footer.supportLegal')}>
          {SUPPORT_LINKS.filter((l) => !(isAdmin && l.hideForAdmin)).map((l) => (
            <li key={t(l.label)}>
              <Link to={l.to} className={linkClass}>
                {t(l.label)}
              </Link>
            </li>
          ))}
          <li className="mt-1 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-[oklch(0.42_0.1_60)]">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {msg('Never pay before visiting a property.')}
          </li>
        </FooterColumn>

        <FooterColumn title={t('footer.contact')}>
          <li>
            <a
              href={`mailto:${SITE.supportEmail}`}
              className={`${linkClass} flex items-center gap-2`}
            >
              <Mail className="size-4 shrink-0 text-primary" aria-hidden />
              {SITE.supportEmail}
            </a>
          </li>
          <li className="flex items-center gap-2 text-sm text-muted-foreground">
            <Phone className="size-4 shrink-0 text-primary" aria-hidden />
            {SITE.supportPhone ? (
              <a href={`tel:${SITE.supportPhone.replace(/\s|-/g, '')}`} className={linkClass}>
                {SITE.supportPhone}
              </a>
            ) : (
              <span>{t('footer.phoneSoon')}</span>
            )}
          </li>
          <li className="flex items-center gap-2 text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
            {SITE.location}
          </li>
        </FooterColumn>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
          <p>{t('footer.direct')}</p>
        </div>
      </div>
    </footer>
  );
}
