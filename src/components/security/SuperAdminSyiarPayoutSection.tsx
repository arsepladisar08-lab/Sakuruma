import { useCallback, useEffect, useState } from 'react';
import { formatDateTimeId, formatIdr } from '../../lib/format';
import {
  SYIAR_STATUS_META,
  adminListSyiarPayoutRequests,
  adminReviewSyiarPayout,
  adminSetSyiarPayoutEnabled,
  canAdminReviewSyiarPayout,
  fetchSyiarPayoutSettings,
  type SyiarPayoutEventRecord,
  type SyiarPayoutSettings,
} from '../../lib/syiarPayout';
import { MatIcon } from '../ui/StitchGraphics';

interface SuperAdminSyiarPayoutSectionProps {
  isSandbox: boolean;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SuperAdminSyiarPayoutSection({
  isSandbox,
  showToast,
}: SuperAdminSyiarPayoutSectionProps) {
  const [settings, setSettings] = useState<SyiarPayoutSettings | null>(null);
  const [rows, setRows] = useState<SyiarPayoutEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectReasonMap, setRejectReasonMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const [st, list] = await Promise.all([
      fetchSyiarPayoutSettings(isSandbox),
      adminListSyiarPayoutRequests(isSandbox),
    ]);
    setSettings(st);
    if (list.ok) {
      setRows(list.rows);
    } else if (list.error) {
      showToast(`Gagal memuat antrean Syiar: ${list.error}`, 'error');
    }
    setLoading(false);
  }, [isSandbox, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleEnabled = async () => {
    if (toggling) return;
    const nextVal = !settings?.manual_payout_enabled;
    setToggling(true);
    const res = await adminSetSyiarPayoutEnabled(nextVal, '', isSandbox);
    setToggling(false);
    if (res.ok && res.settings) {
      setSettings(res.settings);
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  const handleReview = async (eventId: string, decision: 'PAID' | 'REJECTED') => {
    if (busyId) return;
    setBusyId(eventId);
    const res = await adminReviewSyiarPayout({
      eventId,
      decision,
      notes: rejectReasonMap[eventId] || '',
      isSandbox,
    });
    setBusyId(null);
    showToast(res.message, res.ok ? 'success' : 'error');
    if (res.ok) {
      await load();
    }
  };

  const manualActive = Boolean(settings?.manual_payout_enabled);
  const requestedCount = rows.filter((r) => r.reward_status === 'REQUESTED').length;

  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Super Admin · Verifikasi Apresiasi Syiar
          </p>
          <h3 className="mt-0.5 text-base font-bold text-ink">
            Antrean Pencairan Syiar (Rp35.000)
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Aktifkan sakelar hanya jika operasional transfer manual sudah siap, agar pengguna tidak
            digantung pada status PENDING.
          </p>
        </div>

        <button
          type="button"
          disabled={toggling || loading}
          onClick={() => void handleToggleEnabled()}
          className={`tactile inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors disabled:opacity-50 ${
            manualActive
              ? 'bg-pastel-sage text-pastel-sage-ink'
              : 'border border-line bg-canvas text-ink hover:border-accent'
          }`}
        >
          <MatIcon name={manualActive ? 'toggle_on' : 'toggle_off'} size={18} />
          <span>
            {toggling
              ? 'Menyimpan...'
              : manualActive
              ? 'Pencairan Manual: AKTIF'
              : 'Pencairan Manual: NONAKTIF'}
          </span>
        </button>
      </div>

      {requestedCount > 0 && (
        <p className="mt-3 rounded-xl bg-pastel-sky/45 px-3 py-2 text-xs font-semibold text-pastel-sky-ink">
          {requestedCount} pengajuan pencairan menunggu verifikasi transfer.
        </p>
      )}

      {loading ? (
        <div className="mt-3 h-20 animate-pulse rounded-2xl bg-elevated/60" />
      ) : rows.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line py-5 text-center text-xs text-muted">
          Belum ada apresiasi Syiar bernominal untuk diverifikasi.
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.slice(0, 50).map((row) => {
            const meta = SYIAR_STATUS_META[row.reward_status] || SYIAR_STATUS_META.PENDING;
            const reviewable = canAdminReviewSyiarPayout(row.reward_status);
            return (
              <li
                key={row.id}
                className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-canvas/60 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink">
                        {row.referrer_family_name || 'Keluarga Sakuruma'}
                      </span>
                      <span className="font-bold tabular-nums text-accent">
                        {formatIdr(row.reward_amount_idr)}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.toneClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Kode {row.referral_code} ·{' '}
                      {row.payout_requested_at
                        ? `Diajukan ${formatDateTimeId(row.payout_requested_at)}`
                        : `Tercatat ${formatDateTimeId(row.created_at)}`}
                    </p>
                    {row.payout_destination && (
                      <p className="mt-0.5 text-[11px] text-ink">
                        Transfer ke: <strong>{row.payout_channel}</strong> · {row.payout_destination} (a.n.{' '}
                        {row.payout_account_name})
                      </p>
                    )}
                  </div>

                  {reviewable && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={rejectReasonMap[row.id] || ''}
                        onChange={(e) =>
                          setRejectReasonMap((prev) => ({ ...prev, [row.id]: e.target.value }))
                        }
                        placeholder="Catatan / alasan tolak"
                        className="h-8 w-44 rounded-lg border border-line bg-surface px-2.5 text-[11px] text-ink"
                      />
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void handleReview(row.id, 'PAID')}
                        className="tactile h-8 rounded-lg bg-income px-3 text-[11px] font-semibold text-white disabled:opacity-50"
                      >
                        Tandai Lunas
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void handleReview(row.id, 'REJECTED')}
                        className="tactile h-8 rounded-lg bg-expense-soft px-3 text-[11px] font-semibold text-expense disabled:opacity-50"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
