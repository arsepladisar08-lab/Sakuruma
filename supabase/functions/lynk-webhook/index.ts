// Supabase Edge Function: lynk-webhook
// Otomatisasi aktivasi akses berbayar (LIFETIME_SERUMAH) Sakuruma berdasarkan email pembelian Lynk.id.
//
// Secret wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   LYNK_WEBHOOK_SECRET   (Merchant Key / Secret dari Dashboard Lynk.id -> Integrations -> Webhook)
//   SUPABASE_URL          (otomatis tersedia di Supabase)
//   SUPABASE_SERVICE_ROLE_KEY (otomatis tersedia di Supabase)
//
// Deploy:
//   npx supabase functions deploy lynk-webhook --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200 });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const webhookSecret = (Deno.env.get('LYNK_WEBHOOK_SECRET') || '').trim();

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ ok: false, error: 'Supabase env not configured' }, 500);
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const eventName = String(payload.event || '').trim();
  const data = (payload.data || {}) as Record<string, unknown>;
  const messageData = (data.message_data || data) as Record<string, unknown>;
  const totals = (messageData.totals || {}) as Record<string, unknown>;
  const customer = (messageData.customer || {}) as Record<string, unknown>;

  const refId = String(messageData.refId || data.refId || '').trim();
  const messageId = String(data.message_id || payload.message_id || '').trim();
  const grandTotal = String(totals.grandTotal ?? totals.totalPrice ?? '').trim();
  const buyerEmail = String(customer.email || messageData.email || '').trim().toLowerCase();
  const buyerName = String(customer.name || '').trim();

  // Verifikasi signature Lynk.id jika LYNK_WEBHOOK_SECRET diisi:
  // Formula standar Lynk.id: SHA256(grandTotal + refId + message_id + merchantKey)
  if (webhookSecret) {
    const incomingSig = (req.headers.get('x-lynk-signature') || '').trim().toLowerCase();
    const expectedSig = (await sha256Hex(`${grandTotal}${refId}${messageId}${webhookSecret}`)).toLowerCase();
    const headerSecretMatch = (req.headers.get('x-webhook-secret') || '').trim() === webhookSecret;
    if (!headerSecretMatch && (!incomingSig || incomingSig !== expectedSig)) {
      return jsonResponse({ ok: false, error: 'Invalid Lynk.id webhook signature' }, 401);
    }
  }

  // Hanya proses event pembayaran berhasil
  if (eventName && eventName !== 'payment.received') {
    return jsonResponse({ ok: true, ignored: true, event: eventName });
  }

  if (!buyerEmail || !buyerEmail.includes('@')) {
    return jsonResponse({ ok: false, error: 'Buyer email missing in webhook payload' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey);

  // 1. Catat transaksi ke pending_email_licenses (idempoten via lynk_ref_id)
  const { error: upsertErr } = await admin.from('pending_email_licenses').upsert(
    {
      buyer_email: buyerEmail,
      buyer_name: buyerName || null,
      lynk_ref_id: refId || `lynk_${Date.now()}`,
      license_tier: 'LIFETIME_SERUMAH',
      amount_idr: Number(grandTotal) || 0,
      status: 'PENDING',
      raw_event: payload,
    },
    { onConflict: 'lynk_ref_id' }
  );

  if (upsertErr) {
    return jsonResponse({ ok: false, error: `DB upsert error: ${upsertErr.message}` }, 500);
  }

  // 2. Cek apakah user dengan email tersebut sudah punya akun Sakuruma -> aktifkan langsung!
  const { data: rpcRes, error: rpcErr } = await admin.rpc('activate_lifetime_license_by_email', {
    p_email: buyerEmail,
    p_tier: 'LIFETIME_SERUMAH',
    p_ref_id: refId || null,
  });

  if (rpcErr) {
    return jsonResponse({
      ok: true,
      queued_for_signup: true,
      buyer_email: buyerEmail,
      note: 'Tercatat di pending_email_licenses; akan otomatis aktif saat user mendaftar.',
    });
  }

  return jsonResponse({
    ok: true,
    buyer_email: buyerEmail,
    lynk_ref_id: refId,
    activation: rpcRes,
  });
});
