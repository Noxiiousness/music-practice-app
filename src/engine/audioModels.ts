import type { DrumLane } from '../music/playAlongModels';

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
