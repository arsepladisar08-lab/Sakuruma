import type { OwnershipType } from '../types/contract';

export type WalletBrandKind = 'bank' | 'ewallet' | 'cash' | 'savings' | 'credit';

export interface WalletBrandTheme {
  id: string;
  label: string;
  shortMark: string;
  subtitle: string;
  kind: WalletBrandKind;
  /** CSS linear-gradient untuk kartu penuh di Deck Dompet */
  cardGradient: string;
  /** Warna aksen dekoratif (mesh / chip / garis) */
  accentColor: string;
  /** Warna dasar badge mini */
  badgeBg: string;
  /** Warna teks badge mini (WCAG AA >= 4.5:1) */
  badgeText: string;
  /** Warna teks utama di atas cardGradient (selalu kontras tinggi) */
  cardText: string;
  /** Warna teks sekunder di atas cardGradient */
  cardMutedText: string;
  /** Keyword deteksi otomatis dari nama dompet */
  keywords: readonly string[];
}

export const WALLET_BRANDS: readonly WalletBrandTheme[] = [
  {
    id: 'bca',
    label: 'BCA',
    shortMark: 'BCA',
    subtitle: 'Bank Central Asia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #003D7A 0%, #005AA7 52%, #0B74C4 100%)',
    accentColor: '#7CC4FA',
    badgeBg: '#005AA7',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.78)',
    keywords: ['bca', 'tahapan', 'xpresi', 'flazz'],
  },
  {
    id: 'blu',
    label: 'blu by BCA',
    shortMark: 'blu',
    subtitle: 'BCA Digital',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #0077B6 0%, #00A8C6 58%, #2EC4B6 100%)',
    accentColor: '#CAF0F8',
    badgeBg: '#008BA3',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['blu', 'bcadigital', 'bca digital'],
  },
  {
    id: 'mandiri',
    label: 'Mandiri',
    shortMark: 'mandiri',
    subtitle: 'Bank Mandiri',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #002B5B 0%, #003D79 58%, #0E5A9C 100%)',
    accentColor: '#FFB703',
    badgeBg: '#003D79',
    badgeText: '#FFD166',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.80)',
    keywords: ['mandiri', 'livin', 'e-money', 'emoney'],
  },
  {
    id: 'bri',
    label: 'BRI',
    shortMark: 'BRI',
    subtitle: 'Bank Rakyat Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #003974 0%, #00529B 55%, #0066B3 100%)',
    accentColor: '#F47920',
    badgeBg: '#00529B',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.80)',
    keywords: ['bri', 'brimo', 'britama', 'simpedes', 'brizzi'],
  },
  {
    id: 'bni',
    label: 'BNI',
    shortMark: 'BNI',
    subtitle: 'Bank Negara Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #004751 0%, #005E6A 56%, #0B7A88 100%)',
    accentColor: '#F15A22',
    badgeBg: '#005E6A',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.80)',
    keywords: ['bni', 'wondr', 'taplus', 'tapcash'],
  },
  {
    id: 'bsi',
    label: 'BSI',
    shortMark: 'BSI',
    subtitle: 'Bank Syariah Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #006D68 0%, #00958F 58%, #15B2A8 100%)',
    accentColor: '#F7B538',
    badgeBg: '#00827D',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['bsi', 'syariah', 'byond'],
  },
  {
    id: 'jago',
    label: 'Bank Jago',
    shortMark: 'Jago',
    subtitle: 'Kantong Digital',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 55%, #8B5CF6 100%)',
    accentColor: '#FACC15',
    badgeBg: '#6D28D9',
    badgeText: '#FEF08A',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['jago', 'kantong jago'],
  },
  {
    id: 'seabank',
    label: 'SeaBank',
    shortMark: 'SeaBank',
    subtitle: 'SeaBank Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #C8430E 0%, #EA580C 55%, #F97316 100%)',
    accentColor: '#FED7AA',
    badgeBg: '#D94B12',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['seabank', 'sea bank'],
  },
  {
    id: 'cimb',
    label: 'CIMB Niaga',
    shortMark: 'CIMB',
    subtitle: 'OCTO Mobile',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #5C0006 0%, #8B000A 55%, #B31217 100%)',
    accentColor: '#FCA5A5',
    badgeBg: '#8B000A',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.80)',
    keywords: ['cimb', 'niaga', 'octo'],
  },
  {
    id: 'permata',
    label: 'PermataBank',
    shortMark: 'Permata',
    subtitle: 'Permata ME',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #004D3D 0%, #006B54 55%, #1A8A6E 100%)',
    accentColor: '#A7F3D0',
    badgeBg: '#006B54',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['permata'],
  },
  {
    id: 'jenius',
    label: 'Jenius',
    shortMark: 'Jenius',
    subtitle: 'SMBC Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #006C9C 0%, #0095D9 58%, #38BDF8 100%)',
    accentColor: '#E0F2FE',
    badgeBg: '#007BB5',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['jenius', 'btpn', 'smbc'],
  },
  {
    id: 'btn',
    label: 'BTN',
    shortMark: 'BTN',
    subtitle: 'Bank Tabungan Negara',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #00356B 0%, #00519E 58%, #1E6BB8 100%)',
    accentColor: '#FACC15',
    badgeBg: '#00519E',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['btn', 'batara'],
  },
  {
    id: 'danamon',
    label: 'Danamon',
    shortMark: 'Danamon',
    subtitle: 'D-Bank PRO',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #7C3E00 0%, #B45309 55%, #D97706 100%)',
    accentColor: '#FEF3C7',
    badgeBg: '#B45309',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['danamon', 'd-bank'],
  },
  {
    id: 'ocbc',
    label: 'OCBC',
    shortMark: 'OCBC',
    subtitle: 'OCBC Indonesia',
    kind: 'bank',
    cardGradient: 'linear-gradient(135deg, #7F1D1D 0%, #B91C1C 58%, #DC2626 100%)',
    accentColor: '#FECACA',
    badgeBg: '#B91C1C',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['ocbc', 'nisp', 'nyala'],
  },
  {
    id: 'gopay',
    label: 'GoPay',
    shortMark: 'GoPay',
    subtitle: 'E-Wallet · QRIS',
    kind: 'ewallet',
    cardGradient: 'linear-gradient(135deg, #006B8F 0%, #0091B5 54%, #00AA5B 100%)',
    accentColor: '#A7F3D0',
    badgeBg: '#0087A8',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.85)',
    keywords: ['gopay', 'gojek', 'go-pay'],
  },
  {
    id: 'ovo',
    label: 'OVO',
    shortMark: 'OVO',
    subtitle: 'E-Wallet · QRIS',
    kind: 'ewallet',
    cardGradient: 'linear-gradient(135deg, #2E1A6B 0%, #4C3494 55%, #6A4CC2 100%)',
    accentColor: '#DDD6FE',
    badgeBg: '#4C3494',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['ovo'],
  },
  {
    id: 'dana',
    label: 'DANA',
    shortMark: 'DANA',
    subtitle: 'Dompet Digital · QRIS',
    kind: 'ewallet',
    cardGradient: 'linear-gradient(135deg, #0061B5 0%, #0C7FD8 55%, #29A3F2 100%)',
    accentColor: '#BAE6FD',
    badgeBg: '#0C7FD8',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['dana'],
  },
  {
    id: 'shopeepay',
    label: 'ShopeePay',
    shortMark: 'SPay',
    subtitle: 'E-Wallet · QRIS',
    kind: 'ewallet',
    cardGradient: 'linear-gradient(135deg, #B52B15 0%, #D93B1E 54%, #EE4D2D 100%)',
    accentColor: '#FDE68A',
    badgeBg: '#D93B1E',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['shopee', 'spay', 'shopeepay'],
  },
  {
    id: 'linkaja',
    label: 'LinkAja',
    shortMark: 'LinkAja',
    subtitle: 'E-Wallet · QRIS',
    kind: 'ewallet',
    cardGradient: 'linear-gradient(135deg, #991B1B 0%, #C81E1E 56%, #E82529 100%)',
    accentColor: '#FECACA',
    badgeBg: '#C81E1E',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.84)',
    keywords: ['linkaja', 'link aja'],
  },
  {
    id: 'cash',
    label: 'Tunai',
    shortMark: 'TUNAI',
    subtitle: 'Uang Fisik / Kas',
    kind: 'cash',
    cardGradient: 'linear-gradient(135deg, #1E523D 0%, #266B4F 55%, #348766 100%)',
    accentColor: '#BBF7D0',
    badgeBg: '#236349',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['tunai', 'cash', 'kas', 'dompet fisik', 'uang'],
  },
  {
    id: 'savings',
    label: 'Tabungan',
    shortMark: 'SIMPAN',
    subtitle: 'Dana Cadangan / Darurat',
    kind: 'savings',
    cardGradient: 'linear-gradient(135deg, #3B2F63 0%, #524087 56%, #6B56A8 100%)',
    accentColor: '#DDD6FE',
    badgeBg: '#524087',
    badgeText: '#FFFFFF',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.82)',
    keywords: ['darurat', 'tabungan', 'simpan', 'deposito', 'emas', 'reksadana'],
  },
  {
    id: 'credit',
    label: 'Kartu Kredit',
    shortMark: 'CC',
    subtitle: 'Limit & Tagihan',
    kind: 'credit',
    cardGradient: 'linear-gradient(135deg, #1F1D1B 0%, #34302C 56%, #4A433E 100%)',
    accentColor: '#F3C979',
    badgeBg: '#2E2A27',
    badgeText: '#F3C979',
    cardText: '#FFFFFF',
    cardMutedText: 'rgba(255, 255, 255, 0.78)',
    keywords: ['kredit', 'credit', 'visa', 'mastercard', 'cc '],
  },
];

const FALLBACK_SHARED_BANK: WalletBrandTheme = {
  id: 'bank-generic',
  label: 'Rekening',
  shortMark: 'BANK',
  subtitle: 'Rekening Bersama',
  kind: 'bank',
  cardGradient: 'linear-gradient(135deg, #7A2E14 0%, #AE421F 56%, #C95B34 100%)',
  accentColor: '#FCD5C5',
  badgeBg: '#AE421F',
  badgeText: '#FFFFFF',
  cardText: '#FFFFFF',
  cardMutedText: 'rgba(255, 255, 255, 0.82)',
  keywords: [],
};

const FALLBACK_PERSONAL_EWALLET: WalletBrandTheme = {
  id: 'ewallet-generic',
  label: 'Dompet Digital',
  shortMark: 'PAY',
  subtitle: 'Kantong Pribadi',
  kind: 'ewallet',
  cardGradient: 'linear-gradient(135deg, #1D4E73 0%, #246491 56%, #3481B5 100%)',
  accentColor: '#BAE6FD',
  badgeBg: '#246491',
  badgeText: '#FFFFFF',
  cardText: '#FFFFFF',
  cardMutedText: 'rgba(255, 255, 255, 0.82)',
  keywords: [],
};

/**
 * Deteksi otomatis identitas Bank / E-Wallet / Tunai dari nama dompet.
 * Memprioritaskan kecocokan brand spesifik (mis. "BCA", "GoPay", "Mandiri")
 * sebelum fallback ke Tunai / Tabungan / generic.
 */
export function resolveWalletBrand(
  name: string,
  ownershipType: OwnershipType = 'SHARED'
): WalletBrandTheme {
  const normalized = ` ${(name || '').toLowerCase().trim()} `;

  // Cek khusus "blu" agar tidak keliru dengan kata "bulanan"
  if (/\bblu\b/.test(normalized) || normalized.includes('bca digital')) {
    return WALLET_BRANDS.find((b) => b.id === 'blu') || FALLBACK_SHARED_BANK;
  }
  // Cek khusus "dana" agar tidak keliru dengan "dana darurat"
  if (normalized.includes('dana darurat') || normalized.includes('dana cadangan')) {
    return WALLET_BRANDS.find((b) => b.id === 'savings') || FALLBACK_SHARED_BANK;
  }

  for (const brand of WALLET_BRANDS) {
    if (brand.id === 'blu') continue;
    for (const kw of brand.keywords) {
      if (kw === 'dana') {
        if (/\bdana\b/.test(normalized)) return brand;
      } else if (kw === 'ovo' || kw === 'bri' || kw === 'bni' || kw === 'bsi' || kw === 'bca' || kw === 'btn') {
        const regex = new RegExp(`\\b${kw}\\b`);
        if (regex.test(normalized) || normalized.includes(`${kw} `) || normalized.includes(` ${kw}`)) {
          return brand;
        }
      } else if (normalized.includes(kw)) {
        return brand;
      }
    }
  }

  return ownershipType === 'PERSONAL' ? FALLBACK_PERSONAL_EWALLET : FALLBACK_SHARED_BANK;
}

export const WALLET_BRAND_QUICK_PRESETS: readonly { label: string; sampleName: string; brandId: string }[] = [
  { label: 'BCA', sampleName: 'BCA Bersama', brandId: 'bca' },
  { label: 'Mandiri', sampleName: 'Mandiri Belanja', brandId: 'mandiri' },
  { label: 'BRI', sampleName: 'BRI Keluarga', brandId: 'bri' },
  { label: 'BNI', sampleName: 'BNI Utama', brandId: 'bni' },
  { label: 'BSI', sampleName: 'BSI Tabungan', brandId: 'bsi' },
  { label: 'Jago', sampleName: 'Bank Jago', brandId: 'jago' },
  { label: 'SeaBank', sampleName: 'SeaBank', brandId: 'seabank' },
  { label: 'GoPay', sampleName: 'GoPay', brandId: 'gopay' },
  { label: 'OVO', sampleName: 'OVO', brandId: 'ovo' },
  { label: 'DANA', sampleName: 'DANA', brandId: 'dana' },
  { label: 'ShopeePay', sampleName: 'ShopeePay', brandId: 'shopeepay' },
  { label: 'Tunai', sampleName: 'Tunai Rumah', brandId: 'cash' },
];
