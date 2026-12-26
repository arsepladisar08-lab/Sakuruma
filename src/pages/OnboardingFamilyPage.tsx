import React, { useEffect, useState } from 'react';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { MatIcon } from '../components/ui/StitchGraphics';
import { SegmentedTabs } from '../components/ui/MotionPrimitives';
import { useApp } from '../context/AppContext';
import { invalidateGasCache } from '../lib/gasClient';
import {
  clearPendingInviteCode,
  getPendingInviteCode,
  normalizeInviteCode,
} from '../lib/inviteLink';
import {
  createFamilyHousehold,
  joinFamilyByCode,
  previewFamilyByInviteCode,
} from '../lib/supabaseClient';

export function OnboardingFamilyPage() {
  const { user, theme, toggleTheme, refreshSupabaseProfile, logout, showToast } = useApp();
  const initialInvite = getPendingInviteCode();

  const [mode, setMode] = useState<'create' | 'join'>(initialInvite ? 'join' : 'create');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [fromInviteLink, setFromInviteLink] = useState(Boolean(initialInvite));
  const [previewFamilyName, setPreviewFamilyName] = useState<string | null>(null);
  const [joinRole, setJoinRole] = useState<'ISTRI' | 'ANAK'>('ISTRI');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clean = normalizeInviteCode(inviteCode);
    if (clean.replace(/[^A-Z0-9]/g, '').length < 4) {
      setPreviewFamilyName(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void previewFamilyByInviteCode(clean).then((res) => {
        if (!active) return;
        setPreviewFamilyName(res.found && res.familyName ? res.familyName : null);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inviteCode]);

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
    clearPendingInviteCode();
    invalidateGasCache();
    showToast('Rumah keluarga berhasil dibuat! Anda terdaftar sebagai Kepala Keluarga.', 'success');
    await refreshSupabaseProfile();
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = normalizeInviteCode(inviteCode);
    if (code.replace(/[^A-Z0-9]/g, '').length < 4) {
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
    clearPendingInviteCode();
    invalidateGasCache();
    showToast(
      `Berhasil bergabung ke ${res.familyName || 'rumah keluarga'} sebagai ${joinRole === 'ISTRI' ? 'Istri / Pasangan' : 'Anak'}.`,
      'success'
    );
    await refreshSupabaseProfile();
  };

  return (
    <div className="pwa-safe-top pwa-safe-bottom pwa-safe-x relative flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-4 py-8 text-ink">
      {/* Top-right Theme Toggle */}
      <button
        type="button"
        onClick={(e) => toggleTheme(e)}
        aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
        className="pwa-safe-top tactile fixed right-4 top-4 inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-colors hover:bg-accent-soft hover:text-accent"
      >
        <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={20} />
      </button>

      {/* Frameless Minimalist Onboarding Container */}
      <main className="animate-page-enter flex w-full max-w-[420px] flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-md">
            <SakurumaLogo className="h-6 w-6" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-serif text-[28px] font-medium leading-[1.15] tracking-tight text-ink sm:text-[32px]">
              {mode === 'join' && previewFamilyName ? `Gabung ke ${previewFamilyName}` : 'Siapkan Rumah'}
            </h1>
            <p className="text-xs text-muted">
              Masuk sebagai <strong className="font-semibold text-ink">{user?.email}</strong>
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <SegmentedTabs
          value={mode}
          onChange={(next) => {
            setMode(next);
            setError(null);
          }}
          layoutId="onboarding-mode-pill"
          ariaLabel="Pilih cara menyiapkan rumah"
          className="w-full bg-elevated"
          activePillClass="bg-surface shadow-sm"
          activeTextClass="text-ink"
          options={[
            {
              id: 'create',
              label: 'Buat Rumah',
              icon: <MatIcon name="home" size={16} />,
            },
            {
              id: 'join',
              label: 'Gabung Rumah',
              icon: <MatIcon name="group" size={16} />,
            },
          ]}
        />

        {mode === 'create' ? (
          <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              <span>Nama Rumah / Keluarga</span>
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="Contoh: Keluarga Pratama"
                className="min-h-[48px] rounded-xl border border-line bg-surface px-4 text-sm text-ink shadow-sm transition focus:border-accent"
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
              className="tactile inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <span>{busy ? 'Menyiapkan rumah...' : 'Buat Rumah & Mulai'}</span>
              <MatIcon name="arrow_forward" size={18} />
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleJoin(e)} className="flex flex-col gap-4">
            {fromInviteLink && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/55 px-3.5 py-2.5 text-xs text-pastel-sage-ink">
                <MatIcon name="mark_email_read" size={17} className="mt-0.5 shrink-0" />
                <span>
                  Kode undangan otomatis terisi dari tautan keluarga
                  {previewFamilyName ? (
                    <>
                      {' '}
                      (<strong>{previewFamilyName}</strong>)
                    </>
                  ) : null}
                  . Pilih peran Anda lalu klik <strong>Gabung ke Rumah</strong>.
                </span>
              </div>
            )}

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
              <span>Kode Undangan Keluarga</span>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(normalizeInviteCode(e.target.value));
                  setFromInviteLink(false);
                }}
                placeholder="Contoh: SKRM-A1B2C3"
                className="min-h-[48px] rounded-xl border border-line bg-surface px-4 font-mono text-sm uppercase tracking-wider text-ink shadow-sm transition focus:border-accent"
                required
              />
              {previewFamilyName && !fromInviteLink && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-income">
                  <MatIcon name="check_circle" size={14} />
                  <span>Rumah ditemukan: {previewFamilyName}</span>
                </span>
              )}
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-ink">Peran di Rumah</span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setJoinRole('ISTRI')}
                  className={`tactile flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    joinRole === 'ISTRI'
                      ? 'border-accent bg-accent-soft text-accent shadow-xs'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <MatIcon name="favorite" size={16} />
                  <span>Istri / Pasangan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setJoinRole('ANAK')}
                  className={`tactile flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    joinRole === 'ANAK'
                      ? 'border-accent bg-accent-soft text-accent shadow-xs'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <MatIcon name="child_care" size={16} />
                  <span>Anak</span>
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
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
              className="tactile inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <span>{busy ? 'Memverifikasi kode...' : 'Gabung ke Rumah'}</span>
              <MatIcon name="arrow_forward" size={18} />
            </button>
          </form>
        )}

        <p className="text-center text-[11px] leading-relaxed text-muted">
          Gratis · Otomatis mulai di Mode Uji Coba (100 transaksi) dan bisa dihubungkan ke Google
          Drive kapan saja.
        </p>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => void logout()}
            className="tactile inline-flex min-h-[40px] items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-muted shadow-xs transition-colors hover:bg-expense-soft hover:text-expense"
          >
            <MatIcon name="logout" size={16} />
            <span>Keluar Akun</span>
          </button>
        </div>
      </main>
    </div>
  );
}
