import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  AppContext,
  type AppContextValue,
  type BudgetSubTab,
  type NavTab,
  type ThemeMode,
  type ToastMessage,
} from '../context/AppContext';
import type { ScopeFilter } from '../types/contract';
import type { UserJourneyState } from '../lib/journeyStore';
import { getCurrentMonthKey } from '../lib/format';
import { AppShell } from '../components/layout/AppShell';
import { EASE_PREMIUM } from '../components/ui/MotionPrimitives';
import { DEMO_USER_PROFILE, DEMO_VIEW_ONLY_MESSAGE } from '../data/demoDataset';
import {
  ensureDemoTimerStarted,
  formatDemoCountdown,
  getDemoRemainingMs,
  installDemoNetworkGuard,
  setDemoExpiredNotice,
  setDemoModeActive,
} from '../lib/demoMode';

const DashboardPage = lazy(() =>
  import('./DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const TransactionsPage = lazy(() => import('./TransactionsPage'));
const InboxDraftsPage = lazy(() => import('./InboxDraftsPage'));
const WalletsPage = lazy(() => import('./WalletsPage'));
const BudgetsPage = lazy(() => import('./BudgetsPage'));
const GoalsPage = lazy(() => import('./GoalsPage'));
const CalendarHubPage = lazy(() => import('./CalendarHubPage'));
const MaintenancePage = lazy(() => import('./MaintenancePage'));
const CoupleSpacePage = lazy(() => import('./CoupleSpacePage'));
const FamilyHubPage = lazy(() => import('./FamilyHubPage'));
const StorageAndAccessPage = lazy(() => import('./StorageAndAccessPage'));
const AdminSettingsPage = lazy(() => import('./AdminSettingsPage'));

const DEMO_CLAIM_URL =
  ((typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_LYNK_LIFETIME_URL : '') || '').trim() ||
  'https://lynk.id/levelupmedia';

const DEMO_JOURNEY: UserJourneyState = {
  life_phase: 'NEWLYWED',
  starting_level: 3,
  current_level: 3,
  xp_points: 450,
  completed_quests: ['first_tx', 'first_budget', 'first_goal'],
  onboarding_completed_at: '2026-12-01T08:00:00.000Z',
  updated_at: '2027-01-02T08:00:00.000Z',
};

function DemoTabFallback() {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Memuat halaman demo">
      <div className="card-surface h-24 animate-pulse rounded-2xl bg-elevated/60" />
      <div className="card-surface h-48 animate-pulse rounded-2xl bg-elevated/60" />
    </div>
  );
}

export interface DemoModeSandboxProps {
  onExitToLogin: (reason: 'expired' | 'manual') => void;
}

export function DemoModeSandbox({ onExitToLogin }: DemoModeSandboxProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [budgetsSubTab, setBudgetsSubTab] = useState<BudgetSubTab>('bujet');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentMonthKey());
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [maskAmounts, setMaskAmounts] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    ensureDemoTimerStarted();
    return getDemoRemainingMs();
  });

  const exitedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ id: String(Date.now()), text, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  const triggerExit = useCallback(
    (reason: 'expired' | 'manual') => {
      if (exitedRef.current) return;
      exitedRef.current = true;
      setDemoExpiredNotice(reason);
      setDemoModeActive(false);
      onExitToLogin(reason);
    },
    [onExitToLogin]
  );

  // Aktifkan isolasi jaringan produksi selama komponen demo terpasang
  useEffect(() => {
    setDemoModeActive(true);
    const uninstallGuard = installDemoNetworkGuard();
    return () => {
      uninstallGuard();
      setDemoModeActive(false);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sinkronisasi tema Terang/Gelap pada root dokumen hanya selama mode demo
  useEffect(() => {
    const root = document.documentElement;
    const prevHadDark = root.classList.contains('dark');
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    return () => {
      if (prevHadDark) root.classList.add('dark');
      else root.classList.remove('dark');
    };
  }, [theme]);

  // Hitung mundur 2 menit yang persisten (tahan refresh) dan kunci ke halaman login saat habis
  useEffect(() => {
    const initial = getDemoRemainingMs();
    if (initial <= 0) {
      triggerExit('expired');
      return;
    }
    setRemainingMs(initial);

    const id = window.setInterval(() => {
      const rem = getDemoRemainingMs();
      setRemainingMs(rem);
      if (rem <= 0) {
        window.clearInterval(id);
        triggerExit('expired');
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [triggerExit]);

  const blockMutationToast = useCallback(() => {
    showToast(DEMO_VIEW_ONLY_MESSAGE, 'info');
  }, [showToast]);

  const contextValue = useMemo<AppContextValue>(
    () => ({
      user: DEMO_USER_PROFILE,
      authLoading: false,
      activeTab,
      setActiveTab,
      budgetsSubTab,
      setBudgetsSubTab,
      reportModalOpen,
      setReportModalOpen,
      monthKey,
      setMonthKey,
      scope,
      setScope,
      theme,
      toggleTheme: () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')),
      sidebarCollapsed: true,
      toggleSidebar: () => {},
      maskAmounts,
      toggleMaskAmounts: () => setMaskAmounts((prev) => !prev),
      drawerOpen: false,
      drawerPresetGoalId: null,
      drawerPresetType: 'EXPENSE',
      openQuickEntry: () => blockMutationToast(),
      closeQuickEntry: () => {},
      refreshTick: 0,
      triggerRefresh: () => {},
      loginSuccess: () => {},
      logout: async () => {
        triggerExit('manual');
      },
      pinLocked: false,
      pinSetupOpen: false,
      hasRegisteredPin: false,
      unlockWithPin: () => {},
      splashTriggerId: 0,
      openPinSetup: () => blockMutationToast(),
      completePinSetup: () => {},
      skipPinSetup: () => {},
      lockAppNow: () => blockMutationToast(),
      gameModeLocked: false,
      lockGameMode: () => blockMutationToast(),
      unlockGameMode: () => {},
      refreshSupabaseProfile: async () => {},
      journey: DEMO_JOURNEY,
      journeyLoading: false,
      completeJourneyOnboarding: async () => blockMutationToast(),
      updateLifePhase: async () => blockMutationToast(),
      syncJourneySignals: () => {},
      claimJourneyLevelUp: async () => blockMutationToast(),
      toast,
      showToast,
    }),
    [
      activeTab,
      budgetsSubTab,
      reportModalOpen,
      monthKey,
      scope,
      theme,
      maskAmounts,
      toast,
      showToast,
      blockMutationToast,
      triggerExit,
    ]
  );

  const isUrgent = remainingMs <= 30_000;
  const countdownText = formatDemoCountdown(remainingMs);

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="sakuruma-demo-backdrop"
        className="flex min-h-[100dvh] w-full items-center justify-center bg-[#EDEAE0] sm:px-4 sm:py-5"
      >
        {/* Bingkai Ponsel Mini — proporsi identik referensi seruma.app/coba-demo */}
        <div
          data-testid="sakuruma-demo-phone-frame"
          className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-canvas sm:h-[min(860px,calc(100dvh-32px))] sm:max-w-[420px] sm:rounded-[34px] sm:shadow-[0_28px_80px_-18px_rgba(35,31,28,0.24)] sm:ring-1 sm:ring-black/10"
        >
          {/* Banner Promo & Timer Atas di dalam Bingkai Ponsel */}
          <div className="shrink-0 border-b border-black/10 bg-[#DFC99B] px-4 pb-3 pt-3.5 text-center text-[#231F1C]">
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] font-semibold leading-snug text-[#3D3118]">
              <span>Suka? Slot lifetime tinggal dikit —</span>
              <span
                data-testid="demo-countdown-badge"
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tracking-tight ${
                  isUrgent
                    ? 'animate-pulse bg-[#AE421F] text-white'
                    : 'bg-[#231F1C]/10 text-[#231F1C]'
                }`}
                aria-live="polite"
                title="Sisa waktu sesi demo (tidak mengulang saat refresh)"
              >
                Demo {countdownText}
              </span>
            </div>

            <div className="mt-2.5 flex flex-col items-center gap-1.5">
              <a
                href={DEMO_CLAIM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1E1B18] px-5 py-2 text-[13px] font-bold text-[#FAF7F2] shadow-sm transition-transform hover:bg-[#312B25] active:scale-[0.98]"
              >
                <span>Klaim Sekarang</span>
                <span aria-hidden="true">→</span>
              </a>

              <button
                type="button"
                data-testid="demo-exit-button"
                onClick={() => triggerExit('manual')}
                className="text-[11.5px] font-semibold text-[#5E4A24] underline decoration-[#5E4A24]/60 underline-offset-2 transition-colors hover:text-[#231F1C]"
              >
                Keluar dari mode demo
              </button>
            </div>
          </div>

          {/* Viewport Aplikasi Asli Sakuruma (transform membuat position:fixed tetap terkurung di dalam mockup) */}
          <div
            className="relative flex-1 overflow-y-auto overflow-x-hidden bg-canvas"
            style={{ transform: 'translateZ(0)' }}
            onSubmitCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
              blockMutationToast();
            }}
          >
            <AppContext.Provider value={contextValue}>
              <AppShell demoMobileFrame>
                <Suspense fallback={<DemoTabFallback />}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTab}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: EASE_PREMIUM }}
                    >
                      {activeTab === 'dashboard' && <DashboardPage />}
                      {activeTab === 'transactions' && <TransactionsPage />}
                      {activeTab === 'drafts' && <InboxDraftsPage />}
                      {activeTab === 'wallets' && <WalletsPage />}
                      {activeTab === 'budgets' && <BudgetsPage />}
                      {activeTab === 'goals' && <GoalsPage />}
                      {activeTab === 'calendar' && <CalendarHubPage />}
                      {activeTab === 'maintenance' && <MaintenancePage />}
                      {activeTab === 'couple' && <CoupleSpacePage />}
                      {activeTab === 'family' && <FamilyHubPage />}
                      {activeTab === 'storage' && <StorageAndAccessPage />}
                      {activeTab === 'settings' && <AdminSettingsPage />}
                    </motion.div>
                  </AnimatePresence>
                </Suspense>
              </AppShell>
            </AppContext.Provider>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
