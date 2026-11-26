import { Search } from 'lucide-react';
import { ClayCard } from './ClayCard';
import { cn } from '@/utils/cn';

export function ClayChartCard({ title, icon: Icon, rightControl, children, className }) {
  return (
    <ClayCard className={cn('flex flex-col min-w-0', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <span className="w-8 h-8 rounded-xl clay-card-sm flex items-center justify-center text-teal-600 dark:text-teal-300 shrink-0">
              <Icon className="w-4 h-4" />
            </span>
          )}
          <h3 className="text-base sm:text-lg font-bold text-clay-navy truncate">{title}</h3>
        </div>
        {rightControl}
      </div>
      <div className="w-full min-w-0 flex-1">{children}</div>
    </ClayCard>
  );
}

export function ClaySearchBar({ value, onChange, onClick, placeholder = 'Search patients, doctors... (Ctrl + K)', readOnly = false, className }) {
  return (
    <div className={cn('relative flex items-center w-full max-w-md min-w-0', className)}>
      <Search className="w-4 h-4 text-clay-muted absolute left-4 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={onChange}
        onClick={onClick}
        readOnly={readOnly}
        placeholder={placeholder}
        className="clay-card-sm w-full pl-11 pr-4 py-2.5 rounded-full text-sm text-clay-navy placeholder:text-clay-muted/80 focus:outline-none focus:ring-2 focus:ring-teal-500/40 min-h-[42px] cursor-pointer sm:cursor-text"
      />
    </div>
  );
}

export function ClayNotification({ title, message, time, isRead, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full text-left p-3 rounded-2xl transition-all flex items-start gap-3',
        isRead
          ? 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50 opacity-80'
          : 'clay-card-sm border-l-4 border-l-teal-500'
      )}
    >
      <span
        className={cn(
          'w-2.5 h-2.5 rounded-full mt-1.5 shrink-0',
          isRead ? 'bg-slate-300 dark:bg-slate-600' : 'bg-teal-500'
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-clay-navy truncate">{title}</p>
        <p className="text-xs text-clay-muted line-clamp-2 mt-0.5">{message}</p>
        {time && <p className="text-[11px] text-clay-muted/80 mt-1">{time}</p>}
      </div>
    </button>
  );
}
