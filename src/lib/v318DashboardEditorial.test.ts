import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getGoalCoverTheme } from '../components/dashboard/EditorialGoalCovers';

const ROOT = process.cwd();

test('v3.1.8: getGoalCoverTheme memetakan judul target Indonesia ke tema sampul editorial yang tepat', () => {
  assert.equal(getGoalCoverTheme('Dana Darurat Keluarga'), 'emergency');
  assert.equal(getGoalCoverTheme('Tabungan Umrah Ibu & Ayah'), 'sacred');
  assert.equal(getGoalCoverTheme('DP Rumah Impian'), 'home');
  assert.equal(getGoalCoverTheme('Biaya Kuliah Anak'), 'education');
  assert.equal(getGoalCoverTheme('Liburan ke Bali'), 'travel');
  assert.equal(getGoalCoverTheme('Persiapan Nikah 2027'), 'sacred');
  assert.equal(getGoalCoverTheme('Ganti Motor Harian'), 'travel');
  assert.equal(getGoalCoverTheme('Target Umum Lainnya'), 'general');
});

test('v3.1.8 & v3.1.13: DashboardPage menerapkan 3-Tier Calm Layout, Stack Swipe Hero & Target, serta on-demand analytics', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/DashboardPage.tsx'), 'utf8');

  // Swipeable stack on Hero and Goal cards
  assert.match(src, /testId="dashboard-hero-stack"/);
  assert.match(src, /testId="dashboard-goal-stack"/);
  assert.match(src, /hero-terracotta-glow/);
  assert.match(src, /Uang Aman Hari Ini/);

  // Photo-backed editorial goal card
  assert.match(src, /EditorialGoalCover/);
  assert.match(src, /EditorialProgressRing/);
  assert.match(src, /editorial-scrim/);

  // Secondary drawer collapsed by default
  assert.match(src, /DashboardSecondaryDrawer/);
  assert.match(src, /defaultExpanded=\{false\}/);
});

test('v3.1.13: Plus Jakarta Sans bersih penuh tanpa Newsreader atau font-serif di seluruh codebase', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const tailwind = fs.readFileSync(path.join(ROOT, 'tailwind.config.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  assert.match(html, /Plus\+Jakarta\+Sans/);
  assert.doesNotMatch(html, /Newsreader/);
  assert.doesNotMatch(tailwind, /Newsreader/);
  assert.match(css, /hero-terracotta-glow/);
  assert.match(css, /editorial-scrim/);
  assert.match(css, /\[data-theme="dark"\] \.hero-terracotta-glow/);

  const pagesDir = path.join(ROOT, 'src/pages');
  for (const fname of fs.readdirSync(pagesDir)) {
    if (!fname.endsWith('.tsx')) continue;
    const src = fs.readFileSync(path.join(pagesDir, fname), 'utf8');
    assert.doesNotMatch(src, /font-serif/, `${fname} tidak boleh lagi menggunakan font-serif`);
  }
});

test('v3.1.13: ModalPortal & scroll lock aktif di seluruh modal utama untuk desktop dan mobile', () => {
  const portal = fs.readFileSync(path.join(ROOT, 'src/components/ui/ModalPortal.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  const txDrawer = fs.readFileSync(path.join(ROOT, 'src/components/tx/TransactionDrawer.tsx'), 'utf8');
  const budgets = fs.readFileSync(path.join(ROOT, 'src/pages/BudgetsPage.tsx'), 'utf8');
  const pinModal = fs.readFileSync(path.join(ROOT, 'src/components/security/PinStepUpModal.tsx'), 'utf8');

  assert.match(portal, /createPortal/);
  assert.match(portal, /useBodyScrollLock/);
  assert.match(css, /html:has\(\[role="dialog"\]\)/);
  assert.match(txDrawer, /<ModalPortal>/);
  assert.match(txDrawer, /items-center justify-center/);
  assert.match(budgets, /<ModalPortal>/);
  assert.match(pinModal, /<ModalPortal>/);
});

test('v3.1.13: AppShell menyematkan tombol Kalender di navbar bawah dan menjadikan logo Sakuruma shortcut Beranda', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(shell, /aria-label="Kembali ke Beranda Sakuruma"/);
  assert.match(shell, /onClick=\{\(\) => setActiveTab\('calendar'\)\}/);
  assert.match(shell, /useBodyScrollLock\(moreOpen\)/);
  assert.doesNotMatch(shell, /font-serif/);
});

test('v3.1.13: TransactionsPage dan FinanceCharts memakai satu strip ringkasan & frame grafik proporsional', () => {
  const tx = fs.readFileSync(path.join(ROOT, 'src/pages/TransactionsPage.tsx'), 'utf8');
  const charts = fs.readFileSync(path.join(ROOT, 'src/components/charts/FinanceCharts.tsx'), 'utf8');

  assert.match(tx, /divide-x divide-white\/10/);
  assert.match(tx, /showFlowChart && \(/);
  assert.match(charts, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(charts, /max-w-\[760px\]/);
});
