import type { ObligationKind } from '../types/contract';

export type PaydayBucketId =
  | 'zakat_sedekah'
  | 'tagihan'
  | 'dana_darurat_tujuan'
  | 'rumah'
  | 'jatah_pribadi';

export interface PaydayBucketConfig {
  id: PaydayBucketId;
  label: string;
  subtitle: string;
  icon: string;
  tone: 'sage' | 'butter' | 'sky' | 'peach' | 'lavender';
  defaultPercent: number;
  obligationKind?: ObligationKind;
  categoryKey: string;
}

/**
 * TAHAP 10.4 — Satu layar alokasi gaji:
 * 1. Zakat / Sedekah
 * 2. Tagihan
 * 3. Dana Darurat / Tujuan
 * 4. Rumah
 * 5. Jatah Pribadi
 */
export const PAYDAY_BUCKETS: readonly PaydayBucketConfig[] = [
  {
    id: 'zakat_sedekah',
    label: 'Zakat / Sedekah',
    subtitle: 'Zakat penghasilan, sedekah rutin, & bakti orang tua',
    icon: 'volunteer_activism',
    tone: 'sage',
    defaultPercent: 5,
    obligationKind: 'SHARING',
    categoryKey: 'sedekah_zakat',
  },
  {
    id: 'tagihan',
    label: 'Tagihan',
    subtitle: 'Listrik, air, internet, cicilan, & iuran wajib bulanan',
    icon: 'receipt_long',
    tone: 'butter',
    defaultPercent: 25,
    obligationKind: 'BILL',
    categoryKey: 'tagihan_utilitas',
  },
  {
    id: 'dana_darurat_tujuan',
    label: 'Dana Darurat / Tujuan',
    subtitle: 'Bantalan aman, sinking fund tahunan, & target keluarga',
    icon: 'savings',
    tone: 'sky',
    defaultPercent: 20,
    obligationKind: 'GOAL_DEPOSIT',
    categoryKey: 'tabungan_darurat',
  },
  {
    id: 'rumah',
    label: 'Rumah',
    subtitle: 'Belanja dapur, kebutuhan pokok, transport, & anak',
    icon: 'home',
    tone: 'peach',
    defaultPercent: 35,
    categoryKey: 'kebutuhan_rumah',
  },
  {
    id: 'jatah_pribadi',
    label: 'Jatah Pribadi',
    subtitle: 'Ruang jajan, hobi, & kebutuhan pribadi tanpa rasa bersalah',
    icon: 'person',
    tone: 'lavender',
    defaultPercent: 15,
    categoryKey: 'pribadi_hobi',
  },
];

export type PaydayPercentMap = Record<PaydayBucketId, number>;

export const DEFAULT_PAYDAY_PERCENTS: PaydayPercentMap = {
  zakat_sedekah: 5,
  tagihan: 25,
  dana_darurat_tujuan: 20,
  rumah: 35,
  jatah_pribadi: 15,
};

export interface PaydayAllocationRow {
  bucket: PaydayBucketConfig;
  percent: number;
  amountIdr: number;
}

export interface PaydayAllocationResult {
  salaryIdr: number;
  totalPercent: number;
  isExactHundred: boolean;
  allocatedTotalIdr: number;
  unallocatedIdr: number;
  rows: PaydayAllocationRow[];
}

export function computePaydayAllocation(
  salaryIdr: number,
  percents: PaydayPercentMap = DEFAULT_PAYDAY_PERCENTS
): PaydayAllocationResult {
  const safeSalary = Math.max(0, Math.round(Number.isFinite(salaryIdr) ? salaryIdr : 0));
  const sanitized = PAYDAY_BUCKETS.map((bucket) => {
    const raw = Number(percents[bucket.id] ?? bucket.defaultPercent);
    const pct = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
    return { bucket, pct };
  });

  const totalPercent = sanitized.reduce((sum, r) => sum + r.pct, 0);
  const rows: PaydayAllocationRow[] = sanitized.map(({ bucket, pct }) => ({
    bucket,
    percent: pct,
    amountIdr: Math.floor((safeSalary * pct) / 100),
  }));

  // Ketika total persentase tepat 100%, selisih pembulatan (maks 4 rupiah) dialokasikan ke pos terbesar agar jumlah persis 100% gaji.
  if (totalPercent === 100 && safeSalary > 0) {
    const sumNow = rows.reduce((sum, r) => sum + r.amountIdr, 0);
    const diff = safeSalary - sumNow;
    if (diff !== 0) {
      let largestIdx = 0;
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].percent > rows[largestIdx].percent) largestIdx = i;
      }
      rows[largestIdx] = {
        ...rows[largestIdx],
        amountIdr: Math.max(0, rows[largestIdx].amountIdr + diff),
      };
    }
  }

  const allocatedTotalIdr = rows.reduce((sum, r) => sum + r.amountIdr, 0);
  const unallocatedIdr = safeSalary - allocatedTotalIdr;

  return {
    salaryIdr: safeSalary,
    totalPercent,
    isExactHundred: totalPercent === 100,
    allocatedTotalIdr,
    unallocatedIdr,
    rows,
  };
}

export interface PaydayObligationPayload {
  obligation_id: string;
  month_key: string;
  kind: ObligationKind;
  title: string;
  category_key: string;
  amount: number;
  due_day: number;
  is_paid: false;
  included_in_budget: boolean;
  note: string;
}

/**
 * Mengubah 3 pos kewajiban utama dari hasil Alokasi Gaji menjadi payload
 * obligation.upsert (skema TAHAP 2.1) agar bekerja konsisten di mode Trial & Sheets
 * dan langsung memperbarui rumus Uang Aman Hari Ini.
 */
export function buildPaydayObligationPayloads(
  monthKey: string,
  allocation: PaydayAllocationResult
): PaydayObligationPayload[] {
  const safeMonth = monthKey.replace(/[^0-9-]/g, '') || 'current';
  const payloads: PaydayObligationPayload[] = [];

  for (const row of allocation.rows) {
    if (!row.bucket.obligationKind || row.amountIdr <= 0) continue;
    payloads.push({
      obligation_id: `obl_payday_${safeMonth}_${row.bucket.id}`,
      month_key: monthKey,
      kind: row.bucket.obligationKind,
      title: `Alokasi Gaji: ${row.bucket.label}`,
      category_key: row.bucket.categoryKey,
      amount: row.amountIdr,
      due_day: row.bucket.id === 'zakat_sedekah' ? 5 : row.bucket.id === 'tagihan' ? 10 : 15,
      is_paid: false,
      included_in_budget: true,
      note: `Dibuat dari Satu Layar Alokasi Gaji (${row.percent}% dari Rp ${allocation.salaryIdr.toLocaleString('id-ID')}).`,
    });
  }

  return payloads;
}
