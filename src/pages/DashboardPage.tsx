import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, isGasSuccess } from '../lib/gasClient';
import { formatShortDate } from '../lib/format';
import type { DashboardSummaryData } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { ReceiptLinkButton } from '../components/tx/ReceiptLinkButton';

const DISMISS_KEY = 'sakuruma_dismissed_reminders';

function getWarmGreeting(): { title: string; subtitle: string } {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) {
    return {
      title: 'Selamat pagi',
      subtitle: 'Semoga hari ini lancar. Yuk cek singkat kondisi dompet & jatah belanja keluarga.',
    };
  }
  if (hour >= 11 && hour < 15) {
    return {
      title: 'Selamat siang',
      subtitle: 'Ada belanja atau transfer siang ini? Catat cepat biar tidak lupa nanti malam.',
    };
  }
  if (hour >= 15 && hour < 19) {
    return {
      title: 'Selamat sore',
      subtitle: 'Waktunya rehat sejenak. Semua catatan berdua tetap rapi di rumah sendiri.',
    };
  }
  return {
    title: 'Selamat malam',
    subtitle: 'Sebelum istirahat, pastikan struk belanja hari ini sudah tersimpan aman.',
  };
}

interface SmartReminder {
  id: string;
  tone: 'warning' | 'accent' | 'income';
  text: string;
  ctaLabel: string;
  onAction: () => void;
}

export function DashboardPage() {
  const { user, monthKey, scope, refreshTick, setActiveTab, openQuickEntry } = useApp();
  const [data, setData] = useState<DashboardSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem(DISMISS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    const res = await callGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey });
    setLoading(false);
    if (isGasSuccess(res) && res.data) {
      setData(res.data);
    } else {
      setError(res.message || 'Gagal memuat ringkasan dasbor.');
    }
  };

  useEffect(() => {
    load();
  }, [monthKey, refreshTick]);

  const dismissReminder = (id: string) => {
    setDismissedIds((prev) => {
      const next = [...prev, id];
      try {
        sessionStorage.setItem(DISMISS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const greeting = useMemo(() => getWarmGreeting(), []);

  const reminders = useMemo<SmartReminder[]>(() => {
    if (!data) return [];
    const list: SmartReminder[] = [];

    const riskyBudget = data.budgets.find((b) => b.usage_percent >= 80);
    if (riskyBudget) {
      list.push({
        id: `budget-${riskyBudget.category_key}`,
        tone: 'warning',
        text: `Pos ${riskyBudget.label} sudah terpakai ${riskyBudget.usage_percent}% bulan ini — yuk cek bareng.`,
        ctaLabel: 'Lihat Anggaran',
        onAction: () => setActiveTab('budgets'),
      });
    }

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const hasTodayTx = data.recent_transactions.some((t) =>
      String(t.occurred_at).startsWith(todayPrefix)
    );
    if (!hasTodayTx) {
      list.push({
        id: `no-tx-${todayPrefix}`,
        tone: 'accent',
        text: 'Belum ada catatan transaksi hari ini — ada pengeluaran yang perlu disimpan?',
        ctaLabel: 'Catat Sekarang',
        onAction: () => openQuickEntry({ txType: 'EXPENSE' }),
      });
    }

    const activeGoal = data.goals.find((g) => g.status === 'ACTIVE' && g.target_amount > 0);
    if (activeGoal) {
      const pct = Math.min(100, Math.round((activeGoal.current_amount / activeGoal.target_amount) * 100));
      list.push({
        id: `goal-${activeGoal.goal_id}`,
        tone: 'income',
        text: `Target "${activeGoal.title}" sudah mencapai ${pct}% — mau sisihkan tabungan hari ini?`,
        ctaLabel: 'Sisihkan Tabungan',
        onAction: () => openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: activeGoal.goal_id }),
      });
    }

    return list.filter((r) => !dismissedIds.includes(r.id)).slice(0, 2);
  }, [data, dismissedIds, openQuickEntry, setActiveTab]);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="card-surface h-28 animate-pulse rounded-2xl bg-elevated/60" />
        <div className="card-surface h-44 animate-pulse rounded-2xl bg-elevated/60" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="card-surface h-64 animate-pulse rounded-2xl bg-elevated/60" />
          <div className="card-surface h-64 animate-pulse rounded-2xl bg-elevated/60" />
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
          className="tactile mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
        </button>
      </div>
    );
  }

  const scopedWallets = data.wallets.filter(
    (w) => scope === 'ALL' || w.ownership_type === scope
  );
  const scopedWalletIds = new Set(scopedWallets.map((w) => w.wallet_id));
  const scopedBalance = scopedWallets.reduce((s, w) => s + w.current_balance, 0);
  const scopedTxs = data.recent_transactions.filter(
    (t) => scope === 'ALL' || scopedWalletIds.has(t.wallet_id)
  );

  const budgetPct =
    data.total_budget_limit > 0
      ? Math.round((data.total_budget_spent / data.total_budget_limit) * 100)
      : 0;

  const firstName = (user?.display_name || 'Keluarga').split(' ')[0];

  return (
    <div className="animate-stagger space-y-5">
      {/* Warm Family Greeting & Interactive Smart Reminders */}
      <section className="card-surface relative overflow-hidden rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ruang Keluarga Sakuruma</span>
            </div>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              {greeting.title}, {firstName}
            </h1>
            <p className="mt-0.5 text-xs text-muted sm:text-sm">{greeting.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
            className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent-soft px-3.5 text-xs font-bold text-accent hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Catat Cepat
          </button>
        </div>

        {reminders.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className={`flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5 text-xs ${
                  rem.tone === 'warning'
                    ? 'bg-warning-soft/70 text-ink'
                    : rem.tone === 'income'
                    ? 'bg-income-soft/70 text-ink'
                    : 'bg-elevated/80 text-ink'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {rem.tone === 'warning' ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  ) : rem.tone === 'income' ? (
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-income" />
                  ) : (
                    <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  )}
                  <div className="space-y-1">
                    <p className="font-medium leading-snug text-ink">{rem.text}</p>
                    <button
                      type="button"
                      onClick={rem.onAction}
                      className="inline-flex items-center gap-1 font-bold text-accent hover:underline"
                    >
                      <span>{rem.ctaLabel}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissReminder(rem.id)}
                  aria-label="Tutup pengingat ini"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Hero Card: Sisa Jatah Anggaran Bulan Ini + 3-Stat Strip */}
      <section className="card-surface card-interactive grid grid-cols-1 gap-5 rounded-2xl p-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="text-xs font-semibold text-muted">Sisa Jatah Anggaran Bulan Ini</p>
          <div className="mt-1 text-3xl font-extrabold tracking-tight text-ink">
            <MoneyText amount={data.total_budget_remaining} animate />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                budgetPct > 100
                  ? 'bg-expense-soft text-expense'
                  : budgetPct >= 80
                  ? 'bg-warning-soft text-warning'
                  : 'bg-income-soft text-income'
              }`}
            >
              {budgetPct > 100 ? 'Melebihi batas' : budgetPct >= 80 ? 'Mendekati batas' : 'Aman'} ·{' '}
              <span className="tabular-nums">{budgetPct}%</span> terpakai
            </span>
            <span className="text-muted">
              Terpakai <MoneyText amount={data.total_budget_spent} className="font-semibold text-ink" /> dari{' '}
              <MoneyText amount={data.total_budget_limit} className="font-semibold text-ink" />
            </span>
          </div>
          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-elevated">
            <div
              className={`animate-progress-fill h-full rounded-full transition-[width] duration-500 ease-out ${
                budgetPct > 100 ? 'bg-expense' : budgetPct >= 80 ? 'bg-warning' : 'bg-accent'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, budgetPct))}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col justify-center space-y-2.5 border-t border-line pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">
              Total Saldo ({scope === 'ALL' ? 'Semua' : scope === 'SHARED' ? 'Bersama' : 'Pribadi'})
            </span>
            <MoneyText amount={scopedBalance} animate className="font-bold text-ink" />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Pemasukan Bulan Ini</span>
            <MoneyText amount={data.total_income} animate className="font-bold text-income" />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Pengeluaran Bulan Ini</span>
            <MoneyText amount={data.total_expense} animate className="font-bold text-expense" />
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2 text-sm">
            <span className="font-semibold text-ink">Arus Kas Bersih</span>
            <MoneyText
              amount={data.net_cashflow}
              signed
              animate
              className={`font-extrabold ${data.net_cashflow >= 0 ? 'text-income' : 'text-expense'}`}
            />
          </div>
        </div>
      </section>

      {/* Bento Middle Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface rounded-2xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Pos Anggaran Prioritas</h2>
            <button
              type="button"
              onClick={() => setActiveTab('budgets')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <span>Lihat semua</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>

          {data.budgets.length === 0 ? (
            <p className="text-sm text-muted">Belum ada pos anggaran diatur untuk bulan ini.</p>
          ) : (
            <div className="space-y-4">
              {data.budgets.slice(0, 4).map((b) => {
                const barColor =
                  b.usage_percent > 100
                    ? 'bg-expense'
                    : b.usage_percent >= 80
                    ? 'bg-warning'
                    : 'bg-income';
                return (
                  <div key={b.category_key}>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-semibold text-ink">{b.label}</span>
                      <span className="text-muted">
                        {b.remaining_amount >= 0 ? 'Sisa ' : 'Melebihi '}
                        <MoneyText
                          amount={Math.abs(b.remaining_amount)}
                          className={`font-bold ${b.remaining_amount < 0 ? 'text-expense' : 'text-ink'}`}
                        />{' '}
                        (<span className="tabular-nums">{b.usage_percent}%</span>)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className={`animate-progress-fill h-full rounded-full transition-[width] duration-500 ease-out ${barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, b.usage_percent))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card-surface rounded-2xl p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Target Tabungan Bersama</h2>
            <button
              type="button"
              onClick={() => setActiveTab('goals')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <span>Kelola</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>

          {data.goals.length === 0 ? (
            <p className="text-sm text-muted">Belum ada target tabungan aktif.</p>
          ) : (
            <div className="space-y-4">
              {data.goals.slice(0, 3).map((g) => {
                const pct =
                  g.target_amount > 0
                    ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                    : 0;
                return (
                  <div key={g.goal_id} className="card-interactive rounded-xl border border-line bg-canvas/60 p-3.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">{g.title}</span>
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className="animate-progress-fill h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-muted">
                      <span>
                        <MoneyText amount={g.current_amount} className="font-semibold text-ink" /> /{' '}
                        <MoneyText amount={g.target_amount} />
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: g.goal_id })
                        }
                        className="tactile font-semibold text-accent hover:underline"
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
      </div>

      {/* Recent Household Activity */}
      <section className="card-surface rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Aktivitas Serumah Terbaru</h2>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className="group inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
          >
            <span>Semua transaksi</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </div>

        {scopedTxs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line py-8 text-center">
            <p className="text-sm font-semibold text-ink">Belum ada catatan di bulan ini</p>
            <p className="mt-1 text-xs text-muted">
              Mulai catat pengeluaran atau pemasukan keluarga agar ringkasan bulanan terisi.
            </p>
            <button
              type="button"
              onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
              className="tactile mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
            >
              <Plus className="h-4 w-4" /> Catat Transaksi Pertama
            </button>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {scopedTxs.slice(0, 5).map((tx) => {
              const wallet = data.wallets.find((w) => w.wallet_id === tx.wallet_id);
              const isOut = tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION';
              return (
                <div
                  key={tx.tx_id}
                  className="row-interactive -mx-2 flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 first:pt-2 last:pb-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{tx.note || tx.category_key}</span>
                      {wallet && (
                        <span className="rounded-full bg-elevated px-2 py-0.5 text-[11px] font-medium text-muted">
                          {wallet.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'} · {wallet.name}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted tabular-nums">
                      {formatShortDate(tx.occurred_at)} · {tx.created_by_name || tx.created_by}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {tx.receipt_url && <ReceiptLinkButton receiptUrl={tx.receipt_url} compact />}
                    <MoneyText
                      amount={isOut ? -tx.amount : tx.amount}
                      signed
                      className={`text-sm font-bold ${isOut ? 'text-expense' : 'text-income'}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
