import { formatIdr } from './format.ts';
import type { ObligationRecord, WalletRecord } from '../types/contract';
import type { MaintenanceAsset } from './maintenanceStore';

/**
 * Membangun tautan langsung ke file Google Spreadsheet keluarga di Google Drive (TAHAP 12.1).
 */
export function buildGoogleSpreadsheetUrl(spreadsheetId?: string | null): string | null {
  const clean = String(spreadsheetId || '').trim();
  if (!clean || !/^[a-zA-Z0-9_-]{10,120}$/.test(clean)) return null;
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(clean)}/edit`;
}

export interface KotakAmanahDebtItem {
  id: string;
  direction: 'UTANG' | 'PIUTANG';
  counterparty: string;
  amount: number;
  dueDate?: string;
  note?: string;
}

export interface KotakAmanahEmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  note?: string;
}

export interface KotakAmanahExtraData {
  debts: KotakAmanahDebtItem[];
  emergencyContacts: KotakAmanahEmergencyContact[];
  familyMessage: string;
  updatedAt: string;
}

export interface KotakAmanahBundle {
  familyName: string;
  generatedAtIso: string;
  wallets: WalletRecord[];
  assets: MaintenanceAsset[];
  obligations: ObligationRecord[];
  debts: KotakAmanahDebtItem[];
  emergencyContacts: KotakAmanahEmergencyContact[];
  familyMessage: string;
}

const KOTAK_STORAGE_PREFIX = 'sakuruma_kotak_amanah_v1:';

export const EMPTY_KOTAK_AMANAH_EXTRA: KotakAmanahExtraData = {
  debts: [],
  emergencyContacts: [],
  familyMessage: '',
  updatedAt: '',
};

export function loadLocalKotakAmanahExtra(familyId?: string | null): KotakAmanahExtraData {
  const key = KOTAK_STORAGE_PREFIX + (familyId || 'local');
  try {
    if (typeof localStorage === 'undefined') return { ...EMPTY_KOTAK_AMANAH_EXTRA };
    const raw = localStorage.getItem(key);
    if (!raw) return { ...EMPTY_KOTAK_AMANAH_EXTRA };
    const parsed = JSON.parse(raw) as Partial<KotakAmanahExtraData>;
    return {
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
      emergencyContacts: Array.isArray(parsed.emergencyContacts) ? parsed.emergencyContacts : [],
      familyMessage: typeof parsed.familyMessage === 'string' ? parsed.familyMessage : '',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { ...EMPTY_KOTAK_AMANAH_EXTRA };
  }
}

export function saveLocalKotakAmanahExtra(
  familyId: string | null | undefined,
  data: KotakAmanahExtraData
): KotakAmanahExtraData {
  const payload: KotakAmanahExtraData = {
    ...data,
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  const key = KOTAK_STORAGE_PREFIX + (familyId || 'local');
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(payload));
    }
  } catch {
    // Abaikan jika localStorage terbatas
  }
  return payload;
}

function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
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
 * Menghasilkan ekspor JSON terstruktur Kotak Amanah (TAHAP 12.3).
 */
export function buildKotakAmanahJson(bundle: KotakAmanahBundle): string {
  return JSON.stringify(
    {
      schema: 'sakuruma.kotak_amanah.v1',
      family_name: bundle.familyName,
      generated_at: bundle.generatedAtIso,
      rekening_dan_dompet: bundle.wallets.map((w) => ({
        nama: w.name,
        jenis: w.ownership_type,
        status: w.status,
        saldo_idr: w.current_balance,
      })),
      aset_keluarga: bundle.assets.map((a) => ({
        nama: a.name,
        kategori: a.category,
        detail: a.subtitle || '',
        lokasi_atau_catatan: a.taxOrWarrantyLabel
          ? `${a.taxOrWarrantyLabel}: ${a.taxOrWarrantyDate || '-'}`
          : '',
      })),
      tagihan_dan_kewajiban: bundle.obligations.map((o) => ({
        judul: o.title,
        jenis: o.kind,
        nominal_idr: o.amount,
        jatuh_tempo_tgl: o.due_day ?? null,
        lunas: Boolean(o.is_paid),
      })),
      utang_dan_piutang: bundle.debts,
      kontak_darurat: bundle.emergencyContacts,
      pesan_amanah: bundle.familyMessage,
    },
    null,
    2
  );
}

/**
 * Menghasilkan ekspor CSV UTF-8 BOM Kotak Amanah untuk Excel / Google Sheets (TAHAP 12.3).
 */
export function buildKotakAmanahCsv(bundle: KotakAmanahBundle): string {
  const rows: string[][] = [
    ['Bagian', 'Nama / Judul', 'Detail / Hubungan', 'Nominal (Rp)', 'Keterangan / Jatuh Tempo'],
  ];

  for (const w of bundle.wallets) {
    rows.push([
      'REKENING & DOMPET',
      w.name,
      w.ownership_type,
      String(w.current_balance),
      w.status,
    ]);
  }
  for (const a of bundle.assets) {
    rows.push([
      'ASET & PERAWATAN',
      a.name,
      `${a.category}${a.subtitle ? ` · ${a.subtitle}` : ''}`,
      '0',
      a.taxOrWarrantyLabel ? `${a.taxOrWarrantyLabel} (${a.taxOrWarrantyDate || '-'})` : '-',
    ]);
  }
  for (const o of bundle.obligations) {
    rows.push([
      'TAGIHAN & KEWAJIBAN',
      o.title,
      o.kind,
      String(o.amount),
      `${o.is_paid ? 'Lunas' : 'Belum lunas'}${o.due_day ? ` · Tgl ${o.due_day}` : ''}`,
    ]);
  }
  for (const d of bundle.debts) {
    rows.push([
      d.direction === 'PIUTANG' ? 'PIUTANG' : 'UTANG',
      d.counterparty,
      d.direction,
      String(d.amount),
      [d.dueDate ? `Jatuh tempo ${d.dueDate}` : '', d.note || ''].filter(Boolean).join(' · ') || '-',
    ]);
  }
  for (const c of bundle.emergencyContacts) {
    rows.push([
      'KONTAK DARURAT',
      c.name,
      c.relation,
      '-',
      [c.phone, c.note || ''].filter(Boolean).join(' · '),
    ]);
  }
  if (bundle.familyMessage.trim()) {
    rows.push(['PESAN AMANAH', 'Catatan Keluarga', '-', '-', bundle.familyMessage.trim()]);
  }

  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

/**
 * Menghasilkan dokumen PDF / A4 siap cetak untuk Kotak Amanah Keluarga (TAHAP 12.3).
 */
export function buildKotakAmanahPdfHtml(bundle: KotakAmanahBundle): string {
  const generatedLabel = new Date(bundle.generatedAtIso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const walletRows =
    bundle.wallets.length > 0
      ? bundle.wallets
          .map(
            (w) => `<tr>
              <td><strong>${escapeHtml(w.name)}</strong></td>
              <td>${escapeHtml(w.ownership_type)}</td>
              <td class="num">${escapeHtml(formatIdr(w.current_balance))}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="3" class="muted">Belum ada rekening/dompet tercatat.</td></tr>`;

  const assetRows =
    bundle.assets.length > 0
      ? bundle.assets
          .map(
            (a) => `<tr>
              <td><strong>${escapeHtml(a.name)}</strong></td>
              <td>${escapeHtml(a.category)}</td>
              <td>${escapeHtml(a.subtitle || (a.taxOrWarrantyLabel ? `${a.taxOrWarrantyLabel}: ${a.taxOrWarrantyDate || '-'}` : '-'))}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="3" class="muted">Belum ada aset rumah tangga tercatat.</td></tr>`;

  const billRows =
    bundle.obligations.length > 0
      ? bundle.obligations
          .map(
            (o) => `<tr>
              <td><strong>${escapeHtml(o.title)}</strong></td>
              <td>${escapeHtml(o.kind)}</td>
              <td class="num">${escapeHtml(formatIdr(o.amount))}</td>
              <td>${o.due_day ? `Tgl ${o.due_day}` : '-'} · ${o.is_paid ? 'Lunas' : 'Belum'}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="muted">Belum ada tagihan atau kewajiban rutin tercatat.</td></tr>`;

  const debtRows =
    bundle.debts.length > 0
      ? bundle.debts
          .map(
            (d) => `<tr>
              <td><span class="tag ${d.direction === 'PIUTANG' ? 'sage' : 'warn'}">${escapeHtml(d.direction)}</span></td>
              <td><strong>${escapeHtml(d.counterparty)}</strong></td>
              <td class="num">${escapeHtml(formatIdr(d.amount))}</td>
              <td>${escapeHtml([d.dueDate, d.note].filter(Boolean).join(' · ') || '-')}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="muted">Tidak ada catatan utang atau piutang.</td></tr>`;

  const contactRows =
    bundle.emergencyContacts.length > 0
      ? bundle.emergencyContacts
          .map(
            (c) => `<tr>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td>${escapeHtml(c.relation)}</td>
              <td class="num">${escapeHtml(c.phone)}</td>
              <td>${escapeHtml(c.note || '-')}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="muted">Belum ada kontak darurat ditambahkan.</td></tr>`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Kotak Amanah — ${escapeHtml(bundle.familyName)}</title>
  <style>
    @page { size: A4; margin: 15mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; font-family: "Plus Jakarta Sans", -apple-system, sans-serif; background: #FAF7F2; color: #231F1C; line-height: 1.5; }
    .sheet { max-width: 790px; margin: 0 auto; background: #FFF; border: 1px solid #E2D9CE; border-radius: 18px; padding: 30px 36px; }
    header { border-bottom: 2px solid #231F1C; padding-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .kicker { font-size: 11px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #AE421F; }
    h1 { margin: 4px 0 2px; font-family: Georgia, serif; font-size: 26px; }
    .sub { margin: 0; font-size: 12px; color: #5C544D; }
    section { margin-top: 20px; break-inside: avoid; }
    h2 { font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #AE421F; border-bottom: 1px solid #EFE7DC; padding-bottom: 4px; margin: 0 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 6px 6px; border-bottom: 1px solid #F0EAE1; text-align: left; }
    th { font-size: 10.5px; text-transform: uppercase; color: #5C544D; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .muted { color: #5C544D; font-style: italic; }
    .tag { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 10px; font-weight: 700; }
    .tag.sage { background: #E9F5EE; color: #1E6F50; }
    .tag.warn { background: #FDF0E6; color: #AE421F; }
    .note-box { background: #FAF7F2; border-left: 3px solid #AE421F; padding: 12px 14px; border-radius: 10px; font-size: 12.5px; }
    .print-bar { max-width: 790px; margin: 0 auto 12px; display: flex; justify-content: flex-end; }
    .btn { background: #AE421F; color: #FFF; border: none; border-radius: 99px; padding: 9px 20px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #E2D9CE; font-size: 10.5px; color: #5C544D; display: flex; justify-content: space-between; }
    @media print { body { background: #FFF; padding: 0; } .sheet { border: none; padding: 0; } .print-bar { display: none; } }
  </style>
</head>
<body>
  <div class="print-bar"><button class="btn" onclick="window.print()">Cetak / Simpan PDF</button></div>
  <article class="sheet">
    <header>
      <div>
        <div class="kicker">Dokumen Keluarga Rahasia · Kotak Amanah</div>
        <h1>${escapeHtml(bundle.familyName)}</h1>
        <p class="sub">Ringkasan rekening, aset, tagihan, utang-piutang, dan kontak darurat.</p>
      </div>
      <div class="sub" style="text-align:right">Dibuat ${escapeHtml(generatedLabel)}</div>
    </header>

    <section>
      <h2>1. Rekening &amp; Dompet Aktif</h2>
      <table><thead><tr><th>Nama Dompet</th><th>Kepemilikan</th><th class="num">Saldo Terakhir</th></tr></thead><tbody>${walletRows}</tbody></table>
    </section>

    <section>
      <h2>2. Aset &amp; Inventaris Perawatan</h2>
      <table><thead><tr><th>Nama Aset</th><th>Kategori</th><th>Detail / Catatan</th></tr></thead><tbody>${assetRows}</tbody></table>
    </section>

    <section>
      <h2>3. Tagihan &amp; Kewajiban Bulanan</h2>
      <table><thead><tr><th>Pos Kewajiban</th><th>Jenis</th><th class="num">Nominal</th><th>Status</th></tr></thead><tbody>${billRows}</tbody></table>
    </section>

    <section>
      <h2>4. Catatan Utang &amp; Piutang</h2>
      <table><thead><tr><th>Jenis</th><th>Pihak Terkait</th><th class="num">Nominal</th><th>Jatuh Tempo &amp; Catatan</th></tr></thead><tbody>${debtRows}</tbody></table>
    </section>

    <section>
      <h2>5. Kontak Darurat Keluarga</h2>
      <table><thead><tr><th>Nama</th><th>Hubungan</th><th class="num">Telepon</th><th>Catatan</th></tr></thead><tbody>${contactRows}</tbody></table>
    </section>

    ${
      bundle.familyMessage.trim()
        ? `<section><h2>Pesan Amanah Keluarga</h2><div class="note-box">${escapeHtml(bundle.familyMessage.trim())}</div></section>`
        : ''
    }

    <footer>
      <span>Sakuruma Kotak Amanah · Simpan di tempat aman bersama keluarga inti.</span>
      <span>Dibuat lokal di perangkat tanpa mengirim salinan ke pihak ketiga.</span>
    </footer>
  </article>
</body>
</html>`;
}
