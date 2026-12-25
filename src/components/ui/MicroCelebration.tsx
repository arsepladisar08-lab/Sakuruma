import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { shouldTriggerConfetti, type CelebrationMoment } from '../../lib/celebrationConfetti';

interface ParticleSpec {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  color: string;
  shape: 'circle' | 'pill' | 'diamond';
  delay: number;
}

const PARTICLES: readonly ParticleSpec[] = [
  { id: 0, dx: -76, dy: -54, rotate: -45, color: '#AE421F', shape: 'pill', delay: 0 },
  { id: 1, dx: -52, dy: -82, rotate: 30, color: '#1E6F50', shape: 'circle', delay: 0.02 },
  { id: 2, dx: -18, dy: -94, rotate: 65, color: '#F5B951', shape: 'diamond', delay: 0.01 },
  { id: 3, dx: 22, dy: -92, rotate: -35, color: '#5A4099', shape: 'pill', delay: 0.03 },
  { id: 4, dx: 58, dy: -78, rotate: 48, color: '#E57A54', shape: 'circle', delay: 0.01 },
  { id: 5, dx: 82, dy: -46, rotate: -70, color: '#1E6F50', shape: 'diamond', delay: 0.04 },
  { id: 6, dx: -92, dy: -16, rotate: 20, color: '#F5B951', shape: 'circle', delay: 0.03 },
  { id: 7, dx: 94, dy: -14, rotate: -25, color: '#0C7FD8', shape: 'pill', delay: 0.02 },
  { id: 8, dx: -68, dy: 28, rotate: 55, color: '#5A4099', shape: 'diamond', delay: 0.05 },
  { id: 9, dx: 70, dy: 26, rotate: -55, color: '#AE421F', shape: 'circle', delay: 0.04 },
  { id: 10, dx: -34, dy: -60, rotate: 80, color: '#0C7FD8', shape: 'pill', delay: 0.02 },
  { id: 11, dx: 36, dy: -62, rotate: -80, color: '#F5B951', shape: 'diamond', delay: 0.03 },
];

interface MicroCelebrationBurstProps {
  /** Ubah angka ini (mis. counter++) setiap kali ingin memicu perayaan momen besar. */
  triggerKey: number;
  /** Confetti hanya aktif pada momen besar (mis. GOAL_COMPLETED, LEVEL_UP, MARRIED_MILESTONE). */
  moment?: CelebrationMoment;
  className?: string;
}

/**
 * Animasi confetti deterministik ringan (tanpa Math.random, tanpa library berat).
 * TAHAP 9.3: Hanya muncul pada momen besar & otomatis nonaktif saat prefers-reduced-motion aktif.
 */
export function MicroCelebrationBurst({
  triggerKey,
  moment = 'GOAL_COMPLETED',
  className = '',
}: MicroCelebrationBurstProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const allowed = shouldTriggerConfetti(moment, reducedMotion);
  const [visibleKey, setVisibleKey] = useState<number>(0);

  useEffect(() => {
    if (triggerKey <= 0 || !allowed) return;
    setVisibleKey(triggerKey);
    const timer = window.setTimeout(() => setVisibleKey(0), 1150);
    return () => window.clearTimeout(timer);
  }, [triggerKey, allowed]);

  if (!allowed) return null;

  return (
    <AnimatePresence>
      {visibleKey > 0 && (
        <div
          key={visibleKey}
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 ${className}`}
        >
          {PARTICLES.map((p) => (
            <motion.span
              key={p.id}
              initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
              animate={{
                x: p.dx,
                y: [0, p.dy, p.dy + 22],
                scale: [0.4, 1.1, 0.8],
                opacity: [1, 1, 0],
                rotate: p.rotate,
              }}
              transition={{ duration: 0.95, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
              style={{ backgroundColor: p.color }}
              className={`absolute block ${
                p.shape === 'circle'
                  ? 'h-2.5 w-2.5 rounded-full'
                  : p.shape === 'pill'
                  ? 'h-2 w-4 rounded-full'
                  : 'h-2.5 w-2.5 rotate-45 rounded-[2px]'
              }`}
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
}
