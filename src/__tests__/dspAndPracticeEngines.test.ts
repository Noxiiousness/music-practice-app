import { describe, expect, it } from 'vitest';
import { AbLoopTrainerController } from '../engine/AbLoopTrainerController';
import { ArcadeScoringEngine } from '../engine/ArcadeScoringEngine';
import {
  BASS_4_STANDARD_STRINGS,
  BASS_5_STANDARD_STRINGS,
  buildHarmonicaTunerTargets,
  findNearestTargetString,
  UKULELE_HIGH_G_STRINGS,
  UKULELE_LOW_G_STRINGS,
  VIOLIN_STANDARD_STRINGS,
} from '../engine/audioModels';
import { DrumOnsetDetector } from '../engine/DrumOnsetDetector';
import { detectPitch, getPitchFrequencyRange, PitchFrameGate } from '../engine/PitchDetector';
import {
  buildExpectedBeatTargets,
  DEFAULT_BASS_5_TUNING,
  DEFAULT_UKULELE_HIGH_G_TUNING,
  DEFAULT_VIOLIN_TUNING,
  HIT_WINDOWS,
  type ExpectedBeatTarget,
} from '../engine/practiceModels';
import { WaitModeController } from '../engine/WaitModeController';
import { isWebMidiSupported } from '../engine/WebMidiManager';

function makeSine(freqHz: number, length: number, sampleRate = 44100, amplitude = 0.5): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

describe('PitchDetector & PitchFrameGate', () => {
  it('detects A4 (440 Hz) and E2 (82.41 Hz) within ±1.5 Hz', () => {
    const a4 = detectPitch(makeSine(440, 2048), 44100);
    expect(a4).not.toBeNull();
    expect(Math.abs((a4?.frequencyHz ?? 0) - 440)).toBeLessThan(1.5);

    const e2 = detectPitch(makeSine(82.41, 4096), 44100);
    expect(e2).not.toBeNull();
    expect(Math.abs((e2?.frequencyHz ?? 0) - 82.41)).toBeLessThan(1.5);
  });

  it('rejects noise floor and ignores 18 ms pick-attack transient', () => {
    const gate = new PitchFrameGate({ sampleRate: 44100, rmsNoiseFloor: 0.02, pickAttackIgnoreMs: 18 });
    expect(gate.processFrame(makeSine(440, 2048, 44100, 0.005), 100)).toBeNull(); // below floor
    expect(gate.processFrame(makeSine(440, 2048, 44100, 0.4), 110)).toBeNull(); // attack onset
    expect(gate.processFrame(makeSine(440, 2048, 44100, 0.4), 120)).toBeNull(); // inside 18 ms window
    const detected = gate.processFrame(makeSine(440, 2048, 44100, 0.4), 135);
    expect(detected).not.toBeNull();
    expect(detected?.midiNote).toBe(69);
  });
});

describe('DrumOnsetDetector', () => {
  it('classifies low, mid, and high frequency bursts and enforces refractory period', () => {
    const detector = new DrumOnsetDetector({ sampleRate: 44100, rmsNoiseFloor: 0.02, refractoryMs: 65 });
    const kick = detector.processFrame(makeSine(80, 1024, 44100, 0.5), 100);
    expect(kick?.drumLane).toBe('KICK');
    // Inside refractory window should suppress repeat
    expect(detector.processFrame(makeSine(80, 1024, 44100, 0.5), 120)).toBeNull();

    detector.reset();
    const snare = detector.processFrame(makeSine(300, 1024, 44100, 0.5), 500);
    expect(snare?.drumLane).toBe('SNARE');

    detector.reset();
    const hihat = detector.processFrame(makeSine(7500, 1024, 44100, 0.5), 900);
    expect(hihat?.drumLane).toBe('HI_HAT');
  });
});

describe('WaitModeController', () => {
  const targets: ExpectedBeatTarget[] = [
    { barIndex: 0, startTick: 0, endTick: 480, expectedMidis: [60], expectedDrumLanes: [] },
    { barIndex: 0, startTick: 480, endTick: 960, expectedMidis: [60, 64, 67], expectedDrumLanes: [] },
  ];

  it('holds across grace window before advancing and matches polyphonic USB-MIDI chords', () => {
    const ctrl = new WaitModeController(targets, 100);
    const c4 = { midiNote: 60, frequency: 261.63, confidence: 0.95, timestampMs: 1000, centsOffset: 0, source: 'MICROPHONE' as const };
    const holding = ctrl.evaluateInput(c4, new Set(), 1000);
    expect(holding.type).toBe('HOLDING');

    const advanced = ctrl.evaluateInput(c4, new Set(), 1110);
    expect(advanced.type).toBe('ADVANCE_TO');

    // USB-MIDI polyphonic chord match
    const chordNote = { midiNote: 64, frequency: 329.63, confidence: 0.95, timestampMs: 1200, centsOffset: 0, source: 'USB_MIDI' as const };
    ctrl.evaluateInput(chordNote, new Set([60, 64, 67]), 1200);
    const done = ctrl.evaluateInput(chordNote, new Set([60, 64, 67]), 1320);
    expect(done.type).toBe('COMPLETED');
  });

  it('supports skipCurrentTarget cleanly', () => {
    const ctrl = new WaitModeController(targets, 100);
    const next = ctrl.skipCurrentTarget();
    expect(next.type).toBe('ADVANCE_TO');
  });
});

describe('ArcadeScoringEngine & Heatmap', () => {
  it('grades Perfect/Good/Miss, tracks combo and round-trips heatmap serialization', () => {
    const engine = new ArcadeScoringEngine([
      { barIndex: 0, startTick: 0, endTick: 480, expectedMidis: [60], expectedDrumLanes: [] },
      { barIndex: 0, startTick: 960, endTick: 1440, expectedMidis: [64], expectedDrumLanes: [] },
      { barIndex: 1, startTick: 1920, endTick: 2400, expectedMidis: [67], expectedDrumLanes: [] },
    ]);

    const hit1 = engine.evaluateDetectedNote(
      { midiNote: 60, frequency: 261.63, confidence: 0.95, timestampMs: 0, centsOffset: 0, source: 'MICROPHONE' },
      20,
      120,
      HIT_WINDOWS.NORMAL
    );
    expect(hit1).toBe('PERFECT');

    const hit2 = engine.evaluateDetectedNote(
      { midiNote: 64, frequency: 329.63, confidence: 0.95, timestampMs: 500, centsOffset: 0, source: 'MICROPHONE' },
      1150, // slightly off -> GOOD
      120,
      HIT_WINDOWS.NORMAL
    );
    expect(hit2).toBe('GOOD');
    expect(engine.comboStreak).toBe(2);

    const missed = engine.sweepMissedTargets(3000, 120, HIT_WINDOWS.NORMAL);
    expect(missed).toBe(1);
    expect(engine.comboStreak).toBe(0);
    expect(engine.maxCombo).toBe(2);

    const summary = engine.buildSummary('Test', [
      { barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 },
      { barIndex: 1, barNumber: 2, startTick: 1920, endTick: 3840 },
    ]);
    const serialized = ArcadeScoringEngine.serializeBarHeatmap(summary.barHeatmap);
    const deserialized = ArcadeScoringEngine.deserializeBarHeatmap(serialized);
    expect(deserialized).toEqual(summary.barHeatmap);
  });
});

describe('AbLoopTrainerController & WebMIDI guard', () => {
  it('orders tapped bars and bumps speed +5% only at >= 95% accuracy', () => {
    const ctrl = new AbLoopTrainerController();
    ctrl.onBarTapped(5);
    ctrl.onBarTapped(2);
    expect(ctrl.barAIndex).toBe(2);
    expect(ctrl.barBIndex).toBe(5);

    const noBump = ctrl.onLoopCompleted(92, 0.5);
    expect(noBump.didBumpSpeed).toBe(false);
    expect(noBump.nextSpeed).toBe(0.5);

    const bump = ctrl.onLoopCompleted(96, 0.5);
    expect(bump.didBumpSpeed).toBe(true);
    expect(bump.nextSpeed).toBeCloseTo(0.55, 2);
  });

  it('safely detects Web MIDI availability without throwing in Node/Safari', () => {
    expect(typeof isWebMidiSupported()).toBe('boolean');
  });

  it('tracks ukulele High-G and Low-G pitches, target strings, and beat targets accurately', () => {
    const highRange = getPitchFrequencyRange('UKULELE', 'HIGH_G');
    const lowRange = getPitchFrequencyRange('UKULELE', 'LOW_G');
    expect(highRange.minFreqHz).toBeLessThan(261.63);
    expect(highRange.minFreqHz).toBeGreaterThan(200);
    expect(lowRange.minFreqHz).toBeLessThan(196.0);

    for (const freq of [261.63, 329.63, 392.0, 440.0]) {
      const pitch = detectPitch(makeSine(freq, 2048), 44100, highRange.minFreqHz, highRange.maxFreqHz);
      expect(pitch).not.toBeNull();
      expect(Math.abs((pitch?.frequencyHz ?? 0) - freq)).toBeLessThan(2.0);
    }
    const lowG = detectPitch(makeSine(196.0, 2048), 44100, lowRange.minFreqHz, lowRange.maxFreqHz);
    expect(lowG).not.toBeNull();
    expect(Math.abs((lowG?.frequencyHz ?? 0) - 196.0)).toBeLessThan(2.0);

    expect(findNearestTargetString(392.0, UKULELE_HIGH_G_STRINGS)?.target.label).toBe('G4');
    expect(findNearestTargetString(261.63, UKULELE_HIGH_G_STRINGS)?.target.label).toBe('C4');
    expect(findNearestTargetString(329.63, UKULELE_HIGH_G_STRINGS)?.target.label).toBe('E4');
    expect(findNearestTargetString(440.0, UKULELE_HIGH_G_STRINGS)?.target.label).toBe('A4');
    expect(findNearestTargetString(196.0, UKULELE_LOW_G_STRINGS)?.target.label).toBe('G3');

    const ukeTimeline = {
      trackIndex: 0,
      category: 'UKULELE' as const,
      fretboard: {
        stringCount: 4,
        tuningLabels: ['A', 'E', 'C', 'G'],
        tuningMidiPitches: [...DEFAULT_UKULELE_HIGH_G_TUNING],
        capo: 0,
        maxFret: 15,
        isElectricGuitar: false,
        beats: [
          {
            startTick: 0,
            endTick: 480,
            anchorFret: 1,
            notes: [
              { stringNumber: 1, fret: 0, finger: 0 as const, technique: 'NONE' as const, techniqueTargetFret: null, bendSemitones: 0 },
              { stringNumber: 4, fret: 0, finger: 0 as const, technique: 'NONE' as const, techniqueTargetFret: null, bendSemitones: 0 },
            ],
          },
        ],
      },
    };
    const barRanges = [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 }];

    const highTargets = buildExpectedBeatTargets(ukeTimeline, barRanges, 'BOTH', 'HIGH_G');
    expect(highTargets[0].expectedMidis).toEqual([67, 69]); // G4, A4

    const lowTargets = buildExpectedBeatTargets(ukeTimeline, barRanges, 'BOTH', 'LOW_G');
    expect(lowTargets[0].expectedMidis).toEqual([55, 69]); // G3, A4
  });

  it('locks onto low 4-string E1 and 5-string B0 bass pitches with a 4096-sample window', () => {
    const bass4Range = getPitchFrequencyRange('BASS', 'HIGH_G', 4);
    const bass5Range = getPitchFrequencyRange('BASS', 'HIGH_G', 5);
    expect(bass4Range.windowSize).toBe(4096);
    expect(bass5Range.windowSize).toBe(4096);
    expect(bass4Range.minFreqHz).toBeLessThanOrEqual(40);
    expect(bass5Range.minFreqHz).toBeLessThanOrEqual(30);

    const b0 = detectPitch(makeSine(30.87, 4096), 44100, bass5Range.minFreqHz, bass5Range.maxFreqHz);
    expect(b0).not.toBeNull();
    expect(Math.abs((b0?.frequencyHz ?? 0) - 30.87)).toBeLessThan(0.8);

    const e1 = detectPitch(makeSine(41.2, 4096), 44100, bass4Range.minFreqHz, bass4Range.maxFreqHz);
    expect(e1).not.toBeNull();
    expect(Math.abs((e1?.frequencyHz ?? 0) - 41.2)).toBeLessThan(0.8);

    expect(findNearestTargetString(41.2, BASS_4_STANDARD_STRINGS)?.target.label).toBe('E1');
    expect(findNearestTargetString(30.87, BASS_5_STANDARD_STRINGS)?.target.label).toBe('B0');
    expect(findNearestTargetString(55.0, BASS_5_STANDARD_STRINGS)?.target.label).toBe('A1');

    const bass5Targets = buildExpectedBeatTargets(
      {
        trackIndex: 0,
        category: 'BASS',
        fretboard: {
          stringCount: 5,
          tuningLabels: ['G', 'D', 'A', 'E', 'B'],
          tuningMidiPitches: [],
          capo: 0,
          maxFret: 22,
          isElectricGuitar: false,
          beats: [
            {
              startTick: 0,
              endTick: 480,
              anchorFret: 1,
              notes: [
                { stringNumber: 1, fret: 0, finger: 0, technique: 'NONE', techniqueTargetFret: null, bendSemitones: 0 },
              ],
            },
          ],
        },
      },
      [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 }]
    );
    expect(DEFAULT_BASS_5_TUNING).toEqual([43, 38, 33, 28, 23]);
    expect(bass5Targets[0].expectedMidis).toEqual([23]); // Open B0
  });

  it('tracks violin G3–D4–A4–E5 open strings and pitch range cleanly', () => {
    const violinRange = getPitchFrequencyRange('VIOLIN');
    expect(violinRange.minFreqHz).toBeLessThan(196.0);
    expect(violinRange.maxFreqHz).toBeGreaterThan(2500);

    for (const [label, freq] of [
      ['G3', 196.0],
      ['D4', 293.66],
      ['A4', 440.0],
      ['E5', 659.25],
    ] as const) {
      const pitch = detectPitch(makeSine(freq, 2048), 44100, violinRange.minFreqHz, violinRange.maxFreqHz);
      expect(pitch).not.toBeNull();
      expect(Math.abs((pitch?.frequencyHz ?? 0) - freq)).toBeLessThan(2.5);
      expect(findNearestTargetString(freq, VIOLIN_STANDARD_STRINGS)?.target.label).toBe(label);
    }

    const targets = buildExpectedBeatTargets(
      {
        trackIndex: 0,
        category: 'VIOLIN',
        fretboard: {
          stringCount: 4,
          tuningLabels: ['E', 'A', 'D', 'G'],
          tuningMidiPitches: [],
          capo: 0,
          maxFret: 19,
          isElectricGuitar: false,
          beats: [
            {
              startTick: 0,
              endTick: 480,
              anchorFret: 1,
              notes: [
                { stringNumber: 1, fret: 0, finger: 0, technique: 'NONE', techniqueTargetFret: null, bendSemitones: 0 },
                { stringNumber: 4, fret: 0, finger: 0, technique: 'NONE', techniqueTargetFret: null, bendSemitones: 0 },
              ],
            },
          ],
        },
      },
      [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 }]
    );
    expect(DEFAULT_VIOLIN_TUNING).toEqual([76, 69, 62, 55]);
    expect(targets[0].expectedMidis).toEqual([55, 76]); // G3, E5
  });

  it('tracks harmonica C-harp pitches, tuner targets, and Wait/Arcade beat targets', () => {
    const hRange = getPitchFrequencyRange('HARMONICA');
    expect(hRange.minFreqHz).toBeLessThan(200);
    expect(hRange.maxFreqHz).toBeGreaterThanOrEqual(2100);

    for (const freq of [261.63, 523.25, 1046.5]) {
      const pitch = detectPitch(makeSine(freq, 2048), 44100, hRange.minFreqHz, hRange.maxFreqHz);
      expect(pitch).not.toBeNull();
      expect(Math.abs((pitch?.frequencyHz ?? 0) - freq)).toBeLessThan(4.0);
    }

    const cTargets = buildHarmonicaTunerTargets('C');
    expect(cTargets.map((t) => t.label)).toEqual(['+1', '+2', '+3', '+4', '-4', '+6']);
    expect(findNearestTargetString(523.25, cTargets)?.target.label).toBe('+4');

    const beatTargets = buildExpectedBeatTargets(
      {
        trackIndex: 0,
        category: 'HARMONICA',
        harmonica: {
          notes: [
            { startTick: 0, endTick: 480, midiNote: 72 },
            { startTick: 480, endTick: 960, midiNote: 74 },
          ],
        },
      },
      [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 }]
    );
    expect(beatTargets[0].expectedMidis).toEqual([72]);
    expect(beatTargets[1].expectedMidis).toEqual([74]);
  });
});
