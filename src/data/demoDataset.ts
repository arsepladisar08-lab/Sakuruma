import type {
  AppBootstrapData,
  AppConfigData,
  BudgetConfig,
  BudgetUsageRow,
  CategoryConfig,
  CheckinRecord,
  DashboardSummaryData,
  GasAction,
  GasResponseEnvelope,
  GoalMilestoneSummary,
  GoalRecord,
  InboxDraftRecord,
  ObligationRecord,
  RouletteRoundRecord,
  ScopeFilter,
  TransactionRecord,
  UserProfile,
  WalletRecord,
} from '../types/contract';
import type { FamilyDailyStateData } from '../types/family';
import { getCurrentMonthKey } from '../lib/format';
import { getLocalDateKey, pickDailyPromptByDate } from './familyPrompts';

/**
 * Dataset 100% Dummy "DEMO" untuk Mode Demo View-Only Sakuruma.
 * Tidak mengandung data pengguna asli, rahasia, token, atau URL produksi.
 */

export const DEMO_VIEW_ONLY_MESSAGE =
  'Mode Demo bersifat lihat saja (view-only). Masuk gratis untuk mulai mencatat dengan datamu sendiri.';

export const DEMO_USER_PROFILE: UserProfile = {
  user_id: 'demo-user-01',
  email: 'demo@sakuruma.example',
  display_name: 'Keluarga DEMO',
  role: 'ADMIN',
  status: 'ACTIVE',
  created_at: '2026-12-01T08:00:00.000Z',
  last_login_at: '2027-01-02T09:00:00.000Z',
  platform_role: 'USER',
  family_role: 'KEPALA_KELUARGA',
  family_id: 'demo-family-01',
  family_name: 'Rumah DEMO',
  invite_code: 'DEMO-2027',
  storage_mode: 'BYO_OAUTH_DRIVE',
  gas_webapp_url: null,
  spreadsheet_id: null,
  trial_tx_limit: 100,
};

export const DEMO_FAMILY_USERS: UserProfile[] = [
  DEMO_USER_PROFILE,
  {
    user_id: 'demo-user-02',
    email: 'pasangan.demo@sakuruma.example',
    display_name: 'Pasangan DEMO',
    role: 'MEMBER',
    status: 'ACTIVE',
    created_at: '2026-12-01T08:15:00.000Z',
    last_login_at: '2027-01-02T08:40:00.000Z',
    platform_role: 'USER',
    family_role: 'ISTRI',
    family_id: 'demo-family-01',
    family_name: 'Rumah DEMO',
    invite_code: 'DEMO-2027',
    storage_mode: 'BYO_OAUTH_DRIVE',
  },
];

export const DEMO_WALLETS: WalletRecord[] = [
  {
    wallet_id: 'demo-w-belanja',
    name: 'Dompet Belanja DEMO',
    ownership_type: 'SHARED',
    visibility: 'SHARED',
    owner_user_id: 'demo-user-01',
    currency: 'IDR',
    initial_balance: 3500000,
    current_balance: 2745000,
    status: 'ACTIVE',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2027-01-02T09:00:00.000Z',
  },
  {
    wallet_id: 'demo-w-gaji',
    name: 'Rekening Gaji DEMO',
    ownership_type: 'SHARED',
    visibility: 'SHARED',
    owner_user_id: 'demo-user-01',
    currency: 'IDR',
    initial_balance: 4200000,
    current_balance: 7850000,
    status: 'ACTIVE',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2027-01-02T09:00:00.000Z',
  },
  {
    wallet_id: 'demo-w-darurat',
    name: 'Tabungan Darurat DEMO',
    ownership_type: 'SHARED',
    visibility: 'TRANSPARENT',
    owner_user_id: 'demo-user-01',
    currency: 'IDR',
    initial_balance: 13500000,
    current_balance: 14500000,
    status: 'ACTIVE',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2027-01-02T09:00:00.000Z',
  },
  {
    wallet_id: 'demo-w-pribadi',
    name: 'Dompet Pribadi DEMO',
    ownership_type: 'PERSONAL',
    visibility: 'PERSONAL',
    owner_user_id: 'demo-user-01',
    currency: 'IDR',
    initial_balance: 1500000,
    current_balance: 1215000,
    status: 'ACTIVE',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2027-01-02T09:00:00.000Z',
  },
];

export const DEMO_CATEGORIES: CategoryConfig[] = [
  { category_key: 'makan_harian', label: 'Makan & Dapur DEMO', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
  { category_key: 'tagihan_rumah', label: 'Tagihan Rumah DEMO', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
  { category_key: 'transportasi', label: 'Transportasi DEMO', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
  { category_key: 'sedekah_keluarga', label: 'Berbagi & Keluarga DEMO', kind: 'EXPENSE', ownership_scope: 'SHARED', is_active: true },
  { category_key: 'pribadi_hobi', label: 'Kebutuhan Pribadi DEMO', kind: 'EXPENSE', ownership_scope: 'PERSONAL', is_active: true },
  { category_key: 'gaji_bulanan', label: 'Gaji & Pemasukan DEMO', kind: 'INCOME', ownership_scope: 'SHARED', is_active: true },
];

export function buildDemoBudgets(monthKey: string): BudgetConfig[] {
  return [
    { category_key: 'makan_harian', month_key: monthKey, monthly_limit: 2500000 },
    { category_key: 'tagihan_rumah', month_key: monthKey, monthly_limit: 1600000 },
    { category_key: 'transportasi', month_key: monthKey, monthly_limit: 800000 },
    { category_key: 'sedekah_keluarga', month_key: monthKey, monthly_limit: 1000000 },
    { category_key: 'pribadi_hobi', month_key: monthKey, monthly_limit: 750000 },
  ];
}

export function buildDemoTransactions(monthKey: string): TransactionRecord[] {
  return [
    {
      tx_id: 'demo-tx-01',
      idempotency_key: 'demo-idem-01',
      tx_type: 'INCOME',
      wallet_id: 'demo-w-gaji',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'gaji_bulanan',
      amount: 9500000,
      occurred_at: `${monthKey}-01T08:00:00.000Z`,
      month_key: monthKey,
      note: 'Gaji Bulanan DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-01T08:05:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-02',
      idempotency_key: 'demo-idem-02',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-belanja',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'makan_harian',
      amount: 345000,
      occurred_at: `${monthKey}-01T10:20:00.000Z`,
      month_key: monthKey,
      note: 'Belanja Sayur & Lauk Mingguan DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-02',
      created_by_name: 'Pasangan DEMO',
      created_at: `${monthKey}-01T10:25:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-03',
      idempotency_key: 'demo-idem-03',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-gaji',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'tagihan_rumah',
      amount: 550000,
      occurred_at: `${monthKey}-01T13:15:00.000Z`,
      month_key: monthKey,
      note: 'Token Listrik & Air Rumah DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-01T13:18:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-04',
      idempotency_key: 'demo-idem-04',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-belanja',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'transportasi',
      amount: 165000,
      occurred_at: `${monthKey}-02T07:45:00.000Z`,
      month_key: monthKey,
      note: 'Isi Bensin & Parkir DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-02T07:50:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-05',
      idempotency_key: 'demo-idem-05',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-pribadi',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'pribadi_hobi',
      amount: 85000,
      occurred_at: `${monthKey}-02T09:30:00.000Z`,
      month_key: monthKey,
      note: 'Kopi Susu & Buku Bacaan DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-02T09:31:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-06',
      idempotency_key: 'demo-idem-06',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-gaji',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'sedekah_keluarga',
      amount: 500000,
      occurred_at: `${monthKey}-02T11:30:00.000Z`,
      month_key: monthKey,
      note: 'Kiriman Orang Tua & Sedekah DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-02T11:35:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-07',
      idempotency_key: 'demo-idem-07',
      tx_type: 'GOAL_CONTRIBUTION',
      wallet_id: 'demo-w-gaji',
      to_wallet_id: 'demo-w-darurat',
      goal_id: 'demo-goal-01',
      category_key: 'sedekah_keluarga',
      amount: 1000000,
      occurred_at: `${monthKey}-02T14:00:00.000Z`,
      month_key: monthKey,
      note: 'Setoran Rutin Dana Darurat DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-01',
      created_by_name: 'Keluarga DEMO',
      created_at: `${monthKey}-02T14:01:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'demo-tx-08',
      idempotency_key: 'demo-idem-08',
      tx_type: 'EXPENSE',
      wallet_id: 'demo-w-belanja',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'makan_harian',
      amount: 145000,
      occurred_at: `${monthKey}-02T18:30:00.000Z`,
      month_key: monthKey,
      note: 'Makan Malam Bersama Keluarga DEMO',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'demo-user-02',
      created_by_name: 'Pasangan DEMO',
      created_at: `${monthKey}-02T18:35:00.000Z`,
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
  ];
}

export const DEMO_GOALS: GoalRecord[] = [
  {
    goal_id: 'demo-goal-01',
    title: 'Dana Darurat 6 Bulan DEMO',
    target_amount: 30000000,
    current_amount: 14500000,
    default_wallet_id: 'demo-w-darurat',
    status: 'ACTIVE',
    created_by: 'demo-user-01',
    created_at: '2026-08-01T08:00:00.000Z',
    updated_at: '2027-01-02T14:00:00.000Z',
    target_date_hint: '2027-12-31',
  },
  {
    goal_id: 'demo-goal-02',
    title: 'Liburan Keluarga DEMO',
    target_amount: 8000000,
    current_amount: 3600000,
    default_wallet_id: 'demo-w-gaji',
    status: 'ACTIVE',
    created_by: 'demo-user-02',
    created_at: '2026-10-01T08:00:00.000Z',
    updated_at: '2027-01-01T10:00:00.000Z',
    target_date_hint: '2027-08-15',
  },
  {
    goal_id: 'demo-goal-03',
    title: 'Dana Pendidikan DEMO',
    target_amount: 15000000,
    current_amount: 6200000,
    default_wallet_id: 'demo-w-darurat',
    status: 'ACTIVE',
    created_by: 'demo-user-01',
    created_at: '2026-09-01T08:00:00.000Z',
    updated_at: '2026-12-28T10:00:00.000Z',
    target_date_hint: '2028-06-01',
  },
];

export function buildDemoDrafts(monthKey: string): InboxDraftRecord[] {
  return [
    {
      draft_id: 'demo-draft-01',
      source_type: 'EMAIL_NOTIF',
      source_ref: 'notifikasi-demo-01',
      detected_wallet_id: 'demo-w-belanja',
      tx_type: 'EXPENSE',
      amount: 67500,
      occurred_at: `${monthKey}-02T15:10:00.000Z`,
      merchant_or_note: 'Minimarket Keluarga DEMO',
      suggested_category_key: 'makan_harian',
      raw_snippet: 'Transaksi QRIS DEMO sebesar Rp67.500 berhasil di Minimarket Keluarga DEMO.',
      status: 'PENDING',
      created_at: `${monthKey}-02T15:11:00.000Z`,
    },
    {
      draft_id: 'demo-draft-02',
      source_type: 'VOICE_DEMO',
      source_ref: 'suara-demo-02',
      detected_wallet_id: 'demo-w-belanja',
      tx_type: 'EXPENSE',
      amount: 32000,
      occurred_at: `${monthKey}-02T16:20:00.000Z`,
      merchant_or_note: 'Beli Buah & Roti DEMO',
      suggested_category_key: 'makan_harian',
      raw_snippet: 'Catatan suara DEMO: beli buah dan roti 32 ribu.',
      status: 'PENDING',
      created_at: `${monthKey}-02T16:21:00.000Z`,
    },
    {
      draft_id: 'demo-draft-03',
      source_type: 'EMAIL_NOTIF',
      source_ref: 'notifikasi-demo-03',
      detected_wallet_id: 'demo-w-gaji',
      tx_type: 'EXPENSE',
      amount: 295000,
      occurred_at: `${monthKey}-02T17:00:00.000Z`,
      merchant_or_note: 'Internet WiFi Rumah DEMO',
      suggested_category_key: 'tagihan_rumah',
      raw_snippet: 'Pembayaran tagihan internet bulanan DEMO Rp295.000.',
      status: 'PENDING',
      created_at: `${monthKey}-02T17:01:00.000Z`,
    },
  ];
}

export function buildDemoObligations(monthKey: string): ObligationRecord[] {
  return [
    {
      obligation_id: 'demo-ob-01',
      kind: 'BILL',
      title: 'Listrik & Air Rumah DEMO',
      amount: 550000,
      due_day: 5,
      month_key: monthKey,
      is_paid: true,
      paid_at: `${monthKey}-01T13:15:00.000Z`,
      included_in_budget: true,
      category_key: 'tagihan_rumah',
      note: 'Sudah dibayar dari Rekening Gaji DEMO',
      created_at: `${monthKey}-01T08:00:00.000Z`,
      updated_at: `${monthKey}-01T13:15:00.000Z`,
    },
    {
      obligation_id: 'demo-ob-02',
      kind: 'BILL',
      title: 'Internet Rumah DEMO',
      amount: 295000,
      due_day: 12,
      month_key: monthKey,
      is_paid: false,
      paid_at: null,
      included_in_budget: true,
      category_key: 'tagihan_rumah',
      note: 'Jatuh tempo tanggal 12 setiap bulan',
      created_at: `${monthKey}-01T08:00:00.000Z`,
      updated_at: `${monthKey}-01T08:00:00.000Z`,
    },
    {
      obligation_id: 'demo-ob-03',
      kind: 'GOAL_DEPOSIT',
      title: 'Setoran Dana Darurat DEMO',
      amount: 1000000,
      due_day: 2,
      month_key: monthKey,
      is_paid: true,
      paid_at: `${monthKey}-02T14:00:00.000Z`,
      included_in_budget: false,
      goal_id: 'demo-goal-01',
      note: 'Otomatis disisihkan di awal bulan',
      created_at: `${monthKey}-01T08:00:00.000Z`,
      updated_at: `${monthKey}-02T14:00:00.000Z`,
    },
    {
      obligation_id: 'demo-ob-04',
      kind: 'SHARING',
      title: 'Dana Tahunan Pajak Kendaraan DEMO',
      amount: 200000,
      due_day: 20,
      month_key: monthKey,
      is_paid: false,
      paid_at: null,
      included_in_budget: true,
      is_sinking_fund: true,
      sinking_target_amount: 2400000,
      sinking_target_date: '2027-12-01',
      note: 'Cicilan tabungan tahunan agar tidak kaget',
      created_at: `${monthKey}-01T08:00:00.000Z`,
      updated_at: `${monthKey}-01T08:00:00.000Z`,
    },
  ];
}

export const DEMO_CHECKINS: CheckinRecord[] = [
  {
    checkin_id: 'demo-chk-01',
    week_key: '2027-W01',
    author_user_id: 'demo-user-01',
    author_name: 'Keluarga DEMO',
    mood_score: 5,
    highlight_note: 'Anggaran dapur bulan ini tetap aman dan dana darurat bertambah Rp1 juta (DEMO).',
    concern_note: 'Perlu siapkan pos servis kendaraan rutin bulan depan (DEMO).',
    action_item: 'Sisihkan Rp200.000 ke tabungan tahunan kendaraan (DEMO).',
    partner_ack_by: 'demo-user-02',
    partner_ack_name: 'Pasangan DEMO',
    partner_ack_at: '2027-01-02T10:00:00.000Z',
    created_at: '2027-01-02T09:00:00.000Z',
  },
];

export const DEMO_ROULETTE: RouletteRoundRecord[] = [
  {
    round_id: 'demo-rl-01',
    month_key: '2027-01',
    budget_cap: 150000,
    candidates: ['Masak Bareng di Rumah DEMO', 'Jalan Sore & Es Krim DEMO', 'Ngopi Santai Berdua DEMO'],
    seed_uuid: 'demo-seed-001',
    selected_index: 2,
    selected_option: 'Ngopi Santai Berdua DEMO',
    spun_by: 'demo-user-02',
    spun_by_name: 'Pasangan DEMO',
    created_at: '2027-01-01T19:00:00.000Z',
  },
];

export const DEMO_MILESTONES: GoalMilestoneSummary[] = [
  {
    goal_id: 'demo-goal-01',
    progress_percent: 48,
    achieved_count: 2,
    target_date_hint: '2027-12-31',
    projection_disclaimer: 'Proyeksi simulasi berdasarkan data dummy DEMO.',
    milestones: [
      { milestone_id: 'demo-ms-1', goal_id: 'demo-goal-01', title: 'Langkah Pertama 25% DEMO', target_percent: 25, achieved_at: '2026-10-15T00:00:00.000Z', badge_key: 'spark' },
      { milestone_id: 'demo-ms-2', goal_id: 'demo-goal-01', title: 'Setengah Jalan 50% DEMO', target_percent: 50, achieved_at: null, badge_key: 'shield' },
    ],
  },
];

export function buildDemoDashboard(monthKey: string, scope: ScopeFilter = 'ALL'): DashboardSummaryData {
  const allWallets = DEMO_WALLETS;
  const wallets =
    scope === 'ALL'
      ? allWallets
      : allWallets.filter((w) => w.ownership_type === scope);
  const walletIds = new Set(wallets.map((w) => w.wallet_id));
  const allTx = buildDemoTransactions(monthKey);
  const scopedTx = allTx.filter((t) => walletIds.has(t.wallet_id));

  const total_active_balance = wallets.reduce((s, w) => s + w.current_balance, 0);
  const total_income = scopedTx
    .filter((t) => t.tx_type === 'INCOME')
    .reduce((s, t) => s + t.amount, 0);
  const total_expense = scopedTx
    .filter((t) => t.tx_type === 'EXPENSE')
    .reduce((s, t) => s + t.amount, 0);

  const budgetsCfg = buildDemoBudgets(monthKey);
  const budgets: BudgetUsageRow[] = budgetsCfg
    .map((b) => {
      const cat = DEMO_CATEGORIES.find((c) => c.category_key === b.category_key);
      if (scope !== 'ALL' && cat?.ownership_scope && cat.ownership_scope !== scope) {
        return null;
      }
      const spent = scopedTx
        .filter((t) => t.tx_type === 'EXPENSE' && t.category_key === b.category_key)
        .reduce((s, t) => s + t.amount, 0);
      const remaining = Math.max(0, b.monthly_limit - spent);
      const usage_percent = b.monthly_limit > 0 ? Math.round((spent / b.monthly_limit) * 100) : 0;
      return {
        category_key: b.category_key,
        label: cat?.label || b.category_key,
        monthly_limit: b.monthly_limit,
        spent_amount: spent,
        remaining_amount: remaining,
        usage_percent,
      };
    })
    .filter((row): row is BudgetUsageRow => row !== null);

  const total_budget_limit = budgets.reduce((s, b) => s + b.monthly_limit, 0);
  const total_budget_spent = budgets.reduce((s, b) => s + b.spent_amount, 0);

  return {
    month_key: monthKey,
    total_active_balance,
    total_income,
    total_expense,
    net_cashflow: total_income - total_expense,
    total_budget_limit,
    total_budget_spent,
    total_budget_remaining: Math.max(0, total_budget_limit - total_budget_spent),
    wallets,
    budgets,
    goals: DEMO_GOALS,
    recent_transactions: scopedTx,
    partner_personal_allocation: {
      wallet_count: 1,
      total_allocated_balance: 950000,
      monthly_allocation_inflow: 500000,
    },
  };
}

export function buildDemoConfig(monthKey: string): AppConfigData {
  return {
    schema_version: '3.2.0-demo',
    app_name: 'Sakuruma DEMO',
    currency: 'IDR',
    google_signin_enabled: true,
    categories: DEMO_CATEGORIES,
    budgets: buildDemoBudgets(monthKey),
  };
}

export function buildDemoBootstrap(monthKey: string, scope: ScopeFilter = 'ALL'): AppBootstrapData {
  return {
    user: DEMO_USER_PROFILE,
    month_key: monthKey,
    dashboard: buildDemoDashboard(monthKey, scope),
    wallets: DEMO_WALLETS,
    goals: DEMO_GOALS,
    config: buildDemoConfig(monthKey),
    transactions: buildDemoTransactions(monthKey),
  };
}

export function buildDemoFamilyDailyState(): FamilyDailyStateData {
  const todayKey = getLocalDateKey(new Date());
  const prompt = pickDailyPromptByDate(todayKey);
  return {
    today_key: todayKey,
    streak_days: 5,
    active_member_count: 2,
    today: {
      date_key: todayKey,
      prompt_id: prompt.prompt_id,
      is_revealed: true,
      active_member_count: 2,
      answered_count: 2,
      my_answer: 'Bersyukur pekan ini arus kas keluarga tetap rapi dan tenang (DEMO).',
      answers: [
        {
          user_id: 'demo-user-01',
          display_name: 'Keluarga DEMO',
          has_answered: true,
          is_hidden: false,
          answer_text: 'Bersyukur pekan ini arus kas keluarga tetap rapi dan tenang (DEMO).',
          answered_at: `${todayKey}T08:00:00.000Z`,
        },
        {
          user_id: 'demo-user-02',
          display_name: 'Pasangan DEMO',
          has_answered: true,
          is_hidden: false,
          answer_text: 'Senang bisa sisihkan dana darurat di awal bulan tanpa drama (DEMO).',
          answered_at: `${todayKey}T08:30:00.000Z`,
        },
      ],
    },
    history: [],
  };
}

export const DEMO_READ_ONLY_ACTIONS: ReadonlySet<GasAction> = new Set<GasAction>([
  'health.ping',
  'app.bootstrap',
  'auth.me',
  'dashboard.summary',
  'wallet.list',
  'tx.list',
  'goal.list',
  'config.get',
  'user.list',
  'checkin.list',
  'roulette.list',
  'milestone.list',
  'family.daily_state',
  'family.favorites_get',
  'draft.list',
  'obligation.list',
  'couple.memory_read',
]);

/**
 * Penangan seluruh aksi callGas() saat Mode Demo aktif.
 * - Aksi baca mengembalikan dataset dummy "DEMO" 100% lokal (nol request produksi).
 * - Aksi tulis/mutasi selalu ditolak secara deterministik dengan kode DEMO_VIEW_ONLY.
 */
export function handleDemoGasCall<TData = unknown>(
  action: GasAction,
  payload: Record<string, unknown> = {}
): GasResponseEnvelope<TData> {
  const monthKey =
    typeof payload.month_key === 'string' && /^\d{4}-\d{2}$/.test(payload.month_key)
      ? payload.month_key
      : getCurrentMonthKey();
  const scope: ScopeFilter =
    payload.scope === 'SHARED' || payload.scope === 'PERSONAL' ? payload.scope : 'ALL';

  const ok = <T,>(data: T): GasResponseEnvelope<TData> => ({
    status: 'success',
    code: 'OK_DEMO',
    message: 'OK (DEMO)',
    data: data as unknown as TData,
  });

  if (!DEMO_READ_ONLY_ACTIONS.has(action)) {
    return {
      status: 'error',
      code: 'DEMO_VIEW_ONLY',
      message: DEMO_VIEW_ONLY_MESSAGE,
      data: null,
    };
  }

  switch (action) {
    case 'health.ping':
      return ok({ ok: true, mode: 'DEMO' });
    case 'auth.me':
      return ok(DEMO_USER_PROFILE);
    case 'app.bootstrap':
      return ok(buildDemoBootstrap(monthKey, scope));
    case 'dashboard.summary':
      return ok(buildDemoDashboard(monthKey, scope));
    case 'wallet.list':
      return ok({
        wallets: DEMO_WALLETS,
        partner_personal_allocation: {
          wallet_count: 1,
          total_allocated_balance: 950000,
          monthly_allocation_inflow: 500000,
        },
      });
    case 'tx.list': {
      const txs = buildDemoTransactions(monthKey);
      const walletFilter = typeof payload.wallet_id === 'string' ? payload.wallet_id : '';
      const filtered = walletFilter ? txs.filter((t) => t.wallet_id === walletFilter) : txs;
      return ok({ transactions: filtered, total: filtered.length });
    }
    case 'goal.list':
      return ok({ goals: DEMO_GOALS });
    case 'config.get':
      return ok(buildDemoConfig(monthKey));
    case 'user.list':
      return ok({ users: DEMO_FAMILY_USERS });
    case 'checkin.list':
      return ok({ checkins: DEMO_CHECKINS });
    case 'roulette.list':
      return ok({ rounds: DEMO_ROULETTE });
    case 'milestone.list':
      return ok({ milestones: DEMO_MILESTONES });
    case 'family.daily_state':
      return ok(buildDemoFamilyDailyState());
    case 'family.favorites_get':
      return ok({ favorite_card_ids: ['demo-fav-01'] });
    case 'draft.list':
      return ok({ drafts: buildDemoDrafts(monthKey) });
    case 'obligation.list':
      return ok({ obligations: buildDemoObligations(monthKey) });
    case 'couple.memory_read':
      return ok({
        version: 1,
        updated_at: '2027-01-02T09:00:00.000Z',
        updated_by: 'Keluarga DEMO',
        notes: [
          {
            id: 'demo-mem-01',
            title: 'Komitmen Keuangan Keluarga DEMO',
            body: 'Catat santai harian, evaluasi ringan setiap pekan, dan prioritaskan dana darurat (DEMO).',
            created_at: '2027-01-01T08:00:00.000Z',
            author_name: 'Keluarga DEMO',
          },
        ],
      });
    default:
      return {
        status: 'error',
        code: 'DEMO_VIEW_ONLY',
        message: DEMO_VIEW_ONLY_MESSAGE,
        data: null,
      };
  }
}
