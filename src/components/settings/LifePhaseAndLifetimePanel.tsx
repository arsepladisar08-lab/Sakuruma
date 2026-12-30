import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  EXPERIENCE_LEVELS,
  LIFE_PHASE_OPTIONS,
  isLegacyPrivacyFirstPhase,
  type LifePhase,
} from '../../lib/journeyStore';
import {
  buildSyiarShareUrl,
  buildWhatsAppSyiarUrl,
  fetchFamilyLicenseAndSyiar,
  getLifetimeCheckoutUrl,
  getSyiarBadgeTier,
  redeemLifetimeLicenseCode,
  type FamilyLicenseAndSyiarInfo,
} from '../../lib/lifetimeAndSyiar';
import {
  evaluateLifetimeAccess,
  FREE_DAILY_SCAN_LIMIT,
  LIFETIME_DAILY_SCAN_LIMIT,
  LIFETIME_GRACE_PERIOD_DAYS,
} from '../../lib/lifetimeGate';
import { callGas, getSessionToken, isDevSandboxToken } from '../../lib/gasClient';
import {
  isSingleToMarriedTransition,
  type SingleToMarriedPreservationPlan,
} from '../../lib/lifePhaseTransition';
import { SingleToMarriedTransitionModal } from './SingleToMarriedTransitionModal';
import { MicroCelebrationBurst } from '../ui/MicroCelebration';
import { SyiarPayoutPanel } from './SyiarPayoutPanel';
import { StarterKitShareCard } from '../syiar/StarterKitShareCard';
import { formatFamiliesHelpedSentence } from '../../lib/habitAchievements';
import { MatIcon } from '../ui/StitchGraphics';
import { MoneyText } from '../ui/MoneyText';
import { LifetimeWelcomeModal } from './LifetimeWelcomeModal';

export function LifePhaseAndLifetimePanel() {
  const { user, journey, updateLifePhase, showToast, setActiveTab, hasRegisteredPin, openPinSetup } = useApp();
  const isSandbox = isDevSandboxToken(getSessionToken());
  const [updatingPhase, setUpdatingPhase] = useState(false);
  const [info, setInfo] = useState<FamilyLicenseAndSyiarInfo | null>(null);
  const [licenseInput, setLicenseInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [checkingAutoStatus, setCheckingAutoStatus] = useState(false);
  const [vipGuideOpen, setVipGuideOpen] = useState(false);

  const handleCheckAutoActivation = async () => {
    if (!user?.family_id || checkingAutoStatus) return;
    setCheckingAutoStatus(true);
    try {
      const fresh = await fetchFamilyLicenseAndSyiar(user.family_id);
      if (fresh) {
        setInfo(fresh);
        const freshAccess = evaluateLifetimeAccess({
          licenseTier: fresh.license_tier,
          familyCreatedAt: fresh.family_created_at,
          accountCreatedAt: user.created_at,
        });
        if (freshAccess.isLifetime) {
          showToast('Alhamdulillah! Lisensi Sakuruma Lifetime sudah aktif untuk rumah Anda.', 'success');
          return;
        }
      }
      showToast(
        'Status masih Sakuruma Dasar. Pembayaran Lynk.id biasanya aktif dalam 5–15 detik — pastikan email pembelian sama dengan email login Sakuruma.',
        'info'
      );
    } finally {
      setCheckingAutoStatus(false);
    }
  };
  const [copiedSyiar, setCopiedSyiar] = useState(false);
  const [customAffiliateUrl, setCustomAffiliateUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem('sakuruma_lynk_affiliate_url_v1') || '';
    } catch {
      return '';
    }
  });
  const saveAffiliateUrl = (val: string) => {
    setCustomAffiliateUrl(val);
    try {
      window.localStorage.setItem('sakuruma_lynk_affiliate_url_v1', val.trim());
    } catch {
      // ignore
    }
  };
  const [pendingMarriedPhase, setPendingMarriedPhase] = useState<LifePhase | null>(null);
  const [marriedBurst, setMarriedBurst] = useState(0);

  const familyId = user?.family_id || '';
  const currentPhase = journey?.life_phase || 'NEWLYWED';
  const currentLevel = journey?.current_level || 1;
  const currentLevelMeta = EXPERIENCE_LEVELS.find((l) => l.level === currentLevel) || EXPERIENCE_LEVELS[0];

  useEffect(() => {
    if (!familyId) return;
    let active = true;
    void fetchFamilyLicenseAndSyiar(familyId).then((res) => {
      if (active) setInfo(res);
    });
    return () => {
      active = false;
    };
  }, [familyId]);

  const handlePhaseChange = async (phase: LifePhase) => {
    if (phase === currentPhase || updatingPhase) return;
    if (isSingleToMarriedTransition(currentPhase, phase)) {
      setPendingMarriedPhase(phase);
      return;
    }
    setUpdatingPhase(true);
    try {
      await updateLifePhase(phase);
    } finally {
      setUpdatingPhase(false);
    }
  };

  const handleConfirmMarriedTransition = async (plan: SingleToMarriedPreservationPlan) => {
    if (!pendingMarriedPhase) return;
    setUpdatingPhase(true);
    try {
      // Pastikan seluruh dompet lama sebelum menikah ditandai PERSONAL agar riwayat lama tetap utuh & pribadi
      for (const wallet of plan.walletsToMarkPersonal) {
        await callGas('wallet.update_meta', {
          wallet_id: wallet.wallet_id,
          visibility: 'PERSONAL',
          ownership_type: 'PERSONAL',
        });
      }
      await updateLifePhase(pendingMarriedPhase);
      setPendingMarriedPhase(null);
      setMarriedBurst((c) => c + 1);
      showToast(
        'Selamat menempuh babak baru! Seluruh riwayat lamamu tetap utuh & terjaga sebagai Pribadi (PERSONAL).',
        'success'
      );
    } finally {
      setUpdatingPhase(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseInput.trim() || redeeming) return;
    setRedeeming(true);
    const res = await redeemLifetimeLicenseCode(licenseInput);
    setRedeeming(false);
    if (res.ok) {
      setLicenseInput('');
      showToast(res.message, 'success');
      if (familyId) {
        const refreshed = await fetchFamilyLicenseAndSyiar(familyId);
        setInfo(refreshed);
      }
    } else {
      showToast(res.message, 'error');
    }
  };

  const access = evaluateLifetimeAccess({
    licenseTier: info?.license_tier,
    familyCreatedAt: info?.family_created_at,
  });
  const isLifetime = access.isLifetime;
  const referralCode = info?.referral_code || (user?.invite_code ? `SYIAR-${user.invite_code}` : 'SYIAR-SAKURUMA');
  const shareUrl = buildSyiarShareUrl(referralCode);
  const badge = getSyiarBadgeTier(info?.total_signups_helped || 0);

  const handleCopySyiar = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedSyiar(true);
      window.setTimeout(() => setCopiedSyiar(false), 2000);
      showToast('Tautan Syiar Sakuruma berhasil disalin.', 'success');
    } catch {
      showToast('Salin tautan secara manual dari kotak di bawah.', 'info');
    }
  };

  return (
    <div className="relative space-y-6">
      <MicroCelebrationBurst triggerKey={marriedBurst} moment="MARRIED_MILESTONE" />
      <LifetimeWelcomeModal
        open={vipGuideOpen}
        familyId={user?.family_id}
        userEmail={user?.email}
        familyName={user?.family_name}
        isDriveConnected={
          user?.storage_mode === 'BYO_OAUTH_DRIVE' || user?.storage_mode === 'BYO_SHEETS'
        }
        hasPinConfigured={hasRegisteredPin}
        onClose={() => setVipGuideOpen(false)}
        onConnectDrive={() => {
          setVipGuideOpen(false);
          setActiveTab('storage');
        }}
        onSetupPrivacy={() => {
          setVipGuideOpen(false);
          openPinSetup();
        }}
        onTryVoice={() => {
          setVipGuideOpen(false);
          setActiveTab('dashboard');
        }}
        onOpenCouple={() => {
          setVipGuideOpen(false);
          setActiveTab('couple');
        }}
      />

      <SingleToMarriedTransitionModal
        open={Boolean(pendingMarriedPhase)}
        targetPhase={pendingMarriedPhase}
        currentUserId={user?.user_id}
        storageMode={user?.storage_mode}
        onCancel={() => setPendingMarriedPhase(null)}
        onConfirm={handleConfirmMarriedTransition}
      />
      {/* 1. Lintas Fase Hidup & Progres Level */}
      <section className="card-surface rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Perjalanan Adaptif
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              Fase Hidup &amp; Level Saat Ini
            </h2>
            <p className="mt-1 text-xs text-muted">
              Beralih fase kapan saja (misal dari Mandiri ke Serumah saat menikah) tanpa kehilangan
              data maupun progres levelmu.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-elevated px-3 py-1 text-xs font-semibold text-ink">
            <MatIcon name="military_tech" size={15} className="text-accent" />
            <span>
              Lv.{currentLevel} · {currentLevelMeta.badge}
            </span>
          </span>
        </div>

        {isLegacyPrivacyFirstPhase(currentPhase) && (
          <div
            data-testid="legacy-privacy-phase-banner"
            className="mt-4 rounded-2xl border border-warning/30 bg-warning-soft/70 p-3.5 text-xs leading-relaxed text-ink"
          >
            <strong className="font-bold">Pilih fase hidup baru Anda:</strong> Opsi lama{' '}
            <em>Keluarga Privasi Penuh</em> telah disederhanakan. Silakan pilih salah satu fase di
            bawah ini (Individu, Pasangan Baru, atau Keluarga Muda) agar tampilan dan rekomendasi
            menyesuaikan kebutuhan Anda.
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {LIFE_PHASE_OPTIONS.map((opt) => {
            const active = currentPhase === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={updatingPhase}
                onClick={() => void handlePhaseChange(opt.id)}
                className={`tactile flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-accent bg-accent-soft/35'
                    : 'border-line/70 bg-canvas/50 hover:border-ink/20 hover:bg-surface'
                }`}
              >
                <MatIcon
                  name={opt.icon}
                  size={19}
                  className={active ? 'mt-0.5 text-accent' : 'mt-0.5 text-muted'}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink">{opt.title}</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{opt.subtitle}</p>
                </div>
                {active && <MatIcon name="check_circle" size={18} className="shrink-0 text-accent" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Akses Lifetime (Tanpa Mengganggu Pengguna Gratis Selamanya) */}
      <section className="card-surface rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-pastel-sage-ink">
              Dukungan &amp; Kepemilikan
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              {isLifetime ? 'Sakuruma Serumah Lifetime Aktif' : 'Sakuruma Dasar · Gratis Selamanya'}
            </h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
              {isLifetime
                ? 'Terima kasih telah mendukung pengembangan independen Sakuruma. Seluruh anggota serumah Anda mendapatkan akses penuh selamanya.'
                : 'Seluruh fitur inti pencatatan, Google Drive pribadi, dan perjalanan level gratis selamanya tanpa iklan. Upgrade 1× bayar hanya jika Anda ingin membuka paket keluarga lengkap & mendukung pengembangan.'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              isLifetime
                ? 'bg-pastel-sage text-pastel-sage-ink'
                : 'bg-elevated text-ink'
            }`}
          >
            <MatIcon name={isLifetime ? 'verified' : 'favorite'} size={15} />
            <span>{isLifetime ? 'Lifetime Serumah' : 'Gratis Selamanya'}</span>
          </span>
        </div>

        {isLifetime && (
          <div className="mt-4 flex flex-col gap-3">
            <div
              data-testid="lifetime-vip-quiet-summary"
              className="flex flex-wrap gap-2 text-[11px] font-semibold text-pastel-sage-ink"
            >
              <span className="inline-flex items-center gap-1 rounded-full border border-pastel-sage-line bg-pastel-sage/45 px-3 py-1">
                <MatIcon name="check_circle" size={13} />
                <span>Google Drive 1-Klik Aktif</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-pastel-sage-line bg-pastel-sage/45 px-3 py-1">
                <MatIcon name="check_circle" size={13} />
                <span>Catat Suara Gemini AI Aktif</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-pastel-sage-line bg-pastel-sage/45 px-3 py-1">
                <MatIcon name="check_circle" size={13} />
                <span>{LIFETIME_DAILY_SCAN_LIMIT}× Scan Struk AI/Hari · Maks 5 Anggota</span>
              </span>
            </div>
            <div>
              <button
                type="button"
                data-testid="reopen-vip-welcome-btn"
                onClick={() => setVipGuideOpen(true)}
                className="tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3.5 py-1.5 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent"
              >
                <MatIcon name="checklist" size={15} className="text-pastel-sage-ink" />
                <span>Buka Panduan Aktivasi VIP (3 Langkah)</span>
              </button>
            </div>
          </div>
        )}

        {access.inGracePeriod && !isLifetime && (
          <div className="mt-4 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-100">
            <div className="flex items-start gap-2">
              <MatIcon name="hourglass_top" size={16} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <div>
                <p className="font-semibold">
                  Masa Transisi Ramah Aktif ({access.graceDaysRemaining} hari tersisa)
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                  Agar keluarga Anda bisa mencoba dengan tenang selama {LIFETIME_GRACE_PERIOD_DAYS} hari pertama, kuota
                  scan struk AI ({LIFETIME_DAILY_SCAN_LIMIT}×/hari) dan cetak Laporan Bulanan A4 sedang terbuka penuh.
                  Setelah masa transisi selesai, fitur pencatatan inti tetap gratis selamanya.
                </p>
              </div>
            </div>
          </div>
        )}

        {!isLifetime && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line/70 bg-canvas/60 p-4">
              <div className="text-xs font-bold text-ink">Sakuruma Dasar</div>
              <div className="mt-1 text-lg font-bold text-ink">Rp 0 · Selamanya</div>
              <ul className="mt-2.5 space-y-1.5 text-xs text-muted">
                <li>• Catat transaksi, dompet, anggaran &amp; Uang Aman gratis selamanya</li>
                <li>• Data transaksi di Google Drive sendiri (tanpa iklan)</li>
                <li>• Scan struk AI {FREE_DAILY_SCAN_LIMIT}×/hari &amp; ringkasan laporan bulanan</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-accent/45 bg-surface p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-accent">Sakuruma Serumah Lifetime</span>
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                  1× Bayar
                </span>
              </div>
              <div className="mt-1 text-lg font-bold text-ink">Akses Selamanya · Maks 5 Anggota</div>
              <ul className="mt-2.5 space-y-1.5 text-xs text-muted">
                <li>• <strong>Hubungkan Google Drive Otomatis (1-Klik)</strong> tanpa salin kode</li>
                <li>• <strong>Catat Cepat Suara (Speech-to-Text + Gemini AI)</strong></li>
                <li>• Scan struk AI hingga {LIFETIME_DAILY_SCAN_LIMIT}×/hari &amp; Cetak Laporan A4</li>
                <li>• 1 lisensi untuk seluruh keluarga serumah (maks 5 anggota)</li>
              </ul>
              <a
                href={getLifetimeCheckoutUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
              >
                <span>Beli Akses Lifetime di Lynk.id</span>
                <MatIcon name="open_in_new" size={15} />
              </a>
            </div>
          </div>
        )}

        {!isLifetime && (
          <form onSubmit={(e) => void handleRedeem(e)} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="Sudah punya kode lisensi? Masukkan di sini (SKRM-LIFE-...)"
              className="h-11 flex-1 rounded-xl border border-line bg-canvas px-3.5 font-mono text-xs uppercase text-ink placeholder:font-sans placeholder:normal-case placeholder:text-muted/60 focus:border-accent"
            />
            <button
              type="submit"
              disabled={redeeming || !licenseInput.trim()}
              className="tactile inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-5 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <MatIcon name="vpn_key" size={16} />
              <span>{redeeming ? 'Memverifikasi...' : 'Aktifkan Kode'}</span>
            </button>
          </form>
        )}

        {!isLifetime && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/70 bg-canvas/60 px-3.5 py-2.5 text-[11px]">
            <span className="text-muted">
              Baru saja bayar di Lynk.id? Lisensi biasanya aktif otomatis dalam 5–15 detik.
            </span>
            <button
              type="button"
              disabled={checkingAutoStatus}
              onClick={() => void handleCheckAutoActivation()}
              className="tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <MatIcon name="refresh" size={14} className={checkingAutoStatus ? 'animate-spin' : ''} />
              <span>{checkingAutoStatus ? 'Menyinkronkan...' : 'Segarkan Status Lisensi'}</span>
            </button>
          </div>
        )}
      </section>

      {/* 3. Program Apresiasi Syiar & Jariyah (Single-Tier, Anti-MLM) */}
      <section className="card-surface rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Berbagi Kebaikan · Program Affiliate Lynk.id
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              Bagikan Sakuruma &amp; Dapatkan Komisi Langsung di Lynk.id
            </h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
              Program Berbagi Kebaikan kini mengikuti aturan resmi <strong>Lynk.id Affiliate</strong>.
              Daftar gratis sebagai affiliator produk digital Sakuruma di Lynk.id, bagikan tautan
              afiliasimu, dan terima komisi otomatis langsung di dashboard Lynk.id setiap ada pembelian.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pastel-sage/75 px-3 py-1 text-xs font-semibold text-pastel-sage-ink">
            <MatIcon name="spa" size={14} />
            <span>{badge.title}</span>
          </span>
        </div>

        {/* TAHAP 13.3: Kalimat dampak nyata dari data Supabase (tanpa angka fiktif) */}
        <div
          data-testid="families-helped-banner"
          className="mt-4 flex items-center gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/45 px-4 py-3 text-xs font-semibold text-pastel-sage-ink"
        >
          <MatIcon name="volunteer_activism" size={18} className="shrink-0" />
          <span>{formatFamiliesHelpedSentence(info?.total_signups_helped ?? 0)}</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-canvas p-3.5">
            <div className="text-[11px] text-muted">Keluarga Terbantu</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-ink">
              {info?.total_signups_helped ?? 0}
            </div>
          </div>
          <div className="rounded-2xl bg-canvas p-3.5">
            <div className="text-[11px] text-muted">Upgrade Lifetime</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-ink">
              {info?.total_lifetime_referrals ?? 0}
            </div>
          </div>
          <div className="rounded-2xl bg-canvas p-3.5">
            <div className="text-[11px] text-muted">Total Apresiasi</div>
            <div className="mt-1 text-lg font-bold text-income">
              <MoneyText amount={info?.total_appreciation_idr ?? 0} />
            </div>
          </div>
        </div>

        {/* Kotak Aktivasi Affiliate Lynk.id */}
        <div className="mt-4 rounded-2xl border border-pastel-peach-line bg-gradient-to-br from-pastel-peach/45 via-surface to-pastel-butter/35 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <MatIcon name="storefront" size={16} className="text-accent" />
                <span>Komisi Otomatis via Lynk.id Affiliate</span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
                1) Buka produk Sakuruma di Lynk.id · 2) Aktifkan &amp; salin link Affiliate Anda ·
                3) Tempel di kolom bawah agar tombol WhatsApp &amp; Starter Kit memakai link komisi Anda.
              </p>
            </div>
            <a
              href={getLifetimeCheckoutUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="tactile inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-xs hover:opacity-95"
            >
              <MatIcon name="open_in_new" size={15} />
              <span>Ambil Link Affiliate Lynk.id</span>
            </a>
          </div>

          <div className="mt-3 flex flex-col gap-1.5">
            <label htmlFor="lynk-affiliate-input" className="text-[11px] font-bold text-ink">
              Tautan Affiliate Lynk.id Anda (opsional)
            </label>
            <input
              id="lynk-affiliate-input"
              type="url"
              value={customAffiliateUrl}
              onChange={(e) => saveAffiliateUrl(e.target.value)}
              placeholder="Contoh: https://lynk.id/levelupmedia/sakuruma?ref=namaanda"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted/60 focus:border-accent"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="flex h-11 flex-1 items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3.5">
            <span className="truncate font-mono text-xs text-ink">{customAffiliateUrl.trim() || shareUrl}</span>
            <button
              type="button"
              onClick={() => void handleCopySyiar()}
              className="shrink-0 text-xs font-semibold text-accent hover:underline"
            >
              {copiedSyiar ? 'Tersalin' : 'Salin'}
            </button>
          </div>
          <a
            href={buildWhatsAppSyiarUrl(referralCode, user?.display_name)}
            target="_blank"
            rel="noopener noreferrer"
            className="tactile inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-income px-5 text-xs font-semibold text-white"
          >
            <MatIcon name="share" size={16} />
            <span>Bagikan via WhatsApp</span>
          </a>
        </div>

        {/* TAHAP 13.1: Starter Kit Tanpa Nominal (Pasutri Baru, Dana Pendidikan, Single) + Link Undangan */}
        <StarterKitShareCard
          inviteUrl={shareUrl}
          senderName={user?.display_name}
          showToast={showToast}
        />

        {/* TAHAP 5.2: Alur klaim & status pencairan apresiasi Syiar */}
        {familyId && (
          <SyiarPayoutPanel
            familyId={familyId}
            isSandbox={isSandbox}
            showToast={showToast}
          />
        )}
      </section>
    </div>
  );
}
