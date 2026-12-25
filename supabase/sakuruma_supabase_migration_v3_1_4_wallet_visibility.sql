-- ============================================================================
-- Sakuruma v3.1.4 — Visibilitas Dompet di Sisi Server (SHARED | TRANSPARENT | PERSONAL)
-- ============================================================================
-- Prinsip:
--   1. Idempoten 100%, aman dijalankan berulang kali tanpa menghapus/mengubah data lama.
--   2. Kolom baru `trial_wallets.visibility` memakai nilai:
--        - 'SHARED'      : default migrasi untuk semua dompet lama (pasangan lihat & catat)
--        - 'TRANSPARENT' : pasangan hanya melihat (read-only), tidak bisa ubah/catat
--        - 'PERSONAL'    : rincian dompet, transaksi, draf, & ekspor hanya untuk pemilik;
--                          pasangan hanya melihat total alokasi via RPC agregat aman
--   3. Nilai kolom lama `ownership_type` TIDAK diubah agar kompatibel mundur.
--   4. Tidak pernah mengembalikan GRANT penuh ke public.profiles / public.families.
-- Cara jalankan:
--   Salin isi file ini -> Supabase Dashboard -> SQL Editor -> Run.
-- ============================================================================

BEGIN;

-- 1. Tambah kolom visibility pada public.trial_wallets (default 'SHARED', nilai lama tidak diubah)
DO $$
BEGIN
  IF to_regclass('public.trial_wallets') IS NOT NULL THEN
    ALTER TABLE public.trial_wallets
      ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'SHARED';

    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'trial_wallets_visibility_check'
        AND conrelid = 'public.trial_wallets'::regclass
    ) THEN
      ALTER TABLE public.trial_wallets
        ADD CONSTRAINT trial_wallets_visibility_check
        CHECK (visibility IN ('SHARED', 'TRANSPARENT', 'PERSONAL'));
    END IF;
  END IF;
END $$;

-- 2. Helper SECURITY DEFINER non-rekursif: apakah user saat ini boleh MEMBACA dompet?
CREATE OR REPLACE FUNCTION public.sakuruma_can_read_wallet(p_wallet_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trial_wallets w
    WHERE w.id = p_wallet_id
      AND w.family_id = public.sakuruma_current_family_id()
      AND (
        w.owner_user_id = auth.uid()
        OR (
          upper(public.sakuruma_current_family_role()) <> 'ANAK'
          AND COALESCE(w.visibility, 'SHARED') IN ('SHARED', 'TRANSPARENT')
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.sakuruma_can_read_wallet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sakuruma_can_read_wallet(uuid) TO authenticated;

-- 3. Helper SECURITY DEFINER non-rekursif: apakah user saat ini boleh MENULIS/MENCATAT di dompet?
CREATE OR REPLACE FUNCTION public.sakuruma_can_write_wallet(p_wallet_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trial_wallets w
    WHERE w.id = p_wallet_id
      AND w.family_id = public.sakuruma_current_family_id()
      AND (
        w.owner_user_id = auth.uid()
        OR (
          upper(public.sakuruma_current_family_role()) <> 'ANAK'
          AND COALESCE(w.visibility, 'SHARED') = 'SHARED'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.sakuruma_can_write_wallet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sakuruma_can_write_wallet(uuid) TO authenticated;

-- 4. Perbarui RLS non-rekursif pada public.trial_wallets
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_wallets') IS NOT NULL THEN
    ALTER TABLE public.trial_wallets ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.trial_wallets FROM PUBLIC, anon;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_wallets'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_wallets', pol.policyname);
    END LOOP;

    -- SELECT: pemilik selalu bisa baca; pasangan (non-ANAK) hanya baca SHARED & TRANSPARENT
    CREATE POLICY "trial_wallets_select_visibility_v314"
      ON public.trial_wallets
      FOR SELECT
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR (
            upper(public.sakuruma_current_family_role()) <> 'ANAK'
            AND COALESCE(visibility, 'SHARED') IN ('SHARED', 'TRANSPARENT')
          )
        )
      );

    -- INSERT: wajib di keluarga sendiri, owner adalah user saat ini, ANAK wajib PERSONAL
    CREATE POLICY "trial_wallets_insert_visibility_v314"
      ON public.trial_wallets
      FOR INSERT
      TO authenticated
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
        AND (
          upper(public.sakuruma_current_family_role()) <> 'ANAK'
          OR COALESCE(visibility, 'PERSONAL') = 'PERSONAL'
        )
        AND public.sakuruma_count_trial_wallets(family_id) < 25
      );

    -- UPDATE: pemilik boleh ubah dompetnya; pasangan hanya boleh ubah dompet SHARED (bukan TRANSPARENT/PERSONAL)
    CREATE POLICY "trial_wallets_update_visibility_v314"
      ON public.trial_wallets
      FOR UPDATE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR (
            upper(public.sakuruma_current_family_role()) <> 'ANAK'
            AND COALESCE(visibility, 'SHARED') = 'SHARED'
          )
        )
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR COALESCE(visibility, 'SHARED') = 'SHARED'
        )
      );

    -- DELETE: pemilik atau pasangan untuk dompet SHARED saja
    CREATE POLICY "trial_wallets_delete_visibility_v314"
      ON public.trial_wallets
      FOR DELETE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR (
            upper(public.sakuruma_current_family_role()) IN ('ADMIN', 'KEPALA_KELUARGA', 'SUAMI', 'ISTRI')
            AND COALESCE(visibility, 'SHARED') = 'SHARED'
          )
        )
      );
  END IF;
END $$;

-- 5. Perbarui RLS non-rekursif pada public.trial_transactions agar transaksi dompet PERSONAL tidak bocor
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_transactions') IS NOT NULL THEN
    ALTER TABLE public.trial_transactions ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.trial_transactions FROM PUBLIC, anon;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_transactions'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_transactions', pol.policyname);
    END LOOP;

    -- SELECT: user bisa melihat transaksinya sendiri atau transaksi pada dompet yang boleh dibaca
    CREATE POLICY "trial_transactions_select_visibility_v314"
      ON public.trial_transactions
      FOR SELECT
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          user_id = auth.uid()
          OR (wallet_id IS NOT NULL AND public.sakuruma_can_read_wallet(wallet_id))
        )
      );

    -- INSERT: wajib pada dompet yang boleh ditulis oleh user (blokir penulisan ke dompet TRANSPARENT/PERSONAL pasangan)
    CREATE POLICY "trial_transactions_insert_visibility_v314"
      ON public.trial_transactions
      FOR INSERT
      TO authenticated
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND user_id = auth.uid()
        AND (wallet_id IS NULL OR public.sakuruma_can_write_wallet(wallet_id))
      );

    -- UPDATE: wajib pada dompet yang boleh ditulis oleh user
    CREATE POLICY "trial_transactions_update_visibility_v314"
      ON public.trial_transactions
      FOR UPDATE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (wallet_id IS NULL OR public.sakuruma_can_write_wallet(wallet_id))
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (wallet_id IS NULL OR public.sakuruma_can_write_wallet(wallet_id))
      );

    -- DELETE: hanya pemilik transaksi atau dompet yang boleh ditulis
    CREATE POLICY "trial_transactions_delete_visibility_v314"
      ON public.trial_transactions
      FOR DELETE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          user_id = auth.uid()
          OR (wallet_id IS NOT NULL AND public.sakuruma_can_write_wallet(wallet_id))
        )
      );
  END IF;
END $$;

-- 6. Trigger penegakan sisi server pada trial_transactions (tetap aktif walau lewat RPC SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.enforce_trial_tx_wallet_write_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.wallet_id IS NOT NULL THEN
    IF NOT public.sakuruma_can_write_wallet(NEW.wallet_id) THEN
      RAISE EXCEPTION 'ERR_WALLET_READ_ONLY: Dompet ini hanya bisa dicatat oleh pemiliknya.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.trial_transactions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_enforce_trial_tx_wallet_write_access ON public.trial_transactions;
    CREATE TRIGGER trg_enforce_trial_tx_wallet_write_access
      BEFORE INSERT OR UPDATE ON public.trial_transactions
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_trial_tx_wallet_write_access();
  END IF;
END $$;

-- 7. Perbarui RLS pada public.trial_inbox_drafts (jika tabel ada) agar draf dompet PERSONAL tidak bocor
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_inbox_drafts') IS NOT NULL THEN
    ALTER TABLE public.trial_inbox_drafts ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.trial_inbox_drafts FROM PUBLIC, anon;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_inbox_drafts'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_inbox_drafts', pol.policyname);
    END LOOP;

    CREATE POLICY "trial_inbox_drafts_visibility_v314"
      ON public.trial_inbox_drafts
      FOR ALL
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND upper(public.sakuruma_current_family_role()) <> 'ANAK'
        AND (
          detected_wallet_id IS NULL
          OR public.sakuruma_can_read_wallet(detected_wallet_id)
        )
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND upper(public.sakuruma_current_family_role()) <> 'ANAK'
        AND (
          detected_wallet_id IS NULL
          OR public.sakuruma_can_write_wallet(detected_wallet_id)
        )
      );
  END IF;
END $$;

-- 8. RPC agregat aman: mengembalikan HANYA total alokasi dompet PERSONAL pasangan (tanpa nama/rincian)
CREATE OR REPLACE FUNCTION public.trial_get_partner_personal_allocation(
  p_month_key text DEFAULT NULL
)
RETURNS TABLE (
  wallet_count integer,
  total_allocated_balance numeric,
  monthly_allocation_inflow numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid := public.sakuruma_current_family_id();
  v_role text := upper(public.sakuruma_current_family_role());
  v_wallet_count integer := 0;
  v_total_balance numeric := 0;
  v_monthly_inflow numeric := 0;
BEGIN
  IF v_uid IS NULL OR v_family_id IS NULL OR v_role = 'ANAK' THEN
    RETURN QUERY SELECT 0::integer, 0::numeric, 0::numeric;
    RETURN;
  END IF;

  IF to_regclass('public.trial_wallets') IS NULL THEN
    RETURN QUERY SELECT 0::integer, 0::numeric, 0::numeric;
    RETURN;
  END IF;

  SELECT
    COUNT(*)::integer,
    COALESCE(SUM(GREATEST(0, COALESCE(w.current_balance, 0))), 0)::numeric
  INTO v_wallet_count, v_total_balance
  FROM public.trial_wallets w
  WHERE w.family_id = v_family_id
    AND w.status <> 'ARCHIVED'
    AND COALESCE(w.visibility, 'SHARED') = 'PERSONAL'
    AND w.owner_user_id IS NOT NULL
    AND w.owner_user_id <> v_uid;

  IF v_wallet_count > 0 AND to_regclass('public.trial_transactions') IS NOT NULL THEN
    SELECT COALESCE(SUM(GREATEST(0, COALESCE(t.amount, 0))), 0)::numeric
    INTO v_monthly_inflow
    FROM public.trial_transactions t
    JOIN public.trial_wallets tw ON tw.id = t.to_wallet_id
    WHERE t.family_id = v_family_id
      AND COALESCE(t.is_archived, false) = false
      AND t.tx_type = 'TRANSFER'
      AND (p_month_key IS NULL OR p_month_key = '' OR t.month_key = p_month_key)
      AND tw.family_id = v_family_id
      AND tw.status <> 'ARCHIVED'
      AND COALESCE(tw.visibility, 'SHARED') = 'PERSONAL'
      AND tw.owner_user_id IS NOT NULL
      AND tw.owner_user_id <> v_uid
      AND (t.wallet_id IS NULL OR t.wallet_id <> t.to_wallet_id);
  END IF;

  RETURN QUERY SELECT v_wallet_count, v_total_balance, v_monthly_inflow;
END;
$$;

REVOKE ALL ON FUNCTION public.trial_get_partner_personal_allocation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trial_get_partner_personal_allocation(text) TO authenticated;

COMMIT;
