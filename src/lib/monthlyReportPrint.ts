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

export interface PrintableMomentItem {
  title: string;
  dateLabel?: string;
  caption?: string;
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
  /** Total zakat, sedekah, atau bakti orang tua pada bulan laporan (TAHAP 11.5). */
  sedekahTotalIdr?: number;
  /** Jumlah catatan berbagi/sedekah pada bulan laporan. */
  sedekahTxCount?: number;
  /** Momen keluarga / kenangan / refleksi pilihan pada bulan laporan. */
  moments?: PrintableMomentItem[];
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
 * Menghasilkan dokumen HTML 1–2 halaman ala majalah editorial A4 siap cetak / Simpan PDF:
 * mencakup 4 pilar: Arus Kas, Impian, Momen, dan Sedekah (TAHAP 11.5).
 */
export function buildPrintableMonthlyReportHtml(input: PrintableMonthlyReportInput): string {
  const surplus = input.totalIncome - input.totalExpense;
  const savingsRate =
    input.totalIncome > 0 ? Math.max(0, Math.round((surplus / input.totalIncome) * 100)) : 0;
  const sedekahTotal = Math.max(0, Math.round(input.sedekahTotalIdr || 0));
  const sedekahCount = Math.max(0, Math.round(input.sedekahTxCount || 0));
  const sedekahRatio =
    input.totalIncome > 0 && sedekahTotal > 0
      ? ((sedekahTotal / input.totalIncome) * 100).toFixed(1)
      : null;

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
            <td style="width:36%">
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
          .slice(0, 6)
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
          .slice(0, 5)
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
      : `<div class="muted">Belum ada impian atau target tabungan yang dimulai bulan ini.</div>`;

  const compiledMoments: PrintableMomentItem[] = [...(input.moments || [])];
  if (input.ritualNote?.gratitude_note) {
    compiledMoments.unshift({
      title: 'Hal yang Disyukuri',
      caption: input.ritualNote.gratitude_note,
    });
  }
  if (input.ritualNote?.next_focus_note) {
    compiledMoments.push({
      title: 'Fokus Tenang Bulan Depan',
      caption: input.ritualNote.next_focus_note,
    });
  }
  if (input.ritualNote?.adjustment_note) {
    compiledMoments.push({
      title: 'Penyesuaian Ringan',
      caption: input.ritualNote.adjustment_note,
    });
  }

  const momentsBlock =
    compiledMoments.length > 0
      ? compiledMoments
          .slice(0, 4)
          .map(
            (m) => `
          <div class="moment-card">
            <div class="moment-head">
              <strong>${escapeHtml(m.title)}</strong>
              ${m.dateLabel ? `<span class="moment-date">${escapeHtml(m.dateLabel)}</span>` : ''}
            </div>
            ${m.caption ? `<p class="moment-caption">${escapeHtml(m.caption)}</p>` : ''}
          </div>`
          )
          .join('')
      : `<div class="moment-card"><p class="moment-caption muted">Tulis satu hal yang disyukuri pada Ritual 10 Menit agar momen hangat bulan ini tersimpan rapi di majalah keluarga.</p></div>`;

  const sedekahNarrative =
    sedekahTotal > 0
      ? `Bulan ini rumah mencatat <strong>${escapeHtml(formatIdr(sedekahTotal))}</strong> untuk berbagi, sedekah, atau bakti orang tua${
          sedekahCount > 0 ? ` (${sedekahCount} kali pencatatan)` : ''
        }${sedekahRatio ? ` — sekitar ${sedekahRatio}% dari pemasukan bulan ini` : ''}. Semoga menjadi pembuka keberkahan rezeki keluarga.`
      : `Belum ada catatan pos zakat, sedekah, atau bakti orang tua bulan ini. Kamu bisa menyisihkan dengan tenang sesuai kemampuan saat pemasukan berikutnya tiba.`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Edisi Bulanan ${escapeHtml(input.familyName)} — ${escapeHtml(input.monthLabel)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #FAF7F2;
      color: #231F1C;
      line-height: 1.5;
    }
    .sheet {
      max-width: 790px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2D9CE;
      border-radius: 22px;
      padding: 32px 38px;
    }
    .masthead {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #231F1C;
      padding-bottom: 16px;
      gap: 16px;
    }
    .kicker { font-size: 11px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: #AE421F; }
    h1 {
      margin: 4px 0 2px;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }
    .sub { font-size: 13px; color: #5C544D; margin: 0; }
    .meta { text-align: right; font-size: 11px; color: #5C544D; line-height: 1.5; }
    .issue-pill {
      display: inline-block;
      background: #FAF0E6;
      color: #AE421F;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 99px;
      margin-bottom: 4px;
    }
    .section { margin-top: 22px; break-inside: avoid; }
    .sec-head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin: 0 0 10px;
      border-bottom: 1px solid #EFE7DC;
      padding-bottom: 5px;
    }
    .sec-num { font-family: Georgia, serif; font-size: 15px; font-weight: 700; color: #AE421F; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.1em; color: #231F1C; margin: 0; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 10px; }
    .kpi { background: #FAF7F2; border: 1px solid #E2D9CE; border-radius: 14px; padding: 12px 14px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #5C544D; font-weight: 700; }
    .kpi-val { font-size: 15px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-val.income { color: #1E6F50; }
    .kpi-val.expense { color: #B42318; }
    .two-col { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 18px; align-items: start; margin-top: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    td { padding: 7px 5px; border-bottom: 1px solid #F0EAE1; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 700; }
    .bar-track { height: 7px; background: #F3EDE4; border-radius: 99px; overflow: hidden; }
    .bar-fill { height: 100%; background: #AE421F; border-radius: 99px; }
    .bar-fill.sage { background: #1E6F50; }
    .wallet-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .mini-card { border: 1px solid #E2D9CE; border-radius: 12px; padding: 9px 11px; background: #FAF7F2; }
    .mini-label { font-size: 10.5px; color: #5C544D; }
    .mini-val { font-size: 13px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .goal-row { margin-bottom: 10px; }
    .goal-head { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; margin-bottom: 4px; gap: 8px; }
    .editorial-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 18px; }
    .moment-stack { display: flex; flex-direction: column; gap: 8px; }
    .moment-card { background: #FAF7F2; border-left: 3px solid #AE421F; border-radius: 10px; padding: 10px 13px; }
    .moment-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12px; }
    .moment-date { font-size: 10.5px; color: #5C544D; }
    .moment-caption { margin: 4px 0 0; font-size: 12px; color: #3D3630; }
    .sedekah-box {
      background: linear-gradient(135deg, #EEF7F2 0%, #FAF7F2 100%);
      border: 1px solid #C6E2D4;
      border-radius: 14px;
      padding: 14px 16px;
    }
    .sedekah-amount {
      font-family: Georgia, serif;
      font-size: 22px;
      font-weight: 700;
      color: #1E6F50;
      font-variant-numeric: tabular-nums;
      margin: 2px 0 8px;
    }
    .sedekah-copy { margin: 0; font-size: 12px; color: #2D4A3E; line-height: 1.55; }
    .muted { font-size: 12px; color: #5C544D; }
    .footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid #E2D9CE;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 10.5px;
      color: #5C544D;
    }
    .print-bar { max-width: 790px; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; }
    .print-hint { font-size: 12px; color: #5C544D; }
    .btn-print { background: #AE421F; color: #FFF; border: none; border-radius: 99px; padding: 10px 22px; font-size: 13px; font-weight: 600; cursor: pointer; }
    @media print {
      body { background: #FFF; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
      .print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <span class="print-hint">Format Majalah A4 (1–2 halaman) · Pilih "Simpan sebagai PDF" pada dialog cetak.</span>
    <button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <article class="sheet">
    <header class="masthead">
      <div>
        <div class="kicker">Majalah Keuangan Keluarga · Sakuruma</div>
        <h1>${escapeHtml(input.familyName)}</h1>
        <p class="sub">Edisi ${escapeHtml(input.monthLabel)} — Ringkasan tenang arus kas, impian, momen, dan jejak berbagi.</p>
      </div>
      <div class="meta">
        <div class="issue-pill">${escapeHtml(input.monthLabel)}</div>
        <div>${escapeHtml(input.lifePhaseLabel)}</div>
        <div>${escapeHtml(input.levelLabel)} · Dicetak ${escapeHtml(printedDate)}</div>
      </div>
    </header>

    <section class="section">
      <div class="sec-head">
        <span class="sec-num">01</span>
        <h2>Arus Kas &amp; Dompet</h2>
      </div>
      <div class="kpis">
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
      </div>

      <div class="two-col">
        <div>
          <table><tbody>${catRows}</tbody></table>
        </div>
        <div>
          <div class="wallet-grid">${walletRows}</div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="sec-head">
        <span class="sec-num">02</span>
        <h2>Impian &amp; Target Keluarga</h2>
      </div>
      ${goalRows}
    </section>

    <div class="editorial-grid">
      <section class="section" style="margin-top:0">
        <div class="sec-head">
          <span class="sec-num">03</span>
          <h2>Momen &amp; Syukur</h2>
        </div>
        <div class="moment-stack">${momentsBlock}</div>
      </section>

      <section class="section" style="margin-top:0">
        <div class="sec-head">
          <span class="sec-num">04</span>
          <h2>Jejak Sedekah &amp; Berbagi</h2>
        </div>
        <div class="sedekah-box">
          <div class="kpi-label" style="color:#1E6F50">Total Berbagi Bulan Ini</div>
          <div class="sedekah-amount">${escapeHtml(formatIdr(sedekahTotal))}</div>
          <p class="sedekah-copy">${sedekahNarrative}</p>
        </div>
      </section>
    </div>

    <footer class="footer">
      <span>Sakuruma — Pelan-pelan, pasti sampai.</span>
      <span>Data transaksi di Google Drive sendiri · Dicetak langsung dari perangkat Anda</span>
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

