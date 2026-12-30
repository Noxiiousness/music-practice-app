import {
  ArrowLeft,
  Award,
  Bolt,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Heart,
  HelpCircle,
  Image,
  Link2,
  Mic,
  MicOff,
  Play,
  School,
  Snowflake,
  Sparkles,
  Swords,
  Timer,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HeadToHeadPanel } from '../components/HeadToHeadPanel';
import { InstrumentSkillStage } from '../components/InstrumentSkillStage';
import {
  InteractiveGuitarPad,
  InteractivePianoPad,
  LearnVisualStage,
} from '../components/LearnNotationSvg';
import { ProfileBadgePill } from '../components/ProfileSwitcherModal';
import { QuickMetronomeDroneModal } from '../components/QuickMetronomeDroneModal';
import type { DetectedNote } from '../engine/audioModels';
import { getPitchFrequencyRange } from '../engine/PitchDetector';
import { WebAudioInputManager } from '../engine/WebAudioInputManager';
import {
  generateInstrumentSkillRound,
  generateInstrumentWarmUpRound,
  getAllInstrumentSkillCatalog,
  getInstrumentSkillDrills,
  INSTRUMENT_LABELS,
  INSTRUMENT_SKILL_ORDER,
} from '../learn/instrumentSkills';
import {
  CHECKPOINT_MODULES,
  generateChallengeQueue,
  generateCheckpointTest,
  generateGuidedRound,
  generateSpacedRepetitionRound,
  type CheckpointModuleDef,
  type DrillInstrumentMode,
  type LearnModuleId,
  type LearnQuestion,
  type TrebleLevel,
} from '../learn/learnCurriculum';
import {
  ACHIEVEMENT_IDS,
  BossBarFinder,
  currentEpochDay,
  StreakEngine,
  XpTierEngine,
} from '../learn/learnEngines';
import type { DrumLane } from '../music/playAlongModels';
import { playAudioDemo, WebRootDrone } from '../learn/webSynth';
import {
  shareChallengeLink,
  shareOrDownloadPngCard,
} from '../social/challengeShare';
import type {
  AchievementRecord,
  AppSettings,
  ChallengeRecord,
  DrillItemStatRecord,
  InstrumentType,
  StoredPracticeSession,
  StoredScore,
  TestCheckpointRecord,
} from '../storage/db';
import type { UserProfile } from '../storage/profiles';
import { formatDateDdMmYyyy } from '../utils/dateFormatter';
import type { ResolvedTheme } from '../utils/practiceLayout';

type PillarView = 'HUB' | 'LEARN' | 'TEST' | 'CHALLENGE' | 'ACHIEVEMENTS' | 'WARMUP_1' | 'SESSION';
type SessionKind = 'GUIDED' | 'TEST' | 'BLITZ' | 'SURVIVAL' | 'WARMUP';

interface ActiveSession {
  kind: SessionKind;
  moduleId: LearnModuleId;
  checkpointDef?: CheckpointModuleDef;
  title: string;
  instrumentMode: DrillInstrumentMode;
  skillInstrument?: InstrumentType;
  drillId?: string;
  questions: LearnQuestion[];
  index: number;
  correct: number;
  answered: number;
  streak: number;
  bestStreak: number;
  xp: number;
  lives: number;
  blitzSecs: number;
  allViaAudio: boolean;
  selected: string | null;
  selectedMidi: number | null;
  isCorrect: boolean | null;
  showExplainer: boolean;
  startedAtMs: number;
  summary?: {
    passed?: boolean;
    bonusXp: number;
    isNewRecord: boolean;
    completedAtMs: number;
  };
}

interface LearnPageProps {
  settings: AppSettings;
  scores: StoredScore[];
  sessions: StoredPracticeSession[];
  allSessions: StoredPracticeSession[];
  activeProfile: UserProfile;
  profiles: UserProfile[];
  blitzBestByProfileId: Record<string, number>;
  launchBlitzToken?: number | null;
  drillStats: DrillItemStatRecord[];
  checkpoints: TestCheckpointRecord[];
  challenges: ChallengeRecord[];
  achievements: AchievementRecord[];
  onOpenProfileSwitcher: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onLogInstrumentDrill: (
    instrument: InstrumentType,
    drillId: string,
    durationSeconds: number,
    accuracyPercent: number,
    drillTitle: string
  ) => Promise<void>;
  onWarmUpCompleted: () => void;
  onSocialShare: () => void;
  onBlitzFinished?: (score: number, accuracyPercent: number) => void;
  onCycleGoal: () => void;
  onRecordActivity: (addedSeconds: number, bonusXp: number, completedDrill?: boolean) => void;
  onRecordDrillAnswer: (itemId: string, category: string, isCorrect: boolean, responseMs: number) => Promise<void>;
  onRecordCheckpoint: (module: CheckpointModuleDef, scorePercent: number) => Promise<{ passed: boolean; newlyPassed: boolean; bonusXp: number }>;
  onRecordChallenge: (type: 'BLITZ_60S' | 'SURVIVAL', score: number, bonusXp: number) => Promise<boolean>;
  onUnlockSkill: (id: string, value?: number) => Promise<void>;
  onLaunchBossBar: (score: StoredScore | null, barNumber: number, startSpeed: number) => void;
  onOpenHelp: () => void;
}

export function LearnPage({
  settings,
  scores,
  sessions,
  allSessions,
  activeProfile,
  profiles,
  blitzBestByProfileId,
  launchBlitzToken,
  drillStats,
  checkpoints,
  challenges,
  achievements,
  onOpenProfileSwitcher,
  onUpdateSettings,
  onLogInstrumentDrill,
  onWarmUpCompleted,
  onSocialShare,
  onBlitzFinished,
  onCycleGoal,
  onRecordActivity,
  onRecordDrillAnswer,
  onRecordCheckpoint,
  onRecordChallenge,
  onUnlockSkill,
  onLaunchBossBar,
  onOpenHelp,
}: LearnPageProps) {
  const [view, setView] = useState<PillarView>('HUB');
  const [trebleLevel, setTrebleLevel] = useState<TrebleLevel>('MIDDLE_C_TO_G');
  const [instrumentMode, setInstrumentMode] = useState<DrillInstrumentMode>('PIANO');
  const [skillInstrument, setSkillInstrument] = useState<InstrumentType>(settings.defaultInstrument);
  const [showHubSkills, setShowHubSkills] = useState(true);
  const [learnTab, setLearnTab] = useState<'UNIVERSAL' | 'INSTRUMENT'>('UNIVERSAL');
  const [achFilter, setAchFilter] = useState<'ALL' | 'MILESTONE' | 'SKILL'>('ALL');
  const [achTab, setAchTab] = useState<'BADGES' | 'H2H'>('BADGES');
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [showDroneModal, setShowDroneModal] = useState(false);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [warmupSecs, setWarmupSecs] = useState(60);
  const [warmupDroneOn, setWarmupDroneOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [lastLiveNote, setLastLiveNote] = useState<number | null>(null);
  const [lastDrumLane, setLastDrumLane] = useState<DrumLane | null>(null);

  const qShownRef = useRef(0);
  const liveDetectedNoteRef = useRef<DetectedNote | null>(null);
  const warmupDroneRef = useRef<WebRootDrone | null>(null);
  const micRef = useRef<WebAudioInputManager | null>(null);

  useEffect(() => {
    setSkillInstrument(settings.defaultInstrument);
  }, [settings.defaultInstrument]);

  const resolvedTheme: ResolvedTheme =
    settings.themeMode === 'system'
      ? (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
      : settings.themeMode;

  const skillOpts = useMemo(
    () => ({
      bassStringCount: settings.bassStringCount,
      ukuleleTuningMode: settings.ukuleleTuningMode,
      harmonicaKey: settings.harmonicaKey,
    }),
    [settings.bassStringCount, settings.ukuleleTuningMode, settings.harmonicaKey]
  );

  const extraSkillCatalog = useMemo(
    () => getAllInstrumentSkillCatalog(skillOpts),
    [skillOpts]
  );

  const tier = XpTierEngine.resolveTier(settings.totalXp);
  const tierProg = XpTierEngine.progressToNextTier(settings.totalXp);
  const todaySecs = StreakEngine.effectiveTodaySeconds(
    {
      todaySeconds: settings.todayPracticeSeconds,
      lastActiveEpochDay: settings.lastActiveEpochDay,
      currentStreakDays: settings.streakDays,
      bestStreakDays: settings.bestStreakDays,
      streakFreezesAvailable: settings.streakFreezesAvailable,
      lastFreezeAwardMilestone: settings.lastFreezeAwardMilestone,
    },
    currentEpochDay()
  );
  const todayMins = Math.floor(todaySecs / 60);
  const goalPct = Math.min(1, todaySecs / (settings.dailyGoalMinutes * 60));
  const weakCount = drillStats.filter((s) => s.consecutiveCorrect < 5 && s.attempts > 0 && (s.correctCount / s.attempts) < 0.85).length;
  const passedCount = checkpoints.filter((c) => c.passed).length;
  const blitzBest = challenges.find((c) => c.challengeType === 'BLITZ_60S')?.bestScore ?? 0;
  const survivalBest = challenges.find((c) => c.challengeType === 'SURVIVAL')?.bestScore ?? 0;
  const unlockedCount = achievements.filter((a) => a.unlockedAtEpochMs !== null || a.currentValue >= a.targetValue).length;

  const bossBar = useMemo(() => BossBarFinder.findLowestAccuracyBossBar(sessions), [sessions]);
  const bossScore = useMemo(() => {
    if (bossBar?.songId) return scores.find((s) => s.id === bossBar.songId) ?? scores[0] ?? null;
    return scores[0] ?? null;
  }, [bossBar, scores]);

  useEffect(() => {
    warmupDroneRef.current = new WebRootDrone();
    return () => {
      warmupDroneRef.current?.stop();
      micRef.current?.stop();
    };
  }, []);

  // Warm-up Stage 1 countdown
  useEffect(() => {
    if (view !== 'WARMUP_1') {
      warmupDroneRef.current?.stop();
      setWarmupDroneOn(false);
      return;
    }
    warmupDroneRef.current?.start(48, 0.2);
    setWarmupDroneOn(true);
    const id = window.setInterval(() => {
      setWarmupSecs((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          startWarmUpStage2();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [view]);

  // 60-Second Blitz countdown
  useEffect(() => {
    if (!active || active.kind !== 'BLITZ' || active.summary) return;
    if (active.blitzSecs <= 0) {
      void finishSession(active);
      return;
    }
    const id = window.setTimeout(() => {
      setActive((prev) => (prev && prev.kind === 'BLITZ' && !prev.summary ? { ...prev, blitzSecs: prev.blitzSecs - 1 } : prev));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [active?.kind, active?.blitzSecs, Boolean(active?.summary)]);

  useEffect(() => {
    if (!launchBlitzToken) return;
    startSession({
      kind: 'BLITZ',
      moduleId: 'RECOMMENDED_MIX',
      title: '60-Second Blitz',
      instrumentMode,
      questions: generateChallengeQueue(60),
      index: 0,
      correct: 0,
      answered: 0,
      streak: 0,
      bestStreak: 0,
      xp: 0,
      lives: 3,
      blitzSecs: 60,
      allViaAudio: false,
      selected: null,
      selectedMidi: null,
      isCorrect: null,
      showExplainer: false,
      startedAtMs: Date.now(),
    });
  }, [launchBlitzToken]);

  function stopMic() {
    micRef.current?.stop();
    liveDetectedNoteRef.current = null;
    setIsMicOn(false);
    setLastLiveNote(null);
    setLastDrumLane(null);
  }

  async function toggleMicForDrill(targetInstrument?: InstrumentType) {
    if (isMicOn) {
      stopMic();
      return;
    }
    const inst = targetInstrument ?? active?.skillInstrument ?? skillInstrument;
    if (!micRef.current) {
      micRef.current = new WebAudioInputManager({
        onDetectedNote: (note) => {
          liveDetectedNoteRef.current = note;
          setLastLiveNote(note.midiNote);
          if (note.drumLane) setLastDrumLane(note.drumLane);
          setActive((prev) => {
            if (!prev || prev.selected !== null || prev.summary) return prev;
            const q = prev.questions[prev.index];
            if (!q) return prev;

            if (prev.moduleId === 'NOTE_TO_INSTRUMENT' && note.confidence >= 0.8 && q.targetMidi !== undefined) {
              const isOk = prev.instrumentMode === 'GUITAR'
                ? note.midiNote % 12 === q.targetMidi % 12
                : note.midiNote === q.targetMidi;
              void recordAndAdvance(prev, q, isOk, `MIDI ${note.midiNote}`, note.midiNote, true);
              return prev;
            }

            const meta = q.instrumentSkill;
            if (!meta || meta.interaction === 'VOCAL_HOLD' || meta.interaction === 'TIMING_PULSE') return prev;
            if (meta.interaction === 'DRUM_PAD_OR_MIC' && note.drumLane && meta.targetDrumLane) {
              const ok = note.drumLane === meta.targetDrumLane;
              void recordAndAdvance(prev, q, ok, note.drumLane, null, true);
              return prev;
            }
            if (note.confidence >= 0.82 && meta.targetMidis.length > 0) {
              const matched = meta.acceptPitchClassOnly
                ? meta.targetMidis.some((m) => m % 12 === note.midiNote % 12)
                : meta.targetMidis.some((m) => m === note.midiNote);
              if (matched) {
                void recordAndAdvance(prev, q, true, q.correctAnswer, note.midiNote, true);
              }
            }
            return prev;
          });
        },
        onRmsLevel: () => {},
        onAudioSuspendedChange: () => {},
      });
    }
    const mode = inst === 'DRUMS' ? 'DRUMS' : 'PITCH';
    if (mode === 'PITCH') {
      const range = getPitchFrequencyRange(inst, settings.ukuleleTuningMode, settings.bassStringCount);
      micRef.current.setPitchRange(range.minFreqHz, range.maxFreqHz, range.windowSize);
    }
    micRef.current.setMicGateSettings(settings.micNoiseGate, settings.pickAttackDelayMs);
    const ok = await micRef.current.start(mode);
    setIsMicOn(ok);
  }

  function startInstrumentSkillDrill(drillId: string, inst: InstrumentType) {
    const def = getInstrumentSkillDrills(inst).find((d) => d.id === drillId);
    const questions = generateInstrumentSkillRound(drillId, { ...skillOpts, count: 6 });
    if (questions.length === 0) return;
    startSession({
      kind: 'GUIDED',
      moduleId: 'INSTRUMENT_SKILL',
      skillInstrument: inst,
      drillId,
      title: `${INSTRUMENT_LABELS[inst]} • ${def?.title ?? 'Skill Drill'}`,
      instrumentMode: inst === 'GUITAR' || inst === 'BASS' || inst === 'UKULELE' || inst === 'MANDOLIN' ? 'GUITAR' : 'PIANO',
      questions,
      index: 0,
      correct: 0,
      answered: 0,
      streak: 0,
      bestStreak: 0,
      xp: 0,
      lives: 3,
      blitzSecs: 60,
      allViaAudio: true,
      selected: null,
      selectedMidi: null,
      isCorrect: null,
      showExplainer: false,
      startedAtMs: Date.now(),
    });
  }

  function startSession(session: ActiveSession) {
    stopMic();
    qShownRef.current = Date.now();
    setActive(session);
    setView('SESSION');
    const first = session.questions[0];
    if (first && (first.moduleId === 'EAR_TRAINING' || first.instrumentSkill)) {
      playAudioDemo(first.audioDemo);
    }
  }

  function startWarmUpStage2() {
    warmupDroneRef.current?.stop();
    onRecordActivity(60, 10, false);
    startSession({
      kind: 'WARMUP',
      moduleId: 'RECOMMENDED_MIX',
      skillInstrument: settings.defaultInstrument,
      title: `Warm-Up: ${INSTRUMENT_LABELS[settings.defaultInstrument]} & Weak Spots`,
      instrumentMode,
      questions: generateInstrumentWarmUpRound(settings.defaultInstrument, drillStats, { ...skillOpts, count: 8 }),
      index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
      selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
    });
  }

  async function recordAndAdvance(
    ses: ActiveSession,
    q: LearnQuestion,
    isOk: boolean,
    chosen: string,
    chosenMidi: number | null,
    viaAudio: boolean
  ) {
    const respMs = Math.max(100, Date.now() - qShownRef.current);
    const nextStreak = isOk ? ses.streak + 1 : 0;
    const nextBest = Math.max(ses.bestStreak, nextStreak);
    const nextXp = ses.xp + (isOk ? 10 + Math.min(10, nextStreak * 2) : 0);
    const nextLives = ses.kind === 'SURVIVAL' && !isOk ? Math.max(0, ses.lives - 1) : ses.lives;
    const showExplainer = !isOk && (ses.kind === 'GUIDED' || ses.kind === 'WARMUP');

    const updated: ActiveSession = {
      ...ses,
      correct: ses.correct + (isOk ? 1 : 0),
      answered: ses.answered + 1,
      streak: nextStreak,
      bestStreak: nextBest,
      xp: nextXp,
      lives: nextLives,
      allViaAudio: ses.allViaAudio && viaAudio,
      selected: chosen,
      selectedMidi: chosenMidi,
      isCorrect: isOk,
      showExplainer,
    };
    setActive(updated);
    await onRecordDrillAnswer(q.itemId, q.moduleId, isOk, respMs);
    if (ses.kind !== 'BLITZ') playAudioDemo(q.audioDemo);

    if (ses.kind === 'BLITZ') {
      window.setTimeout(() => goNext(updated), 180);
    } else if (ses.kind === 'SURVIVAL') {
      window.setTimeout(() => goNext(updated), isOk ? 320 : 500);
    } else if (ses.kind === 'TEST') {
      window.setTimeout(() => goNext(updated), 420);
    } else if (isOk) {
      window.setTimeout(() => goNext(updated), 580);
    }
  }

  function goNext(ses: ActiveSession) {
    if (ses.kind === 'SURVIVAL' && ses.lives <= 0) {
      void finishSession(ses);
      return;
    }
    const nextIdx = ses.index + 1;
    if (nextIdx >= ses.questions.length) {
      void finishSession(ses);
      return;
    }
    qShownRef.current = Date.now();
    setActive({ ...ses, index: nextIdx, selected: null, selectedMidi: null, isCorrect: null, showExplainer: false });
    const nextQ = ses.questions[nextIdx];
    if (nextQ?.moduleId === 'EAR_TRAINING') playAudioDemo(nextQ.audioDemo);
  }

  async function finishSession(ses: ActiveSession) {
    stopMic();
    const now = Date.now();
    const elapsedSec = Math.max(20, Math.round((now - ses.startedAtMs) / 1000));
    let passed: boolean | undefined;
    let bonusXp = 0;
    let isNewRecord = false;

    if (ses.kind === 'TEST' && ses.checkpointDef) {
      const pct = Math.round((ses.correct / Math.max(1, ses.questions.length)) * 100);
      const res = await onRecordCheckpoint(ses.checkpointDef, pct);
      passed = res.passed;
      bonusXp = res.bonusXp;
      isNewRecord = res.newlyPassed;
      onRecordActivity(elapsedSec, ses.xp + bonusXp, true);
    } else if (ses.kind === 'BLITZ') {
      bonusXp = ses.correct * 3;
      isNewRecord = await onRecordChallenge('BLITZ_60S', ses.correct, bonusXp);
      onRecordActivity(60, bonusXp, true);
      const blitzAcc = Math.round((ses.correct / Math.max(1, Math.max(ses.answered, ses.correct))) * 100);
      onBlitzFinished?.(ses.correct, blitzAcc);
    } else if (ses.kind === 'SURVIVAL') {
      bonusXp = ses.correct * 4;
      isNewRecord = await onRecordChallenge('SURVIVAL', ses.correct, bonusXp);
      onRecordActivity(elapsedSec, bonusXp, true);
    } else {
      bonusXp = 15;
      onRecordActivity(elapsedSec, ses.xp + bonusXp, true);
      if (ses.kind === 'WARMUP') {
        onWarmUpCompleted();
      }
      if (ses.moduleId === 'NOTE_TO_INSTRUMENT' && ses.allViaAudio) {
        await onUnlockSkill(ACHIEVEMENT_IDS.NO_LOOK_LEARNER, 1);
      }
      if (ses.moduleId === 'RECOMMENDED_MIX' && ses.correct > 0) {
        await onUnlockSkill(ACHIEVEMENT_IDS.NO_WEAK_SPOTS, ses.correct);
      }
      if (ses.moduleId === 'INSTRUMENT_SKILL' && ses.skillInstrument) {
        const accPct = Math.round((ses.correct / Math.max(1, ses.questions.length)) * 100);
        await onLogInstrumentDrill(
          ses.skillInstrument,
          ses.drillId ?? 'unknown',
          elapsedSec,
          accPct,
          ses.title
        );
      }
    }

    setActive({ ...ses, showExplainer: false, summary: { passed, bonusXp, isNewRecord, completedAtMs: now } });
  }

  const backHeader = (title: string, sub?: string, target: PillarView = 'HUB') => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button className="icon-btn" onClick={() => { stopMic(); setView(target); setActive(null); }}>
        <ArrowLeft size={20} />
      </button>
      <div>
        <h2 style={{ fontSize: 20 }}>{title}</h2>
        {sub && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{sub}</div>}
      </div>
    </div>
  );

  // --- HUB ---
  if (view === 'HUB') {
    return (
      <div className="page-scroll">
        <div className="page-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h1 className="page-title">Learn</h1>
            <span className="badge" style={{ background: 'var(--secondary-container)', color: 'var(--text)' }}>{tier.label}</span>
            <ProfileBadgePill profile={activeProfile} onClick={onOpenProfileSwitcher} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="icon-btn" aria-label="Quick Metronome & Root Drone" onClick={() => setShowDroneModal(true)}>
              <Timer size={20} color="var(--primary)" />
            </button>
            <button className="icon-btn" aria-label="Learn help" onClick={onOpenHelp}>
              <HelpCircle size={20} />
            </button>
          </div>
        </div>

        {/* Daily Goal & Streak Strip */}
        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <button
            onClick={onCycleGoal}
            style={{ background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: 0 }}
          >
            <svg width="46" height="46" viewBox="0 0 46 46">
              <circle cx="23" cy="23" r="18" fill="none" stroke="var(--surface-high)" strokeWidth="5" />
              <circle
                cx="23" cy="23" r="18" fill="none"
                stroke={goalPct >= 1 ? 'var(--success)' : 'var(--primary)'}
                strokeWidth="5" strokeLinecap="round"
                strokeDasharray={`${Math.PI * 36}`}
                strokeDashoffset={`${Math.PI * 36 * (1 - goalPct)}`}
                transform="rotate(-90 23 23)"
              />
              <text x="23" y="27" textAnchor="middle" fill="var(--text)" fontSize="11" fontWeight="700">{todayMins}</text>
            </svg>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Daily Goal</div>
              <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 700 }}>{todayMins}/{settings.dailyGoalMinutes} min</div>
            </div>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="badge tabular-nums"><Flame size={13} color="var(--tertiary)" /> {settings.streakDays}d</span>
            <span className="badge tabular-nums"><Snowflake size={13} color="var(--primary)" /> {settings.streakFreezesAvailable}</span>
            <span className="badge tabular-nums" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>{settings.totalXp} XP</span>
          </div>
        </div>

        {/* Daily 5-Minute Warm-Up CTA */}
        <button
          className="card"
          style={{ textAlign: 'left', cursor: 'pointer', background: 'var(--primary-container)', borderColor: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 12 }}
          onClick={() => { setWarmupSecs(60); setView('WARMUP_1'); }}
        >
          <div style={{ width: 42, height: 42, borderRadius: 999, background: 'var(--primary)', color: 'var(--on-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Sparkles size={20} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--on-primary-container)' }}>Daily 5-Minute Warm-Up</div>
            <div style={{ fontSize: 12, color: 'var(--on-primary-container)', opacity: 0.85 }}>
              1m Drone • 2m {INSTRUMENT_LABELS[settings.defaultInstrument]} &amp; Weak Spots • 2m Boss Bar
            </div>
          </div>
          <span className="btn btn-primary">Start</span>
        </button>

        {/* Clean 2x2 Pillar Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <button className="card" style={{ textAlign: 'left', cursor: 'pointer', minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }} onClick={() => setView('LEARN')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <School size={22} color="var(--primary)" />
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>{weakCount > 0 ? `${weakCount} weak` : '7 modules'}</span>
            </div>
            <div><h3>Learn</h3><p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Guided drills & ear training</p></div>
          </button>

          <button className="card" style={{ textAlign: 'left', cursor: 'pointer', minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }} onClick={() => setView('TEST')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <CheckCircle2 size={22} color="var(--secondary)" />
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--secondary)' }}>{passedCount}/{CHECKPOINT_MODULES.length}</span>
            </div>
            <div><h3>Test</h3><p style={{ fontSize: 12, color: 'var(--text-muted)' }}>20-Q 90% checkpoints</p></div>
          </button>

          <button className="card" style={{ textAlign: 'left', cursor: 'pointer', minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }} onClick={() => setView('CHALLENGE')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <Bolt size={22} color="var(--tertiary)" />
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--tertiary)' }}>{blitzBest > 0 ? `Best ${blitzBest}` : '3 modes'}</span>
            </div>
            <div><h3>Challenge</h3><p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Blitz, Survival & Boss Bar</p></div>
          </button>

          <button className="card" style={{ textAlign: 'left', cursor: 'pointer', minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }} onClick={() => setView('ACHIEVEMENTS')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <Award size={22} color="var(--success)" />
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--success)' }}>{unlockedCount}/{achievements.length || 40}</span>
            </div>
            <div><h3>Achievements</h3><p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Milestones & skill badges</p></div>
          </button>
        </div>

        {/* Adaptive Instrument Skills Section */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h3 style={{ fontSize: 15, color: 'var(--primary)' }}>Instrument Skills</h3>
              <span className="badge">{INSTRUMENT_LABELS[skillInstrument]}</span>
            </div>
            <button
              className="chip"
              aria-label="Toggle Instrument Skills"
              onClick={() => setShowHubSkills((v) => !v)}
            >
              {showHubSkills ? 'Hide' : 'Show'} {showHubSkills ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
          {showHubSkills && (
            <>
              <div className="chip-row">
                {INSTRUMENT_SKILL_ORDER.map((inst) => (
                  <button
                    key={inst}
                    className={`chip ${skillInstrument === inst ? 'active' : ''}`}
                    onClick={() => setSkillInstrument(inst)}
                  >
                    {INSTRUMENT_LABELS[inst]}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {getInstrumentSkillDrills(skillInstrument).map((drill) => (
                  <button
                    key={drill.id}
                    className="card"
                    style={{
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                      cursor: 'pointer',
                      background: 'var(--surface-high)',
                    }}
                    onClick={() => startInstrumentSkillDrill(drill.id, skillInstrument)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{drill.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{drill.subtitle}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <span className="badge">{drill.badge}</span>
                      <Play size={16} color="var(--primary)" />
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Tier progress */}
        <div className="card" style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>Tier: {tier.label}</span>
            <span style={{ color: 'var(--text-muted)' }}>{tier.nextTierXp ? `${settings.totalXp} / ${tier.nextTierXp} XP` : 'Max Tier'}</span>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: 'var(--surface-high)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.round(tierProg * 100)}%`, height: '100%', background: 'var(--primary)' }} />
          </div>
        </div>

        {showDroneModal && <QuickMetronomeDroneModal onClose={() => setShowDroneModal(false)} />}
      </div>
    );
  }

  // --- LEARN PILLAR ---
  if (view === 'LEARN') {
    const list: Array<{ id: LearnModuleId; title: string; sub: string }> = [
      { id: 'TREBLE_CLEF', title: 'Treble Clef Notes', sub: 'Middle C–G, full staff & ledger lines' },
      { id: 'BASS_CLEF', title: 'Bass Clef Notes', sub: 'Left-hand piano & low register' },
      { id: 'RHYTHM_RESTS', title: 'Rhythm & Rest Values', sub: 'Whole to sixteenth, dots & rests' },
      { id: 'KEY_SIGNATURES', title: 'Key Signatures & Accidentals', sub: 'Sharps, flats & major keys' },
      { id: 'SYMBOLS_DYNAMICS', title: 'Symbols & Dynamics', sub: 'p–ff, hairpins, staccato & repeats' },
      { id: 'EAR_TRAINING', title: 'Ear Training', sub: 'Intervals, Major/Minor chords & 3-note echo' },
      { id: 'NOTE_TO_INSTRUMENT', title: 'Note-to-Instrument Drill', sub: 'Tap piano/guitar or play live via mic' },
    ];
    return (
      <div className="page-scroll">
        {backHeader('Learn', 'Untimed drills with instant explainers')}
        <div className="chip-row">
          <button
            className={`chip ${learnTab === 'UNIVERSAL' ? 'active' : ''}`}
            onClick={() => setLearnTab('UNIVERSAL')}
          >
            Universal Theory
          </button>
          <button
            className={`chip ${learnTab === 'INSTRUMENT' ? 'active' : ''}`}
            onClick={() => setLearnTab('INSTRUMENT')}
          >
            Instrument Drills
          </button>
        </div>

        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', background: 'var(--primary-container)' }} onClick={() => startSession({
          kind: 'GUIDED', moduleId: 'RECOMMENDED_MIX', title: 'Weak-Spots Micro-Drill', instrumentMode,
          questions: generateSpacedRepetitionRound(drillStats, 10, Date.now(), extraSkillCatalog),
          index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
          selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
        })}>
          <div style={{ fontWeight: 700, color: 'var(--on-primary-container)' }}>Spaced-Repetition Weak-Spots Drill</div>
          <div style={{ fontSize: 12, color: 'var(--on-primary-container)', opacity: 0.85 }}>
            {weakCount > 0 ? `Targets ${weakCount} weak items across theory & instrument drills.` : 'Balanced 10-question sight-reading & ear drill.'}
          </div>
        </button>

        {learnTab === 'INSTRUMENT' ? (
          <>
            <div className="chip-row">
              {INSTRUMENT_SKILL_ORDER.map((inst) => (
                <button
                  key={inst}
                  className={`chip ${skillInstrument === inst ? 'active' : ''}`}
                  onClick={() => setSkillInstrument(inst)}
                >
                  {INSTRUMENT_LABELS[inst]}
                </button>
              ))}
            </div>
            {getInstrumentSkillDrills(skillInstrument).map((drill) => (
              <button
                key={drill.id}
                className="card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
                onClick={() => startInstrumentSkillDrill(drill.id, skillInstrument)}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{drill.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{drill.subtitle}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <span className="badge">{drill.badge}</span>
                  <Play size={18} color="var(--primary)" />
                </div>
              </button>
            ))}
          </>
        ) : (
          list.map((m) => (
          <div key={m.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => startSession({
              kind: 'GUIDED', moduleId: m.id, title: m.title, instrumentMode,
              questions: generateGuidedRound(m.id, trebleLevel, instrumentMode, 10),
              index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: true,
              selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
            })}>
              <div><div style={{ fontWeight: 600 }}>{m.title}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.sub}</div></div>
              <Play size={18} color="var(--primary)" />
            </div>
            {m.id === 'TREBLE_CLEF' && (
              <div className="chip-row">
                {(['MIDDLE_C_TO_G', 'FULL_STAFF', 'LEDGER_LINES'] as TrebleLevel[]).map((lvl) => (
                  <button key={lvl} className={`chip ${trebleLevel === lvl ? 'active' : ''}`} onClick={() => setTrebleLevel(lvl)}>
                    {lvl === 'MIDDLE_C_TO_G' ? 'C–G' : lvl === 'FULL_STAFF' ? 'Full Staff' : 'Ledger'}
                  </button>
                ))}
              </div>
            )}
            {m.id === 'NOTE_TO_INSTRUMENT' && (
              <div className="chip-row">
                {(['PIANO', 'GUITAR'] as DrillInstrumentMode[]).map((mode) => (
                  <button key={mode} className={`chip ${instrumentMode === mode ? 'active' : ''}`} onClick={() => setInstrumentMode(mode)}>
                    {mode === 'PIANO' ? 'Piano' : 'Guitar'}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))
        )}
      </div>
    );
  }

  // --- TEST PILLAR ---
  if (view === 'TEST') {
    const cpMap = new Map(checkpoints.map((c) => [c.moduleId, c]));
    return (
      <div className="page-scroll">
        {backHeader('Test Checkpoints', '20 questions • Score 90%+ to pass (+150 XP)')}
        {CHECKPOINT_MODULES.map((m) => {
          const cp = cpMap.get(m.id);
          return (
            <button key={m.id} className="card" style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: cp?.passed ? 'var(--success)' : 'var(--outline-variant)' }} onClick={() => startSession({
              kind: 'TEST', moduleId: m.id, checkpointDef: m, title: `${m.title} Checkpoint`, instrumentMode,
              questions: generateCheckpointTest(m.id, 20),
              index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
              selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
            })}>
              <div><div style={{ fontWeight: 600 }}>{m.title}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.subtitle}</div></div>
              {cp ? (
                <div className="tabular-nums" style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: cp.passed ? 'var(--success)' : 'var(--text)' }}>{cp.bestScorePercent}%</div>
                  <div style={{ fontSize: 11, color: cp.passed ? 'var(--success)' : 'var(--text-muted)' }}>{cp.passed ? 'Passed' : formatDateDdMmYyyy(cp.completedAtEpochMs)}</div>
                </div>
              ) : <Play size={18} color="var(--secondary)" />}
            </button>
          );
        })}
      </div>
    );
  }

  // --- CHALLENGE PILLAR ---
  if (view === 'CHALLENGE') {
    return (
      <div className="page-scroll">
        {backHeader('Challenge', 'Replayable high-intensity drills')}
        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }} onClick={() => startSession({
          kind: 'BLITZ', moduleId: 'RECOMMENDED_MIX', title: '60-Second Blitz', instrumentMode,
          questions: generateChallengeQueue(65),
          index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
          selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
        })}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Zap size={18} color="var(--tertiary)" /> 60-Second Blitz</strong>
            <span className="badge tabular-nums">Best: {blitzBest}</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Answer as many notes, symbols & intervals as possible in 60 seconds.</span>
        </button>

        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }} onClick={() => startSession({
          kind: 'SURVIVAL', moduleId: 'RECOMMENDED_MIX', title: 'Survival Mode', instrumentMode,
          questions: generateChallengeQueue(100),
          index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
          selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
        })}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Heart size={18} color="var(--error)" /> Survival Mode</strong>
            <span className="badge tabular-nums">High: {survivalBest}</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>3 lives — each mistake drops a heart. Push your streak until 0 lives.</span>
        </button>

        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }} onClick={() => onLaunchBossBar(bossScore, bossBar?.barNumber ?? 1, 0.75)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Boss Bar (A-B Loop 0.75x → 1.0x)</strong>
            <span className="badge tabular-nums">{bossBar ? `Bar ${bossBar.barNumber}` : 'Ready'}</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {bossBar ? `${bossBar.songTitle} • Bar ${bossBar.barNumber} (${bossBar.accuracyPercent}% accuracy)` : 'Opens Practice in A-B Loop with auto speed-up.'}
          </span>
        </button>
      </div>
    );
  }

  // --- ACHIEVEMENTS PILLAR ---
  if (view === 'ACHIEVEMENTS') {
    const filtered = achievements.filter((a) => achFilter === 'ALL' || a.category === achFilter);
    return (
      <div className="page-scroll">
        {backHeader(
          achTab === 'BADGES' ? 'Achievements' : 'Head-to-Head',
          achTab === 'BADGES' ? `${unlockedCount} of ${achievements.length} unlocked` : `Compare ${profiles.length} local ${profiles.length === 1 ? 'profile' : 'profiles'}`
        )}
        <div className="chip-row">
          <button
            className={`chip ${achTab === 'BADGES' ? 'active' : ''}`}
            onClick={() => setAchTab('BADGES')}
          >
            <Award size={13} /> Badges
          </button>
          <button
            className={`chip ${achTab === 'H2H' ? 'active' : ''}`}
            onClick={() => setAchTab('H2H')}
          >
            <Swords size={13} /> Head-to-Head
          </button>
        </div>
        {achTab === 'H2H' ? (
          <HeadToHeadPanel
            profiles={profiles}
            allSessions={allSessions}
            blitzBestByProfileId={blitzBestByProfileId}
            onOpenProfileSwitcher={onOpenProfileSwitcher}
          />
        ) : (
          <>
            <div className="chip-row">
              {(['ALL', 'MILESTONE', 'SKILL'] as const).map((f) => (
                <button key={f} className={`chip ${achFilter === f ? 'active' : ''}`} onClick={() => setAchFilter(f)}>
                  {f === 'ALL' ? 'All' : f === 'MILESTONE' ? 'Milestones' : 'Skill'}
                </button>
              ))}
            </div>
            {filtered.map((a) => {
          const unlocked = a.unlockedAtEpochMs !== null || a.currentValue >= a.targetValue;
          const pct = Math.min(100, Math.round((a.currentValue / Math.max(1, a.targetValue)) * 100));
          const tierColors: Record<'BRONZE' | 'SILVER' | 'GOLD', { bg: string; fg: string }> = {
            BRONZE: { bg: 'rgba(205, 127, 50, 0.2)', fg: '#cd7f32' },
            SILVER: { bg: 'rgba(148, 163, 184, 0.24)', fg: '#cbd5e1' },
            GOLD: { bg: 'rgba(245, 166, 35, 0.22)', fg: '#f5a623' },
          };
          const tierStyle = a.tier ? tierColors[a.tier] : null;
          return (
            <div key={a.id} className="card" style={{ borderColor: unlocked ? 'var(--success)' : 'var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                  {tierStyle && (
                    <span
                      className="badge"
                      style={{
                        background: tierStyle.bg,
                        color: tierStyle.fg,
                        fontSize: 10,
                        padding: '2px 7px',
                      }}
                    >
                      {a.tier!.charAt(0) + a.tier!.slice(1).toLowerCase()}
                    </span>
                  )}
                </div>
                <span className="tabular-nums" style={{ fontSize: 12, color: unlocked ? 'var(--success)' : 'var(--text-muted)', flexShrink: 0 }}>
                  {a.unlockedAtEpochMs ? formatDateDdMmYyyy(a.unlockedAtEpochMs) : `${a.currentValue}/${a.targetValue}`}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.description}</div>
              <div style={{ height: 5, borderRadius: 999, background: 'var(--surface-high)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: unlocked ? 'var(--success)' : 'var(--primary)' }} />
              </div>
            </div>
          );
        })}
          </>
        )}
      </div>
    );
  }

  // --- WARM-UP STAGE 1 ---
  if (view === 'WARMUP_1') {
    return (
      <div className="page-scroll" style={{ justifyContent: 'space-between', alignItems: 'center', textAlign: 'center' }}>
        <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="badge">Warm-Up • Step 1 of 3</span>
          <button className="icon-btn" onClick={() => setView('HUB')}><X size={20} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <h2>Root Note Drone & Tune-Up</h2>
          <div className="tabular-nums" style={{ fontSize: 48, fontWeight: 700, color: 'var(--primary)' }}>0:{String(warmupSecs).padStart(2, '0')}</div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 320 }}>Match your instrument or hum the root pitch to wake up your ear.</p>
          <button className="btn btn-tonal" onClick={() => {
            if (warmupDroneOn) { warmupDroneRef.current?.stop(); setWarmupDroneOn(false); }
            else { warmupDroneRef.current?.start(48, 0.2); setWarmupDroneOn(true); }
          }}>
            {warmupDroneOn ? 'Pause Drone' : 'Play Drone'}
          </button>
        </div>
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={startWarmUpStage2}>
          Next: Weak-Spot Sight-Reading →
        </button>
      </div>
    );
  }

  // --- ACTIVE SESSION / SUMMARY ---
  if (!active) return null;
  if (active.summary) {
    const acc = Math.round((active.correct / Math.max(1, active.kind === 'BLITZ' || active.kind === 'SURVIVAL' ? Math.max(active.answered, active.correct) : active.questions.length)) * 100);
    return (
      <div className="page-scroll" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <CheckCircle2 size={50} color={active.summary.passed === false ? 'var(--error)' : 'var(--success)'} />
        <h2>{active.summary.passed === true ? 'Checkpoint Passed!' : active.summary.passed === false ? 'Keep Practicing (90% Needed)' : active.summary.isNewRecord ? 'New High Score!' : 'Session Complete'}</h2>
        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {active.title} • {formatDateDdMmYyyy(active.summary.completedAtMs)}
        </div>
        <div className="card tabular-nums" style={{ width: '100%', maxWidth: 360 }}>
          <div style={{ fontSize: 42, fontWeight: 700, color: 'var(--primary)' }}>
            {active.kind === 'BLITZ' || active.kind === 'SURVIVAL' ? active.correct : `${acc}%`}
          </div>
          <div style={{ fontSize: 13 }}>{active.correct} correct • +{active.xp + active.summary.bonusXp} XP • Best streak x{active.bestStreak}</div>
        </div>
        {active.kind === 'BLITZ' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 360 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                className="btn btn-tonal"
                onClick={() => {
                  const dateStr = formatDateDdMmYyyy(active.summary!.completedAtMs);
                  void shareChallengeLink({
                    mode: 'BLITZ',
                    songTitle: '60-Second Blitz',
                    instrument: 'All-Round',
                    barStart: 1,
                    barEnd: 1,
                    speed: 1.0,
                    accuracy: acc,
                    maxCombo: active.bestStreak,
                    challengerName: activeProfile.name,
                    date: dateStr,
                    blitzScore: active.correct,
                  }).then((res) => {
                    if (res === 'copied') { onSocialShare(); setShareStatus('Challenge link copied!'); }
                    else if (res === 'shared') { onSocialShare(); setShareStatus('Challenge shared!'); }
                    window.setTimeout(() => setShareStatus(null), 2600);
                  });
                }}
              >
                <Link2 size={15} /> Challenge a Friend
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  const dateStr = formatDateDdMmYyyy(active.summary!.completedAtMs);
                  void shareOrDownloadPngCard(
                    {
                      title: '60-Second Blitz',
                      instrumentLabel: 'Sight & Theory',
                      accuracyPercent: acc,
                      maxCombo: active.bestStreak,
                      speed: 1.0,
                      date: dateStr,
                      challengerName: activeProfile.name,
                      mode: 'BLITZ',
                      blitzScore: active.correct,
                    },
                    settings.accentPreset
                  ).then((res) => {
                    if (res === 'downloaded') { onSocialShare(); setShareStatus('Score card PNG downloaded!'); }
                    else if (res === 'shared') { onSocialShare(); setShareStatus('Score card shared!'); }
                    window.setTimeout(() => setShareStatus(null), 2600);
                  });
                }}
              >
                <Image size={15} /> Share Score Card
              </button>
            </div>
            {shareStatus && (
              <span className="badge" style={{ alignSelf: 'center', background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>
                {shareStatus}
              </span>
            )}
          </div>
        )}
        {active.kind === 'WARMUP' && (
          <button className="btn btn-primary" style={{ width: '100%', maxWidth: 360 }} onClick={() => onLaunchBossBar(bossScore, bossBar?.barNumber ?? 1, 0.75)}>
            Step 3: 2m Boss Bar Loop →
          </button>
        )}
        <button className="btn btn-tonal" style={{ width: '100%', maxWidth: 360 }} onClick={() => { stopMic(); setActive(null); setView('HUB'); }}>
          Back to Learn Hub
        </button>
      </div>
    );
  }

  const q = active.questions[active.index];
  if (!q) return null;

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="icon-btn" onClick={() => { stopMic(); setActive(null); setView('HUB'); }}><X size={20} /></button>
          <span className="tabular-nums" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {active.kind === 'BLITZ' ? `${active.blitzSecs}s • ${active.correct} pts` : `${active.index + 1}/${active.questions.length} • ${active.title}`}
          </span>
        </div>
        {active.kind === 'SURVIVAL' ? (
          <div style={{ display: 'flex', gap: 3 }}>
            {[0, 1, 2].map((i) => <Heart key={i} size={17} fill={i < active.lives ? 'var(--error)' : 'none'} color="var(--error)" />)}
          </div>
        ) : (
          <span className="badge tabular-nums"><Flame size={13} color="var(--tertiary)" /> x{active.streak}</span>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, borderColor: active.isCorrect === true ? 'var(--success)' : active.isCorrect === false ? 'var(--error)' : 'var(--outline-variant)' }}>
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{q.prompt}</span>
          <button className="icon-btn" aria-label="Hear it" onClick={() => playAudioDemo(q.audioDemo)}><Volume2 size={18} color="var(--primary)" /></button>
        </div>
        {q.instrumentSkill ? (
          <InstrumentSkillStage
            meta={q.instrumentSkill}
            questionKey={`${active.index}_${q.itemId}`}
            settings={settings}
            resolvedTheme={resolvedTheme}
            isMicOn={isMicOn}
            liveDetectedNoteRef={liveDetectedNoteRef}
            lastLiveNote={lastLiveNote}
            lastDrumLane={lastDrumLane}
            disabled={active.selected !== null}
            onToggleMic={() => void toggleMicForDrill(q.instrumentSkill!.instrument)}
            onHearIt={() => playAudioDemo(q.audioDemo)}
            onToggleViolinTapes={() => onUpdateSettings({ showViolinFingerTapes: !settings.showViolinFingerTapes })}
            onDrumPadHit={(lane) => {
              setLastDrumLane(lane);
              if (q.instrumentSkill?.targetDrumLane) {
                void recordAndAdvance(active, q, lane === q.instrumentSkill.targetDrumLane, lane, null, false);
              }
            }}
            onTimingResult={(verdict, absOffsetMs) => {
              const isOk = verdict !== 'MISS';
              void recordAndAdvance(active, q, isOk, `${verdict} (${absOffsetMs}ms)`, null, false);
            }}
            onVocalHoldComplete={() => {
              void recordAndAdvance(active, q, true, 'Hold Complete', q.targetMidi ?? null, isMicOn);
            }}
          />
        ) : (
          <LearnVisualStage visual={q.visual} onHearIt={() => playAudioDemo(q.audioDemo)} />
        )}
      </div>

      {q.instrumentSkill && (q.instrumentSkill.interaction === 'TIMING_PULSE' || q.instrumentSkill.interaction === 'VOCAL_HOLD' || q.instrumentSkill.interaction === 'DRUM_PAD_OR_MIC') ? null : active.moduleId === 'NOTE_TO_INSTRUMENT' && active.kind === 'GUIDED' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {lastLiveNote !== null ? `Heard MIDI ${lastLiveNote}` : 'Tap below or play live'}
            </span>
            <button className={`chip ${isMicOn ? 'active' : ''}`} onClick={() => void toggleMicForDrill()}>
              {isMicOn ? <Mic size={14} /> : <MicOff size={14} />}
              {isMicOn ? 'Listening' : 'Use Mic'}
            </button>
          </div>
          {active.instrumentMode === 'PIANO' ? (
            <InteractivePianoPad
              selectedMidi={active.selectedMidi}
              revealCorrectMidi={active.isCorrect === false ? q.targetMidi ?? null : null}
              isWrong={active.isCorrect === false}
              disabled={active.selected !== null}
              onKeyTap={(midi) => void recordAndAdvance(active, q, midi === q.targetMidi, `MIDI ${midi}`, midi, false)}
            />
          ) : (
            <InteractiveGuitarPad
              selectedMidi={active.selectedMidi}
              revealCorrectMidi={active.isCorrect === false ? q.targetMidi ?? null : null}
              isWrong={active.isCorrect === false}
              disabled={active.selected !== null}
              onFretTap={(midi) => void recordAndAdvance(active, q, (midi % 12) === ((q.targetMidi ?? 0) % 12), `MIDI ${midi}`, midi, false)}
            />
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {q.options.map((opt) => {
            const isOkOpt = active.selected && opt === q.correctAnswer;
            const isWrongPick = active.selected === opt && opt !== q.correctAnswer;
            return (
              <button
                key={opt}
                className="card"
                disabled={active.selected !== null}
                style={{ fontWeight: 700, fontSize: 15, textAlign: 'center', minHeight: 62, cursor: active.selected ? 'default' : 'pointer', borderColor: isOkOpt ? 'var(--success)' : isWrongPick ? 'var(--error)' : 'var(--outline)' }}
                onClick={() => void recordAndAdvance(active, q, opt === q.correctAnswer, opt, null, false)}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}

      {active.showExplainer && (
        <div className="card" style={{ borderColor: 'var(--error)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ color: 'var(--error)' }}>Why You Missed It</strong>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{q.explainerTitle}</div>
          {q.visual.type === 'STAFF' && <LearnVisualStage visual={q.visual} showLandmarkHighlight onHearIt={() => playAudioDemo(q.audioDemo)} />}
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{q.explainerBody}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-tonal" style={{ flex: 1 }} onClick={() => playAudioDemo(q.audioDemo)}><Volume2 size={16} /> Hear It</button>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => goNext(active)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
