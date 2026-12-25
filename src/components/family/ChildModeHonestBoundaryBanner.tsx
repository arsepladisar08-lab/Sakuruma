import { HONEST_CHILD_MODE_BOUNDARY_NOTE, HONEST_PIN_BOUNDARY_NOTE } from '../../lib/appPinLock';
import { MatIcon } from '../ui/StitchGraphics';

interface ChildModeHonestBoundaryBannerProps {
  isChildRole: boolean;
  hasRegisteredPin: boolean;
  onLockNow?: () => void;
  onSetupPin?: () => void;
}

export function ChildModeHonestBoundaryBanner({
  isChildRole,
  hasRegisteredPin,
  onLockNow,
  onSetupPin,
}: ChildModeHonestBoundaryBannerProps) {
  return (
    <section
      aria-label="Batasan Mode Anak dan Kunci PIN"
      className="flex flex-col gap-3 rounded-2xl border border-pastel-sky-line/80 bg-pastel-sky/35 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-sky-ink shadow-xs">
          <MatIcon name={isChildRole ? 'child_care' : 'shield_person'} size={19} />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold text-ink">
            {isChildRole
              ? 'Ruang Anak Aktif (Terkunci Rapi di Dalam Aplikasi)'
              : 'Catatan Jujur tentang Mode Anak & Kunci PIN'}
          </p>
          <p className="text-[11px] leading-relaxed text-muted">
            {isChildRole ? HONEST_CHILD_MODE_BOUNDARY_NOTE : `${HONEST_CHILD_MODE_BOUNDARY_NOTE} ${HONEST_PIN_BOUNDARY_NOTE}`}
          </p>
        </div>
      </div>

      {!isChildRole && (onLockNow || onSetupPin) && (
        <div className="flex shrink-0 items-center gap-2">
          {hasRegisteredPin && onLockNow ? (
            <button
              type="button"
              onClick={onLockNow}
              className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
            >
              <MatIcon name="lock" size={15} />
              <span>Kunci Aplikasi</span>
            </button>
          ) : onSetupPin ? (
            <button
              type="button"
              onClick={onSetupPin}
              className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
            >
              <MatIcon name="pin" size={15} />
              <span>Atur PIN Cepat</span>
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
