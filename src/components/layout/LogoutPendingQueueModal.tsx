import { ModalPortal } from '../ui/ModalPortal';
import { MatIcon } from '../ui/StitchGraphics';

interface LogoutPendingQueueModalProps {
  open: boolean;
  pendingCount: number;
  isOnline: boolean;
  flushing: boolean;
  onCancel: () => void;
  onFlushFirst: () => void;
  onConfirmLogout: () => void;
}

/**
 * Peringatan ramah sebelum keluar (logout) jika akun masih memiliki transaksi di antrean offline.
 */
export function LogoutPendingQueueModal({
  open,
  pendingCount,
  isOnline,
  flushing,
  onCancel,
  onFlushFirst,
  onConfirmLogout,
}: LogoutPendingQueueModalProps) {
  if (!open) return null;

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-pending-queue-title"
      data-testid="logout-pending-queue-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-[2px] sm:p-6"
      onClick={() => {
        if (!flushing) onCancel();
      }}
    >
      <div
        className="card-surface w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-butter text-pastel-butter-ink">
            <MatIcon name="cloud_off" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="logout-pending-queue-title" className="text-base font-bold text-ink">
              Masih ada {pendingCount} transaksi di antrean offline
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Catatan ini belum terkirim ke server. Jika kamu keluar sekarang, transaksi tetap tersimpan
              aman di perangkat khusus untuk akun ini dan tidak akan dikirim oleh akun lain — tetapi baru
              tersinkron setelah kamu masuk kembali.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={flushing}
            onClick={onCancel}
            className="tactile min-h-[42px] rounded-xl border border-line bg-canvas px-4 text-xs font-semibold text-ink hover:bg-elevated disabled:opacity-50"
          >
            Batal
          </button>
          {isOnline && (
            <button
              type="button"
              disabled={flushing}
              onClick={onFlushFirst}
              className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on hover:opacity-95 disabled:opacity-50"
            >
              <MatIcon name="sync" size={16} />
              <span>{flushing ? 'Mengirim...' : 'Kirim Dulu Sekarang'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={flushing}
            onClick={onConfirmLogout}
            className="tactile min-h-[42px] rounded-xl border border-expense/35 bg-expense-soft/75 px-4 text-xs font-semibold text-expense hover:bg-expense-soft disabled:opacity-50"
          >
            Tetap Keluar
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
