import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  evaluateLifetimeAccess,
  FREE_DAILY_SCAN_LIMIT,
  LIFETIME_DAILY_SCAN_LIMIT,
  LIFETIME_GRACE_PERIOD_DAYS,
} from './lifetimeGate.ts';
import { checkPrintableMonthlyReportAccess } from './monthlyReportPrint.ts';
import {
  canAdminReviewSyiarPayout,
  canUserRequestSyiarPayout,
} from './syiarPayout.ts';
import {
  buildObligationPayloadFromRabItem,
  inferObligationKindFromRabText,
} from './budgetPlanStore.ts';
import { computeSafeToSpend } from './journeyStore.ts';
import {
  clearLocalObligationsForTests,
  handleLocalObligationAction,
} from './obligationsAndSinkingFund.ts';
import {
  DRIVE_CELL_SAFE_LIMIT,
  pickNewerScrapbookState,
  prepareScrapbookPayloadForDrive,
} from './driveMemoryPayload.ts';
import {
  buildMigrationStatusFromRow,
  hasBothSpousesVerified,
} from './supabaseToDriveMigration.ts';
import type { ObligationRecord } from '../types/contract';

describe('TAHAP 5.1 — Fair Lifetime Gate & 30-Day Grace Period', () => {
  it('grants full scan quota (30/day) and A4 report export during 30-day grace period for FREE users', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    const createdTenDaysAgo = '2026-12-15T10:00:00.000Z';

    const evalGrace = evaluateLifetimeAccess({
      licenseTier: 'FREE',
      familyCreatedAt: createdTenDaysAgo,
      restrictionStartAt: '2026-12-01T00:00:00.000Z',
      now,
    });

    assert.equal(evalGrace.isLifetime, false);
    assert.equal(evalGrace.inGracePeriod, true);
    assert.equal(evalGrace.graceDaysRemaining, 20);
    assert.equal(evalGrace.dailyScanLimit, LIFETIME_DAILY_SCAN_LIMIT);
    assert.equal(evalGrace.canPrintA4Report, true);
    assert.equal(evalGrace.effectiveTier, 'GRACE_PERIOD');
  });

  it('falls back fairly to Sakuruma Dasar (5 scans/day, A4 locked) after grace period expires', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    const createdSixtyDaysAgo = '2026-10-25T10:00:00.000Z';
    const restrictionStartAt = '2026-11-01T00:00:00.000Z';

    const evalFree = evaluateLifetimeAccess({
      licenseTier: 'FREE',
      familyCreatedAt: createdSixtyDaysAgo,
      restrictionStartAt,
      now,
    });

    assert.equal(evalFree.isLifetime, false);
    assert.equal(evalFree.inGracePeriod, false);
    assert.equal(evalFree.graceDaysRemaining, 0);
    assert.equal(evalFree.dailyScanLimit, FREE_DAILY_SCAN_LIMIT);
    assert.equal(evalFree.canPrintA4Report, false);
    assert.equal(evalFree.effectiveTier, 'FREE');

    const printCheck = checkPrintableMonthlyReportAccess({
      licenseTier: 'FREE',
      familyCreatedAt: createdSixtyDaysAgo,
      restrictionStartAt,
      now,
    });
    assert.equal(printCheck.allowed, false);
    assert.match(printCheck.reason || '', /Lifetime/i);
  });

  it('unlocks Lifetime Serumah & Lifetime Founder permanently regardless of account age', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    const evalLife = evaluateLifetimeAccess({
      licenseTier: 'LIFETIME_SERUMAH',
      familyCreatedAt: '2024-01-01T00:00:00.000Z',
      now,
    });

    assert.equal(evalLife.isLifetime, true);
    assert.equal(evalLife.dailyScanLimit, LIFETIME_DAILY_SCAN_LIMIT);
    assert.equal(evalLife.canPrintA4Report, true);
    assert.equal(evalLife.effectiveTier, 'LIFETIME');
    assert.equal(LIFETIME_GRACE_PERIOD_DAYS, 30);
  });
});

describe('TAHAP 5.2 — Syiar Payout Claim Flow & Safe SQL Constraint Migration', () => {
  it('enforces honest state transitions PENDING -> REQUESTED -> PAID / REJECTED and manual payout toggle', () => {
    assert.equal(canUserRequestSyiarPayout('PENDING', false), false);
    assert.equal(canUserRequestSyiarPayout('PENDING', true), true);
    assert.equal(canUserRequestSyiarPayout('REJECTED', true), true);
    assert.equal(canUserRequestSyiarPayout('REQUESTED', true), false);
    assert.equal(canUserRequestSyiarPayout('PAID', true), false);

    assert.equal(canAdminReviewSyiarPayout('REQUESTED'), true);
    assert.equal(canAdminReviewSyiarPayout('PENDING'), true);
    assert.equal(canAdminReviewSyiarPayout('PAID'), false);
    assert.equal(canAdminReviewSyiarPayout('REJECTED'), false);
  });

  it('SQL v3.1.5 drops old CHECK on reward_status BEFORE adding new statuses, enables RLS, and never grants full profiles/families', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/sakuruma_supabase_migration_v3_1_5_lifetime_syiar_and_drive_sync.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    const dropIdx = sql.indexOf('DROP CONSTRAINT');
    const addCheckIdx = sql.indexOf("ADD CONSTRAINT referral_syiar_events_reward_status_check");
    assert.ok(dropIdx > 0 && addCheckIdx > dropIdx, 'Must drop old reward_status CHECK before adding new CHECK');

    assert.match(sql, /'PENDING',\s*'REQUESTED',\s*'APPROVED',\s*'PAID',\s*'REJECTED'/);
    assert.match(sql, /ALTER TABLE public\.app_runtime_settings ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /ALTER TABLE public\.family_drive_memory_migrations ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.request_syiar_payout\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_review_syiar_payout\(/);
    assert.doesNotMatch(sql, /GRANT\s+(ALL|INSERT|UPDATE|DELETE)\s+ON\s+(TABLE\s+)?public\.(profiles|families)\b/i);
  });
});

describe('TAHAP 6.1 — Focused Narrative & Simplified Secondary Dashboard Drawer', () => {
  it('anchors core promise "Uang Aman Hari Ini" in Landing, Login, SafeToSpend and wraps secondary cards in DashboardPage', () => {
    const landing = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/LandingPage.tsx'), 'utf8');
    const login = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/LoginPage.tsx'), 'utf8');
    const safeCard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dashboard/SafeToSpendAndQuickEntry.tsx'),
      'utf8'
    );
    const dashboard = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/DashboardPage.tsx'), 'utf8');

    assert.match(landing, /Uang Aman Hari Ini/);
    assert.match(login, /Uang Aman Hari Ini/);
    assert.match(safeCard, /Uang Aman Hari Ini/);
    assert.match(dashboard, /DashboardSecondaryDrawer/);
    assert.match(dashboard, /<JourneyQuestCard\s*\/>/);
    assert.match(dashboard, /<MonthlyRitualAndBerkahCard/);
    assert.match(dashboard, /<CalmInsightsStrip/);
  });
});

describe('TAHAP 6.2 — Sync Monthly Obligations (2.1 Schema) to Uang Aman in Trial & Sheets', () => {
  it('maps RAB items cleanly into TAHAP 2.1 ObligationRecord payload (BILL / GOAL_DEPOSIT / SHARING) without a second schema', () => {
    assert.equal(inferObligationKindFromRabText('Listrik & PDAM'), 'BILL');
    assert.equal(inferObligationKindFromRabText('Setoran Dana Darurat'), 'GOAL_DEPOSIT');
    assert.equal(inferObligationKindFromRabText('Sedekah & Bakti Orang Tua'), 'SHARING');

    const payload = buildObligationPayloadFromRabItem(
      { id: 'it_1', name: 'Listrik & PDAM', schedule: 'Januari - Juni', qty: 6, unitPrice: 750000 },
      { title: 'DANA OPERASIONAL RUMAH', linkedCategoryKey: 'tagihan_rumah' },
      '2026-12',
      6
    );
    assert.equal(payload.kind, 'BILL');
    assert.equal(payload.amount, 750000);
    assert.equal(payload.month_key, '2026-12');
    assert.equal(payload.included_in_budget, true);
  });

  it('deducts unpaid bills, target deposits, and sharing obligations consistently from computeSafeToSpend and restores Uang Aman once paid', () => {
    // 7 hari tersisa termasuk hari ini: 2026-12-25 -> 25..31 = 7 hari
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const baseObligations: ObligationRecord[] = [
      {
        obligation_id: 'ob_bill',
        kind: 'BILL',
        title: 'Listrik & Internet',
        amount: 1000000,
        due_day: 27,
        month_key: '2026-12',
        is_paid: false,
        paid_at: null,
        included_in_budget: true,
      },
      {
        obligation_id: 'ob_goal',
        kind: 'GOAL_DEPOSIT',
        title: 'Setoran Dana Darurat',
        amount: 500000,
        due_day: 28,
        month_key: '2026-12',
        is_paid: false,
        paid_at: null,
        included_in_budget: true,
      },
      {
        obligation_id: 'ob_share',
        kind: 'SHARING',
        title: 'Bakti Orang Tua & Sedekah',
        amount: 300000,
        due_day: 29,
        month_key: '2026-12',
        is_paid: false,
        paid_at: null,
        included_in_budget: true,
      },
    ];

    const unpaidRes = computeSafeToSpend({
      monthKey: '2026-12',
      totalBudgetLimit: 5000000,
      monthIncome: 6000000,
      monthExpense: 1000000,
      liquidBalance: 4000000,
      obligations: baseObligations,
      now,
    });

    // Dasar = 4.000.000; kewajiban belum lunas = 1.800.000 -> sisa_aman = 2.200.000; per_hari = floor(2.200.000 / 7) = 314.285
    assert.equal(unpaidRes.totalObligations, 1800000);
    assert.equal(unpaidRes.remainingPool, 2200000);
    assert.equal(unpaidRes.safePerDay, Math.floor(2200000 / 7));

    // Jika tagihan 1.000.000 sudah dibayar (dan tercatat sebagai pengeluaran + saldo berkurang 1.000.000)
    const afterPaid = computeSafeToSpend({
      monthKey: '2026-12',
      totalBudgetLimit: 5000000,
      monthIncome: 6000000,
      monthExpense: 2000000,
      liquidBalance: 3000000,
      obligations: baseObligations.map((o) =>
        o.obligation_id === 'ob_bill' ? { ...o, is_paid: true } : o
      ),
      now,
    });

    // Kewajiban tersisa = 800.000, dasar = 3.000.000 -> sisa_aman tetap konsisten 2.200.000 (tidak double-count!)
    assert.equal(afterPaid.totalObligations, 800000);
    assert.equal(afterPaid.remainingPool, 2200000);
    assert.equal(afterPaid.safePerDay, unpaidRes.safePerDay);
  });

  it('maintains parity between Trial/local obligation adapter and Google Drive Sheets obligations handler', () => {
    clearLocalObligationsForTests('test_family_6_2');
    const upserted = handleLocalObligationAction('test_family_6_2', 'obligation.upsert', {
      kind: 'SHARING',
      title: 'Sedekah Subuh',
      amount: 250000,
      due_day: 26,
      month_key: '2026-12',
      included_in_budget: true,
    });
    assert.equal(upserted.status, 'success');
    clearLocalObligationsForTests('test_family_6_2');

    const driveObHandler = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/google-drive-proxy/obligations.ts'),
      'utf8'
    );
    const budgetsPage = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/BudgetsPage.tsx'), 'utf8');
    assert.match(driveObHandler, /obligation\.list/);
    assert.match(driveObHandler, /obligation\.upsert/);
    assert.match(budgetsPage, /BudgetsUangAmanBanner/);
    assert.match(budgetsPage, /obligation\.list/);
  });
});

describe('TAHAP 7.1, 7.2 & 7.3 — Drive Adapter, Safe 2-Step Migration & Honest Privacy Copy', () => {
  it('prepares oversized scrapbook payloads safely for Google Sheets cells while preserving Drive URLs & gratitude notes', () => {
    const hugeBase64 = `data:image/jpeg;base64,${'A'.repeat(60000)}`;
    const prepared = prepareScrapbookPayloadForDrive({
      coupleNames: 'Budi & Siti',
      polaroidCaption: 'Kita, hari ini',
      polaroidPhoto: hugeBase64,
      polaroidDriveUrl: 'https://drive.google.com/file/d/abc123/view',
      dateNight: { title: 'Ngopi Santai', dateIso: '2026-12-28', timeWib: '19:30' },
      milestones: [
        {
          id: 'ms_1',
          title: 'Akad Nikah',
          dateLabel: '12 Okt',
          photoDataUrl: hugeBase64,
          driveUrl: 'https://drive.google.com/file/d/ms1/view',
        },
      ],
      gratitudeNotes: [{ id: 'g1', text: 'Alhamdulillah sehat selalu', createdAt: '2026-12-25T00:00:00Z' }],
      gallery: [],
      updatedAt: '2026-12-25T01:00:00Z',
    });

    assert.ok(JSON.stringify(prepared).length <= DRIVE_CELL_SAFE_LIMIT);
    assert.equal(prepared.polaroidDriveUrl, 'https://drive.google.com/file/d/abc123/view');
    assert.equal(prepared.milestones[0].driveUrl, 'https://drive.google.com/file/d/ms1/view');
    assert.equal(prepared.gratitudeNotes[0].text, 'Alhamdulillah sehat selalu');

    const newer = pickNewerScrapbookState(
      { coupleNames: 'Lama', updatedAt: '2026-12-20T00:00:00Z' },
      { coupleNames: 'Baru', updatedAt: '2026-12-25T00:00:00Z' }
    );
    assert.equal(newer?.coupleNames, 'Baru');
  });

  it('tracks 2-spouse verification cleanly and NEVER deletes Supabase copies automatically', () => {
    assert.equal(hasBothSpousesVerified(['u1']), false);
    assert.equal(hasBothSpousesVerified(['u1', 'u1']), false);
    assert.equal(hasBothSpousesVerified(['u1', 'u2']), true);

    const status = buildMigrationStatusFromRow({
      copied_to_drive: true,
      supabase_copy_retained: true,
      drive_record_count: 3,
      verified_by_user_ids: ['u1', 'u2'],
      verified_spouse_count: 2,
    });
    assert.equal(status.copiedToDrive, true);
    assert.equal(status.supabaseCopyRetained, true);
    assert.equal(status.readyForOwnerDeletionReview, true);

    // Static guard: migration module & Drive sync adapters must NEVER call .delete() on Supabase scrapbook/ritual tables
    const migrationSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/supabaseToDriveMigration.ts'),
      'utf8'
    );
    assert.doesNotMatch(migrationSrc, /\.delete\s*\(/);
  });

  it('updates privacy copy honestly across privacy.html, StorageAndAccessPage, and LoginPage', () => {
    const privacyHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/privacy.html'), 'utf8');
    const storagePage = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/StorageAndAccessPage.tsx'), 'utf8');
    const loginPage = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/LoginPage.tsx'), 'utf8');

    assert.match(privacyHtml, /5 kali\/pengguna\/hari/);
    assert.match(privacyHtml, /30 kali\/pengguna\/hari/);
    assert.match(privacyHtml, /COUPLE_MEMORIES/);
    assert.match(privacyHtml, /masih tersimpan di Supabase/i);
    assert.match(privacyHtml, /persetujuan eksplisit keluarga pemilik data/i);
    assert.doesNotMatch(privacyHtml, /tidak melatih model AI/i);

    assert.doesNotMatch(storagePage, /Data transaksi 100% tinggal di Google Sheets/i);
    assert.match(storagePage, /DriveMemoryMigrationCard/);
    assert.match(loginPage, /Supabase/);
    assert.match(loginPage, /Data transaksi di Google Drive sendiri/i);
  });
});
