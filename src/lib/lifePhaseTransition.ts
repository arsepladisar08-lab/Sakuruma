import type { LifePhase } from './journeyStore.ts';
import type { WalletRecord } from '../types/contract';
import { normalizeWalletVisibility } from './walletVisibility.ts';

export interface SingleToMarriedPreservationPlan {
  totalExistingWallets: number;
  alreadyPersonalCount: number;
  walletsToMarkPersonal: WalletRecord[];
  keepsHistoryIntact: true;
  summaryText: string;
}

/**
 * TAHAP 10.2 — Mendeteksi perpindahan dari fase Individu/Mandiri (SINGLE)
 * menuju fase berumah tangga (NEWLYWED / YOUNG_FAMILY).
 */
export function isSingleToMarriedTransition(
  fromPhase: LifePhase,
  toPhase: LifePhase
): boolean {
  return fromPhase === 'SINGLE' && (toPhase === 'NEWLYWED' || toPhase === 'YOUNG_FAMILY');
}

/**
 * Menyusun rencana pelestarian riwayat lama saat pengguna menikah:
 * - Tidak ada transaksi atau target lama yang dihapus.
 * - Seluruh dompet milik pengguna sendiri yang belum berstatus PERSONAL
 *   ditandai sebagai PERSONAL agar riwayat sebelum menikah tetap utuh & pribadi,
 *   sampai pengguna secara sadar memilih untuk berbagi atau membuat dompet SHARED baru.
 */
export function buildSingleToMarriedPreservationPlan(
  wallets: WalletRecord[],
  currentUserId?: string
): SingleToMarriedPreservationPlan {
  const activeOwnedWallets = wallets.filter((w) => {
    if (w.status !== 'ACTIVE') return false;
    if (!currentUserId || !w.owner_user_id) return true;
    return w.owner_user_id === currentUserId;
  });

  const alreadyPersonal = activeOwnedWallets.filter(
    (w) => normalizeWalletVisibility(w.visibility, w.ownership_type) === 'PERSONAL'
  );
  const walletsToMarkPersonal = activeOwnedWallets.filter(
    (w) => normalizeWalletVisibility(w.visibility, w.ownership_type) !== 'PERSONAL'
  );

  const summaryText =
    activeOwnedWallets.length === 0
      ? 'Riwayat transaksi dan target lamamu tetap utuh. Kamu bisa langsung membuat dompet Bersama baru bersama pasangan.'
      : `${activeOwnedWallets.length} dompet lamamu beserta seluruh transaksi sebelumnya akan tetap utuh dan disimpan sebagai Pribadi (PERSONAL) kecuali kamu ubah sendiri nanti.`;

  return {
    totalExistingWallets: activeOwnedWallets.length,
    alreadyPersonalCount: alreadyPersonal.length,
    walletsToMarkPersonal,
    keepsHistoryIntact: true,
    summaryText,
  };
}
