-- ============================================================================
-- SAKURUMA v3.1.1 — HARDENING IZIN PROFILES/FAMILIES & PERBAIKAN PERMANEN
-- TRIGGER protect_profile_sensitive_columns()
-- Target: Supabase PostgreSQL (lanjutan dari v3_0_lifetime_referral_syiar.sql)
-- ============================================================================
-- Tujuan:
--   1. Membakukan aturan hak akses produksi secara idempoten:
--      - Cabut INSERT, UPDATE, DELETE langsung pada public.profiles dari
--        anon & authenticated, lalu izinkan UPDATE kolom aman saja
--        (display_name, quick_pin_hash, updated_at) untuk authenticated.
--      - Cabut INSERT, UPDATE, DELETE langsung pada public.families dari
--        anon & authenticated (mutasi hanya melalui RPC SECURITY DEFINER /
--        service_role).
--   2. Memperbaiki bug permanen pada public.protect_profile_sensitive_columns():
--      - Mengubah dari SECURITY DEFINER menjadi SECURITY INVOKER agar cek
--        current_user IN ('anon', 'authenticated') benar-benar mendeteksi
--        PostgREST PATCH langsung (sebelumnya selalu dievaluasi sebagai owner
--        fungsi sehingga tidak pernah memblokir).
--      - Menambahkan penjagaan kolom platform_role selain family_id, role,
--        dan family_role.
--      - Tetap mengizinkan RPC SECURITY DEFINER (seperti create_family_household
--        dan join_family_by_code) serta service_role tanpa regresi.
--
-- Catatan: 100% idempoten & tidak menghapus data lama.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Kunci Hak Akses Kolom pada public.profiles (Defense-in-Depth Layer 1)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

    REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
    GRANT UPDATE (display_name, quick_pin_hash, updated_at) ON public.profiles TO authenticated;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Kunci Hak Akses Tulis Langsung pada public.families
--    Pembacaan (SELECT) tetap mengikuti policy RLS yang berlaku.
--    Pembuatan/pembaruan keluarga wajib lewat RPC SECURITY DEFINER.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.families') IS NOT NULL THEN
    ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;

    REVOKE INSERT, UPDATE, DELETE ON public.families FROM anon, authenticated;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Perbaikan Permanen Trigger protect_profile_sensitive_columns()
--    (Defense-in-Depth Layer 2 — SECURITY INVOKER + jaga platform_role)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
  v_allow_internal text := coalesce(current_setting('sakuruma.allow_profile_escalation', true), '');
  v_changed_family boolean := (NEW.family_id IS DISTINCT FROM OLD.family_id);
  v_changed_role boolean := (NEW.role IS DISTINCT FROM OLD.role);
  v_changed_family_role boolean := (NEW.family_role IS DISTINCT FROM OLD.family_role);
  v_changed_platform_role boolean := (NEW.platform_role IS DISTINCT FROM OLD.platform_role);
BEGIN
  -- Izinkan bila dipanggil dari service_role atau RPC internal terpercaya
  IF v_jwt_role = 'service_role' OR v_allow_internal = '1' THEN
    RETURN NEW;
  END IF;

  -- Dengan SECURITY INVOKER, current_user mencerminkan peran pemanggil aktual:
  --   * Client PostgREST langsung -> current_user IN ('anon', 'authenticated') -> DIBLOKIR
  --   * RPC SECURITY DEFINER milik owner/postgres -> current_user bukan anon/authenticated -> DIIZINKAN
  IF current_user IN ('anon', 'authenticated')
     AND (
       v_changed_family
       OR v_changed_role
       OR v_changed_family_role
       OR v_changed_platform_role
     ) THEN
    -- RAISE WARNING tetap tercatat di log Postgres meskipun transaksi di-rollback oleh EXCEPTION
    RAISE WARNING 'PROFILE_PRIVILEGE_ESCALATION_BLOCKED uid=% family_id=% changed_family=% changed_role=% changed_family_role=% changed_platform_role=%',
      auth.uid(),
      OLD.family_id,
      v_changed_family,
      v_changed_role,
      v_changed_family_role,
      v_changed_platform_role;

    RAISE EXCEPTION 'Akses ditolak: kolom family_id, role, family_role, dan platform_role hanya dapat diubah melalui alur resmi Sakuruma.'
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

COMMIT;
