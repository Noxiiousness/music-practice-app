import { BookOpen, Library, Music2, Settings } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChallengeBanner } from './components/ChallengeBanner';
import { InstallAppPrompt } from './components/InstallAppPrompt';
import { OnboardingModal } from './components/OnboardingModal';
import { ProfileSwitcherModal } from './components/ProfileSwitcherModal';
import { ScreenGuideModal } from './components/ScreenGuideModal';
import { UpdatePrompt } from './components/UpdatePrompt';
import { buildStarterEtudeScore } from './data/starterScores';
import type { TutorialScreenId } from './data/tutorials';
import type { CheckpointModuleDef } from './learn/learnCurriculum';
import {
  ACHIEVEMENT_IDS,
  AchievementCatalog,
  CheckpointRules,
  currentEpochDay,
  StreakEngine,
  WarmUpStreakEngine,
} from './learn/learnEngines';
import { LearnPage } from './pages/LearnPage';
import { LibraryPage } from './pages/LibraryPage';
import { PracticePage, type BossBarLaunchRequest, type SessionLogExtras } from './pages/PracticePage';
import { SettingsPage } from './pages/SettingsPage';
import { decodeChallengeHash, type ChallengePayload } from './social/challengeShare';
import {
  addSession,
  clearSessionsForProfile,
  clearWatchedFolderHandle,
  DEFAULT_SETTINGS,
  deleteScore,
  getAllAchievements,
  getAllChallengeRecords,
  getAllCheckpoints,
  getAllDrillStats,
  getAllScores,
  getAllSessions,
  getWatchedFolderHandle,
  loadSettings,
  loadSettingsSync,
  putAchievements,
  putChallengeRecord,
  putChallengeRecords,
  putCheckpoint,
  putCheckpoints,
  putDrillStat,
  putDrillStats,
  putScore,
  putScores,
  putSessions,
  saveSettings,
  SCORE_METADATA_VERSION,
  type AchievementRecord,
  type AppSettings,
  type ChallengeRecord,
  type DrillItemStatRecord,
  type InstrumentType,
  type StoredPracticeSession,
  type StoredScore,
  type TestCheckpointRecord,
} from './storage/db';
import {
  formatScanSummary,
  importBatchFiles,
  pickWatchedFolder,
  reindexLibraryScores,
  scanWatchedFolder,
} from './storage/folderImport';
import {
  buildBackupFilename,
  parseLibraryBackup,
  serializeLibraryBackup,
} from './storage/libraryBackup';
import {
  createEmptyProfileSnapshot,
  DEFAULT_PROFILE_ID,
  extractProgressFromSettings,
  loadAllProfileBlitzBest,
  loadProfileSnapshot,
  loadProfilesRegistry,
  loadProfilesRegistrySync,
  resolveSessionProfileId,
  saveProfileSnapshot,
  saveProfilesRegistry,
  type ProfileProgressSnapshot,
  type ProfilesRegistry,
  type UserProfile,
} from './storage/profiles';
import { normalizeAccentPreset } from './styles/instrumentThemes';
import { todayIsoDayKey } from './utils/dateFormatter';
import {
  isInAppBrowser,
  isInstallPromptDismissed,
  isIosDevice,
  isStandalonePwa,
  setInstallPromptDismissed,
  shouldAutoShowInstallPrompt,
  type BeforeInstallPromptEvent,
} from './utils/pwaInstall';

type Tab = 'library' | 'practice' | 'learn' | 'settings';

export function App() {
  const [tab, setTab] = useState<Tab>('practice');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsSync());
  const [profilesRegistry, setProfilesRegistry] = useState<ProfilesRegistry>(() => loadProfilesRegistrySync());
  const [scores, setScores] = useState<StoredScore[]>([]);
  const [allSessions, setAllSessions] = useState<StoredPracticeSession[]>([]);
  const [drillStats, setDrillStats] = useState<DrillItemStatRecord[]>([]);
  const [checkpoints, setCheckpoints] = useState<TestCheckpointRecord[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>(() => AchievementCatalog.defaultCatalog());
  const [blitzBestByProfileId, setBlitzBestByProfileId] = useState<Record<string, number>>({});
  const [activeScore, setActiveScore] = useState<StoredScore | null>(null);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [bossBarLaunch, setBossBarLaunch] = useState<BossBarLaunchRequest | null>(null);
  const [launchBlitzToken, setLaunchBlitzToken] = useState<number | null>(null);
  const [settingsReady, setSettingsReady] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<ChallengePayload | null>(null);
  const [activeAcceptedChallenge, setActiveAcceptedChallenge] = useState<ChallengePayload | null>(null);
  const [pendingChallengeImport, setPendingChallengeImport] = useState<ChallengePayload | null>(null);
  const [guideScreen, setGuideScreen] = useState<TutorialScreenId | null>(null);
  const [watchedFolderHandle, setWatchedFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandalonePwa());
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissedPermanently, setInstallDismissedPermanently] = useState<boolean>(() => isInstallPromptDismissed());
  const [installDismissedForSession, setInstallDismissedForSession] = useState(false);
  const [manualInstallGuideOpen, setManualInstallGuideOpen] = useState(false);

  const isIos = useMemo(() => isIosDevice(), []);
  const isInAppWebView = useMemo(() => isInAppBrowser(), []);

  const activeProfileId = profilesRegistry.activeProfileId;
  const activeProfile: UserProfile =
    profilesRegistry.profiles.find((p) => p.id === activeProfileId) ?? profilesRegistry.profiles[0];

  const sessions = useMemo(
    () => allSessions.filter((s) => resolveSessionProfileId(s) === activeProfileId),
    [allSessions, activeProfileId]
  );

  const snapshotPersistReadyRef = useRef(false);

  const applySnapshotToSettings = (base: AppSettings, snap: ProfileProgressSnapshot): AppSettings => ({
    ...base,
    streakDays: snap.streakDays,
    bestStreakDays: snap.bestStreakDays,
    streakFreezesAvailable: snap.streakFreezesAvailable,
    lastFreezeAwardMilestone: snap.lastFreezeAwardMilestone,
    todayPracticeSeconds: snap.todayPracticeSeconds,
    lastActiveEpochDay: snap.lastActiveEpochDay,
    lastActiveDateKey: snap.lastActiveDateKey,
    totalXp: snap.totalXp,
    totalCompletedDrills: snap.totalCompletedDrills,
    completedSkillDrillsByInstrument: snap.completedSkillDrillsByInstrument ?? {},
    warmupStreakDays: snap.warmupStreakDays ?? 0,
    lastWarmupEpochDay: snap.lastWarmupEpochDay ?? 0,
  });

  useEffect(() => {
    void (async () => {
      const [
        loadedSettings,
        loadedRegistry,
        loadedScores,
        loadedSessions,
        loadedDrillStats,
        loadedCheckpoints,
        loadedChallenges,
        loadedAchievements,
        loadedFolderHandle,
      ] = await Promise.all([
        loadSettings(),
        loadProfilesRegistry(),
        getAllScores(),
        getAllSessions(),
        getAllDrillStats(),
        getAllCheckpoints(),
        getAllChallengeRecords(),
        getAllAchievements(),
        getWatchedFolderHandle(),
      ]);

      setProfilesRegistry(loadedRegistry);
      let effectiveScores = loadedScores;
      const migration = reindexLibraryScores(loadedScores, true);
      if (migration.updatedScores.length > 0) {
        await putScores(migration.updatedScores);
        const byId = new Map(migration.updatedScores.map((s) => [s.id, s]));
        effectiveScores = loadedScores.map((s) => byId.get(s.id) ?? s);
      }
      setScores(effectiveScores);
      setAllSessions(loadedSessions);
      setWatchedFolderHandle(loadedFolderHandle);

      const currentId = loadedRegistry.activeProfileId;
      const existingSnap = await loadProfileSnapshot(currentId);
      let effectiveSettings = loadedSettings;
      let effectiveDrills = loadedDrillStats;
      let effectiveCheckpoints = loadedCheckpoints;
      let effectiveChallenges = loadedChallenges;
      let effectiveAchievements = loadedAchievements;

      if (currentId === DEFAULT_PROFILE_ID) {
        // Non-destructive migration: keep legacy stores as source of truth on first run
        const { merged: mergedAch, addedOrUpdated } = AchievementCatalog.mergeWithCatalog(loadedAchievements);
        if (addedOrUpdated.length > 0) await putAchievements(addedOrUpdated);
        effectiveAchievements = mergedAch;
        const initialSnap = extractProgressFromSettings(
          loadedSettings,
          loadedDrillStats,
          loadedCheckpoints,
          loadedChallenges,
          mergedAch
        );
        await saveProfileSnapshot(DEFAULT_PROFILE_ID, initialSnap);
      } else if (existingSnap) {
        const { merged: mergedAch } = AchievementCatalog.mergeWithCatalog(existingSnap.achievements);
        effectiveSettings = applySnapshotToSettings(loadedSettings, existingSnap);
        effectiveDrills = existingSnap.drillStats;
        effectiveCheckpoints = existingSnap.checkpoints;
        effectiveChallenges = existingSnap.challenges;
        effectiveAchievements = mergedAch;
      } else {
        const emptySnap = createEmptyProfileSnapshot();
        await saveProfileSnapshot(currentId, emptySnap);
        effectiveSettings = applySnapshotToSettings(loadedSettings, emptySnap);
        effectiveDrills = [];
        effectiveCheckpoints = [];
        effectiveChallenges = [];
        effectiveAchievements = emptySnap.achievements;
      }

      setSettings(effectiveSettings);
      setDrillStats(effectiveDrills);
      setCheckpoints(effectiveCheckpoints);
      setChallenges(effectiveChallenges);
      setAchievements(effectiveAchievements);
      setBlitzBestByProfileId(
        await loadAllProfileBlitzBest(loadedRegistry.profiles, currentId, effectiveChallenges)
      );

      if (effectiveScores.length > 0) setActiveScore(effectiveScores[0]);
      snapshotPersistReadyRef.current = true;
      setSettingsReady(true);
      if (!loadedSettings.hasCompletedOnboarding) {
        setShowOnboarding(true);
      }
    })();
  }, []);

  // Parse incoming #challenge=... link on load and hashchange
  useEffect(() => {
    const checkHash = () => {
      const parsed = decodeChallengeHash(window.location.hash);
      if (parsed) setIncomingChallenge(parsed);
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Capture PWA install prompt & track standalone / appinstalled transitions
  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayMode = () => setIsStandalone(isStandalonePwa());
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredInstallPrompt(null);
      setManualInstallGuideOpen(false);
      setInstallDismissedForSession(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mq.addEventListener('change', handleDisplayMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mq.removeEventListener('change', handleDisplayMode);
    };
  }, []);

  // Keep per-profile progress snapshot synced whenever active profile stats change
  useEffect(() => {
    if (!snapshotPersistReadyRef.current) return;
    const snap = extractProgressFromSettings(
      settings,
      drillStats,
      checkpoints,
      challenges,
      achievements
    );
    void saveProfileSnapshot(activeProfileId, snap);
    const blitzScore = challenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
    setBlitzBestByProfileId((prev) =>
      prev[activeProfileId] === blitzScore ? prev : { ...prev, [activeProfileId]: blitzScore }
    );
  }, [
    activeProfileId,
    settings.streakDays,
    settings.bestStreakDays,
    settings.streakFreezesAvailable,
    settings.lastFreezeAwardMilestone,
    settings.todayPracticeSeconds,
    settings.lastActiveEpochDay,
    settings.lastActiveDateKey,
    settings.totalXp,
    settings.totalCompletedDrills,
    settings.completedSkillDrillsByInstrument,
    settings.warmupStreakDays,
    settings.lastWarmupEpochDay,
    drillStats,
    checkpoints,
    challenges,
    achievements,
  ]);

  // Apply Light / Dark / System theme & accent preset live
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = settings.themeMode === 'system' ? (mq.matches ? 'dark' : 'light') : settings.themeMode;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.dataset.accent = normalizeAccentPreset(settings.accentPreset);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      metaTheme?.setAttribute('content', resolved === 'dark' ? '#0A0E17' : '#FAFBFD');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.themeMode, settings.accentPreset]);

  // Safe Screen Wake Lock when keepScreenOn is enabled
  useEffect(() => {
    let lock: { release?: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> } };
    if (settings.keepScreenOn && tab === 'practice' && nav.wakeLock) {
      void nav.wakeLock.request('screen').then((wl) => { lock = wl; }).catch(() => {});
    }
    return () => {
      void lock?.release?.().catch(() => {});
    };
  }, [settings.keepScreenOn, tab]);

  // Auto-sync Milestone & Skill achievements
  useEffect(() => {
    if (achievements.length === 0) return;
    const now = Date.now();
    const totalMins = Math.floor(sessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60) + Math.floor(settings.todayPracticeSeconds / 60);
    const multi15Count = AchievementCatalog.countInstrumentsAtMinutes(sessions, 15);
    const multi10Count = AchievementCatalog.countInstrumentsAtMinutes(sessions, 10);
    const maxStreak = Math.max(settings.streakDays, settings.bestStreakDays);
    const blitzBest = challenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
    const passedSet = new Set(checkpoints.filter((c) => c.passed).map((c) => c.moduleId));
    const skillProg = AchievementCatalog.evaluateSkillDrillProgress(settings.completedSkillDrillsByInstrument);
    const activeProfilesCount = AchievementCatalog.countActiveProfiles(allSessions);

    const checks: Record<string, number> = {
      [ACHIEVEMENT_IDS.FIRST_CHORD]: sessions.length + settings.totalCompletedDrills,
      [ACHIEVEMENT_IDS.STREAK_7]: maxStreak,
      [ACHIEVEMENT_IDS.STREAK_30]: maxStreak,
      [ACHIEVEMENT_IDS.STREAK_100]: maxStreak,
      [ACHIEVEMENT_IDS.TIME_1H]: totalMins,
      [ACHIEVEMENT_IDS.TIME_5H]: totalMins,
      [ACHIEVEMENT_IDS.TIME_10H]: totalMins,
      [ACHIEVEMENT_IDS.TIME_25H]: totalMins,
      [ACHIEVEMENT_IDS.TIME_100H]: totalMins,
      [ACHIEVEMENT_IDS.LIBRARY_5]: scores.length,
      [ACHIEVEMENT_IDS.LIBRARY_20]: scores.length,
      [ACHIEVEMENT_IDS.LIBRARY_50]: scores.length,
      [ACHIEVEMENT_IDS.MULTI_INSTRUMENTALIST]: multi15Count,
      [ACHIEVEMENT_IDS.POLYMATH_ORCHESTRA]: multi15Count,
      [ACHIEVEMENT_IDS.FULL_BAND_MASTER]: multi10Count,
      [ACHIEVEMENT_IDS.BLITZ_MASTER]: blitzBest,
      [ACHIEVEMENT_IDS.FIRST_SHAPES]: skillProg.totalCompleted,
      [ACHIEVEMENT_IDS.SKILL_BUILDER]: skillProg.maxDrillsOnSingleInstrument,
      [ACHIEVEMENT_IDS.CROSS_TRAINER]: skillProg.distinctInstrumentsWithDrills,
      [ACHIEVEMENT_IDS.WARMUP_ROUTINE]: settings.warmupStreakDays ?? 0,
      [ACHIEVEMENT_IDS.HOME_CROWD]: activeProfilesCount,
    };
    if (passedSet.has('TREBLE_CLEF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_1] = 1;
    if (passedSet.has('BASS_CLEF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_2] = 1;
    if (passedSet.has('GRAND_STAFF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_3] = 1;
    if (sessions.some((s) => s.instrument === 'UKULELE')) checks[ACHIEVEMENT_IDS.ISLAND_VIBES] = 1;
    if (sessions.some((s) => s.instrument === 'MANDOLIN')) checks[ACHIEVEMENT_IDS.DOUBLE_COURSE] = 1;

    const changed: AchievementRecord[] = [];
    const nextList = achievements.map((a) => {
      const val = checks[a.id];
      if (val === undefined) return a;
      const updated = AchievementCatalog.evaluateProgress(a, val, now);
      if (updated.currentValue !== a.currentValue || updated.unlockedAtEpochMs !== a.unlockedAtEpochMs) {
        changed.push(updated);
      }
      return updated;
    });

    if (changed.length > 0) {
      setAchievements(nextList);
      if (activeProfileId === DEFAULT_PROFILE_ID) {
        void putAchievements(changed);
      }
    }
  }, [activeProfileId, scores.length, sessions, allSessions, checkpoints, challenges, settings.streakDays, settings.bestStreakDays, settings.todayPracticeSeconds, settings.totalCompletedDrills, settings.completedSkillDrillsByInstrument, settings.warmupStreakDays]);

  function updateSettings(patch: Partial<AppSettings>) {
    if (patch.guitarStyle && patch.guitarStyle !== settings.guitarStyle) {
      void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.CHAMELEON, 1);
    }
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }

  async function handleSwitchProfile(nextProfileId: string, overrideRegistry?: ProfilesRegistry) {
    const reg = overrideRegistry ?? profilesRegistry;
    if (nextProfileId === activeProfileId && !overrideRegistry) return;

    // Save current profile's snapshot before switching away
    await saveProfileSnapshot(
      activeProfileId,
      extractProgressFromSettings(settings, drillStats, checkpoints, challenges, achievements)
    );

    const nextRegistry: ProfilesRegistry = { ...reg, activeProfileId: nextProfileId };
    await saveProfilesRegistry(nextRegistry);
    setProfilesRegistry(nextRegistry);

    let nextSnap = await loadProfileSnapshot(nextProfileId);
    if (!nextSnap && nextProfileId === DEFAULT_PROFILE_ID) {
      const [legDrills, legCp, legCh, legAch] = await Promise.all([
        getAllDrillStats(),
        getAllCheckpoints(),
        getAllChallengeRecords(),
        getAllAchievements(),
      ]);
      const { merged } = AchievementCatalog.mergeWithCatalog(legAch);
      nextSnap = extractProgressFromSettings(settings, legDrills, legCp, legCh, merged);
    } else if (!nextSnap) {
      nextSnap = createEmptyProfileSnapshot();
      await saveProfileSnapshot(nextProfileId, nextSnap);
    }

    const { merged: mergedAch } = AchievementCatalog.mergeWithCatalog(nextSnap.achievements);
    const hydratedSettings = applySnapshotToSettings(settings, nextSnap);
    setSettings(hydratedSettings);
    if (nextProfileId === DEFAULT_PROFILE_ID) {
      void saveSettings(hydratedSettings);
    }
    setDrillStats(nextSnap.drillStats);
    setCheckpoints(nextSnap.checkpoints);
    setChallenges(nextSnap.challenges);
    setAchievements(mergedAch);
    setBlitzBestByProfileId(
      await loadAllProfileBlitzBest(nextRegistry.profiles, nextProfileId, nextSnap.challenges)
    );
  }

  async function handleCreateProfile(name: string, color: string) {
    const trimmed = name.trim().slice(0, 32);
    if (!trimmed) return;
    const newProfile: UserProfile = {
      id: `prof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      color,
      createdAtEpochMs: Date.now(),
    };
    const nextReg: ProfilesRegistry = {
      profiles: [...profilesRegistry.profiles, newProfile],
      activeProfileId: newProfile.id,
    };
    await saveProfileSnapshot(newProfile.id, createEmptyProfileSnapshot());
    await handleSwitchProfile(newProfile.id, nextReg);
  }

  async function handleRenameProfile(id: string, newName: string) {
    const trimmed = newName.trim().slice(0, 32);
    if (!trimmed) return;
    const nextReg: ProfilesRegistry = {
      ...profilesRegistry,
      profiles: profilesRegistry.profiles.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    };
    setProfilesRegistry(nextReg);
    await saveProfilesRegistry(nextReg);
  }

  function clearUrlHash() {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      window.location.hash = '';
    }
  }

  function handleAcceptChallenge(challenge: ChallengePayload) {
    setIncomingChallenge(null);
    setActiveAcceptedChallenge(challenge);
    setInstallDismissedForSession(true);
    clearUrlHash();
    if (challenge.mode === 'BLITZ') {
      setLaunchBlitzToken(Date.now());
      setTab('learn');
      return;
    }
    const targetLower = challenge.songTitle.trim().toLowerCase();
    const match =
      scores.find((s) => s.title.trim().toLowerCase() === targetLower) ??
      scores.find((s) => s.title.trim().toLowerCase().includes(targetLower) || targetLower.includes(s.title.trim().toLowerCase()));
    if (match) {
      setActiveScore(match);
      setBossBarLaunch({
        barNumber: challenge.barStart,
        barEndNumber: challenge.barEnd,
        startSpeed: challenge.speed,
        mode: challenge.mode === 'BOSS_BAR' ? 'AB_LOOP' : 'ARCADE',
        token: Date.now(),
      });
      setTab('practice');
    } else {
      setPendingChallengeImport(challenge);
      setTab('library');
    }
  }

  function recordDailyActivity(addedSeconds: number, bonusXp: number, completedDrill = false) {
    if (completedDrill && settings.defaultInstrument === 'UKULELE') {
      void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.ISLAND_VIBES, 1);
    }
    setSettings((prev) => {
      const day = currentEpochDay();
      const updatedStreak = StreakEngine.applyPracticeActivity(
        {
          todaySeconds: prev.todayPracticeSeconds,
          lastActiveEpochDay: prev.lastActiveEpochDay,
          currentStreakDays: prev.streakDays,
          bestStreakDays: prev.bestStreakDays,
          streakFreezesAvailable: prev.streakFreezesAvailable,
          lastFreezeAwardMilestone: prev.lastFreezeAwardMilestone,
        },
        addedSeconds,
        day
      );
      const next: AppSettings = {
        ...prev,
        todayPracticeSeconds: updatedStreak.todaySeconds,
        lastActiveEpochDay: updatedStreak.lastActiveEpochDay,
        lastActiveDateKey: todayIsoDayKey(),
        streakDays: updatedStreak.currentStreakDays,
        bestStreakDays: updatedStreak.bestStreakDays,
        streakFreezesAvailable: updatedStreak.streakFreezesAvailable,
        lastFreezeAwardMilestone: updatedStreak.lastFreezeAwardMilestone,
        totalXp: prev.totalXp + Math.max(0, bonusXp),
        totalCompletedDrills: prev.totalCompletedDrills + (completedDrill ? 1 : 0),
      };
      if (activeProfileId === DEFAULT_PROFILE_ID) {
        void saveSettings(next);
      }
      return next;
    });
  }

  async function handleUnlockSkillAchievement(id: string, value = 1) {
    const existing = achievements.find((a) => a.id === id);
    if (!existing) return;
    const updated = AchievementCatalog.evaluateProgress(existing, value, Date.now());
    if (updated.currentValue !== existing.currentValue || updated.unlockedAtEpochMs !== existing.unlockedAtEpochMs) {
      if (activeProfileId === DEFAULT_PROFILE_ID) {
        await putAchievements([updated]);
      }
      setAchievements((prev) => prev.map((a) => (a.id === id ? updated : a)));
    }
  }

  async function handleRecordDrillAnswer(itemId: string, category: string, isCorrect: boolean, responseMs: number) {
    const prev = drillStats.find((s) => s.itemId === itemId);
    const attempts = (prev?.attempts ?? 0) + 1;
    const correctCount = (prev?.correctCount ?? 0) + (isCorrect ? 1 : 0);
    const consecutiveCorrect = isCorrect ? (prev?.consecutiveCorrect ?? 0) + 1 : 0;
    const avgResponseMs = !prev || prev.attempts <= 0
      ? responseMs
      : Math.round((prev.avgResponseMs * prev.attempts + responseMs) / attempts);
    const updated: DrillItemStatRecord = {
      itemId,
      category,
      attempts,
      correctCount,
      consecutiveCorrect,
      avgResponseMs,
      lastSeenEpochMs: Date.now(),
    };
    if (activeProfileId === DEFAULT_PROFILE_ID) {
      await putDrillStat(updated);
    }
    setDrillStats((all) => [...all.filter((s) => s.itemId !== itemId), updated]);
  }

  async function handleRecordCheckpoint(module: CheckpointModuleDef, scorePercent: number) {
    const existing = checkpoints.find((c) => c.moduleId === module.id && c.tier === module.tier);
    const evalRes = CheckpointRules.evaluateCheckpoint(existing, module.id, module.tier, scorePercent, Date.now());
    if (activeProfileId === DEFAULT_PROFILE_ID) {
      await putCheckpoint(evalRes.updated);
    }
    setCheckpoints((prev) => [...prev.filter((c) => c.key !== evalRes.updated.key), evalRes.updated]);
    return {
      passed: evalRes.updated.passed,
      newlyPassed: evalRes.newlyPassed,
      bonusXp: evalRes.bonusXpAwarded,
    };
  }

  async function handleRecordChallenge(type: 'BLITZ_60S' | 'SURVIVAL', score: number, _bonusXp: number) {
    const existing = challenges.find((c) => c.challengeType === type);
    const isNewBest = !existing || score > existing.bestScore;
    if (isNewBest) {
      const rec: ChallengeRecord = { challengeType: type, bestScore: score, achievedAtEpochMs: Date.now() };
      if (activeProfileId === DEFAULT_PROFILE_ID) {
        await putChallengeRecord(rec);
      }
      setChallenges((prev) => [...prev.filter((c) => c.challengeType !== type), rec]);
    }
    return isNewBest;
  }

  function handleSocialShare() {
    void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.FRIENDLY_RIVALRY, 1);
  }

  function handleWarmUpCompleted() {
    setSettings((prev) => {
      const res = WarmUpStreakEngine.applyWarmUpCompletion(
        prev.warmupStreakDays ?? 0,
        prev.lastWarmupEpochDay ?? 0,
        currentEpochDay()
      );
      const next: AppSettings = {
        ...prev,
        warmupStreakDays: res.warmupStreakDays,
        lastWarmupEpochDay: res.lastWarmupEpochDay,
      };
      if (activeProfileId === DEFAULT_PROFILE_ID) {
        void saveSettings(next);
      }
      return next;
    });
  }

  async function handleLogSession(durationSeconds: number, bpm: number, extras?: SessionLogExtras) {
    const now = Date.now();
    const acc = extras?.accuracyPercent ?? 0;
    const session: StoredPracticeSession = {
      id: `ses-${now}`,
      songId: activeScore?.id ?? null,
      songTitle: activeScore?.title ?? 'Practice Session',
      instrument: extras?.instrument ?? activeScore?.instrument ?? settings.defaultInstrument,
      practicedAtEpochMs: now,
      durationSeconds,
      targetBpm: bpm,
      accuracyPercent: acc,
      perfectCount: extras?.perfectCount,
      goodCount: extras?.goodCount,
      missCount: extras?.missCount,
      maxCombo: extras?.maxCombo,
      barHeatmapData: extras?.barHeatmapData,
      profileId: activeProfileId,
      playbackSpeed: extras?.playbackSpeed,
    };
    await addSession(session);
    setAllSessions(await getAllSessions());
    if (
      activeAcceptedChallenge &&
      activeAcceptedChallenge.mode !== 'BLITZ' &&
      (acc >= 80 || acc >= activeAcceptedChallenge.accuracy)
    ) {
      await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.CHALLENGER_ACCEPTED, 1);
      setActiveAcceptedChallenge(null);
    }
    recordDailyActivity(durationSeconds, 25, false);
  }

  function handleExportLibrary(): { scoreCount: number; sessionCount: number } {
    const payload = serializeLibraryBackup({
      settings,
      scores,
      sessions,
      drillStats,
      checkpoints,
      challenges,
      achievements,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildBackupFilename();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.SAFE_KEEPING, 1);
    return { scoreCount: scores.length, sessionCount: sessions.length };
  }

  async function handleImportLibrary(jsonText: string): Promise<{
    addedScores: number;
    updatedScores: number;
    totalSessions: number;
  }> {
    const parsed = parseLibraryBackup(jsonText);
    const existingIds = new Set(scores.map((s) => s.id));
    let addedScores = 0;
    let updatedScores = 0;
    for (const s of parsed.scores) {
      if (existingIds.has(s.id)) updatedScores++;
      else addedScores++;
    }

    await Promise.all([
      putScores(parsed.scores),
      putSessions(parsed.sessions),
      putDrillStats(parsed.drillStats),
      putCheckpoints(parsed.checkpoints),
      putChallengeRecords(parsed.challenges),
      putAchievements(parsed.achievements),
    ]);

    const mergedSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed.settings,
      hasCompletedOnboarding: true,
    };
    await saveSettings(mergedSettings);

    const [
      nextScores,
      nextSessions,
      nextDrillStats,
      nextCheckpoints,
      nextChallenges,
      nextAchievements,
    ] = await Promise.all([
      getAllScores(),
      getAllSessions(),
      getAllDrillStats(),
      getAllCheckpoints(),
      getAllChallengeRecords(),
      getAllAchievements(),
    ]);

    setSettings(mergedSettings);
    setScores(nextScores);
    setAllSessions(nextSessions);
    setDrillStats(nextDrillStats);
    setCheckpoints(nextCheckpoints);
    setChallenges(nextChallenges);
    const { merged: mergedAch, addedOrUpdated: achChanges } = AchievementCatalog.mergeWithCatalog(nextAchievements);
    if (achChanges.length > 0) await putAchievements(achChanges);
    setAchievements(mergedAch);
    if (!activeScore && nextScores.length > 0) setActiveScore(nextScores[0]);

    return {
      addedScores,
      updatedScores,
      totalSessions: nextSessions.length,
    };
  }

  async function applyScanResult(res: Awaited<ReturnType<typeof scanWatchedFolder>>): Promise<string> {
    if (res.newScores.length > 0) {
      await putScores(res.newScores);
      const updated = await getAllScores();
      setScores(updated);
      if (!activeScore) setActiveScore(res.newScores[0]);
      void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.FOLDER_PRO, res.addedCount);
    }
    return formatScanSummary(res);
  }

  async function handleChooseFolder(): Promise<string> {
    try {
      const handle = await pickWatchedFolder();
      if (!handle) return 'Folder selection cancelled.';
      setWatchedFolderHandle(handle);
      const res = await scanWatchedFolder(handle, scores, settings.defaultInstrument);
      return await applyScanResult(res);
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not link folder.';
    }
  }

  async function handleScanWatchedFolder(): Promise<string> {
    if (!watchedFolderHandle) {
      return handleChooseFolder();
    }
    try {
      const res = await scanWatchedFolder(watchedFolderHandle, scores, settings.defaultInstrument);
      return await applyScanResult(res);
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not scan folder.';
    }
  }

  async function handleClearWatchedFolder(): Promise<void> {
    await clearWatchedFolderHandle();
    setWatchedFolderHandle(null);
  }

  async function handleBatchImportFiles(files: FileList | File[]): Promise<string> {
    const res = await importBatchFiles(files, scores, settings.defaultInstrument);
    return await applyScanResult(res);
  }

  async function handleRescanLibraryTracks(): Promise<string> {
    const res = reindexLibraryScores(scores, false);
    if (res.updatedScores.length > 0) {
      await putScores(res.updatedScores);
      const byId = new Map(res.updatedScores.map((s) => [s.id, s]));
      setScores((prev) => prev.map((s) => byId.get(s.id) ?? s));
      setActiveScore((prev) => (prev ? byId.get(prev.id) ?? prev : prev));
      return `Rescanned ${res.scannedCount} ${res.scannedCount === 1 ? 'song' : 'songs'} • updated ${res.updatedCount} with full track tags`;
    }
    return `Rescanned ${res.scannedCount} ${res.scannedCount === 1 ? 'song' : 'songs'} • all track tags up to date`;
  }

  async function handleSyncScoreMetadata(
    scoreId: string,
    instruments: InstrumentType[],
    trackCount: number
  ): Promise<void> {
    const target = scores.find((s) => s.id === scoreId);
    if (!target || instruments.length === 0) return;
    const prevSet = new Set(target.instruments);
    const same =
      instruments.length === target.instruments.length &&
      instruments.every((i) => prevSet.has(i)) &&
      target.trackCount === trackCount &&
      (target.metadataVersion ?? 0) >= SCORE_METADATA_VERSION;
    if (same) return;
    const updated: StoredScore = {
      ...target,
      instrument: instruments[0] ?? target.instrument,
      instruments,
      trackCount: Math.max(1, trackCount),
      metadataVersion: SCORE_METADATA_VERSION,
    };
    await putScore(updated);
    setScores((prev) => prev.map((s) => (s.id === scoreId ? updated : s)));
    setActiveScore((prev) => (prev?.id === scoreId ? updated : prev));
  }

  async function handlePromptInstall() {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredInstallPrompt(null);
      setManualInstallGuideOpen(false);
      setInstallDismissedForSession(true);
    }
  }

  const showInstallPrompt =
    manualInstallGuideOpen ||
    (settingsReady &&
      shouldAutoShowInstallPrompt({
        isStandalone,
        isDismissedPermanently: installDismissedPermanently,
        isDismissedForSession: installDismissedForSession,
        isOnboardingOpen: showOnboarding,
      }));

  const navItems: Array<{ id: Tab; label: string; icon: typeof Library }> = [
    { id: 'library', label: 'Library', icon: Library },
    { id: 'practice', label: 'Practice', icon: Music2 },
    { id: 'learn', label: 'Learn', icon: BookOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="app-shell">
      {incomingChallenge && (
        <ChallengeBanner
          challenge={incomingChallenge}
          onAccept={handleAcceptChallenge}
          onDismiss={() => {
            setIncomingChallenge(null);
            clearUrlHash();
          }}
        />
      )}
      <main className="app-content">
        {tab === 'library' && (
          <LibraryPage
            scores={scores}
            sessions={sessions}
            allSessions={allSessions}
            activeProfile={activeProfile}
            profiles={profilesRegistry.profiles}
            blitzBestByProfileId={blitzBestByProfileId}
            watchedFolderName={watchedFolderHandle?.name ?? null}
            pendingChallengeImport={pendingChallengeImport}
            onDismissPendingChallengeImport={() => setPendingChallengeImport(null)}
            onOpenProfileSwitcher={() => setShowProfileModal(true)}
            onImportScore={async (score) => {
              await putScore(score);
              const updated = await getAllScores();
              setScores(updated);
              if (!activeScore) setActiveScore(score);
            }}
            onBatchImportFiles={handleBatchImportFiles}
            onScanFolder={handleScanWatchedFolder}
            onRescanTracks={handleRescanLibraryTracks}
            onToggleFavorite={async (score) => {
              await putScore({ ...score, isFavorite: !score.isFavorite });
              setScores(await getAllScores());
            }}
            onDeleteScore={async (id) => {
              await deleteScore(id);
              const updated = await getAllScores();
              setScores(updated);
              if (activeScore?.id === id) setActiveScore(updated[0] ?? null);
            }}
            onClearSessions={async () => {
              await clearSessionsForProfile(activeProfileId);
              setAllSessions(await getAllSessions());
            }}
            onOpenInPractice={(score) => {
              setActiveScore(score);
              setTab('practice');
            }}
            onOpenHelp={() => setGuideScreen('library')}
          />
        )}
        {tab === 'practice' && (
          <PracticePage
            score={activeScore}
            settings={settings}
            activeProfileName={activeProfile.name}
            isFocusMode={isFocusMode}
            bossBarLaunch={bossBarLaunch}
            onFocusModeChange={setIsFocusMode}
            onUpdateSettings={updateSettings}
            onUnlockSkillAchievement={handleUnlockSkillAchievement}
            onOpenLibrary={() => setTab('library')}
            onOpenHelp={() => setGuideScreen('practice')}
            onSocialShare={handleSocialShare}
            onSyncScoreMetadata={(id, insts, tc) => void handleSyncScoreMetadata(id, insts, tc)}
            onLogSession={handleLogSession}
          />
        )}
        {tab === 'learn' && (
          <LearnPage
            settings={settings}
            scores={scores}
            sessions={sessions}
            allSessions={allSessions}
            activeProfile={activeProfile}
            profiles={profilesRegistry.profiles}
            blitzBestByProfileId={blitzBestByProfileId}
            launchBlitzToken={launchBlitzToken}
            drillStats={drillStats}
            checkpoints={checkpoints}
            challenges={challenges}
            achievements={achievements}
            onOpenProfileSwitcher={() => setShowProfileModal(true)}
            onUpdateSettings={updateSettings}
            onLogInstrumentDrill={async (instrument, drillId, durationSeconds, accuracyPercent, drillTitle) => {
              const now = Date.now();
              const session: StoredPracticeSession = {
                id: `drill-${now}`,
                songId: null,
                songTitle: drillTitle,
                instrument,
                practicedAtEpochMs: now,
                durationSeconds: Math.max(20, durationSeconds),
                targetBpm: 90,
                accuracyPercent,
                profileId: activeProfileId,
                playbackSpeed: 1.0,
              };
              await addSession(session);
              setAllSessions(await getAllSessions());
              setSettings((prev) => {
                const existingMap = prev.completedSkillDrillsByInstrument ?? {};
                const currentList = existingMap[instrument] ?? [];
                const nextList = currentList.includes(drillId) ? currentList : [...currentList, drillId];
                const next: AppSettings = {
                  ...prev,
                  completedSkillDrillsByInstrument: {
                    ...existingMap,
                    [instrument]: nextList,
                  },
                };
                if (activeProfileId === DEFAULT_PROFILE_ID) {
                  void saveSettings(next);
                }
                return next;
              });
              if (instrument === 'BASS' && accuracyPercent >= 85) {
                await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.LOW_END_FOUNDATION, 1);
              }
              if (instrument === 'UKULELE') {
                await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.ISLAND_VIBES, 1);
              }
              if (instrument === 'VIOLIN' && !settings.showViolinFingerTapes) {
                await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.NO_FRETS_NO_PROBLEM, 1);
              }
              if (instrument === 'MANDOLIN') {
                await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.DOUBLE_COURSE, 1);
              }
              if (instrument === 'VOCALS' && accuracyPercent >= 85) {
                await handleUnlockSkillAchievement(ACHIEVEMENT_IDS.PITCH_PERFECT, 1);
              }
            }}
            onWarmUpCompleted={handleWarmUpCompleted}
            onSocialShare={handleSocialShare}
            onBlitzFinished={(score, acc) => {
              if (
                activeAcceptedChallenge &&
                activeAcceptedChallenge.mode === 'BLITZ' &&
                (acc >= 80 || score >= (activeAcceptedChallenge.blitzScore ?? 0))
              ) {
                void handleUnlockSkillAchievement(ACHIEVEMENT_IDS.CHALLENGER_ACCEPTED, 1);
                setActiveAcceptedChallenge(null);
              }
            }}
            onCycleGoal={() => updateSettings({ dailyGoalMinutes: settings.dailyGoalMinutes === 10 ? 15 : settings.dailyGoalMinutes === 15 ? 20 : 10 })}
            onRecordActivity={recordDailyActivity}
            onRecordDrillAnswer={handleRecordDrillAnswer}
            onRecordCheckpoint={handleRecordCheckpoint}
            onRecordChallenge={handleRecordChallenge}
            onUnlockSkill={handleUnlockSkillAchievement}
            onLaunchBossBar={(score, barNumber, startSpeed) => {
              if (score) setActiveScore(score);
              setBossBarLaunch({ barNumber, startSpeed, mode: 'AB_LOOP', token: Date.now() });
              setTab('practice');
            }}
            onOpenHelp={() => setGuideScreen('learn')}
          />
        )}
        {tab === 'settings' && (
          <SettingsPage
            settings={settings}
            sessions={sessions}
            scoreCount={scores.length}
            watchedFolderName={watchedFolderHandle?.name ?? null}
            profiles={profilesRegistry.profiles}
            activeProfileId={activeProfileId}
            onSelectProfile={(id) => void handleSwitchProfile(id)}
            onOpenProfileSwitcher={() => setShowProfileModal(true)}
            onUpdateSettings={updateSettings}
            onChooseFolder={handleChooseFolder}
            onScanFolder={handleScanWatchedFolder}
            onClearFolder={handleClearWatchedFolder}
            onBatchImportFiles={handleBatchImportFiles}
            onExportLibrary={handleExportLibrary}
            onImportLibrary={handleImportLibrary}
            onClearSessions={async () => {
              await clearSessionsForProfile(activeProfileId);
              setAllSessions(await getAllSessions());
            }}
            onResetDefaults={async () => {
              const resetSettings: AppSettings = {
                ...DEFAULT_SETTINGS,
                hasCompletedOnboarding: true,
              };
              setSettings(resetSettings);
              await saveSettings(resetSettings);
            }}
            onOpenHelp={() => setGuideScreen('settings')}
            onReplayWelcome={() => setShowOnboarding(true)}
            isStandalonePwa={isStandalone}
            onOpenInstallGuide={() => setManualInstallGuideOpen(true)}
          />
        )}
      </main>

      {!(tab === 'practice' && isFocusMode) && (
        <nav className="bottom-nav" aria-label="Main navigation">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
              <span className="nav-pill"><Icon size={20} /></span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      {settingsReady && showOnboarding && (
        <OnboardingModal
          defaultInstrument={settings.defaultInstrument}
          hasExistingScores={scores.length > 0}
          onSelectInstrument={(inst) => updateSettings({ defaultInstrument: inst })}
          onComplete={({ loadStarterScore }) => {
            updateSettings({ hasCompletedOnboarding: true });
            setShowOnboarding(false);
            if (loadStarterScore && scores.length === 0) {
              void (async () => {
                const starter = buildStarterEtudeScore();
                await putScore(starter);
                const updated = await getAllScores();
                setScores(updated);
                setActiveScore(starter);
                setTab('practice');
              })();
            }
          }}
        />
      )}

      {guideScreen && (
        <ScreenGuideModal
          screenId={guideScreen}
          onSelectScreen={setGuideScreen}
          onReplayWelcome={() => {
            setGuideScreen(null);
            setShowOnboarding(true);
          }}
          onClose={() => setGuideScreen(null)}
        />
      )}

      {showProfileModal && (
        <ProfileSwitcherModal
          profiles={profilesRegistry.profiles}
          activeProfileId={activeProfileId}
          onSelectProfile={(id) => void handleSwitchProfile(id)}
          onCreateProfile={(name, color) => void handleCreateProfile(name, color)}
          onRenameProfile={(id, name) => void handleRenameProfile(id, name)}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showInstallPrompt && (
        <InstallAppPrompt
          deferredPrompt={deferredInstallPrompt}
          isIos={isIos}
          isInAppWebView={isInAppWebView}
          isStandalone={isStandalone}
          hasActiveChallenge={Boolean(incomingChallenge)}
          isManualOpen={manualInstallGuideOpen}
          onPromptInstall={handlePromptInstall}
          onDismissSession={() => {
            setManualInstallGuideOpen(false);
            setInstallDismissedForSession(true);
          }}
          onDismissForever={() => {
            setInstallPromptDismissed(true);
            setInstallDismissedPermanently(true);
            setManualInstallGuideOpen(false);
            setInstallDismissedForSession(true);
          }}
        />
      )}

      <UpdatePrompt />
    </div>
  );
}
export default App;
