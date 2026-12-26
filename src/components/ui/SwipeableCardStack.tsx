import React, { forwardRef, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type PanInfo,
} from 'framer-motion';
import { cycleDeckIndex } from '../../lib/stitchHelpers';
import { SPRING_CARD, SPRING_SNAPPY } from './MotionPrimitives';
import { MatIcon } from './StitchGraphics';

export type StackLayerTheme =
  | 'lavender'
  | 'sky'
  | 'peach'
  | 'sage'
  | 'butter'
  | 'surface'
  | 'dark'
  | 'darkMid'
  | 'darkBack';

export type SwipeCueTone = 'neutral' | 'income' | 'expense';

const LAYER_STYLES: Record<StackLayerTheme, string> = {
  lavender: 'border-pastel-lavender-line bg-pastel-lavender',
  sky: 'border-pastel-sky-line bg-pastel-sky',
  peach: 'border-pastel-peach-line bg-pastel-peach',
  sage: 'border-pastel-sage-line bg-pastel-sage',
  butter: 'border-pastel-butter-line bg-pastel-butter',
  surface: 'border-line bg-surface',
  dark: 'border-dark-outline-variant bg-dark-surface text-dark-on-surface',
  darkMid: 'border-dark-outline-variant bg-[#24201E] text-dark-on-surface',
  darkBack: 'border-dark-outline-variant/80 bg-[#302B28] text-dark-on-surface',
};

const CUE_BADGE_STYLES: Record<SwipeCueTone, string> = {
  neutral: 'border border-white/15 bg-dark-surface/90 text-dark-on-surface shadow-md',
  income: 'border border-income/40 bg-income text-white shadow-md',
  expense: 'border border-expense/40 bg-expense text-white shadow-md',
};

const CUE_TINT_STYLES: Record<SwipeCueTone, string> = {
  neutral: 'from-accent/10 via-transparent to-transparent',
  income: 'from-income/18 via-income/5 to-transparent',
  expense: 'from-expense/18 via-expense/5 to-transparent',
};

function triggerHaptic(ms = 8): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Abaikan jika perangkat tidak mendukung haptic
  }
}

export interface SwipeableCardStackProps<T> {
  items: readonly T[];
  activeIndex: number;
  onIndexChange: (nextIndex: number) => void;
  getKey: (item: T, index: number) => string;
  renderCard: (
    item: T,
    index: number,
    controls: { goNext: () => void; goPrev: () => void; isDragging: boolean }
  ) => React.ReactNode;
  /** Pastel surface theme for each depth layer (front, middle, back). */
  layerThemes?: [StackLayerTheme, StackLayerTheme, StackLayerTheme];
  /** Optional minimum height class to keep stack height rock-solid while cards transition. */
  minHeightClass?: string;
  className?: string;
  ariaLabel?: string;
  testId?: string;
  /** Izinkan swipe meski tinggal 1 kartu (berguna untuk mode triage Inbox Drafts). */
  allowSingleSwipe?: boolean;
  /** Callback khusus saat kartu digeser ke kiri (default: goNext). */
  onSwipeLeft?: (item: T, index: number) => void;
  /** Callback khusus saat kartu digeser ke kanan (default: goPrev). */
  onSwipeRight?: (item: T, index: number) => void;
  /** Label badge saat kartu digeser ke kiri. */
  leftCueLabel?: string;
  /** Label badge saat kartu digeser ke kanan. */
  rightCueLabel?: string;
  /** Warna semantik badge & tint saat kartu digeser ke kiri. */
  leftCueTone?: SwipeCueTone;
  /** Warna semantik badge & tint saat kartu digeser ke kanan. */
  rightCueTone?: SwipeCueTone;
  /** Ikon Material Symbols opsional untuk badge kiri/kanan. */
  leftCueIcon?: string;
  rightCueIcon?: string;
  /** Tampilkan bar kontrol premium (dot interaktif + prev/next + counter) di bawah tumpukan. */
  showControls?: boolean;
  /** Tampilkan tombol panah kiri/kanan pada dock kontrol (default: true). */
  showArrows?: boolean;
  /** Tampilkan garis handle tipis di sisi atas kartu sebagai isyarat visual bisa digeser. */
  showGrabHandle?: boolean;
}

interface FrontCardProps {
  direction: number;
  canSwipe: boolean;
  isDarkFront: boolean;
  frontTheme: string;
  dragProgress: MotionValue<number>;
  reducedMotion: boolean;
  leftCueLabel: string;
  rightCueLabel: string;
  leftCueTone: SwipeCueTone;
  rightCueTone: SwipeCueTone;
  leftCueIcon?: string;
  rightCueIcon?: string;
  showGrabHandle: boolean;
  onDragDirectionChange: (dir: 1 | -1) => void;
  onCommitLeft: () => void;
  onCommitRight: () => void;
  children: (isDragging: boolean) => React.ReactNode;
}

const COMMIT_DISTANCE = 56;
const COMMIT_VELOCITY = 360;

/**
 * Isolated per-card motion layer so entering and exiting cards never share
 * the same horizontal MotionValue during AnimatePresence popLayout transitions.
 */
const SwipeableFrontCard = forwardRef<HTMLDivElement, FrontCardProps>(function SwipeableFrontCard(
  {
    direction,
    canSwipe,
    isDarkFront,
    frontTheme,
    dragProgress,
    reducedMotion,
    leftCueLabel,
    rightCueLabel,
    leftCueTone,
    rightCueTone,
    leftCueIcon,
    rightCueIcon,
    showGrabHandle,
    onDragDirectionChange,
    onCommitLeft,
    onCommitRight,
    children,
  },
  ref
) {
  const [isDragging, setIsDragging] = useState(false);
  const crossedThresholdRef = useRef(false);

  const localX = useMotionValue(0);
  const rotate = useTransform(localX, [-220, 0, 220], reducedMotion ? [0, 0, 0] : [-9.5, 0, 9.5]);
  const dragScale = useTransform(localX, [-160, 0, 160], reducedMotion ? [1, 1, 1] : [1.016, 1, 1.016]);

  const leftCueOpacity = useTransform(localX, [-115, -24, 0], [1, 0.55, 0]);
  const leftCueScale = useTransform(localX, [-115, -56, -20], [1.05, 1, 0.86]);
  const rightCueOpacity = useTransform(localX, [0, 24, 115], [0, 0.55, 1]);
  const rightCueScale = useTransform(localX, [20, 56, 115], [0.86, 1, 1.05]);

  const leftTintOpacity = useTransform(localX, [-140, -18, 0], [1, 0.25, 0]);
  const rightTintOpacity = useTransform(localX, [0, 18, 140], [0, 0.25, 1]);

  useMotionValueEvent(localX, 'change', (v) => {
    const absV = Math.abs(v);
    dragProgress.set(Math.min(1, absV / 135));
    if (v > 14) onDragDirectionChange(-1);
    else if (v < -14) onDragDirectionChange(1);

    if (!reducedMotion) {
      if (absV >= COMMIT_DISTANCE && !crossedThresholdRef.current) {
        crossedThresholdRef.current = true;
        triggerHaptic(6);
      } else if (absV < COMMIT_DISTANCE - 12 && crossedThresholdRef.current) {
        crossedThresholdRef.current = false;
      }
    }
  });

  useEffect(() => {
    dragProgress.set(0);
    crossedThresholdRef.current = false;
    return () => {
      dragProgress.set(0);
    };
  }, [dragProgress]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    setIsDragging(false);
    crossedThresholdRef.current = false;
    if (!canSwipe) return;
    const currentX = localX.get();
    const swipedLeft =
      info.offset.x < -COMMIT_DISTANCE || currentX < -COMMIT_DISTANCE || info.velocity.x < -COMMIT_VELOCITY;
    const swipedRight =
      info.offset.x > COMMIT_DISTANCE || currentX > COMMIT_DISTANCE || info.velocity.x > COMMIT_VELOCITY;

    if (swipedLeft) {
      if (!reducedMotion) triggerHaptic(10);
      onCommitLeft();
    } else if (swipedRight) {
      if (!reducedMotion) triggerHaptic(10);
      onCommitRight();
    }
  };

  return (
    <motion.div
      ref={ref}
      custom={direction}
      drag={canSwipe ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.82}
      dragMomentum={false}
      onDragStart={() => {
        setIsDragging(true);
        crossedThresholdRef.current = false;
      }}
      onDragEnd={handleDragEnd}
      style={{
        x: localX,
        rotate,
        scale: dragScale,
        boxShadow: isDragging
          ? '0 22px 44px -14px rgba(35, 31, 28, 0.22), 0 6px 14px -4px rgba(35, 31, 28, 0.08)'
          : 'var(--shadow-card)',
      }}
      variants={{
        enter: reducedMotion
          ? { opacity: 0, scale: 0.98, zIndex: 3 }
          : {
              x: 0,
              y: 14,
              scale: 0.945,
              opacity: 0.92,
              zIndex: 3,
            },
        center: {
          x: 0,
          y: 0,
          scale: 1,
          opacity: 1,
          zIndex: 3,
          transition: reducedMotion ? { duration: 0.18 } : SPRING_CARD,
        },
        exit: (dir: number) =>
          reducedMotion
            ? { opacity: 0, zIndex: 5, transition: { duration: 0.16 } }
            : {
                x: dir > 0 ? -280 : 280,
                y: -10,
                rotate: dir > 0 ? -11 : 11,
                scale: 0.94,
                opacity: 0,
                zIndex: 5,
                transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
              },
      }}
      initial="enter"
      animate="center"
      exit="exit"
      className={`relative h-full w-full overflow-hidden rounded-[22px] border transition-[box-shadow] duration-200 ${frontTheme} ${
        canSwipe ? 'cursor-grab touch-pan-y active:cursor-grabbing' : ''
      }`}
    >
      {/* Subtle Top Specular Edge Highlight */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b ${
          isDarkFront ? 'from-white/[0.08] via-white/[0.02] to-transparent' : 'from-white/45 via-white/10 to-transparent'
        }`}
      />

      {/* Tactile Top Grab Pill Affordance */}
      {canSwipe && showGrabHandle && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center"
        >
          <span
            className={`h-1 w-9 rounded-full transition-all duration-200 ${
              isDragging
                ? isDarkFront
                  ? 'w-12 bg-white/45'
                  : 'w-12 bg-ink/30'
                : isDarkFront
                ? 'bg-white/20'
                : 'bg-ink/15'
            }`}
          />
        </div>
      )}

      {/* Dynamic Directional Edge Tint & Stamp Badges */}
      {canSwipe && (
        <>
          <motion.div
            aria-hidden="true"
            style={{ opacity: leftTintOpacity }}
            className={`pointer-events-none absolute inset-0 z-[8] bg-gradient-to-l ${CUE_TINT_STYLES[leftCueTone]}`}
          />
          <motion.div
            aria-hidden="true"
            style={{ opacity: rightTintOpacity }}
            className={`pointer-events-none absolute inset-0 z-[8] bg-gradient-to-r ${CUE_TINT_STYLES[rightCueTone]}`}
          />

          <motion.div
            aria-hidden="true"
            style={{ opacity: leftCueOpacity, scale: leftCueScale }}
            className={`pointer-events-none absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-tight backdrop-blur-md ${CUE_BADGE_STYLES[leftCueTone]}`}
          >
            {leftCueIcon && <MatIcon name={leftCueIcon} size={14} />}
            <span>{leftCueLabel}</span>
          </motion.div>

          <motion.div
            aria-hidden="true"
            style={{ opacity: rightCueOpacity, scale: rightCueScale }}
            className={`pointer-events-none absolute left-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-tight backdrop-blur-md ${CUE_BADGE_STYLES[rightCueTone]}`}
          >
            {rightCueIcon && <MatIcon name={rightCueIcon} size={14} />}
            <span>{rightCueLabel}</span>
          </motion.div>
        </>
      )}

      <div className="relative z-[9] h-full w-full">{children(isDragging)}</div>
    </motion.div>
  );
});

const NOOP = () => {};

/**
 * Premium 3-layer physics-driven Swipeable Card Stack with organic deck fanning,
 * specular sheen, commit-threshold stamp badges, haptic pulse, reduced-motion safety,
 * optional triage callbacks, and optional interactive control dock.
 */
export function SwipeableCardStack<T>({
  items,
  activeIndex,
  onIndexChange,
  getKey,
  renderCard,
  layerThemes = ['peach', 'sage', 'lavender'],
  minHeightClass = 'min-h-[268px]',
  className = '',
  ariaLabel = 'Tumpukan kartu dapat digeser',
  testId,
  allowSingleSwipe = false,
  onSwipeLeft,
  onSwipeRight,
  leftCueLabel = 'Berikutnya →',
  rightCueLabel = '← Sebelumnya',
  leftCueTone = 'neutral',
  rightCueTone = 'neutral',
  leftCueIcon,
  rightCueIcon,
  showControls = false,
  showArrows = true,
  showGrabHandle = true,
}: SwipeableCardStackProps<T>) {
  const reducedMotion = Boolean(useReducedMotion());
  const [direction, setDirection] = useState<number>(1);
  const [peekDirection, setPeekDirection] = useState<1 | -1>(1);

  const count = items.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;
  const canSwipe = count > 1 || (allowSingleSwipe && count === 1);

  // Shared normalized drag progress drives symmetric real-time promotion & un-fanning of cards underneath
  const dragProgress = useMotionValue(0);
  const midScale = useTransform(dragProgress, [0, 1], [0.945, 0.996]);
  const midY = useTransform(dragProgress, [0, 1], [14, 0]);
  const midRotate = useTransform(
    dragProgress,
    [0, 1],
    reducedMotion ? [0, 0] : [peekDirection > 0 ? 1.35 : -1.35, 0]
  );
  const midOpacity = useTransform(dragProgress, [0, 1], [0.93, 1]);

  const backScale = useTransform(dragProgress, [0, 1], [0.89, 0.945]);
  const backY = useTransform(dragProgress, [0, 1], [26, 14]);
  const backRotate = useTransform(
    dragProgress,
    [0, 1],
    reducedMotion ? [0, 0] : [peekDirection > 0 ? -1.55 : 1.55, peekDirection > 0 ? 0.45 : -0.45]
  );

  const goNext = () => {
    if (count <= 1) return;
    setDirection(1);
    setPeekDirection(1);
    onIndexChange(cycleDeckIndex(safeIndex, 1, count));
  };

  const goPrev = () => {
    if (count <= 1) return;
    setDirection(-1);
    setPeekDirection(-1);
    onIndexChange(cycleDeckIndex(safeIndex, -1, count));
  };

  const jumpTo = (targetIdx: number) => {
    if (count <= 1 || targetIdx === safeIndex) return;
    const nextDir: 1 | -1 = targetIdx > safeIndex ? 1 : -1;
    setDirection(nextDir);
    setPeekDirection(nextDir);
    onIndexChange(((targetIdx % count) + count) % count);
  };

  if (count === 0) return null;

  const activeItem = items[safeIndex];
  const activeKey = getKey(activeItem, safeIndex);
  const hasSecond = count > 1;
  const hasThird = count > 2;

  const peekIndex = hasSecond ? cycleDeckIndex(safeIndex, peekDirection, count) : safeIndex;
  const peekItem = items[peekIndex];

  const frontTheme = LAYER_STYLES[layerThemes[0]];
  const midTheme = LAYER_STYLES[layerThemes[1]];
  const backTheme = LAYER_STYLES[layerThemes[2]];
  const isDarkFront =
    layerThemes[0] === 'dark' || layerThemes[0] === 'darkMid' || layerThemes[0] === 'darkBack';

  const handleCommitLeft = () => {
    setDirection(1);
    setPeekDirection(1);
    if (onSwipeLeft) {
      onSwipeLeft(activeItem, safeIndex);
    } else {
      goNext();
    }
  };

  const handleCommitRight = () => {
    setDirection(-1);
    setPeekDirection(-1);
    if (onSwipeRight) {
      onSwipeRight(activeItem, safeIndex);
    } else {
      goPrev();
    }
  };

  // Windowed dot indices for clean pagination even when count > 7
  const maxDots = 7;
  let dotStart = 0;
  if (count > maxDots) {
    dotStart = Math.max(0, Math.min(safeIndex - Math.floor(maxDots / 2), count - maxDots));
  }
  const visibleDotIndices = Array.from(
    { length: Math.min(count, maxDots) },
    (_, offset) => dotStart + offset
  );

  return (
    <div
      data-testid={testId}
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (onSwipeLeft) handleCommitLeft();
          else goNext();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (onSwipeRight) handleCommitRight();
          else goPrev();
        }
      }}
      className={`relative isolate select-none ${showControls && count > 1 ? 'pb-2' : 'pb-7'} outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:rounded-[24px] ${className}`}
    >
      <div className={`relative w-full ${minHeightClass}`}>
        {/* Depth Layer 3 (Furthest Back Card Shell with Subtle Organic Fan) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: backScale,
            y: backY,
            rotate: backRotate,
            opacity: hasThird ? 0.88 : hasSecond ? 0.42 : 0.25,
          }}
          className={`pointer-events-none absolute inset-0 z-[1] rounded-[22px] border shadow-sm transition-colors ${backTheme}`}
        />

        {/* Depth Layer 2 (Real Next/Prev Card Clearly Visible Underneath) */}
        <motion.div
          aria-hidden="true"
          data-testid={testId ? `${testId}-peek-card` : undefined}
          style={{
            scale: midScale,
            y: midY,
            rotate: midRotate,
            opacity: hasSecond ? midOpacity : 0.55,
          }}
          className={`pointer-events-none absolute inset-0 z-[2] overflow-hidden rounded-[22px] border shadow-sm transition-colors ${midTheme}`}
        >
          {hasSecond && (
            <div className="h-full w-full opacity-95">
              {renderCard(peekItem, peekIndex, {
                goNext: NOOP,
                goPrev: NOOP,
                isDragging: false,
              })}
            </div>
          )}
        </motion.div>

        {/* Depth Layer 1 (Active Interactive Front Card — non-blocking popLayout transition) */}
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <SwipeableFrontCard
            key={activeKey}
            direction={direction}
            canSwipe={canSwipe}
            isDarkFront={isDarkFront}
            frontTheme={frontTheme}
            dragProgress={dragProgress}
            reducedMotion={reducedMotion}
            leftCueLabel={leftCueLabel}
            rightCueLabel={rightCueLabel}
            leftCueTone={leftCueTone}
            rightCueTone={rightCueTone}
            leftCueIcon={leftCueIcon}
            rightCueIcon={rightCueIcon}
            showGrabHandle={showGrabHandle}
            onDragDirectionChange={(d) => {
              if (d !== peekDirection) setPeekDirection(d);
            }}
            onCommitLeft={handleCommitLeft}
            onCommitRight={handleCommitRight}
          >
            {(isDragging) => renderCard(activeItem, safeIndex, { goNext, goPrev, isDragging })}
          </SwipeableFrontCard>
        </AnimatePresence>
      </div>

      {/* Optional Premium Deck Control Dock */}
      {showControls && count > 1 && (
        <div
          className={`mt-5 flex items-center gap-3 px-1 ${showArrows ? 'justify-between' : 'justify-center'}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {showArrows && (
            <motion.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: 0.92 }}
              transition={SPRING_SNAPPY}
              onClick={goPrev}
              aria-label="Kartu sebelumnya"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs transition hover:bg-elevated"
            >
              <MatIcon name="chevron_left" size={20} />
            </motion.button>
          )}

          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Pilih kartu">
              {visibleDotIndices.map((idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Kartu ${idx + 1} dari ${count}`}
                    onClick={() => jumpTo(idx)}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      active ? 'w-6 bg-accent' : 'w-2 bg-line hover:bg-muted/60'
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-[11px] font-semibold text-muted tabular-nums">
              {safeIndex + 1} / {count} · Geser kartu
            </span>
          </div>

          {showArrows && (
            <motion.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: 0.92 }}
              transition={SPRING_SNAPPY}
              onClick={goNext}
              aria-label="Kartu berikutnya"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs transition hover:bg-elevated"
            >
              <MatIcon name="chevron_right" size={20} />
            </motion.button>
          )}
        </div>
      )}
    </div>
  );
}
