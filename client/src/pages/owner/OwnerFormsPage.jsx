import { CatalogGrid } from '@/components/CatalogGrid';
import { msg } from '@/i18n';

export default function OwnerFormsPage() {
  return (
    <div className="grid gap-6 sm:gap-8">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Listing forms')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Each property type has its own form. Try one to see what you will be asked when you list a property. Start a new listing from My listings whenever you are ready.',
          )}
        </p>
      </div>
      <CatalogGrid linkTo={(sub) => `/owner/forms/${sub.key}`} />
    </div>
  );
}
