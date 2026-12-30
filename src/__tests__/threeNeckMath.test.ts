import { describe, expect, it } from 'vitest';
import {
  computeFretSlotCenterZ,
  computeNeckWidthAtZ,
  computeRuleOf18FretZ,
  computeTaperedStringX,
  computeTargetNeckSlideZ,
  computeThreeNeckCameraFraming,
  END_WIDTH,
  MAX_NECK_FRETS,
  NUT_WIDTH,
  SCALE_LENGTH,
} from '../music/threeNeckMath';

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
});
