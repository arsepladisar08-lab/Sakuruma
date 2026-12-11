import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getSessionToken } from '../../lib/gasClient';
import {
  getSupabaseAuthIdentities,
  updateSupabaseUserPassword,
} from '../../lib/supabaseClient';
import { MatIcon } from '../ui/StitchGraphics';

function evaluatePasswordStrength(pw: string): {
  label: string;
  score: 0 | 1 | 2 | 3;
  barClass: string;
  textClass: string;
} {
  if (!pw) {
    return { label: '', score: 0, barClass: 'bg-line', textClass: 'text-muted' };
  }
  let pts = 0;
  if (pw.length >= 8) pts += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) pts += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) pts += 1;
  if (pw.length < 8 || pts <= 1) {
    return {
      label: 'Lemah (min. 8 karakter)',
      score: 1,
      barClass: 'bg-danger',
      textClass: 'text-danger',
    };
  }
  if (pts === 2) {
    return {
      label: 'Cukup baik',
      score: 2,
      barClass: 'bg-warning',
      textClass: 'text-warning',
    };
  }
  return {
    label: 'Kuat',
    score: 3,
    barClass: 'bg-success',
    textClass: 'text-success',
  };
}

export function AccountPasswordCard() {
  const { user, showToast } = useApp();
  const isSandbox = (getSessionToken() || '').startsWith('sim_tok_');

  const [syncedEmail, setSyncedEmail] = useState<string>(user?.email || '');
  const [providers, setProviders] = useState<string[]>([]);
  const [hasPassword, setHasPassword] = useState<boolean>(false);
  const [loadingIdentity, setLoadingIdentity] = useState<boolean>(!isSandbox);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isSandbox) return;
    let active = true;
    void getSupabaseAuthIdentities().then((info) => {
      if (!active) return;
      if (info.email) setSyncedEmail(info.email);
      setProviders(info.providers);
      setHasPassword(info.hasPasswordProvider);
      setLoadingIdentity(false);
    });
    return () => {
      active = false;
    };
  }, [isSandbox, user?.email]);

  const strength = evaluatePasswordStrength(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isSandbox) {
      setFormError('Pengaturan kata sandi hanya aktif untuk akun Sakuruma asli (bukan Sandbox).');
      return;
    }
    if (newPassword.length < 8) {
      setFormError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSaving(true);
    const res = await updateSupabaseUserPassword(newPassword);
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error || 'Gagal menyimpan kata sandi.');
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setHasPassword(true);
    if (!providers.includes('email')) {
      setProviders((prev) => [...prev, 'email']);
    }
    showToast(
      hasPassword
        ? 'Kata sandi akun berhasil diperbarui.'
        : 'Kata sandi ditambahkan! Kini Anda bisa masuk memakai email & kata sandi tanpa login Google.',
      'success'
    );
  };

  const hasGoogle = providers.includes('google');

  return (
    <section className="rounded-[22px] border border-line bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-sky text-pastel-sky-ink">
            <MatIcon name="password" size={20} />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">
              {hasPassword ? 'Ubah Kata Sandi Login' : 'Tambah Kata Sandi Login'}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Masuk langsung dengan email &amp; kata sandi tanpa perlu menghubungkan ulang akun Google.
              Identitas keluarga, dompet, dan penyimpanan tetap tersinkron ke email yang sama.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!loadingIdentity && hasGoogle && (
            <span className="inline-flex items-center gap-1 rounded-full border border-pastel-sage-line bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink">
              <MatIcon name="verified_user" size={13} />
              <span>Google Aktif</span>
            </span>
          )}
          {!loadingIdentity && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                hasPassword
                  ? 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink'
                  : 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink'
              }`}
            >
              <MatIcon name={hasPassword ? 'key' : 'lock_open'} size={13} />
              <span>{hasPassword ? 'Sandi Aktif' : 'Belum Ada Sandi'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Synced Email Identity Banner */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <MatIcon name="mail" size={16} className="text-accent" />
          <span className="text-muted">Email tersinkron:</span>
          <span className="font-semibold text-ink">{syncedEmail || user?.email || '-'}</span>
        </div>
        <span className="text-[11px] font-medium text-muted">1 Akun · 1 Identitas</span>
      </div>

      {isSandbox ? (
        <p className="mt-3 rounded-xl border border-pastel-butter-line bg-pastel-butter/40 px-3.5 py-2.5 text-xs text-pastel-butter-ink">
          Anda sedang di <strong>Mode Developer Sandbox</strong>. Pengaturan tambah/edit kata sandi aktif
          ketika masuk menggunakan akun Sakuruma asli.
        </p>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="acc-new-pw" className="text-xs font-semibold text-muted">
              {hasPassword ? 'Kata Sandi Baru' : 'Buat Kata Sandi'}
            </label>
            <div className="relative">
              <input
                id="acc-new-pw"
                type={showPass ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setFormError(null);
                }}
                placeholder="Minimal 8 karakter"
                autoComplete="new-password"
                className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3.5 pr-11 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
                required
                minLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:text-ink"
              >
                <MatIcon name={showPass ? 'visibility_off' : 'visibility'} size={18} />
              </button>
            </div>
            {newPassword && (
              <div className="flex items-center gap-2 pt-0.5">
                <div className="grid flex-1 grid-cols-3 gap-1">
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= step ? strength.barClass : 'bg-line'
                      }`}
                    />
                  ))}
                </div>
                <span className={`text-[11px] font-semibold ${strength.textClass}`}>
                  {strength.label}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="acc-confirm-pw" className="text-xs font-semibold text-muted">
              Ulangi Kata Sandi
            </label>
            <input
              id="acc-confirm-pw"
              type={showPass ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setFormError(null);
              }}
              placeholder="Ketik ulang kata sandi"
              autoComplete="new-password"
              className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
              required
              minLength={8}
            />
          </div>

          {formError && (
            <div className="sm:col-span-2 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2 text-xs font-semibold text-danger">
              {formError}
            </div>
          )}

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-muted">
              Login Google Anda tetap berfungsi seperti biasa setelah kata sandi ditambahkan.
            </p>
            <button
              type="submit"
              disabled={saving || newPassword.length < 8}
              className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-on transition hover:opacity-95 disabled:opacity-50"
            >
              <MatIcon name="save" size={17} />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : hasPassword
                  ? 'Perbarui Kata Sandi'
                  : 'Simpan Kata Sandi'}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
