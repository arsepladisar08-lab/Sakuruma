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
