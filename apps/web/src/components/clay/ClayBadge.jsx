import { cn } from '@/utils/cn';

const TONES = {
  teal: 'bg-teal-100/90 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200 border-teal-200/70 dark:border-teal-700/50',
  mint: 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 border-emerald-200/70 dark:border-emerald-700/50',
  sky: 'bg-sky-100/90 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200 border-sky-200/70 dark:border-sky-700/50',
  lavender: 'bg-indigo-100/90 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200 border-indigo-200/70 dark:border-indigo-700/50',
  amber: 'bg-amber-100/90 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 border-amber-200/70 dark:border-amber-700/50',
  red: 'bg-rose-100/90 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200 border-rose-200/70 dark:border-rose-700/50',
  slate: 'bg-slate-100/90 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/50',
};

export function ClayBadge({ children, tone = 'teal', className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap',
        TONES[tone] || TONES.slate,
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status) {
  const s = String(status || '').toUpperCase();
  if (['CONFIRMED', 'COMPLETED', 'VERIFIED', 'PAID', 'AVAILABLE', 'ACTIVE', 'DISPENSED', 'GIVEN', 'SETTLED', 'APPROVED', 'PRESENT'].includes(s)) {
    return 'mint';
  }
  if (['REQUESTED', 'WAITING', 'ORDERED', 'SAMPLE_PENDING', 'DRAFT', 'PENDING', 'ADMITTED', 'SIGNED', 'SUBMITTED'].includes(s)) {
    return 'sky';
  }
  if (['IN_PROGRESS', 'IN_CONSULTATION', 'PROCESSING', 'COLLECTED', 'UNDER_REVIEW', 'PARTIALLY_PAID', 'PARTIALLY_DISPENSED', 'CLEANING', 'UNDER_TREATMENT'].includes(s)) {
    return 'lavender';
  }
  if (['PARTIALLY_APPROVED', 'PARTIALLY_REFUNDED', 'URGENT', 'LOW', 'HIGH', 'RESERVED', 'HALF_DAY'].includes(s)) {
    return 'amber';
  }
  if (['CANCELLED', 'NO_SHOW', 'REJECTED', 'CRITICAL_LOW', 'CRITICAL_HIGH', 'REFUNDED', 'MAINTENANCE', 'OCCUPIED', 'ABSENT', 'STAT'].includes(s)) {
    return 'red';
  }
  return 'slate';
}
