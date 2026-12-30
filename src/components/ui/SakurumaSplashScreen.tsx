import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface SakurumaSplashScreenProps {
  /**
   * Counter pemicu splash screen.
   * - Untuk boot awal aplikasi: bernilai 1 sejak mount (tampil paling awal ~3,5 detik).
   * - Untuk transisi pasca-login / pasca-PIN dari AppContext: bertambah setiap login/unlock.
   */
  triggerId: number;
  /**
   * Total durasi animasi splash dalam milidetik.
   * Default 1780 ms untuk transisi pasca-login/PIN; boot awal memakai 3500 ms (3,5 detik).
   */
  durationMs?: number;
}

/**
 * Splash Screen Editorial Sakuruma:
 * 1. Menggambar logo rumah & dompet garis demi garis (SVG pathLength).
 * 2. Membuka halaman aplikasi lewat circular reveal dari pusat logo.
 * 3. Mendukung durasi boot awal 3-5 detik (3,5 detik) maupun transisi singkat pasca-login/PIN (< 2 detik),
 *    menghormati prefers-reduced-motion, dan 100% berjalan offline tanpa aset jaringan.
 */
export function SakurumaSplashScreen({ triggerId, durationMs = 1780 }: SakurumaSplashScreenProps) {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<number>(() => (triggerId > 0 ? triggerId : 0));
  const [revealing, setRevealing] = useState(false);

  const safeDuration = Math.max(1200, durationMs);
  const revealDurationMs = 650;
  const revealStartMs = Math.max(850, safeDuration - revealDurationMs);
  const isExtendedBoot = safeDuration >= 3000;

  useEffect(() => {
    if (triggerId <= 0) return;

    setActiveId(triggerId);
    setRevealing(false);

    if (prefersReduced) {
      const doneTimer = window.setTimeout(() => setActiveId(0), 420);
      return () => window.clearTimeout(doneTimer);
    }

    const revealTimer = window.setTimeout(() => setRevealing(true), revealStartMs);
    const finishTimer = window.setTimeout(() => setActiveId(0), safeDuration);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(finishTimer);
    };
  }, [triggerId, prefersReduced, revealStartMs, safeDuration]);

  if (activeId === 0) return null;

  const maskId = `sakuruma-circular-reveal-mask-${activeId}-${safeDuration}`;

  return (
    <div
      key={`${activeId}-${safeDuration}`}
      role="presentation"
      aria-hidden="true"
      data-testid="sakuruma-splash-screen"
      className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
    >
      {/* Lapisan latar yang terbuka secara melingkar dari pusat logo (Circular Reveal) */}
      {prefersReduced ? (
        <motion.div
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="absolute inset-0 bg-canvas"
        />
      ) : (
        <svg
          className="absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <mask id={maskId}>
              <rect width="100%" height="100%" fill="white" />
              <motion.circle
                cx="50%"
                cy="50%"
                fill="black"
                initial={{ r: 0 }}
                animate={{ r: revealing ? '135vmax' : 0 }}
                transition={{
                  duration: revealDurationMs / 1000,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
            </mask>
          </defs>
          <rect
            width="100%"
            height="100%"
            className="fill-canvas"
            mask={`url(#${maskId})`}
          />
        </svg>
      )}

      {/* Pusat Logo: Garis demi garis SVG + Wordmark */}
      <motion.div
        initial={{ opacity: 1, scale: 1 }}
        animate={
          revealing || prefersReduced
            ? { opacity: 0, scale: prefersReduced ? 1 : 1.08 }
            : { opacity: 1, scale: 1 }
        }
        transition={{ duration: prefersReduced ? 0.25 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex h-full w-full flex-col items-center justify-center gap-4 px-6"
      >
        <motion.div
          initial={prefersReduced ? { scale: 1 } : { scale: 0.92 }}
          animate={{ scale: 1 }}
          transition={{ duration: isExtendedBoot ? 0.9 : 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="flex h-24 w-24 items-center justify-center rounded-[30px] bg-accent/10 ring-1 ring-accent/20 shadow-sm"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-12 w-12 text-accent"
          >
            {/* 1. Garis atap dan dinding rumah */}
            <motion.path
              d="M3 10.5L12 3.5L21 10.5V19.5C21 20.3284 20.3284 21 19.5 21H4.5C3.67157 21 3 20.3284 3 19.5V10.5Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: isExtendedBoot ? 1.0 : 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
            {/* 2. Garis dompet di dalam rumah */}
            <motion.rect
              x="7"
              y="11"
              width="10"
              height="6.5"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{
                duration: isExtendedBoot ? 0.7 : 0.4,
                delay: isExtendedBoot ? 0.65 : 0.42,
                ease: [0.22, 1, 0.36, 1],
              }}
            />
            {/* 3. Titik pengunci dompet */}
            <motion.circle
              cx="14.5"
              cy="14.25"
              r="1"
              fill="currentColor"
              initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{
                duration: 0.28,
                delay: isExtendedBoot ? 1.2 : 0.8,
                ease: 'easeOut',
              }}
            />
          </svg>
        </motion.div>

        <motion.div
          initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: isExtendedBoot ? 0.55 : 0.34,
            delay: prefersReduced ? 0 : isExtendedBoot ? 0.75 : 0.42,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="text-center"
        >
          <p className="text-2xl font-bold tracking-tight text-ink">Sakuruma</p>
          <p className="mt-1 text-xs font-medium text-muted">Uang Aman Hari Ini</p>
        </motion.div>

        {/* Indikator progress tenang saat boot awal 3,5 detik */}
        {isExtendedBoot && !prefersReduced && (
          <div className="mt-2 h-1 w-28 overflow-hidden rounded-full bg-accent/15">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: revealStartMs / 1000, ease: [0.22, 1, 0.36, 1] }}
              className="h-full origin-left rounded-full bg-accent"
            />
          </div>
        )}
      </motion.div>
    </div>
  );
}
