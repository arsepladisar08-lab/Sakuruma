/**
 * Sakuruma — Label Struk Garansi & Resep Medis + Pencariannya (TAHAP 11.2)
 *
 * Disimpan secara idempoten melalui penanda terstruktur `[#garansi]` / `[#resep]`
 * pada catatan transaksi sehingga 100% kompatibel di mode Trial (Supabase) maupun
 * mode Google Sheets/Drive tanpa migrasi tabel yang merusak.
 */

export type ReceiptLabelTag = 'GARANSI' | 'RESEP';

export interface ReceiptLabelMeta {
  id: ReceiptLabelTag;
  marker: string;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  keywords: string[];
}

export const RECEIPT_LABEL_OPTIONS: ReceiptLabelMeta[] = [
  {
    id: 'GARANSI',
    marker: '[#garansi]',
    label: 'Struk Garansi',
    shortLabel: 'Garansi',
    icon: 'verified_user',
    description: 'Elektronik, perabot, atau pembelian dengan kartu/masa garansi.',
    keywords: ['garansi', 'warranty', 'elektronik', 'service center', 'kartu garansi'],
  },
  {
    id: 'RESEP',
    marker: '[#resep]',
    label: 'Resep / Medis',
    shortLabel: 'Resep',
    icon: 'medication',
    description: 'Resep dokter, obat apotek, atau bukti klaim asuransi kesehatan.',
    keywords: ['resep', 'apotek', 'apotik', 'klinik', 'rumah sakit', 'dokter', 'obat', 'medis'],
  },
];

const MARKER_REGEX_MAP: Record<ReceiptLabelTag, RegExp> = {
  GARANSI: /\[#garansi\]/gi,
  RESEP: /\[#resep\]/gi,
};

/**
 * Mengekstrak daftar label struk (`GARANSI` / `RESEP`) yang melekat pada catatan transaksi.
 */
export function extractReceiptTags(note?: string | null): ReceiptLabelTag[] {
  const text = String(note || '');
  if (!text) return [];
  const tags: ReceiptLabelTag[] = [];
  if (/\[#garansi\]/i.test(text)) tags.push('GARANSI');
  if (/\[#resep\]/i.test(text)) tags.push('RESEP');
  return tags;
}

/**
 * Mengaktifkan / menonaktifkan label struk secara idempoten di catatan transaksi.
 */
export function toggleReceiptTagInNote(note: string, tag: ReceiptLabelTag): string {
  const existing = extractReceiptTags(note);
  const meta = RECEIPT_LABEL_OPTIONS.find((opt) => opt.id === tag);
  if (!meta) return note;

  if (existing.includes(tag)) {
    return note.replace(MARKER_REGEX_MAP[tag], '').replace(/\s{2,}/g, ' ').trim();
  }
  const clean = note.trim();
  return clean ? `${clean} ${meta.marker}` : meta.marker;
}

/**
 * Memastikan suatu label struk terpasang (idempoten, tidak menduplikasi marker).
 */
export function ensureReceiptTagInNote(note: string, tag: ReceiptLabelTag): string {
  if (extractReceiptTags(note).includes(tag)) return note.trim();
  return toggleReceiptTagInNote(note, tag);
}

/**
 * Menghapus penanda `[#garansi]` / `[#resep]` untuk tampilan teks catatan yang bersih
 * (sementara badge label ditampilkan terpisah).
 */
export function stripReceiptTagsForDisplay(note?: string | null): string {
  return String(note || '')
    .replace(/\[#garansi\]/gi, '')
    .replace(/\[#resep\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Deteksi awal label struk dari teks/merchant jika AI tidak mengembalikan tag eksplisit.
 */
export function detectReceiptTagFromText(text?: string | null): ReceiptLabelTag | null {
  const lower = String(text || '').toLowerCase();
  if (!lower) return null;
  if (/\b(garansi|warranty|service center|elektronik)\b/i.test(lower)) return 'GARANSI';
  if (/\b(resep|apotek|apotik|kimia farma|k-24|century|halodoc|klinik|rumah sakit|dokter)\b/i.test(lower)) {
    return 'RESEP';
  }
  return null;
}

/**
 * Mencocokkan transaksi terhadap filter label (`TAG:GARANSI` / `TAG:RESEP`)
 * dan pencarian kata kunci (`garansi`, `resep`, `medis`, dll.).
 */
export function matchesReceiptLabelFilter(
  note: string | null | undefined,
  filterTag: ReceiptLabelTag
): boolean {
  const explicitTags = extractReceiptTags(note);
  if (explicitTags.includes(filterTag)) return true;
  const meta = RECEIPT_LABEL_OPTIONS.find((opt) => opt.id === filterTag);
  if (!meta) return false;
  const lower = String(note || '').toLowerCase();
  return meta.keywords.some((kw) => lower.includes(kw));
}

export function getReceiptLabelMeta(tag: ReceiptLabelTag): ReceiptLabelMeta {
  return RECEIPT_LABEL_OPTIONS.find((o) => o.id === tag) || RECEIPT_LABEL_OPTIONS[0];
}
