import type { NavTab } from '../../context/AppContext';

export type MascotPose = 'wave' | 'point' | 'happy' | 'think' | 'wink' | 'celebrate';

export interface TourLifecycleHelpers {
  setActiveTab: (tab: NavTab) => void;
  closeMobileMore: () => void;
}

export interface TourStep {
  id: string;
  /** CSS selector (boleh dipisah koma; engine otomatis memilih elemen pertama yang terlihat di layar). */
  selector: string;
  title: string;
  description: string;
  /** Nama ikon Material Symbols untuk mode minimalis (mascotEnabled = false). */
  icon: string;
  /** Pose ekspresi maskot untuk langkah ini (aktif saat mascotEnabled = true). */
  mascotPose: MascotPose;
  /** Opsional: ganti ilustrasi SVG bawaan dengan URL/path gambar maskot kustom (mis. '/assets/mascot-wave.png'). */
  mascotSrc?: string;
  placement?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
  /** Jika true, mengklik langsung elemen yang disorot juga memajukan tur ke langkah berikutnya. */
  advanceOnTargetClick?: boolean;
  onBeforeStep?: (helpers: TourLifecycleHelpers) => void | Promise<void>;
  onEnterStep?: (helpers: TourLifecycleHelpers) => void;
}

export interface ProductTourConfig {
  /**
   * Ubah ke `false` untuk beralih ke Mode Minimalis / Clean tanpa maskot.
   * Ubah ke `true` untuk menampilkan maskot pemandu "Ruma" dengan animasi playful.
   */
  mascotEnabled: boolean;
  /** Opsional: URL/path gambar maskot default global jika ingin mengganti SVG bawaan untuk semua langkah. */
  defaultMascotSrc?: string;
  /** Nama tampilan maskot (untuk aksesibilitas / alt text). */
  mascotName: string;
  /** Key localStorage untuk menyimpan status selesai/lewati agar tur tidak mengulang otomatis. */
  storageKey: string;
  /** Otomatis memulai tur sekali untuk pengguna baru setelah masuk ke dasbor. */
  autoStartForNewUsers: boolean;
}

export const TOUR_CONFIG: ProductTourConfig = {
  mascotEnabled: true,
  defaultMascotSrc: undefined,
  mascotName: 'Ruma',
  storageKey: 'sakuruma_product_tour_v1',
  autoStartForNewUsers: true,
};

export const SAKURUMA_TOUR_STEPS: TourStep[] = [
  {
    id: 'quick-entry',
    selector: '[data-tour="quick-entry-desktop"], [data-tour="quick-entry-mobile"]',
    title: 'Catat Transaksi dalam 5 Detik',
    description:
      'Tekan tombol ini kapan saja untuk mencatat pengeluaran, pemasukan, atau transfer antar dompet keluarga secara cepat.',
    icon: 'add_circle',
    mascotPose: 'wave',
    placement: 'bottom',
    advanceOnTargetClick: false,
    onBeforeStep: ({ setActiveTab, closeMobileMore }) => {
      closeMobileMore();
      setActiveTab('dashboard');
    },
  },
  {
    id: 'hero-budget',
    selector: '[data-tour="hero-budget"]',
    title: 'Pantau Sisa Jatah Bulanan',
    description:
      'Kartu utama ini merangkum sisa anggaran bulan berjalan secara real-time, lengkap dengan indikator status aman atau waspada.',
    icon: 'account_balance_wallet',
    mascotPose: 'point',
    placement: 'bottom',
    onBeforeStep: ({ setActiveTab }) => {
      setActiveTab('dashboard');
    },
  },
  {
    id: 'nav-core',
    selector: '[data-tour="nav-desktop"], [data-tour="nav-mobile"]',
    title: 'Navigasi Seluruh Ruang Keluarga',
    description:
      'Pindah cepat antara Dasbor, Transaksi, Inbox Draft otomatis, Dompet, Anggaran, Target, hingga Ruang Keluarga dari menu ini.',
    icon: 'explore',
    mascotPose: 'happy',
    placement: 'auto',
  },
  {
    id: 'month-scope',
    selector: '[data-tour="month-scope-desktop"], [data-tour="month-scope-mobile"]',
    title: 'Filter Bulan & Status Sinkron',
    description:
      'Geser bulan untuk melihat arsip lalu dan pantau status sinkronisasi data. Filter dompet Bersama/Pribadi tersedia langsung di Dasbor, Transaksi, dan Dompet.',
    icon: 'calendar_month',
    mascotPose: 'think',
    placement: 'bottom',
  },
  {
    id: 'privacy-controls',
    selector: '[data-tour="privacy-desktop"], [data-tour="privacy-mobile"]',
    title: 'Sensor Saldo & Tema Nyaman',
    description:
      'Sedang membuka Sakuruma di tempat umum? Tekan tombol sensor nominal untuk menyembunyikan seluruh angka saldo seketika.',
    icon: 'visibility_off',
    mascotPose: 'wink',
    placement: 'bottom',
  },
  {
    id: 'storage-sync',
    selector: '[data-tour="storage-desktop"], [data-tour="more-mobile"]',
    title: 'Coba Dulu, Pindah ke Sheets Kapan Saja',
    description:
      'Kelola kode undangan Istri/Anak dan sambungkan Google Sheets & Drive pribadi Anda di menu Penyimpanan agar data 100% milik keluarga.',
    icon: 'cloud_sync',
    mascotPose: 'celebrate',
    placement: 'auto',
  },
];
