export type CelebrationMoment =
  | 'GOAL_COMPLETED'
  | 'LEVEL_UP'
  | 'MARRIED_MILESTONE'
  | 'GAME_VICTORY'
  | 'FIRST_DRIVE_CONNECTED'
  | 'LIFETIME_ACTIVATED'
  | 'ROUTINE_TX'
  | 'DAILY_CHECKIN'
  | 'INBOX_CLEARED';

const MAJOR_CELEBRATION_MOMENTS: ReadonlySet<CelebrationMoment> = new Set<CelebrationMoment>([
  'GOAL_COMPLETED',
  'LEVEL_UP',
  'MARRIED_MILESTONE',
  'GAME_VICTORY',
  'FIRST_DRIVE_CONNECTED',
  'LIFETIME_ACTIVATED',
]);

/**
 * TAHAP 9.3 — Confetti hanya muncul pada momen besar yang bermakna
 * dan SELALU menghormati preferensi aksesibilitas prefers-reduced-motion.
 */
export function isMajorCelebrationMoment(moment: CelebrationMoment): boolean {
  return MAJOR_CELEBRATION_MOMENTS.has(moment);
}

export function shouldTriggerConfetti(
  moment: CelebrationMoment,
  prefersReducedMotion: boolean
): boolean {
  if (prefersReducedMotion) return false;
  return isMajorCelebrationMoment(moment);
}
