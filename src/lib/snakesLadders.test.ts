import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_ORDER,
  BOARD_SIZE,
  DICE_PIP_LAYOUTS,
  LADDERS,
  SNAKES,
  SNL_CARDS,
  createInitialSnlState,
  getLadderRenderGeometry,
  getSnakeRenderGeometry,
  getTileGridCoords,
  pickTurnCard,
  resolveSnakesLaddersTurn,
} from './snakesLadders.ts';

test('BOARD_ORDER contains exactly 36 unique zigzag tiles from 1 to 36', () => {
  assert.equal(BOARD_ORDER.length, BOARD_SIZE);
  assert.equal(new Set(BOARD_ORDER).size, BOARD_SIZE);
  assert.equal(BOARD_ORDER[0], 36);
  assert.equal(BOARD_ORDER[5], 31);
  assert.equal(BOARD_ORDER[30], 1);
  assert.equal(BOARD_ORDER[35], 6);
});

test('resolveSnakesLaddersTurn handles normal move, ladder climb, snake slide, and win', () => {
  const initial = createInitialSnlState();

  // Suami moves from 1 + 2 = 3 -> ladder up to 14
  const ladderRes = resolveSnakesLaddersTurn(initial, 2);
  assert.equal(ladderRes.eventKind, 'ladder');
  assert.equal(ladderRes.rawLanding, 3);
  assert.equal(ladderRes.finalTile, LADDERS[3]);
  assert.equal(ladderRes.nextState.positions.suami, 14);
  assert.equal(ladderRes.nextState.turn, 'istri');

  // Istri moves from 14 + 2 = 16 -> snake down to 6
  const snakeStart = {
    ...ladderRes.nextState,
    positions: { suami: 14, istri: 14 },
    turn: 'istri' as const,
  };
  const snakeRes = resolveSnakesLaddersTurn(snakeStart, 2);
  assert.equal(snakeRes.eventKind, 'snake');
  assert.equal(snakeRes.rawLanding, 16);
  assert.equal(snakeRes.finalTile, SNAKES[16]);
  assert.equal(snakeRes.nextState.positions.istri, 6);
  assert.equal(snakeRes.nextState.turn, 'suami');

  // Suami reaches 36 and wins (clamped at 36)
  const winStart = {
    ...snakeRes.nextState,
    positions: { suami: 33, istri: 6 },
    turn: 'suami' as const,
  };
  const winRes = resolveSnakesLaddersTurn(winStart, 5);
  assert.equal(winRes.eventKind, 'win');
  assert.equal(winRes.finalTile, 36);
  assert.equal(winRes.nextState.winner, 'suami');
});

test('DICE_PIP_LAYOUTS maps 1..6 to exact number of pips', () => {
  for (let face = 1; face <= 6; face += 1) {
    assert.equal(DICE_PIP_LAYOUTS[face].length, face);
  }
});

test('pickTurnCard avoids immediate repeat when multiple cards exist', () => {
  const first = SNL_CARDS[0];
  const next = pickTurnCard(SNL_CARDS, first.card_id, () => 0);
  assert.notEqual(next.card_id, first.card_id);
});

test('getTileGridCoords maps corner tiles accurately on 600x600 board', () => {
  const start = getTileGridCoords(1, 100);
  assert.deepEqual(start, { tile: 1, row: 5, col: 0, cx: 50, cy: 550 });

  const finish = getTileGridCoords(36, 100);
  assert.deepEqual(finish, { tile: 36, row: 0, col: 0, cx: 50, cy: 50 });

  const six = getTileGridCoords(6, 100);
  assert.deepEqual(six, { tile: 6, row: 5, col: 5, cx: 550, cy: 550 });
});

test('getLadderRenderGeometry and getSnakeRenderGeometry produce complete SVG assets', () => {
  const ladders = getLadderRenderGeometry(100);
  assert.equal(ladders.length, Object.keys(LADDERS).length);
  for (const l of ladders) {
    assert.ok(l.rungs.length >= 4, 'each ladder has at least 4 rungs');
    assert.ok(l.end.cy < l.start.cy, 'ladders always climb upward on the board');
  }

  const snakes = getSnakeRenderGeometry(100);
  assert.equal(snakes.length, Object.keys(SNAKES).length);
  for (const s of snakes) {
    assert.ok(s.bodyPath.startsWith('M '), 'snake bodyPath is a valid SVG path');
    assert.ok(s.tail.cy > s.head.cy, 'snakes always slide downward on the board');
  }
});
