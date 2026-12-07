import { useEffect, useState } from 'react';
import { Archive, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatIdr, formatShortDate, newIdempotencyKey } from '../lib/format';
import type { AppConfigData, TransactionRecord, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { ReceiptLinkButton } from '../components/tx/ReceiptLinkButton';
import { PinStepUpModal } from '../components/security/PinStepUpModal';

export default function TransactionsPage() {
  const { user, monthKey, scope, refreshTick, openQuickEntry, triggerRefresh, showToast } = useApp();
  const [txs, setTxs] = useState<TransactionRecord[]>([]);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [config, setConfig] = useState<AppConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterWallet, setFilterWallet] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<TransactionRecord | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const load = async () => {
    const cachedTxs = getCachedGas<{ transactions: TransactionRecord[] }>('tx.list', {
      month_key: monthKey,
      include_archived: includeArchived,
    });
    const cachedWallets = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    const cachedConfig = getCachedGas<AppConfigData>('config.get');

    if (cachedWallets?.wallets) setWallets(cachedWallets.wallets);
    if (cachedConfig) setConfig(cachedConfig);
    if (cachedTxs?.transactions) {
      setTxs(cachedTxs.transactions);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);

    const [tRes, wRes, cRes] = await Promise.all([
      callGas<{ transactions: TransactionRecord[] }>('tx.list', {
        month_key: monthKey,
        include_archived: includeArchived,
      }),
      callGas<{ wallets: WalletRecord[] }>('wallet.list'),
      callGas<AppConfigData>('config.get'),
    ]);
    setLoading(false);
    if (isGasSuccess(tRes) && tRes.data) {
      setTxs(tRes.data.transactions);
    } else if (!cachedTxs) {
      setError(tRes.message || 'Gagal memuat daftar transaksi.');
    }
    if (isGasSuccess(wRes) && wRes.data) setWallets(wRes.data.wallets);
    if (isGasSuccess(cRes) && cRes.data) setConfig(cRes.data);
  };

  useEffect(() => {
    load();
  }, [monthKey, includeArchived, refreshTick]);

  const walletMap = new Map(wallets.map((w) => [w.wallet_id, w]));
  const categoryMap = new Map((config?.categories || []).map((c) => [c.category_key, c.label]));

  const filtered = txs.filter((tx) => {
    const w = walletMap.get(tx.wallet_id);
    if (scope !== 'ALL' && w && w.ownership_type !== scope) return false;
    if (filterWallet !== 'ALL' && tx.wallet_id !== filterWallet) return false;
    if (filterType !== 'ALL' && tx.tx_type !== filterType) return false;
    return true;
  });

  const handleConfirmArchive = async (pin: string) => {
    if (!archiveTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas(
      'tx.archive',
      { tx_id: archiveTarget.tx_id },
      { pin, idempotencyKey: newIdempotencyKey() }
    );
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Transaksi diarsipkan & saldo dikembalikan otomatis.', 'success');
      setArchiveTarget(null);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-ink">Transaksi</h1>
          <p className="text-xs text-muted">Riwayat arus kas serumah dengan struk privat Google Drive</p>
        </div>
        <button
          type="button"
          onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <Plus className="h-4 w-4" /> Catat Transaksi
        </button>
      </div>

      {/* Filters */}
      <div className="card-surface flex flex-wrap items-center gap-3 rounded-2xl p-3.5">
        <select
          aria-label="Filter dompet"
          value={filterWallet}
          onChange={(e) => setFilterWallet(e.target.value)}
          className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
        >
          <option value="ALL">Semua Dompet</option>
          {wallets.map((w) => (
            <option key={w.wallet_id} value={w.wallet_id}>
              {w.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter jenis transaksi"
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
        >
          <option value="ALL">Semua Jenis</option>
          <option value="EXPENSE">Pengeluaran</option>
          <option value="INCOME">Pemasukan</option>
          <option value="TRANSFER">Transfer</option>
          <option value="GOAL_CONTRIBUTION">Tabung Target</option>
          <option value="GOAL_WITHDRAWAL">Tarik Target</option>
        </select>

        <label className="ml-auto inline-flex items-center gap-2 text-xs font-semibold text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-4 w-4 rounded border-line accent-accent"
          />
          <span>Tampilkan arsip</span>
        </label>
      </div>

      {loading ? (
        <div className="card-surface h-52 animate-pulse rounded-2xl bg-elevated/60" />
      ) : error ? (
        <div className="card-surface rounded-2xl p-6 text-center">
          <p className="text-sm font-semibold text-expense">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-surface rounded-2xl py-12 text-center">
          <p className="text-sm font-bold text-ink">Tidak ada transaksi yang cocok</p>
          <p className="mt-1 text-xs text-muted">Coba ubah filter atau catat transaksi baru.</p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="card-surface hidden overflow-x-auto rounded-2xl md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Kategori &amp; Catatan</th>
                  <th className="px-4 py-3">Pos &amp; Dompet</th>
                  <th className="px-4 py-3">Struk</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  {user?.role === 'ADMIN' && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((tx) => {
                  const w = walletMap.get(tx.wallet_id);
                  const isOut = tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
                  return (
                    <tr key={tx.tx_id} className={tx.is_archived ? 'opacity-55' : ''}>
                      <td className="px-4 py-3 text-xs text-muted tabular-nums">
                        {formatShortDate(tx.occurred_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">
                          {categoryMap.get(tx.category_key) || tx.category_key}
                          {tx.is_archived && (
                            <span className="ml-2 rounded-full bg-elevated px-2 py-0.5 text-[10px] font-bold text-muted">
                              ARSIP
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted">
                          {tx.note || '—'} · {tx.created_by_name || tx.created_by}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {w ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                              {w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}
                            </span>
                            <span className="text-ink">{w.name}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ReceiptLinkButton receiptUrl={tx.receipt_url} compact />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <MoneyText
                          amount={isOut ? -tx.amount : tx.amount}
                          signed
                          className={`font-bold ${isOut ? 'text-expense' : 'text-income'}`}
                        />
                      </td>
                      {user?.role === 'ADMIN' && (
                        <td className="px-4 py-3 text-right">
                          {!tx.is_archived && (
                            <button
                              type="button"
                              onClick={() => {
                                setPinError(null);
                                setArchiveTarget(tx);
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-muted hover:bg-expense-soft hover:text-expense"
                            >
                              <Archive className="h-3.5 w-3.5" /> Arsipkan
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card View (md:hidden) */}
          <div className="space-y-3 md:hidden">
            {filtered.map((tx) => {
              const w = walletMap.get(tx.wallet_id);
              const isOut = tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
              return (
                <article
                  key={tx.tx_id}
                  className={`card-surface rounded-2xl p-4 ${tx.is_archived ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-ink">
                        {categoryMap.get(tx.category_key) || tx.category_key}
                      </div>
                      <div className="text-xs text-muted">{tx.note || 'Tanpa catatan'}</div>
                    </div>
                    <MoneyText
                      amount={isOut ? -tx.amount : tx.amount}
                      signed
                      className={`text-sm font-extrabold ${isOut ? 'text-expense' : 'text-income'}`}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs text-muted">
                    <span className="tabular-nums">
                      {formatShortDate(tx.occurred_at)} · {w?.name || '—'}
                    </span>
                    <div className="flex items-center gap-2">
                      {tx.receipt_url && <ReceiptLinkButton receiptUrl={tx.receipt_url} compact />}
                      {user?.role === 'ADMIN' && !tx.is_archived && (
                        <button
                          type="button"
                          onClick={() => {
                            setPinError(null);
                            setArchiveTarget(tx);
                          }}
                          className="min-h-[36px] rounded-lg border border-line px-2.5 text-xs font-semibold text-expense"
                        >
                          Arsipkan
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <PinStepUpModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Transaksi"
        impactSummary={
          archiveTarget
            ? `Anda akan mengarsipkan transaksi ${formatIdr(archiveTarget.amount)} (${
                archiveTarget.note || archiveTarget.category_key
              }). Saldo dompet terkait akan dikembalikan otomatis secara DELTA_LOCK_ONLY.`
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
