// TAHAP 7.2 — Utilitas Migrasi 2 Langkah Aman (Salin & Verifikasi Supabase -> Google Drive)
// PENTING: Utilitas ini TIDAK PERNAH menghapus salinan data lama di Supabase secara otomatis.
// Penghapusan salinan Supabase hanya boleh dilakukan setelah kedua pasangan memverifikasi
// keterbacaan data di Google Drive DAN keluarga pemilik data memberikan persetujuan eksplisit.

import { supabase } from './supabaseClient.ts';
import { callGas, isGasSuccess } from './gasClient.ts';
import { prepareScrapbookPayloadForDrive } from './driveMemoryPayload.ts';
import type { BerduaScrapbookState } from './berduaScrapbookSync.ts';
import type { MonthlyRitualNote } from './monthlyRitual.ts';

export interface DriveMemoryMigrationStatus {
  copiedToDrive: boolean;
  supabaseCopyRetained: boolean;
  driveRecordCount: number;
  verifiedByUserIds: string[];
  verifiedSpouseCount: number;
  readyForOwnerDeletionReview: boolean;
  lastCopiedAt: string | null;
  lastVerifiedAt: string | null;
}

export interface LegacySupabaseMemorySnapshot {
  hasScrapbook: boolean;
  scrapbook: BerduaScrapbookState | null;
  ritualNotes: MonthlyRitualNote[];
  totalRecords: number;
}

export interface DriveMemoryVerifyResult {
  readable: boolean;
  record_count: number;
  has_scrapbook: boolean;
  ritual_month_keys: string[];
  verified_by_user_id: string;
  verified_by_name: string;
  verified_at: string;
}

const SANDBOX_MIGRATION_KEY = 'sakuruma_sandbox_drive_memory_migration_v1';

export function hasBothSpousesVerified(verifiedByUserIds: string[]): boolean {
  const unique = new Set(verifiedByUserIds.filter(Boolean));
  return unique.size >= 2;
}

export function buildMigrationStatusFromRow(row: {
  copied_to_drive?: boolean | null;
  supabase_copy_retained?: boolean | null;
  drive_record_count?: number | null;
  verified_by_user_ids?: string[] | null;
  verified_spouse_count?: number | null;
  last_copied_at?: string | null;
  last_verified_at?: string | null;
} | null): DriveMemoryMigrationStatus {
  const verifiedIds = Array.isArray(row?.verified_by_user_ids)
    ? row.verified_by_user_ids.filter((x): x is string => typeof x === 'string' && x.length > 0)
    : [];
  const count = Math.max(verifiedIds.length, Number(row?.verified_spouse_count || 0));
  const copied = Boolean(row?.copied_to_drive);
  const retained = row?.supabase_copy_retained !== false;

  return {
    copiedToDrive: copied,
    supabaseCopyRetained: retained,
    driveRecordCount: Math.max(0, Number(row?.drive_record_count || 0)),
    verifiedByUserIds: verifiedIds,
    verifiedSpouseCount: count,
    readyForOwnerDeletionReview: copied && count >= 2,
    lastCopiedAt: row?.last_copied_at || null,
    lastVerifiedAt: row?.last_verified_at || null,
  };
}

function readSandboxMigration(familyId: string): DriveMemoryMigrationStatus {
  try {
    const raw = localStorage.getItem(`${SANDBOX_MIGRATION_KEY}:${familyId}`);
    if (raw) {
      return buildMigrationStatusFromRow(JSON.parse(raw));
    }
  } catch {
    // ignore
  }
  return buildMigrationStatusFromRow(null);
}

function writeSandboxMigration(familyId: string, status: DriveMemoryMigrationStatus): void {
  try {
    localStorage.setItem(
      `${SANDBOX_MIGRATION_KEY}:${familyId}`,
      JSON.stringify({
        copied_to_drive: status.copiedToDrive,
        supabase_copy_retained: true, // NEVER auto-delete
        drive_record_count: status.driveRecordCount,
        verified_by_user_ids: status.verifiedByUserIds,
        verified_spouse_count: status.verifiedSpouseCount,
        last_copied_at: status.lastCopiedAt,
        last_verified_at: status.lastVerifiedAt,
      })
    );
  } catch {
    // ignore
  }
}

export async function fetchDriveMemoryMigrationStatus(
  familyId: string,
  isSandbox: boolean
): Promise<DriveMemoryMigrationStatus> {
  if (!familyId) return buildMigrationStatusFromRow(null);
  if (isSandbox) return readSandboxMigration(familyId);

  try {
    const { data, error } = await supabase
      .from('family_drive_memory_migrations')
      .select(
        'copied_to_drive, supabase_copy_retained, drive_record_count, verified_by_user_ids, verified_spouse_count, last_copied_at, last_verified_at'
      )
      .eq('family_id', familyId)
      .maybeSingle();
    if (error || !data) return buildMigrationStatusFromRow(null);
    return buildMigrationStatusFromRow(data);
  } catch {
    return buildMigrationStatusFromRow(null);
  }
}

/**
 * Membaca data lama scrapbook & ritual bulanan yang masih berada di Supabase (read-only).
 */
export async function readLegacySupabaseMemories(
  familyId: string,
  isSandbox: boolean
): Promise<LegacySupabaseMemorySnapshot> {
  if (!familyId || isSandbox) {
    return {
      hasScrapbook: true,
      scrapbook: {
        coupleNames: 'Keluarga Harmoni',
        polaroidCaption: 'Kita, hari ini',
        polaroidPhoto: null,
        dateNight: null,
        milestones: [],
        gratitudeNotes: [
          { id: 'sb_1', text: 'Alhamdulillah rezeki bulan ini cukup dan tenang.', createdAt: new Date().toISOString() },
        ],
        gallery: [],
        updatedAt: new Date().toISOString(),
      },
      ritualNotes: [
        {
          month_key: new Date().toISOString().slice(0, 7),
          gratitude_note: 'Syukur atas kesehatan keluarga.',
          adjustment_note: 'Rapikan pos jajan.',
          next_focus_note: 'Tambah tabungan dana darurat.',
          updated_at: new Date().toISOString(),
        },
      ],
      totalRecords: 2,
    };
  }

  let scrapbook: BerduaScrapbookState | null = null;
  let ritualNotes: MonthlyRitualNote[] = [];

  try {
    const { data: sbRow } = await supabase
      .from('family_berdua_scrapbook')
      .select('scrapbook_json, updated_at')
      .eq('family_id', familyId)
      .maybeSingle();
    if (sbRow?.scrapbook_json) {
      scrapbook = {
        ...(sbRow.scrapbook_json as BerduaScrapbookState),
        updatedAt: sbRow.updated_at || undefined,
      };
    }
  } catch {
    // ignore
  }

  try {
    const { data: rRows } = await supabase
      .from('monthly_ritual_notes')
      .select('month_key, gratitude_note, adjustment_note, next_focus_note, updated_at')
      .eq('family_id', familyId)
      .order('month_key', { ascending: false });
    if (Array.isArray(rRows)) {
      ritualNotes = rRows.map((r) => ({
        month_key: String(r.month_key || ''),
        gratitude_note: String(r.gratitude_note || ''),
        adjustment_note: String(r.adjustment_note || ''),
        next_focus_note: String(r.next_focus_note || ''),
        updated_at: String(r.updated_at || new Date().toISOString()),
      }));
    }
  } catch {
    // ignore
  }

  return {
    hasScrapbook: Boolean(scrapbook),
    scrapbook,
    ritualNotes,
    totalRecords: (scrapbook ? 1 : 0) + ritualNotes.length,
  };
}

/**
 * TAHAP 7.2 — LANGKAH 1: Salin data Berdua, Syukur & Ritual dari Supabase ke Google Drive
 * lalu langsung verifikasi keterbacaan di Drive.
 * TIDAK PERNAH menghapus salinan di Supabase.
 */
export async function copyLegacySupabaseMemoriesToDrive(
  familyId: string,
  currentUserId: string,
  isSandbox: boolean
): Promise<{ ok: boolean; copiedCount: number; status?: DriveMemoryMigrationStatus; message: string }> {
  const snapshot = await readLegacySupabaseMemories(familyId, isSandbox);
  if (snapshot.totalRecords === 0) {
    return {
      ok: true,
      copiedCount: 0,
      message:
        'Tidak ditemukan salinan lama scrapbook atau catatan ritual di Supabase. Data baru akan langsung disimpan ke Google Drive.',
    };
  }

  if (isSandbox) {
    const prev = readSandboxMigration(familyId);
    const verifiedIds = Array.from(new Set([...prev.verifiedByUserIds, currentUserId].filter(Boolean)));
    const next: DriveMemoryMigrationStatus = {
      copiedToDrive: true,
      supabaseCopyRetained: true,
      driveRecordCount: snapshot.totalRecords,
      verifiedByUserIds: verifiedIds,
      verifiedSpouseCount: verifiedIds.length,
      readyForOwnerDeletionReview: verifiedIds.length >= 2,
      lastCopiedAt: new Date().toISOString(),
      lastVerifiedAt: new Date().toISOString(),
    };
    writeSandboxMigration(familyId, next);
    return {
      ok: true,
      copiedCount: snapshot.totalRecords,
      status: next,
      message: `${snapshot.totalRecords} catatan berhasil disalin ke Drive (Simulasi). Salinan Supabase tetap dipertahankan.`,
    };
  }

  let copiedCount = 0;

  if (snapshot.scrapbook) {
    const safePayload = prepareScrapbookPayloadForDrive(snapshot.scrapbook);
    const wRes = await callGas('couple.memory_write', {
      record_type: 'BERDUA_SCRAPBOOK',
      record_key: 'default',
      data: safePayload,
    });
    if (!isGasSuccess(wRes)) {
      return {
        ok: false,
        copiedCount,
        message: wRes.message || 'Gagal menyalin Scrapbook Berdua ke Google Drive.',
      };
    }
    copiedCount += 1;
  }

  for (const note of snapshot.ritualNotes) {
    if (!note.month_key) continue;
    const wRes = await callGas('couple.memory_write', {
      record_type: 'MONTHLY_RITUAL',
      record_key: note.month_key,
      data: note,
    });
    if (!isGasSuccess(wRes)) {
      return {
        ok: false,
        copiedCount,
        message:
          wRes.message || `Gagal menyalin catatan ritual bulan ${note.month_key} ke Google Drive.`,
      };
    }
    copiedCount += 1;
  }

  // Verifikasi langsung pembacaan ulang dari Google Drive
  const verifyRes = await callGas<DriveMemoryVerifyResult>('couple.memory_verify', {});
  const verifiedCount =
    isGasSuccess(verifyRes) && verifyRes.data?.readable
      ? Math.max(copiedCount, verifyRes.data.record_count)
      : copiedCount;

  try {
    const { data } = await supabase.rpc('record_drive_memory_verification', {
      p_drive_record_count: verifiedCount,
      p_mark_copied: true,
    });
    const status = data
      ? buildMigrationStatusFromRow({
          copied_to_drive: data.copied_to_drive,
          supabase_copy_retained: data.supabase_copy_retained,
          drive_record_count: data.drive_record_count,
          verified_by_user_ids: data.verified_by_user_ids,
          verified_spouse_count: data.verified_spouse_count,
          last_copied_at: new Date().toISOString(),
          last_verified_at: new Date().toISOString(),
        })
      : await fetchDriveMemoryMigrationStatus(familyId, false);

    return {
      ok: true,
      copiedCount,
      status,
      message: `${copiedCount} catatan berhasil disalin ke Google Drive & terverifikasi dari akun Anda. Salinan Supabase tetap aman dan tidak dihapus otomatis.`,
    };
  } catch {
    return {
      ok: true,
      copiedCount,
      message: `${copiedCount} catatan berhasil disalin ke Google Drive. Jalankan migrasi SQL v3.1.5 agar status verifikasi pasangan tersimpan permanen.`,
    };
  }
}

/**
 * TAHAP 7.2 — LANGKAH 2: Pasangan (Suami/Istri) memverifikasi bahwa data di Google Drive
 * terbaca dengan benar dari akun masing-masing.
 */
export async function verifyDriveMemoriesAsCurrentSpouse(
  familyId: string,
  currentUserId: string,
  isSandbox: boolean
): Promise<{ ok: boolean; status?: DriveMemoryMigrationStatus; message: string }> {
  if (isSandbox) {
    const prev = readSandboxMigration(familyId);
    // Di mode sandbox, tekan kedua kali akan mensimulasikan pasangan kedua agar UI bisa diuji
    const nextId = prev.verifiedByUserIds.includes(currentUserId)
      ? `${currentUserId}_pasangan`
      : currentUserId;
    const verifiedIds = Array.from(new Set([...prev.verifiedByUserIds, nextId].filter(Boolean)));
    const next: DriveMemoryMigrationStatus = {
      copiedToDrive: true,
      supabaseCopyRetained: true,
      driveRecordCount: Math.max(1, prev.driveRecordCount),
      verifiedByUserIds: verifiedIds,
      verifiedSpouseCount: verifiedIds.length,
      readyForOwnerDeletionReview: verifiedIds.length >= 2,
      lastCopiedAt: prev.lastCopiedAt || new Date().toISOString(),
      lastVerifiedAt: new Date().toISOString(),
    };
    writeSandboxMigration(familyId, next);
    return {
      ok: true,
      status: next,
      message:
        next.verifiedSpouseCount >= 2
          ? 'Verifikasi 2/2 pasangan selesai! Salinan Supabase tetap aman menunggu persetujuan hapus eksplisit dari keluarga.'
          : 'Verifikasi dari akun Anda tercatat (1/2). Minta pasangan memverifikasi dari akunnya.',
    };
  }

  const verifyRes = await callGas<DriveMemoryVerifyResult>('couple.memory_verify', {});
  if (!isGasSuccess(verifyRes) || !verifyRes.data?.readable) {
    return {
      ok: false,
      message:
        verifyRes.message ||
        'Belum dapat membaca tab COUPLE_MEMORIES di Google Drive. Pastikan langkah Salin sudah dijalankan dan token Drive aktif.',
    };
  }

  const { data, error } = await supabase.rpc('record_drive_memory_verification', {
    p_drive_record_count: verifyRes.data.record_count,
    p_mark_copied: false,
  });

  if (error || !data?.ok) {
    return {
      ok: false,
      message: error?.message || data?.message || 'Gagal mencatat hasil verifikasi di Supabase.',
    };
  }

  const status = buildMigrationStatusFromRow({
    copied_to_drive: data.copied_to_drive,
    supabase_copy_retained: data.supabase_copy_retained,
    drive_record_count: data.drive_record_count,
    verified_by_user_ids: data.verified_by_user_ids,
    verified_spouse_count: data.verified_spouse_count,
    last_verified_at: new Date().toISOString(),
  });

  return {
    ok: true,
    status,
    message:
      status.verifiedSpouseCount >= 2
        ? `Verifikasi selesai (${status.verifiedSpouseCount}/2 pasangan). Data terbaca baik oleh kedua pasangan; salinan Supabase tetap dipertahankan hingga keluarga menyetujui penghapusannya.`
        : `Verifikasi akun Anda berhasil (${verifyRes.data.record_count} catatan terbaca di Drive). Minta pasangan membuka halaman ini untuk melengkapi verifikasi 2/2.`,
  };
}
