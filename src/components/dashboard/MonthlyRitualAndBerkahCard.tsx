import { ModalPortal } from '../ui/ModalPortal';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatIdr, formatMonthLabel } from '../../lib/format';
import {
  DEFAULT_GOLD_PRICE_PER_GRAM_IDR,
  computeEmergencyFundTarget,
  computeZakatMaal,
  computeZakatPenghasilan,
} from '../../lib/berkahCalculator';
import {
  getRitualPromptsForPhase,
  loadMonthlyRitualNote,
  saveMonthlyRitualNote,
} from '../../lib/monthlyRitual';
import { MatIcon } from '../ui/StitchGraphics';

const MoneyDateModal = lazy(() =>
  import('../couple/MoneyDateModal').then((m) => ({ default: m.MoneyDateModal }))
);
const PaydayAllocatorModal = lazy(() =>
  import('../budgets/PaydayAllocatorModal').then((m) => ({ default: m.PaydayAllocatorModal }))
);

interface MonthlyRitualAndBerkahCardProps {
  monthIncomeIdr: number;
  monthExpenseIdr: number;
  totalLiquidBalanceIdr: number;
}

export function MonthlyRitualAndBerkahCard({
  monthIncomeIdr,
  monthExpenseIdr,
  totalLiquidBalanceIdr,
}: MonthlyRitualAndBerkahCardProps) {
  const { user, journey, monthKey, openQuickEntry, showToast } = useApp();
  const lifePhase = journey?.life_phase || 'NEWLYWED';
  const familyId = user?.family_id || 'local';
  const userId = user?.user_id || '';
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);
  const prompts = useMemo(() => getRitualPromptsForPhase(lifePhase), [lifePhase]);

  const [ritualOpen, setRitualOpen] = useState(false);
  const [moneyDateOpen, setMoneyDateOpen] = useState(false);
  const [paydayOpen, setPaydayOpen] = useState(false);
  const [berkahOpen, setBerkahOpen] = useState(false);
  const [berkahTab, setBerkahTab] = useState<'penghasilan' | 'maal' | 'darurat'>('penghasilan');

  // Ritual state
  const [gratitude, setGratitude] = useState('');
  const [adjustment, setAdjustment] = useState('');
  const [nextFocus, setNextFocus] = useState('');
  const [ritualSavedAt, setRitualSavedAt] = useState<string | null>(null);
  const [savingRitual, setSavingRitual] = useState(false);

  // Berkah calculator state
  const [goldPrice, setGoldPrice] = useState<number>(DEFAULT_GOLD_PRICE_PER_GRAM_IDR);
  const [monthlyIncome, setMonthlyIncome] = useState<number>(Math.max(0, Math.round(monthIncomeIdr)));
  const [otherIncome, setOtherIncome] = useState<number>(0);
  const [savingsInput, setSavingsInput] = useState<number>(Math.max(0, Math.round(totalLiquidBalanceIdr)));
  const [goldInvestInput, setGoldInvestInput] = useState<number>(0);
  const [debtInput, setDebtInput] = useState<number>(0);
  const [monthlyExpenseInput, setMonthlyExpenseInput] = useState<number>(Math.max(0, Math.round(monthExpenseIdr)));

  useEffect(() => {
    let active = true;
    void loadMonthlyRitualNote(familyId, monthKey, user?.storage_mode).then((note) => {
      if (!active) return;
      if (note) {
        setGratitude(note.gratitude_note);
        setAdjustment(note.adjustment_note);
        setNextFocus(note.next_focus_note);
        setRitualSavedAt(note.updated_at);
      } else {
        setGratitude('');
        setAdjustment('');
        setNextFocus('');
        setRitualSavedAt(null);
      }
    });
    return () => {
      active = false;
    };
  }, [familyId, monthKey, user?.storage_mode]);

  useEffect(() => {
    if (berkahOpen) {
      if (monthIncomeIdr > 0 && monthlyIncome === 0) setMonthlyIncome(Math.round(monthIncomeIdr));
      if (totalLiquidBalanceIdr > 0 && savingsInput === 0) setSavingsInput(Math.round(totalLiquidBalanceIdr));
      if (monthExpenseIdr > 0 && monthlyExpenseInput === 0) setMonthlyExpenseInput(Math.round(monthExpenseIdr));
    }
  }, [berkahOpen, monthIncomeIdr, totalLiquidBalanceIdr, monthExpenseIdr]);

  const zakatPenghasilan = useMemo(
    () =>
      computeZakatPenghasilan({
        monthlyIncomeIdr: monthlyIncome,
        otherMonthlyIncomeIdr: otherIncome,
        goldPricePerGramIdr: goldPrice,
      }),
    [monthlyIncome, otherIncome, goldPrice]
  );

  const zakatMaal = useMemo(
    () =>
      computeZakatMaal({
        totalSavingsAndCashIdr: savingsInput,
        goldOrInvestmentsIdr: goldInvestInput,
        shortTermDebtIdr: debtInput,
        goldPricePerGramIdr: goldPrice,
      }),
    [savingsInput, goldInvestInput, debtInput, goldPrice]
  );

  const emergencyTarget = useMemo(
    () => computeEmergencyFundTarget(monthlyExpenseInput, lifePhase),
    [monthlyExpenseInput, lifePhase]
  );

  const handleSaveRitual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRitual(true);
    try {
      const saved = await saveMonthlyRitualNote(
        familyId,
        userId,
        {
          month_key: monthKey,
          gratitude_note: gratitude.trim(),
          adjustment_note: adjustment.trim(),
          next_focus_note: nextFocus.trim(),
        },
        user?.storage_mode
      );
      setRitualSavedAt(saved.updated_at);
      setRitualOpen(false);
      showToast(`Catatan Ritual ${monthLabel} berhasil disimpan.`, 'success');
    } finally {
      setSavingRitual(false);
    }
  };

  const hasRitualDone = Boolean(ritualSavedAt && (gratitude.trim() || adjustment.trim() || nextFocus.trim()));

  return (
    <>
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Money Date / Refleksi Bulanan — Warm Blush Sanctuary */}
        <button
          type="button"
          onClick={() => (lifePhase === 'SINGLE' ? setRitualOpen(true) : setMoneyDateOpen(true))}
          className="tactile group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-pastel-blush-line/90 bg-gradient-to-br from-pastel-blush/55 via-surface to-pastel-peach/35 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 120 90"
            className="pointer-events-none absolute -bottom-2 -right-2 h-24 w-28 opacity-25"
            fill="none"
          >
            <circle cx="88" cy="64" r="34" fill="#AE421F" fillOpacity="0.24" />
            <path d="M72 56C72 48 80 44 86 50C92 44 100 48 100 56C100 66 86 75 86 75C86 75 72 66 72 56Z" fill="#8E4F57" fillOpacity="0.55" />
          </svg>
          <div className="relative z-10 flex items-start justify-between gap-2">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-xs ${
                hasRitualDone
                  ? 'bg-pastel-sage text-pastel-sage-ink'
                  : 'bg-pastel-blush text-pastel-blush-ink'
              }`}
            >
              <MatIcon name={hasRitualDone ? 'task_alt' : lifePhase === 'SINGLE' ? 'self_improvement' : 'favorite'} size={20} filled />
            </span>
            <span className="rounded-full bg-surface/85 px-2.5 py-0.5 text-[10px] font-extrabold text-pastel-blush-ink">
              {hasRitualDone ? 'Tercatat ✓' : 'Ritual Bulanan'}
            </span>
          </div>
          <div className="relative z-10 mt-3.5">
            <div className="text-sm font-extrabold tracking-tight text-ink">
              {lifePhase === 'SINGLE' ? prompts.title : 'Money Date (4 Langkah)'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {hasRitualDone
                ? `Refleksi ${monthLabel} sudah tersimpan rapi`
                : lifePhase === 'SINGLE'
                ? `Refleksi syukur & fokus tenang ${monthLabel}`
                : 'Syukur, ringkasan tenang, RAB, & 1 foto kenangan'}
            </p>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-pastel-blush-ink">
              <span>{hasRitualDone ? 'Lihat Catatan' : 'Mulai Sesi'}</span>
              <MatIcon name="arrow_forward" size={14} />
            </span>
          </div>
        </button>

        {/* Card 2: Alokasi Gaji 1 Layar — Calm Sky Ocean */}
        <button
          type="button"
          onClick={() => setPaydayOpen(true)}
          className="tactile group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-pastel-sky-line/90 bg-gradient-to-br from-pastel-sky/55 via-surface to-pastel-lavender/30 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 120 90"
            className="pointer-events-none absolute -bottom-2 -right-2 h-24 w-28 opacity-25"
            fill="none"
          >
            <circle cx="86" cy="60" r="28" stroke="#215F9A" strokeWidth="10" strokeDasharray="58 24 38 60" strokeOpacity="0.45" />
            <circle cx="86" cy="60" r="12" fill="#215F9A" fillOpacity="0.18" />
          </svg>
          <div className="relative z-10 flex items-start justify-between gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-pastel-sky text-pastel-sky-ink shadow-xs">
              <MatIcon name="pie_chart" size={20} filled />
            </span>
            <span className="rounded-full bg-surface/85 px-2.5 py-0.5 text-[10px] font-extrabold text-pastel-sky-ink">
              Pos Gajian
            </span>
          </div>
          <div className="relative z-10 mt-3.5">
            <div className="text-sm font-extrabold tracking-tight text-ink">Alokasi Gaji (1 Layar)</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Bagi pos zakat, tagihan, dana darurat, kebutuhan rumah, &amp; ruang pribadi secara seimbang.
            </p>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-pastel-sky-ink">
              <span>Atur Pembagian</span>
              <MatIcon name="arrow_forward" size={14} />
            </span>
          </div>
        </button>

        {/* Card 3: Zakat & Dana Darurat — Botanical Sage Sanctuary */}
        <button
          type="button"
          onClick={() => setBerkahOpen(true)}
          className="tactile group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-pastel-sage-line/90 bg-gradient-to-br from-pastel-sage/55 via-surface to-pastel-butter/30 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md sm:col-span-2 lg:col-span-1"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 120 90"
            className="pointer-events-none absolute -bottom-2 -right-2 h-24 w-28 opacity-25"
            fill="none"
          >
            <path d="M58 82C60 52 84 36 108 34C106 62 88 80 58 82Z" fill="#2E7D5B" fillOpacity="0.45" />
            <path d="M62 78C74 64 86 52 102 42" stroke="#2E7D5B" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.65" />
          </svg>
          <div className="relative z-10 flex items-start justify-between gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-pastel-sage text-pastel-sage-ink shadow-xs">
              <MatIcon name="volunteer_activism" size={20} filled />
            </span>
            <span className="rounded-full bg-surface/85 px-2.5 py-0.5 text-[10px] font-extrabold text-pastel-sage-ink">
              Berkah &amp; Aman
            </span>
          </div>
          <div className="relative z-10 mt-3.5">
            <div className="text-sm font-extrabold tracking-tight text-ink">
              Zakat &amp; Dana Darurat
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Kalkulator zakat 2,5% &amp; target jaring pengaman {emergencyTarget.multiplierMonths}× pengeluaran bulanan.
            </p>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-pastel-sage-ink">
              <span>Hitung Sekarang</span>
              <MatIcon name="arrow_forward" size={14} />
            </span>
          </div>
        </button>
      </section>

      {moneyDateOpen && (
        <Suspense fallback={null}>
          <MoneyDateModal
            open={moneyDateOpen}
            monthIncomeIdr={monthIncomeIdr}
            monthExpenseIdr={monthExpenseIdr}
            totalLiquidBalanceIdr={totalLiquidBalanceIdr}
            onClose={() => setMoneyDateOpen(false)}
          />
        </Suspense>
      )}

      {paydayOpen && (
        <Suspense fallback={null}>
          <PaydayAllocatorModal
            open={paydayOpen}
            defaultSalaryIdr={monthIncomeIdr}
            onClose={() => setPaydayOpen(false)}
          />
        </Suspense>
      )}

      {/* Modal 1: Ritual 10 Menit Bulanan */}
      {ritualOpen && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={prompts.title}
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
          onClick={() => setRitualOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-line bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  {monthLabel}
                </p>
                <h3 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
                  {prompts.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{prompts.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setRitualOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
              >
                <MatIcon name="close" size={18} />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveRitual(e)} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">{prompts.gratitudeLabel}</label>
                <textarea
                  rows={2}
                  value={gratitude}
                  onChange={(e) => setGratitude(e.target.value)}
                  placeholder={prompts.gratitudePlaceholder}
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">{prompts.adjustmentLabel}</label>
                <textarea
                  rows={2}
                  value={adjustment}
                  onChange={(e) => setAdjustment(e.target.value)}
                  placeholder={prompts.adjustmentPlaceholder}
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">{prompts.focusLabel}</label>
                <textarea
                  rows={2}
                  value={nextFocus}
                  onChange={(e) => setNextFocus(e.target.value)}
                  placeholder={prompts.focusPlaceholder}
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRitualOpen(false)}
                  className="h-10 rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={savingRitual}
                  className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-6 text-xs font-semibold text-accent-on disabled:opacity-50"
                >
                  <MatIcon name="check" size={16} />
                  <span>{savingRitual ? 'Menyimpan...' : 'Simpan Refleksi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Modal 2: Kalkulator Zakat & Dana Darurat */}
      {berkahOpen && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kalkulator Zakat dan Dana Darurat"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
          onClick={() => setBerkahOpen(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-pastel-sage-ink">
                  Keuangan Berkah &amp; Tenang
                </p>
                <h3 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
                  Kalkulator Zakat &amp; Dana Darurat
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBerkahOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
              >
                <MatIcon name="close" size={18} />
              </button>
            </div>

            <div className="mt-4 flex gap-1.5 rounded-xl bg-elevated p-1">
              {(
                [
                  { id: 'penghasilan', label: 'Zakat Penghasilan' },
                  { id: 'maal', label: 'Zakat Maal' },
                  { id: 'darurat', label: 'Dana Darurat' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBerkahTab(item.id)}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                    berkahTab === item.id
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {berkahTab !== 'darurat' && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-canvas px-3.5 py-2.5 text-xs">
                <span className="text-muted">Acuan harga emas / gram (Rp)</span>
                <input
                  type="number"
                  min={100000}
                  step={10000}
                  value={goldPrice}
                  onChange={(e) => setGoldPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-32 rounded-lg border border-line bg-surface px-2.5 py-1 text-right font-semibold tabular-nums text-ink focus:border-accent"
                />
              </div>
            )}

            {berkahTab === 'penghasilan' && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    <span>Penghasilan bulanan (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(Math.max(0, Number(e.target.value) || 0))}
                      className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    <span>Bonus / pemasukan lain (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={otherIncome}
                      onChange={(e) => setOtherIncome(Math.max(0, Number(e.target.value) || 0))}
                      className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                    />
                  </label>
                </div>

                <div className="rounded-2xl border border-line bg-canvas p-4">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>Nisab bulanan (85gr / 12)</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatIdr(zakatPenghasilan.monthlyNisabIdr)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-ink">
                      {zakatPenghasilan.isWajib ? 'Zakat Penghasilan (2,5%)' : 'Belum mencapai nisab'}
                    </span>
                    <span className="text-xl font-bold tabular-nums text-income">
                      {formatIdr(zakatPenghasilan.monthlyZakatIdr)}
                    </span>
                  </div>
                  {!zakatPenghasilan.isWajib && (
                    <p className="mt-1.5 text-[11px] text-muted">
                      Belum wajib zakat penghasilan, namun selalu indah untuk menyisihkan sedekah semampunya.
                    </p>
                  )}
                </div>
              </div>
            )}

            {berkahTab === 'maal' && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    <span>Tabungan &amp; kas mengendap 1 th (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={savingsInput}
                      onChange={(e) => setSavingsInput(Math.max(0, Number(e.target.value) || 0))}
                      className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    <span>Emas / investasi cair (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={goldInvestInput}
                      onChange={(e) => setGoldInvestInput(Math.max(0, Number(e.target.value) || 0))}
                      className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-xs text-muted">
                  <span>Utang jatuh tempo jangka pendek (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={debtInput}
                    onChange={(e) => setDebtInput(Math.max(0, Number(e.target.value) || 0))}
                    className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                  />
                </label>

                <div className="rounded-2xl border border-line bg-canvas p-4">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>Nisab tahunan (85gr emas)</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatIdr(zakatMaal.yearlyNisabIdr)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-ink">
                      {zakatMaal.isWajib ? 'Zakat Maal Tahunan (2,5%)' : 'Belum mencapai nisab'}
                    </span>
                    <span className="text-xl font-bold tabular-nums text-income">
                      {formatIdr(zakatMaal.yearlyZakatIdr)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {berkahTab === 'darurat' && (
              <div className="mt-4 space-y-3">
                <label className="flex flex-col gap-1 text-xs text-muted">
                  <span>Rata-rata pengeluaran wajib bulanan (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={monthlyExpenseInput}
                    onChange={(e) => setMonthlyExpenseInput(Math.max(0, Number(e.target.value) || 0))}
                    className="h-11 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
                  />
                </label>

                <div className="rounded-2xl border border-line bg-canvas p-4">
                  <div className="text-xs font-semibold text-accent">{emergencyTarget.label}</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-ink">
                    {formatIdr(emergencyTarget.targetAmountIdr)}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    {emergencyTarget.rationale}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setBerkahOpen(false)}
                className="h-10 rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setBerkahOpen(false);
                  openQuickEntry({ txType: 'EXPENSE' });
                }}
                className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on"
              >
                <MatIcon name="edit_note" size={16} />
                <span>Catat Zakat / Sedekah</span>
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
}
