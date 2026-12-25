import { useCallback, useEffect, useState } from 'react';
import { formatDateTimeId, formatIdr } from '../../lib/format';
import {
  SYIAR_STATUS_META,
  canUserRequestSyiarPayout,
  fetchFamilySyiarPayoutEvents,
  fetchSyiarPayoutSettings,
  requestSyiarPayout,
  type SyiarPayoutEventRecord,
  type SyiarPayoutSettings,
} from '../../lib/syiarPayout';
import { MatIcon } from '../ui/StitchGraphics';

interface SyiarPayoutPanelProps {
  familyId: string;
  isSandbox: boolean;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SyiarPayoutPanel({ familyId, isSandbox, showToast }: SyiarPayoutPanelProps) {
  const [settings, setSettings] = useState<SyiarPayoutSettings | null>(null);
  const [events, setEvents] = useState<SyiarPayoutEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [channel, setChannel] = useState('BCA');
  const [destination, setDestination] = useState('');
  const [accountName, setAccountName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [st, ev] = await Promise.all([
      fetchSyiarPayoutSettings(isSandbox),
      fetchFamilySyiarPayoutEvents(familyId, isSandbox),
    ]);
    setSettings(st);
    setEvents(ev);
    setLoading(false);
  }, [familyId, isSandbox]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmitClaim = async (e: React.FormEvent, eventId: string) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const res = await requestSyiarPayout({
      eventId,
      channel,
      destination,
      accountName,
      notes,
      isSandbox,
    });
    setSubmitting(false);
    showToast(res.message, res.ok ? 'success' : 'error');
    if (res.ok) {
      setClaimingId(null);
      setDestination('');
      setAccountName('');
      setNotes('');
      await load();
    }
  };

  if (loading) {
    return <div className="mt-4 h-16 animate-pulse rounded-2xl bg-elevated/60" />;
  }

  const manualActive = Boolean(settings?.manual_payout_enabled);

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-line/80 bg-canvas/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MatIcon name="payments" size={18} className="text-accent" />
          <h4 className="text-xs font-bold text-ink">Status &amp; Klaim Pencairan Apresiasi Syiar (Rp35.000)</h4>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            manualActive
              ? 'bg-pastel-sage text-pastel-sage-ink'
              : 'bg-pastel-butter text-pastel-butter-ink'
          }`}
        >
          {manualActive ? 'Pencairan Manual Aktif' : 'Pencairan Manual Belum Dibuka'}
        </span>
      </div>

      {/* Pesan jujur jika pencairan manual belum diaktifkan pengelola */}
      {!manualActive && (
        <div className="flex items-start gap-2 rounded-xl border border-pastel-butter-line bg-pastel-butter/40 px-3 py-2.5 text-[11px] leading-relaxed text-pastel-butter-ink">
          <MatIcon name="info" size={16} className="mt-0.5 shrink-0" />
          <span>
            {settings?.status_note ||
              'Pencairan manual apresiasi Syiar belum dibuka oleh pengelola. Saldo apresiasi Anda tetap tercatat rapi dan aman tanpa hangus.'}
          </span>
        </div>
      )}

      {events.length === 0 ? (
        <p className="text-[11px] text-muted">
          Belum ada apresiasi Lifetime (Rp35.000) yang tercatat. Saat keluarga yang Anda ajak mengaktifkan
          Sakuruma Serumah Lifetime, daftar klaim otomatis muncul di sini.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {events.map((ev) => {
            const meta = SYIAR_STATUS_META[ev.reward_status] || SYIAR_STATUS_META.PENDING;
            const canClaim = canUserRequestSyiarPayout(ev.reward_status, manualActive);
            const isOpen = claimingId === ev.id;

            return (
              <li
                key={ev.id}
                className="rounded-xl border border-line bg-surface p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold tabular-nums text-ink">
                        {formatIdr(ev.reward_amount_idr)}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.toneClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Kode {ev.referral_code} · Tercatat {formatDateTimeId(ev.created_at)}
                    </p>
                    {ev.payout_destination ? (
                      <p className="mt-0.5 text-[11px] text-ink">
                        Tujuan: <strong>{ev.payout_channel}</strong> · {ev.payout_destination} (a.n.{' '}
                        {ev.payout_account_name})
                      </p>
                    ) : ev.has_hidden_payout_account ? (
                      <p className="mt-0.5 text-[11px] text-muted">
                        Data rekening tujuan tersimpan terpisah dan hanya ditampilkan kepada pemohon dan pengelola.
                      </p>
                    ) : null}
                    {ev.reward_status === 'REJECTED' && ev.payout_reject_reason && (
                      <p className="mt-1 rounded-lg bg-expense-soft px-2.5 py-1 text-[11px] font-medium text-expense">
                        Catatan verifikasi: {ev.payout_reject_reason}
                      </p>
                    )}
                  </div>

                  {canClaim && !isOpen && (
                    <button
                      type="button"
                      onClick={() => setClaimingId(ev.id)}
                      className="tactile inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3.5 text-[11px] font-semibold text-accent-on"
                    >
                      <MatIcon name="send" size={14} />
                      <span>{ev.reward_status === 'REJECTED' ? 'Ajukan Ulang' : 'Ajukan Pencairan'}</span>
                    </button>
                  )}
                </div>

                {isOpen && (
                  <form
                    onSubmit={(e) => void handleSubmitClaim(e, ev.id)}
                    className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-line/80 bg-canvas p-3 sm:grid-cols-3"
                  >
                    <select
                      value={channel}
                      onChange={(e) => setChannel(e.target.value)}
                      aria-label="Bank atau e-wallet"
                      className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="BCA">Bank BCA</option>
                      <option value="BSI">Bank BSI</option>
                      <option value="Mandiri">Bank Mandiri</option>
                      <option value="BRI">Bank BRI</option>
                      <option value="BNI">Bank BNI</option>
                      <option value="SeaBank">SeaBank</option>
                      <option value="GoPay">GoPay</option>
                      <option value="DANA">DANA</option>
                      <option value="OVO">OVO</option>
                    </select>
                    <input
                      type="text"
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="No. rekening / nomor HP"
                      className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                      required
                    />
                    <input
                      type="text"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      placeholder="Nama pemilik rekening"
                      className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                      required
                    />
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Catatan singkat (opsional)"
                      className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink sm:col-span-2"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setClaimingId(null)}
                        className="h-9 rounded-lg px-3 text-[11px] font-semibold text-muted hover:text-ink"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="tactile h-9 rounded-lg bg-accent px-3.5 text-[11px] font-semibold text-accent-on disabled:opacity-50"
                      >
                        {submitting ? 'Mengirim...' : 'Kirim Klaim'}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
