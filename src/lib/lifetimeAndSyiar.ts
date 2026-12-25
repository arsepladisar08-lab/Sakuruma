import { supabase } from './supabaseClient.ts';
import { sanitizeFormulaCell } from './securitySanitizer.ts';

export type LicenseTier = 'FREE' | 'LIFETIME_SERUMAH' | 'LIFETIME_FOUNDER';
export type LicenseCodeStatus = 'AVAILABLE' | 'REDEEMED' | 'REVOKED';

export interface LicenseCodeRecord {
  code: string;
  tier: 'LIFETIME_SERUMAH' | 'LIFETIME_FOUNDER';
  max_members: number;
  status: LicenseCodeStatus;
  redeemed_by_family_id: string | null;
  redeemed_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface FamilyLicenseAndSyiarInfo {
  license_tier: LicenseTier;
  license_activated_at: string | null;
  family_created_at?: string | null;
  referral_code: string | null;
  referred_by_code: string | null;
  total_signups_helped: number;
  total_lifetime_referrals: number;
  total_appreciation_idr: number;
}

export interface SyiarBadgeTier {
  title: string;
  subtitle: string;
  nextMilestone: number;
}

const PENDING_REF_STORAGE_KEY = 'sakuruma_pending_ref_v3';
const SANDBOX_LICENSES_KEY = 'sakuruma_sandbox_licenses_v3';
const DEFAULT_LYNK_LIFETIME_URL = 'https://lynk.id/levelupmedia';
const SAFE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getLifetimeCheckoutUrl(): string {
  const envUrl = (
    (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_LYNK_LIFETIME_URL : '') || ''
  ).trim();
  return envUrl || DEFAULT_LYNK_LIFETIME_URL;
}

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 24) return null;
  return cleaned;
}

export function normalizeLicenseCode(raw: string | null | undefined): string {
  return (raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function isValidLicenseCodeFormat(raw: string): boolean {
  const clean = normalizeLicenseCode(raw);
  return clean.length >= 8 && clean.length <= 32;
}

function randomChunk(len: number): string {
  const bytes = new Uint8Array(len);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += SAFE_CODE_ALPHABET[bytes[i] % SAFE_CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Menghasilkan daftar kode lisensi Lifetime unik (tanpa karakter ambigu 0/O/1/I)
 * dalam format SKRM-LIFE-XXXX-XXXX, dibatasi aman 1..100 per batch.
 */
export function generateBulkLicenseCodeStrings(
  count: number,
  prefix = 'SKRM-LIFE'
): string[] {
  const clamped = Math.max(1, Math.min(100, Math.floor(Number(count) || 1)));
  const cleanPrefix = (prefix || 'SKRM-LIFE').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'SKRM-LIFE';
  const set = new Set<string>();
  let guard = 0;
  while (set.size < clamped && guard < clamped * 20) {
    guard += 1;
    set.add(`${cleanPrefix}-${randomChunk(4)}-${randomChunk(4)}`);
  }
  return Array.from(set);
}

/**
 * Mengekspor daftar kode lisensi sebagai CSV UTF-8 BOM yang aman dari CSV Formula Injection.
 */
export function formatLicenseCodesAsCsv(rows: LicenseCodeRecord[]): string {
  const headers = ['Kode Lisensi', 'Tier', 'Maks Anggota', 'Status', 'Catatan Batch', 'Dibuat Pada', 'Diaktifkan Pada'];
  const escapeCsv = (val: unknown): string => {
    const safe = sanitizeFormulaCell(String(val ?? ''));
    if (/[",\n\r]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.code,
        r.tier,
        String(r.max_members),
        r.status,
        r.notes || '',
        r.created_at,
        r.redeemed_at || '',
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

function readSandboxLicenses(): LicenseCodeRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SANDBOX_LICENSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LicenseCodeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeSandboxLicenses(rows: LicenseCodeRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SANDBOX_LICENSES_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota
  }
}

export async function listLifetimeLicenseCodes(
  isSandbox = false
): Promise<{ ok: boolean; rows: LicenseCodeRecord[]; error?: string }> {
  if (isSandbox || !supabase) {
    return { ok: true, rows: readSandboxLicenses() };
  }
  try {
    const { data, error } = await supabase
      .from('lifetime_license_codes')
      .select('code, tier, max_members, status, redeemed_by_family_id, redeemed_at, notes, created_at')
      .order('created_at', { ascending: false })
      .limit(250);

    if (error) {
      return { ok: false, rows: [], error: error.message };
    }
    return { ok: true, rows: (data || []) as LicenseCodeRecord[] };
  } catch {
    return { ok: false, rows: [], error: 'Gagal memuat daftar kode lisensi.' };
  }
}

export async function createBulkLifetimeLicenseCodes(params: {
  count: number;
  tier: 'LIFETIME_SERUMAH' | 'LIFETIME_FOUNDER';
  maxMembers: number;
  notes?: string;
  isSandbox?: boolean;
}): Promise<{ ok: boolean; created: LicenseCodeRecord[]; error?: string }> {
  const prefix = params.tier === 'LIFETIME_FOUNDER' ? 'SKRM-FNDR' : 'SKRM-LIFE';
  const codes = generateBulkLicenseCodeStrings(params.count, prefix);
  const maxMembers = Math.max(1, Math.min(20, Math.floor(Number(params.maxMembers) || 5)));
  const cleanNotes = (params.notes || '').trim() || null;
  const now = new Date().toISOString();

  const records: LicenseCodeRecord[] = codes.map((code) => ({
    code,
    tier: params.tier,
    max_members: maxMembers,
    status: 'AVAILABLE',
    redeemed_by_family_id: null,
    redeemed_at: null,
    notes: cleanNotes,
    created_at: now,
  }));

  if (params.isSandbox || !supabase) {
    const existing = readSandboxLicenses();
    const merged = [...records, ...existing];
    writeSandboxLicenses(merged);
    return { ok: true, created: records };
  }

  try {
    const payload = records.map((r) => ({
      code: r.code,
      tier: r.tier,
      max_members: r.max_members,
      status: 'AVAILABLE',
      notes: r.notes,
    }));

    const { data, error } = await supabase
      .from('lifetime_license_codes')
      .insert(payload)
      .select('code, tier, max_members, status, redeemed_by_family_id, redeemed_at, notes, created_at');

    if (error) {
      return { ok: false, created: [], error: error.message };
    }
    return { ok: true, created: (data || records) as LicenseCodeRecord[] };
  } catch {
    return { ok: false, created: [], error: 'Koneksi terputus saat membuat kode lisensi.' };
  }
}

export async function revokeLifetimeLicenseCode(
  code: string,
  isSandbox = false
): Promise<{ ok: boolean; error?: string }> {
  const clean = normalizeLicenseCode(code);
  if (isSandbox || !supabase) {
    const next = readSandboxLicenses().map((r) =>
      r.code === clean && r.status === 'AVAILABLE' ? { ...r, status: 'REVOKED' as const } : r
    );
    writeSandboxLicenses(next);
    return { ok: true };
  }

  try {
    const { error } = await supabase
      .from('lifetime_license_codes')
      .update({ status: 'REVOKED' })
      .eq('code', clean)
      .eq('status', 'AVAILABLE');

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal mencabut kode lisensi.' };
  }
}

export function extractReferralCodeFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    return normalizeReferralCode(params.get('ref') || params.get('syiar'));
  } catch {
    return null;
  }
}

export function captureReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const found = extractReferralCodeFromSearch(window.location.search);
  if (found) {
    try {
      localStorage.setItem(PENDING_REF_STORAGE_KEY, found);
    } catch {
      // ignore storage errors
    }
    return found;
  }
  return getPendingReferralCode();
}

export function getPendingReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeReferralCode(localStorage.getItem(PENDING_REF_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_REF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function buildSyiarShareUrl(referralCode: string, origin?: string): string {
  const base = (
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://sakuruma.levelupmedia.workers.dev')
  ).replace(/\/+$/, '');
  return `${base}/?ref=${encodeURIComponent(referralCode)}`;
}

export function buildWhatsAppSyiarUrl(referralCode: string, senderName?: string): string {
  const link = buildSyiarShareUrl(referralCode);
  const by = senderName ? ` dari ${senderName}` : '';
  const text = [
    `Assalamu'alaikum! Aku lagi pakai Sakuruma buat merapikan keuangan pribadi & rumah tangga—ringan, tenang, dan data transaksinya tersimpan di Google Drive sendiri.`,
    ``,
    `Bisa mulai gratis selamanya lewat tautan ini${by}:`,
    link,
    ``,
    `Semoga jadi wasilah rezeki yang makin tertata dan berkah ya.`,
  ].join('\n');
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function getSyiarBadgeTier(totalHelped: number): SyiarBadgeTier {
  if (totalHelped >= 10) {
    return {
      title: 'Duta Serumah',
      subtitle: 'Telah menginspirasi 10+ keluarga menata keuangan dengan tenang.',
      nextMilestone: 25,
    };
  }
  if (totalHelped >= 3) {
    return {
      title: 'Penggerak Kebaikan',
      subtitle: 'Tiga keluarga atau lebih mulai merapikan rezeki berkat berbagimu.',
      nextMilestone: 10,
    };
  }
  return {
    title: 'Sahabat Berbagi',
    subtitle: 'Bagikan tautan Syiar ke teman atau pasangan muda yang membutuhkan.',
    nextMilestone: 3,
  };
}

export async function fetchFamilyLicenseAndSyiar(
  familyId: string
): Promise<FamilyLicenseAndSyiarInfo> {
  const fallback: FamilyLicenseAndSyiarInfo = {
    license_tier: 'FREE',
    license_activated_at: null,
    family_created_at: null,
    referral_code: null,
    referred_by_code: null,
    total_signups_helped: 0,
    total_lifetime_referrals: 0,
    total_appreciation_idr: 0,
  };

  if (!supabase || !familyId) return fallback;

  try {
    const [{ data: fam }, { data: ensuredCode }, { data: events }] = await Promise.all([
      supabase
        .from('families')
        .select('license_tier, license_activated_at, created_at, referral_code, referred_by_code')
        .eq('id', familyId)
        .maybeSingle(),
      supabase.rpc('ensure_family_referral_code'),
      supabase
        .from('referral_syiar_events')
        .select('event_type, reward_amount_idr')
        .eq('referrer_family_id', familyId),
    ]);

    const tierRaw = (fam?.license_tier || 'FREE') as LicenseTier;
    const rows = Array.isArray(events) ? events : [];
    const totalSignups = rows.filter((r) => r.event_type === 'SIGNUP').length;
    const totalLifetime = rows.filter((r) => r.event_type === 'LIFETIME_UPGRADE').length;
    const totalIdr = rows.reduce((acc, r) => acc + Number(r.reward_amount_idr || 0), 0);

    return {
      license_tier: tierRaw,
      license_activated_at: fam?.license_activated_at || null,
      family_created_at: fam?.created_at || null,
      referral_code: (typeof ensuredCode === 'string' && ensuredCode) || fam?.referral_code || null,
      referred_by_code: fam?.referred_by_code || null,
      total_signups_helped: totalSignups,
      total_lifetime_referrals: totalLifetime,
      total_appreciation_idr: totalIdr,
    };
  } catch {
    return fallback;
  }
}

export async function applyPendingReferralAttribution(): Promise<void> {
  const pending = getPendingReferralCode();
  if (!pending || !supabase) return;
  try {
    const { data, error } = await supabase.rpc('record_referral_attribution', {
      p_ref_code: pending,
    });
    if (!error && data && (data.ok || data.reason === 'SELF_REFERRAL_BLOCKED')) {
      clearPendingReferralCode();
    }
  } catch {
    // non-fatal
  }
}

export async function redeemLifetimeLicenseCode(
  rawCode: string
): Promise<{ ok: boolean; message: string; licenseTier?: LicenseTier }> {
  const clean = normalizeLicenseCode(rawCode);
  if (!isValidLicenseCodeFormat(clean)) {
    return {
      ok: false,
      message: 'Format kode lisensi minimal 8 karakter (contoh: SKRM-LIFE-XXXX-XXXX).',
    };
  }
  if (!supabase) {
    return {
      ok: false,
      message: 'Aktivasi kode lisensi membutuhkan koneksi akun Supabase aktif.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('redeem_lifetime_license', {
      p_code: clean,
    });
    if (error) {
      return {
        ok: false,
        message: 'Server aktivasi belum siap. Pastikan migrasi SQL v3.0 sudah dijalankan.',
      };
    }
    if (data && data.ok) {
      return {
        ok: true,
        message:
          data.message ||
          'Alhamdulillah! Akses Sakuruma Serumah Lifetime telah aktif selamanya untuk keluarga Anda.',
        licenseTier: (data.license_tier as LicenseTier) || 'LIFETIME_SERUMAH',
      };
    }
    return {
      ok: false,
      message: (data && data.message) || 'Kode lisensi tidak valid atau sudah digunakan.',
    };
  } catch {
    return {
      ok: false,
      message: 'Koneksi terputus saat memverifikasi kode lisensi. Coba lagi sebentar.',
    };
  }
}

export {
  SYIAR_STATUS_META,
  DEFAULT_DISABLED_PAYOUT_NOTE,
  canUserRequestSyiarPayout,
  canAdminReviewSyiarPayout,
  fetchSyiarPayoutSettings,
  fetchFamilySyiarPayoutEvents,
  requestSyiarPayout,
  adminSetSyiarPayoutEnabled,
  adminListSyiarPayoutRequests,
  adminReviewSyiarPayout,
  type SyiarRewardStatus,
  type SyiarPayoutEventRecord,
  type SyiarPayoutSettings,
} from './syiarPayout.ts';
