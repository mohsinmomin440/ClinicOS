import { cn } from '@/utils/cn';

const VARIANTS = {
  primary:
    'clay-pill-active text-white hover:brightness-105 active:scale-[0.98]',
  secondary:
    'clay-card-sm text-clay-navy hover:brightness-[1.02] active:scale-[0.98]',
  softTeal:
    'bg-teal-50/90 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/60 shadow-clay-sm hover:bg-teal-100/80',
  danger:
    'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_8px_18px_-5px_rgba(225,29,72,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] hover:brightness-105',
  ghost:
    'bg-transparent hover:bg-white/60 dark:hover:bg-slate-800/60 text-clay-navy',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs rounded-xl min-h-[36px]',
  md: 'px-4 py-2.5 text-sm rounded-2xl min-h-[42px]',
  lg: 'px-6 py-3 text-base rounded-2xl min-h-[48px]',
};

export function ClayButton({
  children,
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  disabled,
  loading,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-teal-500/40 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className
      )}
      {...props}
    >
      {loading && (
        <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
      )}
      {children}
    </button>
  );
}
