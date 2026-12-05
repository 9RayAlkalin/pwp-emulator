import { expect, it } from 'vitest';
import { find_event, get_event_val, get_fp, init_speed_events, linear, rotate_point } from '../../../src/chart/animation/timeline';

it('handles gaps, out-of-order seeks, and integrated negative speeds', () => {
  const events = [{ startTime: 0, endTime: 10, value: 2 }, { startTime: 12, endTime: 20, value: -1 }];
  init_speed_events(events);
  expect(find_event(11, events)).toBe(1);
  expect(get_fp(15, events)).toBe(17);
  expect(get_fp(5, events)).toBe(10);
  expect(get_fp(11, events)).toBe(21);
  expect(get_fp(0, [])).toBe(0);
});
it('handles zero-duration transitions and rotated local coordinates', () => {
  expect(linear(1, 1, 1, 0, 2)).toBe(2);
  expect(get_event_val(5, [{ startTime: 0, endTime: 10, start: 0, end: 1 }], 'start', 'end')).toBe(0.5);
  const [x, y] = rotate_point(10, 20, 100, 90);
  expect(x).toBeCloseTo(10); expect(y).toBeCloseTo(120);
});

it('narrows nonlocal lookups on long tracks without changing duplicate or clustered boundaries', () => {
  const ends = Array.from({ length: 5000 }, (_, i) => 2 ** 40 + (i < 2000 ? Math.floor(i / 6) / 16 : i * 24));
  const events = ends.map((endTime, i) => ({ startTime: ends[i - 1] ?? 0, endTime }));
  let seed = 17;
  for (let i = 0; i < 600; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const time = ends[seed % ends.length] + (i % 3 - 1) * .000244140625;
    const index = ends.findIndex(end => end > time);
    expect(find_event(time, events)).toBe(index < 0 ? ends.length - 1 : index);
  }
  expect(find_event(-Infinity, events)).toBe(0);
  expect(find_event(Infinity, events)).toBe(events.length - 1);
});
