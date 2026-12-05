import type { SceneView } from './scene';
import { HudTextRenderer } from '../hud/text';
import { collectionReward, collectionVisible } from '../results/collection';
import { resultGrade } from '../results/records';

const sprites = [
  'pause-panel', 'pause-back', 'pause-retry', 'pause-resume', 'countdown',
  'song-panel', 'song-bar', 'score-panel', 'grade-panel',
  'grade-phi', 'grade-v', 'grade-s', 'grade-a', 'grade-b', 'grade-c', 'grade-f',
  'retry-panel', 'back-panel', 'result-retry', 'result-back', 'player-panel',
] as const;
type Sprite = typeof sprites[number];
export type LegacyAction = 'Back' | 'Retry' | 'Resume';
type CubicKey = [time: number, cubic: number, quadratic: number, linear: number, value: number];
export type LegacyTrack = readonly CubicKey[];

// Runtime Unity StreamedClip stores the polynomial for each key in local seconds.
export function legacyValue(keys: LegacyTrack, t: number): number {
  let i = keys.length - 1;
  while (i && t < keys[i][0]) i--;
  const [time, a, b, c, v] = keys[i];
  const x = i + 1 < keys.length ? Math.max(0, t - time) : 0;
  return ((a * x + b) * x + c) * x + v;
}

export function legacyGrade(stats: SceneView['stats']): string {
  const grade = resultGrade(stats);
  // The scene has no separate FC sprite; 1.x shows the grade and a text badge.
  return grade === 'FC' ? resultGrade({ ...stats, total: 0 }) : grade;
}

const pauseButtons = [
  { action: 'Back', icon: 'pause-back', x: -2.19, y: .2959, tx: -2.241, ty: -.4244, w: 45, h: 76, text: '退出' },
  { action: 'Retry', icon: 'pause-retry', x: .3218, y: .3035, tx: .351, ty: -.4244, w: 69, h: 76, text: '重试' },
  { action: 'Resume', icon: 'pause-resume', x: 3.287, y: .311, tx: 3.269, ty: -.3888, w: 58, h: 72, text: '继续' },
] as const;
type Region = { action: LegacyAction; x: number; y: number; w: number; h: number; circle?: boolean };

function shade(ctx: CanvasRenderingContext2D, color: string, alpha: number, x: number, y: number, w: number, h: number): void {
  ctx.save(); ctx.globalAlpha *= Math.max(0, Math.min(1, alpha)); ctx.fillStyle = color; ctx.fillRect(x, y, w, h); ctx.restore();
}
function cover(ctx: CanvasRenderingContext2D, image: CanvasImageSource, width: number, height: number): void {
  const w = 'naturalWidth' in image ? image.naturalWidth : 'displayWidth' in image ? image.displayWidth : Number(image.width);
  const h = 'naturalHeight' in image ? image.naturalHeight : 'displayHeight' in image ? image.displayHeight : Number(image.height);
  if (!(w > 0 && h > 0)) return;
  const s = Math.max(width / w, height / h);
  ctx.drawImage(image, (width - w * s) / 2, (height - h * s) / 2, w * s, h * s);
}

export class LegacyScene {
  private tracks: Record<string, LegacyTrack> = {};
  private countdown: [number, number][] = [];
  private readonly images = new Map<Sprite, HTMLImageElement>();
  private readonly font = new HudTextRenderer('PhiHUDLegacy, PhiHUD, sans-serif');
  private regions: Region[] = [];
  private hitSize = { width: 0, height: 0 };

  async load(loadImage: (path: string) => Promise<HTMLImageElement>, loadJson: (path: string) => Promise<any>): Promise<void> {
    const base = '/assets/ui/legacy/';
    const [{ countdown, ...tracks }, ...images] = await Promise.all([
      loadJson(base + 'curves.json'), ...sprites.map(name => loadImage(base + name + (name === 'countdown' ? '.webp' : '.png'))),
    ]);
    this.tracks = tracks;
    this.countdown = countdown;
    sprites.forEach((name, i) => this.images.set(name, images[i]));
  }

  sample(track: string, t: number, fallback = 0): number {
    return this.tracks[track] ? legacyValue(this.tracks[track], t) : fallback;
  }

  hit(x: number, y: number): LegacyAction | undefined {
    const scale = this.hitSize.height / 1000;
    if (!scale) return;
    const dx = (x - this.hitSize.width / 2) / scale, dy = y / scale - 500;
    return this.regions.find(r => r.circle ? Math.hypot(dx - r.x, dy - r.y) <= r.w / 2
      : Math.abs(dx - r.x) <= r.w / 2 && Math.abs(dy - r.y) <= r.h / 2)?.action;
  }

  render(ctx: CanvasRenderingContext2D, scene: 'loading' | 'loading-exit' | 'pause' | 'continue' | 'result', view: SceneView,
         avatar?: CanvasImageSource): void {
    const { width, height } = ctx.canvas;
    if (!width || !height) return;
    this.hitSize = { width, height }; this.regions = [];
    ctx.save(); ctx.resetTransform(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    if (scene === 'pause' || scene === 'continue') {
      if (view.frame) ctx.drawImage(view.frame, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
      if (scene === 'result' && view.background) cover(ctx, view.background, width, height);
      if (view.image) {
        ctx.save();
        if (scene === 'result') {
          // Road/MainMask: 1920×1080 slanted SpriteMask, sliding in along world Y.
          const plate = height * 16 / 9, left = (width - plate) / 2, rise = this.sample('resultRevealY', view.elapsed) * height / 10;
          ctx.beginPath(); ctx.moveTo(left + plate * .125, -rise); ctx.lineTo(left + plate, -rise);
          ctx.lineTo(left + plate * .88, height - rise); ctx.lineTo(left, height - rise); ctx.closePath(); ctx.clip();
        }
        cover(ctx, view.image, width, height); ctx.restore();
      }
      if (scene === 'result') shade(ctx, '#000', .42, 0, 0, width, height);
      else shade(ctx, '#000', .82352942, 0, 0, width, height);
    }
    const scale = height / 1000;
    ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    const half = Math.min(1000 * width / height / 2, 8000 / 9);
    if (scene === 'pause') this.pause(ctx, view.elapsed, width / scale);
    else if (scene === 'continue') this.resume(ctx, view.elapsed);
    else if (scene === 'result') this.result(ctx, view, half, avatar);
    else this.loading(ctx, view.elapsed, scene === 'loading-exit');
    ctx.restore();
  }

  drawIntro(ctx: CanvasRenderingContext2D, info: SceneView['info'], elapsed: number): void {
    const alpha = this.sample('introAlpha', elapsed);
    if (alpha <= 0) return;
    const { width, height } = ctx.canvas;
    const scale = height / 1000;
    // 1.6.5 LevelInformationIntro uses a 1920×1080 reference canvas, match height.
    // All three text rects share the 500-unit horizontal inset and alpha track.
    const units = 1000 / 1080;
    const referenceWidth = width / height * 1080;
    const maxWidth = Math.min(1420, referenceWidth - Math.min(500, referenceWidth * .4)) * units;
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    this.text(ctx, info.name || '', 64 * units, 0, -160 * units, 'center', maxWidth, alpha);
    const illustrator = info.illustrator?.trim(), charter = info.charter?.trim();
    if (illustrator) this.text(ctx, 'Illustration designed by ' + illustrator, 32 * units, 0, 155 * units, 'center', maxWidth, alpha);
    if (charter) this.text(ctx, 'Level designed by ' + charter, 32 * units, 0, 205 * units, 'center', maxWidth, alpha);
    ctx.restore();
  }

  private sprite(ctx: CanvasRenderingContext2D, name: Sprite, x: number, y: number, w: number, h: number, alpha = 1): void {
    const image = this.images.get(name);
    if (!image || alpha <= 0) return;
    ctx.save(); ctx.globalAlpha *= Math.min(1, alpha); ctx.drawImage(image, x - w / 2, y - h / 2, w, h); ctx.restore();
  }
  private text(ctx: CanvasRenderingContext2D, value: unknown, size: number, x: number, y: number,
               align: CanvasTextAlign = 'center', width = 400, alpha = 1, color?: string): void {
    if (alpha <= 0 || value === '') return;
    ctx.save(); ctx.globalAlpha *= Math.min(1, alpha); this.font.draw(ctx, value, size, align, x, y, width, undefined, color); ctx.restore();
  }

  private loading(ctx: CanvasRenderingContext2D, t: number, exiting: boolean): void {
    const alpha = this.sample(exiting ? 'loadingOut' : 'loadingIn', t);
    this.text(ctx, 'Loading...', 55, 0, 0, 'center', 293, alpha * .5);
    if (exiting) return;
    const phase = t % (7 / 6), width = 293 * Math.max(0, this.sample('loadingFill', phase));
    ctx.save(); ctx.beginPath(); ctx.rect(phase < .5 ? -146.5 : 146.5 - width, -40, width, 80); ctx.clip();
    this.text(ctx, 'Loading...', 55, 0, 0, 'center', 293, alpha); ctx.restore();
  }

  private pause(ctx: CanvasRenderingContext2D, t: number, width: number): void {
    shade(ctx, '#484848', this.sample('pauseShade', t), -width / 2, -500, width, 1000);
    ctx.save(); ctx.translate(-31.3, 1.6); ctx.scale(.926, .926);
    this.sprite(ctx, 'pause-panel', 0, 0, 964, 356, this.sample('pausePanel', t));
    const alpha = this.sample('pauseIcon', t);
    for (const b of pauseButtons) {
      this.sprite(ctx, b.icon, b.x * 100, -b.y * 100, b.w, b.h, alpha);
      if (t >= .25) this.text(ctx, b.text, 30.78, b.tx * 100, -b.ty * 100);
      if (alpha > .1) this.regions.push({ action: b.action, x: -31.3 + b.x * 92.6, y: 1.6 - b.y * 92.6, w: 130 * .926, h: 0, circle: true });
    }
    ctx.restore();
  }

  private resume(ctx: CanvasRenderingContext2D, t: number): void {
    const size = this.sample('resumeScale', t), alpha = this.sample('resumeAlpha', t);
    ctx.save(); ctx.translate(this.sample('resumeX', t) * 100, 0); ctx.rotate(-this.sample('resumeAngle', t) * Math.PI / 180);
    shade(ctx, '#555451', alpha, -size / 2, -size / 2, size, size); ctx.restore();
    const atlas = this.images.get('countdown');
    if (!atlas) return;
    let i = this.countdown.length - 1;
    while (i > 0 && t < this.countdown[i][0]) i--;
    const index = this.countdown[i]?.[1] ?? 0;
    ctx.drawImage(atlas, index % 8 * 128, Math.floor(index / 8) * 128, 128, 128, -125, -125, 250, 250);
  }

  private result(ctx: CanvasRenderingContext2D, view: SceneView, half: number, avatar?: CanvasImageSource): void {
    const { stats, info, settings, elapsed: t } = view;
    const v = (track: string) => this.sample(track, t);
    const panel = .926;
    // The song strip and score board use the old sprites, with labels baked into the board.
    const dx = v('songSlide') * 100;
    this.sprite(ctx, 'song-panel', -191, -355.3, 633 * panel * 100 / 53.3333, 122 * panel * 100 / 53.3333);
    this.sprite(ctx, 'song-bar', -191 + (dx - 36.9) * panel, -355.3 - 24.62 * panel, 20.84, 74.66);
    if (t >= 1 / 12) this.text(ctx, info.name || '', 74, -191 + dx * panel, -380, 'left', 920);
    this.text(ctx, (info.level || '').replace(/(\d+)\.\d+/g, '$1'), 29, -191 + (dx + 2.7) * panel, -314, 'left', 400);

    this.sprite(ctx, 'score-panel', 0, 0, 1716 * panel, 325 * panel, v('scorePanel'));
    const scoreText = (str: unknown, size: number, x: number, y: number, track: string) =>
      this.text(ctx, str, size, x * panel, y * panel, 'center', 400, v(track));
    scoreText(String(stats.score).padStart(7, '0'), 80.8, 115.6, -2.2, 'scoreAlpha');
    this.text(ctx, stats.accuracy.toFixed(2) + '%', 30.1, -455 * panel, -1.3, 'right', 150, v('accAlpha'));
    this.text(ctx, stats.maxCombo, 30.1, 768 * panel, -1.6, 'right', 120, v('comboAlpha'));
    for (const [value, x, label] of [[stats.perfect, -69, 'perfect'], [stats.good, 82.7, 'good'],
      [stats.bad, 236.5, 'bad'], [stats.miss, 389, 'miss']] as const) scoreText(value, 26, x, 100.3, label + 'Alpha');
    const badge = view.autoplay ? 'automatic' : stats.score >= 1000000 ? 'all perfect'
      : stats.total > 0 && stats.perfect + stats.good === stats.total ? 'full combo' : '';
    scoreText(badge, 30.1, 596, 44, 'comboAlpha');
    if (!view.autoplay && view.previousBest !== undefined) {
      const delta = stats.score - view.previousBest;
      if (delta > 0) scoreText('NEW BEST', 30, 138, -118.3, 'recordAlpha');
      scoreText(String(view.previousBest).padStart(7, '0'), 30, -30, -118, 'recordAlpha');
      scoreText((delta < 0 ? '-' : '+') + Math.abs(delta), 30, 263.9, -118, 'deltaAlpha');
    }
    const grade = ('grade-' + legacyGrade(stats).toLowerCase()) as Sprite;
    const gradeImage = this.images.get(grade), gradeSize = v('gradeScale') * panel;
    this.sprite(ctx, 'grade-panel', -298.4 * panel, 6.6 * panel, 209 * panel * 1.875, 209 * panel * 1.875, v('gradeAlpha'));
    if (gradeImage) {
      const factor = grade === 'grade-f' ? 100 / 240 : 1;
      this.sprite(ctx, grade, -298.4 * panel, 6.6 * panel, gradeImage.width * gradeSize * factor, gradeImage.height * gradeSize * factor, v('gradeAlpha'));
    }
    const px = .926 * v('playerX') + half - 575, py = -500 - .926 * v('playerY') + 69;
    if (view.showName && v('playerY') < 145) {
      this.sprite(ctx, 'player-panel', px, py, 611, 128);
      if (avatar) {
        ctx.save(); ctx.beginPath(); ctx.rect(px - 266, py - 41, 64, 64); ctx.clip();
        ctx.drawImage(avatar, px - 266, py - 41, 64, 64); ctx.restore();
      }
      this.text(ctx, settings.playerName, 28, px - 170, py - 6, 'left', 330, 1, '#343434');
      this.text(ctx, settings.playerRks.toFixed(2), 27, px + 229, py - 6, 'center', 120, 1, '#343434');
    }
    const units = .926;
    for (const [action, x, y, plate, icon, ix, iy] of [
      ['Retry', -half + v('retryX') * units, -500 + 72.5 * units, 'retry-panel', 'result-retry', -30, -12.5],
      ['Back', half + v('backX') * units, 500 - 72.5 * units, 'back-panel', 'result-back', 30, 12.5],
    ] as const) {
      this.sprite(ctx, plate, x, y, 190 * units, 145 * units);
      this.sprite(ctx, icon, x + ix * units, y + iy * units, 48 * units, 44 * units);
      if (t >= 2.5 && Math.abs(x) < half) this.regions.push({ action, x, y, w: 190 * units, h: 145 * units });
    }
    if (t >= 4 && collectionVisible(settings, !!view.collection, t)) {
      this.text(ctx, collectionReward(settings).text, 25, half - 130, 335, 'right', 220, Math.min(1, (t - 4) * 2));
    }
  }
}
