import type { ChartLine, HudElement } from '../../chart/types';
import { lineAppearance, type LineState } from '../../chart/animation/state';
import { defaultChartAspect, type ChartViewport } from '../../chart/geometry/viewport';

export type GameHudStyle = 'modern' | 'legacy';

export function gameHudLayout(w: number, h: number, bounds?: Pick<ChartViewport, 'left' | 'width'>, style: GameHudStyle = 'modern') {
  // Keep screen-height sizing. Chart bounds move only the side anchors;
  // a narrower chart must never scale down HUD text or controls.
  const scale = h / 1000;
  const width = w / scale, height = h / scale;
  const half_width = bounds ? bounds.width / scale / 2 : w / h >= defaultChartAspect ? 888.888916015625 : width / 2;
  const left = bounds ? bounds.left / scale : width / 2 - half_width;
  const right = bounds ? (bounds.left + bounds.width) / scale : width / 2 + half_width;
  const progressSpan = right - left;
  const legacy = style === 'legacy';
  // 1.6.5 level6 stores its HUD in world units (orthographic half-height 5).
  const nameInset = legacy ? 45.689 : 40;
  const nameY = height - (legacy ? 43.3 : 49.8);
  const barWidth = 6.482, barHeight = 33.336;
  return { scale, width, height, half_width, left, right,
    pause: { x: left + 50.589 - 34.262 / 2, y: 55.7 - 37.966 / 2, width: 34.262, height: 37.966 },
    score: { x: right - (legacy ? 35.21 : 37.39), y: 54.3, size: legacy ? 50.18 : 50 },
    combo: { x: width / 2, y: 48, size: legacy ? 69.48 : 70 },
    combo_text: { x: width / 2, y: 95, size: legacy ? 34.74 : 24, label: legacy ? 'combo' : 'COMBO' },
    song: { x: left + nameInset, y: nameY, size: legacy ? 33 : 36 },
    level: { x: right - nameInset, y: nameY, size: legacy ? 33 : 36 },
    // SongsNameBar, positioned relative to the title so both follow attachUI.
    songBar: { x: left + nameInset - 14.752 - barWidth / 2, y: height - 48.9 - barHeight / 2,
      width: barWidth, height: barHeight },
    cover: { left: bounds ? left : width / 2 - 888.8889, right: bounds ? right : width / 2 + 888.8889, width: 1000 },
    // Wider adapted charts need enough image behind the moving right edge.
    progress: { left, span: progressSpan, width: Math.max(legacy ? 1975.13 : 1919, progressSpan), height: legacy ? 10.186 : 11 } };
}

export interface HudAttachment { dx: number; dy: number; rotation: number; scaleX: number; scaleY: number; alpha: number; color?: string; }
export function hudPointCovered(x: number, y: number, layout: { height: number; cover: { left: number; right: number; width: number } }): boolean {
  const { left, right, width } = layout.cover;
  return left > 0 && y >= 0 && y < layout.height &&
    (x >= left - width && x < left || x >= right && x < right + width);
}
export function hudAttachment(lines: ChartLine[], element: HudElement, time: number,
                              state: (line: ChartLine, time: number) => LineState, width: number, height: number): HudAttachment | undefined {
  let line: ChartLine | undefined;
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].animation?.attachUI === element) { line = lines[i]; break; }
  if (!line) return undefined;
  const [rotation, x, y, alpha] = state(line, time), appearance = lineAppearance(line, time);
  return { dx: (x - .5) * width, dy: (y - .5) * height, rotation,
    scaleX: appearance.scaleX, scaleY: appearance.scaleY, alpha: Math.max(0, Math.min(1, alpha)), color: appearance.color };
}
export function applyHudAttachment(ctx: CanvasRenderingContext2D, a: HudAttachment | undefined, x: number, y: number): void {
  if (!a) return;
  ctx.globalAlpha *= a.alpha;
  ctx.translate(a.dx + x, a.dy + y); ctx.rotate(a.rotation * Math.PI / 180);
  ctx.scale(a.scaleX, a.scaleY); ctx.translate(-x, -y);
}
export function inverseHudPoint(x: number, y: number, a: HudAttachment | undefined, px: number, py: number): [number, number] | undefined {
  if (!a) return [x, y];
  if (a.alpha <= 0 || Math.abs(a.scaleX) < 1e-9 || Math.abs(a.scaleY) < 1e-9) return undefined;
  const rad = a.rotation * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const dx = x - a.dx - px, dy = y - a.dy - py;
  return [(dx * cos + dy * sin) / a.scaleX + px, (-dx * sin + dy * cos) / a.scaleY + py];
}
