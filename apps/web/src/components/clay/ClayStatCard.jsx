import { cn } from '@/utils/cn';
import { ClayCard } from './ClayCard';

const POD_STYLES = {
  teal: {
    pod: 'bg-gradient-to-br from-teal-100 to-cyan-200/80 dark:from-teal-900/70 dark:to-cyan-900/50 text-teal-700 dark:text-teal-200',
    stroke: '#0ea5a4',
    fill: 'rgba(14, 165, 164, 0.14)',
  },
  sky: {
    pod: 'bg-gradient-to-br from-sky-100 to-blue-200/80 dark:from-sky-900/70 dark:to-blue-900/50 text-sky-700 dark:text-sky-200',
    stroke: '#38bdf8',
    fill: 'rgba(56, 189, 248, 0.14)',
  },
  lavender: {
    pod: 'bg-gradient-to-br from-violet-100 to-indigo-200/80 dark:from-violet-900/70 dark:to-indigo-900/50 text-violet-700 dark:text-violet-200',
    stroke: '#8b5cf6',
    fill: 'rgba(139, 92, 246, 0.14)',
  },
  emerald: {
    pod: 'bg-gradient-to-br from-emerald-100 to-teal-200/80 dark:from-emerald-900/70 dark:to-teal-900/50 text-emerald-700 dark:text-emerald-200',
    stroke: '#10b981',
    fill: 'rgba(16, 185, 129, 0.14)',
  },
};

export function ClayStatCard({
  label,
  value,
  subValue,
  deltaText,
  tone = 'teal',
  icon: Icon,
  sparkPoints = [22, 26, 20, 30, 28, 36],
  onClick,
  className,
}) {
  const palette = POD_STYLES[tone] || POD_STYLES.teal;

  const max = Math.max(...sparkPoints, 1);
  const min = Math.min(...sparkPoints, 0);
  const span = Math.max(max - min, 1);
  const width = 44;
  const height = 22;
  const pathD = sparkPoints
    .map((pt, i) => {
      const x = (i / Math.max(sparkPoints.length - 1, 1)) * width;
      const y = height - ((pt - min) / span) * (height - 4) - 2;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <ClayCard
      padding="p-4"
      onClick={onClick}
      className={cn(
        'flex items-center justify-between gap-2.5 hover:-translate-y-0.5',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div
          className={cn(
            'w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shadow-clay-sm shrink-0',
            palette.pod
          )}
        >
          {Icon && <Icon className="w-5 h-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-clay-muted truncate">{label}</p>
          <div className="flex items-baseline gap-1 flex-wrap">
            <span className="text-lg sm:text-xl font-extrabold text-clay-navy tracking-tight">
              {value}
            </span>
            {subValue && <span className="text-xs font-semibold text-clay-muted">{subValue}</span>}
          </div>
          {deltaText && (
            <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
              {deltaText}
            </p>
          )}
        </div>
      </div>

      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="shrink-0 hidden sm:block xl:hidden 2xl:block"
        aria-hidden="true"
      >
        <path d={pathD} fill="none" stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </ClayCard>
  );
}
