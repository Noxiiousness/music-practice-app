import * as alphaTab from '@coderline/alphatab';
import { solveAutoFingering } from './autoFingeringSolver';
import type {
  DrumHitEvent,
  DrumLane,
  DrumTrackTimeline,
  Finger,
  FretboardBeatInput,
  FretboardTrackTimeline,
  NoteTechnique,
  PianoHand,
  PianoNoteEvent,
  PianoTrackTimeline,
  PitchCurvePoint,
  RawFretNote,
  TrackCategory,
  TrackPlayAlongTimeline,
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

export function classifyTrackCategory(
  name: string,
  isPercussion: boolean,
  midiChannel: number,
  midiProgram: number,
  hasTablature: boolean
): TrackCategory {
  const lower = name.toLowerCase();
  if (isPercussion || midiChannel === 9 || /drum|kit|perc/.test(lower)) return 'DRUMS';
  if (/bass/.test(lower) || (midiProgram >= 32 && midiProgram <= 39)) return 'BASS';
  if (/piano|key|synth|organ|rhodes|clav|grand/.test(lower) || midiProgram <= 7) return 'PIANO';
  if (/guitar|gtr|lead|rhythm|acoustic|electric|strat|tele/.test(lower) || (midiProgram >= 24 && midiProgram <= 31) || hasTablature) {
    return 'GUITAR';
  }
  return 'OTHER';
}

function mapAlphaTabFinger(finger: alphaTab.model.Fingers): Finger | null {
  switch (finger) {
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

function defaultTuningLabels(stringCount: number, isBass: boolean): string[] {
  if (isBass && stringCount === 5) return ['G', 'D', 'A', 'E', 'B'];
  if (isBass) return ['G', 'D', 'A', 'E'];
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
  const stringCount = rawTunings.length >= 4 && rawTunings.length <= 8
    ? rawTunings.length
    : category === 'BASS'
      ? 4
      : 6;

  const tuningLabels = rawTunings.length === stringCount
    ? rawTunings.map((m) => midiPitchLetter(m))
    : defaultTuningLabels(stringCount, category === 'BASS');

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
            const fret = note.fret;
            const stringNum = note.string;
            if (fret < 0 || stringNum < 1 || stringNum > stringCount) continue;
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
  const isElectricGuitar = (category === 'GUITAR' && !isAcoustic) || hasAnyWhammy;

  const capo = Math.max(0, primaryStaff?.capo ?? 0);
  return {
    stringCount,
    tuningLabels,
    tuningMidiPitches: rawTunings,
    capo,
    maxFret: Math.max(12, Math.min(24, maxFret)),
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

export function extractAllTrackTimelines(
  score: alphaTab.model.Score
): Record<number, TrackPlayAlongTimeline> {
  const result: Record<number, TrackPlayAlongTimeline> = {};

  for (const track of score.tracks) {
    const hasPercussionStaff = track.staves.some((s) => s.isPercussion);
    const hasTablature = track.staves.some((s) => s.showTablature);
    const category = classifyTrackCategory(
      track.name || '',
      track.isPercussion || hasPercussionStaff,
      track.playbackInfo.primaryChannel,
      track.playbackInfo.program,
      hasTablature
    );

    if (category === 'GUITAR' || category === 'BASS') {
      result[track.index] = {
        trackIndex: track.index,
        category,
        fretboard: extractFretboardTimeline(track, category),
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
