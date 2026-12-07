import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggleButton({ compact = false, className = '' }: ThemeToggleButtonProps) {
  const { theme, toggleTheme } = useApp();
  const isDark = theme === 'dark';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    toggleTheme(e);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isDark ? 'Beralih ke mode Terang' : 'Beralih ke mode Soft Dark'}
      title={isDark ? 'Mode Terang' : 'Mode Soft Dark'}
      className={`tactile relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl border border-line bg-surface text-xs font-semibold text-ink hover:bg-elevated ${
        compact ? 'h-10 w-10 p-0' : 'min-h-[40px] px-3.5'
      } ${className}`}
    >
      <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
        <Sun
          className={`absolute inset-0 h-4 w-4 text-accent transition-all duration-300 ${
            isDark ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-0 opacity-0'
          }`}
        />
        <Moon
          className={`absolute inset-0 h-4 w-4 text-ink transition-all duration-300 ${
            isDark ? '-rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
          }`}
        />
      </span>
      {!compact && <span>{isDark ? 'Terang' : 'Soft Dark'}</span>}
    </button>
  );
}
