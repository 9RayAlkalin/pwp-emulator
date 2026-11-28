import {
  debugCamera, debugEventNames, debugFps, debugFrameNumber, debugKinds, debugNames, debugNoteCounts, debugWorldPoint,
  noteKinds, type DebugCatalog, type DebugFrame, type DebugKind, type DebugMark, type DebugObject, type Point,
} from '../../player/debug';
import { drawDebugOverlay, drawDebugReadouts, segmentDistance, type DebugDensity, type DebugPanel, type DebugRect } from './overlay';

interface DebugPlayer {
  canvas: HTMLCanvasElement;
  events: EventTarget;
  setDebug(enabled: boolean): boolean;
  debugSnapshot(): { active: boolean; catalog?: DebugCatalog; frame?: DebugFrame };
  debugPaint(frame: DebugFrame, zoom: number, draw: (context: CanvasRenderingContext2D, outside: readonly DebugMark[]) => void): void;
  debugStep(step: -1 | 1): void;
  debugJump(chartTime: number): void;
  seek(time: number): void;
}

const seconds = (value: number) => `${value.toFixed(3)} s`;
const ratio = (current: number, total: number) => `${current} / ${total}`;
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function bindDebug(player: DebugPlayer) {
  const root = element('player');
  const canvas = player.canvas;
  const toggle = element<HTMLButtonElement>('debug-toggle');
  const kind = element<HTMLSelectElement>('debug-kind'), line = element<HTMLSelectElement>('debug-line');
  const query = element<HTMLInputElement>('debug-query');
  const visible = element<HTMLInputElement>('debug-visible'), fake = element<HTMLInputElement>('debug-fake');
  const time = element<HTMLInputElement>('debug-time'), slider = element<HTMLInputElement>('debug-slider');
  const zoom = element<HTMLSelectElement>('debug-zoom');
  const start = element<HTMLInputElement>('debug-start'), end = element<HTMLInputElement>('debug-end');
  const objects = element<HTMLSelectElement>('debug-objects');
  const guideToggle = element<HTMLButtonElement>('debug-guide-toggle'), statsToggle = element<HTMLButtonElement>('debug-stats-toggle');
  const inspectorToggle = element<HTMLButtonElement>('debug-inspector-toggle'), inspector = element('debug-inspector');
  const jump = element<HTMLButtonElement>('debug-jump'), play = element<HTMLButtonElement>('debug-play');
  const prev = element<HTMLButtonElement>('debug-prev'), next = element<HTMLButtonElement>('debug-next');
  const exportButton = element<HTMLButtonElement>('btn-export');
  let enabled = false, guides = true, stats = true, selectDemo = false;
  let catalog: DebugCatalog | undefined;
  let frame: DebugFrame | undefined;
  let selected: DebugObject | undefined;
  let byId = new Map<string, DebugObject>();
  let markers = new Map<string, DebugMark>();
  const totals = new Map<DebugKind, number>();
  let listKey = '', lastListTime = -Infinity;
  let bins: number[] = [], binOffset = NaN;
  let interval: DebugDensity | undefined, intervalKey = '';
  let plot: DebugRect | undefined;

  for (const type of debugKinds) kind.add(new Option(debugNames[type], type));
  const matches = (object: DebugObject) => (!kind.value || object.kind === kind.value) &&
    (!line.value || object.line === Number(line.value)) && (fake.checked || !object.fake) &&
    (!query.value.trim() || `${object.id} ${debugNames[object.kind]}`.toLowerCase().includes(query.value.trim().toLowerCase()));
  const effectActive = (object: DebugObject, time: number) => object.kind === 'effect' && object.start! <= time && time < object.end!;

  function updateCatalog(next: DebugCatalog) {
    catalog = next;
    selected = undefined;
    byId = new Map(next.objects.map(object => [object.id, object]));
    totals.clear();
    for (const { kind } of next.objects) totals.set(kind, (totals.get(kind) ?? 0) + 1);
    const lines = next.objects.filter(object => object.kind === 'line');
    line.replaceChildren(new Option('全部判定线', ''), ...lines.map(object => new Option(`${object.id} · ${object.fields?.[0][1] ?? 0} 音符`, String(object.line))));
    binOffset = NaN;
    intervalKey = listKey = '';
    lastListTime = -Infinity;
    start.value = '0';
  }

  function updateObjects(force = false) {
    if (!catalog || !frame || inspector.hidden) return;
    if (!force && frame.playing && Math.abs(frame.musicTime - lastListTime) < .15) return;
    lastListTime = frame.musicTime;
    const chartTime = frame.chartTime;
    const candidates = catalog.objects.filter(object => matches(object) && (!visible.checked || markers.has(object.id) || effectActive(object, chartTime)));
    if (!visible.checked && !query.value.trim()) candidates.sort((a, b) =>
      Math.abs((a.start ?? chartTime) - chartTime) - Math.abs((b.start ?? chartTime) - chartTime));
    const shown = candidates.slice(0, 100);
    if (selected && !shown.includes(selected)) shown.unshift(selected);
    const key = shown.map(object => object.id).join() + '|' + candidates.length;
    if (key !== listKey) {
      listKey = key;
      objects.replaceChildren(new Option(candidates.length ? `选择物件（${candidates.length}）` : '没有符合条件的物件', ''),
        ...shown.map(object => new Option(`${object.id} · ${debugNames[object.kind]}${object.fake ? ' · Fake' : ''}`, object.id)));
    }
    objects.value = selected?.id ?? '';
  }

  function inspection(current: DebugFrame): DebugPanel | undefined {
    const object = selected;
    if (!object) return inspector.hidden ? undefined : { title: '物件详情', rows: [['点选标记或物件列表', '—']] };
    const mark = markers.get(object.id);
    const title = `${object.id} · ${debugNames[object.kind]}`;
    if (inspector.hidden) return { title, rows: [] };
    const fields: [string, string][] = [];
    if (object.line !== undefined && object.kind !== 'line') fields.push(['判定线', `L${object.line} · ${object.side}`]);
    if (object.start !== undefined) fields.push([object.line ? '头部时间' : '起点', seconds(object.start)]);
    if (object.end !== undefined) fields.push([object.kind === 'hold' ? '尾部时间' : '终点', seconds(object.end)]);
    if (object.kind === 'hold' && object.settle !== undefined) fields.push(['结算时间', seconds(object.settle)]);
    if (object.fake) fields.push(['判定', 'Fake']);
    else if (object.settle !== undefined) {
      fields.push(['判定', current.chartTime > object.settle ? '已结算' : current.chartTime > object.start! ? '已命中' : '待命中']);
    }
    fields.push(['当前帧', mark ? '已标记' : effectActive(object, current.chartTime) ? '生效区间' : '无画面标记']);
    if (mark) fields.push(['谱面坐标', mark.point.map(x => x.toFixed(1)).join(', ')]);
    fields.push(...(object.fields ?? []), ...(mark?.fields ?? []));
    return { title, rows: fields };
  }

  function telemetry(current: DebugFrame, chart: DebugCatalog, compact: boolean): DebugPanel[] {
    const number = debugFrameNumber(current.musicTime, current.duration);
    const timePanel: DebugPanel = { title: chart.chart, rows: compact ? [
      ['音乐', seconds(current.musicTime)], ['帧号', number],
    ] : [
      ['音乐', `${current.musicTime.toFixed(3)} / ${current.duration.toFixed(3)} s`], ['谱面', seconds(current.chartTime)], ['帧号', `${number} · ${debugFps} Hz`],
      ...(chart.history ? [['跳转', 'Lua / RPEN 重置']] as const : []),
    ] };
    if (!stats) return [];
    const onScreen = new Map<DebugKind, number>();
    let ready = 0, active = 0, disabled = 0;
    for (const mark of current.marks) {
      const kind = byId.get(mark.id)?.kind;
      if (kind) onScreen.set(kind, (onScreen.get(kind) ?? 0) + 1);
      if (mark.phase === 'ready') ready++;
      else if (mark.phase === 'active') active++;
      else if (mark.phase === 'disabled') disabled++;
    }
    const hit = debugNoteCounts(chart.notes, current.chartTime);
    const shownNotes = noteKinds.reduce((sum, kind) => sum + (onScreen.get(kind) ?? 0), 0);
    const regionTotal = (totals.get('block') ?? 0) + (totals.get('noise') ?? 0);
    const exteriorNotes = [...markers.values()].filter(mark => mark.id.startsWith('N')).length - shownNotes;
    if (compact) return [timePanel, { title: '谱面统计', rows: [
      ['线', ratio(onScreen.get('line') ?? 0, totals.get('line') ?? 0)], ['音符', ratio(shownNotes, chart.notes.length)],
      ['命中 / 结算', ratio(hit.hit, hit.settled)], ...(exteriorNotes > 0 ? [['场外音符', exteriorNotes]] as const : []), ...(regionTotal ? [['区域', ratio(ready + active + disabled, regionTotal)]] as const : []),
    ] }];
    const panels: DebugPanel[] = [timePanel, { title: '判定线', rows: [
      ['显示 / 总数', ratio(onScreen.get('line') ?? 0, totals.get('line') ?? 0)],
      ...debugEventNames.map((name, i) => [name + '事件', ratio(current.activeEvents[i], chart.eventTotals[i])] as const),
    ] }, { title: '音符', rows: [
      ['显示 / 总数', ratio(shownNotes, chart.notes.length)], ['命中 / 结算', ratio(hit.hit, hit.settled)], ['进行中 Hold', hit.holding],
      ...(exteriorNotes > 0 ? [['场外音符', exteriorNotes]] as const : []),
      ...noteKinds.map(kind => [debugNames[kind], ratio(onScreen.get(kind) ?? 0, totals.get(kind) ?? 0)] as const),
    ] }];
    if (regionTotal) panels.push({ title: '区域', rows: [
      ['显示 / 总数', ratio(ready + active + disabled, regionTotal)], ['生效 / 就绪 / 停用', `${active} / ${ready} / ${disabled}`], ['关键帧', chart.regionKeys],
    ] });
    return panels;
  }

  function density(current: DebugFrame, chart: DebugCatalog): DebugDensity {
    const offset = current.musicTime - current.chartTime, duration = current.duration || 1;
    if (!Number.isFinite(binOffset) || Math.abs(binOffset - offset) > 1e-8) {
      binOffset = offset;
      bins = Array<number>(90).fill(0);
      for (const note of chart.notes) {
        const t = note.start! + offset;
        if (!note.fake && t >= 0 && t <= duration) bins[Math.min(bins.length - 1, Math.floor(t / duration * bins.length))]++;
      }
    }
    const limit = (value: number) => Number.isFinite(value) ? Math.min(duration, Math.max(0, value)) : 0;
    const left = Math.min(limit(start.valueAsNumber), limit(end.valueAsNumber));
    const right = Math.max(limit(start.valueAsNumber), limit(end.valueAsNumber));
    const key = [left, right, binOffset].join();
    if (interval && key === intervalKey) return interval;
    intervalKey = key;
    const notes = chart.notes.filter(note => note.start! + offset >= left && note.start! + offset < right);
    const real = notes.filter(note => !note.fake), groups = new Map<number, number>();
    for (const note of real) {
      const key = Math.round(note.start! * 1e6);
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    const multi = [...groups.values()].filter(count => count > 1).length;
    const perSecond = right > left ? real.length / (right - left) : 0;
    interval = { bins, start: left, end: right, summary: `音符密度 · ${real.length} 音符 · ${perSecond.toFixed(1)}/s`,
      breakdown: `${noteKinds.map(type => `${debugNames[type]} ${real.filter(note => note.kind === type).length}`).join(' · ')} · 多押 ${multi} · Fake ${notes.length - real.length}` };
    return interval;
  }

  function paint() {
    const current = frame, chart = catalog;
    if (!enabled || !current || !chart) return;
    const factor = Number(zoom.value);
    player.debugPaint(current, factor, (ctx, outside) => {
      markers = new Map(current.marks.map(mark => [mark.id, mark]));
      for (const mark of outside) if (!markers.has(mark.id)) markers.set(mark.id, mark);
      if (guides) drawDebugOverlay(ctx, current, factor, byId, markers, selected, matches);
      const sections = telemetry(current, chart, canvas.clientWidth < 640);
      const details = inspection(current);
      plot = drawDebugReadouts(ctx, current, sections, details, inspector.hidden ? undefined : density(current, chart));
      const name = `${chart.chart}，音乐时间 ${seconds(current.musicTime)}，第 ${debugFrameNumber(current.musicTime, current.duration)} 帧`;
      const description = details ? `${details.title}，${details.rows.map(([label, value]) => `${label} ${value}`).join('，')}` : '';
      canvas.setAttribute('aria-label', [name, description].filter(Boolean).join('。'));
    });
  }

  function present(current: DebugFrame) {
    const { catalog: currentCatalog } = player.debugSnapshot();
    if (!enabled || !currentCatalog) return;
    const changed = catalog !== currentCatalog;
    if (changed) updateCatalog(currentCatalog);
    frame = current;
    time.max = start.max = end.max = slider.max = String(current.duration);
    if (changed) end.value = String(current.duration);
    if (document.activeElement !== time) time.value = current.playing ? current.musicTime.toFixed(2) : current.musicTime.toFixed(3);
    slider.value = String(current.musicTime);
    prev.disabled = current.musicTime === 0;
    next.disabled = current.musicTime >= current.duration;
    play.textContent = current.playing ? '暂停' : '播放';
    play.setAttribute('aria-label', current.playing ? '暂停预览' : '播放预览');
    markers = new Map(current.marks.map(mark => [mark.id, mark]));
    if (selectDemo) {
      selectDemo = false;
      selected = currentCatalog.notes.find(note => note.kind === 'hold' && markers.has(note.id));
      start.value = current.musicTime.toFixed(3);
      end.value = Math.min(current.duration, current.musicTime + 5).toFixed(3);
    }
    jump.disabled = selected?.start === undefined;
    paint(); updateObjects();
  }

  function choose(object: DebugObject | undefined) {
    selected = object;
    jump.disabled = object?.start === undefined;
    updateObjects(true); paint();
  }

  function setInspector(open: boolean) {
    inspectorToggle.setAttribute('aria-expanded', String(open));
    inspector.hidden = !open;
    updateObjects(true); paint();
  }

  function setEnabled(active: boolean, demo = false) {
    if (!player.setDebug(active)) return false;
    enabled = active;
    root.toggleAttribute('data-debug', active);
    toggle.setAttribute('aria-pressed', String(active));
    for (const id of ['debug-toolbar', 'debug-scrub']) element(id).hidden = !active;
    setInspector(false);
    exportButton.disabled = active;
    if (active) {
      selectDemo = demo;
      catalog = frame = selected = undefined;
      markers.clear();
      root.scrollIntoView({ block: 'start' });
    } else {
      canvas.setAttribute('aria-label', '谱面模拟器');
      toggle.focus({ preventScroll: true });
    }
    window.dispatchEvent(new Event('resize'));
    return true;
  }

  toggle.onclick = () => setEnabled(true);
  element('debug-close').onclick = () => setEnabled(false);
  inspectorToggle.onclick = () => setInspector(inspector.hidden);
  guideToggle.onclick = () => { guides = !guides; guideToggle.setAttribute('aria-pressed', String(guides)); paint(); };
  statsToggle.onclick = () => { stats = !stats; statsToggle.setAttribute('aria-pressed', String(stats)); paint(); };
  zoom.onchange = () => { paint(); updateObjects(true); };
  slider.oninput = () => { if (Number.isFinite(slider.valueAsNumber)) player.seek(slider.valueAsNumber); };
  prev.onclick = () => player.debugStep(-1);
  next.onclick = () => player.debugStep(1);
  play.onclick = () => element<HTMLButtonElement>('btn-play').click();
  time.onchange = () => { if (Number.isFinite(time.valueAsNumber)) player.seek(time.valueAsNumber); };
  time.onkeydown = event => { if (event.key === 'Enter') time.blur(); };
  jump.onclick = () => { if (selected?.start !== undefined) player.debugJump(selected.start); };
  const applyFilters = () => { updateObjects(true); paint(); };
  query.oninput = applyFilters;
  kind.onchange = line.onchange = visible.onchange = fake.onchange = applyFilters;
  objects.onchange = () => choose(byId.get(objects.value));
  start.onchange = end.onchange = paint;
  element('debug-range').onclick = () => {
    if (!frame) return;
    start.value = frame.musicTime.toFixed(3);
    end.value = Math.min(frame.duration, frame.musicTime + 5).toFixed(3);
    paint();
  };
  canvas.addEventListener('click', event => {
    if (!enabled || !frame) return;
    const bounds = canvas.getBoundingClientRect();
    const pos: Point = [(event.clientX - bounds.left) * frame.width / bounds.width, (event.clientY - bounds.top) * frame.height / bounds.height];
    if (plot && pos[0] >= plot.x && pos[0] <= plot.x + plot.width && pos[1] >= plot.y && pos[1] <= plot.y + plot.height) {
      player.seek((pos[0] - plot.x) / plot.width * frame.duration); return;
    }
    if (!guides) return;
    const factor = Number(zoom.value);
    const [x, y] = debugWorldPoint(pos, debugCamera(frame.width, frame.height, factor));
    const { left, width } = frame.viewport;
    if (factor >= 1 && (x < left || x > left + width || y < 0 || y > frame.height)) return;
    let nearest: DebugObject | undefined, best = 16 * frame.width / bounds.width / factor;
    for (const mark of markers.values()) {
      const object = byId.get(mark.id);
      if (!object || !matches(object)) continue;
      const d = mark.outline?.reduce((best, point, i, path) =>
        Math.min(best, segmentDistance(x, y, point, path[(i + 1) % path.length])), Infinity)
        ?? segmentDistance(x, y, mark.point, mark.end ?? mark.point);
      if (d < best) { nearest = object; best = d; }
    }
    if (nearest) choose(nearest);
  });
  player.events.addEventListener('loaded', () => { toggle.disabled = false; });
  player.events.addEventListener('debugframe', event => present((event as CustomEvent<DebugFrame>).detail));
  return setEnabled;
}
