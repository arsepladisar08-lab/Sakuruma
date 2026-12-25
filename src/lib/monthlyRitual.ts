import { supabase } from './supabaseClient.ts';
import { callGas, getActiveStorageMode, isGasSuccess } from './gasClient.ts';
import type { StorageMode } from '../types/contract';
import type { LifePhase } from './journeyStore';

export interface MonthlyRitualNote {
  month_key: string;
  gratitude_note: string;
  adjustment_note: string;
  next_focus_note: string;
  updated_at: string;
}

export interface RitualPrompts {
  title: string;
  subtitle: string;
  gratitudeLabel: string;
  gratitudePlaceholder: string;
  adjustmentLabel: string;
  adjustmentPlaceholder: string;
  focusLabel: string;
  focusPlaceholder: string;
}

const RITUAL_LOCAL_PREFIX = 'sakuruma_ritual_v3:';

export function getRitualPromptsForPhase(phase: LifePhase): RitualPrompts {
  switch (phase) {
    case 'SINGLE':
      return {
        title: 'Ritual 10 Menit Mandiri',
        subtitle: 'Jeda sejenak untuk mensyukuri rezeki bulan ini dan menyiapkan langkah berikutnya.',
        gratitudeLabel: '1. Hal yang paling disyukuri bulan ini',
        gratitudePlaceholder: 'Misal: Gaji cukup, bisa traktir orang tua, dan dana darurat bertambah.',
        adjustmentLabel: '2. Pos kecil yang bisa lebih lega bulan depan',
        adjustmentPlaceholder: 'Misal: Kurangi jajan kopi impulsif di hari kerja.',
        focusLabel: '3. Satu fokus finansial bulan depan',
        focusPlaceholder: 'Misal: Sisihkan Rp 500rb di awal gajian ke pos Dana Darurat.',
      };
    case 'NEWLYWED':
      return {
        title: 'Ritual 10 Menit Berdua',
        subtitle: 'Obrolan hangat tanpa saling menyalahkan—melihat ke belakang dengan syukur, melangkah ke depan bersama.',
        gratitudeLabel: '1. Momen & rezeki yang paling kita syukuri bulan ini',
        gratitudePlaceholder: 'Misal: Masak bareng lebih sering dan tagihan rumah lunas tepat waktu.',
        adjustmentLabel: '2. Satu hal yang ingin kita rapikan bersama',
        adjustmentPlaceholder: 'Misal: Pisahkan pos jajan pribadi agar sama-sama nyaman.',
        focusLabel: '3. Niat & target kecil berdua bulan depan',
        focusPlaceholder: 'Misal: Mulai menabung rutin untuk dana darurat & qurban.',
      };
    case 'YOUNG_FAMILY':
      return {
        title: 'Ritual 10 Menit Serumah',
        subtitle: 'Menjaga ritme pos harian, kebutuhan anak, dan ketenangan rumah tangga setiap akhir bulan.',
        gratitudeLabel: '1. Nikmat keluarga yang paling disyukuri bulan ini',
        gratitudePlaceholder: 'Misal: Anak sehat, kebutuhan rumah tercukupi, dan sempat jalan santai.',
        adjustmentLabel: '2. Pos rutin yang perlu disesuaikan',
        adjustmentPlaceholder: 'Misal: Siapkan dana perawatan motor & pos sekolah lebih awal.',
        focusLabel: '3. Prioritas utama keluarga bulan depan',
        focusPlaceholder: 'Misal: Tambah tabungan pendidikan anak & sisihkan sedekah rutin.',
      };
    case 'PRIVACY_FIRST':
    default:
      return {
        title: 'Ritual 10 Menit Evaluasi Tenang',
        subtitle: 'Refleksi ringkas untuk menjaga kedaulatan data dan ketertiban arus kas keluarga.',
        gratitudeLabel: '1. Pencapaian keuangan yang paling disyukuri bulan ini',
        gratitudePlaceholder: 'Misal: Arus kas tercatat rapi di Google Drive sendiri.',
        adjustmentLabel: '2. Kebiasaan yang ingin disempurnakan',
        adjustmentPlaceholder: 'Misal: Evaluasi langganan rutin yang jarang dipakai.',
        focusLabel: '3. Target ketenangan bulan depan',
        focusPlaceholder: 'Misal: Jaga rasio tabungan minimal 20% dari pemasukan.',
      };
  }
}

function ritualKey(familyId: string, monthKey: string): string {
  return `${RITUAL_LOCAL_PREFIX}${familyId}:${monthKey}`;
}

export function readLocalRitualNote(familyId: string, monthKey: string): MonthlyRitualNote | null {
  if (typeof window === 'undefined' || !familyId) return null;
  try {
    const raw = localStorage.getItem(ritualKey(familyId, monthKey));
    if (!raw) return null;
    return JSON.parse(raw) as MonthlyRitualNote;
  } catch {
    return null;
  }
}

export async function loadMonthlyRitualNote(
  familyId: string,
  monthKey: string,
  storageMode?: StorageMode
): Promise<MonthlyRitualNote | null> {
  const local = readLocalRitualNote(familyId, monthKey);
  if (!familyId) return local;
  const effectiveMode = storageMode || getActiveStorageMode();

  if (effectiveMode === 'BYO_OAUTH_DRIVE' && !familyId.startsWith('fam_harmoni')) {
    try {
      const res = await callGas<{
        record?: { payload?: Partial<MonthlyRitualNote> | null; updated_at?: string } | null;
      }>('couple.memory_read', {
        record_type: 'MONTHLY_RITUAL',
        record_key: monthKey,
      });
      if (isGasSuccess(res) && res.data?.record?.payload) {
        const p = res.data.record.payload;
        const note: MonthlyRitualNote = {
          month_key: p.month_key || monthKey,
          gratitude_note: p.gratitude_note || '',
          adjustment_note: p.adjustment_note || '',
          next_focus_note: p.next_focus_note || '',
          updated_at: res.data.record.updated_at || p.updated_at || new Date().toISOString(),
        };
        try {
          localStorage.setItem(ritualKey(familyId, monthKey), JSON.stringify(note));
        } catch {
          // ignore
        }
        return note;
      }
    } catch {
      // Lanjut fallback baca salinan lama Supabase bila belum dimigrasi
    }
  }

  if (!supabase) return local;

  try {
    const { data, error } = await supabase
      .from('monthly_ritual_notes')
      .select('month_key, gratitude_note, adjustment_note, next_focus_note, updated_at')
      .eq('family_id', familyId)
      .eq('month_key', monthKey)
      .maybeSingle();

    if (!error && data) {
      const note: MonthlyRitualNote = {
        month_key: data.month_key,
        gratitude_note: data.gratitude_note || '',
        adjustment_note: data.adjustment_note || '',
        next_focus_note: data.next_focus_note || '',
        updated_at: data.updated_at || new Date().toISOString(),
      };
      try {
        localStorage.setItem(ritualKey(familyId, monthKey), JSON.stringify(note));
      } catch {
        // ignore
      }
      return note;
    }
  } catch {
    // fallback to local
  }
  return local;
}

export async function saveMonthlyRitualNote(
  familyId: string,
  userId: string,
  note: Omit<MonthlyRitualNote, 'updated_at'>,
  storageMode?: StorageMode
): Promise<MonthlyRitualNote> {
  const full: MonthlyRitualNote = {
    ...note,
    updated_at: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && familyId) {
    try {
      localStorage.setItem(ritualKey(familyId, note.month_key), JSON.stringify(full));
    } catch {
      // ignore
    }
  }

  const effectiveMode = storageMode || getActiveStorageMode();
  if (effectiveMode === 'BYO_OAUTH_DRIVE' && familyId && !familyId.startsWith('fam_harmoni')) {
    try {
      await callGas('couple.memory_write', {
        record_type: 'MONTHLY_RITUAL',
        record_key: note.month_key,
        data: full,
      });
      return full;
    } catch {
      // non-fatal, sudah tersimpan lokal
      return full;
    }
  }

  if (supabase && familyId && userId) {
    try {
      await supabase.from('monthly_ritual_notes').upsert(
        {
          family_id: familyId,
          user_id: userId,
          month_key: note.month_key,
          gratitude_note: note.gratitude_note,
          adjustment_note: note.adjustment_note,
          next_focus_note: note.next_focus_note,
          updated_at: full.updated_at,
        },
        { onConflict: 'family_id,month_key' }
      );
    } catch {
      // non-fatal, already cached locally
    }
  }

  return full;
}
