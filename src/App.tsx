import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { PinLockScreen } from './components/security/PinLockScreen';
import { VersionUpdateBanner } from './components/pwa/VersionUpdateBanner';
import { LoginPage } from './pages/LoginPage';
import { OnboardingFamilyPage } from './pages/OnboardingFamilyPage';
import { JourneyOnboardingPage } from './pages/JourneyOnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { EASE_PREMIUM } from './components/ui/MotionPrimitives';
import { extractInviteCodeFromSearch, savePendingInviteCode } from './lib/inviteLink';
import { captureReferralFromUrl } from './lib/lifetimeAndSyiar';

// cloudflare_prod: Lazy-load secondary tabs, TransactionDrawer, & public landing page for optimal bundle splitting
const LandingPage = lazy(() => import('./pages/LandingPage'));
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
    <div className="space-y-4">
      <div className="card-surface h-24 animate-pulse rounded-2xl bg-elevated/60" />
      <div className="card-surface h-52 animate-pulse rounded-2xl bg-elevated/60" />
    </div>
  );
}

function SakurumaRouter() {
  const { user, authLoading, activeTab, drawerOpen, pinLocked, pinSetupOpen, unlockWithPin, completePinSetup, skipPinSetup, logout, journey, journeyLoading } = useApp();
  const [showLogin, setShowLogin] = useState<boolean>(() => shouldBypassLandingInitially());
  const [hasOpenedDrawer, setHasOpenedDrawer] = useState<boolean>(false);

  useEffect(() => {
    if (drawerOpen && !hasOpenedDrawer) {
      setHasOpenedDrawer(true);
    }
  }, [drawerOpen, hasOpenedDrawer]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-muted">
        Memuat sesi Sakuruma...
      </div>
    );
  }

  if (!user) {
    if (!showLogin) {
      return (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-muted">
              Memuat Sakuruma...
            </div>
          }
        >
          <LandingPage onEnterApp={() => setShowLogin(true)} />
          <VersionUpdateBanner />
        </Suspense>
      );
    }
    return (
      <>
        <LoginPage />
        <VersionUpdateBanner />
      </>
    );
  }

  if (pinLocked) {
    return (
      <PinLockScreen
        mode="unlock"
        user={user}
        onSuccess={unlockWithPin}
        onLogout={logout}
      />
    );
  }

  if (user.family_role === 'PENDING' && user.platform_role !== 'SUPER_ADMIN') {
    return <OnboardingFamilyPage />;
  }

  if (journeyLoading && user.family_role !== 'ANAK') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-muted">
        Menyiapkan perjalanan Sakuruma...
      </div>
    );
  }

  if (user.family_role !== 'ANAK' && (!journey || !journey.onboarding_completed_at)) {
    return <JourneyOnboardingPage />;
  }

  const isChildRole = user.family_role === 'ANAK';
  const safeTab =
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
        <PinLockScreen
          mode="setup"
          user={user}
          onSuccess={completePinSetup}
          onSkipSetup={skipPinSetup}
          onLogout={logout}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <SakurumaRouter />
      </AppProvider>
    </MotionConfig>
  );
}
