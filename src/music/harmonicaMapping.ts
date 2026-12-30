import {
  DEFAULT_BASS_5_TUNING,
  DEFAULT_BASS_TUNING,
  DEFAULT_GUITAR_TUNING,
  DEFAULT_UKULELE_HIGH_G_TUNING,
  DEFAULT_UKULELE_LOW_G_TUNING,
  DEFAULT_VIOLIN_TUNING,
} from '../engine/practiceModels';
import type { HarmonicaKey, UkuleleTuningMode } from '../storage/db';
import type { HarmonicaNoteEvent, TrackPlayAlongTimeline } from './playAlongModels';

export const HARMONICA_KEYS: HarmonicaKey[] = ['C', 'G', 'A', 'D', 'E', 'F', 'Bb'];

/** Root (Hole +1 blow) MIDI pitch for standard 10-hole diatonic Richter harmonicas. */
export const HARMONICA_KEY_ROOT_MIDI: Record<HarmonicaKey, number> = {
  G: 55,  // G3
  A: 57,  // A3
  Bb: 58, // Bb3
  C: 60,  // C4
  D: 62,  // D4
  E: 64,  // E4
  F: 65,  // F4
};

export type HarmonicaBreath = 'BLOW' | 'DRAW';
export type HarmonicaTechnique = 'NATURAL' | 'DRAW_BEND' | 'BLOW_BEND' | 'OVERBLOW' | 'OVERDRAW';

export interface MappedHarmonicaNote {
  hole: number; // 1..10
  breath: HarmonicaBreath;
  bendSteps: number; // 0 natural, 1 = ', 2 = '', 3 = '''
  technique: HarmonicaTechnique;
  tabLabel: string;
  isOutOfRange: boolean;
  octaveShift: number;
  midiNote: number;
}

interface RichterEntry {
  hole: number;
  breath: HarmonicaBreath;
  bendSteps: number;
  technique: HarmonicaTechnique;
  tabLabel: string;
}

const PITCH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function noteLabelFromMidi(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${PITCH_NAMES[pc]}${oct}`;
}

/**
 * Unbent standard Richter semitone offsets above rootMidi for holes 1..10.
 */
export const RICHTER_BLOW_OFFSETS: readonly number[] = [0, 4, 7, 12, 16, 19, 24, 28, 31, 36];
export const RICHTER_DRAW_OFFSETS: readonly number[] = [2, 7, 11, 14, 17, 21, 23, 26, 29, 33];

/**
 * Full 37-semitone (0..36) chromatic map on a 10-hole diatonic Richter harmonica.
 * Prefers natural blow/draw notes, then standard bends, then overblows/overdraws.
 */
const RICHTER_SEMITONE_MAP: Record<number, RichterEntry> = {
  // Octave 1 (Holes 1–4)
  0:  { hole: 1, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+1' },
  1:  { hole: 1, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-1'" },
  2:  { hole: 1, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-1' },
  3:  { hole: 1, breath: 'BLOW', bendSteps: 0, technique: 'OVERBLOW',  tabLabel: '+1°' },
  4:  { hole: 2, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+2' },
  5:  { hole: 2, breath: 'DRAW', bendSteps: 2, technique: 'DRAW_BEND', tabLabel: "-2''" },
  6:  { hole: 2, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-2'" },
  7:  { hole: 3, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+3' },
  8:  { hole: 3, breath: 'DRAW', bendSteps: 3, technique: 'DRAW_BEND', tabLabel: "-3'''" },
  9:  { hole: 3, breath: 'DRAW', bendSteps: 2, technique: 'DRAW_BEND', tabLabel: "-3''" },
  10: { hole: 3, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-3'" },
  11: { hole: 3, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-3' },

  // Octave 2 (Holes 4–7)
  12: { hole: 4, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+4' },
  13: { hole: 4, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-4'" },
  14: { hole: 4, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-4' },
  15: { hole: 4, breath: 'BLOW', bendSteps: 0, technique: 'OVERBLOW',  tabLabel: '+4°' },
  16: { hole: 5, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+5' },
  17: { hole: 5, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-5' },
  18: { hole: 5, breath: 'BLOW', bendSteps: 0, technique: 'OVERBLOW',  tabLabel: '+5°' },
  19: { hole: 6, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+6' },
  20: { hole: 6, breath: 'DRAW', bendSteps: 1, technique: 'DRAW_BEND', tabLabel: "-6'" },
  21: { hole: 6, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-6' },
  22: { hole: 6, breath: 'BLOW', bendSteps: 0, technique: 'OVERBLOW',  tabLabel: '+6°' },
  23: { hole: 7, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-7' },

  // Octave 3 (Holes 7–10)
  24: { hole: 7, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+7' },
  25: { hole: 7, breath: 'DRAW', bendSteps: 0, technique: 'OVERDRAW',  tabLabel: '-7°' },
  26: { hole: 8, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-8' },
  27: { hole: 8, breath: 'BLOW', bendSteps: 1, technique: 'BLOW_BEND', tabLabel: "+8'" },
  28: { hole: 8, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+8' },
  29: { hole: 9, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '-9' },
  30: { hole: 9, breath: 'BLOW', bendSteps: 1, technique: 'BLOW_BEND', tabLabel: "+9'" },
  31: { hole: 9, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',   tabLabel: '+9' },
  32: { hole: 9, breath: 'DRAW', bendSteps: 0, technique: 'OVERDRAW',  tabLabel: '-9°' },
  33: { hole: 10, breath: 'DRAW', bendSteps: 0, technique: 'NATURAL',  tabLabel: '-10' },
  34: { hole: 10, breath: 'BLOW', bendSteps: 2, technique: 'BLOW_BEND', tabLabel: "+10''" },
  35: { hole: 10, breath: 'BLOW', bendSteps: 1, technique: 'BLOW_BEND', tabLabel: "+10'" },
  36: { hole: 10, breath: 'BLOW', bendSteps: 0, technique: 'NATURAL',  tabLabel: '+10' },
};

export function mapMidiToHarmonicaHole(
  midiNote: number,
  key: HarmonicaKey = 'C'
): MappedHarmonicaNote {
  const rootMidi = HARMONICA_KEY_ROOT_MIDI[key] ?? 60;
  let offset = Math.round(midiNote) - rootMidi;
  let octaveShift = 0;

  while (offset < 0) {
    offset += 12;
    octaveShift += 1;
  }
  while (offset > 36) {
    offset -= 12;
    octaveShift -= 1;
  }

  const entry = RICHTER_SEMITONE_MAP[offset] ?? RICHTER_SEMITONE_MAP[0];
  return {
    hole: entry.hole,
    breath: entry.breath,
    bendSteps: entry.bendSteps,
    technique: entry.technique,
    tabLabel: entry.tabLabel,
    isOutOfRange: octaveShift !== 0,
    octaveShift,
    midiNote: Math.round(midiNote),
  };
}

export function formatHarmonicaTechniqueBadge(
  mapped: MappedHarmonicaNote
): string | null {
  let techText: string | null = null;
  if (mapped.technique === 'DRAW_BEND') {
    techText = mapped.bendSteps === 1
      ? 'Draw Bend ½'
      : mapped.bendSteps === 2
        ? 'Draw Bend Full'
        : 'Draw Bend 1½';
  } else if (mapped.technique === 'BLOW_BEND') {
    techText = mapped.bendSteps === 1 ? 'Blow Bend ½' : 'Blow Bend Full';
  } else if (mapped.technique === 'OVERBLOW') {
    techText = 'Overblow';
  } else if (mapped.technique === 'OVERDRAW') {
    techText = 'Overdraw';
  }

  if (techText && mapped.isOutOfRange) {
    return `${techText} • Shifted`;
  }
  if (mapped.isOutOfRange) {
    return `Out of range (${mapped.octaveShift > 0 ? `+${mapped.octaveShift}` : mapped.octaveShift} oct)`;
  }
  return techText;
}

export function getHarmonicaHoleInfo(
  hole: number,
  key: HarmonicaKey = 'C'
): { blowNote: string; drawNote: string } {
  const idx = Math.max(0, Math.min(9, Math.round(hole) - 1));
  const root = HARMONICA_KEY_ROOT_MIDI[key] ?? 60;
  return {
    blowNote: noteLabelFromMidi(root + RICHTER_BLOW_OFFSETS[idx]),
    drawNote: noteLabelFromMidi(root + RICHTER_DRAW_OFFSETS[idx]),
  };
}

/**
 * Extracts a single-line melody stream from any track timeline (Harmonica, Piano, or Fretboard)
 * and maps every note to its standard 10-hole Richter hole & breath direction.
 */
export function extractHarmonicaEventsFromTimeline(
  timeline: TrackPlayAlongTimeline | undefined,
  key: HarmonicaKey = 'C',
  ukuleleTuningMode: UkuleleTuningMode = 'HIGH_G'
): Array<HarmonicaNoteEvent & { mapped: MappedHarmonicaNote }> {
  if (!timeline) return [];

  const byTick = new Map<number, HarmonicaNoteEvent>();
  const pushHighest = (startTick: number, endTick: number, midiNote: number) => {
    const existing = byTick.get(startTick);
    if (!existing) {
      byTick.set(startTick, { startTick, endTick, midiNote });
    } else {
      if (midiNote > existing.midiNote) existing.midiNote = midiNote;
      if (endTick > existing.endTick) existing.endTick = endTick;
    }
  };

  if (timeline.harmonica) {
    for (const n of timeline.harmonica.notes) {
      pushHighest(n.startTick, n.endTick, n.midiNote);
    }
  } else if (timeline.piano) {
    for (const n of timeline.piano.notes) {
      pushHighest(n.startTick, n.endTick, n.midiNote);
    }
  } else if (timeline.fretboard) {
    const fb = timeline.fretboard;
    let tunings: number[];
    if (fb.tuningMidiPitches.length > 0) {
      tunings = [...fb.tuningMidiPitches];
      if (timeline.category === 'UKULELE' && tunings.length === 4) {
        if (ukuleleTuningMode === 'LOW_G' && tunings[3] === 67) tunings[3] = 55;
        else if (ukuleleTuningMode === 'HIGH_G' && tunings[3] === 55) tunings[3] = 67;
      }
    } else if (timeline.category === 'UKULELE') {
      tunings = ukuleleTuningMode === 'LOW_G'
        ? [...DEFAULT_UKULELE_LOW_G_TUNING]
        : [...DEFAULT_UKULELE_HIGH_G_TUNING];
    } else if (timeline.category === 'VIOLIN') {
      tunings = [...DEFAULT_VIOLIN_TUNING];
    } else if (timeline.category === 'BASS') {
      tunings = fb.stringCount === 5 ? [...DEFAULT_BASS_5_TUNING] : [...DEFAULT_BASS_TUNING];
    } else {
      tunings = [...DEFAULT_GUITAR_TUNING];
    }

    for (const beat of fb.beats) {
      for (const n of beat.notes) {
        const idxFromHigh = Math.max(0, Math.min(tunings.length - 1, tunings.length - n.stringNumber));
        const midi = tunings[idxFromHigh] + fb.capo + n.fret;
        pushHighest(beat.startTick, beat.endTick, midi);
      }
    }
  }

  return Array.from(byTick.values())
    .sort((a, b) => a.startTick - b.startTick)
    .map((evt) => ({
      ...evt,
      mapped: mapMidiToHarmonicaHole(evt.midiNote, key),
    }));
}
