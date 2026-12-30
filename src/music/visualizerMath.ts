import type { PitchCurvePoint } from './playAlongModels';

const FRET_RULE_CONSTANT = 17.817;

export function computeVisibleFretCount(
  isLandscape: boolean,
  isFocusMode: boolean,
  maxFret: number
): number {
  const clamped = Math.max(12, Math.min(24, maxFret));
  if (isLandscape || isFocusMode) {
    return Math.max(18, Math.min(24, clamped));
  }
  return 14;
}

export function computeTargetStartFret(
  anchorFret: number,
  visibleFretCount: number,
  maxFret: number
): number {
  if (maxFret <= visibleFretCount || anchorFret <= 4) return 0;
  const maxStart = Math.max(0, maxFret - visibleFretCount + 1);
  return Math.max(0, Math.min(maxStart, anchorFret - 3));
}

/**
 * Progressive guitar fret spacing curve (1 - 2^(-fret / 17.817)),
 * extended linearly below zero for smooth spring camera pans.
 */
export function progressiveFretPosition(fret: number): number {
  if (fret < 0) {
    const unitAtZero = 1 - Math.pow(2, -1 / FRET_RULE_CONSTANT);
    return fret * unitAtZero;
  }
  return 1 - Math.pow(2, -fret / FRET_RULE_CONSTANT);
}

export function normalizedFretU(
  fret: number,
  startFret: number,
  visibleFretCount: number
): number {
  const safeSpan = Math.max(1, visibleFretCount);
  const pStart = progressiveFretPosition(startFret);
  const pEnd = progressiveFretPosition(startFret + safeSpan);
  const denom = pEnd - pStart;
  if (denom <= 1e-6) return 0;
  return (progressiveFretPosition(fret) - pStart) / denom;
}

export function dampedStringVibrationAmplitude(
  elapsedMs: number,
  durationMs: number = 300
): number {
  if (elapsedMs < 0 || elapsedMs >= durationMs || durationMs <= 0) return 0;
  const tSec = elapsedMs / 1000;
  const envelope = Math.exp(-tSec * 10.5);
  const osc = Math.sin(2 * Math.PI * 36 * tSec);
  return envelope * osc;
}

export function anticipationProgress(
  currentTick: number,
  targetTick: number,
  leadInTicks: number = 1440
): number | null {
  if (leadInTicks <= 0) return null;
  const dt = targetTick - currentTick;
  if (dt < 0 || dt > leadInTicks) return null;
  return Math.max(0, Math.min(1, (leadInTicks - dt) / leadInTicks));
}

/**
 * Critically damped spring step (no bounce) matching Android's
 * Spring.DampingRatioNoBouncy for smooth 60fps camera pans & ghost-hand glides.
 */
export function stepCriticallyDampedSpring(
  current: number,
  velocity: number,
  target: number,
  dtSec: number,
  stiffness: number = 120
): { value: number; velocity: number; settled: boolean } {
  const clampedDt = Math.max(0.001, Math.min(0.05, dtSec));
  const omega = Math.sqrt(Math.max(1, stiffness));
  const damping = 2 * omega;
  const displacement = current - target;
  const accel = -stiffness * displacement - damping * velocity;
  const nextVel = velocity + accel * clampedDt;
  const nextVal = current + nextVel * clampedDt;
  const settled = Math.abs(target - nextVal) < 0.004 && Math.abs(nextVel) < 0.004;
  return {
    value: settled ? target : nextVal,
    velocity: settled ? 0 : nextVel,
    settled,
  };
}

export function clampFretboardZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1.0;
  return Math.round(Math.max(0.85, Math.min(3.0, zoom)) * 100) / 100;
}

export function computeFretboardCameraTarget(params: {
  width: number;
  height: number;
  focusX: number;
  focusY: number;
  zoom: number;
}): { tx: number; ty: number; scale: number } {
  const { width, height, focusX, focusY } = params;
  const scale = clampFretboardZoom(params.zoom);

  if (scale <= 1.0) {
    return {
      tx: (width - width * scale) * 0.5,
      ty: (height - height * scale) * 0.5,
      scale,
    };
  }

  const minTx = width * (1 - scale);
  const minTy = height * (1 - scale);
  const rawTx = width * 0.48 - focusX * scale;
  const rawTy = height * 0.5 - focusY * scale;

  return {
    tx: Math.max(minTx, Math.min(0, rawTx)),
    ty: Math.max(minTy, Math.min(0, rawTy)),
    scale,
  };
}

export function evaluatePitchCurve(
  points: PitchCurvePoint[] | undefined,
  beatProgress: number
): { semitones: number; peakSemitones: number; isReleasing: boolean } {
  if (!points || points.length === 0) {
    return { semitones: 0, peakSemitones: 0, isReleasing: false };
  }

  const sorted = [...points].sort((a, b) => a.offset - b.offset);
  let peakQuarterTones = 0;
  for (const pt of sorted) {
    if (Math.abs(pt.value) > peakQuarterTones) peakQuarterTones = Math.abs(pt.value);
  }
  const peakSemitones = peakQuarterTones / 2;
  const targetOffset = Math.max(0, Math.min(1, beatProgress)) * 60;

  if (sorted.length === 1 || targetOffset <= sorted[0].offset) {
    return {
      semitones: sorted[0].value / 2,
      peakSemitones,
      isReleasing: false,
    };
  }

  const last = sorted[sorted.length - 1];
  if (targetOffset >= last.offset) {
    const prev = sorted[sorted.length - 2];
    const slope = (last.value - prev.value) / Math.max(1, last.offset - prev.offset);
    return {
      semitones: last.value / 2,
      peakSemitones,
      isReleasing: slope < -0.02 && Math.abs(last.value) < peakQuarterTones,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (targetOffset >= a.offset && targetOffset <= b.offset) {
      const span = Math.max(0.0001, b.offset - a.offset);
      const t = (targetOffset - a.offset) / span;
      const val = a.value + (b.value - a.value) * t;
      const slope = (b.value - a.value) / span;
      return {
        semitones: val / 2,
        peakSemitones,
        isReleasing: slope < -0.02 && a.value > b.value && a.value > 0 && val < peakQuarterTones,
      };
    }
  }

  return { semitones: last.value / 2, peakSemitones, isReleasing: false };
}

export function formatBendIntervalBadge(semitones: number, isReleasing: boolean): string {
  if (isReleasing) return 'R';
  const abs = Math.abs(semitones);
  if (abs < 1.5) return '½';
  if (abs < 2.5) return 'FULL';
  if (abs < 3.5) return '1½';
  return '2';
}
