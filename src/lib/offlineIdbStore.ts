// Native IndexedDB Offline Store for Sakuruma (zero external dependency)
// Menyimpan snapshot data bacaan terakhir, cermin antrean sinkronisasi, dan rekaman suara
// tertunda (maks 3 item, 24 jam) agar aplikasi tetap andal saat offline/jaringan putus,
// serta dibersihkan tuntas saat logout.

const DB_NAME = 'sakuruma_offline_v1';
const DB_VERSION = 2;
const SNAPSHOT_STORE = 'read_snapshots';
const QUEUE_STORE = 'sync_queue';
const PENDING_VOICE_STORE = 'pending_voice_audio';

export const MAX_PENDING_VOICE_RECORDINGS = 3;
export const PENDING_VOICE_TTL_MS = 24 * 60 * 60 * 1000;

export interface OfflineSnapshotRecord {
  key: string;
  ts: number;
  data: unknown;
}

export interface PendingVoiceRecording {
  id: string;
  createdAt: number;
  expiresAt: number;
  mimeType: string;
  durationMs: number;
  base64Data: string;
  lastError?: string;
}

/**
 * Pure helper: menyaring rekaman kadaluwarsa (> 24 jam) dan memangkas agar tersisa
 * maksimal 3 rekaman terbaru.
 */
export function prunePendingVoiceRecords(
  records: PendingVoiceRecording[],
  nowMs: number = Date.now(),
  maxItems: number = MAX_PENDING_VOICE_RECORDINGS
): PendingVoiceRecording[] {
  return records
    .filter(
      (r) =>
        r &&
        typeof r.id === 'string' &&
        typeof r.base64Data === 'string' &&
        r.base64Data.length > 0 &&
        typeof r.expiresAt === 'number' &&
        r.expiresAt > nowMs
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, Math.max(1, maxItems));
}

function isIdbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIdbAvailable()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(QUEUE_STORE)) {
          db.createObjectStore(QUEUE_STORE, { keyPath: 'idempotencyKey' });
        }
        if (!db.objectStoreNames.contains(PENDING_VOICE_STORE)) {
          db.createObjectStore(PENDING_VOICE_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeOfflineSnapshot(key: string, data: unknown): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put({ key, ts: Date.now(), data } satisfies OfflineSnapshotRecord);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function hydrateAllOfflineSnapshots(): Promise<OfflineSnapshotRecord[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as OfflineSnapshotRecord[]) : [];
        db.close();
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function mirrorOfflineQueueToIdb(
  items: Array<{ idempotencyKey: string; [k: string]: unknown }>
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      const store = tx.objectStore(QUEUE_STORE);
      store.clear();
      for (const item of items) {
        if (item && typeof item.idempotencyKey === 'string') {
          store.put(item);
        }
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function readOfflineQueueFromIdb<T = unknown>(): Promise<T[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as T[]) : [];
        db.close();
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function listPendingVoiceRecordings(): Promise<PendingVoiceRecording[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  const raw = await new Promise<PendingVoiceRecording[]>((resolve) => {
    try {
      const tx = db.transaction(PENDING_VOICE_STORE, 'readonly');
      const req = tx.objectStore(PENDING_VOICE_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as PendingVoiceRecording[]) : [];
        db.close();
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });

  const pruned = prunePendingVoiceRecords(raw);
  if (pruned.length !== raw.length) {
    await replacePendingVoiceRecordings(pruned);
  }
  return pruned;
}

async function replacePendingVoiceRecordings(items: PendingVoiceRecording[]): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PENDING_VOICE_STORE, 'readwrite');
      const store = tx.objectStore(PENDING_VOICE_STORE);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function savePendingVoiceRecording(input: {
  id?: string;
  mimeType: string;
  durationMs: number;
  base64Data: string;
  lastError?: string;
}): Promise<PendingVoiceRecording[]> {
  const existing = await listPendingVoiceRecordings();
  const now = Date.now();
  const record: PendingVoiceRecording = {
    id: input.id || `voice_${now}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
    expiresAt: now + PENDING_VOICE_TTL_MS,
    mimeType: input.mimeType,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    base64Data: input.base64Data,
    lastError: input.lastError,
  };
  const next = prunePendingVoiceRecords(
    [record, ...existing.filter((r) => r.id !== record.id)],
    now,
    MAX_PENDING_VOICE_RECORDINGS
  );
  await replacePendingVoiceRecordings(next);
  return next;
}

export async function deletePendingVoiceRecording(id: string): Promise<PendingVoiceRecording[]> {
  const existing = await listPendingVoiceRecordings();
  const next = existing.filter((r) => r.id !== id);
  await replacePendingVoiceRecordings(next);
  return next;
}

export async function clearAllOfflineIdbData(): Promise<void> {
  if (!isIdbAvailable()) return;
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const stores = [SNAPSHOT_STORE, QUEUE_STORE, PENDING_VOICE_STORE].filter((s) =>
          db.objectStoreNames.contains(s)
        );
        if (stores.length === 0) {
          db.close();
          resolve();
          return;
        }
        const tx = db.transaction(stores, 'readwrite');
        for (const s of stores) {
          tx.objectStore(s).clear();
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }
}
