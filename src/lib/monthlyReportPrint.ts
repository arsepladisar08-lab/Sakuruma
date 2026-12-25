import { formatIdr } from './format.ts';
import {
  evaluateLifetimeAccess,
  type LifetimeAccessEvaluation,
  type LifetimeAccessEvaluationInput,
} from './lifetimeGate.ts';
import type { MonthlyRitualNote } from './monthlyRitual';
import type { GoalRecord, WalletRecord } from '../types/contract';

export interface PrintableCategoryRow {
  label: string;
  amount: number;
  percent: number;
}

export interface PrintableMonthlyReportInput {
  familyName: string;
  monthLabel: string;
  lifePhaseLabel: string;
  levelLabel: string;
  totalIncome: number;
  totalExpense: number;
  topCategories: PrintableCategoryRow[];
  wallets: WalletRecord[];
  goals: GoalRecord[];
  ritualNote: MonthlyRitualNote | null;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Menghasilkan dokumen HTML editorial A4 siap cetak / Simpan PDF (100% privat di browser).
 */
export function buildPrintableMonthlyReportHtml(input: PrintableMonthlyReportInput): string {
  const surplus = input.totalIncome - input.totalExpense;
  const savingsRate =
    input.totalIncome > 0 ? Math.max(0, Math.round((surplus / input.totalIncome) * 100)) : 0;
  const printedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const catRows =
    input.topCategories.length > 0
      ? input.topCategories
          .slice(0, 6)
          .map(
            (c) => `
          <tr>
            <td>${escapeHtml(c.label)}</td>
            <td style="width:38%">
              <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.max(2, c.percent))}%"></div></div>
            </td>
            <td class="num">${c.percent}%</td>
            <td class="num strong">${escapeHtml(formatIdr(c.amount))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="muted">Belum ada pengeluaran tercatat pada bulan ini.</td></tr>`;

  const walletRows =
    input.wallets.length > 0
      ? input.wallets
          .slice(0, 8)
          .map(
            (w) => `
          <div class="mini-card">
            <div class="mini-label">${escapeHtml(w.name)}</div>
            <div class="mini-val">${escapeHtml(formatIdr(w.current_balance))}</div>
          </div>`
          )
          .join('')
      : `<div class="muted">Belum ada dompet aktif.</div>`;

  const goalRows =
    input.goals.length > 0
      ? input.goals
          .slice(0, 6)
          .map((g) => {
            const pct =
              g.target_amount > 0
                ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                : 0;
            return `
            <div class="goal-row">
              <div class="goal-head">
                <span>${escapeHtml(g.title)}</span>
                <span class="num">${pct}% · ${escapeHtml(formatIdr(g.current_amount))} / ${escapeHtml(formatIdr(g.target_amount))}</span>
              </div>
              <div class="bar-track"><div class="bar-fill sage" style="width:${pct}%"></div></div>
            </div>`;
          })
          .join('')
      : `<div class="muted">Belum ada target tabungan aktif.</div>`;

  const ritualBlock =
    input.ritualNote &&
    (input.ritualNote.gratitude_note || input.ritualNote.adjustment_note || input.ritualNote.next_focus_note)
      ? `
      <section class="section">
        <h2>Catatan Ritual 10 Menit</h2>
        <div class="ritual-box">
          ${input.ritualNote.gratitude_note ? `<p><strong>Hal yang Disyukuri:</strong> ${escapeHtml(input.ritualNote.gratitude_note)}</p>` : ''}
          ${input.ritualNote.adjustment_note ? `<p><strong>Penyesuaian Ringan:</strong> ${escapeHtml(input.ritualNote.adjustment_note)}</p>` : ''}
          ${input.ritualNote.next_focus_note ? `<p><strong>Fokus Bulan Depan:</strong> ${escapeHtml(input.ritualNote.next_focus_note)}</p>` : ''}
        </div>
      </section>`
      : '';

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Keuangan ${escapeHtml(input.familyName)} — ${escapeHtml(input.monthLabel)}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #FAF7F2;
      color: #231F1C;
      line-height: 1.5;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2D9CE;
      border-radius: 20px;
      padding: 36px 40px;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid #E2D9CE;
      padding-bottom: 20px;
    }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #AE421F; }
    h1 { margin: 6px 0 4px; font-size: 26px; letter-spacing: -0.02em; }
    .sub { font-size: 13px; color: #5C544D; margin: 0; }
    .meta { text-align: right; font-size: 12px; color: #5C544D; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 22px; }
    .kpi { background: #FAF7F2; border: 1px solid #E2D9CE; border-radius: 14px; padding: 14px; }
    .kpi-label { font-size: 11px; color: #5C544D; font-weight: 600; }
    .kpi-val { font-size: 16px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-val.income { color: #1E6F50; }
    .kpi-val.expense { color: #B42318; }
    .section { margin-top: 26px; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; color: #5C544D; margin: 0 0 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 8px 6px; border-bottom: 1px solid #F0EAE1; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 700; }
    .bar-track { height: 7px; background: #F3EDE4; border-radius: 99px; overflow: hidden; }
    .bar-fill { height: 100%; background: #AE421F; border-radius: 99px; }
    .bar-fill.sage { background: #1E6F50; }
    .wallet-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .mini-card { border: 1px solid #E2D9CE; border-radius: 12px; padding: 10px 12px; background: #FAF7F2; }
    .mini-label { font-size: 11px; color: #5C544D; }
    .mini-val { font-size: 14px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .goal-row { margin-bottom: 10px; }
    .goal-head { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; margin-bottom: 5px; }
    .ritual-box { background: #FAF7F2; border-left: 3px solid #AE421F; border-radius: 10px; padding: 14px 16px; font-size: 13px; }
    .ritual-box p { margin: 0 0 8px; }
    .ritual-box p:last-child { margin-bottom: 0; }
    .muted { font-size: 12px; color: #5C544D; }
    .footer { margin-top: 30px; padding-top: 14px; border-top: 1px solid #E2D9CE; display: flex; justify-content: space-between; font-size: 11px; color: #5C544D; }
    .print-bar { max-width: 780px; margin: 0 auto 14px; display: flex; justify-content: flex-end; }
    .btn-print { background: #AE421F; color: #FFF; border: none; border-radius: 99px; padding: 10px 22px; font-size: 13px; font-weight: 600; cursor: pointer; }
    @media print {
      body { background: #FFF; padding: 0; }
      .sheet { border: none; padding: 0; }
      .print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn-print" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
  </div>
  <article class="sheet">
    <header class="top">
      <div>
        <div class="brand">Sakuruma · Laporan Bulanan</div>
        <h1>${escapeHtml(input.familyName)}</h1>
        <p class="sub">Periode ${escapeHtml(input.monthLabel)}</p>
      </div>
      <div class="meta">
        <div>${escapeHtml(input.lifePhaseLabel)}</div>
        <div>${escapeHtml(input.levelLabel)}</div>
        <div>Dicetak ${escapeHtml(printedDate)}</div>
      </div>
    </header>

    <section class="kpis">
      <div class="kpi">
        <div class="kpi-label">Pemasukan</div>
        <div class="kpi-val income">${escapeHtml(formatIdr(input.totalIncome))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Pengeluaran</div>
        <div class="kpi-val expense">${escapeHtml(formatIdr(input.totalExpense))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Selisih Bersih</div>
        <div class="kpi-val ${surplus >= 0 ? 'income' : 'expense'}">${escapeHtml(formatIdr(surplus))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Rasio Simpan</div>
        <div class="kpi-val">${savingsRate}%</div>
      </div>
    </section>

    <section class="section">
      <h2>Pos Pengeluaran Terbesar</h2>
      <table><tbody>${catRows}</tbody></table>
    </section>

    <section class="section">
      <h2>Saldo Dompet</h2>
      <div class="wallet-grid">${walletRows}</div>
    </section>

    <section class="section">
      <h2>Progres Target Tabungan</h2>
      ${goalRows}
    </section>

    ${ritualBlock}

    <footer class="footer">
      <span>Sakuruma — Tenang bareng, tercatat rapi di rumah sendiri.</span>
      <span>100% Data Milik Keluarga</span>
    </footer>
  </article>
</body>
</html>`;
}

export interface PrintableReportGateResult {
  allowed: boolean;
  access: LifetimeAccessEvaluation;
  reason?: string;
}

export function checkPrintableMonthlyReportAccess(
  accessInput?: LifetimeAccessEvaluationInput
): PrintableReportGateResult {
  const access = evaluateLifetimeAccess(accessInput || {});
  if (access.canPrintA4Report) {
    return { allowed: true, access };
  }
  return {
    allowed: false,
    access,
    reason:
      'Ekspor Laporan Bulanan Siap Cetak A4 adalah manfaat Sakuruma Serumah Lifetime. Ringkasan laporan di aplikasi & Salin Ringkasan tetap gratis selamanya.',
  };
}

export function openPrintableMonthlyReport(
  input: PrintableMonthlyReportInput,
  accessInput?: LifetimeAccessEvaluationInput
): { opened: boolean; gated?: boolean; message?: string; access?: LifetimeAccessEvaluation } {
  if (accessInput) {
    const gate = checkPrintableMonthlyReportAccess(accessInput);
    if (!gate.allowed) {
      return { opened: false, gated: true, message: gate.reason, access: gate.access };
    }
  }
  if (typeof window === 'undefined') return { opened: false };
  const html = buildPrintableMonthlyReportHtml(input);
  const win = window.open('', '_blank', 'noopener,noreferrer');
  if (!win) {
    return {
      opened: false,
      message: 'Izinkan pop-up browser untuk membuka versi cetak PDF.',
    };
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  return { opened: true };
}

