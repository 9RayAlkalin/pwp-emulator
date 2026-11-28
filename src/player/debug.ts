import type { RuntimeNote } from '../gameplay/types';

export const debugFps = 60;
export const debugKinds = ['line', 'tap', 'drag', 'hold', 'flick', 'block', 'noise', 'effect'] as const;
export type DebugKind = typeof debugKinds[number];
export const debugNames: Record<DebugKind, string> = {
  line: '判定线', tap: 'Tap', drag: 'Drag', hold: 'Hold', flick: 'Flick', block: 'Block', noise: '噪域', effect: '特效',
};
export const noteKinds = ['tap', 'drag', 'hold', 'flick'] as const;

export interface DebugObject {
  id: string;
  kind: DebugKind;
  line?: number;
  fake?: boolean;
  side?: '上方' | '下方';
  start?: number;
  end?: number;
  settle?: number;
  fields?: readonly [string, string][];
}

export type Point = readonly [number, number];
export interface DebugViewport {
  left: number;
  width: number;
}

export interface DebugMark {
  id: string;
  point: Point;
  end?: Point;
  outline?: readonly Point[];
  axis?: Point;
  parent?: string;
  phase?: 'ready' | 'active' | 'disabled';
  hit?: Point;
  fields?: readonly [string, string][];
}

export interface DebugCatalog {
  chart: string;
  objects: readonly DebugObject[];
  notes: readonly DebugObject[];
  history: boolean;
  eventTotals: readonly number[];
  regionKeys: number;
}

export interface DebugFrame {
  musicTime: number;
  chartTime: number;
  duration: number;
  playing: boolean;
  width: number;
  height: number;
  marks: DebugMark[];
  viewport: DebugViewport;
  activeEvents: readonly number[];
  score: number;
  combo: number;
}

export function debugFrameTime(time: number, duration: number, step = 0): number {
  const last = Math.ceil(duration * debugFps);
  const frame = time >= duration ? last : Math.round(Math.max(0, time) * debugFps);
  return Math.min(duration, Math.max(0, frame + step) / debugFps);
}

export function debugFrameNumber(time: number, duration: number): number {
  return time >= duration ? Math.ceil(duration * debugFps) : Math.round(time * debugFps);
}

export function noteSettleTime(note: Pick<RuntimeNote, 'is_hold' | 'sect' | 'hold_end_time'>): number {
  return note.is_hold ? Math.max(note.sect, note.hold_end_time - 0.22) : note.sect;
}

export function debugNoteCounts(notes: readonly DebugObject[], time: number) {
  let hit = 0, settled = 0, holding = 0;
  for (const note of notes) {
    if (note.fake || note.start === undefined || note.start >= time) continue;
    hit++;
    if (note.settle !== undefined && note.settle < time) settled++;
    if (note.end !== undefined && time < note.end) holding++;
  }
  return { hit, settled, holding };
}

export const debugEventNames = ['移动', '旋转', '透明度', '速度'] as const;

export function debugCamera(width: number, height: number, zoom: number) {
  return { x: width * (1 - zoom) / 2, y: height * (1 - zoom) / 2, zoom };
}

export function debugWorldPoint([x, y]: Point, camera: ReturnType<typeof debugCamera>): Point {
  return [(x - camera.x) / camera.zoom, (y - camera.y) / camera.zoom];
}

export function debugWorldBounds(width: number, height: number, camera: ReturnType<typeof debugCamera>) {
  const [left, top] = debugWorldPoint([0, 0], camera);
  const [right, bottom] = debugWorldPoint([width, height], camera);
  return { left, top, right, bottom };
}
