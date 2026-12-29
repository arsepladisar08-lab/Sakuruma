/**
 * Sakuruma TAHAP 3.2 & Audit Fix #1–#2 — Antrean Transaksi Offline-First
 * - Menyimpan transaksi yang gagal terkirim karena sinyal putus di localStorage.
 * - WAJIB menggunakan kembali `idempotencyKey` yang sudah ada (tanpa membuat `client_tx_id` baru)
 *   sehingga saat sinyal kembali, server (Supabase / Google Sheets / GAS) menjamin nol duplikat
 *   via IDEMPOTENT_REPLAY.
 * - [Audit #1] flushOfflineTxQueue selalu membaca ulang antrean terbaru dan hanya mengubah/menghapus
 *   item berdasarkan `idempotencyKey` yang diproses, sehingga item yang masuk saat sinkronisasi
 *   berjalan tidak pernah tertimpa atau hilang.
 * - [Audit #2] Setiap item menyimpan `userId` pemiliknya; sinkronisasi hanya mengirim item milik
 *   akun yang sedang login.
 */

import type { GasResponseEnvelope } from '../types/contract.ts';
import { newIdempotencyKey } from './format.ts';
import { mirrorOfflineQueueToIdb, readOfflineQueueFromIdb } from './offlineIdbStore.ts';

export const OFFLINE_TX_QUEUE_STORAGE_KEY = 'sakuruma_offline_tx_queue_v1';

export type OfflineQueueStatus = 'PENDING' | 'FAILED' | 'CONFLICT';

export interface OfflineQueuedTransaction {
  idempotencyKey: string;
  userId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  status: OfflineQueueStatus;
  lastError: string | null;
}

export interface OfflineFlushSummary {
  sent: number;
  replayed: number;
  stillPending: number;
  failedPermanent: number;
}

export interface FlushOfflineQueueOptions {
  /** Jika diisi, hanya memproses item antrean milik userId ini (isolasi antar akun). */
  userId?: string | null;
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

function normalizeUserId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readOfflineTxQueue(): OfflineQueuedTransaction[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OFFLINE_TX_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as OfflineQueuedTransaction).idempotencyKey === 'string' &&
          Boolean((item as OfflineQueuedTransaction).idempotencyKey.trim()) &&
          typeof (item as OfflineQueuedTransaction).payload === 'object' &&
          (item as OfflineQueuedTransaction).payload !== null
      )
      .map((rawItem) => ({
        idempotencyKey: String(rawItem.idempotencyKey).trim(),
        userId: normalizeUserId(rawItem.userId),
        payload: rawItem.payload as Record<string, unknown>,
        createdAt: typeof rawItem.createdAt === 'string' ? rawItem.createdAt : new Date().toISOString(),
        attempts: Number.isFinite(Number(rawItem.attempts)) ? Math.max(0, Number(rawItem.attempts)) : 0,
        status: rawItem.status === 'FAILED' ? 'FAILED' : rawItem.status === 'CONFLICT' ? 'CONFLICT' : 'PENDING',
        lastError: typeof rawItem.lastError === 'string' ? rawItem.lastError : null,
      }));
  } catch {
    return [];
  }
}

/**
 * Membaca item antrean offline HANYA milik `userId` yang sedang login.
 * Jika `userId` kosong, mengembalikan array kosong agar tidak pernah mencampur akun.
 */
export function readOfflineTxQueueForUser(userId?: string | null): OfflineQueuedTransaction[] {
  const uid = normalizeUserId(userId);
  if (!uid) return [];
  return readOfflineTxQueue().filter((item) => item.userId === uid);
}

/**
 * Menghitung jumlah transaksi PENDING di antrean offline milik `userId` (untuk peringatan logout).
 */
export function countPendingOfflineTxForUser(userId?: string | null): number {
  return readOfflineTxQueueForUser(userId).filter((item) => item.status === 'PENDING').length;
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
  void mirrorOfflineQueueToIdb(items as unknown as Array<{ idempotencyKey: string; [k: string]: unknown }>);
  emitQueueChange();
}

export function clearOfflineTxQueue(): void {
  writeOfflineTxQueue([]);
}

/**
 * Menambahkan transaksi ke antrean offline dengan mempertahankan `idempotencyKey` yang ada
 * dan menandai `userId` pemiliknya.
 * Jika item dengan `idempotencyKey` yang sama sudah ada di antrean, tidak diduplikasi.
 */
export function enqueueOfflineTransaction(input: {
  idempotencyKey?: string | null;
  userId?: string | null;
  payload: Record<string, unknown>;
  lastError?: string | null;
}): OfflineQueuedTransaction {
  const key =
    input.idempotencyKey && input.idempotencyKey.trim().length > 0
      ? input.idempotencyKey.trim()
      : newIdempotencyKey();
  const uid = normalizeUserId(input.userId);

  const queue = readOfflineTxQueue();
  const existingIdx = queue.findIndex((item) => item.idempotencyKey === key);
  if (existingIdx >= 0) {
    const updated: OfflineQueuedTransaction = {
      ...queue[existingIdx],
      userId: queue[existingIdx].userId ?? uid,
      status: 'PENDING',
      lastError: input.lastError ?? queue[existingIdx].lastError,
    };
    queue[existingIdx] = updated;
    writeOfflineTxQueue(queue);
    return updated;
  }

  const item: OfflineQueuedTransaction = {
    idempotencyKey: key,
    userId: uid,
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

export function retryOfflineQueuedTransaction(idempotencyKey: string): void {
  const next = readOfflineTxQueue().map((item) =>
    item.idempotencyKey === idempotencyKey
      ? { ...item, status: 'PENDING' as const, lastError: null }
      : item
  );
  writeOfflineTxQueue(next);
}

export function clearOfflineTxQueueForUser(userId?: string | null): void {
  const uid = normalizeUserId(userId);
  if (!uid) {
    writeOfflineTxQueue([]);
    return;
  }
  const next = readOfflineTxQueue().filter((item) => item.userId !== uid && item.userId !== null);
  writeOfflineTxQueue(next);
}

export async function hydrateOfflineQueueFromIdb(): Promise<void> {
  const existing = readOfflineTxQueue();
  if (existing.length > 0) return;
  const fromIdb = await readOfflineQueueFromIdb<OfflineQueuedTransaction>();
  if (fromIdb.length > 0) {
    writeOfflineTxQueue(fromIdb);
  }
}

export function isSyncConflictFailure(res: { code?: unknown; message?: unknown }): boolean {
  const code = String(res.code || '').toUpperCase();
  const msg = String(res.message || '').toLowerCase();
  return (
    code === 'ERR_CONFLICT' ||
    code === 'CONFLICT' ||
    code === '409' ||
    /conflict|bentrok|versi berubah|saldo berubah|sudah ada|already exists|duplicate/i.test(msg)
  );
}

/**
 * Helper murni untuk menggabungkan perubahan hasil proses flush ke antrean terbaru
 * berdasarkan `idempotencyKey`. Item baru yang masuk selama proses sinkronisasi tetap utuh.
 */
export function mergeOfflineQueueMutations(
  latestQueue: readonly OfflineQueuedTransaction[],
  mutationsByKey: ReadonlyMap<string, OfflineQueuedTransaction | null>
): OfflineQueuedTransaction[] {
  const merged: OfflineQueuedTransaction[] = [];
  for (const item of latestQueue) {
    if (!mutationsByKey.has(item.idempotencyKey)) {
      merged.push(item);
      continue;
    }
    const replacement = mutationsByKey.get(item.idempotencyKey);
    if (replacement !== null && replacement !== undefined) {
      merged.push(replacement);
    }
  }
  return merged;
}

function applySingleQueueMutation(
  idempotencyKey: string,
  replacement: OfflineQueuedTransaction | null
): void {
  const latest = readOfflineTxQueue();
  const map = new Map<string, OfflineQueuedTransaction | null>([[idempotencyKey, replacement]]);
  writeOfflineTxQueue(mergeOfflineQueueMutations(latest, map));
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
 * Mengirim ulang transaksi `PENDING` di antrean offline secara berurutan (FIFO)
 * memakai `idempotencyKey` asli setiap item.
 *
 * - Membaca ulang antrean terbaru setiap kali memperbarui/menghapus item berdasarkan `idempotencyKey`
 *   sehingga item yang baru masuk saat sinkronisasi berjalan TIDAK PERNAH hilang.
 * - Jika `options.userId` diberikan, HANYA mengirim item milik `userId` tersebut; item milik akun
 *   lain dibiarkan utuh di penyimpanan.
 */
export async function flushOfflineTxQueue(
  sender: (
    payload: Record<string, unknown>,
    idempotencyKey: string
  ) => Promise<GasResponseEnvelope<unknown>>,
  options?: FlushOfflineQueueOptions
): Promise<OfflineFlushSummary> {
  const scopedUserId = options && 'userId' in options ? normalizeUserId(options.userId) : undefined;
  // Jika pemanggil menyertakan opsi userId tetapi nilainya kosong/null, jangan kirim apa pun
  if (options && 'userId' in options && !scopedUserId) {
    return { sent: 0, replayed: 0, stillPending: 0, failedPermanent: 0 };
  }

  const initialSnapshot = readOfflineTxQueue();
  const candidates =
    scopedUserId !== undefined
      ? initialSnapshot.filter((item) => item.userId === scopedUserId)
      : initialSnapshot;

  if (candidates.length === 0) {
    return { sent: 0, replayed: 0, stillPending: 0, failedPermanent: 0 };
  }

  let sent = 0;
  let replayed = 0;
  let stillPending = 0;
  let failedPermanent = 0;

  for (let i = 0; i < candidates.length; i++) {
    const snapshotItem = candidates[i];

    // Verifikasi item masih ada di antrean terbaru sebelum diproses
    const liveItem = readOfflineTxQueue().find((q) => q.idempotencyKey === snapshotItem.idempotencyKey);
    if (!liveItem) continue;

    if (liveItem.status === 'FAILED' || liveItem.status === 'CONFLICT') {
      failedPermanent += 1;
      continue;
    }

    try {
      const res = await sender(liveItem.payload, liveItem.idempotencyKey);
      if (res.status === 'success' && (res.code === 'OK' || res.code === 'IDEMPOTENT_REPLAY')) {
        if (res.code === 'IDEMPOTENT_REPLAY') replayed += 1;
        else sent += 1;
        applySingleQueueMutation(liveItem.idempotencyKey, null);
        continue;
      }

      if (isTransientNetworkFailure(res)) {
        // Sinyal masih putus: perbarui hanya item ini berdasarkan idempotencyKey, lalu hentikan loop
        applySingleQueueMutation(liveItem.idempotencyKey, {
          ...liveItem,
          attempts: liveItem.attempts + 1,
          status: 'PENDING',
          lastError: res.message || 'Menunggu sinyal kembali.',
        });
        stillPending += 1;
        for (let j = i + 1; j < candidates.length; j++) {
          if (candidates[j].status === 'PENDING') stillPending += 1;
          else failedPermanent += 1;
        }
        break;
      }

      // Deteksi konflik data (409 / versi/saldo berubah) vs kegagalan validasi permanen
      const nextStatus: OfflineQueueStatus = isSyncConflictFailure(res) ? 'CONFLICT' : 'FAILED';
      applySingleQueueMutation(liveItem.idempotencyKey, {
        ...liveItem,
        attempts: liveItem.attempts + 1,
        status: nextStatus,
        lastError:
          res.message ||
          (nextStatus === 'CONFLICT'
            ? 'Data berubah di perangkat lain. Periksa lalu pilih kirim ulang atau hapus.'
            : 'Transaksi ditolak oleh server.'),
      });
      failedPermanent += 1;
    } catch (e) {
      applySingleQueueMutation(liveItem.idempotencyKey, {
        ...liveItem,
        attempts: liveItem.attempts + 1,
        status: 'PENDING',
        lastError: e instanceof Error ? e.message : 'Koneksi terputus saat mengirim ulang.',
      });
      stillPending += 1;
      for (let j = i + 1; j < candidates.length; j++) {
        if (candidates[j].status === 'PENDING') stillPending += 1;
        else failedPermanent += 1;
      }
      break;
    }
  }

  return { sent, replayed, stillPending, failedPermanent };
}
