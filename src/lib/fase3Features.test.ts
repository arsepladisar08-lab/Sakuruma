import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCalmInsights } from './calmInsights.ts';
import { buildPrintableMonthlyReportHtml } from './monthlyReportPrint.ts';
import type { DashboardSummaryData, TransactionRecord } from '../types/contract.ts';

test('Fase 3: Wawasan Tenang (CalmInsights) & Laporan Bulanan A4 Siap Cetak', async (t) => {
  await t.test('detects near-limit budget (>=80%), small frequent leak, and end-of-month ritual reminder', () => {
    const budgets: DashboardSummaryData['budgets'] = [
      {
        category_key: 'makan',
        label: 'Makan & Minum',
        monthly_limit: 2_000_000,
        spent: 1_750_000,
        remaining: 250_000,
        ratio: 0.875,
        is_over: false,
      },
    ];
    const txs: TransactionRecord[] = Array.from({ length: 5 }, (_, i) => ({
      tx_id: `t${i}`,
      idempotency_key: `idem_${i}`,
      tx_type: 'EXPENSE',
      wallet_id: 'w1',
      to_wallet_id: null,
      goal_id: null,
      category_key: 'kopi',
      amount: 35_000,
      occurred_at: '2026-12-10T08:00:00Z',
      month_key: '2026-12',
      note: 'Kopi susu',
      receipt_file_id: null,
      receipt_url: null,
      created_by: 'u1',
      created_by_name: 'Budi',
      created_at: '2026-12-10T08:00:00Z',
      is_archived: false,
      archived_at: null,
      archived_by: null,
    }));

    const insights = buildCalmInsights({
      transactions: txs,
      budgets,
      totalIncome: 10_000_000,
      totalExpense: 4_000_000,
      ritualDoneThisMonth: false,
      dayOfMonth: 27,
    });

    assert.equal(insights.length, 3);
    assert.ok(insights.some((i) => i.id === 'budget-makan'));
    assert.ok(insights.some((i) => i.id === 'micro-leak-kopi'));
    assert.ok(insights.some((i) => i.id === 'ritual-reminder'));
  });

  await t.test('celebrates healthy surplus (>=15%) when no urgent alerts fill the 3 slots', () => {
    const insights = buildCalmInsights({
      transactions: [],
      budgets: [],
      totalIncome: 10_000_000,
      totalExpense: 6_500_000,
      ritualDoneThisMonth: true,
      dayOfMonth: 12,
    });

    assert.equal(insights.length, 1);
    assert.equal(insights[0].id, 'healthy-surplus');
    assert.match(insights[0].title, /35%/);
  });

  await t.test('builds XSS-safe printable A4 HTML monthly report including Ritual notes', () => {
    const html = buildPrintableMonthlyReportHtml({
      familyName: 'Keluarga <script>alert(1)</script> Damai',
      monthLabel: 'Desember 2026',
      lifePhaseLabel: 'Pasangan Baru Menikah',
      levelLabel: 'Lv.2 · Mulai Rapi',
      totalIncome: 12_000_000,
      totalExpense: 7_200_000,
      topCategories: [{ label: 'Belanja Dapur', amount: 3_000_000, percent: 42 }],
      wallets: [],
      goals: [],
      ritualNote: {
        month_key: '2026-12',
        gratitude_note: 'Alhamdulillah sehat & cukup',
        adjustment_note: 'Kurangi jajan impulsif',
        next_focus_note: 'Tambah dana darurat',
        updated_at: '2026-12-25T00:00:00Z',
      },
    });

    assert.ok(html.includes('<!doctype html>'));
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(html.includes('Alhamdulillah sehat &amp; cukup'));
    assert.ok(html.includes('40%'));
  });
});
