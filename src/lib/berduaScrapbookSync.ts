import { supabase } from './supabaseClient.ts';
import { callGas, getActiveStorageMode, isGasSuccess } from './gasClient.ts';
import { prepareScrapbookPayloadForDrive, pickNewerScrapbookState } from './driveMemoryPayload.ts';
import type { StorageMode } from '../types/contract';

export interface LoveMilestone {
  id: string;
  title: string;
  dateLabel: string;
  photoDataUrl?: string | null;
  driveUrl?: string | null;
}

export interface ScheduledDateNight {
  title: string;
  dateIso: string; // YYYY-MM-DD
  timeWib: string; // HH:MM
}

export interface GratitudeNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface BerduaGalleryPhoto {
  id: string;
  caption: string;
  dateLabel: string;
  photoDataUrl: string;
  driveUrl?: string | null;
  createdAt: string;
}

export interface BerduaScrapbookState {
  coupleNames: string;
  polaroidCaption: string;
  polaroidPhoto: string | null;
  polaroidDriveUrl?: string | null;
  dateNight: ScheduledDateNight | null;
  milestones: LoveMilestone[];
  gratitudeNotes: GratitudeNote[];
  gallery: BerduaGalleryPhoto[];
  updatedAt?: string;
}

export const DEFAULT_BERDUA_MILESTONES: LoveMilestone[] = [
  { id: 'ms_1', title: 'Pertama Kali Bertemu', dateLabel: '14 Februari', photoDataUrl: null },
  { id: 'ms_2', title: 'Kencan Pertama', dateLabel: '2 Maret', photoDataUrl: null },
  { id: 'ms_3', title: 'Lamaran', dateLabel: '20 Juni', photoDataUrl: null },
  { id: 'ms_4', title: 'Hari Pernikahan', dateLabel: '12 Oktober', photoDataUrl: null },
];

export function compressImageToDataUrl(file: File, maxSize = 720, quality = 0.76): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Pilih berkas gambar (JPG, PNG, atau WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca gambar dari perangkat.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung browser.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Mencadangkan foto terkompresi ke Google Drive keluarga (jika mode Drive/Sheets aktif)
 * menggunakan endpoint receipt.upload yang sudah ada, non-blocking bila sedang mode Trial.
 */
export async function backupBerduaPhotoToDrive(
  fileName: string,
  dataUrl: string
): Promise<{ uploaded: boolean; driveUrl: string | null }> {
  try {
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    if (!base64) return { uploaded: false, driveUrl: null };
    const res = await callGas<{ receipt_url?: string }>('receipt.upload', {
      file_name: fileName,
      mime_type: 'image/jpeg',
      base64_data: base64,
    });
    if (isGasSuccess(res) && res.data?.receipt_url) {
      return { uploaded: true, driveUrl: res.data.receipt_url };
    }
    return { uploaded: false, driveUrl: null };
  } catch {
    return { uploaded: false, driveUrl: null };
  }
}

/**
 * TAHAP 7.1 — Memuat scrapbook & catatan syukur Halaman Berdua.
 * Pada mode Google Drive (BYO_OAUTH_DRIVE), membaca langsung dari tab COUPLE_MEMORIES
 * di Spreadsheet Google Drive keluarga (terbaca oleh Suami & Istri), dengan fallback
 * aman ke salinan lama Supabase bila belum dimigrasi.
 */
export async function fetchBerduaScrapbookFromCloud(
  familyId: string,
  storageMode?: StorageMode
): Promise<Partial<BerduaScrapbookState> | null> {
  if (!familyId || familyId.startsWith('fam_harmoni')) return null;
  const effectiveMode = storageMode || getActiveStorageMode();

  let driveState: Partial<BerduaScrapbookState> | null = null;
  if (effectiveMode === 'BYO_OAUTH_DRIVE') {
    try {
      const res = await callGas<{
        record?: { payload?: Partial<BerduaScrapbookState> | null; updated_at?: string } | null;
      }>('couple.memory_read', {
        record_type: 'BERDUA_SCRAPBOOK',
        record_key: 'default',
      });
      if (isGasSuccess(res) && res.data?.record?.payload) {
        driveState = {
          ...res.data.record.payload,
          updatedAt: res.data.record.updated_at || res.data.record.payload.updatedAt,
        };
      }
    } catch {
      // Lanjut fallback baca salinan lama Supabase agar data lama tetap tampil
    }
  }

  let supabaseState: Partial<BerduaScrapbookState> | null = null;
  if (!driveState || effectiveMode !== 'BYO_OAUTH_DRIVE') {
    try {
      const { data, error } = await supabase
        .from('family_berdua_scrapbook')
        .select('scrapbook_json, updated_at')
        .eq('family_id', familyId)
        .maybeSingle();
      if (!error && data && data.scrapbook_json) {
        supabaseState = {
          ...(data.scrapbook_json as Partial<BerduaScrapbookState>),
          updatedAt: data.updated_at || undefined,
        };
      }
    } catch {
      // Abaikan kegagalan jaringan
    }
  }

  return pickNewerScrapbookState(driveState, supabaseState);
}

/**
 * TAHAP 7.1 — Menyimpan scrapbook & catatan syukur Halaman Berdua.
 * - Mode Google Drive (BYO_OAUTH_DRIVE): menulis ke tab COUPLE_MEMORIES di Spreadsheet
 *   keluarga (terbaca kedua pasangan) tanpa menghapus salinan lama Supabase secara otomatis.
 * - Mode Trial: menulis ke tabel Supabase `family_berdua_scrapbook`.
 */
export async function saveBerduaScrapbookToCloud(
  familyId: string,
  userId: string | undefined,
  state: BerduaScrapbookState,
  storageMode?: StorageMode
): Promise<{ ok: boolean; source?: 'GOOGLE_DRIVE' | 'SUPABASE'; error?: string }> {
  if (!familyId || familyId.startsWith('fam_harmoni')) {
    return { ok: false, error: 'Mode lokal/simulasi' };
  }
  const effectiveMode = storageMode || getActiveStorageMode();
  const stamped: BerduaScrapbookState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };

  if (effectiveMode === 'BYO_OAUTH_DRIVE') {
    try {
      const drivePayload = prepareScrapbookPayloadForDrive(stamped);
      const res = await callGas('couple.memory_write', {
        record_type: 'BERDUA_SCRAPBOOK',
        record_key: 'default',
        data: drivePayload,
      });
      if (isGasSuccess(res)) {
        return { ok: true, source: 'GOOGLE_DRIVE' };
      }
      return { ok: false, error: res.message || 'Gagal menyimpan ke Google Drive.' };
    } catch {
      return { ok: false, error: 'Koneksi penyimpanan Google Drive terputus.' };
    }
  }

  try {
    const payload = {
      family_id: familyId,
      scrapbook_json: stamped,
      updated_by: userId || null,
      updated_at: stamped.updatedAt,
    };
    const { error } = await supabase
      .from('family_berdua_scrapbook')
      .upsert(payload, { onConflict: 'family_id' });
    if (error) return { ok: false, error: error.message };
    return { ok: true, source: 'SUPABASE' };
  } catch {
    return { ok: false, error: 'Koneksi sinkronisasi cloud terputus.' };
  }
}
