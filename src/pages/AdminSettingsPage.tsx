import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { getCategoryMeta, getToneClasses } from '../lib/stitchHelpers';
import type { AppConfigData, CategoryKind, UserProfile, UserRole } from '../types/contract';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import { AccountPasswordCard } from '../components/security/AccountPasswordCard';
import { MatIcon, SectionHeaderBadge } from '../components/ui/StitchGraphics';
import {
  EASE_PREMIUM,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { MarkerHighlight, MaskedSlideUpText } from '../components/ui/TextEffects';

type SettingsTab = 'categories' | 'members' | 'appearance';

export default function AdminSettingsPage() {
  const { user, theme, toggleTheme, maskAmounts, toggleMaskAmounts, refreshTick, triggerRefresh, showToast } =
    useApp();

  const [tab, setTab] = useState<SettingsTab>('categories');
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
      <div className="rounded-[20px] border border-pastel-lavender-line bg-pastel-lavender/25 p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-lavender text-pastel-lavender-ink">
          <MatIcon name="lock" size={24} />
        </span>
        <p className="mt-3 text-sm font-semibold text-ink">Akses Khusus Admin Keluarga</p>
        <p className="mt-1 text-xs text-muted">
          Halaman Pengaturan hanya dapat diakses oleh Admin Serumah.
        </p>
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
    <div className="space-y-6">
      {/* Editorial Header + Animated 3-Tab Switcher */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <SectionHeaderBadge icon="tune" tone="lavender" size={22} />
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-lavender-ink">
              Khusus Admin Keluarga
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px] sm:leading-[34px]">
              <MaskedSlideUpText>
                <MarkerHighlight tone="lavender">Pengaturan</MarkerHighlight>
              </MaskedSlideUpText>
            </h1>
            <p className="text-sm text-muted">
              Kelola kategori anggaran, anggota serumah, privasi, dan koneksi Google Sheets.
            </p>
          </div>
        </div>

        <SegmentedTabs<SettingsTab>
          ariaLabel="Tab Pengaturan"
          layoutId="admin-settings-subtab-pill"
          value={tab}
          onChange={setTab}
          className="w-full sm:w-auto"
          options={[
            { id: 'categories', label: 'Kategori & Anggaran' },
            { id: 'members', label: 'Anggota Serumah' },
            { id: 'appearance', label: 'Tampilan & Privasi' },
          ]}
        />
      </section>

      <AnimatePresence mode="wait" initial={false}>
        {/* TAB 1: KATEGORI & ANGGARAN */}
        {tab === 'categories' && (
          <motion.section
            key="settings-tab-categories"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            <form
              onSubmit={handleAddCategory}
              className="flex flex-col gap-4 rounded-[20px] border border-pastel-peach-line bg-pastel-peach/25 p-6 lg:col-span-5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-peach text-pastel-peach-ink">
                  <MatIcon name="category" size={18} />
                </span>
                <h2 className="text-base font-semibold text-ink">Tambah Kategori Baru</h2>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="cat-label" className="text-xs font-semibold text-muted">
                  Nama Kategori
                </label>
                <input
                  id="cat-label"
                  type="text"
                  value={catLabel}
                  onChange={(e) => setCatLabel(e.target.value)}
                  placeholder="Mis. Kesehatan & Obat"
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="cat-kind" className="text-xs font-semibold text-muted">
                  Jenis
                </label>
                <select
                  id="cat-kind"
                  value={catKind}
                  onChange={(e) => setCatKind(e.target.value as CategoryKind)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="EXPENSE">Pengeluaran</option>
                  <option value="INCOME">Pemasukan</option>
                </select>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition hover:opacity-95 active:scale-[0.98]"
              >
                <MatIcon name="add" size={18} />
                <span>Simpan Kategori</span>
              </button>
            </form>

            <div className="flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-6 lg:col-span-7">
              <h2 className="text-lg font-semibold text-ink">Daftar Pos Kategori Aktif (CONFIG)</h2>
              <div className="divide-y divide-line">
                {(config?.categories || []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">Memuat daftar kategori...</p>
                ) : (
                  (config?.categories || []).map((c) => {
                    const meta = getCategoryMeta(c.category_key, c.kind === 'INCOME' ? 'INCOME' : 'EXPENSE');
                    return (
                      <div key={c.category_key} className="flex items-center justify-between gap-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${getToneClasses(
                              meta.tone
                            )}`}
                          >
                            <MatIcon name={meta.icon} size={18} />
                          </span>
                          <span className="truncate text-sm font-semibold text-ink">{c.label}</span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            c.kind === 'INCOME'
                              ? 'bg-pastel-sage text-pastel-sage-ink'
                              : 'bg-pastel-blush text-pastel-blush-ink'
                          }`}
                        >
                          {c.kind === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.section>
        )}

        {/* TAB 2: ANGGOTA SERUMAH */}
        {tab === 'members' && (
          <motion.section
            key="settings-tab-members"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            <form
              onSubmit={handleAddMember}
              className="flex flex-col gap-4 rounded-[20px] border border-pastel-sky-line bg-pastel-sky/25 p-6 lg:col-span-5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-sky text-pastel-sky-ink">
                  <MatIcon name="person_add" size={18} />
                </span>
                <h2 className="text-base font-semibold text-ink">Tambah Anggota Serumah</h2>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="mem-name" className="text-xs font-semibold text-muted">
                  Nama Tampilan
                </label>
                <input
                  id="mem-name"
                  type="text"
                  value={memName}
                  onChange={(e) => setMemName(e.target.value)}
                  placeholder="Nama pasangan / anggota"
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="mem-email" className="text-xs font-semibold text-muted">
                  Email Anggota
                </label>
                <input
                  id="mem-email"
                  type="email"
                  value={memEmail}
                  onChange={(e) => setMemEmail(e.target.value)}
                  placeholder="anggota@email.com"
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="mem-pass" className="text-xs font-semibold text-muted">
                  Passphrase Awal (min. 12 karakter)
                </label>
                <input
                  id="mem-pass"
                  type="password"
                  minLength={12}
                  value={memPass}
                  onChange={(e) => setMemPass(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="mem-role" className="text-xs font-semibold text-muted">
                  Peran
                </label>
                <select
                  id="mem-role"
                  value={memRole}
                  onChange={(e) => setMemRole(e.target.value as UserRole)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="MEMBER">Anggota (MEMBER)</option>
                  <option value="ADMIN">Admin (ADMIN)</option>
                </select>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition hover:opacity-95 active:scale-[0.98]"
              >
                <MatIcon name="add" size={18} />
                <span>Tambah Anggota</span>
              </button>
            </form>

            <div className="flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-6 lg:col-span-7">
              <h2 className="text-lg font-semibold text-ink">Anggota Keluarga Aktif (P4)</h2>
              <StaggerContainer className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {members.map((m) => {
                  const isAdmin = m.role === 'ADMIN';
                  const initial = (m.display_name || 'A').charAt(0).toUpperCase();
                  return (
                    <StaggerItem
                      key={m.user_id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-canvas p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isAdmin
                                ? 'bg-pastel-lavender text-pastel-lavender-ink'
                                : 'bg-pastel-sky text-pastel-sky-ink'
                            }`}
                          >
                            {initial}
                          </span>
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate text-sm font-semibold text-ink">{m.display_name}</span>
                            <span className="truncate text-xs text-muted">{m.email}</span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isAdmin
                              ? 'bg-pastel-lavender text-pastel-lavender-ink'
                              : 'bg-pastel-sky text-pastel-sky-ink'
                          }`}
                        >
                          {isAdmin ? 'ADMIN' : 'ANGGOTA'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-muted">
                        <span>Status: {m.status === 'ACTIVE' ? 'Aktif' : m.status}</span>
                        {m.user_id !== user.user_id && m.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPinError(null);
                              setDisableTarget(m);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-pastel-blush-line bg-pastel-blush/50 px-2.5 text-xs font-semibold text-pastel-blush-ink transition hover:bg-pastel-blush active:scale-[0.97]"
                          >
                            <MatIcon name="person_off" size={15} />
                            <span>Nonaktifkan</span>
                          </button>
                        )}
                      </div>
                    </StaggerItem>
                  );
                })}
              </StaggerContainer>
            </div>
          </motion.section>
        )}

        {/* TAB 3: TAMPILAN & PRIVASI */}
        {tab === 'appearance' && (
          <motion.section
            key="settings-tab-appearance"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            className="flex flex-col gap-4"
          >
            {/* Tambah / Edit Kata Sandi Akun (Login Email Tanpa Google) */}
            <AccountPasswordCard />

            {/* Privasi & Folder Drive Privat */}
            <div className="flex flex-col gap-3 rounded-[20px] border border-pastel-sage-line bg-pastel-sage/30 p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-sage text-pastel-sage-ink">
                  <MatIcon name="folder_shared" size={18} />
                </span>
                <h2 className="text-lg font-semibold text-ink">Privasi &amp; Folder Drive Privat</h2>
              </div>
              <p className="text-sm leading-relaxed text-muted">
                Folder Google Drive untuk berkas struk hanya dibagikan per-email anggota keluarga (tanpa tautan publik /
                link-sharing).
              </p>
            </div>

            {/* Preferensi Tampilan & Masking */}
            <div className="flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-6">
              <h2 className="text-base font-semibold text-ink">Preferensi Tampilan &amp; Privasi Layar</h2>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <div className="text-sm font-semibold text-ink">Mode Tema Tunggal</div>
                  <div className="text-xs text-muted">
                    Satu sistem variabel warna pastel hangat terverifikasi kontras ≥ 4,5:1
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-line bg-elevated px-4 text-xs font-semibold text-ink transition hover:border-pastel-peach-line hover:bg-pastel-peach/40 hover:text-pastel-peach-ink active:scale-[0.98]"
                >
                  <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
                  <span>Aktif: {theme === 'dark' ? 'Soft Dark' : 'Terang'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-ink">Sembunyikan Nominal (Rp ••••••)</div>
                  <div className="text-xs text-muted">
                    Lindungi angka saldo saat membuka aplikasi di tempat umum
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleMaskAmounts}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-line bg-elevated px-4 text-xs font-semibold text-ink transition hover:border-pastel-sky-line hover:bg-pastel-sky/40 hover:text-pastel-sky-ink active:scale-[0.98]"
                >
                  <MatIcon name={maskAmounts ? 'visibility_off' : 'visibility'} size={18} />
                  <span>{maskAmounts ? 'Aktif (Tersembunyi)' : 'Nonaktif (Terlihat)'}</span>
                </button>
              </div>
            </div>

            {/* Versi Skema Aktif */}
            <div className="flex items-start gap-3 rounded-[20px] border border-pastel-lavender-line bg-pastel-lavender/30 p-6">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-lavender text-pastel-lavender-ink">
                <MatIcon name="lock" size={18} />
              </span>
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold text-ink">Versi Skema Google Sheets Aktif</h2>
                <p className="text-xs text-muted">
                  Versi <code className="font-semibold text-ink">{config?.schema_version || '1.0.0'}</code> — siap
                  migrasi bertahap tanpa mengubah data transaksi lama.
                </p>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <PinStepUpModal
        open={Boolean(disableTarget)}
        title="Konfirmasi PIN Admin (6 Digit)"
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

