import type { LifePhase } from './journeyStore';

export const DEFAULT_GOLD_PRICE_PER_GRAM_IDR = 1_500_000;
export const NISAB_GOLD_GRAMS = 85;
export const ZAKAT_RATE = 0.025;

export interface ZakatPenghasilanInput {
  monthlyIncomeIdr: number;
  otherMonthlyIncomeIdr?: number;
  monthlyBasicNeedsIdr?: number;
  goldPricePerGramIdr?: number;
  useNetBasis?: boolean;
}

export interface ZakatPenghasilanResult {
  monthlyBaseIdr: number;
  monthlyNisabIdr: number;
  isWajib: boolean;
  monthlyZakatIdr: number;
  yearlyZakatIdr: number;
  shortfallToNisabIdr: number;
}

export interface ZakatMaalInput {
  totalSavingsAndCashIdr: number;
  goldOrInvestmentsIdr?: number;
  shortTermDebtIdr?: number;
  goldPricePerGramIdr?: number;
}

export interface ZakatMaalResult {
  netZakatableWealthIdr: number;
  yearlyNisabIdr: number;
  isWajib: boolean;
  yearlyZakatIdr: number;
  shortfallToNisabIdr: number;
}

export interface EmergencyFundRecommendation {
  multiplierMonths: number;
  targetAmountIdr: number;
  label: string;
  rationale: string;
}

/**
 * Menghitung Zakat Penghasilan (2,5%) berdasarkan nisab 85 gram emas / 12 bulan.
 * Pengguna dapat mengubah harga emas per gram mengikuti harga hari ini.
 */
export function computeZakatPenghasilan(input: ZakatPenghasilanInput): ZakatPenghasilanResult {
  const goldPrice = Math.max(100_000, Math.round(input.goldPricePerGramIdr || DEFAULT_GOLD_PRICE_PER_GRAM_IDR));
  const gross = Math.max(0, Math.round(input.monthlyIncomeIdr || 0)) + Math.max(0, Math.round(input.otherMonthlyIncomeIdr || 0));
  const needs = input.useNetBasis ? Math.max(0, Math.round(input.monthlyBasicNeedsIdr || 0)) : 0;
  const monthlyBaseIdr = Math.max(0, gross - needs);
  const monthlyNisabIdr = Math.round((NISAB_GOLD_GRAMS * goldPrice) / 12);
  const isWajib = monthlyBaseIdr >= monthlyNisabIdr;
  const monthlyZakatIdr = isWajib ? Math.round(monthlyBaseIdr * ZAKAT_RATE) : 0;

  return {
    monthlyBaseIdr,
    monthlyNisabIdr,
    isWajib,
    monthlyZakatIdr,
    yearlyZakatIdr: monthlyZakatIdr * 12,
    shortfallToNisabIdr: isWajib ? 0 : Math.max(0, monthlyNisabIdr - monthlyBaseIdr),
  };
}

/**
 * Menghitung Zakat Maal (2,5%) atas harta simpanan yang mencapai haul 1 tahun
 * dan melebihi nisab 85 gram emas.
 */
export function computeZakatMaal(input: ZakatMaalInput): ZakatMaalResult {
  const goldPrice = Math.max(100_000, Math.round(input.goldPricePerGramIdr || DEFAULT_GOLD_PRICE_PER_GRAM_IDR));
  const grossAssets =
    Math.max(0, Math.round(input.totalSavingsAndCashIdr || 0)) +
    Math.max(0, Math.round(input.goldOrInvestmentsIdr || 0));
  const debt = Math.max(0, Math.round(input.shortTermDebtIdr || 0));
  const netZakatableWealthIdr = Math.max(0, grossAssets - debt);
  const yearlyNisabIdr = NISAB_GOLD_GRAMS * goldPrice;
  const isWajib = netZakatableWealthIdr >= yearlyNisabIdr;
  const yearlyZakatIdr = isWajib ? Math.round(netZakatableWealthIdr * ZAKAT_RATE) : 0;

  return {
    netZakatableWealthIdr,
    yearlyNisabIdr,
    isWajib,
    yearlyZakatIdr,
    shortfallToNisabIdr: isWajib ? 0 : Math.max(0, yearlyNisabIdr - netZakatableWealthIdr),
  };
}

/**
 * Menghitung rekomendasi target Dana Darurat sesuai fase hidup pengguna.
 */
export function computeEmergencyFundTarget(
  monthlyExpenseIdr: number,
  lifePhase: LifePhase
): EmergencyFundRecommendation {
  const cleanMonthly = Math.max(0, Math.round(monthlyExpenseIdr || 0));
  switch (lifePhase) {
    case 'SINGLE':
      return {
        multiplierMonths: 6,
        targetAmountIdr: cleanMonthly * 6,
        label: '6× Pengeluaran Bulanan',
        rationale: 'Standar aman untuk individu mandiri menghadapi masa transisi kerja atau kebutuhan mendadak.',
      };
    case 'NEWLYWED':
      return {
        multiplierMonths: 6,
        targetAmountIdr: cleanMonthly * 6,
        label: '6× Pengeluaran Bulanan',
        rationale: 'Fondasi tenang bagi pasangan baru menikah sebelum memasuki fase kehadiran buah hati.',
      };
    case 'YOUNG_FAMILY':
      return {
        multiplierMonths: 9,
        targetAmountIdr: cleanMonthly * 9,
        label: '9× Pengeluaran Bulanan',
        rationale: 'Bantalan lebih lega untuk keluarga muda dengan tanggungan anak dan pos rutin rumah tangga.',
      };
    case 'PRIVACY_FIRST':
    default:
      return {
        multiplierMonths: 9,
        targetAmountIdr: cleanMonthly * 9,
        label: '9× Pengeluaran Bulanan',
        rationale: 'Cadangan konservatif untuk menjaga kedaulatan dan ketenangan finansial keluarga.',
      };
  }
}
