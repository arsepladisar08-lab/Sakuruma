import React, { useMemo, useState } from 'react';
import { formatIdr } from '../../lib/format';
import {
  buildHouseholdTemplate,
  buildOperationalRabTemplate,
  calcGroupSubtotal,
  calcItemTotal,
  calcMonthlyAverage,
  calcPlanGrandTotal,
  exportBudgetPlanToCsv,
  toRoman,
  type BudgetPlanGroup,
  type BudgetPlanItem,
  type BudgetPlanState,
} from '../../lib/budgetPlanStore';
import type { AppConfigData } from '../../types/contract';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';

interface BudgetPlanRabPanelProps {
  plan: BudgetPlanState;
  onChangePlan: (next: BudgetPlanState) => void;
  expenseCategories: AppConfigData['categories'];
  onApplyGroupToBudget: (categoryKey: string, monthlyLimit: number, groupTitle: string) => Promise<void>;
  onSyncItemToObligation?: (item: BudgetPlanItem, group: BudgetPlanGroup) => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function BudgetPlanRabPanel({
  plan,
  onChangePlan,
  expenseCategories,
  onApplyGroupToBudget,
  onSyncItemToObligation,
  showToast,
}: BudgetPlanRabPanelProps) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [titleDraft, setTitleDraft] = useState(plan.planTitle);
  const [periodDraft, setPeriodDraft] = useState(plan.periodLabel);
  const [monthsDraft, setMonthsDraft] = useState(String(plan.monthsSpan));

  // Add Group form
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [newGroupCat, setNewGroupCat] = useState<string>('');

  // Add / Edit Item form per group
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemSchedule, setItemSchedule] = useState(plan.periodLabel || 'Januari - Juni');
  const [itemQty, setItemQty] = useState('1');
  const [itemUnitPrice, setItemUnitPrice] = useState('');
  const [syncingGroupId, setSyncingGroupId] = useState<string | null>(null);

  const grandTotal = useMemo(() => calcPlanGrandTotal(plan.groups), [plan.groups]);
  const monthlyAvg = useMemo(
    () => calcMonthlyAverage(plan.groups, plan.monthsSpan),
    [plan.groups, plan.monthsSpan]
  );
  const totalItems = useMemo(
    () => plan.groups.reduce((s, g) => s + g.items.length, 0),
    [plan.groups]
  );

  const categoryLabelMap = useMemo(
    () => new Map(expenseCategories.map((c) => [c.category_key, c.label])),
    [expenseCategories]
  );

  const parsedQty = Math.max(0, Number(itemQty) || 0);
  const parsedPrice = Math.max(0, Math.round(Number(itemUnitPrice.replace(/\D/g, '') || 0)));
  const previewTotal = calcItemTotal({ qty: parsedQty, unitPrice: parsedPrice });

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    onChangePlan({
      ...plan,
      planTitle: titleDraft.trim() || 'Perencanaan Dana',
      periodLabel: periodDraft.trim() || 'Januari - Juni',
      monthsSpan: Math.max(1, Math.min(36, Math.round(Number(monthsDraft) || 6))),
    });
    setEditingMeta(false);
    showToast('Judul & periode perencanaan dana diperbarui.', 'success');
  };

  const handleAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupTitle.trim()) {
      showToast('Masukkan nama kelompok pos anggaran.', 'error');
      return;
    }
    const created: BudgetPlanGroup = {
      id: `grp_${Date.now().toString(36)}`,
      title: newGroupTitle.trim().toUpperCase().slice(0, 60),
      linkedCategoryKey: newGroupCat || null,
      items: [],
    };
    onChangePlan({ ...plan, groups: [...plan.groups, created] });
    setNewGroupTitle('');
    setNewGroupCat('');
    setAddingGroup(false);
    setActiveGroupId(created.id);
    setEditingItemId(null);
    showToast(`Kelompok "${created.title}" ditambahkan.`, 'success');
  };

  const handleDeleteGroup = (groupId: string) => {
    onChangePlan({
      ...plan,
      groups: plan.groups.filter((g) => g.id !== groupId),
    });
    showToast('Kelompok pos anggaran dihapus.', 'info');
  };

  const openAddItem = (groupId: string) => {
    setActiveGroupId(groupId);
    setEditingItemId(null);
    setItemName('');
    setItemSchedule(plan.periodLabel || 'Januari - Juni');
    setItemQty(String(plan.monthsSpan || 1));
    setItemUnitPrice('');
  };

  const openEditItem = (groupId: string, item: BudgetPlanItem) => {
    setActiveGroupId(groupId);
    setEditingItemId(item.id);
    setItemName(item.name);
    setItemSchedule(item.schedule);
    setItemQty(String(item.qty));
    setItemUnitPrice(String(item.unitPrice));
  };

  const handleSaveItem = (e: React.FormEvent, groupId: string) => {
    e.preventDefault();
    if (!itemName.trim()) {
      showToast('Nama kebutuhan wajib diisi.', 'error');
      return;
    }
    if (parsedQty <= 0 || parsedPrice <= 0) {
      showToast('Qty dan Harga Satuan harus lebih dari 0.', 'error');
      return;
    }

    const nextGroups = plan.groups.map((grp) => {
      if (grp.id !== groupId) return grp;
      if (editingItemId) {
        return {
          ...grp,
          items: grp.items.map((it) =>
            it.id === editingItemId
              ? {
                  ...it,
                  name: itemName.trim().slice(0, 80),
                  schedule: itemSchedule.trim().slice(0, 40) || 'Bulanan',
                  qty: parsedQty,
                  unitPrice: parsedPrice,
                }
              : it
          ),
        };
      }
      const created: BudgetPlanItem = {
        id: `it_${Date.now().toString(36)}`,
        name: itemName.trim().slice(0, 80),
        schedule: itemSchedule.trim().slice(0, 40) || 'Bulanan',
        qty: parsedQty,
        unitPrice: parsedPrice,
      };
      return { ...grp, items: [...grp.items, created] };
    });

    onChangePlan({ ...plan, groups: nextGroups });
    setActiveGroupId(null);
    setEditingItemId(null);
    setItemName('');
    setItemUnitPrice('');
    showToast(
      editingItemId ? 'Rincian item anggaran diperbarui.' : 'Rincian item anggaran ditambahkan.',
      'success'
    );
  };

  const handleDeleteItem = (groupId: string, itemId: string) => {
    onChangePlan({
      ...plan,
      groups: plan.groups.map((g) =>
        g.id === groupId ? { ...g, items: g.items.filter((it) => it.id !== itemId) } : g
      ),
    });
    showToast('Item rincian dihapus.', 'info');
  };

  const handleExportCsv = () => {
    const csv = exportBudgetPlanToCsv(plan);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = plan.planTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    a.download = `sakuruma-rab-${slug || 'rencana-dana'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File CSV perencanaan dana (siap Excel/Sheets) berhasil diunduh.', 'success');
  };

  const handleLoadTemplate = (kind: 'household' | 'operational') => {
    const next = kind === 'household' ? buildHouseholdTemplate() : buildOperationalRabTemplate();
    onChangePlan(next);
    setTitleDraft(next.planTitle);
    setPeriodDraft(next.periodLabel);
    setMonthsDraft(String(next.monthsSpan));
    setActiveGroupId(null);
    showToast(
      kind === 'household'
        ? 'Template Perencanaan Dana Rumah Tangga (6 bulan) dimuat.'
        : 'Template RAB Operasional & Sarpras (6 bulan) dimuat.',
      'success'
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Controls */}
      <section className="card-surface flex flex-col gap-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-pastel-sage px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-pastel-sage-ink">
                Perencanaan Dana · RAB
              </span>
              <span className="text-xs font-semibold text-muted">
                Periode: {plan.periodLabel} ({plan.monthsSpan} bln)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold tracking-tight text-ink sm:text-xl">
                {plan.planTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(plan.planTitle);
                  setPeriodDraft(plan.periodLabel);
                  setMonthsDraft(String(plan.monthsSpan));
                  setEditingMeta((v) => !v);
                }}
                aria-label="Ubah judul dan periode rencana dana"
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
              >
                <MatIcon name="edit" size={15} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddingGroup((v) => !v)}
              className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs"
            >
              <MatIcon name="add_circle" size={16} />
              <span>Tambah Kelompok</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage/75 px-3.5 text-xs font-semibold text-pastel-sage-ink hover:bg-pastel-sage"
            >
              <MatIcon name="download" size={16} />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>

        {/* Inline Edit Plan Meta */}
        {editingMeta && (
          <form
            onSubmit={handleSaveMeta}
            className="grid gap-2.5 rounded-2xl border border-line bg-canvas p-3.5 sm:grid-cols-12"
          >
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="Judul Rencana Dana"
              className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink sm:col-span-5"
            />
            <input
              type="text"
              value={periodDraft}
              onChange={(e) => setPeriodDraft(e.target.value)}
              placeholder="Periode (mis. Januari - Juni)"
              className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink sm:col-span-4"
            />
            <input
              type="number"
              min={1}
              max={36}
              value={monthsDraft}
              onChange={(e) => setMonthsDraft(e.target.value)}
              placeholder="Bulan"
              className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink tabular-nums sm:col-span-1"
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-accent px-3 text-xs font-semibold text-accent-on sm:col-span-2"
            >
              Simpan
            </button>
          </form>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-sage-line bg-pastel-sage/75 p-4">
            <span className="text-[11px] font-semibold text-pastel-sage-ink">
              Total Yang Harus Disiapkan / Dicairkan
            </span>
            <span className="text-xl font-extrabold text-ink tabular-nums">
              <MoneyText amount={grandTotal} />
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-sky-line bg-pastel-sky/70 p-4">
            <span className="text-[11px] font-semibold text-pastel-sky-ink">
              Estimasi Rata-rata / Bulan ({plan.monthsSpan} bln)
            </span>
            <span className="text-xl font-extrabold text-ink tabular-nums">
              <MoneyText amount={monthlyAvg} />
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl border border-pastel-butter-line bg-pastel-butter/70 p-4">
            <span className="text-[11px] font-semibold text-pastel-butter-ink">
              Struktur Rincian
            </span>
            <span className="text-xl font-extrabold text-ink tabular-nums">
              {plan.groups.length} Kelompok · {totalItems} Item
            </span>
          </div>
        </div>

        {/* Starter Template Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <span className="text-[11px] font-semibold text-muted">
            Contoh cepat struktur RAB:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleLoadTemplate('household')}
              className="rounded-full border border-line bg-canvas px-3 py-1 text-[11px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
            >
              Rumah Tangga (6 Bln)
            </button>
            <button
              type="button"
              onClick={() => handleLoadTemplate('operational')}
              className="rounded-full border border-line bg-canvas px-3 py-1 text-[11px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
            >
              Operasional &amp; Sarpras
            </button>
          </div>
        </div>
      </section>

      {/* Inline Add New Group Form */}
      {addingGroup && (
        <form
          onSubmit={handleAddGroup}
          className="card-surface flex flex-col gap-3 rounded-2xl border border-accent/30 bg-surface p-5 shadow-sm"
        >
          <div className="text-sm font-bold text-ink">Tambah Kelompok Pos Anggaran Baru</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={newGroupTitle}
              onChange={(e) => setNewGroupTitle(e.target.value)}
              placeholder="Nama kelompok (mis. DANA OPERASIONAL / SARPRAS)"
              className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
              required
            />
            <select
              value={newGroupCat}
              onChange={(e) => setNewGroupCat(e.target.value)}
              aria-label="Hubungkan ke kategori bujet bulanan"
              className="min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink"
            >
              <option value="">Hubungkan ke kategori bujet (opsional)</option>
              {expenseCategories.map((c) => (
                <option key={c.category_key} value={c.category_key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddingGroup(false)}
              className="min-h-[38px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
            >
              Simpan Kelompok
            </button>
          </div>
        </form>
      )}

      {/* Groups List (Table-like Structured RAB Cards) */}
      {plan.groups.length === 0 ? (
        <div className="card-surface rounded-2xl py-12 text-center">
          <p className="text-sm font-bold text-ink">Belum ada kelompok perencanaan dana</p>
          <p className="mt-1 text-xs text-muted">
            Klik &ldquo;Tambah Kelompok&rdquo; atau pilih salah satu template di atas untuk mulai menyusun rincian.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {plan.groups.map((grp, gIdx) => {
            const subtotal = calcGroupSubtotal(grp);
            const monthlyGroupAvg = Math.round(subtotal / Math.max(1, plan.monthsSpan));
            const linkedLabel = grp.linkedCategoryKey
              ? categoryLabelMap.get(grp.linkedCategoryKey) || grp.linkedCategoryKey
              : null;
            const isFormOpen = activeGroupId === grp.id;

            return (
              <section
                key={grp.id}
                className="card-surface overflow-hidden rounded-2xl border border-line bg-surface shadow-xs"
              >
                {/* Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line bg-pastel-sage/55 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pastel-sage-ink text-xs font-extrabold text-white">
                      {toRoman(gIdx)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-extrabold tracking-tight text-ink">
                        {grp.title}
                      </h3>
                      {linkedLabel && (
                        <span className="text-[11px] font-medium text-muted">
                          Terhubung ke pos bulanan: {linkedLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {grp.linkedCategoryKey && subtotal > 0 && (
                      <button
                        type="button"
                        disabled={syncingGroupId === grp.id}
                        onClick={async () => {
                          setSyncingGroupId(grp.id);
                          try {
                            await onApplyGroupToBudget(grp.linkedCategoryKey!, monthlyGroupAvg, grp.title);
                          } finally {
                            setSyncingGroupId(null);
                          }
                        }}
                        className="tactile inline-flex min-h-[34px] items-center gap-1 rounded-full border border-pastel-sage-line bg-surface px-3 text-[11px] font-semibold text-pastel-sage-ink hover:bg-pastel-sage"
                      >
                        <MatIcon name="sync" size={14} />
                        <span>
                          {syncingGroupId === grp.id
                            ? 'Menyinkron...'
                            : `Terapkan ${formatIdr(monthlyGroupAvg)}/bln`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddItem(grp.id)}
                      className="tactile inline-flex min-h-[34px] items-center gap-1 rounded-full bg-accent px-3 text-[11px] font-semibold text-accent-on"
                    >
                      <MatIcon name="add" size={14} />
                      <span>Tambah Item</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(grp.id)}
                      aria-label={`Hapus kelompok ${grp.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-expense-soft hover:text-expense"
                    >
                      <MatIcon name="delete_outline" size={16} />
                    </button>
                  </div>
                </div>

                {/* Responsive Table Header (Desktop) */}
                <div className="hidden grid-cols-12 gap-2 border-b border-line/70 bg-elevated/55 px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-muted sm:grid">
                  <span className="col-span-4">Kebutuhan</span>
                  <span className="col-span-2">Pelaksanaan</span>
                  <span className="col-span-1 text-center">Qty</span>
                  <span className="col-span-2 text-right">Harga Satuan</span>
                  <span className="col-span-2 text-right">Total</span>
                  <span className="col-span-1 text-right">Aksi</span>
                </div>

                {/* Items List */}
                <div className="divide-y divide-line/70">
                  {grp.items.length === 0 ? (
                    <div className="px-5 py-6 text-center text-xs text-muted">
                      Belum ada rincian item di kelompok ini. Klik &ldquo;Tambah Item&rdquo; untuk menambahkan kebutuhan.
                    </div>
                  ) : (
                    grp.items.map((it) => {
                      const rowTotal = calcItemTotal(it);
                      return (
                        <div
                          key={it.id}
                          className="grid grid-cols-1 items-center gap-2 px-4 py-3 transition-colors hover:bg-canvas/55 sm:grid-cols-12 sm:px-5"
                        >
                          <div className="sm:col-span-4">
                            <p className="text-sm font-semibold text-ink">{it.name}</p>
                            <p className="text-[11px] text-muted sm:hidden">
                              {it.schedule} · {it.qty} × {formatIdr(it.unitPrice)}
                            </p>
                          </div>
                          <div className="hidden text-xs font-medium text-muted sm:col-span-2 sm:block">
                            {it.schedule}
                          </div>
                          <div className="hidden text-center text-xs font-bold text-ink tabular-nums sm:col-span-1 sm:block">
                            {it.qty}
                          </div>
                          <div className="hidden text-right text-xs font-medium text-muted tabular-nums sm:col-span-2 sm:block">
                            <MoneyText amount={it.unitPrice} />
                          </div>
                          <div className="flex items-center justify-between sm:col-span-3 sm:justify-end sm:gap-2">
                            <span className="text-sm font-bold text-ink tabular-nums">
                              <MoneyText amount={rowTotal} />
                            </span>
                            <div className="flex items-center gap-1">
                              {onSyncItemToObligation && (
                                <button
                                  type="button"
                                  onClick={() => void onSyncItemToObligation(it, grp)}
                                  title="Tambahkan ke Kewajiban Bulan Ini (terhubung ke Uang Aman)"
                                  aria-label={`Masukkan ${it.name} ke Kewajiban Uang Aman`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-pastel-sage hover:text-pastel-sage-ink"
                                >
                                  <MatIcon name="event_available" size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditItem(grp.id, it)}
                                aria-label={`Edit ${it.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-accent"
                              >
                                <MatIcon name="edit" size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(grp.id, it.id)}
                                aria-label={`Hapus ${it.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                              >
                                <MatIcon name="close" size={15} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Inline Add / Edit Item Form */}
                {isFormOpen && (
                  <form
                    onSubmit={(e) => handleSaveItem(e, grp.id)}
                    className="flex flex-col gap-3 border-t border-line bg-canvas/85 p-4 sm:px-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        {editingItemId ? 'Ubah Rincian Kebutuhan' : `Tambah Rincian ke ${grp.title}`}
                      </span>
                      <span className="text-xs font-extrabold text-accent tabular-nums">
                        Total: {formatIdr(previewTotal)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <input
                        type="text"
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                        placeholder="Nama kebutuhan (mis. Listrik & Air)"
                        className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink sm:col-span-4"
                        required
                      />
                      <input
                        type="text"
                        value={itemSchedule}
                        onChange={(e) => setItemSchedule(e.target.value)}
                        placeholder="Pelaksanaan (mis. Januari - Juni)"
                        className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink sm:col-span-3"
                      />
                      <input
                        type="number"
                        min={1}
                        step="1"
                        value={itemQty}
                        onChange={(e) => setItemQty(e.target.value)}
                        placeholder="Qty"
                        aria-label="Jumlah atau frekuensi"
                        className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink tabular-nums sm:col-span-2"
                        required
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={parsedPrice > 0 ? parsedPrice.toLocaleString('id-ID') : itemUnitPrice}
                        onChange={(e) => setItemUnitPrice(e.target.value)}
                        placeholder="Harga satuan (Rp)"
                        aria-label="Harga satuan dalam rupiah"
                        className="min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink tabular-nums sm:col-span-3"
                        required
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveGroupId(null);
                          setEditingItemId(null);
                        }}
                        className="min-h-[36px] rounded-full bg-elevated px-4 text-xs font-semibold text-muted"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="min-h-[36px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
                      >
                        {editingItemId ? 'Simpan Perubahan' : 'Tambahkan Item'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Group Subtotal Footer */}
                <div className="flex items-center justify-between border-t border-line bg-elevated/60 px-4 py-2.5 sm:px-5">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">
                    Subtotal {grp.title}
                  </span>
                  <span className="text-sm font-extrabold text-ink tabular-nums">
                    <MoneyText amount={subtotal} />
                  </span>
                </div>
              </section>
            );
          })}

          {/* Grand Total Bar (mirrors "SUB TOTAL / Total Yang Harus Dicairkan") */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pastel-sage-line bg-pastel-sage px-5 py-4 shadow-sm">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-pastel-sage-ink">
                Total Yang Harus Disiapkan / Dicairkan
              </p>
              <p className="text-[11px] text-pastel-sage-ink/80">
                Periode {plan.periodLabel} · Estimasi <MoneyText amount={monthlyAvg} /> / bulan
              </p>
            </div>
            <span className="text-2xl font-extrabold text-ink tabular-nums">
              <MoneyText amount={grandTotal} />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
