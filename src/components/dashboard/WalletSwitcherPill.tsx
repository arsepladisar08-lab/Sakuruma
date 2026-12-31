import { useEffect, useRef, useState } from 'react';
import type { WalletRecord } from '../../types/contract';
import { getWalletVisibilityMeta } from '../../lib/walletVisibility';
import { formatCompactIdr } from '../../lib/stitchHelpers';
import { MatIcon } from '../ui/StitchGraphics';

export interface WalletSwitcherPillProps {
  wallets: WalletRecord[];
  selectedWalletId: string | 'ALL';
  onSelectWallet: (walletId: string | 'ALL') => void;
  maskAmounts?: boolean;
  isSinglePhase?: boolean;
  onManageWallets?: () => void;
}

export function WalletSwitcherPill({
  wallets,
  selectedWalletId,
  onSelectWallet,
  maskAmounts = false,
  isSinglePhase = false,
  onManageWallets,
}: WalletSwitcherPillProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const activeWallets = wallets.filter((w) => w.status !== 'ARCHIVED');
  const selectedWallet =
    selectedWalletId === 'ALL'
      ? null
      : activeWallets.find((w) => w.wallet_id === selectedWalletId) || null;

  const totalBalance = activeWallets.reduce((sum, w) => sum + w.current_balance, 0);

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

  const activeLabel = selectedWallet ? selectedWallet.name : 'Semua Dompet';
  const activeMeta = selectedWallet ? getWalletVisibilityMeta(selectedWallet.visibility) : null;

  return (
    <div ref={rootRef} className="relative inline-flex" data-testid="wallet-switcher-pill">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Pilih dompet aktif untuk filter ringkasan dan riwayat"
        className="tactile inline-flex min-h-[38px] max-w-[260px] items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink shadow-[var(--shadow-card)] transition-colors hover:border-accent/45 hover:bg-elevated/60"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <MatIcon name="account_balance_wallet" size={14} />
        </span>
        <span className="truncate">{activeLabel}</span>
        {selectedWallet && !isSinglePhase && activeMeta && (
          <span className="hidden rounded-full bg-elevated px-2 py-0.5 text-[10px] font-semibold text-muted sm:inline-flex">
            {activeMeta.badgeLabel}
          </span>
        )}
        {selectedWallet?.is_read_only && (
          <MatIcon name="visibility" size={13} className="shrink-0 text-muted" />
        )}
        <MatIcon
          name={open ? 'expand_less' : 'expand_more'}
          size={17}
          className="shrink-0 text-muted"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Daftar dompet"
          className="absolute left-0 top-[calc(100%+8px)] z-40 w-[290px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl"
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedWalletId === 'ALL'}
            onClick={() => {
              onSelectWallet('ALL');
              setOpen(false);
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
              selectedWalletId === 'ALL'
                ? 'bg-accent-soft text-accent'
                : 'text-ink hover:bg-elevated/70'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-accent shadow-xs">
                <MatIcon name="all_inclusive" size={15} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold">Semua Dompet</div>
                <div className="text-[10px] text-muted">{activeWallets.length} dompet aktif</div>
              </div>
            </div>
            <span className="shrink-0 text-xs font-bold tabular-nums">
              {maskAmounts ? 'Rp ••••' : formatCompactIdr(totalBalance)}
            </span>
          </button>

          {activeWallets.length > 0 && (
            <div className="my-1 border-t border-line/70" />
          )}

          <div className="max-h-[240px] overflow-y-auto">
            {activeWallets.map((w) => {
              const isSelected = selectedWalletId === w.wallet_id;
              const visMeta = getWalletVisibilityMeta(w.visibility);
              return (
                <button
                  key={w.wallet_id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectWallet(w.wallet_id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                    isSelected ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-elevated/70'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-elevated text-ink">
                      <MatIcon name={visMeta.icon} size={14} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold">{w.name}</span>
                        {w.is_read_only && (
                          <span className="rounded bg-elevated px-1.5 py-0.2 text-[9px] font-semibold text-muted">
                            Lihat saja
                          </span>
                        )}
                      </div>
                      {!isSinglePhase && (
                        <div className="text-[10px] text-muted">{visMeta.badgeLabel}</div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold tabular-nums">
                    {maskAmounts ? 'Rp ••••' : formatCompactIdr(w.current_balance)}
                  </span>
                </button>
              );
            })}
          </div>

          {onManageWallets && (
            <>
              <div className="my-1 border-t border-line/70" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onManageWallets();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-accent hover:bg-accent-soft/60"
              >
                <MatIcon name="tune" size={15} />
                <span>Kelola Dompet</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
