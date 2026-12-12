// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '2.6.0';
export const CURRENT_RELEASE_TITLE = 'Sakuruma v2.6 — Kalender Terpadu, Perawatan Aset & Landing Page Baru';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Halaman Kalender Terpadu yang merekap otomatis transaksi, Date Night, dan jadwal servis/STNK dengan pengingat 1-klik Google Calendar.',
  'Halaman Perawatan Aset (Kendaraan, Rumah, Elektronik) dengan pelacak odometer, progress bar komponen, dan catat biaya servis 1-klik.',
  'Ruang Berdua bergaya scrapbook Polaroid dengan washi tape, Love Timeline, dan penjadwal Date Night.',
  'Otomasi Bebas-CASA: Auto-Scan Gmail privat via Apps Script, Scan Struk Gemini AI, dan Web Push PWA.',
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
