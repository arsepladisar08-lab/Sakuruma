import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { EASE_PREMIUM } from './MotionPrimitives';

export interface ScrollStackCardsProps<T> {
  items: readonly T[];
  getKey: (item: T, index: number) => string;
  renderCard: (item: T, index: number) => React.ReactNode;
  /** Jarak awal sticky dari atas viewport (px). Default 84px agar aman di bawah topbar. */
  topOffsetPx?: number;
  /** Tambahan jarak vertikal per lapis kartu yang menumpuk (px). Default 14px. */
  stepOffsetPx?: number;
  /** Batas maksimum kartu yang bergeser offset agar tidak terlalu turun di layar kecil. */
  maxOffsetSteps?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Sticky Scroll-Stack Cards untuk konten naratif / jurnal kronologis (mis. Riwayat Refleksi Mingguan).
 * Saat pengguna menggulir halaman, tiap kartu menumpuk rapi di atas kartu sebelumnya dengan depth shadow
 * bertingkat. Otomatis beralih ke daftar datar bersih saat prefers-reduced-motion aktif.
 */
export function ScrollStackCards<T>({
  items,
  getKey,
  renderCard,
  topOffsetPx = 84,
  stepOffsetPx = 14,
  maxOffsetSteps = 5,
  className = '',
  ariaLabel = 'Tumpukan kartu gulir',
}: ScrollStackCardsProps<T>) {
  const reducedMotion = Boolean(useReducedMotion());

  if (items.length === 0) return null;

  return (
    <div
      aria-label={ariaLabel}
      className={`relative flex flex-col gap-5 ${className}`}
    >
      {items.map((item, idx) => {
        const clampedStep = Math.min(idx, maxOffsetSteps);
        const stickyTop = topOffsetPx + clampedStep * stepOffsetPx;

        if (reducedMotion) {
          return (
            <div key={getKey(item, idx)} className="w-full">
              {renderCard(item, idx)}
            </div>
          );
        }

        return (
          <motion.div
            key={getKey(item, idx)}
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.32, ease: EASE_PREMIUM }}
            style={{
              top: `${stickyTop}px`,
              zIndex: idx + 1,
            }}
            className="sticky w-full will-change-transform"
          >
            <div
              className="rounded-[20px] transition-shadow duration-300"
              style={{
                boxShadow:
                  idx > 0
                    ? '0 -6px 18px -10px rgba(35, 31, 28, 0.14), var(--shadow-card)'
                    : 'var(--shadow-card)',
              }}
            >
              {renderCard(item, idx)}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
