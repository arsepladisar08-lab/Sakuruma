import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr, newIdempotencyKey } from '../../lib/format';
import { prepareReceiptFile, type UploadState } from '../../lib/receiptUpload';
import type {
  AppConfigData,
  GoalRecord,
  ReceiptUploadResult,
  TransactionType,
  WalletRecord,
} from '../../types/contract';

const QUICK_CHIPS = [25000, 50000, 100000, 250000];

const TX_TYPE_TABS: Array<{ value: TransactionType; label: string }> = [
  { value: 'EXPENSE', label: 'Pengeluaran' },
  { value: 'INCOME', label: 'Pemasukan' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'GOAL_CONTRIBUTION', label: 'Tabung' },
  { value: 'GOAL_WITHDRAWAL', label: 'Tarik' },
];

export function TransactionDrawer() {
  const {
    drawerOpen,
    drawerPresetGoalId,
    drawerPresetType,
    closeQuickEntry,
    triggerRefresh,
    showToast,
  } = useApp();

  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [amountInput, setAmountInput] = useState<string>('');
  const [walletId, setWalletId] = useState<string>('');
  const [toWalletId, setToWalletId] = useState<string>('');
  const [goalId, setGoalId] = useState<string>('');
  const [categoryKey, setCategoryKey] = useState<string>('');
  const [occurredDate, setOccurredDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState<string>('');

  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [config, setConfig] = useState<AppConfigData | null>(null);

  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedReceipt, setUploadedReceipt] = useState<ReceiptUploadResult | null>(null);

  const [saving, setSaving] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [attemptIdemKey, setAttemptIdemKey] = useState<string>(() => newIdempotencyKey());

  useEffect(() => {
    if (!drawerOpen) return;
    setTxType(drawerPresetType);
    setGoalId(drawerPresetGoalId || '');
    setAmountInput('');
    setNote('');
    setUploadState('idle');
    setUploadError(null);
    setUploadedReceipt(null);
    setRecoveryError(null);
    setAttemptIdemKey(newIdempotencyKey());
    setOccurredDate(new Date().toISOString().slice(0, 10));

    const cachedW = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    const cachedG = getCachedGas<{ goals: GoalRecord[] }>('goal.list');
    const cachedC = getCachedGas<AppConfigData>('config.get');
    if (cachedW?.wallets) {
      setWallets(cachedW.wallets);
      if (cachedW.wallets[0]) setWalletId(cachedW.wallets[0].wallet_id);
      if (cachedW.wallets[1]) setToWalletId(cachedW.wallets[1].wallet_id);
    }
    if (cachedG?.goals) {
      setGoals(cachedG.goals);
      if (!drawerPresetGoalId && cachedG.goals[0]) setGoalId(cachedG.goals[0].goal_id);
    }
    if (cachedC) {
      setConfig(cachedC);
      const firstCat = cachedC.categories.find((c) => c.kind === 'EXPENSE');
      if (firstCat) setCategoryKey(firstCat.category_key);
    }

    Promise.all([
      callGas<{ wallets: WalletRecord[] }>('wallet.list'),
      callGas<{ goals: GoalRecord[] }>('goal.list'),
      callGas<AppConfigData>('config.get'),
    ]).then(([wRes, gRes, cRes]) => {
      if (isGasSuccess(wRes) && wRes.data?.wallets) {
        setWallets(wRes.data.wallets);
        if (wRes.data.wallets[0]) setWalletId(wRes.data.wallets[0].wallet_id);
        if (wRes.data.wallets[1]) setToWalletId(wRes.data.wallets[1].wallet_id);
      }
      if (isGasSuccess(gRes) && gRes.data?.goals) {
        setGoals(gRes.data.goals);
        if (!drawerPresetGoalId && gRes.data.goals[0]) {
          setGoalId(gRes.data.goals[0].goal_id);
        }
      }
      if (isGasSuccess(cRes) && cRes.data) {
        setConfig(cRes.data);
        const firstCat = cRes.data.categories.find((c) => c.kind === 'EXPENSE');
        if (firstCat) setCategoryKey(firstCat.category_key);
      }
    });
  }, [drawerOpen, drawerPresetGoalId, drawerPresetType]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) closeQuickEntry();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, saving, closeQuickEntry]);

  if (!drawerOpen) return null;

  const numericAmount = Math.max(0, Math.round(Number(amountInput.replace(/\D/g, '') || 0)));

  const filteredCategories = (config?.categories || []).filter((c) =>
    txType === 'INCOME' ? c.kind === 'INCOME' : c.kind === 'EXPENSE'
  );

  const addQuickAmount = (delta: number) => {
    setAmountInput(String(numericAmount + delta));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadState('compressing');
    try {
      const prepared = await prepareReceiptFile(file);
      setUploadState('uploading');
      const res = await callGas<ReceiptUploadResult>('receipt.upload', {
        file_name: prepared.file_name,
        mime_type: prepared.mime_type,
        base64_data: prepared.base64_data,
        month_key: occurredDate.slice(0, 7),
      });
      if (isGasSuccess(res) && res.data) {
        setUploadedReceipt(res.data);
        setUploadState('done');
      } else {
        setUploadError(res.message || 'Gagal mengunggah struk privat.');
        setUploadState('error');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memproses berkas struk.');
      setUploadState('error');
    }
  };

  const submitTransaction = async () => {
    if (numericAmount <= 0) {
      setRecoveryError('Nominal transaksi harus lebih dari Rp 0.');
      return;
    }
    if (!walletId) {
      setRecoveryError('Pilih dompet sumber terlebih dahulu.');
      return;
    }

    setSaving(true);
    setRecoveryError(null);

    const res = await callGas(
      'tx.create',
      {
        tx_type: txType,
        wallet_id: walletId,
        to_wallet_id: txType === 'TRANSFER' ? toWalletId : null,
        goal_id:
          txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL' ? goalId : null,
        category_key:
          txType === 'TRANSFER'
            ? 'transfer_dompet'
            : txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL'
            ? 'tabungan_target'
            : categoryKey || filteredCategories[0]?.category_key || 'belanja_dapur',
        amount: numericAmount,
        occurred_at: `${occurredDate}T12:00:00+07:00`,
        note: note.trim(),
        receipt_file_id: uploadedReceipt?.receipt_file_id || null,
        receipt_url: uploadedReceipt?.receipt_url || null,
      },
      { idempotencyKey: attemptIdemKey }
    );

    setSaving(false);

    if (isGasSuccess(res)) {
      const msg =
        res.code === 'IDEMPOTENT_REPLAY'
          ? 'Transaksi sudah tersimpan sebelumnya (aman dari duplikat).'
          : `Transaksi ${formatIdr(numericAmount)} berhasil disimpan.`;
      showToast(msg, 'success');
      triggerRefresh();
      closeQuickEntry();
    } else {
      setRecoveryError(res.message || 'Gagal menyimpan transaksi. Tekan Coba Lagi.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saving) submitTransaction();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-tx-title"
    >
      <div className="animate-sheet-up sm:animate-drawer-in flex h-full w-full max-w-[440px] flex-col border-l border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 id="drawer-tx-title" className="text-base font-bold text-ink">
              Catat Transaksi Cepat
            </h2>
            <p className="text-xs text-muted">Pengaman saldo DELTA_LOCK_ONLY aktif</p>
          </div>
          <button
            type="button"
            onClick={closeQuickEntry}
            disabled={saving}
            aria-label="Tutup panel catat transaksi"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-line bg-elevated p-1">
            {TX_TYPE_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setTxType(tab.value)}
                className={`min-h-[38px] rounded-lg px-1.5 text-xs font-semibold transition ${
                  txType === tab.value
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="tx-amount" className="mb-1.5 block text-xs font-semibold text-muted">
              Nominal (IDR)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted">
                Rp
              </span>
              <input
                id="tx-amount"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={numericAmount > 0 ? numericAmount.toLocaleString('id-ID') : ''}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-xl border border-line bg-canvas py-3 pl-10 pr-4 text-xl font-bold text-ink tabular-nums sm:text-lg"
                required
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_CHIPS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => addQuickAmount(val)}
                  className="min-h-[34px] rounded-full border border-line bg-elevated px-3 text-xs font-semibold text-ink hover:bg-accent-soft hover:text-accent tabular-nums"
                >
                  +{val / 1000}rb
                </button>
              ))}
              {numericAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput('')}
                  className="min-h-[34px] rounded-full px-2.5 text-xs font-medium text-muted hover:text-ink"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-wallet" className="mb-1 block text-xs font-semibold text-muted">
                {txType === 'INCOME' || txType === 'GOAL_WITHDRAWAL' ? 'Dompet Tujuan' : 'Dompet Sumber'}
              </label>
              <select
                id="tx-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
                required
              >
                {wallets.map((w) => (
                  <option key={w.wallet_id} value={w.wallet_id}>
                    {w.name} ({w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'})
                  </option>
                ))}
              </select>
            </div>

            {txType === 'TRANSFER' && (
              <div>
                <label htmlFor="tx-to-wallet" className="mb-1 block text-xs font-semibold text-muted">
                  Dompet Tujuan
                </label>
                <select
                  id="tx-to-wallet"
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
                  required
                >
                  {wallets
                    .filter((w) => w.wallet_id !== walletId)
                    .map((w) => (
                      <option key={w.wallet_id} value={w.wallet_id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {(txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL') && (
              <div>
                <label htmlFor="tx-goal" className="mb-1 block text-xs font-semibold text-muted">
                  Target Tabungan
                </label>
                <select
                  id="tx-goal"
                  value={goalId}
                  onChange={(e) => setGoalId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
                  required
                >
                  {goals.map((g) => (
                    <option key={g.goal_id} value={g.goal_id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(txType === 'EXPENSE' || txType === 'INCOME') && (
              <div>
                <label htmlFor="tx-cat" className="mb-1 block text-xs font-semibold text-muted">
                  Kategori
                </label>
                <select
                  id="tx-cat"
                  value={categoryKey}
                  onChange={(e) => setCategoryKey(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
                  required
                >
                  {filteredCategories.map((c) => (
                    <option key={c.category_key} value={c.category_key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-date" className="mb-1 block text-xs font-semibold text-muted">
                Tanggal
              </label>
              <input
                id="tx-date"
                type="date"
                value={occurredDate}
                onChange={(e) => setOccurredDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink tabular-nums sm:text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="tx-note" className="mb-1 block text-xs font-semibold text-muted">
                Catatan Singkat
              </label>
              <input
                id="tx-note"
                type="text"
                maxLength={140}
                placeholder="Mis. Belanja pasar mingguan"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-line bg-elevated/60 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="tx-receipt" className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Lampiran Struk Privat (Opsional)</span>
              </label>
              <span className="text-[11px] text-muted">JPG/PNG/WebP/PDF · Maks. 5 MB</span>
            </div>

            <input
              id="tx-receipt"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileChange}
              disabled={uploadState === 'compressing' || uploadState === 'uploading'}
              className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-accent hover:file:opacity-90"
            />

            {uploadState === 'compressing' && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
                <UploadCloud className="h-3.5 w-3.5 animate-pulse" /> Mengompres gambar struk...
              </p>
            )}
            {uploadState === 'uploading' && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-accent">
                <UploadCloud className="h-3.5 w-3.5 animate-pulse" /> Mengunggah ke Google Drive privat...
              </p>
            )}
            {uploadState === 'done' && uploadedReceipt && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-income">
                <CheckCircle2 className="h-3.5 w-3.5" /> Tersimpan privat: {uploadedReceipt.file_name}
              </p>
            )}
            {uploadState === 'error' && uploadError && (
              <p className="mt-2 text-xs font-medium text-expense">{uploadError}</p>
            )}

            <p className="mt-2 text-[11px] text-muted">
              Struk berklasifikasi CONFIDENTIAL — disimpan privat per-email keluarga tanpa thumbnail atau tautan publik.
            </p>
          </div>

          {recoveryError && (
            <div role="alert" className="rounded-xl border border-expense/30 bg-expense-soft p-3 text-xs text-expense">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold">{recoveryError}</p>
                  <button
                    type="button"
                    onClick={submitTransaction}
                    disabled={saving}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-xs font-semibold text-ink border border-line"
                  >
                    <RefreshCw className="h-3 w-3" /> Coba Lagi (Aman tanpa duplikat)
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>

        <div className="border-t border-line bg-surface px-5 py-4">
          <button
            type="button"
            onClick={submitTransaction}
            disabled={saving || uploadState === 'compressing' || uploadState === 'uploading'}
            className="w-full min-h-[46px] rounded-xl bg-accent px-4 text-sm font-bold text-accent-on transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Menyimpan dengan pengaman saldo...' : 'Simpan Transaksi'}
          </button>
        </div>
      </div>
    </div>
  );
}
