import { useEffect, useState } from 'react';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, isGasSuccess } from '../lib/gasClient';
import { formatShortDate } from '../lib/format';
import type { DashboardSummaryData } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { ReceiptLinkButton } from '../components/tx/ReceiptLinkButton';

export function DashboardPage() {
  const { monthKey, scope, refreshTick, setActiveTab, openQuickEntry } = useApp();
  const [data, setData] = useState<DashboardSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) {
    return (
      <div className="space-y-5">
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
          className="mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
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

  return (
    <div className="space-y-5">
      {/* Hero Card: Sisa Jatah Anggaran Bulan Ini + 3-Stat Strip */}
      <section className="card-surface grid grid-cols-1 gap-5 rounded-2xl p-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="text-xs font-semibold text-muted">Sisa Jatah Anggaran Bulan Ini</p>
          <div className="mt-1 text-3xl font-extrabold tracking-tight text-ink">
            <MoneyText amount={data.total_budget_remaining} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-0.5 font-semibold ${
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
              className={`h-full rounded-full transition-all ${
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
            <MoneyText amount={scopedBalance} className="font-bold text-ink" />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Pemasukan Bulan Ini</span>
            <MoneyText amount={data.total_income} className="font-bold text-income" />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Pengeluaran Bulan Ini</span>
            <MoneyText amount={data.total_expense} className="font-bold text-expense" />
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2 text-sm">
            <span className="font-semibold text-ink">Arus Kas Bersih</span>
            <MoneyText
              amount={data.net_cashflow}
              signed
              className={`font-extrabold ${data.net_cashflow >= 0 ? 'text-income' : 'text-expense'}`}
            />
          </div>
        </div>
      </section>

      {/* Bento Middle Row: Priority Budgets + Shared Goals (NO Date Projection) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface rounded-2xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Pos Anggaran Prioritas</h2>
            <button
              type="button"
              onClick={() => setActiveTab('budgets')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <span>Lihat semua</span>
              <ArrowRight className="h-3.5 w-3.5" />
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
                        className={`h-full rounded-full ${barColor}`}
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <span>Kelola</span>
              <ArrowRight className="h-3.5 w-3.5" />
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
                  <div key={g.goal_id} className="rounded-xl border border-line bg-canvas/60 p-3.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">{g.title}</span>
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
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
      </div>

      {/* Recent Household Activity */}
      <section className="card-surface rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Aktivitas Serumah Terbaru</h2>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
          >
            <span>Semua transaksi</span>
            <ArrowRight className="h-3.5 w-3.5" />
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
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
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
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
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
