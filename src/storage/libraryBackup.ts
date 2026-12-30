import { formatDateDdMmYyyy } from '../utils/dateFormatter';
import {
  DEFAULT_SETTINGS,
  normalizeStoredScore,
  normalizeStoredSession,
  type AchievementRecord,
  type AppSettings,
  type ChallengeRecord,
  type DrillItemStatRecord,
  type StoredPracticeSession,
  type StoredScore,
  type TestCheckpointRecord,
} from './db';

export interface SerializedScore extends Omit<StoredScore, 'fileBytes'> {
  fileBytesBase64: string | null;
}

export interface LibraryBackupPayload {
  schemaVersion: 1;
  appName: 'music-practice-web';
  exportedAtEpochMs: number;
  settings: Partial<AppSettings>;
  scores: SerializedScore[];
  sessions: StoredPracticeSession[];
  drillStats?: DrillItemStatRecord[];
  checkpoints?: TestCheckpointRecord[];
  challenges?: ChallengeRecord[];
  achievements?: AchievementRecord[];
}

export interface ParsedLibraryBackup {
  settings: AppSettings;
  scores: StoredScore[];
  sessions: StoredPracticeSession[];
  drillStats: DrillItemStatRecord[];
  checkpoints: TestCheckpointRecord[];
  challenges: ChallengeRecord[];
  achievements: AchievementRecord[];
}

const BASE64_CHUNK_SIZE = 0x8000; // 32 KiB chunks avoid call-stack limits

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + BASE64_CHUNK_SIZE));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function buildBackupFilename(epochMs: number = Date.now()): string {
  return `music-practice-backup-${formatDateDdMmYyyy(epochMs)}.json`;
}

export function serializeLibraryBackup(input: {
  settings: AppSettings;
  scores: StoredScore[];
  sessions: StoredPracticeSession[];
  drillStats?: DrillItemStatRecord[];
  checkpoints?: TestCheckpointRecord[];
  challenges?: ChallengeRecord[];
  achievements?: AchievementRecord[];
  exportedAtEpochMs?: number;
}): LibraryBackupPayload {
  const scores: SerializedScore[] = input.scores.map((score) => {
    const { fileBytes, ...rest } = score;
    return {
      ...rest,
      fileBytesBase64: fileBytes ? arrayBufferToBase64(fileBytes) : null,
    };
  });

  return {
    schemaVersion: 1,
    appName: 'music-practice-web',
    exportedAtEpochMs: input.exportedAtEpochMs ?? Date.now(),
    settings: { ...input.settings },
    scores,
    sessions: [...input.sessions],
    drillStats: input.drillStats ? [...input.drillStats] : [],
    checkpoints: input.checkpoints ? [...input.checkpoints] : [],
    challenges: input.challenges ? [...input.challenges] : [],
    achievements: input.achievements ? [...input.achievements] : [],
  };
}

export function parseLibraryBackup(jsonText: string): ParsedLibraryBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON backup file.');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file format is not recognized.');
  }

  const obj = raw as Partial<LibraryBackupPayload>;
  if (!Array.isArray(obj.scores) && !Array.isArray(obj.sessions) && !obj.settings) {
    throw new Error('Backup file does not contain library scores, sessions, or settings.');
  }

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(obj.settings && typeof obj.settings === 'object' ? obj.settings : {}),
  };

  const rawScores: unknown[] = Array.isArray(obj.scores) ? obj.scores : [];
  const scores: StoredScore[] = rawScores
    .filter((entry): entry is Partial<SerializedScore> & { id: string } =>
      Boolean(entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string')
    )
    .map((entry) => {
      let decodedBytes: ArrayBuffer | null = null;
      if (typeof entry.fileBytesBase64 === 'string' && entry.fileBytesBase64.length > 0) {
        try {
          decodedBytes = base64ToArrayBuffer(entry.fileBytesBase64);
        } catch {
          decodedBytes = null;
        }
      }
      const { fileBytesBase64: _ignored, ...rest } = entry;
      return normalizeStoredScore({
        ...rest,
        id: entry.id,
        fileBytes: decodedBytes,
      });
    });

  const rawSessions: unknown[] = Array.isArray(obj.sessions) ? obj.sessions : [];
  const sessions: StoredPracticeSession[] = rawSessions
    .filter((entry): entry is Partial<StoredPracticeSession> & { id: string } =>
      Boolean(entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string')
    )
    .map((entry) => normalizeStoredSession(entry));

  const drillStats = Array.isArray(obj.drillStats) ? obj.drillStats : [];
  const checkpoints = Array.isArray(obj.checkpoints) ? obj.checkpoints : [];
  const challenges = Array.isArray(obj.challenges) ? obj.challenges : [];
  const achievements = Array.isArray(obj.achievements) ? obj.achievements : [];

  return {
    settings,
    scores,
    sessions,
    drillStats,
    checkpoints,
    challenges,
    achievements,
  };
}
