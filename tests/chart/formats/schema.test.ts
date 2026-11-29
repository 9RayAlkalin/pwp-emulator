import { expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../schema/zepc-v2.schema.json';

const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
ajv.addSchema(schema, schema.$id);
const bundle = ajv.compile({ $ref: `${schema.$id}#/$defs/bundle` });
const chart = ajv.compile({ $ref: `${schema.$id}#/$defs/chart` });

const baseBundle = () => ({
  zepcVersion: 2,
  kind: 'bundle',
  name: 'Song',
  assets: [
    { id: 'music-main', type: 'audio', path: 'assets/music.ogg' },
    { id: 'chart-in', type: 'chart', path: 'charts/in.chart.yaml' },
  ],
  difficulties: [{ id: 'in', name: 'IN', level: 14, chart: 'chart-in' }],
});

const baseChart = () => ({
  zepcVersion: 2,
  kind: 'chart',
  id: 'chart-in',
  timing: { bpm: 120 },
  lines: [{
    id: 'main',
    eventLayers: [],
    notes: [{ id: 'n1', type: 'tap', beat: 4, x: 0.5 }],
  }],
});

it('accepts strict v2 bundle and chart documents', () => {
  expect(bundle(baseBundle())).toBe(true);
  expect(chart(baseChart())).toBe(true);
});

it('accepts RPE event fields with independent axes and separate extended events', () => {
  expect(chart({ ...baseChart(), lines: [{
    id: 'main',
    eventLayers: [{
      id: 'base',
      moveXEvents: [{ startTime: 0, endTime: 4, start: 0, end: 0.25, easingType: 1 }],
      moveYEvents: [{ startTime: 1, endTime: 3, start: 0, end: -0.25, easingType: 9 }],
      rotateEvents: [{ startTime: 0, endTime: 4, start: 0, end: 30 }],
      alphaEvents: [],
      speedEvents: [],
    }, { id: 'shake', moveXEvents: [{ startTime: 2, endTime: 2.25, start: 0, end: 0.03 }] }],
    extended: [{
      id: 'appearance',
      scaleXEvents: [{ startTime: 0, endTime: 2, start: 1, end: 1.25, easingType: 3 }],
      scaleYEvents: [{ startTime: 2, endTime: 3, start: 1, end: 0.75, easingType: 6 }],
      colorEvents: [{ startTime: 0, endTime: 0, start: [255, 255, 255], end: [255, 0, 0] }],
      textEvents: [{ startTime: 4, endTime: 5, start: '', end: 'GO', font: 'hud-font' }],
    }, { id: 'pulse', scaleXEvents: [{ startTime: 2, endTime: 2.25, start: 1, end: 1.1 }] }],
    notes: [],
  }, {
    id: 'child', parent: 'main',
    eventLayers: [{ id: 'base', moveYEvents: [{ startTime: 2, endTime: 2, start: 0, end: 0.25 }] }],
    notes: [],
  }] })).toBe(true);
});

it('rejects former draft fields and missing layer IDs', () => {
  const line = baseChart().lines[0];
  expect(chart({ ...baseChart(), lines: [{ ...line, tracks: {} }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    ...line, eventLayers: [{ id: 'base', events: {} }],
  }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    ...line, eventLayers: [{}],
  }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    ...line, eventLayers: [{ id: 'base', rotateEvents: [{ startBeat: 0, endBeat: 2, from: 0, to: 90, easing: 1 }] }],
  }] })).toBe(false);
});

it.each(['position', 'scale', 'positionX', 'rotation', 'opacity', 'scrollSpeed'])('rejects the former %s track name', key => {
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', eventLayers: [{ id: 'base', [key]: [] }], notes: [],
  }] })).toBe(false);
  expect(chart.errors).toEqual(expect.arrayContaining([
    expect.objectContaining({ keyword: 'additionalProperties', params: { additionalProperty: key } }),
  ]));
});

it.each(['moveXEvents', 'moveYEvents', 'scaleXEvents', 'scaleYEvents'])('rejects vector values on %s', key => {
  const events = [{ startTime: 0, endTime: 2, start: { x: 0, y: 0 }, end: { x: 0.25, y: -0.25 } }];
  const extended = key.startsWith('scale');
  expect(chart({ ...baseChart(), lines: [{
    id: 'main',
    eventLayers: extended ? [] : [{ id: 'base', [key]: events }],
    ...(extended ? { extended: [{ id: 'appearance', [key]: events }] } : {}),
    notes: [],
  }] })).toBe(false);
  const eventPath = `/lines/0/${extended ? 'extended/0' : 'eventLayers/0'}/${key}/0`;
  expect(chart.errors).toEqual(expect.arrayContaining([
    expect.objectContaining({ keyword: 'type', instancePath: `${eventPath}/start` }),
    expect.objectContaining({ keyword: 'type', instancePath: `${eventPath}/end` }),
  ]));
});

it('rejects extended events in ordinary layers and ordinary events in extended', () => {
  const line = baseChart().lines[0];
  expect(chart({ ...baseChart(), lines: [{ ...line, eventLayers: [{ id: 'base', scaleXEvents: [] }] }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: [{ id: 'appearance', moveXEvents: [] }] }] })).toBe(false);
});

it('requires IDs for extended layers and rejects the former single extended object', () => {
  const line = baseChart().lines[0];
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: [] }] })).toBe(true);
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: [{ id: 'appearance' }] }] })).toBe(true);
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: [{ scaleXEvents: [] }] }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: { scaleXEvents: [] } }] })).toBe(false);
});

it('requires numeric beats and a supported easingType', () => {
  const line = baseChart().lines[0];
  const event = { startTime: 0, endTime: 2, start: 0, end: 1 };
  expect(chart({ ...baseChart(), lines: [{ ...line, eventLayers: [{ id: 'base', moveXEvents: [{ ...event, startTime: [0, 0, 1] }] }] }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{ ...line, extended: [{ id: 'appearance', scaleYEvents: [{ ...event, easingType: 30 }] }] }] })).toBe(false);
});

it('rejects unknown keys and numeric note types', () => {
  expect(bundle({ ...baseBundle(), extra: true })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', eventLayers: [], notes: [{ id: 'n1', type: 1, beat: 4, x: 0.5 }],
  }] })).toBe(false);
});

it('requires duration only for hold notes', () => {
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', eventLayers: [], notes: [{ id: 'n1', type: 'hold', beat: 4, x: 0.5 }],
  }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', eventLayers: [], notes: [{ id: 'n1', type: 'hold', beat: 4, x: 0.5, duration: 2 }],
  }] })).toBe(true);
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', eventLayers: [], notes: [{ id: 'n1', type: 'tap', beat: 4, x: 0.5, duration: 2 }],
  }] })).toBe(false);
});

it('rejects array anchors and accepts point objects', () => {
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', anchor: [0.5, 0.5], eventLayers: [], notes: [],
  }] })).toBe(false);
  expect(chart({ ...baseChart(), lines: [{
    id: 'main', anchor: { x: 0.5, y: 0.5 }, eventLayers: [], notes: [],
  }] })).toBe(true);
});
