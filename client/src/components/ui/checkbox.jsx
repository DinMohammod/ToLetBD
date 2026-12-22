import { cn } from '@/lib/utils';

/** A styled native checkbox with its label. The whole row is clickable, which helps on phones. */
function CheckboxField({ id, label, className, ...props }) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-h-10 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent',
        className,
      )}
    >
      <input
        id={id}
        type="checkbox"
        className="size-4 shrink-0 accent-[var(--primary)]"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}

export { CheckboxField };
