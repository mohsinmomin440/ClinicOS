import { ClayCard } from './ClayCard';
import { ClayButton } from './ClayButton';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function ClayTableContainer({
  columns = [],
  rows = [],
  keyField = 'id',
  renderMobileCard,
  emptyState,
  meta,
  onPageChange,
}) {
  if (!rows.length && emptyState) {
    return <ClayCard>{emptyState}</ClayCard>;
  }

  return (
    <ClayCard padding="p-0 overflow-hidden">
      {/* Mobile Card List (< md) when custom mobile card renderer is supplied */}
      {renderMobileCard && (
        <div className="md:hidden divide-y divide-slate-200/50 dark:divide-slate-700/50">
          {rows.map((row, idx) => (
            <div key={row[keyField] || idx} className="p-4">
              {renderMobileCard(row, idx)}
            </div>
          ))}
        </div>
      )}

      {/* Desktop / Tablet Table (or universal responsive table when no mobile card is supplied) */}
      <div className={renderMobileCard ? 'hidden md:block overflow-x-auto' : 'overflow-x-auto'}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/70 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-900/30">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-clay-muted whitespace-nowrap"
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/50 dark:divide-slate-700/50 text-sm">
            {rows.map((row, idx) => (
              <tr
                key={row[keyField] || idx}
                className="hover:bg-teal-50/40 dark:hover:bg-slate-800/40 transition-colors"
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3.5 text-clay-navy align-middle">
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && meta.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200/60 dark:border-slate-700/60 text-xs text-clay-muted">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} records)
          </span>
          <div className="flex items-center gap-2">
            <ClayButton
              size="sm"
              variant="secondary"
              disabled={meta.page <= 1}
              onClick={() => onPageChange?.(meta.page - 1)}
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </ClayButton>
            <ClayButton
              size="sm"
              variant="secondary"
              disabled={meta.page >= meta.totalPages}
              onClick={() => onPageChange?.(meta.page + 1)}
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </ClayButton>
          </div>
        </div>
      )}
    </ClayCard>
  );
}
