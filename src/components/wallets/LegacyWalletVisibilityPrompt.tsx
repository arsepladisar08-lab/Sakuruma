import { useState } from 'react';
import type { WalletRecord, WalletVisibility } from '../../types/contract';
import { SHEETS_HONEST_PRIVACY_NOTE } from '../../lib/walletVisibility';
import { MatIcon } from '../ui/StitchGraphics';

interface LegacyWalletVisibilityPromptProps {
  wallets: WalletRecord[];
  isSheetsMode: boolean;
  onChooseVisibility: (wallet: WalletRecord, nextVisibility: WalletVisibility) => Promise<void>;
}

const CHOICES: ReadonlyArray<{
  value: WalletVisibility;
  label: string;
  desc: string;
  icon: string;
}> = [
  {
    value: 'PERSONAL',
    label: 'Pribadi',
    desc: 'Hanya aku yang melihat rinciannya',
    icon: 'lock',
  },
  {
    value: 'TRANSPARENT',
    label: 'Transparan',
    desc: 'Pasangan hanya bisa melihat',
    icon: 'visibility',
  },
  {
    value: 'SHARED',
    label: 'Tetap Bersama',
    desc: 'Dikelola & dicatat berdua',
    icon: 'group',
  },
];

/**
 * Prompt satu kali untuk pemilik dompet lama dengan ownership_type === 'PERSONAL'
 * yang masih memiliki visibility === 'SHARED'. Tidak pernah mengubah diam-diam.
 */
export function LegacyWalletVisibilityPrompt({
  wallets,
  isSheetsMode,
  onChooseVisibility,
}: LegacyWalletVisibilityPromptProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (wallets.length === 0) return null;

  const handlePick = async (wallet: WalletRecord, nextVis: WalletVisibility) => {
    if (busyId) return;
    setBusyId(wallet.wallet_id);
    try {
      await onChooseVisibility(wallet, nextVis);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      data-testid="legacy-wallet-visibility-prompt"
      className="card-surface rounded-2xl border border-pastel-butter-line bg-pastel-butter/45 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-accent shadow-xs">
          <MatIcon name="shield" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-ink">
            Pilih visibilitas dompet pribadimu (sekali saja)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Dompet di bawah sebelumnya bertanda <strong>Pribadi</strong>, namun saat pembaruan fitur
            privasi masih berstatus <strong>Bersama</strong> agar tidak memutus akses keluarga. Kami
            tidak mengubahnya diam-diam — silakan pilih setelan yang paling nyaman untukmu.
          </p>
        </div>
      </div>

      <ul className="mt-3.5 space-y-2.5">
        {wallets.map((w) => {
          const isBusy = busyId === w.wallet_id;
          return (
            <li
              key={w.wallet_id}
              data-testid={`legacy-wallet-prompt-item-${w.wallet_id}`}
              className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{w.name}</p>
                <p className="text-[11px] text-muted">
                  Status saat ini: Bersama (asal Pribadi)
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CHOICES.map((choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => void handlePick(w, choice.value)}
                    title={choice.desc}
                    className={`tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      choice.value === 'PERSONAL'
                        ? 'border-accent/40 bg-accent-soft text-accent hover:bg-accent hover:text-accent-on'
                        : 'border-line bg-canvas text-ink hover:border-accent/40 hover:bg-elevated'
                    }`}
                  >
                    <MatIcon name={choice.icon} size={15} />
                    <span>{isBusy ? 'Menyimpan...' : choice.label}</span>
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      {isSheetsMode && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
          {SHEETS_HONEST_PRIVACY_NOTE}
        </p>
      )}
    </section>
  );
}
