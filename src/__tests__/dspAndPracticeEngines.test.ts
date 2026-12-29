import { describe, expect, it } from 'vitest';
import { AbLoopTrainerController } from '../engine/AbLoopTrainerController';
import { ArcadeScoringEngine } from '../engine/ArcadeScoringEngine';
import { DrumOnsetDetector } from '../engine/DrumOnsetDetector';
import { detectPitch, PitchFrameGate } from '../engine/PitchDetector';
import { HIT_WINDOWS, type ExpectedBeatTarget } from '../engine/practiceModels';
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
});
