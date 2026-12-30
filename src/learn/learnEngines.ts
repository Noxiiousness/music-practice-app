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

export const ALL_TRACKED_INSTRUMENTS = [
  'GUITAR',
  'BASS',
  'UKULELE',
  'VIOLIN',
  'MANDOLIN',
  'PIANO',
  'DRUMS',
  'HARMONICA',
  'VOCALS',
] as const;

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
  POLYMATH_ORCHESTRA: 'polymath_orchestra',
  FULL_BAND_MASTER: 'full_band_master',
  SAFE_KEEPING: 'safe_keeping',
  FOLDER_PRO: 'folder_pro',
  CHAMELEON: 'chameleon',
  SIGHT_READER_1: 'sight_reader_1',
  SIGHT_READER_2: 'sight_reader_2',
  SIGHT_READER_3: 'sight_reader_3',
  CLEAN_SWEEP: 'clean_sweep',
  SPEED_DEMON: 'speed_demon',
  NO_LOOK_LEARNER: 'no_look_learner',
  GHOST_BUSTER: 'ghost_buster',
  BLITZ_MASTER: 'blitz_master',
  LOW_END_FOUNDATION: 'low_end_foundation',
  ISLAND_VIBES: 'island_vibes',
  NO_FRETS_NO_PROBLEM: 'no_frets_no_problem',
  DOUBLE_COURSE: 'double_course',
  BLUES_HARP: 'blues_harp',
  PITCH_PERFECT: 'pitch_perfect',
  FIRST_SHAPES: 'first_shapes',
  SKILL_BUILDER: 'skill_builder',
  CROSS_TRAINER: 'cross_trainer',
  NO_WEAK_SPOTS: 'no_weak_spots',
  WARMUP_ROUTINE: 'warmup_routine',
  FRIENDLY_RIVALRY: 'friendly_rivalry',
  CHALLENGER_ACCEPTED: 'challenger_accepted',
  HOME_CROWD: 'home_crowd',
} as const;

export const WarmUpStreakEngine = {
  applyWarmUpCompletion(
    currentStreakDays: number,
    lastWarmUpEpochDay: number,
    todayEpochDay: number
  ): { warmupStreakDays: number; lastWarmupEpochDay: number } {
    if (lastWarmUpEpochDay <= 0) {
      return { warmupStreakDays: 1, lastWarmupEpochDay: todayEpochDay };
    }
    if (todayEpochDay <= lastWarmUpEpochDay) {
      return {
        warmupStreakDays: Math.max(1, currentStreakDays),
        lastWarmupEpochDay: lastWarmUpEpochDay,
      };
    }
    if (todayEpochDay - lastWarmUpEpochDay === 1) {
      return {
        warmupStreakDays: Math.max(0, currentStreakDays) + 1,
        lastWarmupEpochDay: todayEpochDay,
      };
    }
    return { warmupStreakDays: 1, lastWarmupEpochDay: todayEpochDay };
  },
};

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
      { id: ACHIEVEMENT_IDS.MULTI_INSTRUMENTALIST, title: 'Multi-Instrumentalist', description: 'Log 15+ min across 3 different instruments', category: 'MILESTONE', tier: 'BRONZE', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.POLYMATH_ORCHESTRA, title: 'Orchestra in One', description: 'Log 15+ min across 5 different instruments', category: 'MILESTONE', tier: 'SILVER', targetValue: 5, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.FULL_BAND_MASTER, title: 'Full Band Master', description: 'Log 10+ min on all 9 instrument modes', category: 'MILESTONE', tier: 'GOLD', targetValue: 9, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SAFE_KEEPING, title: 'Safe Keeping', description: 'Export a JSON backup of your library & practice history', category: 'MILESTONE', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.FOLDER_PRO, title: 'Folder Pro', description: 'Import 3+ new tab files at once via Watch Folder / Batch Scan', category: 'MILESTONE', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.CHAMELEON, title: 'Chameleon', description: 'Switch Acoustic/Electric guitar or practice an alternate tuning/capo', category: 'MILESTONE', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },

      { id: ACHIEVEMENT_IDS.SIGHT_READER_1, title: 'Sight-Reader I', description: 'Pass the Treble Clef checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SIGHT_READER_2, title: 'Sight-Reader II', description: 'Pass the Bass Clef checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SIGHT_READER_3, title: 'Sight-Reader III', description: 'Pass the Grand Staff checkpoint at 90%+', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.CLEAN_SWEEP, title: 'Clean Sweep', description: 'Finish an Arcade Mode run with 0 misses', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SPEED_DEMON, title: 'Speed Demon', description: 'Auto speed-up an A-B Loop from 0.5x to 1.0x', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.NO_LOOK_LEARNER, title: 'No-Look Learner', description: 'Complete 10 Note-to-Instrument Qs via mic/MIDI only', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.GHOST_BUSTER, title: 'Fretboard Navigator', description: 'Finish a song section with Next-Note Guide & Ghost Hand off', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.BLITZ_MASTER, title: 'Blitz Master', description: 'Score 25+ correct in 60-Second Blitz', category: 'SKILL', targetValue: 25, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.LOW_END_FOUNDATION, title: 'Low-End Foundation', description: 'Complete a Bass (4- or 5-String) section at 85%+ accuracy', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.ISLAND_VIBES, title: 'Island Vibes', description: 'Complete a song or drill on Ukulele', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.NO_FRETS_NO_PROBLEM, title: 'No Frets, No Problem', description: 'Complete a Violin section with Beginner Finger Tapes off', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.DOUBLE_COURSE, title: 'Double-Course', description: 'Complete a song section on Mandolin', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.BLUES_HARP, title: 'Blues Harp', description: 'Hit 20+ accurate Blow/Draw notes in a row on Harmonica via mic', category: 'SKILL', targetValue: 20, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.PITCH_PERFECT, title: 'Pitch Perfect', description: 'Complete a Vocals melody track at 85%+ pitch accuracy', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.FIRST_SHAPES, title: 'First Shapes', description: 'Complete an Instrument Skill drill on any instrument', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.SKILL_BUILDER, title: 'Skill Builder', description: 'Complete 3 different Instrument Skill drills on the same instrument', category: 'SKILL', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.CROSS_TRAINER, title: 'Cross-Trainer', description: 'Complete an Instrument Skill drill on 3 different instruments', category: 'SKILL', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.NO_WEAK_SPOTS, title: 'No-Weak-Spots', description: 'Clear 5 items from your Weak Spots queue in one session', category: 'SKILL', targetValue: 5, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.WARMUP_ROUTINE, title: 'Warm-Up Routine', description: 'Complete the Daily 5-Minute Warm-Up 3 days in a row', category: 'MILESTONE', targetValue: 3, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.FRIENDLY_RIVALRY, title: 'Friendly Rivalry', description: 'Share a #challenge link or PNG Score Card at least once', category: 'MILESTONE', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.CHALLENGER_ACCEPTED, title: 'Challenger Accepted', description: 'Open and complete a shared #challenge at 80%+ accuracy (or beat it)', category: 'SKILL', targetValue: 1, currentValue: 0, unlockedAtEpochMs: null },
      { id: ACHIEVEMENT_IDS.HOME_CROWD, title: 'Home Crowd', description: 'Play a song or drill on 2 different local Family Profiles', category: 'MILESTONE', targetValue: 2, currentValue: 0, unlockedAtEpochMs: null },
    ];
  },

  /**
   * Non-destructive migration: preserves existing unlocked timestamps and progress,
   * refreshes catalog metadata/labels, and adds any newly introduced IDs as locked.
   */
  mergeWithCatalog(saved: AchievementRecord[]): {
    merged: AchievementRecord[];
    addedOrUpdated: AchievementRecord[];
  } {
    const byId = new Map(saved.map((r) => [r.id, r]));
    const defaults = this.defaultCatalog();
    const addedOrUpdated: AchievementRecord[] = [];
    const merged: AchievementRecord[] = [];

    for (const def of defaults) {
      const existing = byId.get(def.id);
      if (!existing) {
        merged.push({ ...def });
        addedOrUpdated.push({ ...def });
        continue;
      }
      const next: AchievementRecord = {
        ...def,
        currentValue: Math.max(0, existing.currentValue ?? 0),
        unlockedAtEpochMs: existing.unlockedAtEpochMs ?? null,
      };
      if (
        next.title !== existing.title ||
        next.description !== existing.description ||
        next.category !== existing.category ||
        next.tier !== existing.tier ||
        next.targetValue !== existing.targetValue
      ) {
        addedOrUpdated.push(next);
      }
      merged.push(next);
      byId.delete(def.id);
    }

    // Preserve any legacy unknown IDs rather than dropping user records
    for (const leftover of byId.values()) {
      merged.push(leftover);
    }

    return { merged, addedOrUpdated };
  },

  countInstrumentsAtMinutes(
    sessions: StoredPracticeSession[],
    minMinutes: number
  ): number {
    const secondsByInst = new Map<string, number>();
    for (const s of sessions) {
      secondsByInst.set(s.instrument, (secondsByInst.get(s.instrument) ?? 0) + Math.max(0, s.durationSeconds));
    }
    let count = 0;
    for (const inst of ALL_TRACKED_INSTRUMENTS) {
      if (Math.floor((secondsByInst.get(inst) ?? 0) / 60) >= minMinutes) {
        count++;
      }
    }
    return count;
  },

  evaluateSkillDrillProgress(
    completedByInstrument: Record<string, string[]> | undefined
  ): {
    totalCompleted: number;
    maxDrillsOnSingleInstrument: number;
    distinctInstrumentsWithDrills: number;
  } {
    let totalCompleted = 0;
    let maxDrillsOnSingleInstrument = 0;
    let distinctInstrumentsWithDrills = 0;
    if (!completedByInstrument) {
      return { totalCompleted, maxDrillsOnSingleInstrument, distinctInstrumentsWithDrills };
    }
    for (const list of Object.values(completedByInstrument)) {
      if (!Array.isArray(list)) continue;
      const uniqueCount = new Set(list.filter((id) => typeof id === 'string' && id.trim().length > 0)).size;
      if (uniqueCount > 0) {
        distinctInstrumentsWithDrills += 1;
        totalCompleted += uniqueCount;
        if (uniqueCount > maxDrillsOnSingleInstrument) {
          maxDrillsOnSingleInstrument = uniqueCount;
        }
      }
    }
    return { totalCompleted, maxDrillsOnSingleInstrument, distinctInstrumentsWithDrills };
  },

  countActiveProfiles(allSessions: StoredPracticeSession[]): number {
    const profileIds = new Set<string>();
    for (const s of allSessions) {
      const pid = s.profileId && s.profileId.trim() ? s.profileId.trim() : 'default';
      profileIds.add(pid);
    }
    return profileIds.size;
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
