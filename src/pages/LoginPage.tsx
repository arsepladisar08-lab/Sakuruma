import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, FileLock2, HeartHandshake, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, GOOGLE_CLIENT_ID, IS_SIMULATION_MODE, isGasSuccess } from '../lib/gasClient';
import type { UserProfile } from '../types/contract';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { ThemeToggleButton } from '../components/ui/ThemeToggleButton';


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
  const { loginSuccess, theme } = useApp();
  const [email, setEmail] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gisError, setGisError] = useState<string | null>(null);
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

  return (
    <div className="relative min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-12">
      {/* Floating Animated Theme Switcher */}
      <div className="fixed right-4 top-4 z-30">
        <ThemeToggleButton />
      </div>

      {/* Left Panel: Premium Warm Editorial Visual Showcase (100% Vector & Semantic CSS) */}
      <section className="bg-dot-warm relative flex flex-col justify-between overflow-hidden border-b border-line bg-elevated/60 px-6 py-10 lg:col-span-7 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        {/* Soft Warm Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-accent-soft opacity-80 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 right-0 h-80 w-80 rounded-full bg-income-soft opacity-70 blur-3xl"
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm">
            <SakurumaLogo className="h-6 w-6" />
          </div>
          <div>
            <span className="text-lg font-extrabold tracking-tight text-ink">Sakuruma</span>
            <p className="text-xs font-medium text-muted">Ruang Keuangan Pribadi &amp; Keluarga Serumah</p>
          </div>
        </div>

        {/* Center Editorial Headline & Warm Bento Graphic */}
        <div className="relative z-10 my-8 max-w-xl space-y-6 lg:my-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-accent">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>100% Data Milik Keluarga di Google Sheets &amp; Drive</span>
          </div>

          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-4xl">
            Tenang bareng, tercatat rapi di rumah sendiri.
          </h1>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Satu ruang hangat untuk suami dan istri memantau saldo dompet, sisa jatah anggaran bulanan, dan target tabungan bersama — bebas bentrok dan tanpa tautan struk publik.
          </p>

          {/* Stylish Warm Bento Illustration Cards (Zero Fabricated Metrics) */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
            <div className="card-surface animate-gentle-float rounded-2xl p-4">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <HeartHandshake className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink">Pos Bersama &amp; Pribadi</div>
              <p className="mt-1 text-[11px] leading-snug text-muted">
                Pisahkan arus kas keluarga dan dompet pribadi dalam satu klik.
              </p>
            </div>

            <div className="card-surface rounded-2xl p-4">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-income-soft text-income">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink">Anti-Bentrok Saldo</div>
              <p className="mt-1 text-[11px] leading-snug text-muted">
                Pengaman DELTA_LOCK_ONLY + idempotency saat input bersamaan.
              </p>
            </div>

            <div className="card-surface rounded-2xl p-4">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-warning-soft text-warning">
                <FileLock2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink">Struk Drive Privat</div>
              <p className="mt-1 text-[11px] leading-snug text-muted">
                Berkas struk CONFIDENTIAL tanpa thumbnail &amp; link-sharing publik.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 hidden items-center gap-2 text-xs text-muted lg:flex">
          <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Profil Akses P4 · Internal Keluarga (2–4 Anggota) · PIN Step-Up 6 Digit Admin</span>
        </div>
      </section>

      {/* Right Panel: Focused Login Card */}
      <section className="flex items-center justify-center px-5 py-10 lg:col-span-5 lg:px-10">
        <div className="animate-page-enter card-surface w-full max-w-[410px] rounded-2xl p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-extrabold tracking-tight text-ink">Selamat datang kembali</h2>
            <p className="mt-1 text-xs text-muted">
              Masuk dengan akun anggota serumah untuk melanjutkan pencatatan.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-muted">
                Email Anggota
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-line bg-canvas px-3.5 text-base text-ink transition focus:border-accent sm:text-sm"
                required
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-pass" className="text-xs font-semibold text-muted">
                  Passphrase
                </label>
                <span className="text-[11px] text-muted">Minimal 12 karakter</span>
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
                  className="w-full min-h-[46px] rounded-xl border border-line bg-canvas py-2.5 pl-3.5 pr-11 text-base text-ink transition focus:border-accent sm:text-sm"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Sembunyikan passphrase' : 'Tampilkan passphrase'}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-ink"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="animate-pin-shake rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tactile w-full min-h-[46px] rounded-xl bg-accent px-4 text-sm font-bold text-accent-on hover:opacity-95 disabled:opacity-50"
            >
              {loading ? 'Memverifikasi sesi...' : 'Masuk ke Sakuruma'}
            </button>
          </form>

          {GOOGLE_CLIENT_ID.length > 0 && (
            <div className="mt-5">
              <div className="relative mb-4 flex items-center justify-center">
                <div className="w-full border-t border-line" />
                <span className="bg-surface px-3 text-xs text-muted">atau</span>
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
            <div className="mt-5 rounded-xl border border-line bg-elevated p-3.5">
              <p className="mb-2 text-[11px] font-semibold text-muted">
                Simulasi Lokal (otomatis disembunyikan di produksi):
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSimQuickLogin('admin@sakuruma.local')}
                  disabled={loading}
                  className="tactile min-h-[38px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  Masuk Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleSimQuickLogin('pasangan@sakuruma.local')}
                  disabled={loading}
                  className="tactile min-h-[38px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
                >
                  Masuk Anggota
                </button>
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-[11px] text-muted">
            Akses khusus anggota keluarga. Hubungi Admin jika memerlukan akun baru.
          </p>
        </div>
      </section>
    </div>
  );
}
