import { formatIdr } from '../../lib/format';
import {
  appendNumpadKey,
  evaluateSafeAmountExpression,
  hasArithmeticOperator,
} from '../../lib/safeAmountCalc';
import { MatIcon } from '../ui/StitchGraphics';

interface OneThumbNumpadProps {
  expression: string;
  onChangeExpression: (next: string) => void;
  disabled?: boolean;
}

interface KeyDef {
  label: string;
  key: string;
  tone?: 'digit' | 'op' | 'action';
  ariaLabel?: string;
}

const ROWS: KeyDef[][] = [
  [
    { label: '7', key: '7', tone: 'digit' },
    { label: '8', key: '8', tone: 'digit' },
    { label: '9', key: '9', tone: 'digit' },
    { label: '÷', key: '/', tone: 'op', ariaLabel: 'Bagi' },
  ],
  [
    { label: '4', key: '4', tone: 'digit' },
    { label: '5', key: '5', tone: 'digit' },
    { label: '6', key: '6', tone: 'digit' },
    { label: '×', key: '*', tone: 'op', ariaLabel: 'Kali' },
  ],
  [
    { label: '1', key: '1', tone: 'digit' },
    { label: '2', key: '2', tone: 'digit' },
    { label: '3', key: '3', tone: 'digit' },
    { label: '−', key: '-', tone: 'op', ariaLabel: 'Kurang' },
  ],
  [
    { label: '000', key: '000', tone: 'digit', ariaLabel: 'Tambah tiga nol' },
    { label: '0', key: '0', tone: 'digit' },
    { label: '⌫', key: 'BACKSPACE', tone: 'action', ariaLabel: 'Hapus satu karakter' },
    { label: '+', key: '+', tone: 'op', ariaLabel: 'Tambah' },
  ],
];

export function OneThumbNumpad({
  expression,
  onChangeExpression,
  disabled = false,
}: OneThumbNumpadProps) {
  const evalResult = evaluateSafeAmountExpression(expression);
  const showFormulaPreview = hasArithmeticOperator(expression);

  const handlePress = (key: string) => {
    if (disabled) return;
    onChangeExpression(appendNumpadKey(expression, key));
  };

  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-2.5 shadow-xs"
      aria-label="Numpad satu jempol dan kalkulator cepat"
    >
      {/* Inline Formula Preview Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-elevated/70 px-3 py-1.5 text-[11px]">
        <span className="truncate font-mono text-muted">
          {expression.trim() ? expression : 'Contoh: 18500+12000'}
        </span>
        {showFormulaPreview ? (
          evalResult.ok ? (
            <span className="shrink-0 font-bold text-accent tabular-nums">
              = {formatIdr(evalResult.value)}
            </span>
          ) : (
            <span className="shrink-0 font-medium text-warning">Lanjutkan hitungan…</span>
          )
        ) : (
          <span className="shrink-0 text-[10px] font-medium text-muted">Kalkulator aktif</span>
        )}
      </div>

      {/* 4-column One-Thumb Grid */}
      <div className="grid grid-cols-4 gap-1.5">
        {ROWS.flat().map((btn) => {
          const toneCls =
            btn.tone === 'op'
              ? 'border-pastel-peach-line bg-pastel-peach/70 text-pastel-peach-ink hover:bg-pastel-peach'
              : btn.tone === 'action'
              ? 'border-line bg-elevated text-ink hover:bg-expense-soft hover:text-expense'
              : 'border-line bg-canvas text-ink hover:border-accent/40 hover:bg-accent-soft/40';
          return (
            <button
              key={btn.key}
              type="button"
              disabled={disabled}
              aria-label={btn.ariaLabel || btn.label}
              onClick={() => handlePress(btn.key)}
              className={`tactile flex min-h-[46px] items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors disabled:opacity-50 ${toneCls}`}
            >
              {btn.key === 'BACKSPACE' ? <MatIcon name="backspace" size={18} /> : btn.label}
            </button>
          );
        })}
      </div>

      {/* Bottom utility row: Clear & Evaluate (=) */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          disabled={disabled || !expression}
          onClick={() => handlePress('CLEAR')}
          className="tactile col-span-1 flex min-h-[42px] items-center justify-center rounded-xl border border-line bg-elevated text-xs font-bold text-muted hover:text-ink disabled:opacity-45"
        >
          Hapus
        </button>
        <button
          type="button"
          disabled={disabled || !evalResult.ok || evalResult.value <= 0}
          onClick={() => handlePress('=')}
          className="tactile col-span-3 flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-accent/15 text-xs font-bold text-accent hover:bg-accent/25 disabled:opacity-45"
        >
          <MatIcon name="calculate" size={16} />
          <span>
            {showFormulaPreview && evalResult.ok
              ? `Hitung (= ${formatIdr(evalResult.value)})`
              : 'Selesai Hitung (=)'}
          </span>
        </button>
      </div>
    </div>
  );
}
