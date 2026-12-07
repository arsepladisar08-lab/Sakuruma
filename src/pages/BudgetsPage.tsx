import { useEffect, useState } from 'react';
import { Check, Pencil, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import type { DashboardSummaryData } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';

export default function BudgetsPage() {
  const { user, monthKey, refreshTick, triggerRefresh, showToast } = useApp();
  const [summary, setSummary] = useState<DashboardSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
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
    const res = await callGas<DashboardSummaryData>('dashboard.summary', { month_key: monthKey });
    setLoading(false);
    if (isGasSuccess(res) && res.data) setSummary(res.data);
  };

  useEffect(() => {
    load();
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

  if (loading) {
    return <div className="card-surface h-64 animate-pulse rounded-2xl bg-elevated/60" />;
  }

  if (!summary) {
    return (
      <div className="card-surface rounded-2xl p-6 text-center">
        <p className="text-sm font-semibold text-expense">Gagal memuat anggaran bulanan.</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-ink">Anggaran Bulanan</h1>
        <p className="text-xs text-muted">Pantau jatah pengeluaran per kategori untuk bulan berjalan</p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card-surface rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">Total Batas Anggaran</div>
          <div className="mt-1 text-xl font-extrabold text-ink">
            <MoneyText amount={summary.total_budget_limit} />
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">Total Terpakai</div>
          <div className="mt-1 text-xl font-extrabold text-expense">
            <MoneyText amount={summary.total_budget_spent} />
          </div>
        </div>
        <div className="card-surface rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">Sisa Jatah Bulan Ini</div>
          <div
            className={`mt-1 text-xl font-extrabold ${
              summary.total_budget_remaining < 0 ? 'text-expense' : 'text-income'
            }`}
          >
            <MoneyText amount={summary.total_budget_remaining} />
          </div>
        </div>
      </div>

      {/* Category Budget Cards */}
      {summary.budgets.length === 0 ? (
        <div className="card-surface rounded-2xl py-10 text-center text-sm text-muted">
          Admin belum mengatur pos anggaran untuk bulan ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {summary.budgets.map((b) => {
            const statusTone =
              b.usage_percent > 100
                ? { pill: 'bg-expense-soft text-expense', bar: 'bg-expense', label: 'Melebihi' }
                : b.usage_percent >= 80
                ? { pill: 'bg-warning-soft text-warning', bar: 'bg-warning', label: 'Mendekati Batas' }
                : { pill: 'bg-income-soft text-income', bar: 'bg-income', label: 'Aman' };

            const isEditing = editingKey === b.category_key;

            return (
              <div key={b.category_key} className="card-surface rounded-2xl p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-ink">{b.label}</h2>
                    <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusTone.pill}`}>
                      {statusTone.label} · <span className="tabular-nums">{b.usage_percent}%</span>
                    </span>
                  </div>

                  {user?.role === 'ADMIN' && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKey(b.category_key);
                        setLimitInput(String(b.monthly_limit));
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-muted hover:bg-elevated hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Ubah Batas
                    </button>
                  )}
                </div>

                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-elevated">
                  <div
                    className={`h-full rounded-full ${statusTone.bar}`}
                    style={{ width: `${Math.min(100, Math.max(0, b.usage_percent))}%` }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted">
                    Terpakai <MoneyText amount={b.spent_amount} className="font-bold text-ink" /> dari{' '}
                    <MoneyText amount={b.monthly_limit} className="font-bold text-ink" />
                  </span>
                  <span className={b.remaining_amount < 0 ? 'font-bold text-expense' : 'font-bold text-income'}>
                    {b.remaining_amount >= 0 ? 'Sisa ' : 'Lebih '}
                    <MoneyText amount={Math.abs(b.remaining_amount)} />
                  </span>
                </div>

                {isEditing && (
                  <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Batas bulanan ${b.label}`}
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      className="min-h-[40px] flex-1 rounded-xl border border-line bg-canvas px-3 text-sm font-bold text-ink tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveLimit(b.category_key)}
                      disabled={saving}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-accent px-3.5 text-xs font-bold text-accent-on"
                    >
                      <Check className="h-4 w-4" /> Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingKey(null)}
                      className="min-h-[40px] rounded-xl border border-line px-3 text-xs font-semibold text-muted"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
