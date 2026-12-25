import type { PartnerPersonalAllocationSummary } from '../../types/contract';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';

interface PartnerPersonalAllocationCardProps {
  allocation?: PartnerPersonalAllocationSummary | null;
}

export function PartnerPersonalAllocationCard({
  allocation,
}: PartnerPersonalAllocationCardProps) {
  if (!allocation || allocation.wallet_count <= 0) return null;

  return (
    <section
      aria-label="Ringkasan alokasi pribadi pasangan"
      className="card-surface flex flex-col gap-3 rounded-2xl border border-pastel-lavender-line/80 bg-pastel-lavender/35 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-xs">
          <MatIcon name="lock" size={20} />
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-lavender-ink">
            Alokasi Pribadi Pasangan
          </span>
          <h3 className="text-sm font-bold text-ink">
            Total alokasi ({allocation.wallet_count} dompet pribadi)
          </h3>
          <p className="text-xs leading-relaxed text-muted">
            Nama dompet, rincian saldo per kantong, dan catatan transaksi pribadi pasangan tetap terjaga.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-pastel-lavender-line/60 pt-3 sm:border-t-0 sm:pt-0">
        <div className="flex flex-col">
          <span className="text-[11px] font-medium text-muted">Total Alokasi Aktif</span>
          <span className="text-base font-bold text-ink tabular-nums">
            <MoneyText amount={allocation.total_allocated_balance} />
          </span>
        </div>
        {allocation.monthly_allocation_inflow > 0 && (
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-muted">Alokasi Bulan Ini</span>
            <span className="text-sm font-semibold text-income tabular-nums">
              +<MoneyText amount={allocation.monthly_allocation_inflow} />
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
