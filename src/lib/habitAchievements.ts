/**
 * Sakuruma — Ringkasan Kebiasaan Nyata (Tanpa Rupiah) & Dampak Syiar Nyata (TAHAP 13.2 & 13.3)
 *
 * Seluruh angka dihitung murni dari catatan transaksi dan data Supabase nyata,
 * tidak pernah dikarang atau menampilkan nominal Rupiah pribadi.
 */

export interface HabitTransactionLike {
  occurred_at?: string | null;
  is_archived?: boolean | null;
}

export interface RealHabitSummary {
  txCountThisMonth: number;
  activeDaysThisMonth: number;
  longestStreakDays: number;
  ritualCompleted: boolean;
  habitStatusLabel: string;
}

function toDayKey(iso?: string | null): string | null {
  const raw = String(iso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return raw;
}

function dayKeyToEpochDays(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / (24 * 60 * 60 * 1000));
}

/**
 * Menghitung pencapaian kebiasaan nyata bulan ini tanpa satu pun nominal Rupiah (TAHAP 13.2).
 */
export function computeRealHabitSummary(
  transactions: readonly HabitTransactionLike[],
  ritualCompleted: boolean
): RealHabitSummary {
  const activeTxs = transactions.filter((tx) => !tx.is_archived);
  const uniqueDays = new Set<string>();
  for (const tx of activeTxs) {
    const key = toDayKey(tx.occurred_at);
    if (key) uniqueDays.add(key);
  }

  const sortedDays = Array.from(uniqueDays)
    .map(dayKeyToEpochDays)
    .sort((a, b) => a - b);

  let longestStreakDays = 0;
  let currentRun = 0;
  for (let i = 0; i < sortedDays.length; i++) {
    if (i === 0 || sortedDays[i] === sortedDays[i - 1] + 1) {
      currentRun += 1;
    } else {
      currentRun = 1;
    }
    if (currentRun > longestStreakDays) {
      longestStreakDays = currentRun;
    }
  }

  const activeDaysThisMonth = uniqueDays.size;
  const txCountThisMonth = activeTxs.length;

  let habitStatusLabel = 'Baru Memulai';
  if (activeDaysThisMonth >= 15 || longestStreakDays >= 7) {
    habitStatusLabel = 'Istiqamah Mencatat';
  } else if (activeDaysThisMonth >= 7 || longestStreakDays >= 3) {
    habitStatusLabel = 'Ritme Terjaga';
  } else if (activeDaysThisMonth >= 1) {
    habitStatusLabel = 'Langkah Pertama';
  }

  return {
    txCountThisMonth,
    activeDaysThisMonth,
    longestStreakDays,
    ritualCompleted,
    habitStatusLabel,
  };
}

/**
 * Kalimat hangat & jujur berdasarkan jumlah keluarga nyata yang terbantu lewat tautan pengguna (TAHAP 13.3).
 */
export function formatFamiliesHelpedSentence(count: number): string {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (safeCount > 0) {
    return `Sudah ada ${safeCount} keluarga terbantu lewat kamu.`;
  }
  return 'Belum ada keluarga yang bergabung lewat tautanmu — bagikan Starter Kit atau tautan Syiar kapan pun kamu siap.';
}
