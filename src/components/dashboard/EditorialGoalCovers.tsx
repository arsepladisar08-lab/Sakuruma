import type { ReactElement } from 'react';

export type GoalCoverTheme = 'home' | 'sacred' | 'education' | 'emergency' | 'travel' | 'general';

const COVER_STORAGE_PREFIX = 'sakuruma_goal_cover_photo_v1:';

export function getGoalCoverTheme(title?: string | null): GoalCoverTheme {
  const t = String(title || '').toLowerCase();
  if (/(rumah|hunian|tanah|renov|properti|kpr|apartemen|kos|kontrak)/i.test(t)) return 'home';
  if (/(umrah|umroh|haji|qurban|kurban|masjid|wakaf|sedekah|zakat|ibadah|nikah|walimah)/i.test(t)) return 'sacred';
  if (/(sekolah|kuliah|pendidikan|anak|beasiswa|kursus|buku|laptop|belajar)/i.test(t)) return 'education';
  if (/(darurat|emergency|cadangan|aman|kesehatan|proteksi|jaga|pensiun)/i.test(t)) return 'emergency';
  if (/(libur|wisata|jalan|travel|mudik|kendaraan|motor|mobil|tiket)/i.test(t)) return 'travel';
  return 'general';
}

export function readGoalCoverPhoto(goalId: string): string | null {
  if (!goalId) return null;
  try {
    return window.localStorage.getItem(`${COVER_STORAGE_PREFIX}${goalId}`);
  } catch {
    return null;
  }
}

export function saveGoalCoverPhoto(goalId: string, dataUrl: string): boolean {
  if (!goalId || !dataUrl) return false;
  try {
    window.localStorage.setItem(`${COVER_STORAGE_PREFIX}${goalId}`, dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function clearGoalCoverPhoto(goalId: string): void {
  if (!goalId) return;
  try {
    window.localStorage.removeItem(`${COVER_STORAGE_PREFIX}${goalId}`);
  } catch {
    // ignore storage errors
  }
}

/**
 * Mengompres foto pilihan pengguna di sisi klien menjadi sampul 720px yang ringan
 * agar bisa langsung menghiasi Kartu Target Tabungan tanpa meninggalkan perangkat.
 */
export async function compressImageFileToCover(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar.'));
      el.src = objectUrl;
    });
    const maxW = 720;
    const maxH = 520;
    const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Ilustrasi sampul editorial bernuansa golden-hour (100% offline-ready PWA)
 * sebagai latar belakang foto-editorial untuk Kartu Target Tabungan.
 */
export function EditorialGoalCover({
  theme,
  className = 'h-full w-full',
}: {
  theme: GoalCoverTheme;
  className?: string;
}): ReactElement {
  if (theme === 'home') {
    return (
      <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="home-wall" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#EADBC8" />
            <stop offset="52%" stopColor="#D7BE9F" />
            <stop offset="100%" stopColor="#9A7858" />
          </linearGradient>
          <linearGradient id="home-sun" x1="15%" y1="0%" x2="80%" y2="95%">
            <stop offset="0%" stopColor="#FFF7E8" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#E6B980" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="home-wood" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8A5A3A" />
            <stop offset="100%" stopColor="#5C3A23" />
          </linearGradient>
        </defs>
        <rect width="600" height="420" fill="url(#home-wall)" />
        {/* Warm sunlit window frame */}
        <rect x="64" y="34" width="168" height="228" rx="4" fill="#F9F1E4" opacity="0.92" />
        <rect x="74" y="44" width="68" height="100" fill="#FCEFD8" />
        <rect x="152" y="44" width="70" height="100" fill="#F7E4C4" />
        <rect x="74" y="154" width="68" height="98" fill="#F4DFBD" />
        <rect x="152" y="154" width="70" height="98" fill="#EED3AA" />
        {/* Golden hour diagonal light beam */}
        <polygon points="74,44 222,44 430,420 175,420" fill="url(#home-sun)" />
        {/* Minimalist wooden credenza */}
        <rect x="332" y="254" width="218" height="84" rx="10" fill="url(#home-wood)" />
        <rect x="348" y="268" width="88" height="54" rx="6" fill="#73482B" opacity="0.7" />
        <rect x="448" y="268" width="86" height="54" rx="6" fill="#73482B" opacity="0.7" />
        {/* Indoor botanical plant */}
        <ellipse cx="292" cy="298" rx="28" ry="34" fill="#B6633D" />
        <rect x="268" y="268" width="48" height="12" rx="4" fill="#9D4F2D" />
        <path d="M292 268 C286 218 258 182 238 156 C272 174 294 205 296 268 Z" fill="#35684C" />
        <path d="M292 268 C298 208 326 168 352 148 C328 182 312 222 298 268 Z" fill="#254E38" />
        <path d="M292 268 C292 220 296 164 304 128 C312 168 308 220 296 268 Z" fill="#467E5D" />
        {/* Ceramic lamp on credenza */}
        <ellipse cx="484" cy="238" rx="18" ry="18" fill="#F3E7D7" />
        <path d="M460 222 L508 222 L498 188 L470 188 Z" fill="#FFF5E6" opacity="0.92" />
      </svg>
    );
  }

  if (theme === 'sacred') {
    return (
      <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="sacred-sky" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5DEC1" />
            <stop offset="50%" stopColor="#D7A778" />
            <stop offset="100%" stopColor="#7C5840" />
          </linearGradient>
          <radialGradient id="sacred-sun" cx="72%" cy="28%" r="42%">
            <stop offset="0%" stopColor="#FFF7E5" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#E6B980" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="600" height="420" fill="url(#sacred-sky)" />
        <rect width="600" height="420" fill="url(#sacred-sun)" />
        {/* Distant dome silhouette */}
        <path d="M350 265 C350 175 405 128 452 104 C499 128 554 175 554 265 Z" fill="#F6EBDC" opacity="0.86" />
        <rect x="449" y="78" width="6" height="32" fill="#D99B38" />
        <circle cx="452" cy="76" r="6" fill="#D99B38" />
        {/* Slender minaret */}
        <rect x="272" y="106" width="26" height="170" rx="4" fill="#EFE0CC" opacity="0.88" />
        <path d="M272 106 L285 68 L298 106 Z" fill="#D99B38" opacity="0.85" />
        {/* Foreground courtyard arches */}
        <path d="M0 420 L0 156 L236 156 L236 420 L190 420 L190 250 C190 202 156 176 118 164 C80 176 46 202 46 250 L46 420 Z" fill="#C9A27E" opacity="0.88" />
        <rect x="0" y="298" width="600" height="122" fill="#9E7654" opacity="0.52" />
      </svg>
    );
  }

  if (theme === 'education') {
    return (
      <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="edu-bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ECE3D5" />
            <stop offset="55%" stopColor="#CDB89E" />
            <stop offset="100%" stopColor="#7C634C" />
          </linearGradient>
        </defs>
        <rect width="600" height="420" fill="url(#edu-bg)" />
        {/* Warm wooden desk */}
        <rect x="0" y="256" width="600" height="164" fill="#9C6F49" />
        <rect x="0" y="256" width="600" height="14" fill="#B98B62" />
        {/* Stack of linen books */}
        <rect x="78" y="220" width="136" height="36" rx="6" fill="#325D47" />
        <rect x="92" y="188" width="118" height="32" rx="6" fill="#AE421F" />
        <rect x="108" y="160" width="96" height="28" rx="5" fill="#D99B38" />
        {/* Open journal */}
        <path d="M254 252 Q314 236 364 254 L364 316 Q314 298 254 314 Z" fill="#FAF4E9" />
        <path d="M364 254 Q414 236 474 252 L474 314 Q414 298 364 316 Z" fill="#F3E9D8" />
        {/* Brass desk lamp */}
        <path d="M474 256 L474 148 L428 118" stroke="#C59038" strokeWidth="8" strokeLinecap="round" fill="none" />
        <path d="M398 114 L446 134 L424 162 L386 142 Z" fill="#D99B38" />
        <polygon points="392,146 430,164 472,268 338,268" fill="#FFF4D6" opacity="0.28" />
      </svg>
    );
  }

  if (theme === 'emergency') {
    return (
      <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="em-bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#DCEAE3" />
            <stop offset="52%" stopColor="#8DB3A1" />
            <stop offset="100%" stopColor="#264E3D" />
          </linearGradient>
        </defs>
        <rect width="600" height="420" fill="url(#em-bg)" />
        {/* Calm botanical hill layers */}
        <path d="M0 288 Q160 218 320 272 T600 244 L600 420 L0 420 Z" fill="#2E5F49" opacity="0.55" />
        <path d="M0 326 Q210 268 410 318 T600 296 L600 420 L0 420 Z" fill="#1F4232" opacity="0.72" />
        {/* Warm sun disc */}
        <circle cx="456" cy="116" r="54" fill="#F9E7C4" opacity="0.82" />
        {/* Minimal protective leaf & vessel */}
        <path d="M126 270 C126 196 184 150 226 134 C220 198 186 248 126 270 Z" fill="#F5EFE8" opacity="0.24" />
        <path d="M126 270 C102 222 106 168 126 122 C154 166 156 222 126 270 Z" fill="#F5EFE8" opacity="0.18" />
      </svg>
    );
  }

  // 'travel' or 'general' warm golden horizon sanctuary
  return (
    <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gen-bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F3DFC8" />
          <stop offset="48%" stopColor="#D8986E" />
          <stop offset="100%" stopColor="#6D3D28" />
        </linearGradient>
      </defs>
      <rect width="600" height="420" fill="url(#gen-bg)" />
      <circle cx="448" cy="118" r="62" fill="#FFF4DE" opacity="0.72" />
      <path d="M0 276 Q170 214 342 268 T600 238 L600 420 L0 420 Z" fill="#9A5434" opacity="0.58" />
      <path d="M0 324 Q200 274 396 320 T600 294 L600 420 L0 420 Z" fill="#4B2A1C" opacity="0.68" />
    </svg>
  );
}

/**
 * Cincin progres warna Warm Ochre Gold (#D99B38) dengan latar kaca buram espresso
 * untuk sudut kanan atas Kartu Target Tabungan.
 */
export function EditorialProgressRing({
  percent,
  size = 64,
}: {
  percent: number;
  size?: number;
}): ReactElement {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center rounded-full bg-[#191715]/55 backdrop-blur-md"
      style={{ width: size, height: size }}
      aria-label={`Progres tabungan ${clamped} persen`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(245, 239, 232, 0.2)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E7B354"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <span className="absolute text-xs font-bold text-[#FAF7F2] tabular-nums">{clamped}%</span>
    </div>
  );
}
