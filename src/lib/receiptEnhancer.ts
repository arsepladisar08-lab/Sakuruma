/**
 * Sakuruma — Penguat Gambar Struk & Pemecah Per-Item (TAHAP 11.1)
 *
 * - Menganalisis kecerahan & kontras foto struk gelap/redup lalu
 *   melakukan auto-contrast stretching yang aman pada Canvas sebelum dikirim ke AI.
 * - Menormalkan daftar item hasil scan agar tiap item punya nominal positif,
 *   kategori valid, dan selisih pembulatan/pajak tetap transparan.
 */

export interface AutoContrastParams {
  lowLum: number;
  highLum: number;
  meanLum: number;
  needsEnhancement: boolean;
  gamma: number;
}

export interface ScannedReceiptLineItem {
  id: string;
  name: string;
  amount: number;
  suggested_category_key: string;
}

/**
 * Menghitung parameter auto-contrast dari buffer piksel RGBA (pure & deterministik).
 * Foto gelap (meanLum < 120) atau berkontras rendah (highLum - lowLum < 140)
 * akan ditandai needsEnhancement = true dengan gamma pengangkat cahaya lembut.
 */
export function computeAutoContrastParams(rgba: Uint8ClampedArray): AutoContrastParams {
  if (rgba.length < 4) {
    return { lowLum: 0, highLum: 255, meanLum: 128, needsEnhancement: false, gamma: 1 };
  }

  const histogram = new Uint32Array(256);
  const pixelCount = Math.floor(rgba.length / 4);
  // Sampel maksimal ~20.000 piksel agar sangat cepat di ponsel
  const stride = Math.max(1, Math.floor(pixelCount / 20_000));
  let sampled = 0;
  let lumSum = 0;

  for (let p = 0; p < pixelCount; p += stride) {
    const idx = p * 4;
    const lum = Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
    histogram[lum] += 1;
    lumSum += lum;
    sampled += 1;
  }

  if (sampled === 0) {
    return { lowLum: 0, highLum: 255, meanLum: 128, needsEnhancement: false, gamma: 1 };
  }

  const meanLum = lumSum / sampled;
  const lowTarget = Math.floor(sampled * 0.02);
  const highTarget = Math.ceil(sampled * 0.98);

  let acc = 0;
  let lowLum = 0;
  for (let i = 0; i < 256; i++) {
    acc += histogram[i];
    if (acc >= lowTarget) {
      lowLum = i;
      break;
    }
  }

  acc = 0;
  let highLum = 255;
  for (let i = 0; i < 256; i++) {
    acc += histogram[i];
    if (acc >= highTarget) {
      highLum = i;
      break;
    }
  }

  const dynamicRange = Math.max(1, highLum - lowLum);
  const isDark = meanLum < 125;
  const isLowContrast = dynamicRange < 155;
  const needsEnhancement = isDark || isLowContrast;

  // Gamma < 1 mencerahkan area gelap secara halus tanpa membuat teks struk hilang
  const gamma = isDark ? (meanLum < 75 ? 0.62 : 0.78) : 0.92;

  return {
    lowLum,
    highLum,
    meanLum: Math.round(meanLum),
    needsEnhancement,
    gamma,
  };
}

/**
 * Menerapkan peregangan kontras & pengangkat kecerahan in-place pada buffer RGBA
 * agar foto struk gelap, redup, atau buram lebih mudah dibaca OCR/Gemini.
 */
export function applyAutoContrastToRgba(
  rgba: Uint8ClampedArray,
  params?: AutoContrastParams
): AutoContrastParams {
  const p = params ?? computeAutoContrastParams(rgba);
  if (!p.needsEnhancement) return p;

  const range = Math.max(16, p.highLum - p.lowLum);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const normalized = Math.max(0, Math.min(1, (v - p.lowLum) / range));
    const lifted = Math.pow(normalized, p.gamma);
    lut[v] = Math.round(lifted * 255);
  }

  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = lut[rgba[i]];
    rgba[i + 1] = lut[rgba[i + 1]];
    rgba[i + 2] = lut[rgba[i + 2]];
  }
  return p;
}

/**
 * Menormalkan daftar item dari hasil scan struk:
 * - Membuang item kosong / nominal <= 0
 * - Memastikan kategori cocok dengan daftar kategori aktif (atau fallback)
 * - Jika ada pajak/biaya lain yang membuat total struk > jumlah item, menambahkan baris penyesuaian
 *   agar total saat dipecah tetap konsisten dengan nominal struk.
 */
export function normalizeScannedLineItems(
  rawItems: unknown,
  totalAmount: number,
  fallbackCategoryKey: string,
  validCategoryKeys?: Iterable<string>
): ScannedReceiptLineItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const validSet = validCategoryKeys ? new Set(validCategoryKeys) : null;

  const cleaned: ScannedReceiptLineItem[] = [];
  rawItems.slice(0, 20).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const name = String(obj.name || obj.label || '').trim().slice(0, 70);
    const amount = Math.max(0, Math.round(Number(obj.amount || 0)));
    if (!name || amount <= 0) return;

    const rawCat = String(obj.suggested_category_key || '').trim();
    const categoryKey =
      rawCat && (!validSet || validSet.has(rawCat)) ? rawCat : fallbackCategoryKey;

    cleaned.push({
      id: `scan-item-${idx + 1}`,
      name,
      amount,
      suggested_category_key: categoryKey,
    });
  });

  if (cleaned.length === 0) return [];

  const sumItems = cleaned.reduce((acc, it) => acc + it.amount, 0);
  const diff = Math.round(totalAmount) - sumItems;
  if (totalAmount > 0 && diff >= 100 && diff <= totalAmount * 0.35) {
    cleaned.push({
      id: `scan-item-tax`,
      name: 'Pajak / biaya layanan / pembulatan',
      amount: diff,
      suggested_category_key: fallbackCategoryKey,
    });
  }

  return cleaned;
}
