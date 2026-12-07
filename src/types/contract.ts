export type UserRole = 'ADMIN' | 'MEMBER';
export type UserStatus = 'ACTIVE' | 'DISABLED';
export type OwnershipType = 'SHARED' | 'PERSONAL';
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
  | 'user.disable';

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
}

export interface WalletRecord {
  wallet_id: string;
  name: string;
  ownership_type: OwnershipType;
  owner_user_id: string;
  currency: 'IDR';
  initial_balance: number;
  current_balance: number;
  status: WalletStatus;
  created_at: string;
  updated_at: string;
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
