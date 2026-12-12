import { useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon } from '../components/ui/StitchGraphics';
import { EASE_PREMIUM } from '../components/ui/MotionPrimitives';
import { CURRENT_APP_VERSION } from '../lib/appVersion';

interface LandingPageProps {
  onEnterApp: () => void;
}

type PreviewScreenId = 'dashboard' | 'berdua' | 'maintenance' | 'calendar';

const PREVIEW_TABS: Array<{ id: PreviewScreenId; label: string; icon: string }> = [
  { id: 'dashboard', label: 'Kas Rumah', icon: 'home' },
  { id: 'berdua', label: 'Berdua', icon: 'favorite' },
  { id: 'maintenance', label: 'Perawatan', icon: 'build' },
  { id: 'calendar', label: 'Kalender', icon: 'calendar_month' },
];

const FAQS = [
  {
    q: 'Apakah data keuangan keluarga saya disimpan di server orang lain?',
    a: 'Tidak. Dengan mode 1-Klik Google Drive, seluruh database (Google Sheets) dan foto struk tersimpan langsung di Google Drive pribadi Anda sendiri. Sakuruma tidak menjual atau mengintip data keluarga Anda.',
  },
  {
    q: 'Apakah perlu mengunduh aplikasi berat dari App Store atau Play Store?',
    a: 'Tidak perlu. Sakuruma dibangun sebagai Progressive Web App (PWA) modern yang bisa langsung dibuka dari browser HP/laptop dan dipasang ke layar utama dalam 2 detik tanpa membebani memori.',
  },
  {
    q: 'Bagaimana cara kerja Auto-Scan Gmail & Scan Struk AI?',
    a: 'Anda bisa memfoto struk belanja atau bukti transfer QRIS agar Gemini AI langsung mengisi nominal dan kategorinya, atau memasang Apps Script privat di Google Sheet Anda sendiri untuk membaca mutasi bank tanpa audit berbayar.',
  },
  {
    q: 'Apakah pasangan dan anak bisa punya dompet terpisah?',
    a: 'Bisa. Kepala Keluarga dan Pasangan bisa memantau Kas Bersama sekaligus menjaga Dompet Pribadi masing-masing, sementara akun Anak hanya melihat dompet & target tabungannya sendiri.',
  },
];

export default function LandingPage({ onEnterApp }: LandingPageProps) {
  const [activeScreen, setActiveScreen] = useState<PreviewScreenId>('dashboard');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 220, damping: 32, restDelta: 0.001 });

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#231F1C] selection:bg-[#FBEAE3] selection:text-[#AE421F]">
      {/* Scroll Progress Hairline */}
      <motion.div
        style={{ scaleX }}
        className="fixed top-0 right-0 left-0 z-50 h-[3px] origin-left bg-gradient-to-r from-[#AE421F] via-[#E57A54] to-[#1E6F50]"
      />

      {/* Floating Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#E2D9CE]/80 bg-[#FAF7F2]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#AE421F] text-white shadow-sm">
              <SakurumaLogo className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[#231F1C]">Sakuruma</span>
                <span className="rounded-full bg-[#FBEAE3] px-2 py-0.5 text-[10px] font-bold text-[#AE421F]">
                  v{CURRENT_APP_VERSION}
                </span>
              </div>
              <p className="hidden text-[10px] font-medium text-[#5C544D] sm:block">
                Ruang Keuangan Pribadi &amp; Keluarga Serumah
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-semibold text-[#5C544D] md:flex">
            <a href="#preview" className="transition-colors hover:text-[#AE421F]">Pratinjau</a>
            <a href="#keunggulan" className="transition-colors hover:text-[#AE421F]">Keunggulan</a>
            <a href="#faq" className="transition-colors hover:text-[#AE421F]">FAQ</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onEnterApp}
              className="rounded-full px-3.5 py-2 text-xs font-bold text-[#231F1C] transition-colors hover:bg-[#F3EDE4]"
            >
              Masuk
            </button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={onEnterApp}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#AE421F] px-4 py-2 text-xs font-bold text-white shadow-sm"
            >
              <span>Coba Gratis</span>
              <MatIcon name="arrow_forward" size={15} />
            </motion.button>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden px-4 pt-12 pb-16 sm:px-6 sm:pt-20 sm:pb-24">
        {/* Ambient Soft Blobs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#FBEAE3] opacity-70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-40 -left-24 h-72 w-72 rounded-full bg-[#EBF6F0] opacity-70 blur-3xl"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-12">
          {/* Left Copy */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: EASE_PREMIUM }}
            className="space-y-6 lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E2D9CE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5C544D] shadow-xs">
              <span className="flex h-2 w-2 rounded-full bg-[#1E6F50]" />
              <span>100% Privat di Google Drive Sendiri · PWA Siap Pakai</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-[#231F1C] sm:text-5xl">
              Tenang bareng,{' '}
              <span className="bg-gradient-to-r from-[#AE421F] to-[#D4623C] bg-clip-text text-transparent">
                tercatat rapi
              </span>{' '}
              di rumah sendiri.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#5C544D]">
              Satukan kas rumah tangga, dompet pribadi, perawatan aset, kalender pengingat, hingga ruang obrolan
              berdua dalam satu aplikasi hangat yang tetap menjaga privasi keluarga.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ scale: 1.025, y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={onEnterApp}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#AE421F] px-6 text-sm font-bold text-white shadow-[0_12px_28px_rgba(174,66,31,0.28)]"
              >
                <span>Mulai Uji Coba Gratis (100 Transaksi)</span>
                <MatIcon name="arrow_forward" size={18} />
              </motion.button>
              <a
                href="#preview"
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[#E2D9CE] bg-white px-5 text-sm font-semibold text-[#231F1C] transition-colors hover:bg-[#F3EDE4]"
              >
                <MatIcon name="smartphone" size={17} />
                <span>Lihat Pratinjau</span>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 sm:max-w-md">
              {[
                { val: '1-Klik', label: 'Google Drive Privat' },
                { val: '0 CASA', label: 'Gmail Bridge Aman' },
                { val: 'PWA', label: 'Ringan di HP & Web' },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-[#E2D9CE] bg-white/80 p-3">
                  <div className="text-base font-extrabold text-[#231F1C]">{s.val}</div>
                  <div className="text-[11px] font-medium text-[#5C544D]">{s.label}</div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Right Interactive Live Phone Showcase */}
          <motion.div
            id="preview"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.12, ease: EASE_PREMIUM }}
            className="flex flex-col items-center gap-4 lg:col-span-6"
          >
            {/* Interactive Screen Switcher */}
            <div className="flex flex-wrap justify-center gap-1.5 rounded-full border border-[#E2D9CE] bg-white p-1.5 shadow-xs">
              {PREVIEW_TABS.map((t) => {
                const active = activeScreen === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveScreen(t.id)}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      active ? 'text-white' : 'text-[#5C544D] hover:text-[#231F1C]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="landing-preview-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-[#231F1C]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      <MatIcon name={t.icon} size={14} />
                      {t.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Phone Frame */}
            <div className="w-full max-w-[340px] rounded-[36px] border-[6px] border-[#231F1C] bg-[#FAF7F2] p-4 shadow-[0_24px_60px_rgba(35,31,28,0.18)]">
              <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-[#E2D9CE]" />

              <AnimatePresence mode="wait">
                {activeScreen === 'dashboard' && (
                  <motion.div
                    key="scr_dash"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                    className="space-y-3"
                  >
                    <div className="rounded-2xl bg-[#191715] p-4 text-[#F5EFE8]">
                      <div className="flex items-center justify-between text-[10px] text-[#BFB5AA]">
                        <span>Total Saldo Rumah</span>
                        <span className="rounded-full bg-[#1E6F50]/30 px-2 py-0.5 text-[#5CD6A3]">Arus Kas Sehat</span>
                      </div>
                      <div className="mt-1 text-2xl font-extrabold tabular-nums">Rp 28.450.000</div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl bg-white/5 p-2">
                          <div className="text-[#BFB5AA]">Pemasukan</div>
                          <div className="font-bold text-[#5CD6A3]">+Rp 14,8 jt</div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-2">
                          <div className="text-[#BFB5AA]">Pengeluaran</div>
                          <div className="font-bold text-[#E57A54]">Rp 6,9 jt</div>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-2xl border border-[#F3D7CC] bg-[#FCF0EA] p-3">
                        <div className="text-[10px] font-bold text-[#AE421F]">Kas Bersama</div>
                        <div className="mt-0.5 font-extrabold">Rp 18,2 jt</div>
                      </div>
                      <div className="rounded-2xl border border-[#CBE6D8] bg-[#EBF6F0] p-3">
                        <div className="text-[10px] font-bold text-[#1B6649]">Dompet Pribadi</div>
                        <div className="mt-0.5 font-extrabold">Rp 10,25 jt</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl border border-[#E2D9CE] bg-white p-3 text-xs">
                      <span className="font-semibold">Scan Struk Gemini AI</span>
                      <span className="rounded-full bg-[#FBEAE3] px-2.5 py-0.5 text-[10px] font-bold text-[#AE421F]">
                        Otomatis
                      </span>
                    </div>
                  </motion.div>
                )}

                {activeScreen === 'berdua' && (
                  <motion.div
                    key="scr_berdua"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                    className="space-y-3 text-center"
                  >
                    <div>
                      <div className="text-lg font-extrabold text-[#8E4F57]">Berdua</div>
                      <div className="text-[11px] text-[#8E4F57]/80">Hubungan yang baik dibangun dari hal kecil.</div>
                    </div>
                    <div className="relative mx-auto w-44 -rotate-2 rounded-xl border border-[#E2D9CE] bg-white p-2 pb-3 shadow-sm">
                      <div className="mx-auto -mt-4 mb-1 h-4 w-12 rounded-[2px] bg-[#E6D6A6]/80" />
                      <div className="flex aspect-square items-center justify-center rounded-lg bg-[#EFEBE3] text-[#8C8377]">
                        <MatIcon name="favorite" size={28} />
                      </div>
                      <div className="mt-2 text-xs font-bold">Kita, hari ini</div>
                    </div>
                    <div className="rounded-2xl bg-[#FBF0F2] p-3 text-left text-[11px] text-[#7D4149]">
                      <div className="font-bold">Yuk lebih sering ngobrol berdua</div>
                      <div>Jadwalkan Date Night &amp; putar Date Roulette hemat.</div>
                    </div>
                  </motion.div>
                )}

                {activeScreen === 'maintenance' && (
                  <motion.div
                    key="scr_maint"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                    className="space-y-3"
                  >
                    <div className="rounded-2xl bg-[#F6EFE6] p-3.5 text-center">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#C2844F] text-white">
                        <MatIcon name="directions_car" size={20} />
                      </div>
                      <div className="mt-1.5 text-sm font-extrabold">Mobil Keluarga</div>
                      <div className="text-[10px] text-[#5C544D]">Odometer 12.450 km</div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[10px]">
                        <div className="rounded-xl bg-white p-2">
                          <div className="text-[#5C544D]">Servis berikut</div>
                          <div className="font-bold">28 Des 2026</div>
                        </div>
                        <div className="rounded-xl bg-white p-2">
                          <div className="text-[#5C544D]">STNK / Pajak</div>
                          <div className="font-bold">14 Apr 2027</div>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2 rounded-2xl border border-[#E2D9CE] bg-white p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">Oli mesin</span>
                        <span className="rounded-full bg-[#EBF6F0] px-2 py-0.5 text-[10px] font-bold text-[#1B6649]">
                          146 hari lagi
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F3EDE4]">
                        <div className="h-full w-1/4 rounded-full bg-[#1E6F50]" />
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeScreen === 'calendar' && (
                  <motion.div
                    key="scr_cal"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                    className="space-y-3"
                  >
                    <div className="rounded-2xl border border-[#E2D9CE] bg-white p-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Desember 2026</span>
                        <span className="rounded-full bg-[#FBEAE3] px-2 py-0.5 text-[10px] text-[#AE421F]">
                          Google Cal Sync
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[10px]">
                        {Array.from({ length: 14 }, (_, i) => i + 1).map((d) => (
                          <div
                            key={d}
                            className={`rounded-lg py-1.5 font-bold ${
                              d === 12 ? 'bg-[#AE421F] text-white' : 'bg-[#FAF7F2] text-[#231F1C]'
                            }`}
                          >
                            {d}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#191715] p-3 text-xs text-[#F5EFE8]">
                      <div className="font-bold">Rekap Otomatis 1 Tempat</div>
                      <div className="mt-0.5 text-[11px] text-[#BFB5AA]">
                        Transaksi harian, STNK, servis mobil &amp; Date Night terangkum rapi.
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </section>

      {/* BENTO FEATURES SECTION */}
      <section id="keunggulan" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="rounded-full bg-[#FBEAE3] px-3 py-1 text-xs font-bold text-[#AE421F]">
            Dirancang untuk Keluarga Indonesia
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#231F1C]">
            Lebih dari sekadar pencatat pengeluaran
          </h2>
          <p className="mt-2 text-sm text-[#5C544D]">
            Setiap detail dibuat untuk mengurangi drama akhir bulan sekaligus menjaga kedekatan pasangan &amp; keluarga.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            {
              icon: 'cloud_done',
              tone: 'bg-[#EBF6F0] text-[#1B6649]',
              title: 'Database di Google Drive Sendiri',
              desc: '1-Klik sambungkan Google Drive & Sheets pribadi Anda. Data 100% milik keluarga dan bisa diimpor dari Excel kapan saja.',
            },
            {
              icon: 'auto_awesome',
              tone: 'bg-[#FCF0EA] text-[#AE421F]',
              title: 'Scan Struk AI & Gmail Privat',
              desc: 'Foto struk belanja langsung jadi transaksi lewat Gemini AI, plus Apps Script Gmail pribadi bebas audit berbayar.',
            },
            {
              icon: 'favorite',
              tone: 'bg-[#FBF0F2] text-[#8E4F57]',
              title: 'Ruang Berdua & Ular Tangga',
              desc: 'Polaroid pasangan, Love Timeline, Check-In Mingguan, hingga permainan Ular Tangga & Kartu Obrolan Keluarga.',
            },
            {
              icon: 'build',
              tone: 'bg-[#FDF6E7] text-[#8F5700]',
              title: 'Perawatan Aset & STNK',
              desc: 'Pantau servis mobil, ganti oli, cuci AC, dan jatuh tempo STNK dengan 1-klik catat biaya langsung ke transaksi.',
            },
            {
              icon: 'calendar_month',
              tone: 'bg-[#EDF4FB] text-[#1E5A8A]',
              title: 'Kalender Keluarga Terpadu',
              desc: 'Semua transaksi harian, jadwal servis, dan Date Night terekap di satu kalender dengan pengingat Google Calendar.',
            },
            {
              icon: 'notifications_active',
              tone: 'bg-[#F3EFFA] text-[#5A4099]',
              title: 'PWA Ringan & Update Otomatis',
              desc: 'Langsung instal dari browser HP, kunci cepat pakai PIN, notifikasi PWA, dan info update versi otomatis.',
            },
          ].map((feat, idx) => (
            <motion.div
              key={feat.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: idx * 0.05, ease: EASE_PREMIUM }}
              whileHover={{ y: -4 }}
              className="rounded-3xl border border-[#E2D9CE] bg-white p-6 shadow-xs transition-shadow hover:shadow-md"
            >
              <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${feat.tone}`}>
                <MatIcon name={feat.icon} size={22} />
              </div>
              <h3 className="mt-4 text-base font-extrabold text-[#231F1C]">{feat.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C544D]">{feat.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <h2 className="text-center text-2xl font-extrabold tracking-tight text-[#231F1C]">
          Pertanyaan yang Sering Ditanyakan
        </h2>
        <div className="mt-6 space-y-3">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-[#E2D9CE] bg-white"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-bold text-[#231F1C]"
                >
                  <span>{item.q}</span>
                  <MatIcon name={open ? 'expand_less' : 'expand_more'} size={20} className="shrink-0 text-[#5C544D]" />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                      className="overflow-hidden"
                    >
                      <p className="border-t border-[#E2D9CE]/60 px-5 py-3.5 text-xs leading-relaxed text-[#5C544D]">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* FINAL DARK SIGNATURE CTA */}
      <section className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[32px] bg-[#191715] px-6 py-12 text-center text-[#F5EFE8] shadow-2xl sm:px-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 left-1/2 h-56 w-96 -translate-x-1/2 rounded-full bg-[#AE421F]/35 blur-3xl"
          />
          <div className="relative space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#E57A54]">
              <MatIcon name="verified_user" size={14} />
              <span>Gratis Uji Coba 100 Transaksi · Tanpa Kartu Kredit</span>
            </span>
            <h2 className="mx-auto max-w-xl text-2xl font-extrabold tracking-tight sm:text-4xl">
              Rumah yang tertata. Pikiran lebih tenang.
            </h2>
            <p className="mx-auto max-w-lg text-sm text-[#BFB5AA]">
              Mulai rapikan kas keluarga, jadwal perawatan aset, dan obrolan hangat berdua di Sakuruma hari ini.
            </p>
            <div className="pt-2">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={onEnterApp}
                className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-[#E57A54] px-7 text-sm font-extrabold text-[#191715] shadow-lg"
              >
                <span>Buka Aplikasi Sakuruma Sekarang</span>
                <MatIcon name="arrow_forward" size={18} />
              </motion.button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E2D9CE] py-6 text-center text-xs text-[#5C544D]">
        © {new Date().getFullYear()} Sakuruma · Ruang Keuangan Pribadi &amp; Keluarga Serumah
      </footer>
    </div>
  );
}
