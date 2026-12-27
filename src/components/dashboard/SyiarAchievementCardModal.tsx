import { ModalPortal } from '../ui/ModalPortal';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { EXPERIENCE_LEVELS, LIFE_PHASE_OPTIONS } from '../../lib/journeyStore';
import {
  buildWhatsAppSyiarUrl,
  fetchFamilyLicenseAndSyiar,
} from '../../lib/lifetimeAndSyiar';
import {
  computeRealHabitSummary,
  formatFamiliesHelpedSentence,
  type HabitTransactionLike,
} from '../../lib/habitAchievements';
import {
  downloadDataUrl,
  renderSyiarAchievementCardDataUrl,
  sanitizeSyiarQuoteForPrivacy,
  type SyiarPosterRatio,
} from '../../lib/syiarCardGenerator';
import { MatIcon } from '../ui/StitchGraphics';

interface SyiarAchievementCardModalProps {
  open: boolean;
  onClose: () => void;
  monthLabel: string;
  txCountThisMonth: number;
  transactions?: readonly HabitTransactionLike[];
  ritualCompleted: boolean;
  initialGratitudeQuote?: string;
}

export function SyiarAchievementCardModal({
  open,
  onClose,
  monthLabel,
  txCountThisMonth,
  transactions = [],
  ritualCompleted,
  initialGratitudeQuote = '',
}: SyiarAchievementCardModalProps) {
  const { user, journey, showToast } = useApp();
  const [quote, setQuote] = useState(
    initialGratitudeQuote ||
      'Pelan-pelan, tercatat rapi di rumah sendiri—menjaga ketenangan hati dan keberkahan rezeki.'
  );
  const [includeRefCode, setIncludeRefCode] = useState(true);
  const [posterRatio, setPosterRatio] = useState<SyiarPosterRatio>('4:5');
  const [familiesHelped, setFamiliesHelped] = useState<number>(0);

  useEffect(() => {
    if (!open || !user?.family_id) return;
    let alive = true;
    void fetchFamilyLicenseAndSyiar(user.family_id).then((info) => {
      if (alive && info) {
        setFamiliesHelped(Math.max(0, Number(info.total_signups_helped || 0)));
      }
    });
    return () => {
      alive = false;
    };
  }, [open, user?.family_id]);

  const habitSummary = useMemo(
    () => computeRealHabitSummary(transactions, ritualCompleted),
    [transactions, ritualCompleted]
  );

  const effectiveTxCount =
    transactions.length > 0 ? habitSummary.txCountThisMonth : txCountThisMonth;

  const phaseMeta = useMemo(
    () =>
      LIFE_PHASE_OPTIONS.find((p) => p.id === (journey?.life_phase || 'NEWLYWED')) ||
      LIFE_PHASE_OPTIONS[1],
    [journey?.life_phase]
  );
  const levelNum = journey?.current_level || 1;
  const levelMeta = useMemo(
    () => EXPERIENCE_LEVELS.find((l) => l.level === levelNum) || EXPERIENCE_LEVELS[0],
    [levelNum]
  );

  const referralCode = user?.invite_code ? `SYIAR-${user.invite_code}` : 'SYIAR-SAKURUMA';

  if (!open) return null;

  const handleDownloadPng = () => {
    const dataUrl = renderSyiarAchievementCardDataUrl({
      monthLabel,
      phaseTitle: phaseMeta.title,
      levelNumber: levelNum,
      levelBadge: levelMeta.badge,
      txCountThisMonth: effectiveTxCount,
      activeDaysThisMonth: habitSummary.activeDaysThisMonth,
      longestStreakDays: habitSummary.longestStreakDays,
      xpPoints: journey?.xp_points || 0,
      ritualCompleted,
      gratitudeQuote: sanitizeSyiarQuoteForPrivacy(quote),
      referralCode: includeRefCode ? referralCode : null,
      familiesHelpedCount: familiesHelped,
      aspectRatio: posterRatio,
    });
    if (!dataUrl) {
      showToast('Browser tidak mendukung pembuatan gambar PNG.', 'error');
      return;
    }
    downloadDataUrl(dataUrl, `sakuruma-syiar-${monthLabel.toLowerCase().replace(/\s+/g, '-')}.png`);
    showToast('Kartu Kebiasaan PNG berhasil diunduh (100% tanpa angka Rupiah).', 'success');
  };

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buat Kartu Pencapaian Kebiasaan Tanpa Rupiah"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/55 p-4 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              Syiar &amp; Jariyah · Privasi Aman
            </p>
            <h3 className="mt-0.5 text-lg font-bold tracking-tight text-ink">
              Kartu Kebiasaan Tanpa Rupiah
            </h3>
            <p className="mt-1 text-xs text-muted">
              Dihitung dari catatan nyatamu bulan ini — aman dibagikan tanpa menampilkan satu pun angka saldo, pemasukan, atau Rupiah.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="close" size={18} />
          </button>
        </div>

        {/* Live Editorial Preview (Strict Zero-Rupiah Real Habit Card) */}
        <div
          data-testid="habit-achievement-card-preview"
          className="mt-4 rounded-2xl border border-line bg-canvas p-5"
        >
          <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.14em] text-accent">
            <span>SAKURUMA</span>
            <span className="font-medium tracking-normal text-muted">{monthLabel}</span>
          </div>
          <p className="mt-3 text-xl font-bold leading-snug tracking-tight text-ink">
            Alhamdulillah, <span className="text-accent">rezeki tercatat rapi.</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-muted">
            {phaseMeta.title} · {habitSummary.habitStatusLabel} · Lv.{levelNum} ({levelMeta.badge})
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line/70 bg-surface p-2.5">
              <div className="text-[9px] font-semibold uppercase text-muted">Hari Aktif</div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-ink">
                {habitSummary.activeDaysThisMonth} hr
              </div>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface p-2.5">
              <div className="text-[9px] font-semibold uppercase text-muted">
                {habitSummary.longestStreakDays >= 2 ? 'Beruntun' : 'Catatan'}
              </div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-ink">
                {habitSummary.longestStreakDays >= 2
                  ? `${habitSummary.longestStreakDays} hr`
                  : `${effectiveTxCount}×`}
              </div>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface p-2.5">
              <div className="text-[9px] font-semibold uppercase text-muted">Ritual</div>
              <div className="mt-0.5 text-sm font-bold text-income">
                {ritualCompleted ? 'Selesai' : 'Berjalan'}
              </div>
            </div>
          </div>

          <p className="mt-4 border-l-2 border-accent pl-3 text-xs italic leading-relaxed text-ink/90">
            &ldquo;{sanitizeSyiarQuoteForPrivacy(quote)}&rdquo;
          </p>

          <p
            data-testid="syiar-modal-families-helped"
            className="mt-3 rounded-xl bg-pastel-sage/55 px-2.5 py-1.5 text-[11px] font-semibold text-pastel-sage-ink"
          >
            {formatFamiliesHelpedSentence(familiesHelped)}
          </p>

          {includeRefCode && (
            <p className="mt-2.5 text-[10px] font-semibold text-accent">
              Kode Syiar: {referralCode}
            </p>
          )}
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pastel-sage-line bg-pastel-sage/35 px-3 py-2 text-[11px] text-pastel-sage-ink">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <MatIcon name="shield" size={14} />
              <span>Privasi bawaan: angka Rupiah otomatis disamarkan</span>
            </span>
            <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5 text-[10px]">
              <button
                type="button"
                aria-pressed={posterRatio === '4:5'}
                onClick={() => setPosterRatio('4:5')}
                className={`rounded-full px-2 py-0.5 font-bold ${
                  posterRatio === '4:5' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
                }`}
              >
                4:5 Feed
              </button>
              <button
                type="button"
                aria-pressed={posterRatio === '9:16'}
                onClick={() => setPosterRatio('9:16')}
                className={`rounded-full px-2 py-0.5 font-bold ${
                  posterRatio === '9:16' ? 'bg-accent text-accent-on' : 'text-muted hover:text-ink'
                }`}
              >
                9:16 Story
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-muted">
            <span>Kutipan syukur di kartu (opsional)</span>
            <textarea
              rows={2}
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-accent"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={includeRefCode}
              onChange={(e) => setIncludeRefCode(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Sertakan kode Syiar ({referralCode}) di bagian bawah kartu</span>
          </label>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="tactile inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
          >
            <MatIcon name="download" size={17} />
            <span>Unduh Kartu PNG</span>
          </button>
          <a
            href={buildWhatsAppSyiarUrl(referralCode, user?.display_name)}
            target="_blank"
            rel="noopener noreferrer"
            className="tactile inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink hover:bg-elevated"
          >
            <MatIcon name="share" size={16} />
            <span>Bagikan via WA</span>
          </a>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
