import { describe, expect, it } from 'vitest';
import { MANDOLIN_STANDARD_STRINGS } from '../engine/audioModels';
import { getPitchFrequencyRange } from '../engine/PitchDetector';
import { buildExpectedBeatTargets } from '../engine/practiceModels';
import {
  FRETTED_INSTRUMENT_PROFILES,
  getProfileInlayDots,
  resolveFrettedProfileId,
} from '../music/frettedProfiles';
import { classifyTrackCategory } from '../music/playAlongExtractor';
import { detectTuningAndCapoBadge } from '../music/tuningDetector';
import {
  classifyVocalAccuracy,
  computeVocalPitchRange,
  extractVocalMelodyNotes,
} from '../music/vocalsUtils';
import { isSupportedTabFilename } from '../storage/folderImport';

describe('Mandolin profile & double courses', () => {
  it('defines 4-course fretted Mandolin with G3-D4-A4-E5 tuning and expected inlays', () => {
    const mandolin = FRETTED_INSTRUMENT_PROFILES.MANDOLIN_4;
    expect(mandolin.doubleCourse).toBe(true);
    expect(mandolin.isFretless).toBe(false);
    expect(mandolin.stringCount).toBe(4);
    expect(mandolin.tuningMidiPitches).toEqual([55, 62, 69, 76]);
    expect(mandolin.stringLabels).toEqual(['E', 'A', 'D', 'G']);
    expect(resolveFrettedProfileId('MANDOLIN')).toBe('MANDOLIN_4');
    expect(getProfileInlayDots(3, mandolin)).toEqual([0]);
    expect(getProfileInlayDots(5, mandolin)).toEqual([0]);
    expect(getProfileInlayDots(7, mandolin)).toEqual([0]);
    expect(getProfileInlayDots(10, mandolin)).toEqual([0]);
    expect(getProfileInlayDots(12, mandolin)).toEqual([-0.22, 0.22]);
    expect(getProfileInlayDots(15, mandolin)).toEqual([0]);
    expect(MANDOLIN_STANDARD_STRINGS.map((s) => s.label)).toEqual(['G3', 'D4', 'A4', 'E5']);
  });
});

describe('Unified auto-detection & file extensions', () => {
  it('supports .gp6/.gp7/.gp8 files alongside existing formats', () => {
    for (const f of ['song.gp', 'song.gp3', 'song.gp6', 'song.gp7', 'song.gp8', 'song.gpx', 'song.musicxml', 'song.mxl', 'song.mid']) {
      expect(isSupportedTabFilename(f)).toBe(true);
    }
  });

  it('auto-detects all 9 instrument classes cleanly by priority', () => {
    expect(classifyTrackCategory('Kit', true, 9, 0, false)).toBe('DRUMS');
    expect(classifyTrackCategory('Bass', false, 0, 33, true, [43, 38, 33, 28])).toBe('BASS');
    expect(classifyTrackCategory('Track', false, 0, 24, true, [69, 64, 60, 67])).toBe('UKULELE');
    expect(classifyTrackCategory('Mandolin Lead', false, 0, 24, true, [76, 69, 62, 55])).toBe('MANDOLIN');
    expect(classifyTrackCategory('Fiddle', false, 0, 40, false, [76, 69, 62, 55])).toBe('VIOLIN');
    expect(classifyTrackCategory('Blues Harp', false, 0, 22, false)).toBe('HARMONICA');
    expect(classifyTrackCategory('Orchestral Harp', false, 0, 46, false)).not.toBe('HARMONICA');
    expect(classifyTrackCategory('Lead Vocals', false, 0, 52, false)).toBe('VOCALS');
    expect(classifyTrackCategory('Main Melody', false, 0, 0, false)).toBe('VOCALS');
    expect(classifyTrackCategory('Track', false, 0, 0, false)).toBe('PIANO');
    expect(classifyTrackCategory('Unknown', false, 0, 25, true)).toBe('GUITAR');
  });
});

describe('detectTuningAndCapoBadge', () => {
  it('returns null for standard tuning with no capo', () => {
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [64, 59, 55, 50, 45, 40], capo: 0 })).toBeNull();
    expect(detectTuningAndCapoBadge({ category: 'BASS', tuningMidiPitches: [43, 38, 33, 28], capo: 0 })).toBeNull();
    expect(detectTuningAndCapoBadge({ category: 'UKULELE', tuningMidiPitches: [69, 64, 60, 67], capo: 0 })).toBeNull();
    expect(detectTuningAndCapoBadge({ category: 'VIOLIN', tuningMidiPitches: [76, 69, 62, 55], capo: 0 })).toBeNull();
    expect(detectTuningAndCapoBadge({ category: 'PIANO', capo: 2 })).toBeNull();
  });

  it('formats named alternate tunings, capo offsets, and custom tunings cleanly', () => {
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [64, 59, 55, 50, 45, 38], capo: 2 })).toBe('Drop D • Capo 2');
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [63, 58, 54, 49, 44, 39], capo: 0 })).toBe('Eb Standard');
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [62, 57, 55, 50, 45, 38], capo: 0 })).toBe('DADGAD');
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [62, 59, 55, 50, 43, 38], capo: 0 })).toBe('Open G');
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [64, 59, 55, 50, 45, 40], capo: 3 })).toBe('Capo 3');
    expect(detectTuningAndCapoBadge({ category: 'GUITAR', tuningMidiPitches: [64, 60, 55, 50, 45, 38], capo: 0 })).toBe('D A D G C E');
  });
});

describe('Vocals pitch-line helpers & scoring', () => {
  it('extracts melody notes, frames pitch range, classifies accuracy, and builds beat targets', () => {
    const timeline = {
      trackIndex: 0,
      category: 'VOCALS' as const,
      vocals: {
        notes: [
          { startTick: 0, endTick: 480, midiNote: 60 },
          { startTick: 480, endTick: 960, midiNote: 64 },
          { startTick: 960, endTick: 1440, midiNote: 67 },
        ],
      },
    };
    const notes = extractVocalMelodyNotes(timeline);
    expect(notes).toHaveLength(3);

    const range = computeVocalPitchRange(notes);
    expect(range.minMidi).toBeLessThanOrEqual(57);
    expect(range.maxMidi).toBeGreaterThanOrEqual(70);

    expect(classifyVocalAccuracy(60.15, 60)).toBe('ON_PITCH');
    expect(classifyVocalAccuracy(60.6, 60)).toBe('CLOSE');
    expect(classifyVocalAccuracy(62.0, 60)).toBe('OFF');

    const vocalRange = getPitchFrequencyRange('VOCALS');
    expect(vocalRange.minFreqHz).toBeLessThan(100);
    expect(vocalRange.maxFreqHz).toBeGreaterThan(1000);

    const targets = buildExpectedBeatTargets(timeline, [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: 1920 }]);
    expect(targets.map((t) => t.expectedMidis)).toEqual([[60], [64], [67]]);
  });
});
