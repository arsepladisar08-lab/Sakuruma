import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { newIdempotencyKey } from '../lib/format';
import { getLocalDateKey, getPromptById, pickDailyPromptByDate } from '../data/familyPrompts';
import type {
  DailyDaySnapshot,
  FamilyDailyStateData,
  FamilyFavoritesData,
} from '../types/family';
import {
  DICE_PIP_LAYOUTS,
  LADDERS,
  SNAKES,
  type SnlCardItem,
  type SnlDeckMode,
  type SnlGameState,
  type SnlPlayerKey,
  createInitialSnlState,
  getPlayerBadgeLetterForDeck,
  getPlayerLabelForDeck,
  getSnlDeckCards,
  pickTurnCard,
  resolveSnakesLaddersTurn,
  sampleLadderLinePoints,
  sampleSnakeCurvePoints,
} from '../lib/snakesLadders';
import { INITIAL_SNL_ANIM, type SnlAnimState } from '../lib/snlAnimTypes';

const SnakesLaddersBoard = lazy(() =>
  import('../components/family/SnakesLaddersBoard').then((m) => ({ default: m.SnakesLaddersBoard }))
);
import {
  fetchFamilyGameTopics,
  topicRecordToSnlCard,
  type FamilyGameTopicRecord,
} from '../lib/gameTopicsService';
import { FamilyTopicManagerModal } from '../components/family/FamilyTopicManagerModal';
import { ChildModeHonestBoundaryBanner } from '../components/family/ChildModeHonestBoundaryBanner';
import { SnlDeckAndLockBar } from '../components/family/SnlDeckAndLockBar';
import { PinStepUpModal } from '../components/security/PinStepUpModal';
import {
  HONEST_PIN_BOUNDARY_NOTE,
  hasQuickPin,
  registerQuickPin,
  verifyQuickPin,
} from '../lib/appPinLock';
import {
  readGameModeLockState,
  unlockGameModeWithPin,
  updateLockedGameDeckMode,
} from '../lib/gameModeLock';
import {
  playDiceRattle,
  playLadderFanfare,
  playSnakeSlide,
  playStepHop,
  playWinFanfare,
} from '../lib/snlSoundEffects';
import { MatIcon, SectionHeaderBadge } from '../components/ui/StitchGraphics';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';
import { FamilyDailySkeleton } from '../components/ui/SkeletonLoaders';
import { MicroCelebrationBurst } from '../components/ui/MicroCelebration';
import {
  EASE_PREMIUM,
  SPRING_PLAYFUL,
  SPRING_SNAPPY,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { MarkerHighlight, MaskedSlideUpText } from '../components/ui/TextEffects';

type HubTab = 'daily' | 'deck' | 'board';

const SNL_TONE_CLASSES: Record<SnlCardItem['tone'], string> = {
  peach: 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink',
  butter: 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
  sage: 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
  lavender: 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink',
  sky: 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink',
};

const LOCAL_FAVS_KEY = 'sakuruma_family_card_favs_v1';

function secureRandomIndex(max: number, exclude?: number): number {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    buf[0] = Date.now() >>> 0;
  }
  let idx = buf[0] % max;
  if (exclude !== undefined && idx === exclude) {
    idx = (idx + 1) % max;
  }
  return idx;
}

function formatDateKeyId(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function loadLocalFavorites(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAVS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveLocalFavorites(ids: string[]): void {
  try {
    localStorage.setItem(LOCAL_FAVS_KEY, JSON.stringify(ids));
  } catch {
    // Abaikan jika penyimpanan browser terbatas
  }
}

export default function FamilyHubPage() {
  const {
    user,
    hasRegisteredPin,
    lockAppNow,
    openPinSetup,
    refreshTick,
    triggerRefresh,
    showToast,
    gameModeLocked,
    lockGameMode,
    unlockGameMode,
  } = useApp();
  // todayKey harus ikut berganti saat PWA dibiarkan terbuka melewati tengah malam;
  // jika beku, jawaban & streak masuk ke tanggal kemarin.
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());
  useEffect(() => {
    const sync = () => setTodayKey((prev) => {
      const next = getLocalDateKey();
      return next === prev ? prev : next;
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(sync, 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, []);
  const todayPrompt = useMemo(() => pickDailyPromptByDate(todayKey), [todayKey]);

  const pinUserKey = user?.user_id || user?.email || 'local_family';
  const persistedLock = readGameModeLockState(pinUserKey);

  const [hubTab, setHubTab] = useState<HubTab>(() =>
    gameModeLocked || persistedLock ? 'board' : 'daily'
  );

  // --- Bagian A: Pertanyaan Harian ---
  const [dailyState, setDailyState] = useState<FamilyDailyStateData | null>(() =>
    getCachedGas<FamilyDailyStateData>('family.daily_state', { date_key: todayKey, history_limit: 14 })
  );
  const [dailyLoading, setDailyLoading] = useState<boolean>(
    () => !getCachedGas('family.daily_state', { date_key: todayKey, history_limit: 14 })
  );
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [answerInput, setAnswerInput] = useState<string>('');
  const [submittingAnswer, setSubmittingAnswer] = useState<boolean>(false);
  const [expandedDateKey, setExpandedDateKey] = useState<string | null>(null);
  const [celebrateDaily, setCelebrateDaily] = useState<number>(0);

  // --- Bagian B0: Deck Kartu Obrolan (SwipeableCardStack) ---
  const [deckFilter, setDeckFilter] = useState<'all' | 'fav'>('all');
  const [deckCardIdx, setDeckCardIdx] = useState<number>(0);

  // --- Topik Permainan Kustom Keluarga (tersinkron ke DB Admin Sakuruma) ---
  const [familyTopics, setFamilyTopics] = useState<FamilyGameTopicRecord[]>([]);
  const [topicModalOpen, setTopicModalOpen] = useState<boolean>(false);

  const loadFamilyTopics = useCallback(async () => {
    const res = await fetchFamilyGameTopics(user?.family_id || '');
    setFamilyTopics(res.topics);
  }, [user?.family_id]);

  useEffect(() => {
    void loadFamilyTopics();
  }, [loadFamilyTopics]);

  const [snlDeckMode, setSnlDeckMode] = useState<SnlDeckMode>(() =>
    persistedLock?.deckMode || (user?.family_role === 'ANAK' ? 'ANAK' : 'PASUTRI')
  );
  const [pinModalMode, setPinModalMode] = useState<'EXIT_GAME' | 'SETUP_AND_LOCK' | null>(null);
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const hasPinConfigured = hasQuickPin(pinUserKey);

  useEffect(() => {
    if (gameModeLocked) {
      setHubTab('board');
    }
  }, [gameModeLocked]);

  const allPlayCards = useMemo<readonly SnlCardItem[]>(() => {
    const customCards = familyTopics.map(topicRecordToSnlCard);
    return getSnlDeckCards(snlDeckMode, customCards);
  }, [familyTopics, snlDeckMode]);

  // --- Bagian B: Ular Tangga Mini 6x6 (Animasi Langkah demi Langkah Premium) ---
  const [snlStarted, setSnlStarted] = useState<boolean>(false);
  const [snlState, setSnlState] = useState<SnlGameState>(() => createInitialSnlState());
  const [displayPositions, setDisplayPositions] = useState<Record<SnlPlayerKey, number>>({
    suami: 1,
    istri: 1,
  });
  const [displayDice, setDisplayDice] = useState<number>(5);
  const [snlAnim, setSnlAnim] = useState<SnlAnimState>(INITIAL_SNL_ANIM);
  const [snlMuted, setSnlMuted] = useState<boolean>(false);
  const [snlRolling, setSnlRolling] = useState<boolean>(false);
  const [lastSnlCardId, setLastSnlCardId] = useState<string | null>(null);
  const [lastEventKind, setLastEventKind] = useState<'move' | 'ladder' | 'snake' | 'win' | null>(
    null
  );
  const [activeSnlTurn, setActiveSnlTurn] = useState<{
    card: SnlCardItem;
    actorLabel: string;
    finalTile: number;
    eventKind: 'move' | 'ladder' | 'snake' | 'win';
  } | null>(null);
  const animRunIdRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      animRunIdRef.current += 1;
    };
  }, []);

  const handleToggleGameLock = () => {
    setPinError(null);
    if (gameModeLocked) {
      setPinModalMode('EXIT_GAME');
      return;
    }
    if (!hasQuickPin(pinUserKey)) {
      setPinModalMode('SETUP_AND_LOCK');
      return;
    }
    lockGameMode(snlDeckMode);
    if (!snlStarted) handleStartSnl();
    showToast(
      'Mode Permainan terkunci (tetap aktif walau halaman dimuat ulang). Masukkan PIN 6 digit untuk keluar.',
      'info'
    );
  };

  const handleConfirmGamePin = async (pin: string) => {
    setPinBusy(true);
    setPinError(null);
    try {
      if (pinModalMode === 'SETUP_AND_LOCK') {
        await registerQuickPin(pinUserKey, pin);
        setPinModalMode(null);
        lockGameMode(snlDeckMode);
        if (!snlStarted) handleStartSnl();
        showToast('PIN disimpan & Mode Permainan dikunci di dalam aplikasi.', 'success');
        return;
      }
      const ok = await unlockGameModeWithPin(pinUserKey, pin, verifyQuickPin);
      if (!ok) {
        setPinError('PIN belum sesuai. Coba lagi dengan tenang ya.');
        return;
      }
      unlockGameMode();
      setPinModalMode(null);
      showToast('Kunci Mode Permainan dibuka.', 'success');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Gagal memverifikasi PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());

  useEffect(() => {
    setAnswerInput('');
    setExpandedDateKey(null);
  }, [todayKey]);

  const loadDailyState = useCallback(async () => {
    const cached = getCachedGas<FamilyDailyStateData>('family.daily_state', {
      date_key: todayKey,
      history_limit: 14,
    });
    if (cached) {
      setDailyState(cached);
      setDailyLoading(false);
      if (cached.today.my_answer && !answerInput) {
        setAnswerInput(cached.today.my_answer);
      }
    } else {
      setDailyLoading(true);
    }
    setDailyError(null);

    const [dRes, fRes] = await Promise.all([
      callGas<FamilyDailyStateData>('family.daily_state', {
        date_key: todayKey,
        history_limit: 14,
      }),
      callGas<FamilyFavoritesData>('family.favorites_get'),
    ]);

    setDailyLoading(false);
    if (isGasSuccess(dRes) && dRes.data) {
      setDailyState(dRes.data);
      if (dRes.data.today.my_answer) {
        setAnswerInput(dRes.data.today.my_answer);
      }
    } else if (!cached) {
      setDailyError(dRes.message || 'Gagal memuat Pertanyaan Harian keluarga.');
    }

    if (isGasSuccess(fRes) && fRes.data && !fRes.data.migration_required) {
      setFavoriteIds(fRes.data.favorite_card_ids);
      saveLocalFavorites(fRes.data.favorite_card_ids);
    }
  }, [todayKey]);

  useEffect(() => {
    loadDailyState();
  }, [loadDailyState, refreshTick]);

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = answerInput.trim();
    if (!clean) {
      showToast('Tulis jawaban singkatmu terlebih dahulu.', 'error');
      return;
    }
    setSubmittingAnswer(true);
    const res = await callGas<{ state?: FamilyDailyStateData }>(
      'family.daily_answer',
      {
        date_key: todayKey,
        prompt_id: todayPrompt.prompt_id,
        answer_text: clean,
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setSubmittingAnswer(false);

    if (isGasSuccess(res)) {
      setCelebrateDaily((c) => c + 1);
      showToast('Jawabanmu tersimpan! Tetap privat sampai semua menjawab.', 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan jawaban harian.', 'error');
    }
  };

  const handleToggleFavoriteById = async (cardId: string, deckId: string) => {
    const exists = favoriteIds.includes(cardId);
    const optimistic = exists
      ? favoriteIds.filter((id) => id !== cardId)
      : [...favoriteIds, cardId];
    setFavoriteIds(optimistic);
    saveLocalFavorites(optimistic);

    const res = await callGas<FamilyFavoritesData>('family.favorite_toggle', {
      deck_id: deckId,
      card_id: cardId,
    });
    if (isGasSuccess(res) && res.data && !res.data.migration_required) {
      setFavoriteIds(res.data.favorite_card_ids);
      saveLocalFavorites(res.data.favorite_card_ids);
    } else if (!isGasSuccess(res)) {
      // Server menolak / jaringan putus: kembalikan tampilan agar tidak berbohong
      setFavoriteIds(favoriteIds);
      saveLocalFavorites(favoriteIds);
      showToast('Gagal menyimpan favorit. Coba lagi.', 'error');
    }
  };

  const sleepMs = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const handleStartSnl = () => {
    animRunIdRef.current += 1;
    const init = createInitialSnlState();
    setSnlState(init);
    setDisplayPositions({ ...init.positions });
    setDisplayDice(init.dice);
    setSnlAnim(INITIAL_SNL_ANIM);
    setLastEventKind(null);
    setActiveSnlTurn(null);
    setSnlRolling(false);
    setSnlStarted(true);
  };

  const handleRollDice = async () => {
    if (!snlStarted || snlRolling || activeSnlTurn) return;
    const runId = ++animRunIdRef.current;
    const isAlive = () => animRunIdRef.current === runId;

    setSnlRolling(true);
    setSnlAnim(INITIAL_SNL_ANIM);
    playDiceRattle(snlMuted);

    const roll = secureRandomIndex(6) + 1;
    const resolution = resolveSnakesLaddersTurn(snlState, roll);
    const actor = resolution.actor;
    const startPositions: Record<SnlPlayerKey, number> = snlState.winner
      ? { suami: 1, istri: 1 }
      : { ...snlState.positions };
    const startTile = startPositions[actor];

    // Fase 1: Putar dadu secara visual (6 frame cepat)
    for (let f = 0; f < 6; f++) {
      if (!isAlive()) return;
      setDisplayDice(f === 5 ? roll : ((roll + f + 1) % 6) + 1);
      await sleepMs(68);
    }
    if (!isAlive()) return;
    setDisplayDice(roll);
    setDisplayPositions(startPositions);

    // Fase 2: Langkah demi langkah kotak-per-kotak (hop arc + jejak bercahaya)
    const visited: number[] = [];
    for (let tile = startTile + 1; tile <= resolution.rawLanding; tile++) {
      if (!isAlive()) return;
      visited.push(tile);
      setDisplayPositions((prev) => ({ ...prev, [actor]: tile }));
      setSnlAnim({
        actor,
        phase: 'hopping',
        hopTick: tile,
        trailTiles: [...visited],
        activeLadder: null,
        activeSnake: null,
        overrideCoords: null,
        bannerText: null,
      });
      playStepHop(visited.length - 1, snlMuted);
      await sleepMs(225);
    }

    if (!isAlive()) return;

    // Fase 3A: Efek Dramatis Naik Tangga
    if (LADDERS[resolution.rawLanding] !== undefined) {
      const targetTile = LADDERS[resolution.rawLanding];
      const bonus = targetTile - resolution.rawLanding;
      setSnlAnim({
        actor,
        phase: 'ladder_charge',
        hopTick: resolution.rawLanding,
        trailTiles: visited,
        activeLadder: { from: resolution.rawLanding, to: targetTile },
        activeSnake: null,
        overrideCoords: null,
        bannerText: `NAIK TANGGA! +${bonus} Petak`,
      });
      playLadderFanfare(snlMuted);
      await sleepMs(260);
      if (!isAlive()) return;

      const pts = sampleLadderLinePoints(resolution.rawLanding, targetTile, 14, 100);
      for (const pt of pts) {
        if (!isAlive()) return;
        setSnlAnim((prev) => ({
          ...prev,
          phase: 'ladder_climb',
          overrideCoords: pt,
        }));
        await sleepMs(50);
      }
      if (!isAlive()) return;
      setDisplayPositions((prev) => ({ ...prev, [actor]: targetTile }));
      setSnlAnim((prev) => ({
        ...prev,
        overrideCoords: null,
        trailTiles: [...visited, targetTile],
      }));
      await sleepMs(380);
    }
    // Fase 3B: Efek Dramatis Terpeleset Ular
    else if (SNAKES[resolution.rawLanding] !== undefined) {
      const targetTile = SNAKES[resolution.rawLanding];
      const drop = resolution.rawLanding - targetTile;
      setSnlAnim({
        actor,
        phase: 'snake_bite',
        hopTick: resolution.rawLanding,
        trailTiles: visited,
        activeLadder: null,
        activeSnake: { from: resolution.rawLanding, to: targetTile },
        overrideCoords: null,
        bannerText: `TERPELESET ULAR! -${drop} Petak`,
      });
      playSnakeSlide(snlMuted);
      await sleepMs(340);
      if (!isAlive()) return;

      const pts = sampleSnakeCurvePoints(resolution.rawLanding, targetTile, 18, 100);
      for (const pt of pts) {
        if (!isAlive()) return;
        setSnlAnim((prev) => ({
          ...prev,
          phase: 'snake_slide',
          overrideCoords: pt,
        }));
        await sleepMs(46);
      }
      if (!isAlive()) return;
      setDisplayPositions((prev) => ({ ...prev, [actor]: targetTile }));
      setSnlAnim((prev) => ({
        ...prev,
        overrideCoords: null,
        trailTiles: [targetTile],
      }));
      await sleepMs(360);
    }
    // Fase 3C: Selebrasi Kemenangan Petak 36
    else if (resolution.eventKind === 'win') {
      playWinFanfare(snlMuted);
      setSnlAnim({
        actor,
        phase: 'win',
        hopTick: 36,
        trailTiles: visited,
        activeLadder: null,
        activeSnake: null,
        overrideCoords: null,
        bannerText: `${resolution.actorLabel.toUpperCase()} MENANG!`,
      });
      await sleepMs(750);
    }

    if (!isAlive()) return;

    // Fase 4: Commit state akhir & buka kartu obrolan (termasuk topik kustom keluarga)
    setSnlState(resolution.nextState);
    setDisplayPositions({ ...resolution.nextState.positions });
    setLastEventKind(resolution.eventKind);
    setSnlAnim(INITIAL_SNL_ANIM);
    setSnlRolling(false);

    const pickedCard = pickTurnCard(allPlayCards, lastSnlCardId, (len) => secureRandomIndex(len));
    setLastSnlCardId(pickedCard.card_id);
    await sleepMs(260);
    if (!isAlive()) return;
    setActiveSnlTurn({
      card: pickedCard,
      actorLabel: getPlayerLabelForDeck(resolution.actor, snlDeckMode),
      finalTile: resolution.finalTile,
      eventKind: resolution.eventKind,
    });
  };

  const handleResetSnl = () => {
    animRunIdRef.current += 1;
    const init = createInitialSnlState();
    setSnlRolling(false);
    setActiveSnlTurn(null);
    setLastEventKind(null);
    setSnlAnim(INITIAL_SNL_ANIM);
    setSnlState(init);
    setDisplayPositions({ ...init.positions });
    setDisplayDice(init.dice);
  };

  const renderTodayAnswers = (snapshot: DailyDaySnapshot) => {
    if (snapshot.answers.length === 0) {
      return (
        <p className="text-xs text-muted">
          Belum ada anggota aktif yang tercatat. Coba muat ulang halaman.
        </p>
      );
    }

    return (
      <StaggerContainer className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {snapshot.answers.map((ans) => {
          const isMe = ans.user_id === user?.user_id;
          const initial = (ans.display_name || 'A').charAt(0).toUpperCase();
          return (
            <StaggerItem
              key={ans.user_id}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      isMe
                        ? 'bg-pastel-sage text-pastel-sage-ink'
                        : 'bg-pastel-lavender text-pastel-lavender-ink'
                    }`}
                  >
                    {initial}
                  </span>
                  <span className="truncate text-sm font-semibold text-ink">
                    {ans.display_name}
                    {isMe ? ' (Kamu)' : ''}
                  </span>
                </div>

                {ans.has_answered ? (
                  ans.is_hidden ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pastel-butter px-2.5 py-0.5 text-[11px] font-semibold text-pastel-butter-ink">
                      <MatIcon name="lock" size={14} />
                      <span>Terkunci</span>
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink">
                      <MatIcon name="check_circle" size={14} />
                      <span>Terbuka</span>
                    </span>
                  )
                ) : (
                  <span className="shrink-0 rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-medium text-muted">
                    Belum menjawab
                  </span>
                )}
              </div>

              {ans.has_answered && !ans.is_hidden && ans.answer_text ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{ans.answer_text}</p>
              ) : ans.has_answered && ans.is_hidden ? (
                <p className="text-xs italic leading-relaxed text-muted">
                  Jawaban sudah masuk dan dikunci di server. Akan terbuka bersamaan setelah seluruh anggota aktif
                  menjawab hari ini.
                </p>
              ) : (
                <p className="text-xs text-muted">Menunggu jawaban hari ini...</p>
              )}
            </StaggerItem>
          );
        })}
      </StaggerContainer>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-Tab Switcher */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <SectionHeaderBadge icon="diversity_3" tone="peach" size={22} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-pastel-peach-ink">
              Obrolan Hangat Serumah
            </p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-[28px] sm:leading-[34px]">
              <MaskedSlideUpText>
                Hubungan <MarkerHighlight tone="peach">Keluarga</MarkerHighlight>
              </MaskedSlideUpText>
            </h1>
            <p className="mt-1 text-sm text-muted">
              Permainan obrolan ringan agar keluarga makin akrab setiap hari.
            </p>
          </div>
        </div>

        <SegmentedTabs<HubTab>
          ariaLabel="Menu Hubungan Keluarga"
          layoutId="family-hub-subtab-pill"
          value={hubTab}
          onChange={setHubTab}
          className="w-full sm:w-auto"
          options={[
            {
              id: 'daily',
              label: 'Pertanyaan Harian',
              icon: <MatIcon name="volunteer_activism" size={17} />,
            },
            {
              id: 'deck',
              label: 'Kartu Obrolan',
              icon: <MatIcon name="style" size={17} />,
            },
            {
              id: 'board',
              label: 'Ular Tangga',
              icon: <MatIcon name="casino" size={17} />,
            },
          ]}
        />
      </section>

      <ChildModeHonestBoundaryBanner
        isChildRole={user?.family_role === 'ANAK'}
        hasRegisteredPin={hasRegisteredPin}
        onLockNow={lockAppNow}
        onSetupPin={openPinSetup}
      />

      {/* Info migrasi bila sheet baru belum dibuat */}
      {dailyState?.migration_required && (
        <div className="rounded-[20px] border border-pastel-butter-line bg-pastel-butter/40 p-4 text-xs text-ink">
          <p className="font-bold text-pastel-butter-ink">Tab Hubungan Keluarga belum dibuat di Google Sheets</p>
          <p className="mt-1 text-muted">
            Jalankan <code className="font-semibold text-ink">migrateSchemaV2</code> di Apps Script satu kali agar tab{' '}
            <code className="font-semibold text-ink">FAMILY_DAILY_ANSWERS</code> dan{' '}
            <code className="font-semibold text-ink">FAMILY_CARD_FAVORITES</code> aktif otomatis.
          </p>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {/* =================================================================== */}
        {/* TAB 1: PERTANYAAN HARIAN                                            */}
        {/* =================================================================== */}
        {hubTab === 'daily' && (
          <motion.div
            key="family-tab-daily"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            className="flex flex-col gap-6"
          >
            {dailyLoading ? (
              <FamilyDailySkeleton />
            ) : dailyError ? (
              <div className="rounded-[20px] border border-pastel-blush-line bg-pastel-blush/25 p-6 text-center">
                <p className="text-sm font-semibold text-pastel-blush-ink">{dailyError}</p>
                <button
                  type="button"
                  onClick={loadDailyState}
                  className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on transition active:scale-[0.98]"
                >
                  <MatIcon name="refresh" size={18} />
                  <span>Coba Lagi</span>
                </button>
              </div>
            ) : (
              <>
                {/* Kartu Pertanyaan Hari Ini + Streak */}
                <article className="relative flex flex-col gap-4 overflow-hidden rounded-[20px] border border-pastel-peach-line bg-pastel-peach/25 p-6">
                  <MicroCelebrationBurst triggerKey={celebrateDaily} moment="DAILY_CHECKIN" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-peach text-pastel-peach-ink">
                        <MatIcon name="volunteer_activism" size={18} />
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted">
                        <MatIcon name="calendar_today" size={15} className="text-pastel-peach-ink" />
                        <span>{formatDateKeyId(todayKey)}</span>
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-lavender-line bg-pastel-lavender px-3 py-1 text-xs font-semibold text-pastel-lavender-ink tabular-nums">
                      <MatIcon name="local_fire_department" size={16} />
                      <span>Streak Keluarga: {dailyState?.streak_days ?? 0} hari</span>
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h2 className="text-xl font-bold leading-snug text-ink sm:text-[22px] sm:leading-[28px]">
                      {todayPrompt.question}
                    </h2>
                    <p className="text-xs leading-relaxed text-muted">{todayPrompt.hint}</p>
                  </div>

                  {dailyState && dailyState.active_member_count <= 1 && (
                    <p className="rounded-xl border border-line bg-surface/80 px-3.5 py-2.5 text-xs text-muted">
                      Saat ini baru ada 1 anggota aktif. Kamu tetap bisa menjawab &amp; menjaga streak; begitu pasangan
                      atau anggota lain bergabung, jawaban akan otomatis saling dikunci sampai semua menjawab.
                    </p>
                  )}

                  {/* Form Jawaban Anggota */}
                  <form onSubmit={handleSubmitAnswer} className="flex flex-col gap-3">
                    <label htmlFor="daily-answer-input" className="text-xs font-semibold text-muted">
                      {dailyState?.today.my_answer
                        ? 'Jawabanmu hari ini (bisa diperbarui sebelum hari berganti)'
                        : 'Tulis jawabanmu (tetap rahasia sampai semua anggota aktif menjawab)'}
                    </label>
                    <textarea
                      id="daily-answer-input"
                      rows={3}
                      value={answerInput}
                      onChange={(e) => setAnswerInput(e.target.value)}
                      placeholder="Ceritakan dengan santai..."
                      className="w-full rounded-xl border border-line bg-surface p-3 text-base text-ink placeholder:text-muted/70 sm:text-sm"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted tabular-nums">
                        Terjawab: {dailyState?.today.answered_count ?? 0}/
                        {dailyState?.today.active_member_count ?? 1} anggota aktif
                      </span>
                      <button
                        type="submit"
                        disabled={submittingAnswer}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-on transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60 sm:w-auto"
                      >
                        <MatIcon name="send" size={18} />
                        <span>
                          {submittingAnswer
                            ? 'Menyimpan...'
                            : dailyState?.today.my_answer
                              ? 'Perbarui Jawaban'
                              : 'Kirim Jawaban'}
                        </span>
                      </button>
                    </div>
                  </form>

                  {/* Status & Reveal Jawaban Hari Ini */}
                  {dailyState && (
                    <div className="flex flex-col gap-3 border-t border-pastel-peach-line/80 pt-4">
                      <div
                        className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                          dailyState.today.is_revealed ? 'text-pastel-sage-ink' : 'text-pastel-butter-ink'
                        }`}
                      >
                        <MatIcon name={dailyState.today.is_revealed ? 'visibility' : 'lock'} size={16} />
                        <span>
                          {dailyState.today.is_revealed
                            ? 'Semua Sudah Menjawab — Terbuka Bersama!'
                            : 'Menunggu Semua Anggota Menjawab'}
                        </span>
                      </div>
                      {renderTodayAnswers(dailyState.today)}
                    </div>
                  )}
                </article>

                {/* Riwayat Jawaban Per Tanggal */}
                <section className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-6">
                  <h3 className="text-base font-semibold text-ink">Riwayat Pertanyaan Sebelumnya</h3>
                  {!dailyState || dailyState.history.length === 0 ? (
                    <p className="text-xs text-muted">
                      Belum ada riwayat dari hari sebelumnya. Jawab rutin setiap hari untuk melihat arsip obrolan
                      keluarga di sini.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {dailyState.history.map((day) => {
                        const prompt = getPromptById(day.prompt_id, day.date_key);
                        const isOpen = expandedDateKey === day.date_key;
                        return (
                          <div key={day.date_key} className="overflow-hidden rounded-2xl border border-line bg-canvas">
                            <button
                              type="button"
                              onClick={() => setExpandedDateKey(isOpen ? null : day.date_key)}
                              aria-expanded={isOpen}
                              className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-elevated/60"
                            >
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <span className="text-[11px] font-medium text-muted">
                                  {formatDateKeyId(day.date_key)}
                                </span>
                                <span className="text-sm font-semibold text-ink">{prompt.question}</span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                    day.is_revealed
                                      ? 'bg-pastel-sage text-pastel-sage-ink'
                                      : 'bg-elevated text-muted'
                                  }`}
                                >
                                  {day.answered_count}/{day.active_member_count}
                                  {day.is_revealed ? ' · Terbuka' : ''}
                                </span>
                                <MatIcon
                                  name={isOpen ? 'expand_less' : 'expand_more'}
                                  size={18}
                                  className="text-muted"
                                />
                              </div>
                            </button>
                            <AnimatePresence initial={false}>
                              {isOpen && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.2, ease: EASE_PREMIUM }}
                                  className="overflow-hidden border-t border-line"
                                >
                                  <div className="px-4 py-3">{renderTodayAnswers(day)}</div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </motion.div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: DECK KARTU OBROLAN (SWIPEABLE STACK)                         */}
        {/* =================================================================== */}
        {hubTab === 'deck' && (() => {
          const deckCards =
            deckFilter === 'fav'
              ? allPlayCards.filter((c) => favoriteIds.includes(c.card_id))
              : allPlayCards;
          const safeDeckIdx = deckCards.length > 0 ? deckCardIdx % deckCards.length : 0;

          return (
            <motion.section
              key="family-tab-deck"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_PREMIUM }}
              className="mx-auto flex w-full max-w-[540px] flex-col gap-5"
            >
              {/* Filter & Shuffle Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDeckFilter('all');
                      setDeckCardIdx(0);
                    }}
                    className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition ${
                      deckFilter === 'all'
                        ? 'bg-accent text-accent-on shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Semua ({allPlayCards.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeckFilter('fav');
                      setDeckCardIdx(0);
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-full px-3.5 text-xs font-semibold transition ${
                      deckFilter === 'fav'
                        ? 'bg-pastel-blush text-pastel-blush-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <MatIcon name="favorite" size={14} filled={deckFilter === 'fav'} />
                    <span>Favorit ({favoriteIds.length})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTopicModalOpen(true)}
                    className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pastel-lavender-line bg-pastel-lavender/70 px-3.5 text-xs font-semibold text-pastel-lavender-ink shadow-xs hover:bg-pastel-lavender"
                  >
                    <MatIcon name="add_circle" size={16} />
                    <span>Kelola Topik ({familyTopics.length})</span>
                  </button>
                  {deckCards.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDeckCardIdx(secureRandomIndex(deckCards.length, safeDeckIdx))}
                      className="tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-elevated"
                    >
                      <MatIcon name="shuffle" size={16} />
                      <span>Acak Kartu</span>
                    </button>
                  )}
                </div>
              </div>

              {deckCards.length === 0 ? (
                <div className="card-surface flex flex-col items-center justify-center gap-2 rounded-[22px] border border-line bg-surface px-6 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-blush text-pastel-blush-ink">
                    <MatIcon name="favorite" size={24} />
                  </span>
                  <p className="text-sm font-bold text-ink">Belum ada kartu favorit</p>
                  <p className="max-w-xs text-xs text-muted">
                    Ketuk ikon hati di kartu obrolan mana saja untuk menyimpannya di sini.
                  </p>
                </div>
              ) : (
                <SwipeableCardStack
                  items={deckCards}
                  activeIndex={safeDeckIdx}
                  onIndexChange={setDeckCardIdx}
                  getKey={(c) => c.card_id}
                  layerThemes={['surface', 'peach', 'lavender']}
                  minHeightClass="min-h-[308px]"
                  showControls
                  leftCueLabel="Kartu Berikutnya"
                  rightCueLabel="Kartu Sebelumnya"
                  leftCueIcon="arrow_forward"
                  rightCueIcon="arrow_back"
                  ariaLabel="Tumpukan kartu obrolan keluarga. Geser kiri atau kanan untuk ganti kartu."
                  testId="family-conversation-deck"
                  renderCard={(card, idx) => {
                    const isFav = favoriteIds.includes(card.card_id);
                    return (
                      <article className="flex h-full min-h-[308px] flex-col justify-between gap-5 p-6 pt-7">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                              SNL_TONE_CLASSES[card.tone]
                            }`}
                          >
                            <MatIcon name="auto_awesome" size={15} />
                            <span>{card.type}</span>
                          </span>
                          <span className="rounded-full bg-elevated px-2.5 py-1 text-[11px] font-semibold text-muted tabular-nums">
                            Kartu #{idx + 1}
                          </span>
                        </div>

                        <div className="flex flex-col gap-3">
                          <h2 className="text-lg font-bold leading-relaxed text-ink sm:text-xl">
                            {card.prompt}
                          </h2>
                          <p className="rounded-xl border border-line/70 bg-canvas/85 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
                            {card.hint}
                          </p>
                        </div>

                        <div
                          className="flex items-center justify-between gap-2 border-t border-line pt-3.5"
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          <span className="text-[11px] font-medium text-muted">
                            Geser kartu untuk topik lain
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleFavoriteById(card.card_id, 'obrolan_deck')}
                            aria-label={isFav ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                            className={`tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                              isFav
                                ? 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink'
                                : 'border-line bg-canvas text-muted hover:text-ink'
                            }`}
                          >
                            <MatIcon name="favorite" size={16} filled={isFav} />
                            <span>{isFav ? 'Tersimpan' : 'Favoritkan'}</span>
                          </button>
                        </div>
                      </article>
                    );
                  }}
                />
              )}
            </motion.section>
          );
        })()}

        {/* =================================================================== */}
        {/* TAB 3: ULAR TANGGA MINI 6x6                                         */}
        {/* =================================================================== */}
        {hubTab === 'board' && (
          <motion.section
            key="family-tab-board"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_PREMIUM }}
            className="mx-auto flex w-full max-w-[640px] flex-col gap-4"
          >
            <div
              className={
                gameModeLocked
                  ? 'fixed inset-0 z-40 overflow-y-auto bg-canvas px-4 py-5 sm:px-6'
                  : 'flex flex-col gap-4'
              }
            >
              <div className={gameModeLocked ? 'mx-auto flex w-full max-w-3xl flex-col gap-4' : 'flex flex-col gap-4'}>
                {/* Bar Pilihan Dek Pasutri / Anak, Mute, & Kunci Mode Permainan (TAHAP 11.3 & 11.4) */}
                <SnlDeckAndLockBar
                  deckMode={snlDeckMode}
                  muted={snlMuted}
                  gameModeLocked={gameModeLocked}
                  hasPinConfigured={hasPinConfigured}
                  onChangeDeckMode={(nextMode) => {
                    setSnlDeckMode(nextMode);
                    if (gameModeLocked) updateLockedGameDeckMode(pinUserKey, nextMode);
                    setLastSnlCardId(null);
                    showToast(
                      nextMode === 'ANAK'
                        ? 'Dek Anak aktif — kartu ramah anak tentang menabung, syukur, dan keluarga.'
                        : 'Dek Pasutri aktif — kartu obrolan hangat untuk pasangan.',
                      'info'
                    );
                  }}
                  onToggleMute={() => setSnlMuted((m) => !m)}
                  onToggleGameLock={handleToggleGameLock}
                />

                {gameModeLocked && (
                  <div
                    data-testid="snl-game-locked-banner"
                    className="flex items-start gap-2 rounded-2xl border border-accent/25 bg-accent-soft/60 px-3.5 py-2.5 text-xs text-ink"
                  >
                    <MatIcon name="shield" size={16} className="mt-0.5 shrink-0 text-accent" />
                    <p className="leading-relaxed">
                      <strong>Mode Permainan Terkunci.</strong> Menu keuangan disembunyikan sampai PIN 6 digit dimasukkan.{' '}
                      <span className="text-muted">{HONEST_PIN_BOUNDARY_NOTE}</span>
                    </p>
                  </div>
                )}

                {/* Playful Start Banner OR Active Dice & Turn Controls — Positioned ABOVE the Mini Board */}
                <AnimatePresence mode="wait" initial={false}>
                  {!snlStarted ? (
                    <motion.div
                      key="snl-start-card"
                      initial={{ opacity: 0, y: -8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.97 }}
                      transition={SPRING_PLAYFUL}
                      className="card-surface relative overflow-hidden rounded-[24px] border-pastel-peach-line/90 bg-gradient-to-br from-pastel-peach/45 via-surface to-pastel-butter/40 p-5 sm:p-6"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3.5">
                          <motion.span
                            animate={{ rotate: [0, -8, 8, 0] }}
                            transition={{ duration: 2.8, repeat: Infinity, repeatDelay: 2, ease: 'easeInOut' }}
                            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-pastel-peach-line bg-surface text-accent shadow-sm"
                          >
                            <MatIcon name="casino" size={26} />
                          </motion.span>
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                                {snlDeckMode === 'ANAK'
                                  ? 'Ular Tangga Anak & Keluarga'
                                  : 'Ular Tangga Pasutri'}
                              </h2>
                              <span className="inline-flex items-center gap-1 rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-bold text-pastel-peach-ink shadow-xs">
                                <span>{snlDeckMode === 'ANAK' ? 'Orang Tua vs Anak' : 'Suami vs Istri'}</span>
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-muted">
                              {snlDeckMode === 'ANAK'
                                ? 'Main bergantian di satu layar! Lempar dadu, panjat tangga, dan jawab kartu seru tentang menabung, berbagi, dan syukur.'
                                : 'Main bergantian di satu layar! Lempar dadu, panjat tangga, hindari ular, dan buka kartu obrolan seru setiap giliran.'}
                            </p>
                          </div>
                        </div>

                        <motion.button
                          type="button"
                          data-testid="snl-start-btn"
                          whileHover={{ y: -2, scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          onClick={handleStartSnl}
                          className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-bold text-accent-on shadow-md hover:opacity-95"
                        >
                          <MatIcon name="play_arrow" size={22} filled />
                          <span>Mulai Permainan</span>
                        </motion.button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="snl-active-controls"
                      data-testid="snl-controls-panel"
                      initial={{ opacity: 0, y: -12, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.97 }}
                      transition={SPRING_PLAYFUL}
                      className="card-surface flex flex-col gap-3.5 rounded-[24px] border-pastel-peach-line/80 bg-gradient-to-br from-surface via-surface to-pastel-butter/25 p-4 shadow-md sm:p-5"
                    >
                      {/* Top Row: Turn Status & Compact Player Progress Pills */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <motion.span
                          key={snlState.winner ? `win-${snlState.winner}` : `turn-${snlState.turn}`}
                          initial={{ scale: 0.92, opacity: 0.7 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={SPRING_PLAYFUL}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${
                            snlState.winner
                              ? 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink'
                              : snlState.turn === 'suami'
                              ? 'border-accent/30 bg-accent-soft text-accent'
                              : 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink'
                          }`}
                        >
                          <MatIcon name={snlState.winner ? 'emoji_events' : 'stars'} size={15} filled />
                          <span>
                            {snlState.winner
                              ? `Pemenang: ${getPlayerLabelForDeck(snlState.winner, snlDeckMode)}!`
                              : `Giliran ${getPlayerLabelForDeck(snlState.turn, snlDeckMode)}`}
                          </span>
                        </motion.span>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                              !snlState.winner && snlState.turn === 'suami'
                                ? 'border-accent bg-pastel-peach text-pastel-peach-ink shadow-xs'
                                : 'border-line bg-canvas text-muted'
                            }`}
                          >
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[9px] font-extrabold text-accent-on">
                              {getPlayerBadgeLetterForDeck('suami', snlDeckMode)}
                            </span>
                            <span className="tabular-nums">{snlState.positions.suami}/36</span>
                          </span>

                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                              !snlState.winner && snlState.turn === 'istri'
                                ? 'border-pastel-lavender-ink bg-pastel-lavender text-pastel-lavender-ink shadow-xs'
                                : 'border-line bg-canvas text-muted'
                            }`}
                          >
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-pastel-lavender-ink text-[9px] font-extrabold text-white">
                              {getPlayerBadgeLetterForDeck('istri', snlDeckMode)}
                            </span>
                            <span className="tabular-nums">{snlState.positions.istri}/36</span>
                          </span>
                        </div>
                      </div>

                  {/* Middle Row: Interactive 3D-Feel Pip Dice + Playful Event Feed + Roll Action */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="flex flex-1 items-center gap-3.5">
                      {/* Tactile Bouncy Pip Dice */}
                      <motion.button
                        type="button"
                        disabled={snlRolling || Boolean(activeSnlTurn)}
                        onClick={() => void handleRollDice()}
                        whileHover={{ scale: 1.06, rotate: -3 }}
                        whileTap={{ scale: 0.92 }}
                        animate={
                          snlRolling
                            ? {
                                rotate: [0, -24, 28, -18, 12, 0],
                                y: [0, -10, 2, -6, 0],
                                scale: [1, 1.14, 0.92, 1.08, 1],
                              }
                            : { rotate: 0, y: 0, scale: 1 }
                        }
                        transition={{ duration: 0.38, ease: EASE_PREMIUM }}
                        aria-label={`Lempar dadu. Angka saat ini ${displayDice}`}
                        className="grid h-16 w-16 shrink-0 grid-cols-3 grid-rows-3 place-items-center rounded-2xl border-2 border-pastel-peach-line bg-surface p-2.5 shadow-[0_6px_0_0_rgba(224,122,95,0.22)] transition-shadow hover:shadow-[0_8px_0_0_rgba(224,122,95,0.28)] disabled:opacity-60"
                      >
                        {Array.from({ length: 9 }).map((_, idx) => {
                          const active = (DICE_PIP_LAYOUTS[displayDice] || []).includes(idx);
                          return (
                            <motion.span
                              key={idx}
                              animate={{ scale: active ? 1 : 0, opacity: active ? 1 : 0 }}
                              transition={SPRING_SNAPPY}
                              className="h-2.5 w-2.5 rounded-full bg-accent"
                            />
                          );
                        })}
                      </motion.button>

                      {/* Dynamic Playful Event Banner */}
                      <div
                        className={`flex min-h-[60px] flex-1 items-center rounded-2xl border px-3.5 py-2.5 text-xs font-semibold leading-snug transition-colors ${
                          lastEventKind === 'ladder'
                            ? 'border-pastel-sage-line bg-pastel-sage/75 text-pastel-sage-ink'
                            : lastEventKind === 'snake'
                            ? 'border-pastel-blush-line bg-pastel-blush/75 text-pastel-blush-ink'
                            : lastEventKind === 'win'
                            ? 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink'
                            : 'border-line bg-canvas text-ink'
                        }`}
                      >
                        <span>{snlState.eventText}</span>
                      </div>
                    </div>

                    {/* Roll & Reset Actions */}
                    <div className="flex shrink-0 items-center gap-2">
                      <motion.button
                        type="button"
                        data-testid="snl-roll-btn"
                        disabled={snlRolling || Boolean(activeSnlTurn)}
                        whileHover={{ y: -1.5, scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => void handleRollDice()}
                        className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-accent px-5 text-xs font-bold text-accent-on shadow-md hover:opacity-95 disabled:opacity-50 sm:flex-none sm:text-sm"
                      >
                        <MatIcon
                          name="casino"
                          size={19}
                          className={snlRolling ? 'animate-spin' : ''}
                        />
                        <span>
                          {snlRolling
                            ? 'Melempar...'
                            : snlState.winner
                            ? 'Main Lagi'
                            : 'Lempar Dadu'}
                        </span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={() => setTopicModalOpen(true)}
                        aria-label="Kelola topik permainan keluarga"
                        title="Kelola topik permainan"
                        className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-pastel-lavender-line bg-pastel-lavender/60 text-pastel-lavender-ink transition-colors hover:bg-pastel-lavender"
                      >
                        <MatIcon name="edit_note" size={20} />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={() => setSnlMuted((m) => !m)}
                        aria-label={snlMuted ? 'Nyalakan suara permainan' : 'Matikan suara permainan'}
                        title={snlMuted ? 'Suara mati' : 'Suara aktif'}
                        className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-line bg-canvas text-ink transition-colors hover:bg-elevated"
                      >
                        <MatIcon name={snlMuted ? 'volume_off' : 'volume_up'} size={20} />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={handleResetSnl}
                        aria-label="Ulang permainan ular tangga"
                        title="Ulang permainan"
                        className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-line bg-canvas text-ink transition-colors hover:bg-elevated"
                      >
                        <MatIcon name="restart_alt" size={20} />
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Playful 6x6 Mini Snakes & Ladders Board with SVG Ladders & Snakes */}
            <div className="card-surface rounded-[26px] p-3.5 sm:p-5">
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    className="flex aspect-square w-full animate-pulse items-center justify-center rounded-2xl bg-elevated/60 text-xs font-medium text-muted"
                  >
                    Menyiapkan papan Ular Tangga...
                  </div>
                }
              >
                <SnakesLaddersBoard
                  state={snlState}
                  displayPositions={displayPositions}
                  started={snlStarted}
                  lastEventKind={lastEventKind}
                  anim={snlAnim}
                />
              </Suspense>
            </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Top-Layer Locked Card Modal (Stitch 1:1 — 3-Layer Depth Stack) */}
      <AnimatePresence>
        {activeSnlTurn && (
          <motion.div
            key="snl-card-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="snl-card-modal-title"
            className="fixed inset-0 z-[60] !mt-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              key={activeSnlTurn.card.card_id}
              initial={{ opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95 }}
              transition={SPRING_SNAPPY}
              className="relative w-full max-w-[420px] pb-5"
            >
              {/* Depth Layer 3 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-7 bottom-0 top-6 rounded-[24px] border border-pastel-butter-line bg-pastel-butter/70 shadow-sm"
              />
              {/* Depth Layer 2 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3.5 bottom-2.5 top-3 rounded-[24px] border border-pastel-lavender-line bg-pastel-lavender/85 shadow-md"
              />
              {/* Top Locked Active Card */}
              <div className="relative z-10 flex flex-col gap-5 rounded-[24px] border border-line bg-surface p-6 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                      SNL_TONE_CLASSES[activeSnlTurn.card.tone]
                    }`}
                  >
                    <MatIcon name="auto_awesome" size={15} />
                    <span>{activeSnlTurn.card.type}</span>
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-[11px] font-semibold text-muted">
                    <MatIcon name="lock" size={13} />
                    <span>Kartu Terkunci</span>
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-accent">
                    Giliran {activeSnlTurn.actorLabel} · Petak {activeSnlTurn.finalTile}/36
                    {activeSnlTurn.eventKind === 'ladder'
                      ? ' (Naik Tangga!)'
                      : activeSnlTurn.eventKind === 'snake'
                      ? ' (Kena Ular!)'
                      : activeSnlTurn.eventKind === 'win'
                      ? ' (Finis!)'
                      : ''}
                  </span>
                  <h3
                    id="snl-card-modal-title"
                    className="mt-1 text-lg font-bold leading-relaxed text-ink sm:text-xl"
                  >
                    {activeSnlTurn.card.prompt}
                  </h3>
                  <p className="mt-2 rounded-xl bg-canvas px-3.5 py-2.5 text-xs font-medium text-muted">
                    {activeSnlTurn.card.hint}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleFavoriteById(activeSnlTurn.card.card_id, 'ular_tangga')
                    }
                    aria-label={
                      favoriteIds.includes(activeSnlTurn.card.card_id)
                        ? 'Hapus kartu dari favorit'
                        : 'Simpan kartu ke favorit'
                    }
                    className={`tactile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition ${
                      favoriteIds.includes(activeSnlTurn.card.card_id)
                        ? 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink'
                        : 'border-line bg-canvas text-muted hover:text-ink'
                    }`}
                  >
                    <MatIcon
                      name="favorite"
                      size={20}
                      filled={favoriteIds.includes(activeSnlTurn.card.card_id)}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSnlTurn(null)}
                    className="tactile inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm hover:opacity-95"
                  >
                    <MatIcon name="check_circle" size={18} />
                    <span>Selesai &amp; Lanjut</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <FamilyTopicManagerModal
        open={topicModalOpen}
        topics={familyTopics}
        onClose={() => setTopicModalOpen(false)}
        onChanged={() => void loadFamilyTopics()}
      />

      <PinStepUpModal
        open={pinModalMode !== null}
        title={
          pinModalMode === 'SETUP_AND_LOCK'
            ? 'Buat PIN 6 Digit untuk Mode Permainan'
            : 'Keluar dari Mode Permainan'
        }
        impactSummary={
          pinModalMode === 'SETUP_AND_LOCK'
            ? 'PIN ini dipakai untuk keluar dari layar permainan kembali ke menu keuangan keluarga di dalam aplikasi.'
            : 'Masukkan PIN 6 digit untuk membuka kembali seluruh menu keuangan Sakuruma.'
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => {
          setPinModalMode(null);
          setPinError(null);
        }}
        onConfirm={handleConfirmGamePin}
      />
    </div>
  );
}

