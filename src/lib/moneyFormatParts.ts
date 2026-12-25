import { formatIdr } from './format.ts';

export interface SplitIdrParts {
  sign: '' | '+' | '-';
  prefix: 'Rp' | '';
  digits: string;
  isDash: boolean;
  fullText: string;
}

/**
 * TAHAP 9.1 — Memisahkan tanda (+/-), prefiks mata uang "Rp", dan angka ribuan
 * agar "Rp" bisa diredupkan secara visual sementara digit tetap tajam dengan tabular-nums.
 */
export function splitIdrParts(
  amount: number | null | undefined,
  opts?: { signed?: boolean }
): SplitIdrParts {
  const formatted = formatIdr(amount, opts);
  if (formatted === '—' || formatted === '-') {
    return {
      sign: '',
      prefix: '',
      digits: formatted,
      isDash: true,
      fullText: formatted,
    };
  }

  let rest = formatted.trim();
  let sign: '' | '+' | '-' = '';
  if (rest.startsWith('+') || rest.startsWith('-')) {
    sign = rest[0] as '+' | '-';
    rest = rest.slice(1).trim();
  }

  let prefix: 'Rp' | '' = '';
  if (rest.startsWith('Rp')) {
    prefix = 'Rp';
    rest = rest.slice(2).trim();
  }

  return {
    sign,
    prefix,
    digits: rest,
    isDash: false,
    fullText: formatted,
  };
}
