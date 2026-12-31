import { useMemo, useState } from 'react';
import type { TransactionRecord, WalletRecord } from '../../types/contract';
import { formatMonthLabel, formatShortDate, shiftMonthKey } from '../../lib/format';
import { MoneyText } from '../ui/MoneyText';
import { MatIcon } from '../ui/StitchGraphics';
import { CalmJournalSpot } from './EditorialSpotIcons';
import { ReceiptLinkButton } from '../tx/ReceiptLinkButton';

function getCategoryBadgeTone(categoryKey: string, txType: TransactionRecord['tx_type']): string {
  if (txType === 'INCOME') return 'bg-pastel-sage text-pastel-sage-ink border-pastel-sage-line';
  if (txType === 'TRANSFER') return 'bg-pastel-sky text-pastel-sky-ink border-pastel-sky-line';
  if (txType === 'GOAL_CONTRIBUTION') return 'bg-pastel-butter text-pastel-butter-ink border-pastel-butter-line';
  const k = String(categoryKey || '').toLowerCase();
  if (/(makan|kopi|belanja|dapur|sembako|grocer)/i.test(k)) {
    return 'bg-pastel-sage/85 text-pastel-sage-ink border-pastel-sage-line';
  }
  if (/(tagihan|listrik|air|internet|rumah|cicil|sewa)/i.test(k)) {
    return 'bg-pastel-sky/85 text-pastel-sky-ink border-pastel-sky-line';
  }
  if (/(sedekah|zakat|infaq|wakaf|berbagi|donasi)/i.test(k)) {
    return 'bg-pastel-butter/90 text-pastel-butter-ink border-pastel-butter-line';
  }
  if (/(transport|bensin|mrt|ojol|parkir|tol)/i.test(k)) {
    return 'bg-pastel-lavender/85 text-pastel-lavender-ink border-pastel-lavender-line';
  }
  return 'bg-pastel-peach/85 text-pastel-peach-ink border-pastel-peach-line';
}

export type QuickHistoryTypeFilter = 'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER';

export interface DashboardQuickHistoryPanelProps {
  transactions: TransactionRecord[];
  wallets: WalletRecord[];
  monthKey: string;
  onChangeMonth: (nextMonthKey: string) => void;
  isSinglePhase?: boolean;
  selectedWalletName?: string | null;
  onViewAllTransactions: () => void;
  onOpenNewTransaction: () => void;
}

const TYPE_FILTERS: Array<{ key: QuickHistoryTypeFilter; label: string }> = [
  { key: 'ALL', label: 'Semua' },
  { key: 'EXPENSE', label: 'Keluar' },
  { key: 'INCOME', label: 'Masuk' },
  { key: 'TRANSFER', label: 'Transfer' },
];

export function DashboardQuickHistoryPanel({
  transactions,
  wallets,
  monthKey,
  onChangeMonth,
  isSinglePhase = false,
  selectedWalletName = null,
  onViewAllTransactions,
  onOpenNewTransaction,
}: DashboardQuickHistoryPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<QuickHistoryTypeFilter>('ALL');

  const walletMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of wallets) {
      map.set(w.wallet_id, w.name);
    }
    return map;
  }, [wallets]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (tx.is_archived) return false;
        if (typeFilter === 'EXPENSE' && tx.tx_type !== 'EXPENSE') return false;
        if (typeFilter === 'INCOME' && tx.tx_type !== 'INCOME') return false;
        if (typeFilter === 'TRANSFER' && tx.tx_type !== 'TRANSFER') return false;
        if (!q) return true;
        const walletName = (walletMap.get(tx.wallet_id) || '').toLowerCase();
        const cat = (tx.category_key || '').replace(/[_-]+/g, ' ').toLowerCase();
        const note = (tx.note || '').toLowerCase();
        const creator = (tx.created_by_name || '').toLowerCase();
        return note.includes(q) || cat.includes(q) || walletName.includes(q) || creator.includes(q);
      })
      .slice(0, 12);
  }, [transactions, typeFilter, searchQuery, walletMap]);

  const monthLabel = formatMonthLabel(monthKey);

  return (
    <div
      data-testid="dashboard-quick-history-panel"
      className="card-surface flex flex-col gap-3.5 rounded-[26px] p-4 sm:p-5"
    >
      {/* Header + Month Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-ink sm:text-xl">
            Riwayat Transaksi
          </h2>
          {selectedWalletName && (
            <p className="truncate text-[11px] font-medium text-accent">
              Dompet: {selectedWalletName}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-full border border-line bg-canvas p-0.5">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
            aria-label="Bulan sebelumnya"
            className="tactile flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="chevron_left" size={17} />
          </button>
          <span className="px-2 text-[11px] font-semibold text-ink tabular-nums">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
            aria-label="Bulan berikutnya"
            className="tactile flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <MatIcon name="chevron_right" size={17} />
          </button>
        </div>
      </div>

      {/* Instant Search */}
      <div className="relative">
        <MatIcon
          name="search"
          size={17}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari catatan, kategori, atau dompet..."
          aria-label="Cari transaksi"
          className="w-full rounded-full border border-line bg-canvas py-2.5 pl-10 pr-4 text-xs text-ink placeholder:text-muted/75 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
      </div>

      {/* Quick Type Segmented Filter */}
      <div
        role="tablist"
        aria-label="Filter tipe transaksi"
        className="grid grid-cols-4 gap-1 rounded-xl border border-line/80 bg-elevated/60 p-1"
      >
        {TYPE_FILTERS.map((opt) => {
          const active = typeFilter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTypeFilter(opt.key)}
              className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold transition-all ${
                active
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* List */}
      {filteredTransactions.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-7 text-center">
          <CalmJournalSpot />
          <p className="text-xs font-semibold text-ink">
            {searchQuery.trim()
              ? 'Tidak ada transaksi yang cocok.'
              : `Belum ada catatan di ${monthLabel}.`}
          </p>
          <p className="max-w-[260px] text-[11px] text-muted">
            Ketik cepat di bilah bawah seperti &ldquo;kopi 25k, bensin 50rb&rdquo; atau rekam suara.
          </p>
          <button
            type="button"
            onClick={onOpenNewTransaction}
            className="tactile mt-1 inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on"
          >
            <MatIcon name="add" size={16} />
            <span>Catat Manual</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-line/65">
          {filteredTransactions.map((tx) => {
            const categoryLabel =
              tx.tx_type === 'TRANSFER'
                ? 'Transfer'
                : (tx.category_key || 'Umum')
                    .replace(/[_-]+/g, ' ')
                    .replace(/\b\w/g, (ch) => ch.toUpperCase());
            const badgeTone = getCategoryBadgeTone(tx.category_key, tx.tx_type);
            const isIncome = tx.tx_type === 'INCOME';
            const isTransfer = tx.tx_type === 'TRANSFER';
            const walletName = walletMap.get(tx.wallet_id);

            return (
              <div
                key={tx.tx_id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-ink">
                      {tx.note || categoryLabel}
                    </span>
                    <ReceiptLinkButton
                      receiptUrl={tx.receipt_url}
                      compact
                      title={tx.note || categoryLabel}
                    />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span>{formatShortDate(tx.occurred_at)}</span>
                    {walletName && (
                      <>
                        <span>·</span>
                        <span className="truncate">{walletName}</span>
                      </>
                    )}
                    {tx.created_by_name && !isSinglePhase && (
                      <>
                        <span>·</span>
                        <span className="truncate">{tx.created_by_name}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`hidden rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${badgeTone}`}
                  >
                    {categoryLabel}
                  </span>
                  <MoneyText
                    amount={isTransfer ? tx.amount : isIncome ? tx.amount : -tx.amount}
                    signed={!isTransfer}
                    className={`text-[13px] font-semibold tabular-nums ${
                      isTransfer
                        ? 'text-pastel-sky-ink'
                        : isIncome
                        ? 'text-income'
                        : 'text-ink'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Link */}
      <div className="flex items-center justify-between border-t border-line/70 pt-3">
        <span className="text-[11px] text-muted tabular-nums">
          Menampilkan {filteredTransactions.length} dari {transactions.filter((t) => !t.is_archived).length} transaksi
        </span>
        <button
          type="button"
          onClick={onViewAllTransactions}
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          <span>Lihat Semua</span>
          <MatIcon name="arrow_forward" size={14} />
        </button>
      </div>
    </div>
  );
}
