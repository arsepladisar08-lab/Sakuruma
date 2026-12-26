import { useId, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { CashflowPoint, DonutSegment, PastelTone } from '../../lib/chartData';
import { formatCompactIdr } from '../../lib/stitchHelpers';
import { MoneyText } from '../ui/MoneyText';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

const TONE_STROKE_VAR: Record<PastelTone, string> = {
  sage: 'rgb(var(--pastel-sage-ink-rgb))',
  blush: 'rgb(var(--pastel-blush-ink-rgb))',
  sky: 'rgb(var(--pastel-sky-ink-rgb))',
  lavender: 'rgb(var(--pastel-lavender-ink-rgb))',
  butter: 'rgb(var(--pastel-butter-ink-rgb))',
  peach: 'rgb(var(--pastel-peach-ink-rgb))',
};

const TONE_DOT_CLASS: Record<PastelTone, string> = {
  sage: 'bg-pastel-sage-ink',
  blush: 'bg-pastel-blush-ink',
  sky: 'bg-pastel-sky-ink',
  lavender: 'bg-pastel-lavender-ink',
  butter: 'bg-pastel-butter-ink',
  peach: 'bg-pastel-peach-ink',
};

const TONE_CHIP_CLASS: Record<PastelTone, string> = {
  sage: 'bg-pastel-sage text-pastel-sage-ink',
  blush: 'bg-pastel-blush text-pastel-blush-ink',
  sky: 'bg-pastel-sky text-pastel-sky-ink',
  lavender: 'bg-pastel-lavender text-pastel-lavender-ink',
  butter: 'bg-pastel-butter text-pastel-butter-ink',
  peach: 'bg-pastel-peach text-pastel-peach-ink',
};

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function CashflowAreaChart({
  series,
  maskAmounts = false,
  title = 'Ritme Arus Kas',
  subtitle = 'Perbandingan pemasukan & pengeluaran per 5 hari',
  compact = false,
}: {
  series: CashflowPoint[];
  maskAmounts?: boolean;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const width = 460;
  const height = compact ? 156 : 196;
  const padX = 16;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const { maxVal, incomePts, expensePts, hasData } = useMemo(() => {
    const peak = series.reduce((m, d) => Math.max(m, d.income, d.expense), 0);
    const safeMax = peak > 0 ? peak * 1.14 : 1;
    const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW;

    const inc = series.map((d, idx) => ({
      x: padX + idx * stepX,
      y: padTop + plotH - (d.income / safeMax) * plotH,
    }));
    const exp = series.map((d, idx) => ({
      x: padX + idx * stepX,
      y: padTop + plotH - (d.expense / safeMax) * plotH,
    }));

    return { maxVal: peak, incomePts: inc, expensePts: exp, hasData: peak > 0 };
  }, [series, plotH, plotW]);

  const incomeLine = buildSmoothPath(incomePts);
  const expenseLine = buildSmoothPath(expensePts);
  const baselineY = padTop + plotH;

  const incomeArea =
    incomePts.length > 0
      ? `${incomeLine} L ${incomePts[incomePts.length - 1].x.toFixed(1)} ${baselineY} L ${incomePts[0].x.toFixed(1)} ${baselineY} Z`
      : '';
  const expenseArea =
    expensePts.length > 0
      ? `${expenseLine} L ${expensePts[expensePts.length - 1].x.toFixed(1)} ${baselineY} L ${expensePts[0].x.toFixed(1)} ${baselineY} Z`
      : '';

  const hoveredPoint = activeIdx !== null ? series[activeIdx] : null;

  return (
    <div
      className="card-surface flex h-full flex-col justify-between gap-3 rounded-[22px] p-4 sm:p-5"
      data-testid="cashflow-area-chart"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-ink sm:text-base">{title}</h3>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-pastel-sage-ink">
            <span className="h-2 w-2 rounded-full bg-pastel-sage-ink" />
            Masuk
          </span>
          <span className="inline-flex items-center gap-1.5 text-pastel-blush-ink">
            <span className="h-2 w-2 rounded-full bg-pastel-blush-ink" />
            Keluar
          </span>
        </div>
      </div>

      {!hasData ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/60 py-8 text-center">
          <p className="text-xs font-semibold text-ink">Belum ada arus kas bulan ini</p>
          <p className="mt-0.5 text-[11px] text-muted">Catat pemasukan atau pengeluaran untuk melihat ritmenya.</p>
        </div>
      ) : (
        <>
          <div className="relative mx-auto w-full max-w-[760px]">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="xMidYMid meet"
              className={`w-full overflow-visible ${compact ? 'h-[158px] sm:h-[196px] lg:h-[214px]' : 'h-[180px] sm:h-[220px] lg:h-[236px]'}`}
              role="img"
              aria-label={`${title}: grafik area pemasukan dan pengeluaran bulanan`}
            >
              <defs>
                <linearGradient id={`inc-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--pastel-sage-ink-rgb))" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="rgb(var(--pastel-sage-ink-rgb))" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id={`exp-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--pastel-blush-ink-rgb))" stopOpacity="0.26" />
                  <stop offset="100%" stopColor="rgb(var(--pastel-blush-ink-rgb))" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Subtle Horizontal Gridlines */}
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotH * (1 - ratio);
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeOpacity="0.65"
                    strokeDasharray={ratio === 1 ? undefined : '3 4'}
                    strokeWidth="1"
                  />
                );
              })}

              {/* Baseline */}
              <line
                x1={padX}
                y1={baselineY}
                x2={width - padX}
                y2={baselineY}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />

              {/* Income Area + Smooth Line */}
              <motion.path
                d={incomeArea}
                fill={`url(#inc-grad-${uid})`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55, ease: EASE_PREMIUM }}
              />
              <motion.path
                d={incomeLine}
                fill="none"
                stroke="rgb(var(--pastel-sage-ink-rgb))"
                strokeWidth="2.4"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0.2 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.7, ease: EASE_PREMIUM }}
              />

              {/* Expense Area + Smooth Line */}
              <motion.path
                d={expenseArea}
                fill={`url(#exp-grad-${uid})`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.08, ease: EASE_PREMIUM }}
              />
              <motion.path
                d={expenseLine}
                fill="none"
                stroke="rgb(var(--pastel-blush-ink-rgb))"
                strokeWidth="2.4"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0.2 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.75, delay: 0.08, ease: EASE_PREMIUM }}
              />

              {/* Interactive Focus Vertical Guide & Dots */}
              {activeIdx !== null && incomePts[activeIdx] && expensePts[activeIdx] && (
                <g>
                  <line
                    x1={incomePts[activeIdx].x}
                    y1={padTop}
                    x2={incomePts[activeIdx].x}
                    y2={baselineY}
                    stroke="var(--text-primary)"
                    strokeOpacity="0.22"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={incomePts[activeIdx].x}
                    cy={incomePts[activeIdx].y}
                    r="4.5"
                    fill="var(--bg-surface)"
                    stroke="rgb(var(--pastel-sage-ink-rgb))"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx={expensePts[activeIdx].x}
                    cy={expensePts[activeIdx].y}
                    r="4.5"
                    fill="var(--bg-surface)"
                    stroke="rgb(var(--pastel-blush-ink-rgb))"
                    strokeWidth="2.5"
                  />
                </g>
              )}

              {/* X-Axis Labels + Invisible Hover/Tap Targets */}
              {series.map((d, idx) => {
                const pt = incomePts[idx];
                const colW = plotW / Math.max(1, series.length - 1);
                const isSelected = activeIdx === idx;
                return (
                  <g
                    key={d.label}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseLeave={() => setActiveIdx(null)}
                    onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
                  >
                    <rect
                      x={Math.max(0, pt.x - colW / 2)}
                      y={padTop}
                      width={colW}
                      height={plotH + padBottom}
                      fill="transparent"
                    />
                    <text
                      x={pt.x}
                      y={height - 6}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={isSelected ? '700' : '500'}
                      fill={isSelected ? 'var(--text-primary)' : 'var(--text-secondary)'}
                    >
                      Tgl {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Concise Live Readout Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas/85 px-3.5 py-2 text-xs">
            {hoveredPoint ? (
              <>
                <span className="font-semibold text-ink">Tanggal {hoveredPoint.label}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold text-pastel-sage-ink">
                    +<MoneyText amount={hoveredPoint.income} />
                  </span>
                  <span className="font-semibold text-pastel-blush-ink">
                    -<MoneyText amount={hoveredPoint.expense} />
                  </span>
                </div>
              </>
            ) : (
              <>
                <span className="text-muted">Puncak periode 5 hari</span>
                <span className="font-semibold text-ink tabular-nums">
                  {maskAmounts ? 'Rp •••' : formatCompactIdr(maxVal)} · Sentuh grafik untuk detail
                </span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function CategoryDonutChart({
  segments,
  title = 'Distribusi Pengeluaran',
  subtitle = 'Proporsi kategori utama bulan ini',
  totalLabel = 'Total',
  emptyText = 'Belum ada data kategori untuk ditampilkan.',
  maskAmounts = false,
}: {
  segments: DonutSegment[];
  title?: string;
  subtitle?: string;
  totalLabel?: string;
  emptyText?: string;
  maskAmounts?: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const total = useMemo(
    () => segments.reduce((acc, s) => acc + s.amount, 0),
    [segments]
  );

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const arcs = useMemo(() => {
    let offset = 0;
    return segments.map((seg) => {
      const fraction = total > 0 ? seg.amount / total : 0;
      const arcLength = Math.max(0, fraction * circumference - (segments.length > 1 ? 3 : 0));
      const item = {
        ...seg,
        dashArray: `${arcLength.toFixed(2)} ${(circumference - arcLength).toFixed(2)}`,
        dashOffset: -offset,
      };
      offset += fraction * circumference;
      return item;
    });
  }, [segments, total, circumference]);

  const activeSeg = segments.find((s) => s.id === activeId) ?? null;

  return (
    <div
      className="card-surface flex h-full flex-col gap-4 rounded-2xl p-5"
      data-testid="category-donut-chart"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold text-ink sm:text-base">{title}</h3>
        <p className="text-xs text-muted">{subtitle}</p>
      </div>

      {segments.length === 0 || total <= 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/60 py-8 text-center">
          <p className="text-xs font-medium text-muted">{emptyText}</p>
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-5">
          {/* Interactive SVG Donut */}
          <div className="relative mx-auto flex h-[144px] w-[144px] shrink-0 items-center justify-center sm:mx-0">
            <svg
              viewBox="0 0 148 148"
              className="h-full w-full -rotate-90"
              role="img"
              aria-label={`${title}: diagram donat komposisi`}
            >
              <circle
                cx="74"
                cy="74"
                r={radius}
                fill="none"
                stroke="var(--bg-elevated)"
                strokeWidth="16"
              />
              {arcs.map((arc, idx) => {
                const isSelected = activeId === arc.id;
                const dimmed = activeId !== null && !isSelected;
                return (
                  <motion.circle
                    key={arc.id}
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke={TONE_STROKE_VAR[arc.tone]}
                    strokeWidth={isSelected ? 19 : 16}
                    strokeLinecap="butt"
                    strokeDasharray={arc.dashArray}
                    initial={{ strokeDashoffset: circumference, opacity: 0.2 }}
                    animate={{
                      strokeDashoffset: arc.dashOffset,
                      opacity: dimmed ? 0.35 : 1,
                    }}
                    transition={{
                      duration: 0.65,
                      delay: idx * 0.05,
                      ease: EASE_PREMIUM,
                    }}
                    className="cursor-pointer transition-[stroke-width]"
                    onMouseEnter={() => setActiveId(arc.id)}
                    onMouseLeave={() => setActiveId(null)}
                    onClick={() => setActiveId((prev) => (prev === arc.id ? null : arc.id))}
                  />
                );
              })}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="max-w-[88px] truncate text-[10px] font-semibold uppercase tracking-wider text-muted">
                {activeSeg ? activeSeg.label : totalLabel}
              </span>
              <span className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                {activeSeg
                  ? `${activeSeg.percent}%`
                  : maskAmounts
                    ? 'Rp •••'
                    : formatCompactIdr(total)}
              </span>
              {activeSeg && (
                <span className="text-[10px] font-medium text-muted tabular-nums">
                  {maskAmounts ? 'Rp •••' : formatCompactIdr(activeSeg.amount)}
                </span>
              )}
            </div>
          </div>

          {/* Compact Synchronized Legend */}
          <div className="flex w-full min-w-0 flex-1 flex-col gap-1.5">
            {segments.map((seg) => {
              const isSelected = activeId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onMouseEnter={() => setActiveId(seg.id)}
                  onMouseLeave={() => setActiveId(null)}
                  onClick={() => setActiveId((prev) => (prev === seg.id ? null : seg.id))}
                  className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                    isSelected ? 'bg-elevated' : 'hover:bg-canvas'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE_DOT_CLASS[seg.tone]}`} />
                    <span className="truncate text-xs font-medium text-ink">{seg.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="text-[11px] font-medium text-muted">
                      {maskAmounts ? 'Rp •••' : formatCompactIdr(seg.amount)}
                    </span>
                    <span className={`min-w-[34px] rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold ${TONE_CHIP_CLASS[seg.tone]}`}>
                      {seg.percent}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
