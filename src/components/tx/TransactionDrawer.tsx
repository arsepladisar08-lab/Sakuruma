import { ModalPortal } from '../ui/ModalPortal';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr, getTodayDateKey, newIdempotencyKey } from '../../lib/format';
import { prepareReceiptFile, type UploadState } from '../../lib/receiptUpload';
import { scanReceiptImageWithGemini } from '../../lib/geminiReceiptScanner';
import { getCategoryMeta } from '../../lib/stitchHelpers';
import { getVisibleQuickCategories, groupAndFilterWallets } from '../../lib/pickerHelpers';
import { MatIcon } from '../ui/StitchGraphics';
import { WalletBrandBadge } from '../ui/WalletBrandVisuals';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';
import { PostIncomeBerkahSheet } from './PostIncomeBerkahSheet';
import { OneThumbNumpad } from './OneThumbNumpad';
import { ReceiptItemSplitPanel } from './ReceiptItemSplitPanel';
import { evaluateSafeAmountExpression, hasArithmeticOperator } from '../../lib/safeAmountCalc';
import type { ScannedReceiptLineItem } from '../../lib/receiptEnhancer';
import {
  RECEIPT_LABEL_OPTIONS,
  ensureReceiptTagInNote,
  extractReceiptTags,
  toggleReceiptTagInNote,
} from '../../lib/receiptLabels';
import {
  isAiReceiptScanEnabled,
  subscribePrivacyFeatureToggles,
} from '../../lib/featureToggles';
import type {
  AppConfigData,
  GoalRecord,
  OwnershipType,
  ReceiptUploadResult,
  TransactionType,
  WalletRecord,
} from '../../types/contract';

const QUICK_CHIPS = [25000, 50000, 100000, 250000];

const PRIMARY_TYPES: Array<{
  value: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  label: string;
  activeText: string;
}> = [
  { value: 'EXPENSE', label: 'Pengeluaran', activeText: 'text-expense' },
  { value: 'INCOME', label: 'Pemasukan', activeText: 'text-income' },
  { value: 'TRANSFER', label: 'Transfer', activeText: 'text-accent' },
];

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatDateChipLabel(isoDate: string, includeYear: boolean): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const [y, m, d] = parts;
  const monthLabel = SHORT_MONTHS_ID[(m - 1) % 12] || '';
  const todayIso = getTodayDateKey();
  const datePart = includeYear ? `${d} ${monthLabel} ${y}` : `${d} ${monthLabel}`;
  return isoDate === todayIso ? `Hari ini · ${datePart}` : datePart;
}

function getRelativeDateKey(offsetDays: number): string {
  const base = new Date();
  base.setDate(base.getDate() + offsetDays);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
}

export function TransactionDrawer() {
  const {
    drawerOpen,
    drawerPresetGoalId,
    drawerPresetType,
    closeQuickEntry,
    triggerRefresh,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const aiScanInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const [scanningAi, setScanningAi] = useState(false);

  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipType>('SHARED');
  const [amountInput, setAmountInput] = useState<string>('');
  const [walletId, setWalletId] = useState<string>('');
  const [toWalletId, setToWalletId] = useState<string>('');
  const [goalId, setGoalId] = useState<string>('');
  const [categoryKey, setCategoryKey] = useState<string>('');
  const [occurredDate, setOccurredDate] = useState<string>(() => getTodayDateKey());
  const [note, setNote] = useState<string>('');

  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [config, setConfig] = useState<AppConfigData | null>(null);

  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedReceipt, setUploadedReceipt] = useState<ReceiptUploadResult | null>(null);

  const [saving, setSaving] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const idemKeyRef = useRef<string>(newIdempotencyKey());
  const lastAttemptFingerprint = useRef<string | null>(null);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [openWalletPicker, setOpenWalletPicker] = useState<'from' | 'to' | null>(null);
  const [openDatePicker, setOpenDatePicker] = useState(false);
  const [walletSearch, setWalletSearch] = useState('');
  const [berkahOffer, setBerkahOffer] = useState<{
    incomeAmountIdr: number;
    walletId: string;
    monthKey: string;
  } | null>(null);
  const [numpadOpen, setNumpadOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [scannedItems, setScannedItems] = useState<ScannedReceiptLineItem[]>([]);
  const [aiScanEnabled, setAiScanEnabled] = useState<boolean>(() => isAiReceiptScanEnabled());

  useEffect(() => {
    return subscribePrivacyFeatureToggles((toggles) => {
      setAiScanEnabled(toggles.aiReceiptScanEnabled);
    });
  }, []);

  const isGoalMode = txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL';

  useEffect(() => {
    if (!drawerOpen) return;
    setTxType(drawerPresetType);
    setGoalId(drawerPresetGoalId || '');
    setAmountInput('');
    setNote('');
    setUploadState('idle');
    setUploadError(null);
    setUploadedReceipt(null);
    setScannedItems([]);
    setRecoveryError(null);
    idemKeyRef.current = newIdempotencyKey();
    lastAttemptFingerprint.current = null;
    setOccurredDate(getTodayDateKey());
    setCategoriesExpanded(false);
    setOpenWalletPicker(null);
    setOpenDatePicker(false);
    setWalletSearch('');

    const applyWallets = (rawList: WalletRecord[]) => {
      const list = rawList.filter((w) => w.status === 'ACTIVE' && !w.is_read_only);
      setWallets(list);
      const preferred = list.find((w) => w.ownership_type === 'SHARED') || list[0];
      if (preferred) {
        setWalletId(preferred.wallet_id);
        setOwnershipFilter(preferred.ownership_type);
      }
      const secondary = list.find((w) => w.wallet_id !== preferred?.wallet_id);
      if (secondary) setToWalletId(secondary.wallet_id);
    };

    const cachedW = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    const cachedG = getCachedGas<{ goals: GoalRecord[] }>('goal.list');
    const cachedC = getCachedGas<AppConfigData>('config.get');
    if (cachedW?.wallets) applyWallets(cachedW.wallets);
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
        const list = wRes.data.wallets.filter((w) => w.status === 'ACTIVE' && !w.is_read_only);
        setWallets(list);
        setWalletId((prev) => {
          if (prev && list.some((w) => w.wallet_id === prev)) return prev;
          const pref = list.find((w) => w.ownership_type === 'SHARED') || list[0];
          if (pref) setOwnershipFilter(pref.ownership_type);
          return pref?.wallet_id || '';
        });
        setToWalletId((prev) => {
          if (prev && list.some((w) => w.wallet_id === prev)) return prev;
          return list[1]?.wallet_id || '';
        });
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
        if (firstCat) setCategoryKey((prev) => prev || firstCat.category_key);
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

  useEffect(() => {
    setCategoriesExpanded(false);
    setOpenWalletPicker(null);
    setOpenDatePicker(false);
    setWalletSearch('');
    if (txType !== 'EXPENSE' && txType !== 'INCOME') return;
    if (filteredCategories.length === 0) return;
    const valid = filteredCategories.some((c) => c.category_key === categoryKey);
    if (!valid) {
      setCategoryKey(filteredCategories[0].category_key);
    }
  }, [txType, filteredCategories, categoryKey]);

  const {
    visible: visibleQuickCategories,
    hiddenCount: hiddenCategoryCount,
    hasMore: hasMoreCategories,
  } = useMemo(
    () => getVisibleQuickCategories(filteredCategories, categoryKey, categoriesExpanded, 4),
    [filteredCategories, categoryKey, categoriesExpanded]
  );

  const selectedWallet = useMemo(
    () => wallets.find((w) => w.wallet_id === walletId) || wallets[0] || null,
    [wallets, walletId]
  );

  const destinationWallets = useMemo(
    () => wallets.filter((w) => w.wallet_id !== walletId),
    [wallets, walletId]
  );

  const selectedToWallet = useMemo(
    () => destinationWallets.find((w) => w.wallet_id === toWalletId) || destinationWallets[0] || null,
    [destinationWallets, toWalletId]
  );

  const groupedFromWallets = useMemo(
    () => groupAndFilterWallets(wallets, openWalletPicker === 'from' ? walletSearch : ''),
    [wallets, openWalletPicker, walletSearch]
  );

  const groupedToWallets = useMemo(
    () => groupAndFilterWallets(destinationWallets, openWalletPicker === 'to' ? walletSearch : ''),
    [destinationWallets, openWalletPicker, walletSearch]
  );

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

  const amountEval = useMemo(() => evaluateSafeAmountExpression(amountInput), [amountInput]);
  const numericAmount = amountEval.ok ? amountEval.value : 0;
  const amountHasFormula = hasArithmeticOperator(amountInput);

  const handleSelectScope = (nextScope: OwnershipType) => {
    setOwnershipFilter(nextScope);
    const match = wallets.find((w) => w.ownership_type === nextScope);
    if (match) setWalletId(match.wallet_id);
  };

  const handleWalletChange = (nextId: string) => {
    setWalletId(nextId);
    const chosen = wallets.find((w) => w.wallet_id === nextId);
    if (chosen) setOwnershipFilter(chosen.ownership_type);
    setOpenWalletPicker(null);
    setOpenDatePicker(false);
    setWalletSearch('');
  };

  const handleToWalletChange = (nextId: string) => {
    setToWalletId(nextId);
    setOpenWalletPicker(null);
    setOpenDatePicker(false);
    setWalletSearch('');
  };

  const toggleWalletPicker = (target: 'from' | 'to') => {
    setWalletSearch('');
    setOpenDatePicker(false);
    setOpenWalletPicker((prev) => (prev === target ? null : target));
  };

  const toggleDatePicker = () => {
    setOpenWalletPicker(null);
    setOpenDatePicker((prev) => !prev);
  };

  const openNativeDateDialog = () => {
    const el = dateInputRef.current;
    if (!el) return;
    try {
      if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
        (el as HTMLInputElement & { showPicker: () => void }).showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
    }
  };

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
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAiReceiptScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningAi(true);
    setRecoveryError(null);
    try {
      const scan = await scanReceiptImageWithGemini(file, {
        categories: (config?.categories || []).filter((c) => c.is_active).map((c) => ({
          key: c.category_key,
          label: c.label,
          kind: c.kind,
        })),
        wallets: wallets.filter((w) => w.status === 'ACTIVE').map((w) => ({
          id: w.wallet_id,
          name: w.name,
        })),
      });
      if (!scan.ok) {
        setRecoveryError(scan.message);
        return;
      }
      const r = scan.result;
      if (r.amount > 0) setAmountInput(String(r.amount));
      if (r.tx_type === 'EXPENSE' || r.tx_type === 'INCOME' || r.tx_type === 'TRANSFER') {
        setTxType(r.tx_type);
      }
      if (r.merchant_or_note) {
        const tagged = r.receipt_tag
          ? ensureReceiptTagInNote(r.merchant_or_note, r.receipt_tag)
          : r.merchant_or_note;
        setNote(tagged);
      } else if (r.receipt_tag) {
        setNote((prev) => ensureReceiptTagInNote(prev, r.receipt_tag!));
      }
      if (r.suggested_category_key && (config?.categories || []).some((c) => c.category_key === r.suggested_category_key)) {
        setCategoryKey(r.suggested_category_key);
      }
      if (r.occurred_at && /^\d{4}-\d{2}-\d{2}/.test(r.occurred_at)) {
        setOccurredDate(r.occurred_at.slice(0, 10));
      }
      if (r.suggested_wallet_name) {
        const matched = wallets.find(
          (w) => w.status === 'ACTIVE' && w.name.toLowerCase().includes(r.suggested_wallet_name.toLowerCase())
        );
        if (matched) setWalletId(matched.wallet_id);
      }
      if (r.items && r.items.length >= 2) {
        setScannedItems(r.items);
        showToast(
          `Struk terbaca (${r.items.length} item). Kamu bisa pecah per kategori atau simpan sekaligus.`,
          'success'
        );
      } else {
        setScannedItems([]);
        if (r.enhanced_for_ocr) {
          showToast('Foto redup dicerahkan otomatis dan struk berhasil dibaca.', 'success');
        }
      }
    } finally {
      setScanningAi(false);
      if (aiScanInputRef.current) aiScanInputRef.current.value = '';
    }
  };

  const handleSaveSplitScannedItems = async () => {
    const validItems = scannedItems.filter((it) => it.amount > 0 && it.name.trim().length > 0);
    if (validItems.length === 0) {
      setRecoveryError('Minimal 1 item struk harus memiliki nama dan nominal > Rp 0.');
      return;
    }
    if (!walletId) {
      setRecoveryError('Pilih dompet terlebih dahulu.');
      return;
    }
    setSaving(true);
    setRecoveryError(null);
    const activeTags = extractReceiptTags(note);
    let savedCount = 0;
    let queuedCount = 0;
    let firstError: string | null = null;

    for (const item of validItems) {
      let itemNote = item.name.trim();
      for (const tag of activeTags) {
        itemNote = ensureReceiptTagInNote(itemNote, tag);
      }
      const res = await callGas(
        'tx.create',
        {
          tx_type: 'EXPENSE',
          wallet_id: walletId,
          to_wallet_id: null,
          goal_id: null,
          category_key: item.suggested_category_key || categoryKey || 'spending_lainnya',
          amount: Math.round(item.amount),
          occurred_at: `${occurredDate}T12:00:00+07:00`,
          month_key: occurredDate.slice(0, 7),
          note: itemNote.slice(0, 140),
          receipt_file_id: uploadedReceipt?.receipt_file_id || null,
          receipt_url: uploadedReceipt?.receipt_url || null,
        },
        { idempotencyKey: newIdempotencyKey() }
      );
      if (isGasSuccess(res)) {
        if (res.code === 'QUEUED_OFFLINE') queuedCount += 1;
        else savedCount += 1;
      } else if (!firstError) {
        firstError = res.message || 'Sebagian item gagal disimpan.';
      }
    }

    setSaving(false);
    if (savedCount > 0 || queuedCount > 0) {
      triggerRefresh();
      const summaryMsg =
        queuedCount > 0
          ? `${savedCount + queuedCount} item struk disimpan (${queuedCount} masuk antrean offline).`
          : `${savedCount} item struk berhasil dipecah ke masing-masing kategori.`;
      showToast(summaryMsg, 'success');
      closeQuickEntry();
    } else {
      setRecoveryError(firstError || 'Gagal menyimpan pecahan item struk.');
    }
  };

  const submitTransaction = async () => {
    if (numericAmount <= 0) {
      setRecoveryError('Nominal transaksi harus lebih dari Rp 0.');
      return;
    }
    if (!walletId) {
      setRecoveryError('Pilih dompet terlebih dahulu.');
      return;
    }
    if (txType === 'TRANSFER' && (!toWalletId || toWalletId === walletId)) {
      setRecoveryError('Pilih dompet tujuan yang berbeda dari dompet asal (minimal punya 2 dompet aktif).');
      return;
    }
    if (isGoalMode && !goalId) {
      setRecoveryError('Pilih atau buat Target Tabungan terlebih dahulu.');
      return;
    }

    setSaving(true);
    setRecoveryError(null);

    const txPayload = {
        tx_type: txType,
        wallet_id: walletId,
        to_wallet_id: txType === 'TRANSFER' ? toWalletId : null,
        goal_id: isGoalMode ? goalId : null,
        category_key:
          txType === 'TRANSFER'
            ? 'transfer_dompet'
            : isGoalMode
            ? 'tabungan_target'
            : categoryKey || filteredCategories[0]?.category_key || 'belanja_dapur',
        amount: numericAmount,
        occurred_at: `${occurredDate}T12:00:00+07:00`,
        month_key: occurredDate.slice(0, 7),
        note: note.trim(),
        receipt_file_id: uploadedReceipt?.receipt_file_id || null,
        receipt_url: uploadedReceipt?.receipt_url || null,
    };

    // Kunci idempotensi hanya dipakai ulang bila isi transaksi PERSIS sama (retry setelah timeout).
    // Jika user mengubah nominal/dompet/dll setelah gagal, kunci baru dibuat agar server tidak
    // memutar-ulang (IDEMPOTENT_REPLAY) transaksi lama dengan nilai yang berbeda.
    const fingerprint = JSON.stringify(txPayload);
    if (lastAttemptFingerprint.current !== fingerprint) {
      lastAttemptFingerprint.current = fingerprint;
      idemKeyRef.current = newIdempotencyKey();
    }

    const res = await callGas('tx.create', txPayload, { idempotencyKey: idemKeyRef.current });

    setSaving(false);

    if (isGasSuccess(res)) {
      if (res.code === 'QUEUED_OFFLINE') {
        showToast(
          res.message ||
            'Sedang offline — transaksi disimpan di antrean dan otomatis terkirim saat sinyal kembali.',
          'info'
        );
        closeQuickEntry();
        return;
      }
      const msg =
        res.code === 'IDEMPOTENT_REPLAY'
          ? 'Transaksi sudah tersimpan sebelumnya (aman dari duplikat).'
          : `Transaksi ${formatIdr(numericAmount)} berhasil disimpan.`;
      showToast(msg, 'success');
      triggerRefresh();
      const savedIncomeOffer =
        txType === 'INCOME' && res.code !== 'IDEMPOTENT_REPLAY'
          ? {
              incomeAmountIdr: numericAmount,
              walletId,
              monthKey: occurredDate.slice(0, 7),
            }
          : null;
      closeQuickEntry();
      if (savedIncomeOffer) {
        setBerkahOffer(savedIncomeOffer);
      }
    } else {
      setRecoveryError(res.message || 'Gagal menyimpan transaksi. Tekan Coba Lagi.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saving) void submitTransaction();
  };

  const modalTitle =
    txType === 'GOAL_CONTRIBUTION'
      ? 'Tabung ke Target'
      : txType === 'GOAL_WITHDRAWAL'
      ? 'Tarik dari Target'
      : 'Catat Transaksi';

  return (
    <>
    <AnimatePresence>
      {drawerOpen && (
        <ModalPortal>
        <motion.div
          key="tx-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_PREMIUM }}
          data-modal-overlay="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-dark-background/55 p-4 backdrop-blur-sm sm:p-6"
          onClick={() => {
            if (!saving) closeQuickEntry();
          }}
        >
          <motion.section
            key="tx-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-tx-title"
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className="relative my-auto flex max-h-[90dvh] w-full max-w-lg flex-col gap-3.5 overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:gap-4 sm:p-6"
          >
            {/* Mobile Drag Handle */}
            <div
              aria-hidden="true"
              className="mx-auto h-1 w-10 shrink-0 rounded-full bg-line sm:hidden"
            />

            {/* Header */}
            <header className="flex items-center justify-between gap-2 sm:gap-3">
              <div className="flex flex-col sm:gap-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  Catat Secepat Mungkin
                </span>
                <h1
                  id="drawer-tx-title"
                  className="text-[18px] font-semibold leading-6 text-ink sm:text-[22px] sm:leading-7"
                >
                  {modalTitle}
                </h1>
              </div>
              <button
                type="button"
                onClick={closeQuickEntry}
                disabled={saving}
                aria-label="Tutup modal"
                className="tactile flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-elevated text-ink transition-colors hover:opacity-90 disabled:opacity-50"
              >
                <MatIcon name="close" size={20} />
              </button>
            </header>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 sm:gap-4">
              {/* Type Switcher: Pengeluaran / Pemasukan / Transfer (or Goal Preset Toggle) */}
              {isGoalMode ? (
                <div
                  role="tablist"
                  aria-label="Jenis transaksi target"
                  className="grid grid-cols-2 gap-1 rounded-full border border-line bg-elevated p-1"
                >
                  {(
                    [
                      { value: 'GOAL_CONTRIBUTION', label: 'Tabung Target', cls: 'text-income' },
                      { value: 'GOAL_WITHDRAWAL', label: 'Tarik Target', cls: 'text-warning' },
                    ] as const
                  ).map((item) => {
                    const active = txType === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTxType(item.value)}
                        className={`relative min-h-[44px] rounded-full text-xs font-semibold transition-colors ${
                          active ? item.cls : 'text-muted hover:text-ink'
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
                        <span className="relative z-10">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  role="tablist"
                  aria-label="Jenis transaksi"
                  className="grid grid-cols-3 gap-1 rounded-full border border-line bg-elevated p-1"
                >
                  {PRIMARY_TYPES.map((item) => {
                    const active = txType === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTxType(item.value)}
                        className={`relative min-h-[44px] rounded-full text-xs font-semibold transition-colors ${
                          active ? item.activeText : 'text-muted hover:text-ink'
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
                        <span className="relative z-10">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Nominal Box + Scope Toggle + Quick-Amount Chips */}
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tx-amount"
                    className="text-[11px] font-semibold uppercase tracking-wider text-muted"
                  >
                    Nominal
                  </label>
                  <div
                    role="group"
                    aria-label="Lingkup dompet"
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5"
                  >
                    {(
                      [
                        { id: 'SHARED', label: 'Bersama' },
                        { id: 'PERSONAL', label: 'Pribadi' },
                      ] as const
                    ).map((opt) => {
                      const active = ownershipFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectScope(opt.id)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors sm:px-3 ${
                            active
                              ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Oversized Editable Rupiah Amount + Inline Calculator + Numpad Toggle */}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                    <span className="text-[28px] font-bold leading-9 tracking-[-0.25px] text-ink tabular-nums sm:text-[40px] sm:leading-[48px] sm:tracking-[-0.5px]">
                      Rp
                    </span>
                    <input
                      id="tx-amount"
                      type="text"
                      inputMode={numpadOpen ? 'none' : 'decimal'}
                      placeholder="0 atau 18500+12000"
                      value={
                        amountHasFormula
                          ? amountInput
                          : numericAmount > 0
                          ? numericAmount.toLocaleString('id-ID')
                          : amountInput
                      }
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full min-w-0 border-0 bg-transparent p-0 text-[26px] font-bold leading-9 tracking-[-0.25px] text-ink outline-none placeholder:text-base placeholder:font-normal placeholder:text-ink/40 focus:ring-0 tabular-nums sm:text-[36px] sm:leading-[46px] sm:tracking-[-0.5px]"
                      required
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setNumpadOpen((v) => !v)}
                      aria-expanded={numpadOpen}
                      aria-label={numpadOpen ? 'Sembunyikan numpad kalkulator' : 'Buka numpad kalkulator'}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        numpadOpen
                          ? 'bg-accent text-accent-on'
                          : 'bg-elevated text-muted hover:text-ink'
                      }`}
                    >
                      <MatIcon name="dialpad" size={14} />
                      <span>Numpad</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmountInput('')}
                      className="shrink-0 rounded-full bg-elevated px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:text-ink sm:px-3"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {amountHasFormula && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/80 px-3 py-1.5 text-xs">
                    {amountEval.ok ? (
                      <>
                        <span className="font-medium text-muted">Hasil hitungan:</span>
                        <span className="font-bold text-accent tabular-nums">
                          = {formatIdr(amountEval.value)}
                        </span>
                      </>
                    ) : (
                      <span className="font-medium text-warning">
                        {amountEval.error || 'Format hitungan belum lengkap.'}
                      </span>
                    )}
                  </div>
                )}

                {numpadOpen && (
                  <OneThumbNumpad
                    expression={amountInput}
                    onChangeExpression={setAmountInput}
                    disabled={saving}
                  />
                )}

                {/* 4 Quick-Amount Chips */}
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {QUICK_CHIPS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => addQuickAmount(val)}
                      className="tactile min-h-[40px] rounded-full border border-line bg-surface text-[11px] font-medium text-ink tabular-nums transition-colors hover:border-accent/40 hover:text-accent"
                    >
                      +{val / 1000}rb
                    </button>
                  ))}
                </div>
              </div>

              {/* Simplified Kategori Cepat Chips (EXPENSE / INCOME) */}
              {(txType === 'EXPENSE' || txType === 'INCOME') && filteredCategories.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Kategori Cepat
                    </span>
                    {hasMoreCategories && (
                      <span className="text-[11px] font-medium text-muted tabular-nums">
                        {categoriesExpanded
                          ? `${filteredCategories.length} kategori`
                          : `${visibleQuickCategories.length} dari ${filteredCategories.length}`}
                      </span>
                    )}
                  </div>
                  <motion.div
                    layout
                    transition={SPRING_SNAPPY}
                    role="radiogroup"
                    aria-label="Kategori cepat"
                    className="flex flex-wrap gap-1.5 sm:gap-2"
                  >
                    {visibleQuickCategories.map((c) => {
                      const active = categoryKey === c.category_key;
                      const meta = getCategoryMeta(c.category_key, txType);
                      return (
                        <motion.button
                          layout="position"
                          key={c.category_key}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => {
                            setCategoryKey(c.category_key);
                            if (categoriesExpanded) setCategoriesExpanded(false);
                          }}
                          className={`tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition-colors sm:px-3.5 ${
                            active
                              ? 'border-accent/40 bg-accent-soft text-accent shadow-xs'
                              : 'border-line bg-canvas text-ink hover:bg-elevated'
                          }`}
                        >
                          <MatIcon name={meta.icon} size={16} />
                          <span>{c.label}</span>
                        </motion.button>
                      );
                    })}

                    {hasMoreCategories && (
                      <motion.button
                        layout="position"
                        type="button"
                        data-testid="tx-category-toggle-btn"
                        aria-expanded={categoriesExpanded}
                        whileTap={{ scale: 0.95 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => setCategoriesExpanded((v) => !v)}
                        className="tactile inline-flex min-h-[40px] items-center gap-1 rounded-full border border-dashed border-line bg-elevated/70 px-3 text-[11px] font-semibold text-muted transition-colors hover:border-accent/40 hover:text-ink"
                      >
                        <MatIcon
                          name={categoriesExpanded ? 'expand_less' : 'expand_more'}
                          size={16}
                        />
                        <span>
                          {categoriesExpanded ? 'Ringkas' : `+${hiddenCategoryCount} Lainnya`}
                        </span>
                      </motion.button>
                    )}
                  </motion.div>
                </div>
              )}

              {/* Dompet & Tanggal 2-Column Grid */}
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <button
                    type="button"
                    data-testid="tx-wallet-trigger"
                    aria-label="Pilih dompet"
                    aria-expanded={openWalletPicker === 'from'}
                    onClick={() => toggleWalletPicker('from')}
                    className={`tactile flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors sm:px-3.5 sm:py-2.5 ${
                      openWalletPicker === 'from'
                        ? 'border-accent bg-accent-soft/30'
                        : 'border-line bg-canvas hover:border-accent/40'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-muted">
                      <span>{txType === 'TRANSFER' ? 'Dari Dompet' : 'Dompet'}</span>
                      {selectedWallet && (
                        <span
                          className={`rounded-full px-1.5 py-[1px] text-[9px] font-semibold ${
                            selectedWallet.ownership_type === 'SHARED'
                              ? 'bg-pastel-sage text-pastel-sage-ink'
                              : 'bg-pastel-lavender text-pastel-lavender-ink'
                          }`}
                        >
                          {selectedWallet.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center justify-between gap-1.5 pt-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {selectedWallet && (
                          <WalletBrandBadge
                            name={selectedWallet.name}
                            ownershipType={selectedWallet.ownership_type}
                            size="xs"
                          />
                        )}
                        <span className="truncate text-xs font-semibold text-ink">
                          {selectedWallet?.name || 'Pilih dompet'}
                        </span>
                      </span>
                      <MatIcon
                        name="expand_more"
                        size={16}
                        className={`shrink-0 text-muted transition-transform duration-200 ${
                          openWalletPicker === 'from' ? 'rotate-180 text-accent' : ''
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="tx-date-trigger"
                    aria-label="Pilih tanggal transaksi"
                    aria-expanded={openDatePicker}
                    onClick={toggleDatePicker}
                    className={`tactile flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors sm:px-3.5 sm:py-2.5 ${
                      openDatePicker
                        ? 'border-accent bg-accent-soft/30'
                        : 'border-line bg-canvas hover:border-accent/40'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-muted">
                      <span>Tanggal</span>
                      <span className="rounded-full bg-elevated px-1.5 py-[1px] text-[9px] font-semibold text-accent">
                        Ubah
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-1.5 pt-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <MatIcon name="calendar_today" size={14} className="shrink-0 text-accent" />
                        <span className="truncate text-xs font-semibold text-ink sm:hidden">
                          {formatDateChipLabel(occurredDate, false)}
                        </span>
                        <span className="hidden truncate text-xs font-semibold text-ink sm:inline">
                          {formatDateChipLabel(occurredDate, true)}
                        </span>
                      </span>
                      <MatIcon
                        name="expand_more"
                        size={16}
                        className={`shrink-0 text-muted transition-transform duration-200 ${
                          openDatePicker ? 'rotate-180 text-accent' : ''
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Animated Inline Quick Date Picker (Hari Ini / Kemarin / Kalender) */}
                <AnimatePresence initial={false}>
                  {openDatePicker && (
                    <motion.div
                      key="tx-date-picker-panel"
                      data-testid="tx-date-picker-panel"
                      initial={{ opacity: 0, height: 0, y: -6 }}
                      animate={{ opacity: 1, height: 'auto', y: 0 }}
                      exit={{ opacity: 0, height: 0, y: -6 }}
                      transition={SPRING_SNAPPY}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-canvas p-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-muted">
                            Pilih cepat tanggal transaksi
                          </span>
                          <span className="text-[11px] font-bold text-accent">
                            {formatDateChipLabel(occurredDate, true)}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { label: 'Hari Ini', iso: getRelativeDateKey(0) },
                            { label: 'Kemarin', iso: getRelativeDateKey(-1) },
                            { label: '2 Hari Lalu', iso: getRelativeDateKey(-2) },
                          ].map((preset) => {
                            const active = occurredDate === preset.iso;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setOccurredDate(preset.iso);
                                  setOpenDatePicker(false);
                                }}
                                className={`tactile flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                                  active
                                    ? 'border-accent bg-accent-soft text-accent'
                                    : 'border-line bg-surface text-ink hover:bg-elevated'
                                }`}
                              >
                                {active && <MatIcon name="check" size={14} />}
                                <span>{preset.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 pt-0.5">
                          <input
                            ref={dateInputRef}
                            aria-label="Tanggal transaksi"
                            type="date"
                            value={occurredDate}
                            onChange={(e) => {
                              if (e.target.value) setOccurredDate(e.target.value);
                            }}
                            className="min-h-[40px] flex-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink focus:border-accent focus:outline-none"
                            required
                          />
                          <button
                            type="button"
                            onClick={openNativeDateDialog}
                            className="tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
                          >
                            <MatIcon name="event" size={16} />
                            <span>Kalender</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Animated Inline Grouped & Searchable Wallet Picker (From Wallet) */}
                <AnimatePresence initial={false}>
                  {openWalletPicker === 'from' && (
                    <motion.div
                      key="from-wallet-picker"
                      data-testid="tx-wallet-picker-panel"
                      initial={{ opacity: 0, height: 0, y: -6 }}
                      animate={{ opacity: 1, height: 'auto', y: 0 }}
                      exit={{ opacity: 0, height: 0, y: -6 }}
                      transition={SPRING_SNAPPY}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-2.5 shadow-sm">
                        {wallets.length > 4 && (
                          <div className="relative flex items-center">
                            <MatIcon
                              name="search"
                              size={16}
                              className="pointer-events-none absolute left-3 text-muted"
                            />
                            <input
                              type="text"
                              value={walletSearch}
                              onChange={(e) => setWalletSearch(e.target.value)}
                              placeholder="Cari dompet..."
                              aria-label="Cari dompet"
                              className="min-h-[36px] w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                            />
                          </div>
                        )}

                        <div className="flex max-h-[210px] flex-col gap-2 overflow-y-auto pr-0.5">
                          {groupedFromWallets.shared.length > 0 && (
                            <div className="flex flex-col gap-1">
                              <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-pastel-sage-ink">
                                Dompet Bersama
                              </span>
                              {groupedFromWallets.shared.map((w) => {
                                const isSelected = w.wallet_id === walletId;
                                return (
                                  <button
                                    key={w.wallet_id}
                                    type="button"
                                    onClick={() => handleWalletChange(w.wallet_id)}
                                    className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                                      isSelected
                                        ? 'bg-accent-soft text-accent'
                                        : 'bg-surface text-ink hover:bg-elevated'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <WalletBrandBadge name={w.name} ownershipType={w.ownership_type} size="xs" />
                                      <span className="truncate text-xs font-semibold">{w.name}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                      <span className="text-[11px] font-medium text-muted tabular-nums">
                                        {formatIdr(w.current_balance)}
                                      </span>
                                      {isSelected && (
                                        <MatIcon name="check_circle" size={16} filled className="text-accent" />
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {groupedFromWallets.personal.length > 0 && (
                            <div className="flex flex-col gap-1">
                              <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-pastel-lavender-ink">
                                Dompet Pribadi
                              </span>
                              {groupedFromWallets.personal.map((w) => {
                                const isSelected = w.wallet_id === walletId;
                                return (
                                  <button
                                    key={w.wallet_id}
                                    type="button"
                                    onClick={() => handleWalletChange(w.wallet_id)}
                                    className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                                      isSelected
                                        ? 'bg-accent-soft text-accent'
                                        : 'bg-surface text-ink hover:bg-elevated'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <WalletBrandBadge name={w.name} ownershipType={w.ownership_type} size="xs" />
                                      <span className="truncate text-xs font-semibold">{w.name}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                      <span className="text-[11px] font-medium text-muted tabular-nums">
                                        {formatIdr(w.current_balance)}
                                      </span>
                                      {isSelected && (
                                        <MatIcon name="check_circle" size={16} filled className="text-accent" />
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {groupedFromWallets.totalMatches === 0 && (
                            <p className="py-3 text-center text-xs text-muted">
                              Dompet tidak ditemukan.
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Conditional Destination Wallet (TRANSFER) */}
              {txType === 'TRANSFER' && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    data-testid="tx-to-wallet-trigger"
                    aria-label="Pilih dompet tujuan transfer"
                    aria-expanded={openWalletPicker === 'to'}
                    onClick={() => toggleWalletPicker('to')}
                    className={`tactile flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors sm:px-3.5 sm:py-2.5 ${
                      openWalletPicker === 'to'
                        ? 'border-accent bg-accent-soft/30'
                        : 'border-line bg-canvas hover:border-accent/40'
                    }`}
                  >
                    <span className="text-[11px] font-medium text-muted">Ke Dompet Tujuan</span>
                    <span className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="truncate text-xs font-semibold text-ink">
                        {selectedToWallet?.name || 'Pilih dompet tujuan'}
                      </span>
                      <MatIcon
                        name="expand_more"
                        size={16}
                        className={`shrink-0 text-muted transition-transform duration-200 ${
                          openWalletPicker === 'to' ? 'rotate-180 text-accent' : ''
                        }`}
                      />
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {openWalletPicker === 'to' && (
                      <motion.div
                        key="to-wallet-picker"
                        initial={{ opacity: 0, height: 0, y: -6 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -6 }}
                        transition={SPRING_SNAPPY}
                        className="overflow-hidden"
                      >
                        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-2.5 shadow-sm">
                          {destinationWallets.length > 4 && (
                            <div className="relative flex items-center">
                              <MatIcon
                                name="search"
                                size={16}
                                className="pointer-events-none absolute left-3 text-muted"
                              />
                              <input
                                type="text"
                                value={walletSearch}
                                onChange={(e) => setWalletSearch(e.target.value)}
                                placeholder="Cari dompet tujuan..."
                                aria-label="Cari dompet tujuan"
                                className="min-h-[36px] w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                              />
                            </div>
                          )}
                          <div className="flex max-h-[190px] flex-col gap-1.5 overflow-y-auto pr-0.5">
                            {[...groupedToWallets.shared, ...groupedToWallets.personal].map((w) => {
                              const isSelected = w.wallet_id === toWalletId;
                              return (
                                <button
                                  key={w.wallet_id}
                                  type="button"
                                  onClick={() => handleToWalletChange(w.wallet_id)}
                                  className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                                    isSelected
                                      ? 'bg-accent-soft text-accent'
                                      : 'bg-surface text-ink hover:bg-elevated'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <WalletBrandBadge name={w.name} ownershipType={w.ownership_type} size="xs" />
                                    <span className="truncate text-xs font-semibold">{w.name}</span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    <span className="text-[11px] font-medium text-muted tabular-nums">
                                      {formatIdr(w.current_balance)}
                                    </span>
                                    {isSelected && (
                                      <MatIcon name="check_circle" size={16} filled className="text-accent" />
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* Conditional Goal Selector (GOAL_CONTRIBUTION / GOAL_WITHDRAWAL) */}
              {isGoalMode && (
                <label className="flex flex-col gap-0.5 rounded-xl border border-line bg-canvas px-3 py-2 sm:px-3.5 sm:py-2.5">
                  <span className="text-[11px] font-medium text-muted">Target Tabungan</span>
                  <select
                    aria-label="Target tabungan"
                    value={goalId}
                    onChange={(e) => setGoalId(e.target.value)}
                    className="w-full truncate border-0 bg-transparent p-0 text-xs font-semibold text-ink focus:outline-none focus:ring-0"
                    required
                  >
                    {goals.map((g) => (
                      <option key={g.goal_id} value={g.goal_id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Catatan & Struk Privat Inline Row */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <input
                    type="text"
                    maxLength={140}
                    placeholder="Catatan singkat (mis. Sayur & lauk)..."
                    aria-label="Catatan transaksi"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="min-h-[44px] flex-1 rounded-xl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-0 sm:px-3.5"
                  />
                  <input
                    ref={aiScanInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAiReceiptScan}
                    className="hidden"
                  />
                  {aiScanEnabled && (
                    <button
                      type="button"
                      disabled={scanningAi}
                      onClick={() => aiScanInputRef.current?.click()}
                      aria-label="Scan struk otomatis dengan Gemini AI"
                      className="tactile inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-pastel-peach px-3 text-[11px] font-semibold text-accent transition-colors hover:opacity-90 disabled:opacity-60 sm:px-3.5"
                    >
                      <MatIcon name="auto_awesome" size={17} />
                      <span>{scanningAi ? 'Scan...' : 'Scan AI'}</span>
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadState === 'compressing' || uploadState === 'uploading'}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Unggah struk privat"
                    className={`tactile inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-[11px] font-medium transition-colors sm:px-3.5 ${
                      uploadedReceipt
                        ? 'bg-pastel-sage text-pastel-sage-ink'
                        : 'bg-elevated text-ink hover:opacity-90'
                    }`}
                  >
                    <MatIcon
                      name={uploadedReceipt ? 'check_circle' : 'receipt'}
                      size={18}
                    />
                    <span className="sm:hidden">
                      {uploadState === 'uploading' || uploadState === 'compressing'
                        ? 'Unggah...'
                        : uploadedReceipt
                        ? 'Terlampir'
                        : 'Struk'}
                    </span>
                    <span className="hidden sm:inline">
                      {uploadState === 'uploading' || uploadState === 'compressing'
                        ? 'Mengunggah...'
                        : uploadedReceipt
                        ? 'Struk Terlampir'
                        : 'Struk Privat'}
                    </span>
                  </button>
                </div>

                {/* Label Struk Cepat: Garansi / Resep Medis (TAHAP 11.2) + Pecah Item Manual (TAHAP 11.1) */}
                {txType === 'EXPENSE' && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {RECEIPT_LABEL_OPTIONS.map((opt) => {
                      const active = extractReceiptTags(note).includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setNote((prev) => toggleReceiptTagInNote(prev, opt.id))}
                          className={`tactile inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-line bg-canvas text-muted hover:text-ink'
                          }`}
                        >
                          <MatIcon name={opt.icon} size={13} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                    {scannedItems.length === 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setScannedItems([
                            {
                              id: 'manual-1',
                              name: note.trim() || 'Item 1',
                              amount: numericAmount > 0 ? Math.floor(numericAmount / 2) : 0,
                              suggested_category_key:
                                categoryKey || filteredCategories[0]?.category_key || 'belanja_dapur',
                            },
                            {
                              id: 'manual-2',
                              name: 'Item 2',
                              amount: numericAmount > 0 ? numericAmount - Math.floor(numericAmount / 2) : 0,
                              suggested_category_key:
                                categoryKey || filteredCategories[0]?.category_key || 'belanja_dapur',
                            },
                          ])
                        }
                        className="tactile inline-flex min-h-[30px] items-center gap-1 rounded-full border border-dashed border-line bg-canvas px-2.5 text-[11px] font-semibold text-muted hover:border-accent/50 hover:text-ink"
                      >
                        <MatIcon name="call_split" size={13} />
                        <span>Pecah per Item</span>
                      </button>
                    )}
                  </div>
                )}

                {scannedItems.length > 0 && txType === 'EXPENSE' && (
                  <ReceiptItemSplitPanel
                    items={scannedItems}
                    categories={config?.categories || []}
                    saving={saving}
                    onUpdateItem={(id, patch) =>
                      setScannedItems((prev) =>
                        prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
                      )
                    }
                    onRemoveItem={(id) =>
                      setScannedItems((prev) => prev.filter((it) => it.id !== id))
                    }
                    onAddItem={() =>
                      setScannedItems((prev) => [
                        ...prev,
                        {
                          id: `scan-extra-${Date.now()}`,
                          name: '',
                          amount: 0,
                          suggested_category_key:
                            categoryKey || filteredCategories[0]?.category_key || 'spending_lainnya',
                        },
                      ])
                    }
                    onDismiss={() => setScannedItems([])}
                    onSaveSplitItems={() => void handleSaveSplitScannedItems()}
                  />
                )}

                {uploadedReceipt && (
                  <p className="flex items-center gap-1 text-[11px] font-medium text-income">
                    <MatIcon name="lock" size={13} />
                    <span className="truncate">
                      Tersimpan privat di Google Drive: {uploadedReceipt.file_name}
                    </span>
                  </p>
                )}
                {uploadState === 'error' && uploadError && (
                  <p className="text-[11px] font-medium text-expense">{uploadError}</p>
                )}
              </div>

              {/* Error Recovery Banner */}
              {recoveryError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2 rounded-xl border border-pastel-blush-line bg-pastel-blush px-3 py-2.5 text-xs text-pastel-blush-ink"
                >
                  <span className="font-medium">{recoveryError}</span>
                  <button
                    type="button"
                    onClick={submitTransaction}
                    disabled={saving}
                    className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {/* Mobile Full-Width Primary Submit Button */}
              <button
                type="submit"
                disabled={saving || uploadState === 'compressing' || uploadState === 'uploading'}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-accent-on shadow-md transition-transform active:scale-[0.99] disabled:opacity-50 sm:hidden"
              >
                <MatIcon name="check_circle" size={20} />
                <span>{saving ? 'Menyimpan...' : 'Simpan Transaksi'}</span>
              </button>

              {/* Desktop Right-Aligned Actions */}
              <div className="hidden items-center justify-end gap-2.5 pt-1 sm:flex">
                <button
                  type="button"
                  onClick={closeQuickEntry}
                  disabled={saving}
                  className="tactile min-h-[44px] rounded-full border border-line px-5 text-xs font-semibold text-ink transition-colors hover:bg-elevated disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadState === 'compressing' || uploadState === 'uploading'}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-on shadow-md transition-transform active:scale-[0.99] disabled:opacity-50"
                >
                  <MatIcon name="check_circle" size={20} />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Transaksi'}</span>
                </button>
              </div>
            </form>
          </motion.section>
        </motion.div>
        </ModalPortal>
      )}
    </AnimatePresence>
    {berkahOffer && (
      <PostIncomeBerkahSheet
        open={Boolean(berkahOffer)}
        incomeAmountIdr={berkahOffer.incomeAmountIdr}
        walletId={berkahOffer.walletId}
        monthKey={berkahOffer.monthKey}
        onClose={() => setBerkahOffer(null)}
        onActionDone={() => triggerRefresh()}
        showToast={showToast}
      />
    )}
    </>
  );
}
