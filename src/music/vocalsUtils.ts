import {
  DEFAULT_BASS_5_TUNING,
  DEFAULT_BASS_TUNING,
  DEFAULT_GUITAR_TUNING,
  DEFAULT_UKULELE_HIGH_G_TUNING,
  DEFAULT_UKULELE_LOW_G_TUNING,
  DEFAULT_VIOLIN_TUNING,
} from '../engine/practiceModels';
import type { UkuleleTuningMode } from '../storage/db';
import type { TrackPlayAlongTimeline, VocalsNoteEvent } from './playAlongModels';

/**
 * Extracts a single-line melody stream suitable for Vocals pitch-line practice
 * from Vocals, Harmonica, Piano, or Fretboard track timelines.
 */
export function extractVocalMelodyNotes(
  timeline: TrackPlayAlongTimeline | undefined,
  ukuleleTuningMode: UkuleleTuningMode = 'HIGH_G'
): VocalsNoteEvent[] {
  if (!timeline) return [];

  const byTick = new Map<number, VocalsNoteEvent>();
  const pushHighest = (startTick: number, endTick: number, midiNote: number) => {
    const existing = byTick.get(startTick);
    if (!existing) {
      byTick.set(startTick, { startTick, endTick, midiNote });
    } else {
      if (midiNote > existing.midiNote) existing.midiNote = midiNote;
      if (endTick > existing.endTick) existing.endTick = endTick;
    }
  };

  if (timeline.vocals) {
    for (const n of timeline.vocals.notes) {
      pushHighest(n.startTick, n.endTick, n.midiNote);
    }
  } else if (timeline.harmonica) {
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
    } else if (timeline.category === 'VIOLIN' || timeline.category === 'MANDOLIN') {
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

  return Array.from(byTick.values()).sort((a, b) => a.startTick - b.startTick);
}

/**
 * Computes vertical MIDI pitch bounds for the vocal pitch-line graph with padding.
 */
export function computeVocalPitchRange(
  notes: ReadonlyArray<VocalsNoteEvent>
): { minMidi: number; maxMidi: number } {
  if (notes.length === 0) return { minMidi: 48, maxMidi: 72 };
  let minM = Infinity;
  let maxM = -Infinity;
  for (const n of notes) {
    if (n.midiNote < minM) minM = n.midiNote;
    if (n.midiNote > maxM) maxM = n.midiNote;
  }
  const paddedMin = Math.floor(minM) - 3;
  const paddedMax = Math.ceil(maxM) + 3;
  if (paddedMax - paddedMin < 14) {
    const mid = (paddedMin + paddedMax) * 0.5;
    return { minMidi: Math.floor(mid - 7), maxMidi: Math.ceil(mid + 7) };
  }
  return { minMidi: paddedMin, maxMidi: paddedMax };
}

export type VocalAccuracyBand = 'ON_PITCH' | 'CLOSE' | 'OFF';

/**
 * Classifies live voice pitch proximity to the target note (in semitones).
 */
export function classifyVocalAccuracy(
  detectedExactMidi: number,
  targetMidi: number
): VocalAccuracyBand {
  const diff = Math.abs(detectedExactMidi - targetMidi);
  if (diff <= 0.35) return 'ON_PITCH';
  if (diff <= 1.0) return 'CLOSE';
  return 'OFF';
}
