import { ArcadeScoringEngine } from '../engine/ArcadeScoringEngine';
import { barAccuracyPercent } from '../engine/practiceModels';
import type {
  AchievementRecord,
  DrillItemStatRecord,
  StoredPracticeSession,
  TestCheckpointRecord,
} from '../storage/db';

export interface XpTierInfo {
  id: 'BEGINNER' | 'PLAYER' | 'READER' | 'PERFORMER' | 'VIRTUOSO';
  label: string;
  minXp: number;
  nextTierXp: number | null;
}

export const XP_TIERS: XpTierInfo[] = [
  { id: 'BEGINNER', label: 'Beginner', minXp: 0, nextTierXp: 300 },
  { id: 'PLAYER', label: 'Player', minXp: 300, nextTierXp: 1000 },
  { id: 'READER', label: 'Reader', minXp: 1000, nextTierXp: 2500 },
  { id: 'PERFORMER', label: 'Performer', minXp: 2500, nextTierXp: 5000 },
  { id: 'VIRTUOSO', label: 'Virtuoso', minXp: 5000, nextTierXp: null },
];

export const XpTierEngine = {
  resolveTier(totalXp: number): XpTierInfo {
    const safe = Math.max(0, totalXp);
    for (let i = XP_TIERS.length - 1; i >= 0; i--) {
      if (safe >= XP_TIERS[i].minXp) return XP_TIERS[i];
    }
    return XP_TIERS[0];
  },

  progressToNextTier(totalXp: number): number {
    const safe = Math.max(0, totalXp);
    const tier = this.resolveTier(safe);
    if (tier.nextTierXp === null) return 1;
    const span = Math.max(1, tier.nextTierXp - tier.minXp);
    return Math.max(0, Math.min(1, (safe - tier.minXp) / span));
  },
};

export interface StreakState {
  todaySeconds: number;
  lastActiveEpochDay: number;
  currentStreakDays: number;
  bestStreakDays: number;
  streakFreezesAvailable: number;
  lastFreezeAwardMilestone: number;
}

export function currentEpochDay(date: Date = new Date()): number {
  const localMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor(localMidnight.getTime() / 86_400_000);
}

export const StreakEngine = {
  applyPracticeActivity(
    current: StreakState,
    addedSeconds: number,
    todayEpochDay: number
  ): StreakState {
    const safeAdded = Math.max(0, addedSeconds);
    if (safeAdded === 0 && current.lastActiveEpochDay === todayEpochDay) return current;

    let nextStreak: number;
    let nextTodaySeconds: number;
    let nextFreezes = Math.max(0, current.streakFreezesAvailable);
    let nextLastMilestone = Math.max(0, current.lastFreezeAwardMilestone);

    if (current.lastActiveEpochDay <= 0) {
      nextStreak = 1;
      nextTodaySeconds = safeAdded;
      nextLastMilestone = 0;
    } else if (todayEpochDay <= current.lastActiveEpochDay) {
      nextStreak = Math.max(1, current.currentStreakDays);
      nextTodaySeconds = current.todaySeconds + safeAdded;
    } else if (todayEpochDay - current.lastActiveEpochDay === 1) {
      nextStreak = Math.max(0, current.currentStreakDays) + 1;
      nextTodaySeconds = safeAdded;
    } else if (todayEpochDay - current.lastActiveEpochDay === 2 && nextFreezes > 0) {
      nextFreezes -= 1;
      nextStreak = Math.max(0, current.currentStreakDays) + 1;
      nextTodaySeconds = safeAdded;
    } else {
      nextStreak = 1;
      nextTodaySeconds = safeAdded;
      nextLastMilestone = 0;
    }

    const milestone = Math.floor(nextStreak / 7) * 7;
    if (milestone >= 7 && milestone > nextLastMilestone) {
      nextFreezes += 1;
      nextLastMilestone = milestone;
    }

    return {
      todaySeconds: nextTodaySeconds,
      lastActiveEpochDay: Math.max(current.lastActiveEpochDay, todayEpochDay),
      currentStreakDays: nextStreak,
      bestStreakDays: Math.max(current.bestStreakDays, nextStreak),
      streakFreezesAvailable: nextFreezes,
      lastFreezeAwardMilestone: nextLastMilestone,
    };
  },

  effectiveTodaySeconds(current: StreakState, todayEpochDay: number): number {
    return current.lastActiveEpochDay === todayEpochDay ? current.todaySeconds : 0;
  },
};

export const SpacedRepetitionEngine = {
  priorityScore(stat: DrillItemStatRecord, nowEpochMs: number): number {
    const accuracy = stat.attempts <= 0 ? 0 : stat.correctCount / stat.attempts;
    const errorWeight = (1 - accuracy) * 80;
    const slowBonus = Math.max(0, Math.min(25, stat.avgResponseMs / 250));
    const daysSince = stat.lastSeenEpochMs <= 0
      ? 0
      : Math.max(0, Math.min(14, (nowEpochMs - stat.lastSeenEpochMs) / 86_400_000));
    const recencyBoost = daysSince * 4;

    let masteryAdj: number;
    if (stat.consecutiveCorrect >= 5) {
      masteryAdj = -150 - (stat.consecutiveCorrect - 5) * 15;
    } else if (stat.consecutiveCorrect === 0) {
      masteryAdj = 120;
    } else {
      masteryAdj = (5 - stat.consecutiveCorrect) * 12;
    }

    return masteryAdj + errorWeight + slowBonus + recencyBoost;
  },

  orderByWeakness(stats: DrillItemStatRecord[], nowEpochMs: number): DrillItemStatRecord[] {
    return [...stats].sort((a, b) => this.priorityScore(b, nowEpochMs) - this.priorityScore(a, nowEpochMs));
  },
};

export const CheckpointRules = {
  PASS_THRESHOLD_PERCENT: 90,
  CHECKPOINT_BONUS_XP: 150,

  evaluateCheckpoint(
    existing: TestCheckpointRecord | undefined,
    moduleId: string,
    tier: number,
    scorePercent: number,
    nowEpochMs: number
  ): { updated: TestCheckpointRecord; newlyPassed: boolean; bonusXpAwarded: number } {
    const clamped = Math.max(0, Math.min(100, Math.round(scorePercent)));
    const passedNow = clamped >= this.PASS_THRESHOLD_PERCENT;
    const wasPassed = existing?.passed === true;
    const newlyPassed = passedNow && !wasPassed;

    return {
      updated: {
        key: `${moduleId}_${tier}`,
        moduleId,
        tier,
        bestScorePercent: Math.max(existing?.bestScorePercent ?? 0, clamped),
        passed: wasPassed || passedNow,
        completedAtEpochMs: nowEpochMs,
      },
      newlyPassed,
      bonusXpAwarded: newlyPassed ? this.CHECKPOINT_BONUS_XP : 0,
    };
  },
};

export interface BossBarTarget {
  songId: string | null;
  songTitle: string;
  barNumber: number;
  accuracyPercent: number;
}

export const BossBarFinder = {
  findLowestAccuracyBossBar(sessions: StoredPracticeSession[]): BossBarTarget | null {
    let worst: BossBarTarget | null = null;
    for (const session of sessions) {
      if (!session.barHeatmapData) continue;
      const bars = ArcadeScoringEngine.deserializeBarHeatmap(session.barHeatmapData);
      for (const bar of bars) {
        const total = bar.perfectCount + bar.goodCount + bar.missCount;
        if (total <= 0) continue;
        const pct = Math.round(barAccuracyPercent(bar));
        if (!worst || pct < worst.accuracyPercent) {
          worst = {
            songId: session.songId,
            songTitle: session.songTitle,
            barNumber: bar.barNumber,
            accuracyPercent: pct,
          };
        }
      }
    }
    return worst;
  },
};

export const ACHIEVEMENT_IDS = {
  FIRST_CHORD: 'first_chord',
  STREAK_7: 'streak_7',
  STREAK_30: 'streak_30',
  STREAK_100: 'streak_100',
  TIME_1H: 'time_1h',
  TIME_5H: 'time_5h',
  TIME_10H: 'time_10h',
  TIME_25H: 'time_25h',
  TIME_100H: 'time_100h',
  LIBRARY_5: 'library_5',
  LIBRARY_20: 'library_20',
  LIBRARY_50: 'library_50',
  MULTI_INSTRUMENTALIST: 'multi_instrumentalist',
  SIGHT_READER_1: 'sight_reader_1',
  SIGHT_READER_2: 'sight_reader_2',
  SIGHT_READER_3: 'sight_reader_3',
  CLEAN_SWEEP: 'clean_sweep',
  SPEED_DEMON: 'speed_demon',
  NO_LOOK_LEARNER: 'no_look_learner',
  GHOST_BUSTER: 'ghost_buster',
  BLITZ_MASTER: 'blitz_master',
} as const;

export const AchievementCatalog = {
  defaultCatalog(): AchievementRecord[] {
    return [
      { id: ACHIEVEMENT_IDS.FIRST_CHORD, title: 'First Chord', description: 'Complete your first session or drill', category: 'MILESTONE', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.STREAK_7, title: '7-Day Streak', description: 'Practice 7 days in a row', category: 'MILESTONE', targetValue: 7, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.STREAK_30, title: '30-Day Streak', description: 'Practice 30 days in a row', category: 'MILESTONE', targetValue: 30, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.STREAK_100, title: '100-Day Streak', description: 'Practice 100 days in a row', category: 'MILESTONE', targetValue: 100, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.TIME_1H, title: '1 Hour Logged', description: 'Reach 60 active practice minutes', category: 'MILESTONE', targetValue: 60, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.TIME_5H, title: '5 Hours Logged', description: 'Reach 5 active practice hours', category: 'MILESTONE', targetValue: 300, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.TIME_10H, title: '10 Hours Logged', description: 'Reach 10 active practice hours', category: 'MILESTONE', targetValue: 600, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.TIME_25H, title: '25 Hours Logged', description: 'Reach 25 active practice hours', category: 'MILESTONE', targetValue: 1500, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.TIME_100H, title: '100 Hours Logged', description: 'Reach 100 active practice hours', category: 'MILESTONE', targetValue: 6000, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.LIBRARY_5, title: 'Library Builder I', description: 'Import 5 scores into your Library', category: 'MILESTONE', targetValue: 5, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.LIBRARY_20, title: 'Library Builder II', description: 'Import 20 scores into your Library', category: 'MILESTONE', targetValue: 20, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.LIBRARY_50, title: 'Library Builder III', description: 'Import 50 scores into your Library', category: 'MILESTONE', targetValue: 50, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.MULTI_INSTRUMENTALIST, title: 'Multi-Instrumentalist', description: 'Log 15+ min on Guitar, Piano, and Drums', category: 'MILESTONE', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },

      { id: ACHIEVEMENT_IDS.SIGHT_READER_1, title: 'Sight-Reader I', description: 'Pass the Treble Clef checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SIGHT_READER_2, title: 'Sight-Reader II', description: 'Pass the Bass Clef checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SIGHT_READER_3, title: 'Sight-Reader III', description: 'Pass the Grand Staff checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.CLEAN_SWEEP, title: 'Clean Sweep', description: 'Finish an Arcade Mode run with 0 misses', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SPEED_DEMON, title: 'Speed Demon', description: 'Auto speed-up an A-B Loop from 0.5x to 1.0x', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.NO_LOOK_LEARNER, title: 'No-Look Learner', description: 'Complete 10 Note-to-Instrument Qs via mic/MIDI only', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.GHOST_BUSTER, title: 'Ghost Buster', description: 'Finish a section with Ghost Hand & Finger Numbers off', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.BLITZ_MASTER, title: 'Blitz Master', description: 'Score 25+ correct in 60-Second Blitz', category: 'SKILL', targetValue: 25, currentValue: 0, unlockedAtEpochMs: null },
    ];
  },

  evaluateProgress(
    existing: AchievementRecord,
    newValue: number,
    nowEpochMs: number
  ): AchievementRecord {
    const clamped = Math.max(0, Math.min(existing.targetValue, Math.max(existing.currentValue, newValue)));
    const unlockedAt = existing.unlockedAtEpochMs !== null
      ? existing.unlockedAtEpochMs
      : clamped >= existing.targetValue
        ? nowEpochMs
        : null;
    return {
      ...existing,
      currentValue: clamped,
      unlockedAtEpochMs: unlockedAt,
    };
  },
};
