import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getGoalCoverTheme } from '../components/dashboard/EditorialGoalCovers.tsx';

const ROOT = process.cwd();

test('v3.1.8: getGoalCoverTheme memetakan judul target Indonesia ke tema sampul editorial yang tepat', () => {
  assert.equal(getGoalCoverTheme('Rumah Impian Keluarga'), 'home');
  assert.equal(getGoalCoverTheme('Umrah Bersama Orang Tua'), 'sacred');
  assert.equal(getGoalCoverTheme('Dana Pendidikan Anak'), 'education');
  assert.equal(getGoalCoverTheme('Dana Darurat 6 Bulan'), 'emergency');
  assert.equal(getGoalCoverTheme('Mudik Lebaran'), 'travel');
  assert.equal(getGoalCoverTheme('Target Lainnya'), 'general');
});

test('v3.1.8: DashboardPage menerapkan 3-Tier Calm Layout, Unified Hero, Photo-Backed Goal & on-demand analytics', () => {
  const dashboard = fs.readFileSync(path.join(ROOT, 'src/pages/DashboardPage.tsx'), 'utf8');

  // Unified Hero with Uang Aman Hari Ini & warm terracotta glow
  assert.match(dashboard, /hero-terracotta-glow/);
  assert.match(dashboard, /computeSafeToSpend/);
  assert.match(dashboard, /Uang Aman Hari Ini/);

  // Photo-Backed Goal Card with Gold Progress Ring & custom photo upload
  assert.match(dashboard, /EditorialGoalCover/);
  assert.match(dashboard, /EditorialProgressRing/);
  assert.match(dashboard, /editorial-scrim/);

  // Typography elevation (Display Serif) & Single phase adaptive copy
  assert.match(dashboard, /font-serif/);
  assert.match(dashboard, /isSinglePhase/);
  assert.match(dashboard, /Ruang keuangan mandirimu/);
  assert.doesNotMatch(dashboard, /Ruang Berdua/);

  // Secondary drawer always collapsed by default & charts gated behind on-demand toggle
  assert.match(dashboard, /defaultExpanded=\{false\}/);
  assert.match(dashboard, /showCharts && \(/);
});

test('v3.1.8: index.html, tailwind.config.js, dan index.css memuat Newsreader serif & tekstur linen', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const tw = fs.readFileSync(path.join(ROOT, 'tailwind.config.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  assert.match(html, /family=Newsreader/);
  assert.match(tw, /serif:\s*\['"Newsreader"'/);
  assert.match(css, /\.hero-terracotta-glow/);
  assert.match(css, /\.editorial-scrim/);
});

test('v3.1.9: GoalsPage, WalletsPage, dan TransactionsPage selaras dengan Warm Editorial Sanctuary', () => {
  const goals = fs.readFileSync(path.join(ROOT, 'src/pages/GoalsPage.tsx'), 'utf8');
  const wallets = fs.readFileSync(path.join(ROOT, 'src/pages/WalletsPage.tsx'), 'utf8');
  const tx = fs.readFileSync(path.join(ROOT, 'src/pages/TransactionsPage.tsx'), 'utf8');

  // GoalsPage photo-backed editorial cards + adaptive SINGLE phase
  assert.match(goals, /EditorialGoalCover/);
  assert.match(goals, /EditorialProgressRing/);
  assert.match(goals, /font-serif/);
  assert.match(goals, /isSinglePhase/);

  // WalletsPage calm surface cards + terracotta hero glow + serif header
  assert.match(wallets, /hero-terracotta-glow/);
  assert.match(wallets, /font-serif/);
  assert.match(wallets, /border-line bg-surface/);

  // TransactionsPage unified espresso summary strip + on-demand chart
  assert.match(tx, /hero-terracotta-glow/);
  assert.match(tx, /font-serif/);
  assert.match(tx, /showFlowChart && \(/);
});

test('v3.1.10: BudgetsPage, LandingPage, LoginPage, dan Soft Dark Mode selaras dengan Warm Editorial Sanctuary', () => {
  const budgets = fs.readFileSync(path.join(ROOT, 'src/pages/BudgetsPage.tsx'), 'utf8');
  const landing = fs.readFileSync(path.join(ROOT, 'src/pages/LandingPage.tsx'), 'utf8');
  const login = fs.readFileSync(path.join(ROOT, 'src/pages/LoginPage.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

  assert.match(budgets, /font-serif/);
  assert.match(budgets, /isSinglePhase/);
  assert.match(landing, /font-serif/);
  assert.match(login, /font-serif/);
  assert.match(login, /untuk mandiri, pasangan,/);
  assert.match(css, /\[data-theme="dark"\] \.hero-terracotta-glow/);
});

test('v3.1.11: Seluruh halaman sekunder, Onboarding, dan AppShell memakai Display Serif tanpa efek teks bising', () => {
  const pages = [
    'src/pages/CoupleSpacePage.tsx',
    'src/pages/FamilyHubPage.tsx',
    'src/pages/InboxDraftsPage.tsx',
    'src/pages/CalendarHubPage.tsx',
    'src/pages/MaintenancePage.tsx',
    'src/pages/StorageAndAccessPage.tsx',
    'src/pages/AdminSettingsPage.tsx',
    'src/pages/JourneyOnboardingPage.tsx',
    'src/pages/OnboardingFamilyPage.tsx',
    'src/components/layout/AppShell.tsx',
  ];

  for (const rel of pages) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /font-serif/, `${rel} harus memakai Display Serif (font-serif)`);
    assert.doesNotMatch(
      src,
      /MarkerHighlight|RiseSquiggle|MaskedSlideUpText/,
      `${rel} tidak boleh memuat animasi teks bising di header`
    );
  }
});
