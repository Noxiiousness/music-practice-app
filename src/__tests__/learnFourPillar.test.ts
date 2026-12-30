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
  WarmUpStreakEngine,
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

  it('migrates legacy achievements non-destructively and evaluates Bronze/Silver/Gold + new badges', () => {
    const catalog = AchievementCatalog.defaultCatalog();
    expect(catalog.length).toBe(40);

    const multi = catalog.find((a) => a.id === ACHIEVEMENT_IDS.MULTI_INSTRUMENTALIST)!;
    const poly = catalog.find((a) => a.id === ACHIEVEMENT_IDS.POLYMATH_ORCHESTRA)!;
    const full = catalog.find((a) => a.id === ACHIEVEMENT_IDS.FULL_BAND_MASTER)!;
    expect(multi.tier).toBe('BRONZE');
    expect(multi.targetValue).toBe(3);
    expect(poly.tier).toBe('SILVER');
    expect(poly.targetValue).toBe(5);
    expect(full.tier).toBe('GOLD');
    expect(full.targetValue).toBe(9);

    const nav = catalog.find((a) => a.id === ACHIEVEMENT_IDS.GHOST_BUSTER)!;
    expect(nav.title).toBe('Fretboard Navigator');

    // Legacy user had First Chord & Ghost Buster unlocked; new IDs must default to locked (0)
    const legacySaved = [
      { id: ACHIEVEMENT_IDS.FIRST_CHORD, title: 'First Chord', description: 'Old', category: 'MILESTONE' as const, targetValue: 1, currentValue: 1, unlockedAtEpochMs: 12345 },
      { id: ACHIEVEMENT_IDS.GHOST_BUSTER, title: 'Ghost Buster', description: 'Old', category: 'SKILL' as const, targetValue: 1, currentValue: 1, unlockedAtEpochMs: 67890 },
    ];
    const { merged, addedOrUpdated } = AchievementCatalog.mergeWithCatalog(legacySaved);
    expect(merged.length).toBe(40);
    expect(addedOrUpdated.length).toBeGreaterThanOrEqual(38);
    expect(merged.find((a) => a.id === ACHIEVEMENT_IDS.FIRST_CHORD)?.unlockedAtEpochMs).toBe(12345);
    expect(merged.find((a) => a.id === ACHIEVEMENT_IDS.GHOST_BUSTER)).toMatchObject({
      title: 'Fretboard Navigator',
      currentValue: 1,
      unlockedAtEpochMs: 67890,
    });
    for (const newId of [
      ACHIEVEMENT_IDS.FIRST_SHAPES,
      ACHIEVEMENT_IDS.SKILL_BUILDER,
      ACHIEVEMENT_IDS.CROSS_TRAINER,
      ACHIEVEMENT_IDS.NO_WEAK_SPOTS,
      ACHIEVEMENT_IDS.WARMUP_ROUTINE,
      ACHIEVEMENT_IDS.FRIENDLY_RIVALRY,
      ACHIEVEMENT_IDS.CHALLENGER_ACCEPTED,
      ACHIEVEMENT_IDS.HOME_CROWD,
    ]) {
      expect(merged.find((a) => a.id === newId)).toMatchObject({
        currentValue: 0,
        unlockedAtEpochMs: null,
      });
    }
    expect(merged.find((a) => a.id === ACHIEVEMENT_IDS.BLUES_HARP)).toMatchObject({
      currentValue: 0,
      targetValue: 20,
      unlockedAtEpochMs: null,
    });
    expect(merged.find((a) => a.id === ACHIEVEMENT_IDS.FOLDER_PRO)).toMatchObject({
      currentValue: 0,
      targetValue: 3,
      unlockedAtEpochMs: null,
    });

    // Multi-instrument minute counts
    const mkSes = (instrument: StoredPracticeSession['instrument'], mins: number, i: number): StoredPracticeSession => ({
      id: `ms-${i}`, songId: null, songTitle: 'S', instrument, practicedAtEpochMs: i, durationSeconds: mins * 60, targetBpm: 100, accuracyPercent: 90,
    });
    const sessions: StoredPracticeSession[] = [
      mkSes('GUITAR', 16, 1),
      mkSes('BASS', 15, 2),
      mkSes('UKULELE', 15, 3),
      mkSes('VIOLIN', 15, 4),
      mkSes('MANDOLIN', 15, 5),
      mkSes('PIANO', 10, 6),
      mkSes('DRUMS', 10, 7),
      mkSes('HARMONICA', 10, 8),
      mkSes('VOCALS', 10, 9),
    ];
    expect(AchievementCatalog.countInstrumentsAtMinutes(sessions, 15)).toBe(5);
    expect(AchievementCatalog.countInstrumentsAtMinutes(sessions, 10)).toBe(9);

    // Threshold checks
    const bluesHarp = catalog.find((a) => a.id === ACHIEVEMENT_IDS.BLUES_HARP)!;
    expect(AchievementCatalog.evaluateProgress(bluesHarp, 19, 500).unlockedAtEpochMs).toBeNull();
    expect(AchievementCatalog.evaluateProgress(bluesHarp, 20, 600).unlockedAtEpochMs).toBe(600);

    const folderPro = catalog.find((a) => a.id === ACHIEVEMENT_IDS.FOLDER_PRO)!;
    expect(AchievementCatalog.evaluateProgress(folderPro, 2, 500).unlockedAtEpochMs).toBeNull();
    expect(AchievementCatalog.evaluateProgress(folderPro, 3, 600).unlockedAtEpochMs).toBe(600);

    // Instrument skill drill progress (First Shapes, Skill Builder, Cross-Trainer)
    const skillProg = AchievementCatalog.evaluateSkillDrillProgress({
      GUITAR: ['guitar_open_chords', 'guitar_fretboard_finder', 'guitar_single_string_run', 'guitar_open_chords'],
      BASS: ['bass_root_fifth_octave'],
      VOCALS: ['vocals_sustained_hold'],
    });
    expect(skillProg.totalCompleted).toBe(5);
    expect(skillProg.maxDrillsOnSingleInstrument).toBe(3);
    expect(skillProg.distinctInstrumentsWithDrills).toBe(3);

    // Warm-Up 3-day consecutive streak
    let w = WarmUpStreakEngine.applyWarmUpCompletion(0, 0, 100);
    expect(w.warmupStreakDays).toBe(1);
    w = WarmUpStreakEngine.applyWarmUpCompletion(w.warmupStreakDays, w.lastWarmupEpochDay, 100); // same day
    expect(w.warmupStreakDays).toBe(1);
    w = WarmUpStreakEngine.applyWarmUpCompletion(w.warmupStreakDays, w.lastWarmupEpochDay, 101);
    expect(w.warmupStreakDays).toBe(2);
    w = WarmUpStreakEngine.applyWarmUpCompletion(w.warmupStreakDays, w.lastWarmupEpochDay, 102);
    expect(w.warmupStreakDays).toBe(3);
    w = WarmUpStreakEngine.applyWarmUpCompletion(w.warmupStreakDays, w.lastWarmupEpochDay, 105); // gap resets
    expect(w.warmupStreakDays).toBe(1);

    // Home Crowd active profiles (legacy undefined -> 'default' + 'dad' = 2)
    expect(
      AchievementCatalog.countActiveProfiles([
        mkSes('GUITAR', 5, 1),
        { ...mkSes('PIANO', 5, 2), profileId: 'dad' },
      ])
    ).toBe(2);
  });
});
