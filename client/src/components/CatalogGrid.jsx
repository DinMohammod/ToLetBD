import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { iconFor, t, useCatalog } from '@/lib/catalog';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

/**
 * All categories with their subcategories as tappable cards. linkTo(subcategory) decides where a card
 * goes, so the public browser and the owner form preview can share it.
 */
export function CatalogGrid({ linkTo }) {
  const { data: categories, isLoading, error } = useCatalog();
  const { hash } = useLocation();

  // Links like /categories#event jump to that category once the list has loaded.
  useEffect(() => {
    if (!categories || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [categories, hash]);

  if (isLoading) return <LoadingState />;
  if (error)
    return (
      <Alert variant="destructive">{msg('Could not load categories. Please try again.')}</Alert>
    );

  return (
    <div className="grid gap-8 sm:gap-10">
      {categories.map((cat) => {
        const CatIcon = iconFor(cat.icon);
        return (
          <section
            key={cat.key}
            id={cat.key}
            aria-labelledby={`cat-${cat.key}`}
            className="grid scroll-mt-20 gap-3 sm:gap-4"
          >
            <h2
              id={`cat-${cat.key}`}
              className="flex items-center gap-2 text-lg font-semibold sm:text-xl"
            >
              <CatIcon className="size-5 text-primary sm:size-6" aria-hidden />
              {t(cat.name)}
              {cat.name.bn && (
                <span className="text-sm font-normal text-muted-foreground">{cat.name.bn}</span>
              )}
            </h2>
            <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
              {cat.subcategories.map((sub) => {
                const SubIcon = iconFor(sub.icon);
                return (
                  <li key={sub.key}>
                    <Link
                      to={linkTo(sub)}
                      className="group flex h-full items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift sm:p-4"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground">
                        <SubIcon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t(sub.name)}</span>
                        {sub.name.bn && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {sub.name.bn}
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
