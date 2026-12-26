// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.13';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.13 — Domain sakuruma.pages.dev, Desktop FAB Klik/Tahan, Papan Misi Petualangan & Kalender Stack Swipe';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Tipografi kembali penuh ke Plus Jakarta Sans di seluruh halaman dan navigasi untuk tampilan yang tajam dan konsisten.',
  'Perbaikan menyeluruh seluruh modal via ModalPortal: posisi otomatis di tengah layar dan latar belakang terkunci (tidak ikut ter-scroll) di desktop maupun mobile.',
  'Animasi tumpukan geser (Stack Swipe) interaktif untuk Kartu Hero Ringkasan dan Kartu Target Tabungan di Beranda.',
  'Tombol Kalender kini hadir langsung di navbar bawah mobile, dan logo Sakuruma di atas menjadi shortcut cepat menuju Beranda.',
  'Penyempurnaan halaman Transaksi dengan satu strip ringkasan proporsional dan frame grafik arus kas yang seimbang di desktop & mobile.',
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
