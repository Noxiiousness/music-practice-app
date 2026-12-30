import { describe, expect, it } from 'vitest';
import {
  computeDiagonalNeckBasis,
  computeHorizontalTabX,
  computeStringVOffset,
  computeTabNoteOpacity,
  getFretInlayDots,
} from '../music/notedropGeometry';

describe('notedropGeometry', () => {
  it('places pearl inlays strictly on standard frets and never on 11 or 13', () => {
    for (const fret of [3, 5, 7, 9, 15, 17, 19, 21]) {
      expect(getFretInlayDots(fret)).toEqual([0]);
    }
    expect(getFretInlayDots(12)).toEqual([-0.22, 0.22]);
    expect(getFretInlayDots(24)).toEqual([-0.22, 0.22]);

    for (const fret of [0, 1, 2, 4, 6, 8, 10, 11, 13, 14, 16, 18, 20, 22, 23]) {
      expect(getFretInlayDots(fret)).toEqual([]);
    }
  });

  it('places ukulele pearl inlays on frets 5, 7, 10, 15 and double dot on 12', () => {
    for (const fret of [5, 7, 10, 15]) {
      expect(getFretInlayDots(fret, 'UKULELE')).toEqual([0]);
    }
    expect(getFretInlayDots(12, 'UKULELE')).toEqual([-0.22, 0.22]);
    for (const fret of [0, 1, 2, 3, 4, 6, 8, 9, 11, 13, 14]) {
      expect(getFretInlayDots(fret, 'UKULELE')).toEqual([]);
    }
  });

  it('builds a clean orthonormal diagonal basis angled 35–42° from vertical', () => {
    for (const [w, h] of [
      [390, 560],
      [768, 600],
      [1024, 520],
    ]) {
      const b = computeDiagonalNeckBasis(w, h);
      expect(b.angleDeg).toBeGreaterThanOrEqual(35);
      expect(b.angleDeg).toBeLessThanOrEqual(42);
      expect(Math.hypot(b.dirX, b.dirY)).toBeCloseTo(1, 5);
      expect(Math.hypot(b.perpX, b.perpY)).toBeCloseTo(1, 5);
      expect(b.dirX * b.perpX + b.dirY * b.perpY).toBeCloseTo(0, 5);
      // top-left -> bottom-right
      expect(b.dirX).toBeGreaterThan(0);
      expect(b.dirY).toBeGreaterThan(0);
      // perpendicular points toward upper-right edge
      expect(b.perpX).toBeGreaterThan(0);
      expect(b.perpY).toBeLessThan(0);
    }
  });

  it('keeps strings strictly parallel with high e on upper-right and low E on bottom-left', () => {
    const highE = computeStringVOffset(0, 6);
    const lowE = computeStringVOffset(5, 6);
    expect(highE).toBeGreaterThan(0);
    expect(lowE).toBeLessThan(0);
    expect(highE).toBeCloseTo(-lowE, 5);

    const step = computeStringVOffset(0, 6) - computeStringVOffset(1, 6);
    for (let i = 1; i < 5; i++) {
      expect(computeStringVOffset(i, 6) - computeStringVOffset(i + 1, 6)).toBeCloseTo(step, 5);
    }
  });

  it('scrolls horizontal tab notes right-to-left and fades edges cleanly', () => {
    const xNow = computeHorizontalTabX(960, 960, 120, 80, 960);
    const xFuture = computeHorizontalTabX(1920, 960, 120, 80, 960);
    const xPast = computeHorizontalTabX(0, 960, 120, 80, 960);

    expect(xNow).toBe(120);
    expect(xFuture).toBe(200);
    expect(xPast).toBe(40);

    expect(computeTabNoteOpacity(120, 120, 80, 340, 400)).toBe(1);
    expect(computeTabNoteOpacity(240, 120, 80, 340, 400)).toBeCloseTo(0.78, 2);
    expect(computeTabNoteOpacity(40, 120, 80, 340, 400)).toBeCloseTo(0.055, 3);
    expect(computeTabNoteOpacity(32, 120, 80, 340, 400)).toBe(0);
    expect(computeTabNoteOpacity(395, 120, 80, 340, 400)).toBeLessThan(0.15);
  });
});
