import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import {
  EXPERIENCE_LEVELS,
  LIFE_PHASE_OPTIONS,
  type ExperienceLevel,
  type LifePhase,
} from '../lib/journeyStore';
import { MatIcon } from '../components/ui/StitchGraphics';
import { SakurumaLogo } from '../components/ui/SakurumaLogo';
import { EASE_PREMIUM } from '../components/ui/MotionPrimitives';

export function JourneyOnboardingPage() {
  const { user, completeJourneyOnboarding, theme, toggleTheme } = useApp();
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedPhase, setSelectedPhase] = useState<LifePhase>('NEWLYWED');
  const [selectedLevel, setSelectedLevel] = useState<ExperienceLevel>(1);
  const [saving, setSaving] = useState(false);

  const firstName = (user?.display_name || user?.email || 'Sahabat').split(' ')[0];

  const handleFinish = async () => {
    setSaving(true);
    try {
      await completeJourneyOnboarding(selectedPhase, selectedLevel);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pwa-safe-top pwa-safe-bottom relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-canvas text-ink">
      {/* Ultra-thin edge-to-edge progress hairline */}
      <div aria-hidden="true" className="fixed inset-x-0 top-0 z-30 h-[2px] bg-line/40">
        <motion.div
          className="h-full bg-accent"
          initial={false}
          animate={{ width: step === 1 ? '50%' : '100%' }}
          transition={{ duration: 0.35, ease: EASE_PREMIUM }}
        />
      </div>

      {/* Whisper-subtle ambient warmth */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-0 h-80 w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/[0.04] blur-3xl dark:bg-accent/[0.06]" />
      </div>

      {/* Minimalist Top Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-2xl items-center justify-between px-6 pt-7 sm:px-8 sm:pt-9">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-on">
            <SakurumaLogo className="h-4 w-4" />
          </span>
          <span className="font-serif text-[18px] font-medium tracking-tight text-ink">Sakuruma</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="tabular-nums text-[11px] font-semibold tracking-[0.14em] text-muted">
            0{step} / 02
          </span>
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="tactile inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated/80 hover:text-ink"
          >
            <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
          </button>
        </div>
      </header>

      {/* Main Frameless Full-Screen Editorial Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-8 sm:px-8">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.section
              key="pra-onboarding"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_PREMIUM }}
              className="flex flex-col"
            >
              <p className="text-xs font-medium text-muted">Halo, {firstName}</p>
              <h1 className="mt-2 font-serif text-[28px] font-medium leading-[1.15] tracking-tight text-ink sm:text-[36px]">
                Di fase hidup mana kamu saat ini?
              </h1>
              <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-muted">
                Alur dan menu awal akan menyesuaikan kebutuhanmu. Kamu tetap bisa beralih fase kapan
                saja tanpa kehilangan data.
              </p>

              <div className="mt-8 grid gap-3 sm:grid-cols-2">
                {LIFE_PHASE_OPTIONS.map((opt) => {
                  const active = selectedPhase === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedPhase(opt.id)}
                      aria-pressed={active}
                      className={`tactile group flex flex-col items-start rounded-2xl border p-5 text-left transition-all ${
                        active
                          ? 'border-accent bg-surface shadow-[0_10px_28px_-14px_rgba(174,66,31,0.28)]'
                          : 'border-line/65 bg-transparent hover:border-ink/20 hover:bg-surface/60'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <MatIcon
                          name={opt.icon}
                          size={21}
                          className={active ? 'text-accent' : 'text-muted group-hover:text-ink'}
                        />
                        <span
                          className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border transition-all ${
                            active
                              ? 'border-accent bg-accent text-accent-on'
                              : 'border-line bg-transparent text-transparent'
                          }`}
                        >
                          <MatIcon name="check" size={12} />
                        </span>
                      </div>

                      <div className="mt-4 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                        {opt.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{opt.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </motion.section>
          )}

          {step === 2 && (
            <motion.section
              key="onboarding-level"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_PREMIUM }}
              className="flex flex-col"
            >
              <p className="text-xs font-medium text-muted">Ritme perjalanan</p>
              <h1 className="mt-2 font-serif text-[28px] font-medium leading-[1.15] tracking-tight text-ink sm:text-[36px]">
                Seberapa terbiasa kamu mencatat keuangan?
              </h1>
              <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-muted">
                Pilih titik awal yang paling jujur. Fitur lanjutan akan terbuka alami saat kamu
                menuntaskan misi di setiap level.
              </p>

              <div className="mt-8 flex flex-col gap-2.5">
                {EXPERIENCE_LEVELS.map((lv) => {
                  const active = selectedLevel === lv.level;
                  const cleanTitle = lv.title.replace(/^Lv\.\d+\s*—\s*/, '');
                  return (
                    <button
                      key={lv.level}
                      type="button"
                      onClick={() => setSelectedLevel(lv.level)}
                      aria-pressed={active}
                      className={`tactile group flex w-full items-start gap-4 rounded-2xl border px-5 py-4 text-left transition-all ${
                        active
                          ? 'border-accent bg-surface shadow-[0_10px_28px_-14px_rgba(174,66,31,0.28)]'
                          : 'border-line/65 bg-transparent hover:border-ink/20 hover:bg-surface/60'
                      }`}
                    >
                      <span
                        className={`tabular-nums pt-0.5 text-xs font-bold tracking-wider transition-colors ${
                          active ? 'text-accent' : 'text-muted/75 group-hover:text-ink'
                        }`}
                      >
                        0{lv.level}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                          {cleanTitle}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{lv.subtitle}</p>
                        {active && (
                          <motion.p
                            initial={{ opacity: 0, y: 2 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18 }}
                            className="mt-2 text-[11px] font-medium text-accent/90"
                          >
                            Terbuka awal: {lv.unlockedSummary.join(' · ')}
                          </motion.p>
                        )}
                      </div>

                      <span
                        className={`mt-1 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-all ${
                          active
                            ? 'border-accent bg-accent text-accent-on'
                            : 'border-line bg-transparent text-transparent'
                        }`}
                      >
                        <MatIcon name="check" size={12} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* Quiet Frameless Bottom Bar */}
      <footer className="relative z-10 mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-6 pb-8 pt-2 sm:px-8 sm:pb-10">
        {step === 2 ? (
          <button
            type="button"
            onClick={() => setStep(1)}
            disabled={saving}
            className="tactile inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            <MatIcon name="arrow_back" size={17} />
            <span>Kembali</span>
          </button>
        ) : (
          <span className="text-xs text-muted/75">Tersimpan otomatis di akunmu</span>
        )}

        {step === 1 ? (
          <button
            type="button"
            onClick={() => setStep(2)}
            className="tactile inline-flex h-12 items-center gap-2 rounded-full bg-accent px-8 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95"
          >
            <span>Lanjut</span>
            <MatIcon name="arrow_forward" size={17} />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleFinish()}
            className="tactile inline-flex h-12 items-center gap-2 rounded-full bg-accent px-8 text-sm font-semibold text-accent-on transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            <span>{saving ? 'Menyimpan...' : 'Mulai Sekarang'}</span>
            {!saving && <MatIcon name="arrow_forward" size={17} />}
          </button>
        )}
      </footer>
    </div>
  );
}
