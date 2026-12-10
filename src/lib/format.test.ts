import assert from 'node:assert/strict';
import test from 'node:test';
import { getTodayDateKey, shiftMonthKey } from './format.ts';

test('getTodayDateKey memakai tanggal LOKAL (bukan UTC)', () => {
  // 2 dini hari waktu lokal: toISOString() pada zona UTC+7 akan memberi hari sebelumnya
  const d = new Date(2026, 11, 10, 2, 0, 0);
  assert.equal(getTodayDateKey(d), '2026-12-10');
});

test('getTodayDateKey mengisi nol untuk bulan & hari satu digit', () => {
  assert.equal(getTodayDateKey(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});

test('shiftMonthKey lintas tahun', () => {
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2027-01', -1), '2026-12');
});
