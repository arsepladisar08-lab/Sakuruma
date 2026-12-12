import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatIdr, newIdempotencyKey } from '../lib/format';
import { buildGoogleCalendarUrl } from '../lib/calendarReminder';
import {
  computeMaintenanceItemStatus,
  loadMaintenanceAssets,
  saveMaintenanceAssets,
  type AssetCategory,
  type MaintenanceAsset,
  type MaintenanceHealthStatus,
  type MaintenanceItem,
} from '../lib/maintenanceStore';
import { MatIcon } from '../components/ui/StitchGraphics';
import { EASE_PREMIUM, SegmentedTabs } from '../components/ui/MotionPrimitives';
import type { WalletRecord } from '../types/contract';

type HealthFilter = 'ALL' | 'AMAN' | 'PERHATIAN' | 'BELUM_ADA_DATA';

function formatShortIdDate(iso: string): string {
  if (!iso || iso.length < 10) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${months[m - 1] || ''} ${y}`;
}

export default function MaintenancePage() {
  const { user, showToast, triggerRefresh } = useApp();
  const [assets, setAssets] = useState<MaintenanceAsset[]>(() => loadMaintenanceAssets(user?.family_id));
  const [activeCategory, setActiveCategory] = useState<AssetCategory>('KENDARAAN');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL');

  // Modals / Inline Forms
  const [kmModalOpen, setKmModalOpen] = useState(false);
  const [kmInput, setKmInput] = useState('');

  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemMonths, setNewItemMonths] = useState('6');
  const [newItemKm, setNewItemKm] = useState('10000');
  const [newItemCost, setNewItemCost] = useState('300000');

  // Log service & record expense modal
  const [loggingItem, setLoggingItem] = useState<MaintenanceItem | null>(null);
  const [serviceCostInput, setServiceCostInput] = useState('');
  const [recordToTx, setRecordToTx] = useState(true);
  const [savingService, setSavingService] = useState(false);

  const [wallets, setWallets] = useState<WalletRecord[]>(() => {
    const cached = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list', {});
    return cached?.wallets ?? [];
  });

  useEffect(() => {
    saveMaintenanceAssets(assets, user?.family_id);
  }, [assets, user?.family_id]);

  useEffect(() => {
    void callGas<{ wallets: WalletRecord[] }>('wallet.list', {}).then((res) => {
      if (isGasSuccess(res) && res.data?.wallets) {
        setWallets(res.data.wallets.filter((w) => w.status === 'ACTIVE'));
      }
    });
  }, []);

  const currentAsset = useMemo(
    () => assets.find((a) => a.category === activeCategory) || assets[0],
    [assets, activeCategory]
  );

  const computedItems = useMemo(() => {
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

  const handleOpenKmModal = () => {
    setKmInput(String(currentAsset.odometerKm ?? 0));
    setKmModalOpen(true);
  };

  const handleSaveKm = (e: React.FormEvent) => {
    e.preventDefault();
    const nextKm = Math.max(0, Math.round(Number(kmInput.replace(/\D/g, '') || 0)));
    const todayIso = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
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

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      showToast('Masukkan nama komponen / jadwal perawatan.', 'error');
      return;
    }
    const created: MaintenanceItem = {
      id: `m_${Date.now().toString(36)}`,
      name: newItemName.trim().slice(0, 60),
      icon: activeCategory === 'KENDARAAN' ? 'build' : activeCategory === 'RUMAH' ? 'home_repair_service' : 'memory',
      intervalKm: activeCategory === 'KENDARAAN' ? Math.max(0, Number(newItemKm) || 0) || null : null,
      intervalMonths: Math.max(1, Number(newItemMonths) || 6),
      lastServiceKm: null,
      lastServiceDate: null,
      estimatedCost: Math.max(0, Number(newItemCost.replace(/\D/g, '')) || 0),
      categoryKey: activeCategory === 'KENDARAAN' ? 'transportasi' : 'tagihan_rumah',
    };
    setAssets((prev) =>
      prev.map((a) => (a.id === currentAsset.id ? { ...a, items: [...a.items, created] } : a))
    );
    setNewItemName('');
    setAddItemOpen(false);
    showToast(`Komponen "${created.name}" ditambahkan.`, 'success');
  };

  const handleOpenLogService = (item: MaintenanceItem) => {
    setLoggingItem(item);
    setServiceCostInput(String(item.estimatedCost || 0));
    setRecordToTx(true);
  };

  const handleConfirmService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggingItem) return;
    setSavingService(true);
    const todayIso = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const costNum = Math.max(0, Math.round(Number(serviceCostInput.replace(/\D/g, '') || 0)));

    try {
      if (recordToTx && costNum > 0) {
        const activeWallet = wallets[0];
        if (activeWallet) {
          const txRes = await callGas(
            'tx.create',
            {
              tx_type: 'EXPENSE',
              wallet_id: activeWallet.wallet_id,
              category_key: loggingItem.categoryKey,
              amount: costNum,
              occurred_at: `${todayIso}T10:00:00+07:00`,
              note: `Perawatan ${currentAsset.name}: ${loggingItem.name}`,
            },
            { idempotencyKey: newIdempotencyKey() }
          );
          if (!isGasSuccess(txRes)) {
            showToast(txRes.message || 'Jadwal diperbarui, namun transaksi gagal tercatat.', 'info');
          } else {
            triggerRefresh();
          }
        }
      }

      setAssets((prev) =>
        prev.map((a) =>
          a.id === currentAsset.id
            ? {
                ...a,
                items: a.items.map((it) =>
                  it.id === loggingItem.id
                    ? {
                        ...it,
                        lastServiceDate: todayIso,
                        lastServiceKm: a.odometerKm ?? it.lastServiceKm,
                        estimatedCost: costNum > 0 ? costNum : it.estimatedCost,
                      }
                    : it
                ),
              }
            : a
        )
      );

      showToast(
        recordToTx && costNum > 0
          ? `Servis "${loggingItem.name}" selesai & biaya ${formatIdr(costNum)} otomatis masuk ke Transaksi!`
          : `Jadwal servis "${loggingItem.name}" berhasil diperbarui.`,
        'success'
      );
      setLoggingItem(null);
    } finally {
      setSavingService(false);
    }
  };

  const handleAddReminderToGoogleCal = (title: string, dateIso: string | null, estCost?: number) => {
    const targetDay = dateIso ? Math.min(28, Math.max(1, Number(dateIso.slice(8, 10)) || 15)) : 15;
    const url = buildGoogleCalendarUrl({
      title: `Sakuruma Perawatan — ${title}`,
      description: `Pengingat perawatan aset ${currentAsset.name}.${estCost ? ` Estimasi biaya: ${formatIdr(estCost)}.` : ''} Buka Sakuruma untuk mencatat biaya servis 1-klik.`,
      dayOfMonth: targetDay,
      hourWib: 9,
      minuteWib: 0,
      durationMinutes: 60,
      repeatMonthly: false,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Membuka pengingat servis di Google Calendar.', 'success');
  };

  const statusColors = (status: MaintenanceHealthStatus) => {
    if (status === 'TERLEWAT') return { pill: 'bg-pastel-blush text-pastel-blush-ink', bar: 'bg-expense' };
    if (status === 'SEGERA') return { pill: 'bg-pastel-butter text-pastel-butter-ink', bar: 'bg-[#D97706]' };
    if (status === 'BELUM_ADA_DATA') return { pill: 'bg-elevated text-muted', bar: 'bg-line' };
    return { pill: 'bg-pastel-sage text-pastel-sage-ink', bar: 'bg-income' };
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Top Header + Segmented Asset Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Perawatan Aset</h1>
          <p className="mt-0.5 text-xs text-muted">
            Pantau servis kendaraan, rumah &amp; elektronik sekaligus catat biayanya langsung ke kas keluarga.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddItemOpen((v) => !v)}
          className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
        >
          <MatIcon name="add_circle" size={16} />
          <span>Tambah Item</span>
        </button>
      </div>

      {/* Category Segmented Pill (Kendaraan | Rumah | Elektronik) */}
      <SegmentedTabs<AssetCategory>
        value={activeCategory}
        onChange={(next) => {
          setActiveCategory(next);
          setHealthFilter('ALL');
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

      {/* Warm Cream Hero Asset Card */}
      <motion.section
        key={currentAsset.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_PREMIUM }}
        className="rounded-3xl border border-line bg-[#F6EFE6] p-6 text-center shadow-xs dark:bg-[#24201D]"
      >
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
            ? `Odometer ${currentAsset.odometerKm.toLocaleString('id-ID')} km`
            : currentAsset.subtitle}
        </p>

        {/* Two Side-by-Side White Highlight Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              handleAddReminderToGoogleCal(currentAsset.nextHighlightLabel, currentAsset.nextHighlightDate)
            }
            className="tactile rounded-2xl bg-surface p-3.5 text-center shadow-xs transition-colors hover:border-accent"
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
            className="tactile rounded-2xl bg-surface p-3.5 text-center shadow-xs transition-colors hover:border-accent"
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

      {/* Inline Add New Maintenance Item Form */}
      {addItemOpen && (
        <form
          onSubmit={handleAddItem}
          className="card-surface space-y-3 rounded-3xl border border-line bg-surface p-5 shadow-xs"
        >
          <div className="text-sm font-bold text-ink">Tambah Komponen / Jadwal Perawatan</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="Nama komponen (mis. Aki Mobil / Cuci Sofa)"
              className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
            />
            <input
              type="number"
              value={newItemCost}
              onChange={(e) => setNewItemCost(e.target.value)}
              placeholder="Estimasi biaya (Rp)"
              className="min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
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
              onClick={() => setAddItemOpen(false)}
              className="min-h-[38px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-full bg-accent px-4 text-xs font-semibold text-white"
            >
              Simpan Komponen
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
                ? `Dihitung dari odometer ${currentAsset.odometerKm.toLocaleString('id-ID')} km · diperbarui ${formatShortIdDate(currentAsset.odometerUpdatedAt || '2026-12-12')}`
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
              ? [{ id: 'PERHATIAN' as const, label: `Segera ${counts.perhatian}`, activeClass: 'border-accent/40 bg-pastel-butter text-pastel-butter-ink' }]
              : []),
            { id: 'BELUM_ADA_DATA' as const, label: `Belum ada data ${counts.belum}`, activeClass: 'border-line bg-elevated text-ink' },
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
                    {/* Health Wear Progress Bar */}
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                        style={{ width: `${computed.progressPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Financial & Calendar Action Strip */}
                <div className="flex flex-wrap justify-end gap-2 pl-13">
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
            );
          })}
        </div>
      </section>

      {/* Update Odometer Modal */}
      {kmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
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
                className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-bold text-white"
              >
                Simpan km
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Log Service & Auto-Create Transaction Modal */}
      {loggingItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLoggingItem(null);
          }}
        >
          <form
            onSubmit={handleConfirmService}
            className="w-full max-w-sm space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <div>
              <span className="rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-bold text-pastel-sage-ink">
                Servis Selesai
              </span>
              <h3 className="mt-2 text-base font-extrabold text-ink">{loggingItem.name}</h3>
              <p className="text-xs text-muted">
                Tanggal servis akan diperbarui ke hari ini.
              </p>
            </div>

            <label className="block space-y-1 text-xs font-semibold text-ink">
              <span>Biaya Aktual (Rp)</span>
              <input
                type="number"
                min={0}
                value={serviceCostInput}
                onChange={(e) => setServiceCostInput(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3.5 text-sm font-bold text-ink tabular-nums"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={recordToTx}
                onChange={(e) => setRecordToTx(e.target.checked)}
                className="accent-accent"
              />
              <span>Otomatis catat sebagai pengeluaran di Sakuruma</span>
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLoggingItem(null)}
                className="min-h-[40px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingService}
                className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-bold text-white disabled:opacity-60"
              >
                {savingService ? 'Menyimpan...' : 'Simpan & Catat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
