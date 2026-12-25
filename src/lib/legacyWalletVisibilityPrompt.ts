/**
 * Sakuruma Audit Fix #8 — Prompt satu kali untuk dompet lama dengan
 * ownership_type === 'PERSONAL' yang masih berstatus visibility === 'SHARED'.
 *
 * Prinsip:
 * - JANGAN mengubah visibilitas secara diam-diam.
 * - Minta pemilik dompet memilih (PERSONAL / TRANSPARENT / SHARED) sekali saja.
 * - Non-pemilik tidak pernah diminta atau diizinkan mengubahnya.
 */

import type { WalletRecord } from '../types/contract.ts';
import { normalizeWalletVisibility } from './walletVisibility.ts';

export const LEGACY_WALLET_VIS_PROMPT_PREFIX = 'sakuruma_legacy_wallet_vis_resolved_v1:';

function storageKey(userId: string): string {
  return `${LEGACY_WALLET_VIS_PROMPT_PREFIX}${userId.trim()}`;
}

export function readResolvedLegacyWalletIds(userId?: string | null): Set<string> {
  if (!userId || !userId.trim() || typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((x) => String(x)).filter(Boolean));
  } catch {
    return new Set();
  }
}

export function markLegacyWalletVisibilityResolved(userId: string, walletId: string): Set<string> {
  const next = readResolvedLegacyWalletIds(userId);
  if (walletId.trim()) {
    next.add(walletId.trim());
  }
  try {
    if (typeof localStorage !== 'undefined' && userId.trim()) {
      localStorage.setItem(storageKey(userId), JSON.stringify(Array.from(next)));
    }
  } catch {
    // Abaikan jika penyimpanan lokal penuh
  }
  return next;
}

/**
 * Mengembalikan daftar dompet aktif milik `currentUserId` yang masih memiliki
 * kombinasi lama `ownership_type === 'PERSONAL'` dan `visibility === 'SHARED'`,
 * serta belum pernah dikonfirmasi pilihannya oleh pemilik.
 */
export function findLegacyPersonalSharedWallets(
  wallets: readonly WalletRecord[],
  currentUserId?: string | null,
  resolvedIds?: ReadonlySet<string>
): WalletRecord[] {
  const uid = String(currentUserId || '').trim();
  if (!uid) return [];
  const resolved = resolvedIds ?? readResolvedLegacyWalletIds(uid);

  return wallets.filter((w) => {
    if (w.status === 'ARCHIVED') return false;
    if (w.is_read_only) return false;
    if (!w.owner_user_id || w.owner_user_id !== uid) return false;
    if (resolved.has(w.wallet_id)) return false;
    return w.ownership_type === 'PERSONAL' && normalizeWalletVisibility(w.visibility) === 'SHARED';
  });
}
