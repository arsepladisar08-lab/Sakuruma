import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatDateTimeId, newIdempotencyKey } from '../lib/format';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { MoneyText } from '../components/ui/MoneyText';
import { MatIcon, SectionHeaderBadge } from '../components/ui/StitchGraphics';
import { SegmentedTabs, StaggerContainer, StaggerItem } from '../components/ui/MotionPrimitives';
import { MaskedSlideUpText, RiseSquiggle } from '../components/ui/TextEffects';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { InboxDraftSkeleton } from '../components/ui/SkeletonLoaders';
import { MicroCelebrationBurst } from '../components/ui/MicroCelebration';
import { WalletBrandBadge } from '../components/ui/WalletBrandVisuals';
import { GmailZeroCasaModal } from '../components/integrations/GmailZeroCasaModal';
import { DraftSplitModal } from '../components/drafts/DraftSplitModal';
import { scanReceiptImageWithGemini } from '../lib/geminiReceiptScanner';
import {
  loadPrivacyFeatureToggles,
  subscribePrivacyFeatureToggles,
  type PrivacyFeatureToggles,
} from '../lib/featureToggles';
import type {
  AppConfigData,
  DraftStatus,
  InboxDraftRecord,
  WalletRecord,
} from '../types/contract';

type EditableDraftType = 'EXPENSE' | 'INCOME' | 'TRANSFER';

interface DraftEditState {
  tx_type: EditableDraftType;
  wallet_id: string;
  to_wallet_id: string;
  category_key: string;
  amount: string;
  note: string;
}

interface DraftListPayload {
  drafts: InboxDraftRecord[];
  migration_required: boolean;
}

const SOURCE_LABELS: Record<string, string> = {
  GMAIL_SYNC: 'Email Gmail',
  GMAIL_BRIDGE: 'Gmail Bridge (Privat)',
  GEMINI_SCAN: 'Scan Struk AI',
  ANDROID_NOTIF: 'Notif Android',
};

function findTransferPairIds(drafts: InboxDraftRecord[]): Set<string> {
  const paired = new Set<string>();
  const pending = drafts.filter((d) => d.status === 'PENDING' && d.amount > 0);
  for (let i = 0; i < pending.length; i++) {
    const a = pending[i];
    const tA = new Date(a.occurred_at || a.created_at).getTime();
    if (!Number.isFinite(tA)) continue;
    for (let j = i + 1; j < pending.length; j++) {
      const b = pending[j];
      if (a.amount !== b.amount) continue;
      if (a.detected_wallet_id === b.detected_wallet_id) continue;
      const tB = new Date(b.occurred_at || b.created_at).getTime();
      if (!Number.isFinite(tB)) continue;
      if (Math.abs(tA - tB) <= 15 * 60 * 1000) {
        paired.add(a.draft_id);
        paired.add(b.draft_id);
      }
    }
  }
  return paired;
}

export default function InboxDraftsPage() {
  const { user, refreshTick, triggerRefresh, showToast } = useApp();
  const [gmailModalOpen, setGmailModalOpen] = useState(false);
  const [scanningAi, setScanningAi] = useState(false);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const [privacyToggles, setPrivacyToggles] = useState<PrivacyFeatureToggles>(() =>
    loadPrivacyFeatureToggles()
  );

  useEffect(() => {
    return subscribePrivacyFeatureToggles(setPrivacyToggles);
  }, []);

  const [statusFilter, setStatusFilter] = useState<DraftStatus>('PENDING');
  const [viewMode, setViewMode] = useState<'swipe' | 'list'>('swipe');
  const [deckIdx, setDeckIdx] = useState<number>(0);
  const [celebrateInboxZero, setCelebrateInboxZero] = useState<number>(0);
  const [drafts, setDrafts] = useState<InboxDraftRecord[]>(() => {
    const cached = getCachedGas<DraftListPayload>('draft.list', { status: 'PENDING' });
    return cached?.drafts ?? [];
  });
  const [wallets, setWallets] = useState<WalletRecord[]>(() => {
    const cached = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list', {});
    return cached?.wallets ?? [];
  });
  const [config, setConfig] = useState<AppConfigData | null>(() =>
    getCachedGas<AppConfigData>('config.get', {})
  );
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(drafts.length === 0);
  const [edits, setEdits] = useState<Record<string, DraftEditState>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [splitTarget, setSplitTarget] = useState<InboxDraftRecord | null>(null);

  const activeWallets = useMemo(
    () => wallets.filter((w) => w.status === 'ACTIVE' && !w.is_read_only),
    [wallets]
  );

  const activeCategories = useMemo(
    () => (config?.categories ?? []).filter((c) => c.is_active),
    [config]
  );

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const [draftRes, walRes, cfgRes] = await Promise.all([
        callGas<DraftListPayload>('draft.list', { status: statusFilter }),
        callGas<{ wallets: WalletRecord[] }>('wallet.list', {}),
        callGas<AppConfigData>('config.get', {}),
      ]);

      if (isGasSuccess(draftRes)) {
        setDrafts(draftRes.data.drafts);
        setMigrationRequired(Boolean(draftRes.data.migration_required));
      } else {
        showToast(draftRes.message || 'Gagal memuat antrean draft.', 'error');
      }
      if (isGasSuccess(walRes)) setWallets(walRes.data.wallets);
      if (isGasSuccess(cfgRes)) setConfig(cfgRes.data);
      setLoading(false);
    },
    [statusFilter, showToast]
  );

  useEffect(() => {
    const cached = getCachedGas<DraftListPayload>('draft.list', { status: statusFilter });
    if (cached) {
      setDrafts(cached.drafts);
      setLoading(false);
      void loadAll(true);
    } else {
      void loadAll(false);
    }
  }, [statusFilter, refreshTick, loadAll]);

  const transferPairIds = useMemo(() => findTransferPairIds(drafts), [drafts]);

  const getEditState = (draft: InboxDraftRecord): DraftEditState => {
    const existing = edits[draft.draft_id];
    if (existing) return existing;
    const txType: EditableDraftType =
      draft.tx_type === 'INCOME' || draft.tx_type === 'TRANSFER' ? draft.tx_type : 'EXPENSE';
    const walletExists = activeWallets.some((w) => w.wallet_id === draft.detected_wallet_id);
    const defaultWalletId = walletExists
      ? draft.detected_wallet_id
      : activeWallets[0]?.wallet_id || draft.detected_wallet_id || 'wal_cash';
    const fallbackToWallet =
      draft.detected_to_wallet_id &&
      draft.detected_to_wallet_id !== defaultWalletId &&
      activeWallets.some((w) => w.wallet_id === draft.detected_to_wallet_id)
        ? draft.detected_to_wallet_id
        : activeWallets.find((w) => w.wallet_id !== defaultWalletId)?.wallet_id || '';

    return {
      tx_type: txType,
      wallet_id: defaultWalletId,
      to_wallet_id: fallbackToWallet,
      category_key: draft.suggested_category_key || (txType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya'),
      amount: String(Math.round(draft.amount || 0)),
      note: draft.merchant_or_note || '',
    };
  };

  const patchEdit = (draft: InboxDraftRecord, patch: Partial<DraftEditState>) => {
    const current = getEditState(draft);
    const next: DraftEditState = { ...current, ...patch };
    if (patch.tx_type && patch.tx_type !== 'TRANSFER') {
      const matchingCat = activeCategories.find((c) => c.kind === patch.tx_type);
      const currentCatValid = activeCategories.some(
        (c) => c.category_key === next.category_key && c.kind === patch.tx_type
      );
      if (!currentCatValid && matchingCat) {
        next.category_key = matchingCat.category_key;
      }
    }
    if (patch.wallet_id && next.to_wallet_id === patch.wallet_id) {
      next.to_wallet_id = activeWallets.find((w) => w.wallet_id !== patch.wallet_id)?.wallet_id || '';
    }
    setEdits((prev) => ({ ...prev, [draft.draft_id]: next }));
  };

  const handleApprove = async (draft: InboxDraftRecord) => {
    const state = getEditState(draft);
    const parsedAmount = Math.round(Number(state.amount.replace(/[^\d]/g, '')));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast('Nominal transaksi harus lebih dari 0.', 'error');
      return;
    }
    if (state.tx_type === 'TRANSFER') {
      if (!state.to_wallet_id || state.to_wallet_id === state.wallet_id) {
        showToast('Pilih dompet tujuan yang berbeda untuk Transfer.', 'error');
        return;
      }
    }

    setBusyId(draft.draft_id);
    const res = await callGas(
      'draft.approve',
      {
        draft_id: draft.draft_id,
        tx_type: state.tx_type,
        wallet_id: state.wallet_id,
        to_wallet_id: state.tx_type === 'TRANSFER' ? state.to_wallet_id : '',
        category_key: state.tx_type === 'TRANSFER' ? '' : state.category_key,
        amount: parsedAmount,
        occurred_at: draft.occurred_at,
        note: state.note.trim() || draft.merchant_or_note || 'Transaksi Terkonfirmasi',
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setBusyId(null);

    if (isGasSuccess(res)) {
      showToast('Draft disetujui dan dicatat ke transaksi.', 'success');
      setDrafts((prev) => {
        const next = prev.filter((d) => d.draft_id !== draft.draft_id);
        if (prev.length > 0 && next.length === 0) setCelebrateInboxZero((c) => c + 1);
        return next;
      });
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyetujui draft.', 'error');
    }
  };

  const handleIgnore = async (draft: InboxDraftRecord) => {
    setBusyId(draft.draft_id);
    const res = await callGas('draft.ignore', { draft_id: draft.draft_id });
    setBusyId(null);

    if (isGasSuccess(res)) {
      showToast('Draft diabaikan.', 'info');
      setDrafts((prev) => {
        const next = prev.filter((d) => d.draft_id !== draft.draft_id);
        if (prev.length > 0 && next.length === 0) setCelebrateInboxZero((c) => c + 1);
        return next;
      });
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal mengabaikan draft.', 'error');
    }
  };

  const handleScanReceiptToDraft = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningAi(true);
    try {
      const scan = await scanReceiptImageWithGemini(file, {
        categories: activeCategories.map((c) => ({ key: c.category_key, label: c.label, kind: c.kind })),
        wallets: activeWallets.map((w) => ({ id: w.wallet_id, name: w.name })),
      });
      if (!scan.ok) {
        showToast(scan.message, 'error');
        return;
      }
      const r = scan.result;
      const matchedWallet =
        activeWallets.find(
          (w) => r.suggested_wallet_name && w.name.toLowerCase().includes(r.suggested_wallet_name.toLowerCase())
        ) || activeWallets[0];
      const res = await callGas<{ deduplicated?: boolean }>('draft.create', {
        source_type: 'GEMINI_SCAN',
        detected_wallet_id: matchedWallet?.wallet_id || '',
        tx_type: r.tx_type,
        amount: r.amount,
        occurred_at: r.occurred_at,
        merchant_or_note: r.merchant_or_note,
        suggested_category_key: r.suggested_category_key,
        raw_snippet: `Scan Struk AI (${r.confidence}): ${r.merchant_or_note}`,
      });
      if (isGasSuccess(res)) {
        showToast('Struk berhasil dipindai Gemini AI & masuk ke Inbox Draft!', 'success');
        setStatusFilter('PENDING');
        void loadAll(false);
      } else {
        showToast(res.message || 'Gagal menyimpan hasil scan ke Inbox Draft.', 'error');
      }
    } finally {
      setScanningAi(false);
      if (scanInputRef.current) scanInputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <SectionHeaderBadge icon="move_to_inbox" tone="peach" size={22} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Auto-Sync Mutasi
            </p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-[28px] sm:leading-[34px]">
              <MaskedSlideUpText>
                Inbox Konfirmasi <RiseSquiggle>Draft</RiseSquiggle>
              </MaskedSlideUpText>
            </h1>
            <p className="mt-1 text-sm text-muted">
              Tinjau mutasi dari email bank dan notifikasi Android sebelum masuk ke saldo dompet.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={scanInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleScanReceiptToDraft(e)}
            className="hidden"
          />
          {privacyToggles.aiReceiptScanEnabled && (
            <button
              type="button"
              disabled={scanningAi}
              onClick={() => scanInputRef.current?.click()}
              className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-white shadow-xs disabled:opacity-60"
            >
              <MatIcon name="document_scanner" size={17} />
              <span>{scanningAi ? 'Memindai...' : 'Scan Struk AI'}</span>
            </button>
          )}
          {privacyToggles.gmailAutoscanEnabled && (
            <button
              type="button"
              onClick={() => setGmailModalOpen(true)}
              className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-pastel-peach px-4 text-xs font-semibold text-accent shadow-xs"
            >
              <MatIcon name="mail" size={17} />
              <span>Gmail Auto-Scan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll(false)}
            disabled={loading}
            className="tactile inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-elevated disabled:opacity-60"
          >
            <MatIcon name="refresh" size={18} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Status Filter Tabs (Animated SegmentedTabs) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs<DraftStatus>
          value={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setDeckIdx(0);
          }}
          layoutId="inbox-drafts-status-pill"
          ariaLabel="Filter status draft"
          className="w-full sm:w-fit"
          options={[
            {
              id: 'PENDING',
              label:
                statusFilter === 'PENDING' && drafts.length > 0
                  ? `Menunggu (${drafts.length})`
                  : 'Menunggu',
            },
            { id: 'APPROVED', label: 'Disetujui' },
            { id: 'IGNORED', label: 'Diabaikan' },
          ]}
        />

        {statusFilter === 'PENDING' && drafts.length > 0 && (
          <SegmentedTabs<'swipe' | 'list'>
            value={viewMode}
            onChange={setViewMode}
            layoutId="inbox-drafts-view-pill"
            ariaLabel="Pilih tampilan tinjauan draft"
            className="w-full sm:w-fit"
            options={[
              { id: 'swipe', label: 'Tumpukan Swipe', icon: <MatIcon name="style" size={16} /> },
              { id: 'list', label: 'Daftar', icon: <MatIcon name="view_agenda" size={16} /> },
            ]}
          />
        )}
      </div>

      {/* Migration Notice */}
      {migrationRequired && (
        <div className="rounded-2xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
          Tab <code className="font-mono font-semibold">INBOX_DRAFTS</code> belum dibuat di Google Sheets. Jalankan{' '}
          <code className="font-mono font-semibold">migrateSchemaV2()</code> sekali di Apps Script.
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <InboxDraftSkeleton />
      ) : drafts.length === 0 ? (
        <div className="card-surface relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-line bg-surface px-6 py-12 text-center">
          <MicroCelebrationBurst triggerKey={celebrateInboxZero} moment="INBOX_CLEARED" />
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-sage text-pastel-sage-ink">
            <MatIcon name={statusFilter === 'PENDING' ? 'task_alt' : 'inbox'} size={24} />
          </div>
          <h2 className="text-base font-semibold text-ink">
            {statusFilter === 'PENDING'
              ? 'Semua draft sudah beres'
              : statusFilter === 'APPROVED'
              ? 'Belum ada draft yang disetujui'
              : 'Belum ada draft yang diabaikan'}
          </h2>
          <p className="max-w-md text-xs text-muted">
            {statusFilter === 'PENDING'
              ? 'Mutasi baru dari Gmail atau MacroDroid Android akan muncul otomatis di sini untuk kamu tinjau.'
              : 'Riwayat draft yang kamu proses akan tampil di tab ini.'}
          </p>
        </div>
      ) : statusFilter === 'PENDING' && viewMode === 'swipe' ? (
        <div className="mx-auto flex w-full max-w-[600px] flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-elevated/60 px-4 py-2.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MatIcon name="swipe" size={16} className="text-accent" />
              <span>
                Geser kanan <strong className="text-income">Sahkan</strong>, geser kiri{' '}
                <strong className="text-expense">Abaikan</strong>, atau ketuk nominal untuk{' '}
                <strong className="text-accent">Pecah (Split)</strong>.
              </span>
            </span>
            <span className="font-semibold text-ink tabular-nums">
              Sisa {drafts.length} draft
            </span>
          </div>

          <SwipeableCardStack
            items={drafts}
            activeIndex={deckIdx}
            onIndexChange={setDeckIdx}
            getKey={(d) => d.draft_id}
            layerThemes={['surface', 'peach', 'sky']}
            minHeightClass="min-h-[430px]"
            allowSingleSwipe
            showControls={drafts.length > 1}
            leftCueLabel="Abaikan"
            rightCueLabel="Setujui & Catat"
            leftCueTone="expense"
            rightCueTone="income"
            leftCueIcon="close"
            rightCueIcon="check_circle"
            onSwipeRight={(draft) => {
              if (busyId !== draft.draft_id) void handleApprove(draft);
            }}
            onSwipeLeft={(draft) => {
              if (busyId !== draft.draft_id) void handleIgnore(draft);
            }}
            ariaLabel="Tumpukan swipe tinjauan draft transaksi. Geser kanan untuk setujui, geser kiri untuk abaikan."
            testId="inbox-drafts-triage-stack"
            renderCard={(draft) => {
              const edit = getEditState(draft);
              const isBusy = busyId === draft.draft_id;
              const isPairCandidate = transferPairIds.has(draft.draft_id);
              const filteredCats = activeCategories.filter((c) => c.kind === edit.tx_type);
              const sourceLabel = SOURCE_LABELS[draft.source_type] || draft.source_type || 'Auto-Sync';
              const sourceBadgeClass =
                draft.source_type === 'ANDROID_NOTIF'
                  ? 'border border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink'
                  : 'border border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink';

              return (
                <article className="flex h-full flex-col gap-3.5 p-5 pt-7">
                  {/* Top Metadata Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sourceBadgeClass}`}
                      >
                        <MatIcon
                          name={draft.source_type === 'ANDROID_NOTIF' ? 'notifications' : 'mail'}
                          size={14}
                        />
                        <span>{sourceLabel}</span>
                      </span>
                      <span className="text-xs font-medium text-muted">
                        {formatDateTimeId(draft.occurred_at || draft.created_at)}
                      </span>
                      {(() => {
                        const detectedWal = activeWallets.find((w) => w.wallet_id === edit.wallet_id);
                        return detectedWal ? (
                          <WalletBrandBadge
                            name={detectedWal.name}
                            ownershipType={detectedWal.ownership_type}
                            size="xs"
                            showLabel
                          />
                        ) : null;
                      })()}
                    </div>

                    <button
                      type="button"
                      disabled={isBusy || edit.tx_type === 'TRANSFER'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setSplitTarget(draft)}
                      title={
                        edit.tx_type === 'TRANSFER'
                          ? 'Transfer tidak dapat dipecah'
                          : 'Ketuk untuk pecah transaksi (split)'
                      }
                      className="tactile group flex flex-col items-end rounded-xl px-2 py-1 text-right transition-colors hover:bg-elevated disabled:cursor-default"
                    >
                      <MoneyText
                        amount={Math.round(Number(edit.amount.replace(/[^\d]/g, '')) || draft.amount)}
                        className={`text-lg font-bold ${
                          edit.tx_type === 'INCOME'
                            ? 'text-income'
                            : edit.tx_type === 'TRANSFER'
                            ? 'text-accent'
                            : 'text-expense'
                        }`}
                      />
                      {edit.tx_type !== 'TRANSFER' && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-accent">
                          <MatIcon name="call_split" size={12} />
                          <span>Ketuk untuk pecah</span>
                        </span>
                      )}
                    </button>
                  </div>

                  {isPairCandidate && (
                    <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
                      <MatIcon name="swap_horiz" size={18} className="mt-0.5 shrink-0" />
                      <span>
                        Terdeteksi pasangan mutasi dengan nominal sama dalam 15 menit. Ubah satu ke{' '}
                        <strong>Transfer</strong> lalu <strong>Abaikan</strong> pasangannya.
                      </span>
                    </div>
                  )}

                  {draft.raw_snippet && (
                    <p className="rounded-xl bg-elevated/70 px-3 py-2 text-xs leading-relaxed text-muted">
                      {draft.raw_snippet}
                    </p>
                  )}

                  {/* Interactive Form Controls isolated from swipe drag */}
                  <div
                    className="flex flex-col gap-3"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-elevated p-1">
                      {(
                        [
                          { id: 'EXPENSE', label: 'Pengeluaran' },
                          { id: 'INCOME', label: 'Pemasukan' },
                          { id: 'TRANSFER', label: 'Transfer' },
                        ] as Array<{ id: EditableDraftType; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patchEdit(draft, { tx_type: opt.id })}
                          className={`tactile min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                            edit.tx_type === opt.id
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>{edit.tx_type === 'TRANSFER' ? 'Dompet Sumber' : 'Dompet'}</span>
                        <select
                          value={edit.wallet_id}
                          onChange={(e) => patchEdit(draft, { wallet_id: e.target.value })}
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                        >
                          {activeWallets.map((w) => (
                            <option key={w.wallet_id} value={w.wallet_id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {edit.tx_type === 'TRANSFER' ? (
                        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                          <span>Dompet Tujuan</span>
                          <select
                            value={edit.to_wallet_id}
                            onChange={(e) => patchEdit(draft, { to_wallet_id: e.target.value })}
                            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                          >
                            <option value="">-- Pilih dompet tujuan --</option>
                            {activeWallets
                              .filter((w) => w.wallet_id !== edit.wallet_id)
                              .map((w) => (
                                <option key={w.wallet_id} value={w.wallet_id}>
                                  {w.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      ) : (
                        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                          <span>Kategori</span>
                          <select
                            value={edit.category_key}
                            onChange={(e) => patchEdit(draft, { category_key: e.target.value })}
                            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                          >
                            {filteredCats.map((c) => (
                              <option key={c.category_key} value={c.category_key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>Nominal (Rp)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={edit.amount}
                          onChange={(e) =>
                            patchEdit(draft, { amount: e.target.value.replace(/[^\d]/g, '') })
                          }
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-semibold text-ink tabular-nums"
                        />
                      </label>

                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>Catatan / Merchant</span>
                        <input
                          type="text"
                          value={edit.note}
                          onChange={(e) => patchEdit(draft, { note: e.target.value })}
                          placeholder="Nama merchant atau catatan"
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleIgnore(draft)}
                        className="tactile inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-canvas px-3 text-xs font-semibold text-muted hover:bg-expense-soft hover:text-expense disabled:opacity-50"
                      >
                        <MatIcon name="close" size={18} />
                        <span>← Abaikan</span>
                      </button>
                      {edit.tx_type !== 'TRANSFER' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setSplitTarget(draft)}
                          className="tactile inline-flex min-h-[44px] items-center justify-center gap-1 rounded-full border border-accent/35 bg-accent-soft/60 px-3.5 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
                        >
                          <MatIcon name="call_split" size={16} />
                          <span>Pecah</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(draft)}
                        className="tactile inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                      >
                        <MatIcon name="check" size={18} />
                        <span>{isBusy ? 'Menyimpan...' : 'Sahkan →'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            }}
          />
        </div>
      ) : (
        <StaggerContainer className="flex flex-col gap-3.5">
          {drafts.map((draft) => {
            const edit = getEditState(draft);
            const isPending = draft.status === 'PENDING';
            const isBusy = busyId === draft.draft_id;
            const isPairCandidate = transferPairIds.has(draft.draft_id);
            const filteredCats = activeCategories.filter((c) => c.kind === edit.tx_type);
            const sourceLabel = SOURCE_LABELS[draft.source_type] || draft.source_type || 'Auto-Sync';
            const sourceBadgeClass =
              draft.source_type === 'ANDROID_NOTIF'
                ? 'border border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink'
                : 'border border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink';

            return (
              <StaggerItem key={draft.draft_id}>
                <article className="card-surface flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4 sm:p-5">
                  {/* Top Metadata Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sourceBadgeClass}`}
                      >
                        <MatIcon
                          name={draft.source_type === 'ANDROID_NOTIF' ? 'notifications' : 'mail'}
                          size={14}
                        />
                        <span>{sourceLabel}</span>
                      </span>
                      <span className="text-xs font-medium text-muted">
                        {formatDateTimeId(draft.occurred_at || draft.created_at)}
                      </span>
                    </div>

                  <div className="text-right">
                    <MoneyText
                      amount={Math.round(Number(edit.amount.replace(/[^\d]/g, '')) || draft.amount)}
                      className={`text-base font-bold ${
                        edit.tx_type === 'INCOME'
                          ? 'text-income'
                          : edit.tx_type === 'TRANSFER'
                          ? 'text-accent'
                          : 'text-expense'
                      }`}
                    />
                  </div>
                </div>

                {/* Potential Internal Transfer Pair Alert */}
                {isPending && isPairCandidate && (
                  <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
                    <MatIcon name="swap_horiz" size={18} className="mt-0.5 shrink-0" />
                    <span>
                      Terdeteksi pasangan mutasi dengan nominal sama dalam 15 menit di dompet berbeda. Jika ini
                      pindah saldo sendiri, ubah salah satunya ke <strong>Transfer</strong> lalu{' '}
                      <strong>Abaikan</strong> pasangannya.
                    </span>
                  </div>
                )}

                {/* Raw Snippet */}
                {draft.raw_snippet && (
                  <p className="rounded-xl bg-elevated/70 px-3 py-2 text-xs leading-relaxed text-muted">
                    {draft.raw_snippet}
                  </p>
                )}

                {isPending ? (
                  <>
                    {/* Type Switcher */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-elevated p-1">
                      {(
                        [
                          { id: 'EXPENSE', label: 'Pengeluaran' },
                          { id: 'INCOME', label: 'Pemasukan' },
                          { id: 'TRANSFER', label: 'Transfer' },
                        ] as Array<{ id: EditableDraftType; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patchEdit(draft, { tx_type: opt.id })}
                          className={`tactile min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                            edit.tx_type === opt.id
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Editable Fields Grid */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>{edit.tx_type === 'TRANSFER' ? 'Dompet Sumber' : 'Dompet'}</span>
                        <select
                          value={edit.wallet_id}
                          onChange={(e) => patchEdit(draft, { wallet_id: e.target.value })}
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                        >
                          {activeWallets.map((w) => (
                            <option key={w.wallet_id} value={w.wallet_id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {edit.tx_type === 'TRANSFER' ? (
                        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                          <span>Dompet Tujuan</span>
                          <select
                            value={edit.to_wallet_id}
                            onChange={(e) => patchEdit(draft, { to_wallet_id: e.target.value })}
                            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                          >
                            <option value="">-- Pilih dompet tujuan --</option>
                            {activeWallets
                              .filter((w) => w.wallet_id !== edit.wallet_id)
                              .map((w) => (
                                <option key={w.wallet_id} value={w.wallet_id}>
                                  {w.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      ) : (
                        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                          <span>Kategori</span>
                          <select
                            value={edit.category_key}
                            onChange={(e) => patchEdit(draft, { category_key: e.target.value })}
                            className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-ink"
                          >
                            {filteredCats.map((c) => (
                              <option key={c.category_key} value={c.category_key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>Nominal (Rp)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={edit.amount}
                          onChange={(e) =>
                            patchEdit(draft, { amount: e.target.value.replace(/[^\d]/g, '') })
                          }
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm font-semibold text-ink tabular-nums"
                        />
                      </label>

                      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                        <span>Catatan / Merchant</span>
                        <input
                          type="text"
                          value={edit.note}
                          onChange={(e) => patchEdit(draft, { note: e.target.value })}
                          placeholder="Nama merchant atau catatan"
                          className="min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                        />
                      </label>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleIgnore(draft)}
                        className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-line bg-canvas px-4 text-xs font-semibold text-muted hover:bg-expense-soft hover:text-expense disabled:opacity-50"
                      >
                        <MatIcon name="close" size={18} />
                        <span>Abaikan</span>
                      </button>
                      {edit.tx_type !== 'TRANSFER' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setSplitTarget(draft)}
                          className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-accent/35 bg-accent-soft/60 px-4 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
                        >
                          <MatIcon name="call_split" size={16} />
                          <span>Pecah (Split)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(draft)}
                        className="tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                      >
                        <MatIcon name="check" size={18} />
                        <span>{isBusy ? 'Menyimpan...' : 'Setujui & Catat'}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="font-semibold text-ink">{draft.merchant_or_note}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        draft.status === 'APPROVED'
                          ? 'bg-pastel-sage text-pastel-sage-ink'
                          : 'bg-elevated text-muted'
                      }`}
                    >
                      {draft.status === 'APPROVED' ? 'Disetujui' : 'Diabaikan'}
                    </span>
                  </div>
                )}
                </article>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      )}
      <GmailZeroCasaModal
        open={gmailModalOpen}
        onClose={() => setGmailModalOpen(false)}
        familyName={user?.family_name}
        spreadsheetId={user?.spreadsheet_id}
        wallets={wallets}
        categories={activeCategories}
        onDraftCreated={() => {
          setStatusFilter('PENDING');
          void loadAll(false);
        }}
        showToast={showToast}
      />
      <DraftSplitModal
        draft={splitTarget}
        wallets={activeWallets}
        categories={activeCategories}
        initialWalletId={
          splitTarget ? getEditState(splitTarget).wallet_id : activeWallets[0]?.wallet_id || ''
        }
        initialTxType={
          splitTarget && getEditState(splitTarget).tx_type === 'INCOME' ? 'INCOME' : 'EXPENSE'
        }
        onClose={() => setSplitTarget(null)}
        onSplitApproved={(draftId) => {
          setDrafts((prev) => {
            const next = prev.filter((d) => d.draft_id !== draftId);
            if (prev.length > 0 && next.length === 0) setCelebrateInboxZero((c) => c + 1);
            return next;
          });
          triggerRefresh();
        }}
        showToast={showToast}
      />
    </div>
  );
}