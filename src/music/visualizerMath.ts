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
