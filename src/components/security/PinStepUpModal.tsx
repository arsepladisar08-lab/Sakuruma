import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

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
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-stepup-title"
    >
      <div className="animate-modal-pop card-surface w-full max-w-[390px] rounded-2xl p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="pin-stepup-title" className="text-base font-bold text-ink">
                Konfirmasi PIN Admin (6 Digit)
              </h2>
              <p className="text-xs text-muted">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Tutup dialog PIN"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-line bg-elevated px-3.5 py-2.5 text-xs text-ink">
          {impactSummary}
        </div>

        <form onSubmit={handleSubmit}>
          <label className="mb-2 block text-xs font-semibold text-muted" htmlFor="pin-digit-0">
            Masukkan 6 digit PIN Admin
          </label>
          <div className="mb-4 grid grid-cols-6 gap-2">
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
                aria-label={`Digit PIN ke-${idx + 1}`}
                className="h-12 w-full rounded-xl border border-line bg-canvas text-center text-base font-bold text-ink tabular-nums"
              />
            ))}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="animate-pin-shake mb-4 rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[44px] rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-elevated"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!isComplete || busy}
              className="min-h-[44px] rounded-xl bg-accent px-4 text-sm font-semibold text-accent-on transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Memverifikasi...' : 'Konfirmasi Aksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
