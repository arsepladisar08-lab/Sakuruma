import type {
  AppBootstrapData,
  AppConfigData,
  BudgetConfig,
  BudgetUsageRow,
  CategoryConfig,
  DashboardSummaryData,
  GasAction,
  GasResponseEnvelope,
  GoalMilestoneSummary,
  GoalRecord,
  InboxDraftRecord,
  MilestoneItem,
  OwnershipType,
  PartnerPersonalAllocationSummary,
  ScopeFilter,
  TransactionRecord,
  TransactionType,
  UserProfile,
  WalletRecord,
  WalletVisibility,
} from '../types/contract';
import { getCurrentMonthKey } from './format.ts';
import { fetchMySupabaseProfile, getSupabaseSession, supabase } from './supabaseClient.ts';
import { mapSupabaseProfile } from './profileMapper.ts';
import { handleTrialObligationAction } from './trialObligationsHandler.ts';
import {
  canActorWriteWallet,
  filterVisibleDraftsForActor,
  filterVisibleTransactionsForActor,
  filterVisibleWalletsForActor,
  normalizeWalletVisibility,
} from './walletVisibility.ts';

export interface TrialQuotaState {
  used: number;
  limit: number;
  remaining: number;
}

type QuotaListener = (q: TrialQuotaState) => void;
const quotaListeners = new Set<QuotaListener>();
let lastQuota: TrialQuotaState = { used: 0, limit: 100, remaining: 100 };

function emitQuota(q: TrialQuotaState): void {
  lastQuota = q;
  quotaListeners.forEach((fn) => fn(q));
}

export function getLastTrialQuota(): TrialQuotaState {
  return lastQuota;
}

export function subscribeTrialQuota(fn: QuotaListener): () => void {
  quotaListeners.add(fn);
  fn(lastQuota);
  return () => {
    quotaListeners.delete(fn);
  };
}

export async function refreshTrialQuota(): Promise<TrialQuotaState> {
  try {
    const { data, error } = await supabase.rpc('trial_get_quota');
    if (!error && data && typeof data === 'object') {
      const row = data as Partial<TrialQuotaState>;
      const q: TrialQuotaState = {
        used: Number(row.used ?? 0),
        limit: Number(row.limit ?? 100),
        remaining: Number(row.remaining ?? 100),
      };
      emitQuota(q);
      return q;
    }
  } catch {
    // Abaikan error sementara
  }
  return lastQuota;
}

function ok<T>(data: T, code = 'OK', message = 'OK'): GasResponseEnvelope<T> {
  return {
    status: 'success',
    code,
    message,
    data,
    meta: {
      serverTime: new Date().toISOString(),
      schemaVersion: '2.1.0-trial',
    },
  };
}

function err<T>(code: string, message: string): GasResponseEnvelope<T> {
  return {
    status: 'error',
    code,
    message,
    data: null,
    meta: {
      serverTime: new Date().toISOString(),
      schemaVersion: '2.1.0-trial',
    },
  };
}

interface RawTrialWallet {
  id: string;
  family_id: string;
  name: string;
  ownership_type: OwnershipType;
  visibility?: WalletVisibility | null;
  owner_user_id: string;
  currency: string;
  initial_balance: number;
  current_balance: number;
  status: 'ACTIVE' | 'ARCHIVED';
  created_at: string;
  updated_at: string;
}

interface RawTrialCategory {
  category_key: string;
  label: string;
  kind: 'EXPENSE' | 'INCOME';
  ownership_scope: OwnershipType;
  is_active: boolean;
}

interface RawTrialBudget {
  category_key: string;
  month_key: string;
  monthly_limit: number;
}

interface RawTrialGoal {
  id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  default_wallet_id: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  target_date_hint: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface RawTrialTx {
  id: string;
  family_id: string;
  user_id: string;
  tx_type: TransactionType;
  wallet_id: string | null;
  wallet_name: string;
  to_wallet_id: string | null;
  to_wallet_name: string | null;
  goal_id: string | null;
  category_key: string | null;
  category_label: string;
  amount: number;
  occurred_at: string;
  month_key: string | null;
  note: string;
  idempotency_key: string | null;
  is_archived: boolean | null;
  archived_at: string | null;
  archived_by: string | null;
  created_by_name: string | null;
  created_at: string;
}

function mapWallet(w: RawTrialWallet): WalletRecord {
  return {
    wallet_id: w.id,
    name: w.name,
    ownership_type: w.ownership_type === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
    visibility: normalizeWalletVisibility(w.visibility),
    owner_user_id: w.owner_user_id,
    currency: 'IDR',
    initial_balance: Number(w.initial_balance || 0),
    current_balance: Number(w.current_balance || 0),
    status: w.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
    created_at: w.created_at,
    updated_at: w.updated_at,
  };
}

async function loadPartnerPersonalAllocation(
  monthKey?: string
): Promise<PartnerPersonalAllocationSummary> {
  const empty: PartnerPersonalAllocationSummary = {
    wallet_count: 0,
    total_allocated_balance: 0,
    monthly_allocation_inflow: 0,
  };
  try {
    const { data, error } = await supabase.rpc('trial_get_partner_personal_allocation', {
      p_month_key: monthKey || null,
    });
    if (error || !data) return empty;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') return empty;
    const rec = row as Record<string, unknown>;
    return {
      wallet_count: Math.max(0, Math.round(Number(rec.wallet_count || 0))),
      total_allocated_balance: Math.max(0, Math.round(Number(rec.total_allocated_balance || 0))),
      monthly_allocation_inflow: Math.max(0, Math.round(Number(rec.monthly_allocation_inflow || 0))),
    };
  } catch {
    return empty;
  }
}

function mapGoal(g: RawTrialGoal): GoalRecord {
  return {
    goal_id: g.id,
    title: g.title,
    target_amount: Number(g.target_amount || 0),
    current_amount: Number(g.current_amount || 0),
    default_wallet_id: g.default_wallet_id ?? null,
    status: g.status || 'ACTIVE',
    created_by: g.created_by,
    created_at: g.created_at,
    updated_at: g.updated_at,
    target_date_hint: g.target_date_hint ?? null,
  };
}

function mapTx(t: RawTrialTx): TransactionRecord {
  const mk = t.month_key || (t.occurred_at ? t.occurred_at.slice(0, 7) : getCurrentMonthKey());
  return {
    tx_id: t.id,
    idempotency_key: t.idempotency_key || t.id,
    tx_type: t.tx_type,
    wallet_id: t.wallet_id || '',
    to_wallet_id: t.to_wallet_id ?? null,
    goal_id: t.goal_id ?? null,
    category_key: t.category_key || 'lainnya',
    amount: Number(t.amount || 0),
    occurred_at: t.occurred_at,
    month_key: mk,
    note: t.note || '',
    receipt_file_id: null,
    receipt_url: null,
    created_by: t.user_id,
    created_by_name: t.created_by_name || undefined,
    created_at: t.created_at,
    is_archived: Boolean(t.is_archived),
    archived_at: t.archived_at ?? null,
    archived_by: t.archived_by ?? null,
  };
}

async function resolveTrialContext(): Promise<
  { ok: true; user: UserProfile; familyId: string } | { ok: false; error: GasResponseEnvelope<never> }
> {
  const session = await getSupabaseSession();
  if (!session?.user) {
    return {
      ok: false,
      error: err('FORBIDDEN', 'Sesi login Supabase tidak ditemukan. Silakan masuk kembali.'),
    };
  }
  const prof = await fetchMySupabaseProfile(session.user.id);
  const user = mapSupabaseProfile(session.user, prof);
  if (!user.family_id) {
    return {
      ok: false,
      error: err('ERR_NO_FAMILY', 'Akun Anda belum terhubung ke rumah keluarga.'),
    };
  }
  return { ok: true, user, familyId: user.family_id };
}

let defaultsEnsuredForFamily: string | null = null;
async function ensureDefaultsOnce(familyId: string): Promise<void> {
  if (defaultsEnsuredForFamily === familyId) return;
  const { error } = await supabase.rpc('trial_ensure_defaults');
  if (!error) {
    defaultsEnsuredForFamily = familyId;
  }
}

async function loadTrialWallets(familyId: string): Promise<WalletRecord[]> {
  const { data, error } = await supabase
    .from('trial_wallets')
    .select('*')
    .eq('family_id', familyId)
    .order('created_at', { ascending: true });
  if (error || !data) return [];
  return (data as RawTrialWallet[]).map(mapWallet);
}

async function loadTrialConfig(familyId: string): Promise<AppConfigData> {
  const [catRes, budRes] = await Promise.all([
    supabase
      .from('trial_categories')
      .select('category_key, label, kind, ownership_scope, is_active')
      .eq('family_id', familyId)
      .order('created_at', { ascending: true }),
    supabase
      .from('trial_budgets')
      .select('category_key, month_key, monthly_limit')
      .eq('family_id', familyId),
  ]);

  const categories: CategoryConfig[] = ((catRes.data || []) as RawTrialCategory[]).map((c) => ({
    category_key: c.category_key,
    label: c.label,
    kind: c.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
    ownership_scope: c.ownership_scope === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
    is_active: Boolean(c.is_active),
  }));

  const budgets: BudgetConfig[] = ((budRes.data || []) as RawTrialBudget[]).map((b) => ({
    category_key: b.category_key,
    month_key: b.month_key,
    monthly_limit: Number(b.monthly_limit || 0),
  }));

  return {
    schema_version: '2.1.0-trial',
    app_name: 'Sakuruma',
    currency: 'IDR',
    google_signin_enabled: true,
    categories,
    budgets,
  };
}

async function loadTrialGoals(familyId: string): Promise<GoalRecord[]> {
  const { data, error } = await supabase
    .from('trial_goals')
    .select('*')
    .eq('family_id', familyId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return (data as RawTrialGoal[]).map(mapGoal);
}

async function loadTrialTransactions(
  familyId: string,
  monthKey?: string,
  includeArchived = false
): Promise<TransactionRecord[]> {
  let query = supabase
    .from('trial_transactions')
    .select('*')
    .eq('family_id', familyId)
    .order('occurred_at', { ascending: false })
    .limit(150);

  if (monthKey) {
    query = query.eq('month_key', monthKey);
  }
  if (!includeArchived) {
    query = query.eq('is_archived', false);
  }
  const { data, error } = await query;
  if (error || !data) return [];
  return (data as RawTrialTx[]).map(mapTx);
}

function buildDashboardSummary(
  monthKey: string,
  scope: ScopeFilter,
  wallets: WalletRecord[],
  transactions: TransactionRecord[],
  goals: GoalRecord[],
  config: AppConfigData,
  partnerPersonalAllocation?: PartnerPersonalAllocationSummary
): DashboardSummaryData {
  const scopedWallets = wallets.filter(
    (w) => w.status === 'ACTIVE' && (scope === 'ALL' || w.ownership_type === scope)
  );
  const allowedWalletIds = new Set(scopedWallets.map((w) => w.wallet_id));
  const scopedTx = transactions.filter(
    (t) =>
      !t.is_archived &&
      t.month_key === monthKey &&
      (scope === 'ALL' || !t.wallet_id || allowedWalletIds.has(t.wallet_id))
  );

  const totalActiveBalance = scopedWallets.reduce((s, w) => s + w.current_balance, 0);
  const totalIncome = scopedTx
    .filter((t) => t.tx_type === 'INCOME')
    .reduce((s, t) => s + t.amount, 0);
  const totalExpense = scopedTx
    .filter((t) => t.tx_type === 'EXPENSE')
    .reduce((s, t) => s + t.amount, 0);

  const catLabelMap = new Map(config.categories.map((c) => [c.category_key, c.label]));
  const spentByCat = new Map<string, number>();
  for (const t of scopedTx) {
    if (t.tx_type === 'EXPENSE') {
      spentByCat.set(t.category_key, (spentByCat.get(t.category_key) || 0) + t.amount);
    }
  }

  const monthBudgets = config.budgets.filter((b) => b.month_key === monthKey);
  const budgetRows: BudgetUsageRow[] = monthBudgets.map((b) => {
    const spent = spentByCat.get(b.category_key) || 0;
    const limit = b.monthly_limit;
    return {
      category_key: b.category_key,
      label: catLabelMap.get(b.category_key) || b.category_key,
      monthly_limit: limit,
      spent_amount: spent,
      remaining_amount: limit - spent,
      usage_percent: limit > 0 ? Math.round((spent / limit) * 100) : 0,
    };
  });

  const totalBudgetLimit = budgetRows.reduce((s, b) => s + b.monthly_limit, 0);
  const totalBudgetSpent = budgetRows.reduce((s, b) => s + b.spent_amount, 0);

  return {
    month_key: monthKey,
    total_active_balance: totalActiveBalance,
    total_income: totalIncome,
    total_expense: totalExpense,
    net_cashflow: totalIncome - totalExpense,
    total_budget_limit: totalBudgetLimit,
    total_budget_spent: totalBudgetSpent,
    total_budget_remaining: totalBudgetLimit - totalBudgetSpent,
    wallets: scopedWallets,
    budgets: budgetRows,
    goals: goals.filter((g) => g.status !== 'ARCHIVED'),
    recent_transactions: scopedTx.slice(0, 12),
    partner_personal_allocation: partnerPersonalAllocation,
  };
}

/**
 * Adapter Mode TRIAL penuh berbasis Supabase.
 * Mengembalikan `GasResponseEnvelope<TData>` 1:1 sehingga halaman tidak perlu if-else mode.
 */
export async function callTrialSupabase<TData = unknown>(
  action: GasAction,
  payload: Record<string, unknown>,
  options?: { idempotencyKey?: string | null; pin?: string | null }
): Promise<GasResponseEnvelope<TData>> {
  const ctx = await resolveTrialContext();
  if (!ctx.ok) {
    return ctx.error as GasResponseEnvelope<TData>;
  }
  const { user, familyId } = ctx;
  await ensureDefaultsOnce(familyId);

  const monthKey = String(payload.month_key || getCurrentMonthKey());
  const scope = (String(payload.scope || 'ALL').toUpperCase() as ScopeFilter) || 'ALL';

  switch (action) {
    case 'health.ping':
      return ok({ ok: true, mode: 'TRIAL' } as unknown as TData);

    case 'auth.me':
      return ok({ user } as unknown as TData);

    case 'auth.logout':
      return ok({ logged_out: true } as unknown as TData);

    case 'app.bootstrap': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const [rawWallets, config, goals, rawTransactions, partnerAlloc] = await Promise.all([
        loadTrialWallets(familyId),
        loadTrialConfig(familyId),
        loadTrialGoals(familyId),
        loadTrialTransactions(familyId, monthKey, false),
        loadPartnerPersonalAllocation(monthKey),
        refreshTrialQuota(),
      ]);
      const wallets = filterVisibleWalletsForActor(rawWallets, actor);
      const transactions = filterVisibleTransactionsForActor(rawTransactions, rawWallets, actor);
      const dashboard = buildDashboardSummary(
        monthKey,
        scope,
        wallets,
        transactions,
        goals,
        config,
        partnerAlloc
      );
      const data: AppBootstrapData = {
        user,
        month_key: monthKey,
        dashboard,
        wallets,
        goals,
        config,
        transactions,
      };
      return ok(data as unknown as TData);
    }

    case 'dashboard.summary': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const [rawWallets, config, goals, rawTransactions, partnerAlloc] = await Promise.all([
        loadTrialWallets(familyId),
        loadTrialConfig(familyId),
        loadTrialGoals(familyId),
        loadTrialTransactions(familyId, monthKey, false),
        loadPartnerPersonalAllocation(monthKey),
        refreshTrialQuota(),
      ]);
      const wallets = filterVisibleWalletsForActor(rawWallets, actor);
      const transactions = filterVisibleTransactionsForActor(rawTransactions, rawWallets, actor);
      return ok(
        buildDashboardSummary(
          monthKey,
          scope,
          wallets,
          transactions,
          goals,
          config,
          partnerAlloc
        ) as unknown as TData
      );
    }

    case 'wallet.list': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const [rawWallets, partnerAlloc] = await Promise.all([
        loadTrialWallets(familyId),
        loadPartnerPersonalAllocation(monthKey),
      ]);
      const wallets = filterVisibleWalletsForActor(rawWallets, actor);
      return ok({ wallets, partner_personal_allocation: partnerAlloc } as unknown as TData);
    }

    case 'wallet.create': {
      const name = String(payload.name || '').trim();
      const visibility: WalletVisibility =
        user.family_role === 'ANAK'
          ? 'PERSONAL'
          : normalizeWalletVisibility(payload.visibility ?? payload.ownership_type);
      const ownership: OwnershipType =
        user.family_role === 'ANAK'
          ? 'PERSONAL'
          : payload.ownership_type === 'PERSONAL' || visibility !== 'SHARED'
          ? 'PERSONAL'
          : 'SHARED';
      const initialBalance = Math.round(Number(payload.initial_balance || 0));
      if (!name) return err('ERR_VALIDATION', 'Nama dompet wajib diisi.');

      let { data, error } = await supabase
        .from('trial_wallets')
        .insert({
          family_id: familyId,
          name,
          ownership_type: ownership,
          visibility,
          owner_user_id: user.user_id,
          currency: 'IDR',
          initial_balance: initialBalance,
          current_balance: initialBalance,
          status: 'ACTIVE',
        })
        .select('*')
        .single();

      // Fallback mulus jika migrasi SQL v3.1.4 (kolom visibility) belum dijalankan di produksi
      if (error && /visibility/i.test(error.message || '')) {
        const retry = await supabase
          .from('trial_wallets')
          .insert({
            family_id: familyId,
            name,
            ownership_type: ownership,
            owner_user_id: user.user_id,
            currency: 'IDR',
            initial_balance: initialBalance,
            current_balance: initialBalance,
            status: 'ACTIVE',
          })
          .select('*')
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error || !data) {
        const rawMsg = error?.message || 'Gagal membuat dompet uji coba.';
        if (/infinite recursion/i.test(rawMsg)) {
          return err(
            'ERR_RLS_RECURSION',
            'Policy RLS Supabase pada trial_wallets masih rekursif. Jalankan skrip migrasi sakuruma_supabase_migration_v2_7_fix_trial_rls.sql di Supabase SQL Editor satu kali.'
          );
        }
        return err('ERR_DB', rawMsg);
      }
      return ok({ wallet: mapWallet(data as RawTrialWallet) } as unknown as TData);
    }

    case 'wallet.update_meta': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const walletId = String(payload.wallet_id || '').trim();
      const name = String(payload.name || '').trim();
      if (!walletId || !name) return err('ERR_VALIDATION', 'ID dan nama dompet wajib diisi.');
      const existingWallets = await loadTrialWallets(familyId);
      const targetWallet = existingWallets.find((w) => w.wallet_id === walletId);
      if (targetWallet && !canActorWriteWallet(targetWallet, actor)) {
        return err('FORBIDDEN', 'Dompet ini berstatus hanya-lihat dan hanya dapat diubah oleh pemiliknya.');
      }

      const updatePatch: Record<string, unknown> = {
        name,
        updated_at: new Date().toISOString(),
      };
      if (payload.visibility !== undefined) {
        const nextVis: WalletVisibility =
          user.family_role === 'ANAK' ? 'PERSONAL' : normalizeWalletVisibility(payload.visibility);
        const currentVis = targetWallet ? normalizeWalletVisibility(targetWallet.visibility) : nextVis;
        if (targetWallet && nextVis !== currentVis && targetWallet.owner_user_id !== user.user_id) {
          return err('FORBIDDEN', 'Hanya pemilik dompet yang dapat mengubah visibilitas dompet.');
        }
        // Hanya pemilik dompet yang boleh mengubah tingkat visibilitas dompetnya
        if (!targetWallet || targetWallet.owner_user_id === user.user_id) {
          updatePatch.visibility = nextVis;
        }
      }

      let { data, error } = await supabase
        .from('trial_wallets')
        .update(updatePatch)
        .eq('id', walletId)
        .eq('family_id', familyId)
        .select('*')
        .single();

      if (error && /visibility/i.test(error.message || '')) {
        delete updatePatch.visibility;
        const retry = await supabase
          .from('trial_wallets')
          .update(updatePatch)
          .eq('id', walletId)
          .eq('family_id', familyId)
          .select('*')
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error || !data) return err('ERR_DB', error?.message || 'Gagal memperbarui dompet.');
      return ok({ wallet: mapWallet(data as RawTrialWallet) } as unknown as TData);
    }

    case 'wallet.archive': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const walletId = String(payload.wallet_id || '').trim();
      if (!walletId) return err('ERR_VALIDATION', 'ID dompet wajib diisi.');
      const existingWallets = await loadTrialWallets(familyId);
      const targetWallet = existingWallets.find((w) => w.wallet_id === walletId);
      if (targetWallet && !canActorWriteWallet(targetWallet, actor)) {
        return err('FORBIDDEN', 'Dompet ini hanya dapat diarsipkan oleh pemiliknya.');
      }
      const { data, error } = await supabase
        .from('trial_wallets')
        .update({ status: 'ARCHIVED', updated_at: new Date().toISOString() })
        .eq('id', walletId)
        .eq('family_id', familyId)
        .select('*')
        .single();
      if (error || !data) return err('ERR_DB', error?.message || 'Gagal mengarsipkan dompet.');
      return ok({ wallet: mapWallet(data as RawTrialWallet) } as unknown as TData);
    }

    case 'tx.list': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const includeArchived = Boolean(payload.include_archived);
      const [rawWallets, rawTxs] = await Promise.all([
        loadTrialWallets(familyId),
        loadTrialTransactions(
          familyId,
          payload.month_key ? String(payload.month_key) : undefined,
          includeArchived
        ),
        refreshTrialQuota(),
      ]);
      const txs = filterVisibleTransactionsForActor(rawTxs, rawWallets, actor);
      return ok({ transactions: txs } as unknown as TData);
    }

    case 'tx.create': {
      const actor = { userId: user.user_id, familyRole: user.family_role };
      const txType = String(payload.tx_type || 'EXPENSE').toUpperCase();
      const walletId = String(payload.wallet_id || '').trim();
      const toWalletId = payload.to_wallet_id ? String(payload.to_wallet_id).trim() : null;
      const goalId = payload.goal_id ? String(payload.goal_id).trim() : null;
      const categoryKey = String(payload.category_key || 'lainnya').trim();
      const amount = Math.round(Number(payload.amount || 0));
      const occurredAt = payload.occurred_at
        ? String(payload.occurred_at)
        : new Date().toISOString();
      const note = String(payload.note || '').trim();
      const idemKey = options?.idempotencyKey || null;

      if (!walletId) return err('ERR_VALIDATION', 'Pilih dompet terlebih dahulu.');
      if (!Number.isFinite(amount) || amount <= 0) {
        return err('ERR_VALIDATION', 'Nominal transaksi harus lebih dari 0.');
      }

      const existingWallets = await loadTrialWallets(familyId);
      const srcWallet = existingWallets.find((w) => w.wallet_id === walletId);
      if (srcWallet && !canActorWriteWallet(srcWallet, actor)) {
        return err('FORBIDDEN', 'Dompet ini berstatus hanya-lihat (TRANSPARENT/PERSONAL) milik pasangan.');
      }

      const cfg = await loadTrialConfig(familyId);
      const catLabel =
        cfg.categories.find((c) => c.category_key === categoryKey)?.label || categoryKey;

      const { data, error } = await supabase.rpc('trial_create_transaction', {
        p_tx_type: txType,
        p_wallet_id: walletId,
        p_to_wallet_id: toWalletId,
        p_goal_id: goalId,
        p_category_key: categoryKey,
        p_category_label: catLabel,
        p_amount: amount,
        p_occurred_at: occurredAt,
        p_month_key: String(payload.month_key || occurredAt.slice(0, 7)),
        p_note: note,
        p_idempotency_key: idemKey,
      });

      if (error) {
        const msg = error.message || 'Gagal mencatat transaksi uji coba.';
        if (msg.includes('TRIAL_QUOTA_EXCEEDED')) {
          await refreshTrialQuota();
          return err('ERR_TRIAL_QUOTA', msg.replace('TRIAL_QUOTA_EXCEEDED:', '').trim());
        }
        return err('ERR_DB', msg);
      }

      const resObj = data as {
        replayed: boolean;
        transaction: RawTrialTx;
        used: number;
        limit: number;
      };
      emitQuota({
        used: Number(resObj.used ?? lastQuota.used),
        limit: Number(resObj.limit ?? lastQuota.limit),
        remaining: Math.max(0, Number(resObj.limit ?? 100) - Number(resObj.used ?? 0)),
      });

      return ok(
        { transaction: mapTx(resObj.transaction) } as unknown as TData,
        resObj.replayed ? 'IDEMPOTENT_REPLAY' : 'OK',
        resObj.replayed ? 'Transaksi sudah tercatat sebelumnya.' : 'Transaksi uji coba tersimpan.'
      );
    }

    case 'tx.archive': {
      const txId = String(payload.tx_id || '').trim();
      if (!txId) return err('ERR_VALIDATION', 'ID transaksi wajib diisi.');
      const { data, error } = await supabase.rpc('trial_archive_transaction', {
        p_tx_id: txId,
      });
      if (error) return err('ERR_DB', error.message || 'Gagal mengarsipkan transaksi.');
      const resObj = data as { replayed: boolean; transaction: RawTrialTx };
      await refreshTrialQuota();
      return ok(
        { transaction: mapTx(resObj.transaction) } as unknown as TData,
        resObj.replayed ? 'IDEMPOTENT_REPLAY' : 'OK'
      );
    }

    case 'goal.list': {
      const goals = await loadTrialGoals(familyId);
      return ok({ goals } as unknown as TData);
    }

    case 'goal.create': {
      const title = String(payload.title || '').trim();
      const targetAmount = Math.round(Number(payload.target_amount || 0));
      const defaultWalletId = payload.default_wallet_id
        ? String(payload.default_wallet_id).trim()
        : null;
      const targetDateHint = payload.target_date_hint
        ? String(payload.target_date_hint).trim()
        : null;
      if (!title || targetAmount <= 0) {
        return err('ERR_VALIDATION', 'Judul target dan nominal target wajib valid.');
      }
      const { data, error } = await supabase
        .from('trial_goals')
        .insert({
          family_id: familyId,
          title,
          target_amount: targetAmount,
          current_amount: 0,
          default_wallet_id: defaultWalletId,
          status: 'ACTIVE',
          target_date_hint: targetDateHint,
          created_by: user.user_id,
        })
        .select('*')
        .single();
      if (error || !data) return err('ERR_DB', error?.message || 'Gagal membuat target.');
      return ok({ goal: mapGoal(data as RawTrialGoal) } as unknown as TData);
    }

    case 'goal.update_meta': {
      const goalId = String(payload.goal_id || '').trim();
      if (!goalId) return err('ERR_VALIDATION', 'ID target wajib diisi.');
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (payload.title) updates.title = String(payload.title).trim();
      if (payload.target_amount !== undefined) {
        updates.target_amount = Math.round(Number(payload.target_amount));
      }
      if (payload.target_date_hint !== undefined) {
        updates.target_date_hint = payload.target_date_hint ? String(payload.target_date_hint) : null;
      }
      const { data, error } = await supabase
        .from('trial_goals')
        .update(updates)
        .eq('id', goalId)
        .eq('family_id', familyId)
        .select('*')
        .single();
      if (error || !data) return err('ERR_DB', error?.message || 'Gagal memperbarui target.');
      return ok({ goal: mapGoal(data as RawTrialGoal) } as unknown as TData);
    }

    case 'goal.archive': {
      const goalId = String(payload.goal_id || '').trim();
      if (!goalId) return err('ERR_VALIDATION', 'ID target wajib diisi.');
      const { data, error } = await supabase
        .from('trial_goals')
        .update({ status: 'ARCHIVED', updated_at: new Date().toISOString() })
        .eq('id', goalId)
        .eq('family_id', familyId)
        .select('*')
        .single();
      if (error || !data) return err('ERR_DB', error?.message || 'Gagal mengarsipkan target.');
      return ok({ goal: mapGoal(data as RawTrialGoal) } as unknown as TData);
    }

    case 'config.get': {
      const config = await loadTrialConfig(familyId);
      return ok(config as unknown as TData);
    }

    case 'config.upsert_category': {
      const label = String(payload.label || '').trim();
      const rawKey = String(payload.category_key || '').trim();
      const categoryKey =
        rawKey ||
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '');
      const kind = String(payload.kind || 'EXPENSE').toUpperCase() === 'INCOME' ? 'INCOME' : 'EXPENSE';
      const scopeVal: OwnershipType =
        String(payload.ownership_scope || 'SHARED').toUpperCase() === 'PERSONAL'
          ? 'PERSONAL'
          : 'SHARED';
      const isActive = payload.is_active === undefined ? true : Boolean(payload.is_active);
      if (!categoryKey || !label) return err('ERR_VALIDATION', 'Nama kategori wajib diisi.');

      const { error } = await supabase.from('trial_categories').upsert(
        {
          family_id: familyId,
          category_key: categoryKey,
          label,
          kind,
          ownership_scope: scopeVal,
          is_active: isActive,
        },
        { onConflict: 'family_id,category_key' }
      );
      if (error) return err('ERR_DB', error.message || 'Gagal menyimpan kategori.');
      const config = await loadTrialConfig(familyId);
      return ok(config as unknown as TData);
    }

    case 'config.upsert_budget': {
      const categoryKey = String(payload.category_key || '').trim();
      const mk = String(payload.month_key || monthKey).trim();
      const limit = Math.max(0, Math.round(Number(payload.monthly_limit || 0)));
      if (!categoryKey) return err('ERR_VALIDATION', 'Kategori anggaran wajib dipilih.');

      const { error } = await supabase.from('trial_budgets').upsert(
        {
          family_id: familyId,
          category_key: categoryKey,
          month_key: mk,
          monthly_limit: limit,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'family_id,category_key,month_key' }
      );
      if (error) return err('ERR_DB', error.message || 'Gagal menyimpan anggaran.');
      const config = await loadTrialConfig(familyId);
      return ok(config as unknown as TData);
    }

    case 'milestone.list': {
      const goals = await loadTrialGoals(familyId);
      const summaries: GoalMilestoneSummary[] = goals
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
          const milestones: MilestoneItem[] = thresholds.map((t) => ({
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
      return ok({ summaries } as unknown as TData);
    }

    case 'obligation.list':
    case 'obligation.upsert':
    case 'obligation.toggle_paid':
    case 'obligation.delete': {
      return handleTrialObligationAction<TData>(
        familyId,
        user.user_id,
        action,
        payload,
        user.family_role
      );
    }

    case 'draft.list':
    case 'draft.create':
    case 'draft.approve':
    case 'draft.ignore': {
      const dKey = `sakuruma_trial_drafts_${familyId}`;
      type TrialDraft = {
        draft_id: string;
        source_type: string;
        source_ref: string;
        detected_wallet_id: string;
        detected_to_wallet_id?: string;
        tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
        amount: number;
        occurred_at: string;
        merchant_or_note: string;
        suggested_category_key: string;
        raw_snippet: string;
        status: 'PENDING' | 'APPROVED' | 'IGNORED';
        created_at: string;
      };
      let list: TrialDraft[] = [];
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(dKey) : null;
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) list = parsed as TrialDraft[];
        }
      } catch {
        list = [];
      }
      const saveList = () => {
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem(dKey, JSON.stringify(list));
        } catch {
          // ignore
        }
      };

      if (action === 'draft.list') {
        const actor = { userId: user.user_id, familyRole: user.family_role };
        const rawWallets = await loadTrialWallets(familyId);
        const statusFilter = String(payload.status || 'PENDING').toUpperCase();
        const byStatus = statusFilter === 'ALL' ? list : list.filter((d) => d.status === statusFilter);
        const filtered = filterVisibleDraftsForActor(byStatus as unknown as InboxDraftRecord[], rawWallets, actor);
        return ok({ drafts: filtered, migration_required: false } as unknown as TData);
      }

      if (action === 'draft.create') {
        const amount = Math.max(0, Math.round(Number(payload.amount || 0)));
        if (amount <= 0) return err('ERR_VALIDATION', 'Nominal draft harus lebih dari 0.');
        const sourceRef = String(payload.source_ref || `scan_${Date.now().toString(36)}`).trim();
        const dup = list.find((d) => d.source_ref === sourceRef);
        if (dup) return ok({ draft: dup, deduplicated: true } as unknown as TData);
        const rawType = String(payload.tx_type || 'EXPENSE').toUpperCase();
        const txType: 'EXPENSE' | 'INCOME' | 'TRANSFER' =
          rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';
        const created: TrialDraft = {
          draft_id: `drf_${Date.now().toString(36)}_${list.length + 1}`,
          source_type: String(payload.source_type || 'GEMINI_SCAN'),
          source_ref: sourceRef,
          detected_wallet_id: String(payload.detected_wallet_id || ''),
          detected_to_wallet_id: String(payload.detected_to_wallet_id || ''),
          tx_type: txType,
          amount,
          occurred_at: String(payload.occurred_at || new Date().toISOString()),
          merchant_or_note: String(payload.merchant_or_note || 'Transaksi Terdeteksi').slice(0, 120),
          suggested_category_key: String(payload.suggested_category_key || (txType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya')),
          raw_snippet: String(payload.raw_snippet || '').slice(0, 180),
          status: 'PENDING',
          created_at: new Date().toISOString(),
        };
        list.unshift(created);
        saveList();
        return ok({ draft: created, deduplicated: false } as unknown as TData);
      }

      const draftId = String(payload.draft_id || '').trim();
      const idx = list.findIndex((d) => d.draft_id === draftId);
      if (idx < 0) return err('ERR_NOT_FOUND', 'Draft tidak ditemukan.');

      if (action === 'draft.ignore') {
        list[idx] = { ...list[idx], status: 'IGNORED' };
        saveList();
        return ok({ draft: list[idx] } as unknown as TData);
      }

      // draft.approve -> catat transaksi kanonik via trialCall('tx.create')
      const targetDraft = list[idx];
      const txRes = await callTrialSupabase('tx.create', {
        tx_type: payload.tx_type || targetDraft.tx_type,
        wallet_id: payload.wallet_id || targetDraft.detected_wallet_id,
        to_wallet_id: payload.to_wallet_id || targetDraft.detected_to_wallet_id || null,
        category_key: payload.category_key || targetDraft.suggested_category_key,
        amount: Number(payload.amount || targetDraft.amount),
        occurred_at: payload.occurred_at || targetDraft.occurred_at,
        note: payload.note ?? targetDraft.merchant_or_note,
        idempotency_key: `draft_appr_${draftId}`,
      });
      if (txRes.status !== 'success') return txRes as unknown as GasResponseEnvelope<TData>;
      list[idx] = { ...targetDraft, status: 'APPROVED' };
      saveList();
      return ok({ draft: list[idx], transaction: txRes.data } as unknown as TData);
    }

    case 'checkin.list':
      return ok({ checkins: [], migration_required: false } as unknown as TData);

    case 'roulette.list':
      return ok({ rounds: [], migration_required: false } as unknown as TData);

    case 'family.daily_state':
    case 'family.daily_answer': {
      const storageKey = `sakuruma_trial_daily_${familyId}`;
      type StoredAns = {
        date_key: string;
        prompt_id: string;
        user_id: string;
        display_name: string;
        answer_text: string;
        updated_at: string;
      };
      let stored: StoredAns[] = [];
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) stored = parsed as StoredAns[];
        }
      } catch {
        stored = [];
      }

      const todayKey = String(payload.date_key || new Date().toISOString().slice(0, 10)).slice(0, 10);

      if (action === 'family.daily_answer') {
        const answerText = String(payload.answer_text || '').trim();
        if (!answerText) return err('ERR_VALIDATION', 'Jawaban tidak boleh kosong.');
        const promptId = String(payload.prompt_id || `prompt_${todayKey}`);
        const nowIso = new Date().toISOString();
        const existing = stored.find((a) => a.date_key === todayKey && a.user_id === user.user_id);
        if (existing) {
          existing.answer_text = answerText;
          existing.updated_at = nowIso;
        } else {
          stored.push({
            date_key: todayKey,
            prompt_id: promptId,
            user_id: user.user_id,
            display_name: user.display_name,
            answer_text: answerText,
            updated_at: nowIso,
          });
        }
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(storageKey, JSON.stringify(stored));
          }
        } catch {
          // abaikan
        }
        return ok({ saved: true, date_key: todayKey } as unknown as TData);
      }

      const activeUsers = [{ user_id: user.user_id, display_name: user.display_name }];
      const buildSnap = (dk: string) => {
        const rows = stored.filter((a) => a.date_key === dk);
        const answeredCount = activeUsers.filter((u) => rows.some((r) => r.user_id === u.user_id)).length;
        const isRevealed = activeUsers.length > 0 && answeredCount >= activeUsers.length;
        const myRec = rows.find((r) => r.user_id === user.user_id);
        return {
          date_key: dk,
          prompt_id: rows[0]?.prompt_id || '',
          is_revealed: isRevealed,
          active_member_count: activeUsers.length,
          answered_count: answeredCount,
          my_answer: myRec ? myRec.answer_text : null,
          answers: activeUsers.map((u) => {
            const rec = rows.find((r) => r.user_id === u.user_id);
            const hasAnswered = Boolean(rec);
            return {
              user_id: u.user_id,
              display_name: u.display_name,
              has_answered: hasAnswered,
              is_hidden: false,
              answer_text: rec ? rec.answer_text : null,
              answered_at: rec ? rec.updated_at : null,
            };
          }),
        };
      };
      const todaySnap = buildSnap(todayKey);
      const otherDates = Array.from(
        new Set(stored.map((a) => a.date_key).filter((dk) => dk < todayKey))
      )
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 14);
      return ok({
        today_key: todayKey,
        streak_days: todaySnap.is_revealed ? 1 : 0,
        active_member_count: activeUsers.length,
        today: todaySnap,
        history: otherDates.map((dk) => buildSnap(dk)),
        migration_required: false,
      } as unknown as TData);
    }

    case 'family.favorites_get':
    case 'family.favorite_toggle': {
      const favKey = `sakuruma_trial_favs_${user.user_id}`;
      let favIds: string[] = [];
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(favKey) : null;
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) favIds = parsed.map((x) => String(x));
        }
      } catch {
        favIds = [];
      }
      if (action === 'family.favorite_toggle') {
        const cardId = String(payload.card_id || '').trim();
        if (cardId) {
          favIds = favIds.includes(cardId) ? favIds.filter((id) => id !== cardId) : [...favIds, cardId];
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(favKey, JSON.stringify(favIds));
          } catch {
            // abaikan
          }
        }
      }
      return ok({ favorite_card_ids: favIds, migration_required: false } as unknown as TData);
    }

    case 'user.list':
      return ok({ users: [user] } as unknown as TData);

    case 'receipt.upload':
      return err(
        'ERR_BYO_REQUIRED',
        'Unggah struk ke Google Drive tersedia setelah Anda menghubungkan Google Sheets & Drive pribadi di menu Penyimpanan.'
      );

    default:
      return err(
        'ERR_TRIAL_UNSUPPORTED',
        'Fitur ini membutuhkan koneksi Google Sheets pribadi (mode BYO_SHEETS) di menu Penyimpanan.'
      );
  }
}
