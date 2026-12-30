import { describe, expect, it } from 'vitest';
import { solveAutoFingering } from '../music/autoFingeringSolver';
import {
  FRETTED_INSTRUMENT_PROFILES,
  getProfileInlayDots,
  getProfileTuningHighToLow,
  resolveFrettedProfileId,
} from '../music/frettedProfiles';
import {
  classifyTrackCategory,
  isBassTuning,
  isUkuleleTuning,
  isViolinTuning,
  mapMidiPitchToViolinStop,
} from '../music/playAlongExtractor';
import {
  DEFAULT_ACTIVE_AMBER,
  FINGER_COLORS,
  formatFingerBadge,
  resolveActiveNoteColor,
} from '../music/playAlongModels';
import { computeGhostFingerTargets } from '../music/threeNeckMath';
import {
  anticipationProgress,
  clampFretboardZoom,
  computeFretboardCameraTarget,
  computeTargetStartFret,
  computeVisibleFretCount,
  dampedStringVibrationAmplitude,
  evaluatePitchCurve,
  formatBendIntervalBadge,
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
        notes: [
          { stringNumber: 2, fret: 8, explicitFinger: 3 },
          { stringNumber: 6, fret: 6, explicitFinger: 5 },
        ],
      },
    ]);
    expect(solved[0].notes[0].finger).toBe(3);
    expect(solved[0].notes[1].finger).toBe(5);
  });

  it('formats finger badges and resolves color-coding toggle cleanly', () => {
    expect(formatFingerBadge(1)).toBe('1');
    expect(formatFingerBadge(4)).toBe('4');
    expect(formatFingerBadge(5)).toBe('T');
    expect(formatFingerBadge(0)).toBe('');

    expect(resolveActiveNoteColor(1, true)).toBe(FINGER_COLORS[1]);
    expect(resolveActiveNoteColor(2, true)).toBe(FINGER_COLORS[2]);
    expect(resolveActiveNoteColor(3, true)).toBe(FINGER_COLORS[3]);
    expect(resolveActiveNoteColor(4, true)).toBe(FINGER_COLORS[4]);
    expect(resolveActiveNoteColor(5, true)).toBe(FINGER_COLORS[5]);
    expect(resolveActiveNoteColor(1, false)).toBe(DEFAULT_ACTIVE_AMBER);
    expect(resolveActiveNoteColor(0, true)).toBe(DEFAULT_ACTIVE_AMBER);
  });

  it('computes Ghost Hand finger targets with resting defaults and active thumb', () => {
    const targets = computeGhostFingerTargets(
      5,
      [
        { stringNumber: 6, fret: 5, finger: 1 },
        { stringNumber: 3, fret: 7, finger: 3 },
        { stringNumber: 1, fret: 5, finger: 5 },
      ],
      6
    );
    expect(targets).toHaveLength(5);
    expect(targets[0]).toMatchObject({ finger: 1, fret: 5, stringIndex: 0, pressed: true, active: true });
    expect(targets[1]).toMatchObject({ finger: 2, fret: 6, pressed: false, active: true });
    expect(targets[2]).toMatchObject({ finger: 3, fret: 7, stringIndex: 3, pressed: true, active: true });
    expect(targets[3]).toMatchObject({ finger: 4, fret: 8, pressed: false, active: true });
    expect(targets[4]).toMatchObject({ finger: 5, fret: 5, stringIndex: 5, pressed: true, active: true });
  });

  it('auto-detects ukulele tracks by name and G–C–E–A tuning while excluding 4-string bass', () => {
    expect(isUkuleleTuning([69, 64, 60, 67])).toBe(true); // High-G (alphaTab high->low)
    expect(isUkuleleTuning([69, 64, 60, 55])).toBe(true); // Low-G (alphaTab high->low)
    expect(isUkuleleTuning([67, 60, 64, 69])).toBe(true); // G-C-E-A (low->high)
    expect(isUkuleleTuning([43, 38, 33, 28])).toBe(false); // 4-string Bass
    expect(isUkuleleTuning([64, 59, 55, 50, 45, 40])).toBe(false); // 6-string Guitar

    expect(classifyTrackCategory('Soprano Ukulele', false, 0, 24, true)).toBe('UKULELE');
    expect(classifyTrackCategory('Lead Uke', false, 0, 24, true)).toBe('UKULELE');
    expect(classifyTrackCategory('Track 1', false, 0, 24, true, [69, 64, 60, 67])).toBe('UKULELE');
    expect(classifyTrackCategory('Track 1', false, 0, 24, true, [69, 64, 60, 55])).toBe('UKULELE');
    expect(classifyTrackCategory('Electric Bass', false, 0, 33, true, [43, 38, 33, 28])).toBe('BASS');
  });

  it('defines extensible fretted profiles and auto-detects 4- and 5-string bass tunings', () => {
    expect(FRETTED_INSTRUMENT_PROFILES.GUITAR_6.stringCount).toBe(6);
    expect(FRETTED_INSTRUMENT_PROFILES.GUITAR_6.stringLabels).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_4.stringCount).toBe(4);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_4.stringLabels).toEqual(['G', 'D', 'A', 'E']);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_4.tuningMidiPitches).toEqual([28, 33, 38, 43]);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_5.stringCount).toBe(5);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_5.stringLabels).toEqual(['G', 'D', 'A', 'E', 'B']);
    expect(FRETTED_INSTRUMENT_PROFILES.BASS_5.tuningMidiPitches).toEqual([23, 28, 33, 38, 43]);
    expect(FRETTED_INSTRUMENT_PROFILES.UKULELE_4.stringCount).toBe(4);
    expect(FRETTED_INSTRUMENT_PROFILES.UKULELE_4.stringLabels).toEqual(['A', 'E', 'C', 'G']);

    expect(getProfileTuningHighToLow(FRETTED_INSTRUMENT_PROFILES.BASS_5)).toEqual([43, 38, 33, 28, 23]);
    expect(getProfileTuningHighToLow(FRETTED_INSTRUMENT_PROFILES.UKULELE_4, 'HIGH_G')).toEqual([69, 64, 60, 67]);
    expect(getProfileTuningHighToLow(FRETTED_INSTRUMENT_PROFILES.UKULELE_4, 'LOW_G')).toEqual([69, 64, 60, 55]);

    expect(getProfileInlayDots(12, FRETTED_INSTRUMENT_PROFILES.BASS_4)).toEqual([-0.22, 0.22]);
    expect(getProfileInlayDots(5, FRETTED_INSTRUMENT_PROFILES.BASS_5)).toEqual([0]);
    expect(getProfileInlayDots(10, FRETTED_INSTRUMENT_PROFILES.UKULELE_4)).toEqual([0]);
    expect(getProfileInlayDots(3, FRETTED_INSTRUMENT_PROFILES.UKULELE_4)).toEqual([]);

    expect(resolveFrettedProfileId('BASS', 4)).toBe('BASS_4');
    expect(resolveFrettedProfileId('BASS', 5)).toBe('BASS_5');
    expect(resolveFrettedProfileId('BASS', undefined, 5)).toBe('BASS_5');
    expect(resolveFrettedProfileId('UKULELE')).toBe('UKULELE_4');
    expect(resolveFrettedProfileId('GUITAR')).toBe('GUITAR_6');

    expect(isBassTuning([43, 38, 33, 28])).toBe(true);
    expect(isBassTuning([43, 38, 33, 28, 23])).toBe(true);
    expect(isBassTuning([64, 59, 55, 50, 45, 40])).toBe(false);
    expect(isBassTuning([69, 64, 60, 67])).toBe(false);
    expect(classifyTrackCategory('Track 1', false, 0, 24, true, [43, 38, 33, 28, 23])).toBe('BASS');
    expect(classifyTrackCategory('Track 1', false, 0, 34, true)).toBe('BASS');
  });

  it('defines fretless VIOLIN_4 profile, auto-detects violin tracks, and maps MIDI stops', () => {
    const violin = FRETTED_INSTRUMENT_PROFILES.VIOLIN_4;
    expect(violin.isFretless).toBe(true);
    expect(violin.stringCount).toBe(4);
    expect(violin.stringLabels).toEqual(['E', 'A', 'D', 'G']);
    expect(violin.tuningMidiPitches).toEqual([55, 62, 69, 76]);
    expect(violin.fingerTapePositions).toEqual([2, 4, 5, 7]);
    expect(getProfileInlayDots(5, violin)).toEqual([]);
    expect(getProfileInlayDots(12, violin)).toEqual([]);
    expect(resolveFrettedProfileId('VIOLIN')).toBe('VIOLIN_4');

    expect(isViolinTuning([76, 69, 62, 55])).toBe(true);
    expect(isViolinTuning([55, 62, 69, 76])).toBe(true);
    expect(isViolinTuning([69, 64, 60, 67])).toBe(false);

    expect(classifyTrackCategory('Solo Violin', false, 0, 0, false)).toBe('VIOLIN');
    expect(classifyTrackCategory('Celtic Fiddle', false, 0, 0, false)).toBe('VIOLIN');
    expect(classifyTrackCategory('Track 1', false, 0, 40, false)).toBe('VIOLIN');
    expect(classifyTrackCategory('Track 1', false, 0, 0, false, [76, 69, 62, 55])).toBe('VIOLIN');

    expect(mapMidiPitchToViolinStop(55)).toEqual({ stringNumber: 1, fret: 0 }); // G3
    expect(mapMidiPitchToViolinStop(64)).toEqual({ stringNumber: 2, fret: 2 }); // E4 on D
    expect(mapMidiPitchToViolinStop(69)).toEqual({ stringNumber: 3, fret: 0 }); // A4
    expect(mapMidiPitchToViolinStop(78)).toEqual({ stringNumber: 4, fret: 2 }); // F#5 on E
    expect(mapMidiPitchToViolinStop(40)).toBeNull(); // below G3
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

  it('clamps zoom and computes bounded 2D camera targets', () => {
    expect(clampFretboardZoom(0.2)).toBe(0.85);
    expect(clampFretboardZoom(5)).toBe(3.0);
    expect(clampFretboardZoom(1.5)).toBe(1.5);

    const fit = computeFretboardCameraTarget({ width: 800, height: 240, focusX: 600, focusY: 120, zoom: 1.0 });
    expect(fit.scale).toBe(1.0);
    expect(fit.tx).toBe(0);
    expect(fit.ty).toBe(0);

    const zoomed = computeFretboardCameraTarget({ width: 800, height: 240, focusX: 700, focusY: 120, zoom: 2.0 });
    expect(zoomed.scale).toBe(2.0);
    expect(zoomed.tx).toBeGreaterThanOrEqual(-800);
    expect(zoomed.tx).toBeLessThanOrEqual(0);
    expect(zoomed.tx).toBeCloseTo(-800, 0);
  });

  it('evaluates pitch curves for bends, releases, and whammy dives', () => {
    const bendAndRelease = [
      { offset: 0, value: 0 },
      { offset: 30, value: 4 },
      { offset: 60, value: 0 },
    ];
    const mid = evaluatePitchCurve(bendAndRelease, 0.5);
    expect(mid.semitones).toBeCloseTo(2, 2);
    expect(mid.isReleasing).toBe(false);

    const rel = evaluatePitchCurve(bendAndRelease, 0.8);
    expect(rel.semitones).toBeLessThan(2);
    expect(rel.isReleasing).toBe(true);

    const dive = [
      { offset: 0, value: 0 },
      { offset: 30, value: -8 },
      { offset: 60, value: 0 },
    ];
    expect(evaluatePitchCurve(dive, 0.5).semitones).toBeCloseTo(-4, 2);
  });

  it('formats minimal bend interval pill badges cleanly', () => {
    expect(formatBendIntervalBadge(1, false)).toBe('½');
    expect(formatBendIntervalBadge(2, false)).toBe('FULL');
    expect(formatBendIntervalBadge(3, false)).toBe('1½');
    expect(formatBendIntervalBadge(4, false)).toBe('2');
    expect(formatBendIntervalBadge(2, true)).toBe('R');
  });
});
