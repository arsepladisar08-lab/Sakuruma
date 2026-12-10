import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  MAX_PIN_FAILURES,
  PBKDF2_ITERATIONS,
  clearQuickPin,
  getPinFailureCount,
  getPinLockoutRemainingMs,
  hasQuickPin,
  hashPinPbkdf2,
  isPbkdf2HashFormat,
  registerQuickPin,
  verifyQuickPin,
  verifyQuickPinWithMeta,
} from './appPinLock.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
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
}

function setupBrowserGlobals() {
  if (typeof globalThis.crypto === 'undefined') {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
      writable: true,
    });
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
}

test('hashPinPbkdf2 menghasilkan format pbkdf2$100000$<salt>$<hash> dengan salt acak unik', async () => {
  setupBrowserGlobals();
  const h1 = await hashPinPbkdf2('user-1', '123456');
  const h2 = await hashPinPbkdf2('user-1', '123456');
  assert.equal(isPbkdf2HashFormat(h1), true);
  assert.equal(isPbkdf2HashFormat(h2), true);
  assert.notEqual(h1, h2, 'Salt acak harus menghasilkan hash berbeda untuk PIN sama');

  const parts = h1.split('$');
  assert.equal(parts.length, 4);
  assert.equal(parts[0], 'pbkdf2');
  assert.equal(Number(parts[1]), PBKDF2_ITERATIONS);
});

test('registerQuickPin dan verifyQuickPin menerima PIN benar dan menolak PIN salah', async () => {
  setupBrowserGlobals();
  const uid = 'u-verify-1';
  await registerQuickPin(uid, '654321');
  assert.equal(hasQuickPin(uid), true);

  assert.equal(await verifyQuickPin(uid, '000000'), false);
  assert.equal(getPinFailureCount(uid), 1);

  assert.equal(await verifyQuickPin(uid, '654321'), true);
  assert.equal(getPinFailureCount(uid), 0);
  clearQuickPin(uid);
});

test('migrasi mulus 1x dari hash SHA-256 v1 lama ke PBKDF2 saat unlock berhasil', async () => {
  setupBrowserGlobals();
  const uid = 'u-legacy-1';
  const pin = '246810';
  const legacyInput = `sakuruma:pin:v1:${uid}:${pin}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(legacyInput));
  const legacyHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  localStorage.setItem(`sakuruma_quick_pin_v1:${uid}`, legacyHex);
  assert.equal(hasQuickPin(uid), true);

  // Unlock pertama dengan hash lama harus berhasil dan otomatis upgrade ke PBKDF2
  const first = await verifyQuickPinWithMeta(uid, pin);
  assert.equal(first.ok, true);
  assert.equal(first.migrated, true);

  const upgraded = localStorage.getItem(`sakuruma_quick_pin_v1:${uid}`) || '';
  assert.equal(isPbkdf2HashFormat(upgraded), true);

  // Unlock kedua memakai format PBKDF2 baru (migrated = false)
  const second = await verifyQuickPinWithMeta(uid, pin);
  assert.equal(second.ok, true);
  assert.equal(second.migrated, false);
});

test('lockout persisten aktif setelah 5x salah PIN dan bertahan di localStorage', async () => {
  setupBrowserGlobals();
  const uid = 'u-lockout-1';
  await registerQuickPin(uid, '112233');

  for (let i = 0; i < MAX_PIN_FAILURES; i++) {
    const ok = await verifyQuickPin(uid, '999999');
    assert.equal(ok, false);
  }

  assert.equal(getPinFailureCount(uid), MAX_PIN_FAILURES);
  assert.ok(getPinLockoutRemainingMs(uid) > 0, 'Masa lockout 15 menit harus aktif');

  // Walau PIN benar dimasukkan saat terkunci, harus tetap ditolak
  const whileLocked = await verifyQuickPin(uid, '112233');
  assert.equal(whileLocked, false);
});

test('menolak hash FNV non-kripto secara tegas', async () => {
  setupBrowserGlobals();
  const uid = 'u-fnv-1';
  localStorage.setItem(`sakuruma_quick_pin_v1:${uid}`, 'fnv_deadbeef');
  assert.equal(hasQuickPin(uid), false);
  assert.equal(await verifyQuickPin(uid, '123456'), false);
});
