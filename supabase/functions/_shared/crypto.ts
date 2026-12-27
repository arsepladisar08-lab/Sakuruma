// Shared AES-256-GCM encryption, HMAC OAuth state signing, strict CORS allowlist & Google OAuth helpers for Supabase Edge Functions (Deno)

const DEFAULT_ALLOWED_ORIGINS = [
  'https://sakuruma.pages.dev',
  'https://sakuruma.levelupmedia.workers.dev',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
];

const SAFE_DYNAMIC_ORIGIN_PATTERNS = [
  /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.levelupmedia\.workers\.dev$/i,
  /^https:\/\/[a-z0-9-]+\.sakuruma[a-z0-9-]*\.pages\.dev$/i,
  /^https:\/\/sakuruma[a-z0-9-]*\.pages\.dev$/i,
  // Google AI Studio App Preview & Cloud IDE preview sandboxes
  /^https:\/\/[a-z0-9.-]+\.scf\.usercontent\.goog$/i,
  /^https:\/\/[a-z0-9.-]+\.usercontent\.goog$/i,
  /^https:\/\/(?:[a-z0-9-]+\.)?aistudio\.google\.com$/i,
  /^https:\/\/[a-z0-9.-]+\.webcontainer\.io$/i,
  /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/i,
];

const DEFAULT_ALLOW_HEADERS =
  'authorization, x-client-info, apikey, content-type, x-supabase-api-version, prefer';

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
  if (origin) {
    if (allowed.includes(origin)) {
      return origin;
    }
    if (SAFE_DYNAMIC_ORIGIN_PATTERNS.some((re) => re.test(origin))) {
      return origin;
    }
  }
  return allowed[0];
}

function resolveAllowedHeaders(req?: Request): string {
  const requested = req?.headers?.get('Access-Control-Request-Headers')?.trim() || '';
  if (!requested) return DEFAULT_ALLOW_HEADERS;
  const parts = requested
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9-]+$/.test(h));
  if (parts.length === 0) return DEFAULT_ALLOW_HEADERS;
  const merged = Array.from(
    new Set([...DEFAULT_ALLOW_HEADERS.split(',').map((h) => h.trim()), ...parts])
  );
  return merged.join(', ');
}

export function getCorsHeaders(req?: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': resolveAllowedHeaders(req),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin, Access-Control-Request-Headers',
  };
}

// Default non-wildcard CORS header (locked to primary production origin)
export const CORS_HEADERS: Record<string, string> = getCorsHeaders();

export function applyCorsHeaders(resp: Response, req?: Request): Response {
  const headers = new Headers(resp.headers);
  const cors = getCorsHeaders(req);
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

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
    const errCode = String(data.error || '').toLowerCase();
    const errDesc = String(data.error_description || '');
    if (errCode === 'invalid_grant' || /expired or revoked/i.test(errDesc)) {
      throw new GoogleTokenRevokedError();
    }
    throw new Error(errDesc || errCode || 'Gagal memperbarui access token Google.');
  }
  return String(data.access_token);
}
