import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: 'bn', label: 'বাংলা' },
  { value: 'en', label: 'English' },
];

/** "বাংলা | English" switch. The choice is remembered on this device. */
export function LanguageToggle({ className }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('lang.switchTo')}
      className={cn(
        'flex items-center rounded-full border bg-card p-0.5 text-xs shadow-soft',
        className,
      )}
    >
      {OPTIONS.map((o, i) => (
        <span key={o.value} className="flex items-center">
          {i > 0 && (
            <span className="px-0.5 text-muted-foreground/60" aria-hidden>
              |
            </span>
          )}
          <button
            type="button"
            lang={o.value}
            aria-pressed={lang === o.value}
            onClick={() => lang !== o.value && setLang(o.value)}
            className={cn(
              'rounded-full px-2.5 py-1 font-medium transition-colors duration-150',
              lang === o.value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        </span>
      ))}
    </div>
  );
}
