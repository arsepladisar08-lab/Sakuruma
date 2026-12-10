import type { DailyPromptItem } from '../types/family';

/**
 * Bank 30 Pertanyaan Harian Orisinal (Bahasa Indonesia natural, hangat, ramah keluarga).
 * Dipilih deterministik berdasarkan tanggal (YYYY-MM-DD) agar seluruh anggota melihat pertanyaan yang sama.
 */
export const DAILY_PROMPTS: readonly DailyPromptItem[] = [
  { prompt_id: 'dp_01', question: 'Hal kecil apa hari ini yang diam-diam bikin kamu tersenyum?', hint: 'Boleh hal sederhana seperti teh hangat atau pesan singkat.' },
  { prompt_id: 'dp_02', question: 'Kalau akhir pekan ini kita punya 3 jam bebas tanpa gawai, enaknya ngapain bareng?', hint: 'Bayangkan kegiatan santai di rumah atau sekitar rumah.' },
  { prompt_id: 'dp_03', question: 'Masakan rumah apa yang paling kamu rindukan untuk dimasak bareng minggu ini?', hint: 'Sebutkan satu lauk atau camilan favorit keluarga.' },
  { prompt_id: 'dp_04', question: 'Satu hal apa yang paling kamu syukuri dari rumah kita hari ini?', hint: 'Fokus pada suasana, kebiasaan, atau kehadiran seseorang.' },
  { prompt_id: 'dp_05', question: 'Kapan terakhir kali kamu merasa sangat dibantu oleh anggota keluarga di rumah?', hint: 'Ceritakan momen singkatnya agar jadi apresiasi hangat.' },
  { prompt_id: 'dp_06', question: 'Kalau besok pagi boleh bangun tanpa terburu-buru, sarapan impianmu apa?', hint: 'Dari nasi goreng rumahan sampai roti bakar hangat.' },
  { prompt_id: 'dp_07', question: 'Kebiasaan baik apa di rumah yang menurutmu perlu terus kita jaga?', hint: 'Misalnya makan malam bareng atau saling pamit.' },
  { prompt_id: 'dp_08', question: 'Lagu atau suara apa yang langsung mengingatkanmu pada suasana rumah yang nyaman?', hint: 'Bisa lagu favorit, suara hujan, atau suara dapur pagi.' },
  { prompt_id: 'dp_09', question: 'Satu pekerjaan rumah tangga apa yang terasa jauh lebih ringan kalau dikerjakan berdua?', hint: 'Sambil mengobrol biasanya jadi lebih cepat selesai.' },
  { prompt_id: 'dp_10', question: 'Apa hal baru yang ingin kamu pelajari pelan-pelan dalam 3 bulan ke depan?', hint: 'Boleh resep masakan, hobi baru, atau keterampilan harian.' },
  { prompt_id: 'dp_11', question: 'Momen lucu apa di keluarga kita yang masih sering teringat sampai sekarang?', hint: 'Ceritakan singkat bagian paling bikin tertawa.' },
  { prompt_id: 'dp_12', question: 'Kalau kita merencanakan piknik hemat di taman dekat rumah, bekal wajib apa yang harus dibawa?', hint: 'Sebutkan satu makanan dan satu minuman andalan.' },
  { prompt_id: 'dp_13', question: 'Apa cara paling ampuh untuk membuat harimu terasa lebih tenang saat sedang lelah?', hint: 'Bantu keluarga tahu cara terbaik mendukungmu.' },
  { prompt_id: 'dp_14', question: 'Sudut mana di rumah ini yang paling kamu suka untuk beristirahat?', hint: 'Ceritakan kenapa sudut itu terasa nyaman.' },
  { prompt_id: 'dp_15', question: 'Kalau boleh mengulang satu hari indah bersama keluarga di tahun lalu, hari mana yang kamu pilih?', hint: 'Boleh hari liburan atau hari biasa yang berkesan.' },
  { prompt_id: 'dp_16', question: 'Ucapan terima kasih apa yang belum sempat kamu sampaikan ke keluarga minggu ini?', hint: 'Tulis langsung sebagai pesan singkat di sini.' },
  { prompt_id: 'dp_17', question: 'Camilan sore apa yang paling cocok dinikmati sambil mengobrol di teras?', hint: 'Gorengan hangat, buah potong, atau kue pasar?' },
  { prompt_id: 'dp_18', question: 'Satu kebiasaan kecil apa yang bisa bikin pagi hari di rumah terasa lebih rapi dan damai?', hint: 'Cukup satu langkah sederhana yang mudah dicoba besok.' },
  { prompt_id: 'dp_19', question: 'Kalau keluarga kita punya semboyan singkat di dinding ruang tamu, kalimat apa yang cocok?', hint: 'Buat sesederhana dan sehangat mungkin.' },
  { prompt_id: 'dp_20', question: 'Aktivitas sore hari apa yang paling seru dilakukan bersama tanpa keluar biaya besar?', hint: 'Jalan kaki, main tebak-tebakan, atau berkebun kecil.' },
  { prompt_id: 'dp_21', question: 'Apa pujian tulus yang paling ingin kamu berikan untuk orang di rumah hari ini?', hint: 'Hal kecil yang kamu perhatikan dari usahanya.' },
  { prompt_id: 'dp_22', question: 'Kalau kita menonton film keluarga akhir pekan ini, genre apa yang paling pas?', hint: 'Komedi hangat, animasi, atau petualangan ringan?' },
  { prompt_id: 'dp_23', question: 'Hal sederhana apa yang dulu kamu anggap biasa, tapi sekarang terasa sangat berharga?', hint: 'Sering kali hal kecil justru paling bermakna.' },
  { prompt_id: 'dp_24', question: 'Kalau kita membuat tradisi bulanan baru di rumah, tradisi apa yang ingin kamu usulkan?', hint: 'Misalnya malam masak bareng atau bersih-bersih sambil musik.' },
  { prompt_id: 'dp_25', question: 'Barang kecil apa di rumah yang ternyata paling sering menyelamatkan aktivitas kita sehari-hari?', hint: 'Bisa benda dapur, catatan tempel, atau payung cadangan.' },
  { prompt_id: 'dp_26', question: 'Bagaimana cara favoritmu merayakan pencapaian kecil di keluarga?', hint: 'Makan es krim bareng, foto bersama, atau pelukan hangat?' },
  { prompt_id: 'dp_27', question: 'Kalau hari ini cuaca sedang hujan deras, kegiatan paling nikmat di rumah apa menurutmu?', hint: 'Minum jahe hangat, baca buku, atau cerita masa kecil?' },
  { prompt_id: 'dp_28', question: 'Satu harapan baik apa yang kamu doakan untuk keluarga kita minggu depan?', hint: 'Kesehatan, ketenangan, atau rezeki yang berkah.' },
  { prompt_id: 'dp_29', question: 'Kalau kamu boleh memilih satu tujuan jalan-jalan keluarga dalam kota, ke mana kita pergi?', hint: 'Taman, perpustakaan, pantai, atau kuliner lokal.' },
  { prompt_id: 'dp_30', question: 'Apa satu hal yang membuatmu merasa paling didengarkan saat bercerita di rumah?', hint: 'Berbagi ini membantu kita makin peka satu sama lain.' },
];

/**
 * Memilih pertanyaan harian secara deterministik dari tanggal lokal (YYYY-MM-DD).
 * Tidak menggunakan RNG non-kriptografis sehingga konsisten di semua perangkat.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function pickDailyPromptByDate(dateKey: string): DailyPromptItem {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return DAILY_PROMPTS[hash % DAILY_PROMPTS.length];
}

export function getPromptById(promptId: string, fallbackDateKey: string): DailyPromptItem {
  const found = DAILY_PROMPTS.find((p) => p.prompt_id === promptId);
  return found || pickDailyPromptByDate(fallbackDateKey);
}
