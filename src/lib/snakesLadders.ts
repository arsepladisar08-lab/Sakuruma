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

export type SnlDeckMode = 'PASUTRI' | 'ANAK';

export const SNL_KIDS_CARDS: readonly SnlCardItem[] = [
  {
    card_id: 'snl_kids_1',
    type: 'Pertanyaan',
    tone: 'sky',
    prompt:
      'Kalau kamu punya celengan yang sudah penuh, hal seru atau berguna apa yang paling ingin kamu beli atau wujudkan?',
    hint: 'Ceritakan impianmu dengan semangat!',
  },
  {
    card_id: 'snl_kids_2',
    type: 'Tantangan',
    tone: 'butter',
    prompt:
      'Berikan tos paling kompak dan sebutkan 2 hal baik yang kamu syukuri dari keluarga hari ini!',
    hint: 'Boleh sambil senyum paling lebar!',
  },
  {
    card_id: 'snl_kids_3',
    type: 'Kebenaran',
    tone: 'peach',
    prompt:
      'Jajanan apa yang paling sering bikin kamu tergoda, padahal sebenarnya bisa disimpan dulu untuk ditabung?',
    hint: 'Jawab jujur sambil ketawa santai ya.',
  },
  {
    card_id: 'snl_kids_4',
    type: 'Guyonan',
    tone: 'sage',
    prompt:
      'Tebak-tebakan seru: Benda apa di rumah yang makin sering diisi uang receh malah makin berat tapi bikin hati ringan?',
    hint: 'Jawabannya mulai dari huruf C... Celengan!',
  },
  {
    card_id: 'snl_kids_5',
    type: 'Pernyataan',
    tone: 'lavender',
    prompt:
      'Pilih salah satu: lebih suka membantu memasak di dapur bersama atau membantu merapikan ruang keluarga?',
    hint: 'Sebutkan alasannya dengan ceria!',
  },
  {
    card_id: 'snl_kids_6',
    type: 'Tantangan',
    tone: 'butter',
    prompt:
      'Sebutkan 3 cara hemat listrik atau air di rumah yang bisa kamu lakukan sendiri mulai hari ini!',
    hint: 'Contoh: matikan lampu saat keluar kamar.',
  },
  {
    card_id: 'snl_kids_7',
    type: 'Pertanyaan',
    tone: 'sky',
    prompt:
      'Kalau kamu boleh berbagi makanan atau mainan ke teman atau tetangga, apa yang ingin kamu bagikan?',
    hint: 'Berbagi bikin hati hangat.',
  },
  {
    card_id: 'snl_kids_8',
    type: 'Guyonan',
    tone: 'sage',
    prompt:
      'Tirukan gaya kasir minimarket selama 10 detik: "Selamat datang, total belanjaannya satu senyuman!"',
    hint: 'Bikin semua pemain tertawa!',
  },
  {
    card_id: 'snl_kids_9',
    type: 'Kebenaran',
    tone: 'peach',
    prompt:
      'Kegiatan keluarga apa minggu ini yang paling bikin kamu senang dan ingin diulang lagi?',
    hint: 'Bisa jalan pagi, makan bareng, atau main bersama.',
  },
  {
    card_id: 'snl_kids_10',
    type: 'Pernyataan',
    tone: 'lavender',
    prompt:
      'Menurutmu, lebih penting membeli buku/alat belajar dulu atau mainan baru dulu? Kenapa?',
    hint: 'Belajar bedakan kebutuhan dan keinginan.',
  },
  {
    card_id: 'snl_kids_11',
    type: 'Tantangan',
    tone: 'butter',
    prompt:
      'Ucapkan "Terima kasih ya!" kepada orang tua atau saudara di sebelahmu sambil menyebutkan satu kebaikannya hari ini.',
    hint: 'Ucapan tulus membawa berkah.',
  },
  {
    card_id: 'snl_kids_12',
    type: 'Pertanyaan',
    tone: 'sky',
    prompt:
      'Kalau akhir pekan nanti kita liburan hemat tanpa keluar banyak uang, aktivitas apa yang paling seru menurutmu?',
    hint: 'Ide piknik teras atau main papan juga seru!',
  },
];

export function getSnlDeckCards(
  mode: SnlDeckMode,
  customCards: readonly SnlCardItem[] = []
): readonly SnlCardItem[] {
  if (mode === 'ANAK') {
    return SNL_KIDS_CARDS;
  }
  return [...customCards, ...SNL_CARDS];
}

export function getPlayerLabelForDeck(player: SnlPlayerKey, mode: SnlDeckMode): string {
  if (mode === 'ANAK') {
    return player === 'suami' ? 'Orang Tua' : 'Anak';
  }
  return player === 'suami' ? 'Suami' : 'Istri';
}

export function getPlayerBadgeLetterForDeck(player: SnlPlayerKey, mode: SnlDeckMode): string {
  if (mode === 'ANAK') {
    return player === 'suami' ? 'O' : 'A';
  }
  return player === 'suami' ? 'S' : 'I';
}

export function createInitialSnlState(): SnlGameState {
  return {
    positions: { suami: 1, istri: 1 },
    turn: 'suami',
    dice: 5,
    winner: null,
    eventText: 'Lempar dadu bergantian untuk melangkah & buka kartu kejutan!',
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
  const secureIdx = (): number => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] % pool.length;
    }
    return 0;
  };
  const idx = pickIndex
    ? Math.abs(Math.floor(pickIndex(pool.length))) % pool.length
    : secureIdx();
  return pool[idx] ?? pool[0];
}

export interface TileGridCoords {
  tile: number;
  row: number;
  col: number;
  cx: number;
  cy: number;
}

export interface LadderGeometry {
  from: number;
  to: number;
  start: TileGridCoords;
  end: TileGridCoords;
  rail1: { x1: number; y1: number; x2: number; y2: number };
  rail2: { x1: number; y1: number; x2: number; y2: number };
  rungs: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface SnakeGeometry {
  from: number;
  to: number;
  head: TileGridCoords;
  tail: TileGridCoords;
  bodyPath: string;
  bellyDashPath: string;
  headAngleDeg: number;
  palette: 'coral' | 'plum' | 'teal';
}

export function getTileGridCoords(tile: number, cellSize = 100): TileGridCoords {
  const clamped = Math.min(BOARD_SIZE, Math.max(1, Math.round(tile)));
  const index = BOARD_ORDER.indexOf(clamped);
  const safeIndex = index >= 0 ? index : BOARD_ORDER.length - 1;
  const row = Math.floor(safeIndex / 6);
  const col = safeIndex % 6;
  return {
    tile: clamped,
    row,
    col,
    cx: col * cellSize + cellSize / 2,
    cy: row * cellSize + cellSize / 2,
  };
}

export function getLadderRenderGeometry(cellSize = 100): LadderGeometry[] {
  const halfWidth = cellSize * 0.135;
  return Object.entries(LADDERS).map(([fromStr, to]) => {
    const from = Number(fromStr);
    const start = getTileGridCoords(from, cellSize);
    const end = getTileGridCoords(to, cellSize);

    // Slight horizontal breathing offset on vertical ladder 9->21 so coral snake head on 16 stays completely unobstructed
    const xShift = from === 9 ? -cellSize * 0.16 : 0;
    const startCx = start.cx + xShift;
    const endCx = end.cx + xShift;

    const dx = endCx - startCx;
    const dy = end.cy - start.cy;
    const len = Math.hypot(dx, dy) || 1;

    // Trim slightly from exact center so tile numbers & pawns breathe nicely
    const trim = cellSize * 0.14;
    const ux = dx / len;
    const uy = dy / len;
    const sx = startCx + ux * trim;
    const sy = start.cy + uy * trim;
    const ex = endCx - ux * trim;
    const ey = end.cy - uy * trim;

    // Perpendicular unit vector
    const px = -uy;
    const py = ux;

    const rail1 = {
      x1: Number((sx + px * halfWidth).toFixed(1)),
      y1: Number((sy + py * halfWidth).toFixed(1)),
      x2: Number((ex + px * halfWidth).toFixed(1)),
      y2: Number((ey + py * halfWidth).toFixed(1)),
    };
    const rail2 = {
      x1: Number((sx - px * halfWidth).toFixed(1)),
      y1: Number((sy - py * halfWidth).toFixed(1)),
      x2: Number((ex - px * halfWidth).toFixed(1)),
      y2: Number((ey - py * halfWidth).toFixed(1)),
    };

    const rungCount = Math.max(4, Math.round(len / (cellSize * 0.42)));
    const rungs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 1; i <= rungCount; i += 1) {
      const t = i / (rungCount + 1);
      const rx = sx + (ex - sx) * t;
      const ry = sy + (ey - sy) * t;
      rungs.push({
        x1: Number((rx + px * halfWidth).toFixed(1)),
        y1: Number((ry + py * halfWidth).toFixed(1)),
        x2: Number((rx - px * halfWidth).toFixed(1)),
        y2: Number((ry - py * halfWidth).toFixed(1)),
      });
    }

    return { from, to, start, end, rail1, rail2, rungs };
  });
}

const SNAKE_PALETTES: readonly SnakeGeometry['palette'][] = ['coral', 'plum', 'teal'];

export function getSnakeRenderGeometry(cellSize = 100): SnakeGeometry[] {
  return Object.entries(SNAKES).map(([fromStr, to], idx) => {
    const from = Number(fromStr);
    const head = getTileGridCoords(from, cellSize);
    const tail = getTileGridCoords(to, cellSize);

    // Per-snake artistic head/tail nudges & wave directions prevent crossing over ladders or sibling snake heads
    let hx = head.cx;
    let hy = head.cy + cellSize * 0.08;
    let tx = tail.cx;
    let ty = tail.cy - cellSize * 0.08;
    let waveSign = idx % 2 === 0 ? 1 : -1;
    let waveScale = 0.44;

    if (from === 16) {
      // Coral snake (16 -> 6): stay cleanly to the right of Ladder 9->21
      hx += cellSize * 0.18;
      hy += cellSize * 0.04;
      tx += cellSize * 0.04;
      ty += cellSize * 0.1;
      waveSign = -1;
      waveScale = 0.34;
    } else if (from === 27) {
      // Plum snake (27 -> 11): curve gracefully down-left clear of Teal 34->22 and Ladder 3->14
      hx -= cellSize * 0.16;
      hy += cellSize * 0.1;
      tx -= cellSize * 0.14;
      ty += cellSize * 0.08;
      waveSign = 1;
      waveScale = 0.42;
    } else if (from === 34) {
      // Teal snake (34 -> 22): curve gently to the right so it never crosses Plum snake head on 27
      hx += cellSize * 0.16;
      hy += cellSize * 0.06;
      tx += cellSize * 0.16;
      ty += cellSize * 0.06;
      waveSign = -1;
      waveScale = 0.42;
    }

    const dx = tx - hx;
    const dy = ty - hy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    // Perpendicular unit vector
    const px = -uy;
    const py = ux;
    const waveAmp = cellSize * waveScale * waveSign;

    const c1x = hx + dx * 0.28 + px * waveAmp;
    const c1y = hy + dy * 0.28 + py * waveAmp;
    const mx = hx + dx * 0.52;
    const my = hy + dy * 0.52;

    const bodyPath = `M ${hx.toFixed(1)} ${hy.toFixed(1)} Q ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)} T ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    // Tangent direction leaving the head (facing away from body curve)
    const headAngleDeg = Number(
      ((Math.atan2(hy - c1y, hx - c1x) * 180) / Math.PI).toFixed(1)
    );

    return {
      from,
      to,
      head: { ...head, cx: Number(hx.toFixed(1)), cy: Number(hy.toFixed(1)) },
      tail: { ...tail, cx: Number(tx.toFixed(1)), cy: Number(ty.toFixed(1)) },
      bodyPath,
      bellyDashPath: bodyPath,
      headAngleDeg,
      palette: SNAKE_PALETTES[idx % SNAKE_PALETTES.length],
    };
  });
}

/**
 * Menghasilkan titik-titik halus sepanjang garis tangga (untuk animasi pion naik tangga).
 */
export function sampleLadderLinePoints(
  fromTile: number,
  toTile: number,
  steps = 12,
  cellSize = 100
): Array<{ cx: number; cy: number }> {
  const start = getTileGridCoords(fromTile, cellSize);
  const end = getTileGridCoords(toTile, cellSize);
  const pts: Array<{ cx: number; cy: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({
      cx: start.cx + (end.cx - start.cx) * t,
      cy: start.cy + (end.cy - start.cy) * t,
    });
  }
  return pts;
}

/**
 * Menghasilkan titik-titik halus mengikuti kurva S ular (untuk animasi pion meluncur turun).
 */
export function sampleSnakeCurvePoints(
  fromTile: number,
  toTile: number,
  steps = 16,
  cellSize = 100
): Array<{ cx: number; cy: number }> {
  const head = getTileGridCoords(fromTile, cellSize);
  const tail = getTileGridCoords(toTile, cellSize);
  const dx = tail.cx - head.cx;
  const dy = tail.cy - head.cy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const amp = Math.min(42, Math.max(24, len * 0.17));

  const pts: Array<{ cx: number; cy: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Gelombang S lembut yang menempel pada tubuh ular SVG
    const wave = Math.sin(t * Math.PI * 2) * amp * Math.sin(t * Math.PI);
    pts.push({
      cx: head.cx + dx * t + nx * wave,
      cy: head.cy + dy * t + ny * wave,
    });
  }
  return pts;
}
