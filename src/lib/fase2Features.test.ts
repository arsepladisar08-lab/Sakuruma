import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Node 18 compatibility stub for @supabase/supabase-js realtime WebSocket import
if (typeof globalThis.WebSocket === 'undefined') {
  (globalThis as Record<string, unknown>).WebSocket = class MockWebSocket {};
}

const berkah = await import('./berkahCalculator.ts');
const syiar = await import('./lifetimeAndSyiar.ts');
const ritual = await import('./monthlyRitual.ts');

test('Fase 2: Kalkulator Zakat Penghasilan, Zakat Maal, & Dana Darurat Adaptif', async (t) => {
  await t.test('computes Zakat Penghasilan 2.5% when above monthly nisab and 0 when below', () => {
    // 85gr * 1.500.000 / 12 = 10.625.000
    const above = berkah.computeZakatPenghasilan({
      monthlyIncomeIdr: 12_000_000,
      otherMonthlyIncomeIdr: 2_000_000,
      goldPricePerGramIdr: 1_500_000,
    });
    assert.equal(above.monthlyNisabIdr, 10_625_000);
    assert.equal(above.isWajib, true);
    assert.equal(above.monthlyZakatIdr, 350_000);
    assert.equal(above.yearlyZakatIdr, 4_200_000);

    const below = berkah.computeZakatPenghasilan({
      monthlyIncomeIdr: 7_500_000,
      goldPricePerGramIdr: 1_500_000,
    });
    assert.equal(below.isWajib, false);
    assert.equal(below.monthlyZakatIdr, 0);
    assert.equal(below.shortfallToNisabIdr, 3_125_000);
  });

  await t.test('computes Zakat Maal 2.5% after subtracting short-term debt', () => {
    // 85gr * 1.500.000 = 127.500.000
    const res = berkah.computeZakatMaal({
      totalSavingsAndCashIdr: 150_000_000,
      goldOrInvestmentsIdr: 30_000_000,
      shortTermDebtIdr: 20_000_000,
      goldPricePerGramIdr: 1_500_000,
    });
    assert.equal(res.yearlyNisabIdr, 127_500_000);
    assert.equal(res.netZakatableWealthIdr, 160_000_000);
    assert.equal(res.isWajib, true);
    assert.equal(res.yearlyZakatIdr, 4_000_000);
  });

  await t.test('adapts Emergency Fund multiplier by LifePhase (6x Single/Newlywed, 9x Young Family)', () => {
    const single = berkah.computeEmergencyFundTarget(5_000_000, 'SINGLE');
    assert.equal(single.multiplierMonths, 6);
    assert.equal(single.targetAmountIdr, 30_000_000);

    const family = berkah.computeEmergencyFundTarget(8_000_000, 'YOUNG_FAMILY');
    assert.equal(family.multiplierMonths, 9);
    assert.equal(family.targetAmountIdr, 72_000_000);
  });
});

test('Fase 2: Lifetime License, Syiar Referral, & Ritual Bulanan', async (t) => {
  await t.test('extracts & normalizes referral code and builds WhatsApp Syiar link', () => {
    assert.equal(syiar.extractReferralCodeFromSearch('?ref=syiar-ab12cd'), 'SYIAR-AB12CD');
    assert.equal(syiar.extractReferralCodeFromSearch('?syiar=berkah99'), 'BERKAH99');
    assert.equal(syiar.extractReferralCodeFromSearch('?foo=bar'), null);

    const wa = syiar.buildWhatsAppSyiarUrl('SYIAR-AB12CD', 'Budi');
    assert.ok(wa.startsWith('https://wa.me/?text='));
    assert.ok(decodeURIComponent(wa).includes('SYIAR-AB12CD'));
    assert.ok(decodeURIComponent(wa).includes('Budi'));
  });

  await t.test('validates license code format and resolves Syiar badge tiers accurately', () => {
    assert.equal(syiar.isValidLicenseCodeFormat('SKRM-LIFE-2026'), true);
    assert.equal(syiar.isValidLicenseCodeFormat('1234'), false);
    assert.equal(syiar.getSyiarBadgeTier(0).title, 'Sahabat Berbagi');
    assert.equal(syiar.getSyiarBadgeTier(4).title, 'Penggerak Kebaikan');
    assert.equal(syiar.getSyiarBadgeTier(12).title, 'Duta Serumah');
  });

  await t.test('returns phase-adapted Monthly Ritual reflection prompts for all 4 life phases', () => {
    assert.match(ritual.getRitualPromptsForPhase('SINGLE').title, /Mandiri/i);
    assert.match(ritual.getRitualPromptsForPhase('NEWLYWED').title, /Berdua/i);
    assert.match(ritual.getRitualPromptsForPhase('YOUNG_FAMILY').title, /Serumah/i);
    assert.match(ritual.getRitualPromptsForPhase('PRIVACY_FIRST').title, /Tenang/i);
  });

  await t.test('SQL migration v3.0 defines Lifetime, Syiar Referral, and Monthly Ritual schema & RPCs', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/sakuruma_supabase_migration_v3_0_lifetime_referral_syiar.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.lifetime_license_codes'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.referral_syiar_events'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.monthly_ritual_notes'));
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.redeem_lifetime_license'));
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.ensure_family_referral_code'));
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.record_referral_attribution'));
  });
});

test('Fase 2.1: Super Admin Bulk Lifetime License Generator & DevSandbox SUPER_ADMIN', async (t) => {
  await t.test('generates unique bulk license codes without ambiguous chars and clamps 1..100', () => {
    const batch = syiar.generateBulkLicenseCodeStrings(25, 'SKRM-LIFE');
    assert.equal(batch.length, 25);
    assert.equal(new Set(batch).size, 25);
    for (const code of batch) {
      assert.match(code, /^SKRM-LIFE-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    }
    assert.equal(syiar.generateBulkLicenseCodeStrings(500).length, 100);
    assert.equal(syiar.generateBulkLicenseCodeStrings(0).length, 1);
  });

  await t.test('exports license CSV with UTF-8 BOM and neutralizes CSV formula injection', () => {
    const csv = syiar.formatLicenseCodesAsCsv([
      {
        code: 'SKRM-LIFE-ABCD-2345',
        tier: 'LIFETIME_SERUMAH',
        max_members: 5,
        status: 'AVAILABLE',
        redeemed_by_family_id: null,
        redeemed_at: null,
        notes: '=CMD|calc',
        created_at: '2026-12-25T00:00:00.000Z',
      },
    ]);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('SKRM-LIFE-ABCD-2345'));
    assert.ok(csv.includes("'=CMD|calc"));
  });

  await t.test('createDevSandboxSession supports SUPER_ADMIN role for platform testing', async () => {
    const gas = await import('./gasClient.ts');
    const session = gas.createDevSandboxSession('SUPER_ADMIN');
    assert.equal(session.token, 'sim_tok_super_admin');
    assert.equal(session.user.platform_role, 'SUPER_ADMIN');
    assert.equal(session.user.family_role, 'KEPALA_KELUARGA');
  });
});
