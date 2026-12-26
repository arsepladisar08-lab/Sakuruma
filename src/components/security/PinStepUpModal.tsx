import { ModalPortal } from '../ui/ModalPortal';
import React, { useEffect, useRef, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';

interface PinStepUpModalProps {
  open: boolean;
  title: string;
  impactSummary: string;
  busy?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (pin: string) => Promise<void> | void;
}

export function PinStepUpModal({
  open,
  title,
  impactSummary,
  busy = false,
  errorMessage = null,
  onClose,
  onConfirm,
}: PinStepUpModalProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (open) {
      setDigits(['', '', '', '', '', '']);
      window.setTimeout(() => inputsRef.current[0]?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const pinValue = digits.join('');
  const isComplete = pinValue.length === 6;

  const handleChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[idx] = clean;
    setDigits(next);
    if (clean && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete || busy) return;
    await onConfirm(pinValue);
  };

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-dark-background/60 p-4 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-stepup-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="animate-modal-pop flex w-full max-w-[380px] flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Stitch 1:1 Centered Lock Icon Header */}
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
            <MatIcon name="lock" size={22} />
          </div>
          <h2 id="pin-stepup-title" className="text-lg font-semibold text-ink">
            Konfirmasi PIN Admin (6 Digit)
          </h2>
          <p className="text-xs font-medium text-muted">{title}</p>
        </div>

        <div className="rounded-xl border border-line bg-elevated px-3.5 py-2.5 text-center text-xs text-ink">
          {impactSummary}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-6 gap-2">
            {digits.map((val, idx) => (
              <input
                key={idx}
                id={`pin-digit-${idx}`}
                ref={(el) => {
                  inputsRef.current[idx] = el;
                }}
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={1}
                value={val}
                disabled={busy}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                aria-label={`Digit ${idx + 1}`}
                className="min-h-[48px] w-full rounded-xl border border-line bg-canvas text-center text-lg font-bold text-ink tabular-nums"
              />
            ))}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="animate-pin-shake rounded-xl bg-expense-soft px-3 py-2 text-center text-xs font-medium text-expense"
            >
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="tactile min-h-[44px] rounded-xl border border-line bg-canvas text-xs font-semibold text-ink hover:bg-elevated"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!isComplete || busy}
              className="tactile min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-on transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Memverifikasi...' : 'Konfirmasi Aksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
