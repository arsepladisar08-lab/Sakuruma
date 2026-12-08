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
  const masked = maskAmounts && formatted !== '—';

  return (
    <span
      className={`inline-block tabular-nums transition-[opacity,transform] duration-200 ease-out ${
        masked ? 'tracking-wider opacity-85' : 'opacity-100'
      } ${className}`}
    >
      {masked ? 'Rp ••••••' : formatted}
    </span>
  );
}
