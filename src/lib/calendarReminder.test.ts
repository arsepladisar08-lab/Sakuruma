import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  computeNextMonthlyDateWib,
} from './calendarReminder.ts';

describe('calendarReminder (Zero-OAuth)', () => {
  it('computes next monthly date in WIB accurately when target day has passed', () => {
    // 2026-12-11T15:00:00Z = 2026-12-11 22:00 WIB
    const ref = new Date('2026-12-11T15:00:00.000Z');
    const nextPast = computeNextMonthlyDateWib(5, 9, 0, ref);
    assert.deepEqual(nextPast, { year: 2027, month: 1, day: 5, hour: 9, minute: 0 });

    const nextFuture = computeNextMonthlyDateWib(28, 20, 0, ref);
    assert.deepEqual(nextFuture, { year: 2026, month: 12, day: 28, hour: 20, minute: 0 });
  });

  it('builds Google Calendar recurring template URL with Asia/Jakarta timezone', () => {
    const ref = new Date('2026-12-11T10:00:00.000Z');
    const url = buildGoogleCalendarUrl(
      {
        title: 'Sakuruma Family Money Date',
        description: 'Evaluasi bulanan bersama',
        dayOfMonth: 28,
        hourWib: 20,
      },
      ref
    );
    assert.match(url, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
    assert.match(url, /ctz=Asia%2FJakarta/);
    assert.match(url, /RRULE%3AFREQ%3DMONTHLY%3BBYMONTHDAY%3D28/);
  });

  it('builds valid iCalendar (.ics) file content with VALARM', () => {
    const ref = new Date('2026-12-11T10:00:00.000Z');
    const ics = buildIcsContent(
      {
        title: 'Tagihan Listrik & Internet',
        description: 'Cek tagihan rutin di Sakuruma',
        dayOfMonth: 5,
        hourWib: 9,
      },
      ref
    );
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /DTSTART;TZID=Asia\/Jakarta:20270105T090000/);
    assert.match(ics, /RRULE:FREQ=MONTHLY;BYMONTHDAY=5/);
    assert.match(ics, /BEGIN:VALARM/);
    assert.match(ics, /END:VCALENDAR/);
  });
});
