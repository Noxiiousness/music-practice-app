import type { UkuleleTuningMode } from '../storage/db';
import type { FretboardInstrumentProfile, TrackCategory } from './playAlongModels';
import {
  BASS_4_NECK_DIMENSIONS,
  BASS_5_NECK_DIMENSIONS,
  GUITAR_NECK_DIMENSIONS,
  MANDOLIN_NECK_DIMENSIONS,
  UKULELE_NECK_DIMENSIONS,
  VIOLIN_NECK_DIMENSIONS,
  type NeckDimensions,
} from './threeNeckMath';

export type FrettedInstrumentProfileId =
  | 'GUITAR_6'
  | 'BASS_4'
  | 'BASS_5'
  | 'UKULELE_4'
  | 'VIOLIN_4'
  | 'MANDOLIN_4';
export type HeadstockStyle = 'guitar' | 'bass' | 'ukulele' | 'violin' | 'mandolin';

export interface FrettedStringGauge {
  radius: number;
  wound: boolean;
  colorHex?: number;
  metalness?: number;
  roughness?: number;
}

export interface FrettedInstrumentProfile {
  id: FrettedInstrumentProfileId;
  label: string;
  category: FretboardInstrumentProfile;
  stringCount: number;
  /** Open-string MIDI pitches ordered low to high. */
  tuningMidiPitches: number[];
  /** Display labels ordered top to bottom for the horizontal tab strip. */
  stringLabels: string[];
  fretCount: number;
  /** Standard fret marker positions (double-dot frets are also listed in doubleInlayFrets). */
  inlayFrets: number[];
  doubleInlayFrets: number[];
  /** Fretless instruments omit metal fret wires and pearl inlay dots. */
  isFretless?: boolean;
  /** Paired double-course strings (e.g. Mandolin). */
  doubleCourse?: boolean;
  /** Optional beginner tape stop positions (in semitones) on fretless instruments. */
  fingerTapePositions?: number[];
  /** Visual string gauges ordered top to bottom (sIdx = 0 .. stringCount - 1). */
  stringGauges: FrettedStringGauge[];
  headstockStyle: HeadstockStyle;
  neckDimensions: NeckDimensions;
}

export const FRETTED_INSTRUMENT_PROFILES: Record<FrettedInstrumentProfileId, FrettedInstrumentProfile> = {
  GUITAR_6: {
    id: 'GUITAR_6',
    label: 'Guitar (6-String)',
    category: 'GUITAR',
    stringCount: 6,
    tuningMidiPitches: [40, 45, 50, 55, 59, 64], // E2-A2-D3-G3-B3-E4
    stringLabels: ['e', 'B', 'G', 'D', 'A', 'E'],
    fretCount: 22,
    inlayFrets: [3, 5, 7, 9, 12, 15, 17, 19, 21],
    doubleInlayFrets: [12, 24],
    stringGauges: [
      { radius: 0.011, wound: false },
      { radius: 0.015, wound: false },
      { radius: 0.019, wound: false },
      { radius: 0.024, wound: true },
      { radius: 0.028, wound: true },
      { radius: 0.032, wound: true },
    ],
    headstockStyle: 'guitar',
    neckDimensions: GUITAR_NECK_DIMENSIONS,
  },
  BASS_4: {
    id: 'BASS_4',
    label: 'Bass (4-String)',
    category: 'BASS',
    stringCount: 4,
    tuningMidiPitches: [28, 33, 38, 43], // E1-A1-D2-G2
    stringLabels: ['G', 'D', 'A', 'E'],
    fretCount: 22,
    inlayFrets: [3, 5, 7, 9, 12, 15, 17, 19, 21],
    doubleInlayFrets: [12, 24],
    stringGauges: [
      { radius: 0.022, wound: true, colorHex: 0xd0d6de, metalness: 0.9, roughness: 0.28 },
      { radius: 0.029, wound: true, colorHex: 0xc9cfd8, metalness: 0.9, roughness: 0.3 },
      { radius: 0.036, wound: true, colorHex: 0xc2c8d2, metalness: 0.9, roughness: 0.32 },
      { radius: 0.044, wound: true, colorHex: 0xbac0ca, metalness: 0.9, roughness: 0.34 },
    ],
    headstockStyle: 'bass',
    neckDimensions: BASS_4_NECK_DIMENSIONS,
  },
  BASS_5: {
    id: 'BASS_5',
    label: 'Bass (5-String)',
    category: 'BASS',
    stringCount: 5,
    tuningMidiPitches: [23, 28, 33, 38, 43], // B0-E1-A1-D2-G2
    stringLabels: ['G', 'D', 'A', 'E', 'B'],
    fretCount: 22,
    inlayFrets: [3, 5, 7, 9, 12, 15, 17, 19, 21],
    doubleInlayFrets: [12, 24],
    stringGauges: [
      { radius: 0.021, wound: true, colorHex: 0xd0d6de, metalness: 0.9, roughness: 0.28 },
      { radius: 0.028, wound: true, colorHex: 0xc9cfd8, metalness: 0.9, roughness: 0.3 },
      { radius: 0.035, wound: true, colorHex: 0xc2c8d2, metalness: 0.9, roughness: 0.32 },
      { radius: 0.043, wound: true, colorHex: 0xbac0ca, metalness: 0.9, roughness: 0.34 },
      { radius: 0.052, wound: true, colorHex: 0xb2b8c2, metalness: 0.9, roughness: 0.36 },
    ],
    headstockStyle: 'bass',
    neckDimensions: BASS_5_NECK_DIMENSIONS,
  },
  UKULELE_4: {
    id: 'UKULELE_4',
    label: 'Ukulele (4-String)',
    category: 'UKULELE',
    stringCount: 4,
    tuningMidiPitches: [67, 60, 64, 69], // G4-C4-E4-A4
    stringLabels: ['A', 'E', 'C', 'G'],
    fretCount: 15,
    inlayFrets: [5, 7, 10, 12, 15],
    doubleInlayFrets: [12],
    stringGauges: [
      { radius: 0.013, wound: false, colorHex: 0xf1f5f9, metalness: 0.12, roughness: 0.34 },
      { radius: 0.0165, wound: false, colorHex: 0xedf2f7, metalness: 0.12, roughness: 0.34 },
      { radius: 0.0215, wound: false, colorHex: 0xe5e7eb, metalness: 0.14, roughness: 0.36 },
      { radius: 0.0145, wound: false, colorHex: 0xf1f5f9, metalness: 0.12, roughness: 0.34 },
    ],
    headstockStyle: 'ukulele',
    neckDimensions: UKULELE_NECK_DIMENSIONS,
  },
  VIOLIN_4: {
    id: 'VIOLIN_4',
    label: 'Violin (4-String)',
    category: 'VIOLIN',
    stringCount: 4,
    tuningMidiPitches: [55, 62, 69, 76], // G3-D4-A4-E5
    stringLabels: ['E', 'A', 'D', 'G'],
    fretCount: 19,
    inlayFrets: [],
    doubleInlayFrets: [],
    isFretless: true,
    fingerTapePositions: [2, 4, 5, 7],
    stringGauges: [
      { radius: 0.011, wound: false, colorHex: 0xf1f5f9, metalness: 0.92, roughness: 0.2 },
      { radius: 0.0145, wound: false, colorHex: 0xe6ecf2, metalness: 0.9, roughness: 0.22 },
      { radius: 0.019, wound: true, colorHex: 0xd9e0e8, metalness: 0.88, roughness: 0.25 },
      { radius: 0.0245, wound: true, colorHex: 0xcbd3dc, metalness: 0.86, roughness: 0.28 },
    ],
    headstockStyle: 'violin',
    neckDimensions: VIOLIN_NECK_DIMENSIONS,
  },
  MANDOLIN_4: {
    id: 'MANDOLIN_4',
    label: 'Mandolin (4-Course)',
    category: 'MANDOLIN',
    stringCount: 4,
    doubleCourse: true,
    tuningMidiPitches: [55, 62, 69, 76], // G3-D4-A4-E5
    stringLabels: ['E', 'A', 'D', 'G'],
    fretCount: 20,
    inlayFrets: [3, 5, 7, 10, 12, 15],
    doubleInlayFrets: [12],
    isFretless: false,
    stringGauges: [
      { radius: 0.0095, wound: false, colorHex: 0xf1f5f9, metalness: 0.92, roughness: 0.2 },
      { radius: 0.0125, wound: false, colorHex: 0xe6ecf2, metalness: 0.9, roughness: 0.22 },
      { radius: 0.0165, wound: true, colorHex: 0xd9a760, metalness: 0.85, roughness: 0.26 },
      { radius: 0.0215, wound: true, colorHex: 0xcf9b52, metalness: 0.84, roughness: 0.28 },
    ],
    headstockStyle: 'mandolin',
    neckDimensions: MANDOLIN_NECK_DIMENSIONS,
  },
};

export function getFrettedProfile(id: FrettedInstrumentProfileId): FrettedInstrumentProfile {
  return FRETTED_INSTRUMENT_PROFILES[id];
}

export function resolveFrettedProfileId(
  category: TrackCategory,
  trackStringCount?: number,
  preferredBassStrings: 4 | 5 = 4
): FrettedInstrumentProfileId {
  if (category === 'MANDOLIN') return 'MANDOLIN_4';
  if (category === 'VIOLIN') return 'VIOLIN_4';
  if (category === 'UKULELE') return 'UKULELE_4';
  if (category === 'BASS') {
    if (trackStringCount === 5) return 'BASS_5';
    if (trackStringCount === 4) return 'BASS_4';
    return preferredBassStrings === 5 ? 'BASS_5' : 'BASS_4';
  }
  return 'GUITAR_6';
}

export function getProfileInlayDots(
  fret: number,
  profile: FrettedInstrumentProfile
): number[] {
  if (profile.isFretless) return [];
  if (profile.doubleInlayFrets.includes(fret)) return [-0.22, 0.22];
  if (profile.inlayFrets.includes(fret)) return [0];
  return [];
}

/**
 * Converts a profile's low-to-high MIDI tuning into alphaTab's high-to-low string order.
 * Re-entrant ukulele keeps string 4 (G4/G3) at the bottom index (index 3).
 */
export function getProfileTuningHighToLow(
  profile: FrettedInstrumentProfile,
  ukuleleTuningMode: UkuleleTuningMode = 'HIGH_G'
): number[] {
  if (profile.id === 'UKULELE_4') {
    return ukuleleTuningMode === 'LOW_G' ? [69, 64, 60, 55] : [69, 64, 60, 67];
  }
  return [...profile.tuningMidiPitches].reverse();
}
