import test from 'node:test';
import assert from 'node:assert/strict';
import type { DashboardSummaryData } from '../types/contract';

// Polyfill minimal WebSocket untuk Node <22 agar @supabase/supabase-js tidak melempar saat import
if (typeof (globalThis as Record<string, unknown>).WebSocket === 'undefined') {
  (globalThis as Record<string, unknown>).WebSocket = class DummyWebSocket {};
}

const {
  FRESH_READ_TTL_MS,
  getCachedGas,
  getFreshCachedGas,
  invalidateGasCache,
  isSheetsQuotaResponse,
  primeCacheFromDashboardSummary,
  setCachedGas,
} = await import('./gasClient.ts');

test('getFreshCachedGas returns fresh entry within TTL and null after invalidation', () => {
  invalidateGasCache();
  setCachedGas('wallet.list', {}, { wallets: [{ wallet_id: 'w1', name: 'BCA' }] });

  const fresh = getFreshCachedGas<{ wallets: Array<{ wallet_id: string }> }>('wallet.list', {}, FRESH_READ_TTL_MS);
  assert.ok(fresh, 'Expected fresh cache hit');
  assert.equal(fresh.wallets[0].wallet_id, 'w1');

  const expired = getFreshCachedGas('wallet.list', {}, 0);
  assert.equal(expired, null, 'Expected null when maxAgeMs is 0');

  invalidateGasCache();
  assert.equal(getFreshCachedGas('wallet.list', {}), null);
  assert.equal(getCachedGas('wallet.list', {}), null);
});

test('primeCacheFromDashboardSummary primes wallet.list and goal.list only for ALL scope', () => {
  invalidateGasCache();
  const mockSummary = {
    month_key: '2026-12',
    total_active_balance: 5000000,
    total_income: 10000000,
    total_expense: 5000000,
    net_cashflow: 5000000,
    total_budget_limit: 6000000,
    total_budget_spent: 5000000,
    total_budget_remaining: 1000000,
    wallets: [
      {
        wallet_id: 'w_shared_1',
        name: 'Kas Keluarga',
        ownership_type: 'SHARED',
        owner_user_id: 'u1',
        currency: 'IDR',
        initial_balance: 1000000,
        current_balance: 5000000,
        status: 'ACTIVE',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    budgets: [],
    goals: [
      {
        goal_id: 'g_1',
        title: 'Dana Darurat',
        target_amount: 20000000,
        current_amount: 5000000,
        default_wallet_id: 'w_shared_1',
        status: 'ACTIVE',
        created_by: 'u1',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        target_date_hint: null,
      },
    ],
    recent_transactions: [],
  } as unknown as DashboardSummaryData;

  // Subset scope must NOT prime full wallet.list / goal.list
  primeCacheFromDashboardSummary({ month_key: '2026-12', scope: 'PERSONAL' }, mockSummary);
  assert.equal(getFreshCachedGas('wallet.list', {}), null);
  assert.equal(getFreshCachedGas('goal.list', {}), null);

  // ALL scope primes both caches
  primeCacheFromDashboardSummary({ month_key: '2026-12', scope: 'ALL' }, mockSummary);
  const primedWallets = getFreshCachedGas<{ wallets: Array<{ wallet_id: string }> }>('wallet.list', {});
  const primedGoals = getFreshCachedGas<{ goals: Array<{ goal_id: string }> }>('goal.list', {});
  assert.equal(primedWallets?.wallets.length, 1);
  assert.equal(primedWallets?.wallets[0].wallet_id, 'w_shared_1');
  assert.equal(primedGoals?.goals.length, 1);
  assert.equal(primedGoals?.goals[0].goal_id, 'g_1');
});

test('isSheetsQuotaResponse detects ERR_SHEETS_QUOTA and raw Google Sheets 429 quota messages', () => {
  assert.equal(
    isSheetsQuotaResponse({
      status: 'error',
      code: 'ERR_SHEETS_QUOTA',
      message: 'Kuota baca padat',
      data: null,
    }),
    true
  );

  assert.equal(
    isSheetsQuotaResponse({
      status: 'error',
      code: 'ERR_DRIVE_PROXY',
      message:
        "Quota exceeded for quota metric 'Read requests' and limit 'Read requests per minute per user' of service 'sheets.googleapis.com' for consumer 'project_number:70948235281'.",
      data: null,
    }),
    true
  );

  assert.equal(
    isSheetsQuotaResponse({
      status: 'error',
      code: 'ERR_VALIDATION',
      message: 'Nominal wajib lebih dari 0.',
      data: null,
    }),
    false
  );
});
