interface SakurumaLogoProps {
  className?: string;
}

/** Exact inline SVG extracted 1:1 from Stitch Sakuruma export */
export function SakurumaLogo({ className = 'w-5 h-5' }: SakurumaLogoProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 10.5L12 3.5L21 10.5V19.5C21 20.3284 20.3284 21 19.5 21H4.5C3.67157 21 3 20.3284 3 19.5V10.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect
        x="7"
        y="11"
        width="10"
        height="6.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="14.5" cy="14.25" r="1" fill="currentColor" />
    </svg>
  );
}
