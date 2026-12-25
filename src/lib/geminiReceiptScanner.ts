// Client service for Gemini AI Receipt & Bank Notification Scanner
// Calls Supabase Edge Function `gemini-receipt-scan` (uses server-side GEMINI_API_KEY)
// Falls back cleanly to deterministic Indonesian bank regex parser for pasted text.

import { IS_SUPABASE_ENABLED, SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabaseClient';
import { parseIndonesianBankNotification } from './idBankEmailParser';
import { prepareReceiptFile } from './receiptUpload';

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
  const prepared = await prepareReceiptFile(file);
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

  return {
    ok: true,
    result: {
      ...res.data,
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
