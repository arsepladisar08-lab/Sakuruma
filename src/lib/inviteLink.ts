/**
 * Utilitas Link Undangan Keluarga Sakuruma (?invite=SKRM-XXXXXX)
 * Menjaga kode undangan tetap utuh melewati halaman Login, Daftar Email,
 * konfirmasi email, maupun redirect Google OAuth hingga user selesai bergabung.
 */

const PENDING_INVITE_STORAGE_KEY = 'sakuruma_pending_invite_code_v1';

export function normalizeInviteCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

export function extractInviteCodeFromSearch(search?: string): string {
  const rawSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
      ? window.location.search
      : '';
  if (!rawSearch) return '';
  try {
    const params = new URLSearchParams(rawSearch);
    const candidate =
      params.get('invite') ||
      params.get('invite_code') ||
      params.get('kode') ||
      '';
    return normalizeInviteCode(candidate);
  } catch {
    return '';
  }
}

export function savePendingInviteCode(code: string): void {
  const clean = normalizeInviteCode(code);
  if (!clean) return;
  try {
    localStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
  } catch {
    // Abaikan jika storage terbatas
  }
}

export function getPendingInviteCode(): string {
  const fromUrl = extractInviteCodeFromSearch();
  if (fromUrl) {
    savePendingInviteCode(fromUrl);
    return fromUrl;
  }
  try {
    return normalizeInviteCode(localStorage.getItem(PENDING_INVITE_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function clearPendingInviteCode(): void {
  try {
    localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function buildFamilyInviteUrl(inviteCode: string, origin?: string): string {
  const clean = normalizeInviteCode(inviteCode);
  const base = (
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://sakuruma.levelupmedia.workers.dev')
  ).replace(/\/+$/, '');
  if (!clean) return `${base}/?login=1`;
  return `${base}/?invite=${encodeURIComponent(clean)}`;
}

export function buildWhatsAppInviteUrl(
  familyName: string | null | undefined,
  inviteCode: string,
  origin?: string
): string {
  const clean = normalizeInviteCode(inviteCode);
  const link = buildFamilyInviteUrl(clean, origin);
  const famLabel = (familyName || 'rumah keluarga kita').trim();
  const text =
    `Assalamu'alaikum, yuk gabung ke ${famLabel} di Sakuruma! 🏡\n\n` +
    `Klik tautan ini untuk langsung daftar/masuk (kode undangan otomatis terisi):\n${link}\n\n` +
    `Atau masukkan kode manual: ${clean}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
