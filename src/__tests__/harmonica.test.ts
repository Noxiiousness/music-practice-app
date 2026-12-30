import { describe, expect, it } from 'vitest';
import {
  extractHarmonicaEventsFromTimeline,
  formatHarmonicaTechniqueBadge,
  getHarmonicaHoleInfo,
  HARMONICA_KEYS,
  mapMidiToHarmonicaHole,
} from '../music/harmonicaMapping';
import { classifyTrackCategory } from '../music/playAlongExtractor';
import { DEFAULT_SETTINGS } from '../storage/db';

describe('harmonicaMapping (10-hole diatonic Richter)', () => {
  it('defaults to Key of C with all 7 requested keys available', () => {
    expect(DEFAULT_SETTINGS.harmonicaKey).toBe('C');
    expect(HARMONICA_KEYS).toEqual(['C', 'G', 'A', 'D', 'E', 'F', 'Bb']);
  });

  it('maps C-harp blow and draw natural diatonic notes accurately', () => {
    const blows: Array<[number, string]> = [
      [60, '+1'], [64, '+2'], [67, '+3'], [72, '+4'],
      [76, '+5'], [79, '+6'], [84, '+7'], [88, '+8'],
      [91, '+9'], [96, '+10'],
    ];
    for (const [midi, label] of blows) {
      const m = mapMidiToHarmonicaHole(midi, 'C');
      expect(m.breath).toBe('BLOW');
      expect(m.technique).toBe('NATURAL');
      expect(m.tabLabel).toBe(label);
      expect(m.isOutOfRange).toBe(false);
    }

    const draws: Array<[number, string]> = [
      [62, '-1'], [71, '-3'], [74, '-4'],
      [77, '-5'], [81, '-6'], [83, '-7'],
    ];
    for (const [midi, label] of draws) {
      const m = mapMidiToHarmonicaHole(midi, 'C');
      expect(m.breath).toBe('DRAW');
      expect(m.technique).toBe('NATURAL');
      expect(m.tabLabel).toBe(label);
      expect(m.isOutOfRange).toBe(false);
    }
  });

  it('maps standard draw bends and overblows cleanly with badges', () => {
    expect(mapMidiToHarmonicaHole(65, 'C')).toMatchObject({ hole: 2, breath: 'DRAW', bendSteps: 2, technique: 'DRAW_BEND', tabLabel: "-2''" });
    expect(mapMidiToHarmonicaHole(66, 'C')).toMatchObject({ hole: 2, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-2'" });
    expect(mapMidiToHarmonicaHole(68, 'C')).toMatchObject({ hole: 3, breath: 'DRAW', bendSteps: 3, technique: 'DRAW_BEND', tabLabel: "-3'''" });
    expect(mapMidiToHarmonicaHole(69, 'C')).toMatchObject({ hole: 3, breath: 'DRAW', bendSteps: 2, technique: 'DRAW_BEND', tabLabel: "-3''" });
    expect(mapMidiToHarmonicaHole(70, 'C')).toMatchObject({ hole: 3, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-3'" });
    expect(mapMidiToHarmonicaHole(73, 'C')).toMatchObject({ hole: 4, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-4'" });
    expect(mapMidiToHarmonicaHole(80, 'C')).toMatchObject({ hole: 6, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-6'" });

    const overblow = mapMidiToHarmonicaHole(75, 'C'); // Eb5
    expect(overblow.technique).toBe('OVERBLOW');
    expect(formatHarmonicaTechniqueBadge(overblow)).toBe('Overblow');
  });

  it('transposes across harmonica keys and folds out-of-range notes cleanly', () => {
    expect(mapMidiToHarmonicaHole(55, 'G').tabLabel).toBe('+1'); // G3
    expect(mapMidiToHarmonicaHole(62, 'G').tabLabel).toBe('+3'); // D4
    expect(mapMidiToHarmonicaHole(58, 'Bb').tabLabel).toBe('+1'); // Bb3
    expect(mapMidiToHarmonicaHole(62, 'Bb').tabLabel).toBe('+2'); // D4

    const lowFold = mapMidiToHarmonicaHole(48, 'C'); // C3 -> shifted up 1 oct to C4 (+1)
    expect(lowFold.isOutOfRange).toBe(true);
    expect(lowFold.octaveShift).toBe(1);
    expect(lowFold.tabLabel).toBe('+1');
    expect(formatHarmonicaTechniqueBadge(lowFold)).toContain('Out of range');

    expect(getHarmonicaHoleInfo(4, 'C')).toEqual({ blowNote: 'C5', drawNote: 'D5' });
  });

  it('extracts melody holes from harmonica, piano, and fretboard timelines', () => {
    const pianoEvents = extractHarmonicaEventsFromTimeline(
      {
        trackIndex: 0,
        category: 'PIANO',
        piano: {
          notes: [
            { startTick: 0, endTick: 480, midiNote: 60, hand: 'LEFT' },
            { startTick: 0, endTick: 480, midiNote: 72, hand: 'RIGHT' }, // picks highest C5 -> +4
          ],
        },
      },
      'C'
    );
    expect(pianoEvents).toHaveLength(1);
    expect(pianoEvents[0].mapped.tabLabel).toBe('+4');

    const harmEvents = extractHarmonicaEventsFromTimeline(
      {
        trackIndex: 0,
        category: 'HARMONICA',
        harmonica: { notes: [{ startTick: 0, endTick: 480, midiNote: 74 }] },
      },
      'C'
    );
    expect(harmEvents[0].mapped.tabLabel).toBe('-4');

    expect(classifyTrackCategory('Blues Harmonica', false, 0, 0, false)).toBe('HARMONICA');
    expect(classifyTrackCategory('Lead', false, 0, 22, false)).toBe('HARMONICA');
    expect(classifyTrackCategory('Orchestral Harp', false, 0, 46, false)).not.toBe('HARMONICA');
  });
});
