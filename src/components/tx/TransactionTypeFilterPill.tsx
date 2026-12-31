import { useEffect, useRef, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';

export interface TransactionTypeFilterOption {
  id: string;
  label: string;
  icon: string;
  group: 'type' | 'category' | 'tag';
  toneClass?: string;
}

export interface TransactionTypeFilterPillProps {
  options: TransactionTypeFilterOption[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export function TransactionTypeFilterPill({
  options,
  selectedId,
  onSelect,
}: TransactionTypeFilterPillProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = options.find((o) => o.id === selectedId) || options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const typeOptions = options.filter((o) => o.group === 'type');
  const categoryOptions = options.filter((o) => o.group === 'category');
  const tagOptions = options.filter((o) => o.group === 'tag');

  return (
    <div ref={rootRef} className="relative inline-flex" data-testid="tx-type-filter-pill">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Pilih jenis atau kategori transaksi"
        className="tactile inline-flex min-h-[38px] max-w-[240px] items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink shadow-[var(--shadow-card)] transition-colors hover:border-accent/45 hover:bg-elevated/60"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <MatIcon name={selectedOption?.icon || 'tune'} size={14} />
        </span>
        <span className="truncate">{selectedOption?.label || 'Semua Jenis'}</span>
        <MatIcon
          name={open ? 'expand_less' : 'expand_more'}
          size={17}
          className="shrink-0 text-muted"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Pilihan jenis transaksi"
          className="absolute left-0 top-[calc(100%+8px)] z-40 w-[270px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl"
        >
          <div className="max-h-[300px] overflow-y-auto">
            {typeOptions.length > 0 && (
              <div className="mb-1">
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                  Jenis Transaksi
                </div>
                {typeOptions.map((opt) => {
                  const active = selectedId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onSelect(opt.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-elevated/70'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <MatIcon name={opt.icon} size={16} className={active ? 'text-accent' : opt.toneClass || 'text-muted'} />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {active && <MatIcon name="check" size={16} className="shrink-0 text-accent" />}
                    </button>
                  );
                })}
              </div>
            )}

            {categoryOptions.length > 0 && (
              <>
                <div className="my-1 border-t border-line/70" />
                <div className="mb-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Kategori Cepat
                  </div>
                  {categoryOptions.map((opt) => {
                    const active = selectedId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onSelect(opt.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-elevated/70'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <MatIcon name={opt.icon} size={16} className={active ? 'text-accent' : opt.toneClass || 'text-muted'} />
                          <span className="truncate">{opt.label}</span>
                        </span>
                        {active && <MatIcon name="check" size={16} className="shrink-0 text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {tagOptions.length > 0 && (
              <>
                <div className="my-1 border-t border-line/70" />
                <div>
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Label Struk
                  </div>
                  {tagOptions.map((opt) => {
                    const active = selectedId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onSelect(opt.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-elevated/70'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <MatIcon name={opt.icon} size={16} className={active ? 'text-accent' : opt.toneClass || 'text-accent'} />
                          <span className="truncate">{opt.label}</span>
                        </span>
                        {active && <MatIcon name="check" size={16} className="shrink-0 text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
