import { forwardRef, useId } from 'react';
import { cn } from '@/utils/cn';

export const ClaySelect = forwardRef(function ClaySelect(
  { label, error, options = [], children, className, containerClassName, id, ...props },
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
      <select
        ref={ref}
        id={fieldId}
        className={cn(
          'clay-inset w-full rounded-2xl px-3.5 py-2.5 text-sm text-clay-navy focus:outline-none focus:ring-2 focus:ring-teal-500/40 transition-all min-h-[42px]',
          error && 'ring-2 ring-rose-400/70',
          className
        )}
        {...props}
      >
        {children ||
          options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
      </select>
      {error && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
});
