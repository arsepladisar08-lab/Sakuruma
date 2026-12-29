import { ModalPortal } from '../components/ui/ModalPortal';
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
import { MatIcon } from '../components/ui/StitchGraphics';
import { SegmentedTabs } from '../components/ui/MotionPrimitives';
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

function GoogleMarkIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.29A7.22 7.22 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
      />
    </svg>
  );
}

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

  // Social Login (Google) menjadi jalur utama; akun lama tetap dapat membuka panel Email & Sandi
  const [legacyEmailOpen, setLegacyEmailOpen] = useState(false);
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
      if (isSignup && sbUser && Array.isArray(sbUser.identities) && sbUser.identities.length === 0) {
        setError('Email ini sudah terdaftar di Sakuruma. Silakan masuk dengan Google atau tab Masuk.');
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
      {/* Cahaya latar lembut editorial */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-accent/[0.05] blur-3xl dark:bg-accent/[0.08]" />
        <div className="absolute -bottom-32 -right-24 h-[24rem] w-[24rem] rounded-full bg-pastel-sage/25 blur-3xl dark:bg-pastel-sage/10" />
      </div>

      {/* Top Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-8 sm:pt-7">
        <div
          onClick={handleLogoSecretTap}
          className="flex cursor-default select-none items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-on shadow-xs">
            <SakurumaLogo className="h-4 w-4" />
          </span>
          <span className="text-lg font-bold tracking-tight text-ink">Sakuruma</span>
        </div>

        <div className="flex items-center gap-1.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="tactile inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated/80 hover:text-ink"
          >
            <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
          </button>
        </div>
      </header>

      {/* Main Split: Desktop Premium SaaS Poster (Left) + Google-First Auth (Right) */}
      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-6 px-5 py-6 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:py-10">
        {/* MOBILE COMPACT POSTER — ringkas agar tombol Google langsung terlihat di atas lipatan */}
        <section className="flex flex-col gap-3 lg:hidden">
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage/50 px-3 py-1 text-[11px] font-semibold text-pastel-sage-ink">
            <MatIcon name="verified_user" size={13} />
            <span>Data di Google Drive Sendiri · Tanpa Iklan</span>
          </div>
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-ink sm:text-[34px]">
            Uang Aman Hari Ini,{' '}
            <span className="text-accent">tanpa pusing hitung ulang.</span>
          </h1>
          {/* Mini App Preview Strip */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line/80 bg-surface/90 px-4 py-3 shadow-xs">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Contoh Batas Aman Harian
              </span>
              <p className="text-lg font-extrabold tracking-tight text-ink tabular-nums">
                Rp 285.000<span className="text-xs font-medium text-muted"> / hari</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 rounded-full bg-pastel-sage/65 px-2.5 py-1 text-[11px] font-semibold text-pastel-sage-ink">
              <MatIcon name="mic" size={14} />
              <span>Catat Suara</span>
            </div>
          </div>
        </section>

        {/* DESKTOP PREMIUM SAAS POSTER — tampilan aplikasi Sakuruma asli */}
        <section
          aria-label="Pratinjau aplikasi Sakuruma"
          className="hidden flex-col justify-between gap-6 rounded-[32px] border border-line/75 bg-surface/90 p-8 shadow-sm lg:col-span-7 lg:flex"
        >
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-pastel-sage-line bg-pastel-sage/55 px-3.5 py-1 text-xs font-semibold text-pastel-sage-ink">
              <MatIcon name="verified_user" size={14} />
              <span>Aplikasi Keuangan Editorial · Pribadi, Pasangan &amp; Keluarga</span>
            </div>
            <h1 className="text-[36px] font-bold leading-[1.12] tracking-[-0.025em] text-ink xl:text-[42px]">
              Uang Aman Hari Ini,{' '}
              <span className="text-accent">tenang sampai akhir bulan.</span>
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-muted">
              Catat pengeluaran dalam 3 detik lewat suara atau foto struk. Semua data transaksi
              tersimpan aman di Google Drive Anda sendiri — bisa dibuka bahkan saat mode offline.
            </p>
          </div>

          {/* Real Sakuruma UI Preview Showcase */}
          <div className="relative space-y-3 rounded-3xl border border-line/70 bg-canvas/90 p-5 shadow-inner">
            {/* Mock Top Status Row */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <span className="h-2 w-2 rounded-full bg-income" />
                <span>Dasbor Keluarga · Bulan Ini</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-pastel-sage/70 px-2.5 py-0.5 text-[10px] font-semibold text-pastel-sage-ink">
                <MatIcon name="cloud_done" size={12} />
                <span>Tersinkron ke Drive Pribadi</span>
              </span>
            </div>

            {/* Mock Hero Card: Uang Aman Hari Ini */}
            <div className="rounded-2xl border border-line/70 bg-surface p-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Uang Aman Hari Ini
                  </span>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-ink tabular-nums">
                    Rp 285.000
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Sudah disisihkan untuk tagihan, target tabungan, &amp; berbagi.
                  </p>
                </div>
                <span className="rounded-full bg-pastel-sage px-3 py-1 text-[11px] font-bold text-pastel-sage-ink">
                  Ritme Tenang
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-line/60 pt-3">
                <div className="rounded-xl bg-pastel-peach/45 px-3 py-2">
                  <span className="text-[10px] font-semibold text-pastel-peach-ink">Kas Bersama</span>
                  <p className="mt-0.5 text-xs font-extrabold text-ink tabular-nums">Rp 12.450.000</p>
                </div>
                <div className="rounded-xl bg-pastel-sky/45 px-3 py-2">
                  <span className="text-[10px] font-semibold text-pastel-sky-ink">Target Darurat</span>
                  <p className="mt-0.5 text-xs font-extrabold text-ink tabular-nums">78% tercapai</p>
                </div>
                <div className="rounded-xl bg-pastel-blush/45 px-3 py-2">
                  <span className="text-[10px] font-semibold text-pastel-blush-ink">Ruang Berdua</span>
                  <p className="mt-0.5 text-xs font-extrabold text-ink tabular-nums">4 pekan selaras</p>
                </div>
              </div>
            </div>

            {/* Mock Bottom Floating Feature Chips */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2.5 rounded-2xl border border-line/65 bg-surface px-3.5 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <MatIcon name="mic" size={16} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-ink">
                    &ldquo;Belanja sayur 65rb&rdquo;
                  </p>
                  <p className="truncate text-[10px] text-muted">
                    Otomatis masuk Makan &amp; Minum
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-2xl border border-line/65 bg-surface px-3.5 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pastel-sage text-pastel-sage-ink">
                  <MatIcon name="offline_pin" size={16} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-ink">Siap Mode Offline</p>
                  <p className="truncate text-[10px] text-muted">
                    Tetap buka &amp; catat tanpa sinyal
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Trust Footer */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <MatIcon name="check_circle" size={15} className="text-income" />
              Pencatatan inti gratis selamanya
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MatIcon name="lock" size={15} className="text-accent" />
              Data transaksi di Google Drive sendiri
            </span>
          </div>
        </section>

        {/* AUTH COLUMN — Google Social Login Primary + Collapsible Legacy Email/Password */}
        <section className="animate-page-enter mx-auto flex w-full max-w-[390px] flex-col gap-5 rounded-[28px] border border-line/75 bg-surface/95 p-6 shadow-sm sm:p-7 lg:col-span-5 lg:ml-auto lg:mr-0">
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
                  setelah masuk.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-ink">
              Masuk ke Sakuruma
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              Satu ketukan dengan akun Google Anda — tanpa perlu menghafal kata sandi baru.
            </p>
          </div>

          {/* PRIMARY CTA: GOOGLE SOCIAL LOGIN */}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGoogleLogin()}
              data-testid="google-login-primary"
              className="tactile inline-flex min-h-[52px] w-full items-center justify-center gap-3 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-xs">
                <GoogleMarkIcon />
              </span>
              <span>{loading ? 'Menghubungkan Google...' : 'Lanjutkan dengan Google'}</span>
            </button>

            <p className="text-center text-[11px] leading-relaxed text-muted">
              Sudah punya akun lama? Masuk dengan Google memakai email yang sama akan otomatis
              tersambung ke seluruh data Anda.
            </p>
          </div>

          {!legacyEmailOpen && error && (
            <div
              role="alert"
              className="animate-pin-shake rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense"
            >
              {error}
            </div>
          )}

          {/* COLLAPSIBLE LEGACY EMAIL & PASSWORD SECTION */}
          <div className="border-t border-line/65 pt-4">
            <button
              type="button"
              onClick={() => {
                setLegacyEmailOpen((v) => !v);
                setError(null);
                setInfo(null);
              }}
              aria-expanded={legacyEmailOpen}
              className="tactile flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-xs font-semibold text-muted transition-colors hover:bg-elevated/70 hover:text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <MatIcon name="mail" size={16} />
                <span>Masuk dengan Email &amp; Sandi (Akun Lama)</span>
              </span>
              <MatIcon name={legacyEmailOpen ? 'expand_less' : 'expand_more'} size={18} />
            </button>

            {legacyEmailOpen && (
              <div className="mt-3 space-y-4">
                {resetMode ? (
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink">Atur Ulang Kata Sandi</h3>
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
                    ariaLabel="Pilih mode masuk atau daftar email"
                    className="w-full bg-elevated/75"
                    activePillClass="bg-surface shadow-sm"
                    activeTextClass="text-ink"
                    options={[
                      { id: 'login', label: 'Masuk' },
                      { id: 'signup', label: 'Daftar Email' },
                    ]}
                  />
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3" noValidate>
                  {isSignup && !resetMode && (
                    <div className="flex flex-col gap-1">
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
                        className="h-11 w-full rounded-xl border border-line/75 bg-canvas/75 px-3.5 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                        required
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-1">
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
                      className="h-11 w-full rounded-xl border border-line/75 bg-canvas/75 px-3.5 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                      required
                    />
                  </div>

                  {!resetMode && (
                    <div className="flex flex-col gap-1">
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
                          className="h-11 w-full rounded-xl border border-line/75 bg-canvas/75 py-2 pl-3.5 pr-11 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          aria-label={showPass ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted/80 hover:text-ink"
                        >
                          <MatIcon name={showPass ? 'visibility_off' : 'visibility'} size={18} />
                        </button>
                      </div>
                    </div>
                  )}

                  {isSignup && !resetMode && (
                    <div className="flex flex-col gap-1">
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
                        className="h-11 w-full rounded-xl border border-line/75 bg-canvas/75 px-3.5 text-sm text-ink placeholder:text-muted/55 transition focus:border-accent focus:bg-surface"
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
                    className="tactile mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-line bg-canvas px-5 text-xs font-semibold text-ink transition-colors hover:bg-elevated disabled:opacity-50"
                  >
                    <span>
                      {loading
                        ? 'Memproses...'
                        : resetMode
                        ? 'Kirim Tautan'
                        : isSignup
                        ? 'Daftar dengan Email'
                        : 'Masuk dengan Email'}
                    </span>
                    {!loading && <MatIcon name="arrow_forward" size={16} />}
                  </button>
                </form>
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-muted/85">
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
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Developer Sandbox Access"
            className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-xs sm:p-6"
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
        </ModalPortal>
      )}
    </div>
  );
}
