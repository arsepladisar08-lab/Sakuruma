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
 * Merender Kartu Syiar & Pencapaian (1080x1350 PNG) tanpa nominal uang sensitif
 * agar aman dibagikan ke WhatsApp Status / Instagram Story sebagai inspirasi kebaikan.
 */
export function renderSyiarAchievementCardDataUrl(input: SyiarCardInput): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm paper canvas backdrop
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, 1080, 1350);

  // Soft warm ambient circles
  const g1 = ctx.createRadialGradient(180, 180, 40, 180, 180, 420);
  g1.addColorStop(0, 'rgba(174, 66, 31, 0.11)');
  g1.addColorStop(1, 'rgba(174, 66, 31, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 1080, 1350);

  const g2 = ctx.createRadialGradient(900, 1140, 40, 900, 1140, 440);
  g2.addColorStop(0, 'rgba(30, 111, 80, 0.12)');
  g2.addColorStop(1, 'rgba(30, 111, 80, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 1080, 1350);

  // Minimal hairline frame inset
  ctx.strokeStyle = '#E2D9CE';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, 968, 1238);

  // Brand header
  ctx.fillStyle = '#AE421F';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SAKURUMA', 110, 152);

  ctx.fillStyle = '#5C544D';
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Jejak Tenang · ${input.monthLabel}`, 110, 194);

  // Main editorial headline
  ctx.fillStyle = '#231F1C';
  ctx.font = '700 64px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Alhamdulillah,', 110, 340);
  ctx.fillStyle = '#AE421F';
  ctx.fillText('rezeki tercatat rapi.', 110, 420);

  // Phase & Level pill line
  ctx.fillStyle = '#5C544D';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${input.phaseTitle}  ·  Level ${input.levelNumber} (${input.levelBadge})`, 110, 492);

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
    const y = 568;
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

  // Gratitude quote block
  const quote =
    input.gratitudeQuote.trim() ||
    'Pelan-pelan, tercatat rapi di rumah sendiri—menjaga ketenangan hati dan keberkahan rezeki.';
  ctx.fillStyle = '#AE421F';
  ctx.fillRect(110, 836, 6, 150);

  ctx.fillStyle = '#231F1C';
  ctx.font = '500 32px "Plus Jakarta Sans", system-ui, sans-serif';
  const lines = wrapCanvasText(ctx, `"${quote}"`, 820).slice(0, 4);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 144, 876 + idx * 46);
  });

  // Privacy reassurance & Syiar footer
  ctx.strokeStyle = '#E2D9CE';
  ctx.beginPath();
  ctx.moveTo(110, 1130);
  ctx.lineTo(970, 1130);
  ctx.stroke();

  ctx.fillStyle = '#5C544D';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Tanpa nominal pribadi · Data transaksi tersimpan di Google Drive sendiri', 110, 1184);

  const helpedCount = Math.max(0, Math.floor(input.familiesHelpedCount ?? 0));
  if (helpedCount > 0) {
    ctx.fillStyle = '#1E6F50';
    ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Sudah ada ${helpedCount} keluarga terbantu lewat kamu`, 110, 1226);
  } else if (input.referralCode) {
    ctx.fillStyle = '#AE421F';
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Mulai gratis selamanya · Kode Syiar: ${input.referralCode}`, 110, 1228);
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
