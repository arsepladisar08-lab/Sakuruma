import type { GasAction, GasResponseEnvelope, ObligationRecord } from '../types/contract.ts';
import { getCurrentMonthKey } from './format.ts';
import {
  clampDueDay,
  filterObligationsForMonth,
  handleLocalObligationAction,
  normalizeObligationKind,
  normalizeObligationRecord,
} from './obligationsAndSinkingFund.ts';
import { supabase } from './supabaseClient.ts';

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = `${err.code || ''} ${err.message || ''}`.toLowerCase();
  return msg.includes('42p01') || msg.includes('pgrst205') || msg.includes('trial_obligations');
}

function mapRawTrialObligation(row: Record<string, unknown>): ObligationRecord {
  return normalizeObligationRecord({
    obligation_id: String(row.id || ''),
    kind: normalizeObligationKind(row.kind),
    title: String(row.title || ''),
    amount: Number(row.amount || 0),
    due_day: clampDueDay(row.due_day, 1),
    month_key: String(row.month_key || getCurrentMonthKey()),
    is_paid: Boolean(row.is_paid),
    paid_at: row.paid_at ? String(row.paid_at) : null,
    included_in_budget: row.included_in_budget !== undefined ? Boolean(row.included_in_budget) : true,
    goal_id: row.goal_id ? String(row.goal_id) : null,
    category_key: row.category_key ? String(row.category_key) : null,
    is_sinking_fund: Boolean(row.is_sinking_fund),
    sinking_target_amount:
      row.sinking_target_amount != null ? Number(row.sinking_target_amount) : null,
    sinking_target_date: row.sinking_target_date ? String(row.sinking_target_date) : null,
    note: String(row.note || ''),
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  });
}

function ok<T>(data: T, message = 'OK'): GasResponseEnvelope<T> {
  return {
    status: 'success',
    code: 'OK',
    message,
    data,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '3.1.3-trial' },
  };
}

function err<T>(code: string, message: string): GasResponseEnvelope<T> {
  return {
    status: 'error',
    code,
    message,
    data: null,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '3.1.3-trial' },
  };
}

/**
 * Handler modular mode Trial (Supabase `public.trial_obligations`) untuk:
 * - obligation.list
 * - obligation.upsert
 * - obligation.toggle_paid
 * - obligation.delete
 * Jika tabel v3.1.3 belum dijalankan di Supabase, otomatis jatuh mulus ke cache lokal
 * agar aplikasi tetap berfungsi tanpa crash.
 */
export async function handleTrialObligationAction<TData = unknown>(
  familyId: string,
  userId: string,
  action: GasAction,
  payload: Record<string, unknown> = {},
  familyRole?: string | null
): Promise<GasResponseEnvelope<TData>> {
  const localScope = `trial_${familyId}`;
  const isChild = String(familyRole || '').trim().toUpperCase() === 'ANAK';

  if (
    isChild &&
    (action === 'obligation.upsert' ||
      action === 'obligation.toggle_paid' ||
      action === 'obligation.delete')
  ) {
    return err(
      'FORBIDDEN',
      'Akun Mode Anak tidak dapat menambah, mengubah, atau menghapus tagihan & kewajiban keluarga.'
    );
  }

  if (action === 'obligation.list') {
    const monthKey = String(payload.month_key || getCurrentMonthKey());
    const { data, error } = await supabase
      .from('trial_obligations')
      .select('*')
      .eq('family_id', familyId)
      .order('due_day', { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        return handleLocalObligationAction<TData>(localScope, action, payload);
      }
      return err('ERR_DB', error.message || 'Gagal memuat daftar kewajiban bulanan.');
    }

    const mapped = (data || []).map((r) => mapRawTrialObligation(r as Record<string, unknown>));
    const scoped = filterObligationsForMonth(mapped, monthKey);
    return ok({ obligations: scoped, month_key: monthKey } as unknown as TData);
  }

  if (action === 'obligation.upsert') {
    const title = String(payload.title || '').trim();
    const amount = Math.max(0, Math.round(Number(payload.amount || 0)));
    if (!title) return err('ERR_VALIDATION', 'Nama tagihan/setoran wajib diisi.');
    if (amount <= 0) return err('ERR_VALIDATION', 'Nominal kewajiban harus lebih dari Rp 0.');

    const nowIso = new Date().toISOString();
    const id =
      payload.obligation_id && String(payload.obligation_id).trim()
        ? String(payload.obligation_id).trim()
        : `obl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const isPaid = Boolean(payload.is_paid);
    const monthKey =
      payload.month_key && /^\d{4}-\d{2}$/.test(String(payload.month_key))
        ? String(payload.month_key)
        : getCurrentMonthKey();

    const rowPayload = {
      id,
      family_id: familyId,
      user_id: userId,
      kind: normalizeObligationKind(payload.kind),
      title: title.slice(0, 120),
      amount,
      due_day: clampDueDay(payload.due_day, 1),
      month_key: monthKey,
      is_paid: isPaid,
      paid_at: isPaid ? nowIso : null,
      included_in_budget:
        payload.included_in_budget !== undefined ? Boolean(payload.included_in_budget) : true,
      goal_id: payload.goal_id ? String(payload.goal_id) : null,
      category_key: payload.category_key ? String(payload.category_key) : null,
      is_sinking_fund: Boolean(payload.is_sinking_fund),
      sinking_target_amount:
        payload.sinking_target_amount != null
          ? Math.max(0, Math.round(Number(payload.sinking_target_amount)))
          : null,
      sinking_target_date:
        payload.sinking_target_date && /^\d{4}-\d{2}-\d{2}/.test(String(payload.sinking_target_date))
          ? String(payload.sinking_target_date).slice(0, 10)
          : null,
      note: String(payload.note || '').trim().slice(0, 240),
      updated_at: nowIso,
    };

    const { data, error } = await supabase
      .from('trial_obligations')
      .upsert(rowPayload, { onConflict: 'id' })
      .select('*')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return handleLocalObligationAction<TData>(localScope, action, payload);
      }
      return err('ERR_DB', error.message || 'Gagal menyimpan kewajiban bulanan.');
    }

    return ok(
      { obligation: mapRawTrialObligation(data as Record<string, unknown>) } as unknown as TData,
      'Kewajiban bulanan tersimpan.'
    );
  }

  if (action === 'obligation.toggle_paid') {
    const id = String(payload.obligation_id || '').trim();
    if (!id) return err('ERR_VALIDATION', 'ID kewajiban wajib diisi.');
    const nextPaid = Boolean(payload.is_paid);
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from('trial_obligations')
      .update({
        is_paid: nextPaid,
        paid_at: nextPaid ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .eq('family_id', familyId)
      .select('*')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return handleLocalObligationAction<TData>(localScope, action, payload);
      }
      return err('ERR_DB', error.message || 'Gagal memperbarui status lunas.');
    }

    return ok(
      { obligation: mapRawTrialObligation(data as Record<string, unknown>) } as unknown as TData,
      nextPaid ? 'Ditandai lunas.' : 'Status lunas dibatalkan.'
    );
  }

  if (action === 'obligation.delete') {
    const id = String(payload.obligation_id || '').trim();
    if (!id) return err('ERR_VALIDATION', 'ID kewajiban wajib diisi.');

    const { error } = await supabase
      .from('trial_obligations')
      .delete()
      .eq('id', id)
      .eq('family_id', familyId);

    if (error) {
      if (isMissingTableError(error)) {
        return handleLocalObligationAction<TData>(localScope, action, payload);
      }
      return err('ERR_DB', error.message || 'Gagal menghapus kewajiban.');
    }

    return ok({ obligation_id: id, deleted: true } as unknown as TData, 'Kewajiban dihapus.');
  }

  return err('ERR_UNSUPPORTED', `Aksi kewajiban tidak dikenal: ${action}`);
}
