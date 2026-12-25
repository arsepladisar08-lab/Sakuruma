/**
 * Sakuruma — Per-User Quick PIN Lock (Web Crypto PBKDF2-SHA256, Lokal-Saja / Opsi B)
 * - Hash PIN 6 digit dengan PBKDF2-SHA256 (100.000 iterasi) + salt acak 16 byte per user.
 * - Format simpan: `pbkdf2$<iterations>$<saltB64>$<hashB64>`.
 * - Hanya disimpan lokal di perangkat (tidak dikirim ke server / profiles.quick_pin_hash).
 * - Mendukung migrasi mulus 1x dari hash SHA-256 v1 lama saat unlock berhasil.
 * - Tanpa fallback FNV non-kripto: jika Web Crypto tidak tersedia, PIN cepat dinonaktifkan.
 */

const PIN_HASH_PREFIX = 'sakuruma_quick_pin_v1:';
const PIN_DISMISSED_PREFIX = 'sakuruma_quick_pin_skip_v1:';
const UNLOCKED_SESSION_PREFIX = 'sakuruma_pin_unlocked_v1:';
const PIN_FAIL_PREFIX = 'sakuruma_pin_fail_v1:';

export const PBKDF2_ITERATIONS = 100_000;
export const PBKDF2_SALT_BYTES = 16;
export const PBKDF2_HASH_BITS = 256;
export const MAX_PIN_FAILURES = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;

interface PinFailState {
  count: number;
  lockedUntil: number;
}

export function isQuickPinSupported(): boolean {
  return (
    typeof crypto !== 'undefined' &&
    typeof crypto.subtle !== 'undefined' &&
    typeof crypto.subtle.importKey === 'function' &&
    typeof crypto.subtle.deriveBits === 'function' &&
    typeof crypto.getRandomValues === 'function'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function readFailState(userId: string): PinFailState {
  try {
    const raw = localStorage.getItem(PIN_FAIL_PREFIX + userId);
    if (!raw) return { count: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<PinFailState>;
    return {
      count: Number.isFinite(parsed.count) ? Number(parsed.count) : 0,
      lockedUntil: Number.isFinite(parsed.lockedUntil) ? Number(parsed.lockedUntil) : 0,
    };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function writeFailState(userId: string, state: PinFailState): void {
  try {
    localStorage.setItem(PIN_FAIL_PREFIX + userId, JSON.stringify(state));
  } catch {
    // Ignore storage error
  }
}

export function getPinFailureCount(userId: string): number {
  return readFailState(userId).count;
}

export function getPinLockoutRemainingMs(userId: string): number {
  return Math.max(0, readFailState(userId).lockedUntil - Date.now());
}

export function resetPinFailures(userId: string): void {
  try {
    localStorage.removeItem(PIN_FAIL_PREFIX + userId);
  } catch {
    // Ignore storage error
  }
}

function recordPinFailure(userId: string): void {
  const prev = readFailState(userId);
  const base = prev.lockedUntil > 0 && prev.lockedUntil <= Date.now() ? 0 : prev.count;
  const count = base + 1;
  writeFailState(userId, {
    count,
    lockedUntil: count >= MAX_PIN_FAILURES ? Date.now() + PIN_LOCKOUT_MS : 0,
  });
}

async function derivePbkdf2Bits(
  userId: string,
  pin: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${userId.trim().toLowerCase()}:${pin}`),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt.length);
  saltCopy.set(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_HASH_BITS
  );
  return new Uint8Array(bits);
}

/** Hash baru: PBKDF2-SHA256 dengan salt acak 16 byte. */
export async function hashPinPbkdf2(
  userId: string,
  pin: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!isQuickPinSupported()) {
    throw new Error('Web Crypto API tidak tersedia di browser/konteks ini. PIN cepat dinonaktifkan.');
  }
  const salt = new Uint8Array(PBKDF2_SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(userId, pin, salt, iterations);
  return `pbkdf2$${iterations}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

/** Hash legacy v1 (SHA-256 salt statis) — HANYA dipakai untuk migrasi 1x saat unlock. */
async function hashLegacySha256V1(userId: string, pin: string): Promise<string> {
  const input = `sakuruma:pin:v1:${userId.trim().toLowerCase()}:${pin}`;
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isPbkdf2HashFormat(stored: string): boolean {
  return stored.startsWith('pbkdf2$');
}

export function hasQuickPin(userId: string): boolean {
  if (!isQuickPinSupported()) return false;
  try {
    const saved = localStorage.getItem(PIN_HASH_PREFIX + userId);
    if (!saved) return false;
    // Tolak hash FNV non-kripto yang tidak aman
    if (saved.startsWith('fnv_')) return false;
    return true;
  } catch {
    return false;
  }
}

export function isQuickPinPromptDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(PIN_DISMISSED_PREFIX + userId) === '1';
  } catch {
    return false;
  }
}

export function dismissQuickPinPrompt(userId: string): void {
  try {
    localStorage.setItem(PIN_DISMISSED_PREFIX + userId, '1');
  } catch {
    // Ignore storage error
  }
}

export async function registerQuickPin(userId: string, pin: string): Promise<string> {
  const digest = await hashPinPbkdf2(userId, pin);
  try {
    localStorage.setItem(PIN_HASH_PREFIX + userId, digest);
    localStorage.removeItem(PIN_DISMISSED_PREFIX + userId);
    localStorage.removeItem(PIN_FAIL_PREFIX + userId);
    sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
  } catch {
    // Ignore storage error
  }
  return digest;
}

export interface VerifyQuickPinResult {
  ok: boolean;
  migrated: boolean;
}

/**
 * Verifikasi PIN cepat:
 * - Memeriksa lockout persisten 5x salah / 15 menit.
 * - Jika hash tersimpan berformat `pbkdf2$...`: verifikasi constant-time.
 * - Jika hash tersimpan adalah SHA-256 v1 lama (64 hex): terima SEKALI saat cocok lalu
 *   otomatis upgrade lokal ke PBKDF2-SHA256.
 * - Menolak hash FNV non-kripto dan menolak jika Web Crypto tidak tersedia.
 */
export async function verifyQuickPinWithMeta(
  userId: string,
  pin: string
): Promise<VerifyQuickPinResult> {
  if (!isQuickPinSupported()) return { ok: false, migrated: false };
  try {
    if (getPinLockoutRemainingMs(userId) > 0) return { ok: false, migrated: false };
    const saved = localStorage.getItem(PIN_HASH_PREFIX + userId);
    if (!saved || saved.startsWith('fnv_')) return { ok: false, migrated: false };

    if (isPbkdf2HashFormat(saved)) {
      const parts = saved.split('$');
      if (parts.length !== 4) return { ok: false, migrated: false };
      const iterations = Number(parts[1]);
      const salt = base64ToBytes(parts[2]);
      const expected = base64ToBytes(parts[3]);
      if (!Number.isFinite(iterations) || iterations < 10_000 || !salt || !expected) {
        return { ok: false, migrated: false };
      }
      const derived = await derivePbkdf2Bits(userId, pin, salt, iterations);
      if (constantTimeEqualBytes(derived, expected)) {
        sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
        resetPinFailures(userId);
        return { ok: true, migrated: false };
      }
      recordPinFailure(userId);
      return { ok: false, migrated: false };
    }

    // Legacy SHA-256 hex (64 karakter): izinkan sekali lalu auto-upgrade ke PBKDF2
    if (/^[0-9a-f]{64}$/i.test(saved)) {
      const legacyCandidate = await hashLegacySha256V1(userId, pin);
      if (constantTimeEqualStrings(legacyCandidate.toLowerCase(), saved.toLowerCase())) {
        const upgraded = await hashPinPbkdf2(userId, pin);
        localStorage.setItem(PIN_HASH_PREFIX + userId, upgraded);
        sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
        resetPinFailures(userId);
        return { ok: true, migrated: true };
      }
      recordPinFailure(userId);
      return { ok: false, migrated: false };
    }

    return { ok: false, migrated: false };
  } catch {
    return { ok: false, migrated: false };
  }
}

export async function verifyQuickPin(userId: string, pin: string): Promise<boolean> {
  const res = await verifyQuickPinWithMeta(userId, pin);
  return res.ok;
}

export function clearQuickPin(userId: string): void {
  try {
    localStorage.removeItem(PIN_HASH_PREFIX + userId);
    localStorage.removeItem(PIN_DISMISSED_PREFIX + userId);
    localStorage.removeItem(PIN_FAIL_PREFIX + userId);
    sessionStorage.removeItem(UNLOCKED_SESSION_PREFIX + userId);
  } catch {
    // Ignore storage error
  }
}

export function isSessionUnlocked(userId: string): boolean {
  try {
    return sessionStorage.getItem(UNLOCKED_SESSION_PREFIX + userId) === '1';
  } catch {
    return false;
  }
}

export function markSessionUnlocked(userId: string): void {
  try {
    sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
    localStorage.removeItem(PIN_FAIL_PREFIX + userId);
  } catch {
    // Ignore storage error
  }
}

export function lockSessionNow(userId: string): void {
  try {
    sessionStorage.removeItem(UNLOCKED_SESSION_PREFIX + userId);
  } catch {
    // Ignore storage error
  }
}

export const AUTO_RELOCK_IDLE_MS = 5 * 60 * 1000;

export const HONEST_PIN_BOUNDARY_NOTE =
  'PIN cepat ini hanya mengunci tampilan aplikasi Sakuruma di perangkat dan browser ini. Untuk perlindungan tingkat ponsel atau akses file Google Drive, gunakan juga kunci layar perangkat dan keamanan akun Google Anda.';

export const HONEST_CHILD_MODE_BOUNDARY_NOTE =
  'Mode Anak menjaga tampilan dan menu tetap rapi di dalam aplikasi Sakuruma (hanya menampilkan dompet & aktivitas miliknya). Mode ini tidak mengunci perangkat di luar aplikasi maupun file Google Drive/Sheets jika akun pemilik sedang terbuka.';

const CHILD_RESTRICTED_TABS = new Set<string>([
  'drafts',
  'budgets',
  'maintenance',
  'couple',
  'settings',
]);

/**
 * Menentukan apakah sebuah tab perlu ditahan dari peran ANAK di dalam aplikasi.
 */
export function isChildRestrictedTab(tab: string, familyRole?: string | null): boolean {
  return familyRole === 'ANAK' && CHILD_RESTRICTED_TABS.has(tab);
}

/**
 * Mengembalikan true jika aplikasi berada di latar belakang melewati batas jeda
 * sehingga sesi PIN perlu dikunci ulang secara otomatis saat kembali.
 */
export function shouldAutoRelockOnReturn(
  hiddenAtMs: number,
  nowMs: number,
  graceMs = AUTO_RELOCK_IDLE_MS
): boolean {
  if (!Number.isFinite(hiddenAtMs) || hiddenAtMs <= 0) return false;
  if (!Number.isFinite(nowMs) || nowMs < hiddenAtMs) return false;
  return nowMs - hiddenAtMs >= graceMs;
}

