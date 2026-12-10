import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  callGas,
  clearSession,
  getCachedGas,
  getSessionToken,
  isGasSuccess,
  registerSessionExpiredHandler,
  setCachedGas,
  setSessionToken,
} from '../lib/gasClient';
import { getCurrentMonthKey } from '../lib/format';
import { mapSupabaseProfile } from '../lib/profileMapper';
import { completeGoogleDriveOAuth } from '../lib/driveOAuthAdapter';
import {
  clearDevBypass,
  isDevBypassToken,
} from '../lib/devBypass';
import {
  dismissQuickPinPrompt,
  hasQuickPin,
  isQuickPinPromptDismissed,
  isSessionUnlocked,
  lockSessionNow,
  markSessionUnlocked,
  isQuickPinSupported,
} from '../lib/appPinLock';
import {
  fetchMySupabaseProfile,
  getSupabaseSession,
  signOutSupabase,
  supabase,
} from '../lib/supabaseClient';
import type { AppBootstrapData, ScopeFilter, UserProfile } from '../types/contract';

export type ThemeMode = 'light' | 'dark';
export type NavTab = 'dashboard' | 'transactions' | 'drafts' | 'wallets' | 'budgets' | 'goals' | 'couple' | 'family' | 'storage' | 'settings';
export type BudgetSubTab = 'bujet' | 'masuk' | 'tabung';

interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  budgetsSubTab: BudgetSubTab;
  setBudgetsSubTab: (tab: BudgetSubTab) => void;
  reportModalOpen: boolean;
  setReportModalOpen: (open: boolean) => void;
  monthKey: string;
  setMonthKey: (mk: string) => void;
  scope: ScopeFilter;
  setScope: (s: ScopeFilter) => void;
  theme: ThemeMode;
  toggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  maskAmounts: boolean;
  toggleMaskAmounts: () => void;
  drawerOpen: boolean;
  drawerPresetGoalId: string | null;
  drawerPresetType: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'GOAL_CONTRIBUTION' | 'GOAL_WITHDRAWAL';
  openQuickEntry: (opts?: {
    txType?: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'GOAL_CONTRIBUTION' | 'GOAL_WITHDRAWAL';
    goalId?: string | null;
  }) => void;
  closeQuickEntry: () => void;
  refreshTick: number;
  triggerRefresh: () => void;
  loginSuccess: (token: string, profile: UserProfile) => void;
  logout: () => Promise<void>;
  pinLocked: boolean;
  pinSetupOpen: boolean;
  hasRegisteredPin: boolean;
  unlockWithPin: () => void;
  openPinSetup: () => void;
  completePinSetup: () => void;
  skipPinSetup: () => void;
  lockAppNow: () => void;
  refreshSupabaseProfile: () => Promise<void>;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_PREF_KEY = 'sakuruma_theme';
const MASK_PREF_KEY = 'sakuruma_mask_amounts';
const SIDEBAR_PREF_KEY = 'sakuruma_sidebar_collapsed';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [budgetsSubTab, setBudgetsSubTab] = useState<BudgetSubTab>('bujet');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pinLocked, setPinLocked] = useState(false);
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [hasRegisteredPin, setHasRegisteredPin] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerPresetGoalId, setDrawerPresetGoalId] = useState<string | null>(null);
  const [drawerPresetType, setDrawerPresetType] = useState<
    'EXPENSE' | 'INCOME' | 'TRANSFER' | 'GOAL_CONTRIBUTION' | 'GOAL_WITHDRAWAL'
  >('EXPENSE');

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_PREF_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Default Stitch expanded 240px desktop sidebar; users can still toggle via Ctrl+B or '['
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_PREF_KEY);
      if (saved === '1') return true;
      return false;
    } catch {
      return false;
    }
  });

  const [maskAmounts, setMaskAmounts] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MASK_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = theme === 'dark' ? '#191715' : '#FAF7F2';
    }
    try {
      localStorage.setItem(THEME_PREF_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts for sidebar: Ctrl/Cmd + B or '['
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '[') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar]);

  const toggleTheme = useCallback((e?: React.MouseEvent<HTMLElement>) => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };

    if (!reduced && typeof docWithVT.startViewTransition === 'function') {
      const x = e ? e.clientX : window.innerWidth - 36;
      const y = e ? e.clientY : 36;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );
      document.documentElement.style.setProperty('--theme-x', `${x}px`);
      document.documentElement.style.setProperty('--theme-y', `${y}px`);
      document.documentElement.style.setProperty('--theme-r', `${Math.ceil(maxRadius)}px`);
      docWithVT.startViewTransition(() => {
        document.documentElement.setAttribute('data-theme', nextTheme);
        document.documentElement.classList.toggle('dark', nextTheme === 'dark');
        setTheme(nextTheme);
      });
      return;
    }

    setTheme(nextTheme);
  }, [theme]);

  const toggleMaskAmounts = useCallback(() => {
    setMaskAmounts((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MASK_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = String(Date.now());
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3600);
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const openQuickEntry = useCallback(
    (opts?: {
      txType?: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'GOAL_CONTRIBUTION' | 'GOAL_WITHDRAWAL';
      goalId?: string | null;
    }) => {
      setDrawerPresetType(opts?.txType ?? 'EXPENSE');
      setDrawerPresetGoalId(opts?.goalId ?? null);
      setDrawerOpen(true);
    },
    []
  );

  const closeQuickEntry = useCallback(() => {
    setDrawerOpen(false);
    setDrawerPresetGoalId(null);
  }, []);

  const loginSuccess = useCallback(
    (token: string, profile: UserProfile) => {
      const isDevSandbox = isDevBypassToken(token);
      setSessionToken(token);
      setCachedGas('auth.me', {}, { user: profile });
      markSessionUnlocked(profile.user_id);
      const registered = hasQuickPin(profile.user_id);
      setHasRegisteredPin(registered);
      setPinLocked(false);
      setPinSetupOpen(
        isDevSandbox ? false : !registered && !isQuickPinPromptDismissed(profile.user_id)
      );
      setUser(profile);
      setActiveTab('dashboard');
      // Hanya panggil GAS bootstrap jika memakai token HMAC GAS atau developer sandbox (bukan Supabase JWT 3-segmen)
      const isSbJwt = token.split('.').length === 3;
      if (!isSbJwt) {
        callGas<AppBootstrapData>('app.bootstrap', { month_key: monthKey }).then((bootRes) => {
          if (isGasSuccess(bootRes) && bootRes.data?.user) {
            setUser(bootRes.data.user);
            setRefreshTick((t) => t + 1);
          }
        });
      }
    },
    [monthKey]
  );

  const logout = useCallback(async () => {
    const isDevSandbox = isDevBypassToken(getSessionToken());
    if (user?.user_id) {
      lockSessionNow(user.user_id);
    }
    // allSettled: jaringan putus / server error tidak boleh membuat user tersangkut di aplikasi
    if (isDevSandbox) {
      await Promise.allSettled([callGas('auth.logout')]);
      clearDevBypass();
    } else {
      await Promise.allSettled([callGas('auth.logout'), signOutSupabase()]);
    }
    clearSession();
    setUser(null);
    setPinLocked(false);
    setPinSetupOpen(false);
    setHasRegisteredPin(false);
    setActiveTab('dashboard');
    showToast('Anda telah keluar dari Sakuruma.', 'info');
  }, [showToast, user]);

  const unlockWithPin = useCallback(() => {
    if (user?.user_id) markSessionUnlocked(user.user_id);
    setPinLocked(false);
  }, [user]);

  const openPinSetup = useCallback(() => {
    setPinSetupOpen(true);
  }, []);

  const completePinSetup = useCallback(() => {
    setHasRegisteredPin(true);
    setPinSetupOpen(false);
    setPinLocked(false);
    showToast('PIN cepat 6 digit aktif. Selanjutnya cukup masuk pakai PIN.', 'success');
  }, [showToast]);

  const skipPinSetup = useCallback(() => {
    if (user?.user_id) dismissQuickPinPrompt(user.user_id);
    setPinSetupOpen(false);
  }, [user]);

  const lockAppNow = useCallback(() => {
    if (!user?.user_id) return;
    if (!hasQuickPin(user.user_id)) {
      setPinSetupOpen(true);
      return;
    }
    lockSessionNow(user.user_id);
    setPinLocked(true);
  }, [user]);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      void getSupabaseSession().then((sbSession) => {
        if (sbSession?.user) return;
        setUser(null);
        showToast('Sesi berakhir. Silakan masuk kembali.', 'error');
      });
    });

    const token = getSessionToken();
    const isSbJwt = Boolean(token && token.split('.').length === 3);
    // Jika belum ada token GAS HMAC (mis. login Supabase OAuth), biarkan hydrate Supabase yang mengatur authLoading
    if (!token || isSbJwt) {
      return;
    }

    // Lapisan 2 (SWR): Jika profil sesi GAS sudah ada di cache lokal
    const cachedMe = getCachedGas<{ user: UserProfile }>('auth.me');
    if (cachedMe?.user) {
      const uid = cachedMe.user.user_id;
      const registered = hasQuickPin(uid);
      setHasRegisteredPin(registered);
      if (registered && !isSessionUnlocked(uid)) {
        setPinLocked(true);
      }
      setUser(cachedMe.user);
      setAuthLoading(false);
    }

    callGas<AppBootstrapData>('app.bootstrap', { month_key: getCurrentMonthKey() }).then((res) => {
      if (isGasSuccess(res) && res.data?.user) {
        const uid = res.data.user.user_id;
        const registered = hasQuickPin(uid);
        setHasRegisteredPin(registered);
        if (registered && !isSessionUnlocked(uid)) {
          setPinLocked(true);
        }
        setUser(res.data.user);
        setAuthLoading(false);
        setRefreshTick((t) => t + 1);
        return;
      }
      if (res.code === 'FORBIDDEN' && res.meta?.sessionExpired) {
        void getSupabaseSession().then((sbSession) => {
          if (sbSession?.user) return;
          clearSession();
          setUser(null);
          setAuthLoading(false);
        });
        return;
      }
      setAuthLoading(false);
    });
  }, [showToast]);

  const refreshSupabaseProfile = useCallback(async (isFreshSignIn = false) => {
   try {
    const sbSession = await getSupabaseSession();
    if (!sbSession?.user) {
      const token = getSessionToken();
      if (!token || token.split('.').length === 3) {
        setAuthLoading(false);
      }
      return;
    }
    setSessionToken(sbSession.access_token);
    if (isFreshSignIn) {
      markSessionUnlocked(sbSession.user.id);
    }

    const sbUser = sbSession.user;
    const profile = await fetchMySupabaseProfile(sbUser.id);

    // Opsi B: PIN Cepat disimpan lokal-saja (PBKDF2-SHA256) di perangkat; tidak membaca hash dari server.
    if (isQuickPinSupported() && hasQuickPin(sbUser.id)) {
      setHasRegisteredPin(true);
      if (!isSessionUnlocked(sbUser.id)) {
        setPinLocked(true);
      }
    } else {
      setHasRegisteredPin(false);
    }

    const mappedProfile = mapSupabaseProfile(sbUser, profile);
    setCachedGas('auth.me', {}, { user: mappedProfile });
    setUser(mappedProfile);
    setAuthLoading(false);
   } catch {
    // Jaringan/Supabase error: jangan biarkan layar "Memuat sesi..." menggantung selamanya
    setAuthLoading(false);
   }
  }, []);

  // Sinkronisasi sesi Supabase Auth (termasuk callback Google OAuth), peran keluarga, & hash PIN
  useEffect(() => {
    let mounted = true;
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const isDriveOAuthCallback = Boolean(
      params && params.get('drive_oauth') === 'callback' && params.get('code')
    );
    const isOAuthCallback =
      !isDriveOAuthCallback &&
      typeof window !== 'undefined' &&
      (window.location.search.includes('code=') ||
        window.location.hash.includes('access_token='));

    void refreshSupabaseProfile(isOAuthCallback).then(async () => {
      if (!mounted) return;
      if (isDriveOAuthCallback && params) {
        const code = params.get('code') || '';
        const stateRaw = params.get('state') || '';
        let migrateFromTrial = true;
        try {
          const decoded = JSON.parse(atob(stateRaw)) as { mig?: string };
          migrateFromTrial = decoded.mig !== '0';
        } catch {
          migrateFromTrial = true;
        }
        if (window.history.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        setActiveTab('storage');
        showToast('Menyiapkan folder & Google Sheets di Google Drive Anda...', 'info');
        const res = await completeGoogleDriveOAuth(code, migrateFromTrial);
        if (res.ok) {
          showToast(
            res.migratedTransactions && res.migratedTransactions > 0
              ? `Google Drive terhubung! ${res.migratedTransactions} transaksi uji coba berhasil dipindahkan.`
              : 'Google Drive berhasil terhubung! Database pribadi siap digunakan.',
            'success'
          );
          await refreshSupabaseProfile(false);
          setRefreshTick((t) => t + 1);
        } else {
          showToast(res.error || 'Gagal menyelesaikan koneksi Google Drive.', 'error');
        }
        return;
      }
      if (isOAuthCallback && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      // INITIAL_SESSION sudah ditangani pemanggilan eksplisit di atas (hindari fetch ganda)
      if (event === 'INITIAL_SESSION') return;
      if (session?.user) {
        // Jangan panggil API Supabase lain langsung di dalam callback (risiko deadlock) -> tunda.
        // isFreshSignIn=false: SIGNED_IN juga bisa terpancar ulang saat tab kembali aktif, dan
        // itu TIDAK boleh membuka kunci PIN. Login baru sudah ditandai oleh LoginPage/OAuth callback.
        window.setTimeout(() => {
          if (mounted) void refreshSupabaseProfile(false);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        // Bersihkan token & cache keuangan agar tidak bocor ke akun lain di perangkat yang sama
        clearSession();
        setUser(null);
        setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
  }, [refreshSupabaseProfile]);

  // Kunci otomatis jika PWA ditinggal di latar belakang > 5 menit (ketika PIN cepat aktif)
  useEffect(() => {
    if (!user?.user_id || !hasRegisteredPin) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt > 0) {
        const elapsed = Date.now() - hiddenAt;
        hiddenAt = 0;
        if (elapsed >= 5 * 60 * 1000) {
          lockSessionNow(user.user_id);
          setPinLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [user, hasRegisteredPin]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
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
        toggleTheme,
        sidebarCollapsed,
        toggleSidebar,
        maskAmounts,
        toggleMaskAmounts,
        drawerOpen,
        drawerPresetGoalId,
        drawerPresetType,
        openQuickEntry,
        closeQuickEntry,
        refreshTick,
        triggerRefresh,
        loginSuccess,
        logout,
        pinLocked,
        pinSetupOpen,
        hasRegisteredPin,
        unlockWithPin,
        openPinSetup,
        completePinSetup,
        skipPinSetup,
        lockAppNow,
        refreshSupabaseProfile,
        toast,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp harus dipanggil di dalam AppProvider.');
  return ctx;
}
