import { debugCamera, debugWorldBounds, type DebugFrame, type DebugKind, type DebugMark, type DebugObject, type Point } from '../../player/debug';

export const debugColors: Record<DebugKind, string> = {
  line: '#ffe59a', tap: '#90e5ff', drag: '#e4ff9c', hold: '#7be6e3', flick: '#ffabc0',
  block: '#ff9b71', noise: '#d9abff', effect: '#ced9d4',
};

export function segmentDistance(x: number, y: number, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax, dy = by - ay;
  const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}

function stroke(ctx: CanvasRenderingContext2D, from: Point, to: Point) {
  ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...to); ctx.stroke();
}

function axis(ctx: CanvasRenderingContext2D, [x, y]: Point, [dx, dy]: Point, extent: number) {
  stroke(ctx, [x - dx * extent, y - dy * extent], [x + dx * extent, y + dy * extent]);
}

function cross(ctx: CanvasRenderingContext2D, [x, y]: Point, size: number) {
  ctx.beginPath();
  ctx.moveTo(x - size, y); ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size); ctx.lineTo(x, y + size);
  ctx.stroke();
}

export function drawDebugOverlay(ctx: CanvasRenderingContext2D, frame: DebugFrame, zoom: number,
    objects: ReadonlyMap<string, DebugObject>, marks: ReadonlyMap<string, DebugMark>, selected: DebugObject | undefined,
    matches: (object: DebugObject) => boolean) {
  const { left, width } = frame.viewport, right = left + width, height = frame.height;
  const camera = debugCamera(frame.width, height, zoom);
  const scale = frame.width / Math.max(1, ctx.canvas.clientWidth) / zoom;
  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(zoom, zoom);
  ctx.lineWidth = scale;
  ctx.strokeStyle = '#a2f2db88';
  ctx.strokeRect(left, 0, width, height);
  const bounds = zoom < 1 ? debugWorldBounds(frame.width, height, camera) : { left, top: 0, right, bottom: height };
  ctx.beginPath(); ctx.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top); ctx.clip();
  ctx.lineWidth = scale;
  ctx.strokeStyle = '#a8d3dd28';
  for (const k of [.25, .5, .75]) {
    stroke(ctx, [left + width * k, 0], [left + width * k, height]);
    stroke(ctx, [left, height * k], [right, height * k]);
  }
  const entries = [...marks.values()].flatMap(mark => {
    const object = objects.get(mark.id);
    return object && (object === selected || matches(object)) ? [{ mark, object }] : [];
  });
  for (const { mark, object } of entries) {
    const focus = selected === object;
    const color = debugColors[object.kind];
    if (mark.outline?.length) {
      ctx.beginPath(); ctx.moveTo(...mark.outline[0]);
      for (const point of mark.outline.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fillStyle = color + (mark.phase === 'active' ? '26' : '0c');
      ctx.strokeStyle = color + (focus || mark.phase === 'active' ? 'ee' : '9e');
      ctx.lineWidth = (focus ? 2 : 1) * scale;
      if (mark.phase !== 'active') ctx.setLineDash([4 * scale, 3 * scale]);
      ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    }
    if (!mark.axis) continue;
    const [dx, dy] = mark.axis;
    const reach = Math.hypot(width, height) + Math.hypot(...mark.point);
    ctx.lineWidth = scale;
    ctx.strokeStyle = focus ? '#fff1b1e8' : '#ffea9678';
    axis(ctx, mark.point, mark.axis, reach);
    ctx.strokeStyle = focus ? '#86edffd9' : '#a4dcf05c';
    ctx.setLineDash([4 * scale, 4 * scale]);
    axis(ctx, mark.point, [-dy, dx], reach);
    ctx.setLineDash([]);
    const parent = focus && mark.parent ? marks.get(mark.parent) : undefined;
    if (parent) {
      ctx.strokeStyle = '#c1acffc9'; ctx.setLineDash([2 * scale, 2 * scale]);
      stroke(ctx, mark.point, parent.point); ctx.setLineDash([]);
      cross(ctx, parent.point, 7 * scale);
    }
  }
  const occupied: [number, number, number][] = [];
  ctx.font = `600 ${10 * scale}px "Cascadia Mono", Consolas, monospace`;
  const drawMark = ({ mark, object }: (typeof entries)[number]) => {
    const focus = selected === object, color = debugColors[object.kind];
    const [x, y] = mark.point;
    ctx.strokeStyle = color;
    ctx.lineWidth = (focus ? 1.6 : 1) * scale;
    if (object.fake) ctx.setLineDash([3 * scale, 2 * scale]);
    if (mark.axis || mark.outline) cross(ctx, mark.point, (focus ? 6 : 4) * scale);
    else {
      const size = (focus ? 7 : 4) * scale;
      ctx.strokeRect(x - size / 2, y - size / 2, size, size);
      if (mark.end) {
        stroke(ctx, mark.point, mark.end);
        cross(ctx, mark.end, 3 * scale);
      }
      if (focus && mark.hit) {
        ctx.strokeStyle = '#fff0ae'; ctx.setLineDash([3 * scale, 3 * scale]);
        stroke(ctx, mark.point, mark.hit); ctx.setLineDash([]);
        cross(ctx, mark.hit, 7 * scale);
      }
    }
    ctx.setLineDash([]);
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
    const label = `${object.id}${object.fake ? ' F' : ''}`;
    const labelWidth = ctx.measureText(label).width + 8 * scale, labelHeight = 14 * scale;
    const tx = Math.max(bounds.left + 2 * scale, Math.min(bounds.right - labelWidth - 2 * scale, x + 7 * scale));
    const ty = Math.min(bounds.bottom - labelHeight, y >= bounds.top + 20 * scale ? y - 17 * scale : y + 7 * scale);
    if (!focus && occupied.some(([ox, oy, ow]) => Math.abs(oy - ty) < labelHeight && ox < tx + labelWidth && tx < ox + ow)) return;
    occupied.push([tx, ty, labelWidth]);
    ctx.fillStyle = focus ? color : '#171d1adf'; ctx.fillRect(tx, ty, labelWidth, labelHeight);
    ctx.fillStyle = focus ? '#171d1a' : color; ctx.fillText(label, tx + 4 * scale, ty + 10 * scale);
  };
  const focused = entries.find(({ object }) => object === selected);
  if (focused) drawMark(focused);
  for (const entry of entries) if (entry !== focused) drawMark(entry);
  ctx.restore();
}

export type DebugRows = readonly (readonly [string, string | number])[];
export interface DebugPanel {
  title: string;
  rows: DebugRows;
}
export interface DebugDensity {
  bins: readonly number[];
  start: number;
  end: number;
  summary: string;
  breakdown: string;
}
export interface DebugRect { x: number; y: number; width: number; height: number; }

// Readouts use the app's dark Material palette so they remain legible against chart art.
const panelColors = {
  surface: '#171d1aee', text: '#dfe8e2', muted: '#bfcac3', accent: '#a2f2db', outline: '#89958e99', track: '#334c44',
};
const readoutFont = '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace';

function panelBackground(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = panelColors.surface;
  ctx.strokeStyle = panelColors.outline;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}

function drawReadouts(ctx: CanvasRenderingContext2D, x: number, y: number, width: number,
    available: number, sections: readonly DebugPanel[], compact: boolean) {
  if (!sections.length || available < 20) return;
  const textSize = compact ? 9 : 12;
  const line = compact ? 12 : 16, header = compact ? 14 : 20;
  const padding = compact ? 7 : 11, gap = compact ? 2 : 6;
  const fullHeight = 2 * padding + sections.reduce((sum, section) => sum + header + line * section.rows.length, 0) + (sections.length - 1) * gap;
  const height = Math.min(fullHeight, available);
  panelBackground(ctx, x, y, width, height);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, width, height, 12); ctx.clip();
  let cursor = y + padding;
  ctx.textBaseline = 'top';
  for (const [index, section] of sections.entries()) {
    ctx.font = `600 ${textSize}px Roboto, system-ui, sans-serif`;
    ctx.fillStyle = panelColors.accent;
    ctx.textAlign = 'left'; ctx.fillText(section.title, x + padding, cursor, width - 2 * padding);
    cursor += header;
    for (const [label, value] of section.rows) {
      if (cursor + line > y + height - padding + 1) break;
      ctx.font = `${textSize}px Roboto, system-ui, sans-serif`;
      const inner = width - 2 * padding;
      ctx.fillStyle = panelColors.muted;
      ctx.textAlign = 'left'; ctx.fillText(label, x + padding, cursor, inner * .47);
      ctx.font = `${textSize}px ${readoutFont}`;
      ctx.fillStyle = panelColors.text;
      ctx.textAlign = 'right'; ctx.fillText(String(value), x + width - padding, cursor, inner * .52);
      cursor += line;
    }
    if (index < sections.length - 1) cursor += gap;
    if (cursor + header > y + height - padding) break;
  }
  ctx.restore();
}

export function drawDebugReadouts(ctx: CanvasRenderingContext2D, frame: DebugFrame, sections: readonly DebugPanel[],
    details: DebugPanel | undefined, density: DebugDensity | undefined): DebugRect | undefined {
  const scale = frame.width / Math.max(1, ctx.canvas.clientWidth);
  const width = frame.width / scale, height = frame.height / scale;
  const compact = width < 640;
  const inset = compact ? 7 : 16, top = compact ? 25 : 50;
  const densityHeight = density ? compact ? 47 : 71 : 0;
  const available = height - top - inset - densityHeight - (density ? 5 : 0);
  ctx.save();
  ctx.scale(scale, scale);
  drawReadouts(ctx, inset, top, compact ? Math.min(148, width * .43) : 219, available, sections, compact);
  if (details) {
    const detailWidth = compact ? Math.min(180, width * .51) : 255;
    drawReadouts(ctx, width - detailWidth - inset, top, detailWidth, available, [details], compact);
  }
  let plot: DebugRect | undefined;
  if (density && height > 100) {
    const x = inset, y = height - inset - densityHeight, w = width - 2 * inset;
    panelBackground(ctx, x, y, w, densityHeight);
    const font = compact ? 9 : 11, padding = compact ? 7 : 10;
    ctx.font = `500 ${font}px Roboto, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = panelColors.text;
    ctx.fillText(density.summary, x + padding, y + padding, w / 2 - padding);
    ctx.textAlign = 'right';
    ctx.fillStyle = panelColors.muted;
    ctx.fillText(density.breakdown, x + w - padding, y + padding, w / 2 - padding);
    const top = y + 2 * padding + font, h = y + densityHeight - padding - top;
    const px = x + padding, pw = w - 2 * padding, duration = frame.duration || 1;
    ctx.fillStyle = '#101512'; ctx.fillRect(px, top, pw, h);
    ctx.fillStyle = panelColors.track;
    ctx.fillRect(px + pw * density.start / duration, top, pw * (density.end - density.start) / duration, h);
    const binWidth = pw / density.bins.length, max = Math.max(1, ...density.bins);
    ctx.fillStyle = '#6eaa99';
    density.bins.forEach((value, i) => {
      const bar = h * value / max;
      ctx.fillRect(px + i * binWidth, top + h - bar, Math.max(.5, binWidth - 1), bar);
    });
    ctx.fillStyle = panelColors.accent;
    ctx.fillRect(Math.min(px + pw - 2, px + pw * frame.musicTime / duration), top, 2, h);
    plot = { x: px * scale, y: top * scale, width: pw * scale, height: h * scale };
  }
  ctx.restore();
  return plot;
}
