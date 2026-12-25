/**
 * Sakuruma TAHAP 3.1 — Kalkulator Nominal Inline yang Aman
 * - Mengevaluasi ekspresi aritmetika sederhana (+, -, *, /, ×, ÷, tanda kurung)
 *   menggunakan recursive-descent parser murni.
 * - NOL `eval`, NOL `new Function`, batas panjang karakter ketat.
 * - Mendukung format angka Indonesia (mis. "18.500+12.000", "18500 + 12000", "3×25000").
 */

export interface SafeCalcResult {
  ok: boolean;
  value: number;
  hasOperator: boolean;
  normalizedExpression: string;
  error?: string;
}

const MAX_EXPRESSION_LENGTH = 64;

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export function hasArithmeticOperator(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  // Abaikan minus di depan saja; cek apakah ada operator di dalam ekspresi
  return /[+\-*/×÷xX()]/.test(trimmed.replace(/^-/, ''));
}

/**
 * Membersihkan input angka/ekspresi sebelum tokenisasi:
 * - Ganti ×/x -> *, ÷/: -> /
 * - Hapus pemisah ribuan titik di antara digit (mis. "18.500" -> "18500", "1.250.000" -> "1250000")
 * - Izinkan koma atau titik desimal jika diikuti 1-2 digit (mis. "12,5" -> "12.5")
 */
export function normalizeAmountExpression(raw: string): string {
  const s = String(raw || '')
    .trim()
    .replace(/Rp/gi, '')
    .replace(/\s+/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/[÷:]/g, '/');

  // Hapus pemisah ribuan gaya Indonesia: 1.000, 18.500, 1.250.000
  const withoutThousandDots = s.replace(/\d{1,3}(?:\.\d{3})+(?!\d)/g, (m) => m.replace(/\./g, ''));
  return withoutThousandDots.replace(/,/g, '.');
}

function tokenize(expr: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch >= '0' && ch <= '9') {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        if (expr[i] === '.') {
          dotCount += 1;
          if (dotCount > 1) return { ok: false, error: 'Format angka tidak valid.' };
        }
        numStr += expr[i];
        i += 1;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return { ok: false, error: 'Nominal terlalu besar.' };
      tokens.push({ type: 'num', value: val });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }

    return { ok: false, error: `Karakter "${ch}" tidak didukung.` };
  }
  return { ok: true, tokens };
}

export function evaluateSafeAmountExpression(raw: string): SafeCalcResult {
  const normalized = normalizeAmountExpression(raw);
  const hasOperator = hasArithmeticOperator(normalized);

  if (!normalized) {
    return { ok: true, value: 0, hasOperator: false, normalizedExpression: '' };
  }
  if (normalized.length > MAX_EXPRESSION_LENGTH) {
    return {
      ok: false,
      value: 0,
      hasOperator,
      normalizedExpression: normalized,
      error: 'Ekspresi terlalu panjang (maks. 64 karakter).',
    };
  }

  // Izinkan pengguna masih mengetik operator di akhir (mis. "18500+") -> evaluasi bagian valid sementara
  const cleanedForEval = normalized.replace(/[+\-*/]+$/, '');
  if (!cleanedForEval) {
    return { ok: true, value: 0, hasOperator, normalizedExpression: normalized };
  }

  const tokRes = tokenize(cleanedForEval);
  if (!tokRes.ok) {
    return {
      ok: false,
      value: 0,
      hasOperator,
      normalizedExpression: normalized,
      error: tokRes.error,
    };
  }

  const tokens = tokRes.tokens;
  let pos = 0;
  let depth = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      const next = peek();
      if (next && next.type === 'op' && (next.value === '+' || next.value === '-')) {
        consume();
        const right = parseTerm();
        left = next.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (true) {
      const next = peek();
      if (next && next.type === 'op' && (next.value === '*' || next.value === '/')) {
        consume();
        const right = parseFactor();
        if (next.value === '/') {
          if (right === 0) throw new Error('Tidak dapat membagi dengan nol.');
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseFactor = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Ekspresi belum lengkap.');

    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseFactor();
      return tok.value === '-' ? -val : val;
    }

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      depth += 1;
      if (depth > 8) throw new Error('Tanda kurung terlalu dalam.');
      consume();
      const val = parseExpression();
      const close = consume();
      if (!close || close.type !== 'rparen') {
        throw new Error('Tanda kurung penutup belum lengkap.');
      }
      depth -= 1;
      return val;
    }

    throw new Error('Format hitungan tidak valid.');
  };

  try {
    const result = parseExpression();
    if (pos < tokens.length) {
      return {
        ok: false,
        value: 0,
        hasOperator,
        normalizedExpression: normalized,
        error: 'Format hitungan tidak valid.',
      };
    }
    if (!Number.isFinite(result)) {
      return {
        ok: false,
        value: 0,
        hasOperator,
        normalizedExpression: normalized,
        error: 'Hasil hitungan di luar batas wajar.',
      };
    }
    const rounded = Math.round(result);
    if (rounded < 0) {
      return {
        ok: false,
        value: 0,
        hasOperator,
        normalizedExpression: normalized,
        error: 'Hasil hitungan tidak boleh negatif.',
      };
    }
    if (rounded > 999_999_999_999) {
      return {
        ok: false,
        value: 0,
        hasOperator,
        normalizedExpression: normalized,
        error: 'Nominal melebihi batas maksimum.',
      };
    }
    return {
      ok: true,
      value: rounded,
      hasOperator,
      normalizedExpression: normalized,
    };
  } catch (e) {
    return {
      ok: false,
      value: 0,
      hasOperator,
      normalizedExpression: normalized,
      error: e instanceof Error ? e.message : 'Format hitungan tidak valid.',
    };
  }
}

export function appendNumpadKey(currentRaw: string, key: string): string {
  const cur = String(currentRaw || '');
  if (key === 'C' || key === 'CLEAR') return '';
  if (key === 'BACKSPACE') return cur.slice(0, -1);

  if (key === '=') {
    const res = evaluateSafeAmountExpression(cur);
    return res.ok && res.value > 0 ? String(res.value) : cur;
  }

  if (key === '+' || key === '-' || key === '×' || key === '÷' || key === '*' || key === '/') {
    const mapped = key === '×' ? '*' : key === '÷' ? '/' : key;
    if (!cur) return '';
    // Ganti operator terakhir jika pengguna menekan operator dua kali berturut-turut
    if (/[+\-*/]$/.test(cur)) {
      return cur.slice(0, -1) + mapped;
    }
    if (cur.length >= MAX_EXPRESSION_LENGTH) return cur;
    return cur + mapped;
  }

  if (key === '000') {
    if (!cur || /[+\-*/]$/.test(cur)) return cur;
    if (cur.length + 3 > MAX_EXPRESSION_LENGTH) return cur;
    return cur + '000';
  }

  if (/^\d$/.test(key)) {
    if (cur.length >= MAX_EXPRESSION_LENGTH) return cur;
    // Hindari leading zero ganda seperti "00"
    if (cur === '0') return key;
    return cur + key;
  }

  return cur;
}
