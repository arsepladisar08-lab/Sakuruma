import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    nav.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneMode());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandaloneMode());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const mqStandalone = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => {
      setIsInstalled(detectStandaloneMode());
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    mqStandalone.addEventListener?.('change', onDisplayModeChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      mqStandalone.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  // Hilang otomatis saat aplikasi sudah terinstall / berjalan di mode PWA standalone
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Pasang Sakuruma di perangkat"
        title="Pasang Sakuruma sebagai aplikasi"
        className={`tactile animate-modal-pop inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-accent/30 bg-accent-soft px-3 text-xs font-bold text-accent hover:opacity-90 ${
          compact ? 'h-[40px] w-[40px] px-0' : ''
        } ${className}`}
      >
        {isIOS && !isInstallable ? (
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        {!compact && <span>Pasang Aplikasi</span>}
      </button>

      {showGuide && (
        <ModalPortal>
        <div
          className="animate-backdrop-in fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-[2px] sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="animate-modal-pop card-surface w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 id="pwa-install-guide-title" className="text-base font-bold text-ink">
                {isIOS ? 'Pasang Sakuruma di iPhone / iPad' : 'Pasang Sakuruma sebagai Aplikasi'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan pasang aplikasi"
                className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">1.</span>
                  <span>
                    Ketuk tombol{' '}
                    <strong className="inline-flex items-center gap-0.5 text-ink">
                      <Share className="h-3 w-3" /> Bagikan (Share)
                    </strong>{' '}
                    di bilah bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">2.</span>
                  <span>
                    Gulir lalu pilih <strong className="text-ink">Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">3.</span>
                  <span>Buka ikon Sakuruma — sesi tersimpan dan cukup konfirmasi PIN cepat.</span>
                </li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">1.</span>
                  <span>
                    Ketuk menu browser{' '}
                    <strong className="inline-flex items-center gap-0.5 text-ink">
                      <MoreVertical className="h-3 w-3" /> (titik tiga)
                    </strong>{' '}
                    atau ikon pasang di bilah alamat.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">2.</span>
                  <span>
                    Pilih <strong className="text-ink">Instal aplikasi / Tambahkan ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">3.</span>
                  <span>Setelah terpasang, tombol ini akan hilang otomatis dan tampilan menjadi layar penuh adaptif.</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="tactile mt-5 min-h-[44px] w-full rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
            >
              Mengerti
            </button>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-modal-pop fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2 text-xs font-semibold text-warning shadow-lg md:bottom-6"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 animate-pulse" aria-hidden="true" />
      <span>Mode Offline — Data tersimpan digunakan</span>
    </div>
  );
}
