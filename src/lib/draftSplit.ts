/**
 * Sakuruma TAHAP 3.3 — Helper Pecah Transaksi (Split Draft)
 * Memecah satu draft (mis. struk minimarket berisi belanja dapur + jajan anak)
 * menjadi beberapa baris kategori dengan total yang wajib tepat sama.
 */

export interface DraftSplitRowInput {
  id: string;
  category_key: string;
  amount: number;
  note: string;
}

export interface DraftSplitValidationResult {
  ok: boolean;
  sumAmount: number;
  remainingAmount: number;
  error?: string;
}

export function buildInitialSplitRows(params: {
  totalAmount: number;
  primaryCategoryKey: string;
  secondaryCategoryKey?: string;
  baseNote: string;
}): DraftSplitRowInput[] {
  const total = Math.max(0, Math.round(Number(params.totalAmount || 0)));
  const firstHalf = Math.floor(total / 2);
  const secondHalf = total - firstHalf;
  const secondCat = params.secondaryCategoryKey || params.primaryCategoryKey;
  const cleanNote = params.baseNote.trim() || 'Transaksi';

  return [
    {
      id: 'split_1',
      category_key: params.primaryCategoryKey,
      amount: firstHalf,
      note: `${cleanNote} (bagian 1)`,
    },
    {
      id: 'split_2',
      category_key: secondCat,
      amount: secondHalf,
      note: `${cleanNote} (bagian 2)`,
    },
  ];
}

export function validateDraftSplitRows(
  expectedTotalAmount: number,
  rows: readonly DraftSplitRowInput[]
): DraftSplitValidationResult {
  const expected = Math.max(0, Math.round(Number(expectedTotalAmount || 0)));
  if (rows.length < 2) {
    const sum = rows.reduce((s, r) => s + Math.max(0, Math.round(Number(r.amount || 0))), 0);
    return {
      ok: false,
      sumAmount: sum,
      remainingAmount: expected - sum,
      error: 'Minimal harus ada 2 bagian untuk memecah transaksi.',
    };
  }

  let sumAmount = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const amt = Math.round(Number(r.amount || 0));
    if (!Number.isFinite(amt) || amt <= 0) {
      return {
        ok: false,
        sumAmount,
        remainingAmount: expected - sumAmount,
        error: `Nominal bagian #${i + 1} harus lebih dari Rp0.`,
      };
    }
    if (!r.category_key || !r.category_key.trim()) {
      return {
        ok: false,
        sumAmount,
        remainingAmount: expected - sumAmount,
        error: `Pilih kategori untuk bagian #${i + 1}.`,
      };
    }
    sumAmount += amt;
  }

  const remainingAmount = expected - sumAmount;
  if (remainingAmount !== 0) {
    return {
      ok: false,
      sumAmount,
      remainingAmount,
      error:
        remainingAmount > 0
          ? `Masih ada sisa Rp${remainingAmount.toLocaleString('id-ID')} yang belum dibagi.`
          : `Total pecahan melebihi nominal draft sebesar Rp${Math.abs(remainingAmount).toLocaleString('id-ID')}.`,
    };
  }

  return {
    ok: true,
    sumAmount,
    remainingAmount: 0,
  };
}

/**
 * Kunci idempotensi deterministik per bagian pecahan draft (menggunakan mekanisme idempotencyKey yang ada).
 */
export function buildDraftSplitIdempotencyKey(draftId: string, partIndex: number): string {
  return `draft_split_${draftId}_p${partIndex + 1}`;
}
