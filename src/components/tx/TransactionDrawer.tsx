import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Lock,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr, newIdempotencyKey } from '../../lib/format';
import { prepareReceiptFile, type UploadState } from '../../lib/receiptUpload';
import { getCategoryMeta } from '../../lib/stitchHelpers';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';
import type {
  AppConfigData,
  GoalRecord,
  ReceiptUploadResult,
  TransactionType,
  WalletRecord,
} from '../../types/contract';

const QUICK_CHIPS = [25000, 50000, 100000, 250000, 500000];

interface TxTypeTheme {
  value: TransactionType;
  label: string;
  heading: string;
  submitLabel: string;
  sign: string;
  heroBg: string;
  heroBorder: string;
  inkClass: string;
  chipHover: string;
  activeCatBg: string;
  submitBg: string;
}

const TX_TYPE_META: Record<TransactionType, TxTypeTheme> = {
  EXPENSE: {
    value: 'EXPENSE',
    label: 'Keluar',
    heading: 'Catat Pengeluaran',
    submitLabel: 'Simpan Pengeluaran',
    sign: '−',
    heroBg: 'bg-pastel-blush',
    heroBorder: 'border-pastel-blush-line',
    inkClass: 'text-pastel-blush-ink',
    chipHover: 'hover:border-pastel-blush-line hover:bg-pastel-blush hover:text-pastel-blush-ink',
    activeCatBg: 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink',
    submitBg: 'bg-accent text-accent-on',
  },
  INCOME: {
    value: 'INCOME',
    label: 'Masuk',
    heading: 'Catat Pemasukan',
    submitLabel: 'Simpan Pemasukan',
    sign: '+',
    heroBg: 'bg-pastel-sage',
    heroBorder: 'border-pastel-sage-line',
    inkClass: 'text-pastel-sage-ink',
    chipHover: 'hover:border-pastel-sage-line hover:bg-pastel-sage hover:text-pastel-sage-ink',
    activeCatBg: 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
    submitBg: 'bg-income text-white',
  },
  TRANSFER: {
    value: 'TRANSFER',
    label: 'Transfer',
    heading: 'Transfer Antar Dompet',
    submitLabel: 'Simpan Transfer',
    sign: '⇄',
    heroBg: 'bg-pastel-sky',
    heroBorder: 'border-pastel-sky-line',
    inkClass: 'text-pastel-sky-ink',
    chipHover: 'hover:border-pastel-sky-line hover:bg-pastel-sky hover:text-pastel-sky-ink',
    activeCatBg: 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink',
    submitBg: 'bg-accent text-accent-on',
  },
  GOAL_CONTRIBUTION: {
    value: 'GOAL_CONTRIBUTION',
    label: 'Tabung',
    heading: 'Tabung ke Target',
    submitLabel: 'Simpan Tabungan',
    sign: '↗',
    heroBg: 'bg-pastel-lavender',
    heroBorder: 'border-pastel-lavender-line',
    inkClass: 'text-pastel-lavender-ink',
    chipHover: 'hover:border-pastel-lavender-line hover:bg-pastel-lavender hover:text-pastel-lavender-ink',
    activeCatBg: 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink',
    submitBg: 'bg-accent text-accent-on',
  },
  GOAL_WITHDRAWAL: {
    value: 'GOAL_WITHDRAWAL',
    label: 'Tarik',
    heading: 'Tarik dari Target',
    submitLabel: 'Simpan Penarikan',
    sign: '↙',
    heroBg: 'bg-pastel-butter',
    heroBorder: 'border-pastel-butter-line',
    inkClass: 'text-pastel-butter-ink',
    chipHover: 'hover:border-pastel-butter-line hover:bg-pastel-butter hover:text-pastel-butter-ink',
    activeCatBg: 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
    submitBg: 'bg-accent text-accent-on',
  },
};

const TX_TYPE_LIST: TxTypeTheme[] = [
  TX_TYPE_META.EXPENSE,
  TX_TYPE_META.INCOME,
  TX_TYPE_META.TRANSFER,
  TX_TYPE_META.GOAL_CONTRIBUTION,
  TX_TYPE_META.GOAL_WITHDRAWAL,
];

export function TransactionDrawer() {
  const {
    drawerOpen,
    drawerPresetGoalId,
    drawerPresetType,
    closeQuickEntry,
    triggerRefresh,
    showToast,
    maskAmounts,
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
  const [receiptOpen, setReceiptOpen] = useState(false);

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
    setReceiptOpen(false);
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
      const kind = drawerPresetType === 'INCOME' ? 'INCOME' : 'EXPENSE';
      const firstCat = cachedC.categories.find((c) => c.kind === kind);
      if (firstCat) setCategoryKey(firstCat.category_key);
    }

    Promise.all([
      callGas<{ wallets: WalletRecord[] }>('wallet.list'),
      callGas<{ goals: GoalRecord[] }>('goal.list'),
      callGas<AppConfigData>('config.get'),
    ]).then(([wRes, gRes, cRes]) => {
      if (isGasSuccess(wRes) && wRes.data?.wallets) {
        setWallets(wRes.data.wallets);
        if (wRes.data.wallets[0]) setWalletId((prev) => prev || wRes.data!.wallets[0].wallet_id);
        if (wRes.data.wallets[1]) setToWalletId((prev) => prev || wRes.data!.wallets[1].wallet_id);
      }
      if (isGasSuccess(gRes) && gRes.data?.goals) {
        setGoals(gRes.data.goals);
        if (!drawerPresetGoalId && gRes.data.goals[0]) {
          setGoalId((prev) => prev || gRes.data!.goals[0].goal_id);
        }
      }
      if (isGasSuccess(cRes) && cRes.data) {
        setConfig(cRes.data);
        const kind = drawerPresetType === 'INCOME' ? 'INCOME' : 'EXPENSE';
        const firstCat = cRes.data.categories.find((c) => c.kind === kind);
        if (firstCat) setCategoryKey(firstCat.category_key);
      }
    });
  }, [drawerOpen, drawerPresetGoalId, drawerPresetType]);

  const filteredCategories = useMemo(
    () =>
      (config?.categories || []).filter((c) =>
        txType === 'INCOME' ? c.kind === 'INCOME' : c.kind === 'EXPENSE'
      ),
    [config, txType]
  );

  // Keep categoryKey aligned when switching between EXPENSE and INCOME
  useEffect(() => {
    if (txType !== 'EXPENSE' && txType !== 'INCOME') return;
    if (filteredCategories.length === 0) return;
    const valid = filteredCategories.some((c) => c.category_key === categoryKey);
    if (!valid) {
      setCategoryKey(filteredCategories[0].category_key);
    }
  }, [txType, filteredCategories, categoryKey]);

  // Keep destination wallet distinct from source wallet on TRANSFER
  useEffect(() => {
    if (txType !== 'TRANSFER') return;
    if (!toWalletId || toWalletId === walletId) {
      const alt = wallets.find((w) => w.wallet_id !== walletId);
      if (alt) setToWalletId(alt.wallet_id);
    }
  }, [txType, walletId, toWalletId, wallets]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) closeQuickEntry();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, saving, closeQuickEntry]);

  const theme = TX_TYPE_META[txType];
  const numericAmount = Math.max(0, Math.round(Number(amountInput.replace(/\D/g, '') || 0)));

  const activeWallet = useMemo(
    () => wallets.find((w) => w.wallet_id === walletId) || null,
    [wallets, walletId]
  );

  const projectedBalance = useMemo(() => {
    if (!activeWallet) return null;
    if (txType === 'INCOME' || txType === 'GOAL_WITHDRAWAL') {
      return activeWallet.current_balance + numericAmount;
    }
    return activeWallet.current_balance - numericAmount;
  }, [activeWallet, txType, numericAmount]);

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
    if (!saving) void submitTransaction();
  };

  return (
    <AnimatePresence>
      {drawerOpen && (
        <motion.div
          key="tx-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_PREMIUM }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[3px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-tx-title"
          onClick={() => {
            if (!saving) closeQuickEntry();
          }}
        >
          <motion.div
            key="tx-modal-panel"
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[28px] border border-line bg-surface shadow-2xl sm:max-w-[540px] sm:rounded-[28px]"
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Context-Reactive Pastel Hero Stage */}
            <div
              className={`border-b px-5 pb-4 pt-3.5 transition-colors duration-200 sm:px-6 sm:pt-5 ${theme.heroBg} ${theme.heroBorder}`}
            >
              <div className="mb-3.5 flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider ${theme.inkClass}`}
                  >
                    Catat Transaksi
                  </span>
                  <h2 id="drawer-tx-title" className="text-lg font-bold leading-snug text-ink">
                    {theme.heading}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeQuickEntry}
                  disabled={saving}
                  aria-label="Tutup panel catat transaksi"
                  className="tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line/70 bg-surface/85 text-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Sliding 5-Type Pill Bar */}
              <div
                role="tablist"
                aria-label="Jenis transaksi"
                className="grid grid-cols-5 gap-1 rounded-full border border-line/70 bg-surface/75 p-1"
              >
                {TX_TYPE_LIST.map((tab) => {
                  const active = txType === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTxType(tab.value)}
                      className={`relative min-h-[34px] rounded-full px-1 text-xs font-semibold transition-colors ${
                        active ? tab.inkClass : 'text-muted hover:text-ink'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="tx-modal-type-pill"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-surface shadow-sm"
                        />
                      )}
                      <span className="relative z-10 truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Oversized Editorial Amount Stage */}
              <div className="mt-4">
                <label htmlFor="tx-amount" className="sr-only">
                  Nominal transaksi dalam Rupiah
                </label>
                <div className="flex items-baseline gap-2 rounded-2xl border border-line/70 bg-surface/90 px-4 py-2.5 shadow-sm focus-within:border-accent/60">
                  <span className={`text-lg font-bold ${theme.inkClass}`}>{theme.sign}</span>
                  <span className="text-base font-semibold text-muted">Rp</span>
                  <input
                    id="tx-amount"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={numericAmount > 0 ? numericAmount.toLocaleString('id-ID') : ''}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full min-w-0 bg-transparent text-3xl font-bold tracking-tight text-ink outline-none placeholder:text-muted/40 tabular-nums"
                    required
                  />
                  {numericAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmountInput('')}
                      className="shrink-0 rounded-full bg-elevated px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Quick Amount Chips */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_CHIPS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => addQuickAmount(val)}
                      className={`tactile min-h-[32px] rounded-full border border-line/80 bg-surface/85 px-3 text-xs font-semibold text-ink tabular-nums transition-colors ${theme.chipHover}`}
                    >
                      +{val / 1000}rb
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
              {/* Live Wallet Balance Preview */}
              {activeWallet && projectedBalance !== null && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                    projectedBalance < 0
                      ? 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink'
                      : 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <MatIcon name="account_balance_wallet" size={16} />
                    <span className="truncate max-w-[160px]">{activeWallet.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold tabular-nums">
                    <span>
                      {maskAmounts ? 'Rp •••' : formatIdr(activeWallet.current_balance)}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-70" />
                    <span className="font-bold">
                      {maskAmounts ? 'Rp •••' : formatIdr(projectedBalance)}
                    </span>
                  </div>
                </div>
              )}

              {/* 2-Column Wallet & Date Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-wallet" className="mb-1.5 block text-xs font-semibold text-muted">
                    {txType === 'INCOME' || txType === 'GOAL_WITHDRAWAL'
                      ? 'Dompet Tujuan'
                      : 'Dompet Sumber'}
                  </label>
                  <select
                    id="tx-wallet"
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="min-h-[44px] w-full truncate rounded-xl border border-line bg-canvas pl-3 pr-8 text-sm font-medium text-ink"
                    required
                  >
                    {wallets.map((w) => (
                      <option key={w.wallet_id} value={w.wallet_id}>
                        {w.name} · {w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-date" className="mb-1.5 block text-xs font-semibold text-muted">
                    Tanggal
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={occurredDate}
                    onChange={(e) => setOccurredDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink tabular-nums"
                    required
                  />
                </div>
              </div>

              {/* Conditional Destination Wallet or Goal Selector */}
              {txType === 'TRANSFER' && (
                <div>
                  <label htmlFor="tx-to-wallet" className="mb-1.5 block text-xs font-semibold text-muted">
                    Dompet Tujuan Transfer
                  </label>
                  <select
                    id="tx-to-wallet"
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="min-h-[44px] w-full truncate rounded-xl border border-line bg-canvas pl-3 pr-8 text-sm font-medium text-ink"
                    required
                  >
                    {wallets
                      .filter((w) => w.wallet_id !== walletId)
                      .map((w) => (
                        <option key={w.wallet_id} value={w.wallet_id}>
                          {w.name} · {w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {(txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL') && (
                <div>
                  <label htmlFor="tx-goal" className="mb-1.5 block text-xs font-semibold text-muted">
                    Target Tabungan
                  </label>
                  <select
                    id="tx-goal"
                    value={goalId}
                    onChange={(e) => setGoalId(e.target.value)}
                    className="min-h-[44px] w-full truncate rounded-xl border border-line bg-canvas pl-3 pr-8 text-sm font-medium text-ink"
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

              {/* Visual Quick-Pick Category Grid */}
              {(txType === 'EXPENSE' || txType === 'INCOME') && filteredCategories.length > 0 && (
                <div>
                  <span className="mb-2 block text-xs font-semibold text-muted">
                    Pilih Kategori
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Kategori transaksi"
                    className="grid grid-cols-3 gap-2"
                  >
                    {filteredCategories.map((c) => {
                      const active = categoryKey === c.category_key;
                      const meta = getCategoryMeta(c.category_key, txType);
                      return (
                        <button
                          key={c.category_key}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setCategoryKey(c.category_key)}
                          className={`tactile flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                            active
                              ? theme.activeCatBg
                              : 'border-line bg-canvas text-ink hover:bg-elevated'
                          }`}
                        >
                          <MatIcon name={meta.icon} size={17} filled={active} />
                          <span className="truncate">{c.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Short Note */}
              <div>
                <label htmlFor="tx-note" className="mb-1.5 block text-xs font-semibold text-muted">
                  Catatan Singkat
                </label>
                <input
                  id="tx-note"
                  type="text"
                  maxLength={140}
                  placeholder="Mis. Belanja pasar mingguan atau kopi sore berdua"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60"
                />
              </div>

              {/* Collapsible Private Receipt Dropzone */}
              <div className="overflow-hidden rounded-2xl border border-line bg-canvas">
                <button
                  type="button"
                  onClick={() => setReceiptOpen((o) => !o)}
                  aria-expanded={receiptOpen}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-ink hover:bg-elevated/60"
                >
                  <span className="flex items-center gap-2">
                    <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>Lampirkan Struk Privat (Opsional)</span>
                    {uploadedReceipt && (
                      <span className="rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-semibold text-pastel-sage-ink">
                        Terlampir
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-muted transition-transform duration-200 ${
                      receiptOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {receiptOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: EASE_PREMIUM }}
                      className="overflow-hidden border-t border-line"
                    >
                      <div className="space-y-2 p-3.5">
                        <div className="flex items-center justify-between text-[11px] text-muted">
                          <label htmlFor="tx-receipt" className="font-medium text-ink">
                            Pilih foto atau PDF struk
                          </label>
                          <span>JPG/PNG/WebP/PDF · Maks. 5 MB</span>
                        </div>
                        <input
                          id="tx-receipt"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleFileChange}
                          disabled={uploadState === 'compressing' || uploadState === 'uploading'}
                          className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-pastel-peach file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-pastel-peach-ink hover:file:opacity-90"
                        />

                        {uploadState === 'compressing' && (
                          <p className="flex items-center gap-1.5 text-xs text-muted">
                            <UploadCloud className="h-3.5 w-3.5 animate-pulse" /> Mengompres gambar struk...
                          </p>
                        )}
                        {uploadState === 'uploading' && (
                          <p className="flex items-center gap-1.5 text-xs text-accent">
                            <UploadCloud className="h-3.5 w-3.5 animate-pulse" /> Mengunggah ke Google Drive privat...
                          </p>
                        )}
                        {uploadState === 'done' && uploadedReceipt && (
                          <p className="flex items-center gap-1.5 text-xs font-medium text-pastel-sage-ink">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Tersimpan privat: {uploadedReceipt.file_name}
                          </p>
                        )}
                        {uploadState === 'error' && uploadError && (
                          <p className="text-xs font-medium text-pastel-blush-ink">{uploadError}</p>
                        )}

                        <p className="text-[11px] text-muted">
                          Struk berklasifikasi CONFIDENTIAL — disimpan privat per-email keluarga tanpa thumbnail publik.
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Error Recovery Banner */}
              {recoveryError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-pastel-blush-line bg-pastel-blush p-3 text-xs text-pastel-blush-ink"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold">{recoveryError}</p>
                      <button
                        type="button"
                        onClick={submitTransaction}
                        disabled={saving}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
                      >
                        <RefreshCw className="h-3 w-3" /> Coba Lagi (Aman tanpa duplikat)
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </form>

            {/* Sticky Footer */}
            <div className="flex items-center gap-2.5 border-t border-line bg-surface px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={closeQuickEntry}
                disabled={saving}
                className="tactile min-h-[46px] rounded-xl border border-line bg-elevated px-4 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={submitTransaction}
                disabled={saving || uploadState === 'compressing' || uploadState === 'uploading'}
                className={`tactile flex-1 min-h-[46px] rounded-xl px-4 text-sm font-bold shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 ${theme.submitBg}`}
              >
                {saving ? 'Menyimpan...' : theme.submitLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
