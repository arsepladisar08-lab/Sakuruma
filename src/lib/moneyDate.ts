import { formatIdr } from './format.ts';

export type MoneyDateStepId = 'syukur' | 'ringkasan' | 'rab' | 'foto';

export interface MoneyDateStepMeta {
  id: MoneyDateStepId;
  stepNumber: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  icon: string;
}

/**
 * TAHAP 10.3 — Alur 4 langkah Money Date yang tenang:
 * 1. Syukur
 * 2. Ringkasan tanpa menuding
 * 3. Sesuaikan RAB
 * 4. 1 Foto kenangan
 */
export const MONEY_DATE_STEPS: readonly MoneyDateStepMeta[] = [
  {
    id: 'syukur',
    stepNumber: 1,
    title: 'Syukur',
    subtitle: 'Mulai dengan satu hal kecil yang paling disyukuri bersama bulan ini.',
    icon: 'favorite',
  },
  {
    id: 'ringkasan',
    stepNumber: 2,
    title: 'Ringkasan Tanpa Menuding',
    subtitle: 'Lihat arus kas bulan ini sebagai tim — bukan mencari siapa yang boros.',
    icon: 'balance',
  },
  {
    id: 'rab',
    stepNumber: 3,
    title: 'Sesuaikan RAB',
    subtitle: 'Sepakati satu penyesuaian kecil agar bulan depan terasa lebih ringan.',
    icon: 'tune',
  },
  {
    id: 'foto',
    stepNumber: 4,
    title: '1 Foto Kenangan',
    subtitle: 'Abadikan satu momen hangat Money Date bulan ini ke galeri Berdua.',
    icon: 'photo_camera',
  },
];

export interface CalmMoneyDateSummary {
  surplusIdr: number;
  headline: string;
  gentleReflection: string;
}

export function buildCalmMoneyDateSummary(input: {
  monthIncomeIdr: number;
  monthExpenseIdr: number;
  totalLiquidBalanceIdr: number;
}): CalmMoneyDateSummary {
  const income = Math.max(0, Math.round(input.monthIncomeIdr || 0));
  const expense = Math.max(0, Math.round(input.monthExpenseIdr || 0));
  const balance = Math.round(input.totalLiquidBalanceIdr || 0);
  const surplusIdr = income - expense;

  if (income === 0 && expense === 0) {
    return {
      surplusIdr: 0,
      headline: 'Bulan baru yang bersih untuk ditata bersama',
      gentleReflection: `Saldo cair saat ini ${formatIdr(balance)}. Yuk mulai catat pelan-pelan tanpa terburu-buru.`,
    };
  }

  if (surplusIdr >= 0) {
    return {
      surplusIdr,
      headline: `Alhamdulillah, ada ruang sisa ${formatIdr(surplusIdr)} bulan ini`,
      gentleReflection:
        'Kerja sama kalian berjalan baik. Sisa ini bisa disisihkan untuk dana darurat, target bersama, atau sedikit apresiasi berdua.',
    };
  }

  return {
    surplusIdr,
    headline: `Pengeluaran bulan ini melampaui pemasukan sebesar ${formatIdr(Math.abs(surplusIdr))}`,
    gentleReflection:
      'Tidak perlu saling menyalahkan — bulan tertentu memang ada kebutuhan tak terduga. Mari lihat bersama pos mana yang bisa diperlonggar atau dirapikan bulan depan.',
  };
}
