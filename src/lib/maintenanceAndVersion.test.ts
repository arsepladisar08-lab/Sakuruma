import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAINTENANCE_ASSETS,
  computeMaintenanceItemStatus,
  extractMaintenanceCalendarEvents,
  loadMaintenanceAssets,
  type MaintenanceAsset,
} from './maintenanceStore.ts';
import { compareSemver } from './appVersion.ts';

const SAMPLE_ASSETS: MaintenanceAsset[] = [
  {
    id: 'asset_test_mobil',
    category: 'KENDARAAN',
    name: 'Mobil Harian',
    subtitle: 'Kendaraan Utama',
    photoDataUrl: null,
    odometerKm: 12450,
    odometerUpdatedAt: '2026-12-12',
    nextHighlightLabel: 'Servis berikut',
    nextHighlightDate: '2026-12-28',
    taxOrWarrantyLabel: 'STNK / Pajak',
    taxOrWarrantyDate: '2027-04-14',
    items: [
      {
        id: 'm_oli_mesin',
        name: 'Oli mesin',
        icon: 'water_drop',
        intervalKm: 10000,
        intervalMonths: 6,
        lastServiceKm: 11800,
        lastServiceDate: '2026-11-05',
        estimatedCost: 650000,
        categoryKey: 'transportasi',
      },
      {
        id: 'm_tekanan_ban',
        name: 'Spooring & balancing ban',
        icon: 'tire_repair',
        intervalKm: 10000,
        intervalMonths: 6,
        lastServiceKm: null,
        lastServiceDate: null,
        estimatedCost: 350000,
        categoryKey: 'transportasi',
      },
    ],
  },
  {
    id: 'asset_test_rumah',
    category: 'RUMAH',
    name: 'Rumah',
    subtitle: 'Perawatan Berkala Hunian',
    photoDataUrl: null,
    odometerKm: null,
    nextHighlightLabel: 'Cuci AC berikut',
    nextHighlightDate: '2027-01-15',
    taxOrWarrantyLabel: 'PBB Tahunan',
    taxOrWarrantyDate: '2027-08-31',
    items: [
      {
        id: 'r_cuci_ac',
        name: 'Cuci AC (2 unit)',
        icon: 'ac_unit',
        intervalMonths: 3,
        lastServiceDate: '2026-10-15',
        estimatedCost: 180000,
        categoryKey: 'tagihan_rumah',
      },
    ],
  },
];

describe('maintenanceStore', () => {
  it('starts completely empty with zero dummy assets and strips untouched legacy dummy data', () => {
    assert.equal(DEFAULT_MAINTENANCE_ASSETS.length, 0);
    assert.deepEqual(loadMaintenanceAssets('fresh_family'), []);

    const storeMap = new Map<string, string>();
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
    };
    try {
      const legacySeed = [
        {
          id: 'asset_mobil',
          category: 'KENDARAAN',
          name: 'Mobil Keluarga',
          subtitle: 'Kendaraan Utama',
          photoDataUrl: null,
          odometerKm: 12450,
          nextHighlightLabel: 'Servis berikut',
          nextHighlightDate: '2026-12-28',
          taxOrWarrantyLabel: 'STNK / Pajak',
          taxOrWarrantyDate: '2027-04-14',
          items: [],
        },
        SAMPLE_ASSETS[0],
      ];
      storeMap.set('sakuruma_maintenance_assets_fam1', JSON.stringify(legacySeed));
      const loaded = loadMaintenanceAssets('fam1');
      assert.equal(loaded.length, 1);
      assert.equal(loaded[0].id, 'asset_test_mobil');
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as Record<string, unknown>).localStorage;
      } else {
        (globalThis as Record<string, unknown>).localStorage = prevStorage;
      }
    }
  });

  it('computes AMAN, SEGERA, and BELUM_ADA_DATA statuses accurately', () => {
    const refNow = new Date('2026-12-12T03:00:00Z');
    const mobil = SAMPLE_ASSETS[0];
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
    const events = extractMaintenanceCalendarEvents(SAMPLE_ASSETS, new Date('2026-12-12T03:00:00Z'));
    assert.ok(events.length >= 5);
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
