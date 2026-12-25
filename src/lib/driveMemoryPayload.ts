// Pure helper untuk menyiapkan & menggabungkan payload Berdua/Syukur/Ritual
// agar aman terhadap batas ukuran sel Google Sheets (50.000 karakter) tanpa kehilangan
// catatan syukur, jadwal, maupun tautan foto Google Drive (`driveUrl`).

import type { BerduaScrapbookState } from './berduaScrapbookSync.ts';

export const DRIVE_CELL_SAFE_LIMIT = 42000;

export function prepareScrapbookPayloadForDrive(
  state: BerduaScrapbookState
): BerduaScrapbookState {
  const base: BerduaScrapbookState = {
    ...state,
    updatedAt: state.updatedAt || new Date().toISOString(),
  };

  if (JSON.stringify(base).length <= DRIVE_CELL_SAFE_LIMIT) {
    return base;
  }

  // Jika total JSON terlalu besar karena dataUrl base64, simpan referensi driveUrl + seluruh teks/catatan syukur
  return {
    ...base,
    polaroidPhoto:
      base.polaroidPhoto && base.polaroidPhoto.startsWith('data:') && base.polaroidDriveUrl
        ? null
        : base.polaroidPhoto && base.polaroidPhoto.startsWith('data:')
          ? null
          : base.polaroidPhoto,
    milestones: (base.milestones || []).map((m) => ({
      ...m,
      photoDataUrl:
        m.photoDataUrl && m.photoDataUrl.startsWith('data:') ? null : m.photoDataUrl ?? null,
    })),
    gallery: (base.gallery || []).map((g) => ({
      ...g,
      photoDataUrl: g.photoDataUrl && g.photoDataUrl.startsWith('data:') ? '' : g.photoDataUrl,
    })),
  };
}

export function pickNewerScrapbookState(
  a: Partial<BerduaScrapbookState> | null,
  b: Partial<BerduaScrapbookState> | null
): Partial<BerduaScrapbookState> | null {
  if (!a && !b) return null;
  if (a && !b) return a;
  if (!a && b) return b;
  const tsA = a?.updatedAt ? Date.parse(a.updatedAt) : 0;
  const tsB = b?.updatedAt ? Date.parse(b.updatedAt) : 0;
  return tsA >= tsB ? a : b;
}
