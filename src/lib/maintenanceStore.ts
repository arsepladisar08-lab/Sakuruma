// Sakuruma Perawatan Aset (Kendaraan, Rumah, Elektronik) — Pure store & status calculator
// Terhubung langsung dengan Halaman Kalender Terpadu & Catat Transaksi Servis 1-Klik.

export type AssetCategory = 'KENDARAAN' | 'RUMAH' | 'ELEKTRONIK';
export type MaintenanceHealthStatus = 'AMAN' | 'SEGERA' | 'TERLEWAT' | 'BELUM_ADA_DATA';

export interface MaintenanceItem {
  id: string;
  name: string;
  icon: string;
  intervalKm?: number | null;
  intervalMonths?: number | null;
  lastServiceKm?: number | null;
  lastServiceDate?: string | null; // YYYY-MM-DD
  estimatedCost?: number;
  categoryKey: string; // Sakuruma transaction category key
}

export interface MaintenanceLogEntry {
  id: string;
  itemId: string;
  itemName: string;
  dateIso: string;
  cost: number;
  odometerKm?: number | null;
  walletName?: string;
  note?: string;
}

export interface MaintenanceAsset {
  id: string;
  category: AssetCategory;
  name: string;
  subtitle: string;
  photoDataUrl?: string | null;
  odometerKm?: number | null;
  odometerUpdatedAt?: string | null;
  nextHighlightLabel: string;
  nextHighlightDate: string; // YYYY-MM-DD
  taxOrWarrantyLabel: string;
  taxOrWarrantyDate: string; // YYYY-MM-DD
  items: MaintenanceItem[];
  serviceLogs?: MaintenanceLogEntry[];
}

export interface ComputedItemStatus {
  status: MaintenanceHealthStatus;
  badgeText: string;
  scheduleSummary: string;
  progressPercent: number; // 0..100 (higher = closer to due)
  dueDateIso: string | null;
}

export const DEFAULT_MAINTENANCE_ASSETS: MaintenanceAsset[] = [
  {
    id: 'asset_mobil',
    category: 'KENDARAAN',
    name: 'Mobil Keluarga',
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
        id: 'm_servis_berkala',
        name: 'Servis berkala',
        icon: 'build',
        intervalKm: 10000,
        intervalMonths: 6,
        lastServiceKm: 9200,
        lastServiceDate: '2026-08-05',
        estimatedCost: 1250000,
        categoryKey: 'transportasi',
      },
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
        id: 'm_filter_oli',
        name: 'Filter oli',
        icon: 'opacity',
        intervalKm: 10000,
        intervalMonths: 6,
        lastServiceKm: 11800,
        lastServiceDate: '2026-11-05',
        estimatedCost: 120000,
        categoryKey: 'transportasi',
      },
      {
        id: 'm_filter_udara',
        name: 'Filter udara',
        icon: 'air',
        intervalKm: 20000,
        intervalMonths: 12,
        lastServiceKm: 11800,
        lastServiceDate: '2026-11-05',
        estimatedCost: 185000,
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
    id: 'asset_rumah',
    category: 'RUMAH',
    name: 'Rumah Utama',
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
      {
        id: 'r_toren_air',
        name: 'Kuras tandon / toren air',
        icon: 'water',
        intervalMonths: 6,
        lastServiceDate: '2026-07-10',
        estimatedCost: 150000,
        categoryKey: 'tagihan_rumah',
      },
      {
        id: 'r_atap_talang',
        name: 'Cek atap & talang hujan',
        icon: 'roofing',
        intervalMonths: 6,
        lastServiceDate: null,
        estimatedCost: 250000,
        categoryKey: 'tagihan_rumah',
      },
    ],
  },
  {
    id: 'asset_elektronik',
    category: 'ELEKTRONIK',
    name: 'Perangkat Rumah',
    subtitle: 'Kulkas, Mesin Cuci & Filter Air',
    photoDataUrl: null,
    odometerKm: null,
    nextHighlightLabel: 'Cek berkala',
    nextHighlightDate: '2027-02-01',
    taxOrWarrantyLabel: 'Garansi Kulkas',
    taxOrWarrantyDate: '2028-05-20',
    items: [
      {
        id: 'e_mesin_cuci',
        name: 'Tub clean mesin cuci',
        icon: 'local_laundry_service',
        intervalMonths: 2,
        lastServiceDate: '2026-11-01',
        estimatedCost: 50000,
        categoryKey: 'tagihan_rumah',
      },
      {
        id: 'e_filter_air',
        name: 'Ganti cartridge filter air',
        icon: 'filter_alt',
        intervalMonths: 4,
        lastServiceDate: '2026-09-20',
        estimatedCost: 220000,
        categoryKey: 'tagihan_rumah',
      },
    ],
  },
];

function addMonthsIso(dateIso: string, months: number): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return dateIso;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1 + months, parts[2]));
  return d.toISOString().slice(0, 10);
}

export function computeMaintenanceItemStatus(
  item: MaintenanceItem,
  currentOdometerKm: number | null | undefined,
  now: Date = new Date()
): ComputedItemStatus {
  const parts: string[] = [];
  if (item.intervalKm) parts.push(`Tiap ${item.intervalKm.toLocaleString('id-ID')} km`);
  if (item.intervalMonths) parts.push(`${item.intervalMonths} bln`);
  const baseInterval = parts.join(' / ') || 'Berkala';

  const hasDate = Boolean(item.lastServiceDate);
  const hasKm = typeof item.lastServiceKm === 'number' && typeof currentOdometerKm === 'number';

  if (!hasDate && !hasKm) {
    return {
      status: 'BELUM_ADA_DATA',
      badgeText: 'Belum ada data',
      scheduleSummary: `${baseInterval} · belum pernah dicatat`,
      progressPercent: 0,
      dueDateIso: null,
    };
  }

  let daysLeft: number | null = null;
  let dueDateIso: string | null = null;
  let dateRatio = 0;

  if (hasDate && item.lastServiceDate && item.intervalMonths) {
    dueDateIso = addMonthsIso(item.lastServiceDate, item.intervalMonths);
    const dueMs = new Date(`${dueDateIso}T00:00:00Z`).getTime();
    const todayIso = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
    const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
    daysLeft = Math.round((dueMs - todayMs) / 86400000);
    const totalDays = Math.max(1, item.intervalMonths * 30);
    dateRatio = Math.max(0, Math.min(1, (totalDays - daysLeft) / totalDays));
  }

  let kmLeft: number | null = null;
  let kmRatio = 0;
  if (hasKm && item.intervalKm && typeof item.lastServiceKm === 'number' && typeof currentOdometerKm === 'number') {
    const usedKm = Math.max(0, currentOdometerKm - item.lastServiceKm);
    kmLeft = item.intervalKm - usedKm;
    kmRatio = Math.max(0, Math.min(1, usedKm / item.intervalKm));
  }

  const ratio = Math.max(dateRatio, kmRatio);
  const progressPercent = Math.round(ratio * 100);

  let status: MaintenanceHealthStatus = 'AMAN';
  if ((daysLeft !== null && daysLeft < 0) || (kmLeft !== null && kmLeft < 0)) {
    status = 'TERLEWAT';
  } else if ((daysLeft !== null && daysLeft <= 21) || (kmLeft !== null && kmLeft <= 1000) || progressPercent >= 80) {
    status = 'SEGERA';
  }

  let badgeText = 'Aman';
  if (status === 'TERLEWAT') {
    badgeText = daysLeft !== null && daysLeft < 0 ? `Lewat ${Math.abs(daysLeft)} hari` : 'Segera servis';
  } else if (kmLeft !== null && kmRatio >= dateRatio) {
    badgeText = `${kmLeft.toLocaleString('id-ID')} km lagi`;
  } else if (daysLeft !== null) {
    badgeText = `${daysLeft} hari lagi`;
  }

  const lastInfo = hasKm
    ? `terakhir ${item.lastServiceKm?.toLocaleString('id-ID')} km`
    : item.lastServiceDate
    ? `terakhir ${item.lastServiceDate}`
    : '';

  return {
    status,
    badgeText,
    scheduleSummary: lastInfo ? `${baseInterval} · ${lastInfo}` : baseInterval,
    progressPercent: Math.max(6, progressPercent),
    dueDateIso,
  };
}

export function loadMaintenanceAssets(familyId?: string | null): MaintenanceAsset[] {
  const key = `sakuruma_maintenance_assets_${familyId || 'default'}`;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as MaintenanceAsset[];
    }
  } catch {
    // ignore
  }
  return DEFAULT_MAINTENANCE_ASSETS;
}

export function saveMaintenanceAssets(assets: MaintenanceAsset[], familyId?: string | null): void {
  const key = `sakuruma_maintenance_assets_${familyId || 'default'}`;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(assets));
    }
  } catch {
    // ignore
  }
}

export interface MaintenanceCalendarEvent {
  id: string;
  dateIso: string; // YYYY-MM-DD
  title: string;
  subtitle: string;
  assetName: string;
  category: AssetCategory;
  estimatedCost?: number;
}

export function extractMaintenanceCalendarEvents(
  assets: MaintenanceAsset[],
  now: Date = new Date()
): MaintenanceCalendarEvent[] {
  const events: MaintenanceCalendarEvent[] = [];
  for (const asset of assets) {
    if (asset.nextHighlightDate) {
      events.push({
        id: `${asset.id}_highlight`,
        dateIso: asset.nextHighlightDate,
        title: `${asset.nextHighlightLabel} — ${asset.name}`,
        subtitle: asset.subtitle,
        assetName: asset.name,
        category: asset.category,
      });
    }
    if (asset.taxOrWarrantyDate) {
      events.push({
        id: `${asset.id}_tax`,
        dateIso: asset.taxOrWarrantyDate,
        title: `${asset.taxOrWarrantyLabel} — ${asset.name}`,
        subtitle: 'Pengingat pajak / garansi aset keluarga',
        assetName: asset.name,
        category: asset.category,
      });
    }
    for (const item of asset.items) {
      const st = computeMaintenanceItemStatus(item, asset.odometerKm, now);
      if (st.dueDateIso) {
        events.push({
          id: `${asset.id}_${item.id}`,
          dateIso: st.dueDateIso,
          title: `${item.name} (${asset.name})`,
          subtitle: st.scheduleSummary,
          assetName: asset.name,
          category: asset.category,
          estimatedCost: item.estimatedCost,
        });
      }
    }
  }
  return events;
}


export const QUICK_MAINTENANCE_TEMPLATES: Record<
  AssetCategory,
  Array<{ name: string; icon: string; intervalMonths: number; intervalKm?: number; estimatedCost: number }>
> = {
  KENDARAAN: [
    { name: 'Ganti oli mesin', icon: 'water_drop', intervalMonths: 6, intervalKm: 5000, estimatedCost: 550000 },
    { name: 'Cek kampas rem', icon: 'build', intervalMonths: 6, intervalKm: 10000, estimatedCost: 350000 },
    { name: 'Ganti aki kendaraan', icon: 'battery_charging_full', intervalMonths: 24, intervalKm: 40000, estimatedCost: 950000 },
    { name: 'Servis AC mobil', icon: 'ac_unit', intervalMonths: 12, intervalKm: 20000, estimatedCost: 450000 },
  ],
  RUMAH: [
    { name: 'Cuci AC rutin', icon: 'ac_unit', intervalMonths: 3, estimatedCost: 150000 },
    { name: 'Kuras tandon air', icon: 'water', intervalMonths: 6, estimatedCost: 150000 },
    { name: 'Semprot anti-rayap / hama', icon: 'pest_control', intervalMonths: 12, estimatedCost: 400000 },
    { name: 'Cek instalasi listrik & MCB', icon: 'bolt', intervalMonths: 12, estimatedCost: 200000 },
  ],
  ELEKTRONIK: [
    { name: 'Tub clean mesin cuci', icon: 'local_laundry_service', intervalMonths: 2, estimatedCost: 50000 },
    { name: 'Ganti cartridge filter air', icon: 'filter_alt', intervalMonths: 4, estimatedCost: 220000 },
    { name: 'Bersihkan kondensor kulkas', icon: 'kitchen', intervalMonths: 6, estimatedCost: 100000 },
    { name: 'Descaling dispenser / kopi', icon: 'water_drop', intervalMonths: 3, estimatedCost: 45000 },
  ],
};

export interface MaintenanceCostStats {
  totalLoggedCost: number;
  upcomingEstimatedCost: number;
  overdueCount: number;
  soonCount: number;
}

export function computeMaintenanceCostStats(
  assets: MaintenanceAsset[],
  now: Date = new Date()
): MaintenanceCostStats {
  let totalLoggedCost = 0;
  let upcomingEstimatedCost = 0;
  let overdueCount = 0;
  let soonCount = 0;

  for (const asset of assets) {
    for (const log of asset.serviceLogs || []) {
      totalLoggedCost += Math.max(0, Math.round(log.cost || 0));
    }
    for (const item of asset.items) {
      const st = computeMaintenanceItemStatus(item, asset.odometerKm, now);
      if (st.status === 'TERLEWAT') {
        overdueCount += 1;
        upcomingEstimatedCost += Math.max(0, Math.round(item.estimatedCost || 0));
      } else if (st.status === 'SEGERA') {
        soonCount += 1;
        upcomingEstimatedCost += Math.max(0, Math.round(item.estimatedCost || 0));
      }
    }
  }

  return { totalLoggedCost, upcomingEstimatedCost, overdueCount, soonCount };
}
