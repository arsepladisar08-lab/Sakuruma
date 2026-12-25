/**
 * Sakuruma TAHAP 4.1 & 4.2 — Aturan Visibilitas Dompet (SHARED | TRANSPARENT | PERSONAL)
 * - Tidak mengubah atau merusak nilai `ownership_type` lama (default migrasi = SHARED).
 * - SHARED: pemilik & pasangan bisa melihat dan mencatat.
 * - TRANSPARENT: pasangan hanya melihat (read-only), tidak bisa mengubah/mencatat.
 * - PERSONAL: hanya pemilik yang bisa melihat rincian dompet, transaksi, draf, laporan, dan ekspor;
 *   pasangan hanya menerima ringkasan agregat `total alokasi` tanpa rincian dompet/transaksi.
 * - ANAK: tetap terisolasi hanya pada dompet miliknya sendiri (`owner_user_id === actorUserId`).
 */

import type {
  FamilyRole,
  InboxDraftRecord,
  OwnershipType,
  PartnerPersonalAllocationSummary,
  TransactionRecord,
  WalletRecord,
  WalletVisibility,
} from '../types/contract.ts';

export const WALLET_VISIBILITY_OPTIONS: ReadonlyArray<{
  value: WalletVisibility;
  label: string;
  badgeLabel: string;
  shortDesc: string;
  partnerDesc: string;
  icon: string;
}> = [
  {
    value: 'SHARED',
    label: 'Bersama Keluarga',
    badgeLabel: 'Bersama',
    shortDesc: 'Dikelola dan dicatat bersama pasangan.',
    partnerDesc: 'Pasangan dapat melihat saldo dan ikut mencatat transaksi.',
    icon: 'group',
  },
  {
    value: 'TRANSPARENT',
    label: 'Transparan (Pasangan Lihat Saja)',
    badgeLabel: 'Transparan',
    shortDesc: 'Dompet dikelola sendiri, pasangan tetap bisa memantau dengan tenang.',
    partnerDesc: 'Pasangan hanya dapat melihat saldo & riwayat (tidak bisa mengubah atau mencatat).',
    icon: 'visibility',
  },
  {
    value: 'PERSONAL',
    label: 'Pribadi (Privasi Penuh di Aplikasi)',
    badgeLabel: 'Pribadi',
    shortDesc: 'Rincian transaksi & saldo hanya tampil untuk Anda.',
    partnerDesc: 'Pasangan hanya melihat total alokasi gabungan, tanpa nama dompet atau rincian transaksi.',
    icon: 'lock',
  },
];

export function getWalletVisibilityMeta(visibility?: WalletVisibility | null) {
  const norm = normalizeWalletVisibility(visibility);
  return WALLET_VISIBILITY_OPTIONS.find((o) => o.value === norm) || WALLET_VISIBILITY_OPTIONS[0];
}

export const SHEETS_HONEST_PRIVACY_NOTE =
  'Catatan jujur: pada mode Google Sheets, pemilik akun Google Drive tetap dapat membuka dan melihat isi file Spreadsheet secara langsung.';

export function normalizeWalletVisibility(
  rawVisibility: unknown,
  fallbackOwnership?: unknown
): WalletVisibility {
  const up = String(rawVisibility || '').trim().toUpperCase();
  if (up === 'SHARED' || up === 'TRANSPARENT' || up === 'PERSONAL') {
    return up;
  }
  // Default migrasi idempoten = SHARED (tidak memutus dompet lama)
  void fallbackOwnership;
  return 'SHARED';
}

export function deriveOwnershipForVisibility(
  visibility: WalletVisibility,
  existingOwnership?: OwnershipType
): OwnershipType {
  if (existingOwnership) return existingOwnership;
  return visibility === 'SHARED' ? 'SHARED' : 'PERSONAL';
}

export interface WalletActorContext {
  userId: string;
  familyRole?: FamilyRole | string | null;
}

export function isChildActorRole(role?: FamilyRole | string | null): boolean {
  return String(role || '').toUpperCase() === 'ANAK';
}

export function canActorReadWallet(wallet: Pick<WalletRecord, 'owner_user_id' | 'visibility'>, actor: WalletActorContext): boolean {
  const isOwner = Boolean(wallet.owner_user_id && actor.userId && wallet.owner_user_id === actor.userId);
  if (isOwner) return true;
  if (isChildActorRole(actor.familyRole)) return false;

  const vis = normalizeWalletVisibility(wallet.visibility);
  return vis === 'SHARED' || vis === 'TRANSPARENT';
}

export function canActorWriteWallet(wallet: Pick<WalletRecord, 'owner_user_id' | 'visibility'>, actor: WalletActorContext): boolean {
  const isOwner = Boolean(wallet.owner_user_id && actor.userId && wallet.owner_user_id === actor.userId);
  if (isOwner) return true;
  if (isChildActorRole(actor.familyRole)) return false;

  const vis = normalizeWalletVisibility(wallet.visibility);
  return vis === 'SHARED';
}

/**
 * Menyaring daftar dompet untuk aktor tertentu sekaligus menandai `is_read_only`
 * pada dompet TRANSPARENT milik pasangan.
 */
export function filterVisibleWalletsForActor(
  wallets: readonly WalletRecord[],
  actor: WalletActorContext
): WalletRecord[] {
  const out: WalletRecord[] = [];
  for (const w of wallets) {
    const vis = normalizeWalletVisibility(w.visibility);
    if (!canActorReadWallet({ owner_user_id: w.owner_user_id, visibility: vis }, actor)) {
      continue;
    }
    const writable = canActorWriteWallet({ owner_user_id: w.owner_user_id, visibility: vis }, actor);
    out.push({
      ...w,
      visibility: vis,
      is_read_only: !writable,
    });
  }
  return out;
}

/**
 * Menghitung ringkasan agregat "total alokasi" untuk dompet PERSONAL milik anggota lain
 * (pasangan hanya melihat angka total alokasi, TANPA nama dompet atau rincian transaksi).
 */
export function computePartnerPersonalAllocation(
  allWallets: readonly WalletRecord[],
  allTransactions: readonly TransactionRecord[],
  actor: WalletActorContext,
  monthKey?: string
): PartnerPersonalAllocationSummary {
  if (isChildActorRole(actor.familyRole)) {
    return { wallet_count: 0, total_allocated_balance: 0, monthly_allocation_inflow: 0 };
  }

  const partnerPersonalWallets = allWallets.filter((w) => {
    if (w.status === 'ARCHIVED') return false;
    const vis = normalizeWalletVisibility(w.visibility);
    return vis === 'PERSONAL' && Boolean(w.owner_user_id) && w.owner_user_id !== actor.userId;
  });

  if (partnerPersonalWallets.length === 0) {
    return { wallet_count: 0, total_allocated_balance: 0, monthly_allocation_inflow: 0 };
  }

  const partnerPersonalIds = new Set(partnerPersonalWallets.map((w) => w.wallet_id));
  const totalAllocatedBalance = partnerPersonalWallets.reduce(
    (sum, w) => sum + Math.max(0, Math.round(Number(w.current_balance || 0))),
    0
  );

  // Total alokasi masuk bulan ini (transfer dari dompet lain ke dompet PERSONAL pasangan)
  let monthlyAllocationInflow = 0;
  for (const tx of allTransactions) {
    if (tx.is_archived) continue;
    if (monthKey && tx.month_key !== monthKey) continue;
    if (
      tx.tx_type === 'TRANSFER' &&
      tx.to_wallet_id &&
      partnerPersonalIds.has(tx.to_wallet_id) &&
      !partnerPersonalIds.has(tx.wallet_id)
    ) {
      monthlyAllocationInflow += Math.max(0, Math.round(Number(tx.amount || 0)));
    }
  }

  return {
    wallet_count: partnerPersonalWallets.length,
    total_allocated_balance: totalAllocatedBalance,
    monthly_allocation_inflow: monthlyAllocationInflow,
  };
}

/**
 * Menyaring transaksi berdasarkan hak baca dompet (berlaku untuk tx.list, ringkasan, laporan, dan ekspor).
 * - Transaksi pada dompet PERSONAL milik orang lain disembunyikan sepenuhnya.
 * - Transfer keluar dari dompet SHARED/TRANSPARENT ke dompet PERSONAL pasangan tetap tampil sebagai
 *   alokasi keluar dari dompet asal (tetapi `to_wallet_id` tidak membocorkan detail dompet pribadi).
 */
export function filterVisibleTransactionsForActor(
  transactions: readonly TransactionRecord[],
  allWallets: readonly WalletRecord[],
  actor: WalletActorContext
): TransactionRecord[] {
  const walletMap = new Map(allWallets.map((w) => [w.wallet_id, w]));
  const isChild = isChildActorRole(actor.familyRole);

  return transactions.filter((tx) => {
    if (isChild) {
      if (tx.created_by !== actor.userId) return false;
      const w = walletMap.get(tx.wallet_id);
      if (w && w.owner_user_id !== actor.userId) return false;
      return true;
    }

    const sourceWallet = walletMap.get(tx.wallet_id);
    if (sourceWallet) {
      if (!canActorReadWallet(sourceWallet, actor)) return false;
    } else if (tx.created_by && tx.created_by !== actor.userId) {
      // Jika dompet sumber tidak terbaca (mis. sudah disaring RLS), pastikan transaksi asing tidak bocor
      return false;
    }
    return true;
  });
}

/**
 * Menyaring InboxDrafts agar draf yang mengarah ke dompet PERSONAL orang lain tidak bocor.
 */
export function filterVisibleDraftsForActor(
  drafts: readonly InboxDraftRecord[],
  allWallets: readonly WalletRecord[],
  actor: WalletActorContext
): InboxDraftRecord[] {
  if (isChildActorRole(actor.familyRole)) return [];
  const walletMap = new Map(allWallets.map((w) => [w.wallet_id, w]));

  return drafts.filter((d) => {
    if (!d.detected_wallet_id) return true;
    const w = walletMap.get(d.detected_wallet_id);
    if (!w) return true;
    return canActorReadWallet(w, actor);
  });
}
