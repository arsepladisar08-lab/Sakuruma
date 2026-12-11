// Pure deterministic parser for Indonesian bank, e-wallet, and QRIS notifications
// Used both for instant "Tempel Teks Email/SMS Bank" and as offline/regex fallback for Gemini scanner.

export interface ParsedBankNotification {
  tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  amount: number;
  occurred_at: string;
  merchant_or_note: string;
  suggested_category_key: string;
  wallet_hint: string;
  source_ref: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

const WALLET_HINTS: Array<{ keyword: RegExp; hint: string }> = [
  { keyword: /\b(mybca|bca|m-bca|klikbca)\b/i, hint: 'BCA' },
  { keyword: /\b(livin|mandiri)\b/i, hint: 'Mandiri' },
  { keyword: /\b(brimo|bri|bank rakyat indonesia)\b/i, hint: 'BRI' },
  { keyword: /\b(wondr|bni|bank negara indonesia)\b/i, hint: 'BNI' },
  { keyword: /\b(byond|bsi|bank syariah indonesia)\b/i, hint: 'BSI' },
  { keyword: /\b(seabank)\b/i, hint: 'SeaBank' },
  { keyword: /\b(jago|bank jago)\b/i, hint: 'Jago' },
  { keyword: /\b(gopay|go-pay)\b/i, hint: 'GoPay' },
  { keyword: /\b(ovo)\b/i, hint: 'OVO' },
  { keyword: /\b(dana)\b/i, hint: 'DANA' },
  { keyword: /\b(shopeepay|spay)\b/i, hint: 'ShopeePay' },
  { keyword: /\b(blu|bca digital)\b/i, hint: 'blu' },
];

const CATEGORY_HINTS: Array<{ keyword: RegExp; categoryKey: string }> = [
  { keyword: /\b(alfamart|indomaret|superindo|hypermart|transmart|lottemart|farmers|ranch|pasar|sayur|sembako)\b/i, categoryKey: 'belanja_bulanan' },
  { keyword: /\b(gofood|grabfood|shopeefood|kopi|coffee|starbucks|fore|kenangan|kfc|mcd|hokben|warung|resto|makan|bakso|soto|mie|cafe)\b/i, categoryKey: 'makan_minum' },
  { keyword: /\b(pln|listrik|token|pdam|indihome|biznet|myrepublic|firstmedia|telkomsel|indosat|xl|tri|by\.u|pulsa|paket data)\b/i, categoryKey: 'tagihan_rumah' },
  { keyword: /\b(gojek|goride|gocar|grab|maxim|pertamina|shell|spbu|bensin|tol|kai|kereta|tiket|parkir)\b/i, categoryKey: 'transportasi' },
  { keyword: /\b(apotek|kimia farma|k24|halodoc|alodokter|rs |rumah sakit|klinik|dokter|obat)\b/i, categoryKey: 'kesehatan' },
  { keyword: /\b(spp|sekolah|bimbel|kursus|buku|gramedia|uang pangkal)\b/i, categoryKey: 'pendidikan_anak' },
  { keyword: /\b(netflix|spotify|youtube|disney|vidio|icloud|google one|bioskop|xxi|cgv)\b/i, categoryKey: 'hiburan' },
  { keyword: /\b(gaji|payroll|salary|honor|komisi|bonus|thr|dividen)\b/i, categoryKey: 'gaji_bulanan' },
];

export function parseIndonesianAmount(text: string): number {
  const cleaned = text.replace(/\u00a0/g, ' ');
  // Priority 1: Explicit IDR / Rp prefix
  const rpMatch = cleaned.match(/(?:rp\.?|idr)\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]{4,}(?:[.,][0-9]{1,2})?)/i);
  const rawNum = rpMatch?.[1] || '';
  if (rawNum) {
    return normalizeIdNumber(rawNum);
  }
  // Priority 2: Nominal / Jumlah / Total label
  const labelMatch = cleaned.match(/(?:nominal|jumlah|total|sebesar|amount|senilai)\s*[:=]?\s*(?:rp\.?|idr)?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,})/i);
  if (labelMatch?.[1]) {
    return normalizeIdNumber(labelMatch[1]);
  }
  return 0;
}

function normalizeIdNumber(raw: string): number {
  const trimmed = raw.trim();
  // Format with decimal cents like 150.000,00 or 150,000.00
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(trimmed)) {
    return Math.round(Number(trimmed.replace(/\./g, '').replace(',', '.')) || 0);
  }
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(trimmed)) {
    return Math.round(Number(trimmed.replace(/,/g, '')) || 0);
  }
  // Plain digits with optional decimal
  const digitsOnly = trimmed.replace(/[.,]\d{2}$/, '').replace(/[^\d]/g, '');
  return Math.round(Number(digitsOnly) || 0);
}

export function inferBankTxType(text: string): 'EXPENSE' | 'INCOME' | 'TRANSFER' {
  const lower = text.toLowerCase();
  const isIncome =
    /\b(dana masuk|uang masuk|kredit|credit|diterima dari|menerima transfer|top up berhasil masuk|gaji|payroll|cashback diterima|refund berhasil)\b/i.test(
      lower
    );
  if (isIncome) return 'INCOME';

  const isInternalTransfer =
    /\b(pindah buku|antar rekening sendiri|top up (gopay|ovo|dana|shopeepay)|isi saldo (gopay|ovo|dana|shopeepay))\b/i.test(
      lower
    );
  if (isInternalTransfer) return 'TRANSFER';

  return 'EXPENSE';
}

export function extractMerchantOrNote(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Look for labeled merchant/recipient lines
  for (const line of lines) {
    const m = line.match(
      /^(?:merchant|nama merchant|penerima|tujuan|ke|kepada|berita|catatan|keterangan|toko|outlet)\s*[:=-]\s*(.+)$/i
    );
    if (m?.[1]) {
      const val = m[1].trim().slice(0, 90);
      if (val.length >= 2) return val;
    }
  }

  // Inline patterns: "pembayaran QRIS di X", "transaksi di X", "transfer ke X"
  const inline = text.match(
    /(?:pembayaran(?:\s+qris)?\s+(?:di|ke|pada)|transaksi\s+(?:di|pada)|transfer\s+ke|belanja\s+di)\s+([A-Za-z0-9][A-Za-z0-9 .&'/-]{2,55})/i
  );
  if (inline?.[1]) {
    return inline[1]
      .replace(/\s+(?:sebesar|senilai|berhasil|pada|tanggal|rp\.?|idr).*$/i, '')
      .trim()
      .slice(0, 90);
  }

  // Fallback to first informative line (subject-like)
  const first = lines.find((l) => l.length >= 4 && !/^(halo|hai|dear|yth)/i.test(l)) || lines[0] || 'Transaksi Email Bank';
  return first.slice(0, 90);
}

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function parseIndonesianBankNotification(
  rawText: string,
  nowIso: string = new Date().toISOString()
): ParsedBankNotification {
  const text = rawText.trim();
  const amount = parseIndonesianAmount(text);
  const tx_type = inferBankTxType(text);
  const merchant_or_note = extractMerchantOrNote(text);

  let wallet_hint = '';
  for (const rule of WALLET_HINTS) {
    if (rule.keyword.test(text)) {
      wallet_hint = rule.hint;
      break;
    }
  }

  let suggested_category_key = tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya';
  for (const rule of CATEGORY_HINTS) {
    if (rule.keyword.test(text)) {
      suggested_category_key = rule.categoryKey;
      break;
    }
  }

  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    amount > 0 && wallet_hint ? 'HIGH' : amount > 0 ? 'MEDIUM' : 'LOW';

  const source_ref = `paste_${stableHash(`${tx_type}|${amount}|${merchant_or_note.toLowerCase()}|${nowIso.slice(0, 10)}`)}`;

  return {
    tx_type,
    amount,
    occurred_at: nowIso,
    merchant_or_note,
    suggested_category_key,
    wallet_hint,
    source_ref,
    confidence,
  };
}
