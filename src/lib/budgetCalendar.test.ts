import assert from 'node:assert/strict';
import test from 'node:test';
import type { TransactionRecord } from '../types/contract.ts';
import { buildBudgetCalendarMonth, getDefaultSelectedDay } from './budgetCalendar.ts';

function makeTx(partial: Partial<TransactionRecord> & { tx_id: string; occurred_at: string }): TransactionRecord {
  return {
    tx_id: partial.tx_id,
    tx_type: partial.tx_type ?? 'EXPENSE',
    wallet_id: 'wal_shared',
    to_wallet_id: null,
    goal_id: null,
    category_key: partial.category_key ?? 'makan_dapur',
    amount: partial.amount ?? 100000,
    occurred_at: partial.occurred_at,
    note: partial.note ?? 'Catatan',
    receipt_url: null,
    created_by: 'u1',
    created_by_name: 'Suami',
    created_at: partial.occurred_at,
    is_archived: partial.is_archived ?? false,
  };
}

test('buildBudgetCalendarMonth generates accurate December 2026 grid and dot tones', () => {
  const txs: TransactionRecord[] = [
    makeTx({ tx_id: '1', tx_type: 'INCOME', category_key: 'gaji_bulanan', amount: 12000000, occurred_at: '2026-12-01T08:00:00Z' }),
    makeTx({ tx_id: '2', tx_type: 'EXPENSE', category_key: 'makan_dapur', amount: 245000, occurred_at: '2026-12-07T10:00:00Z' }),
    makeTx({ tx_id: '3', tx_type: 'EXPENSE', category_key: 'utilitas_rumah', amount: 620000, occurred_at: '2026-12-10T11:00:00Z', note: 'Tagihan listrik' }),
    makeTx({ tx_id: '4', tx_type: 'EXPENSE', amount: 99999, occurred_at: '2026-12-15T11:00:00Z', is_archived: true }),
    makeTx({ tx_id: '5', tx_type: 'EXPENSE', amount: 50000, occurred_at: '2026-11-28T11:00:00Z' }),
  ];

  // Dec 1, 2026 is Tuesday (day index 2) and has 31 days
  const cal = buildBudgetCalendarMonth('2026-12', txs, new Date(2026, 11, 7));
  assert.equal(cal.leadingEmptyDays, 2);
  assert.equal(cal.daysInMonth, 31);
  assert.equal(cal.days[0].dotTone, 'income');
  assert.equal(cal.days[6].dotTone, 'primary');
  assert.equal(cal.days[6].isToday, true);
  assert.equal(cal.days[9].dotTone, 'warning');
  assert.equal(cal.days[14].transactions.length, 0); // archived excluded
  assert.equal(getDefaultSelectedDay(cal), 7);
});

test('getDefaultSelectedDay falls back to latest active day when today is outside month', () => {
  const txs = [
    makeTx({ tx_id: 'a', occurred_at: '2026-10-04T09:00:00Z' }),
    makeTx({ tx_id: 'b', occurred_at: '2026-10-18T09:00:00Z' }),
  ];
  const cal = buildBudgetCalendarMonth('2026-10', txs, new Date(2026, 11, 7));
  assert.equal(getDefaultSelectedDay(cal), 18);
});
