/**
 * Sakuruma TAHAP 3.2 — Antrean Transaksi Offline-First
 * - Menyimpan transaksi yang gagal terkirim karena sinyal putus di localStorage.
 * - WAJIB menggunakan kembali `idempotencyKey` yang sudah ada (tanpa membuat `client_tx_id` baru)
 *   sehingga saat sinyal kembali, server (Supabase / Google Sheets / GAS) menjamin nol duplikat
 *   via IDEMPOTENT_REPLAY.
 */

import type { GasResponseEnvelope } from '../types/contract.ts';
import { newIdempotencyKey } from './format.ts';

export const OFFLINE_TX_QUEUE_STORAGE_KEY = 'sakuruma_offline_tx_queue_v1';

export interface OfflineQueuedTransaction {
  idempotencyKey: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  status: 'PENDING' | 'FAILED';
  lastError: string | null;
}

export interface OfflineFlushSummary {
  sent: number;
  replayed: number;
  stillPending: number;
  failedPermanent: number;
}

type QueueListener = () => void;
const listeners = new Set<QueueListener>();

function emitQueueChange(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Abaikan error listener UI
    }
  }
}

export function subscribeOfflineTxQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readOfflineTxQueue(): OfflineQueuedTransaction[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OFFLINE_TX_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueuedTransaction =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as OfflineQueuedTransaction).idempotencyKey === 'string' &&
        Boolean((item as OfflineQueuedTransaction).idempotencyKey.trim()) &&
        typeof (item as OfflineQueuedTransaction).payload === 'object' &&
        (item as OfflineQueuedTransaction).payload !== null
    );
  } catch {
    return [];
  }
}

function writeOfflineTxQueue(items: OfflineQueuedTransaction[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (items.length === 0) {
      localStorage.removeItem(OFFLINE_TX_QUEUE_STORAGE_KEY);
    } else {
      localStorage.setItem(OFFLINE_TX_QUEUE_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan jika penyimpanan browser terbatas
  }
  emitQueueChange();
}

export function clearOfflineTxQueue(): void {
  writeOfflineTxQueue([]);
}

/**
 * Menambahkan transaksi ke antrean offline dengan mempertahankan `idempotencyKey` yang ada.
 * Jika item dengan `idempotencyKey` yang sama sudah ada di antrean, tidak diduplikasi.
 */
export function enqueueOfflineTransaction(input: {
  idempotencyKey?: string | null;
  payload: Record<string, unknown>;
  lastError?: string | null;
}): OfflineQueuedTransaction {
  const key =
    input.idempotencyKey && input.idempotencyKey.trim().length > 0
      ? input.idempotencyKey.trim()
      : newIdempotencyKey();

  const queue = readOfflineTxQueue();
  const existingIdx = queue.findIndex((item) => item.idempotencyKey === key);
  if (existingIdx >= 0) {
    const updated: OfflineQueuedTransaction = {
      ...queue[existingIdx],
      status: 'PENDING',
      lastError: input.lastError ?? queue[existingIdx].lastError,
    };
    queue[existingIdx] = updated;
    writeOfflineTxQueue(queue);
    return updated;
  }

  const item: OfflineQueuedTransaction = {
    idempotencyKey: key,
    payload: { ...input.payload },
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: 'PENDING',
    lastError: input.lastError ?? null,
  };
  queue.push(item);
  writeOfflineTxQueue(queue);
  return item;
}

export function removeOfflineQueuedTransaction(idempotencyKey: string): void {
  const next = readOfflineTxQueue().filter((item) => item.idempotencyKey !== idempotencyKey);
  writeOfflineTxQueue(next);
}

/**
 * Mendeteksi apakah kegagalan disebabkan oleh koneksi/sinyal putus atau timeout.
 */
export function isTransientNetworkFailure(resOrError: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!resOrError) return false;

  if (typeof resOrError === 'object') {
    const rec = resOrError as { code?: unknown; message?: unknown; name?: unknown };
    const code = String(rec.code || '').toUpperCase();
    if (
      code === 'ERR_NETWORK' ||
      code === 'ERR_TIMEOUT' ||
      code === 'ERR_LOCK_TIMEOUT' ||
      code === 'ERR_OFFLINE'
    ) {
      return true;
    }
    const name = String(rec.name || '');
    if (name === 'AbortError' || name === 'TypeError') {
      const msg = String(rec.message || '');
      if (/fetch|network|offline|timeout|failed to fetch|load failed/i.test(msg) || name === 'AbortError') {
        return true;
      }
    }
    const msg = String(rec.message || '');
    if (
      /failed to fetch|networkerror|network request failed|jaringan|tidak ada koneksi|offline|timeout|waktu tunggu|terputus/i.test(
        msg
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Mengirim ulang seluruh transaksi `PENDING` di antrean offline secara berurutan (FIFO)
 * memakai `idempotencyKey` asli setiap item.
 */
export async function flushOfflineTxQueue(
  sender: (
    payload: Record<string, unknown>,
    idempotencyKey: string
  ) => Promise<GasResponseEnvelope<unknown>>
): Promise<OfflineFlushSummary> {
  const queue = readOfflineTxQueue();
  if (queue.length === 0) {
    return { sent: 0, replayed: 0, stillPending: 0, failedPermanent: 0 };
  }

  let sent = 0;
  let replayed = 0;
  let stillPending = 0;
  let failedPermanent = 0;
  const remaining: OfflineQueuedTransaction[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (item.status === 'FAILED') {
      remaining.push(item);
      failedPermanent += 1;
      continue;
    }

    try {
      const res = await sender(item.payload, item.idempotencyKey);
      if (res.status === 'success' && (res.code === 'OK' || res.code === 'IDEMPOTENT_REPLAY')) {
        if (res.code === 'IDEMPOTENT_REPLAY') replayed += 1;
        else sent += 1;
        continue;
      }

      if (isTransientNetworkFailure(res)) {
        // Sinyal masih putus: simpan item ini dan seluruh sisa antrean tanpa mencoba lagi
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          status: 'PENDING',
          lastError: res.message || 'Menunggu sinyal kembali.',
        });
        stillPending += 1;
        for (let j = i + 1; j < queue.length; j++) {
          remaining.push(queue[j]);
          if (queue[j].status === 'PENDING') stillPending += 1;
          else failedPermanent += 1;
        }
        break;
      }

      // Kegagalan validasi / izin permanen (mis. saldo/dompet tidak valid atau kuota habis)
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        status: 'FAILED',
        lastError: res.message || 'Transaksi ditolak oleh server.',
      });
      failedPermanent += 1;
    } catch (e) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        status: 'PENDING',
        lastError: e instanceof Error ? e.message : 'Koneksi terputus saat mengirim ulang.',
      });
      stillPending += 1;
      for (let j = i + 1; j < queue.length; j++) {
        remaining.push(queue[j]);
        if (queue[j].status === 'PENDING') stillPending += 1;
        else failedPermanent += 1;
      }
      break;
    }
  }

  writeOfflineTxQueue(remaining);
  return { sent, replayed, stillPending, failedPermanent };
}
