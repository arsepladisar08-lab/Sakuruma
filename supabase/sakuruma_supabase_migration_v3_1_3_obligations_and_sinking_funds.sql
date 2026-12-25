-- ============================================================================
-- Sakuruma v3.1.3 — Kewajiban Bulanan (Tagihan, Setoran Target, Pos Berbagi)
-- & Dana Tahunan / Sinking Fund (TAHAP 2.1 & 2.3)
-- ============================================================================
-- Cakupan migrasi ini (lanjutan idempoten dari v3.1.2):
--   1. Membuat tabel public.trial_obligations untuk menyimpan:
--      - Tagihan rutin (BILL): nominal, tanggal jatuh tempo (1..31), status lunas
--      - Setoran target & Sinking Fund tahunan (GOAL_DEPOSIT)
--      - Pos berbagi / zakat / sedekah / bakti orang tua (SHARING)
--   2. Mengaktifkan Row Level Security (RLS) penuh dengan policy non-rekursif
--      berbasis public.sakuruma_current_family_id().
--   3. Menutup akses anon sepenuhnya (REVOKE ALL FROM anon).
--
-- Keamanan data:
--   - 100% idempoten (aman dijalankan berulang kali di Supabase SQL Editor).
--   - TIDAK menghapus atau mengubah data lama.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.trial_obligations (
  id text PRIMARY KEY,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('BILL', 'GOAL_DEPOSIT', 'SHARING')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  amount bigint NOT NULL CHECK (amount >= 0),
  due_day integer NOT NULL DEFAULT 1 CHECK (due_day BETWEEN 1 AND 31),
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  is_paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  included_in_budget boolean NOT NULL DEFAULT true,
  goal_id text,
  category_key text,
  is_sinking_fund boolean NOT NULL DEFAULT false,
  sinking_target_amount bigint CHECK (sinking_target_amount IS NULL OR sinking_target_amount >= 0),
  sinking_target_date text,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trial_obligations_family_month
  ON public.trial_obligations (family_id, month_key, due_day);

ALTER TABLE public.trial_obligations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.trial_obligations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trial_obligations TO authenticated;
GRANT ALL ON TABLE public.trial_obligations TO service_role;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trial_obligations'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_obligations', pol.policyname);
  END LOOP;

  CREATE POLICY "trial_obligations_select_family"
    ON public.trial_obligations
    FOR SELECT
    TO authenticated
    USING (family_id = public.sakuruma_current_family_id());

  CREATE POLICY "trial_obligations_insert_family"
    ON public.trial_obligations
    FOR INSERT
    TO authenticated
    WITH CHECK (
      family_id = public.sakuruma_current_family_id()
      AND (user_id IS NULL OR user_id = auth.uid())
    );

  CREATE POLICY "trial_obligations_update_family"
    ON public.trial_obligations
    FOR UPDATE
    TO authenticated
    USING (family_id = public.sakuruma_current_family_id())
    WITH CHECK (family_id = public.sakuruma_current_family_id());

  CREATE POLICY "trial_obligations_delete_family"
    ON public.trial_obligations
    FOR DELETE
    TO authenticated
    USING (family_id = public.sakuruma_current_family_id());
END $$;

COMMIT;
