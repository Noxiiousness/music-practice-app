import type { DrumLane, TrackPlayAlongTimeline } from '../music/playAlongModels';
import type { PianoSplitMode } from '../storage/db';

export type PracticeMode = 'WAIT' | 'ARCADE' | 'AB_LOOP';
export type HitGrade = 'PERFECT' | 'GOOD' | 'MISS';

export interface HitWindowConfig {
  id: 'STRICT' | 'NORMAL' | 'RELAXED';
  label: string;
  perfectMs: number;
  goodMs: number;
}

export const HIT_WINDOWS: Record<HitWindowConfig['id'], HitWindowConfig> = {
  STRICT: { id: 'STRICT', label: 'Strict', perfectMs: 45, goodMs: 95 },
  NORMAL: { id: 'NORMAL', label: 'Normal', perfectMs: 75, goodMs: 150 },
  RELAXED: { id: 'RELAXED', label: 'Relaxed', perfectMs: 110, goodMs: 220 },
};

export interface BarTickRange {
  barIndex: number;
  barNumber: number;
  startTick: number;
  endTick: number;
}

export interface ExpectedBeatTarget {
  barIndex: number;
  startTick: number;
  endTick: number;
  expectedMidis: number[];
  expectedDrumLanes: DrumLane[];
}

export interface BarAccuracyStat {
  barNumber: number;
  perfectCount: number;
  goodCount: number;
  missCount: number;
}

export function barAccuracyPercent(stat: BarAccuracyStat): number {
  const total = stat.perfectCount + stat.goodCount + stat.missCount;
  if (total === 0) return 0;
  return ((stat.perfectCount + stat.goodCount) / total) * 100;
}

export interface ArcadeSessionSummary {
  songTitle: string;
  accuracyPercent: number;
  perfectCount: number;
  goodCount: number;
  missCount: number;
  maxCombo: number;
  barHeatmap: BarAccuracyStat[];
  practicedAtEpochMillis: number;
}

export const DEFAULT_GUITAR_TUNING = [64, 59, 55, 50, 45, 40];
export const DEFAULT_BASS_TUNING = [43, 38, 33, 28];

export function buildExpectedBeatTargets(
  timeline: TrackPlayAlongTimeline | undefined,
  barRanges: BarTickRange[],
  pianoSplitMode: PianoSplitMode = 'BOTH'
): ExpectedBeatTarget[] {
  if (!timeline) return [];

  const barIndexForTick = (tick: number): number => {
    const found = barRanges.find((b) => tick >= b.startTick && tick < b.endTick);
    return found?.barIndex ?? 0;
  };

  if (timeline.drums) {
    const byTick = new Map<number, { endTick: number; lanes: Set<DrumLane> }>();
    for (const hit of timeline.drums.hits) {
      const existing = byTick.get(hit.startTick);
      if (existing) {
        existing.endTick = Math.max(existing.endTick, hit.endTick);
        existing.lanes.add(hit.lane);
      } else {
        byTick.set(hit.startTick, { endTick: hit.endTick, lanes: new Set([hit.lane]) });
      }
    }
    return Array.from(byTick.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([startTick, val]) => ({
        barIndex: barIndexForTick(startTick),
        startTick,
        endTick: val.endTick,
        expectedMidis: [],
        expectedDrumLanes: Array.from(val.lanes),
      }));
  }

  if (timeline.fretboard) {
    const tunings = timeline.fretboard.tuningMidiPitches.length > 0
      ? timeline.fretboard.tuningMidiPitches
      : timeline.category === 'BASS'
        ? DEFAULT_BASS_TUNING
        : DEFAULT_GUITAR_TUNING;
    const capo = timeline.fretboard.capo;

    return timeline.fretboard.beats.map((beat) => {
      const midis = Array.from(
        new Set(
          beat.notes.map((n) => {
            const idxFromHigh = Math.max(0, Math.min(tunings.length - 1, tunings.length - n.stringNumber));
            return tunings[idxFromHigh] + capo + n.fret;
          })
        )
      );
      return {
        barIndex: barIndexForTick(beat.startTick),
        startTick: beat.startTick,
        endTick: beat.endTick,
        expectedMidis: midis,
        expectedDrumLanes: [],
      };
    });
  }

  if (timeline.piano) {
    const filtered = timeline.piano.notes.filter((n) =>
      pianoSplitMode === 'BOTH' || (pianoSplitMode === 'LEFT_ONLY' ? n.hand === 'LEFT' : n.hand === 'RIGHT')
    );
    const byTick = new Map<number, { endTick: number; midis: Set<number> }>();
    for (const n of filtered) {
      const existing = byTick.get(n.startTick);
      if (existing) {
        existing.endTick = Math.max(existing.endTick, n.endTick);
        existing.midis.add(n.midiNote);
      } else {
        byTick.set(n.startTick, { endTick: n.endTick, midis: new Set([n.midiNote]) });
      }
    }
    return Array.from(byTick.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([startTick, val]) => ({
        barIndex: barIndexForTick(startTick),
        startTick,
        endTick: val.endTick,
        expectedMidis: Array.from(val.midis),
        expectedDrumLanes: [],
      }));
  }

  return [];
}
