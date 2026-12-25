import { supabase } from './supabaseClient.ts';

export type SyiarRewardStatus =
  | 'RECORDED'
  | 'PENDING'
  | 'REQUESTED'
  | 'APPROVED'
  | 'PAID'
  | 'REJECTED';

export interface SyiarPayoutEventRecord {
  id: string;
  referrer_family_id?: string;
  referrer_family_name?: string;
  referral_code: string;
  event_type: 'SIGNUP' | 'LIFETIME_UPGRADE';
  reward_status: SyiarRewardStatus;
  reward_amount_idr: number;
  payout_channel: string | null;
  payout_destination: string | null;
  payout_account_name: string | null;
  payout_notes: string | null;
  payout_requested_by?: string | null;
  payout_requested_at: string | null;
  payout_verified_at: string | null;
  payout_reject_reason: string | null;
  has_hidden_payout_account?: boolean;
  created_at: string;
}

export interface SyiarPayoutAccountRow {
  event_id: string;
  payout_channel: string;
  payout_destination: string;
  payout_account_name: string;
  payout_notes: string | null;
}

export function mergeSyiarEventsWithPayoutAccounts(
  events: Array<
    Omit<
      SyiarPayoutEventRecord,
      'payout_channel' | 'payout_destination' | 'payout_account_name' | 'payout_notes' | 'has_hidden_payout_account'
    >
  >,
  accounts: SyiarPayoutAccountRow[]
): SyiarPayoutEventRecord[] {
  const byEventId = new Map<string, SyiarPayoutAccountRow>();
  for (const acc of accounts) {
    if (acc?.event_id) byEventId.set(acc.event_id, acc);
  }
  return events.map((ev) => {
    const acc = byEventId.get(ev.id);
    const hasSubmittedAccount = Boolean(
      ev.payout_requested_by ||
        ev.payout_requested_at ||
        ev.reward_status === 'REQUESTED' ||
        ev.reward_status === 'PAID' ||
        ev.reward_status === 'REJECTED'
    );
    return {
      ...ev,
      payout_channel: acc?.payout_channel ?? null,
      payout_destination: acc?.payout_destination ?? null,
      payout_account_name: acc?.payout_account_name ?? null,
      payout_notes: acc?.payout_notes ?? null,
      has_hidden_payout_account: Boolean(!acc && hasSubmittedAccount),
    };
  });
}

export interface SyiarPayoutSettings {
  manual_payout_enabled: boolean;
  status_note: string;
  updated_at: string | null;
}

const SANDBOX_PAYOUT_SETTINGS_KEY = 'sakuruma_sandbox_syiar_payout_settings_v315';
const SANDBOX_PAYOUT_EVENTS_KEY = 'sakuruma_sandbox_syiar_events_v315';

export const DEFAULT_DISABLED_PAYOUT_NOTE =
  'Pencairan manual apresiasi Syiar belum dibuka oleh pengelola. Saldo apresiasi Anda tetap tercatat aman.';

export const SYIAR_STATUS_META: Record<
  SyiarRewardStatus,
  { label: string; toneClass: string }
> = {
  RECORDED: { label: 'Tercatat', toneClass: 'bg-elevated text-muted' },
  PENDING: { label: 'Siap Diajukan', toneClass: 'bg-pastel-butter text-pastel-butter-ink' },
  REQUESTED: { label: 'Menunggu Verifikasi', toneClass: 'bg-pastel-sky text-pastel-sky-ink' },
  APPROVED: { label: 'Disetujui', toneClass: 'bg-pastel-sage text-pastel-sage-ink' },
  PAID: { label: 'Sudah Dicairkan', toneClass: 'bg-pastel-sage text-pastel-sage-ink' },
  REJECTED: { label: 'Perlu Perbaikan', toneClass: 'bg-expense-soft text-expense' },
};

/**
 * Validasi transisi status alur klaim & pencairan Syiar (TAHAP 5.2):
 * PENDING -> REQUESTED -> PAID / REJECTED (REJECTED boleh diajukan ulang ke REQUESTED).
 */
export function canUserRequestSyiarPayout(
  status: SyiarRewardStatus,
  manualPayoutEnabled: boolean
): boolean {
  if (!manualPayoutEnabled) return false;
  return status === 'PENDING' || status === 'REJECTED';
}

export function canAdminReviewSyiarPayout(status: SyiarRewardStatus): boolean {
  return status === 'REQUESTED' || status === 'PENDING' || status === 'APPROVED';
}

function readSandboxSettings(): SyiarPayoutSettings {
  if (typeof localStorage === 'undefined') {
    return { manual_payout_enabled: false, status_note: DEFAULT_DISABLED_PAYOUT_NOTE, updated_at: null };
  }
  try {
    const raw = localStorage.getItem(SANDBOX_PAYOUT_SETTINGS_KEY);
    if (!raw) {
      return { manual_payout_enabled: false, status_note: DEFAULT_DISABLED_PAYOUT_NOTE, updated_at: null };
    }
    const parsed = JSON.parse(raw) as Partial<SyiarPayoutSettings>;
    return {
      manual_payout_enabled: Boolean(parsed.manual_payout_enabled),
      status_note: parsed.status_note || DEFAULT_DISABLED_PAYOUT_NOTE,
      updated_at: parsed.updated_at || null,
    };
  } catch {
    return { manual_payout_enabled: false, status_note: DEFAULT_DISABLED_PAYOUT_NOTE, updated_at: null };
  }
}

function writeSandboxSettings(settings: SyiarPayoutSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SANDBOX_PAYOUT_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function readSandboxEvents(): SyiarPayoutEventRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SANDBOX_PAYOUT_EVENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as SyiarPayoutEventRecord[];
    }
  } catch {
    // ignore
  }
  // 1 contoh simulasi sandbox agar Super Admin & pengguna sandbox bisa langsung menguji alur klaim
  return [
    {
      id: 'sim_syiar_evt_1',
      referrer_family_id: 'fam_harmoni',
      referrer_family_name: 'Keluarga Harmoni (Sandbox)',
      referral_code: 'SYIAR-DEMO01',
      event_type: 'LIFETIME_UPGRADE',
      reward_status: 'PENDING',
      reward_amount_idr: 35000,
      payout_channel: null,
      payout_destination: null,
      payout_account_name: null,
      payout_notes: null,
      payout_requested_at: null,
      payout_verified_at: null,
      payout_reject_reason: null,
      created_at: new Date().toISOString(),
    },
  ];
}

function writeSandboxEvents(rows: SyiarPayoutEventRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SANDBOX_PAYOUT_EVENTS_KEY, JSON.stringify(rows));
  } catch {
    // ignore
  }
}

export async function fetchSyiarPayoutSettings(isSandbox = false): Promise<SyiarPayoutSettings> {
  if (isSandbox || !supabase) {
    return readSandboxSettings();
  }
  try {
    const { data, error } = await supabase.rpc('get_syiar_payout_settings');
    if (error || !data || typeof data !== 'object') {
      return {
        manual_payout_enabled: false,
        status_note: DEFAULT_DISABLED_PAYOUT_NOTE,
        updated_at: null,
      };
    }
    const row = data as Partial<SyiarPayoutSettings>;
    return {
      manual_payout_enabled: Boolean(row.manual_payout_enabled),
      status_note: row.status_note || DEFAULT_DISABLED_PAYOUT_NOTE,
      updated_at: row.updated_at || null,
    };
  } catch {
    return {
      manual_payout_enabled: false,
      status_note: DEFAULT_DISABLED_PAYOUT_NOTE,
      updated_at: null,
    };
  }
}

export async function fetchFamilySyiarPayoutEvents(
  familyId: string,
  isSandbox = false
): Promise<SyiarPayoutEventRecord[]> {
  if (isSandbox || !supabase || !familyId) {
    return readSandboxEvents();
  }
  try {
    const { data, error } = await supabase
      .from('referral_syiar_events')
      .select(
        'id, referrer_family_id, referral_code, event_type, reward_status, reward_amount_idr, payout_requested_by, payout_requested_at, payout_verified_at, payout_reject_reason, created_at'
      )
      .eq('referrer_family_id', familyId)
      .eq('event_type', 'LIFETIME_UPGRADE')
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) return [];
    const baseEvents = data as Array<
      Omit<
        SyiarPayoutEventRecord,
        'payout_channel' | 'payout_destination' | 'payout_account_name' | 'payout_notes' | 'has_hidden_payout_account'
      >
    >;
    if (baseEvents.length === 0) return [];

    // Rekening pencairan dipisahkan ke tabel syiar_payout_accounts (RLS: hanya pemohon & Super Admin).
    const eventIds = baseEvents.map((ev) => ev.id);
    const { data: accData } = await supabase
      .from('syiar_payout_accounts')
      .select('event_id, payout_channel, payout_destination, payout_account_name, payout_notes')
      .in('event_id', eventIds);

    const accounts = Array.isArray(accData) ? (accData as SyiarPayoutAccountRow[]) : [];
    return mergeSyiarEventsWithPayoutAccounts(baseEvents, accounts);
  } catch {
    return [];
  }
}

export async function requestSyiarPayout(params: {
  eventId: string;
  channel: string;
  destination: string;
  accountName: string;
  notes?: string;
  isSandbox?: boolean;
}): Promise<{ ok: boolean; message: string; status?: SyiarRewardStatus }> {
  const channel = params.channel.trim().slice(0, 40);
  const destination = params.destination.trim().slice(0, 60);
  const accountName = params.accountName.trim().slice(0, 80);
  const notes = (params.notes || '').trim().slice(0, 200);

  if (channel.length < 2 || destination.length < 5 || accountName.length < 2) {
    return {
      ok: false,
      message: 'Lengkapi nama bank/e-wallet, nomor tujuan, dan nama pemilik rekening terlebih dahulu.',
    };
  }

  if (params.isSandbox || !supabase) {
    const settings = readSandboxSettings();
    if (!settings.manual_payout_enabled) {
      return {
        ok: false,
        message: settings.status_note || DEFAULT_DISABLED_PAYOUT_NOTE,
      };
    }
    const rows = readSandboxEvents();
    const idx = rows.findIndex((r) => r.id === params.eventId);
    if (idx < 0) return { ok: false, message: 'Data apresiasi Syiar tidak ditemukan.' };
    if (!canUserRequestSyiarPayout(rows[idx].reward_status, true)) {
      return { ok: false, message: 'Status saat ini tidak dapat diajukan pencairan.' };
    }
    const nowIso = new Date().toISOString();
    rows[idx] = {
      ...rows[idx],
      reward_status: 'REQUESTED',
      payout_channel: channel,
      payout_destination: destination,
      payout_account_name: accountName,
      payout_notes: notes || null,
      payout_requested_at: nowIso,
      payout_reject_reason: null,
    };
    writeSandboxEvents(rows);
    return {
      ok: true,
      status: 'REQUESTED',
      message: 'Pengajuan pencairan Syiar tersimpan (Mode Sandbox).',
    };
  }

  try {
    const { data, error } = await supabase.rpc('request_syiar_payout', {
      p_event_id: params.eventId,
      p_channel: channel,
      p_destination: destination,
      p_account_name: accountName,
      p_notes: notes,
    });
    if (error) {
      return {
        ok: false,
        message: 'Layanan pengajuan pencairan belum aktif. Pastikan migrasi SQL v3.1.6 sudah dijalankan.',
      };
    }
    const res = data as { ok?: boolean; message?: string; reward_status?: SyiarRewardStatus };
    return {
      ok: Boolean(res?.ok),
      status: res?.reward_status,
      message: res?.message || (res?.ok ? 'Pengajuan pencairan berhasil dikirim.' : 'Gagal mengajukan pencairan.'),
    };
  } catch {
    return { ok: false, message: 'Koneksi terputus saat mengajukan pencairan Syiar.' };
  }
}

export async function adminSetSyiarPayoutEnabled(
  enabled: boolean,
  note = '',
  isSandbox = false
): Promise<{ ok: boolean; settings?: SyiarPayoutSettings; message: string }> {
  const cleanNote =
    note.trim() ||
    (enabled
      ? 'Pencairan manual apresiasi Syiar sedang aktif (diproses bertahap oleh pengelola).'
      : DEFAULT_DISABLED_PAYOUT_NOTE);

  if (isSandbox || !supabase) {
    const next: SyiarPayoutSettings = {
      manual_payout_enabled: enabled,
      status_note: cleanNote,
      updated_at: new Date().toISOString(),
    };
    writeSandboxSettings(next);
    return {
      ok: true,
      settings: next,
      message: enabled
        ? 'Pencairan manual Syiar diaktifkan (Sandbox).'
        : 'Pencairan manual Syiar dinonaktifkan (Sandbox).',
    };
  }

  try {
    const { data, error } = await supabase.rpc('admin_set_syiar_payout_enabled', {
      p_enabled: enabled,
      p_note: cleanNote,
    });
    if (error) {
      return { ok: false, message: error.message || 'Gagal memperbarui status pencairan Syiar.' };
    }
    const res = data as { ok?: boolean; manual_payout_enabled?: boolean; status_note?: string; message?: string };
    if (!res?.ok) {
      return { ok: false, message: res?.message || 'Akses ditolak.' };
    }
    return {
      ok: true,
      settings: {
        manual_payout_enabled: Boolean(res.manual_payout_enabled),
        status_note: res.status_note || cleanNote,
        updated_at: new Date().toISOString(),
      },
      message: enabled ? 'Pencairan manual Syiar kini AKTIF.' : 'Pencairan manual Syiar kini NONAKTIF.',
    };
  } catch {
    return { ok: false, message: 'Koneksi terputus saat menyimpan pengaturan pencairan.' };
  }
}

export async function adminListSyiarPayoutRequests(
  isSandbox = false
): Promise<{ ok: boolean; rows: SyiarPayoutEventRecord[]; error?: string }> {
  if (isSandbox || !supabase) {
    return { ok: true, rows: readSandboxEvents() };
  }
  try {
    const { data, error } = await supabase.rpc('admin_list_syiar_payout_requests');
    if (error) {
      return { ok: false, rows: [], error: error.message };
    }
    const res = data as { ok?: boolean; rows?: SyiarPayoutEventRecord[]; message?: string };
    if (!res?.ok) {
      return { ok: false, rows: [], error: res?.message || 'Akses ditolak.' };
    }
    return { ok: true, rows: Array.isArray(res.rows) ? res.rows : [] };
  } catch {
    return { ok: false, rows: [], error: 'Gagal memuat antrean pencairan Syiar.' };
  }
}

export async function adminReviewSyiarPayout(params: {
  eventId: string;
  decision: 'PAID' | 'REJECTED';
  notes?: string;
  isSandbox?: boolean;
}): Promise<{ ok: boolean; message: string; status?: SyiarRewardStatus }> {
  const notes = (params.notes || '').trim().slice(0, 240);
  if (params.isSandbox || !supabase) {
    const rows = readSandboxEvents();
    const idx = rows.findIndex((r) => r.id === params.eventId);
    if (idx < 0) return { ok: false, message: 'Data pengajuan tidak ditemukan.' };
    if (!canAdminReviewSyiarPayout(rows[idx].reward_status)) {
      return { ok: false, message: 'Status sudah final.' };
    }
    const nowIso = new Date().toISOString();
    rows[idx] = {
      ...rows[idx],
      reward_status: params.decision,
      payout_verified_at: nowIso,
      payout_reject_reason: params.decision === 'REJECTED' ? notes || 'Data rekening perlu diperiksa ulang.' : null,
      payout_notes: params.decision === 'PAID' && notes ? notes : rows[idx].payout_notes,
    };
    writeSandboxEvents(rows);
    return {
      ok: true,
      status: params.decision,
      message:
        params.decision === 'PAID'
          ? 'Pencairan Syiar ditandai LUNAS (Sandbox).'
          : 'Pengajuan pencairan Syiar ditolak agar bisa diperbaiki (Sandbox).',
    };
  }

  try {
    const { data, error } = await supabase.rpc('admin_review_syiar_payout', {
      p_event_id: params.eventId,
      p_decision: params.decision,
      p_notes: notes,
    });
    if (error) {
      return { ok: false, message: error.message || 'Gagal memproses verifikasi pencairan.' };
    }
    const res = data as { ok?: boolean; message?: string; reward_status?: SyiarRewardStatus };
    return {
      ok: Boolean(res?.ok),
      status: res?.reward_status,
      message: res?.message || 'Status pencairan diperbarui.',
    };
  } catch {
    return { ok: false, message: 'Koneksi terputus saat memverifikasi pencairan.' };
  }
}
