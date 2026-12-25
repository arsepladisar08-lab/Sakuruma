import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { computeSafeToSpend, parseQuickTxLine } from '../../lib/journeyStore';
import { formatIdr, getTodayDateKey } from '../../lib/format';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';
import { PostIncomeBerkahSheet } from '../tx/PostIncomeBerkahSheet';
import type { ObligationRecord, WalletRecord } from '../../types/contract';

interface SafeToSpendAndQuickEntryProps {
  monthKey: string;
  totalBudgetLimit: number;
  monthIncome: number;
  monthExpense: number;
  liquidBalance: number;
  wallets: WalletRecord[];
  obligations?: ObligationRecord[];
  onTransactionSaved: () => void;
}

const QUICK_PRESETS = [
  { label: 'Kopi 25rb', value: 'kopi 25rb' },
  { label: 'Makan 35rb', value: 'makan siang 35rb' },
  { label: 'Sedekah 20rb', value: 'sedekah subuh 20rb' },
];

export function SafeToSpendAndQuickEntry({
  monthKey,
  totalBudgetLimit,
  monthIncome,
  monthExpense,
  liquidBalance,
  wallets,
  obligations = [],
  onTransactionSaved,
}: SafeToSpendAndQuickEntryProps) {
  const { showToast, triggerRefresh } = useApp();
  const [lineInput, setLineInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [berkahOffer, setBerkahOffer] = useState<{
    incomeAmountIdr: number;
    monthlyTotalIncomeIdr: number;
    walletId: string;
  } | null>(null);

  const safe = useMemo(
    () =>
      computeSafeToSpend({
        monthKey,
        totalBudgetLimit,
        monthIncome,
        monthExpense,
        liquidBalance,
        obligations,
      }),
    [monthKey, totalBudgetLimit, monthIncome, monthExpense, liquidBalance, obligations]
  );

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

  const toneStyles =
    safe.tone === 'AMAN'
      ? {
          wrap: 'border-emerald-300/60 bg-pastel-sage/45 dark:border-emerald-700/40 dark:bg-emerald-950/25',
          badge: 'bg-pastel-sage text-pastel-sage-ink',
          badgeText: 'Ritme Tenang',
        }
      : safe.tone === 'WASPADA'
        ? {
            wrap: 'border-amber-300/60 bg-amber-50/60 dark:border-amber-700/40 dark:bg-amber-950/25',
            badge: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200',
            badgeText: 'Mulai Hemat',
          }
        : {
            wrap: 'border-rose-300/60 bg-pastel-rose/45 dark:border-rose-700/40 dark:bg-rose-950/25',
            badge: 'bg-pastel-rose text-pastel-rose-ink',
            badgeText: 'Mode Siaga',
          };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) {
      showToast('Ketik nama & nominal dulu, contoh: "kopi 25rb bca" atau "+bonus 500rb".', 'info');
      return;
    }
    if (!matchedWallet) {
      showToast('Belum ada dompet aktif. Tambahkan dompet terlebih dahulu.', 'error');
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
        { idempotencyKey: `quick_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` }
      );
      if (isGasSuccess(res)) {
        setLineInput('');
        if (res.code === 'QUEUED_OFFLINE') {
          showToast(
            res.message ||
              'Sedang offline — transaksi disimpan di antrean dan otomatis terkirim saat sinyal kembali.',
            'info'
          );
          return;
        }
        showToast(
          `Tercatat dalam sekejap: ${parsed.note} (${formatIdr(parsed.amount)}) di ${matchedWallet.name}.`,
          'success'
        );
        triggerRefresh();
        onTransactionSaved();
        if (parsed.tx_type === 'INCOME' && res.code !== 'IDEMPOTENT_REPLAY') {
          setBerkahOffer({
            incomeAmountIdr: parsed.amount,
            monthlyTotalIncomeIdr: monthIncome + parsed.amount,
            walletId: matchedWallet.wallet_id,
          });
        }
      } else {
        showToast(res.message || 'Gagal mencatat transaksi cepat.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="grid gap-3.5 lg:grid-cols-12">
        {/* Uang Aman Hari Ini & Minggu Ini (Safe-to-Spend) */}
        <div className={`card-surface rounded-3xl border p-4 sm:p-5 lg:col-span-5 ${toneStyles.wrap}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <MatIcon name="spa" size={16} className="text-income" />
                <span>Uang Aman Hari Ini</span>
              </div>
              <p className="text-[10px] font-medium text-muted">
                Panduan belanja tenang untuk pasangan &amp; keluarga
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${toneStyles.badge}`}>
              {toneStyles.badgeText}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <div className="flex items-baseline gap-1.5">
              <MoneyText
                amount={safe.safePerDay}
                className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
              />
              <span className="text-xs font-semibold text-muted">/ hari</span>
            </div>
            <div className="flex items-baseline gap-1 rounded-full bg-surface/75 px-2.5 py-1 text-[11px] font-bold text-ink">
              <MoneyText amount={safe.safePerWeek} />
              <span className="font-medium text-muted">
                / {safe.weekWindowDays === 7 ? 'minggu' : `${safe.weekWindowDays} hari`}
              </span>
            </div>
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Dari <strong className="text-ink">{safe.basisLabel}</strong> &amp; saldo cair (sisa aman{' '}
            <MoneyText amount={safe.remainingPool} className="font-semibold text-ink" /> untuk{' '}
            <strong className="text-ink">{safe.remainingDays} hari</strong> termasuk hari ini
            {safe.totalObligations > 0 ? (
              <>
                , sudah menyisihkan kewajiban{' '}
                <MoneyText amount={safe.totalObligations} className="font-semibold text-ink" />
              </>
            ) : null}
            ).
          </p>
        </div>

        {/* Catat Cepat 1-Baris (<3 Detik) */}
        <form
          onSubmit={(e) => void handleQuickSubmit(e)}
          className="card-surface flex flex-col justify-between gap-3 rounded-3xl border border-line bg-surface p-4 sm:p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
              <MatIcon name="bolt" size={16} className="text-accent" />
              <span>Catat Cepat 1-Baris</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setLineInput(p.value)}
                  className="tactile rounded-full border border-line bg-canvas px-2.5 py-1 text-[10px] font-semibold text-muted hover:border-accent/50 hover:text-ink"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={lineInput}
              onChange={(e) => setLineInput(e.target.value)}
              placeholder='Ketik cepat, misal: "kopi kenangan 28rb bca" atau "+bonus 500rb"'
              className="min-h-[44px] flex-1 rounded-2xl border border-line bg-canvas px-3.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={saving || !parsed}
              className="tactile inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-accent px-4 text-xs font-bold text-accent-on shadow-xs hover:opacity-95 disabled:opacity-45"
            >
              <MatIcon name="send" size={16} />
              <span>{saving ? '...' : 'Catat'}</span>
            </button>
          </div>

          {parsed ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`rounded-full px-2.5 py-0.5 font-bold ${
                  parsed.tx_type === 'INCOME'
                    ? 'bg-pastel-sage text-pastel-sage-ink'
                    : 'bg-pastel-rose text-pastel-rose-ink'
                }`}
              >
                {parsed.tx_type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'} • {formatIdr(parsed.amount)}
              </span>
              <span className="rounded-full bg-elevated px-2.5 py-0.5 font-medium text-ink">{parsed.note}</span>
              {matchedWallet && (
                <span className="rounded-full bg-pastel-sky px-2.5 py-0.5 font-semibold text-pastel-sky-ink">
                  {matchedWallet.name}
                </span>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-muted">
              Tips: awali dengan <code className="rounded bg-elevated px-1 font-mono">+</code> untuk pemasukan (contoh:{' '}
              <code className="rounded bg-elevated px-1 font-mono">+gaji 8.5jt mandiri</code>).
            </p>
          )}
        </form>
      </section>

      {berkahOffer && (
        <PostIncomeBerkahSheet
          open={Boolean(berkahOffer)}
          incomeAmountIdr={berkahOffer.incomeAmountIdr}
          monthlyTotalIncomeIdr={berkahOffer.monthlyTotalIncomeIdr}
          walletId={berkahOffer.walletId}
          monthKey={monthKey}
          onClose={() => setBerkahOffer(null)}
          onActionDone={() => {
            triggerRefresh();
            onTransactionSaved();
          }}
          showToast={showToast}
        />
      )}
    </>
  );
}
