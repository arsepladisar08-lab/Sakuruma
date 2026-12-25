import { useEffect, useState, type ReactNode } from 'react';
import { MatIcon } from '../ui/StitchGraphics';

interface DashboardSecondaryDrawerProps {
  /** Level 1 / pengguna baru otomatis ringkas agar tidak kewalahan saat pertama masuk. */
  defaultExpanded?: boolean;
  /** Ringkasan singkat saat laci sedang diringkas. */
  summaryHint?: string;
  children: ReactNode;
}

const STORAGE_KEY = 'sakuruma_dashboard_secondary_expanded_v1';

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
 * TAHAP 6.1 — Laci modular untuk kartu sekunder dasbor (Misi Perjalanan, Ritual Bulanan & Berkah,
 * dan Wawasan Tenang) agar pengguna baru langsung fokus pada "Uang Aman Hari Ini" & saldo utama
 * tanpa menghapus satu pun fitur lama.
 */
export function DashboardSecondaryDrawer({
  defaultExpanded = false,
  summaryHint = 'Misi perjalanan, ritual syukur bulanan & wawasan tenang',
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
    <section className="rounded-3xl border border-line/80 bg-surface/75 transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-elevated/40 sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pastel-sage/75 text-pastel-sage-ink">
            <MatIcon name="auto_awesome" size={17} />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink sm:text-sm">
              Pendamping &amp; Refleksi Keluarga
            </div>
            <p className="truncate text-[11px] text-muted">{summaryHint}</p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-canvas px-3 py-1 text-[11px] font-semibold text-ink">
          <span>{expanded ? 'Ringkas' : 'Buka'}</span>
          <MatIcon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-line/60 px-3.5 pt-3.5 pb-4 sm:px-5 sm:pb-5">
          {children}
        </div>
      )}
    </section>
  );
}
