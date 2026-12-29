export type Finger = 0 | 1 | 2 | 3 | 4; // 0=Open, 1=Index, 2=Middle, 3=Ring, 4=Pinky

export const FINGER_LABELS: Record<Finger, string> = {
  0: 'Open',
  1: 'Index',
  2: 'Middle',
  3: 'Ring',
  4: 'Pinky',
};

export const FINGER_COLORS: Record<Finger, string> = {
  0: '#64748B',
  1: '#3B82F6',
  2: '#22C55E',
  3: '#F97316',
  4: '#A855F7',
};

export type NoteTechnique = 'NONE' | 'SLIDE' | 'HAMMER_ON' | 'PULL_OFF' | 'BEND';

export interface RawFretNote {
  stringNumber: number; // 1-based from lowest string (matches alphaTab)
  fret: number;
  explicitFinger?: Finger | null;
  technique?: NoteTechnique;
  techniqueTargetFret?: number | null;
  bendSemitones?: number;
}

export interface FretboardBeatInput {
  startTick: number;
  endTick: number;
  notes: RawFretNote[];
}

export interface SolvedFretNote {
  stringNumber: number;
  fret: number;
  finger: Finger;
  technique: NoteTechnique;
  techniqueTargetFret: number | null;
  bendSemitones: number;
}

export interface SolvedFretboardBeat {
  startTick: number;
  endTick: number;
  anchorFret: number;
  notes: SolvedFretNote[];
}

export interface FretboardTrackTimeline {
  stringCount: number;
  tuningLabels: string[];
  tuningMidiPitches: number[];
  capo: number;
  maxFret: number;
  beats: SolvedFretboardBeat[];
}

export type PianoHand = 'LEFT' | 'RIGHT';

export const PIANO_KEY_RANGES: Record<25 | 49 | 61 | 88, { minMidi: number; maxMidi: number; label: string }> = {
  25: { minMidi: 48, maxMidi: 72, label: '25' },
  49: { minMidi: 36, maxMidi: 84, label: '49' },
  61: { minMidi: 36, maxMidi: 96, label: '61' },
  88: { minMidi: 21, maxMidi: 108, label: '88' },
};

export interface PianoNoteEvent {
  startTick: number;
  endTick: number;
  midiNote: number;
  hand: PianoHand;
}

export interface PianoTrackTimeline {
  notes: PianoNoteEvent[];
}

export type DrumLane = 'KICK' | 'SNARE' | 'HI_HAT' | 'TOMS' | 'CRASHES';

export const ALL_DRUM_LANES: DrumLane[] = ['KICK', 'SNARE', 'HI_HAT', 'TOMS', 'CRASHES'];

export const DRUM_LANE_META: Record<DrumLane, { label: string; shortLabel: string; color: string }> = {
  KICK: { label: 'Kick', shortLabel: 'KICK', color: '#3B82F6' },
  SNARE: { label: 'Snare', shortLabel: 'SNARE', color: '#EF4444' },
  HI_HAT: { label: 'Hi-Hat', shortLabel: 'HH', color: '#F59E0B' },
  TOMS: { label: 'Toms', shortLabel: 'TOMS', color: '#10B981' },
  CRASHES: { label: 'Crashes', shortLabel: 'CYM', color: '#A855F7' },
};

export interface DrumHitEvent {
  startTick: number;
  endTick: number;
  lane: DrumLane;
  midiNote: number;
}

export interface DrumTrackTimeline {
  hits: DrumHitEvent[];
}

export type TrackCategory = 'GUITAR' | 'BASS' | 'PIANO' | 'DRUMS' | 'OTHER';

export interface TrackPlayAlongTimeline {
  trackIndex: number;
  category: TrackCategory;
  fretboard?: FretboardTrackTimeline;
  piano?: PianoTrackTimeline;
  drums?: DrumTrackTimeline;
}
