-- ============================================================================
-- Sakuruma v3.1.2 — Penegakan Kuota Server-Side (TAHAP 1.2)
-- ============================================================================
-- Cakupan migrasi ini (lanjutan idempoten dari v3.1.1):
--   1. Batas 20 scan struk AI / pengguna / hari (WIB, Asia/Jakarta) di sisi server:
--      - Tabel public.receipt_scan_daily_usage dengan RLS aktif (klien hanya bisa
--        membaca miliknya sendiri; seluruh penulisan hanya lewat service_role).
--      - RPC atomik public.consume_receipt_scan_quota(p_user_id, p_daily_limit)
--        memakai INSERT ... ON CONFLICT ... DO UPDATE ... WHERE scan_count < limit
--        sehingga bebas race condition dan hanya dapat dipanggil service_role
--        (Edge Function gemini-receipt-scan).
--      - RPC pendamping public.refund_receipt_scan_quota(p_user_id, p_usage_date)
--        untuk mengembalikan 1 kuota jika API upstream Gemini gagal (502/network).
--   2. Menutup celah bypass kuota 100 transaksi pada public.trial_transactions:
--      - Helper SECURITY DEFINER non-rekursif:
--          * public.sakuruma_family_trial_tx_limit(p_family_id)
--          * public.sakuruma_count_trial_transactions(p_family_id)
--      - Trigger BEFORE INSERT OR UPDATE public.enforce_trial_tx_quota() dengan
--        pg_advisory_xact_lock per keluarga agar sisipan paralel (direct PostgREST
--        maupun RPC) serta upaya un-archive tidak pernah melampaui batas kuota.
--      - Memecah policy FOR ALL lama pada public.trial_transactions menjadi policy
--        eksplisit SELECT, INSERT (termasuk cek kuota), UPDATE, dan DELETE.
--
-- Keamanan data:
--   - 100% idempoten (aman dijalankan berulang kali di Supabase SQL Editor).
--   - TIDAK menghapus atau mengubah data transaksi pengguna yang sudah ada.
-- ============================================================================

BEGIN;

-- ============================================================================
-- BAGIAN 1: Kuota Harian Scan Struk AI (20 scan / pengguna / hari WIB)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.receipt_scan_daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL,
  scan_count integer NOT NULL DEFAULT 0 CHECK (scan_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_receipt_scan_daily_usage_date
  ON public.receipt_scan_daily_usage (usage_date DESC);

ALTER TABLE public.receipt_scan_daily_usage ENABLE ROW LEVEL SECURITY;

-- Klien hanya boleh melihat kuota miliknya sendiri; dilarang keras menulis langsung.
REVOKE ALL ON TABLE public.receipt_scan_daily_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.receipt_scan_daily_usage TO authenticated;
GRANT ALL ON TABLE public.receipt_scan_daily_usage TO service_role;

DROP POLICY IF EXISTS "receipt_scan_daily_usage_select_own" ON public.receipt_scan_daily_usage;
CREATE POLICY "receipt_scan_daily_usage_select_own"
  ON public.receipt_scan_daily_usage
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- RPC atomik konsumsi kuota scan struk harian (hanya untuk service_role / Edge Function)
CREATE OR REPLACE FUNCTION public.consume_receipt_scan_quota(
  p_user_id uuid,
  p_daily_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_daily_limit, 20), 200));
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_used integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'USER_ID_REQUIRED: p_user_id wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.receipt_scan_daily_usage (user_id, usage_date, scan_count, updated_at)
  VALUES (p_user_id, v_today, 1, now())
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET scan_count = public.receipt_scan_daily_usage.scan_count + 1,
        updated_at = now()
    WHERE public.receipt_scan_daily_usage.scan_count < v_limit
  RETURNING scan_count INTO v_used;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'used', v_used,
      'limit', v_limit,
      'remaining', GREATEST(0, v_limit - v_used),
      'usage_date', v_today::text
    );
  END IF;

  SELECT scan_count INTO v_used
  FROM public.receipt_scan_daily_usage
  WHERE user_id = p_user_id
    AND usage_date = v_today;

  RETURN jsonb_build_object(
    'allowed', false,
    'used', COALESCE(v_used, v_limit),
    'limit', v_limit,
    'remaining', 0,
    'usage_date', v_today::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_receipt_scan_quota(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_receipt_scan_quota(uuid, integer) TO service_role;

-- RPC pendamping: kembalikan 1 kuota jika panggilan upstream Gemini gagal
CREATE OR REPLACE FUNCTION public.refund_receipt_scan_quota(
  p_user_id uuid,
  p_usage_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date := COALESCE(p_usage_date, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_used integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('refunded', false, 'used', 0, 'usage_date', v_date::text);
  END IF;

  UPDATE public.receipt_scan_daily_usage
  SET scan_count = GREATEST(0, scan_count - 1),
      updated_at = now()
  WHERE user_id = p_user_id
    AND usage_date = v_date
    AND scan_count > 0
  RETURNING scan_count INTO v_used;

  RETURN jsonb_build_object(
    'refunded', FOUND,
    'used', COALESCE(v_used, 0),
    'usage_date', v_date::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_receipt_scan_quota(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_receipt_scan_quota(uuid, date) TO service_role;

-- ============================================================================
-- BAGIAN 2: Penegakan Kuota 100 Transaksi pada public.trial_transactions
-- ============================================================================

-- Helper non-rekursif: baca batas kuota transaksi uji coba milik keluarga (default 100)
CREATE OR REPLACE FUNCTION public.sakuruma_family_trial_tx_limit(p_family_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT GREATEST(
    1,
    COALESCE(
      (SELECT f.trial_tx_limit FROM public.families f WHERE f.id = p_family_id LIMIT 1),
      100
    )
  )::integer;
$$;

REVOKE ALL ON FUNCTION public.sakuruma_family_trial_tx_limit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sakuruma_family_trial_tx_limit(uuid) TO authenticated, service_role;

-- Helper non-rekursif: hitung transaksi aktif (belum diarsipkan) pada keluarga
CREATE OR REPLACE FUNCTION public.sakuruma_count_trial_transactions(p_family_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::integer
  FROM public.trial_transactions
  WHERE family_id = p_family_id
    AND COALESCE(is_archived, false) = false;
$$;

REVOKE ALL ON FUNCTION public.sakuruma_count_trial_transactions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sakuruma_count_trial_transactions(uuid) TO authenticated, service_role;

-- Trigger server-side: kunci kuota secara atomik (tahan direct PostgREST & race condition)
CREATE OR REPLACE FUNCTION public.enforce_trial_tx_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
  v_limit integer := 100;
  v_active_count integer := 0;
  v_needs_check boolean := false;
BEGIN
  -- Pemeliharaan internal lewat service_role tetap diizinkan.
  IF v_jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.family_id IS NULL THEN
    RAISE EXCEPTION 'FAMILY_REQUIRED: family_id wajib diisi pada transaksi uji coba.'
      USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.family_id IS DISTINCT FROM OLD.family_id THEN
      RAISE EXCEPTION 'FORBIDDEN_FAMILY_CHANGE: family_id transaksi tidak boleh dipindahkan.'
        USING ERRCODE = '42501';
    END IF;

    -- Cek kuota saat mencoba mengaktifkan kembali (un-archive) transaksi yang sudah diarsipkan.
    IF COALESCE(OLD.is_archived, false) = true AND COALESCE(NEW.is_archived, false) = false THEN
      v_needs_check := true;
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_archived, false) = false THEN
      v_needs_check := true;
    END IF;
  END IF;

  IF v_needs_check THEN
    -- Serialisasi per keluarga dalam transaksi saat ini untuk mencegah bypass lewat sisipan paralel.
    PERFORM pg_advisory_xact_lock(hashtext('sakuruma_trial_tx_quota:' || NEW.family_id::text));

    v_limit := public.sakuruma_family_trial_tx_limit(NEW.family_id);

    SELECT COUNT(*)::integer INTO v_active_count
    FROM public.trial_transactions
    WHERE family_id = NEW.family_id
      AND COALESCE(is_archived, false) = false;

    IF v_active_count >= v_limit THEN
      RAISE EXCEPTION 'TRIAL_QUOTA_EXCEEDED: Batas uji coba % transaksi telah tercapai. Hubungkan Google Drive pribadi untuk pencatatan tanpa batas.', v_limit
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Pasang ulang policy eksplisit & trigger secara idempoten pada public.trial_transactions
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_transactions') IS NOT NULL THEN
    ALTER TABLE public.trial_transactions ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON TABLE public.trial_transactions FROM anon;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_transactions'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_transactions', pol.policyname);
    END LOOP;

    -- SELECT: hanya transaksi milik keluarga sendiri
    CREATE POLICY "trial_transactions_select_family"
      ON public.trial_transactions
      FOR SELECT
      TO authenticated
      USING (family_id = public.sakuruma_current_family_id());

    -- INSERT: wajib di keluarga sendiri, milik user sendiri, status aktif, dan masih di bawah kuota
    CREATE POLICY "trial_transactions_insert_quota_checked"
      ON public.trial_transactions
      FOR INSERT
      TO authenticated
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (user_id IS NULL OR user_id = auth.uid())
        AND COALESCE(is_archived, false) = false
        AND public.sakuruma_count_trial_transactions(family_id) < public.sakuruma_family_trial_tx_limit(family_id)
      );

    -- UPDATE: hanya pada keluarga sendiri (upaya un-archive melebihi kuota juga diblokir trigger)
    CREATE POLICY "trial_transactions_update_family"
      ON public.trial_transactions
      FOR UPDATE
      TO authenticated
      USING (family_id = public.sakuruma_current_family_id())
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (
          COALESCE(is_archived, false) = true
          OR public.sakuruma_count_trial_transactions(family_id) <= public.sakuruma_family_trial_tx_limit(family_id)
        )
      );

    -- DELETE: hanya pemilik transaksi atau pengurus keluarga (ADMIN/SUAMI/ISTRI)
    CREATE POLICY "trial_transactions_delete_family"
      ON public.trial_transactions
      FOR DELETE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          user_id = auth.uid()
          OR upper(public.sakuruma_current_family_role()) IN ('ADMIN', 'SUAMI', 'ISTRI')
        )
      );

    DROP TRIGGER IF EXISTS trg_enforce_trial_tx_quota ON public.trial_transactions;
    CREATE TRIGGER trg_enforce_trial_tx_quota
      BEFORE INSERT OR UPDATE ON public.trial_transactions
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_trial_tx_quota();
  END IF;
END $$;

COMMIT;
