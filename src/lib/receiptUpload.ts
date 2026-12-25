import { applyAutoContrastToRgba } from './receiptEnhancer';

export type UploadState = 'idle' | 'compressing' | 'uploading' | 'error' | 'done';

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_RAW_MB = 5;
const MAX_IMAGE_COMPRESSED_BYTES = 1024 * 1024; // ~1 MB target per gasly-ui W-08

export interface PreparedReceiptPayload {
  file_name: string;
  mime_type: string;
  base64_data: string;
  size_bytes: number;
  enhanced_for_ocr?: boolean;
}

export interface PrepareReceiptOptions {
  /** Aktifkan penguat kontras otomatis untuk foto struk gelap / miring sebelum Scan AI (TAHAP 11.1). */
  enhanceForOcr?: boolean;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas struk.'));
    reader.readAsDataURL(blob);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar struk tidak dapat diproses.'));
    img.src = dataUrl;
  });
}

export async function prepareReceiptFile(
  file: File,
  options?: PrepareReceiptOptions
): Promise<PreparedReceiptPayload> {
  if (!ALLOWED_MIMES.has(file.type)) {
    throw new Error('Format berkas tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.');
  }
  if (file.size > MAX_RAW_MB * 1024 * 1024) {
    throw new Error(`Ukuran berkas melebihi batas ${MAX_RAW_MB} MB.`);
  }

  if (file.type === 'application/pdf') {
    const dataUrl = await readAsDataUrl(file);
    const base64 = dataUrl.split(',')[1] || '';
    return {
      file_name: file.name,
      mime_type: file.type,
      base64_data: base64,
      size_bytes: file.size,
    };
  }

  const rawDataUrl = await readAsDataUrl(file);
  const enhanceForOcr = Boolean(options?.enhanceForOcr);

  if (file.size <= MAX_IMAGE_COMPRESSED_BYTES && !enhanceForOcr) {
    return {
      file_name: file.name,
      mime_type: file.type,
      base64_data: rawDataUrl.split(',')[1] || '',
      size_bytes: file.size,
    };
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = enhanceForOcr ? 1800 : 1600;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: enhanceForOcr });
  if (!ctx) throw new Error('Kanvas kompresi tidak tersedia di peramban ini.');
  ctx.drawImage(img, 0, 0, width, height);

  let enhanced = false;
  if (enhanceForOcr) {
    try {
      const imageData = ctx.getImageData(0, 0, width, height);
      const contrast = applyAutoContrastToRgba(imageData.data);
      if (contrast.needsEnhancement) {
        ctx.putImageData(imageData, 0, 0);
        enhanced = true;
      }
    } catch {
      // Jika kanvas dibatasi oleh browser, tetap lanjutkan dengan gambar asli
    }
  }

  // Jika gambar sudah <= 1MB dan tidak perlu pencerahan, gunakan payload asli agar kualitas terjaga
  if (file.size <= MAX_IMAGE_COMPRESSED_BYTES && !enhanced) {
    return {
      file_name: file.name,
      mime_type: file.type,
      base64_data: rawDataUrl.split(',')[1] || '',
      size_bytes: file.size,
      enhanced_for_ocr: false,
    };
  }

  let quality = 0.84;
  let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
  while (compressedDataUrl.length * 0.75 > MAX_IMAGE_COMPRESSED_BYTES && quality > 0.42) {
    quality -= 0.12;
    compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  const base64 = compressedDataUrl.split(',')[1] || '';
  const estimatedBytes = Math.round(base64.length * 0.75);
  return {
    file_name: file.name.replace(/\.[^.]+$/, '.jpg'),
    mime_type: 'image/jpeg',
    base64_data: base64,
    size_bytes: estimatedBytes,
    enhanced_for_ocr: enhanced,
  };
}
