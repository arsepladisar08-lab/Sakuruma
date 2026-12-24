import { useMemo, useState } from 'react';
import { buildCalmInsights, type CalmInsightInput } from '../../lib/calmInsights';
import { MatIcon } from '../ui/StitchGraphics';

export function CalmInsightsStrip(props: CalmInsightInput) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const visibleInsights = useMemo(() => {
    const all = buildCalmInsights(props);
    return all.filter((item) => !dismissedIds.includes(item.id));
  }, [
    props.transactions,
    props.budgets,
    props.totalIncome,
    props.totalExpense,
    props.ritualDoneThisMonth,
    props.dayOfMonth,
    dismissedIds,
  ]);

  if (visibleInsights.length === 0) return null;

  const toneClasses = {
    sage: 'bg-pastel-sage/75 text-pastel-sage-ink',
    amber: 'bg-pastel-butter/85 text-pastel-butter-ink',
    sky: 'bg-pastel-sky/75 text-pastel-sky-ink',
  } as const;

  return (
    <section aria-label="Wawasan Tenang" className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
      {visibleInsights.map((item) => (
        <div
          key={item.id}
          className="flex items-start gap-3 rounded-2xl border border-line/65 bg-surface/80 p-3.5"
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${toneClasses[item.tone]}`}
          >
            <MatIcon name={item.icon} size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-ink">{item.title}</p>
              <button
                type="button"
                onClick={() => setDismissedIds((prev) => [...prev, item.id])}
                aria-label={`Tutup wawasan ${item.title}`}
                className="-mr-1 -mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-muted/70 hover:bg-elevated hover:text-ink"
              >
                <MatIcon name="close" size={14} />
              </button>
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.message}</p>
          </div>
        </div>
      ))}
    </section>
  );
}
