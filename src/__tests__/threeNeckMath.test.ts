import { describe, expect, it } from 'vitest';
import {
  BRIDGE_Z,
  computeFretSlotCenterZ,
  computeNeckFadeOutTicks,
  computeNeckLookaheadTicks,
  computeNeckNoteVisualState,
  computeNeckWidthAtZ,
  computeRuleOf18FretZ,
  computeStringRayX,
  computeTaperedStringX,
  computeTargetNeckSlideZ,
  computeThreeNeckCameraFraming,
  END_WIDTH,
  MAX_NECK_FRETS,
  NUT_WIDTH,
  SCALE_LENGTH,
} from '../music/threeNeckMath';
import { DEFAULT_SETTINGS } from '../storage/db';

describe('threeNeckMath', () => {
  it('computes accurate rule-of-18 logarithmic fret positions', () => {
    expect(computeRuleOf18FretZ(0)).toBe(0);
    expect(computeRuleOf18FretZ(12)).toBeCloseTo(SCALE_LENGTH / 2, 5);

    const gap1 = computeRuleOf18FretZ(1) - computeRuleOf18FretZ(0);
    const gap12 = computeRuleOf18FretZ(12) - computeRuleOf18FretZ(11);
    const gap22 = computeRuleOf18FretZ(22) - computeRuleOf18FretZ(21);
    expect(gap1).toBeGreaterThan(gap12);
    expect(gap12).toBeGreaterThan(gap22);
    expect(computeFretSlotCenterZ(0)).toBe(0);
    expect(computeFretSlotCenterZ(5)).toBeGreaterThan(computeRuleOf18FretZ(4));
    expect(computeFretSlotCenterZ(5)).toBeLessThan(computeRuleOf18FretZ(5));
  });

  it('tapers fretboard width linearly from nut to fret 22', () => {
    const endZ = computeRuleOf18FretZ(MAX_NECK_FRETS);
    expect(computeNeckWidthAtZ(0)).toBeCloseTo(NUT_WIDTH, 5);
    expect(computeNeckWidthAtZ(endZ)).toBeCloseTo(END_WIDTH, 5);
    expect(computeNeckWidthAtZ(endZ * 0.5)).toBeCloseTo((NUT_WIDTH + END_WIDTH) * 0.5, 5);
  });

  it('keeps strings strictly collinear with the neck taper', () => {
    const endZ = computeRuleOf18FretZ(MAX_NECK_FRETS);
    const midZ = endZ * 0.5;
    for (let s = 0; s < 6; s++) {
      const x0 = computeTaperedStringX(s, 6, 0);
      const xMid = computeTaperedStringX(s, 6, midZ);
      const xEnd = computeTaperedStringX(s, 6, endZ);
      expect(xMid).toBeCloseTo((x0 + xEnd) * 0.5, 5);
    }
    expect(computeTaperedStringX(0, 6, 0)).toBeGreaterThan(0); // high e upper-right
    expect(computeTaperedStringX(5, 6, 0)).toBeLessThan(0); // low E bottom-left
  });

  it('keeps low frets near the nut and smoothly slides higher solos', () => {
    const lowZ = computeTargetNeckSlideZ(1);
    expect(lowZ).toBeCloseTo(computeTargetNeckSlideZ(5), 5);
    expect(computeTargetNeckSlideZ(14)).toBeGreaterThan(lowZ);
  });

  it('frames a relaxed diagonal sweep showing ~10–12 frets in portrait and landscape', () => {
    const portrait = computeThreeNeckCameraFraming(390, 500, false);
    const portraitHybrid = computeThreeNeckCameraFraming(390, 500, true);
    const split = computeThreeNeckCameraFraming(390, 240, false);
    const wide = computeThreeNeckCameraFraming(1024, 500, true);

    for (const f of [portrait, portraitHybrid, split, wide]) {
      expect(f.fovDeg).toBeGreaterThanOrEqual(30);
      expect(f.fovDeg).toBeLessThanOrEqual(35);
      expect(f.diagonalAngleDeg).toBeGreaterThanOrEqual(40);
      expect(f.diagonalAngleDeg).toBeLessThanOrEqual(48);
      expect(f.cameraZ).toBeGreaterThanOrEqual(14.8);
    }
    expect(portraitHybrid.offsetY).toBeLessThan(portrait.offsetY);
    expect(portrait.offsetY).toBe(0);
  });

  it('computes upcoming ghost fade-in, active hit, and quick played fade-out states', () => {
    const lookahead = computeNeckLookaheadTicks(120, 960);
    const fadeOut = computeNeckFadeOutTicks(120, 200, 960);
    expect(lookahead).toBeGreaterThanOrEqual(960);
    expect(lookahead).toBeLessThanOrEqual(1920);
    expect(fadeOut).toBeCloseTo(384, 0);

    // Too far ahead -> hidden
    expect(computeNeckNoteVisualState(0, 5000, 5480, lookahead, fadeOut)).toBeNull();

    // Upcoming halfway through lookahead -> ghost ring fading in & scaling up
    const upcomingEarly = computeNeckNoteVisualState(1000 - lookahead * 0.8, 1000, 1480, lookahead, fadeOut)!;
    const upcomingLate = computeNeckNoteVisualState(1000 - lookahead * 0.1, 1000, 1480, lookahead, fadeOut)!;
    expect(upcomingEarly.phase).toBe('UPCOMING');
    expect(upcomingLate.phase).toBe('UPCOMING');
    expect(upcomingLate.opacity).toBeGreaterThan(upcomingEarly.opacity);
    expect(upcomingLate.opacity).toBeLessThanOrEqual(0.45);
    expect(upcomingEarly.scaleFactor).toBeGreaterThanOrEqual(0.8);
    expect(upcomingLate.scaleFactor).toBeGreaterThan(upcomingEarly.scaleFactor);
    expect(upcomingLate.scaleFactor).toBeLessThanOrEqual(1.0);

    // Active -> solid 1.0
    const active = computeNeckNoteVisualState(1200, 1000, 1480, lookahead, fadeOut)!;
    expect(active).toEqual({ phase: 'ACTIVE', opacity: 1.0, scaleFactor: 1.0 });

    // Played fade-out -> drops cleanly to 0
    const fadeMid = computeNeckNoteVisualState(1480 + fadeOut * 0.5, 1000, 1480, lookahead, fadeOut)!;
    expect(fadeMid.phase).toBe('PLAYED');
    expect(fadeMid.opacity).toBeCloseTo(0.5, 2);
    expect(computeNeckNoteVisualState(1480 + fadeOut + 5, 1000, 1480, lookahead, fadeOut)).toBeNull();
  });

  it('extends straight collinear string rays continuously to BRIDGE_Z and defaults to Electric', () => {
    const endZ = computeRuleOf18FretZ(MAX_NECK_FRETS);
    expect(DEFAULT_SETTINGS.guitarStyle).toBe('ELECTRIC');
    for (let s = 0; s < 6; s++) {
      const xNut = computeStringRayX(s, 6, 0);
      const xEnd = computeStringRayX(s, 6, endZ);
      const xBridge = computeStringRayX(s, 6, BRIDGE_Z);
      expect(xEnd).toBeCloseTo(computeTaperedStringX(s, 6, endZ), 5);
      // Same slope from nut->fret 22 and fret 22->bridge (zero kink)
      const slopeNeck = (xEnd - xNut) / endZ;
      const slopeBody = (xBridge - xEnd) / (BRIDGE_Z - endZ);
      expect(slopeBody).toBeCloseTo(slopeNeck, 5);
    }
  });
});
