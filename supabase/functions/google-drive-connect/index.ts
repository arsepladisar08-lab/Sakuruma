// Supabase Edge Function: google-drive-connect
// Jalur 1-klik Google Drive (scope non-restricted: https://www.googleapis.com/auth/drive.file)
// Env Secrets wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   GOOGLE_OAUTH_CLIENT_ID
//   GOOGLE_OAUTH_CLIENT_SECRET
//   GOOGLE_TOKEN_ENCRYPTION_KEY (min. 32 karakter acak)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  CORS_HEADERS,
  getCorsHeaders,
  applyCorsHeaders,
  encryptSecret,
  exchangeGoogleAuthCode,
  jsonResp,
  signOAuthState,
  verifyOAuthState,
} from '../_shared/crypto.ts';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';

interface TrialMigrationSeed {
  wallets: unknown[][];
  categories: unknown[][];
  budgets: unknown[][];
  goals: unknown[][];
  transactions: unknown[][];
}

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

async function createSakurumaDriveWorkspace(
  accessToken: string,
  familyName: string,
  ownerUserId: string,
  seed?: TrialMigrationSeed | null
) {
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

  // 4. Tulis header & data starter (atau data hasil migrasi Trial yang utuh beserta saldo dompet)
  const nowIso = new Date().toISOString();
  const walletHeader = [
    'wallet_id', 'name', 'ownership_type', 'owner_user_id', 'currency',
    'initial_balance', 'current_balance', 'status', 'created_at', 'updated_at',
  ];
  const walletRows =
    seed && seed.wallets.length > 0
      ? [walletHeader, ...seed.wallets]
      : [
          walletHeader,
          ['w_shared_1', 'Kas Bersama', 'SHARED', ownerUserId, 'IDR', 0, 0, 'ACTIVE', nowIso, nowIso],
          ['w_personal_1', 'Dompet Pribadi', 'PERSONAL', ownerUserId, 'IDR', 0, 0, 'ACTIVE', nowIso, nowIso],
        ];

  const txHeader = [
    'tx_id', 'idempotency_key', 'tx_type', 'wallet_id', 'to_wallet_id', 'goal_id',
    'category_key', 'amount', 'occurred_at', 'month_key', 'note',
    'receipt_file_id', 'receipt_url', 'created_by', 'created_by_name',
    'created_at', 'is_archived', 'archived_at',
  ];
  const txRows = seed && seed.transactions.length > 0 ? [txHeader, ...seed.transactions] : [txHeader];

  const catHeader = ['category_key', 'label', 'kind', 'ownership_scope', 'is_active'];
  const catRows =
    seed && seed.categories.length > 0
      ? [catHeader, ...seed.categories]
      : [
          catHeader,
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
        ];

  const budgetHeader = ['category_key', 'month_key', 'monthly_limit'];
  const budgetRows = seed && seed.budgets.length > 0 ? [budgetHeader, ...seed.budgets] : [budgetHeader];

  const goalHeader = [
    'goal_id', 'title', 'target_amount', 'current_amount', 'default_wallet_id',
    'status', 'created_by', 'created_at', 'updated_at', 'target_date_hint',
  ];
  const goalRows = seed && seed.goals.length > 0 ? [goalHeader, ...seed.goals] : [goalHeader];

  await googleFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: `WALLETS!A1:J${walletRows.length}`, values: walletRows },
          { range: `TRANSACTIONS!A1:R${txRows.length}`, values: txRows },
          { range: `CATEGORIES!A1:E${catRows.length}`, values: catRows },
          { range: `BUDGETS!A1:C${budgetRows.length}`, values: budgetRows },
          { range: `GOALS!A1:J${goalRows.length}`, values: goalRows },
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

async function handleDriveConnect(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(req) });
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
    .select('family_id, family_role, platform_role, families(name, license_tier)')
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

  // Validasi Premium di sisi server (Supabase) untuk koneksi Google Drive 1-klik.
  // Pengguna lama yang sudah memiliki spreadsheet_id terhubung tetap dilindungi agar bisa reconnect/refresh token.
  if (action === 'start' || action === 'complete') {
    const famRow = Array.isArray(prof.families) ? prof.families[0] : prof.families;
    const licenseTier = String((famRow as { license_tier?: string } | null)?.license_tier || 'FREE_TRIAL').toUpperCase();
    const isLifetimeOrAdmin = licenseTier === 'LIFETIME_SERUMAH' || prof.platform_role === 'SUPER_ADMIN';
    if (!isLifetimeOrAdmin) {
      const { data: legacyConn } = await admin
        .from('family_google_connections')
        .select('spreadsheet_id')
        .eq('family_id', prof.family_id)
        .maybeSingle();
      if (!legacyConn?.spreadsheet_id) {
        return jsonResp(
          {
            error:
              'Koneksi Google Drive otomatis 1-klik tersedia untuk pemegang Lisensi Sakuruma Lifetime. Anda tetap dapat memakai pencatatan gratis atau menyambungkan Google Sheets manual (BYO GAS).',
            code: 'LIFETIME_REQUIRED',
          },
          403,
          req
        );
      }
    }
  }

  if (action === 'start') {
    if (!clientId || !encKey) {
      return jsonResp(
        { error: 'GOOGLE_OAUTH_CLIENT_ID / GOOGLE_TOKEN_ENCRYPTION_KEY belum dikonfigurasi di Supabase Secrets.' },
        500
      );
    }
    const redirectUri = String(body.redirect_uri || '').trim();
    if (!redirectUri) return jsonResp({ error: 'redirect_uri wajib diisi.' }, 400);
    const migrateFlag = body.migrate_from_trial ? '1' : '0';
    const state = await signOAuthState(
      { fam: prof.family_id, uid, mig: migrateFlag, ts: Date.now() },
      encKey
    );
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', DRIVE_SCOPE);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('include_granted_scopes', 'true');
    authUrl.searchParams.set('state', state);
    return jsonResp({ auth_url: authUrl.toString() });
  }

  if (action === 'complete') {
    if (!clientId || !clientSecret || !encKey) {
      return jsonResp({ error: 'Secrets OAuth Google / kunci enkripsi belum lengkap di Supabase.' }, 500);
    }
    const code = String(body.code || '').trim();
    const redirectUri = String(body.redirect_uri || '').trim();
    const stateRaw = String(body.state || '').trim();
    let migrateFromTrial = Boolean(body.migrate_from_trial);
    if (!code || !redirectUri) return jsonResp({ error: 'Parameter code & redirect_uri wajib diisi.' }, 400);

    // Verifikasi tanda tangan HMAC state untuk mencegah CSRF
    if (stateRaw) {
      const verified = await verifyOAuthState<{ fam?: string; uid?: string; mig?: string; ts?: number }>(
        stateRaw,
        encKey
      );
      if (!verified || verified.fam !== prof.family_id || verified.uid !== uid) {
        return jsonResp(
          { error: 'Token keamanan OAuth (state) tidak valid atau kedaluwarsa. Ulangi proses hubungkan Google Drive.' },
          400
        );
      }
      migrateFromTrial = verified.mig !== '0';
    }

    try {
      const tokens = await exchangeGoogleAuthCode({ code, redirectUri, clientId, clientSecret });

      // Ambil email Google dari userinfo
      let googleEmail = userRes.user.email || '';
      try {
        const ui = await googleFetch(tokens.access_token, 'https://www.googleapis.com/oauth2/v3/userinfo');
        if (ui.email) googleEmail = String(ui.email);
      } catch {
        // fallback ke email Supabase
      }

      // Kumpulkan seluruh data Mode Uji Coba (dompet + saldo riil, kategori, anggaran, target, transaksi aktif)
      let seed: TrialMigrationSeed | null = null;
      let migratedCount = 0;
      if (migrateFromTrial) {
        const [wRes, cRes, bRes, gRes, tRes] = await Promise.all([
          admin.from('trial_wallets').select('*').eq('family_id', prof.family_id).order('created_at', { ascending: true }),
          admin.from('trial_categories').select('*').eq('family_id', prof.family_id).order('created_at', { ascending: true }),
          admin.from('trial_budgets').select('*').eq('family_id', prof.family_id),
          admin.from('trial_goals').select('*').eq('family_id', prof.family_id).order('created_at', { ascending: true }),
          admin
            .from('trial_transactions')
            .select('*')
            .eq('family_id', prof.family_id)
            .eq('is_archived', false)
            .order('occurred_at', { ascending: true }),
        ]);

        const trialWallets = wRes.data || [];
        const fallbackWalletId = trialWallets[0]?.id || 'w_shared_1';

        const walletRows = trialWallets.map((w) => [
          w.id,
          w.name || 'Dompet',
          w.ownership_type === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
          w.owner_user_id || uid,
          w.currency || 'IDR',
          Number(w.initial_balance || 0),
          Number(w.current_balance || 0),
          w.status || 'ACTIVE',
          w.created_at || new Date().toISOString(),
          w.updated_at || new Date().toISOString(),
        ]);

        const catRows = (cRes.data || []).map((c) => [
          c.category_key,
          c.label,
          c.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
          c.ownership_scope === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
          c.is_active === false ? 'FALSE' : 'TRUE',
        ]);

        const budgetRows = (bRes.data || []).map((b) => [
          b.category_key,
          b.month_key,
          Number(b.monthly_limit || 0),
        ]);

        const goalRows = (gRes.data || []).map((g) => [
          g.id,
          g.title,
          Number(g.target_amount || 0),
          Number(g.current_amount || 0),
          g.default_wallet_id || '',
          g.status || 'ACTIVE',
          g.created_by || uid,
          g.created_at || new Date().toISOString(),
          g.updated_at || new Date().toISOString(),
          g.target_date_hint || '',
        ]);

        const txRows = (tRes.data || []).map((t) => [
          t.id,
          t.idempotency_key || t.id,
          t.tx_type,
          t.wallet_id || fallbackWalletId,
          t.to_wallet_id || '',
          t.goal_id || '',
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

        seed = {
          wallets: walletRows,
          categories: catRows,
          budgets: budgetRows,
          goals: goalRows,
          transactions: txRows,
        };
        migratedCount = txRows.length;
      }

      const famObj = Array.isArray(prof.families) ? prof.families[0] : prof.families;
      const familyName = String((famObj as { name?: string } | null)?.name || 'Keluarga Sakuruma');

      // Smart Reconnect: pertahankan Spreadsheet & folder struk lama bila masih dapat diakses dengan token baru
      let spreadsheetId = '';
      let receiptFolderId = '';
      let reusedExistingWorkspace = false;
      const { data: existingConn } = await admin
        .from('family_google_connections')
        .select('spreadsheet_id, receipt_folder_id, encrypted_refresh_token, token_iv')
        .eq('family_id', prof.family_id)
        .maybeSingle();

      if (!tokens.refresh_token && !(existingConn?.encrypted_refresh_token && existingConn?.token_iv)) {
        return jsonResp(
          { error: 'Google tidak mengembalikan refresh_token. Silakan cabut akses Sakuruma di myaccount.google.com/permissions lalu ulangi hubungkan.' },
          400,
          req
        );
      }

      const candidateSsId = String(existingConn?.spreadsheet_id || '').trim();
      const candidateFolderId = String(existingConn?.receipt_folder_id || '').trim();
      if (candidateSsId) {
        try {
          const meta = await googleFetch(
            tokens.access_token,
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(candidateSsId)}?fields=id,trashed`
          );
          if (meta && meta.id && meta.trashed !== true) {
            spreadsheetId = candidateSsId;
            receiptFolderId = candidateFolderId;
            reusedExistingWorkspace = true;
          }
        } catch {
          // Spreadsheet lama tidak dapat diakses (misal pindah akun Google atau sudah dihapus) -> buat workspace baru
        }
      }

      if (!reusedExistingWorkspace) {
        const created = await createSakurumaDriveWorkspace(
          tokens.access_token,
          familyName,
          uid,
          seed
        );
        spreadsheetId = created.spreadsheetId;
        receiptFolderId = created.receiptFolderId;
      }

      const { cipherB64, ivB64 } = tokens.refresh_token
        ? await encryptSecret(tokens.refresh_token, encKey)
        : {
            cipherB64: String(existingConn?.encrypted_refresh_token || ''),
            ivB64: String(existingConn?.token_iv || ''),
          };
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

      const { error: famErr } = await admin
        .from('families')
        .update({
          storage_mode: 'BYO_OAUTH_DRIVE',
          spreadsheet_id: spreadsheetId,
          receipt_folder_id: receiptFolderId,
        })
        .eq('id', prof.family_id);
      if (famErr) throw new Error(famErr.message);

      return jsonResp({
        ok: true,
        spreadsheet_id: spreadsheetId,
        receipt_folder_id: receiptFolderId,
        google_email: googleEmail,
        migrated_transactions: reusedExistingWorkspace ? 0 : migratedCount,
        reused_existing_workspace: reusedExistingWorkspace,
      });
    } catch (e) {
      return jsonResp({ error: e instanceof Error ? e.message : 'Gagal menghubungkan Google Drive.' }, 500);
    }
  }

  if (action === 'disconnect') {
    const { error: delErr } = await admin
      .from('family_google_connections')
      .delete()
      .eq('family_id', prof.family_id);
    if (delErr) return jsonResp({ error: delErr.message }, 500);

    const { error: updErr } = await admin
      .from('families')
      .update({ storage_mode: 'TRIAL' })
      .eq('id', prof.family_id);
    if (updErr) return jsonResp({ error: updErr.message }, 500);

    return jsonResp({ ok: true, storage_mode: 'TRIAL' });
  }

  return jsonResp({ error: 'Action tidak dikenali.' }, 400, req);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  try {
    const resp = await handleDriveConnect(req);
    return applyCorsHeaders(resp, req);
  } catch (err) {
    return jsonResp(
      { error: err instanceof Error ? err.message : 'Terjadi kendala tak terduga pada google-drive-connect.' },
      500,
      req
    );
  }
});
