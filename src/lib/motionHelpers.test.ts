import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  easeOutQuart,
  getRevealOffsetY,
  interpolateCount,
  resolveScrollDirection,
  splitTextIntoLetterWords,
} from './motionHelpers.ts';

describe('bidirectional scroll helpers', () => {
  it('detects downward and upward scroll while ignoring micro jitter', () => {
    assert.equal(resolveScrollDirection(100, 140, 'up'), 'down');
    assert.equal(resolveScrollDirection(140, 100, 'down'), 'up');
    assert.equal(resolveScrollDirection(100, 101, 'up'), 'up');
    assert.equal(resolveScrollDirection(100, 99, 'down'), 'down');
  });

  it('returns positive Y offset when scrolling down and negative Y offset when scrolling up', () => {
    assert.equal(getRevealOffsetY('down', 18), 18);
    assert.equal(getRevealOffsetY('up', 18), -18);
  });
});

describe('number counting ease-out math', () => {
  it('eases smoothly from 0 to 1 with front-loaded velocity', () => {
    assert.equal(easeOutQuart(0), 0);
    assert.equal(easeOutQuart(1), 1);
    assert.ok(easeOutQuart(0.5) > 0.9, 'quartic ease-out should pass 90% by midpoint');
    assert.equal(easeOutQuart(-0.5), 0);
    assert.equal(easeOutQuart(2), 1);
  });

  it('interpolates integer and decimal counters accurately', () => {
    assert.equal(interpolateCount(0, 1000, 0), 0);
    assert.equal(interpolateCount(0, 1000, 1), 1000);
    assert.ok(interpolateCount(0, 1000, 0.5) > 900);
    assert.equal(interpolateCount(0, 4.5, 1, 1), 4.5);
  });
});

describe('splitTextIntoLetterWords', () => {
  it('preserves word boundaries and continuous global character offsets', () => {
    const segs = splitTextIntoLetterWords('Hai, Suami!');
    assert.equal(segs.length, 2);
    assert.equal(segs[0].word, 'Hai,');
    assert.deepEqual(segs[0].chars, ['H', 'a', 'i', ',']);
    assert.equal(segs[0].startIndex, 0);
    assert.equal(segs[1].word, 'Suami!');
    assert.equal(segs[1].startIndex, 5);
  });
});
