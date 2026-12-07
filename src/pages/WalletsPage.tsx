import React, { useEffect, useState } from 'react';
import { Archive, Info, Pencil, Plus, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import type { OwnershipType, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { PinStepUpModal } from '../components/security/PinStepUpModal';

export default function WalletsPage() {
  const { user, scope, refreshTick, triggerRefresh, showToast } = useApp();
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [loading, setLoading] = useState(true);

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
    load();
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

  const renderGroup = (title: string, items: WalletRecord[]) => (
    <section className="space-y-3">
      <h2 className="text-sm font-bold text-muted">{title}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((w) => (
          <div key={w.wallet_id} className="card-surface flex flex-col justify-between rounded-2xl p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Wallet className="h-4 w-4" />
                </div>
                <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  {w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}
                </span>
              </div>
              <h3 className="mt-3 text-base font-bold text-ink">{w.name}</h3>
              <div className="mt-1 text-2xl font-extrabold text-ink">
                <MoneyText amount={w.current_balance} />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => openEdit(w)}
                className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-semibold text-ink hover:bg-elevated"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Info
              </button>
              {user?.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => {
                    setPinError(null);
                    setArchiveTarget(w);
                  }}
                  aria-label={`Arsipkan dompet ${w.name}`}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-line px-3 text-xs font-semibold text-muted hover:bg-expense-soft hover:text-expense"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-ink">Dompet</h1>
          <p className="text-xs text-muted">
            Total saldo aktif: <MoneyText amount={totalBalance} className="font-bold text-ink" />
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <Plus className="h-4 w-4" /> Tambah Dompet
        </button>
      </div>

      {loading ? (
        <div className="card-surface h-44 animate-pulse rounded-2xl bg-elevated/60" />
      ) : (
        <div className="space-y-6">
          {shared.length > 0 && renderGroup('Dompet Bersama', shared)}
          {personal.length > 0 && renderGroup('Dompet Pribadi', personal)}
          {visible.length === 0 && (
            <div className="card-surface rounded-2xl py-10 text-center text-sm text-muted">
              Belum ada dompet pada filter ini.
            </div>
          )}
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-elevated/70 p-4 text-xs text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <span>
          Saldo dompet diperbarui otomatis melalui transaksi &amp; transfer dengan mekanisme DELTA_LOCK_ONLY agar aman dari bentrok saat digunakan bersamaan.
        </span>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card-surface w-full max-w-md rounded-2xl p-6">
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
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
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
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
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
                    className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink tabular-nums sm:text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] rounded-xl border border-line px-4 text-xs font-semibold text-ink"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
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
