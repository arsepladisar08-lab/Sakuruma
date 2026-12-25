import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Stub WebSocket for Node 18 when supabase-js initializes in test runtime
if (typeof (globalThis as Record<string, unknown>).WebSocket === 'undefined') {
  (globalThis as Record<string, unknown>).WebSocket = class MockWebSocket {};
}

const {
  advanceLevelIfEligible,
  computeSafeToSpend,
  createInitialJourneyState,
  evaluateCompletedQuests,
  isTabUnlockedForJourney,
  parseQuickTxLine,
} = await import('./journeyStore.ts');

describe('Fase 1: Adaptive Life-Phase Journey & Gamified Leveling', () => {
  it('locks higher-level tabs strictly without skip shortcuts and hides couple/family for SINGLE phase', () => {
    const lv1Single = createInitialJourneyState('SINGLE', 1);
    assert.equal(isTabUnlockedForJourney('dashboard', lv1Single).unlocked, true);
    assert.equal(isTabUnlockedForJourney('transactions', lv1Single).unlocked, true);
    assert.equal(isTabUnlockedForJourney('budgets', lv1Single).unlocked, false);
    assert.equal(isTabUnlockedForJourney('budgets', lv1Single).requiredLevel, 2);
    assert.equal(isTabUnlockedForJourney('maintenance', lv1Single).unlocked, false);
    assert.equal(isTabUnlockedForJourney('maintenance', lv1Single).requiredLevel, 3);
    assert.equal(isTabUnlockedForJourney('couple', lv1Single).hiddenByPhase, true);
    assert.equal(isTabUnlockedForJourney('couple', lv1Single).unlocked, false);

    const lv1Newlywed = createInitialJourneyState('NEWLYWED', 1);
    assert.equal(isTabUnlockedForJourney('couple', lv1Newlywed).hiddenByPhase, false);
    assert.equal(isTabUnlockedForJourney('couple', lv1Newlywed).unlocked, true);
  });

  it('advances strictly +1 level only after completing all quests for the current level', () => {
    const lv1 = createInitialJourneyState('NEWLYWED', 1);

    // Baru 2 transaksi & 0 target -> belum boleh naik level
    const partialQuests = evaluateCompletedQuests(lv1, {
      txCount: 2,
      goalCount: 0,
      budgetCount: 0,
      isDriveConnected: false,
    });
    const resPartial = advanceLevelIfEligible(lv1, partialQuests);
    assert.equal(resPartial.leveledUp, false);
    assert.equal(resPartial.nextState.current_level, 1);

    // 3 transaksi + 1 target -> semua misi Lv.1 tuntas -> naik ke Lv.2 (tidak melompat ke Lv.3/4)
    const fullLv1Quests = evaluateCompletedQuests(lv1, {
      txCount: 10,
      goalCount: 2,
      budgetCount: 3,
      isDriveConnected: true,
    });
    const resUp = advanceLevelIfEligible(lv1, fullLv1Quests);
    assert.equal(resUp.leveledUp, true);
    assert.equal(resUp.nextState.current_level, 2);
  });

  it('computes Safe-to-Spend (Uang Aman Hari Ini) accurately', () => {
    const safe = computeSafeToSpend({
      monthKey: '2026-12',
      totalBudgetLimit: 4_000_000,
      monthIncome: 8_000_000,
      monthExpense: 2_500_000,
      liquidBalance: 5_000_000,
      now: new Date(2026, 11, 22), // 22 Des 2026 -> sisa 10 hari (22..31)
    });
    assert.equal(safe.remainingDays, 10);
    assert.equal(safe.remainingPool, 1_500_000);
    assert.equal(safe.safePerDay, 150_000);
    assert.equal(safe.tone, 'AMAN');
  });

  it('parses natural 1-line Indonesian quick transactions accurately', () => {
    const coffee = parseQuickTxLine('kopi kenangan 28rb bca');
    assert.ok(coffee);
    assert.equal(coffee.tx_type, 'EXPENSE');
    assert.equal(coffee.amount, 28_000);
    assert.equal(coffee.walletHint, 'bca');
    assert.equal(coffee.categoryKey, 'makan_minum');

    const salary = parseQuickTxLine('+gaji bulanan 8.5jt mandiri');
    assert.ok(salary);
    assert.equal(salary.tx_type, 'INCOME');
    assert.equal(salary.amount, 8_500_000);
    assert.equal(salary.walletHint, 'mandiri');

    const charity = parseQuickTxLine('sedekah subuh 20k');
    assert.ok(charity);
    assert.equal(charity.tx_type, 'EXPENSE');
    assert.equal(charity.amount, 20_000);
    assert.equal(charity.categoryKey, 'sedekah_zakat');
  });
});
