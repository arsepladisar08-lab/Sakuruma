import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFamilyInviteUrl,
  buildWhatsAppInviteUrl,
  extractInviteCodeFromSearch,
  normalizeInviteCode,
} from './inviteLink.ts';

// Polyfill minimal WebSocket untuk Node <22 agar @supabase/supabase-js tidak melempar saat import
if (typeof (globalThis as Record<string, unknown>).WebSocket === 'undefined') {
  (globalThis as Record<string, unknown>).WebSocket = class DummyWebSocket {};
}

const { translateSupabaseAuthError } = await import('./supabaseClient.ts');

test('inviteLink normalizes, extracts, and builds shareable family invite URLs accurately', () => {
  assert.equal(normalizeInviteCode('  skrm-a1b2c3  '), 'SKRM-A1B2C3');
  assert.equal(extractInviteCodeFromSearch('?invite=skrm-9988aa&utm=wa'), 'SKRM-9988AA');
  assert.equal(extractInviteCodeFromSearch('?kode=skr-8241'), 'SKR-8241');
  assert.equal(extractInviteCodeFromSearch('?login=1'), '');

  const url = buildFamilyInviteUrl('skrm-7711bb', 'https://sakuruma.levelupmedia.workers.dev/');
  assert.equal(url, 'https://sakuruma.levelupmedia.workers.dev/?invite=SKRM-7711BB');

  const wa = buildWhatsAppInviteUrl('Keluarga Pratama', 'SKRM-7711BB', 'https://sakuruma.levelupmedia.workers.dev');
  assert.match(wa, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(wa), /Keluarga Pratama/);
  assert.match(decodeURIComponent(wa), /\?invite=SKRM-7711BB/);
});

test('translateSupabaseAuthError maps common Supabase English errors to actionable Indonesian', () => {
  assert.match(translateSupabaseAuthError('User already registered'), /sudah terdaftar/i);
  assert.match(translateSupabaseAuthError('Email not confirmed'), /belum dikonfirmasi/i);
  assert.match(translateSupabaseAuthError('Invalid login credentials'), /Email atau kata sandi salah/i);
  assert.match(translateSupabaseAuthError('Database error saving new user'), /migrasi SQL v2\.8/i);
});
