import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { splitIdrParts } from './moneyFormatParts.ts';
import { getOverBudgetGentleCopy, getSafeToSpendAlertStyle } from './gentleAlertCopy.ts';
import { isMajorCelebrationMoment, shouldTriggerConfetti } from './celebrationConfetti.ts';
import { SINGLE_PHASE_MISSIONS } from './singlePhaseMissions.ts';
import { isTabHiddenByLifePhase } from './journeyStore.ts';
import {
  buildSingleToMarriedPreservationPlan,
  isSingleToMarriedTransition,
} from './lifePhaseTransition.ts';
import { MONEY_DATE_STEPS, buildCalmMoneyDateSummary } from './moneyDate.ts';
import {
  DEFAULT_PAYDAY_PERCENTS,
  PAYDAY_BUCKETS,
  buildPaydayObligationPayloads,
  computePaydayAllocation,
} from './paydayAllocator.ts';
import type { WalletRecord } from '../types/contract';

const ROOT = process.cwd();

test('TAHAP 8A.1: lazy-loading halaman/komponen berat & pemecahan vendor chunk', () => {
  const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteConfig, /'motion-vendor':\s*\['framer-motion'\]/);
  assert.match(viteConfig, /'supabase-vendor':\s*\['@supabase\/supabase-js'\]/);

  const familyHub = fs.readFileSync(path.join(ROOT, 'src/pages/FamilyHubPage.tsx'), 'utf8');
  assert.match(familyHub, /lazy\(\(\)\s*=>\s*import\('\.\.\/components\/family\/SnakesLaddersBoard'\)/);

  const txPage = fs.readFileSync(path.join(ROOT, 'src/pages/TransactionsPage.tsx'), 'utf8');
  assert.match(txPage, /lazy\(\(\)\s*=>\s*import\('\.\.\/components\/tx\/ImportTransactionsModal'\)/);

  const dashboard = fs.readFileSync(path.join(ROOT, 'src/pages/DashboardPage.tsx'), 'utf8');
  assert.match(dashboard, /from '\.\.\/components\/charts\/LazyFinanceCharts'/);

  const appShell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(appShell, /lazy\(\(\)\s*=>\s*import\('\.\.\/tour\/ProductTourOverlay'\)/);
});

test('TAHAP 8A.2: perlindungan layout mobile 360px di AppShell (overflow-x-clip & sheet scrollable)', () => {
  const appShell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(appShell, /overflow-x-clip/);
  assert.match(appShell, /max-h-\[88dvh\].*overflow-y-auto/);
  assert.match(appShell, /isTabHiddenByLifePhase\('couple'/);
  assert.match(appShell, /isTabHiddenByLifePhase\('family'/);
});

test('TAHAP 9.1: splitIdrParts memisahkan prefiks Rp agar diredupkan dan digit tetap tajam', () => {
  const pos = splitIdrParts(1250000);
  assert.equal(pos.isDash, false);
  assert.equal(pos.sign, '');
  assert.equal(pos.prefix, 'Rp');
  assert.equal(pos.digits, '1.250.000');

  const signedPos = splitIdrParts(50000, { signed: true });
  assert.equal(signedPos.sign, '+');
  assert.equal(signedPos.prefix, 'Rp');
  assert.equal(signedPos.digits, '50.000');

  const signedNeg = splitIdrParts(-75000, { signed: true });
  assert.equal(signedNeg.sign, '-');
  assert.equal(signedNeg.prefix, 'Rp');
  assert.equal(signedNeg.digits, '75.000');

  const empty = splitIdrParts(null);
  assert.equal(empty.isDash, true);
});

test('TAHAP 9.2: peringatan bernuansa amber/terakota dengan bahasa lembut tanpa menuding', () => {
  const waspada = getSafeToSpendAlertStyle('WASPADA');
  assert.equal(waspada.severity, 'amber');
  assert.match(waspada.wrapClass, /pastel-butter/);

  const ketat = getSafeToSpendAlertStyle('KETAT');
  assert.equal(ketat.severity, 'terracotta');
  assert.match(ketat.wrapClass, /pastel-peach/);
  assert.doesNotMatch(ketat.badgeText, /Siaga|Bahaya|Bocor/i);

  const overCopy = getOverBudgetGentleCopy('Makan & Dapur', 112);
  assert.match(overCopy, /Tidak perlu panik/);
  assert.doesNotMatch(overCopy, /boros|gagal|salah/i);
});

test('TAHAP 9.3: confetti hanya momen besar & selalu menghormati prefers-reduced-motion', () => {
  assert.equal(isMajorCelebrationMoment('GOAL_COMPLETED'), true);
  assert.equal(isMajorCelebrationMoment('LEVEL_UP'), true);
  assert.equal(isMajorCelebrationMoment('MARRIED_MILESTONE'), true);
  assert.equal(isMajorCelebrationMoment('GAME_VICTORY'), true);

  assert.equal(shouldTriggerConfetti('GOAL_COMPLETED', false), true);
  assert.equal(shouldTriggerConfetti('GOAL_COMPLETED', true), false);
  assert.equal(shouldTriggerConfetti('LEVEL_UP', true), false);
  assert.equal(shouldTriggerConfetti('MARRIED_MILESTONE', true), false);

  // Aksi rutin tidak boleh memicu confetti walau motion aktif
  assert.equal(shouldTriggerConfetti('ROUTINE_TX', false), false);
  assert.equal(shouldTriggerConfetti('DAILY_CHECKIN', false), false);
  assert.equal(shouldTriggerConfetti('INBOX_CLEARED', false), false);
});

test('TAHAP 10.1: fase Single melipat menu Berdua/Keluarga & menyediakan 4 misi inti', () => {
  assert.equal(isTabHiddenByLifePhase('couple', 'SINGLE'), true);
  assert.equal(isTabHiddenByLifePhase('family', 'SINGLE'), true);
  assert.equal(isTabHiddenByLifePhase('couple', 'NEWLYWED'), false);
  assert.equal(isTabHiddenByLifePhase('family', 'YOUNG_FAMILY'), false);

  const ids = SINGLE_PHASE_MISSIONS.map((m) => m.id);
  assert.deepEqual(ids, [
    'dana_darurat_6x',
    'dana_senang_senang',
    'bakti_orang_tua',
    'masa_depan',
  ]);
});

test('TAHAP 10.2: transisi Single -> Menikah menjaga riwayat lama tetap utuh & pribadi (PERSONAL)', () => {
  assert.equal(isSingleToMarriedTransition('SINGLE', 'NEWLYWED'), true);
  assert.equal(isSingleToMarriedTransition('SINGLE', 'YOUNG_FAMILY'), true);
  assert.equal(isSingleToMarriedTransition('NEWLYWED', 'YOUNG_FAMILY'), false);

  const existingWallets: WalletRecord[] = [
    {
      wallet_id: 'w1',
      name: 'BCA Gaji Lama',
      wallet_type: 'BANK',
      ownership_type: 'PERSONAL',
      visibility: 'PERSONAL',
      owner_user_id: 'u1',
      opening_balance: 5_000_000,
      current_balance: 7_500_000,
      status: 'ACTIVE',
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      wallet_id: 'w2',
      name: 'Dompet Tunai Lama',
      wallet_type: 'CASH',
      ownership_type: 'SHARED',
      visibility: 'SHARED',
      owner_user_id: 'u1',
      opening_balance: 500_000,
      current_balance: 800_000,
      status: 'ACTIVE',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ];

  const plan = buildSingleToMarriedPreservationPlan(existingWallets, 'u1');
  assert.equal(plan.keepsHistoryIntact, true);
  assert.equal(plan.totalExistingWallets, 2);
  assert.equal(plan.alreadyPersonalCount, 1);
  assert.equal(plan.walletsToMarkPersonal.length, 1);
  assert.equal(plan.walletsToMarkPersonal[0].wallet_id, 'w2');
});

test('TAHAP 10.3: Money Date 4 langkah (Syukur, Ringkasan tanpa menuding, Sesuaikan RAB, 1 Foto)', () => {
  assert.deepEqual(
    MONEY_DATE_STEPS.map((s) => s.id),
    ['syukur', 'ringkasan', 'rab', 'foto']
  );

  const deficitSummary = buildCalmMoneyDateSummary({
    monthIncomeIdr: 8_000_000,
    monthExpenseIdr: 8_750_000,
    totalLiquidBalanceIdr: 4_000_000,
  });
  assert.equal(deficitSummary.surplusIdr, -750_000);
  assert.match(deficitSummary.gentleReflection, /Tidak perlu saling menyalahkan/);
});

test('TAHAP 10.4: Satu Layar Alokasi Gaji 5 pos akurat tanpa selisih pembulatan & sinkron ke Kewajiban 2.1', () => {
  assert.deepEqual(
    PAYDAY_BUCKETS.map((b) => b.id),
    ['zakat_sedekah', 'tagihan', 'dana_darurat_tujuan', 'rumah', 'jatah_pribadi']
  );

  // Uji angka ganjil untuk memastikan total alokasi persis sama dengan gaji saat 100%
  const alloc = computePaydayAllocation(9_876_543, DEFAULT_PAYDAY_PERCENTS);
  assert.equal(alloc.totalPercent, 100);
  assert.equal(alloc.isExactHundred, true);
  assert.equal(alloc.allocatedTotalIdr, 9_876_543);
  assert.equal(alloc.unallocatedIdr, 0);

  const payloads = buildPaydayObligationPayloads('2026-06', alloc);
  assert.equal(payloads.length, 3);
  assert.deepEqual(
    payloads.map((p) => p.kind),
    ['SHARING', 'BILL', 'GOAL_DEPOSIT']
  );
  assert.ok(payloads.every((p) => p.month_key === '2026-06' && p.is_paid === false));
});
