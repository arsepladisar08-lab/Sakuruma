import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr } from '../../lib/format';
import {
  computeSinkingFundPlan,
  summarizeUnpaidObligations,
} from '../../lib/obligationsAndSinkingFund';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';
import type { ObligationKind, ObligationRecord } from '../../types/contract';

interface ObligationsAndSinkingFundPanelProps {
  monthKey: string;
  onChanged?: () => void;
}

const KIND_META: Record<ObligationKind, { label: string; icon: string; badge: string }> = {
  BILL: {
    label: 'Tagihan',
    icon: 'receipt_long',
    badge: 'bg-pastel-peach text-pastel-peach-ink',
  },
  GOAL_DEPOSIT: {
    label: 'Setoran Target',
    icon: 'savings',
    badge: 'bg-pastel-sky text-pastel-sky-ink',
  },
  SHARING: {
    label: 'Pos Berbagi',
    icon: 'volunteer_activism',
    badge: 'bg-pastel-sage text-pastel-sage-ink',
  },
};

function defaultNextYearDateIso(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 12);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(Math.min(28, d.getDate())).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ObligationsAndSinkingFundPanel({
  monthKey,
  onChanged,
}: ObligationsAndSinkingFundPanelProps) {
  const { refreshTick, triggerRefresh, showToast, setActiveTab } = useApp();
  const [obligations, setObligations] = useState<ObligationRecord[]>(() => {
    const cached = getCachedGas<{ obligations: ObligationRecord[] }>('obligation.list', {
      month_key: monthKey,
    });
    return cached?.obligations ?? [];
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formMode, setFormMode] = useState<'none' | 'obligation' | 'sinking'>('none');

  // Form kewajiban biasa (Tagihan / Setoran Target / Pos Berbagi)
  const [kind, setKind] = useState<ObligationKind>('BILL');
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [dueDay, setDueDay] = useState('10');
  const [includedInBudget, setIncludedInBudget] = useState(true);

  // Form Sinking Fund biaya tahunan
  const [sfTitle, setSfTitle] = useState('');
  const [sfTargetInput, setSfTargetInput] = useState('6000000');
  const [sfSavedInput, setSfSavedInput] = useState('0');
  const [sfTargetDate, setSfTargetDate] = useState(defaultNextYearDateIso);
  const [sfDueDay, setSfDueDay] = useState('25');

  const loadObligations = async () => {
    setLoading(true);
    const res = await callGas<{ obligations: ObligationRecord[] }>('obligation.list', {
      month_key: monthKey,
    });
    setLoading(false);
    if (isGasSuccess(res) && res.data?.obligations) {
      setObligations(res.data.obligations);
    }
  };

  useEffect(() => {
    void loadObligations();
  }, [monthKey, refreshTick]);

  const summary = useMemo(
    () => summarizeUnpaidObligations(obligations, monthKey),
    [obligations, monthKey]
  );

  const sinkingPreview = useMemo(() => {
    const targetAmt = Math.max(0, Math.round(Number(sfTargetInput.replace(/\D/g, '') || 0)));
    const savedAmt = Math.max(0, Math.round(Number(sfSavedInput.replace(/\D/g, '') || 0)));
    return computeSinkingFundPlan({
      title: sfTitle || 'Dana Tahunan',
      targetAmount: targetAmt,
      savedAmount: savedAmt,
      targetDateIso: sfTargetDate,
      dueDay: Number(sfDueDay) || 25,
    });
  }, [sfTitle, sfTargetInput, sfSavedInput, sfTargetDate, sfDueDay]);

  const handleSaveObligation = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Math.round(Number(amountInput.replace(/\D/g, '') || 0)));
    if (!title.trim() || amount <= 0) {
      showToast('Isi nama dan nominal kewajiban terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    const res = await callGas('obligation.upsert', {
      kind,
      title: title.trim(),
      amount,
      due_day: Math.min(31, Math.max(1, Number(dueDay) || 1)),
      month_key: monthKey,
      included_in_budget: includedInBudget,
      is_paid: false,
    });
    setSaving(false);
    if (isGasSuccess(res)) {
      setTitle('');
      setAmountInput('');
      setFormMode('none');
      showToast('Kewajiban bulanan tersimpan & terhubung ke Uang Aman.', 'success');
      triggerRefresh();
      onChanged?.();
      void loadObligations();
    } else {
      showToast(res.message || 'Gagal menyimpan kewajiban.', 'error');
    }
  };

  const handleSaveSinkingFund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sfTitle.trim() || sinkingPreview.monthlyContribution <= 0) {
      showToast('Isi nama biaya tahunan dan target nominal terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    const res = await callGas('obligation.upsert', {
      kind: 'GOAL_DEPOSIT',
      title: `Dana Tahunan: ${sfTitle.trim()}`,
      amount: sinkingPreview.monthlyContribution,
      due_day: sinkingPreview.dueDay,
      month_key: monthKey,
      included_in_budget: true,
      is_paid: false,
      is_sinking_fund: true,
      sinking_target_amount: sinkingPreview.targetAmount,
      sinking_target_date: sinkingPreview.targetDateIso,
      note: `Target ${formatIdr(sinkingPreview.targetAmount)} dalam ${sinkingPreview.monthsRemaining} bulan`,
    });
    setSaving(false);
    if (isGasSuccess(res)) {
      setSfTitle('');
      setFormMode('none');
      showToast(
        `Sinking fund tersimpan (~${formatIdr(sinkingPreview.monthlyContribution)}/bln) dan masuk Kalender Keluarga.`,
        'success'
      );
      triggerRefresh();
      onChanged?.();
      void loadObligations();
    } else {
      showToast(res.message || 'Gagal menyimpan sinking fund.', 'error');
    }
  };

  const handleTogglePaid = async (item: ObligationRecord) => {
    const nextPaid = !item.is_paid;
    const res = await callGas('obligation.toggle_paid', {
      obligation_id: item.obligation_id,
      is_paid: nextPaid,
    });
    if (isGasSuccess(res)) {
      showToast(nextPaid ? `"${item.title}" ditandai lunas.` : `"${item.title}" kembali belum lunas.`, 'success');
      triggerRefresh();
      onChanged?.();
      void loadObligations();
    } else {
      showToast(res.message || 'Gagal memperbarui status.', 'error');
    }
  };

  const handleDelete = async (item: ObligationRecord) => {
    const res = await callGas('obligation.delete', { obligation_id: item.obligation_id });
    if (isGasSuccess(res)) {
      showToast(`"${item.title}" dihapus.`, 'info');
      triggerRefresh();
      onChanged?.();
      void loadObligations();
    } else {
      showToast(res.message || 'Gagal menghapus kewajiban.', 'error');
    }
  };

  return (
    <section className="card-surface rounded-3xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
            <MatIcon name="event_available" size={17} className="text-accent" />
            <span>Tagihan, Setoran Target, Pos Berbagi &amp; Dana Tahunan</span>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            Kewajiban yang belum lunas otomatis disisihkan dari <strong>Uang Aman</strong> dan muncul di{' '}
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className="font-semibold text-accent hover:underline"
            >
              Kalender Keluarga
            </button>
            .
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFormMode((m) => (m === 'obligation' ? 'none' : 'obligation'))}
            className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-on"
          >
            <MatIcon name="add" size={15} />
            <span>Tambah Kewajiban</span>
          </button>
          <button
            type="button"
            onClick={() => setFormMode((m) => (m === 'sinking' ? 'none' : 'sinking'))}
            className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:border-accent"
          >
            <MatIcon name="calendar_clock" size={15} className="text-accent" />
            <span>Sinking Fund Tahunan</span>
          </button>
        </div>
      </div>

      {/* Ringkasan 3 pos kewajiban belum lunas */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-line bg-canvas/80 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">Belum Dibayar</div>
          <MoneyText amount={summary.unpaidTotal} className="mt-0.5 block text-sm font-extrabold text-ink" />
          <div className="text-[10px] text-muted">{summary.unpaidCount} pos aktif</div>
        </div>
        <div className="rounded-2xl border border-pastel-peach-line bg-pastel-peach/30 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-pastel-peach-ink">Tagihan</div>
          <MoneyText amount={summary.unpaidBills} className="mt-0.5 block text-sm font-extrabold text-ink" />
        </div>
        <div className="rounded-2xl border border-pastel-sky-line bg-pastel-sky/30 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-pastel-sky-ink">Setoran &amp; Sinking</div>
          <MoneyText amount={summary.unpaidGoalDeposits} className="mt-0.5 block text-sm font-extrabold text-ink" />
        </div>
        <div className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/30 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-pastel-sage-ink">Pos Berbagi</div>
          <MoneyText amount={summary.unpaidSharing} className="mt-0.5 block text-sm font-extrabold text-ink" />
        </div>
      </div>

      {/* Form Tambah Kewajiban Biasa */}
      {formMode === 'obligation' && (
        <form
          onSubmit={(e) => void handleSaveObligation(e)}
          className="mt-4 space-y-3 rounded-2xl border border-line bg-canvas p-4"
        >
          <div className="flex flex-wrap gap-1.5">
            {(['BILL', 'GOAL_DEPOSIT', 'SHARING'] as ObligationKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  kind === k ? 'bg-accent text-accent-on' : 'bg-surface text-muted hover:text-ink'
                }`}
              >
                {KIND_META[k].label}
              </button>
            ))}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Listrik PLN / Zakat / Tabungan"
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
              required
            />
            <input
              type="text"
              inputMode="numeric"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="Nominal (Rp)"
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
              required
            />
            <input
              type="number"
              min={1}
              max={31}
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              placeholder="Jatuh tempo tgl (1-31)"
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={includedInBudget}
              onChange={(e) => setIncludedInBudget(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Nominal ini masih terhitung di dalam anggaran bulanan (kurangi juga dari dasar Uang Aman)</span>
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormMode('none')}
              className="min-h-[38px] rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="tactile min-h-[38px] rounded-full bg-accent px-5 text-xs font-bold text-accent-on disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kewajiban'}
            </button>
          </div>
        </form>
      )}

      {/* Form Sinking Fund Otomatis Biaya Tahunan */}
      {formMode === 'sinking' && (
        <form
          onSubmit={(e) => void handleSaveSinkingFund(e)}
          className="mt-4 space-y-3 rounded-2xl border border-pastel-sky-line bg-pastel-sky/25 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Kalkulator Sinking Fund Biaya Tahunan</span>
            <span className="text-[11px] font-semibold text-pastel-sky-ink">Terhubung ke Kalender</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={sfTitle}
              onChange={(e) => setSfTitle(e.target.value)}
              placeholder="Contoh: Pajak Mobil / Kurban / Daftar Ulang Sekolah"
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
              required
            />
            <input
              type="text"
              inputMode="numeric"
              value={sfTargetInput}
              onChange={(e) => setSfTargetInput(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="Target biaya (contoh: 6000000)"
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
              required
            />
            <label className="flex flex-col gap-1 text-[11px] font-medium text-muted">
              <span>Tanggal target biaya</span>
              <input
                type="date"
                value={sfTargetDate}
                onChange={(e) => setSfTargetDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
                required
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-muted">
                <span>Sudah terkumpul (Rp)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={sfSavedInput}
                  onChange={(e) => setSfSavedInput(e.target.value.replace(/[^\d]/g, ''))}
                  className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-muted">
                <span>Tgl setor rutin</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={sfDueDay}
                  onChange={(e) => setSfDueDay(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink focus:border-accent"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface/90 p-3 text-xs text-ink">
            Setoran otomatis:{' '}
            <strong className="text-accent">~{formatIdr(sinkingPreview.monthlyContribution)} / bulan</strong>{' '}
            <span className="text-muted">
              ({formatIdr(sinkingPreview.remainingAmount)} ÷ {sinkingPreview.monthsRemaining} bulan, jatuh tempo tiap
              tanggal {sinkingPreview.dueDay}).
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormMode('none')}
              className="min-h-[38px] rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="tactile min-h-[38px] rounded-full bg-accent px-5 text-xs font-bold text-accent-on disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Aktifkan Sinking Fund'}
            </button>
          </div>
        </form>
      )}

      {/* Daftar Kewajiban Bulan Ini */}
      <div className="mt-4 space-y-2">
        {loading && obligations.length === 0 ? (
          <div className="h-14 animate-pulse rounded-2xl bg-elevated/60" />
        ) : obligations.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-canvas/60 px-4 py-5 text-center text-xs text-muted">
            Belum ada tagihan, setoran target, atau pos berbagi tercatat untuk bulan ini. Tambahkan agar{' '}
            <strong className="text-ink">Uang Aman</strong> lebih jujur dan tenang.
          </div>
        ) : (
          obligations.map((item) => {
            const meta = KIND_META[item.kind];
            return (
              <div
                key={item.obligation_id}
                className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                  item.is_paid
                    ? 'border-line/70 bg-canvas/50 opacity-75'
                    : 'border-line bg-canvas/90'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleTogglePaid(item)}
                    aria-label={item.is_paid ? 'Batalkan status lunas' : 'Tandai lunas'}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      item.is_paid
                        ? 'border-income bg-income text-white'
                        : 'border-line bg-surface text-muted hover:border-accent'
                    }`}
                  >
                    <MatIcon name={item.is_paid ? 'check' : 'radio_button_unchecked'} size={15} />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`truncate text-xs font-bold ${
                          item.is_paid ? 'text-muted line-through' : 'text-ink'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.badge}`}>
                        {item.is_sinking_fund ? 'Sinking Fund' : meta.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">
                      Jatuh tempo tgl {item.due_day}
                      {item.is_sinking_fund && item.sinking_target_date
                        ? ` · Target ${item.sinking_target_date}`
                        : ''}
                      {item.included_in_budget ? ' · Masuk anggaran' : ' · Di luar anggaran'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <MoneyText
                    amount={item.amount}
                    className={`text-xs font-extrabold ${item.is_paid ? 'text-muted' : 'text-ink'}`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    aria-label={`Hapus ${item.title}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                  >
                    <MatIcon name="delete_outline" size={16} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
