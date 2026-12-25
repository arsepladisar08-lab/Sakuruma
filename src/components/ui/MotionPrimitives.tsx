import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import {
  getRevealOffsetY,
  getWindowScrollDirection,
  type ScrollDirection,
} from '../../lib/motionHelpers';

export const EASE_PREMIUM: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.72,
};

export const SPRING_CARD = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 29,
  mass: 0.82,
};

export const SPRING_PLAYFUL = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 22,
  mass: 0.78,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 26,
  mass: 0.9,
};

/**
 * Bidirectional Scroll Staggered Reveal Container.
 * Re-triggers smoothly when entering viewport scrolling BOTH down and up.
 */
export function StaggerContainer({
  children,
  className = '',
  delay = 0,
  stagger = 0.055,
  bidirectional = true,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  stagger?: number;
  bidirectional?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, {
    once: !bidirectional,
    amount: 'some',
    margin: '-18px 0px -18px 0px',
  });
  const [entryDir, setEntryDir] = useState<ScrollDirection>('down');

  useEffect(() => {
    if (inView) {
      setEntryDir(getWindowScrollDirection());
    }
  }, [inView]);

  const animateState = prefersReduced ? 'visible' : inView ? 'visible' : 'hidden';

  return (
    <motion.div
      ref={ref}
      initial={prefersReduced ? 'visible' : 'hidden'}
      animate={animateState}
      custom={entryDir}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: prefersReduced ? 0 : stagger,
            staggerDirection: entryDir === 'up' ? -1 : 1,
            delayChildren: prefersReduced ? 0 : delay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: (dir: ScrollDirection = 'down') => ({
          opacity: 0,
          y: prefersReduced ? 0 : getRevealOffsetY(dir, 18),
          scale: prefersReduced ? 1 : 0.98,
        }),
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            duration: prefersReduced ? 0 : 0.38,
            ease: EASE_PREMIUM,
          },
        },
      }}
      whileHover={
        interactive && !prefersReduced
          ? { y: -2, transition: { duration: 0.16, ease: EASE_PREMIUM } }
          : undefined
      }
      whileTap={interactive && !prefersReduced ? { scale: 0.99 } : undefined}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Single-block bidirectional scroll reveal for standalone editorial sections.
 */
export function BidirectionalReveal({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, {
    once: false,
    amount: 'some',
    margin: '-18px 0px -18px 0px',
  });
  const [entryDir, setEntryDir] = useState<ScrollDirection>('down');

  useEffect(() => {
    if (inView) {
      setEntryDir(getWindowScrollDirection());
    }
  }, [inView]);

  return (
    <motion.div
      ref={ref}
      initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
      animate={
        prefersReduced || inView
          ? { opacity: 1, y: 0 }
          : { opacity: 0, y: getRevealOffsetY(entryDir, 18) }
      }
      transition={{ duration: prefersReduced ? 0 : 0.42, delay: prefersReduced ? 0 : delay, ease: EASE_PREMIUM }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  className = '',
  activePillClass = 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on shadow-sm',
  activeTextClass = 'text-dark-on-surface dark:text-accent-on',
  size = 'md',
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  ariaLabel: string;
  className?: string;
  activePillClass?: string;
  activeTextClass?: string;
  size?: 'sm' | 'md';
}) {
  const btnHeight = size === 'sm' ? 'min-h-[36px] px-3 text-xs' : 'min-h-[40px] px-4 text-xs';
  const isFullWidth = className.includes('w-full');
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${isFullWidth ? 'flex' : 'inline-flex'} items-center gap-1 rounded-full border border-line bg-surface p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${isFullWidth ? '' : 'sm:flex-none'} ${btnHeight} ${
              active ? '' : 'text-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_SNAPPY}
                className={`absolute inset-0 rounded-full ${activePillClass}`}
              />
            )}
            <span className={`relative z-10 inline-flex items-center gap-1.5 ${active ? activeTextClass : ''}`}>
              {opt.icon}
              <span>{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
