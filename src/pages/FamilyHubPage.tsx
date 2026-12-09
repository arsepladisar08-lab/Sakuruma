import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { newIdempotencyKey } from '../lib/format';
import { cycleDeckIndex } from '../lib/stitchHelpers';
import { getLocalDateKey, getPromptById, pickDailyPromptByDate } from '../data/familyPrompts';
import { FAMILY_CARDS, FAMILY_DECKS } from '../data/familyDecks';
import type {
  DailyDaySnapshot,
  FamilyCardItem,
  FamilyDailyStateData,
  FamilyDeckId,
  FamilyFavoritesData,
} from '../types/family';
import {
  BOARD_ORDER,
  DICE_PIP_LAYOUTS,
  LADDERS,
  SNAKES,
  SNL_CARDS,
  type SnlCardItem,
  type SnlGameState,
  createInitialSnlState,
  getPlayerLabel,
  pickTurnCard,
  resolveSnakesLaddersTurn,
} from '../lib/snakesLadders';
import { MatIcon } from '../components/ui/StitchGraphics';
import {
  EASE_PREMIUM,
  SPRING_SNAPPY,
  SegmentedTabs,
  StaggerContainer,
  StaggerItem,
} from '../components/ui/MotionPrimitives';
import { SwipeableCardStack } from '../components/ui/SwipeableCardStack';

type HubTab = 'daily' | 'board';
type BoardSubView = 'snl' | 'decks';
type DeckFilter = 'all' | 'favorites' | FamilyDeckId;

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
  const { user, refreshTick, triggerRefresh, showToast } = useApp();
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const todayPrompt = useMemo(() => pickDailyPromptByDate(todayKey), [todayKey]);

  const [hubTab, setHubTab] = useState<HubTab>('daily');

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

  // --- Bagian B: Ular Tangga Mini 6x6 + Deck Kartu Percakapan ---
  const [boardView, setBoardView] = useState<BoardSubView>('snl');
  const [snlState, setSnlState] = useState<SnlGameState>(() => createInitialSnlState());
  const [snlRolling, setSnlRolling] = useState<boolean>(false);
  const [lastSnlCardId, setLastSnlCardId] = useState<string | null>(null);
  const [activeSnlTurn, setActiveSnlTurn] = useState<{
    card: SnlCardItem;
    actorLabel: string;
    finalTile: number;
    eventKind: 'move' | 'ladder' | 'snake' | 'win';
  } | null>(null);

  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [showFollowUp, setShowFollowUp] = useState<boolean>(false);
  const [passPhoneMode, setPassPhoneMode] = useState<boolean>(false);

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
      showToast('Jawabanmu tersimpan! Tetap privat sampai semua menjawab.', 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan jawaban harian.', 'error');
    }
  };

  // --- Logika Deck Kartu ---
  const filteredCards: FamilyCardItem[] = useMemo(() => {
    if (deckFilter === 'all') return [...FAMILY_CARDS];
    if (deckFilter === 'favorites') {
      const set = new Set(favoriteIds);
      return FAMILY_CARDS.filter((c) => set.has(c.card_id));
    }
    return FAMILY_CARDS.filter((c) => c.deck_id === deckFilter);
  }, [deckFilter, favoriteIds]);

  useEffect(() => {
    setCardIndex(0);
    setShowFollowUp(false);
  }, [deckFilter]);

  const safeIndex = filteredCards.length > 0 ? cardIndex % filteredCards.length : 0;

  const handleIndexChange = (nextIndex: number) => {
    setCardIndex(nextIndex);
    setShowFollowUp(false);
  };

  const handleNextCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex((prev) => cycleDeckIndex(prev, 1, filteredCards.length));
    setShowFollowUp(false);
  };

  const handlePrevCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex((prev) => cycleDeckIndex(prev, -1, filteredCards.length));
    setShowFollowUp(false);
  };

  const handleRandomCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex(secureRandomIndex(filteredCards.length, safeIndex));
    setShowFollowUp(false);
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
    }
  };

  const handleToggleFavorite = async (card: FamilyCardItem) => {
    await handleToggleFavoriteById(card.card_id, card.deck_id);
  };

  const handleRollDice = () => {
    if (snlRolling || activeSnlTurn) return;
    setSnlRolling(true);
    const roll = secureRandomIndex(6) + 1;
    window.setTimeout(() => {
      const resolution = resolveSnakesLaddersTurn(snlState, roll);
      setSnlState(resolution.nextState);
      setSnlRolling(false);
      const pickedCard = pickTurnCard(SNL_CARDS, lastSnlCardId, (len) => secureRandomIndex(len));
      setLastSnlCardId(pickedCard.card_id);
      window.setTimeout(() => {
        setActiveSnlTurn({
          card: pickedCard,
          actorLabel: resolution.actorLabel,
          finalTile: resolution.finalTile,
          eventKind: resolution.eventKind,
        });
      }, 280);
    }, 360);
  };

  const handleResetSnl = () => {
    setSnlRolling(false);
    setActiveSnlTurn(null);
    setSnlState(createInitialSnlState());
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
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-pastel-peach-ink">
            Obrolan Hangat Serumah
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-[28px] sm:leading-[34px]">
            Hubungan Keluarga
          </h1>
          <p className="mt-1 text-sm text-muted">
            Permainan obrolan ringan agar keluarga makin akrab setiap hari.
          </p>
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
              id: 'board',
              label: 'Ular Tangga',
              icon: <MatIcon name="casino" size={17} />,
            },
          ]}
        />
      </section>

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
              <div className="h-64 animate-pulse rounded-[20px] border border-line bg-surface/60" />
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
                <article className="flex flex-col gap-4 rounded-[20px] border border-pastel-peach-line bg-pastel-peach/25 p-6">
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
        {/* TAB 2: ULAR TANGGA MINI 6x6 + DECK KARTU PERCAKAPAN                 */}
        {/* =================================================================== */}
        {hubTab === 'board' && (
          <motion.section
            key="family-tab-board"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            className="flex flex-col gap-5"
          >
            {/* Sub-View Switcher: Papan 6x6 vs Deck Kartu */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 rounded-full border border-line bg-elevated p-1">
                <button
                  type="button"
                  onClick={() => setBoardView('snl')}
                  className={`tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                    boardView === 'snl'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <MatIcon name="casino" size={16} className="text-accent" />
                  <span>Papan 6×6</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoardView('decks')}
                  className={`tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                    boardView === 'decks'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <MatIcon name="style" size={16} className="text-pastel-lavender-ink" />
                  <span>Deck Kartu ({FAMILY_CARDS.length})</span>
                </button>
              </div>

              {boardView === 'snl' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-peach-line bg-pastel-peach px-3 py-1 text-xs font-semibold text-pastel-peach-ink">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-on">
                      S
                    </span>
                    <span className="tabular-nums">Petak {snlState.positions.suami}/36</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-pastel-lavender-line bg-pastel-lavender px-3 py-1 text-xs font-semibold text-pastel-lavender-ink">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-pastel-lavender-ink text-[10px] font-bold text-white">
                      I
                    </span>
                    <span className="tabular-nums">Petak {snlState.positions.istri}/36</span>
                  </span>
                </div>
              )}
            </div>

            {boardView === 'snl' ? (
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* 6x6 Zigzag Snakes & Ladders Board (7 cols) */}
                <div className="card-surface flex flex-col gap-4 rounded-[22px] p-4 sm:p-6 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <h2 className="text-base font-bold text-ink sm:text-lg">
                        Papan Ular Tangga Mini
                      </h2>
                      <p className="text-xs text-muted">
                        Setiap lemparan dadu memunculkan 1 kartu obrolan atau tantangan terkunci.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-xs font-bold text-accent">
                      <MatIcon name="stars" size={15} />
                      <span>
                        {snlState.winner
                          ? `Pemenang: ${getPlayerLabel(snlState.winner)}`
                          : `Giliran: ${getPlayerLabel(snlState.turn)}`}
                      </span>
                    </span>
                  </div>

                  {/* 6x6 Grid */}
                  <div
                    role="grid"
                    aria-label="Papan Ular Tangga 6 kali 6"
                    className="grid grid-cols-6 gap-1.5 sm:gap-2"
                  >
                    {BOARD_ORDER.map((tile) => {
                      const isGoal = tile === 36;
                      const ladderDest = LADDERS[tile];
                      const snakeDest = SNAKES[tile];
                      const hasSuami = snlState.positions.suami === tile;
                      const hasIstri = snlState.positions.istri === tile;

                      const tileTone = isGoal
                        ? 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink'
                        : ladderDest !== undefined
                        ? 'border-pastel-sage-line bg-pastel-sage/75 text-pastel-sage-ink'
                        : snakeDest !== undefined
                        ? 'border-pastel-butter-line bg-pastel-butter/75 text-pastel-butter-ink'
                        : 'border-line/80 bg-canvas text-muted';

                      return (
                        <div
                          key={tile}
                          role="gridcell"
                          className={`relative flex aspect-square flex-col justify-between rounded-xl border p-1.5 transition-colors sm:p-2 ${tileTone}`}
                        >
                          <div className="flex items-start justify-between gap-0.5 leading-none">
                            <span className="text-[10px] font-bold tabular-nums sm:text-xs">
                              {tile}
                            </span>
                            {isGoal && (
                              <span className="text-[9px] font-bold uppercase tracking-tight">
                                Finis
                              </span>
                            )}
                            {ladderDest !== undefined && (
                              <span className="text-[9px] font-bold tabular-nums">
                                ↑{ladderDest}
                              </span>
                            )}
                            {snakeDest !== undefined && (
                              <span className="text-[9px] font-bold tabular-nums">
                                ↓{snakeDest}
                              </span>
                            )}
                          </div>

                          {/* Animated Gliding Player Tokens */}
                          <div className="flex items-center justify-end gap-0.5">
                            {hasSuami && (
                              <motion.span
                                layoutId="snl-token-suami"
                                transition={SPRING_SNAPPY}
                                title="Posisi Suami"
                                className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-on shadow-sm ring-2 ring-surface sm:h-6 sm:w-6"
                              >
                                S
                              </motion.span>
                            )}
                            {hasIstri && (
                              <motion.span
                                layoutId="snl-token-istri"
                                transition={SPRING_SNAPPY}
                                title="Posisi Istri"
                                className="flex h-5 w-5 items-center justify-center rounded-full bg-pastel-lavender-ink text-[10px] font-bold text-white shadow-sm ring-2 ring-surface sm:h-6 sm:w-6"
                              >
                                I
                              </motion.span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-pastel-sage-ink" />
                      Tangga (3→14, 9→21, 19→31)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-pastel-butter-ink" />
                      Ular (16→6, 27→11, 34→22)
                    </span>
                  </div>
                </div>

                {/* Dice Control & Turn Status Panel (5 cols) */}
                <div className="card-surface flex flex-col gap-5 rounded-[22px] p-5 sm:p-6 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Kontrol Dadu &amp; Giliran
                    </span>
                    <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
                      Dadu: {snlState.dice}
                    </span>
                  </div>

                  {/* Visual 3x3 Pip Dice */}
                  <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-canvas p-6 text-center">
                    <motion.div
                      animate={
                        snlRolling
                          ? { rotate: [0, -18, 22, -12, 0], scale: [1, 1.12, 0.94, 1.06, 1] }
                          : { rotate: 0, scale: 1 }
                      }
                      transition={{ duration: 0.36, ease: EASE_PREMIUM }}
                      aria-label={`Angka dadu ${snlState.dice}`}
                      className="grid h-20 w-20 grid-cols-3 grid-rows-3 place-items-center rounded-2xl border-2 border-pastel-peach-line bg-surface p-3 shadow-md"
                    >
                      {Array.from({ length: 9 }).map((_, idx) => {
                        const active = (DICE_PIP_LAYOUTS[snlState.dice] || []).includes(idx);
                        return (
                          <span
                            key={idx}
                            className={`h-3 w-3 rounded-full transition-all ${
                              active ? 'scale-100 bg-accent' : 'scale-0 bg-transparent'
                            }`}
                          />
                        );
                      })}
                    </motion.div>

                    <p className="min-h-[40px] text-sm font-semibold leading-relaxed text-ink">
                      {snlState.eventText}
                    </p>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={snlRolling || Boolean(activeSnlTurn)}
                      onClick={handleRollDice}
                      className="tactile inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                    >
                      <MatIcon
                        name="casino"
                        size={20}
                        className={snlRolling ? 'animate-spin' : ''}
                      />
                      <span>
                        {snlRolling
                          ? 'Melempar Dadu...'
                          : snlState.winner
                          ? 'Main Ronde Baru'
                          : `Lempar Dadu (${getPlayerLabel(snlState.turn)})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleResetSnl}
                      aria-label="Ulang permainan ular tangga"
                      className="tactile inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
                    >
                      <MatIcon name="restart_alt" size={18} />
                      <span>Ulang</span>
                    </button>
                  </div>

                  <div className="rounded-xl border border-pastel-sky-line bg-pastel-sky/50 px-3.5 py-2.5 text-xs leading-relaxed text-pastel-sky-ink">
                    Main berdua di satu layar: lempar dadu bergantian dan jawab kartu kejutan yang
                    muncul sebelum lanjut ke giliran berikutnya.
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
            {/* Bar Filter Deck + Mode Satu HP Bergantian */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDeckFilter('all')}
                  className={`min-h-[42px] rounded-full px-3.5 text-xs font-semibold transition active:scale-[0.97] ${
                    deckFilter === 'all'
                      ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                      : 'border border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  Semua ({FAMILY_CARDS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDeckFilter('favorites')}
                  className={`inline-flex min-h-[42px] items-center gap-1 rounded-full px-3.5 text-xs font-semibold transition active:scale-[0.97] ${
                    deckFilter === 'favorites'
                      ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                      : 'border border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <MatIcon
                    name="favorite"
                    size={16}
                    filled={deckFilter === 'favorites'}
                    className={deckFilter === 'favorites' ? '' : 'text-pastel-blush-ink'}
                  />
                  <span>Favorit ({favoriteIds.length})</span>
                </button>
                {FAMILY_DECKS.map((deck) => (
                  <button
                    key={deck.deck_id}
                    type="button"
                    onClick={() => setDeckFilter(deck.deck_id)}
                    className={`min-h-[42px] rounded-full px-3.5 text-xs font-semibold transition active:scale-[0.97] ${
                      deckFilter === deck.deck_id
                        ? 'bg-dark-surface text-dark-on-surface dark:bg-accent dark:text-accent-on'
                        : 'border border-line bg-surface text-ink hover:bg-elevated'
                    }`}
                  >
                    {deck.title}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPassPhoneMode((v) => !v)}
                aria-pressed={passPhoneMode}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition active:scale-[0.97] ${
                  passPhoneMode
                    ? 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink'
                    : 'border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <MatIcon name="smartphone" size={18} />
                <span>{passPhoneMode ? 'Mode Satu HP: Aktif' : 'Mode Satu HP Bergantian'}</span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {passPhoneMode && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: EASE_PREMIUM }}
                  className="overflow-hidden"
                >
                  <div className="rounded-2xl border border-pastel-lavender-line bg-pastel-lavender/45 px-4 py-3 text-xs font-medium text-pastel-lavender-ink">
                    Mode Satu HP Bergantian aktif — bacakan kartu dengan suara keras, lalu giliran anggota berikutnya
                    menjawab lisan tanpa mengetik. Geser kartu kiri/kanan untuk lanjut ke kartu berikutnya.
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Physics-Driven Swipeable 3-Layer Conversation Card Deck */}
            {filteredCards.length === 0 ? (
              <div className="rounded-[20px] border border-pastel-blush-line bg-pastel-blush/20 px-6 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pastel-blush text-pastel-blush-ink">
                  <MatIcon name="favorite" size={24} />
                </span>
                <p className="mt-3 text-sm font-bold text-ink">Belum ada kartu favorit</p>
                <p className="mt-1 text-xs text-muted">
                  Ketuk ikon hati pada kartu percakapan yang kamu suka untuk menyimpannya di sini.
                </p>
                <button
                  type="button"
                  onClick={() => setDeckFilter('all')}
                  className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on transition active:scale-[0.98]"
                >
                  Lihat Semua Deck
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <SwipeableCardStack
                  items={filteredCards}
                  activeIndex={safeIndex}
                  onIndexChange={handleIndexChange}
                  getKey={(item) => item.card_id}
                  layerThemes={['peach', 'lavender', 'butter']}
                  minHeightClass={passPhoneMode ? 'min-h-[320px] sm:min-h-[360px]' : 'min-h-[280px]'}
                  ariaLabel="Tumpukan kartu percakapan keluarga. Geser kiri atau kanan untuk berganti kartu."
                  testId="family-deck-stack"
                  renderCard={(card, idx, { isDragging }) => {
                    const deckMeta = FAMILY_DECKS.find((d) => d.deck_id === card.deck_id) ?? null;
                    const fav = favoriteIds.includes(card.card_id);
                    return (
                      <div className="flex h-full flex-col justify-between gap-4 p-6 sm:p-8">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-peach text-pastel-peach-ink">
                              <MatIcon name="auto_awesome" size={18} />
                            </span>
                            <span
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                                deckMeta?.toneClass || 'bg-pastel-peach text-pastel-peach-ink'
                              }`}
                            >
                              {deckMeta?.title || card.deck_id}
                            </span>
                          </div>
                          <span className="rounded-full bg-surface/80 px-2.5 py-0.5 text-xs font-semibold text-muted tabular-nums">
                            {idx + 1} / {filteredCards.length}
                          </span>
                        </div>

                        <div className="mx-auto my-3 flex max-w-2xl flex-col items-center gap-3 text-center">
                          <p
                            className={`font-bold leading-relaxed text-ink text-balance ${
                              passPhoneMode ? 'text-2xl sm:text-[26px]' : 'text-xl sm:text-[22px]'
                            }`}
                          >
                            {card.prompt}
                          </p>

                          <AnimatePresence mode="wait" initial={false}>
                            {showFollowUp ? (
                              <motion.p
                                key="followup-open"
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.18, ease: EASE_PREMIUM }}
                                className="rounded-xl border border-pastel-butter-line bg-pastel-butter/60 px-4 py-3 text-xs font-medium leading-relaxed text-pastel-butter-ink"
                              >
                                Pertanyaan lanjutan: {card.follow_up}
                              </motion.p>
                            ) : (
                              <motion.span
                                key="followup-hint"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="text-[11px] font-medium text-muted"
                              >
                                Geser kartu kiri/kanan untuk ganti · Ketuk tombol di bawah untuk pertanyaan lanjutan
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 pt-3">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isDragging) setShowFollowUp((v) => !v);
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-elevated active:scale-[0.98]"
                          >
                            <MatIcon name={showFollowUp ? 'visibility_off' : 'tips_and_updates'} size={16} />
                            <span>{showFollowUp ? 'Tutup Lanjutan' : 'Pertanyaan Lanjutan'}</span>
                          </button>

                          <div className="flex items-center gap-2">
                            <span className="hidden text-[11px] font-medium text-muted sm:inline">
                              {deckMeta?.subtitle}
                            </span>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleFavorite(card);
                              }}
                              aria-label={fav ? 'Hapus dari favorit' : 'Tandai sebagai favorit'}
                              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition active:scale-[0.95] ${
                                fav
                                  ? 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink'
                                  : 'border-line bg-surface text-muted hover:text-ink'
                              }`}
                            >
                              <MatIcon name="favorite" size={18} filled={fav} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />

                {/* Kontrol Navigasi Kartu */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    aria-label="Kartu sebelumnya"
                    onClick={handlePrevCard}
                    disabled={filteredCards.length <= 1}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-elevated active:scale-[0.98] disabled:opacity-50"
                  >
                    <MatIcon name="chevron_left" size={18} />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRandomCard}
                    disabled={filteredCards.length <= 1}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-on transition hover:opacity-95 active:scale-[0.98] disabled:opacity-50"
                  >
                    <MatIcon name="shuffle" size={18} />
                    <span>Acak Kartu</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Kartu berikutnya"
                    onClick={handleNextCard}
                    disabled={filteredCards.length <= 1}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-elevated active:scale-[0.98] disabled:opacity-50"
                  >
                    <span>Berikutnya</span>
                    <MatIcon name="chevron_right" size={18} />
                  </button>
                </div>
              </div>
            )}
              </div>
            )}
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
    </div>
  );
}

