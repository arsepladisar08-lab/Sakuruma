import { ModalPortal } from '../ui/ModalPortal';
import { useMemo, useState } from 'react';
import {
  DEFAULT_GOLD_PRICE_PER_GRAM_IDR,
  buildPostIncomeBerkahOffer,
  type PostIncomeBerkahOption,
} from '../../lib/berkahCalculator';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr, getTodayDateKey, newIdempotencyKey } from '../../lib/format';
import { MatIcon } from '../ui/StitchGraphics';

interface PostIncomeBerkahSheetProps {
  open: boolean;
  incomeAmountIdr: number;
  monthlyTotalIncomeIdr?: number;
  walletId: string;
  monthKey: string;
  onClose: () => void;
  onActionDone?: () => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function PostIncomeBerkahSheet({
  open,
  incomeAmountIdr,
  monthlyTotalIncomeIdr,
  walletId,
  monthKey,
  onClose,
  onActionDone,
  showToast,
}: PostIncomeBerkahSheetProps) {
  const [goldPriceInput, setGoldPriceInput] = useState(String(DEFAULT_GOLD_PRICE_PER_GRAM_IDR));
  const [selectedId, setSelectedId] = useState<PostIncomeBerkahOption['id']>('ZAKAT');
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [busyMode, setBusyMode] = useState<'tx' | 'obligation' | null>(null);

  const goldPrice = Math.max(
    100_000,
    Math.round(Number(goldPriceInput.replace(/\D/g, '') || DEFAULT_GOLD_PRICE_PER_GRAM_IDR))
  );

  const offer = useMemo(
    () =>
      buildPostIncomeBerkahOffer({
        incomeAmountIdr,
        monthlyTotalIncomeIdr,
        goldPricePerGramIdr: goldPrice,
      }),
    [incomeAmountIdr, monthlyTotalIncomeIdr, goldPrice]
  );

  if (!open || incomeAmountIdr <= 0) return null;

  const activeOption = offer.options.find((o) => o.id === selectedId) || offer.options[0];
  const rawInput = customAmounts[activeOption.id];
  const effectiveAmount =
    rawInput !== undefined
      ? Math.max(0, Math.round(Number(rawInput.replace(/\D/g, '') || 0)))
      : activeOption.suggestedAmountIdr;

  const handleRecordNow = async () => {
    if (effectiveAmount <= 0) {
      showToast('Masukkan nominal yang ingin disisihkan terlebih dahulu.', 'error');
      return;
    }
    setBusyMode('tx');
    const res = await callGas(
      'tx.create',
      {
        tx_type: 'EXPENSE',
        wallet_id: walletId,
        category_key: activeOption.categoryKey,
        amount: effectiveAmount,
        occurred_at: `${getTodayDateKey()}T12:00:00+07:00`,
        month_key: monthKey,
        note: activeOption.defaultNote,
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setBusyMode(null);
    if (isGasSuccess(res)) {
      showToast(
        `Alhamdulillah, ${activeOption.title} sebesar ${formatIdr(effectiveAmount)} tercatat.`,
        'success'
      );
      onActionDone?.();
      onClose();
    } else {
      showToast(res.message || 'Gagal mencatat penyisihan keberkahan.', 'error');
    }
  };

  const handleSaveAsSharingObligation = async () => {
    if (effectiveAmount <= 0) {
      showToast('Masukkan nominal yang ingin ditandai terlebih dahulu.', 'error');
      return;
    }
    setBusyMode('obligation');
    const todayDay = Math.min(28, Math.max(1, new Date().getDate()));
    const res = await callGas('obligation.upsert', {
      kind: 'SHARING',
      title: activeOption.title,
      amount: effectiveAmount,
      due_day: todayDay,
      month_key: monthKey,
      is_paid: false,
      included_in_budget: false,
      category_key: activeOption.categoryKey,
      note: `Disisihkan dari pemasukan ${formatIdr(incomeAmountIdr)}`,
    });
    setBusyMode(null);
    if (isGasSuccess(res)) {
      showToast(
        `${activeOption.title} (${formatIdr(effectiveAmount)}) disimpan di Pos Berbagi bulan ini & diamankan dari Uang Aman.`,
        'success'
      );
      onActionDone?.();
      onClose();
    } else {
      showToast(res.message || 'Gagal menyimpan pos berbagi.', 'error');
    }
  };

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tawaran Opsional Sisihkan Keberkahan"
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
      onClick={() => {
        if (!busyMode) onClose();
      }}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-income">
              Alhamdulillah · Opsional &amp; Tanpa Paksaan
            </p>
            <h3 className="mt-0.5 text-base font-extrabold text-ink">
              Mau sekalian sisihkan keberkahan?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Pemasukan <strong className="text-ink">{formatIdr(incomeAmountIdr)}</strong> sudah tercatat.
              Bila berkenan, Anda bisa langsung mencatat atau menandai pos zakat, sedekah, atau bakti orang tua.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Lewati tawaran"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        {/* Pilihan 3 pos lembut */}
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          {offer.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedId(opt.id)}
              className={`rounded-2xl border px-2.5 py-2 text-left transition-colors ${
                selectedId === opt.id
                  ? 'border-accent bg-pastel-peach/55 text-ink'
                  : 'border-line bg-canvas text-muted hover:text-ink'
              }`}
            >
              <div className="text-[11px] font-bold leading-tight">
                {opt.id === 'ZAKAT' ? 'Zakat 2,5%' : opt.id === 'SEDEKAH' ? 'Sedekah' : 'Bakti Ortu'}
              </div>
              <div className="mt-1 text-[11px] font-extrabold tabular-nums text-ink">
                {formatIdr(opt.suggestedAmountIdr)}
              </div>
            </button>
          ))}
        </div>

        {/* Detail pos terpilih + input nominal bebas ubah */}
        <div className="mt-3.5 rounded-2xl border border-line bg-canvas p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">{activeOption.title}</span>
            {activeOption.isObligatoryHint && (
              <span className="rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-bold text-pastel-sage-ink">
                Mencapai Nisab
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">{activeOption.helperText}</p>

          <label className="mt-2.5 flex flex-col gap-1 text-[11px] font-semibold text-muted">
            <span>Nominal yang disisihkan (bebas disesuaikan)</span>
            <input
              type="text"
              inputMode="numeric"
              value={rawInput !== undefined ? rawInput : String(activeOption.suggestedAmountIdr)}
              onChange={(e) =>
                setCustomAmounts((prev) => ({
                  ...prev,
                  [activeOption.id]: e.target.value.replace(/[^\d]/g, ''),
                }))
              }
              className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-sm font-bold text-ink focus:border-accent"
            />
          </label>
        </div>

        {/* Transparansi Acuan Nisab & Sumber Hitungan */}
        <div className="mt-3 rounded-2xl border border-pastel-sage-line bg-pastel-sage/25 p-3 text-[11px] leading-relaxed text-muted">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-ink">Transparansi Acuan Nisab</strong>
            <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-ink">
              <span>Harga emas/gr:</span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Harga emas per gram"
                value={goldPriceInput}
                onChange={(e) => setGoldPriceInput(e.target.value.replace(/[^\d]/g, ''))}
                className="w-24 rounded-lg border border-line bg-surface px-2 py-0.5 text-right text-[11px] font-bold text-ink"
              />
            </label>
          </div>
          <p className="mt-1 font-medium text-ink">{offer.nisabFormulaText}</p>
          <p className="mt-1 text-[10px] text-muted">{offer.sourceCitation}</p>
        </div>

        {/* Tombol aksi lembut & opsi lewati */}
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={busyMode !== null || effectiveAmount <= 0}
            onClick={() => void handleRecordNow()}
            className="tactile inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-xs font-bold text-accent-on disabled:opacity-50"
          >
            <MatIcon name="volunteer_activism" size={16} />
            <span>
              {busyMode === 'tx'
                ? 'Mencatat...'
                : `Catat Sekarang (${formatIdr(effectiveAmount)})`}
            </span>
          </button>

          <button
            type="button"
            disabled={busyMode !== null || effectiveAmount <= 0}
            onClick={() => void handleSaveAsSharingObligation()}
            className="tactile inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated disabled:opacity-50"
          >
            <MatIcon name="event_available" size={15} />
            <span>
              {busyMode === 'obligation'
                ? 'Menyimpan...'
                : 'Sisihkan ke Pos Berbagi Bulan Ini (Belum Dibayar)'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={onClose}
            className="min-h-[36px] w-full rounded-full text-xs font-semibold text-muted hover:text-ink"
          >
            Nanti saja, lewati
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
