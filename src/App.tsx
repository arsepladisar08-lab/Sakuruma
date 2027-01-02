import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { VersionUpdateBanner } from './components/pwa/VersionUpdateBanner';
import { SakurumaSplashScreen } from './components/ui/SakurumaSplashScreen';
import { EASE_PREMIUM } from './components/ui/MotionPrimitives';
import { extractInviteCodeFromSearch, savePendingInviteCode } from './lib/inviteLink';
import { captureReferralFromUrl } from './lib/lifetimeAndSyiar';
import { useDisableContextMenu } from './lib/uxSecurityGuard';
import { isTabHiddenByLifePhase } from './lib/journeyStore';
import { markPromoLandingSeen, shouldShowPromoLanding } from './lib/promoGate';
import { isDemoRouteActive } from './lib/demoMode';

// TAHAP 8A.1: Lazy-load halaman berat & modal sekunder agar bundel utama tetap ramping di seluler
const PromoLandingGate = lazy(() =>
  import('./pages/PromoLandingGate').then((m) => ({ default: m.PromoLandingGate }))
);
const DemoModeSandbox = lazy(() =>
  import('./pages/DemoModeSandbox').then((m) => ({ default: m.DemoModeSandbox }))
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const OnboardingFamilyPage = lazy(() =>
  import('./pages/OnboardingFamilyPage').then((m) => ({ default: m.OnboardingFamilyPage }))
);
const JourneyOnboardingPage = lazy(() =>
  import('./pages/JourneyOnboardingPage').then((m) => ({ default: m.JourneyOnboardingPage }))
);
const PinLockScreen = lazy(() =>
  import('./components/security/PinLockScreen').then((m) => ({ default: m.PinLockScreen }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const TransactionDrawer = lazy(() =>
  import('./components/tx/TransactionDrawer').then((m) => ({ default: m.TransactionDrawer }))
);
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const InboxDraftsPage = lazy(() => import('./pages/InboxDraftsPage'));
const WalletsPage = lazy(() => import('./pages/WalletsPage'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const CalendarHubPage = lazy(() => import('./pages/CalendarHubPage'));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage'));
const CoupleSpacePage = lazy(() => import('./pages/CoupleSpacePage'));
const FamilyHubPage = lazy(() => import('./pages/FamilyHubPage'));
const StorageAndAccessPage = lazy(() => import('./pages/StorageAndAccessPage'));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'));

const INITIAL_BOOT_SPLASH_MS = 3500;
const SESSION_SPLASH_DELAY_MS = 300;
const SESSION_TIMEOUT_MS = 8000;

function captureBootUrlParams(): void {
  if (typeof window === 'undefined') return;
  captureReferralFromUrl();
  const inviteFromUrl = extractInviteCodeFromSearch(window.location.search || '');
  if (inviteFromUrl) {
    savePendingInviteCode(inviteFromUrl);
  }
}

function SessionBootSplash({ onContinueOffline }: { onContinueOffline: () => void }) {
  const [showSplash, setShowSplash] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const splashTimer = window.setTimeout(() => setShowSplash(true), SESSION_SPLASH_DELAY_MS);
    const timeoutTimer = window.setTimeout(() => setTimedOut(true), SESSION_TIMEOUT_MS);
    return () => {
      window.clearTimeout(splashTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, []);

  if (!showSplash) {
    return <div className="min-h-screen bg-canvas" aria-busy="true" />;
  }

  return (
    <div
      data-testid="session-boot-splash"
      className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center"
    >
      <div className="flex h-20 w-20 items-center justify-center rounded-[26px] bg-accent/10 ring-1 ring-accent/20">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-11 w-11 text-accent"
          aria-hidden="true"
        >
          <path
            d="M3 10.5L12 3.5L21 10.5V19.5C21 20.3284 20.3284 21 19.5 21H4.5C3.67157 21 3 20.3284 3 19.5V10.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="7"
            y="11"
            width="10"
            height="6.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14.2" cy="14.25" r="0.9" fill="currentColor" />
        </svg>
      </div>
      <p className="mt-4 text-lg font-extrabold tracking-tight text-ink">Sakuruma</p>
      <p className="mt-1 text-xs font-medium text-muted">
        {timedOut ? 'Koneksi terasa lambat saat memeriksa sesi. Anda bisa mencoba lagi atau ke halaman masuk (tanpa menampilkan data akun).' : 'Memuat sesi Sakuruma...'}
      </p>
      {timedOut && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
          >
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={onContinueOffline}
            className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-bold text-ink transition hover:bg-elevated"
          >
            Buka Halaman Masuk
          </button>
        </div>
      )}
    </div>
  );
}

function TabFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Memuat halaman">
      <div className="card-surface h-24 animate-pulse rounded-2xl bg-elevated/60" />
      <div className="card-surface h-52 animate-pulse rounded-2xl bg-elevated/60" />
    </div>
  );
}

function FullScreenFallback({ label = 'Memuat Sakuruma...' }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-sm font-semibold text-muted">
      <div className="flex items-center gap-2.5">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

function SakurumaRouter() {
  const { user, authLoading, activeTab, drawerOpen, pinLocked, pinSetupOpen, gameModeLocked, unlockWithPin, completePinSetup, skipPinSetup, logout, journey, journeyLoading } = useApp();
  const [offlineBypass, setOfflineBypass] = useState<boolean>(false);
  const [hasOpenedDrawer, setHasOpenedDrawer] = useState<boolean>(false);

  useEffect(() => {
    captureBootUrlParams();
  }, []);

  useEffect(() => {
    if (!authLoading && offlineBypass) {
      setOfflineBypass(false);
    }
  }, [authLoading, offlineBypass]);

  useEffect(() => {
    if (drawerOpen && !hasOpenedDrawer) {
      setHasOpenedDrawer(true);
    }
  }, [drawerOpen, hasOpenedDrawer]);

  if (authLoading && !offlineBypass) {
    return <SessionBootSplash onContinueOffline={() => setOfflineBypass(true)} />;
  }

  if (!user) {
    return (
      <Suspense fallback={<FullScreenFallback label="Menyiapkan halaman masuk..." />}>
        <LoginPage />
        <VersionUpdateBanner />
      </Suspense>
    );
  }

  if (pinLocked) {
    return (
      <Suspense fallback={<FullScreenFallback label="Menyiapkan kunci PIN..." />}>
        <PinLockScreen
          mode="unlock"
          user={user}
          onSuccess={unlockWithPin}
          onLogout={logout}
        />
      </Suspense>
    );
  }

  if (user.family_role === 'PENDING' && user.platform_role !== 'SUPER_ADMIN') {
    return (
      <Suspense fallback={<FullScreenFallback label="Menyiapkan ruang keluarga..." />}>
        <OnboardingFamilyPage />
      </Suspense>
    );
  }

  if (journeyLoading && user.family_role !== 'ANAK') {
    return <FullScreenFallback label="Menyiapkan perjalanan Sakuruma..." />;
  }

  if (user.family_role !== 'ANAK' && (!journey || !journey.onboarding_completed_at)) {
    return (
      <Suspense fallback={<FullScreenFallback label="Menyiapkan pilihan fase hidup..." />}>
        <JourneyOnboardingPage />
      </Suspense>
    );
  }

  const isChildRole = user.family_role === 'ANAK';
  const hiddenByLifePhase =
    !isChildRole && isTabHiddenByLifePhase(activeTab, journey?.life_phase || 'NEWLYWED');
  const safeTab = gameModeLocked
    ? 'family'
    : hiddenByLifePhase ||
      (isChildRole && (activeTab === 'drafts' || activeTab === 'budgets' || activeTab === 'maintenance' || activeTab === 'couple' || activeTab === 'settings')) ||
      (activeTab === 'settings' && user.role !== 'ADMIN')
    ? 'dashboard'
    : activeTab;

  return (
    <AppShell>
      <Suspense fallback={<TabFallback />}>
        <AnimatePresence mode="wait">
          <motion.div
            key={safeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
          >
            {safeTab === 'dashboard' && <DashboardPage />}
            {safeTab === 'transactions' && <TransactionsPage />}
            {safeTab === 'drafts' && <InboxDraftsPage />}
            {safeTab === 'wallets' && <WalletsPage />}
            {safeTab === 'budgets' && <BudgetsPage />}
            {safeTab === 'goals' && <GoalsPage />}
            {safeTab === 'calendar' && <CalendarHubPage />}
            {safeTab === 'maintenance' && <MaintenancePage />}
            {safeTab === 'couple' && <CoupleSpacePage />}
            {safeTab === 'family' && <FamilyHubPage />}
            {safeTab === 'storage' && <StorageAndAccessPage />}
            {safeTab === 'settings' && <AdminSettingsPage />}
          </motion.div>
        </AnimatePresence>
      </Suspense>
      {(drawerOpen || hasOpenedDrawer) && (
        <Suspense fallback={null}>
          <TransactionDrawer />
        </Suspense>
      )}
      <VersionUpdateBanner />
      {pinSetupOpen && (
        <Suspense fallback={null}>
          <PinLockScreen
            mode="setup"
            user={user}
            onSuccess={completePinSetup}
            onSkipSetup={skipPinSetup}
            onLogout={logout}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

function SplashScreenHost() {
  const { splashTriggerId } = useApp();
  return (
    <>
      <SakurumaSplashScreen triggerId={1} durationMs={INITIAL_BOOT_SPLASH_MS} />
      <SakurumaSplashScreen triggerId={splashTriggerId} />
    </>
  );
}

export default function App() {
  useDisableContextMenu();
  const [showDemoMode, setShowDemoMode] = useState<boolean>(() => isDemoRouteActive());
  const [showPromoLanding, setShowPromoLanding] = useState<boolean>(
    () => !isDemoRouteActive() && shouldShowPromoLanding()
  );

  if (showDemoMode) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#EDEAE0]" aria-busy="true" />}>
        <DemoModeSandbox
          onExitToLogin={() => {
            markPromoLandingSeen();
            setShowDemoMode(false);
            setShowPromoLanding(false);
            try {
              if (typeof window !== 'undefined' && isDemoRouteActive()) {
                window.history.replaceState({}, '', '/');
              }
            } catch {
              // Abaikan
            }
          }}
        />
      </Suspense>
    );
  }

  if (showPromoLanding) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#FAF7F2]" aria-busy="true" />}>
        <PromoLandingGate
          onEnterApp={() => {
            markPromoLandingSeen();
            setShowPromoLanding(false);
          }}
          onOpenDemo={() => {
            try {
              if (typeof window !== 'undefined') {
                window.history.pushState({}, '', '/coba-demo');
              }
            } catch {
              // Abaikan
            }
            setShowPromoLanding(false);
            setShowDemoMode(true);
          }}
        />
      </Suspense>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <SplashScreenHost />
        <SakurumaRouter />
      </AppProvider>
    </MotionConfig>
  );
}
