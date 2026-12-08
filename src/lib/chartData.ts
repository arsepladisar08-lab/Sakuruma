import type { BudgetUsageRow, TransactionRecord, WalletRecord } from '../types/contract';

export interface CashflowPoint {
  day: number;
  label: string;
  income: number;
  expense: number;
}

export type PastelTone = 'sage' | 'blush' | 'sky' | 'lavender' | 'butter' | 'peach';

export interface DonutSegment {
  id: string;
  label: string;
  amount: number;
  percent: number;
  tone: PastelTone;
}

const DONUT_TONES: PastelTone[] = ['peach', 'sky', 'lavender', 'sage', 'butter', 'blush'];

const CATEGORY_FALLBACK_LABELS: Record<string, string> = {
  food: 'Makan & Minum',
  groceries: 'Belanja Dapur',
  bills: 'Tagihan & Utilitas',
  utilities: 'Tagihan & Utilitas',
  transport: 'Transportasi',
  health: 'Kesehatan',
  kids: 'Anak & Sekolah',
  education: 'Pendidikan',
  fun: 'Hiburan',
  shopping: 'Belanja',
  home: 'Rumah Tangga',
  other: 'Lainnya',
};

function formatCategoryLabel(key: string): string {
  const normalized = String(key || 'other').trim().toLowerCase();
  if (CATEGORY_FALLBACK_LABELS[normalized]) {
    return CATEGORY_FALLBACK_LABELS[normalized];
  }
  return normalized
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseDayOfMonth(dateStr: string): number {
  const m = String(dateStr || '').match(/^\d{4}-\d{2}-(\d{2})/);
  if (!m) return 1;
  const d = Number(m[1]);
  return Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1;
}

/**
 * Aggregates transactions into 6 concise 5-day intervals across the month
 * (1-5, 6-10, 11-15, 16-20, 21-25, 26-31) for clean, uncluttered area chart visualization.
 */
export function buildCashflowAreaSeries(
  transactions: TransactionRecord[],
  monthKey?: string
): CashflowPoint[] {
  const buckets: CashflowPoint[] = [
    { day: 5, label: '1–5', income: 0, expense: 0 },
    { day: 10, label: '6–10', income: 0, expense: 0 },
    { day: 15, label: '11–15', income: 0, expense: 0 },
    { day: 20, label: '16–20', income: 0, expense: 0 },
    { day: 25, label: '21–25', income: 0, expense: 0 },
    { day: 31, label: '26–31', income: 0, expense: 0 },
  ];

  for (const tx of transactions) {
    if (!tx || tx.is_archived) continue;
    if (monthKey) {
      const txMonth = tx.month_key || String(tx.occurred_at || '').slice(0, 7);
      if (txMonth && txMonth !== monthKey) continue;
    }
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const day = parseDayOfMonth(tx.occurred_at);
    const idx = Math.min(5, Math.floor((day - 1) / 5));
    if (tx.tx_type === 'INCOME') {
      buckets[idx].income += amt;
    } else if (tx.tx_type === 'EXPENSE') {
      buckets[idx].expense += amt;
    }
  }

  return buckets;
}

/**
 * Builds top-N + "Lainnya" donut chart segments from budget usage or expense transactions.
 */
export function buildCategoryDonutSegments(
  budgets: BudgetUsageRow[],
  transactions: TransactionRecord[],
  maxSlices = 5
): DonutSegment[] {
  const totals = new Map<string, { label: string; amount: number }>();

  for (const b of budgets) {
    const spent = Math.max(0, Number(b.spent_amount) || 0);
    if (spent > 0) {
      totals.set(b.category_key, {
        label: b.label || formatCategoryLabel(b.category_key),
        amount: spent,
      });
    }
  }

  if (totals.size === 0) {
    for (const tx of transactions) {
      if (!tx || tx.is_archived || tx.tx_type !== 'EXPENSE') continue;
      const amt = Math.max(0, Number(tx.amount) || 0);
      if (amt <= 0) continue;
      const key = tx.category_key || 'other';
      const existing = totals.get(key);
      if (existing) {
        existing.amount += amt;
      } else {
        totals.set(key, { label: formatCategoryLabel(key), amount: amt });
      }
    }
  }

  const sorted = Array.from(totals.entries())
    .map(([id, v]) => ({ id, label: v.label, amount: v.amount }))
    .sort((a, b) => b.amount - a.amount);

  const grandTotal = sorted.reduce((acc, s) => acc + s.amount, 0);
  if (grandTotal <= 0) return [];

  const limit = Math.max(1, maxSlices);
  const top = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((acc, s) => acc + s.amount, 0);
  if (rest > 0) {
    top.push({ id: '__others__', label: 'Lainnya', amount: rest });
  }

  return top.map((item, idx) => ({
    id: item.id,
    label: item.label,
    amount: item.amount,
    percent: Math.round((item.amount / grandTotal) * 100),
    tone: DONUT_TONES[idx % DONUT_TONES.length],
  }));
}

/**
 * Builds wallet balance share segments for the Wallets page donut chart.
 */
export function buildWalletShareSegments(wallets: WalletRecord[]): DonutSegment[] {
  const positive = wallets
    .filter((w) => w.status !== 'ARCHIVED' && (Number(w.current_balance) || 0) > 0)
    .sort((a, b) => (b.current_balance || 0) - (a.current_balance || 0));

  const grandTotal = positive.reduce((acc, w) => acc + (Number(w.current_balance) || 0), 0);
  if (grandTotal <= 0) return [];

  const top = positive.slice(0, 5);
  const rest = positive.slice(5).reduce((acc, w) => acc + (Number(w.current_balance) || 0), 0);

  const combined = top.map((w) => ({
    id: w.wallet_id,
    label: w.name,
    amount: Number(w.current_balance) || 0,
  }));
  if (rest > 0) {
    combined.push({ id: '__others__', label: 'Dompet Lainnya', amount: rest });
  }

  return combined.map((item, idx) => ({
    ...item,
    percent: Math.round((item.amount / grandTotal) * 100),
    tone: DONUT_TONES[idx % DONUT_TONES.length],
  }));
}
