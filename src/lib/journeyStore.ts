import { supabase } from './supabaseClient.ts';
import type { NavTab } from '../context/AppContext';

export type LifePhase = 'SINGLE' | 'NEWLYWED' | 'YOUNG_FAMILY' | 'PRIVACY_FIRST';
export type ExperienceLevel = 1 | 2 | 3 | 4;

export interface UserJourneyState {
  life_phase: LifePhase;
  starting_level: ExperienceLevel;
  current_level: ExperienceLevel;
  xp_points: number;
  completed_quests: string[];
  onboarding_completed_at: string | null;
  updated_at: string;
}

export interface LifePhaseOption {
  id: LifePhase;
  title: string;
  subtitle: string;
  icon: string;
  badge: string;
  tone: 'sage' | 'rose' | 'sky' | 'amber';
  highlights: string[];
}

export interface LevelMeta {
  level: ExperienceLevel;
  code: string;
  title: string;
  subtitle: string;
  badge: string;
  unlockedSummary: string[];
}

export interface JourneyQuest {
  id: string;
  level: ExperienceLevel;
  title: string;
  description: string;
  xp: number;
  targetTab?: NavTab;
}

export const LIFE_PHASE_OPTIONS: LifePhaseOption[] = [
  {
    id: 'SINGLE',
    title: 'Individu / Mandiri',
    subtitle: 'Merapikan cashflow pribadi, dana darurat 6x, dan persiapan masa depan.',
    icon: 'person',
    badge: 'Fokus Mandiri',
    tone: 'sky',
    highlights: ['Uang Aman Hari Ini', 'Dana Darurat & Target Nikah', 'Siap beralih ke Mode Serumah 1 klik'],
  },
  {
    id: 'NEWLYWED',
    title: 'Pasangan Baru Menikah',
    subtitle: 'Menyatukan ritme keuangan berdua dengan hangat tanpa drama.',
    icon: 'favorite',
    badge: 'Harmoni Berdua',
    tone: 'rose',
    highlights: ['Dompet Bersama & Pribadi', 'Halaman Berdua (Polaroid & Galeri)', 'RAB Awal Rumah Tangga'],
  },
  {
    id: 'YOUNG_FAMILY',
    title: 'Keluarga Muda & Anak',
    subtitle: 'Mengelola pos rutin, pendidikan anak, hingga perawatan aset rumah.',
    icon: 'diversity_3',
    badge: 'Serumah Lengkap',
    tone: 'sage',
    highlights: ['RAB Multi-Pos & Anggaran', 'Jadwal Perawatan Aset', 'Family Hub & Mode Anak'],
  },
];

/**
 * Status aplikasi murni (in-memory/UI only) untuk akun lama yang di DB/localStorage
 * masih menyimpan 'PRIVACY_FIRST'. Nilai ini TIDAK boleh ditulis ke Supabase
 * karena melanggar CHECK constraint (life_phase IN ('SINGLE','NEWLYWED','YOUNG_FAMILY','PRIVACY_FIRST')).
 */
export const NEEDS_PHASE_SELECTION = 'NEEDS_PHASE_SELECTION' as const;
export type AppLifePhaseStatus = LifePhase | typeof NEEDS_PHASE_SELECTION;

export function getAppLifePhaseStatus(phase: LifePhase | null | undefined): AppLifePhaseStatus {
  if (phase === 'PRIVACY_FIRST') return NEEDS_PHASE_SELECTION;
  return phase || 'NEWLYWED';
}

export function isLegacyPrivacyFirstPhase(phase: LifePhase | null | undefined): boolean {
  return phase === 'PRIVACY_FIRST';
}

export function getLifePhaseDisplayMeta(phase: LifePhase | null | undefined): {
  title: string;
  badge: string;
  needsSelection: boolean;
} {
  const found = LIFE_PHASE_OPTIONS.find((p) => p.id === phase);
  if (found) {
    return { title: found.title, badge: found.badge, needsSelection: false };
  }
  if (phase === 'PRIVACY_FIRST') {
    return {
      title: 'Pengguna Sakuruma',
      badge: 'Pilih Fase Baru',
      needsSelection: true,
    };
  }
  return {
    title: LIFE_PHASE_OPTIONS[1].title,
    badge: LIFE_PHASE_OPTIONS[1].badge,
    needsSelection: false,
  };
}

export const EXPERIENCE_LEVELS: LevelMeta[] = [
  {
    level: 1,
    code: 'NEW',
    title: 'Lv.1 — Baru Mulai',
    subtitle: 'Belum pernah atau sering berhenti di tengah jalan saat mencatat keuangan.',
    badge: 'Mode Tenang',
    unlockedSummary: ['Dasbor & Uang Aman Hari Ini', 'Catat Cepat 1-Baris (<3 detik)', 'Dompet & Target Awal'],
  },
  {
    level: 2,
    code: 'BEGINNER',
    title: 'Lv.2 — Pemula Tertata',
    subtitle: 'Sudah rutin mencatat pemasukan & pengeluaran, ingin mulai disiplin anggaran.',
    badge: 'Mulai Rapi',
    unlockedSummary: ['Semua fitur Lv.1', 'Halaman Anggaran & RAB', 'Inbox Draft & Scan Struk'],
  },
  {
    level: 3,
    code: 'INTERMEDIATE',
    title: 'Lv.3 — Terencana',
    subtitle: 'Terbiasa menyusun pos bulanan dan ingin merencanakan jadwal serta aset rumah.',
    badge: 'Terstruktur',
    unlockedSummary: ['Semua fitur Lv.2', 'Kalender Keuangan', 'Perawatan Aset & Family Hub'],
  },
  {
    level: 4,
    code: 'ADVANCE',
    title: 'Lv.4 — Mahir & Berkah',
    subtitle: 'Sudah terbiasa mengelola multi-dompet, otomatisasi, dan kontrol keluarga penuh.',
    badge: 'Master Sakuruma',
    unlockedSummary: ['Seluruh fitur Sakuruma aktif', 'Otomatisasi Drive & Gmail', 'Pengaturan Penuh'],
  },
];

export const JOURNEY_QUESTS: JourneyQuest[] = [
  // Level 1 -> Level 2
  {
    id: 'q_l1_first_tx',
    level: 1,
    title: 'Catat 1 transaksi pertamamu',
    description: 'Coba pakai Catat Cepat 1-Baris di atas (contoh: "kopi 25rb").',
    xp: 40,
    targetTab: 'dashboard',
  },
  {
    id: 'q_l1_three_tx',
    level: 1,
    title: 'Bangun ritme 3 transaksi tercatat',
    description: 'Catat minimal 3 transaksi agar Uang Aman Hari Ini makin akurat.',
    xp: 60,
    targetTab: 'transactions',
  },
  {
    id: 'q_l1_first_goal',
    level: 1,
    title: 'Tentukan 1 Target Tabungan',
    description: 'Buat 1 target (misal Dana Darurat atau Sedekah Kurban).',
    xp: 50,
    targetTab: 'goals',
  },
  // Level 2 -> Level 3
  {
    id: 'q_l2_first_budget',
    level: 2,
    title: 'Atur minimal 1 pos Anggaran',
    description: 'Tetapkan batas belanja bulanan supaya pengeluaran lebih tenang.',
    xp: 70,
    targetTab: 'budgets',
  },
  {
    id: 'q_l2_five_tx',
    level: 2,
    title: 'Capai 5 transaksi bulan ini',
    description: 'Konsistensi kecil setiap hari adalah kunci keuangan yang lega.',
    xp: 60,
    targetTab: 'transactions',
  },
  {
    id: 'q_l2_visit_drafts',
    level: 2,
    title: 'Kenali Inbox Draft / Scan Struk',
    description: 'Buka halaman Inbox Draft untuk melihat cara catat otomatis.',
    xp: 50,
    targetTab: 'drafts',
  },
  // Level 3 -> Level 4
  {
    id: 'q_l3_visit_calendar',
    level: 3,
    title: 'Cek Kalender Keuangan',
    description: 'Pantau ritme belanja harian & jadwal pengingat bulanan.',
    xp: 70,
    targetTab: 'calendar',
  },
  {
    id: 'q_l3_visit_maintenance',
    level: 3,
    title: 'Cek Halaman Perawatan Aset',
    description: 'Siapkan perawatan rumah/kendaraan sebelum jadi biaya mendadak.',
    xp: 80,
    targetTab: 'maintenance',
  },
  {
    id: 'q_l3_ten_tx_or_drive',
    level: 3,
    title: 'Hubungkan Google Drive atau catat 10 transaksi',
    description: 'Pegang kendali penuh data keuangan di Drive sendiri atau capai 10 transaksi.',
    xp: 100,
    targetTab: 'storage',
  },
];

const JOURNEY_STORAGE_PREFIX = 'sakuruma_journey_v29:';

export function getTabRequiredLevel(tab: NavTab): ExperienceLevel {
  switch (tab) {
    case 'dashboard':
    case 'transactions':
    case 'wallets':
    case 'goals':
    case 'couple':
    case 'storage':
      return 1;
    case 'budgets':
    case 'drafts':
      return 2;
    case 'calendar':
    case 'maintenance':
    case 'family':
      return 3;
    case 'settings':
      return 1; // Admin selalu bisa akses pengaturan ruang & akun
    default:
      return 1;
  }
}

export function isTabHiddenByLifePhase(tab: NavTab, phase: LifePhase): boolean {
  if (phase === 'SINGLE') {
    return tab === 'couple' || tab === 'family';
  }
  return false;
}

export function isTabUnlockedForJourney(
  tab: NavTab,
  journey: UserJourneyState | null,
  isAdmin = false
): { unlocked: boolean; requiredLevel: ExperienceLevel; hiddenByPhase: boolean } {
  if (!journey) {
    return { unlocked: true, requiredLevel: 1, hiddenByPhase: false };
  }
  const hiddenByPhase = isTabHiddenByLifePhase(tab, journey.life_phase);
  const requiredLevel = tab === 'settings' && isAdmin ? 1 : getTabRequiredLevel(tab);
  const unlocked = !hiddenByPhase && journey.current_level >= requiredLevel;
  return { unlocked, requiredLevel, hiddenByPhase };
}

export function getQuestsForLevel(level: ExperienceLevel): JourneyQuest[] {
  return JOURNEY_QUESTS.filter((q) => q.level === level);
}

export interface LiveProgressSignals {
  txCount: number;
  goalCount: number;
  budgetCount: number;
  isDriveConnected: boolean;
  visitedTabs?: NavTab[];
}

export function evaluateCompletedQuests(
  journey: UserJourneyState,
  signals: LiveProgressSignals
): string[] {
  const done = new Set<string>(journey.completed_quests || []);
  const visited = new Set<NavTab>(signals.visitedTabs || []);

  if (signals.txCount >= 1) done.add('q_l1_first_tx');
  if (signals.txCount >= 3) done.add('q_l1_three_tx');
  if (signals.goalCount >= 1) done.add('q_l1_first_goal');

  if (signals.budgetCount >= 1) done.add('q_l2_first_budget');
  if (signals.txCount >= 5) done.add('q_l2_five_tx');
  if (visited.has('drafts')) done.add('q_l2_visit_drafts');

  if (visited.has('calendar')) done.add('q_l3_visit_calendar');
  if (visited.has('maintenance')) done.add('q_l3_visit_maintenance');
  if (signals.isDriveConnected || signals.txCount >= 10) done.add('q_l3_ten_tx_or_drive');

  return Array.from(done);
}

/**
 * Naik level secara organik HANYA 1 tingkat jika seluruh misi pada level saat ini sudah tuntas.
 * Tidak ada shortcut untuk melangkahi level.
 */
export function advanceLevelIfEligible(
  journey: UserJourneyState,
  completedQuests: string[]
): { nextState: UserJourneyState; leveledUp: boolean } {
  const xp = completedQuests.reduce((acc, qid) => {
    const q = JOURNEY_QUESTS.find((item) => item.id === qid);
    return acc + (q ? q.xp : 0);
  }, 0);

  if (journey.current_level >= 4) {
    return {
      nextState: {
        ...journey,
        completed_quests: completedQuests,
        xp_points: xp,
        updated_at: new Date().toISOString(),
      },
      leveledUp: false,
    };
  }

  const currentQuests = getQuestsForLevel(journey.current_level);
  const allDone = currentQuests.length > 0 && currentQuests.every((q) => completedQuests.includes(q.id));

  if (!allDone) {
    return {
      nextState: {
        ...journey,
        completed_quests: completedQuests,
        xp_points: xp,
        updated_at: new Date().toISOString(),
      },
      leveledUp: false,
    };
  }

  const nextLevel = Math.min(4, journey.current_level + 1) as ExperienceLevel;
  return {
    nextState: {
      ...journey,
      current_level: nextLevel,
      completed_quests: completedQuests,
      xp_points: xp,
      updated_at: new Date().toISOString(),
    },
    leveledUp: true,
  };
}

export function createInitialJourneyState(
  lifePhase: LifePhase,
  startingLevel: ExperienceLevel
): UserJourneyState {
  const now = new Date().toISOString();
  // Misi dari level di bawah titik awal dianggap sudah dikuasai agar XP konsisten
  const inheritedQuests = JOURNEY_QUESTS.filter((q) => q.level < startingLevel).map((q) => q.id);
  const inheritedXp = JOURNEY_QUESTS.filter((q) => q.level < startingLevel).reduce((s, q) => s + q.xp, 0);
  return {
    life_phase: lifePhase,
    starting_level: startingLevel,
    current_level: startingLevel,
    xp_points: inheritedXp,
    completed_quests: inheritedQuests,
    onboarding_completed_at: now,
    updated_at: now,
  };
}

export function readCachedUserJourney(userId: string): UserJourneyState | null {
  if (!userId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${JOURNEY_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserJourneyState>;
    if (!parsed.life_phase || !parsed.current_level) return null;
    return {
      life_phase: parsed.life_phase,
      starting_level: (parsed.starting_level ?? parsed.current_level) as ExperienceLevel,
      current_level: parsed.current_level as ExperienceLevel,
      xp_points: Number(parsed.xp_points ?? 0),
      completed_quests: Array.isArray(parsed.completed_quests) ? parsed.completed_quests : [],
      onboarding_completed_at: parsed.onboarding_completed_at ?? null,
      updated_at: parsed.updated_at || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeCachedUserJourney(userId: string, state: UserJourneyState): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${JOURNEY_STORAGE_PREFIX}${userId}`, JSON.stringify(state));
  } catch {
    // Abaikan quota localStorage
  }
}

export function clearCachedUserJourney(userId: string): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${JOURNEY_STORAGE_PREFIX}${userId}`);
  } catch {
    // Abaikan error localStorage
  }
}

export function isSandboxJourneyUser(userId: string): boolean {
  return !userId || userId.startsWith('sim_') || userId.startsWith('usr_');
}

export async function loadUserJourney(userId: string): Promise<UserJourneyState | null> {
  const cached = readCachedUserJourney(userId);
  if (isSandboxJourneyUser(userId)) return cached;

  try {
    const { data, error } = await supabase
      .from('user_journey_state')
      .select('life_phase, starting_level, current_level, xp_points, completed_quests, onboarding_completed_at, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return cached;

    const remote: UserJourneyState = {
      life_phase: data.life_phase as LifePhase,
      starting_level: Math.min(4, Math.max(1, Number(data.starting_level || 1))) as ExperienceLevel,
      current_level: Math.min(4, Math.max(1, Number(data.current_level || 1))) as ExperienceLevel,
      xp_points: Number(data.xp_points || 0),
      completed_quests: Array.isArray(data.completed_quests) ? (data.completed_quests as string[]) : [],
      onboarding_completed_at: data.onboarding_completed_at ? String(data.onboarding_completed_at) : null,
      updated_at: String(data.updated_at || new Date().toISOString()),
    };
    writeCachedUserJourney(userId, remote);
    return remote;
  } catch {
    return cached;
  }
}

export async function saveUserJourney(userId: string, state: UserJourneyState): Promise<void> {
  writeCachedUserJourney(userId, state);
  if (isSandboxJourneyUser(userId)) return;

  try {
    await supabase.from('user_journey_state').upsert({
      user_id: userId,
      life_phase: (state.life_phase as string) === NEEDS_PHASE_SELECTION ? 'PRIVACY_FIRST' : state.life_phase,
      starting_level: state.starting_level,
      current_level: state.current_level,
      xp_points: state.xp_points,
      completed_quests: state.completed_quests,
      onboarding_completed_at: state.onboarding_completed_at,
      updated_at: state.updated_at || new Date().toISOString(),
    });
  } catch {
    // Tetap tersimpan di cache lokal jika tabel belum dimigrasi atau offline
  }
}

// ============================================================================
// SAFE-TO-SPEND ("UANG AMAN HARI INI") CALCULATOR
// ============================================================================

export interface SafeToSpendObligationInput {
  amount: number;
  is_paid?: boolean;
  included_in_budget?: boolean;
}

export interface SafeToSpendResult {
  safePerDay: number;
  safePerWeek: number;
  weekWindowDays: number;
  remainingPool: number;
  remainingDays: number;
  totalObligations: number;
  obligationsInBasis: number;
  rawBasis: number;
  netBasis: number;
  liquidAfterObligations: number;
  basisLabel: string;
  tone: 'AMAN' | 'WASPADA' | 'KETAT';
}

export function computeSafeToSpend(params: {
  monthKey: string;
  totalBudgetLimit: number;
  monthIncome: number;
  monthExpense: number;
  liquidBalance: number;
  obligations?: readonly SafeToSpendObligationInput[];
  unpaidObligationsTotal?: number;
  unpaidObligationsInBasis?: number;
  now?: Date;
}): SafeToSpendResult {
  const now = params.now || new Date();
  const [yStr, mStr] = (params.monthKey || '').split('-');
  const year = Number(yStr) || now.getFullYear();
  const monthIdx = (Number(mStr) || now.getMonth() + 1) - 1;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

  const isCurrentMonth = year === now.getFullYear() && monthIdx === now.getMonth();
  const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : daysInMonth;

  // Hitung total kewajiban (tagihan + setoran target + pos berbagi) yang belum lunas bulan ini
  let computedTotalObligations = 0;
  let computedObligationsInBasis = 0;
  if (Array.isArray(params.obligations)) {
    for (const item of params.obligations) {
      if (item.is_paid) continue;
      const amt = Math.max(0, Math.round(Number(item.amount || 0)));
      computedTotalObligations += amt;
      if (item.included_in_budget !== false) {
        computedObligationsInBasis += amt;
      }
    }
  }

  const totalObligations =
    typeof params.unpaidObligationsTotal === 'number'
      ? Math.max(0, Math.round(params.unpaidObligationsTotal))
      : computedTotalObligations;

  const obligationsInBasisRaw =
    typeof params.unpaidObligationsInBasis === 'number'
      ? Math.max(0, Math.round(params.unpaidObligationsInBasis))
      : computedObligationsInBasis;

  let rawBasis = 0;
  let basisLabel = 'sisa anggaran bulan ini';
  let usesLiquidAsBasis = false;

  if (params.totalBudgetLimit > 0) {
    rawBasis = params.totalBudgetLimit - params.monthExpense;
    basisLabel = 'sisa anggaran bulan ini';
  } else if (params.monthIncome > 0) {
    // Sisihkan 20% sebagai penyangga aman otomatis jika user belum set anggaran
    const spendableIncome = Math.round(params.monthIncome * 0.8);
    rawBasis = spendableIncome - params.monthExpense;
    basisLabel = '80% pemasukan bulan ini (20% disisihkan)';
  } else {
    rawBasis = params.liquidBalance;
    basisLabel = 'saldo cair dompet aktif';
    usesLiquidAsBasis = true;
  }

  // Jika dasar jatuh ke saldo cair, semua kewajiban belum dibayar masih ada di dalam saldo cair
  const obligationsInBasis = usesLiquidAsBasis
    ? totalObligations
    : Math.min(totalObligations, obligationsInBasisRaw);

  const netBasis = Math.round(rawBasis - obligationsInBasis);
  const liquidAfterObligations = Math.round(params.liquidBalance - totalObligations);
  const remainingPool = Math.max(0, Math.min(netBasis, liquidAfterObligations));
  const safePerDay = Math.max(0, Math.floor(remainingPool / remainingDays));
  const weekWindowDays = Math.min(7, remainingDays);
  const safePerWeek = safePerDay * weekWindowDays;

  let tone: 'AMAN' | 'WASPADA' | 'KETAT' = 'AMAN';
  if (remainingPool <= 0 || safePerDay < 35000) {
    tone = 'KETAT';
  } else if (safePerDay < 100000) {
    tone = 'WASPADA';
  }

  return {
    safePerDay,
    safePerWeek,
    weekWindowDays,
    remainingPool,
    remainingDays,
    totalObligations,
    obligationsInBasis,
    rawBasis: Math.round(rawBasis),
    netBasis,
    liquidAfterObligations,
    basisLabel,
    tone,
  };
}

// ============================================================================
// CATAT CEPAT 1-BARIS (< 3 DETIK) PARSER
// Contoh: "kopi kenangan 28rb bca", "+gaji 8.5jt mandiri", "sedekah subuh 20k"
// ============================================================================

export interface ParsedQuickTx {
  tx_type: 'EXPENSE' | 'INCOME';
  amount: number;
  note: string;
  walletHint: string | null;
  categoryKey: string;
}

const WALLET_KEYWORDS = [
  'bca',
  'mandiri',
  'bri',
  'bni',
  'bsi',
  'seabank',
  'jago',
  'gopay',
  'ovo',
  'dana',
  'shopeepay',
  'qris',
  'tunai',
  'cash',
  'dompet',
];

export function parseQuickTxLine(rawInput: string): ParsedQuickTx | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  let working = trimmed;
  let txType: 'EXPENSE' | 'INCOME' = 'EXPENSE';

  if (/^\+/.test(working) || /^(masuk|terima|gaji|bonus|pendapatan|freelance)\b/i.test(working)) {
    txType = 'INCOME';
    working = working.replace(/^\+\s*/, '');
  }

  // Tangkap nominal seperti 28rb, 25k, 1.5jt, 1,5jt, 50.000, 150000
  const amountRegex = /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b|(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,})\b/i;
  const match = working.match(amountRegex);
  if (!match) return null;

  let amount = 0;
  if (match[1] && match[2]) {
    const base = Number(match[1].replace(',', '.'));
    const unit = match[2].toLowerCase();
    const mult = unit.startsWith('j') ? 1_000_000 : 1_000;
    amount = Math.round(base * mult);
  } else if (match[3]) {
    amount = Math.round(Number(match[3].replace(/[.,]/g, '')) || 0);
  }

  if (!Number.isFinite(amount) || amount <= 0) return null;

  const withoutAmount = working.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
  const tokens = withoutAmount.split(' ').filter(Boolean);

  let walletHint: string | null = null;
  const noteTokens: string[] = [];
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (!walletHint && WALLET_KEYWORDS.includes(low)) {
      walletHint = low;
    } else {
      noteTokens.push(tok);
    }
  }

  const rawNote = noteTokens.join(' ').trim() || (txType === 'INCOME' ? 'Pemasukan cepat' : 'Pengeluaran cepat');
  const note = rawNote.charAt(0).toUpperCase() + rawNote.slice(1);

  const lowerAll = trimmed.toLowerCase();
  let categoryKey = txType === 'INCOME' ? 'gaji_bulanan' : 'spending_lainnya';
  if (txType === 'INCOME') {
    if (/\b(freelance|proyek|bonus|komisi|jualan)\b/.test(lowerAll)) categoryKey = 'penghasilan_tambahan';
  } else if (/\b(sedekah|infak|infaq|zakat|wakaf|masjid|yatim)\b/.test(lowerAll)) {
    categoryKey = 'sedekah_zakat';
  } else if (/\b(kopi|coffee|makan|sarapan|nasi|bakso|mie|jajan|gofood|grabfood|cafe|resto|minum)\b/.test(lowerAll)) {
    categoryKey = 'makan_minum';
  } else if (/\b(bensin|pertalite|pertamax|spbu|gojek|grab|parkir|tol|kereta|ojol)\b/.test(lowerAll)) {
    categoryKey = 'transportasi';
  } else if (/\b(belanja|pasar|sayur|alfamart|indomaret|superindo|beras|sembako|galon)\b/.test(lowerAll)) {
    categoryKey = 'belanja_bulanan';
  } else if (/\b(listrik|pln|pdam|air|wifi|internet|pulsa|kuota|tagihan)\b/.test(lowerAll)) {
    categoryKey = 'tagihan_rumah';
  } else if (/\b(obat|apotek|dokter|klinik|vitamin)\b/.test(lowerAll)) {
    categoryKey = 'kesehatan';
  } else if (/\b(spp|sekolah|buku|les|bimbel|anak)\b/.test(lowerAll)) {
    categoryKey = 'pendidikan_anak';
  }

  return {
    tx_type: txType,
    amount,
    note,
    walletHint,
    categoryKey,
  };
}
