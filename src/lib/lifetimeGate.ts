import type { LicenseTier } from './lifetimeAndSyiar.ts';

/**
 * Konfigurasi adil gerbang fitur Sakuruma Serumah Lifetime + Masa Transisi (TAHAP 5.1).
 * Fitur inti (pencatatan transaksi, dompet, anggaran, Uang Aman) tetap GRATIS selamanya.
 */
export const FREE_DAILY_SCAN_LIMIT = 5;
export const LIFETIME_DAILY_SCAN_LIMIT = 30;
export const LIFETIME_GRACE_PERIOD_DAYS = 30;

export interface LifetimeAccessEvaluationInput {
  licenseTier?: LicenseTier | string | null;
  accountCreatedAt?: string | null;
  familyCreatedAt?: string | null;
  now?: Date;
  graceDays?: number;
  freeScanLimit?: number;
  lifetimeScanLimit?: number;
}

export interface LifetimeAccessEvaluation {
  licenseTier: LicenseTier;
  isLifetime: boolean;
  inGracePeriod: boolean;
  graceDaysRemaining: number;
  graceEndsAt: string | null;
  dailyScanLimit: number;
  canPrintA4Report: boolean;
  effectiveTier: 'LIFETIME' | 'GRACE_PERIOD' | 'FREE';
  tierLabel: string;
  graceBannerText: string | null;
}

export function normalizeLicenseTier(raw: unknown): LicenseTier {
  const up = String(raw || 'FREE').toUpperCase();
  if (up === 'LIFETIME_FOUNDER') return 'LIFETIME_FOUNDER';
  if (up === 'LIFETIME_SERUMAH') return 'LIFETIME_SERUMAH';
  return 'FREE';
}

/**
 * Mengevaluasi hak akses fitur berbiaya/premium (kuota scan AI lebih tinggi &
 * Cetak Laporan Bulanan A4) secara transparan dan ramah masa transisi.
 */
export function evaluateLifetimeAccess(
  input: LifetimeAccessEvaluationInput
): LifetimeAccessEvaluation {
  const tier = normalizeLicenseTier(input.licenseTier);
  const isLifetime = tier === 'LIFETIME_SERUMAH' || tier === 'LIFETIME_FOUNDER';
  const now = input.now || new Date();
  const graceDays = Math.max(0, Math.round(input.graceDays ?? LIFETIME_GRACE_PERIOD_DAYS));
  const freeScanLimit = Math.max(1, Math.round(input.freeScanLimit ?? FREE_DAILY_SCAN_LIMIT));
  const lifetimeScanLimit = Math.max(
    freeScanLimit,
    Math.round(input.lifetimeScanLimit ?? LIFETIME_DAILY_SCAN_LIMIT)
  );

  if (isLifetime) {
    return {
      licenseTier: tier,
      isLifetime: true,
      inGracePeriod: false,
      graceDaysRemaining: 0,
      graceEndsAt: null,
      dailyScanLimit: lifetimeScanLimit,
      canPrintA4Report: true,
      effectiveTier: 'LIFETIME',
      tierLabel: tier === 'LIFETIME_FOUNDER' ? 'Sakuruma Lifetime Founder' : 'Sakuruma Serumah Lifetime',
      graceBannerText: null,
    };
  }

  // Hitung masa transisi dari tanggal pendaftaran keluarga/akun (fallback: now agar pengguna baru tetap mendapat masa transisi)
  const anchorRaw = input.familyCreatedAt || input.accountCreatedAt || null;
  const anchorMs = anchorRaw ? Date.parse(anchorRaw) : Number.NaN;
  const effectiveAnchorMs = Number.isFinite(anchorMs) ? anchorMs : now.getTime();
  const graceEndsMs = effectiveAnchorMs + graceDays * 24 * 60 * 60 * 1000;
  const diffMs = graceEndsMs - now.getTime();
  const inGracePeriod = graceDays > 0 && diffMs > 0;
  const graceDaysRemaining = inGracePeriod ? Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000))) : 0;
  const graceEndsAt = graceDays > 0 ? new Date(graceEndsMs).toISOString() : null;

  if (inGracePeriod) {
    return {
      licenseTier: 'FREE',
      isLifetime: false,
      inGracePeriod: true,
      graceDaysRemaining,
      graceEndsAt,
      dailyScanLimit: lifetimeScanLimit,
      canPrintA4Report: true,
      effectiveTier: 'GRACE_PERIOD',
      tierLabel: `Sakuruma Dasar · Masa Transisi (${graceDaysRemaining} hari tersisa)`,
      graceBannerText: `Masa transisi ramah (${graceDaysRemaining} hari lagi): Anda masih menikmati ${lifetimeScanLimit} scan struk AI/hari & Cetak Laporan A4 penuh. Setelahnya, pencatatan inti, dompet, anggaran, dan Uang Aman tetap gratis selamanya.`,
    };
  }

  return {
    licenseTier: 'FREE',
    isLifetime: false,
    inGracePeriod: false,
    graceDaysRemaining: 0,
    graceEndsAt,
    dailyScanLimit: freeScanLimit,
    canPrintA4Report: false,
    effectiveTier: 'FREE',
    tierLabel: 'Sakuruma Dasar (Gratis Selamanya)',
    graceBannerText: null,
  };
}
