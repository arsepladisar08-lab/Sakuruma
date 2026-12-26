import { ModalPortal } from '../ui/ModalPortal';
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import type { SnlCardCategory } from '../../lib/snakesLadders';
import {
  CATEGORY_DEFAULT_TONE,
  createFamilyGameTopic,
  deleteFamilyGameTopic,
  updateFamilyGameTopic,
  type FamilyGameTopicRecord,
} from '../../lib/gameTopicsService';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

const CATEGORIES: SnlCardCategory[] = [
  'Kebenaran',
  'Tantangan',
  'Guyonan',
  'Pertanyaan',
  'Pernyataan',
];

const TONE_BADGE: Record<string, string> = {
  peach: 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink',
  butter: 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
  sage: 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
  lavender: 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink',
  sky: 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink',
};

interface FamilyTopicManagerModalProps {
  open: boolean;
  topics: FamilyGameTopicRecord[];
  onClose: () => void;
  onChanged: () => void;
}

export function FamilyTopicManagerModal({
  open,
  topics,
  onClose,
  onChanged,
}: FamilyTopicManagerModalProps) {
  const { user, showToast } = useApp();
  const familyId = user?.family_id || 'default';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<SnlCardCategory>('Pertanyaan');
  const [prompt, setPrompt] = useState('');
  const [hint, setHint] = useState('');
  const [saving, setSaving] = useState(false);

  const ownTopics = topics.filter((t) => !t.family_id || t.family_id === familyId);

  const resetForm = () => {
    setEditingId(null);
    setCategory('Pertanyaan');
    setPrompt('');
    setHint('');
  };

  const handleEdit = (item: FamilyGameTopicRecord) => {
    setEditingId(item.id);
    setCategory(item.category);
    setPrompt(item.prompt);
    setHint(item.hint);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 5) {
      showToast('Isi topik/pertanyaan minimal 5 karakter.', 'error');
      return;
    }
    setSaving(true);
    if (editingId) {
      const res = await updateFamilyGameTopic(familyId, editingId, { category, prompt, hint });
      setSaving(false);
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui topik.', 'error');
        return;
      }
      showToast('Topik permainan keluarga diperbarui.', 'success');
      resetForm();
      onChanged();
      return;
    }

    const res = await createFamilyGameTopic({
      family_id: user?.family_id || '',
      created_by: user?.user_id || '',
      author_name: user?.display_name || 'Anggota Keluarga',
      family_name: user?.family_name || 'Keluarga Sakuruma',
      category,
      prompt,
      hint,
    });
    setSaving(false);
    if (!res.ok) {
      showToast(res.error || 'Gagal menambahkan topik.', 'error');
      return;
    }
    showToast(
      res.syncedToAdmin
        ? 'Topik ditambahkan ke permainan keluarga & terkirim ke database Admin Sakuruma!'
        : 'Topik ditambahkan ke permainan keluarga Anda.',
      'success'
    );
    resetForm();
    onChanged();
  };

  const handleDelete = async (topicId: string) => {
    await deleteFamilyGameTopic(familyId, topicId);
    if (editingId === topicId) resetForm();
    showToast('Topik keluarga dihapus.', 'info');
    onChanged();
  };

  if (!open) return null;

  return (
    <ModalPortal>
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-ink/50 p-4 backdrop-blur-[2px] sm:p-6"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EASE_PREMIUM }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden my-auto rounded-[26px] border border-line bg-surface shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pastel-lavender text-pastel-lavender-ink">
                <MatIcon name="edit_note" size={22} />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink">Kelola Topik Permainan Keluarga</h2>
                <p className="text-xs text-muted">
                  Topik baru langsung tampil di Kartu Obrolan &amp; Ular Tangga, serta masuk ke database Admin Sakuruma.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup kelola topik"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas text-muted hover:text-ink"
            >
              <MatIcon name="close" size={18} />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Add / Edit Form */}
            <form
              onSubmit={(e) => void handleSave(e)}
              className="flex flex-col gap-3.5 rounded-2xl border border-pastel-peach-line/80 bg-pastel-peach/20 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  {editingId ? 'Edit Topik Keluarga' : 'Tambah Topik / Kartu Baru'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-pastel-sage-ink">
                  <MatIcon name="cloud_done" size={13} />
                  <span>Otomatis masuk ke DB Pengembangan Admin</span>
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  const tone = CATEGORY_DEFAULT_TONE[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${
                        active
                          ? TONE_BADGE[tone]
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="topic-prompt" className="text-xs font-semibold text-muted">
                  Pertanyaan / Tantangan / Guyonan *
                </label>
                <textarea
                  id="topic-prompt"
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Contoh: Kalau minggu ini ada bonus tak terduga Rp 500 ribu, mau dipakai buat apa bareng keluarga?"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="topic-hint" className="text-xs font-semibold text-muted">
                  Petunjuk Singkat (opsional)
                </label>
                <input
                  id="topic-hint"
                  type="text"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  placeholder="Mis. Jawab jujur sambil senyum!"
                  className="min-h-[40px] w-full rounded-xl border border-line bg-surface px-3.5 text-xs text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[40px] rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-muted hover:text-ink"
                  >
                    Batal Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || prompt.trim().length < 5}
                  className="tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  <MatIcon name={editingId ? 'save' : 'add'} size={17} />
                  <span>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambah Topik'}</span>
                </button>
              </div>
            </form>

            {/* List of Family's Custom Topics */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Topik Buatan Keluarga Anda ({ownTopics.length})
                </h3>
              </div>

              {ownTopics.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-canvas px-4 py-7 text-center text-xs text-muted">
                  Belum ada topik kustom. Tambahkan topik pertama keluargamu di atas!
                </div>
              ) : (
                <div className="space-y-2">
                  {ownTopics.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-3.5 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                              TONE_BADGE[item.tone] || TONE_BADGE.peach
                            }`}
                          >
                            {item.category}
                          </span>
                          <span className="rounded-full bg-elevated px-2 py-0.5 text-[10px] font-semibold text-muted">
                            {item.admin_status === 'ADOPTED'
                              ? 'Diadopsi Resmi Sakuruma'
                              : item.synced_to_admin
                              ? 'Terkirim ke Admin'
                              : 'Tersimpan di Keluarga'}
                          </span>
                          <span className="text-[10px] text-muted">oleh {item.author_name}</span>
                        </div>
                        <p className="text-xs font-semibold leading-relaxed text-ink">{item.prompt}</p>
                        {item.hint && <p className="text-[11px] text-muted">{item.hint}</p>}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEdit(item)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-elevated"
                        >
                          <MatIcon name="edit" size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-danger/25 bg-danger/10 px-2.5 text-[11px] font-semibold text-danger hover:bg-danger/15"
                        >
                          <MatIcon name="delete" size={14} />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
    </ModalPortal>
  );
}
