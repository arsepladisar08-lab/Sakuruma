import { useBodyScrollLock } from '../ui/ModalPortal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, getSessionToken, isDevSandboxToken, isGasSuccess } from '../../lib/gasClient';
import { parseQuickTxLine } from '../../lib/journeyStore';
import { formatIdr, getTodayDateKey } from '../../lib/format';
import { fetchFamilyLicenseAndSyiar } from '../../lib/lifetimeAndSyiar';
import { evaluateLifetimeAccess } from '../../lib/lifetimeGate';
import { parseVoiceTranscriptWithGemini } from '../../lib/geminiVoiceParser';
import { MatIcon } from '../ui/StitchGraphics';
import { SPRING_SNAPPY, EASE_PREMIUM } from '../ui/MotionPrimitives';
import type { WalletRecord } from '../../types/contract';

interface QuickEntryFloatingBarProps {
  open: boolean;
  onClose: () => void;
  onOpenFullForm: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

const QUICK_PRESETS = [
  { label: 'Kopi 25rb', value: 'kopi 25rb' },
  { label: 'Makan 35rb', value: 'makan siang 35rb' },
  { label: 'Sedekah 20rb', value: 'sedekah subuh 20rb' },
  { label: '+Bonus 500rb', value: '+bonus 500rb' },
];

export function QuickEntryFloatingBar({
  open,
  onClose,
  onOpenFullForm,
}: QuickEntryFloatingBarProps) {
  useBodyScrollLock(open);
  const { user, showToast, triggerRefresh, setActiveTab } = useApp();
  const [lineInput, setLineInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [canUseVoiceAi, setCanUseVoiceAi] = useState<boolean>(() =>
    isDevSandboxToken(getSessionToken())
  );
  const [listening, setListening] = useState(false);
  const [aiParsingVoice, setAiParsingVoice] = useState(false);
  const [voiceUsedGemini, setVoiceUsedGemini] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalTranscriptRef = useRef<string>('');

  useEffect(() => {
    if (!open) {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      setListening(false);
      setAiParsingVoice(false);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    let cancelled = false;
    setLoadingWallets(true);
    void callGas<{ wallets?: WalletRecord[] }>('wallet.list', { include_archived: false })
      .then((res) => {
        if (cancelled) return;
        if (isGasSuccess(res) && Array.isArray(res.data?.wallets)) {
          setWallets(res.data.wallets);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingWallets(false);
      });

    // Cek hak akses Paket Berbayar untuk fitur Speech-to-Text + Gemini AI
    if (isDevSandboxToken(getSessionToken())) {
      setCanUseVoiceAi(true);
    } else if (user?.family_id) {
      void fetchFamilyLicenseAndSyiar(user.family_id).then((info) => {
        if (cancelled || !info) return;
        const evalRes = evaluateLifetimeAccess({
          licenseTier: info.license_tier,
          familyCreatedAt: info.family_created_at,
          accountCreatedAt: user.created_at,
        });
        setCanUseVoiceAi(evalRes.canUseVoiceQuickEntry);
      });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, user?.family_id, user?.created_at]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsed = useMemo(() => parseQuickTxLine(lineInput), [lineInput]);

  const activeWallets = useMemo(
    () => wallets.filter((w) => w.status === 'ACTIVE' && !w.is_read_only),
    [wallets]
  );

  const matchedWallet = useMemo(() => {
    if (!activeWallets.length) return null;
    if (parsed?.walletHint) {
      const hit = activeWallets.find((w) => w.name.toLowerCase().includes(parsed.walletHint!));
      if (hit) return hit;
    }
    return activeWallets[0];
  }, [activeWallets, parsed?.walletHint]);

  const handleToggleVoice = () => {
    if (!canUseVoiceAi) {
      showToast(
        'Catat Cepat Suara (Speech-to-Text + Gemini AI) khusus Paket Berbayar. Upgrade di menu Penyimpanan & Akses.',
        'info'
      );
      onClose();
      setActiveTab('storage');
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      return;
    }

    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      showToast(
        'Browser ini belum mendukung rekaman suara (SpeechRecognition). Gunakan Chrome / Edge / Safari terbaru.',
        'error'
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = 'id-ID';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalTranscriptRef.current = '';
    setVoiceUsedGemini(false);

    rec.onresult = (ev) => {
      let combined = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        combined += ev.results[i][0]?.transcript || '';
      }
      finalTranscriptRef.current = combined.trim();
      setLineInput(finalTranscriptRef.current);
    };

    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === 'not-allowed') {
        showToast('Izin mikrofon ditolak. Aktifkan izin mikrofon pada browser Anda.', 'error');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        showToast('Gagal menangkap suara. Coba ucapkan lebih jelas.', 'error');
      }
    };

    rec.onend = () => {
      setListening(false);
      const spoken = finalTranscriptRef.current.trim();
      if (!spoken) return;

      setAiParsingVoice(true);
      void parseVoiceTranscriptWithGemini(
        spoken,
        activeWallets.map((w) => ({ id: w.wallet_id, name: w.name }))
      )
        .then((res) => {
          if (res.ok && res.quickLine) {
            setLineInput(res.quickLine);
            setVoiceUsedGemini(res.usedGemini);
          }
        })
        .finally(() => {
          setAiParsingVoice(false);
          inputRef.current?.focus();
        });
    };

    recognitionRef.current = rec;
    try {
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast('Tidak dapat memulai mikrofon saat ini.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) {
      showToast('Ketik nama & nominal dulu, misal: "kopi 25rb bca" atau "+bonus 500rb".', 'info');
      return;
    }
    if (!matchedWallet) {
      showToast(
        loadingWallets
          ? 'Sedang memuat daftar dompet, tunggu sebentar...'
          : 'Belum ada dompet aktif. Tambahkan dompet terlebih dahulu.',
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      const res = await callGas(
        'tx.create',
        {
          tx_type: parsed.tx_type,
          wallet_id: matchedWallet.wallet_id,
          category_key: parsed.categoryKey,
          amount: parsed.amount,
          occurred_at: `${getTodayDateKey()}T12:00:00.000Z`,
          note: parsed.note,
        },
        { idempotencyKey: `quickfab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` }
      );
      if (isGasSuccess(res)) {
        setLineInput('');
        setVoiceUsedGemini(false);
        if (res.code === 'QUEUED_OFFLINE') {
          showToast(
            res.message ||
              'Sedang offline — transaksi disimpan di antrean dan otomatis terkirim saat sinyal kembali.',
            'info'
          );
          onClose();
          return;
        }
        showToast(
          `Tercatat kilat: ${parsed.note} (${formatIdr(parsed.amount)}) di ${matchedWallet.name}.`,
          'success'
        );
        triggerRefresh();
        onClose();
      } else {
        showToast(res.message || 'Gagal mencatat transaksi cepat.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_PREMIUM }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-dark-background/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Catat Cepat 1-Baris"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            className="fixed inset-x-3 bottom-[84px] z-50 mx-auto max-w-lg rounded-3xl border border-line bg-surface p-4 shadow-2xl md:bottom-6 md:left-auto md:right-6 md:w-[460px]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <MatIcon name="bolt" size={16} filled />
                </span>
                <div>
                  <h2 className="text-xs font-extrabold text-ink">Catat Cepat 1-Baris</h2>
                  <p className="text-[10px] text-muted">
                    Ketik cepat atau ucapkan via Suara AI Gemini · bisa offline
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullForm();
                  }}
                  className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
                >
                  Form Lengkap
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup catat cepat"
                  className="tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
                >
                  <MatIcon name="close" size={15} />
                </button>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 flex flex-col gap-2.5">
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={lineInput}
                  onChange={(e) => {
                    setLineInput(e.target.value);
                    setVoiceUsedGemini(false);
                  }}
                  placeholder={
                    listening
                      ? 'Mendengarkan... ucapkan transaksi Anda'
                      : 'Misal: "kopi 25rb bca" atau tekan mikrofon'
                  }
                  className="min-h-[44px] flex-1 rounded-2xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />

                {/* Speech-to-Text + Gemini AI Button (Khusus Paket Berbayar) */}
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={aiParsingVoice || saving}
                  aria-label={
                    canUseVoiceAi
                      ? listening
                        ? 'Hentikan rekaman suara'
                        : 'Catat dengan suara (Gemini AI)'
                      : 'Catat dengan suara (Khusus Paket Berbayar)'
                  }
                  title={
                    canUseVoiceAi
                      ? 'Catat Cepat Suara + Gemini AI'
                      : 'Khusus Paket Berbayar (Upgrade di Penyimpanan & Akses)'
                  }
                  className={`tactile relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-all ${
                    listening
                      ? 'border-expense bg-expense text-white ring-4 ring-expense/25'
                      : aiParsingVoice
                      ? 'border-accent bg-accent-soft text-accent'
                      : canUseVoiceAi
                      ? 'border-line bg-elevated text-ink hover:border-accent hover:bg-accent-soft hover:text-accent'
                      : 'border-pastel-butter-line bg-pastel-butter/60 text-pastel-butter-ink'
                  }`}
                >
                  <MatIcon
                    name={aiParsingVoice ? 'auto_awesome' : listening ? 'graphic_eq' : 'mic'}
                    size={19}
                    filled={listening}
                    className={listening || aiParsingVoice ? 'animate-pulse' : ''}
                  />
                  {!canUseVoiceAi && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-1 -top-1 rounded-full bg-[#221F1D] px-1 py-0.5 text-[8px] font-extrabold leading-none text-[#E7B354]"
                    >
                      PRO
                    </span>
                  )}
                </button>

                <button
                  type="submit"
                  disabled={saving || aiParsingVoice || !parsed}
                  className="tactile inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm disabled:opacity-45"
                >
                  <MatIcon name={saving ? 'hourglass_top' : 'send'} size={16} />
                  <span>{saving ? '...' : 'Catat'}</span>
                </button>
              </div>

              {(listening || aiParsingVoice) && (
                <div className="flex items-center gap-2 rounded-xl bg-accent-soft/60 px-3 py-1.5 text-[11px] font-semibold text-accent">
                  <MatIcon name={listening ? 'mic' : 'auto_awesome'} size={14} className="animate-pulse" />
                  <span>
                    {listening
                      ? 'Sedang mendengarkan... contoh: "beli kopi susu tiga puluh lima ribu pakai gopay"'
                      : 'Merapikan catatan suara dengan Gemini AI...'}
                  </span>
                </div>
              )}

              {/* Pratinjau Parsing Langsung */}
              {parsed ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/60 px-3 py-2 text-[11px] text-pastel-sage-ink">
                  {voiceUsedGemini && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#221F1D] px-2 py-0.5 text-[9px] font-extrabold text-[#E7B354]">
                      <MatIcon name="auto_awesome" size={10} filled />
                      <span>Gemini AI</span>
                    </span>
                  )}
                  <span className="font-bold">
                    {parsed.tx_type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                  <span>·</span>
                  <span className="font-extrabold tabular-nums">{formatIdr(parsed.amount)}</span>
                  <span>·</span>
                  <span className="truncate font-semibold">{parsed.note}</span>
                  {matchedWallet && (
                    <>
                      <span>·</span>
                      <span className="rounded-full bg-surface/80 px-2 py-0.5 text-[10px] font-bold text-ink">
                        {matchedWallet.name}
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setLineInput(p.value);
                        inputRef.current?.focus();
                      }}
                      className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-muted hover:border-accent/50 hover:text-ink"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
