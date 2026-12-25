/**
 * Sakuruma Audit Fix #6 — Persistensi Kunci Mode Permainan (bertahan setelah reload,
 * hanya bisa dilepas setelah verifikasi PIN 6 digit berhasil).
 */

import type { SnlDeckMode } from './snakesLadders.ts';

export const GAME_MODE_LOCK_PREFIX = 'sakuruma_game_mode_lock_v1:';

export interface PersistedGameModeLock {
  locked: true;
  deckMode: SnlDeckMode;
  lockedAt: string;
}

function lockKey(userId: string): string {
  return `${GAME_MODE_LOCK_PREFIX}${userId.trim()}`;
}

export function readGameModeLockState(userId?: string | null): PersistedGameModeLock | null {
  if (!userId || !userId.trim() || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(lockKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedGameModeLock>;
    if (parsed && parsed.locked === true) {
      return {
        locked: true,
        deckMode: parsed.deckMode === 'ANAK' ? 'ANAK' : 'PASUTRI',
        lockedAt: typeof parsed.lockedAt === 'string' ? parsed.lockedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isGameModeLocked(userId?: string | null): boolean {
  return readGameModeLockState(userId) !== null;
}

export function persistGameModeLock(
  userId: string,
  deckMode: SnlDeckMode = 'PASUTRI'
): PersistedGameModeLock {
  const state: PersistedGameModeLock = {
    locked: true,
    deckMode: deckMode === 'ANAK' ? 'ANAK' : 'PASUTRI',
    lockedAt: new Date().toISOString(),
  };
  try {
    if (typeof localStorage !== 'undefined' && userId.trim()) {
      localStorage.setItem(lockKey(userId), JSON.stringify(state));
    }
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi
  }
  return state;
}

export function updateLockedGameDeckMode(userId: string, deckMode: SnlDeckMode): void {
  const current = readGameModeLockState(userId);
  if (!current) return;
  persistGameModeLock(userId, deckMode);
}

export function clearGameModeLock(userId?: string | null): void {
  if (!userId || !userId.trim() || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(lockKey(userId));
  } catch {
    // Abaikan
  }
}

/**
 * Melepas kunci mode permainan HANYA jika verifikasi PIN berhasil.
 * Jika PIN salah, status kunci di localStorage tetap dipertahankan.
 */
export async function unlockGameModeWithPin(
  userId: string,
  pin: string,
  verifyPinFn: (uid: string, pinCode: string) => Promise<boolean>
): Promise<boolean> {
  if (!userId.trim() || !pin.trim()) return false;
  const ok = await verifyPinFn(userId, pin);
  if (!ok) return false;
  clearGameModeLock(userId);
  return true;
}
