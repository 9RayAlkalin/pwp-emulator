import { expect, it } from 'vitest';
import { gameHudLayout, hudAttachment, hudPointCovered, inverseHudPoint } from '../../../src/ui/hud/layout';
import { parseChart } from '../../../src/chart/import/importer';
import { createLineStateResolver } from '../../../src/chart/animation/state';

const b = (n: number) => [n, 0, 1];
const e = (n: number) => ({ startTime: b(0), endTime: b(10), start: n, end: n });
it('applies attachment translation from the line origin and uses the last binding for duplicate targets', () => {
  const chart = parseChart({ META: {}, BPMList: [{ startTime: b(0), bpm: 120 }], judgeLineList: [
    { attachUI: 'pause', eventLayers: [{ alphaEvents: [e(255)] }] },
    { attachUI: 'pause', eventLayers: [{ moveXEvents: [e(135)], moveYEvents: [e(90)], rotateEvents: [e(90)], alphaEvents: [e(128)] }],
      extended: { scaleXEvents: [e(2)], scaleYEvents: [e(.5)] } },
  ] });
  const state = createLineStateResolver(chart.judgeLineList);
  const attachment = hudAttachment(chart.judgeLineList, 'pause', 1, state, 1000, 600)!;
  expect(attachment.dx).toBeCloseTo(100); expect(attachment.dy).toBeCloseTo(-60);
  expect(attachment).toMatchObject({ rotation: 90, scaleX: 2, scaleY: .5 });
  expect(attachment.alpha).toBeCloseTo(128 / 255);
  expect(hudAttachment(chart.judgeLineList, 'name', 1, state, 1000, 600)).toBeUndefined();
});
it('maps a moved, rotated, stretched pause hitbox back into its local coordinates and rejects invisible controls', () => {
  const a = { dx: 50, dy: 70, rotation: 90, scaleX: 2, scaleY: .5, alpha: 1 };
  // Local (12,24), pivot (10,20) -> scale (4,2), rotate (-2,4), then translate.
  const point = inverseHudPoint(58, 94, a, 10, 20)!;
  expect(point[0]).toBeCloseTo(12); expect(point[1]).toBeCloseTo(24);
  expect(inverseHudPoint(1, 2, { ...a, alpha: 0 }, 0, 0)).toBeUndefined();
  expect(inverseHudPoint(1, 2, { ...a, scaleX: 0 }, 0, 0)).toBeUndefined();
  expect(inverseHudPoint(1, 2, undefined, 0, 0)).toEqual([1, 2]);
});

it('rejects clicks on covered pause parts in screen space before undoing the attachUI transform', () => {
  const layout = gameHudLayout(1600, 900, { left: 200, width: 1200 });
  const y = layout.pause.y + layout.pause.height / 2;
  const a = { dx: -layout.pause.width * 2, dy: 0, rotation: 0, scaleX: 4, scaleY: 1, alpha: 1 };
  const hiddenX = layout.left - 1, visibleX = layout.left + 1;
  expect(hudPointCovered(hiddenX, y, layout)).toBe(true);
  expect(hudPointCovered(visibleX, y, layout)).toBe(false);
  expect(hudPointCovered(layout.right, y, layout)).toBe(true);
  expect(inverseHudPoint(hiddenX, y, a, layout.pause.x, layout.pause.y)).toBeDefined();
  expect(hudPointCovered(0, y, gameHudLayout(1600, 900))).toBe(false);
  expect(hudPointCovered(hiddenX, -1, layout)).toBe(false);
});

it.each([
  [1600, 900, 0, 1600],
  [1200, 900, 0, 1200],
  [2100, 900, 450, 1200],
  [2100, 900, 0, 2100],
  [2400, 900, 0, 2400],
  [4800, 1800, 0, 4800],
])('fills progress from the HUD left boundary through its moving right edge at %sx%s', (w,h,left,width) => {
  const layout = gameHudLayout(w,h,{left,width}),bar=layout.progress;
  for (const progress of [.25,.5,.9,1]) {
    const imageLeft=bar.left+bar.span*progress-bar.width;
    const visibleLeft=Math.max(left/layout.scale,imageLeft);
    const visibleRight=Math.min((left+width)/layout.scale,imageLeft+bar.width);
    expect(visibleLeft*layout.scale).toBeCloseTo(left);
    expect(visibleRight*layout.scale).toBeCloseTo(left+width*progress);
  }
});

it('preserves the native progress sprite size and top height on standard viewports', () => {
  for(const [w,h] of [[1600,900],[1200,900],[2100,900],[2400,1800]]) {
    expect(gameHudLayout(w,h).progress).toMatchObject({width:1919,height:11});
  }
});

it.each(['modern', 'legacy'] as const)('keeps the %s name bar beside the title and inside the chart viewport', style => {
  const native = gameHudLayout(1600, 900, undefined, style);
  const inset = gameHudLayout(2100, 900, { left: 450, width: 1200 }, style);
  for (const hud of [native, inset]) {
    const { song, songBar } = hud;
    expect(songBar.x).toBeGreaterThan(hud.left);
    expect(song.x - (songBar.x + songBar.width / 2)).toBeCloseTo(14.752);
    expect(songBar.y + songBar.height / 2).toBeCloseTo(hud.height - 48.9);
    expect(hudPointCovered(songBar.x, songBar.y, hud)).toBe(false);
  }
  expect(inset.songBar.x - inset.left).toBeCloseTo(native.songBar.x - native.left);
  expect(inset.songBar).toMatchObject({ width: native.songBar.width, height: native.songBar.height });
});

it('uses 1.x typography and sprite geometry without moving the pause hitbox or shrinking for cover', () => {
  const bounds = { left: 200, width: 1200 };
  const modern = gameHudLayout(1600, 900, bounds);
  const legacy = gameHudLayout(1600, 900, bounds, 'legacy');
  expect(legacy.pause).toEqual(modern.pause);
  expect(legacy.cover).toEqual(modern.cover);
  expect(legacy.scale).toEqual(modern.scale);
  expect(legacy.song.size).toBe(33);
  expect(legacy.combo_text).toMatchObject({ size: 34.74, label: 'combo' });
  expect(modern.combo_text.label).toBe('COMBO');
  expect(legacy.progress).toMatchObject({ width: 1975.13, height: 10.186, span: modern.progress.span });
  const wide = gameHudLayout(2400, 900, { left: 0, width: 2400 }, 'legacy').progress;
  expect(wide.width).toBe(wide.span);
});
