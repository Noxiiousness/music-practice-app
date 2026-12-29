import type { BarTickRange } from './practiceModels';

export interface AbLoopCompletionResult {
  nextSpeed: number;
  didBumpSpeed: boolean;
  completedLoops: number;
}

const MIN_SPEED = 0.1;
const MAX_SPEED = 1.5;

function clampSpeed(speed: number): number {
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(speed * 100) / 100));
}

/**
 * Manages A-B bar loop selection and automatic +5% tempo trainer bumps
 * whenever a loop finishes at >= 95% accuracy.
 * Ported directly from AbLoopTrainerController.kt.
 */
export class AbLoopTrainerController {
  barAIndex: number | null = null;
  barBIndex: number | null = null;
  startSpeed = 0.5;
  autoBumpEnabled = true;
  speedBumpStep = 0.05;
  accuracyThreshold = 95;
  completedLoops = 0;

  onBarTapped(barIndex: number): void {
    const safeBar = Math.max(0, barIndex);
    if (this.barAIndex === null) {
      this.barAIndex = safeBar;
      this.barBIndex = null;
    } else if (this.barBIndex === null) {
      const a = this.barAIndex;
      if (safeBar < a) {
        this.barAIndex = safeBar;
        this.barBIndex = a;
      } else {
        this.barBIndex = safeBar;
      }
    } else {
      this.barAIndex = safeBar;
      this.barBIndex = null;
      this.completedLoops = 0;
    }
  }

  setLoopRange(startBarIndex: number, endBarIndex: number): void {
    this.barAIndex = Math.max(0, Math.min(startBarIndex, endBarIndex));
    this.barBIndex = Math.max(0, Math.max(startBarIndex, endBarIndex));
    this.completedLoops = 0;
  }

  clearLoop(): void {
    this.barAIndex = null;
    this.barBIndex = null;
    this.completedLoops = 0;
  }

  hasCompleteLoop(): boolean {
    return this.barAIndex !== null && this.barBIndex !== null;
  }

  resolveTickRange(barRanges: BarTickRange[]): [number, number] | null {
    if (this.barAIndex === null || this.barBIndex === null) return null;
    const startBar = barRanges.find((b) => b.barIndex === this.barAIndex);
    const endBar = barRanges.find((b) => b.barIndex === this.barBIndex);
    if (!startBar || !endBar) return null;
    return [startBar.startTick, endBar.endTick];
  }

  onLoopCompleted(loopAccuracyPercent: number, currentSpeed: number): AbLoopCompletionResult {
    this.completedLoops += 1;
    const shouldBump =
      this.autoBumpEnabled &&
      loopAccuracyPercent >= this.accuracyThreshold &&
      currentSpeed < MAX_SPEED;
    const nextSpeed = shouldBump ? clampSpeed(currentSpeed + this.speedBumpStep) : clampSpeed(currentSpeed);
    return {
      nextSpeed,
      didBumpSpeed: shouldBump && nextSpeed > currentSpeed,
      completedLoops: this.completedLoops,
    };
  }
}
