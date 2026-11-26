import { useState, useRef, useEffect } from 'react';
import { cn } from '@/utils/cn';

export function ClayDropdown({ trigger, children, align = 'right', className }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className={cn('relative inline-block', className)}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div
          className={cn(
            'clay-card absolute mt-2 w-60 p-2 z-50 rounded-2xl',
            align === 'right' ? 'right-0' : 'left-0'
          )}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function ClayTabs({ tabs = [], activeTab, onChange, className }) {
  return (
    <div
      className={cn(
        'clay-inset inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl max-w-full overflow-x-auto',
        className
      )}
      role="tablist"
    >
      {tabs.map((tab) => {
        const active = tab.value === activeTab;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap min-h-[38px]',
              active
                ? 'clay-pill-active text-white'
                : 'text-clay-muted hover:text-clay-navy'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
