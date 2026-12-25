import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { EASE_PREMIUM } from './MotionPrimitives';
import {
  interpolateCount,
  splitTextIntoLetterWords,
} from '../../lib/motionHelpers';
import { useApp } from '../../context/AppContext';
import { formatIdr } from '../../lib/format';

/* ============================================================================
 * 1. TypewriterText — Typewriter effect with blinking cursor
 * Supports single phrase or gentle cycling phrases with pause-safe reduced motion.
 * ============================================================================ */
export function TypewriterText({
  text,
  phrases,
  speedMs = 34,
  deleteSpeedMs = 20,
  pauseMs = 2400,
  className = '',
  cursorClassName = 'bg-accent',
}: {
  text?: string;
  phrases?: readonly string[];
  speedMs?: number;
  deleteSpeedMs?: number;
  pauseMs?: number;
  className?: string;
  cursorClassName?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });

  const list = phrases && phrases.length > 0 ? phrases : [text || ''];
  const listKey = list.join('\u0001');
  const isCycling = list.length > 1;

  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(prefersReduced ? (list[0]?.length ?? 0) : 0);
  const [deleting, setDeleting] = useState(false);

  // Reset typing cleanly when phrase content changes or element re-enters viewport
  useEffect(() => {
    if (prefersReduced) {
      setPhraseIdx(0);
      setCharCount(list[0]?.length ?? 0);
      setDeleting(false);
      return;
    }
    if (!inView) {
      setCharCount(0);
      setDeleting(false);
    }
  }, [inView, listKey, prefersReduced]);

  useEffect(() => {
    if (prefersReduced || !inView) return;
    const active = list[phraseIdx % list.length] || '';

    if (!deleting && charCount < active.length) {
      const t = window.setTimeout(() => setCharCount((c) => c + 1), speedMs);
      return () => window.clearTimeout(t);
    }

    if (!deleting && charCount >= active.length) {
      if (!isCycling) return;
      const t = window.setTimeout(() => setDeleting(true), pauseMs);
      return () => window.clearTimeout(t);
    }

    if (deleting && charCount > 0) {
      const t = window.setTimeout(() => setCharCount((c) => Math.max(0, c - 1)), deleteSpeedMs);
      return () => window.clearTimeout(t);
    }

    if (deleting && charCount === 0) {
      setDeleting(false);
      setPhraseIdx((i) => (i + 1) % list.length);
    }
  }, [prefersReduced, inView, listKey, phraseIdx, charCount, deleting, speedMs, deleteSpeedMs, pauseMs, isCycling]);

  const active = list[phraseIdx % list.length] || '';
  const visible = prefersReduced ? active : active.slice(0, charCount);

  return (
    <span ref={ref} className={`inline ${className}`}>
      <span className="sr-only">{active}</span>
      <span aria-hidden="true">
        {visible}
        {!prefersReduced && (
          <span
            className={`ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.12em] rounded-full align-baseline animate-cursor-blink ${cursorClassName}`}
          />
        )}
      </span>
    </span>
  );
}

/* ============================================================================
 * 2. AnimatedCounter & AnimatedMoneyText — Number counting animation with ease-out
 * ============================================================================ */
export function AnimatedCounter({
  value,
  durationMs = 720,
  decimals = 0,
  prefix = '',
  suffix = '',
  formatter,
  className = '',
}: {
  value: number;
  durationMs?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  formatter?: (val: number) => string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const prevTargetRef = useRef<number>(0);
  const [display, setDisplay] = useState<number>(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      prevTargetRef.current = value;
      return;
    }
    if (!inView) {
      prevTargetRef.current = 0;
      return;
    }

    const from = prevTargetRef.current;
    const to = Number.isFinite(value) ? value : 0;
    if (from === to) {
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / Math.max(120, durationMs));
      const next = interpolateCount(from, to, progress, decimals);
      setDisplay(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        prevTargetRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs, decimals, inView, prefersReduced]);

  const rendered = formatter
    ? formatter(display)
    : `${prefix}${decimals > 0 ? display.toFixed(decimals) : display.toLocaleString('id-ID')}${suffix}`;

  return (
    <span ref={ref} className={`inline-block tabular-nums ${className}`}>
      {rendered}
    </span>
  );
}

export function AnimatedMoneyText({
  amount,
  signed = false,
  durationMs = 640,
  className = '',
}: {
  amount: number | null | undefined;
  signed?: boolean;
  durationMs?: number;
  className?: string;
}) {
  const { maskAmounts } = useApp();
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
  const prevTargetRef = useRef<number>(safe ?? 0);
  const [display, setDisplay] = useState<number>(safe ?? 0);

  useEffect(() => {
    if (safe === null) return;
    if (prefersReduced || !inView) {
      setDisplay(safe);
      prevTargetRef.current = safe;
      return;
    }

    const from = prevTargetRef.current;
    const to = safe;
    if (from === to) {
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / Math.max(180, durationMs));
      const next = interpolateCount(from, to, progress, 0);
      setDisplay(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        prevTargetRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [safe, durationMs, inView, prefersReduced]);

  const formatted = formatIdr(safe, { signed });
  const masked = maskAmounts && formatted !== '—';

  if (masked) {
    return (
      <span
        ref={ref}
        className={`inline-flex items-baseline tabular-nums tracking-wider opacity-85 ${className}`}
      >
        <span className="mr-[0.22em] text-[0.78em] font-medium opacity-55">Rp</span>
        <span>••••••</span>
      </span>
    );
  }

  if (safe === null) {
    return (
      <span ref={ref} className={`inline-block tabular-nums ${className}`}>
        -
      </span>
    );
  }

  const liveFormatted = formatIdr(display, { signed });
  const sign =
    liveFormatted.startsWith('+') || liveFormatted.startsWith('-') ? liveFormatted[0] : '';
  const withoutSign = sign ? liveFormatted.slice(1).trim() : liveFormatted;
  const hasRp = withoutSign.startsWith('Rp');
  const digits = hasRp ? withoutSign.slice(2).trim() : withoutSign;

  return (
    <span
      ref={ref}
      className={`inline-flex items-baseline tabular-nums transition-opacity duration-300 ease-out motion-reduce:transition-none ${className}`}
    >
      {sign && <span className="mr-[0.06em]">{sign}</span>}
      {hasRp && (
        <span className="mr-[0.22em] text-[0.78em] font-medium opacity-55">Rp</span>
      )}
      <span>{digits}</span>
    </span>
  );
}

/* ============================================================================
 * 3. MarkerHighlight — Sweeping highlighter mark behind text (WCAG AA light/dark)
 * ============================================================================ */
type MarkerTone = 'peach' | 'sage' | 'butter' | 'lavender' | 'sky' | 'blush';

const MARKER_TONE_CLASSES: Record<MarkerTone, string> = {
  peach: 'bg-pastel-peach border-b-2 border-pastel-peach-line',
  sage: 'bg-pastel-sage border-b-2 border-pastel-sage-line',
  butter: 'bg-pastel-butter border-b-2 border-pastel-butter-line',
  lavender: 'bg-pastel-lavender border-b-2 border-pastel-lavender-line',
  sky: 'bg-pastel-sky border-b-2 border-pastel-sky-line',
  blush: 'bg-pastel-blush border-b-2 border-pastel-blush-line',
};

export function MarkerHighlight({
  children,
  tone = 'peach',
  delay = 0.14,
  className = '',
}: {
  children: React.ReactNode;
  tone?: MarkerTone;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const visible = Boolean(prefersReduced || inView);

  return (
    <span ref={ref} className={`relative inline-block px-1.5 py-0.5 ${className}`}>
      <motion.span
        aria-hidden="true"
        initial={prefersReduced ? { scaleX: 1 } : { scaleX: 0 }}
        animate={visible ? { scaleX: 1 } : { scaleX: 0 }}
        transition={{
          duration: prefersReduced ? 0 : 0.52,
          delay: visible && !prefersReduced ? delay : 0,
          ease: EASE_PREMIUM,
        }}
        style={{ originX: 0 }}
        className={`pointer-events-none absolute inset-x-0 bottom-[0.04em] top-[0.14em] -z-0 -rotate-[0.8deg] rounded-[6px] ${MARKER_TONE_CLASSES[tone]}`}
      />
      <span className="relative z-10">{children}</span>
    </span>
  );
}

/* ============================================================================
 * 4. RiseSquiggle — Hand-drawn rising wavy underline synced to scroll view
 * ============================================================================ */
export function RiseSquiggle({
  children,
  strokeClassName = 'text-accent',
  delay = 0.2,
  className = '',
}: {
  children: React.ReactNode;
  strokeClassName?: string;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const visible = Boolean(prefersReduced || inView);

  return (
    <span ref={ref} className={`relative inline-block pb-1.5 ${className}`}>
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 160 14"
        preserveAspectRatio="none"
        className={`pointer-events-none absolute bottom-0 left-0 h-[10px] w-full overflow-visible ${strokeClassName}`}
      >
        <motion.path
          d="M2 10.5 C 22 3.5, 42 13, 64 7.5 C 86 2, 108 12, 130 6 C 142 3, 152 6, 158 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          initial={prefersReduced ? { pathLength: 1, opacity: 1, y: 0 } : { pathLength: 0, opacity: 0.2, y: 3 }}
          animate={visible ? { pathLength: 1, opacity: 1, y: 0 } : { pathLength: 0, opacity: 0.2, y: 3 }}
          transition={{
            duration: prefersReduced ? 0 : 0.65,
            delay: visible && !prefersReduced ? delay : 0,
            ease: EASE_PREMIUM,
          }}
        />
      </svg>
    </span>
  );
}

/* ============================================================================
 * 5. MaskedSlideUpText — Editorial masked slide-up text reveal
 * Observes the untransformed outer mask wrapper so translated inner text never
 * misses IntersectionObserver.
 * ============================================================================ */
export function MaskedSlideUpText({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const visible = Boolean(prefersReduced || inView);

  return (
    <span ref={ref} className={`inline-block overflow-hidden py-[0.08em] -my-[0.08em] align-bottom ${className}`}>
      <motion.span
        className="inline-block"
        initial={prefersReduced ? { y: '0%', opacity: 1 } : { y: '105%', opacity: 0.01 }}
        animate={visible ? { y: '0%', opacity: 1 } : { y: '105%', opacity: 0.01 }}
        transition={{
          duration: prefersReduced ? 0 : 0.54,
          delay: visible && !prefersReduced ? delay : 0,
          ease: EASE_PREMIUM,
        }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/* ============================================================================
 * 6. LetterWaveText — Word-safe per-letter stagger wave animation
 * Drives explicit per-letter animate targets from an untransformed outer ref
 * so nested motion ancestors never block letter reveal.
 * ============================================================================ */
export function LetterWaveText({
  text,
  delay = 0,
  staggerMs = 24,
  className = '',
}: {
  text: string;
  delay?: number;
  staggerMs?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: false, amount: 'some' });
  const words = splitTextIntoLetterWords(text);

  if (prefersReduced) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span
      ref={ref}
      aria-label={text}
      className={`inline-flex flex-wrap items-baseline gap-x-[0.28em] ${className}`}
    >
      {words.map((seg, wIdx) => (
        <span key={`${seg.word}-${wIdx}`} aria-hidden="true" className="inline-flex whitespace-nowrap">
          {seg.chars.map((char, cIdx) => {
            const globalIdx = seg.startIndex + cIdx;
            return (
              <motion.span
                key={`${globalIdx}-${char}`}
                initial={{ opacity: 0, y: 10, rotate: -3 }}
                animate={
                  inView
                    ? { opacity: 1, y: 0, rotate: 0 }
                    : { opacity: 0, y: 10, rotate: -3 }
                }
                transition={
                  inView
                    ? {
                        delay: delay + (globalIdx * staggerMs) / 1000,
                        type: 'spring',
                        stiffness: 420,
                        damping: 22,
                      }
                    : { duration: 0.14 }
                }
                className="inline-block"
              >
                {char}
              </motion.span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
