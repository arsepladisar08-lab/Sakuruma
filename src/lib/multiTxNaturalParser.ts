/**
 * Sakuruma Low-Friction Multi-Transaction Natural Language Parser (Bahasa Indonesia)
 *
 * Memecah dan mem-parse satu baris teks kasual menjadi 1 atau beberapa draf transaksi sekaligus.
 * Contoh input yang didukung:
 * - "kopi 25k, bensin 50rb, gaji 7jt"
 * - "Sate 15k; parkiran 5rb\n+bonus proyek 1,5jt bca"
 * - "transfer 500rb dari BCA ke GoPay"
 * - "makan siang 35rb lalu beli bensin 50rb"
 *
 * Prinsip Arsitektur:
 * 1. Deterministik, nol latensi jaringan, 100% ramah offline.
 * 2. Tanggal default selalu memakai tanggal lokal perangkat WIB via `getTodayDateKey()`.
 * 3. Mematuhi aturan visibilitas dompet: dompet `is_read_only` (TRANSPARENT milik pasangan)
 *    tidak pernah dipilih otomatis sebagai target tulis.
 */

import type { TransactionType, WalletRecord } from '../types/contract.ts';
import { getTodayDateKey } from './format.ts';

export type MultiTxDraftType = Extract<TransactionType, 'EXPENSE' | 'INCOME' | 'TRANSFER'>;

export interface MultiTxDraftItem {
  id: string;
  tx_type: MultiTxDraftType;
  amount: number;
  note: string;
  category_key: string;
  wallet_id: string | null;
  from_wallet_id: string | null;
  to_wallet_id: string | null;
  wallet_hint: string | null;
  to_wallet_hint: string | null;
  occurred_at: string;
  raw_segment: string;
  confidence: 'HIGH' | 'MEDIUM';
  warning?: string;
}

export interface MultiTxParseResult {
  items: MultiTxDraftItem[];
  unparsedSegments: string[];
}

const KNOWN_WALLET_TOKENS = [
  'bca',
  'mandiri',
  'bri',
  'bni',
  'bsi',
  'cimb',
  'danamon',
  'permata',
  'seabank',
  'jago',
  'blu',
  'jenius',
  'gopay',
  'ovo',
  'dana',
  'shopeepay',
  'linkaja',
  'qris',
  'tunai',
  'cash',
  'dompet',
];

const AMOUNT_PATTERN =
  /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b|(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,})\b/i;

const INCOME_PREFIX_RE =
  /^(?:\+|masuk|terima|dapat|gaji|bonus|thr|pendapatan|freelance|komisi|dividen|refund|cashback|jualan|omset|omzet|transfer\s+masuk)\b/i;

const TRANSFER_RE = /\b(transfer|tf|pindah|top\s*up|topup|tarik\s*tunai|setor\s*tunai|isi\s*saldo)\b/i;

const FILLER_TOKENS = new Set(['beli', 'bayar', 'buat', 'untuk', 'di', 'ke', 'dari', 'pakai', 'pake', 'via', 'lewat']);

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function hasAmountToken(segment: string): boolean {
  return AMOUNT_PATTERN.test(segment);
}

/**
 * Memecah input multi-transaksi menjadi segmen individual tanpa merusak angka desimal koma
 * seperti "1,5jt" atau pemisah ribuan seperti "50,000".
 */
export function splitMultiTxSegments(rawInput: string): string[] {
  const normalized = (rawInput || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  // 1. Pisahkan newline dan titik koma terlebih dahulu
  const primaryChunks = normalized.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);

  // 2. Pisahkan koma yang BUKAN bagian dari angka (mis. bukan 1,5jt atau 50,000)
  const commaSplit: string[] = [];
  for (const chunk of primaryChunks) {
    // Pecah koma yang diikuti spasi, atau koma yang tidak diapit digit di kedua sisi
    const parts = chunk.split(/(?<!\d),|,(?!\d)/g).map((s) => s.trim()).filter(Boolean);
    commaSplit.push(...parts);
  }

  // 3. Pecah penghubung kasual (" lalu ", " terus ", " trs ", " sama ", " dan ", " + ")
  // HANYA jika kedua sisi hasil pecahan sama-sama mengandung nominal uang.
  const finalSegments: string[] = [];
  const connectorRe = /\s+(?:lalu|terus|trs|kemudian|dan|sama|\+)\s+/i;

  for (const seg of commaSplit) {
    const subParts = seg.split(connectorRe).map((s) => s.trim()).filter(Boolean);
    if (subParts.length > 1 && subParts.every((p) => hasAmountToken(p))) {
      finalSegments.push(...subParts);
    } else {
      finalSegments.push(seg);
    }
  }

  return finalSegments;
}

export function extractAmountIdr(segment: string): { amount: number; matchedText: string } | null {
  const match = segment.match(AMOUNT_PATTERN);
  if (!match) return null;

  let amount = 0;
  if (match[1] && match[2]) {
    const base = Number(match[1].replace(',', '.'));
    const unit = match[2].toLowerCase();
    const mult = unit.startsWith('j') ? 1_000_000 : 1_000;
    amount = Math.round(base * mult);
  } else if (match[3]) {
    amount = Math.round(Number(match[3].replace(/[.,]/g, '')) || 0);
  }

  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { amount, matchedText: match[0] };
}

function findMatchingWallet(
  hint: string | null,
  writableWallets: readonly WalletRecord[],
  excludeWalletId?: string | null
): WalletRecord | null {
  if (!hint || writableWallets.length === 0) return null;
  const h = normalizeText(hint);
  if (!h) return null;

  const candidates = writableWallets.filter(
    (w) => w.status !== 'ARCHIVED' && !w.is_read_only && w.wallet_id !== excludeWalletId
  );

  // Exact or substring match
  const exact = candidates.find((w) => normalizeText(w.name) === h);
  if (exact) return exact;

  const partial = candidates.find((w) => {
    const wn = normalizeText(w.name);
    return wn.includes(h) || h.includes(wn);
  });
  if (partial) return partial;

  // Sinonim kas/tunai
  if (h === 'cash' || h === 'tunai' || h === 'dompet') {
    const cashWallet = candidates.find((w) => /(tunai|cash|dompet)/i.test(w.name));
    if (cashWallet) return cashWallet;
  }

  return null;
}

function inferCategoryKey(txType: MultiTxDraftType, lowerSegment: string): string {
  if (txType === 'TRANSFER') return 'transfer';
  if (txType === 'INCOME') {
    if (/\b(freelance|proyek|project|bonus|komisi|jualan|omset|omzet|thr|dividen|refund|cashback)\b/.test(lowerSegment)) {
      return 'penghasilan_tambahan';
    }
    return 'gaji_bulanan';
  }

  if (/\b(sedekah|infak|infaq|zakat|wakaf|masjid|yatim|donasi|berbagi|orang\s*tua)\b/.test(lowerSegment)) {
    return 'sedekah_zakat';
  }
  if (
    /\b(kopi|coffee|sate|makan|sarapan|nasi|bakso|mie|ayam|soto|jajan|snack|gofood|grabfood|shopeefood|cafe|resto|minum|teh|es|roti|warung)\b/.test(
      lowerSegment
    )
  ) {
    return 'makan_minum';
  }
  if (
    /\b(bensin|pertalite|pertamax|solar|spbu|gojek|grab|maxim|parkir|tol|kereta|krl|mrt|lrt|ojol|servis|oli|bengkel)\b/.test(
      lowerSegment
    )
  ) {
    return 'transportasi';
  }
  if (
    /\b(belanja|pasar|sayur|buah|alfamart|indomaret|superindo|hypermart|beras|sembako|galon|gas|elpiji|lpg|sabun|deterjen)\b/.test(
      lowerSegment
    )
  ) {
    return 'belanja_bulanan';
  }
  if (/\b(listrik|pln|pdam|air|wifi|internet|indihome|biznet|pulsa|kuota|paket\s*data|tagihan|iuran|kos|kontrakan)\b/.test(lowerSegment)) {
    return 'tagihan_rumah';
  }
  if (/\b(obat|apotek|dokter|klinik|rs|rumah\s*sakit|vitamin|bpjs|kesehatan)\b/.test(lowerSegment)) {
    return 'kesehatan';
  }
  if (/\b(spp|sekolah|kuliah|buku|les|bimbel|kursus|anak|seragam)\b/.test(lowerSegment)) {
    return 'pendidikan_anak';
  }

  return 'spending_lainnya';
}

function buildWalletDictionary(writableWallets: readonly WalletRecord[]): string[] {
  const set = new Set<string>(KNOWN_WALLET_TOKENS);
  for (const w of writableWallets) {
    if (w.status === 'ARCHIVED' || w.is_read_only) continue;
    const norm = normalizeText(w.name);
    if (norm.length >= 2) set.add(norm);
    for (const part of norm.split(' ')) {
      if (part.length >= 3 && !FILLER_TOKENS.has(part)) set.add(part);
    }
  }
  return Array.from(set);
}

/**
 * Mem-parse 1 atau beberapa transaksi kasual Bahasa Indonesia menjadi array `MultiTxDraftItem`.
 */
export function parseMultiNaturalTransactions(
  rawInput: string,
  options?: {
    wallets?: readonly WalletRecord[];
    defaultWalletId?: string | null;
    todayDateKey?: string;
  }
): MultiTxParseResult {
  const segments = splitMultiTxSegments(rawInput);
  if (segments.length === 0) {
    return { items: [], unparsedSegments: [] };
  }

  const allWallets = options?.wallets || [];
  const writableWallets = allWallets.filter((w) => w.status !== 'ARCHIVED' && !w.is_read_only);
  const fallbackWallet =
    (options?.defaultWalletId
      ? writableWallets.find((w) => w.wallet_id === options.defaultWalletId)
      : null) ||
    writableWallets[0] ||
    null;

  const walletDict = buildWalletDictionary(writableWallets);
  const todayKey = options?.todayDateKey || getTodayDateKey();

  const items: MultiTxDraftItem[] = [];
  const unparsedSegments: string[] = [];

  segments.forEach((segment, index) => {
    const extracted = extractAmountIdr(segment);
    if (!extracted) {
      unparsedSegments.push(segment);
      return;
    }

    const { amount, matchedText } = extracted;
    const trimmed = segment.trim();
    const lower = trimmed.toLowerCase();

    // Tentukan tipe transaksi: TRANSFER > INCOME > EXPENSE
    let txType: MultiTxDraftType = 'EXPENSE';
    if (TRANSFER_RE.test(lower) && !/\btransfer\s+masuk\b/i.test(lower)) {
      txType = 'TRANSFER';
    } else if (INCOME_PREFIX_RE.test(trimmed)) {
      txType = 'INCOME';
    }

    const workingNoPrefix = trimmed.replace(/^\+\s*/, '');
    const withoutAmount = workingNoPrefix.replace(matchedText, ' ').replace(/\s+/g, ' ').trim();

    let walletHint: string | null = null;
    let toWalletHint: string | null = null;
    let matchedWalletId: string | null = null;
    let matchedFromWalletId: string | null = null;
    let matchedToWalletId: string | null = null;
    let note = '';
    let warning: string | undefined;

    if (txType === 'TRANSFER') {
      // Coba ekstrak pola "dari <A> ke <B>" atau "<A> ke <B>"
      const fromToMatch = withoutAmount.match(/(?:dari\s+)?([a-z0-9\s]{2,24}?)\s+(?:ke|->|→)\s+([a-z0-9\s]{2,24})$/i);
      if (fromToMatch) {
        const rawFrom = fromToMatch[1].replace(/\b(transfer|tf|pindah|top\s*up|topup|isi\s*saldo)\b/gi, '').trim();
        const rawTo = fromToMatch[2].trim();
        walletHint = rawFrom || null;
        toWalletHint = rawTo || null;
      } else {
        // Fallback: cari 2 token dompet berurutan
        const tokens = withoutAmount.split(' ').filter(Boolean);
        const foundHints: string[] = [];
        for (const tok of tokens) {
          const low = normalizeText(tok);
          if (low && walletDict.includes(low)) {
            foundHints.push(low);
          }
        }
        if (foundHints.length >= 2) {
          walletHint = foundHints[0];
          toWalletHint = foundHints[1];
        } else if (foundHints.length === 1) {
          // Contoh: "topup gopay 100k" -> tujuan gopay, asal defaultWallet
          toWalletHint = foundHints[0];
        }
      }

      const fromWallet = findMatchingWallet(walletHint, writableWallets) || fallbackWallet;
      const toWallet = findMatchingWallet(toWalletHint, writableWallets, fromWallet?.wallet_id);

      matchedFromWalletId = fromWallet?.wallet_id || null;
      matchedToWalletId = toWallet?.wallet_id || null;

      if (!matchedFromWalletId || !matchedToWalletId || matchedFromWalletId === matchedToWalletId) {
        warning = 'Pilih dompet asal dan tujuan sebelum menyimpan transfer.';
      }

      const fromLabel = fromWallet?.name || (walletHint ? walletHint.toUpperCase() : 'Dompet Asal');
      const toLabel = toWallet?.name || (toWalletHint ? toWalletHint.toUpperCase() : 'Dompet Tujuan');
      note = `Transfer ${fromLabel} ke ${toLabel}`;
    } else {
      const tokens = withoutAmount.split(' ').filter(Boolean);
      const noteTokens: string[] = [];

      for (const tok of tokens) {
        const low = normalizeText(tok);
        if (!walletHint && low && walletDict.includes(low)) {
          walletHint = low;
        } else {
          noteTokens.push(tok);
        }
      }

      // Bersihkan kata sambung di ujung catatan (mis. "kopi 25k via")
      while (noteTokens.length > 1 && FILLER_TOKENS.has(noteTokens[noteTokens.length - 1].toLowerCase())) {
        noteTokens.pop();
      }

      const matched = findMatchingWallet(walletHint, writableWallets);
      matchedWalletId = matched?.wallet_id || fallbackWallet?.wallet_id || null;

      if (walletHint && !matched) {
        warning = `Dompet "${walletHint}" belum ditemukan, diarahkan ke dompet aktif.`;
      } else if (!matchedWalletId) {
        warning = 'Pilih dompet aktif sebelum menyimpan.';
      }

      const rawNote =
        noteTokens.join(' ').trim() || (txType === 'INCOME' ? 'Pemasukan cepat' : 'Pengeluaran cepat');
      note = rawNote.charAt(0).toUpperCase() + rawNote.slice(1);
    }

    items.push({
      id: `mtx_${index + 1}_${amount}`,
      tx_type: txType,
      amount,
      note,
      category_key: inferCategoryKey(txType, lower),
      wallet_id: txType === 'TRANSFER' ? null : matchedWalletId,
      from_wallet_id: txType === 'TRANSFER' ? matchedFromWalletId : null,
      to_wallet_id: txType === 'TRANSFER' ? matchedToWalletId : null,
      wallet_hint: walletHint,
      to_wallet_hint: toWalletHint,
      occurred_at: todayKey,
      raw_segment: trimmed,
      confidence: warning ? 'MEDIUM' : 'HIGH',
      warning,
    });
  });

  return { items, unparsedSegments };
}

export function isMultiTxDraftValid(item: MultiTxDraftItem): boolean {
  if (!Number.isFinite(item.amount) || item.amount <= 0) return false;
  if (item.tx_type === 'TRANSFER') {
    return Boolean(
      item.from_wallet_id &&
        item.to_wallet_id &&
        item.from_wallet_id !== item.to_wallet_id
    );
  }
  return Boolean(item.wallet_id);
}
