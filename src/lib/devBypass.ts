import type { UserProfile } from '../types/contract';

export const DEV_BYPASS_TOKEN_PREFIX = 'dev_sandbox_';
export const DEV_BYPASS_TAP_TARGET = 5;
export const DEV_BYPASS_TAP_WINDOW_MS = 2500;

export type DevBypassPresetId = 'suami' | 'istri' | 'anak';

export interface DevBypassPreset {
  id: DevBypassPresetId;
  token: string;
  simUserId: string;
  label: string;
  badge: string;
  description: string;
  icon: string;
  profile: UserProfile;
}

export const DEV_BYPASS_PRESETS: readonly DevBypassPreset[] = [
  {
    id: 'suami',
    token: `${DEV_BYPASS_TOKEN_PREFIX}suami`,
    simUserId: 'usr_admin_01',
    label: 'Kepala Keluarga',
    badge: 'ADMIN',
    description: 'Akses penuh semua menu, anggaran, penyimpanan & pengaturan.',
    icon: 'admin_panel_settings',
    profile: {
      user_id: 'usr_admin_01',
      email: 'dev.suami@sakuruma.sandbox',
      display_name: 'Suami (Admin)',
      role: 'ADMIN',
      family_role: 'KEPALA_KELUARGA',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:00:00+07:00',
      last_login_at: '2026-12-06T09:15:00+07:00',
    },
  },
  {
    id: 'istri',
    token: `${DEV_BYPASS_TOKEN_PREFIX}istri`,
    simUserId: 'usr_member_02',
    label: 'Istri / Pasangan',
    badge: 'PASANGAN',
    description: 'Akses pos bersama, Ruang Berdua, target & Ular Tangga keluarga.',
    icon: 'favorite',
    profile: {
      user_id: 'usr_member_02',
      email: 'dev.istri@sakuruma.sandbox',
      display_name: 'Istri (Anggota)',
      role: 'MEMBER',
      family_role: 'ISTRI',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:05:00+07:00',
      last_login_at: '2026-12-06T18:40:00+07:00',
    },
  },
  {
    id: 'anak',
    token: `${DEV_BYPASS_TOKEN_PREFIX}anak`,
    simUserId: 'usr_child_03',
    label: 'Mode Anak',
    badge: 'ANAK',
    description: 'Tampilan terbatas khusus uang saku pribadi, target & Ruang Keluarga.',
    icon: 'child_care',
    profile: {
      user_id: 'usr_child_03',
      email: 'dev.anak@sakuruma.sandbox',
      display_name: 'Alya (Anak)',
      role: 'MEMBER',
      family_role: 'ANAK',
      family_id: 'fam_harmoni_01',
      family_name: 'Keluarga Harmoni',
      invite_code: 'SKR-8241',
      storage_mode: 'TRIAL',
      trial_tx_limit: 100,
      status: 'ACTIVE',
      created_at: '2026-11-01T08:10:00+07:00',
      last_login_at: '2026-12-06T19:00:00+07:00',
    },
  },
];

// In-memory runtime flag: never persisted to localStorage/sessionStorage.
let activeSandboxPresetId: DevBypassPresetId | null = null;

export interface TapSequenceResult {
  timestamps: number[];
  unlocked: boolean;
  remaining: number;
}

/**
 * Pure sliding-window tap detector for the hidden logo gesture.
 * Requires `requiredTaps` taps within `windowMs` to unlock.
 */
export function recordSecretTap(
  previousTimestamps: readonly number[],
  nowMs: number,
  requiredTaps = DEV_BYPASS_TAP_TARGET,
  windowMs = DEV_BYPASS_TAP_WINDOW_MS
): TapSequenceResult {
  const cutoff = nowMs - windowMs;
  const recent = previousTimestamps.filter((ts) => ts >= cutoff && ts <= nowMs);
  recent.push(nowMs);

  if (recent.length >= requiredTaps) {
    return {
      timestamps: [],
      unlocked: true,
      remaining: 0,
    };
  }

  return {
    timestamps: recent,
    unlocked: false,
    remaining: Math.max(0, requiredTaps - recent.length),
  };
}

export interface ShortcutKeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Pure keyboard shortcut matcher: Ctrl+Shift+D (Windows/Linux) or Cmd+Shift+D (macOS).
 */
export function isDevBypassShortcut(event: ShortcutKeyLike): boolean {
  const hasPrimaryModifier = event.ctrlKey || event.metaKey;
  if (!hasPrimaryModifier || !event.shiftKey || event.altKey) {
    return false;
  }
  return event.key.toLowerCase() === 'd';
}

export function getDevBypassPreset(id: DevBypassPresetId): DevBypassPreset {
  const found = DEV_BYPASS_PRESETS.find((preset) => preset.id === id);
  return found ?? DEV_BYPASS_PRESETS[0];
}

export function getDevBypassPresetByToken(token: string | null | undefined): DevBypassPreset | null {
  if (!token || !token.startsWith(DEV_BYPASS_TOKEN_PREFIX)) {
    return null;
  }
  return DEV_BYPASS_PRESETS.find((preset) => preset.token === token) ?? null;
}

export function isDevBypassToken(token: string | null | undefined): boolean {
  return getDevBypassPresetByToken(token) !== null;
}

/**
 * Arms the in-memory developer sandbox session and returns the preset token & profile.
 * Strictly isolated from Supabase Auth and Google Apps Script backends.
 */
export function activateDevBypass(presetId: DevBypassPresetId): {
  token: string;
  profile: UserProfile;
} {
  const preset = getDevBypassPreset(presetId);
  activeSandboxPresetId = preset.id;
  return {
    token: preset.token,
    profile: { ...preset.profile },
  };
}

export function clearDevBypass(): void {
  activeSandboxPresetId = null;
}

export function isAnyDevBypassActive(): boolean {
  return activeSandboxPresetId !== null;
}

/**
 * Verifies BOTH that the token is a valid sandbox token AND that the developer
 * explicitly armed the in-memory sandbox in the current runtime session.
 */
export function isDevBypassSessionActive(token: string | null | undefined): boolean {
  if (!activeSandboxPresetId || !token) {
    return false;
  }
  const preset = getDevBypassPresetByToken(token);
  return preset !== null && preset.id === activeSandboxPresetId;
}
