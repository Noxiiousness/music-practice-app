export type FretboardInlayProfile = 'GUITAR' | 'UKULELE';

const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);

const UKULELE_SINGLE_INLAY_FRETS = new Set([5, 7, 10, 15]);
const UKULELE_DOUBLE_INLAY_FRETS = new Set([12]);

/**
 * Returns normalized perpendicular offsets in [-0.5, 0.5] for pearl inlay dots
 * on a given fret:
 * - GUITAR: single on 3, 5, 7, 9, 15, 17, 19, 21; double on 12, 24.
 * - UKULELE: single on 5, 7, 10, 15; double on 12 (no dots on 3 or 9).
 */
export function getFretInlayDots(
  fret: number,
  profile: FretboardInlayProfile = 'GUITAR'
): number[] {
  if (profile === 'UKULELE') {
    if (UKULELE_DOUBLE_INLAY_FRETS.has(fret)) return [-0.22, 0.22];
    if (UKULELE_SINGLE_INLAY_FRETS.has(fret)) return [0];
    return [];
  }
  if (DOUBLE_INLAY_FRETS.has(fret)) return [-0.22, 0.22];
  if (SINGLE_INLAY_FRETS.has(fret)) return [0];
  return [];
}

export interface DiagonalNeckBasis {
  angleDeg: number; // angle from vertical (35..42 deg)
  dirX: number; // unit vector pointing top-left -> bottom-right
  dirY: number;
  perpX: number; // unit vector pointing toward upper-right edge
  perpY: number;
  originX: number; // center of fret-0 / left edge of visible neck window
  originY: number;
  neckLength: number;
  neckWidth: number;
}

/**
 * Computes an orthonormal coordinate basis for a diagonal 3D-style guitar neck
 * sweeping from top-left toward bottom-right at 35–42° from vertical.
 * All strings stay strictly parallel using (dir, perp).
 */
export function computeDiagonalNeckBasis(width: number, height: number): DiagonalNeckBasis {
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);
  const aspect = safeW / safeH;

  // 36° from vertical in portrait mobile, up to 41° on wide landscape/iPad
  const t = Math.max(0, Math.min(1, (aspect - 0.65) / 1.15));
  const angleDeg = 36 + t * 5;
  const rad = (angleDeg * Math.PI) / 180;

  const dirX = Math.sin(rad);
  const dirY = Math.cos(rad);
  // Perpendicular pointing upper-right (since dir goes down-right, perp = (dirY, -dirX))
  const perpX = dirY;
  const perpY = -dirX;

  const isWide = aspect >= 1.1;
  const neckWidth = Math.max(76, Math.min(isWide ? 168 : 136, Math.min(safeW, safeH) * (isWide ? 0.34 : 0.31)));

  // Position top-left nut/headstock corner so diagonal sweeps boldly across the viewport
  // while leaving the upper-right / upper-center clear for the floating horizontal tab strip.
  const originX = isWide ? safeW * 0.1 : safeW * 0.08;
  const originY = isWide ? safeH * 0.16 : safeH * 0.29;
  const neckLength = Math.hypot(safeW * (isWide ? 0.94 : 1.05), safeH * (isWide ? 1.08 : 0.96));

  return {
    angleDeg,
    dirX,
    dirY,
    perpX,
    perpY,
    originX,
    originY,
    neckLength,
    neckWidth,
  };
}

/**
 * Strictly parallel string perpendicular offset inside [-0.42, +0.42].
 * stringIndex 0 (high e) sits at +0.42 (upper-right edge);
 * stringIndex stringCount-1 (low E) sits at -0.42 (bottom-left edge near binding).
 */
export function computeStringVOffset(stringIndex: number, stringCount: number): number {
  if (stringCount <= 1) return 0;
  const norm = Math.max(0, Math.min(stringCount - 1, stringIndex)) / (stringCount - 1);
  return 0.42 - norm * 0.84;
}

/**
 * Computes horizontal X position for a tab note scrolling right-to-left
 * through a fixed playhead.
 */
export function computeHorizontalTabX(
  noteTick: number,
  currentTick: number,
  playheadX: number,
  pixelsPerBeat: number,
  ticksPerBeat: number = 960
): number {
  const safeTpb = Math.max(1, ticksPerBeat);
  return playheadX + ((noteTick - currentTick) / safeTpb) * pixelsPerBeat;
}

/**
 * Computes smooth opacity for notes crossing the floating horizontal tab overlay:
 * - Playhead active zone: crisp 1.0
 * - Upcoming right of playhead: 0.78 fading smoothly to 0 near the right edge
 * - Played left of playhead: fades smoothly down to 0 over fadeLeftPx
 */
export function computeTabNoteOpacity(
  x: number,
  playheadX: number,
  fadeLeftPx: number,
  fadeRightStartX: number,
  width: number
): number {
  if (x < 0 || x > width) return 0;

  if (x < playheadX - 8) {
    const dist = playheadX - 8 - x;
    const ratio = 1 - dist / Math.max(1, fadeLeftPx);
    return Math.max(0, Math.min(0.55, ratio * 0.55));
  }

  if (Math.abs(x - playheadX) <= 10) {
    return 1.0;
  }

  if (x >= fadeRightStartX) {
    const span = Math.max(1, width - fadeRightStartX);
    const ratio = 1 - (x - fadeRightStartX) / span;
    return Math.max(0, Math.min(0.78, ratio * 0.78));
  }

  return 0.78;
}
