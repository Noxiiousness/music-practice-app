import type {
  Finger,
  FretboardBeatInput,
  RawFretNote,
  SolvedFretboardBeat,
  SolvedFretNote,
} from './playAlongModels';

const MIN_ANCHOR = 1;
const MAX_ANCHOR = 21;
const ANCHOR_COUNT = MAX_ANCHOR - MIN_ANCHOR + 1;

function toFinger(num: number): Finger {
  if (num <= 0) return 0;
  if (num === 1) return 1;
  if (num === 2) return 2;
  if (num === 3) return 3;
  if (num === 5) return 5;
  return 4;
}

function computeBeatCost(notes: RawFretNote[], anchor: number): number {
  const fretted = notes.filter((n) => n.fret > 0);
  if (fretted.length === 0) return 0;

  let cost = 0;
  const usedFingerToFret = new Map<number, number>();

  for (const note of fretted) {
    const explicit = note.explicitFinger;
    if (explicit != null && explicit !== 0) {
      const expectedAnchor = explicit === 5
        ? Math.max(MIN_ANCHOR, Math.min(MAX_ANCHOR, note.fret))
        : Math.max(MIN_ANCHOR, Math.min(MAX_ANCHOR, note.fret - (explicit - 1)));
      cost += Math.abs(anchor - expectedAnchor) * (explicit === 5 ? 2 : 6);
      const prevFret = usedFingerToFret.get(explicit);
      if (prevFret !== undefined && prevFret !== note.fret) {
        cost += 20;
      }
      usedFingerToFret.set(explicit, note.fret);
    } else {
      const offset = note.fret - anchor;
      let fingerNum: number;
      if (offset >= 0 && offset <= 3) {
        fingerNum = offset + 1;
      } else if (offset < 0) {
        cost += Math.abs(offset) * 10 + 4;
        fingerNum = 1;
      } else {
        cost += (offset - 3) * 10 + 4;
        fingerNum = 4;
      }
      const prevFret = usedFingerToFret.get(fingerNum);
      if (prevFret !== undefined && prevFret !== note.fret) {
        cost += 12;
      }
      usedFingerToFret.set(fingerNum, note.fret);
    }
  }

  return cost;
}

function assignFingersForAnchor(notes: RawFretNote[], anchor: number): SolvedFretNote[] {
  return notes.map((note) => {
    let finger: Finger;
    if (note.fret <= 0) {
      finger = 0;
    } else if (note.explicitFinger != null && note.explicitFinger !== 0) {
      finger = note.explicitFinger;
    } else {
      const offset = Math.max(0, Math.min(3, note.fret - anchor));
      finger = toFinger(offset + 1);
    }
    return {
      stringNumber: note.stringNumber,
      fret: Math.max(0, note.fret),
      finger,
      technique: note.technique ?? 'NONE',
      techniqueTargetFret: note.techniqueTargetFret ?? null,
      bendSemitones: note.bendSemitones ?? 0,
      bendPoints: note.bendPoints,
    };
  });
}

/**
 * Dynamic-programming auto-fingering solver using the one-finger-per-fret rule
 * (Index=anchor, Middle=anchor+1, Ring=anchor+2, Pinky=anchor+3) to minimize
 * hand jumps across consecutive beats while honoring explicit .gp metadata.
 */
export function solveAutoFingering(beats: FretboardBeatInput[]): SolvedFretboardBeat[] {
  if (beats.length === 0) return [];

  const n = beats.length;
  const dp: number[][] = Array.from({ length: n }, () => new Array<number>(ANCHOR_COUNT).fill(Infinity));
  const prev: number[][] = Array.from({ length: n }, () => new Array<number>(ANCHOR_COUNT).fill(-1));

  for (let i = 0; i < n; i++) {
    const beatNotes = beats[i].notes;
    for (let anchorIdx = 0; anchorIdx < ANCHOR_COUNT; anchorIdx++) {
      const anchor = MIN_ANCHOR + anchorIdx;
      const localCost = computeBeatCost(beatNotes, anchor);

      if (i === 0) {
        dp[0][anchorIdx] = localCost + (anchor - MIN_ANCHOR) * 0.05;
      } else {
        let bestPrevCost = Infinity;
        let bestPrevIdx = 0;
        for (let prevIdx = 0; prevIdx < ANCHOR_COUNT; prevIdx++) {
          const prevAnchor = MIN_ANCHOR + prevIdx;
          const jump = Math.abs(anchor - prevAnchor);
          const transitionCost = jump === 0 ? 0 : jump * 1.5 + 1;
          const candidate = dp[i - 1][prevIdx] + transitionCost;
          if (candidate < bestPrevCost) {
            bestPrevCost = candidate;
            bestPrevIdx = prevIdx;
          }
        }
        dp[i][anchorIdx] = bestPrevCost + localCost;
        prev[i][anchorIdx] = bestPrevIdx;
      }
    }
  }

  let bestLastIdx = 0;
  let bestLastCost = dp[n - 1][0];
  for (let anchorIdx = 1; anchorIdx < ANCHOR_COUNT; anchorIdx++) {
    if (dp[n - 1][anchorIdx] < bestLastCost) {
      bestLastCost = dp[n - 1][anchorIdx];
      bestLastIdx = anchorIdx;
    }
  }

  const chosenAnchors = new Array<number>(n).fill(MIN_ANCHOR);
  let cursor = bestLastIdx;
  for (let i = n - 1; i >= 0; i--) {
    chosenAnchors[i] = MIN_ANCHOR + cursor;
    cursor = i > 0 ? prev[i][cursor] : 0;
  }

  return beats.map((beat, index) => {
    const anchor = chosenAnchors[index];
    return {
      startTick: beat.startTick,
      endTick: beat.endTick,
      anchorFret: anchor,
      notes: assignFingersForAnchor(beat.notes, anchor),
      whammyPoints: beat.whammyPoints,
    };
  });
}
