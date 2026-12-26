// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.8';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.8 — 3-Tier Calm Dashboard & Warm Editorial Sanctuary';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Perampingan menyeluruh Dashboard menjadi 3-Tier Calm Layout: satu Kartu Hero Terpadu (Uang Aman Hari Ini + Saldo + ringkasan Masuk/Keluar/Ditabung) tanpa duplikasi metrik.',
  'Kartu Target Tabungan bergaya Photo-Backed Editorial dengan cincin progres emas, sampul ilustrasi golden-hour offline-ready, dan tombol unggah foto impian pribadi.',
  'Peningkatan selera visual Warm Editorial Sanctuary: tipografi Display Serif (Newsreader) untuk sapaan/judul, tekstur linen halus, pil kategori semantik, dan tab fokus mobile ringkas.',
  'Grafik Arus Kas & Kategori serta Laci Refleksi kini selalu hadir on-demand (terlipat bawaan) agar layar harian terasa lega dan tenang.',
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
