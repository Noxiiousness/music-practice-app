import { BookOpen, Library, Music2, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { OnboardingModal } from './components/OnboardingModal';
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
} from './learn/learnEngines';
import { LearnPage } from './pages/LearnPage';
import { LibraryPage } from './pages/LibraryPage';
import { PracticePage, type BossBarLaunchRequest, type SessionLogExtras } from './pages/PracticePage';
import { SettingsPage } from './pages/SettingsPage';
import {
  addSession,
  clearSessions,
  DEFAULT_SETTINGS,
  deleteScore,
  getAllAchievements,
  getAllChallengeRecords,
  getAllCheckpoints,
  getAllDrillStats,
  getAllScores,
  getAllSessions,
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
  type AchievementRecord,
  type AppSettings,
  type ChallengeRecord,
  type DrillItemStatRecord,
  type StoredPracticeSession,
  type StoredScore,
  type TestCheckpointRecord,
} from './storage/db';
import {
  buildBackupFilename,
  parseLibraryBackup,
  serializeLibraryBackup,
} from './storage/libraryBackup';
import { todayIsoDayKey } from './utils/dateFormatter';

type Tab = 'library' | 'practice' | 'learn' | 'settings';

export function App() {
  const [tab, setTab] = useState<Tab>('practice');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsSync());
  const [scores, setScores] = useState<StoredScore[]>([]);
  const [sessions, setSessions] = useState<StoredPracticeSession[]>([]);
  const [drillStats, setDrillStats] = useState<DrillItemStatRecord[]>([]);
  const [checkpoints, setCheckpoints] = useState<TestCheckpointRecord[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>(() => AchievementCatalog.defaultCatalog());
  const [activeScore, setActiveScore] = useState<StoredScore | null>(null);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [bossBarLaunch, setBossBarLaunch] = useState<BossBarLaunchRequest | null>(null);
  const [settingsReady, setSettingsReady] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [guideScreen, setGuideScreen] = useState<TutorialScreenId | null>(null);

  useEffect(() => {
    void (async () => {
      const [
        loadedSettings,
        loadedScores,
        loadedSessions,
        loadedDrillStats,
        loadedCheckpoints,
        loadedChallenges,
        loadedAchievements,
      ] = await Promise.all([
        loadSettings(),
        getAllScores(),
        getAllSessions(),
        getAllDrillStats(),
        getAllCheckpoints(),
        getAllChallengeRecords(),
        getAllAchievements(),
      ]);
      setSettings(loadedSettings);
      setScores(loadedScores);
      setSessions(loadedSessions);
      setDrillStats(loadedDrillStats);
      setCheckpoints(loadedCheckpoints);
      setChallenges(loadedChallenges);
      if (loadedAchievements.length === 0) {
        const defaults = AchievementCatalog.defaultCatalog();
        await putAchievements(defaults);
        setAchievements(defaults);
      } else {
        setAchievements(loadedAchievements);
      }
      if (loadedScores.length > 0) setActiveScore(loadedScores[0]);
      setSettingsReady(true);
      if (!loadedSettings.hasCompletedOnboarding) {
        setShowOnboarding(true);
      }
    })();
  }, []);

  // Apply Light / Dark / System theme & accent preset live
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = settings.themeMode === 'system' ? (mq.matches ? 'dark' : 'light') : settings.themeMode;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.dataset.accent = settings.accentPreset;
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
    const gMin = Math.floor(sessions.filter((s) => s.instrument === 'GUITAR').reduce((a, s) => a + s.durationSeconds, 0) / 60);
    const pMin = Math.floor(sessions.filter((s) => s.instrument === 'PIANO').reduce((a, s) => a + s.durationSeconds, 0) / 60);
    const dMin = Math.floor(sessions.filter((s) => s.instrument === 'DRUMS').reduce((a, s) => a + s.durationSeconds, 0) / 60);
    const multiCount = [gMin, pMin, dMin].filter((m) => m >= 15).length;
    const maxStreak = Math.max(settings.streakDays, settings.bestStreakDays);
    const blitzBest = challenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
    const passedSet = new Set(checkpoints.filter((c) => c.passed).map((c) => c.moduleId));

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
      [ACHIEVEMENT_IDS.MULTI_INSTRUMENTALIST]: multiCount,
      [ACHIEVEMENT_IDS.BLITZ_MASTER]: blitzBest,
    };
    if (passedSet.has('TREBLE_CLEF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_1] = 1;
    if (passedSet.has('BASS_CLEF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_2] = 1;
    if (passedSet.has('GRAND_STAFF')) checks[ACHIEVEMENT_IDS.SIGHT_READER_3] = 1;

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
      void putAchievements(changed);
    }
  }, [scores.length, sessions, checkpoints, challenges, settings.streakDays, settings.bestStreakDays, settings.todayPracticeSeconds, settings.totalCompletedDrills]);

  function updateSettings(patch: Partial<AppSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }

  function recordDailyActivity(addedSeconds: number, bonusXp: number, completedDrill = false) {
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
      void saveSettings(next);
      return next;
    });
  }

  async function handleUnlockSkillAchievement(id: string, value = 1) {
    const existing = achievements.find((a) => a.id === id);
    if (!existing) return;
    const updated = AchievementCatalog.evaluateProgress(existing, value, Date.now());
    if (updated.currentValue !== existing.currentValue || updated.unlockedAtEpochMs !== existing.unlockedAtEpochMs) {
      await putAchievements([updated]);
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
    await putDrillStat(updated);
    setDrillStats((all) => [...all.filter((s) => s.itemId !== itemId), updated]);
  }

  async function handleRecordCheckpoint(module: CheckpointModuleDef, scorePercent: number) {
    const existing = checkpoints.find((c) => c.moduleId === module.id && c.tier === module.tier);
    const evalRes = CheckpointRules.evaluateCheckpoint(existing, module.id, module.tier, scorePercent, Date.now());
    await putCheckpoint(evalRes.updated);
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
      await putChallengeRecord(rec);
      setChallenges((prev) => [...prev.filter((c) => c.challengeType !== type), rec]);
    }
    return isNewBest;
  }

  async function handleLogSession(durationSeconds: number, bpm: number, extras?: SessionLogExtras) {
    const now = Date.now();
    const session: StoredPracticeSession = {
      id: `ses-${now}`,
      songId: activeScore?.id ?? null,
      songTitle: activeScore?.title ?? 'Practice Session',
      instrument: activeScore?.instrument ?? settings.defaultInstrument,
      practicedAtEpochMs: now,
      durationSeconds,
      targetBpm: bpm,
      accuracyPercent: extras?.accuracyPercent ?? 0,
      perfectCount: extras?.perfectCount,
      goodCount: extras?.goodCount,
      missCount: extras?.missCount,
      maxCombo: extras?.maxCombo,
      barHeatmapData: extras?.barHeatmapData,
    };
    await addSession(session);
    setSessions(await getAllSessions());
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
    setSessions(nextSessions);
    setDrillStats(nextDrillStats);
    setCheckpoints(nextCheckpoints);
    setChallenges(nextChallenges);
    if (nextAchievements.length > 0) setAchievements(nextAchievements);
    if (!activeScore && nextScores.length > 0) setActiveScore(nextScores[0]);

    return {
      addedScores,
      updatedScores,
      totalSessions: nextSessions.length,
    };
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof Library }> = [
    { id: 'library', label: 'Library', icon: Library },
    { id: 'practice', label: 'Practice', icon: Music2 },
    { id: 'learn', label: 'Learn', icon: BookOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="app-shell">
      <main className="app-content">
        {tab === 'library' && (
          <LibraryPage
            scores={scores}
            sessions={sessions}
            defaultInstrument={settings.defaultInstrument}
            onImportScore={async (score) => {
              await putScore(score);
              const updated = await getAllScores();
              setScores(updated);
              if (!activeScore) setActiveScore(score);
            }}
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
              await clearSessions();
              setSessions([]);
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
            isFocusMode={isFocusMode}
            bossBarLaunch={bossBarLaunch}
            onFocusModeChange={setIsFocusMode}
            onUpdateSettings={updateSettings}
            onUnlockSkillAchievement={handleUnlockSkillAchievement}
            onOpenLibrary={() => setTab('library')}
            onOpenHelp={() => setGuideScreen('practice')}
            onLogSession={handleLogSession}
          />
        )}
        {tab === 'learn' && (
          <LearnPage
            settings={settings}
            scores={scores}
            sessions={sessions}
            drillStats={drillStats}
            checkpoints={checkpoints}
            challenges={challenges}
            achievements={achievements}
            onCycleGoal={() => updateSettings({ dailyGoalMinutes: settings.dailyGoalMinutes === 10 ? 15 : settings.dailyGoalMinutes === 15 ? 20 : 10 })}
            onRecordActivity={recordDailyActivity}
            onRecordDrillAnswer={handleRecordDrillAnswer}
            onRecordCheckpoint={handleRecordCheckpoint}
            onRecordChallenge={handleRecordChallenge}
            onUnlockSkill={handleUnlockSkillAchievement}
            onLaunchBossBar={(score, barNumber, startSpeed) => {
              if (score) setActiveScore(score);
              setBossBarLaunch({ barNumber, startSpeed, token: Date.now() });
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
            onUpdateSettings={updateSettings}
            onExportLibrary={handleExportLibrary}
            onImportLibrary={handleImportLibrary}
            onClearSessions={async () => {
              await clearSessions();
              setSessions([]);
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

      <UpdatePrompt />
    </div>
  );
}
export default App;
