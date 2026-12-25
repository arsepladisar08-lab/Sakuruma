import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  EXPERIENCE_LEVELS,
  LIFE_PHASE_OPTIONS,
  getQuestsForLevel,
  type ExperienceLevel,
} from '../../lib/journeyStore';
import { MatIcon } from '../ui/StitchGraphics';
import { MicroCelebrationBurst } from '../ui/MicroCelebration';
import { SinglePhaseMissionsCard } from './SinglePhaseMissionsCard';

export function JourneyQuestCard() {
  const { journey, setActiveTab, claimJourneyLevelUp } = useApp();
  const [levelUpBurst, setLevelUpBurst] = useState(0);

  const phaseMeta = useMemo(
    () => LIFE_PHASE_OPTIONS.find((p) => p.id === journey?.life_phase) || LIFE_PHASE_OPTIONS[1],
    [journey?.life_phase]
  );

  const levelMeta = useMemo(
    () => EXPERIENCE_LEVELS.find((l) => l.level === journey?.current_level) || EXPERIENCE_LEVELS[0],
    [journey?.current_level]
  );

  if (!journey) return null;

  const currentQuests = getQuestsForLevel(journey.current_level);
  const completedSet = new Set(journey.completed_quests || []);
  const doneCount = currentQuests.filter((q) => completedSet.has(q.id)).length;
  const allCurrentDone = currentQuests.length > 0 && doneCount >= currentQuests.length;
  const isMaxLevel = journey.current_level >= 4;
  const pct = isMaxLevel ? 100 : currentQuests.length > 0 ? Math.round((doneCount / currentQuests.length) * 100) : 0;
  const nextLevel = Math.min(4, journey.current_level + 1) as ExperienceLevel;

  const handleClaimLevelUp = async () => {
    setLevelUpBurst((c) => c + 1);
    await claimJourneyLevelUp();
  };

  return (
    <section className="card-surface relative overflow-hidden rounded-3xl border border-line bg-surface p-4 sm:p-5">
      <MicroCelebrationBurst triggerKey={levelUpBurst} moment="LEVEL_UP" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-pastel-sky text-pastel-sky-ink">
            <MatIcon name="military_tech" size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-ink">{levelMeta.title}</span>
              <span className="rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-bold text-pastel-sage-ink">
                {phaseMeta.title}
              </span>
            </div>
            <div className="text-[11px] text-muted">
              {journey.xp_points} XP •{' '}
              {isMaxLevel
                ? 'Seluruh level & fitur Sakuruma telah terbuka'
                : `${doneCount}/${currentQuests.length} misi selesai menuju Level ${nextLevel}`}
            </div>
          </div>
        </div>

        {!isMaxLevel && allCurrentDone && (
          <button
            type="button"
            onClick={() => void handleClaimLevelUp()}
            className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-income px-4 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <MatIcon name="auto_awesome" size={16} />
            <span>Naik ke Level {nextLevel}!</span>
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-elevated">
        <div
          className="h-full rounded-full bg-accent transition-all duration-500"
          style={{ width: `${Math.max(8, pct)}%` }}
        />
      </div>

      {/* Active Level Quests (Zero Skip Shortcut!) */}
      {!isMaxLevel && (
        <div className="mt-3.5 grid gap-2 sm:grid-cols-3">
          {currentQuests.map((q) => {
            const done = completedSet.has(q.id);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  if (!done && q.targetTab) setActiveTab(q.targetTab);
                }}
                className={`flex items-start gap-2 rounded-2xl border p-3 text-left transition-colors ${
                  done
                    ? 'border-emerald-300/60 bg-pastel-sage/35 dark:border-emerald-700/40'
                    : 'border-line bg-canvas/70 hover:border-accent/40'
                }`}
              >
                <MatIcon
                  name={done ? 'check_circle' : 'radio_button_unchecked'}
                  size={17}
                  className={`mt-0.5 shrink-0 ${done ? 'text-income' : 'text-muted'}`}
                />
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-semibold ${done ? 'text-ink line-through opacity-80' : 'text-ink'}`}>
                    {q.title}
                  </div>
                  <div className="mt-0.5 text-[10px] leading-snug text-muted">{q.description}</div>
                  <div className="mt-1 text-[10px] font-bold text-accent">+{q.xp} XP</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* TAHAP 10.1: Misi khusus fase Individu / Mandiri */}
      {journey.life_phase === 'SINGLE' && <SinglePhaseMissionsCard />}
    </section>
  );
}
