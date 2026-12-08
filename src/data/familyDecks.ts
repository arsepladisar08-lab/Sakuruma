import type { FamilyCardItem, FamilyDeckMeta } from '../types/family';

export const FAMILY_DECKS: readonly FamilyDeckMeta[] = [
  {
    deck_id: 'kenangan',
    title: 'Kenangan',
    subtitle: 'Mengingat momen hangat dan tawa yang pernah dilalui bersama',
    toneClass: 'bg-accent-soft text-accent',
  },
  {
    deck_id: 'mimpi',
    title: 'Mimpi & Rencana',
    subtitle: 'Merangkai harapan dan langkah kecil menuju masa depan keluarga',
    toneClass: 'bg-income-soft text-income',
  },
  {
    deck_id: 'nilai',
    title: 'Nilai Hidup',
    subtitle: 'Obrolan santai tentang prinsip, rasa syukur, dan saling menjaga',
    toneClass: 'bg-warning-soft text-warning',
  },
  {
    deck_id: 'uang',
    title: 'Obrolan Uang Keluarga',
    subtitle: 'Diskusi keuangan yang ringan, terbuka, dan tanpa tekanan angka',
    toneClass: 'bg-income-soft text-income',
  },
  {
    deck_id: 'ortu_anak',
    title: 'Ortu-Anak',
    subtitle: 'Kartu seru dan aman untuk dimainkan bersama anak di rumah',
    toneClass: 'bg-accent-soft text-accent',
  },
];

/**
 * 5 Deck x 12 Kartu = 60 Kartu Percakapan Orisinal (ramah keluarga, bebas topik sensitif).
 */
export const FAMILY_CARDS: readonly FamilyCardItem[] = [
  // 1. KENANGAN (12)
  { card_id: 'ken_01', deck_id: 'kenangan', prompt: 'Ceritakan satu perjalanan singkat bersama keluarga yang paling susah dilupakan.', follow_up: 'Bagian mana yang paling bikin kamu ingin mengulanginya?' },
  { card_id: 'ken_02', deck_id: 'kenangan', prompt: 'Makanan pertama apa yang paling berkesan saat kita mulai tinggal serumah?', follow_up: 'Apakah rasanya masih sama kalau dibuat sekarang?' },
  { card_id: 'ken_03', deck_id: 'kenangan', prompt: 'Kejadian salah paham lucu apa yang sekarang justru bikin kita tertawa tiap diingat?', follow_up: 'Siapa yang paling dulu sadar kalau itu lucu?' },
  { card_id: 'ken_04', deck_id: 'kenangan', prompt: 'Foto keluarga mana yang paling kamu suka dan apa cerita di balik pemotretannya?', follow_up: 'Ingin membuat ulang pose foto itu tahun ini?' },
  { card_id: 'ken_05', deck_id: 'kenangan', prompt: 'Hadiah sederhana apa yang pernah kamu terima dari keluarga dan masih kamu ingat sampai sekarang?', follow_up: 'Kenapa hadiah itu terasa istimewa?' },
  { card_id: 'ken_06', deck_id: 'kenangan', prompt: 'Hari hujan mana yang pernah membuat kita terjebak bareng tapi malah jadi seru?', follow_up: 'Apa yang kita lakukan sambil menunggu hujan reda?' },
  { card_id: 'ken_07', deck_id: 'kenangan', prompt: 'Tradisi lebaran atau hari besar apa dari masa kecilmu yang ingin diteruskan di rumah ini?', follow_up: 'Bagian mana yang paling dinanti?' },
  { card_id: 'ken_08', deck_id: 'kenangan', prompt: 'Kapan momen kamu merasa paling bangga dengan kekompakan keluarga kita?', follow_up: 'Apa peran masing-masing saat itu?' },
  { card_id: 'ken_09', deck_id: 'kenangan', prompt: 'Siapa di rumah yang paling sering bikin suasana cair saat semua sedang capek?', follow_up: 'Tingkah apa yang biasanya langsung bikin tertawa?' },
  { card_id: 'ken_10', deck_id: 'kenangan', prompt: 'Pernahkah kita gagal memasak sesuatu di dapur tapi akhirnya tetap dimakan sambil tertawa?', follow_up: 'Menu apa itu dan apa pelajarannya?' },
  { card_id: 'ken_11', deck_id: 'kenangan', prompt: 'Kenangan malam minggu paling santai bersama keluarga menurutmu seperti apa?', follow_up: 'Kapan kita bisa mengulang suasana seperti itu lagi?' },
  { card_id: 'ken_12', deck_id: 'kenangan', prompt: 'Satu nasihat hangat dari orang tua atau kakek-nenek yang masih kamu pegang sampai hari ini?', follow_up: 'Bagaimana cara kita menerapkannya di rumah?' },

  // 2. MIMPI & RENCANA (12)
  { card_id: 'mim_01', deck_id: 'mimpi', prompt: 'Jika 5 tahun lagi kita melihat ke belakang, pencapaian keluarga apa yang paling ingin kita syukuri?', follow_up: 'Langkah kecil apa yang bisa dimulai bulan ini?' },
  { card_id: 'mim_02', deck_id: 'mimpi', prompt: 'Kota atau tempat wisata alam mana di Indonesia yang paling ingin kita kunjungi bersama?', follow_up: 'Aktivitas apa yang paling ingin dicoba di sana?' },
  { card_id: 'mim_03', deck_id: 'mimpi', prompt: 'Perubahan kecil apa di rumah yang ingin kita wujudkan tahun ini agar makin nyaman?', follow_up: 'Apakah bisa dikerjakan bertahap bersama?' },
  { card_id: 'mim_04', deck_id: 'mimpi', prompt: 'Keterampilan apa yang seru kalau kita pelajari bareng sebagai proyek akhir pekan?', follow_up: 'Misalnya berkebun, bikin roti, atau foto keluarga.' },
  { card_id: 'mim_05', deck_id: 'mimpi', prompt: 'Kalau kita punya satu hari khusus tiap bulan bernama "Hari Keluarga", isinya enaknya apa saja?', follow_up: 'Tanggal berapa yang paling pas tiap bulan?' },
  { card_id: 'mim_06', deck_id: 'mimpi', prompt: 'Kebiasaan sehat apa yang ingin kita bangun bareng dalam 30 hari ke depan?', follow_up: 'Bagaimana kita saling mengingatkan tanpa terasa menggurui?' },
  { card_id: 'mim_07', deck_id: 'mimpi', prompt: 'Buku, kelas, atau pengalaman apa yang ingin kamu hadiahkan untuk dirimu sendiri tahun ini?', follow_up: 'Bagaimana keluarga bisa mendukung waktunya?' },
  { card_id: 'mim_08', deck_id: 'mimpi', prompt: 'Seperti apa suasana rumah impian kita di hari Minggu pagi?', follow_up: 'Hal apa yang sudah dekat dengan gambaran itu sekarang?' },
  { card_id: 'mim_09', deck_id: 'mimpi', prompt: 'Jika kita ingin berbagi kebaikan untuk tetangga atau sekitar bulan depan, bentuknya enaknya apa?', follow_up: 'Berbagi masakan, buku, atau waktu?' },
  { card_id: 'mim_10', deck_id: 'mimpi', prompt: 'Acara kumpul keluarga besar seperti apa yang ingin kita adakan suatu hari nanti?', follow_up: 'Menu andalan apa yang wajib ada?' },
  { card_id: 'mim_11', deck_id: 'mimpi', prompt: 'Satu hal di daftar keinginanmu yang sempat tertunda dan ingin dihidupkan lagi tahun ini?', follow_up: 'Apa yang membuatnya terasa menarik lagi?' },
  { card_id: 'mim_12', deck_id: 'mimpi', prompt: 'Kalau kita menulis surat untuk keluarga kita versi 1 tahun dari sekarang, pesan utamanya apa?', follow_up: 'Apa yang paling ingin kita ingatkan pada diri sendiri?' },

  // 3. NILAI HIDUP (12)
  { card_id: 'nil_01', deck_id: 'nilai', prompt: 'Menurutmu, tanda paling nyata bahwa sebuah rumah terasa aman dan hangat itu apa?', follow_up: 'Apa satu hal yang sudah kita lakukan dengan baik?' },
  { card_id: 'nil_02', deck_id: 'nilai', prompt: 'Saat sedang berbeda pendapat, cara bicara seperti apa yang paling mudah kamu terima?', follow_up: 'Apakah perlu jeda sebentar dulu sebelum lanjut ngobrol?' },
  { card_id: 'nil_03', deck_id: 'nilai', prompt: 'Nilai apa yang paling ingin kita contohkan lewat tindakan sehari-hari di rumah?', follow_up: 'Kejujuran, kesabaran, kerapian, atau suka menolong?' },
  { card_id: 'nil_04', deck_id: 'nilai', prompt: 'Bagaimana caramu membedakan antara "cukup" dan "kurang" dalam keseharian?', follow_up: 'Hal apa yang biasanya membantu kamu kembali merasa cukup?' },
  { card_id: 'nil_05', deck_id: 'nilai', prompt: 'Menurutmu, kenapa meminta maaf dan memaafkan itu penting dilakukan sebelum tidur?', follow_up: 'Kalimat maaf sederhana apa yang paling menenangkan?' },
  { card_id: 'nil_06', deck_id: 'nilai', prompt: 'Kapan waktu terbaik bagimu untuk mendengarkan cerita tanpa langsung memberi solusi?', follow_up: 'Bagaimana memberi kode kalau sedang hanya ingin didengarkan?' },
  { card_id: 'nil_07', deck_id: 'nilai', prompt: 'Tindakan kecil apa yang bagimu artinya "aku peduli padamu" meski tanpa kata-kata?', follow_up: 'Sudahkah keluarga tahu bahasa perhatianmu ini?' },
  { card_id: 'nil_08', deck_id: 'nilai', prompt: 'Apa arti "waktu berkualitas" bagimu di tengah kesibukan kerja dan urusan rumah?', follow_up: 'Berapa menit sehari yang sudah cukup bikin hati penuh?' },
  { card_id: 'nil_09', deck_id: 'nilai', prompt: 'Saat salah satu anggota keluarga sedang kurang semangat, dukungan apa yang paling membantu?', follow_up: 'Ditemani diam, diajak jalan, atau dibuatkan minuman hangat?' },
  { card_id: 'nil_10', deck_id: 'nilai', prompt: 'Kebiasaan menjaga janji kecil apa yang menurutmu paling membangun rasa percaya di rumah?', follow_up: 'Contohnya tepat waktu atau menepati janji akhir pekan.' },
  { card_id: 'nil_11', deck_id: 'nilai', prompt: 'Bagaimana cara kita menjaga batas sehat dengan gawai saat sedang berkumpul bersama?', follow_up: 'Apakah perlu area "bebas HP" saat makan?' },
  { card_id: 'nil_12', deck_id: 'nilai', prompt: 'Pelajaran hidup paling berharga apa yang kamu dapat dalam setahun terakhir?', follow_up: 'Bagaimana pelajaran itu mengubah caramu melihat hari-hari biasa?' },

  // 4. OBROLAN UANG KELUARGA (12 — selaras fitur keuangan, tanpa nominal sensitif)
  { card_id: 'ung_01', deck_id: 'uang', prompt: 'Pengeluaran kecil apa yang menurutmu selalu sepadan karena bikin keluarga jauh lebih bahagia?', follow_up: 'Bagaimana kita menjaganya tetap masuk pos anggaran?' },
  { card_id: 'ung_02', deck_id: 'uang', prompt: 'Kebiasaan belanja apa yang diam-diam paling sering membuat jatah bulanan cepat menipis?', follow_up: 'Trik santai apa yang bisa kita coba bulan depan?' },
  { card_id: 'ung_03', deck_id: 'uang', prompt: 'Antara menabung untuk ketenangan jangka panjang dan menikmati momen hari ini, keseimbangan idealmu bagaimana?', follow_up: 'Pos mana yang paling membuatmu merasa tenang?' },
  { card_id: 'ung_04', deck_id: 'uang', prompt: 'Kalau kita punya target tabungan baru di Sakuruma, target apa yang paling bikin kamu semangat menabung?', follow_up: 'Kenapa target itu terasa bermakna buat kita?' },
  { card_id: 'ung_05', deck_id: 'uang', prompt: 'Bagaimana perasaanmu saat kita mengecek catatan keuangan bersama tiap minggu?', follow_up: 'Apa yang bisa bikin sesi cek anggaran terasa lebih santai?' },
  { card_id: 'ung_06', deck_id: 'uang', prompt: 'Pembelian apa di rumah dalam 6 bulan terakhir yang ternyata paling awet dan bermanfaat?', follow_up: 'Apa kriteria kita sebelum membeli barang rumah tangga?' },
  { card_id: 'ung_07', deck_id: 'uang', prompt: 'Aturan "tunggu 24 jam" sebelum beli barang keinginan—pernahkah berhasil menyelamatkan dompetmu?', follow_up: 'Barang apa yang akhirnya tidak jadi dibeli dan kamu bersyukur?' },
  { card_id: 'ung_08', deck_id: 'uang', prompt: 'Menurutmu, cara terbaik merayakan keberhasilan hemat di akhir bulan itu seperti apa?', follow_up: 'Hadiah kecil apa yang tidak merusak anggaran bulan berikutnya?' },
  { card_id: 'ung_09', deck_id: 'uang', prompt: 'Pelajaran keuangan apa dari orang tuamu dulu yang masih kamu praktikkan sekarang?', follow_up: 'Apakah ada kebiasaan baru yang ingin kita bangun berbeda?' },
  { card_id: 'ung_10', deck_id: 'uang', prompt: 'Saat ada kebutuhan mendadak di luar rencana, hal pertama apa yang bikin kamu tetap tenang?', follow_up: 'Bagaimana kita saling mendukung saat rencana berubah?' },
  { card_id: 'ung_11', deck_id: 'uang', prompt: 'Kalau kita membuat tantangan "minggu masak sendiri", menu hemat paling enak versi kamu apa?', follow_up: 'Siapa bagian belanja bahan dan siapa bagian masak?' },
  { card_id: 'ung_12', deck_id: 'uang', prompt: 'Nilai keuangan sederhana apa yang kelak ingin kita ajarkan ke anak sejak dini?', follow_up: 'Menabung, berbagi, atau membedakan butuh dan ingin?' },

  // 5. ORTU-ANAK (12 — 100% aman, ceria, dan seru untuk anak)
  { card_id: 'oa_01', deck_id: 'ortu_anak', prompt: 'Kalau kamu boleh punya kekuatan super selama satu hari, kamu mau kekuatan apa dan dipakai buat apa?', follow_up: 'Siapa orang pertama yang mau kamu bantu dengan kekuatan itu?' },
  { card_id: 'oa_02', deck_id: 'ortu_anak', prompt: 'Bagian paling seru dari harimu hari ini apa? Ceritakan seperti mendongeng!', follow_up: 'Kalau hari ini diberi bintang 1 sampai 5, dapat berapa bintang?' },
  { card_id: 'oa_03', deck_id: 'ortu_anak', prompt: 'Kalau hewan peliharaan atau bonekamu bisa bicara, kira-kira kalimat pertamanya apa?', follow_up: 'Coba tirukan suaranya sebentar!' },
  { card_id: 'oa_04', deck_id: 'ortu_anak', prompt: 'Makanan apa yang paling enak buatan rumah, dan kalau kamu jadi koki mau bikin menu apa?', follow_up: 'Boleh pilih 3 bahan rahasia untuk menu itu!' },
  { card_id: 'oa_05', deck_id: 'ortu_anak', prompt: 'Permainan apa yang paling kamu suka dimainkan bareng Ayah dan Ibu di ruang tamu?', follow_up: 'Kapan kita main itu lagi minggu ini?' },
  { card_id: 'oa_06', deck_id: 'ortu_anak', prompt: 'Kalau kita bisa membangun rumah pohon raksasa, benda seru apa saja yang harus ada di dalamnya?', follow_up: 'Apa warna pintu rumah pohon kita?' },
  { card_id: 'oa_07', deck_id: 'ortu_anak', prompt: 'Hal baru apa yang kamu pelajari minggu ini dan bikin kamu merasa "wah, aku bisa!"?', follow_up: 'Mau tunjukkan atau ceritakan caranya ke kami?' },
  { card_id: 'oa_08', deck_id: 'ortu_anak', prompt: 'Kalau besok kita jadi penjelajah alam, kita mau pergi ke gunung, pantai, atau kebun binatang?', follow_up: 'Hewan atau tanaman apa yang paling ingin kamu lihat?' },
  { card_id: 'oa_09', deck_id: 'ortu_anak', prompt: 'Sebutkan satu hal yang paling kamu suka dari Ayah dan satu hal dari Ibu!', follow_up: 'Sekarang giliran Ayah dan Ibu menyebut hal yang disuka darimu.' },
  { card_id: 'oa_10', deck_id: 'ortu_anak', prompt: 'Kalau warna hari ini bisa dipilih dari kotak krayon, hari ini warnanya apa dan kenapa?', follow_up: 'Besok kamu ingin harinya berwarna apa?' },
  { card_id: 'oa_11', deck_id: 'ortu_anak', prompt: 'Cerita dongeng atau kartun apa yang tokohnya paling kamu kagumi?', follow_up: 'Sifat baik apa dari tokoh itu yang ingin kamu tiru?' },
  { card_id: 'oa_12', deck_id: 'ortu_anak', prompt: 'Kalau kita punya mesin waktu untuk melihat masa depan, kamu ingin jadi apa saat besar nanti?', follow_up: 'Apa satu hal seru yang mau kamu lakukan di pekerjaan itu?' },
];
