import { describe, expect, it } from 'vitest';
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
