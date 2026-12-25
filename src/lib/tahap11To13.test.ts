import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  applyAutoContrastToRgba,
  computeAutoContrastParams,
  normalizeScannedLineItems,
} from './receiptEnhancer.ts';
import {
  detectReceiptTagFromText,
  ensureReceiptTagInNote,
  extractReceiptTags,
  matchesReceiptLabelFilter,
  stripReceiptTagsForDisplay,
  toggleReceiptTagInNote,
} from './receiptLabels.ts';
import {
  SNL_CARDS,
  SNL_KIDS_CARDS,
  createInitialSnlState,
  getPlayerLabelForDeck,
  getSnlDeckCards,
  resolveSnakesLaddersTurn,
} from './snakesLadders.ts';
import { buildPrintableMonthlyReportHtml } from './monthlyReportPrint.ts';
import {
  buildGoogleSpreadsheetUrl,
  buildKotakAmanahCsv,
  buildKotakAmanahJson,
  buildKotakAmanahPdfHtml,
  type KotakAmanahBundle,
} from './kotakAmanah.ts';
import {
  DEFAULT_PRIVACY_FEATURE_TOGGLES,
  loadPrivacyFeatureToggles,
  savePrivacyFeatureToggles,
} from './featureToggles.ts';
import {
  STARTER_KITS,
  buildStarterKitShareText,
  getStarterKitById,
} from './starterKits.ts';
import {
  computeRealHabitSummary,
  formatFamiliesHelpedSentence,
} from './habitAchievements.ts';

// ---------------------------------------------------------------------------
// TAHAP 11.1 — Scan tahan foto gelap/miring + pecah per item ke kategori
// ---------------------------------------------------------------------------
test('TAHAP 11.1: auto-contrast mendeteksi dan mencerahkan foto struk gelap', () => {
  // Simulasikan 16 piksel gelap & berkontras rendah (luminance ~30-55)
  const darkPixels = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < 16; i++) {
    const val = 30 + (i % 4) * 8;
    darkPixels[i * 4] = val;
    darkPixels[i * 4 + 1] = val;
    darkPixels[i * 4 + 2] = val;
    darkPixels[i * 4 + 3] = 255;
  }

  const params = computeAutoContrastParams(darkPixels);
  assert.equal(params.needsEnhancement, true);
  assert.ok(params.meanLum < 75);
  assert.ok(params.gamma < 1);

  applyAutoContrastToRgba(darkPixels, params);
  // Piksel paling terang dari blok gelap kini teregang ke atas (lebih terbaca)
  const maxAfter = Math.max(...Array.from(darkPixels).filter((_, idx) => idx % 4 === 0));
  assert.ok(maxAfter >= 200, `Expected stretched brightness >= 200, got ${maxAfter}`);
});

test('TAHAP 11.1: normalizeScannedLineItems memvalidasi kategori dan menambahkan baris pajak jika ada selisih', () => {
  const validKeys = ['belanja_dapur', 'kesehatan', 'spending_lainnya'];
  const items = normalizeScannedLineItems(
    [
      { name: 'Beras 5kg', amount: 75000, suggested_category_key: 'belanja_dapur' },
      { name: 'Vitamin Anak', amount: 45000, suggested_category_key: 'kesehatan' },
      { name: 'Barang Tanpa Harga', amount: 0, suggested_category_key: 'belanja_dapur' },
      { name: 'Snack', amount: 15000, suggested_category_key: 'kategori_tidak_ada' },
    ],
    145000,
    'spending_lainnya',
    validKeys
  );

  assert.equal(items.length, 4); // 3 valid items + 1 baris pajak/pembulatan 10.000
  assert.equal(items[0].suggested_category_key, 'belanja_dapur');
  assert.equal(items[1].suggested_category_key, 'kesehatan');
  assert.equal(items[2].suggested_category_key, 'spending_lainnya');
  assert.equal(items[3].amount, 10000);
  const sum = items.reduce((acc, it) => acc + it.amount, 0);
  assert.equal(sum, 145000);
});

// ---------------------------------------------------------------------------
// TAHAP 11.2 — Label struk garansi / resep dan pencariannya
// ---------------------------------------------------------------------------
test('TAHAP 11.2: toggle, ekstrak, bersihkan, dan cari label struk GARANSI & RESEP secara idempoten', () => {
  let note = 'Beli blender Philips';
  note = toggleReceiptTagInNote(note, 'GARANSI');
  assert.equal(note, 'Beli blender Philips [#garansi]');
  assert.deepEqual(extractReceiptTags(note), ['GARANSI']);
  assert.equal(stripReceiptTagsForDisplay(note), 'Beli blender Philips');
  assert.equal(matchesReceiptLabelFilter(note, 'GARANSI'), true);
  assert.equal(matchesReceiptLabelFilter(note, 'RESEP'), false);

  // ensureReceiptTagInNote idempoten
  const ensured = ensureReceiptTagInNote(note, 'GARANSI');
  assert.equal(ensured, note);

  // Toggle lagi menghapus tag dengan bersih
  const removed = toggleReceiptTagInNote(note, 'GARANSI');
  assert.equal(removed, 'Beli blender Philips');
  assert.deepEqual(extractReceiptTags(removed), []);

  // Deteksi resep medis otomatis dari teks apotek
  assert.equal(detectReceiptTagFromText('Apotek Kimia Farma - Obat demam'), 'RESEP');
  assert.equal(matchesReceiptLabelFilter('Tebus resep dokter di Apotek K-24', 'RESEP'), true);
});

// ---------------------------------------------------------------------------
// TAHAP 11.3 & 11.4 — Ular tangga bergantian, dek Pasutri & Anak, mute, PIN keluar
// ---------------------------------------------------------------------------
test('TAHAP 11.3: Ular Tangga bergantian giliran dan menyediakan Dek Pasutri serta Dek Anak terpisah', () => {
  const s0 = createInitialSnlState();
  assert.equal(s0.turn, 'suami');
  const r1 = resolveSnakesLaddersTurn(s0, 3);
  assert.equal(r1.actor, 'suami');
  assert.equal(r1.nextState.turn, 'istri');
  const r2 = resolveSnakesLaddersTurn(r1.nextState, 2);
  assert.equal(r2.actor, 'istri');
  assert.equal(r2.nextState.turn, 'suami');

  assert.ok(SNL_KIDS_CARDS.length >= 10);
  const kidsDeck = getSnlDeckCards('ANAK', [
    { card_id: 'custom_1', type: 'Kebenaran', tone: 'peach', prompt: 'Custom pasutri', hint: '' },
  ]);
  assert.equal(kidsDeck.length, SNL_KIDS_CARDS.length);
  assert.equal(kidsDeck.some((c) => c.card_id === 'custom_1'), false);

  const pasutriDeck = getSnlDeckCards('PASUTRI');
  assert.equal(pasutriDeck.length, SNL_CARDS.length);

  assert.equal(getPlayerLabelForDeck('suami', 'ANAK'), 'Orang Tua');
  assert.equal(getPlayerLabelForDeck('istri', 'ANAK'), 'Anak');
  assert.equal(getPlayerLabelForDeck('suami', 'PASUTRI'), 'Suami');
});

test('TAHAP 11.4: FamilyHubPage mewajibkan verifikasi PIN saat keluar dari Mode Permainan', () => {
  const src = fs.readFileSync(path.resolve('src/pages/FamilyHubPage.tsx'), 'utf8');
  assert.match(src, /PinStepUpModal/);
  assert.match(src, /verifyQuickPin/);
  assert.match(src, /EXIT_GAME/);
  assert.match(src, /SnlDeckAndLockBar/);
});

// ---------------------------------------------------------------------------
// TAHAP 11.5 — Laporan 1-2 halaman ala majalah (arus kas, impian, momen, sedekah)
// ---------------------------------------------------------------------------
test('TAHAP 11.5: laporan majalah A4 memuat Arus Kas, Impian, Momen, dan Sedekah', () => {
  const html = buildPrintableMonthlyReportHtml({
    familyName: 'Keluarga Harmoni',
    monthLabel: 'Maret 2026',
    lifePhaseLabel: 'Pasangan Baru',
    levelLabel: 'Lv.3 · Mandiri',
    totalIncome: 12_000_000,
    totalExpense: 7_500_000,
    topCategories: [{ label: 'Belanja Dapur', amount: 3_000_000, percent: 40 }],
    wallets: [
      {
        wallet_id: 'w1',
        name: 'Kas Bersama',
        ownership_type: 'SHARED',
        status: 'ACTIVE',
        opening_balance: 0,
        current_balance: 5_000_000,
      },
    ],
    goals: [
      {
        goal_id: 'g1',
        title: 'Dana Darurat 6x',
        target_amount: 30_000_000,
        current_amount: 12_000_000,
        status: 'ACTIVE',
      },
    ],
    ritualNote: {
      month_key: '2026-03',
      gratitude_note: 'Alhamdulillah sehat dan cukup bulan ini.',
      adjustment_note: 'Kurangi jajan kopi sore.',
      next_focus_note: 'Tambah setoran dana pendidikan.',
      updated_at: '2026-03-30T10:00:00Z',
    },
    sedekahTotalIdr: 600_000,
    sedekahTxCount: 2,
    moments: [{ title: 'Makan malam ulang tahun pernikahan', dateLabel: '14 Mar' }],
  });

  assert.match(html, /Arus Kas/i);
  assert.match(html, /Impian &amp; Target/i);
  assert.match(html, /Momen &amp; Syukur/i);
  assert.match(html, /Jejak Sedekah &amp; Berbagi/i);
  assert.match(html, /600\.000/);
  assert.match(html, /Alhamdulillah sehat dan cukup bulan ini/);
  assert.doesNotMatch(html, /100% Data Milik Keluarga/i);
});

// ---------------------------------------------------------------------------
// TAHAP 12.1, 12.2, 12.3 — Drive link, saklar AI/Gmail, & Kotak Amanah
// ---------------------------------------------------------------------------
test('TAHAP 12.1: buildGoogleSpreadsheetUrl menghasilkan tautan Drive yang aman', () => {
  assert.equal(
    buildGoogleSpreadsheetUrl('1AbCdEfGhIjKlMnOpQrStUvWxYz_12345'),
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/edit'
  );
  assert.equal(buildGoogleSpreadsheetUrl(''), null);
  assert.equal(buildGoogleSpreadsheetUrl('short'), null);
});

test('TAHAP 12.2: saklar AI dan Gmail dapat dimatikan & dinyalakan dengan aman tanpa crash di Node', () => {
  const defaults = loadPrivacyFeatureToggles();
  assert.deepEqual(defaults, DEFAULT_PRIVACY_FEATURE_TOGGLES);
  const updated = savePrivacyFeatureToggles({
    aiReceiptScanEnabled: false,
    gmailAutoscanEnabled: false,
  });
  assert.equal(updated.aiReceiptScanEnabled, false);
  assert.equal(updated.gmailAutoscanEnabled, false);
});

test('TAHAP 12.3: ekspor Kotak Amanah (JSON, CSV, PDF HTML) memuat rekening, aset, tagihan, utang-piutang, kontak darurat', () => {
  const bundle: KotakAmanahBundle = {
    familyName: 'Keluarga Tenang',
    generatedAtIso: '2026-03-30T08:00:00Z',
    wallets: [
      {
        wallet_id: 'w1',
        name: 'BCA Utama',
        ownership_type: 'SHARED',
        status: 'ACTIVE',
        opening_balance: 0,
        current_balance: 8_500_000,
      },
    ],
    assets: [
      {
        id: 'a1',
        name: 'Motor Vario 160',
        category: 'KENDARAAN',
        subtitle: 'Honda 2024',
        nextHighlightLabel: 'Servis berkala',
        nextHighlightDate: '2026-06-01',
        taxOrWarrantyLabel: 'Pajak STNK',
        taxOrWarrantyDate: '2026-10-15',
        items: [],
      },
    ],
    obligations: [
      {
        obligation_id: 'o1',
        month_key: '2026-03',
        title: 'Listrik PLN',
        kind: 'BILL',
        amount: 450_000,
        due_day: 20,
        is_paid: false,
        counted_in_budget: true,
        updated_at: '2026-03-01T00:00:00Z',
      },
    ],
    debts: [
      {
        id: 'd1',
        direction: 'UTANG',
        counterparty: 'KPR Bank Syariah',
        amount: 250_000_000,
        note: 'Auto-debet tgl 5',
      },
    ],
    emergencyContacts: [
      {
        id: 'c1',
        name: 'Budi Santoso',
        relation: 'Kakak Kandung',
        phone: '081234567890',
      },
    ],
    familyMessage: 'Dokumen asli disimpan di map biru.',
  };

  const json = buildKotakAmanahJson(bundle);
  const parsed = JSON.parse(json) as Record<string, unknown>;
  assert.equal(parsed.schema, 'sakuruma.kotak_amanah.v1');
  assert.match(json, /BCA Utama/);
  assert.match(json, /Motor Vario 160/);
  assert.match(json, /Listrik PLN/);
  assert.match(json, /KPR Bank Syariah/);
  assert.match(json, /Budi Santoso/);

  const csv = buildKotakAmanahCsv(bundle);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /REKENING & DOMPET/);
  assert.match(csv, /ASET & PERAWATAN/);
  assert.match(csv, /TAGIHAN & KEWAJIBAN/);
  assert.match(csv, /UTANG/);
  assert.match(csv, /KONTAK DARURAT/);

  const pdfHtml = buildKotakAmanahPdfHtml(bundle);
  assert.match(pdfHtml, /Kotak Amanah/);
  assert.match(pdfHtml, /BCA Utama/);
  assert.match(pdfHtml, /KPR Bank Syariah/);
  assert.match(pdfHtml, /Budi Santoso/);
});

// ---------------------------------------------------------------------------
// TAHAP 13.1, 13.2, 13.3 — Starter Kit tanpa nominal, kartu kebiasaan, & keluarga terbantu
// ---------------------------------------------------------------------------
test('TAHAP 13.1: 3 Starter Kit (Pasutri Baru, Dana Pendidikan, Single) bebas angka Rupiah dan menyertakan link undangan', () => {
  assert.equal(STARTER_KITS.length, 3);
  const ids = STARTER_KITS.map((k) => k.id);
  assert.deepEqual(ids, ['pasutri_baru', 'dana_pendidikan', 'single']);

  const inviteUrl = 'https://sakuruma.app/?ref=SYIAR-KELUARGA';
  for (const kit of STARTER_KITS) {
    const text = buildStarterKitShareText(kit, inviteUrl, 'Ayah & Bunda');
    assert.ok(text.includes(inviteUrl), `Invite URL missing for ${kit.id}`);
    assert.doesNotMatch(text, /\bRp\.?\s*\d/i, `Rupiah nominal leaked in ${kit.id}`);
    assert.doesNotMatch(text, /\b\d{1,3}(\.\d{3})+\b/, `Formatted currency number leaked in ${kit.id}`);
  }
  assert.equal(getStarterKitById('single').id, 'single');
});

test('TAHAP 13.2: ringkasan kebiasaan dihitung dari transaksi nyata tanpa angka Rupiah', () => {
  const summary = computeRealHabitSummary(
    [
      { occurred_at: '2026-03-01T10:00:00+07:00', is_archived: false },
      { occurred_at: '2026-03-01T14:00:00+07:00', is_archived: false },
      { occurred_at: '2026-03-02T09:00:00+07:00', is_archived: false },
      { occurred_at: '2026-03-03T18:00:00+07:00', is_archived: false },
      { occurred_at: '2026-03-04T08:00:00+07:00', is_archived: true }, // diarsipkan, tidak dihitung
    ],
    true
  );

  assert.equal(summary.txCountThisMonth, 4);
  assert.equal(summary.activeDaysThisMonth, 3);
  assert.equal(summary.longestStreakDays, 3);
  assert.equal(summary.ritualCompleted, true);
  assert.equal(summary.habitStatusLabel, 'Ritme Terjaga');
});

test('TAHAP 13.3: kalimat keluarga terbantu jujur sesuai jumlah nyata', () => {
  assert.equal(formatFamiliesHelpedSentence(5), 'Sudah ada 5 keluarga terbantu lewat kamu.');
  assert.equal(formatFamiliesHelpedSentence(1), 'Sudah ada 1 keluarga terbantu lewat kamu.');
  assert.match(formatFamiliesHelpedSentence(0), /Belum ada keluarga/i);
});
