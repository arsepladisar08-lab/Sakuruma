import React, { forwardRef, useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
  type PanInfo,
} from 'framer-motion';
import { cycleDeckIndex } from '../../lib/stitchHelpers';
import { SPRING_CARD } from './MotionPrimitives';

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

interface SwipeableCardStackProps<T> {
  items: T[];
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
}

interface FrontCardProps {
  direction: number;
  canSwipe: boolean;
  frontTheme: string;
  dragProgress: MotionValue<number>;
  onDragDirectionChange: (dir: 1 | -1) => void;
  onGoNext: () => void;
  onGoPrev: () => void;
  children: (isDragging: boolean) => React.ReactNode;
}

/**
 * Isolated per-card motion layer so entering and exiting cards never share
 * the same horizontal MotionValue during AnimatePresence popLayout transitions.
 */
const SwipeableFrontCard = forwardRef<HTMLDivElement, FrontCardProps>(function SwipeableFrontCard(
  {
    direction,
    canSwipe,
    frontTheme,
    dragProgress,
    onDragDirectionChange,
    onGoNext,
    onGoPrev,
    children,
  },
  ref
) {
  const [isDragging, setIsDragging] = useState(false);
  const localX = useMotionValue(0);
  const rotate = useTransform(localX, [-220, 0, 220], [-8, 0, 8]);
  const nextCueOpacity = useTransform(localX, [-110, -28, 0], [1, 0.5, 0]);
  const prevCueOpacity = useTransform(localX, [0, 28, 110], [0, 0.5, 1]);

  useMotionValueEvent(localX, 'change', (v) => {
    dragProgress.set(Math.min(1, Math.abs(v) / 135));
    if (v > 14) onDragDirectionChange(-1);
    else if (v < -14) onDragDirectionChange(1);
  });

  useEffect(() => {
    dragProgress.set(0);
    return () => {
      dragProgress.set(0);
    };
  }, [dragProgress]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    setIsDragging(false);
    if (!canSwipe) return;
    const currentX = localX.get();
    const swipedLeft = info.offset.x < -54 || currentX < -54 || info.velocity.x < -360;
    const swipedRight = info.offset.x > 54 || currentX > 54 || info.velocity.x > 360;
    if (swipedLeft) {
      onGoNext();
    } else if (swipedRight) {
      onGoPrev();
    }
  };

  return (
    <motion.div
      ref={ref}
      custom={direction}
      drag={canSwipe ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.78}
      dragMomentum={false}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={handleDragEnd}
      style={{
        x: localX,
        rotate,
        boxShadow: isDragging ? 'var(--shadow-elevated)' : 'var(--shadow-card)',
      }}
      variants={{
        enter: {
          x: 0,
          y: 14,
          scale: 0.94,
          opacity: 0.92,
          zIndex: 3,
        },
        center: {
          x: 0,
          y: 0,
          scale: 1,
          opacity: 1,
          zIndex: 3,
          transition: SPRING_CARD,
        },
        exit: (dir: number) => ({
          x: dir > 0 ? -250 : 250,
          y: -8,
          rotate: dir > 0 ? -9 : 9,
          scale: 0.95,
          opacity: 0,
          zIndex: 5,
          transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
        }),
      }}
      initial="enter"
      animate="center"
      exit="exit"
      className={`relative h-full w-full rounded-[22px] border ${frontTheme} ${
        canSwipe ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {canSwipe && (
        <>
          <motion.div
            aria-hidden="true"
            style={{ opacity: nextCueOpacity }}
            className="pointer-events-none absolute right-4 top-4 z-10 rounded-full bg-dark-surface/85 px-2.5 py-1 text-[11px] font-semibold text-dark-on-surface backdrop-blur-sm"
          >
            Berikutnya →
          </motion.div>
          <motion.div
            aria-hidden="true"
            style={{ opacity: prevCueOpacity }}
            className="pointer-events-none absolute left-4 top-4 z-10 rounded-full bg-dark-surface/85 px-2.5 py-1 text-[11px] font-semibold text-dark-on-surface backdrop-blur-sm"
          >
            ← Sebelumnya
          </motion.div>
        </>
      )}

      {children(isDragging)}
    </motion.div>
  );
});

const NOOP = () => {};

/**
 * Interactive 3-layer physics-driven Swipeable Card Stack with authentic next-card
 * peek rendering underneath, real-time drag tilt, directional cue, and spring-promoted depth.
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
}: SwipeableCardStackProps<T>) {
  const [direction, setDirection] = useState<number>(1);
  const [peekDirection, setPeekDirection] = useState<1 | -1>(1);

  const count = items.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;

  // Shared normalized drag progress drives symmetric real-time promotion of the visible next card underneath
  const dragProgress = useMotionValue(0);
  const midScale = useTransform(dragProgress, [0, 1], [0.94, 0.995]);
  const midY = useTransform(dragProgress, [0, 1], [14, 1]);
  const midOpacity = useTransform(dragProgress, [0, 1], [0.92, 1]);

  const backScale = useTransform(dragProgress, [0, 1], [0.885, 0.94]);
  const backY = useTransform(dragProgress, [0, 1], [25, 14]);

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

  return (
    <div
      data-testid={testId}
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goNext();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goPrev();
        }
      }}
      className={`relative isolate select-none pb-7 outline-none ${className}`}
    >
      <div className={`relative w-full ${minHeightClass}`}>
        {/* Depth Layer 3 (Furthest Back Card Shell) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: backScale,
            y: backY,
            opacity: hasThird ? 0.86 : 0.45,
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
            opacity: hasSecond ? midOpacity : 0.65,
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
            canSwipe={count > 1}
            frontTheme={frontTheme}
            dragProgress={dragProgress}
            onDragDirectionChange={(d) => {
              if (d !== peekDirection) setPeekDirection(d);
            }}
            onGoNext={goNext}
            onGoPrev={goPrev}
          >
            {(isDragging) => renderCard(activeItem, safeIndex, { goNext, goPrev, isDragging })}
          </SwipeableFrontCard>
        </AnimatePresence>
      </div>
    </div>
  );
}
