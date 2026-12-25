import { MatIcon } from '../ui/StitchGraphics';
import { formatIdr } from '../../lib/format';
import type { ScannedReceiptLineItem } from '../../lib/receiptEnhancer';
import type { CategoryConfig } from '../../types/contract';

interface ReceiptItemSplitPanelProps {
  items: ScannedReceiptLineItem[];
  categories: CategoryConfig[];
  saving: boolean;
  onUpdateItem: (id: string, patch: Partial<ScannedReceiptLineItem>) => void;
  onRemoveItem: (id: string) => void;
  onAddItem: () => void;
  onDismiss: () => void;
  onSaveSplitItems: () => void;
}

/**
 * Panel modular untuk memecah struk hasil Scan AI per-item ke kategori masing-masing (TAHAP 11.1).
 * Berjalan identik di mode Trial maupun Google Sheets karena tiap item dicatat melalui tx.create standar.
 */
export function ReceiptItemSplitPanel({
  items,
  categories,
  saving,
  onUpdateItem,
  onRemoveItem,
  onAddItem,
  onDismiss,
  onSaveSplitItems,
}: ReceiptItemSplitPanelProps) {
  const expenseCategories = categories.filter((c) => c.is_active !== false && c.kind === 'EXPENSE');
  const usableCategories = expenseCategories.length > 0 ? expenseCategories : categories;
  const totalAmount = items.reduce((sum, item) => sum + Math.max(0, item.amount), 0);

  return (
    <div
      data-testid="receipt-item-split-panel"
      className="flex flex-col gap-3 rounded-2xl border border-pastel-peach-line bg-pastel-peach/35 p-3.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-accent shadow-xs">
            <MatIcon name="call_split" size={16} />
          </span>
          <div>
            <p className="text-xs font-bold text-ink">
              Pecah Struk per Item ({items.length} baris)
            </p>
            <p className="text-[11px] leading-snug text-muted">
              Atur kategori tiap barang lalu simpan sekaligus, atau tutup untuk menyimpan sebagai 1 transaksi gabungan.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          disabled={saving}
          aria-label="Tutup panel pecah item"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
        >
          <MatIcon name="close" size={16} />
        </button>
      </div>

      <div className="flex max-h-[220px] flex-col gap-2 overflow-y-auto pr-0.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface p-2.5 sm:grid-cols-12 sm:items-center"
          >
            <input
              type="text"
              value={item.name}
              onChange={(e) => onUpdateItem(item.id, { name: e.target.value })}
              placeholder="Nama barang..."
              aria-label="Nama item struk"
              className="min-h-[36px] rounded-lg border border-line bg-canvas px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none sm:col-span-5"
            />
            <input
              type="text"
              inputMode="numeric"
              value={item.amount > 0 ? String(item.amount) : ''}
              onChange={(e) => {
                const parsed = Math.max(0, Number(e.target.value.replace(/[^\d]/g, '')) || 0);
                onUpdateItem(item.id, { amount: parsed });
              }}
              placeholder="Nominal"
              aria-label="Nominal item struk"
              className="min-h-[36px] rounded-lg border border-line bg-canvas px-2.5 text-xs font-semibold text-ink tabular-nums focus:border-accent focus:outline-none sm:col-span-3"
            />
            <div className="flex items-center gap-1.5 sm:col-span-4">
              <select
                value={item.suggested_category_key}
                onChange={(e) => onUpdateItem(item.id, { suggested_category_key: e.target.value })}
                aria-label="Kategori item struk"
                className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2 text-[11px] font-semibold text-ink focus:border-accent focus:outline-none"
              >
                {usableCategories.map((cat) => (
                  <option key={cat.category_key} value={cat.category_key}>
                    {cat.label}
                  </option>
                ))}
              </select>
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  disabled={saving}
                  aria-label={`Hapus item ${item.name || ''}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-expense-soft hover:text-expense"
                >
                  <MatIcon name="delete" size={15} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pastel-peach-line/60 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddItem}
            disabled={saving}
            className="tactile inline-flex min-h-[34px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-elevated"
          >
            <MatIcon name="add" size={14} />
            <span>Tambah Baris</span>
          </button>
          <span className="text-[11px] font-semibold text-muted tabular-nums">
            Total: <strong className="text-ink">{formatIdr(totalAmount)}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onSaveSplitItems}
          disabled={saving || items.length === 0 || totalAmount <= 0}
          className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs hover:opacity-95 disabled:opacity-50"
        >
          <MatIcon name="done_all" size={16} />
          <span>{saving ? 'Menyimpan...' : `Simpan ${items.length} Item Terpisah`}</span>
        </button>
      </div>
    </div>
  );
}
