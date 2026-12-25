import type {
  GasAction,
  GasResponseEnvelope,
  ObligationKind,
  ObligationRecord,
} from '../types/contract.ts';
import { getCurrentMonthKey } from './format.ts';

export interface UnpaidObligationsSummary {
  unpaidTotal: number;
  unpaidInBudget: number;
  unpaidOutsideBudget: number;
  unpaidBills: number;
  unpaidGoalDeposits: number;
  unpaidSharing: number;
  paidTotal: number;
  unpaidCount: number;
  paidCount: number;
}

export interface SinkingFundPlanInput {
  title: string;
  targetAmount: number;
  savedAmount?: number;
  /** Tanggal target biaya tahunan, format YYYY-MM-DD (mis. 2028-06-15) */
  targetDateIso: string;
  /** Tanggal setor rutin tiap bulan (1..31), default tanggal dari targetDateIso */
  dueDay?: number;
  /** Tanggal acuan perhitungan (default hari ini) */
  referenceDate?: Date;
}

export interface SinkingFundPlanResult {
  title: string;
  targetAmount: number;
  savedAmount: number;
  remainingAmount: number;
  monthsRemaining: number;
  monthlyContribution: number;
  dueDay: number;
  targetDateIso: string;
  targetMonthKey: string;
}

export interface ObligationCalendarEvent {
  id: string;
  obligationId: string;
  dateIso: string;
  kind: 'OBLIGATION_BILL' | 'OBLIGATION_SHARING' | 'SINKING_FUND';
  title: string;
  subtitle: string;
  amount: number;
  isPaid: boolean;
  isSinkingFund: boolean;
}

const VALID_KINDS = new Set<ObligationKind>(['BILL', 'GOAL_DEPOSIT', 'SHARING']);

export function normalizeObligationKind(raw: unknown): ObligationKind {
  const up = String(raw || 'BILL').toUpperCase() as ObligationKind;
  return VALID_KINDS.has(up) ? up : 'BILL';
}

export function clampDueDay(raw: unknown, fallback = 1): number {
  const n = Math.round(Number(raw || fallback));
  if (!Number.isFinite(n)) return Math.min(31, Math.max(1, fallback));
  return Math.min(31, Math.max(1, n));
}

export function normalizeObligationRecord(
  raw: Partial<ObligationRecord> & { id?: string }
): ObligationRecord {
  const nowIso = new Date().toISOString();
  const monthKey =
    raw.month_key && /^\d{4}-\d{2}$/.test(raw.month_key)
      ? raw.month_key
      : getCurrentMonthKey();

  return {
    obligation_id: String(raw.obligation_id || raw.id || `obl_${Date.now()}`),
    kind: normalizeObligationKind(raw.kind),
    title: String(raw.title || 'Kewajiban Bulanan').trim().slice(0, 120) || 'Kewajiban Bulanan',
    amount: Math.max(0, Math.round(Number(raw.amount || 0))),
    due_day: clampDueDay(raw.due_day, 1),
    month_key: monthKey,
    is_paid: Boolean(raw.is_paid),
    paid_at: raw.is_paid ? raw.paid_at || nowIso : null,
    included_in_budget: raw.included_in_budget !== undefined ? Boolean(raw.included_in_budget) : true,
    goal_id: raw.goal_id ? String(raw.goal_id) : null,
    category_key: raw.category_key ? String(raw.category_key) : null,
    is_sinking_fund: Boolean(raw.is_sinking_fund),
    sinking_target_amount:
      raw.sinking_target_amount != null && Number.isFinite(Number(raw.sinking_target_amount))
        ? Math.max(0, Math.round(Number(raw.sinking_target_amount)))
        : null,
    sinking_target_date:
      raw.sinking_target_date && /^\d{4}-\d{2}-\d{2}/.test(String(raw.sinking_target_date))
        ? String(raw.sinking_target_date).slice(0, 10)
        : null,
    note: String(raw.note || '').trim().slice(0, 240),
    created_at: raw.created_at || nowIso,
    updated_at: raw.updated_at || nowIso,
  };
}

/**
 * Mengembalikan seluruh kewajiban yang berlaku pada `monthKey`:
 * - Item biasa (non-sinking) hanya cocok untuk `month_key` tersebut.
 * - Sinking fund tahunan juga otomatis muncul pada setiap bulan dari `month_key` mulainya
 *   hingga `sinking_target_date` (berdasarkan bulan) agar jadwal setoran selalu terhubung
 *   ke Uang Aman & Kalender Keluarga.
 */
export function filterObligationsForMonth(
  obligations: readonly ObligationRecord[],
  monthKey: string
): ObligationRecord[] {
  const cleanMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getCurrentMonthKey();
  const seenIds = new Set<string>();
  const direct = obligations.filter((o) => o.month_key === cleanMonth);
  for (const o of direct) seenIds.add(o.obligation_id);

  const recurringSinking: ObligationRecord[] = [];
  for (const o of obligations) {
    if (seenIds.has(o.obligation_id)) continue;
    if (!o.is_sinking_fund || !o.sinking_target_date) continue;
    const targetMonth = o.sinking_target_date.slice(0, 7);
    if (cleanMonth >= o.month_key && cleanMonth <= targetMonth) {
      recurringSinking.push({
        ...o,
        month_key: cleanMonth,
        // Untuk bulan mendatang selain bulan catatan aslinya, status default belum lunas
        is_paid: false,
        paid_at: null,
      });
    }
  }

  return [...direct, ...recurringSinking].sort((a, b) => a.due_day - b.due_day);
}

/**
 * Merangkum kewajiban bulan berjalan (tagihan + setoran target + pos berbagi)
 * untuk perhitungan Uang Aman yang jujur.
 */
export function summarizeUnpaidObligations(
  obligations: readonly ObligationRecord[],
  monthKey?: string
): UnpaidObligationsSummary {
  const scoped = monthKey ? filterObligationsForMonth(obligations, monthKey) : obligations;

  let unpaidTotal = 0;
  let unpaidInBudget = 0;
  let unpaidOutsideBudget = 0;
  let unpaidBills = 0;
  let unpaidGoalDeposits = 0;
  let unpaidSharing = 0;
  let paidTotal = 0;
  let unpaidCount = 0;
  let paidCount = 0;

  for (const item of scoped) {
    const amt = Math.max(0, Math.round(Number(item.amount || 0)));
    if (item.is_paid) {
      paidTotal += amt;
      paidCount += 1;
      continue;
    }
    unpaidTotal += amt;
    unpaidCount += 1;
    if (item.included_in_budget) {
      unpaidInBudget += amt;
    } else {
      unpaidOutsideBudget += amt;
    }
    if (item.kind === 'BILL') unpaidBills += amt;
    else if (item.kind === 'GOAL_DEPOSIT') unpaidGoalDeposits += amt;
    else if (item.kind === 'SHARING') unpaidSharing += amt;
  }

  return {
    unpaidTotal,
    unpaidInBudget,
    unpaidOutsideBudget,
    unpaidBills,
    unpaidGoalDeposits,
    unpaidSharing,
    paidTotal,
    unpaidCount,
    paidCount,
  };
}

/**
 * Kalkulator Sinking Fund otomatis untuk biaya tahunan / berkala.
 * Contoh: Target Rp 6.000.000 dalam 18 bulan -> Rp 333.333 / bulan.
 */
export function computeSinkingFundPlan(input: SinkingFundPlanInput): SinkingFundPlanResult {
  const targetAmount = Math.max(0, Math.round(Number(input.targetAmount || 0)));
  const savedAmount = Math.max(0, Math.round(Number(input.savedAmount || 0)));
  const remainingAmount = Math.max(0, targetAmount - savedAmount);

  const ref = input.referenceDate || new Date();
  const refYear = ref.getFullYear();
  const refMonth = ref.getMonth() + 1; // 1..12

  const match = String(input.targetDateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const targetYear = match ? Number(match[1]) : refYear + 1;
  const targetMonth = match ? Number(match[2]) : refMonth;
  const targetDay = match ? Number(match[3]) : Math.min(28, ref.getDate());

  const diffMonths = (targetYear - refYear) * 12 + (targetMonth - refMonth);
  const monthsRemaining = Math.max(1, diffMonths);
  const monthlyContribution = remainingAmount > 0 ? Math.round(remainingAmount / monthsRemaining) : 0;

  const targetMonthKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const targetDateIso = `${targetMonthKey}-${String(clampDueDay(targetDay, 1)).padStart(2, '0')}`;
  const dueDay = clampDueDay(input.dueDay ?? targetDay, 1);

  return {
    title: String(input.title || 'Dana Tahunan').trim().slice(0, 120) || 'Dana Tahunan',
    targetAmount,
    savedAmount,
    remainingAmount,
    monthsRemaining,
    monthlyContribution,
    dueDay,
    targetDateIso,
    targetMonthKey,
  };
}

/**
 * Menghasilkan daftar agenda kalender untuk seluruh kewajiban bulanan & setoran Sinking Fund
 * agar tampil otomatis di Kalender Keluarga (CalendarHubPage).
 */
export function buildObligationCalendarEvents(
  obligations: readonly ObligationRecord[],
  monthKey: string
): ObligationCalendarEvent[] {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const daysInMonth = new Date(year, month, 0).getDate();

  const scoped = filterObligationsForMonth(obligations, monthKey);
  return scoped.map((o) => {
    const day = Math.min(daysInMonth, Math.max(1, o.due_day));
    const dateIso = `${monthKey}-${String(day).padStart(2, '0')}`;
    const isSinking = Boolean(o.is_sinking_fund);
    const kind: ObligationCalendarEvent['kind'] = isSinking
      ? 'SINKING_FUND'
      : o.kind === 'SHARING'
        ? 'OBLIGATION_SHARING'
        : 'OBLIGATION_BILL';

    const statusLabel = o.is_paid ? 'Lunas' : 'Belum dibayar';
    let subtitle = `${statusLabel} · Jatuh tempo tgl ${day}`;
    if (isSinking && o.sinking_target_date) {
      subtitle = `Sinking Fund · ${statusLabel} · Target ${o.sinking_target_date}`;
    } else if (o.kind === 'SHARING') {
      subtitle = `Pos Berbagi · ${statusLabel} · Tgl ${day}`;
    } else if (o.kind === 'GOAL_DEPOSIT') {
      subtitle = `Setoran Target · ${statusLabel} · Tgl ${day}`;
    } else {
      subtitle = `Tagihan · ${statusLabel} · Tgl ${day}`;
    }

    return {
      id: `obl_${o.obligation_id}_${monthKey}`,
      obligationId: o.obligation_id,
      dateIso,
      kind,
      title: o.title,
      subtitle,
      amount: o.amount,
      isPaid: o.is_paid,
      isSinkingFund: isSinking,
    };
  });
}

// ============================================================================
// Penyimpanan Lokal / Simulasi (Dev Sandbox & fallback ramah bila migrasi belum jalan)
// ============================================================================

const LOCAL_OBLIGATION_PREFIX = 'sakuruma_obligations_v21:';
const memoryObligationStore = new Map<string, ObligationRecord[]>();

function readLocalObligations(scopeKey: string): ObligationRecord[] {
  const mem = memoryObligationStore.get(scopeKey);
  if (mem) return mem;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_OBLIGATION_PREFIX + scopeKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((r) => normalizeObligationRecord(r));
          memoryObligationStore.set(scopeKey, normalized);
          return normalized;
        }
      }
    } catch {
      // Abaikan error storage
    }
  }
  return [];
}

function writeLocalObligations(scopeKey: string, list: ObligationRecord[]): void {
  memoryObligationStore.set(scopeKey, list);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_OBLIGATION_PREFIX + scopeKey, JSON.stringify(list));
    } catch {
      // Abaikan quota localStorage
    }
  }
}

export function clearLocalObligationsForTests(scopeKey: string): void {
  memoryObligationStore.delete(scopeKey);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(LOCAL_OBLIGATION_PREFIX + scopeKey);
    } catch {
      // ignore
    }
  }
}

export function handleLocalObligationAction<TData = unknown>(
  scopeKey: string,
  action: GasAction,
  payload: Record<string, unknown> = {}
): GasResponseEnvelope<TData> {
  const ok = <T>(data: T, message = 'OK'): GasResponseEnvelope<T> => ({
    status: 'success',
    code: 'OK',
    message,
    data,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '3.1.3-local' },
  });
  const fail = (code: string, message: string): GasResponseEnvelope<TData> => ({
    status: 'error',
    code,
    message,
    data: null,
  });

  const current = readLocalObligations(scopeKey);

  if (action === 'obligation.list') {
    const monthKey = String(payload.month_key || getCurrentMonthKey());
    const obligations = filterObligationsForMonth(current, monthKey);
    return ok({ obligations, month_key: monthKey } as unknown as TData);
  }

  if (action === 'obligation.upsert') {
    const title = String(payload.title || '').trim();
    const amount = Math.max(0, Math.round(Number(payload.amount || 0)));
    if (!title) return fail('ERR_VALIDATION', 'Nama tagihan/setoran wajib diisi.');
    if (amount <= 0) return fail('ERR_VALIDATION', 'Nominal kewajiban harus lebih dari Rp 0.');

    const nowIso = new Date().toISOString();
    const existingId = payload.obligation_id ? String(payload.obligation_id).trim() : '';
    const existingIdx = existingId
      ? current.findIndex((o) => o.obligation_id === existingId)
      : -1;
    const prev = existingIdx >= 0 ? current[existingIdx] : null;

    const record = normalizeObligationRecord({
      obligation_id: prev?.obligation_id || existingId || `obl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: normalizeObligationKind(payload.kind ?? prev?.kind),
      title,
      amount,
      due_day: clampDueDay(payload.due_day ?? prev?.due_day, 1),
      month_key: String(payload.month_key || prev?.month_key || getCurrentMonthKey()),
      is_paid: payload.is_paid !== undefined ? Boolean(payload.is_paid) : Boolean(prev?.is_paid),
      paid_at:
        payload.is_paid !== undefined
          ? Boolean(payload.is_paid)
            ? nowIso
            : null
          : prev?.paid_at || null,
      included_in_budget:
        payload.included_in_budget !== undefined
          ? Boolean(payload.included_in_budget)
          : prev?.included_in_budget ?? true,
      goal_id: payload.goal_id !== undefined ? (payload.goal_id ? String(payload.goal_id) : null) : prev?.goal_id ?? null,
      category_key:
        payload.category_key !== undefined
          ? payload.category_key
            ? String(payload.category_key)
            : null
          : prev?.category_key ?? null,
      is_sinking_fund:
        payload.is_sinking_fund !== undefined ? Boolean(payload.is_sinking_fund) : Boolean(prev?.is_sinking_fund),
      sinking_target_amount:
        payload.sinking_target_amount !== undefined
          ? payload.sinking_target_amount != null
            ? Number(payload.sinking_target_amount)
            : null
          : prev?.sinking_target_amount ?? null,
      sinking_target_date:
        payload.sinking_target_date !== undefined
          ? payload.sinking_target_date
            ? String(payload.sinking_target_date)
            : null
          : prev?.sinking_target_date ?? null,
      note: payload.note !== undefined ? String(payload.note) : prev?.note || '',
      created_at: prev?.created_at || nowIso,
      updated_at: nowIso,
    });

    const next = [...current];
    if (existingIdx >= 0) next[existingIdx] = record;
    else next.push(record);
    writeLocalObligations(scopeKey, next);
    return ok({ obligation: record } as unknown as TData, 'Kewajiban bulanan tersimpan.');
  }

  if (action === 'obligation.toggle_paid') {
    const id = String(payload.obligation_id || '').trim();
    const idx = current.findIndex((o) => o.obligation_id === id);
    if (idx < 0) return fail('ERR_NOT_FOUND', 'Kewajiban tidak ditemukan.');
    const nextPaid = payload.is_paid !== undefined ? Boolean(payload.is_paid) : !current[idx].is_paid;
    const nowIso = new Date().toISOString();
    const updated: ObligationRecord = {
      ...current[idx],
      is_paid: nextPaid,
      paid_at: nextPaid ? nowIso : null,
      updated_at: nowIso,
    };
    const next = [...current];
    next[idx] = updated;
    writeLocalObligations(scopeKey, next);
    return ok({ obligation: updated } as unknown as TData, nextPaid ? 'Ditandai lunas.' : 'Status lunas dibatalkan.');
  }

  if (action === 'obligation.delete') {
    const id = String(payload.obligation_id || '').trim();
    const next = current.filter((o) => o.obligation_id !== id);
    writeLocalObligations(scopeKey, next);
    return ok({ obligation_id: id, deleted: true } as unknown as TData, 'Kewajiban dihapus.');
  }

  return fail('ERR_UNKNOWN_ACTION', `Action tidak dikenal: ${action}`);
}
