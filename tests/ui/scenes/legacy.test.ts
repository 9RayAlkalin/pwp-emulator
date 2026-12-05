import { expect, it } from 'vitest';
import { legacyGrade, legacyValue } from '../../../src/ui/scenes/legacy';
import tracks from '../../../assets/ui/legacy/curves.json';
import type { LegacyTrack } from '../../../src/ui/scenes/legacy';
import { legacyTiming, entrancePhase } from '../../../src/ui/scenes/transitions';
import { exportFrame, exportTimeline } from '../../../src/render/video/timeline';

const sample = (name: Exclude<keyof typeof tracks, 'countdown'>, t: number) => legacyValue(tracks[name] as unknown as LegacyTrack, t);

it('samples the 1.x line and HUD tracks, including clamped endpoints', () => {
  expect(sample('lineScale', -1)).toBe(0);
  expect(sample('lineScale', .3)).toBeCloseTo(.20475, 4);
  expect(sample('lineScale', legacyTiming.opening)).toBe(1);
  expect(sample('hudIn', 0)).toBe(1.1875);
  expect(sample('hudIn', 2 / 3)).toBeCloseTo(1);
  expect(sample('comboOut', .5)).toBe(0);
});

it('runs the same loading exit and full credits pre-roll in live and offline 1.x playback', () => {
  const plan = exportTimeline(0, 10, { loading: true, result: true }, legacyTiming.loadingExit, legacyTiming.opening);
  expect(plan.musicStart).toBeCloseTo(29 / 6);
  for (const [time, live, offline] of [[1.6, 'enter', 'loading-exit'], [2, 'opening', 'game-opening'], [4.8, 'opening', 'game-opening'], [4.834, 'game', 'game']] as const) {
    expect(entrancePhase(0, time, false, legacyTiming.loadingExit, legacyTiming.opening)).toBe(live);
    expect(exportFrame(plan, time).scene).toBe(offline);
  }
  expect(entrancePhase(0, .5, true, legacyTiming.loadingExit, legacyTiming.opening)).toBe('opening');
  expect(entrancePhase(0, 2.99, true, legacyTiming.loadingExit, legacyTiming.opening)).toBe('opening');
  expect(entrancePhase(0, 3, true, legacyTiming.loadingExit, legacyTiming.opening)).toBe('game');
});

it('animates the old grade and corner controls and uses a letter grade for non-AP full combos', () => {
  expect(sample('gradeAlpha', 1.8)).toBe(0);
  expect(sample('gradeScale', 1.875)).toBe(2);
  expect(sample('gradeScale', 2.5)).toBe(1);
  expect(sample('retryX', 2.5)).toBe(-100);
  expect(sample('retryX', 3.5)).toBe(95);
  expect(sample('backX', 3.5)).toBe(-95);
  const stats = { perfect: 98, good: 2, bad: 0, miss: 0, combo: 100, maxCombo: 100, total: 100, score: 990000, accuracy: 99.3 };
  expect(legacyGrade(stats)).toBe('V');
  expect(legacyGrade({ ...stats, score: 1000000 })).toBe('Phi');
});


it('fades the old song information in, holds it, then hides it before playback', () => {
  expect(sample('introAlpha', 0)).toBe(0);
  expect(sample('introAlpha', .45)).toBeGreaterThan(0);
  expect(sample('introAlpha', 1)).toBe(1);
  expect(sample('introAlpha', 2.65)).toBeLessThan(1);
  expect(sample('introAlpha', 2.85)).toBe(0);
});
