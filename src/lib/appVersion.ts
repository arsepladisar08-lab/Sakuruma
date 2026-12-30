// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.2.0';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.2.0 — Catat Suara AI Multi-Transaksi & Login Fullscreen';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Perekaman suara kini menggunakan MediaRecorder (webm/opus, mp4, ogg ~32 kbps) dengan gelombang suara real-time, kalibrasi noise 400 ms, auto-stop hening ~2 detik, dan batas 45 detik.',
  'Hasil ekstraksi suara ditampilkan sebagai kartu pratinjau per item yang bisa diedit (termasuk TRANSFER asal-tujuan dan dompet wajib pilih) sebelum tombol Simpan Semua ditekan.',
  'Unggahan suara yang gagal disimpan sementara di IndexedDB (maks 3 rekaman, 24 jam) dengan tombol Kirim Ulang, lengkap dengan pembaruan Service Worker v9 dan privacy.html.',
];

export interface RemoteVersionManifest {
  version: string;
  releasedAt?: string;
  title?: string;
  highlights?: string[];
}

const SEEN_VERSION_KEY = 'sakuruma_seen_app_version_v1';

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function hasSeenCurrentVersion(): boolean {
  try {
    return window.localStorage.getItem(SEEN_VERSION_KEY) === CURRENT_APP_VERSION;
  } catch {
    return true;
  }
}

export function markCurrentVersionSeen(): void {
  try {
    window.localStorage.setItem(SEEN_VERSION_KEY, CURRENT_APP_VERSION);
  } catch {
    // ignore
  }
}

export async function fetchRemoteVersionManifest(): Promise<RemoteVersionManifest | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as RemoteVersionManifest;
    if (!json || typeof json.version !== 'string') return null;
    return json;
  } catch {
    return null;
  }
}
