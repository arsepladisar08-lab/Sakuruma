import { useBodyScrollLock } from '../ui/ModalPortal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, getSessionToken, isDevSandboxToken, isGasSuccess } from '../../lib/gasClient';
import { parseQuickTxLine } from '../../lib/journeyStore';
import { formatIdr, getTodayDateKey } from '../../lib/format';
import { fetchFamilyLicenseAndSyiar } from '../../lib/lifetimeAndSyiar';
import {
  VOICE_TASTE_MAX_TRIES,
  canTriggerVoiceEntry,
  evaluateLifetimeAccess,
  getRemainingVoiceTasteTries,
  incrementVoiceTasteUsage,
} from '../../lib/lifetimeGate';
import { parseVoiceTranscriptWithGemini } from '../../lib/geminiVoiceParser';
import { getSoftGateEditorialCopy } from '../../lib/gentleAlertCopy';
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
  onspeechend?: (() => void) | null;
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
  const voiceScopeId = user?.family_id || user?.user_id || 'guest';
  const [voiceTasteRemaining, setVoiceTasteRemaining] = useState<number>(() =>
    getRemainingVoiceTasteTries(voiceScopeId)
  );
  const [showVoiceUpgradeSheet, setShowVoiceUpgradeSheet] = useState(false);
  const [listening, setListening] = useState(false);
  const [aiParsingVoice, setAiParsingVoice] = useState(false);
  const [voiceUsedGemini, setVoiceUsedGemini] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalTranscriptRef = useRef<string>('');
  const silenceTimerRef = useRef<number | null>(null);
  const noSpeechTimerRef = useRef<number | null>(null);
  const stopFallbackTimerRef = useRef<number | null>(null);
  const voiceProcessedRef = useRef<boolean>(false);

  const clearVoiceTimers = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (noSpeechTimerRef.current !== null) {
      window.clearTimeout(noSpeechTimerRef.current);
      noSpeechTimerRef.current = null;
    }
    if (stopFallbackTimerRef.current !== null) {
      window.clearTimeout(stopFallbackTimerRef.current);
      stopFallbackTimerRef.current = null;
    }
  };

  useEffect(() => {
    setVoiceTasteRemaining(getRemainingVoiceTasteTries(voiceScopeId));
  }, [voiceScopeId, open]);

  useEffect(() => {
    if (!open) {
      clearVoiceTimers();
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setListening(false);
      setAiParsingVoice(false);
      setShowVoiceUpgradeSheet(false);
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
      clearVoiceTimers();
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

  const voiceAllowedNow = canTriggerVoiceEntry(canUseVoiceAi, voiceTasteRemaining);
  const voiceSoftGate = useMemo(
    () => getSoftGateEditorialCopy('voice', voiceTasteRemaining, VOICE_TASTE_MAX_TRIES),
    [voiceTasteRemaining]
  );

  const handleToggleVoice = async () => {
    if (!voiceAllowedNow) {
      // P3: Jangan tutup modal atau usir user — tampilkan kartu upgrade lembut di dalam bar
      setShowVoiceUpgradeSheet(true);
      return;
    }

    setShowVoiceUpgradeSheet(false);

    if (listening) {
      clearVoiceTimers();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      showToast('Mikrofon memerlukan koneksi aman (HTTPS). Buka langsung https://sakuruma.pages.dev.', 'error');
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

    const isEmbeddedIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    // Pancing dialog izin mikrofon OS/Browser lebih dulu (penting di Android/HarmonyOS/PWA)
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch (permErr) {
        const errName = permErr instanceof Error ? permErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
          showToast(
            isEmbeddedIframe
              ? 'Pratinjau iframe memblokir mikrofon. Buka langsung di https://sakuruma.pages.dev lalu izinkan Mikrofon.'
              : 'Izin mikrofon ditolak. Ketuk ikon gembok/pengaturan di bilah alamat browser → Izinkan Mikrofon untuk situs ini.',
            'error'
          );
          return;
        }
        if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          showToast('Perangkat mikrofon tidak ditemukan di perangkat ini.', 'error');
          return;
        }
      }
    }

    const rec = new SpeechCtor();
    rec.lang = 'id-ID';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalTranscriptRef.current = '';
    voiceProcessedRef.current = false;
    clearVoiceTimers();
    setVoiceUsedGemini(false);

    const finalizeVoiceSession = () => {
      if (voiceProcessedRef.current) return;
      voiceProcessedRef.current = true;
      clearVoiceTimers();
      setListening(false);
      const spoken = finalTranscriptRef.current.trim();
      if (!spoken) return;

      // P3: Hitung kuota cicipan gratis hanya ketika suara benar-benar tertangkap
      if (!canUseVoiceAi) {
        const usedAfter = incrementVoiceTasteUsage(voiceScopeId);
        const remainingAfter = getRemainingVoiceTasteTries(voiceScopeId, usedAfter);
        setVoiceTasteRemaining(remainingAfter);
        if (remainingAfter === 0) {
          showToast(
            `Cicipan gratis Catat Suara AI (${VOICE_TASTE_MAX_TRIES}/${VOICE_TASTE_MAX_TRIES}) telah dipakai. Anda bisa lanjut ketik manual atau buka akses Lifetime kapan saja.`,
            'info'
          );
        }
      }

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

    const requestAutoStop = () => {
      clearVoiceTimers();
      try {
        rec.stop();
      } catch {
        // ignore
      }
      // Fallback jika browser Android/HarmonyOS tidak kunjung memicu onend setelah stop()
      stopFallbackTimerRef.current = window.setTimeout(() => {
        try {
          rec.abort();
        } catch {
          // ignore
        }
        finalizeVoiceSession();
      }, 700);
    };

    const scheduleSilenceStop = (delayMs: number) => {
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      silenceTimerRef.current = window.setTimeout(() => {
        requestAutoStop();
      }, delayMs);
    };

    rec.onresult = (ev) => {
      if (noSpeechTimerRef.current !== null) {
        window.clearTimeout(noSpeechTimerRef.current);
        noSpeechTimerRef.current = null;
      }
      let combined = '';
      let hasFinal = false;
      for (let i = 0; i < ev.results.length; i += 1) {
        const item = ev.results[i];
        combined += item[0]?.transcript || '';
        if (item.isFinal) hasFinal = true;
      }
      finalTranscriptRef.current = combined.trim();
      setLineInput(finalTranscriptRef.current);

      // Otomatis berhenti begitu user selesai berbicara (900ms jika final, 1600ms jika jeda interim)
      if (finalTranscriptRef.current) {
        scheduleSilenceStop(hasFinal ? 900 : 1600);
      }
    };

    rec.onspeechend = () => {
      if (finalTranscriptRef.current) {
        scheduleSilenceStop(600);
      } else {
        requestAutoStop();
      }
    };

    rec.onerror = (ev) => {
      clearVoiceTimers();
      setListening(false);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        showToast(
          isEmbeddedIframe
            ? 'Pratinjau iframe memblokir mikrofon. Buka langsung di https://sakuruma.pages.dev.'
            : 'Izin mikrofon ditolak. Aktifkan izin Mikrofon di pengaturan situs browser lalu muat ulang halaman.',
          'error'
        );
      } else if (ev.error === 'audio-capture') {
        showToast('Mikrofon tidak dapat diakses (mungkin sedang dipakai aplikasi lain).', 'error');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        showToast('Gagal menangkap suara. Coba ucapkan lebih jelas.', 'error');
      }
    };

    rec.onend = () => {
      finalizeVoiceSession();
    };

    recognitionRef.current = rec;
    try {
      setListening(true);
      rec.start();
      // Hentikan otomatis jika 6 detik tidak ada suara sama sekali
      noSpeechTimerRef.current = window.setTimeout(() => {
        if (!finalTranscriptRef.current) {
          requestAutoStop();
          showToast('Tidak ada suara terdeteksi. Ketuk mikrofon lalu ucapkan transaksi Anda.', 'info');
        }
      }, 6000);
    } catch {
      clearVoiceTimers();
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
                    {canUseVoiceAi
                      ? 'Ketik cepat atau ucapkan via Suara AI Gemini · bisa offline'
                      : voiceTasteRemaining > 0
                      ? `Ketik cepat atau cicipi Suara AI Gemini (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} gratis)`
                      : 'Ketik cepat 1 baris · bisa offline'}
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

                {/* Speech-to-Text + Gemini AI Button (P2 Zero-Clutter untuk Lifetime, P3 3x Cicipan Gratis untuk Free) */}
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={aiParsingVoice || saving}
                  aria-label={
                    voiceAllowedNow
                      ? listening
                        ? 'Hentikan rekaman suara'
                        : 'Catat dengan suara (Gemini AI)'
                      : 'Cicipan suara habis — lihat paket Lifetime'
                  }
                  title={
                    canUseVoiceAi
                      ? 'Catat Cepat Suara + Gemini AI'
                      : voiceTasteRemaining > 0
                      ? `Cicipan Gratis Suara AI (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} tersisa)`
                      : 'Cicipan suara gratis habis — lihat Paket Lifetime'
                  }
                  className={`tactile relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-all ${
                    listening
                      ? 'border-expense bg-expense text-white ring-4 ring-expense/25'
                      : aiParsingVoice
                      ? 'border-accent bg-accent-soft text-accent'
                      : voiceAllowedNow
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
                  {/* P2: Pengguna Lifetime tidak melihat lencana PRO atau kuota */}
                  {!canUseVoiceAi && voiceTasteRemaining > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-1.5 -top-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-1.5 py-0.5 text-[8px] font-extrabold leading-none text-pastel-sage-ink"
                    >
                      {voiceTasteRemaining}/{VOICE_TASTE_MAX_TRIES}
                    </span>
                  )}
                  {!canUseVoiceAi && voiceTasteRemaining === 0 && (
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

              {/* P3: Soft Inline Upgrade Card setelah 3x cicipan habis (tidak menutup modal) */}
              {showVoiceUpgradeSheet && !canUseVoiceAi && (
                <div
                  data-testid="voice-taste-upgrade-sheet"
                  className="rounded-2xl border border-pastel-butter-line bg-pastel-butter/45 p-3.5 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <MatIcon
                      name="auto_awesome"
                      size={18}
                      filled
                      className="mt-0.5 shrink-0 text-pastel-butter-ink"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-bold text-ink">{voiceSoftGate.title}</p>
                      <p className="text-[11px] leading-relaxed text-muted">{voiceSoftGate.body}</p>
                      <p className="text-[10px] font-medium text-pastel-sage-ink">
                        {voiceSoftGate.reassurance}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowVoiceUpgradeSheet(false);
                            onClose();
                            setActiveTab('storage');
                          }}
                          className="tactile inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl bg-accent px-3 text-[11px] font-bold text-accent-on shadow-xs hover:opacity-95"
                        >
                          <MatIcon name="workspace_premium" size={14} filled />
                          <span>Lihat Paket Lifetime</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowVoiceUpgradeSheet(false);
                            inputRef.current?.focus();
                          }}
                          className="tactile inline-flex min-h-[34px] items-center justify-center rounded-xl border border-line bg-surface px-3 text-[11px] font-semibold text-ink hover:border-accent/40"
                        >
                          Lanjut Ketik Manual
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tahap 1.1: Pengingat lembut saat cicipan tersisa 1-2x (tanpa mengganggu input) */}
              {!canUseVoiceAi &&
                !showVoiceUpgradeSheet &&
                voiceTasteRemaining > 0 &&
                voiceTasteRemaining <= 2 &&
                !listening &&
                !aiParsingVoice && (
                  <div
                    data-testid="voice-taste-low-pill"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pastel-sage-line/70 bg-pastel-sage/30 px-3 py-1.5 text-[10px] text-pastel-sage-ink"
                  >
                    <span>
                      <strong>{voiceSoftGate.badge}</strong> · Ketik manual &amp; data lama tetap gratis selamanya.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setActiveTab('storage');
                      }}
                      className="font-bold underline decoration-dotted underline-offset-2 hover:opacity-80"
                    >
                      Info Lifetime
                    </button>
                  </div>
                )}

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
