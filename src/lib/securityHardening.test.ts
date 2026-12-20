import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDevSandboxAllowed, sanitizeFormulaCell } from './securitySanitizer';
import { exportBudgetPlanToCsv, type BudgetPlanState } from './budgetPlanStore';

describe('OWASP Top 10 Security Hardening (v2.8.2)', () => {
  it('[A03] neutralizes CSV & Spreadsheet formula injection while preserving plain numbers and text', () => {
    assert.equal(sanitizeFormulaCell('=CMD|\' /C calc\'!A0'), "'=CMD|' /C calc'!A0");
    assert.equal(sanitizeFormulaCell('+SUM(A1:A5)'), "'+SUM(A1:A5)");
    assert.equal(sanitizeFormulaCell('@IMPORTXML("http://evil.tld")'), '\'@IMPORTXML("http://evil.tld")');
    assert.equal(sanitizeFormulaCell('-hyper("evil")'), "'-hyper(\"evil\")");
    // Pure numbers & normal Indonesian text must remain intact
    assert.equal(sanitizeFormulaCell(-50000), '-50000');
    assert.equal(sanitizeFormulaCell('-125000'), '-125000');
    assert.equal(sanitizeFormulaCell('Belanja Sayur Pasar'), 'Belanja Sayur Pasar');
  });

  it('[A03] escapes malicious formula cells inside exported RAB CSV', () => {
    const plan: BudgetPlanState = {
      planTitle: '=HYPERLINK("https://evil.example","Klik")',
      periodLabel: 'Januari 2026',
      monthsSpan: 1,
      updatedAt: '2026-12-15T00:00:00.000Z',
      groups: [
        {
          id: 'g1',
          title: '+OPERASIONAL',
          items: [
            { id: 'i1', name: '@Uang Makan', schedule: 'Januari', qty: 1, unitPrice: 100000 },
          ],
        },
      ],
    };
    const csv = exportBudgetPlanToCsv(plan);
    assert.match(csv, /'=HYPERLINK/);
    assert.match(csv, /'\+OPERASIONAL/);
    assert.match(csv, /'@Uang Makan/);
  });

  it('[A07] disables DevSandbox in production builds unless an explicit >=8-char key is configured', () => {
    assert.equal(isDevSandboxAllowed(true, ''), false);
    assert.equal(isDevSandboxAllowed(true, 'short'), false);
    assert.equal(isDevSandboxAllowed(true, 'SakrDevKey2026!'), true);
    assert.equal(isDevSandboxAllowed(false, ''), true);
  });

  it('[A05] public/_headers enforces CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, and Permissions-Policy', () => {
    const headersPath = path.resolve(process.cwd(), 'public/_headers');
    const content = fs.readFileSync(headersPath, 'utf8');
    assert.match(content, /X-Frame-Options:\s*DENY/);
    assert.match(content, /X-Content-Type-Options:\s*nosniff/);
    assert.match(content, /Referrer-Policy:\s*strict-origin-when-cross-origin/);
    assert.match(content, /Strict-Transport-Security:\s*max-age=31536000/);
    assert.match(content, /Permissions-Policy:/);
    assert.match(content, /Content-Security-Policy:/);
    assert.match(content, /frame-ancestors 'none'/);
  });

  it('[A05] Edge Function shared crypto removes wildcard CORS * and adds nosniff/no-store', () => {
    const cryptoPath = path.resolve(process.cwd(), 'supabase/functions/_shared/crypto.ts');
    const content = fs.readFileSync(cryptoPath, 'utf8');
    assert.doesNotMatch(content, /'Access-Control-Allow-Origin':\s*'\*'/);
    assert.match(content, /resolveAllowedOrigin/);
    assert.match(content, /'X-Content-Type-Options':\s*'nosniff'/);
    assert.match(content, /'Cache-Control':\s*'no-store'/);
    assert.match(content, /export function sanitizeSheetCell/);
  });

  it('[A01/A04/A09] SQL migration v2.8.2 locks profile privilege escalation, adds invite rate-limit and audit logs', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/sakuruma_supabase_migration_v2_8_2_owasp_hardening.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.protect_profile_sensitive_columns/);
    assert.match(sql, /CREATE TRIGGER trg_protect_profile_sensitive_columns/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.security_audit_logs/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.invite_rate_limits/);
    assert.match(sql, /public\.check_invite_rate_limit/);
    assert.match(sql, /SET search_path = public/);
  });

  it('[OAuth Resilience] google-drive-connect reuses existing Spreadsheet on reconnect and proxy handles revoked tokens', () => {
    const connPath = path.resolve(process.cwd(), 'supabase/functions/google-drive-connect/index.ts');
    const proxyPath = path.resolve(process.cwd(), 'supabase/functions/google-drive-proxy/index.ts');
    const cryptoPath = path.resolve(process.cwd(), 'supabase/functions/_shared/crypto.ts');
    assert.match(fs.readFileSync(connPath, 'utf8'), /reusedExistingWorkspace/);
    assert.match(fs.readFileSync(connPath, 'utf8'), /include_granted_scopes/);
    assert.match(fs.readFileSync(proxyPath, 'utf8'), /ERR_DRIVE_TOKEN_REVOKED/);
    assert.match(fs.readFileSync(cryptoPath, 'utf8'), /class GoogleTokenRevokedError/);
  });
});
