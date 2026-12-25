import { lazy, Suspense, useMemo, useState } from 'react';
import { computeSafeToSpend } from '../../lib/journeyStore';
import { summarizeUnpaidObligations } from '../../lib/obligationsAndSinkingFund';
import type { DashboardSummaryData, ObligationRecord } from '../../types/contract';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';

const PaydayAllocatorModal = lazy(() =>
  import('./PaydayAllocatorModal').then((m) => ({ default: m.PaydayAllocatorModal }))
);

interface BudgetsUangAmanBannerProps {
  monthKey: string;
  summary: DashboardSummaryData | null;
  obligations: ObligationRecord[];
}

/**
 * TAHAP 6.2 & 10.4 — Ringkasan langsung keterkaitan Kewajiban Bulanan (struktur TAHAP 2.1:
 * Tagihan, Setoran Target, dan Pos Berbagi) terhadap Uang Aman Hari Ini + Alokasi Gaji 1 Layar.
 */
export function BudgetsUangAmanBanner({
  monthKey,
  summary,
  obligations,
}: BudgetsUangAmanBannerProps) {
  const [paydayOpen, setPaydayOpen] = useState(false);

  const liquidBalance = useMemo(
    () => (summary?.wallets || []).reduce((acc, w) => acc + Number(w.current_balance || 0), 0),
    [summary?.wallets]
  );

  const obSummary = useMemo(() => summarizeUnpaidObligations(obligations), [obligations]);

  const safe = useMemo(
    () =>
      computeSafeToSpend({
        monthKey,
        totalBudgetLimit: summary?.total_budget_limit || 0,
        monthIncome: summary?.total_income || 0,
        monthExpense: summary?.total_expense || 0,
        liquidBalance,
        obligations,
      }),
    [monthKey, summary?.total_budget_limit, summary?.total_income, summary?.total_expense, liquidBalance, obligations]
  );

  if (!summary) return null;

  return (
    <>
      <div className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-income shadow-xs">
              <MatIcon name="spa" size={18} />
            </span>
            <div>
              <div className="text-xs font-bold text-ink">
                Tersambung Otomatis ke Uang Aman Hari Ini
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                Setiap tagihan, setoran rutin, dan pos berbagi yang belum lunas langsung disisihkan
                dari perhitungan Uang Aman agar tidak terpakai tanpa sengaja.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="rounded-xl border border-line/70 bg-surface px-3 py-2">
              <div className="text-[10px] font-medium text-muted">Kewajiban Belum Lunas</div>
              <div className="font-bold text-ink tabular-nums">
                <MoneyText amount={obSummary.unpaidTotal} />
              </div>
            </div>
            <div className="rounded-xl border border-income/30 bg-surface px-3 py-2">
              <div className="text-[10px] font-medium text-muted">Uang Aman / Hari</div>
              <div className="font-extrabold text-income tabular-nums">
                <MoneyText amount={safe.safePerDay} />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-surface/80 px-2.5 py-0.5 font-medium text-ink">
              Tagihan: <MoneyText amount={obSummary.unpaidBills} />
            </span>
            <span className="rounded-full bg-surface/80 px-2.5 py-0.5 font-medium text-ink">
              Setoran Target: <MoneyText amount={obSummary.unpaidGoalDeposits} />
            </span>
            <span className="rounded-full bg-surface/80 px-2.5 py-0.5 font-medium text-ink">
              Pos Berbagi: <MoneyText amount={obSummary.unpaidSharing} />
            </span>
          </div>

          <button
            type="button"
            onClick={() => setPaydayOpen(true)}
            className="tactile inline-flex items-center gap-1.5 rounded-full border border-pastel-sky-line bg-pastel-sky px-3 py-1 text-[11px] font-semibold text-pastel-sky-ink hover:opacity-95"
          >
            <MatIcon name="pie_chart" size={14} />
            <span>Alokasi Gaji (1 Layar)</span>
          </button>
        </div>
      </div>

      {paydayOpen && (
        <Suspense fallback={null}>
          <PaydayAllocatorModal
            open={paydayOpen}
            defaultSalaryIdr={summary.total_income || 0}
            onClose={() => setPaydayOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
