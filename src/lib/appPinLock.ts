/**
 * Sakuruma — Per-User Quick PIN Lock (Web Crypto SHA-256)
 * Memungkinkan user login Google / Email+Password cukup 1x per perangkat,
 * lalu masuk kembali cukup konfirmasi PIN 6 digit yang didaftarkan.
 */

const PIN_HASH_PREFIX = 'sakuruma_quick_pin_v1:';
const PIN_DISMISSED_PREFIX = 'sakuruma_quick_pin_skip_v1:';
const UNLOCKED_SESSION_PREFIX = 'sakuruma_pin_unlocked_v1:';

async function hashPin(userId: string, pin: string): Promise<string> {
  const input = `sakuruma:pin:v1:${userId.trim().toLowerCase()}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministik untuk konteks HTTP non-localhost tanpa subtle crypto
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export function hasQuickPin(userId: string): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_HASH_PREFIX + userId));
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
  const digest = await hashPin(userId, pin);
  try {
    localStorage.setItem(PIN_HASH_PREFIX + userId, digest);
    localStorage.removeItem(PIN_DISMISSED_PREFIX + userId);
    sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
  } catch {
    // Ignore storage error
  }
  return digest;
}

export function syncRemoteQuickPinHash(userId: string, remoteHash: string | null | undefined): void {
  if (!remoteHash) return;
  try {
    localStorage.setItem(PIN_HASH_PREFIX + userId, remoteHash);
    localStorage.removeItem(PIN_DISMISSED_PREFIX + userId);
  } catch {
    // Ignore storage error
  }
}

export async function verifyQuickPin(userId: string, pin: string): Promise<boolean> {
  try {
    const saved = localStorage.getItem(PIN_HASH_PREFIX + userId);
    if (!saved) return false;
    const candidate = await hashPin(userId, pin);
    if (candidate === saved) {
      sessionStorage.setItem(UNLOCKED_SESSION_PREFIX + userId, '1');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function clearQuickPin(userId: string): void {
  try {
    localStorage.removeItem(PIN_HASH_PREFIX + userId);
    localStorage.removeItem(PIN_DISMISSED_PREFIX + userId);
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
