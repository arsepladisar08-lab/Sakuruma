import React from 'react';
import { motion } from 'framer-motion';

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

export function StaggerContainer({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.045,
            delayChildren: delay,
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
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 12, scale: 0.985 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.32, ease: EASE_PREMIUM },
        },
      }}
      whileHover={interactive ? { y: -2, transition: { duration: 0.16, ease: EASE_PREMIUM } } : undefined}
      whileTap={interactive ? { scale: 0.99 } : undefined}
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
