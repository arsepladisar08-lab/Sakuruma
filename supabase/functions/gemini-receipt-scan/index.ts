// Supabase Edge Function: gemini-receipt-scan
// Memindai foto struk belanja, tangkapan layar transfer/QRIS, atau teks notifikasi bank Indonesia
// memakai Gemini 2.5 Flash (server-side secret, ZERO Google OAuth restricted scope / ZERO CASA).
//
// Secret wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   GEMINI_API_KEY (ambil gratis/bayar sesuai kuota di Google AI Studio)
//
// Deploy:
//   npx supabase functions deploy gemini-receipt-scan --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { getCorsHeaders, jsonResp } from '../_shared/crypto.ts';

interface ScanRequestBody {
  mode?: 'IMAGE' | 'TEXT';
  mime_type?: string;
  base64_data?: string;
  raw_text?: string;
  categories?: Array<{ key: string; label: string; kind: string }>;
  wallets?: Array<{ id: string; name: string }>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(req) });
  if (req.method !== 'POST') {
    return jsonResp({ ok: false, code: 'ERR_METHOD', message: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) {
    return jsonResp({ ok: false, code: 'FORBIDDEN', message: 'Sesi login diperlukan.' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: userRes, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userRes?.user) {
    return jsonResp({ ok: false, code: 'FORBIDDEN', message: 'Token sesi tidak valid.' }, 401);
  }

  if (!geminiKey) {
    return jsonResp(
      {
        ok: false,
        code: 'GEMINI_NOT_CONFIGURED',
        message: 'GEMINI_API_KEY belum dikonfigurasi di Supabase Edge Function Secrets.',
      },
      503
    );
  }

  let body: ScanRequestBody = {};
  try {
    body = (await req.json()) as ScanRequestBody;
  } catch {
    return jsonResp({ ok: false, code: 'ERR_BAD_JSON', message: 'Payload JSON tidak valid.' }, 400);
  }

  const mode = body.mode === 'TEXT' ? 'TEXT' : 'IMAGE';
  const catList = (body.categories || [])
    .slice(0, 40)
    .map((c) => `${c.key} (${c.label}, ${c.kind})`)
    .join('; ');
  const walList = (body.wallets || [])
    .slice(0, 20)
    .map((w) => w.name)
    .join(', ');

  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 19) + '+07:00';

  const systemPrompt = [
    'Kamu adalah ekstraktor transaksi keuangan keluarga Indonesia untuk aplikasi Sakuruma (mata uang IDR, zona waktu Asia/Jakarta).',
    'Tugasmu: baca struk belanja, tangkapan layar transfer/QRIS, atau teks notifikasi bank/e-wallet dan kembalikan JSON murni (tanpa markdown fence).',
    'Skema JSON wajib:',
    '{',
    '  "tx_type": "EXPENSE" | "INCOME" | "TRANSFER",',
    '  "amount": integer (nominal total dalam Rupiah tanpa titik/koma, misal 45000),',
    '  "occurred_at": ISO-8601 string dengan +07:00 (jika tanggal tidak terlihat, gunakan waktu sekarang: ' + nowWib + '),',
    '  "merchant_or_note": string singkat & rapi maksimal 80 karakter (nama toko/merchant/tujuan + ringkas barang utama jika ada),',
    '  "suggested_category_key": salah satu key kategori yang paling cocok dari daftar berikut: [' + (catList || 'belanja_bulanan, makan_minum, tagihan_rumah, transportasi, kesehatan, pendidikan_anak, hiburan, gaji_bulanan, spending_lainnya') + '],',
    '  "suggested_wallet_name": nama bank/e-wallet/dompet yang terdeteksi (utamakan cocokkan dengan: [' + (walList || 'Kas Bersama, Dompet Pribadi, BCA, Mandiri, GoPay, QRIS') + ']),',
    '  "confidence": "HIGH" | "MEDIUM" | "LOW"',
    '}',
  ].join('\n');

  const parts: Array<Record<string, unknown>> = [{ text: systemPrompt }];

  if (mode === 'IMAGE') {
    const b64 = String(body.base64_data || '').trim();
    const mime = String(body.mime_type || 'image/jpeg').trim();
    if (!b64) {
      return jsonResp({ ok: false, code: 'ERR_VALIDATION', message: 'Gambar struk tidak ditemukan.' }, 400);
    }
    if (b64.length > 6_000_000) {
      return jsonResp({ ok: false, code: 'ERR_TOO_LARGE', message: 'Ukuran gambar terlalu besar.' }, 400);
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
      return jsonResp({ ok: false, code: 'ERR_VALIDATION', message: 'Teks notifikasi bank kosong.' }, 400);
    }
    parts.push({ text: `Teks notifikasi transaksi:\n${rawText}\n\nEkstrak ke format JSON.` });
  }

  try {
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const gResp = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    const gJson = (await gResp.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };

    if (!gResp.ok) {
      return jsonResp(
        {
          ok: false,
          code: 'GEMINI_UPSTREAM_ERROR',
          message: gJson.error?.message || `Gemini API error (${gResp.status})`,
        },
        502
      );
    }

    const rawOut = gJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const cleanedOut = rawOut.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleanedOut) as Record<string, unknown>;

    const rawType = String(parsed.tx_type || 'EXPENSE').toUpperCase();
    const tx_type = rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';
    const amount = Math.max(0, Math.round(Number(parsed.amount || 0)));
    const occurred_at = String(parsed.occurred_at || nowWib).trim() || nowWib;
    const merchant_or_note = String(parsed.merchant_or_note || 'Transaksi Struk').trim().slice(0, 90);
    const suggested_category_key = String(parsed.suggested_category_key || (tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya')).trim();
    const suggested_wallet_name = String(parsed.suggested_wallet_name || '').trim().slice(0, 60);
    const confRaw = String(parsed.confidence || 'MEDIUM').toUpperCase();
    const confidence = confRaw === 'HIGH' || confRaw === 'LOW' ? confRaw : 'MEDIUM';

    return jsonResp({
      ok: true,
      data: {
        tx_type,
        amount,
        occurred_at,
        merchant_or_note,
        suggested_category_key,
        suggested_wallet_name,
        confidence,
      },
    });
  } catch (err) {
    return jsonResp(
      {
        ok: false,
        code: 'GEMINI_PARSE_ERROR',
        message: err instanceof Error ? err.message : 'Gagal memproses respons Gemini AI.',
      },
      500
    );
  }
});
