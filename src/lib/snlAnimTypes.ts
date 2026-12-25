import type { SnlPlayerKey } from './snakesLadders';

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
