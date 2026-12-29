import type { DetectedNote } from './audioModels';
import type {
  ArcadeSessionSummary,
  BarAccuracyStat,
  BarTickRange,
  ExpectedBeatTarget,
  HitGrade,
  HitWindowConfig,
} from './practiceModels';

interface MutableBarCount {
  perfect: number;
  good: number;
  miss: number;
}

/**
 * Steady-clock Arcade / Tempo scoring engine ported from ArcadeScoringEngine.kt.
 */
export class ArcadeScoringEngine {
  private targets: ExpectedBeatTarget[];
  private scoredIndices = new Set<number>();
  private barStats = new Map<number, MutableBarCount>();

  perfectCount = 0;
  goodCount = 0;
  missCount = 0;
  comboStreak = 0;
  maxCombo = 0;

  constructor(targets: ExpectedBeatTarget[] = []) {
    this.targets = [...targets].sort((a, b) => a.startTick - b.startTick);
  }

  setTargets(newTargets: ExpectedBeatTarget[]): void {
    this.targets = [...newTargets].sort((a, b) => a.startTick - b.startTick);
    this.reset();
  }

  reset(): void {
    this.scoredIndices.clear();
    this.barStats.clear();
    this.perfectCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.comboStreak = 0;
    this.maxCombo = 0;
  }

  evaluateDetectedNote(
    note: DetectedNote,
    currentTick: number,
    effectiveBpm: number,
    hitWindow: HitWindowConfig
  ): HitGrade | null {
    if (this.targets.length === 0) return null;
    const msPerTick = this.msPerTick(effectiveBpm);
    const goodWindowTicks = hitWindow.goodMs / msPerTick;

    let bestIndex = -1;
    let bestDeltaMs = Infinity;

    for (let i = 0; i < this.targets.length; i++) {
      if (this.scoredIndices.has(i)) continue;
      const target = this.targets[i];
      const tickDelta = Math.abs(target.startTick - currentTick);
      if (tickDelta > goodWindowTicks) continue;

      const matches = target.expectedDrumLanes.length > 0
        ? Boolean(note.drumLane && target.expectedDrumLanes.includes(note.drumLane))
        : !note.drumLane && target.expectedMidis.includes(note.midiNote);
      if (!matches) continue;

      const deltaMs = tickDelta * msPerTick;
      if (deltaMs < bestDeltaMs) {
        bestDeltaMs = deltaMs;
        bestIndex = i;
      }
    }

    if (bestIndex === -1) return null;

    const target = this.targets[bestIndex];
    this.scoredIndices.add(bestIndex);
    const grade: HitGrade = bestDeltaMs <= hitWindow.perfectMs ? 'PERFECT' : 'GOOD';
    this.recordGrade(target.barIndex, grade);
    return grade;
  }

  sweepMissedTargets(
    currentTick: number,
    effectiveBpm: number,
    hitWindow: HitWindowConfig
  ): number {
    if (this.targets.length === 0) return 0;
    const msPerTick = this.msPerTick(effectiveBpm);
    const goodWindowTicks = hitWindow.goodMs / msPerTick;
    let newlyMissed = 0;

    for (let i = 0; i < this.targets.length; i++) {
      if (this.scoredIndices.has(i)) continue;
      const target = this.targets[i];
      if (currentTick - target.startTick > goodWindowTicks) {
        this.scoredIndices.add(i);
        this.recordGrade(target.barIndex, 'MISS');
        newlyMissed++;
      }
    }
    return newlyMissed;
  }

  currentAccuracyPercent(): number {
    const total = this.perfectCount + this.goodCount + this.missCount;
    if (total === 0) return 0;
    return ((this.perfectCount + this.goodCount) / total) * 100;
  }

  accuracyPercentForBarRange(startBarIndex: number, endBarIndex: number): number {
    let hit = 0;
    let total = 0;
    for (let barIdx = startBarIndex; barIdx <= endBarIndex; barIdx++) {
      const counts = this.barStats.get(barIdx);
      if (!counts) continue;
      hit += counts.perfect + counts.good;
      total += counts.perfect + counts.good + counts.miss;
    }
    return total === 0 ? 100 : (hit / total) * 100;
  }

  buildSummary(songTitle: string, barRanges: BarTickRange[], nowMs: number = Date.now()): ArcadeSessionSummary {
    const barHeatmap: BarAccuracyStat[] = Array.from(this.barStats.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([barIdx, counts]) => {
        const barNumber = barRanges.find((b) => b.barIndex === barIdx)?.barNumber ?? barIdx + 1;
        return {
          barNumber,
          perfectCount: counts.perfect,
          goodCount: counts.good,
          missCount: counts.miss,
        };
      });

    return {
      songTitle,
      accuracyPercent: this.currentAccuracyPercent(),
      perfectCount: this.perfectCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      maxCombo: this.maxCombo,
      barHeatmap,
      practicedAtEpochMillis: nowMs,
    };
  }

  private recordGrade(barIndex: number, grade: HitGrade): void {
    let counts = this.barStats.get(barIndex);
    if (!counts) {
      counts = { perfect: 0, good: 0, miss: 0 };
      this.barStats.set(barIndex, counts);
    }

    if (grade === 'PERFECT') {
      this.perfectCount++;
      counts.perfect++;
      this.comboStreak++;
      if (this.comboStreak > this.maxCombo) this.maxCombo = this.comboStreak;
    } else if (grade === 'GOOD') {
      this.goodCount++;
      counts.good++;
      this.comboStreak++;
      if (this.comboStreak > this.maxCombo) this.maxCombo = this.comboStreak;
    } else {
      this.missCount++;
      counts.miss++;
      this.comboStreak = 0;
    }
  }

  private msPerTick(effectiveBpm: number): number {
    return 60_000 / (Math.max(1, effectiveBpm) * 960);
  }

  static serializeBarHeatmap(stats: BarAccuracyStat[]): string {
    return stats
      .filter((s) => s.perfectCount + s.goodCount + s.missCount > 0)
      .map((s) => `${s.barNumber}:${s.perfectCount},${s.goodCount},${s.missCount}`)
      .join('|');
  }

  static deserializeBarHeatmap(raw: string): BarAccuracyStat[] {
    if (!raw.trim()) return [];
    const results: BarAccuracyStat[] = [];
    for (const entry of raw.split('|')) {
      const [barPart, countPart] = entry.split(':');
      if (!barPart || !countPart) continue;
      const barNumber = Number.parseInt(barPart, 10);
      const counts = countPart.split(',').map((c) => Number.parseInt(c, 10));
      if (Number.isNaN(barNumber) || counts.length !== 3 || counts.some(Number.isNaN)) continue;
      results.push({
        barNumber,
        perfectCount: counts[0],
        goodCount: counts[1],
        missCount: counts[2],
      });
    }
    return results;
  }
}
