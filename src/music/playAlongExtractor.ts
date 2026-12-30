import * as alphaTab from '@coderline/alphatab';
import type { InstrumentType } from '../storage/db';
import { solveAutoFingering } from './autoFingeringSolver';
import type {
  DrumHitEvent,
  DrumLane,
  DrumTrackTimeline,
  Finger,
  FretboardBeatInput,
  FretboardTrackTimeline,
  HarmonicaNoteEvent,
  HarmonicaTrackTimeline,
  NoteTechnique,
  PianoHand,
  PianoNoteEvent,
  PianoTrackTimeline,
  PitchCurvePoint,
  RawFretNote,
  TrackCategory,
  TrackPlayAlongTimeline,
  VocalsNoteEvent,
  VocalsTrackTimeline,
} from './playAlongModels';

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteName(midiNote: number): string {
  const norm = ((midiNote % 12) + 12) % 12;
  const octave = Math.floor(midiNote / 12) - 1;
  return `${PITCH_NAMES[norm]}${octave}`;
}

export function midiPitchLetter(midiNote: number): string {
  const norm = ((midiNote % 12) + 12) % 12;
  return PITCH_NAMES[norm];
}

export function mapMidiToDrumLane(midiNote: number): DrumLane {
  if (midiNote === 35 || midiNote === 36) return 'KICK';
  if (midiNote >= 37 && midiNote <= 40) return 'SNARE';
  if (midiNote === 42 || midiNote === 44 || midiNote === 46) return 'HI_HAT';
  if (midiNote === 41 || midiNote === 43 || midiNote === 45 || midiNote === 47 || midiNote === 48 || midiNote === 50) {
    return 'TOMS';
  }
  if ([49, 51, 52, 53, 55, 57, 59].includes(midiNote)) return 'CRASHES';
  if (midiNote < 37) return 'KICK';
  if (midiNote <= 40) return 'SNARE';
  if (midiNote <= 46) return 'HI_HAT';
  if (midiNote <= 50) return 'TOMS';
  return 'CRASHES';
}

/**
 * Detects standard 4-string ukulele tuning (High-G/Low-G G–C–E–A or D-tuning A–D–F#–B)
 * in either high-to-low or low-to-high order while excluding 4-string bass tunings.
 */
export function isUkuleleTuning(tuningMidiPitches: ReadonlyArray<number>): boolean {
  if (tuningMidiPitches.length !== 4) return false;
  for (const m of tuningMidiPitches) {
    if (!Number.isFinite(m) || m < 50) return false;
  }
  const pcs = tuningMidiPitches.map((m) => ((Math.round(m) % 12) + 12) % 12);
  const sig = pcs.join(',');
  // A-E-C-G (alphaTab high->low), G-C-E-A (low->high), D-tuning B-F#-D-A / A-D-F#-B
  return (
    sig === '9,4,0,7' ||
    sig === '7,0,4,9' ||
    sig === '11,6,2,9' ||
    sig === '9,2,6,11'
  );
}

/**
 * Detects 4-, 5-, or 6-string bass tunings (e.g. E1–A1–D2–G2, B0–E1–A1–D2–G2,
 * or written-octave 4-string GP bass tabs E2–A2–D3–G3) without colliding with
 * standard guitar, ukulele (>= 50), or violin (G3–E5 = 55–76) ranges.
 */
export function isBassTuning(tuningMidiPitches: ReadonlyArray<number>): boolean {
  if (tuningMidiPitches.length < 4 || tuningMidiPitches.length > 6) return false;
  let minPitch = Infinity;
  let maxPitch = -Infinity;
  for (const m of tuningMidiPitches) {
    if (!Number.isFinite(m)) return false;
    if (m < minPitch) minPitch = m;
    if (m > maxPitch) maxPitch = m;
  }
  if (minPitch <= 36 && maxPitch <= 55) return true;
  // Written-octave 4-string bass tabs (e.g. E2-A2-D3-G3 [40,45,50,55] or Drop D [38,45,50,55])
  if (tuningMidiPitches.length === 4 && minPitch >= 36 && minPitch <= 42 && maxPitch <= 57) {
    return true;
  }
  return false;
}

/**
 * Extracts effective sounding tuning pitches for an alphaTab track,
 * checking all staves and applying negative transpositionPitch (e.g. -12 on octave-transposed bass tabs).
 */
export function extractTrackEffectiveTuning(track: alphaTab.model.Track): number[] {
  const staffWithTuning = track.staves.find(
    (s) => s.tuning && s.tuning.length > 0
  );
  if (!staffWithTuning?.tuning) return [];
  const raw = Array.from(staffWithTuning.tuning);
  const trans = typeof staffWithTuning.transpositionPitch === 'number'
    ? staffWithTuning.transpositionPitch
    : 0;
  if (trans < 0) {
    return raw.map((p) => p + trans);
  }
  return raw;
}

/**
 * Single source of truth classifying an alphaTab track into our normalized TrackCategory.
 * Checks name, shortName, percussion flags/channel, MIDI program, tablature flag, and effective tuning.
 */
export function classifyAlphaTabTrack(track: alphaTab.model.Track): TrackCategory {
  const hasPercussionStaff = track.staves.some((s) => s.isPercussion);
  const hasTablature = track.staves.some((s) => s.showTablature);
  const tuning = extractTrackEffectiveTuning(track);
  const label = [track.name || '', track.shortName || ''].filter(Boolean).join(' ');
  return classifyTrackCategory(
    label,
    Boolean(track.isPercussion || hasPercussionStaff),
    track.playbackInfo?.primaryChannel ?? 0,
    track.playbackInfo?.program ?? -1,
    hasTablature,
    tuning
  );
}

/**
 * Scans every track in an alphaTab score and returns deduplicated normalized InstrumentType tags.
 */
export function extractScoreInstruments(score: alphaTab.model.Score): InstrumentType[] {
  const seen = new Set<InstrumentType>();
  const out: InstrumentType[] = [];
  for (const track of score.tracks) {
    const cat = classifyAlphaTabTrack(track);
    const inst: InstrumentType = cat === 'OTHER' ? 'GUITAR' : cat;
    if (!seen.has(inst)) {
      seen.add(inst);
      out.push(inst);
    }
  }
  return out;
}

/**
 * Detects standard 4-string violin tuning (G3–D4–A4–E5) in high-to-low or low-to-high order.
 */
export function isViolinTuning(tuningMidiPitches: ReadonlyArray<number>): boolean {
  if (tuningMidiPitches.length !== 4) return false;
  const sig = tuningMidiPitches.map((m) => Math.round(m)).join(',');
  return sig === '76,69,62,55' || sig === '55,62,69,76';
}

/**
 * Maps a standard-notation MIDI note (for .musicxml / .mid violin files without tabs)
 * onto the 4-string violin fingerboard (string 4 = E5, 3 = A4, 2 = D4, 1 = G3).
 */
export function mapMidiPitchToViolinStop(
  midiNote: number
): { stringNumber: number; fret: number } | null {
  if (!Number.isFinite(midiNote) || midiNote < 55 || midiNote > 95) return null;
  if (midiNote >= 76) return { stringNumber: 4, fret: Math.min(19, Math.round(midiNote - 76)) };
  if (midiNote >= 69) return { stringNumber: 3, fret: Math.round(midiNote - 69) };
  if (midiNote >= 62) return { stringNumber: 2, fret: Math.round(midiNote - 62) };
  return { stringNumber: 1, fret: Math.round(midiNote - 55) };
}

export function classifyTrackCategory(
  name: string,
  isPercussion: boolean,
  midiChannel: number,
  midiProgram: number,
  hasTablature: boolean,
  tuningMidiPitches?: ReadonlyArray<number>
): TrackCategory {
  const lower = name.toLowerCase();
  // 1. Drums / percussion
  if (isPercussion || midiChannel === 9 || /drum|kit|perc/.test(lower)) return 'DRUMS';
  // 2. Bass (name, MIDI 32-39, or low 4/5-string tuning)
  if (
    /bass/.test(lower) ||
    (midiProgram >= 32 && midiProgram <= 39) ||
    (tuningMidiPitches && isBassTuning(tuningMidiPitches))
  ) {
    return 'BASS';
  }
  // 3. Ukulele (name or G-C-E-A tuning)
  if (/\buke\b|ukulele/i.test(lower) || (tuningMidiPitches && isUkuleleTuning(tuningMidiPitches))) {
    return 'UKULELE';
  }
  // 4. Mandolin (must precede Violin check because both share G3-D4-A4-E5 tuning)
  if (/mandolin/i.test(lower)) return 'MANDOLIN';
  // 5. Violin / Fiddle
  if (
    /violin|fiddle/i.test(lower) ||
    midiProgram === 40 ||
    (tuningMidiPitches && isViolinTuning(tuningMidiPitches))
  ) {
    return 'VIOLIN';
  }
  // 6. Harmonica (avoid orchestral harp program 46)
  if (
    /harmonica|blues\s*harp|mouth\s*organ/i.test(lower) ||
    (/\bharp\b/i.test(lower) && midiProgram !== 46 && !/orchestral|concert|celtic/i.test(lower)) ||
    midiProgram === 22
  ) {
    return 'HARMONICA';
  }
  // 7. Vocals / Voice / Melody / Sing
  if (/vocal|voice|melody|sing/i.test(lower) || (midiProgram >= 52 && midiProgram <= 54)) {
    return 'VOCALS';
  }
  // 8. Piano / Keyboards (MIDI 0-7)
  if (/piano|key|synth|organ|rhodes|clav|grand/.test(lower) || (midiProgram >= 0 && midiProgram <= 7)) {
    return 'PIANO';
  }
  // 9. Guitar fallback
  if (/guitar|gtr|lead|rhythm|acoustic|electric|strat|tele/.test(lower) || (midiProgram >= 24 && midiProgram <= 31) || hasTablature) {
    return 'GUITAR';
  }
  return 'GUITAR';
}

function mapAlphaTabFinger(finger: alphaTab.model.Fingers): Finger | null {
  switch (finger) {
    case alphaTab.model.Fingers.Thumb:
      return 5;
    case alphaTab.model.Fingers.IndexFinger:
      return 1;
    case alphaTab.model.Fingers.MiddleFinger:
      return 2;
    case alphaTab.model.Fingers.AnnularFinger:
      return 3;
    case alphaTab.model.Fingers.LittleFinger:
      return 4;
    default:
      return null;
  }
}

function defaultTuningLabels(stringCount: number, category: TrackCategory): string[] {
  if (category === 'VIOLIN' || category === 'MANDOLIN') return ['E', 'A', 'D', 'G'];
  if (category === 'UKULELE') return ['A', 'E', 'C', 'G'];
  if (category === 'BASS' && stringCount === 5) return ['G', 'D', 'A', 'E', 'B'];
  if (category === 'BASS') return ['G', 'D', 'A', 'E'];
  if (stringCount === 7) return ['E', 'B', 'G', 'D', 'A', 'E', 'B'];
  if (stringCount === 8) return ['E', 'B', 'G', 'D', 'A', 'E', 'B', 'F#'];
  return ['E', 'B', 'G', 'D', 'A', 'E'];
}

function extractFretboardTimeline(
  track: alphaTab.model.Track,
  category: TrackCategory
): FretboardTrackTimeline {
  const primaryStaff = track.staves[0];
  const rawTunings = primaryStaff?.tuning ? Array.from(primaryStaff.tuning) : [];
  const stringCount = category === 'VIOLIN' || category === 'MANDOLIN'
    ? 4
    : rawTunings.length >= 4 && rawTunings.length <= 8
      ? rawTunings.length
      : category === 'BASS' || category === 'UKULELE'
        ? 4
        : 6;

  const tuningLabels = rawTunings.length === stringCount
    ? rawTunings.map((m) => midiPitchLetter(m))
    : defaultTuningLabels(stringCount, category);

  const beatMap = new Map<number, { endTick: number; notes: RawFretNote[]; whammyPoints?: PitchCurvePoint[] }>();
  let maxFret = 12;
  let hasAnyWhammy = false;

  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest) continue;
          const startTick = beat.absolutePlaybackStart;
          const endTick = startTick + Math.max(120, beat.playbackDuration);
          let entry = beatMap.get(startTick);
          if (!entry) {
            entry = { endTick, notes: [] };
            beatMap.set(startTick, entry);
          } else if (endTick > entry.endTick) {
            entry.endTick = endTick;
          }

          if (beat.hasWhammyBar && beat.whammyBarPoints && beat.whammyBarPoints.length > 0) {
            hasAnyWhammy = true;
            entry.whammyPoints = beat.whammyBarPoints.map((pt) => ({
              offset: pt.offset,
              value: pt.value,
            }));
          }

          for (const note of beat.notes) {
            if (note.isDead || note.isTieDestination) continue;
            let fret = note.fret;
            let stringNum = note.string;
            if (fret < 0 || stringNum < 1 || stringNum > stringCount) {
              if (category === 'VIOLIN' || category === 'MANDOLIN') {
                const mapped = mapMidiPitchToViolinStop(note.realValue);
                if (!mapped) continue;
                fret = mapped.fret;
                stringNum = mapped.stringNumber;
              } else {
                continue;
              }
            }
            if (fret > maxFret) maxFret = fret;

            let technique: NoteTechnique = 'NONE';
            let techniqueTargetFret: number | null = null;
            let bendSemitones = 0;
            let bendPoints: PitchCurvePoint[] | undefined;

            if (note.hasBend) {
              technique = 'BEND';
              bendSemitones = Math.max(0.5, (note.maxBendPoint?.value ?? 4) / 2);
              bendPoints = note.bendPoints && note.bendPoints.length > 0
                ? note.bendPoints.map((pt) => ({ offset: pt.offset, value: pt.value }))
                : [
                    { offset: 0, value: 0 },
                    { offset: 30, value: Math.round(bendSemitones * 2) },
                    { offset: 60, value: Math.round(bendSemitones * 2) },
                  ];
            } else if (note.slideOutType !== alphaTab.model.SlideOutType.None || note.slideTarget != null) {
              technique = 'SLIDE';
              techniqueTargetFret = note.slideTarget?.fret ?? (
                note.slideOutType === alphaTab.model.SlideOutType.OutUp ||
                note.slideOutType === alphaTab.model.SlideOutType.PickSlideUp
                  ? Math.min(24, fret + 3)
                  : note.slideOutType === alphaTab.model.SlideOutType.OutDown ||
                    note.slideOutType === alphaTab.model.SlideOutType.PickSlideDown
                    ? Math.max(0, fret - 3)
                    : null
              );
            } else if (note.isHammerPullOrigin || note.hammerPullDestination != null) {
              const target = note.hammerPullDestination?.fret ?? null;
              technique = target != null && target < fret ? 'PULL_OFF' : 'HAMMER_ON';
              techniqueTargetFret = target;
            }

            entry.notes.push({
              stringNumber: stringNum,
              fret,
              explicitFinger: mapAlphaTabFinger(note.leftHandFinger),
              technique,
              techniqueTargetFret,
              bendSemitones,
              bendPoints,
            });
          }
        }
      }
    }
  }

  const inputs: FretboardBeatInput[] = Array.from(beatMap.entries())
    .sort((a, b) => a[0] - b[0])
    .filter(([, val]) => val.notes.length > 0)
    .map(([startTick, val]) => ({
      startTick,
      endTick: val.endTick,
      notes: val.notes,
      whammyPoints: val.whammyPoints,
    }));

  const lowerName = (track.name || '').toLowerCase();
  const program = track.playbackInfo.program;
  const isAcoustic = /acoustic|nylon|classical/i.test(lowerName) || program === 24 || program === 25;
  const isElectricGuitar = category === 'UKULELE' || category === 'VIOLIN' || category === 'MANDOLIN'
    ? false
    : (category === 'GUITAR' && !isAcoustic) || hasAnyWhammy;

  const capo = Math.max(0, track.staves.find((s) => (s.capo ?? 0) > 0)?.capo ?? 0);
  return {
    stringCount,
    tuningLabels,
    tuningMidiPitches: rawTunings,
    capo,
    maxFret: category === 'UKULELE'
      ? Math.max(12, Math.min(18, maxFret))
      : category === 'VIOLIN'
        ? Math.max(12, Math.min(19, maxFret))
        : category === 'MANDOLIN'
          ? Math.max(12, Math.min(20, maxFret))
          : Math.max(12, Math.min(24, maxFret)),
    isElectricGuitar,
    beats: solveAutoFingering(inputs),
  };
}

function extractPianoTimeline(track: alphaTab.model.Track): PianoTrackTimeline {
  const events: PianoNoteEvent[] = [];
  const staffCount = track.staves.length;

  for (const staff of track.staves) {
    const staffIdx = staff.index;
    for (const bar of staff.bars) {
      const barClef = bar.clef;
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest) continue;
          const startTick = beat.absolutePlaybackStart;
          const endTick = startTick + Math.max(120, beat.playbackDuration);
          for (const note of beat.notes) {
            if (note.isTieDestination || note.isDead) continue;
            const midi = note.realValue;
            if (midi < 21 || midi > 108) continue;

            let hand: PianoHand;
            if (staffCount >= 2 && barClef === alphaTab.model.Clef.F4) {
              hand = 'LEFT';
            } else if (staffCount >= 2) {
              hand = staffIdx === 0 ? 'RIGHT' : 'LEFT';
            } else {
              hand = midi < 60 ? 'LEFT' : 'RIGHT';
            }
            events.push({ startTick, endTick, midiNote: midi, hand });
          }
        }
      }
    }
  }

  return { notes: events.sort((a, b) => a.startTick - b.startTick) };
}

function extractDrumTimeline(track: alphaTab.model.Track): DrumTrackTimeline {
  const articulations = track.percussionArticulations ?? [];
  const hits: DrumHitEvent[] = [];

  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest) continue;
          const startTick = beat.absolutePlaybackStart;
          const endTick = startTick + Math.max(120, beat.playbackDuration);
          for (const note of beat.notes) {
            if (note.isTieDestination) continue;
            const artIdx = note.percussionArticulation;
            const midi = articulations[artIdx]?.outputMidiNumber ?? note.realValue;
            hits.push({
              startTick,
              endTick,
              lane: mapMidiToDrumLane(midi),
              midiNote: midi,
            });
          }
        }
      }
    }
  }

  return { hits: hits.sort((a, b) => a.startTick - b.startTick) };
}

function extractHarmonicaTimeline(track: alphaTab.model.Track): HarmonicaTrackTimeline {
  const notes: HarmonicaNoteEvent[] = [];
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest) continue;
          const startTick = beat.absolutePlaybackStart;
          const endTick = startTick + Math.max(120, beat.playbackDuration);
          for (const note of beat.notes) {
            if (note.isTieDestination || note.isDead) continue;
            const midi = note.realValue;
            if (midi < 24 || midi > 108) continue;
            notes.push({ startTick, endTick, midiNote: midi });
          }
        }
      }
    }
  }
  return { notes: notes.sort((a, b) => a.startTick - b.startTick) };
}

function extractVocalsTimeline(track: alphaTab.model.Track): VocalsTrackTimeline {
  const notes: VocalsNoteEvent[] = [];
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.isRest) continue;
          const startTick = beat.absolutePlaybackStart;
          const endTick = startTick + Math.max(120, beat.playbackDuration);
          for (const note of beat.notes) {
            if (note.isTieDestination || note.isDead) continue;
            const midi = note.realValue;
            if (midi < 24 || midi > 108) continue;
            notes.push({ startTick, endTick, midiNote: midi });
          }
        }
      }
    }
  }
  return { notes: notes.sort((a, b) => a.startTick - b.startTick) };
}

export function extractAllTrackTimelines(
  score: alphaTab.model.Score
): Record<number, TrackPlayAlongTimeline> {
  const result: Record<number, TrackPlayAlongTimeline> = {};

  for (const track of score.tracks) {
    const category = classifyAlphaTabTrack(track);

    if (category === 'GUITAR' || category === 'BASS' || category === 'UKULELE' || category === 'VIOLIN' || category === 'MANDOLIN') {
      result[track.index] = {
        trackIndex: track.index,
        category,
        fretboard: extractFretboardTimeline(track, category),
      };
    } else if (category === 'VOCALS') {
      result[track.index] = {
        trackIndex: track.index,
        category,
        vocals: extractVocalsTimeline(track),
      };
    } else if (category === 'HARMONICA') {
      result[track.index] = {
        trackIndex: track.index,
        category,
        harmonica: extractHarmonicaTimeline(track),
      };
    } else if (category === 'DRUMS') {
      result[track.index] = {
        trackIndex: track.index,
        category,
        drums: extractDrumTimeline(track),
      };
    } else {
      result[track.index] = {
        trackIndex: track.index,
        category,
        piano: extractPianoTimeline(track),
      };
    }
  }

  return result;
}
