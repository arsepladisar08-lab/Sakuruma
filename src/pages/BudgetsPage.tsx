import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatMonthLabel, formatShortDate, shiftMonthKey } from '../lib/format';
import {
  formatMonthNameOnly,
  getCategoryMeta,
  getDailyAverage,
  getGoalVisual,
  getToneClasses,
} from '../lib/stitchHelpers';
import { buildCategoryDonutSegments } from '../lib/chartData';
import { buildBudgetCalendarMonth, getDefaultSelectedDay } from '../lib/budgetCalendar';
import type { AppConfigData, DashboardSummaryData, ObligationRecord, TransactionRecord } from '../types/contract';
import { BudgetPlanRabPanel } from '../components/budgets/BudgetPlanRabPanel';
import { ObligationsAndSinkingFundPanel } from '../components/budgets/ObligationsAndSinkingFundPanel';
import { BudgetsUangAmanBanner } from '../components/budgets/BudgetsUangAmanBanner';
import {
  buildObligationPayloadFromRabItem,
  loadBudgetPlan,
  saveBudgetPlan,
  type BudgetPlanGroup,
  type BudgetPlanItem,
  type BudgetPlanState,
} from '../lib/budgetPlanStore';
import { MoneyText } from '../components/ui/MoneyText';
import { MatIcon, SectionHeaderBadge } from '../components/ui/StitchGraphics';
import { CategoryDonutChart } from '../components/charts/LazyFinanceCharts';
import {
  EASE_PREMIUM,
  SPRING_SNAPPY,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import {
  AnimatedMoneyText,
  MaskedSlideUpText,
  RiseSquiggle,
  TypewriterText,
} from '../components/ui/TextEffects';

const WEEKDAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export default function BudgetsPage() {
  const {
    user,
    monthKey,
    setMonthKey,
    maskAmounts,
    budgetsSubTab,
    setBudgetsSubTab,
    setActiveTab,
    openQuickEntry,
    refreshTick,
    triggerRefresh,
    showToast,
  } = useApp();

  const [summary, setSummary] = useState<DashboardSummaryData | null>(() =>
    getCachedGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey })
  );
  const [txs, setTxs] = useState<TransactionRecord[]>(() => {
    const c = getCachedGas<{ transactions: TransactionRecord[] }>('tx.list', {
      month_key: monthKey,
      include_archived: false,
    });
    return c?.transactions || [];
  });
  const [loading, setLoading] = useState(
    () => !getCachedGas('dashboard.summary', { month_key: monthKey })
  );
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [config, setConfig] = useState<AppConfigData | null>(() =>
    getCachedGas<AppConfigData>('config.get')
  );
  const [addBudgetOpen, setAddBudgetOpen] = useState(false);
  const [newBudgetCat, setNewBudgetCat] = useState('');
  const [newBudgetLimit, setNewBudgetLimit] = useState('');
  const [budgetPlan, setBudgetPlan] = useState<BudgetPlanState>(() =>
    loadBudgetPlan(user?.family_id)
  );
  const [obligations, setObligations] = useState<ObligationRecord[]>(() => {
    const c = getCachedGas<{ obligations: ObligationRecord[] }>('obligation.list', {
      month_key: monthKey,
    });
    return c?.obligations || [];
  });

  const load = async () => {
    const cached = getCachedGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey });
    if (cached) {
      setSummary(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const [sumRes, txRes, cfgRes, obRes] = await Promise.all([
      callGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey }),
      callGas<{ transactions: TransactionRecord[] }>('tx.list', {
        month_key: monthKey,
        include_archived: false,
      }),
      callGas<AppConfigData>('config.get'),
      callGas<{ obligations: ObligationRecord[] }>('obligation.list', { month_key: monthKey }),
    ]);
    setLoading(false);
    if (isGasSuccess(sumRes) && sumRes.data) setSummary(sumRes.data);
    if (isGasSuccess(txRes) && txRes.data?.transactions) setTxs(txRes.data.transactions);
    if (isGasSuccess(cfgRes) && cfgRes.data) setConfig(cfgRes.data);
    if (isGasSuccess(obRes) && obRes.data?.obligations) setObligations(obRes.data.obligations);
  };

  useEffect(() => {
    void load();
  }, [monthKey, refreshTick]);

  const handleSaveLimit = async (categoryKey: string) => {
    const val = Math.max(0, Math.round(Number(limitInput.replace(/\D/g, '') || 0)));
    setSaving(true);
    const res = await callGas('config.upsert_budget', {
      category_key: categoryKey,
      month_key: monthKey,
      monthly_limit: val,
    });
    setSaving(false);
    if (isGasSuccess(res)) {
      showToast('Batas anggaran bulanan diperbarui.', 'success');
      setEditingKey(null);
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal memperbarui anggaran.', 'error');
    }
  };

  useEffect(() => {
    saveBudgetPlan(budgetPlan, user?.family_id);
  }, [budgetPlan, user?.family_id]);

  const expenseCategories = useMemo(
    () => (config?.categories || []).filter((c) => c.kind === 'EXPENSE' && c.is_active !== false),
    [config]
  );

  const handleOpenAddBudget = () => {
    const existingKeys = new Set((summary?.budgets || []).map((b) => b.category_key));
    const firstMissing = expenseCategories.find((c) => !existingKeys.has(c.category_key));
    setNewBudgetCat(firstMissing?.category_key || expenseCategories[0]?.category_key || '');
    setNewBudgetLimit('');
    setAddBudgetOpen(true);
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Math.round(Number(newBudgetLimit.replace(/\D/g, '') || 0)));
    if (!newBudgetCat) {
      showToast('Pilih kategori pos anggaran terlebih dahulu.', 'error');
      return;
    }
    if (val <= 0) {
      showToast('Nominal batas anggaran harus lebih dari Rp 0.', 'error');
      return;
    }
    setSaving(true);
    const res = await callGas('config.upsert_budget', {
      category_key: newBudgetCat,
      month_key: monthKey,
      monthly_limit: val,
    });
    setSaving(false);
    if (isGasSuccess(res)) {
      showToast('Pos anggaran bulanan berhasil ditambahkan.', 'success');
      setAddBudgetOpen(false);
      setNewBudgetLimit('');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menambahkan pos anggaran.', 'error');
    }
  };

  const handleApplyRabGroupToBudget = async (
    categoryKey: string,
    monthlyLimit: number,
    groupTitle: string
  ) => {
    const res = await callGas('config.upsert_budget', {
      category_key: categoryKey,
      month_key: monthKey,
      monthly_limit: Math.max(0, Math.round(monthlyLimit)),
    });
    if (isGasSuccess(res)) {
      showToast(`Batas bulanan untuk "${groupTitle}" diterapkan ke Bujet.`, 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyinkronkan batas anggaran.', 'error');
    }
  };

  const handleSyncRabItemToObligation = async (
    item: BudgetPlanItem,
    group: BudgetPlanGroup
  ) => {
    const payload = buildObligationPayloadFromRabItem(item, group, monthKey, budgetPlan.monthsSpan);
    if (payload.amount <= 0) {
      showToast('Nominal item RAB harus lebih dari Rp 0 untuk dicatat sebagai kewajiban.', 'info');
      return;
    }
    const res = await callGas('obligation.upsert', payload);
    if (isGasSuccess(res)) {
      showToast(
        `"${payload.title}" masuk ke Kewajiban Bulan Ini & langsung tersambung ke Uang Aman.`,
        'success'
      );
      triggerRefresh();
      void load();
    } else {
      showToast(res.message || 'Gagal memasukkan item RAB ke Kewajiban.', 'error');
    }
  };

  const monthName = useMemo(() => formatMonthNameOnly(monthKey), [monthKey]);
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);

  const incomeTxs = useMemo(() => {
    const source = txs.length > 0 ? txs : summary?.recent_transactions || [];
    return source.filter((t) => !t.is_archived && t.tx_type === 'INCOME');
  }, [txs, summary?.recent_transactions]);

  const incomeByMember = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of incomeTxs) {
      const who = (tx.created_by_name || tx.created_by || 'Anggota').trim();
      map.set(who, (map.get(who) || 0) + tx.amount);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [incomeTxs]);

  const allMonthTxs = useMemo(() => {
    return txs.length > 0 ? txs : summary?.recent_transactions || [];
  }, [txs, summary?.recent_transactions]);

  const calendarMonth = useMemo(
    () => buildBudgetCalendarMonth(monthKey, allMonthTxs),
    [monthKey, allMonthTxs]
  );

  useEffect(() => {
    setSelectedDay(getDefaultSelectedDay(calendarMonth));
  }, [calendarMonth]);

  useEffect(() => {
    if (!calendarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [calendarOpen]);

  const selectedDayInfo = useMemo(
    () => calendarMonth.days.find((d) => d.day === selectedDay) || calendarMonth.days[0] || null,
    [calendarMonth, selectedDay]
  );

  const budgetDonutSegments = useMemo(
    () => buildCategoryDonutSegments(summary?.budgets || [], txs, 5),
    [summary?.budgets, txs]
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="card-surface h-48 animate-pulse rounded-2xl bg-elevated/60" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card-surface h-44 animate-pulse rounded-2xl bg-elevated/60" />
          <div className="card-surface h-44 animate-pulse rounded-2xl bg-elevated/60" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="card-surface rounded-2xl p-6 text-center">
        <p className="text-sm font-semibold text-expense">Gagal memuat anggaran bulanan.</p>
        <button
          type="button"
          onClick={load}
          className="tactile mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
        >
          <MatIcon name="refresh" size={16} />
          <span>Muat Ulang</span>
        </button>
      </div>
    );
  }

  const budgetPct =
    summary.total_budget_limit > 0
      ? Math.round((summary.total_budget_spent / summary.total_budget_limit) * 100)
      : 0;
  const dailyAvg = getDailyAverage(summary.total_budget_spent, monthKey);
  const walletMap = new Map(summary.wallets.map((w) => [w.wallet_id, w.name]));

  const heroStatus =
    budgetPct > 100
      ? {
          label: `Melebihi · ${budgetPct}% terpakai`,
          pill: 'border border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink',
          bar: 'bg-pastel-blush-ink',
        }
      : budgetPct >= 75
      ? {
          label: `Hati-hati · ${budgetPct}% terpakai`,
          pill: 'border border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
          bar: 'bg-pastel-butter-ink',
        }
      : {
          label: `Aman · ${budgetPct}% terpakai`,
          pill: 'border border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
          bar: 'bg-pastel-sage-ink',
        };

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      {/* Editorial Header + Spring Segmented Switcher */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <SectionHeaderBadge icon="pie_chart" tone="butter" size={22} className="mt-0.5 hidden sm:inline-flex" />
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Biar Nggak Boncos
            </span>
            <h1 className="text-[28px] font-bold leading-[36px] tracking-tight text-ink">
              <MaskedSlideUpText>Anggaran</MaskedSlideUpText>{' '}
              <RiseSquiggle strokeClassName="text-accent">kita</RiseSquiggle>
            </h1>
            <p className="text-xs text-muted sm:text-sm">
              <TypewriterText text="Lihat ke mana uang pergi, dan pantau sisa jatah setiap pos." speedMs={24} />
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={handleOpenAddBudget}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95"
          >
            <MatIcon name="add_circle" size={17} />
            <span>Tambah Pos</span>
          </button>

          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-sm transition-colors hover:border-accent/40 hover:text-accent"
          >
            <MatIcon name="calendar_month" size={18} className="text-accent" />
            <span>Kalender</span>
          </button>

          <SegmentedTabs
            value={budgetsSubTab}
            onChange={setBudgetsSubTab}
            layoutId="budgets-subtab-pill"
            ariaLabel="Mode tampilan anggaran"
            className="w-full sm:w-auto"
            options={[
              { id: 'bujet', label: 'Bujet' },
              { id: 'rencana', label: 'Rencana Dana' },
              { id: 'masuk', label: 'Pemasukan' },
              { id: 'tabung', label: 'Tabungan' },
            ]}
          />
        </div>
      </section>

      <AnimatePresence mode="wait">
        {/* PANEL 1: BUJET */}
        {budgetsSubTab === 'bujet' && (
          <motion.div
            key="budgets-panel-bujet"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
            className="flex flex-col gap-5 md:gap-6"
          >
            {/* Top Row: Pastel Summary Hero (7 cols) + Category Donut Chart (5 cols) */}
            <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
              <div className="card-surface flex flex-col justify-between gap-4 rounded-2xl p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Sisa Jatah {monthName}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums ${heroStatus.pill}`}
                  >
                    {heroStatus.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-[28px] font-bold leading-[36px] text-ink tabular-nums sm:text-[38px] sm:leading-[44px]">
                    <AnimatedMoneyText amount={summary.total_budget_remaining} />
                  </span>
                  <span className="text-sm text-muted tabular-nums">
                    tersisa dari <MoneyText amount={summary.total_budget_limit} />
                  </span>
                </div>

                {(() => {
                  const now = new Date();
                  const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                  const pacePct =
                    monthKey === curMonthKey
                      ? Math.min(100, Math.max(4, Math.round((now.getDate() / daysInMonth) * 100)))
                      : null;
                  const aheadOfPace = pacePct !== null && budgetPct > pacePct + 8;
                  return (
                    <div className="flex flex-col gap-1.5">
                      <div className="relative h-3 w-full overflow-visible rounded-full bg-elevated">
                        <div className="h-full w-full overflow-hidden rounded-full">
                          <motion.div
                            className={`h-full rounded-full ${heroStatus.bar}`}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, Math.max(0, budgetPct))}%` }}
                            transition={{ duration: 0.55, ease: EASE_PREMIUM }}
                          />
                        </div>
                        {pacePct !== null && (
                          <div
                            title={`Posisi hari ini: tanggal ${now.getDate()} (${pacePct}% bulan berjalan)`}
                            style={{ left: `${pacePct}%` }}
                            className="pointer-events-none absolute -top-1 bottom-[-4px] z-10 w-[2.5px] -translate-x-1/2 rounded-full bg-ink shadow-xs"
                          />
                        )}
                      </div>
                      {pacePct !== null && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <span className="inline-block h-2.5 w-[2.5px] rounded-full bg-ink" />
                            <span>Posisi hari ini: {pacePct}% bulan berjalan</span>
                          </span>
                          <span
                            className={`font-semibold ${
                              aheadOfPace ? 'text-warning' : 'text-income'
                            }`}
                          >
                            {aheadOfPace ? 'Laju lebih cepat dari jadwal' : 'Laju sesuai jadwal'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                  <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-sky-line bg-pastel-sky/70 p-3.5">
                    <span className="text-[11px] font-semibold text-pastel-sky-ink">Total Batas</span>
                    <span className="text-base font-bold text-ink tabular-nums">
                      <MoneyText amount={summary.total_budget_limit} />
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-blush-line bg-pastel-blush/70 p-3.5">
                    <span className="text-[11px] font-semibold text-pastel-blush-ink">Terpakai</span>
                    <span className="text-base font-bold text-pastel-blush-ink tabular-nums">
                      <MoneyText amount={summary.total_budget_spent} />
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-butter-line bg-pastel-butter/70 p-3.5">
                    <span className="text-[11px] font-semibold text-pastel-butter-ink">Rata-rata / Hari</span>
                    <span className="text-base font-bold text-ink tabular-nums">
                      <MoneyText amount={dailyAvg} />
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <CategoryDonutChart
                  segments={budgetDonutSegments}
                  maskAmounts={maskAmounts}
                  title="Distribusi Pemakaian"
                  subtitle="Proporsi pengeluaran per pos anggaran"
                  totalLabel="Terpakai"
                />
              </div>
            </section>

            {/* 2-Column Contextual Status Pastel Budget Cards */}
            {addBudgetOpen && (
              <form
                onSubmit={handleCreateBudget}
                className="card-surface flex flex-col gap-3 rounded-2xl border border-accent/35 bg-surface p-5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-ink">Tambah / Atur Pos Anggaran Bulanan</h2>
                    <p className="text-xs text-muted">
                      Pilih kategori pengeluaran dan tentukan batas anggaran untuk {monthLabel}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddBudgetOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
                  >
                    <MatIcon name="close" size={16} />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-12">
                  <select
                    value={newBudgetCat}
                    onChange={(e) => setNewBudgetCat(e.target.value)}
                    aria-label="Pilih kategori anggaran"
                    className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink sm:col-span-5"
                    required
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.category_key} value={c.category_key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      Number(newBudgetLimit.replace(/\D/g, '') || 0) > 0
                        ? Number(newBudgetLimit.replace(/\D/g, '')).toLocaleString('id-ID')
                        : newBudgetLimit
                    }
                    onChange={(e) => setNewBudgetLimit(e.target.value)}
                    placeholder="Batas bulanan (mis. 2.500.000)"
                    aria-label="Nominal batas bulanan"
                    className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-xs font-bold text-ink tabular-nums sm:col-span-4"
                    required
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="tactile min-h-[42px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on sm:col-span-3"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Pos'}
                  </button>
                </div>
              </form>
            )}

            {summary.budgets.length === 0 ? (
              <div className="card-surface flex flex-col items-center gap-3 rounded-2xl py-10 text-center">
                <p className="text-sm font-semibold text-ink">
                  Belum ada pos anggaran bulanan untuk {monthLabel}.
                </p>
                <p className="max-w-sm text-xs text-muted">
                  Tambahkan batas pos bulanan atau susun rincian kebutuhan di tab Rencana Dana (RAB).
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenAddBudget}
                    className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
                  >
                    <MatIcon name="add_circle" size={16} />
                    <span>Tambah Pos Pertama</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBudgetsSubTab('rencana')}
                    className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink"
                  >
                    <MatIcon name="table_chart" size={16} />
                    <span>Buka Rencana Dana</span>
                  </button>
                </div>
              </div>
            ) : (
              <StaggerContainer className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
                {summary.budgets.map((b) => {
                  const isOver = b.remaining_amount < 0 || b.usage_percent > 100;
                  const isWarn = !isOver && b.usage_percent >= 75;
                  const statusTone = isOver
                    ? {
                        card: 'border-pastel-blush-line/85 bg-pastel-blush/45',
                        pill: 'border border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink',
                        iconBox: 'bg-surface text-pastel-blush-ink shadow-sm',
                        bar: 'bg-pastel-blush-ink',
                        headline: 'text-pastel-blush-ink',
                        label: 'Melebihi Batas',
                      }
                    : isWarn
                    ? {
                        card: 'border-pastel-butter-line/85 bg-pastel-butter/45',
                        pill: 'border border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
                        iconBox: 'bg-surface text-pastel-butter-ink shadow-sm',
                        bar: 'bg-pastel-butter-ink',
                        headline: 'text-pastel-butter-ink',
                        label: 'Mendekati Batas',
                      }
                    : {
                        card: 'border-pastel-sage-line/80 bg-pastel-sage/35',
                        pill: 'border border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
                        iconBox: 'bg-surface text-pastel-sage-ink shadow-sm',
                        bar: 'bg-pastel-sage-ink',
                        headline: 'text-ink',
                        label: 'Aman',
                      };

                  const catMeta = getCategoryMeta(b.category_key, 'EXPENSE');
                  const isEditing = editingKey === b.category_key;

                  return (
                    <StaggerItem key={b.category_key} interactive className="h-full">
                      <article
                        className={`flex h-full flex-col justify-between gap-3 rounded-2xl border p-5 shadow-sm transition-colors sm:p-6 ${statusTone.card}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${statusTone.iconBox}`}
                            >
                              <MatIcon name={catMeta.icon} size={20} />
                            </span>
                            <span className="truncate text-base font-semibold text-ink">{b.label}</span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusTone.pill}`}
                          >
                            {statusTone.label}
                          </span>
                        </div>

                        <p
                          className={`text-[22px] font-bold leading-7 tabular-nums ${statusTone.headline}`}
                        >
                          {isOver ? 'Melebihi ' : 'Sisa '}
                          <MoneyText amount={Math.abs(b.remaining_amount)} />
                        </p>

                        {(() => {
                          const now = new Date();
                          const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                          const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                          const pacePct =
                            monthKey === curMonthKey
                              ? Math.min(100, Math.max(4, Math.round((now.getDate() / daysInMonth) * 100)))
                              : null;
                          return (
                            <div className="relative h-2.5 w-full overflow-visible rounded-full bg-surface/85">
                              <div className="h-full w-full overflow-hidden rounded-full">
                                <motion.div
                                  className={`h-full rounded-full ${statusTone.bar}`}
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(100, Math.max(0, b.usage_percent))}%` }}
                                  transition={{ duration: 0.5, ease: EASE_PREMIUM }}
                                />
                              </div>
                              {pacePct !== null && (
                                <div
                                  title={`Posisi hari ini (${pacePct}% bulan)`}
                                  style={{ left: `${pacePct}%` }}
                                  className="pointer-events-none absolute -top-0.5 bottom-[-2px] z-10 w-[2px] -translate-x-1/2 rounded-full bg-ink/80"
                                />
                              )}
                            </div>
                          );
                        })()}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted tabular-nums">
                            Terpakai <MoneyText amount={b.spent_amount} /> /{' '}
                            <MoneyText amount={b.monthly_limit} />
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setBudgetsSubTab('rencana')}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
                            >
                              <MatIcon name="list_alt" size={15} />
                              <span>Rincian</span>
                            </button>
                            {user?.role === 'ADMIN' && !isEditing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingKey(b.category_key);
                                  setLimitInput(String(b.monthly_limit));
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                              >
                                <MatIcon name="edit" size={16} />
                                <span>Ubah batas</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-1 flex items-center gap-2 border-t border-line pt-3">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Batas bulanan ${b.label}`}
                              value={limitInput}
                              onChange={(e) => setLimitInput(e.target.value)}
                              className="min-h-[42px] flex-1 rounded-xl border border-line bg-surface px-3 text-sm font-bold text-ink tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveLimit(b.category_key)}
                              disabled={saving}
                              className="tactile inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
                            >
                              <MatIcon name="check" size={16} />
                              <span>Simpan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingKey(null)}
                              className="min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-muted"
                            >
                              Batal
                            </button>
                          </div>
                        )}
                      </article>
                    </StaggerItem>
                  );
                })}
              </StaggerContainer>
            )}

            <BudgetsUangAmanBanner
              monthKey={monthKey}
              summary={summary}
              obligations={obligations}
            />

            <ObligationsAndSinkingFundPanel
              monthKey={monthKey}
              onChanged={() => {
                triggerRefresh();
                void load();
              }}
            />
          </motion.div>
        )}

        {/* PANEL 1B: RENCANA DANA (RAB MULTI-KEBUTUHAN) */}
        {budgetsSubTab === 'rencana' && (
          <motion.div
            key="budgets-panel-rencana"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
          >
            <BudgetPlanRabPanel
              plan={budgetPlan}
              onChangePlan={setBudgetPlan}
              expenseCategories={expenseCategories}
              onApplyGroupToBudget={handleApplyRabGroupToBudget}
              onSyncItemToObligation={handleSyncRabItemToObligation}
              showToast={showToast}
            />
          </motion.div>
        )}

        {/* PANEL 2: PEMASUKAN */}
        {budgetsSubTab === 'masuk' && (
          <motion.section
            key="budgets-panel-masuk"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
            className="flex flex-col gap-4 rounded-2xl border border-pastel-sage-line bg-pastel-sage/45 p-5 sm:p-6"
          >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {monthLabel}
              </span>
              <h2 className="text-[22px] font-semibold leading-7 text-ink">
                Pemasukan bulan ini
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openQuickEntry({ txType: 'INCOME' })}
                className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on hover:opacity-95"
              >
                <MatIcon name="add" size={16} />
                <span>Catat pemasukan</span>
              </button>
              <span className="rounded-full bg-surface px-3.5 py-2 text-base font-semibold text-income tabular-nums">
                <MoneyText amount={summary.total_income} />
              </span>
            </div>
          </div>

          {incomeByMember.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {incomeByMember.map(([memberName, amount], idx) => (
                <div
                  key={memberName}
                  className={`flex flex-col gap-1 rounded-2xl border p-4 ${
                    idx % 2 === 0
                      ? 'border-accent/20 bg-accent-soft'
                      : 'border-income/20 bg-income-soft'
                  }`}
                >
                  <span
                    className={`text-xs font-semibold ${
                      idx % 2 === 0 ? 'text-accent' : 'text-income'
                    }`}
                  >
                    {memberName}
                  </span>
                  <span className="text-[22px] font-semibold leading-7 text-ink tabular-nums">
                    <MoneyText amount={amount} />
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {incomeTxs.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                Belum ada pemasukan tercatat di {monthLabel}.
              </div>
            ) : (
              incomeTxs.map((tx) => {
                const meta = getCategoryMeta(tx.category_key, 'INCOME');
                return (
                  <div
                    key={tx.tx_id}
                    className="flex items-center justify-between gap-3 p-3.5 sm:p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${getToneClasses(
                          meta.tone
                        )}`}
                      >
                        <MatIcon name={meta.icon} size={18} />
                      </span>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-semibold text-ink">
                          {tx.note || tx.category_key}
                        </span>
                        <span className="truncate text-xs text-muted">
                          {formatShortDate(tx.occurred_at)} · {tx.created_by_name || tx.created_by}
                          {walletMap.get(tx.wallet_id) ? ` · ${walletMap.get(tx.wallet_id)}` : ''}
                        </span>
                      </div>
                    </div>
                    <MoneyText
                      amount={tx.amount}
                      className="shrink-0 text-sm font-semibold text-ink tabular-nums sm:text-base"
                    />
                  </div>
                );
              })
            )}
          </div>

            <div className="flex items-center gap-2.5 rounded-xl border border-pastel-butter-line bg-pastel-butter/85 p-3 text-pastel-butter-ink">
              <MatIcon name="lightbulb" size={18} />
              <span className="text-xs">
                Semua pemasukan tercatat otomatis ke Google Sheets keluarga agar saldo tetap sinkron.
              </span>
            </div>
          </motion.section>
        )}

        {/* PANEL 3: TABUNGAN SUMMARY */}
        {budgetsSubTab === 'tabung' && (
          <motion.section
            key="budgets-panel-tabung"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
            className="card-surface flex flex-col gap-4 rounded-2xl p-5 sm:p-6"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">Target Tabungan Aktif</h2>
              <p className="text-xs text-muted">
                Total terkumpul:{' '}
                <MoneyText
                  amount={summary.goals.reduce((s, g) => s + g.current_amount, 0)}
                  className="font-semibold text-ink"
                />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('goals')}
              className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
            >
              <span>Kelola di Halaman Target</span>
              <MatIcon name="arrow_forward" size={16} />
            </button>
          </div>

          {summary.goals.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">
              Belum ada target tabungan aktif. Buat target pertama di halaman Target.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {summary.goals.map((g, idx) => {
                const pct =
                  g.target_amount > 0
                    ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                    : 0;
                const vis = getGoalVisual(g.title, idx);
                return (
                  <div
                    key={g.goal_id}
                    className="flex flex-col gap-3 rounded-2xl border border-pastel-lavender-line/80 bg-pastel-lavender/40 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface shadow-sm ${getToneClasses(
                            vis.tone
                          )}`}
                        >
                          <MatIcon name={vis.icon} size={18} />
                        </span>
                        <span className="truncate text-sm font-semibold text-ink">{g.title}</span>
                      </div>
                      <span className="text-sm font-bold text-pastel-lavender-ink tabular-nums">{pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface/85">
                      <div className="h-full rounded-full bg-pastel-lavender-ink" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="tabular-nums">
                        <MoneyText amount={g.current_amount} /> / <MoneyText amount={g.target_amount} />
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: g.goal_id })
                        }
                        className="font-semibold text-pastel-lavender-ink hover:underline"
                      >
                        + Tabung
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </motion.section>
        )}
      </AnimatePresence>
      {/* Interactive Kalender Anggaran Modal (Stitch 1:1) */}
      <AnimatePresence>
        {calendarOpen && (
          <motion.div
            key="budget-calendar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="budget-calendar-title"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            onClick={() => setCalendarOpen(false)}
          >
            <motion.div
              key="budget-calendar-card"
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className="flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border border-line bg-surface shadow-2xl sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-peach text-pastel-peach-ink">
                    <MatIcon name="calendar_month" size={20} />
                  </span>
                  <div className="flex flex-col">
                    <h2 id="budget-calendar-title" className="text-base font-bold text-ink">
                      Kalender Anggaran
                    </h2>
                    <span className="text-[11px] text-muted">
                      Pantau arus masuk, tagihan &amp; pengeluaran harian
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCalendarOpen(false)}
                  aria-label="Tutup kalender anggaran"
                  className="tactile flex h-10 w-10 items-center justify-center rounded-full bg-elevated text-ink hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name="close" size={20} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex flex-col gap-4 overflow-y-auto p-5">
                {/* Month Switcher */}
                <div className="flex items-center justify-between rounded-full border border-line bg-elevated px-2 py-1">
                  <button
                    type="button"
                    onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                    aria-label="Bulan sebelumnya"
                    className="tactile flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
                  >
                    <MatIcon name="chevron_left" size={18} />
                  </button>
                  <span className="text-sm font-bold text-ink tabular-nums">{monthLabel}</span>
                  <button
                    type="button"
                    onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                    aria-label="Bulan berikutnya"
                    className="tactile flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
                  >
                    <MatIcon name="chevron_right" size={18} />
                  </button>
                </div>

                {/* Weekday Headers + Day Grid */}
                <div className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-7 text-center">
                    {WEEKDAY_LABELS.map((wd) => (
                      <span
                        key={wd}
                        className="py-1 text-[11px] font-semibold uppercase tracking-wide text-muted"
                      >
                        {wd}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: calendarMonth.leadingEmptyDays }).map((_, i) => (
                      <div key={`empty-${i}`} className="h-[42px]" aria-hidden="true" />
                    ))}

                    {calendarMonth.days.map((d) => {
                      const isSelected = selectedDayInfo?.day === d.day;
                      const dotClass =
                        d.dotTone === 'income'
                          ? 'bg-income'
                          : d.dotTone === 'warning'
                          ? 'bg-warning'
                          : d.dotTone === 'primary'
                          ? 'bg-accent'
                          : null;

                      return (
                        <button
                          key={d.dateKey}
                          type="button"
                          onClick={() => setSelectedDay(d.day)}
                          aria-pressed={isSelected}
                          className={`tactile relative flex h-[42px] flex-col items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors ${
                            isSelected
                              ? 'bg-accent text-accent-on shadow-sm'
                              : d.isToday
                              ? 'border border-accent/50 bg-accent-soft/60 text-accent'
                              : 'text-ink hover:bg-elevated'
                          }`}
                        >
                          <span>{d.day}</span>
                          {dotClass && (
                            <span
                              className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                                isSelected ? 'bg-accent-on' : dotClass
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Day Agenda Card */}
                {selectedDayInfo && (
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-canvas p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        {selectedDayInfo.day} {monthLabel}
                      </span>
                      <span className="text-[11px] font-medium text-muted">
                        {selectedDayInfo.transactions.length > 0
                          ? `${selectedDayInfo.transactions.length} catatan`
                          : 'Tenang'}
                      </span>
                    </div>

                    {selectedDayInfo.transactions.length === 0 ? (
                      <p className="text-xs text-muted">
                        Tidak ada jadwal tagihan atau catatan khusus pada tanggal ini.
                      </p>
                    ) : (
                      <div className="flex flex-col divide-y divide-line">
                        {selectedDayInfo.transactions.slice(0, 5).map((tx) => {
                          const isOut =
                            tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
                          const meta = getCategoryMeta(tx.category_key, tx.tx_type);
                          return (
                            <div
                              key={tx.tx_id}
                              className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${getToneClasses(
                                    meta.tone
                                  )}`}
                                >
                                  <MatIcon name={meta.icon} size={16} />
                                </span>
                                <div className="flex min-w-0 flex-col">
                                  <span className="truncate text-xs font-semibold text-ink">
                                    {tx.note || tx.category_key}
                                  </span>
                                  <span className="truncate text-[11px] text-muted">
                                    {tx.created_by_name || tx.created_by}
                                  </span>
                                </div>
                              </div>
                              <MoneyText
                                amount={isOut ? -tx.amount : tx.amount}
                                signed
                                className={`shrink-0 text-xs font-bold tabular-nums ${
                                  isOut ? 'text-expense' : 'text-income'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer Legend + Terapkan */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3.5">
                <div className="flex items-center gap-3 text-[11px] font-medium text-muted">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-income" />
                    Masuk
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-warning" />
                    Tagihan
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-accent" />
                    Keluar
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCalendarOpen(false)}
                  className="tactile inline-flex min-h-[40px] items-center justify-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95"
                >
                  Terapkan
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
