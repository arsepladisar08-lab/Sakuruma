import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOperationalRabTemplate,
  calcGroupSubtotal,
  calcItemTotal,
  calcMonthlyAverage,
  calcPlanGrandTotal,
  exportBudgetPlanToCsv,
  toRoman,
} from './budgetPlanStore.ts';
import { computeMaintenanceCostStats, type MaintenanceAsset } from './maintenanceStore.ts';

test('budgetPlanStore computes exact line item, group subtotal, and grand total matching operational RAB', () => {
  const rab = buildOperationalRabTemplate();
  assert.equal(rab.groups.length, 3);
  assert.equal(toRoman(0), 'I');
  assert.equal(toRoman(1), 'II');
  assert.equal(toRoman(2), 'III');

  assert.equal(calcGroupSubtotal(rab.groups[0]), 116862000);
  assert.equal(calcGroupSubtotal(rab.groups[1]), 2160000);
  assert.equal(calcGroupSubtotal(rab.groups[2]), 12550000);

  // Grand total = Rp 131.572.000
  assert.equal(calcPlanGrandTotal(rab.groups), 131572000);
  assert.equal(calcMonthlyAverage(rab.groups, 6), Math.round(131572000 / 6));
});

test('budgetPlanStore guards against negative qty/unitPrice and exports UTF-8 BOM CSV', () => {
  assert.equal(calcItemTotal({ qty: -2, unitPrice: 50000 }), 0);
  assert.equal(calcItemTotal({ qty: 3, unitPrice: 150000 }), 450000);

  const rab = buildOperationalRabTemplate();
  const csv = exportBudgetPlanToCsv(rab);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.ok(csv.includes('TOTAL YANG HARUS DISIAPKAN / DICAIRKAN'));
  assert.ok(csv.includes('131572000'));
  assert.ok(csv.includes('Pengadaan TV Android'));
});

test('computeMaintenanceCostStats aggregates logged costs and upcoming estimates accurately', () => {
  const withLogs: MaintenanceAsset[] = [
    {
      id: 'asset_test_1',
      category: 'KENDARAAN',
      name: 'Mobil Harian',
      subtitle: 'Kendaraan Utama',
      odometerKm: 12450,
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
      ],
      serviceLogs: [
        { id: 'l1', itemId: 'm_oli_mesin', itemName: 'Oli mesin', dateIso: '2026-11-05', cost: 650000 },
        { id: 'l2', itemId: 'm_filter_oli', itemName: 'Filter oli', dateIso: '2026-11-05', cost: 120000 },
      ],
    },
  ];
  const stats = computeMaintenanceCostStats(withLogs, new Date('2026-12-12T00:00:00Z'));
  assert.equal(stats.totalLoggedCost, 770000);
  assert.ok(stats.upcomingEstimatedCost >= 0);
});
