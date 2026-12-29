import {
  ArrowLeft,
  Award,
  Bolt,
  CheckCircle2,
  Flame,
  Heart,
  HelpCircle,
  Mic,
  MicOff,
  Play,
  School,
  Snowflake,
  Sparkles,
  Timer,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  InteractiveGuitarPad,
  InteractivePianoPad,
  LearnVisualStage,
} from '../components/LearnNotationSvg';
import { QuickMetronomeDroneModal } from '../components/QuickMetronomeDroneModal';
import { WebAudioInputManager } from '../engine/WebAudioInputManager';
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
import { playAudioDemo, WebRootDrone } from '../learn/webSynth';
import type {
  AchievementRecord,
  AppSettings,
  ChallengeRecord,
  DrillItemStatRecord,
  StoredPracticeSession,
  StoredScore,
  TestCheckpointRecord,
} from '../storage/db';
import { formatDateDdMmYyyy } from '../utils/dateFormatter';

type PillarView = 'HUB' | 'LEARN' | 'TEST' | 'CHALLENGE' | 'ACHIEVEMENTS' | 'WARMUP_1' | 'SESSION';
type SessionKind = 'GUIDED' | 'TEST' | 'BLITZ' | 'SURVIVAL' | 'WARMUP';

interface ActiveSession {
  kind: SessionKind;
  moduleId: LearnModuleId;
  checkpointDef?: CheckpointModuleDef;
  title: string;
  instrumentMode: DrillInstrumentMode;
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
  drillStats: DrillItemStatRecord[];
  checkpoints: TestCheckpointRecord[];
  challenges: ChallengeRecord[];
  achievements: AchievementRecord[];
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
  drillStats,
  checkpoints,
  challenges,
  achievements,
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
  const [achFilter, setAchFilter] = useState<'ALL' | 'MILESTONE' | 'SKILL'>('ALL');
  const [showDroneModal, setShowDroneModal] = useState(false);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [warmupSecs, setWarmupSecs] = useState(60);
  const [warmupDroneOn, setWarmupDroneOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [lastLiveNote, setLastLiveNote] = useState<number | null>(null);

  const qShownRef = useRef(0);
  const warmupDroneRef = useRef<WebRootDrone | null>(null);
  const micRef = useRef<WebAudioInputManager | null>(null);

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

  function stopMic() {
    micRef.current?.stop();
    setIsMicOn(false);
    setLastLiveNote(null);
  }

  async function toggleMicForDrill() {
    if (isMicOn) {
      stopMic();
      return;
    }
    if (!micRef.current) {
      micRef.current = new WebAudioInputManager({
        onDetectedNote: (note) => {
          setLastLiveNote(note.midiNote);
          if (note.confidence >= 0.8) {
            setActive((prev) => {
              if (!prev || prev.moduleId !== 'NOTE_TO_INSTRUMENT' || prev.selected !== null || prev.summary) return prev;
              const q = prev.questions[prev.index];
              if (!q || q.targetMidi === undefined) return prev;
              const isOk = prev.instrumentMode === 'GUITAR'
                ? note.midiNote % 12 === q.targetMidi % 12
                : note.midiNote === q.targetMidi;
              void recordAndAdvance(prev, q, isOk, `MIDI ${note.midiNote}`, note.midiNote, true);
              return prev;
            });
          }
        },
        onRmsLevel: () => {},
        onAudioSuspendedChange: () => {},
      });
    }
    const ok = await micRef.current.start('PITCH');
    setIsMicOn(ok);
  }

  function startSession(session: ActiveSession) {
    stopMic();
    qShownRef.current = Date.now();
    setActive(session);
    setView('SESSION');
    const first = session.questions[0];
    if (first && first.moduleId === 'EAR_TRAINING') {
      playAudioDemo(first.audioDemo);
    }
  }

  function startWarmUpStage2() {
    warmupDroneRef.current?.stop();
    onRecordActivity(60, 10, false);
    startSession({
      kind: 'WARMUP',
      moduleId: 'RECOMMENDED_MIX',
      title: 'Warm-Up: Weak Spots',
      instrumentMode,
      questions: generateSpacedRepetitionRound(drillStats, 10),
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
    } else if (ses.kind === 'SURVIVAL') {
      bonusXp = ses.correct * 4;
      isNewRecord = await onRecordChallenge('SURVIVAL', ses.correct, bonusXp);
      onRecordActivity(elapsedSec, bonusXp, true);
    } else {
      bonusXp = 15;
      onRecordActivity(elapsedSec, ses.xp + bonusXp, true);
      if (ses.moduleId === 'NOTE_TO_INSTRUMENT' && ses.allViaAudio) {
        await onUnlockSkill(ACHIEVEMENT_IDS.NO_LOOK_LEARNER, 1);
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
        <div className="page-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="page-title">Learn</h1>
            <span className="badge" style={{ background: 'var(--secondary-container)', color: 'var(--text)' }}>{tier.label}</span>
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
            <div style={{ fontSize: 12, color: 'var(--on-primary-container)', opacity: 0.85 }}>1m Drone/Tuner • 2m Weak Spots • 2m Boss Bar</div>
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
              <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--success)' }}>{unlockedCount}/{achievements.length || 21}</span>
            </div>
            <div><h3>Achievements</h3><p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Milestones & skill badges</p></div>
          </button>
        </div>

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
        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', background: 'var(--primary-container)' }} onClick={() => startSession({
          kind: 'GUIDED', moduleId: 'RECOMMENDED_MIX', title: 'Weak-Spots Micro-Drill', instrumentMode,
          questions: generateSpacedRepetitionRound(drillStats, 10),
          index: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, xp: 0, lives: 3, blitzSecs: 60, allViaAudio: false,
          selected: null, selectedMidi: null, isCorrect: null, showExplainer: false, startedAtMs: Date.now(),
        })}>
          <div style={{ fontWeight: 700, color: 'var(--on-primary-container)' }}>Spaced-Repetition Weak-Spots Drill</div>
          <div style={{ fontSize: 12, color: 'var(--on-primary-container)', opacity: 0.85 }}>
            {weakCount > 0 ? `Targets ${weakCount} weak items; mastered (5+ streak) fade down.` : 'Balanced 10-question sight-reading & ear drill.'}
          </div>
        </button>

        {list.map((m) => (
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
        ))}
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
        {backHeader('Achievements', `${unlockedCount} of ${achievements.length} unlocked`)}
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
          return (
            <div key={a.id} className="card" style={{ borderColor: unlocked ? 'var(--success)' : 'var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{a.title}</strong>
                <span className="tabular-nums" style={{ fontSize: 12, color: unlocked ? 'var(--success)' : 'var(--text-muted)' }}>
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
        <LearnVisualStage visual={q.visual} onHearIt={() => playAudioDemo(q.audioDemo)} />
      </div>

      {active.moduleId === 'NOTE_TO_INSTRUMENT' && active.kind === 'GUIDED' ? (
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
