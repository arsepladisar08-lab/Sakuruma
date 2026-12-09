import assert from 'node:assert/strict';
import test from 'node:test';
import { getVisibleQuickCategories, groupAndFilterWallets } from './pickerHelpers.ts';

const SAMPLE_CATEGORIES = [
  { category_key: 'belanja_dapur', label: 'Belanja Dapur' },
  { category_key: 'makan_luar', label: 'Makan Luar' },
  { category_key: 'tagihan', label: 'Tagihan' },
  { category_key: 'transport', label: 'Transport' },
  { category_key: 'kesehatan', label: 'Kesehatan' },
  { category_key: 'pendidikan', label: 'Pendidikan' },
];

const SAMPLE_WALLETS = [
  { wallet_id: 'w1', name: 'BCA Bersama', ownership_type: 'SHARED' as const },
  { wallet_id: 'w2', name: 'Mandiri Belanja', ownership_type: 'SHARED' as const },
  { wallet_id: 'w3', name: 'GoPay Suami', ownership_type: 'PERSONAL' as const },
  { wallet_id: 'w4', name: 'OVO Istri', ownership_type: 'PERSONAL' as const },
  { wallet_id: 'w5', name: 'Tunai Rumah', ownership_type: 'SHARED' as const },
];

test('getVisibleQuickCategories collapses list to maxCollapsed and counts hidden', () => {
  const res = getVisibleQuickCategories(SAMPLE_CATEGORIES, 'belanja_dapur', false, 4);
  assert.equal(res.visible.length, 4);
  assert.equal(res.hiddenCount, 2);
  assert.equal(res.hasMore, true);
  assert.deepEqual(
    res.visible.map((c) => c.category_key),
    ['belanja_dapur', 'makan_luar', 'tagihan', 'transport']
  );
});

test('getVisibleQuickCategories keeps selected category visible when outside top N', () => {
  const res = getVisibleQuickCategories(SAMPLE_CATEGORIES, 'pendidikan', false, 4);
  assert.equal(res.visible.length, 4);
  assert.equal(res.hiddenCount, 2);
  assert.equal(res.visible.some((c) => c.category_key === 'pendidikan'), true);
});

test('getVisibleQuickCategories returns full list when expanded', () => {
  const res = getVisibleQuickCategories(SAMPLE_CATEGORIES, 'belanja_dapur', true, 4);
  assert.equal(res.visible.length, 6);
  assert.equal(res.hiddenCount, 0);
  assert.equal(res.hasMore, true);
});

test('groupAndFilterWallets separates shared and personal buckets cleanly', () => {
  const grouped = groupAndFilterWallets(SAMPLE_WALLETS, '');
  assert.equal(grouped.shared.length, 3);
  assert.equal(grouped.personal.length, 2);
  assert.equal(grouped.totalMatches, 5);
});

test('groupAndFilterWallets filters by wallet name or Indonesian scope keyword', () => {
  const byName = groupAndFilterWallets(SAMPLE_WALLETS, 'gopay');
  assert.equal(byName.totalMatches, 1);
  assert.equal(byName.personal[0].wallet_id, 'w3');

  const byScope = groupAndFilterWallets(SAMPLE_WALLETS, 'pribadi');
  assert.equal(byScope.totalMatches, 2);
  assert.equal(byScope.shared.length, 0);
  assert.equal(byScope.personal.length, 2);
});
