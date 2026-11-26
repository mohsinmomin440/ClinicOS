import { cn } from '@/utils/cn';

export function ClayIconButton({ children, className, badgeCount, title, ...props }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={cn(
        'clay-card-sm relative inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full text-clay-navy hover:scale-105 active:scale-95 transition-all focus:outline-none focus:ring-2 focus:ring-teal-500/40 shrink-0',
        className
      )}
      {...props}
    >
      {children}
      {badgeCount > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </button>
  );
}
