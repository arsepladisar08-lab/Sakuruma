-- ============================================================================
-- Sakuruma v3.1.6 — Perbaikan Audit Independen (Keamanan, Hak Akses & Privasi)
-- ============================================================================
-- Lanjutan idempoten dari v3.1.5. JANGAN menjalankan ulang migrasi v2.x / v3.0.
--
-- Cakupan perbaikan:
--   [Bug 3] trial_wallets:
--     - Klien terautentikasi DILARANG mengubah owner_user_id (atau family_id).
--     - Kolom visibility HANYA boleh diubah oleh pemilik dompet (owner_user_id = auth.uid()).
--     - Mencegah non-pemilik mengambil alih dompet SHARED lalu mengubahnya menjadi PERSONAL.
--   [Bug 4] trial_obligations:
--     - Peran ANAK (dan PENDING) DILARANG menambah, mengubah, atau menghapus kewajiban/tagihan.
--   [Bug 5] Masa transisi Lifetime (Grace Period):
--     - Dihitung dari tanggal TERBARU antara families.created_at dan tanggal mulai pembatasan
--       (disimpan di app_runtime_settings 'lifetime_restriction_start_at', default
--       '2026-12-25T00:00:00+07:00', atau override lewat parameter p_restriction_start_at).
--   [Bug 7] Isolasi data rekening pencairan Syiar:
--     - Dipindahkan ke tabel terpisah public.syiar_payout_accounts dengan RLS ketat:
--       HANYA terbaca oleh pemohon (requested_by = auth.uid()) dan Super Admin.
--     - Data rekening lama pada referral_syiar_events disalin idempoten ke tabel baru,
--       lalu kolom rekening yang sebelumnya terekspos keluarga dibersihkan HANYA setelah
--       baris tujuan terkonfirmasi ada di syiar_payout_accounts.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. [Bug 3] Penguncian owner_user_id & visibility pada public.trial_wallets
-- ============================================================================

CREATE OR REPLACE FUNCTION public.protect_trial_wallet_owner_and_visibility()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  -- Bypass hanya untuk operasi backend service_role atau SQL Editor tanpa sesi user JWT
  IF v_uid IS NULL OR v_jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Klien tidak boleh membuat dompet atas nama user lain
    IF NEW.owner_user_id IS NOT NULL AND NEW.owner_user_id <> v_uid THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN_OWNER: Pemilik dompet baru wajib akun Anda sendiri.'
        USING ERRCODE = '42501';
    END IF;
    NEW.owner_user_id := v_uid;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Klien DILARANG mengubah pemilik dompet atau memindahkan keluarga dompet
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN_OWNER_CHANGE: Pemilik dompet tidak dapat diubah.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.family_id IS DISTINCT FROM OLD.family_id THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN_FAMILY_CHANGE: Keluarga dompet tidak dapat diubah.'
        USING ERRCODE = '42501';
    END IF;

    -- Kolom visibility HANYA boleh diubah oleh pemilik dompet sendiri
    IF NEW.visibility IS DISTINCT FROM OLD.visibility THEN
      IF OLD.owner_user_id IS NULL OR OLD.owner_user_id <> v_uid THEN
        RAISE EXCEPTION 'ERR_FORBIDDEN_VISIBILITY_CHANGE: Hanya pemilik dompet yang dapat mengubah visibilitas dompet.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.trial_wallets') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_protect_trial_wallet_owner_and_visibility ON public.trial_wallets;
    CREATE TRIGGER trg_protect_trial_wallet_owner_and_visibility
      BEFORE INSERT OR UPDATE ON public.trial_wallets
      FOR EACH ROW
      EXECUTE FUNCTION public.protect_trial_wallet_owner_and_visibility();

    -- Perketat policy UPDATE sebagai pertahanan berlapis di samping trigger
    DROP POLICY IF EXISTS "trial_wallets_update_visibility_v314" ON public.trial_wallets;
    DROP POLICY IF EXISTS "trial_wallets_update_visibility_v316" ON public.trial_wallets;
    CREATE POLICY "trial_wallets_update_visibility_v316"
      ON public.trial_wallets
      FOR UPDATE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR (
            upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
            AND COALESCE(visibility, 'SHARED') = 'SHARED'
          )
        )
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND (
          owner_user_id = auth.uid()
          OR (
            upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
            AND COALESCE(visibility, 'SHARED') = 'SHARED'
          )
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 2. [Bug 4] Blokir peran ANAK untuk INSERT / UPDATE / DELETE trial_obligations
-- ============================================================================

DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.trial_obligations') IS NOT NULL THEN
    ALTER TABLE public.trial_obligations ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.trial_obligations FROM PUBLIC, anon;

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'trial_obligations'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.trial_obligations', pol.policyname);
    END LOOP;

    -- SELECT: tetap bisa dibaca anggota keluarga (non-PENDING)
    CREATE POLICY "trial_obligations_select_family_v316"
      ON public.trial_obligations
      FOR SELECT
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND upper(COALESCE(public.sakuruma_current_family_role(), '')) <> 'PENDING'
      );

    -- INSERT: hanya anggota dewasa (bukan ANAK / PENDING)
    CREATE POLICY "trial_obligations_insert_adult_v316"
      ON public.trial_obligations
      FOR INSERT
      TO authenticated
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
        AND (user_id IS NULL OR user_id = auth.uid())
      );

    -- UPDATE: hanya anggota dewasa (bukan ANAK / PENDING)
    CREATE POLICY "trial_obligations_update_adult_v316"
      ON public.trial_obligations
      FOR UPDATE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
      )
      WITH CHECK (
        family_id = public.sakuruma_current_family_id()
        AND upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
      );

    -- DELETE: hanya anggota dewasa (bukan ANAK / PENDING)
    CREATE POLICY "trial_obligations_delete_adult_v316"
      ON public.trial_obligations
      FOR DELETE
      TO authenticated
      USING (
        family_id = public.sakuruma_current_family_id()
        AND upper(COALESCE(public.sakuruma_current_family_role(), '')) NOT IN ('ANAK', 'PENDING')
      );
  END IF;
END $$;

-- ============================================================================
-- 3. [Bug 5] Penyelarasan Masa Transisi: GREATEST(families.created_at, restriction_start_at)
-- ============================================================================

INSERT INTO public.app_runtime_settings (setting_key, bool_value, text_value)
VALUES (
  'lifetime_restriction_start_at',
  true,
  '2026-12-25T00:00:00+07:00'
)
ON CONFLICT (setting_key) DO NOTHING;

-- Ganti fungsi kuota agar memakai tanggal terbaru antara families.created_at dan tanggal mulai pembatasan.
-- Overload 5 argumen dengan default NULL pada argumen ke-5 tetap kompatibel mundur dengan panggilan 4 argumen.
DROP FUNCTION IF EXISTS public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer);
DROP FUNCTION IF EXISTS public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer, timestamptz);

CREATE OR REPLACE FUNCTION public.resolve_and_consume_receipt_scan_quota(
  p_user_id uuid,
  p_free_limit integer DEFAULT 5,
  p_lifetime_limit integer DEFAULT 30,
  p_grace_days integer DEFAULT 30,
  p_restriction_start_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_free_limit integer := GREATEST(1, LEAST(COALESCE(p_free_limit, 5), 100));
  v_lifetime_limit integer := GREATEST(v_free_limit, LEAST(COALESCE(p_lifetime_limit, 30), 200));
  v_grace_days integer := GREATEST(0, LEAST(COALESCE(p_grace_days, 30), 180));
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_family_id uuid;
  v_profile_created_at timestamptz;
  v_family_created_at timestamptz;
  v_license_tier text := 'FREE';
  v_is_lifetime boolean := false;
  v_setting_start_text text;
  v_restriction_start timestamptz;
  v_account_created timestamptz;
  v_grace_anchor timestamptz;
  v_grace_ends_at timestamptz;
  v_in_grace boolean := false;
  v_effective_tier text := 'FREE';
  v_effective_limit integer := v_free_limit;
  v_used integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'USER_ID_REQUIRED: p_user_id wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.family_id, p.created_at
  INTO v_family_id, v_profile_created_at
  FROM public.profiles p
  WHERE p.id = p_user_id
  LIMIT 1;

  IF v_family_id IS NOT NULL THEN
    SELECT COALESCE(f.license_tier, 'FREE'), f.created_at
    INTO v_license_tier, v_family_created_at
    FROM public.families f
    WHERE f.id = v_family_id
    LIMIT 1;
  END IF;

  v_license_tier := UPPER(COALESCE(v_license_tier, 'FREE'));
  v_is_lifetime := v_license_tier IN ('LIFETIME_SERUMAH', 'LIFETIME_FOUNDER');

  -- Tentukan tanggal mulai pembatasan (parameter -> app_runtime_settings -> default 2026-12-25T00:00:00+07:00)
  v_restriction_start := p_restriction_start_at;
  IF v_restriction_start IS NULL THEN
    SELECT s.text_value
    INTO v_setting_start_text
    FROM public.app_runtime_settings s
    WHERE s.setting_key = 'lifetime_restriction_start_at'
    LIMIT 1;

    BEGIN
      IF v_setting_start_text IS NOT NULL AND trim(v_setting_start_text) <> '' THEN
        v_restriction_start := trim(v_setting_start_text)::timestamptz;
      END IF;
    EXCEPTION WHEN others THEN
      v_restriction_start := NULL;
    END;
  END IF;
  IF v_restriction_start IS NULL THEN
    v_restriction_start := '2026-12-25T00:00:00+07:00'::timestamptz;
  END IF;

  -- Tanggal jangkar masa transisi = tanggal TERBARU antara families.created_at dan tanggal mulai pembatasan
  v_account_created := COALESCE(v_family_created_at, v_profile_created_at, now());
  v_grace_anchor := GREATEST(v_account_created, v_restriction_start);
  v_grace_ends_at := v_grace_anchor + make_interval(days => v_grace_days);
  v_in_grace := (NOT v_is_lifetime) AND (v_grace_days > 0) AND (now() < v_grace_ends_at);

  IF v_is_lifetime THEN
    v_effective_tier := v_license_tier;
    v_effective_limit := v_lifetime_limit;
  ELSIF v_in_grace THEN
    v_effective_tier := 'GRACE_PERIOD';
    v_effective_limit := v_lifetime_limit;
  ELSE
    v_effective_tier := 'FREE';
    v_effective_limit := v_free_limit;
  END IF;

  INSERT INTO public.receipt_scan_daily_usage (user_id, usage_date, scan_count, updated_at)
  VALUES (p_user_id, v_today, 1, now())
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET scan_count = public.receipt_scan_daily_usage.scan_count + 1,
        updated_at = now()
    WHERE public.receipt_scan_daily_usage.scan_count < v_effective_limit
  RETURNING scan_count INTO v_used;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'used', v_used,
      'limit', v_effective_limit,
      'remaining', GREATEST(0, v_effective_limit - v_used),
      'usage_date', v_today::text,
      'license_tier', v_license_tier,
      'effective_tier', v_effective_tier,
      'in_grace_period', v_in_grace,
      'grace_ends_at', v_grace_ends_at,
      'restriction_start_at', v_restriction_start
    );
  END IF;

  SELECT scan_count INTO v_used
  FROM public.receipt_scan_daily_usage
  WHERE user_id = p_user_id
    AND usage_date = v_today;

  RETURN jsonb_build_object(
    'allowed', false,
    'used', COALESCE(v_used, v_effective_limit),
    'limit', v_effective_limit,
    'remaining', 0,
    'usage_date', v_today::text,
    'license_tier', v_license_tier,
    'effective_tier', v_effective_tier,
    'in_grace_period', v_in_grace,
    'grace_ends_at', v_grace_ends_at,
    'restriction_start_at', v_restriction_start
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer, timestamptz)
  TO service_role;

-- ============================================================================
-- 4. [Bug 7] Tabel Terpisah Data Rekening Pencairan Syiar (Hanya Pemohon & Super Admin)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.syiar_payout_accounts (
  event_id uuid PRIMARY KEY REFERENCES public.referral_syiar_events(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payout_channel text NOT NULL CHECK (char_length(trim(payout_channel)) BETWEEN 2 AND 40),
  payout_destination text NOT NULL CHECK (char_length(trim(payout_destination)) BETWEEN 5 AND 60),
  payout_account_name text NOT NULL CHECK (char_length(trim(payout_account_name)) BETWEEN 2 AND 80),
  payout_notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_syiar_payout_accounts_requested_by
  ON public.syiar_payout_accounts (requested_by);

ALTER TABLE public.syiar_payout_accounts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.syiar_payout_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.syiar_payout_accounts TO authenticated;
GRANT ALL ON TABLE public.syiar_payout_accounts TO service_role;

DROP POLICY IF EXISTS "syiar_payout_accounts_select_owner_or_superadmin" ON public.syiar_payout_accounts;
CREATE POLICY "syiar_payout_accounts_select_owner_or_superadmin"
  ON public.syiar_payout_accounts
  FOR SELECT
  TO authenticated
  USING (
    requested_by = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.platform_role = 'SUPER_ADMIN'
    )
  );

-- Migrasi idempoten data rekening lama (jika ada) dari referral_syiar_events ke syiar_payout_accounts
DO $$
BEGIN
  IF to_regclass('public.referral_syiar_events') IS NOT NULL THEN
    INSERT INTO public.syiar_payout_accounts (
      event_id,
      family_id,
      requested_by,
      payout_channel,
      payout_destination,
      payout_account_name,
      payout_notes,
      created_at,
      updated_at
    )
    SELECT
      e.id,
      e.referrer_family_id,
      e.payout_requested_by,
      left(trim(e.payout_channel), 40),
      left(trim(e.payout_destination), 60),
      left(trim(e.payout_account_name), 80),
      e.payout_notes,
      COALESCE(e.payout_requested_at, e.created_at, now()),
      now()
    FROM public.referral_syiar_events e
    WHERE e.payout_requested_by IS NOT NULL
      AND e.payout_channel IS NOT NULL
      AND char_length(trim(e.payout_channel)) >= 2
      AND e.payout_destination IS NOT NULL
      AND char_length(trim(e.payout_destination)) >= 5
      AND e.payout_account_name IS NOT NULL
      AND char_length(trim(e.payout_account_name)) >= 2
    ON CONFLICT (event_id) DO NOTHING;

    -- Bersihkan salinan PII rekening dari tabel keluarga HANYA untuk baris yang sudah aman di syiar_payout_accounts
    UPDATE public.referral_syiar_events e
    SET payout_channel = NULL,
        payout_destination = NULL,
        payout_account_name = NULL,
        payout_notes = NULL
    WHERE (
        e.payout_channel IS NOT NULL
        OR e.payout_destination IS NOT NULL
        OR e.payout_account_name IS NOT NULL
        OR e.payout_notes IS NOT NULL
      )
      AND EXISTS (
        SELECT 1
        FROM public.syiar_payout_accounts a
        WHERE a.event_id = e.id
      );
  END IF;
END $$;

-- Perbarui RPC request_syiar_payout agar menulis data rekening HANYA ke public.syiar_payout_accounts
CREATE OR REPLACE FUNCTION public.request_syiar_payout(
  p_event_id uuid,
  p_channel text,
  p_destination text,
  p_account_name text,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_family_role text;
  v_enabled boolean := false;
  v_row public.referral_syiar_events%ROWTYPE;
  v_channel text := left(trim(COALESCE(p_channel, '')), 40);
  v_dest text := left(trim(COALESCE(p_destination, '')), 60);
  v_acc_name text := left(trim(COALESCE(p_account_name, '')), 80);
  v_notes text := left(trim(COALESCE(p_notes, '')), 200);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Sesi login tidak ditemukan.');
  END IF;

  SELECT bool_value INTO v_enabled
  FROM public.app_runtime_settings
  WHERE setting_key = 'syiar_manual_payout_enabled'
  LIMIT 1;

  IF COALESCE(v_enabled, false) = false THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PAYOUT_DISABLED',
      'message', 'Pencairan manual apresiasi Syiar belum diaktifkan oleh pengelola. Saldo Anda tetap tercatat aman.'
    );
  END IF;

  SELECT p.family_id, upper(COALESCE(p.family_role, ''))
  INTO v_family_id, v_family_role
  FROM public.profiles p
  WHERE p.id = v_uid
  LIMIT 1;

  IF v_family_id IS NULL OR v_family_role IN ('ANAK', 'PENDING') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Hanya anggota keluarga dewasa yang dapat mengajukan pencairan Syiar.');
  END IF;

  IF length(v_channel) < 2 OR length(v_dest) < 5 OR length(v_acc_name) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Lengkapi bank/e-wallet, nomor tujuan, dan nama pemilik rekening.');
  END IF;

  SELECT * INTO v_row
  FROM public.referral_syiar_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.referrer_family_id <> v_family_id THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Data apresiasi Syiar tidak ditemukan pada keluarga Anda.');
  END IF;

  IF v_row.event_type <> 'LIFETIME_UPGRADE' OR COALESCE(v_row.reward_amount_idr, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Apresiasi ini tidak memiliki nominal pencairan.');
  END IF;

  IF v_row.reward_status NOT IN ('PENDING', 'REJECTED') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'message', format('Status saat ini (%s) tidak dapat diajukan ulang.', v_row.reward_status)
    );
  END IF;

  -- Simpan data rekening sensitif HANYA di tabel khusus syiar_payout_accounts
  INSERT INTO public.syiar_payout_accounts (
    event_id,
    family_id,
    requested_by,
    payout_channel,
    payout_destination,
    payout_account_name,
    payout_notes,
    updated_at
  )
  VALUES (
    p_event_id,
    v_family_id,
    v_uid,
    v_channel,
    v_dest,
    v_acc_name,
    NULLIF(v_notes, ''),
    now()
  )
  ON CONFLICT (event_id) DO UPDATE
    SET requested_by = EXCLUDED.requested_by,
        payout_channel = EXCLUDED.payout_channel,
        payout_destination = EXCLUDED.payout_destination,
        payout_account_name = EXCLUDED.payout_account_name,
        payout_notes = EXCLUDED.payout_notes,
        updated_at = now();

  -- Perbarui status non-PII pada referral_syiar_events tanpa menyimpan nomor rekening di tabel keluarga
  UPDATE public.referral_syiar_events
  SET reward_status = 'REQUESTED',
      payout_channel = NULL,
      payout_destination = NULL,
      payout_account_name = NULL,
      payout_notes = NULL,
      payout_requested_by = v_uid,
      payout_requested_at = now(),
      payout_reject_reason = NULL
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', p_event_id,
    'reward_status', 'REQUESTED',
    'message', 'Pengajuan pencairan Syiar berhasil dikirim untuk verifikasi pengelola.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_syiar_payout(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_syiar_payout(uuid, text, text, text, text) TO authenticated;

-- Perbarui RPC Super Admin agar membaca rekening dari syiar_payout_accounts
CREATE OR REPLACE FUNCTION public.admin_list_syiar_payout_requests()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super boolean := false;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.platform_role = 'SUPER_ADMIN'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RETURN jsonb_build_object('ok', false, 'rows', '[]'::jsonb, 'message', 'Akses ditolak (khusus Super Admin).');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'referrer_family_id', e.referrer_family_id,
        'referrer_family_name', COALESCE(f.name, 'Keluarga Sakuruma'),
        'referral_code', e.referral_code,
        'event_type', e.event_type,
        'reward_status', e.reward_status,
        'reward_amount_idr', e.reward_amount_idr,
        'payout_channel', a.payout_channel,
        'payout_destination', a.payout_destination,
        'payout_account_name', a.payout_account_name,
        'payout_notes', a.payout_notes,
        'payout_requested_by', e.payout_requested_by,
        'payout_requested_at', e.payout_requested_at,
        'payout_verified_at', e.payout_verified_at,
        'payout_reject_reason', e.payout_reject_reason,
        'created_at', e.created_at
      )
      ORDER BY
        CASE e.reward_status
          WHEN 'REQUESTED' THEN 0
          WHEN 'PENDING' THEN 1
          WHEN 'REJECTED' THEN 2
          ELSE 3
        END,
        COALESCE(e.payout_requested_at, e.created_at) DESC
    ),
    '[]'::jsonb
  ) INTO v_rows
  FROM public.referral_syiar_events e
  LEFT JOIN public.families f ON f.id = e.referrer_family_id
  LEFT JOIN public.syiar_payout_accounts a ON a.event_id = e.id
  WHERE e.event_type = 'LIFETIME_UPGRADE'
    AND e.reward_amount_idr > 0;

  RETURN jsonb_build_object('ok', true, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_syiar_payout_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_syiar_payout_requests() TO authenticated;

-- Perbarui admin_review_syiar_payout agar catatan verifikasi tidak menulis PII kembali ke referral_syiar_events
CREATE OR REPLACE FUNCTION public.admin_review_syiar_payout(
  p_event_id uuid,
  p_decision text,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super boolean := false;
  v_decision text := upper(trim(COALESCE(p_decision, '')));
  v_notes text := left(trim(COALESCE(p_notes, '')), 240);
  v_row public.referral_syiar_events%ROWTYPE;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.platform_role = 'SUPER_ADMIN'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Hanya Super Admin yang dapat memverifikasi pencairan Syiar.');
  END IF;

  IF v_decision NOT IN ('PAID', 'REJECTED') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Keputusan harus PAID atau REJECTED.');
  END IF;

  SELECT * INTO v_row
  FROM public.referral_syiar_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Data apresiasi Syiar tidak ditemukan.');
  END IF;

  IF v_row.reward_status NOT IN ('REQUESTED', 'PENDING', 'APPROVED') THEN
    RETURN jsonb_build_object('ok', false, 'message', format('Status %s sudah final.', v_row.reward_status));
  END IF;

  UPDATE public.referral_syiar_events
  SET reward_status = v_decision,
      payout_verified_by = auth.uid(),
      payout_verified_at = now(),
      payout_reject_reason = CASE WHEN v_decision = 'REJECTED' THEN NULLIF(v_notes, '') ELSE NULL END
  WHERE id = p_event_id;

  IF v_decision = 'PAID' AND v_notes <> '' THEN
    UPDATE public.syiar_payout_accounts
    SET payout_notes = v_notes,
        updated_at = now()
    WHERE event_id = p_event_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', p_event_id,
    'reward_status', v_decision,
    'message', CASE
      WHEN v_decision = 'PAID' THEN 'Pencairan Syiar ditandai LUNAS (PAID).'
      ELSE 'Pengajuan pencairan Syiar ditolak (REJECTED). Pengguna dapat memperbaiki tujuan dan mengajukan ulang.'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_syiar_payout(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_syiar_payout(uuid, text, text) TO authenticated;

COMMIT;
