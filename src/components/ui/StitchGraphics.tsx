interface MatIconProps {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
}

export function MatIcon({ name, size = 20, filled = false, className = '' }: MatIconProps) {
  return (
    <span
      className={`material-symbols-outlined shrink-0 ${className}`}
      style={{
        fontSize: `${size}px`,
        ...(filled ? { fontVariationSettings: "'FILL' 1, 'wght' 500, 'GRAD' 0, 'opsz' 24" } : {}),
      }}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

type SectionBadgeTone = 'peach' | 'sage' | 'sky' | 'lavender' | 'butter' | 'blush';

const BADGE_TONE_STYLE: Record<SectionBadgeTone, string> = {
  peach: 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink',
  sage: 'border-pastel-sage-line bg-pastel-sage text-pastel-sage-ink',
  sky: 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink',
  lavender: 'border-pastel-lavender-line bg-pastel-lavender text-pastel-lavender-ink',
  butter: 'border-pastel-butter-line bg-pastel-butter text-pastel-butter-ink',
  blush: 'border-pastel-blush-line bg-pastel-blush text-pastel-blush-ink',
};

/**
 * Layered editorial icon medallion that gives section headers warm tactile depth.
 */
export function SectionHeaderBadge({
  icon,
  tone = 'peach',
  size = 20,
  className = '',
}: {
  icon: string;
  tone?: SectionBadgeTone;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border shadow-xs ${BADGE_TONE_STYLE[tone]} ${className}`}
    >
      <span className="pointer-events-none absolute inset-[3px] rounded-xl border border-current/15" />
      <MatIcon name={icon} size={size} filled />
    </span>
  );
}

export function PocketWalletIllustration({
  width = 108,
  height = 88,
  showCoin = true,
  className = '',
}: {
  width?: number;
  height?: number;
  showCoin?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 108 88"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="8"
        y="20"
        width="84"
        height="58"
        rx="14"
        fill="#6BA368"
        fillOpacity="0.28"
        stroke="#8FBF8C"
        strokeWidth="2"
      />
      <rect x="16" y="12" width="76" height="56" rx="12" fill="#E07A5F" />
      <rect x="58" y="30" width="38" height="20" rx="10" fill="#F4F1DE" />
      <circle cx="68" cy="40" r="4" fill="#2A2420" />
      <circle cx="34" cy="36" r="3" fill="#2A2420" />
      <circle cx="48" cy="36" r="3" fill="#2A2420" />
      <path d="M37 44C39 46.5 43 46.5 45 44" stroke="#2A2420" strokeWidth="2.2" strokeLinecap="round" />
      {showCoin && (
        <>
          <circle cx="84" cy="18" r="10" fill="#F2CC8F" />
          <text x="84" y="22" textAnchor="middle" fontSize="11" fontWeight="700" fill="#2A2420">
            Rp
          </text>
        </>
      )}
    </svg>
  );
}

export function DottedJourneyIllustration({
  width = 96,
  height = 42,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 96 42"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M6 34C26 32 34 10 56 14C72 17 78 24 88 10"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="4 4"
        className="text-accent"
      />
      <circle cx="88" cy="10" r="5" className="fill-accent" />
      <circle cx="6" cy="34" r="3.5" className="fill-accent opacity-80" />
    </svg>
  );
}

/**
 * Editorial SVG: Warm home ledger + roof + coin stamp (Sakuruma identity motif).
 */
export function HomeLedgerIllustration({
  width = 88,
  height = 72,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 88 72"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="10" y="28" width="54" height="36" rx="10" fill="#FBEAE3" stroke="#E07A5F" strokeWidth="2" />
      <path
        d="M6 32L37 9L68 32"
        stroke="#AE421F"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="20" y="39" width="20" height="4" rx="2" fill="#AE421F" fillOpacity="0.65" />
      <rect x="20" y="48" width="28" height="4" rx="2" fill="#5C544D" fillOpacity="0.35" />
      <circle cx="67" cy="48" r="14" fill="#1E6F50" />
      <path d="M62 48.5L65.5 52L73 44.5" stroke="#FAF7F2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Editorial SVG: Savings jar with coins & growing leaf sprout for Goals & Wallets.
 */
export function SavingsJarIllustration({
  width = 80,
  height = 72,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 80 72"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="24" y="14" width="32" height="8" rx="4" fill="#D4623C" />
      <rect x="18" y="22" width="44" height="42" rx="14" fill="#F3EFFA" stroke="#5A4099" strokeWidth="2" />
      <path d="M22 46C30 42 50 50 58 44V52C58 56.4 54.4 60 50 60H30C25.6 60 22 56.4 22 52V46Z" fill="#DDD4F0" />
      <circle cx="34" cy="40" r="6" fill="#F2CC8F" stroke="#8F5700" strokeWidth="1.5" />
      <circle cx="47" cy="44" r="5" fill="#F2CC8F" stroke="#8F5700" strokeWidth="1.5" />
      <path d="M40 14C40 8 46 5 51 6C50 11 45 14 40 14Z" fill="#1E6F50" />
      <path d="M40 14C40 9 35 6 30 7C31 11 35 14 40 14Z" fill="#6BA368" />
    </svg>
  );
}

/**
 * Editorial SVG: Calendar sheet + warm heart ribbon for CalendarHub & CoupleSpace.
 */
export function CoupleCalendarIllustration({
  width = 84,
  height = 72,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 84 72"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="12" y="14" width="56" height="48" rx="12" fill="#FFFDF9" stroke="#E2D9CE" strokeWidth="2" />
      <path d="M12 26C12 19.4 17.4 14 24 14H56C62.6 14 68 19.4 68 26V28H12V26Z" fill="#FBEAE3" />
      <rect x="24" y="9" width="5" height="10" rx="2.5" fill="#AE421F" />
      <rect x="51" y="9" width="5" height="10" rx="2.5" fill="#AE421F" />
      <rect x="21" y="35" width="9" height="8" rx="2.5" fill="#EBF6F0" />
      <rect x="35" y="35" width="9" height="8" rx="2.5" fill="#EDF4FB" />
      <rect x="49" y="35" width="9" height="8" rx="2.5" fill="#FDF6E7" />
      <circle cx="64" cy="52" r="11" fill="#FDECEB" stroke="#B42318" strokeWidth="1.8" />
      <path
        d="M64 56.5C64 56.5 58.5 53.2 58.5 49.8C58.5 48.2 59.8 47 61.3 47C62.4 47 63.4 47.6 64 48.5C64.6 47.6 65.6 47 66.7 47C68.2 47 69.5 48.2 69.5 49.8C69.5 53.2 64 56.5 64 56.5Z"
        fill="#B42318"
      />
    </svg>
  );
}

/**
 * Editorial SVG: Shield + asset care emblem for Maintenance & Storage.
 */
export function AssetCareIllustration({
  width = 84,
  height = 72,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 84 72"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M42 8L68 18V36C68 50.5 56.8 60.8 42 65C27.2 60.8 16 50.5 16 36V18L42 8Z"
        fill="#FDF6E7"
        stroke="#9A5B00"
        strokeWidth="2"
      />
      <circle cx="42" cy="36" r="13" fill="#FFFDF9" stroke="#E2D9CE" strokeWidth="1.5" />
      <path
        d="M36 36.5L40 40.5L48.5 32"
        stroke="#1E6F50"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
