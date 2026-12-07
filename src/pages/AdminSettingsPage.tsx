import React, { useEffect, useState } from 'react';
import { Lock, Moon, Plus, ShieldCheck, Sun, UserX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import type { AppConfigData, CategoryKind, UserProfile, UserRole } from '../types/contract';
import { PinStepUpModal } from '../components/security/PinStepUpModal';

export default function AdminSettingsPage() {
  const { user, theme, toggleTheme, maskAmounts, toggleMaskAmounts, refreshTick, triggerRefresh, showToast } =
    useApp();

  const [tab, setTab] = useState<'categories' | 'members' | 'appearance'>('categories');
  const [config, setConfig] = useState<AppConfigData | null>(null);
  const [members, setMembers] = useState<UserProfile[]>([]);

  // New category form
  const [catLabel, setCatLabel] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>('EXPENSE');

  // New member form
  const [memName, setMemName] = useState('');
  const [memEmail, setMemEmail] = useState('');
  const [memRole, setMemRole] = useState<UserRole>('MEMBER');
  const [memPass, setMemPass] = useState('');

  const [disableTarget, setDisableTarget] = useState<UserProfile | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    const cachedCfg = getCachedGas<AppConfigData>('config.get');
    const cachedUsers = getCachedGas<{ users: UserProfile[] }>('user.list');
    if (cachedCfg) setConfig(cachedCfg);
    if (cachedUsers?.users) setMembers(cachedUsers.users);

    Promise.all([
      callGas<AppConfigData>('config.get'),
      callGas<{ users: UserProfile[] }>('user.list'),
    ]).then(([cRes, uRes]) => {
      if (isGasSuccess(cRes) && cRes.data) setConfig(cRes.data);
      if (isGasSuccess(uRes) && uRes.data) setMembers(uRes.data.users);
    });
  }, [user?.role, refreshTick]);

  if (user?.role !== 'ADMIN') {
    return (
      <div className="card-surface rounded-2xl p-6 text-center text-sm text-muted">
        Halaman Pengaturan hanya dapat diakses oleh Admin Serumah.
      </div>
    );
  }

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catLabel.trim()) return;
    const key = catLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const res = await callGas('config.upsert_category', {
      category_key: key,
      label: catLabel.trim(),
      kind: catKind,
    });
    if (isGasSuccess(res)) {
      showToast('Kategori baru disimpan ke CONFIG.', 'success');
      setCatLabel('');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menambah kategori.', 'error');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (memPass.length < 12) {
      showToast('Passphrase anggota minimal 12 karakter.', 'error');
      return;
    }
    const res = await callGas('user.create', {
      display_name: memName.trim(),
      email: memEmail.trim(),
      role: memRole,
      passphrase: memPass,
    });
    if (isGasSuccess(res)) {
      showToast('Anggota serumah berhasil ditambahkan.', 'success');
      setMemName('');
      setMemEmail('');
      setMemPass('');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menambah anggota.', 'error');
    }
  };

  const handleConfirmDisable = async (pin: string) => {
    if (!disableTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas('user.disable', { user_id: disableTarget.user_id }, { pin });
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Akun anggota dinonaktifkan.', 'success');
      setDisableTarget(null);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-ink">Pengaturan Admin</h1>
        <p className="text-xs text-muted">Kelola kategori, anggota serumah (P4), serta preferensi tampilan &amp; privasi</p>
      </div>

      <div className="inline-flex rounded-xl border border-line bg-elevated p-1">
        {[
          { id: 'categories', label: 'Kategori & Anggaran' },
          { id: 'members', label: 'Anggota Serumah' },
          { id: 'appearance', label: 'Tampilan & Privasi' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition ${
              tab === item.id ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'categories' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleAddCategory} className="card-surface space-y-3 rounded-2xl p-5 lg:col-span-5">
            <h2 className="text-sm font-bold text-ink">Tambah Kategori Baru</h2>
            <div>
              <label htmlFor="cat-label" className="mb-1 block text-xs font-semibold text-muted">
                Nama Kategori
              </label>
              <input
                id="cat-label"
                type="text"
                value={catLabel}
                onChange={(e) => setCatLabel(e.target.value)}
                placeholder="Mis. Kesehatan & Obat"
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                required
              />
            </div>
            <div>
              <label htmlFor="cat-kind" className="mb-1 block text-xs font-semibold text-muted">
                Jenis
              </label>
              <select
                id="cat-kind"
                value={catKind}
                onChange={(e) => setCatKind(e.target.value as CategoryKind)}
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
              >
                <option value="EXPENSE">Pengeluaran</option>
                <option value="INCOME">Pemasukan</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
            >
              <Plus className="h-4 w-4" /> Simpan Kategori
            </button>
          </form>

          <div className="card-surface rounded-2xl p-5 lg:col-span-7">
            <h2 className="mb-3 text-sm font-bold text-ink">Daftar Kategori Aktif (CONFIG)</h2>
            <div className="divide-y divide-line">
              {(config?.categories || []).map((c) => (
                <div key={c.category_key} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-semibold text-ink">{c.label}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      c.kind === 'INCOME'
                        ? 'bg-income-soft text-income'
                        : 'bg-expense-soft text-expense'
                    }`}
                  >
                    {c.kind === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'members' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleAddMember} className="card-surface space-y-3 rounded-2xl p-5 lg:col-span-5">
            <h2 className="text-sm font-bold text-ink">Tambah Anggota Serumah</h2>
            <div>
              <label htmlFor="mem-name" className="mb-1 block text-xs font-semibold text-muted">
                Nama Tampilan
              </label>
              <input
                id="mem-name"
                type="text"
                value={memName}
                onChange={(e) => setMemName(e.target.value)}
                placeholder="Nama pasangan / anggota"
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                required
              />
            </div>
            <div>
              <label htmlFor="mem-email" className="mb-1 block text-xs font-semibold text-muted">
                Email Anggota
              </label>
              <input
                id="mem-email"
                type="email"
                value={memEmail}
                onChange={(e) => setMemEmail(e.target.value)}
                placeholder="anggota@email.com"
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                required
              />
            </div>
            <div>
              <label htmlFor="mem-pass" className="mb-1 block text-xs font-semibold text-muted">
                Passphrase Awal (min. 12 karakter)
              </label>
              <input
                id="mem-pass"
                type="password"
                minLength={12}
                value={memPass}
                onChange={(e) => setMemPass(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                required
              />
            </div>
            <div>
              <label htmlFor="mem-role" className="mb-1 block text-xs font-semibold text-muted">
                Peran
              </label>
              <select
                id="mem-role"
                value={memRole}
                onChange={(e) => setMemRole(e.target.value as UserRole)}
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
              >
                <option value="MEMBER">Anggota (MEMBER)</option>
                <option value="ADMIN">Admin (ADMIN)</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
            >
              <Plus className="h-4 w-4" /> Tambah Anggota
            </button>
          </form>

          <div className="card-surface rounded-2xl p-5 lg:col-span-7">
            <h2 className="mb-3 text-sm font-bold text-ink">Daftar Akun Serumah (USERS)</h2>
            <div className="divide-y divide-line">
              {members.map((m) => (
                <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <div className="text-sm font-bold text-ink">{m.display_name}</div>
                    <div className="text-xs text-muted">
                      {m.email} · {m.role} · {m.status}
                    </div>
                  </div>
                  {m.user_id !== user.user_id && m.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPinError(null);
                        setDisableTarget(m);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-expense hover:bg-expense-soft"
                    >
                      <UserX className="h-3.5 w-3.5" /> Nonaktifkan
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'appearance' && (
        <div className="card-surface space-y-4 rounded-2xl p-5">
          <h2 className="text-sm font-bold text-ink">Tampilan &amp; Privasi</h2>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <div className="text-sm font-semibold text-ink">Mode Tema Tunggal (`data-theme`)</div>
              <div className="text-xs text-muted">Satu sistem variabel CSS semantik terverifikasi kontras ≥ 4,5:1</div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink hover:bg-elevated"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>Aktif: {theme === 'dark' ? 'Soft Dark' : 'Terang'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <div className="text-sm font-semibold text-ink">Sembunyikan Nominal (`Rp ••••••`)</div>
              <div className="text-xs text-muted">Lindungi angka saldo saat membuka aplikasi di tempat umum</div>
            </div>
            <button
              type="button"
              onClick={toggleMaskAmounts}
              className="min-h-[40px] rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink hover:bg-elevated"
            >
              {maskAmounts ? 'Aktif (Tersembunyi)' : 'Nonaktif (Terlihat)'}
            </button>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-elevated p-3.5 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-income" />
            <div>
              <strong className="text-ink">Kebijakan Drive Privat (U-10):</strong> Pastikan folder ROOT struk di Google Drive hanya dibagikan secara eksplisit ke email Google masing-masing anggota serumah (bukan link-sharing publik).
            </div>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl bg-elevated p-3.5 text-xs text-muted">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <div>
              <strong className="text-ink">Versi Skema Aktif:</strong> <code>{config?.schema_version || '1.0.0'}</code> (siap migrasi bertahap Fase 2–3 via <code>gasly-migrate</code>).
            </div>
          </div>
        </div>
      )}

      <PinStepUpModal
        open={Boolean(disableTarget)}
        title="Nonaktifkan Akun Anggota"
        impactSummary={
          disableTarget
            ? `Akun ${disableTarget.display_name} (${disableTarget.email}) akan dinonaktifkan dan tidak dapat masuk kembali.`
            : ''
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => setDisableTarget(null)}
        onConfirm={handleConfirmDisable}
      />
    </div>
  );
}
