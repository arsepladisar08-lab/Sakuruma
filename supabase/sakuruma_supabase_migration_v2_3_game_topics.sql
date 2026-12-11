-- =============================================================================
-- Sakuruma Migration v2.3 — Family Custom Game Topics & Admin Curation Database
-- =============================================================================
-- Mengizinkan anggota akun keluarga menambah, mengedit, dan mengelola topik
-- permainan (Kartu Obrolan & Ular Tangga Keluarga), sekaligus mengirimkannya
-- secara otomatis ke database Admin Sakuruma untuk kurasi & pengembangan produk.
--
-- Mandiri (tidak bergantung fungsi helper eksternal) & aman dijalankan berulang.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.game_topic_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES public.families(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT 'Anggota Keluarga',
  family_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (
    category IN ('Kebenaran', 'Tantangan', 'Guyonan', 'Pertanyaan', 'Pernyataan')
  ),
  tone TEXT NOT NULL DEFAULT 'peach' CHECK (
    tone IN ('peach', 'butter', 'sage', 'lavender', 'sky')
  ),
  prompt TEXT NOT NULL CHECK (char_length(trim(prompt)) >= 5),
  hint TEXT NOT NULL DEFAULT '',
  admin_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    admin_status IN ('PENDING', 'APPROVED', 'ADOPTED', 'REJECTED')
  ),
  admin_notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_topic_submissions_family
  ON public.game_topic_submissions (family_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_topic_submissions_admin_status
  ON public.game_topic_submissions (admin_status, created_at DESC);

ALTER TABLE public.game_topic_submissions ENABLE ROW LEVEL SECURITY;

-- 1. Anggota keluarga dapat membaca topik milik keluarganya sendiri + topik resmi yang diadopsi Admin
DROP POLICY IF EXISTS "family_read_own_and_adopted_topics" ON public.game_topic_submissions;
CREATE POLICY "family_read_own_and_adopted_topics"
  ON public.game_topic_submissions
  FOR SELECT
  TO authenticated
  USING (
    (admin_status = 'ADOPTED' AND is_active = TRUE)
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.family_id = game_topic_submissions.family_id
          OR p.platform_role = 'SUPER_ADMIN'
        )
    )
  );

-- 2. Anggota keluarga mana pun dapat menambahkan topik baru (otomatis masuk ke database Admin sebagai PENDING)
DROP POLICY IF EXISTS "family_insert_own_topics" ON public.game_topic_submissions;
CREATE POLICY "family_insert_own_topics"
  ON public.game_topic_submissions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.family_id = game_topic_submissions.family_id
    )
  );

-- 3. Anggota keluarga dapat mengubah topik milik keluarganya sendiri; Super Admin dapat mengkurasi semua topik
DROP POLICY IF EXISTS "family_or_admin_update_topics" ON public.game_topic_submissions;
CREATE POLICY "family_or_admin_update_topics"
  ON public.game_topic_submissions
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.family_id = game_topic_submissions.family_id
          OR p.platform_role = 'SUPER_ADMIN'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.family_id = game_topic_submissions.family_id
          OR p.platform_role = 'SUPER_ADMIN'
        )
    )
  );

-- 4. Anggota keluarga dapat menghapus topik milik keluarganya sendiri; Super Admin juga dapat menghapus jika perlu
DROP POLICY IF EXISTS "family_or_admin_delete_topics" ON public.game_topic_submissions;
CREATE POLICY "family_or_admin_delete_topics"
  ON public.game_topic_submissions
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.family_id = game_topic_submissions.family_id
          OR p.platform_role = 'SUPER_ADMIN'
        )
    )
  );