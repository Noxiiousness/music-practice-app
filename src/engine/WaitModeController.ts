import type { DetectedNote } from './audioModels';
import type { ExpectedBeatTarget } from './practiceModels';

export type WaitStepResult =
  | { type: 'WAITING'; target: ExpectedBeatTarget }
  | { type: 'HOLDING'; target: ExpectedBeatTarget; elapsedMs: number; requiredMs: number }
  | { type: 'ADVANCE_TO'; nextTarget: ExpectedBeatTarget }
  | { type: 'COMPLETED' };

/**
 * Step-by-step Wait Mode controller ported from WaitModeController.kt.
 */
export class WaitModeController {
  private targets: ExpectedBeatTarget[];
  private currentIndex = 0;
  private holdStartMs: number | null = null;
  private graceWindowMs: number;

  static readonly MIN_GRACE_WINDOW_MS = 0;
  static readonly MAX_GRACE_WINDOW_MS = 300;
  static readonly DEFAULT_GRACE_WINDOW_MS = 100;

  constructor(
    targets: ExpectedBeatTarget[] = [],
    graceWindowMs: number = WaitModeController.DEFAULT_GRACE_WINDOW_MS
  ) {
    this.targets = [...targets].sort((a, b) => a.startTick - b.startTick);
    this.graceWindowMs = this.clampGrace(graceWindowMs);
  }

  private clampGrace(ms: number): number {
    return Math.max(WaitModeController.MIN_GRACE_WINDOW_MS, Math.min(WaitModeController.MAX_GRACE_WINDOW_MS, ms));
  }

  setGraceWindowMs(valueMs: number): void {
    this.graceWindowMs = this.clampGrace(valueMs);
  }

  getGraceWindowMs(): number {
    return this.graceWindowMs;
  }

  setTargets(newTargets: ExpectedBeatTarget[], syncTick: number = 0): void {
    this.targets = [...newTargets].sort((a, b) => a.startTick - b.startTick);
    this.holdStartMs = null;
    this.syncToTick(syncTick);
  }

  syncToTick(tick: number): void {
    this.holdStartMs = null;
    if (this.targets.length === 0) {
      this.currentIndex = 0;
      return;
    }
    const idx = this.targets.findIndex((t) => t.endTick > tick);
    this.currentIndex = idx >= 0 ? idx : this.targets.length - 1;
  }

  currentTarget(): ExpectedBeatTarget | null {
    return this.targets[this.currentIndex] ?? null;
  }

  reset(): void {
    this.currentIndex = 0;
    this.holdStartMs = null;
  }

  evaluateInput(
    detectedNote: DetectedNote | null,
    activeMidiNotes: Set<number>,
    nowMs: number
  ): WaitStepResult {
    const target = this.currentTarget();
    if (!target) return { type: 'COMPLETED' };

    if (!this.matchesTarget(target, detectedNote, activeMidiNotes)) {
      this.holdStartMs = null;
      return { type: 'WAITING', target };
    }

    // Drum hits are instantaneous (no sustain hold)
    if (target.expectedDrumLanes.length > 0 && target.expectedMidis.length === 0) {
      return this.advanceInternal();
    }

    if (this.holdStartMs === null) {
      this.holdStartMs = nowMs;
      if (this.graceWindowMs <= 0) {
        return this.advanceInternal();
      }
      return { type: 'HOLDING', target, elapsedMs: 0, requiredMs: this.graceWindowMs };
    }

    const elapsed = Math.max(0, nowMs - this.holdStartMs);
    if (elapsed >= this.graceWindowMs) {
      return this.advanceInternal();
    }
    return { type: 'HOLDING', target, elapsedMs: elapsed, requiredMs: this.graceWindowMs };
  }

  skipCurrentTarget(): WaitStepResult {
    if (!this.currentTarget()) return { type: 'COMPLETED' };
    return this.advanceInternal();
  }

  private advanceInternal(): WaitStepResult {
    this.holdStartMs = null;
    this.currentIndex += 1;
    const next = this.currentTarget();
    return next ? { type: 'ADVANCE_TO', nextTarget: next } : { type: 'COMPLETED' };
  }

  private matchesTarget(
    target: ExpectedBeatTarget,
    detectedNote: DetectedNote | null,
    activeMidiNotes: Set<number>
  ): boolean {
    if (target.expectedDrumLanes.length > 0) {
      return Boolean(detectedNote?.drumLane && target.expectedDrumLanes.includes(detectedNote.drumLane));
    }
    if (target.expectedMidis.length === 0) return true;

    // USB-MIDI polyphonic chord check
    if (detectedNote?.source === 'USB_MIDI' && activeMidiNotes.size > 0) {
      if (target.expectedMidis.every((m) => activeMidiNotes.has(m))) return true;
    }

    if (!detectedNote) return false;
    return target.expectedMidis.includes(detectedNote.midiNote);
  }
}
