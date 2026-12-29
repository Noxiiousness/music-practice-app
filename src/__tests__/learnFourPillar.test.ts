import { describe, expect, it } from 'vitest';
import {
  CHECKPOINT_MODULES,
  generateChallengeQueue,
  generateCheckpointTest,
  generateGuidedRound,
} from '../learn/learnCurriculum';
import {
  ACHIEVEMENT_IDS,
  AchievementCatalog,
  BossBarFinder,
  CheckpointRules,
  SpacedRepetitionEngine,
  StreakEngine,
  XpTierEngine,
} from '../learn/learnEngines';
import type { DrillItemStatRecord, StoredPracticeSession } from '../storage/db';

describe('SpacedRepetitionEngine', () => {
  it('ranks missed and slow items first and fades items with 5+ consecutive correct', () => {
    const now = 10_000_000_000;
    const stats: DrillItemStatRecord[] = [
      { itemId: 'mastered', category: 'TREBLE_CLEF', attempts: 10, correctCount: 10, consecutiveCorrect: 6, avgResponseMs: 500, lastSeenEpochMs: now },
      { itemId: 'medium', category: 'TREBLE_CLEF', attempts: 4, correctCount: 3, consecutiveCorrect: 2, avgResponseMs: 1200, lastSeenEpochMs: now - 86_400_000 },
      { itemId: 'weak', category: 'BASS_CLEF', attempts: 5, correctCount: 1, consecutiveCorrect: 0, avgResponseMs: 3200, lastSeenEpochMs: now - 2 * 86_400_000 },
    ];
    const ordered = SpacedRepetitionEngine.orderByWeakness(stats, now);
    expect(ordered.map((s) => s.itemId)).toEqual(['weak', 'medium', 'mastered']);
  });
});

describe('StreakEngine & XpTierEngine', () => {
  it('earns 1 freeze at 7-day streak, consumes on 1 missed day, and resets when none left', () => {
    let state = {
      todaySeconds: 0,
      lastActiveEpochDay: 0,
      currentStreakDays: 0,
      bestStreakDays: 0,
      streakFreezesAvailable: 0,
      lastFreezeAwardMilestone: 0,
    };
    for (let day = 1; day <= 7; day++) {
      state = StreakEngine.applyPracticeActivity(state, 600, day);
    }
    expect(state.currentStreakDays).toBe(7);
    expect(state.streakFreezesAvailable).toBe(1);

    // Same day accumulates seconds without double-awarding freeze
    state = StreakEngine.applyPracticeActivity(state, 300, 7);
    expect(state.todaySeconds).toBe(900);
    expect(state.streakFreezesAvailable).toBe(1);

    // Miss day 8 -> consumes freeze on day 9
    state = StreakEngine.applyPracticeActivity(state, 600, 9);
    expect(state.currentStreakDays).toBe(8);
    expect(state.streakFreezesAvailable).toBe(0);

    // Miss day 10 with 0 freezes -> resets to 1
    state = StreakEngine.applyPracticeActivity(state, 600, 11);
    expect(state.currentStreakDays).toBe(1);
    expect(state.bestStreakDays).toBe(8);
  });

  it('maps XP tier thresholds accurately', () => {
    expect(XpTierEngine.resolveTier(0).label).toBe('Beginner');
    expect(XpTierEngine.resolveTier(300).label).toBe('Player');
    expect(XpTierEngine.resolveTier(1000).label).toBe('Reader');
    expect(XpTierEngine.resolveTier(2500).label).toBe('Performer');
    expect(XpTierEngine.resolveTier(5000).label).toBe('Virtuoso');
    expect(XpTierEngine.progressToNextTier(5000)).toBe(1);
  });
});

describe('Checkpoints, Achievements & Boss Bar', () => {
  it('requires 90% to pass checkpoint and awards bonus XP once', () => {
    const fail = CheckpointRules.evaluateCheckpoint(undefined, 'TREBLE_CLEF', 1, 89, 1000);
    expect(fail.updated.passed).toBe(false);
    expect(fail.bonusXpAwarded).toBe(0);

    const pass = CheckpointRules.evaluateCheckpoint(fail.updated, 'TREBLE_CLEF', 1, 90, 2000);
    expect(pass.updated.passed).toBe(true);
    expect(pass.newlyPassed).toBe(true);
    expect(pass.bonusXpAwarded).toBe(CheckpointRules.CHECKPOINT_BONUS_XP);

    const retake = CheckpointRules.evaluateCheckpoint(pass.updated, 'TREBLE_CLEF', 1, 100, 3000);
    expect(retake.newlyPassed).toBe(false);
    expect(retake.bonusXpAwarded).toBe(0);
    expect(retake.updated.bestScorePercent).toBe(100);
  });

  it('evaluates achievement unlock thresholds and picks lowest-accuracy Boss Bar', () => {
    const blitz = AchievementCatalog.defaultCatalog().find((a) => a.id === ACHIEVEMENT_IDS.BLITZ_MASTER)!;
    const partial = AchievementCatalog.evaluateProgress(blitz, 15, 1000);
    expect(partial.unlockedAtEpochMs).toBeNull();
    const unlocked = AchievementCatalog.evaluateProgress(partial, 30, 2000);
    expect(unlocked.unlockedAtEpochMs).toBe(2000);
    expect(unlocked.currentValue).toBe(25);

    const sessions: StoredPracticeSession[] = [
      {
        id: 's1', songId: 'song-1', songTitle: 'Etude', instrument: 'GUITAR',
        practicedAtEpochMs: 5000, durationSeconds: 120, targetBpm: 110, accuracyPercent: 72,
        barHeatmapData: '1:5,0,0|2:1,0,4|3:4,1,0',
      },
    ];
    const boss = BossBarFinder.findLowestAccuracyBossBar(sessions);
    expect(boss?.songId).toBe('song-1');
    expect(boss?.barNumber).toBe(2);
    expect(boss?.accuracyPercent).toBe(20);
  });

  it('generates Ear Training, 20-Q checkpoints, and Challenge queues cleanly', () => {
    const ear = generateGuidedRound('EAR_TRAINING', 'MIDDLE_C_TO_G', 'PIANO', 10);
    expect(ear).toHaveLength(10);
    expect(ear.every((q) => q.options.includes(q.correctAnswer))).toBe(true);

    for (const cp of CHECKPOINT_MODULES) {
      const testQs = generateCheckpointTest(cp.id, 20);
      expect(testQs).toHaveLength(20);
    }
    expect(generateChallengeQueue(60)).toHaveLength(60);
  });
});
