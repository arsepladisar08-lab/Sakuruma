export type GentleAlertSeverity = 'calm' | 'amber' | 'terracotta';

export interface GentleAlertStyle {
  severity: GentleAlertSeverity;
  wrapClass: string;
  badgeClass: string;
  badgeText: string;
  helperMessage: string;
}

export type SoftGateFeatureKey = 'voice' | 'receipt_scan' | 'trial_quota' | 'auto_drive';

export interface SoftGateEditorialCopy {
  badge: string;
  title: string;
  body: string;
  reassurance: string;
  ctaLabel: string;
  isExhausted: boolean;
}

/**
 * TAHAP 1.1 (v3.1.16) — Copywriting Soft-Gate bergaya editorial (Value-Before-Gate).
 * Tidak pernah memakai bahasa dingin "Fitur Terkunci", selalu menyebut manfaat konkret
 * dan menjamin seluruh data yang sudah dicatat tetap aman & dapat diakses.
 */
export function getSoftGateEditorialCopy(
  feature: SoftGateFeatureKey,
  remaining: number,
  limit: number
): SoftGateEditorialCopy {
  const safeRemaining = Math.max(0, Math.floor(remaining));
  const safeLimit = Math.max(1, Math.floor(limit));
  const isExhausted = safeRemaining <= 0;

  if (feature === 'voice') {
    if (!isExhausted) {
      return {
        badge: `Cicipan Suara AI · ${safeRemaining}/${safeLimit} tersisa`,
        title: `Tersisa ${safeRemaining}× cicipan gratis Catat Suara Gemini AI`,
        body: 'Hemat waktu pencatatan harian cukup lewat ucapan alami. Jika cocok, Anda bisa membuka akses tanpa batas dengan 1× bayar selamanya.',
        reassurance: 'Seluruh transaksi yang sudah dicatat tetap aman dan ketik manual selalu gratis selamanya.',
        ctaLabel: 'Lihat Paket Lifetime',
        isExhausted: false,
      };
    }
    return {
      badge: 'Cicipan Suara AI Selesai',
      title: `${safeLimit}× cicipan gratis Catat Suara AI sudah terpakai`,
      body: 'Praktis ya tinggal ucap langsung rapi? Buka Catat Suara Gemini AI tanpa batas, Google Drive 1-Klik, dan arsip seumur hidup untuk hingga 5 anggota serumah.',
      reassurance: 'Tenang — seluruh catatan lama Anda tetap aman dan pencatatan ketik manual tetap gratis selamanya.',
      ctaLabel: 'Lihat Paket Lifetime',
      isExhausted: true,
    };
  }

  if (feature === 'receipt_scan') {
    if (!isExhausted) {
      return {
        badge: `Scan Struk AI · ${safeRemaining}/${safeLimit} hari ini`,
        title: `Sisa ${safeRemaining}× scan struk AI hari ini`,
        body: 'Dengan Sakuruma Lifetime, kuota harian meningkat hingga 30× scan struk/hari sehingga belanja bulanan sekeluarga tercatat rapi dalam hitungan detik.',
        reassurance: 'Data struk dan transaksi yang sudah tersimpan tetap aman dan selalu dapat diakses.',
        ctaLabel: 'Lihat Paket Lifetime',
        isExhausted: false,
      };
    }
    return {
      badge: 'Kuota Harian Tercapai',
      title: 'Kuota scan struk AI gratis hari ini sudah penuh',
      body: 'Kuota gratis akan kembali segar besok, atau buka 30× scan struk/hari + Catat Suara Gemini AI selamanya tanpa tagihan bulanan.',
      reassurance: 'Seluruh transaksi dan riwayat Anda tetap aman serta dapat ditambah manual kapan saja.',
      ctaLabel: 'Lihat Paket Lifetime',
      isExhausted: true,
    };
  }

  if (feature === 'auto_drive') {
    return {
      badge: 'Kedaulatan Data · 1-Klik',
      title: 'Hubungkan Google Drive Pribadi secara Otomatis',
      body: 'Sakuruma membuatkan 1 folder & 1 Google Sheets langsung di Drive Anda tanpa salin kode, plus akses Catat Suara AI & arsip keluarga seumur hidup.',
      reassurance: 'Data uji coba Anda tetap aman, bisa diekspor CSV, dan jalur Google Sheets manual tetap gratis selamanya.',
      ctaLabel: 'Upgrade di Lynk.id',
      isExhausted: true,
    };
  }

  // trial_quota
  if (!isExhausted) {
    return {
      badge: `Ruang Uji Coba · ${safeRemaining}/${safeLimit} tersisa`,
      title: `Tersisa ${safeRemaining} slot transaksi di Mode Uji Coba`,
      body: 'Sambungkan ke Google Drive / Sheets pribadi Anda agar pencatatan tidak terbatas dan arsip keuangan tersimpan selamanya di rumah data sendiri.',
      reassurance: 'Seluruh catatan yang sudah Anda buat tetap utuh dan bisa dipindahkan otomatis tanpa hilang.',
      ctaLabel: 'Sambungkan Google Drive',
      isExhausted: false,
    };
  }
  return {
    badge: 'Batas Uji Coba Tercapai',
    title: 'Ruang uji coba 100 transaksi sudah penuh',
    body: 'Waktunya memindahkan arsip keuangan ke Google Drive pribadi Anda agar kapasitas tidak terbatas dan tetap menjadi milik Anda sepenuhnya.',
    reassurance: 'Tidak ada data yang dihapus — semua catatan lama tetap bisa dilihat, diekspor CSV, atau dipindahkan ke Google Sheets Anda.',
    ctaLabel: 'Pindahkan ke Google Drive',
    isExhausted: true,
  };
}

/**
 * TAHAP 9.2 — Peringatan bernuansa amber/terakota dengan bahasa lembut & tidak menuding.
 */
export function getSafeToSpendAlertStyle(
  tone: 'AMAN' | 'WASPADA' | 'KETAT'
): GentleAlertStyle {
  if (tone === 'AMAN') {
    return {
      severity: 'calm',
      wrapClass:
        'border-pastel-sage-line bg-pastel-sage/45 dark:border-emerald-700/40 dark:bg-emerald-950/25',
      badgeClass: 'bg-pastel-sage text-pastel-sage-ink',
      badgeText: 'Ritme Tenang',
      helperMessage: 'Ruang gerak masih lega. Tetap jaga ritme pelan-pelan.',
    };
  }

  if (tone === 'WASPADA') {
    return {
      severity: 'amber',
      wrapClass:
        'border-pastel-butter-line bg-pastel-butter/60 dark:border-amber-700/45 dark:bg-amber-950/25',
      badgeClass: 'bg-pastel-butter text-pastel-butter-ink',
      badgeText: 'Mulai Atur Ritme',
      helperMessage:
        'Ruang belanja mulai menipis. Yuk utamakan kebutuhan pokok dulu hingga akhir bulan.',
    };
  }

  return {
    severity: 'terracotta',
    wrapClass:
      'border-pastel-peach-line bg-pastel-peach/55 dark:border-orange-700/45 dark:bg-orange-950/25',
    badgeClass: 'bg-pastel-peach text-pastel-peach-ink',
    badgeText: 'Perlu Diatur Pelan',
    helperMessage:
      'Pengeluaran mendekati batas aman bulan ini. Tidak apa-apa — coba tinjau ulang pos prioritas dengan tenang.',
  };
}

export function getOverBudgetGentleCopy(categoryName: string, ratioPercent: number): string {
  if (ratioPercent >= 100) {
    return `Pos ${categoryName} sudah melampaui rencana (${Math.round(ratioPercent)}%). Tidak perlu panik — bisa disesuaikan dari pos lain yang masih lega.`;
  }
  if (ratioPercent >= 85) {
    return `Pos ${categoryName} mendekati batas rencana (${Math.round(ratioPercent)}%). Mari pelankan ritme belanja di pos ini.`;
  }
  return `Pos ${categoryName} masih dalam ritme aman (${Math.round(ratioPercent)}%).`;
}
