import { useEffect, useMemo, useState } from 'react';
import { getSessionToken, isDevSandboxToken } from '../../lib/gasClient';
import { fetchFamilyLicenseAndSyiar } from '../../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../../lib/lifetimeGate';
import { motion, useReducedMotion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import {
  EXPERIENCE_LEVELS,
  LIFE_PHASE_OPTIONS,
  getLifePhaseDisplayMeta,
  getQuestsForLevel,
  type ExperienceLevel,
} from '../../lib/journeyStore';
import { MatIcon } from '../ui/StitchGraphics';
import { MicroCelebrationBurst } from '../ui/MicroCelebration';
import { SPRING_SNAPPY } from '../ui/MotionPrimitives';
import { SinglePhaseMissionsCard } from './SinglePhaseMissionsCard';

const RANK_BADGES: Record<
  ExperienceLevel,
  { rankName: string; icon: string; accent: string; glow: string }
> = {
  1: {
    rankName: 'Perintis Tenang',
    icon: 'explore',
    accent: 'from-[#E7B354] to-[#C98A2E]',
    glow: 'rgba(231, 179, 84, 0.28)',
  },
  2: {
    rankName: 'Penjaga Ritme',
    icon: 'shield',
    accent: 'from-[#4E9F76] to-[#2E7D5B]',
    glow: 'rgba(78, 159, 118, 0.28)',
  },
  3: {
    rankName: 'Arsitek Rumah',
    icon: 'fort',
    accent: 'from-[#D96B43] to-[#AE421F]',
    glow: 'rgba(174, 66, 31, 0.32)',
  },
  4: {
    rankName: 'Maha Sakuruma',
    icon: 'workspace_premium',
    accent: 'from-[#F5CC70] to-[#C88424]',
    glow: 'rgba(245, 204, 112, 0.36)',
  },
};

const QUEST_ICONS = ['auto_stories', 'savings', 'flag', 'stars'] as const;
const QUEST_ACCENTS = [
  'bg-pastel-peach text-pastel-peach-ink border-pastel-peach-line',
  'bg-pastel-sky text-pastel-sky-ink border-pastel-sky-line',
  'bg-pastel-butter text-pastel-butter-ink border-pastel-butter-line',
] as const;

export function JourneyQuestCard() {
  const { user, journey, setActiveTab, claimJourneyLevelUp, updateLifePhase } = useApp();
  const [isLifetime, setIsLifetime] = useState<boolean>(() => isDevSandboxToken(getSessionToken()));

  useEffect(() => {
    if (isDevSandboxToken(getSessionToken())) {
      setIsLifetime(true);
      return;
    }
    if (!user?.family_id) return;
    let active = true;
    void fetchFamilyLicenseAndSyiar(user.family_id).then((info) => {
      if (!active || !info) return;
      const evalRes = evaluateLifetimeAccess({
        licenseTier: info.license_tier,
        familyCreatedAt: info.family_created_at,
        accountCreatedAt: user.created_at,
      });
      setIsLifetime(evalRes.isLifetime);
    });
    return () => {
      active = false;
    };
  }, [user?.family_id, user?.created_at]);
  const reducedMotion = Boolean(useReducedMotion());
  const [levelUpBurst, setLevelUpBurst] = useState(0);

  const phaseMeta = useMemo(
    () => getLifePhaseDisplayMeta(journey?.life_phase),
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
  const pct = isMaxLevel
    ? 100
    : currentQuests.length > 0
    ? Math.round((doneCount / currentQuests.length) * 100)
    : 0;
  const nextLevel = Math.min(4, journey.current_level + 1) as ExperienceLevel;
  const rank = RANK_BADGES[journey.current_level] || RANK_BADGES[1];

  const handleClaimLevelUp = async () => {
    setLevelUpBurst((c) => c + 1);
    await claimJourneyLevelUp();
  };

  return (
    <section className="relative overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-[var(--shadow-card)]">
      <MicroCelebrationBurst triggerKey={levelUpBurst} moment="LEVEL_UP" />

      {phaseMeta.needsSelection && (
        <div
          data-testid="dashboard-legacy-phase-prompt"
          className="border-b border-warning/25 bg-warning-soft/75 px-4 py-3 text-xs text-ink sm:px-6"
        >
          <p className="font-semibold">
            Fase hidup Anda perlu dipilih ulang agar misi &amp; tampilan lebih pas:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {LIFE_PHASE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => void updateLifePhase(opt.id)}
                className="rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-bold text-ink shadow-xs transition hover:border-accent hover:text-accent"
              >
                {opt.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* RPG ADVENTURE HERO BANNER */}
      <div
        className="relative overflow-hidden bg-[#1F1C1A] px-4 py-5 text-[#FAF7F2] sm:px-6 sm:py-6"
        style={{
          backgroundImage: `radial-gradient(520px 260px at 88% 12%, ${rank.glow}, transparent 62%), radial-gradient(420px 240px at 8% 92%, rgba(46, 125, 91, 0.22), transparent 62%)`,
        }}
      >
        {/* Decorative Adventure Compass & Mountain Contour SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 150"
          className="pointer-events-none absolute -right-4 bottom-0 h-36 w-72 opacity-20"
          fill="none"
        >
          <path
            d="M15 142L88 66L146 112L218 40L292 108L348 74V150H15V142Z"
            fill="url(#questMtnGrad)"
          />
          <circle cx="294" cy="40" r="24" stroke="#E7B354" strokeWidth="1.2" strokeDasharray="3 4" />
          <path d="M294 21V59M275 40H313" stroke="#E7B354" strokeWidth="1" opacity="0.65" />
          <circle cx="294" cy="40" r="4" fill="#E7B354" />
          <defs>
            <linearGradient id="questMtnGrad" x1="180" y1="40" x2="180" y2="150" gradientUnits="userSpaceOnUse">
              <stop stopColor="#E7B354" stopOpacity="0.6" />
              <stop offset="1" stopColor="#1F1C1A" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Level Rank Crest Shield */}
            <div className="relative shrink-0">
              <div
                className={`flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br ${rank.accent} text-[#1F1C1A] shadow-lg ring-2 ring-white/15`}
              >
                <MatIcon name={rank.icon} size={26} filled />
              </div>
              <span className="absolute -bottom-1.5 -right-1.5 inline-flex items-center rounded-full border border-[#1F1C1A] bg-[#FAF7F2] px-1.5 py-0.5 text-[10px] font-extrabold text-[#1F1C1A] tabular-nums shadow-xs">
                Lv.{journey.current_level}
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E7B354]/18 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#F3CA7A]">
                  <MatIcon name="swords" size={12} />
                  <span>Papan Misi</span>
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#FAF7F2]/85">
                  {phaseMeta.title}
                </span>
              </div>
              <h3 className="mt-1 text-base font-extrabold tracking-tight text-[#FAF7F2] sm:text-lg">
                {rank.rankName} · <span className="text-[#F3CA7A]">{levelMeta.title}</span>
              </h3>
              <p className="mt-0.5 text-[11px] text-[#FAF7F2]/75">
                {isMaxLevel
                  ? 'Semua bab petualangan & fitur Sakuruma telah kamu taklukkan.'
                  : `Tuntaskan ${doneCount}/${currentQuests.length} misi bab ini untuk membuka Level ${nextLevel}.`}
              </p>
            </div>
          </div>

          {/* XP Coin Pill & Claim Level Up Button */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E7B354]/35 bg-[#E7B354]/14 px-3 py-1.5 text-xs font-extrabold text-[#F5CC70] tabular-nums">
              <MatIcon name="stars" size={16} filled />
              <span>{journey.xp_points} XP</span>
            </div>

            {!isMaxLevel && allCurrentDone && (
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.95 }}
                transition={SPRING_SNAPPY}
                onClick={() => void handleClaimLevelUp()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E7B354] to-[#D97706] px-4 text-xs font-extrabold text-[#1F1C1A] shadow-md hover:brightness-105"
              >
                <MatIcon name="auto_awesome" size={16} filled />
                <span>Naik ke Lv.{nextLevel}!</span>
              </motion.button>
            )}
          </div>
        </div>

        {/* 4-Stage Adventure Level Trail + Shimmering XP Bar */}
        <div className="relative z-10 mt-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {[1, 2, 3, 4].map((lv, idx) => {
              const reached = journey.current_level >= lv;
              const current = journey.current_level === lv;
              return (
                <div key={lv} className="flex flex-1 items-center last:flex-none">
                  <div className="flex flex-col items-center gap-1">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-extrabold transition-all ${
                        current
                          ? 'bg-[#E7B354] text-[#1F1C1A] ring-4 ring-[#E7B354]/25'
                          : reached
                          ? 'bg-[#2E7D5B] text-white'
                          : 'bg-white/10 text-white/45'
                      }`}
                    >
                      {reached && !current ? (
                        <MatIcon name="check" size={14} />
                      ) : !reached ? (
                        <MatIcon name="lock" size={13} />
                      ) : (
                        lv
                      )}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        current ? 'text-[#F3CA7A]' : reached ? 'text-white/85' : 'text-white/40'
                      }`}
                    >
                      Lv.{lv}
                    </span>
                  </div>
                  {idx < 3 && (
                    <div className="mx-1.5 mb-4 h-1 flex-1 overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#2E7D5B] to-[#E7B354] transition-all duration-500"
                        style={{
                          width: journey.current_level > lv ? '100%' : current ? `${pct}%` : '0%',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Crisp Quest Completion Meter */}
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#FAF7F2]/75">
            <span>Progres Bab {journey.current_level}</span>
            <span className="font-extrabold text-[#F3CA7A] tabular-nums">{pct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/12 p-0.5">
            <motion.div
              initial={false}
              animate={{ width: `${Math.max(8, pct)}%` }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className="h-full rounded-full bg-gradient-to-r from-[#AE421F] via-[#D97706] to-[#F3CA7A]"
            />
          </div>
        </div>
      </div>

      {/* ACTIVE ADVENTURE QUEST CARDS */}
      <div className="p-4 sm:p-5">
        {!isMaxLevel ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {currentQuests.map((q, idx) => {
              const done = completedSet.has(q.id);
              const qAccent = QUEST_ACCENTS[idx % QUEST_ACCENTS.length];
              const qIcon = QUEST_ICONS[idx % QUEST_ICONS.length];
              return (
                <motion.button
                  key={q.id}
                  type="button"
                  whileHover={reducedMotion || done ? undefined : { y: -2 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    if (!done && q.targetTab) setActiveTab(q.targetTab);
                  }}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all ${
                    done
                      ? 'border-emerald-300/70 bg-pastel-sage/35 dark:border-emerald-700/45'
                      : 'border-line bg-canvas/75 hover:border-accent/45 hover:bg-surface hover:shadow-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-xl border ${
                            done
                              ? 'border-emerald-400/50 bg-income text-white'
                              : qAccent
                          }`}
                        >
                          <MatIcon name={done ? 'check' : qIcon} size={15} />
                        </span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                          Misi 0{idx + 1}
                        </span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                          done
                            ? 'bg-pastel-sage text-pastel-sage-ink'
                            : 'bg-pastel-butter text-pastel-butter-ink'
                        }`}
                      >
                        <MatIcon name="stars" size={11} filled />
                        <span>+{q.xp} XP</span>
                      </span>
                    </div>

                    <div
                      className={`mt-2.5 text-xs font-bold leading-snug ${
                        done ? 'text-ink/75 line-through' : 'text-ink'
                      }`}
                    >
                      {q.title}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{q.description}</p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2.5">
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-income">
                        <MatIcon name="verified" size={14} filled />
                        <span>Tuntas</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-accent group-hover:translate-x-0.5 transition-transform">
                        <span>Jalankan Misi</span>
                        <MatIcon name="arrow_forward" size={14} />
                      </span>
                    )}
                    <span className="text-[10px] font-semibold text-muted/80">
                      {done ? 'Hadiah diklaim' : 'Aktif'}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-pastel-sage-line bg-pastel-sage/35 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-income text-white">
              <MatIcon name="emoji_events" size={20} filled />
            </span>
            <div>
              <p className="text-xs font-extrabold text-ink">Puncak Petualangan Tercapai!</p>
              <p className="text-[11px] text-muted">
                Seluruh modul Sakuruma sudah terbuka. Terus jaga ritme keuangan rumah tanggamu.
              </p>
            </div>
          </div>
        )}

        {/* TAHAP 10.1: Misi khusus fase Individu / Mandiri */}
        {journey.life_phase === 'SINGLE' && <SinglePhaseMissionsCard />}

        {/* TAHAP 1.2 (v3.1.16): Jembatan konversi alami setelah milestone awal (hilang 100% saat Lifetime) */}
        {!isLifetime && (doneCount >= 1 || journey.current_level >= 2) && (
          <div
            data-testid="journey-lifetime-bridge"
            className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-line/80 bg-canvas/80 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-ink">
                Ritme keuanganmu sudah mulai terbentuk dengan tenang.
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                Satu lisensi Sakuruma Lifetime menemani lintas fase hidup — dari lajang, menikah,
                hingga keluarga serumah — dengan arsip abadi di Google Drive pribadimu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('storage')}
              className="tactile inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-accent/40 bg-surface px-3.5 text-[11px] font-bold text-accent hover:bg-accent-soft"
            >
              <span>Pelajari Akses Lifetime</span>
              <MatIcon name="arrow_forward" size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
