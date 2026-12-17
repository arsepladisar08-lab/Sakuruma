import React, { useEffect, useRef, useState } from 'react';
import { createDevSandboxSession, type DevSandboxRole } from '../lib/gasClient';
import { isDevSandboxAllowed } from '../lib/securitySanitizer';
import { useApp } from '../context/AppContext';
import {
  fetchMySupabaseProfile,
  previewFamilyByInviteCode,
  requestSupabasePasswordReset,
  resendSupabaseSignupEmail,
  signInSupabaseEmail,
  signInSupabaseGoogle,
  signUpSupabaseEmail,
  translateSupabaseAuthError,
} from '../lib/supabaseClient';
import { getPendingInviteCode } from '../lib/inviteLink';
import { mapSupabaseProfile } from '../lib/profileMapper';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';
import { SegmentedTabs } from '../components/ui/MotionPrimitives';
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
  const { loginSuccess, showToast, theme, toggleTheme } = useApp();
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [devPassInput, setDevPassInput] = useState('');
  const [devError, setDevError] = useState<string | null>(null);
  const logoTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });
  const requiredDevKey = (import.meta.env.VITE_DEV_BYPASS_KEY || '').trim();
  const devSandboxEnabled = isDevSandboxAllowed(Boolean(import.meta.env.PROD), requiredDevKey);

  const pendingInviteCode = getPendingInviteCode();
  const [invitedFamilyName, setInvitedFamilyName] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingInviteCode) return;
    let active = true;
    void previewFamilyByInviteCode(pendingInviteCode).then((res) => {
      if (!active) return;
      if (res.found && res.familyName) setInvitedFamilyName(res.familyName);
    });
    return () => {
      active = false;
    };
  }, [pendingInviteCode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (devSandboxEnabled && (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDevError(null);
        setDevModalOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setDevModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogoSecretTap = () => {
    if (!devSandboxEnabled) return;
    const now = Date.now();
    const prev = logoTapRef.current;
    const nextCount = now - prev.lastTs <= 2500 ? prev.count + 1 : 1;
    logoTapRef.current = { count: nextCount, lastTs: now };
    if (nextCount >= 5) {
      logoTapRef.current = { count: 0, lastTs: 0 };
      setDevError(null);
      setDevModalOpen(true);
    }
  };

  const handleEnterDevSandbox = (role: DevSandboxRole) => {
    if (!devSandboxEnabled) return;
    if (requiredDevKey && devPassInput.trim() !== requiredDevKey) {
      setDevError('Kunci developer tidak cocok.');
      return;
    }
    const { token, user } = createDevSandboxSession(role);
    setDevModalOpen(false);
    setDevPassInput('');
    setDevError(null);
    loginSuccess(token, user);
    showToast(`Mode Developer Sandbox aktif (${user.display_name}). Data simulasi lokal.`, 'info');
  };

  const [authTab, setAuthTab] = useState<'login' | 'signup'>(pendingInviteCode ? 'signup' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [canResendConfirm, setCanResendConfirm] = useState(false);
  const [resending, setResending] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  const isSignup = authTab === 'signup';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setCanResendConfirm(false);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Masukkan alamat email yang valid (contoh: nama@gmail.com).');
      return;
    }

    if (resetMode) {
      setLoading(true);
      const resetRes = await requestSupabasePasswordReset(cleanEmail);
      setLoading(false);
      if (!resetRes.ok) {
        setError(resetRes.error || 'Gagal mengirim tautan atur ulang kata sandi.');
        return;
      }
      setInfo('Tautan atur ulang kata sandi telah dikirim ke email Anda. Cek kotak masuk atau folder Spam.');
      return;
    }

    if (isSignup && !fullName.trim()) {
      setError('Masukkan nama panggilan Anda terlebih dahulu.');
      return;
    }

    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    if (isSignup && confirmPassword !== password) {
      setError('Konfirmasi kata sandi tidak cocok. Periksa kembali pengetikan Anda.');
      return;
    }

    setLoading(true);
    try {
      const authRes = isSignup
        ? await signUpSupabaseEmail(cleanEmail, password, fullName, pendingInviteCode)
        : await signInSupabaseEmail(cleanEmail, password);

      if (authRes.error) {
        const translated = translateSupabaseAuthError(authRes.error.message);
        setError(translated);
        if (/belum dikonfirmasi|email not confirmed/i.test(authRes.error.message + ' ' + translated)) {
          setCanResendConfirm(true);
        }
        setLoading(false);
        return;
      }

      const sbUser = authRes.data.user;
      // Supabase mengembalikan identities: [] tanpa error ketika email sudah terdaftar (anti-enumeration)
      if (isSignup && sbUser && Array.isArray(sbUser.identities) && sbUser.identities.length === 0) {
        setError('Email ini sudah terdaftar di Sakuruma. Silakan pindah ke tab Masuk atau gunakan Lupa Kata Sandi.');
        setAuthTab('login');
        setLoading(false);
        return;
      }

      if (!authRes.data.session || !sbUser) {
        setInfo(
          'Akun berhasil didaftarkan! Buka kotak masuk (atau folder Spam) email Anda lalu klik tautan konfirmasi untuk langsung masuk.'
        );
        setCanResendConfirm(true);
        setLoading(false);
        return;
      }

      const profile = await fetchMySupabaseProfile(sbUser.id);
      const mapped = mapSupabaseProfile(sbUser, profile, fullName.trim());

      setLoading(false);
      loginSuccess(authRes.data.session.access_token, mapped);
    } catch {
      setError('Koneksi ke server autentikasi terputus. Periksa internet lalu coba lagi.');
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Masukkan alamat email yang ingin dikirim ulang konfirmasinya.');
      return;
    }
    setResending(true);
    const res = await resendSupabaseSignupEmail(cleanEmail, pendingInviteCode);
    setResending(false);
    if (!res.ok) {
      setError(res.error || 'Gagal mengirim ulang email konfirmasi.');
      return;
    }
    setError(null);
    setInfo('Email konfirmasi baru sudah dikirim ulang. Periksa kotak masuk atau folder Spam.');
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    const { error: oauthErr } = await signInSupabaseGoogle(pendingInviteCode);
    if (oauthErr) {
      setError(translateSupabaseAuthError(oauthErr.message));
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

      {/* Left Panel: Warm Editorial Showcase */}
      <section className="bg-dot-warm relative flex flex-col justify-between overflow-hidden border-b border-line bg-elevated/60 px-4 pb-5 pt-6 lg:col-span-7 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        <div className="relative z-10 flex items-center gap-2.5 pr-12 lg:gap-3 lg:pr-0">
          <div
            onClick={handleLogoSecretTap}
            className="flex h-10 w-10 shrink-0 cursor-default select-none items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm lg:h-11 lg:w-11"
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

          <AutoCycleCardStack
            items={LOGIN_HIGHLIGHT_CARDS}
            intervalMs={5500}
            className="pt-1"
            ariaLabel="Sorotan keunggulan Sakuruma"
          />
        </div>
      </section>

      {/* Right Panel: Single-Door Auth Card */}
      <section className="flex items-start justify-center px-4 py-5 lg:col-span-5 lg:items-center lg:px-10 lg:py-8">
        <main className="animate-page-enter flex w-full max-w-[390px] flex-col gap-4 py-2">
          {pendingInviteCode && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/60 px-3.5 py-3 text-xs text-pastel-sage-ink">
              <MatIcon name="home_work" size={18} className="mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  {invitedFamilyName
                    ? `Undangan bergabung ke ${invitedFamilyName}`
                    : 'Anda membuka Tautan Undangan Keluarga'}
                </p>
                <p className="text-[11px] opacity-90">
                  Kode <strong className="font-mono">{pendingInviteCode}</strong> sudah tersimpan dan otomatis terisi setelah Anda daftar atau masuk.
                </p>
              </div>
            </div>
          )}

          {!resetMode && (
            <SegmentedTabs
              value={authTab}
              onChange={(next) => {
                setAuthTab(next);
                setError(null);
                setInfo(null);
                setCanResendConfirm(false);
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
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-ink sm:text-[24px] sm:leading-8">
              {resetMode
                ? 'Atur Ulang Kata Sandi'
                : isSignup
                ? 'Buat Akun Baru'
                : 'Selamat Datang'}
            </h2>
            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setError(null);
                  setInfo(null);
                }}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Kembali Masuk
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5" noValidate>
            {isSignup && !resetMode && (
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

            {!resetMode && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-pass" className="text-xs font-semibold text-muted">
                    Kata Sandi
                  </label>
                  {!isSignup && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-[11px] font-semibold text-accent hover:underline"
                    >
                      Lupa Kata Sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-pass"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    minLength={6}
                    placeholder={isSignup ? 'Minimal 6 karakter' : 'Masukkan kata sandi'}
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
            )}

            {isSignup && !resetMode && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-pass-confirm" className="text-xs font-semibold text-muted">
                  Ulangi Kata Sandi
                </label>
                <input
                  id="auth-pass-confirm"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={6}
                  placeholder="Ketik ulang kata sandi"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink transition focus:border-accent"
                  required
                />
              </div>
            )}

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

            {canResendConfirm && (
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendConfirmation()}
                className="tactile inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-elevated px-3 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent disabled:opacity-50"
              >
                <MatIcon name="forward_to_inbox" size={16} />
                <span>{resending ? 'Mengirim ulang...' : 'Kirim Ulang Email Konfirmasi'}</span>
              </button>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tactile mt-1 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <span>
                {loading
                  ? 'Memproses akun...'
                  : resetMode
                  ? 'Kirim Tautan Atur Ulang'
                  : isSignup
                  ? 'Daftar & Mulai'
                  : 'Masuk'}
              </span>
              {!loading && <MatIcon name="arrow_forward" size={18} />}
            </button>
          </form>

          {!resetMode && (
            <>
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
            </>
          )}

          <p className="pt-1 text-center text-[11px] text-muted">
            Dengan masuk, Anda menyetujui{' '}
            <a href="/terms.html" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
              Syarat Layanan
            </a>{' '}
            dan{' '}
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
              Kebijakan Privasi
            </a>{' '}
            Sakuruma.{' '}
            <a href="/panduan.html" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline decoration-line underline-offset-2 hover:text-accent">
              Baca Panduan
            </a>
          </p>
        </main>
      </section>

      {devModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Developer Sandbox Access"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setDevModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MatIcon name="terminal" size={20} className="text-accent" />
                <h3 className="text-sm font-bold text-ink">Developer Sandbox Bypass</h3>
              </div>
              <button
                type="button"
                onClick={() => setDevModalOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <MatIcon name="close" size={18} />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Masuk cepat ke mode simulasi lokal terisolasi (nol akses database Supabase/Drive produksi).
            </p>

            {requiredDevKey && (
              <div className="mt-3 flex flex-col gap-1">
                <label htmlFor="dev-bypass-key" className="text-[11px] font-semibold text-muted">
                  Kunci Developer
                </label>
                <input
                  id="dev-bypass-key"
                  type="password"
                  value={devPassInput}
                  onChange={(e) => {
                    setDevPassInput(e.target.value);
                    setDevError(null);
                  }}
                  placeholder="Masukkan VITE_DEV_BYPASS_KEY"
                  className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink focus:border-accent"
                  autoFocus
                />
              </div>
            )}

            {devError && (
              <p className="mt-2 rounded-lg bg-expense-soft px-3 py-1.5 text-xs font-semibold text-expense">
                {devError}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('ADMIN')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
              >
                <span>Masuk sebagai Kepala Keluarga (Admin)</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('MEMBER')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <span>Masuk sebagai Pasangan (Istri)</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('ANAK')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <span>Masuk sebagai Anak</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
