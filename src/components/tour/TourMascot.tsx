import { motion, useReducedMotion } from 'framer-motion';
import type { MascotPose } from './tourConfig';

interface TourMascotProps {
  pose: MascotPose;
  src?: string;
  name?: string;
  celebrating?: boolean;
}

/**
 * Maskot Pemandu "Ruma" — Ilustrasi SVG ringan selaras palet hangat Sakuruma (#AE421F / #FBEAE3).
 * Mendukung penggantian instan dengan gambar kustom via prop `src` (atau `TOUR_CONFIG.defaultMascotSrc`).
 */
export function TourMascot({
  pose,
  src,
  name = 'Ruma',
  celebrating = false,
}: TourMascotProps) {
  const reducedMotion = useReducedMotion();

  return (
    <motion.div
      key={pose + (celebrating ? '-done' : '')}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.78, y: 8 }}
      animate={
        reducedMotion
          ? { opacity: 1 }
          : celebrating
          ? { opacity: 1, scale: [1, 1.12, 1], y: [0, -8, 0] }
          : { opacity: 1, scale: 1, y: 0 }
      }
      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      className="relative flex h-20 w-20 shrink-0 select-none items-center justify-center sm:h-24 sm:w-24"
      aria-hidden="true"
    >
      <motion.div
        animate={
          reducedMotion
            ? undefined
            : {
                y: [0, -5, 0],
                rotate: pose === 'wave' || pose === 'celebrate' ? [0, -2.5, 2.5, 0] : [0, -1, 1, 0],
              }
        }
        transition={
          reducedMotion
            ? undefined
            : {
                duration: 3.2,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
        className="flex h-full w-full items-center justify-center"
      >
        {src ? (
          <img
            src={src}
            alt={name}
            className="h-full w-full object-contain drop-shadow-md"
          />
        ) : (
          <svg
            viewBox="0 0 96 96"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-full w-full drop-shadow-md"
          >
            {/* Soft warm halo */}
            <circle cx="48" cy="52" r="38" fill="#FBEAE3" />
            {/* Roof / Hat (Sakuruma House Accent) */}
            <path
              d="M16 44L48 16L80 44"
              stroke="#AE421F"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Cozy Pocket Body */}
            <rect
              x="22"
              y="38"
              width="52"
              height="44"
              rx="16"
              fill="#FFFFFF"
              stroke="#AE421F"
              strokeWidth="3.5"
            />
            {/* Terracotta Scarf / Collar */}
            <path
              d="M24 67C32 72 64 72 72 67V70C72 76.6 66.6 82 60 82H36C29.4 82 24 76.6 24 70V67Z"
              fill="#AE421F"
            />
            {/* Cheeks */}
            <circle cx="33" cy="57" r="3.5" fill="#F5B79E" opacity="0.85" />
            <circle cx="63" cy="57" r="3.5" fill="#F5B79E" opacity="0.85" />

            {/* Eyes by Pose */}
            {pose === 'wink' ? (
              <>
                <circle cx="38" cy="51" r="3.2" fill="#231F1C" />
                <path
                  d="M54 51.5C56 49 60 49 62 51.5"
                  stroke="#231F1C"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            ) : pose === 'celebrate' || pose === 'happy' ? (
              <>
                <path
                  d="M34 52C36 49 40 49 42 52"
                  stroke="#231F1C"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M54 52C56 49 60 49 62 52"
                  stroke="#231F1C"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            ) : pose === 'think' ? (
              <>
                <circle cx="38" cy="50" r="3" fill="#231F1C" />
                <circle cx="58" cy="50" r="3" fill="#231F1C" />
                <path d="M53 44L62 45.5" stroke="#231F1C" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="38" cy="51" r="3.2" fill="#231F1C" />
                <circle cx="58" cy="51" r="3.2" fill="#231F1C" />
                <circle cx="39" cy="50" r="1" fill="#FFFFFF" />
                <circle cx="59" cy="50" r="1" fill="#FFFFFF" />
              </>
            )}

            {/* Mouth by Pose */}
            {pose === 'think' ? (
              <path
                d="M44 59H52"
                stroke="#231F1C"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            ) : pose === 'celebrate' ? (
              <path
                d="M42 57C44 63 52 63 54 57Z"
                fill="#AE421F"
                stroke="#231F1C"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M43 58C45.5 61.5 50.5 61.5 53 58"
                stroke="#231F1C"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            )}

            {/* Accent Details per Pose (Wave hand / Point / Sparkles) */}
            {pose === 'wave' && (
              <circle cx="80" cy="52" r="5.5" fill="#FBEAE3" stroke="#AE421F" strokeWidth="2.8" />
            )}
            {pose === 'point' && (
              <path
                d="M77 56L87 52"
                stroke="#AE421F"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            )}
            {pose === 'celebrate' && (
              <>
                <path
                  d="M16 24L18 18L20 24L26 26L20 28L18 34L16 28L10 26L16 24Z"
                  fill="#1E6F50"
                />
                <path
                  d="M78 20L79.5 16L81 20L85 21.5L81 23L79.5 27L78 23L74 21.5L78 20Z"
                  fill="#E57A54"
                />
              </>
            )}
          </svg>
        )}
      </motion.div>
    </motion.div>
  );
}
