// Pure helper untuk mode AUDIO pada Edge Function gemini-receipt-scan.
// Tanpa dependensi khusus Deno agar bisa diuji langsung oleh unit test Node.js.

export const DEFAULT_GEMINI_AUDIO_MODEL = 'gemini-3.5-flash-lite';
export const MAX_AUDIO_BASE64_LENGTH = 2_000_000;
export const MAX_AUDIO_DURATION_MS = 45_000;
export const MAX_AUDIO_ITEMS = 10;
export const DEFAULT_CLIENT_TIMEZONE = 'Asia/Jakarta';

/**
 * Daftar MIME audio yang diterima dari browser/perangkat klien setelah parameter
 * `;codecs=...` dibuang, dipetakan ke MIME resmi yang diterima Gemini API.
 *
 * Catatan dokumentasi resmi Gemini Audio (ai.google.dev/gemini-api/docs/audio):
 * - `audio/webm`, `audio/m4a`, `audio/aac`, `audio/ogg`, `audio/wav`, `audio/mp3`,
 *   `audio/mpeg`, `audio/opus`, `audio/flac` tercantum eksplisit.
 * - `audio/mp4` (keluaran default MediaRecorder iOS Safari) tidak tercantum
 *   eksplisit di tabel audio resmi, sehingga dipetakan ke `audio/m4a`
 *   (kontainer MP4/M4A AAC yang tercantum resmi).
 */
export const ALLOWED_AUDIO_MIME_TO_GEMINI: Record<string, string> = {
  'audio/webm': 'audio/webm',
  'audio/mp4': 'audio/m4a',
  'audio/m4a': 'audio/m4a',
  'audio/aac': 'audio/aac',
  'audio/ogg': 'audio/ogg',
  'audio/wav': 'audio/wav',
  'audio/mp3': 'audio/mp3',
  'audio/mpeg': 'audio/mpeg',
  'audio/opus': 'audio/opus',
  'audio/flac': 'audio/flac',
};

export interface AudioCategoryOption {
  key: string;
  label: string;
  kind: string;
}

export interface AudioWalletOption {
  id: string;
  name: string;
}

export interface ValidatedAudioInput {
  base64Data: string;
  normalizedClientMime: string;
  geminiMimeType: string;
  durationMs: number | null;
  clientTimezone: string;
}

export interface AudioValidationError {
  ok: false;
  status: 400;
  code: 'ERR_VALIDATION' | 'ERR_UNSUPPORTED_AUDIO_MIME' | 'ERR_AUDIO_TOO_LARGE' | 'ERR_AUDIO_DURATION_LIMIT';
  message: string;
}

export type AudioValidationResult =
  | { ok: true; value: ValidatedAudioInput }
  | AudioValidationError;

export interface SanitizedAudioTransactionItem {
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

export interface SanitizedAudioResult {
  transcript: string;
  items: SanitizedAudioTransactionItem[];
}

export function stripMimeParameters(rawMime: string): string {
  return String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function resolveSafeTimezone(rawTimezone?: string): string {
  const candidate = String(rawTimezone || '').trim();
  if (!candidate || candidate.length > 64) return DEFAULT_CLIENT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_CLIENT_TIMEZONE;
  }
}

/**
 * Menghasilkan stempel waktu ISO-8601 lengkap dengan offset zona waktu perangkat
 * (mis. `2026-12-30T14:25:00+07:00` untuk `Asia/Jakarta` atau `+08:00` untuk `Asia/Makassar`).
 */
export function formatNowInTimezone(timezone: string, now: Date = new Date()): string {
  const tz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour');
  const minute = pick('minute');
  const second = pick('second');

  // Hitung offset menit terhadap UTC dari komponen lokal vs epoch UTC
  const localAsUtcMs = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  const offsetMinutes = Math.round((localAsUtcMs - now.getTime()) / 60000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMinutes);
  const offH = String(Math.floor(absMin / 60)).padStart(2, '0');
  const offM = String(absMin % 60).padStart(2, '0');

  return `${year}-${month}-${day}T${hour}:${minute}:${second}${sign}${offH}:${offM}`;
}

export function validateAudioRequestInput(input: {
  mime_type?: unknown;
  base64_data?: unknown;
  audio_duration_ms?: unknown;
  client_timezone?: unknown;
}): AudioValidationResult {
  const normalizedClientMime = stripMimeParameters(String(input.mime_type || ''));
  const geminiMimeType = ALLOWED_AUDIO_MIME_TO_GEMINI[normalizedClientMime];
  if (!geminiMimeType) {
    return {
      ok: false,
      status: 400,
      code: 'ERR_UNSUPPORTED_AUDIO_MIME',
      message: `Format audio tidak didukung (${normalizedClientMime || 'kosong'}). Gunakan WebM, MP4/M4A, OGG, WAV, AAC, atau MP3.`,
    };
  }

  const base64Data = String(input.base64_data || '').trim();
  if (!base64Data) {
    return {
      ok: false,
      status: 400,
      code: 'ERR_VALIDATION',
      message: 'Data audio tidak ditemukan.',
    };
  }
  if (base64Data.length > MAX_AUDIO_BASE64_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: 'ERR_AUDIO_TOO_LARGE',
      message: `Ukuran rekaman suara melebihi batas maksimal (${MAX_AUDIO_BASE64_LENGTH.toLocaleString('id-ID')} karakter base64).`,
    };
  }

  let durationMs: number | null = null;
  if (input.audio_duration_ms !== undefined && input.audio_duration_ms !== null && input.audio_duration_ms !== '') {
    const parsedDuration = Number(input.audio_duration_ms);
    if (!Number.isFinite(parsedDuration) || parsedDuration <= 0 || parsedDuration > MAX_AUDIO_DURATION_MS) {
      return {
        ok: false,
        status: 400,
        code: 'ERR_AUDIO_DURATION_LIMIT',
        message: 'Durasi rekaman suara maksimal 45 detik.',
      };
    }
    durationMs = Math.round(parsedDuration);
  }

  const clientTimezone = resolveSafeTimezone(
    typeof input.client_timezone === 'string' ? input.client_timezone : undefined
  );

  return {
    ok: true,
    value: {
      base64Data,
      normalizedClientMime,
      geminiMimeType,
      durationMs,
      clientTimezone,
    },
  };
}

export function buildAudioSystemPrompt(params: {
  categories: AudioCategoryOption[];
  wallets: AudioWalletOption[];
  clientTimezone: string;
  nowLocalIso: string;
}): string {
  const catList = params.categories
    .slice(0, 60)
    .map((c) => `${c.key} (${c.label}, ${c.kind})`)
    .join('; ');
  const walList = params.wallets
    .slice(0, 30)
    .map((w) => `${w.id} => ${w.name}`)
    .join('; ');

  return [
    `Kamu adalah asisten pencatat transaksi suara keuangan keluarga Indonesia untuk aplikasi Sakuruma (mata uang IDR, zona waktu ${params.clientTimezone}).`,
    'Tugasmu: dengarkan rekaman suara pengguna berbahasa Indonesia (termasuk bahasa santai/slang nominal seperti "dua lima ribu", "gocap", "cepek", "150k", "setengah juta"), buat transkrip singkat yang rapi, lalu ekstrak 1 hingga maksimal 10 transaksi dalam JSON murni (tanpa markdown fence).',
    `Waktu lokal perangkat saat ini: ${params.nowLocalIso}. Gunakan waktu ini sebagai acuan untuk kata relatif seperti "tadi", "tadi pagi", "kemarin", atau "hari ini".`,
    'Aturan ketat:',
    '- Jika pengguna menyebutkan beberapa transaksi dalam satu rekaman, pisahkan masing-masing ke elemen terpisah di array "items" (maksimal 10 item).',
    '- Jika rekaman hanya berisi keheningan, gumaman, atau tidak menyebutkan transaksi bernominal, kembalikan "items": [].',
    '- Untuk tx_type "TRANSFER", isi "from_wallet_id" (dompet asal) dan "to_wallet_id" (dompet tujuan), lalu set "wallet_id": null.',
    '- Untuk tx_type "EXPENSE" atau "INCOME", isi "wallet_id", lalu set "from_wallet_id": null dan "to_wallet_id": null.',
    '- ID dompet ("wallet_id", "from_wallet_id", "to_wallet_id") dan "category_key" HANYA BOLEH diambil persis dari daftar pengguna di bawah ini. Jika tidak ada yang cocok atau tidak disebutkan, wajib kembalikan null (JANGAN mengarang ID atau key baru).',
    `Daftar category_key pengguna: [${catList || '(kosong — gunakan null)'}]`,
    `Daftar dompet pengguna (format id => nama): [${walList || '(kosong — gunakan null)'}]`,
    'Skema JSON wajib:',
    '{',
    '  "transcript": string (transkrip rapi ucapan pengguna dalam Bahasa Indonesia, maks 500 karakter),',
    '  "items": [',
    '    {',
    '      "tx_type": "EXPENSE" | "INCOME" | "TRANSFER",',
    '      "amount": integer positif IDR tanpa titik/koma (misal 25000),',
    `      "occurred_at": ISO-8601 string ber-offset zona waktu ${params.clientTimezone} (default ${params.nowLocalIso}),`,
    '      "merchant_or_note": string singkat & rapi maksimal 90 karakter,',
    '      "category_key": string dari daftar category_key pengguna atau null,',
    '      "wallet_id": string id dari daftar dompet pengguna atau null (khusus EXPENSE/INCOME),',
    '      "from_wallet_id": string id dari daftar dompet pengguna atau null (khusus TRANSFER),',
    '      "to_wallet_id": string id dari daftar dompet pengguna atau null (khusus TRANSFER),',
    '      "confidence": "HIGH" | "MEDIUM" | "LOW"',
    '    }',
    '  ]',
    '}',
  ].join('\n');
}

export function sanitizeAudioGeminiOutput(
  parsed: Record<string, unknown>,
  options: {
    categories: AudioCategoryOption[];
    wallets: AudioWalletOption[];
    nowLocalIso: string;
  }
): SanitizedAudioResult {
  const validCategoryKeys = new Set(
    options.categories.map((c) => String(c.key || '').trim()).filter(Boolean)
  );
  const validWalletIds = new Set(
    options.wallets.map((w) => String(w.id || '').trim()).filter(Boolean)
  );

  const pickCategoryKey = (val: unknown): string | null => {
    const key = String(val || '').trim();
    return key && validCategoryKeys.has(key) ? key : null;
  };

  const pickWalletId = (val: unknown): string | null => {
    const id = String(val || '').trim();
    return id && validWalletIds.has(id) ? id : null;
  };

  const transcript = String(parsed.transcript || '').trim().slice(0, 500);
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

  const items: SanitizedAudioTransactionItem[] = [];
  for (const entry of rawItems) {
    if (items.length >= MAX_AUDIO_ITEMS) break;
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;

    const amount = Math.round(Number(row.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const rawType = String(row.tx_type || 'EXPENSE').toUpperCase();
    const tx_type: 'EXPENSE' | 'INCOME' | 'TRANSFER' =
      rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';

    const rawOccurredAt = String(row.occurred_at || '').trim();
    const occurred_at =
      rawOccurredAt && !Number.isNaN(Date.parse(rawOccurredAt))
        ? rawOccurredAt
        : options.nowLocalIso;

    const merchant_or_note =
      String(row.merchant_or_note || 'Transaksi Suara').trim().slice(0, 90) || 'Transaksi Suara';

    const category_key = pickCategoryKey(row.category_key ?? row.suggested_category_key);

    let wallet_id: string | null = null;
    let from_wallet_id: string | null = null;
    let to_wallet_id: string | null = null;

    if (tx_type === 'TRANSFER') {
      from_wallet_id = pickWalletId(row.from_wallet_id);
      const rawTo = pickWalletId(row.to_wallet_id);
      to_wallet_id = rawTo && rawTo !== from_wallet_id ? rawTo : null;
    } else {
      wallet_id = pickWalletId(row.wallet_id);
    }

    const confRaw = String(row.confidence || 'MEDIUM').toUpperCase();
    const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
      confRaw === 'HIGH' || confRaw === 'LOW' ? confRaw : 'MEDIUM';

    items.push({
      tx_type,
      amount,
      occurred_at,
      merchant_or_note,
      category_key,
      wallet_id,
      from_wallet_id,
      to_wallet_id,
      confidence,
    });
  }

  return { transcript, items };
}
