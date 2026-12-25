-- ============================================================================
-- Sakuruma v3.1.5 — Lifetime Gate (Masa Transisi), Alur Pencairan Syiar,
-- & Pelacakan Migrasi Aman Supabase -> Google Drive (TAHAP 5.1, 5.2, 7.2)
-- ============================================================================
-- Prinsip wajib:
--   - 100% idempoten (aman dijalankan berulang kali di Supabase SQL Editor).
--   - TIDAK menghapus data lama pengguna (termasuk salinan scrapbook/ritual).
--   - Setiap tabel baru mengaktifkan RLS.
--   - TIDAK mengembalikan GRANT penuh pada public.profiles atau public.families.
--   - Memigrasikan CHECK constraint reward_status SEBELUM menambahkan status baru.
-- ============================================================================

BEGIN;

-- ============================================================================
-- BAGIAN 1 (TAHAP 5.1): Penegakan Kuota Scan Struk AI Berbasis Lisensi &
-- Masa Transisi (Grace Period) di Sisi Server
--   - Sakuruma Dasar (FREE)          : 5 scan / pengguna / hari (WIB)
--   - Sakuruma Serumah Lifetime      : 30 scan / pengguna / hari (WIB)
--   - Masa Transisi Pengguna Lama    : 30 hari penuh (kuota 30/hari)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.resolve_and_consume_receipt_scan_quota(
  p_user_id uuid,
  p_free_limit integer DEFAULT 5,
  p_lifetime_limit integer DEFAULT 30,
  p_grace_days integer DEFAULT 30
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

  -- Masa transisi ramah dihitung dari tanggal paling awal (akun/keluarga) atau 30 hari dari rollout
  v_grace_anchor := COALESCE(v_family_created_at, v_profile_created_at, now());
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
      'grace_ends_at', v_grace_ends_at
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
    'grace_ends_at', v_grace_ends_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_and_consume_receipt_scan_quota(uuid, integer, integer, integer)
  TO service_role;

-- ============================================================================
-- BAGIAN 2 (TAHAP 5.2): Alur Klaim & Pencairan Apresiasi Syiar (Rp35.000)
--   1. WAJIB migrasikan CHECK constraint reward_status terlebih dahulu
--      sebelum menambahkan status baru ('REQUESTED', 'REJECTED').
--   2. Sakelar jujur status aktif pencairan manual (default: false).
--   3. RPC aman untuk pengajuan pengguna & verifikasi Super Admin.
-- ============================================================================

DO $$
DECLARE
  v_con record;
BEGIN
  IF to_regclass('public.referral_syiar_events') IS NOT NULL THEN
    -- Hapus seluruh CHECK constraint lama pada reward_status secara aman
    FOR v_con IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = 'public.referral_syiar_events'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%reward_status%'
    LOOP
      EXECUTE format('ALTER TABLE public.referral_syiar_events DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;

    -- Pasang CHECK constraint baru yang mendukung alur PENDING -> REQUESTED -> PAID / REJECTED
    -- sembari tetap mempertahankan nilai historis ('RECORDED', 'APPROVED')
    ALTER TABLE public.referral_syiar_events
      ADD CONSTRAINT referral_syiar_events_reward_status_check
      CHECK (reward_status IN ('RECORDED', 'PENDING', 'REQUESTED', 'APPROVED', 'PAID', 'REJECTED'));

    -- Tambahkan kolom metadata pencairan secara idempoten (non-destructive)
    ALTER TABLE public.referral_syiar_events
      ADD COLUMN IF NOT EXISTS payout_channel text NULL,
      ADD COLUMN IF NOT EXISTS payout_destination text NULL,
      ADD COLUMN IF NOT EXISTS payout_account_name text NULL,
      ADD COLUMN IF NOT EXISTS payout_notes text NULL,
      ADD COLUMN IF NOT EXISTS payout_requested_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS payout_requested_at timestamptz NULL,
      ADD COLUMN IF NOT EXISTS payout_verified_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS payout_verified_at timestamptz NULL,
      ADD COLUMN IF NOT EXISTS payout_reject_reason text NULL;
  END IF;
END $$;

-- Tabel pengaturan operasional publik/internal (dengan RLS) untuk sakelar pencairan manual jujur
CREATE TABLE IF NOT EXISTS public.app_runtime_settings (
  setting_key text PRIMARY KEY,
  bool_value boolean NOT NULL DEFAULT false,
  text_value text NOT NULL DEFAULT '',
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_runtime_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.app_runtime_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.app_runtime_settings TO authenticated;
GRANT ALL ON TABLE public.app_runtime_settings TO service_role;

DROP POLICY IF EXISTS "app_runtime_settings_read_authenticated" ON public.app_runtime_settings;
CREATE POLICY "app_runtime_settings_read_authenticated"
  ON public.app_runtime_settings
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.app_runtime_settings (setting_key, bool_value, text_value)
VALUES (
  'syiar_manual_payout_enabled',
  false,
  'Pencairan manual apresiasi Syiar belum dibuka oleh pengelola. Saldo apresiasi Anda tetap tercatat aman.'
)
ON CONFLICT (setting_key) DO NOTHING;

-- RPC: Baca status sakelar pencairan Syiar (jujur ke UI)
CREATE OR REPLACE FUNCTION public.get_syiar_payout_settings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'manual_payout_enabled', s.bool_value,
        'status_note', s.text_value,
        'updated_at', s.updated_at
      )
      FROM public.app_runtime_settings s
      WHERE s.setting_key = 'syiar_manual_payout_enabled'
      LIMIT 1
    ),
    jsonb_build_object(
      'manual_payout_enabled', false,
      'status_note', 'Pencairan manual apresiasi Syiar belum dibuka oleh pengelola. Saldo apresiasi Anda tetap tercatat aman.',
      'updated_at', now()
    )
  );
$$;

REVOKE ALL ON FUNCTION public.get_syiar_payout_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_syiar_payout_settings() TO authenticated, service_role;

-- RPC: Ajukan klaim pencairan Syiar (PENDING/REJECTED -> REQUESTED)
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

  IF v_family_id IS NULL OR v_family_role = 'ANAK' THEN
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

  UPDATE public.referral_syiar_events
  SET reward_status = 'REQUESTED',
      payout_channel = v_channel,
      payout_destination = v_dest,
      payout_account_name = v_acc_name,
      payout_notes = NULLIF(v_notes, ''),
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

-- RPC Super Admin: Ubah sakelar aktif/nonaktif pencairan manual Syiar
CREATE OR REPLACE FUNCTION public.admin_set_syiar_payout_enabled(
  p_enabled boolean,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super boolean := false;
  v_note text := left(trim(COALESCE(p_note, '')), 240);
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.platform_role = 'SUPER_ADMIN'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Hanya Super Admin yang dapat mengubah status pencairan Syiar.');
  END IF;

  IF v_note = '' THEN
    v_note := CASE
      WHEN COALESCE(p_enabled, false) THEN 'Pencairan manual apresiasi Syiar sedang aktif (diproses bertahap oleh pengelola).'
      ELSE 'Pencairan manual apresiasi Syiar belum dibuka oleh pengelola. Saldo apresiasi Anda tetap tercatat aman.'
    END;
  END IF;

  INSERT INTO public.app_runtime_settings (setting_key, bool_value, text_value, updated_by, updated_at)
  VALUES ('syiar_manual_payout_enabled', COALESCE(p_enabled, false), v_note, auth.uid(), now())
  ON CONFLICT (setting_key) DO UPDATE
    SET bool_value = EXCLUDED.bool_value,
        text_value = EXCLUDED.text_value,
        updated_by = auth.uid(),
        updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'manual_payout_enabled', COALESCE(p_enabled, false),
    'status_note', v_note
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_syiar_payout_enabled(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_syiar_payout_enabled(boolean, text) TO authenticated;

-- RPC Super Admin: Daftar antrean pengajuan & histori apresiasi Syiar bernominal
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
        'payout_channel', e.payout_channel,
        'payout_destination', e.payout_destination,
        'payout_account_name', e.payout_account_name,
        'payout_notes', e.payout_notes,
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
  WHERE e.event_type = 'LIFETIME_UPGRADE'
    AND e.reward_amount_idr > 0;

  RETURN jsonb_build_object('ok', true, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_syiar_payout_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_syiar_payout_requests() TO authenticated;

-- RPC Super Admin: Verifikasi pengajuan pencairan Syiar (REQUESTED -> PAID / REJECTED)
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
      payout_reject_reason = CASE WHEN v_decision = 'REJECTED' THEN NULLIF(v_notes, '') ELSE NULL END,
      payout_notes = CASE WHEN v_decision = 'PAID' AND v_notes <> '' THEN v_notes ELSE payout_notes END
  WHERE id = p_event_id;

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

-- ============================================================================
-- BAGIAN 3 (TAHAP 7.2): Status Migrasi Aman 2-Langkah (Supabase -> Google Drive)
--   - Menyimpan bukti salin & verifikasi keterbacaan oleh kedua pasangan.
--   - TIDAK pernah menghapus salinan Supabase secara otomatis.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.family_drive_memory_migrations (
  family_id uuid PRIMARY KEY REFERENCES public.families(id) ON DELETE CASCADE,
  copied_at timestamptz NULL,
  copied_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  drive_record_count integer NOT NULL DEFAULT 0 CHECK (drive_record_count >= 0),
  verified_by_user_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  verified_spouse_count integer NOT NULL DEFAULT 0 CHECK (verified_spouse_count >= 0),
  supabase_copy_retained boolean NOT NULL DEFAULT true,
  family_deletion_consent_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  family_deletion_consent_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_drive_memory_migrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.family_drive_memory_migrations FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.family_drive_memory_migrations TO authenticated;
GRANT ALL ON TABLE public.family_drive_memory_migrations TO service_role;

DROP POLICY IF EXISTS "drive_memory_migrations_select_family" ON public.family_drive_memory_migrations;
CREATE POLICY "drive_memory_migrations_select_family"
  ON public.family_drive_memory_migrations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.family_id = family_drive_memory_migrations.family_id
    )
  );

CREATE OR REPLACE FUNCTION public.record_drive_memory_verification(
  p_drive_record_count integer DEFAULT 0,
  p_mark_copied boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_role text;
  v_existing uuid[];
  v_next uuid[];
  v_row public.family_drive_memory_migrations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Sesi login tidak ditemukan.');
  END IF;

  SELECT p.family_id, upper(COALESCE(p.family_role, ''))
  INTO v_family_id, v_role
  FROM public.profiles p
  WHERE p.id = v_uid
  LIMIT 1;

  IF v_family_id IS NULL OR v_role = 'ANAK' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Hanya pasangan / orang tua dalam keluarga yang dapat memverifikasi migrasi Drive.');
  END IF;

  INSERT INTO public.family_drive_memory_migrations (
    family_id, copied_at, copied_by, drive_record_count,
    verified_by_user_ids, verified_spouse_count, supabase_copy_retained, updated_at
  )
  VALUES (
    v_family_id,
    CASE WHEN COALESCE(p_mark_copied, false) THEN now() ELSE NULL END,
    CASE WHEN COALESCE(p_mark_copied, false) THEN v_uid ELSE NULL END,
    GREATEST(0, COALESCE(p_drive_record_count, 0)),
    ARRAY[v_uid],
    1,
    true,
    now()
  )
  ON CONFLICT (family_id) DO UPDATE
    SET copied_at = CASE
          WHEN COALESCE(p_mark_copied, false) THEN now()
          ELSE public.family_drive_memory_migrations.copied_at
        END,
        copied_by = CASE
          WHEN COALESCE(p_mark_copied, false) THEN v_uid
          ELSE public.family_drive_memory_migrations.copied_by
        END,
        drive_record_count = GREATEST(
          public.family_drive_memory_migrations.drive_record_count,
          GREATEST(0, COALESCE(p_drive_record_count, 0))
        ),
        verified_by_user_ids = CASE
          WHEN v_uid = ANY(public.family_drive_memory_migrations.verified_by_user_ids)
            THEN public.family_drive_memory_migrations.verified_by_user_ids
          ELSE array_append(public.family_drive_memory_migrations.verified_by_user_ids, v_uid)
        END,
        verified_spouse_count = cardinality(
          CASE
            WHEN v_uid = ANY(public.family_drive_memory_migrations.verified_by_user_ids)
              THEN public.family_drive_memory_migrations.verified_by_user_ids
            ELSE array_append(public.family_drive_memory_migrations.verified_by_user_ids, v_uid)
          END
        ),
        updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'family_id', v_row.family_id,
    'copied_at', v_row.copied_at,
    'drive_record_count', v_row.drive_record_count,
    'verified_by_user_ids', v_row.verified_by_user_ids,
    'verified_spouse_count', v_row.verified_spouse_count,
    'supabase_copy_retained', v_row.supabase_copy_retained
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_drive_memory_verification(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_drive_memory_verification(integer, boolean) TO authenticated;

COMMIT;
