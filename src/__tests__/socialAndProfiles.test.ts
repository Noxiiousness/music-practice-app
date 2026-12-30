import { describe, expect, it } from 'vitest';
import {
  buildChallengeUrl,
  decodeChallengeHash,
  encodeChallengeHash,
  formatChallengeBannerText,
  type ChallengePayload,
} from '../social/challengeShare';
import type { StoredPracticeSession } from '../storage/db';
import {
  computeHeadToHeadLeaderboard,
  DEFAULT_PROFILE_ID,
  type UserProfile,
} from '../storage/profiles';

describe('challengeShare URL encoding & formatting', () => {
  it('round-trips Arcade, Boss Bar, and Blitz payloads including Unicode titles', () => {
    const cases: ChallengePayload[] = [
      {
        mode: 'ARCADE',
        songTitle: 'Café Del Mar — Etúde #1',
        instrument: 'Guitar',
        barStart: 1,
        barEnd: 16,
        speed: 0.9,
        accuracy: 96,
        maxCombo: 42,
        challengerName: 'Sarah 🎸',
        date: '30-12-2026',
      },
      {
        mode: 'BOSS_BAR',
        songTitle: 'Sweet Child Solo',
        instrument: 'Guitar',
        barStart: 24,
        barEnd: 28,
        speed: 0.75,
        accuracy: 91,
        maxCombo: 19,
        challengerName: 'Dad',
        date: '30-12-2026',
      },
      {
        mode: 'BLITZ',
        songTitle: '60-Second Blitz',
        instrument: 'All-Round',
        barStart: 1,
        barEnd: 1,
        speed: 1.0,
        accuracy: 88,
        maxCombo: 15,
        challengerName: 'Daughter',
        date: '30-12-2026',
        blitzScore: 31,
      },
    ];

    for (const payload of cases) {
      const hash = encodeChallengeHash(payload);
      expect(hash.startsWith('#challenge=')).toBe(true);
      expect(hash.length).toBeLessThan(350);
      expect(hash).not.toContain('fileBytes');
      expect(hash).not.toContain('alphaTex');

      const decoded = decodeChallengeHash(hash);
      expect(decoded).toEqual(payload);

      const fullUrl = buildChallengeUrl(payload, 'https://example.github.io/music-practice-app/#old');
      expect(fullUrl).toBe(`https://example.github.io/music-practice-app/${hash}`);
      expect(decodeChallengeHash(fullUrl)).toEqual(payload);
    }
  });

  it('rejects malformed or out-of-range challenge hashes safely', () => {
    expect(decodeChallengeHash('')).toBeNull();
    expect(decodeChallengeHash('#other=abc')).toBeNull();
    expect(decodeChallengeHash('#challenge=!!!not-base64!!!')).toBeNull();
    expect(decodeChallengeHash('#challenge=e30')).toBeNull(); // {}
    expect(decodeChallengeHash('#challenge=eyJ0IjoiWCIsImQiOiIwMS0wMS0yMDI2IiwiYWMiOjE1MCwic3AiOjEuMCwiYnMiOjEsImJlIjoxLCJtYyI6MH0')).toBeNull(); // accuracy > 100
  });

  it('formats banner text cleanly for Arcade/Boss Bar and Blitz', () => {
    expect(
      formatChallengeBannerText({
        mode: 'ARCADE',
        songTitle: 'Wonderwall',
        instrument: 'Guitar',
        barStart: 4,
        barEnd: 8,
        speed: 1.0,
        accuracy: 95,
        maxCombo: 30,
        challengerName: 'Dad',
        date: '30-12-2026',
      })
    ).toBe("Challenge: Beat Dad's 95% on Wonderwall (Bars 4–8 at 1.0x)!");

    expect(
      formatChallengeBannerText({
        mode: 'BOSS_BAR',
        songTitle: 'Etude',
        instrument: 'Piano',
        barStart: 12,
        barEnd: 12,
        speed: 0.8,
        accuracy: 92,
        maxCombo: 14,
        challengerName: 'Sarah',
        date: '30-12-2026',
      })
    ).toBe("Challenge: Beat Sarah's 92% on Etude (Bar 12 at 0.8x)!");

    expect(
      formatChallengeBannerText({
        mode: 'BLITZ',
        songTitle: '60-Second Blitz',
        instrument: 'All-Round',
        barStart: 1,
        barEnd: 1,
        speed: 1.0,
        accuracy: 90,
        maxCombo: 12,
        challengerName: 'Mia',
        date: '30-12-2026',
        blitzScore: 28,
      })
    ).toBe("Challenge: Beat Mia's 28 pts in 60-Second Blitz!");
  });
});

describe('computeHeadToHeadLeaderboard', () => {
  const profiles: UserProfile[] = [
    { id: DEFAULT_PROFILE_ID, name: 'Player 1', color: '#38BDF8', createdAtEpochMs: 1 },
    { id: 'dad', name: 'Dad', color: '#34D399', createdAtEpochMs: 2 },
    { id: 'daughter', name: 'Daughter', color: '#F472B6', createdAtEpochMs: 3 },
  ];

  const sessions: StoredPracticeSession[] = [
    // Legacy session without profileId should roll up into 'default'
    {
      id: 's1',
      songId: 'song-a',
      songTitle: 'Neon Etude',
      instrument: 'GUITAR',
      practicedAtEpochMs: 1000,
      durationSeconds: 120,
      targetBpm: 100,
      accuracyPercent: 92,
      maxCombo: 25,
      playbackSpeed: 1.0,
    },
    {
      id: 's2',
      songId: 'song-a',
      songTitle: 'Neon Etude',
      instrument: 'GUITAR',
      practicedAtEpochMs: 2000,
      durationSeconds: 120,
      targetBpm: 120,
      accuracyPercent: 97,
      maxCombo: 18,
      playbackSpeed: 1.2,
      profileId: 'dad',
    },
    // Fast but sloppy run (60% accuracy) should NOT count as fastest clean speed
    {
      id: 's3',
      songId: 'song-a',
      songTitle: 'Neon Etude',
      instrument: 'GUITAR',
      practicedAtEpochMs: 3000,
      durationSeconds: 90,
      targetBpm: 150,
      accuracyPercent: 60,
      maxCombo: 40,
      playbackSpeed: 1.5,
      profileId: 'daughter',
    },
    {
      id: 's4',
      songId: 'song-b',
      songTitle: 'River Flows',
      instrument: 'PIANO',
      practicedAtEpochMs: 4000,
      durationSeconds: 180,
      targetBpm: 90,
      accuracyPercent: 94,
      maxCombo: 35,
      playbackSpeed: 1.0,
      profileId: 'daughter',
    },
  ];

  it('migrates legacy sessions to default and ranks overall & per-song leaders', () => {
    const summary = computeHeadToHeadLeaderboard(profiles, sessions, {
      [DEFAULT_PROFILE_ID]: 19,
      dad: 24,
      daughter: 33,
    });

    // Overall leaders
    expect(summary.overallLeaders.longestCombo?.profile.id).toBe('daughter');
    expect(summary.overallLeaders.longestCombo?.value).toBe(40);
    expect(summary.overallLeaders.fastestCleanSpeed?.profile.id).toBe('dad');
    expect(summary.overallLeaders.fastestCleanSpeed?.value).toBe(1.2);
    expect(summary.overallLeaders.blitzBest?.profile.id).toBe('daughter');
    expect(summary.overallLeaders.blitzBest?.value).toBe(33);

    // Default profile received legacy session s1
    const defaultCard = summary.profileCards.find((c) => c.profile.id === DEFAULT_PROFILE_ID)!;
    expect(defaultCard.totalSessions).toBe(1);
    expect(defaultCard.bestAccuracyPercent).toBe(92);
    expect(defaultCard.fastestCleanSpeed).toBe(1.0);

    // Per-song ranking for Neon Etude
    const neon = summary.perSongRankings.find((r) => r.songTitle === 'Neon Etude')!;
    expect(neon.entries.map((e) => e.profile.id)).toEqual(['dad', DEFAULT_PROFILE_ID, 'daughter']);
    expect(neon.entries[0].bestAccuracyPercent).toBe(97);
    expect(neon.entries[2].fastestCleanSpeed).toBeNull(); // 60% accuracy excluded from clean speed
  });
});
