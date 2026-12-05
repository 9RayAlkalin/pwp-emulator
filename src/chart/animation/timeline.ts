import type { ChartEvent, ChartNote } from '../types';
import { easingProgress } from './easing';
import { eventIntegral } from './integral';

// Tracks are sorted before evaluation and immutable thereafter.
interface EventIndex { cursor: number; misses: number; grid?: { begin: number; width: number; offsets: Uint32Array }; }
const indexes = new WeakMap<ChartEvent[], EventIndex>();

export function linear(t: number, start: number, end: number, from: number, to: number): number {
  return end === start ? to : from + (t - start) / (end - start) * (to - from);
}

// Build a bounded "ruler" only for large tracks with repeated nonlocal lookups.
// Each bucket narrows the exact binary search, including crowded/duplicate ends.
function makeRuler(events: ChartEvent[]): EventIndex['grid'] {
  const last = events.length - 1, begin = events[0].endTime, span = events[last - 1].endTime - begin;
  if (!Number.isFinite(span) || span <= 0) return;
  const count = Math.min(1024, Math.ceil(events.length / 8));
  const width = 2 ** Math.ceil(Math.log2(span / count));
  if (!Number.isFinite(width) || width <= 0) return;
  const offsets = new Uint32Array(count + 1);
  let index = 0;
  for (let i = 0; i < count; i++) {
    const boundary = begin + i * width;
    while (index < last && events[index].endTime <= boundary) index++;
    offsets[i] = index;
  }
  offsets[count] = last;
  return { begin, width, offsets };
}

export function find_event(time: number, events: ChartEvent[]): number {
  const last = events.length - 1;
  if (last <= 0) return last;
  let state = indexes.get(events);
  if (!state) { state = { cursor: 0, misses: 0 }; indexes.set(events, state); }
  let cursor = Math.min(state.cursor, last);
  for (let steps = 0; steps < 4; steps++) {
    if (cursor > 0 && events[cursor - 1].endTime > time) cursor--;
    else if (cursor < last && events[cursor].endTime <= time) cursor++;
    else return state.cursor = cursor;
  }
  let lo = 0, hi = last;
  if (events.length >= 256 && ++state.misses === 16) state.grid = makeRuler(events);
  const grid = state.grid;
  if (grid) {
    const bin = Math.floor((time - grid.begin) / grid.width);
    if (bin >= 0 && bin + 1 < grid.offsets.length) {
      const a = grid.offsets[bin], b = grid.offsets[bin + 1];
      // Verify actual bounds: large epochs and near-edge FP rounding must not
      // change which event owns a boundary.
      if (a === 0 || events[a - 1].endTime <= time) lo = a;
      if (b === last || events[b].endTime > time) hi = b;
    }
  }
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].endTime > time) hi = mid; else lo = mid + 1;
  }
  return state.cursor = lo;
}
export function speedEventIntegral(event: ChartEvent, end: number): number {
  if (event.speedCurves) return event.speedCurves.reduce((sum, curve) => sum + eventIntegral(curve, event.startTime, end), 0);
  const dt = end - event.startTime;
  const acceleration = event.endTime === event.startTime ? 0 : ((event.endValue ?? event.value ?? 0) - (event.value ?? 0)) / (event.endTime - event.startTime);
  return dt * (event.value ?? 0) + acceleration * dt * dt / 2;
}
export function init_speed_events(events: ChartEvent[]): void {
  let floor = -Number(events[0]?.floorOrigin ?? 0);
  for (const event of events) {
    event.floorPosition = floor;
    floor += speedEventIntegral(event, event.endTime);
  }
}
export function get_fp(time: number, events: ChartEvent[]): number {
  const index = find_event(time, events);
  if (index < 0) return 0;
  const event = events[index];
  return (event.floorPosition ?? 0) + speedEventIntegral(event, time);
}
export function get_event_val(time: number, events: ChartEvent[], from: string, to: string): number {
  const index = find_event(time, events);
  if (index < 0) return 0;
  const event = events[index];
  return eventValue(time, event, from, to);
}
export function eventValue(time: number, event: ChartEvent, from = 'start', to = 'end'): number {
  const a = Number(event[from] ?? 0), b = Number(event[to] ?? 0);
  if (!event.easing) return linear(time, event.startTime, event.endTime, a, b);
  const p = event.endTime === event.startTime ? 1 : (time - event.startTime) / (event.endTime - event.startTime);
  return a + (b - a) * easingProgress(p, event.easing);
}
export function merge_notes(above: ChartNote[], below: ChartNote[]) {
  return [...above.map(note => Object.assign(note, { is_above: true })), ...below.map(note => Object.assign(note, { is_above: false }))];
}
export function init_note_fp(notes: ChartNote[], events: ChartEvent[]): void {
  for (const note of notes) note.floorPosition = get_fp(note.time, events);
}
export function rotate_point(x: number, y: number, radius: number, degrees: number): [number, number] {
  return [x + radius * Math.cos(degrees * Math.PI / 180), y + radius * Math.sin(degrees * Math.PI / 180)];
}
