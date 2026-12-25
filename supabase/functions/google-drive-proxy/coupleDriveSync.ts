// TAHAP 7.1 — Modular Google Sheets handler for `COUPLE_MEMORIES` tab
// Menyimpan & membaca Scrapbook Berdua, Catatan Syukur, dan Ritual Bulanan
// di Google Sheets milik keluarga agar terbaca & terverifikasi oleh kedua pasangan.

import { sanitizeSheetCell } from '../_shared/crypto.ts';
import type { SheetIoDeps } from './obligations.ts';

export interface CoupleMemoryActor {
  userId: string;
  displayName: string;
  familyRole: string;
}

const COUPLE_MEMORIES_HEADER = [
  'record_type',
  'record_key',
  'updated_by',
  'updated_by_name',
  'payload_json',
  'updated_at',
];

const COUPLE_MEMORIES_RANGE = 'COUPLE_MEMORIES!A:F';
const MAX_SHEETS_CELL_CHARS = 45000;

async function readOrInitCoupleMemories(
  deps: SheetIoDeps,
  bypassCache = false
): Promise<Record<string, string>[]> {
  try {
    return await deps.readSheet(deps.accessToken, deps.spreadsheetId, COUPLE_MEMORIES_RANGE, bypassCache);
  } catch {
    try {
      await deps.sheetsApi(
        deps.accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${deps.spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: 'COUPLE_MEMORIES' } } }],
          }),
        }
      );
      await deps.updateRange(deps.accessToken, deps.spreadsheetId, 'COUPLE_MEMORIES!A1:F1', [
        COUPLE_MEMORIES_HEADER,
      ]);
    } catch {
      // Abaikan jika tab sudah dibuat request paralel lain
    }
    try {
      return await deps.readSheet(deps.accessToken, deps.spreadsheetId, COUPLE_MEMORIES_RANGE, true);
    } catch {
      return [];
    }
  }
}

function safeParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function sanitizeJsonForSheetCell(payload: unknown): string {
  const raw = JSON.stringify(payload ?? {});
  if (raw.length <= MAX_SHEETS_CELL_CHARS) return raw;

  // Jika melebihi batas sel Google Sheets (50k karakter), pertahankan semua teks,
  // catatan syukur, jadwal, dan tautan Google Drive (driveUrl), lalu pangkas dataUrl inline besar.
  if (payload && typeof payload === 'object') {
    const clone = JSON.parse(raw) as Record<string, unknown>;
    if (typeof clone.polaroidPhoto === 'string' && clone.polaroidPhoto.startsWith('data:')) {
      clone.polaroidPhoto = null;
    }
    if (Array.isArray(clone.milestones)) {
      clone.milestones = clone.milestones.map((m) => {
        if (!m || typeof m !== 'object') return m;
        const item = m as Record<string, unknown>;
        return typeof item.photoDataUrl === 'string' && item.photoDataUrl.startsWith('data:')
          ? { ...item, photoDataUrl: null }
          : item;
      });
    }
    if (Array.isArray(clone.gallery)) {
      clone.gallery = clone.gallery.map((g) => {
        if (!g || typeof g !== 'object') return g;
        const item = g as Record<string, unknown>;
        return typeof item.photoDataUrl === 'string' && item.photoDataUrl.startsWith('data:')
          ? { ...item, photoDataUrl: '' }
          : item;
      });
    }
    const compact = JSON.stringify(clone);
    if (compact.length <= MAX_SHEETS_CELL_CHARS) return compact;
    return compact.slice(0, MAX_SHEETS_CELL_CHARS);
  }
  return raw.slice(0, MAX_SHEETS_CELL_CHARS);
}

export async function handleCoupleDriveMemoryAction(
  action: string,
  payload: Record<string, unknown>,
  actor: CoupleMemoryActor,
  deps: SheetIoDeps
): Promise<Response | null> {
  if (
    action !== 'couple.memory_read' &&
    action !== 'couple.memory_write' &&
    action !== 'couple.memory_verify'
  ) {
    return null;
  }

  // Ruang Berdua, catatan syukur, dan ritual bulanan khusus untuk pasangan/orang tua (bukan mode Anak).
  if (actor.familyRole === 'ANAK') {
    return deps.errEnv(
      'FORBIDDEN',
      'Ruang Berdua dan catatan ritual bulanan hanya dapat diakses oleh akun orang tua/pasangan.',
      403
    );
  }

  if (action === 'couple.memory_read') {
    const rows = await readOrInitCoupleMemories(deps, false);
    const recordType = String(payload.record_type || '').toUpperCase().trim();
    const recordKey = String(payload.record_key || '').trim();

    const filtered = rows
      .filter((r) => {
        if (!r.record_type || !r.record_key) return false;
        if (recordType && String(r.record_type).toUpperCase() !== recordType) return false;
        if (recordKey && String(r.record_key) !== recordKey) return false;
        return true;
      })
      .map((r) => ({
        record_type: String(r.record_type).toUpperCase(),
        record_key: String(r.record_key),
        updated_by: String(r.updated_by || ''),
        updated_by_name: String(r.updated_by_name || ''),
        payload: safeParseJson<Record<string, unknown>>(String(r.payload_json || '{}')),
        updated_at: String(r.updated_at || ''),
      }));

    return deps.okEnv({
      records: filtered,
      record: filtered[0] || null,
      source: 'GOOGLE_DRIVE',
    });
  }

  if (action === 'couple.memory_write') {
    const recordType = String(payload.record_type || '').toUpperCase().trim();
    const recordKey = String(payload.record_key || 'default').trim().slice(0, 64);

    if (recordType !== 'BERDUA_SCRAPBOOK' && recordType !== 'MONTHLY_RITUAL') {
      return deps.errEnv(
        'ERR_VALIDATION',
        'Jenis catatan Drive harus BERDUA_SCRAPBOOK atau MONTHLY_RITUAL.'
      );
    }

    const bodyData = payload.data;
    if (!bodyData || typeof bodyData !== 'object') {
      return deps.errEnv('ERR_VALIDATION', 'Payload catatan Drive tidak valid.');
    }

    const rows = await readOrInitCoupleMemories(deps, true);
    const nowIso = new Date().toISOString();
    const serialized = sanitizeJsonForSheetCell(bodyData);
    const idx = rows.findIndex(
      (r) => String(r.record_type).toUpperCase() === recordType && String(r.record_key) === recordKey
    );

    const rowValues = [
      recordType,
      recordKey,
      actor.userId,
      actor.displayName || 'Anggota',
      serialized,
      nowIso,
    ];

    if (idx >= 0) {
      const sheetRow = idx + 2;
      await deps.updateRange(
        deps.accessToken,
        deps.spreadsheetId,
        `COUPLE_MEMORIES!A${sheetRow}:F${sheetRow}`,
        [rowValues.map(sanitizeSheetCell)]
      );
    } else {
      await deps.appendRow(
        deps.accessToken,
        deps.spreadsheetId,
        COUPLE_MEMORIES_RANGE,
        rowValues.map(sanitizeSheetCell)
      );
    }

    return deps.okEnv(
      {
        saved: true,
        source: 'GOOGLE_DRIVE',
        record_type: recordType,
        record_key: recordKey,
        updated_at: nowIso,
      },
      'OK',
      'Catatan Berdua/Ritual tersimpan di Google Drive keluarga.'
    );
  }

  if (action === 'couple.memory_verify') {
    const rows = await readOrInitCoupleMemories(deps, true);
    const validRows = rows.filter((r) => r.record_type && r.record_key && r.payload_json);
    const hasScrapbook = validRows.some(
      (r) => String(r.record_type).toUpperCase() === 'BERDUA_SCRAPBOOK'
    );
    const ritualMonthKeys = validRows
      .filter((r) => String(r.record_type).toUpperCase() === 'MONTHLY_RITUAL')
      .map((r) => String(r.record_key))
      .sort();

    return deps.okEnv({
      readable: true,
      source: 'GOOGLE_DRIVE',
      record_count: validRows.length,
      has_scrapbook: hasScrapbook,
      ritual_month_keys: ritualMonthKeys,
      verified_by_user_id: actor.userId,
      verified_by_name: actor.displayName || 'Pasangan',
      verified_at: new Date().toISOString(),
    });
  }

  return null;
}
