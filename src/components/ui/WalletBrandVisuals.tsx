import React from 'react';
import type { OwnershipType } from '../../types/contract';
import { resolveWalletBrand, type WalletBrandTheme } from '../../lib/walletBrands';
import { MatIcon } from './StitchGraphics';

interface WalletBrandBadgeProps {
  name: string;
  ownershipType?: OwnershipType;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

function BrandGlyph({ brand, compact = false }: { brand: WalletBrandTheme; compact?: boolean }) {
  if (brand.kind === 'cash') {
    return <MatIcon name="payments" size={compact ? 14 : 18} />;
  }
  if (brand.kind === 'savings') {
    return <MatIcon name="shield" size={compact ? 14 : 18} />;
  }
  if (brand.kind === 'credit') {
    return <MatIcon name="credit_card" size={compact ? 14 : 18} />;
  }

  const label = brand.shortMark.length > 5 ? brand.shortMark.slice(0, 4) : brand.shortMark;
  return (
    <span
      className={`font-extrabold leading-none tracking-tight ${
        compact ? 'text-[9px]' : label.length >= 4 ? 'text-[10px]' : 'text-[11px]'
      }`}
    >
      {label}
    </span>
  );
}

/**
 * Badge mini beridentitas Bank / E-Wallet yang langsung dikenali di grid dompet,
 * TransactionDrawer, TransactionsPage, dan InboxDraftsPage.
 */
export function WalletBrandBadge({
  name,
  ownershipType = 'SHARED',
  size = 'md',
  showLabel = false,
  className = '',
}: WalletBrandBadgeProps) {
  const brand = resolveWalletBrand(name, ownershipType);

  const boxSize =
    size === 'xs'
      ? 'h-5 min-w-[26px] px-1.5 rounded-md'
      : size === 'sm'
      ? 'h-7 min-w-[34px] px-1.5 rounded-lg'
      : 'h-10 min-w-[44px] px-2 rounded-xl';

  if (showLabel) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-surface py-0.5 pl-1 pr-2.5 text-[11px] font-semibold text-ink shadow-2xs ${className}`}
      >
        <span
          style={{ backgroundColor: brand.badgeBg, color: brand.badgeText }}
          className="inline-flex h-5 min-w-[26px] items-center justify-center rounded-full px-1.5"
        >
          <BrandGlyph brand={brand} compact />
        </span>
        <span className="max-w-[120px] truncate">{name}</span>
      </span>
    );
  }

  return (
    <span
      title={`${brand.label} · ${brand.subtitle}`}
      style={{
        backgroundColor: brand.badgeBg,
        color: brand.badgeText,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
      }}
      className={`inline-flex shrink-0 items-center justify-center shadow-xs ${boxSize} ${className}`}
    >
      <BrandGlyph brand={brand} compact={size === 'xs'} />
    </span>
  );
}

/**
 * Ikon Chip EMV metalik halus untuk kartu Bank & Kartu Kredit.
 */
function EmvChipSvg({ accentColor }: { accentColor: string }) {
  return (
    <svg
      width="34"
      height="25"
      viewBox="0 0 34 25"
      fill="none"
      aria-hidden="true"
      className="shrink-0 opacity-95"
    >
      <rect
        x="0.75"
        y="0.75"
        width="32.5"
        height="23.5"
        rx="4.5"
        fill="url(#emvGold)"
        stroke={accentColor}
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <path d="M11 1V24M23 1V24M1 9H11M23 9H33M1 16H11M23 16H33" stroke="#5C4414" strokeOpacity="0.48" strokeWidth="1" />
      <defs>
        <linearGradient id="emvGold" x1="0" y1="0" x2="34" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F8E3A3" />
          <stop offset="0.5" stopColor="#D9B15F" />
          <stop offset="1" stopColor="#F5DA8B" />
        </linearGradient>
      </defs>
    </svg>
  );
}

interface WalletBrandCardProps {
  name: string;
  ownershipType: OwnershipType;
  balanceNode: React.ReactNode;
  subtitleRight?: string;
  cardIndexLabel?: string;
  footer?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

/**
 * Kartu Dompet realistis bergaya kartu fisik ATM / digital e-wallet pass.
 * Otomatis menyesuaikan warna, pola latar, chip EMV, atau badge QRIS dari nama dompet.
 */
export function WalletBrandCard({
  name,
  ownershipType,
  balanceNode,
  subtitleRight,
  cardIndexLabel,
  footer,
  compact = false,
  className = '',
}: WalletBrandCardProps) {
  const brand = resolveWalletBrand(name, ownershipType);
  const isBankOrCredit = brand.kind === 'bank' || brand.kind === 'credit';
  const isEwallet = brand.kind === 'ewallet';
  const isShared = ownershipType === 'SHARED';

  return (
    <article
      style={{
        background: brand.cardGradient,
        color: brand.cardText,
      }}
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[22px] ${
        compact ? 'min-h-[152px] gap-3 p-4' : 'min-h-[252px] gap-4 p-5 pt-6 sm:p-6'
      } ${className}`}
    >
      {/* Decorative Geometric Mesh & Ambient Glow */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 220"
        fill="none"
        className="pointer-events-none absolute -right-10 -top-10 h-56 w-72 opacity-20"
      >
        <circle cx="260" cy="70" r="110" stroke={brand.accentColor} strokeWidth="28" strokeOpacity="0.45" />
        <circle cx="260" cy="70" r="64" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.5" />
        <path
          d="M20 180C90 120 175 190 250 125C295 85 325 90 360 75"
          stroke={brand.accentColor}
          strokeWidth="2"
          strokeOpacity="0.65"
        />
      </svg>

      {/* Top Row: Scope Pill + Authentic Brand Wordmark */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
            <MatIcon name={isShared ? 'group' : 'person'} size={13} />
            <span>{isShared ? 'Bersama' : 'Pribadi'}</span>
            {cardIndexLabel && <span className="opacity-80 tabular-nums">· {cardIndexLabel}</span>}
          </span>
          {isEwallet && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white/95">
              <MatIcon name="qr_code_2" size={12} />
              <span>QRIS</span>
            </span>
          )}
        </div>

        <div className="flex flex-col items-end text-right">
          <span className="text-base font-black tracking-tight text-white drop-shadow-xs sm:text-lg">
            {brand.shortMark}
          </span>
          <span style={{ color: brand.cardMutedText }} className="text-[10px] font-medium">
            {subtitleRight || brand.subtitle}
          </span>
        </div>
      </div>

      {/* Middle Row: EMV Chip / Icon + Wallet Name & Balance */}
      <div className="relative z-10 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          {isBankOrCredit ? (
            <div className="flex items-center gap-2">
              <EmvChipSvg accentColor={brand.accentColor} />
              <MatIcon name="contactless" size={20} className="text-white/75" />
            </div>
          ) : (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/18 text-white backdrop-blur-sm">
              <MatIcon
                name={
                  brand.kind === 'cash'
                    ? 'payments'
                    : brand.kind === 'savings'
                    ? 'shield'
                    : 'account_balance_wallet'
                }
                size={20}
              />
            </span>
          )}
          <span
            style={{ color: brand.cardMutedText }}
            className="font-mono text-[11px] tracking-[0.18em]"
          >
            {isBankOrCredit ? '••••  ••••  SAKURA' : isEwallet ? 'DOMPET DIGITAL' : 'KAS AKTIF'}
          </span>
        </div>

        <div className="flex flex-col gap-0.5 pt-0.5">
          <h2
            style={{ color: brand.cardMutedText }}
            className="truncate text-xs font-semibold uppercase tracking-wider sm:text-sm"
          >
            {name}
          </h2>
          <div
            className={`font-bold tracking-tight text-white tabular-nums ${
              compact ? 'text-2xl leading-8' : 'text-[28px] leading-[36px] sm:text-[36px] sm:leading-[42px]'
            }`}
          >
            {balanceNode}
          </div>
        </div>
      </div>

      {/* Footer Slot (Edit / Transfer / Deck Controls) */}
      {footer && (
        <div
          className="relative z-10 flex items-center justify-between gap-2 border-t border-white/20 pt-3"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {footer}
        </div>
      )}
    </article>
  );
}
