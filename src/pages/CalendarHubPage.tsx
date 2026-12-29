import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatIdr, formatMonthLabel, shiftMonthKey } from '../lib/format';
import { MoneyText } from '../components/ui/MoneyText';
import { buildGoogleCalendarUrl, downloadIcsReminder } from '../lib/calendarReminder';
import { extractMaintenanceCalendarEvents, loadMaintenanceAssets } from '../lib/maintenanceStore';
import { buildObligationCalendarEvents } from '../lib/obligationsAndSinkingFund';
import {
  CoupleCalendarIllustration,
  MatIcon,
  SectionHeaderBadge,
} from '../components/ui/StitchGraphics';
import { StaggerContainer, StaggerItem } from '../components/ui/MotionPrimitives';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { AnimatedCounter, AnimatedMoneyText } from '../components/ui/TextEffects';
import type { CheckinRecord, ObligationRecord, TransactionRecord } from '../types/contract';

type CalendarEventKind =
  | 'TX_EXPENSE'
  | 'TX_INCOME'
  | 'MAINTENANCE'
  | 'DATE_NIGHT'
  | 'CHECKIN'
  | 'OBLIGATION_BILL'
  | 'OBLIGATION_SHARING'
  | 'SINKING_FUND';

interface UnifiedCalendarItem {
  id: string;
  dateIso: string; // YYYY-MM-DD
  kind: CalendarEventKind;
  title: string;
  subtitle: string;
  amount?: number;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function loadBerduaDateNight(familyId?: string | null): { title: string; dateIso: string; timeWib: string } | null {
  try {
    const raw = localStorage.getItem(`sakuruma_berdua_scrapbook_${familyId || 'default'}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { dateNight?: { title: string; dateIso: string; timeWib: string } | null };
    return parsed.dateNight || null;
  } catch {
    return null;
  }
}

export default function CalendarHubPage() {
  const { user, monthKey, setMonthKey, refreshTick, showToast, setActiveTab } = useApp();

  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => {
    const cached = getCachedGas<{ transactions: TransactionRecord[] }>('tx.list', { month_key: monthKey });
    return cached?.transactions ?? [];
  });
  const [checkins, setCheckins] = useState<CheckinRecord[]>(() => {
    const cached = getCachedGas<{ checkins: CheckinRecord[] }>('checkin.list', { limit: 30 });
    return cached?.checkins ?? [];
  });
  const [obligations, setObligations] = useState<ObligationRecord[]>(() => {
    const cached = getCachedGas<{ obligations: ObligationRecord[] }>('obligation.list', {
      month_key: monthKey,
    });
    return cached?.obligations ?? [];
  });
  const [calendarFilter, setCalendarFilter] = useState<'ALL' | 'CASHFLOW' | 'OBLIGATION' | 'FAMILY'>('ALL');
  const [selectedDay, setSelectedDay] = useState<string>(() => {
    const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    return todayWib.startsWith(monthKey) ? todayWib : `${monthKey}-01`;
  });

  useEffect(() => {
    const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    setSelectedDay(todayWib.startsWith(monthKey) ? todayWib : `${monthKey}-01`);

    void Promise.all([
      callGas<{ transactions: TransactionRecord[] }>('tx.list', { month_key: monthKey }),
      callGas<{ checkins: CheckinRecord[] }>('checkin.list', { limit: 30 }),
      callGas<{ obligations: ObligationRecord[] }>('obligation.list', { month_key: monthKey }),
    ]).then(([txRes, cRes, oRes]) => {
      if (isGasSuccess(txRes) && txRes.data?.transactions) {
        setTransactions(txRes.data.transactions.filter((t) => !t.is_archived));
      }
      if (isGasSuccess(cRes) && cRes.data?.checkins) {
        setCheckins(cRes.data.checkins);
      }
      if (isGasSuccess(oRes) && oRes.data?.obligations) {
        setObligations(oRes.data.obligations);
      }
    });
  }, [monthKey, refreshTick]);

  // Gabungkan seluruh aktivitas keluarga ke satu peta kalender terpadu
  const allItems = useMemo<UnifiedCalendarItem[]>(() => {
    const list: UnifiedCalendarItem[] = [];

    for (const tx of transactions) {
      const d = (tx.occurred_at || '').slice(0, 10);
      if (!d.startsWith(monthKey)) continue;
      list.push({
        id: `tx_${tx.tx_id}`,
        dateIso: d,
        kind: tx.tx_type === 'INCOME' ? 'TX_INCOME' : 'TX_EXPENSE',
        title: tx.note || tx.category_key.replace(/_/g, ' '),
        subtitle: `${tx.tx_type === 'INCOME' ? 'Pemasukan' : tx.tx_type === 'TRANSFER' ? 'Transfer' : 'Pengeluaran'} · ${tx.created_by_name || 'Keluarga'}`,
        amount: tx.amount,
      });
    }

    const maintEvents = extractMaintenanceCalendarEvents(loadMaintenanceAssets(user?.family_id));
    for (const m of maintEvents) {
      if (!m.dateIso.startsWith(monthKey)) continue;
      list.push({
        id: `m_${m.id}`,
        dateIso: m.dateIso,
        kind: 'MAINTENANCE',
        title: m.title,
        subtitle: m.subtitle,
        amount: m.estimatedCost,
      });
    }

    const dateNight = loadBerduaDateNight(user?.family_id);
    if (dateNight && dateNight.dateIso.startsWith(monthKey)) {
      list.push({
        id: `dn_${dateNight.dateIso}`,
        dateIso: dateNight.dateIso,
        kind: 'DATE_NIGHT',
        title: `Date Night: ${dateNight.title}`,
        subtitle: `Pukul ${dateNight.timeWib} WIB · Ruang Berdua`,
      });
    }

    for (const c of checkins) {
      const d = (c.created_at || '').slice(0, 10);
      if (!d.startsWith(monthKey)) continue;
      list.push({
        id: `ck_${c.checkin_id}`,
        dateIso: d,
        kind: 'CHECKIN',
        title: `Check-In Mingguan (Mood ${c.mood_score}/5)`,
        subtitle: c.highlight_note || c.action_item || 'Refleksi keuangan pasangan',
      });
    }

    const obligationEvents = buildObligationCalendarEvents(obligations, monthKey);
    for (const ev of obligationEvents) {
      list.push({
        id: ev.id,
        dateIso: ev.dateIso,
        kind: ev.kind,
        title: ev.title,
        subtitle: ev.subtitle,
        amount: ev.amount,
      });
    }

    return list;
  }, [transactions, checkins, obligations, monthKey, user?.family_id]);

  const filteredItems = useMemo(() => {
    if (calendarFilter === 'ALL') return allItems;
    return allItems.filter((it) => {
      if (calendarFilter === 'CASHFLOW') {
        return it.kind === 'TX_INCOME' || it.kind === 'TX_EXPENSE';
      }
      if (calendarFilter === 'OBLIGATION') {
        return (
          it.kind === 'OBLIGATION_BILL' ||
          it.kind === 'OBLIGATION_SHARING' ||
          it.kind === 'SINKING_FUND'
        );
      }
      return it.kind === 'MAINTENANCE' || it.kind === 'DATE_NIGHT' || it.kind === 'CHECKIN';
    });
  }, [allItems, calendarFilter]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarItem[]>();
    for (const it of filteredItems) {
      const arr = map.get(it.dateIso) || [];
      arr.push(it);
      map.set(it.dateIso, arr);
    }
    return map;
  }, [filteredItems]);

  // Build Monday-first calendar grid
  const calendarCells = useMemo(() => {
    const [y, m] = monthKey.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startOffset = (first.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
    const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateIso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, '0');
      cells.push({ dateIso: `${monthKey}-${dd}`, dayNum: d });
    }
    return cells;
  }, [monthKey]);

  const selectedItems = itemsByDate.get(selectedDay) || [];
  const selectedDayCashflow = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const it of selectedItems) {
      if (it.kind === 'TX_INCOME') inc += it.amount || 0;
      else if (it.kind === 'TX_EXPENSE') exp += it.amount || 0;
    }
    return { inc, exp };
  }, [selectedItems]);

  const monthlyStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let maintenanceCount = 0;
    let obligationCount = 0;
    let coupleCount = 0;
    for (const it of allItems) {
      if (it.kind === 'TX_INCOME') income += it.amount || 0;
      else if (it.kind === 'TX_EXPENSE') expense += it.amount || 0;
      else if (it.kind === 'MAINTENANCE') maintenanceCount += 1;
      else if (
        it.kind === 'SINKING_FUND' ||
        it.kind === 'OBLIGATION_BILL' ||
        it.kind === 'OBLIGATION_SHARING'
      ) {
        obligationCount += 1;
      } else coupleCount += 1;
    }
    return { income, expense, maintenanceCount, obligationCount, coupleCount };
  }, [allItems]);

  const handleSyncToGoogleCal = (item: UnifiedCalendarItem) => {
    const dayNum = Math.min(28, Math.max(1, Number(item.dateIso.slice(8, 10)) || 15));
    const url = buildGoogleCalendarUrl({
      title: `Sakuruma: ${item.title}`,
      description: `${item.subtitle}${item.amount ? ` (${formatIdr(item.amount)})` : ''}`,
      dayOfMonth: dayNum,
      hourWib: item.kind === 'DATE_NIGHT' ? 19 : 9,
      minuteWib: 0,
      durationMinutes: 45,
      repeatMonthly: false,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Membuka pengingat di Google Calendar.', 'success');
  };

  const handleExportMonthlyMoneyDate = () => {
    downloadIcsReminder(
      {
        title: 'Sakuruma: Rekap & Family Money Date Bulanan',
        description: 'Waktunya meninjau Kalender Keluarga, arus kas bulanan, dan jadwal perawatan aset di Sakuruma.',
        dayOfMonth: 28,
        hourWib: 20,
        repeatMonthly: true,
      },
      'sakuruma-kalender-keluarga.ics'
    );
    showToast('File kalender .ics bulanan berhasil diunduh.', 'success');
  };

  const kindStyle = (kind: CalendarEventKind) => {
    switch (kind) {
      case 'TX_INCOME':
        return { dot: 'bg-income', badge: 'bg-pastel-sage text-pastel-sage-ink', icon: 'south_west' };
      case 'TX_EXPENSE':
        return { dot: 'bg-accent', badge: 'bg-pastel-peach text-accent', icon: 'north_east' };
      case 'SINKING_FUND':
        return { dot: 'bg-[#0284C7]', badge: 'bg-pastel-sky text-pastel-sky-ink', icon: 'savings' };
      case 'OBLIGATION_BILL':
        return { dot: 'bg-[#DC2626]', badge: 'bg-pastel-blush text-pastel-blush-ink', icon: 'receipt_long' };
      case 'OBLIGATION_SHARING':
        return { dot: 'bg-[#059669]', badge: 'bg-pastel-sage text-pastel-sage-ink', icon: 'volunteer_activism' };
      case 'MAINTENANCE':
        return { dot: 'bg-[#D97706]', badge: 'bg-pastel-butter text-pastel-butter-ink', icon: 'build' };
      case 'DATE_NIGHT':
        return { dot: 'bg-[#8E4F57]', badge: 'bg-pastel-blush text-pastel-blush-ink', icon: 'favorite' };
      default:
        return { dot: 'bg-[#5A4099]', badge: 'bg-pastel-lavender text-pastel-lavender-ink', icon: 'mood' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Month Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <SectionHeaderBadge icon="calendar_month" tone="sky" size={22} />
          <div>
            <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
              Kalender Keluarga
            </h1>
            <p className="mt-0.5 text-xs text-muted">
              Rekap terpadu arus kas harian, jadwal perawatan aset &amp; STNK, Date Night, hingga pengingat Google Calendar.
            </p>
          </div>
          <CoupleCalendarIllustration className="hidden h-12 w-14 shrink-0 xl:block" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
          >
            <MatIcon name="pie_chart" size={16} className="text-accent" />
            <span>Anggaran</span>
          </button>
          <button
            type="button"
            onClick={handleExportMonthlyMoneyDate}
            className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-white shadow-xs"
          >
            <MatIcon name="event_repeat" size={16} />
            <span>Reminder Bulanan (.ics)</span>
          </button>
        </div>
      </div>

      {/* 5 Mini Summary Cards with Bidirectional Stagger */}
      <StaggerContainer className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StaggerItem className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/35 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pastel-sage-ink">
            <MatIcon name="south_west" size={14} />
            <span>Pemasukan Bulan Ini</span>
          </div>
          <div className="mt-1 text-sm font-extrabold text-income tabular-nums">
            <AnimatedMoneyText amount={monthlyStats.income} />
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl border border-pastel-peach-line bg-pastel-peach/35 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pastel-peach-ink">
            <MatIcon name="north_east" size={14} />
            <span>Pengeluaran Bulan Ini</span>
          </div>
          <div className="mt-1 text-sm font-extrabold text-ink tabular-nums">
            <AnimatedMoneyText amount={monthlyStats.expense} />
          </div>
        </StaggerItem>
        <StaggerItem>
          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className="flex h-full w-full flex-col rounded-2xl border border-pastel-sky-line bg-pastel-sky/40 p-3.5 text-left transition-colors hover:border-accent"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pastel-sky-ink">
              <MatIcon name="savings" size={14} />
              <span>Tagihan &amp; Sinking Fund</span>
            </div>
            <div className="mt-1 text-sm font-extrabold text-pastel-sky-ink tabular-nums">
              <AnimatedCounter value={monthlyStats.obligationCount} suffix=" jadwal" />
            </div>
          </button>
        </StaggerItem>
        <StaggerItem>
          <button
            type="button"
            onClick={() => setActiveTab('maintenance')}
            className="flex h-full w-full flex-col rounded-2xl border border-pastel-butter-line bg-pastel-butter/40 p-3.5 text-left transition-colors hover:border-accent"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pastel-butter-ink">
              <MatIcon name="build" size={14} />
              <span>Jadwal Servis &amp; Aset</span>
            </div>
            <div className="mt-1 text-sm font-extrabold text-pastel-butter-ink tabular-nums">
              <AnimatedCounter value={monthlyStats.maintenanceCount} suffix=" agenda" />
            </div>
          </button>
        </StaggerItem>
        <StaggerItem>
          <button
            type="button"
            onClick={() => setActiveTab('couple')}
            className="flex h-full w-full flex-col rounded-2xl border border-pastel-blush-line bg-pastel-blush/40 p-3.5 text-left transition-colors hover:border-accent"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pastel-blush-ink">
              <MatIcon name="favorite" size={14} />
              <span>Momen Berdua</span>
            </div>
            <div className="mt-1 text-sm font-extrabold text-pastel-blush-ink tabular-nums">
              <AnimatedCounter value={monthlyStats.coupleCount} suffix=" aktivitas" />
            </div>
          </button>
        </StaggerItem>
      </StaggerContainer>

      {/* Filter Cepat Kalender — Pintu Tunggal Arus Kas, Anggaran, Tagihan, & Keluarga */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter tampilan kalender">
        {(
          [
            { id: 'ALL', label: 'Semua Agenda', icon: 'apps' },
            { id: 'CASHFLOW', label: 'Arus Kas & Anggaran', icon: 'account_balance_wallet' },
            { id: 'OBLIGATION', label: 'Tagihan & Sinking Fund', icon: 'receipt_long' },
            { id: 'FAMILY', label: 'Perawatan & Berdua', icon: 'favorite' },
          ] as const
        ).map((tab) => {
          const active = calendarFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCalendarFilter(tab.id)}
              className={`tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-accent text-accent-on shadow-xs'
                  : 'border border-line bg-surface text-muted hover:bg-elevated hover:text-ink'
              }`}
            >
              <MatIcon name={tab.icon} size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: Swipeable Calendar Stack (7 cols) + Selected Day Recap (5 cols) */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SwipeableCardStack
            items={[shiftMonthKey(monthKey, -1), monthKey, shiftMonthKey(monthKey, 1)]}
            activeIndex={1}
            onIndexChange={(nextIdx) => {
              if (nextIdx === 2) setMonthKey(shiftMonthKey(monthKey, 1));
              else if (nextIdx === 0) setMonthKey(shiftMonthKey(monthKey, -1));
            }}
            getKey={(mk) => mk}
            layerThemes={['peach', 'sage', 'sky']}
            minHeightClass="min-h-[420px]"
            ariaLabel="Tumpukan kartu kalender keluarga dapat digeser antar bulan"
            leftCueLabel="Bulan Berikutnya"
            rightCueLabel="Bulan Sebelumnya"
            leftCueIcon="arrow_forward"
            rightCueIcon="arrow_back"
            showControls={false}
            showArrows={false}
            testId="calendar-month-stack"
            renderCard={(activeMk) => (
              <section className="rounded-3xl bg-surface p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-pastel-sky/75 text-pastel-sky-ink">
                      <MatIcon name="calendar_today" size={15} />
                    </span>
                    <span className="text-sm font-extrabold tracking-tight text-ink">
                      {formatMonthLabel(activeMk)}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1 text-[10px] font-semibold text-muted">
                    <MatIcon name="swipe" size={13} className="text-accent" />
                    <span>Geser kartu untuk ganti bulan</span>
                  </span>
                </div>

                <div className="mb-2.5 grid grid-cols-7 text-center text-[11px] font-bold text-muted">
                  {WEEKDAYS.map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
                  {calendarCells.map((cell, idx) => {
                    if (!cell.dateIso || !cell.dayNum) {
                      return <div key={`empty_${idx}`} className="aspect-square" />;
                    }
                    const dayItems = itemsByDate.get(cell.dateIso) || [];
                    const isSelected = cell.dateIso === selectedDay;
                    const uniqueKinds = Array.from(new Set(dayItems.map((i) => i.kind))).slice(0, 4);

                    return (
                      <button
                        key={cell.dateIso}
                        type="button"
                        onClick={() => setSelectedDay(cell.dateIso!)}
                        className={`flex aspect-square flex-col items-center justify-between rounded-2xl border p-1.5 transition-all ${
                          isSelected
                            ? 'border-accent bg-pastel-peach/80 shadow-xs'
                            : 'border-transparent bg-canvas/70 hover:border-line hover:bg-elevated/60'
                        }`}
                      >
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            isSelected ? 'text-accent' : 'text-ink'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        <div className="flex items-center gap-1">
                          {uniqueKinds.map((k) => (
                            <span key={k} className={`h-1.5 w-1.5 rounded-full ${kindStyle(k).dot}`} />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Legend */}
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-income" />Pemasukan</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" />Pengeluaran</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#0284C7]" />Sinking Fund</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#DC2626]" />Tagihan</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#D97706]" />Servis / STNK</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#8E4F57]" />Date Night</span>
                </div>
              </section>
            )}
          />
        </div>

        {/* Right: Selected Day Detail & 1-Click Google Calendar Reminder */}
        <section className="card-surface flex flex-col justify-between gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xs lg:col-span-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Rekap Harian</div>
                <h2 className="text-base font-extrabold text-ink">{selectedDay}</h2>
              </div>
              <span className="rounded-full bg-elevated px-2.5 py-1 text-[11px] font-bold text-ink">
                {selectedItems.length} item
              </span>
            </div>

            {(selectedDayCashflow.inc > 0 || selectedDayCashflow.exp > 0) && (
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line/70 bg-canvas/80 p-2.5 text-[11px]">
                <div>
                  <span className="text-muted">Masuk hari ini</span>
                  <p className="font-bold text-income tabular-nums">
                    +<MoneyText amount={selectedDayCashflow.inc} />
                  </p>
                </div>
                <div>
                  <span className="text-muted">Keluar hari ini</span>
                  <p className="font-bold text-ink tabular-nums">
                    -<MoneyText amount={selectedDayCashflow.exp} />
                  </p>
                </div>
              </div>
            )}

            {selectedItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-canvas/60 px-4 py-10 text-center">
                <MatIcon name="event_note" size={26} className="text-muted" />
                <p className="text-xs font-semibold text-ink">Belum ada aktivitas di tanggal ini</p>
                <p className="text-[11px] text-muted">
                  Transaksi, jadwal servis aset, dan Date Night otomatis terekap di sini.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {selectedItems.map((item) => {
                  const st = kindStyle(item.kind);
                  return (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2.5 rounded-2xl border border-line bg-canvas/80 p-3"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${st.badge}`}>
                          <MatIcon name={st.icon} size={16} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-ink">{item.title}</p>
                          <p className="truncate text-[11px] text-muted">{item.subtitle}</p>
                          {typeof item.amount === 'number' && item.amount > 0 && (
                            <p
                              className={`mt-0.5 text-xs font-extrabold tabular-nums ${
                                item.kind === 'TX_INCOME' ? 'text-income' : 'text-ink'
                              }`}
                            >
                              {item.kind === 'TX_INCOME' ? '+' : item.kind === 'TX_EXPENSE' ? '-' : ''}
                              <MoneyText amount={item.amount} />
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSyncToGoogleCal(item)}
                        title="Pasang pengingat di Google Calendar"
                        className="tactile flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-accent shadow-xs hover:bg-pastel-peach"
                      >
                        <MatIcon name="notification_add" size={16} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-elevated/60 p-3 text-[11px] leading-relaxed text-muted">
            <strong className="text-ink">Bebas Audit CASA:</strong> Tombol pengingat di setiap item langsung membuka
            Google Calendar Anda tanpa memerlukan izin OAuth baca/tulis kalender berisiko.
          </div>
        </section>
      </div>
    </div>
  );
}
