import { useBodyScrollLock } from '../ui/ModalPortal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  normalizeSpokenIdr,
  parseVoiceAudioWithGemini,
  type VoiceAudioItem,
  type VoiceAudioQuotaInfo,
} from '../../lib/geminiVoiceParser';
import {
  VOICE_AUDIO_BITS_PER_SECOND,
  VOICE_MAX_DURATION_MS,
  blobToBase64,
  buildWaveformBars,
  computeRmsFromTimeDomain,
  createNoiseSilenceTracker,
  pickSupportedAudioMimeType,
} from '../../lib/voiceAudioRecorder';
import {
  deletePendingVoiceRecording,
  listPendingVoiceRecordings,
  savePendingVoiceRecording,
  type PendingVoiceRecording,
} from '../../lib/offlineIdbStore';
import { getSoftGateEditorialCopy } from '../../lib/gentleAlertCopy';
import { MatIcon } from '../ui/StitchGraphics';
import { SPRING_SNAPPY, EASE_PREMIUM } from '../ui/MotionPrimitives';
import type { CategoryConfig, WalletRecord } from '../../types/contract';

interface QuickEntryFloatingBarProps {
  open: boolean;
  onClose: () => void;
  onOpenFullForm: () => void;
  voiceOnly?: boolean;
  autoStartVoice?: boolean;
  onSwitchToText?: () => void;
}

const QUICK_PRESETS = [
  { label: 'Kopi 25rb', value: 'kopi 25rb' },
  { label: 'Makan 35rb', value: 'makan siang 35rb' },
  { label: 'Sedekah 20rb', value: 'sedekah subuh 20rb' },
  { label: '+Bonus 500rb', value: '+bonus 500rb' },
];

const EMPTY_WAVEFORM = Array.from({ length: 16 }, () => 0.14);

function formatSecClock(ms: number): string {
  const sec = Math.max(0, Math.min(45, Math.floor(ms / 1000)));
  return `00:${String(sec).padStart(2, '0')}`;
}

export function isVoiceDraftItemValid(item: VoiceAudioItem): boolean {
  if (!Number.isFinite(item.amount) || item.amount <= 0) return false;
  if (item.tx_type === 'TRANSFER') {
    return Boolean(
      item.from_wallet_id &&
        item.to_wallet_id &&
        item.from_wallet_id !== item.to_wallet_id
    );
  }
  return Boolean(item.wallet_id);
}

export function QuickEntryFloatingBar({
  open,
  onClose,
  onOpenFullForm,
  voiceOnly = false,
  autoStartVoice = false,
  onSwitchToText,
}: QuickEntryFloatingBarProps) {
  useBodyScrollLock(open);
  const { user, showToast, triggerRefresh, setActiveTab } = useApp();
  const [lineInput, setLineInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [canUseVoiceAi, setCanUseVoiceAi] = useState<boolean>(() =>
    isDevSandboxToken(getSessionToken())
  );
  const voiceScopeId = user?.family_id || user?.user_id || 'guest';
  const [voiceTasteRemaining, setVoiceTasteRemaining] = useState<number>(() =>
    getRemainingVoiceTasteTries(voiceScopeId)
  );
  const [showVoiceUpgradeSheet, setShowVoiceUpgradeSheet] = useState(false);

  // State perekaman audio (MediaRecorder + real-time waveform + kalibrasi noise)
  const [recording, setRecording] = useState(false);
  const [calibratingNoise, setCalibratingNoise] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(EMPTY_WAVEFORM);
  const [aiParsingVoice, setAiParsingVoice] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [voiceQuota, setVoiceQuota] = useState<VoiceAudioQuotaInfo | null>(null);

  // State pratinjau kartu per item (tidak ada auto-save sebelum pengguna klik Simpan Semua)
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceDraftItems, setVoiceDraftItems] = useState<VoiceAudioItem[]>([]);
  const [savingVoiceBatch, setSavingVoiceBatch] = useState(false);

  // State rekaman gagal upload di IndexedDB (maks 3, 24 jam)
  const [pendingVoiceList, setPendingVoiceList] = useState<PendingVoiceRecording[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef<number>(0);
  const cancelRecordFlagRef = useRef<boolean>(false);
  const chosenMimeRef = useRef<string>('audio/webm;codecs=opus');
  const autoStartedRef = useRef<boolean>(false);
  const activeWalletsRef = useRef<WalletRecord[]>([]);
  const categoriesRef = useRef<CategoryConfig[]>([]);
  const [licenseReady, setLicenseReady] = useState<boolean>(() =>
    isDevSandboxToken(getSessionToken()) || !user?.family_id
  );

  const cleanupRecordingResources = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setCalibratingNoise(false);
    setWaveformBars(EMPTY_WAVEFORM);
  }, []);

  useEffect(() => {
    setVoiceTasteRemaining(getRemainingVoiceTasteTries(voiceScopeId));
  }, [voiceScopeId, open]);

  useEffect(() => {
    if (!open) {
      autoStartedRef.current = false;
      cancelRecordFlagRef.current = true;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      cleanupRecordingResources();
      setAiParsingVoice(false);
      setShowVoiceUpgradeSheet(false);
      setVoiceNotice(null);
      return;
    }

    const timer = voiceOnly
      ? null
      : window.setTimeout(() => {
          inputRef.current?.focus();
        }, 120);

    let cancelled = false;
    setLoadingWallets(true);
    void Promise.all([
      callGas<{ wallets?: WalletRecord[] }>('wallet.list', { include_archived: false }),
      callGas<{ categories?: CategoryConfig[] }>('config.get', {}),
      listPendingVoiceRecordings(),
    ])
      .then(([wRes, cRes, pendingAudio]) => {
        if (cancelled) return;
        if (isGasSuccess(wRes) && Array.isArray(wRes.data?.wallets)) {
          setWallets(wRes.data.wallets);
        }
        if (isGasSuccess(cRes) && Array.isArray(cRes.data?.categories)) {
          setCategories(cRes.data.categories.filter((c) => c.is_active));
        }
        setPendingVoiceList(pendingAudio);
      })
      .finally(() => {
        if (!cancelled) setLoadingWallets(false);
      });

    // Cek hak akses Paket Berbayar untuk fitur Catat Suara Gemini AI (aturan cicipan 3x tetap berlaku)
    if (isDevSandboxToken(getSessionToken())) {
      setCanUseVoiceAi(true);
      setLicenseReady(true);
    } else if (user?.family_id) {
      setLicenseReady(false);
      void fetchFamilyLicenseAndSyiar(user.family_id)
        .then((info) => {
          if (cancelled || !info) return;
          const evalRes = evaluateLifetimeAccess({
            licenseTier: info.license_tier,
            familyCreatedAt: info.family_created_at,
            accountCreatedAt: user.created_at,
          });
          setCanUseVoiceAi(evalRes.canUseVoiceQuickEntry);
        })
        .finally(() => {
          if (!cancelled) setLicenseReady(true);
        });
    } else {
      setLicenseReady(true);
    }

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      cleanupRecordingResources();
    };
  }, [open, voiceOnly, user?.family_id, user?.created_at, cleanupRecordingResources]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !recording) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, recording]);

  const normalizedInput = useMemo(() => normalizeSpokenIdr(lineInput), [lineInput]);
  const parsed = useMemo(() => parseQuickTxLine(normalizedInput), [normalizedInput]);

  const activeWallets = useMemo(
    () => wallets.filter((w) => w.status === 'ACTIVE' && !w.is_read_only),
    [wallets]
  );

  useEffect(() => {
    activeWalletsRef.current = activeWallets;
  }, [activeWallets]);

  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);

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

  const allDraftItemsValid = useMemo(
    () => voiceDraftItems.length > 0 && voiceDraftItems.every(isVoiceDraftItemValid),
    [voiceDraftItems]
  );

  const sendAudioPayloadToGemini = useCallback(
    async (payload: {
      mimeType: string;
      base64Data: string;
      durationMs: number;
      existingPendingId?: string;
    }) => {
      setAiParsingVoice(true);
      setVoiceNotice(null);
      if (payload.existingPendingId) setRetryingId(payload.existingPendingId);

      try {
        const res = await parseVoiceAudioWithGemini({
          mimeType: payload.mimeType,
          base64Data: payload.base64Data,
          durationMs: payload.durationMs,
          categories: categoriesRef.current.map((c) => ({
            key: c.category_key,
            label: c.label,
            kind: c.kind,
          })),
          wallets: activeWalletsRef.current.map((w) => ({ id: w.wallet_id, name: w.name })),
        });

        if (res.quota) {
          setVoiceQuota(res.quota);
        }

        if (!res.ok) {
          if (res.retryable) {
            const nextPending = await savePendingVoiceRecording({
              id: payload.existingPendingId,
              mimeType: payload.mimeType,
              durationMs: payload.durationMs,
              base64Data: payload.base64Data,
              lastError: res.error,
            });
            setPendingVoiceList(nextPending);
          } else if (payload.existingPendingId) {
            const nextPending = await deletePendingVoiceRecording(payload.existingPendingId);
            setPendingVoiceList(nextPending);
          }
          setVoiceNotice(res.error || 'Gagal memproses rekaman suara.');
          showToast(res.error || 'Gagal memproses rekaman suara.', 'error');
          return;
        }

        // Sukses: hapus salinan sementara dari IndexedDB bila ada
        if (payload.existingPendingId) {
          const nextPending = await deletePendingVoiceRecording(payload.existingPendingId);
          setPendingVoiceList(nextPending);
        }

        // Potong jatah cicipan gratis hanya ketika pemrosesan AI berhasil (aturan tidak berubah)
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

        const items = res.items || [];
        setVoiceTranscript(res.transcript || '');
        if (items.length === 0) {
          setVoiceDraftItems([]);
          setVoiceNotice(
            'Tidak ada transaksi bernominal terdeteksi di rekaman. Coba rekam ulang atau ketik manual.'
          );
          inputRef.current?.focus();
          return;
        }

        setVoiceDraftItems(items);
      } finally {
        setAiParsingVoice(false);
        setRetryingId(null);
      }
    },
    [activeWallets, canUseVoiceAi, categories, showToast, voiceScopeId]
  );

  const stopRecording = useCallback((cancel: boolean) => {
    cancelRecordFlagRef.current = cancel;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecordingResources();
      }
    } else {
      cleanupRecordingResources();
    }
  }, [cleanupRecordingResources]);

  const handleStartRecording = async () => {
    if (!voiceAllowedNow) {
      setShowVoiceUpgradeSheet(true);
      return;
    }

    setShowVoiceUpgradeSheet(false);
    setVoiceNotice(null);

    if (recording) {
      stopRecording(false);
      return;
    }

    // Jika offline: arahkan langsung ke input ketik cepat (+ normalizeSpokenIdr)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const msg =
        'Sedang offline — rekam suara AI butuh internet. Silakan ketik cepat di kolom di atas (mis. "kopi 25 ribu bca").';
      setVoiceNotice(msg);
      showToast(msg, 'info');
      inputRef.current?.focus();
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      const msg = 'Mikrofon memerlukan koneksi aman (HTTPS). Silakan ketik transaksi manual.';
      setVoiceNotice(msg);
      showToast(msg, 'error');
      inputRef.current?.focus();
      return;
    }

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const msg =
        'Browser ini belum mendukung rekaman suara MediaRecorder. Silakan ketik cepat di kolom teks.';
      setVoiceNotice(msg);
      showToast(msg, 'info');
      inputRef.current?.focus();
      return;
    }

    const isEmbeddedIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (permErr) {
      const errName = permErr instanceof Error ? permErr.name : '';
      const msg =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError'
          ? isEmbeddedIframe
            ? 'Pratinjau iframe memblokir mikrofon. Buka langsung di sakuruma.pages.dev atau ketik transaksi di kolom teks.'
            : 'Izin mikrofon ditolak. Anda bisa langsung mengetik transaksi di kolom teks di atas.'
          : errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
          ? 'Mikrofon tidak ditemukan di perangkat ini. Silakan ketik transaksi di kolom teks.'
          : 'Tidak dapat mengakses mikrofon. Silakan ketik transaksi di kolom teks.';
      setVoiceNotice(msg);
      showToast(msg, 'info');
      inputRef.current?.focus();
      return;
    }

    const chosenMime = pickSupportedAudioMimeType();
    chosenMimeRef.current = chosenMime || 'audio/webm';
    chunksRef.current = [];
    cancelRecordFlagRef.current = false;
    mediaStreamRef.current = stream;

    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = {
        audioBitsPerSecond: VOICE_AUDIO_BITS_PER_SECOND,
      };
      if (chosenMime) options.mimeType = chosenMime;
      recorder = new MediaRecorder(stream, options);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        cleanupRecordingResources();
        const msg = 'Gagal memulai perekam suara. Silakan ketik transaksi di kolom teks.';
        setVoiceNotice(msg);
        showToast(msg, 'error');
        inputRef.current?.focus();
        return;
      }
    }

    mediaRecorderRef.current = recorder;
    const startedAt = Date.now();
    recordStartedAtRef.current = startedAt;
    setRecordElapsedMs(0);
    setRecording(true);
    setCalibratingNoise(true);
    setVoiceDraftItems([]);
    setVoiceTranscript('');

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const wasCancelled = cancelRecordFlagRef.current;
      const durationMs = Math.min(VOICE_MAX_DURATION_MS, Math.max(500, Date.now() - recordStartedAtRef.current));
      const mimeType = recorder.mimeType || chosenMimeRef.current || 'audio/webm';
      const chunks = [...chunksRef.current];
      chunksRef.current = [];
      cleanupRecordingResources();

      if (wasCancelled || chunks.length === 0) {
        return;
      }

      const blob = new Blob(chunks, { type: mimeType });
      void blobToBase64(blob)
        .then((base64Data) => {
          if (!base64Data) return;
          return sendAudioPayloadToGemini({
            mimeType,
            base64Data,
            durationMs,
          });
        })
        .catch(() => {
          showToast('Gagal membaca hasil rekaman suara.', 'error');
        });
    };

    // Setup real-time waveform & kalibrasi noise floor 400 ms + auto-stop hening ~2 detik
    const tracker = createNoiseSilenceTracker(startedAt);
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        const audioCtx = new AudioCtxCtor();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const timeDomain = new Uint8Array(analyser.fftSize);

        const tick = () => {
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
          analyser.getByteTimeDomainData(timeDomain);
          const rms = computeRmsFromTimeDomain(timeDomain);
          setWaveformBars(buildWaveformBars(timeDomain, 16));
          const step = tracker.step(rms, Date.now());
          setCalibratingNoise(step.calibrating);
          if (step.shouldAutoStop) {
            stopRecording(false);
            return;
          }
          rafIdRef.current = window.requestAnimationFrame(tick);
        };
        rafIdRef.current = window.requestAnimationFrame(tick);
      }
    } catch {
      // Tetap lanjut merekam meski AudioContext tidak tersedia
      setCalibratingNoise(false);
    }

    elapsedTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - recordStartedAtRef.current;
      setRecordElapsedMs(elapsed);
      if (elapsed >= VOICE_MAX_DURATION_MS) {
        stopRecording(false);
      }
    }, 200);

    try {
      recorder.start(250);
    } catch {
      cleanupRecordingResources();
      showToast('Gagal memulai perekaman suara.', 'error');
    }
  };

  const startRecordingRef = useRef(handleStartRecording);
  startRecordingRef.current = handleStartRecording;

  useEffect(() => {
    if (!open || !autoStartVoice) return;
    if (autoStartedRef.current) return;
    if (recording || aiParsingVoice || voiceDraftItems.length > 0) return;
    if (!voiceAllowedNow && !licenseReady) return;
    autoStartedRef.current = true;
    void startRecordingRef.current();
  }, [open, autoStartVoice, voiceAllowedNow, licenseReady, recording, aiParsingVoice, voiceDraftItems.length]);

  const handleUpdateDraftItem = (id: string, patch: Partial<VoiceAudioItem>) => {
    setVoiceDraftItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next: VoiceAudioItem = { ...item, ...patch };
        if (patch.tx_type === 'TRANSFER') {
          next.wallet_id = null;
          next.category_key = null;
        } else if (patch.tx_type === 'EXPENSE' || patch.tx_type === 'INCOME') {
          next.from_wallet_id = null;
          next.to_wallet_id = null;
        }
        return next;
      })
    );
  };

  const handleRemoveDraftItem = (id: string) => {
    setVoiceDraftItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveAllVoiceItems = async () => {
    if (!allDraftItemsValid || savingVoiceBatch) return;
    setSavingVoiceBatch(true);
    let savedCount = 0;
    let queuedCount = 0;
    const failedItems: VoiceAudioItem[] = [];

    try {
      for (const item of voiceDraftItems) {
        const occurredAt = item.occurred_at || `${getTodayDateKey()}T12:00:00+07:00`;
        const monthKey = occurredAt.slice(0, 7);
        const defaultCat = item.tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya';
        const payload =
          item.tx_type === 'TRANSFER'
            ? {
                tx_type: 'TRANSFER',
                wallet_id: item.from_wallet_id,
                to_wallet_id: item.to_wallet_id,
                category_key: 'transfer_antar_dompet',
                amount: Math.round(item.amount),
                occurred_at: occurredAt,
                month_key: monthKey,
                note: item.merchant_or_note.trim() || 'Transfer Suara',
              }
            : {
                tx_type: item.tx_type,
                wallet_id: item.wallet_id,
                to_wallet_id: null,
                category_key: item.category_key || defaultCat,
                amount: Math.round(item.amount),
                occurred_at: occurredAt,
                month_key: monthKey,
                note: item.merchant_or_note.trim() || 'Transaksi Suara',
              };

        const res = await callGas('tx.create', payload, {
          idempotencyKey: `voice4b_${item.id}_${Math.random().toString(36).slice(2, 6)}`,
        });

        if (isGasSuccess(res)) {
          if (res.code === 'QUEUED_OFFLINE') queuedCount += 1;
          else savedCount += 1;
        } else {
          failedItems.push(item);
        }
      }

      if (failedItems.length === 0) {
        setVoiceDraftItems([]);
        setVoiceTranscript('');
        if (queuedCount > 0 && savedCount === 0) {
          showToast(
            `${queuedCount} transaksi disimpan di antrean offline dan otomatis terkirim saat sinyal kembali.`,
            'info'
          );
        } else {
          showToast(
            `${savedCount + queuedCount} transaksi suara berhasil disimpan.`,
            'success'
          );
        }
        triggerRefresh();
        onClose();
      } else {
        setVoiceDraftItems(failedItems);
        showToast(
          `${savedCount} berhasil, ${failedItems.length} gagal disimpan. Periksa kartu tersisa lalu coba lagi.`,
          'error'
        );
        if (savedCount > 0) triggerRefresh();
      }
    } finally {
      setSavingVoiceBatch(false);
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
            onClick={() => {
              if (!recording) onClose();
            }}
            className="fixed inset-0 z-40 bg-dark-background/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={voiceOnly ? 'Catat Suara AI' : 'Catat Cepat 1-Baris'}
            data-testid={voiceOnly ? 'voice-only-recorder-sheet' : 'quick-entry-floating-bar'}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            className="fixed inset-x-3 bottom-[84px] z-50 mx-auto max-h-[82dvh] max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-4 shadow-2xl md:bottom-6 md:left-auto md:right-6 md:w-[470px]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                    voiceOnly && recording
                      ? 'bg-expense text-white'
                      : 'bg-accent-soft text-accent'
                  }`}
                >
                  <MatIcon
                    name={voiceOnly ? (recording ? 'graphic_eq' : 'mic') : 'bolt'}
                    size={17}
                    filled
                    className={voiceOnly && recording ? 'animate-pulse' : ''}
                  />
                </span>
                <div>
                  <h2 className="text-xs font-extrabold text-ink">
                    {voiceOnly ? 'Catat Suara AI' : 'Catat Cepat 1-Baris'}
                  </h2>
                  <p className="text-[10px] text-muted">
                    {voiceOnly
                      ? recording
                        ? 'Mendengarkan suara Anda secara langsung...'
                        : aiParsingVoice
                        ? 'Menganalisis rekaman dengan Google Gemini AI...'
                        : canUseVoiceAi
                        ? 'Ucapkan 1 atau beberapa transaksi sekaligus'
                        : voiceTasteRemaining > 0
                        ? `Cicipan gratis Suara AI (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} tersisa)`
                        : 'Cicipan gratis habis · lanjut ketik manual atau Lifetime'
                      : canUseVoiceAi
                      ? 'Ketik cepat atau rekam suara via Gemini AI · bisa offline'
                      : voiceTasteRemaining > 0
                      ? `Ketik cepat atau cicipi Suara AI Gemini (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} gratis)`
                      : 'Ketik cepat 1 baris · bisa offline'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {voiceOnly ? (
                  onSwitchToText && (
                    <button
                      type="button"
                      onClick={() => {
                        stopRecording(true);
                        onClose();
                        onSwitchToText();
                      }}
                      className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
                    >
                      Ketik Cepat
                    </button>
                  )
                ) : (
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
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (recording) stopRecording(true);
                    onClose();
                  }}
                  aria-label={voiceOnly ? 'Tutup rekam suara' : 'Tutup catat cepat'}
                  className="tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
                >
                  <MatIcon name="close" size={15} />
                </button>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 flex flex-col gap-2.5">
              {!voiceOnly ? (
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={lineInput}
                  onChange={(e) => setLineInput(e.target.value)}
                  disabled={recording}
                  placeholder={
                    recording
                      ? 'Sedang merekam suara...'
                      : 'Misal: "kopi 25rb bca" atau tekan mikrofon'
                  }
                  className="min-h-[44px] flex-1 rounded-2xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-60"
                />

                {/* MediaRecorder + Gemini Audio AI Button (P2 Zero-Clutter untuk Lifetime, P3 3x Cicipan Gratis untuk Free) */}
                <button
                  type="button"
                  onClick={() => void handleStartRecording()}
                  disabled={aiParsingVoice || saving || savingVoiceBatch}
                  data-testid="voice-record-trigger"
                  aria-label={
                    voiceAllowedNow
                      ? recording
                        ? 'Selesaikan rekaman suara'
                        : 'Rekam suara transaksi (Gemini AI)'
                      : 'Cicipan suara habis — lihat paket Lifetime'
                  }
                  title={
                    canUseVoiceAi
                      ? 'Rekam Suara Transaksi + Gemini AI'
                      : voiceTasteRemaining > 0
                      ? `Cicipan Gratis Suara AI (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} tersisa)`
                      : 'Cicipan suara gratis habis — lihat Paket Lifetime'
                  }
                  className={`tactile relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-all ${
                    recording
                      ? 'border-expense bg-expense text-white ring-4 ring-expense/25'
                      : aiParsingVoice
                      ? 'border-accent bg-accent-soft text-accent'
                      : voiceAllowedNow
                      ? 'border-line bg-elevated text-ink hover:border-accent hover:bg-accent-soft hover:text-accent'
                      : 'border-pastel-butter-line bg-pastel-butter/60 text-pastel-butter-ink'
                  }`}
                >
                  <MatIcon
                    name={aiParsingVoice ? 'auto_awesome' : recording ? 'graphic_eq' : 'mic'}
                    size={19}
                    filled={recording}
                    className={recording || aiParsingVoice ? 'animate-pulse' : ''}
                  />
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
                  disabled={saving || recording || aiParsingVoice || !parsed}
                  className="tactile inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm disabled:opacity-45"
                >
                  <MatIcon name={saving ? 'hourglass_top' : 'send'} size={16} />
                  <span>{saving ? '...' : 'Catat'}</span>
                </button>
              </div>
              ) : (
                !recording &&
                !aiParsingVoice &&
                voiceDraftItems.length === 0 &&
                !showVoiceUpgradeSheet && (
                  <div
                    data-testid="voice-only-ready-panel"
                    className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-canvas/80 px-4 py-5 text-center"
                  >
                    <button
                      type="button"
                      onClick={() => void handleStartRecording()}
                      disabled={aiParsingVoice || savingVoiceBatch}
                      data-testid="voice-record-trigger"
                      aria-label={
                        voiceAllowedNow
                          ? 'Mulai rekam suara transaksi (Gemini AI)'
                          : 'Cicipan suara habis — lihat paket Lifetime'
                      }
                      className="tactile inline-flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-on shadow-lg ring-4 ring-accent/20 transition-transform hover:scale-105 disabled:opacity-50"
                    >
                      <MatIcon name="mic" size={28} filled />
                    </button>
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-ink">Ketuk mikrofon untuk mulai merekam</p>
                      <p className="text-[11px] text-muted">
                        Cth: &ldquo;Beli kopi 25 ribu pakai GoPay, lalu isi bensin 50 ribu&rdquo;
                      </p>
                    </div>
                    {onSwitchToText && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSwitchToText();
                        }}
                        className="tactile inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-muted hover:border-accent/40 hover:text-ink"
                      >
                        <MatIcon name="keyboard" size={14} />
                        <span>Beralih ke Ketik Manual</span>
                      </button>
                    )}
                    <p className="text-[10px] text-muted/85">
                      Suara AI diproses sementara oleh Google Gemini &amp; berbagi kuota harian dengan Scan Struk.
                    </p>
                  </div>
                )
              )}

              {/* PANEL REKAMAN REAL-TIME: Gelombang Suara + Timer 45 detik + Batal & Selesai */}
              {recording && (
                <div
                  data-testid="voice-recording-panel"
                  className="space-y-3 rounded-2xl border border-accent/35 bg-accent-soft/45 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-expense">
                      <span className="h-2 w-2 animate-ping rounded-full bg-expense" />
                      <span>
                        {calibratingNoise
                          ? 'Menyesuaikan kebisingan sekitar...'
                          : 'Mendengarkan... otomatis berhenti saat hening ~2 detik'}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-ink">
                      {formatSecClock(recordElapsedMs)} / 00:45
                    </span>
                  </div>

                  {/* Gelombang suara real-time */}
                  <div
                    aria-hidden="true"
                    className="flex h-11 items-center justify-center gap-1 rounded-xl bg-surface/85 px-3"
                  >
                    {waveformBars.map((level, idx) => (
                      <span
                        key={idx}
                        style={{ height: `${Math.round(level * 100)}%` }}
                        className="w-1.5 rounded-full bg-accent transition-[height] duration-75"
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => stopRecording(true)}
                      data-testid="voice-record-cancel"
                      className="tactile inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-muted hover:text-ink"
                    >
                      <MatIcon name="close" size={15} />
                      <span>Batal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stopRecording(false)}
                      data-testid="voice-record-finish"
                      className="tactile inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-on shadow-xs hover:opacity-95"
                    >
                      <MatIcon name="check" size={16} />
                      <span>Selesai</span>
                    </button>
                  </div>

                  <p
                    data-testid="voice-privacy-note"
                    className="text-center text-[10px] leading-relaxed text-muted"
                  >
                    Suara diproses sementara oleh Google Gemini AI untuk mencatat transaksi dan tidak disimpan di server Sakuruma.
                  </p>
                </div>
              )}

              {/* Status Memproses Audio oleh Gemini AI */}
              {aiParsingVoice && (
                <div className="flex items-center gap-2 rounded-xl bg-accent-soft/60 px-3 py-2 text-[11px] font-semibold text-accent">
                  <MatIcon name="auto_awesome" size={15} className="animate-pulse" />
                  <span>Menganalisis rekaman suara dengan Google Gemini AI...</span>
                </div>
              )}

              {/* Pemberitahuan Error / Offline / Fallback */}
              {voiceNotice && !recording && !aiParsingVoice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-pastel-butter-line bg-pastel-butter/55 px-3 py-2 text-[11px] text-ink"
                >
                  <MatIcon name="info" size={15} className="mt-0.5 shrink-0 text-pastel-butter-ink" />
                  <span className="leading-relaxed">{voiceNotice}</span>
                </div>
              )}

              {/* REKAMAN TERTUNDA DI INDEXEDDB (Maks 3, 24 jam) + Tombol Kirim Ulang & Hapus */}
              {pendingVoiceList.length > 0 && !recording && (
                <div
                  data-testid="pending-voice-retry-list"
                  className="space-y-2 rounded-2xl border border-line bg-canvas/85 p-3"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-ink">
                    <span>Rekaman suara belum terkirim ({pendingVoiceList.length}/3)</span>
                    <span className="text-[10px] font-normal text-muted">Tersimpan maks 24 jam</span>
                  </div>
                  {pendingVoiceList.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-surface px-3 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          Rekaman {formatSecClock(rec.durationMs)}
                        </p>
                        <p className="truncate text-[10px] text-muted">
                          {rec.lastError || 'Menunggu koneksi untuk dikirim ulang'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={aiParsingVoice || retryingId === rec.id}
                          onClick={() =>
                            void sendAudioPayloadToGemini({
                              mimeType: rec.mimeType,
                              base64Data: rec.base64Data,
                              durationMs: rec.durationMs,
                              existingPendingId: rec.id,
                            })
                          }
                          className="tactile rounded-lg bg-accent px-2.5 py-1 text-[10px] font-bold text-accent-on disabled:opacity-50"
                        >
                          {retryingId === rec.id ? 'Mengirim...' : 'Kirim Ulang'}
                        </button>
                        <button
                          type="button"
                          disabled={aiParsingVoice}
                          onClick={() => {
                            void deletePendingVoiceRecording(rec.id).then(setPendingVoiceList);
                          }}
                          aria-label="Hapus rekaman tertunda"
                          className="tactile rounded-lg border border-line bg-canvas px-2 py-1 text-[10px] font-semibold text-muted hover:text-expense"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* PRATINJAU KARTU PER ITEM YANG BISA DIEDIT + SIMPAN SEMUA (Tanpa Auto-Save) */}
              {voiceDraftItems.length > 0 && !recording && (
                <div
                  data-testid="voice-preview-cards"
                  className="space-y-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/25 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs font-extrabold text-ink">
                      <MatIcon name="auto_awesome" size={14} filled className="text-accent" />
                      <span>Pratinjau Suara ({voiceDraftItems.length} item)</span>
                    </span>
                    {voiceQuota && voiceQuota.limit > 0 && (
                      <span
                        data-testid="voice-quota-remaining"
                        className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted"
                      >
                        Sisa kuota AI: {voiceQuota.remaining}/{voiceQuota.limit} hari ini
                      </span>
                    )}
                  </div>

                  {voiceTranscript && (
                    <p className="rounded-xl bg-surface/85 px-2.5 py-1.5 text-[11px] italic text-muted">
                      “{voiceTranscript}”
                    </p>
                  )}

                  <div className="space-y-2">
                    {voiceDraftItems.map((item, idx) => {
                      const isTransfer = item.tx_type === 'TRANSFER';
                      const missingWallet = isTransfer
                        ? !item.from_wallet_id || !item.to_wallet_id || item.from_wallet_id === item.to_wallet_id
                        : !item.wallet_id;
                      const eligibleCats = categories.filter((c) => c.kind === item.tx_type);

                      return (
                        <div
                          key={item.id}
                          data-testid={`voice-item-card-${idx}`}
                          className={`space-y-2 rounded-2xl border bg-surface p-3 text-xs ${
                            missingWallet ? 'border-expense/60' : 'border-line'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <select
                              aria-label={`Jenis transaksi ${idx + 1}`}
                              value={item.tx_type}
                              onChange={(e) =>
                                handleUpdateDraftItem(item.id, {
                                  tx_type: e.target.value as VoiceAudioItem['tx_type'],
                                })
                              }
                              className="h-8 rounded-lg border border-line bg-canvas px-2 text-[11px] font-bold text-ink"
                            >
                              <option value="EXPENSE">Pengeluaran</option>
                              <option value="INCOME">Pemasukan</option>
                              <option value="TRANSFER">Transfer</option>
                            </select>

                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                aria-label={`Nominal item ${idx + 1}`}
                                value={item.amount || ''}
                                onChange={(e) =>
                                  handleUpdateDraftItem(item.id, {
                                    amount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                  })
                                }
                                className="h-8 w-28 rounded-lg border border-line bg-canvas px-2 text-right font-mono text-xs font-bold text-ink"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftItem(item.id)}
                                aria-label={`Hapus item ${idx + 1}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                              >
                                <MatIcon name="delete_outline" size={16} />
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            aria-label={`Catatan item ${idx + 1}`}
                            value={item.merchant_or_note}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, { merchant_or_note: e.target.value })
                            }
                            placeholder="Catatan / nama toko"
                            className="h-9 w-full rounded-xl border border-line bg-canvas px-2.5 text-xs text-ink"
                          />

                          {isTransfer ? (
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-0.5">
                                <label className="text-[10px] font-semibold text-muted">
                                  Dompet Asal {item.from_wallet_id ? '' : '(wajib)'}
                                </label>
                                <select
                                  aria-label={`Dompet asal item ${idx + 1}`}
                                  value={item.from_wallet_id || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      from_wallet_id: e.target.value || null,
                                    })
                                  }
                                  className={`h-9 w-full rounded-xl border bg-canvas px-2 text-[11px] text-ink ${
                                    !item.from_wallet_id ? 'border-expense' : 'border-line'
                                  }`}
                                >
                                  <option value="">-- Pilih asal --</option>
                                  {activeWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-0.5">
                                <label className="text-[10px] font-semibold text-muted">
                                  Dompet Tujuan {item.to_wallet_id ? '' : '(wajib)'}
                                </label>
                                <select
                                  aria-label={`Dompet tujuan item ${idx + 1}`}
                                  value={item.to_wallet_id || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      to_wallet_id: e.target.value || null,
                                    })
                                  }
                                  className={`h-9 w-full rounded-xl border bg-canvas px-2 text-[11px] text-ink ${
                                    !item.to_wallet_id || item.to_wallet_id === item.from_wallet_id
                                      ? 'border-expense'
                                      : 'border-line'
                                  }`}
                                >
                                  <option value="">-- Pilih tujuan --</option>
                                  {activeWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-0.5">
                                <label className="text-[10px] font-semibold text-muted">
                                  Dompet {item.wallet_id ? '' : '(wajib pilih)'}
                                </label>
                                <select
                                  aria-label={`Dompet item ${idx + 1}`}
                                  value={item.wallet_id || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      wallet_id: e.target.value || null,
                                    })
                                  }
                                  className={`h-9 w-full rounded-xl border bg-canvas px-2 text-[11px] text-ink ${
                                    !item.wallet_id ? 'border-expense' : 'border-line'
                                  }`}
                                >
                                  <option value="">-- Pilih dompet --</option>
                                  {activeWallets.map((w) => (
                                    <option key={w.wallet_id} value={w.wallet_id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-0.5">
                                <label className="text-[10px] font-semibold text-muted">Kategori</label>
                                <select
                                  aria-label={`Kategori item ${idx + 1}`}
                                  value={item.category_key || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      category_key: e.target.value || null,
                                    })
                                  }
                                  className="h-9 w-full rounded-xl border border-line bg-canvas px-2 text-[11px] text-ink"
                                >
                                  <option value="">Otomatis / Lainnya</option>
                                  {eligibleCats.map((c) => (
                                    <option key={c.category_key} value={c.category_key}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}

                          {missingWallet && (
                            <p className="text-[10px] font-semibold text-expense">
                              {isTransfer
                                ? 'Pilih dompet asal dan tujuan yang berbeda sebelum menyimpan.'
                                : 'Dompet belum terdeteksi — wajib pilih dompet sebelum menyimpan.'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingVoiceBatch}
                      onClick={() => {
                        setVoiceDraftItems([]);
                        setVoiceTranscript('');
                      }}
                      className="tactile inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-muted hover:text-ink"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={!allDraftItemsValid || savingVoiceBatch}
                      data-testid="voice-save-all"
                      onClick={() => void handleSaveAllVoiceItems()}
                      className="tactile inline-flex min-h-[40px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-45"
                    >
                      <MatIcon name={savingVoiceBatch ? 'hourglass_top' : 'check_circle'} size={16} />
                      <span>
                        {savingVoiceBatch
                          ? 'Menyimpan...'
                          : `Simpan Semua (${voiceDraftItems.length})`}
                      </span>
                    </button>
                  </div>
                </div>
              )}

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
                            if (voiceOnly && onSwitchToText) {
                              onClose();
                              onSwitchToText();
                            } else {
                              inputRef.current?.focus();
                            }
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

              {/* Pengingat lembut saat cicipan tersisa 1-2x */}
              {!canUseVoiceAi &&
                !showVoiceUpgradeSheet &&
                voiceTasteRemaining > 0 &&
                voiceTasteRemaining <= 2 &&
                !recording &&
                !aiParsingVoice &&
                voiceDraftItems.length === 0 && (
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

              {/* Pratinjau Parsing Ketik Cepat (hanya saat tidak dalam mode rekam / pratinjau suara / voiceOnly) */}
              {!voiceOnly && !recording && voiceDraftItems.length === 0 && (
                parsed ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/60 px-3 py-2 text-[11px] text-pastel-sage-ink">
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
                  <div className="space-y-1.5">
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
                    <p className="text-[10px] text-muted/85">
                      Suara AI diproses sementara oleh Google Gemini &amp; berbagi kuota harian dengan Scan Struk.
                    </p>
                  </div>
                )
              )}
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
