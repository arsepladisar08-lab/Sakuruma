export type GentleAlertSeverity = 'calm' | 'amber' | 'terracotta';

export interface GentleAlertStyle {
  severity: GentleAlertSeverity;
  wrapClass: string;
  badgeClass: string;
  badgeText: string;
  helperMessage: string;
}

/**
 * TAHAP 9.2 — Peringatan bernuansa amber/terakota dengan bahasa lembut & tidak menuding.
 */
export function getSafeToSpendAlertStyle(
  tone: 'AMAN' | 'WASPADA' | 'KETAT'
): GentleAlertStyle {
  if (tone === 'AMAN') {
    return {
      severity: 'calm',
      wrapClass:
        'border-pastel-sage-line bg-pastel-sage/45 dark:border-emerald-700/40 dark:bg-emerald-950/25',
      badgeClass: 'bg-pastel-sage text-pastel-sage-ink',
      badgeText: 'Ritme Tenang',
      helperMessage: 'Ruang gerak masih lega. Tetap jaga ritme pelan-pelan.',
    };
  }

  if (tone === 'WASPADA') {
    return {
      severity: 'amber',
      wrapClass:
        'border-pastel-butter-line bg-pastel-butter/60 dark:border-amber-700/45 dark:bg-amber-950/25',
      badgeClass: 'bg-pastel-butter text-pastel-butter-ink',
      badgeText: 'Mulai Atur Ritme',
      helperMessage:
        'Ruang belanja mulai menipis. Yuk utamakan kebutuhan pokok dulu hingga akhir bulan.',
    };
  }

  return {
    severity: 'terracotta',
    wrapClass:
      'border-pastel-peach-line bg-pastel-peach/55 dark:border-orange-700/45 dark:bg-orange-950/25',
    badgeClass: 'bg-pastel-peach text-pastel-peach-ink',
    badgeText: 'Perlu Diatur Pelan',
    helperMessage:
      'Pengeluaran mendekati batas aman bulan ini. Tidak apa-apa — coba tinjau ulang pos prioritas dengan tenang.',
  };
}

export function getOverBudgetGentleCopy(categoryName: string, ratioPercent: number): string {
  if (ratioPercent >= 100) {
    return `Pos ${categoryName} sudah melampaui rencana (${Math.round(ratioPercent)}%). Tidak perlu panik — bisa disesuaikan dari pos lain yang masih lega.`;
  }
  if (ratioPercent >= 85) {
    return `Pos ${categoryName} mendekati batas rencana (${Math.round(ratioPercent)}%). Mari pelankan ritme belanja di pos ini.`;
  }
  return `Pos ${categoryName} masih dalam ritme aman (${Math.round(ratioPercent)}%).`;
}
