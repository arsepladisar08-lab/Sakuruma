import{r as s,j as e}from"./motion-vendor-y5Bkjh-p.js";import{j as V,M as o,f as W,a6 as Q,a7 as q}from"./index-CNRLD8il.js";import{d as Y}from"./geminiReceiptScanner-BthvPtJC.js";function y(r){const u=(r||"").trim();if(!u)return"";const i=u.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);return i&&i[1]?i[1]:u.replace(/[^a-zA-Z0-9_-]/g,"")}function Z(r){return(r||"").replace(/[^a-zA-Z0-9\s._-]/g,"").replace(/\s+/g," ").trim().slice(0,24)}function X(r){return r.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,18)}function ee(r={}){const u=(r.familyName||"Keluarga Sakuruma").replace(/[^\w\s-]/g,"").trim()||"Keluarga Sakuruma",i=Math.max(1,Math.min(30,Math.round(r.lookbackDays??7))),m=[5,10,15,30].includes(r.intervalMinutes??15)?r.intervalMinutes??15:15,g=r.accountMode==="partner"?"partner":"owner",x=y(r.spreadsheetId||""),p=Z(r.memberLabel!==void 0?r.memberLabel:g==="partner"?"Pasangan":""),d=X(p),k=x?`// Spreadsheet ID Sakuruma Anda: ${x}`:g==="partner"?'// WAJIB ISI SPREADSHEET_ID di SAKURUMA_GMAIL_CONFIG dengan ID Spreadsheet "Sakuruma Database" milik keluarga':"// Pasang script ini lewat menu Ekstensi -> Apps Script dari Spreadsheet Sakuruma Anda",S=g==="partner"?` * MODE: AKUN PASANGAN / ANGGOTA KELUARGA (${p||"Pasangan"})
 * CARA PASANG UNTUK PASANGAN (1x saja, 2 menit):
 * 1. Pastikan pemilik Spreadsheet "Sakuruma Database" sudah membagikan (Share) file
 *    Spreadsheet tersebut ke akun Google pasangan ini dengan izin "Editor".
 * 2. Buka jendela Samaran/Incognito, login HANYA dengan akun Google pasangan ini
 *    (agar tidak memicu "Terjadi error tak dikenal, coba lagi nanti").
 * 3. Buka https://script.new untuk membuat proyek Apps Script mandiri.
 * 4. Hapus seluruh isi default, tempel kode ini, lalu klik ikon Simpan (Ctrl+S).
 *    (SPREADSHEET_ID${x?" sudah otomatis terisi":" silakan diisi dari URL Spreadsheet keluarga"}.)
 * 5. Pilih fungsi "testSakurumaGmailScan" -> klik "Jalankan" (Run) dan setujui izin Google.
 * 6. Setelah log menampilkan "SELESAI", pilih "setupSakurumaGmailTrigger" -> klik "Jalankan".
 *    Setiap ${m} menit, notifikasi bank pasangan otomatis masuk ke Inbox Draft
 *    dengan label [${p||"Pasangan"}].`:` * MODE: AKUN UTAMA (PEMILIK SPREADSHEET${p?` • Label: ${p}`:""})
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
 *    Setiap ${m} menit, notifikasi bank/e-wallet/QRIS otomatis masuk ke
 *    halaman "Inbox Draft" Sakuruma untuk Anda konfirmasi dengan 1 klik.`;return`/**
 * Sakuruma Gmail Auto-Scan Bridge v2.8.1 (100% Privat, Bebas CASA & Multi-Anggota)
 * Ruang Keluarga: ${u}
 * ${k}
 *
${S}
 */

const SAKURUMA_GMAIL_CONFIG = {
  ACCOUNT_MODE: '${g}',
  MEMBER_LABEL: '${p}',
  MEMBER_SLUG: '${d}',
  SPREADSHEET_ID: '${x}',
  SHEET_NAME: 'INBOX_DRAFTS',
  LOOKBACK_DAYS: ${i},
  MAX_THREADS_PER_QUERY: 15,
  INTERVAL_MINUTES: ${m},
  // Query dipecah menjadi 2 query ringkas & datar agar tidak memicu internal server error GmailApp
  QUERIES: [
    'newer_than:${i}d -category:promotions -category:social {from:bca.co.id from:bankmandiri.co.id from:bri.co.id from:bni.co.id from:bankbsi.co.id from:seabank.co.id from:jago.com from:livin from:gopay from:ovo.id from:dana.id from:shopeepay}',
    'newer_than:${i}d -category:promotions -category:social {subject:transaksi subject:transfer subject:pembayaran subject:QRIS subject:struk subject:tagihan subject:"top up" subject:debit subject:kredit}',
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
 * Langkah 2 (Aktifkan Jadwal Otomatis): Memasang trigger otomatis setiap ${m} menit.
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
`}const ae=["Istri","Suami","Anak","Orang Tua"];function se({open:r,onClose:u,familyName:i,spreadsheetId:m,wallets:g,categories:x,onDraftCreated:p,showToast:d}){const[k,S]=s.useState("bridge"),[l,I]=s.useState("owner"),[A,M]=s.useState("Istri"),[N,K]=s.useState(""),[j,P]=s.useState(""),[_,O]=s.useState(7),[v,F]=s.useState(15),[w,G]=s.useState(!1),[b,R]=s.useState(""),[L,T]=s.useState(!1),[C,U]=s.useState(!1),[t,D]=s.useState(null),h=s.useMemo(()=>{const a=y(j);return a||y(m||"")},[j,m]),c=l==="partner"?A.trim()||"Pasangan":N.trim(),B=s.useMemo(()=>ee({familyName:i||void 0,spreadsheetId:h,lookbackDays:_,intervalMinutes:v,accountMode:l,memberLabel:c}),[i,h,_,v,l,c]);if(!r)return null;const $=async()=>{try{await navigator.clipboard.writeText(B),G(!0),d(l==="partner"?`Kode Apps Script untuk ${c} berhasil disalin!`:"Kode Apps Script Gmail berhasil disalin!","success"),window.setTimeout(()=>G(!1),2500)}catch{d("Gagal menyalin otomatis. Silakan blok & salin manual.","error")}},H=()=>{const n=[`Halo ${c||"Pasangan"}, ini langkah singkat pasang Auto-Scan Gmail untuk ${i||"Ruang Keluarga Sakuruma"}:`,"1. Pastikan Spreadsheet Sakuruma sudah dibagikan (Share) ke email Google kamu sebagai Editor.","2. Buka https://script.new lewat mode Incognito (login 1 akun Google kamu saja).","3. Tempel kode Apps Script yang aku kirimkan, lalu simpan (Ctrl+S).",'4. Jalankan "testSakurumaGmailScan" dan setujui izin, lalu jalankan "setupSakurumaGmailTrigger".'].join(`
`),f=`https://wa.me/?text=${encodeURIComponent(n)}`;window.open(f,"_blank","noopener,noreferrer")},z=async()=>{if(!b.trim()){d("Tempel dulu teks email atau SMS notifikasi bank.","error");return}T(!0);try{const a=await Y(b,{categories:x.filter(n=>n.is_active).map(n=>({key:n.category_key,label:n.label,kind:n.kind})),wallets:g.filter(n=>n.status==="ACTIVE").map(n=>({id:n.wallet_id,name:n.name}))});D(a),a.amount<=0?d('Nominal Rupiah belum terbaca otomatis. Pastikan format "Rp ..." ada di teks.',"info"):d(a.engine==="GEMINI_AI"?"Berhasil dianalisa oleh Gemini AI!":"Berhasil dianalisa oleh parser bank lokal.","success")}finally{T(!1)}},J=async()=>{if(!t||t.amount<=0){d("Nominal transaksi belum valid.","error");return}U(!0);try{const a=g.filter(E=>E.status==="ACTIVE"),n=a.find(E=>t.suggested_wallet_name&&E.name.toLowerCase().includes(t.suggested_wallet_name.toLowerCase()))||a[0],f=await Q("draft.create",{source_type:t.engine==="GEMINI_AI"?"GEMINI_SCAN":"GMAIL_BRIDGE",detected_wallet_id:n?.wallet_id||"",tx_type:t.tx_type,amount:t.amount,occurred_at:t.occurred_at,merchant_or_note:t.merchant_or_note,suggested_category_key:t.suggested_category_key,raw_snippet:b.trim().slice(0,180)});q(f)?(d(f.data.deduplicated?"Notifikasi ini sudah pernah masuk ke Inbox Draft.":"Masuk ke Inbox Draft! Silakan tinjau & setujui.","success"),R(""),D(null),p?.(),u()):d(f.message||"Gagal menyimpan ke Inbox Draft.","error")}finally{U(!1)}};return e.jsx(V,{children:e.jsx("div",{role:"dialog","aria-modal":"true","aria-label":"Otomatisasi Gmail Bebas CASA",className:"fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6",onClick:a=>{a.target===a.currentTarget&&u()},children:e.jsxs("div",{className:"card-surface flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl",children:[e.jsxs("div",{className:"flex items-start justify-between gap-3 border-b border-line px-5 py-4",children:[e.jsxs("div",{className:"space-y-0.5",children:[e.jsxs("div",{className:"inline-flex items-center gap-1.5 rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink",children:[e.jsx(o,{name:"verified_user",size:14}),e.jsx("span",{children:"100% Privat, Bebas CASA & Multi-Anggota"})]}),e.jsx("h2",{className:"text-base font-bold text-ink sm:text-lg",children:"Auto-Scan Transaksi Gmail & Notifikasi Bank"})]}),e.jsx("button",{type:"button",onClick:u,"aria-label":"Tutup dialog",className:"tactile flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink",children:e.jsx(o,{name:"close",size:18})})]}),e.jsxs("div",{className:"flex gap-2 border-b border-line bg-canvas/70 px-5 py-2.5",children:[e.jsxs("button",{type:"button",onClick:()=>S("bridge"),className:`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${k==="bridge"?"bg-accent text-white shadow-xs":"bg-surface text-muted hover:text-ink"}`,children:[e.jsx(o,{name:"mail",size:15}),e.jsx("span",{children:"Auto-Scan Gmail (Apps Script)"})]}),e.jsxs("button",{type:"button",onClick:()=>S("paste"),className:`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${k==="paste"?"bg-accent text-white shadow-xs":"bg-surface text-muted hover:text-ink"}`,children:[e.jsx(o,{name:"content_paste_go",size:15}),e.jsx("span",{children:"Tempel Teks Email / SMS Bank"})]})]}),e.jsx("div",{className:"flex-1 space-y-4 overflow-y-auto px-5 py-4",children:k==="bridge"?e.jsxs(e.Fragment,{children:[e.jsxs("div",{className:"grid grid-cols-2 gap-2 rounded-2xl border border-line bg-canvas/80 p-1.5",children:[e.jsxs("button",{type:"button",onClick:()=>I("owner"),className:`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${l==="owner"?"bg-surface text-ink shadow-xs ring-1 ring-line":"text-muted hover:text-ink"}`,children:[e.jsx(o,{name:"person",size:15}),e.jsx("span",{children:"Akun Utama (Pemilik)"})]}),e.jsxs("button",{type:"button",onClick:()=>I("partner"),className:`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${l==="partner"?"bg-pastel-rose text-pastel-rose-ink shadow-xs ring-1 ring-pastel-rose-ink/15":"text-muted hover:text-ink"}`,children:[e.jsx(o,{name:"diversity_1",size:15}),e.jsx("span",{children:"Pasangan / Keluarga"})]})]}),l==="partner"?e.jsxs("div",{className:"space-y-3 rounded-2xl border border-pastel-rose-ink/15 bg-pastel-rose/35 p-3.5",children:[e.jsxs("div",{className:"flex items-start gap-2 text-xs leading-relaxed text-ink",children:[e.jsx(o,{name:"favorite",size:16,className:"mt-0.5 shrink-0 text-pastel-rose-ink"}),e.jsxs("div",{children:[e.jsx("strong",{children:"Auto-Scan Khusus Email Pasangan / Keluarga:"})," Setiap anggota keluarga memasang skrip mandiri di akun Google masing-masing lewat ",e.jsx("code",{className:"font-mono",children:"script.new"}),". Email pribadi tetap 100% privat, namun notifikasi banknya otomatis masuk ke"," ",e.jsx("strong",{children:"Inbox Draft"})," bersama dengan penanda"," ",e.jsxs("code",{className:"rounded bg-surface/80 px-1 font-mono font-semibold",children:["[",c,"]"]}),"."]})]}),e.jsxs("div",{className:"space-y-1.5",children:[e.jsx("div",{className:"text-[11px] font-semibold text-ink",children:"Label Penanda di Inbox Draft"}),e.jsxs("div",{className:"flex flex-wrap gap-1.5",children:[ae.map(a=>e.jsx("button",{type:"button",onClick:()=>M(a),className:`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${A===a?"bg-ink text-canvas":"border border-line bg-surface text-muted hover:text-ink"}`,children:a},a)),e.jsx("input",{type:"text",value:A,onChange:a=>M(a.target.value),placeholder:"Atau ketik nama...",maxLength:24,className:"min-w-[130px] flex-1 rounded-full border border-line bg-surface px-3 py-1 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"})]})]}),!m&&e.jsxs("label",{className:"block space-y-1 text-[11px] font-semibold text-ink",children:[e.jsx("span",{children:"URL atau ID Spreadsheet “Sakuruma Database”"}),e.jsx("input",{type:"text",value:j,onChange:a=>P(a.target.value),placeholder:"Tempel link Google Sheets atau ID Spreadsheet...",className:"min-h-[38px] w-full rounded-xl border border-line bg-surface px-3 font-mono text-[11px] text-ink placeholder:font-sans placeholder:text-muted focus:border-accent focus:outline-none"})]})]}):e.jsxs("div",{className:"space-y-2.5 rounded-2xl border border-line bg-elevated/60 p-3.5 text-xs leading-relaxed text-muted",children:[e.jsxs("div",{children:[e.jsx("strong",{className:"text-ink",children:"Kenapa lewat Apps Script di Spreadsheet Anda sendiri?"})," Karena email transaksi bank tidak pernah melewati server Sakuruma, privasi keluarga terjaga penuh, dan aplikasi tidak memerlukan izin OAuth Gmail berbayar (CASA Tier 2)."]}),e.jsxs("label",{className:"flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-ink",children:[e.jsx("span",{className:"font-semibold",children:"Label Penanda (opsional):"}),e.jsx("input",{type:"text",value:N,onChange:a=>K(a.target.value),placeholder:"Contoh: Suami (kosongkan jika tanpa label)",maxLength:24,className:"min-w-[200px] flex-1 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"})]})]}),e.jsxs("div",{className:"grid grid-cols-2 gap-3",children:[e.jsxs("label",{className:"space-y-1 text-xs font-medium text-ink",children:[e.jsx("span",{children:"Rentang Email Awal"}),e.jsxs("select",{value:_,onChange:a=>O(Number(a.target.value)),className:"min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink",children:[e.jsx("option",{value:3,children:"3 hari terakhir"}),e.jsx("option",{value:7,children:"7 hari terakhir (Disarankan)"}),e.jsx("option",{value:14,children:"14 hari terakhir"}),e.jsx("option",{value:30,children:"30 hari terakhir"})]})]}),e.jsxs("label",{className:"space-y-1 text-xs font-medium text-ink",children:[e.jsx("span",{children:"Interval Cek Otomatis"}),e.jsxs("select",{value:v,onChange:a=>F(Number(a.target.value)),className:"min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink",children:[e.jsx("option",{value:10,children:"Setiap 10 menit"}),e.jsx("option",{value:15,children:"Setiap 15 menit (Disarankan)"}),e.jsx("option",{value:30,children:"Setiap 30 menit"})]})]})]}),l==="partner"?e.jsxs("ol",{className:"list-decimal space-y-1.5 pl-5 text-xs text-ink",children:[e.jsxs("li",{children:["Pemilik Spreadsheet buka file ",e.jsx("strong",{children:"Sakuruma Database"}),h?e.jsxs(e.Fragment,{children:[" ","(",e.jsx("a",{href:`https://docs.google.com/spreadsheets/d/${h}/edit`,target:"_blank",rel:"noopener noreferrer",className:"font-semibold text-accent underline",children:"Buka & Bagikan"}),")"]}):null,", klik ",e.jsx("strong",{children:"Bagikan (Share)"})," → tambahkan email Google ",c," sebagai"," ",e.jsx("strong",{children:"Editor"}),"."]}),e.jsxs("li",{children:["Di HP/laptop ",c,", buka mode ",e.jsx("strong",{children:"Samaran/Incognito"})," (login 1 akun Google saja), lalu buka"," ",e.jsx("a",{href:"https://script.new",target:"_blank",rel:"noopener noreferrer",className:"font-semibold text-accent underline",children:"https://script.new"}),"."]}),e.jsxs("li",{children:["Hapus isi default, tempel kode di bawah (",e.jsx("strong",{children:"SPREADSHEET_ID"})," & label"," ",e.jsxs("strong",{children:["[",c,"]"]})," sudah otomatis terisi), lalu klik"," ",e.jsx("strong",{children:"Simpan (Ctrl+S)"}),"."]}),e.jsxs("li",{children:["Pilih fungsi ",e.jsx("code",{className:"rounded bg-elevated px-1 font-mono",children:"testSakurumaGmailScan"})," →"," ",e.jsx("strong",{children:"Jalankan"})," dan setujui izin. Setelah log menampilkan ",e.jsx("strong",{children:"SELESAI"}),", jalankan ",e.jsx("code",{className:"rounded bg-elevated px-1 font-mono",children:"setupSakurumaGmailTrigger"}),"."]})]}):e.jsxs("ol",{className:"list-decimal space-y-1.5 pl-5 text-xs text-ink",children:[e.jsxs("li",{children:["Buka Google Spreadsheet Sakuruma Anda",h?e.jsxs(e.Fragment,{children:[" ","(",e.jsx("a",{href:`https://docs.google.com/spreadsheets/d/${h}/edit`,target:"_blank",rel:"noopener noreferrer",className:"font-semibold text-accent underline",children:"Buka Spreadsheet Sekarang"}),")."]}):" di Google Drive."]}),e.jsxs("li",{children:["Klik menu ",e.jsx("strong",{children:"Ekstensi (Extensions) → Apps Script"}),"."]}),e.jsxs("li",{children:["Hapus isi default, tempel kode di bawah, lalu klik ",e.jsx("strong",{children:"Simpan (Ctrl+S)"}),"."]}),e.jsxs("li",{children:["Pilih fungsi ",e.jsx("code",{className:"rounded bg-elevated px-1 font-mono",children:"testSakurumaGmailScan"})," dulu, klik ",e.jsx("strong",{children:"Jalankan (Run)"}),", lalu setujui izin akun Google Anda."]}),e.jsxs("li",{children:["Setelah log menampilkan ",e.jsx("strong",{children:"SELESAI"}),", pilih"," ",e.jsx("code",{className:"rounded bg-elevated px-1 font-mono",children:"setupSakurumaGmailTrigger"})," lalu klik"," ",e.jsx("strong",{children:"Jalankan (Run)"})," agar scan berjalan otomatis."]})]}),e.jsxs("div",{className:"rounded-2xl border border-amber-300/60 bg-amber-50/70 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100",children:[e.jsx("strong",{children:"Muncul “Terjadi error tak dikenal, coba lagi nanti”?"})," Biasanya terjadi saat browser login lebih dari 1 akun Google sekaligus. Buka lewat mode ",e.jsx("strong",{children:"Samaran / Incognito"})," ","dengan ",e.jsx("strong",{children:"1 akun Google saja"}),", lalu jalankan ulang."]}),e.jsxs("div",{className:"space-y-2",children:[e.jsxs("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[e.jsx("span",{className:"text-xs font-semibold text-ink",children:l==="partner"?`SakurumaGmailBridge-${c.replace(/\s+/g,"")}.gs`:"SakurumaGmailBridge.gs"}),e.jsxs("div",{className:"flex flex-wrap items-center gap-2",children:[l==="partner"&&e.jsxs("button",{type:"button",onClick:H,className:"tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-elevated",children:[e.jsx(o,{name:"share",size:14}),e.jsx("span",{children:"Kirim Panduan WA"})]}),e.jsxs("button",{type:"button",onClick:()=>void $(),className:"tactile inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white",children:[e.jsx(o,{name:w?"check":"content_copy",size:15}),e.jsx("span",{children:w?"Tersalin!":l==="partner"?`Salin Kode (${c})`:"Salin Kode Apps Script"})]})]})]}),e.jsx("pre",{className:"max-h-56 overflow-auto rounded-2xl border border-line bg-[#191715] p-3.5 font-mono text-[11px] leading-relaxed text-[#F5EFE8]",children:B})]})]}):e.jsxs("div",{className:"space-y-3",children:[e.jsx("p",{className:"text-xs text-muted",children:"Salin isi email notifikasi bank, pesan WhatsApp mutasi, atau SMS transfer, lalu tempel di bawah ini. Sakuruma akan mengekstrak nominal, kategori, dan dompetnya secara otomatis."}),e.jsx("textarea",{rows:5,value:b,onChange:a=>R(a.target.value),placeholder:"Contoh: Transaksi QRIS di Kopi Kenangan sebesar Rp 42.000 melalui myBCA berhasil pada 11/12/2026...",className:"w-full rounded-2xl border border-line bg-canvas p-3 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"}),e.jsx("div",{className:"flex justify-end",children:e.jsxs("button",{type:"button",disabled:L||!b.trim(),onClick:()=>void z(),className:"tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-white disabled:opacity-50",children:[e.jsx(o,{name:"auto_awesome",size:16}),e.jsx("span",{children:L?"Menganalisa...":"Analisa Transaksi"})]})}),t&&e.jsxs("div",{className:"space-y-3 rounded-2xl border border-line bg-elevated/60 p-4",children:[e.jsxs("div",{className:"flex items-center justify-between gap-2",children:[e.jsx("span",{className:"text-xs font-bold text-ink",children:"Hasil Ekstraksi"}),e.jsxs("span",{className:"rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink",children:[t.engine==="GEMINI_AI"?"Gemini AI":"Parser Lokal Cepat"," • ",t.confidence]})]}),e.jsxs("div",{className:"grid grid-cols-2 gap-2.5 text-xs",children:[e.jsxs("div",{className:"rounded-xl bg-surface p-2.5",children:[e.jsx("div",{className:"text-[11px] text-muted",children:"Nominal"}),e.jsx("div",{className:"font-bold text-ink tabular-nums",children:W(t.amount)})]}),e.jsxs("div",{className:"rounded-xl bg-surface p-2.5",children:[e.jsx("div",{className:"text-[11px] text-muted",children:"Jenis"}),e.jsx("div",{className:"font-bold text-ink",children:t.tx_type})]}),e.jsxs("div",{className:"col-span-2 rounded-xl bg-surface p-2.5",children:[e.jsx("div",{className:"text-[11px] text-muted",children:"Merchant / Catatan"}),e.jsx("div",{className:"font-semibold text-ink",children:t.merchant_or_note})]})]}),t.warning&&e.jsx("p",{className:"text-[11px] text-muted",children:t.warning}),e.jsxs("button",{type:"button",disabled:C||t.amount<=0,onClick:()=>void J(),className:"tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-income px-4 text-xs font-semibold text-white disabled:opacity-50",children:[e.jsx(o,{name:"move_to_inbox",size:16}),e.jsx("span",{children:C?"Menyimpan...":"Masukkan ke Inbox Draft"})]})]})]})})]})})})}export{se as G};
