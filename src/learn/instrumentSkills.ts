import {
  FRETTED_INSTRUMENT_PROFILES,
  getFrettedProfile,
  resolveFrettedProfileId,
} from '../music/frettedProfiles';
import { HARMONICA_KEY_ROOT_MIDI, RICHTER_BLOW_OFFSETS, RICHTER_DRAW_OFFSETS } from '../music/harmonicaMapping';
import { DEFAULT_TICKS_PER_BEAT } from '../music/playbackClock';
import { midiNoteName } from '../music/playAlongExtractor';
import type {
  DrumHitEvent,
  DrumLane,
  Finger,
  SolvedFretboardBeat,
  SolvedFretNote,
  TrackPlayAlongTimeline,
} from '../music/playAlongModels';
import type {
  BassStringCount,
  DrillItemStatRecord,
  HarmonicaKey,
  InstrumentType,
  UkuleleTuningMode,
} from '../storage/db';
import {
  generateSpacedRepetitionRound,
  type LearnQuestion,
  type LearnVisual,
} from './learnCurriculum';
import { SpacedRepetitionEngine } from './learnEngines';

export type InstrumentSkillInteraction =
  | 'PITCH_OR_TAP'
  | 'TIMING_PULSE'
  | 'DRUM_PAD_OR_MIC'
  | 'VOCAL_HOLD';

export interface InstrumentSkillDrillDef {
  id: string;
  instrument: InstrumentType;
  title: string;
  subtitle: string;
  badge: string;
  interaction: InstrumentSkillInteraction;
}

export interface InstrumentSkillQuestionMeta {
  drillId: string;
  instrument: InstrumentType;
  interaction: InstrumentSkillInteraction;
  timeline: TrackPlayAlongTimeline;
  bpm: number;
  targetMidis: number[];
  acceptPitchClassOnly?: boolean;
  targetDrumLane?: DrumLane;
  holdDurationMs?: number;
  holdToleranceCents?: number;
  showStaffVisual?: Extract<LearnVisual, { type: 'STAFF' }>;
}

export interface InstrumentSkillBuildOptions {
  bassStringCount: BassStringCount;
  ukuleleTuningMode: UkuleleTuningMode;
  harmonicaKey: HarmonicaKey;
  count?: number;
}

export const INSTRUMENT_SKILL_ORDER: InstrumentType[] = [
  'GUITAR',
  'BASS',
  'UKULELE',
  'PIANO',
  'DRUMS',
  'VIOLIN',
  'MANDOLIN',
  'HARMONICA',
  'VOCALS',
];

export const INSTRUMENT_LABELS: Record<InstrumentType, string> = {
  GUITAR: 'Guitar',
  BASS: 'Bass',
  UKULELE: 'Ukulele',
  VIOLIN: 'Violin',
  MANDOLIN: 'Mandolin',
  PIANO: 'Piano',
  DRUMS: 'Drums',
  HARMONICA: 'Harmonica',
  VOCALS: 'Vocals',
};

const DRILL_DEFS: Record<InstrumentType, InstrumentSkillDrillDef[]> = {
  GUITAR: [
    {
      id: 'guitar_open_chords',
      instrument: 'GUITAR',
      title: 'Open Chord Builder',
      subtitle: 'C, G, D, Em, Am, E & A shapes',
      badge: 'Chords',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'guitar_fretboard_finder',
      instrument: 'GUITAR',
      title: 'Fretboard Note Finder',
      subtitle: 'Locate target notes on the neck',
      badge: 'Notes',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'guitar_single_string_run',
      instrument: 'GUITAR',
      title: 'Single-String Run',
      subtitle: '3-note scale runs along one string',
      badge: 'Runs',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  BASS: [
    {
      id: 'bass_root_fifth_octave',
      instrument: 'BASS',
      title: 'Root–Fifth–Octave Pattern',
      subtitle: 'Classic bass groove intervals',
      badge: 'Pattern',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'bass_low_string_finder',
      instrument: 'BASS',
      title: 'Low-String Note Finder',
      subtitle: 'Anchor frets on Low E / Low B',
      badge: 'Notes',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'bass_kick_lock',
      instrument: 'BASS',
      title: 'Kick-Lock Timing Drill',
      subtitle: 'Lock bass attacks to the beat',
      badge: 'Timing',
      interaction: 'TIMING_PULSE',
    },
  ],
  UKULELE: [
    {
      id: 'uke_core_chords',
      instrument: 'UKULELE',
      title: 'Core Chord Shapes',
      subtitle: 'C, Am, F, G & G7 voicings',
      badge: 'Chords',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'uke_strum_timing',
      instrument: 'UKULELE',
      title: 'Strum Timing Check',
      subtitle: 'Steady down-up groove pulse',
      badge: 'Timing',
      interaction: 'TIMING_PULSE',
    },
    {
      id: 'uke_melody_echo',
      instrument: 'UKULELE',
      title: 'Single-Note Melody Echo',
      subtitle: 'Hear & echo short G–C–E–A lines',
      badge: 'Echo',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  PIANO: [
    {
      id: 'piano_triads_inversions',
      instrument: 'PIANO',
      title: 'Triad & Inversion Drill',
      subtitle: 'Major/Minor root, 1st & 2nd inv.',
      badge: 'Chords',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'piano_landmark_speed',
      instrument: 'PIANO',
      title: 'Landmark Note-to-Key',
      subtitle: 'Fast staff-to-key identification',
      badge: 'Speed',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'piano_split_hand',
      instrument: 'PIANO',
      title: 'Left/Right Hand Split',
      subtitle: 'LH root + RH treble harmony',
      badge: 'Hands',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  DRUMS: [
    {
      id: 'drums_rock_beat',
      instrument: 'DRUMS',
      title: 'Basic Rock Beat Builder',
      subtitle: 'Kick, Snare & Hi-Hat placement',
      badge: 'Groove',
      interaction: 'DRUM_PAD_OR_MIC',
    },
    {
      id: 'drums_timing_window',
      instrument: 'DRUMS',
      title: 'Timing Window Pad Check',
      subtitle: 'Hit Kick/Snare/Hi-Hat on grid',
      badge: 'Timing',
      interaction: 'TIMING_PULSE',
    },
    {
      id: 'drums_short_fill',
      instrument: 'DRUMS',
      title: 'Short Fill Echo',
      subtitle: 'Snare → Toms → Crash patterns',
      badge: 'Fills',
      interaction: 'DRUM_PAD_OR_MIC',
    },
  ],
  VIOLIN: [
    {
      id: 'violin_first_pos_pitch',
      instrument: 'VIOLIN',
      title: '1st-Position Finger-Stop',
      subtitle: 'Match stops with tape guide toggle',
      badge: 'Pitch',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'violin_open_strings',
      instrument: 'VIOLIN',
      title: 'Open-String Accuracy',
      subtitle: 'G3, D4, A4 & E5 tuning check',
      badge: 'Open',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'violin_treble_to_string',
      instrument: 'VIOLIN',
      title: 'Treble-to-String Finder',
      subtitle: 'Map staff notes to string & finger',
      badge: 'Read',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  MANDOLIN: [
    {
      id: 'mandolin_first_pos_pitch',
      instrument: 'MANDOLIN',
      title: '1st-Position Finger-Stop',
      subtitle: 'G–D–A–E 4-course fingering check',
      badge: 'Pitch',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'mandolin_open_strings',
      instrument: 'MANDOLIN',
      title: 'Open-String Accuracy',
      subtitle: 'G3, D4, A4 & E5 double-course pitch',
      badge: 'Open',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'mandolin_treble_to_string',
      instrument: 'MANDOLIN',
      title: 'Treble-to-String Finder',
      subtitle: 'Map staff notes to course & fret',
      badge: 'Read',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  HARMONICA: [
    {
      id: 'harmonica_single_hole',
      instrument: 'HARMONICA',
      title: 'Clean Single-Hole Isolation',
      subtitle: 'Target Blow (+) / Draw (−) holes',
      badge: 'Holes',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'harmonica_breath_reflex',
      instrument: 'HARMONICA',
      title: 'Breath Direction Reflex',
      subtitle: 'Quick Blow ↑ vs Draw ↓ calls',
      badge: 'Reflex',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'harmonica_blues_riff',
      instrument: 'HARMONICA',
      title: '3-Note Blues Riff Echo',
      subtitle: 'Play classic 3-note harp licks',
      badge: 'Riffs',
      interaction: 'PITCH_OR_TAP',
    },
  ],
  VOCALS: [
    {
      id: 'vocals_sustained_hold',
      instrument: 'VOCALS',
      title: 'Sustained Pitch Hold',
      subtitle: 'Hold ±15 cents steady for 2.0s',
      badge: 'Hold',
      interaction: 'VOCAL_HOLD',
    },
    {
      id: 'vocals_interval_echo',
      instrument: 'VOCALS',
      title: 'Interval Echo',
      subtitle: 'Root → 3rd, 5th & Octave jumps',
      badge: 'Echo',
      interaction: 'PITCH_OR_TAP',
    },
    {
      id: 'vocals_target_slide',
      instrument: 'VOCALS',
      title: 'Target Note Slide',
      subtitle: 'Glide smoothly onto target pitch',
      badge: 'Slide',
      interaction: 'PITCH_OR_TAP',
    },
  ],
};

export function getInstrumentSkillDrills(instrument: InstrumentType): InstrumentSkillDrillDef[] {
  return DRILL_DEFS[instrument];
}

export function findInstrumentSkillDrill(drillId: string): InstrumentSkillDrillDef | undefined {
  for (const inst of INSTRUMENT_SKILL_ORDER) {
    const found = DRILL_DEFS[inst].find((d) => d.id === drillId);
    if (found) return found;
  }
  return undefined;
}

function shuffle<T>(items: T[]): T[] {
  return [...items].sort(() => Math.random() - 0.5);
}

function pickOptions(pool: string[], correct: string, maxOptions = 4): string[] {
  const distractors = shuffle(pool.filter((x) => x !== correct)).slice(0, maxOptions - 1);
  return shuffle([correct, ...distractors]);
}

function makeSolvedNote(stringNumber: number, fret: number, finger: Finger): SolvedFretNote {
  return {
    stringNumber,
    fret,
    finger,
    technique: 'NONE',
    techniqueTargetFret: null,
    bendSemitones: 0,
  };
}

function makeFrettedTimeline(
  category: 'GUITAR' | 'BASS' | 'UKULELE' | 'VIOLIN' | 'MANDOLIN',
  tuningMidiPitches: number[],
  tuningLabels: string[],
  maxFret: number,
  beats: Array<{ beatStart: number; beatLen: number; notes: SolvedFretNote[] }>
): TrackPlayAlongTimeline {
  const tpb = DEFAULT_TICKS_PER_BEAT;
  const solvedBeats: SolvedFretboardBeat[] = beats.map((b) => {
    const fretted = b.notes.filter((n) => n.fret > 0).map((n) => n.fret);
    const anchorFret = fretted.length > 0 ? Math.min(...fretted) : 1;
    return {
      startTick: Math.round(b.beatStart * tpb),
      endTick: Math.round((b.beatStart + b.beatLen) * tpb),
      anchorFret,
      notes: b.notes,
    };
  });
  return {
    trackIndex: 0,
    category,
    fretboard: {
      stringCount: tuningMidiPitches.length,
      tuningLabels,
      tuningMidiPitches,
      capo: 0,
      maxFret,
      isElectricGuitar: category === 'GUITAR',
      beats: solvedBeats,
    },
  };
}

function makePianoTimeline(
  notes: Array<{ beatStart: number; beatLen: number; midiNote: number; hand: 'LEFT' | 'RIGHT' }>
): TrackPlayAlongTimeline {
  const tpb = DEFAULT_TICKS_PER_BEAT;
  return {
    trackIndex: 0,
    category: 'PIANO',
    piano: {
      notes: notes.map((n) => ({
        startTick: Math.round(n.beatStart * tpb),
        endTick: Math.round((n.beatStart + n.beatLen) * tpb),
        midiNote: n.midiNote,
        hand: n.hand,
      })),
    },
  };
}

function makeDrumTimeline(
  hits: Array<{ beatStart: number; lane: DrumLane; midiNote?: number }>
): TrackPlayAlongTimeline {
  const tpb = DEFAULT_TICKS_PER_BEAT;
  const laneMidi: Record<DrumLane, number> = {
    KICK: 36,
    SNARE: 38,
    HI_HAT: 42,
    TOMS: 48,
    CRASHES: 49,
  };
  const drumHits: DrumHitEvent[] = hits.map((h) => ({
    startTick: Math.round(h.beatStart * tpb),
    endTick: Math.round((h.beatStart + 0.45) * tpb),
    lane: h.lane,
    midiNote: h.midiNote ?? laneMidi[h.lane],
  }));
  return {
    trackIndex: 0,
    category: 'DRUMS',
    drums: { hits: drumHits },
  };
}

function makeHarmonicaTimeline(
  notes: Array<{ beatStart: number; beatLen: number; midiNote: number }>
): TrackPlayAlongTimeline {
  const tpb = DEFAULT_TICKS_PER_BEAT;
  return {
    trackIndex: 0,
    category: 'HARMONICA',
    harmonica: {
      notes: notes.map((n) => ({
        startTick: Math.round(n.beatStart * tpb),
        endTick: Math.round((n.beatStart + n.beatLen) * tpb),
        midiNote: n.midiNote,
      })),
    },
  };
}

function makeVocalsTimeline(
  notes: Array<{ beatStart: number; beatLen: number; midiNote: number }>
): TrackPlayAlongTimeline {
  const tpb = DEFAULT_TICKS_PER_BEAT;
  return {
    trackIndex: 0,
    category: 'VOCALS',
    vocals: {
      notes: notes.map((n) => ({
        startTick: Math.round(n.beatStart * tpb),
        endTick: Math.round((n.beatStart + n.beatLen) * tpb),
        midiNote: n.midiNote,
      })),
    },
  };
}

function fingerForFret(fret: number): Finger {
  if (fret <= 0) return 0;
  if (fret <= 2) return 1;
  if (fret === 3 || fret === 4) return 2;
  if (fret === 5 || fret === 6) return 3;
  return 4;
}

function buildGuitarDrill(drillId: string): LearnQuestion[] {
  const profile = FRETTED_INSTRUMENT_PROFILES.GUITAR_6;
  const openLabels = [...profile.stringLabels].reverse();

  if (drillId === 'guitar_open_chords') {
    const chords: Array<{ name: string; rootMidi: number; isMajor: boolean; shape: Array<[number, number, Finger]> }> = [
      { name: 'C Major', rootMidi: 48, isMajor: true, shape: [[2, 3, 3], [3, 2, 2], [4, 0, 0], [5, 1, 1], [6, 0, 0]] },
      { name: 'G Major', rootMidi: 43, isMajor: true, shape: [[1, 3, 2], [2, 2, 1], [3, 0, 0], [4, 0, 0], [5, 0, 0], [6, 3, 3]] },
      { name: 'D Major', rootMidi: 50, isMajor: true, shape: [[3, 0, 0], [4, 2, 1], [5, 3, 3], [6, 2, 2]] },
      { name: 'Em', rootMidi: 40, isMajor: false, shape: [[1, 0, 0], [2, 2, 2], [3, 2, 3], [4, 0, 0], [5, 0, 0], [6, 0, 0]] },
      { name: 'Am', rootMidi: 45, isMajor: false, shape: [[2, 0, 0], [3, 2, 2], [4, 2, 3], [5, 1, 1], [6, 0, 0]] },
      { name: 'E Major', rootMidi: 40, isMajor: true, shape: [[1, 0, 0], [2, 2, 2], [3, 2, 3], [4, 1, 1], [5, 0, 0], [6, 0, 0]] },
      { name: 'A Major', rootMidi: 45, isMajor: true, shape: [[2, 0, 0], [3, 2, 1], [4, 2, 2], [5, 2, 3], [6, 0, 0]] },
    ];
    const pool = chords.map((c) => c.name);
    return chords.map((c) => {
      const notes = c.shape.map(([str, fret, f]) => makeSolvedNote(str, fret, f));
      return {
        itemId: `isk_gtr_chord_${c.name.replace(/\s+/g, '_').toLowerCase()}`,
        moduleId: 'INSTRUMENT_SKILL',
        itemLabel: c.name,
        prompt: 'Identify this open guitar chord shape',
        visual: { type: 'INSTRUMENT_SKILL', instrument: 'GUITAR', subtitle: 'Open Chord', badge: c.isMajor ? 'Major' : 'Minor' },
        options: pickOptions(pool, c.name),
        correctAnswer: c.name,
        targetMidi: c.rootMidi,
        instrumentSkill: {
          drillId,
          instrument: 'GUITAR',
          interaction: 'PITCH_OR_TAP',
          timeline: makeFrettedTimeline('GUITAR', profile.tuningMidiPitches, openLabels, 15, [
            { beatStart: 0, beatLen: 2, notes },
          ]),
          bpm: 78,
          targetMidis: c.shape.map(([str, fret]) => profile.tuningMidiPitches[str - 1] + fret),
          acceptPitchClassOnly: true,
        },
        explainerTitle: `${c.name} Open Shape`,
        explainerBody: `Lowest root is ${midiNoteName(c.rootMidi)}. Keep curved fingers clear of open strings.`,
        audioDemo: { type: 'CHORD', rootMidi: c.rootMidi, isMajor: c.isMajor },
      };
    });
  }

  if (drillId === 'guitar_fretboard_finder') {
    const spots: Array<[number, number, string, Finger]> = [
      [1, 3, 'G', 3], [1, 5, 'A', 4], [1, 1, 'F', 1],
      [2, 2, 'B', 2], [2, 3, 'C', 3], [2, 5, 'D', 4],
      [3, 2, 'E', 2], [3, 3, 'F', 3], [4, 2, 'A', 2],
    ];
    const pool = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    return spots.map(([str, fret, note, finger]) => {
      const midi = profile.tuningMidiPitches[str - 1] + fret;
      return {
        itemId: `isk_gtr_fret_s${str}_f${fret}`,
        moduleId: 'INSTRUMENT_SKILL',
        itemLabel: `${note} (Str ${7 - str}, F${fret})`,
        prompt: `What note sits on String ${7 - str}, Fret ${fret}?`,
        visual: { type: 'INSTRUMENT_SKILL', instrument: 'GUITAR', subtitle: 'Fretboard Note', badge: `Fret ${fret}` },
        options: pickOptions(pool, note),
        correctAnswer: note,
        targetMidi: midi,
        instrumentSkill: {
          drillId,
          instrument: 'GUITAR',
          interaction: 'PITCH_OR_TAP',
          timeline: makeFrettedTimeline('GUITAR', profile.tuningMidiPitches, openLabels, 12, [
            { beatStart: 0, beatLen: 2, notes: [makeSolvedNote(str, fret, finger)] },
          ]),
          bpm: 84,
          targetMidis: [midi],
          acceptPitchClassOnly: true,
        },
        explainerTitle: `${note} at Fret ${fret}`,
        explainerBody: `String ${7 - str} (${openLabels[str - 1]}) + ${fret} semitones = ${midiNoteName(midi)}.`,
        audioDemo: { type: 'PITCH', midi },
      };
    });
  }

  // guitar_single_string_run
  const runs: Array<{ id: string; label: string; str: number; frets: [number, number, number] }> = [
    { id: 'e_maj', label: '0–2–4 (E–F♯–G♯)', str: 1, frets: [0, 2, 4] },
    { id: 'a_nat', label: '0–2–3 (A–B–C)', str: 2, frets: [0, 2, 3] },
    { id: 'd_run', label: '0–2–4 (D–E–F♯)', str: 3, frets: [0, 2, 4] },
    { id: 'g_min', label: '0–2–3 (G–A–B♭)', str: 4, frets: [0, 2, 3] },
    { id: 'b_run', label: '0–1–3 (B–C–D)', str: 5, frets: [0, 1, 3] },
    { id: 'he_run', label: '0–1–3 (E–F–G)', str: 6, frets: [0, 1, 3] },
  ];
  const pool = runs.map((r) => r.label);
  return runs.map((r) => {
    const midis = r.frets.map((f) => profile.tuningMidiPitches[r.str - 1] + f);
    return {
      itemId: `isk_gtr_run_${r.id}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: r.label,
      prompt: `Identify this 3-note run on the ${openLabels[r.str - 1]} string`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'GUITAR', subtitle: 'Single-String Run', badge: `${openLabels[r.str - 1]} str` },
      options: pickOptions(pool, r.label),
      correctAnswer: r.label,
      targetMidi: midis[2],
      instrumentSkill: {
        drillId,
        instrument: 'GUITAR',
        interaction: 'PITCH_OR_TAP',
        timeline: makeFrettedTimeline('GUITAR', profile.tuningMidiPitches, openLabels, 12,
          r.frets.map((f, i) => ({ beatStart: i * 0.75, beatLen: 0.7, notes: [makeSolvedNote(r.str, f, fingerForFret(f))] }))
        ),
        bpm: 92,
        targetMidis: midis,
        acceptPitchClassOnly: true,
      },
      explainerTitle: `${openLabels[r.str - 1]} String: ${r.label}`,
      explainerBody: 'Shift smoothly along the single string using one finger per fret.',
      audioDemo: { type: 'MELODY', midis },
    };
  });
}

function buildBassDrill(drillId: string, bassStringCount: BassStringCount): LearnQuestion[] {
  const profileId = resolveFrettedProfileId('BASS', bassStringCount, bassStringCount);
  const profile = getFrettedProfile(profileId);
  const openLabels = [...profile.stringLabels].reverse();
  const lowIdx = bassStringCount === 5 ? 1 : 0; // E1 string index (0-based) -> stringNumber = lowIdx + 1

  if (drillId === 'bass_root_fifth_octave') {
    const patterns: Array<{ label: string; rootFret: number; strNum: number; rootName: string }> = [
      { label: 'G → D → G (Fret 3)', rootFret: 3, strNum: lowIdx + 1, rootName: 'G' },
      { label: 'A → E → A (Fret 5)', rootFret: 5, strNum: lowIdx + 1, rootName: 'A' },
      { label: 'C → G → C (Fret 3)', rootFret: 3, strNum: lowIdx + 2, rootName: 'C' },
      { label: 'D → A → D (Fret 5)', rootFret: 5, strNum: lowIdx + 2, rootName: 'D' },
      { label: 'F → C → F (Fret 1)', rootFret: 1, strNum: lowIdx + 1, rootName: 'F' },
    ];
    if (bassStringCount === 5) {
      patterns.push({ label: 'C# → G# → C# (Low B F2)', rootFret: 2, strNum: 1, rootName: 'C#' });
    }
    const pool = patterns.map((p) => p.label);
    return patterns.map((p) => {
      const rootMidi = profile.tuningMidiPitches[p.strNum - 1] + p.rootFret;
      const midis = [rootMidi, rootMidi + 7, rootMidi + 12];
      return {
        itemId: `isk_bass_rfo_${bassStringCount}_${p.rootName.toLowerCase()}`,
        moduleId: 'INSTRUMENT_SKILL',
        itemLabel: p.label,
        prompt: `Spot the Root–Fifth–Octave pattern (${bassStringCount}-str)`,
        visual: { type: 'INSTRUMENT_SKILL', instrument: 'BASS', subtitle: 'Root–5th–Octave', badge: `${bassStringCount}-Str` },
        options: pickOptions(pool, p.label),
        correctAnswer: p.label,
        targetMidi: rootMidi,
        instrumentSkill: {
          drillId,
          instrument: 'BASS',
          interaction: 'PITCH_OR_TAP',
          timeline: makeFrettedTimeline('BASS', profile.tuningMidiPitches, openLabels, 12, [
            { beatStart: 0, beatLen: 0.7, notes: [makeSolvedNote(p.strNum, p.rootFret, 1)] },
            { beatStart: 0.75, beatLen: 0.7, notes: [makeSolvedNote(p.strNum + 1, p.rootFret + 2, 3)] },
            { beatStart: 1.5, beatLen: 0.8, notes: [makeSolvedNote(p.strNum + 2, p.rootFret + 2, 4)] },
          ]),
          bpm: 90,
          targetMidis: midis,
          acceptPitchClassOnly: true,
        },
        explainerTitle: `${p.rootName} Root–5th–Octave`,
        explainerBody: 'From any root, move +1 string and +2 frets for the 5th, and +2 strings and +2 frets for the octave.',
        audioDemo: { type: 'MELODY', midis: midis.map((m) => m + 12) },
      };
    });
  }

  if (drillId === 'bass_low_string_finder') {
    const spots: Array<[number, number, string]> = bassStringCount === 5
      ? [[1, 1, 'C'], [1, 3, 'D'], [1, 5, 'E'], [2, 1, 'F'], [2, 3, 'G'], [2, 5, 'A']]
      : [[1, 1, 'F'], [1, 3, 'G'], [1, 5, 'A'], [1, 7, 'B'], [1, 8, 'C'], [2, 3, 'C']];
    const pool = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    return spots.map(([str, fret, note]) => {
      const midi = profile.tuningMidiPitches[str - 1] + fret;
      return {
        itemId: `isk_bass_low_${bassStringCount}_s${str}_f${fret}`,
        moduleId: 'INSTRUMENT_SKILL',
        itemLabel: `${note} (${openLabels[str - 1]} F${fret})`,
        prompt: `Name the note on ${openLabels[str - 1]} string, Fret ${fret}`,
        visual: { type: 'INSTRUMENT_SKILL', instrument: 'BASS', subtitle: 'Low-String Note', badge: `${openLabels[str - 1]} F${fret}` },
        options: pickOptions(pool, note),
        correctAnswer: note,
        targetMidi: midi,
        instrumentSkill: {
          drillId,
          instrument: 'BASS',
          interaction: 'PITCH_OR_TAP',
          timeline: makeFrettedTimeline('BASS', profile.tuningMidiPitches, openLabels, 12, [
            { beatStart: 0, beatLen: 2, notes: [makeSolvedNote(str, fret, fingerForFret(fret))] },
          ]),
          bpm: 84,
          targetMidis: [midi],
          acceptPitchClassOnly: true,
        },
        explainerTitle: `${note} on ${openLabels[str - 1]} Fret ${fret}`,
        explainerBody: `Open ${openLabels[str - 1]} + ${fret} semitones = ${midiNoteName(midi)}.`,
        audioDemo: { type: 'PITCH', midi: midi + 12 },
      };
    });
  }

  // bass_kick_lock
  const tempos = [75, 85, 95, 105, 112, 120];
  return tempos.map((bpm) => {
    const rootMidi = profile.tuningMidiPitches[lowIdx];
    return {
      itemId: `isk_bass_lock_${bpm}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: `Kick-Lock ${bpm} BPM`,
      prompt: `Lock your low ${openLabels[lowIdx]} note right on the kick pulse (${bpm} BPM)`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'BASS', subtitle: 'Kick-Lock Timing', badge: `${bpm} BPM` },
      options: ['Hit On Beat'],
      correctAnswer: 'Hit On Beat',
      targetMidi: rootMidi,
      instrumentSkill: {
        drillId,
        instrument: 'BASS',
        interaction: 'TIMING_PULSE',
        timeline: makeFrettedTimeline('BASS', profile.tuningMidiPitches, openLabels, 10, [
          { beatStart: 0, beatLen: 0.9, notes: [makeSolvedNote(lowIdx + 1, 0, 0)] },
          { beatStart: 1, beatLen: 0.9, notes: [makeSolvedNote(lowIdx + 1, 0, 0)] },
          { beatStart: 2, beatLen: 0.9, notes: [makeSolvedNote(lowIdx + 1, 3, 2)] },
          { beatStart: 3, beatLen: 0.9, notes: [makeSolvedNote(lowIdx + 1, 0, 0)] },
        ]),
        bpm,
        targetMidis: [rootMidi, rootMidi + 3],
        acceptPitchClassOnly: true,
      },
      explainerTitle: `Timing Lock @ ${bpm} BPM`,
      explainerBody: 'Pluck or tap within ±160ms of the pulse dot to stay locked with the kick drum.',
      audioDemo: { type: 'RHYTHM', beats: [1, 1, 1, 1], isRest: false },
    };
  });
}

function buildUkuleleDrill(drillId: string, tuningMode: UkuleleTuningMode): LearnQuestion[] {
  const baseProfile = FRETTED_INSTRUMENT_PROFILES.UKULELE_4;
  const tuning = tuningMode === 'LOW_G' ? [55, 60, 64, 69] : [...baseProfile.tuningMidiPitches];
  const openLabels = ['G', 'C', 'E', 'A'];

  if (drillId === 'uke_core_chords') {
    const chords: Array<{ name: string; rootMidi: number; isMajor: boolean; shape: Array<[number, number, Finger]> }> = [
      { name: 'C Major', rootMidi: 60, isMajor: true, shape: [[1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 3, 3]] },
      { name: 'Am', rootMidi: 57, isMajor: false, shape: [[1, 2, 2], [2, 0, 0], [3, 0, 0], [4, 0, 0]] },
      { name: 'F Major', rootMidi: 53, isMajor: true, shape: [[1, 2, 2], [2, 0, 0], [3, 1, 1], [4, 0, 0]] },
      { name: 'G Major', rootMidi: 55, isMajor: true, shape: [[1, 0, 0], [2, 2, 1], [3, 3, 3], [4, 2, 2]] },
      { name: 'G7', rootMidi: 55, isMajor: true, shape: [[1, 0, 0], [2, 2, 2], [3, 1, 1], [4, 2, 3]] },
    ];
    const pool = chords.map((c) => c.name);
    return chords.map((c) => ({
      itemId: `isk_uke_chord_${c.name.replace(/\s+/g, '_').toLowerCase()}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: c.name,
      prompt: 'Identify this core Ukulele chord shape',
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'UKULELE', subtitle: 'Core Chord', badge: tuningMode === 'LOW_G' ? 'Low-G' : 'High-G' },
      options: pickOptions(pool, c.name),
      correctAnswer: c.name,
      targetMidi: c.rootMidi,
      instrumentSkill: {
        drillId,
        instrument: 'UKULELE',
        interaction: 'PITCH_OR_TAP',
        timeline: makeFrettedTimeline('UKULELE', tuning, openLabels, 12, [
          { beatStart: 0, beatLen: 2, notes: c.shape.map(([str, fret, f]) => makeSolvedNote(str, fret, f)) },
        ]),
        bpm: 86,
        targetMidis: c.shape.map(([str, fret]) => tuning[str - 1] + fret),
        acceptPitchClassOnly: true,
      },
      explainerTitle: `Ukulele ${c.name}`,
      explainerBody: `Played across G–C–E–A strings. Keep your thumb relaxed behind the neck.`,
      audioDemo: { type: 'CHORD', rootMidi: c.rootMidi, isMajor: c.isMajor },
    }));
  }

  if (drillId === 'uke_strum_timing') {
    const patterns = [
      { id: 'down4', label: 'D – D – D – D (Quarter Pulse)', bpm: 92 },
      { id: 'island', label: 'D – D – U – U – D (Island)', bpm: 98 },
      { id: 'backbeat', label: 'D – DU – D – DU (Pop)', bpm: 104 },
      { id: 'waltz', label: 'D – D – D (3/4 Waltz)', bpm: 88 },
    ];
    return patterns.map((p) => ({
      itemId: `isk_uke_strum_${p.id}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: p.label,
      prompt: `Strum or tap on beat with ${p.label}`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'UKULELE', subtitle: 'Strum Timing', badge: `${p.bpm} BPM` },
      options: ['Hit On Beat'],
      correctAnswer: 'Hit On Beat',
      targetMidi: 60,
      instrumentSkill: {
        drillId,
        instrument: 'UKULELE',
        interaction: 'TIMING_PULSE',
        timeline: makeFrettedTimeline('UKULELE', tuning, openLabels, 12, [
          { beatStart: 0, beatLen: 0.9, notes: [makeSolvedNote(4, 3, 3)] },
          { beatStart: 1, beatLen: 0.9, notes: [makeSolvedNote(4, 3, 3)] },
          { beatStart: 2, beatLen: 0.9, notes: [makeSolvedNote(4, 3, 3)] },
          { beatStart: 3, beatLen: 0.9, notes: [makeSolvedNote(4, 3, 3)] },
        ]),
        bpm: p.bpm,
        targetMidis: [60, 64, 67, 72],
        acceptPitchClassOnly: true,
      },
      explainerTitle: p.label,
      explainerBody: 'Keep a loose wrist motion and let your right hand act like a steady pendulum.',
      audioDemo: { type: 'RHYTHM', beats: [1, 1, 0.5, 0.5, 1], isRest: false },
    }));
  }

  // uke_melody_echo
  const melodies: Array<{ id: string; label: string; spots: Array<[number, number]> }> = [
    { id: 'cde', label: 'C – D – E (Up)', spots: [[2, 0], [2, 2], [3, 0]] },
    { id: 'efg', label: 'E – F – G (Step)', spots: [[3, 0], [3, 1], [3, 3]] },
    { id: 'gab', label: 'G – A – B (Climb)', spots: [[3, 3], [4, 0], [4, 2]] },
    { id: 'agc', label: 'A – G – C (Down)', spots: [[4, 0], [3, 3], [2, 0]] },
    { id: 'cea', label: 'C – E – A (Arp)', spots: [[2, 0], [3, 0], [4, 0]] },
  ];
  const pool = melodies.map((m) => m.label);
  return melodies.map((m) => {
    const midis = m.spots.map(([str, fret]) => tuning[str - 1] + fret);
    return {
      itemId: `isk_uke_echo_${m.id}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: m.label,
      prompt: 'Echo this short Ukulele melody',
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'UKULELE', subtitle: 'Melody Echo', badge: '3 notes' },
      options: pickOptions(pool, m.label),
      correctAnswer: m.label,
      targetMidi: midis[0],
      instrumentSkill: {
        drillId,
        instrument: 'UKULELE',
        interaction: 'PITCH_OR_TAP',
        timeline: makeFrettedTimeline('UKULELE', tuning, openLabels, 12,
          m.spots.map(([str, fret], i) => ({ beatStart: i * 0.75, beatLen: 0.7, notes: [makeSolvedNote(str, fret, fingerForFret(fret))] }))
        ),
        bpm: 92,
        targetMidis: midis,
        acceptPitchClassOnly: true,
      },
      explainerTitle: `Melody: ${m.label}`,
      explainerBody: `Notes: ${midis.map((n) => midiNoteName(n)).join(' → ')}.`,
      audioDemo: { type: 'MELODY', midis },
    };
  });
}

function buildPianoDrill(drillId: string): LearnQuestion[] {
  if (drillId === 'piano_triads_inversions') {
    const triads: Array<{ label: string; midis: number[]; rootMidi: number; isMajor: boolean }> = [
      { label: 'C Major (Root)', midis: [60, 64, 67], rootMidi: 60, isMajor: true },
      { label: 'C Major (1st Inv.)', midis: [64, 67, 72], rootMidi: 60, isMajor: true },
      { label: 'C Major (2nd Inv.)', midis: [67, 72, 76], rootMidi: 60, isMajor: true },
      { label: 'Am (Root)', midis: [57, 60, 64], rootMidi: 57, isMajor: false },
      { label: 'F Major (Root)', midis: [53, 57, 60], rootMidi: 53, isMajor: true },
      { label: 'G Major (1st Inv.)', midis: [59, 62, 67], rootMidi: 55, isMajor: true },
    ];
    const pool = triads.map((t) => t.label);
    return triads.map((t) => ({
      itemId: `isk_piano_triad_${t.label.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: t.label,
      prompt: 'Identify the highlighted triad / inversion',
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'PIANO', subtitle: 'Triads & Inversions', badge: t.isMajor ? 'Major' : 'Minor' },
      options: pickOptions(pool, t.label),
      correctAnswer: t.label,
      targetMidi: t.midis[0],
      instrumentSkill: {
        drillId,
        instrument: 'PIANO',
        interaction: 'PITCH_OR_TAP',
        timeline: makePianoTimeline(t.midis.map((m) => ({ beatStart: 0, beatLen: 2, midiNote: m, hand: 'RIGHT' }))),
        bpm: 80,
        targetMidis: t.midis,
      },
      explainerTitle: t.label,
      explainerBody: `Keys: ${t.midis.map((m) => midiNoteName(m)).join(' – ')}.`,
      audioDemo: { type: 'CHORD', rootMidi: t.rootMidi, isMajor: t.isMajor },
    }));
  }

  if (drillId === 'piano_landmark_speed') {
    const marks: Array<{ note: string; midi: number; clef: 'TREBLE' | 'BASS'; step: number; label: string }> = [
      { note: 'C4', midi: 60, clef: 'TREBLE', step: 0, label: 'Middle C' },
      { note: 'G4', midi: 67, clef: 'TREBLE', step: 4, label: 'Treble G' },
      { note: 'C5', midi: 72, clef: 'TREBLE', step: 7, label: 'Treble C5' },
      { note: 'F3', midi: 53, clef: 'BASS', step: -4, label: 'Bass F3' },
      { note: 'C3', midi: 48, clef: 'BASS', step: -7, label: 'Bass C3' },
    ];
    const pool = marks.map((m) => m.note);
    return marks.map((m) => ({
      itemId: `isk_piano_mark_${m.note}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: m.label,
      prompt: 'Match the staff landmark to the piano key',
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'PIANO', subtitle: 'Landmark Speed', badge: m.clef },
      options: pickOptions(pool, m.note),
      correctAnswer: m.note,
      targetMidi: m.midi,
      instrumentSkill: {
        drillId,
        instrument: 'PIANO',
        interaction: 'PITCH_OR_TAP',
        showStaffVisual: { type: 'STAFF', clef: m.clef, stepFromC4: m.step, landmarkStep: m.step, landmarkLabel: m.label },
        timeline: makePianoTimeline([{ beatStart: 0, beatLen: 2, midiNote: m.midi, hand: m.clef === 'TREBLE' ? 'RIGHT' : 'LEFT' }]),
        bpm: 96,
        targetMidis: [m.midi],
      },
      explainerTitle: `${m.label} (${m.note})`,
      explainerBody: `Anchor note ${m.note} helps you sight-read neighboring lines and spaces instantly.`,
      audioDemo: { type: 'PITCH', midi: m.midi },
    }));
  }

  // piano_split_hand
  const splits: Array<{ label: string; lh: number; rh: number[] }> = [
    { label: 'LH C3 + RH C–E–G', lh: 48, rh: [60, 64, 67] },
    { label: 'LH G2 + RH B–D–G', lh: 43, rh: [59, 62, 67] },
    { label: 'LH F2 + RH A–C–F', lh: 41, rh: [57, 60, 65] },
    { label: 'LH A2 + RH C–E–A', lh: 45, rh: [60, 64, 69] },
  ];
  const pool = splits.map((s) => s.label);
  return splits.map((s) => ({
    itemId: `isk_piano_split_${s.lh}`,
    moduleId: 'INSTRUMENT_SKILL',
    itemLabel: s.label,
    prompt: 'Identify the Left-Hand root & Right-Hand harmony',
    visual: { type: 'INSTRUMENT_SKILL', instrument: 'PIANO', subtitle: 'Split Hand', badge: 'LH + RH' },
    options: pickOptions(pool, s.label),
    correctAnswer: s.label,
    targetMidi: s.lh,
    instrumentSkill: {
      drillId,
      instrument: 'PIANO',
      interaction: 'PITCH_OR_TAP',
      timeline: makePianoTimeline([
        { beatStart: 0, beatLen: 2, midiNote: s.lh, hand: 'LEFT' },
        ...s.rh.map((m) => ({ beatStart: 0.5, beatLen: 1.5, midiNote: m, hand: 'RIGHT' as const })),
      ]),
      bpm: 80,
      targetMidis: [s.lh, ...s.rh],
    },
    explainerTitle: s.label,
    explainerBody: `Play ${midiNoteName(s.lh)} in your left hand while holding ${s.rh.map((m) => midiNoteName(m)).join('–')} in your right.`,
    audioDemo: { type: 'CHORD', rootMidi: s.rh[0], isMajor: true },
  }));
}

function buildDrumsDrill(drillId: string): LearnQuestion[] {
  if (drillId === 'drums_rock_beat') {
    const prompts: Array<{ id: string; prompt: string; lane: DrumLane; hits: Array<{ beatStart: number; lane: DrumLane }> }> = [
      { id: 'kick_1', prompt: 'Rock Beat: Hit Kick on Beat 1', lane: 'KICK', hits: [{ beatStart: 0, lane: 'KICK' }, { beatStart: 0, lane: 'HI_HAT' }] },
      { id: 'snare_2', prompt: 'Rock Beat: Hit Snare on Beat 2', lane: 'SNARE', hits: [{ beatStart: 1, lane: 'SNARE' }, { beatStart: 1, lane: 'HI_HAT' }] },
      { id: 'kick_3', prompt: 'Rock Beat: Hit Kick on Beat 3', lane: 'KICK', hits: [{ beatStart: 2, lane: 'KICK' }, { beatStart: 2, lane: 'HI_HAT' }] },
      { id: 'snare_4', prompt: 'Rock Beat: Hit Snare on Beat 4', lane: 'SNARE', hits: [{ beatStart: 3, lane: 'SNARE' }, { beatStart: 3, lane: 'HI_HAT' }] },
      { id: 'hh_8th', prompt: 'Rock Beat: Keep steady Hi-Hat', lane: 'HI_HAT', hits: [{ beatStart: 0.5, lane: 'HI_HAT' }, { beatStart: 1.5, lane: 'HI_HAT' }] },
    ];
    return prompts.map((p) => ({
      itemId: `isk_drum_rock_${p.id}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: p.lane,
      prompt: p.prompt,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'DRUMS', subtitle: 'Rock Beat', badge: p.lane },
      options: ['KICK', 'SNARE', 'HI_HAT', 'TOMS'],
      correctAnswer: p.lane,
      instrumentSkill: {
        drillId,
        instrument: 'DRUMS',
        interaction: 'DRUM_PAD_OR_MIC',
        targetDrumLane: p.lane,
        timeline: makeDrumTimeline([
          { beatStart: 0, lane: 'KICK' },
          { beatStart: 0, lane: 'HI_HAT' },
          { beatStart: 1, lane: 'SNARE' },
          { beatStart: 1, lane: 'HI_HAT' },
          { beatStart: 2, lane: 'KICK' },
          { beatStart: 2, lane: 'HI_HAT' },
          { beatStart: 3, lane: 'SNARE' },
          { beatStart: 3, lane: 'HI_HAT' },
        ]),
        bpm: 96,
        targetMidis: [],
      },
      explainerTitle: `Rock Backbeat — ${p.lane}`,
      explainerBody: 'In 4/4 rock, Kick lands on 1 & 3, Snare snaps on 2 & 4, and Hi-Hat keeps steady eighth notes.',
      audioDemo: { type: 'RHYTHM', beats: [1, 1, 1, 1], isRest: false },
    }));
  }

  if (drillId === 'drums_timing_window') {
    const items: Array<{ bpm: number; lane: DrumLane }> = [
      { bpm: 84, lane: 'KICK' },
      { bpm: 92, lane: 'SNARE' },
      { bpm: 100, lane: 'HI_HAT' },
      { bpm: 112, lane: 'SNARE' },
    ];
    return items.map((it) => ({
      itemId: `isk_drum_time_${it.lane}_${it.bpm}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: `${it.lane} @ ${it.bpm} BPM`,
      prompt: `Hit ${it.lane} on the pulse (${it.bpm} BPM)`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'DRUMS', subtitle: 'Timing Check', badge: `${it.bpm} BPM` },
      options: ['Hit On Beat'],
      correctAnswer: 'Hit On Beat',
      instrumentSkill: {
        drillId,
        instrument: 'DRUMS',
        interaction: 'TIMING_PULSE',
        targetDrumLane: it.lane,
        timeline: makeDrumTimeline([
          { beatStart: 0, lane: it.lane },
          { beatStart: 1, lane: it.lane },
          { beatStart: 2, lane: it.lane },
          { beatStart: 3, lane: it.lane },
        ]),
        bpm: it.bpm,
        targetMidis: [],
      },
      explainerTitle: `${it.lane} Timing @ ${it.bpm} BPM`,
      explainerBody: 'Aim within ±90ms for Tight, ±160ms for Good on the beat grid.',
      audioDemo: { type: 'RHYTHM', beats: [1, 1, 1, 1], isRest: false },
    }));
  }

  // drums_short_fill
  const fills: Array<{ id: string; prompt: string; lane: DrumLane; hits: Array<{ beatStart: number; lane: DrumLane }> }> = [
    { id: 'snare_start', prompt: 'Fill Echo: Lead off with Snare', lane: 'SNARE', hits: [{ beatStart: 0, lane: 'SNARE' }, { beatStart: 0.5, lane: 'SNARE' }, { beatStart: 1, lane: 'TOMS' }, { beatStart: 2, lane: 'CRASHES' }] },
    { id: 'toms_drop', prompt: 'Fill Echo: Descend to Toms', lane: 'TOMS', hits: [{ beatStart: 0, lane: 'SNARE' }, { beatStart: 1, lane: 'TOMS' }, { beatStart: 1.5, lane: 'TOMS' }, { beatStart: 2.5, lane: 'CRASHES' }] },
    { id: 'crash_land', prompt: 'Fill Echo: Resolve on Crash Cymbal', lane: 'CRASHES', hits: [{ beatStart: 0, lane: 'TOMS' }, { beatStart: 0.5, lane: 'TOMS' }, { beatStart: 1, lane: 'SNARE' }, { beatStart: 2, lane: 'CRASHES' }] },
    { id: 'kick_anchor', prompt: 'Fill Echo: Anchor Crash with Kick', lane: 'KICK', hits: [{ beatStart: 0, lane: 'SNARE' }, { beatStart: 1, lane: 'TOMS' }, { beatStart: 2, lane: 'KICK' }, { beatStart: 2, lane: 'CRASHES' }] },
  ];
  return fills.map((f) => ({
    itemId: `isk_drum_fill_${f.id}`,
    moduleId: 'INSTRUMENT_SKILL',
    itemLabel: f.lane,
    prompt: f.prompt,
    visual: { type: 'INSTRUMENT_SKILL', instrument: 'DRUMS', subtitle: 'Short Fill Echo', badge: f.lane },
    options: ['SNARE', 'TOMS', 'CRASHES', 'KICK'],
    correctAnswer: f.lane,
    instrumentSkill: {
      drillId,
      instrument: 'DRUMS',
      interaction: 'DRUM_PAD_OR_MIC',
      targetDrumLane: f.lane,
      timeline: makeDrumTimeline(f.hits),
      bpm: 100,
      targetMidis: [],
    },
    explainerTitle: `Fill Accent — ${f.lane}`,
    explainerBody: 'Short fills move from Snare through Toms and land smoothly on Crash + Kick on Beat 1.',
    audioDemo: { type: 'RHYTHM', beats: [0.5, 0.5, 0.5, 0.5], isRest: false },
  }));
}

function buildViolinOrMandolinDrill(instrument: 'VIOLIN' | 'MANDOLIN', drillId: string): LearnQuestion[] {
  const profile = instrument === 'VIOLIN'
    ? FRETTED_INSTRUMENT_PROFILES.VIOLIN_4
    : FRETTED_INSTRUMENT_PROFILES.MANDOLIN_4;
  const openLabels = ['G', 'D', 'A', 'E'];
  const prefix = instrument === 'VIOLIN' ? 'vln' : 'mnd';

  if (drillId.endsWith('open_strings')) {
    const strings: Array<{ str: number; name: string; midi: number; step: number }> = [
      { str: 1, name: 'G3', midi: 55, step: -3 },
      { str: 2, name: 'D4', midi: 62, step: 1 },
      { str: 3, name: 'A4', midi: 69, step: 5 },
      { str: 4, name: 'E5', midi: 76, step: 9 },
    ];
    const pool = strings.map((s) => s.name);
    return strings.map((s) => ({
      itemId: `isk_${prefix}_open_${s.name}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: `Open ${s.name}`,
      prompt: `Tune & identify open ${INSTRUMENT_LABELS[instrument]} string`,
      visual: { type: 'INSTRUMENT_SKILL', instrument, subtitle: 'Open Strings', badge: s.name },
      options: pickOptions(pool, s.name),
      correctAnswer: s.name,
      targetMidi: s.midi,
      instrumentSkill: {
        drillId,
        instrument,
        interaction: 'PITCH_OR_TAP',
        timeline: makeFrettedTimeline(instrument, profile.tuningMidiPitches, openLabels, 12, [
          { beatStart: 0, beatLen: 2, notes: [makeSolvedNote(s.str, 0, 0)] },
        ]),
        bpm: 76,
        targetMidis: [s.midi],
      },
      explainerTitle: `Open ${s.name} String`,
      explainerBody: `${INSTRUMENT_LABELS[instrument]} strings are tuned in fifths: G3 – D4 – A4 – E5.`,
      audioDemo: { type: 'PITCH', midi: s.midi },
    }));
  }

  if (drillId.endsWith('treble_to_string')) {
    const items: Array<{ str: number; fret: number; finger: Finger; label: string; step: number; midi: number }> = [
      { str: 1, fret: 2, finger: 1, label: 'G str • 1st (A)', step: -2, midi: 57 },
      { str: 2, fret: 2, finger: 1, label: 'D str • 1st (E)', step: 2, midi: 64 },
      { str: 2, fret: 4, finger: 2, label: 'D str • 2nd (F♯)', step: 3, midi: 66 },
      { str: 3, fret: 2, finger: 1, label: 'A str • 1st (B)', step: 6, midi: 71 },
      { str: 3, fret: 3, finger: 2, label: 'A str • 2nd (C)', step: 7, midi: 72 },
      { str: 4, fret: 2, finger: 1, label: 'E str • 1st (F♯)', step: 10, midi: 78 },
    ];
    const pool = items.map((i) => i.label);
    return items.map((it) => ({
      itemId: `isk_${prefix}_read_${it.str}_${it.fret}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: it.label,
      prompt: 'Find the matching string & 1st-position finger',
      visual: { type: 'INSTRUMENT_SKILL', instrument, subtitle: 'Treble-to-String', badge: `F${it.fret}` },
      options: pickOptions(pool, it.label),
      correctAnswer: it.label,
      targetMidi: it.midi,
      instrumentSkill: {
        drillId,
        instrument,
        interaction: 'PITCH_OR_TAP',
        showStaffVisual: { type: 'STAFF', clef: 'TREBLE', stepFromC4: it.step, landmarkStep: 4, landmarkLabel: 'Treble G' },
        timeline: makeFrettedTimeline(instrument, profile.tuningMidiPitches, openLabels, 12, [
          { beatStart: 0, beatLen: 2, notes: [makeSolvedNote(it.str, it.fret, it.finger)] },
        ]),
        bpm: 80,
        targetMidis: [it.midi],
      },
      explainerTitle: it.label,
      explainerBody: `Play ${midiNoteName(it.midi)} on the ${openLabels[it.str - 1]} string with finger ${it.finger}.`,
      audioDemo: { type: 'PITCH', midi: it.midi },
    }));
  }

  // first_pos_pitch
  const stops: Array<{ str: number; semi: number; finger: Finger; note: string }> = [
    { str: 2, semi: 2, finger: 1, note: 'E4' },
    { str: 2, semi: 4, finger: 2, note: 'F♯4' },
    { str: 2, semi: 5, finger: 3, note: 'G4' },
    { str: 3, semi: 2, finger: 1, note: 'B4' },
    { str: 3, semi: 5, finger: 3, note: 'D5' },
    { str: 3, semi: 7, finger: 4, note: 'E5' },
  ];
  const pool = stops.map((s) => `${openLabels[s.str - 1]} +${s.semi} (${s.note})`);
  return stops.map((s) => {
    const label = `${openLabels[s.str - 1]} +${s.semi} (${s.note})`;
    const midi = profile.tuningMidiPitches[s.str - 1] + s.semi;
    return {
      itemId: `isk_${prefix}_pos_${s.str}_${s.semi}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: label,
      prompt: instrument === 'VIOLIN'
        ? '1st-Position Finger Stop (toggle tapes above)'
        : '1st-Position Finger Stop pitch check',
      visual: { type: 'INSTRUMENT_SKILL', instrument, subtitle: '1st Position', badge: s.note },
      options: pickOptions(pool, label),
      correctAnswer: label,
      targetMidi: midi,
      instrumentSkill: {
        drillId,
        instrument,
        interaction: 'PITCH_OR_TAP',
        timeline: makeFrettedTimeline(instrument, profile.tuningMidiPitches, openLabels, 12, [
          { beatStart: 0, beatLen: 2, notes: [makeSolvedNote(s.str, s.semi, s.finger)] },
        ]),
        bpm: 78,
        targetMidis: [midi],
      },
      explainerTitle: `Stop: ${label}`,
      explainerBody: `Place finger ${s.finger} cleanly at +${s.semi} semitones above open ${openLabels[s.str - 1]}.`,
      audioDemo: { type: 'PITCH', midi },
    };
  });
}

function buildHarmonicaDrill(drillId: string, key: HarmonicaKey): LearnQuestion[] {
  const rootMidi = HARMONICA_KEY_ROOT_MIDI[key] ?? 60;
  const blow = (hole: number) => rootMidi + RICHTER_BLOW_OFFSETS[hole - 1];
  const draw = (hole: number) => rootMidi + RICHTER_DRAW_OFFSETS[hole - 1];

  if (drillId === 'harmonica_single_hole') {
    const holes: Array<{ label: string; midi: number; desc: string }> = [
      { label: '+4 Blow', midi: blow(4), desc: 'Root note — steady gentle blow' },
      { label: '-4 Draw', midi: draw(4), desc: 'Major 2nd — relaxed inhale' },
      { label: '+5 Blow', midi: blow(5), desc: 'Major 3rd — bright blow tone' },
      { label: '-5 Draw', midi: draw(5), desc: 'Perfect 4th — clear draw' },
      { label: '+6 Blow', midi: blow(6), desc: 'Perfect 5th — open throat' },
      { label: '-2 Draw', midi: draw(2), desc: 'Deep blues root/5th draw' },
    ];
    const pool = holes.map((h) => h.label);
    return holes.map((h) => ({
      itemId: `isk_harp_hole_${key}_${h.label.replace(/[^a-z0-9]+/gi, '_')}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: h.label,
      prompt: `Isolate & identify this hole (${key} harp)`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'HARMONICA', subtitle: 'Single-Hole', badge: `Key ${key}` },
      options: pickOptions(pool, h.label),
      correctAnswer: h.label,
      targetMidi: h.midi,
      instrumentSkill: {
        drillId,
        instrument: 'HARMONICA',
        interaction: 'PITCH_OR_TAP',
        timeline: makeHarmonicaTimeline([{ beatStart: 0, beatLen: 2, midiNote: h.midi }]),
        bpm: 80,
        targetMidis: [h.midi],
      },
      explainerTitle: `${h.label} (${midiNoteName(h.midi)})`,
      explainerBody: h.desc,
      audioDemo: { type: 'PITCH', midi: h.midi },
    }));
  }

  if (drillId === 'harmonica_breath_reflex') {
    const items: Array<{ label: string; midi: number; hole: number }> = [
      { label: 'Blow (+)', midi: blow(4), hole: 4 },
      { label: 'Draw (−)', midi: draw(4), hole: 4 },
      { label: 'Blow (+)', midi: blow(5), hole: 5 },
      { label: 'Draw (−)', midi: draw(5), hole: 5 },
      { label: 'Blow (+)', midi: blow(6), hole: 6 },
      { label: 'Draw (−)', midi: draw(2), hole: 2 },
    ];
    return items.map((it) => ({
      itemId: `isk_harp_breath_${key}_${it.hole}_${it.label.startsWith('Blow') ? 'b' : 'd'}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: `Hole ${it.hole} ${it.label}`,
      prompt: `Hole ${it.hole}: Blow or Draw? (${key} harp)`,
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'HARMONICA', subtitle: 'Breath Reflex', badge: `Hole ${it.hole}` },
      options: ['Blow (+)', 'Draw (−)'],
      correctAnswer: it.label,
      targetMidi: it.midi,
      instrumentSkill: {
        drillId,
        instrument: 'HARMONICA',
        interaction: 'PITCH_OR_TAP',
        timeline: makeHarmonicaTimeline([{ beatStart: 0, beatLen: 1.5, midiNote: it.midi }]),
        bpm: 98,
        targetMidis: [it.midi],
      },
      explainerTitle: `Hole ${it.hole} is ${it.label}`,
      explainerBody: 'Blue ↑ indicates Blow (+); Amber ↓ indicates Draw (−).',
      audioDemo: { type: 'PITCH', midi: it.midi },
    }));
  }

  // harmonica_blues_riff
  const riffs: Array<{ id: string; label: string; midis: number[] }> = [
    { id: 'r1', label: '−2 → −3 → +4', midis: [draw(2), draw(3), blow(4)] },
    { id: 'r2', label: '+4 → −4 → +5', midis: [blow(4), draw(4), blow(5)] },
    { id: 'r3', label: '−4 → +4 → −3', midis: [draw(4), blow(4), draw(3)] },
    { id: 'r4', label: '+5 → −5 → +6', midis: [blow(5), draw(5), blow(6)] },
    { id: 'r5', label: '+6 → −5 → −4', midis: [blow(6), draw(5), draw(4)] },
  ];
  const pool = riffs.map((r) => r.label);
  return riffs.map((r) => ({
    itemId: `isk_harp_riff_${key}_${r.id}`,
    moduleId: 'INSTRUMENT_SKILL',
    itemLabel: r.label,
    prompt: `Echo this 3-note blues riff (${key} harp)`,
    visual: { type: 'INSTRUMENT_SKILL', instrument: 'HARMONICA', subtitle: 'Blues Riff', badge: `Key ${key}` },
    options: pickOptions(pool, r.label),
    correctAnswer: r.label,
    targetMidi: r.midis[0],
    instrumentSkill: {
      drillId,
      instrument: 'HARMONICA',
      interaction: 'PITCH_OR_TAP',
      timeline: makeHarmonicaTimeline(
        r.midis.map((m, i) => ({ beatStart: i * 0.75, beatLen: 0.7, midiNote: m }))
      ),
      bpm: 88,
      targetMidis: r.midis,
    },
    explainerTitle: `Riff: ${r.label}`,
    explainerBody: 'Glide your lips smoothly between adjacent holes while keeping breath pressure even.',
    audioDemo: { type: 'MELODY', midis: r.midis },
  }));
}

function buildVocalsDrill(drillId: string): LearnQuestion[] {
  if (drillId === 'vocals_sustained_hold') {
    const pitches = [60, 62, 64, 65, 67, 69];
    return pitches.map((midi) => {
      const name = midiNoteName(midi);
      return {
        itemId: `isk_vox_hold_${midi}`,
        moduleId: 'INSTRUMENT_SKILL',
        itemLabel: `Hold ${name}`,
        prompt: `Sing & hold ${name} within ±15 cents for 2.0s`,
        visual: { type: 'INSTRUMENT_SKILL', instrument: 'VOCALS', subtitle: 'Pitch Hold', badge: '±15¢ • 2.0s' },
        options: ['Hold Complete'],
        correctAnswer: 'Hold Complete',
        targetMidi: midi,
        instrumentSkill: {
          drillId,
          instrument: 'VOCALS',
          interaction: 'VOCAL_HOLD',
          holdDurationMs: 2000,
          holdToleranceCents: 15,
          timeline: makeVocalsTimeline([{ beatStart: 0, beatLen: 3, midiNote: midi }]),
          bpm: 80,
          targetMidis: [midi],
        },
        explainerTitle: `Sustained Hold on ${name}`,
        explainerBody: 'Keep steady breath support and stay inside the ±15¢ green band for 2 full seconds.',
        audioDemo: { type: 'PITCH', midi },
      };
    });
  }

  if (drillId === 'vocals_interval_echo') {
    const intervals: Array<{ label: string; root: number; semi: number }> = [
      { label: 'Major 3rd (C4 → E4)', root: 60, semi: 4 },
      { label: 'Perfect 5th (C4 → G4)', root: 60, semi: 7 },
      { label: 'Octave (C4 → C5)', root: 60, semi: 12 },
      { label: 'Minor 3rd (D4 → F4)', root: 62, semi: 3 },
      { label: 'Perfect 5th (D4 → A4)', root: 62, semi: 7 },
    ];
    const pool = intervals.map((i) => i.label);
    return intervals.map((it) => ({
      itemId: `isk_vox_int_${it.root}_${it.semi}`,
      moduleId: 'INSTRUMENT_SKILL',
      itemLabel: it.label,
      prompt: 'Hear & sing the interval jump',
      visual: { type: 'INSTRUMENT_SKILL', instrument: 'VOCALS', subtitle: 'Interval Echo', badge: `${it.semi} st` },
      options: pickOptions(pool, it.label),
      correctAnswer: it.label,
      targetMidi: it.root + it.semi,
      instrumentSkill: {
        drillId,
        instrument: 'VOCALS',
        interaction: 'PITCH_OR_TAP',
        timeline: makeVocalsTimeline([
          { beatStart: 0, beatLen: 1, midiNote: it.root },
          { beatStart: 1.1, beatLen: 1.4, midiNote: it.root + it.semi },
        ]),
        bpm: 82,
        targetMidis: [it.root, it.root + it.semi],
      },
      explainerTitle: it.label,
      explainerBody: `Start on ${midiNoteName(it.root)} and land cleanly on ${midiNoteName(it.root + it.semi)}.`,
      audioDemo: { type: 'INTERVAL', rootMidi: it.root, semitones: it.semi },
    }));
  }

  // vocals_target_slide
  const slides: Array<{ label: string; from: number; to: number }> = [
    { label: 'Slide C4 → E4', from: 60, to: 64 },
    { label: 'Slide D4 → G4', from: 62, to: 67 },
    { label: 'Slide G4 → D4', from: 67, to: 62 },
    { label: 'Slide E4 → A4', from: 64, to: 69 },
  ];
  const pool = slides.map((s) => s.label);
  return slides.map((s) => ({
    itemId: `isk_vox_slide_${s.from}_${s.to}`,
    moduleId: 'INSTRUMENT_SKILL',
    itemLabel: s.label,
    prompt: 'Slide smoothly from the starting note to target',
    visual: { type: 'INSTRUMENT_SKILL', instrument: 'VOCALS', subtitle: 'Target Slide', badge: midiNoteName(s.to) },
    options: pickOptions(pool, s.label),
    correctAnswer: s.label,
    targetMidi: s.to,
    instrumentSkill: {
      drillId,
      instrument: 'VOCALS',
      interaction: 'PITCH_OR_TAP',
      timeline: makeVocalsTimeline([
        { beatStart: 0, beatLen: 0.9, midiNote: s.from },
        { beatStart: 0.9, beatLen: 1.6, midiNote: s.to },
      ]),
      bpm: 82,
      targetMidis: [s.to],
    },
    explainerTitle: s.label,
    explainerBody: `Glide continuously from ${midiNoteName(s.from)} up/down until the trail centers on ${midiNoteName(s.to)}.`,
    audioDemo: { type: 'MELODY', midis: [s.from, s.to] },
  }));
}

export function generateInstrumentSkillRound(
  drillId: string,
  opts: InstrumentSkillBuildOptions
): LearnQuestion[] {
  const count = opts.count ?? 6;
  let items: LearnQuestion[] = [];
  if (drillId.startsWith('guitar_')) items = buildGuitarDrill(drillId);
  else if (drillId.startsWith('bass_')) items = buildBassDrill(drillId, opts.bassStringCount);
  else if (drillId.startsWith('uke_')) items = buildUkuleleDrill(drillId, opts.ukuleleTuningMode);
  else if (drillId.startsWith('piano_')) items = buildPianoDrill(drillId);
  else if (drillId.startsWith('drums_')) items = buildDrumsDrill(drillId);
  else if (drillId.startsWith('violin_')) items = buildViolinOrMandolinDrill('VIOLIN', drillId);
  else if (drillId.startsWith('mandolin_')) items = buildViolinOrMandolinDrill('MANDOLIN', drillId);
  else if (drillId.startsWith('harmonica_')) items = buildHarmonicaDrill(drillId, opts.harmonicaKey);
  else if (drillId.startsWith('vocals_')) items = buildVocalsDrill(drillId);

  if (items.length === 0) return [];
  const shuffled = shuffle(items);
  if (count <= shuffled.length) return shuffled.slice(0, count);
  return shuffled;
}

export function getAllInstrumentSkillCatalogForInstrument(
  instrument: InstrumentType,
  opts: InstrumentSkillBuildOptions
): LearnQuestion[] {
  const defs = getInstrumentSkillDrills(instrument);
  return defs.flatMap((d) => generateInstrumentSkillRound(d.id, { ...opts, count: 12 }));
}

export function getAllInstrumentSkillCatalog(opts: InstrumentSkillBuildOptions): LearnQuestion[] {
  return INSTRUMENT_SKILL_ORDER.flatMap((inst) =>
    getAllInstrumentSkillCatalogForInstrument(inst, opts)
  );
}

/**
 * Daily 5-Minute Warm-Up Step 2: blends active-instrument skill questions with spaced-repetition weak spots.
 */
export function generateInstrumentWarmUpRound(
  instrument: InstrumentType,
  stats: DrillItemStatRecord[],
  opts: InstrumentSkillBuildOptions
): LearnQuestion[] {
  const totalCount = opts.count ?? 8;
  const instCatalog = getAllInstrumentSkillCatalogForInstrument(instrument, opts);
  const byId = new Map(instCatalog.map((q) => [q.itemId, q]));
  const weakInst = SpacedRepetitionEngine.orderByWeakness(stats, Date.now())
    .filter((s) => s.consecutiveCorrect < 5 && byId.has(s.itemId))
    .map((s) => byId.get(s.itemId)!);

  const instPick: LearnQuestion[] = [];
  const used = new Set<string>();
  for (const q of [...weakInst, ...shuffle(instCatalog)]) {
    if (instPick.length >= Math.min(4, totalCount)) break;
    if (!used.has(q.itemId)) {
      used.add(q.itemId);
      instPick.push(q);
    }
  }

  const remaining = Math.max(0, totalCount - instPick.length);
  if (remaining === 0) return instPick;
  const theoryPool = generateSpacedRepetitionRound(
    stats,
    remaining + instPick.length,
    Date.now(),
    instCatalog
  ).filter((q) => !used.has(q.itemId));
  return [...instPick, ...theoryPool.slice(0, remaining)];
}

/**
 * Evaluates a tap or live note hit against a repeating beat period.
 */
export function evaluateTimingPulseDeltaMs(
  tapMs: number,
  periodMs: number,
  originMs: number
): { absOffsetMs: number; verdict: 'TIGHT' | 'GOOD' | 'MISS' } {
  const safePeriod = Math.max(200, periodMs);
  const mod = (((tapMs - originMs) % safePeriod) + safePeriod) % safePeriod;
  const absOffsetMs = Math.min(mod, safePeriod - mod);
  if (absOffsetMs <= 90) return { absOffsetMs: Math.round(absOffsetMs), verdict: 'TIGHT' };
  if (absOffsetMs <= 160) return { absOffsetMs: Math.round(absOffsetMs), verdict: 'GOOD' };
  return { absOffsetMs: Math.round(absOffsetMs), verdict: 'MISS' };
}

/**
 * Advances continuous vocal hold progress when pitch is within ±toleranceCents.
 * Decays softly on brief pitch drift so vibrato or mic blips don't wipe progress harshly.
 */
export function advanceVocalHoldProgress(
  prevHoldMs: number,
  deltaMs: number,
  centsOff: number | null,
  toleranceCents: number = 15,
  targetMs: number = 2000
): number {
  const safePrev = Math.max(0, prevHoldMs);
  const safeDelta = Math.max(0, Math.min(250, deltaMs));
  if (centsOff !== null && Math.abs(centsOff) <= toleranceCents) {
    return Math.min(targetMs, safePrev + safeDelta);
  }
  return Math.max(0, safePrev - safeDelta * 0.6);
}
