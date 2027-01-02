import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  callGas,
  clearSession,
  hydrateOfflineCachesFromIdb,
  purgeAllLocalUserData,
  getCachedGas,
  getSessionToken,
  isGasSuccess,
  registerSessionExpiredHandler,
  setCachedGas,
  setSessionToken,
} from '../lib/gasClient';
import { getCurrentMonthKey } from '../lib/format';
import { mapSupabaseProfile } from '../lib/profileMapper';
import { completeGoogleDriveOAuth, parseDriveOAuthStateFlag } from '../lib/driveOAuthAdapter';
import {
  dismissQuickPinPrompt,
  hasQuickPin,
  isChildRestrictedTab,
  isQuickPinPromptDismissed,
  isSessionUnlocked,
  lockSessionNow,
  markSessionUnlocked,
  isQuickPinSupported,
  shouldAutoRelockOnReturn,
} from '../lib/appPinLock';
import {
  clearGameModeLock,
  isGameModeLocked,
  persistGameModeLock,
} from '../lib/gameModeLock';
import type { SnlDeckMode } from '../lib/snakesLadders';
import {
  fetchMySupabaseProfile,
  getSupabaseSession,
  signOutSupabase,
  supabase,
} from '../lib/supabaseClient';
import type { AppBootstrapData, ScopeFilter, UserProfile } from '../types/contract';
import {
  advanceLevelIfEligible,
  createInitialJourneyState,
  evaluateCompletedQuests,
  isTabUnlockedForJourney,
  loadUserJourney,
  readCachedUserJourney,
  saveUserJourney,
  type ExperienceLevel,
  type LifePhase,
  type LiveProgressSignals,
  type UserJourneyState,
} from '../lib/journeyStore';
import { applyPendingReferralAttribution } from '../lib/lifetimeAndSyiar';

export type ThemeMode = 'light' | 'dark';
export type NavTab = 'dashboard' | 'transactions' | 'drafts' | 'wallets' | 'budgets' | 'goals' | 'calendar' | 'maintenance' | 'couple' | 'family' | 'storage' | 'settings';
export type BudgetSubTab = 'bujet' | 'rencana' | 'masuk' | 'tabung';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface AppContextValue {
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
  splashTriggerId: number;
  openPinSetup: () => void;
  completePinSetup: () => void;
  skipPinSetup: () => void;
  lockAppNow: () => void;
  gameModeLocked: boolean;
  lockGameMode: (deckMode?: SnlDeckMode) => void;
  unlockGameMode: () => void;
  refreshSupabaseProfile: () => Promise<void>;
  journey: UserJourneyState | null;
  journeyLoading: boolean;
  completeJourneyOnboarding: (phase: LifePhase, level: ExperienceLevel) => Promise<void>;
  updateLifePhase: (phase: LifePhase) => Promise<void>;
  syncJourneySignals: (signals: Omit<LiveProgressSignals, 'visitedTabs'>) => void;
  claimJourneyLevelUp: () => Promise<void>;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

const THEME_PREF_KEY = 'sakuruma_theme';
const MASK_PREF_KEY = 'sakuruma_mask_amounts';
const SIDEBAR_PREF_KEY = 'sakuruma_sidebar_collapsed';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTabState] = useState<NavTab>('dashboard');
  const [journey, setJourney] = useState<UserJourneyState | null>(null);
  const [journeyLoading, setJourneyLoading] = useState<boolean>(false);
  const visitedTabsRef = useRef<Set<NavTab>>(new Set(['dashboard']));
  const lastSignalsRef = useRef<Omit<LiveProgressSignals, 'visitedTabs'> | null>(null);
  const [budgetsSubTab, setBudgetsSubTab] = useState<BudgetSubTab>('bujet');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pinLocked, setPinLocked] = useState(false);
  const [splashTriggerId, setSplashTriggerId] = useState(0);
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [hasRegisteredPin, setHasRegisteredPin] = useState(false);
  const [gameModeLocked, setGameModeLocked] = useState(false);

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

  useEffect(() => {
    if (!user?.family_id) return;
    void applyPendingReferralAttribution();
  }, [user?.family_id]);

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
      markSessionUnlocked(profile.user_id);
      const registered = hasQuickPin(profile.user_id);
      setHasRegisteredPin(registered);
      setPinLocked(false);
      const isDevSandbox = token.startsWith('sim_tok_');
      const persistedGameLock = isGameModeLocked(profile.user_id);
      setPinSetupOpen(!isDevSandbox && !registered && !isQuickPinPromptDismissed(profile.user_id));
      setGameModeLocked(persistedGameLock);
      setUser(profile);
      setSplashTriggerId((n) => n + 1);
      setActiveTabState(persistedGameLock ? 'family' : 'dashboard');
      // Hanya panggil GAS bootstrap jika memakai token HMAC GAS (bukan Supabase JWT 3-segmen)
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

  useEffect(() => {
    void hydrateOfflineCachesFromIdb();
  }, []);

  const logout = useCallback(async () => {
    if (user?.user_id) {
      lockSessionNow(user.user_id);
    }
    // allSettled: jaringan putus / server error tidak boleh membuat user tersangkut di aplikasi
    await Promise.allSettled([callGas('auth.logout'), signOutSupabase()]);
    await purgeAllLocalUserData(user?.user_id);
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
    setSplashTriggerId((n) => n + 1);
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

  const lockGameMode = useCallback(
    (deckMode: SnlDeckMode = 'PASUTRI') => {
      const uid = user?.user_id || user?.email || 'local_family';
      persistGameModeLock(uid, deckMode);
      setGameModeLocked(true);
      setActiveTabState('family');
    },
    [user?.email, user?.user_id]
  );

  const unlockGameMode = useCallback(() => {
    const uid = user?.user_id || user?.email || 'local_family';
    clearGameModeLock(uid);
    setGameModeLocked(false);
  }, [user?.email, user?.user_id]);

  // Pulihkan kunci mode permainan secara persisten setelah reload
  useEffect(() => {
    if (!user?.user_id) {
      setGameModeLocked(false);
      return;
    }
    const uid = user.user_id || user.email || 'local_family';
    const locked = isGameModeLocked(uid);
    setGameModeLocked(locked);
    if (locked) {
      setActiveTabState('family');
    }
  }, [user?.email, user?.user_id]);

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

  const lastHydratedTokenRef = useRef<string | null>(null);

  const hydrateSupabaseSession = useCallback(
    async (
      sbSession: Session | null,
      options?: { isFreshSignIn?: boolean; deferUnauthLoading?: boolean }
    ): Promise<boolean> => {
      try {
        if (!sbSession?.user) {
          if (!options?.deferUnauthLoading) {
            const token = getSessionToken();
            if (!token || token.split('.').length === 3) {
              setAuthLoading(false);
            }
          }
          return false;
        }

        lastHydratedTokenRef.current = sbSession.access_token;
        setSessionToken(sbSession.access_token);
        if (options?.isFreshSignIn) {
          markSessionUnlocked(sbSession.user.id);
          setPinLocked(false);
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
        return true;
      } catch {
        // Jaringan/Supabase error: jangan biarkan layar "Memuat sesi..." menggantung selamanya
        setAuthLoading(false);
        return false;
      }
    },
    []
  );

  const refreshSupabaseProfile = useCallback(
    async (isFreshSignIn = false) => {
      const sbSession = await getSupabaseSession();
      await hydrateSupabaseSession(sbSession, { isFreshSignIn });
    },
    [hydrateSupabaseSession]
  );

  // Sinkronisasi sesi Supabase Auth (termasuk callback Google OAuth), peran keluarga, & hash PIN
  useEffect(() => {
    let mounted = true;
    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const hashParams =
      typeof window !== 'undefined' && window.location.hash.startsWith('#')
        ? new URLSearchParams(window.location.hash.slice(1))
        : null;

    // Deteksi error OAuth yang dikembalikan Google / Supabase di URL agar tidak diam-diam mental ke Login
    const oauthErr =
      searchParams?.get('error_description') ||
      searchParams?.get('error') ||
      hashParams?.get('error_description') ||
      hashParams?.get('error');

    const isDriveOAuthCallback = Boolean(
      searchParams && searchParams.get('drive_oauth') === 'callback' && searchParams.get('code')
    );
    const isOAuthCallback =
      !isDriveOAuthCallback &&
      typeof window !== 'undefined' &&
      (Boolean(searchParams?.get('code')) ||
        Boolean(hashParams?.get('access_token')));

    const cleanOAuthUrl = () => {
      if (typeof window !== 'undefined' && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    };

    if (oauthErr && !isDriveOAuthCallback) {
      cleanOAuthUrl();
      setAuthLoading(false);
      showToast(`Login Google dibatalkan atau gagal: ${oauthErr}`, 'error');
    }

    let oauthFallbackTimer: number | null = null;
    if (isOAuthCallback) {
      // Tahan loading selama pertukaran PKCE/token berlangsung (maks 6 detik) agar tidak mental ke LoginPage
      oauthFallbackTimer = window.setTimeout(() => {
        if (!mounted) return;
        cleanOAuthUrl();
        setAuthLoading(false);
      }, 6000);
    }

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (session?.user) {
        if (oauthFallbackTimer !== null) {
          window.clearTimeout(oauthFallbackTimer);
          oauthFallbackTimer = null;
        }
        if (isOAuthCallback) {
          cleanOAuthUrl();
        }
        // Jangan panggil API Supabase lain langsung di dalam callback (risiko deadlock) -> tunda.
        // Tandai fresh sign-in saat callback OAuth berhasil agar kunci PIN tidak langsung mengunci sesi baru.
        const fresh = isOAuthCallback && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION');
        if (event === 'INITIAL_SESSION' && lastHydratedTokenRef.current === session.access_token) {
          return;
        }
        window.setTimeout(() => {
          if (mounted) {
            void hydrateSupabaseSession(session, { isFreshSignIn: fresh });
          }
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        lastHydratedTokenRef.current = null;
        // Bersihkan token & cache keuangan agar tidak bocor ke akun lain di perangkat yang sama
        clearSession();
        setUser(null);
        setAuthLoading(false);
      }
    });

    void getSupabaseSession().then(async (sbSession) => {
      if (!mounted) return;
      const hydrated = await hydrateSupabaseSession(sbSession, {
        isFreshSignIn: isOAuthCallback,
        // Saat callback OAuth aktif dan sesi belum tiba di tick pertama, tunggu onAuthStateChange
        deferUnauthLoading: isOAuthCallback,
      });
      if (!mounted) return;

      if (hydrated && isOAuthCallback) {
        if (oauthFallbackTimer !== null) {
          window.clearTimeout(oauthFallbackTimer);
          oauthFallbackTimer = null;
        }
        cleanOAuthUrl();
      }

      if (isDriveOAuthCallback && searchParams) {
        const code = searchParams.get('code') || '';
        const stateRaw = searchParams.get('state') || '';
        const migrateFromTrial = parseDriveOAuthStateFlag(stateRaw);
        cleanOAuthUrl();
        setActiveTab('storage');
        showToast('Menyiapkan folder & Google Sheets di Google Drive Anda...', 'info');
        const res = await completeGoogleDriveOAuth(code, migrateFromTrial, stateRaw);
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
      }
    });

    return () => {
      mounted = false;
      if (oauthFallbackTimer !== null) {
        window.clearTimeout(oauthFallbackTimer);
      }
      authSub.subscription.unsubscribe();
    };
  }, [hydrateSupabaseSession, refreshSupabaseProfile, showToast]);

  // Kunci otomatis jika PWA ditinggal di latar belakang > 5 menit (ketika PIN cepat aktif)
  useEffect(() => {
    if (!user?.user_id || !hasRegisteredPin) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt > 0) {
        const returnNow = Date.now();
        const startedHiddenAt = hiddenAt;
        hiddenAt = 0;
        if (shouldAutoRelockOnReturn(startedHiddenAt, returnNow)) {
          lockSessionNow(user.user_id);
          setPinLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [user, hasRegisteredPin]);

  // Muat perjalanan fase hidup & level terakhir dari Supabase saat user login
  useEffect(() => {
    if (!user?.user_id) {
      setJourney(null);
      setJourneyLoading(false);
      return;
    }
    let active = true;
    const cached = readCachedUserJourney(user.user_id);
    if (cached) {
      setJourney(cached);
      setJourneyLoading(false);
    } else {
      setJourneyLoading(true);
    }
    void loadUserJourney(user.user_id).then((remote) => {
      if (!active) return;
      if (remote) setJourney(remote);
      setJourneyLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user?.user_id]);

  const setActiveTab = useCallback(
    (tab: NavTab) => {
      if (gameModeLocked && tab !== 'family') {
        showToast('Mode Permainan sedang terkunci. Masukkan PIN 6 digit untuk kembali ke menu keuangan.', 'info');
        return;
      }
      if (isChildRestrictedTab(tab, user?.family_role)) {
        showToast('Menu ini khusus ruang orang tua di dalam aplikasi Sakuruma.', 'info');
        return;
      }
      const check = isTabUnlockedForJourney(tab, journey, user?.role === 'ADMIN');
      if (!check.unlocked) {
        if (check.hiddenByPhase) {
          showToast('Menu ini disembunyikan pada mode Individu. Kamu bisa beralih ke Mode Serumah kapan saja.', 'info');
        } else {
          showToast(
            `Menu ini terbuka di Level ${check.requiredLevel}. Selesaikan misi di Dasbor untuk naik level!`,
            'info'
          );
        }
        return;
      }
      visitedTabsRef.current.add(tab);
      setActiveTabState(tab);
      if (journey && user?.user_id && lastSignalsRef.current) {
        const updatedQuests = evaluateCompletedQuests(journey, {
          ...lastSignalsRef.current,
          visitedTabs: Array.from(visitedTabsRef.current),
        });
        if (updatedQuests.length !== journey.completed_quests.length) {
          const next = { ...journey, completed_quests: updatedQuests, updated_at: new Date().toISOString() };
          setJourney(next);
          void saveUserJourney(user.user_id, next);
        }
      }
    },
    [gameModeLocked, journey, user?.family_role, user?.role, user?.user_id, showToast]
  );

  const completeJourneyOnboarding = useCallback(
    async (phase: LifePhase, level: ExperienceLevel) => {
      if (!user?.user_id) return;
      const initial = createInitialJourneyState(phase, level);
      setJourney(initial);
      await saveUserJourney(user.user_id, initial);
      showToast(`Perjalanan dimulai di Level ${level}! Selamat menikmati ruang tenang Sakuruma.`, 'success');
    },
    [user?.user_id, showToast]
  );

  const updateLifePhase = useCallback(
    async (phase: LifePhase) => {
      if (!user?.user_id || !journey) return;
      const next: UserJourneyState = { ...journey, life_phase: phase, updated_at: new Date().toISOString() };
      setJourney(next);
      await saveUserJourney(user.user_id, next);
      showToast('Fase hidup berhasil diperbarui.', 'success');
    },
    [user?.user_id, journey, showToast]
  );

  const syncJourneySignals = useCallback(
    (signals: Omit<LiveProgressSignals, 'visitedTabs'>) => {
      lastSignalsRef.current = signals;
      if (!journey || !user?.user_id) return;
      const updatedQuests = evaluateCompletedQuests(journey, {
        ...signals,
        visitedTabs: Array.from(visitedTabsRef.current),
      });
      const prevSet = new Set(journey.completed_quests || []);
      const changed = updatedQuests.some((q) => !prevSet.has(q));
      if (!changed) return;
      const { nextState } = advanceLevelIfEligible(
        { ...journey, current_level: journey.current_level },
        updatedQuests
      );
      // Simpan progres misi tanpa auto-lompat level; user klik tombol "Naik Level!" untuk merayakan selebrasi
      const synced: UserJourneyState = {
        ...journey,
        completed_quests: updatedQuests,
        xp_points: nextState.xp_points,
        updated_at: new Date().toISOString(),
      };
      setJourney(synced);
      void saveUserJourney(user.user_id, synced);
    },
    [journey, user?.user_id]
  );

  const claimJourneyLevelUp = useCallback(async () => {
    if (!journey || !user?.user_id) return;
    const { nextState, leveledUp } = advanceLevelIfEligible(journey, journey.completed_quests || []);
    if (!leveledUp) {
      showToast('Selesaikan semua misi di level ini terlebih dahulu untuk naik level.', 'info');
      return;
    }
    setJourney(nextState);
    await saveUserJourney(user.user_id, nextState);
    showToast(`MasyaAllah! Selamat naik ke Level ${nextState.current_level} — fitur baru kini terbuka!`, 'success');
  }, [journey, user?.user_id, showToast]);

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
        splashTriggerId,
        openPinSetup,
        completePinSetup,
        skipPinSetup,
        lockAppNow,
        gameModeLocked,
        lockGameMode,
        unlockGameMode,
        refreshSupabaseProfile,
        journey,
        journeyLoading,
        completeJourneyOnboarding,
        updateLifePhase,
        syncJourneySignals,
        claimJourneyLevelUp,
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
