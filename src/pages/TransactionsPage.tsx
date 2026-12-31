import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatIdr, formatShortDate, newIdempotencyKey } from '../lib/format';
import { getCategoryMeta, getToneClasses } from '../lib/stitchHelpers';
import {
  RECEIPT_LABEL_OPTIONS,
  extractReceiptTags,
  getReceiptLabelMeta,
  matchesReceiptLabelFilter,
  stripReceiptTagsForDisplay,
} from '../lib/receiptLabels';
import { buildCashflowAreaSeries } from '../lib/chartData';
import type { AppConfigData, ScopeFilter, TransactionRecord, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { ReceiptLinkButton } from '../components/tx/ReceiptLinkButton';
import { WalletBrandBadge } from '../components/ui/WalletBrandVisuals';
import { TransactionListSkeleton } from '../components/ui/SkeletonLoaders';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import { MatIcon } from '../components/ui/StitchGraphics';
import { CashflowAreaChart } from '../components/charts/LazyFinanceCharts';
import { AnimatedMoneyText } from '../components/ui/TextEffects';

const ImportTransactionsModal = lazy(() =>
  import('../components/tx/ImportTransactionsModal').then((m) => ({ default: m.ImportTransactionsModal }))
);

export default function TransactionsPage() {
  const {
    user,
    monthKey,
    scope,
    setScope,
    maskAmounts,
    refreshTick,
    openQuickEntry,
    triggerRefresh,
    journey,
    showToast,
  } = useApp();
  const isSinglePhase = journey?.life_phase === 'SINGLE';
  const isChildRole = user?.family_role === 'ANAK';
  const [txs, setTxs] = useState<TransactionRecord[]>([]);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [config, setConfig] = useState<AppConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterChip, setFilterChip] = useState<string>('ALL');
  const [filterWallet, setFilterWallet] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showFlowChart, setShowFlowChart] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<TransactionRecord | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const load = async () => {
    const cachedTxs = getCachedGas<{ transactions: TransactionRecord[] }>('tx.list', {
      month_key: monthKey,
      include_archived: includeArchived,
    });
    const cachedWallets = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    const cachedConfig = getCachedGas<AppConfigData>('config.get');

    if (cachedWallets?.wallets) setWallets(cachedWallets.wallets);
    if (cachedConfig) setConfig(cachedConfig);
    if (cachedTxs?.transactions) {
      setTxs(cachedTxs.transactions);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);

    const [tRes, wRes, cRes] = await Promise.all([
      callGas<{ transactions: TransactionRecord[] }>('tx.list', {
        month_key: monthKey,
        include_archived: includeArchived,
      }),
      callGas<{ wallets: WalletRecord[] }>('wallet.list'),
      callGas<AppConfigData>('config.get'),
    ]);
    setLoading(false);
    if (isGasSuccess(tRes) && tRes.data) {
      setTxs(tRes.data.transactions);
    } else if (!cachedTxs) {
      setError(tRes.message || 'Gagal memuat daftar transaksi.');
    }
    if (isGasSuccess(wRes) && wRes.data) setWallets(wRes.data.wallets);
    if (isGasSuccess(cRes) && cRes.data) setConfig(cRes.data);
  };

  useEffect(() => {
    void load();
  }, [monthKey, includeArchived, refreshTick]);

  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.wallet_id, w])), [wallets]);
  const categoryMap = useMemo(
    () => new Map((config?.categories || []).map((c) => [c.category_key, c.label])),
    [config]
  );

  // Build quick Stitch category chips from active expense categories + Pemasukan
  const categoryChips = useMemo(() => {
    const expenseCats = (config?.categories || [])
      .filter((c) => c.kind === 'EXPENSE' && c.is_active !== false)
      .slice(0, 4);
    return expenseCats.map((c) => ({
      id: `CAT:${c.category_key}`,
      label: c.label,
      meta: getCategoryMeta(c.category_key, 'EXPENSE'),
    }));
  }, [config]);

  const scopedBase = useMemo(() => {
    return txs.filter((tx) => {
      const w = walletMap.get(tx.wallet_id);
      if (scope !== 'ALL' && w && w.ownership_type !== scope) return false;
      return true;
    });
  }, [txs, walletMap, scope]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedBase.filter((tx) => {
      if (filterWallet !== 'ALL' && tx.wallet_id !== filterWallet) return false;
      if (filterChip === 'TYPE:INCOME' && tx.tx_type !== 'INCOME') return false;
      if (filterChip === 'TYPE:TRANSFER' && tx.tx_type !== 'TRANSFER') return false;
      if (filterChip === 'TAG:GARANSI' && !matchesReceiptLabelFilter(tx.note, 'GARANSI')) {
        return false;
      }
      if (filterChip === 'TAG:RESEP' && !matchesReceiptLabelFilter(tx.note, 'RESEP')) {
        return false;
      }
      if (filterChip.startsWith('CAT:')) {
        const key = filterChip.slice(4);
        if (tx.category_key !== key) return false;
      }
      if (q) {
        const catLabel = (categoryMap.get(tx.category_key) || tx.category_key).toLowerCase();
        const note = (tx.note || '').toLowerCase();
        const creator = (tx.created_by_name || tx.created_by || '').toLowerCase();
        const wName = (walletMap.get(tx.wallet_id)?.name || '').toLowerCase();
        const tagSearchHit =
          (q.includes('garansi') && matchesReceiptLabelFilter(tx.note, 'GARANSI')) ||
          ((q.includes('resep') || q.includes('medis') || q.includes('obat')) &&
            matchesReceiptLabelFilter(tx.note, 'RESEP'));
        if (
          !catLabel.includes(q) &&
          !note.includes(q) &&
          !creator.includes(q) &&
          !wName.includes(q) &&
          !tagSearchHit
        ) {
          return false;
        }
      }
      return true;
    });
  }, [scopedBase, filterWallet, filterChip, searchQuery, categoryMap, walletMap]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.is_archived) continue;
      if (tx.tx_type === 'INCOME') income += tx.amount;
      else if (tx.tx_type === 'EXPENSE') expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const cashflowSeries = useMemo(
    () => buildCashflowAreaSeries(filtered, monthKey),
    [filtered, monthKey]
  );

  const handleConfirmArchive = async (pin: string) => {
    if (!archiveTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas(
      'tx.archive',
      { tx_id: archiveTarget.tx_id },
      { pin, idempotencyKey: newIdempotencyKey() }
    );
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Transaksi diarsipkan & saldo dikembalikan otomatis.', 'success');
      setArchiveTarget(null);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* Warm Editorial Sanctuary Header */}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
            {isSinglePhase ? 'Catatan Mandirimu' : 'Catatan Keluarga'}
          </span>
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
            Semua Transaksi
          </h1>
          <p className="text-xs text-muted sm:text-[13px]">
            Setiap catatan kecil membantu melihat pola belanja dengan tenang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-[var(--shadow-card)] transition hover:bg-elevated/70"
          >
            <MatIcon name="upload_file" size={16} className="text-income" />
            <span>Impor Excel / Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
            className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on md:hidden"
          >
            <MatIcon name="add" size={17} />
            <span>Catat</span>
          </button>
        </div>
      </section>

      {/* Proportional Single Summary Strip + Balanced On-Demand Cashflow Frame (Desktop & Mobile) */}
      {!loading && !error && (
        <section className="flex flex-col gap-3">
          <div className="hero-terracotta-glow flex flex-col gap-3.5 rounded-[22px] border border-dark-outline-variant px-4 py-4 text-dark-on-surface sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
            {/* Mobile Compact Header Row inside Strip */}
            <div className="flex items-center justify-between gap-2 lg:hidden">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-dark-on-surface-variant tabular-nums">
                Ringkasan · {filtered.length} catatan
              </span>
              <button
                type="button"
                onClick={() => setShowFlowChart((prev) => !prev)}
                aria-expanded={showFlowChart}
                className="tactile inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-[11px] font-semibold text-dark-on-surface backdrop-blur-sm transition hover:bg-white/15"
              >
                <MatIcon name="show_chart" size={15} className="text-dark-warning" />
                <span>{showFlowChart ? 'Tutup Grafik' : 'Grafik'}</span>
              </button>
            </div>

            {/* Single Balanced 3-Column Metric Strip */}
            <div className="grid flex-1 grid-cols-3 divide-x divide-white/10">
              <div className="flex min-w-0 flex-col gap-1 pr-2.5 sm:pr-4">
                <span className="inline-flex w-fit items-center rounded-full bg-dark-income-container px-2 py-0.5 text-[10px] font-semibold text-dark-income">
                  Masuk
                </span>
                <span className="truncate text-[13px] font-bold text-dark-on-surface tabular-nums sm:text-base lg:text-[17px]">
                  <AnimatedMoneyText amount={filteredSummary.income} />
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-1 px-2.5 sm:px-4">
                <span className="inline-flex w-fit items-center rounded-full bg-[#3B1E1C] px-2 py-0.5 text-[10px] font-semibold text-dark-expense">
                  Keluar
                </span>
                <span className="truncate text-[13px] font-bold text-dark-on-surface tabular-nums sm:text-base lg:text-[17px]">
                  <AnimatedMoneyText amount={filteredSummary.expense} />
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-1 pl-2.5 sm:pl-4">
                <span className="inline-flex w-fit items-center rounded-full bg-[#382A14] px-2 py-0.5 text-[10px] font-semibold text-dark-warning">
                  Bersih
                </span>
                <span className="truncate text-[13px] font-bold text-dark-on-surface tabular-nums sm:text-base lg:text-[17px]">
                  <AnimatedMoneyText amount={filteredSummary.net} signed />
                </span>
              </div>
            </div>

            {/* Desktop Action Toggle */}
            <div className="hidden shrink-0 items-center gap-3 border-l border-white/10 pl-5 lg:flex">
              <div className="text-right">
                <div className="text-[11px] font-medium text-dark-on-surface-variant">Tercatat</div>
                <div className="text-sm font-bold text-dark-on-surface tabular-nums">{filtered.length} transaksi</div>
              </div>
              <button
                type="button"
                onClick={() => setShowFlowChart((prev) => !prev)}
                aria-expanded={showFlowChart}
                className="tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-semibold text-dark-on-surface backdrop-blur-sm transition hover:bg-white/15"
              >
                <MatIcon name="show_chart" size={16} className="text-dark-warning" />
                <span>{showFlowChart ? 'Tutup Grafik' : 'Lihat Grafik'}</span>
              </button>
            </div>
          </div>

          {showFlowChart && (
            <div className="w-full overflow-hidden rounded-[22px]">
              <CashflowAreaChart
                series={cashflowSeries}
                maskAmounts={maskAmounts}
                compact
                title="Pola Arus Kas Terfilter"
                subtitle="Mengikuti pencarian, dompet, dan kategori aktif"
              />
            </div>
          )}
        </section>
      )}

      {/* Search + Category Chips + Secondary Filters (Stitch 1:1) */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-md">
            <MatIcon
              name="search"
              size={20}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari transaksi, kategori, garansi, atau resep..."
              aria-label="Cari transaksi, kategori, garansi, atau resep"
              className="min-h-[48px] w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm text-ink transition focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isChildRole && !isSinglePhase && (
              <div
                role="tablist"
                data-testid="transactions-scope-filter"
                aria-label="Filter cakupan dompet transaksi"
                className="inline-flex items-center gap-0.5 rounded-full border border-line bg-elevated p-1"
              >
                {(
                  [
                    { value: 'ALL', label: 'Semua' },
                    { value: 'SHARED', label: 'Bersama' },
                    { value: 'PERSONAL', label: 'Pribadi' },
                  ] as Array<{ value: ScopeFilter; label: string }>
                ).map((opt) => {
                  const active = scope === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setScope(opt.value)}
                      className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <select
              aria-label="Filter dompet"
              value={filterWallet}
              onChange={(e) => setFilterWallet(e.target.value)}
              className="min-h-[44px] rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink"
            >
              <option value="ALL">Semua Dompet</option>
              {wallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name}
                </option>
              ))}
            </select>

            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-muted hover:text-ink">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="h-4 w-4 rounded border-line accent-accent"
              />
              <span>Arsip</span>
            </label>
          </div>
        </div>

        {/* Category Filter Pill Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterChip('ALL')}
            className={`tactile min-h-[42px] rounded-full px-4 text-xs font-semibold transition-colors ${
              filterChip === 'ALL'
                ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                : 'border border-line bg-surface text-ink hover:bg-elevated'
            }`}
          >
            Semua
          </button>

          {categoryChips.map((chip) => {
            const active = filterChip === chip.id;
            const iconTone =
              chip.meta.tone === 'warning'
                ? 'text-warning'
                : chip.meta.tone === 'income'
                ? 'text-income'
                : 'text-accent';
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterChip(active ? 'ALL' : chip.id)}
                className={`tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                    : 'border border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <MatIcon name={chip.meta.icon} size={16} className={active ? 'text-dark-primary' : iconTone} />
                <span>{chip.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setFilterChip(filterChip === 'TYPE:INCOME' ? 'ALL' : 'TYPE:INCOME')}
            className={`tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
              filterChip === 'TYPE:INCOME'
                ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                : 'border border-line bg-surface text-ink hover:bg-elevated'
            }`}
          >
            <MatIcon
              name="payments"
              size={16}
              className={filterChip === 'TYPE:INCOME' ? 'text-dark-income' : 'text-income'}
            />
            <span>Pemasukan</span>
          </button>

          {RECEIPT_LABEL_OPTIONS.map((opt) => {
            const chipId = `TAG:${opt.id}`;
            const active = filterChip === chipId;
            return (
              <button
                key={chipId}
                type="button"
                onClick={() => setFilterChip(active ? 'ALL' : chipId)}
                className={`tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                    : 'border border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <MatIcon
                  name={opt.icon}
                  size={16}
                  className={active ? 'text-dark-primary' : 'text-accent'}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Grouped Daily Transaction List with Sticky Headers & Subtotals */}
      {loading ? (
        <TransactionListSkeleton />
      ) : error ? (
        <div className="card-surface rounded-2xl p-6 text-center">
          <p className="text-sm font-semibold text-expense">{error}</p>
          <button
            type="button"
            onClick={load}
            className="tactile mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
          >
            <MatIcon name="refresh" size={16} />
            <span>Muat Ulang</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-surface rounded-2xl py-12 text-center">
          <p className="text-sm font-bold text-ink">Tidak ada transaksi yang cocok</p>
          <p className="mt-1 text-xs text-muted">Coba ubah pencarian/filter atau catat transaksi baru.</p>
        </div>
      ) : (() => {
        const now = new Date();
        const pad2 = (n: number) => String(n).padStart(2, '0');
        const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
        const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        const yestStr = `${yest.getFullYear()}-${pad2(yest.getMonth() + 1)}-${pad2(yest.getDate())}`;

        const groups: Array<{
          dateKey: string;
          label: string;
          dayIncome: number;
          dayExpense: number;
          items: typeof filtered;
        }> = [];
        const byDay = new Map<string, (typeof groups)[number]>();

        for (const tx of filtered) {
          const rawDate = (tx.occurred_at || '').slice(0, 10) || 'tanpa-tanggal';
          let grp = byDay.get(rawDate);
          if (!grp) {
            let label = formatShortDate(tx.occurred_at);
            if (rawDate === todayStr) label = `Hari Ini · ${label}`;
            else if (rawDate === yestStr) label = `Kemarin · ${label}`;
            grp = { dateKey: rawDate, label, dayIncome: 0, dayExpense: 0, items: [] };
            byDay.set(rawDate, grp);
            groups.push(grp);
          }
          grp.items.push(tx);
          if (!tx.is_archived) {
            if (tx.tx_type === 'INCOME') grp.dayIncome += tx.amount;
            else if (tx.tx_type === 'EXPENSE') grp.dayExpense += tx.amount;
          }
        }

        return (
        <>
          <section className="flex flex-col gap-3.5" aria-label="Daftar transaksi tersimpan">
            {groups.map((grp) => (
              <div
                key={grp.dateKey}
                className="card-surface overflow-hidden rounded-2xl border border-line bg-surface shadow-xs"
              >
                {/* Clean Static Date Group Header + Count + Daily Subtotal */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 bg-elevated/75 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tracking-tight text-ink">{grp.label}</span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted tabular-nums">
                      {grp.items.length} item
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-bold tabular-nums">
                    {grp.dayIncome > 0 && (
                      <span className="text-income">
                        +<MoneyText amount={grp.dayIncome} />
                      </span>
                    )}
                    {grp.dayExpense > 0 && (
                      <span className="text-expense">
                        -<MoneyText amount={grp.dayExpense} />
                      </span>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-line/70">
                  {grp.items.map((tx) => {
                    const w = walletMap.get(tx.wallet_id);
                    const catLabel = categoryMap.get(tx.category_key) || tx.category_key;
                    const isOut = tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
                    const isTransfer = tx.tx_type === 'TRANSFER';
                    const meta = getCategoryMeta(tx.category_key, tx.tx_type);
                    const authorLabel = tx.created_by_name || tx.created_by || 'Anggota';
                    const authorInitial = authorLabel.trim().charAt(0).toUpperCase() || 'A';

                    return (
                      <div
                        key={tx.tx_id}
                        className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-canvas/60 ${
                          tx.is_archived ? 'opacity-55' : ''
                        }`}
                      >
                        {/* Left: Icon + Title + Balanced Compact Metadata */}
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${getToneClasses(
                              meta.tone
                            )}`}
                          >
                            <MatIcon name={meta.icon} size={20} />
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-semibold leading-snug text-ink">
                                {stripReceiptTagsForDisplay(tx.note) || catLabel}
                              </span>
                              {extractReceiptTags(tx.note).map((tag) => {
                                const tagMeta = getReceiptLabelMeta(tag);
                                return (
                                  <span
                                    key={tag}
                                    className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent"
                                  >
                                    <MatIcon name={tagMeta.icon} size={11} />
                                    <span>{tagMeta.shortLabel}</span>
                                  </span>
                                );
                              })}
                              {tx.is_archived && (
                                <span className="shrink-0 rounded-full bg-elevated px-2 py-0.5 text-[10px] font-bold text-muted">
                                  ARSIP
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                              <span className="font-medium text-muted">{catLabel}</span>
                              {w && (
                                <WalletBrandBadge
                                  name={w.name}
                                  ownershipType={w.ownership_type}
                                  size="xs"
                                  showLabel
                                />
                              )}
                              <span
                                title={`Dicatat oleh ${authorLabel}`}
                                className="inline-flex items-center gap-1 rounded-full bg-elevated/90 px-1.5 py-0.5 text-[10px] font-semibold text-muted"
                              >
                                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-accent/15 text-[9px] font-bold text-accent">
                                  {authorInitial}
                                </span>
                                <span className="max-w-[78px] truncate">{authorLabel}</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right: Nominal + Compact Action Icons (always cleanly aligned) */}
                        <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2.5">
                          <MoneyText
                            amount={isOut ? -tx.amount : tx.amount}
                            signed={!isTransfer}
                            className={`text-sm font-bold tabular-nums sm:text-[15px] ${
                              isTransfer ? 'text-accent' : isOut ? 'text-expense' : 'text-income'
                            }`}
                          />

                          {(tx.receipt_url || (user?.role === 'ADMIN' && !tx.is_archived)) && (
                            <div className="flex items-center gap-1">
                              {tx.receipt_url && (
                                <ReceiptLinkButton
                                  receiptUrl={tx.receipt_url}
                                  compact
                                  title={tx.note || catLabel}
                                  subtitle={`${formatShortDate(tx.occurred_at)} · ${formatIdr(tx.amount)}`}
                                />
                              )}
                              {user?.role === 'ADMIN' && !tx.is_archived && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPinError(null);
                                    setArchiveTarget(tx);
                                  }}
                                  aria-label={`Arsipkan transaksi ${tx.note || catLabel}`}
                                  title="Arsipkan transaksi (PIN Admin)"
                                  className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                                >
                                  <MatIcon name="archive" size={16} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          <p className="text-center text-xs text-muted tabular-nums">
            Menampilkan {filtered.length} dari {scopedBase.length} transaksi
          </p>
        </>
        );
      })()}

      <PinStepUpModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Transaksi"
        impactSummary={
          archiveTarget
            ? `Anda akan mengarsipkan transaksi ${formatIdr(archiveTarget.amount)} (${
                archiveTarget.note || archiveTarget.category_key
              }). Saldo dompet terkait akan dikembalikan otomatis secara DELTA_LOCK_ONLY.`
            : ''
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />

      {importModalOpen && (
        <Suspense fallback={null}>
          <ImportTransactionsModal
            open={importModalOpen}
            wallets={wallets}
            categories={config?.categories || []}
            onClose={() => setImportModalOpen(false)}
            onImported={() => {
              triggerRefresh();
              void load();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
