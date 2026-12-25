import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAINTENANCE_ASSETS,
  computeMaintenanceItemStatus,
  extractMaintenanceCalendarEvents,
} from './maintenanceStore.ts';
import { compareSemver } from './appVersion.ts';

describe('maintenanceStore', () => {
  it('computes AMAN, SEGERA, and BELUM_ADA_DATA statuses accurately', () => {
    const refNow = new Date('2026-12-12T03:00:00Z');
    const mobil = DEFAULT_MAINTENANCE_ASSETS[0];
    const oli = mobil.items.find((i) => i.id === 'm_oli_mesin')!;
    const ban = mobil.items.find((i) => i.id === 'm_tekanan_ban')!;

    const stOli = computeMaintenanceItemStatus(oli, 12450, refNow);
    assert.equal(stOli.status, 'AMAN');
    assert.ok(stOli.progressPercent > 0 && stOli.progressPercent < 80);

    const stBan = computeMaintenanceItemStatus(ban, 12450, refNow);
    assert.equal(stBan.status, 'BELUM_ADA_DATA');
    assert.equal(stBan.progressPercent, 0);

    // Near odometer limit (lastServiceKm 11800, interval 10000 -> due at 21800)
    const stNear = computeMaintenanceItemStatus(oli, 21200, refNow);
    assert.equal(stNear.status, 'SEGERA');
    assert.match(stNear.badgeText, /600 km lagi/);
  });

  it('extracts upcoming calendar events from maintenance assets', () => {
    const events = extractMaintenanceCalendarEvents(DEFAULT_MAINTENANCE_ASSETS, new Date('2026-12-12T03:00:00Z'));
    assert.ok(events.length >= 6);
    assert.ok(events.some((e) => e.title.includes('STNK / Pajak')));
    assert.ok(events.some((e) => e.title.includes('Cuci AC')));
  });
});

describe('appVersion compareSemver', () => {
  it('compares semantic version strings properly', () => {
    assert.equal(compareSemver('2.6.1', '2.6.0'), 1);
    assert.equal(compareSemver('2.6.0', '2.6.0'), 0);
    assert.equal(compareSemver('2.5.9', '2.6.0'), -1);
    assert.equal(compareSemver('v3.0.0', '2.9.9'), 1);
  });
});
