-- ============================================================================
-- Sakuruma v2.7 — Hotfix RLS Infinite Recursion pada trial_wallets & tabel trial_*
-- ============================================================================
-- Masalah yang diselesaikan:
--   ERROR 42P17: infinite recursion detected in policy for relation "trial_wallets"
-- Penyebab:
--   Policy RLS pada trial_wallets (atau tabel trial_* lainnya) melakukan subquery
--   ke dirinya sendiri (mis. mengecek kuota/keanggotaan dari tabel yang sama)
--   atau saling merujuk ke tabel profiles yang juga memiliki RLS aktif.
-- Solusi:
--   1. Menggunakan fungsi helper SECURITY DEFINER dengan SET search_path = public
--      agar lookup family_id & hitungan dompet tidak memicu rekursi RLS.
--   2. Menghapus secara dinamis seluruh policy lama pada trial_wallets (dan tabel
--      trial_* terkait jika ada) lalu memasang ulang policy non-rekursif yang aman.
-- Cara jalankan:
--   Salin seluruh isi file ini -> buka Supabase Dashboard -> SQL Editor -> Run.
--   Aman dijalankan berulang kali (100% idempoten).
-- ============================================================================

BEGIN;

-- 1. Helper SECURITY DEFINER: Ambil family_id user yang sedang login tanpa memicu RLS rekursif
CREATE OR REPLACE FUNCTION public.sakuruma_current_family_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT family_id
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.sakuruma_current_family_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sakuruma_current_family_id() TO authenticated;

-- 2. Helper SECURITY DEFINER: Ambil peran keluarga (SUAMI/ISTRI/ANAK/ADMIN) tanpa rekursi RLS
CREATE OR REPLACE FUNCTION public.sakuruma_current_family_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(family_role, role, 'ANGGOTA')::text
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.sakuruma_current_family_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sakuruma_current_family_role() TO authenticated;

-- 3. Helper SECURITY DEFINER: Hitung jumlah dompet aktif pada keluarga tanpa rekursi RLS
CREATE OR REPLACE FUNCTION public.sakuruma_count_trial_wallets(p_family_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::integer
  FROM public.trial_wallets
  WHERE family_id = p_family_id
    AND status <> 'ARCHIVED';
$$;

REVOKE ALL ON FUNCTION public.sakuruma_count_trial_wallets(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sakuruma_count_trial_wallets(uuid) TO authenticated;

-- 4. Bersihkan seluruh policy lama pada public.trial_wallets secara dinamis
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_wallets') IS NOT NULL THEN
    ALTER TABLE public.trial_wallets ENABLE ROW LEVEL SECURITY;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_wallets'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_wallets', pol.policyname);
    END LOOP;

    -- SELECT: Hanya dompet milik keluarga user (dompet PERSONAL hanya terlihat pemilik/admin)
    CREATE POLICY "trial_wallets_select_non_recursive"
      ON public.trial_wallets
      FOR SELECT
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          ownership_type = 'SHARED'
          OR owner_user_id = auth.uid()
          OR upper(public.sakuruma_current_family_role()) IN ('ADMIN', 'SUAMI', 'ISTRI')
        )
      );

    -- INSERT: Wajib di dalam family_id sendiri, batas wajar 25 dompet aktif (non-rekursif via SECURITY DEFINER)
    CREATE POLICY "trial_wallets_insert_non_recursive"
      ON public.trial_wallets
      FOR INSERT
      TO authenticated
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
        AND public.sakuruma_count_trial_wallets(family_id) < 25
      );

    -- UPDATE: Anggota keluarga bisa memperbarui nama/status dompet miliknya atau dompet bersama
    CREATE POLICY "trial_wallets_update_non_recursive"
      ON public.trial_wallets
      FOR UPDATE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          ownership_type = 'SHARED'
          OR owner_user_id = auth.uid()
          OR upper(public.sakuruma_current_family_role()) IN ('ADMIN', 'SUAMI', 'ISTRI')
        )
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
      );

    -- DELETE: Dibatasi ke keluarga sendiri
    CREATE POLICY "trial_wallets_delete_non_recursive"
      ON public.trial_wallets
      FOR DELETE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR upper(public.sakuruma_current_family_role()) IN ('ADMIN', 'SUAMI', 'ISTRI')
        )
      );
  END IF;
END $$;

-- 5. Hardening non-rekursif untuk tabel trial_budgets, trial_goals, trial_transactions, trial_inbox_drafts
DO $$
DECLARE
  tbl text;
  pol record;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['trial_budgets', 'trial_goals', 'trial_transactions', 'trial_inbox_drafts']
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = tbl
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;

      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (family_id = public.sakuruma_current_family_id()) WITH CHECK (family_id = public.sakuruma_current_family_id())',
        tbl || '_family_non_recursive',
        tbl
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
