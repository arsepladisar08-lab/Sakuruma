-- ============================================================================
-- SAKURUMA v2.9.0 — FASE 1: ADAPTIVE LIFE-PHASE JOURNEY + GAMIFIED LEVELING
-- + PERSIAPAN KOLOM LISENSI LIFETIME & REFERRAL SYIAR
-- Target: Supabase PostgreSQL (Project ref: dvapvoyxlloxottpuyya)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabel public.user_journey_state
--    Menyimpan fase hidup, level saat ini (1..4), XP, dan misi selesai agar
--    setiap akun yang sudah daftar langsung melanjutkan perjalanan terakhirnya
--    di perangkat/browser mana pun tanpa mengulang onboarding.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_journey_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  life_phase text NOT NULL DEFAULT 'NEWLYWED'
    CHECK (life_phase IN ('SINGLE', 'NEWLYWED', 'YOUNG_FAMILY', 'PRIVACY_FIRST')),
  starting_level integer NOT NULL DEFAULT 1 CHECK (starting_level BETWEEN 1 AND 4),
  current_level integer NOT NULL DEFAULT 1 CHECK (current_level BETWEEN 1 AND 4),
  xp_points integer NOT NULL DEFAULT 0 CHECK (xp_points >= 0),
  completed_quests jsonb NOT NULL DEFAULT '[]'::jsonb,
  onboarding_completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_journey_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_journey_self_rw" ON public.user_journey_state;
CREATE POLICY "user_journey_self_rw"
  ON public.user_journey_state
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Persiapan Kolom Lisensi Lifetime & Referral Syiar di public.families
--    Non-breaking (hanya ADD COLUMN IF NOT EXISTS), default 'FREE' sehingga
--    tidak mengganggu pengguna gratis yang sudah ada.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.families') IS NOT NULL THEN
    ALTER TABLE public.families
      ADD COLUMN IF NOT EXISTS license_tier text NOT NULL DEFAULT 'FREE';
    ALTER TABLE public.families
      ADD COLUMN IF NOT EXISTS license_activated_at timestamptz NULL;
    ALTER TABLE public.families
      ADD COLUMN IF NOT EXISTS referral_code text NULL;
    ALTER TABLE public.families
      ADD COLUMN IF NOT EXISTS referred_by_code text NULL;
  END IF;
END $$;
