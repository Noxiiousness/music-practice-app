import type { TrackCategory } from './playAlongModels';

const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function midiToNoteLetter(midi: number): string {
  const norm = ((Math.round(midi) % 12) + 12) % 12;
  return NOTE_NAMES_FLAT[norm];
}

// Named tunings stored low-to-high MIDI pitch signatures
const NAMED_GUITAR_TUNINGS: Record<string, string> = {
  '40,45,50,55,59,64': 'Standard',
  '38,45,50,55,59,64': 'Drop D',
  '39,44,49,54,58,63': 'Eb Standard',
  '38,43,48,53,57,62': 'D Standard',
  '37,42,47,52,56,61': 'C# Standard',
  '36,41,46,51,55,60': 'C Standard',
  '37,44,49,54,58,63': 'Drop C#',
  '36,43,48,53,57,62': 'Drop C',
  '35,42,47,52,56,61': 'Drop B',
  '38,45,50,55,57,62': 'DADGAD',
  '38,43,50,55,59,62': 'Open G',
  '38,45,50,54,57,62': 'Open D',
  '40,47,52,56,59,64': 'Open E',
  '36,43,48,55,60,64': 'Open C',
  '38,45,50,55,59,62': 'Double Drop D',
};

const NAMED_BASS_TUNINGS: Record<string, string> = {
  '28,33,38,43': 'Standard',
  '26,33,38,43': 'Drop D',
  '27,32,37,42': 'Eb Standard',
  '26,31,36,41': 'D Standard',
  '24,31,36,41': 'Drop C',
  '23,28,33,38,43': 'Standard',
  '21,28,33,38,43': 'Drop A',
  '22,27,32,37,42': 'Eb Standard',
  '23,28,33,38,43,48': 'Standard 6-Str',
};

const NAMED_UKULELE_TUNINGS: Record<string, string> = {
  '60,64,67,69': 'Standard', // sorted if needed
  '67,60,64,69': 'Standard', // G4-C4-E4-A4
  '55,60,64,69': 'Low-G',    // G3-C4-E4-A4
  '57,62,66,69': 'D Tuning', // A-D-F#-B
  '50,55,59,64': 'Baritone', // D-G-B-E
};

const NAMED_FOUR_FIFTHS_TUNINGS: Record<string, string> = {
  '55,62,69,76': 'Standard', // G3-D4-A4-E5
  '53,60,67,74': 'F Standard',
};

/**
 * Returns a concise amber header badge string when the active track uses
 * a non-standard tuning and/or a capo offset (e.g. "Drop D • Capo 2", "Eb Standard", "Capo 3").
 * Returns null when the track is in Standard Tuning with no capo.
 */
export function detectTuningAndCapoBadge(params: {
  category: TrackCategory;
  tuningMidiPitches?: ReadonlyArray<number>;
  capo?: number;
}): string | null {
  const { category, tuningMidiPitches, capo = 0 } = params;
  const isFretted =
    category === 'GUITAR' ||
    category === 'BASS' ||
    category === 'UKULELE' ||
    category === 'VIOLIN' ||
    category === 'MANDOLIN';

  if (!isFretted) return null;

  let nonStandardLabel: string | null = null;
  if (tuningMidiPitches && tuningMidiPitches.length >= 4) {
    // alphaTab stores tunings high-to-low -> reverse to low-to-high for lookup
    const lowToHigh = [...tuningMidiPitches].reverse().map((m) => Math.round(m));
    const sig = lowToHigh.join(',');

    let match: string | undefined;
    if (category === 'BASS') match = NAMED_BASS_TUNINGS[sig];
    else if (category === 'UKULELE') {
      // alphaTab High-G tuning is [69,64,60,67] -> reversed is [67,60,64,69]
      match = NAMED_UKULELE_TUNINGS[sig];
    } else if (category === 'VIOLIN' || category === 'MANDOLIN') {
      match = NAMED_FOUR_FIFTHS_TUNINGS[sig];
    } else {
      match = NAMED_GUITAR_TUNINGS[sig];
    }

    if (!match) {
      nonStandardLabel = lowToHigh.map(midiToNoteLetter).join(' ');
    } else if (match !== 'Standard' && !(category === 'UKULELE' && match === 'Low-G')) {
      nonStandardLabel = match;
    }
  }

  const parts: string[] = [];
  if (nonStandardLabel) parts.push(nonStandardLabel);
  if (capo > 0) parts.push(`Capo ${capo}`);

  return parts.length > 0 ? parts.join(' • ') : null;
}
