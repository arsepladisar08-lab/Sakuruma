export type ScrollDirection = 'down' | 'up';

/**
 * Computes next scroll direction given previous and current scrollY values.
 * Ignores sub-pixel jitter (<= 2px) so micro bounces do not flip reveal polarity.
 */
export function resolveScrollDirection(
  prevY: number,
  nextY: number,
  fallback: ScrollDirection = 'down'
): ScrollDirection {
  const delta = nextY - prevY;
  if (Math.abs(delta) <= 2) return fallback;
  return delta > 0 ? 'down' : 'up';
}

/**
 * Maps scroll direction to vertical entrance offset (px) for bidirectional reveals.
 * Scrolling down enters from below (+distance); scrolling up enters from above (-distance).
 */
export function getRevealOffsetY(direction: ScrollDirection, distance = 18): number {
  return direction === 'down' ? Math.abs(distance) : -Math.abs(distance);
}

/**
 * Quartic ease-out curve in [0, 1] for smooth number counting deceleration.
 */
export function easeOutQuart(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return 1 - Math.pow(1 - t, 4);
}

/**
 * Interpolates a numeric counter value using easeOutQuart with optional decimal precision.
 */
export function interpolateCount(
  from: number,
  to: number,
  progress: number,
  decimals = 0
): number {
  const eased = easeOutQuart(progress);
  const raw = from + (to - from) * eased;
  if (decimals <= 0) return Math.round(raw);
  const factor = Math.pow(10, decimals);
  return Math.round(raw * factor) / factor;
}

export interface WordSegment {
  word: string;
  chars: string[];
  startIndex: number;
}

/**
 * Splits a string into word-preserving character groups so per-letter wave
 * animations never wrap awkwardly in the middle of a word on mobile screens.
 */
export function splitTextIntoLetterWords(text: string): WordSegment[] {
  const words = text.split(' ').filter((w) => w.length > 0);
  const segments: WordSegment[] = [];
  let cursor = 0;

  for (const word of words) {
    const chars = Array.from(word);
    segments.push({ word, chars, startIndex: cursor });
    cursor += chars.length + 1;
  }

  return segments;
}

// Shared passive window scroll direction tracker (single listener for the whole app)
let currentScrollDir: ScrollDirection = 'down';
let lastScrollY = 0;
let scrollListenerAttached = false;

function ensureScrollListener(): void {
  if (scrollListenerAttached || typeof window === 'undefined') return;
  scrollListenerAttached = true;
  lastScrollY = window.scrollY || 0;

  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY || 0;
      currentScrollDir = resolveScrollDirection(lastScrollY, y, currentScrollDir);
      lastScrollY = y;
    },
    { passive: true }
  );
}

export function getWindowScrollDirection(): ScrollDirection {
  ensureScrollListener();
  return currentScrollDir;
}
