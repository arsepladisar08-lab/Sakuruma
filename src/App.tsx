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

// TAHAP 8A.1: Lazy-load halaman berat & modal sekunder agar bundel utama tetap ramping di seluler
const LandingPage = lazy(() => import('./pages/LandingPage'));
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

function shouldBypassLandingInitially(): boolean {
  if (typeof window === 'undefined') return true;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  captureReferralFromUrl();
  const inviteFromUrl = extractInviteCodeFromSearch(search);
  if (inviteFromUrl) {
    savePendingInviteCode(inviteFromUrl);
    return true;
  }
  if (
    search.includes('login=1') ||
    search.includes('app=1') ||
    search.includes('invite=') ||
    search.includes('code=') ||
    search.includes('drive_oauth=') ||
    hash.includes('access_token=') ||
    hash.includes('error=')
  ) {
    return true;
  }
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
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
  const [showLogin, setShowLogin] = useState<boolean>(() => shouldBypassLandingInitially());
  const [hasOpenedDrawer, setHasOpenedDrawer] = useState<boolean>(false);

  useEffect(() => {
    if (drawerOpen && !hasOpenedDrawer) {
      setHasOpenedDrawer(true);
    }
  }, [drawerOpen, hasOpenedDrawer]);

  if (authLoading) {
    return <FullScreenFallback label="Memuat sesi Sakuruma..." />;
  }

  if (!user) {
    if (!showLogin) {
      return (
        <Suspense fallback={<FullScreenFallback />}>
          <LandingPage onEnterApp={() => setShowLogin(true)} />
          <VersionUpdateBanner />
        </Suspense>
      );
    }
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
  return <SakurumaSplashScreen triggerId={splashTriggerId} />;
}

export default function App() {
  useDisableContextMenu();
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <SplashScreenHost />
        <SakurumaRouter />
      </AppProvider>
    </MotionConfig>
  );
}
