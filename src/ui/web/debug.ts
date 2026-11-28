import {
  debugEventNames, debugFps, debugFrameNumber, debugKinds, debugNames, debugNoteCounts, noteKinds,
  type DebugCatalog, type DebugFrame, type DebugMark, type DebugObject,
} from '../../player/debug';
import { debugColors, drawDebugOverlay, segmentDistance } from './overlay';

interface DebugPlayer {
  events: EventTarget;
  setDebug(enabled: boolean): boolean;
  debugSnapshot(): { active: boolean; catalog?: DebugCatalog; frame?: DebugFrame };
  debugStep(step: -1 | 1): void;
  debugJump(chartTime: number): void;
  seek(time: number): void;
}

const seconds = (value: number) => `${value.toFixed(3)} s`;
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, value: string) => { element(id).textContent = value; };

function showFields(container: HTMLElement, fields: readonly (readonly [string, string | number])[]) {
  container.replaceChildren(...fields.map(([label, value]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = String(value);
    row.append(term, detail);
    return row;
  }));
}

export function bindDebug(player: DebugPlayer) {
  const root = element('player');
  const toggle = element<HTMLButtonElement>('debug-toggle');
  const kind = element<HTMLSelectElement>('debug-kind'), line = element<HTMLSelectElement>('debug-line');
  const query = element<HTMLInputElement>('debug-query');
  const visible = element<HTMLInputElement>('debug-visible'), fake = element<HTMLInputElement>('debug-fake');
  const labels = element<HTMLInputElement>('debug-labels');
  const time = element<HTMLInputElement>('debug-time'), marks = element<HTMLCanvasElement>('debug-marks');
  const density = element<HTMLCanvasElement>('debug-density');
  const start = element<HTMLInputElement>('debug-start'), end = element<HTMLInputElement>('debug-end');
  const list = element('debug-objects');
  const guideToggle = element<HTMLButtonElement>('debug-guide-toggle');
  const statsToggle = element<HTMLButtonElement>('debug-stats-toggle');
  const inspectorToggle = element<HTMLButtonElement>('debug-inspector-toggle');
  const slider = element<HTMLInputElement>('debug-slider');
  const picked = element<HTMLButtonElement>('debug-picked');
  const telemetry = element('debug-telemetry');
  const zoom = element<HTMLSelectElement>('debug-zoom');
  const play = element<HTMLButtonElement>('debug-play');
  const exportButton = element<HTMLButtonElement>('btn-export');
  let catalog: DebugCatalog | undefined;
  let frame: DebugFrame | undefined;
  let byId = new Map<string, DebugObject>();
  let markers = new Map<string, DebugMark>();
  let selected: DebugObject | undefined;
  let selectDemo = false;
  let listKey = '';
  let lastListTime = -Infinity;
  let bins: number[] = [];
  let binOffset = NaN;
  let rangeKey = '';
  let lastPanelTime = -Infinity;
  const objectTotals = new Map<DebugObject['kind'], number>();

  for (const type of debugKinds) kind.add(new Option(debugNames[type], type));
  const matches = (object: DebugObject) => (!kind.value || object.kind === kind.value) &&
    (!line.value || object.line === Number(line.value)) && (fake.checked || !object.fake) &&
    (!query.value.trim() || `${object.id} ${debugNames[object.kind]}`.toLowerCase().includes(query.value.trim().toLowerCase()));
  const effectActive = (object: DebugObject) => object.kind === 'effect' && frame !== undefined &&
    object.start! <= frame.chartTime && frame.chartTime < object.end!;

  function updateCatalog(next: DebugCatalog) {
    catalog = next;
    selected = undefined;
    byId = new Map(next.objects.map(object => [object.id, object]));
    objectTotals.clear();
    for (const { kind } of next.objects) objectTotals.set(kind, (objectTotals.get(kind) ?? 0) + 1);
    const lines = next.objects.filter(object => object.kind === 'line');
    line.replaceChildren(new Option('全部判定线', ''), ...lines.map(object => new Option(`${object.id} · ${object.fields?.[0][1] ?? 0} 音符`, String(object.line))));
    text('debug-title', next.chart);
    text('debug-total', `${next.notes.length.toLocaleString()} 个音符`);
    element('debug-history').hidden = !next.history;
    binOffset = NaN;
    rangeKey = '';
    lastPanelTime = -Infinity;
    listKey = '';
    start.value = '0'; end.value = '0';
    updateTotals();
  }

  function updateTotals() {
    if (!catalog) return;
    const notes = line.value ? catalog.notes.filter(note => note.line === Number(line.value)) : catalog.notes;
    const fakeCount = notes.filter(note => note.fake).length;
    const counts = noteKinds.map(type => [debugNames[type], notes.filter(note => note.kind === type && !note.fake).length] as const);
    text('debug-total', `${line.value ? 'L' + line.value + ' · ' : ''}${notes.length.toLocaleString()} 个音符`);
    showFields(element('debug-totals'), [...counts, ['可计分', notes.length - fakeCount], ['Fake', fakeCount],
      ...(line.value ? [['判定线', 'L' + line.value] as const] : [
        ['判定线', catalog.objects.filter(object => object.kind === 'line').length] as const,
        ['区域', catalog.objects.filter(object => object.kind === 'block' || object.kind === 'noise').length] as const,
      ]),
    ]);
  }

  function updateList(force = false) {
    if (!catalog) return;
    if (!force && frame?.playing && Math.abs(frame.musicTime - lastListTime) < .15) return;
    lastListTime = frame?.musicTime ?? 0;
    const candidates = catalog.objects.filter(object => matches(object) && (!visible.checked || markers.has(object.id) || effectActive(object)));
    const objects = visible.checked || query.value.trim() ? candidates : [...candidates].sort((a, b) =>
      Math.abs((a.start ?? frame?.chartTime ?? 0) - (frame?.chartTime ?? 0)) - Math.abs((b.start ?? frame?.chartTime ?? 0) - (frame?.chartTime ?? 0)));
    const shown = objects.slice(0, 100);
    text('debug-object-count', shown.length < objects.length ? `${shown.length} / ${objects.length}` : `${shown.length} 项`);
    const key = shown.map(object => object.id).join() + '|' + selected?.id;
    if (key === listKey) return;
    listKey = key;
    const active = document.activeElement instanceof HTMLButtonElement && list.contains(document.activeElement)
      ? document.activeElement.dataset.object : undefined;
    const rows = shown.map(object => {
      const row = document.createElement('li'), button = document.createElement('button');
      button.className = 'debug-object';
      button.dataset.object = object.id;
      button.setAttribute('aria-pressed', String(object === selected));
      button.style.setProperty('--object-color', debugColors[object.kind]);
      button.onclick = () => choose(object);
      const label = document.createElement('span'), id = document.createElement('b'), type = document.createElement('span');
      label.className = 'debug-object-label';
      id.textContent = object.id;
      type.textContent = `${debugNames[object.kind]}${object.fake ? ' · Fake' : ''}`;
      label.append(id, type);
      const when = document.createElement('span');
      when.className = 'debug-object-time';
      when.textContent = object.start === undefined ? '—' : seconds(object.start);
      button.append(label, when);
      row.append(button);
      return row;
    });
    if (!rows.length) {
      const empty = document.createElement('li');
      empty.className = 'debug-empty';
      empty.textContent = '没有符合条件的物件';
      rows.push(empty);
    }
    const scroll = list.scrollTop;
    list.replaceChildren(...rows);
    list.scrollTop = scroll;
    if (active) rows.find(row => row.firstElementChild instanceof HTMLButtonElement && row.firstElementChild.dataset.object === active)
      ?.querySelector('button')?.focus({ preventScroll: true });
  }

  function updateDetails() {
    const object = selected;
    const jump = element<HTMLButtonElement>('debug-jump');
    jump.hidden = object?.start === undefined;
    text('debug-selection', object ? `${object.id} · ${debugNames[object.kind]}` : '物件详情');
    if (!object) {
      showFields(element('debug-details'), [['点选画面标记或列表中的物件', '']]);
      return;
    }
    const mark = markers.get(object.id);
    const fields: [string, string][] = [];
    if (object.line !== undefined && object.kind !== 'line') fields.push(['判定线', `L${object.line} · ${object.side}`]);
    if (object.start !== undefined) fields.push([object.line ? '头部时间' : '起点', seconds(object.start)]);
    if (object.end !== undefined) fields.push([object.kind === 'hold' ? '尾部时间' : '终点', seconds(object.end)]);
    if (object.kind === 'hold' && object.settle !== undefined) fields.push(['结算时间', seconds(object.settle)]);
    if (object.fake) fields.push(['判定', 'Fake']);
    else if (object.settle !== undefined && frame) {
      const judge = frame.chartTime > object.settle ? '已结算' : frame.chartTime > object.start! ? '已命中' : '待命中';
      fields.push(['判定', judge]);
    }
    fields.push(['当前帧', mark ? '已标记' : effectActive(object) ? '生效区间' : '无画面标记']);
    if (mark) fields.push(['画布坐标', mark.point.map(x => x.toFixed(1)).join(', ')]);
    fields.push(...(object.fields ?? []), ...(mark?.fields ?? []));
    showFields(element('debug-details'), fields);
  }

  function drawMarks() {
    marks.hidden = !labels.checked;
    guideToggle.setAttribute('aria-pressed', String(labels.checked));
    if (frame && labels.checked) drawDebugOverlay(marks, frame, byId, markers, selected, matches);
  }

  function updateTelemetry(next: DebugFrame, counts: ReturnType<typeof debugNoteCounts>) {
    if (!catalog || telemetry.hidden) return;
    const visibleCounts = new Map<DebugObject['kind'], number>();
    let ready = 0, active = 0, disabled = 0;
    for (const mark of next.marks) {
      const kind = byId.get(mark.id)?.kind;
      if (kind) visibleCounts.set(kind, (visibleCounts.get(kind) ?? 0) + 1);
      if (mark.phase === 'ready') ready++;
      else if (mark.phase === 'active') active++;
      else if (mark.phase === 'disabled') disabled++;
    }
    const ratio = (current: number, total: number) => `${current} / ${total}`;
    const visibleNotes = noteKinds.reduce((sum, kind) => sum + (visibleCounts.get(kind) ?? 0), 0);
    showFields(element('debug-live-time'), [['谱面', seconds(next.chartTime)], ['音乐', seconds(next.musicTime)]]);
    showFields(element('debug-live-lines'), [
      ['显示 / 总数', ratio(visibleCounts.get('line') ?? 0, objectTotals.get('line') ?? 0)],
      ...debugEventNames.map((name, i) => [name + '事件', ratio(next.activeEvents[i], catalog!.eventTotals[i])] as const),
    ]);
    showFields(element('debug-live-notes'), [
      ['显示 / 总数', ratio(visibleNotes, catalog.notes.length)], ['已命中 / 已结算', ratio(counts.hit, counts.settled)], ['进行中 Hold', counts.holding],
      ...noteKinds.map(kind => [debugNames[kind], ratio(visibleCounts.get(kind) ?? 0, objectTotals.get(kind) ?? 0)] as const),
    ]);
    const regionTotal = (objectTotals.get('block') ?? 0) + (objectTotals.get('noise') ?? 0);
    element('debug-live-regions').parentElement!.hidden = !regionTotal;
    showFields(element('debug-live-regions'), [
      ['显示 / 总数', ratio(ready + active + disabled, regionTotal)], ['生效 / 就绪 / 停用', `${active} / ${ready} / ${disabled}`], ['关键帧', catalog.regionKeys],
    ]);
  }

  function drawDensity() {
    if (!catalog || !frame) return;
    const offset = frame.musicTime - frame.chartTime, duration = frame.duration || 1;
    if (!Number.isFinite(binOffset) || Math.abs(binOffset - offset) > 1e-8) {
      binOffset = offset;
      bins = Array<number>(90).fill(0);
      for (const note of catalog.notes) {
        const t = note.start! + offset;
        if (!note.fake && t >= 0 && t <= duration) bins[Math.min(bins.length - 1, Math.floor(t / duration * bins.length))]++;
      }
    }
    const limit = (value: number) => Number.isFinite(value) ? Math.min(duration, Math.max(0, value)) : 0;
    const left = Math.min(limit(start.valueAsNumber), limit(end.valueAsNumber));
    const right = Math.max(limit(start.valueAsNumber), limit(end.valueAsNumber));
    const ctx = density.getContext('2d')!, { width, height } = density;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#101615'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#243933'; ctx.fillRect(left / duration * width, 0, (right - left) / duration * width, height);
    const max = Math.max(1, ...bins), step = width / bins.length;
    ctx.fillStyle = '#659e89';
    bins.forEach((value, i) => { const h = value / max * (height - 8); ctx.fillRect(i * step, height - h, Math.max(1, step - 1), h); });
    ctx.fillStyle = '#bcffdc'; ctx.fillRect(Math.min(width - 1, frame.musicTime / duration * width), 0, 2, height);
    const key = [left, right, binOffset].join();
    if (key === rangeKey) return;
    rangeKey = key;
    const notes = catalog.notes.filter(note => note.start! + offset >= left && note.start! + offset < right);
    const real = notes.filter(note => !note.fake), groups = new Map<number, number>();
    for (const note of real) { const key = Math.round(note.start! * 1e6); groups.set(key, (groups.get(key) ?? 0) + 1); }
    const multi = [...groups.values()].filter(count => count > 1).length;
    text('debug-density-total', `${real.length} 音符 · ${right > left ? (real.length / (right - left)).toFixed(1) : '0.0'}/s`);
    text('debug-density-kinds', `${noteKinds.map(type => `${debugNames[type]} ${real.filter(note => note.kind === type).length}`).join(' · ')} · 多押 ${multi} 组 · Fake ${notes.length - real.length}`);
  }

  function present(next: DebugFrame) {
    const { catalog: nextCatalog } = player.debugSnapshot();
    if (!nextCatalog) return;
    const changed = catalog !== nextCatalog;
    if (changed) updateCatalog(nextCatalog);
    frame = next;
    time.max = start.max = end.max = String(next.duration);
    if (changed) end.value = String(next.duration);
    if (document.activeElement !== time) time.value = next.musicTime.toFixed(3);
    slider.max = String(next.duration);
    slider.value = String(next.musicTime);
    text('debug-scrub-time', next.musicTime.toFixed(3) + ' / ' + next.duration.toFixed(3) + ' s');
    text('debug-chart-time', seconds(next.chartTime));
    const number = debugFrameNumber(next.musicTime, next.duration);
    text('debug-frame', `${number} · ${debugFps} Hz`);
    element<HTMLButtonElement>('debug-prev').disabled = number === 0;
    element<HTMLButtonElement>('debug-next').disabled = next.musicTime >= next.duration;
    play.textContent = next.playing ? '暂停' : '播放';
    play.setAttribute('aria-label', next.playing ? '暂停预览' : '播放预览');
    markers = new Map(next.marks.map(mark => [mark.id, mark]));
    if (selectDemo) {
      selectDemo = false;
      selected = nextCatalog.notes.find(note => note.kind === 'hold' && markers.has(note.id));
      start.value = next.musicTime.toFixed(3);
      end.value = Math.min(next.duration, next.musicTime + 5).toFixed(3);
    }
    drawMarks(); drawDensity();
    if (next.playing && !changed && Math.abs(next.musicTime - lastPanelTime) < .12) return;
    lastPanelTime = next.musicTime;
    const counts = debugNoteCounts(nextCatalog.notes, next.chartTime);
    picked.hidden = !selected;
    if (selected) picked.textContent = selected.id + ' · ' + debugNames[selected.kind];
    updateTelemetry(next, counts);
    text('debug-score', `${next.score.toLocaleString()} 分`);
    showFields(element('debug-stats'), [
      ['判定线', next.marks.filter(mark => byId.get(mark.id)?.kind === 'line').length],
      ['可见音符', next.marks.filter(mark => mark.id.startsWith('N')).length],
      ['进行中 Hold', counts.holding], ['区域', next.marks.filter(mark => mark.outline).length],
      ['已命中', counts.hit], ['已结算', counts.settled], ['Combo', next.combo],
    ]);
    updateList(); updateDetails();
  }

  function choose(object: DebugObject) {
    selected = object;
    picked.hidden = false;
    picked.textContent = object.id + ' · ' + debugNames[object.kind];
    updateList(true); updateDetails(); drawMarks();
  }

  function setInspector(open: boolean) {
    root.toggleAttribute('data-inspector', open);
    inspectorToggle.setAttribute('aria-expanded', String(open));
    for (const id of ['debug-inspector', 'debug-footer']) element(id).hidden = !open;
    window.dispatchEvent(new Event('resize'));
  }

  function setEnabled(active: boolean, demo = false) {
    if (!player.setDebug(active)) return false;
    root.toggleAttribute('data-debug', active);
    toggle.setAttribute('aria-pressed', String(active));
    for (const id of ['debug-toolbar', 'debug-scrub']) element(id).hidden = !active;
    setInspector(false);
    telemetry.hidden = !active || statsToggle.getAttribute('aria-pressed') === 'false';
    picked.hidden = true;
    marks.hidden = !active || !labels.checked;
    exportButton.disabled = active;
    if (active) {
      selectDemo = demo;
      catalog = undefined; frame = undefined; lastListTime = -Infinity; listKey = '';
      selected = undefined; markers.clear();
      updateDetails();
      root.scrollIntoView({ block: 'start' });
    } else toggle.focus({ preventScroll: true });
    window.dispatchEvent(new Event('resize'));
    return true;
  }

  toggle.onclick = () => setEnabled(true);
  element('debug-close').onclick = () => setEnabled(false);
  inspectorToggle.onclick = () => setInspector(inspectorToggle.getAttribute('aria-expanded') !== 'true');
  picked.onclick = () => setInspector(true);
  guideToggle.onclick = () => { labels.checked = !labels.checked; drawMarks(); };
  zoom.onchange = () => root.style.setProperty('--debug-zoom', zoom.value);
  statsToggle.onclick = () => {
    telemetry.hidden = !telemetry.hidden;
    statsToggle.setAttribute('aria-pressed', String(!telemetry.hidden));
    if (frame && catalog) updateTelemetry(frame, debugNoteCounts(catalog.notes, frame.chartTime));
  };
  slider.oninput = () => { if (Number.isFinite(slider.valueAsNumber)) player.seek(slider.valueAsNumber); };
  element('debug-prev').onclick = () => player.debugStep(-1);
  element('debug-next').onclick = () => player.debugStep(1);
  play.onclick = () => element<HTMLButtonElement>('btn-play').click();
  time.onchange = () => { if (Number.isFinite(time.valueAsNumber)) player.seek(time.valueAsNumber); };
  time.onkeydown = event => { if (event.key === 'Enter') time.blur(); };
  element('debug-jump').onclick = () => { if (selected?.start !== undefined) player.debugJump(selected.start); };
  const applyFilters = () => { updateList(true); updateTotals(); drawMarks(); };
  query.oninput = applyFilters;
  kind.onchange = line.onchange = visible.onchange = fake.onchange = applyFilters;
  labels.onchange = drawMarks;
  start.onchange = end.onchange = drawDensity;
  element('debug-range').onclick = () => {
    if (!frame) return;
    start.value = frame.musicTime.toFixed(3);
    end.value = Math.min(frame.duration, frame.musicTime + 5).toFixed(3);
    drawDensity();
  };
  density.onclick = event => { if (frame) player.seek(event.offsetX / density.clientWidth * frame.duration); };
  marks.onclick = event => {
    if (!frame) return;
    const bounds = marks.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * marks.width / bounds.width;
    const y = (event.clientY - bounds.top) * marks.height / bounds.height;
    let nearest: DebugObject | undefined, best = 20 * marks.width / bounds.width;
    for (const mark of frame.marks) {
      const object = byId.get(mark.id);
      if (!object || !matches(object)) continue;
      const d = mark.outline?.reduce((best, point, i, path) =>
        Math.min(best, segmentDistance(x, y, point, path[(i + 1) % path.length])), Infinity)
        ?? segmentDistance(x, y, mark.point, mark.end ?? mark.point);
      if (d < best) { nearest = object; best = d; }
    }
    if (nearest) choose(nearest);
  };
  player.events.addEventListener('loaded', () => { toggle.disabled = false; });
  player.events.addEventListener('debugframe', event => {
    present((event as CustomEvent<DebugFrame>).detail);
  });
  return setEnabled;
}
