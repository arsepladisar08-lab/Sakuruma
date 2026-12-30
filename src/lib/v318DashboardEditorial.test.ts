import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getGoalCoverTheme } from '../components/dashboard/EditorialGoalCovers';
import { evaluateLifetimeAccess } from './lifetimeGate';
import { normalizeSpokenIdr } from './geminiVoiceParser';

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
  const loginPage = fs.readFileSync(path.join(ROOT, 'src/pages/LoginPage.tsx'), 'utf8');
  const pinModal = fs.readFileSync(path.join(ROOT, 'src/components/security/PinStepUpModal.tsx'), 'utf8');

  assert.match(portal, /createPortal/);
  assert.match(portal, /useBodyScrollLock/);
  assert.match(css, /html:has\(\[role="dialog"\]\)/);
  assert.match(txDrawer, /<ModalPortal>/);
  assert.match(txDrawer, /items-center justify-center/);
  assert.match(loginPage, /<ModalPortal>/);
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

test('v3.1.14: Paket Berbayar mengunci Google Drive Otomatis & Catat Suara Gemini AI untuk user gratis', () => {
  const freeAccess = evaluateLifetimeAccess({ licenseTier: 'FREE', now: new Date('2026-12-27T00:00:00Z') });
  assert.equal(freeAccess.canUseAutoDriveConnect, false);
  assert.equal(freeAccess.canUseVoiceQuickEntry, false);

  const paidAccess = evaluateLifetimeAccess({ licenseTier: 'LIFETIME_SERUMAH', now: new Date('2026-12-27T00:00:00Z') });
  assert.equal(paidAccess.canUseAutoDriveConnect, true);
  assert.equal(paidAccess.canUseVoiceQuickEntry, true);

  const storageSrc = fs.readFileSync(path.join(ROOT, 'src/pages/StorageAndAccessPage.tsx'), 'utf8');
  assert.match(storageSrc, /canUseAutoDrive/);
  assert.match(storageSrc, /PAKET BERBAYAR/);
});

test('v3.1.14: CORS Edge Function mendukung Preview Google AI Studio & webhook Lynk.id tersedia', () => {
  const cryptoSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/crypto.ts'), 'utf8');
  assert.match(cryptoSrc, /sakuruma\.pages\.dev/);
  assert.match(cryptoSrc, /usercontent\\\.goog/);
  assert.match(cryptoSrc, /aistudio\\\.google\\\.com/);

  const webhookPath = path.join(ROOT, 'supabase/functions/lynk-webhook/index.ts');
  assert.equal(fs.existsSync(webhookPath), true);
  const webhookSrc = fs.readFileSync(webhookPath, 'utf8');
  assert.match(webhookSrc, /activate_lifetime_license_by_email/);

  const migrationPath = path.join(ROOT, 'supabase/migrations/20261227_lynk_auto_license.sql');
  assert.equal(fs.existsSync(migrationPath), true);

  const guidePath = path.join(ROOT, 'docs/PANDUAN-OTOMATISASI-LYNKID.md');
  assert.equal(fs.existsSync(guidePath), true);
});

test('v3.1.14: Touch FAB, Anti-Klik-Kanan, Sidebar Expand di kanan logo, dan Speech-to-Text Gemini AI terpasang', () => {
  const fabSrc = fs.readFileSync(path.join(ROOT, 'src/components/layout/DesktopQuickFab.tsx'), 'utf8');
  assert.match(fabSrc, /touch-none/);
  assert.match(fabSrc, /setPointerCapture/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /useDisableContextMenu/);

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(cssSrc, /-webkit-touch-callout:\s*none/);

  const shellSrc = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(shellSrc, /absolute -right-5 top-1\/2/);

  const quickBarSrc = fs.readFileSync(path.join(ROOT, 'src/components/tx/QuickEntryFloatingBar.tsx'), 'utf8');
  assert.match(quickBarSrc, /parseVoiceTranscriptWithGemini/);
  assert.match(quickBarSrc, /canUseVoiceQuickEntry/);
  const headersSrc = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
  assert.match(headersSrc, /microphone=\(self\)/);
  assert.doesNotMatch(headersSrc, /microphone=\(\)/);
  assert.match(quickBarSrc, /getUserMedia/);


  assert.equal(normalizeSpokenIdr('beli kopi 25 ribu'), 'beli kopi 25rb');
  assert.equal(normalizeSpokenIdr('bayar listrik 1,5 juta'), 'bayar listrik 1,5jt');
});

test('v3.1.15 P1-P4: Karpet Merah Lifetime, Zero-Clutter VIP, 3x Voice Taste, dan Drive Trust Bar terpasang', async () => {
  const {
    VOICE_TASTE_MAX_TRIES,
    getRemainingVoiceTasteTries,
    canTriggerVoiceEntry,
  } = await import('./lifetimeGate.ts');

  assert.equal(VOICE_TASTE_MAX_TRIES, 3);
  assert.equal(getRemainingVoiceTasteTries('fam-test', 0), 3);
  assert.equal(getRemainingVoiceTasteTries('fam-test', 2), 1);
  assert.equal(getRemainingVoiceTasteTries('fam-test', 3), 0);
  assert.equal(getRemainingVoiceTasteTries('fam-test', 9), 0);
  assert.equal(canTriggerVoiceEntry(false, 3), true);
  assert.equal(canTriggerVoiceEntry(false, 1), true);
  assert.equal(canTriggerVoiceEntry(false, 0), false);
  assert.equal(canTriggerVoiceEntry(true, 0), true);

  // P1: LifetimeWelcomeModal & AppShell wiring + Periksa Status Otomatis
  const welcomeSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/settings/LifetimeWelcomeModal.tsx'),
    'utf8'
  );
  assert.match(welcomeSrc, /Alhamdulillah, Rumah Penuh Sakuruma Anda Sudah Aktif/);
  assert.match(welcomeSrc, /Hubungkan Google Drive 1-Klik/);
  assert.match(welcomeSrc, /Coba Catat Suara Gemini AI/);
  assert.match(welcomeSrc, /Undang Pasangan ke Ruang Berdua/);

  const shellSrc = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(shellSrc, /LifetimeWelcomeModal/);
  assert.match(shellSrc, /desktop-drive-trust-pill/);
  assert.match(shellSrc, /mobile-drive-trust-pill/);
  assert.match(shellSrc, /desktop-lifetime-quiet-pill/);

  // P3: 3x Voice Taste & Soft Inline Upgrade Card di QuickEntryFloatingBar
  const quickBarSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/tx/QuickEntryFloatingBar.tsx'),
    'utf8'
  );
  assert.match(quickBarSrc, /VOICE_TASTE_MAX_TRIES/);
  assert.match(quickBarSrc, /voice-taste-upgrade-sheet/);
  assert.match(quickBarSrc, /Lihat Paket Lifetime/);
  assert.match(quickBarSrc, /Lanjut Ketik Manual/);

  // P1 + P2 + P4 di StorageAndAccessPage & LifePhaseAndLifetimePanel
  const storageSrc = fs.readFileSync(
    path.join(ROOT, 'src/pages/StorageAndAccessPage.tsx'),
    'utf8'
  );
  assert.match(storageSrc, /storage-drive-trust-bar/);
  assert.match(storageSrc, /Buka Spreadsheet/);
  assert.match(storageSrc, /handleCheckLynkLicenseStatus/);
  assert.match(storageSrc, /AKSES LIFETIME · 1-KLIK OTOMATIS/);

  const panelSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/settings/LifePhaseAndLifetimePanel.tsx'),
    'utf8'
  );
  assert.match(panelSrc, /lifetime-vip-quiet-summary/);
  assert.match(panelSrc, /Segarkan Status Lisensi/);
});

test('v3.1.16 Master Blueprint: Soft-Gate editorial, De-Commercialization, Checklist VIP, & Privasi Syiar', async () => {
  const { getSoftGateEditorialCopy } = await import('./gentleAlertCopy.ts');
  const { isMajorCelebrationMoment, shouldTriggerConfetti } = await import('./celebrationConfetti.ts');
  const { sanitizeSyiarQuoteForPrivacy } = await import('./syiarCardGenerator.ts');

  // Tahap 1: Soft-gate copy selalu menjamin data lama aman & tanpa bahasa dingin "Fitur Terkunci"
  const voiceLow = getSoftGateEditorialCopy('voice', 1, 3);
  assert.equal(voiceLow.isExhausted, false);
  assert.match(voiceLow.reassurance, /aman/i);
  assert.doesNotMatch(voiceLow.title, /Fitur Terkunci/i);

  const trialFull = getSoftGateEditorialCopy('trial_quota', 0, 100);
  assert.equal(trialFull.isExhausted, true);
  assert.match(trialFull.reassurance, /Tidak ada data yang dihapus/i);

  // Tahap 2: LIFETIME_ACTIVATED celebration menghormati prefers-reduced-motion
  assert.equal(isMajorCelebrationMoment('LIFETIME_ACTIVATED'), true);
  assert.equal(shouldTriggerConfetti('LIFETIME_ACTIVATED', false), true);
  assert.equal(shouldTriggerConfetti('LIFETIME_ACTIVATED', true), false);

  // Tahap 2: Instant De-Commercialization di AppShell & 3-Step Checklist di LifetimeWelcomeModal
  const shellSrc = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.match(shellSrc, /user\?\.storage_mode === 'TRIAL' && !isLifetimeFamily/);

  const welcomeSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/settings/LifetimeWelcomeModal.tsx'),
    'utf8'
  );
  assert.match(welcomeSrc, /LIFETIME_ACTIVATED/);
  assert.match(welcomeSrc, /1\. Amankan Brankas Pribadi/);
  assert.match(welcomeSrc, /2\. Pasang Kunci Privasi/);
  assert.match(welcomeSrc, /3\. Sesuaikan Fase Hidup/);
  assert.match(welcomeSrc, /lifetime-checklist-progress/);

  const panelSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/settings/LifePhaseAndLifetimePanel.tsx'),
    'utf8'
  );
  assert.match(panelSrc, /reopen-vip-welcome-btn/);
  assert.match(panelSrc, /<MoneyText/);

  // Tahap 1.2 & 1.3: Jembatan misi awal & Peek Don't Block Drive
  const questSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/dashboard/JourneyQuestCard.tsx'),
    'utf8'
  );
  assert.match(questSrc, /journey-lifetime-bridge/);

  const storageSrc = fs.readFileSync(
    path.join(ROOT, 'src/pages/StorageAndAccessPage.tsx'),
    'utf8'
  );
  assert.match(storageSrc, /drive-sovereignty-peek/);

  // Tahap 4: Proteksi privasi nominal bawaan pada kartu Syiar & rasio 4:5 / 9:16
  const sanitized = sanitizeSyiarQuoteForPrivacy('Alhamdulillah bisa tabung Rp 5.000.000 dan sedekah 250rb bulan ini');
  assert.doesNotMatch(sanitized, /5\.000\.000/);
  assert.doesNotMatch(sanitized, /250rb/i);
  assert.match(sanitized, /\[terjaga\]/);

  const syiarModalSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/dashboard/SyiarAchievementCardModal.tsx'),
    'utf8'
  );
  assert.match(syiarModalSrc, /sanitizeSyiarQuoteForPrivacy/);
  assert.match(syiarModalSrc, /9:16 Story/);

  const donationSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/dashboard/SupportDonationCard.tsx'),
    'utf8'
  );
  assert.match(donationSrc, /humble-support-donation-card/);
  assert.match(donationSrc, /<MoneyText/);
});

test('v3.1.16 Hotfix: scroll lock & voice auto-stop terjaga (ModalPortal hanya mount saat open & silence timer aktif)', () => {
  const welcomeSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/settings/LifetimeWelcomeModal.tsx'),
    'utf8'
  );
  // Pastikan ModalPortal berada DI DALAM {open && (...)} sehingga tidak mengunci scroll saat modal tertutup
  const openGuardIdx = welcomeSrc.indexOf('{open && (');
  const portalIdx = welcomeSrc.indexOf('<ModalPortal>');
  assert.ok(openGuardIdx > -1 && portalIdx > openGuardIdx, 'ModalPortal wajib berada di dalam guard {open && (...)}');

  const quickBarSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/tx/QuickEntryFloatingBar.tsx'),
    'utf8'
  );
  assert.match(quickBarSrc, /silenceTimerRef/);
  assert.match(quickBarSrc, /onspeechend/);
  assert.match(quickBarSrc, /requestAutoStop/);
});

test('v3.1.17: Validasi Premium di sisi server Supabase aktif pada google-drive-connect dengan proteksi pengguna lama', () => {
  const driveFn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/google-drive-connect/index.ts'),
    'utf8'
  );
  assert.match(driveFn, /families\(name, license_tier\)/);
  assert.match(driveFn, /LIFETIME_SERUMAH/);
  assert.match(driveFn, /LIFETIME_REQUIRED/);
  assert.match(driveFn, /legacyConn\?\.spreadsheet_id/);
});

test('v3.1.17: Duplikasi kalender di BudgetsPage dihapus dan CalendarHubPage menjadi pintu tunggal', () => {
  const budgets = fs.readFileSync(path.join(ROOT, 'src/pages/BudgetsPage.tsx'), 'utf8');
  const calHub = fs.readFileSync(path.join(ROOT, 'src/pages/CalendarHubPage.tsx'), 'utf8');

  assert.doesNotMatch(budgets, /calendarOpen/);
  assert.doesNotMatch(budgets, /buildBudgetCalendarMonth/);
  assert.doesNotMatch(budgets, /ModalPortal/);

  assert.match(calHub, /calendarFilter/);
  assert.match(calHub, /Arus Kas & Anggaran/);
  assert.match(calHub, /selectedDayCashflow/);
  assert.match(calHub, /MoneyText/);
});

test('v3.1.17: Perawatan Aset dan Ruang Berdua memiliki hierarki prioritas, error/loading state, dan loop retensi', () => {
  const maint = fs.readFileSync(path.join(ROOT, 'src/pages/MaintenancePage.tsx'), 'utf8');
  const couple = fs.readFileSync(path.join(ROOT, 'src/pages/CoupleSpacePage.tsx'), 'utf8');

  assert.match(maint, /Perlu Perhatian Segera/);
  assert.match(maint, /walletError/);
  assert.match(maint, /Muat Ulang Dompet/);

  assert.match(couple, /loadingCouple/);
  assert.match(couple, /loadError/);
  assert.match(couple, /Coba Lagi/);
  assert.match(couple, /checkedInThisWeek/);
});

test('v3.1.17: Mode Offline-First memakai Service Worker v5, IndexedDB, resolusi konflik, dan hapus data saat logout', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const idb = fs.readFileSync(path.join(ROOT, 'src/lib/offlineIdbStore.ts'), 'utf8');
  const queue = fs.readFileSync(path.join(ROOT, 'src/lib/offlineTxQueue.ts'), 'utf8');
  const banner = fs.readFileSync(path.join(ROOT, 'src/components/layout/OfflineQueueBanner.tsx'), 'utf8');
  const appCtx = fs.readFileSync(path.join(ROOT, 'src/context/AppContext.tsx'), 'utf8');

  assert.match(sw, /sakuruma-shell-v5/);
  assert.match(idb, /sakuruma_offline_v1/);
  assert.match(idb, /clearAllOfflineIdbData/);
  assert.match(queue, /'CONFLICT'/);
  assert.match(queue, /isSyncConflictFailure/);
  assert.match(banner, /Mode Offline Aktif/);
  assert.match(banner, /Coba Kirim Ulang/);
  assert.match(appCtx, /purgeAllLocalUserData/);
  assert.match(appCtx, /hydrateOfflineCachesFromIdb/);
});

test('v3.1.17: Splash Screen menggambar logo SVG garis demi garis lalu circular reveal setelah login & PIN, < 2 detik, dan reduced-motion safe', () => {
  const splash = fs.readFileSync(path.join(ROOT, 'src/components/ui/SakurumaSplashScreen.tsx'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const appCtx = fs.readFileSync(path.join(ROOT, 'src/context/AppContext.tsx'), 'utf8');

  assert.match(splash, /triggerId: number/);
  assert.match(splash, /sakuruma-circular-reveal-mask-/);
  assert.match(splash, /pathLength/);
  assert.match(splash, /useReducedMotion/);
  assert.match(app, /<SplashScreenHost \/>/);
  assert.match(appCtx, /splashTriggerId/);
  assert.match(appCtx, /setSplashTriggerId/);
});

test('v3.1.17: LoginPage mengutamakan Google Social Login, melindungi akun lama, dan memuat poster SaaS desktop serta ringkas di mobile', () => {
  const login = fs.readFileSync(path.join(ROOT, 'src/pages/LoginPage.tsx'), 'utf8');

  assert.match(login, /data-testid="google-login-primary"/);
  assert.match(login, /Lanjutkan dengan Google/);
  assert.match(login, /Masuk dengan Email &amp; Sandi \(Akun Lama\)/);
  assert.match(login, /Uang Aman Hari Ini/);
  assert.match(login, /lg:hidden/);
  assert.match(login, /lg:col-span-7/);
  assert.match(login, /login-offline-notice/);
  assert.match(login, /Login pertama butuh internet/);
  assert.match(login, /sakuruma-login-poster\.webp/);
  assert.match(login, /sakuruma-mobile-preview\.webp/);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/sakuruma-login-poster.webp')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/sakuruma-mobile-preview.webp')), true);
});

test('v3.1.17 Tahap 3: Paket Jadwal Standar 1-klik, Streak Mingguan & Pengingat Pasangan, dan pembersihan budgetCalendar', () => {
  const maintSrc = fs.readFileSync(path.join(ROOT, 'src/pages/MaintenancePage.tsx'), 'utf8');
  assert.match(maintSrc, /STANDARD_MAINTENANCE_PRESETS/);
  assert.match(maintSrc, /handleInstallStandardPackage/);
  assert.match(maintSrc, /Pasang Paket Jadwal Standar/);

  const coupleSrc = fs.readFileSync(path.join(ROOT, 'src/pages/CoupleSpacePage.tsx'), 'utf8');
  assert.match(coupleSrc, /weeklyStreak/);
  assert.match(coupleSrc, /recentFourWeeksDots/);
  assert.match(coupleSrc, /pendingFromPartner/);
  assert.match(coupleSrc, /Streak \{weeklyStreak\} pekan/);

  assert.equal(fs.existsSync(path.join(ROOT, 'src/lib/budgetCalendar.ts')), false);
});

test('v3.1.17 Android TWA: assetlinks.json, twa-manifest.json, dan GitHub Actions Bubblewrap siap pakai', () => {
  const assetLinksRaw = fs.readFileSync(path.join(ROOT, 'public/.well-known/assetlinks.json'), 'utf8');
  const assetLinks = JSON.parse(assetLinksRaw);
  assert.equal(Array.isArray(assetLinks), true);
  assert.equal(assetLinks[0]?.target?.package_name, 'dev.pages.sakuruma.app');

  const twaRaw = fs.readFileSync(path.join(ROOT, 'twa-manifest.json'), 'utf8');
  const twa = JSON.parse(twaRaw);
  assert.equal(twa.packageId, 'dev.pages.sakuruma.app');
  assert.equal(twa.host, 'sakuruma.pages.dev');

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-android-apk.yml'), 'utf8');
  assert.match(wf, /@bubblewrap\/cli/);
  assert.match(wf, /bubblewrap build/);
  assert.match(wf, /ANDROID_KEYSTORE_BASE64/);

  const headers = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
  assert.match(headers, /\/\.well-known\/assetlinks\.json/);
});

test('v3.1.17 Android PWABuilder: workflow GitHub Actions PWABuilder CloudAPK tersedia dan membaca twa-manifest.json', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-android-apk-pwabuilder.yml'), 'utf8');
  assert.match(wf, /pwabuilder-cloudapk\.azurewebsites\.net\/generateAppPackage/);
  assert.match(wf, /twa-manifest\.json/);
  assert.match(wf, /signingMode/);
  assert.match(wf, /assetlinks\.json/);
});
