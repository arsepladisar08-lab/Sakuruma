import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { EXPERIENCE_LEVELS, LIFE_PHASE_OPTIONS } from '../../lib/journeyStore';
import { buildWhatsAppSyiarUrl } from '../../lib/lifetimeAndSyiar';
import {
  downloadDataUrl,
  renderSyiarAchievementCardDataUrl,
} from '../../lib/syiarCardGenerator';
import { MatIcon } from '../ui/StitchGraphics';

interface SyiarAchievementCardModalProps {
  open: boolean;
  onClose: () => void;
  monthLabel: string;
  txCountThisMonth: number;
  ritualCompleted: boolean;
  initialGratitudeQuote?: string;
}

export function SyiarAchievementCardModal({
  open,
  onClose,
  monthLabel,
  txCountThisMonth,
  ritualCompleted,
  initialGratitudeQuote = '',
}: SyiarAchievementCardModalProps) {
  const { user, journey, showToast } = useApp();
  const [quote, setQuote] = useState(
    initialGratitudeQuote ||
      'Pelan-pelan, tercatat rapi di rumah sendiri—menjaga ketenangan hati dan keberkahan rezeki.'
  );
  const [includeRefCode, setIncludeRefCode] = useState(true);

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
      txCountThisMonth,
      xpPoints: journey?.xp_points || 0,
      ritualCompleted,
      gratitudeQuote: quote,
      referralCode: includeRefCode ? referralCode : null,
    });
    if (!dataUrl) {
      showToast('Browser tidak mendukung pembuatan gambar PNG.', 'error');
      return;
    }
    downloadDataUrl(dataUrl, `sakuruma-syiar-${monthLabel.toLowerCase().replace(/\s+/g, '-')}.png`);
    showToast('Kartu Syiar PNG berhasil diunduh (100% tanpa nominal pribadi).', 'success');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buat Kartu Syiar Tanpa Nominal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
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
              Kartu Pencapaian Tanpa Nominal
            </h3>
            <p className="mt-1 text-xs text-muted">
              Bagikan semangat mencatat rapi ke WhatsApp Status atau Story tanpa menampilkan satu
              pun angka saldo atau gaji.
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

        {/* Live Editorial Preview */}
        <div className="mt-4 rounded-2xl border border-line bg-canvas p-5">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.14em] text-accent">
            <span>SAKURUMA</span>
            <span className="font-medium tracking-normal text-muted">{monthLabel}</span>
          </div>
          <p className="mt-3 text-xl font-bold leading-snug tracking-tight text-ink">
            Alhamdulillah, <span className="text-accent">rezeki tercatat rapi.</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-muted">
            {phaseMeta.title} · Level {levelNum} ({levelMeta.badge})
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line/70 bg-surface p-2.5">
              <div className="text-[9px] font-semibold uppercase text-muted">Catatan</div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-ink">
                {txCountThisMonth}×
              </div>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface p-2.5">
              <div className="text-[9px] font-semibold uppercase text-muted">Progres</div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-ink">
                {journey?.xp_points || 0} XP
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
            &ldquo;{quote}&rdquo;
          </p>

          {includeRefCode && (
            <p className="mt-3 text-[10px] font-semibold text-accent">
              Kode Syiar: {referralCode}
            </p>
          )}
        </div>

        <div className="mt-4 space-y-3">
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
  );
}
