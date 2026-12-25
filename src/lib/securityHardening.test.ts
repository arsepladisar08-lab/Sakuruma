import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDevSandboxAllowed, sanitizeFormulaCell } from './securitySanitizer.ts';
import { exportBudgetPlanToCsv, type BudgetPlanState } from './budgetPlanStore.ts';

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

  it('[A01 v3.1.1] SQL migration v3.1.1 codifies profiles/families privileges and fixes protect_profile_sensitive_columns trigger', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/sakuruma_supabase_migration_v3_1_1_profiles_families_hardening.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.match(sql, /REVOKE INSERT, UPDATE, DELETE ON public\.profiles FROM anon, authenticated;/);
    assert.match(
      sql,
      /GRANT UPDATE \(display_name, quick_pin_hash, updated_at\) ON public\.profiles TO authenticated;/
    );
    assert.match(sql, /REVOKE INSERT, UPDATE, DELETE ON public\.families FROM anon, authenticated;/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.protect_profile_sensitive_columns\(\)/);
    const fnStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns');
    const fnHeader = sql.slice(fnStart, sql.indexOf('AS $$', fnStart));
    assert.match(fnHeader, /SECURITY INVOKER/);
    assert.doesNotMatch(fnHeader, /SECURITY DEFINER/);
    assert.match(sql, /NEW\.platform_role IS DISTINCT FROM OLD\.platform_role/);
    assert.match(sql, /current_user IN \('anon', 'authenticated'\)/);
    assert.match(sql, /CREATE TRIGGER trg_protect_profile_sensitive_columns/);
  });

  it('[A04 v3.1.2] SQL migration v3.1.2 enforces 20/day receipt scan quota and closes trial_transactions 100-tx bypass', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/sakuruma_supabase_migration_v3_1_2_quotas_hardening.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Part 1: Receipt scan daily quota table + atomic service_role-only RPCs
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.receipt_scan_daily_usage/);
    assert.match(sql, /ALTER TABLE public\.receipt_scan_daily_usage ENABLE ROW LEVEL SECURITY;/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.receipt_scan_daily_usage FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.consume_receipt_scan_quota\(/);
    assert.match(sql, /p_daily_limit integer DEFAULT 20/);
    assert.match(sql, /Asia\/Jakarta/);
    assert.match(sql, /WHERE public\.receipt_scan_daily_usage\.scan_count < v_limit/);
    assert.match(
      sql,
      /REVOKE ALL ON FUNCTION public\.consume_receipt_scan_quota\(uuid, integer\) FROM PUBLIC, anon, authenticated;/
    );
    assert.match(
      sql,
      /GRANT EXECUTE ON FUNCTION public\.consume_receipt_scan_quota\(uuid, integer\) TO service_role;/
    );
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.refund_receipt_scan_quota\(/);

    // Part 2: trial_transactions server-side 100-tx quota trigger + non-recursive RLS
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.sakuruma_family_trial_tx_limit\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.sakuruma_count_trial_transactions\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.enforce_trial_tx_quota\(\)/);
    assert.match(sql, /pg_advisory_xact_lock\(/);
    assert.match(sql, /TRIAL_QUOTA_EXCEEDED:/);
    assert.match(sql, /CREATE TRIGGER trg_enforce_trial_tx_quota/);
    assert.match(sql, /BEFORE INSERT OR UPDATE ON public\.trial_transactions/);
    assert.match(sql, /CREATE POLICY "trial_transactions_insert_quota_checked"/);
    assert.match(
      sql,
      /public\.sakuruma_count_trial_transactions\(family_id\) < public\.sakuruma_family_trial_tx_limit\(family_id\)/
    );
    assert.match(sql, /REVOKE ALL ON TABLE public\.trial_transactions FROM anon;/);
  });

  it('[A04 v3.1.2 + TAHAP 5.1] gemini-receipt-scan Edge Function and client enforce tier-aware server-side limit fail-closed with upstream refund', () => {
    const edgePath = path.resolve(process.cwd(), 'supabase/functions/gemini-receipt-scan/index.ts');
    const edge = fs.readFileSync(edgePath, 'utf8');
    const clientPath = path.resolve(process.cwd(), 'src/lib/geminiReceiptScanner.ts');
    const client = fs.readFileSync(clientPath, 'utf8');

    assert.match(edge, /const FREE_DAILY_SCAN_LIMIT =/);
    assert.match(edge, /const LIFETIME_DAILY_SCAN_LIMIT =/);
    assert.match(edge, /const LIFETIME_GRACE_PERIOD_DAYS =/);
    assert.match(edge, /admin\.rpc\('resolve_and_consume_receipt_scan_quota'/);
    assert.match(edge, /admin\.rpc\('consume_receipt_scan_quota'/);
    assert.match(edge, /ERR_QUOTA_BACKEND_UNAVAILABLE/);
    assert.match(edge, /ERR_SCAN_QUOTA_EXCEEDED/);
    assert.match(edge, /,\s*429,\s*req/);
    assert.match(edge, /admin\.rpc\('refund_receipt_scan_quota'/);
    assert.match(client, /ERR_SCAN_QUOTA_EXCEEDED/);
  });

  it('[TAHAP 1.3 & 1.4] enforces honest privacy copy, removes unused aistudio .md files, and lazy-loads TransactionDrawer', () => {
    const syiarCard = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/syiarCardGenerator.ts'), 'utf8');
    const syiarWa = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/lifetimeAndSyiar.ts'), 'utf8');
    const loginPage = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/LoginPage.tsx'), 'utf8');
    const privacyHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/privacy.html'), 'utf8');
    const appTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');

    assert.doesNotMatch(syiarCard, /100% data tersimpan di Google Drive/i);
    assert.match(syiarCard, /Data transaksi tersimpan di Google Drive sendiri/i);
    assert.doesNotMatch(syiarWa, /datanya 100% tersimpan di Google Drive/i);
    assert.doesNotMatch(loginPage, /100% data milikmu/i);
    assert.match(loginPage, /Data transaksi di Google Drive sendiri/i);

    // privacy.html must honestly disclose Supabase & Google Gemini AI without claiming AI never trains models
    assert.match(privacyHtml, /Supabase/);
    assert.match(privacyHtml, /Google Gemini API/);
    assert.doesNotMatch(privacyHtml, /tidak melatih model AI/i);

    // Unused public/assets/aistudio/*.md files removed
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'public/assets/aistudio/antislop_v2_9b57991a.md')),
      false
    );
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'public/assets/aistudio/ponytail_9badd22a.md')),
      false
    );

    // TransactionDrawer lazy-loaded in App.tsx
    assert.doesNotMatch(appTsx, /^import\s+\{\s*TransactionDrawer\s*\}\s+from/m);
    assert.match(appTsx, /const TransactionDrawer = lazy\(/);
  });
});
