export type Finger = 0 | 1 | 2 | 3 | 4 | 5; // 0=Open, 1=Index, 2=Middle, 3=Ring, 4=Pinky, 5=Thumb

export const FINGER_LABELS: Record<Finger, string> = {
  0: 'Open',
  1: 'Index',
  2: 'Middle',
  3: 'Ring',
  4: 'Pinky',
  5: 'Thumb',
};

export const FINGER_COLORS: Record<Finger, string> = {
  0: '#64748B',
  1: '#3B82F6',
  2: '#22C55E',
  3: '#F97316',
  4: '#A855F7',
  5: '#14B8A6',
};

export const DEFAULT_ACTIVE_AMBER = '#f5a623';

export function formatFingerBadge(finger: Finger): string {
  if (finger === 5) return 'T';
  if (finger >= 1 && finger <= 4) return String(finger);
  return '';
}

export function resolveActiveNoteColor(finger: Finger, colorCodeFingers: boolean): string {
  if (!colorCodeFingers || finger === 0) return DEFAULT_ACTIVE_AMBER;
  return FINGER_COLORS[finger] ?? DEFAULT_ACTIVE_AMBER;
}

export type NoteTechnique = 'NONE' | 'SLIDE' | 'HAMMER_ON' | 'PULL_OFF' | 'BEND';

export interface PitchCurvePoint {
  offset: number; // 0..60 relative to beat/note duration
  value: number; // quarter-tones (2 = 1 semitone, 4 = full step)
}

export interface RawFretNote {
  stringNumber: number; // 1-based from lowest string (matches alphaTab)
  fret: number;
  explicitFinger?: Finger | null;
  technique?: NoteTechnique;
  techniqueTargetFret?: number | null;
  bendSemitones?: number;
  bendPoints?: PitchCurvePoint[];
}

export interface FretboardBeatInput {
  startTick: number;
  endTick: number;
  notes: RawFretNote[];
  whammyPoints?: PitchCurvePoint[];
}

export interface SolvedFretNote {
  stringNumber: number;
  fret: number;
  finger: Finger;
  technique: NoteTechnique;
  techniqueTargetFret: number | null;
  bendSemitones: number;
  bendPoints?: PitchCurvePoint[];
}

export interface SolvedFretboardBeat {
  startTick: number;
  endTick: number;
  anchorFret: number;
  notes: SolvedFretNote[];
  whammyPoints?: PitchCurvePoint[];
}

export interface FretboardTrackTimeline {
  stringCount: number;
  tuningLabels: string[];
  tuningMidiPitches: number[];
  capo: number;
  maxFret: number;
  isElectricGuitar: boolean;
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

export interface HarmonicaNoteEvent {
  startTick: number;
  endTick: number;
  midiNote: number;
}

export interface HarmonicaTrackTimeline {
  notes: HarmonicaNoteEvent[];
}

export interface VocalsNoteEvent {
  startTick: number;
  endTick: number;
  midiNote: number;
}

export interface VocalsTrackTimeline {
  notes: VocalsNoteEvent[];
}

export type TrackCategory =
  | 'GUITAR'
  | 'BASS'
  | 'UKULELE'
  | 'VIOLIN'
  | 'MANDOLIN'
  | 'HARMONICA'
  | 'VOCALS'
  | 'PIANO'
  | 'DRUMS'
  | 'OTHER';
export type FretboardInstrumentProfile = 'GUITAR' | 'BASS' | 'UKULELE' | 'VIOLIN' | 'MANDOLIN';

export interface TrackPlayAlongTimeline {
  trackIndex: number;
  category: TrackCategory;
  fretboard?: FretboardTrackTimeline;
  harmonica?: HarmonicaTrackTimeline;
  vocals?: VocalsTrackTimeline;
  piano?: PianoTrackTimeline;
  drums?: DrumTrackTimeline;
}
