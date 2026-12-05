import { expect, it } from 'vitest';
import { noteSpriteInBounds } from '../../src/render/sprites';

it('retains rotated, sheared, mirrored and long sprites that could reach the viewport', () => {
  const bounds = { left: 100, right: 900, top: 0, bottom: 720 };
  expect(noteSpriteInBounds(bounds, [0, 400], 30, 25)).toBe(false);
  expect(noteSpriteInBounds(bounds, [90, 400], 30, 25)).toBe(true);
  expect(noteSpriteInBounds(bounds, [0, 400], 30, 100, 60)).toBe(true);
  expect(noteSpriteInBounds(bounds, [0, 400], 30, -100, -60)).toBe(true);
  expect(noteSpriteInBounds(bounds, [300, -450], 40, 1000)).toBe(true);
  expect(noteSpriteInBounds(bounds, [300, -600], 40, 1000)).toBe(false);
});
