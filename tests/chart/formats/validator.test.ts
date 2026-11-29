import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { stringify } from 'yaml';
import { expect, it } from 'vitest';

const cli = fileURLToPath(new URL('../../../scripts/validate-zepc.mjs', import.meta.url));

it('validates ordinary and extended event semantics in directories and archives', async () => {
  const temp = process.platform === 'win32' ? 'C:/Users/Administrator/AppData/Local/Temp/2/opencode' : tmpdir();
  const root = await mkdtemp(join(temp, 'zepc-events-'));
  const manifest = {
    zepcVersion: 2, kind: 'bundle', name: 'Events',
    assets: [
      { id: 'chart-main', type: 'chart', path: 'chart.yaml' },
      { id: 'hud-font', type: 'font', path: 'hud.ttf' },
    ],
    difficulties: [{ id: 'in', name: 'IN', level: 14, chart: 'chart-main' }],
  };
  const event = { startTime: 0, endTime: 4, start: 0, end: 1 };
  const valid = {
    zepcVersion: 2, kind: 'chart', id: 'chart-main', timing: { bpm: 120 },
    lines: [{
      id: 'main',
      eventLayers: [{ id: 'base', moveXEvents: [event] }, { id: 'shake', moveYEvents: [event] }],
      extended: [{
        id: 'appearance',
        scaleXEvents: [event],
        textEvents: [{ ...event, start: '', end: 'GO', font: 'hud-font' }],
      }, { id: 'pulse', scaleXEvents: [{ ...event, start: 1, end: 1.1 }], textEvents: [] }],
      notes: [],
    }, { id: 'child', parent: 'main', eventLayers: [{ id: 'base' }], notes: [] }],
  };
  const invalid = structuredClone(valid);
  invalid.lines[0].eventLayers[1].id = 'base';
  const base = invalid.lines[0].eventLayers[0];
  if ('moveXEvents' in base) base.moveXEvents![0].endTime = -1;
  invalid.lines[0].extended![1].id = 'appearance';
  invalid.lines[0].extended!.push({ id: 'base', scaleXEvents: [], textEvents: [] });
  invalid.lines[0].extended![0].scaleXEvents[0] = { ...event, endTime: -1 };
  invalid.lines[0].extended![0].textEvents[0].font = 'chart-main';

  try {
    for (const [document, status] of [[valid, 0], [invalid, 1]] as const) {
      const zip = new JSZip();
      for (const [name, contents] of Object.entries({
        'meta.yaml': stringify(manifest), 'chart.yaml': stringify(document), 'hud.ttf': 'fixture',
      })) {
        await writeFile(join(root, name), contents);
        zip.file(name, contents);
      }
      const archive = join(root, 'song.zepc');
      await writeFile(archive, await zip.generateAsync({ type: 'nodebuffer' }));
      for (const target of [root, archive]) {
        const result = spawnSync(process.execPath, [cli, target], { encoding: 'utf8' });
        expect(result.status, result.stderr).toBe(status);
        if (status === 0) expect(result.stdout).toContain('OK');
        else {
          expect(result.stderr).toMatch(/ZEPC_DUPLICATE_ID.*eventLayers\/1\/id/);
          expect(result.stderr).toMatch(/ZEPC_EVENT_TIME.*eventLayers\/0\/moveXEvents\/0\/endTime/);
          expect(result.stderr).toMatch(/ZEPC_DUPLICATE_ID.*extended\/1\/id/);
          expect(result.stderr).toMatch(/ZEPC_DUPLICATE_ID.*extended\/2\/id/);
          expect(result.stderr).toMatch(/ZEPC_EVENT_TIME.*extended\/0\/scaleXEvents\/0\/endTime/);
          expect(result.stderr).toMatch(/ZEPC_REF_TYPE.*extended\/0\/textEvents\/0\/font/);
        }
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
