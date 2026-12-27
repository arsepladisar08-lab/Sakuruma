import { useBodyScrollLock } from '../ui/ModalPortal';
import { isTabHiddenByLifePhase, isTabUnlockedForJourney } from '../../lib/journeyStore';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { type NavTab, useApp } from '../../context/AppContext';
import { formatMonthLabel, shiftMonthKey } from '../../lib/format';
import { IS_SIMULATION_MODE, flushPendingOfflineTransactions, getSessionToken, isDevSandboxToken } from '../../lib/gasClient';
import { buildGoogleSpreadsheetUrl } from '../../lib/kotakAmanah';
import { fetchFamilyLicenseAndSyiar } from '../../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../../lib/lifetimeGate';
import { LifetimeWelcomeModal, hasSeenLifetimeWelcome, markLifetimeWelcomeSeen } from '../settings/LifetimeWelcomeModal';
import { countPendingOfflineTxForUser } from '../../lib/offlineTxQueue';
import { getLastTrialQuota, refreshTrialQuota, subscribeTrialQuota, type TrialQuotaState } from '../../lib/trialAdapter';
import type { ScopeFilter } from '../../types/contract';
import { SakurumaLogo } from '../ui/SakurumaLogo';
import { OfflineIndicator, PWAInstallButton } from '../pwa/PwaControls';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';
import { TOUR_CONFIG } from '../tour/tourConfig';
import { OfflineQueueBanner } from './OfflineQueueBanner';
import { LogoutPendingQueueModal } from './LogoutPendingQueueModal';
import { QuickEntryFloatingBar } from '../tx/QuickEntryFloatingBar';
import { DesktopQuickFab } from './DesktopQuickFab';

const ProductTourOverlay = lazy(() =>
  import('../tour/ProductTourOverlay').then((m) => ({ default: m.ProductTourOverlay }))
);

interface AppShellProps {
  children: React.ReactNode;
}

const SCOPE_OPTIONS: Array<{ value: ScopeFilter; label: string }> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'SHARED', label: 'Bersama' },
  { value: 'PERSONAL', label: 'Pribadi' },
];

export function AppShell({ children }: AppShellProps) {
  const {
    user,
    journey,
    activeTab,
    setActiveTab,
    setReportModalOpen,
    monthKey,
    setMonthKey,
    scope,
    setScope,
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    maskAmounts,
    toggleMaskAmounts,
    openQuickEntry,
    hasRegisteredPin,
    lockAppNow,
    openPinSetup,
    logout,
    triggerRefresh,
    showToast,
    toast,
  } = useApp();

  const [moreOpen, setMoreOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [trialQuota, setTrialQuota] = useState<TrialQuotaState>(() => getLastTrialQuota());
  const [logoutWarnPendingCount, setLogoutWarnPendingCount] = useState(0);
  const [logoutFlushing, setLogoutFlushing] = useState(false);
  const [quickBarOpen, setQuickBarOpen] = useState(false);
  const [isLifetimeFamily, setIsLifetimeFamily] = useState(false);
  const [lifetimeWelcomeOpen, setLifetimeWelcomeOpen] = useState(false);

  const driveSheetUrl = useMemo(() => {
    if (user?.storage_mode !== 'BYO_OAUTH_DRIVE' && user?.storage_mode !== 'BYO_SHEETS') {
      return null;
    }
    return buildGoogleSpreadsheetUrl(user?.spreadsheet_id);
  }, [user?.storage_mode, user?.spreadsheet_id]);

  useEffect(() => {
    const isSandbox = isDevSandboxToken(getSessionToken());
    if (isSandbox) {
      setIsLifetimeFamily(true);
      return;
    }
    if (!user?.family_id) {
      setIsLifetimeFamily(false);
      return;
    }
    let active = true;
    void fetchFamilyLicenseAndSyiar(user.family_id).then((info) => {
      if (!active || !info) return;
      const evalRes = evaluateLifetimeAccess({
        licenseTier: info.license_tier,
        familyCreatedAt: info.family_created_at,
        accountCreatedAt: user.created_at,
      });
      setIsLifetimeFamily(evalRes.isLifetime);
      if (evalRes.isLifetime && !hasSeenLifetimeWelcome(user.family_id)) {
        setLifetimeWelcomeOpen(true);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.family_id, user?.created_at]);

  const closeLifetimeWelcome = useCallback(() => {
    if (user?.family_id) markLifetimeWelcomeSeen(user.family_id);
    setLifetimeWelcomeOpen(false);
  }, [user?.family_id]);
  const [fabPressing, setFabPressing] = useState(false);
  const fabTimerRef = useRef<number | null>(null);
  const fabLongPressedRef = useRef(false);

  const clearFabTimer = useCallback(() => {
    if (fabTimerRef.current !== null) {
      window.clearTimeout(fabTimerRef.current);
      fabTimerRef.current = null;
    }
    setFabPressing(false);
  }, []);

  const handleFabPointerDown = useCallback(() => {
    fabLongPressedRef.current = false;
    setFabPressing(true);
    if (fabTimerRef.current !== null) window.clearTimeout(fabTimerRef.current);
    fabTimerRef.current = window.setTimeout(() => {
      fabLongPressedRef.current = true;
      setFabPressing(false);
      fabTimerRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore vibration restriction
        }
      }
      setQuickBarOpen(true);
    }, 420);
  }, []);

  const handleFabClick = useCallback(() => {
    if (fabLongPressedRef.current) {
      fabLongPressedRef.current = false;
      return;
    }
    openQuickEntry({ txType: 'EXPENSE' });
  }, [openQuickEntry]);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey || e.altKey) && e.key.toLowerCase() === 'k') {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        setQuickBarOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      clearFabTimer();
    };
  }, [clearFabTimer]);

  const handleRequestLogout = useCallback(() => {
    const pendingCount = countPendingOfflineTxForUser(user?.user_id);
    if (pendingCount > 0) {
      setLogoutWarnPendingCount(pendingCount);
      return;
    }
    void logout();
  }, [logout, user?.user_id]);

  const handleFlushBeforeLogout = useCallback(async () => {
    if (!user?.user_id || logoutFlushing) return;
    setLogoutFlushing(true);
    try {
      const res = await flushPendingOfflineTransactions(user.user_id);
      const delivered = res.sent + res.replayed;
      if (delivered > 0) {
        triggerRefresh();
        showToast(`${delivered} transaksi offline berhasil dikirim sebelum keluar.`, 'success');
      }
      const remaining = countPendingOfflineTxForUser(user.user_id);
      if (remaining === 0) {
        setLogoutWarnPendingCount(0);
        await logout();
      } else {
        setLogoutWarnPendingCount(remaining);
        showToast(`Masih ada ${remaining} transaksi belum terkirim di antrean offline.`, 'info');
      }
    } finally {
      setLogoutFlushing(false);
    }
  }, [logout, logoutFlushing, showToast, triggerRefresh, user?.user_id]);

  useEffect(() => {
    if (user?.storage_mode !== 'TRIAL') return;
    const unsub = subscribeTrialQuota(setTrialQuota);
    void refreshTrialQuota();
    return unsub;
  }, [user?.storage_mode, user?.family_id]);

  useEffect(() => {
    if (!TOUR_CONFIG.autoStartForNewUsers) return;
    try {
      if (window.localStorage.getItem(TOUR_CONFIG.storageKey)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      setTourOpen(true);
    }, 650);
    return () => window.clearTimeout(timer);
  }, []);

  const handleCloseTour = useCallback((reason: 'completed' | 'skipped') => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_CONFIG.storageKey, reason);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleStartTour = useCallback(() => {
    setMoreOpen(false);
    setTourOpen(true);
  }, []);

  const tourLifecycleHelpers = useMemo(
    () => ({
      setActiveTab,
      closeMobileMore: () => setMoreOpen(false),
    }),
    [setActiveTab]
  );

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const isChildRole = user?.family_role === 'ANAK';
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: string;
    adminOnly?: boolean;
    hideForChild?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dasbor', icon: 'home' },
    { id: 'transactions', label: 'Transaksi', icon: 'receipt_long' },
    { id: 'drafts', label: 'Inbox Draft', icon: 'inbox', hideForChild: true },
    { id: 'wallets', label: 'Dompet', icon: 'account_balance_wallet' },
    { id: 'budgets', label: 'Anggaran', icon: 'pie_chart', hideForChild: true },
    { id: 'goals', label: 'Target', icon: 'savings' },
    { id: 'calendar', label: 'Kalender', icon: 'calendar_month' },
    { id: 'maintenance', label: 'Perawatan', icon: 'build', hideForChild: true },
    { id: 'couple', label: 'Berdua', icon: 'favorite', hideForChild: true },
    { id: 'family', label: 'Keluarga', icon: 'diversity_3' },
    { id: 'storage', label: 'Penyimpanan', icon: 'cloud_sync' },
    { id: 'settings', label: 'Pengaturan', icon: 'settings', adminOnly: true, hideForChild: true },
  ];

  const visibleNav = navItems.filter((item) => {
    if (item.adminOnly && user?.role !== 'ADMIN') return false;
    if (item.hideForChild && isChildRole) return false;
    const jCheck = isTabUnlockedForJourney(item.id, journey, user?.role === 'ADMIN');
    if (jCheck.hiddenByPhase) return false;
    return true;
  });

  const userDisplayName = (user?.display_name || user?.email || 'Anggota').trim();
  const userInitial = userDisplayName.charAt(0).toUpperCase() || 'A';

  useBodyScrollLock(moreOpen);

  const isMoreActive =
    activeTab === 'drafts' ||
    (!isChildRole && activeTab === 'wallets') ||
    activeTab === 'goals' ||
    activeTab === 'maintenance' ||
    activeTab === 'couple' ||
    activeTab === 'family' ||
    activeTab === 'storage' ||
    activeTab === 'settings';

  const navigateFromMore = (tab: NavTab) => {
    setActiveTab(tab);
    setMoreOpen(false);
  };

  const goHome = () => {
    setActiveTab('dashboard');
    setMoreOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activePhase = journey?.life_phase || 'NEWLYWED';
  const isSinglePhase = activePhase === 'SINGLE';
  const hideCoupleMobile = isChildRole || isTabHiddenByLifePhase('couple', activePhase);
  const hideFamilyMobile = !isChildRole && isTabHiddenByLifePhase('family', activePhase);

  return (
    <div className="pwa-safe-x min-h-[100dvh] overflow-x-clip bg-canvas text-ink">
      {/* Fixed 240px Desktop Left Sidebar (Stitch 1:1, with optional Ctrl+B rail collapse) */}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col justify-between border-r border-line bg-surface p-4 transition-[width] duration-200 ease-out md:flex ${
          sidebarCollapsed ? 'w-[76px] px-2.5' : 'w-[240px]'
        }`}
      >
        <div className="flex flex-col gap-6">
          {/* Brand Header (Logo & Nama = Shortcut Beranda; tombol expand menempel di samping kanan logo saat collapsed) */}
          <div
            className={`relative flex items-center gap-2 pt-1 ${
              sidebarCollapsed ? 'justify-center' : 'justify-between px-1'
            }`}
          >
            <button
              type="button"
              onClick={goHome}
              title="Kembali ke Beranda Sakuruma"
              aria-label="Kembali ke Beranda Sakuruma"
              className={`tactile flex min-w-0 items-center gap-3 rounded-xl text-left transition-opacity hover:opacity-90 ${
                sidebarCollapsed ? 'justify-center' : 'flex-1 px-1 py-0.5'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-on shadow-sm">
                <SakurumaLogo className="h-5 w-5" />
              </span>
              {!sidebarCollapsed && (
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-[17px] font-extrabold leading-tight tracking-tight text-ink">Sakuruma</span>
                  <span className="truncate text-[11px] font-medium text-muted">Keuangan Serumah</span>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'Perluas sidebar (Ctrl+B)' : 'Kecilkan sidebar (Ctrl+B)'}
              aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Kecilkan sidebar'}
              className={
                sidebarCollapsed
                  ? 'tactile absolute -right-5 top-1/2 z-40 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent'
                  : 'tactile inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-elevated hover:text-ink'
              }
            >
              <MatIcon name={sidebarCollapsed ? 'chevron_right' : 'chevron_left'} size={sidebarCollapsed ? 16 : 18} />
            </button>
          </div>

          {/* Primary Nav */}
          <nav data-tour="nav-desktop" aria-label="Navigasi utama" className="flex flex-col gap-1">
            {visibleNav.map((item) => {
              const isActive = activeTab === item.id;
              const jCheck = isTabUnlockedForJourney(item.id, journey, user?.role === 'ADMIN');
              const isLocked = !jCheck.unlocked;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour={item.id === 'storage' ? 'storage-desktop' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={item.label}
                  className={`tactile group relative flex min-h-[44px] w-full items-center rounded-xl py-2 text-sm font-semibold transition-colors ${
                    sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
                  } ${
                    isActive
                      ? 'text-pastel-peach-ink'
                      : 'text-muted hover:bg-elevated/80 hover:text-ink'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-active-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl border border-pastel-peach-line/80 bg-pastel-peach"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center">
                    <MatIcon name={item.icon} size={20} filled={isActive} />
                  </span>
                  {!sidebarCollapsed && (
                    <span className="relative z-10 flex min-w-0 flex-1 items-center justify-between gap-1.5">
                      <span className={`truncate ${isLocked ? 'opacity-55' : ''}`}>{item.label}</span>
                      {isLocked && (
                        <span
                          title={`Terbuka di Level ${jCheck.requiredLevel}`}
                          className="inline-flex items-center gap-0.5 rounded-full bg-elevated px-1.5 py-0.5 text-[9px] font-bold text-muted"
                        >
                          <MatIcon name="lock" size={11} />
                          <span>Lv.{jCheck.requiredLevel}</span>
                        </span>
                      )}
                    </span>
                  )}
                  {sidebarCollapsed && (
                    <span className="pointer-events-none absolute left-full z-40 ml-3 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer: Active User Badge + Theme & Logout */}
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 px-2 py-1.5">
              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
              >
                {userInitial}
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-xs font-semibold text-ink">
                  {userDisplayName}
                </span>
                <span className="truncate text-[11px] font-medium text-income">Tersinkron</span>
              </div>
            </div>
          )}

          <div className={`flex items-center gap-2 ${sidebarCollapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              className={`tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-elevated text-ink transition-colors hover:bg-accent-soft hover:text-accent ${
                sidebarCollapsed ? 'w-11 px-0' : 'flex-1 px-3'
              }`}
            >
              <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
              {!sidebarCollapsed && (
                <span className="text-xs font-semibold">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
              )}
            </button>
            <button
              type="button"
              onClick={hasRegisteredPin ? lockAppNow : openPinSetup}
              aria-label={hasRegisteredPin ? 'Kunci aplikasi dengan PIN' : 'Atur PIN cepat 6 digit'}
              title={hasRegisteredPin ? 'Kunci layar (PIN)' : 'Atur PIN cepat'}
              className="tactile inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-3 text-muted transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <MatIcon name={hasRegisteredPin ? 'lock' : 'pin'} size={20} />
            </button>
            <button
              type="button"
              onClick={handleRequestLogout}
              aria-label="Keluar dari Sakuruma"
              title="Keluar"
              className="tactile inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-3 text-muted transition-colors hover:bg-expense-soft hover:text-expense"
            >
              <MatIcon name="logout" size={20} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div
        className={`flex min-h-[100dvh] flex-col pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] transition-[padding] duration-200 ease-out md:pb-10 ${
          sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-[240px]'
        }`}
      >
        {/* TAHAP 2.3 (v3.1.16): Instant De-Commercialization — banner Uji Coba hanya untuk akun Free */}
        {user?.storage_mode === 'TRIAL' && !isLifetimeFamily && (
          <div
            data-testid="trial-quota-top-banner"
            className="flex flex-wrap items-center justify-center gap-2 border-b border-warning/25 bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold text-warning"
          >
            <span>Uji Coba: sisa {trialQuota.remaining}/{trialQuota.limit || user.trial_tx_limit || 100} transaksi</span>
            <button
              type="button"
              onClick={() => setActiveTab('storage')}
              className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-accent shadow-sm hover:opacity-90"
            >
              Hubungkan Google Sheets Saya
            </button>
          </div>
        )}

        {IS_SIMULATION_MODE && (
          <div className="border-b border-line bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold text-warning">
            Mode Simulasi Lokal Aktif · PIN Admin simulasi: 123456
          </div>
        )}

        {/* Desktop 64px Frosted Topbar (Stitch 1:1) */}
        <header className="sticky top-0 z-20 hidden min-h-[64px] items-center justify-between gap-4 border-b border-line/80 bg-surface/85 px-6 py-2.5 shadow-sm backdrop-blur-md md:flex">
          <div data-tour="month-scope-desktop" className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-full border border-line bg-elevated p-1">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                aria-label="Bulan sebelumnya"
                className="tactile flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
              >
                <MatIcon name="chevron_left" size={18} />
              </button>
              <span className="min-w-[116px] px-2 text-center text-sm font-semibold text-ink tabular-nums">
                {formatMonthLabel(monthKey)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                aria-label="Bulan berikutnya"
                className="tactile flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
              >
                <MatIcon name="chevron_right" size={18} />
              </button>
            </div>

            {driveSheetUrl ? (
              <a
                href={driveSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="desktop-drive-trust-pill"
                title="Data tersimpan di Google Drive pribadi Anda · klik untuk buka Spreadsheet"
                className="tactile inline-flex items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-2.5 py-1 text-[11px] font-semibold text-pastel-sage-ink hover:opacity-90"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>Tersimpan di Drive Anda</span>
                <span className="opacity-60">·</span>
                <span className="underline decoration-dotted underline-offset-2">Buka Sheet</span>
                <MatIcon name="open_in_new" size={12} />
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-2.5 py-1 text-[11px] font-medium text-pastel-sage-ink">
                <span className="h-2 w-2 rounded-full bg-pastel-sage-ink" />
                <span>Tersinkron</span>
              </span>
            )}

            {isLifetimeFamily && (
              <span
                data-testid="desktop-lifetime-quiet-pill"
                className="hidden items-center gap-1 rounded-full border border-line bg-elevated/80 px-2.5 py-1 text-[11px] font-semibold text-muted xl:inline-flex"
              >
                <MatIcon name="verified" size={13} className="text-pastel-sage-ink" />
                <span>Sakuruma Serumah · Lifetime</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Scope Switcher */}
            <div
              role="tablist"
              aria-label="Filter cakupan dompet"
              className="hidden items-center gap-1 rounded-full border border-line bg-elevated p-1 lg:inline-flex"
            >
              {SCOPE_OPTIONS.map((opt) => {
                const active = scope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(opt.value)}
                    className={`relative min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                      active ? 'text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="desktop-scope-pill"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={handleStartTour}
              aria-label="Panduan fitur interaktif"
              title="Panduan Fitur"
              className="tactile inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-elevated text-ink transition-colors hover:bg-accent-soft hover:text-accent"
            >
              <MatIcon name="help" size={20} />
            </button>

            <button
              type="button"
              data-tour="privacy-desktop"
              onClick={toggleMaskAmounts}
              aria-pressed={maskAmounts}
              aria-label={maskAmounts ? 'Tampilkan nominal Rp' : 'Sembunyikan nominal Rp'}
              className="tactile inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-line bg-elevated px-3 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
            >
              <MatIcon name={maskAmounts ? 'visibility_off' : 'visibility'} size={20} />
              <span>Rp •••</span>
            </button>


          </div>
        </header>

        {/* Mobile 56px Clean Centered Frosted Header — Logo = Shortcut ke Beranda */}
        <header className="pwa-safe-top sticky top-0 z-20 flex min-h-[56px] items-center justify-center border-b border-line/70 bg-surface/80 px-4 py-2 shadow-sm backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={goHome}
            aria-label="Kembali ke Beranda Sakuruma"
            title="Kembali ke Beranda"
            className="tactile inline-flex items-center gap-2.5 rounded-full px-3 py-1 transition-colors hover:bg-elevated/70"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-on shadow-sm">
              <SakurumaLogo className="h-[18px] w-[18px]" />
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-ink">Sakuruma</span>
          </button>
        </header>

        {/* Mobile Month + Sync Strip (Non-Dashboard tabs keep compact Privacy/Theme controls & Scope tabs) */}
        <div data-tour="month-scope-mobile" className="flex flex-col gap-2.5 px-3 pt-3.5 sm:px-4 md:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex min-w-0 items-center gap-0.5 rounded-full border border-line bg-surface p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                aria-label="Bulan sebelumnya"
                className="tactile flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink"
              >
                <MatIcon name="chevron_left" size={18} />
              </button>
              <span className="truncate px-1.5 text-xs font-semibold text-ink tabular-nums">
                {formatMonthLabel(monthKey)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                aria-label="Bulan berikutnya"
                className="tactile flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink"
              >
                <MatIcon name="chevron_right" size={18} />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {driveSheetUrl ? (
                <a
                  href={driveSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="mobile-drive-trust-pill"
                  title="Buka Google Sheets di Drive pribadi Anda"
                  className="tactile inline-flex items-center gap-1 rounded-full border border-pastel-sage-line bg-pastel-sage px-2.5 py-1 text-[11px] font-semibold text-pastel-sage-ink"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                  <span>Drive Anda</span>
                  <MatIcon name="open_in_new" size={11} />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-2.5 py-1 text-[11px] font-medium text-pastel-sage-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-pastel-sage-ink" />
                  <span>Tersinkron</span>
                </span>
              )}

              {activeTab !== 'dashboard' && (
                <>
                  <button
                    type="button"
                    data-tour="privacy-mobile"
                    onClick={toggleMaskAmounts}
                    aria-pressed={maskAmounts}
                    aria-label={maskAmounts ? 'Tampilkan nominal Rp' : 'Sembunyikan nominal Rp'}
                    className="tactile inline-flex h-[38px] w-[38px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs"
                  >
                    <MatIcon name={maskAmounts ? 'visibility_off' : 'visibility'} size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => toggleTheme(e)}
                    aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
                    className="tactile inline-flex h-[38px] w-[38px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs"
                  >
                    <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
                  </button>
                </>
              )}
            </div>
          </div>

          {(activeTab === 'transactions' || activeTab === 'wallets') && (
            <div
              role="tablist"
              aria-label="Filter cakupan dompet"
              className="grid w-full grid-cols-3 gap-1 rounded-full border border-line bg-elevated p-1"
            >
              {SCOPE_OPTIONS.map((opt) => {
                const active = scope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(opt.value)}
                    className={`relative min-h-[38px] rounded-full px-2 text-xs font-semibold transition-colors ${
                      active ? 'text-ink' : 'text-muted'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mobile-scope-pill"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Main Workspace Container */}
        <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col px-4 py-4 md:px-6 md:py-6">
          <OfflineQueueBanner />
          {children}
        </main>
      </div>

      {/* Mobile "Mau ke mana?" Lainnya Bottom Sheet */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            className="fixed inset-0 z-40 flex items-end justify-center bg-dark-background/55 backdrop-blur-[2px] md:hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-sheet-title"
            onClick={() => setMoreOpen(false)}
          >
            <motion.div
              initial={{ y: 44, opacity: 0.6 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 44, opacity: 0 }}
              transition={SPRING_SNAPPY}
              className="flex max-h-[88dvh] w-full flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-[26px] border-t border-line bg-surface p-4 pb-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-line" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                    Ruang Lainnya
                  </span>
                  <h2 id="more-sheet-title" className="text-lg font-semibold text-ink">
                    Mau ke mana?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Tutup menu lainnya"
                  className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-elevated text-ink"
                >
                  <MatIcon name="close" size={20} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {!isChildRole && (
                  <button
                    type="button"
                    onClick={() => navigateFromMore('drafts')}
                    className={`tactile col-span-2 flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left ${
                      activeTab === 'drafts'
                        ? 'border-accent/40 bg-accent-soft/60'
                        : 'border-line bg-canvas'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent shadow-sm">
                        <MatIcon name="inbox" size={20} />
                      </span>
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-ink">Inbox Draft</span>
                        <span className="text-xs text-muted">Konfirmasi mutasi email &amp; notif Android</span>
                      </div>
                    </div>
                    <MatIcon name="arrow_forward" size={20} className="text-muted" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigateFromMore('goals')}
                  className={`tactile flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left ${
                    activeTab === 'goals'
                      ? 'border-pastel-lavender-line bg-pastel-lavender'
                      : 'border-pastel-lavender-line/70 bg-pastel-lavender/65'
                  }`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm">
                    <MatIcon name="savings" size={20} />
                  </span>
                  <span className="text-sm font-semibold text-ink">Target</span>
                  <span className="text-xs text-muted">Rencana &amp; mimpi kita</span>
                </button>

                {!isChildRole && (
                  <button
                    type="button"
                    onClick={() => navigateFromMore('wallets')}
                    className={`tactile flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left ${
                      activeTab === 'wallets'
                        ? 'border-pastel-sky-line bg-pastel-sky'
                        : 'border-pastel-sky-line/70 bg-pastel-sky/65'
                    }`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-sky-ink shadow-sm">
                      <MatIcon name="account_balance_wallet" size={20} />
                    </span>
                    <span className="text-sm font-semibold text-ink">Dompet</span>
                    <span className="text-xs text-muted">Saldo bersama &amp; pribadi</span>
                  </button>
                )}

                {!hideCoupleMobile && (
                  <button
                    type="button"
                    onClick={() => navigateFromMore('couple')}
                    className={`tactile flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left ${
                      activeTab === 'couple'
                        ? 'border-pastel-blush-line bg-pastel-blush'
                        : 'border-pastel-blush-line/70 bg-pastel-blush/65'
                    }`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-blush-ink shadow-sm">
                      <MatIcon name="favorite" size={20} />
                    </span>
                    <span className="text-sm font-semibold text-ink">Berdua</span>
                    <span className="text-xs text-muted">Money Date &amp; roulette</span>
                  </button>
                )}

                {!hideFamilyMobile && (
                  <button
                    type="button"
                    onClick={() => navigateFromMore('family')}
                    className={`tactile flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left ${
                      activeTab === 'family'
                        ? 'border-pastel-sage-line bg-pastel-sage'
                        : 'border-pastel-sage-line/70 bg-pastel-sage/65'
                    }`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-sage-ink shadow-sm">
                      <MatIcon name="diversity_3" size={20} />
                    </span>
                    <span className="text-sm font-semibold text-ink">Keluarga</span>
                    <span className="text-xs text-muted">Pertanyaan &amp; Ular Tangga</span>
                  </button>
                )}

                {isSinglePhase && (
                  <div className="col-span-2 rounded-2xl border border-line/70 bg-canvas/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
                    Menu <span className="font-semibold text-ink">Berdua</span> &amp;{' '}
                    <span className="font-semibold text-ink">Keluarga</span> dilipat otomatis selama fase{' '}
                    <span className="font-semibold text-ink">Mandiri</span>. Kapan pun siap menikah, ubah fase di
                    Penyimpanan &amp; Keluarga — riwayat lamamu tetap utuh &amp; pribadi.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigateFromMore('storage')}
                className={`tactile flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left ${
                  activeTab === 'storage' ? 'border-accent/40 bg-accent-soft/50' : 'border-line bg-canvas'
                }`}
              >
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-ink">Penyimpanan &amp; Keluarga</span>
                  <span className="text-xs text-muted">
                    Kode undangan, Mode Uji Coba, &amp; koneksi Google Sheets pribadi
                  </span>
                </div>
                <MatIcon name="arrow_forward" size={20} className="text-muted" />
              </button>

              {user?.role === 'ADMIN' && !isChildRole && (
                <button
                  type="button"
                  onClick={() => navigateFromMore('settings')}
                  className={`tactile flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left ${
                    activeTab === 'settings'
                      ? 'border-pastel-peach-line bg-pastel-peach'
                      : 'border-line bg-canvas'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-ink">Pengaturan</span>
                    <span className="text-xs text-muted">Anggota, privasi, dan koneksi Google Sheets</span>
                  </div>
                  <MatIcon name="arrow_forward" size={20} className="text-muted" />
                </button>
              )}

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    setReportModalOpen(true);
                  }}
                  className="tactile flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-canvas px-2 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name="bar_chart" size={17} />
                  <span>Laporan</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartTour}
                  className="tactile flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-canvas px-2 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name="tour" size={17} />
                  <span>Tur</span>
                </button>
                <a
                  href="/panduan.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMoreOpen(false)}
                  className="tactile flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-canvas px-2 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name="menu_book" size={17} />
                  <span>Panduan</span>
                </a>
              </div>

              <div className="flex items-center justify-between gap-2">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    if (hasRegisteredPin) {
                      lockAppNow();
                    } else {
                      openPinSetup();
                    }
                  }}
                  className="tactile flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name={hasRegisteredPin ? 'lock' : 'pin'} size={18} />
                  <span>{hasRegisteredPin ? 'Kunci PIN' : 'Atur PIN 6 Digit'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  handleRequestLogout();
                }}
                className="tactile flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-4 text-xs font-semibold text-expense hover:bg-expense-soft"
              >
                <MatIcon name="logout" size={18} />
                <span>Keluar dari Sakuruma</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Blurred 5-Slot Mobile Bottom Nav Pill (Stitch 1:1 — 360px safe) */}
      <nav
        data-tour="nav-mobile"
        aria-label="Navigasi bawah"
        className="fixed inset-x-2.5 bottom-3 z-30 mb-[env(safe-area-inset-bottom,0px)] grid grid-cols-5 items-end gap-0.5 rounded-2xl border border-line/80 bg-surface/90 px-1.5 py-1.5 shadow-xl backdrop-blur-md sm:inset-x-3 sm:gap-1 sm:px-2 md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          aria-current={activeTab === 'transactions' ? 'page' : undefined}
          className={`tactile flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 transition-colors ${
            activeTab === 'transactions' ? 'bg-accent-soft/75 text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          <MatIcon name="receipt_long" size={20} filled={activeTab === 'transactions'} />
          <span className="max-w-full truncate text-[10px] font-semibold">Transaksi</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('calendar')}
          aria-current={activeTab === 'calendar' ? 'page' : undefined}
          className={`tactile flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 transition-colors ${
            activeTab === 'calendar' ? 'bg-accent-soft/75 text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          <MatIcon name="calendar_month" size={20} filled={activeTab === 'calendar'} />
          <span className="max-w-full truncate text-[10px] font-semibold">Kalender</span>
        </button>

        <div className="flex min-w-0 flex-col items-center justify-end">
          <button
            type="button"
            data-tour="quick-entry-mobile"
            onClick={handleFabClick}
            onPointerDown={handleFabPointerDown}
            onPointerUp={clearFabTimer}
            onPointerLeave={clearFabTimer}
            onPointerCancel={clearFabTimer}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Catat transaksi baru (tahan lama untuk Catat Cepat 1-Baris)"
            title="Ketuk untuk form lengkap, tahan lama untuk Catat Cepat 1-Baris"
            className={`tactile relative -mt-5 inline-flex h-12 w-12 select-none items-center justify-center rounded-full border-2 border-surface bg-accent text-accent-on shadow-lg transition-transform ${
              fabPressing ? 'scale-110 ring-4 ring-accent/35' : ''
            }`}
          >
            <MatIcon name={fabPressing ? 'bolt' : 'add'} size={24} />
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-surface bg-pastel-butter text-pastel-butter-ink shadow-xs"
            >
              <MatIcon name="bolt" size={10} filled />
            </span>
          </button>
          <span className="mt-0.5 max-w-full truncate text-[9px] font-semibold text-accent">
            {fabPressing ? 'Kilat...' : 'Catat · tahan'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab(isChildRole ? 'wallets' : 'budgets')}
          aria-current={activeTab === (isChildRole ? 'wallets' : 'budgets') ? 'page' : undefined}
          className={`tactile flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 transition-colors ${
            activeTab === (isChildRole ? 'wallets' : 'budgets')
              ? 'bg-accent-soft/75 text-accent'
              : 'text-muted hover:text-ink'
          }`}
        >
          <MatIcon
            name="account_balance_wallet"
            size={20}
            filled={activeTab === (isChildRole ? 'wallets' : 'budgets')}
          />
          <span className="max-w-full truncate text-[10px] font-semibold">{isChildRole ? 'Dompet' : 'Anggaran'}</span>
        </button>

        <button
          type="button"
          data-tour="more-mobile"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={`tactile flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 transition-colors ${
            isMoreActive || moreOpen ? 'bg-accent-soft/75 text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          <MatIcon name="more_horiz" size={20} filled={isMoreActive || moreOpen} />
          <span className="max-w-full truncate text-[10px] font-semibold">Lainnya</span>
        </button>
      </nav>

      <DesktopQuickFab
        activeTab={activeTab}
        onOpenTransaction={() => openQuickEntry({ txType: 'EXPENSE' })}
        onOpenQuickBar={() => setQuickBarOpen((prev) => !prev)}
      />

      <QuickEntryFloatingBar
        open={quickBarOpen}
        onClose={() => setQuickBarOpen(false)}
        onOpenFullForm={() => openQuickEntry({ txType: 'EXPENSE' })}
      />

      <LifetimeWelcomeModal
        open={lifetimeWelcomeOpen}
        familyId={user?.family_id}
        userEmail={user?.email}
        familyName={user?.family_name}
        isDriveConnected={Boolean(driveSheetUrl)}
        hasPinConfigured={hasRegisteredPin}
        onClose={closeLifetimeWelcome}
        onConnectDrive={() => {
          closeLifetimeWelcome();
          setActiveTab('storage');
        }}
        onSetupPrivacy={() => {
          closeLifetimeWelcome();
          openPinSetup();
        }}
        onTryVoice={() => {
          closeLifetimeWelcome();
          setQuickBarOpen(true);
        }}
        onOpenCouple={() => {
          closeLifetimeWelcome();
          setActiveTab('couple');
        }}
      />

      <OfflineIndicator />

      {tourOpen && (
        <Suspense fallback={null}>
          <ProductTourOverlay
            open={tourOpen}
            onClose={handleCloseTour}
            lifecycleHelpers={tourLifecycleHelpers}
          />
        </Suspense>
      )}

      <LogoutPendingQueueModal
        open={logoutWarnPendingCount > 0}
        pendingCount={logoutWarnPendingCount}
        isOnline={typeof navigator === 'undefined' ? true : navigator.onLine}
        flushing={logoutFlushing}
        onCancel={() => setLogoutWarnPendingCount(0)}
        onFlushFirst={() => void handleFlushBeforeLogout()}
        onConfirmLogout={() => {
          setLogoutWarnPendingCount(0);
          void logout();
        }}
      />

      {/* Toast Notification (TAHAP 9.2: amber/terracotta hangat untuk peringatan lembut) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className={`fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-sm rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg sm:left-auto sm:right-4 md:bottom-6 ${
              toast.tone === 'error'
                ? 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink'
                : toast.tone === 'info'
                ? 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink'
                : 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink'
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
