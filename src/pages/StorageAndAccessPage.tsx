import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatDateTimeId, formatIdr } from '../lib/format';
import { buildFamilyInviteUrl, buildWhatsAppInviteUrl } from '../lib/inviteLink';
import { callGas, getSessionToken, isDevSandboxToken, isGasSuccess, setActiveGasApiUrl } from '../lib/gasClient';
import type { WalletRecord } from '../types/contract';
import {
  disconnectGoogleDriveOAuth,
  getDriveConnectionStatus,
  startGoogleDriveOAuth,
  type DriveConnectionStatus,
} from '../lib/driveOAuthAdapter';
import { MatIcon, SectionHeaderBadge } from '../components/ui/StitchGraphics';
import { AccountPasswordCard } from '../components/security/AccountPasswordCard';
import { AdminGameTopicsPanel } from '../components/security/AdminGameTopicsPanel';
import { SuperAdminLicensePanel } from '../components/security/SuperAdminLicensePanel';
import { SmartIntegrationsCard } from '../components/integrations/SmartIntegrationsCard';
import { LifePhaseAndLifetimePanel } from '../components/settings/LifePhaseAndLifetimePanel';
import { fetchFamilyLicenseAndSyiar, getLifetimeCheckoutUrl } from '../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../lib/lifetimeGate';
import { buildGoogleSpreadsheetUrl } from '../lib/kotakAmanah';
import { DriveMemoryMigrationCard } from '../components/storage/DriveMemoryMigrationCard';
import { DataLocationDiagramCard } from '../components/storage/DataLocationDiagramCard';
import { PrivacyFeatureSwitchesCard } from '../components/storage/PrivacyFeatureSwitchesCard';
import { KotakAmanahCard } from '../components/storage/KotakAmanahCard';
import {
  loadPrivacyFeatureToggles,
  subscribePrivacyFeatureToggles,
  type PrivacyFeatureToggles,
} from '../lib/featureToggles';
import { getCachedGas } from '../lib/gasClient';
import type { AppConfigData } from '../types/contract';
import {
  deleteTrialTransaction,
  fetchTrialTransactions,
  getPlatformAdminStats,
  insertTrialTransaction,
  type PlatformAdminStats,
  type TrialTransactionRow,
  updateFamilyStorageConnection,
} from '../lib/supabaseClient';

const FAMILY_ROLE_LABEL: Record<string, string> = {
  KEPALA_KELUARGA: 'Kepala Keluarga / Suami',
  ISTRI: 'Istri / Pasangan',
  ANAK: 'Anak (Dompet Pribadi)',
  PENDING: 'Menunggu Pengaturan',
};

export default function StorageAndAccessPage() {
  const { user, monthKey, refreshSupabaseProfile, showToast, triggerRefresh } = useApp();
  const isHead =
    user?.family_role === 'KEPALA_KELUARGA' || user?.platform_role === 'SUPER_ADMIN';
  const isSuperAdmin = user?.platform_role === 'SUPER_ADMIN';
  const storageMode = user?.storage_mode || 'TRIAL';
  const trialLimit = user?.trial_tx_limit || 100;

  const [privacyToggles, setPrivacyToggles] = useState<PrivacyFeatureToggles>(() =>
    loadPrivacyFeatureToggles()
  );
  useEffect(() => {
    return subscribePrivacyFeatureToggles(setPrivacyToggles);
  }, []);

  const [trialRows, setTrialRows] = useState<TrialTransactionRow[]>([]);
  const [loadingTrial, setLoadingTrial] = useState(false);

  // Quick Trial entry form
  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [walletName, setWalletName] = useState('Kas Utama');
  const [categoryLabel, setCategoryLabel] = useState('Makan & Minum');
  const [note, setNote] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // BYO Google Sheets connection form
  const [gasUrlInput, setGasUrlInput] = useState(user?.gas_webapp_url || '');
  const [sheetIdInput, setSheetIdInput] = useState(user?.spreadsheet_id || '');
  const [savingConn, setSavingConn] = useState(false);

  // Super Admin platform stats (aggregate only, zero personal transaction peek)
  const [adminStats, setAdminStats] = useState<PlatformAdminStats | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [driveStatus, setDriveStatus] = useState<DriveConnectionStatus>({ connected: false });
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [canUseAutoDrive, setCanUseAutoDrive] = useState<boolean>(() => isDevSandboxToken(getSessionToken()));
  const [checkingLicense, setCheckingLicense] = useState(false);
  const handleCheckLynkLicenseStatus = useCallback(async () => {
    if (!user?.family_id || checkingLicense) return;
    setCheckingLicense(true);
    try {
      await refreshSupabaseProfile();
      const info = await fetchFamilyLicenseAndSyiar(user.family_id);
      if (info) {
        const evalRes = evaluateLifetimeAccess({
          licenseTier: info.license_tier,
          familyCreatedAt: info.family_created_at,
          accountCreatedAt: user.created_at,
        });
        setCanUseAutoDrive(evalRes.canUseAutoDriveConnect);
        if (evalRes.isLifetime) {
          showToast('Alhamdulillah! Lisensi Sakuruma Lifetime sudah aktif untuk rumah Anda.', 'success');
          triggerRefresh();
          return;
        }
      }
      showToast(
        'Status masih Sakuruma Dasar. Pembayaran Lynk.id biasanya aktif otomatis dalam 5–15 detik — pastikan email pembelian sama dengan email login Anda.',
        'info'
      );
    } finally {
      setCheckingLicense(false);
    }
  }, [user?.family_id, user?.created_at, checkingLicense, refreshSupabaseProfile, showToast, triggerRefresh]);
  useEffect(() => {
    if (isDevSandboxToken(getSessionToken())) {
      setCanUseAutoDrive(true);
      return;
    }
    if (!user?.family_id) return;
    let active = true;
    void fetchFamilyLicenseAndSyiar(user.family_id).then((info) => {
      if (!active || !info) return;
      const evalRes = evaluateLifetimeAccess({
        licenseTier: info.license_tier,
        familyCreatedAt: info.family_created_at,
        accountCreatedAt: user.created_at,
      });
      setCanUseAutoDrive(evalRes.canUseAutoDriveConnect);
    });
    return () => {
      active = false;
    };
  }, [user?.family_id, user?.created_at]);
  const [migrateTrialToDrive, setMigrateTrialToDrive] = useState(true);

  const loadTrial = useCallback(async () => {
    if (!user?.family_id) return;
    setLoadingTrial(true);
    const rows = await fetchTrialTransactions(user.family_id);
    setTrialRows(rows);
    setLoadingTrial(false);
  }, [user?.family_id]);

  useEffect(() => {
    void loadTrial();
    void getDriveConnectionStatus().then(setDriveStatus);
  }, [loadTrial, storageMode]);

  useEffect(() => {
    setGasUrlInput(user?.gas_webapp_url || '');
    setSheetIdInput(user?.spreadsheet_id || '');
  }, [user?.gas_webapp_url, user?.spreadsheet_id]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    void getPlatformAdminStats().then((stats) => {
      if (stats) setAdminStats(stats);
    });
  }, [isSuperAdmin]);

  const copyInviteCode = async () => {
    if (!user?.invite_code) return;
    try {
      await navigator.clipboard.writeText(user.invite_code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
      showToast(`Kode undangan ${user.invite_code} disalin.`, 'success');
    } catch {
      showToast('Gagal menyalin kode. Salin manual dari layar.', 'info');
    }
  };

  const copyInviteLink = async () => {
    if (!user?.invite_code) return;
    const url = buildFamilyInviteUrl(user.invite_code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
      showToast('Link undangan keluarga disalin! Pasangan/anak cukup klik link untuk langsung gabung.', 'success');
    } catch {
      showToast('Gagal menyalin link undangan.', 'error');
    }
  };

  const shareInviteViaWhatsApp = () => {
    if (!user?.invite_code) return;
    const url = buildFamilyInviteUrl(user.invite_code);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `Undangan ${user.family_name || 'Keluarga Sakuruma'}`,
          text: `Gabung ke ${user.family_name || 'rumah keluarga kita'} di Sakuruma! Kode otomatis terisi:`,
          url,
        })
        .catch(() => {
          window.open(buildWhatsAppInviteUrl(user.family_name, user.invite_code || ''), '_blank', 'noopener,noreferrer');
        });
      return;
    }
    window.open(buildWhatsAppInviteUrl(user.family_name, user.invite_code), '_blank', 'noopener,noreferrer');
  };

  const handleAddTrialTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.family_id) return;
    const numeric = Math.round(Number(amount.replace(/[^\d]/g, '')));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showToast('Nominal harus lebih dari 0.', 'error');
      return;
    }
    setSavingTx(true);
    // Gunakan jalur RPC kanonik (callGas tx.create) di mode TRIAL agar saldo dompet & dashboard 100% sinkron
    let savedOk = false;
    let errMsg = '';
    if (storageMode === 'TRIAL') {
      const wRes = await callGas<{ wallets: WalletRecord[] }>('wallet.list');
      const activeWallets = isGasSuccess(wRes)
        ? (wRes.data.wallets || []).filter((w) => w.status === 'ACTIVE')
        : [];
      const matchedWallet =
        activeWallets.find((w) => w.name.toLowerCase() === walletName.trim().toLowerCase()) ||
        activeWallets[0];
      const toWallet =
        txType === 'TRANSFER'
          ? activeWallets.find((w) => w.wallet_id !== matchedWallet?.wallet_id)
          : undefined;
      if (matchedWallet && (txType !== 'TRANSFER' || toWallet)) {
        const txRes = await callGas('tx.create', {
          tx_type: txType,
          wallet_id: matchedWallet.wallet_id,
          to_wallet_id: toWallet?.wallet_id ?? null,
          category_key:
            categoryLabel
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '') || 'lainnya',
          amount: numeric,
          note: note.trim(),
        });
        savedOk = isGasSuccess(txRes);
        errMsg = txRes.message || '';
      } else {
        const res = await insertTrialTransaction({
          family_id: user.family_id,
          user_id: user.user_id,
          tx_type: txType,
          wallet_name: walletName.trim() || 'Kas Utama',
          category_label: categoryLabel.trim() || 'Lainnya',
          amount: numeric,
          note: note.trim(),
        });
        savedOk = res.ok;
        errMsg = res.error || '';
      }
    } else {
      const res = await insertTrialTransaction({
        family_id: user.family_id,
        user_id: user.user_id,
        tx_type: txType,
        wallet_name: walletName.trim() || 'Kas Utama',
        category_label: categoryLabel.trim() || 'Lainnya',
        amount: numeric,
        note: note.trim(),
      });
      savedOk = res.ok;
      errMsg = res.error || '';
    }
    setSavingTx(false);
    if (!savedOk) {
      showToast(errMsg || 'Gagal menyimpan transaksi uji coba.', 'error');
      return;
    }
    setAmount('');
    setNote('');
    showToast('Transaksi uji coba tersimpan & saldo dompet diperbarui.', 'success');
    triggerRefresh();
    await loadTrial();
  };

  const handleDeleteTrialTx = async (id: string) => {
    if (storageMode === 'TRIAL') {
      const res = await callGas('tx.archive', { tx_id: id });
      if (isGasSuccess(res)) {
        setTrialRows((prev) => prev.filter((r) => r.id !== id));
        triggerRefresh();
        showToast('Transaksi uji coba diarsipkan & saldo dompet dikembalikan.', 'info');
        return;
      }
    }
    const ok = await deleteTrialTransaction(id);
    if (ok) {
      setTrialRows((prev) => prev.filter((r) => r.id !== id));
      triggerRefresh();
      showToast('Transaksi uji coba dihapus.', 'info');
    }
  };

  const handleSaveByoSheets = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = gasUrlInput.trim();
    if (!cleanUrl.startsWith('https://script.google.com/macros/s/') || !cleanUrl.endsWith('/exec')) {
      showToast('URL harus berupa Google Apps Script Web App (.../exec).', 'error');
      return;
    }
    setSavingConn(true);
    const res = await updateFamilyStorageConnection('BYO_SHEETS', cleanUrl, sheetIdInput.trim());
    setSavingConn(false);
    if (!res.ok) {
      showToast(res.error || 'Gagal menyimpan koneksi Google Sheets.', 'error');
      return;
    }
    setActiveGasApiUrl(cleanUrl);
    showToast('Google Sheets pribadi terhubung! Seluruh rumah kini memakai database sendiri.', 'success');
    await refreshSupabaseProfile();
    triggerRefresh();
  };

  const handleReconnectDriveToken = async () => {
    setConnectingDrive(true);
    const res = await startGoogleDriveOAuth(false);
    if (!res.ok || !res.authUrl) {
      setConnectingDrive(false);
      showToast(res.error || 'Gagal memperbarui token Google Drive.', 'error');
      return;
    }
    window.location.href = res.authUrl;
  };

  const handleStartDriveOAuth = async () => {
    setConnectingDrive(true);
    const res = await startGoogleDriveOAuth(migrateTrialToDrive);
    if (!res.ok || !res.authUrl) {
      setConnectingDrive(false);
      showToast(res.error || 'Gagal memulai koneksi Google Drive.', 'error');
      return;
    }
    window.location.href = res.authUrl;
  };

  const handleDisconnectDrive = async () => {
    setConnectingDrive(true);
    const res = await disconnectGoogleDriveOAuth();
    setConnectingDrive(false);
    if (!res.ok) {
      showToast(res.error || 'Gagal memutuskan koneksi Google Drive.', 'error');
      return;
    }
    setDriveStatus({ connected: false });
    showToast('Koneksi Google Drive diputus. File di Drive tetap milik Anda.', 'info');
    await refreshSupabaseProfile();
    triggerRefresh();
  };

  const handleSwitchBackTrial = async () => {
    setSavingConn(true);
    const res = await updateFamilyStorageConnection('TRIAL', '', '');
    setSavingConn(false);
    if (res.ok) {
      setActiveGasApiUrl(null);
      setDriveStatus({ connected: false });
      showToast('Kembali ke Mode Uji Coba.', 'info');
      await refreshSupabaseProfile();
      triggerRefresh();
    }
  };

  const handleExportTrialCsv = () => {
    if (trialRows.length === 0) {
      showToast('Belum ada transaksi uji coba untuk diekspor.', 'info');
      return;
    }
    const header = ['occurred_at', 'tx_type', 'wallet_name', 'category_label', 'amount', 'note'];
    const lines = [
      header.join(','),
      ...trialRows.map((r) =>
        [
          r.occurred_at,
          r.tx_type,
          `"${(r.wallet_name || '').replace(/"/g, '""')}"`,
          `"${(r.category_label || '').replace(/"/g, '""')}"`,
          String(r.amount),
          `"${(r.note || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakuruma-trial-backup-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup CSV transaksi uji coba diunduh (siap impor ke Google Sheets).', 'success');
  };

  const quotaPct = Math.min(100, Math.round((trialRows.length / trialLimit) * 100));
  const activeSpreadsheetUrl = buildGoogleSpreadsheetUrl(
    driveStatus.spreadsheet_id || user?.spreadsheet_id || null
  );
  const isDriveConnected = storageMode === 'BYO_OAUTH_DRIVE' || storageMode === 'BYO_SHEETS';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3.5">
        <SectionHeaderBadge icon="cloud_done" tone="sage" size={22} />
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Privasi &amp; Database Rumah
          </p>
          <h1 className="mt-0.5 text-[28px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
            Penyimpanan Data &amp; Keluarga
          </h1>
          <p className="mt-1 text-sm text-muted">
            Kelola kode undangan anggota rumah, Mode Uji Coba gratis, atau sambungkan Google Sheets &amp;
            Drive pribadi Anda.
          </p>
        </div>
      </div>

      {/* P4: Trust Bar Google Drive Pribadi + Pintasan 1-Klik Buka Spreadsheet */}
      {isDriveConnected && activeSpreadsheetUrl && (
        <section
          data-testid="storage-drive-trust-bar"
          className="card-surface flex flex-col gap-3 rounded-2xl border border-pastel-sage-line bg-pastel-sage/45 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-sage-ink shadow-xs">
              <MatIcon name="verified_user" size={19} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <p className="text-xs font-bold text-pastel-sage-ink sm:text-sm">
                  Tersimpan aman di Google Drive pribadi Anda
                </p>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                Seluruh catatan transaksi tersimpan langsung di Google Sheets milik Anda sendiri
                {driveStatus.google_email ? ` (${driveStatus.google_email})` : ''} — bukan di server pihak ketiga.
              </p>
            </div>
          </div>
          <a
            href={activeSpreadsheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tactile inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-xs hover:opacity-95"
          >
            <MatIcon name="table_view" size={16} />
            <span>Buka Spreadsheet</span>
            <MatIcon name="open_in_new" size={14} />
          </a>
        </section>
      )}

      {/* Super Admin Platform Panel (role diverifikasi server-side via platform_role === 'SUPER_ADMIN') */}
      {isSuperAdmin && adminStats && (
        <section className="card-surface rounded-2xl border border-pastel-peach-line bg-pastel-peach/45 p-5">
          <div className="flex items-center gap-2 text-pastel-peach-ink">
            <MatIcon name="shield" size={20} />
            <h2 className="text-xs font-bold uppercase tracking-wider sm:text-sm">
              Panel Admin Utama Sakuruma (Agregat Tanpa Intip Transaksi)
            </h2>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <span className="text-[11px] font-semibold text-muted">Total Rumah</span>
              <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                {adminStats.total_families}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <span className="text-[11px] font-semibold text-muted">Total Anggota</span>
              <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                {adminStats.total_users}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <span className="text-[11px] font-semibold text-muted">Mode Uji Coba</span>
              <p className="mt-1 text-2xl font-bold text-warning tabular-nums">
                {adminStats.trial_families}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <span className="text-[11px] font-semibold text-muted">BYO Google Sheets</span>
              <p className="mt-1 text-2xl font-bold text-income tabular-nums">
                {adminStats.byo_sheets_families}
              </p>
            </div>
          </div>
        </section>
      )}

      {isSuperAdmin && <SuperAdminLicensePanel />}

      {isSuperAdmin && <AdminGameTopicsPanel />}

      {/* Tambah / Edit Kata Sandi Login (Tersedia untuk Semua Anggota Keluarga) */}
      <AccountPasswordCard />

      {/* Family Identity & Invite Code Card */}
      <section className="card-surface grid grid-cols-1 gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">Rumah Aktif</span>
          <h2 className="text-lg font-bold text-ink">{user?.family_name || 'Rumah Sakuruma'}</h2>
          <p className="text-xs text-muted">
            Peran Anda:{' '}
            <strong className="text-ink">
              {FAMILY_ROLE_LABEL[user?.family_role || 'PENDING'] || user?.family_role}
            </strong>
          </p>
          <span
            className={`mt-2 inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              storageMode === 'BYO_SHEETS' || storageMode === 'BYO_OAUTH_DRIVE'
                ? 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink'
                : 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink'
            }`}
          >
            {storageMode === 'BYO_OAUTH_DRIVE' ? (
              <>
                <MatIcon name="check_circle" size={16} />
                <span>Database Aktif: Google Drive 1-Klik (Unlimited)</span>
              </>
            ) : storageMode === 'BYO_SHEETS' ? (
              <>
                <MatIcon name="check_circle" size={16} />
                <span>Database Aktif: Google Sheets Apps Script (Unlimited)</span>
              </>
            ) : (
              <>
                <MatIcon name="cloud" size={16} />
                <span>Mode Uji Coba ({trialRows.length}/{trialLimit} transaksi)</span>
              </>
            )}
          </span>
        </div>

        {user?.invite_code && (
          <div className="flex flex-col justify-center gap-2.5 rounded-2xl border border-pastel-sky-line bg-pastel-sky/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-pastel-sky-ink">
                Undang Keluarga (Istri / Pasangan &amp; Anak)
              </span>
              <code className="rounded-lg bg-surface/80 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-ink">
                {user.invite_code}
              </code>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Kirim link undangan agar anggota keluarga langsung masuk halaman daftar dengan kode terisi otomatis.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyInviteLink()}
                className="tactile inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-on shadow-xs hover:opacity-95"
              >
                <MatIcon name={copiedLink ? 'check' : 'link'} size={15} />
                <span>{copiedLink ? 'Link Tersalin!' : 'Salin Link Undangan'}</span>
              </button>
              <button
                type="button"
                onClick={shareInviteViaWhatsApp}
                className="tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-3.5 text-xs font-semibold text-pastel-sage-ink shadow-xs hover:opacity-95"
              >
                <MatIcon name="share" size={15} />
                <span>Bagikan</span>
              </button>
              <button
                type="button"
                onClick={() => void copyInviteCode()}
                className="tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
                title="Salin kode saja"
              >
                <MatIcon name={copiedCode ? 'check' : 'content_copy'} size={14} />
                <span>{copiedCode ? 'Tersalin' : 'Kode'}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Jalur 1-Klik Google Drive (OAuth scope drive.file — direkomendasikan untuk publik) */}
      {isHead && (
        <section className="card-surface flex flex-col gap-4 rounded-2xl border border-accent/35 bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  canUseAutoDrive
                    ? 'bg-pastel-sage text-pastel-sage-ink'
                    : 'bg-pastel-butter text-pastel-butter-ink'
                }`}
              >
                <MatIcon name={canUseAutoDrive ? 'verified' : 'workspace_premium'} size={13} filled />
                <span>
                  {canUseAutoDrive
                    ? 'AKSES LIFETIME · 1-KLIK OTOMATIS'
                    : 'PAKET BERBAYAR · 1-KLIK OTOMATIS'}
                </span>
              </span>
              <h2 className="mt-1.5 flex items-center gap-2 text-base font-bold text-ink">
                <MatIcon name="add_to_drive" size={20} className="text-accent" />
                <span>Hubungkan Google Drive Otomatis (Scope drive.file)</span>
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Tanpa salin kode Apps Script. Sakuruma otomatis membuat 1 folder &amp; 1 Google Sheets
                di Drive Anda dan hanya mengakses file yang dibuat Sakuruma (tidak bisa mengintip file lain).
              </p>
            </div>
          </div>

          {driveStatus.connected && storageMode === 'BYO_OAUTH_DRIVE' ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-pastel-sage-line bg-pastel-sage/40 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1 text-xs">
                <span className="font-bold text-pastel-sage-ink">
                  Terhubung ke Google Drive ({driveStatus.google_email || user?.email})
                </span>
                {driveStatus.spreadsheet_id && (
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${driveStatus.spreadsheet_id}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                  >
                    <MatIcon name="open_in_new" size={14} />
                    <span>Buka Google Sheets Database Keluarga</span>
                  </a>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={connectingDrive}
                  onClick={() => void handleReconnectDriveToken()}
                  className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  <MatIcon name="refresh" size={16} />
                  <span>{connectingDrive ? 'Menghubungkan...' : 'Perbarui Token Drive'}</span>
                </button>
                <button
                  type="button"
                  disabled={connectingDrive}
                  onClick={() => void handleDisconnectDrive()}
                  className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-expense hover:bg-expense-soft disabled:opacity-50"
                >
                  <MatIcon name="link_off" size={16} />
                  <span>{connectingDrive ? 'Memutus...' : 'Putuskan Koneksi'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {trialRows.length > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={migrateTrialToDrive}
                    onChange={(e) => setMigrateTrialToDrive(e.target.checked)}
                    className="h-4 w-4 rounded border-line accent-accent"
                  />
                  <span>
                    Sekalian pindahkan <strong>{trialRows.length} transaksi</strong> Mode Uji Coba ke
                    Spreadsheet baru
                  </span>
                </label>
              )}
              {canUseAutoDrive ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={connectingDrive}
                    onClick={() => void handleStartDriveOAuth()}
                    className="tactile inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                  >
                    <MatIcon name="add_to_drive" size={18} />
                    <span>
                      {connectingDrive ? 'Mengarahkan ke Google...' : 'Hubungkan Google Drive (1-Klik)'}
                    </span>
                  </button>
                  <a
                    href="/privacy.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-muted hover:text-accent hover:underline"
                  >
                    Pelajari Privasi Scope drive.file
                  </a>
                </div>
              ) : (
                <div className="rounded-2xl border border-pastel-butter-line bg-pastel-butter/40 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold text-ink">
                        Fitur Koneksi Google Drive Otomatis (1-Klik) khusus Paket Berbayar
                      </p>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Upgrade sekali bayar untuk menghubungkan Google Drive otomatis tanpa salin kode,
                        membuka Catat Suara AI Gemini, 30× scan struk AI/hari, &amp; Cetak Laporan A4.
                        Data uji coba Anda tetap aman dan jalur Google Sheets manual di bawah tetap gratis selamanya.
                      </p>
                      {/* TAHAP 1.3 (v3.1.16): Pratinjau Kedaulatan Data (Peek, Don't Block) */}
                      <div
                        data-testid="drive-sovereignty-peek"
                        className="rounded-xl border border-line/70 bg-surface/85 px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-pastel-sage-ink">
                          <MatIcon name="folder_shared" size={14} />
                          <span>Pratinjau arsip pribadi Anda saat Lifetime aktif:</span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-muted">
                          Google Drive Saya / Sakuruma Keuangan / Database {user?.family_name || 'Rumah'}.gsheet
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={getLifetimeCheckoutUrl()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm hover:opacity-95"
                      >
                        <MatIcon name="workspace_premium" size={16} filled />
                        <span>Upgrade di Lynk.id</span>
                      </a>
                      <button
                        type="button"
                        disabled={checkingLicense}
                        onClick={() => void handleCheckLynkLicenseStatus()}
                        className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                      >
                        <MatIcon
                          name="refresh"
                          size={15}
                          className={checkingLicense ? 'animate-spin' : ''}
                        />
                        <span>
                          {checkingLicense ? 'Memeriksa...' : 'Sudah bayar di Lynk.id? Periksa Status'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAHAP 7.2: Migrasi 2 Langkah Aman (Salin & Verifikasi Berdua, Syukur & Ritual ke Google Drive) */}
      {user?.family_id && user?.user_id && (
        <DriveMemoryMigrationCard
          familyId={user.family_id}
          userId={user.user_id}
          isDriveMode={storageMode === 'BYO_OAUTH_DRIVE' || storageMode === 'BYO_SHEETS'}
          isSandbox={isDevSandboxToken(getSessionToken())}
          showToast={showToast}
        />
      )}

      {/* Wizard Hubungkan Google Sheets & Drive Pribadi (Khusus Kepala Keluarga) */}
      {isHead && (
        <section className="card-surface flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-ink">
                <MatIcon name="database" size={20} className="text-accent" />
                <span>Hubungkan Google Sheets &amp; Drive Pribadi (Gratis Selamanya)</span>
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Data transaksi, dompet, anggaran, target, dan foto struk disimpan di Google Sheets &amp; Drive Anda sendiri.
                Akun, keanggotaan rumah, status lisensi, serta salinan lama scrapbook/ritual (hingga dipindah &amp; disetujui
                hapus oleh keluarga) dikelola lewat Supabase. Pemilik akun Google Drive tetap dapat membuka file Spreadsheet
                secara langsung.
              </p>
            </div>
          </div>

          <ol className="grid grid-cols-1 gap-2.5 text-xs text-muted sm:grid-cols-3">
            <li className="rounded-xl border border-line bg-canvas p-3">
              <strong className="text-ink">1. Buat Spreadsheet Sendiri</strong>
              <p className="mt-1">
                Buat Google Sheets baru di Google Drive Anda, buka{' '}
                <strong className="text-ink">Extensions → Apps Script</strong>, lalu tempel backend
                Sakuruma (`setup.gs` + `code.gs`).
              </p>
            </li>
            <li className="rounded-xl border border-line bg-canvas p-3">
              <strong className="text-ink">2. Deploy sebagai Web App</strong>
              <p className="mt-1">
                Klik <strong className="text-ink">Deploy → New deployment → Web app</strong> (Execute as
                Me, Anyone) lalu salin URL <code className="font-mono">.../exec</code>.
              </p>
            </li>
            <li className="rounded-xl border border-line bg-canvas p-3">
              <strong className="text-ink">3. Tempel &amp; Ekspor Data</strong>
              <p className="mt-1">
                Tempel URL di bawah ini. Jika sudah punya catatan di Mode Uji Coba, klik tombol{' '}
                <strong className="text-ink">Unduh CSV Backup</strong> untuk memindahkannya.
              </p>
            </li>
          </ol>

          <form onSubmit={(e) => void handleSaveByoSheets(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted sm:col-span-2">
              <span>URL Web App Google Apps Script Anda (.../exec)</span>
              <input
                type="url"
                value={gasUrlInput}
                onChange={(e) => setGasUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="min-h-[44px] rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink focus:border-accent"
                required
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-muted sm:col-span-2">
              <span>ID Google Spreadsheet Anda (opsional, untuk referensi)</span>
              <input
                type="text"
                value={sheetIdInput}
                onChange={(e) => setSheetIdInput(e.target.value)}
                placeholder="1AbCdEfGhIjKlMnOpQrStUvWxYz..."
                className="min-h-[44px] rounded-xl border border-line bg-canvas px-3.5 font-mono text-xs text-ink focus:border-accent"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={savingConn}
                className="tactile inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                <MatIcon name="open_in_new" size={18} />
                <span>{savingConn ? 'Menyimpan...' : 'Aktifkan Google Sheets Pribadi'}</span>
              </button>

              {trialRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportTrialCsv}
                  className="tactile inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-canvas px-4 text-xs font-semibold text-ink hover:bg-elevated"
                >
                  <MatIcon name="download" size={18} className="text-accent" />
                  <span>Unduh CSV Data Uji Coba ({trialRows.length})</span>
                </button>
              )}
              {trialRows.length > 0 && (
                <p className="w-full text-[11px] text-muted">
                  Ekspor CSV hanya menyertakan transaksi yang dapat dilihat oleh akun Anda sesuai pengaturan visibilitas dompet.
                </p>
              )}

              {storageMode === 'BYO_SHEETS' && (
                <button
                  type="button"
                  onClick={() => void handleSwitchBackTrial()}
                  disabled={savingConn}
                  className="tactile inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-canvas px-4 text-xs font-semibold text-muted hover:text-ink"
                >
                  <span>Kembali ke Mode Uji Coba</span>
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Trial Sandbox Workspace (Coba-Coba Tanpa Setup Google Sheets Dulu) */}
      {/* Pusat Otomasi Cerdas (Gmail Bebas-CASA, PWA Push, Kalender Rutin) */}
      <SmartIntegrationsCard
        familyId={user?.family_id}
        familyName={user?.family_name}
        spreadsheetId={driveStatus.spreadsheet_id || user?.spreadsheet_id}
        wallets={getCachedGas<{ wallets: WalletRecord[] }>('wallet.list', {})?.wallets ?? []}
        categories={getCachedGas<AppConfigData>('config.get', {})?.categories ?? []}
        showToast={showToast}
      />

      <section className="card-surface flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">Ruang Uji Coba Cepat (Tanpa Setup Sheets)</h2>
            <p className="text-xs text-muted">
              Catat transaksi langsung di sini untuk mencoba alur keluarga sebelum menyambungkan Google
              Sheets pribadi.
            </p>
          </div>
          <span className="text-xs font-bold text-accent tabular-nums">
            {trialRows.length} / {trialLimit} ({quotaPct}%)
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${quotaPct}%` }}
          />
        </div>

        <form onSubmit={(e) => void handleAddTrialTx(e)} className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <select
            value={txType}
            onChange={(e) => setTxType(e.target.value as 'EXPENSE' | 'INCOME' | 'TRANSFER')}
            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
          >
            <option value="EXPENSE">Pengeluaran</option>
            <option value="INCOME">Pemasukan</option>
            <option value="TRANSFER">Transfer</option>
          </select>

          <input
            type="text"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="Nominal (Rp)"
            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-semibold text-ink tabular-nums"
            required
          />

          <input
            type="text"
            value={walletName}
            onChange={(e) => setWalletName(e.target.value)}
            placeholder="Dompet (mis. BCA / Cash)"
            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
          />

          <input
            type="text"
            value={categoryLabel}
            onChange={(e) => setCategoryLabel(e.target.value)}
            placeholder="Kategori"
            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
          />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan singkat transaksi"
            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink sm:col-span-3"
          />

          <button
            type="submit"
            disabled={savingTx || trialRows.length >= trialLimit}
            className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
          >
            <MatIcon name="add" size={18} />
            <span>{savingTx ? 'Menyimpan...' : 'Catat Uji Coba'}</span>
          </button>
        </form>

        {loadingTrial ? (
          <div className="h-24 animate-pulse rounded-xl bg-elevated/60" />
        ) : trialRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line py-6 text-center text-xs text-muted">
            Belum ada catatan uji coba. Coba masukkan 1 transaksi di atas.
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-canvas">
            {trialRows.slice(0, 20).map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">
                    {row.note || row.category_label} ·{' '}
                    <span className="font-normal text-muted">{row.wallet_name}</span>
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatDateTimeId(row.occurred_at)} · {row.category_label}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-bold tabular-nums ${
                      row.tx_type === 'INCOME'
                        ? 'text-income'
                        : row.tx_type === 'TRANSFER'
                        ? 'text-accent'
                        : 'text-expense'
                    }`}
                  >
                    {formatIdr(row.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTrialTx(row.id)}
                    aria-label="Hapus transaksi uji coba"
                    className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                  >
                    <MatIcon name="delete" size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* TAHAP 12.1: Diagram Transparansi "Data Disimpan di Mana" + Tombol Buka File di Drive */}
      <DataLocationDiagramCard
        storageMode={storageMode}
        spreadsheetId={user?.spreadsheet_id || driveStatus?.spreadsheet_id}
        aiEnabled={privacyToggles.aiReceiptScanEnabled}
        gmailEnabled={privacyToggles.gmailAutoscanEnabled}
      />

      {/* TAHAP 12.2: Saklar Privasi Mematikan AI & Gmail (Fitur Inti Tetap Jalan) */}
      <PrivacyFeatureSwitchesCard showToast={showToast} />

      {/* TAHAP 12.3: Kotak Amanah Dilindungi PIN (Ekspor CSV / JSON / PDF A4) */}
      <KotakAmanahCard
        familyId={user?.family_id}
        familyName={user?.family_name}
        userKey={user?.user_id || user?.email || 'local_family'}
        monthKey={monthKey}
        showToast={showToast}
      />

      {/* Fase 2 v3.0: Ganti Fase Hidup, Lisensi Lifetime, & Program Apresiasi Syiar */}
      <LifePhaseAndLifetimePanel />
    </div>
  );
}
