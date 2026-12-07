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

export async function prepareReceiptFile(file: File): Promise<PreparedReceiptPayload> {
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
  if (file.size <= MAX_IMAGE_COMPRESSED_BYTES) {
    return {
      file_name: file.name,
      mime_type: file.type,
      base64_data: rawDataUrl.split(',')[1] || '',
      size_bytes: file.size,
    };
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = 1600;
  let width = img.width;
  let height = img.height;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas kompresi tidak tersedia di peramban ini.');
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
  while (compressedDataUrl.length * 0.75 > MAX_IMAGE_COMPRESSED_BYTES && quality > 0.4) {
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
  };
}
