import type { User } from '@supabase/supabase-js';
import type { StorageMode, UserProfile } from '../types/contract';
import { setActiveGasApiUrl, setActiveStorageMode } from './gasClient.ts';
import type { SupabaseProfileRow } from './supabaseClient';

/**
 * Helper tunggal pemetaan profil Supabase -> UserProfile Sakuruma.
 * - Tidak ada hardcode email admin di frontend; peran murni dari server (`platform_role`, `family_role`, `role`).
 * - Menetapkan `setActiveStorageMode` dan `setActiveGasApiUrl` secara konsisten di LoginPage & AppContext.
 */
export function mapSupabaseProfile(
  sbUser: Pick<User, 'id' | 'email' | 'user_metadata' | 'created_at'>,
  profile: SupabaseProfileRow | null,
  fallbackDisplayName?: string
): UserProfile {
  const fam = Array.isArray(profile?.families) ? profile.families[0] : profile?.families;
  const isSuperAdmin = profile?.platform_role === 'SUPER_ADMIN';
  const resolvedMode: StorageMode = fam?.storage_mode === 'BYO_SHEETS' ? 'BYO_SHEETS' : fam?.storage_mode === 'BYO_OAUTH_DRIVE' ? 'BYO_OAUTH_DRIVE' : 'TRIAL';

  setActiveStorageMode(resolvedMode);
  if (resolvedMode === 'BYO_SHEETS' && fam?.gas_webapp_url) {
    setActiveGasApiUrl(fam.gas_webapp_url);
  } else if (resolvedMode !== 'BYO_SHEETS') {
    setActiveGasApiUrl(null);
  }

  const metaName =
    typeof sbUser.user_metadata?.full_name === 'string'
      ? sbUser.user_metadata.full_name.trim()
      : typeof sbUser.user_metadata?.name === 'string'
      ? sbUser.user_metadata.name.trim()
      : '';

  const email = (profile?.email || sbUser.email || '').trim();
  const displayName =
    (profile?.display_name || '').trim() ||
    (fallbackDisplayName || '').trim() ||
    metaName ||
    (email ? email.split('@')[0] : 'Anggota');

  return {
    user_id: sbUser.id,
    email,
    display_name: displayName,
    role: isSuperAdmin || profile?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
    platform_role: isSuperAdmin ? 'SUPER_ADMIN' : 'USER',
    family_role: profile?.family_role || 'PENDING',
    family_id: profile?.family_id ?? null,
    family_name: fam?.name ?? null,
    invite_code: fam?.invite_code ?? null,
    storage_mode: resolvedMode,
    gas_webapp_url: fam?.gas_webapp_url ?? null,
    spreadsheet_id: fam?.spreadsheet_id ?? null,
    trial_tx_limit: fam?.trial_tx_limit ?? 100,
    status: 'ACTIVE',
    created_at: profile?.created_at || sbUser.created_at || new Date().toISOString(),
    last_login_at: new Date().toISOString(),
  };
}
