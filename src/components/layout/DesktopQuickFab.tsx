import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { NavTab } from '../../context/AppContext';
import { MatIcon } from '../ui/StitchGraphics';
import { SPRING_SNAPPY } from '../ui/MotionPrimitives';

/**
 * Halaman-halaman desktop tempat tombol FAB Catat/Kilat tampil melayang.
 * Sengaja disembunyikan di halaman administratif/pengaturan (settings, storage, family)
 * agar tidak mengganggu formulir konfigurasi.
 */
export const DESKTOP_FAB_VISIBLE_TABS: ReadonlySet<NavTab> = new Set<NavTab>([
  'dashboard',
  'transactions',
  'wallets',
  'budgets',
  'goals',
  'calendar',
  'drafts',
  'maintenance',
  'couple',
]);

const HOLD_DURATION_MS = 460;
const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface DesktopQuickFabProps {
  activeTab: NavTab;
  onOpenTransaction: () => void;
  onOpenQuickBar: () => void;
}

/**
 * v3.1.13 — Desktop Floating Action Button (pojok kanan bawah bulat melayang):
 * - Klik singkat  -> Catat Transaksi (form lengkap)
 * - Tahan (460ms) -> Catat Kilat 1-Baris (dengan animasi cincin pengisi emas & denyut petir)
 */
export function DesktopQuickFab({
  activeTab,
  onOpenTransaction,
  onOpenQuickBar,
}: DesktopQuickFabProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const visible = DESKTOP_FAB_VISIBLE_TABS.has(activeTab);

  const [hovered, setHovered] = useState(false);
  const [holding, setHolding] = useState(false);
  const [flashBurst, setFlashBurst] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);

  const cancelHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHolding(false);
  }, []);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    holdTriggeredRef.current = false;
    setHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTriggeredRef.current = true;
      holdTimerRef.current = null;
      setHolding(false);
      setFlashBurst(true);
      window.setTimeout(() => setFlashBurst(false), 520);
      onOpenQuickBar();
    }, HOLD_DURATION_MS);
  };

  const handlePointerUp = () => {
    const wasHoldTriggered = holdTriggeredRef.current;
    cancelHold();
    if (!wasHoldTriggered) {
      onOpenTransaction();
    }
    holdTriggeredRef.current = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.shiftKey) {
        onOpenQuickBar();
      } else {
        onOpenTransaction();
      }
    }
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="desktop-quick-fab"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: 20 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: 20 }}
          transition={SPRING_SNAPPY}
          className="fixed bottom-7 right-7 z-40 hidden items-center gap-3 md:flex"
        >
          {/* Floating Interactive Hint Pill */}
          <AnimatePresence>
            {(hovered || holding) && (
              <motion.div
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 10, scale: 0.94 }}
                animate={reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 8, scale: 0.94 }}
                transition={{ duration: 0.18 }}
                className={`pointer-events-none select-none rounded-2xl border px-3.5 py-2 shadow-lg backdrop-blur-md ${
                  holding
                    ? 'border-[#E7B354]/60 bg-[#221F1D]/95 text-[#FAF7F2]'
                    : 'border-line/90 bg-surface/95 text-ink'
                }`}
              >
                {holding ? (
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <MatIcon name="bolt" size={16} filled className="text-[#E7B354] animate-pulse" />
                    <span>Tahan untuk Catat Kilat...</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-ink">
                      <span className="rounded-md bg-accent/12 px-1.5 py-0.5 text-[10px] font-extrabold text-accent">
                        Klik
                      </span>
                      Catat Transaksi
                    </span>
                    <span className="h-3 w-px bg-line" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1 font-bold text-ink">
                      <span className="rounded-md bg-pastel-butter px-1.5 py-0.5 text-[10px] font-extrabold text-pastel-butter-ink">
                        Tahan
                      </span>
                      Catat Kilat
                    </span>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Circular Floating Button with SVG Hold-to-Charge Ring */}
          <div className="relative flex h-16 w-16 items-center justify-center">
            {/* Ambient Pulse Glow when Holding or Flash Burst */}
            <AnimatePresence>
              {(holding || flashBurst) && !reducedMotion && (
                <motion.span
                  key={flashBurst ? 'burst' : 'hold-glow'}
                  initial={{ scale: 0.85, opacity: 0.7 }}
                  animate={
                    flashBurst
                      ? { scale: 1.75, opacity: 0 }
                      : { scale: 1.28, opacity: 0.45 }
                  }
                  exit={{ opacity: 0 }}
                  transition={{ duration: flashBurst ? 0.45 : 0.35, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-0 rounded-full bg-[#E7B354]/55 blur-md"
                />
              )}
            </AnimatePresence>

            {/* Circular Progress Ring SVG during Hold */}
            <svg
              aria-hidden="true"
              width="66"
              height="66"
              viewBox="0 0 66 66"
              className="pointer-events-none absolute inset-[-1px] -rotate-90"
            >
              <circle
                cx="33"
                cy="33"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(231, 179, 84, 0.22)"
                strokeWidth="3.5"
                style={{ opacity: holding ? 1 : 0, transition: 'opacity 140ms ease' }}
              />
              <motion.circle
                cx="33"
                cy="33"
                r={RING_RADIUS}
                fill="none"
                stroke="#E7B354"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                initial={{ strokeDashoffset: RING_CIRCUMFERENCE }}
                animate={{
                  strokeDashoffset: holding ? 0 : RING_CIRCUMFERENCE,
                }}
                transition={
                  holding
                    ? { duration: HOLD_DURATION_MS / 1000, ease: 'linear' }
                    : { duration: 0.16, ease: 'easeOut' }
                }
              />
            </svg>

            <motion.button
              type="button"
              data-tour="quick-entry-desktop"
              onPointerEnter={() => setHovered(true)}
              onPointerLeave={() => {
                setHovered(false);
                cancelHold();
              }}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={handleKeyDown}
              whileHover={reducedMotion ? undefined : { scale: 1.06 }}
              animate={
                reducedMotion
                  ? undefined
                  : holding
                  ? { scale: 1.12 }
                  : { scale: 1 }
              }
              transition={SPRING_SNAPPY}
              aria-label="Catat Transaksi (klik) atau Catat Kilat (tahan)"
              title="Klik: Catat Transaksi · Tahan: Catat Kilat (Ctrl+K)"
              className={`relative flex h-14 w-14 select-none items-center justify-center rounded-full border-2 border-surface text-accent-on shadow-[0_14px_32px_rgba(174,66,31,0.38)] transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 ${
                holding
                  ? 'bg-[#221F1D] text-[#E7B354]'
                  : 'bg-accent hover:brightness-105'
              }`}
            >
              <motion.span
                animate={
                  reducedMotion
                    ? undefined
                    : holding
                    ? { rotate: 18, scale: 1.15 }
                    : hovered
                    ? { rotate: 90, scale: 1.04 }
                    : { rotate: 0, scale: 1 }
                }
                transition={SPRING_SNAPPY}
                className="flex items-center justify-center"
              >
                <MatIcon name={holding ? 'bolt' : 'add'} size={26} filled={holding} />
              </motion.span>

              {/* Subtle Golden Lightning Corner Pill */}
              <span
                aria-hidden="true"
                className={`absolute -right-0.5 -top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface shadow-xs transition-transform ${
                  holding
                    ? 'scale-110 bg-[#E7B354] text-[#221F1D]'
                    : 'bg-pastel-butter text-pastel-butter-ink'
                }`}
              >
                <MatIcon name="bolt" size={12} filled />
              </span>
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
