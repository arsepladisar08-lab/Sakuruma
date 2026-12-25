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

export const NISAB_REFERENCE_SOURCE =
  'Acuan: Fatwa MUI No. 3 Tahun 2003 & SK Ketua BAZNAS — nisab zakat penghasilan setara 85 gram emas per tahun (dibagi 12 untuk acuan bulanan), kadar 2,5%. Harga emas acuan bisa Anda sesuaikan kapan saja.';

export interface PostIncomeBerkahOption {
  id: 'ZAKAT' | 'SEDEKAH' | 'BAKTI_ORANG_TUA';
  title: string;
  suggestedAmountIdr: number;
  categoryKey: string;
  defaultNote: string;
  helperText: string;
  isObligatoryHint: boolean;
}

export interface PostIncomeBerkahOffer {
  incomeAmountIdr: number;
  monthlyIncomeBasisIdr: number;
  goldPricePerGramIdr: number;
  nisabGoldGrams: number;
  yearlyNisabIdr: number;
  monthlyNisabIdr: number;
  isAboveMonthlyNisab: boolean;
  nisabFormulaText: string;
  sourceCitation: string;
  options: PostIncomeBerkahOption[];
}

/**
 * Menyusun tawaran opsional yang lembut setelah pengguna mencatat pemasukan
 * untuk menyisihkan zakat penghasilan, sedekah/infaq, atau bakti orang tua,
 * lengkap dengan acuan nisab dan sumber hitungannya secara transparan (TAHAP 2.4).
 */
export function buildPostIncomeBerkahOffer(input: {
  incomeAmountIdr: number;
  monthlyTotalIncomeIdr?: number;
  goldPricePerGramIdr?: number;
}): PostIncomeBerkahOffer {
  const incomeAmountIdr = Math.max(0, Math.round(Number(input.incomeAmountIdr || 0)));
  const monthlyIncomeBasisIdr = Math.max(
    incomeAmountIdr,
    Math.round(Number(input.monthlyTotalIncomeIdr || 0))
  );
  const goldPricePerGramIdr = Math.max(
    100_000,
    Math.round(Number(input.goldPricePerGramIdr || DEFAULT_GOLD_PRICE_PER_GRAM_IDR))
  );

  const yearlyNisabIdr = NISAB_GOLD_GRAMS * goldPricePerGramIdr;
  const monthlyNisabIdr = Math.round(yearlyNisabIdr / 12);
  const isAboveMonthlyNisab = monthlyIncomeBasisIdr >= monthlyNisabIdr;

  const zakatAmount = Math.round(incomeAmountIdr * ZAKAT_RATE);
  const sedekahAmount = Math.max(10_000, Math.round((incomeAmountIdr * 0.025) / 1000) * 1000);
  const baktiAmount = Math.max(25_000, Math.round((incomeAmountIdr * 0.05) / 5000) * 5000);

  const nisabFormulaText = `${NISAB_GOLD_GRAMS} gr emas × Rp ${goldPricePerGramIdr.toLocaleString('id-ID')} ÷ 12 = Rp ${monthlyNisabIdr.toLocaleString('id-ID')}/bulan`;

  const options: PostIncomeBerkahOption[] = [
    {
      id: 'ZAKAT',
      title: 'Zakat Penghasilan (2,5%)',
      suggestedAmountIdr: zakatAmount,
      categoryKey: 'sedekah_zakat',
      defaultNote: 'Zakat penghasilan (2,5%)',
      helperText: isAboveMonthlyNisab
        ? 'Total pemasukan bulan ini telah mencapai acuan nisab bulanan (2,5% × pemasukan).'
        : 'Pemasukan bulan ini belum mencapai acuan nisab bulanan — belum wajib zakat, tetap bisa disalurkan sebagai sedekah.',
      isObligatoryHint: isAboveMonthlyNisab,
    },
    {
      id: 'SEDEKAH',
      title: 'Sedekah / Infaq Sukarela',
      suggestedAmountIdr: Math.min(incomeAmountIdr, sedekahAmount),
      categoryKey: 'sedekah_zakat',
      defaultNote: 'Sedekah syukur pemasukan',
      helperText: 'Nominal sukarela seikhlasnya (usulan awal ~2,5%, bebas diubah).',
      isObligatoryHint: false,
    },
    {
      id: 'BAKTI_ORANG_TUA',
      title: 'Bakti Orang Tua',
      suggestedAmountIdr: Math.min(incomeAmountIdr, baktiAmount),
      categoryKey: 'keluarga_orangtua',
      defaultNote: 'Kiriman bakti untuk orang tua',
      helperText: 'Sisihkan lembut untuk orang tua / mertua (usulan awal ~5%, bebas disesuaikan).',
      isObligatoryHint: false,
    },
  ];

  return {
    incomeAmountIdr,
    monthlyIncomeBasisIdr,
    goldPricePerGramIdr,
    nisabGoldGrams: NISAB_GOLD_GRAMS,
    yearlyNisabIdr,
    monthlyNisabIdr,
    isAboveMonthlyNisab,
    nisabFormulaText,
    sourceCitation: NISAB_REFERENCE_SOURCE,
    options,
  };
}
