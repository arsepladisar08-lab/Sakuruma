-- ============================================================================
-- Sakuruma v2.8 — Perbaikan Daftar Email/Password, Gabung Kode Undangan,
-- Preview Link Undangan Keluarga, & Sinkronisasi Foto/Galeri Halaman Berdua
-- ============================================================================
-- Cara jalankan:
--   1. Buka Supabase Dashboard -> SQL Editor -> New Query.
--   2. Salin & tempel seluruh isi file ini lalu klik RUN.
--   3. 100% idempoten (aman dijalankan ulang tanpa menghapus data lama).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Pastikan fungsi helper non-rekursif tersedia (dari v2.7)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. Perkuat trigger handle_new_user() agar pendaftaran Email + Password
--    TIDAK PERNAH gagal dengan "Database error saving new user"
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display_name text;
BEGIN
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Anggota Sakuruma'
  );

  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    role,
    platform_role,
    family_role,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    v_display_name,
    'MEMBER',
    'USER',
    'PENDING',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    display_name = COALESCE(NULLIF(public.profiles.display_name, ''), EXCLUDED.display_name),
    updated_at = now();

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Jangan blokir proses signUp Supabase Auth bila ada kolom opsional berbeda
    RAISE WARNING 'handle_new_user warning for %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Pastikan policy profiles mengizinkan user membaca & memperbarui profilnya sendiri
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "profiles_self_select_v28" ON public.profiles;
    CREATE POLICY "profiles_self_select_v28"
      ON public.profiles
      FOR SELECT
      TO authenticated
      USING (
        id = auth.uid()
        OR (family_id IS NOT NULL AND family_id = public.sakuruma_current_family_id())
      );

    DROP POLICY IF EXISTS "profiles_self_update_v28" ON public.profiles;
    CREATE POLICY "profiles_self_update_v28"
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING (id = auth.uid())
      WITH CHECK (id = auth.uid());
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Perbaiki RPC join_family_by_code() (SECURITY DEFINER + Normalisasi Kode)
--    Menuntaskan bug user tidak bisa bergabung ke rumah via kode undangan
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
  v_role text;
  v_family record;
  v_auth_user record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak ditemukan. Silakan masuk terlebih dahulu.';
  END IF;

  v_clean_code := upper(regexp_replace(trim(COALESCE(p_invite_code, '')), '\s+', '', 'g'));
  v_alnum_code := regexp_replace(v_clean_code, '[^A-Z0-9]', '', 'g');

  IF length(v_alnum_code) < 4 THEN
    RAISE EXCEPTION 'Kode undangan tidak valid. Minta kode undangan dari Kepala Keluarga.';
  END IF;

  v_role := CASE
    WHEN upper(trim(COALESCE(p_family_role, ''))) = 'ANAK' THEN 'ANAK'
    ELSE 'ISTRI'
  END;

  -- Cari keluarga berdasarkan invite_code ATAU family_code (toleran spasi/tanda hubung/huruf kecil)
  SELECT id, name, invite_code, family_code
  INTO v_family
  FROM public.families
  WHERE
    upper(regexp_replace(trim(COALESCE(invite_code, '')), '\s+', '', 'g')) = v_clean_code
    OR upper(regexp_replace(trim(COALESCE(family_code, '')), '\s+', '', 'g')) = v_clean_code
    OR upper(regexp_replace(COALESCE(invite_code, ''), '[^A-Z0-9]', '', 'g')) = v_alnum_code
    OR upper(regexp_replace(COALESCE(family_code, ''), '[^A-Z0-9]', '', 'g')) = v_alnum_code
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kode undangan "%" tidak ditemukan. Periksa kembali kode atau link dari Kepala Keluarga.', v_clean_code;
  END IF;

  -- Pastikan baris profil user ada (fallback jika user mendaftar sebelum trigger aktif)
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    SELECT email, raw_user_meta_data INTO v_auth_user FROM auth.users WHERE id = v_uid;
    INSERT INTO public.profiles (
      id, email, display_name, role, platform_role, family_role, family_id, created_at, updated_at
    )
    VALUES (
      v_uid,
      v_auth_user.email,
      COALESCE(
        NULLIF(trim(v_auth_user.raw_user_meta_data ->> 'full_name'), ''),
        NULLIF(trim(v_auth_user.raw_user_meta_data ->> 'name'), ''),
        NULLIF(split_part(COALESCE(v_auth_user.email, ''), '@', 1), ''),
        'Anggota Keluarga'
      ),
      'MEMBER',
      'USER',
      v_role,
      v_family.id,
      now(),
      now()
    );
  ELSE
    UPDATE public.profiles
    SET
      family_id = v_family.id,
      family_role = v_role,
      role = CASE WHEN role = 'ADMIN' THEN 'ADMIN' ELSE 'MEMBER' END,
      updated_at = now()
    WHERE id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'family_id', v_family.id,
    'family_name', v_family.name,
    'family_role', v_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_family_by_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_family_by_code(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. RPC Publik Aman: Preview Nama Rumah dari Link Undangan (?invite=KODE)
--    Hanya mengembalikan status ditemukan + nama rumah (nol data sensitif)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_family_by_invite_code(p_invite_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_code text;
  v_alnum_code text;
  v_name text;
BEGIN
  v_clean_code := upper(regexp_replace(trim(COALESCE(p_invite_code, '')), '\s+', '', 'g'));
  v_alnum_code := regexp_replace(v_clean_code, '[^A-Z0-9]', '', 'g');

  IF length(v_alnum_code) < 4 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT name
  INTO v_name
  FROM public.families
  WHERE
    upper(regexp_replace(trim(COALESCE(invite_code, '')), '\s+', '', 'g')) = v_clean_code
    OR upper(regexp_replace(trim(COALESCE(family_code, '')), '\s+', '', 'g')) = v_clean_code
    OR upper(regexp_replace(COALESCE(invite_code, ''), '[^A-Z0-9]', '', 'g')) = v_alnum_code
    OR upper(regexp_replace(COALESCE(family_code, ''), '[^A-Z0-9]', '', 'g')) = v_alnum_code
  LIMIT 1;

  IF v_name IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object('found', true, 'family_name', v_name);
END;
$$;

REVOKE ALL ON FUNCTION public.preview_family_by_invite_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_family_by_invite_code(text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Tabel Sinkronisasi Foto, Galeri, & Scrapbook Halaman Berdua antar Pasangan
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.family_berdua_scrapbook (
  family_id uuid PRIMARY KEY REFERENCES public.families(id) ON DELETE CASCADE,
  scrapbook_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_berdua_scrapbook ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "berdua_scrapbook_family_rw" ON public.family_berdua_scrapbook;
CREATE POLICY "berdua_scrapbook_family_rw"
  ON public.family_berdua_scrapbook
  FOR ALL
  TO authenticated
  USING (family_id = public.sakuruma_current_family_id())
  WITH CHECK (family_id = public.sakuruma_current_family_id());

COMMIT;
