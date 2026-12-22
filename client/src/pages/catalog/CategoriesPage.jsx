import { CatalogGrid } from '@/components/CatalogGrid';
import { msg } from '@/i18n';

export default function CategoriesPage() {
  return (
    <div className="grid gap-6 sm:gap-8">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Categories')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Homes, business spaces, event venues and billboards. Pick a type to see what its listings include.',
          )}
        </p>
      </div>
      <CatalogGrid linkTo={(sub) => `/categories/${sub.key}`} />
    </div>
  );
}
