import type { InstrumentType, DrillItemStatRecord } from '../storage/db';
import type { InstrumentSkillQuestionMeta } from './instrumentSkills';
import { SpacedRepetitionEngine } from './learnEngines';
import type { LearnAudioDemo, SymbolDemoKind } from './webSynth';

export type LearnModuleId =
  | 'TREBLE_CLEF'
  | 'BASS_CLEF'
  | 'RHYTHM_RESTS'
  | 'KEY_SIGNATURES'
  | 'SYMBOLS_DYNAMICS'
  | 'EAR_TRAINING'
  | 'GRAND_STAFF'
  | 'NOTE_TO_INSTRUMENT'
  | 'INSTRUMENT_SKILL'
  | 'RECOMMENDED_MIX';

export type TrebleLevel = 'MIDDLE_C_TO_G' | 'FULL_STAFF' | 'LEDGER_LINES';
export type DrillInstrumentMode = 'PIANO' | 'GUITAR';

export interface CheckpointModuleDef {
  id: 'TREBLE_CLEF' | 'BASS_CLEF' | 'GRAND_STAFF' | 'RHYTHM_RESTS' | 'KEY_SIGNATURES' | 'EAR_TRAINING';
  title: string;
  subtitle: string;
  tier: number;
}

export const CHECKPOINT_MODULES: CheckpointModuleDef[] = [
  { id: 'TREBLE_CLEF', title: 'Treble Clef', subtitle: '20-Q full Treble staff checkpoint', tier: 1 },
  { id: 'BASS_CLEF', title: 'Bass Clef', subtitle: '20-Q Bass staff checkpoint', tier: 1 },
  { id: 'GRAND_STAFF', title: 'Grand Staff', subtitle: '20-Q mixed Treble & Bass checkpoint', tier: 1 },
  { id: 'RHYTHM_RESTS', title: 'Rhythms & Rests', subtitle: '20-Q note, dot, tie & rest checkpoint', tier: 1 },
  { id: 'KEY_SIGNATURES', title: 'Key Signatures', subtitle: '20-Q sharps, flats & major keys', tier: 1 },
  { id: 'EAR_TRAINING', title: 'Ear Training', subtitle: '20-Q intervals, chords & echoes', tier: 1 },
];

export type LearnVisual =
  | { type: 'STAFF'; clef: 'TREBLE' | 'BASS'; stepFromC4: number; landmarkStep: number; landmarkLabel: string; accidental?: '♯' | '♭' | '♮' }
  | { type: 'RHYTHM'; label: string; glyph: string }
  | { type: 'KEY_SIG'; sharps: number; flats: number; accidentalFocus?: '♯' | '♭' | '♮' }
  | { type: 'SYMBOL'; glyph: string; demo: SymbolDemoKind }
  | { type: 'EAR'; kindLabel: string; badgeText: string; hintSummary: string }
  | { type: 'INSTRUMENT_SKILL'; instrument: InstrumentType; subtitle: string; badge: string };

export interface LearnQuestion {
  itemId: string;
  moduleId: LearnModuleId;
  itemLabel: string;
  prompt: string;
  visual: LearnVisual;
  options: string[];
  correctAnswer: string;
  targetMidi?: number;
  instrumentSkill?: InstrumentSkillQuestionMeta;
  explainerTitle: string;
  explainerBody: string;
  audioDemo: LearnAudioDemo;
}

const NOTE_POOL = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const RHYTHM_POOL = ['4 beats (Whole)', '3 beats (Dotted Half)', '2 beats (Half)', '1.5 beats (Dotted Qtr)', '1.5 beats (Tied Qtr+8th)', '1 beat (Quarter)', '1/2 beat (Eighth)', '1/4 beat (Sixteenth)'];
const KEY_POOL = ['C Major', 'G Major', 'D Major', 'A Major', 'E Major', 'F Major', 'B♭ Major', 'E♭ Major', 'A♭ Major'];
const SYM_POOL = ['Soft', 'Moderately soft', 'Moderately loud', 'Loud', 'Very loud', 'Gradually louder', 'Gradually softer', 'Short & detached', 'Smooth & connected', 'Play section again', 'Back to Sign, jump to Coda', 'Hold longer'];
const INTERVAL_POOL = ['Minor 2nd', 'Major 2nd', 'Minor 3rd', 'Major 3rd', 'Perfect 4th', 'Perfect 5th', 'Octave'];
const MELODY_POOL = ['Up – Up (Do-Re-Mi)', 'Down – Down (Mi-Re-Do)', 'Up – Down (Arch)', 'Down – Up (Valley)', 'Same – Up', 'Triad Jump (Do-Mi-So)'];

function pickOptions(pool: string[], correct: string): string[] {
  const distractors = pool.filter((x) => x !== correct);
  const shuffled = [...distractors].sort(() => Math.random() - 0.5).slice(0, 3);
  return [correct, ...shuffled].sort(() => Math.random() - 0.5);
}

function staffQ(
  itemId: string,
  moduleId: LearnModuleId,
  note: string,
  label: string,
  clef: 'TREBLE' | 'BASS',
  step: number,
  midi: number,
  anchorStep: number,
  anchorLabel: string,
  body: string
): LearnQuestion {
  return {
    itemId,
    moduleId,
    itemLabel: label,
    prompt: `Name this ${clef === 'TREBLE' ? 'Treble' : 'Bass'} clef note`,
    visual: { type: 'STAFF', clef, stepFromC4: step, landmarkStep: anchorStep, landmarkLabel: anchorLabel },
    options: pickOptions(NOTE_POOL, note),
    correctAnswer: note,
    targetMidi: midi,
    explainerTitle: `${label} — Anchor: ${anchorLabel}`,
    explainerBody: body,
    audioDemo: { type: 'PITCH', midi },
  };
}

const TREBLE_L1: LearnQuestion[] = [
  staffQ('treble_C4', 'TREBLE_CLEF', 'C', 'Middle C', 'TREBLE', 0, 60, 0, 'Middle C', 'Middle C sits on the 1st ledger line just below the Treble staff.'),
  staffQ('treble_D4', 'TREBLE_CLEF', 'D', 'D4', 'TREBLE', 1, 62, 0, 'Middle C', 'D4 hangs right underneath the bottom (1st) line—one step above Middle C.'),
  staffQ('treble_E4', 'TREBLE_CLEF', 'E', 'E4', 'TREBLE', 2, 64, 4, 'Treble G', 'E4 sits on the 1st (bottom) line—two steps below Treble G.'),
  staffQ('treble_F4', 'TREBLE_CLEF', 'F', 'F4', 'TREBLE', 3, 65, 4, 'Treble G', 'F4 lives in the 1st space—one step below the Treble G line.'),
  staffQ('treble_G4', 'TREBLE_CLEF', 'G', 'G4', 'TREBLE', 4, 67, 4, 'Treble G', 'Treble G sits on the 2nd line—the swirl of the G clef wraps right around it.'),
];

const TREBLE_L2: LearnQuestion[] = [
  ...TREBLE_L1.slice(2),
  staffQ('treble_A4', 'TREBLE_CLEF', 'A', 'A4', 'TREBLE', 5, 69, 4, 'Treble G', 'A4 sits in the 2nd space right above the Treble G line.'),
  staffQ('treble_B4', 'TREBLE_CLEF', 'B', 'B4', 'TREBLE', 6, 71, 7, 'Treble C5', 'B4 sits on the middle (3rd) line right below C5.'),
  staffQ('treble_C5', 'TREBLE_CLEF', 'C', 'C5', 'TREBLE', 7, 72, 7, 'Treble C5', 'Treble C5 sits in the 3rd space—one octave above Middle C.'),
  staffQ('treble_D5', 'TREBLE_CLEF', 'D', 'D5', 'TREBLE', 8, 74, 7, 'Treble C5', 'D5 sits on the 4th line above C5.'),
  staffQ('treble_E5', 'TREBLE_CLEF', 'E', 'E5', 'TREBLE', 9, 76, 10, 'Treble F5', 'E5 lives in the top (4th) space below F5.'),
  staffQ('treble_F5', 'TREBLE_CLEF', 'F', 'F5', 'TREBLE', 10, 77, 10, 'Treble F5', 'F5 sits on the top (5th) line of the Treble staff.'),
];

const TREBLE_L3: LearnQuestion[] = [
  staffQ('treble_A3', 'TREBLE_CLEF', 'A', 'A3', 'TREBLE', -2, 57, 0, 'Middle C', 'A3 sits on the 2nd ledger line below the Treble staff.'),
  staffQ('treble_B3', 'TREBLE_CLEF', 'B', 'B3', 'TREBLE', -1, 59, 0, 'Middle C', 'B3 rests right under the Middle C ledger line.'),
  TREBLE_L1[0],
  staffQ('treble_G5', 'TREBLE_CLEF', 'G', 'G5', 'TREBLE', 11, 79, 10, 'Treble F5', 'G5 rests directly atop the 5th line (F5).'),
  staffQ('treble_A5', 'TREBLE_CLEF', 'A', 'A5', 'TREBLE', 12, 81, 10, 'Treble F5', 'A5 sits on the 1st ledger line above the Treble staff.'),
  staffQ('treble_C6', 'TREBLE_CLEF', 'C', 'C6', 'TREBLE', 14, 84, 14, 'High C6', 'High C6 sits on the 2nd ledger line above the staff.'),
];

const BASS_ITEMS: LearnQuestion[] = [
  staffQ('bass_G2', 'BASS_CLEF', 'G', 'G2', 'BASS', -10, 43, -10, 'Bass G2', 'G2 sits on the bottom (1st) line of the Bass staff.'),
  staffQ('bass_A2', 'BASS_CLEF', 'A', 'A2', 'BASS', -9, 45, -10, 'Bass G2', 'A2 lives in the 1st space above G2.'),
  staffQ('bass_B2', 'BASS_CLEF', 'B', 'B2', 'BASS', -8, 47, -7, 'Bass C3', 'B2 sits on the 2nd line below C3.'),
  staffQ('bass_C3', 'BASS_CLEF', 'C', 'C3', 'BASS', -7, 48, -7, 'Bass C3', 'Bass C3 sits in the 2nd space—mirroring Treble C5.'),
  staffQ('bass_D3', 'BASS_CLEF', 'D', 'D3', 'BASS', -6, 50, -7, 'Bass C3', 'D3 sits on the middle (3rd) line above C3.'),
  staffQ('bass_E3', 'BASS_CLEF', 'E', 'E3', 'BASS', -5, 52, -4, 'Bass F3', 'E3 lives in the 3rd space below Bass F.'),
  staffQ('bass_F3', 'BASS_CLEF', 'F', 'F3', 'BASS', -4, 53, -4, 'Bass F3', 'Bass F sits on the 4th line—right between the two dots of the F clef.'),
  staffQ('bass_G3', 'BASS_CLEF', 'G', 'G3', 'BASS', -3, 55, -4, 'Bass F3', 'G3 lives in the top space above Bass F.'),
  staffQ('bass_A3', 'BASS_CLEF', 'A', 'A3', 'BASS', -2, 57, -4, 'Bass F3', 'A3 sits on the top (5th) line of the Bass staff.'),
  staffQ('bass_C4', 'BASS_CLEF', 'C', 'Middle C', 'BASS', 0, 60, 0, 'Middle C', 'Middle C sits on the 1st ledger line above the Bass staff.'),
];

const RHYTHM_ITEMS: LearnQuestion[] = [
  { itemId: 'rhy_whole', moduleId: 'RHYTHM_RESTS', itemLabel: 'Whole Note', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Whole Note', glyph: '𝅝' }, options: pickOptions(RHYTHM_POOL, '4 beats (Whole)'), correctAnswer: '4 beats (Whole)', explainerTitle: 'Whole Note (4 beats)', explainerBody: 'Open oval with no stem rings for all 4 beats.', audioDemo: { type: 'RHYTHM', beats: [4], isRest: false } },
  { itemId: 'rhy_half', moduleId: 'RHYTHM_RESTS', itemLabel: 'Half Note', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Half Note', glyph: '𝅗𝅥' }, options: pickOptions(RHYTHM_POOL, '2 beats (Half)'), correctAnswer: '2 beats (Half)', explainerTitle: 'Half Note (2 beats)', explainerBody: 'Open oval with stem lasts 2 full beats.', audioDemo: { type: 'RHYTHM', beats: [2, 2], isRest: false } },
  { itemId: 'rhy_qtr', moduleId: 'RHYTHM_RESTS', itemLabel: 'Quarter Note', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Quarter Note', glyph: '♩' }, options: pickOptions(RHYTHM_POOL, '1 beat (Quarter)'), correctAnswer: '1 beat (Quarter)', explainerTitle: 'Quarter Note (1 beat)', explainerBody: 'Filled notehead with stem equals 1 steady beat.', audioDemo: { type: 'RHYTHM', beats: [1, 1, 1, 1], isRest: false } },
  { itemId: 'rhy_8th', moduleId: 'RHYTHM_RESTS', itemLabel: 'Eighth Note', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Eighth Note', glyph: '♪' }, options: pickOptions(RHYTHM_POOL, '1/2 beat (Eighth)'), correctAnswer: '1/2 beat (Eighth)', explainerTitle: 'Eighth Note (1/2 beat)', explainerBody: 'A single flag cuts a quarter note in half.', audioDemo: { type: 'RHYTHM', beats: [0.5, 0.5, 0.5, 0.5], isRest: false } },
  { itemId: 'rhy_16th', moduleId: 'RHYTHM_RESTS', itemLabel: 'Sixteenth Note', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Sixteenth Note', glyph: '𝅘𝅥𝅯' }, options: pickOptions(RHYTHM_POOL, '1/4 beat (Sixteenth)'), correctAnswer: '1/4 beat (Sixteenth)', explainerTitle: 'Sixteenth Note (1/4 beat)', explainerBody: 'Two flags divide a beat into 4 equal slices.', audioDemo: { type: 'RHYTHM', beats: [0.25, 0.25, 0.25, 0.25, 1], isRest: false } },
  { itemId: 'rhy_dhalf', moduleId: 'RHYTHM_RESTS', itemLabel: 'Dotted Half', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Dotted Half', glyph: '𝅗𝅥.' }, options: pickOptions(RHYTHM_POOL, '3 beats (Dotted Half)'), correctAnswer: '3 beats (Dotted Half)', explainerTitle: 'Dotted Half (3 beats)', explainerBody: 'The dot adds half the note value: 2 + 1 = 3 beats.', audioDemo: { type: 'RHYTHM', beats: [3, 1], isRest: false } },
  { itemId: 'rhy_dqtr', moduleId: 'RHYTHM_RESTS', itemLabel: 'Dotted Quarter', prompt: 'How many beats in 4/4?', visual: { type: 'RHYTHM', label: 'Dotted Quarter', glyph: '♩.' }, options: pickOptions(RHYTHM_POOL, '1.5 beats (Dotted Qtr)'), correctAnswer: '1.5 beats (Dotted Qtr)', explainerTitle: 'Dotted Quarter (1.5 beats)', explainerBody: 'The dot adds half a beat: 1 + 0.5 = 1.5 beats.', audioDemo: { type: 'RHYTHM', beats: [1.5, 0.5, 1], isRest: false } },
  { itemId: 'rhy_wrest', moduleId: 'RHYTHM_RESTS', itemLabel: 'Whole Rest', prompt: 'How many beats of silence?', visual: { type: 'RHYTHM', label: 'Whole Rest', glyph: '𝄻' }, options: pickOptions(RHYTHM_POOL, '4 beats (Whole)'), correctAnswer: '4 beats (Whole)', explainerTitle: 'Whole Rest (4 beats silence)', explainerBody: 'Hangs DOWN from line 4 like a heavy hole.', audioDemo: { type: 'RHYTHM', beats: [4], isRest: true } },
  { itemId: 'rhy_hrest', moduleId: 'RHYTHM_RESTS', itemLabel: 'Half Rest', prompt: 'How many beats of silence?', visual: { type: 'RHYTHM', label: 'Half Rest', glyph: '𝄼' }, options: pickOptions(RHYTHM_POOL, '2 beats (Half)'), correctAnswer: '2 beats (Half)', explainerTitle: 'Half Rest (2 beats silence)', explainerBody: 'Sits UP on line 3 like a top hat.', audioDemo: { type: 'RHYTHM', beats: [2], isRest: true } },
  { itemId: 'rhy_qrest', moduleId: 'RHYTHM_RESTS', itemLabel: 'Quarter Rest', prompt: 'How many beats of silence?', visual: { type: 'RHYTHM', label: 'Quarter Rest', glyph: '𝄽' }, options: pickOptions(RHYTHM_POOL, '1 beat (Quarter)'), correctAnswer: '1 beat (Quarter)', explainerTitle: 'Quarter Rest (1 beat silence)', explainerBody: 'Counts 1 full beat of silence.', audioDemo: { type: 'RHYTHM', beats: [1], isRest: true } },
];

const KEY_ITEMS: LearnQuestion[] = [
  { itemId: 'acc_sharp', moduleId: 'KEY_SIGNATURES', itemLabel: 'Sharp (♯)', prompt: 'What does this accidental do?', visual: { type: 'KEY_SIG', sharps: 0, flats: 0, accidentalFocus: '♯' }, options: ['Raises ½ step', 'Lowers ½ step', 'Cancels accidental', 'Repeats bar'], correctAnswer: 'Raises ½ step', explainerTitle: 'Sharp (♯)', explainerBody: 'Raises pitch by 1 semitone (half step).', audioDemo: { type: 'PITCH', midi: 66 } },
  { itemId: 'acc_flat', moduleId: 'KEY_SIGNATURES', itemLabel: 'Flat (♭)', prompt: 'What does this accidental do?', visual: { type: 'KEY_SIG', sharps: 0, flats: 0, accidentalFocus: '♭' }, options: ['Raises ½ step', 'Lowers ½ step', 'Cancels accidental', 'Repeats bar'], correctAnswer: 'Lowers ½ step', explainerTitle: 'Flat (♭)', explainerBody: 'Lowers pitch by 1 semitone (half step).', audioDemo: { type: 'PITCH', midi: 63 } },
  { itemId: 'key_C', moduleId: 'KEY_SIGNATURES', itemLabel: 'C Major', prompt: 'Identify this Major key signature', visual: { type: 'KEY_SIG', sharps: 0, flats: 0 }, options: pickOptions(KEY_POOL, 'C Major'), correctAnswer: 'C Major', explainerTitle: 'C Major', explainerBody: '0 sharps and 0 flats — all white keys.', audioDemo: { type: 'CHORD', rootMidi: 60, isMajor: true } },
  { itemId: 'key_G', moduleId: 'KEY_SIGNATURES', itemLabel: 'G Major', prompt: 'Identify this Major key signature', visual: { type: 'KEY_SIG', sharps: 1, flats: 0 }, options: pickOptions(KEY_POOL, 'G Major'), correctAnswer: 'G Major', explainerTitle: 'G Major (1♯)', explainerBody: 'One half step UP from F♯ lands on G.', audioDemo: { type: 'CHORD', rootMidi: 67, isMajor: true } },
  { itemId: 'key_D', moduleId: 'KEY_SIGNATURES', itemLabel: 'D Major', prompt: 'Identify this Major key signature', visual: { type: 'KEY_SIG', sharps: 2, flats: 0 }, options: pickOptions(KEY_POOL, 'D Major'), correctAnswer: 'D Major', explainerTitle: 'D Major (2♯)', explainerBody: 'F♯ and C♯ — half step up from C♯ is D.', audioDemo: { type: 'CHORD', rootMidi: 62, isMajor: true } },
  { itemId: 'key_F', moduleId: 'KEY_SIGNATURES', itemLabel: 'F Major', prompt: 'Identify this Major key signature', visual: { type: 'KEY_SIG', sharps: 0, flats: 1 }, options: pickOptions(KEY_POOL, 'F Major'), correctAnswer: 'F Major', explainerTitle: 'F Major (1♭)', explainerBody: 'Only flat key with a single flat (B♭).', audioDemo: { type: 'CHORD', rootMidi: 65, isMajor: true } },
  { itemId: 'key_Bb', moduleId: 'KEY_SIGNATURES', itemLabel: 'B♭ Major', prompt: 'Identify this Major key signature', visual: { type: 'KEY_SIG', sharps: 0, flats: 2 }, options: pickOptions(KEY_POOL, 'B♭ Major'), correctAnswer: 'B♭ Major', explainerTitle: 'B♭ Major (2♭)', explainerBody: 'Second-to-last flat names the key: B♭.', audioDemo: { type: 'CHORD', rootMidi: 70, isMajor: true } },
];

const SYMBOL_ITEMS: LearnQuestion[] = [
  { itemId: 'sym_p', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Piano (p)', prompt: 'What does this marking mean?', visual: { type: 'SYMBOL', glyph: 'p', demo: 'P' }, options: pickOptions(SYM_POOL, 'Soft'), correctAnswer: 'Soft', explainerTitle: 'Piano (p)', explainerBody: 'Play quietly with a gentle touch.', audioDemo: { type: 'SYMBOL', demo: 'P' } },
  { itemId: 'sym_mp', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Mezzo-piano (mp)', prompt: 'What does this marking mean?', visual: { type: 'SYMBOL', glyph: 'mp', demo: 'MP' }, options: pickOptions(SYM_POOL, 'Moderately soft'), correctAnswer: 'Moderately soft', explainerTitle: 'Mezzo-piano (mp)', explainerBody: 'Slightly fuller than p, still gentle.', audioDemo: { type: 'SYMBOL', demo: 'MP' } },
  { itemId: 'sym_mf', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Mezzo-forte (mf)', prompt: 'What does this marking mean?', visual: { type: 'SYMBOL', glyph: 'mf', demo: 'MF' }, options: pickOptions(SYM_POOL, 'Moderately loud'), correctAnswer: 'Moderately loud', explainerTitle: 'Mezzo-forte (mf)', explainerBody: 'Natural, confident medium-loud volume.', audioDemo: { type: 'SYMBOL', demo: 'MF' } },
  { itemId: 'sym_f', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Forte (f)', prompt: 'What does this marking mean?', visual: { type: 'SYMBOL', glyph: 'f', demo: 'F' }, options: pickOptions(SYM_POOL, 'Loud'), correctAnswer: 'Loud', explainerTitle: 'Forte (f)', explainerBody: 'Strong and projecting.', audioDemo: { type: 'SYMBOL', demo: 'F' } },
  { itemId: 'sym_ff', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Fortissimo (ff)', prompt: 'What does this marking mean?', visual: { type: 'SYMBOL', glyph: 'ff', demo: 'FF' }, options: pickOptions(SYM_POOL, 'Very loud'), correctAnswer: 'Very loud', explainerTitle: 'Fortissimo (ff)', explainerBody: 'Very loud and powerful.', audioDemo: { type: 'SYMBOL', demo: 'FF' } },
  { itemId: 'sym_cresc', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Crescendo', prompt: 'What does this hairpin mean?', visual: { type: 'SYMBOL', glyph: '<', demo: 'CRESCENDO' }, options: pickOptions(SYM_POOL, 'Gradually louder'), correctAnswer: 'Gradually louder', explainerTitle: 'Crescendo (<)', explainerBody: 'Build volume smoothly.', audioDemo: { type: 'SYMBOL', demo: 'CRESCENDO' } },
  { itemId: 'sym_decresc', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Decrescendo', prompt: 'What does this hairpin mean?', visual: { type: 'SYMBOL', glyph: '>', demo: 'DECRESCENDO' }, options: pickOptions(SYM_POOL, 'Gradually softer'), correctAnswer: 'Gradually softer', explainerTitle: 'Decrescendo (>)', explainerBody: 'Fade volume smoothly.', audioDemo: { type: 'SYMBOL', demo: 'DECRESCENDO' } },
  { itemId: 'sym_stacc', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Staccato', prompt: 'What does this articulation mean?', visual: { type: 'SYMBOL', glyph: '♩·', demo: 'STACCATO' }, options: pickOptions(SYM_POOL, 'Short & detached'), correctAnswer: 'Short & detached', explainerTitle: 'Staccato', explainerBody: 'Crisp, separated, bouncing notes.', audioDemo: { type: 'SYMBOL', demo: 'STACCATO' } },
  { itemId: 'sym_legato', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Legato / Slur', prompt: 'What does this curved line mean?', visual: { type: 'SYMBOL', glyph: '⌒', demo: 'LEGATO' }, options: pickOptions(SYM_POOL, 'Smooth & connected'), correctAnswer: 'Smooth & connected', explainerTitle: 'Legato / Slur', explainerBody: 'Connect pitches smoothly with no gap.', audioDemo: { type: 'SYMBOL', demo: 'LEGATO' } },
  { itemId: 'sym_repeat', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Repeat Sign', prompt: 'What does this barline mean?', visual: { type: 'SYMBOL', glyph: ':||', demo: 'REPEAT' }, options: pickOptions(SYM_POOL, 'Play section again'), correctAnswer: 'Play section again', explainerTitle: 'Repeat Sign', explainerBody: 'Jump back and play the section again.', audioDemo: { type: 'SYMBOL', demo: 'REPEAT' } },
  { itemId: 'sym_ds', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'D.S. al Coda', prompt: 'What does this roadmap mean?', visual: { type: 'SYMBOL', glyph: 'D.S.', demo: 'DS_AL_CODA' }, options: pickOptions(SYM_POOL, 'Back to Sign, jump to Coda'), correctAnswer: 'Back to Sign, jump to Coda', explainerTitle: 'D.S. al Coda', explainerBody: 'Return to the sign, then jump to the Coda ending.', audioDemo: { type: 'SYMBOL', demo: 'DS_AL_CODA' } },
  { itemId: 'sym_fermata', moduleId: 'SYMBOLS_DYNAMICS', itemLabel: 'Fermata', prompt: 'What does this symbol mean?', visual: { type: 'SYMBOL', glyph: '𝄐', demo: 'FERMATA' }, options: pickOptions(SYM_POOL, 'Hold longer'), correctAnswer: 'Hold longer', explainerTitle: 'Fermata', explainerBody: 'Hold the note longer than written.', audioDemo: { type: 'SYMBOL', demo: 'FERMATA' } },
];

const EAR_ITEMS: LearnQuestion[] = [
  { itemId: 'ear_m2', moduleId: 'EAR_TRAINING', itemLabel: 'Minor 2nd', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Minor 2nd'), correctAnswer: 'Minor 2nd', explainerTitle: 'Minor 2nd (1 semitone)', explainerBody: 'Tense half-step like the "Jaws" theme.', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 1 } },
  { itemId: 'ear_M2', moduleId: 'EAR_TRAINING', itemLabel: 'Major 2nd', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Major 2nd'), correctAnswer: 'Major 2nd', explainerTitle: 'Major 2nd (2 semitones)', explainerBody: 'Whole step like "Happy Birthday".', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 2 } },
  { itemId: 'ear_m3', moduleId: 'EAR_TRAINING', itemLabel: 'Minor 3rd', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Minor 3rd'), correctAnswer: 'Minor 3rd', explainerTitle: 'Minor 3rd (3 semitones)', explainerBody: 'Soulful, moody leap like "Smoke on the Water".', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 3 } },
  { itemId: 'ear_M3', moduleId: 'EAR_TRAINING', itemLabel: 'Major 3rd', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Major 3rd'), correctAnswer: 'Major 3rd', explainerTitle: 'Major 3rd (4 semitones)', explainerBody: 'Warm bright skip like "Oh When the Saints".', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 4 } },
  { itemId: 'ear_P4', moduleId: 'EAR_TRAINING', itemLabel: 'Perfect 4th', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Perfect 4th'), correctAnswer: 'Perfect 4th', explainerTitle: 'Perfect 4th (5 semitones)', explainerBody: 'Heroic leap like "Here Comes the Bride".', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 5 } },
  { itemId: 'ear_P5', moduleId: 'EAR_TRAINING', itemLabel: 'Perfect 5th', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Perfect 5th'), correctAnswer: 'Perfect 5th', explainerTitle: 'Perfect 5th (7 semitones)', explainerBody: 'Ringing power-chord leap like "Star Wars".', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 7 } },
  { itemId: 'ear_P8', moduleId: 'EAR_TRAINING', itemLabel: 'Octave', prompt: 'Which interval did you hear?', visual: { type: 'EAR', kindLabel: 'Interval', badgeText: '♫', hintSummary: 'Tap speaker to replay' }, options: pickOptions(INTERVAL_POOL, 'Octave'), correctAnswer: 'Octave', explainerTitle: 'Octave (12 semitones)', explainerBody: 'Same note name ringing one octave higher.', audioDemo: { type: 'INTERVAL', rootMidi: 60, semitones: 12 } },
  { itemId: 'ear_Cmaj', moduleId: 'EAR_TRAINING', itemLabel: 'C Major Chord', prompt: 'Is this chord Major or Minor?', visual: { type: 'EAR', kindLabel: 'Chord Quality', badgeText: '1·3·5', hintSummary: 'Arpeggio + triad strum' }, options: ['Major', 'Minor'], correctAnswer: 'Major', explainerTitle: 'C Major Triad', explainerBody: 'Bright Major 3rd (4 semitones) creates a sunny sound.', audioDemo: { type: 'CHORD', rootMidi: 60, isMajor: true } },
  { itemId: 'ear_Cmin', moduleId: 'EAR_TRAINING', itemLabel: 'C Minor Chord', prompt: 'Is this chord Major or Minor?', visual: { type: 'EAR', kindLabel: 'Chord Quality', badgeText: '1·3·5', hintSummary: 'Arpeggio + triad strum' }, options: ['Major', 'Minor'], correctAnswer: 'Minor', explainerTitle: 'C Minor Triad', explainerBody: 'Flattened Minor 3rd (3 semitones) sounds darker.', audioDemo: { type: 'CHORD', rootMidi: 60, isMajor: false } },
  { itemId: 'ear_mel_up', moduleId: 'EAR_TRAINING', itemLabel: 'Up – Up', prompt: 'Identify this 3-note melodic contour', visual: { type: 'EAR', kindLabel: 'Melodic Echo', badgeText: '3 Notes', hintSummary: 'Follow the direction' }, options: pickOptions(MELODY_POOL, 'Up – Up (Do-Re-Mi)'), correctAnswer: 'Up – Up (Do-Re-Mi)', explainerTitle: 'Up – Up (Do-Re-Mi)', explainerBody: 'Each note climbs upward by step.', audioDemo: { type: 'MELODY', midis: [60, 62, 64] } },
  { itemId: 'ear_mel_down', moduleId: 'EAR_TRAINING', itemLabel: 'Down – Down', prompt: 'Identify this 3-note melodic contour', visual: { type: 'EAR', kindLabel: 'Melodic Echo', badgeText: '3 Notes', hintSummary: 'Follow the direction' }, options: pickOptions(MELODY_POOL, 'Down – Down (Mi-Re-Do)'), correctAnswer: 'Down – Down (Mi-Re-Do)', explainerTitle: 'Down – Down (Mi-Re-Do)', explainerBody: 'Each note descends downward by step.', audioDemo: { type: 'MELODY', midis: [64, 62, 60] } },
  { itemId: 'ear_mel_arch', moduleId: 'EAR_TRAINING', itemLabel: 'Up – Down', prompt: 'Identify this 3-note melodic contour', visual: { type: 'EAR', kindLabel: 'Melodic Echo', badgeText: '3 Notes', hintSummary: 'Follow the direction' }, options: pickOptions(MELODY_POOL, 'Up – Down (Arch)'), correctAnswer: 'Up – Down (Arch)', explainerTitle: 'Up – Down (Arch)', explainerBody: 'Rises to a peak on note 2 then descends.', audioDemo: { type: 'MELODY', midis: [60, 65, 62] } },
];

const INSTRUMENT_PIANO_ITEMS: LearnQuestion[] = [
  staffQ('inst_p_C3', 'NOTE_TO_INSTRUMENT', 'C', 'C3', 'BASS', -7, 48, -7, 'Bass C3', '2nd space of the Bass staff.'),
  staffQ('inst_p_F3', 'NOTE_TO_INSTRUMENT', 'F', 'F3', 'BASS', -4, 53, -4, 'Bass F3', '4th line between F clef dots.'),
  staffQ('inst_p_G3', 'NOTE_TO_INSTRUMENT', 'G', 'G3', 'BASS', -3, 55, -4, 'Bass F3', 'Top space of the Bass staff.'),
  staffQ('inst_p_C4', 'NOTE_TO_INSTRUMENT', 'C', 'C4', 'TREBLE', 0, 60, 0, 'Middle C', '1st ledger line below Treble staff.'),
  staffQ('inst_p_E4', 'NOTE_TO_INSTRUMENT', 'E', 'E4', 'TREBLE', 2, 64, 4, 'Treble G', 'Bottom line of Treble staff.'),
  staffQ('inst_p_G4', 'NOTE_TO_INSTRUMENT', 'G', 'G4', 'TREBLE', 4, 67, 4, 'Treble G', '2nd line wrapped by G clef.'),
  staffQ('inst_p_A4', 'NOTE_TO_INSTRUMENT', 'A', 'A4', 'TREBLE', 5, 69, 4, 'Treble G', '2nd space above Treble G.'),
  staffQ('inst_p_B4', 'NOTE_TO_INSTRUMENT', 'B', 'B4', 'TREBLE', 6, 71, 7, 'Treble C5', 'Middle (3rd) line of Treble staff.'),
].map((q) => ({ ...q, prompt: 'Tap this note on the keyboard or play via mic/MIDI', options: [] }));

const INSTRUMENT_GUITAR_ITEMS: LearnQuestion[] = [
  staffQ('inst_g_E4', 'NOTE_TO_INSTRUMENT', 'E', 'E4', 'TREBLE', 2, 64, 4, 'Treble G', '4th string fret 2 or open high e.'),
  staffQ('inst_g_F4', 'NOTE_TO_INSTRUMENT', 'F', 'F4', 'TREBLE', 3, 65, 4, 'Treble G', '4th string fret 3 or 1st string fret 1.'),
  staffQ('inst_g_G4', 'NOTE_TO_INSTRUMENT', 'G', 'G4', 'TREBLE', 4, 67, 4, 'Treble G', 'Open 3rd (G) string or 1st string fret 3.'),
  staffQ('inst_g_A4', 'NOTE_TO_INSTRUMENT', 'A', 'A4', 'TREBLE', 5, 69, 4, 'Treble G', '3rd string fret 2 or 1st string fret 5.'),
  staffQ('inst_g_B4', 'NOTE_TO_INSTRUMENT', 'B', 'B4', 'TREBLE', 6, 71, 7, 'Treble C5', 'Open 2nd (B) string.'),
  staffQ('inst_g_C5', 'NOTE_TO_INSTRUMENT', 'C', 'C5', 'TREBLE', 7, 72, 7, 'Treble C5', '2nd string fret 1.'),
  staffQ('inst_g_D5', 'NOTE_TO_INSTRUMENT', 'D', 'D5', 'TREBLE', 8, 74, 7, 'Treble C5', '2nd string fret 3 or open 4th string.'),
].map((q) => ({ ...q, prompt: 'Tap this note on the fretboard or play via mic/MIDI', options: [] }));

function sampleNoRepeat(pool: LearnQuestion[], count: number): LearnQuestion[] {
  const out: LearnQuestion[] = [];
  if (pool.length === 0) return out;
  while (out.length < count) {
    const batch = [...pool].sort(() => Math.random() - 0.5);
    for (const q of batch) {
      if (out.length >= count) break;
      if (out[out.length - 1]?.itemId === q.itemId && pool.length > 1) continue;
      out.push(q);
    }
  }
  return out;
}

export function allMultipleChoiceCatalog(): LearnQuestion[] {
  return [...TREBLE_L1, ...TREBLE_L2, ...TREBLE_L3, ...BASS_ITEMS, ...RHYTHM_ITEMS, ...KEY_ITEMS, ...SYMBOL_ITEMS, ...EAR_ITEMS];
}

export function generateGuidedRound(
  moduleId: LearnModuleId,
  trebleLevel: TrebleLevel = 'MIDDLE_C_TO_G',
  instrumentMode: DrillInstrumentMode = 'PIANO',
  count: number = 10
): LearnQuestion[] {
  switch (moduleId) {
    case 'TREBLE_CLEF':
      return sampleNoRepeat(trebleLevel === 'MIDDLE_C_TO_G' ? TREBLE_L1 : trebleLevel === 'FULL_STAFF' ? TREBLE_L2 : TREBLE_L3, count);
    case 'BASS_CLEF':
      return sampleNoRepeat(BASS_ITEMS, count);
    case 'RHYTHM_RESTS':
      return sampleNoRepeat(RHYTHM_ITEMS, count);
    case 'KEY_SIGNATURES':
      return sampleNoRepeat(KEY_ITEMS, count);
    case 'SYMBOLS_DYNAMICS':
      return sampleNoRepeat(SYMBOL_ITEMS, count);
    case 'EAR_TRAINING':
      return sampleNoRepeat(EAR_ITEMS, count);
    case 'GRAND_STAFF':
      return sampleNoRepeat([...TREBLE_L2, ...BASS_ITEMS], count);
    case 'NOTE_TO_INSTRUMENT':
      return sampleNoRepeat(instrumentMode === 'PIANO' ? INSTRUMENT_PIANO_ITEMS : INSTRUMENT_GUITAR_ITEMS, count);
    default:
      return sampleNoRepeat([...TREBLE_L1, ...BASS_ITEMS, ...RHYTHM_ITEMS, ...SYMBOL_ITEMS, ...EAR_ITEMS], count);
  }
}

export function generateCheckpointTest(moduleId: CheckpointModuleDef['id'], count: number = 20): LearnQuestion[] {
  switch (moduleId) {
    case 'TREBLE_CLEF':
      return sampleNoRepeat([...TREBLE_L1, ...TREBLE_L2, ...TREBLE_L3], count);
    case 'BASS_CLEF':
      return sampleNoRepeat(BASS_ITEMS, count);
    case 'GRAND_STAFF':
      return sampleNoRepeat([...TREBLE_L2, ...BASS_ITEMS], count);
    case 'RHYTHM_RESTS':
      return sampleNoRepeat(RHYTHM_ITEMS, count);
    case 'KEY_SIGNATURES':
      return sampleNoRepeat(KEY_ITEMS, count);
    case 'EAR_TRAINING':
      return sampleNoRepeat(EAR_ITEMS, count);
  }
}

export function generateSpacedRepetitionRound(
  stats: DrillItemStatRecord[],
  count: number = 10,
  nowEpochMs: number = Date.now(),
  extraCatalog: LearnQuestion[] = []
): LearnQuestion[] {
  const catalog = [...allMultipleChoiceCatalog(), ...extraCatalog];
  const byId = new Map(catalog.map((q) => [q.itemId, q]));
  const ordered = SpacedRepetitionEngine.orderByWeakness(stats, nowEpochMs);
  const weak = ordered.filter((s) => s.consecutiveCorrect < 5).map((s) => byId.get(s.itemId)).filter((q): q is LearnQuestion => Boolean(q));
  if (weak.length === 0) return generateGuidedRound('RECOMMENDED_MIX', 'MIDDLE_C_TO_G', 'PIANO', count);

  const selected = weak.slice(0, Math.min(weak.length, Math.max(1, Math.floor(count * 0.75))));
  const used = new Set(selected.map((q) => q.itemId));
  const mastered = new Set(stats.filter((s) => s.consecutiveCorrect >= 5).map((s) => s.itemId));
  const fresh = catalog.filter((q) => !used.has(q.itemId) && !mastered.has(q.itemId)).sort(() => Math.random() - 0.5);
  selected.push(...fresh.slice(0, Math.max(0, count - selected.length)));
  return sampleNoRepeat(selected, count);
}

export function generateChallengeQueue(count: number = 65): LearnQuestion[] {
  return sampleNoRepeat([...TREBLE_L2, ...BASS_ITEMS, ...SYMBOL_ITEMS, ...RHYTHM_ITEMS, ...EAR_ITEMS.filter((q) => q.options.length === 4)], count);
}
