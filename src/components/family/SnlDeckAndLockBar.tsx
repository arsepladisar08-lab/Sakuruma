import { MatIcon } from '../ui/StitchGraphics';
import type { SnlDeckMode } from '../../lib/snakesLadders';

interface SnlDeckAndLockBarProps {
  deckMode: SnlDeckMode;
  muted: boolean;
  gameModeLocked: boolean;
  hasPinConfigured: boolean;
  onChangeDeckMode: (mode: SnlDeckMode) => void;
  onToggleMute: () => void;
  onToggleGameLock: () => void;
}

/**
 * Bar kontrol modular Ular Tangga (TAHAP 11.3 & 11.4):
 * - Pilihan Dek Pasutri vs Dek Anak (ramah anak, tanpa topik dewasa)
 * - Tombol Mute suara yang jelas terlihat
 * - Kunci Mode Permainan: saat aktif, keluar dari layar permainan wajib memasukkan PIN keluarga
 */
export function SnlDeckAndLockBar({
  deckMode,
  muted,
  gameModeLocked,
  hasPinConfigured,
  onChangeDeckMode,
  onToggleMute,
  onToggleGameLock,
}: SnlDeckAndLockBarProps) {
  return (
    <div
      data-testid="snl-deck-lock-bar"
      className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between"
    >
      {/* Pemilih Dek Pasutri vs Anak */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-muted">Pilih Dek:</span>
        <div
          role="group"
          aria-label="Pilih dek kartu Ular Tangga"
          className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas p-0.5"
        >
          {(
            [
              { id: 'PASUTRI', label: 'Dek Pasutri', icon: 'favorite' },
              { id: 'ANAK', label: 'Dek Anak', icon: 'child_care' },
            ] as const
          ).map((opt) => {
            const active = deckMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                data-testid={`snl-deck-${opt.id.toLowerCase()}`}
                onClick={() => onChangeDeckMode(opt.id)}
                className={`tactile inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-accent text-accent-on shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <MatIcon name={opt.icon} size={14} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tombol Mute & Kunci Mode Permainan (Wajib PIN saat keluar) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="snl-mute-toggle-btn"
          aria-pressed={muted}
          onClick={onToggleMute}
          className={`tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
            muted
              ? 'border-warning/40 bg-warning-soft text-warning'
              : 'border-line bg-canvas text-ink hover:bg-elevated'
          }`}
        >
          <MatIcon name={muted ? 'volume_off' : 'volume_up'} size={16} />
          <span>{muted ? 'Suara Mati (Mute)' : 'Suara Aktif'}</span>
        </button>

        <button
          type="button"
          data-testid="snl-game-lock-btn"
          onClick={onToggleGameLock}
          className={`tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
            gameModeLocked
              ? 'bg-dark-surface text-dark-on-surface shadow-xs dark:bg-accent dark:text-accent-on'
              : 'border border-accent/35 bg-accent-soft text-accent hover:opacity-90'
          }`}
        >
          <MatIcon name={gameModeLocked ? 'lock_open' : 'lock'} size={15} />
          <span>
            {gameModeLocked
              ? 'Keluar Mode Main (PIN)'
              : hasPinConfigured
              ? 'Kunci Mode Main (PIN)'
              : 'Aktifkan Kunci PIN'}
          </span>
        </button>
      </div>
    </div>
  );
}
