import { AlertCircle, Inbox, X } from 'lucide-react';
import { ClayCard, ClayButton, ClayModal } from '@/components/clay';
import { useUiStore } from '@/store/useUiStore';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-extrabold text-clay-navy tracking-tight truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs sm:text-sm text-clay-muted mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function SkeletonCard({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <ClayCard key={i} className="animate-pulse h-28">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-200/80 dark:bg-slate-700/60" />
            <div className="space-y-2 flex-1">
              <div className="h-3 w-24 rounded bg-slate-200/80 dark:bg-slate-700/60" />
              <div className="h-6 w-20 rounded bg-slate-200/80 dark:bg-slate-700/60" />
            </div>
          </div>
        </ClayCard>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <ClayCard className="animate-pulse space-y-3">
      <div className="h-8 w-full rounded-xl bg-slate-200/80 dark:bg-slate-700/60" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 w-full rounded-xl bg-slate-200/60 dark:bg-slate-700/40" />
      ))}
    </ClayCard>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = 'No records found', description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      <div className="w-14 h-14 rounded-2xl clay-card-sm flex items-center justify-center text-teal-600 dark:text-teal-300 mb-3">
        <Icon className="w-6 h-6" />
      </div>
      <h4 className="text-base font-bold text-clay-navy">{title}</h4>
      {description && <p className="text-xs sm:text-sm text-clay-muted mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message = 'Unable to load records.', onRetry }) {
  return (
    <ClayCard className="flex flex-col items-center justify-center text-center py-10">
      <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-900/40 text-rose-600 flex items-center justify-center mb-3">
        <AlertCircle className="w-6 h-6" />
      </div>
      <p className="text-sm font-semibold text-clay-navy">{message}</p>
      {onRetry && (
        <ClayButton variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Retry
        </ClayButton>
      )}
    </ClayCard>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', loading }) {
  return (
    <ClayModal
      open={open}
      onClose={onClose}
      title={title || 'Confirm Action'}
      maxWidth="max-w-md"
      footer={
        <>
          <ClayButton variant="secondary" onClick={onClose}>
            Cancel
          </ClayButton>
          <ClayButton variant="danger" loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </ClayButton>
        </>
      }
    >
      <p className="text-sm text-clay-muted">{message}</p>
    </ClayModal>
  );
}

export function ToastViewport() {
  const { toasts, dismissToast } = useUiStore();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="clay-card p-3.5 flex items-start gap-3 border-l-4 border-l-teal-500 animate-slideUp"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-clay-navy">{t.title}</p>
            {t.message && <p className="text-xs text-clay-muted mt-0.5">{t.message}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-clay-muted hover:text-clay-navy p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
