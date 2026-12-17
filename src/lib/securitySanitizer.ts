// Utilitas pengerasan keamanan OWASP (A03 Formula Injection & A07 Production Sandbox Guard)

const FORMULA_PREFIX_RE = /^[\s]*[=+\-@\t\r]/;
const PURE_SIGNED_NUMBER_RE = /^[+-]?\d+(?:[.,]\d+)?$/;

/**
 * Menetralisir potensi CSV / Spreadsheet Formula Injection (OWASP A03).
 * String yang diawali '=', '+', '-', '@', tab, atau CR (kecuali angka murni)
 * diberi awalan petik tunggal (') agar Excel / Google Sheets memperlakukannya sebagai teks biasa.
 */
export function sanitizeFormulaCell(val: string | number | null | undefined): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '0';
  }
  const str = String(val ?? '');
  if (!str) return '';
  if (PURE_SIGNED_NUMBER_RE.test(str.trim())) {
    return str;
  }
  if (FORMULA_PREFIX_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Mengunci Mode Developer Sandbox pada build produksi (OWASP A07).
 * Di produksi (isProd = true), sandbox nonaktif total kecuali kunci eksplisit
 * VITE_DEV_SANDBOX_KEY disetel pada environment build.
 */
export function isDevSandboxAllowed(isProd: boolean, configuredDevKey?: string | null): boolean {
  if (!isProd) return true;
  return Boolean((configuredDevKey || '').trim().length >= 8);
}
