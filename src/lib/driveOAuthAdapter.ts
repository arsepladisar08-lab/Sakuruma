import type { GasAction, GasResponseEnvelope } from '../types/contract';
import { getSupabaseSession, supabase } from './supabaseClient.ts';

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

export async function startGoogleDriveOAuth(
  migrateFromTrial: boolean
): Promise<{ ok: boolean; authUrl?: string; error?: string }> {
  try {
    const session = await getSupabaseSession();
    if (!session?.access_token) {
      return { ok: false, error: 'Sesi login tidak ditemukan. Silakan masuk kembali.' };
    }
    const { data, error } = await supabase.functions.invoke('google-drive-connect', {
      body: {
        action: 'start',
        redirect_uri: getDriveOAuthRedirectUri(),
        migrate_from_trial: migrateFromTrial,
      },
    });
    if (error) {
      return {
        ok: false,
        error:
          error.message ||
          'Edge Function google-drive-connect belum aktif di Supabase. Deploy fungsi terlebih dahulu.',
      };
    }
    const payload = data as { auth_url?: string; error?: string } | null;
    if (!payload?.auth_url) {
      return { ok: false, error: payload?.error || 'Gagal membuat tautan persetujuan Google Drive.' };
    }
    return { ok: true, authUrl: payload.auth_url };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server otorisasi Google Drive.' };
  }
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
  try {
    const { data, error } = await supabase.functions.invoke('google-drive-connect', {
      body: {
        action: 'complete',
        code,
        state: state || '',
        redirect_uri: getDriveOAuthRedirectUri(),
        migrate_from_trial: migrateFromTrial,
      },
    });
    if (error) {
      return { ok: false, error: error.message || 'Gagal menyelesaikan koneksi Google Drive.' };
    }
    const payload = data as {
      ok?: boolean;
      spreadsheet_id?: string;
      google_email?: string;
      migrated_transactions?: number;
      error?: string;
    } | null;
    if (!payload?.ok) {
      return { ok: false, error: payload?.error || 'Gagal menyiapkan Spreadsheet di Google Drive.' };
    }
    return {
      ok: true,
      spreadsheetId: payload.spreadsheet_id,
      googleEmail: payload.google_email,
      migratedTransactions: payload.migrated_transactions ?? 0,
    };
  } catch {
    return { ok: false, error: 'Koneksi terputus saat menyiapkan Google Drive.' };
  }
}

export async function disconnectGoogleDriveOAuth(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('google-drive-connect', {
      body: { action: 'disconnect' },
    });
    if (error) return { ok: false, error: error.message };
    const payload = data as { ok?: boolean; error?: string } | null;
    if (!payload?.ok) return { ok: false, error: payload?.error || 'Gagal memutuskan koneksi.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server.' };
  }
}

/**
 * Adapter 1-Klik Google Drive (`BYO_OAUTH_DRIVE`) dengan wire parity `GasResponseEnvelope` 1:1.
 */
export async function callDriveOAuthProxy<TData = unknown>(
  action: GasAction,
  payload: Record<string, unknown>,
  options?: { idempotencyKey?: string | null }
): Promise<GasResponseEnvelope<TData>> {
  try {
    const { data, error } = await supabase.functions.invoke('google-drive-proxy', {
      body: {
        action,
        payload,
        idempotencyKey: options?.idempotencyKey ?? null,
      },
    });
    if (error) {
      const msg = error.message || 'Gagal menghubungi proxy Google Drive.';
      const isQuota = /quota exceeded|read requests per minute|resource_exhausted|429/i.test(msg);
      const isTokenRevoked = /expired or revoked|invalid_grant|ERR_DRIVE_TOKEN_REVOKED/i.test(msg);
      return {
        status: 'error',
        code: isTokenRevoked ? 'ERR_DRIVE_TOKEN_REVOKED' : isQuota ? 'ERR_SHEETS_QUOTA' : 'ERR_DRIVE_PROXY',
        message: isTokenRevoked
          ? 'Izin akses Google Drive kedaluwarsa atau dicabut. Buka Penyimpanan & Akses lalu klik "Perbarui Token Drive" (data Spreadsheet lama tetap aman).'
          : isQuota
            ? 'Kuota baca Google Sheets sedang padat sesaat. Tunggu beberapa detik lalu coba lagi.'
            : msg,
        data: null,
      };
    }
    if (!data || typeof data !== 'object' || !('status' in data)) {
      return {
        status: 'error',
        code: 'ERR_INVALID_RESPONSE',
        message: 'Respons server Google Drive tidak valid. Pastikan Edge Function google-drive-proxy sudah di-deploy.',
        data: null,
      };
    }
    return data as GasResponseEnvelope<TData>;
  } catch {
    return {
      status: 'error',
      code: 'ERR_NETWORK',
      message: 'Koneksi ke server Google Drive terputus. Coba lagi.',
      data: null,
    };
  }
}
