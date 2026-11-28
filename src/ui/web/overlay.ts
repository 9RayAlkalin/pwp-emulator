import type { DebugFrame, DebugKind, DebugMark, DebugObject, Point } from '../../player/debug';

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

export function drawDebugOverlay(canvas: HTMLCanvasElement, frame: DebugFrame, objects: ReadonlyMap<string, DebugObject>,
    marks: ReadonlyMap<string, DebugMark>, selected: DebugObject | undefined, matches: (object: DebugObject) => boolean) {
  if (canvas.width !== frame.width) canvas.width = frame.width;
  if (canvas.height !== frame.height) canvas.height = frame.height;
  const ctx = canvas.getContext('2d')!;
  const { left, width } = frame.viewport, right = left + width, height = frame.height;
  const scale = canvas.width / Math.max(1, canvas.clientWidth);
  ctx.clearRect(0, 0, canvas.width, height);
  ctx.save();
  ctx.beginPath(); ctx.rect(left, 0, width, height); ctx.clip();
  ctx.lineWidth = scale;
  ctx.strokeStyle = '#a8d3dd28';
  for (const k of [.25, .5, .75]) {
    stroke(ctx, [left + width * k, 0], [left + width * k, height]);
    stroke(ctx, [left, height * k], [right, height * k]);
  }
  const entries = frame.marks.flatMap(mark => {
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
    if (x < left || x > right || y < 0 || y > height) return;
    const label = `${object.id}${object.fake ? ' F' : ''}`;
    const labelWidth = ctx.measureText(label).width + 8 * scale, labelHeight = 14 * scale;
    const tx = Math.max(left + 2 * scale, Math.min(right - labelWidth - 2 * scale, x + 7 * scale));
    const ty = Math.min(height - labelHeight, y >= 20 * scale ? y - 17 * scale : y + 7 * scale);
    if (!focus && occupied.some(([ox, oy, ow]) => Math.abs(oy - ty) < labelHeight && ox < tx + labelWidth && tx < ox + ow)) return;
    occupied.push([tx, ty, labelWidth]);
    ctx.fillStyle = focus ? color : '#0b1421df'; ctx.fillRect(tx, ty, labelWidth, labelHeight);
    ctx.fillStyle = focus ? '#0b1421' : color; ctx.fillText(label, tx + 4 * scale, ty + 10 * scale);
  };
  const focused = entries.find(({ object }) => object === selected);
  if (focused) drawMark(focused);
  for (const entry of entries) if (entry !== focused) drawMark(entry);
  ctx.restore();
}
