import type { DashboardSummaryData, TransactionRecord } from '../types/contract';
import { formatIdr } from './format.ts';

export type CalmInsightTone = 'sage' | 'amber' | 'sky';

export interface CalmInsightItem {
  id: string;
  tone: CalmInsightTone;
  icon: string;
  title: string;
  message: string;
}

export interface CalmInsightInput {
  transactions: TransactionRecord[];
  budgets: DashboardSummaryData['budgets'];
  totalIncome: number;
  totalExpense: number;
  ritualDoneThisMonth: boolean;
  dayOfMonth?: number;
}

function formatCategoryKeyLabel(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Menghasilkan maksimal 3 wawasan tenang (non-judgmental / zero-guilt)
 * langsung dari data transaksi & anggaran bulan aktif di sisi klien.
 */
export function buildCalmInsights(input: CalmInsightInput): CalmInsightItem[] {
  const insights: CalmInsightItem[] = [];
  const todayDay = input.dayOfMonth ?? new Date().getDate();

  // 1. Deteksi pos anggaran mendekati batas (>= 80%) secara suportif
  const nearLimit = (input.budgets || [])
    .filter((b) => Number(b.monthly_limit || 0) > 0)
    .map((b) => {
      const limit = Number(b.monthly_limit || 0);
      const rawSpent =
        (b as { spent?: number; spent_amount?: number }).spent ??
        (b as { spent_amount?: number }).spent_amount ??
        0;
      const spent = Number(rawSpent || 0);
      const ratio = limit > 0 ? spent / limit : 0;
      const label =
        (b as { label?: string }).label || formatCategoryKeyLabel(b.category_key);
      return {
        category_key: b.category_key,
        label,
        ratio,
        remaining: Math.max(0, limit - spent),
      };
    })
    .filter((b) => b.ratio >= 0.8)
    .sort((a, b) => b.ratio - a.ratio)[0];

  if (nearLimit) {
    const pct = Math.round(nearLimit.ratio * 100);
    insights.push({
      id: `budget-${nearLimit.category_key}`,
      tone: 'amber',
      icon: 'notifications_active',
      title: `Pos ${nearLimit.label} di ${pct}%`,
      message:
        nearLimit.remaining > 0
          ? `Tersisa ${formatIdr(nearLimit.remaining)} untuk sisa bulan ini. Cukup perlambat ritme di pos ini agar tetap lega.`
          : `Batas bulan ini sudah tercapai—tidak apa-apa, jadikan catatan ringan untuk penyesuaian bulan depan.`,
    });
  }

  // 2. Deteksi "bocor halus" (pengeluaran kecil berulang >= 4x dengan rata-rata <= Rp 75.000)
  const expByCat = new Map<string, { label: string; count: number; total: number }>();
  for (const tx of input.transactions || []) {
    if (tx.tx_type !== 'EXPENSE' || tx.is_archived) continue;
    const key = tx.category_key || 'lainnya';
    const curr = expByCat.get(key) || {
      label: formatCategoryKeyLabel(key),
      count: 0,
      total: 0,
    };
    curr.count += 1;
    curr.total += Number(tx.amount || 0);
    expByCat.set(key, curr);
  }

  const microLeak = Array.from(expByCat.entries())
    .map(([key, v]) => ({ key, ...v, avg: v.count > 0 ? v.total / v.count : 0 }))
    .filter((x) => x.count >= 4 && x.avg > 0 && x.avg <= 75_000)
    .sort((a, b) => b.total - a.total)[0];

  if (microLeak) {
    insights.push({
      id: `micro-leak-${microLeak.key}`,
      tone: 'sky',
      icon: 'lightbulb',
      title: `Pola kecil di ${microLeak.label}`,
      message: `Tercatat ${microLeak.count}× transaksi ringan dengan total ${formatIdr(microLeak.total)}. Memisahkan pos jajan mingguan bisa membuatnya lebih terasa kendalinya.`,
    });
  }

  // 3. Pengingat lembut Ritual 10 Menit menjelang akhir bulan (tgl >= 25)
  if (todayDay >= 25 && !input.ritualDoneThisMonth) {
    insights.push({
      id: 'ritual-reminder',
      tone: 'sage',
      icon: 'self_improvement',
      title: 'Waktunya Ritual 10 Menit Bulan Ini',
      message:
        'Akhir bulan sudah dekat. Luangkan 10 menit tenang untuk mencatat hal yang disyukuri dan satu fokus bulan depan.',
    });
  }

  // 4. Apresiasi surplus sehat bila pemasukan > pengeluaran
  if (input.totalIncome > 0 && input.totalIncome > input.totalExpense && insights.length < 3) {
    const surplus = input.totalIncome - input.totalExpense;
    const rate = Math.round((surplus / input.totalIncome) * 100);
    if (rate >= 15) {
      insights.push({
        id: 'healthy-surplus',
        tone: 'sage',
        icon: 'spa',
        title: `Alhamdulillah, ruang lega ${rate}%`,
        message: `Ada selisih positif ${formatIdr(surplus)} bulan ini. Waktu yang pas untuk memperkuat Dana Darurat atau pos sedekah.`,
      });
    }
  }

  return insights.slice(0, 3);
}
