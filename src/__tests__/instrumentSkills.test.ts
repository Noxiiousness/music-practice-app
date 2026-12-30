import { describe, expect, it } from 'vitest';
import {
  advanceVocalHoldProgress,
  evaluateTimingPulseDeltaMs,
  generateInstrumentSkillRound,
  generateInstrumentWarmUpRound,
  getInstrumentSkillDrills,
  INSTRUMENT_SKILL_ORDER,
} from '../learn/instrumentSkills';
import type { DrillItemStatRecord } from '../storage/db';

const DEFAULT_OPTS = {
  bassStringCount: 4 as const,
  ukuleleTuningMode: 'HIGH_G' as const,
  harmonicaKey: 'C' as const,
};

describe('Instrument Skills curriculum', () => {
  it('defines 3 focused drills with valid play-along timelines for every instrument', () => {
    expect(INSTRUMENT_SKILL_ORDER).toHaveLength(9);

    for (const inst of INSTRUMENT_SKILL_ORDER) {
      const drills = getInstrumentSkillDrills(inst);
      expect(drills).toHaveLength(3);

      for (const drill of drills) {
        const round = generateInstrumentSkillRound(drill.id, { ...DEFAULT_OPTS, count: 4 });
        expect(round.length).toBeGreaterThan(0);
        for (const q of round) {
          expect(q.moduleId).toBe('INSTRUMENT_SKILL');
          expect(q.instrumentSkill).toBeDefined();
          expect(q.instrumentSkill!.instrument).toBe(inst);
          expect(q.instrumentSkill!.timeline.category).toBe(inst);
        }
      }
    }
  });

  it('adapts Bass (5-string), Ukulele (Low-G), and Harmonica key shifting', () => {
    const bass5 = generateInstrumentSkillRound('bass_low_string_finder', {
      ...DEFAULT_OPTS,
      bassStringCount: 5,
      count: 6,
    });
    expect(bass5[0].instrumentSkill!.timeline.fretboard?.stringCount).toBe(5);
    expect(bass5[0].instrumentSkill!.timeline.fretboard?.tuningMidiPitches[0]).toBe(23); // Low B0

    const ukeLowG = generateInstrumentSkillRound('uke_core_chords', {
      ...DEFAULT_OPTS,
      ukuleleTuningMode: 'LOW_G',
      count: 5,
    });
    expect(ukeLowG[0].instrumentSkill!.timeline.fretboard?.tuningMidiPitches[0]).toBe(55); // Low G3

    const harpC = generateInstrumentSkillRound('harmonica_single_hole', {
      ...DEFAULT_OPTS,
      harmonicaKey: 'C',
      count: 6,
    });
    const harpG = generateInstrumentSkillRound('harmonica_single_hole', {
      ...DEFAULT_OPTS,
      harmonicaKey: 'G',
      count: 6,
    });
    const blow4C = harpC.find((q) => q.itemLabel === '+4 Blow')!.targetMidi!;
    const blow4G = harpG.find((q) => q.itemLabel === '+4 Blow')!.targetMidi!;
    expect(blow4C - blow4G).toBe(5); // C4 (60) -> G3 (55) = 5 semitones
  });

  it('blends active instrument skills and weak-spot stats in Daily Warm-Up Step 2', () => {
    const guitarRound = generateInstrumentSkillRound('guitar_open_chords', DEFAULT_OPTS);
    const missedItem = guitarRound[0];
    const stats: DrillItemStatRecord[] = [
      {
        itemId: missedItem.itemId,
        category: 'INSTRUMENT_SKILL',
        attempts: 4,
        correctCount: 1,
        consecutiveCorrect: 0,
        avgResponseMs: 2400,
        lastSeenEpochMs: Date.now() - 86_400_000,
      },
    ];

    const warmUp = generateInstrumentWarmUpRound('GUITAR', stats, { ...DEFAULT_OPTS, count: 8 });
    expect(warmUp).toHaveLength(8);
    expect(warmUp.some((q) => q.instrumentSkill?.instrument === 'GUITAR')).toBe(true);
    expect(warmUp.some((q) => q.itemId === missedItem.itemId)).toBe(true);
  });
});

describe('Timing Pulse & Vocal Hold helpers', () => {
  it('classifies timing hits as TIGHT, GOOD, or MISS around beat wrap boundaries', () => {
    expect(evaluateTimingPulseDeltaMs(1040, 600, 1000).verdict).toBe('TIGHT');
    expect(evaluateTimingPulseDeltaMs(1550, 600, 1000).verdict).toBe('TIGHT'); // 50ms early before 1600
    expect(evaluateTimingPulseDeltaMs(1130, 600, 1000).verdict).toBe('GOOD');
    expect(evaluateTimingPulseDeltaMs(1300, 600, 1000).verdict).toBe('MISS');
  });

  it('accumulates ±15¢ vocal holds to 2000ms and decays softly on drift', () => {
    let hold = 0;
    hold = advanceVocalHoldProgress(hold, 200, 10, 15, 2000);
    expect(hold).toBe(200);
    hold = advanceVocalHoldProgress(hold, 200, -14, 15, 2000);
    expect(hold).toBe(400);
    hold = advanceVocalHoldProgress(hold, 100, 32, 15, 2000);
    expect(hold).toBe(340);
    hold = advanceVocalHoldProgress(1900, 200, 0, 15, 2000);
    expect(hold).toBe(2000);
    expect(advanceVocalHoldProgress(100, 200, null, 15, 2000)).toBe(0);
  });
});
