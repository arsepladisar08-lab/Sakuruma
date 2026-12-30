import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface SakurumaSplashScreenProps {
  /**
   * Counter pemicu dari AppContext.
   * Bernilai 0 saat baru membuka Landing/Login (tidak tampil).
   * Bertambah setiap kali pengguna selesai login (Google/Email) atau berhasil memasukkan PIN.
   */
  triggerId: number;
}

/**
 * Splash Screen Editorial Sakuruma:
 * 1. Menggambar logo rumah & dompet garis demi garis (SVG pathLength).
 * 2. Membuka halaman aplikasi lewat circular reveal dari pusat logo.
 * 3. Tampil setelah login dan setelah memasukkan PIN, durasi total ~1,8 detik (< 2 detik),
 *    menghormati prefers-reduced-motion, dan 100% berjalan offline tanpa aset jaringan.
 */
export function SakurumaSplashScreen({ triggerId }: SakurumaSplashScreenProps) {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<number>(0);
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    if (triggerId <= 0) return;

    setActiveId(triggerId);
    setRevealing(false);

    if (prefersReduced) {
      const doneTimer = window.setTimeout(() => setActiveId(0), 320);
      return () => window.clearTimeout(doneTimer);
    }

    // Tahap 1: SVG line-draw (0 - 1.05s), Tahap 2: Circular reveal dari pusat logo (1.05s - 1.75s)
    const revealTimer = window.setTimeout(() => setRevealing(true), 1050);
    const finishTimer = window.setTimeout(() => setActiveId(0), 1780);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(finishTimer);
    };
  }, [triggerId, prefersReduced]);

  if (activeId === 0) return null;

  const maskId = `sakuruma-circular-reveal-mask-${activeId}`;

  return (
    <div
      key={activeId}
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
          transition={{ duration: 0.28, ease: 'easeOut' }}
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
                  duration: 0.65,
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
        transition={{ duration: prefersReduced ? 0.25 : 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex h-full w-full flex-col items-center justify-center gap-3.5 px-6"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-[26px] bg-accent/10 ring-1 ring-accent/20">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-11 w-11 text-accent"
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
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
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
              transition={{ duration: 0.4, delay: 0.42, ease: [0.22, 1, 0.36, 1] }}
            />
            {/* 3. Titik pengunci dompet */}
            <motion.circle
              cx="14.5"
              cy="14.25"
              r="1"
              fill="currentColor"
              initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.22, delay: 0.8, ease: 'easeOut' }}
            />
          </svg>
        </div>

        <motion.div
          initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: prefersReduced ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="text-center"
        >
          <p className="text-xl font-bold tracking-tight text-ink">Sakuruma</p>
          <p className="mt-0.5 text-xs font-medium text-muted">Uang Aman Hari Ini</p>
        </motion.div>
      </motion.div>
    </div>
  );
}
