import { cn } from '@/utils/cn';

export function ClayCard({ children, className, padding = 'p-4 sm:p-6', ...props }) {
  return (
    <div className={cn('clay-card transition-all duration-200 min-w-0', padding, className)} {...props}>
      {children}
    </div>
  );
}
