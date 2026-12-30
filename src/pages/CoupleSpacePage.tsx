import React, { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatShortDate, newIdempotencyKey } from '../lib/format';
import type { CheckinRecord, DashboardSummaryData, RouletteRoundRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import {
  CoupleCalendarIllustration,
  MatIcon,
  SectionHeaderBadge,
} from '../components/ui/StitchGraphics';
import { ScrollStackCards } from '../components/ui/ScrollStackCards';
import { BerduaScrapbookHero } from '../components/couple/BerduaScrapbookHero';
import {
  EASE_PREMIUM,
  SPRING_SNAPPY,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { AnimatedCounter } from '../components/ui/TextEffects';

const MoneyDateModal = lazy(() =>
  import('../components/couple/MoneyDateModal').then((m) => ({ default: m.MoneyDateModal }))
);

type SpaceSubTab = 'checkins' | 'roulette';

const MOOD_LABELS: Record<number, string> = {
  1: 'Berat · Perlu Obrolan Tenang',
  2: 'Agak Ketat',
  3: 'Cukup Stabil',
  4: 'Tenang & Terkendali',
  5: 'Lega & Bersyukur',
};

const DEFAULT_CANDIDATES = [
  'Kopi Sore & Ngobrol Berdua',
  'Makan Malam Favorit Keluarga',
  'Masak Menu Spesial di Rumah',
  'Jalan Santai & Jajan Pasar',
];

export default function CoupleSpacePage() {
  const { user, monthKey, refreshTick, triggerRefresh, showToast, setActiveTab } = useApp();
  const [subTab, setSubTab] = useState<SpaceSubTab>('checkins');
  const [moneyDateOpen, setMoneyDateOpen] = useState(false);
  const cachedDash = getCachedGas<DashboardSummaryData>('dashboard.summary', {
    month_key: monthKey,
    scope: 'ALL',
  });

  // Fase 2 — Weekly Money Check-In state
  const [checkins, setCheckins] = useState<CheckinRecord[]>(() => {
    const c = getCachedGas<{ checkins: CheckinRecord[] }>('checkin.list', { limit: 20 });
    return c?.checkins || [];
  });
  const [checkinMigrationNeeded, setCheckinMigrationNeeded] = useState(false);
  const [moodScore, setMoodScore] = useState(4);
  const [highlightNote, setHighlightNote] = useState('');
  const [concernNote, setConcernNote] = useState('');
  const [actionItem, setActionItem] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  // Fase 3 — Date-Night Budget Roulette state (100% Server UUID, nol RNG non-kriptografis)
  const [rounds, setRounds] = useState<RouletteRoundRecord[]>(() => {
    const r = getCachedGas<{ rounds: RouletteRoundRecord[] }>('roulette.list', { limit: 12 });
    return r?.rounds || [];
  });
  const [rouletteMigrationNeeded, setRouletteMigrationNeeded] = useState(false);
  const [budgetCap, setBudgetCap] = useState('150000');
  const [candidates, setCandidates] = useState<string[]>(DEFAULT_CANDIDATES);
  const [newCandidate, setNewCandidate] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [latestRound, setLatestRound] = useState<RouletteRoundRecord | null>(null);

  const [loadingCouple, setLoadingCouple] = useState<boolean>(
    () => checkins.length === 0 && rounds.length === 0
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = async () => {
    setLoadError(null);
    if (checkins.length === 0 && rounds.length === 0) setLoadingCouple(true);
    try {
      const [cRes, rRes] = await Promise.all([
        callGas<{ checkins: CheckinRecord[]; migration_required?: boolean }>('checkin.list', { limit: 20 }),
        callGas<{ rounds: RouletteRoundRecord[]; migration_required?: boolean }>('roulette.list', { limit: 12 }),
      ]);
      let failed = false;
      if (isGasSuccess(cRes) && cRes.data) {
        setCheckins(cRes.data.checkins || []);
        setCheckinMigrationNeeded(Boolean(cRes.data.migration_required));
      } else {
        failed = true;
      }
      if (isGasSuccess(rRes) && rRes.data) {
        setRounds(rRes.data.rounds || []);
        setRouletteMigrationNeeded(Boolean(rRes.data.migration_required));
      } else {
        failed = true;
      }
      if (failed && checkins.length === 0 && rounds.length === 0) {
        setLoadError('Sebagian data Ruang Berdua belum dapat dimuat. Periksa koneksi atau coba muat ulang.');
      }
    } catch {
      if (checkins.length === 0 && rounds.length === 0) {
        setLoadError('Koneksi terputus saat memuat Ruang Berdua. Ketuk Coba Lagi saat sinyal stabil.');
      }
    } finally {
      setLoadingCouple(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTick]);

  const handleCreateCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!highlightNote.trim() && !concernNote.trim() && !actionItem.trim()) {
      showToast('Isi minimal satu catatan refleksi mingguan.', 'error');
      return;
    }
    setSavingCheckin(true);
    const res = await callGas<{ checkin: CheckinRecord }>(
      'checkin.create',
      {
        mood_score: moodScore,
        highlight_note: highlightNote.trim(),
        concern_note: concernNote.trim(),
        action_item: actionItem.trim(),
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setSavingCheckin(false);
    if (isGasSuccess(res)) {
      showToast('Kartu check-in mingguan berhasil disimpan.', 'success');
      setHighlightNote('');
      setConcernNote('');
      setActionItem('');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan check-in.', 'error');
    }
  };

  const handleAckCheckin = async (checkinId: string) => {
    const res = await callGas('checkin.ack', { checkin_id: checkinId });
    if (isGasSuccess(res)) {
      showToast('Ditandai sudah dibaca pasangan.', 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal memperbarui status baca.', 'error');
    }
  };

  const handleAddCandidate = () => {
    const clean = newCandidate.trim();
    if (!clean) return;
    if (candidates.length >= 12) {
      showToast('Maksimal 12 pilihan kencan.', 'info');
      return;
    }
    setCandidates((prev) => [...prev, clean]);
    setNewCandidate('');
  };

  const handleRemoveCandidate = (idx: number) => {
    setCandidates((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSpinRoulette = async () => {
    const cap = Math.round(Number(budgetCap.replace(/\D/g, '') || 0));
    if (cap <= 0 || candidates.length < 2) {
      showToast('Masukkan batas anggaran dan minimal 2 pilihan.', 'error');
      return;
    }
    setSpinning(true);
    const res = await callGas<{ round: RouletteRoundRecord }>(
      'roulette.spin',
      {
        month_key: monthKey,
        budget_cap: cap,
        candidates,
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setSpinning(false);
    if (isGasSuccess(res) && res.data?.round) {
      setLatestRound(res.data.round);
      showToast(`Terpilih: ${res.data.round.selected_option}`, 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal memutar roulette.', 'error');
    }
  };

  const highlightedRound = latestRound || rounds[0] || null;
  const checkedInThisWeek = (() => {
    const latest = checkins[0];
    if (!latest?.created_at) return false;
    const diffMs = Date.now() - new Date(latest.created_at).getTime();
    return Number.isFinite(diffMs) && diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
  })();

  const weeklyStreak = (() => {
    if (checkins.length === 0) return 0;
    const uniqueWeeks = Array.from(new Set(checkins.map((c) => c.week_key).filter(Boolean)));
    if (uniqueWeeks.length === 0) return checkins.length > 0 ? 1 : 0;
    // Hitung streak beruntun berdasarkan jarak <= 10 hari antar entri terbaru
    const sorted = [...checkins].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    let streak = 1;
    let prevTime = new Date(sorted[0].created_at).getTime();
    const seenWeeks = new Set<string>([sorted[0].week_key]);
    for (let i = 1; i < sorted.length; i++) {
      if (seenWeeks.has(sorted[i].week_key)) continue;
      const curTime = new Date(sorted[i].created_at).getTime();
      const gapDays = (prevTime - curTime) / (24 * 60 * 60 * 1000);
      if (Number.isFinite(gapDays) && gapDays <= 10) {
        streak += 1;
        prevTime = curTime;
        seenWeeks.add(sorted[i].week_key);
      } else {
        break;
      }
    }
    return streak;
  })();

  const recentFourWeeksDots = [0, 1, 2, 3].map((idx) => idx < Math.min(4, weeklyStreak));

  const pendingFromPartner = checkins.find(
    (c) => c.author_user_id !== user?.user_id && !c.partner_ack_at
  ) || null;

  const pendingOwnAckCount = checkins.filter(
    (c) => c.author_user_id === user?.user_id && !c.partner_ack_at
  ).length;

  return (
    <div className="space-y-6">
      {/* Berdua Scrapbook Hero (Polaroid, Washi-Tape Sticky Note, Love Timeline & Conversation Cards) */}
      <BerduaScrapbookHero
        familyId={user?.family_id}
        userId={user?.user_id}
        defaultCoupleLabel={user?.family_name || 'Suami & Istri'}
        alignedWeeks={Math.max(1, checkins.length)}
        onJumpToCheckin={() => {
          setSubTab('checkins');
          document.getElementById('couple-tools-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onJumpToRoulette={() => {
          setSubTab('roulette');
          document.getElementById('couple-tools-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onOpenFamilyCards={() => setActiveTab('family')}
        showToast={showToast}
      />

      {/* Ringkasan Tren Mood & Ritual Berdua */}
      {checkins.length > 0 && (
        <StaggerContainer className="mx-auto grid w-full max-w-3xl grid-cols-3 gap-2.5">
          <StaggerItem className="rounded-2xl border border-pastel-lavender-line bg-pastel-lavender/40 px-3.5 py-3 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-pastel-lavender-ink">
              <MatIcon name="mood" size={14} />
              <span>Rata-rata Mood</span>
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
              {(checkins.reduce((sum, c) => sum + (c.mood_score || 0), 0) / checkins.length).toFixed(1)}/5
            </div>
          </StaggerItem>
          <StaggerItem className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/45 px-3.5 py-3 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-pastel-sage-ink">
              <MatIcon name="event_available" size={14} />
              <span>Total Check-In</span>
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
              <AnimatedCounter value={checkins.length} suffix=" minggu" />
            </div>
          </StaggerItem>
          <StaggerItem className="rounded-2xl border border-pastel-peach-line bg-pastel-peach/45 px-3.5 py-3 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
              <MatIcon name="casino" size={14} />
              <span>Undian Kencan</span>
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
              <AnimatedCounter value={rounds.length} suffix=" kali" />
            </div>
          </StaggerItem>
        </StaggerContainer>
      )}

      {/* Error & Loading State Ruang Berdua */}
      {loadError && (
        <div
          role="alert"
          className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-expense/30 bg-expense-soft/60 px-4 py-3 text-xs text-ink"
        >
          <span className="flex items-center gap-2 font-medium">
            <MatIcon name="cloud_off" size={16} className="text-expense" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
          >
            <MatIcon name="refresh" size={15} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {loadingCouple && (
        <div
          aria-busy="true"
          className="mx-auto grid w-full max-w-3xl grid-cols-3 gap-2.5 animate-pulse"
        >
          <div className="h-20 rounded-2xl bg-elevated/80" />
          <div className="h-20 rounded-2xl bg-elevated/80" />
          <div className="h-20 rounded-2xl bg-elevated/80" />
        </div>
      )}

      {/* Ritual Mingguan Berdua — Streak Visual & Pengingat Pasangan */}
      <section
        aria-label="Status ritual mingguan berdua"
        className={`mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-3xl border px-4 py-3.5 ${
          checkedInThisWeek
            ? 'border-pastel-sage-line bg-pastel-sage/35'
            : 'border-pastel-blush-line bg-pastel-blush/35'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-accent shadow-xs">
              <MatIcon name={checkedInThisWeek ? 'task_alt' : 'calendar_today'} size={18} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-ink">
                  {checkedInThisWeek
                    ? `Ritual pekan ini sudah tuntas (${checkins.length} minggu tercatat)`
                    : 'Waktunya Check-In 2 Menit Pekan Ini'}
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                  <MatIcon name="local_fire_department" size={13} className="text-accent" />
                  <span>Streak {weeklyStreak} pekan</span>
                  <span className="inline-flex items-center gap-0.5" aria-label="Ritme 4 pekan terakhir">
                    {recentFourWeeksDots.map((filled, idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 w-1.5 rounded-full ${
                          filled ? 'bg-income' : 'bg-line'
                        }`}
                      />
                    ))}
                  </span>
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted">
                {checkedInThisWeek
                  ? 'Langkah berikutnya: putar Date-Night Roulette untuk ide kencan hemat akhir pekan.'
                  : 'Berbagi satu hal yang disyukuri dan satu fokus anggaran membuat keuangan terasa lebih tenang.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (checkedInThisWeek) {
                setSubTab('roulette');
              } else {
                setMoneyDateOpen(true);
              }
            }}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs"
          >
            <MatIcon name={checkedInThisWeek ? 'casino' : 'favorite'} size={16} />
            <span>{checkedInThisWeek ? 'Putar Ide Kencan' : 'Mulai Ritual 2 Menit'}</span>
          </button>
        </div>

        {/* Pengingat Lembut Pasangan */}
        {pendingFromPartner ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pastel-blush-line bg-surface/85 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-ink">
              <MatIcon name="mark_chat_unread" size={16} className="text-accent shrink-0" />
              <span>
                <strong>{pendingFromPartner.author_name || 'Pasangan'}</strong> baru menulis refleksi pekan{' '}
                <span className="tabular-nums">{pendingFromPartner.week_key}</span> dan menunggu respons hangatmu.
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleAckCheckin(pendingFromPartner.checkin_id)}
              className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-pastel-blush-line bg-pastel-blush px-3.5 text-xs font-semibold text-pastel-blush-ink"
            >
              <MatIcon name="favorite" size={15} filled />
              <span>Peluk &amp; Tandai Dibaca</span>
            </button>
          </div>
        ) : pendingOwnAckCount > 0 ? (
          <div className="flex items-center gap-2 rounded-2xl bg-surface/65 px-3.5 py-2 text-[11px] font-medium text-muted">
            <MatIcon name="schedule" size={14} className="shrink-0 text-accent" />
            <span>
              {pendingOwnAckCount === 1
                ? 'Refleksi terakhirmu sedang menunggu dibaca pasangan.'
                : `${pendingOwnAckCount} refleksi terakhirmu sedang menunggu dibaca pasangan.`}
            </span>
          </div>
        ) : null}
      </section>

      {/* Sub-Tab Switcher: Check-In Mingguan & Date-Night Roulette */}
      <section id="couple-tools-anchor" className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-start gap-3">
          <SectionHeaderBadge icon="favorite" tone="blush" size={20} />
          <div>
            <h2 className="text-[22px] font-bold leading-[1.2] tracking-tight text-ink sm:text-[26px]">
              Ritual Keuangan &amp; Kencan Berdua
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Refleksi keuangan mingguan &amp; undian kencan hemat yang selalu sinkron untuk berdua.
            </p>
          </div>
          <CoupleCalendarIllustration className="hidden h-11 w-14 shrink-0 md:block" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMoneyDateOpen(true)}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-pastel-blush-line bg-pastel-blush px-4 text-xs font-semibold text-pastel-blush-ink hover:opacity-95"
          >
            <MatIcon name="favorite" size={16} />
            <span>Mulai Money Date (4 Langkah)</span>
          </button>
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            layoutId="couple-subtab-pill"
            ariaLabel="Menu Ruang Berdua"
            className="w-full sm:w-auto"
          options={[
            {
              id: 'checkins',
              label: 'Check-In Mingguan',
              icon: <MatIcon name="sentiment_satisfied" size={18} />,
            },
            {
              id: 'roulette',
              label: 'Date-Night Roulette',
              icon: <MatIcon name="casino" size={18} />,
            },
          ]}
          />
        </div>
      </section>

      {(checkinMigrationNeeded || rouletteMigrationNeeded) && (
        <div className="rounded-[20px] border border-pastel-butter-line bg-pastel-butter p-4 text-xs text-ink">
          <p className="font-bold text-pastel-butter-ink">Skema v2 belum dijalankan di Google Sheets</p>
          <p className="mt-1 text-muted">
            Buka editor Apps Script lalu jalankan fungsi <code className="font-semibold text-ink">migrateSchemaV2</code> satu kali
            dari toolbar untuk membuat tab <code className="font-semibold text-ink">CHECKINS</code>,{' '}
            <code className="font-semibold text-ink">ROULETTE_ROUNDS</code>, dan{' '}
            <code className="font-semibold text-ink">MILESTONES</code> tanpa mengubah data lama.
          </p>
        </div>
      )}

      <AnimatePresence mode="wait">
        {subTab === 'checkins' ? (
          <motion.section
            key="couple-tab-checkins"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* Left: Form Check-In Mingguan (5 cols) */}
            <form
              onSubmit={handleCreateCheckin}
              className="flex flex-col gap-4 rounded-[20px] border border-pastel-lavender-line bg-pastel-lavender/35 p-6 shadow-sm lg:col-span-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm">
                    <MatIcon name="mood" size={20} />
                  </span>
                  <h2 className="text-base font-semibold text-ink">Kartu Refleksi</h2>
                </div>
                <span className="rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-pastel-lavender-ink">
                  2 menit
                </span>
              </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted">
                Perasaan minggu ini ({moodScore}/5 · {MOOD_LABELS[moodScore]})
              </span>
              <div className="flex items-center justify-between gap-2">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setMoodScore(score)}
                    aria-pressed={moodScore === score}
                    className={`tactile flex h-11 w-11 items-center justify-center rounded-full border text-sm font-bold tabular-nums transition-all sm:h-12 sm:w-12 ${
                      moodScore === score
                        ? 'scale-105 border-accent bg-accent text-accent-on shadow-sm'
                        : 'border-line bg-surface text-ink hover:bg-elevated'
                    }`}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="chk-highlight" className="text-xs font-semibold text-muted">
                Hal yang berjalan baik minggu ini
              </label>
              <textarea
                id="chk-highlight"
                rows={2}
                value={highlightNote}
                onChange={(e) => setHighlightNote(e.target.value)}
                placeholder="Mis. Masak di rumah lebih rutin, jajan terkontrol..."
                className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-ink placeholder:text-muted/70"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="chk-concern" className="text-xs font-semibold text-muted">
                Hal yang perlu kita perhatikan bersama
              </label>
              <textarea
                id="chk-concern"
                rows={2}
                value={concernNote}
                onChange={(e) => setConcernNote(e.target.value)}
                placeholder="Mis. Pos jajan akhir pekan agak mepet..."
                className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-ink placeholder:text-muted/70"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="chk-action" className="text-xs font-semibold text-muted">
                Komitmen kecil minggu depan
              </label>
              <input
                id="chk-action"
                type="text"
                value={actionItem}
                onChange={(e) => setActionItem(e.target.value)}
                placeholder="Mis. Siapkan daftar belanja sebelum ke pasar"
                className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-muted/70"
              />
            </div>

            <button
              type="submit"
              disabled={savingCheckin}
              className="tactile inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm transition hover:opacity-95 disabled:opacity-60"
            >
              <MatIcon name="send" size={18} />
              <span>{savingCheckin ? 'Menyimpan...' : 'Kirim Kartu Refleksi'}</span>
            </button>
          </form>

          {/* Right: Riwayat Check-In (7 cols) */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            {checkins.length === 0 ? (
              <div className="rounded-[20px] border border-line bg-surface px-6 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-blush text-pastel-blush-ink">
                  <MatIcon name="favorite" size={24} />
                </span>
                <p className="mt-3 text-sm font-bold text-ink">Belum ada kartu check-in mingguan</p>
                <p className="mt-1 text-xs text-muted">
                  Mulai refleksi pertama agar kamu dan pasangan bisa saling membaca kapan saja.
                </p>
              </div>
            ) : (
              <ScrollStackCards
                items={checkins}
                getKey={(item) => item.checkin_id}
                topOffsetPx={84}
                stepOffsetPx={14}
                maxOffsetSteps={5}
                ariaLabel="Riwayat kartu refleksi mingguan"
                renderCard={(item) => {
                  const isOwn = item.author_user_id === user?.user_id;
                  const acked = Boolean(item.partner_ack_at);
                  const authorName = item.author_name || 'Anggota';
                  const initial = authorName.charAt(0).toUpperCase() || 'A';
                  const moodBadgeClass =
                    item.mood_score >= 4
                      ? 'border border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink'
                      : item.mood_score === 3
                      ? 'border border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink'
                      : 'border border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink';

                  return (
                      <article className="card-surface flex flex-col gap-3.5 rounded-[20px] border border-line bg-surface p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                isOwn
                                  ? 'bg-pastel-sage text-pastel-sage-ink'
                                  : 'bg-pastel-lavender text-pastel-lavender-ink'
                              }`}
                            >
                              {initial}
                            </span>
                            <span className="text-sm font-semibold text-ink">{authorName}</span>
                            <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-medium text-muted tabular-nums">
                              {item.week_key}
                            </span>
                          </div>
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${moodBadgeClass}`}>
                            Skor {item.mood_score}/5 · {MOOD_LABELS[item.mood_score] || 'Stabil'}
                          </span>
                        </div>

                        <div className="flex flex-col gap-2 rounded-xl border border-line/70 bg-canvas/80 p-3.5 text-sm text-ink">
                          {item.highlight_note && (
                            <p>
                              <span className="font-semibold text-pastel-sage-ink">Syukur &amp; Baik:</span>{' '}
                              {item.highlight_note}
                            </p>
                          )}
                          {item.concern_note && (
                            <p>
                              <span className="font-semibold text-pastel-butter-ink">Perhatian:</span>{' '}
                              {item.concern_note}
                            </p>
                          )}
                          {item.action_item && (
                            <p>
                              <span className="font-semibold text-pastel-peach-ink">Langkah Minggu Depan:</span>{' '}
                              {item.action_item}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                          <span className="text-[11px] font-medium text-muted">
                            Dicatat {formatShortDate(item.created_at)}
                          </span>
                          {acked ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-pastel-sage px-3 py-1 text-xs font-semibold text-pastel-sage-ink">
                              <MatIcon name="check_circle" size={15} />
                              <span>Dibaca {item.partner_ack_name || 'Pasangan'}</span>
                            </span>
                          ) : !isOwn ? (
                            <button
                              type="button"
                              onClick={() => handleAckCheckin(item.checkin_id)}
                              className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pastel-blush-line bg-pastel-blush px-4 text-xs font-semibold text-pastel-blush-ink transition hover:opacity-90"
                            >
                              <MatIcon name="favorite" size={16} filled />
                              <span>Peluk &amp; Tandai Dibaca</span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-muted">Menunggu pasangan membaca</span>
                          )}
                        </div>
                      </article>
                  );
                }}
              />
            )}
          </div>
          </motion.section>
        ) : (
          <motion.section
            key="couple-tab-roulette"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_PREMIUM }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* Left: Panel Putar Date-Night Roulette (5 cols) */}
            <div className="flex flex-col gap-4 rounded-[20px] border border-pastel-peach-line bg-pastel-peach/35 p-6 shadow-sm lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-peach-ink shadow-sm">
                  <MatIcon name="auto_awesome" size={20} />
                </span>
                <h2 className="text-base font-semibold text-ink">Date-Night Budget Roulette</h2>
              </div>
              <p className="text-xs leading-relaxed text-muted">
                Undian diproses deterministik di server dan disimpan ke Google Sheets agar hasil yang kamu dan pasangan
                lihat 100% sama.
              </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="rlt-budget" className="text-xs font-semibold text-muted">
                Batas Anggaran Kencan (IDR)
              </label>
              <input
                id="rlt-budget"
                type="text"
                inputMode="numeric"
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-base font-semibold text-ink tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-muted">Daftar Pilihan ({candidates.length}/12)</span>
              <div className="flex flex-wrap gap-2">
                {candidates.map((cand, idx) => (
                  <div
                    key={`${cand}-${idx}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface py-1.5 pl-3.5 pr-1.5 text-xs font-semibold text-ink shadow-xs"
                  >
                    <span className="truncate">{cand}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCandidate(idx)}
                      aria-label={`Hapus ${cand}`}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-expense-soft hover:text-expense"
                    >
                      <MatIcon name="close" size={15} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newCandidate}
                  onChange={(e) => setNewCandidate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCandidate();
                    }
                  }}
                  placeholder="Tambah ide kencan hemat..."
                  className="min-h-[44px] flex-1 rounded-full border border-line bg-surface px-4 text-sm text-ink placeholder:text-muted/70"
                />
                <button
                  type="button"
                  onClick={handleAddCandidate}
                  className="tactile inline-flex min-h-[44px] items-center gap-1 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs transition hover:bg-accent-soft hover:text-accent"
                >
                  <MatIcon name="add" size={18} />
                  <span>Tambah</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={spinning || candidates.length < 2}
              onClick={handleSpinRoulette}
              className="tactile inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm transition hover:opacity-95 disabled:opacity-60"
            >
              <MatIcon name="casino" size={18} className={spinning ? 'animate-spin' : ''} />
              <span>{spinning ? 'Mengundi di Server...' : 'Putar Undian Berdua'}</span>
            </button>
          </div>

          {/* Right: Hasil & Riwayat Undian (7 cols) */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            {highlightedRound && (
              <motion.div
                key={highlightedRound.round_id}
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={SPRING_SNAPPY}
                className="flex flex-col gap-1.5 rounded-[20px] border border-pastel-butter-line bg-pastel-butter/75 p-6 shadow-sm"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-pastel-butter-ink">
                  Hasil Terpilih Terbaru
                </span>
                <h3 className="text-xl font-bold text-ink sm:text-[22px]">{highlightedRound.selected_option}</h3>
                <p className="text-xs text-muted">
                  Batas anggaran:{' '}
                  <MoneyText amount={highlightedRound.budget_cap} className="font-semibold text-ink" /> · Diputar oleh{' '}
                  {highlightedRound.spun_by_name || 'Anggota'}
                </p>
              </motion.div>
            )}

            <div className="flex flex-col gap-2.5">
              {rounds.length === 0 ? (
                <div className="rounded-[20px] border border-line bg-surface px-6 py-12 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-peach text-pastel-peach-ink">
                    <MatIcon name="casino" size={24} />
                  </span>
                  <p className="mt-3 text-sm font-bold text-ink">Belum ada riwayat undian kencan</p>
                  <p className="mt-1 text-xs text-muted">
                    Tentukan batas anggaran dan putar undian pertama untuk akhir pekan ini.
                  </p>
                </div>
              ) : (
                <StaggerContainer className="flex flex-col gap-2.5">
                  {rounds.map((r) => (
                    <StaggerItem key={r.round_id} interactive>
                      <div className="card-surface flex items-center justify-between gap-3 rounded-2xl p-4">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm font-semibold text-ink">{r.selected_option}</span>
                          <span className="text-xs text-muted">
                            Diputar {r.spun_by_name || 'Anggota'} · {formatShortDate(r.created_at)}
                          </span>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                          <MoneyText amount={r.budget_cap} className="text-xs font-semibold text-pastel-peach-ink" />
                          <span className="text-[11px] font-medium text-muted tabular-nums">
                            {r.candidates.length} opsi
                          </span>
                        </div>
                      </div>
                    </StaggerItem>
                  ))}
                </StaggerContainer>
              )}
            </div>
          </div>
          </motion.section>
        )}
      </AnimatePresence>

      {moneyDateOpen && (
        <Suspense fallback={null}>
          <MoneyDateModal
            open={moneyDateOpen}
            monthIncomeIdr={cachedDash?.total_income || 0}
            monthExpenseIdr={cachedDash?.total_expense || 0}
            totalLiquidBalanceIdr={(cachedDash?.wallets || []).reduce(
              (acc, w) => acc + Number(w.current_balance || 0),
              0
            )}
            onClose={() => setMoneyDateOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
