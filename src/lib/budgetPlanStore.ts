import { sanitizeFormulaCell } from './securitySanitizer.ts';
// Sakuruma v2.7 — Structured Budget Planning (RAB / Perencanaan Dana Multi-Kebutuhan)
// Terinspirasi dari format perencanaan dana (Kelompok Pos -> Rincian Item x Pelaksanaan x Qty x Harga Satuan -> Subtotal -> Total Dicairkan).

export interface BudgetPlanItem {
  id: string;
  name: string;
  schedule: string; // mis. "Januari - Juni", "Januari", "Bulanan", "Sekali Beli"
  qty: number;
  unitPrice: number;
  note?: string;
}

export interface BudgetPlanGroup {
  id: string;
  title: string; // mis. "DANA OPERASIONAL", "KONSUMSI", "SARPRAS & KESEHATAN"
  linkedCategoryKey?: string | null; // opsional: sinkron ke kategori anggaran bulanan Sakuruma
  items: BudgetPlanItem[];
}

export interface BudgetPlanState {
  planTitle: string;
  periodLabel: string; // mis. "Januari - Juni 2026"
  monthsSpan: number; // mis. 6 bulan (untuk estimasi rata-rata/bulan)
  groups: BudgetPlanGroup[];
  updatedAt: string;
}

export const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function toRoman(index: number): string {
  return ROMAN_NUMERALS[index] || String(index + 1);
}

export function calcItemTotal(item: Pick<BudgetPlanItem, 'qty' | 'unitPrice'>): number {
  const q = Number.isFinite(item.qty) ? Math.max(0, item.qty) : 0;
  const p = Number.isFinite(item.unitPrice) ? Math.max(0, Math.round(item.unitPrice)) : 0;
  return Math.round(q * p);
}

export function calcGroupSubtotal(group: Pick<BudgetPlanGroup, 'items'>): number {
  return group.items.reduce((sum, it) => sum + calcItemTotal(it), 0);
}

export function calcPlanGrandTotal(groups: BudgetPlanGroup[]): number {
  return groups.reduce((sum, g) => sum + calcGroupSubtotal(g), 0);
}

export function calcMonthlyAverage(groups: BudgetPlanGroup[], monthsSpan: number): number {
  const span = Math.max(1, Math.round(monthsSpan || 1));
  return Math.round(calcPlanGrandTotal(groups) / span);
}

export function buildHouseholdTemplate(): BudgetPlanState {
  return {
    planTitle: 'Perencanaan Dana Rumah Tangga',
    periodLabel: 'Januari - Juni',
    monthsSpan: 6,
    updatedAt: new Date().toISOString(),
    groups: [
      {
        id: 'grp_operasional',
        title: 'DANA OPERASIONAL RUMAH',
        linkedCategoryKey: 'tagihan_rumah',
        items: [
          { id: 'it_makan', name: 'Belanja dapur & uang makan', schedule: 'Januari - Juni', qty: 6, unitPrice: 3500000 },
          { id: 'it_air', name: 'Air isi ulang & gas dapur', schedule: 'Januari - Juni', qty: 6, unitPrice: 250000 },
          { id: 'it_listrik', name: 'Listrik & PDAM', schedule: 'Januari - Juni', qty: 6, unitPrice: 750000 },
          { id: 'it_wifi', name: 'Internet Wi-Fi rumah', schedule: 'Januari - Juni', qty: 6, unitPrice: 345000 },
        ],
      },
      {
        id: 'grp_keluarga',
        title: 'PENDIDIKAN & KEBUTUHAN KELUARGA',
        linkedCategoryKey: 'pendidikan_anak',
        items: [
          { id: 'it_spp', name: 'SPP / les rutin anak', schedule: 'Januari - Juni', qty: 6, unitPrice: 650000 },
          { id: 'it_saku', name: 'Uang saku & snack sekolah', schedule: 'Januari - Juni', qty: 6, unitPrice: 300000 },
        ],
      },
      {
        id: 'grp_sarpras',
        title: 'PERAWATAN, SARPRAS & KESEHATAN',
        linkedCategoryKey: 'kesehatan',
        items: [
          { id: 'it_maint', name: 'Perawatan rumah & kebersihan', schedule: 'Januari - Juni', qty: 6, unitPrice: 250000 },
          { id: 'it_kesehatan', name: 'Dana kesehatan & vitamin', schedule: 'Januari - Juni', qty: 6, unitPrice: 350000 },
          { id: 'it_perabot', name: 'Pengadaan perabot / elektronik rumah', schedule: 'Februari', qty: 1, unitPrice: 1500000 },
        ],
      },
    ],
  };
}

export function buildOperationalRabTemplate(): BudgetPlanState {
  return {
    planTitle: 'Rencana Anggaran Operasional & Sarpras',
    periodLabel: 'Januari - Juni',
    monthsSpan: 6,
    updatedAt: new Date().toISOString(),
    groups: [
      {
        id: 'rab_ops',
        title: 'DANA OPERASIONAL',
        linkedCategoryKey: 'tagihan_rumah',
        items: [
          { id: 'rab_1', name: 'Uang makan', schedule: 'Januari - Juni', qty: 6, unitPrice: 16632000 },
          { id: 'rab_2', name: 'Air isi ulang', schedule: 'Januari - Juni', qty: 6, unitPrice: 300000 },
          { id: 'rab_3', name: 'Listrik & Air', schedule: 'Januari - Juni', qty: 6, unitPrice: 2200000 },
          { id: 'rab_4', name: 'Wifi', schedule: 'Januari - Juni', qty: 6, unitPrice: 345000 },
        ],
      },
      {
        id: 'rab_konsumsi',
        title: 'KONSUMSI & TAMU',
        linkedCategoryKey: 'belanja_dapur',
        items: [
          { id: 'rab_5', name: 'Makan Siang', schedule: 'Januari - Juni', qty: 6, unitPrice: 240000 },
          { id: 'rab_6', name: 'Snack', schedule: 'Januari - Juni', qty: 6, unitPrice: 120000 },
        ],
      },
      {
        id: 'rab_sarpras',
        title: 'SARPRAS & KESEHATAN',
        linkedCategoryKey: 'kesehatan',
        items: [
          { id: 'rab_7', name: 'Maintenance & Kebersihan', schedule: 'Januari - Juni', qty: 6, unitPrice: 300000 },
          { id: 'rab_8', name: 'Dana Kesehatan', schedule: 'Januari - Juni', qty: 6, unitPrice: 500000 },
          { id: 'rab_9', name: 'Pengadaan TV Android', schedule: 'Januari', qty: 1, unitPrice: 6000000 },
          { id: 'rab_10', name: 'Pengadaan Kipas Jemuran & Gantungan Baju', schedule: 'Februari', qty: 1, unitPrice: 750000 },
          { id: 'rab_11', name: 'Pengadaan Rak Sendal & Rak Sepatu', schedule: 'Maret', qty: 1, unitPrice: 1000000 },
        ],
      },
    ],
  };
}

export function loadBudgetPlan(familyId?: string | null): BudgetPlanState {
  const key = `sakuruma_budget_plan_v27_${familyId || 'default'}`;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BudgetPlanState>;
      if (parsed && Array.isArray(parsed.groups)) {
        return {
          planTitle: parsed.planTitle || 'Perencanaan Dana Rumah Tangga',
          periodLabel: parsed.periodLabel || 'Januari - Juni',
          monthsSpan: Math.max(1, Number(parsed.monthsSpan) || 6),
          groups: parsed.groups,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return buildHouseholdTemplate();
}

export function saveBudgetPlan(state: BudgetPlanState, familyId?: string | null): void {
  const key = `sakuruma_budget_plan_v27_${familyId || 'default'}`;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }));
    }
  } catch {
    // ignore storage quota errors
  }
}

function escapeCsvCell(val: string | number): string {
  const str = sanitizeFormulaCell(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBudgetPlanToCsv(plan: BudgetPlanState): string {
  const rows: string[] = [];
  rows.push([plan.planTitle, `Periode: ${plan.periodLabel}`, '', '', '', ''].map(escapeCsvCell).join(','));
  rows.push(['No', 'Kebutuhan / Pos Anggaran', 'Pelaksanaan', 'Qty', 'Harga Satuan (Rp)', 'Total (Rp)'].map(escapeCsvCell).join(','));

  plan.groups.forEach((grp, gIdx) => {
    const roman = toRoman(gIdx);
    rows.push([roman, grp.title, '', '', '', ''].map(escapeCsvCell).join(','));
    grp.items.forEach((it) => {
      rows.push(
        ['', it.name, it.schedule, it.qty, it.unitPrice, calcItemTotal(it)].map(escapeCsvCell).join(',')
      );
    });
    rows.push(['', `Subtotal ${grp.title}`, '', '', '', calcGroupSubtotal(grp)].map(escapeCsvCell).join(','));
  });

  const grandTotal = calcPlanGrandTotal(plan.groups);
  rows.push(['', 'TOTAL YANG HARUS DISIAPKAN / DICAIRKAN', '', '', '', grandTotal].map(escapeCsvCell).join(','));
  rows.push(['', `Estimasi Rata-rata per Bulan (${plan.monthsSpan} bln)`, '', '', '', calcMonthlyAverage(plan.groups, plan.monthsSpan)].map(escapeCsvCell).join(','));

  // UTF-8 BOM so Microsoft Excel opens Indonesian characters cleanly
  return '\uFEFF' + rows.join('\n');
}

export type RabObligationKind = 'BILL' | 'GOAL_DEPOSIT' | 'SHARING';

export interface RabObligationUpsertPayload {
  kind: RabObligationKind;
  title: string;
  month_key: string;
  amount: number;
  due_day: number;
  is_paid: boolean;
  included_in_budget: boolean;
  category_key: string | null;
  note: string;
}

/**
 * TAHAP 6.2 — Infer jenis kewajiban TAHAP 2.1 (BILL / GOAL_DEPOSIT / SHARING) dari nama/kelompok RAB.
 * Tidak membuat skema kewajiban kedua; langsung memetakan ke struktur 2.1 (`obligation.upsert`).
 */
export function inferObligationKindFromRabText(text: string): RabObligationKind {
  const lower = String(text || '').toLowerCase();
  if (/(zakat|sedekah|infaq|infak|wakaf|orang tua|ortu|berbagi|donasi|santunan)/.test(lower)) {
    return 'SHARING';
  }
  if (/(tabung|target|dana darurat|dana pendidikan|investasi|setoran|sinking|qurban|haji|umroh)/.test(lower)) {
    return 'GOAL_DEPOSIT';
  }
  return 'BILL';
}

/**
 * TAHAP 6.2 — Konversi item RAB menjadi payload `obligation.upsert` (skema TAHAP 2.1)
 * agar otomatis terhitung sebagai kewajiban pada rumus `computeSafeToSpend`.
 */
export function buildObligationPayloadFromRabItem(
  item: BudgetPlanItem,
  group: Pick<BudgetPlanGroup, 'title' | 'linkedCategoryKey'>,
  monthKey: string,
  monthsSpan: number,
  kindOverride?: RabObligationKind
): RabObligationUpsertPayload {
  const span = Math.max(1, Math.round(monthsSpan || 1));
  const itemTotal = calcItemTotal(item);
  // Jika item berulang sebanyak `monthsSpan`, nominal bulanan adalah `unitPrice`.
  // Jika item insidental / qty berbeda, bagi rata terhadap rentang bulan rencana.
  const monthlyAmount =
    item.qty === span && item.unitPrice > 0
      ? Math.round(item.unitPrice)
      : Math.max(0, Math.round(itemTotal / span));

  const itemKind = inferObligationKindFromRabText(item.name);
  const kind =
    kindOverride || (itemKind !== 'BILL' ? itemKind : inferObligationKindFromRabText(group.title));
  const safeMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : new Date().toISOString().slice(0, 7);

  return {
    kind,
    title: item.name.trim().slice(0, 80) || 'Kewajiban RAB',
    month_key: safeMonth,
    amount: monthlyAmount,
    due_day: 25,
    is_paid: false,
    included_in_budget: true,
    category_key: group.linkedCategoryKey || null,
    note: `Sinkron dari RAB · ${group.title} (${item.schedule || 'Bulanan'})`,
  };
}

