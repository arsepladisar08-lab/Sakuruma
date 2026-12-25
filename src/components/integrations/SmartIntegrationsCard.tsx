import { useEffect, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import {
  buildGoogleCalendarUrl,
  downloadIcsReminder,
  type CalendarReminderInput,
} from '../../lib/calendarReminder';
import {
  enablePwaNotifications,
  getPwaNotificationStatus,
  loadPwaReminderPref,
  savePwaReminderPref,
  sendTestPwaNotification,
  type NotificationStatusInfo,
  type PwaReminderPref,
} from '../../lib/pwaNotifications';
import { GmailZeroCasaModal } from './GmailZeroCasaModal';
import {
  isGmailAutoscanEnabled,
  subscribePrivacyFeatureToggles,
} from '../../lib/featureToggles';
import type { CategoryConfig, WalletRecord } from '../../types/contract';

interface SmartIntegrationsCardProps {
  familyId?: string | null;
  familyName?: string | null;
  spreadsheetId?: string | null;
  wallets: WalletRecord[];
  categories: CategoryConfig[];
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SmartIntegrationsCard({
  familyId,
  familyName,
  spreadsheetId,
  wallets,
  categories,
  showToast,
}: SmartIntegrationsCardProps) {
  const [gmailModalOpen, setGmailModalOpen] = useState(false);
  const [gmailEnabled, setGmailEnabled] = useState<boolean>(() => isGmailAutoscanEnabled());

  useEffect(() => {
    return subscribePrivacyFeatureToggles((toggles) => {
      setGmailEnabled(toggles.gmailAutoscanEnabled);
    });
  }, []);

  // PWA Notification state
  const [notifStatus, setNotifStatus] = useState<NotificationStatusInfo>({
    supported: false,
    permission: 'unsupported',
    hasPushSubscription: false,
    vapidConfigured: false,
  });
  const [notifBusy, setNotifBusy] = useState(false);
  const [pref, setPref] = useState<PwaReminderPref>(() => loadPwaReminderPref());

  // Calendar Reminder state
  const [calPreset, setCalPreset] = useState<'money_date' | 'bill'>('money_date');
  const [calTitle, setCalTitle] = useState('Sakuruma — Family Money Date Bulanan');
  const [calDay, setCalDay] = useState<number>(28);
  const [calHour, setCalHour] = useState<number>(20);

  useEffect(() => {
    void getPwaNotificationStatus().then(setNotifStatus);
  }, []);

  const handleEnableNotif = async () => {
    setNotifBusy(true);
    try {
      const res = await enablePwaNotifications(familyId);
      showToast(res.message, res.ok ? 'success' : 'error');
      const next = await getPwaNotificationStatus();
      setNotifStatus(next);
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestNotif = async () => {
    const ok = await sendTestPwaNotification(
      'Pengingat Sakuruma',
      'Saatnya cek arus kas rumah & tinjau Inbox Draft hari ini.',
      '/inbox'
    );
    showToast(
      ok ? 'Notifikasi uji coba dikirim ke perangkat ini.' : 'Aktifkan izin notifikasi terlebih dahulu.',
      ok ? 'success' : 'info'
    );
  };

  const updatePref = (patch: Partial<PwaReminderPref>) => {
    const next = { ...pref, ...patch };
    setPref(next);
    savePwaReminderPref(next);
  };

  const switchPreset = (mode: 'money_date' | 'bill') => {
    setCalPreset(mode);
    if (mode === 'money_date') {
      setCalTitle('Sakuruma — Family Money Date Bulanan');
      setCalDay(28);
      setCalHour(20);
    } else {
      setCalTitle('Sakuruma — Cek Tagihan Rutin (Listrik/Internet/SPP)');
      setCalDay(5);
      setCalHour(9);
    }
  };

  const buildCalInput = (): CalendarReminderInput => ({
    title: calTitle.trim() || 'Pengingat Keuangan Sakuruma',
    description:
      calPreset === 'money_date'
        ? 'Waktunya evaluasi arus kas bulanan bersama pasangan di Sakuruma, cek progres tabungan, dan main 1 ronde kartu obrolan keluarga.'
        : 'Pengingat cek dan bayar tagihan rutin rumah tangga lalu catat di Sakuruma.',
    dayOfMonth: calDay,
    hourWib: calHour,
    minuteWib: 0,
    durationMinutes: 30,
    repeatMonthly: true,
  });

  const handleOpenGoogleCal = () => {
    const url = buildGoogleCalendarUrl(buildCalInput());
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Membuka template jadwal berulang di Google Calendar.', 'success');
  };

  const handleDownloadIcs = () => {
    downloadIcsReminder(
      buildCalInput(),
      calPreset === 'money_date' ? 'sakuruma-family-money-date.ics' : 'sakuruma-tagihan-rutin.ics'
    );
    showToast('File kalender .ics diunduh — siap dibuka di Google/Apple Calendar.', 'success');
  };

  return (
    <section className="card-surface space-y-5 rounded-3xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-pastel-peach px-2.5 py-0.5 text-[11px] font-semibold text-accent">
            <MatIcon name="bolt" size={14} />
            <span>Otomasi Cerdas • Bebas Audit CASA</span>
          </div>
          <h2 className="mt-1.5 text-base font-bold text-ink">
            Integrasi Gmail, Scan Struk AI, Notifikasi PWA &amp; Kalender
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Dirancang agar tetap privat di akun Anda sendiri tanpa izin OAuth Gmail berbayar.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {/* 1. Gmail Zero-CASA Bridge */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-canvas/80 p-4">
          <div className="space-y-1.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-peach text-accent">
              <MatIcon name="mail" size={19} />
            </div>
            <h3 className="text-sm font-bold text-ink">Auto-Scan Gmail (Privat)</h3>
            <p className="text-xs leading-relaxed text-muted">
              Pasang Apps Script resmi di Google Sheet Anda sendiri untuk membaca email BCA, Mandiri, BRI, GoPay, OVO,
              dan QRIS langsung ke Inbox Draft.
            </p>
          </div>
          <button
            type="button"
            disabled={!gmailEnabled}
            onClick={() => setGmailModalOpen(true)}
            className="tactile inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MatIcon name={gmailEnabled ? 'code' : 'block'} size={16} />
            <span>{gmailEnabled ? 'Atur Gmail Bridge' : 'Dimatikan lewat Saklar Privasi'}</span>
          </button>
        </div>

        {/* 2. Web Push PWA Notifications */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-canvas/80 p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-sage text-pastel-sage-ink">
                <MatIcon name="notifications_active" size={19} />
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  notifStatus.permission === 'granted'
                    ? 'bg-pastel-sage text-pastel-sage-ink'
                    : 'bg-elevated text-muted'
                }`}
              >
                {notifStatus.permission === 'granted' ? 'Aktif' : 'Belum Aktif'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-ink">Notifikasi PWA Keluarga</h3>
            <p className="text-xs leading-relaxed text-muted">
              Terima pengingat ringan di HP saat pasangan mencatat kas bersama atau ada draft mutasi baru.
            </p>
            <div className="space-y-1 pt-1 text-[11px] text-ink">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pref.notifySharedExpense}
                  onChange={(e) => updatePref({ notifySharedExpense: e.target.checked })}
                  className="accent-accent"
                />
                <span>Pengeluaran kas bersama</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pref.notifyInboxDraft}
                  onChange={(e) => updatePref({ notifyInboxDraft: e.target.checked })}
                  className="accent-accent"
                />
                <span>Draft mutasi baru di Inbox</span>
              </label>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={notifBusy}
              onClick={() => void handleEnableNotif()}
              className="tactile inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              <MatIcon name="notifications" size={15} />
              <span>{notifBusy ? 'Memproses...' : notifStatus.permission === 'granted' ? 'Sinkronkan' : 'Aktifkan'}</span>
            </button>
            {notifStatus.permission === 'granted' && (
              <button
                type="button"
                onClick={() => void handleTestNotif()}
                className="tactile inline-flex min-h-[40px] items-center justify-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
              >
                Tes
              </button>
            )}
          </div>
        </div>

        {/* 3. Zero-OAuth Google Calendar & .ics Reminders */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-canvas/80 p-4">
          <div className="space-y-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pastel-sky text-pastel-sky-ink">
              <MatIcon name="calendar_month" size={19} />
            </div>
            <h3 className="text-sm font-bold text-ink">Pengingat Kalender Rutin</h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => switchPreset('money_date')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                  calPreset === 'money_date' ? 'bg-accent text-white' : 'bg-elevated text-muted'
                }`}
              >
                Money Date
              </button>
              <button
                type="button"
                onClick={() => switchPreset('bill')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                  calPreset === 'bill' ? 'bg-accent text-white' : 'bg-elevated text-muted'
                }`}
              >
                Tagihan Rutin
              </button>
            </div>
            <input
              type="text"
              value={calTitle}
              onChange={(e) => setCalTitle(e.target.value)}
              aria-label="Judul pengingat kalender"
              className="min-h-[34px] w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
            />
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="space-y-0.5 text-muted">
                <span>Tgl / Bulan</span>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={calDay}
                  onChange={(e) => setCalDay(Math.max(1, Math.min(28, Number(e.target.value) || 1)))}
                  className="min-h-[32px] w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink"
                />
              </label>
              <label className="space-y-0.5 text-muted">
                <span>Jam (WIB)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={calHour}
                  onChange={(e) => setCalHour(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                  className="min-h-[32px] w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink"
                />
              </label>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleOpenGoogleCal}
              className="tactile inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-pastel-sky px-2.5 text-[11px] font-semibold text-pastel-sky-ink"
            >
              <MatIcon name="event_available" size={15} />
              <span>Google Cal</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink"
            >
              <MatIcon name="download" size={14} />
              <span>.ics</span>
            </button>
          </div>
        </div>
      </div>

      <GmailZeroCasaModal
        open={gmailModalOpen}
        onClose={() => setGmailModalOpen(false)}
        familyName={familyName}
        spreadsheetId={spreadsheetId}
        wallets={wallets}
        categories={categories}
        showToast={showToast}
      />
    </section>
  );
}
