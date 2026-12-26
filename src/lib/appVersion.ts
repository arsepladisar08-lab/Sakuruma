// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.7';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.7 — Stabilitas Token Drive, Catat Kilat Tahan-(+) & Panduan Terbaru';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Perbaikan tuntas error "Failed to send a request to the Edge Function" dan alur Perbarui Token Drive lewat penguatan CORS, config.toml, serta refresh sesi JWT otomatis.',
  'Catat Cepat 1-Baris kini dapat dipanggil dari halaman mana pun cukup dengan menahan tombol (+) di navbar bawah (atau tombol Kilat / Ctrl+K di desktop).',
  'Uang Aman Hari Ini, Alokasi Gaji 1 Layar, Privasi Dompet 3-Tingkat (Bersama/Transparan/Pribadi), Fase Hidup Adaptif, dan Money Date 4 Langkah.',
  'Pembaruan menyeluruh halaman Landing Page & Pusat Panduan Sakuruma v3.1 dengan informasi privasi yang jujur dan transparan.',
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
    const resp = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!resp.ok) return null;
    const json = (await resp.json()) as Partial<RemoteVersionManifest>;
    if (!json.version || typeof json.version !== 'string') return null;
    return {
      version: json.version.trim(),
      releasedAt: typeof json.releasedAt === 'string' ? json.releasedAt : undefined,
      title: typeof json.title === 'string' ? json.title : undefined,
      highlights: Array.isArray(json.highlights)
        ? json.highlights.filter((h): h is string => typeof h === 'string')
        : undefined,
    };
  } catch {
    return null;
  }
}
