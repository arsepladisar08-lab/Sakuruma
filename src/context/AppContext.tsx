import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  callGas,
  clearSession,
  getSessionToken,
  isGasSuccess,
  registerSessionExpiredHandler,
  setSessionToken,
} from '../lib/gasClient';
import { getCurrentMonthKey } from '../lib/format';
import type { ScopeFilter, UserProfile } from '../types/contract';

export type ThemeMode = 'light' | 'dark';
export type NavTab = 'dashboard' | 'transactions' | 'wallets' | 'budgets' | 'goals' | 'settings';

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
  monthKey: string;
  setMonthKey: (mk: string) => void;
  scope: ScopeFilter;
  setScope: (s: ScopeFilter) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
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

const THEME_PREF_KEY = 'sakusama_theme';
const MASK_PREF_KEY = 'sakusama_mask_amounts';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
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

  const [maskAmounts, setMaskAmounts] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MASK_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_PREF_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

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

  const loginSuccess = useCallback((token: string, profile: UserProfile) => {
    setSessionToken(token);
    setUser(profile);
    setActiveTab('dashboard');
  }, []);

  const logout = useCallback(async () => {
    await callGas('auth.logout');
    clearSession();
    setUser(null);
    setActiveTab('dashboard');
    showToast('Anda telah keluar dari Sakusama.', 'info');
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

    callGas<{ user: UserProfile }>('auth.me').then((res) => {
      if (isGasSuccess(res) && res.data?.user) {
        setUser(res.data.user);
      } else if (res.code === 'FORBIDDEN' && res.meta?.sessionExpired) {
        clearSession();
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
        monthKey,
        setMonthKey,
        scope,
        setScope,
        theme,
        toggleTheme,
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
