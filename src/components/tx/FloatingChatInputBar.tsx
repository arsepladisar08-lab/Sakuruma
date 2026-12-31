import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import {
  callGas,
  getSessionToken,
  isDevSandboxToken,
  isGasSuccess,
} from '../../lib/gasClient';
import { formatIdr, getTodayDateKey, newIdempotencyKey } from '../../lib/format';
import {
  scanReceiptImageWithGemini,
  type ReceiptScanQuotaInfo,
} from '../../lib/geminiReceiptScanner';
import {
  parseVoiceAudioWithGemini,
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
import { fetchFamilyLicenseAndSyiar } from '../../lib/lifetimeAndSyiar';
import {
  VOICE_TASTE_MAX_TRIES,
  canTriggerVoiceEntry,
  evaluateLifetimeAccess,
  getRemainingVoiceTasteTries,
  incrementVoiceTasteUsage,
} from '../../lib/lifetimeGate';
import { getSoftGateEditorialCopy } from '../../lib/gentleAlertCopy';
import { isAiReceiptScanEnabled } from '../../lib/featureToggles';
import { ensureReceiptTagInNote } from '../../lib/receiptLabels';
import {
  isMultiTxDraftValid,
  parseMultiNaturalTransactions,
  type MultiTxDraftItem,
  type MultiTxDraftType,
} from '../../lib/multiTxNaturalParser';
import type { CategoryConfig, WalletRecord } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';

export interface FloatingChatInputBarProps {
  open: boolean;
  onClose: () => void;
  sidebarCollapsed?: boolean;
}

type PreviewSource = 'TEXT' | 'RECEIPT_AI' | 'VOICE_AI';
type ProcessingStage = null | 'receipt' | 'voice';

const DEFAULT_EXPENSE_CATEGORIES = [
  { key: 'makan_minum', label: 'Makan & Minum' },
  { key: 'transportasi', label: 'Transportasi' },
  { key: 'belanja_bulanan', label: 'Belanja Bulanan' },
  { key: 'tagihan_rumah', label: 'Tagihan Rumah' },
  { key: 'sedekah_zakat', label: 'Sedekah & Zakat' },
  { key: 'kesehatan', label: 'Kesehatan' },
  { key: 'pendidikan_anak', label: 'Pendidikan' },
  { key: 'spending_lainnya', label: 'Pengeluaran Lainnya' },
];

const DEFAULT_INCOME_CATEGORIES = [
  { key: 'gaji_bulanan', label: 'Gaji Bulanan' },
  { key: 'penghasilan_tambahan', label: 'Penghasilan Tambahan' },
];

const QUICK_NATURAL_HINTS = [
  { label: 'Kopi 25k', value: 'Kopi 25k' },
  { label: 'Sate 15k, Bensin 50rb', value: 'Sate 15k, Bensin 50rb' },
  { label: 'Gaji 5jt', value: 'Gaji 5jt' },
];

const EMPTY_WAVEFORM = Array.from({ length: 16 }, () => 0.16);

function formatSecClock(ms: number): string {
  const sec = Math.max(0, Math.min(45, Math.floor(ms / 1000)));
  return `00:${String(sec).padStart(2, '0')}`;
}

export function FloatingChatInputBar({
  open,
  onClose,
  sidebarCollapsed = false,
}: FloatingChatInputBarProps) {
  const { user, refreshTick, triggerRefresh, showToast, setActiveTab } = useApp();

  // Core data & text input state
  const [inputText, setInputText] = useState('');
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);

  // Inline preview tray state (zero external popup modal)
  const [previewSource, setPreviewSource] = useState<PreviewSource>('TEXT');
  const [draftItems, setDraftItems] = useState<MultiTxDraftItem[]>([]);
  const [unparsedInfo, setUnparsedInfo] = useState<string[]>([]);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [aiQuota, setAiQuota] = useState<ReceiptScanQuotaInfo | VoiceAudioQuotaInfo | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);

  // Inline AI processing & notice state
  const [processingStage, setProcessingStage] = useState<ProcessingStage>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  // Inline voice recording state (Tahap 4B — in-place morphing bar, zero modal)
  const [recording, setRecording] = useState(false);
  const [calibratingNoise, setCalibratingNoise] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(EMPTY_WAVEFORM);
  const [pendingVoiceList, setPendingVoiceList] = useState<PendingVoiceRecording[]>([]);
  const [retryingVoiceId, setRetryingVoiceId] = useState<string | null>(null);

  // Voice monetization / soft-gate state (3x free taste, inline hospitality card)
  const voiceScopeId = user?.family_id || user?.user_id || 'guest';
  const [canUseVoiceAi, setCanUseVoiceAi] = useState<boolean>(() =>
    isDevSandboxToken(getSessionToken())
  );
  const [voiceTasteRemaining, setVoiceTasteRemaining] = useState<number>(() =>
    getRemainingVoiceTasteTries(voiceScopeId)
  );
  const [showVoiceUpgradeCard, setShowVoiceUpgradeCard] = useState(false);

  // Refs
  const inputRef = useRef<HTMLInputElement | null>(null);
  const aiScanInputRef = useRef<HTMLInputElement | null>(null);
  const writableWalletsRef = useRef<WalletRecord[]>([]);
  const categoriesRef = useRef<CategoryConfig[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef<number>(0);
  const cancelRecordFlagRef = useRef<boolean>(false);
  const chosenMimeRef = useRef<string>('audio/webm;codecs=opus');

  const writableWallets = useMemo(
    () => wallets.filter((w) => w.status !== 'ARCHIVED' && !w.is_read_only),
    [wallets]
  );

  useEffect(() => {
    writableWalletsRef.current = writableWallets;
  }, [writableWallets]);

  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);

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

  const stopRecording = useCallback(
    (cancel: boolean) => {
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
    },
    [cleanupRecordingResources]
  );

  useEffect(() => {
    setVoiceTasteRemaining(getRemainingVoiceTasteTries(voiceScopeId));
  }, [voiceScopeId, open]);

  useEffect(() => {
    if (!open) {
      cancelRecordFlagRef.current = true;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      cleanupRecordingResources();
      setProcessingStage(null);
      setInlineNotice(null);
      setShowVoiceUpgradeCard(false);
      setDraftItems([]);
      setUnparsedInfo([]);
      setVoiceTranscript('');
      setAiQuota(null);
      return;
    }

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);

    let cancelled = false;
    void Promise.all([
      callGas<{ wallets: WalletRecord[] }>('wallet.list', {}),
      callGas<{ categories: CategoryConfig[] }>('config.get', {}),
      listPendingVoiceRecordings(),
    ]).then(([wRes, cRes, pendingAudio]) => {
      if (cancelled) return;
      if (isGasSuccess(wRes) && wRes.data?.wallets) {
        setWallets(wRes.data.wallets.filter((w) => w.status !== 'ARCHIVED'));
      }
      if (isGasSuccess(cRes) && cRes.data?.categories) {
        setCategories(cRes.data.categories);
      }
      setPendingVoiceList(pendingAudio);
    });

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
      window.clearTimeout(focusTimer);
      cancelled = true;
      cleanupRecordingResources();
    };
  }, [open, user?.user_id, user?.family_id, user?.created_at, refreshTick, cleanupRecordingResources]);

  const isBusy = processingStage !== null || savingBatch;
  const hasPreview = draftItems.length > 0;

  useEffect(() => {
    if (!open || recording || isBusy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (hasPreview) {
        setDraftItems([]);
        setUnparsedInfo([]);
        setVoiceTranscript('');
        setAiQuota(null);
      } else if (showVoiceUpgradeCard) {
        setShowVoiceUpgradeCard(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, recording, isBusy, hasPreview, showVoiceUpgradeCard, onClose]);

  const voiceAllowedNow = canTriggerVoiceEntry(canUseVoiceAi, voiceTasteRemaining);
  const voiceSoftGate = useMemo(
    () => getSoftGateEditorialCopy('voice', voiceTasteRemaining, VOICE_TASTE_MAX_TRIES),
    [voiceTasteRemaining]
  );

  const liveParse = useMemo(
    () =>
      parseMultiNaturalTransactions(inputText, {
        wallets: writableWallets,
        defaultWalletId: writableWallets[0]?.wallet_id || null,
      }),
    [inputText, writableWallets]
  );

  const handleOpenTextPreview = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (!inputText.trim() || isBusy || recording) return;
      const parsed = parseMultiNaturalTransactions(inputText, {
        wallets: writableWallets,
        defaultWalletId: writableWallets[0]?.wallet_id || null,
      });
      if (parsed.items.length === 0) {
        setInlineNotice('Sertakan nominal agar bisa dibaca, contoh: "kopi 25k, bensin 50rb".');
        return;
      }
      setInlineNotice(null);
      setShowVoiceUpgradeCard(false);
      setPreviewSource('TEXT');
      setVoiceTranscript('');
      setAiQuota(null);
      setDraftItems(parsed.items);
      setUnparsedInfo(parsed.unparsedSegments);
    },
    [inputText, isBusy, recording, writableWallets]
  );

  // --- DIRECT SCAN AI (NO MODAL) ---
  const handleCameraScanClick = useCallback(() => {
    if (isBusy || recording) return;
    setInlineNotice(null);
    setShowVoiceUpgradeCard(false);
    if (!isAiReceiptScanEnabled()) {
      setInlineNotice(
        'Scan Struk AI sedang dimatikan di Pengaturan Penyimpanan & Privasi. Aktifkan kembali untuk memindai struk otomatis.'
      );
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setInlineNotice(
        'Sedang offline — Scan Struk AI butuh internet. Silakan ketik transaksi manual di bawah ini.'
      );
      inputRef.current?.focus();
      return;
    }
    aiScanInputRef.current?.click();
  }, [isBusy, recording]);

  const handleAiReceiptScanFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setProcessingStage('receipt');
      setInlineNotice(null);
      setShowVoiceUpgradeCard(false);
      try {
        let currentWallets = writableWalletsRef.current;
        let currentCategories = categoriesRef.current;

        if (currentWallets.length === 0 || currentCategories.length === 0) {
          const [wRes, cRes] = await Promise.all([
            callGas<{ wallets: WalletRecord[] }>('wallet.list', {}),
            callGas<{ categories: CategoryConfig[] }>('config.get', {}),
          ]);
          if (isGasSuccess(wRes) && wRes.data?.wallets) {
            const active = wRes.data.wallets.filter((w) => w.status !== 'ARCHIVED');
            setWallets(active);
            currentWallets = active.filter((w) => !w.is_read_only);
          }
          if (isGasSuccess(cRes) && cRes.data?.categories) {
            setCategories(cRes.data.categories);
            currentCategories = cRes.data.categories;
          }
        }

        const activeCats = currentCategories.filter((c) => c.is_active);
        const scan = await scanReceiptImageWithGemini(file, {
          categories: activeCats.map((c) => ({
            key: c.category_key,
            label: c.label,
            kind: c.kind,
          })),
          wallets: currentWallets.map((w) => ({
            id: w.wallet_id,
            name: w.name,
          })),
        });

        if (!scan.ok) {
          setInlineNotice(scan.message || 'Gagal membaca struk dengan Gemini AI.');
          return;
        }

        const r = scan.result;
        const occurredAt =
          r.occurred_at && /^\d{4}-\d{2}-\d{2}/.test(r.occurred_at)
            ? r.occurred_at.slice(0, 10)
            : getTodayDateKey();

        const matchedWallet = r.suggested_wallet_name
          ? currentWallets.find((w) =>
              w.name.toLowerCase().includes(r.suggested_wallet_name.toLowerCase())
            )
          : undefined;
        const defaultWalletId = matchedWallet?.wallet_id || currentWallets[0]?.wallet_id || null;

        const validCatSet = new Set(activeCats.map((c) => c.category_key));
        const resolveCategory = (rawKey: string | undefined, txType: MultiTxDraftType): string => {
          if (txType === 'TRANSFER') return 'transfer';
          if (rawKey && (validCatSet.size === 0 || validCatSet.has(rawKey))) {
            return rawKey;
          }
          return txType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya';
        };

        const batchPrefix = `scan_${Date.now()}`;
        let nextDrafts: MultiTxDraftItem[] = [];

        if (r.items && r.items.length >= 2) {
          nextDrafts = r.items.map((it, idx) => {
            const baseNote = it.name.trim() || r.merchant_or_note || `Item struk #${idx + 1}`;
            const taggedNote = r.receipt_tag
              ? ensureReceiptTagInNote(baseNote, r.receipt_tag)
              : baseNote;
            return {
              id: `${batchPrefix}_${idx}`,
              tx_type: 'EXPENSE',
              amount: Math.max(0, Math.round(it.amount)),
              note: taggedNote,
              category_key: resolveCategory(
                it.suggested_category_key || r.suggested_category_key,
                'EXPENSE'
              ),
              wallet_id: defaultWalletId,
              from_wallet_id: null,
              to_wallet_id: null,
              wallet_hint: r.suggested_wallet_name || null,
              to_wallet_hint: null,
              raw_segment: taggedNote,
              confidence: r.confidence === 'HIGH' ? 'HIGH' : 'MEDIUM',
              occurred_at: occurredAt,
            };
          });
        } else {
          const txType: MultiTxDraftType =
            r.tx_type === 'INCOME' || r.tx_type === 'TRANSFER' ? r.tx_type : 'EXPENSE';
          const baseNote = (r.merchant_or_note || '').trim() || 'Scan Struk AI';
          const taggedNote = r.receipt_tag
            ? ensureReceiptTagInNote(baseNote, r.receipt_tag)
            : baseNote;
          const altWallet = currentWallets.find((w) => w.wallet_id !== defaultWalletId);
          nextDrafts = [
            {
              id: `${batchPrefix}_0`,
              tx_type: txType,
              amount: Math.max(0, Math.round(r.amount || 0)),
              note: taggedNote,
              category_key: resolveCategory(r.suggested_category_key, txType),
              wallet_id: txType === 'TRANSFER' ? null : defaultWalletId,
              from_wallet_id: txType === 'TRANSFER' ? defaultWalletId : null,
              to_wallet_id: txType === 'TRANSFER' ? altWallet?.wallet_id || null : null,
              wallet_hint: r.suggested_wallet_name || null,
              to_wallet_hint: null,
              raw_segment: taggedNote,
              confidence: r.confidence === 'HIGH' ? 'HIGH' : 'MEDIUM',
              occurred_at: occurredAt,
            },
          ];
        }

        setPreviewSource('RECEIPT_AI');
        setVoiceTranscript('');
        setAiQuota(r.quota || null);
        setUnparsedInfo([]);
        setDraftItems(nextDrafts);

        if (r.enhanced_for_ocr) {
          showToast('Foto redup dicerahkan otomatis dan struk berhasil dibaca.', 'success');
        }
      } catch (err) {
        setInlineNotice(err instanceof Error ? err.message : 'Gagal memproses foto struk.');
      } finally {
        setProcessingStage(null);
        if (aiScanInputRef.current) aiScanInputRef.current.value = '';
      }
    },
    [showToast]
  );

  // --- DIRECT INLINE VOICE AI (NO MODAL, MORPHS BAR IN PLACE) ---
  const sendVoicePayloadToGemini = useCallback(
    async (payload: {
      mimeType: string;
      base64Data: string;
      durationMs: number;
      existingPendingId?: string;
    }) => {
      setProcessingStage('voice');
      setInlineNotice(null);
      if (payload.existingPendingId) setRetryingVoiceId(payload.existingPendingId);

      try {
        const currentCats = categoriesRef.current.filter((c) => c.is_active);
        const currentWallets = writableWalletsRef.current;

        const res = await parseVoiceAudioWithGemini({
          mimeType: payload.mimeType,
          base64Data: payload.base64Data,
          durationMs: payload.durationMs,
          categories: currentCats.map((c) => ({
            key: c.category_key,
            label: c.label,
            kind: c.kind,
          })),
          wallets: currentWallets.map((w) => ({ id: w.wallet_id, name: w.name })),
        });

        if (res.quota) {
          setAiQuota(res.quota);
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
          setInlineNotice(res.error || 'Gagal memproses rekaman suara.');
          return;
        }

        if (payload.existingPendingId) {
          const nextPending = await deletePendingVoiceRecording(payload.existingPendingId);
          setPendingVoiceList(nextPending);
        }

        if (!canUseVoiceAi) {
          const usedAfter = incrementVoiceTasteUsage(voiceScopeId);
          const remainingAfter = getRemainingVoiceTasteTries(voiceScopeId, usedAfter);
          setVoiceTasteRemaining(remainingAfter);
          if (remainingAfter === 0) {
            showToast(
              `Cicipan gratis Catat Suara AI (${VOICE_TASTE_MAX_TRIES}/${VOICE_TASTE_MAX_TRIES}) telah dipakai. Anda bisa lanjut ketik manual atau buka Lifetime kapan saja.`,
              'info'
            );
          }
        }

        const items = res.items || [];
        setVoiceTranscript(res.transcript || '');
        if (items.length === 0) {
          setDraftItems([]);
          setInlineNotice(
            'Tidak ada transaksi bernominal terdeteksi di rekaman. Coba rekam ulang atau ketik manual.'
          );
          inputRef.current?.focus();
          return;
        }

        const mappedDrafts: MultiTxDraftItem[] = items.map((it) => {
          const occurredAt =
            it.occurred_at && /^\d{4}-\d{2}-\d{2}/.test(it.occurred_at)
              ? it.occurred_at.slice(0, 10)
              : getTodayDateKey();
          const defaultCat =
            it.tx_type === 'TRANSFER'
              ? 'transfer'
              : it.tx_type === 'INCOME'
              ? 'gaji_bulanan'
              : 'spending_lainnya';
          return {
            id: it.id,
            tx_type: it.tx_type,
            amount: Math.max(0, Math.round(it.amount || 0)),
            note: (it.merchant_or_note || '').trim() || 'Transaksi Suara',
            category_key: it.category_key || defaultCat,
            wallet_id: it.tx_type === 'TRANSFER' ? null : it.wallet_id,
            from_wallet_id: it.tx_type === 'TRANSFER' ? it.from_wallet_id : null,
            to_wallet_id: it.tx_type === 'TRANSFER' ? it.to_wallet_id : null,
            wallet_hint: null,
            to_wallet_hint: null,
            raw_segment: it.merchant_or_note || '',
            confidence: 'HIGH',
            occurred_at: occurredAt,
          };
        });

        setPreviewSource('VOICE_AI');
        setUnparsedInfo([]);
        setDraftItems(mappedDrafts);
      } finally {
        setProcessingStage(null);
        setRetryingVoiceId(null);
      }
    },
    [canUseVoiceAi, showToast, voiceScopeId]
  );

  const handleStartInlineVoice = useCallback(async () => {
    if (isBusy) return;
    if (!voiceAllowedNow) {
      setShowVoiceUpgradeCard(true);
      setInlineNotice(null);
      return;
    }

    setShowVoiceUpgradeCard(false);
    setInlineNotice(null);

    if (recording) {
      stopRecording(false);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setInlineNotice(
        'Sedang offline — rekam suara AI butuh internet. Silakan ketik cepat di kolom bawah ini.'
      );
      inputRef.current?.focus();
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setInlineNotice('Mikrofon memerlukan koneksi aman (HTTPS). Silakan ketik transaksi manual.');
      inputRef.current?.focus();
      return;
    }

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setInlineNotice(
        'Browser ini belum mendukung rekaman suara MediaRecorder. Silakan ketik cepat di kolom teks.'
      );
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
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
          ? isEmbeddedIframe
            ? 'Pratinjau iframe memblokir mikrofon. Buka langsung di sakuruma.pages.dev atau ketik transaksi di kolom bawah.'
            : 'Izin mikrofon ditolak. Anda bisa langsung mengetik transaksi di kolom bawah ini.'
          : errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
          ? 'Mikrofon tidak ditemukan di perangkat ini. Silakan ketik transaksi di kolom bawah.'
          : 'Tidak dapat mengakses mikrofon. Silakan ketik transaksi di kolom bawah.';
      setInlineNotice(msg);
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
        setInlineNotice('Gagal memulai perekam suara. Silakan ketik transaksi di kolom bawah.');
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
    setDraftItems([]);
    setVoiceTranscript('');

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const wasCancelled = cancelRecordFlagRef.current;
      const durationMs = Math.min(
        VOICE_MAX_DURATION_MS,
        Math.max(500, Date.now() - recordStartedAtRef.current)
      );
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
          return sendVoicePayloadToGemini({
            mimeType,
            base64Data,
            durationMs,
          });
        })
        .catch(() => {
          setInlineNotice('Gagal membaca hasil rekaman suara.');
        });
    };

    // Kalibrasi noise 400 ms + auto-stop hening ~2 detik + real-time waveform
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
      setInlineNotice('Gagal memulai perekaman suara.');
    }
  }, [
    cleanupRecordingResources,
    isBusy,
    recording,
    sendVoicePayloadToGemini,
    stopRecording,
    voiceAllowedNow,
  ]);

  // --- INLINE DRAFT EDITING & BATCH SAVE ---
  const updateDraftItem = useCallback(
    (id: string, patch: Partial<MultiTxDraftItem>) => {
      setDraftItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const next = { ...item, ...patch };
          if (patch.tx_type === 'TRANSFER') {
            next.wallet_id = null;
            if (!next.from_wallet_id && writableWallets[0]) {
              next.from_wallet_id = writableWallets[0].wallet_id;
            }
            if (!next.to_wallet_id && writableWallets.length > 1) {
              const alt = writableWallets.find((w) => w.wallet_id !== next.from_wallet_id);
              next.to_wallet_id = alt?.wallet_id || null;
            }
          } else if (patch.tx_type) {
            next.from_wallet_id = null;
            next.to_wallet_id = null;
            if (!next.wallet_id && writableWallets[0]) {
              next.wallet_id = writableWallets[0].wallet_id;
            }
          }
          return next;
        })
      );
    },
    [writableWallets]
  );

  const removeDraftItem = useCallback((id: string) => {
    setDraftItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearPreviewTray = useCallback(() => {
    setDraftItems([]);
    setUnparsedInfo([]);
    setVoiceTranscript('');
    setAiQuota(null);
  }, []);

  const allDraftsValid = useMemo(
    () => draftItems.length > 0 && draftItems.every((item) => isMultiTxDraftValid(item)),
    [draftItems]
  );

  const handleSaveAll = useCallback(async () => {
    if (!allDraftsValid || savingBatch) return;
    setSavingBatch(true);
    let savedCount = 0;
    let queuedCount = 0;
    const failedItems: MultiTxDraftItem[] = [];

    try {
      for (const item of draftItems) {
        const occurredAt = item.occurred_at || getTodayDateKey();
        const fallbackNote =
          previewSource === 'RECEIPT_AI'
            ? 'Scan Struk AI'
            : previewSource === 'VOICE_AI'
            ? 'Transaksi Suara'
            : 'Catatan cepat';

        const payload =
          item.tx_type === 'TRANSFER'
            ? {
                tx_type: 'TRANSFER' as const,
                wallet_id: item.from_wallet_id,
                to_wallet_id: item.to_wallet_id,
                amount: Math.round(item.amount),
                category_key: 'transfer',
                occurred_at: occurredAt,
                note: item.note.trim() || 'Transfer antar dompet',
              }
            : {
                tx_type: item.tx_type,
                wallet_id: item.wallet_id,
                amount: Math.round(item.amount),
                category_key:
                  item.category_key ||
                  (item.tx_type === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya'),
                occurred_at: occurredAt,
                note: item.note.trim() || fallbackNote,
              };

        const res = await callGas('tx.create', payload, {
          idempotencyKey: newIdempotencyKey(),
        });

        if (isGasSuccess(res)) {
          if (res.code === 'QUEUED_OFFLINE') {
            queuedCount += 1;
          } else {
            savedCount += 1;
          }
        } else {
          failedItems.push(item);
        }
      }

      if (failedItems.length === 0) {
        clearPreviewTray();
        setInputText('');
        onClose();
        triggerRefresh();
        if (queuedCount > 0 && savedCount === 0) {
          showToast(
            `${queuedCount} transaksi disimpan di antrean offline dan otomatis terkirim saat online.`,
            'info'
          );
        } else if (queuedCount > 0) {
          showToast(
            `${savedCount} transaksi tersimpan, ${queuedCount} masuk antrean offline.`,
            'success'
          );
        } else {
          showToast(`${savedCount} transaksi berhasil disimpan.`, 'success');
        }
      } else {
        setDraftItems(failedItems);
        triggerRefresh();
        showToast(
          `${savedCount + queuedCount} tersimpan, ${failedItems.length} perlu diperiksa ulang.`,
          'error'
        );
      }
    } finally {
      setSavingBatch(false);
    }
  }, [
    allDraftsValid,
    clearPreviewTray,
    draftItems,
    onClose,
    previewSource,
    savingBatch,
    showToast,
    triggerRefresh,
  ]);

  const getCategoryOptions = useCallback(
    (txType: MultiTxDraftType) => {
      if (txType === 'TRANSFER') return [];
      const fromConfig = categories
        .filter((c) => c.kind === txType)
        .map((c) => ({ key: c.category_key, label: c.label }));
      if (fromConfig.length > 0) return fromConfig;
      return txType === 'INCOME' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
    },
    [categories]
  );

  const hasTypedText = inputText.trim().length > 0;
  const previewTitle =
    previewSource === 'RECEIPT_AI'
      ? `Hasil Scan Struk AI (${draftItems.length})`
      : previewSource === 'VOICE_AI'
      ? `Hasil Suara AI (${draftItems.length})`
      : `Pratinjau Catat Cepat (${draftItems.length})`;

  return (
    <>
      {/* Hidden native file input untuk Scan Struk AI langsung (tanpa modal tambahan) */}
      <input
        ref={aiScanInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void handleAiReceiptScanFile(e)}
        data-testid="floating-chat-scan-ai-input"
        className="hidden"
      />

      <AnimatePresence>
        {open && (
          <>
            {/* Tap-outside dismiss scrim */}
            <motion.div
              key="floating-chat-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_PREMIUM }}
              onClick={() => {
                if (!recording && !isBusy) onClose();
              }}
              aria-hidden="true"
              className="fixed inset-0 z-[55] bg-black/25"
            />

            {/* Single Unified Morphing Floating Dock (ZERO extra modals) */}
            <motion.div
              key="floating-chat-dock"
              data-testid="floating-chat-input-bar"
              initial={{ opacity: 0, y: 22, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className={`floating-chat-bar-mobile fixed left-0 right-0 z-[60] px-3 transition-[left] duration-200 ${
                sidebarCollapsed ? 'md:left-[76px]' : 'md:left-[240px]'
              }`}
            >
              <div className="mx-auto flex max-w-2xl flex-col gap-2">
                {/* 1. INLINE EDITABLE PREVIEW TRAY (Teks / Scan AI / Suara AI — tanpa modal tambahan!) */}
                <AnimatePresence>
                  {hasPreview && !recording && (
                    <motion.section
                      key="inline-preview-tray"
                      data-testid="floating-chat-inline-preview"
                      aria-label={previewTitle}
                      initial={{ opacity: 0, y: 14, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      className="flex max-h-[60dvh] flex-col overflow-hidden rounded-3xl border border-line bg-canvas shadow-[0_18px_44px_-12px_rgba(35,31,28,0.28)] dark:bg-surface"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-line/80 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-accent-soft text-accent">
                              <MatIcon
                                name={
                                  previewSource === 'RECEIPT_AI'
                                    ? 'photo_camera'
                                    : previewSource === 'VOICE_AI'
                                    ? 'mic'
                                    : 'bolt'
                                }
                                size={14}
                                filled
                              />
                            </span>
                            <h3 className="text-xs font-extrabold tracking-tight text-ink sm:text-sm">
                              {previewTitle}
                            </h3>
                            {aiQuota && aiQuota.limit > 0 && (
                              <span
                                data-testid="floating-chat-ai-quota"
                                className="rounded-full border border-accent/20 bg-accent-soft/70 px-2 py-0.5 text-[10px] font-semibold text-accent"
                              >
                                Sisa AI: {aiQuota.remaining}/{aiQuota.limit}
                              </span>
                            )}
                          </div>
                          {voiceTranscript ? (
                            <p className="mt-1 truncate text-[11px] italic text-muted">
                              &ldquo;{voiceTranscript}&rdquo;
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[11px] text-muted">
                              Periksa nominal &amp; dompet, lalu simpan sekaligus.
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={savingBatch}
                          onClick={clearPreviewTray}
                          aria-label="Tutup pratinjau"
                          className="tactile flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink disabled:opacity-50"
                        >
                          <MatIcon name="close" size={16} />
                        </button>
                      </div>

                      <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3.5">
                        {unparsedInfo.length > 0 && (
                          <div className="rounded-2xl border border-pastel-butter-line bg-pastel-butter/70 px-3 py-2 text-[11px] text-pastel-butter-ink">
                            Bagian tanpa nominal dilewati:{' '}
                            <strong>{unparsedInfo.join(', ')}</strong>
                          </div>
                        )}

                        {draftItems.map((item, idx) => {
                          const catOptions = getCategoryOptions(item.tx_type);
                          const valid = isMultiTxDraftValid(item);
                          return (
                            <div
                              key={item.id}
                              data-testid={`floating-chat-draft-card-${idx}`}
                              className={`rounded-2xl border p-3 transition-colors ${
                                valid
                                  ? 'border-line bg-surface dark:bg-elevated'
                                  : 'border-expense/50 bg-expense-soft/45'
                              }`}
                            >
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[11px] font-semibold">
                                  {(['EXPENSE', 'INCOME', 'TRANSFER'] as const).map((t) => (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() => updateDraftItem(item.id, { tx_type: t })}
                                      className={`rounded-md px-2 py-0.5 transition-colors ${
                                        item.tx_type === t
                                          ? 'bg-accent text-accent-on'
                                          : 'text-muted hover:text-ink'
                                      }`}
                                    >
                                      {t === 'EXPENSE'
                                        ? 'Keluar'
                                        : t === 'INCOME'
                                        ? 'Masuk'
                                        : 'Transfer'}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeDraftItem(item.id)}
                                  aria-label={`Hapus item ${idx + 1}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-expense-soft hover:text-expense"
                                >
                                  <MatIcon name="delete_outline" size={16} />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                  <span>Catatan</span>
                                  <input
                                    type="text"
                                    value={item.note}
                                    onChange={(e) =>
                                      updateDraftItem(item.id, { note: e.target.value })
                                    }
                                    className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                  />
                                </label>

                                <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                  <span>Nominal (Rp)</span>
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.amount || ''}
                                    onChange={(e) =>
                                      updateDraftItem(item.id, {
                                        amount: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs font-bold tabular-nums text-ink focus:border-accent focus:outline-none"
                                  />
                                </label>

                                {item.tx_type === 'TRANSFER' ? (
                                  <>
                                    <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                      <span>
                                        Dari Dompet {item.from_wallet_id ? '' : '(wajib)'}
                                      </span>
                                      <select
                                        value={item.from_wallet_id || ''}
                                        onChange={(e) =>
                                          updateDraftItem(item.id, {
                                            from_wallet_id: e.target.value || null,
                                          })
                                        }
                                        className={`h-9 rounded-xl border bg-surface px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none ${
                                          !item.from_wallet_id ? 'border-expense' : 'border-line'
                                        }`}
                                      >
                                        <option value="">Pilih asal...</option>
                                        {writableWallets.map((w) => (
                                          <option key={w.wallet_id} value={w.wallet_id}>
                                            {w.name}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                      <span>
                                        Ke Dompet {item.to_wallet_id ? '' : '(wajib)'}
                                      </span>
                                      <select
                                        value={item.to_wallet_id || ''}
                                        onChange={(e) =>
                                          updateDraftItem(item.id, {
                                            to_wallet_id: e.target.value || null,
                                          })
                                        }
                                        className={`h-9 rounded-xl border bg-surface px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none ${
                                          !item.to_wallet_id ||
                                          item.to_wallet_id === item.from_wallet_id
                                            ? 'border-expense'
                                            : 'border-line'
                                        }`}
                                      >
                                        <option value="">Pilih tujuan...</option>
                                        {writableWallets.map((w) => (
                                          <option key={w.wallet_id} value={w.wallet_id}>
                                            {w.name}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  </>
                                ) : (
                                  <>
                                    <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                      <span>Dompet {item.wallet_id ? '' : '(wajib pilih)'}</span>
                                      <select
                                        value={item.wallet_id || ''}
                                        onChange={(e) =>
                                          updateDraftItem(item.id, {
                                            wallet_id: e.target.value || null,
                                          })
                                        }
                                        className={`h-9 rounded-xl border bg-surface px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none ${
                                          !item.wallet_id ? 'border-expense' : 'border-line'
                                        }`}
                                      >
                                        <option value="">Pilih dompet...</option>
                                        {writableWallets.map((w) => (
                                          <option key={w.wallet_id} value={w.wallet_id}>
                                            {w.name}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-muted">
                                      <span>Kategori</span>
                                      <select
                                        value={item.category_key}
                                        onChange={(e) =>
                                          updateDraftItem(item.id, { category_key: e.target.value })
                                        }
                                        className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                                      >
                                        {catOptions.map((c) => (
                                          <option key={c.key} value={c.key}>
                                            {c.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  </>
                                )}
                              </div>

                              {!valid && (
                                <p className="mt-1.5 text-[10px] font-semibold text-expense">
                                  {item.tx_type === 'TRANSFER'
                                    ? 'Pilih dompet asal & tujuan berbeda serta nominal > 0.'
                                    : 'Pastikan nominal > 0 dan dompet aktif telah dipilih.'}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-line bg-canvas px-4 py-2.5 dark:bg-surface">
                        <button
                          type="button"
                          disabled={savingBatch}
                          onClick={clearPreviewTray}
                          className="tactile min-h-[38px] rounded-full border border-line px-4 text-xs font-semibold text-muted hover:bg-elevated hover:text-ink"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={!allDraftsValid || savingBatch}
                          data-testid="floating-chat-save-all"
                          onClick={() => void handleSaveAll()}
                          className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-bold text-accent-on shadow-sm disabled:opacity-45"
                        >
                          <MatIcon
                            name={savingBatch ? 'hourglass_top' : 'check_circle'}
                            size={16}
                          />
                          <span>
                            {savingBatch
                              ? 'Menyimpan...'
                              : `Simpan Semua (${draftItems.length})`}
                          </span>
                        </button>
                      </div>
                    </motion.section>
                  )}
                </AnimatePresence>

                {/* 2. INLINE SOFT-GATE HOSPITALITY CARD (saat 3x cicipan suara gratis habis — tanpa modal!) */}
                <AnimatePresence>
                  {showVoiceUpgradeCard && !canUseVoiceAi && !hasPreview && !recording && (
                    <motion.div
                      key="inline-voice-upgrade"
                      data-testid="floating-chat-voice-upgrade"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={SPRING_SNAPPY}
                      className="rounded-3xl border border-pastel-butter-line bg-canvas p-4 shadow-xl dark:bg-surface"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pastel-butter text-pastel-butter-ink">
                          <MatIcon name="auto_awesome" size={18} filled />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs font-extrabold text-ink">{voiceSoftGate.title}</p>
                          <p className="text-[11px] leading-relaxed text-muted">
                            {voiceSoftGate.body}
                          </p>
                          <p className="text-[10px] font-medium text-pastel-sage-ink">
                            {voiceSoftGate.reassurance}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setShowVoiceUpgradeCard(false);
                                onClose();
                                setActiveTab('storage');
                              }}
                              className="tactile inline-flex min-h-[34px] items-center gap-1 rounded-full bg-accent px-3.5 text-[11px] font-bold text-accent-on shadow-xs hover:opacity-95"
                            >
                              <MatIcon name="workspace_premium" size={14} filled />
                              <span>Lihat Paket Lifetime</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowVoiceUpgradeCard(false);
                                inputRef.current?.focus();
                              }}
                              className="tactile inline-flex min-h-[34px] items-center rounded-full border border-line bg-surface px-3.5 text-[11px] font-semibold text-ink hover:border-accent/40 dark:bg-elevated"
                            >
                              Lanjut Ketik Manual
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 3. INLINE PENDING VOICE RETRY STRIP (IndexedDB maks 3, 24 jam — tanpa modal!) */}
                <AnimatePresence>
                  {pendingVoiceList.length > 0 && !recording && !hasPreview && !isBusy && (
                    <motion.div
                      key="inline-pending-voice"
                      data-testid="floating-chat-pending-voice"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-1.5 rounded-2xl border border-line bg-canvas p-3 shadow-md dark:bg-surface"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-ink">
                        <span>Rekaman belum terkirim ({pendingVoiceList.length}/3)</span>
                        <span className="text-[10px] font-normal text-muted">Tersimpan 24 jam</span>
                      </div>
                      {pendingVoiceList.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] dark:bg-elevated"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">
                              Rekaman {formatSecClock(rec.durationMs)}
                            </p>
                            <p className="truncate text-[10px] text-muted">
                              {rec.lastError || 'Menunggu sinyal untuk dikirim ulang'}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={retryingVoiceId === rec.id}
                              onClick={() =>
                                void sendVoicePayloadToGemini({
                                  mimeType: rec.mimeType,
                                  base64Data: rec.base64Data,
                                  durationMs: rec.durationMs,
                                  existingPendingId: rec.id,
                                })
                              }
                              className="tactile rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold text-accent-on disabled:opacity-50"
                            >
                              {retryingVoiceId === rec.id ? 'Mengirim...' : 'Kirim Ulang'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void deletePendingVoiceRecording(rec.id).then(setPendingVoiceList);
                              }}
                              aria-label="Hapus rekaman tertunda"
                              className="tactile rounded-full border border-line bg-surface px-2 py-1 text-[10px] font-semibold text-muted hover:text-expense"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 4. INLINE NOTICE PILL (Offline / izin mikrofon / pesan lembut — tanpa modal!) */}
                <AnimatePresence>
                  {inlineNotice && !recording && !isBusy && !hasPreview && (
                    <motion.div
                      key="inline-notice-pill"
                      role="status"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.14 }}
                      className="flex items-start justify-between gap-2 rounded-2xl border border-pastel-butter-line bg-canvas px-3.5 py-2 text-[11px] text-ink shadow-md dark:bg-surface"
                    >
                      <div className="flex items-start gap-2">
                        <MatIcon
                          name="info"
                          size={15}
                          className="mt-0.5 shrink-0 text-pastel-butter-ink"
                        />
                        <span className="leading-relaxed">{inlineNotice}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInlineNotice(null)}
                        aria-label="Tutup pemberitahuan"
                        className="shrink-0 text-muted hover:text-ink"
                      >
                        <MatIcon name="close" size={14} />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 5. LIVE DETECTION PILL ATAU CONTOH CEPAT 1-BARIS (saat idle) */}
                <AnimatePresence>
                  {!recording && !isBusy && !hasPreview && !showVoiceUpgradeCard && (
                    liveParse.items.length > 0 ? (
                      <motion.button
                        key="live-parse-pill"
                        type="button"
                        onClick={() => handleOpenTextPreview()}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 4 }}
                        transition={{ duration: 0.14 }}
                        className="tactile flex w-full items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-canvas px-3.5 py-2 text-left text-[11px] shadow-md hover:border-accent/55 dark:bg-surface"
                      >
                        <span className="truncate font-semibold text-ink">
                          <span className="text-accent">{liveParse.items.length} transaksi</span>{' '}
                          terdeteksi:{' '}
                          {liveParse.items
                            .slice(0, 2)
                            .map((it) => `${it.note} (${formatIdr(it.amount)})`)
                            .join(' · ')}
                          {liveParse.items.length > 2
                            ? ` +${liveParse.items.length - 2} lagi`
                            : ''}
                        </span>
                        <span className="shrink-0 font-bold text-accent">Tinjau →</span>
                      </motion.button>
                    ) : (
                      !hasTypedText &&
                      !inlineNotice && (
                        <motion.div
                          key="quick-hints-strip"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 4 }}
                          transition={{ duration: 0.14 }}
                          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-1"
                        >
                          {QUICK_NATURAL_HINTS.map((hint) => (
                            <button
                              key={hint.label}
                              type="button"
                              onClick={() => {
                                setInputText(hint.value);
                                inputRef.current?.focus();
                              }}
                              className="tactile shrink-0 rounded-full border border-line bg-canvas px-3 py-1 text-[11px] font-medium text-muted shadow-xs transition-colors hover:border-accent/45 hover:text-ink dark:bg-surface"
                            >
                              {hint.label}
                            </button>
                          ))}
                        </motion.div>
                      )
                    )
                  )}
                </AnimatePresence>

                {/* 6. UNIFIED MORPHING FLOATING CAPSULE (Idle / Recording / Processing) */}
                {recording ? (
                  <div
                    data-testid="floating-chat-recording-bar"
                    className="space-y-1.5"
                  >
                    <div className="flex items-center gap-2 rounded-full border border-expense/45 bg-canvas p-1.5 shadow-[0_14px_36px_-8px_rgba(35,31,28,0.28)] dark:bg-surface">
                      <button
                        type="button"
                        onClick={() => stopRecording(true)}
                        data-testid="floating-chat-voice-cancel"
                        aria-label="Batalkan rekaman suara"
                        title="Batal"
                        className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:bg-expense-soft hover:text-expense dark:bg-elevated"
                      >
                        <MatIcon name="close" size={20} />
                      </button>

                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-expense">
                            <span className="h-2 w-2 shrink-0 animate-ping rounded-full bg-expense" />
                            <span className="truncate">
                              {calibratingNoise
                                ? 'Kalibrasi suara sekitar...'
                                : 'Mendengarkan · hening ~2d selesai'}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono font-bold tabular-nums text-ink">
                            {formatSecClock(recordElapsedMs)} / 00:45
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="flex h-5 items-center justify-center gap-1"
                        >
                          {waveformBars.map((level, idx) => (
                            <span
                              key={idx}
                              style={{ height: `${Math.max(18, Math.round(level * 100))}%` }}
                              className="w-1 rounded-full bg-accent transition-[height] duration-75"
                            />
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => stopRecording(false)}
                        data-testid="floating-chat-voice-finish"
                        aria-label="Selesaikan dan proses rekaman suara"
                        className="tactile inline-flex h-11 shrink-0 items-center gap-1 rounded-full bg-accent px-4 text-xs font-bold text-accent-on shadow-sm hover:brightness-105"
                      >
                        <MatIcon name="check" size={18} />
                        <span>Selesai</span>
                      </button>
                    </div>
                    <p
                      data-testid="floating-chat-voice-privacy"
                      className="text-center text-[10px] text-muted"
                    >
                      Suara diproses sementara oleh Google Gemini AI · tidak disimpan di server Sakuruma.
                    </p>
                  </div>
                ) : processingStage !== null ? (
                  <div
                    data-testid="floating-chat-processing-bar"
                    className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-full border border-accent/35 bg-canvas px-5 py-2 text-xs font-semibold text-accent shadow-[0_14px_36px_-8px_rgba(35,31,28,0.28)] dark:bg-surface"
                  >
                    <MatIcon name="auto_awesome" size={18} className="animate-pulse" />
                    <span>
                      {processingStage === 'receipt'
                        ? 'Memindai struk dengan Google Gemini AI...'
                        : 'Menganalisis rekaman suara dengan Google Gemini AI...'}
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleOpenTextPreview}
                    className="flex items-center gap-1.5 rounded-full border border-line bg-canvas p-1.5 shadow-[0_14px_36px_-8px_rgba(35,31,28,0.28)] dark:bg-surface"
                  >
                    {/* Direct Scan AI Camera / Gallery Button */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleCameraScanClick}
                      data-testid="floating-chat-scan-ai-btn"
                      aria-label="Scan struk otomatis dengan Gemini AI"
                      title="Scan Struk AI"
                      className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent disabled:opacity-55 dark:bg-elevated"
                    >
                      <MatIcon name="photo_camera" size={20} />
                    </button>

                    {/* Natural Multi-Transaction Text Input */}
                    <input
                      ref={inputRef}
                      type="text"
                      disabled={isBusy}
                      value={inputText}
                      onChange={(e) => {
                        setInputText(e.target.value);
                        if (inlineNotice) setInlineNotice(null);
                      }}
                      placeholder="Cth: Sate 15k, Gaji 5jt..."
                      aria-label="Catat transaksi cepat dengan teks bahasa santai"
                      enterKeyHint="send"
                      className="min-w-0 flex-1 bg-transparent px-2 text-sm text-ink placeholder:text-muted/75 focus:outline-none disabled:opacity-60"
                    />

                    {/* Right Action: Send (when text exists) or Direct In-Place AI Voice Mic */}
                    {hasTypedText ? (
                      <button
                        type="submit"
                        disabled={isBusy}
                        aria-label="Tinjau transaksi yang diketik"
                        className="tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on shadow-sm transition-transform hover:brightness-105 disabled:opacity-55"
                      >
                        <MatIcon name="send" size={19} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStartInlineVoice()}
                        data-testid="floating-chat-voice-btn"
                        aria-label={
                          voiceAllowedNow
                            ? 'Mulai rekam suara transaksi AI'
                            : 'Cicipan suara habis — lihat paket Lifetime'
                        }
                        title={
                          canUseVoiceAi
                            ? 'Rekam Suara AI'
                            : voiceTasteRemaining > 0
                            ? `Cicipan Gratis Suara AI (${voiceTasteRemaining}/${VOICE_TASTE_MAX_TRIES} tersisa)`
                            : 'Cicipan suara gratis habis — lihat Paket Lifetime'
                        }
                        className={`tactile relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform hover:brightness-105 disabled:opacity-55 ${
                          voiceAllowedNow
                            ? 'bg-accent text-accent-on'
                            : 'border border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink'
                        }`}
                      >
                        <MatIcon name="mic" size={21} />
                        {!canUseVoiceAi && voiceTasteRemaining > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute -right-1 -top-1 rounded-full border border-pastel-sage-line bg-pastel-sage px-1.5 py-0.5 text-[8px] font-extrabold leading-none text-pastel-sage-ink"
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
                    )}

                    {/* Compact Dismiss Button */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onClose}
                      aria-label="Tutup bilah catat kilat"
                      title="Tutup"
                      className="tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink disabled:opacity-50"
                    >
                      <MatIcon name="close" size={18} />
                    </button>
                  </form>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
