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
