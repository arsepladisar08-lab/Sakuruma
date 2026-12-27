import type { LicenseTier } from './lifetimeAndSyiar.ts';

/**
 * Konfigurasi adil gerbang fitur Sakuruma Serumah Lifetime + Masa Transisi (TAHAP 5.1 & Audit Fix #5).
 * Fitur inti (pencatatan transaksi, dompet, anggaran, Uang Aman) tetap GRATIS selamanya.
 *
 * Tanggal jangkar masa transisi dihitung dari tanggal TERBARU antara `families.created_at`
 * dan `LIFETIME_RESTRICTION_START_AT` (identik dengan sisi server PostgreSQL & Edge Function)
 * agar pengguna lama tetap menerima masa transisi penuh sejak pembatasan mulai berlaku.
 */
export const FREE_DAILY_SCAN_LIMIT = 5;
export const LIFETIME_DAILY_SCAN_LIMIT = 30;
export const LIFETIME_GRACE_PERIOD_DAYS = 30;
export const DEFAULT_LIFETIME_RESTRICTION_START_AT = '2026-12-25T00:00:00+07:00';

/**
 * P3 (v3.1.15): Kuota cicipan gratis Catat Suara AI ("Magic Taste") untuk pengguna Free
 * agar bisa merasakan sendiri kemudahan Speech-to-Text + Gemini AI sebelum memutuskan upgrade.
 */
export const VOICE_TASTE_MAX_TRIES = 3;
export const VOICE_TASTE_STORAGE_PREFIX = 'sakuruma_voice_taste_count_v1';

export function getVoiceTasteStorageKey(scopeId?: string | null): string {
  const clean = String(scopeId || 'guest').trim() || 'guest';
  return `${VOICE_TASTE_STORAGE_PREFIX}:${clean}`;
}

export function getVoiceTasteUsageCount(scopeId?: string | null): number {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return 0;
  }
  try {
    const raw = window.localStorage.getItem(getVoiceTasteStorageKey(scopeId));
    const parsed = Number.parseInt(String(raw || '0'), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(VOICE_TASTE_MAX_TRIES, parsed);
  } catch {
    return 0;
  }
}

export function incrementVoiceTasteUsage(scopeId?: string | null): number {
  const next = Math.min(VOICE_TASTE_MAX_TRIES, getVoiceTasteUsageCount(scopeId) + 1);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(getVoiceTasteStorageKey(scopeId), String(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getRemainingVoiceTasteTries(
  scopeId?: string | null,
  usedOverride?: number
): number {
  const used =
    typeof usedOverride === 'number' && Number.isFinite(usedOverride)
      ? Math.max(0, Math.floor(usedOverride))
      : getVoiceTasteUsageCount(scopeId);
  return Math.max(0, VOICE_TASTE_MAX_TRIES - used);
}

export function canTriggerVoiceEntry(
  canUseVoicePaid: boolean,
  remainingTasteTries: number
): boolean {
  return Boolean(canUseVoicePaid) || remainingTasteTries > 0;
}

export function resolveLifetimeRestrictionStartAt(override?: string | null): string {
  const explicit = String(override || '').trim();
  if (explicit && Number.isFinite(Date.parse(explicit))) {
    return explicit;
  }
  const envVal = (
    (typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined'
      ? (import.meta.env as Record<string, string | undefined>).VITE_LIFETIME_RESTRICTION_START_AT
      : '') || ''
  ).trim();
  if (envVal && Number.isFinite(Date.parse(envVal))) {
    return envVal;
  }
  return DEFAULT_LIFETIME_RESTRICTION_START_AT;
}

export interface LifetimeAccessEvaluationInput {
  licenseTier?: LicenseTier | string | null;
  accountCreatedAt?: string | null;
  familyCreatedAt?: string | null;
  restrictionStartAt?: string | null;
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
  graceAnchorAt: string | null;
  restrictionStartAt: string;
  dailyScanLimit: number;
  canPrintA4Report: boolean;
  /** Hubungkan Google Drive Otomatis (1-Klik OAuth) khusus Paket Berbayar */
  canUseAutoDriveConnect: boolean;
  /** Catat Cepat Suara (Speech-to-Text + Gemini AI) khusus Paket Berbayar */
  canUseVoiceQuickEntry: boolean;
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
 *
 * Rumus jangkar masa transisi (identik dengan RPC `resolve_and_consume_receipt_scan_quota`):
 *   anchor = max(families.created_at || accountCreatedAt || now, restrictionStartAt)
 *   graceEndsAt = anchor + graceDays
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
  const restrictionStartAt = resolveLifetimeRestrictionStartAt(input.restrictionStartAt);
  const restrictionStartMs = Date.parse(restrictionStartAt);

  if (isLifetime) {
    return {
      licenseTier: tier,
      isLifetime: true,
      inGracePeriod: false,
      graceDaysRemaining: 0,
      graceEndsAt: null,
      graceAnchorAt: null,
      restrictionStartAt,
      dailyScanLimit: lifetimeScanLimit,
      canPrintA4Report: true,
      canUseAutoDriveConnect: true,
      canUseVoiceQuickEntry: true,
      effectiveTier: 'LIFETIME',
      tierLabel: tier === 'LIFETIME_FOUNDER' ? 'Sakuruma Lifetime Founder' : 'Sakuruma Serumah Lifetime',
      graceBannerText: null,
    };
  }

  // Hitung masa transisi dari tanggal TERBARU antara families.created_at (fallback account/now)
  // dan tanggal mulai pembatasan (restrictionStartAt) agar selaras dengan server.
  const createdRaw = input.familyCreatedAt || input.accountCreatedAt || null;
  const createdMs = createdRaw ? Date.parse(createdRaw) : Number.NaN;
  const effectiveCreatedMs = Number.isFinite(createdMs) ? createdMs : now.getTime();
  const effectiveAnchorMs = Number.isFinite(restrictionStartMs)
    ? Math.max(effectiveCreatedMs, restrictionStartMs)
    : effectiveCreatedMs;

  const graceEndsMs = effectiveAnchorMs + graceDays * 24 * 60 * 60 * 1000;
  const diffMs = graceEndsMs - now.getTime();
  const inGracePeriod = graceDays > 0 && diffMs > 0;
  const graceDaysRemaining = inGracePeriod ? Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000))) : 0;
  const graceEndsAt = graceDays > 0 ? new Date(graceEndsMs).toISOString() : null;
  const graceAnchorAt = new Date(effectiveAnchorMs).toISOString();

  if (inGracePeriod) {
    return {
      licenseTier: 'FREE',
      isLifetime: false,
      inGracePeriod: true,
      graceDaysRemaining,
      graceEndsAt,
      graceAnchorAt,
      restrictionStartAt,
      dailyScanLimit: lifetimeScanLimit,
      canPrintA4Report: true,
      canUseAutoDriveConnect: false,
      canUseVoiceQuickEntry: false,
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
    graceAnchorAt,
    restrictionStartAt,
    dailyScanLimit: freeScanLimit,
    canPrintA4Report: false,
    canUseAutoDriveConnect: false,
    canUseVoiceQuickEntry: false,
    effectiveTier: 'FREE',
    tierLabel: 'Sakuruma Dasar (Gratis Selamanya)',
    graceBannerText: null,
  };
}
