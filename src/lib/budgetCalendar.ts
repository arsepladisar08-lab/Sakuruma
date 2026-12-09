import type { TransactionRecord } from '../types/contract';

export type CalendarDotTone = 'income' | 'warning' | 'primary' | null;

export interface BudgetCalendarDay {
  day: number;
  dateKey: string;
  isToday: boolean;
  transactions: TransactionRecord[];
  totalIncome: number;
  totalExpense: number;
  dotTone: CalendarDotTone;
}

export interface BudgetCalendarMonth {
  monthKey: string;
  year: number;
  monthIndex: number; // 0-based
  leadingEmptyDays: number; // 0 (Sunday) .. 6 (Saturday)
  daysInMonth: number;
  days: BudgetCalendarDay[];
}

const BILL_CATEGORY_KEYWORDS = ['utilitas', 'listrik', 'tagihan', 'cicilan', 'internet', 'sewa'];

function isBillOrRoutineTx(tx: TransactionRecord): boolean {
  if (tx.tx_type === 'GOAL_CONTRIBUTION') return true;
  const hay = `${tx.category_key || ''} ${tx.note || ''}`.toLowerCase();
  return BILL_CATEGORY_KEYWORDS.some((kw) => hay.includes(kw));
}

function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [yStr, mStr] = (monthKey || '').split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return { year, monthIndex: month - 1 };
}

function extractLocalDayKey(isoOrDate: string): string {
  if (!isoOrDate) return '';
  // Prefer YYYY-MM-DD prefix if ISO formatted to avoid timezone day-shift bugs
  const prefix = isoOrDate.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return prefix;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildBudgetCalendarMonth(
  monthKey: string,
  transactions: readonly TransactionRecord[],
  today: Date = new Date()
): BudgetCalendarMonth {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const firstOfMonth = new Date(year, monthIndex, 1);
  const leadingEmptyDays = firstOfMonth.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;

  const grouped = new Map<string, TransactionRecord[]>();
  for (const tx of transactions) {
    if (tx.is_archived) continue;
    const key = extractLocalDayKey(tx.occurred_at);
    if (!key.startsWith(monthPrefix)) continue;
    const list = grouped.get(key) ?? [];
    list.push(tx);
    grouped.set(key, list);
  }

  const days: BudgetCalendarDay[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = `${monthPrefix}-${String(d).padStart(2, '0')}`;
    const dayTxs = grouped.get(dateKey) ?? [];

    let totalIncome = 0;
    let totalExpense = 0;
    let hasBillOrRoutine = false;

    for (const tx of dayTxs) {
      if (tx.tx_type === 'INCOME') {
        totalIncome += tx.amount;
      } else if (tx.tx_type === 'EXPENSE' || tx.tx_type === 'GOAL_CONTRIBUTION') {
        totalExpense += tx.amount;
      }
      if (isBillOrRoutineTx(tx)) {
        hasBillOrRoutine = true;
      }
    }

    let dotTone: CalendarDotTone = null;
    if (dayTxs.length > 0) {
      if (totalIncome > 0 && totalExpense === 0) {
        dotTone = 'income';
      } else if (hasBillOrRoutine) {
        dotTone = 'warning';
      } else if (totalIncome > 0) {
        dotTone = 'income';
      } else {
        dotTone = 'primary';
      }
    }

    days.push({
      day: d,
      dateKey,
      isToday: dateKey === todayKey,
      transactions: dayTxs,
      totalIncome,
      totalExpense,
      dotTone,
    });
  }

  return {
    monthKey: monthPrefix,
    year,
    monthIndex,
    leadingEmptyDays,
    daysInMonth,
    days,
  };
}

export function getDefaultSelectedDay(calendar: BudgetCalendarMonth): number {
  const todayDay = calendar.days.find((d) => d.isToday);
  if (todayDay) return todayDay.day;

  for (let i = calendar.days.length - 1; i >= 0; i -= 1) {
    if (calendar.days[i].transactions.length > 0) {
      return calendar.days[i].day;
    }
  }
  return 1;
}
