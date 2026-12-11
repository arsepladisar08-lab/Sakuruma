import type { TransactionType, WalletRecord, CategoryConfig } from '../types/contract';

export interface ParsedSheetTable {
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: ParsedSheetTable[];
}

export interface ImportColumnMapping {
  dateCol: number;
  typeCol: number;
  amountCol: number;
  incomeCol: number;
  expenseCol: number;
  categoryCol: number;
  walletCol: number;
  toWalletCol: number;
  noteCol: number;
}

export interface NormalizedImportRow {
  rowNumber: number;
  occurred_at: string;
  month_key: string;
  tx_type: TransactionType;
  amount: number;
  wallet_id: string;
  wallet_name: string;
  to_wallet_id?: string;
  category_key: string;
  category_label: string;
  note: string;
  idempotency_key: string;
}

export interface ImportRowValidation {
  validRows: NormalizedImportRow[];
  skippedRows: Array<{ rowNumber: number; reason: string; rawPreview: string }>;
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
}

const MONTH_ID_MAP: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseSpreadsheetNumber(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return NaN;

  // Detect accounting parentheses e.g. (150.000)
  const isParenNeg = s.startsWith('(') && s.endsWith(')');
  const isMinusNeg = s.includes('-') && !s.endsWith('-');
  const sign = isParenNeg || isMinusNeg ? -1 : 1;

  // Remove currency symbols, spaces, parens, plus/minus
  let cleaned = s.replace(/[RpIDRidr\s()+-]/g, '').replace(/[^0-9.,]/g, '');
  if (!cleaned) return NaN;

  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    // Both present: whichever is last is decimal separator
    if (lastComma > lastDot) {
      // Indonesian format: 1.500.000,50
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,500,000.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const after = cleaned.slice(lastComma + 1);
    // If exactly 3 digits after comma and no multiple decimals -> thousands separator
    if (after.length === 3 && cleaned.indexOf(',') === lastComma && cleaned.slice(0, lastComma).length <= 3) {
      cleaned = cleaned.replace(/,/g, '');
    } else if (after.length <= 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    const after = cleaned.slice(lastDot + 1);
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1 || after.length === 3) {
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * sign) : NaN;
}

export function parseSpreadsheetDate(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  // 1. Excel serial date number (e.g. 45658 -> 2025-01-01)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 25000 && serial < 90000) {
      const baseMs = Date.UTC(1899, 11, 30);
      const d = new Date(baseMs + Math.floor(serial) * 86400000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }
  }

  // 2. ISO YYYY-MM-DD (or YYYY/MM/DD)
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // 3. DD/MM/YYYY or DD-MM-YYYY (Indonesian default)
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    let a = Number(dmyMatch[1]);
    let b = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    // If second part > 12, assume MM/DD/YYYY
    if (b > 12 && a <= 12) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      return `${y}-${pad2(b)}-${pad2(a)}`;
    }
  }

  // 4. Text month e.g. "11 Des 2026" or "11 December 2026"
  const textMatch = s.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\.?\s+(\d{2,4})/);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const m = MONTH_ID_MAP[textMatch[2]];
    let y = Number(textMatch[3]);
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // 5. Fallback Date.parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2000 && parsed.getFullYear() <= 2100) {
    return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
  }

  return null;
}

export function inferTransactionType(rawType: string): TransactionType | null {
  const s = String(rawType || '').trim().toLowerCase();
  if (!s) return null;
  if (
    s.includes('transfer') ||
    s.includes('pindah') ||
    s.includes('mutasi') ||
    s === 'tf'
  ) {
    return 'TRANSFER';
  }
  if (
    s.includes('masuk') ||
    s.includes('income') ||
    s.includes('gaji') ||
    s.includes('terima') ||
    s.includes('kredit') ||
    s.includes('credit') ||
    s === 'in' ||
    s === '+' ||
    s === 'cr'
  ) {
    return 'INCOME';
  }
  if (
    s.includes('keluar') ||
    s.includes('pengeluaran') ||
    s.includes('expense') ||
    s.includes('belanja') ||
    s.includes('bayar') ||
    s.includes('debit') ||
    s.includes('beban') ||
    s === 'out' ||
    s === '-' ||
    s === 'db'
  ) {
    return 'EXPENSE';
  }
  return null;
}

// --- RFC-4180 CSV / TSV Parser (supports comma, semicolon, tab) ---
export function parseDelimitedText(text: string, sheetName = 'Sheet1'): ParsedSheetTable {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = clean.split('\n').find((l) => l.trim().length > 0) || '';

  const counts = {
    ',': (firstLine.match(/,/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
  };
  let delimiter = ',';
  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) delimiter = '\t';
  else if (counts[';'] > counts[',']) delimiter = ';';

  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) matrix.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) matrix.push(row);
  }

  if (matrix.length === 0) {
    return { sheetName, headers: [], rows: [] };
  }
  const headers = matrix[0].map((h, idx) => h || `Kolom ${idx + 1}`);
  const rows = matrix.slice(1).map((r) => {
    const padded = [...r];
    while (padded.length < headers.length) padded.push('');
    return padded;
  });
  return { sheetName, headers, rows };
}

// --- Pure Browser-Native OOXML (.xlsx) ZIP + XML Reader ---
async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(new Uint8Array(compressed));
    await writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }
  throw new Error('Browser Anda tidak mendukung dekompresi file .xlsx. Ekspor file sebagai CSV (.csv).');
}

async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries = new Map<string, Uint8Array>();

  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('File Excel (.xlsx) tidak valid atau rusak.');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < cdEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Only extract XML files we care about
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8) {
      const inflated = await inflateRawBytes(rawSlice);
      entries.set(name, inflated);
    }
  }
  return entries;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRegex.exec(xml)) !== null) {
    const inner = m[1];
    const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let combined = '';
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tm[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseWorksheetXml(xml: string, sharedStrings: string[], sheetName: string): ParsedSheetTable {
  const matrix: string[][] = [];
  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  let maxCols = 0;

  while ((rm = rowRegex.exec(xml)) !== null) {
    const rowBody = rm[1];
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    let fallbackCol = 0;

    while ((cm = cellRegex.exec(rowBody)) !== null) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const rMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const tMatch = attrs.match(/\bt="([^"]+)"/);
      const colIdx = rMatch ? colRefToIndex(rMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;
      const cellType = tMatch ? tMatch[1] : '';

      let val = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRegex.exec(body)) !== null) val += decodeXmlEntities(tm[1]);
      } else {
        const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawV);
          val = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else {
          val = rawV;
        }
      }

      while (rowCells.length <= colIdx) rowCells.push('');
      rowCells[colIdx] = val.trim();
      if (colIdx + 1 > maxCols) maxCols = colIdx + 1;
    }

    if (rowCells.some((c) => c !== '')) {
      matrix.push(rowCells);
    }
  }

  if (matrix.length === 0) return { sheetName, headers: [], rows: [] };
  const headers = Array.from({ length: maxCols }, (_, i) => matrix[0][i] || `Kolom ${i + 1}`);
  const rows = matrix.slice(1).map((r) =>
    Array.from({ length: maxCols }, (_, i) => r[i] || '')
  );
  return { sheetName, headers, rows };
}

export async function parseXlsxBuffer(buffer: ArrayBuffer, fileName: string): Promise<ParsedWorkbook> {
  const entries = await readZipEntries(buffer);
  const decoder = new TextDecoder('utf-8');

  const ssBytes = entries.get('xl/sharedStrings.xml');
  const sharedStrings = ssBytes ? parseSharedStringsXml(decoder.decode(ssBytes)) : [];

  // Read sheet names from workbook.xml
  const wbBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');
  const sheetTargets: Array<{ name: string; path: string }> = [];

  if (wbBytes && relsBytes) {
    const wbXml = decoder.decode(wbBytes);
    const relsXml = decoder.decode(relsBytes);
    const relMap = new Map<string, string>();
    const relRegex = /<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
    let relM: RegExpExecArray | null;
    while ((relM = relRegex.exec(relsXml)) !== null) {
      relMap.set(relM[1], relM[2]);
    }
    const sheetRegex = /<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
    let shM: RegExpExecArray | null;
    while ((shM = sheetRegex.exec(wbXml)) !== null) {
      const target = relMap.get(shM[2]);
      if (target) {
        const cleanPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^xl\//, '')}`;
        sheetTargets.push({ name: decodeXmlEntities(shM[1]), path: cleanPath });
      }
    }
  }

  if (sheetTargets.length === 0) {
    for (const key of entries.keys()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) {
        sheetTargets.push({ name: key.split('/').pop()!.replace('.xml', ''), path: key });
      }
    }
  }

  const sheets: ParsedSheetTable[] = [];
  for (const st of sheetTargets) {
    const xmlBytes = entries.get(st.path);
    if (!xmlBytes) continue;
    const parsed = parseWorksheetXml(decoder.decode(xmlBytes), sharedStrings, st.name);
    if (parsed.headers.length > 0 && parsed.rows.length > 0) {
      sheets.push(parsed);
    }
  }

  if (sheets.length === 0) {
    throw new Error('Tidak ditemukan tabel data transaksi di file Excel ini.');
  }
  return { fileName, sheets };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbook> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    return parseXlsxBuffer(buf, file.name);
  }
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const table = parseDelimitedText(text, file.name.replace(/\.[^.]+$/, ''));
    if (table.headers.length === 0 || table.rows.length === 0) {
      throw new Error('File CSV/TSV kosong atau tidak memiliki baris data.');
    }
    return { fileName: file.name, sheets: [table] };
  }
  throw new Error('Format file belum didukung. Gunakan file Excel (.xlsx) atau CSV (.csv) dari Google Sheets.');
}

export function autoDetectColumnMapping(headers: string[]): ImportColumnMapping {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const findIdx = (patterns: RegExp[]): number => {
    for (const p of patterns) {
      const idx = norm.findIndex((h) => p.test(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  return {
    dateCol: findIdx([/^(tanggal|tgl|date|occurred_at|waktu|tgl\b)/, /(tanggal|date|waktu)/]),
    typeCol: findIdx([/^(jenis|tipe|type|tx_type|arus|mutasi)/, /(jenis|tipe|type)/]),
    amountCol: findIdx([/^(nominal|jumlah|amount|nilai|total|rp|harga)/, /(nominal|amount|jumlah|total)/]),
    incomeCol: findIdx([/^(pemasukan|masuk|income|kredit|credit)/]),
    expenseCol: findIdx([/^(pengeluaran|keluar|expense|debit)/]),
    categoryCol: findIdx([/^(kategori|pos|category|category_key)/, /(kategori|category)/]),
    walletCol: findIdx([/^(dompet|rekening|akun|wallet|wallet_name|sumber|bank)/, /(dompet|wallet|rekening)/]),
    toWalletCol: findIdx([/(tujuan|to_wallet|ke_dompet|dompet_tujuan)/]),
    noteCol: findIdx([/^(catatan|keterangan|deskripsi|note|uraian|memo|merchant)/, /(catatan|keterangan|note|deskripsi)/]),
  };
}

function stableHash32(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function normalizeImportRows(params: {
  table: ParsedSheetTable;
  mapping: ImportColumnMapping;
  wallets: WalletRecord[];
  categories: CategoryConfig[];
  defaultWalletId: string;
  defaultType: TransactionType;
}): ImportRowValidation {
  const { table, mapping, wallets, categories, defaultWalletId, defaultType } = params;
  const activeWallets = wallets.filter((w) => w.status === 'ACTIVE');
  const fallbackWallet =
    activeWallets.find((w) => w.wallet_id === defaultWalletId) || activeWallets[0];

  const validRows: NormalizedImportRow[] = [];
  const skippedRows: Array<{ rowNumber: number; reason: string; rawPreview: string }> = [];
  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;

  const todayIso = new Date().toISOString().slice(0, 10);

  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const rowNumber = i + 2; // 1-indexed + header
    const rawPreview = row.filter(Boolean).slice(0, 3).join(' · ').slice(0, 60);

    // Date
    const rawDate = mapping.dateCol >= 0 ? row[mapping.dateCol] || '' : '';
    const parsedDate = rawDate ? parseSpreadsheetDate(rawDate) : todayIso;
    if (mapping.dateCol >= 0 && rawDate && !parsedDate) {
      skippedRows.push({ rowNumber, reason: `Tanggal tidak dikenali ("${rawDate}")`, rawPreview });
      continue;
    }
    const finalDate = parsedDate || todayIso;

    // Amount & Type
    let txType: TransactionType | null =
      mapping.typeCol >= 0 ? inferTransactionType(row[mapping.typeCol] || '') : null;
    let amount = NaN;

    if (mapping.amountCol >= 0) {
      amount = parseSpreadsheetNumber(row[mapping.amountCol] || '');
      if (Number.isFinite(amount) && amount < 0) {
        if (!txType) txType = 'EXPENSE';
        amount = Math.abs(amount);
      }
    } else if (mapping.incomeCol >= 0 || mapping.expenseCol >= 0) {
      const inc = mapping.incomeCol >= 0 ? parseSpreadsheetNumber(row[mapping.incomeCol] || '') : NaN;
      const exp = mapping.expenseCol >= 0 ? parseSpreadsheetNumber(row[mapping.expenseCol] || '') : NaN;
      if (Number.isFinite(inc) && Math.abs(inc) > 0) {
        amount = Math.abs(inc);
        txType = 'INCOME';
      } else if (Number.isFinite(exp) && Math.abs(exp) > 0) {
        amount = Math.abs(exp);
        txType = 'EXPENSE';
      }
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      skippedRows.push({ rowNumber, reason: 'Nominal kosong atau <= 0', rawPreview });
      continue;
    }
    const finalType: TransactionType = txType || defaultType;

    // Wallet matching
    const rawWallet = mapping.walletCol >= 0 ? (row[mapping.walletCol] || '').trim() : '';
    const matchedWallet =
      (rawWallet &&
        activeWallets.find(
          (w) =>
            w.name.toLowerCase() === rawWallet.toLowerCase() ||
            w.wallet_id.toLowerCase() === rawWallet.toLowerCase() ||
            w.name.toLowerCase().includes(rawWallet.toLowerCase())
        )) ||
      fallbackWallet;

    if (!matchedWallet) {
      skippedRows.push({ rowNumber, reason: 'Belum ada dompet aktif di akun', rawPreview });
      continue;
    }

    // Destination wallet for TRANSFER
    let toWalletId: string | undefined;
    if (finalType === 'TRANSFER') {
      const rawTo = mapping.toWalletCol >= 0 ? (row[mapping.toWalletCol] || '').trim() : '';
      const matchedTo =
        (rawTo &&
          activeWallets.find(
            (w) =>
              w.wallet_id !== matchedWallet.wallet_id &&
              (w.name.toLowerCase() === rawTo.toLowerCase() ||
                w.name.toLowerCase().includes(rawTo.toLowerCase()))
          )) ||
        activeWallets.find((w) => w.wallet_id !== matchedWallet.wallet_id);

      if (!matchedTo) {
        skippedRows.push({ rowNumber, reason: 'Transfer butuh minimal 2 dompet berbeda', rawPreview });
        continue;
      }
      toWalletId = matchedTo.wallet_id;
    }

    // Category matching
    const rawCat = mapping.categoryCol >= 0 ? (row[mapping.categoryCol] || '').trim() : '';
    let categoryKey = finalType === 'TRANSFER' ? 'transfer' : 'lainnya';
    let categoryLabel = finalType === 'TRANSFER' ? 'Transfer' : 'Lainnya';

    if (finalType !== 'TRANSFER') {
      const matchedCat = rawCat
        ? categories.find(
            (c) =>
              c.label.toLowerCase() === rawCat.toLowerCase() ||
              c.category_key.toLowerCase() === rawCat.toLowerCase() ||
              c.label.toLowerCase().includes(rawCat.toLowerCase())
          )
        : undefined;
      if (matchedCat) {
        categoryKey = matchedCat.category_key;
        categoryLabel = matchedCat.label;
      } else if (rawCat) {
        categoryKey =
          rawCat
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '') || 'lainnya';
        categoryLabel = rawCat;
      } else {
        const defaultCat = categories.find((c) => c.kind === (finalType === 'INCOME' ? 'INCOME' : 'EXPENSE'));
        if (defaultCat) {
          categoryKey = defaultCat.category_key;
          categoryLabel = defaultCat.label;
        }
      }
    }

    const note = mapping.noteCol >= 0 ? (row[mapping.noteCol] || '').trim() : '';
    const sig = `${finalDate}|${finalType}|${amount}|${matchedWallet.wallet_id}|${categoryKey}|${note}|${rowNumber}`;
    const idempotencyKey = `imp_${stableHash32(sig)}_${rowNumber}`;

    if (finalType === 'INCOME') totalIncome += amount;
    else if (finalType === 'EXPENSE') totalExpense += amount;
    else totalTransfer += amount;

    validRows.push({
      rowNumber,
      occurred_at: `${finalDate}T12:00:00+07:00`,
      month_key: finalDate.slice(0, 7),
      tx_type: finalType,
      amount,
      wallet_id: matchedWallet.wallet_id,
      wallet_name: matchedWallet.name,
      to_wallet_id: toWalletId,
      category_key: categoryKey,
      category_label: categoryLabel,
      note: note || `Impor ${categoryLabel}`,
      idempotency_key: idempotencyKey,
    });
  }

  return { validRows, skippedRows, totalIncome, totalExpense, totalTransfer };
}

export function buildSampleImportCsv(): string {
  const lines = [
    'Tanggal,Jenis,Nominal,Kategori,Dompet,Catatan',
    '2026-12-01,Pemasukan,8500000,Gaji & Tunjangan,Kas Bersama,Gaji bulanan Desember',
    '2026-12-03,Pengeluaran,245000,Makan & Minum,Kas Bersama,Belanja bahan dapur mingguan',
    '2026-12-05,Pengeluaran,180000,Tagihan & Listrik,Kas Bersama,Token listrik rumah',
    '2026-12-07,Pengeluaran,65000,Transportasi,Dompet Pribadi,Isi bensin motor',
  ];
  return lines.join('\n');
}
