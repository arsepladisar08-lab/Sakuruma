import { useApp } from '../../context/AppContext';
import { SINGLE_PHASE_MISSIONS, type SinglePhaseMission } from '../../lib/singlePhaseMissions';
import { MatIcon } from '../ui/StitchGraphics';

const TONE_MAP: Record<SinglePhaseMission['tone'], { box: string; icon: string }> = {
  sage: {
    box: 'border-pastel-sage-line/80 bg-pastel-sage/35 hover:border-pastel-sage-ink/40',
    icon: 'bg-pastel-sage text-pastel-sage-ink',
  },
  peach: {
    box: 'border-pastel-peach-line/80 bg-pastel-peach/35 hover:border-pastel-peach-ink/40',
    icon: 'bg-pastel-peach text-pastel-peach-ink',
  },
  butter: {
    box: 'border-pastel-butter-line/80 bg-pastel-butter/40 hover:border-pastel-butter-ink/40',
    icon: 'bg-pastel-butter text-pastel-butter-ink',
  },
  sky: {
    box: 'border-pastel-sky-line/80 bg-pastel-sky/35 hover:border-pastel-sky-ink/40',
    icon: 'bg-pastel-sky text-pastel-sky-ink',
  },
};

/**
 * TAHAP 10.1 — Misi khusus fase Individu / Mandiri (Single):
 * Dana Darurat 6×, Dana Senang-Senang, Bakti Orang Tua, dan Dana Masa Depan.
 */
export function SinglePhaseMissionsCard() {
  const { setActiveTab } = useApp();

  return (
    <div className="mt-4 border-t border-line/70 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Misi Fase Mandiri
          </p>
          <p className="text-xs text-muted">
            Empat fondasi tenang sebelum melangkah ke babak berikutnya — menu Berdua &amp; Keluarga
            dilipat agar fokusmu tetap rapi.
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {SINGLE_PHASE_MISSIONS.map((mission) => {
          const style = TONE_MAP[mission.tone];
          return (
            <button
              key={mission.id}
              type="button"
              onClick={() => setActiveTab(mission.targetTab)}
              className={`tactile flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${style.box}`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.icon}`}
              >
                <MatIcon name={mission.icon} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-ink">{mission.title}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{mission.subtitle}</p>
                <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-accent">
                  <span>{mission.actionLabel}</span>
                  <MatIcon name="arrow_forward" size={13} />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
