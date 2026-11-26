import { forwardRef, useId } from 'react';
import { cn } from '@/utils/cn';

export const ClayInput = forwardRef(function ClayInput(
  { label, error, icon: Icon, className, containerClassName, id, ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={cn('w-full min-w-0', containerClassName)}>
      {label && (
        <label htmlFor={fieldId} className="block text-xs font-semibold text-clay-navy/85 mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {Icon && <Icon className="w-4 h-4 text-clay-muted absolute left-3.5 pointer-events-none" />}
        <input
          ref={ref}
          id={fieldId}
          className={cn(
            'clay-inset w-full rounded-2xl px-3.5 py-2.5 text-sm text-clay-navy placeholder:text-clay-muted/70 focus:outline-none focus:ring-2 focus:ring-teal-500/40 transition-all min-h-[42px]',
            Icon && 'pl-10',
            error && 'ring-2 ring-rose-400/70',
            className
          )}
          {...props}
        />
      </div>
      {error && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
});

export const ClayTextarea = forwardRef(function ClayTextarea(
  { label, error, className, containerClassName, rows = 3, id, ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={cn('w-full min-w-0', containerClassName)}>
      {label && (
        <label htmlFor={fieldId} className="block text-xs font-semibold text-clay-navy/85 mb-1.5">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        className={cn(
          'clay-inset w-full rounded-2xl px-3.5 py-2.5 text-sm text-clay-navy placeholder:text-clay-muted/70 focus:outline-none focus:ring-2 focus:ring-teal-500/40 transition-all',
          error && 'ring-2 ring-rose-400/70',
          className
        )}
        {...props}
      />
      {error && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
});
