import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { getGoalVisual, getToneClasses } from '../lib/stitchHelpers';
import type { GoalMilestoneSummary, GoalRecord, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import {
  DottedJourneyIllustration,
  MatIcon,
  SavingsJarIllustration,
  SectionHeaderBadge,
} from '../components/ui/StitchGraphics';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { MicroCelebrationBurst } from '../components/ui/MicroCelebration';
import {
  EASE_PREMIUM,
  SPRING_SNAPPY,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import {
  AnimatedCounter,
  LetterWaveText,
  MarkerHighlight,
  MaskedSlideUpText,
} from '../components/ui/TextEffects';

/**
 * Gate U-12 / Stitch 1:1:
 * Kartu Target Tabungan Bersama TIDAK menampilkan proyeksi tanggal selesai pada kartu.
 */
export default function GoalsPage() {
  const { user, refreshTick, openQuickEntry, triggerRefresh, showToast } = useApp();
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [milestonesByGoal, setMilestonesByGoal] = useState<Record<string, GoalMilestoneSummary>>({});
  const [loading, setLoading] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GoalRecord | null>(null);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [defaultWalletId, setDefaultWalletId] = useState('');
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<GoalRecord | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const load = async () => {
    const cachedGoals = getCachedGas<{ goals: GoalRecord[] }>('goal.list');
    const cachedWallets = getCachedGas<{ wallets: WalletRecord[] }>('wallet.list');
    if (cachedWallets?.wallets) setWallets(cachedWallets.wallets);
    if (cachedGoals?.goals) {
      setGoals(cachedGoals.goals);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const cachedMs = getCachedGas<{ summaries: GoalMilestoneSummary[] }>('milestone.list');
    if (cachedMs?.summaries) {
      const m: Record<string, GoalMilestoneSummary> = {};
      for (const item of cachedMs.summaries) m[item.goal_id] = item;
      setMilestonesByGoal(m);
    }

    const [gRes, wRes, mRes] = await Promise.all([
      callGas<{ goals: GoalRecord[] }>('goal.list'),
      callGas<{ wallets: WalletRecord[] }>('wallet.list'),
      callGas<{ summaries: GoalMilestoneSummary[] }>('milestone.list'),
    ]);
    setLoading(false);
    if (isGasSuccess(gRes) && gRes.data) setGoals(gRes.data.goals);
    if (isGasSuccess(wRes) && wRes.data) setWallets(wRes.data.wallets);
    if (isGasSuccess(mRes) && mRes.data?.summaries) {
      const m: Record<string, GoalMilestoneSummary> = {};
      for (const item of mRes.data.summaries) m[item.goal_id] = item;
      setMilestonesByGoal(m);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setTargetAmount('');
    setDefaultWalletId(wallets[0]?.wallet_id || '');
    setModalOpen(true);
  };

  const openEdit = (g: GoalRecord) => {
    setEditing(g);
    setTitle(g.title);
    setTargetAmount(String(g.target_amount));
    setDefaultWalletId(g.default_wallet_id || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numTarget = Math.round(Number(targetAmount.replace(/\D/g, '') || 0));
    if (!title.trim() || numTarget <= 0) return;

    setSaving(true);
    const res = editing
      ? await callGas('goal.update_meta', {
          goal_id: editing.goal_id,
          title: title.trim(),
          target_amount: numTarget,
        })
      : await callGas('goal.create', {
          title: title.trim(),
          target_amount: numTarget,
          default_wallet_id: defaultWalletId || null,
        });
    setSaving(false);

    if (isGasSuccess(res)) {
      showToast(editing ? 'Target tabungan diperbarui.' : 'Target tabungan baru dibuat.', 'success');
      setModalOpen(false);
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan target.', 'error');
    }
  };

  const handleConfirmArchive = async (pin: string) => {
    if (!archiveTarget) return;
    setPinBusy(true);
    setPinError(null);
    const res = await callGas('goal.archive', { goal_id: archiveTarget.goal_id }, { pin });
    setPinBusy(false);
    if (isGasSuccess(res)) {
      showToast('Target tabungan diarsipkan.', 'success');
      setArchiveTarget(null);
      setSelectedIdx(0);
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  const safeIdx = goals.length > 0 ? selectedIdx % goals.length : 0;

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      {/* Stitch Editorial Header */}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3">
          <SectionHeaderBadge icon="savings" tone="lavender" size={22} className="mt-0.5 hidden sm:inline-flex" />
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Rencana Kita
            </span>
            <h1 className="text-[28px] font-bold leading-[36px] tracking-tight text-ink">
              <MaskedSlideUpText>Target Tabungan</MaskedSlideUpText>{' '}
              <MarkerHighlight tone="lavender">Bersama</MarkerHighlight>
            </h1>
            <p className="text-xs text-muted sm:text-sm">
              Pelan-pelan <LetterWaveText text="pasti sampai" className="font-semibold text-ink" staggerMs={30} />, bersama.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on hover:opacity-95"
        >
          <MatIcon name="add" size={18} />
          <span>Tambah Target</span>
        </button>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="card-surface h-72 animate-pulse rounded-2xl bg-elevated/60 lg:col-span-7" />
          <div className="card-surface h-72 animate-pulse rounded-2xl bg-elevated/60 lg:col-span-5" />
        </div>
      ) : goals.length === 0 ? (
        <div className="card-surface flex flex-col items-center justify-center gap-3 rounded-2xl py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <MatIcon name="savings" size={24} />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">
              Mulai target tabungan pertama bersama pasangan
            </p>
            <p className="mt-1 text-xs text-muted">
              Misalnya Dana Darurat Keluarga, Pendidikan, atau Liburan.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on"
          >
            <MatIcon name="add" size={18} />
            <span>Tambah Target Pertama</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Physics-Driven Swipeable 3-Layer Goal Stack (7 cols) */}
          <div className="lg:col-span-7">
            <SwipeableCardStack
              items={goals}
              activeIndex={safeIdx}
              onIndexChange={setSelectedIdx}
              getKey={(g) => g.goal_id}
              layerThemes={['lavender', 'peach', 'sage']}
              minHeightClass="min-h-[320px]"
              ariaLabel="Tumpukan kartu target tabungan bersama"
              leftCueLabel="Target Berikutnya"
              rightCueLabel="Target Sebelumnya"
              leftCueIcon="arrow_forward"
              rightCueIcon="arrow_back"
              testId="goals-card-stack"
              renderCard={(goal, idx, { goNext, goPrev }) => {
                const pct =
                  goal.target_amount > 0
                    ? Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100))
                    : 0;
                const rem = Math.max(0, goal.target_amount - goal.current_amount);
                const wName =
                  wallets.find((w) => w.wallet_id === goal.default_wallet_id)?.name || 'Dompet Bersama';
                const visual = getGoalVisual(goal.title, idx);
                const milestones =
                  milestonesByGoal[goal.goal_id]?.milestones ||
                  [25, 50, 75, 100].map((tp) => ({
                    milestone_id: `${goal.goal_id}_${tp}`,
                    goal_id: goal.goal_id,
                    title: `${tp}%`,
                    target_percent: tp,
                    achieved_at: pct >= tp ? goal.updated_at : null,
                    badge_key: tp === 100 ? 'trophy' : 'award',
                  }));

                return (
                  <article className="relative flex h-full min-h-[320px] flex-col justify-between gap-4 overflow-hidden p-5 sm:p-6">
                    <MicroCelebrationBurst triggerKey={pct >= 100 || goal.status === 'COMPLETED' ? idx + 1 : 0} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-pastel-lavender-ink shadow-sm">
                          <MatIcon name={visual.icon} size={20} />
                        </span>
                        <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-semibold text-ink">
                          {goal.status === 'COMPLETED' ? 'Tercapai' : 'Aktif · Bersama'}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-pastel-lavender-ink">
                        Dompet: {wName}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1">
                      <h2 className="text-lg font-semibold text-ink sm:text-[22px] sm:leading-7">
                        {goal.title}
                      </h2>
                      <p className="text-xs text-muted tabular-nums">
                        <MoneyText amount={goal.current_amount} /> dari{' '}
                        <MoneyText amount={goal.target_amount} />
                      </p>
                    </div>

                    {/* Percentage + Dotted Journey Path Illustration (Gate U-12: no projected completion dates) */}
                    <div className="flex items-end justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="text-[28px] font-bold leading-[36px] text-ink tabular-nums sm:text-[40px] sm:leading-[48px]">
                          <AnimatedCounter value={pct} suffix="%" />
                        </span>
                        <span className="text-xs font-semibold text-muted tabular-nums">
                          Sisa <MoneyText amount={rem} />
                        </span>
                      </div>

                      <div className="flex flex-col items-end gap-1" aria-hidden="true">
                        <DottedJourneyIllustration width={96} height={42} />
                        <span className="text-[11px] font-medium text-pastel-lavender-ink">
                          Pelan-pelan sampai
                        </span>
                      </div>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface/80">
                      <motion.div
                        className="h-full rounded-full bg-pastel-lavender-ink"
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.55, ease: EASE_PREMIUM }}
                      />
                    </div>

                    {/* Milestone Quest Chips (25/50/75/100%) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {milestones.map((ms) => {
                        const done = Boolean(ms.achieved_at) || pct >= ms.target_percent;
                        return (
                          <span
                            key={ms.milestone_id}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                              done
                                ? 'border border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink'
                                : 'bg-surface/80 text-muted'
                            }`}
                          >
                            <MatIcon
                              name={ms.target_percent === 100 ? 'emoji_events' : 'military_tech'}
                              size={13}
                            />
                            <span>{ms.target_percent}%</span>
                          </span>
                        );
                      })}
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 pt-2"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: goal.goal_id })
                          }
                          className="tactile min-h-[44px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on hover:opacity-95"
                        >
                          + Tabung
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openQuickEntry({ txType: 'GOAL_WITHDRAWAL', goalId: goal.goal_id })
                          }
                          className="tactile min-h-[44px] rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
                        >
                          Tarik
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(goal)}
                          className="tactile min-h-[44px] rounded-xl px-3 text-xs font-semibold text-muted hover:text-ink"
                        >
                          Edit
                        </button>
                        {user?.role === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPinError(null);
                              setArchiveTarget(goal);
                            }}
                            aria-label={`Arsipkan target ${goal.title}`}
                            className="tactile inline-flex min-h-[44px] items-center justify-center rounded-xl px-2.5 text-muted hover:bg-pastel-blush hover:text-pastel-blush-ink"
                          >
                            <MatIcon name="archive" size={18} />
                          </button>
                        )}
                      </div>

                      {goals.length > 1 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={goPrev}
                            aria-label="Target sebelumnya"
                            className="tactile flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm"
                          >
                            <MatIcon name="chevron_left" size={18} />
                          </button>
                          <span className="px-1 text-xs font-semibold text-ink tabular-nums">
                            {idx + 1} / {goals.length}
                          </span>
                          <button
                            type="button"
                            onClick={goNext}
                            aria-label="Target berikutnya"
                            className="tactile flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm"
                          >
                            <MatIcon name="chevron_right" size={18} />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              }}
            />
          </div>

          {/* Quick-Select Daftar Target List (5 cols) */}
          <div className="card-surface flex flex-col justify-between gap-3 rounded-2xl p-5 sm:p-6 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SavingsJarIllustration width={36} height={32} />
                <h2 className="text-base font-semibold text-ink">Daftar Target ({goals.length})</h2>
              </div>
              <span className="text-[11px] font-medium text-muted">Ketuk untuk pilih</span>
            </div>

            <StaggerContainer className="flex flex-1 flex-col gap-2">
              {goals.map((g, idx) => {
                const pct =
                  g.target_amount > 0
                    ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                    : 0;
                const vis = getGoalVisual(g.title, idx);
                const wName =
                  wallets.find((w) => w.wallet_id === g.default_wallet_id)?.name || 'Dompet Bersama';
                const selected = idx === safeIdx;

                return (
                  <StaggerItem key={g.goal_id} interactive>
                    <button
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`tactile flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                        selected
                          ? 'border-pastel-lavender-line bg-pastel-lavender/70'
                          : 'border-line bg-canvas hover:bg-elevated/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            selected
                              ? 'bg-surface text-pastel-lavender-ink shadow-sm'
                              : getToneClasses(vis.tone)
                          }`}
                        >
                          <MatIcon name={vis.icon} size={18} />
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold text-ink">{g.title}</span>
                          <span className="truncate text-xs text-muted tabular-nums">
                            {wName} · <MoneyText amount={g.current_amount} />
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-base font-semibold tabular-nums ${
                          selected
                            ? 'text-pastel-lavender-ink'
                            : pct >= 70
                            ? 'text-pastel-sage-ink'
                            : 'text-muted'
                        }`}
                      >
                        {pct}%
                      </span>
                    </button>
                  </StaggerItem>
                );
              })}
            </StaggerContainer>
          </div>
        </section>
      )}

      {/* Create/Edit Goal Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            key="goal-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              key="goal-modal-card"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className="card-surface w-full max-w-md rounded-2xl p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-base font-bold text-ink">
                {editing ? 'Edit Target Tabungan' : 'Tambah Target Tabungan'}
              </h2>
              <form onSubmit={handleSave} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="goal-title" className="mb-1 block text-xs font-semibold text-muted">
                    Nama Target
                  </label>
                  <input
                    id="goal-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Mis. Dana Darurat Keluarga"
                    className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="goal-target" className="mb-1 block text-xs font-semibold text-muted">
                    Nominal Target (IDR)
                  </label>
                  <input
                    id="goal-target"
                    type="text"
                    inputMode="numeric"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="25000000"
                    className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink tabular-nums"
                    required
                  />
                </div>

                {!editing && (
                  <div>
                    <label htmlFor="goal-wal" className="mb-1 block text-xs font-semibold text-muted">
                      Dompet Sumber Utama (Opsional)
                    </label>
                    <select
                      id="goal-wal"
                      value={defaultWalletId}
                      onChange={(e) => setDefaultWalletId(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
                    >
                      <option value="">— Pilih nanti —</option>
                      {wallets.map((w) => (
                        <option key={w.wallet_id} value={w.wallet_id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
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
        )}
      </AnimatePresence>

      <PinStepUpModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Target Tabungan"
        impactSummary={
          archiveTarget
            ? `Target "${archiveTarget.title}" akan diarsipkan dari daftar aktif.`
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
