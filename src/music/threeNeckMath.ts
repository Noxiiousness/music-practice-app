export const SCALE_LENGTH = 26.0;
export const MAX_NECK_FRETS = 22;
export const NUT_WIDTH = 1.72;
export const END_WIDTH = 2.28;
export const HEADSTOCK_STUB_Z = -1.6;

/**
 * Standard rule-of-18 logarithmic fret distance from the nut (z = 0).
 * position = scaleLength - scaleLength / 2^(fret / 12)
 */
export function computeRuleOf18FretZ(
  fret: number,
  scaleLength: number = SCALE_LENGTH
): number {
  const safeFret = Math.max(0, fret);
  return scaleLength - scaleLength / Math.pow(2, safeFret / 12);
}

/**
 * Center Z coordinate of the playable slot between (fret - 1) and fret.
 * Open strings (fret <= 0) sit right at the nut (z = 0).
 */
export function computeFretSlotCenterZ(
  fret: number,
  scaleLength: number = SCALE_LENGTH
): number {
  if (fret <= 0) return 0;
  const zPrev = computeRuleOf18FretZ(fret - 1, scaleLength);
  const zCurr = computeRuleOf18FretZ(fret, scaleLength);
  return (zPrev + zCurr) * 0.5;
}

/**
 * Linear trapezoidal fretboard width tapering from NUT_WIDTH at fret 0
 * to END_WIDTH at fret MAX_NECK_FRETS.
 */
export function computeNeckWidthAtZ(
  z: number,
  maxFrets: number = MAX_NECK_FRETS
): number {
  const endZ = Math.max(0.001, computeRuleOf18FretZ(maxFrets));
  const t = Math.max(0, Math.min(1, z / endZ));
  return NUT_WIDTH + (END_WIDTH - NUT_WIDTH) * t;
}

/**
 * Computes straight, taper-parallel X position for a string at coordinate Z.
 * stringIndex 0 (high e) -> +X (upper-right edge)
 * stringIndex stringCount-1 (low E) -> -X (bottom-left edge near maple binding)
 */
export function computeTaperedStringX(
  stringIndex: number,
  stringCount: number,
  z: number
): number {
  const widthAtZ = computeNeckWidthAtZ(z);
  if (stringCount <= 1) return 0;
  const norm = Math.max(0, Math.min(stringCount - 1, stringIndex)) / (stringCount - 1);
  return (0.42 - norm * 0.84) * widthAtZ;
}

/**
 * Computes the Z coordinate along the neck the camera smoothly slides toward
 * during playback. Low frets keep the bone nut & headstock stub framed cleanly.
 */
export function computeTargetNeckSlideZ(
  anchorFret: number,
  maxFrets: number = MAX_NECK_FRETS
): number {
  const clamped = Math.max(1, Math.min(maxFrets - 2, anchorFret));
  if (clamped <= 4) {
    return computeFretSlotCenterZ(4);
  }
  const maxFocusZ = computeFretSlotCenterZ(Math.max(4, maxFrets - 4));
  return Math.min(maxFocusZ, computeFretSlotCenterZ(clamped + 1));
}
