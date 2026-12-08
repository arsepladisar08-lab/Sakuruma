import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Heart,
  Lock,
  MessageCircleHeart,
  RefreshCw,
  Send,
  Shuffle,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { newIdempotencyKey } from '../lib/format';
import { getLocalDateKey, getPromptById, pickDailyPromptByDate } from '../data/familyPrompts';
import { FAMILY_CARDS, FAMILY_DECKS } from '../data/familyDecks';
import type {
  DailyDaySnapshot,
  FamilyCardItem,
  FamilyDailyStateData,
  FamilyDeckId,
  FamilyFavoritesData,
} from '../types/family';

type HubTab = 'daily' | 'decks';
type DeckFilter = 'all' | 'favorites' | FamilyDeckId;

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
    weekday: 'short',
    day: 'numeric',
    month: 'short',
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

  // --- Bagian B: Deck Kartu Percakapan ---
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [showFollowUp, setShowFollowUp] = useState<boolean>(false);
  const [passPhoneMode, setPassPhoneMode] = useState<boolean>(false);
  const touchStartX = useRef<number | null>(null);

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
  const activeCard: FamilyCardItem | null = filteredCards[safeIndex] ?? null;
  const activeDeckMeta = activeCard
    ? FAMILY_DECKS.find((d) => d.deck_id === activeCard.deck_id) ?? null
    : null;
  const isCardFav = activeCard ? favoriteIds.includes(activeCard.card_id) : false;

  const handleNextCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex((prev) => (prev + 1) % filteredCards.length);
    setShowFollowUp(false);
  };

  const handlePrevCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex((prev) => (prev - 1 + filteredCards.length) % filteredCards.length);
    setShowFollowUp(false);
  };

  const handleRandomCard = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex(secureRandomIndex(filteredCards.length, safeIndex));
    setShowFollowUp(false);
  };

  const handleToggleFavorite = async (card: FamilyCardItem) => {
    const exists = favoriteIds.includes(card.card_id);
    const optimistic = exists
      ? favoriteIds.filter((id) => id !== card.card_id)
      : [...favoriteIds, card.card_id];
    setFavoriteIds(optimistic);
    saveLocalFavorites(optimistic);

    const res = await callGas<FamilyFavoritesData>('family.favorite_toggle', {
      deck_id: card.deck_id,
      card_id: card.card_id,
    });
    if (isGasSuccess(res) && res.data && !res.data.migration_required) {
      setFavoriteIds(res.data.favorite_card_ids);
      saveLocalFavorites(res.data.favorite_card_ids);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 42) return;
    if (delta < 0) handleNextCard();
    else handlePrevCard();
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
      <div className="space-y-2.5">
        {snapshot.answers.map((ans) => {
          const isMe = ans.user_id === user?.user_id;
          return (
            <div
              key={ans.user_id}
              className="rounded-xl border border-line bg-canvas p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  {ans.display_name}
                  {isMe ? ' (Kamu)' : ''}
                </span>
                {ans.has_answered ? (
                  ans.is_hidden ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-bold text-warning">
                      <Lock className="h-3 w-3" /> Tersembunyi sampai semua jawab
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-income-soft px-2.5 py-0.5 text-[11px] font-bold text-income">
                      <CheckCircle2 className="h-3 w-3" /> Terbuka
                    </span>
                  )
                ) : (
                  <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                    Belum menjawab
                  </span>
                )}
              </div>

              {ans.has_answered && !ans.is_hidden && ans.answer_text ? (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {ans.answer_text}
                </p>
              ) : ans.has_answered && ans.is_hidden ? (
                <p className="mt-2 text-xs italic text-muted">
                  Jawaban sudah masuk dan dikunci di server. Akan terbuka bersamaan setelah seluruh anggota aktif menjawab hari ini.
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-muted">Menunggu jawaban hari ini...</p>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header + Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-ink">
            <Users className="h-5 w-5 text-accent" />
            Hubungan Keluarga
          </h1>
          <p className="text-xs text-muted">
            Permainan obrolan ringan agar keluarga makin akrab setiap hari
          </p>
        </div>

        <div className="inline-flex w-full rounded-xl border border-line bg-surface p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setHubTab('daily')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition sm:flex-none ${
              hubTab === 'daily' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
            }`}
          >
            <MessageCircleHeart className="h-4 w-4" /> Pertanyaan Harian
          </button>
          <button
            type="button"
            onClick={() => setHubTab('decks')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition sm:flex-none ${
              hubTab === 'decks' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
            }`}
          >
            <Sparkles className="h-4 w-4" /> Deck Kartu
          </button>
        </div>
      </div>

      {/* Info migrasi bila sheet baru belum dibuat */}
      {dailyState?.migration_required && (
        <div className="rounded-2xl border border-warning/40 bg-warning-soft p-4 text-xs text-ink">
          <p className="font-bold">Tab Hubungan Keluarga belum dibuat di Google Sheets</p>
          <p className="mt-1 text-muted">
            Jalankan <code className="font-semibold text-ink">migrateSchemaV2</code> di Apps Script satu kali agar
            tab <code className="font-semibold text-ink">FAMILY_DAILY_ANSWERS</code> dan{' '}
            <code className="font-semibold text-ink">FAMILY_CARD_FAVORITES</code> aktif otomatis.
          </p>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: PERTANYAAN HARIAN                                            */}
      {/* =================================================================== */}
      {hubTab === 'daily' && (
        <div className="space-y-5">
          {dailyLoading ? (
            <div className="card-surface h-56 animate-pulse rounded-2xl bg-elevated/60" />
          ) : dailyError ? (
            <div className="card-surface rounded-2xl p-6 text-center">
              <p className="text-sm font-semibold text-expense">{dailyError}</p>
              <button
                type="button"
                onClick={loadDailyState}
                className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
              >
                <RefreshCw className="h-4 w-4" /> Coba Lagi
              </button>
            </div>
          ) : (
            <>
              {/* Kartu Pertanyaan Hari Ini + Streak */}
              <div className="card-surface rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-elevated px-3 py-1 text-xs font-semibold text-muted">
                    <Calendar className="h-3.5 w-3.5 text-accent" />
                    {formatDateKeyId(todayKey)}
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent tabular-nums">
                    <Flame className="h-3.5 w-3.5" />
                    Streak Keluarga: {dailyState?.streak_days ?? 0} hari
                  </span>
                </div>

                <h2 className="mt-4 text-lg font-extrabold leading-snug text-ink sm:text-xl">
                  {todayPrompt.question}
                </h2>
                <p className="mt-1.5 text-xs text-muted">{todayPrompt.hint}</p>

                {dailyState && dailyState.active_member_count <= 1 && (
                  <p className="mt-3 rounded-xl bg-elevated px-3 py-2 text-xs text-muted">
                    Saat ini baru ada 1 anggota aktif. Kamu tetap bisa menjawab & menjaga streak; begitu pasangan atau anggota lain bergabung, jawaban akan otomatis saling dikunci sampai semua menjawab.
                  </p>
                )}

                {/* Form Jawaban Anggota */}
                <form onSubmit={handleSubmitAnswer} className="mt-4 space-y-3">
                  <label htmlFor="daily-answer-input" className="block text-xs font-semibold text-muted">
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
                    className="w-full rounded-xl border border-line bg-canvas p-3 text-base text-ink sm:text-sm"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted tabular-nums">
                      Terjawab: {dailyState?.today.answered_count ?? 0}/
                      {dailyState?.today.active_member_count ?? 1} anggota aktif
                    </span>
                    <button
                      type="submit"
                      disabled={submittingAnswer}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-xs font-bold text-accent-on disabled:opacity-60 sm:w-auto"
                    >
                      <Send className="h-4 w-4" />
                      {submittingAnswer
                        ? 'Menyimpan...'
                        : dailyState?.today.my_answer
                          ? 'Perbarui Jawaban'
                          : 'Kirim Jawaban'}
                    </button>
                  </div>
                </form>

                {/* Status & Reveal Jawaban Hari Ini */}
                {dailyState && (
                  <div className="mt-5 border-t border-line pt-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted">
                        {dailyState.today.is_revealed ? (
                          <>
                            <Eye className="h-3.5 w-3.5 text-income" /> Semua Sudah Menjawab — Terbuka Bersama!
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 text-warning" /> Menunggu Semua Anggota Menjawab
                          </>
                        )}
                      </h3>
                    </div>
                    {renderTodayAnswers(dailyState.today)}
                  </div>
                )}
              </div>

              {/* Riwayat Jawaban Per Tanggal */}
              <div className="card-surface rounded-2xl p-5">
                <h3 className="text-sm font-bold text-ink">Riwayat Pertanyaan Sebelumnya</h3>
                {!dailyState || dailyState.history.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">
                    Belum ada riwayat dari hari sebelumnya. Jawab rutin setiap hari untuk melihat arsip obrolan keluarga di sini.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {dailyState.history.map((day) => {
                      const prompt = getPromptById(day.prompt_id, day.date_key);
                      const isOpen = expandedDateKey === day.date_key;
                      return (
                        <div key={day.date_key} className="rounded-xl border border-line bg-canvas">
                          <button
                            type="button"
                            onClick={() => setExpandedDateKey(isOpen ? null : day.date_key)}
                            className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
                          >
                            <div>
                              <p className="text-[11px] font-semibold text-muted">
                                {formatDateKeyId(day.date_key)}
                              </p>
                              <p className="mt-0.5 text-xs font-bold text-ink">{prompt.question}</p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                                day.is_revealed
                                  ? 'bg-income-soft text-income'
                                  : 'bg-elevated text-muted'
                              }`}
                            >
                              {day.answered_count}/{day.active_member_count}
                            </span>
                          </button>
                          {isOpen && (
                            <div className="border-t border-line px-4 py-3">
                              {renderTodayAnswers(day)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: DECK KARTU PERCAKAPAN                                        */}
      {/* =================================================================== */}
      {hubTab === 'decks' && (
        <div className="space-y-4">
          {/* Bar Filter Deck + Mode Satu HP Bergantian */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setDeckFilter('all')}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-bold transition ${
                  deckFilter === 'all'
                    ? 'bg-accent text-accent-on'
                    : 'border border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                Semua ({FAMILY_CARDS.length})
              </button>
              <button
                type="button"
                onClick={() => setDeckFilter('favorites')}
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-xs font-bold transition ${
                  deckFilter === 'favorites'
                    ? 'bg-accent text-accent-on'
                    : 'border border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <Heart className="h-3.5 w-3.5" /> Favorit ({favoriteIds.length})
              </button>
              {FAMILY_DECKS.map((deck) => (
                <button
                  key={deck.deck_id}
                  type="button"
                  onClick={() => setDeckFilter(deck.deck_id)}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-bold transition ${
                    deckFilter === deck.deck_id
                      ? 'bg-accent text-accent-on'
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
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
                passPhoneMode
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-ink hover:bg-elevated'
              }`}
            >
              <Smartphone className="h-4 w-4" />
              {passPhoneMode ? 'Mode Satu HP: Aktif' : 'Mode Satu HP Bergantian'}
            </button>
          </div>

          {passPhoneMode && (
            <div className="rounded-xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
              Mode Satu HP Bergantian aktif — bacakan kartu dengan suara keras, lalu giliran anggota berikutnya menjawab lisan tanpa mengetik. Geser kiri/kanan atau ketuk kartu untuk ganti.
            </div>
          )}

          {/* Tampilan Satu Kartu Interaktif (Swipe & Tap) */}
          {!activeCard ? (
            <div className="card-surface rounded-2xl py-12 text-center">
              <p className="text-sm font-bold text-ink">Belum ada kartu favorit</p>
              <p className="mt-1 text-xs text-muted">
                Ketuk ikon hati pada kartu percakapan yang kamu suka untuk menyimpannya di sini.
              </p>
              <button
                type="button"
                onClick={() => setDeckFilter('all')}
                className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-accent px-4 text-xs font-bold text-accent-on"
              >
                Lihat Semua Deck
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setShowFollowUp((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setShowFollowUp((v) => !v);
                  } else if (e.key === 'ArrowRight') {
                    handleNextCard();
                  } else if (e.key === 'ArrowLeft') {
                    handlePrevCard();
                  }
                }}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                aria-label="Kartu percakapan keluarga. Ketuk untuk melihat pertanyaan lanjutan, atau geser untuk ganti kartu."
                className={`card-surface flex select-none flex-col justify-between rounded-3xl border-2 border-line p-6 transition hover:border-accent/40 ${
                  passPhoneMode ? 'min-h-[320px] sm:min-h-[360px]' : 'min-h-[260px]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                      activeDeckMeta?.toneClass || 'bg-accent-soft text-accent'
                    }`}
                  >
                    {activeDeckMeta?.title || activeCard.deck_id}
                  </span>
                  <span className="text-xs font-semibold text-muted tabular-nums">
                    {safeIndex + 1} / {filteredCards.length}
                  </span>
                </div>

                <div className="my-6 text-center">
                  <p
                    className={`font-extrabold leading-relaxed text-ink ${
                      passPhoneMode ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
                    }`}
                  >
                    {activeCard.prompt}
                  </p>

                  {showFollowUp ? (
                    <p className="mt-4 rounded-xl bg-elevated px-4 py-3 text-xs font-medium text-ink">
                      Pertanyaan lanjutan: {activeCard.follow_up}
                    </p>
                  ) : (
                    <p className="mt-4 text-[11px] text-muted">
                      Ketuk kartu untuk melihat pertanyaan lanjutan · Geser kiri/kanan untuk kartu lain
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                  <span className="text-[11px] text-muted">
                    {activeDeckMeta?.subtitle}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFavorite(activeCard);
                    }}
                    aria-label={isCardFav ? 'Hapus dari favorit' : 'Tandai sebagai favorit'}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition ${
                      isCardFav
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-canvas text-muted hover:text-ink'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isCardFav ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Kontrol Navigasi Kartu */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handlePrevCard}
                  disabled={filteredCards.length <= 1}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-50"
                >
                  <ChevronLeft className="h-4 w-4" /> Sebelumnya
                </button>
                <button
                  type="button"
                  onClick={handleRandomCard}
                  disabled={filteredCards.length <= 1}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-on disabled:opacity-50"
                >
                  <Shuffle className="h-4 w-4" /> Acak Kartu
                </button>
                <button
                  type="button"
                  onClick={handleNextCard}
                  disabled={filteredCards.length <= 1}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-50"
                >
                  Berikutnya <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
