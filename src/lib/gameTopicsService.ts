import type { SnlCardCategory, SnlCardItem } from './snakesLadders';
import { getSessionToken } from './gasClient';
import { supabase } from './supabaseClient';

export type TopicAdminStatus = 'PENDING' | 'APPROVED' | 'ADOPTED' | 'REJECTED';

export interface FamilyGameTopicRecord {
  id: string;
  family_id: string | null;
  created_by: string | null;
  author_name: string;
  family_name: string;
  category: SnlCardCategory;
  tone: SnlCardItem['tone'];
  prompt: string;
  hint: string;
  admin_status: TopicAdminStatus;
  admin_notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  synced_to_admin?: boolean;
}

export const CATEGORY_DEFAULT_TONE: Record<SnlCardCategory, SnlCardItem['tone']> = {
  Kebenaran: 'peach',
  Tantangan: 'butter',
  Guyonan: 'sage',
  Pertanyaan: 'lavender',
  Pernyataan: 'sky',
};

const LOCAL_TOPICS_PREFIX = 'sakuruma_family_game_topics_v1_';

function isSandboxMode(): boolean {
  return (getSessionToken() || '').startsWith('sim_tok_');
}

function loadLocalTopics(familyKey: string): FamilyGameTopicRecord[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_TOPICS_PREFIX}${familyKey}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FamilyGameTopicRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalTopics(familyKey: string, items: FamilyGameTopicRecord[]): void {
  try {
    localStorage.setItem(`${LOCAL_TOPICS_PREFIX}${familyKey}`, JSON.stringify(items));
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

export function topicRecordToSnlCard(rec: FamilyGameTopicRecord): SnlCardItem {
  return {
    card_id: `custom_${rec.id}`,
    type: rec.category,
    tone: rec.tone || CATEGORY_DEFAULT_TONE[rec.category] || 'peach',
    prompt: rec.prompt,
    hint: rec.hint || `Topik dari ${rec.author_name}`,
  };
}

export async function fetchFamilyGameTopics(familyId: string): Promise<{
  topics: FamilyGameTopicRecord[];
  source: 'supabase' | 'local';
}> {
  const key = familyId || 'default';
  if (isSandboxMode() || !familyId) {
    return { topics: loadLocalTopics(key), source: 'local' };
  }
  try {
    const { data, error } = await supabase
      .from('game_topic_submissions')
      .select(
        'id, family_id, created_by, author_name, family_name, category, tone, prompt, hint, admin_status, admin_notes, is_active, created_at, updated_at'
      )
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) {
      return { topics: loadLocalTopics(key), source: 'local' };
    }
    const mapped = (data as FamilyGameTopicRecord[]).map((row) => ({
      ...row,
      synced_to_admin: true,
    }));
    saveLocalTopics(key, mapped);
    return { topics: mapped, source: 'supabase' };
  } catch {
    return { topics: loadLocalTopics(key), source: 'local' };
  }
}

export async function createFamilyGameTopic(input: {
  family_id: string;
  created_by: string;
  author_name: string;
  family_name: string;
  category: SnlCardCategory;
  prompt: string;
  hint: string;
}): Promise<{ ok: boolean; topic?: FamilyGameTopicRecord; syncedToAdmin: boolean; error?: string }> {
  const cleanPrompt = input.prompt.trim();
  const cleanHint = input.hint.trim();
  if (cleanPrompt.length < 5) {
    return { ok: false, syncedToAdmin: false, error: 'Pertanyaan/topik minimal 5 karakter.' };
  }

  const tone = CATEGORY_DEFAULT_TONE[input.category] || 'peach';
  const nowIso = new Date().toISOString();
  const key = input.family_id || 'default';

  if (!isSandboxMode() && input.family_id) {
    try {
      const { data, error } = await supabase
        .from('game_topic_submissions')
        .insert({
          family_id: input.family_id,
          created_by: input.created_by,
          author_name: input.author_name || 'Anggota Keluarga',
          family_name: input.family_name || '',
          category: input.category,
          tone,
          prompt: cleanPrompt,
          hint: cleanHint,
          admin_status: 'PENDING',
          is_active: true,
        })
        .select(
          'id, family_id, created_by, author_name, family_name, category, tone, prompt, hint, admin_status, admin_notes, is_active, created_at, updated_at'
        )
        .single();

      if (!error && data) {
        const rec: FamilyGameTopicRecord = {
          ...(data as FamilyGameTopicRecord),
          synced_to_admin: true,
        };
        const prev = loadLocalTopics(key).filter((t) => t.id !== rec.id);
        saveLocalTopics(key, [rec, ...prev]);
        return { ok: true, topic: rec, syncedToAdmin: true };
      }
    } catch {
      // Fallback ke penyimpanan lokal bila migrasi SQL belum dijalankan
    }
  }

  const localId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `loc_${Date.now()}`;
  const fallbackRec: FamilyGameTopicRecord = {
    id: localId,
    family_id: input.family_id || null,
    created_by: input.created_by || null,
    author_name: input.author_name || 'Anggota Keluarga',
    family_name: input.family_name || '',
    category: input.category,
    tone,
    prompt: cleanPrompt,
    hint: cleanHint,
    admin_status: 'PENDING',
    admin_notes: '',
    is_active: true,
    created_at: nowIso,
    updated_at: nowIso,
    synced_to_admin: false,
  };
  const prev = loadLocalTopics(key);
  saveLocalTopics(key, [fallbackRec, ...prev]);
  return { ok: true, topic: fallbackRec, syncedToAdmin: false };
}

export async function updateFamilyGameTopic(
  familyId: string,
  topicId: string,
  patch: { category: SnlCardCategory; prompt: string; hint: string }
): Promise<{ ok: boolean; error?: string }> {
  const cleanPrompt = patch.prompt.trim();
  const cleanHint = patch.hint.trim();
  if (cleanPrompt.length < 5) {
    return { ok: false, error: 'Pertanyaan/topik minimal 5 karakter.' };
  }
  const tone = CATEGORY_DEFAULT_TONE[patch.category] || 'peach';
  const nowIso = new Date().toISOString();
  const key = familyId || 'default';

  if (!isSandboxMode() && !topicId.startsWith('loc_')) {
    try {
      await supabase
        .from('game_topic_submissions')
        .update({
          category: patch.category,
          tone,
          prompt: cleanPrompt,
          hint: cleanHint,
          updated_at: nowIso,
        })
        .eq('id', topicId);
    } catch {
      // tetap perbarui cache lokal
    }
  }

  const next = loadLocalTopics(key).map((t) =>
    t.id === topicId
      ? { ...t, category: patch.category, tone, prompt: cleanPrompt, hint: cleanHint, updated_at: nowIso }
      : t
  );
  saveLocalTopics(key, next);
  return { ok: true };
}

export async function deleteFamilyGameTopic(
  familyId: string,
  topicId: string
): Promise<{ ok: boolean }> {
  const key = familyId || 'default';
  if (!isSandboxMode() && !topicId.startsWith('loc_')) {
    try {
      await supabase.from('game_topic_submissions').delete().eq('id', topicId);
    } catch {
      // tetap hapus dari lokal
    }
  }
  const next = loadLocalTopics(key).filter((t) => t.id !== topicId);
  saveLocalTopics(key, next);
  return { ok: true };
}

// --- Super Admin Curation APIs ---
export async function fetchAllAdminTopicSubmissions(): Promise<{
  ok: boolean;
  items: FamilyGameTopicRecord[];
  error?: string;
}> {
  if (isSandboxMode()) {
    return { ok: true, items: [] };
  }
  try {
    const { data, error } = await supabase
      .from('game_topic_submissions')
      .select(
        'id, family_id, created_by, author_name, family_name, category, tone, prompt, hint, admin_status, admin_notes, is_active, created_at, updated_at'
      )
      .order('created_at', { ascending: false })
      .limit(250);
    if (error) {
      return { ok: false, items: [], error: error.message };
    }
    return { ok: true, items: (data || []) as FamilyGameTopicRecord[] };
  } catch {
    return { ok: false, items: [], error: 'Gagal memuat data topik dari database Admin.' };
  }
}

export async function reviewAdminTopicSubmission(
  topicId: string,
  status: TopicAdminStatus,
  adminNotes = ''
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('game_topic_submissions')
      .update({
        admin_status: status,
        admin_notes: adminNotes.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', topicId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal memperbarui status kurasi.' };
  }
}
