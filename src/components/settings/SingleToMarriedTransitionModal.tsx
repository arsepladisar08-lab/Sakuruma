import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useState } from 'react';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { LIFE_PHASE_OPTIONS, type LifePhase } from '../../lib/journeyStore';
import {
  buildSingleToMarriedPreservationPlan,
  type SingleToMarriedPreservationPlan,
} from '../../lib/lifePhaseTransition';
import type { WalletRecord } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';

interface SingleToMarriedTransitionModalProps {
  open: boolean;
  targetPhase: LifePhase | null;
  currentUserId?: string;
  storageMode?: string;
  onCancel: () => void;
  onConfirm: (plan: SingleToMarriedPreservationPlan) => Promise<void>;
}

/**
 * TAHAP 10.2 — Dialog transisi hangat saat berpindah dari fase Mandiri (SINGLE)
 * ke fase Menikah / Keluarga: memastikan seluruh riwayat lama tetap utuh & pribadi (PERSONAL).
 */
export function SingleToMarriedTransitionModal({
  open,
  targetPhase,
  currentUserId,
  storageMode,
  onCancel,
  onConfirm,
}: SingleToMarriedTransitionModalProps) {
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [plan, setPlan] = useState<SingleToMarriedPreservationPlan | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingWallets(true);
    void callGas<{ wallets: WalletRecord[] }>('wallet.list', {})
      .then((res) => {
        if (!active) return;
        const wallets = isGasSuccess(res) && res.data?.wallets ? res.data.wallets : [];
        setPlan(buildSingleToMarriedPreservationPlan(wallets, currentUserId));
      })
      .finally(() => {
        if (active) setLoadingWallets(false);
      });
    return () => {
      active = false;
    };
  }, [open, currentUserId]);

  if (!open || !targetPhase) return null;

  const targetMeta = LIFE_PHASE_OPTIONS.find((o) => o.id === targetPhase);

  const handleConfirm = async () => {
    if (!plan || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(plan);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="married-transition-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-xs sm:p-6"
      onClick={onCancel}
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-pastel-blush text-pastel-blush-ink">
              <MatIcon name="favorite" size={22} />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                Selamat Menempuh Babak Baru
              </p>
              <h3 id="married-transition-title" className="text-lg font-bold tracking-tight text-ink">
                Pindah ke {targetMeta?.title || 'Mode Serumah'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-muted">
          <div className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/45 p-3.5 text-ink">
            <div className="flex items-center gap-2 text-xs font-bold text-pastel-sage-ink">
              <MatIcon name="verified_user" size={16} />
              <span>Riwayat Lamamu Tetap Utuh &amp; Pribadi</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink/85">
              {loadingWallets
                ? 'Memeriksa daftar dompet lamamu...'
                : plan?.summaryText ||
                  'Semua transaksi, target, dan dompet sebelum menikah tetap tersimpan utuh sebagai Pribadi (PERSONAL).'}
            </p>
          </div>

          <ul className="space-y-2 rounded-2xl border border-line bg-canvas/80 p-3.5 text-xs text-ink/90">
            <li className="flex items-start gap-2">
              <MatIcon name="check_circle" size={16} className="mt-0.5 shrink-0 text-income" />
              <span>
                Tidak ada transaksi atau target lama yang dihapus atau digabung otomatis.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MatIcon name="lock" size={16} className="mt-0.5 shrink-0 text-accent" />
              <span>
                Dompet lama ditandai <strong>Pribadi (PERSONAL)</strong> — pasangan hanya melihat
                dompet baru atau dompet yang secara sadar kamu ubah ke <strong>Bersama</strong> atau{' '}
                <strong>Transparan</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MatIcon name="diversity_3" size={16} className="mt-0.5 shrink-0 text-pastel-sky-ink" />
              <span>
                Menu <strong>Berdua</strong> (Money Date &amp; Galeri) dan <strong>Keluarga</strong>{' '}
                akan langsung terbuka untuk kalian.
              </span>
            </li>
          </ul>

          {storageMode === 'BYO_OAUTH_DRIVE' && (
            <p className="rounded-xl border border-pastel-butter-line bg-pastel-butter/50 px-3 py-2 text-[11px] text-pastel-butter-ink">
              Catatan jujur: pada mode Google Sheets, pemilik akun Google Drive tetap dapat membuka
              file Spreadsheet secara langsung di luar aplikasi.
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="h-10 rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
          >
            Nanti Dulu
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={loadingWallets || submitting || !plan}
            className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on disabled:opacity-50"
          >
            <MatIcon name="favorite" size={16} />
            <span>{submitting ? 'Menyiapkan babak baru...' : 'Lanjutkan & Jaga Privasi Riwayat Lama'}</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
