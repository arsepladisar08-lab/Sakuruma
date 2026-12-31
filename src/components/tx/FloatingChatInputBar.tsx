import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr, getTodayDateKey, newIdempotencyKey } from '../../lib/format';
import {
  isMultiTxDraftValid,
  parseMultiNaturalTransactions,
  type MultiTxDraftItem,
  type MultiTxDraftType,
} from '../../lib/multiTxNaturalParser';
import type { CategoryConfig, WalletRecord } from '../../types/contract';
import { ModalPortal } from '../ui/ModalPortal';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';

export interface FloatingChatInputBarProps {
  open: boolean;
  onClose: () => void;
  sidebarCollapsed?: boolean;
  onTriggerVoice: () => void;
  onTriggerScanReceipt: () => void;
}

const DEFAULT_EXPENSE_CATEGORIES = [
  { key: 'makan_minum', label: 'Makan & Minum' },
  { key: 'transportasi', label: 'Transportasi' },
  { key: 'belanja_bulanan', label: 'Belanja Bulanan' },
  { key: 'tagihan_rumah', label: 'Tagihan Rumah' },
  { key: 'sedekah_zakat', label: 'Sedekah & Zakat' },
  { key: 'kesehatan', label: 'Kesehatan' },
  { key: 'pendidikan_anak', label: 'Pendidikan' },
  { key: 'spending_lainnya', label: 'Pengeluaran Lainnya' },
];

const DEFAULT_INCOME_CATEGORIES = [
  { key: 'gaji_bulanan', label: 'Gaji Bulanan' },
  { key: 'penghasilan_tambahan', label: 'Penghasilan Tambahan' },
];

export function FloatingChatInputBar({
  open,
  onClose,
  sidebarCollapsed = false,
  onTriggerVoice,
  onTriggerScanReceipt,
}: FloatingChatInputBarProps) {
  const { user, refreshTick, triggerRefresh, showToast } = useApp();
  const [inputText, setInputText] = useState('');
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [draftItems, setDraftItems] = useState<MultiTxDraftItem[]>([]);
  const [unparsedInfo, setUnparsedInfo] = useState<string[]>([]);
  const [savingBatch, setSavingBatch] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !user?.user_id) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);

    let cancelled = false;
    void Promise.all([
      callGas<{ wallets: WalletRecord[] }>('wallet.list', {}),
      callGas<{ categories: CategoryConfig[] }>('config.get', {}),
    ]).then(([wRes, cRes]) => {
      if (cancelled) return;
      if (isGasSuccess(wRes) && wRes.data?.wallets) {
        setWallets(wRes.data.wallets.filter((w) => w.status !== 'ARCHIVED'));
      }
      if (isGasSuccess(cRes) && cRes.data?.categories) {
        setCategories(cRes.data.categories);
      }
    });
    return () => {
      window.clearTimeout(focusTimer);
      cancelled = true;
    };
  }, [open, user?.user_id, refreshTick]);

  useEffect(() => {
    if (!open || previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, previewOpen, onClose]);

  const writableWallets = useMemo(
    () => wallets.filter((w) => w.status !== 'ARCHIVED' && !w.is_read_only),
    [wallets]
  );

  const liveParse = useMemo(
    () =>
      parseMultiNaturalTransactions(inputText, {
        wallets: writableWallets,
        defaultWalletId: writableWallets[0]?.wallet_id || null,
      }),
    [inputText, writableWallets]
  );

  const handleOpenPreview = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (!inputText.trim()) return;
      const parsed = parseMultiNaturalTransactions(inputText, {
        wallets: writableWallets,
        defaultWalletId: writableWallets[0]?.wallet_id || null,
      });
      if (parsed.items.length === 0) {
        showToast('Sertakan nominal agar bisa dibaca, contoh: "kopi 25k, bensin 50rb".', 'info');
        return;
      }
      setDraftItems(parsed.items);
      setUnparsedInfo(parsed.unparsedSegments);
      setPreviewOpen(true);
    },
    [inputText, showToast, writableWallets]
  );

  const updateDraftItem = useCallback(
    (id: string, patch: Partial<MultiTxDraftItem>) => {
      setDraftItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const next = { ...item, ...patch };
          if (patch.tx_type === 'TRANSFER') {
            next.wallet_id = null;
            if (!next.from_wallet_id && writableWallets[0]) {
              next.from_wallet_id = writableWallets[0].wallet_id;
            }
            if (!next.to_wallet_id && writableWallets.length > 1) {
              const alt = writableWallets.find((w) => w.wallet_id !== next.from_wallet_id);
              next.to_wallet_id = alt?.wallet_id || null;
            }
          } else if (patch.tx_type) {
            next.from_wallet_id = null;
            next.to_wallet_id = null;
            if (!next.wallet_id && writableWallets[0]) {
              next.wallet_id = writableWallets[0].wallet_id;
            }
          }
          return next;
        })
      );
    },
    [writableWallets]
  );

  const removeDraftItem = useCallback((id: string) => {
    setDraftItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setPreviewOpen(false);
      }
      return next;
    });
  }, []);

  const allDraftsValid = useMemo(
    () => draftItems.length > 0 && draftItems.every((item) => isMultiTxDraftValid(item)),
    [draftItems]
  );

  const handleSaveAll = useCallback(async () => {
    if (!allDraftsValid || savingBatch) return;
    setSavingBatch(true);
    let savedCount = 0;
    let queuedCount = 0;
    const failedItems: MultiTxDraftItem[] = [];

    try {
      for (const item of draftItems) {
        const occurredAt = item.occurred_at || getTodayDateKey();
        const payload =
          item.tx_type === 'TRANSFER'
            ? {
                tx_type: 'TRANSFER' as const,
                wallet_id: item.from_wallet_id,
                to_wallet_id: item.to_wallet_id,
                amount: Math.round(item.amount),
                category_key: 'transfer',
                occurred_at: occurredAt,
                note: item.note.trim() || 'Transfer antar dompet',
              }
            : {
                tx_type: item.tx_type,
                wallet_id: item.wallet_id,
                amount: Math.round(item.amount),
                category_key: item.category_key || (item.tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya'),
                occurred_at: occurredAt,
                note: item.note.trim() || 'Catatan cepat',
              };

        const res = await callGas('tx.create', payload, {
          idempotencyKey: newIdempotencyKey(),
        });

        if (isGasSuccess(res)) {
          if (res.code === 'QUEUED_OFFLINE') {
            queuedCount += 1;
          } else {
            savedCount += 1;
          }
        } else {
          failedItems.push(item);
        }
      }

      if (failedItems.length === 0) {
        setPreviewOpen(false);
        setDraftItems([]);
        setInputText('');
        onClose();
        triggerRefresh();
        if (queuedCount > 0 && savedCount === 0) {
          showToast(
            `${queuedCount} transaksi disimpan di antrean offline dan otomatis terkirim saat online.`,
            'info'
          );
        } else if (queuedCount > 0) {
          showToast(
            `${savedCount} transaksi tersimpan, ${queuedCount} masuk antrean offline.`,
            'success'
          );
        } else {
          showToast(`${savedCount} transaksi berhasil disimpan.`, 'success');
        }
      } else {
        setDraftItems(failedItems);
        triggerRefresh();
        showToast(
          `${savedCount + queuedCount} tersimpan, ${failedItems.length} perlu diperiksa ulang.`,
          'error'
        );
      }
    } finally {
      setSavingBatch(false);
    }
  }, [allDraftsValid, draftItems, onClose, savingBatch, showToast, triggerRefresh]);

  const getCategoryOptions = useCallback(
    (txType: MultiTxDraftType) => {
      if (txType === 'TRANSFER') return [];
      const fromConfig = categories
        .filter((c) => c.kind === txType)
        .map((c) => ({ key: c.category_key, label: c.label }));
      if (fromConfig.length > 0) return fromConfig;
      return txType === 'INCOME' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
    },
    [categories]
  );

  const hasTypedText = inputText.trim().length > 0;

  return (
    <>
      <AnimatePresence>
        {open && !previewOpen && (
          <>
            {/* Tap-outside dismiss layer */}
            <motion.div
              key="floating-chat-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={onClose}
              aria-hidden="true"
              className="fixed inset-0 z-[55] bg-black/25 backdrop-blur-[1px]"
            />

            <motion.div
              key="floating-chat-bar"
              data-testid="floating-chat-input-bar"
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className={`floating-chat-bar-mobile fixed left-0 right-0 z-[60] px-3 transition-[left] duration-200 ${
                sidebarCollapsed ? 'md:left-[76px]' : 'md:left-[240px]'
              }`}
            >
              <div className="mx-auto max-w-2xl">
                {/* Live detection pill above input */}
                <AnimatePresence>
                  {liveParse.items.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.14 }}
                      className="mb-1.5 flex items-center justify-between gap-2 rounded-2xl border border-accent/25 bg-surface/95 px-3.5 py-1.5 text-[11px] shadow-md backdrop-blur-md"
                    >
                      <span className="truncate font-semibold text-ink">
                        <span className="text-accent">{liveParse.items.length} transaksi</span> terdeteksi:{' '}
                        {liveParse.items
                          .slice(0, 2)
                          .map((it) => `${it.note} (${formatIdr(it.amount)})`)
                          .join(' · ')}
                        {liveParse.items.length > 2 ? ` +${liveParse.items.length - 2} lagi` : ''}
                      </span>
                      <span className="shrink-0 font-bold text-accent">Tekan Enter →</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form
                  onSubmit={handleOpenPreview}
                  className="flex items-center gap-1.5 rounded-full border border-line/90 bg-surface/95 p-1.5 shadow-[0_12px_34px_-8px_rgba(35,31,28,0.28)] backdrop-blur-md"
                >
                  {/* Camera / Scan Struk Button */}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTriggerScanReceipt();
                    }}
                    aria-label="Scan struk dengan kamera atau galeri"
                    title="Scan struk belanja"
                    className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line/80 bg-canvas text-ink transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent"
                  >
                    <MatIcon name="photo_camera" size={20} />
                  </button>

                  {/* Natural Multi-Transaction Text Input */}
                  <input
                    ref={inputRef}
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Cth: Sate 15k, Gaji 5jt..."
                    aria-label="Catat transaksi cepat dengan teks bahasa santai"
                    enterKeyHint="send"
                    className="min-w-0 flex-1 bg-transparent px-2 text-sm text-ink placeholder:text-muted/75 focus:outline-none"
                  />

                  {/* Right Action: Send (when text exists) or AI Voice Mic */}
                  {hasTypedText ? (
                    <button
                      type="submit"
                      aria-label="Tinjau transaksi yang diketik"
                      className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on shadow-sm transition-transform hover:brightness-105"
                    >
                      <MatIcon name="send" size={19} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onTriggerVoice();
                      }}
                      aria-label="Catat transaksi dengan suara AI"
                      title="Catat pakai suara AI"
                      className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on shadow-sm transition-transform hover:brightness-105"
                    >
                      <MatIcon name="mic" size={21} />
                    </button>
                  )}

                  {/* Compact Dismiss Button */}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup bilah catat kilat"
                    title="Tutup"
                    className="tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink"
                  >
                    <MatIcon name="close" size={18} />
                  </button>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Editable Multi-Transaction Preview Sheet */}
      <AnimatePresence>
        {previewOpen && (
          <ModalPortal>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_PREMIUM }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="multi-tx-preview-title"
              className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center sm:p-6"
              onClick={() => !savingBatch && setPreviewOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.97 }}
                transition={SPRING_SNAPPY}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                  <div>
                    <h2 id="multi-tx-preview-title" className="text-base font-bold text-ink">
                      Pratinjau Catat Cepat ({draftItems.length} Item)
                    </h2>
                    <p className="text-[11px] text-muted">
                      Periksa nominal, tipe, dan dompet sebelum disimpan.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingBatch}
                    onClick={() => setPreviewOpen(false)}
                    aria-label="Tutup pratinjau"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-ink hover:opacity-85"
                  >
                    <MatIcon name="close" size={18} />
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                  {unparsedInfo.length > 0 && (
                    <div className="rounded-2xl border border-pastel-butter-line bg-pastel-butter px-3.5 py-2.5 text-[11px] text-pastel-butter-ink">
                      Bagian tanpa nominal dilewati: <strong>{unparsedInfo.join(', ')}</strong>
                    </div>
                  )}

                  {draftItems.map((item, idx) => {
                    const catOptions = getCategoryOptions(item.tx_type);
                    const valid = isMultiTxDraftValid(item);
                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl border p-3.5 ${
                          valid ? 'border-line bg-canvas/70' : 'border-expense/45 bg-expense-soft/40'
                        }`}
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[11px] font-semibold">
                            {(['EXPENSE', 'INCOME', 'TRANSFER'] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => updateDraftItem(item.id, { tx_type: t })}
                                className={`rounded-md px-2.5 py-1 transition-colors ${
                                  item.tx_type === t
                                    ? 'bg-accent text-accent-on'
                                    : 'text-muted hover:text-ink'
                                }`}
                              >
                                {t === 'EXPENSE' ? 'Keluar' : t === 'INCOME' ? 'Masuk' : 'Transfer'}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeDraftItem(item.id)}
                            aria-label={`Hapus item ${idx + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-expense-soft hover:text-expense"
                          >
                            <MatIcon name="delete_outline" size={16} />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                            <span>Catatan</span>
                            <input
                              type="text"
                              value={item.note}
                              onChange={(e) => updateDraftItem(item.id, { note: e.target.value })}
                              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                            />
                          </label>

                          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                            <span>Nominal (Rp)</span>
                            <input
                              type="number"
                              min={1}
                              value={item.amount || ''}
                              onChange={(e) =>
                                updateDraftItem(item.id, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink tabular-nums focus:border-accent focus:outline-none"
                            />
                          </label>

                          {item.tx_type === 'TRANSFER' ? (
                            <>
                              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                                <span>Dari Dompet</span>
                                <select
                                  value={item.from_wallet_id || ''}
                                  onChange={(e) =>
                                    updateDraftItem(item.id, { from_wallet_id: e.target.value || null })
                                  }
                                  className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                >
                                  <option value="">Pilih dompet asal...</option>
                                  {writableWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                                <span>Ke Dompet</span>
                                <select
                                  value={item.to_wallet_id || ''}
                                  onChange={(e) =>
                                    updateDraftItem(item.id, { to_wallet_id: e.target.value || null })
                                  }
                                  className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                >
                                  <option value="">Pilih dompet tujuan...</option>
                                  {writableWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </>
                          ) : (
                            <>
                              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                                <span>Dompet</span>
                                <select
                                  value={item.wallet_id || ''}
                                  onChange={(e) =>
                                    updateDraftItem(item.id, { wallet_id: e.target.value || null })
                                  }
                                  className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                >
                                  <option value="">Pilih dompet...</option>
                                  {writableWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                                <span>Kategori</span>
                                <select
                                  value={item.category_key}
                                  onChange={(e) =>
                                    updateDraftItem(item.id, { category_key: e.target.value })
                                  }
                                  className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                >
                                  {catOptions.map((c) => (
                                    <option key={c.key} value={c.key}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </>
                          )}
                        </div>

                        {!valid && (
                          <p className="mt-2 text-[11px] font-medium text-expense">
                            {item.tx_type === 'TRANSFER'
                              ? 'Pilih dompet asal dan tujuan yang berbeda serta nominal > 0.'
                              : 'Pastikan nominal > 0 dan dompet aktif telah dipilih.'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line bg-surface px-5 py-3.5 pb-[calc(0.9rem+var(--sab))]">
                  <button
                    type="button"
                    disabled={savingBatch}
                    onClick={() => setPreviewOpen(false)}
                    className="tactile min-h-[42px] rounded-full border border-line px-4 text-xs font-semibold text-ink hover:bg-elevated"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!allDraftsValid || savingBatch}
                    onClick={() => void handleSaveAll()}
                    className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-bold text-accent-on shadow-sm disabled:opacity-50"
                  >
                    <MatIcon name={savingBatch ? 'hourglass_top' : 'check'} size={17} />
                    <span>
                      {savingBatch ? 'Menyimpan...' : `Simpan Semua (${draftItems.length})`}
                    </span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </ModalPortal>
        )}
      </AnimatePresence>
    </>
  );
}
