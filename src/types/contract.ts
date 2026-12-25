export type UserRole = 'ADMIN' | 'MEMBER';
export type PlatformRole = 'SUPER_ADMIN' | 'USER';
export type FamilyRole = 'PENDING' | 'KEPALA_KELUARGA' | 'ISTRI' | 'ANAK';
export type StorageMode = 'TRIAL' | 'BYO_SHEETS' | 'BYO_OAUTH_DRIVE';
export type UserStatus = 'ACTIVE' | 'DISABLED';
export type OwnershipType = 'SHARED' | 'PERSONAL';
export type WalletVisibility = 'SHARED' | 'TRANSPARENT' | 'PERSONAL';
export type ScopeFilter = 'ALL' | OwnershipType;
export type WalletStatus = 'ACTIVE' | 'ARCHIVED';
export type GoalStatus = 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
export type TransactionType =
  | 'EXPENSE'
  | 'INCOME'
  | 'TRANSFER'
  | 'GOAL_CONTRIBUTION'
  | 'GOAL_WITHDRAWAL';
export type CategoryKind = 'EXPENSE' | 'INCOME';

export type GasAction =
  | 'health.ping'
  | 'app.bootstrap'
  | 'auth.login_passphrase'
  | 'auth.login_google'
  | 'auth.me'
  | 'auth.logout'
  | 'auth.verify_pin'
  | 'dashboard.summary'
  | 'wallet.list'
  | 'wallet.create'
  | 'wallet.update_meta'
  | 'wallet.archive'
  | 'tx.list'
  | 'tx.create'
  | 'tx.archive'
  | 'receipt.upload'
  | 'goal.list'
  | 'goal.create'
  | 'goal.update_meta'
  | 'goal.archive'
  | 'config.get'
  | 'config.upsert_category'
  | 'config.upsert_budget'
  | 'user.list'
  | 'user.create'
  | 'user.disable'
  | 'checkin.list'
  | 'checkin.create'
  | 'checkin.ack'
  | 'roulette.list'
  | 'roulette.spin'
  | 'milestone.list'
  | 'family.daily_state'
  | 'family.daily_answer'
  | 'family.favorites_get'
  | 'family.favorite_toggle'
  | 'draft.list'
  | 'draft.create'
  | 'draft.approve'
  | 'draft.ignore'
  | 'obligation.list'
  | 'obligation.upsert'
  | 'obligation.toggle_paid'
  | 'obligation.delete'
  | 'couple.memory_read'
  | 'couple.memory_write'
  | 'couple.memory_verify';

export interface GasRequestEnvelope<TPayload = Record<string, unknown>> {
  action: GasAction;
  token: string | null;
  idempotencyKey?: string | null;
  pin?: string | null;
  payload: TPayload;
}

export interface GasResponseMeta {
  serverTime?: string;
  schemaVersion?: string;
  sessionExpired?: boolean;
  remainingAttempts?: number;
  lockoutMinutes?: number;
}

export interface GasResponseEnvelope<TData = unknown> {
  status: 'success' | 'error';
  code: string;
  message: string;
  data: TData | null;
  meta?: GasResponseMeta;
}

export interface UserProfile {
  user_id: string;
  email: string;
  display_name: string;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
  platform_role?: PlatformRole;
  family_role?: FamilyRole;
  family_id?: string | null;
  family_name?: string | null;
  invite_code?: string | null;
  storage_mode?: StorageMode;
  gas_webapp_url?: string | null;
  spreadsheet_id?: string | null;
  trial_tx_limit?: number;
}

export interface WalletRecord {
  wallet_id: string;
  name: string;
  ownership_type: OwnershipType;
  /** TAHAP 4.1: SHARED (bersama), TRANSPARENT (pasangan lihat saja), PERSONAL (pasangan hanya lihat total alokasi) */
  visibility?: WalletVisibility;
  /** True jika dompet ini TRANSPARENT milik pasangan (hanya-baca untuk pengguna saat ini) */
  is_read_only?: boolean;
  owner_user_id: string;
  currency: 'IDR';
  initial_balance: number;
  current_balance: number;
  status: WalletStatus;
  created_at: string;
  updated_at: string;
}

export interface PartnerPersonalAllocationSummary {
  wallet_count: number;
  total_allocated_balance: number;
  monthly_allocation_inflow: number;
}

export interface TransactionRecord {
  tx_id: string;
  idempotency_key: string;
  tx_type: TransactionType;
  wallet_id: string;
  to_wallet_id: string | null;
  goal_id: string | null;
  category_key: string;
  amount: number;
  occurred_at: string;
  month_key: string;
  note: string;
  receipt_file_id: string | null;
  receipt_url: string | null;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  is_archived: boolean;
  archived_at: string | null;
  archived_by: string | null;
}

export interface GoalRecord {
  goal_id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  default_wallet_id: string | null;
  status: GoalStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
  target_date_hint?: string | null;
}

export interface CategoryConfig {
  category_key: string;
  label: string;
  kind: CategoryKind;
  ownership_scope?: OwnershipType;
  is_active: boolean;
}

export interface BudgetConfig {
  category_key: string;
  month_key: string;
  monthly_limit: number;
}

export interface AppConfigData {
  schema_version: string;
  app_name: string;
  currency: 'IDR';
  google_signin_enabled: boolean;
  categories: CategoryConfig[];
  budgets: BudgetConfig[];
}

export interface BudgetUsageRow {
  category_key: string;
  label: string;
  monthly_limit: number;
  spent_amount: number;
  remaining_amount: number;
  usage_percent: number;
}

export interface DashboardSummaryData {
  month_key: string;
  total_active_balance: number;
  total_income: number;
  total_expense: number;
  net_cashflow: number;
  total_budget_limit: number;
  total_budget_spent: number;
  total_budget_remaining: number;
  wallets: WalletRecord[];
  budgets: BudgetUsageRow[];
  goals: GoalRecord[];
  recent_transactions: TransactionRecord[];
  partner_personal_allocation?: PartnerPersonalAllocationSummary;
}

export interface ReceiptUploadResult {
  receipt_file_id: string;
  receipt_url: string;
  file_name: string;
  mime_type: string;
}

export interface AppBootstrapData {
  user: UserProfile;
  month_key: string;
  dashboard: DashboardSummaryData;
  wallets: WalletRecord[];
  goals: GoalRecord[];
  config: AppConfigData;
  transactions: TransactionRecord[];
}

export interface CheckinRecord {
  checkin_id: string;
  week_key: string;
  author_user_id: string;
  author_name?: string;
  mood_score: number;
  highlight_note: string;
  concern_note: string;
  action_item: string;
  partner_ack_by: string | null;
  partner_ack_name?: string | null;
  partner_ack_at: string | null;
  created_at: string;
}

export interface RouletteRoundRecord {
  round_id: string;
  month_key: string;
  budget_cap: number;
  candidates: string[];
  seed_uuid: string;
  selected_index: number;
  selected_option: string;
  spun_by: string;
  spun_by_name?: string;
  created_at: string;
}

export interface MilestoneItem {
  milestone_id: string;
  goal_id: string;
  title: string;
  target_percent: number;
  achieved_at: string | null;
  badge_key: string;
}

export interface GoalMilestoneSummary {
  goal_id: string;
  progress_percent: number;
  achieved_count: number;
  target_date_hint: string | null;
  projection_disclaimer: string | null;
  milestones: MilestoneItem[];
}

export type DraftStatus = 'PENDING' | 'APPROVED' | 'IGNORED';

export interface InboxDraftRecord {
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
  status: DraftStatus;
  created_at: string;
}

export type ObligationKind = 'BILL' | 'GOAL_DEPOSIT' | 'SHARING';

export interface ObligationRecord {
  obligation_id: string;
  kind: ObligationKind;
  title: string;
  amount: number;
  /** Tanggal jatuh tempo dalam bulan (1..31) */
  due_day: number;
  /** Bulan berlaku YYYY-MM */
  month_key: string;
  /** true bila kewajiban bulan ini sudah lunas/dibayarkan */
  is_paid: boolean;
  paid_at: string | null;
  /** true bila uang kewajiban ini masih terhitung di dasar Uang Aman (mis. masuk pos anggaran) */
  included_in_budget: boolean;
  goal_id?: string | null;
  category_key?: string | null;
  /** Penanda sinking fund otomatis biaya tahunan/berkala */
  is_sinking_fund?: boolean;
  sinking_target_amount?: number | null;
  sinking_target_date?: string | null;
  note?: string;
  created_at: string;
  updated_at: string;
}
