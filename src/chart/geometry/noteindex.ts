import type { ChartNote } from '../types';

export interface NoteIndexLine { bpm: number; animation?: { controls?: { x?: unknown; y?: unknown; size?: unknown; skew?: unknown }; incline?: unknown }; }
type IndexedNote = Pick<ChartNote, 'type' | 'isFake' | 'visibleTime' | 'floorPosition' | 'speed' | 'yOffset' | 'positionX'> & {
  sect: number; is_above: boolean; is_hold: boolean; hold_end_time: number;
};
interface Node {
  first: number; last: number; left?: Node; right?: Node;
  start: number; head: number; autoEnd: number; manualEnd: number;
  lowFloor: number; highFloor: number; coverEnd: number; minSpeed: number; maxSpeed: number; minOffset: number; maxOffset: number; spriteScale: number;
}
interface Group { line: number; sign: number; factor: number; plain: boolean; projected: boolean; above: boolean; ids: number[]; root: Node; }
export interface NoteIndexState { floor: number; alpha: number; projection?: readonly [number, number, number, number]; }
export interface NoteProjection { spriteWidth: number; }

export function noteNormalBounds(out: [number, number, number, number], i: 0 | 2,
    centerX: number, centerY: number, halfWidth: number, halfHeight: number, nx: number, ny: number): void {
  const center = centerX * nx + centerY * ny;
  const radius = halfWidth * Math.abs(nx) + halfHeight * Math.abs(ny);
  out[i] = center - radius; out[i + 1] = center + radius;
}

// Leaves preserve render order locally; traversal may visit several different
// lines/speed groups, so merge their ids by the original global draw ordinal.
const leafSize = 16;
function makeNode(ids: number[], notes: readonly IndexedNote[], first: number, last: number, plain: boolean, spriteScale?: (i: number) => number): Node {
  const node: Node = { first, last, start: Infinity, head: Infinity, autoEnd: -Infinity, manualEnd: -Infinity,
    lowFloor: Infinity, highFloor: -Infinity, coverEnd: -Infinity, minSpeed: Infinity, maxSpeed: 0, minOffset: Infinity, maxOffset: -Infinity, spriteScale: 0 };
  if (last - first > leafSize) {
    const middle = (first + last) >>> 1;
    const a = node.left = makeNode(ids, notes, first, middle, plain, spriteScale);
    const b = node.right = makeNode(ids, notes, middle, last, plain, spriteScale);
    node.start = Math.min(a.start, b.start); node.head = Math.min(a.head, b.head);
    node.autoEnd = Math.max(a.autoEnd, b.autoEnd); node.manualEnd = Math.max(a.manualEnd, b.manualEnd);
    node.lowFloor = Math.min(a.lowFloor, b.lowFloor); node.highFloor = Math.max(a.highFloor, b.highFloor);
    node.coverEnd = Math.max(a.coverEnd, b.coverEnd); node.minSpeed = Math.min(a.minSpeed, b.minSpeed); node.maxSpeed = Math.max(a.maxSpeed, b.maxSpeed);
    node.minOffset = Math.min(a.minOffset, b.minOffset); node.maxOffset = Math.max(a.maxOffset, b.maxOffset);
    node.spriteScale = Math.max(a.spriteScale, b.spriteScale);
  } else for (let i = first; i < last; i++) {
    const n = notes[ids[i]], floor = n.floorPosition ?? NaN;
    const end = n.is_hold ? n.hold_end_time : n.sect;
    node.start = Math.min(node.start, n.sect - (n.visibleTime ?? Infinity));
    node.head = Math.min(node.head, n.sect);
    node.autoEnd = Math.max(node.autoEnd, end);
    node.manualEnd = Math.max(node.manualEnd, end + (n.is_hold || n.isFake ? 0 : n.type === 1 ? 0.18 : n.type === 2 ? 0.1 : 0.14));
    node.lowFloor = Math.min(node.lowFloor, floor); node.highFloor = Math.max(node.highFloor, floor);
    node.coverEnd = Math.max(node.coverEnd, floor + Math.max(floor / 6000000, 0.001));
    const speed = plain && n.is_hold ? 1 : Math.abs(n.speed);
    node.minSpeed = Math.min(node.minSpeed, speed); node.maxSpeed = Math.max(node.maxSpeed, speed);
    const offset = (n.yOffset ?? 0) * n.speed;
    node.minOffset = Math.min(node.minOffset, offset); node.maxOffset = Math.max(node.maxOffset, offset);
    if (spriteScale) node.spriteScale = Math.max(node.spriteScale, Math.abs(n.positionX) > 1e6 ? Infinity : spriteScale(ids[i]));
  }
  return node;
}

// Index immutable authored time/floor bounds, not an inverse of the speed
// integral: stops, reverse segments and seeking need no invalidation.
export class RenderNoteIndex {
  private readonly groups: Group[] = [];
  private readonly result: number[] = [];
  constructor(notes: readonly IndexedNote[], lines: readonly NoteIndexLine[], lineOf: (index: number) => number, spriteScale?: (index: number) => number) {
    const byLine: (number[][] | undefined)[] = [];
    for (let i = 0; i < notes.length; i++) {
      const line = lineOf(i), animation = lines[line].animation, n = notes[i];
      const speed = !animation && n.is_hold ? 1 : n.speed;
      const sign = animation?.controls?.y || animation && n.is_hold || !Number.isFinite(speed) ? 0 : Math.sign(speed);
      const projected = spriteScale && !n.is_hold && Number.isFinite(speed) && !animation?.controls?.x && !animation?.controls?.y &&
        !animation?.controls?.size && !animation?.controls?.skew && !animation?.incline;
      const buckets = byLine[line] ??= [];
      const key = sign + 1 + (projected ? n.is_above ? 3 : 6 : 0);
      (buckets[key] ??= []).push(i);
    }
    byLine.forEach((buckets, line) => buckets?.forEach((ids, key) => {
      const plain = !lines[line].animation;
      this.groups.push({ line, ids, plain, sign: key % 3 - 1, projected: key >= 3, above: key < 6, factor: (60 / 32) / lines[line].bpm,
        root: makeNode(ids, notes, 0, ids.length, plain, key >= 3 ? spriteScale : undefined) });
    }));
  }
  // Returned scratch is valid until the next query.
  query(time: number, height: number, states: readonly NoteIndexState[], autoplay: boolean, outside = false, projection?: NoteProjection): readonly number[] {
    const out = this.result;
    out.length = 0;
    for (const group of this.groups) {
      const { floor, alpha, projection: limits } = states[group.line];
      if (!group.plain && alpha < 0) continue;
      const scope = projection && group.projected ? limits : undefined;
      const offset = group.above ? 0 : 2;
      this.collect(group, group.root, time, height, floor, autoplay, outside, scope?.[offset], scope?.[offset + 1], projection?.spriteWidth);
    }
    // Most small/single-group scenes need no sort. Never change sprite blending order.
    for (let i = 1; i < out.length; i++) if (out[i] < out[i - 1]) { out.sort((a, b) => a - b); break; }
    return out;
  }
  private collect(group: Group, node: Node, t: number, h: number, floor: number, auto: boolean, outside: boolean, lower?: number, upper?: number, spriteWidth = 0): void {
    if (t < node.start || t > (auto ? node.autoEnd : node.manualEnd)) return;
    // Use a round-off margin on the rearranged native cover comparison.
    if (group.plain && t <= node.head && floor - node.coverEnd > 8 * Number.EPSILON * Math.max(1, Math.abs(floor), Math.abs(node.coverEnd))) return;
    if (!outside && group.sign && group.factor > 0 && Number.isFinite(group.factor)) {
      const nearest = group.sign > 0 ? node.lowFloor - floor : floor - node.highFloor;
      if (nearest > 0 && nearest * .6 * group.factor * h * node.minSpeed > h * 2) return;
    }
    // Viewport corners projected onto the line normal bound all visible pixels.
    // Offset and speed bounds are independent (an overestimate), so no uniform
    // yOffset or constant-speed event assumptions are needed.
    if (lower !== undefined && upper !== undefined && group.factor > 0 && Number.isFinite(group.factor)) {
      const d0 = group.sign > 0 ? node.lowFloor - floor : group.sign < 0 ? floor - node.highFloor : 0;
      const d1 = group.sign > 0 ? node.highFloor - floor : group.sign < 0 ? floor - node.lowFloor : 0;
      const scale = .6 * group.factor * h;
      const min = d0 * (d0 < 0 ? node.maxSpeed : node.minSpeed) * scale + node.minOffset * .6 * h;
      const max = d1 * (d1 > 0 ? node.maxSpeed : node.minSpeed) * scale + node.maxOffset * .6 * h;
      const pad = node.spriteScale * spriteWidth + 4;
      if (Number.isFinite(min) && Number.isFinite(max) && Math.abs(min) < 1e10 && Math.abs(max) < 1e10 &&
          (max + pad < lower || min - pad > upper)) return;
    }
    if (node.left) {
      this.collect(group, node.left, t, h, floor, auto, outside, lower, upper, spriteWidth);
      this.collect(group, node.right!, t, h, floor, auto, outside, lower, upper, spriteWidth);
    } else for (let i = node.first; i < node.last; i++) this.result.push(group.ids[i]);
  }
}
