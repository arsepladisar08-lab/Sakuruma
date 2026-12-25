import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { flushPendingOfflineTransactions } from '../../lib/gasClient';
import {
  readOfflineTxQueueForUser,
  removeOfflineQueuedTransaction,
  subscribeOfflineTxQueue,
  type OfflineQueuedTransaction,
} from '../../lib/offlineTxQueue';
import { MatIcon } from '../ui/StitchGraphics';

export function OfflineQueueBanner() {
  const { user, showToast, triggerRefresh } = useApp();
  const activeUserId = user?.user_id || null;
  const [items, setItems] = useState<OfflineQueuedTransaction[]>(() =>
    readOfflineTxQueueForUser(activeUserId)
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [flushing, setFlushing] = useState(false);

  const runFlush = useCallback(
    async (silent = false) => {
      if (flushing || !activeUserId) return;
      const pending = readOfflineTxQueueForUser(activeUserId).filter((x) => x.status === 'PENDING');
      if (pending.length === 0) return;
      setFlushing(true);
      try {
        const res = await flushPendingOfflineTransactions(activeUserId);
        const delivered = res.sent + res.replayed;
        if (delivered > 0) {
          triggerRefresh();
          if (!silent) {
            showToast(
              `${delivered} transaksi offline berhasil dikirim tanpa duplikat.`,
              'success'
            );
          }
        } else if (!silent && res.failedPermanent > 0) {
          showToast(
            `${res.failedPermanent} transaksi di antrean perlu dicek ulang sebelum dikirim.`,
            'error'
          );
        }
      } finally {
        setFlushing(false);
      }
    },
    [activeUserId, flushing, showToast, triggerRefresh]
  );

  useEffect(() => {
    setItems(readOfflineTxQueueForUser(activeUserId));
    const unsub = subscribeOfflineTxQueue(() => setItems(readOfflineTxQueueForUser(activeUserId)));
    const onOnline = () => {
      setIsOnline(true);
      void runFlush(true);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [activeUserId, runFlush]);

  const pendingItems = items.filter((i) => i.status === 'PENDING');
  const failedItems = items.filter((i) => i.status === 'FAILED');

  if (items.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
        failedItems.length > 0
          ? 'border-expense/30 bg-expense-soft/60 text-ink'
          : 'border-pastel-butter-line bg-pastel-butter/55 text-ink'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-accent shadow-xs">
          <MatIcon name={isOnline ? 'cloud_upload' : 'cloud_off'} size={18} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-bold text-ink">
            {pendingItems.length > 0
              ? `${pendingItems.length} transaksi menunggu sinyal di antrean offline`
              : `${failedItems.length} transaksi antrean gagal dikirim`}
          </p>
          <p className="text-[11px] leading-relaxed text-muted">
            {!isOnline
              ? 'Perangkat sedang offline. Semua catatan tersimpan aman dengan kunci anti-duplikat dan akan dikirim otomatis saat sinyal kembali.'
              : failedItems.length > 0
              ? failedItems[0].lastError || 'Sebagian transaksi ditolak server. Periksa lalu hapus dari antrean.'
              : 'Koneksi tersedia. Tekan Kirim Sekarang atau tunggu sinkronisasi otomatis.'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {pendingItems.length > 0 && isOnline && (
          <button
            type="button"
            disabled={flushing}
            onClick={() => void runFlush(false)}
            className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-on shadow-xs hover:opacity-95 disabled:opacity-50"
          >
            <MatIcon name="sync" size={16} />
            <span>{flushing ? 'Mengirim...' : 'Kirim Sekarang'}</span>
          </button>
        )}
        {failedItems.length > 0 && (
          <button
            type="button"
            onClick={() => {
              failedItems.forEach((f) => removeOfflineQueuedTransaction(f.idempotencyKey));
              showToast('Item gagal dibersihkan dari antrean offline.', 'info');
            }}
            className="tactile inline-flex min-h-[38px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-muted hover:text-expense"
          >
            <MatIcon name="delete_outline" size={15} />
            <span>Bersihkan Gagal</span>
          </button>
        )}
      </div>
    </div>
  );
}
