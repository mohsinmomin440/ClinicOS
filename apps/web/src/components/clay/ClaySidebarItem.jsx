import { NavLink } from 'react-router-dom';
import { cn } from '@/utils/cn';

export function ClaySidebarItem({ to, icon: Icon, label, collapsed, onClick, badge }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm font-semibold transition-all duration-150 min-h-[44px]',
          collapsed && 'justify-center px-2',
          isActive
            ? 'clay-pill-active text-white'
            : 'text-clay-navy/85 hover:bg-white/60 dark:hover:bg-slate-800/50'
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'flex items-center justify-center w-8 h-8 rounded-full shrink-0 transition-all',
              isActive
                ? 'bg-white/20 text-white'
                : 'clay-card-sm text-clay-navy/75 group-hover:text-teal-600 dark:group-hover:text-teal-400'
            )}
          >
            <Icon className="w-4 h-4" />
          </span>
          {!collapsed && <span className="truncate flex-1">{label}</span>}
          {!collapsed && badge > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}
