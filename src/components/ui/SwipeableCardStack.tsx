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

export type StackLayerTheme = 'lavender' | 'sky' | 'peach' | 'sage' | 'butter' | 'surface';

const LAYER_STYLES: Record<StackLayerTheme, string> = {
  lavender: 'border-pastel-lavender-line bg-pastel-lavender',
  sky: 'border-pastel-sky-line bg-pastel-sky',
  peach: 'border-pastel-peach-line bg-pastel-peach',
  sage: 'border-pastel-sage-line bg-pastel-sage',
  butter: 'border-pastel-butter-line bg-pastel-butter',
  surface: 'border-line bg-surface',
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
  onGoNext: () => void;
  onGoPrev: () => void;
  children: (isDragging: boolean) => React.ReactNode;
}

/**
 * Isolated per-card motion layer so entering and exiting cards never share
 * the same horizontal MotionValue during AnimatePresence transitions.
 */
const SwipeableFrontCard = forwardRef<HTMLDivElement, FrontCardProps>(function SwipeableFrontCard(
  { direction, canSwipe, frontTheme, dragProgress, onGoNext, onGoPrev, children },
  ref
) {
  const [isDragging, setIsDragging] = useState(false);
  const localX = useMotionValue(0);
  const rotate = useTransform(localX, [-220, 0, 220], [-7, 0, 7]);
  const nextCueOpacity = useTransform(localX, [-110, -32, 0], [1, 0.45, 0]);
  const prevCueOpacity = useTransform(localX, [0, 32, 110], [0, 0.45, 1]);

  useMotionValueEvent(localX, 'change', (v) => {
    dragProgress.set(Math.min(1, Math.abs(v) / 140));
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
    const swipedLeft = info.offset.x < -56 || currentX < -56 || info.velocity.x < -380;
    const swipedRight = info.offset.x > 56 || currentX > 56 || info.velocity.x > 380;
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
      dragElastic={0.72}
      dragMomentum={false}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={handleDragEnd}
      style={{
        x: localX,
        rotate,
        boxShadow: isDragging ? 'var(--shadow-elevated)' : 'var(--shadow-card)',
      }}
      variants={{
        enter: (dir: number) => ({
          x: dir > 0 ? 48 : -48,
          y: 8,
          scale: 0.95,
          opacity: 0,
        }),
        center: {
          x: 0,
          y: 0,
          scale: 1,
          opacity: 1,
          transition: SPRING_CARD,
        },
        exit: (dir: number) => ({
          x: dir > 0 ? -220 : 220,
          y: 10,
          scale: 0.94,
          opacity: 0,
          transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
        }),
      }}
      initial="enter"
      animate="center"
      exit="exit"
      className={`relative z-[3] h-full w-full rounded-[22px] border ${frontTheme} ${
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

/**
 * Interactive 3-layer physics-driven Swipeable Card Stack with depth scale,
 * real-time drag tilt, directional cue, and spring-promoted background layers.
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

  const count = items.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;

  // Shared normalized drag progress drives background depth promotion cleanly
  const dragProgress = useMotionValue(0);
  const midScale = useTransform(dragProgress, [0, 1], [0.96, 0.988]);
  const midY = useTransform(dragProgress, [0, 1], [10, 4]);
  const midX = useTransform(dragProgress, [0, 1], [8, 3]);
  const backScale = useTransform(dragProgress, [0, 1], [0.92, 0.955]);
  const backY = useTransform(dragProgress, [0, 1], [20, 12]);
  const backX = useTransform(dragProgress, [0, 1], [16, 9]);

  const goNext = () => {
    if (count <= 1) return;
    setDirection(1);
    onIndexChange(cycleDeckIndex(safeIndex, 1, count));
  };

  const goPrev = () => {
    if (count <= 1) return;
    setDirection(-1);
    onIndexChange(cycleDeckIndex(safeIndex, -1, count));
  };

  if (count === 0) return null;

  const activeItem = items[safeIndex];
  const activeKey = getKey(activeItem, safeIndex);
  const hasSecond = count > 1;
  const hasThird = count > 2;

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
      className={`relative isolate select-none pb-5 pr-4 outline-none ${className}`}
    >
      <div className={`relative w-full ${minHeightClass}`}>
        {/* Depth Layer 3 (Furthest Back Card) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: backScale,
            y: backY,
            x: backX,
            opacity: hasThird ? 0.82 : 0.48,
          }}
          className={`pointer-events-none absolute inset-0 z-[1] rounded-[22px] border shadow-sm transition-colors ${backTheme}`}
        />

        {/* Depth Layer 2 (Middle Peek Card) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: midScale,
            y: midY,
            x: midX,
            opacity: hasSecond ? 0.94 : 0.68,
          }}
          className={`pointer-events-none absolute inset-0 z-[2] rounded-[22px] border shadow-sm transition-colors ${midTheme}`}
        />

        {/* Depth Layer 1 (Active Interactive Front Card) */}
        <AnimatePresence initial={false} mode="wait" custom={direction}>
          <SwipeableFrontCard
            key={activeKey}
            direction={direction}
            canSwipe={count > 1}
            frontTheme={frontTheme}
            dragProgress={dragProgress}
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
