import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatMonthLabel, formatShortDate } from '../lib/format';
import {
  formatMonthNameOnly,
  getCategoryMeta,
  getDailyAverage,
  getGoalVisual,
  getToneClasses,
} from '../lib/stitchHelpers';
import type { DashboardSummaryData, TransactionRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { MatIcon } from '../components/ui/StitchGraphics';

export default function BudgetsPage() {
  const {
    user,
    monthKey,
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

  const load = async () => {
    const cached = getCachedGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey });
    if (cached) {
      setSummary(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const [sumRes, txRes] = await Promise.all([
      callGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey }),
      callGas<{ transactions: TransactionRecord[] }>('tx.list', {
        month_key: monthKey,
        include_archived: false,
      }),
    ]);
    setLoading(false);
    if (isGasSuccess(sumRes) && sumRes.data) setSummary(sumRes.data);
    if (isGasSuccess(txRes) && txRes.data?.transactions) setTxs(txRes.data.transactions);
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
      ? { label: `Melebihi · ${budgetPct}% terpakai`, pill: 'bg-expense-soft text-expense', bar: 'bg-expense' }
      : budgetPct >= 80
      ? { label: `Waspada · ${budgetPct}% terpakai`, pill: 'bg-warning-soft text-warning', bar: 'bg-warning' }
      : { label: `Aman · ${budgetPct}% terpakai`, pill: 'bg-income-soft text-income', bar: 'bg-accent' };

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* Stitch Editorial Header + 3-Tab Segmented Switcher */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Biar Nggak Boncos
          </span>
          <h1 className="text-[28px] font-bold leading-[34px] tracking-tight text-ink">
            Anggaran kita
          </h1>
          <p className="text-xs text-muted sm:text-sm">
            Lihat ke mana uang pergi, dan pantau sisa jatah setiap pos.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Mode tampilan anggaran"
          className="inline-flex w-full items-center gap-1 rounded-full border border-line bg-surface p-1 sm:w-auto"
        >
          {[
            { id: 'bujet' as const, label: 'Bujet' },
            { id: 'masuk' as const, label: 'Pemasukan' },
            { id: 'tabung' as const, label: 'Tabungan' },
          ].map((tabItem) => {
            const active = budgetsSubTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setBudgetsSubTab(tabItem.id)}
                className={`tactile min-h-[40px] flex-1 rounded-full px-4 text-xs font-semibold transition-colors sm:flex-none ${
                  active
                    ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* PANEL 1: BUJET */}
      {budgetsSubTab === 'bujet' && (
        <div className="flex flex-col gap-5 md:gap-6">
          {/* Summary Hero Card (Stitch 1:1) */}
          <section className="card-surface flex flex-col gap-4 rounded-2xl p-5 sm:p-6">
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
              <span className="text-[28px] font-bold leading-[36px] text-ink tabular-nums sm:text-[40px] sm:leading-[48px]">
                <MoneyText amount={summary.total_budget_remaining} />
              </span>
              <span className="text-sm text-muted tabular-nums">
                tersisa dari <MoneyText amount={summary.total_budget_limit} />
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-elevated">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ease-out ${heroStatus.bar}`}
                style={{ width: `${Math.min(100, Math.max(0, budgetPct))}%` }}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
              <div className="flex flex-col gap-0.5 rounded-xl bg-elevated p-3.5">
                <span className="text-[11px] font-medium text-muted">Total Batas Anggaran</span>
                <span className="text-base font-semibold text-ink tabular-nums">
                  <MoneyText amount={summary.total_budget_limit} />
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-xl bg-elevated p-3.5">
                <span className="text-[11px] font-medium text-muted">Total Terpakai</span>
                <span className="text-base font-semibold text-expense tabular-nums">
                  <MoneyText amount={summary.total_budget_spent} />
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-xl bg-elevated p-3.5">
                <span className="text-[11px] font-medium text-muted">Rata-rata per Hari</span>
                <span className="text-base font-semibold text-ink tabular-nums">
                  <MoneyText amount={dailyAvg} />
                </span>
              </div>
            </div>
          </section>

          {/* 2-Column Category Budget Cards with Icon Badges */}
          {summary.budgets.length === 0 ? (
            <div className="card-surface rounded-2xl py-10 text-center text-sm text-muted">
              Admin belum mengatur pos anggaran untuk bulan ini.
            </div>
          ) : (
            <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
              {summary.budgets.map((b) => {
                const isOver = b.remaining_amount < 0 || b.usage_percent > 100;
                const isWarn = !isOver && b.usage_percent >= 80;
                const statusTone = isOver
                  ? {
                      pill: 'bg-expense-soft text-expense',
                      iconBox: 'bg-expense-soft text-expense',
                      bar: 'bg-expense',
                      headline: 'text-expense',
                      label: 'Melebihi Batas',
                    }
                  : isWarn
                  ? {
                      pill: 'bg-warning-soft text-warning',
                      iconBox: 'bg-warning-soft text-warning',
                      bar: 'bg-warning',
                      headline: 'text-warning',
                      label: 'Mendekati Batas',
                    }
                  : {
                      pill: 'bg-income-soft text-income',
                      iconBox: 'bg-income-soft text-income',
                      bar: 'bg-income',
                      headline: 'text-ink',
                      label: 'Aman',
                    };

                const catMeta = getCategoryMeta(b.category_key, 'EXPENSE');
                const isEditing = editingKey === b.category_key;

                return (
                  <article
                    key={b.category_key}
                    className="card-surface flex h-full flex-col justify-between gap-3 rounded-2xl p-5 sm:p-6"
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
                      className={`text-[22px] font-semibold leading-7 tabular-nums ${statusTone.headline}`}
                    >
                      {isOver ? 'Melebihi ' : 'Sisa '}
                      <MoneyText amount={Math.abs(b.remaining_amount)} />
                    </p>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out ${statusTone.bar}`}
                        style={{ width: `${Math.min(100, Math.max(0, b.usage_percent))}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted tabular-nums">
                        Terpakai <MoneyText amount={b.spent_amount} /> /{' '}
                        <MoneyText amount={b.monthly_limit} />
                      </span>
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

                    {isEditing && (
                      <div className="mt-1 flex items-center gap-2 border-t border-line pt-3">
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Batas bulanan ${b.label}`}
                          value={limitInput}
                          onChange={(e) => setLimitInput(e.target.value)}
                          className="min-h-[42px] flex-1 rounded-xl border border-line bg-canvas px-3 text-sm font-bold text-ink tabular-nums"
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
                          className="min-h-[42px] rounded-xl border border-line px-3 text-xs font-semibold text-muted"
                        >
                          Batal
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* PANEL 2: PEMASUKAN (Stitch Member Split Style) */}
      {budgetsSubTab === 'masuk' && (
        <section className="flex flex-col gap-4 rounded-2xl border border-income/20 bg-income-soft/45 p-5 sm:p-6">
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

          <div className="flex items-center gap-2.5 rounded-xl bg-warning-soft/75 p-3 text-warning">
            <MatIcon name="lightbulb" size={18} />
            <span className="text-xs">
              Semua pemasukan tercatat otomatis ke Google Sheets keluarga agar saldo tetap sinkron.
            </span>
          </div>
        </section>
      )}

      {/* PANEL 3: TABUNGAN SUMMARY */}
      {budgetsSubTab === 'tabung' && (
        <section className="card-surface flex flex-col gap-4 rounded-2xl p-5 sm:p-6">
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
                    className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${getToneClasses(
                            vis.tone
                          )}`}
                        >
                          <MatIcon name={vis.icon} size={18} />
                        </span>
                        <span className="truncate text-sm font-semibold text-ink">{g.title}</span>
                      </div>
                      <span className="text-sm font-bold text-accent tabular-nums">{pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-elevated">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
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
                        className="font-semibold text-accent hover:underline"
                      >
                        + Tabung
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
