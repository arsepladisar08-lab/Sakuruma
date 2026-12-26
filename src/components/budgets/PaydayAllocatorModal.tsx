import { ModalPortal } from '../ui/ModalPortal';
import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatMonthLabel, newIdempotencyKey } from '../../lib/format';
import {
  DEFAULT_PAYDAY_PERCENTS,
  buildPaydayObligationPayloads,
  computePaydayAllocation,
  type PaydayBucketId,
  type PaydayPercentMap,
} from '../../lib/paydayAllocator';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';

interface PaydayAllocatorModalProps {
  open: boolean;
  defaultSalaryIdr?: number;
  onClose: () => void;
  onApplied?: () => void;
}

const BUCKET_TONE: Record<string, string> = {
  sage: 'bg-pastel-sage text-pastel-sage-ink',
  butter: 'bg-pastel-butter text-pastel-butter-ink',
  sky: 'bg-pastel-sky text-pastel-sky-ink',
  peach: 'bg-pastel-peach text-pastel-peach-ink',
  lavender: 'bg-pastel-lavender text-pastel-lavender-ink',
};

const QUICK_SALARIES = [5_000_000, 8_000_000, 12_000_000, 20_000_000];

/**
 * TAHAP 10.4 — Satu Layar Alokasi Gaji:
 * Membagi pemasukan dalam 1 layar tenang ke 5 pos:
 * Zakat/Sedekah, Tagihan, Dana Darurat/Tujuan, Rumah, dan Jatah Pribadi.
 * Pos kewajiban langsung tersimpan ke skema obligation.upsert (TAHAP 2.1)
 * sehingga bekerja seragam di mode Trial & Sheets dan langsung memperbarui Uang Aman.
 */
export function PaydayAllocatorModal({
  open,
  defaultSalaryIdr = 0,
  onClose,
  onApplied,
}: PaydayAllocatorModalProps) {
  const { monthKey, triggerRefresh, showToast } = useApp();
  const [salaryRaw, setSalaryRaw] = useState<string>(() =>
    defaultSalaryIdr > 0 ? String(Math.round(defaultSalaryIdr)) : '8000000'
  );
  const [percents, setPercents] = useState<PaydayPercentMap>({ ...DEFAULT_PAYDAY_PERCENTS });
  const [saving, setSaving] = useState(false);

  const salaryIdr = useMemo(() => {
    const clean = Number(salaryRaw.replace(/[^\d]/g, '') || 0);
    return Number.isFinite(clean) ? Math.max(0, Math.round(clean)) : 0;
  }, [salaryRaw]);

  const allocation = useMemo(
    () => computePaydayAllocation(salaryIdr, percents),
    [salaryIdr, percents]
  );

  if (!open) return null;

  const monthLabel = formatMonthLabel(monthKey);

  const handlePercentChange = (id: PaydayBucketId, nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setPercents((prev) => ({ ...prev, [id]: clamped }));
  };

  const handleResetDefault = () => {
    setPercents({ ...DEFAULT_PAYDAY_PERCENTS });
  };

  const handleApplyObligations = async () => {
    if (salaryIdr <= 0) {
      showToast('Masukkan nominal gaji atau pemasukan terlebih dahulu.', 'info');
      return;
    }
    const payloads = buildPaydayObligationPayloads(monthKey, allocation);
    if (payloads.length === 0) {
      showToast('Setidaknya satu pos kewajiban perlu bernilai lebih dari 0%.', 'info');
      return;
    }
    setSaving(true);
    try {
      let savedCount = 0;
      for (const payload of payloads) {
        const res = await callGas('obligation.upsert', payload, {
          idempotencyKey: newIdempotencyKey(),
        });
        if (isGasSuccess(res)) savedCount += 1;
      }
      if (savedCount > 0) {
        showToast(
          `${savedCount} pos kewajiban dari Alokasi Gaji ${monthLabel} tersimpan & otomatis menyinkronkan Uang Aman.`,
          'success'
        );
        triggerRefresh();
        onApplied?.();
        onClose();
      } else {
        showToast('Belum bisa menyimpan alokasi saat ini. Coba beberapa saat lagi.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payday-allocator-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-4 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Satu Layar · {monthLabel}
            </p>
            <h3 id="payday-allocator-title" className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              Alokasi Gaji Bulanan
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Bagi pemasukan ke 5 pos utama sekaligus agar uang aman harian langsung terasa tenang.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Alokasi Gaji"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        {/* Input Gaji */}
        <div className="mt-4 rounded-2xl border border-line bg-canvas p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="payday-salary-input" className="text-xs font-semibold text-ink">
              Total Gaji / Pemasukan Bulan Ini
            </label>
            <button
              type="button"
              onClick={handleResetDefault}
              className="text-[11px] font-semibold text-accent hover:underline"
            >
              Reset ke porsi standar (5/25/20/35/15)
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 focus-within:border-accent">
            <span className="text-xs font-medium text-muted/70">Rp</span>
            <input
              id="payday-salary-input"
              type="text"
              inputMode="numeric"
              value={salaryIdr > 0 ? salaryIdr.toLocaleString('id-ID') : ''}
              onChange={(e) => setSalaryRaw(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="8.000.000"
              className="w-full bg-transparent text-lg font-bold tabular-nums text-ink outline-none"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_SALARIES.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setSalaryRaw(String(amt))}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium tabular-nums text-muted hover:border-accent/40 hover:text-ink"
              >
                {amt / 1_000_000} jt
              </button>
            ))}
          </div>
        </div>

        {/* 5 Pos Alokasi */}
        <div className="mt-4 space-y-2.5">
          {allocation.rows.map(({ bucket, percent, amountIdr }) => (
            <div
              key={bucket.id}
              className="rounded-2xl border border-line/80 bg-canvas/60 px-3.5 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      BUCKET_TONE[bucket.tone] || 'bg-elevated text-ink'
                    }`}
                  >
                    <MatIcon name={bucket.icon} size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-ink">{bucket.label}</div>
                    <div className="truncate text-[11px] text-muted">{bucket.subtitle}</div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <MoneyText amount={amountIdr} className="text-sm font-bold text-ink" />
                  <div className="text-[11px] font-semibold tabular-nums text-accent">{percent}%</div>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={70}
                  step={1}
                  aria-label={`Persentase ${bucket.label}`}
                  value={percent}
                  onChange={(e) => handlePercentChange(bucket.id, Number(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer accent-[var(--accent-primary)]"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`Angka persen ${bucket.label}`}
                  value={percent}
                  onChange={(e) => handlePercentChange(bucket.id, Number(e.target.value || 0))}
                  className="w-14 rounded-lg border border-line bg-surface px-2 py-1 text-right text-xs font-semibold tabular-nums text-ink"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Total & Peringatan Lembut */}
        <div
          className={`mt-4 rounded-2xl border px-3.5 py-3 text-xs ${
            allocation.isExactHundred
              ? 'border-pastel-sage-line bg-pastel-sage/45 text-pastel-sage-ink'
              : 'border-pastel-butter-line bg-pastel-butter/60 text-pastel-butter-ink'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
            <span>Total Porsi: {allocation.totalPercent}%</span>
            <MoneyText amount={allocation.allocatedTotalIdr} className="font-bold" />
          </div>
          {!allocation.isExactHundred && (
            <p className="mt-1 text-[11px] leading-relaxed">
              {allocation.totalPercent < 100
                ? `Masih ada ${100 - allocation.totalPercent}% yang belum dialokasikan. Tidak apa-apa, bisa dibiarkan sebagai cadangan bebas atau geser salah satu pos.`
                : `Total melebihi 100% sebesar ${allocation.totalPercent - 100}%. Pelankan salah satu pos agar pas dengan penghasilan bulan ini.`}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted">
            Pos Zakat/Sedekah, Tagihan, &amp; Dana Darurat akan otomatis masuk Kewajiban bulan ini.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={saving || salaryIdr <= 0 || allocation.totalPercent > 100}
              onClick={() => void handleApplyObligations()}
              className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on disabled:opacity-50"
            >
              <MatIcon name="check_circle" size={16} />
              <span>{saving ? 'Menyimpan...' : 'Terapkan ke Bulan Ini'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
