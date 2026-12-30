// Supabase Edge Function: gemini-receipt-scan
// Memindai foto struk belanja, tangkapan layar transfer/QRIS, teks notifikasi bank Indonesia,
// atau rekaman suara transaksi (mode AUDIO) memakai Gemini API
// (default gemini-3.5-flash-lite via env GEMINI_MODEL / GEMINI_AUDIO_MODEL, ZERO Google OAuth restricted scope / ZERO CASA).
//
// Secret wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   GEMINI_API_KEY     (ambil gratis/bayar sesuai kuota di Google AI Studio)
//   GEMINI_MODEL       (opsional untuk IMAGE/TEXT, default: gemini-3.5-flash-lite)
//   GEMINI_AUDIO_MODEL (opsional untuk AUDIO, default: gemini-3.5-flash-lite)
//
// Deploy:
//   npx supabase functions deploy gemini-receipt-scan --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { getCorsHeaders, jsonResp } from '../_shared/crypto.ts';
import {
  DEFAULT_GEMINI_AUDIO_MODEL,
  buildAudioSystemPrompt,
  formatNowInTimezone,
  sanitizeAudioGeminiOutput,
  validateAudioRequestInput,
} from './audioHelper.ts';

interface ScanRequestBody {
  mode?: 'IMAGE' | 'TEXT' | 'AUDIO';
  mime_type?: string;
  base64_data?: string;
  audio_duration_ms?: number;
  client_timezone?: string;
  raw_text?: string;
  categories?: Array<{ key: string; label: string; kind: string }>;
  wallets?: Array<{ id: string; name: string }>;
}

const FREE_DAILY_SCAN_LIMIT = Math.max(1, Number(Deno.env.get('FREE_DAILY_SCAN_LIMIT') || '5') || 5);
const LIFETIME_DAILY_SCAN_LIMIT = Math.max(
  FREE_DAILY_SCAN_LIMIT,
  Number(Deno.env.get('LIFETIME_DAILY_SCAN_LIMIT') || '30') || 30
);
const LIFETIME_GRACE_PERIOD_DAYS = Math.max(
  0,
  Number(Deno.env.get('LIFETIME_GRACE_PERIOD_DAYS') || '30') || 30
);
const LIFETIME_RESTRICTION_START_AT =
  (Deno.env.get('LIFETIME_RESTRICTION_START_AT') || '2026-12-25T00:00:00+07:00').trim() ||
  '2026-12-25T00:00:00+07:00';

interface ScanQuotaInfo {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  usage_date: string;
  license_tier?: string;
  effective_tier?: string;
  in_grace_period?: boolean;
  grace_ends_at?: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(req) });
  if (req.method !== 'POST') {
    return jsonResp({ ok: false, code: 'ERR_METHOD', message: 'Method not allowed' }, 405, req);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) {
    return jsonResp({ ok: false, code: 'FORBIDDEN', message: 'Sesi login diperlukan.' }, 401, req);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: userRes, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userRes?.user) {
    return jsonResp({ ok: false, code: 'FORBIDDEN', message: 'Token sesi tidak valid.' }, 401, req);
  }

  if (!geminiKey) {
    return jsonResp(
      {
        ok: false,
        code: 'GEMINI_NOT_CONFIGURED',
        message: 'GEMINI_API_KEY belum dikonfigurasi di Supabase Edge Function Secrets.',
      },
      503,
      req
    );
  }

  let body: ScanRequestBody = {};
  try {
    body = (await req.json()) as ScanRequestBody;
  } catch {
    return jsonResp({ ok: false, code: 'ERR_BAD_JSON', message: 'Payload JSON tidak valid.' }, 400, req);
  }

  const mode: 'IMAGE' | 'TEXT' | 'AUDIO' =
    body.mode === 'AUDIO' ? 'AUDIO' : body.mode === 'TEXT' ? 'TEXT' : 'IMAGE';
  const categories = Array.isArray(body.categories) ? body.categories : [];
  const wallets = Array.isArray(body.wallets) ? body.wallets : [];

  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 19) + '+07:00';
  let nowAudioLocalIso = nowWib;
  const parts: Array<Record<string, unknown>> = [];

  if (mode === 'AUDIO') {
    const validatedAudio = validateAudioRequestInput({
      mime_type: body.mime_type,
      base64_data: body.base64_data,
      audio_duration_ms: body.audio_duration_ms,
      client_timezone: body.client_timezone,
    });
    if (!validatedAudio.ok) {
      return jsonResp(
        {
          ok: false,
          code: validatedAudio.code,
          message: validatedAudio.message,
        },
        validatedAudio.status,
        req
      );
    }

    nowAudioLocalIso = formatNowInTimezone(validatedAudio.value.clientTimezone);
    const audioPrompt = buildAudioSystemPrompt({
      categories,
      wallets,
      clientTimezone: validatedAudio.value.clientTimezone,
      nowLocalIso: nowAudioLocalIso,
    });

    parts.push({ text: audioPrompt });
    parts.push({
      inlineData: {
        mimeType: validatedAudio.value.geminiMimeType,
        data: validatedAudio.value.base64Data,
      },
    });
    parts.push({ text: 'Transkripsikan rekaman suara ini lalu ekstrak seluruh transaksi ke format JSON.' });
  } else {
    const catList = categories
      .slice(0, 40)
      .map((c) => `${c.key} (${c.label}, ${c.kind})`)
      .join('; ');
    const walList = wallets
      .slice(0, 20)
      .map((w) => w.name)
      .join(', ');

    const systemPrompt = [
      'Kamu adalah ekstraktor transaksi keuangan keluarga Indonesia untuk aplikasi Sakuruma (mata uang IDR, zona waktu Asia/Jakarta).',
      'Tugasmu: baca struk belanja (termasuk foto yang miring, terbalik 90/180 derajat, kusut, atau pencahayaan redup/gelap), tangkapan layar transfer/QRIS, atau teks notifikasi bank/e-wallet dan kembalikan JSON murni (tanpa markdown fence).',
      'Panduan khusus foto miring/gelap: luruskan bacaan secara mental sebelum membaca angka, perhatikan ribuan (titik/koma di Indonesia: 45.000 = 45000), dan utamakan angka TOTAL / GRAND TOTAL akhir yang dibayar.',
      'Skema JSON wajib:',
      '{',
      '  "tx_type": "EXPENSE" | "INCOME" | "TRANSFER",',
      '  "amount": integer (nominal total akhir dalam Rupiah tanpa titik/koma, misal 45000),',
      '  "occurred_at": ISO-8601 string dengan +07:00 (jika tanggal tidak terlihat, gunakan waktu sekarang: ' + nowWib + '),',
      '  "merchant_or_note": string singkat & rapi maksimal 80 karakter (nama toko/merchant/tujuan + ringkas barang utama jika ada),',
      '  "suggested_category_key": salah satu key kategori yang paling cocok dari daftar berikut: [' + (catList || 'belanja_bulanan, makan_minum, tagihan_rumah, transportasi, kesehatan, pendidikan_anak, hiburan, gaji_bulanan, spending_lainnya') + '],',
      '  "suggested_wallet_name": nama bank/e-wallet/dompet yang terdeteksi (utamakan cocokkan dengan: [' + (walList || 'Kas Bersama, Dompet Pribadi, BCA, Mandiri, GoPay, QRIS') + ']),',
      '  "receipt_tag": "GARANSI" (jika struk elektronik/perabot/servis bergaransi) | "RESEP" (jika struk apotek/klinik/rumah sakit/obat resep) | null,',
      '  "items": array opsional berisi rincian baris barang jika struk memiliki >= 2 barang berbeda (maksimal 15 item): [{ "name": string <= 60 char, "amount": integer IDR subtotal baris setelah diskon, "suggested_category_key": key kategori paling cocok dari daftar di atas }],',
      '  "confidence": "HIGH" | "MEDIUM" | "LOW"',
      '}',
    ].join('\n');

    parts.push({ text: systemPrompt });

    if (mode === 'IMAGE') {
      const b64 = String(body.base64_data || '').trim();
      const mime = String(body.mime_type || 'image/jpeg').trim();
      if (!b64) {
        return jsonResp({ ok: false, code: 'ERR_VALIDATION', message: 'Gambar struk tidak ditemukan.' }, 400, req);
      }
      if (b64.length > 6_000_000) {
        return jsonResp({ ok: false, code: 'ERR_TOO_LARGE', message: 'Ukuran gambar terlalu besar.' }, 400, req);
      }
      parts.push({
        inlineData: {
          mimeType: mime,
          data: b64,
        },
      });
      parts.push({ text: 'Ekstrak data transaksi dari gambar struk / bukti transfer ini dalam format JSON.' });
    } else {
      const rawText = String(body.raw_text || '').trim().slice(0, 4000);
      if (!rawText) {
        return jsonResp({ ok: false, code: 'ERR_VALIDATION', message: 'Teks notifikasi bank kosong.' }, 400, req);
      }
      parts.push({ text: `Teks notifikasi transaksi:\n${rawText}\n\nEkstrak ke format JSON.` });
    }
  }

  // Tegakkan kuota harian berbasis lisensi & masa transisi di sisi server (fail-closed, atomik WIB):
  // - Sakuruma Dasar (FREE): 5 scan/hari
  // - Sakuruma Serumah Lifetime & Masa Transisi (30 hari dari max(families.created_at, LIFETIME_RESTRICTION_START_AT)): 30 scan/hari
  let quotaRes = await admin.rpc('resolve_and_consume_receipt_scan_quota', {
    p_user_id: userRes.user.id,
    p_free_limit: FREE_DAILY_SCAN_LIMIT,
    p_lifetime_limit: LIFETIME_DAILY_SCAN_LIMIT,
    p_grace_days: LIFETIME_GRACE_PERIOD_DAYS,
    p_restriction_start_at: LIFETIME_RESTRICTION_START_AT,
  });

  // Fallback kompatibel sementara jika SQL v3.1.6 belum sempat dijalankan
  if (quotaRes.error && /resolve_and_consume_receipt_scan_quota/i.test(quotaRes.error.message || '')) {
    quotaRes = await admin.rpc('resolve_and_consume_receipt_scan_quota', {
      p_user_id: userRes.user.id,
      p_free_limit: FREE_DAILY_SCAN_LIMIT,
      p_lifetime_limit: LIFETIME_DAILY_SCAN_LIMIT,
      p_grace_days: LIFETIME_GRACE_PERIOD_DAYS,
    });
  }
  if (quotaRes.error && /resolve_and_consume_receipt_scan_quota/i.test(quotaRes.error.message || '')) {
    quotaRes = await admin.rpc('consume_receipt_scan_quota', {
      p_user_id: userRes.user.id,
      p_daily_limit: FREE_DAILY_SCAN_LIMIT,
    });
  }

  const { data: quotaRaw, error: quotaErr } = quotaRes;

  if (quotaErr || !quotaRaw || typeof quotaRaw !== 'object') {
    return jsonResp(
      {
        ok: false,
        code: 'ERR_QUOTA_BACKEND_UNAVAILABLE',
        message: 'Layanan pengecekan kuota scan harian sedang tidak tersedia. Pastikan migrasi v3.1.5 sudah dijalankan.',
      },
      503,
      req
    );
  }

  const quota = quotaRaw as ScanQuotaInfo;
  if (!quota.allowed) {
    const isFreeTier = !quota.effective_tier || quota.effective_tier === 'FREE';
    const upgradeHint = isFreeTier
      ? ` Aktifkan Sakuruma Serumah Lifetime untuk mendapatkan hingga ${LIFETIME_DAILY_SCAN_LIMIT} scan AI/hari — pencatatan manual tetap gratis selamanya.`
      : ' Anda tetap bisa mencatat transaksi secara manual atau memakai parser teks lokal.';
    return jsonResp(
      {
        ok: false,
        code: 'ERR_SCAN_QUOTA_EXCEEDED',
        message: `Batas ${quota.limit || FREE_DAILY_SCAN_LIMIT} scan struk AI hari ini sudah tercapai.${upgradeHint} Kuota direset besok pukul 00.00 WIB.`,
        quota: {
          used: quota.used,
          limit: quota.limit,
          remaining: 0,
          usage_date: quota.usage_date,
          effective_tier: quota.effective_tier || 'FREE',
          in_grace_period: Boolean(quota.in_grace_period),
          grace_ends_at: quota.grace_ends_at ?? null,
        },
      },
      429,
      req
    );
  }

  const refundQuotaBestEffort = async () => {
    try {
      await admin.rpc('refund_receipt_scan_quota', {
        p_user_id: userRes.user.id,
        p_usage_date: quota.usage_date,
      });
    } catch {
      // Abaikan kegagalan refund agar respons error utama tetap terkirim rapi
    }
  };

  try {
    const geminiModel =
      mode === 'AUDIO'
        ? (Deno.env.get('GEMINI_AUDIO_MODEL') || DEFAULT_GEMINI_AUDIO_MODEL).trim() || DEFAULT_GEMINI_AUDIO_MODEL
        : (Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const gResp = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    const gJson = (await gResp.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };

    if (!gResp.ok) {
      await refundQuotaBestEffort();
      return jsonResp(
        {
          ok: false,
          code: 'GEMINI_UPSTREAM_ERROR',
          message: gJson.error?.message || `Gemini API error (${gResp.status})`,
        },
        502,
        req
      );
    }

    const rawOut = gJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const cleanedOut = rawOut.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleanedOut) as Record<string, unknown>;

    if (mode === 'AUDIO') {
      const sanitizedAudio = sanitizeAudioGeminiOutput(parsed, {
        categories,
        wallets,
        nowLocalIso: nowAudioLocalIso,
      });

      return jsonResp(
        {
          ok: true,
          api_version: '2',
          mode: 'AUDIO',
          data: sanitizedAudio,
          quota: {
            used: quota.used,
            limit: quota.limit,
            remaining: quota.remaining,
            usage_date: quota.usage_date,
          },
        },
        200,
        req
      );
    }

    const rawType = String(parsed.tx_type || 'EXPENSE').toUpperCase();
    const tx_type = rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';
    const amount = Math.max(0, Math.round(Number(parsed.amount || 0)));
    const occurred_at = String(parsed.occurred_at || nowWib).trim() || nowWib;
    const merchant_or_note = String(parsed.merchant_or_note || 'Transaksi Struk').trim().slice(0, 90);
    const suggested_category_key = String(parsed.suggested_category_key || (tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya')).trim();
    const suggested_wallet_name = String(parsed.suggested_wallet_name || '').trim().slice(0, 60);
    const confRaw = String(parsed.confidence || 'MEDIUM').toUpperCase();
    const confidence = confRaw === 'HIGH' || confRaw === 'LOW' ? confRaw : 'MEDIUM';
    const rawTag = String(parsed.receipt_tag || '').toUpperCase();
    const receipt_tag = rawTag === 'GARANSI' || rawTag === 'RESEP' ? rawTag : null;
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items = rawItems
      .slice(0, 15)
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null;
        const row = entry as Record<string, unknown>;
        const name = String(row.name || '').trim().slice(0, 65);
        const itemAmount = Math.max(0, Math.round(Number(row.amount || 0)));
        if (!name || itemAmount <= 0) return null;
        return {
          name,
          amount: itemAmount,
          suggested_category_key: String(row.suggested_category_key || suggested_category_key).trim(),
        };
      })
      .filter((x): x is { name: string; amount: number; suggested_category_key: string } => Boolean(x));

    return jsonResp(
      {
        ok: true,
        data: {
          tx_type,
          amount,
          occurred_at,
          merchant_or_note,
          suggested_category_key,
          suggested_wallet_name,
          confidence,
          receipt_tag,
          items,
        },
        quota: {
          used: quota.used,
          limit: quota.limit,
          remaining: quota.remaining,
          usage_date: quota.usage_date,
        },
      },
      200,
      req
    );
  } catch (err) {
    await refundQuotaBestEffort();
    return jsonResp(
      {
        ok: false,
        code: 'GEMINI_PARSE_ERROR',
        message: err instanceof Error ? err.message : 'Gagal memproses respons Gemini AI.',
      },
      500,
      req
    );
  }
});
