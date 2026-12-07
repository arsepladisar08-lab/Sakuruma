import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatIdr } from '../../lib/format';

interface MoneyTextProps {
  amount: number | null | undefined;
  signed?: boolean;
  animate?: boolean;
  className?: string;
}

export function MoneyText({
  amount,
  signed = false,
  animate = false,
  className = '',
}: MoneyTextProps) {
  const { maskAmounts } = useApp();
  const [displayAmount, setDisplayAmount] = useState<number | null | undefined>(amount);
  const prevRef = useRef<number>(typeof amount === 'number' && Number.isFinite(amount) ? 0 : 0);

  useEffect(() => {
    if (
      !animate ||
      maskAmounts ||
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      setDisplayAmount(amount);
      if (typeof amount === 'number' && Number.isFinite(amount)) prevRef.current = amount;
      return;
    }

    const from = prevRef.current;
    const to = amount;
    if (from === to) {
      setDisplayAmount(to);
      return;
    }

    const duration = 420;
    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAmount(Math.round(from + (to - from) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = to;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [amount, animate, maskAmounts]);

  const formatted = formatIdr(displayAmount, { signed });

  return (
    <span className={`tabular-nums transition-opacity duration-200 ${className}`}>
      {maskAmounts && formatted !== '—' ? 'Rp ••••••' : formatted}
    </span>
  );
}
