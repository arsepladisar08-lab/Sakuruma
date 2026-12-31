import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractAmountIdr,
  isMultiTxDraftValid,
  parseMultiNaturalTransactions,
  splitMultiTxSegments,
} from './multiTxNaturalParser.ts';
import type { WalletRecord } from '../types/contract.ts';

const ROOT = process.cwd();

const SAMPLE_WALLETS: WalletRecord[] = [
  {
    wallet_id: 'w_bca',
    name: 'BCA Utama',
    ownership_type: 'SHARED',
    visibility: 'SHARED',
    is_read_only: false,
    owner_user_id: 'u1',
    currency: 'IDR',
    initial_balance: 5000000,
    current_balance: 5000000,
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    wallet_id: 'w_gopay',
    name: 'GoPay',
    ownership_type: 'PERSONAL',
    visibility: 'PERSONAL',
    is_read_only: false,
    owner_user_id: 'u1',
    currency: 'IDR',
    initial_balance: 500000,
    current_balance: 500000,
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    wallet_id: 'w_partner_ro',
    name: 'Mandiri Pasangan',
    ownership_type: 'PERSONAL',
    visibility: 'TRANSPARENT',
    is_read_only: true,
    owner_user_id: 'u2',
    currency: 'IDR',
    initial_balance: 2000000,
    current_balance: 2000000,
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

test('multiTxNaturalParser: memecah dan mem-parse "kopi 25k, bensin 50rb, gaji 7jt" menjadi 3 transaksi akurat', () => {
  const res = parseMultiNaturalTransactions('kopi 25k, bensin 50rb, gaji 7jt', {
    wallets: SAMPLE_WALLETS,
    defaultWalletId: 'w_bca',
    todayDateKey: '2026-12-30',
  });

  assert.equal(res.unparsedSegments.length, 0);
  assert.equal(res.items.length, 3);

  assert.equal(res.items[0].tx_type, 'EXPENSE');
  assert.equal(res.items[0].amount, 25000);
  assert.equal(res.items[0].category_key, 'makan_minum');
  assert.equal(res.items[0].occurred_at, '2026-12-30');
  assert.equal(res.items[0].wallet_id, 'w_bca');

  assert.equal(res.items[1].tx_type, 'EXPENSE');
  assert.equal(res.items[1].amount, 50000);
  assert.equal(res.items[1].category_key, 'transportasi');

  assert.equal(res.items[2].tx_type, 'INCOME');
  assert.equal(res.items[2].amount, 7000000);
  assert.equal(res.items[2].category_key, 'gaji_bulanan');
  assert.equal(isMultiTxDraftValid(res.items[2]), true);
});

test('multiTxNaturalParser: mendukung angka desimal koma (1,5jt), transfer antar dompet, dan delimiter campuran', () => {
  const res = parseMultiNaturalTransactions(
    'Sate 15k; +bonus proyek 1,5jt bca\ntransfer 500rb dari BCA ke GoPay',
    {
      wallets: SAMPLE_WALLETS,
      defaultWalletId: 'w_bca',
      todayDateKey: '2026-12-30',
    }
  );

  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].amount, 15000);
  assert.equal(res.items[0].tx_type, 'EXPENSE');

  assert.equal(res.items[1].amount, 1500000);
  assert.equal(res.items[1].tx_type, 'INCOME');
  assert.equal(res.items[1].category_key, 'penghasilan_tambahan');
  assert.equal(res.items[1].wallet_id, 'w_bca');

  assert.equal(res.items[2].tx_type, 'TRANSFER');
  assert.equal(res.items[2].amount, 500000);
  assert.equal(res.items[2].from_wallet_id, 'w_bca');
  assert.equal(res.items[2].to_wallet_id, 'w_gopay');
  assert.equal(isMultiTxDraftValid(res.items[2]), true);
});

test('multiTxNaturalParser: tidak pernah memilih dompet TRANSPARENT read-only milik pasangan sebagai target tulis', () => {
  const res = parseMultiNaturalTransactions('jajan 20rb mandiri', {
    wallets: SAMPLE_WALLETS,
    defaultWalletId: 'w_bca',
    todayDateKey: '2026-12-30',
  });

  assert.equal(res.items.length, 1);
  // Mandiri milik pasangan bersifat is_read_only, sehingga tidak boleh terpilih
  assert.notEqual(res.items[0].wallet_id, 'w_partner_ro');
  assert.equal(res.items[0].wallet_id, 'w_bca');
});

test('multiTxNaturalParser: mendukung penghubung kasual "lalu" hanya bila kedua sisi punya nominal', () => {
  const segs = splitMultiTxSegments('beli kopi 25k lalu isi bensin 50rb');
  assert.equal(segs.length, 2);
  assert.equal(extractAmountIdr('Rp 125.000')?.amount, 125000);
});

test('Low-Friction UX Audit: viewport ramah aksesibilitas (tanpa user-scalable=no), safe-area aktif, dan nol paywall blur agresif', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /interactive-widget=resizes-content/);
  assert.doesNotMatch(html, /user-scalable=no/i);

  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(css, /--sat:\s*env\(safe-area-inset-top/);
  assert.match(css, /--sab:\s*env\(safe-area-inset-bottom/);

  const dash = fs.readFileSync(path.join(ROOT, 'src/pages/DashboardPage.tsx'), 'utf8');
  assert.match(dash, /WalletSwitcherPill/);
  assert.match(dash, /DashboardQuickHistoryPanel/);
  assert.match(dash, /md:grid-cols-2/);
  // Pastikan grafik utama tidak pernah diburamkan oleh paywall agresif
  assert.doesNotMatch(dash, /blur-\[3px\]/);

  const chatBar = fs.readFileSync(path.join(ROOT, 'src/components/tx/FloatingChatInputBar.tsx'), 'utf8');
  assert.match(chatBar, /parseMultiNaturalTransactions/);
  assert.match(chatBar, /newIdempotencyKey/);
  assert.match(chatBar, /getTodayDateKey/);
});

test('Penyesuaian UX: FloatingChatInputBar on-demand, Hero bersih tanpa Pemasukan/Pengeluaran/Ditabung, Analisis default minimize, Target di atas panel samping, dan Pill seragam di TransactionsPage', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(shell, /<FloatingChatInputBar[\s\S]*open=\{quickBarOpen\}/);
  assert.match(shell, /<QuickEntryFloatingBar[\s\S]*open=\{voiceRecorderOpen\}/);

  const dash = fs.readFileSync(path.join(ROOT, 'src/pages/DashboardPage.tsx'), 'utf8');
  // Analisis keuangan default minimize
  assert.match(dash, /useState\(false\)/);
  assert.match(dash, /aria-expanded=\{analyticsOpen\}/);
  // Tidak ada lagi label Ditabung di dalam kartu saldo
  assert.doesNotMatch(dash, />Ditabung</);
  // Di kolom kanan: dashboard-goal-stack muncul sebelum WalletSwitcherPill, dan WalletSwitcherPill tepat sebelum DashboardQuickHistoryPanel
  const goalIdx = dash.indexOf('testId="dashboard-goal-stack"');
  const pillIdx = dash.indexOf('<WalletSwitcherPill');
  const histIdx = dash.indexOf('<DashboardQuickHistoryPanel');
  assert.ok(goalIdx > -1 && pillIdx > goalIdx && histIdx > pillIdx, 'Urutan panel samping harus: Target Tabungan -> WalletSwitcherPill -> Riwayat Transaksi');

  const txPage = fs.readFileSync(path.join(ROOT, 'src/pages/TransactionsPage.tsx'), 'utf8');
  assert.match(txPage, /TransactionTypeFilterPill/);
  assert.match(txPage, /WalletSwitcherPill/);
  assert.doesNotMatch(txPage, /aria-label="Filter dompet"/);
});

test('FloatingChatInputBar: 100% terpadu tanpa modal tambahan (zero ModalPortal, inline Scan AI, inline Rekam Suara AI, inline Pratinjau & Soft-Gate)', () => {
  const chatBar = fs.readFileSync(path.join(ROOT, 'src/components/tx/FloatingChatInputBar.tsx'), 'utf8');
  assert.doesNotMatch(chatBar, /ModalPortal/);
  assert.doesNotMatch(chatBar, /role="dialog"/);
  assert.doesNotMatch(chatBar, /backdrop-blur/);
  assert.match(chatBar, /bg-canvas/);
  assert.doesNotMatch(chatBar, /onTriggerScanReceipt/);
  assert.doesNotMatch(chatBar, /onTriggerVoice/);
  assert.match(chatBar, /scanReceiptImageWithGemini/);
  assert.match(chatBar, /parseVoiceAudioWithGemini/);
  assert.match(chatBar, /createNoiseSilenceTracker/);
  assert.match(chatBar, /savePendingVoiceRecording/);
  assert.match(chatBar, /data-testid="floating-chat-scan-ai-input"/);
  assert.match(chatBar, /data-testid="floating-chat-recording-bar"/);
  assert.match(chatBar, /data-testid="floating-chat-inline-preview"/);
  assert.match(chatBar, /data-testid="floating-chat-voice-upgrade"/);

  const shell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.doesNotMatch(shell, /onTriggerScanReceipt/);
  assert.doesNotMatch(shell, /onTriggerVoice/);
});
