import { useCallback, useEffect, useState } from 'react';
import {
  copyLegacySupabaseMemoriesToDrive,
  fetchDriveMemoryMigrationStatus,
  readLegacySupabaseMemories,
  verifyDriveMemoriesAsCurrentSpouse,
  type DriveMemoryMigrationStatus,
} from '../../lib/supabaseToDriveMigration';
import { MatIcon } from '../ui/StitchGraphics';

interface DriveMemoryMigrationCardProps {
  familyId: string;
  userId: string;
  isDriveMode: boolean;
  isSandbox: boolean;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

/**
 * TAHAP 7.2 — Panel Migrasi 2 Langkah Aman (Salin & Verifikasi Supabase -> Google Drive)
 * untuk Scrapbook Berdua, Catatan Syukur, dan Ritual Bulanan.
 * TIDAK menghapus salinan Supabase secara otomatis; penghapusan hanya dilakukan
 * setelah kedua pasangan terverifikasi dan keluarga pemilik data memberi persetujuan eksplisit.
 */
export function DriveMemoryMigrationCard({
  familyId,
  userId,
  isDriveMode,
  isSandbox,
  showToast,
}: DriveMemoryMigrationCardProps) {
  const [status, setStatus] = useState<DriveMemoryMigrationStatus | null>(null);
  const [legacyCount, setLegacyCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [copying, setCopying] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    const [st, legacy] = await Promise.all([
      fetchDriveMemoryMigrationStatus(familyId, isSandbox),
      readLegacySupabaseMemories(familyId, isSandbox),
    ]);
    setStatus(st);
    setLegacyCount(legacy.totalRecords);
    setLoading(false);
  }, [familyId, isSandbox]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isDriveMode && !isSandbox) return null;

  const handleCopy = async () => {
    if (copying) return;
    setCopying(true);
    const res = await copyLegacySupabaseMemoriesToDrive(familyId, userId, isSandbox);
    setCopying(false);
    if (res.ok) {
      if (res.status) setStatus(res.status);
      else await load();
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  const handleVerify = async () => {
    if (verifying) return;
    setVerifying(true);
    const res = await verifyDriveMemoriesAsCurrentSpouse(familyId, userId, isSandbox);
    setVerifying(false);
    if (res.ok) {
      if (res.status) setStatus(res.status);
      else await load();
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  const alreadyVerifiedByMe = Boolean(status?.verifiedByUserIds.includes(userId));
  const verifiedCount = status?.verifiedSpouseCount || 0;

  return (
    <section className="card-surface flex flex-col gap-4 rounded-2xl border border-pastel-sky-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-pastel-sky px-2.5 py-0.5 text-[11px] font-bold text-pastel-sky-ink">
            MIGRASI AMAN 2 LANGKAH · BERDUA, SYUKUR &amp; RITUAL
          </span>
          <h2 className="mt-1.5 flex items-center gap-2 text-base font-bold text-ink">
            <MatIcon name="drive_file_move" size={20} className="text-accent" />
            <span>Pindahkan Kenangan &amp; Ritual ke Google Drive</span>
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Pada mode Google Drive, catatan baru Scrapbook Berdua, Syukur, dan Ritual Bulanan
            langsung disimpan ke tab <code className="font-mono">COUPLE_MEMORIES</code> di
            Spreadsheet keluarga agar terbaca oleh kedua pasangan.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            verifiedCount >= 2
              ? 'bg-pastel-sage text-pastel-sage-ink'
              : 'bg-elevated text-ink'
          }`}
        >
          <MatIcon name={verifiedCount >= 2 ? 'verified' : 'sync'} size={15} />
          <span>Verifikasi Pasangan: {Math.min(2, verifiedCount)}/2</span>
        </span>
      </div>

      {loading ? (
        <div className="h-20 animate-pulse rounded-xl bg-elevated/60" />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Langkah 1: Salin ke Drive */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line/80 bg-canvas p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">Langkah 1 · Salin ke Google Drive</span>
                {status?.copiedToDrive && (
                  <span className="rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-semibold text-pastel-sage-ink">
                    Tersalin ({status.driveRecordCount})
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {legacyCount > 0
                  ? `Ditemukan ${legacyCount} catatan lama di Supabase. Klik untuk menyalinnya ke Google Drive tanpa menghapus salinan Supabase.`
                  : 'Tidak ada salinan lama tertunda di Supabase, atau seluruh catatan sudah berada di Google Drive.'}
              </p>
            </div>
            <button
              type="button"
              disabled={copying}
              onClick={() => void handleCopy()}
              className="tactile inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on disabled:opacity-50"
            >
              <MatIcon name="cloud_upload" size={16} />
              <span>
                {copying
                  ? 'Menyalin ke Drive...'
                  : status?.copiedToDrive
                  ? 'Salin Ulang & Sinkronkan'
                  : 'Salin ke Google Drive'}
              </span>
            </button>
          </div>

          {/* Langkah 2: Verifikasi terbaca kedua pasangan */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line/80 bg-canvas p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  Langkah 2 · Verifikasi Kedua Pasangan
                </span>
                {alreadyVerifiedByMe && (
                  <span className="rounded-full bg-pastel-sage px-2 py-0.5 text-[10px] font-semibold text-pastel-sage-ink">
                    Akun ini terverifikasi
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Masing-masing pasangan (Suami &amp; Istri) mengetuk tombol di bawah dari akunnya
                untuk memastikan catatan di Google Drive terbaca utuh sebelum langkah pembersihan
                salinan lama dipertimbangkan.
              </p>
            </div>
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerify()}
              className="tactile inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <MatIcon name="fact_check" size={16} />
              <span>
                {verifying ? 'Memverifikasi Drive...' : 'Verifikasi Terbaca dari Akun Saya'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Kejujuran retensi salinan Supabase */}
      <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/25 dark:text-amber-100">
        <strong className="font-semibold">Perlindungan Data Keluarga:</strong> Salinan lama di
        Supabase <strong>tidak dihapus secara otomatis</strong> (status saat ini:{' '}
        <span className="font-semibold">
          {status?.supabaseCopyRetained === false ? 'Sudah dibersihkan' : 'Masih disimpan aman'}
        </span>
        ). Penghapusan salinan Supabase hanya akan dilakukan pada tahap persetujuan eksplisit dari{' '}
        <strong>keluarga pemilik data</strong> setelah kedua pasangan (2/2) terverifikasi berhasil
        membaca datanya di Google Drive.
      </div>
    </section>
  );
}
