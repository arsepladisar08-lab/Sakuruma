/**
 * Sakuruma TAHAP 4.1 — Server-side Wallet Visibility Guard untuk google-drive-proxy
 * Nilai visibility: SHARED | TRANSPARENT | PERSONAL (default migrasi = SHARED, ownership_type lama tetap utuh).
 * - SHARED: pemilik & pasangan baca + tulis
 * - TRANSPARENT: pasangan baca saja (read-only), tidak bisa ubah/catat
 * - PERSONAL: rincian dompet, transaksi, draf, & ringkasan hanya untuk pemilik;
 *   pasangan hanya melihat ringkasan agregat `partner_personal_allocation`.
 */

export type DriveWalletVisibility = 'SHARED' | 'TRANSPARENT' | 'PERSONAL';

export interface DriveWalletItem {
  wallet_id: string;
  name: string;
  ownership_type: 'SHARED' | 'PERSONAL';
  visibility: DriveWalletVisibility;
  is_read_only?: boolean;
  owner_user_id: string;
  currency: 'IDR';
  initial_balance: number;
  current_balance: number;
  status: 'ACTIVE' | 'ARCHIVED';
  created_at: string;
  updated_at: string;
}

export interface DriveTxItem {
  tx_id: string;
  idempotency_key: string;
  tx_type: string;
  wallet_id: string;
  to_wallet_id: string | null;
  goal_id: string | null;
  category_key: string;
  amount: number;
  occurred_at: string;
  month_key: string;
  note: string;
  receipt_file_id: string | null;
  receipt_url: string | null;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  is_archived: boolean;
  archived_at: string | null;
  archived_by: null;
}

export interface DrivePartnerAllocation {
  wallet_count: number;
  total_allocated_balance: number;
  monthly_allocation_inflow: number;
}

export function normalizeDriveVisibility(raw: unknown): DriveWalletVisibility {
  const up = String(raw || '').trim().toUpperCase();
  if (up === 'SHARED' || up === 'TRANSPARENT' || up === 'PERSONAL') return up;
  return 'SHARED';
}

export function canDriveActorReadWallet(
  w: Pick<DriveWalletItem, 'owner_user_id' | 'visibility'>,
  uid: string,
  isChild: boolean
): boolean {
  if (w.owner_user_id === uid) return true;
  if (isChild) return false;
  return w.visibility === 'SHARED' || w.visibility === 'TRANSPARENT';
}

export function canDriveActorWriteWallet(
  w: Pick<DriveWalletItem, 'owner_user_id' | 'visibility'>,
  uid: string,
  isChild: boolean
): boolean {
  if (w.owner_user_id === uid) return true;
  if (isChild) return false;
  return w.visibility === 'SHARED';
}

export function filterDriveWalletsForActor(
  allWallets: DriveWalletItem[],
  uid: string,
  isChild: boolean
): DriveWalletItem[] {
  const out: DriveWalletItem[] = [];
  for (const w of allWallets) {
    if (!canDriveActorReadWallet(w, uid, isChild)) continue;
    out.push({
      ...w,
      is_read_only: !canDriveActorWriteWallet(w, uid, isChild),
    });
  }
  return out;
}

export function filterDriveTransactionsForActor(
  allTransactions: DriveTxItem[],
  allWallets: DriveWalletItem[],
  uid: string,
  isChild: boolean
): DriveTxItem[] {
  const walletMap = new Map(allWallets.map((w) => [w.wallet_id, w]));
  return allTransactions.filter((tx) => {
    if (isChild) {
      if (tx.created_by !== uid) return false;
      const w = walletMap.get(tx.wallet_id);
      if (w && w.owner_user_id !== uid) return false;
      return true;
    }
    const sourceWallet = walletMap.get(tx.wallet_id);
    if (sourceWallet) {
      return canDriveActorReadWallet(sourceWallet, uid, false);
    }
    return tx.created_by === uid;
  });
}

export function computeDrivePartnerPersonalAllocation(
  allWallets: DriveWalletItem[],
  allTransactions: DriveTxItem[],
  uid: string,
  isChild: boolean,
  monthKey?: string
): DrivePartnerAllocation {
  if (isChild) {
    return { wallet_count: 0, total_allocated_balance: 0, monthly_allocation_inflow: 0 };
  }
  const partnerPersonal = allWallets.filter(
    (w) => w.status !== 'ARCHIVED' && w.visibility === 'PERSONAL' && w.owner_user_id && w.owner_user_id !== uid
  );
  if (partnerPersonal.length === 0) {
    return { wallet_count: 0, total_allocated_balance: 0, monthly_allocation_inflow: 0 };
  }
  const ids = new Set(partnerPersonal.map((w) => w.wallet_id));
  const totalAllocatedBalance = partnerPersonal.reduce(
    (sum, w) => sum + Math.max(0, Math.round(Number(w.current_balance || 0))),
    0
  );
  let monthlyInflow = 0;
  for (const tx of allTransactions) {
    if (tx.is_archived) continue;
    if (monthKey && tx.month_key !== monthKey) continue;
    if (
      tx.tx_type === 'TRANSFER' &&
      tx.to_wallet_id &&
      ids.has(tx.to_wallet_id) &&
      !ids.has(tx.wallet_id)
    ) {
      monthlyInflow += Math.max(0, Math.round(Number(tx.amount || 0)));
    }
  }
  return {
    wallet_count: partnerPersonal.length,
    total_allocated_balance: totalAllocatedBalance,
    monthly_allocation_inflow: monthlyInflow,
  };
}
