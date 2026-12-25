import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

// Minimal browser globals shim for Node test execution
const memStorage = new Map<string, string>();
const storageShim = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memStorage.delete(k);
  },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() {
    return memStorage.size;
  },
};

if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', { value: storageShim, configurable: true });
}
if (typeof (globalThis as Record<string, unknown>).sessionStorage === 'undefined') {
  Object.defineProperty(globalThis, 'sessionStorage', { value: storageShim, configurable: true });
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    value: {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    },
    configurable: true,
  });
}
if (typeof (globalThis as Record<string, unknown>).crypto === 'undefined') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}
if (typeof (globalThis as Record<string, unknown>).WebSocket === 'undefined') {
  Object.defineProperty(globalThis, 'WebSocket', {
    value: class FakeWebSocket {},
    configurable: true,
  });
}

const {
  callGas,
  createDevSandboxSession,
  isGasSuccess,
  setSessionToken,
} = await import('./gasClient.ts');
import { getCurrentMonthKey } from './format.ts';
import type {
  AppConfigData,
  DashboardSummaryData,
  GoalRecord,
  TransactionRecord,
  WalletRecord,
} from '../types/contract';

const SIM_PIN = '123456';
const MONTH_KEY = getCurrentMonthKey();

function loginAs(role: 'ADMIN' | 'MEMBER' | 'ANAK') {
  const { token, user } = createDevSandboxSession(role);
  setSessionToken(token);
  return user;
}

async function getWalletBalance(walletId: string): Promise<number> {
  const res = await callGas<{ wallets: WalletRecord[] }>('wallet.list');
  assert.equal(isGasSuccess(res), true);
  const w = res.data!.wallets.find((x) => x.wallet_id === walletId);
  assert.ok(w, `Wallet ${walletId} harus ada`);
  return w.current_balance;
}

test('E2E Dompet: tambah, ubah nama, tolak nama kosong, dan arsip dompet dengan PIN', async () => {
  loginAs('ADMIN');

  // Tolak nama kosong
  const emptyRes = await callGas('wallet.create', { name: '   ', ownership_type: 'SHARED', initial_balance: 100000 });
  assert.equal(emptyRes.status, 'error');
  assert.equal(emptyRes.code, 'ERR_VALIDATION');

  // Buat dompet baru
  const createRes = await callGas<{ wallet: WalletRecord }>('wallet.create', {
    name: 'Tabungan BCA Uji',
    ownership_type: 'SHARED',
    initial_balance: 500000,
  });
  assert.equal(isGasSuccess(createRes), true);
  const wid = createRes.data!.wallet.wallet_id;
  assert.equal(createRes.data!.wallet.current_balance, 500000);

  // Ubah nama dompet
  const updRes = await callGas<{ wallet: WalletRecord }>('wallet.update_meta', {
    wallet_id: wid,
    name: 'BCA Utama Uji',
    ownership_type: 'PERSONAL',
  });
  assert.equal(isGasSuccess(updRes), true);
  assert.equal(updRes.data!.wallet.name, 'BCA Utama Uji');
  assert.equal(updRes.data!.wallet.ownership_type, 'PERSONAL');

  // Arsip dengan PIN salah harus ditolak
  const badPinRes = await callGas('wallet.archive', { wallet_id: wid }, { pin: '000000' });
  assert.equal(badPinRes.status, 'error');
  assert.equal(badPinRes.code, 'ERR_INVALID_PIN');

  // Arsip dengan PIN benar berhasil
  const archRes = await callGas<{ wallet: WalletRecord }>('wallet.archive', { wallet_id: wid }, { pin: SIM_PIN });
  assert.equal(isGasSuccess(archRes), true);
  assert.equal(archRes.data!.wallet.status, 'ARCHIVED');
});

test('E2E Transaksi: Pemasukan (+), Pengeluaran (-), Transfer, Idempotensi, dan Rollback Arsip', async () => {
  loginAs('ADMIN');

  // Siapkan 2 dompet baru agar terisolasi penuh
  const wA = (
    await callGas<{ wallet: WalletRecord }>('wallet.create', {
      name: 'Dompet A E2E',
      ownership_type: 'SHARED',
      initial_balance: 1000000,
    })
  ).data!.wallet;
  const wB = (
    await callGas<{ wallet: WalletRecord }>('wallet.create', {
      name: 'Dompet B E2E',
      ownership_type: 'PERSONAL',
      initial_balance: 200000,
    })
  ).data!.wallet;

  // 1. Pemasukan +Rp 400.000 ke Dompet A -> saldo 1.400.000
  const incRes = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'INCOME',
      wallet_id: wA.wallet_id,
      category_key: 'gaji_bulanan',
      amount: 400000,
      occurred_at: `${MONTH_KEY}-10T09:00:00+07:00`,
      note: 'Bonus proyek E2E',
    },
    { idempotencyKey: 'e2e_inc_01' }
  );
  assert.equal(isGasSuccess(incRes), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1400000);

  // 2. Uji Idempotensi: kirim ulang key yang sama -> IDEMPOTENT_REPLAY, saldo tetap 1.400.000
  const incReplay = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'INCOME',
      wallet_id: wA.wallet_id,
      category_key: 'gaji_bulanan',
      amount: 400000,
      occurred_at: `${MONTH_KEY}-10T09:00:00+07:00`,
      note: 'Bonus proyek E2E',
    },
    { idempotencyKey: 'e2e_inc_01' }
  );
  assert.equal(incReplay.code, 'IDEMPOTENT_REPLAY');
  assert.equal(await getWalletBalance(wA.wallet_id), 1400000);

  // 3. Pengeluaran -Rp 150.000 dari Dompet A -> saldo 1.250.000
  const expRes = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'EXPENSE',
      wallet_id: wA.wallet_id,
      category_key: 'belanja_dapur',
      amount: 150000,
      occurred_at: `${MONTH_KEY}-10T10:00:00+07:00`,
      note: 'Belanja sayur E2E',
    },
    { idempotencyKey: 'e2e_exp_01' }
  );
  assert.equal(isGasSuccess(expRes), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1250000);

  // 4. Transfer ke dompet sama harus ditolak
  const sameTf = await callGas('tx.create', {
    tx_type: 'TRANSFER',
    wallet_id: wA.wallet_id,
    to_wallet_id: wA.wallet_id,
    amount: 50000,
    occurred_at: `${MONTH_KEY}-10T11:00:00+07:00`,
  });
  assert.equal(sameTf.status, 'error');

  // 5. Transfer Rp 250.000 dari Dompet A -> Dompet B (A: 1.000.000, B: 450.000)
  const tfRes = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'TRANSFER',
      wallet_id: wA.wallet_id,
      to_wallet_id: wB.wallet_id,
      amount: 250000,
      occurred_at: `${MONTH_KEY}-10T11:30:00+07:00`,
      note: 'Pindah ke e-wallet E2E',
    },
    { idempotencyKey: 'e2e_tf_01' }
  );
  assert.equal(isGasSuccess(tfRes), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1000000);
  assert.equal(await getWalletBalance(wB.wallet_id), 450000);

  // 6. Arsip Transfer -> saldo A kembali 1.250.000, saldo B kembali 200.000
  const archTf = await callGas('tx.archive', { tx_id: tfRes.data!.transaction.tx_id }, { pin: SIM_PIN });
  assert.equal(isGasSuccess(archTf), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1250000);
  assert.equal(await getWalletBalance(wB.wallet_id), 200000);

  // 7. Arsip Pengeluaran -> saldo A kembali 1.400.000
  const archExp = await callGas('tx.archive', { tx_id: expRes.data!.transaction.tx_id }, { pin: SIM_PIN });
  assert.equal(isGasSuccess(archExp), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1400000);

  // 8. Arsip Pemasukan -> saldo A kembali persis 1.000.000
  const archInc = await callGas('tx.archive', { tx_id: incRes.data!.transaction.tx_id }, { pin: SIM_PIN });
  assert.equal(isGasSuccess(archInc), true);
  assert.equal(await getWalletBalance(wA.wallet_id), 1000000);
});

test('E2E Target Tabungan: Buat, Tabung (auto COMPLETED), Tarik (kembali ACTIVE), dan Rollback Arsip', async () => {
  loginAs('ADMIN');

  const w = (
    await callGas<{ wallet: WalletRecord }>('wallet.create', {
      name: 'Dompet Goal E2E',
      ownership_type: 'SHARED',
      initial_balance: 2000000,
    })
  ).data!.wallet;

  const gRes = await callGas<{ goal: GoalRecord }>('goal.create', {
    title: 'Beli Sepeda Anak E2E',
    target_amount: 1000000,
    default_wallet_id: w.wallet_id,
  });
  assert.equal(isGasSuccess(gRes), true);
  const gid = gRes.data!.goal.goal_id;

  // Tabung Rp 1.000.000 -> dompet jadi 1.000.000, goal 1.000.000 (COMPLETED)
  const contribRes = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'GOAL_CONTRIBUTION',
      wallet_id: w.wallet_id,
      goal_id: gid,
      category_key: 'tabungan_target',
      amount: 1000000,
      occurred_at: `${MONTH_KEY}-10T12:00:00+07:00`,
    },
    { idempotencyKey: 'e2e_goal_add_01' }
  );
  assert.equal(isGasSuccess(contribRes), true);
  assert.equal(await getWalletBalance(w.wallet_id), 1000000);

  let goals = (await callGas<{ goals: GoalRecord[] }>('goal.list')).data!.goals;
  let goal = goals.find((x) => x.goal_id === gid)!;
  assert.equal(goal.current_amount, 1000000);
  assert.equal(goal.status, 'COMPLETED');

  // Tarik Rp 300.000 -> dompet jadi 1.300.000, goal 700.000 (ACTIVE)
  const wdRes = await callGas<{ transaction: TransactionRecord }>(
    'tx.create',
    {
      tx_type: 'GOAL_WITHDRAWAL',
      wallet_id: w.wallet_id,
      goal_id: gid,
      category_key: 'tabungan_target',
      amount: 300000,
      occurred_at: `${MONTH_KEY}-10T12:30:00+07:00`,
    },
    { idempotencyKey: 'e2e_goal_wd_01' }
  );
  assert.equal(isGasSuccess(wdRes), true);
  assert.equal(await getWalletBalance(w.wallet_id), 1300000);

  goals = (await callGas<{ goals: GoalRecord[] }>('goal.list')).data!.goals;
  goal = goals.find((x) => x.goal_id === gid)!;
  assert.equal(goal.current_amount, 700000);
  assert.equal(goal.status, 'ACTIVE');

  // Arsip Tarik -> dompet kembali 1.000.000, goal kembali 1.000.000 & COMPLETED!
  await callGas('tx.archive', { tx_id: wdRes.data!.transaction.tx_id }, { pin: SIM_PIN });
  assert.equal(await getWalletBalance(w.wallet_id), 1000000);
  goals = (await callGas<{ goals: GoalRecord[] }>('goal.list')).data!.goals;
  goal = goals.find((x) => x.goal_id === gid)!;
  assert.equal(goal.current_amount, 1000000);
  assert.equal(goal.status, 'COMPLETED');

  // Arsip Tabung -> dompet kembali 2.000.000, goal kembali 0 & ACTIVE!
  await callGas('tx.archive', { tx_id: contribRes.data!.transaction.tx_id }, { pin: SIM_PIN });
  assert.equal(await getWalletBalance(w.wallet_id), 2000000);
  goals = (await callGas<{ goals: GoalRecord[] }>('goal.list')).data!.goals;
  goal = goals.find((x) => x.goal_id === gid)!;
  assert.equal(goal.current_amount, 0);
  assert.equal(goal.status, 'ACTIVE');
});

test('E2E Anggaran, Kategori, Dashboard, dan Isolasi Peran ANAK / MEMBER', async () => {
  loginAs('ADMIN');

  // Tambah kategori & anggaran lalu ubah ulang -> tidak boleh duplikat
  await callGas('config.upsert_category', {
    category_key: 'hobi_e2e',
    label: 'Hobi & Buku',
    kind: 'EXPENSE',
  });
  await callGas('config.upsert_budget', {
    category_key: 'hobi_e2e',
    month_key: MONTH_KEY,
    monthly_limit: 500000,
  });
  await callGas('config.upsert_budget', {
    category_key: 'hobi_e2e',
    month_key: MONTH_KEY,
    monthly_limit: 750000,
  });

  const cfgRes = await callGas<AppConfigData>('config.get');
  const hobiBudgets = cfgRes.data!.budgets.filter(
    (b) => b.category_key === 'hobi_e2e' && b.month_key === MONTH_KEY
  );
  assert.equal(hobiBudgets.length, 1);
  assert.equal(hobiBudgets[0].monthly_limit, 750000);

  const dashRes = await callGas<DashboardSummaryData>('dashboard.summary', { month_key: MONTH_KEY });
  assert.equal(isGasSuccess(dashRes), true);
  const hobiRow = dashRes.data!.budgets.find((b) => b.category_key === 'hobi_e2e');
  assert.ok(hobiRow);
  assert.equal(hobiRow.monthly_limit, 750000);

  // Peran MEMBER tidak boleh arsip transaksi
  loginAs('MEMBER');
  const forbidRes = await callGas('tx.archive', { tx_id: 'tx_sim_01' }, { pin: SIM_PIN });
  assert.equal(forbidRes.status, 'error');
  assert.equal(forbidRes.code, 'FORBIDDEN');

  // Peran ANAK hanya melihat dompet pribadinya sendiri
  const child = loginAs('ANAK');
  const childWallets = (await callGas<{ wallets: WalletRecord[] }>('wallet.list')).data!.wallets;
  assert.ok(childWallets.length >= 1);
  assert.ok(childWallets.every((w) => w.owner_user_id === child.user_id));
});
