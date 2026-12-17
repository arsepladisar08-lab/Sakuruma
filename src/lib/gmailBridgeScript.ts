// Generator Google Apps Script bebas-CASA untuk auto-scan transaksi Gmail
// Mendukung akun utama (pemilik Spreadsheet) maupun akun pasangan/anggota keluarga (standalone script.new)
// 1. Data email 100% tetap di akun Google masing-masing (tidak pernah lewat server Sakuruma)
// 2. Tidak membutuhkan Restricted OAuth Scope / audit keamanan CASA Tier 2 berbayar
// 3. Langsung mengisi tab INBOX_DRAFTS yang otomatis terbaca di halaman "Inbox Draft" Sakuruma

export type GmailBridgeAccountMode = 'owner' | 'partner';

export interface GmailBridgeOptions {
  familyName?: string;
  spreadsheetId?: string | null;
  lookbackDays?: number;
  intervalMinutes?: number;
  accountMode?: GmailBridgeAccountMode;
  memberLabel?: string;
}

export function extractSpreadsheetIdFromInput(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeMemberLabel(raw?: string): string {
  return (raw || '')
    .replace(/[^a-zA-Z0-9\s._-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function toMemberSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
}

export function generateZeroCasaGmailBridgeScript(opts: GmailBridgeOptions = {}): string {
  const familyLabel = (opts.familyName || 'Keluarga Sakuruma').replace(/[^\w\s-]/g, '').trim() || 'Keluarga Sakuruma';
  const lookbackDays = Math.max(1, Math.min(30, Math.round(opts.lookbackDays ?? 7)));
  const intervalMinutes = [5, 10, 15, 30].includes(opts.intervalMinutes ?? 15) ? (opts.intervalMinutes ?? 15) : 15;
  const accountMode: GmailBridgeAccountMode = opts.accountMode === 'partner' ? 'partner' : 'owner';
  const safeSheetId = extractSpreadsheetIdFromInput(opts.spreadsheetId || '');
  const cleanMemberLabel = sanitizeMemberLabel(
    opts.memberLabel !== undefined ? opts.memberLabel : accountMode === 'partner' ? 'Pasangan' : ''
  );
  const memberSlug = toMemberSlug(cleanMemberLabel);

  const sheetHint = safeSheetId
    ? `// Spreadsheet ID Sakuruma Anda: ${safeSheetId}`
    : accountMode === 'partner'
      ? '// WAJIB ISI SPREADSHEET_ID di SAKURUMA_GMAIL_CONFIG dengan ID Spreadsheet "Sakuruma Database" milik keluarga'
      : '// Pasang script ini lewat menu Ekstensi -> Apps Script dari Spreadsheet Sakuruma Anda';

  const setupInstructions =
    accountMode === 'partner'
      ? ` * MODE: AKUN PASANGAN / ANGGOTA KELUARGA (${cleanMemberLabel || 'Pasangan'})
 * CARA PASANG UNTUK PASANGAN (1x saja, 2 menit):
 * 1. Pastikan pemilik Spreadsheet "Sakuruma Database" sudah membagikan (Share) file
 *    Spreadsheet tersebut ke akun Google pasangan ini dengan izin "Editor".
 * 2. Buka jendela Samaran/Incognito, login HANYA dengan akun Google pasangan ini
 *    (agar tidak memicu "Terjadi error tak dikenal, coba lagi nanti").
 * 3. Buka https://script.new untuk membuat proyek Apps Script mandiri.
 * 4. Hapus seluruh isi default, tempel kode ini, lalu klik ikon Simpan (Ctrl+S).
 *    (SPREADSHEET_ID${safeSheetId ? ' sudah otomatis terisi' : ' silakan diisi dari URL Spreadsheet keluarga'}.)
 * 5. Pilih fungsi "testSakurumaGmailScan" -> klik "Jalankan" (Run) dan setujui izin Google.
 * 6. Setelah log menampilkan "SELESAI", pilih "setupSakurumaGmailTrigger" -> klik "Jalankan".
 *    Setiap ${intervalMinutes} menit, notifikasi bank pasangan otomatis masuk ke Inbox Draft
 *    dengan label [${cleanMemberLabel || 'Pasangan'}].`
      : ` * MODE: AKUN UTAMA (PEMILIK SPREADSHEET${cleanMemberLabel ? ` • Label: ${cleanMemberLabel}` : ''})
 * CARA PASANG (1x saja, 2 menit):
 * 1. Buka Google Spreadsheet "Sakuruma Database" milik Anda di Google Drive.
 *    (TIPS PENTING: Jika login lebih dari 1 akun Google di browser, buka lewat mode
 *    Samaran/Incognito dan login HANYA dengan 1 akun Google pemilik Spreadsheet agar
 *    Apps Script tidak memunculkan "Terjadi error tak dikenal, coba lagi nanti".)
 * 2. Klik menu: Ekstensi (Extensions) -> Apps Script.
 * 3. Hapus seluruh isi default, tempel kode ini, lalu klik ikon Simpan (Ctrl+S).
 * 4. Uji dulu: pilih fungsi "testSakurumaGmailScan" di dropdown atas -> klik "Jalankan" (Run)
 *    dan setujui izin Google (Lanjutan -> Buka proyek tidak aman -> Izinkan).
 * 5. Setelah log menampilkan "SELESAI", pilih fungsi "setupSakurumaGmailTrigger" -> klik "Jalankan".
 *    Setiap ${intervalMinutes} menit, notifikasi bank/e-wallet/QRIS otomatis masuk ke
 *    halaman "Inbox Draft" Sakuruma untuk Anda konfirmasi dengan 1 klik.`;

  return `/**
 * Sakuruma Gmail Auto-Scan Bridge v2.8.1 (100% Privat, Bebas CASA & Multi-Anggota)
 * Ruang Keluarga: ${familyLabel}
 * ${sheetHint}
 *
${setupInstructions}
 */

const SAKURUMA_GMAIL_CONFIG = {
  ACCOUNT_MODE: '${accountMode}',
  MEMBER_LABEL: '${cleanMemberLabel}',
  MEMBER_SLUG: '${memberSlug}',
  SPREADSHEET_ID: '${safeSheetId}',
  SHEET_NAME: 'INBOX_DRAFTS',
  LOOKBACK_DAYS: ${lookbackDays},
  MAX_THREADS_PER_QUERY: 15,
  INTERVAL_MINUTES: ${intervalMinutes},
  // Query dipecah menjadi 2 query ringkas & datar agar tidak memicu internal server error GmailApp
  QUERIES: [
    'newer_than:${lookbackDays}d -category:promotions -category:social {from:bca.co.id from:bankmandiri.co.id from:bri.co.id from:bni.co.id from:bankbsi.co.id from:seabank.co.id from:jago.com from:livin from:gopay from:ovo.id from:dana.id from:shopeepay}',
    'newer_than:${lookbackDays}d -category:promotions -category:social {subject:transaksi subject:transfer subject:pembayaran subject:QRIS subject:struk subject:tagihan subject:"top up" subject:debit subject:kredit}',
  ],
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

/**
 * Langkah 1 (Uji Coba Aman): Jalankan fungsi ini terlebih dahulu untuk menguji
 * koneksi Spreadsheet + Gmail tanpa membuat trigger. Lihat hasilnya di Execution Log.
 */
function testSakurumaGmailScan() {
  Logger.log('=== SAKURUMA GMAIL AUTO-SCAN: MULAI UJI COBA ===');
  var summary = syncSakurumaGmailDrafts();
  Logger.log('=== SELESAI === ' + JSON.stringify(summary));
}

/**
 * Langkah 2 (Aktifkan Jadwal Otomatis): Memasang trigger otomatis setiap ${intervalMinutes} menit.
 */
function setupSakurumaGmailTrigger() {
  // Pastikan Spreadsheet & izin Gmail valid terlebih dahulu
  getTargetSpreadsheet_();

  try {
    var existing = ScriptApp.getProjectTriggers();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].getHandlerFunction() === 'syncSakurumaGmailDrafts') {
        ScriptApp.deleteTrigger(existing[i]);
      }
    }
    ScriptApp.newTrigger('syncSakurumaGmailDrafts')
      .timeBased()
      .everyMinutes(SAKURUMA_GMAIL_CONFIG.INTERVAL_MINUTES)
      .create();
    Logger.log('Trigger aktif: syncSakurumaGmailDrafts setiap ' + SAKURUMA_GMAIL_CONFIG.INTERVAL_MINUTES + ' menit.');
  } catch (triggerErr) {
    Logger.log(
      'Gagal membuat trigger otomatis (' +
        String(triggerErr) +
        '). Solusi: buka Apps Script di jendela Incognito dengan 1 akun Google saja, atau buat trigger manual lewat ikon Jam (Triggers) di panel kiri.'
    );
    throw triggerErr;
  }

  // Jalankan sinkronisasi perdana langsung sekarang
  var summary = syncSakurumaGmailDrafts();
  Logger.log('Sinkronisasi perdana selesai: ' + JSON.stringify(summary));
}

function stopSakurumaGmailTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'syncSakurumaGmailDrafts') {
      ScriptApp.deleteTrigger(existing[i]);
      removed++;
    }
  }
  Logger.log('Trigger Sakuruma dihentikan (' + removed + ' dihapus).');
}

function getTargetSpreadsheet_() {
  if (SAKURUMA_GMAIL_CONFIG.ACCOUNT_MODE === 'partner') {
    if (SAKURUMA_GMAIL_CONFIG.SPREADSHEET_ID) {
      try {
        return SpreadsheetApp.openById(SAKURUMA_GMAIL_CONFIG.SPREADSHEET_ID);
      } catch (openErr) {
        throw new Error(
          'Tidak bisa membuka Spreadsheet keluarga (' +
            String(openErr) +
            '). Pastikan pemilik Spreadsheet sudah membagikan (Share) file "Sakuruma Database" ke akun Google ini sebagai Editor.'
        );
      }
    }
  }

  var ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (e) {
    Logger.log('Info getActiveSpreadsheet: ' + String(e));
  }
  if (ss) return ss;
  if (SAKURUMA_GMAIL_CONFIG.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(SAKURUMA_GMAIL_CONFIG.SPREADSHEET_ID);
  }
  throw new Error(
    'Spreadsheet Sakuruma tidak ditemukan. Buka script lewat Ekstensi -> Apps Script dari Spreadsheet Sakuruma, atau isi SPREADSHEET_ID di SAKURUMA_GMAIL_CONFIG.'
  );
}

function syncSakurumaGmailDrafts() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    Logger.log('Sinkronisasi lain sedang berjalan, melewati siklus ini.');
    return { skipped: true, added: 0 };
  }

  try {
    Logger.log(
      '[1/4] Membuka Spreadsheet Sakuruma' +
        (SAKURUMA_GMAIL_CONFIG.MEMBER_LABEL ? ' (' + SAKURUMA_GMAIL_CONFIG.MEMBER_LABEL + ')' : '') +
        '...'
    );
    var ss = getTargetSpreadsheet_();

    var sheet = ss.getSheetByName(SAKURUMA_GMAIL_CONFIG.SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(SAKURUMA_GMAIL_CONFIG.SHEET_NAME);
      sheet.getRange(1, 1, 1, DRAFT_HEADER.length).setValues([DRAFT_HEADER]);
      SpreadsheetApp.flush();
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, DRAFT_HEADER.length).setValues([DRAFT_HEADER]);
      SpreadsheetApp.flush();
    }

    // Bangun index deduplikasi berdasarkan source_ref (kolom C)
    var existingRefs = {};
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      var refVals = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
      for (var r = 0; r < refVals.length; r++) {
        var ref = String(refVals[r][0] || '').trim();
        if (ref) existingRefs[ref] = true;
      }
    }

    Logger.log('[2/4] Membaca daftar dompet aktif dari tab WALLETS...');
    var walletMap = loadWalletHints_(ss);

    Logger.log('[3/4] Memindai email transaksi Gmail (' + SAKURUMA_GMAIL_CONFIG.LOOKBACK_DAYS + ' hari terakhir)...');
    var seenThreadIds = {};
    var threads = [];
    for (var q = 0; q < SAKURUMA_GMAIL_CONFIG.QUERIES.length; q++) {
      try {
        var found = GmailApp.search(
          SAKURUMA_GMAIL_CONFIG.QUERIES[q],
          0,
          SAKURUMA_GMAIL_CONFIG.MAX_THREADS_PER_QUERY
        );
        for (var f = 0; f < found.length; f++) {
          var tid = found[f].getId();
          if (!seenThreadIds[tid]) {
            seenThreadIds[tid] = true;
            threads.push(found[f]);
          }
        }
        if (q < SAKURUMA_GMAIL_CONFIG.QUERIES.length - 1) {
          Utilities.sleep(150);
        }
      } catch (searchErr) {
        Logger.log('Peringatan saat search query #' + (q + 1) + ': ' + String(searchErr));
      }
    }

    Logger.log('Ditemukan ' + threads.length + ' thread kandidat transaksi.');
    var rowsToAppend = [];
    var skippedErrors = 0;
    var refPrefix = SAKURUMA_GMAIL_CONFIG.MEMBER_SLUG ? 'gmail_' + SAKURUMA_GMAIL_CONFIG.MEMBER_SLUG + '_' : 'gmail_';

    for (var t = 0; t < threads.length; t++) {
      var msgs = [];
      try {
        msgs = threads[t].getMessages();
      } catch (threadErr) {
        skippedErrors++;
        Logger.log('Lewati thread #' + t + ' karena error baca: ' + String(threadErr));
        continue;
      }

      for (var m = 0; m < msgs.length; m++) {
        try {
          var msg = msgs[m];
          var sourceRef = refPrefix + msg.getId();
          if (existingRefs[sourceRef]) continue;

          var subject = msg.getSubject() || '';
          var sender = msg.getFrom() || '';
          var body = extractSafeBody_(msg);
          var combined = subject + '\\n' + sender + '\\n' + body;

          var amount = parseIdrAmount_(combined);
          if (amount <= 0) continue; // Abaikan email tanpa nominal transaksi

          var txType = inferTxType_(combined);
          var merchantRaw = extractMerchant_(subject, body);
          var merchant = SAKURUMA_GMAIL_CONFIG.MEMBER_LABEL
            ? ('[' + SAKURUMA_GMAIL_CONFIG.MEMBER_LABEL + '] ' + merchantRaw).slice(0, 96)
            : merchantRaw;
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
        } catch (msgErr) {
          skippedErrors++;
          Logger.log('Lewati 1 email karena format tidak standar: ' + String(msgErr));
        }
      }
    }

    Logger.log('[4/4] Menyimpan ' + rowsToAppend.length + ' draft baru ke tab ' + SAKURUMA_GMAIL_CONFIG.SHEET_NAME + '...');
    if (rowsToAppend.length > 0) {
      // Jeda acak singkat + baca ulang lastRow untuk mencegah tabrakan tulis antar-akun pasangan
      if (SAKURUMA_GMAIL_CONFIG.ACCOUNT_MODE === 'partner') {
        Utilities.sleep(Math.floor(Math.random() * 1200) + 250);
      }
      var writeStartRow = sheet.getLastRow() + 1;
      sheet.getRange(writeStartRow, 1, rowsToAppend.length, DRAFT_HEADER.length).setValues(rowsToAppend);
      SpreadsheetApp.flush();
    }

    return {
      member: SAKURUMA_GMAIL_CONFIG.MEMBER_LABEL || 'Utama',
      threadsScanned: threads.length,
      added: rowsToAppend.length,
      skippedErrors: skippedErrors,
    };
  } finally {
    lock.releaseLock();
  }
}

function extractSafeBody_(msg) {
  try {
    var plain = msg.getPlainBody();
    if (plain && plain.trim().length > 0) {
      return plain.slice(0, 3500);
    }
  } catch (e) {
    // Fallback ke HTML jika getPlainBody gagal pada MIME tertentu
  }
  try {
    var html = msg.getBody() || '';
    return html.replace(/<style[\\s\\S]*?<\\/style>/gi, ' ')
      .replace(/<script[\\s\\S]*?<\\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 3500);
  } catch (e2) {
    return '';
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
