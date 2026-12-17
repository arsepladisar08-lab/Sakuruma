-- ============================================================================
-- SAKURUMA v2.8.2 — OWASP TOP 10 SECURITY HARDENING MIGRATION
-- Target: Supabase PostgreSQL (Project ref: dvapvoyxlloxottpuyya)
--
-- Menutup celah:
--   1. [A01 Broken Access Control] Trigger BEFORE UPDATE pada public.profiles
--      agar user tidak bisa memodifikasi family_id, role, atau family_role
--      secara langsung via PostgREST PATCH (mencegah privilege escalation).
--   2. [A09 Security Logging] Tabel public.security_audit_logs + helper internal
--      log_security_event() untuk mencatat aktivitas keamanan penting.
--   3. [A04 Insecure Design] Rate-limiting anti brute-force pada RPC
--      join_family_by_code() dan preview_family_by_invite_code().
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. [A09] Tabel Security Audit Logs (Read-only untuk keluarga sendiri)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  severity text NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARN', 'CRITICAL')),
  actor_user_id uuid NULL,
  family_id uuid NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created_at
  ON public.security_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_family_id
  ON public.security_audit_logs (family_id, created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "security_audit_logs_read_own" ON public.security_audit_logs;
CREATE POLICY "security_audit_logs_read_own"
  ON public.security_audit_logs
  FOR SELECT
  TO authenticated
  USING (
    actor_user_id = auth.uid()
    OR (family_id IS NOT NULL AND family_id = public.sakuruma_current_family_id())
  );

-- Tidak ada policy INSERT/UPDATE/DELETE untuk client -> hanya bisa ditulis via SECURITY DEFINER / service_role
REVOKE INSERT, UPDATE, DELETE ON public.security_audit_logs FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_security_event(
  p_event_type text,
  p_severity text DEFAULT 'INFO',
  p_actor_user_id uuid DEFAULT auth.uid(),
  p_family_id uuid DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.security_audit_logs (
    event_type,
    severity,
    actor_user_id,
    family_id,
    details
  )
  VALUES (
    left(coalesce(p_event_type, 'UNKNOWN'), 64),
    CASE WHEN upper(coalesce(p_severity, 'INFO')) IN ('INFO', 'WARN', 'CRITICAL')
      THEN upper(p_severity) ELSE 'INFO' END,
    p_actor_user_id,
    p_family_id,
    coalesce(p_details, '{}'::jsonb)
  );
EXCEPTION WHEN OTHERS THEN
  -- Jangan gagalkan transaksi utama hanya karena gagal tulis audit log
  NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.log_security_event(text, text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. [A01] Kunci Kolom Sensitif public.profiles dari Mass-Assignment Client
--    Client PostgREST (current_user = 'authenticated'/'anon') hanya boleh
--    mengubah nama/avatar, BUKAN family_id, role, atau family_role.
--    RPC SECURITY DEFINER (create_family, join_family_by_code) & service_role
--    tetap berjalan normal tanpa regresi.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
  v_allow_internal text := coalesce(current_setting('sakuruma.allow_profile_escalation', true), '');
  v_changed_family boolean := (NEW.family_id IS DISTINCT FROM OLD.family_id);
  v_changed_role boolean := (NEW.role IS DISTINCT FROM OLD.role);
  v_changed_family_role boolean := (NEW.family_role IS DISTINCT FROM OLD.family_role);
BEGIN
  -- Izinkan bila dipanggil dari service_role atau RPC internal terpercaya
  IF v_jwt_role = 'service_role' OR v_allow_internal = '1' THEN
    RETURN NEW;
  END IF;

  -- Jika dijalankan langsung sebagai authenticated/anon (PostgREST PATCH langsung)
  IF session_user IN ('authenticator', 'anon', 'authenticated')
     AND current_user IN ('anon', 'authenticated')
     AND (v_changed_family OR v_changed_role OR v_changed_family_role) THEN
    PERFORM public.log_security_event(
      'PROFILE_PRIVILEGE_ESCALATION_BLOCKED',
      'CRITICAL',
      auth.uid(),
      OLD.family_id,
      jsonb_build_object(
        'changed_family_id', v_changed_family,
        'changed_role', v_changed_role,
        'changed_family_role', v_changed_family_role
      )
    );
    RAISE EXCEPTION 'Akses ditolak: kolom family_id, role, dan family_role hanya dapat diubah melalui alur resmi Sakuruma.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
    CREATE TRIGGER trg_protect_profile_sensitive_columns
      BEFORE UPDATE ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.protect_profile_sensitive_columns();
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. [A04] Tabel Rate-Limiting Anti Brute-Force Kode Undangan
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invite_rate_limits (
  bucket_key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0,
  blocked_until timestamptz NULL
);

ALTER TABLE public.invite_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invite_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_invite_rate_limit(
  p_bucket_key text,
  p_max_attempts integer DEFAULT 10,
  p_window_minutes integer DEFAULT 15
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.invite_rate_limits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_row
  FROM public.invite_rate_limits
  WHERE bucket_key = p_bucket_key
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.invite_rate_limits (bucket_key, window_start, attempt_count, blocked_until)
    VALUES (p_bucket_key, v_now, 1, NULL);
    RETURN true;
  END IF;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    RETURN false;
  END IF;

  IF v_row.window_start + make_interval(mins => p_window_minutes) < v_now THEN
    UPDATE public.invite_rate_limits
    SET window_start = v_now, attempt_count = 1, blocked_until = NULL
    WHERE bucket_key = p_bucket_key;
    RETURN true;
  END IF;

  IF v_row.attempt_count >= p_max_attempts THEN
    UPDATE public.invite_rate_limits
    SET attempt_count = v_row.attempt_count + 1,
        blocked_until = v_now + make_interval(mins => p_window_minutes)
    WHERE bucket_key = p_bucket_key;
    RETURN false;
  END IF;

  UPDATE public.invite_rate_limits
  SET attempt_count = v_row.attempt_count + 1
  WHERE bucket_key = p_bucket_key;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.check_invite_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Perkuat join_family_by_code() dengan Rate-Limit + Audit Log + GUC Guard
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_family_by_code(
  p_invite_code text,
  p_family_role text DEFAULT 'ISTRI'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_code text;
  v_alnum_code text;
  v_role_clean text;
  v_app_role text;
  v_family_id uuid;
  v_family_name text;
  v_has_family_code_col boolean;
  v_has_role_col boolean;
  v_has_family_role_col boolean;
  v_email text;
  v_full_name text;
  v_allowed boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak ditemukan. Silakan masuk terlebih dahulu.';
  END IF;

  v_allowed := public.check_invite_rate_limit('join:' || v_uid::text, 10, 15);
  IF NOT v_allowed THEN
    PERFORM public.log_security_event(
      'INVITE_JOIN_RATE_LIMITED',
      'WARN',
      v_uid,
      NULL,
      jsonb_build_object('reason', 'exceeded_10_attempts_15m')
    );
    RAISE EXCEPTION 'Terlalu banyak percobaan kode undangan. Tunggu 15 menit lalu coba lagi.';
  END IF;

  v_clean_code := upper(trim(coalesce(p_invite_code, '')));
  v_alnum_code := regexp_replace(v_clean_code, '[^A-Z0-9]', '', 'g');

  IF length(v_alnum_code) < 4 THEN
    RAISE EXCEPTION 'Kode undangan tidak valid. Periksa kembali kode dari Kepala Keluarga.';
  END IF;

  v_role_clean := upper(trim(coalesce(p_family_role, 'ISTRI')));
  IF v_role_clean NOT IN ('SUAMI', 'ISTRI', 'ANAK', 'ORANG_TUA', 'MEMBER', 'PASANGAN') THEN
    v_role_clean := 'ISTRI';
  END IF;
  IF v_role_clean = 'PASANGAN' THEN
    v_role_clean := 'ISTRI';
  END IF;
  v_app_role := CASE WHEN v_role_clean = 'ANAK' THEN 'ANAK' ELSE 'MEMBER' END;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'families' AND column_name = 'family_code'
  ) INTO v_has_family_code_col;

  IF v_has_family_code_col THEN
    EXECUTE $sql$
      SELECT id, name
      FROM public.families
      WHERE upper(trim(coalesce(invite_code, ''))) = $1
         OR regexp_replace(upper(coalesce(invite_code, '')), '[^A-Z0-9]', '', 'g') = $2
         OR upper(trim(coalesce(family_code, ''))) = $1
         OR regexp_replace(upper(coalesce(family_code, '')), '[^A-Z0-9]', '', 'g') = $2
      LIMIT 1
    $sql$
    INTO v_family_id, v_family_name
    USING v_clean_code, v_alnum_code;
  ELSE
    SELECT id, name
    INTO v_family_id, v_family_name
    FROM public.families
    WHERE upper(trim(coalesce(invite_code, ''))) = v_clean_code
       OR regexp_replace(upper(coalesce(invite_code, '')), '[^A-Z0-9]', '', 'g') = v_alnum_code
    LIMIT 1;
  END IF;

  IF v_family_id IS NULL THEN
    PERFORM public.log_security_event(
      'INVITE_JOIN_FAILED',
      'INFO',
      v_uid,
      NULL,
      jsonb_build_object('code_length', length(v_alnum_code))
    );
    RAISE EXCEPTION 'Kode undangan "%" tidak ditemukan. Pastikan kode benar dan tidak ada huruf yang tertukar.', v_clean_code;
  END IF;

  SELECT email,
         coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(coalesce(email, ''), '@', 1), 'Anggota Keluarga')
  INTO v_email, v_full_name
  FROM auth.users
  WHERE id = v_uid;

  INSERT INTO public.profiles (id, email, full_name)
  VALUES (v_uid, v_email, v_full_name)
  ON CONFLICT (id) DO NOTHING;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
  ) INTO v_has_role_col;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'family_role'
  ) INTO v_has_family_role_col;

  -- Tandai konteks transaksi terpercaya agar trigger A01 mengizinkan update
  PERFORM set_config('sakuruma.allow_profile_escalation', '1', true);

  IF v_has_role_col AND v_has_family_role_col THEN
    UPDATE public.profiles
    SET family_id = v_family_id,
        family_role = v_role_clean,
        role = v_app_role
    WHERE id = v_uid;
  ELSIF v_has_family_role_col THEN
    UPDATE public.profiles
    SET family_id = v_family_id,
        family_role = v_role_clean
    WHERE id = v_uid;
  ELSIF v_has_role_col THEN
    UPDATE public.profiles
    SET family_id = v_family_id,
        role = v_app_role
    WHERE id = v_uid;
  ELSE
    UPDATE public.profiles
    SET family_id = v_family_id
    WHERE id = v_uid;
  END IF;

  -- Reset rate-limit bucket saat berhasil bergabung
  DELETE FROM public.invite_rate_limits WHERE bucket_key = 'join:' || v_uid::text;

  PERFORM public.log_security_event(
    'FAMILY_JOINED',
    'INFO',
    v_uid,
    v_family_id,
    jsonb_build_object('family_role', v_role_clean, 'app_role', v_app_role)
  );

  RETURN jsonb_build_object(
    'family_id', v_family_id,
    'family_name', coalesce(v_family_name, 'Rumah Sakuruma'),
    'family_role', v_role_clean
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.join_family_by_code(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Perkuat preview_family_by_invite_code() dengan Rate-Limit Anti-Enumerasi
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_family_by_invite_code(p_invite_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_code text := upper(trim(coalesce(p_invite_code, '')));
  v_alnum_code text := regexp_replace(v_clean_code, '[^A-Z0-9]', '', 'g');
  v_family_name text;
  v_bucket text;
  v_allowed boolean;
BEGIN
  IF length(v_alnum_code) < 6 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  v_bucket := 'preview:' || coalesce(auth.uid()::text, 'anon:' || left(v_alnum_code, 3));
  v_allowed := public.check_invite_rate_limit(v_bucket, 20, 10);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('found', false, 'rate_limited', true);
  END IF;

  SELECT name INTO v_family_name
  FROM public.families
  WHERE upper(trim(coalesce(invite_code, ''))) = v_clean_code
     OR regexp_replace(upper(coalesce(invite_code, '')), '[^A-Z0-9]', '', 'g') = v_alnum_code
  LIMIT 1;

  IF v_family_name IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object('found', true, 'family_name', v_family_name);
END;
$$;

GRANT EXECUTE ON FUNCTION public.preview_family_by_invite_code(text) TO anon, authenticated;
