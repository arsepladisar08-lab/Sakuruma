import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Dices,
  HeartHandshake,
  MessageSquareHeart,
  Plus,
  Send,
  Smile,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callGas, getCachedGas, isGasSuccess } from '../lib/gasClient';
import { formatShortDate, newIdempotencyKey } from '../lib/format';
import type { CheckinRecord, RouletteRoundRecord } from '../types/contract';
import { MoneyText } from '../components/ui/MoneyText';

type SpaceSubTab = 'checkins' | 'roulette';

const MOOD_LABELS: Record<number, string> = {
  1: 'Perlu Obrolan Tenang',
  2: 'Agak Ketat',
  3: 'Cukup Stabil',
  4: 'Nyaman & Terkendali',
  5: 'Sangat Lega',
};

const DEFAULT_CANDIDATES = [
  'Kopi Sore & Ngobrol Berdua',
  'Makan Malam Favorit Keluarga',
  'Masak Menu Spesial di Rumah',
  'Jalan Santai & Jajan Pasar',
];

export default function CoupleSpacePage() {
  const { user, monthKey, refreshTick, triggerRefresh, showToast } = useApp();
  const [subTab, setSubTab] = useState<SpaceSubTab>('checkins');

  // Fase 2 — Weekly Money Check-In state
  const [checkins, setCheckins] = useState<CheckinRecord[]>(() => {
    const c = getCachedGas<{ checkins: CheckinRecord[] }>('checkin.list', { limit: 20 });
    return c?.checkins || [];
  });
  const [checkinMigrationNeeded, setCheckinMigrationNeeded] = useState(false);
  const [moodScore, setMoodScore] = useState(4);
  const [highlightNote, setHighlightNote] = useState('');
  const [concernNote, setConcernNote] = useState('');
  const [actionItem, setActionItem] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  // Fase 3 — Date-Night Budget Roulette state (100% Server UUID, nol RNG non-kriptografis)
  const [rounds, setRounds] = useState<RouletteRoundRecord[]>(() => {
    const r = getCachedGas<{ rounds: RouletteRoundRecord[] }>('roulette.list', { limit: 12 });
    return r?.rounds || [];
  });
  const [rouletteMigrationNeeded, setRouletteMigrationNeeded] = useState(false);
  const [budgetCap, setBudgetCap] = useState('150000');
  const [candidates, setCandidates] = useState<string[]>(DEFAULT_CANDIDATES);
  const [newCandidate, setNewCandidate] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [latestRound, setLatestRound] = useState<RouletteRoundRecord | null>(null);

  const loadData = async () => {
    const [cRes, rRes] = await Promise.all([
      callGas<{ checkins: CheckinRecord[]; migration_required?: boolean }>('checkin.list', { limit: 20 }),
      callGas<{ rounds: RouletteRoundRecord[]; migration_required?: boolean }>('roulette.list', { limit: 12 }),
    ]);
    if (isGasSuccess(cRes) && cRes.data) {
      setCheckins(cRes.data.checkins || []);
      setCheckinMigrationNeeded(Boolean(cRes.data.migration_required));
    }
    if (isGasSuccess(rRes) && rRes.data) {
      setRounds(rRes.data.rounds || []);
      setRouletteMigrationNeeded(Boolean(rRes.data.migration_required));
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTick]);

  const handleCreateCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!highlightNote.trim() && !concernNote.trim() && !actionItem.trim()) {
      showToast('Isi minimal satu catatan refleksi mingguan.', 'error');
      return;
    }
    setSavingCheckin(true);
    const res = await callGas<{ checkin: CheckinRecord }>(
      'checkin.create',
      {
        mood_score: moodScore,
        highlight_note: highlightNote.trim(),
        concern_note: concernNote.trim(),
        action_item: actionItem.trim(),
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setSavingCheckin(false);
    if (isGasSuccess(res)) {
      showToast('Kartu check-in mingguan berhasil disimpan.', 'success');
      setHighlightNote('');
      setConcernNote('');
      setActionItem('');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal menyimpan check-in.', 'error');
    }
  };

  const handleAckCheckin = async (checkinId: string) => {
    const res = await callGas('checkin.ack', { checkin_id: checkinId });
    if (isGasSuccess(res)) {
      showToast('Ditandai sudah dibaca pasangan.', 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal memperbarui status baca.', 'error');
    }
  };

  const handleAddCandidate = () => {
    const clean = newCandidate.trim();
    if (!clean) return;
    if (candidates.length >= 12) {
      showToast('Maksimal 12 pilihan kencan.', 'info');
      return;
    }
    setCandidates((prev) => [...prev, clean]);
    setNewCandidate('');
  };

  const handleRemoveCandidate = (idx: number) => {
    setCandidates((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSpinRoulette = async () => {
    const cap = Math.round(Number(budgetCap.replace(/\D/g, '') || 0));
    if (cap <= 0 || candidates.length < 2) {
      showToast('Masukkan batas anggaran dan minimal 2 pilihan.', 'error');
      return;
    }
    setSpinning(true);
    const res = await callGas<{ round: RouletteRoundRecord }>(
      'roulette.spin',
      {
        month_key: monthKey,
        budget_cap: cap,
        candidates,
      },
      { idempotencyKey: newIdempotencyKey() }
    );
    setSpinning(false);
    if (isGasSuccess(res) && res.data?.round) {
      setLatestRound(res.data.round);
      showToast(`Terpilih: ${res.data.round.selected_option}`, 'success');
      triggerRefresh();
    } else {
      showToast(res.message || 'Gagal memutar roulette.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-ink">
            <HeartHandshake className="h-5 w-5 text-accent" />
            Ruang Berdua
          </h1>
          <p className="text-xs text-muted">
            Refleksi keuangan mingguan & undian kencan hemat yang selalu sinkron untuk berdua
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setSubTab('checkins')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
              subTab === 'checkins' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
            }`}
          >
            <MessageSquareHeart className="h-3.5 w-3.5" /> Check-In Mingguan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('roulette')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
              subTab === 'roulette' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
            }`}
          >
            <Dices className="h-3.5 w-3.5" /> Date-Night Roulette
          </button>
        </div>
      </div>

      {(checkinMigrationNeeded || rouletteMigrationNeeded) && (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-xs text-ink">
          <p className="font-bold">Skema v2 belum dijalankan di Google Sheets</p>
          <p className="mt-1 text-muted">
            Buka editor Apps Script lalu jalankan fungsi <code className="font-semibold text-ink">migrateSchemaV2</code> satu kali
            dari toolbar untuk membuat tab <code className="font-semibold text-ink">CHECKINS</code>,{' '}
            <code className="font-semibold text-ink">ROULETTE_ROUNDS</code>, dan{' '}
            <code className="font-semibold text-ink">MILESTONES</code> tanpa mengubah data lama.
          </p>
        </div>
      )}

      {subTab === 'checkins' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Form Check-In Mingguan */}
          <form onSubmit={handleCreateCheckin} className="card-surface space-y-4 rounded-2xl p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Smile className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-bold text-ink">Tulis Kartu Refleksi Minggu Ini</h2>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">
                Perasaan soal keuangan minggu ini ({moodScore}/5 — {MOOD_LABELS[moodScore]})
              </label>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setMoodScore(score)}
                    className={`min-h-[40px] rounded-xl border text-xs font-bold tabular-nums transition ${
                      moodScore === score
                        ? 'border-accent bg-accent text-accent-on'
                        : 'border-line bg-canvas text-ink hover:bg-elevated'
                    }`}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="chk-highlight" className="mb-1 block text-xs font-semibold text-muted">
                Hal yang berjalan baik minggu ini
              </label>
              <textarea
                id="chk-highlight"
                rows={2}
                value={highlightNote}
                onChange={(e) => setHighlightNote(e.target.value)}
                placeholder="Mis. Masak di rumah lebih rutin, jajan terkontrol..."
                className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="chk-concern" className="mb-1 block text-xs font-semibold text-muted">
                Hal yang perlu kita perhatikan bersama
              </label>
              <textarea
                id="chk-concern"
                rows={2}
                value={concernNote}
                onChange={(e) => setConcernNote(e.target.value)}
                placeholder="Mis. Pos jajan akhir pekan agak mepet..."
                className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="chk-action" className="mb-1 block text-xs font-semibold text-muted">
                Komitmen kecil minggu depan
              </label>
              <input
                id="chk-action"
                type="text"
                value={actionItem}
                onChange={(e) => setActionItem(e.target.value)}
                placeholder="Mis. Siapkan daftar belanja sebelum ke pasar"
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={savingCheckin}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {savingCheckin ? 'Menyimpan...' : 'Simpan Kartu Check-In'}
            </button>
          </form>

          {/* Riwayat Check-In */}
          <div className="space-y-3 lg:col-span-7">
            {checkins.length === 0 ? (
              <div className="card-surface rounded-2xl py-12 text-center">
                <p className="text-sm font-bold text-ink">Belum ada kartu check-in mingguan</p>
                <p className="mt-1 text-xs text-muted">
                  Mulai refleksi pertama agar kamu dan pasangan bisa saling membaca kapan saja.
                </p>
              </div>
            ) : (
              checkins.map((item) => {
                const isOwn = item.author_user_id === user?.user_id;
                const acked = Boolean(item.partner_ack_at);
                return (
                  <div key={item.checkin_id} className="card-surface rounded-2xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-ink">{item.author_name || 'Anggota'}</span>
                        <span className="ml-2 rounded-full bg-elevated px-2 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
                          {item.week_key}
                        </span>
                      </div>
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent tabular-nums">
                        Skor {item.mood_score}/5 · {MOOD_LABELS[item.mood_score] || 'Stabil'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-2 text-xs text-ink">
                      {item.highlight_note && (
                        <p>
                          <span className="font-bold text-income">Syukur & Baik:</span> {item.highlight_note}
                        </p>
                      )}
                      {item.concern_note && (
                        <p>
                          <span className="font-bold text-warning">Perhatian:</span> {item.concern_note}
                        </p>
                      )}
                      {item.action_item && (
                        <p>
                          <span className="font-bold text-accent">Langkah Minggu Depan:</span> {item.action_item}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
                      <span>Dicatat {formatShortDate(item.created_at)}</span>
                      {acked ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-income">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Dibaca {item.partner_ack_name || 'Pasangan'}
                        </span>
                      ) : !isOwn ? (
                        <button
                          type="button"
                          onClick={() => handleAckCheckin(item.checkin_id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-accent-soft px-3 font-bold text-accent hover:opacity-90"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Tandai Sudah Dibaca
                        </button>
                      ) : (
                        <span>Menunggu pasangan membaca</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Panel Putar Date-Night Roulette */}
          <div className="card-surface space-y-4 rounded-2xl p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-bold text-ink">Date-Night Budget Roulette</h2>
            </div>
            <p className="text-xs text-muted">
              Undian diproses deterministik di server dan disimpan ke Google Sheets agar hasil yang kamu dan
              pasangan lihat 100% sama.
            </p>

            <div>
              <label htmlFor="rlt-budget" className="mb-1 block text-xs font-semibold text-muted">
                Batas Anggaran Kencan (IDR)
              </label>
              <input
                id="rlt-budget"
                type="text"
                inputMode="numeric"
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm font-bold tabular-nums text-ink"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">
                Daftar Pilihan ({candidates.length}/12)
              </label>
              <div className="space-y-1.5">
                {candidates.map((cand, idx) => (
                  <div
                    key={`${cand}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    <span>{cand}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCandidate(idx)}
                      aria-label={`Hapus ${cand}`}
                      className="text-muted hover:text-expense"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={newCandidate}
                  onChange={(e) => setNewCandidate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCandidate();
                    }
                  }}
                  placeholder="Tambah ide kencan hemat..."
                  className="flex-1 min-h-[40px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleAddCandidate}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={spinning || candidates.length < 2}
              onClick={handleSpinRoulette}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on disabled:opacity-60"
            >
              <Dices className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
              {spinning ? 'Mengundi di Server...' : 'Putar Undian Berdua'}
            </button>
          </div>

          {/* Hasil & Riwayat Undian */}
          <div className="space-y-4 lg:col-span-7">
            {(latestRound || rounds[0]) && (
              <div className="card-surface rounded-2xl border-2 border-accent/40 bg-accent-soft/30 p-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                  Hasil Terpilih Terbaru
                </span>
                <h3 className="mt-1 text-lg font-extrabold text-ink">
                  {(latestRound || rounds[0]).selected_option}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  Batas anggaran:{' '}
                  <MoneyText amount={(latestRound || rounds[0]).budget_cap} className="font-bold text-ink" /> ·
                  Diputar oleh {(latestRound || rounds[0]).spun_by_name || 'Anggota'}
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              {rounds.length === 0 ? (
                <div className="card-surface rounded-2xl py-12 text-center">
                  <p className="text-sm font-bold text-ink">Belum ada riwayat undian kencan</p>
                  <p className="mt-1 text-xs text-muted">
                    Tentukan batas anggaran dan putar undian pertama untuk akhir pekan ini.
                  </p>
                </div>
              ) : (
                rounds.map((r) => (
                  <div key={r.round_id} className="card-surface flex items-center justify-between gap-3 rounded-2xl p-4">
                    <div>
                      <p className="text-sm font-bold text-ink">{r.selected_option}</p>
                      <p className="text-[11px] text-muted">
                        Diputar {r.spun_by_name || 'Anggota'} · {formatShortDate(r.created_at)}
                      </p>
                    </div>
                    <div className="text-right">
                      <MoneyText amount={r.budget_cap} className="text-xs font-bold text-accent" />
                      <p className="text-[10px] text-muted tabular-nums">{r.candidates.length} opsi</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
