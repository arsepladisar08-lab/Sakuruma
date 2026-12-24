-- ============================================================================
-- SAKURUMA v3.0.0 — FASE 2: LIFETIME ACCESS, SYIAR REFERRAL APPRECIATION
-- & RITUAL KEUANGAN BULANAN
-- Target: Supabase PostgreSQL (Project ref: dvapvoyxlloxottpuyya)
-- ============================================================================
-- Catatan: 100% idempoten & non-breaking. Pengguna Sakuruma Dasar (FREE)
-- tetap dapat menggunakan seluruh fitur inti selamanya tanpa gangguan.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabel public.lifetime_license_codes
--    Kode aktivasi sekali pakai untuk akses Sakuruma Serumah Lifetime (1x bayar,
--    mencakup hingga 5 anggota serumah). Dikelola Super Admin (misal dari Lynk.id).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lifetime_license_codes (
  code text PRIMARY KEY,
  tier text NOT NULL DEFAULT 'LIFETIME_SERUMAH'
    CHECK (tier IN ('LIFETIME_SERUMAH', 'LIFETIME_FOUNDER')),
  max_members integer NOT NULL DEFAULT 5 CHECK (max_members BETWEEN 1 AND 20),
  status text NOT NULL DEFAULT 'AVAILABLE'
    CHECK (status IN ('AVAILABLE', 'REDEEMED', 'REVOKED')),
  redeemed_by_family_id uuid NULL,
  redeemed_by_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at timestamptz NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lifetime_license_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lifetime_codes_super_admin_only" ON public.lifetime_license_codes;
CREATE POLICY "lifetime_codes_super_admin_only"
  ON public.lifetime_license_codes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.platform_role = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.platform_role = 'SUPER_ADMIN'
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Tabel public.referral_syiar_events
--    Apresiasi single-tier (1 tingkat, anti-MLM, transparan) saat keluarga lain
--    bergabung atau mengaktifkan akses Lifetime lewat tautan Syiar (?ref=KODE).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_syiar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_family_id uuid NOT NULL,
  referred_family_id uuid NOT NULL,
  referral_code text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('SIGNUP', 'LIFETIME_UPGRADE')),
  reward_status text NOT NULL DEFAULT 'RECORDED'
    CHECK (reward_status IN ('RECORDED', 'PENDING', 'APPROVED', 'PAID')),
  reward_amount_idr integer NOT NULL DEFAULT 0 CHECK (reward_amount_idr >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referrer_family_id, referred_family_id, event_type)
);

ALTER TABLE public.referral_syiar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_syiar_read_own_family" ON public.referral_syiar_events;
CREATE POLICY "referral_syiar_read_own_family"
  ON public.referral_syiar_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.family_id = referrer_family_id OR p.platform_role = 'SUPER_ADMIN')
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Tabel public.monthly_ritual_notes
--    Catatan refleksi Ritual 10 Menit Bulanan (Syukur, Evaluasi Ringan, Fokus)
--    tersinkronisasi per keluarga & bulan.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monthly_ritual_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key text NOT NULL,
  gratitude_note text NOT NULL DEFAULT '',
  adjustment_note text NOT NULL DEFAULT '',
  next_focus_note text NOT NULL DEFAULT '',
  completed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, month_key)
);

ALTER TABLE public.monthly_ritual_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "monthly_ritual_family_rw" ON public.monthly_ritual_notes;
CREATE POLICY "monthly_ritual_family_rw"
  ON public.monthly_ritual_notes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.family_id = monthly_ritual_notes.family_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.family_id = monthly_ritual_notes.family_id
    )
  );

-- ----------------------------------------------------------------------------
-- 4. RPC: ensure_family_referral_code()
--    Memastikan setiap keluarga memiliki kode Syiar unik (format SYIAR-XXXXXX).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_family_referral_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_family_id uuid;
  v_existing text;
  v_candidate text;
  v_try int := 0;
BEGIN
  SELECT family_id INTO v_family_id
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_family_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT referral_code INTO v_existing
  FROM public.families
  WHERE id = v_family_id;

  IF v_existing IS NOT NULL AND length(trim(v_existing)) >= 6 THEN
    RETURN v_existing;
  END IF;

  LOOP
    v_try := v_try + 1;
    v_candidate := 'SYIAR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    BEGIN
      UPDATE public.families
      SET referral_code = v_candidate
      WHERE id = v_family_id
        AND (referral_code IS NULL OR length(trim(referral_code)) < 6);
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Gagal membuat kode syiar unik';
      END IF;
    END;
  END LOOP;

  RETURN v_candidate;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC: record_referral_attribution(p_ref_code text)
--    Mencatat atribusi Syiar secara idempoten saat keluarga baru bergabung
--    melalui ?ref=SYIAR-XXXXXX (menolak self-referral).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_referral_attribution(p_ref_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(trim(coalesce(p_ref_code, '')));
  v_my_family_id uuid;
  v_referrer_family_id uuid;
  v_already_ref text;
BEGIN
  IF length(v_clean) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVALID_CODE');
  END IF;

  SELECT family_id INTO v_my_family_id
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_my_family_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_FAMILY');
  END IF;

  SELECT referred_by_code INTO v_already_ref
  FROM public.families
  WHERE id = v_my_family_id;

  IF v_already_ref IS NOT NULL AND length(trim(v_already_ref)) > 0 THEN
    RETURN jsonb_build_object('ok', true, 'already_attributed', true, 'code', v_already_ref);
  END IF;

  SELECT id INTO v_referrer_family_id
  FROM public.families
  WHERE upper(referral_code) = v_clean
  LIMIT 1;

  IF v_referrer_family_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'CODE_NOT_FOUND');
  END IF;

  IF v_referrer_family_id = v_my_family_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'SELF_REFERRAL_BLOCKED');
  END IF;

  UPDATE public.families
  SET referred_by_code = v_clean
  WHERE id = v_my_family_id;

  INSERT INTO public.referral_syiar_events (
    referrer_family_id, referred_family_id, referral_code, event_type, reward_status, reward_amount_idr
  ) VALUES (
    v_referrer_family_id, v_my_family_id, v_clean, 'SIGNUP', 'RECORDED', 0
  )
  ON CONFLICT (referrer_family_id, referred_family_id, event_type) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'attributed', true, 'code', v_clean);
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: redeem_lifetime_license(p_code text)
--    Mengaktifkan akses Sakuruma Serumah Lifetime (1x bayar, berlaku untuk seluruh
--    anggota keluarga) dan otomatis mencatat apresiasi Syiar jika keluarga ini
--    sebelumnya bergabung via kode referral.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_lifetime_license(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_family_id uuid;
  v_tier text;
  v_ref_code text;
  v_referrer_family_id uuid;
  v_row public.lifetime_license_codes%ROWTYPE;
BEGIN
  IF length(v_clean) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Format kode lisensi tidak valid.');
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_family_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Akun belum terhubung ke ruang keluarga.');
  END IF;

  SELECT * INTO v_row
  FROM public.lifetime_license_codes
  WHERE upper(code) = v_clean
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Kode lisensi tidak ditemukan. Periksa kembali pengetikan Anda.');
  END IF;

  IF v_row.status <> 'AVAILABLE' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Kode lisensi ini sudah pernah digunakan atau tidak aktif.');
  END IF;

  v_tier := coalesce(v_row.tier, 'LIFETIME_SERUMAH');

  UPDATE public.lifetime_license_codes
  SET status = 'REDEEMED',
      redeemed_by_family_id = v_family_id,
      redeemed_by_user_id = auth.uid(),
      redeemed_at = now()
  WHERE code = v_row.code;

  UPDATE public.families
  SET license_tier = v_tier,
      license_activated_at = now()
  WHERE id = v_family_id
  RETURNING referred_by_code INTO v_ref_code;

  -- Jika keluarga ini diajak lewat tautan Syiar, catat apresiasi single-tier
  IF v_ref_code IS NOT NULL AND length(trim(v_ref_code)) > 0 THEN
    SELECT id INTO v_referrer_family_id
    FROM public.families
    WHERE upper(referral_code) = upper(v_ref_code)
      AND id <> v_family_id
    LIMIT 1;

    IF v_referrer_family_id IS NOT NULL THEN
      INSERT INTO public.referral_syiar_events (
        referrer_family_id, referred_family_id, referral_code, event_type, reward_status, reward_amount_idr
      ) VALUES (
        v_referrer_family_id, v_family_id, upper(v_ref_code), 'LIFETIME_UPGRADE', 'PENDING', 35000
      )
      ON CONFLICT (referrer_family_id, referred_family_id, event_type) DO NOTHING;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'license_tier', v_tier,
    'message', 'Alhamdulillah! Akses Sakuruma Serumah Lifetime telah aktif selamanya untuk keluarga Anda.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_family_referral_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_attribution(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_lifetime_license(text) TO authenticated;