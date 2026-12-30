import { AchievementCatalog, currentEpochDay } from '../learn/learnEngines';
import { todayIsoDayKey } from '../utils/dateFormatter';
import {
  getKvValue,
  setKvValue,
  type AchievementRecord,
  type AppSettings,
  type ChallengeRecord,
  type DrillItemStatRecord,
  type StoredPracticeSession,
  type TestCheckpointRecord,
} from './db';

export const DEFAULT_PROFILE_ID = 'default';
const PROFILES_STORAGE_KEY = 'music_practice_profiles_v1';
const PROFILES_KV_KEY = 'profiles_registry';
const PROFILE_SNAPSHOT_KV_PREFIX = 'profile_progress_';

export const PROFILE_COLOR_SWATCHES = [
  '#38BDF8',
  '#F472B6',
  '#34D399',
  '#F59E0B',
  '#A78BFA',
  '#FB7185',
] as const;

export const QUICK_PROFILE_PRESETS = [
  { name: 'Dad', color: '#38BDF8' },
  { name: 'Daughter', color: '#F472B6' },
  { name: 'Guest', color: '#34D399' },
] as const;

export interface UserProfile {
  id: string;
  name: string;
  color: string;
  createdAtEpochMs: number;
}

export interface ProfilesRegistry {
  profiles: UserProfile[];
  activeProfileId: string;
}

export interface ProfileProgressSnapshot {
  streakDays: number;
  bestStreakDays: number;
  streakFreezesAvailable: number;
  lastFreezeAwardMilestone: number;
  todayPracticeSeconds: number;
  lastActiveEpochDay: number;
  lastActiveDateKey: string;
  totalXp: number;
  totalCompletedDrills: number;
  completedSkillDrillsByInstrument?: Record<string, string[]>;
  warmupStreakDays?: number;
  lastWarmupEpochDay?: number;
  drillStats: DrillItemStatRecord[];
  checkpoints: TestCheckpointRecord[];
  challenges: ChallengeRecord[];
  achievements: AchievementRecord[];
}

export interface ProfileLeaderboardCard {
  profile: UserProfile;
  totalSessions: number;
  bestAccuracyPercent: number;
  longestCombo: number;
  fastestCleanSpeed: number | null;
  blitzBestScore: number;
}

export interface PerSongProfileEntry {
  profile: UserProfile;
  bestAccuracyPercent: number;
  maxCombo: number;
  fastestCleanSpeed: number | null;
  bestBpm: number;
  sessionCount: number;
}

export interface PerSongRanking {
  songKey: string;
  songTitle: string;
  latestPracticedAtMs: number;
  entries: PerSongProfileEntry[];
}

export interface LeaderEntry {
  profile: UserProfile;
  value: number;
}

export interface HeadToHeadSummary {
  profileCards: ProfileLeaderboardCard[];
  overallLeaders: {
    longestCombo: LeaderEntry | null;
    fastestCleanSpeed: LeaderEntry | null;
    blitzBest: LeaderEntry | null;
  };
  perSongRankings: PerSongRanking[];
}

export function createDefaultProfile(createdAtEpochMs: number = Date.now()): UserProfile {
  return {
    id: DEFAULT_PROFILE_ID,
    name: 'Player 1',
    color: PROFILE_COLOR_SWATCHES[0],
    createdAtEpochMs,
  };
}

export function createEmptyProfileSnapshot(): ProfileProgressSnapshot {
  return {
    streakDays: 0,
    bestStreakDays: 0,
    streakFreezesAvailable: 0,
    lastFreezeAwardMilestone: 0,
    todayPracticeSeconds: 0,
    lastActiveEpochDay: currentEpochDay(),
    lastActiveDateKey: todayIsoDayKey(),
    totalXp: 0,
    totalCompletedDrills: 0,
    completedSkillDrillsByInstrument: {},
    warmupStreakDays: 0,
    lastWarmupEpochDay: 0,
    drillStats: [],
    checkpoints: [],
    challenges: [],
    achievements: AchievementCatalog.defaultCatalog(),
  };
}

export function extractProgressFromSettings(
  settings: AppSettings,
  drillStats: DrillItemStatRecord[],
  checkpoints: TestCheckpointRecord[],
  challenges: ChallengeRecord[],
  achievements: AchievementRecord[]
): ProfileProgressSnapshot {
  return {
    streakDays: settings.streakDays,
    bestStreakDays: settings.bestStreakDays,
    streakFreezesAvailable: settings.streakFreezesAvailable,
    lastFreezeAwardMilestone: settings.lastFreezeAwardMilestone,
    todayPracticeSeconds: settings.todayPracticeSeconds,
    lastActiveEpochDay: settings.lastActiveEpochDay,
    lastActiveDateKey: settings.lastActiveDateKey,
    totalXp: settings.totalXp,
    totalCompletedDrills: settings.totalCompletedDrills,
    completedSkillDrillsByInstrument: settings.completedSkillDrillsByInstrument ?? {},
    warmupStreakDays: settings.warmupStreakDays ?? 0,
    lastWarmupEpochDay: settings.lastWarmupEpochDay ?? 0,
    drillStats,
    checkpoints,
    challenges,
    achievements,
  };
}

export function normalizeProfilesRegistry(raw: unknown): ProfilesRegistry {
  const now = Date.now();
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<ProfilesRegistry>) : {};
  const list: UserProfile[] = [];
  if (Array.isArray(parsed.profiles)) {
    for (const item of parsed.profiles) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Partial<UserProfile>;
      if (typeof p.id !== 'string' || !p.id.trim()) continue;
      const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 32) : 'Player';
      const color = typeof p.color === 'string' && p.color.trim() ? p.color.trim() : PROFILE_COLOR_SWATCHES[0];
      list.push({
        id: p.id.trim(),
        name,
        color,
        createdAtEpochMs: typeof p.createdAtEpochMs === 'number' ? p.createdAtEpochMs : now,
      });
    }
  }
  if (list.length === 0) {
    list.push(createDefaultProfile(now));
  }
  const activeValid =
    typeof parsed.activeProfileId === 'string' && list.some((p) => p.id === parsed.activeProfileId);
  return {
    profiles: list,
    activeProfileId: activeValid ? (parsed.activeProfileId as string) : list[0].id,
  };
}

export function loadProfilesRegistrySync(): ProfilesRegistry {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (raw) return normalizeProfilesRegistry(JSON.parse(raw));
  } catch {
    // Fallback below
  }
  return {
    profiles: [createDefaultProfile()],
    activeProfileId: DEFAULT_PROFILE_ID,
  };
}

export async function loadProfilesRegistry(): Promise<ProfilesRegistry> {
  try {
    const fromLocal = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (fromLocal) {
      return normalizeProfilesRegistry(JSON.parse(fromLocal));
    }
  } catch {
    // Ignore parse error and check IndexedDB
  }
  const fromKv = await getKvValue<ProfilesRegistry>(PROFILES_KV_KEY);
  const reg = normalizeProfilesRegistry(fromKv);
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(reg));
  } catch {
    // Ignore quota errors
  }
  return reg;
}

export async function saveProfilesRegistry(reg: ProfilesRegistry): Promise<void> {
  const normalized = normalizeProfilesRegistry(reg);
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore quota errors
  }
  await setKvValue(PROFILES_KV_KEY, normalized);
}

export async function loadProfileSnapshot(profileId: string): Promise<ProfileProgressSnapshot | null> {
  const raw = await getKvValue<Partial<ProfileProgressSnapshot>>(
    `${PROFILE_SNAPSHOT_KV_PREFIX}${profileId}`
  );
  if (!raw || typeof raw !== 'object') return null;
  const fallback = createEmptyProfileSnapshot();
  return {
    streakDays: typeof raw.streakDays === 'number' ? raw.streakDays : fallback.streakDays,
    bestStreakDays: typeof raw.bestStreakDays === 'number' ? raw.bestStreakDays : fallback.bestStreakDays,
    streakFreezesAvailable:
      typeof raw.streakFreezesAvailable === 'number'
        ? raw.streakFreezesAvailable
        : fallback.streakFreezesAvailable,
    lastFreezeAwardMilestone:
      typeof raw.lastFreezeAwardMilestone === 'number'
        ? raw.lastFreezeAwardMilestone
        : fallback.lastFreezeAwardMilestone,
    todayPracticeSeconds:
      typeof raw.todayPracticeSeconds === 'number' ? raw.todayPracticeSeconds : fallback.todayPracticeSeconds,
    lastActiveEpochDay:
      typeof raw.lastActiveEpochDay === 'number' ? raw.lastActiveEpochDay : fallback.lastActiveEpochDay,
    lastActiveDateKey:
      typeof raw.lastActiveDateKey === 'string' && raw.lastActiveDateKey
        ? raw.lastActiveDateKey
        : fallback.lastActiveDateKey,
    totalXp: typeof raw.totalXp === 'number' ? raw.totalXp : fallback.totalXp,
    totalCompletedDrills:
      typeof raw.totalCompletedDrills === 'number' ? raw.totalCompletedDrills : fallback.totalCompletedDrills,
    completedSkillDrillsByInstrument:
      raw.completedSkillDrillsByInstrument && typeof raw.completedSkillDrillsByInstrument === 'object'
        ? raw.completedSkillDrillsByInstrument
        : {},
    warmupStreakDays: typeof raw.warmupStreakDays === 'number' ? raw.warmupStreakDays : 0,
    lastWarmupEpochDay: typeof raw.lastWarmupEpochDay === 'number' ? raw.lastWarmupEpochDay : 0,
    drillStats: Array.isArray(raw.drillStats) ? raw.drillStats : [],
    checkpoints: Array.isArray(raw.checkpoints) ? raw.checkpoints : [],
    challenges: Array.isArray(raw.challenges) ? raw.challenges : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : AchievementCatalog.defaultCatalog(),
  };
}

export async function saveProfileSnapshot(
  profileId: string,
  snapshot: ProfileProgressSnapshot
): Promise<void> {
  await setKvValue(`${PROFILE_SNAPSHOT_KV_PREFIX}${profileId}`, snapshot);
}

export async function loadAllProfileBlitzBest(
  profiles: UserProfile[],
  activeProfileId: string,
  activeChallenges: ChallengeRecord[]
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  await Promise.all(
    profiles.map(async (profile) => {
      if (profile.id === activeProfileId) {
        result[profile.id] = activeChallenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
        return;
      }
      const snap = await loadProfileSnapshot(profile.id);
      result[profile.id] = snap?.challenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
    })
  );
  return result;
}

export function resolveSessionProfileId(session: StoredPracticeSession): string {
  return session.profileId && session.profileId.trim() ? session.profileId.trim() : DEFAULT_PROFILE_ID;
}

/**
 * Pure aggregator for the Head-to-Head family leaderboard.
 * Legacy sessions missing `profileId` automatically roll up into the default profile.
 */
export function computeHeadToHeadLeaderboard(
  profiles: UserProfile[],
  allSessions: StoredPracticeSession[],
  blitzBestByProfileId: Record<string, number>
): HeadToHeadSummary {
  const profileMap = new Map<string, UserProfile>();
  for (const p of profiles) profileMap.set(p.id, p);

  const cardsMap = new Map<string, ProfileLeaderboardCard>();
  for (const p of profiles) {
    cardsMap.set(p.id, {
      profile: p,
      totalSessions: 0,
      bestAccuracyPercent: 0,
      longestCombo: 0,
      fastestCleanSpeed: null,
      blitzBestScore: Math.max(0, Math.round(blitzBestByProfileId[p.id] ?? 0)),
    });
  }

  const songGroups = new Map<
    string,
    {
      songTitle: string;
      latestPracticedAtMs: number;
      byProfile: Map<string, PerSongProfileEntry>;
    }
  >();

  for (const s of allSessions) {
    const pid = resolveSessionProfileId(s);
    const profile = profileMap.get(pid);
    if (!profile) continue;

    const card = cardsMap.get(pid)!;
    card.totalSessions += 1;
    const acc = Math.max(0, Math.min(100, s.accuracyPercent || 0));
    if (acc > card.bestAccuracyPercent) card.bestAccuracyPercent = acc;
    const combo = Math.max(0, s.maxCombo ?? 0);
    if (combo > card.longestCombo) card.longestCombo = combo;
    const speed = typeof s.playbackSpeed === 'number' && s.playbackSpeed > 0 ? s.playbackSpeed : 1.0;
    if (acc >= 90 && (card.fastestCleanSpeed === null || speed > card.fastestCleanSpeed)) {
      card.fastestCleanSpeed = speed;
    }

    const songKey = s.songTitle.trim().toLowerCase() || 'untitled';
    let group = songGroups.get(songKey);
    if (!group) {
      group = {
        songTitle: s.songTitle.trim() || 'Untitled Score',
        latestPracticedAtMs: s.practicedAtEpochMs,
        byProfile: new Map(),
      };
      songGroups.set(songKey, group);
    } else if (s.practicedAtEpochMs > group.latestPracticedAtMs) {
      group.latestPracticedAtMs = s.practicedAtEpochMs;
    }

    let entry = group.byProfile.get(pid);
    if (!entry) {
      entry = {
        profile,
        bestAccuracyPercent: acc,
        maxCombo: combo,
        fastestCleanSpeed: acc >= 90 ? speed : null,
        bestBpm: s.targetBpm,
        sessionCount: 1,
      };
      group.byProfile.set(pid, entry);
    } else {
      entry.sessionCount += 1;
      if (acc > entry.bestAccuracyPercent) entry.bestAccuracyPercent = acc;
      if (combo > entry.maxCombo) entry.maxCombo = combo;
      if (s.targetBpm > entry.bestBpm) entry.bestBpm = s.targetBpm;
      if (acc >= 90 && (entry.fastestCleanSpeed === null || speed > entry.fastestCleanSpeed)) {
        entry.fastestCleanSpeed = speed;
      }
    }
  }

  const profileCards = Array.from(cardsMap.values()).sort((a, b) => {
    if (b.bestAccuracyPercent !== a.bestAccuracyPercent) {
      return b.bestAccuracyPercent - a.bestAccuracyPercent;
    }
    if (b.longestCombo !== a.longestCombo) return b.longestCombo - a.longestCombo;
    return b.blitzBestScore - a.blitzBestScore;
  });

  let longestComboLeader: LeaderEntry | null = null;
  let fastestSpeedLeader: LeaderEntry | null = null;
  let blitzLeader: LeaderEntry | null = null;

  for (const card of profileCards) {
    if (
      card.longestCombo > 0 &&
      (!longestComboLeader || card.longestCombo > longestComboLeader.value)
    ) {
      longestComboLeader = { profile: card.profile, value: card.longestCombo };
    }
    if (
      card.fastestCleanSpeed !== null &&
      (!fastestSpeedLeader || card.fastestCleanSpeed > fastestSpeedLeader.value)
    ) {
      fastestSpeedLeader = { profile: card.profile, value: card.fastestCleanSpeed };
    }
    if (
      card.blitzBestScore > 0 &&
      (!blitzLeader || card.blitzBestScore > blitzLeader.value)
    ) {
      blitzLeader = { profile: card.profile, value: card.blitzBestScore };
    }
  }

  const perSongRankings: PerSongRanking[] = Array.from(songGroups.entries())
    .map(([songKey, group]) => ({
      songKey,
      songTitle: group.songTitle,
      latestPracticedAtMs: group.latestPracticedAtMs,
      entries: Array.from(group.byProfile.values()).sort((a, b) => {
        if (b.bestAccuracyPercent !== a.bestAccuracyPercent) {
          return b.bestAccuracyPercent - a.bestAccuracyPercent;
        }
        const sa = a.fastestCleanSpeed ?? -1;
        const sb = b.fastestCleanSpeed ?? -1;
        if (sb !== sa) return sb - sa;
        return b.maxCombo - a.maxCombo;
      }),
    }))
    .sort((a, b) => b.latestPracticedAtMs - a.latestPracticedAtMs);

  return {
    profileCards,
    overallLeaders: {
      longestCombo: longestComboLeader,
      fastestCleanSpeed: fastestSpeedLeader,
      blitzBest: blitzLeader,
    },
    perSongRankings,
  };
}
