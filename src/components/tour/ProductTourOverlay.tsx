import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { MatIcon } from '../ui/StitchGraphics';
import { TourMascot } from './TourMascot';
import {
  SAKURUMA_TOUR_STEPS,
  TOUR_CONFIG,
  type TourLifecycleHelpers,
  type TourStep,
} from './tourConfig';

interface ProductTourOverlayProps {
  open: boolean;
  onClose: (reason: 'completed' | 'skipped') => void;
  lifecycleHelpers: TourLifecycleHelpers;
  steps?: TourStep[];
  mascotEnabled?: boolean;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const SPOTLIGHT_PAD = 8;

function findVisibleTarget(selector: string): HTMLElement | null {
  const parts = selector
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const part of parts) {
    const nodes = document.querySelectorAll<HTMLElement>(part);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0'
      ) {
        return el;
      }
    }
  }
  return null;
}

export function ProductTourOverlay({
  open,
  onClose,
  lifecycleHelpers,
  steps = SAKURUMA_TOUR_STEPS,
  mascotEnabled = TOUR_CONFIG.mascotEnabled,
}: ProductTourOverlayProps) {
  const reducedMotion = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));
  const [celebrating, setCelebrating] = useState(false);

  const currentStep = steps[stepIndex] || null;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const isMobile = viewport.w < 640;

  // Reset to step 0 when reopened
  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setCelebrating(false);
    }
  }, [open]);

  const measureCurrentTarget = useCallback(() => {
    if (!open || !currentStep) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = findVisibleTarget(currentStep.selector);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setTargetRect({
      top: Math.max(4, r.top - SPOTLIGHT_PAD),
      left: Math.max(4, r.left - SPOTLIGHT_PAD),
      width: Math.min(window.innerWidth - 8, r.width + SPOTLIGHT_PAD * 2),
      height: Math.min(window.innerHeight - 8, r.height + SPOTLIGHT_PAD * 2),
    });
  }, [open, currentStep]);

  // Run lifecycle hooks, auto-scroll target into view, and measure
  useEffect(() => {
    if (!open || !currentStep) return;
    let cancelled = false;

    const prepareStep = async () => {
      if (currentStep.onBeforeStep) {
        await currentStep.onBeforeStep(lifecycleHelpers);
      }
      if (cancelled) return;

      // Tunggu 1-2 frame agar DOM tab/layout selesai render
      window.setTimeout(() => {
        if (cancelled) return;
        const el = findVisibleTarget(currentStep.selector);
        if (el) {
          el.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
            inline: 'nearest',
          });
        }
        measureCurrentTarget();
        window.setTimeout(() => {
          if (!cancelled) {
            measureCurrentTarget();
            currentStep.onEnterStep?.(lifecycleHelpers);
          }
        }, 280);
      }, 60);
    };

    void prepareStep();
    return () => {
      cancelled = true;
    };
  }, [open, stepIndex, currentStep, lifecycleHelpers, measureCurrentTarget, reducedMotion]);

  // Keep spotlight aligned on resize & scroll
  useLayoutEffect(() => {
    if (!open) return;
    const onUpdate = () => measureCurrentTarget();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);
    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
    };
  }, [open, measureCurrentTarget]);

  const finishTour = useCallback(
    (reason: 'completed' | 'skipped') => {
      if (reason === 'completed' && mascotEnabled && !reducedMotion) {
        setCelebrating(true);
        window.setTimeout(() => {
          setCelebrating(false);
          onClose('completed');
        }, 420);
        return;
      }
      onClose(reason);
    },
    [mascotEnabled, onClose, reducedMotion]
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      finishTour('completed');
    } else {
      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
    }
  }, [finishTour, isLast, steps.length]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  // Optional direct click on spotlight target advances step
  useEffect(() => {
    if (!open || !currentStep?.advanceOnTargetClick) return;
    const el = findVisibleTarget(currentStep.selector);
    if (!el) return;
    const onTargetClick = () => {
      handleNext();
    };
    el.addEventListener('click', onTargetClick, { once: true });
    return () => {
      el.removeEventListener('click', onTargetClick);
    };
  }, [open, currentStep, handleNext]);

  // Keyboard navigation (Esc, ArrowLeft, ArrowRight)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour('skipped');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, finishTour, handleNext, handlePrev, isFirst]);

  // Compute adaptive popover coordinates on desktop/tablet
  const computePopoverStyle = (): React.CSSProperties => {
    if (isMobile) {
      return {
        left: 12,
        right: 12,
        bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
      };
    }

    const popW = mascotEnabled ? 430 : 360;
    const popH = 228;
    const margin = 16;

    if (!targetRect) {
      return {
        top: Math.max(margin, (viewport.h - popH) / 2),
        left: Math.max(margin, (viewport.w - popW) / 2),
        width: popW,
      };
    }

    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const spaceRight = viewport.w - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;

    const preferred = currentStep?.placement || 'auto';
    let top = targetRect.top + targetRect.height + 16;
    let left = targetRect.left + targetRect.width / 2 - popW / 2;

    if (preferred === 'right' || (preferred === 'auto' && spaceRight >= popW + 24 && targetRect.width < viewport.w * 0.45)) {
      left = targetRect.left + targetRect.width + 18;
      top = targetRect.top + targetRect.height / 2 - popH / 2;
    } else if (preferred === 'left' || (preferred === 'auto' && spaceLeft >= popW + 24 && targetRect.width < viewport.w * 0.45 && spaceBelow < popH + 24)) {
      left = targetRect.left - popW - 18;
      top = targetRect.top + targetRect.height / 2 - popH / 2;
    } else if ((preferred === 'top' && spaceAbove >= popH + 20) || (spaceBelow < popH + 24 && spaceAbove >= popH + 20)) {
      top = targetRect.top - popH - 16;
    }

    // Clamp cleanly inside viewport so popover is never clipped
    left = Math.max(margin, Math.min(viewport.w - popW - margin, left));
    top = Math.max(margin, Math.min(viewport.h - popH - margin, top));

    return { top, left, width: popW };
  };

  if (!open || !currentStep) return null;

  const popoverStyle = computePopoverStyle();
  const mascotSrc = currentStep.mascotSrc || TOUR_CONFIG.defaultMascotSrc;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[70]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sakuruma-tour-title"
      >
        {/* Darkened Backdrop with Crisp Cutout via SVG Mask */}
        <motion.svg
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.05 : 0.22 }}
          className="fixed inset-0 h-full w-full"
          style={{ pointerEvents: 'auto' }}
          onClick={() => finishTour('skipped')}
          aria-hidden="true"
        >
          <defs>
            <mask id="sakuruma-spotlight-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              {targetRect && (
                <motion.rect
                  animate={{
                    x: targetRect.left,
                    y: targetRect.top,
                    width: targetRect.width,
                    height: targetRect.height,
                  }}
                  transition={
                    reducedMotion
                      ? { duration: 0.01 }
                      : { type: 'spring', stiffness: 320, damping: 30 }
                  }
                  rx="16"
                  ry="16"
                  fill="black"
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="rgba(25, 23, 21, 0.62)"
            mask="url(#sakuruma-spotlight-mask)"
          />
        </motion.svg>

        {/* Animated Spotlight Frame + Soft Pulse Glow Ring */}
        {targetRect && (
          <motion.div
            animate={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
            }}
            transition={
              reducedMotion
                ? { duration: 0.01 }
                : { type: 'spring', stiffness: 320, damping: 30 }
            }
            className="pointer-events-none fixed rounded-2xl border-2 border-accent shadow-[0_0_0_4px_rgba(174,66,31,0.22)]"
            aria-hidden="true"
          >
            {!reducedMotion && (
              <motion.span
                animate={{ opacity: [0.55, 0.15, 0.55], scale: [1, 1.03, 1] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute -inset-1.5 rounded-[20px] border-2 border-accent/60"
              />
            )}
          </motion.div>
        )}

        {/* Adaptive Popover Card (with Optional Mascot Guide) */}
        <motion.div
          key={currentStep.id}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
          transition={
            reducedMotion
              ? { duration: 0.05 }
              : { type: 'spring', stiffness: 360, damping: 28 }
          }
          style={popoverStyle}
          className="fixed z-[75] flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4 text-ink shadow-2xl sm:p-5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Row: Step Progress Badge + Close Button */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-bold text-accent">
              {mascotEnabled ? (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <MatIcon name={currentStep.icon} size={14} />
              )}
              <span className="tabular-nums">
                Langkah {stepIndex + 1} / {steps.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => finishTour('skipped')}
              aria-label="Tutup panduan fitur"
              className="tactile flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-muted transition-colors hover:bg-expense-soft hover:text-expense"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Content Row: Optional Mascot + Speech Pointer + Microcopy */}
          <div className="flex items-center gap-3.5">
            {mascotEnabled && (
              <div className="relative flex shrink-0 items-center">
                <TourMascot
                  pose={currentStep.mascotPose}
                  src={mascotSrc}
                  name={TOUR_CONFIG.mascotName}
                  celebrating={celebrating}
                />
                {/* Speech pointer triangle pointing toward dialog text */}
                <span
                  aria-hidden="true"
                  className="-mr-1.5 h-3 w-3 rotate-45 border-b border-l border-line bg-canvas"
                />
              </div>
            )}

            <div
              className={`min-w-0 flex-1 ${
                mascotEnabled
                  ? 'rounded-2xl border border-line bg-canvas px-3.5 py-3'
                  : 'py-0.5'
              }`}
            >
              <h2
                id="sakuruma-tour-title"
                className="text-sm font-bold leading-snug text-ink sm:text-base"
              >
                {currentStep.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {currentStep.description}
              </p>
            </div>
          </div>

          {/* Footer: Animated Step Dots + Navigation Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {/* Step Dots with smooth pill expansion */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {steps.map((s, idx) => {
                const active = idx === stepIndex;
                return (
                  <motion.span
                    key={s.id}
                    animate={{
                      width: active ? 20 : 6,
                      opacity: active ? 1 : 0.4,
                    }}
                    transition={{ duration: reducedMotion ? 0.01 : 0.22 }}
                    className={`h-1.5 rounded-full ${
                      active ? 'bg-accent' : 'bg-muted'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {!isFirst ? (
                <button
                  type="button"
                  onClick={handlePrev}
                  className="tactile inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink transition-transform hover:-translate-y-0.5 hover:bg-elevated active:scale-95"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Kembali</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => finishTour('skipped')}
                  className="tactile inline-flex min-h-[40px] items-center rounded-xl px-2.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  Lewati
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm transition-transform hover:-translate-y-0.5 hover:opacity-95 active:scale-95"
              >
                {isLast ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Mulai Jelajahi!</span>
                  </>
                ) : (
                  <>
                    <span>Lanjut</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
