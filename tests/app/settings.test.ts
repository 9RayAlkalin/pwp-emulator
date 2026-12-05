import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaults, loadSettings, saveSettings } from '../../src/app/settings';

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('keeps the modern HUD without a song name bar for settings saved before these options existed', () => {
  stored.set('pwp.settings', JSON.stringify({ volume: .45 }));
  expect(loadSettings()).toMatchObject({ gameHudStyle: 'modern', showSongNameBar: false, volume: .45 });
});

it('stores HUD style and song name bar visibility independently', () => {
  for (const gameHudStyle of ['modern', 'legacy'] as const) {
    for (const showSongNameBar of [false, true]) {
      saveSettings({ ...defaults, gameHudStyle, showSongNameBar });
      expect(loadSettings()).toMatchObject({ gameHudStyle, showSongNameBar });
    }
  }
});

it('rejects unsupported HUD styles and non-boolean name bar visibility', () => {
  stored.set('pwp.settings', JSON.stringify({ gameHudStyle: 'unknown', showSongNameBar: 'true' }));
  expect(loadSettings()).toMatchObject({ gameHudStyle: 'modern', showSongNameBar: false });
});
