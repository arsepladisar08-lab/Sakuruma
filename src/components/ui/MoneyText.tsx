import { useApp } from '../../context/AppContext';
import { splitIdrParts } from '../../lib/moneyFormatParts';

interface MoneyTextProps {
  amount: number | null | undefined;
  signed?: boolean;
  className?: string;
}

export function MoneyText({ amount, signed = false, className = '' }: MoneyTextProps) {
  const { maskAmounts } = useApp();
  const parts = splitIdrParts(amount, { signed });
  const masked = maskAmounts && !parts.isDash;

  return (
    <span
      className={`inline-flex items-baseline tabular-nums transition-opacity duration-300 ease-out motion-reduce:transition-none ${
        masked ? 'tracking-wider opacity-85' : 'opacity-100'
      } ${className}`}
    >
      {masked ? (
        <>
          <span className="mr-[0.22em] text-[0.78em] font-medium opacity-55">Rp</span>
          <span>••••••</span>
        </>
      ) : parts.isDash ? (
        <span>{parts.digits}</span>
      ) : (
        <>
          {parts.sign && <span className="mr-[0.06em]">{parts.sign}</span>}
          {parts.prefix && (
            <span className="mr-[0.22em] text-[0.78em] font-medium opacity-55">
              {parts.prefix}
            </span>
          )}
          <span>{parts.digits}</span>
        </>
      )}
    </span>
  );
}
