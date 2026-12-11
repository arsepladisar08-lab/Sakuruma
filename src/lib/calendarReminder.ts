// Zero-OAuth Google Calendar & iCalendar (.ics) reminder generator
// Memungkinkan user menjadwalkan pengingat tagihan rutin & Family Money Date
// langsung ke Google Calendar / Apple Calendar tanpa memerlukan Sensitive OAuth Scope.

export interface CalendarReminderInput {
  title: string;
  description: string;
  dayOfMonth: number; // 1..28
  hourWib: number; // 0..23
  minuteWib?: number; // 0..59
  durationMinutes?: number;
  repeatMonthly?: boolean;
  location?: string;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function computeNextMonthlyDateWib(
  dayOfMonth: number,
  hourWib: number,
  minuteWib = 0,
  now: Date = new Date()
): { year: number; month: number; day: number; hour: number; minute: number } {
  const safeDay = Math.max(1, Math.min(28, Math.round(dayOfMonth)));
  const safeHour = Math.max(0, Math.min(23, Math.round(hourWib)));
  const safeMin = Math.max(0, Math.min(59, Math.round(minuteWib)));

  // Convert reference `now` to Asia/Jakarta (UTC+7)
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  let year = wib.getUTCFullYear();
  let month = wib.getUTCMonth() + 1; // 1..12
  const currentDay = wib.getUTCDate();
  const currentMinutes = wib.getUTCHours() * 60 + wib.getUTCMinutes();
  const targetMinutes = safeHour * 60 + safeMin;

  if (safeDay < currentDay || (safeDay === currentDay && targetMinutes <= currentMinutes)) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return { year, month, day: safeDay, hour: safeHour, minute: safeMin };
}

function formatLocalStamp(year: number, month: number, day: number, hour: number, minute: number): string {
  return `${year}${pad2(month)}${pad2(day)}T${pad2(hour)}${pad2(minute)}00`;
}

export function buildGoogleCalendarUrl(input: CalendarReminderInput, now: Date = new Date()): string {
  const start = computeNextMonthlyDateWib(input.dayOfMonth, input.hourWib, input.minuteWib ?? 0, now);
  const duration = Math.max(15, Math.min(180, Math.round(input.durationMinutes ?? 30)));
  const endTotalMin = start.hour * 60 + start.minute + duration;
  const endHour = Math.min(23, Math.floor(endTotalMin / 60));
  const endMin = endTotalMin >= 24 * 60 ? 59 : endTotalMin % 60;

  const startStr = formatLocalStamp(start.year, start.month, start.day, start.hour, start.minute);
  const endStr = formatLocalStamp(start.year, start.month, start.day, endHour, endMin);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates: `${startStr}/${endStr}`,
    ctz: 'Asia/Jakarta',
    details: input.description,
    location: input.location || 'https://sakuruma.levelupmedia.workers.dev',
  });

  if (input.repeatMonthly !== false) {
    params.set('recur', `RRULE:FREQ=MONTHLY;BYMONTHDAY=${start.day}`);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildIcsContent(input: CalendarReminderInput, now: Date = new Date()): string {
  const start = computeNextMonthlyDateWib(input.dayOfMonth, input.hourWib, input.minuteWib ?? 0, now);
  const duration = Math.max(15, Math.min(180, Math.round(input.durationMinutes ?? 30)));
  const endTotalMin = start.hour * 60 + start.minute + duration;
  const endHour = Math.min(23, Math.floor(endTotalMin / 60));
  const endMin = endTotalMin >= 24 * 60 ? 59 : endTotalMin % 60;

  const startStr = formatLocalStamp(start.year, start.month, start.day, start.hour, start.minute);
  const endStr = formatLocalStamp(start.year, start.month, start.day, endHour, endMin);
  const stampUtc = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const uid = `sakuruma-${start.year}${pad2(start.month)}${pad2(start.day)}-${start.hour}${pad2(start.minute)}@sakuruma.app`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sakuruma//Family Finance Reminder//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stampUtc}`,
    `DTSTART;TZID=Asia/Jakarta:${startStr}`,
    `DTEND;TZID=Asia/Jakarta:${endStr}`,
    ...(input.repeatMonthly !== false ? [`RRULE:FREQ=MONTHLY;BYMONTHDAY=${start.day}`] : []),
    `SUMMARY:${escapeIcsText(input.title)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `LOCATION:${escapeIcsText(input.location || 'https://sakuruma.levelupmedia.workers.dev')}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(input.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}

export function downloadIcsReminder(input: CalendarReminderInput, filename = 'pengingat-sakuruma.ics'): void {
  const content = buildIcsContent(input);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
