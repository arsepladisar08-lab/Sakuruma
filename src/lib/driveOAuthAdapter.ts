import type { GasAction, GasResponseEnvelope } from '../types/contract';
import {
  IS_SUPABASE_ENABLED,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  getSupabaseSession,
  supabase,
} from './supabaseClient.ts';

export interface DriveConnectionStatus {
  connected: boolean;
  google_email?: string | null;
  spreadsheet_id?: string | null;
  receipt_folder_id?: string | null;
  scopes?: string | null;
  connected_at?: string | null;
}

export function getDriveOAuthRedirectUri(): string {
  return `${window.location.origin}/?drive_oauth=callback`;
}

export function parseDriveOAuthStateFlag(stateRaw: string): boolean {
  if (!stateRaw) return true;
  try {
    const encoded = stateRaw.includes('.') ? stateRaw.split('.')[0] : stateRaw;
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const decoded = JSON.parse(atob(padded)) as { mig?: string };
    return decoded.mig !== '0';
  } catch {
    return true;
  }
}

export async function getDriveConnectionStatus(): Promise<DriveConnectionStatus> {
  try {
    const { data, error } = await supabase.rpc('get_family_drive_connection_status');
    if (error || !data || typeof data !== 'object') {
      return { connected: false };
    }
    return data as DriveConnectionStatus;
  } catch {
    return { connected: false };
  }
}

async function getFreshSupabaseAccessToken(forceRefresh = false): Promise<string | null> {
  try {
    if (!forceRefresh) {
      const session = await getSupabaseSession();
      const token = session?.access_token || null;
      const expMs = typeof session?.expires_at === 'number' ? session.expires_at * 1000 : 0;
      if (token && (!expMs || expMs - Date.now() > 60_000)) {
        return token;
      }
    }
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data?.session?.access_token) {
      return data.session.access_token;
    }
    const fallback = await getSupabaseSession();
    return fallback?.access_token || null;
  } catch {
    return null;
  }
}

interface EdgeInvokeResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage?: string;
  isNetworkError?: boolean;
}

/**
 * Memanggil Supabase Edge Function secara langsung dengan JWT segar + retry otomatis
 * pada 401 dan pembacaan pesan error JSON asli (mengatasi "Failed to send a request
 * to the Edge Function" dan "non-2xx status code" yang tidak informatif).
 */
async function invokeDriveEdgeFunction<T = Record<string, unknown>>(
  functionName: 'google-drive-connect' | 'google-drive-proxy',
  body: Record<string, unknown>
): Promise<EdgeInvokeResult<T>> {
  if (!IS_SUPABASE_ENABLED || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorMessage: 'Konfigurasi Supabase belum aktif pada aplikasi ini.',
    };
  }

  let jwt = await getFreshSupabaseAccessToken(false);
  if (!jwt) {
    return {
      ok: false,
      status: 401,
      data: null,
      errorMessage: 'Sesi login telah berakhir. Silakan keluar lalu masuk kembali.',
    };
  }

  const endpoint = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/${functionName}`;

  const executeOnce = async (token: string): Promise<Response> =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify(body),
    });

  try {
    let resp = await executeOnce(jwt);

    if (resp.status === 401) {
      const refreshed = await getFreshSupabaseAccessToken(true);
      if (refreshed && refreshed !== jwt) {
        jwt = refreshed;
        resp = await executeOnce(jwt);
      }
    }

    const rawText = await resp.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!resp.ok) {
      const serverMsg =
        (typeof parsed?.error === 'string' && parsed.error) ||
        (typeof parsed?.message === 'string' && parsed.message) ||
        `Server ${functionName} mengembalikan status ${resp.status}.`;
      return {
        ok: false,
        status: resp.status,
        data: parsed as T | null,
        errorMessage: serverMsg,
      };
    }

    return {
      ok: true,
      status: resp.status,
      data: parsed as T | null,
    };
  } catch {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const isAiStudioPreview =
      host.endsWith('.usercontent.goog') ||
      host.includes('aistudio.google.com') ||
      host.endsWith('.webcontainer.io');
    return {
      ok: false,
      status: 0,
      data: null,
      isNetworkError: true,
      errorMessage: offline
        ? 'Perangkat sedang offline. Sambungkan internet lalu coba lagi.'
        : isAiStudioPreview
        ? `Preview AI Studio (${host}) diblokir CORS atau jaringan sandbox saat menghubungi ${functionName}. Deploy ulang Edge Function terbaru di Supabase (CORS *.usercontent.goog sudah ditambahkan di v3.1.14) atau uji langsung di https://sakuruma.pages.dev.`
        : `Tidak dapat menjangkau Edge Function ${functionName}. Pastikan fungsi sudah di-deploy ulang di Supabase dan koneksi internet stabil.`,
    };
  }
}

export async function startGoogleDriveOAuth(
  migrateFromTrial: boolean
): Promise<{ ok: boolean; authUrl?: string; error?: string }> {
  const res = await invokeDriveEdgeFunction<{ auth_url?: string; error?: string }>(
    'google-drive-connect',
    {
      action: 'start',
      redirect_uri: getDriveOAuthRedirectUri(),
      migrate_from_trial: migrateFromTrial,
    }
  );
  if (!res.ok) {
    return {
      ok: false,
      error: res.errorMessage || 'Gagal memulai otorisasi Google Drive.',
    };
  }
  if (!res.data?.auth_url) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal membuat tautan persetujuan Google Drive.',
    };
  }
  return { ok: true, authUrl: res.data.auth_url };
}

export async function completeGoogleDriveOAuth(
  code: string,
  migrateFromTrial: boolean,
  state?: string
): Promise<{
  ok: boolean;
  spreadsheetId?: string;
  googleEmail?: string;
  migratedTransactions?: number;
  error?: string;
}> {
  const res = await invokeDriveEdgeFunction<{
    ok?: boolean;
    spreadsheet_id?: string;
    google_email?: string;
    migrated_transactions?: number;
    error?: string;
  }>('google-drive-connect', {
    action: 'complete',
    code,
    state: state || '',
    redirect_uri: getDriveOAuthRedirectUri(),
    migrate_from_trial: migrateFromTrial,
  });

  if (!res.ok) {
    return {
      ok: false,
      error: res.errorMessage || 'Gagal menyelesaikan koneksi Google Drive.',
    };
  }
  if (!res.data?.ok) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal menyiapkan Spreadsheet di Google Drive.',
    };
  }
  return {
    ok: true,
    spreadsheetId: res.data.spreadsheet_id,
    googleEmail: res.data.google_email,
    migratedTransactions: res.data.migrated_transactions ?? 0,
  };
}

export async function disconnectGoogleDriveOAuth(): Promise<{ ok: boolean; error?: string }> {
  const res = await invokeDriveEdgeFunction<{ ok?: boolean; error?: string }>(
    'google-drive-connect',
    { action: 'disconnect' }
  );
  if (!res.ok) {
    return { ok: false, error: res.errorMessage || 'Gagal memutuskan koneksi.' };
  }
  if (!res.data?.ok) {
    return { ok: false, error: res.data?.error || 'Gagal memutuskan koneksi.' };
  }
  return { ok: true };
}

/**
 * Adapter 1-Klik Google Drive (`BYO_OAUTH_DRIVE`) dengan wire parity `GasResponseEnvelope` 1:1.
 */
export async function callDriveOAuthProxy<TData = unknown>(
  action: GasAction,
  payload: Record<string, unknown>,
  options?: { idempotencyKey?: string | null }
): Promise<GasResponseEnvelope<TData>> {
  const res = await invokeDriveEdgeFunction<GasResponseEnvelope<TData>>('google-drive-proxy', {
    action,
    payload,
    idempotencyKey: options?.idempotencyKey ?? null,
  });

  if (!res.ok) {
    const msg = res.errorMessage || 'Gagal menghubungi proxy Google Drive.';
    const isQuota = /quota exceeded|read requests per minute|resource_exhausted|429/i.test(msg);
    const isTokenRevoked = /expired or revoked|invalid_grant|ERR_DRIVE_TOKEN_REVOKED/i.test(msg);
    return {
      status: 'error',
      code: isTokenRevoked
        ? 'ERR_DRIVE_TOKEN_REVOKED'
        : isQuota
          ? 'ERR_SHEETS_QUOTA'
          : res.isNetworkError
            ? 'ERR_NETWORK'
            : 'ERR_DRIVE_PROXY',
      message: isTokenRevoked
        ? 'Izin akses Google Drive kedaluwarsa atau dicabut. Buka Penyimpanan & Akses lalu klik "Perbarui Token Drive" (data Spreadsheet lama tetap aman).'
        : isQuota
          ? 'Kuota baca Google Sheets sedang padat sesaat. Tunggu beberapa detik lalu coba lagi.'
          : msg,
      data: null,
    };
  }

  if (!res.data || typeof res.data !== 'object' || !('status' in res.data)) {
    return {
      status: 'error',
      code: 'ERR_INVALID_RESPONSE',
      message:
        'Respons server Google Drive tidak valid. Pastikan Edge Function google-drive-proxy sudah di-deploy.',
      data: null,
    };
  }

  return res.data;
}
