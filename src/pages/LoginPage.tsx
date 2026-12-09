import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  fetchMySupabaseProfile,
  signInSupabaseEmail,
  signInSupabaseGoogle,
  signUpSupabaseEmail,
} from '../lib/supabaseClient';
import type { UserProfile } from '../types/contract';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';
import { PWAInstallButton } from '../components/pwa/PwaControls';

export function LoginPage() {
  const { loginSuccess, theme, toggleTheme } = useApp();
  const [isSignup, setIsSignup] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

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
      const fam = Array.isArray(profile?.families) ? profile.families[0] : profile?.families;
      const isSuperAdmin =
        profile?.platform_role === 'SUPER_ADMIN' ||
        (sbUser.email || '').toLowerCase() === 'arsepladisar08@gmail.com';

      const mapped: UserProfile = {
        user_id: sbUser.id,
        email: profile?.email || sbUser.email || email.trim(),
        display_name:
          profile?.display_name || fullName.trim() || (sbUser.email || 'Anggota').split('@')[0],
        role: isSuperAdmin || profile?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
        platform_role: isSuperAdmin ? 'SUPER_ADMIN' : 'USER',
        family_role:
          profile?.family_role || (isSuperAdmin ? 'KEPALA_KELUARGA' : 'PENDING'),
        family_id: profile?.family_id ?? null,
        family_name: fam?.name ?? null,
        invite_code: fam?.invite_code ?? null,
        storage_mode: fam?.storage_mode ?? 'TRIAL',
        gas_webapp_url: fam?.gas_webapp_url ?? null,
        spreadsheet_id: fam?.spreadsheet_id ?? null,
        trial_tx_limit: fam?.trial_tx_limit ?? 100,
        status: 'ACTIVE',
        created_at: profile?.created_at || new Date().toISOString(),
        last_login_at: new Date().toISOString(),
      };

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
          className="tactile inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-line bg-elevated text-ink shadow-sm transition-colors hover:bg-accent-soft hover:text-accent lg:w-auto lg:px-3.5"
        >
          <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={20} />
        </button>
      </div>

      {/* Left Panel: Warm Editorial Showcase */}
      <section className="bg-dot-warm relative flex flex-col justify-between overflow-hidden border-b border-line bg-elevated/60 px-4 pb-4 pt-6 lg:col-span-7 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        <div className="relative z-10 flex items-center gap-2.5 pr-12 lg:gap-3 lg:pr-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm lg:h-11 lg:w-11">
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

        <div className="relative z-10 mt-3 flex max-w-xl flex-col gap-3 lg:my-0 lg:gap-6">
          <div className="hidden items-center gap-1.5 self-start rounded-full border border-line bg-surface px-3.5 py-1.5 lg:inline-flex">
            <MatIcon name="auto_awesome" size={16} className="text-accent" />
            <span className="text-xs font-semibold text-accent">
              Gratis untuk Semua Keluarga · 100% Data di Google Sheets &amp; Drive Anda Sendiri
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 lg:gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-3">
              <h1 className="text-[28px] font-bold leading-[36px] tracking-tight text-ink lg:text-[40px] lg:leading-[48px]">
                Tenang bareng, tercatat rapi di rumah sendiri.
              </h1>
              <p className="hidden text-base leading-relaxed text-muted lg:block">
                Coba gratis tanpa setup rumit, lalu hubungkan Google Sheets &amp; Drive pribadi Anda
                kapan saja agar seluruh data keluarga 100% berada dalam kendali Anda.
              </p>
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

          <div className="inline-flex items-center gap-1.5 self-start rounded-full border border-line bg-surface px-3 py-1 lg:hidden">
            <MatIcon name="auto_awesome" size={14} className="text-accent" />
            <span className="text-[11px] font-semibold text-accent">
              Gratis · Coba Dulu atau Pakai Sheets &amp; Drive Sendiri
            </span>
          </div>

          <div className="hidden grid-cols-3 items-stretch gap-3 pt-1 sm:grid">
            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <MatIcon name="family_restroom" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Peran Keluarga Jelas</span>
              <p className="text-xs leading-snug text-muted">
                Kepala Keluarga, Istri, hingga Anak dengan isolasi dompet pribadi.
              </p>
            </div>

            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-income-soft text-income">
                <MatIcon name="cloud_done" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Coba Dulu, Pindah Kapan Saja</span>
              <p className="text-xs leading-snug text-muted">
                Uji coba langsung tanpa setup, lalu pindahkan ke Google Sheets pribadi.
              </p>
            </div>

            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
                <MatIcon name="lock" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Login 1× + PIN Cepat</span>
              <p className="text-xs leading-snug text-muted">
                Setelah daftar, buka aplikasi berikutnya cukup konfirmasi PIN 6 digit.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 hidden items-center gap-2 text-xs text-muted lg:flex">
          <MatIcon name="lock" size={16} className="text-accent" />
          <span>Privasi Penuh · Database Google Sheets &amp; Drive Milik Masing-Masing Keluarga</span>
        </div>
      </section>

      {/* Right Panel: Single-Door Auth Card (ONLY Google & Email/Password) */}
      <section className="flex items-start justify-center px-4 py-4 lg:col-span-5 lg:items-center lg:px-10 lg:py-8">
        <main className="animate-page-enter flex w-full max-w-[410px] flex-col gap-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
          <header className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <MatIcon name="waving_hand" size={20} />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold text-ink sm:text-[22px] sm:leading-7">
                {isSignup ? 'Daftar Akun Sakuruma' : 'Masuk ke Sakuruma'}
              </h2>
              <p className="text-xs leading-relaxed text-muted">
                {isSignup
                  ? 'Buat akun gratis dengan Google atau email untuk mulai mencatat keuangan rumah.'
                  : 'Masuk dengan akun Google atau email yang sudah terdaftar.'}
              </p>
            </div>
          </header>

          {/* Primary Google Sign-In / Register Button */}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleLogin()}
            className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-elevated disabled:opacity-50"
          >
            <MatIcon name="account_circle" size={20} className="text-accent" />
            <span>{isSignup ? 'Daftar dengan Akun Google' : 'Masuk dengan Akun Google'}</span>
          </button>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-line" />
            <span className="shrink-0 bg-surface px-3 text-[11px] font-medium text-muted">
              atau dengan email
            </span>
            <div className="w-full border-t border-line" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5" noValidate>
            {isSignup && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-name" className="text-xs font-semibold text-muted">
                  Nama Lengkap / Panggilan
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Contoh: Budi Santoso"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink transition focus:border-accent"
                  required
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-email" className="text-xs font-semibold text-muted">
                Alamat Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink transition focus:border-accent"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="auth-pass" className="text-xs font-semibold text-muted">
                  Kata Sandi
                </label>
                <span className="text-[11px] font-medium text-muted">Minimal 6 karakter</span>
              </div>
              <div className="relative">
                <input
                  id="auth-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  minLength={6}
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-canvas py-2.5 pl-3.5 pr-11 text-sm text-ink transition focus:border-accent"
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
              className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              {loading
                ? 'Memproses akun...'
                : isSignup
                ? 'Daftar Sekarang (Gratis)'
                : 'Masuk ke Sakuruma'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setIsSignup((v) => !v);
              setError(null);
              setInfo(null);
            }}
            className="text-center text-xs font-semibold text-accent hover:underline"
          >
            {isSignup ? 'Sudah punya akun? Masuk di sini' : 'Belum punya akun? Daftar gratis'}
          </button>
        </main>
      </section>
    </div>
  );
}
