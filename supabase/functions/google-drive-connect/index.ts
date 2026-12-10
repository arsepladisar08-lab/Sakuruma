// Supabase Edge Function: google-drive-connect
// Jalur 1-klik Google Drive (scope non-restricted: https://www.googleapis.com/auth/drive.file)
// Env Secrets wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   GOOGLE_OAUTH_CLIENT_ID
//   GOOGLE_OAUTH_CLIENT_SECRET
//   GOOGLE_TOKEN_ENCRYPTION_KEY (min. 32 karakter acak)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  CORS_HEADERS,
  encryptSecret,
  exchangeGoogleAuthCode,
  jsonResp,
} from '../_shared/crypto.ts';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';

async function googleFetch(accessToken: string, url: string, init: RequestInit = {}) {
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!resp.ok) {
    const errObj = json.error as { message?: string } | undefined;
    throw new Error(errObj?.message || `Google API error (${resp.status})`);
  }
  return json;
}

async function createSakurumaDriveWorkspace(accessToken: string, familyName: string, ownerUserId: string) {
  // 1. Buat folder utama Sakuruma di Google Drive milik user
  const rootFolder = await googleFetch(accessToken, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    body: JSON.stringify({
      name: `Sakuruma — ${familyName}`,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const rootFolderId = String(rootFolder.id);

  // 2. Buat subfolder Struk
  const receiptFolder = await googleFetch(accessToken, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Struk Sakuruma',
      mimeType: 'application/vnd.google-apps.folder',
      parents: [rootFolderId],
    }),
  });
  const receiptFolderId = String(receiptFolder.id);

  // 3. Buat Spreadsheet dengan tab kanonik Sakuruma
  const sheetRes = await googleFetch(accessToken, 'https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: `Sakuruma Database — ${familyName}`, locale: 'id_ID', timeZone: 'Asia/Jakarta' },
      sheets: [
        { properties: { title: 'WALLETS' } },
        { properties: { title: 'TRANSACTIONS' } },
        { properties: { title: 'CATEGORIES' } },
        { properties: { title: 'BUDGETS' } },
        { properties: { title: 'GOALS' } },
        { properties: { title: 'AUDIT_LOG' } },
      ],
    }),
  });
  const spreadsheetId = String(sheetRes.spreadsheetId);

  // Pindahkan Spreadsheet ke dalam folder utama Sakuruma
  await googleFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${rootFolderId}&fields=id,parents`,
    { method: 'PATCH', body: JSON.stringify({}) }
  );

  // 4. Tulis header & data starter
  const nowIso = new Date().toISOString();
  await googleFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: 'WALLETS!A1:J3',
            values: [
              ['wallet_id', 'name', 'ownership_type', 'owner_user_id', 'currency', 'initial_balance', 'current_balance', 'status', 'created_at', 'updated_at'],
              ['w_shared_1', 'Kas Bersama', 'SHARED', ownerUserId, 'IDR', 0, 0, 'ACTIVE', nowIso, nowIso],
              ['w_personal_1', 'Dompet Pribadi', 'PERSONAL', ownerUserId, 'IDR', 0, 0, 'ACTIVE', nowIso, nowIso],
            ],
          },
          {
            range: 'TRANSACTIONS!A1:R1',
            values: [[
              'tx_id', 'idempotency_key', 'tx_type', 'wallet_id', 'to_wallet_id', 'goal_id',
              'category_key', 'amount', 'occurred_at', 'month_key', 'note',
              'receipt_file_id', 'receipt_url', 'created_by', 'created_by_name',
              'created_at', 'is_archived', 'archived_at',
            ]],
          },
          {
            range: 'CATEGORIES!A1:E12',
            values: [
              ['category_key', 'label', 'kind', 'ownership_scope', 'is_active'],
              ['makan', 'Makan & Minum', 'EXPENSE', 'SHARED', 'TRUE'],
              ['belanja_bulanan', 'Belanja Bulanan', 'EXPENSE', 'SHARED', 'TRUE'],
              ['tagihan', 'Tagihan & Utilitas', 'EXPENSE', 'SHARED', 'TRUE'],
              ['transport', 'Transportasi', 'EXPENSE', 'SHARED', 'TRUE'],
              ['kesehatan', 'Kesehatan', 'EXPENSE', 'SHARED', 'TRUE'],
              ['pendidikan', 'Pendidikan & Anak', 'EXPENSE', 'SHARED', 'TRUE'],
              ['hiburan', 'Hiburan & Jalan', 'EXPENSE', 'SHARED', 'TRUE'],
              ['lainnya', 'Lainnya', 'EXPENSE', 'SHARED', 'TRUE'],
              ['gaji', 'Gaji & Tunjangan', 'INCOME', 'SHARED', 'TRUE'],
              ['usaha', 'Usaha / Sampingan', 'INCOME', 'SHARED', 'TRUE'],
              ['hadiah', 'Bonus & Hadiah', 'INCOME', 'SHARED', 'TRUE'],
            ],
          },
          {
            range: 'BUDGETS!A1:C1',
            values: [['category_key', 'month_key', 'monthly_limit']],
          },
          {
            range: 'GOALS!A1:J1',
            values: [[
              'goal_id', 'title', 'target_amount', 'current_amount', 'default_wallet_id',
              'status', 'created_by', 'created_at', 'updated_at', 'target_date_hint',
            ]],
          },
          {
            range: 'AUDIT_LOG!A1:E1',
            values: [['timestamp', 'actor_id', 'action', 'target_id', 'detail']],
          },
        ],
      }),
    }
  );

  return { spreadsheetId, receiptFolderId };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonResp({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const clientId = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID') || '';
  const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET') || '';
  const encKey = Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY') || '';

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return jsonResp({ error: 'Unauthorized' }, 401);

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: userRes, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userRes?.user) return jsonResp({ error: 'Sesi Supabase tidak valid.' }, 401);
  const uid = userRes.user.id;

  const { data: prof } = await admin
    .from('profiles')
    .select('family_id, family_role, platform_role, families(name)')
    .eq('id', uid)
    .single();

  if (!prof?.family_id) return jsonResp({ error: 'Akun belum terhubung ke rumah keluarga.' }, 400);
  if (prof.family_role !== 'KEPALA_KELUARGA' && prof.platform_role !== 'SUPER_ADMIN') {
    return jsonResp({ error: 'Hanya Kepala Keluarga yang dapat menghubungkan Google Drive.' }, 403);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return jsonResp({ error: 'Payload JSON tidak valid.' }, 400);
  }

  const action = String(body.action || '');

  if (action === 'start') {
    if (!clientId) return jsonResp({ error: 'GOOGLE_OAUTH_CLIENT_ID belum dikonfigurasi di Supabase Secrets.' }, 500);
    const redirectUri = String(body.redirect_uri || '').trim();
    if (!redirectUri) return jsonResp({ error: 'redirect_uri wajib diisi.' }, 400);
    const migrateFlag = body.migrate_from_trial ? '1' : '0';
    const state = btoa(JSON.stringify({ fam: prof.family_id, mig: migrateFlag, ts: Date.now() }));
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', DRIVE_SCOPE);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('state', state);
    return jsonResp({ auth_url: authUrl.toString() });
  }

  if (action === 'complete') {
    if (!clientId || !clientSecret || !encKey) {
      return jsonResp({ error: 'Secrets OAuth Google / kunci enkripsi belum lengkap di Supabase.' }, 500);
    }
    const code = String(body.code || '').trim();
    const redirectUri = String(body.redirect_uri || '').trim();
    const migrateFromTrial = Boolean(body.migrate_from_trial);
    if (!code || !redirectUri) return jsonResp({ error: 'Parameter code & redirect_uri wajib diisi.' }, 400);

    try {
      const tokens = await exchangeGoogleAuthCode({ code, redirectUri, clientId, clientSecret });
      if (!tokens.refresh_token) {
        return jsonResp({ error: 'Google tidak mengembalikan refresh_token. Ulangi izin persetujuan.' }, 400);
      }

      // Ambil email Google dari userinfo
      let googleEmail = userRes.user.email || '';
      try {
        const ui = await googleFetch(tokens.access_token, 'https://www.googleapis.com/oauth2/v3/userinfo');
        if (ui.email) googleEmail = String(ui.email);
      } catch {
        // fallback ke email Supabase
      }

      const famObj = Array.isArray(prof.families) ? prof.families[0] : prof.families;
      const familyName = String((famObj as { name?: string } | null)?.name || 'Keluarga Sakuruma');
      const { spreadsheetId, receiptFolderId } = await createSakurumaDriveWorkspace(
        tokens.access_token,
        familyName,
        uid
      );

      // Opsional: migrasikan transaksi uji coba yang aktif ke tab TRANSACTIONS Spreadsheet baru
      let migratedCount = 0;
      if (migrateFromTrial) {
        const { data: trialTxs } = await admin
          .from('trial_transactions')
          .select('*')
          .eq('family_id', prof.family_id)
          .eq('is_archived', false)
          .order('occurred_at', { ascending: true });

        if (trialTxs && trialTxs.length > 0) {
          const rows = trialTxs.map((t) => [
            t.id,
            t.idempotency_key || t.id,
            t.tx_type,
            'w_shared_1',
            t.tx_type === 'TRANSFER' ? 'w_personal_1' : '',
            '',
            t.category_key || 'lainnya',
            Number(t.amount || 0),
            t.occurred_at,
            t.month_key || String(t.occurred_at || '').slice(0, 7),
            t.note || '',
            '',
            '',
            t.user_id,
            t.created_by_name || 'Anggota',
            t.created_at,
            'FALSE',
            '',
          ]);
          await googleFetch(
            tokens.access_token,
            `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/TRANSACTIONS!A2:append?valueInputOption=USER_ENTERED`,
            { method: 'POST', body: JSON.stringify({ values: rows }) }
          );
          migratedCount = rows.length;
        }
      }

      const { cipherB64, ivB64 } = await encryptSecret(tokens.refresh_token, encKey);
      const { error: upsertErr } = await admin.from('family_google_connections').upsert({
        family_id: prof.family_id,
        connected_by: uid,
        google_email: googleEmail,
        encrypted_refresh_token: cipherB64,
        token_iv: ivB64,
        spreadsheet_id: spreadsheetId,
        receipt_folder_id: receiptFolderId,
        scopes: tokens.scope || DRIVE_SCOPE,
        updated_at: new Date().toISOString(),
      });
      if (upsertErr) throw new Error(upsertErr.message);

      await admin
        .from('families')
        .update({
          storage_mode: 'BYO_OAUTH_DRIVE',
          spreadsheet_id: spreadsheetId,
          receipt_folder_id: receiptFolderId,
        })
        .eq('id', prof.family_id);

      return jsonResp({
        ok: true,
        spreadsheet_id: spreadsheetId,
        receipt_folder_id: receiptFolderId,
        google_email: googleEmail,
        migrated_transactions: migratedCount,
      });
    } catch (e) {
      return jsonResp({ error: e instanceof Error ? e.message : 'Gagal menghubungkan Google Drive.' }, 500);
    }
  }

  if (action === 'disconnect') {
    await admin.from('family_google_connections').delete().eq('family_id', prof.family_id);
    await admin.from('families').update({ storage_mode: 'TRIAL' }).eq('id', prof.family_id);
    return jsonResp({ ok: true, storage_mode: 'TRIAL' });
  }

  return jsonResp({ error: 'Action tidak dikenali.' }, 400);
});
