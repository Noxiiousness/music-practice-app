import { describe, expect, it } from 'vitest';
import { solveAutoFingering } from '../music/autoFingeringSolver';
import {
  anticipationProgress,
  computeTargetStartFret,
  computeVisibleFretCount,
  dampedStringVibrationAmplitude,
  normalizedFretU,
  stepCriticallyDampedSpring,
} from '../music/visualizerMath';

describe('autoFingeringSolver', () => {
  it('minimizes hand jumps and preserves technique metadata', () => {
    const solved = solveAutoFingering([
      {
        startTick: 0,
        endTick: 480,
        notes: [
          { stringNumber: 3, fret: 5, technique: 'SLIDE', techniqueTargetFret: 7 },
          { stringNumber: 2, fret: 7, technique: 'BEND', bendSemitones: 2 },
        ],
      },
      {
        startTick: 480,
        endTick: 960,
        notes: [
          { stringNumber: 1, fret: 5, technique: 'HAMMER_ON', techniqueTargetFret: 8 },
          { stringNumber: 4, fret: 7, technique: 'PULL_OFF', techniqueTargetFret: 5 },
        ],
      },
    ]);

    expect(solved).toHaveLength(2);
    expect(solved[0].anchorFret).toBe(solved[1].anchorFret);
    expect(solved[0].notes[0].technique).toBe('SLIDE');
    expect(solved[0].notes[0].techniqueTargetFret).toBe(7);
    expect(solved[0].notes[1].technique).toBe('BEND');
    expect(solved[1].notes[0].technique).toBe('HAMMER_ON');
    expect(solved[1].notes[1].technique).toBe('PULL_OFF');
  });

  it('honors explicit left-hand finger metadata', () => {
    const solved = solveAutoFingering([
      {
        startTick: 0,
        endTick: 480,
        notes: [{ stringNumber: 2, fret: 8, explicitFinger: 3 }],
      },
    ]);
    expect(solved[0].notes[0].finger).toBe(3);
  });
});

describe('visualizerMath', () => {
  it('expands visible fret count in landscape and focus mode', () => {
    expect(computeVisibleFretCount(false, false, 22)).toBe(14);
    expect(computeVisibleFretCount(true, false, 22)).toBe(22);
    expect(computeVisibleFretCount(false, true, 24)).toBe(24);
  });

  it('keeps low frets at 0 and smoothly pans for high solos', () => {
    expect(computeTargetStartFret(2, 14, 22)).toBe(0);
    const highPan = computeTargetStartFret(14, 14, 22);
    expect(highPan).toBeGreaterThan(0);
    expect(14).toBeGreaterThanOrEqual(highPan);
    expect(14).toBeLessThanOrEqual(highPan + 14);
  });

  it('narrows fret spacing progressively up the neck', () => {
    const u0 = normalizedFretU(0, 0, 14);
    const u1 = normalizedFretU(1, 0, 14);
    const u2 = normalizedFretU(2, 0, 14);
    const u11 = normalizedFretU(11, 0, 14);
    const u12 = normalizedFretU(12, 0, 14);
    const u14 = normalizedFretU(14, 0, 14);

    expect(u0).toBeCloseTo(0, 4);
    expect(u14).toBeCloseTo(1, 4);
    expect(u2 - u1).toBeGreaterThan(u12 - u11);
  });

  it('decays damped string vibration to 0 at 300 ms', () => {
    let earlyPeak = 0;
    for (let ms = 0; ms <= 40; ms++) {
      earlyPeak = Math.max(earlyPeak, Math.abs(dampedStringVibrationAmplitude(ms, 300)));
    }
    let latePeak = 0;
    for (let ms = 220; ms < 300; ms++) {
      latePeak = Math.max(latePeak, Math.abs(dampedStringVibrationAmplitude(ms, 300)));
    }
    expect(earlyPeak).toBeGreaterThan(latePeak * 3);
    expect(dampedStringVibrationAmplitude(300, 300)).toBe(0);
  });

  it('tracks anticipation lead-in progress cleanly', () => {
    expect(anticipationProgress(0, 2000, 1440)).toBeNull();
    expect(anticipationProgress(720, 1440, 1440)).toBeCloseTo(0.5, 3);
    expect(anticipationProgress(1440, 1440, 1440)).toBeCloseTo(1.0, 3);
  });

  it('converges critically damped spring without overshoot', () => {
    let value = 0;
    let velocity = 0;
    for (let i = 0; i < 90; i++) {
      const next = stepCriticallyDampedSpring(value, velocity, 10, 1 / 60, 100);
      value = next.value;
      velocity = next.velocity;
      expect(value).toBeLessThanOrEqual(10.01);
    }
    expect(value).toBeCloseTo(10, 2);
  });
});
