import type { ReactElement } from 'react';

/**
 * Ilustrasi spot editorial bergaya Warm Editorial Sanctuary
 * untuk laci refleksi, empty state, dan indikator privasi.
 */
export function CalmLanternSpot({ className = 'h-9 w-9' }: { className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#EBF6F0" />
      <path d="M24 9V13" stroke="#1E6F50" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 16C18 14.3431 20.6863 13 24 13C27.3137 13 30 14.3431 30 16H18Z" fill="#1E6F50" />
      <rect x="17" y="16" width="14" height="17" rx="4" fill="#FFFFFF" stroke="#1E6F50" strokeWidth="1.8" />
      <path d="M24 20.5C24 20.5 27 23.8 27 26C27 27.6569 25.6569 29 24 29C22.3431 29 21 27.6569 21 26C21 23.8 24 20.5 24 20.5Z" fill="#E7B354" />
      <path d="M16 33H32" stroke="#1E6F50" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 27C10.5 24.5 10.8 21.8 13 20" stroke="#539478" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M36 27C37.5 24.5 37.2 21.8 35 20" stroke="#539478" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CalmJournalSpot({ className = 'h-12 w-12' }: { className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <circle cx="28" cy="28" r="25" fill="#FDF6E7" />
      <path d="M14 19C14 17.8954 14.8954 17 16 17H26C27.1046 17 28 17.8954 28 19V39C28 37.8954 27.1046 37 26 37H16C14.8954 37 14 37.8954 14 39V19Z" fill="#FFFFFF" stroke="#B67C21" strokeWidth="1.7" />
      <path d="M42 19C42 17.8954 41.1046 17 40 17H30C28.8954 17 28 17.8954 28 19V39C28 37.8954 28.8954 37 30 37H40C41.1046 37 42 37.8954 42 39V19Z" fill="#FFF9EE" stroke="#B67C21" strokeWidth="1.7" />
      <path d="M18 23H24M18 27H23M32 23H38M32 27H37" stroke="#D99B38" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M36 33L44 25" stroke="#AE421F" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function CalmChartSpot({ className = 'h-9 w-9' }: { className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#FBEAE3" />
      <path d="M13 31L19.5 24.5L24.5 28L34 17.5" stroke="#AE421F" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="19.5" cy="24.5" r="2.4" fill="#AE421F" />
      <circle cx="24.5" cy="28" r="2.4" fill="#D99B38" />
      <circle cx="34" cy="17.5" r="2.6" fill="#1E6F50" />
      <path d="M12 34H36" stroke="#C9A89B" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
