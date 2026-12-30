import { IS_SUPABASE_ENABLED, SUPABASE_ANON_KEY, SUPABASE_URL, getSupabaseSession } from './supabaseClient';
import { getSessionToken, isDevSandboxToken } from './gasClient';
import { parseQuickTxLine } from './journeyStore';

export type ParsedQuickTxLine = NonNullable<ReturnType<typeof parseQuickTxLine>>;

export interface VoiceParseResult {
  ok: boolean;
  quickLine: string;
  parsed: ParsedQuickTxLine | null;
  usedGemini: boolean;
  error?: string;
}

export interface VoiceAudioItem {
  id: string;
  tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  amount: number;
  occurred_at: string;
  merchant_or_note: string;
  category_key: string | null;
  wallet_id: string | null;
  from_wallet_id: string | null;
  to_wallet_id: string | null;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface VoiceAudioQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
  usage_date?: string;
}

export interface VoiceAudioParseResult {
  ok: boolean;
  code?: string;
  retryable?: boolean;
  error?: string;
  transcript?: string;
  items?: VoiceAudioItem[];
  quota?: VoiceAudioQuotaInfo;
}

/**
 * Validasi eksplisit respons Edge Function mode AUDIO (Tahap 4A):
 * wajib memiliki `ok === true`, `api_version === "2"`, `mode === "AUDIO"`, dan `data.items` array.
 * Menangkap kasus di mana Edge Function lama belum mendukung mode AUDIO.
 */
export function validateVoiceAudioApiPayload(raw: unknown): VoiceAudioParseResult {
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      code: 'ERR_INVALID_RESPONSE',
      retryable: true,
      error: 'Respons server suara tidak valid. Rekaman disimpan sementara untuk dicoba ulang.',
    };
  }

  const obj = raw as Record<string, unknown>;
  const quotaObj =
    obj.quota && typeof obj.quota === 'object'
      ? {
          used: Number((obj.quota as Record<string, unknown>).used || 0),
          limit: Number((obj.quota as Record<string, unknown>).limit || 0),
          remaining: Number((obj.quota as Record<string, unknown>).remaining || 0),
          usage_date:
            typeof (obj.quota as Record<string, unknown>).usage_date === 'string'
              ? String((obj.quota as Record<string, unknown>).usage_date)
              : undefined,
        }
      : undefined;

  if (obj.ok !== true) {
    const code = typeof obj.code === 'string' ? obj.code : 'ERR_AUDIO_FAILED';
    const message =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message
        : 'Gagal memproses rekaman suara.';
    const nonRetryableCodes = new Set([
      'ERR_SCAN_QUOTA_EXCEEDED',
      'ERR_UNSUPPORTED_AUDIO_MIME',
      'ERR_AUDIO_TOO_LARGE',
      'ERR_AUDIO_DURATION_LIMIT',
      'ERR_VALIDATION',
      'FORBIDDEN',
    ]);
    return {
      ok: false,
      code,
      retryable: !nonRetryableCodes.has(code),
      error: message,
      quota: quotaObj,
    };
  }

  if (obj.api_version !== '2' || obj.mode !== 'AUDIO') {
    return {
      ok: false,
      code: 'ERR_BACKEND_OUTDATED',
      retryable: true,
      error:
        'Server suara AI versi terbaru belum aktif. Rekaman disimpan sementara agar bisa dicoba ulang, atau ketik transaksi secara manual.',
      quota: quotaObj,
    };
  }

  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  if (!data || !Array.isArray(data.items)) {
    return {
      ok: false,
      code: 'ERR_MALFORMED_AUDIO_ITEMS',
      retryable: true,
      error: 'Format hasil ekstraksi suara tidak sesuai. Silakan coba kirim ulang.',
      quota: quotaObj,
    };
  }

  const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
  const items: VoiceAudioItem[] = [];
  for (let idx = 0; idx < data.items.length && items.length < 10; idx += 1) {
    const entry = data.items[idx];
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const amount = Math.round(Number(row.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const rawType = String(row.tx_type || 'EXPENSE').toUpperCase();
    const tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER' =
      rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';

    const confRaw = String(row.confidence || 'MEDIUM').toUpperCase();
    const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
      confRaw === 'HIGH' || confRaw === 'LOW' ? confRaw : 'MEDIUM';

    items.push({
      id: `vitem_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      tx_type,
      amount,
      occurred_at:
        typeof row.occurred_at === 'string' && row.occurred_at.trim()
          ? row.occurred_at.trim()
          : new Date().toISOString(),
      merchant_or_note:
        typeof row.merchant_or_note === 'string' && row.merchant_or_note.trim()
          ? row.merchant_or_note.trim().slice(0, 90)
          : 'Transaksi Suara',
      category_key: typeof row.category_key === 'string' && row.category_key.trim() ? row.category_key.trim() : null,
      wallet_id:
        tx_type !== 'TRANSFER' && typeof row.wallet_id === 'string' && row.wallet_id.trim()
          ? row.wallet_id.trim()
          : null,
      from_wallet_id:
        tx_type === 'TRANSFER' && typeof row.from_wallet_id === 'string' && row.from_wallet_id.trim()
          ? row.from_wallet_id.trim()
          : null,
      to_wallet_id:
        tx_type === 'TRANSFER' && typeof row.to_wallet_id === 'string' && row.to_wallet_id.trim()
          ? row.to_wallet_id.trim()
          : null,
      confidence,
    });
  }

  return {
    ok: true,
    transcript,
    items,
    quota: quotaObj,
  };
}

/**
 * Mengirim rekaman audio (MediaRecorder base64) ke Edge Function `gemini-receipt-scan` mode `AUDIO`.
 * Berbagi kuota harian dengan Scan Struk AI.
 */
export async function parseVoiceAudioWithGemini(params: {
  mimeType: string;
  base64Data: string;
  durationMs: number;
  categories: Array<{ key: string; label: string; kind: string }>;
  wallets: Array<{ id: string; name: string }>;
  clientTimezone?: string;
}): Promise<VoiceAudioParseResult> {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) {
    return {
      ok: false,
      code: 'ERR_OFFLINE',
      retryable: true,
      error: 'Sedang offline. Rekaman disimpan sementara di perangkat — kirim ulang saat sinyal kembali atau ketik manual.',
    };
  }

  if (isDevSandboxToken(getSessionToken())) {
    const firstWalletId = params.wallets[0]?.id || null;
    const secondWalletId = params.wallets[1]?.id || null;
    const nowIso = new Date().toISOString();
    return {
      ok: true,
      transcript: 'Simulasi Sandbox: beli kopi 25 ribu dan transfer 100 ribu',
      items: [
        {
          id: `sandbox_v1_${Date.now()}`,
          tx_type: 'EXPENSE',
          amount: 25000,
          occurred_at: nowIso,
          merchant_or_note: 'Beli kopi susu (Simulasi)',
          category_key: params.categories.find((c) => c.kind === 'EXPENSE')?.key || null,
          wallet_id: firstWalletId,
          from_wallet_id: null,
          to_wallet_id: null,
          confidence: 'HIGH',
        },
        ...(firstWalletId && secondWalletId
          ? [
              {
                id: `sandbox_v2_${Date.now()}`,
                tx_type: 'TRANSFER' as const,
                amount: 100000,
                occurred_at: nowIso,
                merchant_or_note: 'Transfer antar dompet (Simulasi)',
                category_key: null,
                wallet_id: null,
                from_wallet_id: firstWalletId,
                to_wallet_id: secondWalletId,
                confidence: 'HIGH' as const,
              },
            ]
          : []),
      ],
      quota: { used: 1, limit: 30, remaining: 29 },
    };
  }

  if (!IS_SUPABASE_ENABLED || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return {
      ok: false,
      code: 'ERR_NOT_CONFIGURED',
      retryable: false,
      error: 'Layanan AI suara belum dikonfigurasi. Silakan ketik transaksi manual.',
    };
  }

  const session = await getSupabaseSession();
  const jwt = session?.access_token;
  if (!jwt) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      retryable: false,
      error: 'Sesi login Anda habis. Silakan masuk ulang lalu coba lagi.',
    };
  }

  const clientTimezone =
    params.clientTimezone ||
    (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
      } catch {
        return 'Asia/Jakarta';
      }
    })();

  try {
    const endpoint = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/gemini-receipt-scan`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        mode: 'AUDIO',
        mime_type: params.mimeType,
        base64_data: params.base64Data,
        audio_duration_ms: Math.round(params.durationMs),
        client_timezone: clientTimezone,
        categories: params.categories,
        wallets: params.wallets,
      }),
    });

    const json = (await resp.json().catch(() => null)) as unknown;
    const validated = validateVoiceAudioApiPayload(json);

    if (!resp.ok && validated.ok) {
      return {
        ok: false,
        code: `HTTP_${resp.status}`,
        retryable: resp.status >= 500 || resp.status === 408,
        error: `Server suara mengalami kendala (${resp.status}). Coba kirim ulang sebentar lagi.`,
      };
    }

    return validated;
  } catch {
    return {
      ok: false,
      code: 'ERR_NETWORK',
      retryable: true,
      error: 'Koneksi terputus saat mengirim rekaman suara. Rekaman disimpan sementara untuk dicoba ulang.',
    };
  }
}

/**
 * Mengubah transkrip suara bahasa Indonesia alami (Speech-to-Text) menjadi
 * baris transaksi cepat terstruktur memakai Gemini AI (melalui Edge Function
 * `gemini-receipt-scan` mode `TEXT` dengan fallback parser lokal bila offline/sandbox).
 */
export async function parseVoiceTranscriptWithGemini(
  transcript: string,
  wallets: Array<{ id: string; name: string }>
): Promise<VoiceParseResult> {
  const clean = transcript.trim();
  if (!clean) {
    return { ok: false, quickLine: '', parsed: null, usedGemini: false, error: 'Suara tidak terdeteksi.' };
  }

  // Fallback instan untuk mode Dev Sandbox atau ketika offline
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline || !IS_SUPABASE_ENABLED || isDevSandboxToken(getSessionToken())) {
    const normalized = normalizeSpokenIdr(clean);
    return {
      ok: true,
      quickLine: normalized,
      parsed: parseQuickTxLine(normalized),
      usedGemini: false,
    };
  }

  try {
    const session = await getSupabaseSession();
    const jwt = session?.access_token;
    if (!jwt || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
      const normalized = normalizeSpokenIdr(clean);
      return { ok: true, quickLine: normalized, parsed: parseQuickTxLine(normalized), usedGemini: false };
    }

    const endpoint = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/gemini-receipt-scan`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        mode: 'TEXT',
        raw_text: `[VOICE_QUICK_ENTRY] ${clean}`,
        wallets,
      }),
    });

    if (resp.ok) {
      const json = (await resp.json()) as {
        ok?: boolean;
        data?: {
          tx_type?: string;
          amount?: number;
          note?: string;
          merchant?: string;
          wallet_name?: string;
        };
      };
      if (json.ok && json.data && typeof json.data.amount === 'number' && json.data.amount > 0) {
        const prefix = String(json.data.tx_type || '').toUpperCase() === 'INCOME' ? '+' : '';
        const label = (json.data.note || json.data.merchant || clean).trim();
        const walletPart = json.data.wallet_name ? ` ${json.data.wallet_name}` : '';
        const quickLine = `${prefix}${label} ${Math.round(json.data.amount)}${walletPart}`.trim();
        return {
          ok: true,
          quickLine,
          parsed: parseQuickTxLine(quickLine),
          usedGemini: true,
        };
      }
    }
  } catch {
    // fallback ke parser lokal
  }

  const normalized = normalizeSpokenIdr(clean);
  return {
    ok: true,
    quickLine: normalized,
    parsed: parseQuickTxLine(normalized),
    usedGemini: false,
  };
}

/**
 * Normalisasi ringan kata angka/satuan ucapan Indonesia (mis. "25 ribu" -> "25rb", "1,5 juta" -> "1.5jt").
 */
export function normalizeSpokenIdr(raw: string): string {
  let s = raw.trim();
  // Deteksi pemasukan dari kata kunci ucapan
  const isIncome = /\b(terima|gaji|bonus|masuk|dapat|honor|komisi|cashback|transfer masuk)\b/i.test(s);
  s = s
    .replace(/\b(\d+(?:[.,]\d+)?)\s*juta\b/gi, '$1jt')
    .replace(/\b(\d+(?:[.,]\d+)?)\s*ribu\b/gi, '$1rb')
    .replace(/\brupiah\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (isIncome && !s.startsWith('+')) {
    s = `+${s}`;
  }
  return s;
}
