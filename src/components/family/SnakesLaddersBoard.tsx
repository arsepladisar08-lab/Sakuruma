import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BOARD_ORDER,
  LADDERS,
  SNAKES,
  type SnlGameState,
  type SnlPlayerKey,
  type SnakeGeometry,
  getLadderRenderGeometry,
  getSnakeRenderGeometry,
  getTileGridCoords,
} from '../../lib/snakesLadders';
import { MatIcon } from '../ui/StitchGraphics';
import { EASE_PREMIUM, SPRING_PLAYFUL } from '../ui/MotionPrimitives';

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

export type SnlAnimPhase =
  | 'idle'
  | 'hopping'
  | 'ladder_charge'
  | 'ladder_climb'
  | 'snake_bite'
  | 'snake_slide'
  | 'win';

export interface SnlAnimState {
  actor: SnlPlayerKey | null;
  phase: SnlAnimPhase;
  hopTick: number;
  trailTiles: number[];
  activeLadder: { from: number; to: number } | null;
  activeSnake: { from: number; to: number } | null;
  overrideCoords: { cx: number; cy: number } | null;
  bannerText: string | null;
}

export const INITIAL_SNL_ANIM: SnlAnimState = {
  actor: null,
  phase: 'idle',
  hopTick: 0,
  trailTiles: [],
  activeLadder: null,
  activeSnake: null,
  overrideCoords: null,
  bannerText: null,
};

// Deterministic premium particle burst geometry (zero Math.random)
const LADDER_SPARKLES = Array.from({ length: 20 }, (_, i) => {
  const angle = (i * 137.508 * Math.PI) / 180;
  const dist = 34 + (i % 5) * 18;
  return {
    id: i,
    dx: Math.round(Math.cos(angle) * dist),
    dy: Math.round(Math.sin(angle) * dist) - 18,
    size: 5 + (i % 3) * 3,
    delay: (i % 6) * 0.04,
    color: i % 3 === 0 ? '#FBBF24' : i % 3 === 1 ? '#34D399' : '#FEF08A',
  };
});

const SNAKE_SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * 144 * Math.PI) / 180;
  const dist = 28 + (i % 4) * 15;
  return {
    id: i,
    dx: Math.round(Math.cos(angle) * dist),
    dy: Math.round(Math.sin(angle) * dist) + 12,
    size: 5 + (i % 3) * 2,
    delay: (i % 5) * 0.035,
    color: i % 2 === 0 ? '#EF4444' : '#FB7185',
  };
});

const WIN_CONFETTI = Array.from({ length: 28 }, (_, i) => {
  const angle = (i * 128.5 * Math.PI) / 180;
  const dist = 55 + (i % 6) * 22;
  const palette = ['#F59E0B', '#10B981', '#EC4899', '#8B5CF6', '#3B82F6', '#F97316'];
  return {
    id: i,
    dx: Math.round(Math.cos(angle) * dist),
    dy: Math.round(Math.sin(angle) * dist) - 24,
    rot: (i * 47) % 360,
    color: palette[i % palette.length],
    delay: (i % 7) * 0.03,
  };
});

export interface SnakesLaddersBoardProps {
  state: SnlGameState;
  displayPositions?: Record<SnlPlayerKey, number>;
  started: boolean;
  lastEventKind?: 'move' | 'ladder' | 'snake' | 'win' | null;
  anim?: SnlAnimState;
}

export function SnakesLaddersBoard({
  state,
  displayPositions,
  started,
  lastEventKind = null,
  anim = INITIAL_SNL_ANIM,
}: SnakesLaddersBoardProps) {
  const ladders = useMemo(() => getLadderRenderGeometry(100), []);
  const snakes = useMemo(() => getSnakeRenderGeometry(100), []);

  const pos = displayPositions || state.positions;
  const baseSuamiCoords = getTileGridCoords(pos.suami, 100);
  const baseIstriCoords = getTileGridCoords(pos.istri, 100);

  const suamiCoords =
    anim.actor === 'suami' && anim.overrideCoords ? anim.overrideCoords : baseSuamiCoords;
  const istriCoords =
    anim.actor === 'istri' && anim.overrideCoords ? anim.overrideCoords : baseIstriCoords;

  const sameTile = pos.suami === pos.istri && !anim.overrideCoords;

  // Offset slightly when both tokens share a tile so both remain clearly legible
  const suamiXPercent = ((suamiCoords.cx + (sameTile ? -16 : 0)) / 600) * 100;
  const suamiYPercent = ((suamiCoords.cy + (sameTile ? 10 : 12)) / 600) * 100;
  const istriXPercent = ((istriCoords.cx + (sameTile ? 16 : 0)) / 600) * 100;
  const istriYPercent = ((istriCoords.cy + (sameTile ? 10 : 12)) / 600) * 100;

  const isLadderDrama = anim.phase === 'ladder_charge' || anim.phase === 'ladder_climb';
  const isSnakeDrama = anim.phase === 'snake_bite' || anim.phase === 'snake_slide';
  const isWinDrama = anim.phase === 'win';

  const burstAnchor =
    anim.actor === 'suami'
      ? { left: `${suamiXPercent}%`, top: `${suamiYPercent}%` }
      : { left: `${istriXPercent}%`, top: `${istriYPercent}%` };

  const renderPawn = (player: SnlPlayerKey, xPct: number, yPct: number) => {
    const isMovingActor = anim.actor === player && anim.phase !== 'idle';
    const isHopping = isMovingActor && anim.phase === 'hopping';
    const isLadderClimbing =
      isMovingActor && (anim.phase === 'ladder_charge' || anim.phase === 'ladder_climb');
    const isSnakeSliding =
      isMovingActor && (anim.phase === 'snake_bite' || anim.phase === 'snake_slide');
    const isIdleTurn =
      started && !state.winner && state.turn === player && anim.phase === 'idle';
    const isSuami = player === 'suami';

    const glideDuration =
      anim.phase === 'ladder_climb' || anim.phase === 'snake_slide'
        ? 0.055
        : isHopping
        ? 0.19
        : 0.35;

    return (
      <motion.div
        animate={{
          left: `${xPct}%`,
          top: `${yPct}%`,
        }}
        transition={
          anim.phase === 'ladder_climb' || anim.phase === 'snake_slide'
            ? { duration: glideDuration, ease: 'linear' }
            : isHopping
            ? { duration: glideDuration, ease: EASE_PREMIUM }
            : { left: SPRING_PLAYFUL, top: SPRING_PLAYFUL }
        }
        style={{ transform: 'translate(-50%, -50%)' }}
        title={isSuami ? 'Pion Suami' : 'Pion Istri'}
        className={`absolute -translate-x-1/2 -translate-y-1/2 ${
          isMovingActor ? 'z-40' : 'z-30'
        }`}
      >
        {/* Dynamic ground shadow that shrinks as pawn leaps */}
        <motion.span
          key={isHopping ? `sh-${player}-${anim.hopTick}` : `sh-${player}-idle`}
          animate={
            isHopping
              ? { scale: [1, 0.55, 1.15, 1], opacity: [0.32, 0.14, 0.36, 0.28] }
              : isLadderClimbing
              ? { scale: 0.65, opacity: 0.2 }
              : { scale: 1, opacity: 0.28 }
          }
          transition={{ duration: 0.2 }}
          className="absolute -bottom-1 left-1/2 h-2 w-6 -translate-x-1/2 rounded-full bg-ink/40 blur-[2px]"
        />

        {/* Radiant golden halo during ladder climb */}
        {isLadderClimbing && (
          <motion.span
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: [1, 1.65, 1.25], opacity: [0.85, 0.2, 0.75] }}
            transition={{ duration: 0.55, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -inset-2.5 rounded-full bg-gradient-to-tr from-amber-400 via-yellow-200 to-emerald-400 blur-[3px]"
          />
        )}

        {/* Crimson danger pulse during snake slide */}
        {isSnakeSliding && (
          <motion.span
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: [1, 1.6, 1], opacity: [0.85, 0.25, 0.85] }}
            transition={{ duration: 0.35, repeat: Infinity }}
            className="absolute -inset-2 rounded-full bg-rose-500/75 blur-[3px]"
          />
        )}

        {/* Active turn breathing ping */}
        {isIdleTurn && (
          <span
            className={`absolute -inset-1.5 animate-ping rounded-full ${
              isSuami ? 'bg-accent/35' : 'bg-pastel-lavender-ink/35'
            }`}
          />
        )}

        {/* Pawn Body with Parabolic Hop Arc / Ladder Float / Snake Dizzy Spin */}
        <motion.span
          key={isHopping ? `hop-${player}-${anim.hopTick}` : `pawn-${player}-${anim.phase}`}
          animate={
            isHopping
              ? {
                  y: [0, -22, 0],
                  scaleX: [1, 0.86, 1.16, 1],
                  scaleY: [1, 1.2, 0.84, 1],
                }
              : isLadderClimbing
              ? {
                  y: [0, -10, -4],
                  scale: [1, 1.28, 1.18],
                  rotate: [0, -10, 10, 0],
                }
              : isSnakeSliding
              ? {
                  y: [0, -6, 4, -4, 0],
                  scale: [1, 1.15, 0.92, 1.1, 1],
                  rotate: [0, -28, 28, -24, 24, 0],
                }
              : isIdleTurn
              ? { scale: [1, 1.09, 1], y: 0, rotate: 0 }
              : { scale: 1, y: 0, rotate: 0 }
          }
          transition={
            isHopping
              ? { duration: 0.21, ease: [0.22, 1, 0.36, 1] }
              : isLadderClimbing
              ? { duration: 0.5, repeat: Infinity, ease: 'easeInOut' }
              : isSnakeSliding
              ? { duration: 0.42, repeat: Infinity, ease: 'easeInOut' }
              : isIdleTurn
              ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.2 }
          }
          className={`relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface text-xs font-extrabold shadow-lg sm:h-8 sm:w-8 ${
            isSuami
              ? 'bg-accent text-accent-on'
              : 'bg-pastel-lavender-ink text-white'
          } ${
            isLadderClimbing
              ? 'ring-2 ring-amber-300 shadow-amber-400/50'
              : isSnakeSliding
              ? 'ring-2 ring-rose-400 shadow-rose-500/50'
              : lastEventKind === 'ladder' && state.turn !== player
              ? 'ring-2 ring-pastel-sage-ink'
              : ''
          }`}
        >
          {isSuami ? 'S' : 'I'}
        </motion.span>
      </motion.div>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Playful Framed 6x6 Mini Board with Dramatic Shake & Aura */}
      <motion.div
        animate={
          anim.phase === 'snake_bite'
            ? { x: [0, -8, 8, -6, 6, -3, 3, 0], rotate: [0, -1, 1, -0.7, 0.7, 0] }
            : isLadderDrama
            ? { scale: [1, 1.015, 1] }
            : { x: 0, rotate: 0, scale: 1 }
        }
        transition={{ duration: 0.45, ease: 'easeInOut' }}
        className={`relative mx-auto w-full max-w-[450px] overflow-hidden rounded-[24px] border-2 bg-gradient-to-br from-pastel-butter/40 via-canvas to-pastel-sage/35 p-2 shadow-inner transition-colors duration-300 sm:p-2.5 ${
          isLadderDrama
            ? 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.4)]'
            : isSnakeDrama
            ? 'border-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.38)]'
            : isWinDrama
            ? 'border-amber-400 shadow-[0_0_32px_rgba(245,158,11,0.45)]'
            : 'border-pastel-peach-line/80'
        }`}
      >
        {/* Dramatic Vignette Flash Overlay for Ladder / Snake */}
        <AnimatePresence>
          {isLadderDrama && (
            <motion.div
              key="ladder-vignette"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.45, 0.25] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45 }}
              className="pointer-events-none absolute inset-0 z-10 rounded-[22px] bg-[radial-gradient(circle_at_center,rgba(253,224,71,0.22),rgba(16,185,129,0.28))]"
            />
          )}
          {isSnakeDrama && (
            <motion.div
              key="snake-vignette"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.5, 0.2] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              className="pointer-events-none absolute inset-0 z-10 rounded-[22px] bg-[radial-gradient(circle_at_center,transparent_35%,rgba(239,68,68,0.34))]"
            />
          )}
        </AnimatePresence>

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
              const isActiveTile = pos.suami === tile || pos.istri === tile;
              const trailIdx = anim.trailTiles.indexOf(tile);
              const isTrailTile = trailIdx >= 0;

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
                      isTrailTile
                        ? anim.actor === 'suami'
                          ? 'ring-2 ring-amber-400 bg-amber-100/80 dark:bg-amber-900/40 scale-[1.03]'
                          : 'ring-2 ring-violet-400 bg-violet-100/80 dark:bg-violet-900/40 scale-[1.03]'
                        : isActiveTile && started
                        ? 'ring-2 ring-accent/45'
                        : ''
                    }`}
                  >
                    {/* Stepping ripple glow on visited tile */}
                    {isTrailTile && (
                      <motion.span
                        initial={{ opacity: 0.75, scale: 0.6 }}
                        animate={{ opacity: 0, scale: 1.5 }}
                        transition={{ duration: 0.55, ease: 'easeOut' }}
                        className={`pointer-events-none absolute inset-0 rounded-xl ${
                          anim.actor === 'suami' ? 'bg-amber-400/40' : 'bg-violet-400/40'
                        }`}
                      />
                    )}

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
              <filter id="snl-ladder-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#FBBF24" floodOpacity="0.95" />
              </filter>
              <filter id="snl-snake-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#EF4444" floodOpacity="0.9" />
              </filter>
            </defs>

            {/* Wooden / Bamboo Ladders */}
            <g data-testid="snl-ladders-group" filter="url(#snl-asset-shadow)">
              {ladders.map((ladder) => {
                const isHotLadder =
                  isLadderDrama &&
                  anim.activeLadder?.from === ladder.from &&
                  anim.activeLadder?.to === ladder.to;
                return (
                  <g
                    key={`ladder-${ladder.from}-${ladder.to}`}
                    opacity={isHotLadder ? '1' : '0.93'}
                    filter={isHotLadder ? 'url(#snl-ladder-glow)' : undefined}
                  >
                    {/* Golden Shimmer Energy Beam on Active Ladder */}
                    {isHotLadder && (
                      <motion.line
                        x1={(ladder.rail1.x1 + ladder.rail2.x1) / 2}
                        y1={(ladder.rail1.y1 + ladder.rail2.y1) / 2}
                        x2={(ladder.rail1.x2 + ladder.rail2.x2) / 2}
                        y2={(ladder.rail1.y2 + ladder.rail2.y2) / 2}
                        stroke="#FDE047"
                        strokeWidth="26"
                        strokeLinecap="round"
                        initial={{ opacity: 0.25 }}
                        animate={{ opacity: [0.3, 0.78, 0.3] }}
                        transition={{ duration: 0.45, repeat: Infinity }}
                      />
                    )}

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
                          stroke={isHotLadder ? '#FEF08A' : '#E7A858'}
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
                      stroke={isHotLadder ? '#FBBF24' : '#D98B38'}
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
                      stroke={isHotLadder ? '#FBBF24' : '#D98B38'}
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
                );
              })}
            </g>

            {/* Playful Curved Illustrated Snakes */}
            <g data-testid="snl-snakes-group" filter="url(#snl-asset-shadow)">
              {snakes.map((snake) => {
                const pal = SNAKE_COLORS[snake.palette];
                const isHotSnake =
                  isSnakeDrama &&
                  anim.activeSnake?.from === snake.from &&
                  anim.activeSnake?.to === snake.to;
                return (
                  <g
                    key={`snake-${snake.from}-${snake.to}`}
                    opacity={isHotSnake ? '1' : '0.94'}
                    filter={isHotSnake ? 'url(#snl-snake-glow)' : undefined}
                  >
                    {/* Outer body outline */}
                    <path
                      d={snake.bodyPath}
                      fill="none"
                      stroke={isHotSnake ? '#EF4444' : pal.outline}
                      strokeWidth={isHotSnake ? '21' : '18'}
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
                      <path
                        d="M 14 0 L 23 0 M 23 0 L 28 -4 M 23 0 L 28 4"
                        fill="none"
                        stroke="#EF4444"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <ellipse
                        cx="2"
                        cy="0"
                        rx="14"
                        ry="11.5"
                        fill={pal.head}
                        stroke={pal.outline}
                        strokeWidth="2.5"
                      />
                      <circle cx="4" cy="-6.5" r="2.2" fill={pal.cheek} opacity="0.85" />
                      <circle cx="4" cy="6.5" r="2.2" fill={pal.cheek} opacity="0.85" />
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

          {/* Layer 3: Animated Gliding & Hopping Player Pawns */}
          <div className="pointer-events-none absolute inset-0 z-30">
            {renderPawn('suami', suamiXPercent, suamiYPercent)}
            {renderPawn('istri', istriXPercent, istriYPercent)}
          </div>

          {/* Layer 4: Excessive Premium Particle Bursts & Dramatic Floating Ribbon Banner */}
          <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
            {/* Golden Ladder Sparkles */}
            <AnimatePresence>
              {isLadderDrama && (
                <div
                  key="ladder-particles"
                  style={{ left: burstAnchor.left, top: burstAnchor.top }}
                  className="absolute"
                >
                  {LADDER_SPARKLES.map((sp) => (
                    <motion.span
                      key={sp.id}
                      initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                      animate={{
                        x: sp.dx,
                        y: sp.dy,
                        scale: [0, 1.4, 0],
                        opacity: [1, 1, 0],
                      }}
                      transition={{ duration: 0.85, delay: sp.delay, ease: 'easeOut' }}
                      style={{
                        width: sp.size,
                        height: sp.size,
                        backgroundColor: sp.color,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                    />
                  ))}
                </div>
              )}

              {/* Crimson Snake Sparks */}
              {isSnakeDrama && (
                <div
                  key="snake-particles"
                  style={{ left: burstAnchor.left, top: burstAnchor.top }}
                  className="absolute"
                >
                  {SNAKE_SPARKS.map((sp) => (
                    <motion.span
                      key={sp.id}
                      initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                      animate={{
                        x: sp.dx,
                        y: sp.dy,
                        scale: [0, 1.25, 0],
                        opacity: [1, 0.9, 0],
                      }}
                      transition={{ duration: 0.72, delay: sp.delay, ease: 'easeOut' }}
                      style={{
                        width: sp.size,
                        height: sp.size,
                        backgroundColor: sp.color,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
                    />
                  ))}
                </div>
              )}

              {/* Victory Confetti */}
              {isWinDrama && (
                <div key="win-confetti" className="absolute left-1/2 top-1/3">
                  {WIN_CONFETTI.map((c) => (
                    <motion.span
                      key={c.id}
                      initial={{ x: 0, y: 0, scale: 0, rotate: 0, opacity: 1 }}
                      animate={{
                        x: c.dx,
                        y: c.dy + 40,
                        scale: [0, 1.2, 0.8],
                        rotate: c.rot,
                        opacity: [1, 1, 0],
                      }}
                      transition={{ duration: 1.1, delay: c.delay, ease: 'easeOut' }}
                      style={{ backgroundColor: c.color }}
                      className="absolute h-2.5 w-2 rounded-[2px]"
                    />
                  ))}
                </div>
              )}

              {/* Dramatic Floating Banner for Ladder / Snake / Win */}
              {anim.bannerText && (
                <motion.div
                  key={anim.bannerText}
                  initial={{ opacity: 0, scale: 0.72, y: 16 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.85, y: -14 }}
                  transition={SPRING_PLAYFUL}
                  className="absolute inset-x-4 top-1/2 -translate-y-1/2 flex justify-center"
                >
                  <div
                    className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-2 text-xs font-extrabold tracking-wide shadow-2xl backdrop-blur-md sm:text-sm ${
                      isLadderDrama
                        ? 'border-amber-300 bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-500 text-stone-950'
                        : isSnakeDrama
                        ? 'border-rose-300 bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 text-white'
                        : 'border-amber-300 bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 text-white'
                    }`}
                  >
                    <MatIcon
                      name={
                        isLadderDrama
                          ? 'trending_up'
                          : isSnakeDrama
                          ? 'warning'
                          : 'emoji_events'
                      }
                      size={18}
                      filled
                    />
                    <span>{anim.bannerText}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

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
