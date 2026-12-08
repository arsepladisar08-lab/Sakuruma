import React, { useEffect, useState } from 'react';
import { Archive, ArrowDownLeft, ArrowUpRight, Award, CalendarClock, Pencil, Plus, Target, Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import type { GoalMilestoneSummary, GoalRecord, WalletRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';
import { PinStepUpModal } from '../components/security/PinStepUpModal';

/**
 * Gate U-12 / Kontrak Fase 1 MVP:
 * Kartu Target Tabungan Bersama TIDAK menampilkan proyeksi tanggal selesai di MVP.
 */
export default function GoalsPage() {
  const { user, refreshTick, openQuickEntry, triggerRefresh, showToast } = useApp();
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [milestonesByGoal, setMilestonesByGoal] = useState<Record<string, GoalMilestoneSummary>>({});
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GoalRecord | null>(null);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [defaultWalletId, setDefaultWalletId] = useState('');
  const [targetDateHint, setTargetDateHint] = useState('');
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
    load();
  }, [refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setTargetAmount('');
    setDefaultWalletId(wallets[0]?.wallet_id || '');
    setTargetDateHint('');
    setModalOpen(true);
  };

  const openEdit = (g: GoalRecord) => {
    setEditing(g);
    setTitle(g.title);
    setTargetAmount(String(g.target_amount));
    setDefaultWalletId(g.default_wallet_id || '');
    setTargetDateHint(g.target_date_hint || '');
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
          target_date_hint: targetDateHint.trim() || null,
        })
      : await callGas('goal.create', {
          title: title.trim(),
          target_amount: numTarget,
          default_wallet_id: defaultWalletId || null,
          target_date_hint: targetDateHint.trim() || null,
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
      triggerRefresh();
    } else {
      setPinError(res.message || 'PIN tidak valid.');
    }
  };

  const totalCollected = goals.reduce((s, g) => s + g.current_amount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-ink">Target Tabungan Bersama</h1>
          <p className="text-xs text-muted">
            Total terkumpul: <MoneyText amount={totalCollected} className="font-bold text-ink" />
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
        >
          <Plus className="h-4 w-4" /> Tambah Target
        </button>
      </div>

      {loading ? (
        <div className="card-surface h-48 animate-pulse rounded-2xl bg-elevated/60" />
      ) : goals.length === 0 ? (
        <div className="card-surface rounded-2xl py-12 text-center">
          <p className="text-sm font-bold text-ink">Mulai target tabungan pertama bersama pasangan</p>
          <p className="mt-1 text-xs text-muted">Misalnya Dana Darurat Keluarga, Pendidikan, atau Liburan.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const pct =
              g.target_amount > 0
                ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                : 0;
            const walletName = wallets.find((w) => w.wallet_id === g.default_wallet_id)?.name;

            return (
              <div key={g.goal_id} className="card-surface flex flex-col justify-between rounded-2xl p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                        <Target className="h-4 w-4" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-ink">{g.title}</h2>
                        {walletName && <p className="text-[11px] text-muted">Dompet utama: {walletName}</p>}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        g.status === 'COMPLETED'
                          ? 'bg-income-soft text-income'
                          : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {g.status === 'COMPLETED' ? 'Tercapai' : 'Aktif'} ·{' '}
                      <span className="tabular-nums">{pct}%</span>
                    </span>
                  </div>

                  <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-elevated">
                    <div
                      className={`h-full rounded-full ${g.status === 'COMPLETED' ? 'bg-income' : 'bg-accent'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs text-muted">
                    <span>
                      Terkumpul <MoneyText amount={g.current_amount} className="font-bold text-ink" />
                    </span>
                    <span>
                      Target <MoneyText amount={g.target_amount} className="font-bold text-ink" />
                    </span>
                  </div>

                  {/* Fase 3: Savings Milestone Quest (25% / 50% / 75% / 100%) */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {(milestonesByGoal[g.goal_id]?.milestones || [25, 50, 75, 100].map((tp) => ({
                      milestone_id: `${g.goal_id}_${tp}`,
                      goal_id: g.goal_id,
                      title: `${tp}%`,
                      target_percent: tp,
                      achieved_at: pct >= tp ? g.updated_at : null,
                      badge_key: tp === 100 ? 'trophy' : 'award',
                    }))).map((ms) => {
                      const done = Boolean(ms.achieved_at) || pct >= ms.target_percent;
                      return (
                        <span
                          key={ms.milestone_id}
                          title={ms.title}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                            done
                              ? 'bg-income-soft text-income'
                              : 'border border-line bg-canvas text-muted'
                          }`}
                        >
                          {ms.target_percent === 100 ? (
                            <Trophy className="h-3 w-3" />
                          ) : (
                            <Award className="h-3 w-3" />
                          )}
                          {ms.target_percent}%
                        </span>
                      );
                    })}
                  </div>

                  {/* Gerbang U-03 & U-12: Proyeksi tanggal wajib menyertakan label eksplisit estimasi indikatif */}
                  {g.target_date_hint && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
                      <CalendarClock className="h-3.5 w-3.5 text-accent" />
                      <span>
                        Rencana selesai: <strong className="text-ink tabular-nums">{g.target_date_hint}</strong>{' '}
                        <span className="rounded bg-elevated px-1.5 py-0.5 text-[10px] font-semibold">
                          estimasi indikatif
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    onClick={() => openQuickEntry({ txType: 'GOAL_CONTRIBUTION', goalId: g.goal_id })}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-accent-soft px-3 text-xs font-bold text-accent hover:opacity-90"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" /> Tambah Tabungan
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickEntry({ txType: 'GOAL_WITHDRAWAL', goalId: g.goal_id })}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-elevated"
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" /> Tarik
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(g)}
                    aria-label={`Edit target ${g.title}`}
                    className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-line px-2.5 text-muted hover:text-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {user?.role === 'ADMIN' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPinError(null);
                        setArchiveTarget(g);
                      }}
                      aria-label={`Arsipkan target ${g.title}`}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-line px-2.5 text-muted hover:bg-expense-soft hover:text-expense"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="card-surface w-full max-w-md rounded-2xl p-6">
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
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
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
                  placeholder="50000000"
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink tabular-nums sm:text-sm"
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
                    className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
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

              <div>
                <label htmlFor="goal-date-hint" className="mb-1 block text-xs font-semibold text-muted">
                  Rencana Tanggal Selesai (Opsional — estimasi indikatif)
                </label>
                <input
                  id="goal-date-hint"
                  type="date"
                  value={targetDateHint}
                  onChange={(e) => setTargetDateHint(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-line bg-canvas px-3 text-base text-ink sm:text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] rounded-xl border border-line px-4 text-xs font-semibold text-ink"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
