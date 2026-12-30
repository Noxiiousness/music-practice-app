import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export type InstrumentType = 'GUITAR' | 'PIANO' | 'DRUMS';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AccentPreset = 'cobalt' | 'emerald' | 'amber' | 'crimson' | 'violet';
export type PianoSplitMode = 'BOTH' | 'LEFT_ONLY' | 'RIGHT_ONLY';
export type PianoKeyCount = 25 | 49 | 61 | 88;
export type ScrollingLayout = 'PAGE' | 'HORIZONTAL';
export type PracticeLayoutMode = 'STANDARD' | 'HYBRID';
export type GuitarStyle = 'ELECTRIC' | 'ACOUSTIC';
export type PreferredInputSource = 'MICROPHONE' | 'USB_MIDI';
export type HitWindowId = 'STRICT' | 'NORMAL' | 'RELAXED';

export interface StoredScore {
  id: string;
  title: string;
  artist: string;
  instrument: InstrumentType;
  instruments: InstrumentType[];
  trackCount: number;
  bpm: number;
  fileFormat: string;
  isFavorite: boolean;
  importedAtEpochMs: number;
  lastPracticedAtEpochMs: number | null;
  fileBytes: ArrayBuffer | null;
  alphaTex: string | null;
}

export interface StoredPracticeSession {
  id: string;
  songId: string | null;
  songTitle: string;
  instrument: InstrumentType;
  practicedAtEpochMs: number;
  durationSeconds: number;
  targetBpm: number;
  accuracyPercent: number;
  perfectCount?: number;
  goodCount?: number;
  missCount?: number;
  maxCombo?: number;
  barHeatmapData?: string;
}

export interface DrillItemStatRecord {
  itemId: string;
  category: string;
  attempts: number;
  correctCount: number;
  consecutiveCorrect: number;
  avgResponseMs: number;
  lastSeenEpochMs: number;
}

export interface TestCheckpointRecord {
  key: string; // `${moduleId}_${tier}`
  moduleId: string;
  tier: number;
  bestScorePercent: number;
  passed: boolean;
  completedAtEpochMs: number;
}

export interface ChallengeRecord {
  challengeType: string; // 'BLITZ_60S' | 'SURVIVAL' | 'BOSS_BAR'
  bestScore: number;
  achievedAtEpochMs: number;
}

export interface AchievementRecord {
  id: string;
  title: string;
  description: string;
  category: 'MILESTONE' | 'SKILL';
  targetValue: number;
  currentValue: number;
  unlockedAtEpochMs: number | null;
}

export interface AppSettings {
  // Appearance
  themeMode: ThemeMode;
  accentPreset: AccentPreset;
  highContrastStaff: boolean;
  keepScreenOn: boolean;

  // Notation & Visuals
  showSheetMusic: boolean;
  showTablature: boolean;
  showGhostHand: boolean;
  showFingerNumbers: boolean;
  colorCodeFingers: boolean;
  showPianoKeyLabels: boolean;
  showPianoFallingNotes: boolean;
  pianoKeyCount: PianoKeyCount;
  pianoSplitMode: PianoSplitMode;
  scrollingLayout: ScrollingLayout;
  practiceLayoutMode: PracticeLayoutMode;
  showScorePanel: boolean;
  showVisualizerPanel: boolean;
  isFretboardPerspective: boolean;
  fretboardZoom: number;
  guitarStyle: GuitarStyle;
  drumLookaheadBeats: number;

  // Audio & Input
  preferredInputSource: PreferredInputSource;
  micNoiseGate: number;
  pickAttackDelayMs: number;
  metronomeClickVolume: number;
  backingTrackVolume: number;
  countInEnabled: boolean;

  // Practice & Scoring
  hitWindowPreset: HitWindowId;
  waitModeSustainMs: number;
  showProblemBarHeatmap: boolean;
  autoSpeedUpStepPercent: number;
  defaultPlaySpeed: number;
  defaultInstrument: InstrumentType;

  // Daily Goal, Streak, Freeze & XP
  dailyGoalMinutes: 10 | 15 | 20;
  todayPracticeSeconds: number;
  lastActiveEpochDay: number;
  lastActiveDateKey: string;
  streakDays: number;
  bestStreakDays: number;
  streakFreezesAvailable: number;
  lastFreezeAwardMilestone: number;
  totalXp: number;
  totalCompletedDrills: number;

  // Onboarding & Help
  hasCompletedOnboarding: boolean;
}

export const SETTINGS_STORAGE_KEY = 'music_practice_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
  accentPreset: 'cobalt',
  highContrastStaff: true,
  keepScreenOn: true,

  showSheetMusic: true,
  showTablature: true,
  showGhostHand: true,
  showFingerNumbers: true,
  colorCodeFingers: true,
  showPianoKeyLabels: true,
  showPianoFallingNotes: true,
  pianoKeyCount: 61,
  pianoSplitMode: 'BOTH',
  scrollingLayout: 'PAGE',
  practiceLayoutMode: 'STANDARD',
  showScorePanel: true,
  showVisualizerPanel: true,
  isFretboardPerspective: true,
  fretboardZoom: 1.0,
  guitarStyle: 'ELECTRIC',
  drumLookaheadBeats: 4,

  preferredInputSource: 'MICROPHONE',
  micNoiseGate: 0.015,
  pickAttackDelayMs: 18,
  metronomeClickVolume: 0.8,
  backingTrackVolume: 1.0,
  countInEnabled: true,

  hitWindowPreset: 'NORMAL',
  waitModeSustainMs: 100,
  showProblemBarHeatmap: true,
  autoSpeedUpStepPercent: 5,
  defaultPlaySpeed: 1.0,
  defaultInstrument: 'GUITAR',

  dailyGoalMinutes: 15,
  todayPracticeSeconds: 0,
  lastActiveEpochDay: 0,
  lastActiveDateKey: '',
  streakDays: 0,
  bestStreakDays: 0,
  streakFreezesAvailable: 0,
  lastFreezeAwardMilestone: 0,
  totalXp: 0,
  totalCompletedDrills: 0,

  hasCompletedOnboarding: false,
};

interface MusicPracticeDB extends DBSchema {
  scores: {
    key: string;
    value: StoredScore;
    indexes: { 'by-imported': number };
  };
  sessions: {
    key: string;
    value: StoredPracticeSession;
    indexes: { 'by-date': number };
  };
  kv: {
    key: string;
    value: AppSettings;
  };
  drillStats: {
    key: string;
    value: DrillItemStatRecord;
  };
  checkpoints: {
    key: string;
    value: TestCheckpointRecord;
  };
  challenges: {
    key: string;
    value: ChallengeRecord;
  };
  achievements: {
    key: string;
    value: AchievementRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<MusicPracticeDB>> | null = null;

function getDb(): Promise<IDBPDatabase<MusicPracticeDB>> {
  if (!dbPromise) {
    dbPromise = openDB<MusicPracticeDB>('music-practice-web', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('scores')) {
          const store = db.createObjectStore('scores', { keyPath: 'id' });
          store.createIndex('by-imported', 'importedAtEpochMs');
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
          sessions.createIndex('by-date', 'practicedAtEpochMs');
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
        if (!db.objectStoreNames.contains('drillStats')) {
          db.createObjectStore('drillStats', { keyPath: 'itemId' });
        }
        if (!db.objectStoreNames.contains('checkpoints')) {
          db.createObjectStore('checkpoints', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('challenges')) {
          db.createObjectStore('challenges', { keyPath: 'challengeType' });
        }
        if (!db.objectStoreNames.contains('achievements')) {
          db.createObjectStore('achievements', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function loadSettingsSync(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const local = loadSettingsSync();
  try {
    const db = await getDb();
    const saved = await db.get('kv', 'settings');
    if (saved) {
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage quota issues
      }
      return merged;
    }
  } catch {
    // Fallback to localStorage
  }
  return local;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues
  }
  const db = await getDb();
  await db.put('kv', settings, 'settings');
}

export function normalizeStoredScore(raw: Partial<StoredScore> & { id: string }): StoredScore {
  const fallbackInst: InstrumentType =
    raw.instrument === 'PIANO' || raw.instrument === 'DRUMS' ? raw.instrument : 'GUITAR';
  const instruments = Array.isArray(raw.instruments) && raw.instruments.length > 0
    ? raw.instruments.filter((i): i is InstrumentType => i === 'GUITAR' || i === 'PIANO' || i === 'DRUMS')
    : [fallbackInst];

  return {
    id: String(raw.id),
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Untitled Score',
    artist: typeof raw.artist === 'string' ? raw.artist : 'Unknown Artist',
    instrument: fallbackInst,
    instruments: instruments.length > 0 ? instruments : [fallbackInst],
    trackCount: typeof raw.trackCount === 'number' && raw.trackCount > 0 ? raw.trackCount : 1,
    bpm: typeof raw.bpm === 'number' && raw.bpm > 0 ? raw.bpm : 100,
    fileFormat: typeof raw.fileFormat === 'string' && raw.fileFormat.trim() ? raw.fileFormat : 'GP',
    isFavorite: Boolean(raw.isFavorite),
    importedAtEpochMs: typeof raw.importedAtEpochMs === 'number' ? raw.importedAtEpochMs : Date.now(),
    lastPracticedAtEpochMs: typeof raw.lastPracticedAtEpochMs === 'number' ? raw.lastPracticedAtEpochMs : null,
    fileBytes: raw.fileBytes instanceof ArrayBuffer ? raw.fileBytes : null,
    alphaTex: typeof raw.alphaTex === 'string' ? raw.alphaTex : null,
  };
}

export function normalizeStoredSession(raw: Partial<StoredPracticeSession> & { id: string }): StoredPracticeSession {
  const inst: InstrumentType =
    raw.instrument === 'PIANO' || raw.instrument === 'DRUMS' ? raw.instrument : 'GUITAR';
  return {
    id: String(raw.id),
    songId: typeof raw.songId === 'string' ? raw.songId : null,
    songTitle: typeof raw.songTitle === 'string' && raw.songTitle.trim() ? raw.songTitle : 'Practice Session',
    instrument: inst,
    practicedAtEpochMs: typeof raw.practicedAtEpochMs === 'number' ? raw.practicedAtEpochMs : Date.now(),
    durationSeconds: typeof raw.durationSeconds === 'number' && raw.durationSeconds >= 0 ? raw.durationSeconds : 0,
    targetBpm: typeof raw.targetBpm === 'number' && raw.targetBpm > 0 ? raw.targetBpm : 100,
    accuracyPercent: typeof raw.accuracyPercent === 'number' ? raw.accuracyPercent : 0,
    perfectCount: typeof raw.perfectCount === 'number' ? raw.perfectCount : undefined,
    goodCount: typeof raw.goodCount === 'number' ? raw.goodCount : undefined,
    missCount: typeof raw.missCount === 'number' ? raw.missCount : undefined,
    maxCombo: typeof raw.maxCombo === 'number' ? raw.maxCombo : undefined,
    barHeatmapData: typeof raw.barHeatmapData === 'string' ? raw.barHeatmapData : undefined,
  };
}

export async function getAllScores(): Promise<StoredScore[]> {
  const db = await getDb();
  const all = await db.getAll('scores');
  return all
    .map((s) => normalizeStoredScore(s))
    .sort((a, b) => b.importedAtEpochMs - a.importedAtEpochMs);
}

export async function putScore(score: StoredScore): Promise<void> {
  const db = await getDb();
  await db.put('scores', normalizeStoredScore(score));
}

export async function putScores(items: StoredScore[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('scores', 'readwrite');
  for (const item of items) {
    void tx.store.put(normalizeStoredScore(item));
  }
  await tx.done;
}

export async function deleteScore(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('scores', id);
}

export async function getAllSessions(): Promise<StoredPracticeSession[]> {
  const db = await getDb();
  const all = await db.getAll('sessions');
  return all
    .map((s) => normalizeStoredSession(s))
    .sort((a, b) => b.practicedAtEpochMs - a.practicedAtEpochMs);
}

export async function addSession(session: StoredPracticeSession): Promise<void> {
  const db = await getDb();
  await db.put('sessions', normalizeStoredSession(session));
}

export async function putSessions(items: StoredPracticeSession[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('sessions', 'readwrite');
  for (const item of items) {
    void tx.store.put(normalizeStoredSession(item));
  }
  await tx.done;
}

export async function clearSessions(): Promise<void> {
  const db = await getDb();
  await db.clear('sessions');
}

export async function getAllDrillStats(): Promise<DrillItemStatRecord[]> {
  const db = await getDb();
  return db.getAll('drillStats');
}

export async function putDrillStat(stat: DrillItemStatRecord): Promise<void> {
  const db = await getDb();
  await db.put('drillStats', stat);
}

export async function putDrillStats(items: DrillItemStatRecord[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('drillStats', 'readwrite');
  for (const item of items) {
    void tx.store.put(item);
  }
  await tx.done;
}

export async function getAllCheckpoints(): Promise<TestCheckpointRecord[]> {
  const db = await getDb();
  return db.getAll('checkpoints');
}

export async function putCheckpoint(cp: TestCheckpointRecord): Promise<void> {
  const db = await getDb();
  await db.put('checkpoints', cp);
}

export async function putCheckpoints(items: TestCheckpointRecord[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('checkpoints', 'readwrite');
  for (const item of items) {
    void tx.store.put(item);
  }
  await tx.done;
}

export async function getAllChallengeRecords(): Promise<ChallengeRecord[]> {
  const db = await getDb();
  return db.getAll('challenges');
}

export async function putChallengeRecord(record: ChallengeRecord): Promise<void> {
  const db = await getDb();
  await db.put('challenges', record);
}

export async function putChallengeRecords(items: ChallengeRecord[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('challenges', 'readwrite');
  for (const item of items) {
    void tx.store.put(item);
  }
  await tx.done;
}

export async function getAllAchievements(): Promise<AchievementRecord[]> {
  const db = await getDb();
  return db.getAll('achievements');
}

export async function putAchievements(items: AchievementRecord[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('achievements', 'readwrite');
  for (const item of items) {
    void tx.store.put(item);
  }
  await tx.done;
}
