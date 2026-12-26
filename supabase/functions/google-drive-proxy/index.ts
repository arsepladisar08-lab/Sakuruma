// Supabase Edge Function: google-drive-proxy
// Proxy baca/tulis Google Sheets & Drive API (scope drive.file) dengan wire parity GasResponseEnvelope 1:1
// Anggota ISTRI & ANAK dapat mencatat ke Spreadsheet milik KEPALA_KELUARGA tanpa harus OAuth ulang.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  CORS_HEADERS,
  getCorsHeaders,
  applyCorsHeaders,
  sanitizeSheetCell,
  decryptSecret,
  jsonResp,
  GoogleTokenRevokedError,
  refreshGoogleAccessToken,
} from '../_shared/crypto.ts';
import { handleDriveObligationAction } from './obligations.ts';
import { handleCoupleDriveMemoryAction } from './coupleDriveSync.ts';
import {
  canDriveActorReadWallet,
  canDriveActorWriteWallet,
  computeDrivePartnerPersonalAllocation,
  filterDriveTransactionsForActor,
  filterDriveWalletsForActor,
  normalizeDriveVisibility,
  type DriveTxItem,
  type DriveWalletItem,
} from './visibility.ts';

function okEnv(data: unknown, code = 'OK', message = 'OK') {
  return jsonResp({
    status: 'success',
    code,
    message,
    data,
    meta: { serverTime: new Date().toISOString(), schemaVersion: '2.2.0-drive-oauth' },
  });
}

function errEnv(code: string, message: string, status = 200) {
  return jsonResp(
    {
      status: 'error',
      code,
      message,
      data: null,
      meta: { serverTime: new Date().toISOString(), schemaVersion: '2.2.0-drive-oauth' },
    },
    status
  );
}

class SheetsQuotaError extends Error {
  readonly code = 'ERR_SHEETS_QUOTA';
  constructor(message: string) {
    super(message);
    this.name = 'SheetsQuotaError';
  }
}

function isQuotaErrorText(status: number, msg: string): boolean {
  if (status === 429) return true;
  const lower = msg.toLowerCase();
  return (
    lower.includes('quota exceeded') ||
    lower.includes('rate limit') ||
    lower.includes('read requests per minute') ||
    lower.includes('resource_exhausted')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Isolate-scoped short-TTL cache untuk menghemat kuota Google Sheets API (60 Read/menit/user)
const SHEET_CACHE_TTL_MS = 25_000;
const OAUTH_TOKEN_CACHE_TTL_MS = 45 * 60 * 1000; // Access token Google berlaku 60 menit

interface CachedSheetRows {
  ts: number;
  rows: Record<string, string>[];
}

const sheetReadCache = new Map<string, CachedSheetRows>();
const inFlightBatchRead = new Map<string, Promise<Map<string, Record<string, string>[]>>>();
const oauthTokenCache = new Map<string, { ts: number; token: string }>();

function sheetCacheKey(spreadsheetId: string, range: string): string {
  return `${spreadsheetId}::${range}`;
}

function getCachedSheetRows(spreadsheetId: string, range: string): Record<string, string>[] | null {
  const entry = sheetReadCache.get(sheetCacheKey(spreadsheetId, range));
  if (!entry) return null;
  if (Date.now() - entry.ts > SHEET_CACHE_TTL_MS) {
    sheetReadCache.delete(sheetCacheKey(spreadsheetId, range));
    return null;
  }
  return entry.rows;
}

function setCachedSheetRows(spreadsheetId: string, range: string, rows: Record<string, string>[]): void {
  sheetReadCache.set(sheetCacheKey(spreadsheetId, range), { ts: Date.now(), rows });
}

function invalidateSpreadsheetCache(spreadsheetId: string, sheetPrefix?: string): void {
  const prefix = sheetPrefix ? `${spreadsheetId}::${sheetPrefix.split('!')[0]}!` : `${spreadsheetId}::`;
  for (const key of Array.from(sheetReadCache.keys())) {
    if (key.startsWith(prefix)) {
      sheetReadCache.delete(key);
    }
  }
}

async function getCachedGoogleAccessToken(
  familyId: string,
  params: { refreshToken: string; clientId: string; clientSecret: string }
): Promise<string> {
  const cached = oauthTokenCache.get(familyId);
  if (cached && Date.now() - cached.ts < OAUTH_TOKEN_CACHE_TTL_MS) {
    return cached.token;
  }
  const token = await refreshGoogleAccessToken(params);
  oauthTokenCache.set(familyId, { ts: Date.now(), token });
  return token;
}

async function sheetsApi(accessToken: string, url: string, init: RequestInit = {}) {
  const maxRetries = 2;
  let lastQuotaMsg = '';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const resp = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const text = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    if (resp.ok) {
      return json;
    }

    const errObj = json.error as { message?: string; status?: string } | undefined;
    const errMsg = errObj?.message || `Google Sheets API error (${resp.status})`;

    if (isQuotaErrorText(resp.status, `${errObj?.status || ''} ${errMsg}`)) {
      lastQuotaMsg = errMsg;
      if (attempt < maxRetries) {
        const backoffMs = (attempt === 0 ? 900 : 2100) + Math.floor(Math.random() * 250);
        await sleep(backoffMs);
        continue;
      }
      throw new SheetsQuotaError(
        'Kuota baca Google Sheets sedang padat sesaat (batas 60 baca/menit/akun). Tunggu beberapa detik lalu coba lagi.'
      );
    }

    throw new Error(errMsg);
  }

  throw new SheetsQuotaError(lastQuotaMsg || 'Kuota baca Google Sheets sedang padat sesaat.');
}

function parseSheetNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const raw = String(val ?? '').trim();
  if (!raw) return 0;
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  // Tangani format lokal Indonesia/Rp (mis. "Rp 1.500.000" atau "1,500,000")
  const cleaned = raw.replace(/[^0-9-]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeMonthKey(rawMonthKey: unknown, occurredAt?: unknown): string {
  const s = String(rawMonthKey ?? '').trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 7);
  // Tangani serial date Google Sheets (mis. 46357 akibat penulisan USER_ENTERED sebelumnya)
  const serial = Number(s);
  if (Number.isFinite(serial) && serial > 30000 && serial < 90000) {
    const baseMs = Date.UTC(1899, 11, 30);
    const d = new Date(baseMs + Math.round(serial) * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  const occ = String(occurredAt ?? '').trim();
  if (/^\d{4}-\d{2}/.test(occ)) return occ.slice(0, 7);
  return new Date().toISOString().slice(0, 7);
}

function rowsToObjects(values: unknown[][]): Record<string, string>[] {
  if (!values || values.length < 2) return [];
  const headers = values[0].map((h) => String(h || '').trim());
  const out: Record<string, string>[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i] || [];
    if (row.every((c) => String(c ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = row[j] !== undefined && row[j] !== null ? String(row[j]) : '';
    }
    out.push(obj);
  }
  return out;
}

/**
 * Membaca beberapa range sekaligus dalam 1 SINGLE Read request via Google Sheets values:batchGet.
 * Menggabungkan cache in-isolate (25 detik) dan coalescing request paralel agar hemat kuota hingga >85%.
 */
async function batchReadSheets(
  accessToken: string,
  spreadsheetId: string,
  ranges: string[],
  bypassCache = false
): Promise<Map<string, Record<string, string>[]>> {
  const uniqueRanges = Array.from(new Set(ranges));
  const result = new Map<string, Record<string, string>[]>();
  const missingRanges: string[] = [];

  for (const r of uniqueRanges) {
    if (!bypassCache) {
      const cached = getCachedSheetRows(spreadsheetId, r);
      if (cached !== null) {
        result.set(r, cached);
        continue;
      }
    }
    missingRanges.push(r);
  }

  if (missingRanges.length === 0) {
    return result;
  }

  const inflightKey = `${spreadsheetId}::${[...missingRanges].sort().join('|')}`;
  let batchPromise = inFlightBatchRead.get(inflightKey);

  if (!batchPromise) {
    batchPromise = (async () => {
      const params = new URLSearchParams({
        valueRenderOption: 'UNFORMATTED_VALUE',
        dateTimeRenderOption: 'FORMATTED_STRING',
      });
      for (const r of missingRanges) {
        params.append('ranges', r);
      }
      const res = await sheetsApi(
        accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${params.toString()}`
      );
      const valueRanges = (res.valueRanges as Array<{ range?: string; values?: unknown[][] }>) || [];
      const fetched = new Map<string, Record<string, string>[]>();
      for (let i = 0; i < missingRanges.length; i++) {
        const requestedRange = missingRanges[i];
        const vr = valueRanges[i];
        const rows = rowsToObjects((vr?.values as unknown[][]) || []);
        setCachedSheetRows(spreadsheetId, requestedRange, rows);
        fetched.set(requestedRange, rows);
      }
      return fetched;
    })();

    inFlightBatchRead.set(inflightKey, batchPromise);
    const cleanup = () => inFlightBatchRead.delete(inflightKey);
    batchPromise.then(cleanup, cleanup);
  }

  const fetchedMap = await batchPromise;
  for (const [k, v] of fetchedMap.entries()) {
    result.set(k, v);
  }
  return result;
}

async function readSheet(accessToken: string, spreadsheetId: string, range: string, bypassCache = false) {
  const map = await batchReadSheets(accessToken, spreadsheetId, [range], bypassCache);
  return map.get(range) || [];
}

async function appendRow(accessToken: string, spreadsheetId: string, range: string, row: unknown[]) {
  await sheetsApi(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [row.map(sanitizeSheetCell)] }) }
  );
  invalidateSpreadsheetCache(spreadsheetId, range);
}

async function updateRange(accessToken: string, spreadsheetId: string, range: string, values: unknown[][]) {
  await sheetsApi(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    { method: 'PUT', body: JSON.stringify({ values }) }
  );
  invalidateSpreadsheetCache(spreadsheetId, range);
}

const FAMILY_HUB_HEADER = ['record_type', 'record_key', 'user_id', 'display_name', 'value_json', 'updated_at'];

async function readOrInitFamilyHub(accessToken: string, spreadsheetId: string): Promise<Record<string, string>[]> {
  try {
    return await readSheet(accessToken, spreadsheetId, 'FAMILY_HUB!A:F');
  } catch {
    // Tab FAMILY_HUB belum ada di Spreadsheet lama: buat otomatis tanpa ganggu tab keuangan
    try {
      await sheetsApi(
        accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: 'FAMILY_HUB' } } }],
          }),
        }
      );
      await updateRange(accessToken, spreadsheetId, 'FAMILY_HUB!A1:F1', [FAMILY_HUB_HEADER]);
    } catch {
      // Abaikan jika sudah dibuat oleh request paralel lain
    }
    try {
      return await readSheet(accessToken, spreadsheetId, 'FAMILY_HUB!A:F');
    } catch {
      return [];
    }
  }
}

const INBOX_DRAFTS_HEADER = [
  'draft_id',
  'source_type',
  'source_ref',
  'detected_wallet_id',
  'detected_to_wallet_id',
  'tx_type',
  'amount',
  'occurred_at',
  'merchant_or_note',
  'suggested_category_key',
  'raw_snippet',
  'status',
  'created_at',
];

async function readOrInitInboxDrafts(accessToken: string, spreadsheetId: string): Promise<Record<string, string>[]> {
  try {
    return await readSheet(accessToken, spreadsheetId, 'INBOX_DRAFTS!A:M');
  } catch {
    try {
      await sheetsApi(
        accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: 'INBOX_DRAFTS' } } }],
          }),
        }
      );
      await updateRange(accessToken, spreadsheetId, 'INBOX_DRAFTS!A1:M1', [INBOX_DRAFTS_HEADER]);
    } catch {
      // Abaikan jika sudah dibuat oleh request paralel lain
    }
    try {
      return await readSheet(accessToken, spreadsheetId, 'INBOX_DRAFTS!A:M');
    } catch {
      return [];
    }
  }
}

function getJakartaDateKey(): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}


async function handleDriveProxy(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(req) });
  if (req.method !== 'POST') return errEnv('ERR_METHOD', 'Method not allowed', 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const clientId = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID') || '';
  const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET') || '';
  const encKey = Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY') || '';

  if (!clientId || !clientSecret || !encKey) {
    return errEnv('ERR_CONFIG_MISSING', 'Secrets OAuth Google / kunci enkripsi belum dikonfigurasi di Supabase.');
  }

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return errEnv('FORBIDDEN', 'Token sesi Supabase tidak ditemukan.');

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: userRes, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userRes?.user) return errEnv('FORBIDDEN', 'Sesi Supabase tidak valid atau kedaluwarsa.');
  const uid = userRes.user.id;

  const { data: prof } = await admin
    .from('profiles')
    .select('id, family_id, email, display_name, role, platform_role, family_role, created_at')
    .eq('id', uid)
    .single();

  if (!prof?.family_id) return errEnv('ERR_NO_FAMILY', 'Akun belum terhubung ke rumah keluarga.');

  const { data: conn } = await admin
    .from('family_google_connections')
    .select('encrypted_refresh_token, token_iv, spreadsheet_id, receipt_folder_id')
    .eq('family_id', prof.family_id)
    .single();

  if (!conn) {
    return errEnv('ERR_DRIVE_NOT_CONNECTED', 'Google Drive belum terhubung. Hubungkan di menu Penyimpanan.');
  }

  let body: { action?: string; payload?: Record<string, unknown>; idempotencyKey?: string | null } = {};
  try {
    body = await req.json();
  } catch {
    return errEnv('ERR_BAD_JSON', 'Format JSON tidak valid.');
  }

  const action = String(body.action || '');
  const payload = body.payload || {};
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : null;
  const isChild = prof.family_role === 'ANAK';

  try {
    const refreshToken = await decryptSecret(conn.encrypted_refresh_token, conn.token_iv, encKey);
    const accessToken = await getCachedGoogleAccessToken(prof.family_id, { refreshToken, clientId, clientSecret });
    const ssId = conn.spreadsheet_id;

    const mapAllWallets = (wRows: Record<string, string>[]): DriveWalletItem[] =>
      wRows.map((w) => ({
        wallet_id: w.wallet_id,
        name: w.name,
        ownership_type: w.ownership_type === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
        visibility: normalizeDriveVisibility(w.visibility),
        owner_user_id: w.owner_user_id || uid,
        currency: 'IDR' as const,
        initial_balance: parseSheetNumber(w.initial_balance),
        current_balance: parseSheetNumber(w.current_balance),
        status: w.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
        created_at: w.created_at || new Date().toISOString(),
        updated_at: w.updated_at || new Date().toISOString(),
      }));

    const mapAllTransactions = (tRows: Record<string, string>[]): DriveTxItem[] =>
      tRows
        .map((t) => ({
          tx_id: t.tx_id,
          idempotency_key: t.idempotency_key || t.tx_id,
          tx_type: t.tx_type || 'EXPENSE',
          wallet_id: t.wallet_id,
          to_wallet_id: t.to_wallet_id || null,
          goal_id: t.goal_id || null,
          category_key: t.category_key || 'lainnya',
          amount: parseSheetNumber(t.amount),
          occurred_at: t.occurred_at,
          month_key: normalizeMonthKey(t.month_key, t.occurred_at),
          note: t.note || '',
          receipt_file_id: t.receipt_file_id || null,
          receipt_url: t.receipt_url || null,
          created_by: t.created_by || uid,
          created_by_name: t.created_by_name || undefined,
          created_at: t.created_at || t.occurred_at,
          is_archived: String(t.is_archived || '').toUpperCase() === 'TRUE',
          archived_at: t.archived_at || null,
          archived_by: null,
        }))
        .sort((a, b) => (b.occurred_at || '').localeCompare(a.occurred_at || ''));

    const mapCategories = (cRows: Record<string, string>[]) =>
      cRows.map((c) => ({
        category_key: c.category_key,
        label: c.label,
        kind: c.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
        ownership_scope: c.ownership_scope === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
        is_active: String(c.is_active || 'TRUE').toUpperCase() !== 'FALSE',
      }));

    const mapBudgets = (bRows: Record<string, string>[]) => {
      const budgetDedup = new Map<string, { category_key: string; month_key: string; monthly_limit: number }>();
      for (const b of bRows) {
        if (!b.category_key || !b.month_key) continue;
        const normMk = normalizeMonthKey(b.month_key);
        budgetDedup.set(`${b.category_key}::${normMk}`, {
          category_key: b.category_key,
          month_key: normMk,
          monthly_limit: parseSheetNumber(b.monthly_limit),
        });
      }
      return Array.from(budgetDedup.values());
    };

    const mapGoals = (gRows: Record<string, string>[]) =>
      gRows
        .map((g) => ({
          goal_id: g.goal_id,
          title: g.title,
          target_amount: parseSheetNumber(g.target_amount),
          current_amount: parseSheetNumber(g.current_amount),
          default_wallet_id: g.default_wallet_id || null,
          status: g.status || 'ACTIVE',
          created_by: g.created_by || uid,
          created_at: g.created_at || new Date().toISOString(),
          updated_at: g.updated_at || new Date().toISOString(),
          target_date_hint: g.target_date_hint || null,
        }))
        .filter((g) => !isChild || g.created_by === uid);

    const loadAll = async () => {
      // 1 SINGLE Google Sheets Read request (values:batchGet) untuk 5 tab sekaligus!
      const batch = await batchReadSheets(accessToken, ssId, [
        'WALLETS!A:K',
        'TRANSACTIONS!A:R',
        'CATEGORIES!A:E',
        'BUDGETS!A:C',
        'GOALS!A:J',
      ]);

      const allWallets = mapAllWallets(batch.get('WALLETS!A:K') || []);
      const allTransactions = mapAllTransactions(batch.get('TRANSACTIONS!A:R') || []);
      return {
        allWallets,
        allTransactions,
        wallets: filterDriveWalletsForActor(allWallets, uid, isChild),
        transactions: filterDriveTransactionsForActor(allTransactions, allWallets, uid, isChild),
        categories: mapCategories(batch.get('CATEGORIES!A:E') || []),
        budgets: mapBudgets(batch.get('BUDGETS!A:C') || []),
        goals: mapGoals(batch.get('GOALS!A:J') || []),
      };
    };

    const buildSummary = (
      monthKey: string,
      scope: string,
      data: Awaited<ReturnType<typeof loadAll>>
    ) => {
      const scopedWallets = data.wallets.filter(
        (w) => w.status === 'ACTIVE' && (scope === 'ALL' || w.ownership_type === scope)
      );
      const allowedIds = new Set(scopedWallets.map((w) => w.wallet_id));
      const scopedTx = data.transactions.filter(
        (t) =>
          !t.is_archived &&
          t.month_key === monthKey &&
          (scope === 'ALL' || allowedIds.has(t.wallet_id))
      );
      const totalIncome = scopedTx.filter((t) => t.tx_type === 'INCOME').reduce((s, t) => s + t.amount, 0);
      const totalExpense = scopedTx.filter((t) => t.tx_type === 'EXPENSE').reduce((s, t) => s + t.amount, 0);
      const spentMap = new Map<string, number>();
      for (const t of scopedTx) {
        if (t.tx_type === 'EXPENSE') {
          spentMap.set(t.category_key, (spentMap.get(t.category_key) || 0) + t.amount);
        }
      }
      const catMap = new Map(data.categories.map((c) => [c.category_key, c.label]));
      const budgets = data.budgets
        .filter((b) => b.month_key === monthKey)
        .map((b) => {
          const spent = spentMap.get(b.category_key) || 0;
          return {
            category_key: b.category_key,
            label: catMap.get(b.category_key) || b.category_key,
            monthly_limit: b.monthly_limit,
            spent_amount: spent,
            remaining_amount: b.monthly_limit - spent,
            usage_percent: b.monthly_limit > 0 ? Math.round((spent / b.monthly_limit) * 100) : 0,
          };
        });
      const totalLimit = budgets.reduce((s, b) => s + b.monthly_limit, 0);
      const totalSpent = budgets.reduce((s, b) => s + b.spent_amount, 0);
      const partnerPersonalAllocation = computeDrivePartnerPersonalAllocation(
        data.allWallets,
        data.allTransactions,
        uid,
        isChild,
        monthKey
      );
      return {
        month_key: monthKey,
        total_active_balance: scopedWallets.reduce((s, w) => s + w.current_balance, 0),
        total_income: totalIncome,
        total_expense: totalExpense,
        net_cashflow: totalIncome - totalExpense,
        total_budget_limit: totalLimit,
        total_budget_spent: totalSpent,
        total_budget_remaining: totalLimit - totalSpent,
        wallets: scopedWallets,
        budgets,
        goals: data.goals.filter((g) => g.status !== 'ARCHIVED'),
        recent_transactions: scopedTx.slice(0, 12),
        partner_personal_allocation: partnerPersonalAllocation,
      };
    };

    const monthKey = String(payload.month_key || new Date().toISOString().slice(0, 7));
    const scope = String(payload.scope || 'ALL').toUpperCase();

    if (action === 'health.ping') return okEnv({ ok: true, mode: 'BYO_OAUTH_DRIVE' });
    if (action === 'auth.logout') return okEnv({ logged_out: true });

    if (action === 'app.bootstrap' || action === 'dashboard.summary') {
      const all = await loadAll();
      const dashboard = buildSummary(monthKey, scope, all);
      if (action === 'dashboard.summary') return okEnv(dashboard);
      return okEnv({
        user: {
          user_id: prof.id,
          email: prof.email || '',
          display_name: prof.display_name || 'Anggota',
          role: prof.role,
          status: 'ACTIVE',
          created_at: prof.created_at,
          last_login_at: new Date().toISOString(),
        },
        month_key: monthKey,
        dashboard,
        wallets: all.wallets,
        goals: all.goals,
        config: {
          schema_version: '2.2.0-drive-oauth',
          app_name: 'Sakuruma',
          currency: 'IDR',
          google_signin_enabled: true,
          categories: all.categories,
          budgets: all.budgets,
        },
        transactions: all.transactions.filter((t) => !t.is_archived && t.month_key === monthKey),
      });
    }

    if (action === 'wallet.list') {
      const batch = await batchReadSheets(accessToken, ssId, ['WALLETS!A:K', 'TRANSACTIONS!A:R']);
      const allWallets = mapAllWallets(batch.get('WALLETS!A:K') || []);
      const allTxs = mapAllTransactions(batch.get('TRANSACTIONS!A:R') || []);
      return okEnv({
        wallets: filterDriveWalletsForActor(allWallets, uid, isChild),
        partner_personal_allocation: computeDrivePartnerPersonalAllocation(
          allWallets,
          allTxs,
          uid,
          isChild,
          monthKey
        ),
      });
    }

    if (action === 'wallet.create') {
      const name = String(payload.name || '').trim();
      if (!name) return errEnv('ERR_VALIDATION', 'Nama dompet wajib diisi.');
      const visibility = isChild
        ? 'PERSONAL'
        : normalizeDriveVisibility(payload.visibility ?? payload.ownership_type);
      const ownership = isChild
        ? 'PERSONAL'
        : String(payload.ownership_type || 'SHARED').toUpperCase() === 'PERSONAL' || visibility !== 'SHARED'
        ? 'PERSONAL'
        : 'SHARED';
      const initBal = Math.round(Number(payload.initial_balance || 0));
      const nowIso = new Date().toISOString();
      const wId = `w_${crypto.randomUUID().slice(0, 8)}`;
      // Pastikan header kolom K ('visibility') terpasang pada Sheet lama tanpa merusak kolom A:J
      await updateRange(accessToken, ssId, 'WALLETS!K1:K1', [['visibility']]);
      await appendRow(accessToken, ssId, 'WALLETS!A:K', [
        wId, name, ownership, uid, 'IDR', initBal, initBal, 'ACTIVE', nowIso, nowIso, visibility,
      ]);
      return okEnv({
        wallet: {
          wallet_id: wId, name, ownership_type: ownership, visibility, is_read_only: false,
          owner_user_id: uid, currency: 'IDR', initial_balance: initBal, current_balance: initBal,
          status: 'ACTIVE', created_at: nowIso, updated_at: nowIso,
        },
      });
    }

    if (action === 'wallet.update_meta' || action === 'wallet.archive') {
      const walletId = String(payload.wallet_id || '').trim();
      if (!walletId) return errEnv('ERR_VALIDATION', 'ID dompet wajib diisi.');
      const rawWallets = await readSheet(accessToken, ssId, 'WALLETS!A:K');
      const idx = rawWallets.findIndex((w) => w.wallet_id === walletId);
      if (idx < 0) return errEnv('ERR_NOT_FOUND', 'Dompet tidak ditemukan.');
      const target = rawWallets[idx];
      const currentVisibility = normalizeDriveVisibility(target.visibility);
      const rawOwner = String(target.owner_user_id || '').trim();
      const targetOwner = rawOwner || uid;
      if (
        !canDriveActorWriteWallet(
          { owner_user_id: targetOwner, visibility: currentVisibility },
          uid,
          isChild
        )
      ) {
        return errEnv('FORBIDDEN', 'Dompet ini berstatus hanya-lihat dan hanya dapat diubah oleh pemiliknya.', 403);
      }
      const requestedVisibility =
        action === 'wallet.update_meta' && payload.visibility !== undefined
          ? (isChild ? 'PERSONAL' : normalizeDriveVisibility(payload.visibility))
          : currentVisibility;
      if (
        action === 'wallet.update_meta' &&
        payload.visibility !== undefined &&
        requestedVisibility !== currentVisibility &&
        rawOwner !== uid
      ) {
        return errEnv('FORBIDDEN', 'Hanya pemilik dompet yang dapat mengubah visibilitas dompet.', 403);
      }
      const nowIso = new Date().toISOString();
      const nextName = action === 'wallet.update_meta' ? String(payload.name || '').trim() || target.name : target.name;
      const nextStatus = action === 'wallet.archive' ? 'ARCHIVED' : target.status || 'ACTIVE';
      const nextVisibility =
        action === 'wallet.update_meta' && payload.visibility !== undefined && rawOwner === uid
          ? requestedVisibility
          : currentVisibility;
      await updateRange(accessToken, ssId, 'WALLETS!K1:K1', [['visibility']]);
      await updateRange(accessToken, ssId, `WALLETS!A${idx + 2}:K${idx + 2}`, [[
        target.wallet_id, nextName, target.ownership_type || 'SHARED', rawOwner,
        target.currency || 'IDR', parseSheetNumber(target.initial_balance), parseSheetNumber(target.current_balance),
        nextStatus, target.created_at || nowIso, nowIso, nextVisibility,
      ]]);
      return okEnv({
        wallet: {
          wallet_id: target.wallet_id, name: nextName,
          ownership_type: target.ownership_type === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
          visibility: nextVisibility,
          is_read_only: false,
          owner_user_id: rawOwner, currency: 'IDR',
          initial_balance: parseSheetNumber(target.initial_balance),
          current_balance: parseSheetNumber(target.current_balance),
          status: nextStatus, created_at: target.created_at || nowIso, updated_at: nowIso,
        },
      });
    }

    if (action === 'tx.list') {
      const batch = await batchReadSheets(accessToken, ssId, ['WALLETS!A:K', 'TRANSACTIONS!A:R']);
      const allWallets = mapAllWallets(batch.get('WALLETS!A:K') || []);
      const allTxs = mapAllTransactions(batch.get('TRANSACTIONS!A:R') || []);
      const includeArchived = Boolean(payload.include_archived);
      const list = filterDriveTransactionsForActor(allTxs, allWallets, uid, isChild).filter(
        (t) =>
          (includeArchived || !t.is_archived) &&
          (!payload.month_key || t.month_key === String(payload.month_key))
      );
      return okEnv({ transactions: list });
    }

    if (action === 'tx.create') {
      const txType = String(payload.tx_type || 'EXPENSE').toUpperCase();
      const walletId = String(payload.wallet_id || '').trim();
      const toWalletId = payload.to_wallet_id ? String(payload.to_wallet_id).trim() : null;
      const goalId = payload.goal_id ? String(payload.goal_id).trim() : null;
      const amount = Math.round(Number(payload.amount || 0));
      if (!walletId || !Number.isFinite(amount) || amount <= 0) {
        return errEnv('ERR_VALIDATION', 'Dompet dan nominal > 0 wajib diisi.');
      }
      if (txType === 'TRANSFER' && (!toWalletId || toWalletId === walletId)) {
        return errEnv('ERR_VALIDATION', 'Dompet tujuan transfer wajib berbeda dari dompet asal.');
      }

      // 1 SINGLE batchGet untuk TRANSACTIONS + WALLETS (+ GOALS jika perlu)
      const neededRanges = ['TRANSACTIONS!A:R', 'WALLETS!A:K'];
      if (goalId && (txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL')) {
        neededRanges.push('GOALS!A:J');
      }
      const batch = await batchReadSheets(accessToken, ssId, neededRanges, true);
      if (idempotencyKey) {
        const existingTxs = mapAllTransactions(batch.get('TRANSACTIONS!A:R') || []);
        const dup = existingTxs.find((t) => t.idempotency_key === idempotencyKey);
        if (dup) return okEnv({ transaction: dup }, 'IDEMPOTENT_REPLAY', 'Transaksi sudah tercatat.');
      }

      const rawWallets = batch.get('WALLETS!A:K') || [];
      const srcWallet = rawWallets.find((w) => w.wallet_id === walletId);
      if (!srcWallet) return errEnv('ERR_NOT_FOUND', 'Dompet sumber tidak ditemukan.');
      const srcVis = normalizeDriveVisibility(srcWallet.visibility);
      if (
        !canDriveActorWriteWallet(
          { owner_user_id: srcWallet.owner_user_id || uid, visibility: srcVis },
          uid,
          isChild
        )
      ) {
        return errEnv('FORBIDDEN', 'Dompet ini berstatus hanya-lihat (TRANSPARENT/PERSONAL) milik pasangan.');
      }

      const nowIso = new Date().toISOString();
      const occurredAt = payload.occurred_at ? String(payload.occurred_at) : nowIso;
      const mk = String(payload.month_key || occurredAt.slice(0, 7));
      const txId = `tx_${crypto.randomUUID().slice(0, 10)}`;

      await appendRow(accessToken, ssId, 'TRANSACTIONS!A:R', [
        txId, idempotencyKey || txId, txType, walletId, toWalletId || '', goalId || '',
        String(payload.category_key || 'lainnya'), amount, occurredAt, mk,
        String(payload.note || ''), String(payload.receipt_file_id || ''), String(payload.receipt_url || ''),
        uid, prof.display_name || prof.email || 'Anggota', nowIso, 'FALSE', '',
      ]);

      // Update saldo dompet di tab WALLETS
      const updatedWallets = rawWallets.map((w) => {
        let bal = parseSheetNumber(w.current_balance);
        if (w.wallet_id === walletId) {
          if (txType === 'INCOME' || txType === 'GOAL_WITHDRAWAL') bal += amount;
          else bal -= amount;
        }
        if (txType === 'TRANSFER' && toWalletId && w.wallet_id === toWalletId) {
          bal += amount;
        }
        return [
          w.wallet_id, w.name, w.ownership_type, w.owner_user_id, w.currency || 'IDR',
          parseSheetNumber(w.initial_balance), bal, w.status || 'ACTIVE', w.created_at, nowIso,
        ];
      });
      if (updatedWallets.length > 0) {
        await updateRange(accessToken, ssId, `WALLETS!A2:J${updatedWallets.length + 1}`, updatedWallets);
      }

      // Update progres target tabungan di tab GOALS jika GOAL_CONTRIBUTION / GOAL_WITHDRAWAL
      if (goalId && (txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL')) {
        const rawGoals = batch.get('GOALS!A:J') || [];
        const gIdx = rawGoals.findIndex((g) => g.goal_id === goalId);
        if (gIdx >= 0) {
          const g = rawGoals[gIdx];
          const cur = parseSheetNumber(g.current_amount);
          const target = parseSheetNumber(g.target_amount);
          const nextCur = txType === 'GOAL_CONTRIBUTION' ? cur + amount : Math.max(0, cur - amount);
          const nextStatus =
            g.status === 'ARCHIVED' ? 'ARCHIVED' : target > 0 && nextCur >= target ? 'COMPLETED' : 'ACTIVE';
          await updateRange(accessToken, ssId, `GOALS!A${gIdx + 2}:J${gIdx + 2}`, [[
            g.goal_id, g.title, target, nextCur, g.default_wallet_id || '',
            nextStatus, g.created_by || uid, g.created_at || nowIso, nowIso, g.target_date_hint || '',
          ]]);
        }
      }

      return okEnv({
        transaction: {
          tx_id: txId, idempotency_key: idempotencyKey || txId, tx_type: txType,
          wallet_id: walletId, to_wallet_id: toWalletId, goal_id: goalId,
          category_key: String(payload.category_key || 'lainnya'), amount,
          occurred_at: occurredAt, month_key: mk, note: String(payload.note || ''),
          receipt_file_id: payload.receipt_file_id ? String(payload.receipt_file_id) : null,
          receipt_url: payload.receipt_url ? String(payload.receipt_url) : null,
          created_by: uid, created_by_name: prof.display_name || undefined,
          created_at: nowIso, is_archived: false, archived_at: null, archived_by: null,
        },
      });
    }

    if (action === 'tx.archive') {
      const txId = String(payload.tx_id || '').trim();
      if (!txId) return errEnv('ERR_VALIDATION', 'ID transaksi wajib diisi.');
      const archBatch = await batchReadSheets(
        accessToken,
        ssId,
        ['TRANSACTIONS!A:R', 'WALLETS!A:K', 'GOALS!A:J'],
        true
      );
      const rawTxs = archBatch.get('TRANSACTIONS!A:R') || [];
      const idx = rawTxs.findIndex((t) => t.tx_id === txId);
      if (idx < 0) return errEnv('ERR_NOT_FOUND', 'Transaksi tidak ditemukan.');
      const t = rawTxs[idx];
      const rawWalletsArch = archBatch.get('WALLETS!A:K') || [];
      const srcWalArch = rawWalletsArch.find((w) => w.wallet_id === t.wallet_id);
      if (isChild && t.created_by !== uid) {
        return errEnv('FORBIDDEN', 'Anda hanya dapat mengarsipkan transaksi milik sendiri.');
      }
      if (
        srcWalArch &&
        !canDriveActorWriteWallet(
          {
            owner_user_id: srcWalArch.owner_user_id || uid,
            visibility: normalizeDriveVisibility(srcWalArch.visibility),
          },
          uid,
          isChild
        )
      ) {
        return errEnv('FORBIDDEN', 'Transaksi pada dompet hanya-lihat milik pasangan tidak dapat diubah.');
      }
      const alreadyArchived = String(t.is_archived || '').toUpperCase() === 'TRUE';
      const nowIso = new Date().toISOString();
      if (!alreadyArchived) {
        const amount = parseSheetNumber(t.amount);
        const txType = String(t.tx_type || 'EXPENSE').toUpperCase();

        // Tandai transaksi sebagai diarsipkan
        await updateRange(accessToken, ssId, `TRANSACTIONS!Q${idx + 2}:R${idx + 2}`, [['TRUE', nowIso]]);

        // Rollback saldo dompet
        const rawWallets = rawWalletsArch;
        const updatedWallets = rawWallets.map((w) => {
          let bal = parseSheetNumber(w.current_balance);
          if (w.wallet_id === t.wallet_id) {
            if (txType === 'INCOME' || txType === 'GOAL_WITHDRAWAL') bal -= amount;
            else bal += amount;
          }
          if (txType === 'TRANSFER' && t.to_wallet_id && w.wallet_id === t.to_wallet_id) {
            bal -= amount;
          }
          return [
            w.wallet_id, w.name, w.ownership_type, w.owner_user_id, w.currency || 'IDR',
            parseSheetNumber(w.initial_balance), bal, w.status || 'ACTIVE', w.created_at, nowIso,
          ];
        });
        if (updatedWallets.length > 0) {
          await updateRange(accessToken, ssId, `WALLETS!A2:J${updatedWallets.length + 1}`, updatedWallets);
        }

        // Rollback progres goal jika terkait goal
        if (t.goal_id && (txType === 'GOAL_CONTRIBUTION' || txType === 'GOAL_WITHDRAWAL')) {
          const rawGoals = archBatch.get('GOALS!A:J') || [];
          const gIdx = rawGoals.findIndex((g) => g.goal_id === t.goal_id);
          if (gIdx >= 0) {
            const g = rawGoals[gIdx];
            const cur = parseSheetNumber(g.current_amount);
            const target = parseSheetNumber(g.target_amount);
            const nextCur = txType === 'GOAL_CONTRIBUTION' ? Math.max(0, cur - amount) : cur + amount;
            const nextStatus =
              g.status === 'ARCHIVED' ? 'ARCHIVED' : target > 0 && nextCur >= target ? 'COMPLETED' : 'ACTIVE';
            await updateRange(accessToken, ssId, `GOALS!A${gIdx + 2}:J${gIdx + 2}`, [[
              g.goal_id, g.title, target, nextCur, g.default_wallet_id || '',
              nextStatus, g.created_by || uid, g.created_at || nowIso, nowIso, g.target_date_hint || '',
            ]]);
          }
        }
      }

      return okEnv(
        {
          transaction: {
            tx_id: t.tx_id, idempotency_key: t.idempotency_key || t.tx_id, tx_type: t.tx_type,
            wallet_id: t.wallet_id, to_wallet_id: t.to_wallet_id || null, goal_id: t.goal_id || null,
            category_key: t.category_key || 'lainnya', amount: parseSheetNumber(t.amount),
            occurred_at: t.occurred_at, month_key: t.month_key, note: t.note || '',
            receipt_file_id: t.receipt_file_id || null, receipt_url: t.receipt_url || null,
            created_by: t.created_by || uid, created_by_name: t.created_by_name || undefined,
            created_at: t.created_at, is_archived: true, archived_at: t.archived_at || nowIso, archived_by: uid,
          },
        },
        alreadyArchived ? 'IDEMPOTENT_REPLAY' : 'OK'
      );
    }

    if (action === 'receipt.upload') {
      const fileName = String(payload.file_name || `struk-${Date.now()}.jpg`);
      const mimeType = String(payload.mime_type || 'image/jpeg');
      const b64 = String(payload.base64_data || '').replace(/^data:[^;]+;base64,/, '');
      if (!b64) return errEnv('ERR_VALIDATION', 'Data file struk kosong.');

      const boundary = `sakuruma_${crypto.randomUUID().replace(/-/g, '')}`;
      const meta = JSON.stringify({ name: fileName, parents: [conn.receipt_folder_id] });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: ${mimeType}\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n` +
        `--${boundary}--`;

      const upResp = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipart,
        }
      );
      const upJson = await upResp.json();
      if (!upResp.ok || !upJson.id) {
        return errEnv('ERR_UPLOAD', 'Gagal mengunggah struk ke Google Drive.');
      }
      return okEnv({
        receipt_file_id: String(upJson.id),
        receipt_url: String(upJson.webViewLink || `https://drive.google.com/file/d/${upJson.id}/view`),
        file_name: fileName,
        mime_type: mimeType,
      });
    }

    if (action === 'goal.list') {
      const gRows = await readSheet(accessToken, ssId, 'GOALS!A:J');
      return okEnv({ goals: mapGoals(gRows) });
    }

    if (action === 'goal.create') {
      const title = String(payload.title || '').trim();
      const targetAmount = Math.round(Number(payload.target_amount || 0));
      if (!title || targetAmount <= 0) return errEnv('ERR_VALIDATION', 'Judul & nominal target wajib valid.');
      const nowIso = new Date().toISOString();
      const gId = `g_${crypto.randomUUID().slice(0, 8)}`;
      await appendRow(accessToken, ssId, 'GOALS!A:J', [
        gId, title, targetAmount, 0, String(payload.default_wallet_id || ''),
        'ACTIVE', uid, nowIso, nowIso, String(payload.target_date_hint || ''),
      ]);
      return okEnv({
        goal: {
          goal_id: gId, title, target_amount: targetAmount, current_amount: 0,
          default_wallet_id: payload.default_wallet_id ? String(payload.default_wallet_id) : null,
          status: 'ACTIVE', created_by: uid, created_at: nowIso, updated_at: nowIso,
          target_date_hint: payload.target_date_hint ? String(payload.target_date_hint) : null,
        },
      });
    }

    if (action === 'goal.update_meta' || action === 'goal.archive') {
      const goalId = String(payload.goal_id || '').trim();
      if (!goalId) return errEnv('ERR_VALIDATION', 'ID target wajib diisi.');
      const rawGoals = await readSheet(accessToken, ssId, 'GOALS!A:J');
      const idx = rawGoals.findIndex((g) => g.goal_id === goalId);
      if (idx < 0) return errEnv('ERR_NOT_FOUND', 'Target tabungan tidak ditemukan.');
      const g = rawGoals[idx];
      if (isChild && g.created_by !== uid) {
        return errEnv('FORBIDDEN', 'Anda hanya dapat mengubah target milik sendiri.');
      }
      const nowIso = new Date().toISOString();
      const nextTitle =
        action === 'goal.update_meta' && payload.title ? String(payload.title).trim() : g.title;
      const nextTarget =
        action === 'goal.update_meta' && payload.target_amount !== undefined
          ? Math.max(1, Math.round(Number(payload.target_amount)))
          : parseSheetNumber(g.target_amount);
      const nextHint =
        action === 'goal.update_meta' && payload.target_date_hint !== undefined
          ? String(payload.target_date_hint || '')
          : g.target_date_hint || '';
      const nextStatus = action === 'goal.archive' ? 'ARCHIVED' : g.status || 'ACTIVE';
      await updateRange(accessToken, ssId, `GOALS!A${idx + 2}:J${idx + 2}`, [[
        g.goal_id, nextTitle, nextTarget, parseSheetNumber(g.current_amount),
        g.default_wallet_id || '', nextStatus, g.created_by || uid,
        g.created_at || nowIso, nowIso, nextHint,
      ]]);
      return okEnv({
        goal: {
          goal_id: g.goal_id, title: nextTitle, target_amount: nextTarget,
          current_amount: parseSheetNumber(g.current_amount),
          default_wallet_id: g.default_wallet_id || null, status: nextStatus,
          created_by: g.created_by || uid, created_at: g.created_at || nowIso,
          updated_at: nowIso, target_date_hint: nextHint || null,
        },
      });
    }

    if (action === 'config.get') {
      const batch = await batchReadSheets(accessToken, ssId, ['CATEGORIES!A:E', 'BUDGETS!A:C']);
      return okEnv({
        schema_version: '2.2.0-drive-oauth',
        app_name: 'Sakuruma',
        currency: 'IDR',
        google_signin_enabled: true,
        categories: mapCategories(batch.get('CATEGORIES!A:E') || []),
        budgets: mapBudgets(batch.get('BUDGETS!A:C') || []),
      });
    }

    if (action === 'config.upsert_category') {
      const label = String(payload.label || '').trim();
      const rawKey = String(payload.category_key || '').trim();
      const catKey =
        rawKey ||
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '');
      if (!catKey || !label) return errEnv('ERR_VALIDATION', 'Nama kategori wajib diisi.');
      const kind = String(payload.kind || 'EXPENSE').toUpperCase() === 'INCOME' ? 'INCOME' : 'EXPENSE';
      const ownershipScope =
        String(payload.ownership_scope || 'SHARED').toUpperCase() === 'PERSONAL' ? 'PERSONAL' : 'SHARED';
      const isActive = payload.is_active === undefined ? true : Boolean(payload.is_active);

      const batch = await batchReadSheets(accessToken, ssId, ['CATEGORIES!A:E', 'BUDGETS!A:C'], true);
      const rawCats = batch.get('CATEGORIES!A:E') || [];
      const idx = rawCats.findIndex((c) => c.category_key === catKey);
      const rowValues = [catKey, label, kind, ownershipScope, isActive ? 'TRUE' : 'FALSE'];
      if (idx >= 0) {
        await updateRange(accessToken, ssId, `CATEGORIES!A${idx + 2}:E${idx + 2}`, [rowValues]);
      } else {
        await appendRow(accessToken, ssId, 'CATEGORIES!A:E', rowValues);
      }
      const nextCategories = mapCategories(rawCats);
      const updatedCat = {
        category_key: catKey,
        label,
        kind: kind as 'INCOME' | 'EXPENSE',
        ownership_scope: ownershipScope as 'PERSONAL' | 'SHARED',
        is_active: isActive,
      };
      if (idx >= 0) nextCategories[idx] = updatedCat;
      else nextCategories.push(updatedCat);

      return okEnv({
        schema_version: '2.2.0-drive-oauth',
        app_name: 'Sakuruma',
        currency: 'IDR',
        google_signin_enabled: true,
        categories: nextCategories,
        budgets: mapBudgets(batch.get('BUDGETS!A:C') || []),
      });
    }

    if (action === 'config.upsert_budget') {
      const catKey = String(payload.category_key || '').trim();
      const mk = String(payload.month_key || monthKey).trim();
      const limit = Math.max(0, Math.round(Number(payload.monthly_limit || 0)));
      if (!catKey) return errEnv('ERR_VALIDATION', 'Kategori anggaran wajib dipilih.');

      const batch = await batchReadSheets(accessToken, ssId, ['CATEGORIES!A:E', 'BUDGETS!A:C'], true);
      const rawBudgets = batch.get('BUDGETS!A:C') || [];
      const idx = rawBudgets.findIndex((b) => b.category_key === catKey && normalizeMonthKey(b.month_key) === mk);
      if (idx >= 0) {
        await updateRange(accessToken, ssId, `BUDGETS!A${idx + 2}:C${idx + 2}`, [[catKey, mk, limit]]);
      } else {
        await appendRow(accessToken, ssId, 'BUDGETS!A:C', [catKey, mk, limit]);
      }
      const nextRawBudgets = [...rawBudgets];
      const nextRowObj = { category_key: catKey, month_key: mk, monthly_limit: String(limit) };
      if (idx >= 0) nextRawBudgets[idx] = nextRowObj;
      else nextRawBudgets.push(nextRowObj);

      return okEnv({
        schema_version: '2.2.0-drive-oauth',
        app_name: 'Sakuruma',
        currency: 'IDR',
        google_signin_enabled: true,
        categories: mapCategories(batch.get('CATEGORIES!A:E') || []),
        budgets: mapBudgets(nextRawBudgets),
      });
    }

    if (action === 'draft.list') {
      if (isChild) return okEnv({ drafts: [], migration_required: false });
      const statusFilter = String(payload.status || 'PENDING').toUpperCase();
      const [rawDrafts, rawWallets] = await Promise.all([
        readOrInitInboxDrafts(accessToken, ssId),
        readSheet(accessToken, ssId, 'WALLETS!A:K'),
      ]);
      const allWallets = mapAllWallets(rawWallets);
      const walletMap = new Map(allWallets.map((w) => [w.wallet_id, w]));
      const drafts = rawDrafts
        .map((r) => ({
          draft_id: r.draft_id || '',
          source_type: r.source_type || 'GMAIL_BRIDGE',
          source_ref: r.source_ref || '',
          detected_wallet_id: r.detected_wallet_id || '',
          detected_to_wallet_id: r.detected_to_wallet_id || '',
          tx_type: (r.tx_type === 'INCOME' || r.tx_type === 'TRANSFER' ? r.tx_type : 'EXPENSE') as 'EXPENSE' | 'INCOME' | 'TRANSFER',
          amount: Math.max(0, Math.round(Number(r.amount || 0))),
          occurred_at: r.occurred_at || r.created_at || new Date().toISOString(),
          merchant_or_note: r.merchant_or_note || '',
          suggested_category_key: r.suggested_category_key || 'spending_lainnya',
          raw_snippet: r.raw_snippet || '',
          status: (r.status === 'APPROVED' || r.status === 'IGNORED' ? r.status : 'PENDING') as 'PENDING' | 'APPROVED' | 'IGNORED',
          created_at: r.created_at || new Date().toISOString(),
        }))
        .filter((d) => {
          if (!d.draft_id) return false;
          if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
          if (d.detected_wallet_id) {
            const w = walletMap.get(d.detected_wallet_id);
            if (w && !canDriveActorReadWallet(w, uid, isChild)) return false;
          }
          return true;
        })
        .sort((a, b) => (b.occurred_at || b.created_at).localeCompare(a.occurred_at || a.created_at));
      return okEnv({ drafts, migration_required: false });
    }

    if (action === 'draft.create') {
      const amount = Math.max(0, Math.round(Number(payload.amount || 0)));
      if (amount <= 0) return errEnv('ERR_VALIDATION', 'Nominal draft harus lebih dari 0.');
      const rawDrafts = await readOrInitInboxDrafts(accessToken, ssId);
      const sourceRef = String(payload.source_ref || `scan_${crypto.randomUUID().slice(0, 10)}`).trim();
      const existing = rawDrafts.find((r) => (r.source_ref || '').trim() === sourceRef);
      if (existing) {
        return okEnv({
          deduplicated: true,
          draft: {
            draft_id: existing.draft_id,
            source_type: existing.source_type || 'GEMINI_SCAN',
            source_ref: existing.source_ref,
            detected_wallet_id: existing.detected_wallet_id || '',
            detected_to_wallet_id: existing.detected_to_wallet_id || '',
            tx_type: existing.tx_type || 'EXPENSE',
            amount: Number(existing.amount || 0),
            occurred_at: existing.occurred_at || '',
            merchant_or_note: existing.merchant_or_note || '',
            suggested_category_key: existing.suggested_category_key || 'spending_lainnya',
            raw_snippet: existing.raw_snippet || '',
            status: existing.status || 'PENDING',
            created_at: existing.created_at || '',
          },
        });
      }

      const rawType = String(payload.tx_type || 'EXPENSE').toUpperCase();
      const txType = rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';
      const nowIso = new Date().toISOString();
      const draftId = `drf_${crypto.randomUUID().slice(0, 12)}`;
      const rowValues = [
        draftId,
        String(payload.source_type || 'GEMINI_SCAN'),
        sourceRef,
        String(payload.detected_wallet_id || ''),
        String(payload.detected_to_wallet_id || ''),
        txType,
        amount,
        String(payload.occurred_at || nowIso),
        String(payload.merchant_or_note || 'Transaksi Terdeteksi').slice(0, 120),
        String(payload.suggested_category_key || (txType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya')),
        String(payload.raw_snippet || '').slice(0, 180),
        'PENDING',
        nowIso,
      ];
      await appendRow(accessToken, ssId, 'INBOX_DRAFTS!A:M', rowValues);
      return okEnv({
        deduplicated: false,
        draft: {
          draft_id: draftId,
          source_type: rowValues[1],
          source_ref: rowValues[2],
          detected_wallet_id: rowValues[3],
          detected_to_wallet_id: rowValues[4],
          tx_type: txType,
          amount,
          occurred_at: rowValues[7],
          merchant_or_note: rowValues[8],
          suggested_category_key: rowValues[9],
          raw_snippet: rowValues[10],
          status: 'PENDING',
          created_at: nowIso,
        },
      });
    }

    if (action === 'draft.ignore') {
      const draftId = String(payload.draft_id || '').trim();
      const rawDrafts = await readOrInitInboxDrafts(accessToken, ssId);
      const idx = rawDrafts.findIndex((r) => r.draft_id === draftId);
      if (idx < 0) return errEnv('ERR_NOT_FOUND', 'Draft tidak ditemukan.');
      await updateRange(accessToken, ssId, `INBOX_DRAFTS!L${idx + 2}:L${idx + 2}`, [['IGNORED']]);
      return okEnv({ draft_id: draftId, status: 'IGNORED' });
    }

    if (action === 'draft.approve') {
      const draftId = String(payload.draft_id || '').trim();
      const rawDrafts = await readOrInitInboxDrafts(accessToken, ssId);
      const idx = rawDrafts.findIndex((r) => r.draft_id === draftId);
      if (idx < 0) return errEnv('ERR_NOT_FOUND', 'Draft tidak ditemukan.');
      const d = rawDrafts[idx];
      if ((d.status || '').toUpperCase() === 'APPROVED') {
        return okEnv({ draft_id: draftId, status: 'APPROVED', already_approved: true });
      }

      const txType = String(payload.tx_type || d.tx_type || 'EXPENSE').toUpperCase();
      const walletId = String(payload.wallet_id || d.detected_wallet_id || '').trim();
      const toWalletId = String(payload.to_wallet_id || d.detected_to_wallet_id || '').trim();
      const amount = Math.max(0, Math.round(Number(payload.amount || d.amount || 0)));
      const catKey = String(payload.category_key || d.suggested_category_key || 'spending_lainnya').trim();
      const note = String(payload.note ?? d.merchant_or_note ?? '').trim();
      const occurredAt = String(payload.occurred_at || d.occurred_at || new Date().toISOString());
      const mk = occurredAt.slice(0, 7);
      const idemKey = `draft_appr_${draftId}`;

      if (!walletId || amount <= 0) {
        return errEnv('ERR_VALIDATION', 'Dompet dan nominal wajib valid sebelum menyetujui draft.');
      }

      const rawWallets = await readSheet(accessToken, ssId, 'WALLETS!A:K');
      const wIdx = rawWallets.findIndex((w) => w.wallet_id === walletId);
      if (wIdx < 0) return errEnv('ERR_NOT_FOUND', 'Dompet sumber tidak ditemukan.');
      const draftWal = rawWallets[wIdx];
      if (
        !canDriveActorWriteWallet(
          {
            owner_user_id: draftWal.owner_user_id || uid,
            visibility: normalizeDriveVisibility(draftWal.visibility),
          },
          uid,
          isChild
        )
      ) {
        return errEnv('FORBIDDEN', 'Draft tidak dapat disahkan ke dompet hanya-lihat milik pasangan.');
      }

      const nowIso = new Date().toISOString();
      const txId = `tx_${crypto.randomUUID().slice(0, 12)}`;
      const txRow = [
        txId,
        idemKey,
        txType,
        walletId,
        txType === 'TRANSFER' ? toWalletId : '',
        '',
        txType === 'TRANSFER' ? 'transfer_internal' : catKey,
        amount,
        occurredAt,
        mk,
        note,
        '',
        '',
        uid,
        prof.display_name || 'Anggota',
        nowIso,
        'FALSE',
        '',
        '',
      ];
      await appendRow(accessToken, ssId, 'TRANSACTIONS!A:S', txRow);

      // Perbarui saldo dompet sumber (dan tujuan jika TRANSFER)
      const curBal = Number(rawWallets[wIdx].current_balance || 0);
      const nextBal = txType === 'INCOME' ? curBal + amount : curBal - amount;
      await updateRange(accessToken, ssId, `WALLETS!G${wIdx + 2}:G${wIdx + 2}`, [[nextBal]]);
      await updateRange(accessToken, ssId, `WALLETS!J${wIdx + 2}:J${wIdx + 2}`, [[nowIso]]);

      if (txType === 'TRANSFER' && toWalletId) {
        const twIdx = rawWallets.findIndex((w) => w.wallet_id === toWalletId);
        if (twIdx >= 0) {
          const toCur = Number(rawWallets[twIdx].current_balance || 0);
          await updateRange(accessToken, ssId, `WALLETS!G${twIdx + 2}:G${twIdx + 2}`, [[toCur + amount]]);
          await updateRange(accessToken, ssId, `WALLETS!J${twIdx + 2}:J${twIdx + 2}`, [[nowIso]]);
        }
      }

      await updateRange(accessToken, ssId, `INBOX_DRAFTS!L${idx + 2}:L${idx + 2}`, [['APPROVED']]);
      return okEnv({ draft_id: draftId, status: 'APPROVED', tx_id: txId });
    }

    // --- Family Hub: Pertanyaan Harian & Favorit Kartu ---
    if (action === 'family.daily_state' || action === 'family.daily_answer') {
      const hubRows = await readOrInitFamilyHub(accessToken, ssId);
      const todayKey = String(payload.date_key || getJakartaDateKey()).slice(0, 10);

      if (action === 'family.daily_answer') {
        const promptId = String(payload.prompt_id || `prompt_${todayKey}`).trim();
        const answerText = String(payload.answer_text || '').trim();
        if (!answerText) return errEnv('ERR_VALIDATION', 'Jawaban tidak boleh kosong.');
        const nowIso = new Date().toISOString();
        const valueJson = JSON.stringify({ prompt_id: promptId, answer_text: answerText });

        const existingIdx = hubRows.findIndex(
          (r) => r.record_type === 'DAILY_ANSWER' && r.record_key === todayKey && r.user_id === uid
        );
        const rowValues = ['DAILY_ANSWER', todayKey, uid, prof.display_name || 'Anggota', valueJson, nowIso];
        if (existingIdx >= 0) {
          await updateRange(accessToken, ssId, `FAMILY_HUB!A${existingIdx + 2}:F${existingIdx + 2}`, [rowValues]);
        } else {
          await appendRow(accessToken, ssId, 'FAMILY_HUB!A:F', rowValues);
        }
        return okEnv({ saved: true, date_key: todayKey });
      }

      // family.daily_state
      const historyLimit = Math.max(1, Math.min(30, Number(payload.history_limit || 14)));
      const { data: members } = await admin
        .from('profiles')
        .select('id, display_name')
        .eq('family_id', prof.family_id)
        .order('created_at', { ascending: true });
      const activeUsers = (members && members.length > 0 ? members : [{ id: uid, display_name: prof.display_name || 'Anggota' }]).map((m) => ({
        user_id: String(m.id),
        display_name: String(m.display_name || 'Anggota'),
      }));

      interface ParsedAnswer {
        date_key: string;
        user_id: string;
        prompt_id: string;
        answer_text: string;
        updated_at: string;
      }

      const answerRows: ParsedAnswer[] = [];
      for (const r of hubRows) {
        if (r.record_type !== 'DAILY_ANSWER') continue;
        try {
          const parsed = JSON.parse(r.value_json || '{}') as { prompt_id?: string; answer_text?: string };
          if (!parsed.answer_text) continue;
          answerRows.push({
            date_key: String(r.record_key || '').slice(0, 10),
            user_id: String(r.user_id || ''),
            prompt_id: String(parsed.prompt_id || ''),
            answer_text: String(parsed.answer_text),
            updated_at: String(r.updated_at || ''),
          });
        } catch {
          // Lewati baris rusak
        }
      }

      const buildSnap = (dk: string) => {
        const rows = answerRows.filter((a) => a.date_key === dk);
        const answeredCount = activeUsers.filter((u) => rows.some((r) => r.user_id === u.user_id)).length;
        const isRevealed = activeUsers.length > 0 && answeredCount >= activeUsers.length;
        const myRec = rows.find((r) => r.user_id === uid);
        const promptId = rows[0]?.prompt_id || '';
        return {
          date_key: dk,
          prompt_id: promptId,
          is_revealed: isRevealed,
          active_member_count: activeUsers.length,
          answered_count: answeredCount,
          my_answer: myRec ? myRec.answer_text : null,
          answers: activeUsers.map((u) => {
            const rec = rows.find((r) => r.user_id === u.user_id);
            const hasAnswered = Boolean(rec);
            const isMe = u.user_id === uid;
            const isHidden = hasAnswered && !isRevealed && !isMe;
            return {
              user_id: u.user_id,
              display_name: u.display_name,
              has_answered: hasAnswered,
              is_hidden: isHidden,
              answer_text: hasAnswered && !isHidden && rec ? rec.answer_text : null,
              answered_at: rec ? rec.updated_at : null,
            };
          }),
        };
      };

      const todaySnap = buildSnap(todayKey);
      const otherDates = Array.from(
        new Set(answerRows.map((a) => a.date_key).filter((dk) => dk && dk < todayKey))
      )
        .sort((a, b) => b.localeCompare(a))
        .slice(0, historyLimit);
      const historySnaps = otherDates.map((dk) => buildSnap(dk));

      let streakDays = todaySnap.is_revealed ? 1 : 0;
      for (const h of historySnaps) {
        if (h.is_revealed) streakDays += 1;
        else break;
      }

      return okEnv({
        today_key: todayKey,
        streak_days: streakDays,
        active_member_count: activeUsers.length,
        today: todaySnap,
        history: historySnaps,
        migration_required: false,
      });
    }

    if (action === 'family.favorites_get' || action === 'family.favorite_toggle') {
      const hubRows = await readOrInitFamilyHub(accessToken, ssId);
      const existingIdx = hubRows.findIndex(
        (r) => r.record_type === 'FAVORITES' && r.record_key === uid
      );
      let favIds: string[] = [];
      if (existingIdx >= 0) {
        try {
          const parsed = JSON.parse(hubRows[existingIdx].value_json || '[]');
          if (Array.isArray(parsed)) favIds = parsed.map((x) => String(x));
        } catch {
          favIds = [];
        }
      }
      if (action === 'family.favorite_toggle') {
        const cardId = String(payload.card_id || '').trim();
        if (cardId) {
          favIds = favIds.includes(cardId) ? favIds.filter((id) => id !== cardId) : [...favIds, cardId];
          const nowIso = new Date().toISOString();
          const rowValues = ['FAVORITES', uid, uid, prof.display_name || 'Anggota', JSON.stringify(favIds), nowIso];
          if (existingIdx >= 0) {
            await updateRange(accessToken, ssId, `FAMILY_HUB!A${existingIdx + 2}:F${existingIdx + 2}`, [rowValues]);
          } else {
            await appendRow(accessToken, ssId, 'FAMILY_HUB!A:F', rowValues);
          }
        }
      }
      return okEnv({ favorite_card_ids: favIds, migration_required: false });
    }

    // --- Couple Space: Check-in & Roulette ---
    if (action === 'checkin.list' || action === 'checkin.create' || action === 'checkin.ack') {
      const hubRows = await readOrInitFamilyHub(accessToken, ssId);
      if (action === 'checkin.create') {
        const nowIso = new Date().toISOString();
        const checkinId = `chk_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
        const record = {
          checkin_id: checkinId,
          week_key: String(payload.week_key || getJakartaDateKey().slice(0, 7)),
          mood_score: Number(payload.mood_score || 4),
          mood_label: String(payload.mood_label || 'Tenang'),
          gratitude_note: String(payload.gratitude_note || '').trim(),
          concern_note: String(payload.concern_note || '').trim(),
          created_by: uid,
          created_by_name: prof.display_name || 'Anggota',
          created_at: nowIso,
          acknowledged_by: null,
          acknowledged_at: null,
        };
        await appendRow(accessToken, ssId, 'FAMILY_HUB!A:F', [
          'CHECKIN', checkinId, uid, prof.display_name || 'Anggota', JSON.stringify(record), nowIso,
        ]);
        return okEnv({ checkin: record });
      }
      if (action === 'checkin.ack') {
        const targetId = String(payload.checkin_id || '');
        const idx = hubRows.findIndex((r) => r.record_type === 'CHECKIN' && r.record_key === targetId);
        if (idx >= 0) {
          try {
            const rec = JSON.parse(hubRows[idx].value_json || '{}') as Record<string, unknown>;
            const nowIso = new Date().toISOString();
            rec.acknowledged_by = uid;
            rec.acknowledged_at = nowIso;
            await updateRange(accessToken, ssId, `FAMILY_HUB!A${idx + 2}:F${idx + 2}`, [[
              'CHECKIN', targetId, hubRows[idx].user_id, hubRows[idx].display_name, JSON.stringify(rec), nowIso,
            ]]);
          } catch {
            // abaikan
          }
        }
        return okEnv({ acknowledged: true });
      }
      const checkins = hubRows
        .filter((r) => r.record_type === 'CHECKIN')
        .map((r) => {
          try { return JSON.parse(r.value_json || '{}'); } catch { return null; }
        })
        .filter(Boolean)
        .reverse();
      return okEnv({ checkins, migration_required: false });
    }

    if (action === 'roulette.list' || action === 'roulette.spin') {
      const hubRows = await readOrInitFamilyHub(accessToken, ssId);
      if (action === 'roulette.spin') {
        const nowIso = new Date().toISOString();
        const roundId = `rlt_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
        const record = {
          round_id: roundId,
          prompt_text: String(payload.prompt_text || 'Obrolan seru keluarga hari ini'),
          category: String(payload.category || 'Umum'),
          spun_by: uid,
          spun_by_name: prof.display_name || 'Anggota',
          created_at: nowIso,
        };
        await appendRow(accessToken, ssId, 'FAMILY_HUB!A:F', [
          'ROULETTE', roundId, uid, prof.display_name || 'Anggota', JSON.stringify(record), nowIso,
        ]);
        return okEnv({ round: record });
      }
      const rounds = hubRows
        .filter((r) => r.record_type === 'ROULETTE')
        .map((r) => {
          try { return JSON.parse(r.value_json || '{}'); } catch { return null; }
        })
        .filter(Boolean)
        .reverse();
      return okEnv({ rounds, migration_required: false });
    }
    if (action === 'milestone.list') {
      const gRows = await readSheet(accessToken, ssId, 'GOALS!A:J');
      const summaries = mapGoals(gRows)
        .filter((g) => g.status !== 'ARCHIVED')
        .map((g) => {
          const pct =
            g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
          const thresholds = [
            { p: 25, title: 'Langkah Pertama 25%', key: 'bronze' },
            { p: 50, title: 'Setengah Jalan 50%', key: 'silver' },
            { p: 75, title: 'Hampir Sampai 75%', key: 'gold' },
            { p: 100, title: 'Target Tercapai 100%', key: 'crown' },
          ];
          const milestones = thresholds.map((t) => ({
            milestone_id: `${g.goal_id}_${t.p}`,
            goal_id: g.goal_id,
            title: t.title,
            target_percent: t.p,
            achieved_at: pct >= t.p ? g.updated_at : null,
            badge_key: t.key,
          }));
          return {
            goal_id: g.goal_id,
            progress_percent: pct,
            achieved_count: milestones.filter((m) => m.achieved_at).length,
            target_date_hint: g.target_date_hint ?? null,
            projection_disclaimer: g.target_date_hint ? 'Estimasi indikatif berdasarkan target.' : null,
            milestones,
          };
        });
      return okEnv({ summaries });
    }
    if (action === 'user.list') {
      const { data: members } = await admin
        .from('profiles')
        .select('id, email, display_name, role, family_role, created_at')
        .eq('family_id', prof.family_id)
        .order('created_at', { ascending: true });
      const users = (members && members.length > 0 ? members : [prof]).map((m) => ({
        user_id: m.id,
        email: m.email || '',
        display_name: m.display_name || 'Anggota',
        role: m.role,
        family_role: m.family_role,
        status: 'ACTIVE',
        created_at: m.created_at,
        last_login_at: new Date().toISOString(),
      }));
      return okEnv({ users });
    }

    const obligationResp = await handleDriveObligationAction(action, payload, {
      accessToken,
      spreadsheetId: ssId,
      isChild,
      familyRole: String(prof.family_role || ''),
      readSheet,
      appendRow,
      updateRange,
      sheetsApi,
      okEnv,
      errEnv,
    });
    if (obligationResp) return obligationResp;

    const coupleMemoryResp = await handleCoupleDriveMemoryAction(
      action,
      payload,
      {
        userId: prof.id,
        displayName: prof.display_name || 'Anggota',
        familyRole: String(prof.family_role || 'KEPALA_KELUARGA'),
      },
      {
        accessToken,
        spreadsheetId: ssId,
        readSheet,
        appendRow,
        updateRange,
        sheetsApi,
        okEnv,
        errEnv,
      }
    );
    if (coupleMemoryResp) return coupleMemoryResp;

    return errEnv('ERR_UNSUPPORTED', `Action ${action} belum didukung pada mode 1-Klik Google Drive.`);
  } catch (e) {
    if (e instanceof SheetsQuotaError) {
      return errEnv('ERR_SHEETS_QUOTA', e.message);
    }
    if (e instanceof GoogleTokenRevokedError) {
      oauthTokenCache.delete(prof.family_id);
      return errEnv('ERR_DRIVE_TOKEN_REVOKED', e.message);
    }
    const msg = e instanceof Error ? e.message : 'Gagal mengakses Google Drive.';
    if (/expired or revoked|invalid_grant/i.test(msg)) {
      oauthTokenCache.delete(prof.family_id);
      return errEnv(
        'ERR_DRIVE_TOKEN_REVOKED',
        'Izin akses Google Drive kedaluwarsa atau dicabut. Buka menu Penyimpanan & Akses lalu klik "Perbarui Token Drive" — data Spreadsheet lama tetap aman.'
      );
    }
    if (isQuotaErrorText(0, msg)) {
      return errEnv(
        'ERR_SHEETS_QUOTA',
        'Kuota baca Google Sheets sedang padat sesaat. Tunggu beberapa detik lalu coba lagi.'
      );
    }
    return errEnv('ERR_DRIVE_PROXY', msg);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  try {
    const resp = await handleDriveProxy(req);
    return applyCorsHeaders(resp, req);
  } catch (err) {
    return jsonResp(
      {
        status: 'error',
        code: 'ERR_INTERNAL',
        message: err instanceof Error ? err.message : 'Terjadi kendala tak terduga pada google-drive-proxy.',
        data: null,
        meta: { serverTime: new Date().toISOString(), schemaVersion: '2.2.0-drive-oauth' },
      },
      500,
      req
    );
  }
});
