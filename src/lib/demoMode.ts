/**
 * Sakuruma Isolated View-Only Demo Mode Controller
 * ------------------------------------------------
 * Prinsip keamanan (OWASP ASVS V1/V4 & Least Privilege):
 * 1. Mode demo 100% terisolasi di sisi klien: nol koneksi ke Supabase, GAS, Drive, atau AI produksi.
 * 2. Timer 2 menit (120 detik) persisten lintas localStorage + sessionStorage + cookie SameSite=Lax
 *    sehingga refresh halaman TIDAK mereset sisa waktu.
 * 3. Network firewall sementara memblokir panggilan fetch ke domain backend produksi selama demo aktif,
 *    lalu memulihkan window.fetch asli segera setelah keluar atau waktu habis.
 */

export const DEMO_DURATION_MS = 2 * 60 * 1000; // 120.000 ms (2 menit tepat)

const DEMO_STORAGE_KEY = 'sakuruma_demo_timer_v1';
const DEMO_COOKIE_NAME = 'sakuruma_demo_exp';
const DEMO_EXPIRED_NOTICE_KEY = 'sakuruma_demo_expired_notice_v1';

const BLOCKED_PRODUCTION_HOSTS = [
  'supabase.co',
  'script.google.com',
  'script.googleusercontent.com',
  'googleapis.com',
  'accounts.google.com',
  'oauth2.googleapis.com',
];

interface PersistedDemoTimer {
  startedAt: number;
  expiresAt: number;
  sig: string;
}

let demoModeActiveFlag = false;

export function isDemoModeActive(): boolean {
  return demoModeActiveFlag;
}

export function setDemoModeActive(active: boolean): void {
  demoModeActiveFlag = active;
}

export function isDemoRouteActive(loc?: { pathname?: string; search?: string }): boolean {
  const target =
    loc ??
    (typeof window !== 'undefined'
      ? { pathname: window.location.pathname, search: window.location.search }
      : null);
  if (!target) return false;

  const pathname = (target.pathname || '').replace(/\/+$/, '').toLowerCase();
  if (pathname === '/coba-demo' || pathname === '/demo') {
    return true;
  }

  try {
    const params = new URLSearchParams(target.search || '');
    const demoParam = (params.get('demo') || '').toLowerCase();
    const modeParam = (params.get('mode') || '').toLowerCase();
    return demoParam === '1' || demoParam === 'true' || modeParam === 'demo';
  } catch {
    return false;
  }
}

function computeIntegrityTag(startedAt: number, expiresAt: number): string {
  // Penanda integritas ringan untuk mendeteksi korupsi/edit manual nilai timer
  const raw = `${startedAt}:${expiresAt}:skr_demo_v1`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function parseTimerJson(raw: string | null): PersistedDemoTimer | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedDemoTimer>;
    if (
      typeof parsed.startedAt !== 'number' ||
      typeof parsed.expiresAt !== 'number' ||
      typeof parsed.sig !== 'string' ||
      !Number.isFinite(parsed.startedAt) ||
      !Number.isFinite(parsed.expiresAt)
    ) {
      return null;
    }
    if (parsed.expiresAt - parsed.startedAt !== DEMO_DURATION_MS) {
      return null;
    }
    if (parsed.sig !== computeIntegrityTag(parsed.startedAt, parsed.expiresAt)) {
      return null;
    }
    return {
      startedAt: parsed.startedAt,
      expiresAt: parsed.expiresAt,
      sig: parsed.sig,
    };
  } catch {
    return null;
  }
}

function readCookieExpiresAt(): number | null {
  if (typeof document === 'undefined') return null;
  try {
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const [k, v] = part.trim().split('=');
      if (k === DEMO_COOKIE_NAME && v) {
        const [startedStr, expStr, sig] = decodeURIComponent(v).split('.');
        const startedAt = Number(startedStr);
        const expiresAt = Number(expStr);
        if (
          Number.isFinite(startedAt) &&
          Number.isFinite(expiresAt) &&
          expiresAt - startedAt === DEMO_DURATION_MS &&
          sig === computeIntegrityTag(startedAt, expiresAt)
        ) {
          return expiresAt;
        }
      }
    }
  } catch {
    // Abaikan jika cookie diblokir browser
  }
  return null;
}

function persistTimer(timer: PersistedDemoTimer): void {
  const encoded = JSON.stringify(timer);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEMO_STORAGE_KEY, encoded);
    }
  } catch {
    // Abaikan mode storage terbatas
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DEMO_STORAGE_KEY, encoded);
    }
  } catch {
    // Abaikan mode storage terbatas
  }
  try {
    if (typeof document !== 'undefined') {
      const cookieVal = encodeURIComponent(`${timer.startedAt}.${timer.expiresAt}.${timer.sig}`);
      // Berlaku 24 jam agar refresh / tutup tab singkat tidak mereset batas 2 menit
      document.cookie = `${DEMO_COOKIE_NAME}=${cookieVal}; Max-Age=86400; Path=/; SameSite=Lax`;
    }
  } catch {
    // Abaikan jika cookie tidak tersedia
  }
}

/**
 * Mengambil atau memulai timer 2 menit yang tahan refresh.
 * Jika salah satu penyimpanan (localStorage, sessionStorage, cookie) sudah memiliki
 * batas waktu yang lebih awal, batas waktu terawal yang dipakai agar tidak bisa di-reset via refresh.
 */
export function ensureDemoTimerStarted(nowMs: number = Date.now()): PersistedDemoTimer {
  const candidates: PersistedDemoTimer[] = [];

  try {
    if (typeof localStorage !== 'undefined') {
      const ls = parseTimerJson(localStorage.getItem(DEMO_STORAGE_KEY));
      if (ls) candidates.push(ls);
    }
  } catch {
    // Abaikan
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      const ss = parseTimerJson(sessionStorage.getItem(DEMO_STORAGE_KEY));
      if (ss) candidates.push(ss);
    }
  } catch {
    // Abaikan
  }

  const cookieExp = readCookieExpiresAt();
  if (cookieExp !== null) {
    const startedAt = cookieExp - DEMO_DURATION_MS;
    candidates.push({
      startedAt,
      expiresAt: cookieExp,
      sig: computeIntegrityTag(startedAt, cookieExp),
    });
  }

  if (candidates.length > 0) {
    // Pilih expiresAt paling awal agar konsisten lintas penyimpanan
    candidates.sort((a, b) => a.expiresAt - b.expiresAt);
    const chosen = candidates[0];
    persistTimer(chosen);
    return chosen;
  }

  const fresh: PersistedDemoTimer = {
    startedAt: nowMs,
    expiresAt: nowMs + DEMO_DURATION_MS,
    sig: computeIntegrityTag(nowMs, nowMs + DEMO_DURATION_MS),
  };
  persistTimer(fresh);
  return fresh;
}

export function getDemoRemainingMs(nowMs: number = Date.now()): number {
  const timer = ensureDemoTimerStarted(nowMs);
  return Math.max(0, timer.expiresAt - nowMs);
}

export function isDemoExpired(nowMs: number = Date.now()): boolean {
  return getDemoRemainingMs(nowMs) <= 0;
}

export function formatDemoCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function setDemoExpiredNotice(reason: 'expired' | 'manual'): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DEMO_EXPIRED_NOTICE_KEY, reason);
    }
  } catch {
    // Abaikan
  }
}

export function consumeDemoExpiredNotice(): 'expired' | 'manual' | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(DEMO_EXPIRED_NOTICE_KEY);
    if (raw === 'expired' || raw === 'manual') {
      sessionStorage.removeItem(DEMO_EXPIRED_NOTICE_KEY);
      return raw;
    }
  } catch {
    // Abaikan
  }
  return null;
}

export function isBlockedDemoNetworkUrl(inputUrl: string): boolean {
  try {
    const parsed = new URL(inputUrl, 'https://sakuruma.pages.dev');
    const host = parsed.hostname.toLowerCase();
    return BLOCKED_PRODUCTION_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return false;
  }
}

/**
 * Memasang firewall jaringan sementara di window.fetch selama Mode Demo aktif.
 * Menjamin 0 request keluar ke Supabase, Google Apps Script, Drive, atau AI produksi.
 * Mengembalikan fungsi cleanup untuk memulihkan window.fetch asli saat keluar dari demo.
 */
export function installDemoNetworkGuard(): () => void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return () => {};
  }

  const originalFetch = window.fetch.bind(window);
  const guardedFetch: typeof window.fetch = (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.href
        : typeof Request !== 'undefined' && input instanceof Request
        ? input.url
        : '';

    if (demoModeActiveFlag && rawUrl && isBlockedDemoNetworkUrl(rawUrl)) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: 'error',
            code: 'DEMO_NETWORK_ISOLATED',
            message: 'Koneksi backend produksi dinonaktifkan pada Mode Demo.',
            data: null,
          }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );
    }

    return originalFetch(input, init);
  };

  window.fetch = guardedFetch;

  return () => {
    if (window.fetch === guardedFetch) {
      window.fetch = originalFetch;
    }
  };
}
