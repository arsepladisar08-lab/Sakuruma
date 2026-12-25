import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatMonthLabel, formatShortDate } from '../lib/format';
import {
  buildMonthlyReport,
  formatCompactIdr,
  formatFullIndonesianDate,
  formatMonthNameOnly,
  getCategoryMeta,
  getGoalVisual,
  getToneClasses,
} from '../lib/stitchHelpers';
import {
  buildCashflowAreaSeries,
  buildCategoryDonutSegments,
} from '../lib/chartData';
import type {
  DashboardSummaryData,
  InboxDraftRecord,
  ObligationRecord,
  ScopeFilter,
  TransactionRecord,
} from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { ReceiptLinkButton } from '../components/tx/ReceiptLinkButton';
import {
  DottedJourneyIllustration,
  MatIcon,
  PocketWalletIllustration,
  SectionHeaderBadge,
} from '../components/ui/StitchGraphics';
import {
  AnimatedCounter,
  AnimatedMoneyText,
  LetterWaveText,
  MarkerHighlight,
  MaskedSlideUpText,
  RiseSquiggle,
  TypewriterText,
} from '../components/ui/TextEffects';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { CashflowAreaChart, CategoryDonutChart } from '../components/charts/LazyFinanceCharts';
import { SafeToSpendAndQuickEntry } from '../components/dashboard/SafeToSpendAndQuickEntry';
import { DashboardSecondaryDrawer } from '../components/dashboard/DashboardSecondaryDrawer';
import { JourneyQuestCard } from '../components/dashboard/JourneyQuestCard';
import { MonthlyRitualAndBerkahCard } from '../components/dashboard/MonthlyRitualAndBerkahCard';
import { CalmInsightsStrip } from '../components/dashboard/CalmInsightsStrip';
import { SyiarAchievementCardModal } from '../components/dashboard/SyiarAchievementCardModal';
import { openPrintableMonthlyReport } from '../lib/monthlyReportPrint';
import { fetchFamilyLicenseAndSyiar, type FamilyLicenseAndSyiarInfo } from '../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../lib/lifetimeGate';
import { readLocalRitualNote } from '../lib/monthlyRitual';
import { EXPERIENCE_LEVELS, LIFE_PHASE_OPTIONS } from '../lib/journeyStore';
import {
  BidirectionalReveal,
  EASE_PREMIUM,
  SPRING_SNAPPY,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';

export function DashboardPage() {
  const {
    user,
    monthKey,
    scope,
    setScope,
    theme,
    toggleTheme,
    refreshTick,
    setActiveTab,
    setBudgetsSubTab,
    reportModalOpen,
    setReportModalOpen,
    openQuickEntry,
    maskAmounts,
    toggleMaskAmounts,
    journey,
    showToast,
    syncJourneySignals,
  } = useApp();

  const isChildRole = user?.family_role === 'ANAK';

  const [data, setData] = useState<DashboardSummaryData | null>(() =>
    getCachedGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey })
  );
  const [monthTxs, setMonthTxs] = useState<TransactionRecord[]>(() => {
    const cached = getCachedGas<{ transactions: TransactionRecord[] }>('tx.list', {
      month_key: monthKey,
      include_archived: false,
    });
    return cached?.transactions || [];
  });
  const [pendingDraftsCount, setPendingDraftsCount] = useState<number>(() => {
    const cached = getCachedGas<{ drafts: InboxDraftRecord[] }>('draft.list', { status: 'PENDING' });
    return cached?.drafts?.length || 0;
  });
  const [obligations, setObligations] = useState<ObligationRecord[]>(() => {
    const cached = getCachedGas<{ obligations: ObligationRecord[] }>('obligation.list', {
      month_key: monthKey,
    });
    return cached?.obligations || [];
  });
  const [loading, setLoading] = useState(
    () => !getCachedGas('dashboard.summary', { month_key: monthKey })
  );
  const [error, setError] = useState<string | null>(null);
  const [goalIdx, setGoalIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const [syiarCardOpen, setSyiarCardOpen] = useState(false);
  const [licenseInfo, setLicenseInfo] = useState<FamilyLicenseAndSyiarInfo | null>(null);

  useEffect(() => {
    const familyId = user?.family_id;
    if (!familyId) return;
    let active = true;
    void fetchFamilyLicenseAndSyiar(familyId).then((res) => {
      if (active) setLicenseInfo(res);
    });
    return () => {
      active = false;
    };
  }, [user?.family_id, refreshTick]);

  const lifetimeAccess = useMemo(
    () =>
      evaluateLifetimeAccess({
        licenseTier: licenseInfo?.license_tier,
        familyCreatedAt: licenseInfo?.family_created_at,
      }),
    [licenseInfo?.license_tier, licenseInfo?.family_created_at]
  );

  const load = async () => {
    const cached = getCachedGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey });
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);

    const [sumRes, txRes, draftRes, obRes] = await Promise.all([
      callGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey }),
      callGas<{ transactions: TransactionRecord[] }>('tx.list', {
        month_key: monthKey,
        include_archived: false,
      }),
      isChildRole
        ? Promise.resolve(null)
        : callGas<{ drafts: InboxDraftRecord[] }>('draft.list', { status: 'PENDING' }),
      isChildRole
        ? Promise.resolve(null)
        : callGas<{ obligations: ObligationRecord[] }>('obligation.list', { month_key: monthKey }),
    ]);

    setLoading(false);
    if (isGasSuccess(sumRes) && sumRes.data) {
      setData(sumRes.data);
    } else if (!cached) {
      setError(sumRes.message || 'Gagal memuat ringkasan dasbor.');
    }
    if (isGasSuccess(txRes) && txRes.data?.transactions) {
      setMonthTxs(txRes.data.transactions);
    }
    if (draftRes && isGasSuccess(draftRes) && draftRes.data?.drafts) {
      setPendingDraftsCount(draftRes.data.drafts.length);
    }
    if (obRes && isGasSuccess(obRes) && obRes.data?.obligations) {
      setObligations(obRes.data.obligations);
    }
  };

  useEffect(() => {
    void load();
  }, [monthKey, refreshTick]);

  useEffect(() => {
    if (!reportModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReportModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reportModalOpen, setReportModalOpen]);

  useEffect(() => {
    if (!data || isChildRole) return;
    syncJourneySignals({
      txCount: monthTxs.length,
      goalCount: (data.goals || []).length,
      budgetCount: (data.budgets || []).filter((b) => Number(b.monthly_limit || 0) > 0).length,
      isDriveConnected: Boolean(user?.spreadsheet_id),
    });
  }, [data, monthTxs.length, user?.spreadsheet_id, isChildRole, syncJourneySignals]);

  const fullTodayDate = useMemo(() => formatFullIndonesianDate(), []);
  const monthName = useMemo(() => formatMonthNameOnly(monthKey), [monthKey]);
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);

  const allTransactions = useMemo(() => {
    if (monthTxs.length > 0) return monthTxs;
    return data?.recent_transactions || [];
  }, [monthTxs, data?.recent_transactions]);

  const report = useMemo(() => {
    if (!data) return null;
    return buildMonthlyReport(data, allTransactions, monthKey);
  }, [data, allTransactions, monthKey]);

  const cashflowSeries = useMemo(
    () => buildCashflowAreaSeries(allTransactions, monthKey),
    [allTransactions, monthKey]
  );

  const expenseDonutSegments = useMemo(
    () => buildCategoryDonutSegments(data?.budgets || [], allTransactions, 5),
    [data?.budgets, allTransactions]
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="card-surface h-24 animate-pulse rounded-2xl bg-elevated/60" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-2xl bg-dark-surface/80 lg:col-span-7" />
          <div className="card-surface h-64 animate-pulse rounded-2xl bg-elevated/60 lg:col-span-5" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="card-surface h-28 animate-pulse rounded-2xl bg-elevated/60" />
          <div className="card-surface h-28 animate-pulse rounded-2xl bg-elevated/60" />
          <div className="card-surface h-28 animate-pulse rounded-2xl bg-elevated/60" />
          <div className="card-surface h-28 animate-pulse rounded-2xl bg-elevated/60" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card-surface rounded-2xl p-6 text-center">
        <p className="text-sm font-semibold text-expense">{error || 'Data dasbor tidak tersedia.'}</p>
        <button
          type="button"
          onClick={load}
          className="tactile mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <MatIcon name="refresh" size={16} />
          <span>Muat Ulang</span>
        </button>
      </div>
    );
  }

  const scopedWallets = (data.wallets || []).filter(
    (w) => scope === 'ALL' || w.ownership_type === scope
  );
  const scopedWalletIds = new Set(scopedWallets.map((w) => w.wallet_id));
  const scopedBalance = scopedWallets.reduce((s, w) => s + w.current_balance, 0);
  const scopedTxs = (data.recent_transactions || []).filter(
    (t) => scope === 'ALL' || scopedWalletIds.has(t.wallet_id)
  );

  const budgetPct =
    data.total_budget_limit > 0
      ? Math.round((data.total_budget_spent / data.total_budget_limit) * 100)
      : 0;
  const clampedBudgetPct = Math.min(100, Math.max(0, budgetPct));

  const monthlySaved = allTransactions
    .filter((t) => !t.is_archived && t.tx_type === 'GOAL_CONTRIBUTION')
    .reduce((sum, t) => sum + t.amount, 0);

  const goals = data.goals || [];
  const totalGoalsSaved = goals.reduce((sum, g) => sum + g.current_amount, 0);
  const safeGoalIdx = goals.length > 0 ? goalIdx % goals.length : 0;

  const handleCopyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.copyText);
    } catch {
      // Ignore clipboard unavailability in restricted iframes
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const heroStatus =
    budgetPct > 100
      ? { label: `melebihi · ${budgetPct}%`, pill: 'bg-expense-soft text-expense', icon: 'warning' }
      : budgetPct >= 80
      ? { label: `waspada · ${budgetPct}%`, pill: 'bg-warning-soft text-warning', icon: 'schedule' }
      : { label: `aman · ${budgetPct}%`, pill: 'bg-dark-income-container text-dark-income', icon: 'favorite' };

  const rawDisplayName = user?.display_name || user?.email || 'Anggota';
  const greetingName = rawDisplayName.replace(/\s*\([^)]*\)\s*$/, '').trim() || rawDisplayName;

  const SCOPE_DECK: Array<{
    key: ScopeFilter;
    shortLabel: string;
    badgeLabel: string;
    headline: number;
    caption: string;
    captionAmount: number;
    income: number;
    saved: number;
    expense: number;
  }> = (() => {
    const wallets = data.wallets || [];
    const sharedIds = new Set(wallets.filter((w) => w.ownership_type === 'SHARED').map((w) => w.wallet_id));
    const personalIds = new Set(
      wallets.filter((w) => w.ownership_type === 'PERSONAL').map((w) => w.wallet_id)
    );
    const calcFor = (ids: Set<string>) => {
      const subset = allTransactions.filter((t) => !t.is_archived && ids.has(t.wallet_id));
      const inc = subset.filter((t) => t.tx_type === 'INCOME').reduce((s, t) => s + t.amount, 0);
      const exp = subset.filter((t) => t.tx_type === 'EXPENSE').reduce((s, t) => s + t.amount, 0);
      const sav = subset
        .filter((t) => t.tx_type === 'GOAL_CONTRIBUTION')
        .reduce((s, t) => s + t.amount, 0);
      return { inc, exp, sav };
    };
    const sharedStats = calcFor(sharedIds);
    const personalStats = calcFor(personalIds);
    const sharedBal = wallets
      .filter((w) => w.ownership_type === 'SHARED')
      .reduce((s, w) => s + w.current_balance, 0);
    const personalBal = wallets
      .filter((w) => w.ownership_type === 'PERSONAL')
      .reduce((s, w) => s + w.current_balance, 0);

    return [
      {
        key: 'ALL',
        shortLabel: 'Semua',
        badgeLabel: 'Sisa Jatah · Semua',
        headline: data.total_budget_remaining,
        caption: 'Dari total batas anggaran bulanan',
        captionAmount: data.total_budget_limit,
        income: data.total_income,
        saved: monthlySaved,
        expense: data.total_expense,
      },
      {
        key: 'SHARED',
        shortLabel: 'Bersama',
        badgeLabel: 'Saldo & Arus · Bersama',
        headline: sharedBal,
        caption: 'Saldo aktif di dompet keluarga bersama',
        captionAmount: data.total_budget_limit,
        income: sharedStats.inc,
        saved: sharedStats.sav,
        expense: sharedStats.exp,
      },
      {
        key: 'PERSONAL',
        shortLabel: 'Pribadi',
        badgeLabel: 'Saldo & Arus · Pribadi',
        headline: personalBal,
        caption: 'Saldo aktif di dompet pribadi Anda',
        captionAmount: personalBal,
        income: personalStats.inc,
        saved: personalStats.sav,
        expense: personalStats.exp,
      },
    ];
  })();

  const activeScopeIndex = Math.max(
    0,
    SCOPE_DECK.findIndex((s) => s.key === scope)
  );
  const activeScopeCard = SCOPE_DECK[activeScopeIndex] || SCOPE_DECK[0];

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* Warm Editorial Greeting + Mobile Utility Buttons / Desktop Quick Action Pills (Stitch 1:1) */}
      <section className="flex items-start justify-between gap-3 sm:items-end sm:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
            {fullTodayDate}
          </span>
          <h1 className="text-[26px] font-bold leading-[32px] tracking-tight text-ink sm:text-[28px] sm:leading-[34px]">
            <LetterWaveText text={`Hai, ${greetingName}!`} staggerMs={28} />
          </h1>
          <p className="text-xs text-muted sm:text-sm">
            <TypewriterText
              text={`Uang kita, cerita kita. Ini rangkuman bulan ${monthName}.`}
              speedMs={24}
            />
          </p>
        </div>

        {/* Mobile Inline Utility Buttons (Stitch 1:1) */}
        <div className="flex shrink-0 items-center gap-1.5 pt-1 md:hidden">
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            aria-label="Buka laporan bulanan"
            className="tactile inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink shadow-xs"
          >
            <MatIcon name="bar_chart" size={20} />
          </button>
          <button
            type="button"
            data-tour="privacy-mobile"
            onClick={toggleMaskAmounts}
            aria-pressed={maskAmounts}
            aria-label={maskAmounts ? 'Tampilkan nominal Rp' : 'Sembunyikan nominal Rp'}
            className="tactile inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs"
          >
            <MatIcon name={maskAmounts ? 'visibility_off' : 'visibility'} size={20} />
          </button>
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="tactile inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xs"
          >
            <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={20} />
          </button>
        </div>

        {/* Desktop Quick Action Pills */}
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          {!isChildRole && (
            <button
              type="button"
              onClick={() => setActiveTab('drafts')}
              className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-pastel-sky-line bg-pastel-sky px-3.5 text-xs font-semibold text-pastel-sky-ink hover:opacity-95"
            >
              <MatIcon name="inbox" size={16} />
              <span>{pendingDraftsCount > 0 ? `${pendingDraftsCount} Draft Baru` : 'Inbox Draft'}</span>
            </button>
          )}

          {!isChildRole && (
            <button
              type="button"
              onClick={() => {
                setBudgetsSubTab('masuk');
                setActiveTab('budgets');
              }}
              className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-3.5 text-xs font-semibold text-pastel-sage-ink hover:opacity-95"
            >
              <MatIcon name="trending_up" size={16} />
              <span>Pemasukan</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('goals')}
            className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-pastel-lavender-line bg-pastel-lavender px-3.5 text-xs font-semibold text-pastel-lavender-ink hover:opacity-95"
          >
            <MatIcon name="savings" size={16} />
            <span>Tabungan</span>
          </button>

          {!isChildRole && (
            <button
              type="button"
              onClick={() => setActiveTab('couple')}
              className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-pastel-blush-line bg-pastel-blush px-3.5 text-xs font-semibold text-pastel-blush-ink hover:opacity-95"
            >
              <MatIcon name="favorite" size={16} />
              <span>Ruang Berdua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-pastel-peach-line bg-pastel-peach px-3.5 text-xs font-semibold text-pastel-peach-ink hover:opacity-95"
          >
            <MatIcon name="bar_chart" size={16} />
            <span>Laporan Bulanan</span>
          </button>
        </div>
      </section>

      {/* Fase 1 v2.9 + TAHAP 6.1: Fokus pada Uang Aman Hari Ini; kartu sekunder diringkas rapi */}
      {!isChildRole && (
        <>
          <SafeToSpendAndQuickEntry
            monthKey={monthKey}
            totalBudgetLimit={data.total_budget_limit}
            monthIncome={data.total_income}
            monthExpense={data.total_expense}
            liquidBalance={(data.wallets || []).reduce((s, w) => s + w.current_balance, 0)}
            wallets={data.wallets || []}
            obligations={obligations}
            onTransactionSaved={() => void load()}
          />
          <DashboardSecondaryDrawer
            defaultExpanded={(journey?.current_level || 1) >= 2}
            summaryHint={`Lv.${journey?.current_level || 1} · Misi perjalanan, ritual syukur bulanan & wawasan tenang`}
          >
            <JourneyQuestCard />
            <MonthlyRitualAndBerkahCard
              monthIncomeIdr={data.total_income}
              monthExpenseIdr={data.total_expense}
              totalLiquidBalanceIdr={(data.wallets || []).reduce((acc, w) => acc + w.current_balance, 0)}
            />
            <CalmInsightsStrip
              transactions={allTransactions}
              budgets={data.budgets || []}
              totalIncome={data.total_income}
              totalExpense={data.total_expense}
              ritualDoneThisMonth={Boolean(
                readLocalRitualNote(user?.family_id || 'local', monthKey)?.gratitude_note ||
                  readLocalRitualNote(user?.family_id || 'local', monthKey)?.next_focus_note
              )}
            />
          </DashboardSecondaryDrawer>
        </>
      )}

      {/* Mobile Compact Inbox Draft Banner (Stitch 1:1) */}
      {!isChildRole && pendingDraftsCount > 0 && (
        <button
          type="button"
          onClick={() => setActiveTab('drafts')}
          className="tactile flex w-full items-center justify-between gap-3 rounded-xl border border-pastel-sky-line bg-pastel-sky/75 px-3.5 py-2.5 text-left shadow-xs md:hidden"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-pastel-sky-ink shadow-xs">
              <MatIcon name="inbox" size={18} />
            </span>
            <span className="truncate text-xs font-semibold text-ink">
              {pendingDraftsCount} draft mutasi menunggu tinjauan
            </span>
          </div>
          <MatIcon name="chevron_right" size={18} className="shrink-0 text-pastel-sky-ink" />
        </button>
      )}

      {/* Top Row: Dark-Surface Hero Summary Card (7 cols) + Interactive 3-Layer Stacked Goal Deck (5 cols) */}
      <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
        <div data-tour="hero-budget" className="lg:col-span-7">
          {/* Mobile Layered Swipeable Sisa Jatah Deck (Real Next Card Underneath) */}
          <div className="flex flex-col gap-2.5 md:hidden">
            <SwipeableCardStack
              items={SCOPE_DECK}
              activeIndex={activeScopeIndex}
              onIndexChange={(idx) => {
                const next = SCOPE_DECK[idx];
                if (next) setScope(next.key);
              }}
              getKey={(item) => item.key}
              layerThemes={['dark', 'darkMid', 'darkBack']}
              minHeightClass="min-h-[214px]"
              className="pb-6"
              ariaLabel="Tumpukan kartu Sisa Jatah. Geser kiri atau kanan untuk ganti cakupan."
              testId="mobile-scope-deck"
              renderCard={(cardItem, _idx, { goNext }) => (
                <div className="flex h-full flex-col justify-between gap-4 p-4 text-dark-on-surface">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-surface-variant px-3 py-1 text-dark-on-surface">
                      <MatIcon name="account_balance_wallet" size={15} className="text-dark-primary" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider">
                        {cardItem.badgeLabel}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${heroStatus.pill}`}
                      >
                        <MatIcon name={heroStatus.icon} size={13} />
                        <span>{heroStatus.label}</span>
                      </span>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          goNext();
                        }}
                        aria-label="Geser kartu cakupan berikutnya"
                        className="tactile flex h-7 w-7 items-center justify-center rounded-full bg-dark-surface-variant text-dark-on-surface"
                      >
                        <MatIcon name="chevron_right" size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMaskAmounts();
                        }}
                        aria-pressed={maskAmounts}
                        aria-label={
                          maskAmounts
                            ? 'Ketuk untuk menampilkan semua nominal'
                            : 'Ketuk untuk menyembunyikan semua nominal'
                        }
                        title={
                          maskAmounts
                            ? 'Ketuk untuk tampilkan semua nominal'
                            : 'Ketuk saldo untuk sembunyikan semua nominal'
                        }
                        className="group flex w-fit max-w-full items-center gap-2 rounded-xl text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
                      >
                        <span className="truncate text-[28px] font-bold leading-[34px] tracking-tight text-dark-on-surface tabular-nums">
                          <MoneyText amount={cardItem.headline} />
                        </span>
                        <MatIcon
                          name={maskAmounts ? 'visibility_off' : 'visibility'}
                          size={18}
                          className="shrink-0 text-dark-on-surface-variant opacity-75 transition-opacity group-hover:opacity-100"
                        />
                      </button>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-dark-surface-variant">
                        <div
                          className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                            budgetPct > 100
                              ? 'bg-dark-expense'
                              : budgetPct >= 80
                              ? 'bg-dark-warning'
                              : 'bg-dark-primary'
                          }`}
                          style={{ width: `${clampedBudgetPct}%` }}
                        />
                      </div>
                      <p className="text-xs text-dark-on-surface-variant">
                        {cardItem.caption}{' '}
                        {cardItem.key === 'ALL' && (
                          <MoneyText
                            amount={cardItem.captionAmount}
                            className="font-semibold text-dark-on-surface"
                          />
                        )}
                      </p>
                    </div>

                    <PocketWalletIllustration width={64} height={52} showCoin={false} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-dark-outline-variant pt-3.5">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                        <MatIcon name="south_west" size={13} className="text-dark-income" />
                        <span>Masuk</span>
                      </span>
                      <span className="truncate whitespace-nowrap text-xs font-semibold text-dark-income tabular-nums">
                        <MoneyText amount={cardItem.income} signed />
                      </span>
                    </div>

                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                        <MatIcon name="savings" size={13} className="text-dark-primary" />
                        <span>Ditabung</span>
                      </span>
                      <span className="truncate whitespace-nowrap text-xs font-semibold text-dark-on-surface tabular-nums">
                        <MoneyText amount={cardItem.saved} />
                      </span>
                    </div>

                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                        <MatIcon name="north_east" size={13} className="text-dark-expense" />
                        <span>Keluar</span>
                      </span>
                      <span className="truncate whitespace-nowrap text-xs font-semibold text-dark-expense tabular-nums">
                        <MoneyText amount={-Math.abs(cardItem.expense)} signed />
                      </span>
                    </div>
                  </div>
                </div>
              )}
            />

            {/* Scope Sync Pills under Mobile Deck */}
            <div
              role="tablist"
              aria-label="Pilih cakupan kartu ringkasan"
              className="grid grid-cols-3 gap-1 rounded-full border border-line bg-elevated p-1"
            >
              {SCOPE_DECK.map((item) => {
                const active = scope === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(item.key)}
                    className={`relative min-h-[36px] rounded-full px-2 text-xs font-semibold transition-colors ${
                      active ? 'text-ink' : 'text-muted'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="dashboard-mobile-deck-scope"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Dark-Surface Hero Card (Stitch Signature Contrast Card + Pocket Wallet SVG) */}
          <div className="relative hidden h-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface p-6 text-dark-on-surface shadow-sm md:flex">
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-surface-variant px-3 py-1 text-dark-on-surface">
                <MatIcon name="account_balance_wallet" size={16} className="text-dark-primary" />
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  {activeScopeCard.badgeLabel}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-dark-on-surface-variant">
                  {monthLabel}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums ${heroStatus.pill}`}
                >
                  <MatIcon name={heroStatus.icon} size={14} />
                  <span>{heroStatus.label}</span>
                </span>
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <button
                  type="button"
                  onClick={toggleMaskAmounts}
                  aria-pressed={maskAmounts}
                  aria-label={
                    maskAmounts
                      ? 'Ketuk untuk menampilkan semua nominal'
                      : 'Ketuk untuk menyembunyikan semua nominal'
                  }
                  title={
                    maskAmounts
                      ? 'Ketuk untuk tampilkan semua nominal'
                      : 'Ketuk saldo untuk sembunyikan semua nominal'
                  }
                  className="group flex w-fit max-w-full items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary"
                >
                  <span className="truncate text-[40px] font-bold leading-[48px] tracking-tight text-dark-on-surface tabular-nums">
                    <AnimatedMoneyText amount={activeScopeCard.headline} />
                  </span>
                  <MatIcon
                    name={maskAmounts ? 'visibility_off' : 'visibility'}
                    size={22}
                    className="shrink-0 text-dark-on-surface-variant opacity-75 transition-opacity group-hover:opacity-100"
                  />
                </button>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-dark-surface-variant">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                      budgetPct > 100
                        ? 'bg-dark-expense'
                        : budgetPct >= 80
                        ? 'bg-dark-warning'
                        : 'bg-dark-primary'
                    }`}
                    style={{ width: `${clampedBudgetPct}%` }}
                  />
                </div>
                <p className="text-xs text-dark-on-surface-variant">
                  {activeScopeCard.caption}{' '}
                  {activeScopeCard.key === 'ALL' && (
                    <MoneyText
                      amount={activeScopeCard.captionAmount}
                      className="font-semibold text-dark-on-surface"
                    />
                  )}
                </p>
              </div>

              <PocketWalletIllustration width={108} height={88} />
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-3 border-t border-dark-outline-variant pt-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                  <MatIcon name="south_west" size={14} className="text-dark-income" />
                  <span>Pemasukan</span>
                </span>
                <span className="truncate whitespace-nowrap text-base font-semibold text-dark-income tabular-nums">
                  <AnimatedMoneyText amount={activeScopeCard.income} signed />
                </span>
              </div>

              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                  <MatIcon name="savings" size={14} className="text-dark-primary" />
                  <span>Ditabung</span>
                </span>
                <span className="truncate whitespace-nowrap text-base font-semibold text-dark-on-surface tabular-nums">
                  <AnimatedMoneyText amount={activeScopeCard.saved} />
                </span>
              </div>

              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                  <MatIcon name="north_east" size={14} className="text-dark-expense" />
                  <span>Terpakai</span>
                </span>
                <span className="truncate whitespace-nowrap text-base font-semibold text-dark-expense tabular-nums">
                  <AnimatedMoneyText amount={-Math.abs(activeScopeCard.expense)} signed />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Physics-Driven Swipeable 3-Layer Target Tabungan Stack (Gate U-12: no projected completion dates) */}
        <div className="lg:col-span-5">
          {goals.length > 0 ? (
            <SwipeableCardStack
              items={goals}
              activeIndex={safeGoalIdx}
              onIndexChange={setGoalIdx}
              getKey={(g) => g.goal_id}
              layerThemes={['lavender', 'peach', 'sage']}
              minHeightClass="min-h-[268px]"
              ariaLabel="Tumpukan kartu target tabungan"
              leftCueLabel="Target Berikutnya"
              rightCueLabel="Target Sebelumnya"
              leftCueIcon="arrow_forward"
              rightCueIcon="arrow_back"
              testId="dashboard-goal-stack"
              renderCard={(goal, idx, { goNext, goPrev }) => {
                const pct =
                  goal.target_amount > 0
                    ? Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100))
                    : 0;
                const rem = Math.max(0, goal.target_amount - goal.current_amount);
                const visual = getGoalVisual(goal.title, idx);
                return (
                  <div className="flex h-full min-h-[268px] flex-col justify-between gap-4 p-4 sm:p-6">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm">
                          <MatIcon name={visual.icon} size={20} />
                        </span>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-lavender-ink">
                          Rencana Kita · {idx + 1}/{goals.length}
                        </span>
                      </div>
                      <span className="rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium text-ink">
                        {goal.status === 'COMPLETED' ? 'Tercapai' : 'Aktif · Bersama'}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1">
                      <h2 className="text-lg font-semibold text-ink sm:text-[22px] sm:leading-7">
                        {goal.title}
                      </h2>
                      <p className="text-xs text-muted tabular-nums">
                        <MoneyText amount={goal.current_amount} /> dari{' '}
                        <MoneyText amount={goal.target_amount} />
                      </p>
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="text-[28px] font-bold leading-[36px] text-ink tabular-nums sm:text-[38px] sm:leading-[44px]">
                          <AnimatedCounter value={pct} suffix="%" />
                        </span>
                        <span className="text-xs font-semibold text-muted tabular-nums">
                          Sisa <MoneyText amount={rem} />
                        </span>
                      </div>

                      <div className="flex flex-col items-end gap-1" aria-hidden="true">
                        <DottedJourneyIllustration width={84} height={36} />
                        <span className="text-[11px] font-medium text-pastel-lavender-ink">
                          Geser kartu
                        </span>
                      </div>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface/80">
                      <motion.div
                        className="h-full rounded-full bg-pastel-lavender-ink"
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.55, ease: EASE_PREMIUM }}
                      />
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-1"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {goals.slice(0, 5).map((g, i) => (
                          <button
                            key={g.goal_id}
                            type="button"
                            onClick={() => setGoalIdx(i)}
                            aria-label={`Target ${i + 1}: ${g.title}`}
                            className={`h-2 rounded-full transition-all ${
                              i === idx ? 'w-6 bg-pastel-lavender-ink' : 'w-2 bg-line'
                            }`}
                          />
                        ))}
                      </div>
                      {goals.length > 1 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={goPrev}
                            aria-label="Target sebelumnya"
                            className="tactile flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm"
                          >
                            <MatIcon name="chevron_left" size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={goNext}
                            aria-label="Target berikutnya"
                            className="tactile inline-flex h-8 items-center gap-1 rounded-full bg-surface/90 px-2.5 text-[11px] font-semibold text-ink shadow-sm"
                          >
                            <span>Geser</span>
                            <MatIcon name="chevron_right" size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }}
            />
          ) : (
            <div className="flex h-full min-h-[268px] flex-col items-center justify-center gap-3 rounded-2xl border border-pastel-lavender-line bg-pastel-lavender p-6 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink">
                <MatIcon name="savings" size={22} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">Belum ada target tabungan</h2>
                <p className="mt-1 text-xs text-muted">
                  Mulai rencana tabungan pertama bersama pasangan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('goals')}
                className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
              >
                <MatIcon name="add" size={16} />
                <span>Buat Target</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 4-Column Contextual Pastel Metric Bento Grid */}
      <StaggerContainer className="grid grid-cols-2 items-stretch gap-3 sm:gap-4 lg:grid-cols-4">
        <StaggerItem interactive className="h-full">
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-pastel-sky-line bg-pastel-sky/75 p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-sky-ink">
                Total Saldo Aktif
              </span>
              <span className="hidden h-8 w-8 items-center justify-center rounded-xl bg-surface text-pastel-sky-ink shadow-sm sm:flex">
                <MatIcon name="account_balance" size={18} />
              </span>
            </div>
            <span className="text-lg font-bold text-ink tabular-nums sm:text-[22px] sm:leading-7">
              <AnimatedMoneyText amount={scopedBalance} />
            </span>
            <span className="text-[11px] font-medium text-muted">
              {scopedWallets.length} dompet aktif
            </span>
          </div>
        </StaggerItem>

        <StaggerItem interactive className="h-full">
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/75 p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-sage-ink">
                Pemasukan
              </span>
              <span className="hidden h-8 w-8 items-center justify-center rounded-xl bg-surface text-pastel-sage-ink shadow-sm sm:flex">
                <MatIcon name="arrow_downward" size={18} />
              </span>
            </div>
            <span className="text-lg font-bold text-pastel-sage-ink tabular-nums sm:text-[22px] sm:leading-7">
              <AnimatedMoneyText amount={data.total_income} />
            </span>
            <span className="text-[11px] font-medium text-muted">{monthLabel}</span>
          </div>
        </StaggerItem>

        <StaggerItem interactive className="h-full">
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-pastel-blush-line bg-pastel-blush/75 p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-blush-ink">
                Pengeluaran
              </span>
              <span className="hidden h-8 w-8 items-center justify-center rounded-xl bg-surface text-pastel-blush-ink shadow-sm sm:flex">
                <MatIcon name="arrow_upward" size={18} />
              </span>
            </div>
            <span className="text-lg font-bold text-pastel-blush-ink tabular-nums sm:text-[22px] sm:leading-7">
              <AnimatedMoneyText amount={data.total_expense} />
            </span>
            <span className="text-[11px] font-medium text-muted tabular-nums">
              {budgetPct}% dari anggaran
            </span>
          </div>
        </StaggerItem>

        <StaggerItem interactive className="h-full">
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-pastel-lavender-line bg-pastel-lavender/75 p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-lavender-ink">
                Total Tabungan
              </span>
              <span className="hidden h-8 w-8 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm sm:flex">
                <MatIcon name="savings" size={18} />
              </span>
            </div>
            <span className="text-lg font-bold text-ink tabular-nums sm:text-[22px] sm:leading-7">
              <AnimatedMoneyText amount={totalGoalsSaved} />
            </span>
            <span className="text-[11px] font-medium text-muted">
              {data.goals.length} target aktif
            </span>
          </div>
        </StaggerItem>
      </StaggerContainer>

      {/* Concise Data Visualization Row: Cashflow Area Chart + Expense Donut Chart */}
      <StaggerContainer className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
        <StaggerItem className="lg:col-span-7">
          <CashflowAreaChart
            series={cashflowSeries}
            maskAmounts={maskAmounts}
            title={`Ritme Arus Kas ${monthName}`}
            subtitle="Pemasukan & pengeluaran per 5 hari"
          />
        </StaggerItem>
        <StaggerItem className="lg:col-span-5">
          <CategoryDonutChart
            segments={expenseDonutSegments}
            maskAmounts={maskAmounts}
            title="Distribusi Pengeluaran"
            subtitle="Proporsi kategori utama bulan ini"
            totalLabel="Total Keluar"
          />
        </StaggerItem>
      </StaggerContainer>

      {/* Bottom Bento Row: Pos Anggaran Prioritas + Jejak Terakhir */}
      <BidirectionalReveal className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Pos Anggaran Prioritas */}
        <div className="card-surface flex h-full flex-col gap-4 rounded-2xl p-4 sm:p-6 lg:col-span-6">
          <header className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <SectionHeaderBadge icon="pie_chart" tone="butter" size={18} className="h-9 w-9 rounded-xl" />
              <h2 className="text-base font-semibold text-ink sm:text-lg">
                <MaskedSlideUpText>Pos Anggaran</MaskedSlideUpText>{' '}
                <MarkerHighlight tone="butter">Prioritas</MarkerHighlight>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('budgets')}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Lihat semua
            </button>
          </header>

          {data.budgets.length === 0 ? (
            <p className="text-xs text-muted">Belum ada pos anggaran diatur untuk bulan ini.</p>
          ) : (
            <div className="flex flex-col gap-3.5">
              {data.budgets.slice(0, 4).map((b) => {
                const isOver = b.remaining_amount < 0 || b.usage_percent > 100;
                const isWarn = !isOver && b.usage_percent >= 80;
                const barClass = isOver ? 'bg-expense' : isWarn ? 'bg-warning' : 'bg-income';
                const textClass = isOver ? 'text-expense' : isWarn ? 'text-warning' : 'text-muted';
                return (
                  <div key={b.category_key} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">{b.label}</span>
                      <span className={`shrink-0 text-xs font-semibold tabular-nums ${textClass}`}>
                        {isOver ? 'Melebihi ' : 'Sisa '}
                        <MoneyText amount={Math.abs(b.remaining_amount)} />
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out ${barClass}`}
                        style={{ width: `${Math.min(100, Math.max(0, b.usage_percent))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Jejak Terakhir */}
        <div className="card-surface flex h-full flex-col gap-4 rounded-2xl p-4 sm:p-6 lg:col-span-6">
          <header className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <SectionHeaderBadge icon="receipt_long" tone="peach" size={18} className="h-9 w-9 rounded-xl" />
              <h2 className="text-base font-semibold text-ink sm:text-lg">
                <RiseSquiggle strokeClassName="text-accent">Jejak Terakhir</RiseSquiggle>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Lihat semua
            </button>
          </header>

          {scopedTxs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line py-8 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada catatan di bulan ini</p>
              <p className="mt-1 text-xs text-muted">
                Catat transaksi pertama agar ringkasan bulanan terisi.
              </p>
              <button
                type="button"
                onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
                className="tactile mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
              >
                <MatIcon name="add" size={16} />
                <span>Catat Transaksi</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-line">
              {scopedTxs.slice(0, 4).map((tx) => {
                const wallet = data.wallets.find((w) => w.wallet_id === tx.wallet_id);
                const isOut = tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
                const catMeta = getCategoryMeta(tx.category_key, tx.tx_type);
                return (
                  <div
                    key={tx.tx_id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          tx.tx_type === 'INCOME'
                            ? 'bg-income-soft text-income'
                            : 'bg-elevated text-accent'
                        }`}
                      >
                        <MatIcon name={catMeta.icon} size={20} />
                      </div>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-semibold text-ink">
                          {tx.note || tx.category_key}
                        </span>
                        <span className="truncate text-xs text-muted">
                          {formatShortDate(tx.occurred_at)} · {tx.created_by_name || tx.created_by}
                          {wallet ? ` · ${wallet.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {tx.receipt_url && <ReceiptLinkButton receiptUrl={tx.receipt_url} compact />}
                      <MoneyText
                        amount={isOut ? -tx.amount : tx.amount}
                        signed
                        className={`text-sm font-semibold tabular-nums ${
                          isOut ? 'text-expense' : 'text-income'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BidirectionalReveal>

      {/* Interactive Laporan Bulanan Modal */}
      <AnimatePresence>
        {reportModalOpen && report && (
          <motion.div
            key="report-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onClick={() => setReportModalOpen(false)}
          >
            <motion.div
              key="report-modal-card"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className="flex w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Dark-Surface Top Summary Banner */}
            <div className="flex flex-col gap-3 border-b border-dark-outline-variant bg-dark-surface p-5 text-dark-on-surface">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-primary">
                    Laporan Bulanan · Sakuruma
                  </span>
                  <h2 id="report-modal-title" className="text-lg font-bold text-dark-on-surface sm:text-xl">
                    Laporan {report.monthName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  aria-label="Tutup laporan bulanan"
                  className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-dark-surface-variant text-dark-on-surface hover:opacity-90"
                >
                  <MatIcon name="close" size={20} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-0.5 rounded-xl bg-dark-surface-variant p-2.5">
                  <span className="text-[11px] text-dark-on-surface-variant">Masuk</span>
                  <span className="text-xs font-semibold text-dark-income tabular-nums sm:text-sm">
                    {maskAmounts ? 'Rp ••••••' : formatCompactIdr(report.totalIncome)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 rounded-xl bg-dark-surface-variant p-2.5">
                  <span className="text-[11px] text-dark-on-surface-variant">Keluar</span>
                  <span className="text-xs font-semibold text-dark-expense tabular-nums sm:text-sm">
                    {maskAmounts ? 'Rp ••••••' : formatCompactIdr(report.totalExpense)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 rounded-xl border border-dark-primary/40 bg-dark-primary-container/40 p-2.5">
                  <span className="text-[11px] font-medium text-dark-primary">Tersisa</span>
                  <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                    {maskAmounts
                      ? 'Rp ••••••'
                      : `${report.netAmount >= 0 ? '+' : ''}${formatCompactIdr(report.netAmount)}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex flex-col gap-4 p-5">
              {/* Top 3 Categories */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink">Ke mana perginya?</span>
                  <span className="text-[11px] font-medium text-muted">Top 3</span>
                </div>

                {report.topCategories.length === 0 ? (
                  <p className="text-xs text-muted">Belum ada pengeluaran tercatat di bulan ini.</p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {report.topCategories.map((cat, idx) => {
                      const barTone =
                        idx === 0 ? 'bg-accent' : idx === 1 ? 'bg-income' : 'bg-warning';
                      return (
                        <div key={cat.categoryKey} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-ink">
                              {cat.label}
                            </span>
                            <span className="shrink-0 text-[11px] font-medium text-muted tabular-nums">
                              {maskAmounts ? 'Rp ••••••' : formatCompactIdr(cat.amount)} ({cat.percent}%)
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-elevated">
                            <div
                              className={`h-full rounded-full ${barTone}`}
                              style={{ width: `${cat.percent}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Member Split */}
              {report.memberSplits.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {report.memberSplits.slice(0, 2).map((mem, idx) => (
                    <div
                      key={mem.name}
                      className="flex flex-col gap-1 rounded-xl border border-line bg-elevated/60 p-3"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold text-ink">{mem.name}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                            idx === 0 ? getToneClasses('primary') : getToneClasses('income')
                          }`}
                        >
                          {mem.percent}%
                        </span>
                      </div>
                      <MoneyText
                        amount={mem.amount}
                        className="text-sm font-semibold text-ink tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex flex-col gap-3 border-t border-line pt-3">
                <div className="flex items-center gap-1.5 text-muted">
                  <MatIcon name="favorite" size={16} className="text-accent" />
                  <span className="text-xs italic">Pelan-pelan, pasti sampai.</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const phaseObj =
                        LIFE_PHASE_OPTIONS.find((p) => p.id === (journey?.life_phase || 'NEWLYWED')) ||
                        LIFE_PHASE_OPTIONS[1];
                      const lvlObj =
                        EXPERIENCE_LEVELS.find((l) => l.level === (journey?.current_level || 1)) ||
                        EXPERIENCE_LEVELS[0];
                      const sedekahTxs = allTransactions.filter((t) => {
                        if (t.is_archived || t.tx_type !== 'EXPENSE') return false;
                        const text = `${t.category_key || ''} ${t.note || ''}`.toLowerCase();
                        return /(sedekah|zakat|infaq|infak|wakaf|berbagi|donasi|orang\s*tua|bakti)/i.test(
                          text
                        );
                      });
                      const sedekahTotalIdr = sedekahTxs.reduce((acc, t) => acc + t.amount, 0);
                      const highlightMoments = allTransactions
                        .filter((t) => !t.is_archived && Boolean(t.note && t.note.trim()))
                        .slice(0, 2)
                        .map((t) => ({
                          title: (t.note || 'Catatan keluarga').trim(),
                          dateLabel: t.occurred_at ? t.occurred_at.slice(0, 10) : undefined,
                          caption: `Tercatat oleh ${t.created_by_name || 'anggota keluarga'}.`,
                        }));
                      const res = openPrintableMonthlyReport(
                        {
                          familyName: user?.family_name || 'Rumah Sakuruma',
                          monthLabel,
                          lifePhaseLabel: phaseObj.title,
                          levelLabel: `Lv.${lvlObj.level} · ${lvlObj.badge}`,
                          totalIncome: data.total_income,
                          totalExpense: data.total_expense,
                          topCategories: (report.topCategories || []).map((c) => ({
                            label: c.label,
                            amount: c.amount,
                            percent: c.percent,
                          })),
                          wallets: data.wallets || [],
                          goals: data.goals || [],
                          ritualNote: readLocalRitualNote(user?.family_id || 'local', monthKey),
                          sedekahTotalIdr,
                          sedekahTxCount: sedekahTxs.length,
                          moments: highlightMoments,
                        },
                        {
                          licenseTier: licenseInfo?.license_tier,
                          familyCreatedAt: licenseInfo?.family_created_at,
                        }
                      );
                      if (res.gated) {
                        showToast(
                          res.message ||
                            'Cetak Laporan A4 termasuk manfaat Sakuruma Serumah Lifetime. Buka Penyimpanan & Lisensi untuk mengaktifkan.',
                          'info'
                        );
                        setReportModalOpen(false);
                        setActiveTab('storage');
                      } else if (!res.opened) {
                        showToast(
                          res.message || 'Izinkan pop-up browser untuk membuka versi cetak PDF.',
                          'info'
                        );
                      } else if (res.access?.inGracePeriod && !res.access.isLifetime) {
                        showToast(
                          `Terbuka dalam masa transisi ramah (${res.access.graceDaysRemaining} hari tersisa).`,
                          'info'
                        );
                      }
                    }}
                    className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-line text-xs font-semibold text-ink hover:bg-elevated"
                  >
                    <MatIcon name={lifetimeAccess.canPrintA4Report ? 'print' : 'lock'} size={16} />
                    <span>
                      {lifetimeAccess.canPrintA4Report
                        ? lifetimeAccess.inGracePeriod && !lifetimeAccess.isLifetime
                          ? 'Cetak A4 (Transisi)'
                          : 'Cetak / PDF A4'
                        : 'Cetak A4 (Lifetime)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportModalOpen(false);
                      setSyiarCardOpen(true);
                    }}
                    className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-line text-xs font-semibold text-ink hover:bg-elevated"
                  >
                    <MatIcon name="auto_awesome" size={16} className="text-accent" />
                    <span>Kartu Syiar PNG</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="tactile min-h-[44px] rounded-full border border-line text-sm font-semibold text-ink hover:bg-elevated"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-accent text-sm font-semibold text-accent-on hover:opacity-95"
                  >
                    <MatIcon name={copied ? 'check' : 'content_copy'} size={18} />
                    <span>{copied ? 'Tersalin!' : 'Salin Ringkasan'}</span>
                  </button>
                </div>
              </div>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <SyiarAchievementCardModal
        open={syiarCardOpen}
        onClose={() => setSyiarCardOpen(false)}
        monthLabel={monthLabel}
        txCountThisMonth={allTransactions.length}
        transactions={allTransactions}
        ritualCompleted={Boolean(
          readLocalRitualNote(user?.family_id || 'local', monthKey)?.gratitude_note ||
            readLocalRitualNote(user?.family_id || 'local', monthKey)?.next_focus_note
        )}
        initialGratitudeQuote={readLocalRitualNote(user?.family_id || 'local', monthKey)?.gratitude_note || ''}
      />
    </div>
  );
}
