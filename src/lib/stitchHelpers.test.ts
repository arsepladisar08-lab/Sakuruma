import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthlyReport,
  cycleDeckIndex,
  formatCompactIdr,
  formatMonthNameOnly,
  getCategoryMeta,
  getDailyAverage,
  getGoalVisual,
  getWalletVisual,
} from './stitchHelpers.ts';
import type { DashboardSummaryData, TransactionRecord } from '../types/contract.ts';

test('cycleDeckIndex wraps forward and backward cleanly', () => {
  assert.equal(cycleDeckIndex(0, 1, 3), 1);
  assert.equal(cycleDeckIndex(2, 1, 3), 0);
  assert.equal(cycleDeckIndex(0, -1, 3), 2);
  assert.equal(cycleDeckIndex(1, -5, 3), 2);
  assert.equal(cycleDeckIndex(0, 1, 0), 0);
});

test('getCategoryMeta maps household categories to Stitch Material Symbols and tones', () => {
  assert.deepEqual(getCategoryMeta('belanja_dapur', 'EXPENSE'), {
    icon: 'shopping_basket',
    tone: 'primary',
  });
  assert.deepEqual(getCategoryMeta('listrik_air', 'EXPENSE'), {
    icon: 'bolt',
    tone: 'warning',
  });
  assert.deepEqual(getCategoryMeta('gaji_bulanan', 'INCOME'), {
    icon: 'payments',
    tone: 'income',
  });
  assert.deepEqual(getCategoryMeta('transfer', 'TRANSFER'), {
    icon: 'swap_horiz',
    tone: 'neutral',
  });
});

test('getGoalVisual and getWalletVisual return expected Stitch visuals', () => {
  assert.deepEqual(getGoalVisual('Dana Darurat Keluarga', 0), {
    icon: 'shield',
    tone: 'primary',
  });
  assert.deepEqual(getGoalVisual('Liburan Akhir Tahun', 1), {
    icon: 'flight_takeoff',
    tone: 'income',
  });
  assert.deepEqual(getWalletVisual('Rekening BCA Utama', 'SHARED'), {
    icon: 'account_balance',
    tone: 'primary',
  });
  assert.deepEqual(getWalletVisual('GoPay Pribadi', 'PERSONAL'), {
    icon: 'smartphone',
    tone: 'neutral',
  });
});

test('formatCompactIdr and formatMonthNameOnly format Indonesian outputs cleanly', () => {
  assert.equal(formatCompactIdr(12_500_000), 'Rp 12,5 jt');
  assert.equal(formatCompactIdr(350_000), 'Rp 350 rb');
  assert.equal(formatMonthNameOnly('2026-12').toLowerCase(), 'desember');
});

test('getDailyAverage divides by elapsed days for current month and total days for past month', () => {
  const dec10 = new Date(2026, 11, 10);
  assert.equal(getDailyAverage(1_000_000, '2026-12', dec10), 100_000);
  assert.equal(getDailyAverage(3_000_000, '2026-11', dec10), 100_000);
  assert.equal(getDailyAverage(0, '2026-12', dec10), 0);
});

test('buildMonthlyReport aggregates top 3 categories and member splits from real data', () => {
  const summary: DashboardSummaryData = {
    month_key: '2026-12',
    total_active_balance: 28_500_000,
    total_income: 18_500_000,
    total_expense: 11_250_000,
    net_cashflow: 7_250_000,
    total_budget_limit: 4_500_000,
    total_budget_spent: 3_650_000,
    total_budget_remaining: 850_000,
    wallets: [],
    budgets: [
      {
        category_key: 'belanja_dapur',
        label: 'Belanja Dapur',
        monthly_limit: 3_000_000,
        spent_amount: 2_450_000,
        remaining_amount: 550_000,
        usage_percent: 82,
      },
      {
        category_key: 'listrik_air',
        label: 'Listrik & Air',
        monthly_limit: 1_500_000,
        spent_amount: 1_200_000,
        remaining_amount: 300_000,
        usage_percent: 80,
      },
    ],
    goals: [],
    recent_transactions: [],
  };

  const txs: TransactionRecord[] = [
    {
      tx_id: '1',
      idempotency_key: 'idem-1',
      occurred_at: '2026-12-06T08:00:00Z',
      month_key: '2026-12',
      tx_type: 'EXPENSE',
      amount: 6_000_000,
      wallet_id: 'w1',
      to_wallet_id: null,
      category_key: 'belanja_dapur',
      goal_id: null,
      note: 'Belanja bulanan',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u1',
      created_by_name: 'Suami',
      is_archived: false,
      archived_at: null,
      archived_by: null,
      created_at: '2026-12-06T08:00:00Z',
    },
    {
      tx_id: '2',
      idempotency_key: 'idem-2',
      occurred_at: '2026-12-05T08:00:00Z',
      month_key: '2026-12',
      tx_type: 'EXPENSE',
      amount: 4_000_000,
      wallet_id: 'w1',
      to_wallet_id: null,
      category_key: 'listrik_air',
      goal_id: null,
      note: 'Tagihan rumah',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u2',
      created_by_name: 'Istri',
      is_archived: false,
      archived_at: null,
      archived_by: null,
      created_at: '2026-12-05T08:00:00Z',
    },
  ];

  const report = buildMonthlyReport(summary, txs, '2026-12');
  assert.equal(report.netAmount, 7_250_000);
  assert.equal(report.topCategories.length, 2);
  assert.equal(report.topCategories[0].categoryKey, 'belanja_dapur');
  assert.equal(report.memberSplits.length, 2);
  assert.equal(report.memberSplits[0].name, 'Suami');
  assert.equal(report.memberSplits[0].percent, 60);
  assert.equal(report.memberSplits[1].percent, 40);
  assert.match(report.copyText, /Laporan Desember Sakuruma/i);
});
