import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import {
  fetchMySupabaseProfile,
  signInSupabaseEmail,
  signInSupabaseGoogle,
  signUpSupabaseEmail,
} from '../lib/supabaseClient';
import { mapSupabaseProfile } from '../lib/profileMapper';
import {
  DEV_BYPASS_PRESETS,
  type DevBypassPresetId,
  activateDevBypass,
  isDevBypassShortcut,
  recordSecretTap,
} from '../lib/devBypass';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';
import { EASE_PREMIUM, SegmentedTabs } from '../components/ui/MotionPrimitives';
import { PWAInstallButton } from '../components/pwa/PwaControls';
import { AutoCycleCardStack, type AutoCycleCardItem } from '../components/ui/AutoCycleCardStack';

const LOGIN_HIGHLIGHT_CARDS: AutoCycleCardItem[] = [
  {
    id: 'pos-bersama',
    icon: 'account_balance_wallet',
    badge: 'Terpisah tapi Transparan',
    title: 'Pos Bersama & Pribadi',
    description: 'Pisahkan belanja rumah, jajan pribadi, hingga tabungan anak dengan rapi tanpa saling ganggu.',
    accentBgClass: 'border-pastel-peach-line bg-pastel-peach',
    accentTextClass: 'text-pastel-peach-ink',
    layerSurfaceClass: 'border-pastel-peach-line bg-pastel-peach/65',
  },
  {
    id: 'mode-uji-coba',
    icon: 'bolt',
    badge: 'Mulai dalam 30 Detik',
    title: 'Mode Uji Coba Cepat',
    description: 'Coba gratis tanpa setup (100 transaksi), lalu sambungkan ke Google Drive pribadi dengan 1 klik kapan saja.',
    accentBgClass: 'border-pastel-sage-line bg-pastel-sage',
    accentTextClass: 'text-pastel-sage-ink',
    layerSurfaceClass: 'border-pastel-sage-line bg-pastel-sage/65',
  },
  {
    id: 'struk-drive',
    icon: 'receipt_long',
    badge: 'Data Milik Keluarga',
    title: 'Struk Drive Privat',
    description: 'Simpan foto struk di Google Drive sendiri & lindungi akses cepat di perangkat bersama dengan PIN 6 digit.',
    accentBgClass: 'border-pastel-sky-line bg-pastel-sky',
    accentTextClass: 'text-pastel-sky-ink',
    layerSurfaceClass: 'border-pastel-sky-line bg-pastel-sky/65',
  },
];

export function LoginPage() {
  const { loginSuccess, theme, toggleTheme, showToast } = useApp();
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const secretTapTimestampsRef = useRef<number[]>([]);

  const isSignup = authTab === 'signup';

  const handleLogoSecretTap = useCallback(() => {
    const result = recordSecretTap(secretTapTimestampsRef.current, Date.now());
    secretTapTimestampsRef.current = result.timestamps;
    if (result.unlocked) {
      setDevModalOpen(true);
    }
  }, []);

  const handleDevBypassLogin = useCallback(
    (presetId: DevBypassPresetId) => {
      const { token, profile } = activateDevBypass(presetId);
      setDevModalOpen(false);
      setError(null);
      setInfo(null);
      loginSuccess(token, profile);
      showToast(`Masuk sebagai ${profile.display_name} (Sandbox Lokal).`, 'info');
    },
    [loginSuccess, showToast]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isDevBypassShortcut(event)) {
        event.preventDefault();
        setDevModalOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        setDevModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!email.trim()) {
      setError('Masukkan alamat email Anda.');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const authRes = isSignup
        ? await signUpSupabaseEmail(email, password, fullName)
        : await signInSupabaseEmail(email, password);

      if (authRes.error) {
        setError(authRes.error.message || 'Gagal autentikasi. Periksa email & kata sandi Anda.');
        setLoading(false);
        return;
      }

      const sbUser = authRes.data.user;
      if (!authRes.data.session || !sbUser) {
        setInfo(
          'Akun berhasil didaftarkan. Periksa kotak masuk email Anda untuk konfirmasi lalu silakan masuk.'
        );
        setLoading(false);
        return;
      }

      const profile = await fetchMySupabaseProfile(sbUser.id);
      const mapped = mapSupabaseProfile(sbUser, profile, fullName.trim());

      setLoading(false);
      loginSuccess(authRes.data.session.access_token, mapped);
    } catch {
      setError('Koneksi ke server autentikasi terputus. Coba lagi.');
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    const { error: oauthErr } = await signInSupabaseGoogle();
    if (oauthErr) {
      setError(oauthErr.message || 'Gagal memulai login dengan akun Google.');
      setLoading(false);
    }
  };

  return (
    <div className="pwa-safe-top pwa-safe-bottom relative grid min-h-[100dvh] w-full grid-cols-1 bg-canvas text-ink lg:grid-cols-12">
      {/* Top-right PWA Install (browser only) + Light/Dark Theme Switcher */}
      <div className="pwa-safe-top fixed right-3 top-3 z-30 flex items-center gap-2 lg:right-4 lg:top-4">
        <PWAInstallButton />
        <button
          type="button"
          onClick={(e) => toggleTheme(e)}
          aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
          className="tactile inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-colors hover:bg-accent-soft hover:text-accent"
        >
          <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={20} />
        </button>
      </div>

      {/* Left Panel: Warm Editorial Showcase (Stitch 1:1) */}
      <section className="bg-dot-warm relative flex flex-col justify-between overflow-hidden border-b border-line bg-elevated/60 px-4 pb-5 pt-6 lg:col-span-7 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        <div className="relative z-10 flex items-center gap-2.5 pr-12 lg:gap-3 lg:pr-0">
          <div
            onClick={handleLogoSecretTap}
            data-testid="sakuruma-brand-badge"
            className="flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm lg:h-11 lg:w-11"
          >
            <SakurumaLogo className="h-5 w-5 lg:h-6 lg:w-6" />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-semibold tracking-tight text-ink lg:text-lg">
              Sakuruma
            </span>
            <span className="text-[11px] font-medium text-muted lg:text-xs">
              Ruang Keuangan Pribadi &amp; Keluarga Serumah
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-3 flex max-w-xl flex-col gap-3 lg:my-auto lg:gap-6">
          <div className="flex items-center justify-between gap-3 lg:gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-3">
              <h1 className="text-[28px] font-bold leading-[36px] tracking-tight text-ink lg:text-[40px] lg:leading-[48px]">
                Tenang bareng, tercatat rapi di rumah sendiri.
              </h1>
            </div>

            <div
              className="flex shrink-0 items-center justify-center rounded-2xl border border-dark-outline-variant bg-dark-surface p-2 shadow-sm lg:hidden"
              aria-hidden="true"
            >
              <PocketWalletIllustration width={64} height={52} />
            </div>

            <div
              className="hidden shrink-0 items-center justify-center rounded-2xl border border-dark-outline-variant bg-dark-surface p-3 shadow-sm xl:flex"
              aria-hidden="true"
            >
              <PocketWalletIllustration width={108} height={88} />
            </div>
          </div>

          {/* Interactive Tap / Auto-Cycle Highlight Deck */}
          <AutoCycleCardStack
            items={LOGIN_HIGHLIGHT_CARDS}
            intervalMs={5500}
            className="pt-1"
            ariaLabel="Sorotan keunggulan Sakuruma"
          />
        </div>
      </section>

      {/* Right Panel: Single-Door Auth Card (Stitch 1:1) */}
      <section className="flex items-start justify-center px-4 py-5 lg:col-span-5 lg:items-center lg:px-10 lg:py-8">
        <main className="animate-page-enter flex w-full max-w-[380px] flex-col gap-5 py-2">
          <SegmentedTabs
            value={authTab}
            onChange={(next) => {
              setAuthTab(next);
              setError(null);
              setInfo(null);
            }}
            layoutId="login-mode-pill"
            ariaLabel="Pilih mode masuk atau daftar"
            className="w-full bg-elevated"
            activePillClass="bg-surface shadow-sm"
            activeTextClass="text-ink"
            options={[
              { id: 'login', label: 'Masuk' },
              { id: 'signup', label: 'Daftar Akun' },
            ]}
          />

          <h2 className="text-xl font-bold tracking-tight text-ink sm:text-[24px] sm:leading-8">
            {isSignup ? 'Buat Akun Baru' : 'Selamat Datang'}
          </h2>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5" noValidate>
            {isSignup && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-name" className="text-xs font-semibold text-muted">
                  Nama Panggilan
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Contoh: Budi Santoso"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink transition focus:border-accent"
                  required
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-email" className="text-xs font-semibold text-muted">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink transition focus:border-accent"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-pass" className="text-xs font-semibold text-muted">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="auth-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  minLength={6}
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-surface py-2.5 pl-3.5 pr-11 text-sm text-ink transition focus:border-accent"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-ink"
                >
                  <MatIcon name={showPass ? 'visibility_off' : 'visibility'} size={20} />
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="animate-pin-shake rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense"
              >
                {error}
              </div>
            )}

            {info && (
              <div
                role="status"
                className="rounded-xl bg-income-soft px-3.5 py-2.5 text-xs font-semibold text-income"
              >
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tactile mt-1 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <span>
                {loading
                  ? 'Memproses akun...'
                  : isSignup
                  ? 'Daftar & Mulai'
                  : 'Masuk'}
              </span>
              {!loading && <MatIcon name="arrow_forward" size={18} />}
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-line" />
            <span className="shrink-0 bg-canvas px-3 text-[11px] font-medium text-muted">
              atau
            </span>
            <div className="w-full border-t border-line" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleLogin()}
            className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-elevated disabled:opacity-50"
          >
            <MatIcon name="passkey" size={20} className="text-accent" />
            <span>Lanjutkan dengan Google</span>
          </button>

          <p className="pt-1 text-center text-[11px] text-muted">
            Dengan masuk, Anda menyetujui{' '}
            <a href="/terms.html" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
              Syarat Layanan
            </a>{' '}
            dan{' '}
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
              Kebijakan Privasi
            </a>{' '}
            Sakuruma.
          </p>
        </main>
      </section>

      <AnimatePresence>
        {devModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            onClick={() => setDevModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="dev-bypass-title"
              data-testid="dev-bypass-modal"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_PREMIUM }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[400px] overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink">
                    <MatIcon name="terminal" size={20} />
                  </div>
                  <div>
                    <h3 id="dev-bypass-title" className="text-base font-bold tracking-tight text-ink">
                      Akses Developer
                    </h3>
                    <p className="text-[11px] font-medium text-muted">
                      Sandbox Lokal · Memori Sementara
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDevModalOpen(false)}
                  aria-label="Tutup panel akses developer"
                  className="tactile flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink"
                >
                  <MatIcon name="close" size={18} />
                </button>
              </div>

              <p className="mt-3 rounded-2xl border border-line bg-elevated/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
                Masuk instan tanpa autentikasi server. Seluruh data berjalan di simulasi lokal dan tidak mengubah Supabase atau Google Sheets.
              </p>

              <div className="mt-4 flex flex-col gap-2.5">
                {DEV_BYPASS_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`dev-bypass-preset-${preset.id}`}
                    onClick={() => handleDevBypassLogin(preset.id)}
                    className="tactile group flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent/40 hover:bg-elevated/60"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent transition-transform group-hover:scale-105">
                      <MatIcon name={preset.icon} size={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{preset.label}</span>
                        <span className="text-[10px] font-bold tracking-wider text-accent">
                          {preset.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-muted">
                        {preset.description}
                      </p>
                    </div>
                    <MatIcon
                      name="chevron_right"
                      size={18}
                      className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                    />
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
