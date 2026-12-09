import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { callGas, GOOGLE_CLIENT_ID, IS_SIMULATION_MODE, isGasSuccess } from '../lib/gasClient';
import type { UserProfile } from '../types/contract';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { PWAInstallButton } from '../components/pwa/PwaControls';
import {
  fetchMySupabaseProfile,
  signInSupabaseEmail,
  signInSupabaseGoogle,
  signUpSupabaseEmail,
} from '../lib/supabaseClient';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';

interface GisCredentialResponse {
  credential?: string;
}

interface GisIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GisCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      width?: number;
      locale?: string;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GisIdApi;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

export function LoginPage() {
  const { loginSuccess, theme, toggleTheme } = useApp();
  const [email, setEmail] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gisError, setGisError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'gas' | 'supabase'>('gas');
  const [sbIsSignup, setSbIsSignup] = useState(false);
  const [sbFullName, setSbFullName] = useState('');
  const [sbPassword, setSbPassword] = useState('');
  const [sbInfo, setSbInfo] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = useCallback(
    async (response: GisCredentialResponse) => {
      const idToken = (response.credential || '').trim();
      if (!idToken) {
        setError('Token Google tidak diterima. Silakan coba lagi.');
        return;
      }
      setLoading(true);
      setError(null);
      const res = await callGas<{ token: string; user: UserProfile }>('auth.login_google', {
        idToken,
      });
      setLoading(false);
      if (isGasSuccess(res) && res.data?.token && res.data?.user) {
        loginSuccess(res.data.token, res.data.user);
      } else {
        setError(res.message || 'Gagal masuk dengan akun Google.');
      }
    },
    [loginSuccess]
  );

  useEffect(() => {
    if (GOOGLE_CLIENT_ID.length === 0) return;
    let cancelled = false;

    const renderGisButton = () => {
      if (cancelled || !googleBtnRef.current) return;
      const gisId = window.google?.accounts?.id;
      if (!gisId) return;
      setGisError(null);
      googleBtnRef.current.innerHTML = '';
      gisId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (resp) => {
          void handleGoogleCredential(resp);
        },
        auto_select: false,
      });
      gisId.renderButton(googleBtnRef.current, {
        theme: theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        shape: 'pill',
        text: 'signin_with',
        locale: 'id',
        width: 320,
      });
    };

    if (window.google?.accounts?.id) {
      renderGisButton();
      return () => {
        cancelled = true;
      };
    }

    let script = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    const onLoad = () => renderGisButton();
    const onError = () => {
      if (!cancelled) {
        setGisError('Gagal memuat tombol Google Sign-In. Periksa koneksi internet.');
      }
    };

    if (!script) {
      script = document.createElement('script');
      script.src = GIS_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    return () => {
      cancelled = true;
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
    };
  }, [handleGoogleCredential, theme]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Masukkan email anggota serumah.');
      return;
    }
    if (passphrase.length < 12) {
      setError('Passphrase minimal 12 karakter.');
      return;
    }

    setLoading(true);
    const res = await callGas<{ token: string; user: UserProfile }>('auth.login_passphrase', {
      email: email.trim(),
      passphrase,
    });
    setLoading(false);

    if (isGasSuccess(res) && res.data?.token && res.data?.user) {
      loginSuccess(res.data.token, res.data.user);
    } else {
      setError(res.message || 'Email atau passphrase tidak cocok.');
    }
  };

  const handleSimQuickLogin = async (simEmail: string) => {
    setLoading(true);
    setError(null);
    const res = await callGas<{ token: string; user: UserProfile }>('auth.login_passphrase', {
      email: simEmail,
      passphrase: 'sakuruma-local-sim-pass',
    });
    setLoading(false);
    if (isGasSuccess(res) && res.data?.token && res.data?.user) {
      loginSuccess(res.data.token, res.data.user);
    }
  };

  const handleSupabaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSbInfo(null);
    if (!email.trim() || sbPassword.length < 6) {
      setError('Email wajib diisi dan kata sandi minimal 6 karakter.');
      return;
    }
    setLoading(true);
    try {
      const authRes = sbIsSignup
        ? await signUpSupabaseEmail(email, sbPassword, sbFullName)
        : await signInSupabaseEmail(email, sbPassword);

      if (authRes.error) {
        setError(authRes.error.message || 'Gagal autentikasi Supabase.');
        setLoading(false);
        return;
      }

      const sbUser = authRes.data.user;
      if (!authRes.data.session || !sbUser) {
        setSbInfo('Akun dibuat. Jika Confirm Email masih aktif di Supabase, silakan konfirmasi email lalu masuk.');
        setLoading(false);
        return;
      }

      const profile = await fetchMySupabaseProfile(sbUser.id);
      const mapped: UserProfile = {
        user_id: sbUser.id,
        email: profile?.email || sbUser.email || email.trim(),
        display_name:
          profile?.display_name || sbFullName.trim() || (sbUser.email || 'Anggota').split('@')[0],
        role: profile?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
        status: 'ACTIVE',
        created_at: profile?.created_at || new Date().toISOString(),
        last_login_at: new Date().toISOString(),
      };
      setLoading(false);
      loginSuccess(authRes.data.session.access_token, mapped);
    } catch {
      setError('Tidak dapat terhubung ke server Supabase.');
      setLoading(false);
    }
  };

  const handleSupabaseGoogle = async () => {
    setError(null);
    setLoading(true);
    const { error: oauthErr } = await signInSupabaseGoogle();
    if (oauthErr) {
      setError(oauthErr.message || 'Gagal membuka login Google via Supabase.');
      setLoading(false);
    }
  };

  return (
    <div className="pwa-safe-top pwa-safe-bottom relative grid min-h-[100dvh] w-full grid-cols-1 bg-canvas text-ink lg:grid-cols-12">
      {/* Top-right Light/Dark Theme Switcher (Stitch 1:1) */}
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

      {/* Left Panel: Warm Editorial Visual Showcase (7 columns on Desktop, Compact Editorial Header on Mobile) */}
      <section className="bg-dot-warm relative flex flex-col justify-between overflow-hidden border-b border-line bg-elevated/60 px-4 pb-4 pt-6 lg:col-span-7 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        {/* Brand Header (pr-12 on mobile so theme button never overlaps) */}
        <div className="relative z-10 flex items-center gap-2.5 pr-12 lg:gap-3 lg:pr-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm lg:h-11 lg:w-11">
            <SakurumaLogo className="h-5 w-5 lg:h-6 lg:w-6" />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-semibold tracking-tight text-ink lg:text-lg">Sakuruma</span>
            <span className="text-[11px] font-medium text-muted lg:text-xs">
              Ruang Keuangan Pribadi &amp; Keluarga Serumah
            </span>
          </div>
        </div>

        {/* Center Editorial Headline & Warm Bento Cards */}
        <div className="relative z-10 mt-3 flex max-w-xl flex-col gap-3 lg:my-0 lg:gap-6">
          {/* Desktop Pill Badge */}
          <div className="hidden items-center gap-1.5 self-start rounded-full border border-line bg-surface px-3.5 py-1.5 lg:inline-flex">
            <MatIcon name="auto_awesome" size={16} className="text-accent" />
            <span className="text-xs font-semibold text-accent">
              100% Data Milik Keluarga di Google Sheets &amp; Drive
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 lg:gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-3">
              <h1 className="text-[28px] font-bold leading-[36px] tracking-tight text-ink lg:text-[40px] lg:leading-[48px]">
                Tenang bareng, tercatat rapi di rumah sendiri.
              </h1>
              <p className="hidden text-base leading-relaxed text-muted lg:block">
                Satu ruang hangat untuk suami dan istri memantau saldo dompet, sisa jatah anggaran
                bulanan, dan target tabungan bersama — bebas bentrok dan tanpa tautan struk publik.
              </p>
            </div>

            {/* Mobile Wallet Frame */}
            <div
              className="flex shrink-0 items-center justify-center rounded-2xl border border-dark-outline-variant bg-dark-surface p-2 shadow-sm lg:hidden"
              aria-hidden="true"
            >
              <PocketWalletIllustration width={64} height={52} />
            </div>

            {/* Desktop Wallet Frame */}
            <div
              className="hidden shrink-0 items-center justify-center rounded-2xl border border-dark-outline-variant bg-dark-surface p-3 shadow-sm xl:flex"
              aria-hidden="true"
            >
              <PocketWalletIllustration width={108} height={88} />
            </div>
          </div>

          {/* Mobile Compact Pill Badge */}
          <div className="inline-flex items-center gap-1.5 self-start rounded-full border border-line bg-surface px-3 py-1 lg:hidden">
            <MatIcon name="auto_awesome" size={14} className="text-accent" />
            <span className="text-[11px] font-semibold text-accent">
              100% Data Milik Keluarga di Sheets &amp; Drive
            </span>
          </div>

          {/* 3 Warm Bento Feature Cards (Desktop) */}
          <div className="hidden grid-cols-3 items-stretch gap-3 pt-1 sm:grid">
            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <MatIcon name="diversity_1" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Pos Bersama &amp; Pribadi</span>
              <p className="text-xs leading-snug text-muted">
                Pisahkan arus kas keluarga dan dompet pribadi dalam satu klik.
              </p>
            </div>

            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-income-soft text-income">
                <MatIcon name="verified_user" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Anti-Bentrok Saldo</span>
              <p className="text-xs leading-snug text-muted">
                Pengaman DELTA_LOCK_ONLY + idempotency saat input bersamaan.
              </p>
            </div>

            <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
                <MatIcon name="lock" size={18} />
              </div>
              <span className="text-xs font-semibold text-ink">Struk Drive Privat</span>
              <p className="text-xs leading-snug text-muted">
                Berkas struk CONFIDENTIAL tanpa thumbnail &amp; link-sharing publik.
              </p>
            </div>
          </div>
        </div>

        {/* Footer Access Profile */}
        <div className="relative z-10 hidden items-center gap-2 text-xs text-muted lg:flex">
          <MatIcon name="lock" size={16} className="text-accent" />
          <span>Profil Akses P4 · Internal Keluarga (2–4 Anggota) · PIN Step-Up 6 Digit Admin</span>
        </div>
      </section>

      {/* Right Panel: Focused Login Card (5 columns) */}
      <section className="flex items-start justify-center px-4 py-4 lg:col-span-5 lg:items-center lg:px-10 lg:py-8">
        <main className="animate-page-enter flex w-full max-w-[410px] flex-col gap-5 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
          <header className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <MatIcon name="waving_hand" size={20} />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold text-ink sm:text-[22px] sm:leading-7">
                Selamat datang kembali
              </h2>
              <p className="text-xs leading-relaxed text-muted">
                Masuk dengan akun anggota serumah untuk melanjutkan pencatatan.
              </p>
            </div>
          </header>

          {/* Hybrid Auth Mode Switcher: Keluarga (Sheets GAS) vs Akun Supabase */}
          <div
            role="tablist"
            aria-label="Pilih metode autentikasi"
            className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-elevated p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'gas'}
              onClick={() => {
                setAuthMode('gas');
                setError(null);
                setSbInfo(null);
              }}
              className={`tactile min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'gas' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              Passphrase / Sheets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'supabase'}
              onClick={() => {
                setAuthMode('supabase');
                setError(null);
                setSbInfo(null);
              }}
              className={`tactile min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'supabase' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              Akun Supabase
            </button>
          </div>

          {authMode === 'supabase' ? (
            <form onSubmit={(e) => void handleSupabaseSubmit(e)} className="flex flex-col gap-3.5" noValidate>
              {sbIsSignup && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sb-name" className="text-xs font-semibold text-muted">
                    Nama Lengkap
                  </label>
                  <input
                    id="sb-name"
                    type="text"
                    placeholder="Nama panggilan di rumah"
                    value={sbFullName}
                    onChange={(e) => setSbFullName(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink transition focus:border-accent"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="sb-email" className="text-xs font-semibold text-muted">
                  Email Akun
                </label>
                <input
                  id="sb-email"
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
                <label htmlFor="sb-pass" className="text-xs font-semibold text-muted">
                  Kata Sandi (min. 6 karakter)
                </label>
                <input
                  id="sb-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={sbIsSignup ? 'new-password' : 'current-password'}
                  placeholder="Masukkan kata sandi"
                  value={sbPassword}
                  onChange={(e) => setSbPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink transition focus:border-accent"
                  required
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="animate-pin-shake rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense"
                >
                  {error}
                </div>
              )}

              {sbInfo && (
                <div
                  role="status"
                  className="rounded-xl bg-income-soft px-3.5 py-2.5 text-xs font-semibold text-income"
                >
                  {sbInfo}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                {loading
                  ? 'Memproses akun...'
                  : sbIsSignup
                  ? 'Daftar & Masuk Otomatis'
                  : 'Masuk dengan Supabase'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSupabaseGoogle()}
                className="tactile inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-4 text-xs font-semibold text-ink hover:bg-elevated disabled:opacity-50"
              >
                <MatIcon name="account_circle" size={18} className="text-accent" />
                <span>Lanjutkan dengan Google (Supabase OAuth)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSbIsSignup((v) => !v);
                  setError(null);
                  setSbInfo(null);
                }}
                className="text-center text-xs font-semibold text-accent hover:underline"
              >
                {sbIsSignup ? 'Sudah punya akun? Masuk di sini' : 'Belum punya akun? Daftar baru'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-xs font-semibold text-muted">
                Email Anggota
              </label>
              <input
                id="login-email"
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
                <label htmlFor="login-pass" className="text-xs font-semibold text-muted">
                  Passphrase
                </label>
                <span className="text-[11px] font-medium text-muted">Minimal 12 karakter</span>
              </div>
              <div className="relative">
                <input
                  id="login-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  minLength={12}
                  placeholder="Masukkan passphrase rahasia"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-line bg-canvas py-2.5 pl-3.5 pr-11 text-sm text-ink transition focus:border-accent"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Sembunyikan passphrase' : 'Tampilkan passphrase'}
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

            <button
              type="submit"
              disabled={loading}
              className="tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              {loading ? 'Memverifikasi sesi...' : 'Masuk ke Sakuruma'}
            </button>
          </form>
          )}

          {authMode === 'gas' && GOOGLE_CLIENT_ID.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-line" />
                <span className="shrink-0 bg-surface px-3 text-[11px] font-medium text-muted">atau</span>
                <div className="w-full border-t border-line" />
              </div>
              <div className="flex flex-col items-center justify-center gap-2">
                <div
                  ref={googleBtnRef}
                  className="flex min-h-[44px] w-full items-center justify-center"
                />
                {gisError && (
                  <p className="text-center text-xs font-semibold text-expense">{gisError}</p>
                )}
              </div>
            </div>
          )}

          {/* Gate W-09: Demo shortcuts STRICTLY hidden when production VITE_GAS_API_URL is set */}
          {IS_SIMULATION_MODE && (
            <div className="flex flex-col gap-2 rounded-xl border border-line bg-elevated p-3.5">
              <span className="text-[11px] font-medium text-muted">
                Simulasi Lokal (otomatis disembunyikan di produksi):
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSimQuickLogin('admin@sakuruma.local')}
                  disabled={loading}
                  className="tactile min-h-[44px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-accent-soft hover:text-accent"
                >
                  Masuk Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleSimQuickLogin('pasangan@sakuruma.local')}
                  disabled={loading}
                  className="tactile min-h-[44px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-accent-soft hover:text-accent"
                >
                  Masuk Anggota
                </button>
              </div>
            </div>
          )}

          <p className="text-center text-[11px] font-medium text-muted">
            Akses khusus anggota keluarga. Hubungi Admin jika memerlukan akun baru.
          </p>
        </main>
      </section>
    </div>
  );
}
