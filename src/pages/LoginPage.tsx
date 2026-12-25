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
import {
  HomeLedgerIllustration,
  MatIcon,
  PocketWalletIllustration,
} from '../components/ui/StitchGraphics';
import { SegmentedTabs } from '../components/ui/MotionPrimitives';
import {
  MarkerHighlight,
  MaskedSlideUpText,
  RiseSquiggle,
  TypewriterText,
} from '../components/ui/TextEffects';
import { PWAInstallButton } from '../components/pwa/PwaControls';
import {
  EXPERIENCE_LEVELS,
  LIFE_PHASE_OPTIONS,
  clearCachedUserJourney,
  createInitialJourneyState,
  writeCachedUserJourney,
  type ExperienceLevel,
  type LifePhase,
} from '../lib/journeyStore';

export function LoginPage() {
  const { loginSuccess, showToast, theme, toggleTheme } = useApp();
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [devPassInput, setDevPassInput] = useState('');
  const [devError, setDevError] = useState<string | null>(null);
  const [devFlowMode, setDevFlowMode] = useState<'onboarding' | 'dashboard'>('onboarding');
  const [devPhase, setDevPhase] = useState<LifePhase>('NEWLYWED');
  const [devLevel, setDevLevel] = useState<ExperienceLevel>(1);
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
  }, [devSandboxEnabled]);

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
    if (role !== 'ANAK') {
      if (devFlowMode === 'onboarding') {
        clearCachedUserJourney(user.user_id);
      } else {
        writeCachedUserJourney(user.user_id, createInitialJourneyState(devPhase, devLevel));
      }
    }
    setDevModalOpen(false);
    setDevPassInput('');
    setDevError(null);
    loginSuccess(token, user);
    const flowDesc =
      role === 'ANAK'
        ? 'Mode Anak'
        : devFlowMode === 'onboarding'
        ? 'Alur Pra-Onboarding Baru'
        : `${devPhase} · Lv.${devLevel}`;
    showToast(`Developer Sandbox: ${user.display_name} (${flowDesc}).`, 'info');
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
    <div className="pwa-safe-top pwa-safe-bottom relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-canvas text-ink">
      {/* Whisper-subtle morning sunlight warmth on warm paper */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-accent/[0.045] blur-3xl dark:bg-accent/[0.07]" />
        <div className="absolute -bottom-32 -right-24 h-[24rem] w-[24rem] rounded-full bg-pastel-sage/20 blur-3xl dark:bg-pastel-sage/10" />
      </div>

      {/* Ultra-Minimal Frameless Top Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-5xl items-center justify-between px-6 pt-6 sm:px-10 sm:pt-8">
        <div
          onClick={handleLogoSecretTap}
          className="flex cursor-default select-none items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-on">
            <SakurumaLogo className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-bold tracking-[-0.02em] text-ink">Sakuruma</span>
        </div>

        <div className="flex items-center gap-1.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="tactile inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated/80 hover:text-ink"
          >
            <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
          </button>
        </div>
      </header>

      {/* Main Frameless Full-Screen Canvas: Editorial Welcome + Quiet Auth */}
      <main className="relative z-10 mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 items-center gap-10 px-6 py-8 sm:px-10 lg:grid-cols-12 lg:gap-16 lg:py-12">
        {/* Editorial Welcome: Pure Typography, Generous Space, Authentic Identity */}
        <section className="flex flex-col justify-center lg:col-span-6 lg:pr-4">
          <div className="mb-6 hidden items-center gap-3 lg:flex" aria-hidden="true">
            <PocketWalletIllustration width={64} height={52} />
            <HomeLedgerIllustration width={68} height={56} className="opacity-90" />
          </div>

          <h1 className="text-[32px] font-bold leading-[1.18] tracking-[-0.03em] text-ink sm:text-[42px] lg:text-[46px]">
            <MaskedSlideUpText>Uang Aman Hari Ini</MaskedSlideUpText>
            <br />
            <MarkerHighlight tone="peach" delay={0.16}>
              untuk pasangan
            </MarkerHighlight>{' '}
            <RiseSquiggle strokeClassName="text-accent" delay={0.26} className="text-accent">
              dan keluarga.
            </RiseSquiggle>
          </h1>

          <p className="mt-4 max-w-md text-[14px] leading-[1.65] text-muted sm:text-[15px]">
            Tahu batas belanja yang tenang setiap hari setelah menyisihkan tagihan, target, dan
            berbagi. Data transaksi tersimpan di Google Drive sendiri; akun, keanggotaan, dan
            status lisensi dikelola lewat Supabase.
          </p>

          <p className="mt-7 hidden text-xs font-medium tracking-wide text-muted/85 lg:block">
            <TypewriterText text="Gratis selamanya · Tanpa iklan · Data transaksi di Google Drive sendiri" speedMs={30} />
          </p>
        </section>

        {/* Quiet Auth Column — Zero Outer Box, Zero Redundant Headings */}
        <section className="animate-page-enter mx-auto flex w-full max-w-[368px] flex-col gap-5 lg:col-span-6 lg:ml-auto lg:mr-0">
          {pendingInviteCode && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-pastel-sage/55 px-4 py-3 text-xs text-pastel-sage-ink">
              <MatIcon name="home_work" size={17} className="mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {invitedFamilyName
                    ? `Undangan bergabung ke ${invitedFamilyName}`
                    : 'Tautan Undangan Keluarga aktif'}
                </p>
                <p className="text-[11px] opacity-85">
                  Kode <strong className="font-mono">{pendingInviteCode}</strong> otomatis terisi
                  setelah masuk atau daftar.
                </p>
              </div>
            </div>
          )}

          {resetMode ? (
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold tracking-[-0.02em] text-ink">
                Atur Ulang Kata Sandi
              </h2>
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setError(null);
                  setInfo(null);
                }}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Kembali
              </button>
            </div>
          ) : (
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
              className="w-full bg-elevated/75"
              activePillClass="bg-surface shadow-sm"
              activeTextClass="text-ink"
              options={[
                { id: 'login', label: 'Masuk' },
                { id: 'signup', label: 'Daftar' },
              ]}
            />
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5" noValidate>
            {isSignup && !resetMode && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-name" className="text-xs font-medium text-muted">
                  Nama Panggilan
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Contoh: Budi"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-12 w-full rounded-xl border border-line/75 bg-surface/85 px-4 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                  required
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-email" className="text-xs font-medium text-muted">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 w-full rounded-xl border border-line/75 bg-surface/85 px-4 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                required
              />
            </div>

            {!resetMode && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-pass" className="text-xs font-medium text-muted">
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
                      className="text-[11px] font-medium text-muted transition-colors hover:text-accent"
                    >
                      Lupa sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-pass"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    minLength={6}
                    placeholder={isSignup ? 'Minimal 6 karakter' : '••••••••'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 w-full rounded-xl border border-line/75 bg-surface/85 py-2.5 pl-4 pr-11 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted/80 hover:text-ink"
                  >
                    <MatIcon name={showPass ? 'visibility_off' : 'visibility'} size={18} />
                  </button>
                </div>
              </div>
            )}

            {isSignup && !resetMode && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-pass-confirm" className="text-xs font-medium text-muted">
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
                  className="h-12 w-full rounded-xl border border-line/75 bg-surface/85 px-4 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                  required
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="animate-pin-shake rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense"
              >
                {error}
              </div>
            )}

            {info && (
              <div
                role="status"
                className="rounded-xl bg-income-soft px-3.5 py-2.5 text-xs font-medium text-income"
              >
                {info}
              </div>
            )}

            {canResendConfirm && (
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendConfirmation()}
                className="tactile inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-elevated px-3 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent disabled:opacity-50"
              >
                <MatIcon name="forward_to_inbox" size={16} />
                <span>{resending ? 'Mengirim ulang...' : 'Kirim Ulang Email Konfirmasi'}</span>
              </button>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tactile mt-1.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <span>
                {loading
                  ? 'Memproses...'
                  : resetMode
                  ? 'Kirim Tautan'
                  : isSignup
                  ? 'Daftar & Mulai'
                  : 'Masuk'}
              </span>
              {!loading && <MatIcon name="arrow_forward" size={17} />}
            </button>
          </form>

          {!resetMode && (
            <>
              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-line/55" />
                <span className="shrink-0 bg-canvas px-3 text-[11px] text-muted/80">atau</span>
                <div className="w-full border-t border-line/55" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleLogin()}
                className="tactile inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-line/80 bg-transparent px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface/80 disabled:opacity-50"
              >
                <MatIcon name="passkey" size={18} className="text-accent" />
                <span>Lanjutkan dengan Google</span>
              </button>
            </>
          )}

          <p className="pt-1 text-center text-[11px] text-muted/80">
            <a href="/terms.html" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
              Syarat
            </a>
            {' · '}
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
              Privasi
            </a>
            {' · '}
            <a href="/panduan.html" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
              Panduan
            </a>
          </p>
        </section>
      </main>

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

            {/* Skenario Alur Baru (Pra-Onboarding vs Langsung Dasbor) */}
            <div className="mt-4 space-y-2.5 rounded-xl border border-line/70 bg-canvas/80 p-3">
              <div className="text-[11px] font-semibold text-muted">Skenario Alur Journey</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setDevFlowMode('onboarding')}
                  className={`h-9 rounded-lg text-[11px] font-semibold transition-colors ${
                    devFlowMode === 'onboarding'
                      ? 'bg-accent text-accent-on'
                      : 'bg-surface text-muted hover:text-ink'
                  }`}
                >
                  Pra-Onboarding Baru
                </button>
                <button
                  type="button"
                  onClick={() => setDevFlowMode('dashboard')}
                  className={`h-9 rounded-lg text-[11px] font-semibold transition-colors ${
                    devFlowMode === 'dashboard'
                      ? 'bg-accent text-accent-on'
                      : 'bg-surface text-muted hover:text-ink'
                  }`}
                >
                  Langsung Dasbor
                </button>
              </div>

              {devFlowMode === 'dashboard' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <select
                    aria-label="Fase Hidup Simulasi"
                    value={devPhase}
                    onChange={(e) => setDevPhase(e.target.value as LifePhase)}
                    className="h-9 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-ink focus:border-accent"
                  >
                    {LIFE_PHASE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.title}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Level Simulasi"
                    value={devLevel}
                    onChange={(e) => setDevLevel(Number(e.target.value) as ExperienceLevel)}
                    className="h-9 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-ink focus:border-accent"
                  >
                    {EXPERIENCE_LEVELS.map((lv) => (
                      <option key={lv.level} value={lv.level}>
                        Lv.{lv.level} — {lv.badge}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('SUPER_ADMIN')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
              >
                <span>Owner Sakuruma (Super Admin)</span>
                <MatIcon name="shield" size={16} />
              </button>
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('ADMIN')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <span>Kepala Keluarga (Admin)</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('MEMBER')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <span>Pasangan (Istri / Member)</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
              <button
                type="button"
                onClick={() => handleEnterDevSandbox('ANAK')}
                className="tactile inline-flex min-h-[42px] w-full items-center justify-between rounded-xl border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <span>Anak (Mode Terbatas)</span>
                <MatIcon name="arrow_forward" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
