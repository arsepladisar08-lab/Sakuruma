import {
  SHEETS_HONEST_PRIVACY_NOTE,
  WALLET_VISIBILITY_OPTIONS,
} from '../../lib/walletVisibility';
import type { WalletVisibility } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';

interface WalletVisibilitySelectorProps {
  value: WalletVisibility;
  onChange: (next: WalletVisibility) => void;
  isChildRole?: boolean;
  isSheetsMode?: boolean;
}

export function WalletVisibilitySelector({
  value,
  onChange,
  isChildRole = false,
  isSheetsMode = false,
}: WalletVisibilitySelectorProps) {
  const options = isChildRole
    ? WALLET_VISIBILITY_OPTIONS.filter((opt) => opt.value === 'PERSONAL')
    : WALLET_VISIBILITY_OPTIONS;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">Visibilitas Dompet di Keluarga</span>
        <span className="text-[11px] font-medium text-muted">Atur sesuai kenyamanan bersama</span>
      </div>

      <div role="radiogroup" aria-label="Pilih visibilitas dompet" className="flex flex-col gap-2">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`tactile flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-accent bg-accent-soft/50 shadow-xs'
                  : 'border-line bg-canvas hover:border-accent/40'
              }`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  active ? 'bg-accent text-accent-on' : 'bg-elevated text-muted'
                }`}
              >
                <MatIcon name={opt.icon} size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">{opt.label}</span>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted">
                    {opt.badgeLabel}
                  </span>
                </span>
                <span className="text-[11px] leading-relaxed text-muted">
                  {opt.shortDesc} {opt.partnerDesc}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-line bg-elevated/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
        <MatIcon name="info" size={16} className="mt-0.5 shrink-0 text-accent" />
        <span>
          <strong className="font-semibold text-ink">
            {isSheetsMode ? 'Catatan jujur mode Google Sheets: ' : 'Catatan transparansi: '}
          </strong>
          {SHEETS_HONEST_PRIVACY_NOTE}
        </span>
      </div>
    </div>
  );
}
