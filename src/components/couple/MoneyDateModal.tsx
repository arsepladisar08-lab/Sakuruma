import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatMonthLabel } from '../../lib/format';
import {
  MONEY_DATE_STEPS,
  buildCalmMoneyDateSummary,
  type MoneyDateStepId,
} from '../../lib/moneyDate';
import { loadMonthlyRitualNote, saveMonthlyRitualNote } from '../../lib/monthlyRitual';
import {
  DEFAULT_BERDUA_MILESTONES,
  backupBerduaPhotoToDrive,
  compressImageToDataUrl,
  fetchBerduaScrapbookFromCloud,
  saveBerduaScrapbookToCloud,
  type BerduaScrapbookState,
} from '../../lib/berduaScrapbookSync';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';

interface MoneyDateModalProps {
  open: boolean;
  monthIncomeIdr: number;
  monthExpenseIdr: number;
  totalLiquidBalanceIdr: number;
  onClose: () => void;
}

/**
 * TAHAP 10.3 — Money Date 4 Langkah:
 * 1. Syukur
 * 2. Ringkasan tanpa menuding
 * 3. Sesuaikan RAB
 * 4. 1 Foto kenangan (tersimpan di galeri Berdua / Drive sesuai mode penyimpanan)
 */
export function MoneyDateModal({
  open,
  monthIncomeIdr,
  monthExpenseIdr,
  totalLiquidBalanceIdr,
  onClose,
}: MoneyDateModalProps) {
  const { user, monthKey, setActiveTab, showToast } = useApp();
  const [stepIdx, setStepIdx] = useState(0);
  const [gratitude, setGratitude] = useState('');
  const [rabAdjustment, setRabAdjustment] = useState('');
  const [nextFocus, setNextFocus] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const familyId = user?.family_id || 'local';
  const userId = user?.user_id || '';
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);
  const summary = useMemo(
    () =>
      buildCalmMoneyDateSummary({
        monthIncomeIdr,
        monthExpenseIdr,
        totalLiquidBalanceIdr,
      }),
    [monthIncomeIdr, monthExpenseIdr, totalLiquidBalanceIdr]
  );

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    let active = true;
    void loadMonthlyRitualNote(familyId, monthKey, user?.storage_mode).then((note) => {
      if (!active || !note) return;
      setGratitude(note.gratitude_note || '');
      setRabAdjustment(note.adjustment_note || '');
      setNextFocus(note.next_focus_note || '');
    });
    return () => {
      active = false;
    };
  }, [open, familyId, monthKey, user?.storage_mode]);

  if (!open) return null;

  const currentStep = MONEY_DATE_STEPS[stepIdx] || MONEY_DATE_STEPS[0];
  const stepId: MoneyDateStepId = currentStep.id;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.76);
      setPhotoDataUrl(compressed);
      if (!photoCaption.trim()) {
        setPhotoCaption(`Money Date ${monthLabel}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Belum bisa membaca foto tersebut.', 'error');
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await saveMonthlyRitualNote(
        familyId,
        userId,
        {
          month_key: monthKey,
          gratitude_note: gratitude.trim(),
          adjustment_note: rabAdjustment.trim(),
          next_focus_note: nextFocus.trim() || `Money Date ${monthLabel} selesai dengan tenang`,
        },
        user?.storage_mode
      );

      if (photoDataUrl) {
        const cleanCaption = photoCaption.trim() || `Money Date ${monthLabel}`;
        const driveRes =
          user?.storage_mode === 'BYO_OAUTH_DRIVE'
            ? await backupBerduaPhotoToDrive(`money_date_${monthKey}.jpg`, photoDataUrl)
            : { uploaded: false, driveUrl: null };

        const existing = await fetchBerduaScrapbookFromCloud(familyId, user?.storage_mode);
        const nextGalleryItem = {
          id: `md_${monthKey}_${Date.now()}`,
          caption: cleanCaption,
          dateLabel: monthLabel,
          photoDataUrl,
          driveUrl: driveRes.driveUrl,
          createdAt: new Date().toISOString(),
        };

        const mergedState: BerduaScrapbookState = {
          coupleNames: existing?.coupleNames || user?.family_name || 'Suami & Istri',
          polaroidCaption: existing?.polaroidCaption || cleanCaption,
          polaroidPhoto: existing?.polaroidPhoto || photoDataUrl,
          polaroidDriveUrl: existing?.polaroidDriveUrl || driveRes.driveUrl || null,
          dateNight: existing?.dateNight || null,
          milestones: existing?.milestones || DEFAULT_BERDUA_MILESTONES,
          gratitudeNotes: gratitude.trim()
            ? [
                {
                  id: `md_gr_${Date.now()}`,
                  text: `[Money Date ${monthLabel}] ${gratitude.trim()}`,
                  createdAt: new Date().toISOString(),
                },
                ...(existing?.gratitudeNotes || []),
              ].slice(0, 30)
            : existing?.gratitudeNotes || [],
          gallery: [nextGalleryItem, ...(existing?.gallery || [])].slice(0, 24),
          updatedAt: new Date().toISOString(),
        };

        await saveBerduaScrapbookToCloud(familyId, userId, mergedState, user?.storage_mode);
      }

      showToast(
        photoDataUrl
          ? `Money Date ${monthLabel} & 1 foto kenangan berhasil disimpan.`
          : `Catatan Money Date ${monthLabel} berhasil disimpan dengan tenang.`,
        'success'
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="money-date-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Money Date · {monthLabel}
            </p>
            <h3 id="money-date-title" className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              Langkah {currentStep.stepNumber}/4: {currentStep.title}
            </h3>
            <p className="mt-0.5 text-xs text-muted">{currentStep.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Money Date"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="mt-4 grid grid-cols-4 gap-1.5">
          {MONEY_DATE_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              className={`rounded-xl border px-2 py-1.5 text-left transition-colors ${
                idx === stepIdx
                  ? 'border-accent bg-accent-soft/50 text-accent'
                  : idx < stepIdx
                  ? 'border-pastel-sage-line bg-pastel-sage/45 text-pastel-sage-ink'
                  : 'border-line bg-canvas text-muted'
              }`}
            >
              <div className="text-[10px] font-bold">0{s.stepNumber}</div>
              <div className="truncate text-[10px] font-semibold">{s.title}</div>
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="mt-5">
          {stepId === 'syukur' && (
            <div className="space-y-2.5">
              <label htmlFor="md-gratitude" className="text-xs font-semibold text-ink">
                Apa satu hal yang paling kalian syukuri bulan ini?
              </label>
              <textarea
                id="md-gratitude"
                rows={4}
                value={gratitude}
                onChange={(e) => setGratitude(e.target.value)}
                placeholder="Contoh: Alhamdulillah tagihan bulanan lunas tepat waktu dan masih sempat jajan es krim sore bersama."
                className="w-full rounded-2xl border border-line bg-canvas px-3.5 py-3 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
              />
            </div>
          )}

          {stepId === 'ringkasan' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-pastel-sage-line bg-pastel-sage/40 p-3">
                  <div className="text-[11px] font-medium text-pastel-sage-ink">Pemasukan</div>
                  <MoneyText amount={monthIncomeIdr} className="mt-1 text-base font-bold text-ink" />
                </div>
                <div className="rounded-2xl border border-pastel-butter-line bg-pastel-butter/50 p-3">
                  <div className="text-[11px] font-medium text-pastel-butter-ink">Pengeluaran</div>
                  <MoneyText amount={monthExpenseIdr} className="mt-1 text-base font-bold text-ink" />
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-canvas p-4">
                <div className="text-xs font-bold text-ink">{summary.headline}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {summary.gentleReflection}
                </p>
              </div>
            </div>
          )}

          {stepId === 'rab' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="md-rab" className="text-xs font-semibold text-ink">
                  Pos RAB apa yang ingin disesuaikan untuk bulan depan?
                </label>
                <textarea
                  id="md-rab"
                  rows={3}
                  value={rabAdjustment}
                  onChange={(e) => setRabAdjustment(e.target.value)}
                  placeholder="Contoh: Tambah sedikit pos belanja dapur & sisihkan dana servis motor 150rb/bulan."
                  className="w-full rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="md-focus" className="text-xs font-semibold text-ink">
                  Satu fokus tenang bulan depan (opsional)
                </label>
                <input
                  id="md-focus"
                  type="text"
                  value={nextFocus}
                  onChange={(e) => setNextFocus(e.target.value)}
                  placeholder="Contoh: Masak di rumah 4 hari/minggu"
                  className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  setActiveTab('budgets');
                }}
                className="tactile inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent/40"
              >
                <MatIcon name="tune" size={15} className="text-accent" />
                <span>Buka Halaman Anggaran &amp; RAB</span>
              </button>
            </div>
          )}

          {stepId === 'foto' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoSelect(e)}
                className="hidden"
              />

              {photoDataUrl ? (
                <div className="overflow-hidden rounded-2xl border border-line bg-canvas">
                  <img
                    src={photoDataUrl}
                    alt="Foto Money Date"
                    className="max-h-52 w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 p-3">
                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder={`Money Date ${monthLabel}`}
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                    >
                      Ganti
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="tactile flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-canvas/70 px-4 py-8 text-center hover:border-accent/50"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pastel-blush text-pastel-blush-ink">
                    <MatIcon name="add_a_photo" size={22} />
                  </span>
                  <div className="text-xs font-bold text-ink">Pilih 1 Foto Money Date (Opsional)</div>
                  <p className="max-w-xs text-[11px] text-muted">
                    Foto dikompresi otomatis &amp; masuk ke Galeri Berdua (serta dicadangkan ke Google
                    Drive bila mode Sheets aktif).
                  </p>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Navigation Footer */}
        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (stepIdx > 0 ? setStepIdx((i) => i - 1) : onClose())}
            className="h-10 rounded-full px-4 text-xs font-semibold text-muted hover:text-ink"
          >
            {stepIdx > 0 ? 'Kembali' : 'Tutup'}
          </button>

          {stepIdx < MONEY_DATE_STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(MONEY_DATE_STEPS.length - 1, i + 1))}
              className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-on"
            >
              <span>Lanjut</span>
              <MatIcon name="arrow_forward" size={16} />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-income px-5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <MatIcon name="check" size={16} />
              <span>{saving ? 'Menyimpan...' : 'Selesaikan Money Date'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
