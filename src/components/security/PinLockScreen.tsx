import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  HONEST_PIN_BOUNDARY_NOTE,
  MAX_PIN_FAILURES,
  getPinFailureCount,
  getPinLockoutRemainingMs,
  isQuickPinSupported,
  registerQuickPin,
  verifyQuickPinWithMeta,
} from '../../lib/appPinLock';
import { clearSupabaseQuickPinHash, getSupabaseSession } from '../../lib/supabaseClient';
import type { UserProfile } from '../../types/contract';
import { MatIcon } from '../ui/StitchGraphics';

interface PinLockScreenProps {
  mode: 'unlock' | 'setup';
  user: UserProfile;
  onSuccess: () => void;
  onSkipSetup?: () => void;
  onLogout: () => Promise<void>;
}

const PIN_LENGTH = 6;
const MAX_ATTEMPTS = MAX_PIN_FAILURES;

const KEYPAD_KEYS: Array<{ digit: string; sub?: string }> = [
  { digit: '1' },
  { digit: '2', sub: 'ABC' },
  { digit: '3', sub: 'DEF' },
  { digit: '4', sub: 'GHI' },
  { digit: '5', sub: 'JKL' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
];

export function PinLockScreen({
  mode,
  user,
  onSuccess,
  onSkipSetup,
  onLogout,
}: PinLockScreenProps) {
  const { theme, toggleTheme } = useApp();
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const userInitial = (user.display_name || user.email || 'S').trim().charAt(0).toUpperCase() || 'S';

  const triggerShake = useCallback(() => {
    setShakeKey((prev) => prev + 1);
  }, []);

  const submitPin = useCallback(
    async (value: string) => {
      if (value.length !== PIN_LENGTH || checking || unlocked) return;
      setChecking(true);
      setError(null);

      if (mode === 'unlock') {
        const lockedMs = getPinLockoutRemainingMs(user.user_id);
        if (lockedMs > 0) {
          setChecking(false);
          setDigits('');
          triggerShake();
          setError(`PIN terkunci. Coba lagi dalam ${Math.ceil(lockedMs / 60000)} menit atau masuk ulang dengan akun Anda.`);
          return;
        }
        const res = await verifyQuickPinWithMeta(user.user_id, value);
        if (res.ok && res.migrated) {
          // Bersihkan hash v1 lama di server jika masih ada (Opsi B: lokal-saja)
          const sbSession = await getSupabaseSession();
          if (sbSession?.user?.id) {
            void clearSupabaseQuickPinHash(sbSession.user.id);
          }
        }
        setChecking(false);
        if (res.ok) {
          setUnlocked(true);
          window.setTimeout(() => {
            onSuccess();
          }, 260);
          return;
        }
        const nextAttempts = getPinFailureCount(user.user_id);
        setDigits('');
        triggerShake();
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
        triggerShake();
        setError('Konfirmasi PIN tidak cocok. Silakan buat ulang 6 digit PIN Anda.');
        setChecking(false);
        return;
      }

      if (!isQuickPinSupported()) {
        setChecking(false);
        setDigits('');
        setError('Browser atau koneksi HTTP ini tidak mendukung Web Crypto. PIN cepat dinonaktifkan.');
        return;
      }
      await registerQuickPin(user.user_id, value);
      setChecking(false);
      setUnlocked(true);
      window.setTimeout(() => {
        onSuccess();
      }, 240);
    },
    [checking, firstPin, mode, onLogout, onSuccess, step, triggerShake, unlocked, user.user_id]
  );

  const pushDigit = useCallback(
    (d: string) => {
      if (checking || unlocked) return;
      setError(null);
      // Murni: tanpa efek samping di dalam updater (StrictMode memanggil updater dua kali)
      setDigits((prev) => (prev.length >= PIN_LENGTH ? prev : prev + d));
    },
    [checking, unlocked]
  );

  // Kirim otomatis begitu 6 digit lengkap
  useEffect(() => {
    if (digits.length !== PIN_LENGTH || checking || unlocked) return;
    const t = window.setTimeout(() => {
      void submitPin(digits);
    }, 90);
    return () => window.clearTimeout(t);
  }, [digits, checking, unlocked, submitPin]);

  const popDigit = useCallback(() => {
    if (checking || unlocked) return;
    setDigits((prev) => prev.slice(0, -1));
  }, [checking, unlocked]);

  const clearDigits = useCallback(() => {
    if (checking || unlocked) return;
    if (digits.length > 0) {
      setDigits('');
      setError(null);
      triggerShake();
    }
  }, [checking, digits.length, triggerShake, unlocked]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        popDigit();
      } else if (e.key === 'Escape') {
        clearDigits();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearDigits, popDigit, pushDigit]);

  const title = unlocked
    ? 'Akses Terbuka'
    : mode === 'unlock'
    ? 'Masukkan PIN Cepat'
    : step === 'enter'
    ? 'Buat PIN Cepat (6 Digit)'
    : 'Konfirmasi PIN Cepat';

  const subtitle = unlocked
    ? 'Selamat datang kembali di ruang keuangan serumah.'
    : mode === 'unlock'
    ? 'Sesi Anda tetap tersimpan. Masukkan 6 digit PIN untuk membuka ruang keluarga.'
    : step === 'enter'
    ? 'Aktifkan PIN 6 digit agar masuk berikutnya cepat tanpa login ulang.'
    : 'Masukkan kembali 6 digit PIN yang sama untuk mengonfirmasi.';

  return (
    <div
      className="pwa-safe-top pwa-safe-bottom pwa-safe-x fixed inset-0 z-50 flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-4 py-8 text-ink"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-pin-title"
    >
      {/* Top-right Theme Toggle */}
      <button
        type="button"
        onClick={(e) => toggleTheme(e)}
        aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
        className="pwa-safe-top tactile fixed right-4 top-4 inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-colors hover:bg-accent-soft hover:text-accent"
      >
        <MatIcon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} size={20} />
      </button>

      {/* Frameless Minimalist PIN Container (Stitch 1:1) */}
      <main className="animate-page-enter flex w-full max-w-[360px] flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            className={`flex h-14 w-14 items-center justify-center rounded-full shadow-sm transition-all duration-200 ${
              unlocked
                ? 'scale-110 bg-income-soft text-income'
                : 'bg-accent-soft text-accent'
            }`}
          >
            <MatIcon
              name={unlocked ? 'lock_open' : mode === 'unlock' ? 'lock' : 'shield'}
              size={28}
              filled
            />
          </div>

          <div className="flex flex-col gap-1">
            <h1 id="quick-pin-title" className="text-[22px] font-bold tracking-tight text-ink">
              {title}
            </h1>
            <p className="text-xs leading-relaxed text-muted">{subtitle}</p>
          </div>

          {/* Signed-in Identity Pill */}
          <div className="mt-0.5 inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 shadow-sm">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-accent-on">
              {userInitial}
            </span>
            <span className="truncate text-xs font-medium text-ink">
              {user.display_name || 'Anggota'}
              {user.email ? ` · ${user.email}` : ''}
            </span>
          </div>
        </div>

        {/* 6-Dot Indicator */}
        <div className="flex flex-col items-center gap-2">
          <div
            key={shakeKey}
            className={`flex items-center gap-3.5 py-1 ${shakeKey > 0 ? 'animate-pin-shake' : ''}`}
            aria-label={`PIN ${digits.length} dari 6 digit`}
          >
            {Array.from({ length: PIN_LENGTH }).map((_, i) => {
              const filled = i < digits.length;
              return (
                <span
                  key={i}
                  className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                    unlocked
                      ? 'scale-125 bg-income'
                      : filled
                      ? 'scale-125 bg-accent'
                      : 'border-2 border-line bg-transparent'
                  }`}
                />
              );
            })}
          </div>

          {error && (
            <p role="alert" className="text-center text-xs font-semibold text-expense">
              {error}
            </p>
          )}
        </div>

        {/* iPhone-Inspired Circular Numeric Keypad */}
        <div className="grid w-full max-w-[276px] grid-cols-3 place-items-center gap-x-5 gap-y-4">
          {KEYPAD_KEYS.map(({ digit, sub }) => (
            <button
              key={digit}
              type="button"
              disabled={checking || unlocked}
              onClick={() => pushDigit(digit)}
              className="tactile flex h-16 w-16 flex-col items-center justify-center rounded-full border border-line/60 bg-elevated/80 text-ink shadow-sm transition-all hover:bg-accent-soft hover:text-accent active:scale-90 disabled:opacity-50"
            >
              <span className="text-[22px] font-semibold leading-none tabular-nums">{digit}</span>
              {sub && (
                <span className="mt-0.5 text-[9px] font-medium tracking-[0.14em] text-muted">
                  {sub}
                </span>
              )}
            </button>
          ))}

          <button
            type="button"
            disabled={checking || unlocked || digits.length === 0}
            onClick={clearDigits}
            className="tactile flex h-16 w-16 items-center justify-center rounded-full text-xs font-semibold text-muted transition-colors hover:bg-elevated hover:text-ink active:scale-90 disabled:opacity-40"
          >
            Hapus
          </button>

          <button
            type="button"
            disabled={checking || unlocked}
            onClick={() => pushDigit('0')}
            className="tactile flex h-16 w-16 flex-col items-center justify-center rounded-full border border-line/60 bg-elevated/80 text-[22px] font-semibold text-ink shadow-sm tabular-nums transition-all hover:bg-accent-soft hover:text-accent active:scale-90 disabled:opacity-50"
          >
            0
          </button>

          <button
            type="button"
            disabled={checking || unlocked || digits.length === 0}
            onClick={popDigit}
            aria-label="Hapus satu digit"
            className="tactile flex h-16 w-16 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink active:scale-90 disabled:opacity-40"
          >
            <MatIcon name="backspace" size={22} />
          </button>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col items-center gap-2 pt-1">
          {mode === 'unlock' ? (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="tactile inline-flex min-h-[40px] items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-muted shadow-xs transition-colors hover:bg-expense-soft hover:text-expense"
            >
              <MatIcon name="logout" size={16} />
              <span>Ganti Akun / Keluar</span>
            </button>
          ) : (
            onSkipSetup && (
              <button
                type="button"
                onClick={onSkipSetup}
                className="tactile inline-flex min-h-[40px] items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-muted shadow-xs transition-colors hover:bg-elevated hover:text-ink"
              >
                <span>Lewati sementara</span>
              </button>
            )
          )}
          <p className="mt-2 max-w-[320px] text-center text-[11px] leading-relaxed text-muted">
            {HONEST_PIN_BOUNDARY_NOTE}
          </p>
        </div>
      </main>
    </div>
  );
}
