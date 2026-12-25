/**
 * Sakuruma — Starter Kit Tanpa Nominal + Tautan Undangan (TAHAP 13.1)
 *
 * Tiga paket kerangka kebiasaan & pos keuangan yang 100% bebas angka Rupiah
 * sehingga aman dibagikan ke pasangan baru, orang tua, atau teman lajang
 * bersama tautan undangan / Syiar Sakuruma.
 */

export type StarterKitId = 'pasutri_baru' | 'dana_pendidikan' | 'single';

export interface StarterKitTemplate {
  id: StarterKitId;
  title: string;
  subtitle: string;
  badge: string;
  icon: string;
  tone: 'peach' | 'sky' | 'sage';
  recommendedWallets: string[];
  recommendedCategories: string[];
  habitsChecklist: string[];
}

export const STARTER_KITS: readonly StarterKitTemplate[] = [
  {
    id: 'pasutri_baru',
    title: 'Starter Kit Pasutri Baru',
    subtitle: 'Kerangka rapi memulai rumah tangga tanpa canggung membahas uang.',
    badge: 'Pasangan',
    icon: 'favorite',
    tone: 'peach',
    recommendedWallets: [
      'Kas Bersama (SHARED) — kebutuhan rumah & tagihan rutin',
      'Dompet Transparan — operasional harian yang mudah dipantau berdua',
      'Dompet Pribadi (PERSONAL) — uang jajan & hadiah kejutan masing-masing',
    ],
    recommendedCategories: [
      'Belanja Dapur & Rumah',
      'Tagihan Listrik, Air & Internet',
      'Dana Darurat Keluarga (target 6× biaya bulanan)',
      'Sedekah, Zakat & Bakti Orang Tua',
    ],
    habitsChecklist: [
      'Catat pengeluaran cepat tiap hari (kurang dari 1 menit)',
      'Cek Uang Aman Hari Ini sebelum belanja non-rutin',
      'Luangkan 10 menit Money Date hangat setiap akhir bulan',
    ],
  },
  {
    id: 'dana_pendidikan',
    title: 'Starter Kit Dana Pendidikan',
    subtitle: 'Pola sinking fund terstruktur untuk uang pangkal, SPP, dan perlengkapan sekolah.',
    badge: 'Keluarga & Anak',
    icon: 'school',
    tone: 'sky',
    recommendedWallets: [
      'Rekening Khusus Pendidikan (terpisah dari kas harian)',
      'Kas Operasional Bulanan Sekolah (transport, seragam, buku)',
    ],
    recommendedCategories: [
      'Setoran Sinking Fund Uang Pangkal / Daftar Ulang',
      'SPP & Kegiatan Ekstrakurikuler Rutin',
      'Perlengkapan Belajar & Buku Anak',
      'Tabungan Jenjang Sekolah Berikutnya',
    ],
    habitsChecklist: [
      'Pecah biaya tahunan sekolah menjadi setoran bulanan kecil',
      'Tandai jadwal daftar ulang di kalender pengingat',
      'Simpan struk pembayaran sekolah & labeli dengan rapi',
    ],
  },
  {
    id: 'single',
    title: 'Starter Kit Individu (Single)',
    subtitle: 'Empat misi tenang untuk hidup mandiri yang terarah dan siap melangkah maju.',
    badge: 'Mandiri',
    icon: 'person',
    tone: 'sage',
    recommendedWallets: [
      'Dompet Harian & Transportasi',
      'Rekening Dana Darurat & Masa Depan',
      'Pos Dana Senang-Senang tanpa rasa bersalah',
    ],
    recommendedCategories: [
      'Misi 1: Dana Darurat 6× Biaya Hidup',
      'Misi 2: Dana Senang-Senang & Pengembangan Diri',
      'Misi 3: Bakti Orang Tua & Berbagi',
      'Misi 4: Tabungan Masa Depan (menikah / rumah / karier)',
    ],
    habitsChecklist: [
      'Sisihkan tabungan & bakti orang tua di awal gajian',
      'Pantau Uang Aman Hari Ini agar akhir bulan tetap tenang',
      'Riwayat pribadimu tetap utuh dan terpisah saat kelak berkeluarga',
    ],
  },
];

export function getStarterKitById(id: StarterKitId): StarterKitTemplate {
  return STARTER_KITS.find((k) => k.id === id) || STARTER_KITS[0];
}

/**
 * Menyusun pesan berbagi Starter Kit tanpa nominal uang apa pun + tautan undangan.
 */
export function buildStarterKitShareText(
  kit: StarterKitTemplate,
  inviteUrl: string,
  senderName?: string | null
): string {
  const fromLine = senderName?.trim()
    ? `Halo! ${senderName.trim()} berbagi ${kit.title} dari Sakuruma (tanpa angka pribadi):`
    : `Halo! Ini ${kit.title} dari Sakuruma (tanpa angka pribadi):`;

  const categoriesText = kit.recommendedCategories.map((c) => `• ${c}`).join('\n');
  const habitsText = kit.habitsChecklist.map((h) => `✓ ${h}`).join('\n');

  return [
    fromLine,
    '',
    'Struktur Pos yang Disarankan:',
    categoriesText,
    '',
    'Kebiasaan Tenang:',
    habitsText,
    '',
    `Coba gratis selamanya di sini: ${inviteUrl}`,
  ].join('\n');
}

export function buildStarterKitWhatsAppUrl(
  kit: StarterKitTemplate,
  inviteUrl: string,
  senderName?: string | null
): string {
  const text = buildStarterKitShareText(kit, inviteUrl, senderName);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
