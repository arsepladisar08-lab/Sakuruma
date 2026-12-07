import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_TOKEN_KEY,
  SESSION_USER_KEY,
  readPersistedSession,
  shouldClearSessionOnAuthError,
  writePersistedSession,
  type StorageLike,
} from './sessionStore';
import type { UserProfile } from '../types/contract';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const sampleUser: UserProfile = {
  user_id: 'usr_admin_01',
  email: 'admin@sakuruma.local',
  display_name: 'Admin Serumah',
  role: 'ADMIN',
  status: 'ACTIVE',
  created_at: '2026-11-01T08:00:00+07:00',
  last_login_at: '2026-12-06T09:15:00+07:00',
};

test('persists and restores token + user profile for instant PWA dashboard launch', () => {
  const local = createMemoryStorage();
  writePersistedSession(local, 'tok_abc', sampleUser);

  const restored = readPersistedSession(local);
  assert.ok(restored);
  assert.equal(restored.token, 'tok_abc');
  assert.deepEqual(restored.user, sampleUser);
});

test('migrates legacy sessionStorage token into localStorage automatically', () => {
  const local = createMemoryStorage();
  const legacy = createMemoryStorage();
  legacy.setItem(SESSION_TOKEN_KEY, 'tok_legacy');

  const restored = readPersistedSession(local, legacy);
  assert.ok(restored);
  assert.equal(restored.token, 'tok_legacy');
  assert.equal(restored.user, null);
  assert.equal(local.getItem(SESSION_TOKEN_KEY), 'tok_legacy');
  assert.equal(legacy.getItem(SESSION_TOKEN_KEY), null);
});

test('drops corrupted cached user JSON while preserving valid token', () => {
  const local = createMemoryStorage();
  local.setItem(SESSION_TOKEN_KEY, 'tok_valid');
  local.setItem(SESSION_USER_KEY, '{not-json');

  const restored = readPersistedSession(local);
  assert.ok(restored);
  assert.equal(restored.token, 'tok_valid');
  assert.equal(restored.user, null);
  assert.equal(local.getItem(SESSION_USER_KEY), null);
});

test('clearing session wipes both primary and legacy storage', () => {
  const local = createMemoryStorage();
  const legacy = createMemoryStorage();
  writePersistedSession(local, 'tok_abc', sampleUser);
  legacy.setItem(SESSION_TOKEN_KEY, 'tok_old');

  writePersistedSession(local, null, null, legacy);
  assert.equal(readPersistedSession(local, legacy), null);
  assert.equal(legacy.getItem(SESSION_TOKEN_KEY), null);
});

test('only clears session on explicit FORBIDDEN + sessionExpired, keeping offline sessions alive', () => {
  assert.equal(shouldClearSessionOnAuthError({ code: 'FORBIDDEN', meta: { sessionExpired: true } }), true);
  assert.equal(shouldClearSessionOnAuthError({ code: 'FORBIDDEN', meta: { sessionExpired: false } }), false);
  assert.equal(shouldClearSessionOnAuthError({ code: 'ERR_NETWORK' }), false);
  assert.equal(shouldClearSessionOnAuthError({ code: 'ERR_LOCK_TIMEOUT' }), false);
});
