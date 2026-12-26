import { useBodyScrollLock } from '../ui/ModalPortal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../../context/AppContext';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { parseQuickTxLine } from '../../lib/journeyStore';
import { formatIdr, getTodayDateKey } from '../../lib/format';
import { MatIcon } from '../ui/StitchGraphics';
import { SPRING_SNAPPY, EASE_PREMIUM } from '../ui/MotionPrimitives';
import type { WalletRecord } from '../../types/contract';

interface QuickEntryFloatingBarProps {
  open: boolean;
  onClose: () => void;
  onOpenFullForm: () => void;
}

const QUICK_PRESETS = [
  { label: 'Kopi 25rb', value: 'kopi 25rb' },
  { label: 'Makan 35rb', value: 'makan siang 35rb' },
  { label: 'Sedekah 20rb', value: 'sedekah subuh 20rb' },
  { label: '+Bonus 500rb', value: '+bonus 500rb' },
];

export function QuickEntryFloatingBar({
  open,
  onClose,
  onOpenFullForm,
}: QuickEntryFloatingBarProps) {
  useBodyScrollLock(open);
  const { showToast, triggerRefresh } = useApp();
  const [lineInput, setLineInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    let cancelled = false;
    setLoadingWallets(true);
    void callGas<{ wallets?: WalletRecord[] }>('wallet.list', { include_archived: false })
      .then((res) => {
        if (cancelled) return;
        if (isGasSuccess(res) && Array.isArray(res.data?.wallets)) {
          setWallets(res.data.wallets);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingWallets(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsed = useMemo(() => parseQuickTxLine(lineInput), [lineInput]);

  const activeWallets = useMemo(
    () => wallets.filter((w) => w.status === 'ACTIVE' && !w.is_read_only),
    [wallets]
  );

  const matchedWallet = useMemo(() => {
    if (!activeWallets.length) return null;
    if (parsed?.walletHint) {
      const hit = activeWallets.find((w) => w.name.toLowerCase().includes(parsed.walletHint!));
      if (hit) return hit;
    }
    return activeWallets[0];
  }, [activeWallets, parsed?.walletHint]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) {
      showToast('Ketik nama & nominal dulu, misal: "kopi 25rb bca" atau "+bonus 500rb".', 'info');
      return;
    }
    if (!matchedWallet) {
      showToast(
        loadingWallets
          ? 'Sedang memuat daftar dompet, tunggu sebentar...'
          : 'Belum ada dompet aktif. Tambahkan dompet terlebih dahulu.',
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      const res = await callGas(
        'tx.create',
        {
          tx_type: parsed.tx_type,
          wallet_id: matchedWallet.wallet_id,
          category_key: parsed.categoryKey,
          amount: parsed.amount,
          occurred_at: `${getTodayDateKey()}T12:00:00.000Z`,
          note: parsed.note,
        },
        { idempotencyKey: `quickfab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` }
      );
      if (isGasSuccess(res)) {
        setLineInput('');
        if (res.code === 'QUEUED_OFFLINE') {
          showToast(
            res.message ||
              'Sedang offline — transaksi disimpan di antrean dan otomatis terkirim saat sinyal kembali.',
            'info'
          );
          onClose();
          return;
        }
        showToast(
          `Tercatat kilat: ${parsed.note} (${formatIdr(parsed.amount)}) di ${matchedWallet.name}.`,
          'success'
        );
        triggerRefresh();
        onClose();
      } else {
        showToast(res.message || 'Gagal mencatat transaksi cepat.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Soft backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_PREMIUM }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-dark-background/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Floating Quick Entry Bar tepat di atas Bottom Navbar (Thumb Zone) */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Catat Cepat 1-Baris"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            className="fixed inset-x-3 bottom-[84px] z-50 mx-auto max-w-lg rounded-3xl border border-line bg-surface p-4 shadow-2xl md:bottom-6 md:left-auto md:right-6 md:w-[440px]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <MatIcon name="bolt" size={16} filled />
                </span>
                <div>
                  <h2 className="text-xs font-extrabold text-ink">Catat Cepat 1-Baris</h2>
                  <p className="text-[10px] text-muted">
                    Tahan tombol (+) kapan saja · bisa dipakai offline
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullForm();
                  }}
                  className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-ink hover:border-accent/40 hover:text-accent"
                >
                  Form Lengkap
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup catat cepat"
                  className="tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
                >
                  <MatIcon name="close" size={15} />
                </button>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 flex flex-col gap-2.5">
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={lineInput}
                  onChange={(e) => setLineInput(e.target.value)}
                  placeholder='Misal: "kopi 25rb bca" atau "+gaji 5jt"'
                  className="min-h-[44px] flex-1 rounded-2xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving || !parsed}
                  className="tactile inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm disabled:opacity-45"
                >
                  <MatIcon name={saving ? 'hourglass_top' : 'send'} size={16} />
                  <span>{saving ? '...' : 'Catat'}</span>
                </button>
              </div>

              {/* Pratinjau Parsing Langsung */}
              {parsed ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/60 px-3 py-2 text-[11px] text-pastel-sage-ink">
                  <span className="font-bold">
                    {parsed.tx_type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                  <span>·</span>
                  <span className="font-extrabold tabular-nums">{formatIdr(parsed.amount)}</span>
                  <span>·</span>
                  <span className="truncate font-semibold">{parsed.note}</span>
                  {matchedWallet && (
                    <>
                      <span>·</span>
                      <span className="rounded-full bg-surface/80 px-2 py-0.5 text-[10px] font-bold text-ink">
                        {matchedWallet.name}
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setLineInput(p.value);
                        inputRef.current?.focus();
                      }}
                      className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-muted hover:border-accent/50 hover:text-ink"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
