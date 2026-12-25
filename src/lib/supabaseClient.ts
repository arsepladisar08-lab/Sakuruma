import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { FamilyRole, PlatformRole, StorageMode } from '../types/contract';

/**
 * Sakuruma Go-Public Hybrid Supabase Client
 * - HANYA memakai anon/public key (aman di frontend karena RLS aktif di semua tabel).
 * - Google Sheets & Drive pribadi tetap menjadi database utama (BYO_SHEETS),
 *   dengan Mode Uji Coba (TRIAL, maks 100 tx) di Supabase bagi user yang baru mencoba.
 */

const DEFAULT_SUPABASE_URL = 'https://dvapvoyxlloxottpuyya.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR2YXB2b3l4bGxveG90dHB1eXlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Nzk3MzUsImV4cCI6MjExMjM1NTczNX0.7JuxtGrvT3jDlp0F5nVnzMPOFt3FKnk8tJEdLPBc9Eo';

export const SUPABASE_URL = (
  (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_SUPABASE_URL : '') ||
  DEFAULT_SUPABASE_URL
).trim();
export const SUPABASE_ANON_KEY = (
  (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_SUPABASE_ANON_KEY : '') ||
  DEFAULT_SUPABASE_ANON_KEY
).trim();

export const IS_SUPABASE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

function isDriveOAuthCallbackInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('drive_oauth') === 'callback' && Boolean(params.get('code'));
  } catch {
    return false;
  }
}

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Jangan biarkan Supabase Auth mencoba menukar ?code= milik callback 1-Klik Google Drive
    detectSessionInUrl: !isDriveOAuthCallbackInUrl(),
    storageKey: 'sakuruma_supabase_auth_v1',
  },
});

export interface SupabaseFamilyRow {
  family_code: string;
  name: string;
  invite_code: string | null;
  storage_mode: StorageMode;
  gas_webapp_url: string | null;
  spreadsheet_id: string | null;
  receipt_folder_id: string | null;
  trial_tx_limit: number;
}

export interface SupabaseProfileRow {
  id: string;
  family_id: string | null;
  email: string | null;
  display_name: string | null;
  role: 'ADMIN' | 'MEMBER';
  platform_role: PlatformRole;
  family_role: FamilyRole;
  quick_pin_hash: string | null;
  created_at: string;
  updated_at: string;
  families?: SupabaseFamilyRow | SupabaseFamilyRow[] | null;
}

export interface TrialTransactionRow {
  id: string;
  family_id: string;
  user_id: string;
  tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  wallet_name: string;
  to_wallet_name: string | null;
  category_label: string;
  amount: number;
  occurred_at: string;
  note: string;
  created_at: string;
}

export interface PlatformAdminStats {
  total_families: number;
  total_users: number;
  trial_families: number;
  byo_sheets_families: number;
}

export async function getSupabaseSession(): Promise<Session | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session ?? null;
  } catch {
    return null;
  }
}

export async function fetchMySupabaseProfile(userId: string): Promise<SupabaseProfileRow | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, family_id, email, display_name, role, platform_role, family_role, quick_pin_hash, created_at, updated_at, families(family_code, name, invite_code, storage_mode, gas_webapp_url, spreadsheet_id, receipt_folder_id, trial_tx_limit)'
      )
      .eq('id', userId)
      .maybeSingle();
    if (error || !data) return null;
    return data as unknown as SupabaseProfileRow;
  } catch {
    return null;
  }
}

export async function clearSupabaseQuickPinHash(userId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('profiles')
      .update({
        quick_pin_hash: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    return !error;
  } catch {
    return false;
  }
}

export async function saveSupabaseQuickPinHash(userId: string, pinHash: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('profiles')
      .update({
        quick_pin_hash: pinHash,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    return !error;
  } catch {
    return false;
  }
}

export async function createFamilyHousehold(
  familyName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.rpc('create_family_household', {
      p_family_name: familyName.trim(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server.' };
  }
}

export async function previewFamilyByInviteCode(
  inviteCode: string
): Promise<{ found: boolean; familyName?: string }> {
  const clean = inviteCode.trim().toUpperCase().replace(/\s+/g, '');
  if (clean.replace(/[^A-Z0-9]/g, '').length < 4) return { found: false };
  try {
    const { data, error } = await supabase.rpc('preview_family_by_invite_code', {
      p_invite_code: clean,
    });
    if (error || !data || typeof data !== 'object') return { found: false };
    const row = data as { found?: boolean; family_name?: string };
    return { found: Boolean(row.found), familyName: row.family_name };
  } catch {
    return { found: false };
  }
}

export async function joinFamilyByCode(
  inviteCode: string,
  familyRole: 'ISTRI' | 'ANAK'
): Promise<{ ok: boolean; familyName?: string; error?: string }> {
  const clean = inviteCode.trim().toUpperCase().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase.rpc('join_family_by_code', {
      p_invite_code: clean,
      p_family_role: familyRole,
    });
    if (error) {
      const msg = error.message || 'Kode undangan tidak ditemukan.';
      if (/function.*join_family_by_code.*does not exist/i.test(msg)) {
        return {
          ok: false,
          error: 'Fungsi gabung rumah belum diperbarui di server. Jalankan migrasi SQL v2.8 di Supabase terlebih dahulu.',
        };
      }
      return { ok: false, error: msg };
    }
    const resObj = (data && typeof data === 'object' ? data : {}) as { family_name?: string };
    return { ok: true, familyName: resObj.family_name };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server. Periksa koneksi internet Anda.' };
  }
}

export async function updateFamilyStorageConnection(
  storageMode: StorageMode,
  gasWebappUrl: string,
  spreadsheetId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.rpc('update_family_storage_connection', {
      p_storage_mode: storageMode,
      p_gas_webapp_url: gasWebappUrl.trim(),
      p_spreadsheet_id: spreadsheetId.trim(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal memperbarui koneksi penyimpanan.' };
  }
}

export async function getPlatformAdminStats(): Promise<PlatformAdminStats | null> {
  try {
    const { data, error } = await supabase.rpc('get_platform_admin_stats');
    if (error || !data) return null;
    return data as PlatformAdminStats;
  } catch {
    return null;
  }
}

export async function fetchTrialTransactions(familyId: string): Promise<TrialTransactionRow[]> {
  try {
    const { data, error } = await supabase
      .from('trial_transactions')
      .select('id, family_id, user_id, tx_type, wallet_name, to_wallet_name, category_label, amount, occurred_at, note, created_at')
      .eq('family_id', familyId)
      .eq('is_archived', false)
      .order('occurred_at', { ascending: false })
      .limit(100);
    if (error || !data) return [];
    return data as TrialTransactionRow[];
  } catch {
    return [];
  }
}

export async function insertTrialTransaction(input: {
  family_id: string;
  user_id: string;
  tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  wallet_name: string;
  category_label: string;
  amount: number;
  note: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('trial_transactions').insert({
      family_id: input.family_id,
      user_id: input.user_id,
      tx_type: input.tx_type,
      wallet_name: input.wallet_name,
      category_label: input.category_label,
      amount: input.amount,
      note: input.note,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal menyimpan transaksi uji coba.' };
  }
}

export async function deleteTrialTransaction(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('trial_transactions').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export function translateSupabaseAuthError(rawMessage?: string | null): string {
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();
  if (!msg) return 'Gagal autentikasi. Periksa kembali email dan kata sandi Anda.';
  if (lower.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah. Jika sebelumnya mendaftar lewat Google, silakan masuk dengan Google atau klik Lupa Kata Sandi.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email Anda belum dikonfirmasi. Cek kotak masuk / folder Spam, atau klik "Kirim Ulang Email Konfirmasi" di bawah.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Email ini sudah terdaftar di Sakuruma. Silakan pindah ke tab Masuk atau gunakan Lupa Kata Sandi.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('email rate limit')) {
    return 'Terlalu banyak permintaan dalam waktu singkat. Tunggu 1–2 menit lalu coba lagi, atau gunakan tombol Lanjutkan dengan Google.';
  }
  if (lower.includes('database error saving new user')) {
    return 'Gagal menyimpan profil akun baru di server. Pastikan migrasi SQL v2.8 sudah dijalankan di Supabase, atau coba lagi sebentar.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Kata sandi minimal 6 karakter (disarankan kombinasi huruf dan angka).';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid format') || lower.includes('invalid email')) {
    return 'Format alamat email tidak valid. Periksa kembali penulisan email Anda.';
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return 'Pendaftaran email baru sedang dinonaktifkan di pengaturan Supabase. Aktifkan Email Provider di Authentication -> Providers.';
  }
  return msg;
}

function buildAuthRedirectUrl(inviteCode?: string | null): string {
  if (typeof window === 'undefined') return '';
  const cleanInvite = (inviteCode || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleanInvite) {
    return `${window.location.origin}/?invite=${encodeURIComponent(cleanInvite)}`;
  }
  return `${window.location.origin}/?login=1`;
}

export async function signInSupabaseEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
}

export async function signUpSupabaseEmail(
  email: string,
  password: string,
  fullName: string,
  inviteCode?: string | null
) {
  const cleanEmail = email.trim().toLowerCase();
  return supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo: buildAuthRedirectUrl(inviteCode),
      data: {
        full_name: fullName.trim() || cleanEmail.split('@')[0],
      },
    },
  });
}

export async function resendSupabaseSignupEmail(
  email: string,
  inviteCode?: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: buildAuthRedirectUrl(inviteCode),
      },
    });
    if (error) return { ok: false, error: translateSupabaseAuthError(error.message) };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal mengirim ulang email konfirmasi. Coba lagi.' };
  }
}

export async function requestSupabasePasswordReset(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/?login=1`,
    });
    if (error) return { ok: false, error: translateSupabaseAuthError(error.message) };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal mengirim tautan atur ulang kata sandi.' };
  }
}

export async function signInSupabaseGoogle(inviteCode?: string | null) {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: buildAuthRedirectUrl(inviteCode),
    },
  });
}

export async function signOutSupabase(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore sign-out errors
  }
}

export interface SupabaseAuthIdentitySummary {
  email: string | null;
  providers: string[];
  hasPasswordProvider: boolean;
}

export async function getSupabaseAuthIdentities(): Promise<SupabaseAuthIdentitySummary> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return { email: null, providers: [], hasPasswordProvider: false };
    }
    const identities = Array.isArray(data.user.identities) ? data.user.identities : [];
    const providers = Array.from(
      new Set(
        identities
          .map((i) => String(i.provider || '').toLowerCase())
          .filter(Boolean)
      )
    );
    const metaProviders = Array.isArray(data.user.app_metadata?.providers)
      ? (data.user.app_metadata.providers as unknown[]).map((p) => String(p).toLowerCase())
      : [];
    const allProviders = Array.from(new Set([...providers, ...metaProviders]));
    return {
      email: data.user.email ?? null,
      providers: allProviders,
      hasPasswordProvider: allProviders.includes('email'),
    };
  } catch {
    return { email: null, providers: [], hasPasswordProvider: false };
  }
}

export async function updateSupabaseUserPassword(
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const clean = newPassword.trim();
  if (clean.length < 8) {
    return { ok: false, error: 'Kata sandi minimal 8 karakter.' };
  }
  try {
    const { error } = await supabase.auth.updateUser({ password: clean });
    if (error) {
      return { ok: false, error: error.message || 'Gagal memperbarui kata sandi.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Koneksi ke server autentikasi terputus. Coba lagi.' };
  }
}
