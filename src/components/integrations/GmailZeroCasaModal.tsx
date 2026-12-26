import { ModalPortal } from '../ui/ModalPortal';
import { useMemo, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import {
  extractSpreadsheetIdFromInput,
  generateZeroCasaGmailBridgeScript,
  type GmailBridgeAccountMode,
} from '../../lib/gmailBridgeScript';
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

const MEMBER_PRESETS = ['Istri', 'Suami', 'Anak', 'Orang Tua'];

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
  const [accountMode, setAccountMode] = useState<GmailBridgeAccountMode>('owner');
  const [memberLabel, setMemberLabel] = useState<string>('Istri');
  const [ownerTag, setOwnerTag] = useState<string>('');
  const [manualSpreadsheetInput, setManualSpreadsheetInput] = useState<string>('');
  const [lookbackDays, setLookbackDays] = useState<number>(7);
  const [intervalMinutes, setIntervalMinutes] = useState<number>(15);
  const [copied, setCopied] = useState(false);

  // Quick paste state
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [parsed, setParsed] = useState<GeminiScanResult | null>(null);

  const effectiveSpreadsheetId = useMemo(() => {
    const manual = extractSpreadsheetIdFromInput(manualSpreadsheetInput);
    if (manual) return manual;
    return extractSpreadsheetIdFromInput(spreadsheetId || '');
  }, [manualSpreadsheetInput, spreadsheetId]);

  const activeMemberLabel = accountMode === 'partner' ? memberLabel.trim() || 'Pasangan' : ownerTag.trim();

  const scriptCode = useMemo(
    () =>
      generateZeroCasaGmailBridgeScript({
        familyName: familyName || undefined,
        spreadsheetId: effectiveSpreadsheetId,
        lookbackDays,
        intervalMinutes,
        accountMode,
        memberLabel: activeMemberLabel,
      }),
    [familyName, effectiveSpreadsheetId, lookbackDays, intervalMinutes, accountMode, activeMemberLabel]
  );

  if (!open) return null;

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      showToast(
        accountMode === 'partner'
          ? `Kode Apps Script untuk ${activeMemberLabel} berhasil disalin!`
          : 'Kode Apps Script Gmail berhasil disalin!',
        'success'
      );
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Gagal menyalin otomatis. Silakan blok & salin manual.', 'error');
    }
  };

  const handleSharePartnerSteps = () => {
    const label = activeMemberLabel || 'Pasangan';
    const text = [
      `Halo ${label}, ini langkah singkat pasang Auto-Scan Gmail untuk ${familyName || 'Ruang Keluarga Sakuruma'}:`,
      '1. Pastikan Spreadsheet Sakuruma sudah dibagikan (Share) ke email Google kamu sebagai Editor.',
      '2. Buka https://script.new lewat mode Incognito (login 1 akun Google kamu saja).',
      '3. Tempel kode Apps Script yang aku kirimkan, lalu simpan (Ctrl+S).',
      '4. Jalankan "testSakurumaGmailScan" dan setujui izin, lalu jalankan "setupSakurumaGmailTrigger".',
    ].join('\n');
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleAnalyzeText = async () => {
    if (!rawText.trim()) {
      showToast('Tempel dulu teks email atau SMS notifikasi bank.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await scanBankTextSmart(rawText, {
        categories: categories
          .filter((c) => c.is_active)
          .map((c) => ({
            key: c.category_key,
            label: c.label,
            kind: c.kind,
          })),
        wallets: wallets
          .filter((w) => w.status === 'ACTIVE')
          .map((w) => ({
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
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Otomatisasi Gmail Bebas CASA"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 backdrop-blur-xs sm:p-6"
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
              <span>100% Privat, Bebas CASA &amp; Multi-Anggota</span>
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
              {/* Account Mode Switcher: Owner vs Partner/Family */}
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-canvas/80 p-1.5">
                <button
                  type="button"
                  onClick={() => setAccountMode('owner')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                    accountMode === 'owner'
                      ? 'bg-surface text-ink shadow-xs ring-1 ring-line'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <MatIcon name="person" size={15} />
                  <span>Akun Utama (Pemilik)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountMode('partner')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                    accountMode === 'partner'
                      ? 'bg-pastel-rose text-pastel-rose-ink shadow-xs ring-1 ring-pastel-rose-ink/15'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <MatIcon name="diversity_1" size={15} />
                  <span>Pasangan / Keluarga</span>
                </button>
              </div>

              {accountMode === 'partner' ? (
                <div className="space-y-3 rounded-2xl border border-pastel-rose-ink/15 bg-pastel-rose/35 p-3.5">
                  <div className="flex items-start gap-2 text-xs leading-relaxed text-ink">
                    <MatIcon name="favorite" size={16} className="mt-0.5 shrink-0 text-pastel-rose-ink" />
                    <div>
                      <strong>Auto-Scan Khusus Email Pasangan / Keluarga:</strong> Setiap anggota keluarga memasang
                      skrip mandiri di akun Google masing-masing lewat <code className="font-mono">script.new</code>.
                      Email pribadi tetap 100% privat, namun notifikasi banknya otomatis masuk ke{' '}
                      <strong>Inbox Draft</strong> bersama dengan penanda{' '}
                      <code className="rounded bg-surface/80 px-1 font-mono font-semibold">[{activeMemberLabel}]</code>.
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-ink">Label Penanda di Inbox Draft</div>
                    <div className="flex flex-wrap gap-1.5">
                      {MEMBER_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setMemberLabel(preset)}
                          className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                            memberLabel === preset
                              ? 'bg-ink text-canvas'
                              : 'border border-line bg-surface text-muted hover:text-ink'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={memberLabel}
                        onChange={(e) => setMemberLabel(e.target.value)}
                        placeholder="Atau ketik nama..."
                        maxLength={24}
                        className="min-w-[130px] flex-1 rounded-full border border-line bg-surface px-3 py-1 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  {!spreadsheetId && (
                    <label className="block space-y-1 text-[11px] font-semibold text-ink">
                      <span>URL atau ID Spreadsheet &ldquo;Sakuruma Database&rdquo;</span>
                      <input
                        type="text"
                        value={manualSpreadsheetInput}
                        onChange={(e) => setManualSpreadsheetInput(e.target.value)}
                        placeholder="Tempel link Google Sheets atau ID Spreadsheet..."
                        className="min-h-[38px] w-full rounded-xl border border-line bg-surface px-3 font-mono text-[11px] text-ink placeholder:font-sans placeholder:text-muted focus:border-accent focus:outline-none"
                      />
                    </label>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 rounded-2xl border border-line bg-elevated/60 p-3.5 text-xs leading-relaxed text-muted">
                  <div>
                    <strong className="text-ink">Kenapa lewat Apps Script di Spreadsheet Anda sendiri?</strong> Karena
                    email transaksi bank tidak pernah melewati server Sakuruma, privasi keluarga terjaga penuh, dan
                    aplikasi tidak memerlukan izin OAuth Gmail berbayar (CASA Tier 2).
                  </div>
                  <label className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-ink">
                    <span className="font-semibold">Label Penanda (opsional):</span>
                    <input
                      type="text"
                      value={ownerTag}
                      onChange={(e) => setOwnerTag(e.target.value)}
                      placeholder="Contoh: Suami (kosongkan jika tanpa label)"
                      maxLength={24}
                      className="min-w-[200px] flex-1 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>
              )}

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

              {accountMode === 'partner' ? (
                <ol className="list-decimal space-y-1.5 pl-5 text-xs text-ink">
                  <li>
                    Pemilik Spreadsheet buka file <strong>Sakuruma Database</strong>
                    {effectiveSpreadsheetId ? (
                      <>
                        {' '}
                        (
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${effectiveSpreadsheetId}/edit`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-accent underline"
                        >
                          Buka &amp; Bagikan
                        </a>
                        )
                      </>
                    ) : null}
                    , klik <strong>Bagikan (Share)</strong> → tambahkan email Google {activeMemberLabel} sebagai{' '}
                    <strong>Editor</strong>.
                  </li>
                  <li>
                    Di HP/laptop {activeMemberLabel}, buka mode <strong>Samaran/Incognito</strong> (login 1 akun Google
                    saja), lalu buka{' '}
                    <a
                      href="https://script.new"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-accent underline"
                    >
                      https://script.new
                    </a>
                    .
                  </li>
                  <li>
                    Hapus isi default, tempel kode di bawah (<strong>SPREADSHEET_ID</strong> &amp; label{' '}
                    <strong>[{activeMemberLabel}]</strong> sudah otomatis terisi), lalu klik{' '}
                    <strong>Simpan (Ctrl+S)</strong>.
                  </li>
                  <li>
                    Pilih fungsi <code className="rounded bg-elevated px-1 font-mono">testSakurumaGmailScan</code> →{' '}
                    <strong>Jalankan</strong> dan setujui izin. Setelah log menampilkan <strong>SELESAI</strong>,
                    jalankan <code className="rounded bg-elevated px-1 font-mono">setupSakurumaGmailTrigger</code>.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-1.5 pl-5 text-xs text-ink">
                  <li>
                    Buka Google Spreadsheet Sakuruma Anda
                    {effectiveSpreadsheetId ? (
                      <>
                        {' '}
                        (
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${effectiveSpreadsheetId}/edit`}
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
              )}

              <div className="rounded-2xl border border-amber-300/60 bg-amber-50/70 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100">
                <strong>Muncul &ldquo;Terjadi error tak dikenal, coba lagi nanti&rdquo;?</strong> Biasanya terjadi saat
                browser login lebih dari 1 akun Google sekaligus. Buka lewat mode <strong>Samaran / Incognito</strong>{' '}
                dengan <strong>1 akun Google saja</strong>, lalu jalankan ulang.
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {accountMode === 'partner'
                      ? `SakurumaGmailBridge-${activeMemberLabel.replace(/\s+/g, '')}.gs`
                      : 'SakurumaGmailBridge.gs'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {accountMode === 'partner' && (
                      <button
                        type="button"
                        onClick={handleSharePartnerSteps}
                        className="tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-elevated"
                      >
                        <MatIcon name="share" size={14} />
                        <span>Kirim Panduan WA</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyScript()}
                      className="tactile inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <MatIcon name={copied ? 'check' : 'content_copy'} size={15} />
                      <span>
                        {copied
                          ? 'Tersalin!'
                          : accountMode === 'partner'
                            ? `Salin Kode (${activeMemberLabel})`
                            : 'Salin Kode Apps Script'}
                      </span>
                    </button>
                  </div>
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
    </ModalPortal>
  );
}
