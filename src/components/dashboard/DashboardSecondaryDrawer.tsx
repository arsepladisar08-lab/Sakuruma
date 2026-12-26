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
 * TAHAP 6.1 & v3.1.8 — Laci modular on-demand untuk kartu refleksi dasbor (Misi Perjalanan,
 * Ritual Bulanan & Berkah, dan Wawasan Tenang) yang selalu terlipat secara bawaan di Lapis 3
 * agar halaman utama langsung lega pada Uang Aman Hari Ini & fokus harian.
 */
export function DashboardSecondaryDrawer({
  defaultExpanded = false,
  summaryHint = 'Misi perjalanan, ritual syukur bulanan & wawasan tenang',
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
    <section className="overflow-hidden rounded-3xl border border-line/80 bg-surface/90 shadow-[var(--shadow-card)] transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-elevated/45 sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <CalmLanternSpot className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <div className="font-serif text-[15px] font-medium tracking-tight text-ink sm:text-base">
              {title}
            </div>
            <p className="truncate text-[11px] text-muted">{summaryHint}</p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-canvas px-3 py-1.5 text-[11px] font-semibold text-ink">
          <span>{expanded ? 'Ringkas' : 'Buka'}</span>
          <MatIcon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-line/60 px-3.5 pt-4 pb-4 sm:px-5 sm:pb-5">
          {children}
        </div>
      )}
    </section>
  );
}
