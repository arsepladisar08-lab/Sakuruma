// Client service for Gemini AI Receipt & Bank Notification Scanner
// Calls Supabase Edge Function `gemini-receipt-scan` (uses server-side GEMINI_API_KEY)
// Falls back cleanly to deterministic Indonesian bank regex parser for pasted text.

import { IS_SUPABASE_ENABLED, SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabaseClient';
import { parseIndonesianBankNotification } from './idBankEmailParser';
import { prepareReceiptFile } from './receiptUpload';
import { isAiReceiptScanEnabled } from './featureToggles';
import {
  normalizeScannedLineItems,
  type ScannedReceiptLineItem,
} from './receiptEnhancer';
import { detectReceiptTagFromText, type ReceiptLabelTag } from './receiptLabels';

export interface ReceiptScanQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
  usage_date: string;
  effective_tier?: string;
  in_grace_period?: boolean;
  grace_ends_at?: string | null;
}

export interface GeminiScanResult {
  tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  amount: number;
  occurred_at: string;
  merchant_or_note: string;
  suggested_category_key: string;
  suggested_wallet_name: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  engine: 'GEMINI_AI' | 'LOCAL_REGEX';
  warning?: string;
  quota?: ReceiptScanQuotaInfo;
  /** Rincian per item pada struk untuk fitur pecah transaksi per kategori (TAHAP 11.1). */
  items?: ScannedReceiptLineItem[];
  /** Penanda otomatis struk garansi / resep medis (TAHAP 11.2). */
  receipt_tag?: ReceiptLabelTag | null;
  /** Menandakan foto gelap/redup telah dicerahkan otomatis di perangkat sebelum dikirim. */
  enhanced_for_ocr?: boolean;
}

export interface ScanContextHints {
  categories: Array<{ key: string; label: string; kind: string }>;
  wallets: Array<{ id: string; name: string }>;
}

async function invokeGeminiEdge(body: Record<string, unknown>): Promise<{
  ok: boolean;
  data?: Omit<GeminiScanResult, 'engine'>;
  quota?: ReceiptScanQuotaInfo;
  code?: string;
  message?: string;
}> {
  if (!isAiReceiptScanEnabled()) {
    return {
      ok: false,
      code: 'AI_DISABLED_BY_USER',
      message:
        'Scan Struk AI sedang dimatikan di Pengaturan Penyimpanan & Privasi. Aktifkan kembali saklar AI jika ingin memindai struk otomatis.',
    };
  }
  if (!IS_SUPABASE_ENABLED) {
    return { ok: false, code: 'NO_SUPABASE', message: 'Koneksi Supabase belum aktif.' };
  }
  const { data: sessData } = await supabase.auth.getSession();
  const jwt = sessData?.session?.access_token;
  if (!jwt) {
    return { ok: false, code: 'NO_AUTH', message: 'Silakan login terlebih dahulu untuk memakai Scan AI.' };
  }

  const supabaseUrl = SUPABASE_URL.replace(/\/+$/, '');
  const anonKey = SUPABASE_ANON_KEY;

  try {
    const resp = await fetch(`${supabaseUrl}/functions/v1/gemini-receipt-scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
        apikey: anonKey,
      },
      body: JSON.stringify(body),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      message?: string;
      data?: Omit<GeminiScanResult, 'engine'>;
      quota?: ReceiptScanQuotaInfo;
    };
    if (!resp.ok || !json.ok || !json.data) {
      return {
        ok: false,
        code: json.code || `HTTP_${resp.status}`,
        message: json.message || 'Gagal memproses scan dengan Gemini AI.',
        quota: json.quota,
      };
    }
    return { ok: true, data: json.data, quota: json.quota };
  } catch (err) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Gagal menghubungi server Scan AI.',
    };
  }
}

export async function scanReceiptImageWithGemini(
  file: File,
  hints: ScanContextHints
): Promise<{ ok: true; result: GeminiScanResult } | { ok: false; code: string; message: string }> {
  if (!isAiReceiptScanEnabled()) {
    return {
      ok: false,
      code: 'AI_DISABLED_BY_USER',
      message:
        'Scan Struk AI sedang dimatikan. Pencatatan manual tetap berjalan normal — kamu bisa menyalakan AI kapan saja di menu Penyimpanan & Privasi.',
    };
  }

  const prepared = await prepareReceiptFile(file, { enhanceForOcr: true });
  const res = await invokeGeminiEdge({
    mode: 'IMAGE',
    mime_type: prepared.mime_type,
    base64_data: prepared.base64_data,
    categories: hints.categories.slice(0, 40),
    wallets: hints.wallets.slice(0, 20),
  });

  if (!res.ok || !res.data) {
    return {
      ok: false,
      code: res.code || 'SCAN_FAILED',
      message:
        res.code === 'GEMINI_NOT_CONFIGURED'
          ? 'GEMINI_API_KEY belum dipasang di Supabase Edge Function Secrets. Pasang secret lalu deploy fungsi gemini-receipt-scan.'
          : res.code === 'ERR_SCAN_QUOTA_EXCEEDED'
            ? res.message ||
              'Kuota scan struk AI harian Anda sudah tercapai. Anda tetap bisa mencatat transaksi secara manual gratis selamanya, atau coba lagi besok pukul 00.00 WIB.'
            : res.message || 'Gagal membaca struk dengan Gemini AI.',
    };
  }

  const validCatKeys = hints.categories.map((c) => c.key);
  const normalizedItems = normalizeScannedLineItems(
    res.data.items,
    res.data.amount,
    res.data.suggested_category_key || 'spending_lainnya',
    validCatKeys.length > 0 ? validCatKeys : undefined
  );

  const rawTag = String(res.data.receipt_tag || '').toUpperCase();
  const receiptTag: ReceiptLabelTag | null =
    rawTag === 'GARANSI' || rawTag === 'RESEP'
      ? rawTag
      : detectReceiptTagFromText(res.data.merchant_or_note);

  return {
    ok: true,
    result: {
      ...res.data,
      items: normalizedItems.length > 0 ? normalizedItems : undefined,
      receipt_tag: receiptTag,
      enhanced_for_ocr: Boolean(prepared.enhanced_for_ocr),
      engine: 'GEMINI_AI',
      quota: res.quota,
    },
  };
}

export async function scanBankTextSmart(
  rawText: string,
  hints: ScanContextHints
): Promise<GeminiScanResult> {
  const local = parseIndonesianBankNotification(rawText);

  // Jika saklar AI dimatikan pengguna (TAHAP 12.2), langsung pakai parser lokal deterministik tanpa mengirim ke server AI
  if (!isAiReceiptScanEnabled()) {
    return {
      tx_type: local.tx_type,
      amount: local.amount,
      occurred_at: local.occurred_at,
      merchant_or_note: local.merchant_or_note,
      suggested_category_key: local.suggested_category_key,
      suggested_wallet_name: local.wallet_hint,
      confidence: local.confidence,
      receipt_tag: detectReceiptTagFromText(rawText),
      engine: 'LOCAL_REGEX',
      warning: 'Diproses lokal di perangkat (saklar AI sedang dimatikan).',
    };
  }

  // Coba Gemini AI dulu untuk teks yang kompleks; fallback mulus ke parser regex lokal jika key belum diset atau kuota habis
  const res = await invokeGeminiEdge({
    mode: 'TEXT',
    raw_text: rawText.slice(0, 4000),
    categories: hints.categories.slice(0, 40),
    wallets: hints.wallets.slice(0, 20),
  });

  if (res.ok && res.data && res.data.amount > 0) {
    return {
      ...res.data,
      receipt_tag:
        res.data.receipt_tag === 'GARANSI' || res.data.receipt_tag === 'RESEP'
          ? res.data.receipt_tag
          : detectReceiptTagFromText(`${rawText} ${res.data.merchant_or_note}`),
      engine: 'GEMINI_AI',
      quota: res.quota,
    };
  }

  return {
    tx_type: local.tx_type,
    amount: local.amount,
    occurred_at: local.occurred_at,
    merchant_or_note: local.merchant_or_note,
    suggested_category_key: local.suggested_category_key,
    suggested_wallet_name: local.wallet_hint,
    confidence: local.confidence,
    receipt_tag: detectReceiptTagFromText(rawText),
    engine: 'LOCAL_REGEX',
    quota: res.quota,
    warning:
      res.code === 'ERR_SCAN_QUOTA_EXCEEDED'
        ? res.message || 'Kuota scan AI harian sudah tercapai — teks diproses dengan parser cepat lokal.'
        : res.code === 'GEMINI_NOT_CONFIGURED'
          ? 'Diproses oleh parser cepat lokal (GEMINI_API_KEY belum diset di server).'
          : undefined,
  };
}
