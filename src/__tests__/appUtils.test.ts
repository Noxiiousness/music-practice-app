import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../storage/db';
import {
  INSTRUMENT_THEME_LIST,
  INSTRUMENT_THEMES,
  normalizeAccentPreset,
} from '../styles/instrumentThemes';
import { DEFAULT_SOUNDFONT_FILE, resolveAlphaTabAssetPaths } from '../utils/alphaTabPaths';
import { formatDateDdMmYyyy, formatDurationSeconds } from '../utils/dateFormatter';

describe('alphaTabPaths', () => {
  it('resolves relative base URL (./) cleanly', () => {
    const paths = resolveAlphaTabAssetPaths('./');
    expect(paths.fontDirectory).toBe('./font/');
    expect(paths.soundFont).toBe(`./soundfont/${DEFAULT_SOUNDFONT_FILE}`);
  });

  it('resolves root base URL (/) cleanly', () => {
    const paths = resolveAlphaTabAssetPaths('/');
    expect(paths.fontDirectory).toBe('/font/');
    expect(paths.soundFont).toBe(`/soundfont/${DEFAULT_SOUNDFONT_FILE}`);
  });

  it('resolves GitHub Pages subfolder base URL cleanly', () => {
    const paths = resolveAlphaTabAssetPaths('/music-app', 'sonivox.sf2');
    expect(paths.fontDirectory).toBe('/music-app/font/');
    expect(paths.soundFont).toBe('/music-app/soundfont/sonivox.sf2');
  });
});

describe('dateFormatter', () => {
  it('formats dates strictly as dd-mm-yyyy', () => {
    const epoch = new Date(2026, 0, 5, 12, 0, 0).getTime(); // 05-01-2026
    expect(formatDateDdMmYyyy(epoch)).toBe('05-01-2026');
  });

  it('formats durations as mm:ss', () => {
    expect(formatDurationSeconds(0)).toBe('00:00');
    expect(formatDurationSeconds(75)).toBe('01:15');
    expect(formatDurationSeconds(605)).toBe('10:05');
  });
});

describe('instrumentThemes', () => {
  it('defines all 6 famous instrument color themes and upgrades legacy presets cleanly', () => {
    expect(INSTRUMENT_THEME_LIST.map((t) => t.id)).toEqual([
      'sunburst',
      'fiesta-red',
      'lake-placid-blue',
      'butterscotch',
      'olympic-white',
      'midnight-obsidian',
    ]);
    for (const theme of INSTRUMENT_THEME_LIST) {
      expect(theme.swatchPrimary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.swatchSecondary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.bodyColorHex).toBeGreaterThanOrEqual(0);
    }
    expect(DEFAULT_SETTINGS.accentPreset).toBe('lake-placid-blue');
    expect(normalizeAccentPreset('sunburst')).toBe('sunburst');
    expect(normalizeAccentPreset('fiesta-red')).toBe('fiesta-red');
    expect(normalizeAccentPreset('butterscotch')).toBe('butterscotch');
    expect(normalizeAccentPreset('olympic-white')).toBe('olympic-white');
    expect(normalizeAccentPreset('midnight-obsidian')).toBe('midnight-obsidian');
    // Legacy mappings stay valid
    expect(normalizeAccentPreset('cobalt')).toBe('lake-placid-blue');
    expect(normalizeAccentPreset('amber')).toBe('sunburst');
    expect(normalizeAccentPreset('crimson')).toBe('fiesta-red');
    expect(normalizeAccentPreset('emerald')).toBe('midnight-obsidian');
    expect(normalizeAccentPreset('unknown')).toBe('lake-placid-blue');
    expect(INSTRUMENT_THEMES.sunburst.useSunburstTexture).toBe(true);
  });
});
