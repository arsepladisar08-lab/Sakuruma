// Generator Google Apps Script bebas-CASA untuk auto-scan transaksi Gmail
// Script ini dipasang langsung di Google Spreadsheet milik user sendiri sehingga:
// 1. Data email 100% tetap di akun Google user (tidak pernah lewat server Sakuruma)
// 2. Tidak membutuhkan Restricted OAuth Scope / audit keamanan CASA Tier 2 berbayar
// 3. Langsung mengisi tab INBOX_DRAFTS yang otomatis terbaca di halaman "Inbox Draft" Sakuruma

export interface GmailBridgeOptions {
  familyName?: string;
  spreadsheetId?: string | null;
  lookbackDays?: number;
  intervalMinutes?: number;
}

export function generateZeroCasaGmailBridgeScript(opts: GmailBridgeOptions = {}): string {
  const familyLabel = (opts.familyName || 'Keluarga Sakuruma').replace(/[^\w\s-]/g, '').trim() || 'Keluarga Sakuruma';
  const lookbackDays = Math.max(1, Math.min(30, Math.round(opts.lookbackDays ?? 7)));
  const intervalMinutes = [5, 10, 15, 30].includes(opts.intervalMinutes ?? 15) ? (opts.intervalMinutes ?? 15) : 15;
  const sheetHint = opts.spreadsheetId ? `// Spreadsheet ID Sakuruma Anda: ${opts.spreadsheetId}` : '// Pasang script ini lewat menu Ekstensi -> Apps Script dari Spreadsheet Sakuruma Anda';

  return `/**
 * Sakuruma Gmail Auto-Scan Bridge (100% Privat & Bebas Audit CASA)
 * Ruang Keluarga: ${familyLabel}
 * ${sheetHint}
 *
 * CARA PASANG (1x saja, 2 menit):
 * 1. Buka Google Spreadsheet "Sakuruma Database" milik Anda di Google Drive.
 * 2. Klik menu: Ekstensi (Extensions) -> Apps Script.
 * 3. Hapus isi default, tempel seluruh kode ini, lalu klik ikon Simpan (Ctrl+S).
 * 4. Pilih fungsi "setupSakurumaGmailTrigger" di dropdown atas lalu klik "Jalankan" (Run).
 * 5. Setujui izin Google untuk akun Anda sendiri. Selesai!
 *    Setiap ${intervalMinutes} menit, notifikasi bank/e-wallet/QRIS otomatis masuk ke
 *    halaman "Inbox Draft" Sakuruma untuk Anda konfirmasi dengan 1 klik.
 */

const SAKURUMA_GMAIL_CONFIG = {
  SHEET_NAME: 'INBOX_DRAFTS',
  LOOKBACK_DAYS: ${lookbackDays},
  MAX_THREADS_PER_RUN: 25,
  INTERVAL_MINUTES: ${intervalMinutes},
  QUERY:
    '(subject:(transaksi OR transfer OR pembayaran OR struk OR QRIS OR tagihan OR "top up" OR berhasil OR debit OR kredit) ' +
    'OR from:(bca.co.id OR bankmandiri.co.id OR bri.co.id OR bni.co.id OR bankbsi.co.id OR seabank.co.id OR jago.com OR gopay OR ovo.id OR dana.id OR shopeepay OR grab.com OR gojek.com OR tokopedia.com OR shopee.co.id)) ' +
    'newer_than:${lookbackDays}d -category:promotions -category:social',
};

const DRAFT_HEADER = [
  'draft_id',
  'source_type',
  'source_ref',
  'detected_wallet_id',
  'detected_to_wallet_id',
  'tx_type',
  'amount',
  'occurred_at',
  'merchant_or_note',
  'suggested_category_key',
  'raw_snippet',
  'status',
  'created_at',
];

function setupSakurumaGmailTrigger() {
  const existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'syncSakurumaGmailDrafts') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger('syncSakurumaGmailDrafts')
    .timeBased()
    .everyMinutes(SAKURUMA_GMAIL_CONFIG.INTERVAL_MINUTES)
    .create();

  // Jalankan sinkronisasi perdana langsung sekarang
  syncSakurumaGmailDrafts();
}

function stopSakurumaGmailTrigger() {
  const existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'syncSakurumaGmailDrafts') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
}

function syncSakurumaGmailDrafts() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Jalankan script ini dari dalam Google Spreadsheet Sakuruma Anda.');

  var sheet = ss.getSheetByName(SAKURUMA_GMAIL_CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SAKURUMA_GMAIL_CONFIG.SHEET_NAME);
    sheet.getRange(1, 1, 1, DRAFT_HEADER.length).setValues([DRAFT_HEADER]);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, DRAFT_HEADER.length).setValues([DRAFT_HEADER]);
  }

  // Bangun index deduplikasi berdasarkan source_ref (kolom C)
  const existingRefs = {};
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const refVals = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
    for (var r = 0; r < refVals.length; r++) {
      var ref = String(refVals[r][0] || '').trim();
      if (ref) existingRefs[ref] = true;
    }
  }

  // Ambil peta dompet aktif dari tab WALLETS agar pencocokan nama bank/e-wallet akurat
  const walletMap = loadWalletHints_(ss);
  const threads = GmailApp.search(SAKURUMA_GMAIL_CONFIG.QUERY, 0, SAKURUMA_GMAIL_CONFIG.MAX_THREADS_PER_RUN);
  const rowsToAppend = [];

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var sourceRef = 'gmail_' + msg.getId();
      if (existingRefs[sourceRef]) continue;

      var subject = msg.getSubject() || '';
      var sender = msg.getFrom() || '';
      var body = (msg.getPlainBody() || '').slice(0, 3500);
      var combined = subject + '\\n' + sender + '\\n' + body;

      var amount = parseIdrAmount_(combined);
      if (amount <= 0) continue; // Abaikan email tanpa nominal transaksi

      var txType = inferTxType_(combined);
      var merchant = extractMerchant_(subject, body);
      var walletId = matchWalletId_(combined, walletMap);
      var catKey = suggestCategoryKey_(combined, txType);
      var occurredIso = msg.getDate().toISOString();
      var nowIso = new Date().toISOString();
      var draftId = 'drf_' + Utilities.getUuid().slice(0, 12);
      var snippet = (subject + ' — ' + body.replace(/\\s+/g, ' ')).slice(0, 180);

      rowsToAppend.push([
        draftId,
        'GMAIL_BRIDGE',
        sourceRef,
        walletId,
        '',
        txType,
        amount,
        occurredIso,
        merchant,
        catKey,
        snippet,
        'PENDING',
        nowIso,
      ]);
      existingRefs[sourceRef] = true;
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, DRAFT_HEADER.length).setValues(rowsToAppend);
  }
}

function loadWalletHints_(ss) {
  var sheet = ss.getSheetByName('WALLETS');
  var result = [];
  if (!sheet || sheet.getLastRow() < 2) return result;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getValues();
  for (var i = 0; i < rows.length; i++) {
    var id = String(rows[i][0] || '').trim();
    var name = String(rows[i][1] || '').trim();
    var status = String(rows[i][7] || 'ACTIVE').toUpperCase();
    if (id && name && status === 'ACTIVE') {
      result.push({ id: id, nameLower: name.toLowerCase() });
    }
  }
  return result;
}

function matchWalletId_(text, walletMap) {
  var lower = text.toLowerCase();
  for (var i = 0; i < walletMap.length; i++) {
    if (walletMap[i].nameLower.length >= 3 && lower.indexOf(walletMap[i].nameLower) !== -1) {
      return walletMap[i].id;
    }
  }
  return walletMap.length > 0 ? walletMap[0].id : 'w_shared_1';
}

function parseIdrAmount_(text) {
  var cleaned = text.replace(/\\u00a0/g, ' ');
  var m = cleaned.match(/(?:rp\\.?|idr)\\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]{4,}(?:[.,][0-9]{1,2})?)/i);
  if (!m || !m[1]) return 0;
  var raw = m[1].trim();
  if (/^\\d{1,3}(\\.\\d{3})+(,\\d{1,2})?$/.test(raw)) {
    return Math.round(Number(raw.replace(/\\./g, '').replace(',', '.')) || 0);
  }
  if (/^\\d{1,3}(,\\d{3})+(\\.\\d{1,2})?$/.test(raw)) {
    return Math.round(Number(raw.replace(/,/g, '')) || 0);
  }
  return Math.round(Number(raw.replace(/[.,]\\d{2}$/, '').replace(/[^\\d]/g, '')) || 0);
}

function inferTxType_(text) {
  var lower = text.toLowerCase();
  if (/\\b(dana masuk|uang masuk|kredit|credit|diterima dari|menerima transfer|gaji|payroll|refund berhasil)\\b/i.test(lower)) {
    return 'INCOME';
  }
  if (/\\b(pindah buku|top up (gopay|ovo|dana|shopeepay)|isi saldo (gopay|ovo|dana|shopeepay))\\b/i.test(lower)) {
    return 'TRANSFER';
  }
  return 'EXPENSE';
}

function extractMerchant_(subject, body) {
  var lines = body.split(/\\r?\\n/);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    var m = line.match(/^(?:merchant|nama merchant|penerima|tujuan|ke|kepada|berita|keterangan)\\s*[:=-]\\s*(.+)$/i);
    if (m && m[1] && m[1].trim().length >= 2) {
      return m[1].trim().slice(0, 90);
    }
  }
  return (subject || 'Transaksi Gmail').trim().slice(0, 90);
}

function suggestCategoryKey_(text, txType) {
  if (txType === 'INCOME') return 'gaji_bulanan';
  if (/\\b(alfamart|indomaret|superindo|hypermart|sembako|pasar)\\b/i.test(text)) return 'belanja_bulanan';
  if (/\\b(gofood|grabfood|shopeefood|kopi|coffee|resto|makan|cafe|kfc|mcd)\\b/i.test(text)) return 'makan_minum';
  if (/\\b(pln|listrik|pdam|indihome|biznet|telkomsel|pulsa|paket data)\\b/i.test(text)) return 'tagihan_rumah';
  if (/\\b(gojek|grab|pertamina|spbu|bensin|tol|kai|parkir)\\b/i.test(text)) return 'transportasi';
  if (/\\b(apotek|halodoc|klinik|dokter|rumah sakit)\\b/i.test(text)) return 'kesehatan';
  if (/\\b(spp|sekolah|bimbel|kursus|gramedia)\\b/i.test(text)) return 'pendidikan_anak';
  if (/\\b(netflix|spotify|youtube|disney|bioskop|xxi)\\b/i.test(text)) return 'hiburan';
  return 'spending_lainnya';
}
`;
}
