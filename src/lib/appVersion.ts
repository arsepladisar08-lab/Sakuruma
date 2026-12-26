// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.11';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.11 — Penuntasan Penuh Warm Editorial Sanctuary di Seluruh Halaman';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  '3-Tier Calm Dashboard dengan Kartu Hero Terpadu (Uang Aman Hari Ini + Total Saldo + ringkasan Masuk/Keluar/Ditabung) tanpa duplikasi metrik.',
  'Kartu Target Tabungan bergaya Photo-Backed Editorial lengkap dengan cincin progres emas dan foto impian pribadi yang tersinkron antara Dasbor dan halaman Target.',
  'Penyelarasan tipografi Display Serif (Newsreader), permukaan kartu bersih, dan copy adaptif fase Mandiri di halaman Anggaran, Dompet, Transaksi, Landing Page, dan Login.',
  'Polesan kontras & pendaran kartu espresso di Soft Dark Mode agar nyaman dibaca malam hari.',
  'Penyelarasan tipografi Display Serif & penghapusan efek animasi teks bising di seluruh halaman sekunder, Onboarding, serta navigasi AppShell.',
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
