import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Sakuruma Hybrid Supabase Client
 * - Menggunakan HANYA anon/public key (aman di frontend selama RLS aktif).
 * - Google Sheets (via GAS .../exec) tetap menjadi database utama transaksi.
 * - Supabase menangani Auth modern (Google / Email+Password), sesi persisten,
 *   dan sinkronisasi profil + hash PIN cepat 6 digit lintas perangkat.
 */

const DEFAULT_SUPABASE_URL = 'https://dvapvoyxlloxottpuyya.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR2YXB2b3l4bGxveG90dHB1eXlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Nzk3MzUsImV4cCI6MjExMjM1NTczNX0.7JuxtGrvT3jDlp0F5nVnzMPOFt3FKnk8tJEdLPBc9Eo';

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
export const SUPABASE_ANON_KEY = (
  import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY
).trim();

export const IS_SUPABASE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'sakuruma_supabase_auth_v1',
  },
});

export interface SupabaseFamilyRow {
  family_code: string;
  name: string;
  spreadsheet_id: string | null;
  receipt_folder_id: string | null;
}

export interface SupabaseProfileRow {
  id: string;
  family_id: string | null;
  email: string | null;
  display_name: string | null;
  role: 'ADMIN' | 'MEMBER';
  quick_pin_hash: string | null;
  created_at: string;
  updated_at: string;
  families?: SupabaseFamilyRow | SupabaseFamilyRow[] | null;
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
        'id, family_id, email, display_name, role, quick_pin_hash, created_at, updated_at, families(family_code, name, spreadsheet_id, receipt_folder_id)'
      )
      .eq('id', userId)
      .maybeSingle();
    if (error || !data) return null;
    return data as unknown as SupabaseProfileRow;
  } catch {
    return null;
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

export async function signInSupabaseEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email: email.trim(), password });
}

export async function signUpSupabaseEmail(email: string, password: string, fullName: string) {
  return supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim() || email.split('@')[0],
        family_code: 'fam_primary',
      },
    },
  });
}

export async function signInSupabaseGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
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
