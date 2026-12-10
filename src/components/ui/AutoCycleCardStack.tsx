import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { SPRING_CARD, SPRING_SNAPPY } from './MotionPrimitives';
import { MatIcon } from './StitchGraphics';

export interface AutoCycleCardItem {
  id: string;
  icon: string;
  badge: string;
  title: string;
  description: string;
  accentBgClass: string;
  accentTextClass: string;
  layerSurfaceClass: string;
}

export interface AutoCycleCardStackProps {
  items: readonly AutoCycleCardItem[];
  /** Durasi per kartu dalam milidetik. Default 5500ms. */
  intervalMs?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Tap + Auto-Cycle Stacked Card Showcase untuk area hero / edukasi ringkas (mis. LoginPage).
 * - Klik/tap kartu untuk langsung loncat ke kartu berikutnya
 * - Auto-cycle halus dengan progress bar di bawah kartu
 * - Otomatis pause saat hover/focus atau ketika prefers-reduced-motion aktif
 */
export function AutoCycleCardStack({
  items,
  intervalMs = 5500,
  className = '',
  ariaLabel = 'Sorotan fitur utama Sakuruma',
}: AutoCycleCardStackProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = items.length;
  const safeIdx = count > 0 ? activeIdx % count : 0;

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIdx((prev) => (prev + 1) % count);
  }, [count]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIdx((prev) => (prev - 1 + count) % count);
  }, [count]);

  useEffect(() => {
    if (reducedMotion || paused || count <= 1) return;
    const timer = window.setInterval(goNext, intervalMs);
    return () => window.clearInterval(timer);
  }, [reducedMotion, paused, count, intervalMs, goNext]);

  if (count === 0) return null;

  const current = items[safeIdx];
  const nextItem = items[(safeIdx + 1) % count];
  const thirdItem = items[(safeIdx + 2) % count];

  return (
    <div
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goNext();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goPrev();
        }
      }}
      className={`flex flex-col gap-3.5 ${className}`}
    >
      {/* 3-Layer Stacked Card Stage */}
      <div className="relative min-h-[156px] w-full pb-5">
        {/* Back Layer 3 */}
        {count > 2 && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-5 bottom-0 top-4 z-[1] rounded-2xl border opacity-65 shadow-xs transition-all duration-300 ${thirdItem.layerSurfaceClass}`}
            style={reducedMotion ? undefined : { transform: 'rotate(-1.2deg)' }}
          />
        )}

        {/* Middle Layer 2 */}
        {count > 1 && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-2.5 bottom-2.5 top-2 z-[2] rounded-2xl border opacity-90 shadow-xs transition-all duration-300 ${nextItem.layerSurfaceClass}`}
            style={reducedMotion ? undefined : { transform: 'rotate(1deg)' }}
          />
        )}

        {/* Front Interactive Card (Tap to advance) */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.button
            key={current.id}
            type="button"
            onClick={goNext}
            aria-label={`${current.title}. Ketuk untuk lihat fitur berikutnya (${safeIdx + 1} dari ${count}).`}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0.85, y: 12, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -16, scale: 0.97, rotate: -1.5 }
            }
            transition={reducedMotion ? { duration: 0.18 } : SPRING_CARD}
            className="group relative z-[3] flex min-h-[144px] w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${current.accentBgClass} ${current.accentTextClass}`}
                >
                  <MatIcon name={current.icon} size={20} />
                </span>
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {current.badge}
                  </span>
                  <span className="text-sm font-bold text-ink sm:text-[15px]">{current.title}</span>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-[11px] font-semibold text-muted transition group-hover:bg-accent-soft group-hover:text-accent">
                <span>{safeIdx + 1}/{count}</span>
                <MatIcon name="touch_app" size={13} />
              </span>
            </div>

            <p className="text-xs leading-relaxed text-muted sm:text-[13px]">{current.description}</p>

            {/* Smooth Auto-Cycle Progress Track */}
            <div className="h-1 w-full overflow-hidden rounded-full bg-elevated">
              {!reducedMotion && !paused ? (
                <motion.div
                  key={`${current.id}-progress`}
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: intervalMs / 1000, ease: 'linear' }}
                  className="h-full rounded-full bg-accent/80"
                />
              ) : (
                <div
                  className="h-full rounded-full bg-accent/60 transition-[width] duration-300"
                  style={{ width: `${((safeIdx + 1) / count) * 100}%` }}
                />
              )}
            </div>
          </motion.button>
        </AnimatePresence>
      </div>

      {/* Compact Interactive Selector Pills */}
      {count > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Pilih sorotan fitur">
            {items.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  whileTap={reducedMotion ? undefined : { scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setActiveIdx(idx)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                    active
                      ? 'border-accent/40 bg-accent-soft text-accent shadow-xs'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  <MatIcon name={item.icon} size={14} />
                  <span>{item.title}</span>
                </motion.button>
              );
            })}
          </div>

          <span className="hidden text-[11px] font-medium text-muted sm:inline">
            {paused || reducedMotion ? 'Dijeda · Ketuk kartu' : 'Ketuk kartu untuk ganti'}
          </span>
        </div>
      )}
    </div>
  );
}
