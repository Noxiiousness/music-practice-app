import type { DrumLane } from '../music/playAlongModels';
import type { HarmonicaKey } from '../storage/db';

export type AudioInputSource = 'MICROPHONE' | 'USB_MIDI';
export type AudioDetectionMode = 'PITCH' | 'DRUMS' | 'CHROMATIC_TUNER';

export interface DetectedNote {
  midiNote: number;
  frequency: number;
  confidence: number;
  timestampMs: number;
  centsOffset: number;
  source: AudioInputSource;
  drumLane?: DrumLane;
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

export function midiToFrequency(midiNote: number, referenceA4Hz: number = 440): number {
  return referenceA4Hz * Math.pow(2, (midiNote - 69) / 12);
}

export function frequencyToMidiAndCents(
  frequencyHz: number,
  referenceA4Hz: number = 440
): { midi: number; cents: number } {
  if (frequencyHz <= 0 || !Number.isFinite(frequencyHz)) {
    return { midi: 0, cents: 0 };
  }
  const exactMidi = 69 + 12 * Math.log2(frequencyHz / referenceA4Hz);
  const nearestMidi = Math.round(exactMidi);
  const cents = (exactMidi - nearestMidi) * 100;
  return { midi: nearestMidi, cents };
}

export type TunerInstrumentPreset =
  | 'CHROMATIC'
  | 'GUITAR'
  | 'BASS'
  | 'BASS_4'
  | 'BASS_5'
  | 'UKULELE_HIGH_G'
  | 'UKULELE_LOW_G'
  | 'VIOLIN'
  | 'MANDOLIN'
  | 'HARMONICA'
  | 'VOCALS';

export interface TunerStringTarget {
  stringNumber: number;
  label: string;
  midiNote: number;
  frequencyHz: number;
}

export const UKULELE_HIGH_G_STRINGS: TunerStringTarget[] = [
  { stringNumber: 4, label: 'G4', midiNote: 67, frequencyHz: 392.0 },
  { stringNumber: 3, label: 'C4', midiNote: 60, frequencyHz: 261.63 },
  { stringNumber: 2, label: 'E4', midiNote: 64, frequencyHz: 329.63 },
  { stringNumber: 1, label: 'A4', midiNote: 69, frequencyHz: 440.0 },
];

export const UKULELE_LOW_G_STRINGS: TunerStringTarget[] = [
  { stringNumber: 4, label: 'G3', midiNote: 55, frequencyHz: 196.0 },
  { stringNumber: 3, label: 'C4', midiNote: 60, frequencyHz: 261.63 },
  { stringNumber: 2, label: 'E4', midiNote: 64, frequencyHz: 329.63 },
  { stringNumber: 1, label: 'A4', midiNote: 69, frequencyHz: 440.0 },
];

export const GUITAR_STANDARD_STRINGS: TunerStringTarget[] = [
  { stringNumber: 6, label: 'E2', midiNote: 40, frequencyHz: 82.41 },
  { stringNumber: 5, label: 'A2', midiNote: 45, frequencyHz: 110.0 },
  { stringNumber: 4, label: 'D3', midiNote: 50, frequencyHz: 146.83 },
  { stringNumber: 3, label: 'G3', midiNote: 55, frequencyHz: 196.0 },
  { stringNumber: 2, label: 'B3', midiNote: 59, frequencyHz: 246.94 },
  { stringNumber: 1, label: 'E4', midiNote: 64, frequencyHz: 329.63 },
];

export const BASS_STANDARD_STRINGS: TunerStringTarget[] = [
  { stringNumber: 4, label: 'E1', midiNote: 28, frequencyHz: 41.2 },
  { stringNumber: 3, label: 'A1', midiNote: 33, frequencyHz: 55.0 },
  { stringNumber: 2, label: 'D2', midiNote: 38, frequencyHz: 73.42 },
  { stringNumber: 1, label: 'G2', midiNote: 43, frequencyHz: 98.0 },
];

export const BASS_4_STANDARD_STRINGS: TunerStringTarget[] = BASS_STANDARD_STRINGS;

export const BASS_5_STANDARD_STRINGS: TunerStringTarget[] = [
  { stringNumber: 5, label: 'B0', midiNote: 23, frequencyHz: 30.87 },
  { stringNumber: 4, label: 'E1', midiNote: 28, frequencyHz: 41.2 },
  { stringNumber: 3, label: 'A1', midiNote: 33, frequencyHz: 55.0 },
  { stringNumber: 2, label: 'D2', midiNote: 38, frequencyHz: 73.42 },
  { stringNumber: 1, label: 'G2', midiNote: 43, frequencyHz: 98.0 },
];

export const VIOLIN_STANDARD_STRINGS: TunerStringTarget[] = [
  { stringNumber: 4, label: 'G3', midiNote: 55, frequencyHz: 196.0 },
  { stringNumber: 3, label: 'D4', midiNote: 62, frequencyHz: 293.66 },
  { stringNumber: 2, label: 'A4', midiNote: 69, frequencyHz: 440.0 },
  { stringNumber: 1, label: 'E5', midiNote: 76, frequencyHz: 659.25 },
];

export const MANDOLIN_STANDARD_STRINGS: TunerStringTarget[] = VIOLIN_STANDARD_STRINGS;

const HARMONICA_KEY_ROOTS: Record<HarmonicaKey, number> = {
  G: 55, A: 57, Bb: 58, C: 60, D: 62, E: 64, F: 65,
};

export function buildHarmonicaTunerTargets(key: HarmonicaKey = 'C'): TunerStringTarget[] {
  const root = HARMONICA_KEY_ROOTS[key] ?? 60;
  const specs = [
    { id: 1, label: '+1', semitones: 0 },
    { id: 2, label: '+2', semitones: 4 },
    { id: 3, label: '+3', semitones: 7 },
    { id: 4, label: '+4', semitones: 12 },
    { id: 5, label: '-4', semitones: 14 },
    { id: 6, label: '+6', semitones: 19 },
  ];
  return specs.map((s) => {
    const midi = root + s.semitones;
    return {
      stringNumber: s.id,
      label: s.label,
      midiNote: midi,
      frequencyHz: Number(midiToFrequency(midi).toFixed(2)),
    };
  });
}

export function findNearestTargetString(
  frequencyHz: number,
  targets: ReadonlyArray<TunerStringTarget>,
  referenceA4Hz: number = 440
): { target: TunerStringTarget; centsOffset: number } | null {
  if (frequencyHz <= 0 || !Number.isFinite(frequencyHz) || targets.length === 0) {
    return null;
  }
  const scale = referenceA4Hz / 440;
  let bestTarget = targets[0];
  let bestCents = Infinity;

  for (const target of targets) {
    const targetHz = target.frequencyHz * scale;
    const cents = 1200 * Math.log2(frequencyHz / targetHz);
    if (Math.abs(cents) < Math.abs(bestCents)) {
      bestCents = cents;
      bestTarget = target;
    }
  }

  return { target: bestTarget, centsOffset: bestCents };
}
