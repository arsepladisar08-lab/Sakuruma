import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  BOARD_ORDER,
  LADDERS,
  SNAKES,
  type SnlGameState,
  type SnakeGeometry,
  getLadderRenderGeometry,
  getSnakeRenderGeometry,
  getTileGridCoords,
} from '../../lib/snakesLadders';
import { MatIcon } from '../ui/StitchGraphics';
import { SPRING_PLAYFUL } from '../ui/MotionPrimitives';

const SNAKE_COLORS: Record<
  SnakeGeometry['palette'],
  { body: string; outline: string; spots: string; head: string; cheek: string }
> = {
  coral: {
    body: '#EB6B79',
    outline: '#B43849',
    spots: '#FFE2E6',
    head: '#E55264',
    cheek: '#FFB3BD',
  },
  plum: {
    body: '#8F6CE8',
    outline: '#5B3CB0',
    spots: '#EBE4FF',
    head: '#7E57DF',
    cheek: '#D8C7FF',
  },
  teal: {
    body: '#22B8A6',
    outline: '#107D70',
    spots: '#D8FBF5',
    head: '#18A695',
    cheek: '#9EF0E4',
  },
};

export interface SnakesLaddersBoardProps {
  state: SnlGameState;
  started: boolean;
  lastEventKind?: 'move' | 'ladder' | 'snake' | 'win' | null;
}

export function SnakesLaddersBoard({
  state,
  started,
  lastEventKind = null,
}: SnakesLaddersBoardProps) {
  const ladders = useMemo(() => getLadderRenderGeometry(100), []);
  const snakes = useMemo(() => getSnakeRenderGeometry(100), []);

  const suamiCoords = getTileGridCoords(state.positions.suami, 100);
  const istriCoords = getTileGridCoords(state.positions.istri, 100);
  const sameTile = state.positions.suami === state.positions.istri;

  // Offset slightly when both tokens share a tile so both remain clearly legible
  const suamiXPercent = ((suamiCoords.cx + (sameTile ? -16 : 0)) / 600) * 100;
  const suamiYPercent = ((suamiCoords.cy + (sameTile ? 10 : 12)) / 600) * 100;
  const istriXPercent = ((istriCoords.cx + (sameTile ? 16 : 0)) / 600) * 100;
  const istriYPercent = ((istriCoords.cy + (sameTile ? 10 : 12)) / 600) * 100;

  return (
    <div className="flex flex-col gap-3">
      {/* Playful Framed 6x6 Mini Board */}
      <div className="relative mx-auto w-full max-w-[450px] rounded-[24px] border-2 border-pastel-peach-line/80 bg-gradient-to-br from-pastel-butter/40 via-canvas to-pastel-sage/35 p-2 shadow-inner sm:p-2.5">
        <div
          role="grid"
          aria-label="Papan Ular Tangga 6 kali 6"
          className="relative aspect-square w-full select-none"
        >
          {/* Layer 1: 6x6 Playful Checkerboard Tiles */}
          <div className="grid h-full w-full grid-cols-6 grid-rows-6">
            {BOARD_ORDER.map((tile, idx) => {
              const row = Math.floor(idx / 6);
              const col = idx % 6;
              const isCheckerAlt = (row + col) % 2 === 1;
              const isStart = tile === 1;
              const isGoal = tile === 36;
              const ladderDest = LADDERS[tile];
              const snakeDest = SNAKES[tile];
              const isActiveTile =
                state.positions.suami === tile || state.positions.istri === tile;

              const tileTone = isGoal
                ? 'border-pastel-peach-line bg-pastel-peach text-pastel-peach-ink shadow-xs'
                : isStart
                ? 'border-pastel-sky-line bg-pastel-sky text-pastel-sky-ink'
                : ladderDest !== undefined
                ? 'border-pastel-sage-line bg-pastel-sage/85 text-pastel-sage-ink'
                : snakeDest !== undefined
                ? 'border-pastel-blush-line bg-pastel-blush/85 text-pastel-blush-ink'
                : isCheckerAlt
                ? 'border-line/70 bg-pastel-butter/30 text-muted dark:bg-elevated/80'
                : 'border-line/70 bg-surface/95 text-muted';

              return (
                <div key={tile} role="gridcell" className="p-[2px] sm:p-[3px]">
                  <div
                    className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border p-1 transition-all duration-200 sm:p-1.5 ${tileTone} ${
                      isActiveTile && started ? 'ring-2 ring-accent/45' : ''
                    }`}
                  >
                    <div className="relative z-10 flex items-start justify-between gap-0.5 leading-none">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-extrabold tabular-nums sm:text-xs">
                          {tile}
                        </span>
                        {isStart && (
                          <span className="text-[7px] font-extrabold uppercase tracking-wider opacity-85 sm:text-[8px]">
                            Mulai
                          </span>
                        )}
                        {isGoal && (
                          <span className="text-[7px] font-extrabold uppercase tracking-wider opacity-90 sm:text-[8px]">
                            Finis
                          </span>
                        )}
                      </div>
                      {isGoal && (
                        <MatIcon
                          name="emoji_events"
                          size={14}
                          filled
                          className="text-pastel-peach-ink"
                        />
                      )}
                      {isStart && (
                        <MatIcon
                          name="flag"
                          size={13}
                          filled
                          className="text-pastel-sky-ink"
                        />
                      )}
                      {ladderDest !== undefined && (
                        <span className="rounded bg-surface/85 px-1 py-[1px] text-[8px] font-extrabold text-pastel-sage-ink tabular-nums sm:text-[9px]">
                          ↑{ladderDest}
                        </span>
                      )}
                      {snakeDest !== undefined && (
                        <span className="rounded bg-surface/85 px-1 py-[1px] text-[8px] font-extrabold text-pastel-blush-ink tabular-nums sm:text-[9px]">
                          ↓{snakeDest}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Layer 2: Playful Illustrated SVG Ladders & Snakes Overlay */}
          <svg
            viewBox="0 0 600 600"
            aria-hidden="true"
            data-testid="snl-board-svg-assets"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
          >
            <defs>
              <filter id="snl-asset-shadow" x="-15%" y="-15%" width="130%" height="130%">
                <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#1E1815" floodOpacity="0.22" />
              </filter>
            </defs>

            {/* Wooden / Bamboo Ladders */}
            <g data-testid="snl-ladders-group" filter="url(#snl-asset-shadow)">
              {ladders.map((ladder) => (
                <g key={`ladder-${ladder.from}-${ladder.to}`} opacity="0.93">
                  {/* Rungs underneath rails */}
                  {ladder.rungs.map((r, i) => (
                    <g key={`rung-${ladder.from}-${i}`}>
                      <line
                        x1={r.x1}
                        y1={r.y1}
                        x2={r.x2}
                        y2={r.y2}
                        stroke="#7D4A1E"
                        strokeWidth="8"
                        strokeLinecap="round"
                      />
                      <line
                        x1={r.x1}
                        y1={r.y1}
                        x2={r.x2}
                        y2={r.y2}
                        stroke="#E7A858"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                      />
                    </g>
                  ))}

                  {/* Side Rail 1 */}
                  <line
                    x1={ladder.rail1.x1}
                    y1={ladder.rail1.y1}
                    x2={ladder.rail1.x2}
                    y2={ladder.rail1.y2}
                    stroke="#6B3C15"
                    strokeWidth="9.5"
                    strokeLinecap="round"
                  />
                  <line
                    x1={ladder.rail1.x1}
                    y1={ladder.rail1.y1}
                    x2={ladder.rail1.x2}
                    y2={ladder.rail1.y2}
                    stroke="#D98B38"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />

                  {/* Side Rail 2 */}
                  <line
                    x1={ladder.rail2.x1}
                    y1={ladder.rail2.y1}
                    x2={ladder.rail2.x2}
                    y2={ladder.rail2.y2}
                    stroke="#6B3C15"
                    strokeWidth="9.5"
                    strokeLinecap="round"
                  />
                  <line
                    x1={ladder.rail2.x1}
                    y1={ladder.rail2.y1}
                    x2={ladder.rail2.x2}
                    y2={ladder.rail2.y2}
                    stroke="#D98B38"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />

                  {/* Warm wood highlight sheen */}
                  <line
                    x1={ladder.rail1.x1}
                    y1={ladder.rail1.y1}
                    x2={ladder.rail1.x2}
                    y2={ladder.rail1.y2}
                    stroke="#FCE2B4"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                  <line
                    x1={ladder.rail2.x1}
                    y1={ladder.rail2.y1}
                    x2={ladder.rail2.x2}
                    y2={ladder.rail2.y2}
                    stroke="#FCE2B4"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                </g>
              ))}
            </g>

            {/* Playful Curved Illustrated Snakes */}
            <g data-testid="snl-snakes-group" filter="url(#snl-asset-shadow)">
              {snakes.map((snake) => {
                const pal = SNAKE_COLORS[snake.palette];
                return (
                  <g key={`snake-${snake.from}-${snake.to}`} opacity="0.94">
                    {/* Outer body outline */}
                    <path
                      d={snake.bodyPath}
                      fill="none"
                      stroke={pal.outline}
                      strokeWidth="18"
                      strokeLinecap="round"
                    />
                    {/* Main playful body */}
                    <path
                      d={snake.bodyPath}
                      fill="none"
                      stroke={pal.body}
                      strokeWidth="13"
                      strokeLinecap="round"
                    />
                    {/* Playful polka-dot / stripe pattern along spine */}
                    <path
                      d={snake.bellyDashPath}
                      fill="none"
                      stroke={pal.spots}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeDasharray="1 18"
                    />

                    {/* Cute rounded tail tip */}
                    <circle
                      cx={snake.tail.cx}
                      cy={snake.tail.cy}
                      r="4.5"
                      fill={pal.body}
                      stroke={pal.outline}
                      strokeWidth="2"
                    />

                    {/* Expressive Snake Head oriented along tangent */}
                    <g
                      transform={`translate(${snake.head.cx}, ${snake.head.cy}) rotate(${snake.headAngleDeg})`}
                    >
                      {/* Tiny playful forked tongue */}
                      <path
                        d="M 14 0 L 23 0 M 23 0 L 28 -4 M 23 0 L 28 4"
                        fill="none"
                        stroke="#EF4444"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Head oval */}
                      <ellipse
                        cx="2"
                        cy="0"
                        rx="14"
                        ry="11.5"
                        fill={pal.head}
                        stroke={pal.outline}
                        strokeWidth="2.5"
                      />
                      {/* Cute rosy cheeks */}
                      <circle cx="4" cy="-6.5" r="2.2" fill={pal.cheek} opacity="0.85" />
                      <circle cx="4" cy="6.5" r="2.2" fill={pal.cheek} opacity="0.85" />
                      {/* Big friendly eyes */}
                      <circle cx="7" cy="-4.5" r="4" fill="#FFFFFF" stroke={pal.outline} strokeWidth="1" />
                      <circle cx="7" cy="4.5" r="4" fill="#FFFFFF" stroke={pal.outline} strokeWidth="1" />
                      <circle cx="8.2" cy="-4.5" r="2" fill="#1F1917" />
                      <circle cx="8.2" cy="4.5" r="2" fill="#1F1917" />
                      <circle cx="9" cy="-5.2" r="0.8" fill="#FFFFFF" />
                      <circle cx="9" cy="3.8" r="0.8" fill="#FFFFFF" />
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Layer 3: Animated Gliding Player Pawns (Always crisp above snakes & ladders) */}
          <div className="pointer-events-none absolute inset-0 z-30">
            {/* Suami Pawn */}
            <motion.div
              animate={{
                left: `${suamiXPercent}%`,
                top: `${suamiYPercent}%`,
                scale:
                  started && !state.winner && state.turn === 'suami'
                    ? [1, 1.09, 1]
                    : 1,
              }}
              transition={{
                left: SPRING_PLAYFUL,
                top: SPRING_PLAYFUL,
                scale: {
                  duration: 1.8,
                  repeat: started && !state.winner && state.turn === 'suami' ? Infinity : 0,
                  ease: 'easeInOut',
                },
              }}
              style={{ transform: 'translate(-50%, -50%)' }}
              title="Pion Suami"
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              {started && !state.winner && state.turn === 'suami' && (
                <span className="absolute -inset-1.5 animate-ping rounded-full bg-accent/35" />
              )}
              <span
                className={`relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-accent text-xs font-extrabold text-accent-on shadow-lg sm:h-8 sm:w-8 ${
                  lastEventKind === 'ladder' && state.turn === 'istri'
                    ? 'ring-2 ring-pastel-sage-ink'
                    : ''
                }`}
              >
                S
              </span>
            </motion.div>

            {/* Istri Pawn */}
            <motion.div
              animate={{
                left: `${istriXPercent}%`,
                top: `${istriYPercent}%`,
                scale:
                  started && !state.winner && state.turn === 'istri'
                    ? [1, 1.09, 1]
                    : 1,
              }}
              transition={{
                left: SPRING_PLAYFUL,
                top: SPRING_PLAYFUL,
                scale: {
                  duration: 1.8,
                  repeat: started && !state.winner && state.turn === 'istri' ? Infinity : 0,
                  ease: 'easeInOut',
                },
              }}
              style={{ transform: 'translate(-50%, -50%)' }}
              title="Pion Istri"
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              {started && !state.winner && state.turn === 'istri' && (
                <span className="absolute -inset-1.5 animate-ping rounded-full bg-pastel-lavender-ink/35" />
              )}
              <span
                className={`relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-pastel-lavender-ink text-xs font-extrabold text-white shadow-lg sm:h-8 sm:w-8 ${
                  lastEventKind === 'ladder' && state.turn === 'suami'
                    ? 'ring-2 ring-pastel-sage-ink'
                    : ''
                }`}
              >
                I
              </span>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Playful Compact Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm border border-[#6B3C15] bg-[#D98B38]" />
          <span>Tangga Naik (3→14 · 9→21 · 19→31)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-full border border-[#B43849] bg-[#EB6B79]" />
          <span>Ular Turun (16→6 · 27→11 · 34→22)</span>
        </span>
      </div>
    </div>
  );
}
