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
