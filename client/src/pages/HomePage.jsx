import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  Eye,
  Home,
  Lock,
  Megaphone,
  PartyPopper,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useAuth } from '@/auth/context';
import { useI18n } from '@/i18n';
import { ListingCard, ListingCardSkeleton, ListingGrid } from '@/components/listings/ListingCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePublicListings } from '@/lib/listings';

const CATEGORIES = [
  {
    icon: Home,
    name: 'home.residential',
    anchor: 'residential',
    items: 'home.residentialItems',
  },
  {
    icon: Briefcase,
    name: 'home.commercial',
    anchor: 'commercial',
    items: 'home.commercialItems',
  },
  { icon: PartyPopper, name: 'home.event', anchor: 'event', items: 'home.eventItems' },
  {
    icon: Megaphone,
    name: 'home.billboard',
    anchor: 'billboard',
    items: 'home.billboardItems',
  },
];

const TRUST_POINTS = [
  { icon: Eye, text: 'home.trustBrowse' },
  { icon: ShieldCheck, text: 'home.trustChecked' },
  { icon: Unlock, text: 'home.trustUnlock' },
];

const labels = (t) => [
  {
    badge: (
      <Badge variant="free">
        <Unlock aria-hidden /> {t('home.badgeFree')}
      </Badge>
    ),
    text: t('home.badgeFreeText'),
  },
  {
    badge: (
      <Badge variant="locked">
        <Lock aria-hidden /> {t('home.badgeLocked')}
      </Badge>
    ),
    text: t('home.badgeLockedText'),
  },
  {
    badge: (
      <Badge variant="verified">
        <BadgeCheck aria-hidden /> {t('home.badgeVerified')}
      </Badge>
    ),
    text: t('home.badgeVerifiedText'),
  },
  {
    badge: <Badge variant="available">{t('home.badgeAvailable')}</Badge>,
    text: t('home.badgeAvailableText'),
  },
  {
    badge: (
      <Badge variant="visit">
        <CalendarCheck aria-hidden /> {t('home.badgeVisit')}
      </Badge>
    ),
    text: t('home.badgeVisitText'),
  },
];

export default function HomePage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const { data: latest, isLoading: latestLoading } = usePublicListings({ limit: '8' });

  const onSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/listings?q=${encodeURIComponent(trimmed)}` : '/listings');
  };

  return (
    <div className="grid gap-12 sm:gap-16 lg:gap-20">
      <section className="relative overflow-hidden rounded-3xl border bg-gradient-to-b from-accent via-card to-card px-5 py-12 shadow-soft sm:px-10 sm:py-16 lg:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
        />
        <div className="relative mx-auto grid max-w-3xl justify-items-center gap-5 text-center sm:gap-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-card/80 px-3 py-1 text-xs font-medium text-primary shadow-soft">
            <BadgeCheck className="size-3.5" aria-hidden /> {t('home.kicker')}
          </span>
          <h1 className="text-3xl leading-tight font-bold text-balance sm:text-5xl lg:text-6xl">
            {t('home.titleBefore')}
            <span className="text-primary">{t('home.titleHighlight')}</span>
            {t('home.titleAfter')}
          </h1>
          <p className="max-w-2xl text-base text-pretty text-muted-foreground sm:text-lg">
            {t('home.intro')}
          </p>
          <form
            onSubmit={onSearch}
            role="search"
            className="flex w-full max-w-xl items-center gap-2 rounded-2xl border bg-card p-2 shadow-lift"
          >
            <Search className="ml-2 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('home.searchPlaceholder')}
              aria-label={t('home.searchLabel')}
              className="h-11 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
            />
            <Button type="submit" className="h-11 px-5">
              {t('common.search')}
            </Button>
          </form>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6">
            {TRUST_POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2">
                <Icon className="size-4 text-primary" aria-hidden /> {t(text)}
              </li>
            ))}
          </ul>
          {!isAuthenticated && (
            <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
              <Button asChild size="lg">
                <Link to="/register">
                  {t('common.getStarted')} <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/login">{t('common.signIn')}</Link>
              </Button>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="categories" className="grid gap-5">
        <SectionTitle
          id="categories"
          title={t('home.categoriesTitle')}
          description={t('home.categoriesText')}
          action={
            <Button asChild variant="ghost" size="sm" className="text-primary">
              <Link to="/categories">
                {t('home.allCategories')} <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        />
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {CATEGORIES.map(({ icon: Icon, name, items, anchor }) => (
            <Link
              key={name}
              to={`/categories#${anchor}`}
              className="group flex flex-col rounded-2xl border bg-card p-5 shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 flex items-center justify-between gap-2 font-semibold">
                {t(name)}
                <ArrowRight
                  className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(items)}</p>
            </Link>
          ))}
        </div>
      </section>

      {(latestLoading || latest?.items.length > 0) && (
        <section aria-labelledby="latest-listings" className="grid gap-5">
          <SectionTitle
            id="latest-listings"
            title={t('home.latestTitle')}
            description={t('home.latestText')}
            action={
              <Button asChild variant="outline" size="sm">
                <Link to="/listings">
                  {t('common.viewAll')} <ArrowRight aria-hidden />
                </Link>
              </Button>
            }
          />
          <ListingGrid>
            {latestLoading
              ? Array.from({ length: 4 }, (_, i) => <ListingCardSkeleton key={i} />)
              : latest.items.map((l) => <ListingCard key={l.id} listing={l} />)}
          </ListingGrid>
        </section>
      )}

      <section
        aria-labelledby="legend"
        className="grid gap-5 rounded-3xl border bg-card p-5 shadow-soft sm:p-8"
      >
        <SectionTitle
          id="legend"
          title={t('home.legendTitle')}
          description={t('home.legendText')}
        />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {labels(t).map(({ badge, text }, i) => (
            <li key={i} className="grid content-start gap-2 rounded-xl bg-secondary/50 p-4">
              <div>{badge}</div>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
          <li className="grid content-start gap-2 rounded-xl border border-dashed border-primary/30 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="size-4 text-primary" aria-hidden /> {t('home.safeTitle')}
            </p>
            <p className="text-sm text-muted-foreground">{t('home.safeText')}</p>
          </li>
        </ul>
      </section>
    </div>
  );
}

function SectionTitle({ id, title, description, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-xl font-semibold sm:text-2xl">
          {title}
        </h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}
