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
import type { AppBootstrapData, ScopeFilter, UserProfile } from '../types/contract';

export type ThemeMode = 'light' | 'dark';
export type NavTab = 'dashboard' | 'transactions' | 'drafts' | 'wallets' | 'budgets' | 'goals' | 'couple' | 'family' | 'settings';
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
      setSessionToken(token);
      setCachedGas('auth.me', {}, { user: profile });
      setUser(profile);
      setActiveTab('dashboard');
      // Hangatkan cache seluruh tab di latar belakang dalam 1 request bootstrap
      callGas<AppBootstrapData>('app.bootstrap', { month_key: monthKey }).then((bootRes) => {
        if (isGasSuccess(bootRes) && bootRes.data?.user) {
          setUser(bootRes.data.user);
          setRefreshTick((t) => t + 1);
        }
      });
    },
    [monthKey]
  );

  const logout = useCallback(async () => {
    await callGas('auth.logout');
    clearSession();
    setUser(null);
    setActiveTab('dashboard');
    showToast('Anda telah keluar dari Sakuruma.', 'info');
  }, [showToast]);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      setUser(null);
      showToast('Sesi berakhir. Silakan masuk kembali.', 'error');
    });

    const token = getSessionToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }

    // Lapisan 2 (SWR): Jika profil sesi sudah ada di cache lokal, buka aplikasi seketika (< 50ms)
    const cachedMe = getCachedGas<{ user: UserProfile }>('auth.me');
    if (cachedMe?.user) {
      setUser(cachedMe.user);
      setAuthLoading(false);
    }

    // Sinkronisasi latar belakang 1-call app.bootstrap (dengan fallback aman ke auth.me jika backend lama)
    callGas<AppBootstrapData>('app.bootstrap', { month_key: getCurrentMonthKey() }).then((res) => {
      if (isGasSuccess(res) && res.data?.user) {
        setUser(res.data.user);
        setAuthLoading(false);
        setRefreshTick((t) => t + 1);
        return;
      }
      if (res.code === 'FORBIDDEN' && res.meta?.sessionExpired) {
        clearSession();
        setUser(null);
        setAuthLoading(false);
        return;
      }
      if (res.code === 'ERR_UNKNOWN_ACTION') {
        callGas<{ user: UserProfile }>('auth.me').then((meRes) => {
          if (isGasSuccess(meRes) && meRes.data?.user) {
            setUser(meRes.data.user);
          } else if (meRes.code === 'FORBIDDEN' && meRes.meta?.sessionExpired) {
            clearSession();
            setUser(null);
          }
          setAuthLoading(false);
        });
        return;
      }
      setAuthLoading(false);
    });
  }, [showToast]);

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
