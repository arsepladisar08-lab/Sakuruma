import type {
  DashboardSummaryData,
  OwnershipType,
  TransactionRecord,
  TransactionType,
} from '../types/contract';
import { formatIdr } from './format.ts';

export type StitchTone = 'primary' | 'income' | 'warning' | 'expense' | 'neutral';

export interface CategoryVisualMeta {
  icon: string;
  tone: StitchTone;
}

/**
 * Pure circular index stepper for 3-layer stacked card decks
 * (Dashboard Goals, Wallets Deck, Target Deck, Family Card Deck).
 */
export function cycleDeckIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return ((current + delta) % length + length) % length;
}

export function getToneClasses(tone: StitchTone): string {
  switch (tone) {
    case 'income':
      return 'bg-pastel-sage text-pastel-sage-ink';
    case 'warning':
      return 'bg-pastel-butter text-pastel-butter-ink';
    case 'expense':
      return 'bg-pastel-blush text-pastel-blush-ink';
    case 'neutral':
      return 'bg-pastel-sky text-pastel-sky-ink';
    case 'primary':
    default:
      return 'bg-pastel-peach text-pastel-peach-ink';
  }
}

export function getCategoryMeta(
  categoryKey: string,
  txType?: TransactionType
): CategoryVisualMeta {
  const key = (categoryKey || '').toLowerCase();

  if (txType === 'INCOME' || key.includes('gaji') || key.includes('salary') || key.includes('pemasukan')) {
    if (key.includes('usaha') || key.includes('bisnis') || key.includes('proyek') || key.includes('sampingan')) {
      return { icon: 'storefront', tone: 'income' };
    }
    return { icon: 'payments', tone: 'income' };
  }
  if (txType === 'TRANSFER') {
    return { icon: 'swap_horiz', tone: 'neutral' };
  }
  if (txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL' || key.includes('tabung') || key.includes('goal')) {
    return { icon: 'savings', tone: 'primary' };
  }
  if (key.includes('dapur') || key.includes('belanja') || key.includes('grocer') || key.includes('pasar') || key.includes('makan_rumah')) {
    return { icon: 'shopping_basket', tone: 'primary' };
  }
  if (key.includes('listrik') || key.includes('tagihan') || key.includes('air') || key.includes('internet') || key.includes('util')) {
    return { icon: 'bolt', tone: 'warning' };
  }
  if (key.includes('kopi') || key.includes('luar') || key.includes('jajan') || key.includes('kafe') || key.includes('dining')) {
    return { icon: 'local_cafe', tone: 'primary' };
  }
  if (key.includes('transport') || key.includes('bensin') || key.includes('ojol') || key.includes('parkir')) {
    return { icon: 'directions_car', tone: 'neutral' };
  }
  if (key.includes('kesehatan') || key.includes('obat') || key.includes('dokter') || key.includes('health')) {
    return { icon: 'medical_services', tone: 'expense' };
  }
  if (key.includes('pendidikan') || key.includes('sekolah') || key.includes('buku') || key.includes('anak')) {
    return { icon: 'school', tone: 'warning' };
  }
  if (key.includes('rumah') || key.includes('sewa') || key.includes('cicilan')) {
    return { icon: 'home', tone: 'primary' };
  }
  if (key.includes('hiburan') || key.includes('libur') || key.includes('kencan')) {
    return { icon: 'celebration', tone: 'primary' };
  }
  return { icon: 'receipt_long', tone: 'primary' };
}

export function getGoalVisual(title: string, index: number): { icon: string; tone: StitchTone } {
  const t = (title || '').toLowerCase();
  if (t.includes('darurat') || t.includes('jaga') || t.includes('dana')) {
    return { icon: 'shield', tone: 'primary' };
  }
  if (t.includes('libur') || t.includes('jalan') || t.includes('travel') || t.includes('umrah') || t.includes('trip')) {
    return { icon: 'flight_takeoff', tone: 'income' };
  }
  if (t.includes('didik') || t.includes('sekolah') || t.includes('kuliah') || t.includes('anak')) {
    return { icon: 'school', tone: 'warning' };
  }
  if (t.includes('rumah') || t.includes('renov') || t.includes('properti')) {
    return { icon: 'home', tone: 'primary' };
  }
  const cycle: Array<{ icon: string; tone: StitchTone }> = [
    { icon: 'shield', tone: 'primary' },
    { icon: 'flight_takeoff', tone: 'income' },
    { icon: 'school', tone: 'warning' },
  ];
  return cycle[index % cycle.length];
}

export function getWalletVisual(
  name: string,
  ownershipType: OwnershipType
): { icon: string; tone: StitchTone } {
  const n = (name || '').toLowerCase();
  if (n.includes('darurat') || n.includes('tabungan') || n.includes('simpan')) {
    return { icon: 'shield', tone: 'income' };
  }
  if (n.includes('tunai') || n.includes('cash') || n.includes('kas')) {
    return { icon: 'payments', tone: 'warning' };
  }
  if (
    n.includes('wallet') ||
    n.includes('gopay') ||
    n.includes('ovo') ||
    n.includes('dana') ||
    n.includes('shopee') ||
    ownershipType === 'PERSONAL'
  ) {
    return { icon: 'smartphone', tone: 'neutral' };
  }
  return { icon: 'account_balance', tone: 'primary' };
}

export function formatFullIndonesianDate(date: Date = new Date()): string {
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatMonthNameOnly(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long' });
}

export function formatCompactIdr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const jt = (abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2).replace('.', ',').replace(/,0+$/, '');
    return `${sign}Rp ${jt} jt`;
  }
  if (abs >= 100_000) {
    const rb = Math.round(abs / 1_000);
    return `${sign}Rp ${rb} rb`;
  }
  return formatIdr(value);
}

export function getDailyAverage(totalSpent: number, monthKey: string, now: Date = new Date()): number {
  if (totalSpent <= 0) return 0;
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return Math.round(totalSpent / 30);
  const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
  const daysInMonth = new Date(y, m, 0).getDate();
  const divisor = isCurrentMonth ? Math.max(1, now.getDate()) : Math.max(1, daysInMonth);
  return Math.round(totalSpent / divisor);
}

export interface MonthlyReportCategoryRow {
  categoryKey: string;
  label: string;
  amount: number;
  percent: number;
}

export interface MonthlyReportMemberRow {
  name: string;
  amount: number;
  percent: number;
}

export interface MonthlyReportSummary {
  monthName: string;
  totalIncome: number;
  totalExpense: number;
  netAmount: number;
  topCategories: MonthlyReportCategoryRow[];
  memberSplits: MonthlyReportMemberRow[];
  copyText: string;
}

/**
 * Pure computation for the Stitch "Laporan Bulanan" modal using real
 * dashboard summary + transaction records (zero fabricated mock numbers).
 */
export function buildMonthlyReport(
  summary: DashboardSummaryData,
  transactions: TransactionRecord[],
  monthKey: string
): MonthlyReportSummary {
  const monthName = formatMonthNameOnly(monthKey);
  const totalIncome = summary.total_income;
  const totalExpense = summary.total_expense;
  const netAmount = totalIncome - totalExpense;

  // Prefer budget usage rows for category labels + spent amounts; fall back to expense transactions
  const categoryTotals = new Map<string, { label: string; amount: number }>();
  for (const b of summary.budgets) {
    if (b.spent_amount > 0) {
      categoryTotals.set(b.category_key, { label: b.label, amount: b.spent_amount });
    }
  }
  if (categoryTotals.size === 0) {
    for (const tx of transactions) {
      if (tx.tx_type !== 'EXPENSE' || tx.is_archived) continue;
      const prev = categoryTotals.get(tx.category_key);
      categoryTotals.set(tx.category_key, {
        label: prev?.label || tx.category_key,
        amount: (prev?.amount || 0) + tx.amount,
      });
    }
  }

  const catDenominator =
    totalExpense > 0
      ? totalExpense
      : Array.from(categoryTotals.values()).reduce((s, x) => s + x.amount, 0) || 1;

  const topCategories: MonthlyReportCategoryRow[] = Array.from(categoryTotals.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 3)
    .map(([categoryKey, item]) => ({
      categoryKey,
      label: item.label,
      amount: item.amount,
      percent: Math.min(100, Math.round((item.amount / catDenominator) * 100)),
    }));

  // Member expense splits from active expense transactions
  const memberTotals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.tx_type !== 'EXPENSE' || tx.is_archived) continue;
    const who = (tx.created_by_name || tx.created_by || 'Anggota').trim();
    memberTotals.set(who, (memberTotals.get(who) || 0) + tx.amount);
  }
  const memberDenom = Array.from(memberTotals.values()).reduce((s, n) => s + n, 0) || 1;
  const memberSplits: MonthlyReportMemberRow[] = Array.from(memberTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, amount]) => ({
      name,
      amount,
      percent: Math.round((amount / memberDenom) * 100),
    }));

  const copyText = `Laporan ${monthName} Sakuruma — Pemasukan: ${formatIdr(totalIncome)} | Pengeluaran: ${formatIdr(totalExpense)} | Tersisa: ${formatIdr(netAmount, { signed: true })}. Pelan-pelan, pasti sampai.`;

  return {
    monthName,
    totalIncome,
    totalExpense,
    netAmount,
    topCategories,
    memberSplits,
    copyText,
  };
}
