import { useApp } from '../../context/AppContext';
import { formatIdr } from '../../lib/format';

interface MoneyTextProps {
  amount: number | null | undefined;
  signed?: boolean;
  className?: string;
}

export function MoneyText({ amount, signed = false, className = '' }: MoneyTextProps) {
  const { maskAmounts } = useApp();
  const formatted = formatIdr(amount, { signed });

  return (
    <span className={`tabular-nums ${className}`}>
      {maskAmounts && formatted !== '—' ? 'Rp ••••••' : formatted}
    </span>
  );
}
