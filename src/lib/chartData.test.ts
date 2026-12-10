import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCashflowAreaSeries,
  buildCategoryDonutSegments,
  buildWalletShareSegments,
} from './chartData.ts';
import type { BudgetUsageRow, TransactionRecord, WalletRecord } from '../types/contract.ts';

function makeTx(partial: Partial<TransactionRecord>): TransactionRecord {
  const occurredAt = partial.occurred_at || '2026-04-03T10:00:00Z';
  return {
    tx_id: 'tx_1',
    idempotency_key: 'idem_1',
    tx_type: 'EXPENSE',
    wallet_id: 'w_1',
    to_wallet_id: null,
    goal_id: null,
    category_key: 'food',
    amount: 100000,
    occurred_at: occurredAt,
    month_key: occurredAt.slice(0, 7),
    note: '',
    receipt_file_id: null,
    receipt_url: null,
    created_by: 'u_1',
    created_by_name: 'Ayah',
    created_at: occurredAt,
    is_archived: false,
    archived_at: null,
    archived_by: null,
    ...partial,
  };
}

test('buildCashflowAreaSeries groups income and expense into 6 five-day buckets and ignores archived/transfers', () => {
  const series = buildCashflowAreaSeries(
    [
      makeTx({ tx_id: '1', occurred_at: '2026-04-02T09:00:00Z', tx_type: 'INCOME', amount: 5000000 }),
      makeTx({ tx_id: '2', occurred_at: '2026-04-04T12:00:00Z', tx_type: 'EXPENSE', amount: 250000 }),
      makeTx({ tx_id: '3', occurred_at: '2026-04-12T15:00:00Z', tx_type: 'EXPENSE', amount: 400000 }),
      makeTx({ tx_id: '4', occurred_at: '2026-04-28T18:00:00Z', tx_type: 'EXPENSE', amount: 300000 }),
      makeTx({ tx_id: '5', occurred_at: '2026-04-28T19:00:00Z', tx_type: 'EXPENSE', amount: 999999, is_archived: true }),
      makeTx({ tx_id: '6', occurred_at: '2026-04-14T10:00:00Z', tx_type: 'TRANSFER', amount: 500000 }),
      makeTx({ tx_id: '7', occurred_at: '2026-03-14T10:00:00Z', tx_type: 'EXPENSE', amount: 750000 }),
    ],
    '2026-04'
  );

  assert.equal(series.length, 6);
  assert.equal(series[0].label, '1–5');
  assert.equal(series[0].income, 5000000);
  assert.equal(series[0].expense, 250000);
  assert.equal(series[2].label, '11–15');
  assert.equal(series[2].expense, 400000);
  assert.equal(series[5].label, '26–31');
  assert.equal(series[5].expense, 300000);
});

test('buildCategoryDonutSegments aggregates top N categories and folds remainder into Lainnya', () => {
  const budgets: BudgetUsageRow[] = [
    { category_key: 'food', label: 'Makan', monthly_limit: 2000000, spent_amount: 1000000, remaining_amount: 1000000, usage_percent: 50 },
    { category_key: 'bills', label: 'Tagihan', monthly_limit: 1000000, spent_amount: 500000, remaining_amount: 500000, usage_percent: 50 },
    { category_key: 'transport', label: 'Transport', monthly_limit: 500000, spent_amount: 200000, remaining_amount: 300000, usage_percent: 40 },
    { category_key: 'health', label: 'Kesehatan', monthly_limit: 500000, spent_amount: 150000, remaining_amount: 350000, usage_percent: 30 },
    { category_key: 'kids', label: 'Anak', monthly_limit: 500000, spent_amount: 100000, remaining_amount: 400000, usage_percent: 20 },
    { category_key: 'fun', label: 'Hiburan', monthly_limit: 500000, spent_amount: 30000, remaining_amount: 470000, usage_percent: 6 },
    { category_key: 'other', label: 'Lain', monthly_limit: 500000, spent_amount: 20000, remaining_amount: 480000, usage_percent: 4 },
  ];

  const segments = buildCategoryDonutSegments(budgets, [], 5);
  assert.equal(segments.length, 6);
  assert.equal(segments[0].label, 'Makan');
  assert.equal(segments[0].percent, 50);
  assert.equal(segments[5].label, 'Lainnya');
  assert.equal(segments[5].amount, 50000);

  const fallback = buildCategoryDonutSegments([], [
    makeTx({ tx_id: 'f1', category_key: 'food', amount: 300000 }),
    makeTx({ tx_id: 'f2', category_key: 'transport', amount: 100000 }),
    makeTx({ tx_id: 'f3', category_key: 'food', amount: 900000, is_archived: true }),
  ]);
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].label, 'Makan & Minum');
  assert.equal(fallback[0].percent, 75);
});

test('buildWalletShareSegments computes wallet percentages and excludes zero or archived wallets', () => {
  const wallets: WalletRecord[] = [
    { wallet_id: 'w1', name: 'BCA Bersama', ownership_type: 'SHARED', owner_user_id: 'u1', currency: 'IDR', initial_balance: 0, current_balance: 6000000, status: 'ACTIVE', created_at: '', updated_at: '' },
    { wallet_id: 'w2', name: 'GoPay', ownership_type: 'PERSONAL', owner_user_id: 'u1', currency: 'IDR', initial_balance: 0, current_balance: 4000000, status: 'ACTIVE', created_at: '', updated_at: '' },
    { wallet_id: 'w3', name: 'Kosong', ownership_type: 'PERSONAL', owner_user_id: 'u1', currency: 'IDR', initial_balance: 0, current_balance: 0, status: 'ACTIVE', created_at: '', updated_at: '' },
    { wallet_id: 'w4', name: 'Arsip', ownership_type: 'PERSONAL', owner_user_id: 'u1', currency: 'IDR', initial_balance: 0, current_balance: 5000000, status: 'ARCHIVED', created_at: '', updated_at: '' },
  ];

  const segments = buildWalletShareSegments(wallets);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].label, 'BCA Bersama');
  assert.equal(segments[0].percent, 60);
  assert.equal(segments[1].percent, 40);
});
