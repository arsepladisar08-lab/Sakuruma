import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { SakurumaLogo } from '../ui/SakurumaLogo';
import { registerQuickPin, verifyQuickPin } from '../../lib/appPinLock';
import { getSupabaseSession, saveSupabaseQuickPinHash } from '../../lib/supabaseClient';
import type { UserProfile } from '../../types/contract';

interface PinLockScreenProps {
  mode: 'unlock' | 'setup';
  user: UserProfile;
  onSuccess: () => void;
  onSkipSetup?: () => void;
  onLogout: () => Promise<void>;
}

const PIN_LENGTH = 6;
const MAX_ATTEMPTS = 5;

export function PinLockScreen({
  mode,
  user,
  onSuccess,
  onSkipSetup,
  onLogout,
}: PinLockScreenProps) {
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [checking, setChecking] = useState(false);

  const userInitial = (user.display_name || user.email || 'S').trim().charAt(0).toUpperCase() || 'S';

  const submitPin = useCallback(
    async (value: string) => {
      if (value.length !== PIN_LENGTH || checking) return;
      setChecking(true);
      setError(null);

      if (mode === 'unlock') {
        const ok = await verifyQuickPin(user.user_id, value);
        setChecking(false);
        if (ok) {
          onSuccess();
          return;
        }
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setDigits('');
        if (nextAttempts >= MAX_ATTEMPTS) {
          setError('Terlalu banyak percobaan salah. Silakan masuk ulang dengan akun Anda.');
          window.setTimeout(() => {
            void onLogout();
          }, 900);
        } else {
          setError(`PIN salah. Sisa percobaan: ${MAX_ATTEMPTS - nextAttempts}x.`);
        }
        return;
      }

      // mode === 'setup'
      if (step === 'enter') {
        setFirstPin(value);
        setDigits('');
        setStep('confirm');
        setChecking(false);
        return;
      }

      if (value !== firstPin) {
        setDigits('');
        setFirstPin('');
        setStep('enter');
        setError('Konfirmasi PIN tidak cocok. Silakan buat ulang 6 digit PIN Anda.');
        setChecking(false);
        return;
      }

      const pinHash = await registerQuickPin(user.user_id, value);
      const sbSession = await getSupabaseSession();
      if (sbSession?.user?.id) {
        await saveSupabaseQuickPinHash(sbSession.user.id, pinHash);
      }
      setChecking(false);
      onSuccess();
    },
    [attempts, checking, firstPin, mode, onLogout, onSuccess, step, user.user_id]
  );

  const pushDigit = useCallback(
    (d: string) => {
      if (checking) return;
      setError(null);
      setDigits((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + d;
        if (next.length === PIN_LENGTH) {
          window.setTimeout(() => {
            void submitPin(next);
          }, 90);
        }
        return next;
      });
    },
    [checking, submitPin]
  );

  const popDigit = useCallback(() => {
    if (checking) return;
    setDigits((prev) => prev.slice(0, -1));
  }, [checking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popDigit, pushDigit]);

  const title =
    mode === 'unlock'
      ? 'Masukkan PIN Cepat'
      : step === 'enter'
      ? 'Buat PIN Cepat (6 Digit)'
      : 'Konfirmasi PIN Cepat';

  const subtitle =
    mode === 'unlock'
      ? 'Sesi Anda tetap tersimpan. Masukkan PIN 6 digit untuk lanjut tanpa login ulang.'
      : step === 'enter'
      ? 'Aktifkan PIN 6 digit agar Anda cukup masukkan PIN saat membuka Sakuruma kembali.'
      : 'Masukkan kembali 6 digit PIN yang sama untuk mengonfirmasi.';

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  return (
    <div
      className="pwa-safe-top pwa-safe-bottom pwa-safe-x fixed inset-0 z-50 flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-pin-title"
    >
      <div className="animate-modal-pop card-surface relative flex w-full max-w-sm flex-col items-center rounded-3xl border border-line bg-surface p-6 shadow-xl">
        {mode === 'setup' && onSkipSetup && (
          <button
            type="button"
            onClick={onSkipSetup}
            aria-label="Lewati pembuatan PIN sementara"
            className="tactile absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-sm">
          {mode === 'unlock' ? <Lock className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
        </div>

        <h1 id="quick-pin-title" className="mt-4 text-center text-lg font-bold text-ink">
          {title}
        </h1>
        <p className="mt-1 text-center text-xs leading-relaxed text-muted">{subtitle}</p>

        {/* Signed-in identity badge */}
        <div className="mt-4 flex items-center gap-2.5 rounded-full border border-line bg-canvas px-3.5 py-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">
            {userInitial}
          </span>
          <span className="max-w-[200px] truncate text-xs font-semibold text-ink">
            {user.display_name || user.email}
          </span>
        </div>

        {/* 6-Dot Indicator */}
        <div className="mt-6 flex items-center gap-3" aria-label={`PIN ${digits.length} dari 6 digit`}>
          {Array.from({ length: PIN_LENGTH }).map((_, i) => {
            const filled = i < digits.length;
            return (
              <span
                key={i}
                className={`h-3.5 w-3.5 rounded-full border-2 transition-all duration-150 ${
                  filled
                    ? 'scale-110 border-accent bg-accent'
                    : 'border-line bg-canvas'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-center text-xs font-semibold text-expense">
            {error}
          </p>
        )}

        {/* Tactile Numeric Keypad */}
        <div className="mt-6 grid w-full max-w-[260px] grid-cols-3 gap-2.5">
          {keypadRows.flat().map((num) => (
            <button
              key={num}
              type="button"
              disabled={checking}
              onClick={() => pushDigit(num)}
              className="tactile flex h-14 items-center justify-center rounded-2xl border border-line bg-canvas text-lg font-bold text-ink hover:bg-elevated active:scale-95 disabled:opacity-50"
            >
              {num}
            </button>
          ))}

          {mode === 'unlock' ? (
            <button
              type="button"
              onClick={() => void onLogout()}
              aria-label="Keluar atau ganti akun"
              title="Ganti akun"
              className="tactile flex h-14 items-center justify-center rounded-2xl border border-line bg-canvas text-xs font-semibold text-muted hover:bg-expense-soft hover:text-expense"
            >
              <LogOut className="h-5 w-5" />
            </button>
          ) : (
            <div className="flex h-14 items-center justify-center text-muted">
              <SakurumaLogo className="h-5 w-5 opacity-40" />
            </div>
          )}

          <button
            type="button"
            disabled={checking}
            onClick={() => pushDigit('0')}
            className="tactile flex h-14 items-center justify-center rounded-2xl border border-line bg-canvas text-lg font-bold text-ink hover:bg-elevated active:scale-95 disabled:opacity-50"
          >
            0
          </button>

          <button
            type="button"
            disabled={checking || digits.length === 0}
            onClick={popDigit}
            aria-label="Hapus satu digit"
            className="tactile flex h-14 items-center justify-center rounded-2xl border border-line bg-canvas text-ink hover:bg-elevated disabled:opacity-40"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        {mode === 'unlock' ? (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="mt-5 text-xs font-semibold text-muted underline-offset-4 hover:text-accent hover:underline"
          >
            Lupa PIN? Masuk ulang dengan Google / Email
          </button>
        ) : (
          onSkipSetup && (
            <button
              type="button"
              onClick={onSkipSetup}
              className="mt-5 text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              Nanti saja
            </button>
          )
        )}
      </div>
    </div>
  );
}
