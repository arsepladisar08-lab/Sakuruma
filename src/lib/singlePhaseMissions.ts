import type { NavTab } from '../context/AppContext';

export interface SinglePhaseMission {
  id: 'dana_darurat_6x' | 'dana_senang_senang' | 'bakti_orang_tua' | 'masa_depan';
  title: string;
  subtitle: string;
  icon: string;
  tone: 'sage' | 'peach' | 'butter' | 'sky';
  targetTab: NavTab;
  actionLabel: string;
}

/**
 * TAHAP 10.1 — Empat misi inti fase Individu / Mandiri (Single):
 * Dana Darurat 6×, Dana Senang-Senang, Bakti Orang Tua, dan Masa Depan.
 */
export const SINGLE_PHASE_MISSIONS: readonly SinglePhaseMission[] = [
  {
    id: 'dana_darurat_6x',
    title: 'Dana Darurat 6× Pengeluaran',
    subtitle: 'Bangun bantalan aman minimal 6 bulan pengeluaran pokok agar hati tenang.',
    icon: 'shield',
    tone: 'sage',
    targetTab: 'goals',
    actionLabel: 'Atur Target',
  },
  {
    id: 'dana_senang_senang',
    title: 'Dana Senang-Senang',
    subtitle: 'Sisihkan pos khusus hobi & rehat tanpa rasa bersalah setiap bulan.',
    icon: 'celebration',
    tone: 'peach',
    targetTab: 'budgets',
    actionLabel: 'Siapkan Pos',
  },
  {
    id: 'bakti_orang_tua',
    title: 'Bakti Orang Tua',
    subtitle: 'Jadwalkan kiriman rutin untuk orang tua agar tercatat rapi dan berkah.',
    icon: 'volunteer_activism',
    tone: 'butter',
    targetTab: 'budgets',
    actionLabel: 'Jadwalkan',
  },
  {
    id: 'masa_depan',
    title: 'Dana Masa Depan',
    subtitle: 'Siapkan tabungan nikah, pendidikan lanjutan, atau aset impian sejak dini.',
    icon: 'auto_awesome',
    tone: 'sky',
    targetTab: 'goals',
    actionLabel: 'Buat Rencana',
  },
];
