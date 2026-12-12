import { useMemo, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import { generateZeroCasaGmailBridgeScript } from '../../lib/gmailBridgeScript';
import { scanBankTextSmart, type GeminiScanResult } from '../../lib/geminiReceiptScanner';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr } from '../../lib/format';
import type { CategoryConfig, WalletRecord } from '../../types/contract';

interface GmailZeroCasaModalProps {
  open: boolean;
  onClose: () => void;
  familyName?: string | null;
  spreadsheetId?: string | null;
  wallets: WalletRecord[];
  categories: CategoryConfig[];
  onDraftCreated?: () => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function GmailZeroCasaModal({
  open,
  onClose,
  familyName,
  spreadsheetId,
  wallets,
  categories,
  onDraftCreated,
  showToast,
}: GmailZeroCasaModalProps) {
  const [tab, setTab] = useState<'bridge' | 'paste'>('bridge');
  const [lookbackDays, setLookbackDays] = useState<number>(7);
  const [intervalMinutes, setIntervalMinutes] = useState<number>(15);
  const [copied, setCopied] = useState(false);

  // Quick paste state
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [parsed, setParsed] = useState<GeminiScanResult | null>(null);

  const scriptCode = useMemo(
    () =>
      generateZeroCasaGmailBridgeScript({
        familyName: familyName || undefined,
        spreadsheetId,
        lookbackDays,
        intervalMinutes,
      }),
    [familyName, spreadsheetId, lookbackDays, intervalMinutes]
  );

  if (!open) return null;

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      showToast('Kode Apps Script Gmail berhasil disalin!', 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Gagal menyalin otomatis. Silakan blok & salin manual.', 'error');
    }
  };

  const handleAnalyzeText = async () => {
    if (!rawText.trim()) {
      showToast('Tempel dulu teks email atau SMS notifikasi bank.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await scanBankTextSmart(rawText, {
        categories: categories.filter((c) => c.is_active).map((c) => ({
          key: c.category_key,
          label: c.label,
          kind: c.kind,
        })),
        wallets: wallets.filter((w) => w.status === 'ACTIVE').map((w) => ({
          id: w.wallet_id,
          name: w.name,
        })),
      });
      setParsed(res);
      if (res.amount <= 0) {
        showToast('Nominal Rupiah belum terbaca otomatis. Pastikan format "Rp ..." ada di teks.', 'info');
      } else {
        showToast(
          res.engine === 'GEMINI_AI'
            ? 'Berhasil dianalisa oleh Gemini AI!'
            : 'Berhasil dianalisa oleh parser bank lokal.',
          'success'
        );
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveToInboxDraft = async () => {
    if (!parsed || parsed.amount <= 0) {
      showToast('Nominal transaksi belum valid.', 'error');
      return;
    }
    setSavingDraft(true);
    try {
      const activeWallets = wallets.filter((w) => w.status === 'ACTIVE');
      const matchedWallet =
        activeWallets.find(
          (w) =>
            parsed.suggested_wallet_name &&
            w.name.toLowerCase().includes(parsed.suggested_wallet_name.toLowerCase())
        ) || activeWallets[0];

      const res = await callGas<{ deduplicated?: boolean }>('draft.create', {
        source_type: parsed.engine === 'GEMINI_AI' ? 'GEMINI_SCAN' : 'GMAIL_BRIDGE',
        detected_wallet_id: matchedWallet?.wallet_id || '',
        tx_type: parsed.tx_type,
        amount: parsed.amount,
        occurred_at: parsed.occurred_at,
        merchant_or_note: parsed.merchant_or_note,
        suggested_category_key: parsed.suggested_category_key,
        raw_snippet: rawText.trim().slice(0, 180),
      });

      if (isGasSuccess(res)) {
        showToast(
          res.data.deduplicated
            ? 'Notifikasi ini sudah pernah masuk ke Inbox Draft.'
            : 'Masuk ke Inbox Draft! Silakan tinjau & setujui.',
          'success'
        );
        setRawText('');
        setParsed(null);
        onDraftCreated?.();
        onClose();
      } else {
        showToast(res.message || 'Gagal menyimpan ke Inbox Draft.', 'error');
      }
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Otomatisasi Gmail Bebas CASA"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card-surface flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink">
              <MatIcon name="verified_user" size={14} />
              <span>100% Privat &amp; Bebas Audit CASA</span>
            </div>
            <h2 className="text-base font-bold text-ink sm:text-lg">
              Auto-Scan Transaksi Gmail &amp; Notifikasi Bank
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="tactile flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex gap-2 border-b border-line bg-canvas/70 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('bridge')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
              tab === 'bridge' ? 'bg-accent text-white shadow-xs' : 'bg-surface text-muted hover:text-ink'
            }`}
          >
            <MatIcon name="mail" size={15} />
            <span>Auto-Scan Gmail (Apps Script)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('paste')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
              tab === 'paste' ? 'bg-accent text-white shadow-xs' : 'bg-surface text-muted hover:text-ink'
            }`}
          >
            <MatIcon name="content_paste_go" size={15} />
            <span>Tempel Teks Email / SMS Bank</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {tab === 'bridge' ? (
            <>
              <div className="rounded-2xl border border-line bg-elevated/60 p-3.5 text-xs leading-relaxed text-muted">
                <strong className="text-ink">Kenapa lewat Apps Script di Spreadsheet Anda sendiri?</strong>{' '}
                Karena email transaksi bank tidak pernah melewati server Sakuruma, privasi keluarga terjaga penuh,
                dan aplikasi tidak memerlukan izin OAuth Gmail berbayar (CASA Tier 2). Setiap mutasi BCA, Mandiri, BRI,
                BNI, GoPay, OVO, DANA, ShopeePay, hingga QRIS otomatis masuk ke tab{' '}
                <code className="font-mono font-semibold text-ink">INBOX_DRAFTS</code> dan langsung tampil di halaman{' '}
                <strong className="text-ink">Inbox Draft</strong>.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-medium text-ink">
                  <span>Rentang Email Awal</span>
                  <select
                    value={lookbackDays}
                    onChange={(e) => setLookbackDays(Number(e.target.value))}
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                  >
                    <option value={3}>3 hari terakhir</option>
                    <option value={7}>7 hari terakhir (Disarankan)</option>
                    <option value={14}>14 hari terakhir</option>
                    <option value={30}>30 hari terakhir</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-ink">
                  <span>Interval Cek Otomatis</span>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                  >
                    <option value={10}>Setiap 10 menit</option>
                    <option value={15}>Setiap 15 menit (Disarankan)</option>
                    <option value={30}>Setiap 30 menit</option>
                  </select>
                </label>
              </div>

              <ol className="list-decimal space-y-1.5 pl-5 text-xs text-ink">
                <li>
                  Buka Google Spreadsheet Sakuruma Anda
                  {spreadsheetId ? (
                    <>
                      {' '}
                      (
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-accent underline"
                      >
                        Buka Spreadsheet Sekarang
                      </a>
                      ).
                    </>
                  ) : (
                    ' di Google Drive.'
                  )}
                </li>
                <li>
                  Klik menu <strong>Ekstensi (Extensions) → Apps Script</strong>.
                </li>
                <li>
                  Hapus isi default, tempel kode di bawah, lalu klik <strong>Simpan (Ctrl+S)</strong>.
                </li>
                <li>
                  Pilih fungsi <code className="rounded bg-elevated px-1 font-mono">testSakurumaGmailScan</code> dulu,
                  klik <strong>Jalankan (Run)</strong>, lalu setujui izin akun Google Anda.
                </li>
                <li>
                  Setelah log menampilkan <strong>SELESAI</strong>, pilih{' '}
                  <code className="rounded bg-elevated px-1 font-mono">setupSakurumaGmailTrigger</code> lalu klik{' '}
                  <strong>Jalankan (Run)</strong> agar scan berjalan otomatis.
                </li>
              </ol>

              <div className="rounded-2xl border border-amber-300/60 bg-amber-50/70 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100">
                <strong>Muncul &ldquo;Terjadi error tak dikenal, coba lagi nanti&rdquo;?</strong> Biasanya terjadi saat
                browser login lebih dari 1 akun Google sekaligus. Buka Google Spreadsheet lewat mode{' '}
                <strong>Samaran / Incognito</strong> dengan <strong>1 akun Google saja</strong> (pemilik Spreadsheet),
                lalu jalankan ulang.
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">SakurumaGmailBridge.gs</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyScript()}
                    className="tactile inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <MatIcon name={copied ? 'check' : 'content_copy'} size={15} />
                    <span>{copied ? 'Tersalin!' : 'Salin Kode Apps Script'}</span>
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-2xl border border-line bg-[#191715] p-3.5 font-mono text-[11px] leading-relaxed text-[#F5EFE8]">
                  {scriptCode}
                </pre>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted">
                Salin isi email notifikasi bank, pesan WhatsApp mutasi, atau SMS transfer, lalu tempel di bawah ini.
                Sakuruma akan mengekstrak nominal, kategori, dan dompetnya secara otomatis.
              </p>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Contoh: Transaksi QRIS di Kopi Kenangan sebesar Rp 42.000 melalui myBCA berhasil pada 11/12/2026..."
                className="w-full rounded-2xl border border-line bg-canvas p-3 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={analyzing || !rawText.trim()}
                  onClick={() => void handleAnalyzeText()}
                  className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <MatIcon name="auto_awesome" size={16} />
                  <span>{analyzing ? 'Menganalisa...' : 'Analisa Transaksi'}</span>
                </button>
              </div>

              {parsed && (
                <div className="space-y-3 rounded-2xl border border-line bg-elevated/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">Hasil Ekstraksi</span>
                    <span className="rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink">
                      {parsed.engine === 'GEMINI_AI' ? 'Gemini AI' : 'Parser Lokal Cepat'} • {parsed.confidence}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-surface p-2.5">
                      <div className="text-[11px] text-muted">Nominal</div>
                      <div className="font-bold text-ink tabular-nums">{formatIdr(parsed.amount)}</div>
                    </div>
                    <div className="rounded-xl bg-surface p-2.5">
                      <div className="text-[11px] text-muted">Jenis</div>
                      <div className="font-bold text-ink">{parsed.tx_type}</div>
                    </div>
                    <div className="col-span-2 rounded-xl bg-surface p-2.5">
                      <div className="text-[11px] text-muted">Merchant / Catatan</div>
                      <div className="font-semibold text-ink">{parsed.merchant_or_note}</div>
                    </div>
                  </div>
                  {parsed.warning && <p className="text-[11px] text-muted">{parsed.warning}</p>}
                  <button
                    type="button"
                    disabled={savingDraft || parsed.amount <= 0}
                    onClick={() => void handleSaveToInboxDraft()}
                    className="tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-income px-4 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <MatIcon name="move_to_inbox" size={16} />
                    <span>{savingDraft ? 'Menyimpan...' : 'Masukkan ke Inbox Draft'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
