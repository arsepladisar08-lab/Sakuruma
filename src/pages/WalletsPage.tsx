import { ModalPortal } from '../components/ui/ModalPortal';
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { buildWalletShareSegments } from '../lib/chartData';
import type {
  OwnershipType,
  PartnerPersonalAllocationSummary,
  ScopeFilter,
  WalletRecord,
  WalletVisibility,
} from '../types/contract';
import { getWalletVisibilityMeta, normalizeWalletVisibility } from '../lib/walletVisibility';
import {
  findLegacyPersonalSharedWallets,
  markLegacyWalletVisibilityResolved,
  readResolvedLegacyWalletIds,
} from '../lib/legacyWalletVisibilityPrompt';
import { WalletVisibilitySelector } from '../components/wallets/WalletVisibilitySelector';
import { PartnerPersonalAllocationCard } from '../components/wallets/PartnerPersonalAllocationCard';
import { LegacyWalletVisibilityPrompt } from '../components/wallets/LegacyWalletVisibilityPrompt';
import { MoneyText } from '../components/ui/MoneyText';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import { MatIcon, PocketWalletIllustration } from '../components/ui/StitchGraphics';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { WalletBrandBadge, WalletBrandCard } from '../components/ui/WalletBrandVisuals';
import { WALLET_BRAND_QUICK_PRESETS, resolveWalletBrand } from '../lib/walletBrands';
import { WalletPageSkeleton } from '../components/ui/SkeletonLoaders';
import { CategoryDonutChart } from '../components/charts/LazyFinanceCharts';
import {
  BidirectionalReveal,
  EASE_PREMIUM,
  SPRING_SNAPPY,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { AnimatedMoneyText } from '../components/ui/TextEffects';

export default function WalletsPage() {
  const {
    user,
    scope,
    setScope,
    maskAmounts,
    toggleMaskAmounts,
    refreshTick,
    triggerRefresh,
    openQuickEntry,
    journey,
    showToast,
  } = useApp();
  const isSinglePhase = journey?.life_phase === 'SINGLE';
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [partnerAllocation, setPartnerAllocation] =
    useState<PartnerPersonalAllocationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [deckIdx, setDeckIdx] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WalletRecord | null>(null);
  const [name, setName] = useState('');
  const [ownership, setOwnership] = useState<OwnershipType>('SHARED');
  const [visibility, setVisibility] = useState<WalletVisibility>('SHARED');
  const [initialBalance, setInitialBalance] = useState('');
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<WalletRecord | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [resolvedLegacyIds, setResolvedLegacyIds] = useState<Set<string>>(() =>
    readResolvedLegacyWalletIds(user?.user_id)
  );

  const isChildRole = user?.family_role === 'ANAK';
  const isSheetsMode =
    user?.storage_mode === 'BYO_OAUTH_DRIVE' || user?.storage_mode === 'BYO_SHEETS';

  useEffect(() => {
    setResolvedLegacyIds(readResolvedLegacyWalletIds(user?.user_id));
  }, [user?.user_id]);

  const load = async () => {
    const cached = getCachedGas<{
      wallets: WalletRecord[];
      partner_personal_allocation?: PartnerPersonalAllocationSummary;
    }>('wallet.list');
    if (cached?.wallets) {
      setWallets(cached.wallets);
      setPartnerAllocation(cached.partner_personal_allocation ?? null);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const res = await callGas<{
      wallets: WalletRecord[];
      partner_personal_allocation?: PartnerPersonalAllocationSummary;
    }>('wallet.list');
    setLoading(false);
    if (isGasSuccess(res) && res.data) {
      setWallets(res.data.wallets);
      setPartnerAllocation(res.data.partner_personal_allocation ?? null);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setOwnership(isChildRole ? 'PERSONAL' : 'SHARED');
    setVisibility(isChildRole ? 'PERSONAL' : 'SHARED');
    setInitialBalance('');
    setModalOpen(true);
  };

  const openEdit = (w: WalletRecord) => {
    if (w.is_read_only) {
      showToast('Dompet transparan milik pasangan hanya dapat dilihat.', 'info');
      return;
    }
    setEditing(w);
    setName(w.name);
    setOwnership(w.ownership_type);
    setVisibility(normalizeWalletVisibility(w.visibility));
    setInitialBalance(String(w.initial_balance));
    setModalOpen(true);
  };

  const handleVisibilityChange = (nextVis: WalletVisibility) => {
    setVisibility(nextVis);
    if (!editing) {
      setOwnership(nextVis === 'SHARED' ? 'SHARED' : 'PERSONAL');
    }
  };

  const isEditingOwnedWallet =
    !editing || !editing.owner_user_id || editing.owner_user_id === user?.user_id;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const effectiveVisibility: WalletVisibility = isChildRole ? 'PERSONAL' : visibility;
    const res = editing
      ? await callGas('wallet.update_meta', {
          wallet_id: editing.wallet_id,
          name: name.trim(),
          ownership_type: ownership,
          ...(isEditingOwnedWallet ? { visibility: effectiveVisibility } : {}),
        })
      : await callGas('wallet.create', {
          name: name.trim(),
          ownership_type: effectiveVisibility === 'SHARED' ? 'SHARED' : 'PERSONAL',
          visibility: effectiveVisibility,
          initial_balance: Math.max(0, Math.round(Number(initialBalance.replace(/\D/g, '') || 0))),
        });
    setSaving(false);
    if (isGasSuccess(res)) {
      if (editing && user?.user_id && editing.ownership_type === 'PERSONAL' && isEditingOwnedWallet) {
        setResolvedLegacyIds(markLegacyWalletVisibilityResolved(user.user_id, editing.wallet_id));
      }
      showToast(editing ? 'Info dompet diperbarui.' : 'Dompet baru berhasil ditambahkan.', 'success');
      setModalOpen(false);
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan dompet.', 'error');
    }
  };

  const legacyPromptWallets = useMemo(
    () => findLegacyPersonalSharedWallets(wallets, user?.user_id, resolvedLegacyIds),
    [resolvedLegacyIds, user?.user_id, wallets]
  );

  const handleChooseLegacyVisibility = async (
    wallet: WalletRecord,
    nextVisibility: WalletVisibility
  ) => {
    if (!user?.user_id) return;
    if (nextVisibility !== 'SHARED') {
      const res = await callGas('wallet.update_meta', {
        wallet_id: wallet.wallet_id,
        name: wallet.name,
        ownership_type: wallet.ownership_type,
        visibility: nextVisibility,
      });
      if (!isGasSuccess(res)) {
        showToast(res.message || 'Gagal memperbarui visibilitas dompet.', 'error');
        return;
      }
    }
    setResolvedLegacyIds(markLegacyWalletVisibilityResolved(user.user_id, wallet.wallet_id));
    showToast(
      `Pilihan visibilitas untuk "${wallet.name}" disimpan (${getWalletVisibilityMeta(nextVisibility).badgeLabel}).`,
      'success'
    );
    triggerRefresh();
  };

  const handleConfirmArchive = async (pin: string) => {
    if (!archiveTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas('wallet.archive', { wallet_id: archiveTarget.wallet_id }, { pin });
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Dompet diarsipkan.', 'success');
      setArchiveTarget(null);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  const visible = useMemo(
    () => wallets.filter((w) => scope === 'ALL' || w.ownership_type === scope),
    [wallets, scope]
  );
  const shared = useMemo(() => visible.filter((w) => w.ownership_type === 'SHARED'), [visible]);
  const personal = useMemo(() => visible.filter((w) => w.ownership_type === 'PERSONAL'), [visible]);
  const totalBalance = visible.reduce((s, w) => s + w.current_balance, 0);
  const sharedTotal = shared.reduce((s, w) => s + w.current_balance, 0);
  const personalTotal = personal.reduce((s, w) => s + w.current_balance, 0);
  const walletSegments = useMemo(() => buildWalletShareSegments(visible), [visible]);

  const safeIdx = visible.length > 0 ? deckIdx % visible.length : 0;

  const renderWalletCard = (w: WalletRecord) => {
    const vis = normalizeWalletVisibility(w.visibility);
    const visMeta = getWalletVisibilityMeta(vis);
    const isShared = vis === 'SHARED';
    const isTransparent = vis === 'TRANSPARENT';
    const cardAccent = 'border-line bg-surface hover:border-accent/35';
    const badgeClass = isShared
      ? 'bg-pastel-sky text-pastel-sky-ink border border-pastel-sky-line'
      : isTransparent
      ? 'bg-pastel-sage text-pastel-sage-ink border border-pastel-sage-line'
      : 'bg-pastel-lavender text-pastel-lavender-ink border border-pastel-lavender-line';
    return (
      <StaggerItem key={w.wallet_id} interactive className="h-full">
        <article
          className={`flex h-full flex-col justify-between gap-4 rounded-2xl border p-5 shadow-sm transition-colors ${cardAccent}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <WalletBrandBadge name={w.name} ownershipType={w.ownership_type} size="md" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-base font-semibold text-ink">{w.name}</span>
                <span className="truncate text-[11px] font-medium text-muted">
                  {resolveWalletBrand(w.name, w.ownership_type).subtitle}
                </span>
              </div>
            </div>
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
              <MatIcon name={visMeta.icon} size={13} />
              <span>{visMeta.badgeLabel}</span>
            </span>
          </div>

          <span className="text-[22px] font-bold leading-7 text-ink tabular-nums">
            <MoneyText amount={w.current_balance} />
          </span>

          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
            {w.is_read_only ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                <MatIcon name="visibility" size={14} />
                <span>Hanya lihat · Milik pasangan</span>
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openEdit(w)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                >
                  <MatIcon name="edit" size={16} />
                  <span>Edit Info</span>
                </button>
                {user?.role === 'ADMIN' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPinError(null);
                      setArchiveTarget(w);
                    }}
                    className="text-xs font-semibold text-muted hover:text-expense"
                  >
                    Arsipkan
                  </button>
                )}
              </>
            )}
          </div>
        </article>
      </StaggerItem>
    );
  };

  return (
    <div className="animate-page-enter flex flex-col gap-5 md:gap-6">
      {/* Warm Editorial Sanctuary Header */}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
            Saldo &amp; Rekening
          </span>
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight text-ink sm:text-[32px]">
            {isSinglePhase ? 'Dompet Mandirimu' : 'Dompet & Privasi'}
          </h1>
          <p className="text-xs text-muted sm:text-[13px]">
            {isSinglePhase
              ? 'Saldo rekening dan e-wallet diperbarui otomatis dari setiap catatan.'
              : 'Saldo diperbarui otomatis dengan kendali privasi 3-tingkat (Bersama, Transparan, Pribadi).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isChildRole && !isSinglePhase && (
            <div
              role="tablist"
              data-testid="wallets-scope-filter"
              aria-label="Filter cakupan dompet"
              className="inline-flex items-center gap-0.5 rounded-full border border-line bg-elevated p-1"
            >
              {(
                [
                  { value: 'ALL', label: 'Semua' },
                  { value: 'SHARED', label: 'Bersama' },
                  { value: 'PERSONAL', label: 'Pribadi' },
                ] as Array<{ value: ScopeFilter; label: string }>
              ).map((opt) => {
                const active = scope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(opt.value)}
                    className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={openCreate}
            className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95"
          >
            <MatIcon name="add" size={18} />
            <span>Tambah Dompet</span>
          </button>
        </div>
      </section>

      {loading ? (
        <WalletPageSkeleton />
      ) : (
        <>
          <LegacyWalletVisibilityPrompt
            wallets={legacyPromptWallets}
            isSheetsMode={isSheetsMode}
            onChooseVisibility={handleChooseLegacyVisibility}
          />
          {/* Top Row: Dark-Surface Total Saldo Card + Interactive 3-Layer Stacked Dompet Deck */}
          <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
            {/* Dark-Surface Hero Total Saldo Card */}
            <div className="hero-terracotta-glow relative flex flex-col justify-between gap-4 overflow-hidden rounded-[26px] border border-dark-outline-variant p-5 text-dark-on-surface sm:p-6 lg:col-span-6">
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-surface-variant px-3 py-1 text-dark-on-surface">
                  <MatIcon name="account_balance_wallet" size={16} className="text-dark-primary" />
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    Total Saldo Aktif
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-dark-income-container px-3 py-1 text-[11px] font-medium text-dark-income">
                  <MatIcon name="verified" size={14} />
                  <span>{visible.length} dompet aktif</span>
                </span>
              </div>

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <button
                    type="button"
                    onClick={toggleMaskAmounts}
                    aria-pressed={maskAmounts}
                    aria-label={
                      maskAmounts
                        ? 'Ketuk untuk menampilkan semua nominal'
                        : 'Ketuk untuk menyembunyikan semua nominal'
                    }
                    className="group flex w-fit max-w-full items-center gap-2 rounded-xl text-left transition-opacity hover:opacity-90"
                  >
                    <span className="truncate text-[28px] font-bold leading-[36px] text-dark-on-surface tabular-nums sm:text-[40px] sm:leading-[48px]">
                      <AnimatedMoneyText amount={totalBalance} />
                    </span>
                    <MatIcon
                      name={maskAmounts ? 'visibility_off' : 'visibility'}
                      size={20}
                      className="shrink-0 text-dark-on-surface-variant opacity-75 group-hover:opacity-100"
                    />
                  </button>
                  <span className="text-xs text-dark-on-surface-variant">
                    Ketuk saldo untuk sembunyikan/tampilkan semua nominal
                  </span>
                </div>
                <PocketWalletIllustration width={96} height={78} className="hidden sm:block" />
              </div>

              <div className="relative z-10 grid grid-cols-2 gap-4 border-t border-dark-outline-variant pt-4">
                <div className="flex flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                    <MatIcon name="group" size={14} className="text-dark-income" />
                    <span>Dompet Bersama</span>
                  </span>
                  <span className="text-base font-semibold text-dark-income tabular-nums sm:text-lg">
                    <AnimatedMoneyText amount={sharedTotal} />
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-on-surface-variant">
                    <MatIcon name="person" size={14} className="text-dark-primary" />
                    <span>Dompet Pribadi</span>
                  </span>
                  <span className="text-base font-semibold text-dark-on-surface tabular-nums sm:text-lg">
                    <MoneyText amount={personalTotal} />
                  </span>
                </div>
              </div>
            </div>

            {/* Physics-Driven Swipeable 3-Layer Dompet Stack */}
            <div className="lg:col-span-6">
              {visible.length > 0 ? (
                <SwipeableCardStack
                  items={visible}
                  activeIndex={safeIdx}
                  onIndexChange={setDeckIdx}
                  getKey={(w) => w.wallet_id}
                  layerThemes={['sky', 'sage', 'lavender']}
                  minHeightClass="min-h-[246px]"
                  ariaLabel="Tumpukan kartu dompet"
                  leftCueLabel="Dompet Berikutnya"
                  rightCueLabel="Dompet Sebelumnya"
                  leftCueIcon="arrow_forward"
                  rightCueIcon="arrow_back"
                  testId="wallets-card-stack"
                  renderCard={(wallet, idx, { goNext, goPrev }) => (
                    <WalletBrandCard
                      name={wallet.name}
                      ownershipType={wallet.ownership_type}
                      cardIndexLabel={`${idx + 1}/${visible.length}`}
                      balanceNode={<MoneyText amount={wallet.current_balance} />}
                      footer={
                        <>
                          <div className="flex items-center gap-4">
                            {wallet.is_read_only ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-white/85">
                                <MatIcon name="visibility" size={15} />
                                <span>Hanya Lihat</span>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(wallet)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-white hover:underline"
                                >
                                  <MatIcon name="edit" size={16} />
                                  <span>Edit Info</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openQuickEntry({ txType: 'TRANSFER' })}
                                  className="text-xs font-semibold text-white/85 hover:text-white"
                                >
                                  Transfer
                                </button>
                              </>
                            )}
                          </div>

                          {visible.length > 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={goPrev}
                                aria-label="Dompet sebelumnya"
                                className="tactile flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm hover:bg-white/30"
                              >
                                <MatIcon name="chevron_left" size={18} />
                              </button>
                              <button
                                type="button"
                                onClick={goNext}
                                aria-label="Dompet berikutnya"
                                className="tactile inline-flex h-8 items-center gap-1 rounded-full bg-white/20 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm hover:bg-white/30"
                              >
                                <span>Geser</span>
                                <MatIcon name="chevron_right" size={16} />
                              </button>
                            </div>
                          )}
                        </>
                      }
                    />
                  )}
                />
              ) : (
                <div className="flex h-full min-h-[246px] flex-col items-center justify-center gap-2 rounded-2xl border border-pastel-sky-line bg-pastel-sky p-6 text-center">
                  <p className="text-sm font-semibold text-ink">Belum ada dompet pada filter ini</p>
                  <button
                    type="button"
                    onClick={openCreate}
                    className="tactile mt-1 inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
                  >
                    <MatIcon name="add" size={16} />
                    <span>Tambah Dompet</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Concise Composition Row: Wallet Share Donut Chart + Contextual Scope Split */}
          {visible.length > 0 && (
            <BidirectionalReveal className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
              <div className="lg:col-span-7">
                <CategoryDonutChart
                  segments={walletSegments}
                  maskAmounts={maskAmounts}
                  title="Komposisi Saldo Dompet"
                  subtitle="Proporsi saldo aktif di setiap rekening"
                  totalLabel="Total Saldo"
                  emptyText="Belum ada saldo positif untuk ditampilkan."
                />
              </div>
              <div className="card-surface flex flex-col justify-between gap-4 rounded-2xl p-5 lg:col-span-5">
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-sm font-semibold text-ink sm:text-base">Proporsi Cakupan</h3>
                  <p className="text-xs text-muted">
                    Pemisahan dana bersama keluarga dan kantong pribadi
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-pastel-sky-line bg-pastel-sky/75 p-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-sky-ink shadow-sm">
                        <MatIcon name="group" size={18} />
                      </span>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-pastel-sky-ink">Dompet Bersama</span>
                        <span className="text-[11px] text-muted">{shared.length} rekening</span>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-ink tabular-nums">
                      <AnimatedMoneyText amount={sharedTotal} />
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-pastel-lavender-line bg-pastel-lavender/75 p-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm">
                        <MatIcon name="person" size={18} />
                      </span>
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-pastel-lavender-ink">Dompet Pribadi</span>
                        <span className="text-[11px] text-muted">{personal.length} rekening</span>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-ink tabular-nums">
                      <AnimatedMoneyText amount={personalTotal} />
                    </span>
                  </div>
                </div>
              </div>
            </BidirectionalReveal>
          )}

          {/* Dompet Bersama (3 cols) */}
          {shared.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-pastel-sky-ink" />
                <h2 className="text-lg font-semibold text-ink">Dompet Bersama</h2>
              </div>
              <StaggerContainer className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
                {shared.map(renderWalletCard)}
              </StaggerContainer>
            </section>
          )}

          {/* Alokasi Pribadi Pasangan (Hanya total agregat) */}
          <PartnerPersonalAllocationCard allocation={partnerAllocation} />

          {/* Dompet Pribadi (2 cols) */}
          {personal.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-pastel-lavender-ink" />
                <h2 className="text-lg font-semibold text-ink">Dompet Pribadi &amp; Transparan</h2>
              </div>
              <StaggerContainer className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
                {personal.map(renderWalletCard)}
              </StaggerContainer>
            </section>
          )}
        </>
      )}

      {/* Create/Edit Wallet Modal */}
      <AnimatePresence>
        {modalOpen && (
          <ModalPortal>
          <motion.div
            key="wallet-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-[2px] sm:p-6"
            role="dialog"
            aria-modal="true"
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              key="wallet-modal-card"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className="card-surface my-auto max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-base font-bold text-ink">
                {editing ? 'Edit Info Dompet' : 'Tambah Dompet Baru'}
              </h2>
              <div className="mt-3">
                <WalletBrandCard
                  compact
                  name={name.trim() || 'Nama Dompet Baru'}
                  ownershipType={ownership}
                  balanceNode={
                    <MoneyText
                      amount={
                        editing
                          ? editing.current_balance
                          : Math.max(0, Number(initialBalance.replace(/[^\d]/g, '')) || 0)
                      }
                    />
                  }
                />
              </div>

              <form onSubmit={handleSave} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="wal-name" className="mb-1 block text-xs font-semibold text-muted">
                    Nama Dompet (otomatis deteksi Bank &amp; E-Wallet)
                  </label>
                  <input
                    id="wal-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Mis. BCA Bersama, GoPay Suami, ShopeePay"
                    className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                    required
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {WALLET_BRAND_QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.brandId}
                        type="button"
                        onClick={() => setName(preset.sampleName)}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-line bg-canvas px-2.5 text-[11px] font-semibold text-muted transition hover:border-accent/50 hover:text-ink"
                      >
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {isEditingOwnedWallet ? (
                  <WalletVisibilitySelector
                    value={visibility}
                    onChange={handleVisibilityChange}
                    isChildRole={isChildRole}
                    isSheetsMode={isSheetsMode}
                  />
                ) : (
                  <div className="rounded-xl border border-line bg-elevated/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
                    Visibilitas dompet bersama ini hanya dapat diubah oleh pemilik dompetnya. Anda tetap dapat memperbarui nama dompet.
                  </div>
                )}

                {!editing && (
                  <div>
                    <label htmlFor="wal-init" className="mb-1 block text-xs font-semibold text-muted">
                      Saldo Awal (IDR)
                    </label>
                    <input
                      id="wal-init"
                      type="text"
                      inputMode="numeric"
                      value={initialBalance}
                      onChange={(e) => setInitialBalance(e.target.value)}
                      placeholder="0"
                      className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink tabular-nums"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] rounded-xl border border-line px-4 text-xs font-semibold text-ink"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
          </ModalPortal>
        )}
      </AnimatePresence>

      <PinStepUpModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Dompet"
        impactSummary={
          archiveTarget
            ? `Dompet "${archiveTarget.name}" akan disembunyikan dari daftar aktif (riwayat transaksi lama tetap tersimpan).`
            : ''
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
