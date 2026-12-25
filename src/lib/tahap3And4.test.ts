import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';

import {
  appendNumpadKey,
  evaluateSafeAmountExpression,
  hasArithmeticOperator,
} from './safeAmountCalc.ts';
import {
  clearOfflineTxQueue,
  enqueueOfflineTransaction,
  flushOfflineTxQueue,
  isTransientNetworkFailure,
  readOfflineTxQueue,
} from './offlineTxQueue.ts';
import {
  buildDraftSplitIdempotencyKey,
  buildInitialSplitRows,
  validateDraftSplitRows,
} from './draftSplit.ts';
import {
  SHEETS_HONEST_PRIVACY_NOTE,
  canActorReadWallet,
  canActorWriteWallet,
  computePartnerPersonalAllocation,
  filterVisibleDraftsForActor,
  filterVisibleTransactionsForActor,
  filterVisibleWalletsForActor,
  normalizeWalletVisibility,
} from './walletVisibility.ts';
import {
  AUTO_RELOCK_IDLE_MS,
  HONEST_CHILD_MODE_BOUNDARY_NOTE,
  HONEST_PIN_BOUNDARY_NOTE,
  isChildRestrictedTab,
  shouldAutoRelockOnReturn,
} from './appPinLock.ts';
import type { InboxDraftRecord, TransactionRecord, WalletRecord } from '../types/contract';

// Minimal in-memory localStorage mock for Node test runner
const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (memoryStorage.has(k) ? memoryStorage.get(k)! : null),
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
  },
});

describe('TAHAP 3.1: Safe Inline Amount Calculator & One-Thumb Numpad', () => {
  it('evaluates basic arithmetic expressions accurately (18500+12000 = 30500)', () => {
    const r1 = evaluateSafeAmountExpression('18500+12000');
    assert.equal(r1.ok, true);
    assert.equal(r1.value, 30500);

    const r2 = evaluateSafeAmountExpression('18.500 + 12.000');
    assert.equal(r2.ok, true);
    assert.equal(r2.value, 30500);

    const r3 = evaluateSafeAmountExpression('3×15000+5000');
    assert.equal(r3.ok, true);
    assert.equal(r3.value, 50000);

    const r4 = evaluateSafeAmountExpression('(100000 - 20000) / 4');
    assert.equal(r4.ok, true);
    assert.equal(r4.value, 20000);
  });

  it('rejects division by zero, negative totals, and unsafe inputs without eval/Function', () => {
    assert.equal(evaluateSafeAmountExpression('10000/0').ok, false);
    assert.equal(evaluateSafeAmountExpression('5000-20000').ok, false);
    assert.equal(evaluateSafeAmountExpression('alert(1)').ok, false);
    assert.equal(evaluateSafeAmountExpression('1000+process.exit()').ok, false);

    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/safeAmountCalc.ts'), 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    assert.equal(/\beval\s*\(/.test(codeOnly), false);
    assert.equal(/new\s+Function\b/.test(codeOnly), false);
  });

  it('supports one-thumb numpad key mutations and = evaluation', () => {
    let expr = '';
    expr = appendNumpadKey(expr, '1');
    expr = appendNumpadKey(expr, '8');
    expr = appendNumpadKey(expr, '5');
    expr = appendNumpadKey(expr, '0');
    expr = appendNumpadKey(expr, '0');
    expr = appendNumpadKey(expr, '+');
    expr = appendNumpadKey(expr, '1');
    expr = appendNumpadKey(expr, '2');
    expr = appendNumpadKey(expr, '000');
    assert.equal(hasArithmeticOperator(expr), true);
    assert.equal(appendNumpadKey(expr, '='), '30500');
    assert.equal(appendNumpadKey('120+', '*'), '120*');
    assert.equal(appendNumpadKey('120', 'BACKSPACE'), '12');
    assert.equal(appendNumpadKey('120', 'CLEAR'), '');
  });
});

describe('TAHAP 3.2: Offline Transaction Queue using existing idempotencyKey', () => {
  beforeEach(() => {
    clearOfflineTxQueue();
  });

  it('stores and deduplicates items strictly via idempotencyKey (no client_tx_id)', () => {
    const key = 'idem_test_offline_001';
    const first = enqueueOfflineTransaction({
      idempotencyKey: key,
      payload: { tx_type: 'EXPENSE', amount: 25000, wallet_id: 'wal_1', note: 'Kopi' },
    });
    const dup = enqueueOfflineTransaction({
      idempotencyKey: key,
      payload: { tx_type: 'EXPENSE', amount: 25000, wallet_id: 'wal_1', note: 'Kopi' },
    });

    assert.equal(first.idempotencyKey, key);
    assert.equal(dup.idempotencyKey, key);
    assert.equal('client_tx_id' in first, false);
    assert.equal(readOfflineTxQueue().length, 1);
  });

  it('flushes queued items FIFO with identical idempotencyKey and handles replay/transient/permanent errors', async () => {
    enqueueOfflineTransaction({
      idempotencyKey: 'idem_a',
      payload: { amount: 15000 },
    });
    enqueueOfflineTransaction({
      idempotencyKey: 'idem_b',
      payload: { amount: 20000 },
    });
    enqueueOfflineTransaction({
      idempotencyKey: 'idem_c',
      payload: { amount: 30000 },
    });

    const seenKeys: string[] = [];
    const res = await flushOfflineTxQueue(async (_payload, idempotencyKey) => {
      seenKeys.push(idempotencyKey);
      if (idempotencyKey === 'idem_a') {
        return { status: 'success', code: 'OK', message: 'OK', data: {} };
      }
      if (idempotencyKey === 'idem_b') {
        return { status: 'success', code: 'IDEMPOTENT_REPLAY', message: 'Replay', data: {} };
      }
      return { status: 'error', code: 'ERR_NETWORK', message: 'Offline', data: null };
    });

    assert.deepEqual(seenKeys, ['idem_a', 'idem_b', 'idem_c']);
    assert.equal(res.sent, 1);
    assert.equal(res.replayed, 1);
    assert.equal(res.stillPending, 1);
    assert.equal(res.failedPermanent, 0);
    assert.equal(readOfflineTxQueue()[0]?.idempotencyKey, 'idem_c');
    assert.equal(readOfflineTxQueue()[0]?.status, 'PENDING');
    assert.equal(isTransientNetworkFailure({ status: 'error', code: 'ERR_LOCK_TIMEOUT' }), true);
    assert.equal(isTransientNetworkFailure({ status: 'error', code: 'FORBIDDEN' }), false);
  });
});

describe('TAHAP 3.3: InboxDrafts Split Validation & Deterministic Keys', () => {
  it('builds 2 balanced initial rows and validates total sum strictly', () => {
    const rows = buildInitialSplitRows({
      totalAmount: 100000,
      primaryCategoryKey: 'belanja_dapur',
      secondaryCategoryKey: 'kesehatan',
      baseNote: 'Supermarket',
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].amount + rows[1].amount, 100000);
    assert.equal(validateDraftSplitRows(100000, rows).ok, true);

    const mismatched = [
      { ...rows[0], amount: 40000 },
      { ...rows[1], amount: 50000 },
    ];
    const check = validateDraftSplitRows(100000, mismatched);
    assert.equal(check.ok, false);
    assert.equal(check.remainingAmount, 10000);

    assert.equal(buildDraftSplitIdempotencyKey('drf_99', 0), 'draft_split_drf_99_p1');
    assert.equal(buildDraftSplitIdempotencyKey('drf_99', 1), 'draft_split_drf_99_p2');
  });
});

describe('TAHAP 4.1 & 4.2: Wallet Visibility (SHARED | TRANSPARENT | PERSONAL) & SQL Safety', () => {
  const wallets: WalletRecord[] = [
    {
      wallet_id: 'w_shared',
      name: 'BCA Bersama',
      ownership_type: 'SHARED',
      visibility: 'SHARED',
      owner_user_id: 'u_suami',
      currency: 'IDR',
      initial_balance: 1_000_000,
      current_balance: 2_000_000,
      status: 'ACTIVE',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      wallet_id: 'w_transparent',
      name: 'GoPay Suami',
      ownership_type: 'PERSONAL',
      visibility: 'TRANSPARENT',
      owner_user_id: 'u_suami',
      currency: 'IDR',
      initial_balance: 500_000,
      current_balance: 750_000,
      status: 'ACTIVE',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      wallet_id: 'w_personal_suami',
      name: 'Kantong Rahasia Suami',
      ownership_type: 'PERSONAL',
      visibility: 'PERSONAL',
      owner_user_id: 'u_suami',
      currency: 'IDR',
      initial_balance: 300_000,
      current_balance: 900_000,
      status: 'ACTIVE',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      wallet_id: 'w_anak',
      name: 'Celengan Anak',
      ownership_type: 'PERSONAL',
      visibility: 'PERSONAL',
      owner_user_id: 'u_anak',
      currency: 'IDR',
      initial_balance: 100_000,
      current_balance: 150_000,
      status: 'ACTIVE',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];

  const txs: TransactionRecord[] = [
    {
      tx_id: 'tx_1',
      idempotency_key: 'k1',
      tx_type: 'EXPENSE',
      wallet_id: 'w_shared',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'belanja_dapur',
      amount: 100_000,
      occurred_at: '2026-12-10T10:00:00Z',
      month_key: '2026-12',
      note: 'Belanja sayur',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u_suami',
      created_at: '2026-12-10T10:00:00Z',
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_2',
      idempotency_key: 'k2',
      tx_type: 'EXPENSE',
      wallet_id: 'w_transparent',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'transport',
      amount: 50_000,
      occurred_at: '2026-12-10T11:00:00Z',
      month_key: '2026-12',
      note: 'Ojek online',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u_suami',
      created_at: '2026-12-10T11:00:00Z',
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_3',
      idempotency_key: 'k3',
      tx_type: 'TRANSFER',
      wallet_id: 'w_shared',
      to_wallet_id: 'w_personal_suami',
      goal_id: null,
      category_key: 'transfer_dompet',
      amount: 400_000,
      occurred_at: '2026-12-05T10:00:00Z',
      month_key: '2026-12',
      note: 'Alokasi bulanan',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u_suami',
      created_at: '2026-12-05T10:00:00Z',
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
    {
      tx_id: 'tx_4',
      idempotency_key: 'k4',
      tx_type: 'EXPENSE',
      wallet_id: 'w_personal_suami',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'spending_lainnya',
      amount: 90_000,
      occurred_at: '2026-12-06T10:00:00Z',
      month_key: '2026-12',
      note: 'Pengeluaran pribadi suami',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u_suami',
      created_at: '2026-12-06T10:00:00Z',
      is_archived: false,
      archived_at: null,
      archived_by: null,
    },
  ];

  const drafts: InboxDraftRecord[] = [
    {
      draft_id: 'd_shared',
      source_type: 'GMAIL_SYNC',
      source_ref: 'ref1',
      detected_wallet_id: 'w_shared',
      tx_type: 'EXPENSE',
      amount: 50_000,
      occurred_at: '2026-12-10T09:00:00Z',
      merchant_or_note: 'PLN',
      suggested_category_key: 'tagihan',
      raw_snippet: 'PLN',
      status: 'PENDING',
      created_at: '2026-12-10T09:00:00Z',
    },
    {
      draft_id: 'd_personal',
      source_type: 'GMAIL_SYNC',
      source_ref: 'ref2',
      detected_wallet_id: 'w_personal_suami',
      tx_type: 'EXPENSE',
      amount: 75_000,
      occurred_at: '2026-12-10T09:30:00Z',
      merchant_or_note: 'Hobi rahasia',
      suggested_category_key: 'spending_lainnya',
      raw_snippet: 'Hobi',
      status: 'PENDING',
      created_at: '2026-12-10T09:30:00Z',
    },
  ];

  it('enforces SHARED read/write, TRANSPARENT read-only, PERSONAL hidden details + aggregate allocation for partner', () => {
    const istri = { userId: 'u_istri', familyRole: 'ISTRI' as const };
    const visibleWallets = filterVisibleWalletsForActor(wallets, istri);
    const ids = visibleWallets.map((w) => w.wallet_id);

    assert.deepEqual(ids, ['w_shared', 'w_transparent']);
    assert.equal(visibleWallets.find((w) => w.wallet_id === 'w_shared')?.is_read_only, false);
    assert.equal(visibleWallets.find((w) => w.wallet_id === 'w_transparent')?.is_read_only, true);

    assert.equal(canActorReadWallet(wallets[2], istri), false);
    assert.equal(canActorWriteWallet(wallets[1], istri), false);
    assert.equal(canActorWriteWallet(wallets[0], istri), true);

    // Partner sees ONLY aggregate total alokasi of partner personal wallets
    const alloc = computePartnerPersonalAllocation(wallets, txs, istri, '2026-12');
    assert.equal(alloc.wallet_count, 2); // w_personal_suami + w_anak
    assert.equal(alloc.total_allocated_balance, 1_050_000);
    assert.equal(alloc.monthly_allocation_inflow, 400_000);

    // Transactions & drafts on PERSONAL partner wallet do not leak
    const visibleTxs = filterVisibleTransactionsForActor(txs, wallets, istri);
    assert.deepEqual(visibleTxs.map((t) => t.tx_id), ['tx_1', 'tx_2', 'tx_3']);

    const visibleDrafts = filterVisibleDraftsForActor(drafts, wallets, istri);
    assert.deepEqual(visibleDrafts.map((d) => d.draft_id), ['d_shared']);
  });

  it('isolates ANAK role to own wallets only and defaults legacy empty visibility to SHARED', () => {
    const anak = { userId: 'u_anak', familyRole: 'ANAK' as const };
    const visibleWallets = filterVisibleWalletsForActor(wallets, anak);
    assert.deepEqual(visibleWallets.map((w) => w.wallet_id), ['w_anak']);
    assert.equal(computePartnerPersonalAllocation(wallets, txs, anak, '2026-12').wallet_count, 0);
    assert.equal(normalizeWalletVisibility(undefined), 'SHARED');
    assert.equal(normalizeWalletVisibility(''), 'SHARED');
    assert.equal(SHEETS_HONEST_PRIVACY_NOTE.includes('Google Drive'), true);
  });

  it('SQL migration v3.1.4 is idempotent, enables RLS/trigger/RPC, and never restores full GRANT on profiles/families', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/sakuruma_supabase_migration_v3_1_4_wallet_visibility.sql'),
      'utf8'
    );
    assert.equal(sql.includes("ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'SHARED'"), true);
    assert.equal(sql.includes('sakuruma_can_read_wallet'), true);
    assert.equal(sql.includes('sakuruma_can_write_wallet'), true);
    assert.equal(sql.includes('trg_enforce_trial_tx_wallet_write_access'), true);
    assert.equal(sql.includes('trial_get_partner_personal_allocation'), true);
    assert.equal(/GRANT\s+(ALL|INSERT|DELETE)\s+ON\s+public\.(profiles|families)/i.test(sql), false);
  });
});

describe('TAHAP 4.3: Honest PIN & Child Mode Boundaries', () => {
  it('enforces child restricted tabs and auto-relock timing cleanly', () => {
    assert.equal(isChildRestrictedTab('budgets', 'ANAK'), true);
    assert.equal(isChildRestrictedTab('settings', 'ANAK'), true);
    assert.equal(isChildRestrictedTab('dashboard', 'ANAK'), false);
    assert.equal(isChildRestrictedTab('budgets', 'ISTRI'), false);

    assert.equal(shouldAutoRelockOnReturn(0, Date.now()), false);
    assert.equal(shouldAutoRelockOnReturn(1000, 1000 + AUTO_RELOCK_IDLE_MS - 1), false);
    assert.equal(shouldAutoRelockOnReturn(1000, 1000 + AUTO_RELOCK_IDLE_MS), true);

    assert.equal(HONEST_PIN_BOUNDARY_NOTE.includes('Google Drive'), true);
    assert.equal(HONEST_CHILD_MODE_BOUNDARY_NOTE.includes('di dalam aplikasi'), true);
  });
});
