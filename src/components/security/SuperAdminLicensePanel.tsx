import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getSessionToken, isDevSandboxToken } from '../../lib/gasClient';
import { formatDateTimeId } from '../../lib/format';
import {
  createBulkLifetimeLicenseCodes,
  formatLicenseCodesAsCsv,
  listLifetimeLicenseCodes,
  revokeLifetimeLicenseCode,
  type LicenseCodeRecord,
  type LicenseCodeStatus,
} from '../../lib/lifetimeAndSyiar';
import { SuperAdminSyiarPayoutSection } from './SuperAdminSyiarPayoutSection';
import { MatIcon } from '../ui/StitchGraphics';

const QUICK_COUNTS = [5, 10, 25, 50, 100] as const;

export function SuperAdminLicensePanel() {
  const { showToast } = useApp();
  const isSandbox = isDevSandboxToken(getSessionToken());

  const [rows, setRows] = useState<LicenseCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [count, setCount] = useState<number>(10);
  const [tier, setTier] = useState<'LIFETIME_SERUMAH' | 'LIFETIME_FOUNDER'>('LIFETIME_SERUMAH');
  const [maxMembers, setMaxMembers] = useState<number>(5);
  const [notes, setNotes] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LicenseCodeStatus>('ALL');
  const [lastBatchCodes, setLastBatchCodes] = useState<string[]>([]);

  const loadRows = useCallback(async () => {
    setLoading(true);
    const res = await listLifetimeLicenseCodes(isSandbox);
    setLoading(false);
    if (res.ok) {
      setRows(res.rows);
    } else if (res.error) {
      showToast(`Gagal memuat kode lisensi: ${res.error}`, 'error');
    }
  }, [isSandbox, showToast]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const stats = useMemo(() => {
    let available = 0;
    let redeemed = 0;
    let revoked = 0;
    for (const r of rows) {
      if (r.status === 'AVAILABLE') available += 1;
      else if (r.status === 'REDEEMED') redeemed += 1;
      else if (r.status === 'REVOKED') revoked += 1;
    }
    return { available, redeemed, revoked };
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return rows;
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generating) return;
    setGenerating(true);
    const res = await createBulkLifetimeLicenseCodes({
      count,
      tier,
      maxMembers,
      notes,
      isSandbox,
    });
    setGenerating(false);

    if (!res.ok) {
      showToast(res.error || 'Gagal membuat batch kode lisensi.', 'error');
      return;
    }

    setLastBatchCodes(res.created.map((c) => c.code));
    setRows((prev) => [...res.created, ...prev]);
    setNotes('');
    showToast(`${res.created.length} kode lisensi Lifetime berhasil dibuat.`, 'success');
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label, 'success');
    } catch {
      showToast('Gagal menyalin ke clipboard.', 'error');
    }
  };

  const handleExportCsv = () => {
    if (filteredRows.length === 0) return;
    const csv = formatLicenseCodesAsCsv(filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakuruma-lisensi-lifetime-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${filteredRows.length} kode diekspor ke CSV.`, 'success');
  };

  const handleRevoke = async (code: string) => {
    const res = await revokeLifetimeLicenseCode(code, isSandbox);
    if (!res.ok) {
      showToast(res.error || 'Gagal mencabut kode.', 'error');
      return;
    }
    setRows((prev) =>
      prev.map((r) => (r.code === code ? { ...r, status: 'REVOKED' } : r))
    );
    showToast(`Kode ${code} berhasil dicabut.`, 'info');
  };

  const availableCodesText = useMemo(
    () => rows.filter((r) => r.status === 'AVAILABLE').map((r) => r.code).join('\n'),
    [rows]
  );

  return (
    <section className="card-surface rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Super Admin · Distribusi Lynk.id
          </p>
          <h2 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
            Generator Kode Lisensi Lifetime Massal
          </h2>
          <p className="mt-1 text-xs text-muted">
            Buat 1 hingga 100 kode unik sekali pakai untuk langsung dipasang di produk digital
            Lynk.id atau dikirim manual ke pembeli.
            {isSandbox ? ' (Mode Sandbox: tersimpan lokal di browser)' : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-pastel-sage px-2.5 py-1 font-semibold tabular-nums text-pastel-sage-ink">
            {stats.available} Tersedia
          </span>
          <span className="rounded-full bg-elevated px-2.5 py-1 font-semibold tabular-nums text-ink">
            {stats.redeemed} Terpakai
          </span>
        </div>
      </div>

      {/* Bulk Generator Form */}
      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-line/70 bg-canvas/70 p-4 sm:grid-cols-12"
      >
        <div className="flex flex-col gap-1.5 sm:col-span-4">
          <label className="text-xs font-medium text-muted">Jumlah Kode (1–100)</label>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={100}
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="h-10 w-20 rounded-xl border border-line bg-surface px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
            />
            <div className="flex flex-wrap gap-1">
              {QUICK_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`h-8 rounded-lg px-2 text-xs font-semibold transition-colors ${
                    count === n
                      ? 'bg-accent text-accent-on'
                      : 'bg-surface text-muted hover:text-ink'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <label className="text-xs font-medium text-muted">Tier Lisensi</label>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as 'LIFETIME_SERUMAH' | 'LIFETIME_FOUNDER')}
            className="h-10 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink focus:border-accent"
          >
            <option value="LIFETIME_SERUMAH">Lifetime Serumah</option>
            <option value="LIFETIME_FOUNDER">Lifetime Founder</option>
          </select>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className="text-xs font-medium text-muted">Maks Anggota</label>
          <input
            type="number"
            min={1}
            max={20}
            value={maxMembers}
            onChange={(e) => setMaxMembers(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
            className="h-10 rounded-xl border border-line bg-surface px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent"
          />
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <label className="text-xs font-medium text-muted">Catatan Batch</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Misal: Batch Lynk.id Des"
            className="h-10 rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted/60 focus:border-accent"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 sm:col-span-12">
          <div className="flex flex-wrap items-center gap-2">
            {availableCodesText && (
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(
                    availableCodesText,
                    `${stats.available} kode tersedia disalin (siap paste ke Lynk.id).`
                  )
                }
                className="tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
              >
                <MatIcon name="content_copy" size={15} />
                <span>Salin Semua Tersedia</span>
              </button>
            )}
            <button
              type="button"
              disabled={filteredRows.length === 0}
              onClick={handleExportCsv}
              className="tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            >
              <MatIcon name="download" size={15} />
              <span>Unduh CSV</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={generating}
            className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on disabled:opacity-50"
          >
            <MatIcon name="auto_awesome" size={16} />
            <span>{generating ? 'Membuat kode...' : `Buat ${count} Kode Lisensi`}</span>
          </button>
        </div>
      </form>

      {/* Newly Generated Batch Quick Copy Box */}
      {lastBatchCodes.length > 0 && (
        <div className="mt-4 rounded-2xl border border-pastel-sage-line bg-pastel-sage/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-pastel-sage-ink">
              Batch Baru ({lastBatchCodes.length} kode siap kirim ke Lynk.id)
            </span>
            <button
              type="button"
              onClick={() =>
                void handleCopyText(
                  lastBatchCodes.join('\n'),
                  `${lastBatchCodes.length} kode batch baru disalin!`
                )
              }
              className="text-xs font-semibold text-accent hover:underline"
            >
              Salin Batch Ini
            </button>
          </div>
          <pre className="mt-2 max-h-28 overflow-y-auto rounded-xl bg-surface/90 p-3 font-mono text-[11px] leading-relaxed text-ink">
            {lastBatchCodes.join('\n')}
          </pre>
        </div>
      )}

      {/* Filter & Code Inventory */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'ALL', label: `Semua (${rows.length})` },
              { id: 'AVAILABLE', label: `Tersedia (${stats.available})` },
              { id: 'REDEEMED', label: `Terpakai (${stats.redeemed})` },
              { id: 'REVOKED', label: `Dicabut (${stats.revoked})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                statusFilter === f.id
                  ? 'bg-ink text-canvas'
                  : 'bg-elevated text-muted hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadRows()}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
        >
          <MatIcon name="refresh" size={15} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {loading ? (
        <div className="mt-3 h-24 animate-pulse rounded-2xl bg-elevated/60" />
      ) : filteredRows.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line py-6 text-center text-xs text-muted">
          Belum ada kode lisensi pada filter ini.
        </p>
      ) : (
        <div className="mt-3 max-h-72 overflow-y-auto rounded-2xl border border-line/70">
          <ul className="divide-y divide-line/60 bg-canvas/40">
            {filteredRows.slice(0, 100).map((row) => (
              <li
                key={row.code}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-ink">{row.code}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        row.status === 'AVAILABLE'
                          ? 'bg-pastel-sage text-pastel-sage-ink'
                          : row.status === 'REDEEMED'
                          ? 'bg-pastel-sky text-pastel-sky-ink'
                          : 'bg-expense-soft text-expense'
                      }`}
                    >
                      {row.status === 'AVAILABLE'
                        ? 'Tersedia'
                        : row.status === 'REDEEMED'
                        ? 'Terpakai'
                        : 'Dicabut'}
                    </span>
                    <span className="text-[10px] text-muted">
                      {row.tier === 'LIFETIME_FOUNDER' ? 'Founder' : 'Serumah'} · Maks {row.max_members}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {row.notes ? `${row.notes} · ` : ''}
                    {formatDateTimeId(row.created_at)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(row.code, `Kode ${row.code} disalin.`)}
                    className="rounded-lg bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:text-accent"
                  >
                    Salin
                  </button>
                  {row.status === 'AVAILABLE' && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(row.code)}
                      className="rounded-lg bg-expense-soft px-2.5 py-1 text-[11px] font-semibold text-expense hover:opacity-85"
                    >
                      Cabut
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* TAHAP 5.2: Kontrol & Verifikasi Pencairan Apresiasi Syiar */}
      <SuperAdminSyiarPayoutSection isSandbox={isSandbox} showToast={showToast} />
    </section>
  );
}
