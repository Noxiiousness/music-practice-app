import { describe, expect, it } from 'vitest';
import {
  BASS_4_NECK_DIMENSIONS,
  BASS_5_NECK_DIMENSIONS,
  BRIDGE_Z,
  computeCapoBarZ,
  computeFretSlotCenterZ,
  computeGhostHandPalmGeometry,
  computeGhostKnucklePoint,
  computeNeckFadeOutTicks,
  computeNeckLookaheadTicks,
  computeNeckNoteVisualState,
  computeNeckWidthAtZ,
  computeNextNoteGuideArc,
  computeNotePhysicalZ,
  computePitchStopZ,
  computeRuleOf18FretZ,
  computeStringRayX,
  computeTaperedStringX,
  computeTargetNeckSlideZ,
  computeThreeNeckCameraFraming,
  END_WIDTH,
  getNeckDimensions,
  MAX_NECK_FRETS,
  NUT_WIDTH,
  SCALE_LENGTH,
  UKULELE_NECK_DIMENSIONS,
  VIOLIN_NECK_DIMENSIONS,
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
    expect(DEFAULT_SETTINGS.showUpcomingNotes).toBe(true);
    expect(DEFAULT_SETTINGS.upcomingNoteIntensity).toBe(0.7);
    expect(DEFAULT_SETTINGS.upcomingLookAheadSec).toBe(1.5);

    // Look-ahead clamps to [0.5s, 3.0s] -> at 120 BPM (1920 ticks/s)
    expect(computeNeckLookaheadTicks(120, 0.1, 960)).toBeCloseTo(960, 0);
    expect(computeNeckLookaheadTicks(120, 1.5, 960)).toBeCloseTo(2880, 0);
    expect(computeNeckLookaheadTicks(120, 5.0, 960)).toBeCloseTo(5760, 0);

    const lookahead = computeNeckLookaheadTicks(120, 1.5, 960);
    const fadeOut = computeNeckFadeOutTicks(120, 200, 960);
    expect(fadeOut).toBeCloseTo(384, 0);

    // Too far ahead -> hidden
    expect(computeNeckNoteVisualState(0, 5000, 5480, lookahead, fadeOut)).toBeNull();

    // Upcoming ramps from 0.25 * intensity -> 1.0 * intensity and scales 0.8 -> 1.0
    const intensity = 0.8;
    const opts = { showUpcomingNotes: true, upcomingNoteIntensity: intensity };
    const upcomingEnter = computeNeckNoteVisualState(5000 - lookahead, 5000, 5480, lookahead, fadeOut, opts)!;
    const upcomingMid = computeNeckNoteVisualState(5000 - lookahead * 0.5, 5000, 5480, lookahead, fadeOut, opts)!;
    const upcomingHit = computeNeckNoteVisualState(5000 - 1, 5000, 5480, lookahead, fadeOut, opts)!;

    expect(upcomingEnter.phase).toBe('UPCOMING');
    expect(upcomingEnter.opacity).toBeCloseTo(0.25 * intensity, 4);
    expect(upcomingMid.opacity).toBeCloseTo(0.625 * intensity, 4);
    expect(upcomingHit.opacity).toBeCloseTo(intensity, 2);
    expect(upcomingEnter.scaleFactor).toBeCloseTo(0.8, 3);
    expect(upcomingHit.scaleFactor).toBeCloseTo(1.0, 2);

    // When disabled, upcoming returns null while ACTIVE and PLAYED remain intact
    const disabledOpts = { showUpcomingNotes: false, upcomingNoteIntensity: intensity };
    expect(computeNeckNoteVisualState(5000 - lookahead * 0.2, 5000, 5480, lookahead, fadeOut, disabledOpts)).toBeNull();
    expect(computeNeckNoteVisualState(5100, 5000, 5480, lookahead, fadeOut, disabledOpts)).toEqual({
      phase: 'ACTIVE',
      opacity: 1.0,
      scaleFactor: 1.0,
    });
    const fadeMidDisabled = computeNeckNoteVisualState(5480 + fadeOut * 0.5, 5000, 5480, lookahead, fadeOut, disabledOpts)!;
    expect(fadeMidDisabled.phase).toBe('PLAYED');
    expect(fadeMidDisabled.opacity).toBeCloseTo(0.5, 2);

    // Active -> solid 1.0
    const active = computeNeckNoteVisualState(5200, 5000, 5480, lookahead, fadeOut, opts)!;
    expect(active).toEqual({ phase: 'ACTIVE', opacity: 1.0, scaleFactor: 1.0 });

    // Played fade-out -> drops cleanly to 0
    const fadeMid = computeNeckNoteVisualState(5480 + fadeOut * 0.5, 5000, 5480, lookahead, fadeOut, opts)!;
    expect(fadeMid.phase).toBe('PLAYED');
    expect(fadeMid.opacity).toBeCloseTo(0.5, 2);
    expect(computeNeckNoteVisualState(5480 + fadeOut + 5, 5000, 5480, lookahead, fadeOut, opts)).toBeNull();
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

  it('computes arched next-note guide curves and skips repeated or out-of-window notes', () => {
    expect(DEFAULT_SETTINGS.showNextNoteGuide).toBe(true);

    const lookahead = computeNeckLookaheadTicks(120, 1.5, 960);

    // Single-note jump: valid arched curve elevated above strings (y = 0.072)
    const single = computeNextNoteGuideArc(
      [{ stringNumber: 6, fret: 3, finger: 1 }],
      [{ stringNumber: 2, fret: 7, finger: 4 }],
      6,
      1500,
      1000,
      lookahead
    )!;
    expect(single).not.toBeNull();
    expect(single.start.y).toBeGreaterThan(0.072);
    expect(single.end.y).toBe(single.start.y);
    expect(single.control.y).toBeGreaterThan(single.start.y);
    expect(single.startFinger).toBe(1);
    expect(single.endFinger).toBe(4);
    expect(single.end.z).toBeGreaterThan(single.start.z);

    // Chord-to-chord transition connects average (x, z) centroids
    const activeChord = [
      { stringNumber: 6, fret: 3, finger: 2 as const },
      { stringNumber: 5, fret: 2, finger: 1 as const },
    ];
    const nextChord = [
      { stringNumber: 4, fret: 5, finger: 1 as const },
      { stringNumber: 3, fret: 7, finger: 3 as const },
    ];
    const chordArc = computeNextNoteGuideArc(activeChord, nextChord, 6, 1400, 1000, lookahead)!;
    const expectedStartZ = (computeFretSlotCenterZ(3) + computeFretSlotCenterZ(2)) * 0.5;
    const expectedEndZ = (computeFretSlotCenterZ(5) + computeFretSlotCenterZ(7)) * 0.5;
    const expectedStartX = (
      computeTaperedStringX(0, 6, computeFretSlotCenterZ(3)) +
      computeTaperedStringX(1, 6, computeFretSlotCenterZ(2))
    ) * 0.5;
    expect(chordArc.start.z).toBeCloseTo(expectedStartZ, 5);
    expect(chordArc.end.z).toBeCloseTo(expectedEndZ, 5);
    expect(chordArc.start.x).toBeCloseTo(expectedStartX, 5);

    // Same (string, fret) repeated single note -> null
    expect(
      computeNextNoteGuideArc(
        [{ stringNumber: 4, fret: 5, finger: 1 }],
        [{ stringNumber: 4, fret: 5, finger: 1 }],
        6,
        1400,
        1000,
        lookahead
      )
    ).toBeNull();

    // Repeated identical chord (regardless of input order) -> null
    expect(
      computeNextNoteGuideArc(
        activeChord,
        [activeChord[1], activeChord[0]],
        6,
        1400,
        1000,
        lookahead
      )
    ).toBeNull();

    // Upcoming beat outside lookahead window -> null
    expect(
      computeNextNoteGuideArc(
        [{ stringNumber: 6, fret: 3, finger: 1 }],
        [{ stringNumber: 2, fret: 7, finger: 4 }],
        6,
        1000 + lookahead + 100,
        1000,
        lookahead
      )
    ).toBeNull();
  });

  it('provides compact 15-fret ukulele neck dimensions, framing, and 4-string guide arcs', () => {
    const ukeDims = getNeckDimensions('UKULELE');
    expect(ukeDims.maxFrets).toBe(15);
    expect(ukeDims.scaleLength).toBe(19.5);
    expect(ukeDims).toEqual(UKULELE_NECK_DIMENSIONS);

    const guitarFraming = computeThreeNeckCameraFraming(390, 500, false, false);
    const ukeFraming = computeThreeNeckCameraFraming(390, 500, false, true);
    expect(ukeFraming.cameraZ).toBeLessThanOrEqual(guitarFraming.cameraZ);

    const lookahead = computeNeckLookaheadTicks(120, 1.5, 960);
    const ukeArc = computeNextNoteGuideArc(
      [{ stringNumber: 4, fret: 0, finger: 0 }],
      [{ stringNumber: 1, fret: 3, finger: 3 }],
      4,
      1400,
      1000,
      lookahead,
      ukeDims
    )!;
    expect(ukeArc).not.toBeNull();
    expect(ukeArc.start.z).toBe(0);
    expect(ukeArc.end.z).toBeCloseTo(computeFretSlotCenterZ(3, ukeDims.scaleLength), 5);
    expect(ukeArc.start.x).toBeGreaterThan(0); // A4 string at +X
    expect(ukeArc.end.x).toBeLessThan(0); // G string at -X
  });

  it('provides wider long-scale bass neck dimensions and pulled-back framing', () => {
    const bass4 = getNeckDimensions('BASS', 4);
    const bass5 = getNeckDimensions('BASS', 5);
    expect(bass4).toEqual(BASS_4_NECK_DIMENSIONS);
    expect(bass5).toEqual(BASS_5_NECK_DIMENSIONS);
    expect(bass4.nutWidth).toBeGreaterThan(NUT_WIDTH);
    expect(bass5.nutWidth).toBeGreaterThan(bass4.nutWidth);

    const guitarFrame = computeThreeNeckCameraFraming(390, 500, false, false, SCALE_LENGTH);
    const bassFrame = computeThreeNeckCameraFraming(390, 500, false, false, bass5.scaleLength);
    expect(bassFrame.cameraZ).toBeGreaterThan(guitarFrame.cameraZ);
  });

  it('places fretless violin stops directly on rule-of-18 intonation positions', () => {
    const violinDims = getNeckDimensions('VIOLIN');
    expect(violinDims).toEqual(VIOLIN_NECK_DIMENSIONS);
    expect(DEFAULT_SETTINGS.showViolinFingerTapes).toBe(true);

    expect(computePitchStopZ(0, violinDims.scaleLength, true)).toBe(0);
    expect(computePitchStopZ(5, violinDims.scaleLength, true)).toBeCloseTo(
      computeRuleOf18FretZ(5, violinDims.scaleLength),
      5
    );
    // Fretted slot center sits earlier (half-step midpoint) than exact fretless stop line
    expect(computePitchStopZ(5, violinDims.scaleLength, false)).toBeLessThan(
      computePitchStopZ(5, violinDims.scaleLength, true)
    );
  });

  it('aligns Ghost Hand palm onto the treble side parallel to the diagonal neck centerline', () => {
    // Diagonal neck running from top-left (100, 100) to bottom-right (260, 260)
    // Upper-right treble edge sits at mid (180, 180) + (28, -28) = (208, 152)
    const start = { x: 100, y: 100 };
    const end = { x: 260, y: 260 };
    const mid = { x: 180, y: 180 };
    const trebleMid = { x: 208, y: 152 };

    const rightPalm = computeGhostHandPalmGeometry(start, end, trebleMid, 'RIGHT');
    const toTreble = { x: trebleMid.x - mid.x, y: trebleMid.y - mid.y };
    const palmVec = { x: rightPalm.palmCenter.x - mid.x, y: rightPalm.palmCenter.y - mid.y };

    // Right-handed palm sits on the treble side (positive dot product with toTreble)
    expect(palmVec.x * toTreble.x + palmVec.y * toTreble.y).toBeGreaterThan(0);

    // Palm inner & outer edges are strictly parallel to the neck centerline tangent
    const innerEdge = {
      x: rightPalm.innerEnd.x - rightPalm.innerStart.x,
      y: rightPalm.innerEnd.y - rightPalm.innerStart.y,
    };
    const innerLen = Math.hypot(innerEdge.x, innerEdge.y);
    const dotParallel = (innerEdge.x * rightPalm.tangent.x + innerEdge.y * rightPalm.tangent.y) / innerLen;
    expect(Math.abs(dotParallel)).toBeCloseTo(1, 5);

    // Finger knuckle anchors flush at palmInnerOffsetPx along +normal; thumb mirrors to -normal
    const knuckle = computeGhostKnucklePoint(mid, rightPalm, false);
    const thumbKnuckle = computeGhostKnucklePoint(mid, rightPalm, true);
    expect(Math.hypot(knuckle.x - mid.x, knuckle.y - mid.y)).toBeCloseTo(rightPalm.palmInnerOffsetPx, 4);
    expect(Math.hypot(thumbKnuckle.x - mid.x, thumbKnuckle.y - mid.y)).toBeCloseTo(rightPalm.palmInnerOffsetPx, 4);
    expect((knuckle.x - mid.x) * toTreble.x + (knuckle.y - mid.y) * toTreble.y).toBeGreaterThan(0);
    expect((thumbKnuckle.x - mid.x) * toTreble.x + (thumbKnuckle.y - mid.y) * toTreble.y).toBeLessThan(0);

    // Left-handed safeguard mirrors palm to the opposite side
    const leftPalm = computeGhostHandPalmGeometry(start, end, trebleMid, 'LEFT');
    const leftVec = { x: leftPalm.palmCenter.x - mid.x, y: leftPalm.palmCenter.y - mid.y };
    expect(leftVec.x * toTreble.x + leftVec.y * toTreble.y).toBeLessThan(0);

    // Works cleanly in landscape / rotated framing too (flipped edge orientation)
    const landscapeStart = { x: 80, y: 220 };
    const landscapeEnd = { x: 420, y: 120 };
    const lMid = { x: 250, y: 170 };
    const lTreble = { x: 240, y: 132 };
    const lPalm = computeGhostHandPalmGeometry(landscapeStart, landscapeEnd, lTreble, 'RIGHT');
    const lToTreble = { x: lTreble.x - lMid.x, y: lTreble.y - lMid.y };
    const lPalmVec = { x: lPalm.palmCenter.x - lMid.x, y: lPalm.palmCenter.y - lMid.y };
    expect(lPalmVec.x * lToTreble.x + lPalmVec.y * lToTreble.y).toBeGreaterThan(0);
  });

  it('positions procedural 3D capo behind target fret and shifts notes & guide arcs cleanly above it', () => {
    const zFret1 = computeRuleOf18FretZ(1);
    const zFret2 = computeRuleOf18FretZ(2);
    const zCapo2 = computeCapoBarZ(2);
    expect(zCapo2).toBeGreaterThan(zFret1);
    expect(zCapo2).toBeLessThan(zFret2);

    // Without capo, tab fret 0 sits at nut (0) and fret 2 sits at slot 2
    expect(computeNotePhysicalZ(0, 0)).toBe(0);
    expect(computeNotePhysicalZ(2, 0)).toBeCloseTo(computePitchStopZ(2), 5);

    // With capo 2, open tab fret 0 sits strictly ahead of capo bar & fret 2 maps to physical fret 4
    expect(computeNotePhysicalZ(0, 2)).toBeGreaterThan(zFret2);
    expect(computeNotePhysicalZ(2, 2)).toBeCloseTo(computePitchStopZ(4), 5);

    // Fretless ignores capo completely
    expect(computeNotePhysicalZ(0, 2, SCALE_LENGTH, true)).toBe(0);
    expect(computeNotePhysicalZ(2, 2, SCALE_LENGTH, true)).toBeCloseTo(computeRuleOf18FretZ(2), 5);

    // Guide arc with capo=2 keeps both endpoints strictly ahead of the capo bar
    const lookahead = computeNeckLookaheadTicks(120, 1.5, 960);
    const arc = computeNextNoteGuideArc(
      [{ stringNumber: 1, fret: 0, finger: 0 }],
      [{ stringNumber: 3, fret: 2, finger: 2 }],
      6,
      1000,
      500,
      lookahead,
      undefined,
      false,
      2
    )!;
    expect(arc.start.z).toBeGreaterThan(zCapo2);
    expect(arc.end.z).toBeCloseTo(computePitchStopZ(4), 5);
  });
});
