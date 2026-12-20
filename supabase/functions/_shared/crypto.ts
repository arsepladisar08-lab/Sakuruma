// Shared AES-256-GCM encryption, HMAC OAuth state signing, strict CORS allowlist & Google OAuth helpers for Supabase Edge Functions (Deno)

const DEFAULT_ALLOWED_ORIGINS = [
  'https://sakuruma.levelupmedia.workers.dev',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
];

function getAllowedOrigins(): string[] {
  try {
    const denoEnv = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno?.env;
    const raw = denoEnv?.get?.('SAKURUMA_ALLOWED_ORIGINS') || '';
    const extra = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\//i.test(s));
    return extra.length > 0 ? Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra])) : DEFAULT_ALLOWED_ORIGINS;
  } catch {
    return DEFAULT_ALLOWED_ORIGINS;
  }
}

export function resolveAllowedOrigin(req?: Request): string {
  const allowed = getAllowedOrigins();
  const origin = req?.headers?.get('Origin')?.trim() || '';
  if (origin && allowed.includes(origin)) {
    return origin;
  }
  return allowed[0];
}

export function getCorsHeaders(req?: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

// Default non-wildcard CORS header (locked to primary production origin)
export const CORS_HEADERS: Record<string, string> = getCorsHeaders();

export function jsonResp(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

const SHEET_FORMULA_PREFIX_RE = /^[\s]*[=+\-@\t\r]/;
const SHEET_PURE_NUMBER_RE = /^[+-]?\d+(?:[.,]\d+)?$/;

/**
 * Menetralisir potensi Spreadsheet Formula Injection (OWASP A03) saat menulis baris ke Google Sheets.
 */
export function sanitizeSheetCell(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  if (!val) return val;
  if (SHEET_PURE_NUMBER_RE.test(val.trim())) return val;
  if (SHEET_FORMULA_PREFIX_RE.test(val)) return `'${val}`;
  return val;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return base64ToBytes(padded);
}

async function importAesKey(secret: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signOAuthState(
  payload: Record<string, unknown>,
  secretKey: string
): Promise<string> {
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secretKey);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyOAuthState<T extends Record<string, unknown>>(
  state: string,
  secretKey: string,
  maxAgeMs = 15 * 60 * 1000
): Promise<T | null> {
  try {
    const parts = state.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sigB64Url] = parts;
    const key = await importHmacKey(secretKey);
    const sigBytes = fromBase64Url(sigB64Url);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(encoded)
    );
    if (!valid) return null;
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as T;
    if (typeof parsed.ts === 'number' && Math.abs(Date.now() - parsed.ts) > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function encryptSecret(
  plaintext: string,
  secretKey: string
): Promise<{ cipherB64: string; ivB64: string }> {
  const key = await importAesKey(secretKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext)
  );
  return {
    cipherB64: bytesToBase64(new Uint8Array(cipher)),
    ivB64: bytesToBase64(iv),
  };
}

export async function decryptSecret(
  cipherB64: string,
  ivB64: string,
  secretKey: string
): Promise<string> {
  const key = await importAesKey(secretKey);
  const iv = base64ToBytes(ivB64);
  const cipher = base64ToBytes(cipherB64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ access_token: string; refresh_token?: string; id_token?: string; scope?: string }> {
  const form = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
  });
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Gagal menukar kode OAuth Google.');
  }
  return data;
}

export class GoogleTokenRevokedError extends Error {
  constructor(message = 'Izin akses Google Drive kedaluwarsa atau dicabut. Klik "Perbarui Token Drive" di menu Penyimpanan & Akses (data Spreadsheet lama tetap aman).') {
    super(message);
    this.name = 'GoogleTokenRevokedError';
  }
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<string> {
  const form = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: 'refresh_token',
  });
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    const rawDesc = String(data.error_description || data.error || '');
    if (
      String(data.error || '').toLowerCase() === 'invalid_grant' ||
      /expired or revoked|invalid_grant|token has been revoked/i.test(rawDesc)
    ) {
      throw new GoogleTokenRevokedError(
        'Izin akses Google Drive kedaluwarsa atau dicabut (Token has been expired or revoked). Buka menu Penyimpanan & Akses lalu klik "Perbarui Token Drive" — data Spreadsheet lama tetap aman.'
      );
    }
    throw new Error(rawDesc || 'Token Google Drive kedaluwarsa. Perbarui token di menu Penyimpanan & Akses.');
  }
  return String(data.access_token);
}
