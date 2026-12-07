import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, GOOGLE_CLIENT_ID, IS_SIMULATION_MODE, isGasSuccess } from '../lib/gasClient';
import type { UserProfile } from '../types/contract';
import { SakusamaLogo } from '../components/ui/SakusamaLogo';

export function LoginPage() {
  const { theme, toggleTheme, loginSuccess } = useApp();
  const [email, setEmail] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      passphrase: 'sakusama-local-sim-pass',
    });
    setLoading(false);
    if (isGasSuccess(res) && res.data?.token && res.data?.user) {
      loginSuccess(res.data.token, res.data.user);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10 text-ink">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Ganti mode tema"
        className="fixed right-4 top-4 flex min-h-[42px] items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        <span>{theme === 'dark' ? 'Terang' : 'Soft Dark'}</span>
      </button>

      <div className="card-surface w-full max-w-[420px] rounded-2xl p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-on">
            <SakusamaLogo className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Sakusama</h1>
          <p className="mt-1 text-sm text-muted">
            Ruang keuangan serumah untuk berdua, milik keluarga sendiri.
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
              className="w-full min-h-[46px] rounded-xl border border-line bg-canvas px-3.5 text-base text-ink sm:text-sm"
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
                className="w-full min-h-[46px] rounded-xl border border-line bg-canvas py-2.5 pl-3.5 pr-11 text-base text-ink sm:text-sm"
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
            <div role="alert" className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-xl bg-accent px-4 text-sm font-bold text-accent-on transition hover:opacity-95 disabled:opacity-50"
          >
            {loading ? 'Memverifikasi sesi...' : 'Masuk ke Sakusama'}
          </button>
        </form>

        {GOOGLE_CLIENT_ID.length > 0 && (
          <div className="mt-5">
            <div className="relative mb-4 flex items-center justify-center">
              <div className="w-full border-t border-line" />
              <span className="bg-surface px-3 text-xs text-muted">atau</span>
              <div className="w-full border-t border-line" />
            </div>
            <p className="text-center text-xs text-muted">
              Google Sign-In Allowlist siap dihubungkan melalui Google Identity Services (Client ID terdeteksi).
            </p>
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
                onClick={() => handleSimQuickLogin('admin@sakusama.local')}
                disabled={loading}
                className="min-h-[38px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
              >
                Masuk Admin
              </button>
              <button
                type="button"
                onClick={() => handleSimQuickLogin('pasangan@sakusama.local')}
                disabled={loading}
                className="min-h-[38px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent"
              >
                Masuk Anggota
              </button>
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
          <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Akses internal P4 · Data di Google Sheets &amp; Drive keluarga sendiri.</span>
        </div>
      </div>
    </div>
  );
}
