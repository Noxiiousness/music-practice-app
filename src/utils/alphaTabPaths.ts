export const DEFAULT_SOUNDFONT_FILE = 'default.sf3';

export interface AlphaTabAssetPaths {
  fontDirectory: string;
  soundFont: string;
}

/**
 * Resolves alphaTab's fontDirectory and soundFont URLs using Vite's BASE_URL
 * so the PWA works both locally and from a GitHub Pages subfolder (base: './').
 */
export function resolveAlphaTabAssetPaths(
  baseUrl: string,
  soundFontFile: string = DEFAULT_SOUNDFONT_FILE
): AlphaTabAssetPaths {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const cleanSoundFont = soundFontFile.replace(/^\/+/, '');
  return {
    fontDirectory: `${normalizedBase}font/`,
    soundFont: `${normalizedBase}soundfont/${cleanSoundFont}`,
  };
}
