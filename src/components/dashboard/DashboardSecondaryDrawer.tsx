import { useEffect, useState, type ReactNode } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import { CalmLanternSpot } from './EditorialSpotIcons';

interface DashboardSecondaryDrawerProps {
  /** Default terlipat (false) di semua level agar dasbor harian tetap lega & fokus. */
  defaultExpanded?: boolean;
  /** Ringkasan singkat saat laci sedang diringkas. */
  summaryHint?: string;
  /** Judul opsional yang dapat disesuaikan dengan fase hidup (lajang vs keluarga). */
  title?: string;
  children: ReactNode;
}

const STORAGE_KEY = 'sakuruma_dashboard_secondary_expanded_v2';

function readSavedPreference(defaultExpanded: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    // ignore storage errors
  }
  return defaultExpanded;
}

/**
 * TAHAP 6.1 & v3.1.13 — Laci modular on-demand Pendamping & Refleksi Keluarga
 * dengan estetika Warm Sanctuary penuh warna semantik (Misi Petualangan, Ritual Bulanan,
 * Wawasan Tenang, & Dukungan Sukarela).
 */
export function DashboardSecondaryDrawer({
  defaultExpanded = false,
  summaryHint = 'Misi petualangan, ritual syukur bulanan & wawasan tenang',
  title = 'Pendamping & Refleksi',
  children,
}: DashboardSecondaryDrawerProps) {
  const [expanded, setExpanded] = useState<boolean>(() => readSavedPreference(defaultExpanded));

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, expanded ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [expanded]);

  return (
    <section className="overflow-hidden rounded-3xl border border-line/85 bg-surface/95 shadow-[var(--shadow-card)] transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="relative flex w-full items-center justify-between gap-3 overflow-hidden bg-gradient-to-r from-pastel-peach/35 via-surface to-pastel-sage/30 px-4 py-4 text-left transition-colors hover:brightness-[0.99] sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-pastel-peach-line/70 bg-surface shadow-xs">
            <CalmLanternSpot className="h-8 w-8 shrink-0" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-extrabold tracking-tight text-ink sm:text-base">
                {title}
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-pastel-butter/90 px-2 py-0.5 text-[10px] font-extrabold text-pastel-butter-ink sm:inline-flex">
                <MatIcon name="swords" size={11} />
                <span>Misi</span>
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-pastel-blush/90 px-2 py-0.5 text-[10px] font-extrabold text-pastel-blush-ink sm:inline-flex">
                <MatIcon name="favorite" size={11} />
                <span>Ritual</span>
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-pastel-sage/90 px-2 py-0.5 text-[10px] font-extrabold text-pastel-sage-ink sm:inline-flex">
                <MatIcon name="auto_awesome" size={11} />
                <span>Wawasan</span>
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-medium text-muted">{summaryHint}</p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[11px] font-bold text-ink shadow-xs">
          <span>{expanded ? 'Ringkas' : 'Buka'}</span>
          <MatIcon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-line/70 bg-canvas/45 px-3.5 pt-4 pb-5 sm:px-5">
          {children}
        </div>
      )}
    </section>
  );
}
