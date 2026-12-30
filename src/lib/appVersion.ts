// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.19';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.19 — Pemisahan LandingPage, Info Publik Statis & Splash Sesi Adaptif';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Aplikasi kini langsung masuk ke alur sesi & halaman masuk tanpa LandingPage di dalam bundel.',
  'Splash cek sesi hanya muncul jika pemuatan > 300 ms, lengkap dengan opsi Coba Lagi dan Lanjut Mode Offline setelah 8 detik.',
  'Halaman info publik statis /info tersedia tanpa login dan aman dari penimpaan Service Worker v7.',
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
