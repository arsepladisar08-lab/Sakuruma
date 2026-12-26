import { ModalPortal } from '../components/ui/ModalPortal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatMonthLabel, formatShortDate } from '../lib/format';
import {
  buildMonthlyReport,
  formatCompactIdr,
  formatFullIndonesianDate,
  formatMonthNameOnly,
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
import { MatIcon } from '../components/ui/StitchGraphics';
import { AnimatedMoneyText } from '../components/ui/TextEffects';
import { CashflowAreaChart, CategoryDonutChart } from '../components/charts/LazyFinanceCharts';
import { DashboardSecondaryDrawer } from '../components/dashboard/DashboardSecondaryDrawer';
import { JourneyQuestCard } from '../components/dashboard/JourneyQuestCard';
import { MonthlyRitualAndBerkahCard } from '../components/dashboard/MonthlyRitualAndBerkahCard';
import { CalmInsightsStrip } from '../components/dashboard/CalmInsightsStrip';
import { SupportDonationCard } from '../components/dashboard/SupportDonationCard';
import { SyiarAchievementCardModal } from '../components/dashboard/SyiarAchievementCardModal';
import {
  EditorialGoalCover,
  EditorialProgressRing,
  clearGoalCoverPhoto,
  compressImageFileToCover,
  getGoalCoverTheme,
  readGoalCoverPhoto,
  saveGoalCoverPhoto,
} from '../components/dashboard/EditorialGoalCovers';
import { CalmChartSpot, CalmJournalSpot } from '../components/dashboard/EditorialSpotIcons';
import { openPrintableMonthlyReport } from '../lib/monthlyReportPrint';
import { fetchFamilyLicenseAndSyiar, type FamilyLicenseAndSyiarInfo } from '../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../lib/lifetimeGate';
import { readLocalRitualNote } from '../lib/monthlyRitual';
import { computeSafeToSpend, EXPERIENCE_LEVELS, LIFE_PHASE_OPTIONS } from '../lib/journeyStore';
import { getSafeToSpendAlertStyle } from '../lib/gentleAlertCopy';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../components/ui/MotionPrimitives';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function getCategoryBadgeTone(categoryKey: string, txType: TransactionRecord['tx_type']): string {
  if (txType === 'INCOME') return 'bg-pastel-sage text-pastel-sage-ink border-pastel-sage-line';
  if (txType === 'GOAL_CONTRIBUTION') return 'bg-pastel-butter text-pastel-butter-ink border-pastel-butter-line';
  const k = String(categoryKey || '').toLowerCase();
  if (/(makan|kopi|belanja|dapur|sembako|grocer)/i.test(k)) {
    return 'bg-pastel-sage/85 text-pastel-sage-ink border-pastel-sage-line';
  }
  if (/(tagihan|listrik|air|internet|rumah|cicil|sewa)/i.test(k)) {
    return 'bg-pastel-sky/85 text-pastel-sky-ink border-pastel-sky-line';
  }
  if (/(anak|pendidikan|keluarga|orang|ibu|ayah)/i.test(k)) {
    return 'bg-pastel-blush/85 text-pastel-blush-ink border-pastel-blush-line';
  }
  if (/(sedekah|zakat|infaq|wakaf|berbagi|donasi)/i.test(k)) {
    return 'bg-pastel-butter/90 text-pastel-butter-ink border-pastel-butter-line';
  }
  if (/(transport|bensin|mrt|ojol|parkir|tol)/i.test(k)) {
    return 'bg-pastel-lavender/85 text-pastel-lavender-ink border-pastel-lavender-line';
  }
  return 'bg-pastel-peach/85 text-pastel-peach-ink border-pastel-peach-line';
}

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
  const isSinglePhase = journey?.life_phase === 'SINGLE';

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
  const [heroIdx, setHeroIdx] = useState(0);
  const [goalIdx, setGoalIdx] = useState(0);
  const [mobileFocusTab, setMobileFocusTab] = useState<'tx' | 'budget'>('tx');
  const [showCharts, setShowCharts] = useState(false);
  const [coverPhotoTick, setCoverPhotoTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [syiarCardOpen, setSyiarCardOpen] = useState(false);
  const [licenseInfo, setLicenseInfo] = useState<FamilyLicenseAndSyiarInfo | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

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
  const timeGreeting = useMemo(() => getTimeOfDayGreeting(), []);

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
      <div className="flex flex-col gap-5">
        <div className="h-16 w-2/3 animate-pulse rounded-2xl bg-elevated/70" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-[268px] animate-pulse rounded-3xl bg-dark-surface/85 lg:col-span-7" />
          <div className="h-[268px] animate-pulse rounded-3xl bg-elevated/70 lg:col-span-5" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="card-surface h-64 animate-pulse rounded-3xl bg-elevated/60 lg:col-span-6" />
          <div className="card-surface h-64 animate-pulse rounded-3xl bg-elevated/60 lg:col-span-6" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card-surface rounded-3xl p-6 text-center">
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

  const wallets = data.wallets || [];
  const totalLiquidBalance = wallets.reduce((sum, w) => sum + w.current_balance, 0);
  const scopedWallets = wallets.filter((w) => scope === 'ALL' || w.ownership_type === scope);
  const scopedWalletIds = new Set(scopedWallets.map((w) => w.wallet_id));
  const scopedBalance = scopedWallets.reduce((s, w) => s + w.current_balance, 0);
  const scopedTxs = (data.recent_transactions || []).filter(
    (t) => scope === 'ALL' || scopedWalletIds.has(t.wallet_id)
  );

  const safeToSpend = computeSafeToSpend({
    monthKey,
    totalBudgetLimit: data.total_budget_limit,
    monthIncome: data.total_income,
    monthExpense: data.total_expense,
    liquidBalance: totalLiquidBalance,
    obligations,
  });
  const safeAlertStyle = getSafeToSpendAlertStyle(safeToSpend.tone);

  const budgetPct =
    data.total_budget_limit > 0
      ? Math.round((data.total_budget_spent / data.total_budget_limit) * 100)
      : 0;
  const clampedBudgetPct = Math.min(100, Math.max(0, budgetPct));

  const monthlySaved = allTransactions
    .filter((t) => !t.is_archived && t.tx_type === 'GOAL_CONTRIBUTION')
    .reduce((sum, t) => sum + t.amount, 0);

  const scopeMetrics = (() => {
    if (scope === 'ALL' || isSinglePhase || isChildRole) {
      return {
        income: data.total_income,
        expense: data.total_expense,
        saved: monthlySaved,
        balance: totalLiquidBalance,
      };
    }
    const subset = allTransactions.filter((t) => !t.is_archived && scopedWalletIds.has(t.wallet_id));
    return {
      income: subset.filter((t) => t.tx_type === 'INCOME').reduce((s, t) => s + t.amount, 0),
      expense: subset.filter((t) => t.tx_type === 'EXPENSE').reduce((s, t) => s + t.amount, 0),
      saved: subset.filter((t) => t.tx_type === 'GOAL_CONTRIBUTION').reduce((s, t) => s + t.amount, 0),
      balance: scopedBalance,
    };
  })();

  const goals = data.goals || [];
  const safeGoalIdx = goals.length > 0 ? goalIdx % goals.length : 0;
  const activeGoal = goals.length > 0 ? goals[safeGoalIdx] : null;


  const priorityBudgets = [...(data.budgets || [])]
    .filter((b) => b.monthly_limit > 0 || b.spent_amount > 0)
    .sort((a, b) => {
      const pctA = a.monthly_limit > 0 ? a.spent_amount / a.monthly_limit : 0;
      const pctB = b.monthly_limit > 0 ? b.spent_amount / b.monthly_limit : 0;
      return pctB - pctA;
    })
    .slice(0, 5);

  const recentList = scopedTxs.slice(0, 5);

  const rawDisplayName = user?.display_name || user?.email || 'Anggota';
  const greetingName = rawDisplayName.replace(/\s*\([^)]*\)\s*$/, '').trim() || rawDisplayName;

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

  const handleUploadGoalCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeGoal) return;
    try {
      const compressed = await compressImageFileToCover(file);
      const saved = saveGoalCoverPhoto(activeGoal.goal_id, compressed);
      if (saved) {
        setCoverPhotoTick((t) => t + 1);
        showToast('Sampul foto target diperbarui di perangkat ini.', 'success');
      } else {
        showToast('Penyimpanan browser penuh. Coba foto berukuran lebih kecil.', 'error');
      }
    } catch {
      showToast('Gagal memproses gambar. Gunakan format JPG/PNG/WebP.', 'error');
    }
  };

  const handleResetGoalCover = () => {
    if (!activeGoal) return;
    clearGoalCoverPhoto(activeGoal.goal_id);
    setCoverPhotoTick((t) => t + 1);
    showToast('Sampul dikembalikan ke ilustrasi editorial.', 'info');
  };

  const SCOPE_OPTIONS: Array<{ key: ScopeFilter; label: string }> = [
    { key: 'ALL', label: 'Semua' },
    { key: 'SHARED', label: 'Bersama' },
    { key: 'PERSONAL', label: 'Pribadi' },
  ];

  const heroBadgeTone =
    safeToSpend.tone === 'KETAT'
      ? 'bg-dark-expense/20 text-dark-expense border border-dark-expense/35'
      : safeToSpend.tone === 'WASPADA'
      ? 'bg-dark-warning/20 text-dark-warning border border-dark-warning/35'
      : 'bg-dark-income-container text-dark-income border border-dark-income/25';

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* HEADER — Warm Editorial Greeting + Maximal 2 Contextual Actions */}
      <section className="flex items-start justify-between gap-3 sm:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            {fullTodayDate}
          </span>
          <h1 className="text-[26px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
            {timeGreeting}, {greetingName}
          </h1>
          <p className="text-xs text-muted sm:text-[13px]">
            {isChildRole
              ? `Uang saku & belajar menabung · ${monthName}`
              : isSinglePhase
              ? `Ruang keuangan mandirimu · Ringkasan ${monthName}`
              : `Keuangan keluarga yang tenang · Ringkasan ${monthName}`}
          </p>
        </div>

        {/* Mobile Utility Icon Buttons */}
        <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
          {!isChildRole && (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              aria-label="Buka Laporan Bulanan"
              className="tactile flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink"
            >
              <MatIcon name="bar_chart" size={19} />
            </button>
          )}
          <button
            type="button"
            onClick={toggleMaskAmounts}
            aria-label={maskAmounts ? 'Tampilkan nominal' : 'Samarkan nominal'}
            className="tactile flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink"
          >
            <MatIcon name={maskAmounts ? 'visibility_off' : 'visibility'} size={19} />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
            className="tactile flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink"
          >
            <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={19} />
          </button>
        </div>

        {/* Desktop Contextual Actions (Max 2: Inbox Draft only if > 0 + Laporan Bulanan) */}
        {!isChildRole && (
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            {pendingDraftsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('drafts')}
                className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pastel-sky-line bg-pastel-sky px-3.5 text-xs font-semibold text-pastel-sky-ink transition-colors hover:brightness-95"
              >
                <MatIcon name="inbox" size={16} />
                <span>Inbox Draft</span>
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-pastel-sky-ink px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {pendingDraftsCount}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-[var(--shadow-card)] transition-colors hover:bg-elevated/70"
            >
              <MatIcon name="bar_chart" size={16} className="text-accent" />
              <span>Laporan Bulanan</span>
            </button>
          </div>
        )}
      </section>

      {/* Mobile Compact Inbox Draft Banner (Only when pending > 0) */}
      {!isChildRole && pendingDraftsCount > 0 && (
        <button
          type="button"
          onClick={() => setActiveTab('drafts')}
          className="tactile flex items-center justify-between gap-3 rounded-2xl border border-pastel-sky-line bg-pastel-sky/90 px-4 py-3 text-left sm:hidden"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pastel-sky-ink text-white">
              <MatIcon name="inbox" size={16} />
            </span>
            <div>
              <p className="text-xs font-bold text-pastel-sky-ink">
                {pendingDraftsCount} Draft Transaksi Menunggu
              </p>
              <p className="text-[11px] text-pastel-sky-ink/80">Ketuk untuk tinjau &amp; konfirmasi</p>
            </div>
          </div>
          <MatIcon name="chevron_right" size={18} className="text-pastel-sky-ink" />
        </button>
      )}

      {/* LAPIS 1 — Swipeable Espresso Hero Stack (7 cols) + Swipeable Photo-Backed Goal Stack (5 cols) */}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* SWIPEABLE HERO STACK: 1) Uang Aman Hari Ini, 2) Total Saldo & Rasio Tabungan, 3) Posisi Anggaran & Kewajiban */}
        <div className="lg:col-span-7">
          <SwipeableCardStack
            items={
              isChildRole
                ? (['safe'] as const)
                : (['safe', 'cashflow', 'budget'] as const)
            }
            activeIndex={isChildRole ? 0 : heroIdx}
            onIndexChange={setHeroIdx}
            getKey={(k) => k}
            layerThemes={['dark', 'darkMid', 'darkBack']}
            minHeightClass="min-h-[304px] sm:min-h-[316px]"
            ariaLabel="Tumpukan kartu ringkasan saldo utama"
            leftCueLabel="Ringkasan Berikutnya"
            rightCueLabel="Sebelumnya"
            leftCueIcon="arrow_forward"
            rightCueIcon="arrow_back"
            showControls={!isChildRole}
            showArrows={false}
            testId="dashboard-hero-stack"
            renderCard={(slideKey) => {
              const netFlow = scopeMetrics.income - scopeMetrics.expense;
              const savingsRate =
                scopeMetrics.income > 0
                  ? Math.min(100, Math.max(0, Math.round((scopeMetrics.saved / scopeMetrics.income) * 100)))
                  : 0;
              const budgetRemaining = Math.max(0, (data.total_budget_limit || 0) - (data.total_budget_spent || 0));

              if (slideKey === 'cashflow') {
                return (
                  <div className="hero-terracotta-glow relative flex h-full min-h-[304px] flex-col justify-between p-5 text-dark-on-surface sm:min-h-[316px] sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-dark-on-surface-variant">
                        Total Saldo &amp; Arus Kas · {monthName}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-dark-income/30 bg-dark-income-container px-2.5 py-0.5 text-[10px] font-semibold text-dark-income tabular-nums">
                        Rasio Tabung {savingsRate}%
                      </span>
                    </div>

                    <div className="mt-4 flex flex-col gap-1.5">
                      <AnimatedMoneyText
                        amount={scopeMetrics.balance}
                        className="text-[30px] font-extrabold leading-none tracking-tight text-dark-on-surface tabular-nums sm:text-[40px]"
                      />
                      <p className="text-xs leading-relaxed text-dark-on-surface-variant">
                        Arus bersih bulan ini:{' '}
                        <strong className="font-semibold text-dark-on-surface tabular-nums">
                          {maskAmounts ? 'Rp ••••' : `${netFlow >= 0 ? '+' : ''}${formatCompactIdr(netFlow)}`}
                        </strong>{' '}
                        dari {scopedTxs.length} transaksi tercatat.
                      </p>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/10 pt-4">
                      <div className="flex flex-col gap-1">
                        <span className="inline-flex w-fit items-center rounded-full bg-dark-income-container px-2 py-0.5 text-[10px] font-semibold text-dark-income">
                          Pemasukan
                        </span>
                        <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                          {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.income)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="inline-flex w-fit items-center rounded-full bg-[#3B1E1C] px-2 py-0.5 text-[10px] font-semibold text-dark-expense">
                          Pengeluaran
                        </span>
                        <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                          {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.expense)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="inline-flex w-fit items-center rounded-full bg-[#382A14] px-2 py-0.5 text-[10px] font-semibold text-dark-warning">
                          Ditabung
                        </span>
                        <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                          {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.saved)}
                        </span>
                      </div>
                    </div>

                    <div
                      className="mt-4 flex items-center justify-between gap-2 text-[11px] text-dark-on-surface-variant/85"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <span>Geser kartu untuk melihat batas harian &amp; anggaran</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('transactions')}
                        className="shrink-0 font-semibold text-dark-primary underline-offset-2 hover:underline"
                      >
                        Buka Transaksi →
                      </button>
                    </div>
                  </div>
                );
              }

              if (slideKey === 'budget') {
                return (
                  <div className="hero-terracotta-glow relative flex h-full min-h-[304px] flex-col justify-between p-5 text-dark-on-surface sm:min-h-[316px] sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-dark-on-surface-variant">
                        Posisi Anggaran &amp; Kewajiban
                      </span>
                      <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-dark-on-surface tabular-nums">
                        {budgetPct}% Terpakai
                      </span>
                    </div>

                    <div className="mt-4 flex flex-col gap-1.5">
                      <AnimatedMoneyText
                        amount={budgetRemaining}
                        className="text-[30px] font-extrabold leading-none tracking-tight text-dark-on-surface tabular-nums sm:text-[40px]"
                      />
                      <p className="text-xs leading-relaxed text-dark-on-surface-variant">
                        Sisa ruang anggaran dari batas{' '}
                        <strong className="font-semibold text-dark-on-surface tabular-nums">
                          {maskAmounts ? 'Rp ••••' : formatCompactIdr(data.total_budget_limit || 0)}
                        </strong>{' '}
                        bulan {monthName}.
                      </p>
                    </div>

                    <div className="mt-5 flex flex-col gap-2">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            budgetPct >= 90
                              ? 'bg-dark-expense'
                              : budgetPct >= 75
                              ? 'bg-dark-warning'
                              : 'bg-gradient-to-r from-[#AE421F] via-[#E57A54] to-[#E7B354]'
                          }`}
                          style={{ width: `${clampedBudgetPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-dark-on-surface-variant tabular-nums">
                        <span>Terpakai: {maskAmounts ? 'Rp ••••' : formatCompactIdr(data.total_budget_spent || 0)}</span>
                        <span>Kewajiban: {maskAmounts ? 'Rp ••••' : formatCompactIdr(safeToSpend.totalObligations)}</span>
                      </div>
                    </div>

                    <div
                      className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3.5 text-[11px] text-dark-on-surface-variant/85"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <span>{priorityBudgets.length} pos anggaran aktif dipantau</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('budgets')}
                        className="shrink-0 font-semibold text-dark-primary underline-offset-2 hover:underline"
                      >
                        Kelola Anggaran →
                      </button>
                    </div>
                  </div>
                );
              }

              // Default Slide 1: Unified Hero Card (Uang Aman Hari Ini + Total Saldo + 3-Col Summary)
              return (
                <div className="hero-terracotta-glow relative flex h-full min-h-[304px] flex-col justify-between p-5 text-dark-on-surface sm:min-h-[316px] sm:p-6">
                  {/* Top Row: Label + Status Pill + Scope Switcher */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-dark-on-surface-variant">
                        {isChildRole ? 'Saldo Uang Sakuku' : 'Uang Aman Hari Ini'}
                      </span>
                      {!isChildRole && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${heroBadgeTone}`}
                        >
                          <span>{safeAlertStyle.badgeText}</span>
                        </span>
                      )}
                    </div>

                    {!isChildRole && !isSinglePhase && (
                      <div
                        role="tablist"
                        aria-label="Filter ruang saldo"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="inline-flex items-center rounded-full border border-dark-outline-variant bg-dark-background/60 p-0.5"
                      >
                        {SCOPE_OPTIONS.map((opt) => {
                          const active = scope === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setScope(opt.key)}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                active
                                  ? 'bg-dark-primary text-[#191715]'
                                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Focal Primary Figure */}
                  <div className="mt-4 flex flex-col gap-1.5">
                    <AnimatedMoneyText
                      amount={isChildRole ? scopeMetrics.balance : safeToSpend.safePerDay}
                      className="text-[32px] font-extrabold leading-none tracking-tight text-dark-on-surface tabular-nums sm:text-[42px]"
                    />
                    <p className="text-xs leading-relaxed text-dark-on-surface-variant">
                      {isChildRole
                        ? 'Saldo tersedia di dompet anak untuk kebutuhan & tabunganmu.'
                        : safeToSpend.totalObligations > 0
                        ? `Batas harian untuk ${safeToSpend.remainingDays} hari tersisa (sudah menyisihkan kewajiban ${maskAmounts ? 'Rp •••' : formatCompactIdr(safeToSpend.totalObligations)}).`
                        : `Batas harian untuk ${safeToSpend.remainingDays} hari tersisa agar tabungan tetap seimbang.`}
                    </p>
                  </div>

                  {/* Secondary Inline Row: Total Saldo + Thin 6px Budget Bar */}
                  <div className="mt-5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-dark-on-surface-variant">
                        Total saldo aktif:{' '}
                        <strong className="font-semibold text-dark-on-surface tabular-nums">
                          {maskAmounts ? 'Rp ••••••' : formatCompactIdr(scopeMetrics.balance)}
                        </strong>
                      </span>
                      {!isChildRole && data.total_budget_limit > 0 && (
                        <span className="font-medium text-dark-on-surface-variant tabular-nums">
                          Anggaran {budgetPct}% terpakai
                        </span>
                      )}
                    </div>
                    {!isChildRole && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            budgetPct >= 90
                              ? 'bg-dark-expense'
                              : budgetPct >= 75
                              ? 'bg-dark-warning'
                              : 'bg-gradient-to-r from-[#AE421F] via-[#E57A54] to-[#E7B354]'
                          }`}
                          style={{ width: `${clampedBudgetPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* 3-Column Semantic Micro-Footer */}
                  <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/10 pt-4">
                    <div className="flex flex-col gap-1">
                      <span className="inline-flex w-fit items-center rounded-full bg-dark-income-container px-2 py-0.5 text-[10px] font-semibold text-dark-income">
                        Pemasukan
                      </span>
                      <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                        {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.income)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="inline-flex w-fit items-center rounded-full bg-[#3B1E1C] px-2 py-0.5 text-[10px] font-semibold text-dark-expense">
                        Pengeluaran
                      </span>
                      <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                        {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.expense)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="inline-flex w-fit items-center rounded-full bg-[#382A14] px-2 py-0.5 text-[10px] font-semibold text-dark-warning">
                        Ditabung
                      </span>
                      <span className="text-xs font-semibold text-dark-on-surface tabular-nums sm:text-sm">
                        {maskAmounts ? 'Rp ••••' : formatCompactIdr(scopeMetrics.saved)}
                      </span>
                    </div>
                  </div>

                  {/* Subtle Quick-Entry Hint */}
                  <div
                    className="mt-4 flex items-center justify-between gap-2 text-[11px] text-dark-on-surface-variant/85"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <span className="flex items-center gap-1.5">
                      <MatIcon name="bolt" size={14} className="text-dark-warning" />
                      <span className="sm:hidden">Tahan (+) di bawah untuk catat kilat</span>
                      <span className="hidden sm:inline">Tekan Ctrl+K atau tombol Kilat untuk catat cepat</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
                      className="shrink-0 font-semibold text-dark-primary underline-offset-2 hover:underline"
                    >
                      Catat
                    </button>
                  </div>
                </div>
              );
            }}
          />
        </div>

        {/* SWIPEABLE PHOTO-BACKED GOAL STACK */}
        <div className="lg:col-span-5">
          {/* Hidden local photo picker for personalizing active goal cover */}
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadGoalCover}
            className="hidden"
          />

          {goals.length > 0 ? (
            <SwipeableCardStack
              items={goals}
              activeIndex={safeGoalIdx}
              onIndexChange={setGoalIdx}
              getKey={(g) => g.goal_id}
              layerThemes={['dark', 'darkMid', 'darkBack']}
              minHeightClass="min-h-[304px] sm:min-h-[316px]"
              ariaLabel="Tumpukan kartu target tabungan"
              leftCueLabel="Target Berikutnya"
              rightCueLabel="Target Sebelumnya"
              leftCueIcon="arrow_forward"
              rightCueIcon="arrow_back"
              showControls={goals.length > 1}
              showArrows={false}
              testId="dashboard-goal-stack"
              renderCard={(goalItem) => {
                const itemPct =
                  goalItem.target_amount > 0
                    ? Math.min(100, Math.round((goalItem.current_amount / goalItem.target_amount) * 100))
                    : 0;
                const itemPhoto = coverPhotoTick >= 0 ? readGoalCoverPhoto(goalItem.goal_id) : null;
                const itemTheme = getGoalCoverTheme(goalItem.title);
                return (
                  <div className="relative flex h-full min-h-[304px] flex-col justify-between overflow-hidden bg-dark-surface sm:min-h-[316px]">
                    <div className="pointer-events-none absolute inset-0">
                      {itemPhoto ? (
                        <img
                          src={itemPhoto}
                          alt={goalItem.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <EditorialGoalCover theme={itemTheme} />
                      )}
                      <div className="editorial-scrim absolute inset-0" />
                    </div>

                    <div
                      className="relative z-10 flex items-start justify-between gap-2 p-5"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-[#191715]/55 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#FAF7F2] backdrop-blur-md">
                          {isSinglePhase ? 'Target Mandirimu' : 'Target Tabungan'}
                        </span>
                        <button
                          type="button"
                          onClick={() => coverInputRef.current?.click()}
                          title="Ganti foto sampul target dari perangkat"
                          className="tactile inline-flex h-7 items-center gap-1 rounded-full bg-[#191715]/50 px-2.5 text-[10px] font-medium text-[#FAF7F2]/90 backdrop-blur-md transition-colors hover:bg-[#191715]/75"
                        >
                          <MatIcon name="photo_camera" size={13} />
                          <span>Foto</span>
                        </button>
                        {itemPhoto && (
                          <button
                            type="button"
                            onClick={handleResetGoalCover}
                            title="Kembalikan ke sampul bawaan"
                            className="tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#191715]/50 text-[#FAF7F2]/85 backdrop-blur-md hover:bg-[#191715]/75"
                          >
                            <MatIcon name="restart_alt" size={14} />
                          </button>
                        )}
                      </div>
                      <EditorialProgressRing percent={itemPct} size={62} />
                    </div>

                    <div
                      className="relative z-10 flex flex-col gap-3 p-5 pt-10 text-[#FAF7F2]"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-col gap-1">
                        <h2 className="text-2xl font-bold leading-tight tracking-tight text-white">
                          {goalItem.title}
                        </h2>
                        <p className="text-xs text-[#F5EFE8]/85 tabular-nums">
                          Terkumpul{' '}
                          <strong className="font-semibold text-white">
                            {maskAmounts ? 'Rp ••••' : formatCompactIdr(goalItem.current_amount)}
                          </strong>{' '}
                          · Target {maskAmounts ? 'Rp ••••' : formatCompactIdr(goalItem.target_amount)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('goals')}
                          className="tactile inline-flex items-center gap-1 rounded-full bg-white/15 px-3.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md hover:bg-white/25"
                        >
                          <span>Kelola Target</span>
                          <MatIcon name="arrow_forward" size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: goalItem.goal_id })}
                          className="tactile inline-flex items-center gap-1 rounded-full bg-[#E7B354] px-3.5 py-1.5 text-[11px] font-bold text-[#191715] hover:brightness-105"
                        >
                          <MatIcon name="add" size={14} />
                          <span>Setor</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
          ) : (
            <div className="relative flex min-h-[304px] flex-col justify-between overflow-hidden rounded-[22px] border border-line bg-dark-surface shadow-[var(--shadow-card)] sm:min-h-[316px]">
              <div className="pointer-events-none absolute inset-0">
                <EditorialGoalCover theme="home" />
                <div className="editorial-scrim absolute inset-0" />
              </div>
              <div className="relative z-10 p-5">
                <span className="inline-flex items-center rounded-full bg-[#191715]/55 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#FAF7F2] backdrop-blur-md">
                  {isSinglePhase ? 'Target Mandirimu' : 'Target Tabungan'}
                </span>
              </div>
              <div className="relative z-10 flex flex-col gap-2 p-5 pt-10 text-[#FAF7F2]">
                <h2 className="text-2xl font-bold leading-tight text-white">
                  {isSinglePhase ? 'Wujudkan Impian Pertama' : 'Rencana Masa Depan'}
                </h2>
                <p className="text-xs text-[#F5EFE8]/85">
                  {isSinglePhase
                    ? 'Mulai dari dana darurat, pendidikan, atau tabungan impian pribadimu.'
                    : 'Buat target tabungan seperti rumah impian, umrah, atau dana darurat keluarga.'}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('goals')}
                  className="tactile mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-[#E7B354] px-4 py-2 text-xs font-bold text-[#191715]"
                >
                  <MatIcon name="add" size={16} />
                  <span>Buat Target Tabungan</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* LAPIS 2 — Fokus Operasional Harian (Mobile Segmented Tabs | Desktop 2-Column 6:6) */}
      <section className="flex flex-col gap-3">
        {/* Mobile Segmented Switcher to keep scroll compact */}
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-elevated/60 p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileFocusTab('tx')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
              mobileFocusTab === 'tx'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            Transaksi Terakhir ({recentList.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileFocusTab('budget')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
              mobileFocusTab === 'budget'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            Kemajuan Anggaran ({priorityBudgets.length})
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: Transaksi Terakhir */}
          <div
            className={`card-surface flex flex-col gap-4 rounded-[26px] p-5 lg:col-span-6 ${
              mobileFocusTab === 'tx' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Transaksi Terakhir
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Lihat Semua
              </button>
            </div>

            {recentList.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
                <CalmJournalSpot />
                <p className="text-xs font-medium text-ink">Belum ada catatan di bulan {monthName}.</p>
                <p className="text-[11px] text-muted">
                  Tahan tombol (+) atau ketuk Catat untuk memulai catatan pertamamu.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line/65">
                {recentList.map((tx) => {
                  const categoryLabel =
                    (tx.category_key || 'Umum')
                      .replace(/[_-]+/g, ' ')
                      .replace(/\b\w/g, (ch) => ch.toUpperCase());
                  const badgeTone = getCategoryBadgeTone(tx.category_key, tx.tx_type);
                  const isIncome = tx.tx_type === 'INCOME';
                  return (
                    <div
                      key={tx.tx_id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-ink">
                            {tx.note || categoryLabel}
                          </span>
                          <ReceiptLinkButton
                            receiptUrl={tx.receipt_url}
                            compact
                            title={tx.note || categoryLabel}
                          />
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                          <span>{formatShortDate(tx.occurred_at)}</span>
                          {tx.created_by_name && !isSinglePhase && (
                            <>
                              <span>·</span>
                              <span className="truncate">{tx.created_by_name}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span
                          className={`hidden rounded-full border px-2.5 py-0.5 text-[10px] font-semibold sm:inline-flex ${badgeTone}`}
                        >
                          {categoryLabel}
                        </span>
                        <MoneyText
                          amount={isIncome ? tx.amount : -tx.amount}
                          signed
                          className={`text-[13px] font-semibold tabular-nums ${
                            isIncome ? 'text-income' : 'text-ink'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Kemajuan Anggaran */}
          <div
            className={`card-surface flex flex-col gap-4 rounded-[26px] p-5 lg:col-span-6 ${
              mobileFocusTab === 'budget' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Kemajuan Anggaran
              </h2>
              <button
                type="button"
                onClick={() => {
                  setBudgetsSubTab('bujet');
                  setActiveTab('budgets');
                }}
                className="text-xs font-semibold text-accent hover:underline"
              >
                Atur Pos
              </button>
            </div>

            {priorityBudgets.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
                <CalmJournalSpot />
                <p className="text-xs font-medium text-ink">Belum ada batas anggaran bulanan.</p>
                <p className="text-[11px] text-muted">
                  Tentukan 3–5 pos utama agar indikator Uang Aman Hari Ini makin akurat.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {priorityBudgets.map((b) => {
                  const pct =
                    b.monthly_limit > 0
                      ? Math.round((b.spent_amount / b.monthly_limit) * 100)
                      : 0;
                  const barWidth = Math.min(100, Math.max(0, pct));
                  const barColor =
                    pct >= 85
                      ? 'bg-[#D96B52]'
                      : pct >= 65
                      ? 'bg-[#D99B38]'
                      : 'bg-[#46896B]';
                  const pctTextColor =
                    pct >= 85
                      ? 'text-expense'
                      : pct >= 65
                      ? 'text-warning'
                      : 'text-income';
                  return (
                    <div key={b.category_key} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-ink">
                          {b.label}
                        </span>
                        <div className="flex shrink-0 items-baseline gap-1.5 text-[11px] tabular-nums">
                          <span className={`font-bold ${pctTextColor}`}>{pct}%</span>
                          <span className="font-semibold text-ink">
                            {maskAmounts ? 'Rp •••' : formatCompactIdr(b.spent_amount)}
                          </span>
                          <span className="text-muted">
                            / {maskAmounts ? 'Rp •••' : formatCompactIdr(b.monthly_limit)}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* LAPIS 3 — Analitik & Ritual On-Demand (Zero Clutter on Daily View) */}
      {!isChildRole && (
        <section className="flex flex-col gap-3.5">
          {/* On-Demand Analytics Capsule (Cashflow & Category Donut) */}
          <div className="overflow-hidden rounded-3xl border border-line/80 bg-surface/90 shadow-[var(--shadow-card)]">
            <button
              type="button"
              onClick={() => setShowCharts((prev) => !prev)}
              aria-expanded={showCharts}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-elevated/45 sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <CalmChartSpot className="h-9 w-9 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[15px] font-bold tracking-tight text-ink sm:text-base">
                    Grafik Arus Kas &amp; Komposisi Kategori
                  </div>
                  <p className="truncate text-[11px] text-muted">
                    Evaluasi tren harian &amp; sebaran pos bulan {monthName} saat dibutuhkan
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-canvas px-3 py-1.5 text-[11px] font-semibold text-ink">
                <span>{showCharts ? 'Tutup' : 'Lihat Grafik'}</span>
                <MatIcon name={showCharts ? 'expand_less' : 'expand_more'} size={16} />
              </span>
            </button>

            {showCharts && (
              <div className="grid grid-cols-1 gap-5 border-t border-line/60 p-4 sm:p-5 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <CashflowAreaChart series={cashflowSeries} maskAmounts={maskAmounts} title={`Arus Kas ${monthLabel}`} />
                </div>
                <div className="lg:col-span-5">
                  <CategoryDonutChart
                    segments={expenseDonutSegments}
                    maskAmounts={maskAmounts}
                    totalLabel="Total Keluar"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Secondary Reflection Drawer — Always collapsed by default across ALL levels */}
          <DashboardSecondaryDrawer
            defaultExpanded={false}
            title={isSinglePhase ? 'Pendamping & Refleksi Mandirimu' : 'Pendamping & Refleksi Keluarga'}
            summaryHint={`Lv.${journey?.current_level || 1} · Misi perjalanan, ritual syukur bulanan & wawasan tenang`}
          >
            <JourneyQuestCard />
            <MonthlyRitualAndBerkahCard
              monthIncomeIdr={data.total_income}
              monthExpenseIdr={data.total_expense}
              totalLiquidBalanceIdr={totalLiquidBalance}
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
            <SupportDonationCard />
          </DashboardSecondaryDrawer>
        </section>
      )}

      {/* Interactive Laporan Bulanan Modal */}
      <AnimatePresence>
        {reportModalOpen && report && (
          <ModalPortal>
          <motion.div
            key="report-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
            className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-[2px] sm:p-6"
            onClick={() => setReportModalOpen(false)}
          >
            <motion.div
              key="report-modal-card"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className="my-auto flex max-h-[90dvh] w-full max-w-[460px] flex-col overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Dark-Surface Top Summary Banner */}
              <div className="hero-terracotta-glow flex flex-col gap-3 border-b border-dark-outline-variant p-5 text-dark-on-surface">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-primary">
                      Laporan Bulanan · Sakuruma
                    </span>
                    <h2
                      id="report-modal-title"
                      className="text-xl font-bold text-dark-on-surface sm:text-2xl"
                    >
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
                  <div className="flex flex-col gap-0.5 rounded-xl bg-dark-surface-variant/90 p-2.5">
                    <span className="text-[11px] text-dark-on-surface-variant">Masuk</span>
                    <span className="text-xs font-semibold text-dark-income tabular-nums sm:text-sm">
                      {maskAmounts ? 'Rp ••••••' : formatCompactIdr(report.totalIncome)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-xl bg-dark-surface-variant/90 p-2.5">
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
                            <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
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
                {report.memberSplits.length > 0 && !isSinglePhase && (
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
          </ModalPortal>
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
