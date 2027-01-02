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
import { consumeDemoExpiredNotice } from '../lib/demoMode';
import { mapSupabaseProfile } from '../lib/profileMapper';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon } from '../components/ui/StitchGraphics';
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

const HERO_SLIDES = [
  {
    id: 'safe-to-spend',
    line1: 'Uang Aman',
    line2: 'Hari Ini',
    subtitle: 'Tahu batas belanja aman harian setelah tagihan dan target keluarga disisihkan.',
  },
  {
    id: 'quick-entry',
    line1: 'Catat 3 Detik',
    line2: 'Lebih Tenang',
    subtitle: 'Rekam suara atau foto struk kapan saja — aplikasi tetap bisa dibuka saat offline.',
  },
  {
    id: 'drive-privacy',
    line1: 'Privasi Penuh',
    line2: 'Milik Keluarga',
    subtitle: 'Data transaksi di Google Drive sendiri. Sesi dan akun dikelola aman lewat Supabase.',
  },
] as const;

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

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [activeSlide, setActiveSlide] = useState<number>(0);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  const [authTab, setAuthTab] = useState<'login' | 'signup'>(pendingInviteCode ? 'signup' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem('sakuruma_remembered_email'));
    } catch {
      return false;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(() => {
    const notice = consumeDemoExpiredNotice();
    if (notice === 'expired') {
      return 'Sesi demo 2 menit telah selesai. Masuk atau daftar gratis untuk mulai mencatat dengan datamu sendiri.';
    }
    if (notice === 'manual') {
      return 'Kamu telah keluar dari Mode Demo. Masuk gratis untuk mulai menggunakan Sakuruma.';
    }
    return null;
  });
  const [canResendConfirm, setCanResendConfirm] = useState(false);
  const [resending, setResending] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  const isSignup = authTab === 'signup';
  const currentSlide = HERO_SLIDES[activeSlide] || HERO_SLIDES[0];

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sakuruma_remembered_email');
      if (saved) setEmail(saved);
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }, []);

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

    try {
      if (rememberEmail) {
        window.localStorage.setItem('sakuruma_remembered_email', cleanEmail);
      } else {
        window.localStorage.removeItem('sakuruma_remembered_email');
      }
    } catch {
      // Abaikan jika storage diblokir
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
        setError('Email ini sudah terdaftar di Sakuruma. Silakan masuk dengan Google atau form Masuk.');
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
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-canvas text-ink dark:bg-surface">
      {/* Utility Controls (Install PWA & Theme Toggle) — melayang bersih di pojok kanan atas */}
      <div className="pwa-safe-top fixed right-4 top-4 z-30 flex items-center gap-1.5 sm:right-6 sm:top-6">
        <PWAInstallButton />
        <button
          type="button"
          onClick={(e) => toggleTheme(e)}
          aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
          className="tactile inline-flex h-9 w-9 items-center justify-center rounded-full border border-line/70 bg-surface/85 text-muted shadow-xs backdrop-blur-xs transition-colors hover:bg-surface hover:text-ink"
        >
          <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={17} />
        </button>
      </div>

      {/* Fullscreen Edge-to-Edge Split — Editorial Hero Left + Clean Auth Form Right */}
      <main className="animate-page-enter relative z-10 grid min-h-[100dvh] w-full grid-cols-1 lg:grid-cols-12">
        {/* MOBILE COMPACT VISUAL HEADER (edge-to-edge) */}
        <section
          aria-label="Identitas visual Sakuruma"
          className="relative h-56 w-full overflow-hidden lg:hidden"
        >
          <img
            src="/sakuruma-login-hero.webp"
            alt="Suasana rumah modern hangat Sakuruma saat senja"
            width={864}
            height={1152}
            loading="eager"
            decoding="async"
            className="h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#1B1512]/90 via-[#1B1512]/45 to-[#1B1512]/15"
          />
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-5 text-white">
            <div className="inline-flex items-center gap-2">
              <SakurumaLogo className="h-5 w-5 text-white" />
              <span className="text-xs font-semibold tracking-wide text-white/90">Sakuruma</span>
            </div>
            <h1 className="text-xl font-bold leading-tight tracking-[-0.02em]">
              Uang Aman Hari Ini
            </h1>
            <p className="text-xs leading-snug text-white/80">
              Catat keuangan keluarga dengan tenang — data transaksi di Google Drive sendiri.
            </p>
          </div>
        </section>

        {/* DESKTOP EDITORIAL VISUAL PANEL (LEFT — FULLSCREEN) */}
        <section
          aria-label="Nilai utama Sakuruma"
          className="relative hidden min-h-[100dvh] overflow-hidden lg:col-span-6 lg:flex lg:flex-col lg:justify-end"
        >
          <img
            src="/sakuruma-login-hero.webp"
            alt="Suasana rumah modern hangat Sakuruma saat senja"
            width={864}
            height={1152}
            loading="eager"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#1B1512]/92 via-[#1B1512]/38 to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#1B1512]/55 via-transparent to-transparent"
          />

          <div className="relative z-10 flex flex-col gap-5 p-9 text-white xl:p-11">
            <div className="inline-flex items-center gap-2.5">
              <SakurumaLogo className="h-7 w-7 text-white drop-shadow-xs" />
              <span className="text-sm font-semibold tracking-wide text-white/90">Sakuruma</span>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[40px] font-bold leading-[1.06] tracking-[-0.03em] text-white xl:text-[44px]">
                <span className="block">{currentSlide.line1}</span>
                <span className="block">{currentSlide.line2}</span>
              </h1>
              <p className="max-w-[300px] text-sm leading-relaxed text-white/85">
                {currentSlide.subtitle}
              </p>
            </div>

            {/* Carousel Pill Indicators */}
            <div
              className="flex items-center gap-2 pt-2"
              role="tablist"
              aria-label="Sorotan Sakuruma"
            >
              {HERO_SLIDES.map((slide, idx) => {
                const active = idx === activeSlide;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`${slide.line1} ${slide.line2}`}
                    onClick={() => setActiveSlide(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      active ? 'w-7 bg-white' : 'w-4 bg-white/40 hover:bg-white/65'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </section>

        {/* AUTH PANEL (RIGHT — FULLSCREEN) */}
        <section className="pwa-safe-bottom flex flex-col justify-center bg-canvas px-6 py-8 dark:bg-surface sm:px-10 sm:py-12 lg:col-span-6 lg:min-h-[100dvh] lg:px-16">
          <div className="mx-auto flex w-full max-w-[360px] flex-col gap-5">
            {/* Centered Brand Mark & Heading */}
            <div className="flex flex-col items-center text-center">
              <button
                type="button"
                onClick={handleLogoSecretTap}
                aria-label="Logo Sakuruma"
                className="mb-3 flex h-11 w-11 cursor-default items-center justify-center rounded-2xl bg-accent/10 text-accent transition-transform active:scale-95"
              >
                <SakurumaLogo className="h-6 w-6" />
              </button>
              <h2 className="text-[26px] font-bold tracking-[-0.025em] text-ink">
                {resetMode
                  ? 'Atur Ulang Sandi'
                  : isSignup
                  ? 'Buat Akun Baru'
                  : 'Selamat Datang'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {resetMode
                  ? 'Masukkan email untuk menerima tautan pemulihan'
                  : isSignup
                  ? 'Mulai kelola keuangan pribadi & keluarga dengan tenang'
                  : 'Masuk ke akun Sakuruma Anda'}
              </p>
            </div>

            {pendingInviteCode && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/55 px-4 py-3 text-xs text-pastel-sage-ink">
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

            {!isOnline && (
              <div
                role="status"
                aria-live="polite"
                data-testid="login-offline-notice"
                className="flex items-start gap-2.5 rounded-2xl border border-pastel-butter-line bg-pastel-butter/65 px-4 py-3 text-xs text-ink"
              >
                <MatIcon name="wifi_off" size={18} className="mt-0.5 shrink-0 text-pastel-butter-ink" />
                <div className="space-y-0.5">
                  <p className="font-bold text-pastel-butter-ink">
                    Sedang Offline — Login pertama butuh internet
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted">
                    Hubungkan ke Wi-Fi atau data seluler untuk masuk pertama kali. Setelah berhasil
                    masuk, Sakuruma tetap bisa dibuka saat offline.
                  </p>
                </div>
              </div>
            )}

            {/* PRIMARY SOCIAL LOGIN: GOOGLE PILL BUTTON */}
            {!resetMode && (
              <>
                <button
                  type="button"
                  disabled={loading || !isOnline}
                  onClick={() => void handleGoogleLogin()}
                  data-testid="google-login-primary"
                  className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-line bg-surface px-5 text-sm font-semibold text-ink shadow-xs transition-colors hover:border-ink/25 hover:bg-elevated/45 disabled:opacity-50 dark:bg-canvas"
                >
                  <GoogleMarkIcon />
                  <span>{loading ? 'Menghubungkan Google...' : 'Lanjutkan dengan Google'}</span>
                </button>

                {/* Subtle Divider */}
                <div className="flex items-center gap-3" aria-hidden="true">
                  <span className="h-px flex-1 bg-line/85" />
                  <span className="text-[11px] font-medium text-muted">
                    {isSignup ? 'Atau daftar dengan email' : 'Atau masuk dengan email'}
                  </span>
                  <span className="h-px flex-1 bg-line/85" />
                </div>
              </>
            )}

            {/* EMAIL & PASSWORD FORM */}
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3" noValidate>
              {isSignup && !resetMode && (
                <div className="relative">
                  <label htmlFor="auth-name" className="sr-only">
                    Nama Panggilan
                  </label>
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted/80">
                    <MatIcon name="person" size={18} />
                  </span>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Nama panggilan (contoh: Budi)"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-muted/65 transition focus:border-accent focus:outline-none dark:bg-canvas"
                    required
                  />
                </div>
              )}

              <div className="relative">
                <label htmlFor="auth-email" className="sr-only">
                  Alamat Email
                </label>
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted/80">
                  <MatIcon name="mail" size={18} />
                </span>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Alamat email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-muted/65 transition focus:border-accent focus:outline-none dark:bg-canvas"
                  required
                />
              </div>

              {!resetMode && (
                <div className="relative">
                  <label htmlFor="auth-pass" className="sr-only">
                    Kata Sandi
                  </label>
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted/80">
                    <MatIcon name="lock" size={18} />
                  </span>
                  <input
                    id="auth-pass"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    minLength={6}
                    placeholder={isSignup ? 'Kata sandi (minimal 6 karakter)' : 'Kata sandi'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-12 text-sm text-ink placeholder:text-muted/65 transition focus:border-accent focus:outline-none dark:bg-canvas"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted/80 transition-colors hover:text-ink"
                  >
                    <MatIcon name={showPass ? 'visibility_off' : 'visibility'} size={18} />
                  </button>
                </div>
              )}

              {isSignup && !resetMode && (
                <div className="relative">
                  <label htmlFor="auth-pass-confirm" className="sr-only">
                    Ulangi Kata Sandi
                  </label>
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted/80">
                    <MatIcon name="lock_reset" size={18} />
                  </span>
                  <input
                    id="auth-pass-confirm"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={6}
                    placeholder="Ulangi kata sandi"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-muted/65 transition focus:border-accent focus:outline-none dark:bg-canvas"
                    required
                  />
                </div>
              )}

              {/* Remember Email + Forgot Password Row */}
              {!resetMode && !isSignup && (
                <div className="flex items-center justify-between px-1 pt-0.5 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-muted select-none">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="h-4 w-4 rounded border-line accent-accent"
                    />
                    <span>Ingat email saya</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setError(null);
                      setInfo(null);
                    }}
                    className="font-semibold text-accent transition-opacity hover:opacity-80 hover:underline"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="animate-pin-shake rounded-2xl bg-expense-soft px-4 py-2.5 text-xs font-medium text-expense"
                >
                  {error}
                </div>
              )}

              {info && (
                <div
                  role="status"
                  className="rounded-2xl bg-income-soft px-4 py-2.5 text-xs font-medium text-income"
                >
                  {info}
                </div>
              )}

              {canResendConfirm && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void handleResendConfirmation()}
                  className="tactile inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-elevated px-4 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent disabled:opacity-50"
                >
                  <MatIcon name="forward_to_inbox" size={16} />
                  <span>{resending ? 'Mengirim ulang...' : 'Kirim Ulang Email Konfirmasi'}</span>
                </button>
              )}

              {/* Primary Submit Pill Button */}
              <button
                type="submit"
                disabled={loading || !isOnline}
                className="tactile relative mt-1 inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-on shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                <span>
                  {loading
                    ? 'Memproses...'
                    : resetMode
                    ? 'Kirim Tautan Pemulihan'
                    : isSignup
                    ? 'Daftar Sekarang'
                    : 'Masuk'}
                </span>
                {!loading && (
                  <span className="absolute right-5 flex items-center">
                    <MatIcon name="arrow_forward" size={18} />
                  </span>
                )}
              </button>
            </form>

            {/* Toggle Login / Signup / Back from Reset */}
            <div className="text-center text-xs text-muted">
              {resetMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(false);
                    setError(null);
                    setInfo(null);
                  }}
                  className="font-semibold text-accent hover:underline"
                >
                  Kembali ke halaman Masuk
                </button>
              ) : isSignup ? (
                <>
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setError(null);
                      setInfo(null);
                      setCanResendConfirm(false);
                    }}
                    className="font-semibold text-accent hover:underline"
                  >
                    Masuk
                  </button>
                </>
              ) : (
                <>
                  Belum punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signup');
                      setError(null);
                      setInfo(null);
                      setCanResendConfirm(false);
                    }}
                    className="font-semibold text-accent hover:underline"
                  >
                    Daftar
                  </button>
                </>
              )}
            </div>

            {/* Subtle Account Continuity & Public Links Footer */}
            <div className="space-y-2 border-t border-line/65 pt-4 text-center">
              <p className="text-[11px] leading-relaxed text-muted/85">
                Akun lama dengan email yang sama otomatis tersambung saat masuk lewat Google.
              </p>
              <p className="text-[11px] text-muted/85">
                <a href="/info" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                  Tentang
                </a>
                {' · '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                  Syarat
                </a>
                {' · '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                  Privasi
                </a>
                {' · '}
                <a href="/panduan" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                  Panduan
                </a>
              </p>
            </div>
          </div>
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
