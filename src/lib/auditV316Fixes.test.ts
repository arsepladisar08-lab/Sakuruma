import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  clearOfflineTxQueue,
  countPendingOfflineTxForUser,
  enqueueOfflineTransaction,
  flushOfflineTxQueue,
  mergeOfflineQueueMutations,
  readOfflineTxQueue,
  readOfflineTxQueueForUser,
} from './offlineTxQueue.ts';
import { handleDriveObligationAction, type SheetIoDeps } from '../../supabase/functions/google-drive-proxy/obligations.ts';
import { handleTrialObligationAction } from './trialObligationsHandler.ts';
import {
  evaluateLifetimeAccess,
  FREE_DAILY_SCAN_LIMIT,
  LIFETIME_DAILY_SCAN_LIMIT,
} from './lifetimeGate.ts';
import {
  clearGameModeLock,
  isGameModeLocked,
  persistGameModeLock,
  readGameModeLockState,
  unlockGameModeWithPin,
} from './gameModeLock.ts';
import { mergeSyiarEventsWithPayoutAccounts } from './syiarPayout.ts';
import {
  findLegacyPersonalSharedWallets,
  markLegacyWalletVisibilityResolved,
} from './legacyWalletVisibilityPrompt.ts';
import type { GasResponseEnvelope, WalletRecord } from '../types/contract.ts';

// Minimal in-memory localStorage mock for Node test runner
function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

function makeSuccessEnv(code: 'OK' | 'IDEMPOTENT_REPLAY' = 'OK'): GasResponseEnvelope<unknown> {
  return {
    status: 'success',
    code,
    message: 'OK',
    data: { ok: true },
    meta: { serverTime: new Date().toISOString(), schemaVersion: 'test' },
  };
}

describe('Audit v3.1.6 #1 — flushOfflineTxQueue preserves items enqueued during async sync', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    clearOfflineTxQueue();
  });

  it('keeps new item enqueued mid-flight when flushing an earlier item', async () => {
    enqueueOfflineTransaction({
      idempotencyKey: 'tx_initial_1',
      userId: 'user_a',
      payload: { amount: 15000, note: 'Parkir' },
    });

    const sentKeys: string[] = [];
    const summary = await flushOfflineTxQueue(
      async (_payload, key) => {
        sentKeys.push(key);
        // Simulasikan transaksi baru masuk ke antrean SAAT tx_initial_1 sedang dikirim
        enqueueOfflineTransaction({
          idempotencyKey: 'tx_concurrent_2',
          userId: 'user_a',
          payload: { amount: 25000, note: 'Kopi saat sinkron' },
        });
        await Promise.resolve();
        return makeSuccessEnv('OK');
      },
      { userId: 'user_a' }
    );

    assert.equal(summary.sent, 1);
    assert.deepEqual(sentKeys, ['tx_initial_1']);

    const remaining = readOfflineTxQueue();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].idempotencyKey, 'tx_concurrent_2');
    assert.equal(remaining[0].status, 'PENDING');
    assert.equal(remaining[0].userId, 'user_a');
  });

  it('keeps both failed transient item and concurrently enqueued item intact', async () => {
    enqueueOfflineTransaction({
      idempotencyKey: 'tx_flaky_1',
      userId: 'user_a',
      payload: { amount: 50000 },
    });

    const summary = await flushOfflineTxQueue(
      async () => {
        enqueueOfflineTransaction({
          idempotencyKey: 'tx_concurrent_3',
          userId: 'user_a',
          payload: { amount: 12000 },
        });
        throw new TypeError('Failed to fetch');
      },
      { userId: 'user_a' }
    );

    assert.equal(summary.sent, 0);
    assert.equal(summary.stillPending, 1);

    const remaining = readOfflineTxQueue();
    assert.equal(remaining.length, 2);
    const first = remaining.find((x) => x.idempotencyKey === 'tx_flaky_1');
    const second = remaining.find((x) => x.idempotencyKey === 'tx_concurrent_3');
    assert.ok(first);
    assert.equal(first.attempts, 1);
    assert.equal(first.status, 'PENDING');
    assert.ok(second);
    assert.equal(second.attempts, 0);
  });

  it('mergeOfflineQueueMutations only mutates targeted keys and leaves untouched keys intact', () => {
    const a = enqueueOfflineTransaction({ idempotencyKey: 'k1', userId: 'u1', payload: { amount: 1 } });
    const b = enqueueOfflineTransaction({ idempotencyKey: 'k2', userId: 'u1', payload: { amount: 2 } });
    const merged = mergeOfflineQueueMutations([a, b], new Map([['k1', null]]));
    assert.deepEqual(
      merged.map((x) => x.idempotencyKey),
      ['k2']
    );
  });
});

describe('Audit v3.1.6 #2 — Offline queue userId isolation and pending count for logout warning', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    clearOfflineTxQueue();
  });

  it('flushes ONLY items belonging to the logged-in userId and preserves other accounts', async () => {
    enqueueOfflineTransaction({ idempotencyKey: 'tx_user_a', userId: 'user_a', payload: { amount: 10000 } });
    enqueueOfflineTransaction({ idempotencyKey: 'tx_user_b', userId: 'user_b', payload: { amount: 20000 } });

    assert.equal(countPendingOfflineTxForUser('user_a'), 1);
    assert.equal(countPendingOfflineTxForUser('user_b'), 1);
    assert.equal(countPendingOfflineTxForUser(null), 0);
    assert.deepEqual(
      readOfflineTxQueueForUser('user_a').map((x) => x.idempotencyKey),
      ['tx_user_a']
    );

    const sentKeys: string[] = [];
    const summary = await flushOfflineTxQueue(
      async (_payload, key) => {
        sentKeys.push(key);
        return makeSuccessEnv('OK');
      },
      { userId: 'user_a' }
    );

    assert.equal(summary.sent, 1);
    assert.deepEqual(sentKeys, ['tx_user_a']);
    assert.equal(countPendingOfflineTxForUser('user_a'), 0);
    assert.equal(countPendingOfflineTxForUser('user_b'), 1);

    // Flush dengan userId kosong/null tidak boleh mengirim milik siapa pun
    const noUserSent: string[] = [];
    const nullSummary = await flushOfflineTxQueue(
      async (_payload, key) => {
        noUserSent.push(key);
        return makeSuccessEnv('OK');
      },
      { userId: null }
    );
    assert.equal(nullSummary.sent, 0);
    assert.equal(noUserSent.length, 0);
    assert.equal(countPendingOfflineTxForUser('user_b'), 1);
  });
});

describe('Audit v3.1.6 #4 — ANAK role blocked from adding, editing, or deleting obligations', () => {
  function buildMockSheetDeps(overrides: Partial<SheetIoDeps> = {}) {
    let appendCalls = 0;
    let updateCalls = 0;
    const deps: SheetIoDeps = {
      accessToken: 'tok',
      spreadsheetId: 'sheet_1',
      isChild: false,
      familyRole: 'ADMIN_KELUARGA',
      readSheet: async () => [
        {
          obligation_id: 'obl_1',
          kind: 'BILL',
          title: 'Listrik PLN',
          amount: '450000',
          due_day: '15',
          month_key: '2026-12',
          is_paid: 'FALSE',
          paid_at: '',
          included_in_budget: 'TRUE',
          goal_id: '',
          category_key: '',
          is_sinking_fund: 'FALSE',
          sinking_target_amount: '',
          sinking_target_date: '',
          note: '',
          is_deleted: 'FALSE',
          created_at: '2026-12-01T00:00:00.000Z',
          updated_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      appendRow: async () => {
        appendCalls += 1;
      },
      updateRange: async () => {
        updateCalls += 1;
      },
      sheetsApi: async () => ({}),
      okEnv: (data, code = 'OK', message = 'OK') =>
        new Response(JSON.stringify({ status: 'success', code, message, data }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      errEnv: (code, message, status = 400) =>
        new Response(JSON.stringify({ status: 'error', code, message, data: null }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ...overrides,
    };
    return {
      deps,
      getAppendCalls: () => appendCalls,
      getUpdateCalls: () => updateCalls,
    };
  }

  it('google-drive-proxy/obligations rejects ANAK on upsert, toggle_paid, and delete with 403 FORBIDDEN and zero sheet writes', async () => {
    const actions: Array<{ action: string; payload: Record<string, unknown> }> = [
      { action: 'obligation.upsert', payload: { title: 'Tagihan Uji', amount: 100000 } },
      { action: 'obligation.toggle_paid', payload: { obligation_id: 'obl_1', is_paid: true } },
      { action: 'obligation.delete', payload: { obligation_id: 'obl_1' } },
    ];

    for (const tc of actions) {
      const mock = buildMockSheetDeps({ isChild: true, familyRole: 'ANAK' });
      const resp = await handleDriveObligationAction(tc.action, tc.payload, mock.deps);
      assert.ok(resp, `Expected response for ${tc.action}`);
      assert.equal(resp.status, 403);
      const body = (await resp.json()) as { status: string; code: string };
      assert.equal(body.status, 'error');
      assert.equal(body.code, 'FORBIDDEN');
      assert.equal(mock.getAppendCalls(), 0);
      assert.equal(mock.getUpdateCalls(), 0);
    }

    // Baca daftar tetap diizinkan, dan orang tua (non-ANAK) tetap bisa menambah
    const readMock = buildMockSheetDeps({ isChild: true, familyRole: 'ANAK' });
    const listResp = await handleDriveObligationAction('obligation.list', { month_key: '2026-12' }, readMock.deps);
    assert.ok(listResp);
    assert.equal(listResp.status, 200);

    const parentMock = buildMockSheetDeps({ isChild: false, familyRole: 'ADMIN_KELUARGA' });
    const upsertResp = await handleDriveObligationAction(
      'obligation.upsert',
      { title: 'Air PDAM', amount: 120000, due_day: 10 },
      parentMock.deps
    );
    assert.ok(upsertResp);
    assert.equal(upsertResp.status, 200);
    assert.equal(parentMock.getAppendCalls(), 1);
  });

  it('trialObligationsHandler rejects ANAK on upsert, toggle_paid, and delete with FORBIDDEN', async () => {
    const actions: Array<'obligation.upsert' | 'obligation.toggle_paid' | 'obligation.delete'> = [
      'obligation.upsert',
      'obligation.toggle_paid',
      'obligation.delete',
    ];
    for (const act of actions) {
      const res = await handleTrialObligationAction(
        'fam_test',
        'child_user_1',
        act,
        { obligation_id: 'obl_1', title: 'Test', amount: 50000 },
        'ANAK'
      );
      assert.equal(res.status, 'error');
      assert.equal(res.code, 'FORBIDDEN');
    }
  });
});

describe('Audit v3.1.6 #5 — Grace period anchors at max(families.created_at, restrictionStartAt)', () => {
  const restrictionStart = '2026-12-25T00:00:00+07:00';

  it('gives an older family full 30 days starting from restrictionStartAt', () => {
    const res = evaluateLifetimeAccess({
      licenseTier: 'FREE',
      familyCreatedAt: '2025-01-10T00:00:00.000Z',
      restrictionStartAt: restrictionStart,
      now: new Date('2027-01-04T00:00:00+07:00'), // 10 hari sejak pembatasan
    });
    assert.equal(res.inGracePeriod, true);
    assert.equal(res.graceDaysRemaining, 20);
    assert.equal(res.dailyScanLimit, LIFETIME_DAILY_SCAN_LIMIT);
    assert.equal(res.canPrintA4Report, true);
    assert.equal(res.graceAnchorAt, new Date(restrictionStart).toISOString());
  });

  it('anchors a newer family at families.created_at when created after restrictionStartAt', () => {
    const newerCreated = '2027-01-10T00:00:00+07:00';
    const res = evaluateLifetimeAccess({
      licenseTier: 'FREE',
      familyCreatedAt: newerCreated,
      restrictionStartAt: restrictionStart,
      now: new Date('2027-01-26T00:00:00+07:00'), // >30 hari dari restrictionStart, tapi baru 16 hari sejak keluarga dibuat
    });
    assert.equal(res.inGracePeriod, true);
    assert.equal(res.graceDaysRemaining, 14);
    assert.equal(res.graceAnchorAt, new Date(newerCreated).toISOString());
  });

  it('expires cleanly 30 days after the later anchor date', () => {
    const res = evaluateLifetimeAccess({
      licenseTier: 'FREE',
      familyCreatedAt: '2027-01-10T00:00:00+07:00',
      restrictionStartAt: restrictionStart,
      now: new Date('2027-02-15T00:00:00+07:00'),
    });
    assert.equal(res.inGracePeriod, false);
    assert.equal(res.graceDaysRemaining, 0);
    assert.equal(res.dailyScanLimit, FREE_DAILY_SCAN_LIMIT);
    assert.equal(res.canPrintA4Report, false);
  });
});

describe('Audit v3.1.6 #6 — Persistent Game Mode Lock across reload and PIN-only unlock', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    clearGameModeLock('user_parent');
  });

  it('survives simulated reload and only clears when PIN verification succeeds', async () => {
    assert.equal(isGameModeLocked('user_parent'), false);

    persistGameModeLock('user_parent', 'ANAK');

    // Simulasikan reload: baca ulang dari localStorage
    assert.equal(isGameModeLocked('user_parent'), true);
    assert.equal(readGameModeLockState('user_parent')?.deckMode, 'ANAK');

    // PIN salah: harus gagal dan kunci tetap aktif
    const wrongOk = await unlockGameModeWithPin('user_parent', '000000', async (_u, p) => p === '258147');
    assert.equal(wrongOk, false);
    assert.equal(isGameModeLocked('user_parent'), true);

    // PIN benar: kunci dilepas
    const rightOk = await unlockGameModeWithPin('user_parent', '258147', async (_u, p) => p === '258147');
    assert.equal(rightOk, true);
    assert.equal(isGameModeLocked('user_parent'), false);
    assert.equal(readGameModeLockState('user_parent'), null);
  });
});

describe('Audit v3.1.6 #7 — Syiar payout account merge hides bank details for non-requester family members', () => {
  const baseRequestedEvent = {
    id: 'evt_1',
    referrer_family_id: 'fam_1',
    referral_code: 'SYIAR-ABC',
    event_type: 'LIFETIME_UPGRADE' as const,
    reward_status: 'REQUESTED' as const,
    reward_amount_idr: 35000,
    payout_requested_by: 'user_requester',
    payout_requested_at: '2026-12-25T02:00:00.000Z',
    payout_verified_at: null,
    payout_reject_reason: null,
    created_at: '2026-12-20T02:00:00.000Z',
  };

  it('shows bank account to requester/admin when RLS returns the syiar_payout_accounts row', () => {
    const merged = mergeSyiarEventsWithPayoutAccounts(
      [baseRequestedEvent],
      [
        {
          event_id: 'evt_1',
          payout_channel: 'BCA',
          payout_destination: '1234567890',
          payout_account_name: 'Ayah Budi',
          payout_notes: null,
        },
      ]
    );
    assert.equal(merged[0].payout_destination, '1234567890');
    assert.equal(merged[0].payout_channel, 'BCA');
    assert.equal(merged[0].has_hidden_payout_account, false);
  });

  it('keeps bank account null and flags has_hidden_payout_account when RLS excludes rows for other family members', () => {
    const merged = mergeSyiarEventsWithPayoutAccounts([baseRequestedEvent], []);
    assert.equal(merged[0].payout_destination, null);
    assert.equal(merged[0].payout_account_name, null);
    assert.equal(merged[0].has_hidden_payout_account, true);
  });
});

describe('Audit v3.1.6 #8 — One-time prompt for legacy PERSONAL + SHARED wallets without silent mutation', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  const makeWallet = (overrides: Partial<WalletRecord>): WalletRecord => ({
    wallet_id: 'w_default',
    wallet_name: 'Dompet',
    wallet_type: 'BANK',
    ownership_type: 'SHARED',
    visibility: 'SHARED',
    owner_user_id: 'u_owner',
    owner_name: 'Ayah',
    currency: 'IDR',
    initial_balance: 0,
    current_balance: 100000,
    icon: 'account_balance',
    color_hex: '#1F5E5B',
    status: 'ACTIVE',
    ...overrides,
  });

  it('prompts only the owner for active PERSONAL+SHARED wallets, never mutates them, and asks only once', () => {
    const legacyOwned = makeWallet({
      wallet_id: 'w_legacy_mine',
      wallet_name: 'Dompet Pribadi Lama',
      ownership_type: 'PERSONAL',
      visibility: 'SHARED',
      owner_user_id: 'u_owner',
    });
    const partnerLegacy = makeWallet({
      wallet_id: 'w_legacy_partner',
      wallet_name: 'Dompet Pasangan',
      ownership_type: 'PERSONAL',
      visibility: 'SHARED',
      owner_user_id: 'u_partner',
    });
    const normalShared = makeWallet({
      wallet_id: 'w_shared',
      ownership_type: 'SHARED',
      visibility: 'SHARED',
      owner_user_id: 'u_owner',
    });
    const alreadyPersonal = makeWallet({
      wallet_id: 'w_personal',
      ownership_type: 'PERSONAL',
      visibility: 'PERSONAL',
      owner_user_id: 'u_owner',
    });
    const archivedLegacy = makeWallet({
      wallet_id: 'w_archived',
      ownership_type: 'PERSONAL',
      visibility: 'SHARED',
      owner_user_id: 'u_owner',
      status: 'ARCHIVED',
    });

    const all = [legacyOwned, partnerLegacy, normalShared, alreadyPersonal, archivedLegacy];

    const matches = findLegacyPersonalSharedWallets(all, 'u_owner');
    assert.deepEqual(
      matches.map((w) => w.wallet_id),
      ['w_legacy_mine']
    );
    // Pastikan tidak ada mutasi diam-diam terhadap objek dompet lama
    assert.equal(legacyOwned.visibility, 'SHARED');

    // Setelah pemilik memilih sekali, tidak lagi muncul di prompt
    markLegacyWalletVisibilityResolved('u_owner', 'w_legacy_mine');
    const afterChoice = findLegacyPersonalSharedWallets(all, 'u_owner');
    assert.deepEqual(afterChoice, []);
  });
});
