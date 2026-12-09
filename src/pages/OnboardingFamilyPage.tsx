import React, { useState } from 'react';
import { Home, KeyRound, LogOut, ShieldCheck, Users } from 'lucide-react';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { useApp } from '../context/AppContext';
import { createFamilyHousehold, joinFamilyByCode } from '../lib/supabaseClient';

export function OnboardingFamilyPage() {
  const { user, refreshSupabaseProfile, logout, showToast } = useApp();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [joinRole, setJoinRole] = useState<'ISTRI' | 'ANAK'>('ISTRI');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = familyName.trim();
    if (trimmed.length < 3) {
      setError('Nama rumah minimal 3 karakter (mis. Keluarga Budi).');
      return;
    }
    setBusy(true);
    const res = await createFamilyHousehold(trimmed);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal membuat rumah keluarga.');
      return;
    }
    showToast('Rumah keluarga berhasil dibuat! Anda terdaftar sebagai Kepala Keluarga.', 'success');
    await refreshSupabaseProfile();
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = inviteCode.trim().toUpperCase();
    if (code.length < 6) {
      setError('Masukkan kode undangan yang valid dari Kepala Keluarga (contoh: SKRM-A1B2C3).');
      return;
    }
    setBusy(true);
    const res = await joinFamilyByCode(code, joinRole);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Kode undangan tidak ditemukan.');
      return;
    }
    showToast(
      `Berhasil bergabung sebagai ${joinRole === 'ISTRI' ? 'Istri' : 'Anak'}.`,
      'success'
    );
    await refreshSupabaseProfile();
  };

  return (
    <div className="pwa-safe-top pwa-safe-bottom pwa-safe-x flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-4 py-8 text-ink">
      <div className="animate-page-enter card-surface w-full max-w-lg rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent text-accent-on">
              <SakurumaLogo className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-ink">Siapkan Rumah Sakuruma</h1>
              <p className="text-xs text-muted">
                Masuk sebagai <strong className="text-ink">{user?.email}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Keluar akun"
            className="tactile inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-canvas text-muted hover:bg-expense-soft hover:text-expense"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 rounded-2xl border border-line bg-elevated/70 px-4 py-3 text-xs leading-relaxed text-muted">
          Semua fitur Sakuruma <strong className="text-ink">gratis</strong>. Anda otomatis mulai di{' '}
          <strong className="text-ink">Mode Uji Coba</strong> (hingga 100 transaksi), dan kapan pun siap
          bisa memindahkan seluruh data ke <strong className="text-ink">Google Sheets &amp; Drive pribadi</strong>{' '}
          langsung dari menu Penyimpanan.
        </p>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`tactile flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-colors ${
              mode === 'create'
                ? 'border-accent bg-accent-soft/60'
                : 'border-line bg-canvas hover:bg-elevated'
            }`}
          >
            <Home className="h-5 w-5 text-accent" />
            <span className="text-sm font-bold text-ink">Buat Rumah Baru</span>
            <span className="text-[11px] text-muted">Kepala Keluarga / Suami</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError(null);
            }}
            className={`tactile flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-colors ${
              mode === 'join'
                ? 'border-accent bg-accent-soft/60'
                : 'border-line bg-canvas hover:bg-elevated'
            }`}
          >
            <Users className="h-5 w-5 text-accent" />
            <span className="text-sm font-bold text-ink">Gabung Rumah</span>
            <span className="text-[11px] text-muted">Istri atau Anak</span>
          </button>
        </div>

        {mode === 'create' ? (
          <form onSubmit={(e) => void handleCreate(e)} className="mt-5 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">
              <span>Nama Rumah / Keluarga</span>
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="Contoh: Keluarga Pratama"
                className="min-h-[48px] rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink focus:border-accent"
                required
              />
            </label>

            {error && (
              <p role="alert" className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="tactile inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on hover:opacity-95 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{busy ? 'Menyiapkan rumah...' : 'Buat Rumah & Masuk Aplikasi'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleJoin(e)} className="mt-5 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">
              <span>Kode Undangan dari Kepala Keluarga</span>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Contoh: SKRM-A1B2C3"
                className="min-h-[48px] rounded-xl border border-line bg-canvas px-3.5 font-mono text-sm uppercase tracking-wider text-ink focus:border-accent"
                required
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-muted">Peran Anda di Rumah</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setJoinRole('ISTRI')}
                  className={`tactile min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                    joinRole === 'ISTRI'
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink'
                  }`}
                >
                  Istri / Pasangan
                </button>
                <button
                  type="button"
                  onClick={() => setJoinRole('ANAK')}
                  className={`tactile min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                    joinRole === 'ANAK'
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink'
                  }`}
                >
                  Anak (Dompet Pribadi)
                </button>
              </div>
              <p className="text-[11px] text-muted">
                {joinRole === 'ISTRI'
                  ? 'Istri dapat mengakses keuangan bersama, anggaran, target, Ruang Berdua, dan Ruang Keluarga.'
                  : 'Akun Anak hanya mengakses uang jajan & tabungan pribadinya sendiri serta Ruang Keluarga.'}
              </p>
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-semibold text-expense">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="tactile inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on hover:opacity-95 disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              <span>{busy ? 'Memverifikasi kode...' : 'Gabung ke Rumah'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
