import type {
  AppBootstrapData,
  AppConfigData,
  BudgetConfig,
  CategoryConfig,
  CheckinRecord,
  GoalMilestoneSummary,
  RouletteRoundRecord,
  DashboardSummaryData,
  GasAction,
  GasRequestEnvelope,
  GasResponseEnvelope,
  GoalRecord,
  InboxDraftRecord,
  ReceiptUploadResult,
  TransactionRecord,
  StorageMode,
  TransactionType,
  UserProfile,
  WalletRecord,
} from '../types/contract';
import { getCurrentMonthKey, newIdempotencyKey } from './format.ts';
import type { DailyDaySnapshot, FamilyDailyStateData } from '../types/family';
import { getLocalDateKey, pickDailyPromptByDate } from '../data/familyPrompts.ts';
import { callTrialSupabase } from './trialAdapter.ts';
import { isDemoModeActive } from './demoMode';
import { handleDemoGasCall } from '../data/demoDataset';
import { callDriveOAuthProxy } from './driveOAuthAdapter.ts';
import { handleLocalObligationAction } from './obligationsAndSinkingFund.ts';
import {
  enqueueOfflineTransaction,
  flushOfflineTxQueue,
  isTransientNetworkFailure,
  clearOfflineTxQueueForUser,
  hydrateOfflineQueueFromIdb,
  readOfflineTxQueue,
  type OfflineFlushSummary,
} from './offlineTxQueue.ts';
import {
  clearAllOfflineIdbData,
  hydrateAllOfflineSnapshots,
  writeOfflineSnapshot,
} from './offlineIdbStore.ts';
import {
  canActorWriteWallet,
  computePartnerPersonalAllocation,
  filterVisibleDraftsForActor,
  filterVisibleTransactionsForActor,
  filterVisibleWalletsForActor,
  normalizeWalletVisibility,
} from './walletVisibility.ts';

const SESSION_KEY = 'sakuruma_session_token';
const REQUEST_TIMEOUT_MS = 20000;

const DEFAULT_GAS_API_URL = (
  (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_GAS_API_URL : '') || ''
).trim();
const BYO_GAS_URL_KEY = 'sakuruma_byo_gas_url_v1';
const STORAGE_MODE_KEY = 'sakuruma_storage_mode_v1';
let activeStorageMode: StorageMode = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_MODE_KEY);
    if (raw === 'BYO_SHEETS' || raw === 'BYO_OAUTH_DRIVE') return raw;
    return 'TRIAL';
  } catch {
    return 'TRIAL';
  }
})();

export function getActiveStorageMode(): StorageMode {
  return activeStorageMode;
}

export function setActiveStorageMode(mode: StorageMode): void {
  const changed = activeStorageMode !== mode;
  activeStorageMode = mode;
  try {
    localStorage.setItem(STORAGE_MODE_KEY, mode);
  } catch {
    // Ignore storage error
  }
  if (changed) invalidateGasCache();
}
let dynamicGasApiUrl: string | null = (() => {
  try {
    return localStorage.getItem(BYO_GAS_URL_KEY) || null;
  } catch {
    return null;
  }
})();

export function getActiveGasApiUrl(): string {
  return (dynamicGasApiUrl || DEFAULT_GAS_API_URL).trim();
}

export function setActiveGasApiUrl(url: string | null): void {
  const clean = (url || '').trim();
  const next = clean.length > 0 ? clean : null;
  const changed = dynamicGasApiUrl !== next;
  dynamicGasApiUrl = next;
  try {
    if (dynamicGasApiUrl) {
      localStorage.setItem(BYO_GAS_URL_KEY, dynamicGasApiUrl);
    } else {
      localStorage.removeItem(BYO_GAS_URL_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  if (changed) invalidateGasCache();
}

export const IS_SIMULATION_MODE =
  !(typeof import.meta.env !== 'undefined' && Boolean(import.meta.env.PROD)) &&
  DEFAULT_GAS_API_URL.length === 0;
export const GOOGLE_CLIENT_ID = (
  (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_GOOGLE_CLIENT_ID : '') || ''
).trim();

let memoryToken: string | null = null;
let onSessionExpiredHandler: (() => void) | null = null;

export function registerSessionExpiredHandler(fn: () => void): void {
  onSessionExpiredHandler = fn;
}

export function getSessionToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    const stored = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (stored) {
      memoryToken = stored;
      return stored;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function setSessionToken(token: string | null): void {
  memoryToken = token;
  try {
    if (token) {
      localStorage.setItem(SESSION_KEY, token);
      sessionStorage.setItem(SESSION_KEY, token);
    } else {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

export function clearSession(): void {
  setSessionToken(null);
  invalidateGasCache();
}
/* ============================================================================
 * CLIENT SWR CACHE (localStorage + memory) & IN-FLIGHT DEDUPLICATION
 * Paket 2-Lapis: Render instan < 50ms saat buka aplikasi / pindah tab,
 * sinkronisasi latar belakang otomatis & auto-invalidation saat mutasi.
 * ============================================================================ */

const SWR_CACHE_PREFIX = 'sakuruma_swr_v1:';
const SWR_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 jam
export const FRESH_READ_TTL_MS = 45 * 1000; // 45 detik: cegah spam Read Google Sheets saat pindah tab
const QUOTA_COOLDOWN_MS = 15 * 1000; // 15 detik jeda aman saat Google Sheets mengembalikan 429
let quotaCooldownUntil = 0;

const READ_CACHE_ACTIONS = new Set<GasAction>([
  'auth.me',
  'app.bootstrap',
  'dashboard.summary',
  'wallet.list',
  'goal.list',
  'config.get',
  'tx.list',
  'user.list',
  'checkin.list',
  'roulette.list',
  'milestone.list',
  'family.daily_state',
  'family.favorites_get',
  'draft.list',
  'obligation.list',
  'couple.memory_read',
]);

const MUTATION_ACTIONS = new Set<GasAction>([
  'wallet.create',
  'wallet.update_meta',
  'wallet.archive',
  'tx.create',
  'tx.archive',
  'goal.create',
  'goal.update_meta',
  'goal.archive',
  'config.upsert_category',
  'config.upsert_budget',
  'user.create',
  'user.disable',
  'checkin.create',
  'checkin.ack',
  'roulette.spin',
  'family.daily_answer',
  'family.favorite_toggle',
  'draft.create',
  'draft.approve',
  'draft.ignore',
  'obligation.upsert',
  'obligation.toggle_paid',
  'obligation.delete',
  'couple.memory_write',
]);

interface CacheEntry<T = unknown> {
  ts: number;
  data: T;
}

const memoryReadCache = new Map<string, CacheEntry>();
const inFlightReadMap = new Map<string, Promise<GasResponseEnvelope<unknown>>>();

function buildCacheKey(action: GasAction, payload?: Record<string, unknown>): string {
  const keys = payload ? Object.keys(payload).sort() : [];
  if (keys.length === 0) return action;
  const normalized: Record<string, unknown> = {};
  for (const k of keys) {
    if (payload && payload[k] !== undefined) normalized[k] = payload[k];
  }
  return `${action}:${JSON.stringify(normalized)}`;
}

export function getFreshCachedGas<TData = unknown>(
  action: GasAction,
  payload?: Record<string, unknown>,
  maxAgeMs: number = FRESH_READ_TTL_MS
): TData | null {
  const key = buildCacheKey(action, payload);
  const now = Date.now();
  const mem = memoryReadCache.get(key);
  if (mem && now - mem.ts < maxAgeMs) {
    return mem.data as TData;
  }
  try {
    const raw = localStorage.getItem(SWR_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<TData>;
    if (!parsed || typeof parsed.ts !== 'number' || now - parsed.ts >= maxAgeMs) {
      return null;
    }
    memoryReadCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function isSheetsQuotaResponse(res: GasResponseEnvelope<unknown>): boolean {
  if (res.status === 'success') return false;
  if (res.code === 'ERR_SHEETS_QUOTA') return true;
  const msg = String(res.message || '');
  return /quota exceeded|read requests per minute|resource_exhausted|sheets\.googleapis\.com/i.test(msg);
}

export function getCachedGas<TData = unknown>(
  action: GasAction,
  payload?: Record<string, unknown>
): TData | null {
  const key = buildCacheKey(action, payload);
  const now = Date.now();
  const mem = memoryReadCache.get(key);
  if (mem && now - mem.ts < SWR_CACHE_MAX_AGE_MS) {
    return mem.data as TData;
  }
  try {
    const raw = localStorage.getItem(SWR_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<TData>;
    if (!parsed || typeof parsed.ts !== 'number' || now - parsed.ts >= SWR_CACHE_MAX_AGE_MS) {
      localStorage.removeItem(SWR_CACHE_PREFIX + key);
      return null;
    }
    memoryReadCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function setCachedGas<TData = unknown>(
  action: GasAction,
  payload: Record<string, unknown> | undefined,
  data: TData
): void {
  const key = buildCacheKey(action, payload);
  const entry: CacheEntry<TData> = { ts: Date.now(), data };
  memoryReadCache.set(key, entry);
  try {
    localStorage.setItem(SWR_CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Abaikan jika kuota localStorage penuh / private browsing
  }
  void writeOfflineSnapshot(key, data);
}

export async function hydrateOfflineCachesFromIdb(): Promise<void> {
  try {
    const snapshots = await hydrateAllOfflineSnapshots();
    const now = Date.now();
    for (const snap of snapshots) {
      if (!snap || typeof snap.key !== 'string' || typeof snap.ts !== 'number') continue;
      if (now - snap.ts >= SWR_CACHE_MAX_AGE_MS * 7) continue;
      if (!memoryReadCache.has(snap.key)) {
        memoryReadCache.set(snap.key, { ts: snap.ts, data: snap.data });
      }
    }
    await hydrateOfflineQueueFromIdb();
  } catch {
    // Abaikan kegagalan hidrasi IndexedDB
  }
}

export async function purgeAllLocalUserData(userId?: string | null): Promise<void> {
  clearSession();
  clearOfflineTxQueueForUser(userId);
  try {
    const removablePrefixes = [
      SWR_CACHE_PREFIX,
      'sakuruma_journey_',
      'sakuruma_maintenance_',
      'sakuruma_obligations_',
      'sakuruma_couple_memory_',
      'sakuruma_voice_taste_',
    ];
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && removablePrefixes.some((p) => k.startsWith(p))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Abaikan jika storage terbatas
  }
  await clearAllOfflineIdbData();
}

export function invalidateGasCache(): void {
  memoryReadCache.clear();
  inFlightReadMap.clear();
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SWR_CACHE_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // Ignore storage errors
  }
}

export function primeCacheFromBootstrap(data: AppBootstrapData): void {
  setCachedGas('auth.me', {}, { user: data.user });
  setCachedGas('dashboard.summary', { month_key: data.month_key }, data.dashboard);
  setCachedGas('wallet.list', {}, { wallets: data.wallets });
  setCachedGas('goal.list', {}, { goals: data.goals });
  setCachedGas('config.get', {}, data.config);
  setCachedGas(
    'tx.list',
    { month_key: data.month_key, include_archived: false },
    { transactions: data.transactions }
  );
}

export function primeCacheFromDashboardSummary(
  payload: Record<string, unknown> | undefined,
  summary: DashboardSummaryData
): void {
  const scope = String(payload?.scope || 'ALL').toUpperCase();
  // Hanya prime wallet.list & goal.list jika scope = ALL (bukan subset PERSONAL/SHARED)
  if (scope === 'ALL') {
    if (Array.isArray(summary.wallets)) {
      setCachedGas('wallet.list', {}, { wallets: summary.wallets });
    }
    if (Array.isArray(summary.goals)) {
      setCachedGas('goal.list', {}, { goals: summary.goals });
    }
  }
}


export function isGasSuccess<T>(
  res: GasResponseEnvelope<T>
): res is GasResponseEnvelope<T> & { status: 'success'; data: T } {
  return (
    res.status === 'success' &&
    (res.code === 'OK' || res.code === 'IDEMPOTENT_REPLAY' || res.code === 'QUEUED_OFFLINE')
  );
}

function getActiveOfflineQueueUserId(): string | null {
  const cachedMe = getCachedGas<{ user?: { user_id?: string } }>('auth.me');
  const uid = cachedMe?.user?.user_id;
  return typeof uid === 'string' && uid.trim().length > 0 ? uid.trim() : null;
}

function buildQueuedOfflineResponse<TData>(
  payloadObj: Record<string, unknown>,
  idempotencyKey?: string | null
): GasResponseEnvelope<TData> {
  const item = enqueueOfflineTransaction({
    idempotencyKey,
    userId: getActiveOfflineQueueUserId(),
    payload: payloadObj,
  });
  return {
    status: 'success',
    code: 'QUEUED_OFFLINE',
    message:
      'Sinyal sedang terputus — transaksi disimpan di antrean offline dan otomatis terkirim saat koneksi kembali.',
    data: {
      queued_offline: true,
      idempotency_key: item.idempotencyKey,
    } as unknown as TData,
  };
}

let flushInFlightPromise: Promise<OfflineFlushSummary> | null = null;

export async function flushPendingOfflineTransactions(
  explicitUserId?: string | null
): Promise<OfflineFlushSummary> {
  const activeUserId =
    explicitUserId && explicitUserId.trim().length > 0
      ? explicitUserId.trim()
      : getActiveOfflineQueueUserId();
  if (!activeUserId) {
    return { sent: 0, replayed: 0, stillPending: 0, failedPermanent: 0 };
  }
  if (flushInFlightPromise) return flushInFlightPromise;
  flushInFlightPromise = flushOfflineTxQueue(
    async (payload, idempotencyKey) => {
      return callGas('tx.create', payload, {
        idempotencyKey,
        skipOfflineQueue: true,
      });
    },
    { userId: activeUserId }
  )
    .then((result) => {
      if (result.sent + result.replayed > 0) invalidateGasCache();
      return result;
    })
    .finally(() => {
      flushInFlightPromise = null;
    });
  return flushInFlightPromise;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => {
    const activeUserId = getActiveOfflineQueueUserId();
    if (!activeUserId) return;
    if (readOfflineTxQueue().some((item) => item.userId === activeUserId && item.status === 'PENDING')) {
      void flushPendingOfflineTransactions(activeUserId);
    }
  });
}

export async function callGas<TData = unknown, TPayload = Record<string, unknown>>(
  action: GasAction,
  payload: TPayload = {} as TPayload,
  options?: {
    idempotencyKey?: string | null;
    pin?: string | null;
    forceRefresh?: boolean;
    skipOfflineQueue?: boolean;
  }
): Promise<GasResponseEnvelope<TData>> {
  if (isDemoModeActive()) {
    return handleDemoGasCall<TData>(action, (payload || {}) as Record<string, unknown>);
  }
  const token = getSessionToken();
  const payloadObj = (payload || {}) as Record<string, unknown>;
  const isRead = READ_CACHE_ACTIONS.has(action);
  const dedupKey = isRead ? buildCacheKey(action, payloadObj) : null;
  const isSimToken = Boolean(token && token.startsWith('sim_tok_'));
  const isLiveRemote =
    !isSimToken &&
    (Boolean(token && token.split('.').length === 3) || getActiveGasApiUrl().length > 0);

  // Fresh-TTL short-circuit (45 detik) & quota cooldown guard untuk jalur live (Drive / Sheets / Trial)
  if (isRead && isLiveRemote && !options?.forceRefresh) {
    const freshData = getFreshCachedGas<TData>(action, payloadObj, FRESH_READ_TTL_MS);
    if (freshData !== null) {
      return {
        status: 'success',
        code: 'OK',
        message: 'OK',
        data: freshData,
      };
    }
    if (Date.now() < quotaCooldownUntil) {
      const staleData = getCachedGas<TData>(action, payloadObj);
      if (staleData !== null) {
        return {
          status: 'success',
          code: 'OK',
          message: 'Menampilkan data tersimpan sementara (kuota Google Sheets sedang jeda).',
          data: staleData,
        };
      }
    }
  }

  if (dedupKey) {
    const existing = inFlightReadMap.get(dedupKey);
    if (existing) {
      return existing as Promise<GasResponseEnvelope<TData>>;
    }
  }

  const execute = async (): Promise<GasResponseEnvelope<TData>> => {
    const activeGasUrl = getActiveGasApiUrl();
    const isSupabaseJwt = Boolean(token && token.split('.').length === 3);

    // Jalur Dev Sandbox (terisolasi 100% di memori lokal, nol akses Supabase/Drive produksi)
    if (token && token.startsWith('sim_tok_')) {
      const simRes = await runLocalSimulation<TData>(action, payloadObj, token, options);
      if (isGasSuccess(simRes)) {
        if (isRead) {
          setCachedGas(action, payloadObj, simRes.data);
          if (action === 'app.bootstrap') {
            primeCacheFromBootstrap(simRes.data as unknown as AppBootstrapData);
          }
        } else if (MUTATION_ACTIONS.has(action)) {
          invalidateGasCache();
        }
      }
      return simRes;
    }

    // Mode offline-first untuk tx.create: jika browser offline, langsung simpan ke antrean dengan idempotencyKey yang sama
    if (
      action === 'tx.create' &&
      !options?.skipOfflineQueue &&
      isLiveRemote &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      return buildQueuedOfflineResponse<TData>(payloadObj, options?.idempotencyKey);
    }

    // Jalur 0: Mode 1-Klik Google Drive (BYO_OAUTH_DRIVE) -> lewat Supabase Edge Function google-drive-proxy
    if (isSupabaseJwt && activeStorageMode === 'BYO_OAUTH_DRIVE') {
      const driveRes = await callDriveOAuthProxy<TData>(action, payloadObj, options);
      if (isGasSuccess(driveRes)) {
        if (isRead) {
          setCachedGas(action, payloadObj, driveRes.data);
          if (action === 'app.bootstrap') {
            primeCacheFromBootstrap(driveRes.data as unknown as AppBootstrapData);
          } else if (action === 'dashboard.summary') {
            primeCacheFromDashboardSummary(payloadObj, driveRes.data as unknown as DashboardSummaryData);
          }
        } else if (MUTATION_ACTIONS.has(action)) {
          invalidateGasCache();
        }
      } else if (
        action === 'tx.create' &&
        !options?.skipOfflineQueue &&
        isTransientNetworkFailure(driveRes)
      ) {
        return buildQueuedOfflineResponse<TData>(payloadObj, options?.idempotencyKey);
      } else if (isRead && isSheetsQuotaResponse(driveRes)) {
        quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
        const staleData = getCachedGas<TData>(action, payloadObj);
        if (staleData !== null) {
          return {
            status: 'success',
            code: 'OK',
            message: 'Menampilkan data tersimpan sementara (kuota Google Sheets sedang jeda).',
            data: staleData,
          };
        }
      }
      return driveRes;
    }

    // Jalur 1: Mode TRIAL dengan sesi Supabase nyata -> 100% langsung ke tabel & RPC Supabase (nol data fiktif)
    if (isSupabaseJwt && activeStorageMode === 'TRIAL') {
      const trialRes = await callTrialSupabase<TData>(action, payloadObj, options);
      if (isGasSuccess(trialRes)) {
        if (isRead) {
          setCachedGas(action, payloadObj, trialRes.data);
          if (action === 'app.bootstrap') {
            primeCacheFromBootstrap(trialRes.data as unknown as AppBootstrapData);
          }
        } else if (MUTATION_ACTIONS.has(action)) {
          invalidateGasCache();
        }
      } else if (
        action === 'tx.create' &&
        !options?.skipOfflineQueue &&
        isTransientNetworkFailure(trialRes)
      ) {
        return buildQueuedOfflineResponse<TData>(payloadObj, options?.idempotencyKey);
      }
      return trialRes;
    }

    // Jalur 2: Mode BYO_SHEETS atau GAS klasik -> wajib punya URL Apps Script
    if (activeGasUrl.length === 0) {
      if (typeof import.meta.env !== 'undefined' && import.meta.env.PROD) {
        return {
          status: 'error',
          code: 'ERR_CONFIG_MISSING',
          message:
            'URL Google Apps Script (.../exec) belum terpasang. Hubungkan Google Sheets pribadi di menu Penyimpanan atau periksa konfigurasi VITE_GAS_API_URL.',
          data: null,
        };
      }
      const simRes = await runLocalSimulation<TData>(action, payloadObj, token, options);
      if (isGasSuccess(simRes)) {
        if (isRead) {
          setCachedGas(action, payloadObj, simRes.data);
          if (action === 'app.bootstrap') {
            primeCacheFromBootstrap(simRes.data as unknown as AppBootstrapData);
          }
        } else if (MUTATION_ACTIONS.has(action)) {
          invalidateGasCache();
        }
      }
      return simRes;
    }

    const envelope: GasRequestEnvelope<TPayload> = {
      action,
      token,
      idempotencyKey: options?.idempotencyKey ?? null,
      pin: options?.pin ?? null,
      payload,
    };

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(activeGasUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify(envelope),
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsed: GasResponseEnvelope<TData>;
      try {
        parsed = JSON.parse(rawText) as GasResponseEnvelope<TData>;
      } catch {
        return {
          status: 'error',
          code: 'ERR_INVALID_RESPONSE',
          message: 'Respons server tidak valid. Coba beberapa saat lagi.',
          data: null,
        };
      }

      // Gate W-01: clearSession ONLY when FORBIDDEN + meta.sessionExpired === true
      // Abaikan auto-logout jika sesi aktif berasal dari Supabase Auth (bukan token HMAC GAS)
      const isSupabaseJwt = Boolean(token && token.split('.').length === 3);
      if (parsed.code === 'FORBIDDEN' && parsed.meta?.sessionExpired === true) {
        if (token && !isSupabaseJwt) {
          clearSession();
          onSessionExpiredHandler?.();
        }
      } else if (isGasSuccess(parsed)) {
        if (isRead) {
          setCachedGas(action, payloadObj, parsed.data);
          if (action === 'app.bootstrap') {
            primeCacheFromBootstrap(parsed.data as unknown as AppBootstrapData);
          }
        } else if (MUTATION_ACTIONS.has(action)) {
          invalidateGasCache();
        }
      } else if (
        action.startsWith('obligation.') &&
        (parsed.code === 'ERR_UNKNOWN_ACTION' || parsed.code === 'ERR_UNSUPPORTED')
      ) {
        // Fallback ramah jika Apps Script (code.gs) pengguna belum diperbarui untuk aksi obligation.*
        const localRes = handleLocalObligationAction<TData>(`sheets_${activeGasUrl}`, action, payloadObj);
        if (isGasSuccess(localRes) && isRead) setCachedGas(action, payloadObj, localRes.data);
        return localRes;
      }

      return parsed;
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (action === 'tx.create' && !options?.skipOfflineQueue) {
        return buildQueuedOfflineResponse<TData>(payloadObj, options?.idempotencyKey);
      }
      return {
        status: 'error',
        code: isAbort ? 'ERR_LOCK_TIMEOUT' : 'ERR_NETWORK', // ERR_LOCK_TIMEOUT dipertahankan demi kontrak GASLY (VERIFY.md RECOVERY_U08)
        message: isAbort
          ? 'Permintaan melebihi batas waktu 20 detik. Tekan Coba Lagi agar tetap aman tanpa duplikat.'
          : 'Koneksi ke server Google Apps Script terputus. Periksa jaringan lalu coba lagi.',
        data: null,
      };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const promise = execute();
  if (dedupKey) {
    inFlightReadMap.set(dedupKey, promise as Promise<GasResponseEnvelope<unknown>>);
    const cleanup = () => {
      inFlightReadMap.delete(dedupKey);
    };
    // then(cleanup, cleanup): tidak menciptakan promise baru yang menolak tanpa penangan
    promise.then(cleanup, cleanup);
  }
  return promise;
}

/* ============================================================================
 * LOCAL SIMULATION STORE (Active ONLY when VITE_GAS_API_URL is empty)
 * 100% Wire Parity with GASLY_CONTRACT.json snake_case & DELTA_LOCK_ONLY
 * ============================================================================ */

const SIM_MONTH = getCurrentMonthKey();
const SIM_PIN = '123456';

interface SimState {
  currentUserId: string | null;
  users: UserProfile[];
  wallets: WalletRecord[];
  transactions: TransactionRecord[];
  goals: GoalRecord[];
  categories: CategoryConfig[];
  budgets: BudgetConfig[];
  checkins: CheckinRecord[];
  rouletteRounds: RouletteRoundRecord[];
  familyDailyAnswers: Array<{ date_key: string; prompt_id: string; user_id: string; answer_text: string; updated_at: string }>;
  familyFavorites: Record<string, string[]>;
  inboxDrafts: InboxDraftRecord[];
  idempotencyCache: Map<string, TransactionRecord>;
  pinFailures: number;
}

const simState: SimState = {
  currentUserId: null,
  users: [
    {
      user_id: 'usr_admin_01',
      email: 'admin@sakuruma.local',
      display_name: 'Suami (Admin)',
      role: 'ADMIN',
      family_role: 'KEPALA_KELUARGA',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:00:00+07:00',
      last_login_at: '2026-12-06T09:15:00+07:00',
    },
    {
      user_id: 'usr_member_02',
      email: 'pasangan@sakuruma.local',
      display_name: 'Istri (Anggota)',
      role: 'MEMBER',
      family_role: 'ISTRI',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:05:00+07:00',
      last_login_at: '2026-12-06T18:40:00+07:00',
    },
    {
      user_id: 'usr_child_03',
      email: 'anak@sakuruma.local',
      display_name: 'Anak (Simulasi)',
      role: 'MEMBER',
      family_role: 'ANAK',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:10:00+07:00',
      last_login_at: '2026-12-06T19:00:00+07:00',
    },
  ],
  wallets: [
    {
      wallet_id: 'wal_bca_shared',
      name: 'Rekening Belanja Bersama',
      ownership_type: 'SHARED',
      owner_user_id: 'usr_admin_01',
      currency: 'IDR',
      initial_balance: 18000000,
      current_balance: 16450000,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:10:00+07:00',
      updated_at: '2026-12-06T10:00:00+07:00',
    },
    {
      wallet_id: 'wal_cash_shared',
      name: 'Dompet Tunai Rumah',
      ownership_type: 'SHARED',
      owner_user_id: 'usr_admin_01',
      currency: 'IDR',
      initial_balance: 2500000,
      current_balance: 1850000,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:12:00+07:00',
      updated_at: '2026-12-05T19:00:00+07:00',
    },
    {
      wallet_id: 'wal_personal_01',
      name: 'E-Wallet Pribadi',
      ownership_type: 'PERSONAL',
      owner_user_id: 'usr_admin_01',
      currency: 'IDR',
      initial_balance: 1500000,
      current_balance: 1210000,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:15:00+07:00',
      updated_at: '2026-12-06T14:20:00+07:00',
    },
    {
      wallet_id: 'wal_child_01',
      name: 'Uang Saku Anak',
      ownership_type: 'PERSONAL',
      owner_user_id: 'usr_child_03',
      currency: 'IDR',
      initial_balance: 350000,
      current_balance: 350000,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:20:00+07:00',
      updated_at: '2026-12-06T14:20:00+07:00',
    },
  ],
  categories: [
    { category_key: 'belanja_dapur', label: 'Belanja Dapur & Rumah', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
    { category_key: 'utilitas_rumah', label: 'Tagihan Listrik & Internet', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
    { category_key: 'makan_luar', label: 'Makan di Luar & Kopi', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
    { category_key: 'transportasi', label: 'Transportasi & BBM', kind: 'EXPENSE', ownership_scope: 'PERSONAL', is_active: true },
    { category_key: 'gaji_bulanan', label: 'Pemasukan Bulanan', kind: 'INCOME', ownership_scope: 'SHARED', is_active: true },
    { category_key: 'tabungan_target', label: 'Alokasi Target Tabungan', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
  ],
  budgets: [
    { category_key: 'belanja_dapur', month_key: SIM_MONTH, monthly_limit: 3500000 },
    { category_key: 'utilitas_rumah', month_key: SIM_MONTH, monthly_limit: 1800000 },
    { category_key: 'makan_luar', month_key: SIM_MONTH, monthly_limit: 1200000 },
    { category_key: 'transportasi', month_key: SIM_MONTH, monthly_limit: 1500000 },
  ],
  goals: [
    {
      goal_id: 'goal_emergency',
      title: 'Dana Darurat Keluarga',
      target_amount: 50000000,
      current_amount: 36000000,
      default_wallet_id: 'wal_bca_shared',
      status: 'ACTIVE',
      created_by: 'usr_admin_01',
      created_at: '2026-11-01T08:30:00+07:00',
      updated_at: '2026-12-05T09:00:00+07:00',
    },
    {
      goal_id: 'goal_holiday',
      title: 'Liburan Keluarga',
      target_amount: 15000000,
      current_amount: 6750000,
      default_wallet_id: 'wal_bca_shared',
      status: 'ACTIVE',
      created_by: 'usr_member_02',
      created_at: '2026-11-02T10:00:00+07:00',
      updated_at: '2026-12-04T15:00:00+07:00',
    },
  ],
  transactions: [
    {
      tx_id: 'tx_sim_01',
      idempotency_key: 'idem_sim_01',
      tx_type: 'INCOME',
      wallet_id: 'wal_bca_shared',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'gaji_bulanan',
      amount: 18500000,
      occurred_at: `${SIM_MONTH}-01T09:00:00+07:00`,
      month_key: SIM_MONTH,
      note: 'Pemasukan bulanan keluarga (contoh simulasi)',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'usr_admin_01',
      created_by_name: 'Suami (Admin)',
      created_at: `${SIM_MONTH}-01T09:00:00+07:00`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_sim_02',
      idempotency_key: 'idem_sim_02',
      tx_type: 'EXPENSE',
      wallet_id: 'wal_bca_shared',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'belanja_dapur',
      amount: 2850000,
      occurred_at: `${SIM_MONTH}-04T10:20:00+07:00`,
      month_key: SIM_MONTH,
      note: 'Belanja kebutuhan dapur bulanan',
      receipt_file_id: 'sim_drive_private_001',
      receipt_url: 'https://drive.google.com/file/d/sim_drive_private_001/view',
      created_by: 'usr_member_02',
      created_by_name: 'Istri (Anggota)',
      created_at: `${SIM_MONTH}-04T10:20:00+07:00`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_sim_03',
      idempotency_key: 'idem_sim_03',
      tx_type: 'EXPENSE',
      wallet_id: 'wal_bca_shared',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'utilitas_rumah',
      amount: 1120000,
      occurred_at: `${SIM_MONTH}-05T08:15:00+07:00`,
      month_key: SIM_MONTH,
      note: 'Token listrik & internet rumah',
      receipt_file_id: 'sim_drive_private_002',
      receipt_url: 'https://drive.google.com/file/d/sim_drive_private_002/view',
      created_by: 'usr_admin_01',
      created_by_name: 'Suami (Admin)',
      created_at: `${SIM_MONTH}-05T08:15:00+07:00`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_sim_04',
      idempotency_key: 'idem_sim_04',
      tx_type: 'EXPENSE',
      wallet_id: 'wal_personal_01',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'makan_luar',
      amount: 1320000,
      occurred_at: `${SIM_MONTH}-06T19:10:00+07:00`,
      month_key: SIM_MONTH,
      note: 'Makan malam keluarga & kopi akhir pekan',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'usr_member_02',
      created_by_name: 'Istri (Anggota)',
      created_at: `${SIM_MONTH}-06T19:10:00+07:00`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_sim_05',
      idempotency_key: 'idem_sim_05',
      tx_type: 'GOAL_CONTRIBUTION',
      wallet_id: 'wal_bca_shared',
      to_wallet_id: null,
      goal_id: 'goal_emergency',
      category_key: 'tabungan_target',
      amount: 2000000,
      occurred_at: `${SIM_MONTH}-05T09:00:00+07:00`,
      month_key: SIM_MONTH,
      note: 'Alokasi rutin Dana Darurat',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'usr_admin_01',
      created_by_name: 'Suami (Admin)',
      created_at: `${SIM_MONTH}-05T09:00:00+07:00`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
  ],
  checkins: [
    {
      checkin_id: 'chk_sim_01',
      week_key: '2026-W49',
      author_user_id: 'usr_admin_01',
      author_name: 'Suami (Admin)',
      mood_score: 4,
      highlight_note: 'Belanja dapur minggu ini pas di bawah anggaran!',
      concern_note: 'Pengeluaran jajan sore agak naik saat akhir pekan.',
      action_item: 'Bawa bekal kopi dari rumah 3x minggu depan.',
      partner_ack_by: 'usr_member_02',
      partner_ack_name: 'Istri (Anggota)',
      partner_ack_at: '2026-12-06T20:15:00+07:00',
      created_at: '2026-12-06T19:30:00+07:00',
    },
  ],
  rouletteRounds: [],
  familyDailyAnswers: [],
  familyFavorites: {},
  inboxDrafts: [
    {
      draft_id: 'drf_sim_01',
      source_type: 'GMAIL_BRIDGE',
      source_ref: 'gmail:sim_001',
      detected_wallet_id: 'wal_bca',
      detected_to_wallet_id: 'wal_gopay',
      tx_type: 'TRANSFER',
      amount: 200000,
      occurred_at: new Date(Date.now() - 3600 * 1000).toISOString(),
      merchant_or_note: 'Top Up GoPay dari BCA',
      suggested_category_key: 'spending_lainnya',
      raw_snippet: 'Transfer berhasil ke GoPay Rp 200.000 melalui m-BCA',
      status: 'PENDING',
      created_at: new Date(Date.now() - 3500 * 1000).toISOString(),
    },
    {
      draft_id: 'drf_sim_02',
      source_type: 'ANDROID_NOTIF',
      source_ref: 'notif:sim_002',
      detected_wallet_id: 'wal_gopay',
      detected_to_wallet_id: '',
      tx_type: 'INCOME',
      amount: 200000,
      occurred_at: new Date(Date.now() - 3540 * 1000).toISOString(),
      merchant_or_note: 'Top up berhasil diterima GoPay',
      suggested_category_key: 'gaji_bulanan',
      raw_snippet: 'GoPay: Top up sebesar Rp 200.000 berhasil diterima.',
      status: 'PENDING',
      created_at: new Date(Date.now() - 3500 * 1000).toISOString(),
    },
    {
      draft_id: 'drf_sim_03',
      source_type: 'ANDROID_NOTIF',
      source_ref: 'notif:sim_003',
      detected_wallet_id: 'wal_gopay',
      detected_to_wallet_id: '',
      tx_type: 'EXPENSE',
      amount: 34000,
      occurred_at: new Date(Date.now() - 1800 * 1000).toISOString(),
      merchant_or_note: 'Warung Soto Cak Har',
      suggested_category_key: 'makan_harian',
      raw_snippet: 'GoPay: Pembayaran QRIS Rp 34.000 di Warung Soto Cak Har berhasil.',
      status: 'PENDING',
      created_at: new Date(Date.now() - 1700 * 1000).toISOString(),
    },
  ],
  idempotencyCache: new Map(),
  pinFailures: 0,
};

function ok<T>(data: T, message = 'Berhasil', code = 'OK'): GasResponseEnvelope<T> {
  return {
    status: 'success',
    code,
    message,
    data,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '1.0.0' },
  };
}

function fail<T>(code: string, message: string, meta?: GasResponseEnvelope['meta']): GasResponseEnvelope<T> {
  return {
    status: 'error',
    code,
    message,
    data: null,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '1.0.0', ...meta },
  };
}

function getSimUser(token: string | null): UserProfile | null {
  if (!token) return null;
  // Jika pengguna login via Supabase Auth (JWT 3-segmen), gunakan profil aktifnya
  // agar seluruh halaman berjalan mulus di Mode Uji Coba / Hybrid tanpa error "Sesi berakhir"
  if (token.split('.').length === 3) {
    const cachedMe = getCachedGas<{ user: UserProfile }>('auth.me');
    if (cachedMe?.user) return cachedMe.user;
    return simState.users[0] || null;
  }
  const userId = token.replace('sim_tok_', '');
  return simState.users.find((u) => u.user_id === userId && u.status === 'ACTIVE') || null;
}

function verifySimPin(pin?: string | null): GasResponseEnvelope<null> | null {
  if (simState.pinFailures >= 5) {
    return fail('ERR_PIN_LOCKED', 'PIN terkunci sementara selama 15 menit karena 5 kali salah.', {
      lockoutMinutes: 15,
    });
  }
  if (!pin || pin !== SIM_PIN) {
    simState.pinFailures += 1;
    const remaining = Math.max(0, 5 - simState.pinFailures);
    return fail(
      'ERR_INVALID_PIN',
      `PIN 6 digit tidak cocok. Sisa ${remaining} percobaan (PIN simulasi lokal: 123456).`,
      { remainingAttempts: remaining }
    );
  }
  simState.pinFailures = 0;
  return null;
}

async function runLocalSimulation<TData>(
  action: GasAction,
  payload: Record<string, unknown>,
  token: string | null,
  options?: { idempotencyKey?: string | null; pin?: string | null }
): Promise<GasResponseEnvelope<TData>> {
  await new Promise((r) => window.setTimeout(r, 140));

  if (action === 'health.ping') {
    return ok({ mode: 'local_simulation', schema_version: '1.0.0' } as TData);
  }

  if (action === 'auth.login_passphrase') {
    const email = String(payload.email || '').trim().toLowerCase();
    const passphrase = String(payload.passphrase || '');
    if (passphrase.length < 12) {
      return fail('ERR_VALIDATION', 'Passphrase minimal 12 karakter.');
    }
    const user = simState.users.find((u) => u.email.toLowerCase() === email && u.status === 'ACTIVE');
    if (!user) {
      return fail('ERR_UNAUTHORIZED', 'Email tidak terdaftar pada simulasi lokal.');
    }
    const issued = `sim_tok_${user.user_id}`;
    simState.currentUserId = user.user_id;
    user.last_login_at = new Date().toISOString();
    return ok({ token: issued, user } as TData, 'Berhasil masuk (mode simulasi lokal).');
  }

  if (action === 'auth.login_google') {
    const user = simState.users[0];
    const issued = `sim_tok_${user.user_id}`;
    return ok({ token: issued, user } as TData, 'Berhasil masuk via Google Allowlist (simulasi).');
  }

  const actor = getSimUser(token);
  if (!actor) {
    return fail('FORBIDDEN', 'Sesi berakhir. Silakan masuk kembali.', { sessionExpired: true });
  }

  if (action === 'auth.me') {
    return ok({ user: actor } as TData);
  }

  if (action === 'auth.logout') {
    simState.currentUserId = null;
    return ok({ logged_out: true } as TData);
  }

  if (action === 'auth.verify_pin') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat memverifikasi PIN.');
    const pinErr = verifySimPin(options?.pin);
    if (pinErr) return pinErr as GasResponseEnvelope<TData>;
    return ok({ verified: true } as TData);
  }

  if (action === 'config.get') {
    const data: AppConfigData = {
      schema_version: '1.0.0',
      app_name: 'Sakuruma',
      currency: 'IDR',
      google_signin_enabled: GOOGLE_CLIENT_ID.length > 0,
      categories: [...simState.categories],
      budgets: [...simState.budgets],
    };
    return ok(data as TData);
  }

  const isChildActor = actor.family_role === 'ANAK';
  const simActorCtx = { userId: actor.user_id, familyRole: actor.family_role };

  if (action === 'wallet.list') {
    const activeAll = simState.wallets.filter((w) => w.status === 'ACTIVE');
    const wallets = filterVisibleWalletsForActor(activeAll, simActorCtx);
    const partnerPersonalAllocation = computePartnerPersonalAllocation(
      activeAll,
      simState.transactions,
      simActorCtx,
      String(payload.month_key || SIM_MONTH)
    );
    return ok({
      wallets,
      partner_personal_allocation: partnerPersonalAllocation,
    } as TData);
  }

  if (action === 'wallet.create') {
    const cleanName = String(payload.name || '').trim();
    if (!cleanName) return fail('ERR_VALIDATION', 'Nama dompet wajib diisi.');
    const initial = Math.max(0, Math.round(Number(payload.initial_balance || 0)));
    const vis = isChildActor
      ? 'PERSONAL'
      : normalizeWalletVisibility(payload.visibility ?? payload.ownership_type);
    const newWallet: WalletRecord = {
      wallet_id: `wal_${newIdempotencyKey().slice(0, 8)}`,
      name: cleanName,
      ownership_type: isChildActor
        ? 'PERSONAL'
        : payload.ownership_type === 'PERSONAL' || vis === 'PERSONAL'
        ? 'PERSONAL'
        : 'SHARED',
      visibility: vis,
      owner_user_id: actor.user_id,
      currency: 'IDR',
      initial_balance: initial,
      current_balance: initial,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    simState.wallets.push(newWallet);
    return ok({ wallet: newWallet } as TData, 'Dompet berhasil ditambahkan.');
  }

  if (action === 'wallet.update_meta') {
    const w = simState.wallets.find((x) => x.wallet_id === payload.wallet_id);
    if (!w) return fail('ERR_NOT_FOUND', 'Dompet tidak ditemukan.');
    if (!canActorWriteWallet(w, simActorCtx)) {
      return fail('FORBIDDEN', 'Dompet ini hanya dapat dilihat. Hanya pemilik dompet yang dapat mengubahnya.');
    }
    if (typeof payload.name === 'string' && payload.name.trim()) w.name = payload.name.trim();
    if (payload.ownership_type === 'SHARED' || payload.ownership_type === 'PERSONAL') {
      w.ownership_type = payload.ownership_type;
    }
    if (typeof payload.visibility === 'string') {
      w.visibility = isChildActor ? 'PERSONAL' : normalizeWalletVisibility(payload.visibility);
    }
    w.updated_at = new Date().toISOString();
    return ok({ wallet: w } as TData, 'Info dompet diperbarui.');
  }

  if (action === 'wallet.archive') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat mengarsipkan dompet.');
    const pinErr = verifySimPin(options?.pin);
    if (pinErr) return pinErr as GasResponseEnvelope<TData>;
    const w = simState.wallets.find((x) => x.wallet_id === payload.wallet_id);
    if (!w) return fail('ERR_NOT_FOUND', 'Dompet tidak ditemukan.');
    if (!canActorWriteWallet(w, simActorCtx)) {
      return fail('FORBIDDEN', 'Hanya pemilik dompet yang dapat mengarsipkan dompet ini.');
    }
    w.status = 'ARCHIVED';
    w.updated_at = new Date().toISOString();
    return ok({ wallet: w } as TData, 'Dompet diarsipkan.');
  }

  if (action === 'receipt.upload') {
    const fileId = `sim_drive_${newIdempotencyKey().slice(0, 10)}`;
    const res: ReceiptUploadResult = {
      receipt_file_id: fileId,
      receipt_url: `https://drive.google.com/file/d/${fileId}/view`,
      file_name: String(payload.file_name || 'struk.jpg'),
      mime_type: String(payload.mime_type || 'image/jpeg'),
    };
    return ok(res as TData, 'Struk tersimpan privat di Google Drive keluarga.');
  }

  if (action === 'tx.list') {
    const monthKey = String(payload.month_key || SIM_MONTH);
    const includeArchived = Boolean(payload.include_archived);
    const visibleTxs = filterVisibleTransactionsForActor(
      simState.transactions.filter(
        (t) =>
          t.month_key === monthKey &&
          (includeArchived || !t.is_archived) &&
          (!isChildActor || t.created_by === actor.user_id)
      ),
      simState.wallets,
      simActorCtx
    ).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    return ok({ transactions: visibleTxs } as TData);
  }

  if (action === 'tx.create') {
    const idem = options?.idempotencyKey || newIdempotencyKey();
    const existing = simState.idempotencyCache.get(idem);
    if (existing) {
      return ok({ transaction: existing } as TData, 'Transaksi sudah tersimpan sebelumnya.', 'IDEMPOTENT_REPLAY');
    }

    const txType = payload.tx_type as TransactionType;
    const amount = Math.round(Number(payload.amount || 0));
    if (amount <= 0) return fail('ERR_VALIDATION', 'Nominal transaksi harus lebih dari Rp 0.');

    const src = simState.wallets.find((w) => w.wallet_id === payload.wallet_id && w.status === 'ACTIVE');
    if (!src) return fail('ERR_NOT_FOUND', 'Dompet sumber tidak ditemukan.');
    if (!canActorWriteWallet(src, simActorCtx)) {
      return fail('FORBIDDEN', 'Dompet sumber hanya bisa dilihat oleh pasangan; transaksi tidak diizinkan.');
    }

    // DELTA_LOCK_ONLY simulation
    if (txType === 'INCOME') {
      src.current_balance += amount;
    } else if (txType === 'EXPENSE') {
      src.current_balance -= amount;
    } else if (txType === 'TRANSFER') {
      const dst = simState.wallets.find((w) => w.wallet_id === payload.to_wallet_id && w.status === 'ACTIVE');
      if (!dst || dst.wallet_id === src.wallet_id) {
        return fail('ERR_VALIDATION', 'Pilih dompet tujuan yang berbeda.');
      }
      if (!canActorWriteWallet(dst, simActorCtx)) {
        return fail('FORBIDDEN', 'Dompet tujuan tidak menerima transaksi dari akun ini.');
      }
      src.current_balance -= amount;
      dst.current_balance += amount;
      dst.updated_at = new Date().toISOString();
    } else if (txType === 'GOAL_CONTRIBUTION') {
      const goal = simState.goals.find((g) => g.goal_id === payload.goal_id && g.status !== 'ARCHIVED');
      if (!goal) return fail('ERR_NOT_FOUND', 'Target tabungan tidak ditemukan.');
      src.current_balance -= amount;
      goal.current_amount += amount;
      if (goal.current_amount >= goal.target_amount) goal.status = 'COMPLETED';
      goal.updated_at = new Date().toISOString();
    } else if (txType === 'GOAL_WITHDRAWAL') {
      const goal = simState.goals.find((g) => g.goal_id === payload.goal_id && g.status !== 'ARCHIVED');
      if (!goal) return fail('ERR_NOT_FOUND', 'Target tabungan tidak ditemukan.');
      src.current_balance += amount;
      goal.current_amount = Math.max(0, goal.current_amount - amount);
      if (goal.current_amount < goal.target_amount) goal.status = 'ACTIVE';
      goal.updated_at = new Date().toISOString();
    }
    src.updated_at = new Date().toISOString();

    const occurredAt = String(payload.occurred_at || new Date().toISOString());
    const tx: TransactionRecord = {
      tx_id: `tx_${newIdempotencyKey().slice(0, 8)}`,
      idempotency_key: idem,
      tx_type: txType,
      wallet_id: src.wallet_id,
      to_wallet_id: payload.to_wallet_id ? String(payload.to_wallet_id) : null,
      goal_id: payload.goal_id ? String(payload.goal_id) : null,
      category_key: String(payload.category_key || 'belanja_dapur'),
      amount,
      occurred_at: occurredAt,
      month_key: occurredAt.slice(0, 7),
      note: String(payload.note || '').trim(),
      receipt_file_id: payload.receipt_file_id ? String(payload.receipt_file_id) : null,
      receipt_url: payload.receipt_url ? String(payload.receipt_url) : null,
      created_by: actor.user_id,
      created_by_name: actor.display_name,
      created_at: new Date().toISOString(),
      is_archived: false,
      archived_at: null,
      archived_by: null,
    };
    simState.transactions.unshift(tx);
    simState.idempotencyCache.set(idem, tx);
    return ok({ transaction: tx } as TData, 'Transaksi tercatat aman.');
  }

  if (action === 'tx.archive') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat mengarsipkan transaksi.');
    const pinErr = verifySimPin(options?.pin);
    if (pinErr) return pinErr as GasResponseEnvelope<TData>;
    const tx = simState.transactions.find((t) => t.tx_id === payload.tx_id);
    if (!tx) return fail('ERR_NOT_FOUND', 'Transaksi tidak ditemukan.');
    if (tx.is_archived) return ok({ transaction: tx } as TData, 'Transaksi sudah diarsipkan.', 'IDEMPOTENT_REPLAY');

    // Reversal delta
    const src = simState.wallets.find((w) => w.wallet_id === tx.wallet_id);
    if (src) {
      if (tx.tx_type === 'INCOME') src.current_balance -= tx.amount;
      if (tx.tx_type === 'EXPENSE') src.current_balance += tx.amount;
      if (tx.tx_type === 'TRANSFER') {
        src.current_balance += tx.amount;
        const dst = simState.wallets.find((w) => w.wallet_id === tx.to_wallet_id);
        if (dst) dst.current_balance -= tx.amount;
      }
      if (tx.tx_type === 'GOAL_CONTRIBUTION') {
        src.current_balance += tx.amount;
        const g = simState.goals.find((x) => x.goal_id === tx.goal_id);
        if (g) {
          g.current_amount = Math.max(0, g.current_amount - tx.amount);
          if (g.status !== 'ARCHIVED') {
            g.status = g.current_amount >= g.target_amount ? 'COMPLETED' : 'ACTIVE';
          }
          g.updated_at = new Date().toISOString();
        }
      }
      if (tx.tx_type === 'GOAL_WITHDRAWAL') {
        src.current_balance -= tx.amount;
        const g = simState.goals.find((x) => x.goal_id === tx.goal_id);
        if (g) {
          g.current_amount += tx.amount;
          if (g.status !== 'ARCHIVED') {
            g.status = g.current_amount >= g.target_amount ? 'COMPLETED' : 'ACTIVE';
          }
          g.updated_at = new Date().toISOString();
        }
      }
    }
    tx.is_archived = true;
    tx.archived_at = new Date().toISOString();
    tx.archived_by = actor.user_id;
    return ok({ transaction: tx } as TData, 'Transaksi diarsipkan & saldo dikembalikan.');
  }

  if (action === 'goal.list') {
    return ok({ goals: simState.goals.filter((g) => g.status !== 'ARCHIVED') } as TData);
  }

  if (action === 'goal.create') {
    const g: GoalRecord = {
      goal_id: `goal_${newIdempotencyKey().slice(0, 8)}`,
      title: String(payload.title || '').trim(),
      target_amount: Math.max(1, Math.round(Number(payload.target_amount || 0))),
      current_amount: 0,
      default_wallet_id: payload.default_wallet_id ? String(payload.default_wallet_id) : null,
      status: 'ACTIVE',
      created_by: actor.user_id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    simState.goals.push(g);
    return ok({ goal: g } as TData, 'Target tabungan berhasil dibuat.');
  }

  if (action === 'goal.update_meta') {
    const g = simState.goals.find((x) => x.goal_id === payload.goal_id);
    if (!g) return fail('ERR_NOT_FOUND', 'Target tidak ditemukan.');
    if (typeof payload.title === 'string' && payload.title.trim()) g.title = payload.title.trim();
    if (Number(payload.target_amount) > 0) g.target_amount = Math.round(Number(payload.target_amount));
    g.updated_at = new Date().toISOString();
    return ok({ goal: g } as TData, 'Target tabungan diperbarui.');
  }

  if (action === 'goal.archive') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat mengarsipkan target.');
    const pinErr = verifySimPin(options?.pin);
    if (pinErr) return pinErr as GasResponseEnvelope<TData>;
    const g = simState.goals.find((x) => x.goal_id === payload.goal_id);
    if (!g) return fail('ERR_NOT_FOUND', 'Target tidak ditemukan.');
    g.status = 'ARCHIVED';
    g.updated_at = new Date().toISOString();
    return ok({ goal: g } as TData, 'Target diarsipkan.');
  }

  if (action === 'config.upsert_category') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat mengubah kategori.');
    const key = String(payload.category_key || '').trim();
    const label = String(payload.label || '').trim();
    const kind = payload.kind === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const existing = simState.categories.find((c) => c.category_key === key);
    if (existing) {
      existing.label = label;
      existing.kind = kind;
    } else {
      simState.categories.push({ category_key: key, label, kind, ownership_scope: 'SHARED', is_active: true });
    }
    return ok({ categories: simState.categories } as TData, 'Kategori disimpan.');
  }

  if (action === 'config.upsert_budget') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat mengubah anggaran.');
    const key = String(payload.category_key || '');
    const monthKey = String(payload.month_key || SIM_MONTH);
    const limit = Math.max(0, Math.round(Number(payload.monthly_limit || 0)));
    const existing = simState.budgets.find((b) => b.category_key === key && b.month_key === monthKey);
    if (existing) {
      existing.monthly_limit = limit;
    } else {
      simState.budgets.push({ category_key: key, month_key: monthKey, monthly_limit: limit });
    }
    return ok({ budgets: simState.budgets } as TData, 'Batas anggaran bulanan diperbarui.');
  }

  if (action === 'user.list') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat melihat daftar anggota.');
    return ok({ users: [...simState.users] } as TData);
  }

  if (action === 'user.create') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat menambah anggota.');
    const email = String(payload.email || '').trim().toLowerCase();
    const pass = String(payload.passphrase || '');
    if (pass.length < 12) return fail('ERR_VALIDATION', 'Passphrase minimal 12 karakter.');
    const u: UserProfile = {
      user_id: `usr_${newIdempotencyKey().slice(0, 8)}`,
      email,
      display_name: String(payload.display_name || email),
      role: payload.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      last_login_at: null,
    };
    simState.users.push(u);
    return ok({ user: u } as TData, 'Anggota serumah ditambahkan.');
  }

  if (action === 'user.disable') {
    if (actor.role !== 'ADMIN') return fail('FORBIDDEN', 'Hanya Admin yang dapat menonaktifkan anggota.');
    const pinErr = verifySimPin(options?.pin);
    if (pinErr) return pinErr as GasResponseEnvelope<TData>;
    const u = simState.users.find((x) => x.user_id === payload.user_id);
    if (!u) return fail('ERR_NOT_FOUND', 'Anggota tidak ditemukan.');
    u.status = 'DISABLED';
    return ok({ user: u } as TData, 'Akun anggota dinonaktifkan.');
  }

  if (action === 'app.bootstrap') {
    const monthKey = String(payload.month_key || SIM_MONTH);
    const activeWallets = simState.wallets.filter((w) => w.status === 'ACTIVE');
    const monthTxs = simState.transactions.filter((t) => t.month_key === monthKey && !t.is_archived);
    const totalIncome = monthTxs.filter((t) => t.tx_type === 'INCOME').reduce((sum, t) => sum + t.amount, 0);
    const totalExpense = monthTxs.filter((t) => t.tx_type === 'EXPENSE').reduce((sum, t) => sum + t.amount, 0);
    const totalActiveBalance = activeWallets.reduce((sum, w) => sum + w.current_balance, 0);
    const monthBudgets = simState.budgets.filter((b) => b.month_key === monthKey);
    const budgetRows = monthBudgets.map((b) => {
      const cat = simState.categories.find((c) => c.category_key === b.category_key);
      const spent = monthTxs
        .filter((t) => t.tx_type === 'EXPENSE' && t.category_key === b.category_key)
        .reduce((sum, t) => sum + t.amount, 0);
      const remaining = b.monthly_limit - spent;
      const pct = b.monthly_limit > 0 ? Math.round((spent / b.monthly_limit) * 100) : 0;
      return {
        category_key: b.category_key,
        label: cat?.label || b.category_key,
        monthly_limit: b.monthly_limit,
        spent_amount: spent,
        remaining_amount: remaining,
        usage_percent: pct,
      };
    });
    const totalBudgetLimit = budgetRows.reduce((sum, r) => sum + r.monthly_limit, 0);
    const totalBudgetSpent = budgetRows.reduce((sum, r) => sum + r.spent_amount, 0);
    const activeGoals = simState.goals.filter((g) => g.status !== 'ARCHIVED');
    const summary: DashboardSummaryData = {
      month_key: monthKey,
      total_active_balance: totalActiveBalance,
      total_income: totalIncome,
      total_expense: totalExpense,
      net_cashflow: totalIncome - totalExpense,
      total_budget_limit: totalBudgetLimit,
      total_budget_spent: totalBudgetSpent,
      total_budget_remaining: totalBudgetLimit - totalBudgetSpent,
      wallets: activeWallets,
      budgets: budgetRows,
      goals: activeGoals,
      recent_transactions: monthTxs.slice(0, 8),
    };
    const cfg: AppConfigData = {
      schema_version: '1.0.0',
      app_name: 'Sakuruma',
      currency: 'IDR',
      google_signin_enabled: GOOGLE_CLIENT_ID.length > 0,
      categories: simState.categories,
      budgets: simState.budgets,
    };
    const bootData: AppBootstrapData = {
      user: actor,
      month_key: monthKey,
      dashboard: summary,
      wallets: activeWallets,
      goals: activeGoals,
      config: cfg,
      transactions: monthTxs,
    };
    return ok(bootData as TData);
  }

  if (action === 'dashboard.summary') {
    const monthKey = String(payload.month_key || SIM_MONTH);
    const allActiveWallets = simState.wallets.filter((w) => w.status === 'ACTIVE');
    const activeWallets = filterVisibleWalletsForActor(allActiveWallets, simActorCtx);
    const partnerPersonalAllocation = computePartnerPersonalAllocation(
      allActiveWallets,
      simState.transactions,
      simActorCtx,
      monthKey
    );
    const monthTxs = filterVisibleTransactionsForActor(
      simState.transactions.filter((t) => t.month_key === monthKey && !t.is_archived),
      simState.wallets,
      simActorCtx
    );
    const totalIncome = monthTxs.filter((t) => t.tx_type === 'INCOME').reduce((s, t) => s + t.amount, 0);
    const totalExpense = monthTxs.filter((t) => t.tx_type === 'EXPENSE').reduce((s, t) => s + t.amount, 0);
    const totalActiveBalance = activeWallets.reduce((s, w) => s + w.current_balance, 0);

    const monthBudgets = simState.budgets.filter((b) => b.month_key === monthKey);
    const budgetRows = monthBudgets.map((b) => {
      const cat = simState.categories.find((c) => c.category_key === b.category_key);
      const spent = monthTxs
        .filter((t) => t.tx_type === 'EXPENSE' && t.category_key === b.category_key)
        .reduce((s, t) => s + t.amount, 0);
      const remaining = b.monthly_limit - spent;
      const pct = b.monthly_limit > 0 ? Math.round((spent / b.monthly_limit) * 100) : 0;
      return {
        category_key: b.category_key,
        label: cat?.label || b.category_key,
        monthly_limit: b.monthly_limit,
        spent_amount: spent,
        remaining_amount: remaining,
        usage_percent: pct,
      };
    });

    const totalBudgetLimit = budgetRows.reduce((s, r) => s + r.monthly_limit, 0);
    const totalBudgetSpent = budgetRows.reduce((s, r) => s + r.spent_amount, 0);

    const summary: DashboardSummaryData = {
      month_key: monthKey,
      total_active_balance: totalActiveBalance,
      total_income: totalIncome,
      total_expense: totalExpense,
      net_cashflow: totalIncome - totalExpense,
      total_budget_limit: totalBudgetLimit,
      total_budget_spent: totalBudgetSpent,
      total_budget_remaining: totalBudgetLimit - totalBudgetSpent,
      wallets: activeWallets,
      partner_personal_allocation: partnerPersonalAllocation,
      budgets: budgetRows,
      goals: simState.goals.filter((g) => g.status !== 'ARCHIVED'),
      recent_transactions: monthTxs.slice(0, 8),
    };
    return ok(summary as TData);
  }


  if (action === 'checkin.list') {
    return ok({ checkins: [...simState.checkins], migration_required: false } as TData);
  }

  if (action === 'checkin.create') {
    const mood = Math.max(1, Math.min(5, Math.round(Number(payload.mood_score) || 3)));
    const rec: CheckinRecord = {
      checkin_id: `chk_${Date.now().toString(36)}`,
      week_key: String(payload.week_key || '2026-W49'),
      author_user_id: actor.user_id,
      author_name: actor.display_name,
      mood_score: mood,
      highlight_note: String(payload.highlight_note || '').trim(),
      concern_note: String(payload.concern_note || '').trim(),
      action_item: String(payload.action_item || '').trim(),
      partner_ack_by: null,
      partner_ack_name: null,
      partner_ack_at: null,
      created_at: new Date().toISOString(),
    };
    simState.checkins.unshift(rec);
    return ok({ checkin: rec } as TData, 'Check-in mingguan tersimpan.');
  }

  if (action === 'checkin.ack') {
    const target = simState.checkins.find((c) => c.checkin_id === payload.checkin_id);
    if (!target) return fail('ERR_NOT_FOUND', 'Kartu check-in tidak ditemukan.');
    target.partner_ack_by = actor.user_id;
    target.partner_ack_name = actor.display_name;
    target.partner_ack_at = new Date().toISOString();
    return ok({
      checkin_id: target.checkin_id,
      partner_ack_by: target.partner_ack_by,
      partner_ack_name: target.partner_ack_name,
      partner_ack_at: target.partner_ack_at,
    } as TData, 'Check-in ditandai sudah dibaca.');
  }

  if (action === 'roulette.list') {
    return ok({ rounds: [...simState.rouletteRounds], migration_required: false } as TData);
  }

  if (action === 'roulette.spin') {
    const candidates = Array.isArray(payload.candidates)
      ? payload.candidates.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    const budgetCap = Math.round(Number(payload.budget_cap || 0));
    if (budgetCap <= 0 || candidates.length < 2) {
      return fail('ERR_VALIDATION', 'Isi batas anggaran dan minimal 2 pilihan kencan.');
    }
    // Deterministik tanpa RNG non-kriptografis (menggunakan UUID + char-code hash)
    const seedUuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `sim-uuid-${Date.now()}-${simState.rouletteRounds.length}`;
    let hash = 0;
    for (let i = 0; i < seedUuid.length; i++) {
      hash = (hash * 31 + seedUuid.charCodeAt(i)) >>> 0;
    }
    const idx = hash % candidates.length;
    const round: RouletteRoundRecord = {
      round_id: `rlt_${Date.now().toString(36)}`,
      month_key: String(payload.month_key || SIM_MONTH),
      budget_cap: budgetCap,
      candidates,
      seed_uuid: seedUuid,
      selected_index: idx,
      selected_option: candidates[idx],
      spun_by: actor.user_id,
      spun_by_name: actor.display_name,
      created_at: new Date().toISOString(),
    };
    simState.rouletteRounds.unshift(round);
    return ok({ round } as TData, 'Undian Date-Night Roulette berhasil disimpan.');
  }

  if (action === 'milestone.list') {
    const tiers = [
      { pct: 25, title: 'Langkah Pertama (25%)', badge: 'sprout' },
      { pct: 50, title: 'Setengah Jalan (50%)', badge: 'flame' },
      { pct: 75, title: 'Hampir Sampai (75%)', badge: 'star' },
      { pct: 100, title: 'Target Tercapai (100%)', badge: 'trophy' },
    ];
    const summaries: GoalMilestoneSummary[] = simState.goals
      .filter((g) => g.status !== 'ARCHIVED')
      .map((g) => {
        const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
        const milestones = tiers.map((t) => ({
          milestone_id: `${g.goal_id}_${t.pct}`,
          goal_id: g.goal_id,
          title: t.title,
          target_percent: t.pct,
          achieved_at: pct >= t.pct ? g.updated_at : null,
          badge_key: t.badge,
        }));
        return {
          goal_id: g.goal_id,
          progress_percent: pct,
          achieved_count: milestones.filter((m) => Boolean(m.achieved_at)).length,
          target_date_hint: g.target_date_hint || null,
          projection_disclaimer: g.target_date_hint ? 'estimasi indikatif' : null,
          milestones,
        };
      });
    return ok({ summaries, disclaimer: 'estimasi indikatif', migration_required: false } as TData);
  }


  if (action === 'family.daily_state') {
    const todayKey = String(payload.date_key || getLocalDateKey());
    const activeUsers = simState.users.filter((u) => u.status === 'ACTIVE');

    const buildSnap = (dk: string): DailyDaySnapshot => {
      const rows = simState.familyDailyAnswers.filter((a) => a.date_key === dk);
      const answeredCount = activeUsers.filter((u) => rows.some((r) => r.user_id === u.user_id)).length;
      const isRevealed = activeUsers.length > 0 && answeredCount >= activeUsers.length;
      const myRec = rows.find((r) => r.user_id === actor.user_id);
      const promptId = rows[0]?.prompt_id || pickDailyPromptByDate(dk).prompt_id;

      return {
        date_key: dk,
        prompt_id: promptId,
        is_revealed: isRevealed,
        active_member_count: activeUsers.length,
        answered_count: answeredCount,
        my_answer: myRec ? myRec.answer_text : null,
        answers: activeUsers.map((u) => {
          const rec = rows.find((r) => r.user_id === u.user_id);
          const hasAnswered = Boolean(rec);
          const isMe = u.user_id === actor.user_id;
          const isHidden = hasAnswered && !isRevealed && !isMe;
          return {
            user_id: u.user_id,
            display_name: u.display_name,
            has_answered: hasAnswered,
            is_hidden: isHidden,
            answer_text: hasAnswered && !isHidden && rec ? rec.answer_text : null,
            answered_at: rec ? rec.updated_at : null,
          };
        }),
      };
    };

    const todaySnap = buildSnap(todayKey);
    const otherDates = Array.from(
      new Set(simState.familyDailyAnswers.map((a) => a.date_key).filter((dk) => dk < todayKey))
    ).sort((a, b) => b.localeCompare(a));

    const stateData: FamilyDailyStateData = {
      today_key: todayKey,
      streak_days: todaySnap.is_revealed ? 1 : 0,
      active_member_count: activeUsers.length,
      today: todaySnap,
      history: otherDates.map((dk) => buildSnap(dk)),
      migration_required: false,
    };
    return ok(stateData as TData);
  }

  if (action === 'family.daily_answer') {
    const dk = String(payload.date_key || getLocalDateKey());
    const promptId = String(payload.prompt_id || pickDailyPromptByDate(dk).prompt_id);
    const text = String(payload.answer_text || '').trim();
    if (!text) return fail('ERR_VALIDATION', 'Jawaban tidak boleh kosong.');
    const existing = simState.familyDailyAnswers.find(
      (a) => a.date_key === dk && a.user_id === actor.user_id
    );
    const nowIso = new Date().toISOString();
    if (existing) {
      existing.answer_text = text;
      existing.updated_at = nowIso;
    } else {
      simState.familyDailyAnswers.push({
        date_key: dk,
        prompt_id: promptId,
        user_id: actor.user_id,
        answer_text: text,
        updated_at: nowIso,
      });
    }
    return ok({ saved: true, date_key: dk } as TData);
  }

  if (action === 'family.favorites_get') {
    return ok({
      favorite_card_ids: simState.familyFavorites[actor.user_id] || [],
      migration_required: false,
    } as TData);
  }

  if (action === 'family.favorite_toggle') {
    const cardId = String(payload.card_id || '');
    const list = simState.familyFavorites[actor.user_id] || [];
    const next = list.includes(cardId) ? list.filter((id) => id !== cardId) : [...list, cardId];
    simState.familyFavorites[actor.user_id] = next;
    return ok({ favorite_card_ids: next, migration_required: false } as TData);
  }

  if (action === 'draft.create') {
    const newDraft = {
      draft_id: `drf_${Date.now().toString(36)}`,
      source_type: String(payload.source_type || 'MANUAL_SCAN'),
      source_ref: String(payload.source_ref || `scan_${Date.now()}`),
      detected_wallet_id: String(payload.detected_wallet_id || 'wal_cash'),
      detected_to_wallet_id: String(payload.detected_to_wallet_id || ''),
      tx_type: (String(payload.tx_type || 'EXPENSE').toUpperCase() as 'EXPENSE' | 'INCOME' | 'TRANSFER'),
      amount: Math.max(0, Math.round(Number(payload.amount || 0))),
      occurred_at: String(payload.occurred_at || new Date().toISOString()),
      merchant_or_note: String(payload.merchant_or_note || 'Transaksi Scan'),
      suggested_category_key: String(payload.suggested_category_key || 'spending_lainnya'),
      raw_snippet: String(payload.raw_snippet || '').slice(0, 180),
      status: 'PENDING' as const,
      created_at: new Date().toISOString(),
    };
    simState.inboxDrafts.unshift(newDraft);
    return ok({ draft: newDraft, deduplicated: false } as TData);
  }

  if (action === 'draft.list') {
    const st = String(payload.status || 'PENDING').toUpperCase();
    const list = filterVisibleDraftsForActor(
      simState.inboxDrafts.filter((d) => st === 'ALL' || d.status === st),
      simState.wallets,
      simActorCtx
    ).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    return ok({ drafts: list, migration_required: false } as TData);
  }

  if (action === 'draft.approve') {
    const id = String(payload.draft_id || '');
    const target = simState.inboxDrafts.find((d) => d.draft_id === id);
    if (!target) return fail('ERR_NOT_FOUND', 'Draft transaksi tidak ditemukan.');
    if (target.status !== 'PENDING') return fail('ERR_CONFLICT', 'Draft sudah diproses.');
    const txType = String(payload.tx_type || target.tx_type) as TransactionType;
    const txRes = await runLocalSimulation<unknown>(
      'tx.create',
      {
        tx_type: txType,
        wallet_id: String(payload.wallet_id || target.detected_wallet_id),
        to_wallet_id: txType === 'TRANSFER' ? String(payload.to_wallet_id || target.detected_to_wallet_id || '') : undefined,
        category_key: txType === 'TRANSFER' ? '' : String(payload.category_key || target.suggested_category_key),
        amount: Math.round(Number(payload.amount || target.amount)),
        occurred_at: String(payload.occurred_at || target.occurred_at),
        note: String(payload.note || target.merchant_or_note),
      },
      token,
      { idempotencyKey: options?.idempotencyKey || `approve_${id}` }
    );
    if (!isGasSuccess(txRes)) return txRes as GasResponseEnvelope<TData>;
    target.status = 'APPROVED';
    return txRes as GasResponseEnvelope<TData>;
  }

  if (action === 'draft.ignore') {
    const id = String(payload.draft_id || '');
    const target = simState.inboxDrafts.find((d) => d.draft_id === id);
    if (!target) return fail('ERR_NOT_FOUND', 'Draft transaksi tidak ditemukan.');
    target.status = 'IGNORED';
    return ok({ draft_id: id, status: 'IGNORED' } as TData);
  }

  if (
    action === 'obligation.list' ||
    action === 'obligation.upsert' ||
    action === 'obligation.toggle_paid' ||
    action === 'obligation.delete'
  ) {
    return handleLocalObligationAction<TData>('sim_sandbox', action, payload);
  }

  return fail('ERR_UNKNOWN_ACTION', `Action tidak dikenal: ${action}`);
}
export type DevSandboxRole = 'SUPER_ADMIN' | 'ADMIN' | 'MEMBER' | 'ANAK';

export function isDevSandboxToken(token: string | null | undefined): boolean {
  return Boolean(token && token.startsWith('sim_tok_'));
}

export function createDevSandboxSession(role: DevSandboxRole = 'ADMIN'): {
  token: string;
  user: UserProfile;
} {
  const userId =
    role === 'ANAK' ? 'usr_child_03' : role === 'MEMBER' ? 'usr_member_02' : 'usr_admin_01';
  const target = simState.users.find((u) => u.user_id === userId) || simState.users[0];
  simState.currentUserId = target.user_id;
  target.last_login_at = new Date().toISOString();

  if (role === 'SUPER_ADMIN') {
    return {
      token: `sim_tok_super_admin`,
      user: {
        ...target,
        user_id: 'sim_super_admin_00',
        display_name: 'Owner Sakuruma (Super Admin)',
        role: 'ADMIN',
        platform_role: 'SUPER_ADMIN',
        family_role: 'KEPALA_KELUARGA',
      },
    };
  }

  return {
    token: `sim_tok_${target.user_id}`,
    user: {
      ...target,
      platform_role: 'USER',
      family_role:
        role === 'ANAK' ? 'ANAK' : role === 'MEMBER' ? 'ISTRI' : 'KEPALA_KELUARGA',
    },
  };
}
