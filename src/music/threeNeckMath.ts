import type { Finger, FretboardInstrumentProfile } from './playAlongModels';

export const SCALE_LENGTH = 26.0;
export const MAX_NECK_FRETS = 22;
export const NUT_WIDTH = 1.72;
export const END_WIDTH = 2.28;
export const HEADSTOCK_STUB_Z = -1.6;
export const BRIDGE_Z = 25.8;

export interface NeckDimensions {
  scaleLength: number;
  maxFrets: number;
  nutWidth: number;
  endWidth: number;
  bridgeZ: number;
}

export const GUITAR_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: SCALE_LENGTH,
  maxFrets: MAX_NECK_FRETS,
  nutWidth: NUT_WIDTH,
  endWidth: END_WIDTH,
  bridgeZ: BRIDGE_Z,
};

export const BASS_4_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: 29.0,
  maxFrets: 22,
  nutWidth: 1.84,
  endWidth: 2.52,
  bridgeZ: 28.8,
};

export const BASS_5_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: 29.5,
  maxFrets: 22,
  nutWidth: 2.08,
  endWidth: 2.86,
  bridgeZ: 29.3,
};

export const UKULELE_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: 19.5,
  maxFrets: 15,
  nutWidth: 1.46,
  endWidth: 1.82,
  bridgeZ: 19.35,
};

export const VIOLIN_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: 21.5,
  maxFrets: 19,
  nutWidth: 1.18,
  endWidth: 1.72,
  bridgeZ: 21.35,
};

export const MANDOLIN_NECK_DIMENSIONS: NeckDimensions = {
  scaleLength: 20.5,
  maxFrets: 20,
  nutWidth: 1.36,
  endWidth: 1.88,
  bridgeZ: 20.35,
};

export function getNeckDimensions(
  profile: FretboardInstrumentProfile = 'GUITAR',
  bassStringCount: 4 | 5 = 4
): NeckDimensions {
  if (profile === 'UKULELE') return UKULELE_NECK_DIMENSIONS;
  if (profile === 'VIOLIN') return VIOLIN_NECK_DIMENSIONS;
  if (profile === 'MANDOLIN') return MANDOLIN_NECK_DIMENSIONS;
  if (profile === 'BASS') {
    return bassStringCount === 5 ? BASS_5_NECK_DIMENSIONS : BASS_4_NECK_DIMENSIONS;
  }
  return GUITAR_NECK_DIMENSIONS;
}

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
 * Exact longitudinal Z stop for a note pitch on either fretted or fretless boards:
 * - Fretted: midpoint between adjacent fret wires (computeFretSlotCenterZ)
 * - Fretless (Violin): exact rule-of-18 intonation stop matching beginner finger tapes
 */
export function computePitchStopZ(
  semitone: number,
  scaleLength: number = SCALE_LENGTH,
  isFretless: boolean = false
): number {
  if (semitone <= 0) return 0;
  return isFretless
    ? computeRuleOf18FretZ(semitone, scaleLength)
    : computeFretSlotCenterZ(semitone, scaleLength);
}

/**
 * Computes the Z position for a clamp-style 3D capo bar sitting just behind
 * the target `capoFret` wire.
 */
export function computeCapoBarZ(
  capoFret: number,
  scaleLength: number = SCALE_LENGTH
): number {
  const safeCapo = Math.max(1, Math.round(capoFret));
  const zFret = computeRuleOf18FretZ(safeCapo, scaleLength);
  const zPrev = computeRuleOf18FretZ(safeCapo - 1, scaleLength);
  return zFret - (zFret - zPrev) * 0.24;
}

/**
 * Converts a tab-relative fret number into a physical fretboard fret when a capo is mounted.
 */
export function resolvePhysicalFret(
  tabFret: number,
  capo: number,
  maxFrets: number = MAX_NECK_FRETS
): number {
  const safeCapo = Math.max(0, Math.round(capo));
  return Math.min(maxFrets, Math.max(0, tabFret + safeCapo));
}

/**
 * Resolves the 3D Z coordinate of a note taking any active capo into account:
 * - Fretless instruments ignore capo.
 * - Tab fret `0` with capo > 0 sits just ahead of the capo fret wire so it never clips into the bar.
 * - Tab fret > 0 shifts to physical fret `capo + tabFret`.
 */
export function computeNotePhysicalZ(
  tabFret: number,
  capo: number,
  scaleLength: number = SCALE_LENGTH,
  isFretless: boolean = false,
  maxFrets: number = MAX_NECK_FRETS
): number {
  const safeCapo = !isFretless ? Math.max(0, Math.round(capo)) : 0;
  if (safeCapo <= 0) {
    return computePitchStopZ(tabFret, scaleLength, isFretless);
  }
  if (tabFret <= 0) {
    return computeRuleOf18FretZ(safeCapo, scaleLength) + 0.10;
  }
  return computePitchStopZ(Math.min(maxFrets, safeCapo + tabFret), scaleLength, false);
}

/**
 * Linear trapezoidal fretboard width tapering from nutWidth at fret 0
 * to endWidth at maxFrets.
 */
export function computeNeckWidthAtZ(
  z: number,
  maxFrets: number = MAX_NECK_FRETS,
  dims: NeckDimensions = GUITAR_NECK_DIMENSIONS
): number {
  const effectiveMaxFrets = dims !== GUITAR_NECK_DIMENSIONS ? dims.maxFrets : maxFrets;
  const endZ = Math.max(0.001, computeRuleOf18FretZ(effectiveMaxFrets, dims.scaleLength));
  const t = Math.max(0, Math.min(1, z / endZ));
  return dims.nutWidth + (dims.endWidth - dims.nutWidth) * t;
}

/**
 * Computes straight, taper-parallel X position for a string at coordinate Z.
 * stringIndex 0 (high e / A) -> +X (upper-right edge)
 * stringIndex stringCount-1 (low E / G) -> -X (bottom-left edge near maple binding)
 */
export function computeTaperedStringX(
  stringIndex: number,
  stringCount: number,
  z: number,
  dims: NeckDimensions = GUITAR_NECK_DIMENSIONS
): number {
  const widthAtZ = computeNeckWidthAtZ(z, dims.maxFrets, dims);
  if (stringCount <= 1) return 0;
  const norm = Math.max(0, Math.min(stringCount - 1, stringIndex)) / (stringCount - 1);
  return (0.42 - norm * 0.84) * widthAtZ;
}

/**
 * Extends the exact linear nut-to-last-fret string ray continuously past the neck end
 * all the way to bridgeZ so every string runs dead-straight into its bridge saddle/pin.
 */
export function computeStringRayX(
  stringIndex: number,
  stringCount: number,
  z: number,
  maxFrets: number = MAX_NECK_FRETS,
  dims: NeckDimensions = GUITAR_NECK_DIMENSIONS
): number {
  const effectiveMaxFrets = dims !== GUITAR_NECK_DIMENSIONS ? dims.maxFrets : maxFrets;
  const endZ = Math.max(0.001, computeRuleOf18FretZ(effectiveMaxFrets, dims.scaleLength));
  const t = Math.max(0, z / endZ);
  const widthAtZ = dims.nutWidth + (dims.endWidth - dims.nutWidth) * t;
  if (stringCount <= 1) return 0;
  const norm = Math.max(0, Math.min(stringCount - 1, stringIndex)) / (stringCount - 1);
  return (0.42 - norm * 0.84) * widthAtZ;
}

export interface ThreeNeckCameraFraming {
  fovDeg: number;
  cameraZ: number;
  diagonalAngleDeg: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Computes responsive camera distance, diagonal sweep (42–47° from vertical),
 * and framing offsets so ~10–12 frets + nut/headstock stub stay comfortably
 * visible in portrait mobile without clipping upper-right fret numbers.
 */
export function computeThreeNeckCameraFraming(
  width: number,
  height: number,
  showTabOverlay: boolean,
  isUkulele: boolean = false,
  scaleLength?: number
): ThreeNeckCameraFraming {
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);
  const aspect = Math.max(0.45, safeW / safeH);

  const fovDeg = 34;
  const t = Math.max(0, Math.min(1, (aspect - 0.75) / 1.15));
  const diagonalAngleDeg = 42 + t * 5;

  const isLongScaleBass = typeof scaleLength === 'number' && scaleLength > 27;
  const isViolinScale = !isUkulele && typeof scaleLength === 'number' && scaleLength <= 22.5;
  const targetDiagonalSpan = isUkulele ? 12.6 : isViolinScale ? 13.2 : isLongScaleBass ? 15.6 : 14.4;
  const minCamZ = isUkulele ? 13.4 : isViolinScale ? 13.8 : isLongScaleBass ? 15.6 : 14.8;
  const tanHalf = Math.tan(((fovDeg * 0.5) * Math.PI) / 180);
  const rad = (diagonalAngleDeg * Math.PI) / 180;
  const zForX = (targetDiagonalSpan * Math.sin(rad)) / (2 * tanHalf * aspect);
  const zForY = (targetDiagonalSpan * Math.cos(rad)) / (2 * tanHalf);
  const cameraZ = Math.max(minCamZ, Math.min(25.5, Math.max(zForX, zForY)));

  const offsetX = aspect < 1.0 ? -0.42 : -0.25;
  const offsetY = showTabOverlay ? (aspect < 1.0 ? -0.55 : -0.25) : 0.0;

  return {
    fovDeg,
    cameraZ,
    diagonalAngleDeg,
    offsetX,
    offsetY,
  };
}

/**
 * Computes the Z coordinate along the neck the camera smoothly slides toward
 * during playback. Low frets keep the bone nut & headstock stub framed cleanly
 * while exposing ~10–12 frets comfortably.
 */
export function computeTargetNeckSlideZ(
  anchorFret: number,
  maxFrets: number = MAX_NECK_FRETS,
  scaleLength: number = SCALE_LENGTH,
  isFretless: boolean = false
): number {
  const clamped = Math.max(1, Math.min(maxFrets - 2, anchorFret));
  const baseFret = maxFrets <= 15 ? 4 : 5;
  if (clamped <= baseFret) {
    return computePitchStopZ(baseFret, scaleLength, isFretless);
  }
  const maxFocusZ = computePitchStopZ(Math.max(baseFret, maxFrets - 5), scaleLength, isFretless);
  return Math.min(maxFocusZ, computePitchStopZ(clamped + 1, scaleLength, isFretless));
}

export type NeckNotePhase = 'UPCOMING' | 'ACTIVE' | 'PLAYED';

export interface NeckNoteVisualState {
  phase: NeckNotePhase;
  opacity: number;
  scaleFactor: number;
}

export interface NeckNoteVisualOptions {
  showUpcomingNotes?: boolean;
  upcomingNoteIntensity?: number;
}

/**
 * Look-ahead window in ticks for upcoming ghost notes, clamped to [0.5s, 3.0s].
 */
export function computeNeckLookaheadTicks(
  effectiveBpm: number,
  lookAheadSec: number = 1.5,
  ticksPerBeat: number = 960
): number {
  const safeBpm = Math.max(20, effectiveBpm);
  const clampedSec = Math.max(0.5, Math.min(3.0, lookAheadSec));
  const ticksPerSec = (safeBpm / 60) * ticksPerBeat;
  return clampedSec * ticksPerSec;
}

/**
 * Quick post-note fade-out duration (~200ms) converted into ticks.
 */
export function computeNeckFadeOutTicks(
  effectiveBpm: number,
  fadeMs: number = 200,
  ticksPerBeat: number = 960
): number {
  const safeBpm = Math.max(20, effectiveBpm);
  const ticksPerSec = (safeBpm / 60) * ticksPerBeat;
  return Math.max(40, (fadeMs / 1000) * ticksPerSec);
}

/**
 * Computes visual phase, opacity, and scale factor for a note on the 3D fretboard.
 * - Upcoming: hidden if showUpcomingNotes is false; otherwise ramps from
 *   0.25 * intensity up to 1.0 * intensity across lookaheadTicks (scale 0.8 -> 1.0).
 * - Active: full solid pill (1.0 opacity, 1.0 scale).
 * - Played: fades 1.0 -> 0 over fadeOutTicks (~200ms) after ending.
 */
export function computeNeckNoteVisualState(
  displayTick: number,
  startTick: number,
  endTick: number,
  lookaheadTicks: number,
  fadeOutTicks: number,
  options?: NeckNoteVisualOptions
): NeckNoteVisualState | null {
  if (displayTick >= startTick && displayTick < endTick) {
    return { phase: 'ACTIVE', opacity: 1.0, scaleFactor: 1.0 };
  }

  if (startTick > displayTick) {
    if (options?.showUpcomingNotes === false || lookaheadTicks <= 0) {
      return null;
    }
    const dt = startTick - displayTick;
    if (dt <= lookaheadTicks) {
      const intensity = Math.max(0.2, Math.min(1.0, options?.upcomingNoteIntensity ?? 0.7));
      const progress = Math.max(0, Math.min(1, 1 - dt / lookaheadTicks));
      return {
        phase: 'UPCOMING',
        opacity: intensity * (0.25 + 0.75 * progress),
        scaleFactor: 0.8 + progress * 0.2,
      };
    }
    return null;
  }

  if (displayTick >= endTick && fadeOutTicks > 0) {
    const dt = displayTick - endTick;
    if (dt <= fadeOutTicks) {
      const fadeProg = Math.max(0, Math.min(1, dt / fadeOutTicks));
      return {
        phase: 'PLAYED',
        opacity: 1 - fadeProg,
        scaleFactor: 1 - fadeProg * 0.14,
      };
    }
  }

  return null;
}

export interface GhostFingerTarget {
  finger: 1 | 2 | 3 | 4 | 5;
  fret: number;
  stringIndex: number; // 0 = high e (+X), stringCount-1 = low E (-X)
  pressed: boolean;
  active: boolean;
}

/**
 * Computes resting & fretted targets for the translucent Ghost Hand overlay:
 * - Fingers 1–4 always stay visible (pressed onto active notes or hovering at anchor + (f - 1)).
 * - Thumb (5 / 'T') activates whenever an active fretted note uses thumb fingering.
 */
export function computeGhostFingerTargets(
  anchorFret: number,
  activeNotes: ReadonlyArray<{ stringNumber: number; fret: number; finger: Finger }>,
  stringCount: number,
  maxFrets: number = MAX_NECK_FRETS
): GhostFingerTarget[] {
  const safeCount = Math.max(1, stringCount);
  const clampedAnchor = Math.max(1, Math.min(maxFrets - 3, anchorFret));
  const restStringIdx = (safeCount - 1) * 0.45;

  const byFinger = new Map<number, { fret: number; stringIndex: number }>();
  for (const n of activeNotes) {
    if (n.fret <= 0 || n.finger === 0) continue;
    if (!byFinger.has(n.finger)) {
      byFinger.set(n.finger, {
        fret: n.fret,
        stringIndex: Math.max(0, Math.min(safeCount - 1, safeCount - n.stringNumber)),
      });
    }
  }

  const targets: GhostFingerTarget[] = [];
  for (const f of [1, 2, 3, 4] as const) {
    const hit = byFinger.get(f);
    if (hit) {
      targets.push({
        finger: f,
        fret: hit.fret,
        stringIndex: hit.stringIndex,
        pressed: true,
        active: true,
      });
    } else {
      targets.push({
        finger: f,
        fret: Math.min(maxFrets, clampedAnchor + (f - 1)),
        stringIndex: restStringIdx,
        pressed: false,
        active: true,
      });
    }
  }

  const thumbHit = byFinger.get(5);
  targets.push(
    thumbHit
      ? {
          finger: 5,
          fret: thumbHit.fret,
          stringIndex: thumbHit.stringIndex,
          pressed: true,
          active: true,
        }
      : {
          finger: 5,
          fret: Math.min(maxFrets, clampedAnchor + 0.5),
          stringIndex: safeCount - 0.1,
          pressed: false,
          active: false,
        }
  );

  return targets;
}

export interface NextNoteGuidePoint {
  x: number;
  y: number;
  z: number;
}

export interface NextNoteGuideArc {
  start: NextNoteGuidePoint;
  control: NextNoteGuidePoint;
  end: NextNoteGuidePoint;
  startFinger: Finger;
  endFinger: Finger;
}

/**
 * Computes an arched quadratic Bezier guide curve connecting the active note(s)
 * centroid to the next upcoming note(s) centroid within the look-ahead window.
 * Returns null for repeated identical notes/chords or out-of-window beats.
 */
export function computeNextNoteGuideArc(
  activeNotes: ReadonlyArray<{ stringNumber: number; fret: number; finger: Finger }>,
  nextNotes: ReadonlyArray<{ stringNumber: number; fret: number; finger: Finger }>,
  stringCount: number,
  nextStartTick: number,
  displayTick: number,
  lookaheadTicks: number,
  dims: NeckDimensions = GUITAR_NECK_DIMENSIONS,
  isFretless: boolean = false,
  capo: number = 0
): NextNoteGuideArc | null {
  if (
    activeNotes.length === 0 ||
    nextNotes.length === 0 ||
    lookaheadTicks <= 0 ||
    nextStartTick <= displayTick ||
    nextStartTick - displayTick > lookaheadTicks
  ) {
    return null;
  }

  const activeSig = activeNotes
    .map((n) => `${n.stringNumber}:${n.fret}`)
    .sort()
    .join('|');
  const nextSig = nextNotes
    .map((n) => `${n.stringNumber}:${n.fret}`)
    .sort()
    .join('|');
  if (activeSig === nextSig) {
    return null;
  }

  const safeCount = Math.max(1, stringCount);
  const computeCentroid = (
    notes: ReadonlyArray<{ stringNumber: number; fret: number }>
  ) => {
    let sumX = 0;
    let sumZ = 0;
    for (const n of notes) {
      const sIdx = Math.max(0, Math.min(safeCount - 1, safeCount - n.stringNumber));
      const z = computeNotePhysicalZ(n.fret, capo, dims.scaleLength, isFretless, dims.maxFrets);
      const x = computeTaperedStringX(sIdx, safeCount, z, dims);
      sumX += x;
      sumZ += z;
    }
    return { x: sumX / notes.length, z: sumZ / notes.length };
  };

  const startCenter = computeCentroid(activeNotes);
  const endCenter = computeCentroid(nextNotes);
  const dist = Math.hypot(endCenter.x - startCenter.x, endCenter.z - startCenter.z);
  if (dist < 0.05) {
    return null;
  }

  // Strings sit at y = 0.072; float cleanly above strings & fret wires under pill sprites
  const baseY = 0.11;
  const controlLift = Math.min(0.36, Math.max(0.12, 0.10 + dist * 0.06));
  const startFinger = activeNotes.find((n) => n.finger !== 0)?.finger ?? 0;
  const endFinger = nextNotes.find((n) => n.finger !== 0)?.finger ?? 0;

  return {
    start: { x: startCenter.x, y: baseY, z: startCenter.z },
    control: {
      x: (startCenter.x + endCenter.x) * 0.5,
      y: baseY + controlLift,
      z: (startCenter.z + endCenter.z) * 0.5,
    },
    end: { x: endCenter.x, y: baseY, z: endCenter.z },
    startFinger,
    endFinger,
  };
}

export interface ScreenPoint2D {
  x: number;
  y: number;
}

export type GhostHandHandedness = 'RIGHT' | 'LEFT';

export interface GhostHandPalmGeometry {
  tangent: ScreenPoint2D;
  normal: ScreenPoint2D;
  halfNeckPx: number;
  palmInnerOffsetPx: number;
  palmOuterOffsetPx: number;
  outerStart: ScreenPoint2D;
  outerEnd: ScreenPoint2D;
  outerControl: ScreenPoint2D;
  innerEnd: ScreenPoint2D;
  innerStart: ScreenPoint2D;
  palmCenter: ScreenPoint2D;
}

/**
 * Computes screen-space Ghost Hand palm hull directly from 3D-projected neck coordinates.
 * The perpendicular normal sign is derived from the projected neck direction vector and
 * verified against `trebleEdgeMid` so the palm always anchors along the correct side
 * of the neck across every zoom level, pan position, and portrait/landscape orientation.
 */
export function computeGhostHandPalmGeometry(
  centerStart: ScreenPoint2D,
  centerEnd: ScreenPoint2D,
  trebleEdgeMid: ScreenPoint2D,
  handedness: GhostHandHandedness = 'RIGHT'
): GhostHandPalmGeometry {
  const dx = centerEnd.x - centerStart.x;
  const dy = centerEnd.y - centerStart.y;
  const len = Math.hypot(dx, dy);
  const tangent: ScreenPoint2D = len > 1e-4 ? { x: dx / len, y: dy / len } : { x: Math.SQRT1_2, y: Math.SQRT1_2 };

  // Perpendicular normal derived directly from the screen-space neck centerline vector
  let normal: ScreenPoint2D = { x: tangent.y, y: -tangent.x };

  const midX = (centerStart.x + centerEnd.x) * 0.5;
  const midY = (centerStart.y + centerEnd.y) * 0.5;
  const toTrebleX = trebleEdgeMid.x - midX;
  const toTrebleY = trebleEdgeMid.y - midY;
  const sideDot = normal.x * toTrebleX + normal.y * toTrebleY;

  if (handedness === 'RIGHT') {
    // Standard right-handed fretting hand anchors along the +X (treble / upper-right) side
    if (sideDot < 0) normal = { x: -normal.x, y: -normal.y };
  } else {
    // Left-handed safeguard mirrors cleanly to the opposite side
    if (sideDot > 0) normal = { x: -normal.x, y: -normal.y };
  }

  const halfNeckPx = Math.max(8, Math.hypot(toTrebleX, toTrebleY));
  const palmInnerOffsetPx = halfNeckPx * 1.02;
  const palmOuterOffsetPx = palmInnerOffsetPx + Math.max(20, halfNeckPx * 0.88);
  const padPx = Math.max(6, halfNeckPx * 0.28);

  const sX = centerStart.x - tangent.x * padPx;
  const sY = centerStart.y - tangent.y * padPx;
  const eX = centerEnd.x + tangent.x * padPx;
  const eY = centerEnd.y + tangent.y * padPx;

  const innerStart: ScreenPoint2D = {
    x: sX + normal.x * palmInnerOffsetPx,
    y: sY + normal.y * palmInnerOffsetPx,
  };
  const innerEnd: ScreenPoint2D = {
    x: eX + normal.x * palmInnerOffsetPx,
    y: eY + normal.y * palmInnerOffsetPx,
  };
  const outerStart: ScreenPoint2D = {
    x: sX + normal.x * palmOuterOffsetPx,
    y: sY + normal.y * palmOuterOffsetPx,
  };
  const outerEnd: ScreenPoint2D = {
    x: eX + normal.x * palmOuterOffsetPx,
    y: eY + normal.y * palmOuterOffsetPx,
  };

  const bulgePx = Math.max(6, halfNeckPx * 0.24);
  const outerControl: ScreenPoint2D = {
    x: (outerStart.x + outerEnd.x) * 0.5 + normal.x * bulgePx,
    y: (outerStart.y + outerEnd.y) * 0.5 + normal.y * bulgePx,
  };

  const midOffset = (palmInnerOffsetPx + palmOuterOffsetPx) * 0.5;
  const palmCenter: ScreenPoint2D = {
    x: midX + normal.x * midOffset,
    y: midY + normal.y * midOffset,
  };

  return {
    tangent,
    normal,
    halfNeckPx,
    palmInnerOffsetPx,
    palmOuterOffsetPx,
    outerStart,
    outerEnd,
    outerControl,
    innerEnd,
    innerStart,
    palmCenter,
  };
}

/**
 * Anchors a finger knuckle directly onto the inner edge of the palm hull so
 * fingers and palm move as one cohesive silhouette without separating.
 */
export function computeGhostKnucklePoint(
  fretCenterScreen: ScreenPoint2D,
  palmGeom: GhostHandPalmGeometry,
  isThumb: boolean = false
): ScreenPoint2D {
  const sign = isThumb ? -1 : 1;
  return {
    x: fretCenterScreen.x + palmGeom.normal.x * palmGeom.palmInnerOffsetPx * sign,
    y: fretCenterScreen.y + palmGeom.normal.y * palmGeom.palmInnerOffsetPx * sign,
  };
}
