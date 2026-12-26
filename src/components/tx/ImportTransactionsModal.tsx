import { ModalPortal } from '../ui/ModalPortal';
import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr } from '../../lib/format';
import {
  autoDetectColumnMapping,
  buildSampleImportCsv,
  normalizeImportRows,
  parseSpreadsheetFile,
  type ImportColumnMapping,
  type ParsedWorkbook,
} from '../../lib/spreadsheetImport';
import type { CategoryConfig, TransactionType, WalletRecord } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

interface ImportTransactionsModalProps {
  open: boolean;
  wallets: WalletRecord[];
  categories: CategoryConfig[];
  onClose: () => void;
  onImported: () => void;
}

type ModalStep = 'upload' | 'map' | 'importing' | 'done';

export function ImportTransactionsModal({
  open,
  wallets,
  categories,
  onClose,
  onImported,
}: ImportTransactionsModalProps) {
  const { user, showToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<ModalStep>('upload');
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);

  const activeWallets = useMemo(
    () => wallets.filter((w) => w.status === 'ACTIVE'),
    [wallets]
  );

  const [mapping, setMapping] = useState<ImportColumnMapping>({
    dateCol: -1,
    typeCol: -1,
    amountCol: -1,
    incomeCol: -1,
    expenseCol: -1,
    categoryCol: -1,
    walletCol: -1,
    toWalletCol: -1,
    noteCol: -1,
  });
  const [defaultWalletId, setDefaultWalletId] = useState<string>(activeWallets[0]?.wallet_id || '');
  const [defaultType, setDefaultType] = useState<TransactionType>('EXPENSE');

  // Import progress state
  const [progress, setProgress] = useState({ current: 0, total: 0, success: 0, failed: 0 });
  const [failedSamples, setFailedSamples] = useState<string[]>([]);

  const currentSheet = workbook?.sheets[sheetIdx] || null;

  const effectiveDefaultWalletId = defaultWalletId || activeWallets[0]?.wallet_id || '';

  const validation = useMemo(() => {
    if (!currentSheet) return null;
    return normalizeImportRows({
      table: currentSheet,
      mapping,
      wallets: activeWallets,
      categories,
      defaultWalletId: effectiveDefaultWalletId,
      defaultType,
    });
  }, [currentSheet, mapping, activeWallets, categories, effectiveDefaultWalletId, defaultType]);

  const resetAll = () => {
    setStep('upload');
    setParseError(null);
    setParsing(false);
    setWorkbook(null);
    setSheetIdx(0);
    setProgress({ current: 0, total: 0, success: 0, failed: 0 });
    setFailedSamples([]);
  };

  const handleClose = () => {
    if (step === 'importing') return;
    resetAll();
    onClose();
  };

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    setParseError(null);
    setParsing(true);
    try {
      const wb = await parseSpreadsheetFile(file);
      setWorkbook(wb);
      setSheetIdx(0);
      setMapping(autoDetectColumnMapping(wb.sheets[0].headers));
      if (!defaultWalletId && activeWallets[0]) {
        setDefaultWalletId(activeWallets[0].wallet_id);
      }
      setStep('map');
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Gagal membaca file spreadsheet.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSheetChange = (nextIdx: number) => {
    if (!workbook || !workbook.sheets[nextIdx]) return;
    setSheetIdx(nextIdx);
    setMapping(autoDetectColumnMapping(workbook.sheets[nextIdx].headers));
  };

  const handleDownloadTemplate = () => {
    const csv = buildSampleImportCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-impor-sakuruma.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Template CSV Sakuruma berhasil diunduh.', 'success');
  };

  const handleStartImport = async () => {
    if (!validation || validation.validRows.length === 0) {
      showToast('Tidak ada baris transaksi valid untuk diimpor.', 'error');
      return;
    }
    const rows = validation.validRows;
    setStep('importing');
    setProgress({ current: 0, total: rows.length, success: 0, failed: 0 });
    setFailedSamples([]);

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const item = rows[i];
      const res = await callGas(
        'tx.create',
        {
          tx_type: item.tx_type,
          wallet_id: item.wallet_id,
          to_wallet_id: item.to_wallet_id,
          category_key: item.category_key,
          amount: item.amount,
          occurred_at: item.occurred_at,
          month_key: item.month_key,
          note: item.note,
        },
        { idempotencyKey: item.idempotency_key }
      );
      if (isGasSuccess(res)) {
        successCount += 1;
      } else {
        failedCount += 1;
        if (errors.length < 5) {
          errors.push(`Baris #${item.rowNumber}: ${res.message || 'Gagal disimpan'}`);
        }
      }
      setProgress({
        current: i + 1,
        total: rows.length,
        success: successCount,
        failed: failedCount,
      });
    }

    setFailedSamples(errors);
    setStep('done');
    if (successCount > 0) {
      showToast(`${successCount} transaksi berhasil diimpor & tersinkron ke database akun Anda!`, 'success');
      onImported();
    } else {
      showToast('Impor selesai tanpa transaksi baru yang masuk.', 'error');
    }
  };

  const storageLabel =
    user?.storage_mode === 'BYO_OAUTH_DRIVE'
      ? 'Google Sheets 1-Klik (Google Drive Pribadi)'
      : user?.storage_mode === 'BYO_SHEETS'
      ? 'Google Sheets Pribadi (Apps Script)'
      : 'Database Uji Coba Sakuruma';

  if (!open) return null;

  return (
    <ModalPortal>
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-ink/50 p-4 backdrop-blur-[2px] sm:p-6"
        onClick={handleClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EASE_PREMIUM }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden my-auto rounded-[26px] border border-line bg-surface shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-sage text-pastel-sage-ink">
                <MatIcon name="upload_file" size={22} />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink">Impor Excel / Google Sheets</h2>
                <p className="text-xs text-muted">
                  Otomatis masuk ke: <strong className="text-ink">{storageLabel}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={step === 'importing'}
              aria-label="Tutup modal impor"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas text-muted hover:text-ink disabled:opacity-40"
            >
              <MatIcon name="close" size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {step === 'upload' && (
              <div className="flex flex-col gap-4">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0] || null;
                    void handleFileChosen(file);
                  }}
                  className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-pastel-sage-line bg-pastel-sage/20 px-5 py-9 text-center"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-pastel-sage-ink shadow-sm">
                    <MatIcon name="table_view" size={28} />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">
                      {parsing ? 'Membaca file spreadsheet...' : 'Pilih atau seret file Excel / CSV di sini'}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Mendukung <strong>.xlsx</strong> (Excel / ekspor Google Sheets) dan <strong>.csv / .tsv</strong>
                    </p>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => void handleFileChosen(e.target.files?.[0] || null)}
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={() => fileInputRef.current?.click()}
                      className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                    >
                      <MatIcon name="folder_open" size={18} />
                      <span>Pilih File Spreadsheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
                    >
                      <MatIcon name="download" size={17} />
                      <span>Unduh Contoh CSV</span>
                    </button>
                  </div>
                </div>

                {parseError && (
                  <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">
                    {parseError}
                  </div>
                )}

                <div className="rounded-2xl border border-line bg-canvas p-4 text-xs leading-relaxed text-muted">
                  <p className="font-bold text-ink">Cara ekspor cepat dari Google Sheets:</p>
                  <p className="mt-1">
                    Buka file Google Sheets riwayat keuangan Anda → klik{' '}
                    <strong className="text-ink">File → Download → Microsoft Excel (.xlsx)</strong> atau{' '}
                    <strong className="text-ink">Comma Separated Values (.csv)</strong>, lalu unggah di atas.
                    Kolom akan dideteksi otomatis &amp; saldo dompet Anda langsung diperbarui.
                  </p>
                </div>
              </div>
            )}

            {step === 'map' && currentSheet && validation && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <MatIcon name="description" size={16} className="text-accent" />
                    <span className="font-semibold text-ink">{workbook?.fileName}</span>
                    <span className="text-muted">({currentSheet.rows.length} baris)</span>
                  </div>
                  {workbook && workbook.sheets.length > 1 && (
                    <select
                      value={sheetIdx}
                      onChange={(e) => handleSheetChange(Number(e.target.value))}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
                    >
                      {workbook.sheets.map((s, idx) => (
                        <option key={s.sheetName} value={idx}>
                          Tab: {s.sheetName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Column Mapping Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      ['dateCol', 'Kolom Tanggal'],
                      ['typeCol', 'Kolom Jenis (Masuk/Keluar)'],
                      ['amountCol', 'Kolom Nominal *'],
                      ['categoryCol', 'Kolom Kategori'],
                      ['walletCol', 'Kolom Dompet'],
                      ['noteCol', 'Kolom Catatan'],
                    ] as Array<[keyof ImportColumnMapping, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-muted">{label}</span>
                      <select
                        value={mapping[key]}
                        onChange={(e) =>
                          setMapping((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                        }
                        className="min-h-[40px] rounded-xl border border-line bg-canvas px-2.5 text-xs font-medium text-ink"
                      >
                        <option value={-1}>— Tidak Dipetakan —</option>
                        {currentSheet.headers.map((h, idx) => (
                          <option key={`${key}-${idx}`} value={idx}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>

                {/* Fallback Defaults */}
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-canvas/80 p-3.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-muted">Dompet Bawaan (jika kolom dompet kosong)</span>
                    <select
                      value={effectiveDefaultWalletId}
                      onChange={(e) => setDefaultWalletId(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
                    >
                      {activeWallets.map((w) => (
                        <option key={w.wallet_id} value={w.wallet_id}>
                          {w.name} ({w.ownership_type === 'SHARED' ? 'Bersama' : 'Pribadi'})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-muted">Jenis Bawaan (jika kolom jenis kosong)</span>
                    <select
                      value={defaultType}
                      onChange={(e) => setDefaultType(e.target.value as TransactionType)}
                      className="min-h-[40px] rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
                    >
                      <option value="EXPENSE">Pengeluaran</option>
                      <option value="INCOME">Pemasukan</option>
                    </select>
                  </label>
                </div>

                {/* Validation Summary Pills */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-pastel-sky-line bg-pastel-sky/45 p-3">
                    <span className="text-[11px] font-semibold text-pastel-sky-ink">Siap Diimpor</span>
                    <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
                      {validation.validRows.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-pastel-sage-line bg-pastel-sage/45 p-3">
                    <span className="text-[11px] font-semibold text-pastel-sage-ink">Total Masuk</span>
                    <p className="mt-0.5 truncate text-sm font-bold text-pastel-sage-ink tabular-nums">
                      {formatIdr(validation.totalIncome)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-pastel-blush-line bg-pastel-blush/45 p-3">
                    <span className="text-[11px] font-semibold text-pastel-blush-ink">Total Keluar</span>
                    <p className="mt-0.5 truncate text-sm font-bold text-pastel-blush-ink tabular-nums">
                      {formatIdr(validation.totalExpense)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3">
                    <span className="text-[11px] font-semibold text-muted">Dilewati</span>
                    <p className="mt-0.5 text-lg font-bold text-muted tabular-nums">
                      {validation.skippedRows.length}
                    </p>
                  </div>
                </div>

                {/* Preview Table */}
                {validation.validRows.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-elevated text-[11px] font-semibold text-muted">
                        <tr>
                          <th className="px-3 py-2">Tanggal</th>
                          <th className="px-3 py-2">Jenis</th>
                          <th className="px-3 py-2">Dompet</th>
                          <th className="px-3 py-2">Kategori</th>
                          <th className="px-3 py-2 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-surface">
                        {validation.validRows.slice(0, 6).map((r) => (
                          <tr key={r.idempotency_key}>
                            <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                              {r.occurred_at.slice(0, 10)}
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              <span
                                className={
                                  r.tx_type === 'INCOME'
                                    ? 'text-income'
                                    : r.tx_type === 'TRANSFER'
                                    ? 'text-accent'
                                    : 'text-expense'
                                }
                              >
                                {r.tx_type === 'INCOME'
                                  ? 'Masuk'
                                  : r.tx_type === 'TRANSFER'
                                  ? 'Transfer'
                                  : 'Keluar'}
                              </span>
                            </td>
                            <td className="max-w-[120px] truncate px-3 py-2 text-ink">{r.wallet_name}</td>
                            <td className="max-w-[130px] truncate px-3 py-2 text-muted">
                              {r.category_label}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums text-ink">
                              {formatIdr(r.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {validation.validRows.length > 6 && (
                      <div className="border-t border-line bg-canvas px-3 py-1.5 text-center text-[11px] text-muted">
                        + {validation.validRows.length - 6} baris transaksi lainnya siap dimasukkan
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 'importing' && (
              <div className="flex flex-col items-center gap-4 py-8 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pastel-peach text-accent">
                  <MatIcon name="sync" size={30} className="animate-spin" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-ink">Menyinkronkan Transaksi ke Database...</h3>
                  <p className="mt-1 text-xs text-muted">
                    Memproses {progress.current} dari {progress.total} transaksi (saldo &amp; sheet diperbarui otomatis)
                  </p>
                </div>
                <div className="h-3 w-full max-w-md overflow-hidden rounded-full bg-elevated">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-200"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="text-xs font-semibold text-muted tabular-nums">
                  Berhasil: {progress.success} · Gagal: {progress.failed}
                </p>
              </div>
            )}

            {step === 'done' && (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pastel-sage text-pastel-sage-ink">
                  <MatIcon name="check_circle" size={32} filled />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Impor Transaksi Selesai!</h3>
                  <p className="mt-1 text-xs text-muted">
                    <strong>{progress.success}</strong> transaksi masuk ke {storageLabel}
                    {progress.failed > 0 ? `, ${progress.failed} baris gagal.` : '.'}
                  </p>
                </div>
                {failedSamples.length > 0 && (
                  <div className="w-full rounded-xl border border-danger/25 bg-danger/10 p-3 text-left text-xs text-danger">
                    {failedSamples.map((msg, i) => (
                      <p key={i}>• {msg}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-canvas px-5 py-3.5 sm:px-6">
            {step === 'map' ? (
              <>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
                >
                  <MatIcon name="arrow_back" size={16} />
                  <span>Ganti File</span>
                </button>
                <button
                  type="button"
                  disabled={!validation || validation.validRows.length === 0}
                  onClick={() => void handleStartImport()}
                  className="tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  <MatIcon name="cloud_upload" size={18} />
                  <span>Impor {validation?.validRows.length || 0} Transaksi</span>
                </button>
              </>
            ) : step === 'done' ? (
              <button
                type="button"
                onClick={handleClose}
                className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-on"
              >
                <span>Selesai &amp; Lihat Transaksi</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                disabled={step === 'importing'}
                className="ml-auto inline-flex min-h-[40px] items-center rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-muted hover:text-ink disabled:opacity-40"
              >
                Tutup
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
    </ModalPortal>
  );
}
