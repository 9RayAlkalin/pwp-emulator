import { expect, it } from 'vitest';
import { noteNormalBounds, RenderNoteIndex, type NoteIndexLine } from '../../../src/chart/geometry/noteindex';
import { noteIsVisible, orderedNotes } from '../../../src/gameplay/visuals';
import type { RuntimeNote } from '../../../src/gameplay/types';

const sprite = (type: RuntimeNote['type'], sect: number, floorPosition: number, speed: number, bpm = 120): RuntimeNote => ({
  type, time: sect, sect, floorPosition, speed, positionX: 0, holdTime: 3, secht: 3,
  hold_end_time: sect + 3, is_hold: type === 3, is_above: true, clicked: false, master: { bpm, get_state: () => [] },
});

function legacy(n: RuntimeNote, line: NoteIndexLine, t: number, h: number, floor: number, alpha: number, auto: boolean, outside: boolean) {
  if (line.animation && alpha < 0 || !noteIsVisible(n, undefined, t, auto)) return false;
  const dist = n.floorPosition! - floor;
  if (!line.animation && n.sect >= t && dist < -Math.max(n.floorPosition! / 6000000, 0.001)) return false;
  let pixels = dist * .6 * ((60 / 32) / line.bpm) * h;
  if (!n.is_hold || line.animation) pixels *= n.speed;
  return !(!n.is_hold && pixels < -1e6 || !outside && pixels > h * 2 && !(n.is_hold && line.animation) && !line.animation?.controls?.y);
}

it('keeps every legacy candidate and draw order across mixed speeds, late windows, and random seeks', () => {
  let seed = 44611;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const lines: NoteIndexLine[] = [{ bpm: 120 }, { bpm: 233, animation: {} }, { bpm: 42, animation: { controls: { y: [] } } }];
  const notes = orderedNotes(Array.from({ length: 2891 }, (_, i) => {
    const n = sprite((1 + i % 4) as RuntimeNote['type'], Math.floor(random() * 256) / 4 - 4,
      Math.floor(random() * 7500) - 3750, [-3, -.1, 0, .4, 4][i % 5]);
    n.master.scriptIndex = i % lines.length;
    if (i % 5 === 0) n.visibleTime = 1.25;
    if (i % 8 === 0) n.isFake = true;
    if (i % 32 === 0 && n.is_hold) n.hold_end_time += 50;
    return n;
  }));
  const index = new RenderNoteIndex(notes, lines, i => notes[i].master.scriptIndex!);
  for (let k = 0; k < 160; k++) {
    const t = k < 8 ? [0, .18, .1, .14, 3, 37, -4, -4.01][k] : random() * 76 - 12;
    const h = 480 + k, auto = k % 2 === 0, outside = k % 5 === 0;
    const states = lines.map((_, i) => ({ floor: (i === 1 ? -1 : 1) * (k % 3 ? t * 20 : random() * 920), alpha: k % 11 === 0 ? -1 : 0 }));
    const candidates = index.query(t, h, states, auto, outside);
    const accepts = (n: RuntimeNote) => {
      const i = n.master.scriptIndex!, { floor, alpha } = states[i];
      return legacy(n, lines[i], t, h, floor, alpha, auto, outside);
    };
    expect(candidates.filter(i => accepts(notes[i]))).toEqual(notes.flatMap((n, i) => accepts(n) ? [i] : []));
  }
});

it('discards both distant future and stale history without compacting long active Holds away', () => {
  const notes = orderedNotes([Object.assign(sprite(3, 1, -2000, 1), { hold_end_time: 500 }),
    ...Array.from({ length: 50000 }, (_, i) => sprite(1, i / 100, i * 2, 1))]);
  const states = [{ floor: 50000, alpha: 1 }];
  const index = new RenderNoteIndex(notes, [{ bpm: 120, animation: {} }], () => 0);
  const candidates = index.query(250, 720, states, true);
  expect(candidates[0]).toBe(0);
  expect(candidates.length).toBeLessThan(150);
  expect(index.query(250, 720, states, true, true).length).toBeGreaterThan(25000);
});

it('uses the signed normal projection and sprite padding for stopped, reversed and offset notes', () => {
  const lines: NoteIndexLine[] = [{ bpm: 120, animation: {} }];
  const notes = Array.from({ length: 960 }, (_, i) => {
    const bucket = Math.floor(i / 160), n = sprite(1, 25 + i / 1000, bucket < 4 ? i % 160 + 50 : 4000, [-1, -1, 0, 0, 1, 1][bucket]);
    n.is_above = bucket % 2 === 0;
    n.yOffset = bucket === 0 ? -2 : bucket === 1 ? -.8 : bucket >= 4 ? -61 : 12;
    return n;
  });
  const states = [{ floor: 0, alpha: 1, projection: [-40, 100, -100, 40] as const }];
  const index = new RenderNoteIndex(notes, lines, () => 0, i => i === 958 ? 5 : .8);
  const result = index.query(10, 720, states, false, false, { spriteWidth: 100 });
  expect(result.length).toBeLessThan(640);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i], y = (n.floorPosition! * .6 * ((60 / 32) / 120) + n.yOffset! * .6) * 720 * n.speed;
    const [lo, hi] = n.is_above ? [-40, 100] : [-100, 40], pad = i === 958 ? 500 : 80;
    if (legacy(n, lines[0], 10, 720, 0, 1, false, false) && y + pad >= lo && y - pad <= hi) expect(result).toContain(i);
  }
});


it('matches direct projection of the four edges for tilted lines at a cropped viewport', () => {
  const scope: [number, number, number, number] = [0, 0, 0, 0];
  for (const degrees of [-270, -10, 35, 47, 90, 270]) {
    const angle = degrees * Math.PI / 180, x = Math.cos(angle), y = Math.sin(angle);
    noteNormalBounds(scope, 0, 40, -200, 250, 350, x, y);
    noteNormalBounds(scope, 2, 40, -200, 250, 350, -x, -y);
    const corners = [-210, 290].flatMap(cx => [-550, 150].map(cy => cx * x + cy * y));
    expect(scope[0]).toBeCloseTo(Math.min(...corners));
    expect(scope[1]).toBeCloseTo(Math.max(...corners));
    expect(scope[2]).toBeCloseTo(-scope[1]);
    expect(scope[3]).toBeCloseTo(-scope[0]);
  }
});
