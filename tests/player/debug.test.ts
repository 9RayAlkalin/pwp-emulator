import { describe, expect, it } from 'vitest';
import { debugFrameNumber, debugFrameTime, debugNoteCounts, noteSettleTime, type DebugObject } from '../../src/player/debug';

describe('debug playback frames', () => {
  it('steps using integer frame numbers and clamps the first and partial final frame', () => {
    const duration = 1.005;
    expect(debugFrameTime(0, duration, -1)).toBe(0);
    expect(debugFrameTime(0.201, duration, 1)).toBe(13 / 60);
    expect(debugFrameTime(1, duration, 1)).toBe(duration);
    expect(debugFrameTime(duration, duration, -1)).toBe(1);
    expect(debugFrameNumber(duration, duration)).toBe(61);
  });

  it('keeps hit, scoring, and Hold tail boundaries distinct and excludes fake notes', () => {
    const settle = noteSettleTime({ is_hold: true, sect: 1, hold_end_time: 2 });
    const notes: DebugObject[] = [
      { id: 'N1:1', kind: 'hold', start: 1, settle, end: 2 },
      { id: 'N1:2', kind: 'tap', start: 1.25, settle: 1.25 },
      { id: 'N1:3', kind: 'hold', start: 0, end: 5, fake: true },
    ];
    expect(debugNoteCounts(notes, 1)).toEqual({ hit: 0, settled: 0, holding: 0 });
    expect(debugNoteCounts(notes, settle)).toEqual({ hit: 2, settled: 1, holding: 1 });
    expect(debugNoteCounts(notes, 1.9)).toEqual({ hit: 2, settled: 2, holding: 1 });
    expect(debugNoteCounts(notes, 2)).toEqual({ hit: 2, settled: 2, holding: 0 });
    expect(noteSettleTime({ is_hold: true, sect: 1, hold_end_time: 1.1 })).toBe(1);
  });
});
