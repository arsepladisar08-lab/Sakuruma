import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeSafeToSpend } from './journeyStore.ts';
import {
  buildObligationCalendarEvents,
  clearLocalObligationsForTests,
  computeSinkingFundPlan,
  handleLocalObligationAction,
  summarizeUnpaidObligations,
} from './obligationsAndSinkingFund.ts';
import { buildPostIncomeBerkahOffer, NISAB_REFERENCE_SOURCE } from './berkahCalculator.ts';

// ============================================================================
// TAHAP 2.2: RUMUS UANG AMAN (HARI / MINGGU) — UNIT TEST WAJIB
// ============================================================================

test('TAHAP 2.2 (a): sisa 7 hari, anggaran 5jt, terpakai 1jt, saldo 500rb, tanpa kewajiban -> sisa 500rb, per hari 71.428', () => {
  // 25 Des 2026 -> sisa hari termasuk hari ini = 31 - 25 + 1 = 7 hari
  const res = computeSafeToSpend({
    monthKey: '2026-12',
    totalBudgetLimit: 5_000_000,
    monthIncome: 0,
    monthExpense: 1_000_000,
    liquidBalance: 500_000,
    obligations: [],
    now: new Date(2026, 11, 25),
  });

  assert.equal(res.remainingDays, 7);
  assert.equal(res.rawBasis, 4_000_000);
  assert.equal(res.totalObligations, 0);
  assert.equal(res.netBasis, 4_000_000);
  assert.equal(res.liquidAfterObligations, 500_000);
  assert.equal(res.remainingPool, 500_000);
  assert.equal(res.safePerDay, 71_428);
  assert.equal(res.weekWindowDays, 7);
  assert.equal(res.safePerWeek, 71_428 * 7);
});

test('TAHAP 2.2 (b): sisa 7 hari, anggaran 5jt, terpakai 1jt, saldo 4jt, tagihan dalam anggaran 2,8jt -> sisa 1,2jt, per hari 171.428', () => {
  const res = computeSafeToSpend({
    monthKey: '2026-12',
    totalBudgetLimit: 5_000_000,
    monthIncome: 0,
    monthExpense: 1_000_000,
    liquidBalance: 4_000_000,
    obligations: [
      {
        amount: 2_800_000,
        is_paid: false,
        included_in_budget: true,
      },
    ],
    now: new Date(2026, 11, 25),
  });

  assert.equal(res.remainingDays, 7);
  assert.equal(res.rawBasis, 4_000_000);
  assert.equal(res.totalObligations, 2_800_000);
  assert.equal(res.obligationsInBasis, 2_800_000);
  assert.equal(res.netBasis, 1_200_000);
  assert.equal(res.liquidAfterObligations, 1_200_000);
  assert.equal(res.remainingPool, 1_200_000);
  assert.equal(res.safePerDay, 171_428);
  assert.equal(res.safePerWeek, 171_428 * 7);
});

test('TAHAP 2.2 edge cases: anggaran kosong (80% pemasukan), tanpa pemasukan (saldo cair), sisa < 7 hari, & kewajiban lunas/di luar anggaran', () => {
  // 1) Anggaran kosong -> 80% pemasukan - pengeluaran; sisa 3 hari (29..31 Des)
  const incomeBasis = computeSafeToSpend({
    monthKey: '2026-12',
    totalBudgetLimit: 0,
    monthIncome: 10_000_000, // 80% = 8.000.000
    monthExpense: 5_000_000, // dasar = 3.000.000
    liquidBalance: 6_000_000,
    obligations: [
      { amount: 500_000, is_paid: false, included_in_budget: true },
      { amount: 1_000_000, is_paid: true, included_in_budget: true }, // sudah lunas -> diabaikan
    ],
    now: new Date(2026, 11, 29),
  });
  assert.equal(incomeBasis.remainingDays, 3);
  assert.equal(incomeBasis.weekWindowDays, 3);
  assert.equal(incomeBasis.remainingPool, 2_500_000);
  assert.equal(incomeBasis.safePerDay, Math.floor(2_500_000 / 3));
  assert.equal(incomeBasis.safePerWeek, incomeBasis.safePerDay * 3);

  // 2) Tanpa anggaran & tanpa pemasukan -> dasar = saldo cair
  const liquidOnly = computeSafeToSpend({
    monthKey: '2026-12',
    totalBudgetLimit: 0,
    monthIncome: 0,
    monthExpense: 0,
    liquidBalance: 2_000_000,
    obligations: [{ amount: 600_000, is_paid: false, included_in_budget: false }],
    now: new Date(2026, 11, 25),
  });
  assert.equal(liquidOnly.remainingPool, 1_400_000);
  assert.equal(liquidOnly.safePerDay, 200_000);

  // 3) Kewajiban di luar anggaran (included_in_budget: false) hanya memotong saldo_cair - kewajiban, tidak memotong dasar anggaran
  const outsideBudget = computeSafeToSpend({
    monthKey: '2026-12',
    totalBudgetLimit: 5_000_000,
    monthIncome: 0,
    monthExpense: 1_000_000, // dasar = 4.000.000
    liquidBalance: 4_500_000,
    obligations: [{ amount: 1_500_000, is_paid: false, included_in_budget: false }],
    now: new Date(2026, 11, 25),
  });
  assert.equal(outsideBudget.netBasis, 4_000_000);
  assert.equal(outsideBudget.liquidAfterObligations, 3_000_000);
  assert.equal(outsideBudget.remainingPool, 3_000_000);
});

// ============================================================================
// TAHAP 2.1: STRUKTUR DATA TAGIHAN, SETORAN TARGET, POS BERBAGI (PARITAS)
// ============================================================================

test('TAHAP 2.1: CRUD obligation (BILL, GOAL_DEPOSIT, SHARING) dan ringkasan belum lunas', () => {
  const scope = 'test_tahap_2_1';
  clearLocalObligationsForTests(scope);

  const upBill = handleLocalObligationAction(scope, 'obligation.upsert', {
    kind: 'BILL',
    title: 'Listrik PLN',
    amount: 750_000,
    due_day: 20,
    month_key: '2026-12',
    included_in_budget: true,
  });
  assert.equal(upBill.status, 'success');

  const upGoal = handleLocalObligationAction(scope, 'obligation.upsert', {
    kind: 'GOAL_DEPOSIT',
    title: 'Setoran Dana Darurat',
    amount: 1_000_000,
    due_day: 25,
    month_key: '2026-12',
    included_in_budget: false,
  });
  assert.equal(upGoal.status, 'success');

  const upSharing = handleLocalObligationAction(scope, 'obligation.upsert', {
    kind: 'SHARING',
    title: 'Bakti Orang Tua',
    amount: 500_000,
    due_day: 5,
    month_key: '2026-12',
    included_in_budget: true,
  });
  assert.equal(upSharing.status, 'success');

  const listed = handleLocalObligationAction(scope, 'obligation.list', { month_key: '2026-12' });
  assert.equal(listed.status, 'success');
  const rows = ((listed.data as { obligations: Array<{ obligation_id: string }> }).obligations) || [];
  assert.equal(rows.length, 3);

  const sumBefore = summarizeUnpaidObligations(rows as never, '2026-12');
  assert.equal(sumBefore.unpaidTotal, 2_250_000);
  assert.equal(sumBefore.unpaidInBudget, 1_250_000);
  assert.equal(sumBefore.unpaidOutsideBudget, 1_000_000);
  assert.equal(sumBefore.unpaidBills, 750_000);
  assert.equal(sumBefore.unpaidGoalDeposits, 1_000_000);
  assert.equal(sumBefore.unpaidSharing, 500_000);

  // Tandai tagihan listrik lunas
  const billId = (upBill.data as { obligation: { obligation_id: string } }).obligation.obligation_id;
  const toggled = handleLocalObligationAction(scope, 'obligation.toggle_paid', {
    obligation_id: billId,
    is_paid: true,
  });
  assert.equal(toggled.status, 'success');

  const listedAfter = handleLocalObligationAction(scope, 'obligation.list', { month_key: '2026-12' });
  const rowsAfter = (listedAfter.data as { obligations: never[] }).obligations;
  const sumAfter = summarizeUnpaidObligations(rowsAfter, '2026-12');
  assert.equal(sumAfter.unpaidTotal, 1_500_000);
  assert.equal(sumAfter.paidTotal, 750_000);

  // Hapus satu item
  const del = handleLocalObligationAction(scope, 'obligation.delete', { obligation_id: billId });
  assert.equal(del.status, 'success');
  clearLocalObligationsForTests(scope);
});

test('TAHAP 2.1: migrasi SQL v3.1.3 idempoten + RLS aktif dan wiring Trial + Google Drive/Sheets lengkap', () => {
  const root = process.cwd();
  const sql = fs.readFileSync(
    path.join(root, 'supabase', 'sakuruma_supabase_migration_v3_1_3_obligations_and_sinking_funds.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.trial_obligations/i);
  assert.match(sql, /ALTER TABLE public\.trial_obligations ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.trial_obligations FROM PUBLIC, anon/i);
  assert.match(sql, /sakuruma_current_family_id\(\)/i);

  const trialAdapter = fs.readFileSync(path.join(root, 'src', 'lib', 'trialAdapter.ts'), 'utf8');
  assert.match(trialAdapter, /handleTrialObligationAction/);

  const driveProxy = fs.readFileSync(
    path.join(root, 'supabase', 'functions', 'google-drive-proxy', 'index.ts'),
    'utf8'
  );
  assert.match(driveProxy, /handleDriveObligationAction/);

  const driveObl = fs.readFileSync(
    path.join(root, 'supabase', 'functions', 'google-drive-proxy', 'obligations.ts'),
    'utf8'
  );
  assert.match(driveObl, /OBLIGATIONS/);
});

// ============================================================================
// TAHAP 2.3: SINKING FUND OTOMATIS & KONEKSI KALENDER
// ============================================================================

test('TAHAP 2.3: sinking fund 6.000.000 / 18 bulan -> ~333.333/bln dan terhubung ke kalender lintas bulan', () => {
  const plan = computeSinkingFundPlan({
    title: 'Pajak & Servis Tahunan Mobil',
    targetAmount: 6_000_000,
    savedAmount: 0,
    targetDateIso: '2028-06-15',
    dueDay: 31,
    referenceDate: new Date(2026, 11, 15), // Des 2026 -> Jun 2028 = 18 bulan
  });

  assert.equal(plan.monthsRemaining, 18);
  assert.equal(plan.remainingAmount, 6_000_000);
  assert.equal(plan.monthlyContribution, 333_333);
  assert.equal(plan.dueDay, 31);

  const scope = 'test_sinking_cal';
  clearLocalObligationsForTests(scope);
  handleLocalObligationAction(scope, 'obligation.upsert', {
    kind: 'GOAL_DEPOSIT',
    title: plan.title,
    amount: plan.monthlyContribution,
    due_day: 31,
    month_key: '2026-12',
    included_in_budget: true,
    is_sinking_fund: true,
    sinking_target_amount: plan.targetAmount,
    sinking_target_date: plan.targetDateIso,
  });

  // Cek kemunculan otomatis di Februari 2027 (tanggal 31 otomatis di-clamp ke 28 Feb)
  const febList = handleLocalObligationAction(scope, 'obligation.list', { month_key: '2027-02' });
  const febRows = (febList.data as { obligations: never[] }).obligations;
  assert.equal(febRows.length, 1);

  const febEvents = buildObligationCalendarEvents(febRows, '2027-02');
  assert.equal(febEvents.length, 1);
  assert.equal(febEvents[0].dateIso, '2027-02-28');
  assert.equal(febEvents[0].kind, 'SINKING_FUND');
  assert.equal(febEvents[0].amount, 333_333);

  clearLocalObligationsForTests(scope);
});

// ============================================================================
// TAHAP 2.4: TAWARAN LEMBUT SETELAH PEMASUKAN + ACUAN NISAB TRANSPARAN
// ============================================================================

test('TAHAP 2.4: tawaran lembut pasca pemasukan menampilkan zakat/sedekah/bakti & sumber nisab transparan', () => {
  // Di atas nisab bulanan (85 gr * 1.400.000 / 12 = 9.916.667)
  const above = buildPostIncomeBerkahOffer({
    incomeAmountIdr: 12_000_000,
    monthlyTotalIncomeIdr: 12_000_000,
    goldPricePerGramIdr: 1_400_000,
  });

  assert.equal(above.nisabGoldGrams, 85);
  assert.equal(above.yearlyNisabIdr, 119_000_000);
  assert.equal(above.monthlyNisabIdr, 9_916_667);
  assert.equal(above.isAboveMonthlyNisab, true);
  assert.equal(above.sourceCitation, NISAB_REFERENCE_SOURCE);
  assert.match(above.sourceCitation, /Fatwa MUI No\. 3 Tahun 2003/i);
  assert.match(above.sourceCitation, /BAZNAS/i);
  assert.match(above.nisabFormulaText, /85 gr emas/i);

  const zakatOpt = above.options.find((o) => o.id === 'ZAKAT');
  const sedekahOpt = above.options.find((o) => o.id === 'SEDEKAH');
  const baktiOpt = above.options.find((o) => o.id === 'BAKTI_ORANG_TUA');
  assert.ok(zakatOpt && sedekahOpt && baktiOpt);
  assert.equal(zakatOpt.suggestedAmountIdr, 300_000); // 2.5% dari 12jt
  assert.equal(zakatOpt.isObligatoryHint, true);

  // Di bawah nisab bulanan
  const below = buildPostIncomeBerkahOffer({
    incomeAmountIdr: 5_000_000,
    monthlyTotalIncomeIdr: 5_000_000,
    goldPricePerGramIdr: 1_400_000,
  });
  assert.equal(below.isAboveMonthlyNisab, false);
  const belowZakat = below.options.find((o) => o.id === 'ZAKAT');
  assert.equal(belowZakat?.isObligatoryHint, false);
});
