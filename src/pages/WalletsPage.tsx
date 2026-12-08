import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { cycleDeckIndex, getToneClasses, getWalletVisual } from '../lib/stitchHelpers';
import type { OwnershipType, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';

export default function WalletsPage() {
  const { user, scope, refreshTick, triggerRefresh, openQuickEntry, showToast } = useApp();
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deckIdx, setDeckIdx] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WalletRecord | null>(null);
  const [name, setName] = useState('');
  const [ownership, setOwnership] = useState<OwnershipType>('SHARED');
  const [initialBalance, setInitialBalance] = useState('');
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<WalletRecord | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const load = async () => {
    const cached = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    if (cached?.wallets) {
      setWallets(cached.wallets);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const res = await callGas<{ wallets: WalletRecord[] }>('wallet.list');
    setLoading(false);
    if (isGasSuccess(res) && res.data) setWallets(res.data.wallets);
  };

  useEffect(() => {
    void load();
  }, [refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setOwnership('SHARED');
    setInitialBalance('');
    setModalOpen(true);
  };

  const openEdit = (w: WalletRecord) => {
    setEditing(w);
    setName(w.name);
    setOwnership(w.ownership_type);
    setInitialBalance(String(w.initial_balance));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const res = editing
      ? await callGas('wallet.update_meta', {
          wallet_id: editing.wallet_id,
          name: name.trim(),
          ownership_type: ownership,
        })
      : await callGas('wallet.create', {
          name: name.trim(),
          ownership_type: ownership,
          initial_balance: Math.max(0, Math.round(Number(initialBalance.replace(/\D/g, '') || 0))),
        });
    setSaving(false);
    if (isGasSuccess(res)) {
      showToast(editing ? 'Info dompet diperbarui.' : 'Dompet baru berhasil ditambahkan.', 'success');
      setModalOpen(false);
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan dompet.', 'error');
    }
  };

  const handleConfirmArchive = async (pin: string) => {
    if (!archiveTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas('wallet.archive', { wallet_id: archiveTarget.wallet_id }, { pin });
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Dompet diarsipkan.', 'success');
      setArchiveTarget(null);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  const visible = wallets.filter((w) => scope === 'ALL' || w.ownership_type === scope);
  const shared = visible.filter((w) => w.ownership_type === 'SHARED');
  const personal = visible.filter((w) => w.ownership_type === 'PERSONAL');
  const totalBalance = visible.reduce((s, w) => s + w.current_balance, 0);
  const sharedTotal = shared.reduce((s, w) => s + w.current_balance, 0);
  const personalTotal = personal.reduce((s, w) => s + w.current_balance, 0);

  const safeIdx = visible.length > 0 ? deckIdx % visible.length : 0;
  const activeWallet = visible[safeIdx] ?? null;
  const activeWalletVisual = activeWallet
    ? getWalletVisual(activeWallet.name, activeWallet.ownership_type)
    : { icon: 'account_balance', tone: 'primary' as const };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || visible.length <= 1) return;
    const delta = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 36) {
      setDeckIdx((prev) => cycleDeckIndex(prev, delta < 0 ? 1 : -1, visible.length));
    }
  };

  const renderWalletCard = (w: WalletRecord) => {
    const visual = getWalletVisual(w.name, w.ownership_type);
    const isShared = w.ownership_type === 'SHARED';
    return (
      <article
        key={w.wallet_id}
        className="card-surface flex h-full flex-col justify-between gap-4 rounded-2xl p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${getToneClasses(
                visual.tone
              )}`}
            >
              <MatIcon name={visual.icon} size={18} />
            </span>
            <span className="truncate text-base font-semibold text-ink">{w.name}</span>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              isShared ? 'bg-accent-soft text-accent' : 'bg-elevated text-muted'
            }`}
          >
            {isShared ? 'Bersama' : 'Pribadi'}
          </span>
        </div>

        <span className="text-[22px] font-semibold leading-7 text-ink tabular-nums">
          <MoneyText amount={w.current_balance} />
        </span>

        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
          <button
            type="button"
            onClick={() => openEdit(w)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
          >
            <MatIcon name="edit" size={16} />
            <span>Edit Info</span>
          </button>
          {user?.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => {
                setPinError(null);
                setArchiveTarget(w);
              }}
              className="text-xs font-semibold text-muted hover:text-expense"
            >
              Arsipkan
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* Editorial Header */}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Saldo &amp; Rekening
          </span>
          <h1 className="text-[28px] font-bold leading-[34px] tracking-tight text-ink">
            Dompet kita
          </h1>
          <p className="text-xs text-muted sm:text-sm">
            Saldo diperbarui otomatis lewat transaksi &amp; transfer (anti-bentrok saat dipakai berdua bersamaan).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on hover:opacity-95"
        >
          <MatIcon name="add" size={18} />
          <span>Tambah Dompet</span>
        </button>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-56 animate-pulse rounded-2xl bg-dark-surface/80 lg:col-span-6" />
          <div className="card-surface h-56 animate-pulse rounded-2xl bg-elevated/60 lg:col-span-6" />
        </div>
      ) : (
        <>
          {/* Top Row: Dark-Surface Total Saldo Card + Interactive 3-Layer Stacked Dompet Deck */}
          <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
            {/* Dark-Surface Hero Total Saldo Card */}
            <div className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface p-5 text-dark-on-surface sm:p-6 lg:col-span-6">
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-surface-variant px-3 py-1 text-dark-on-surface">
                  <MatIcon name="account_balance_wallet" size={16} className="text-dark-primary" />
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    Total Saldo Aktif
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-income-container px-3 py-1 text-[11px] font-medium text-dark-income">
                  <MatIcon name="verified" size={14} />
                  <span>{visible.length} dompet aktif</span>
                </span>
              </div>

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[28px] font-bold leading-[36px] text-dark-on-surface tabular-nums sm:text-[40px] sm:leading-[48px]">
                    <MoneyText amount={totalBalance} />
                  </span>
                  <span className="text-xs text-dark-on-surface-variant">
                    Tersinkron otomatis untuk transaksi berdua
                  </span>
                </div>
                <PocketWalletIllustration width={96} height={78} className="hidden sm:block" />
              </div>

              <div className="relative z-10 grid grid-cols-2 gap-4 border-t border-dark-outline-variant pt-4">
                <div className="flex flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                    <MatIcon name="group" size={14} className="text-dark-income" />
                    <span>Dompet Bersama</span>
                  </span>
                  <span className="text-base font-semibold text-dark-income tabular-nums sm:text-lg">
                    <MoneyText amount={sharedTotal} />
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                    <MatIcon name="person" size={14} className="text-dark-primary" />
                    <span>Dompet Pribadi</span>
                  </span>
                  <span className="text-base font-semibold text-dark-on-surface tabular-nums sm:text-lg">
                    <MoneyText amount={personalTotal} />
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive 3-Layer Stacked Dompet Deck */}
            <div
              className="relative select-none pb-3 pr-2.5 sm:pr-3 lg:col-span-6"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2.5 translate-y-2.5 rounded-2xl border border-warning/25 bg-warning-soft opacity-85 sm:translate-x-3 sm:translate-y-3"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-1 translate-y-1 rounded-2xl border border-income/25 bg-income-soft opacity-95 sm:translate-x-1.5 sm:translate-y-1.5"
              />

              {activeWallet ? (
                <article className="relative z-10 flex h-full flex-col justify-between gap-4 rounded-2xl border border-accent/25 bg-accent-soft p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-accent">
                        <MatIcon name={activeWalletVisual.icon} size={20} />
                      </span>
                      <span className="rounded-full bg-surface px-3 py-1 text-[11px] font-semibold text-ink tabular-nums">
                        {activeWallet.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'} · Kartu{' '}
                        {safeIdx + 1}/{visible.length}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-accent">
                      {activeWallet.ownership_type === 'SHARED' ? 'Rekening Keluarga' : 'Rekening Pribadi'}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1">
                    <h2 className="text-lg font-semibold text-ink sm:text-[22px] sm:leading-7">
                      {activeWallet.name}
                    </h2>
                    <span className="text-[28px] font-bold leading-[36px] text-ink tabular-nums sm:text-[40px] sm:leading-[48px]">
                      <MoneyText amount={activeWallet.current_balance} />
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-accent/15 pt-3">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => openEdit(activeWallet)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                      >
                        <MatIcon name="edit" size={16} />
                        <span>Edit Info</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openQuickEntry({ txType: 'TRANSFER' })}
                        className="text-xs font-semibold text-muted hover:text-ink"
                      >
                        Transfer
                      </button>
                    </div>

                    {visible.length > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDeckIdx((p) => cycleDeckIndex(p, -1, visible.length))}
                          aria-label="Dompet sebelumnya"
                          className="tactile flex h-8 w-8 items-center justify-center rounded-full bg-surface/80 text-ink"
                        >
                          <MatIcon name="chevron_left" size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeckIdx((p) => cycleDeckIndex(p, 1, visible.length))}
                          aria-label="Dompet berikutnya"
                          className="tactile inline-flex h-8 items-center gap-1 rounded-full bg-surface/80 px-2.5 text-[11px] font-semibold text-ink"
                        >
                          <span>Geser</span>
                          <MatIcon name="chevron_right" size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ) : (
                <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 rounded-2xl border border-accent/25 bg-accent-soft p-6 text-center">
                  <p className="text-sm font-semibold text-ink">Belum ada dompet pada filter ini</p>
                  <button
                    type="button"
                    onClick={openCreate}
                    className="tactile mt-1 inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
                  >
                    <MatIcon name="add" size={16} />
                    <span>Tambah Dompet</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Dompet Bersama (3 cols) */}
          {shared.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-ink">Dompet Bersama</h2>
              <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
                {shared.map(renderWalletCard)}
              </div>
            </section>
          )}

          {/* Dompet Pribadi (2 cols) */}
          {personal.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-ink">Dompet Pribadi</h2>
              <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
                {personal.map(renderWalletCard)}
              </div>
            </section>
          )}
        </>
      )}

      {/* Create/Edit Wallet Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="animate-modal-pop card-surface w-full max-w-md rounded-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-ink">
              {editing ? 'Edit Info Dompet' : 'Tambah Dompet Baru'}
            </h2>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label htmlFor="wal-name" className="mb-1 block text-xs font-semibold text-muted">
                  Nama Dompet
                </label>
                <input
                  id="wal-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mis. Rekening Belanja Bersama"
                  className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                  required
                />
              </div>

              <div>
                <label htmlFor="wal-own" className="mb-1 block text-xs font-semibold text-muted">
                  Kepemilikan Pos
                </label>
                <select
                  id="wal-own"
                  value={ownership}
                  onChange={(e) => setOwnership(e.target.value as OwnershipType)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                >
                  <option value="SHARED">Bersama (Keluarga)</option>
                  <option value="PERSONAL">Pribadi</option>
                </select>
              </div>

              {!editing && (
                <div>
                  <label htmlFor="wal-init" className="mb-1 block text-xs font-semibold text-muted">
                    Saldo Awal (IDR)
                  </label>
                  <input
                    id="wal-init"
                    type="text"
                    inputMode="numeric"
                    value={initialBalance}
                    onChange={(e) => setInitialBalance(e.target.value)}
                    placeholder="0"
                    className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink tabular-nums"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-line px-4 text-xs font-semibold text-ink"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PinStepUpModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Dompet"
        impactSummary={
          archiveTarget
            ? `Dompet "${archiveTarget.name}" akan disembunyikan dari daftar aktif (riwayat transaksi lama tetap tersimpan).`
            : ''
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
