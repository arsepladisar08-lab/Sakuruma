import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatIdr } from '../../lib/format';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import {
  buildDraftSplitIdempotencyKey,
  buildInitialSplitRows,
  validateDraftSplitRows,
  type DraftSplitRowInput,
} from '../../lib/draftSplit';
import { evaluateSafeAmountExpression } from '../../lib/safeAmountCalc';
import type { CategoryConfig, InboxDraftRecord, WalletRecord } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';

interface DraftSplitModalProps {
  draft: InboxDraftRecord | null;
  wallets: WalletRecord[];
  categories: CategoryConfig[];
  initialWalletId: string;
  initialTxType: 'EXPENSE' | 'INCOME';
  onClose: () => void;
  onSplitApproved: (draftId: string, partsCount: number) => void;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function DraftSplitModal({
  draft,
  wallets,
  categories,
  initialWalletId,
  initialTxType,
  onClose,
  onSplitApproved,
  showToast,
}: DraftSplitModalProps) {
  const [walletId, setWalletId] = useState(initialWalletId);
  const [rows, setRows] = useState<DraftSplitRowInput[]>([]);
  const [rawAmounts, setRawAmounts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.is_active && c.kind === initialTxType),
    [categories, initialTxType]
  );

  useEffect(() => {
    if (!draft) return;
    const defaultCat =
      draft.suggested_category_key ||
      filteredCategories[0]?.category_key ||
      (initialTxType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya');
    const secondCat =
      filteredCategories.find((c) => c.category_key !== defaultCat)?.category_key || defaultCat;
    const init = buildInitialSplitRows({
      totalAmount: draft.amount,
      primaryCategoryKey: defaultCat,
      secondaryCategoryKey: secondCat,
      baseNote: draft.merchant_or_note || 'Transaksi',
    });
    setRows(init);
    const map: Record<string, string> = {};
    init.forEach((r) => {
      map[r.id] = String(r.amount);
    });
    setRawAmounts(map);
    setWalletId(initialWalletId || wallets[0]?.wallet_id || draft.detected_wallet_id || '');
  }, [draft, filteredCategories, initialTxType, initialWalletId, wallets]);

  const validation = useMemo(
    () => (draft ? validateDraftSplitRows(draft.amount, rows) : null),
    [draft, rows]
  );

  const updateRowAmount = (id: string, raw: string) => {
    setRawAmounts((prev) => ({ ...prev, [id]: raw }));
    const parsed = evaluateSafeAmountExpression(raw);
    const nextVal = parsed.ok ? parsed.value : 0;
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, amount: nextVal } : r)));
  };

  const updateRowField = (id: string, patch: Partial<Pick<DraftSplitRowInput, 'category_key' | 'note'>>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    if (!draft) return;
    const remaining = Math.max(0, validation?.remainingAmount ?? 0);
    const fallbackCat = filteredCategories[0]?.category_key || 'spending_lainnya';
    const nextId = `part_${Date.now().toString(36)}_${rows.length + 1}`;
    setRows((prev) => [
      ...prev,
      {
        id: nextId,
        category_key: fallbackCat,
        amount: remaining,
        note: `${draft.merchant_or_note || 'Transaksi'} (Bagian ${prev.length + 1})`,
      },
    ]);
    setRawAmounts((prev) => ({ ...prev, [nextId]: remaining > 0 ? String(remaining) : '' }));
  };

  const removeRow = (id: string) => {
    if (rows.length <= 2) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleConfirmSplit = async () => {
    if (!draft || !validation?.ok || saving) return;
    if (!walletId) {
      showToast('Pilih dompet terlebih dahulu.', 'error');
      return;
    }

    setSaving(true);
    try {
      const first = rows[0];
      const firstRes = await callGas(
        'draft.approve',
        {
          draft_id: draft.draft_id,
          tx_type: initialTxType,
          wallet_id: walletId,
          to_wallet_id: '',
          category_key: first.category_key,
          amount: first.amount,
          occurred_at: draft.occurred_at,
          note: first.note.trim() || `${draft.merchant_or_note || 'Split'} (1/${rows.length})`,
        },
        { idempotencyKey: buildDraftSplitIdempotencyKey(draft.draft_id, 0) }
      );

      if (!isGasSuccess(firstRes)) {
        showToast(firstRes.message || 'Gagal mengesahkan bagian pertama pecahan draft.', 'error');
        return;
      }

      for (let i = 1; i < rows.length; i++) {
        const part = rows[i];
        const partRes = await callGas(
          'tx.create',
          {
            tx_type: initialTxType,
            wallet_id: walletId,
            to_wallet_id: null,
            goal_id: null,
            category_key: part.category_key,
            amount: part.amount,
            occurred_at: draft.occurred_at,
            month_key: (draft.occurred_at || new Date().toISOString()).slice(0, 7),
            note: part.note.trim() || `${draft.merchant_or_note || 'Split'} (${i + 1}/${rows.length})`,
          },
          { idempotencyKey: buildDraftSplitIdempotencyKey(draft.draft_id, i) }
        );
        if (!isGasSuccess(partRes)) {
          showToast(
            `Bagian ${i + 1} gagal dicatat: ${partRes.message || 'kesalahan server'}. Bagian sebelumnya sudah tercatat aman.`,
            'error'
          );
          onSplitApproved(draft.draft_id, i);
          onClose();
          return;
        }
      }

      showToast(`Draft berhasil dipecah & dicatat menjadi ${rows.length} transaksi.`, 'success');
      onSplitApproved(draft.draft_id, rows.length);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {draft && (
        <ModalPortal>
        <motion.div
          key="draft-split-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_PREMIUM }}
          data-modal-overlay="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-dark-background/55 p-4 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-split-title"
          onClick={() => {
            if (!saving) onClose();
          }}
        >
          <motion.div
            key="draft-split-panel"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className="my-auto flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  Pecah Transaksi (Split)
                </p>
                <h2 id="draft-split-title" className="text-lg font-bold text-ink">
                  {draft.merchant_or_note || 'Draft Transaksi'}
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Total draft:{' '}
                  <strong className="text-ink tabular-nums">{formatIdr(draft.amount)}</strong> — bagi ke
                  beberapa kategori agar laporan tetap rapi.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                aria-label="Tutup modal pecah transaksi"
                className="tactile flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-elevated text-ink"
              >
                <MatIcon name="close" size={20} />
              </button>
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              <span>Dompet Sumber</span>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
              >
                {wallets.map((w) => (
                  <option key={w.wallet_id} value={w.wallet_id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-2.5">
              {rows.map((row, idx) => (
                <div
                  key={row.id}
                  className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                      Bagian {idx + 1}
                    </span>
                    {rows.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-expense"
                      >
                        <MatIcon name="delete_outline" size={14} />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={row.category_key}
                      onChange={(e) => updateRowField(row.id, { category_key: e.target.value })}
                      className="min-h-[40px] rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink"
                    >
                      {filteredCategories.map((c) => (
                        <option key={c.category_key} value={c.category_key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={rawAmounts[row.id] ?? String(row.amount)}
                      onChange={(e) => updateRowAmount(row.id, e.target.value)}
                      placeholder="Nominal (bisa 15000+5000)"
                      className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink tabular-nums"
                    />
                  </div>

                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) => updateRowField(row.id, { note: e.target.value })}
                    placeholder="Catatan bagian ini"
                    className="min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink"
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={addRow}
                className="tactile inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-canvas text-xs font-semibold text-accent hover:border-accent/50"
              >
                <MatIcon name="add" size={16} />
                <span>Tambah Bagian Pecahan</span>
              </button>
            </div>

            {validation && (
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  validation.ok
                    ? 'border-pastel-sage-line bg-pastel-sage/55 text-pastel-sage-ink'
                    : 'border-warning/30 bg-warning-soft text-warning'
                }`}
              >
                <span className="font-semibold">
                  {validation.ok
                    ? 'Pas! Jumlah semua pecahan sudah sama dengan total draft.'
                    : validation.error}
                </span>
                <span className="shrink-0 font-bold tabular-nums">
                  {formatIdr(validation.sumAmount)} / {formatIdr(draft.amount)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="tactile min-h-[44px] rounded-full border border-line px-4 text-xs font-semibold text-ink"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving || !validation?.ok}
                onClick={() => void handleConfirmSplit()}
                className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                <MatIcon name="call_split" size={16} />
                <span>{saving ? 'Menyimpan...' : `Sahkan ${rows.length} Pecahan`}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
        </ModalPortal>
      )}
    </AnimatePresence>
  );
}
