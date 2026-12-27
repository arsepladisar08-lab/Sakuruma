import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ModalPortal, useBodyScrollLock } from '../ui/ModalPortal';
import { MicroCelebrationBurst } from '../ui/MicroCelebration';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';

export const LIFETIME_WELCOME_STORAGE_PREFIX = 'sakuruma_lifetime_welcomed_v1';
export const LIFETIME_CHECKLIST_STORAGE_PREFIX = 'sakuruma_lifetime_checklist_v1';

export type LifetimeChecklistStepId = 'vault' | 'privacy' | 'phase';

export interface LifetimeChecklistState {
  vault: boolean;
  privacy: boolean;
  phase: boolean;
}

const DEFAULT_CHECKLIST: LifetimeChecklistState = {
  vault: false,
  privacy: false,
  phase: false,
};

export function getLifetimeWelcomeStorageKey(familyId?: string | null): string {
  const clean = String(familyId || 'default').trim() || 'default';
  return `${LIFETIME_WELCOME_STORAGE_PREFIX}:${clean}`;
}

export function hasSeenLifetimeWelcome(familyId?: string | null): boolean {
  if (!familyId) return true;
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return true;
  }
  try {
    return window.localStorage.getItem(getLifetimeWelcomeStorageKey(familyId)) === '1';
  } catch {
    return true;
  }
}

export function markLifetimeWelcomeSeen(familyId?: string | null): void {
  if (!familyId) return;
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(getLifetimeWelcomeStorageKey(familyId), '1');
  } catch {
    // ignore storage errors
  }
}

export function getLifetimeChecklistStorageKey(familyId?: string | null): string {
  const clean = String(familyId || 'default').trim() || 'default';
  return `${LIFETIME_CHECKLIST_STORAGE_PREFIX}:${clean}`;
}

export function getLifetimeChecklistState(familyId?: string | null): LifetimeChecklistState {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return { ...DEFAULT_CHECKLIST };
  }
  try {
    const raw = window.localStorage.getItem(getLifetimeChecklistStorageKey(familyId));
    if (!raw) return { ...DEFAULT_CHECKLIST };
    const parsed = JSON.parse(raw) as Partial<LifetimeChecklistState>;
    return {
      vault: Boolean(parsed.vault),
      privacy: Boolean(parsed.privacy),
      phase: Boolean(parsed.phase),
    };
  } catch {
    return { ...DEFAULT_CHECKLIST };
  }
}

export function markLifetimeChecklistStepDone(
  familyId: string | null | undefined,
  step: LifetimeChecklistStepId
): LifetimeChecklistState {
  const next: LifetimeChecklistState = {
    ...getLifetimeChecklistState(familyId),
    [step]: true,
  };
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(getLifetimeChecklistStorageKey(familyId), JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function countCompletedLifetimeChecklistSteps(state: LifetimeChecklistState): number {
  return Number(state.vault) + Number(state.privacy) + Number(state.phase);
}

interface LifetimeWelcomeModalProps {
  open: boolean;
  familyId?: string | null;
  userEmail?: string | null;
  familyName?: string | null;
  isDriveConnected?: boolean;
  hasPinConfigured?: boolean;
  onClose: () => void;
  onConnectDrive: () => void;
  onSetupPrivacy?: () => void;
  onTryVoice: () => void;
  onOpenCouple: () => void;
}

export function LifetimeWelcomeModal({
  open,
  familyId,
  userEmail,
  familyName,
  isDriveConnected = false,
  hasPinConfigured = false,
  onClose,
  onConnectDrive,
  onSetupPrivacy,
  onTryVoice,
  onOpenCouple,
}: LifetimeWelcomeModalProps) {
  useBodyScrollLock(open);
  const reducedMotion = useReducedMotion();
  const [celebrateKey, setCelebrateKey] = useState(0);
  const [checklist, setChecklist] = useState<LifetimeChecklistState>(() =>
    getLifetimeChecklistState(familyId)
  );

  useEffect(() => {
    if (!open) return;
    const saved = getLifetimeChecklistState(familyId);
    const merged: LifetimeChecklistState = {
      vault: saved.vault || isDriveConnected,
      privacy: saved.privacy || hasPinConfigured,
      phase: saved.phase,
    };
    setChecklist(merged);
    if (!reducedMotion) {
      setCelebrateKey((c) => c + 1);
    }
  }, [open, familyId, isDriveConnected, hasPinConfigured, reducedMotion]);

  const completedCount = countCompletedLifetimeChecklistSteps(checklist);

  const handleStepAction = (step: LifetimeChecklistStepId, action: () => void) => {
    setChecklist(markLifetimeChecklistStepDone(familyId, step));
    action();
  };

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lifetime-welcome-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.05 : 0.2, ease: EASE_PREMIUM }}
              onClick={onClose}
              className="fixed inset-0 bg-dark-background/45 backdrop-blur-[3px]"
              aria-hidden="true"
            />

            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
              transition={reducedMotion ? { duration: 0.05 } : SPRING_SNAPPY}
              className="relative z-10 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-pastel-sage-line bg-surface shadow-2xl"
            >
              <MicroCelebrationBurst triggerKey={celebrateKey} moment="LIFETIME_ACTIVATED" />

              {/* Header Editorial Hangat */}
              <div className="bg-gradient-to-br from-pastel-sage/65 via-surface to-pastel-butter/35 px-6 pb-5 pt-6">
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-sage-line bg-surface/90 px-3 py-1 text-[11px] font-bold tracking-wide text-pastel-sage-ink shadow-xs">
                    <MatIcon name="verified" size={14} filled />
                    <span>SAKURUMA SERUMAH · LIFETIME AKTIF</span>
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup sambutan Lifetime"
                    className="tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface/80 text-muted hover:text-ink"
                  >
                    <MatIcon name="close" size={16} />
                  </button>
                </div>

                <h2
                  id="lifetime-welcome-title"
                  className="mt-4 text-xl font-bold leading-snug tracking-tight text-ink sm:text-2xl"
                >
                  Alhamdulillah, Rumah Penuh Sakuruma Anda Sudah Aktif
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted sm:text-sm">
                  Terima kasih sudah mempercayakan catatan keuangan keluarga bersama Sakuruma. Mulai
                  hari ini, ruang Anda tenang tanpa banner promosi, tanpa tagihan bulanan, dan data
                  sepenuhnya milik pribadi.
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line/70 bg-surface/90 px-3.5 py-2.5 text-[11px]">
                  <MatIcon name="home" size={15} className="shrink-0 text-pastel-sage-ink" />
                  <span className="font-semibold text-ink">{familyName || 'Rumah Sakuruma'}</span>
                  {userEmail && (
                    <>
                      <span className="text-muted">·</span>
                      <span className="truncate text-muted">{userEmail}</span>
                    </>
                  )}
                  <span className="ml-auto rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-bold text-pastel-sage-ink">
                    Maks 5 Anggota · Selamanya
                  </span>
                </div>
              </div>

              {/* 3-Step VIP Activation Checklist + Pintasan Suara AI */}
              <div className="flex flex-col gap-2.5 px-6 py-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Checklist Aktivasi VIP
                  </p>
                  <span
                    data-testid="lifetime-checklist-progress"
                    className="rounded-full bg-pastel-sage/60 px-2.5 py-0.5 text-[10px] font-bold text-pastel-sage-ink tabular-nums"
                  >
                    {completedCount}/3 selesai
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="vip-step-vault"
                  onClick={() => handleStepAction('vault', onConnectDrive)}
                  className="tactile flex w-full items-center gap-3.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/30 p-3.5 text-left transition-colors hover:bg-pastel-sage/55"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-on shadow-xs">
                    <MatIcon name={checklist.vault ? 'check_circle' : 'add_to_drive'} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-ink sm:text-sm">
                      <span>1. Amankan Brankas Pribadi</span>
                      {checklist.vault && (
                        <span className="rounded-full bg-pastel-sage px-1.5 py-0.5 text-[9px] font-bold text-pastel-sage-ink">
                          Selesai
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted">
                      Hubungkan Google Drive 1-Klik &amp; Kotak Amanah (privasi scope drive.file).
                    </div>
                  </div>
                  <MatIcon name="chevron_right" size={18} className="shrink-0 text-muted" />
                </button>

                <button
                  type="button"
                  data-testid="vip-step-privacy"
                  onClick={() =>
                    handleStepAction('privacy', onSetupPrivacy || onConnectDrive)
                  }
                  className="tactile flex w-full items-center gap-3.5 rounded-2xl border border-line bg-canvas/70 p-3.5 text-left transition-colors hover:border-accent/45 hover:bg-accent-soft/35"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-accent">
                    <MatIcon name={checklist.privacy ? 'check_circle' : 'lock'} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-ink sm:text-sm">
                      <span>2. Pasang Kunci Privasi</span>
                      {checklist.privacy && (
                        <span className="rounded-full bg-pastel-sage px-1.5 py-0.5 text-[9px] font-bold text-pastel-sage-ink">
                          Selesai
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted">
                      Atur PIN 6 digit &amp; kendali fitur privasi agar catatan rumah tangga makin tenang.
                    </div>
                  </div>
                  <MatIcon name="chevron_right" size={18} className="shrink-0 text-muted" />
                </button>

                <button
                  type="button"
                  data-testid="vip-step-phase"
                  onClick={() => handleStepAction('phase', onOpenCouple)}
                  className="tactile flex w-full items-center gap-3.5 rounded-2xl border border-line bg-canvas/70 p-3.5 text-left transition-colors hover:border-accent/45 hover:bg-accent-soft/35"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-sky/60 text-pastel-sky-ink">
                    <MatIcon name={checklist.phase ? 'check_circle' : 'favorite'} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-ink sm:text-sm">
                      <span>3. Sesuaikan Fase Hidup</span>
                      {checklist.phase && (
                        <span className="rounded-full bg-pastel-sage px-1.5 py-0.5 text-[9px] font-bold text-pastel-sage-ink">
                          Selesai
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted">
                      Undang Pasangan ke Ruang Berdua atau atur mode lajang &amp; keluarga serumah.
                    </div>
                  </div>
                  <MatIcon name="chevron_right" size={18} className="shrink-0 text-muted" />
                </button>

                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <button
                    type="button"
                    onClick={onTryVoice}
                    className="tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                  >
                    <MatIcon name="mic" size={15} className="text-accent" />
                    <span>Coba Catat Suara Gemini AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
                  >
                    Masuk ke Beranda
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
}
