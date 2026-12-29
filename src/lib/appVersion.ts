// Sakuruma Version & Update Detection System (Dual-Layer: version.json + Service Worker)

export const CURRENT_APP_VERSION = '3.1.17';
export const CURRENT_RELEASE_TITLE =
  'Sakuruma v3.1.17 — Master Blueprint Konversi Elegan (Free→Lifetime) & VIP Digital Hospitality';
export const CURRENT_RELEASE_HIGHLIGHTS: string[] = [
  'Sambutan Karpet Merah otomatis (LifetimeWelcomeModal) saat lisensi Lifetime aktif + tombol Periksa Status Otomatis pasca-pembayaran Lynk.id.',
  'Mode Tenang VIP (Zero-Clutter Paid Mode): seluruh banner upgrade dan lencana PRO disembunyikan bagi member Lifetime.',
  'Pengguna Gratis kini mendapat 3× cicipan gratis Catat Suara AI Gemini sebelum muncul kartu upgrade lembut di dalam bilah catat cepat.',
  'Trust Bar "Tersimpan aman di Google Drive pribadi Anda" dan pintasan 1-klik Buka Spreadsheet langsung dari header & halaman Penyimpanan.',
  'Hubungkan Akun Google & Google Drive Otomatis (1-Klik) kini termasuk Paket Berbayar; koneksi Google Sheets manual tetap gratis selamanya.',
  'Berbagi Kebaikan kini menggunakan Program Affiliate Lynk.id resmi dengan otomatisasi aktivasi paket berbayar berdasarkan email pembelian.',
  'Fitur Catat Cepat Suara (Speech-to-Text + Gemini AI) hadir di bilah pencatatan cepat khusus pengguna Paket Berbayar.',
  'Perbaikan menyeluruh tombol Catat Transaksi mengambang di tablet & desktop layar sentuh, pemindahan tombol buka sidebar ke kanan logo, serta proteksi anti klik kanan di browser & PWA.',
  'Perbaikan CORS Edge Function agar koneksi Google Drive & Gemini AI berjalan mulus di Preview Google AI Studio maupun domain sakuruma.pages.dev.',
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
