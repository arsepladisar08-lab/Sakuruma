export type SnlPlayerKey = 'suami' | 'istri';

export type SnlCardCategory =
  | 'Kebenaran'
  | 'Tantangan'
  | 'Guyonan'
  | 'Pertanyaan'
  | 'Pernyataan';

export interface SnlCardItem {
  card_id: string;
  type: SnlCardCategory;
  tone: 'peach' | 'butter' | 'sage' | 'lavender' | 'sky';
  prompt: string;
  hint: string;
}

export interface SnlGameState {
  positions: Record<SnlPlayerKey, number>;
  turn: SnlPlayerKey;
  dice: number;
  winner: SnlPlayerKey | null;
  eventText: string;
}

export interface SnlTurnResolution {
  nextState: SnlGameState;
  actor: SnlPlayerKey;
  actorLabel: string;
  roll: number;
  rawLanding: number;
  finalTile: number;
  eventKind: 'move' | 'ladder' | 'snake' | 'win';
}

export const BOARD_SIZE = 36;

// 6x6 Zigzag Snakes & Ladders order (top row 36->31, bottom row 1->6)
export const BOARD_ORDER: readonly number[] = [
  36, 35, 34, 33, 32, 31,
  25, 26, 27, 28, 29, 30,
  24, 23, 22, 21, 20, 19,
  13, 14, 15, 16, 17, 18,
  12, 11, 10, 9, 8, 7,
  1, 2, 3, 4, 5, 6,
];

export const LADDERS: Readonly<Record<number, number>> = {
  3: 14,
  9: 21,
  19: 31,
};

export const SNAKES: Readonly<Record<number, number>> = {
  16: 6,
  27: 11,
  34: 22,
};

export const DICE_PIP_LAYOUTS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const SNL_CARDS: readonly SnlCardItem[] = [
  {
    card_id: 'snl_truth_1',
    type: 'Kebenaran',
    tone: 'peach',
    prompt:
      'Jujur, jajanan atau belanja impulsif apa bulan ini yang sebenarnya nggak terlalu perlu tapi bikin kamu senyum?',
    hint: 'Jawab jujur tanpa dihakimi ya!',
  },
  {
    card_id: 'snl_dare_1',
    type: 'Tantangan',
    tone: 'butter',
    prompt:
      'Peluk pasanganmu selama 15 detik tanpa bicara, lalu bisikkan satu hal yang kamu syukuri hari ini.',
    hint: 'Selesaikan tantangan langsung sekarang!',
  },
  {
    card_id: 'snl_joke_1',
    type: 'Guyonan',
    tone: 'sage',
    prompt:
      'Tebak-tebakan: Tanggal berapa yang paling disukai dompet keluarga? Tanggal muda atau tanggal tua yang diskonannya banyak?',
    hint: 'Wajib kasih alasan paling receh!',
  },
  {
    card_id: 'snl_question_1',
    type: 'Pertanyaan',
    tone: 'lavender',
    prompt:
      'Kalau tabungan darurat kita sudah aman 100%, pengalaman apa yang paling ingin kita wujudkan bersama tahun depan?',
    hint: 'Obrolan ringan soal mimpi keluarga.',
  },
  {
    card_id: 'snl_statement_1',
    type: 'Pernyataan',
    tone: 'sky',
    prompt:
      'Pernah atau tidak pernah: diam-diam cek saldo cuma buat mastiin angka aman sebelum tidur?',
    hint: 'Keduanya jawab bareng: Pernah / Tidak!',
  },
  {
    card_id: 'snl_dare_2',
    type: 'Tantangan',
    tone: 'butter',
    prompt: 'Pijat bahu pasangan selama 30 detik sambil sebutkan 3 sifat baiknya minggu ini.',
    hint: 'Hadiah kecil pelepas lelah.',
  },
  {
    card_id: 'snl_truth_2',
    type: 'Kebenaran',
    tone: 'peach',
    prompt:
      'Hal kecil apa dari pasangan yang diam-diam paling bikin kamu tenang saat pulang ke rumah?',
    hint: 'Ceritakan dengan jujur dan santai.',
  },
  {
    card_id: 'snl_joke_2',
    type: 'Guyonan',
    tone: 'sage',
    prompt:
      'Kalau keuangan rumah tangga kita jadi judul film, kira-kira judulnya apa minggu ini?',
    hint: 'Boleh komedi, drama, atau aksi!',
  },
  {
    card_id: 'snl_statement_2',
    type: 'Pernyataan',
    tone: 'sky',
    prompt:
      'Setuju atau tidak: ngopi berdua di teras rumah lebih seru daripada nongkrong mahal di kafe?',
    hint: 'Bahas santai pilihan masing-masing.',
  },
  {
    card_id: 'snl_question_2',
    type: 'Pertanyaan',
    tone: 'lavender',
    prompt:
      'Kebiasaan hemat kecil apa yang paling gampang kita coba bareng minggu depan tanpa merasa terbebani?',
    hint: 'Pilih yang santai tapi konsisten.',
  },
  {
    card_id: 'snl_dare_3',
    type: 'Tantangan',
    tone: 'butter',
    prompt:
      'Ucapkan terima kasih secara spesifik untuk satu pekerjaan rumah yang pasanganmu lakukan dalam 3 hari terakhir.',
    hint: 'Tatap matanya saat mengucapkan ya!',
  },
  {
    card_id: 'snl_truth_3',
    type: 'Kebenaran',
    tone: 'peach',
    prompt:
      'Kalau boleh jujur, pos anggaran mana yang paling sering bikin kamu deg-degan setiap akhir bulan?',
    hint: 'Biar kita bisa cari solusi bareng.',
  },
];

export function createInitialSnlState(): SnlGameState {
  return {
    positions: { suami: 1, istri: 1 },
    turn: 'suami',
    dice: 5,
    winner: null,
    eventText: 'Lempar dadu untuk melangkah & buka kartu kejutan dari database!',
  };
}

export function getPlayerLabel(player: SnlPlayerKey): string {
  return player === 'suami' ? 'Suami' : 'Istri';
}

export function resolveSnakesLaddersTurn(
  state: SnlGameState,
  rollInput: number
): SnlTurnResolution {
  const roll = Math.min(6, Math.max(1, Math.round(rollInput)));
  const actor = state.turn;
  const actorLabel = getPlayerLabel(actor);

  // If game already had a winner, start fresh from tile 1 on next roll
  const basePositions: Record<SnlPlayerKey, number> = state.winner
    ? { suami: 1, istri: 1 }
    : { ...state.positions };

  const rawLanding = Math.min(BOARD_SIZE, basePositions[actor] + roll);
  let finalTile = rawLanding;
  let eventKind: SnlTurnResolution['eventKind'] = 'move';
  let eventText = `${actorLabel} dapat dadu ${roll}, maju ke petak ${rawLanding}.`;

  if (LADDERS[rawLanding] !== undefined) {
    finalTile = LADDERS[rawLanding];
    eventKind = 'ladder';
    eventText = `${actorLabel} dapat dadu ${roll} & naik tangga ke petak ${finalTile}!`;
  } else if (SNAKES[rawLanding] !== undefined) {
    finalTile = SNAKES[rawLanding];
    eventKind = 'snake';
    eventText = `${actorLabel} dapat dadu ${roll}, kena ular dan turun ke petak ${finalTile}.`;
  } else if (finalTile === BOARD_SIZE) {
    eventKind = 'win';
    eventText = `${actorLabel} sampai di Petak 36! Menang!`;
  }

  const nextPositions: Record<SnlPlayerKey, number> = {
    ...basePositions,
    [actor]: finalTile,
  };
  const nextTurn: SnlPlayerKey = actor === 'suami' ? 'istri' : 'suami';
  const winner: SnlPlayerKey | null = finalTile === BOARD_SIZE ? actor : null;

  return {
    nextState: {
      positions: nextPositions,
      turn: nextTurn,
      dice: roll,
      winner,
      eventText,
    },
    actor,
    actorLabel,
    roll,
    rawLanding,
    finalTile,
    eventKind,
  };
}

export function pickTurnCard(
  cards: readonly SnlCardItem[],
  excludeCardId?: string | null,
  pickIndex?: (len: number) => number
): SnlCardItem {
  if (cards.length === 0) {
    return SNL_CARDS[0];
  }
  const pool =
    excludeCardId && cards.length > 1
      ? cards.filter((c) => c.card_id !== excludeCardId)
      : cards;
  const idx = pickIndex
    ? Math.abs(Math.floor(pickIndex(pool.length))) % pool.length
    : Math.floor(Math.random() * pool.length);
  return pool[idx] ?? pool[0];
}
