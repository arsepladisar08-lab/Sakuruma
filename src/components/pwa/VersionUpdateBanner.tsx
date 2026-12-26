import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CURRENT_APP_VERSION,
  CURRENT_RELEASE_HIGHLIGHTS,
  CURRENT_RELEASE_TITLE,
  compareSemver,
  fetchRemoteVersionManifest,
  hasSeenCurrentVersion,
  markCurrentVersionSeen,
  type RemoteVersionManifest,
} from '../../lib/appVersion';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

export function VersionUpdateBanner() {
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteVersionManifest | null>(null);
  const [swWaiting, setSwWaiting] = useState<ServiceWorker | null>(null);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [whatsNewModalOpen, setWhatsNewModalOpen] = useState(false);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);

  useEffect(() => {
    // 1. Tampilkan pill "Baru di v2.6" sekali untuk user yang baru menerima versi baru
    if (!hasSeenCurrentVersion()) {
      const t = window.setTimeout(() => setShowWhatsNew(true), 1200);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, []);

  useEffect(() => {
    let active = true;

    const checkForUpdate = async () => {
      const manifest = await fetchRemoteVersionManifest();
      if (!active || !manifest) return;
      if (compareSemver(manifest.version, CURRENT_APP_VERSION) > 0) {
        setRemoteUpdate(manifest);
      }
    };

    void checkForUpdate();

    // Cek ulang saat tab kembali aktif (mis. user membuka PWA esok hari)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // 2. Dengarkan Service Worker waiting state
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration().then((reg) => {
        if (!active || !reg) return;
        if (reg.waiting) setSwWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setSwWaiting(installing);
            }
          });
        });
      });
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleApplyUpdate = () => {
    if (swWaiting) {
      swWaiting.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  const handleOpenWhatsNew = () => {
    setWhatsNewModalOpen(true);
    setShowWhatsNew(false);
    markCurrentVersionSeen();
  };

  const handleDismissWhatsNew = () => {
    setShowWhatsNew(false);
    markCurrentVersionSeen();
  };

  const hasPendingReloadUpdate = Boolean((remoteUpdate || swWaiting) && !dismissedUpdate);

  return (
    <>
      {/* Floating Update Available Pill (Priority 1) */}
      <AnimatePresence>
        {hasPendingReloadUpdate && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.25, ease: EASE_PREMIUM }}
            className="fixed bottom-20 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-[#191715] px-4 py-3 text-[#F5EFE8] shadow-2xl md:bottom-6"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-white">
                <MatIcon name="system_update" size={18} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">
                  Sakuruma v{remoteUpdate?.version || CURRENT_APP_VERSION} tersedia!
                </p>
                <p className="truncate text-[11px] text-[#BFB5AA]">
                  Muat ulang 1 klik untuk menikmati pembaruan terbaru.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleApplyUpdate}
                className="tactile rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-white"
              >
                Perbarui
              </button>
              <button
                type="button"
                onClick={() => setDismissedUpdate(true)}
                aria-label="Tutup notifikasi update"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#BFB5AA] hover:bg-white/10"
              >
                <MatIcon name="close" size={15} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle "Apa yang Baru" Pill when user lands on a newly deployed version */}
      <AnimatePresence>
        {!hasPendingReloadUpdate && showWhatsNew && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.25, ease: EASE_PREMIUM }}
            className="fixed right-4 bottom-20 z-40 flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 shadow-lg md:bottom-5"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-pastel-peach text-accent">
              <MatIcon name="new_releases" size={14} />
            </span>
            <button
              type="button"
              onClick={handleOpenWhatsNew}
              className="text-xs font-semibold text-ink hover:text-accent"
            >
              Baru di v{CURRENT_APP_VERSION} · Lihat pembaruan
            </button>
            <button
              type="button"
              onClick={handleDismissWhatsNew}
              aria-label="Tutup info versi"
              className="flex h-5 w-5 items-center justify-center rounded-full text-muted hover:bg-elevated"
            >
              <MatIcon name="close" size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Changelog Modal */}
      <AnimatePresence>
        {whatsNewModalOpen && (
          <ModalPortal>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setWhatsNewModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: EASE_PREMIUM }}
              className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-pastel-peach px-2.5 py-0.5 text-[11px] font-bold text-accent">
                    <MatIcon name="new_releases" size={13} />
                    <span>Pembaruan v{CURRENT_APP_VERSION}</span>
                  </span>
                  <h2 className="mt-2 text-base font-extrabold text-ink">
                    {remoteUpdate?.title || CURRENT_RELEASE_TITLE}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setWhatsNewModalOpen(false)}
                  aria-label="Tutup modal pembaruan"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
                >
                  <MatIcon name="close" size={16} />
                </button>
              </div>

              <ul className="mt-4 space-y-2.5">
                {(remoteUpdate?.highlights || CURRENT_RELEASE_HIGHLIGHTS).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs leading-relaxed text-ink">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pastel-sage text-pastel-sage-ink">
                      <MatIcon name="check" size={13} />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setWhatsNewModalOpen(false)}
                  className="tactile rounded-full bg-accent px-5 py-2 text-xs font-bold text-white"
                >
                  Mengerti, Lanjutkan
                </button>
              </div>
            </motion.div>
          </motion.div>
          </ModalPortal>
        )}
      </AnimatePresence>
    </>
  );
}
