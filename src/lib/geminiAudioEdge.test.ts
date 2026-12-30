import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GEMINI_AUDIO_MODEL,
  MAX_AUDIO_BASE64_LENGTH,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_ITEMS,
  buildAudioSystemPrompt,
  formatNowInTimezone,
  resolveSafeTimezone,
  sanitizeAudioGeminiOutput,
  stripMimeParameters,
  validateAudioRequestInput,
} from '../../supabase/functions/gemini-receipt-scan/audioHelper.ts';

const ROOT = process.cwd();

test('stripMimeParameters membuang ;codecs=... dan menormalkan huruf kecil', () => {
  assert.equal(stripMimeParameters('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(stripMimeParameters('AUDIO/MP4; codecs="mp4a.40.2"'), 'audio/mp4');
  assert.equal(stripMimeParameters(' audio/ogg ; codecs=opus '), 'audio/ogg');
  assert.equal(stripMimeParameters(''), '');
});

test('validateAudioRequestInput menerima audio/webm;codecs=opus dan memetakan audio/mp4 ke audio/m4a untuk Gemini', () => {
  const webmRes = validateAudioRequestInput({
    mime_type: 'audio/webm;codecs=opus',
    base64_data: 'UklGRiQAAABXQVZF',
    audio_duration_ms: 12_500,
    client_timezone: 'Asia/Makassar',
  });
  assert.equal(webmRes.ok, true);
  if (webmRes.ok) {
    assert.equal(webmRes.value.normalizedClientMime, 'audio/webm');
    assert.equal(webmRes.value.geminiMimeType, 'audio/webm');
    assert.equal(webmRes.value.durationMs, 12_500);
    assert.equal(webmRes.value.clientTimezone, 'Asia/Makassar');
  }

  const mp4Res = validateAudioRequestInput({
    mime_type: 'audio/mp4;codecs=mp4a.40.2',
    base64_data: 'AAAAIGZ0eXBpc29t',
    audio_duration_ms: MAX_AUDIO_DURATION_MS,
    client_timezone: 'Asia/Jayapura',
  });
  assert.equal(mp4Res.ok, true);
  if (mp4Res.ok) {
    assert.equal(mp4Res.value.normalizedClientMime, 'audio/mp4');
    assert.equal(mp4Res.value.geminiMimeType, 'audio/m4a');
    assert.equal(mp4Res.value.durationMs, 45_000);
    assert.equal(mp4Res.value.clientTimezone, 'Asia/Jayapura');
  }
});

test('validateAudioRequestInput menolak MIME tidak didukung, audio > 45 detik, dan base64 > 2.000.000 karakter', () => {
  const badMime = validateAudioRequestInput({
    mime_type: 'video/mp4;codecs=avc1',
    base64_data: 'AAAA',
  });
  assert.equal(badMime.ok, false);
  if (!badMime.ok) assert.equal(badMime.code, 'ERR_UNSUPPORTED_AUDIO_MIME');

  const emptyAudio = validateAudioRequestInput({
    mime_type: 'audio/webm;codecs=opus',
    base64_data: '   ',
  });
  assert.equal(emptyAudio.ok, false);
  if (!emptyAudio.ok) assert.equal(emptyAudio.code, 'ERR_VALIDATION');

  const tooLarge = validateAudioRequestInput({
    mime_type: 'audio/webm',
    base64_data: 'A'.repeat(MAX_AUDIO_BASE64_LENGTH + 1),
  });
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) assert.equal(tooLarge.code, 'ERR_AUDIO_TOO_LARGE');

  const tooLong = validateAudioRequestInput({
    mime_type: 'audio/webm',
    base64_data: 'AAAA',
    audio_duration_ms: MAX_AUDIO_DURATION_MS + 1,
  });
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.code, 'ERR_AUDIO_DURATION_LIMIT');

  const zeroDuration = validateAudioRequestInput({
    mime_type: 'audio/webm',
    base64_data: 'AAAA',
    audio_duration_ms: 0,
  });
  assert.equal(zeroDuration.ok, false);
  if (!zeroDuration.ok) assert.equal(zeroDuration.code, 'ERR_AUDIO_DURATION_LIMIT');
});

test('resolveSafeTimezone dan formatNowInTimezone menghasilkan offset lokal sesuai zona waktu perangkat', () => {
  const fixedUtc = new Date('2026-12-30T05:00:00.000Z');
  assert.equal(resolveSafeTimezone('Asia/Jakarta'), 'Asia/Jakarta');
  assert.equal(resolveSafeTimezone('Invalid/Zone'), 'Asia/Jakarta');
  assert.equal(formatNowInTimezone('Asia/Jakarta', fixedUtc), '2026-12-30T12:00:00+07:00');
  assert.equal(formatNowInTimezone('Asia/Makassar', fixedUtc), '2026-12-30T13:00:00+08:00');
  assert.equal(formatNowInTimezone('Asia/Jayapura', fixedUtc), '2026-12-30T14:00:00+09:00');
});

test('sanitizeAudioGeminiOutput membatasi maksimal 10 item, menegakkan ID dari daftar pengguna (null jika tidak cocok), dan memisahkan from_wallet_id/to_wallet_id untuk TRANSFER', () => {
  const categories = [
    { key: 'makan_minum', label: 'Makan & Minum', kind: 'EXPENSE' },
    { key: 'gaji_bulanan', label: 'Gaji', kind: 'INCOME' },
  ];
  const wallets = [
    { id: 'w-bca', name: 'BCA' },
    { id: 'w-gopay', name: 'GoPay' },
  ];
  const nowLocalIso = '2026-12-30T13:00:00+08:00';

  const rawItems = [
    // Valid EXPENSE dengan ID valid
    {
      tx_type: 'EXPENSE',
      amount: 25000,
      occurred_at: '2026-12-30T12:45:00+08:00',
      merchant_or_note: 'Beli kopi susu',
      category_key: 'makan_minum',
      wallet_id: 'w-gopay',
      from_wallet_id: 'w-bca', // harus dibersihkan jadi null karena bukan TRANSFER
      to_wallet_id: 'w-gopay',
      confidence: 'HIGH',
    },
    // Valid TRANSFER dengan from_wallet_id dan to_wallet_id valid
    {
      tx_type: 'TRANSFER',
      amount: 500000,
      occurred_at: 'not-a-date',
      merchant_or_note: 'Top up GoPay dari BCA',
      category_key: 'kategori_halusinasi', // harus jadi null
      wallet_id: 'w-bca', // harus jadi null karena TRANSFER
      from_wallet_id: 'w-bca',
      to_wallet_id: 'w-gopay',
      confidence: 'HIGH',
    },
    // TRANSFER dengan dompet asal/tujuan tidak ada di daftar -> null
    {
      tx_type: 'TRANSFER',
      amount: 100000,
      merchant_or_note: 'Transfer ke Mandiri',
      from_wallet_id: 'w-bca',
      to_wallet_id: 'w-mandiri-halusinasi',
    },
    // TRANSFER ke dompet yang sama -> to_wallet_id harus null
    {
      tx_type: 'TRANSFER',
      amount: 50000,
      merchant_or_note: 'Transfer sama',
      from_wallet_id: 'w-bca',
      to_wallet_id: 'w-bca',
    },
    // Nominal 0 harus dibuang
    {
      tx_type: 'EXPENSE',
      amount: 0,
      merchant_or_note: 'Harus dibuang',
    },
    // Tambah 9 item lagi sehingga total valid > 10 untuk menguji batas maksimal 10
    ...Array.from({ length: 9 }, (_, i) => ({
      tx_type: 'EXPENSE',
      amount: 10000 + i * 1000,
      merchant_or_note: `Item ${i + 1}`,
      category_key: 'tidak_ada',
      wallet_id: 'dompet_halusinasi',
    })),
  ];

  const sanitized = sanitizeAudioGeminiOutput(
    {
      transcript: 'Tadi beli kopi dua lima ribu pakai GoPay lalu top up lima ratus ribu dari BCA ke GoPay',
      items: rawItems,
    },
    { categories, wallets, nowLocalIso }
  );

  assert.equal(sanitized.items.length, MAX_AUDIO_ITEMS);
  assert.equal(sanitized.items[0].tx_type, 'EXPENSE');
  assert.equal(sanitized.items[0].wallet_id, 'w-gopay');
  assert.equal(sanitized.items[0].from_wallet_id, null);
  assert.equal(sanitized.items[0].to_wallet_id, null);
  assert.equal(sanitized.items[0].category_key, 'makan_minum');

  assert.equal(sanitized.items[1].tx_type, 'TRANSFER');
  assert.equal(sanitized.items[1].occurred_at, nowLocalIso);
  assert.equal(sanitized.items[1].wallet_id, null);
  assert.equal(sanitized.items[1].from_wallet_id, 'w-bca');
  assert.equal(sanitized.items[1].to_wallet_id, 'w-gopay');
  assert.equal(sanitized.items[1].category_key, null);

  assert.equal(sanitized.items[2].from_wallet_id, 'w-bca');
  assert.equal(sanitized.items[2].to_wallet_id, null);

  assert.equal(sanitized.items[3].from_wallet_id, 'w-bca');
  assert.equal(sanitized.items[3].to_wallet_id, null);

  assert.equal(sanitized.items[4].wallet_id, null);
  assert.equal(sanitized.items[4].category_key, null);
});

test('buildAudioSystemPrompt menyertakan zona waktu perangkat, daftar ID dompet, dan batas 10 item', () => {
  const prompt = buildAudioSystemPrompt({
    categories: [{ key: 'makan_minum', label: 'Makan & Minum', kind: 'EXPENSE' }],
    wallets: [{ id: 'w-1', name: 'BCA' }],
    clientTimezone: 'Asia/Makassar',
    nowLocalIso: '2026-12-30T14:00:00+08:00',
  });
  assert.match(prompt, /Asia\/Makassar/);
  assert.match(prompt, /w-1 => BCA/);
  assert.match(prompt, /from_wallet_id/);
  assert.match(prompt, /to_wallet_id/);
  assert.match(prompt, /maksimal 10/i);
});

test('Edge Function gemini-receipt-scan: mode AUDIO memakai GEMINI_AUDIO_MODEL, validasi sebelum kuota, tidak melog/menyimpan audio, dan mode IMAGE/TEXT tetap utuh', () => {
  const fnPath = path.join(ROOT, 'supabase/functions/gemini-receipt-scan/index.ts');
  const fnSrc = fs.readFileSync(fnPath, 'utf8');

  assert.equal(DEFAULT_GEMINI_AUDIO_MODEL, 'gemini-3.5-flash-lite');
  assert.match(fnSrc, /Deno\.env\.get\('GEMINI_AUDIO_MODEL'\)/);
  assert.match(fnSrc, /Deno\.env\.get\('GEMINI_MODEL'\)/);
  assert.match(fnSrc, /admin\.auth\.getUser\(jwt\)/);
  assert.match(fnSrc, /resolve_and_consume_receipt_scan_quota/);
  assert.match(fnSrc, /refund_receipt_scan_quota/);

  // Pastikan validasi input audio terjadi sebelum konsumsi kuota harian
  const validatePos = fnSrc.indexOf('validateAudioRequestInput');
  const quotaPos = fnSrc.indexOf('resolve_and_consume_receipt_scan_quota');
  assert.ok(validatePos > 0 && quotaPos > validatePos, 'Validasi audio harus dijalankan sebelum konsumsi kuota');

  // Pastikan audio tidak pernah dilog atau disimpan ke storage/DB
  assert.doesNotMatch(fnSrc, /console\.(log|info|warn|error|debug)/, 'Edge Function tidak boleh melog payload/audio');
  assert.doesNotMatch(fnSrc, /\.storage\./, 'Audio tidak boleh disimpan ke Supabase Storage');

  // Pastikan kompatibilitas mode IMAGE dan TEXT tetap utuh
  assert.match(fnSrc, /suggested_category_key/);
  assert.match(fnSrc, /suggested_wallet_name/);
  assert.match(fnSrc, /receipt_tag/);
  assert.doesNotMatch(fnSrc, /gemini-2\.5/i);
  assert.doesNotMatch(fnSrc, /temperature\s*:/);
});
