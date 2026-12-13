import { supabase } from './supabaseClient';
import { callGas, isGasSuccess } from './gasClient';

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
 * Memuat scrapbook & foto Halaman Berdua dari Supabase agar otomatis sinkron antara Suami & Istri.
 */
export async function fetchBerduaScrapbookFromCloud(
  familyId: string
): Promise<Partial<BerduaScrapbookState> | null> {
  if (!familyId || familyId.startsWith('fam_harmoni')) return null;
  try {
    const { data, error } = await supabase
      .from('family_berdua_scrapbook')
      .select('scrapbook_json, updated_at')
      .eq('family_id', familyId)
      .maybeSingle();
    if (error || !data || !data.scrapbook_json) return null;
    return {
      ...(data.scrapbook_json as Partial<BerduaScrapbookState>),
      updatedAt: data.updated_at || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Menyimpan scrapbook & foto Halaman Berdua ke Supabase (upsert per family_id).
 */
export async function saveBerduaScrapbookToCloud(
  familyId: string,
  userId: string | undefined,
  state: BerduaScrapbookState
): Promise<{ ok: boolean; error?: string }> {
  if (!familyId || familyId.startsWith('fam_harmoni')) {
    return { ok: false, error: 'Mode lokal/simulasi' };
  }
  try {
    const payload = {
      family_id: familyId,
      scrapbook_json: {
        ...state,
        updatedAt: new Date().toISOString(),
      },
      updated_by: userId || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('family_berdua_scrapbook')
      .upsert(payload, { onConflict: 'family_id' });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Koneksi sinkronisasi cloud terputus.' };
  }
}
