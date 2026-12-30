import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  VOICE_AUDIO_BITS_PER_SECOND,
  VOICE_MAX_DURATION_MS,
  VOICE_NOISE_CALIBRATION_MS,
  VOICE_NOISE_FLOOR_MAX,
  VOICE_SILENCE_STOP_MS,
  createNoiseSilenceTracker,
  pickSupportedAudioMimeType,
} from './voiceAudioRecorder.ts';
import { validateVoiceAudioApiPayload } from './geminiVoiceParser.ts';
import {
  MAX_PENDING_VOICE_RECORDINGS,
  PENDING_VOICE_TTL_MS,
  prunePendingVoiceRecords,
} from './offlineIdbStore.ts';

const ROOT = process.cwd();

test('Tahap 4B: pickSupportedAudioMimeType mengikuti urutan webm/opus -> mp4 -> ogg dan bitrate 32 kbps / maks 45 detik', () => {
  assert.equal(VOICE_AUDIO_BITS_PER_SECOND, 32_000);
  assert.equal(VOICE_MAX_DURATION_MS, 45_000);
  assert.equal(VOICE_NOISE_CALIBRATION_MS, 400);
  assert.equal(VOICE_SILENCE_STOP_MS, 2_000);

  assert.equal(
    pickSupportedAudioMimeType((m) => m === 'audio/webm;codecs=opus' || m === 'audio/mp4'),
    'audio/webm;codecs=opus'
  );
  assert.equal(
    pickSupportedAudioMimeType((m) => m === 'audio/mp4' || m === 'audio/ogg;codecs=opus'),
    'audio/mp4'
  );
  assert.equal(
    pickSupportedAudioMimeType((m) => m === 'audio/ogg;codecs=opus'),
    'audio/ogg;codecs=opus'
  );
  assert.equal(pickSupportedAudioMimeType(() => false), '');
});

test('Tahap 4B: kalibrasi noise 400 ms membatasi batas atas noiseFloor meski pengguna langsung bicara, lalu auto-stop setelah hening ~2 detik', () => {
  const t0 = 10_000;
  const tracker = createNoiseSilenceTracker(t0);

  // Simulasi pengguna langsung bicara keras selama 400 ms pertama (RMS 0.35)
  tracker.step(0.35, t0 + 100);
  tracker.step(0.32, t0 + 250);
  const afterCal = tracker.step(0.30, t0 + 420);
  assert.equal(afterCal.calibrating, false);
  assert.ok(
    afterCal.noiseFloor <= VOICE_NOISE_FLOOR_MAX,
    `noiseFloor (${afterCal.noiseFloor}) harus dibatasi <= ${VOICE_NOISE_FLOOR_MAX}`
  );
  assert.equal(afterCal.shouldAutoStop, false);

  // Pengguna berbicara pada t0 + 900
  const speaking = tracker.step(0.28, t0 + 900);
  assert.equal(speaking.isSpeaking, true);
  assert.equal(speaking.shouldAutoStop, false);

  // Hening 1,2 detik -> belum berhenti
  const shortSilence = tracker.step(0.01, t0 + 2100);
  assert.equal(shortSilence.shouldAutoStop, false);

  // Hening >= 2 detik setelah ucapan terakhir (t0 + 900 + 2050 = t0 + 2950) -> auto-stop
  const longSilence = tracker.step(0.01, t0 + 2950);
  assert.equal(longSilence.shouldAutoStop, true);
  assert.equal(longSilence.reason, 'silence');

  // Batas durasi maksimal 45 detik -> auto-stop
  const trackerMax = createNoiseSilenceTracker(t0);
  const atLimit = trackerMax.step(0.2, t0 + VOICE_MAX_DURATION_MS);
  assert.equal(atLimit.shouldAutoStop, true);
  assert.equal(atLimit.reason, 'max_duration');
});

test('Tahap 4B: validateVoiceAudioApiPayload mewajibkan api_version "2", mode "AUDIO", dan data.items[]', () => {
  // Respons Edge Function lama (tanpa api_version "2" dan mode "AUDIO") harus ditolak eksplisit & retryable
  const legacyResp = validateVoiceAudioApiPayload({
    ok: true,
    data: { tx_type: 'EXPENSE', amount: 25000, merchant_or_note: 'Kopi' },
  });
  assert.equal(legacyResp.ok, false);
  assert.equal(legacyResp.code, 'ERR_BACKEND_OUTDATED');
  assert.equal(legacyResp.retryable, true);

  // Respons v2 valid dengan EXPENSE (dompet null) + TRANSFER (asal & tujuan) + kuota
  const validResp = validateVoiceAudioApiPayload({
    ok: true,
    api_version: '2',
    mode: 'AUDIO',
    data: {
      transcript: 'Beli kopi 25 ribu lalu transfer 100 ribu dari BCA ke GoPay',
      items: [
        {
          tx_type: 'EXPENSE',
          amount: 25000,
          occurred_at: '2026-12-30T19:00:00+07:00',
          merchant_or_note: 'Beli kopi',
          category_key: 'makan_minum',
          wallet_id: null,
          from_wallet_id: null,
          to_wallet_id: null,
          confidence: 'HIGH',
        },
        {
          tx_type: 'TRANSFER',
          amount: 100000,
          occurred_at: '2026-12-30T19:00:00+07:00',
          merchant_or_note: 'Transfer BCA ke GoPay',
          category_key: null,
          wallet_id: null,
          from_wallet_id: 'w-bca',
          to_wallet_id: 'w-gopay',
          confidence: 'HIGH',
        },
      ],
    },
    quota: { used: 2, limit: 30, remaining: 28, usage_date: '2026-12-30' },
  });

  assert.equal(validResp.ok, true);
  assert.equal(validResp.items?.length, 2);
  assert.equal(validResp.items?.[0].wallet_id, null);
  assert.equal(validResp.items?.[1].from_wallet_id, 'w-bca');
  assert.equal(validResp.items?.[1].to_wallet_id, 'w-gopay');
  assert.equal(validResp.quota?.remaining, 28);
});

test('Tahap 4B: IndexedDB pending_voice_audio membatasi maks 3 rekaman, TTL 24 jam, dan dibersihkan saat logout', () => {
  assert.equal(MAX_PENDING_VOICE_RECORDINGS, 3);
  assert.equal(PENDING_VOICE_TTL_MS, 24 * 60 * 60 * 1000);

  const now = 1_700_000_000_000;
  const rows = [
    { id: 'expired', createdAt: now - 90_000_000, expiresAt: now - 1000, mimeType: 'audio/webm', durationMs: 3000, base64Data: 'AAA' },
    { id: 'r1', createdAt: now - 40_000, expiresAt: now + PENDING_VOICE_TTL_MS, mimeType: 'audio/webm', durationMs: 3000, base64Data: 'AAA' },
    { id: 'r2', createdAt: now - 30_000, expiresAt: now + PENDING_VOICE_TTL_MS, mimeType: 'audio/webm', durationMs: 4000, base64Data: 'BBB' },
    { id: 'r3', createdAt: now - 20_000, expiresAt: now + PENDING_VOICE_TTL_MS, mimeType: 'audio/mp4', durationMs: 5000, base64Data: 'CCC' },
    { id: 'r4', createdAt: now - 10_000, expiresAt: now + PENDING_VOICE_TTL_MS, mimeType: 'audio/webm', durationMs: 6000, base64Data: 'DDD' },
  ];

  const pruned = prunePendingVoiceRecords(rows, now);
  assert.equal(pruned.length, 3);
  assert.deepEqual(pruned.map((r) => r.id), ['r4', 'r3', 'r2']);

  const idbSrc = fs.readFileSync(path.join(ROOT, 'src/lib/offlineIdbStore.ts'), 'utf8');
  assert.match(idbSrc, /PENDING_VOICE_STORE/);
  assert.match(idbSrc, /clearAllOfflineIdbData[\s\S]*PENDING_VOICE_STORE/);
});

test('Tahap 4B: QuickEntryFloatingBar, privacy.html, versi 3.2.0, dan SW v9 memenuhi seluruh kontrak', () => {
  const barSrc = fs.readFileSync(path.join(ROOT, 'src/components/tx/QuickEntryFloatingBar.tsx'), 'utf8');
  assert.match(barSrc, /MediaRecorder/);
  assert.match(barSrc, /parseVoiceAudioWithGemini/);
  assert.match(barSrc, /voice-recording-panel/);
  assert.match(barSrc, /voice-record-cancel/);
  assert.match(barSrc, /voice-record-finish/);
  assert.match(barSrc, /voice-preview-cards/);
  assert.match(barSrc, /voice-save-all/);
  assert.match(barSrc, /Simpan Semua/);
  assert.match(barSrc, /voice-quota-remaining/);
  assert.match(barSrc, /voice-privacy-note/);
  assert.match(barSrc, /pending-voice-retry-list/);
  assert.match(barSrc, /Kirim Ulang/);
  assert.match(barSrc, /VOICE_TASTE_MAX_TRIES/);
  assert.match(barSrc, /from_wallet_id/);
  assert.match(barSrc, /to_wallet_id/);

  const privacyHtml = fs.readFileSync(path.join(ROOT, 'public/privacy.html'), 'utf8');
  assert.match(privacyHtml, /Catat Suara AI/);
  assert.match(privacyHtml, /rekaman suara/i);
  assert.match(privacyHtml, /IndexedDB/);
  assert.match(privacyHtml, /24 jam/);
  assert.match(privacyHtml, /Google Gemini API/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string };
  const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/version.json'), 'utf8')) as { version: string };
  const appVer = fs.readFileSync(path.join(ROOT, 'src/lib/appVersion.ts'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');

  assert.equal(pkg.version, '3.2.0');
  assert.equal(ver.version, '3.2.0');
  assert.match(appVer, /CURRENT_APP_VERSION\s*=\s*'3\.2\.0'/);
  assert.match(sw, /sakuruma-shell-v9/);
  assert.match(sw, /\/sakuruma-login-hero\.webp/);
});
