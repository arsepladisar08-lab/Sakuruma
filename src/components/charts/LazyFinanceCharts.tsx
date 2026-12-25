import { lazy, Suspense } from 'react';
import type { CashflowPoint, DonutSegment } from '../../lib/chartData';

const LazyCashflowAreaChartInner = lazy(() =>
  import('./FinanceCharts').then((m) => ({ default: m.CashflowAreaChart }))
);
const LazyCategoryDonutChartInner = lazy(() =>
  import('./FinanceCharts').then((m) => ({ default: m.CategoryDonutChart }))
);

function ChartCalmSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`card-surface animate-pulse rounded-[24px] border border-line/60 bg-elevated/45 p-5 ${
        compact ? 'h-[210px]' : 'h-[268px]'
      }`}
    >
      <div className="h-3.5 w-36 rounded-full bg-elevated" />
      <div className="mt-2 h-2.5 w-48 rounded-full bg-elevated/80" />
      <div className="mt-5 h-[120px] w-full rounded-2xl bg-elevated/70" />
    </div>
  );
}

export function CashflowAreaChart(props: {
  series: CashflowPoint[];
  maskAmounts?: boolean;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <Suspense fallback={<ChartCalmSkeleton compact={props.compact} />}>
      <LazyCashflowAreaChartInner {...props} />
    </Suspense>
  );
}

export function CategoryDonutChart(props: {
  segments: DonutSegment[];
  totalLabel?: string;
  maskAmounts?: boolean;
  title?: string;
  subtitle?: string;
  emptyText?: string;
}) {
  return (
    <Suspense fallback={<ChartCalmSkeleton />}>
      <LazyCategoryDonutChartInner {...props} />
    </Suspense>
  );
}
