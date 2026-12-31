import { ModalPortal } from '../components/ui/ModalPortal';
import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatIdr, getTodayDateKey, newIdempotencyKey } from '../lib/format';
import { buildGoogleCalendarUrl } from '../lib/calendarReminder';
import {
  QUICK_MAINTENANCE_TEMPLATES,
  computeMaintenanceCostStats,
  computeMaintenanceItemStatus,
  loadMaintenanceAssets,
  saveMaintenanceAssets,
  type AssetCategory,
  type MaintenanceAsset,
  type MaintenanceHealthStatus,
  type MaintenanceItem,
  type MaintenanceLogEntry,
} from '../lib/maintenanceStore';
import { MoneyText } from '../components/ui/MoneyText';
import {
  AssetCareIllustration,
  MatIcon,
  SectionHeaderBadge,
} from '../components/ui/StitchGraphics';
import {
  EASE_PREMIUM,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { AnimatedMoneyText } from '../components/ui/TextEffects';
import type { WalletRecord } from '../types/contract';

type HealthFilter = 'ALL' | 'AMAN' | 'PERHATIAN' | 'BELUM_ADA_DATA';

function formatShortIdDate(iso: string): string {
  if (!iso || iso.length < 10) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${months[m - 1] || ''} ${y}`;
}

const STANDARD_MAINTENANCE_PRESETS: Record<AssetCategory, Omit<MaintenanceItem, 'id'>[]> = {
  KENDARAAN: [
    { name: 'Oli mesin', icon: 'water_drop', intervalKm: 10000, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 650000, categoryKey: 'transportasi' },
    { name: 'Filter oli', icon: 'opacity', intervalKm: 10000, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 120000, categoryKey: 'transportasi' },
    { name: 'Servis berkala', icon: 'build', intervalKm: 10000, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 1250000, categoryKey: 'transportasi' },
    { name: 'Spooring & balancing ban', icon: 'tire_repair', intervalKm: 10000, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 350000, categoryKey: 'transportasi' },
  ],
  RUMAH: [
    { name: 'Cuci AC rutin', icon: 'ac_unit', intervalKm: null, intervalMonths: 3, lastServiceKm: null, lastServiceDate: null, estimatedCost: 150000, categoryKey: 'rumah_tangga' },
    { name: 'Bersihkan toren & filter air', icon: 'water_drop', intervalKm: null, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 200000, categoryKey: 'rumah_tangga' },
    { name: 'Cek atap & talang air', icon: 'roofing', intervalKm: null, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 300000, categoryKey: 'rumah_tangga' },
    { name: 'Cek instalasi listrik & gas', icon: 'bolt', intervalKm: null, intervalMonths: 12, lastServiceKm: null, lastServiceDate: null, estimatedCost: 250000, categoryKey: 'rumah_tangga' },
  ],
  ELEKTRONIK: [
    { name: 'Bersihkan filter AC / kulkas', icon: 'cleaning_services', intervalKm: null, intervalMonths: 3, lastServiceKm: null, lastServiceDate: null, estimatedCost: 120000, categoryKey: 'rumah_tangga' },
    { name: 'Pembersihan kipas & backup laptop', icon: 'laptop_mac', intervalKm: null, intervalMonths: 6, lastServiceKm: null, lastServiceDate: null, estimatedCost: 150000, categoryKey: 'elektronik' },
    { name: 'Cek kabel & stabilizer daya', icon: 'electrical_services', intervalKm: null, intervalMonths: 12, lastServiceKm: null, lastServiceDate: null, estimatedCost: 100000, categoryKey: 'elektronik' },
  ],
};

export default function MaintenancePage() {
  const { user, showToast, triggerRefresh } = useApp();
  const [assets, setAssets] = useState<MaintenanceAsset[]>(() => loadMaintenanceAssets(user?.family_id));
  const [activeCategory, setActiveCategory] = useState<AssetCategory>('KENDARAAN');
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL');

  // Asset CRUD modals
  const [assetModalMode, setAssetModalMode] = useState<'add' | 'edit' | null>(null);
  const [assetNameDraft, setAssetNameDraft] = useState('');
  const [assetSubDraft, setAssetSubDraft] = useState('');
  const [assetOdoDraft, setAssetOdoDraft] = useState('');
  const [assetNextLabelDraft, setAssetNextLabelDraft] = useState('Servis berikut');
  const [assetNextDateDraft, setAssetNextDateDraft] = useState('');
  const [assetTaxLabelDraft, setAssetTaxLabelDraft] = useState('STNK / Pajak');
  const [assetTaxDateDraft, setAssetTaxDateDraft] = useState('');

  // Odometer modal
  const [kmModalOpen, setKmModalOpen] = useState(false);
  const [kmInput, setKmInput] = useState('');

  // Add / Edit Item inline form
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemMonths, setNewItemMonths] = useState('6');
  const [newItemKm, setNewItemKm] = useState('10000');
  const [newItemCost, setNewItemCost] = useState('300000');

  // Log service & record expense modal
  const [loggingItem, setLoggingItem] = useState<MaintenanceItem | null>(null);
  const [serviceCostInput, setServiceCostInput] = useState('');
  const [serviceDateInput, setServiceDateInput] = useState(() => getTodayDateKey());
  const [serviceWalletId, setServiceWalletId] = useState('');
  const [serviceNoteInput, setServiceNoteInput] = useState('');
  const [recordToTx, setRecordToTx] = useState(true);
  const [savingService, setSavingService] = useState(false);

  const [wallets, setWallets] = useState<WalletRecord[]>(() => {
    const cached = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list', {});
    return (cached?.wallets ?? []).filter((w) => w.status === 'ACTIVE');
  });

  useEffect(() => {
    saveMaintenanceAssets(assets, user?.family_id);
  }, [assets, user?.family_id]);

  useEffect(() => {
    void callGas<{ wallets: WalletRecord[] }>('wallet.list', {}).then((res) => {
      if (isGasSuccess(res) && res.data?.wallets) {
        const active = res.data.wallets.filter((w) => w.status === 'ACTIVE');
        setWallets(active);
        if (active[0]) setServiceWalletId((prev) => prev || active[0].wallet_id);
      }
    });
  }, []);

  const categoryAssets = useMemo(
    () => assets.filter((a) => a.category === activeCategory),
    [assets, activeCategory]
  );

  const currentAsset = useMemo(
    () => categoryAssets.find((a) => a.id === selectedAssetId) || categoryAssets[0] || null,
    [categoryAssets, selectedAssetId]
  );

  const globalStats = useMemo(() => computeMaintenanceCostStats(assets), [assets]);

  const computedItems = useMemo(() => {
    if (!currentAsset) return [];
    return currentAsset.items.map((item) => ({
      item,
      computed: computeMaintenanceItemStatus(item, currentAsset.odometerKm),
    }));
  }, [currentAsset]);

  const counts = useMemo(() => {
    let aman = 0;
    let perhatian = 0;
    let belum = 0;
    for (const row of computedItems) {
      if (row.computed.status === 'AMAN') aman += 1;
      else if (row.computed.status === 'BELUM_ADA_DATA') belum += 1;
      else perhatian += 1;
    }
    return { all: computedItems.length, aman, perhatian, belum };
  }, [computedItems]);

  const filteredItems = useMemo(() => {
    return computedItems.filter(({ computed }) => {
      if (healthFilter === 'ALL') return true;
      if (healthFilter === 'AMAN') return computed.status === 'AMAN';
      if (healthFilter === 'BELUM_ADA_DATA') return computed.status === 'BELUM_ADA_DATA';
      return computed.status === 'SEGERA' || computed.status === 'TERLEWAT';
    });
  }, [computedItems, healthFilter]);

  const openAddAssetModal = () => {
    setAssetModalMode('add');
    setAssetNameDraft('');
    setAssetSubDraft(
      activeCategory === 'KENDARAAN'
        ? 'Motor / Mobil Harian'
        : activeCategory === 'RUMAH'
        ? 'Hunian / Properti'
        : 'Perangkat Rumah Tangga'
    );
    setAssetOdoDraft(activeCategory === 'KENDARAAN' ? '0' : '');
    setAssetNextLabelDraft(
      activeCategory === 'KENDARAAN' ? 'Servis berikut' : activeCategory === 'RUMAH' ? 'Perawatan berikut' : 'Cek berkala'
    );
    setAssetNextDateDraft(getTodayDateKey());
    setAssetTaxLabelDraft(
      activeCategory === 'KENDARAAN' ? 'STNK / Pajak' : activeCategory === 'RUMAH' ? 'PBB Tahunan' : 'Garansi'
    );
    setAssetTaxDateDraft(getTodayDateKey());
  };

  const openEditAssetModal = () => {
    if (!currentAsset) return;
    setAssetModalMode('edit');
    setAssetNameDraft(currentAsset.name);
    setAssetSubDraft(currentAsset.subtitle);
    setAssetOdoDraft(typeof currentAsset.odometerKm === 'number' ? String(currentAsset.odometerKm) : '');
    setAssetNextLabelDraft(currentAsset.nextHighlightLabel);
    setAssetNextDateDraft(currentAsset.nextHighlightDate);
    setAssetTaxLabelDraft(currentAsset.taxOrWarrantyLabel);
    setAssetTaxDateDraft(currentAsset.taxOrWarrantyDate);
  };

  const handleSaveAssetModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetNameDraft.trim()) {
      showToast('Nama aset wajib diisi.', 'error');
      return;
    }
    const odoVal =
      activeCategory === 'KENDARAAN' && assetOdoDraft.trim() !== ''
        ? Math.max(0, Math.round(Number(assetOdoDraft.replace(/\D/g, '') || 0)))
        : null;

    if (assetModalMode === 'add') {
      const created: MaintenanceAsset = {
        id: `asset_${Date.now().toString(36)}`,
        category: activeCategory,
        name: assetNameDraft.trim().slice(0, 50),
        subtitle: assetSubDraft.trim().slice(0, 60) || 'Aset Keluarga',
        odometerKm: odoVal,
        odometerUpdatedAt: odoVal !== null ? getTodayDateKey() : null,
        nextHighlightLabel: assetNextLabelDraft.trim() || 'Jadwal berikut',
        nextHighlightDate: assetNextDateDraft || getTodayDateKey(),
        taxOrWarrantyLabel: assetTaxLabelDraft.trim() || 'Pajak / Garansi',
        taxOrWarrantyDate: assetTaxDateDraft || getTodayDateKey(),
        items: [],
        serviceLogs: [],
      };
      setAssets((prev) => [...prev, created]);
      setSelectedAssetId(created.id);
      setAssetModalMode(null);
      showToast(`Aset "${created.name}" ditambahkan.`, 'success');
    } else if (assetModalMode === 'edit' && currentAsset) {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === currentAsset.id
            ? {
                ...a,
                name: assetNameDraft.trim().slice(0, 50),
                subtitle: assetSubDraft.trim().slice(0, 60) || a.subtitle,
                odometerKm: a.category === 'KENDARAAN' ? odoVal : null,
                nextHighlightLabel: assetNextLabelDraft.trim() || a.nextHighlightLabel,
                nextHighlightDate: assetNextDateDraft || a.nextHighlightDate,
                taxOrWarrantyLabel: assetTaxLabelDraft.trim() || a.taxOrWarrantyLabel,
                taxOrWarrantyDate: assetTaxDateDraft || a.taxOrWarrantyDate,
              }
            : a
        )
      );
      setAssetModalMode(null);
      showToast('Informasi aset diperbarui.', 'success');
    }
  };

  const handleDeleteCurrentAsset = () => {
    if (!currentAsset) return;
    setAssets((prev) => prev.filter((a) => a.id !== currentAsset.id));
    setSelectedAssetId('');
    setAssetModalMode(null);
    showToast(`Aset "${currentAsset.name}" dihapus.`, 'info');
  };

  const handleOpenKmModal = () => {
    if (!currentAsset) return;
    setKmInput(String(currentAsset.odometerKm ?? 0));
    setKmModalOpen(true);
  };

  const handleSaveKm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAsset) return;
    const nextKm = Math.max(0, Math.round(Number(kmInput.replace(/\D/g, '') || 0)));
    const todayIso = getTodayDateKey();
    setAssets((prev) =>
      prev.map((a) =>
        a.id === currentAsset.id
          ? { ...a, odometerKm: nextKm, odometerUpdatedAt: todayIso }
          : a
      )
    );
    setKmModalOpen(false);
    showToast(`Odometer diperbarui ke ${nextKm.toLocaleString('id-ID')} km.`, 'success');
  };

  const handleInstallStandardPackage = () => {
    if (!currentAsset) return;
    const presets = STANDARD_MAINTENANCE_PRESETS[currentAsset.category] || STANDARD_MAINTENANCE_PRESETS.RUMAH;
    const existingNames = new Set(currentAsset.items.map((it) => it.name.trim().toLowerCase()));
    const nowStamp = Date.now();
    const toAdd: MaintenanceItem[] = presets
      .filter((p) => !existingNames.has(p.name.trim().toLowerCase()))
      .map((p, idx) => ({
        ...p,
        id: `m_std_${currentAsset.category.toLowerCase()}_${nowStamp}_${idx}`,
      }));

    if (toAdd.length === 0) {
      setHealthFilter('ALL');
      showToast('Semua jadwal standar sudah terpasang pada aset ini.', 'info');
      return;
    }

    setAssets((prev) =>
      prev.map((a) =>
        a.id === currentAsset.id ? { ...a, items: [...a.items, ...toAdd] } : a
      )
    );
    setHealthFilter('ALL');
    showToast(`Paket jadwal standar (${toAdd.length} item) dipasang untuk ${currentAsset.name}.`, 'success');
  };

  const openAddItemForm = () => {
    if (!currentAsset) {
      showToast('Tambahkan aset terlebih dahulu sebelum membuat jadwal.', 'info');
      openAddAssetModal();
      return;
    }
    setEditingItemId(null);
    setNewItemName('');
    setNewItemMonths('6');
    setNewItemKm('10000');
    setNewItemCost('300000');
    setItemFormOpen(true);
  };

  const openEditItemForm = (item: MaintenanceItem) => {
    setEditingItemId(item.id);
    setNewItemName(item.name);
    setNewItemMonths(String(item.intervalMonths || 6));
    setNewItemKm(String(item.intervalKm || 0));
    setNewItemCost(String(item.estimatedCost || 0));
    setItemFormOpen(true);
  };

  const handleApplyQuickTemplate = (tpl: (typeof QUICK_MAINTENANCE_TEMPLATES)[AssetCategory][number]) => {
    if (!currentAsset) return;
    const exists = currentAsset.items.some((it) => it.name.toLowerCase() === tpl.name.toLowerCase());
    if (exists) {
      showToast(`"${tpl.name}" sudah ada di daftar ${currentAsset.name}.`, 'info');
      return;
    }
    const created: MaintenanceItem = {
      id: `m_${Date.now().toString(36)}`,
      name: tpl.name,
      icon: tpl.icon,
      intervalKm: activeCategory === 'KENDARAAN' ? tpl.intervalKm ?? null : null,
      intervalMonths: tpl.intervalMonths,
      lastServiceKm: null,
      lastServiceDate: null,
      estimatedCost: tpl.estimatedCost,
      categoryKey: activeCategory === 'KENDARAAN' ? 'transportasi' : 'tagihan_rumah',
    };
    setAssets((prev) =>
      prev.map((a) => (a.id === currentAsset.id ? { ...a, items: [...a.items, created] } : a))
    );
    showToast(`Template "${tpl.name}" ditambahkan.`, 'success');
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAsset) return;
    if (!newItemName.trim()) {
      showToast('Masukkan nama komponen / jadwal perawatan.', 'error');
      return;
    }
    const estCost = Math.max(0, Math.round(Number(newItemCost.replace(/\D/g, '') || 0)));
    const intMonths = Math.max(1, Math.round(Number(newItemMonths) || 6));
    const intKm =
      activeCategory === 'KENDARAAN' ? Math.max(0, Math.round(Number(newItemKm) || 0)) || null : null;

    if (editingItemId) {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === currentAsset.id
            ? {
                ...a,
                items: a.items.map((it) =>
                  it.id === editingItemId
                    ? {
                        ...it,
                        name: newItemName.trim().slice(0, 60),
                        intervalMonths: intMonths,
                        intervalKm: intKm,
                        estimatedCost: estCost,
                      }
                    : it
                ),
              }
            : a
        )
      );
      showToast('Komponen perawatan diperbarui.', 'success');
    } else {
      const created: MaintenanceItem = {
        id: `m_${Date.now().toString(36)}`,
        name: newItemName.trim().slice(0, 60),
        icon:
          activeCategory === 'KENDARAAN'
            ? 'build'
            : activeCategory === 'RUMAH'
            ? 'home_repair_service'
            : 'memory',
        intervalKm: intKm,
        intervalMonths: intMonths,
        lastServiceKm: null,
        lastServiceDate: null,
        estimatedCost: estCost,
        categoryKey: activeCategory === 'KENDARAAN' ? 'transportasi' : 'tagihan_rumah',
      };
      setAssets((prev) =>
        prev.map((a) => (a.id === currentAsset.id ? { ...a, items: [...a.items, created] } : a))
      );
      showToast(`Komponen "${created.name}" ditambahkan.`, 'success');
    }

    setNewItemName('');
    setEditingItemId(null);
    setItemFormOpen(false);
  };

  const handleDeleteItem = (itemId: string) => {
    if (!currentAsset) return;
    setAssets((prev) =>
      prev.map((a) =>
        a.id === currentAsset.id ? { ...a, items: a.items.filter((it) => it.id !== itemId) } : a
      )
    );
    showToast('Item perawatan dihapus.', 'info');
  };

  const handleOpenLogService = (item: MaintenanceItem) => {
    setLoggingItem(item);
    setServiceCostInput(String(item.estimatedCost || 0));
    setServiceDateInput(getTodayDateKey());
    setServiceNoteInput('');
    setServiceWalletId((prev) => prev || wallets[0]?.wallet_id || '');
    setRecordToTx(true);
  };

  const handleConfirmService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggingItem || !currentAsset) return;
    setSavingService(true);
    const actualDate = serviceDateInput || getTodayDateKey();
    const costNum = Math.max(0, Math.round(Number(serviceCostInput.replace(/\D/g, '') || 0)));
    const chosenWallet = wallets.find((w) => w.wallet_id === serviceWalletId) || wallets[0];

    try {
      if (recordToTx && costNum > 0 && chosenWallet) {
        const txRes = await callGas(
          'tx.create',
          {
            tx_type: 'EXPENSE',
            wallet_id: chosenWallet.wallet_id,
            category_key: loggingItem.categoryKey,
            amount: costNum,
            occurred_at: `${actualDate}T10:00:00+07:00`,
            month_key: actualDate.slice(0, 7),
            note: serviceNoteInput.trim()
              ? `Perawatan ${currentAsset.name}: ${loggingItem.name} (${serviceNoteInput.trim()})`
              : `Perawatan ${currentAsset.name}: ${loggingItem.name}`,
          },
          { idempotencyKey: newIdempotencyKey() }
        );
        if (!isGasSuccess(txRes)) {
          showToast(txRes.message || 'Jadwal diperbarui, namun transaksi gagal tercatat.', 'info');
        } else {
          triggerRefresh();
        }
      }

      const logEntry: MaintenanceLogEntry = {
        id: `log_${Date.now().toString(36)}`,
        itemId: loggingItem.id,
        itemName: loggingItem.name,
        dateIso: actualDate,
        cost: costNum,
        odometerKm: currentAsset.odometerKm ?? null,
        walletName: recordToTx && chosenWallet ? chosenWallet.name : undefined,
        note: serviceNoteInput.trim() || undefined,
      };

      setAssets((prev) =>
        prev.map((a) =>
          a.id === currentAsset.id
            ? {
                ...a,
                items: a.items.map((it) =>
                  it.id === loggingItem.id
                    ? {
                        ...it,
                        lastServiceDate: actualDate,
                        lastServiceKm: a.odometerKm ?? it.lastServiceKm,
                        estimatedCost: costNum > 0 ? costNum : it.estimatedCost,
                      }
                    : it
                ),
                serviceLogs: [logEntry, ...(a.serviceLogs || [])].slice(0, 30),
              }
            : a
        )
      );

      showToast(
        recordToTx && costNum > 0
          ? `Servis "${loggingItem.name}" selesai & biaya ${formatIdr(costNum)} masuk ke Transaksi!`
          : `Jadwal servis "${loggingItem.name}" berhasil diperbarui.`,
        'success'
      );
      setLoggingItem(null);
    } finally {
      setSavingService(false);
    }
  };

  const handleAddReminderToGoogleCal = (title: string, dateIso: string | null, estCost?: number) => {
    if (!currentAsset) return;
    const targetDay = dateIso ? Math.min(28, Math.max(1, Number(dateIso.slice(8, 10)) || 15)) : 15;
    const url = buildGoogleCalendarUrl({
      title: `Sakuruma Perawatan: ${title}`,
      description: `Pengingat perawatan aset ${currentAsset.name}.${
        estCost ? ` Estimasi biaya: ${formatIdr(estCost)}.` : ''
      } Buka Sakuruma untuk mencatat biaya servis 1-klik.`,
      dayOfMonth: targetDay,
      hourWib: 9,
      minuteWib: 0,
      durationMinutes: 60,
      repeatMonthly: false,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Membuka pengingat servis di Google Calendar.', 'success');
  };

  const urgentItems = useMemo(() => {
    const rows: Array<{
      asset: MaintenanceAsset;
      item: MaintenanceItem;
      status: MaintenanceHealthStatus;
      reason: string;
    }> = [];
    for (const asset of assets) {
      for (const item of asset.items) {
        const evalRes = computeMaintenanceItemStatus(item, asset.odometerKm);
        if (evalRes.status === 'TERLEWAT' || evalRes.status === 'SEGERA') {
          rows.push({
            asset,
            item,
            status: evalRes.status,
            reason: evalRes.scheduleSummary || (evalRes.status === 'TERLEWAT' ? 'Sudah melewati jadwal' : 'Mendekati jadwal servis'),
          });
        }
      }
    }
    return rows.sort((a, b) => (a.status === 'TERLEWAT' && b.status !== 'TERLEWAT' ? -1 : 1));
  }, [assets]);

  const [walletError, setWalletError] = useState<string | null>(null);

  const retryLoadWallets = async () => {
    setWalletError(null);
    const res = await callGas<{ wallets: WalletRecord[] }>('wallet.list');
    if (isGasSuccess(res) && res.data?.wallets) {
      setWallets(res.data.wallets);
    } else {
      setWalletError(res.message || 'Daftar dompet gagal dimuat. Mode offline tetap dapat menyimpan jadwal servis.');
    }
  };

  const statusColors = (status: MaintenanceHealthStatus) => {
    if (status === 'TERLEWAT') return { pill: 'bg-pastel-blush text-pastel-blush-ink', bar: 'bg-expense' };
    if (status === 'SEGERA') return { pill: 'bg-pastel-butter text-pastel-butter-ink', bar: 'bg-[#D97706]' };
    if (status === 'BELUM_ADA_DATA') return { pill: 'bg-elevated text-muted', bar: 'bg-line' };
    return { pill: 'bg-pastel-sage text-pastel-sage-ink', bar: 'bg-income' };
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <SectionHeaderBadge icon="handyman" tone="butter" size={22} />
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Aset &amp; Hunian Keluarga
            </span>
            <h1 className="mt-0.5 text-[28px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
              Perawatan Aset
            </h1>
            <p className="mt-0.5 text-xs text-muted">
              Pantau servis kendaraan, rumah &amp; elektronik, lengkap dengan riwayat biaya yang tersambung ke kas keluarga.
            </p>
          </div>
          <AssetCareIllustration className="hidden h-12 w-14 shrink-0 sm:block" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddAssetModal}
            className={`tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-xs ${
              currentAsset
                ? 'border border-line bg-surface text-ink hover:bg-elevated'
                : 'bg-accent text-accent-on'
            }`}
          >
            <MatIcon name="add_business" size={16} />
            <span>Aset Baru</span>
          </button>
          {currentAsset && (
            <button
              type="button"
              onClick={openAddItemForm}
              className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs"
            >
              <MatIcon name="add_circle" size={16} />
              <span>Tambah Jadwal</span>
            </button>
          )}
        </div>
      </div>

      {/* Error state dompet dengan tombol coba lagi */}
      {walletError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-expense/30 bg-expense-soft/60 px-4 py-3 text-xs text-ink"
        >
          <span className="flex items-center gap-2 font-medium">
            <MatIcon name="wifi_off" size={16} className="text-expense" />
            <span>{walletError}</span>
          </span>
          <button
            type="button"
            onClick={() => void retryLoadWallets()}
            className="tactile inline-flex min-h-[38px] items-center gap-1 rounded-full bg-surface px-3 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
          >
            <MatIcon name="refresh" size={15} />
            <span>Muat Ulang Dompet</span>
          </button>
        </div>
      )}

      {/* Action-First Urgent Strip / Ritual Bulanan Perawatan */}
      {assets.length > 0 && (urgentItems.length > 0 ? (
        <section
          aria-label="Jadwal perawatan prioritas"
          className="rounded-3xl border border-pastel-blush-line bg-pastel-blush/35 p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface text-expense shadow-xs">
                <MatIcon name="notification_important" size={18} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Perlu Perhatian Segera ({urgentItems.length})
                </h2>
                <p className="text-[11px] text-muted">
                  Tuntaskan servis terdekat agar tidak membengkak jadi biaya darurat.
                </p>
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {urgentItems.slice(0, 4).map(({ asset, item, status, reason }) => (
              <div
                key={`${asset.id}_${item.id}`}
                className="flex items-center justify-between gap-2 rounded-2xl border border-line/70 bg-surface px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        status === 'TERLEWAT'
                          ? 'bg-pastel-blush text-pastel-blush-ink'
                          : 'bg-pastel-butter text-pastel-butter-ink'
                      }`}
                    >
                      {status === 'TERLEWAT' ? 'Terlewat' : 'Segera'}
                    </span>
                    <span className="truncate text-[11px] font-medium text-muted">{asset.name}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-bold text-ink">{item.name}</p>
                  <p className="truncate text-[11px] text-muted">{reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory(asset.category);
                    setSelectedAssetId(asset.id);
                    handleOpenLogService(item);
                  }}
                  className="tactile inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-on shadow-xs"
                >
                  <MatIcon name="check_circle" size={15} />
                  <span>Catat</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-pastel-sage-line bg-pastel-sage/35 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-income shadow-xs">
              <MatIcon name="verified" size={19} />
            </span>
            <div>
              <p className="text-xs font-bold text-ink">Semua aset dalam kondisi terjaga</p>
              <p className="text-[11px] text-muted">
                Sisihkan sekitar{' '}
                <strong className="font-bold text-ink tabular-nums">
                  {formatIdr(Math.max(50000, Math.round(globalStats.upcomingEstimatedCost / 6)))}/bulan
                </strong>{' '}
                agar dana servis rutin selalu siap tanpa mengganggu kas harian.
              </p>
            </div>
          </div>
          {currentAsset?.category === 'KENDARAAN' && (
            <button
              type="button"
              onClick={handleOpenKmModal}
              className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
            >
              <MatIcon name="speed" size={16} className="text-accent" />
              <span>Perbarui Odometer</span>
            </button>
          )}
        </section>
      ))}

      {/* Global Maintenance Health & Cost KPI Strip */}
      <StaggerContainer className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StaggerItem className="flex flex-col gap-0.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/65 p-3.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-pastel-sage-ink">
            <MatIcon name="receipt_long" size={14} />
            <span>Total Biaya Tercatat</span>
          </span>
          <span className="text-base font-extrabold text-ink tabular-nums">
            <AnimatedMoneyText amount={globalStats.totalLoggedCost} />
          </span>
        </StaggerItem>
        <StaggerItem className="flex flex-col gap-0.5 rounded-2xl border border-pastel-butter-line bg-pastel-butter/65 p-3.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-pastel-butter-ink">
            <MatIcon name="event_upcoming" size={14} />
            <span>Estimasi Servis Mendatang</span>
          </span>
          <span className="text-base font-extrabold text-ink tabular-nums">
            <AnimatedMoneyText amount={globalStats.upcomingEstimatedCost} />
          </span>
        </StaggerItem>
        <StaggerItem className="flex flex-col gap-0.5 rounded-2xl border border-pastel-sky-line bg-pastel-sky/65 p-3.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-pastel-sky-ink">
            <MatIcon name="verified_user" size={14} />
            <span>Status Seluruh Aset</span>
          </span>
          <span className="text-base font-extrabold text-ink tabular-nums">
            {globalStats.overdueCount + globalStats.soonCount > 0
              ? `${globalStats.overdueCount + globalStats.soonCount} Perlu Perhatian`
              : assets.length === 0 ? 'Belum ada aset' : `${assets.length} Aset Terjaga`}
          </span>
        </StaggerItem>
      </StaggerContainer>

      {/* Category Segmented Pill */}
      <SegmentedTabs<AssetCategory>
        value={activeCategory}
        onChange={(next) => {
          setActiveCategory(next);
          setSelectedAssetId('');
          setHealthFilter('ALL');
          setItemFormOpen(false);
        }}
        layoutId="maintenance-category-pill"
        ariaLabel="Pilih kategori aset perawatan"
        className="w-full"
        options={[
          { id: 'KENDARAAN', label: 'Kendaraan', icon: <MatIcon name="directions_car" size={16} /> },
          { id: 'RUMAH', label: 'Rumah', icon: <MatIcon name="home" size={16} /> },
          { id: 'ELEKTRONIK', label: 'Elektronik', icon: <MatIcon name="tv" size={16} /> },
        ]}
      />

      {/* Multi-Asset Pill Switcher (when 2+ assets exist in category) */}
      {categoryAssets.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {categoryAssets.map((a) => {
            const active = a.id === currentAsset?.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedAssetId(a.id)}
                className={`tactile rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {a.name}
              </button>
            );
          })}
        </div>
      )}

      {currentAsset ? (
        <>
      {/* Warm Cream Hero Asset Card */}
      <motion.section
        key={currentAsset.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_PREMIUM }}
        className="relative rounded-3xl border border-line bg-[#F6EFE6] p-6 text-center shadow-xs dark:bg-[#24201D]"
      >
        <button
          type="button"
          onClick={openEditAssetModal}
          aria-label={`Ubah detail ${currentAsset.name}`}
          className="tactile absolute right-4 top-4 inline-flex items-center gap-1 rounded-full border border-line bg-surface/90 px-3 py-1.5 text-[11px] font-semibold text-muted hover:text-ink"
        >
          <MatIcon name="edit" size={13} />
          <span>Edit Aset</span>
        </button>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#C2844F] text-white shadow-sm">
          <MatIcon
            name={
              currentAsset.category === 'KENDARAAN'
                ? 'directions_car'
                : currentAsset.category === 'RUMAH'
                ? 'home'
                : 'kitchen'
            }
            size={32}
          />
        </div>

        <h2 className="mt-3 text-xl font-extrabold tracking-tight text-ink">{currentAsset.name}</h2>
        <p className="mt-0.5 text-xs font-medium text-muted">
          {typeof currentAsset.odometerKm === 'number'
            ? `${currentAsset.subtitle} · Odometer ${currentAsset.odometerKm.toLocaleString('id-ID')} km`
            : currentAsset.subtitle}
        </p>

        {/* Two Side-by-Side Highlight Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              handleAddReminderToGoogleCal(currentAsset.nextHighlightLabel, currentAsset.nextHighlightDate)
            }
            className="tactile rounded-2xl border border-line/60 bg-surface p-3.5 text-center shadow-xs transition-colors hover:border-accent"
          >
            <div className="text-[11px] font-medium text-muted">{currentAsset.nextHighlightLabel}</div>
            <div className="mt-1 text-sm font-extrabold text-ink">
              {formatShortIdDate(currentAsset.nextHighlightDate)}
            </div>
            <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-accent">
              <MatIcon name="event_available" size={12} />
              <span>Ingatkan Cal</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              handleAddReminderToGoogleCal(currentAsset.taxOrWarrantyLabel, currentAsset.taxOrWarrantyDate)
            }
            className="tactile rounded-2xl border border-line/60 bg-surface p-3.5 text-center shadow-xs transition-colors hover:border-accent"
          >
            <div className="text-[11px] font-medium text-muted">{currentAsset.taxOrWarrantyLabel}</div>
            <div className="mt-1 text-sm font-extrabold text-ink">
              {formatShortIdDate(currentAsset.taxOrWarrantyDate)}
            </div>
            <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-accent">
              <MatIcon name="event_available" size={12} />
              <span>Ingatkan Cal</span>
            </div>
          </button>
        </div>
      </motion.section>

      {/* Inline Add / Edit Maintenance Item Form */}
      {itemFormOpen && (
        <form
          onSubmit={handleSaveItem}
          className="card-surface space-y-3 rounded-3xl border border-accent/35 bg-surface p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-ink">
              {editingItemId ? 'Ubah Komponen Perawatan' : `Tambah Jadwal Perawatan (${currentAsset.name})`}
            </div>
            <button
              type="button"
              onClick={() => {
                setItemFormOpen(false);
                setEditingItemId(null);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-muted"
            >
              <MatIcon name="close" size={15} />
            </button>
          </div>

          {!editingItemId && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-muted">Template cepat:</span>
              {QUICK_MAINTENANCE_TEMPLATES[activeCategory].map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => handleApplyQuickTemplate(tpl)}
                  className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
                >
                  + {tpl.name}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="Nama komponen (mis. Aki Mobil / Cuci Sofa)"
              className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
              required
            />
            <input
              type="text"
              inputMode="numeric"
              value={
                Number(newItemCost.replace(/\D/g, '') || 0) > 0
                  ? Number(newItemCost.replace(/\D/g, '')).toLocaleString('id-ID')
                  : newItemCost
              }
              onChange={(e) => setNewItemCost(e.target.value)}
              placeholder="Estimasi biaya (Rp)"
              className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs font-bold text-ink tabular-nums"
            />
            <input
              type="number"
              min={1}
              max={60}
              value={newItemMonths}
              onChange={(e) => setNewItemMonths(e.target.value)}
              placeholder="Interval bulan (mis. 6)"
              className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
            />
            {activeCategory === 'KENDARAAN' && (
              <input
                type="number"
                value={newItemKm}
                onChange={(e) => setNewItemKm(e.target.value)}
                placeholder="Interval km (mis. 10000)"
                className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
              />
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setItemFormOpen(false);
                setEditingItemId(null);
              }}
              className="min-h-[38px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
            >
              {editingItemId ? 'Simpan Perubahan' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      )}

      {/* Sparepart & Servis Card */}
      <section className="card-surface space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-ink">
              {activeCategory === 'KENDARAAN' ? 'Sparepart & servis' : 'Daftar perawatan berkala'}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {typeof currentAsset.odometerKm === 'number'
                ? `Dihitung dari odometer ${currentAsset.odometerKm.toLocaleString('id-ID')} km · diperbarui ${formatShortIdDate(currentAsset.odometerUpdatedAt || getTodayDateKey())}`
                : 'Terhubung otomatis ke Kalender Terpadu & catatan pengeluaran Sakuruma'}
            </p>
          </div>

          {typeof currentAsset.odometerKm === 'number' && (
            <button
              type="button"
              onClick={handleOpenKmModal}
              className="tactile rounded-xl bg-elevated px-3.5 py-2 text-xs font-bold text-ink hover:opacity-90"
            >
              Perbarui km
            </button>
          )}
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL' as const, label: `Semua ${counts.all}`, activeClass: 'border-ink bg-surface text-ink' },
            { id: 'AMAN' as const, label: `Aman ${counts.aman}`, activeClass: 'border-income/40 bg-pastel-sage text-pastel-sage-ink' },
            ...(counts.perhatian > 0
              ? [{ id: 'PERHATIAN' as const, label: `Perlu Perhatian ${counts.perhatian}`, activeClass: 'border-accent/40 bg-pastel-butter text-pastel-butter-ink' }]
              : []),
            { id: 'BELUM_ADA_DATA' as const, label: `Belum dicatat ${counts.belum}`, activeClass: 'border-line bg-elevated text-ink' },
          ].map((chip) => {
            const active = healthFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setHealthFilter(chip.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active ? chip.activeClass : 'border-transparent bg-elevated/60 text-muted hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Component Rows */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-canvas/50 px-4 py-8 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-pastel-sage/60 text-pastel-sage-ink">
              <MatIcon name="event_note" size={20} />
            </div>
            <p className="mt-3 text-sm font-bold text-ink">
              {currentAsset.items.length === 0
                ? `Belum ada jadwal perawatan untuk ${currentAsset.name}`
                : 'Belum ada jadwal pada filter ini'}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
              {currentAsset.items.length === 0
                ? 'Mulai dalam 1 klik dengan paket jadwal standar, atau tambahkan komponen manual sesuai kebutuhan.'
                : 'Coba tampilkan semua status atau pasang paket jadwal standar agar perawatan aset tetap terjaga.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleInstallStandardPackage}
                className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs"
              >
                <MatIcon name="auto_awesome" size={16} />
                <span>Pasang Paket Jadwal Standar</span>
              </button>
              {healthFilter !== 'ALL' && currentAsset.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHealthFilter('ALL')}
                  className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
                >
                  <span>Tampilkan Semua ({currentAsset.items.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddItemForm}
                className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-accent hover:bg-elevated"
              >
                <MatIcon name="add" size={16} />
                <span>Tambah Manual</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredItems.map(({ item, computed }) => {
              const tone = statusColors(computed.status);
              return (
                <div key={item.id} className="flex flex-col gap-2.5 py-3.5 first:pt-1 last:pb-1">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-sage/75 text-pastel-sage-ink">
                      <MatIcon name={item.icon} size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-ink">{item.name}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${tone.pill}`}>
                          {computed.badgeText}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {computed.scheduleSummary}
                        {item.estimatedCost ? ` · est. ${formatIdr(item.estimatedCost)}` : ''}
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                          style={{ width: `${computed.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick Financial, Edit & Calendar Action Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-13">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditItemForm(item)}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-muted hover:bg-elevated hover:text-ink"
                      >
                        <MatIcon name="edit" size={13} />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-muted hover:bg-expense-soft hover:text-expense"
                      >
                        <MatIcon name="delete_outline" size={13} />
                        <span>Hapus</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleAddReminderToGoogleCal(item.name, computed.dueDateIso, item.estimatedCost)
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-elevated/80 px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
                      >
                        <MatIcon name="event_available" size={13} />
                        <span>Google Cal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenLogService(item)}
                        className="tactile inline-flex items-center gap-1 rounded-full bg-pastel-peach px-3 py-1 text-[11px] font-bold text-accent"
                      >
                        <MatIcon name="check_circle" size={13} />
                        <span>Selesai &amp; Catat Biaya</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Riwayat Servis & Biaya Card */}
      <section className="card-surface space-y-3 rounded-3xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-ink">Riwayat Servis {currentAsset.name}</h3>
            <p className="text-[11px] text-muted">
              Catatan servis yang sudah selesai beserta realisasi biayanya.
            </p>
          </div>
          <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-bold text-muted tabular-nums">
            {(currentAsset.serviceLogs || []).length} catatan
          </span>
        </div>

        {!currentAsset.serviceLogs || currentAsset.serviceLogs.length === 0 ? (
          <p className="rounded-2xl bg-canvas/60 py-5 text-center text-xs text-muted">
            Belum ada riwayat servis tercatat. Tekan &ldquo;Selesai &amp; Catat Biaya&rdquo; setelah melakukan servis.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {currentAsset.serviceLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{log.itemName}</p>
                  <p className="truncate text-[11px] text-muted">
                    {formatShortIdDate(log.dateIso)}
                    {typeof log.odometerKm === 'number' ? ` · ${log.odometerKm.toLocaleString('id-ID')} km` : ''}
                    {log.walletName ? ` · ${log.walletName}` : ''}
                    {log.note ? ` · ${log.note}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-extrabold text-expense tabular-nums">
                  <MoneyText amount={log.cost} />
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

        </>
      ) : (
        <section className="card-surface flex flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-surface px-6 py-12 text-center shadow-xs">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pastel-butter/75 text-pastel-butter-ink">
            <MatIcon
              name={
                activeCategory === 'KENDARAAN'
                  ? 'directions_car'
                  : activeCategory === 'RUMAH'
                  ? 'home'
                  : 'kitchen'
              }
              size={28}
            />
          </div>
          <h2 className="mt-4 text-base font-extrabold text-ink">
            Belum ada aset{' '}
            {activeCategory === 'KENDARAAN'
              ? 'kendaraan'
              : activeCategory === 'RUMAH'
              ? 'rumah'
              : 'elektronik'}
          </h2>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted">
            Tambahkan aset milikmu untuk mulai memantau jadwal servis berkala, pajak atau garansi, dan riwayat biayanya secara otomatis.
          </p>
          <button
            type="button"
            onClick={openAddAssetModal}
            className="tactile mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on shadow-xs"
          >
            <MatIcon name="add_business" size={16} />
            <span>Tambah Aset Baru</span>
          </button>
        </section>
      )}

      {/* Add / Edit Asset Modal */}
      {assetModalMode && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAssetModalMode(null);
          }}
        >
          <form
            onSubmit={handleSaveAssetModal}
            className="w-full max-w-md space-y-3.5 rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-ink">
              {assetModalMode === 'add' ? 'Tambah Aset Baru' : `Ubah Info ${currentAsset?.name || ''}`}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-muted">Nama Aset</label>
                <input
                  type="text"
                  value={assetNameDraft}
                  onChange={(e) => setAssetNameDraft(e.target.value)}
                  placeholder="Mis. Motor Harian / Mobil Keluarga"
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
                  required
                />
              </div>
              <div className={activeCategory === 'KENDARAAN' ? '' : 'sm:col-span-2'}>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Keterangan</label>
                <input
                  type="text"
                  value={assetSubDraft}
                  onChange={(e) => setAssetSubDraft(e.target.value)}
                  placeholder="Mis. Kendaraan Utama"
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
              </div>
              {activeCategory === 'KENDARAAN' && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted">Odometer (km)</label>
                  <input
                    type="number"
                    min={0}
                    value={assetOdoDraft}
                    onChange={(e) => setAssetOdoDraft(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs font-bold text-ink tabular-nums"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Label Jadwal 1</label>
                <input
                  type="text"
                  value={assetNextLabelDraft}
                  onChange={(e) => setAssetNextLabelDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Tanggal Jadwal 1</label>
                <input
                  type="date"
                  value={assetNextDateDraft}
                  onChange={(e) => setAssetNextDateDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Label Pajak / Garansi</label>
                <input
                  type="text"
                  value={assetTaxLabelDraft}
                  onChange={(e) => setAssetTaxLabelDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Tanggal Pajak / Garansi</label>
                <input
                  type="date"
                  value={assetTaxDateDraft}
                  onChange={(e) => setAssetTaxDateDraft(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {assetModalMode === 'edit' && currentAsset ? (
                <button
                  type="button"
                  onClick={handleDeleteCurrentAsset}
                  className="text-xs font-semibold text-expense hover:underline"
                >
                  Hapus Aset
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAssetModalMode(null)}
                  className="min-h-[40px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-bold text-accent-on"
                >
                  Simpan Aset
                </button>
              </div>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {/* Update Odometer Modal */}
      {kmModalOpen && currentAsset && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setKmModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveKm}
            className="w-full max-w-sm space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-ink">Perbarui Odometer ({currentAsset.name})</h3>
            <input
              type="number"
              min={0}
              value={kmInput}
              onChange={(e) => setKmInput(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3.5 text-base font-bold text-ink tabular-nums"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setKmModalOpen(false)}
                className="min-h-[40px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-bold text-accent-on"
              >
                Simpan km
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {/* Log Service & Auto-Create Transaction Modal */}
      {loggingItem && currentAsset && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingService) setLoggingItem(null);
          }}
        >
          <form
            onSubmit={handleConfirmService}
            className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <div>
              <h3 className="text-base font-extrabold text-ink">Selesaikan &amp; Catat Biaya</h3>
              <p className="mt-0.5 text-xs text-muted">
                {loggingItem.name} · {currentAsset.name}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">Biaya aktual (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    Number(serviceCostInput.replace(/\D/g, '') || 0) > 0
                      ? Number(serviceCostInput.replace(/\D/g, '')).toLocaleString('id-ID')
                      : serviceCostInput
                  }
                  onChange={(e) => setServiceCostInput(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-line bg-canvas px-3 text-sm font-bold text-ink tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">Tanggal servis</label>
                <input
                  type="date"
                  value={serviceDateInput}
                  onChange={(e) => setServiceDateInput(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Catatan bengkel / teknisi (opsional)</label>
              <input
                type="text"
                value={serviceNoteInput}
                onChange={(e) => setServiceNoteInput(e.target.value)}
                placeholder="Mis. Bengkel resmi, ganti oli + filter"
                className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-line bg-canvas p-3 text-xs text-ink">
              <input
                type="checkbox"
                checked={recordToTx}
                onChange={(e) => setRecordToTx(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>Otomatis catat sebagai pengeluaran di Transaksi Sakuruma</span>
            </label>

            {recordToTx && wallets.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">Sumber Dompet</label>
                <select
                  value={serviceWalletId}
                  onChange={(e) => setServiceWalletId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
                >
                  {wallets.map((w) => (
                    <option key={w.wallet_id} value={w.wallet_id}>
                      {w.name} ({formatIdr(w.current_balance)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingService}
                onClick={() => setLoggingItem(null)}
                className="min-h-[40px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingService}
                className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-bold text-accent-on"
              >
                {savingService ? 'Menyimpan...' : 'Simpan & Catat'}
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
