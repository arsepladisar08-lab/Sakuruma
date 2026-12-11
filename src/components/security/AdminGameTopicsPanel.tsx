import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchAllAdminTopicSubmissions,
  reviewAdminTopicSubmission,
  type FamilyGameTopicRecord,
  type TopicAdminStatus,
} from '../../lib/gameTopicsService';
import { MatIcon } from '../ui/StitchGraphics';

export function AdminGameTopicsPanel() {
  const { showToast } = useApp();
  const [items, setItems] = useState<FamilyGameTopicRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | TopicAdminStatus>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAllAdminTopicSubmissions();
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Tabel game_topic_submissions belum tersedia (jalankan migrasi SQL v2.3).');
      return;
    }
    setItems(res.items);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReview = async (id: string, nextStatus: TopicAdminStatus) => {
    setBusyId(id);
    const res = await reviewAdminTopicSubmission(id, nextStatus);
    setBusyId(null);
    if (!res.ok) {
      showToast(res.error || 'Gagal memperbarui status topik.', 'error');
      return;
    }
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, admin_status: nextStatus } : it)));
    showToast(
      nextStatus === 'ADOPTED'
        ? 'Topik diadopsi ke deck resmi seluruh pengguna Sakuruma!'
        : `Status topik diubah menjadi ${nextStatus}.`,
      'success'
    );
  };

  const filtered = filter === 'ALL' ? items : items.filter((it) => it.admin_status === filter);

  return (
    <section className="card-surface rounded-2xl border border-pastel-lavender-line bg-pastel-lavender/20 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pastel-lavender text-pastel-lavender-ink">
            <MatIcon name="auto_awesome" size={19} />
          </span>
          <div>
            <h3 className="text-sm font-bold text-ink">
              Kurasi Topik Permainan Keluarga (Database Admin)
            </h3>
            <p className="text-xs text-muted">
              Usulan topik permainan dari akun-akun keluarga untuk pengembangan konten Sakuruma.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'PENDING', 'ADOPTED', 'APPROVED', 'REJECTED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`min-h-[32px] rounded-full px-3 text-[11px] font-semibold transition ${
                filter === st
                  ? 'bg-accent text-accent-on'
                  : 'border border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              {st === 'ALL' ? `Semua (${items.length})` : st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="mt-4 text-xs text-muted">Memuat kiriman topik keluarga...</p>
      ) : error ? (
        <p className="mt-4 rounded-xl border border-pastel-butter-line bg-pastel-butter/40 px-3.5 py-2.5 text-xs text-pastel-butter-ink">
          {error}
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line bg-surface px-4 py-5 text-center text-xs text-muted">
          Belum ada kiriman topik permainan pada filter ini.
        </p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {filtered.slice(0, 25).map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-full bg-pastel-peach px-2 py-0.5 font-bold text-pastel-peach-ink">
                    {item.category}
                  </span>
                  <span className="rounded-full bg-elevated px-2 py-0.5 font-semibold text-muted">
                    {item.admin_status}
                  </span>
                  <span className="text-muted">
                    {item.author_name} {item.family_name ? `· ${item.family_name}` : ''}
                  </span>
                </div>
                <p className="text-xs font-semibold text-ink">{item.prompt}</p>
                {item.hint && <p className="text-[11px] text-muted">{item.hint}</p>}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === item.id || item.admin_status === 'ADOPTED'}
                  onClick={() => void handleReview(item.id, 'ADOPTED')}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-pastel-sage px-2.5 text-[11px] font-bold text-pastel-sage-ink hover:opacity-90 disabled:opacity-45"
                >
                  <MatIcon name="verified" size={14} />
                  <span>Adopsi Resmi</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id || item.admin_status === 'REJECTED'}
                  onClick={() => void handleReview(item.id, 'REJECTED')}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 text-[11px] font-semibold text-muted hover:text-danger disabled:opacity-45"
                >
                  <span>Tolak</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
