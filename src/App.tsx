import { lazy, Suspense } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { TransactionDrawer } from './components/tx/TransactionDrawer';
import { PinLockScreen } from './components/security/PinLockScreen';
import { LoginPage } from './pages/LoginPage';
import { OnboardingFamilyPage } from './pages/OnboardingFamilyPage';
import { DashboardPage } from './pages/DashboardPage';
import { EASE_PREMIUM } from './components/ui/MotionPrimitives';

// cloudflare_prod: Lazy-load secondary tabs for optimal bundle splitting
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const InboxDraftsPage = lazy(() => import('./pages/InboxDraftsPage'));
const WalletsPage = lazy(() => import('./pages/WalletsPage'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const CoupleSpacePage = lazy(() => import('./pages/CoupleSpacePage'));
const FamilyHubPage = lazy(() => import('./pages/FamilyHubPage'));
const StorageAndAccessPage = lazy(() => import('./pages/StorageAndAccessPage'));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'));

function TabFallback() {
  return (
    <div className="space-y-4">
      <div className="card-surface h-24 animate-pulse rounded-2xl bg-elevated/60" />
      <div className="card-surface h-52 animate-pulse rounded-2xl bg-elevated/60" />
    </div>
  );
}

function SakurumaRouter() {
  const { user, authLoading, activeTab, pinLocked, pinSetupOpen, unlockWithPin, completePinSetup, skipPinSetup, logout } = useApp();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-muted">
        Memuat sesi Sakuruma...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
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

  return (
    <AppShell>
      <Suspense fallback={<TabFallback />}>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
          >
            {activeTab === 'dashboard' && <DashboardPage />}
            {activeTab === 'transactions' && <TransactionsPage />}
            {activeTab === 'drafts' && <InboxDraftsPage />}
            {activeTab === 'wallets' && <WalletsPage />}
            {activeTab === 'budgets' && <BudgetsPage />}
            {activeTab === 'goals' && <GoalsPage />}
            {activeTab === 'couple' && <CoupleSpacePage />}
            {activeTab === 'family' && <FamilyHubPage />}
            {activeTab === 'storage' && <StorageAndAccessPage />}
            {activeTab === 'settings' && <AdminSettingsPage />}
          </motion.div>
        </AnimatePresence>
      </Suspense>
      <TransactionDrawer />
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
