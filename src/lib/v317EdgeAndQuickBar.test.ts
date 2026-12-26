import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Sakuruma v3.1.7 — Edge Function Resilience, QuickEntry FAB & Updated Docs', () => {
  it('configures supabase/config.toml with verify_jwt = false for all 3 self-verifying Edge Functions', () => {
    const cfg = fs.readFileSync(path.resolve(process.cwd(), 'supabase/config.toml'), 'utf8');
    assert.match(cfg, /\[functions\.gemini-receipt-scan\][\s\S]*verify_jwt\s*=\s*false/);
    assert.match(cfg, /\[functions\.google-drive-connect\][\s\S]*verify_jwt\s*=\s*false/);
    assert.match(cfg, /\[functions\.google-drive-proxy\][\s\S]*verify_jwt\s*=\s*false/);
  });

  it('applies per-request CORS headers in google-drive-connect and google-drive-proxy without wildcard', () => {
    const cryptoSrc = fs.readFileSync(path.resolve(process.cwd(), 'supabase/functions/_shared/crypto.ts'), 'utf8');
    const connSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/google-drive-connect/index.ts'),
      'utf8'
    );
    const proxySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/google-drive-proxy/index.ts'),
      'utf8'
    );

    assert.match(cryptoSrc, /export function applyCorsHeaders/);
    assert.match(cryptoSrc, /x-supabase-api-version/);
    assert.doesNotMatch(cryptoSrc, /'Access-Control-Allow-Origin':\s*'\*'/);
    assert.match(connSrc, /applyCorsHeaders\(resp,\s*req\)/);
    assert.match(proxySrc, /applyCorsHeaders\(resp,\s*req\)/);
  });

  it('driveOAuthAdapter refreshes expiring JWT and retries once on 401 instead of fragile functions.invoke', () => {
    const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/driveOAuthAdapter.ts'), 'utf8');
    assert.match(adapterSrc, /getFreshSupabaseAccessToken/);
    assert.match(adapterSrc, /supabase\.auth\.refreshSession\(\)/);
    assert.match(adapterSrc, /resp\.status === 401/);
    assert.doesNotMatch(adapterSrc, /supabase\.functions\.invoke/);
  });

  it('AppShell wires QuickEntryFloatingBar with long-press on (+) FAB and desktop Kilat button', () => {
    const shellSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/layout/AppShell.tsx'), 'utf8');
    const barSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/tx/QuickEntryFloatingBar.tsx'),
      'utf8'
    );
    assert.match(shellSrc, /QuickEntryFloatingBar/);
    assert.match(shellSrc, /handleFabPointerDown/);
    assert.match(shellSrc, /Catat · tahan/);
    assert.match(barSrc, /parseQuickTxLine/);
    assert.match(barSrc, /idempotencyKey/);
  });

  it('LandingPage and panduan.html reflect v3.1.7 features and honest privacy disclosures', () => {
    const landing = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/LandingPage.tsx'), 'utf8');
    const panduan = fs.readFileSync(path.resolve(process.cwd(), 'public/panduan.html'), 'utf8');
    assert.match(landing, /Uang Aman Hari Ini/);
    assert.match(landing, /Sakuruma Serumah Lifetime/);
    assert.match(landing, /\/panduan\.html/);
    assert.match(panduan, /v3\.1\.7/);
    assert.match(panduan, /Tahan Tombol \(\+\)/);
    assert.match(panduan, /Perbarui Token Drive/);
  });
});
