import { useEffect, useRef, useState } from 'react';

export interface PromoLandingGateProps {
  onEnterApp: () => void;
  onOpenDemo?: () => void;
}

/**
 * Konfigurasi terpusat halaman perkenalan Sakuruma.
 * `qrisImg` dan `rekening` disimpan untuk pengembangan pembayaran langsung berikutnya;
 * checkout utama diarahkan ke Lynk.id.
 */
const PROMO_CFG = {
  lynkUrl: 'https://lynk.id/levelupmedia',
  waAdmin: '',
  qrisImg: '',
  rekening: '',
};

const MONTHS = ['Desember 2026', 'Januari 2027', 'Februari 2027'];

interface DemoDraft {
  id: string;
  src: string;
  wallet: string;
  note: string;
  amount: number;
  cat: string;
}

interface DemoTxItem {
  id: string;
  label: string;
  amount: number;
  type: 'EXPENSE' | 'INCOME';
  cat: string;
  wallet: string;
}

const INITIAL_DRAFTS: DemoDraft[] = [
  { id: 'dr1', src: 'Notif HP DEMO · 08.03', wallet: 'Rekening Belanja DEMO', note: 'Belanja Minimarket DEMO', amount: 34000, cat: 'Belanja Harian' },
  { id: 'dr2', src: 'Email Bank DEMO · 11.20', wallet: 'Dompet Harian DEMO', note: 'Makan Siang Berdua DEMO', amount: 65000, cat: 'Makan & Minum' },
  { id: 'dr3', src: 'Tagihan Rutin DEMO · 14.00', wallet: 'Rekening Utama DEMO', note: 'Token Listrik Rumah DEMO', amount: 250000, cat: 'Tagihan Rumah' },
];

const INITIAL_TX: DemoTxItem[] = [
  { id: 'init1', label: 'Belanja Sayur & Lauk DEMO', amount: 38000, type: 'EXPENSE', cat: 'Belanja Harian', wallet: 'Dompet Belanja DEMO' },
  { id: 'init2', label: 'Kopi Sore Berdua DEMO', amount: 45000, type: 'EXPENSE', cat: 'Makan & Minum', wallet: 'Dompet Harian DEMO' },
  { id: 'init3', label: 'Gaji Bulanan DEMO', amount: 12500000, type: 'INCOME', cat: 'Pemasukan', wallet: 'Rekening Utama DEMO' },
];

const RITME_DATA = [
  { label: 'Pagi', time: '07.15 WIB · Pagi Hari', dur: 'Cuma 5 detik', title: 'Cek Jatah Aman Keluarga DEMO', desc: 'Begitu buka HP pagi hari, langsung tahu batas belanja aman hari ini tanpa buka catatan panjang.', flow: 'Buka Beranda → lihat Rp 90.333 → berangkat ke pasar atau kantor dengan tenang.' },
  { label: 'Siang', time: '12.30 WIB · Siang Hari', dur: 'Cuma 7 detik', title: 'Catat Langsung Saat di Kasir', desc: 'Ketik santai atau rekam suara di Bilah Catat Kilat. Tidak ada lagi cerita lupa uang habis ke mana.', flow: 'Ketuk + → ketik "Sate 15k, Bensin 50rb" → Simpan Semua → langsung terpotong!' },
  { label: 'Sore', time: '17.00 WIB · Sore Hari', dur: 'Tinggal geser', title: 'Bereskan Inbox Draft DEMO', desc: 'Mutasi email bank & foto struk sudah menunggu rapi. Tinggal sahkan atau pecah nota.', flow: 'Buka Inbox → tekan Sahkan ✓ atau Abaikan ✕ → saldo selalu akurat.' },
  { label: 'Malam', time: '20.30 WIB · Malam Hari', dur: '10 menit santai', title: 'Ngobrol Tenang di Ruang Berdua', desc: 'Catatan suami-istri sudah menyatu otomatis di Google Drive pribadi. Tutup hari tanpa drama angka.', flow: 'Buka Ruang Berdua → ambil 1 kartu obrolan hangat keluarga → tidur lebih nyenyak.' },
];

const MODULES_12 = [
  { num: '01', short: 'Beranda', title: 'Beranda & Uang Aman DEMO', phase: 'Semua Fase', img: '/promo/s1_dashboard.webp', desc: 'Kompas utama harian Keluarga DEMO. Langsung menunjukkan batas aman belanja hari ini agar saldo cukup sampai gajian.', features: ['Sembunyikan Saldo', 'Filter Bersama/Pribadi', 'Wawasan Tenang'], highlight: 'Cukup 1 angka jelas yang bikin keputusan belanja lebih mantap.' },
  { num: '02', short: 'Catat Kilat', title: 'Bilah Catat Kilat 7 Detik', phase: 'Semua Fase', img: '/promo/s3_bar_typed.webp', desc: 'Ketik beberapa pengeluaran sekaligus dalam satu kalimat santai. Nominal, kategori, dan dompet DEMO langsung terpetakan.', features: ['Ketik Banyak Sekaligus', 'Papan Angka 1 Jempol', 'Jalan Tanpa Sinyal'], highlight: 'Kapsul datar di bawah jempol—bebas pindah-pindah halaman.' },
  { num: '03', short: 'Suara & Struk', title: 'Catat Suara & Foto Struk Pintar', phase: '3–5× Gratis', img: '/promo/s4_preview.webp', desc: 'Tinggal ucapkan belanja atau foto struk kasir, langsung terpecah rapi per item tanpa ketik manual.', features: ['Rekam Suara Langsung', 'Pindai Struk Kasir', 'Pecah Item Struk'], highlight: 'Bisa dicoba gratis 3–5×, lalu aktif penuh di paket Harga Awal.' },
  { num: '04', short: 'Inbox Draft', title: 'Inbox Konfirmasi Draft DEMO', phase: 'Semua Fase', img: '/promo/screen_inbox.webp', desc: 'Tampung mutasi notifikasi HP dan email bank di satu antrean bersih sebelum masuk ke saldo utama.', features: ['Sahkan Cepat', 'Abaikan', 'Pecah Nota', 'Baca Email Bank'], highlight: 'Tidak ada transaksi nyasar sebelum kamu sendiri yang mengesahkan.' },
  { num: '05', short: 'Dompet', title: 'Dompet & Privasi DEMO', phase: 'Semua Fase', img: '/promo/s5_saved.webp', desc: 'Pisahkan uang tunai, rekening belanja DEMO, dompet digital, hingga jatah pribadi yang bisa diatur privasinya.', features: ['Transfer Dompet', 'Jatah Pribadi', 'Atur Privasi'], highlight: 'Transparan untuk rumah tangga, tetap punya ruang pribadi.' },
  { num: '06', short: 'Anggaran', title: 'Anggaran & Bagi Gaji 1 Layar', phase: 'Semua Fase', img: '/promo/screen_anggaran.webp', desc: 'Bagi gaji bulanan ke tiap pos dalam satu layar dan pantau apakah laju belanja Keluarga DEMO masih aman.', features: ['Bagi Gaji 1 Layar', 'Hitung Sedekah & Zakat', 'Pantau Laju Pos'], highlight: 'Ada pengingat sedekah & zakat lembut setiap pemasukan masuk.' },
  { num: '07', short: 'Target', title: 'Target & Tabungan Rencana DEMO', phase: 'Semua Fase', img: '/promo/s1_dashboard.webp', desc: 'Kumpulkan Dana Darurat DEMO, biaya nikah, kurban, umrah, sampai pendidikan anak dengan progres visual.', features: ['Dana Darurat', 'Tabungan Rencana', 'Kewajiban Berkala'], highlight: 'Melihat progres naik bikin jauh lebih konsisten menabung.' },
  { num: '08', short: 'Kalender', title: 'Kalender Keuangan DEMO', phase: 'Semua Fase', img: '/promo/screen_kalender.webp', desc: 'Satu kalender untuk arus kas harian, jatuh tempo tagihan, jadwal servis kendaraan, sampai malam kencan.', features: ['Arus Kas Harian', 'Pengingat Tagihan', 'Kirim ke Kalender HP'], highlight: 'Bebas drama telat bayar listrik, cicilan, atau pajak tahunan.' },
  { num: '09', short: 'Perawatan', title: 'Perawatan Aset DEMO', phase: 'Keluarga', img: '/promo/screen_perawatan.webp', desc: 'Catat riwayat ganti oli, pajak STNK, servis AC, sampai perbaikan rumah yang terhubung ke kas keluarga.', features: ['Servis Kendaraan', 'Pajak STNK', 'Perawatan Rumah'], highlight: 'Biaya servis tahunan tidak lagi terasa mendadak.' },
  { num: '10', short: 'Berdua', title: 'Ruang Berdua DEMO', phase: 'Pasangan', img: '/promo/ugc_evening_couple.webp', desc: 'Ruang hangat suami-istri untuk Kencan Keuangan bulanan, album kenangan kecil, dan transisi lajang ke menikah.', features: ['Kencan Keuangan', 'Album Kenangan', 'Undangan Cepat'], highlight: 'Mengubah topik uang jadi obrolan hangat 10 menit sebulan.' },
  { num: '11', short: 'Keluarga', title: 'Hubungan Keluarga & Mode Anak', phase: 'Keluarga', img: '/promo/screen_keluarga.webp', desc: 'Pertanyaan obrolan harian, permainan Ular Tangga keluarga, dan tampilan khusus uang jajan anak.', features: ['Kartu Obrolan', 'Ular Tangga', 'Mode Ramah Anak'], highlight: 'Anak belajar mengatur uang jajan tanpa melihat dompet orang tua.' },
  { num: '12', short: 'Drive & PIN', title: 'Google Drive Pribadi & Kunci PIN', phase: 'Semua Fase', img: '/promo/screen_desktop.webp', desc: 'Kendali penuh atas datamu sendiri di Google Drive, kunci PIN lokal di HP, dan Kotak Amanah.', features: ['Google Drive Milikmu', 'Kunci PIN HP', 'Kotak Amanah'], highlight: 'Data 100% milikmu sendiri—kapan pun tetap utuh.' },
];

const FAQ_ITEMS = [
  { q: 'Benar cuma bayar sekali tanpa tagihan bulanan?', a: 'Benar. Khusus Harga Awal Gelombang 1 (Rp49.900) dan Gelombang 2 (Rp99.900), kamu cukup bayar sekali untuk akses seumur hidup—tidak akan berubah menjadi biaya bulanan saat harga reguler Rp59.900/bulan berlaku nanti.' },
  { q: 'Bisa coba gratis dulu tanpa keluar uang?', a: 'Bisa banget. Catat manual, Uang Aman Hari Ini, dan penyimpanan di Google Drive pribadi bisa kamu pakai gratis langsung dari browser HP, lengkap dengan cicipan gratis 3–5× untuk fitur Suara & Foto Struk Pintar.' },
  { q: 'Apakah pembuat aplikasi bisa mengintip catatan uangku?', a: 'Tidak. Seluruh catatan keuangan tersimpan langsung di Google Drive milikmu sendiri, bukan di server kami. Kamu punya kendali penuh untuk membuka, menyalin, atau mencadangkannya kapan saja.' },
  { q: 'Kalau sudah pasang aplikasinya di HP, halaman promo ini muncul lagi?', a: 'Tidak akan muncul lagi. Halaman perkenalan ini hanya tampil saat pengunjung baru pertama kali membuka lewat peramban browser, sehingga saat kamu buka dari ikon HP langsung masuk ke ruang kerjamu.' },
];

function parseNatural(text: string): DemoTxItem[] {
  const parts = text.split(/,| dan /i).map((s) => s.trim()).filter(Boolean);
  const out: DemoTxItem[] = [];
  parts.forEach((p, idx) => {
    const m = p.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/i);
    if (!m) return;
    let val = parseFloat(m[1].replace(',', '.'));
    const unit = (m[2] || '').toLowerCase();
    if (unit === 'jt' || unit === 'juta') val *= 1000000;
    else if (unit === 'rb' || unit === 'ribu' || unit === 'k' || val < 1000) val *= 1000;
    const amount = Math.round(val);
    const label = p.replace(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/gi, '').replace(/beli|bayar|pakai cash/gi, '').trim() || 'Catatan DEMO';
    const isIncome = /gaji|bonus|masuk|jualan|fee/i.test(label);
    const cat = isIncome ? 'Pemasukan' : /kopi|sate|makan|teh|roti|susu/i.test(label) ? 'Makan & Minum' : /bensin|parkir|ojek|tol/i.test(label) ? 'Transportasi' : 'Belanja Harian';
    out.push({
      id: `d_${Date.now()}_${idx}`,
      label: `${label.charAt(0).toUpperCase() + label.slice(1)} (DEMO)`,
      amount,
      type: isIncome ? 'INCOME' : 'EXPENSE',
      cat,
      wallet: 'Dompet Harian DEMO',
    });
  });
  return out;
}

export function PromoLandingGate({ onEnterApp, onOpenDemo }: PromoLandingGateProps) {
  const [dockTab, setDockTab] = useState<'beranda' | 'anggaran' | 'inbox' | 'lainnya'>('beranda');
  const [simDark, setSimDark] = useState(false);
  const [hideMoney, setHideMoney] = useState(false);
  const [monthIdx, setMonthIdx] = useState(1);
  const [scope, setScope] = useState<'all' | 'shared' | 'personal'>('all');
  const [safeBase, setSafeBase] = useState({ all: 90333, shared: 62500, personal: 27833 });
  const [spentMonth, setSpentMonth] = useState(5290000);
  const [incomeMonth, setIncomeMonth] = useState(18500000);
  const [txList, setTxList] = useState<DemoTxItem[]>(INITIAL_TX);
  const [pendingDrafts, setPendingDrafts] = useState<DemoDraft[]>(INITIAL_DRAFTS);
  const [showBagiGaji, setShowBagiGaji] = useState(false);

  const [aiQuotaLeft, setAiQuotaLeft] = useState(4);
  const [inputText, setInputText] = useState('');
  const [previewDrafts, setPreviewDrafts] = useState<DemoTxItem[]>([]);
  const [previewTitle, setPreviewTitle] = useState('Pratinjau Catatan');
  const [recording, setRecording] = useState(false);
  const [voiceSec, setVoiceSec] = useState(1);
  const [showSoftGate, setShowSoftGate] = useState(false);

  const [lainnyaSub, setLainnyaSub] = useState<'12' | 'ritme'>('12');
  const [modIdx, setModIdx] = useState(0);
  const [ritmeIdx, setRitmeIdx] = useState(0);
  const [passOwner, setPassOwner] = useState('');
  const [saveMonths, setSaveMonths] = useState<12 | 24>(12);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [toast, setToast] = useState('');
  const [zoomItem, setZoomItem] = useState<{ src: string; caption: string } | null>(null);
  const [showStickyCta, setShowStickyCta] = useState(false);

  const heroRef = useRef<HTMLElement | null>(null);
  const earlyRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const voiceTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2600);
  };

  const fmtIDR = (n: number) => {
    if (hideMoney) return 'Rp ••••••';
    return 'Rp ' + Math.max(0, Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    let heroVisible = true;
    let earlyVisible = false;
    const sync = () => setShowStickyCta(!heroVisible && !earlyVisible);
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === heroRef.current) heroVisible = entry.isIntersecting;
          if (entry.target === earlyRef.current) earlyVisible = entry.isIntersecting;
        });
        sync();
      },
      { threshold: 0.15 }
    );
    if (heroRef.current) io.observe(heroRef.current);
    if (earlyRef.current) io.observe(earlyRef.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const applyTxToDemo = (it: DemoTxItem) => {
    if (it.type === 'EXPENSE') {
      setSpentMonth((prev) => prev + it.amount);
      setSafeBase((prev) => ({
        ...prev,
        all: Math.max(0, prev.all - it.amount),
        shared: Math.max(0, prev.shared - Math.round(it.amount * 0.7)),
      }));
    } else {
      setIncomeMonth((prev) => prev + it.amount);
      setSafeBase((prev) => ({ ...prev, all: prev.all + Math.round(it.amount / 30) }));
    }
    setTxList((prev) => [it, ...prev]);
  };

  const handleApproveDraft = (d: DemoDraft) => {
    setPendingDrafts((prev) => prev.filter((x) => x.id !== d.id));
    applyTxToDemo({ id: `ok_${d.id}_${Date.now()}`, label: d.note, amount: d.amount, type: 'EXPENSE', cat: d.cat, wallet: d.wallet });
    showToast('Draft disahkan & masuk ke saldo Keluarga DEMO!');
  };

  const handleSaveAllDrafts = () => {
    if (!previewDrafts.length) return;
    previewDrafts.forEach(applyTxToDemo);
    setPreviewDrafts([]);
    setInputText('');
    setDockTab('beranda');
    showToast('Tersimpan 7 detik ke data Keluarga DEMO!');
  };

  const consumeAiQuota = () => {
    if (aiQuotaLeft <= 0) {
      setShowSoftGate(true);
      return false;
    }
    setAiQuotaLeft((q) => Math.max(0, q - 1));
    return true;
  };

  const stopVoiceSim = (apply: boolean) => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setRecording(false);
    if (apply) {
      setPreviewTitle('Hasil Rekam Suara Pintar');
      setPreviewDrafts([
        { id: `vc1_${Date.now()}`, label: 'Bensin Motor (DEMO)', amount: 35000, type: 'EXPENSE', cat: 'Transportasi', wallet: 'Dompet Harian DEMO' },
        { id: `vc2_${Date.now()}`, label: 'Es Teh Manis (DEMO)', amount: 10000, type: 'EXPENSE', cat: 'Makan & Minum', wallet: 'Dompet Harian DEMO' },
      ]);
      showToast('Rekaman suara diubah jadi catatan DEMO!');
    }
  };

  const startVoiceSim = () => {
    if (!consumeAiQuota()) return;
    setPreviewDrafts([]);
    setRecording(true);
    setVoiceSec(1);
    let sec = 1;
    voiceTimerRef.current = window.setInterval(() => {
      sec += 1;
      setVoiceSec(sec);
      if (sec >= 4) stopVoiceSim(true);
    }, 900);
  };

  const triggerScanSim = () => {
    if (!consumeAiQuota()) return;
    setPreviewTitle('Hasil Foto Struk Pintar');
    setPreviewDrafts([
      { id: `sc1_${Date.now()}`, label: 'Susu UHT 1L (DEMO)', amount: 24000, type: 'EXPENSE', cat: 'Belanja Harian', wallet: 'Dompet Belanja DEMO' },
      { id: `sc2_${Date.now()}`, label: 'Roti Tawar (DEMO)', amount: 18000, type: 'EXPENSE', cat: 'Makan & Minum', wallet: 'Dompet Belanja DEMO' },
    ]);
    showToast('Struk DEMO berhasil dibaca otomatis!');
  };

  const resetDemo = () => {
    setSafeBase({ all: 90333, shared: 62500, personal: 27833 });
    setScope('all');
    setSpentMonth(5290000);
    setIncomeMonth(18500000);
    setTxList(INITIAL_TX);
    setPendingDrafts(INITIAL_DRAFTS);
    setAiQuotaLeft(4);
    setHideMoney(false);
    setSimDark(false);
    setShowSoftGate(false);
    setPreviewDrafts([]);
    setInputText('');
    setDockTab('beranda');
    showToast('Data simulator DEMO dikembalikan seperti semula');
  };

  const liveDetected = inputText.trim() ? parseNatural(inputText) : [];
  const activeMod = MODULES_12[modIdx] || MODULES_12[0];
  const activeRitme = RITME_DATA[ritmeIdx] || RITME_DATA[0];
  const savedAmount = saveMonths * 59900 - 49900;
  const spendPct = Math.min(100, Math.round((spentMonth / 8000000) * 100));

  return (
    <div className="min-h-screen bg-[#EDE5DA] text-[#231F1C] antialiased font-sans">
      <style>{`
        .sakuruma-editorial-grain { background-image: radial-gradient(rgba(35, 31, 28, 0.035) 1px, transparent 0); background-size: 18px 18px; }
        @keyframes sakurumaFloatA { 0%, 100% { transform: translateY(0px) rotate(-1.2deg); } 50% { transform: translateY(-6px) rotate(-0.3deg); } }
        @keyframes sakurumaFloatB { 0%, 100% { transform: translateY(0px) rotate(1.2deg); } 50% { transform: translateY(-5px) rotate(0.3deg); } }
        @keyframes sakurumaWave { 0%, 100% { transform: scaleY(0.32); } 50% { transform: scaleY(1); } }
        .sakuruma-float-a { animation: sakurumaFloatA 5.6s ease-in-out infinite; }
        .sakuruma-float-b { animation: sakurumaFloatB 6.4s ease-in-out infinite; }
        .sakuruma-wave { animation: sakurumaWave 0.75s ease-in-out infinite; transform-origin: center; }
        @media (prefers-reduced-motion: reduce) { .sakuruma-float-a, .sakuruma-float-b, .sakuruma-wave { animation: none !important; } }
        .sakuruma-no-scrollbar::-webkit-scrollbar { display: none; }
        .sakuruma-no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .sakuruma-lynk-pass { background: linear-gradient(145deg, #2A201B 0%, #1F1713 60%, #312018 100%); }
      `}</style>

      <div className="mx-auto w-full max-w-[480px] min-h-screen bg-[#FAF7F2] relative shadow-[0_0_0_1px_rgba(35,31,28,0.06),0_28px_80px_-24px_rgba(35,31,28,0.18)]">
        {/* HEADER LENGKET */}
        <header className="sticky top-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-sm border-b border-[#231F1C]/10 px-4 h-14 flex items-center justify-between gap-2">
          <a href="#promo-top" className="flex items-center gap-2.5 min-w-0">
            <img src="/promo/icon.webp" alt="Logo Sakuruma" className="w-8 h-8 rounded-xl shadow-sm ring-1 ring-[#231F1C]/10 shrink-0" />
            <div className="leading-tight">
              <span className="font-extrabold text-[15px] tracking-tight text-[#231F1C] block">Sakuruma</span>
              <span className="text-[10px] font-semibold tracking-wide uppercase text-[#5C544D] block">Ruang Keuangan Serumah</span>
            </div>
          </a>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={onEnterApp} className="px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold text-[#231F1C] border border-[#231F1C]/15 bg-white hover:bg-[#F2EBE1] transition">
              Coba Gratis
            </button>
            <a href="#promo-early-access" className="px-3 py-1.5 rounded-full text-[11.5px] font-bold text-white bg-[#AE421F] hover:bg-[#8F3112] transition shadow-sm tabular-nums">
              Rp49.900
            </a>
          </div>
        </header>

        {/* SEKSI 1: HERO */}
        <section id="promo-top" ref={heroRef} className="sakuruma-editorial-grain bg-[#FAF7F2] px-5 pt-7 pb-9 border-b border-[#231F1C]/10 relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#231F1C]/10 text-[10.5px] font-bold tracking-wider uppercase text-[#AE421F] shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E6F50]" />
              Anti Ribet · Tetap Jalan Tanpa Sinyal
            </span>
            <span className="text-[11px] font-semibold text-[#5C544D]">Data di Drive-mu</span>
          </div>

          <h1 className="font-extrabold text-[29px] leading-[1.15] tracking-[-0.03em] text-[#231F1C]">
            Urus uang harian lebih <span className="text-[#AE421F]">tenang</span>, catat sat-set cuma <span className="underline decoration-[#AE421F]/40 decoration-4 underline-offset-4">7 detik</span>.
          </h1>

          <p className="mt-3.5 text-[14px] leading-[1.65] text-[#3D3530]">
            Satu ruang rapi buat anak muda mandiri sampai pasangan serumah. Langsung tahu <strong>Uang Aman Hari Ini</strong>, nggak perlu pusing rumus, dan seluruh catatan tinggal aman di Google Drive milikmu sendiri.
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <a href="#promo-early-access" className="w-full py-3.5 px-5 rounded-2xl bg-[#AE421F] hover:bg-[#8F3112] text-white font-bold text-[14.5px] text-center shadow-[0_12px_28px_-10px_rgba(174,66,31,0.55)] transition flex items-center justify-center gap-2">
              <span>Amankan Harga Awal · Rp49.900</span>
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </a>
            <div className="grid grid-cols-2 gap-2">
              <a href="#promo-ruang-coba" className="py-3 px-3 rounded-2xl bg-white hover:bg-[#F2EBE1] text-[#231F1C] border border-[#231F1C]/15 font-bold text-[12.5px] transition text-center">
                Mainkan Simulator
              </a>
            {onOpenDemo && (
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#AE421F]/30 bg-[#AE421F]/10 px-4 py-2.5 text-[13px] font-bold text-[#AE421F] transition hover:bg-[#AE421F]/15 active:scale-[0.98]"
              >
                <span>Buka Demo Asli (2 Menit)</span>
              </button>
            )}
              <button type="button" onClick={onEnterApp} className="py-3 px-3 rounded-2xl bg-[#F2EBE1] hover:bg-[#E8DDD0] text-[#231F1C] border border-[#231F1C]/10 font-bold text-[12.5px] transition">
                Coba Gratis →
              </button>
            </div>
          </div>

          <div className="mt-8 relative pt-5 pb-6 px-2">
            <div className="absolute inset-x-4 top-8 bottom-4 rounded-[32px] bg-gradient-to-b from-[#F2EBE1] via-[#E8DDD0]/60 to-[#FAF7F2] border border-[#231F1C]/10 pointer-events-none" />
            <div className="sakuruma-float-a absolute -top-1 left-1 z-20 bg-[#231F1C] text-[#FAF7F2] rounded-2xl px-3.5 py-2.5 shadow-xl border border-white/10 max-w-[188px]">
              <div className="flex items-center gap-1.5 text-[9.5px] uppercase tracking-wider text-[#FAF7F2]/70 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Uang Aman Hari Ini
              </div>
              <div className="font-extrabold text-[16px] tabular-nums text-white mt-0.5">Rp 87.419</div>
              <div className="text-[10px] text-emerald-300 font-medium">Aman · 31 hari tersisa</div>
            </div>
            <div className="sakuruma-float-b absolute top-6 right-1 z-20 bg-white/95 text-[#231F1C] rounded-xl px-2.5 py-2 shadow-lg border border-[#231F1C]/10">
              <div className="text-[10px] font-bold">Drive Pribadi</div>
              <div className="text-[9px] text-[#5C544D]">Cuma kamu yang punya</div>
            </div>
            <div className="relative z-10 mx-auto w-[246px] rounded-[34px] bg-[#231F1C] p-2 shadow-2xl ring-1 ring-white/10">
              <div className="w-20 h-4 bg-[#231F1C] rounded-b-xl mx-auto absolute top-2 left-1/2 -translate-x-1/2 z-20" />
              <div className="rounded-[26px] overflow-hidden bg-[#FAF7F2]">
                <img src="/promo/s1_dashboard.webp" alt="Layar utama Sakuruma" onClick={() => setZoomItem({ src: '/promo/s1_dashboard.webp', caption: 'Beranda Sakuruma — Uang Aman Hari Ini' })} className="w-full h-auto block cursor-zoom-in" />
              </div>
            </div>
            <div className="sakuruma-float-a absolute bottom-1 right-1 z-20 bg-white rounded-2xl px-3.5 py-2.5 shadow-xl border border-[#AE421F]/20 flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-full bg-[#AE421F] text-white flex items-center justify-center shrink-0">✓</span>
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-[#231F1C]">Tersimpan · 7 detik</div>
                <div className="text-[10px] text-[#5C544D]">Kopi 25rb · langsung rapi</div>
              </div>
            </div>
          </div>
        </section>

        {/* SEKSI 2: SIMULATOR FRONTEND ASLI SAKURUMA (DATA DUMMY 'DEMO') */}
        <section id="promo-ruang-coba" className="bg-[#FAF7F2] px-3.5 py-10 border-b border-[#231F1C]/10">
          <div className="px-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#AE421F]/10 text-[#AE421F] text-[10px] font-extrabold uppercase tracking-wider mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#AE421F] animate-pulse" />
              Simulator Tampilan Asli Sakuruma
            </div>
            <h2 className="font-extrabold text-[23px] leading-[1.2] tracking-[-0.02em] text-[#231F1C]">
              Rasakan langsung aplikasi <span className="text-[#AE421F]">Sakuruma</span> pakai data DEMO di sini.
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#3D3530]">
              Coba ganti menu bawah, tekan tombol <strong>+</strong> untuk Bilah Catat Kilat, sahkan draft di Inbox, atau ubah mode gelap!
            </p>
          </div>

          <div className={`mt-5 rounded-[30px] border-2 border-[#231F1C]/15 shadow-2xl overflow-hidden flex flex-col transition-colors ${simDark ? 'bg-[#191715] text-[#F5EFE8]' : 'bg-[#FAF7F2] text-[#231F1C]'}`}>
            {/* Pita Mode DEMO */}
            <div className="bg-[#FEF3DF] border-b border-[#F2DFB8] px-3.5 py-2 flex items-center justify-between gap-2 text-[#8F5700]">
              <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold">
                <span className="px-1.5 py-0.5 rounded bg-[#8F5700] text-white text-[9px]">DEMO</span>
                <span>Mode Simulator · Keluarga DEMO</span>
              </div>
              <button type="button" onClick={resetDemo} className="text-[10.5px] font-extrabold underline underline-offset-2">
                Reset DEMO
              </button>
            </div>

            {/* Header AppShell Asli */}
            <div className={`border-b px-3.5 pt-3 pb-2.5 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
              <div className="flex items-center justify-center gap-2 mb-2.5">
                <img src="/promo/icon.webp" alt="Sakuruma" className="w-6 h-6 rounded-lg" />
                <span className="font-extrabold text-[14px] tracking-tight">Sakuruma</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#AE421F]/15 text-[#AE421F] text-[9px] font-extrabold">DEMO</span>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <div className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${simDark ? 'bg-[#2C2825] border-[#3A342F]' : 'bg-[#FAF7F2] border-[#231F1C]/12'}`}>
                  <button type="button" onClick={() => setMonthIdx((i) => (i + MONTHS.length - 1) % MONTHS.length)} className="w-5 h-5 rounded-full" aria-label="Bulan sebelumnya">‹</button>
                  <span className="px-1">{MONTHS[monthIdx]}</span>
                  <button type="button" onClick={() => setMonthIdx((i) => (i + 1) % MONTHS.length)} className="w-5 h-5 rounded-full" aria-label="Bulan berikutnya">›</button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F4EE] px-2.5 py-1 text-[10px] font-bold text-[#1E6F50]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1E6F50]" />
                    Tersinkron
                  </span>
                  <button type="button" onClick={() => setHideMoney((v) => !v)} className={`w-7 h-7 rounded-full border flex items-center justify-center text-[11px] ${simDark ? 'bg-[#2C2825] border-[#3A342F]' : 'bg-[#FAF7F2] border-[#231F1C]/12'}`} title="Samarkan nominal" aria-label="Samarkan nominal">
                    {hideMoney ? '◐' : '◉'}
                  </button>
                  <button type="button" onClick={() => setSimDark((v) => !v)} className={`w-7 h-7 rounded-full border flex items-center justify-center text-[11px] ${simDark ? 'bg-[#2C2825] border-[#3A342F]' : 'bg-[#FAF7F2] border-[#231F1C]/12'}`} title="Ubah mode gelap/terang" aria-label="Ubah mode gelap/terang">
                    {simDark ? '☀' : '☾'}
                  </button>
                </div>
              </div>
            </div>

            {/* Konten Layar */}
            <div className="p-3.5 space-y-3.5 min-h-[470px]">
              {dockTab === 'beranda' && (
                <div className="space-y-3">
                  <div>
                    <div className={`text-[9.5px] font-bold uppercase tracking-wider ${simDark ? 'text-[#BFB5AA]' : 'text-[#5C544D]'}`}>SABTU, 2 JANUARI 2027</div>
                    <h3 className="font-extrabold text-[19px] leading-tight mt-0.5">Selamat sore, Keluarga DEMO</h3>
                    <p className={`text-[11px] ${simDark ? 'text-[#BFB5AA]' : 'text-[#5C544D]'}`}>Ruang keuangan serumah · Ringkasan {MONTHS[monthIdx].split(' ')[0]}</p>
                  </div>

                  <button type="button" onClick={() => setDockTab('inbox')} className="w-full text-left rounded-2xl border border-[#CFE1F2] bg-[#EDF4FB] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-[#1E5A8A]">
                    <div className="min-w-0">
                      <div className="text-[12px] font-extrabold">{pendingDrafts.length} Draft Transaksi DEMO Menunggu</div>
                      <div className="text-[10.5px] opacity-80 truncate">Ketuk untuk tinjau &amp; sahkan cepat</div>
                    </div>
                    <span className="font-extrabold text-sm">›</span>
                  </button>

                  {/* Kartu Gelap Uang Aman Hari Ini */}
                  <div className="rounded-[24px] bg-[#231F1C] text-[#FAF7F2] p-4 shadow-lg border border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#FAF7F2]/70">UANG AMAN HARI INI</span>
                      <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded-full text-[9.5px] font-bold">
                        {(['all', 'shared', 'personal'] as const).map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            onClick={() => setScope(sc)}
                            className={scope === sc ? 'px-2 py-0.5 rounded-full bg-white text-[#231F1C]' : 'px-2 py-0.5 rounded-full text-[#FAF7F2]/80'}
                          >
                            {sc === 'all' ? 'Semua' : sc === 'shared' ? 'Bersama' : 'Pribadi'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <div className="font-extrabold text-[27px] tracking-tight tabular-nums text-white">{fmtIDR(safeBase[scope])}</div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9.5px] font-bold">Aman · 22 hari lagi</span>
                    </div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${spendPct}%` }} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#FAF7F2]/70 tabular-nums">
                      <span>Terpakai <strong className="text-white">{fmtIDR(spentMonth)}</strong></span>
                      <span>Batas Rp 8.000.000</span>
                    </div>
                  </div>

                  {/* Pemasukan & Pengeluaran DEMO */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className={`rounded-2xl border p-3 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
                      <div className="text-[10px] font-bold text-[#1E6F50]">Pemasukan DEMO</div>
                      <div className="font-extrabold text-[15px] tabular-nums mt-1">{fmtIDR(incomeMonth)}</div>
                      <div className={`text-[9.5px] mt-0.5 ${simDark ? 'text-[#BFB5AA]' : 'text-[#5C544D]'}`}>Rekening Gaji DEMO</div>
                    </div>
                    <div className={`rounded-2xl border p-3 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
                      <div className="text-[10px] font-bold text-[#AE421F]">Pengeluaran DEMO</div>
                      <div className="font-extrabold text-[15px] tabular-nums mt-1">{fmtIDR(spentMonth)}</div>
                      <div className={`text-[9.5px] mt-0.5 ${simDark ? 'text-[#BFB5AA]' : 'text-[#5C544D]'}`}>4 Dompet DEMO aktif</div>
                    </div>
                  </div>

                  {/* Riwayat Transaksi DEMO */}
                  <div className={`rounded-2xl border p-3 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-extrabold">Riwayat Transaksi DEMO</span>
                      <button type="button" onClick={() => inputRef.current?.focus()} className="text-[10.5px] font-extrabold text-[#AE421F]">+ Catat Kilat</button>
                    </div>
                    <div className="space-y-2 text-[11.5px] max-h-40 overflow-y-auto">
                      {txList.map((tx) => (
                        <div key={tx.id} className="flex items-center justify-between pb-1.5 border-b border-current/10 last:border-0">
                          <div className="min-w-0">
                            <div className="font-bold truncate">{tx.label}</div>
                            <div className={`text-[9.5px] ${simDark ? 'text-[#BFB5AA]' : 'text-[#5C544D]'}`}>{tx.cat} · {tx.wallet}</div>
                          </div>
                          <span className={`font-extrabold tabular-nums shrink-0 ${tx.type === 'INCOME' ? 'text-[#1E6F50]' : 'text-[#AE421F]'}`}>
                            {hideMoney ? 'Rp ••••••' : `${tx.type === 'INCOME' ? '+' : '-'}${fmtIDR(tx.amount)}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {dockTab === 'anggaran' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#AE421F]">KENDALI POS BULANAN</div>
                      <h3 className="font-extrabold text-[18px]">Anggaran Keluarga DEMO</h3>
                    </div>
                    <button type="button" onClick={() => setShowBagiGaji((v) => !v)} className="px-3 py-1.5 rounded-full bg-[#AE421F] text-white text-[10.5px] font-bold shadow-sm">
                      Bagi Gaji 1 Layar
                    </button>
                  </div>
                  <div className={`rounded-2xl border p-3.5 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
                    <div className="flex justify-between text-[10.5px]">
                      <span className="font-bold uppercase opacity-70">Sisa Jatah Januari</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F4EE] text-[#1E6F50] font-bold">Aman · 66% terpakai</span>
                    </div>
                    <div className="font-extrabold text-[22px] tabular-nums mt-1">{fmtIDR(Math.max(0, 8000000 - spentMonth))}</div>
                    <div className="text-[10.5px] opacity-70">tersisa dari batas Rp 8.000.000</div>
                  </div>
                  {showBagiGaji && (
                    <div className="rounded-2xl border border-[#C9A24B]/40 bg-[#FDF6E7] p-3.5 text-[#231F1C]">
                      <div className="text-[11px] font-extrabold text-[#8F5700] mb-2">Simulator Bagi Gaji 1 Layar (Gaji DEMO Rp 10 jt)</div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="bg-white rounded-xl p-2 border border-[#231F1C]/10"><strong>50% Kebutuhan</strong><div className="text-[#5C544D] tabular-nums">Rp 5.000.000</div></div>
                        <div className="bg-white rounded-xl p-2 border border-[#231F1C]/10"><strong>20% Tabungan</strong><div className="text-[#1E6F50] font-bold tabular-nums">Rp 2.000.000</div></div>
                        <div className="bg-white rounded-xl p-2 border border-[#231F1C]/10"><strong>20% Cicilan</strong><div className="text-[#5C544D] tabular-nums">Rp 2.000.000</div></div>
                        <div className="bg-white rounded-xl p-2 border border-[#231F1C]/10"><strong>10% Sedekah</strong><div className="text-[#AE421F] font-bold tabular-nums">Rp 1.000.000</div></div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {dockTab === 'inbox' && (
                <div className="space-y-3">
                  <div>
                    <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#AE421F]">AUTO-SYNC MUTASI DEMO</div>
                    <h3 className="font-extrabold text-[18px]">Inbox Konfirmasi Draft</h3>
                  </div>
                  {pendingDrafts.length === 0 ? (
                    <div className={`rounded-2xl border p-5 text-center ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
                      <div className="font-extrabold text-[13px] text-[#1E6F50]">Semua draft DEMO beres!</div>
                      <p className="text-[11px] opacity-75 mt-1">Tekan Reset DEMO di atas jika ingin mencoba lagi.</p>
                    </div>
                  ) : (
                    pendingDrafts.map((d) => (
                      <div key={d.id} className={`rounded-2xl border p-3.5 shadow-sm ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/12'}`}>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="px-2 py-0.5 rounded-full bg-[#EDF4FB] text-[#1E5A8A] font-bold">{d.src}</span>
                          <span className="opacity-70 font-semibold">{d.wallet}</span>
                        </div>
                        <div className="mt-2 flex items-baseline justify-between gap-2">
                          <div className="font-extrabold text-[13.5px]">{d.note}</div>
                          <div className="font-extrabold text-[14px] text-[#AE421F] tabular-nums">-{fmtIDR(d.amount)}</div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => setPendingDrafts((p) => p.filter((x) => x.id !== d.id))} className="py-1.5 rounded-xl border border-current/15 text-[11px] font-bold opacity-80">
                            Abaikan ✕
                          </button>
                          <button type="button" onClick={() => handleApproveDraft(d)} className="py-1.5 rounded-xl bg-[#1E6F50] text-white text-[11px] font-extrabold shadow-sm">
                            Sahkan ✓
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {dockTab === 'lainnya' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-[17px]">12 Ruang Kerja &amp; Ritme</h3>
                    <div className="flex gap-1 bg-[#F2EBE1] p-0.5 rounded-full text-[10px] font-bold text-[#231F1C]">
                      <button type="button" onClick={() => setLainnyaSub('12')} className={lainnyaSub === '12' ? 'px-2.5 py-1 rounded-full bg-[#231F1C] text-white' : 'px-2.5 py-1 rounded-full'}>12 Ruang</button>
                      <button type="button" onClick={() => setLainnyaSub('ritme')} className={lainnyaSub === 'ritme' ? 'px-2.5 py-1 rounded-full bg-[#231F1C] text-white' : 'px-2.5 py-1 rounded-full'}>Ritme</button>
                    </div>
                  </div>
                  {lainnyaSub === '12' ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        {MODULES_12.map((m, i) => (
                          <button key={m.num} type="button" onClick={() => setModIdx(i)} className={modIdx === i ? 'py-1.5 px-2 rounded-xl bg-[#AE421F] text-white text-[10.5px] font-extrabold text-left truncate' : 'py-1.5 px-2 rounded-xl bg-white text-[#231F1C] border border-[#231F1C]/10 text-[10.5px] font-bold text-left truncate'}>
                            {m.num}. {m.short}
                          </button>
                        ))}
                      </div>
                      <div className={`rounded-2xl border p-3.5 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/12'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-extrabold text-[14.5px]">{activeMod.title}</h4>
                          <span className="px-2 py-0.5 rounded-full bg-[#F2EBE1] text-[#5C544D] text-[9px] font-bold shrink-0">{activeMod.phase}</span>
                        </div>
                        <p className="mt-1 text-[11.5px] opacity-85 leading-relaxed">{activeMod.desc}</p>
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {activeMod.features.map((f) => (
                            <span key={f} className="px-2 py-0.5 rounded-full bg-[#F2EBE1] text-[#231F1C] text-[10px] font-bold">{f}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        {RITME_DATA.map((r, i) => (
                          <button key={r.label} type="button" onClick={() => setRitmeIdx(i)} className={ritmeIdx === i ? 'py-1.5 rounded-xl bg-[#231F1C] text-white text-[10.5px] font-bold' : 'py-1.5 rounded-xl bg-white text-[#231F1C] border border-[#231F1C]/12 text-[10.5px] font-bold'}>
                            {r.label}
                          </button>
                        ))}
                      </div>
                      <div className={`rounded-2xl border p-3.5 ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/12'}`}>
                        <div className="text-[10px] font-extrabold text-[#AE421F]">{activeRitme.time} · {activeRitme.dur}</div>
                        <h4 className="font-extrabold text-[14.5px] mt-0.5">{activeRitme.title}</h4>
                        <p className="mt-1 text-[11.5px] opacity-85">{activeRitme.desc}</p>
                        <p className="mt-2 rounded-xl bg-[#F2EBE1] text-[#231F1C] p-2.5 text-[11px] font-bold">{activeRitme.flow}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* BILAH CATAT KILAT ASLI */}
              <div className="pt-2 border-t border-current/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10.5px] font-extrabold">Bilah Catat Kilat (Asli)</span>
                  <span className="text-[10px] font-bold opacity-75 tabular-nums">Cicipan Pintar: <strong className="text-[#AE421F]">{aiQuotaLeft}</strong>/4</span>
                </div>

                {previewDrafts.length > 0 && (
                  <div className="mb-2.5 rounded-3xl border border-[#231F1C]/15 bg-white text-[#231F1C] shadow-lg overflow-hidden">
                    <div className="px-3.5 py-2 bg-[#F2EBE1]/70 border-b border-[#231F1C]/10 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold">{previewTitle}</span>
                      <span className="text-[11px] font-extrabold text-[#AE421F] tabular-nums">{fmtIDR(previewDrafts.reduce((s, i) => s + i.amount, 0))}</span>
                    </div>
                    <div className="p-2.5 space-y-1.5 max-h-40 overflow-y-auto">
                      {previewDrafts.map((it) => (
                        <div key={it.id} className="rounded-xl border border-[#231F1C]/10 bg-[#FAF7F2] p-2 flex items-center justify-between gap-2">
                          <div className="min-w-0"><div className="text-[11.5px] font-bold truncate">{it.label}</div><div className="text-[9.5px] text-[#5C544D]">{it.cat}</div></div>
                          <span className={`text-[12px] font-extrabold tabular-nums ${it.type === 'INCOME' ? 'text-[#1E6F50]' : 'text-[#AE421F]'}`}>{it.type === 'INCOME' ? '+' : '-'}{fmtIDR(it.amount)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="px-3 py-2 bg-[#FAF7F2] border-t border-[#231F1C]/10 flex items-center justify-between">
                      <button type="button" onClick={() => setPreviewDrafts([])} className="px-3 py-1.5 rounded-full border border-[#231F1C]/15 text-[11px] font-bold text-[#5C544D]">Batal</button>
                      <button type="button" onClick={handleSaveAllDrafts} className="px-4 py-1.5 rounded-full bg-[#AE421F] text-white text-[11px] font-extrabold">Simpan Semua ({previewDrafts.length})</button>
                    </div>
                  </div>
                )}

                {showSoftGate && (
                  <div className="mb-2.5 rounded-2xl border border-[#C9A24B]/40 bg-[#FDF6E7] p-3 text-[#231F1C]">
                    <p className="text-[11.5px] font-extrabold">Cicipan gratis fitur pintar habis</p>
                    <p className="text-[10.5px] mt-0.5">Catat ketik manual tetap bebas selamanya! Untuk suara &amp; foto struk sepuasnya, amankan Harga Awal.</p>
                    <div className="mt-2 flex gap-1.5">
                      <a href="#promo-early-access" className="px-3 py-1 rounded-full bg-[#AE421F] text-white text-[10.5px] font-bold">Lihat Rp49.900</a>
                      <button type="button" onClick={() => setShowSoftGate(false)} className="px-3 py-1 rounded-full bg-white border border-[#231F1C]/15 text-[10.5px] font-bold">Lanjut Ketik</button>
                    </div>
                  </div>
                )}

                {!recording && previewDrafts.length === 0 && (
                  liveDetected.length > 0 ? (
                    <button type="button" onClick={() => { setPreviewTitle('Pratinjau Ketik Cepat'); setPreviewDrafts(liveDetected); }} className="w-full mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[#AE421F]/35 bg-white px-3 py-1.5 text-left text-[10.5px] text-[#231F1C] shadow-sm">
                      <span className="truncate font-semibold">{liveDetected.length} catatan terdeteksi</span>
                      <span className="shrink-0 font-extrabold text-[#AE421F]">Tinjau →</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 overflow-x-auto sakuruma-no-scrollbar pb-2">
                      {['Kopi 25k', 'Sate 15k, Bensin 50rb', 'Gaji 5jt'].map((h) => (
                        <button key={h} type="button" onClick={() => { setInputText(h); setPreviewTitle('Pratinjau Ketik Cepat'); setPreviewDrafts(parseNatural(h)); }} className="shrink-0 rounded-full border border-[#231F1C]/15 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#5C544D] hover:border-[#AE421F] hover:text-[#231F1C]">
                          {h}
                        </button>
                      ))}
                    </div>
                  )
                )}

                {recording ? (
                  <div className="flex items-center gap-2 rounded-full border-[1.5px] border-[#AE421F]/50 bg-[#FAF7F2] p-1.5 text-[#231F1C] shadow-lg">
                    <button type="button" onClick={() => stopVoiceSim(false)} className="w-9 h-9 shrink-0 rounded-full border border-[#231F1C]/12 bg-white text-[#5C544D]">✕</button>
                    <div className="flex-1 min-w-0 px-1">
                      <div className="flex justify-between text-[9px] font-bold">
                        <span className="text-[#AE421F]">Mendengarkan...</span>
                        <span className="tabular-nums">00:0{voiceSec} / 00:45</span>
                      </div>
                      <div className="mt-1 flex h-3.5 items-center justify-center gap-1">
                        {[0, 0.1, 0.2, 0.3, 0.15, 0.25, 0.35, 0.05].map((d, i) => (
                          <span key={i} className="sakuruma-wave w-1 h-full rounded-full bg-[#AE421F]" style={{ animationDelay: `${d}s` }} />
                        ))}
                      </div>
                    </div>
                    <button type="button" onClick={() => stopVoiceSim(true)} className="h-9 shrink-0 rounded-full bg-[#AE421F] px-3 text-[11px] font-extrabold text-white">Selesai</button>
                  </div>
                ) : (
                  <form onSubmit={(e) => { e.preventDefault(); const p = parseNatural(inputText); if (p.length) { setPreviewTitle('Pratinjau Ketik Cepat'); setPreviewDrafts(p); } }} className="flex items-center gap-1.5 rounded-full border-[1.5px] border-[#E2D9CE] bg-[#FAF7F2] p-1.5 text-[#231F1C] shadow-md">
                    <button type="button" onClick={triggerScanSim} aria-label="Foto struk pintar" className="w-9 h-9 shrink-0 rounded-full border border-[#231F1C]/12 bg-white flex items-center justify-center">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                    </button>
                    <input ref={inputRef} type="text" value={inputText} onChange={(e) => setInputText(e.target.value)} placeholder="Cth: Sate 15k, Gaji 5jt..." className="min-w-0 flex-1 bg-transparent px-1.5 text-[12.5px] font-medium focus:outline-none" />
                    {inputText.trim() ? (
                      <button type="submit" aria-label="Tinjau catatan" className="w-9 h-9 shrink-0 rounded-full bg-[#AE421F] text-white flex items-center justify-center">→</button>
                    ) : (
                      <button type="button" onClick={startVoiceSim} aria-label="Rekam suara pintar" className="relative w-9 h-9 shrink-0 rounded-full bg-[#AE421F] text-white flex items-center justify-center">
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
                        <span className="absolute -right-1 -top-1 rounded-full bg-[#EBF6F0] border border-[#CCE7D9] px-1 py-0.5 text-[7.5px] font-extrabold leading-none text-[#1E6F50]">
                          {aiQuotaLeft > 0 ? `${aiQuotaLeft}/4` : 'PRO'}
                        </span>
                      </button>
                    )}
                  </form>
                )}
              </div>
            </div>

            {/* Bottom Dock Asli Sakuruma */}
            <nav className={`border-t px-2 py-2 grid grid-cols-5 items-center text-center ${simDark ? 'bg-[#221F1D] border-[#3A342F]' : 'bg-white border-[#231F1C]/10'}`}>
              <button type="button" onClick={() => setDockTab('beranda')} className={`text-[10px] ${dockTab === 'beranda' ? 'text-[#AE421F] font-extrabold' : 'opacity-65 font-semibold'}`}>Beranda</button>
              <button type="button" onClick={() => setDockTab('anggaran')} className={`text-[10px] ${dockTab === 'anggaran' ? 'text-[#AE421F] font-extrabold' : 'opacity-65 font-semibold'}`}>Anggaran</button>
              <div className="flex justify-center">
                <button type="button" onClick={() => inputRef.current?.focus()} className="w-11 h-11 -mt-5 rounded-full bg-[#AE421F] text-white shadow-lg flex items-center justify-center border-4 border-[#FAF7F2] font-extrabold text-lg" aria-label="Catat kilat">+</button>
              </div>
              <button type="button" onClick={() => setDockTab('inbox')} className={`relative text-[10px] ${dockTab === 'inbox' ? 'text-[#AE421F] font-extrabold' : 'opacity-65 font-semibold'}`}>
                Inbox{pendingDrafts.length > 0 ? ` (${pendingDrafts.length})` : ''}
              </button>
              <button type="button" onClick={() => setDockTab('lainnya')} className={`text-[10px] ${dockTab === 'lainnya' ? 'text-[#AE421F] font-extrabold' : 'opacity-65 font-semibold'}`}>12 Ruang</button>
            </nav>
          </div>
        </section>

        {/* SEKSI 3: HARGA AWAL + CTA LYNK.ID */}
        <section id="promo-early-access" ref={earlyRef} className="bg-[#F2EBE1] px-5 py-10 border-b border-[#231F1C]/10">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#AE421F] mb-2">Harga Awal Transparan</div>
          <h2 className="font-extrabold text-[24px] leading-[1.18] tracking-[-0.02em] text-[#231F1C]">
            Sekali bayar untuk <span className="text-[#AE421F]">selamanya</span>, bebas tagihan bulanan.
          </h2>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-[#231F1C] text-[#FAF7F2] p-3 border-2 border-[#AE421F] shadow-md">
              <span className="inline-block px-2 py-0.5 rounded-full bg-[#AE421F] text-white text-[9px] font-extrabold uppercase">Aktif</span>
              <div className="mt-1.5 text-[10.5px] text-[#FAF7F2]/75">Gelombang 1</div>
              <div className="font-extrabold text-[15px] text-white tabular-nums mt-0.5">Rp49.900</div>
              <div className="text-[9.5px] text-emerald-300 font-bold mt-0.5">Sekali bayar</div>
            </div>
            <div className="rounded-2xl bg-white/85 text-[#231F1C] p-3 border border-[#231F1C]/12">
              <span className="inline-block px-2 py-0.5 rounded-full bg-[#F2EBE1] text-[#5C544D] text-[9px] font-bold uppercase">Berikutnya</span>
              <div className="mt-1.5 text-[10.5px] text-[#5C544D]">Gelombang 2</div>
              <div className="font-extrabold text-[15px] tabular-nums mt-0.5">Rp99.900</div>
              <div className="text-[9.5px] text-[#5C544D] mt-0.5">Sekali bayar</div>
            </div>
            <div className="rounded-2xl bg-white/55 text-[#5C544D] p-3 border border-[#231F1C]/10">
              <span className="inline-block px-2 py-0.5 rounded-full bg-[#F2EBE1] text-[9px] font-bold uppercase">Reguler</span>
              <div className="mt-1.5 text-[10.5px]">Harga Nanti</div>
              <div className="font-extrabold text-[14px] line-through tabular-nums mt-0.5">Rp59.900</div>
              <div className="text-[9.5px] mt-0.5">per bulan</div>
            </div>
          </div>

          <div className="mt-5 rounded-[28px] sakuruma-lynk-pass text-[#FAF7F2] p-5 shadow-2xl border border-white/10">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-white/12">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#C9A24B]">Kartu Akses Seumur Hidup</span>
                <div className="font-extrabold text-[18px] text-white mt-0.5">{passOwner.trim() || 'Ruang Keluarga Kamu'}</div>
              </div>
              <div className="text-right">
                <div className="font-extrabold text-[22px] text-white tabular-nums leading-none">Rp49.900</div>
                <div className="text-[10px] text-emerald-300 font-semibold mt-1">1× bayar · 1 rumah</div>
              </div>
            </div>
            <div className="mt-3.5">
              <label htmlFor="promo-pass-name" className="text-[10.5px] font-semibold text-[#FAF7F2]/75 block mb-1">Tulis nama ruangmu (opsional):</label>
              <input id="promo-pass-name" type="text" maxLength={28} value={passOwner} onChange={(e) => setPassOwner(e.target.value)} placeholder="Misal: Keluarga Nadia, atau Tabungan Raka" className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-[12.5px] font-semibold text-white placeholder:text-[#FAF7F2]/45 focus:outline-none focus:border-[#C9A24B]" />
            </div>
            <div className="mt-3.5 rounded-2xl bg-white/8 border border-white/10 p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold text-[#FAF7F2]/80">Bandingkan jika pakai:</span>
                <div className="flex gap-1">
                  {([12, 24] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setSaveMonths(m)} className={saveMonths === m ? 'px-2.5 py-1 rounded-lg bg-[#C9A24B] text-[#231F1C] text-[10.5px] font-extrabold' : 'px-2.5 py-1 rounded-lg bg-white/10 text-[#FAF7F2] text-[10.5px] font-bold'}>
                      {m === 12 ? '1 Tahun' : '2 Tahun'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] text-[#FAF7F2]/70">Kamu menghemat sekitar</span>
                <span className="font-extrabold text-[16px] text-emerald-300 tabular-nums">Rp {savedAmount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}</span>
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              <a href={PROMO_CFG.lynkUrl} target="_blank" rel="noopener noreferrer" className="w-full py-3.5 px-4 rounded-2xl bg-[#AE421F] hover:bg-[#C84C24] text-white font-extrabold text-[14.5px] shadow-lg transition flex items-center justify-center gap-2">
                <span>Amankan Akses via Lynk.id · Rp49.900 →</span>
              </a>
              <p className="text-center text-[10.5px] text-[#FAF7F2]/70">Pembayaran otomatis 24 jam lewat Lynk.id (QRIS, e-Wallet, &amp; Transfer Bank)</p>
              <button type="button" onClick={onEnterApp} className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-[#FAF7F2] border border-white/15 font-bold text-[12px] transition">
                Belum yakin? Masuk &amp; coba versi gratis dulu →
              </button>
            </div>
          </div>
        </section>

        {/* SEKSI 4: FAQ */}
        <section className="bg-[#FAF7F2] px-5 py-10 border-b border-[#231F1C]/10">
          <h2 className="font-extrabold text-[23px] leading-[1.2] tracking-[-0.02em] text-[#231F1C]">
            Jawaban jujur sebelum kamu <span className="text-[#AE421F]">mulai</span>.
          </h2>
          <div className="mt-5 space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`rounded-2xl overflow-hidden border transition ${isOpen ? 'border-[#AE421F]/40 bg-white' : 'border-[#231F1C]/10 bg-[#F2EBE1]/50'}`}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpenFaq(isOpen ? -1 : idx)} className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3">
                    <span className="font-bold text-[13.5px] text-[#231F1C]">{item.q}</span>
                    <span className="text-xs font-bold">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && <div className="px-4 pb-4 text-[12.5px] text-[#3D3530] leading-relaxed">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </section>

        <footer className="bg-[#231F1C] text-[#FAF7F2]/80 px-5 pt-8 pb-24 text-center">
          <div className="flex items-center justify-center gap-2">
            <img src="/promo/icon.webp" alt="Logo Sakuruma" className="w-7 h-7 rounded-lg" />
            <span className="font-extrabold text-[15px] text-white">Sakuruma</span>
          </div>
          <p className="mt-2 text-[12px] text-[#FAF7F2]/70 max-w-[320px] mx-auto leading-relaxed">
            Ruang keuangan pribadi &amp; keluarga yang tenang, jujur, dan sepenuhnya milikmu.
          </p>
          <p className="mt-4 text-[10.5px] text-[#FAF7F2]/45">© 2027 Sakuruma · Dibangun dengan tenang di Indonesia</p>
        </footer>

        <div className={`fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[456px] z-40 transition-all duration-300 ${showStickyCta ? 'opacity-100 translate-y-0' : 'opacity-0 pointer-events-none translate-y-4'}`}>
          <div className="rounded-2xl bg-[#231F1C]/95 backdrop-blur-md text-[#FAF7F2] px-4 py-2.5 shadow-2xl border border-white/12 flex items-center justify-between gap-3">
            <div className="leading-tight min-w-0">
              <div className="font-extrabold text-[14px] text-white tabular-nums">Rp49.900</div>
              <div className="text-[10.5px] text-[#FAF7F2]/75 truncate">Sekali bayar seumur hidup · via Lynk.id</div>
            </div>
            <a href="#promo-early-access" className="px-4 py-2 rounded-xl bg-[#AE421F] text-white font-bold text-[12px] shrink-0">Amankan Sekarang</a>
          </div>
        </div>

        {toast && (
          <div role="status" aria-live="polite" className="fixed left-1/2 -translate-x-1/2 bottom-[88px] z-50 px-4 py-2.5 rounded-full bg-[#231F1C] text-white text-[12px] font-semibold shadow-xl max-w-[90vw] text-center">
            {toast}
          </div>
        )}

        {zoomItem && (
          <div role="dialog" aria-modal="true" onClick={() => setZoomItem(null)} className="fixed inset-0 z-50 bg-[#18120E]/85 backdrop-blur-sm flex flex-col items-center justify-center p-4">
            <div className="flex flex-col items-center max-w-[92vw]" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => setZoomItem(null)} className="self-end mb-2 px-3 py-1.5 rounded-full bg-white text-[#231F1C] text-[12px] font-bold shadow-lg">Tutup ✕</button>
              <img src={zoomItem.src} alt={zoomItem.caption} className="max-h-[78vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/15 bg-[#FAF7F2]" />
              <p className="mt-2.5 text-[12px] text-white/90 font-medium text-center max-w-[360px]">{zoomItem.caption}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default PromoLandingGate;
