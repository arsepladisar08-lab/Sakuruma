export type SyiarPosterRatio = '4:5' | '9:16';

export interface SyiarCardInput {
  monthLabel: string;
  phaseTitle: string;
  levelNumber: number;
  levelBadge: string;
  txCountThisMonth: number;
  activeDaysThisMonth?: number;
  longestStreakDays?: number;
  xpPoints: number;
  ritualCompleted: boolean;
  gratitudeQuote: string;
  referralCode?: string | null;
  familiesHelpedCount?: number;
  aspectRatio?: SyiarPosterRatio;
}

/**
 * TAHAP 4.1 (v3.1.16) — Proteksi privasi nominal bawaan untuk kartu berbagi Syiar.
 * Secara otomatis menyamarkan angka mata uang / nominal sensitif (Rp, IDR, jt, rb, milyar)
 * apabila pengguna tidak sengaja menuliskannya pada kutipan syukur.
 */
export function sanitizeSyiarQuoteForPrivacy(rawQuote: string): string {
  const trimmed = String(rawQuote || '').trim();
  if (!trimmed) {
    return 'Pelan-pelan, tercatat rapi di rumah sendiri—menjaga ketenangan hati dan keberkahan rezeki.';
  }
  return trimmed
    .replace(/\b(?:rp|idr)\.?\s*\d[\d.,]*\s*(?:rb|ribu|jt|juta|m|miliar|milyar|k)?\b/gi, '[terjaga]')
    .replace(/\b\d[\d.,]*\s*(?:rupiah|ribu|rb|juta|jt|miliar|milyar)\b/gi, '[terjaga]')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Merender Kartu Syiar & Pencapaian (1080×1350 untuk 4:5 atau 1080×1920 untuk 9:16 WA/IG Story)
 * tanpa nominal uang sensitif agar aman dibagikan sebagai inspirasi kebaikan.
 */
export function renderSyiarAchievementCardDataUrl(input: SyiarCardInput): string | null {
  if (typeof document === 'undefined') return null;
  const ratio: SyiarPosterRatio = input.aspectRatio === '9:16' ? '9:16' : '4:5';
  const width = 1080;
  const height = ratio === '9:16' ? 1920 : 1350;
  const yOffset = ratio === '9:16' ? 210 : 0;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm paper canvas backdrop
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, width, height);

  // Soft warm ambient circles
  const g1 = ctx.createRadialGradient(180, 180 + yOffset * 0.4, 40, 180, 180 + yOffset * 0.4, 460);
  g1.addColorStop(0, 'rgba(174, 66, 31, 0.11)');
  g1.addColorStop(1, 'rgba(174, 66, 31, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  const g2 = ctx.createRadialGradient(900, height - 220, 40, 900, height - 220, 480);
  g2.addColorStop(0, 'rgba(30, 111, 80, 0.12)');
  g2.addColorStop(1, 'rgba(30, 111, 80, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  // Minimal hairline frame inset
  ctx.strokeStyle = '#E2D9CE';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  // Brand header
  ctx.fillStyle = '#AE421F';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SAKURUMA', 110, 152 + yOffset * 0.5);

  ctx.fillStyle = '#5C544D';
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Jejak Tenang · ${input.monthLabel}`, 110, 194 + yOffset * 0.5);

  // Main editorial headline
  ctx.fillStyle = '#231F1C';
  ctx.font = '700 64px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Alhamdulillah,', 110, 340 + yOffset);
  ctx.fillStyle = '#AE421F';
  ctx.fillText('rezeki tercatat rapi.', 110, 420 + yOffset);

  // Phase & Level pill line
  ctx.fillStyle = '#5C544D';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${input.phaseTitle}  ·  Level ${input.levelNumber} (${input.levelBadge})`,
    110,
    492 + yOffset
  );

  // Three privacy-safe real habit metric cards (zero Rupiah amounts!)
  const activeDays = Math.max(0, Math.round(input.activeDaysThisMonth ?? 0));
  const streakDays = Math.max(0, Math.round(input.longestStreakDays ?? 0));
  const metrics = [
    {
      label: 'HARI AKTIF CATAT',
      value: activeDays > 0 ? `${activeDays} hr` : `${input.txCountThisMonth}×`,
    },
    {
      label: streakDays >= 2 ? 'REKOR BERUNTUN' : 'CATATAN RAPI',
      value: streakDays >= 2 ? `${streakDays} hr` : `${input.txCountThisMonth}×`,
    },
    { label: 'RITUAL BULANAN', value: input.ritualCompleted ? 'Selesai' : 'Berjalan' },
  ];

  metrics.forEach((m, i) => {
    const x = 110 + i * 296;
    const y = 568 + yOffset;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, 268, 180);
    ctx.strokeStyle = '#E2D9CE';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 268, 180);

    ctx.fillStyle = '#5C544D';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(m.label, x + 28, y + 54);

    ctx.fillStyle = '#231F1C';
    ctx.font = '700 46px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(m.value, x + 28, y + 128);
  });

  // Gratitude quote block (sanitized for privacy by default)
  const quote = sanitizeSyiarQuoteForPrivacy(input.gratitudeQuote);
  const quoteY = 836 + yOffset;
  ctx.fillStyle = '#AE421F';
  ctx.fillRect(110, quoteY, 6, 150);

  ctx.fillStyle = '#231F1C';
  ctx.font = '500 32px "Plus Jakarta Sans", system-ui, sans-serif';
  const lines = wrapCanvasText(ctx, `"${quote}"`, 820).slice(0, 4);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 144, quoteY + 40 + idx * 46);
  });

  // Privacy reassurance & Syiar footer
  const footerDividerY = height - 220;
  ctx.strokeStyle = '#E2D9CE';
  ctx.beginPath();
  ctx.moveTo(110, footerDividerY);
  ctx.lineTo(970, footerDividerY);
  ctx.stroke();

  ctx.fillStyle = '#5C544D';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Tanpa nominal pribadi · Data transaksi tersimpan di Google Drive sendiri',
    110,
    footerDividerY + 54
  );

  const helpedCount = Math.max(0, Math.floor(input.familiesHelpedCount ?? 0));
  if (helpedCount > 0) {
    ctx.fillStyle = '#1E6F50';
    ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Sudah ada ${helpedCount} keluarga terbantu lewat kamu`, 110, footerDividerY + 96);
  } else if (input.referralCode) {
    ctx.fillStyle = '#AE421F';
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `Mulai gratis selamanya · Kode Syiar: ${input.referralCode}`,
      110,
      footerDividerY + 98
    );
  }

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
