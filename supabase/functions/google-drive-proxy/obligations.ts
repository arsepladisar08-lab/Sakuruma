// Modular Google Sheets handler for `OBLIGATIONS` tab (TAHAP 2.1 & 2.3)
// Keeps google-drive-proxy/index.ts lean while providing full parity for:
//   obligation.list, obligation.upsert, obligation.toggle_paid, obligation.delete

import { sanitizeSheetCell } from '../_shared/crypto.ts';

export interface SheetIoDeps {
  accessToken: string;
  spreadsheetId: string;
  isChild?: boolean;
  familyRole?: string;
  readSheet: (accessToken: string, spreadsheetId: string, range: string, bypassCache?: boolean) => Promise<Record<string, string>[]>;
  appendRow: (accessToken: string, spreadsheetId: string, range: string, row: unknown[]) => Promise<void>;
  updateRange: (accessToken: string, spreadsheetId: string, range: string, values: unknown[][]) => Promise<void>;
  sheetsApi: (accessToken: string, url: string, init?: RequestInit) => Promise<Record<string, unknown>>;
  okEnv: (data: unknown, code?: string, message?: string) => Response;
  errEnv: (code: string, message: string, status?: number) => Response;
}

const OBLIGATIONS_HEADER = [
  'obligation_id',
  'kind',
  'title',
  'amount',
  'due_day',
  'month_key',
  'is_paid',
  'paid_at',
  'included_in_budget',
  'goal_id',
  'category_key',
  'is_sinking_fund',
  'sinking_target_amount',
  'sinking_target_date',
  'note',
  'is_deleted',
  'created_at',
  'updated_at',
];

const OBLIGATIONS_RANGE = 'OBLIGATIONS!A:R';

async function readOrInitObligations(deps: SheetIoDeps): Promise<Record<string, string>[]> {
  try {
    return await deps.readSheet(deps.accessToken, deps.spreadsheetId, OBLIGATIONS_RANGE);
  } catch {
    try {
      await deps.sheetsApi(
        deps.accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${deps.spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: 'OBLIGATIONS' } } }],
          }),
        }
      );
      await deps.updateRange(deps.accessToken, deps.spreadsheetId, 'OBLIGATIONS!A1:R1', [OBLIGATIONS_HEADER]);
    } catch {
      // Abaikan jika tab sudah dibuat request paralel lain
    }
    try {
      return await deps.readSheet(deps.accessToken, deps.spreadsheetId, OBLIGATIONS_RANGE, true);
    } catch {
      return [];
    }
  }
}

function parseBool(val: unknown, fallback = false): boolean {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return fallback;
}

function rowToObligation(r: Record<string, string>) {
  const kindRaw = String(r.kind || 'BILL').toUpperCase();
  const kind = kindRaw === 'GOAL_DEPOSIT' || kindRaw === 'SHARING' ? kindRaw : 'BILL';
  const amount = Math.max(0, Math.round(Number(String(r.amount || '0').replace(/[^0-9-]/g, '')) || 0));
  const dueDay = Math.min(31, Math.max(1, Math.round(Number(r.due_day || 1) || 1)));
  const isPaid = parseBool(r.is_paid, false);
  const sinkingTargetRaw = String(r.sinking_target_amount || '').trim();
  const sinkingTargetAmt = sinkingTargetRaw
    ? Math.max(0, Math.round(Number(sinkingTargetRaw.replace(/[^0-9-]/g, '')) || 0))
    : null;

  return {
    obligation_id: String(r.obligation_id || ''),
    kind,
    title: String(r.title || 'Kewajiban Bulanan'),
    amount,
    due_day: dueDay,
    month_key: String(r.month_key || new Date().toISOString().slice(0, 7)),
    is_paid: isPaid,
    paid_at: isPaid && r.paid_at ? String(r.paid_at) : null,
    included_in_budget: parseBool(r.included_in_budget, true),
    goal_id: r.goal_id ? String(r.goal_id) : null,
    category_key: r.category_key ? String(r.category_key) : null,
    is_sinking_fund: parseBool(r.is_sinking_fund, false),
    sinking_target_amount: sinkingTargetAmt,
    sinking_target_date: r.sinking_target_date ? String(r.sinking_target_date).slice(0, 10) : null,
    note: String(r.note || ''),
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || ''),
  };
}

export async function handleDriveObligationAction(
  action: string,
  payload: Record<string, unknown>,
  deps: SheetIoDeps
): Promise<Response | null> {
  if (
    action !== 'obligation.list' &&
    action !== 'obligation.upsert' &&
    action !== 'obligation.toggle_paid' &&
    action !== 'obligation.delete'
  ) {
    return null;
  }

  const actorIsChild =
    Boolean(deps.isChild) || String(deps.familyRole || '').trim().toUpperCase() === 'ANAK';
  if (
    actorIsChild &&
    (action === 'obligation.upsert' ||
      action === 'obligation.toggle_paid' ||
      action === 'obligation.delete')
  ) {
    return deps.errEnv(
      'FORBIDDEN',
      'Akun Mode Anak tidak dapat menambah, mengubah, atau menghapus tagihan & kewajiban keluarga.',
      403
    );
  }

  const rawRows = await readOrInitObligations(deps);

  if (action === 'obligation.list') {
    const monthKey = String(payload.month_key || new Date().toISOString().slice(0, 7));
    const active = rawRows
      .filter((r) => r.obligation_id && !parseBool(r.is_deleted, false))
      .map(rowToObligation);

    const direct = active.filter((o) => o.month_key === monthKey);
    const seen = new Set(direct.map((o) => o.obligation_id));
    const recurringSinking = active
      .filter((o) => {
        if (seen.has(o.obligation_id)) return false;
        if (!o.is_sinking_fund || !o.sinking_target_date) return false;
        const targetMonth = o.sinking_target_date.slice(0, 7);
        return monthKey >= o.month_key && monthKey <= targetMonth;
      })
      .map((o) => ({ ...o, month_key: monthKey, is_paid: false, paid_at: null }));

    const obligations = [...direct, ...recurringSinking].sort((a, b) => a.due_day - b.due_day);
    return deps.okEnv({ obligations, month_key: monthKey });
  }

  if (action === 'obligation.upsert') {
    const title = String(payload.title || '').trim().slice(0, 120);
    const amount = Math.max(0, Math.round(Number(payload.amount || 0)));
    if (!title) return deps.errEnv('ERR_VALIDATION', 'Nama tagihan/setoran wajib diisi.');
    if (amount <= 0) return deps.errEnv('ERR_VALIDATION', 'Nominal kewajiban harus lebih dari Rp 0.');

    const nowIso = new Date().toISOString();
    const incomingId = payload.obligation_id ? String(payload.obligation_id).trim() : '';
    const idx = incomingId ? rawRows.findIndex((r) => r.obligation_id === incomingId) : -1;
    const prev = idx >= 0 ? rowToObligation(rawRows[idx]) : null;

    const kindRaw = String(payload.kind || prev?.kind || 'BILL').toUpperCase();
    const kind = kindRaw === 'GOAL_DEPOSIT' || kindRaw === 'SHARING' ? kindRaw : 'BILL';
    const dueDay = Math.min(31, Math.max(1, Math.round(Number(payload.due_day ?? prev?.due_day ?? 1) || 1)));
    const monthKey =
      payload.month_key && /^\d{4}-\d{2}$/.test(String(payload.month_key))
        ? String(payload.month_key)
        : prev?.month_key || nowIso.slice(0, 7);
    const isPaid = payload.is_paid !== undefined ? Boolean(payload.is_paid) : Boolean(prev?.is_paid);
    const includedInBudget =
      payload.included_in_budget !== undefined
        ? Boolean(payload.included_in_budget)
        : prev?.included_in_budget ?? true;
    const isSinking =
      payload.is_sinking_fund !== undefined
        ? Boolean(payload.is_sinking_fund)
        : Boolean(prev?.is_sinking_fund);
    const sinkingTargetAmt =
      payload.sinking_target_amount != null
        ? Math.max(0, Math.round(Number(payload.sinking_target_amount)))
        : prev?.sinking_target_amount ?? '';
    const sinkingTargetDate =
      payload.sinking_target_date && /^\d{4}-\d{2}-\d{2}/.test(String(payload.sinking_target_date))
        ? String(payload.sinking_target_date).slice(0, 10)
        : prev?.sinking_target_date || '';

    const oblId = prev?.obligation_id || incomingId || `obl_${crypto.randomUUID().slice(0, 12)}`;
    const rowValues = [
      oblId,
      kind,
      title,
      amount,
      dueDay,
      monthKey,
      isPaid ? 'TRUE' : 'FALSE',
      isPaid ? prev?.paid_at || nowIso : '',
      includedInBudget ? 'TRUE' : 'FALSE',
      String(payload.goal_id ?? prev?.goal_id ?? ''),
      String(payload.category_key ?? prev?.category_key ?? ''),
      isSinking ? 'TRUE' : 'FALSE',
      sinkingTargetAmt,
      sinkingTargetDate,
      String(payload.note ?? prev?.note ?? '').trim().slice(0, 240),
      'FALSE',
      prev?.created_at || nowIso,
      nowIso,
    ];

    if (idx >= 0) {
      const sheetRow = idx + 2;
      await deps.updateRange(
        deps.accessToken,
        deps.spreadsheetId,
        `OBLIGATIONS!A${sheetRow}:R${sheetRow}`,
        [rowValues.map(sanitizeSheetCell)]
      );
    } else {
      await deps.appendRow(deps.accessToken, deps.spreadsheetId, OBLIGATIONS_RANGE, rowValues);
    }

    return deps.okEnv(
      {
        obligation: {
          obligation_id: oblId,
          kind,
          title,
          amount,
          due_day: dueDay,
          month_key: monthKey,
          is_paid: isPaid,
          paid_at: isPaid ? prev?.paid_at || nowIso : null,
          included_in_budget: includedInBudget,
          goal_id: rowValues[9] ? String(rowValues[9]) : null,
          category_key: rowValues[10] ? String(rowValues[10]) : null,
          is_sinking_fund: isSinking,
          sinking_target_amount: typeof sinkingTargetAmt === 'number' ? sinkingTargetAmt : null,
          sinking_target_date: sinkingTargetDate || null,
          note: String(rowValues[14] || ''),
          created_at: String(rowValues[16]),
          updated_at: nowIso,
        },
      },
      'OK',
      'Kewajiban bulanan tersimpan di Google Sheets.'
    );
  }

  if (action === 'obligation.toggle_paid') {
    const id = String(payload.obligation_id || '').trim();
    const idx = rawRows.findIndex((r) => r.obligation_id === id && !parseBool(r.is_deleted, false));
    if (idx < 0) return deps.errEnv('ERR_NOT_FOUND', 'Kewajiban tidak ditemukan.');
    const cur = rowToObligation(rawRows[idx]);
    const nextPaid = payload.is_paid !== undefined ? Boolean(payload.is_paid) : !cur.is_paid;
    const nowIso = new Date().toISOString();
    const sheetRow = idx + 2;
    await deps.updateRange(deps.accessToken, deps.spreadsheetId, `OBLIGATIONS!G${sheetRow}:H${sheetRow}`, [
      [nextPaid ? 'TRUE' : 'FALSE', nextPaid ? nowIso : ''],
    ]);
    await deps.updateRange(deps.accessToken, deps.spreadsheetId, `OBLIGATIONS!R${sheetRow}:R${sheetRow}`, [
      [nowIso],
    ]);
    return deps.okEnv({
      obligation: { ...cur, is_paid: nextPaid, paid_at: nextPaid ? nowIso : null, updated_at: nowIso },
    });
  }

  if (action === 'obligation.delete') {
    const id = String(payload.obligation_id || '').trim();
    const idx = rawRows.findIndex((r) => r.obligation_id === id && !parseBool(r.is_deleted, false));
    if (idx < 0) return deps.errEnv('ERR_NOT_FOUND', 'Kewajiban tidak ditemukan.');
    const nowIso = new Date().toISOString();
    const sheetRow = idx + 2;
    await deps.updateRange(deps.accessToken, deps.spreadsheetId, `OBLIGATIONS!P${sheetRow}:P${sheetRow}`, [
      ['TRUE'],
    ]);
    await deps.updateRange(deps.accessToken, deps.spreadsheetId, `OBLIGATIONS!R${sheetRow}:R${sheetRow}`, [
      [nowIso],
    ]);
    return deps.okEnv({ obligation_id: id, deleted: true });
  }

  return null;
}
