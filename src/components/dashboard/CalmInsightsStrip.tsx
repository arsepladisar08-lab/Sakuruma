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

  const toneStyles = {
    sage: {
      card: 'border-pastel-sage-line/90 bg-gradient-to-br from-pastel-sage/45 via-surface to-surface',
      bar: 'bg-income',
      icon: 'bg-pastel-sage text-pastel-sage-ink',
      tag: 'text-pastel-sage-ink',
    },
    amber: {
      card: 'border-pastel-butter-line/90 bg-gradient-to-br from-pastel-butter/50 via-surface to-surface',
      bar: 'bg-[#D97706]',
      icon: 'bg-pastel-butter text-pastel-butter-ink',
      tag: 'text-pastel-butter-ink',
    },
    sky: {
      card: 'border-pastel-sky-line/90 bg-gradient-to-br from-pastel-sky/45 via-surface to-surface',
      bar: 'bg-[#0284C7]',
      icon: 'bg-pastel-sky text-pastel-sky-ink',
      tag: 'text-pastel-sky-ink',
    },
  } as const;

  return (
    <section aria-label="Wawasan Tenang" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-muted">
          <MatIcon name="auto_awesome" size={14} className="text-accent" />
          <span>Wawasan Tenang Bulan Ini</span>
        </div>
        <span className="text-[11px] font-semibold text-muted/80">
          {visibleInsights.length} catatan
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {visibleInsights.map((item) => {
          const st = toneStyles[item.tone];
          return (
            <div
              key={item.id}
              className={`relative flex items-start gap-3 overflow-hidden rounded-2xl border p-4 shadow-xs transition-all ${st.card}`}
            >
              <span
                aria-hidden="true"
                className={`absolute bottom-3 left-0 top-3 w-1 rounded-r-full ${st.bar}`}
              />
              <span
                className={`ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-xs ${st.icon}`}
              >
                <MatIcon name={item.icon} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className={`text-xs font-extrabold leading-snug ${st.tag}`}>{item.title}</p>
                  <button
                    type="button"
                    onClick={() => setDismissedIds((prev) => [...prev, item.id])}
                    aria-label={`Tutup wawasan ${item.title}`}
                    className="-mr-1 -mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-muted/70 hover:bg-elevated hover:text-ink"
                  >
                    <MatIcon name="close" size={14} />
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.message}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
