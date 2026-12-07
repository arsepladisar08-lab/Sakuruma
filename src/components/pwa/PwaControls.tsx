import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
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
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Pasang Sakuruma di perangkat"
        title="Pasang Sakuruma sebagai aplikasi"
        className={`tactile animate-modal-pop inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-accent/30 bg-accent-soft px-3 text-xs font-bold text-accent hover:opacity-90 ${
          compact ? 'w-10 px-0' : ''
        } ${className}`}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!compact && <span>Pasang Aplikasi</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Cara pasang Sakuruma di iOS"
          title="Pasang di iPhone / iPad"
          className={`tactile animate-modal-pop inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-elevated ${
            compact ? 'w-10 px-0' : ''
          } ${className}`}
        >
          <Smartphone className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          {!compact && <span>Pasang di iOS</span>}
        </button>

        {showIOSGuide && (
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-pwa-title"
          >
            <div className="animate-modal-pop card-surface w-full max-w-sm rounded-2xl p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 id="ios-pwa-title" className="text-base font-bold text-ink">
                  Pasang Sakuruma di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan pasang iOS"
                  className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-accent">1.</span>
                  <span>
                    Ketuk tombol <strong className="inline-flex items-center gap-0.5 text-ink"><Share className="h-3 w-3" /> Bagikan (Share)</strong> di bilah bawah Safari.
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
                  <span>Buka ikon Sakuruma — sesi Anda tersimpan otomatis tanpa login ulang.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="tactile mt-5 min-h-[42px] w-full rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
