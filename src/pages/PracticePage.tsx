import {
  AudioWaveform,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Layers,
  LayoutPanelTop,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Save,
  SkipForward,
  SlidersHorizontal,
  Square,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AlphaTabStage,
  type AlphaTabStageHandle,
  type AlphaTabTrackInfo,
} from '../components/AlphaTabStage';
import { ArcadeSummaryModal } from '../components/ArcadeSummaryModal';
import { ChromaticTunerModal } from '../components/ChromaticTunerModal';
import { CountInOverlay } from '../components/CountInOverlay';
import { PracticeControlsSheet } from '../components/PracticeControlsSheet';
import { PlayAlongPanel } from '../components/visualizers/PlayAlongPanel';
import { AbLoopTrainerController } from '../engine/AbLoopTrainerController';
import { ArcadeScoringEngine } from '../engine/ArcadeScoringEngine';
import type { DetectedNote } from '../engine/audioModels';
import {
  buildExpectedBeatTargets,
  HIT_WINDOWS,
  type ArcadeSessionSummary,
  type BarTickRange,
  type HitWindowConfig,
  type PracticeMode,
} from '../engine/practiceModels';
import { WaitModeController } from '../engine/WaitModeController';
import { playMetronomeClick, WebAudioInputManager } from '../engine/WebAudioInputManager';
import { isWebMidiSupported, WebMidiManager } from '../engine/WebMidiManager';
import { PlaybackClock } from '../music/playbackClock';
import { midiNoteName } from '../music/playAlongExtractor';
import {
  ALL_DRUM_LANES,
  type DrumLane,
  type TrackCategory,
  type TrackPlayAlongTimeline,
} from '../music/playAlongModels';
import type { AppSettings, StoredScore } from '../storage/db';
import { formatDurationSeconds } from '../utils/dateFormatter';
import { resolvePracticeNotationConfig, type ResolvedTheme } from '../utils/practiceLayout';

export interface SessionLogExtras {
  accuracyPercent?: number;
  perfectCount?: number;
  goodCount?: number;
  missCount?: number;
  maxCombo?: number;
  barHeatmapData?: string;
}

export interface BossBarLaunchRequest {
  barNumber: number;
  startSpeed: number;
  token: number;
}

interface PracticePageProps {
  score: StoredScore | null;
  settings: AppSettings;
  isFocusMode: boolean;
  bossBarLaunch?: BossBarLaunchRequest | null;
  onFocusModeChange: (focus: boolean) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUnlockSkillAchievement: (id: string, value?: number) => Promise<void>;
  onOpenLibrary: () => void;
  onOpenHelp: () => void;
  onLogSession: (durationSeconds: number, bpm: number, extras?: SessionLogExtras) => Promise<void>;
}

export function PracticePage({
  score,
  settings,
  isFocusMode,
  bossBarLaunch,
  onFocusModeChange,
  onUpdateSettings,
  onUnlockSkillAchievement,
  onOpenLibrary,
  onOpenHelp,
  onLogSession,
}: PracticePageProps) {
  const stageRef = useRef<AlphaTabStageHandle | null>(null);
  const audioMgrRef = useRef<WebAudioInputManager | null>(null);
  const midiMgrRef = useRef<WebMidiManager | null>(null);
  const waitCtrlRef = useRef(new WaitModeController());
  const arcadeRef = useRef(new ArcadeScoringEngine());
  const abLoopRef = useRef(new AbLoopTrainerController());
  const countInTimerRef = useRef<number | null>(null);
  const prevTickRef = useRef(0);
  const playbackClockRef = useRef(new PlaybackClock());
  const lastDisplaySecRef = useRef(-1);

  const [tracks, setTracks] = useState<AlphaTabTrackInfo[]>([]);
  const [barRanges, setBarRanges] = useState<BarTickRange[]>([]);
  const [timelines, setTimelines] = useState<Record<number, TrackPlayAlongTimeline>>({});
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(settings.defaultPlaySpeed);
  const [baseBpm, setBaseBpm] = useState(score?.bpm ?? 100);
  const [isLooping, setIsLooping] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [currentTick, setCurrentTick] = useState(0);
  const [clockVersion, setClockVersion] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTracksModal, setShowTracksModal] = useState(false);
  const [showControlsModal, setShowControlsModal] = useState(false);
  const [loggedToast, setLoggedToast] = useState<string | null>(null);
  const [enabledDrumLanes, setEnabledDrumLanes] = useState<DrumLane[]>(ALL_DRUM_LANES);
  const [isLandscapeWide, setIsLandscapeWide] = useState(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  // DSP, Input & Mode State
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('ARCADE');
  const [hitWindow, setHitWindow] = useState<HitWindowConfig>(HIT_WINDOWS[settings.hitWindowPreset]);
  const [waitGraceMs, setWaitGraceMs] = useState(settings.waitModeSustainMs);
  const [countInEnabled, setCountInEnabled] = useState(settings.countInEnabled);
  const [countInClickEnabled, setCountInClickEnabled] = useState(true);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [abLoopBarA, setAbLoopBarA] = useState<number | null>(null);
  const [abLoopBarB, setAbLoopBarB] = useState<number | null>(null);
  const [abLoopStartSpeed, setAbLoopStartSpeed] = useState(0.5);
  const [abLoopAutoBump, setAbLoopAutoBump] = useState(true);
  const [isMicListening, setIsMicListening] = useState(false);
  const [isTunerOpen, setIsTunerOpen] = useState(false);
  const [isAudioSuspended, setIsAudioSuspended] = useState(false);
  const [detectedNote, setDetectedNote] = useState<DetectedNote | null>(null);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [activeMidiNotes, setActiveMidiNotes] = useState<Set<number>>(new Set());
  const [isMidiConnected, setIsMidiConnected] = useState(false);
  const [midiDeviceName, setMidiDeviceName] = useState<string | null>(null);
  const [comboStreak, setComboStreak] = useState(0);
  const [perfectCount, setPerfectCount] = useState(0);
  const [goodCount, setGoodCount] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [arcadeSummary, setArcadeSummary] = useState<ArcadeSessionSummary | null>(null);

  const midiSupported = isWebMidiSupported();
  const activeTrack = tracks[activeTrackIndex] ?? tracks[0];
  const activeTimeline = timelines[activeTrack?.index ?? activeTrackIndex];
  const activeCategory: TrackCategory = activeTimeline?.category ?? activeTrack?.category ?? (score?.instrument ?? settings.defaultInstrument);
  const effectiveBpm = Math.round(baseBpm * playbackSpeed);
  const abLoopTickRange = abLoopBarA !== null && abLoopBarB !== null
    ? abLoopRef.current.resolveTickRange(barRanges)
    : null;

  const liveRef = useRef({
    practiceMode,
    hitWindow,
    effectiveBpm,
    currentTick,
    isPlaying,
    isTunerOpen,
    countInEnabled,
    countInClickEnabled,
    activeMidiNotes,
    barRanges,
    scoreTitle: score?.title ?? 'Practice Session',
  });
  liveRef.current = {
    practiceMode,
    hitWindow,
    effectiveBpm,
    currentTick,
    isPlaying,
    isTunerOpen,
    countInEnabled,
    countInClickEnabled,
    activeMidiNotes,
    barRanges,
    scoreTitle: score?.title ?? 'Practice Session',
  };

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 820px) and (orientation: landscape)');
    const sync = () => setIsLandscapeWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemPrefersDark(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    playbackClockRef.current.setPlaying(isPlaying, performance.now());
  }, [isPlaying]);

  useEffect(() => {
    playbackClockRef.current.setTempo(playbackSpeed, baseBpm, performance.now());
  }, [playbackSpeed, baseBpm]);

  const resolvedTheme: ResolvedTheme =
    settings.themeMode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : settings.themeMode;

  const syncArcadeStats = () => {
    const eng = arcadeRef.current;
    setComboStreak(eng.comboStreak);
    setPerfectCount(eng.perfectCount);
    setGoodCount(eng.goodCount);
    setMissCount(eng.missCount);
  };

  const handleDetectedNote = (note: DetectedNote) => {
    setDetectedNote(note);
    const live = liveRef.current;
    if (live.isTunerOpen) return;

    if (live.practiceMode === 'WAIT') {
      const res = waitCtrlRef.current.evaluateInput(note, live.activeMidiNotes, note.timestampMs);
      if (res.type === 'ADVANCE_TO') {
        stageRef.current?.seekToTick(res.nextTarget.startTick);
        setCurrentTick(res.nextTarget.startTick);
      }
    } else if (live.isPlaying) {
      const grade = arcadeRef.current.evaluateDetectedNote(
        note,
        live.currentTick,
        live.effectiveBpm,
        live.hitWindow
      );
      if (grade) syncArcadeStats();
    }
  };

  useEffect(() => {
    const audioMgr = new WebAudioInputManager({
      onDetectedNote: handleDetectedNote,
      onRmsLevel: setRmsLevel,
      onAudioSuspendedChange: setIsAudioSuspended,
      onError: setErrorMsg,
    });
    audioMgrRef.current = audioMgr;

    const midiMgr = new WebMidiManager({
      onConnectionChange: (connected, name) => {
        setIsMidiConnected(connected);
        setMidiDeviceName(name);
      },
      onDetectedNote: handleDetectedNote,
      onActiveNotesChange: setActiveMidiNotes,
    });
    midiMgrRef.current = midiMgr;
    void midiMgr.start();

    return () => {
      if (countInTimerRef.current) window.clearTimeout(countInTimerRef.current);
      audioMgr.stop();
      midiMgr.stop();
    };
  }, []);

  useEffect(() => {
    audioMgrRef.current?.setMode(
      isTunerOpen ? 'CHROMATIC_TUNER' : activeCategory === 'DRUMS' ? 'DRUMS' : 'PITCH'
    );
  }, [isTunerOpen, activeCategory]);

  // Live sync Settings screen changes into Practice DSP & mode engines
  useEffect(() => {
    audioMgrRef.current?.setMicGateSettings(settings.micNoiseGate, settings.pickAttackDelayMs);
  }, [settings.micNoiseGate, settings.pickAttackDelayMs]);

  useEffect(() => {
    setHitWindow(HIT_WINDOWS[settings.hitWindowPreset]);
  }, [settings.hitWindowPreset]);

  useEffect(() => {
    setWaitGraceMs(settings.waitModeSustainMs);
    waitCtrlRef.current.setGraceWindowMs(settings.waitModeSustainMs);
  }, [settings.waitModeSustainMs]);

  useEffect(() => {
    setCountInEnabled(settings.countInEnabled);
  }, [settings.countInEnabled]);

  useEffect(() => {
    abLoopRef.current.speedBumpStep = settings.autoSpeedUpStepPercent / 100;
  }, [settings.autoSpeedUpStepPercent]);

  useEffect(() => {
    if (!bossBarLaunch) return;
    const barIdx = Math.max(0, bossBarLaunch.barNumber - 1);
    abLoopRef.current.setLoopRange(barIdx, barIdx);
    abLoopRef.current.startSpeed = bossBarLaunch.startSpeed;
    abLoopRef.current.autoBumpEnabled = true;
    setAbLoopBarA(barIdx);
    setAbLoopBarB(barIdx);
    setAbLoopStartSpeed(bossBarLaunch.startSpeed);
    setAbLoopAutoBump(true);
    setPracticeMode('AB_LOOP');
    setIsLooping(true);
    setPlaybackSpeed(bossBarLaunch.startSpeed);
  }, [bossBarLaunch?.token]);

  // Rebuild Wait & Arcade targets when track/score/split changes
  useEffect(() => {
    const targets = buildExpectedBeatTargets(activeTimeline, barRanges, settings.pianoSplitMode);
    waitCtrlRef.current.setTargets(targets, currentTick);
    arcadeRef.current.setTargets(targets);
    syncArcadeStats();
  }, [activeTimeline, barRanges, settings.pianoSplitMode]);

  const cancelCountIn = () => {
    if (countInTimerRef.current) {
      window.clearTimeout(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    setCountInBeat(null);
  };

  const playWithOptionalCountIn = (seekTick?: number) => {
    if (!liveRef.current.countInEnabled) {
      if (seekTick !== undefined) stageRef.current?.seekToTick(seekTick);
      stageRef.current?.play();
      return;
    }
    cancelCountIn();
    const beatMs = Math.max(220, Math.min(1200, Math.round(60_000 / Math.max(20, liveRef.current.effectiveBpm))));
    let beat = 1;
    const step = () => {
      setCountInBeat(beat);
      if (liveRef.current.countInClickEnabled) {
        playMetronomeClick(beat === 1, settings.metronomeClickVolume);
      }
      if (beat >= 4) {
        countInTimerRef.current = window.setTimeout(() => {
          setCountInBeat(null);
          countInTimerRef.current = null;
          if (seekTick !== undefined) stageRef.current?.seekToTick(seekTick);
          stageRef.current?.play();
        }, beatMs);
      } else {
        beat++;
        countInTimerRef.current = window.setTimeout(step, beatMs);
      }
    };
    step();
  };

  const handlePlayPause = () => {
    if (countInBeat !== null) {
      cancelCountIn();
      return;
    }
    if (isPlaying) {
      stageRef.current?.pause();
    } else {
      playWithOptionalCountIn();
    }
  };

  const toggleMic = async () => {
    if (isMicListening) {
      audioMgrRef.current?.stop();
      setIsMicListening(false);
    } else {
      const ok = await audioMgrRef.current?.start(
        activeCategory === 'DRUMS' ? 'DRUMS' : 'PITCH'
      );
      setIsMicListening(Boolean(ok));
    }
  };

  const openTuner = async () => {
    setIsTunerOpen(true);
    if (!isMicListening && !isMidiConnected) {
      const ok = await audioMgrRef.current?.start('CHROMATIC_TUNER');
      if (ok) setIsMicListening(true);
    }
  };

  const handleScoreFinished = async () => {
    if (practiceMode === 'ARCADE' && (isMicListening || isMidiConnected || perfectCount + goodCount + missCount > 0)) {
      const summary = arcadeRef.current.buildSummary(score?.title ?? 'Practice Session', barRanges);
      setArcadeSummary(summary);
      await onLogSession(Math.max(30, Math.round(currentMs / 1000)), effectiveBpm, {
        accuracyPercent: summary.accuracyPercent,
        perfectCount: summary.perfectCount,
        goodCount: summary.goodCount,
        missCount: summary.missCount,
        maxCombo: summary.maxCombo,
        barHeatmapData: ArcadeScoringEngine.serializeBarHeatmap(summary.barHeatmap),
      });
      if (summary.missCount === 0 && summary.perfectCount + summary.goodCount >= 5) {
        await onUnlockSkillAchievement('clean_sweep', 1);
      }
      if (!settings.showGhostHand && !settings.showFingerNumbers) {
        await onUnlockSkillAchievement('ghost_buster', 1);
      }
    }
  };

  const handleBarTapped = (barIndex: number) => {
    if (practiceMode !== 'AB_LOOP') return;
    abLoopRef.current.onBarTapped(barIndex);
    setAbLoopBarA(abLoopRef.current.barAIndex);
    setAbLoopBarB(abLoopRef.current.barBIndex);
    if (abLoopRef.current.hasCompleteLoop()) setIsLooping(true);
  };

  const handlePracticeBarFromHeatmap = (barNumber: number) => {
    const idx = Math.max(0, barNumber - 1);
    abLoopRef.current.setLoopRange(idx, idx);
    setAbLoopBarA(idx);
    setAbLoopBarB(idx);
    setPracticeMode('AB_LOOP');
    setIsLooping(true);
    setPlaybackSpeed(abLoopStartSpeed);
    setArcadeSummary(null);
    const startTick = barRanges.find((b) => b.barIndex === idx)?.startTick ?? 0;
    playWithOptionalCountIn(startTick);
  };

  const toggleMute = (idx: number) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.index !== idx) return t;
        const nextMuted = !t.isMuted;
        stageRef.current?.setTrackMuted(idx, nextMuted);
        return { ...t, isMuted: nextMuted };
      })
    );
  };

  const toggleSolo = (idx: number) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.index !== idx) return t;
        const nextSolo = !t.isSolo;
        stageRef.current?.setTrackSolo(idx, nextSolo);
        return { ...t, isSolo: nextSolo };
      })
    );
  };

  const changeVolume = (idx: number, volume: number) => {
    setTracks((prev) => prev.map((t) => (t.index === idx ? { ...t, volume } : t)));
    stageRef.current?.setTrackVolume(idx, volume);
  };

  const resetMix = () => {
    stageRef.current?.resetTrackMix();
    setTracks((prev) => prev.map((t) => ({ ...t, isMuted: false, isSolo: false, volume: 1.0 })));
  };

  const toggleDrumLane = (lane: DrumLane) => {
    setEnabledDrumLanes((prev) => {
      if (prev.includes(lane)) return prev.length > 1 ? prev.filter((l) => l !== lane) : prev;
      return ALL_DRUM_LANES.filter((l) => l === lane || prev.includes(l));
    });
  };

  const handleLog = async () => {
    const secs = Math.max(60, Math.round(currentMs / 1000));
    const summary = arcadeRef.current.buildSummary(score?.title ?? 'Practice Session', barRanges);
    await onLogSession(secs, effectiveBpm, {
      accuracyPercent: summary.accuracyPercent,
      perfectCount: summary.perfectCount,
      goodCount: summary.goodCount,
      missCount: summary.missCount,
      maxCombo: summary.maxCombo,
      barHeatmapData: ArcadeScoringEngine.serializeBarHeatmap(summary.barHeatmap),
    });
    setLoggedToast(`Logged ${formatDurationSeconds(secs)} • ${effectiveBpm} BPM`);
    window.setTimeout(() => setLoggedToast(null), 2400);
  };

  const isHybrid = settings.practiceLayoutMode === 'HYBRID';
  const isNotedropHybrid = isHybrid && (activeCategory === 'GUITAR' || activeCategory === 'BASS');
  const resolvedNotation = resolvePracticeNotationConfig({
    showSheetMusic: settings.showSheetMusic,
    showTablature: settings.showTablature,
    practiceLayoutMode: settings.practiceLayoutMode,
    scrollingLayout: settings.scrollingLayout,
    activeCategory,
  });
  const effectiveShowScore = isNotedropHybrid
    ? (settings.showScorePanel && settings.showSheetMusic && !settings.showTablature)
    : (settings.showScorePanel && resolvedNotation.isNotationVisible);
  const effectiveShowVisualizer = isNotedropHybrid || settings.showVisualizerPanel || !effectiveShowScore;
  const useSideBySideDrums = !isHybrid && isLandscapeWide && activeCategory === 'DRUMS' && effectiveShowScore && effectiveShowVisualizer;
  const vizTitle = activeCategory === 'GUITAR' ? 'Fretboard' : activeCategory === 'BASS' ? 'Bass Fretboard' : activeCategory === 'PIANO' ? 'Piano' : activeCategory === 'DRUMS' ? 'Drum Highway' : 'Visualizer';

  const scoreNode = !score ? (
    <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <h3>No Score Loaded</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 320 }}>
        Import a Guitar Pro, MusicXML, or MIDI file from your Library — or tap Sample to play offline right away.
      </p>
      <button className="btn btn-primary" onClick={onOpenLibrary}>Open Library</button>
    </div>
  ) : (
    <div className="alphatab-card">
      <AlphaTabStage
        ref={stageRef}
        score={score}
        activeTrackIndex={activeTrackIndex}
        staveProfile={resolvedNotation.staveProfile}
        scrollingLayout={resolvedNotation.layoutMode}
        scale={resolvedNotation.scale}
        isHybridFade={isHybrid}
        resolvedTheme={resolvedTheme}
        playbackSpeed={playbackSpeed}
        backingTrackVolume={settings.backingTrackVolume}
        highContrastStaff={settings.highContrastStaff}
        isLooping={isLooping}
        abLoopTickRange={abLoopTickRange}
        onScoreLoaded={(info) => {
          setBaseBpm(info.bpm);
          setTracks(info.tracks);
          setBarRanges(info.barRanges);
          setTimelines(info.timelines);
          setActiveTrackIndex(0);
          setErrorMsg(null);
          playbackClockRef.current.setTempo(playbackSpeed, info.bpm, performance.now());
          playbackClockRef.current.snapTo(0, 0, performance.now());
          lastDisplaySecRef.current = 0;
          setCurrentMs(0);
          setCurrentTick(0);
          setClockVersion((v) => v + 1);
        }}
        onPlayerReady={setIsPlayerReady}
        onPlayerStateChanged={setIsPlaying}
        onPlayerFinished={() => void handleScoreFinished()}
        onBarTapped={handleBarTapped}
        onPositionChanged={(ms, _end, tick, isSeek, originalTempo) => {
          const perfNow = performance.now();
          const safeTempo = typeof originalTempo === 'number' && originalTempo > 20 ? originalTempo : baseBpm;
          playbackClockRef.current.syncAuthoritative({
            songTimeMs: Math.max(0, ms),
            songTick: Math.max(0, tick),
            perfNowMs: perfNow,
            playbackSpeed,
            baseBpm: safeTempo,
            isSeek,
          });

          // Only re-render topbar timer once per second (or on explicit seek)
          if (ms >= 0) {
            const sec = Math.floor(ms / 1000);
            if (isSeek || sec !== lastDisplaySecRef.current) {
              lastDisplaySecRef.current = sec;
              setCurrentMs(ms);
            }
          }

          if (tick >= 0) {
            // Detect A-B loop wrap-around for auto speed trainer
            if (practiceMode === 'AB_LOOP' && abLoopTickRange && prevTickRef.current > abLoopTickRange[0] + 240 && tick < prevTickRef.current - 240) {
              const acc = arcadeRef.current.accuracyPercentForBarRange(abLoopRef.current.barAIndex!, abLoopRef.current.barBIndex!);
              const res = abLoopRef.current.onLoopCompleted(acc, playbackSpeed);
              arcadeRef.current.reset();
              syncArcadeStats();
              setPlaybackSpeed(res.nextSpeed);
              if (res.didBumpSpeed && abLoopRef.current.startSpeed <= 0.55 && res.nextSpeed >= 0.99) {
                void onUnlockSkillAchievement('speed_demon', 1);
              }
              if (res.didBumpSpeed && !settings.showGhostHand && !settings.showFingerNumbers) {
                void onUnlockSkillAchievement('ghost_buster', 1);
              }
              playbackClockRef.current.snapTo(Math.max(0, ms), tick, perfNow);
              setClockVersion((v) => v + 1);
            }
            prevTickRef.current = tick;
            liveRef.current.currentTick = tick;

            // Guitar/Bass Three.js & Floating Tab Strip read playbackClockRef directly in rAF;
            // only bump React state on explicit seeks or for non-fretboard visualizers (Piano/Drums).
            if (isSeek) {
              setClockVersion((v) => v + 1);
              setCurrentTick(tick);
            } else if (activeCategory !== 'GUITAR' && activeCategory !== 'BASS') {
              setCurrentTick(tick);
            }

            if (practiceMode === 'ARCADE' && isPlaying && (isMicListening || isMidiConnected)) {
              const missed = arcadeRef.current.sweepMissedTargets(tick, effectiveBpm, hitWindow);
              if (missed > 0) syncArcadeStats();
            }
          }
        }}
        onError={setErrorMsg}
      />
      {isHybrid && <div className="alphatab-hybrid-vignette" aria-hidden="true" />}
    </div>
  );

  const isFretboardTrack = activeCategory === 'GUITAR' || activeCategory === 'BASS';
  const visualizerNode = (
    <div
      className="practice-visualizer-frame"
      style={isFretboardTrack ? { border: isNotedropHybrid ? 'none' : undefined, background: 'var(--bg)' } : undefined}
    >
      <PlayAlongPanel
        category={activeCategory}
        fallbackInstrument={settings.defaultInstrument}
        timeline={activeTimeline}
        barRanges={barRanges}
        currentTick={currentTick}
        playbackClockRef={playbackClockRef}
        clockVersion={clockVersion}
        effectiveBpm={effectiveBpm}
        isPlaying={isPlaying}
        showTabOverlay={isNotedropHybrid && settings.showTablature}
        resolvedTheme={resolvedTheme}
        guitarStyle={settings.guitarStyle}
        onGuitarStyleChange={(guitarStyle) => onUpdateSettings({ guitarStyle })}
        pianoSplitMode={settings.pianoSplitMode}
        pianoKeyCount={settings.pianoKeyCount}
        showPianoFallingNotes={settings.showPianoFallingNotes}
        showPianoKeyLabels={settings.showPianoKeyLabels}
        drumLookaheadBeats={settings.drumLookaheadBeats}
        enabledDrumLanes={enabledDrumLanes}
      />
    </div>
  );

  const panesClassName = [
    'practice-panes',
    useSideBySideDrums ? 'practice-panes--drums-side' : '',
    isHybrid ? 'practice-panes--hybrid' : '',
  ].filter(Boolean).join(' ');

  const scorePaneClassName = [
    'practice-score-pane',
    isHybrid ? 'practice-score-pane--hybrid' : '',
    isHybrid && resolvedNotation.staveProfile === 'SCORE_TAB' ? 'practice-score-pane--hybrid-tall' : '',
    !effectiveShowScore ? 'practice-score-pane--hidden' : '',
  ].filter(Boolean).join(' ');

  const visualizerPaneClassName = [
    'practice-visualizer-pane',
    !effectiveShowScore || isHybrid ? 'practice-visualizer-pane--expanded' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="practice-shell">
      {!isFocusMode && (
        <header className="practice-topbar">
          <div className="practice-topbar-row1">
            <div className="practice-topbar-info">
              <div className="practice-topbar-title">
                {score?.title ?? 'Practice Studio'}
              </div>
              <div className="practice-topbar-meta tabular-nums">
                {effectiveBpm} BPM • {playbackSpeed.toFixed(1)}x • {formatDurationSeconds(currentMs / 1000)}
              </div>
            </div>

            <button
              className="icon-btn practice-topbar-help"
              aria-label="Practice help"
              onClick={onOpenHelp}
            >
              <HelpCircle size={18} />
            </button>
          </div>

          <div className="practice-topbar-row2">
            <div className="practice-topbar-chips">
              <button
                className={`chip ${isHybrid ? 'active' : ''}`}
                aria-label="Toggle Hybrid practice view"
                onClick={() => onUpdateSettings({ practiceLayoutMode: isHybrid ? 'STANDARD' : 'HYBRID' })}
              >
                <LayoutPanelTop size={14} />
                Hybrid
              </button>
              <button
                className="chip practice-track-chip"
                onClick={() => setShowTracksModal(true)}
              >
                <Layers size={14} />
                <span>{activeTrack?.name ?? 'Tracks'}</span>
              </button>
            </div>

            <div className="practice-topbar-tools">
              <button className="icon-btn" aria-label="Chromatic tuner" onClick={() => void openTuner()}>
                <AudioWaveform size={18} />
              </button>
              <button className="icon-btn" aria-label="Controls" onClick={() => setShowControlsModal(true)}>
                <SlidersHorizontal size={18} />
              </button>
              <button className="icon-btn" aria-label="Focus mode" onClick={() => onFocusModeChange(true)}>
                <Maximize2 size={18} />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* iPad/Safari AudioContext unlock banner */}
      {isAudioSuspended && (
        <button
          className="btn btn-tonal"
          style={{ borderRadius: 0, width: '100%' }}
          onClick={() => void audioMgrRef.current?.unlockAudio()}
        >
          <Volume2 size={15} /> Tap to enable microphone audio (iPad/Safari)
        </button>
      )}

      <div className="practice-stage" style={{ position: 'relative' }}>
        {!isFocusMode && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                className={`chip ${settings.showSheetMusic ? 'active' : ''}`}
                aria-label="Toggle Sheet Music"
                onClick={() => onUpdateSettings({ showSheetMusic: !settings.showSheetMusic })}
              >
                Sheet
              </button>
              <button
                className={`chip ${settings.showTablature ? 'active' : ''}`}
                aria-label="Toggle Easy Tab"
                onClick={() => onUpdateSettings({ showTablature: !settings.showTablature })}
              >
                Easy Tab
              </button>
              {resolvedNotation.isNotationVisible && (
                <button
                  className="chip"
                  aria-label="Collapse or expand score panel"
                  onClick={() => onUpdateSettings({ showScorePanel: !settings.showScorePanel })}
                >
                  {isHybrid ? 'Tab Strip' : 'Score'} {settings.showScorePanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
              {!resolvedNotation.isNotationVisible && (
                <span className="badge" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>
                  Visualizer Focus
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {practiceMode === 'WAIT' && (
                <button className="chip" onClick={() => {
                  const res = waitCtrlRef.current.skipCurrentTarget();
                  if (res.type === 'ADVANCE_TO') stageRef.current?.seekToTick(res.nextTarget.startTick);
                }}>
                  <SkipForward size={13} /> Skip
                </button>
              )}
              {practiceMode === 'ARCADE' && (perfectCount + goodCount + missCount > 0) && (
                <span className="badge tabular-nums">x{comboStreak} • {Math.round(arcadeRef.current.currentAccuracyPercent())}%</span>
              )}
              {detectedNote && isMicListening && (
                <span className="badge tabular-nums" style={{ color: 'var(--primary)' }}>
                  {detectedNote.drumLane ?? midiNoteName(detectedNote.midiNote)}
                </span>
              )}
              {loggedToast && <span className="badge tabular-nums" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>{loggedToast}</span>}
              {errorMsg && <span className="badge" style={{ background: 'var(--error-container)', color: 'var(--error)' }}>{errorMsg}</span>}
            </div>
          </div>
        )}

        <div className={panesClassName}>
          <div className={scorePaneClassName}>
            {scoreNode}
          </div>

          {effectiveShowVisualizer && (
            <div className={visualizerPaneClassName}>
              {!isFocusMode && effectiveShowScore && (
                <button
                  className="chip"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => onUpdateSettings({ showVisualizerPanel: !settings.showVisualizerPanel })}
                >
                  {vizTitle} {settings.showVisualizerPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
              {visualizerNode}
            </div>
          )}

          {!isFocusMode && effectiveShowScore && !effectiveShowVisualizer && (
            <button
              className="chip"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => onUpdateSettings({ showVisualizerPanel: true })}
            >
              {vizTitle} <ChevronDown size={14} />
            </button>
          )}
        </div>

        {countInBeat !== null && <CountInOverlay beatNumber={countInBeat} />}
      </div>

      {!isFocusMode && (
        <footer className="transport-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="btn btn-primary" disabled={!score || !isPlayerReady} onClick={handlePlayPause}>
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              {isPlaying ? 'Pause' : isPlayerReady ? 'Play' : 'Loading...'}
            </button>
            <button className="icon-btn" aria-label="Stop" disabled={!score} onClick={() => {
              cancelCountIn();
              stageRef.current?.stop();
              playbackClockRef.current.snapTo(0, 0, performance.now());
              lastDisplaySecRef.current = 0;
              setCurrentMs(0);
              setCurrentTick(0);
              setClockVersion((v) => v + 1);
            }}>
              <Square size={18} />
            </button>
            <button className={`chip ${isLooping ? 'active' : ''}`} onClick={() => setIsLooping((v) => !v)}>
              <Repeat size={14} />
            </button>
            <button className={`chip ${isMicListening || (midiSupported && isMidiConnected) ? 'active' : ''}`} onClick={() => void toggleMic()} aria-label="Toggle microphone">
              {midiSupported && isMidiConnected ? <Usb size={14} /> : isMicListening ? <Mic size={14} /> : <MicOff size={14} />}
            </button>
          </div>
          <button className="btn btn-outline" onClick={() => void handleLog()}>
            <Save size={15} /> Log
          </button>
        </footer>
      )}

      {isFocusMode && (
        <div className="focus-pill">
          <button className="btn btn-primary" style={{ padding: '6px 12px' }} disabled={!score || !isPlayerReady} onClick={handlePlayPause}>
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="icon-btn" aria-label="Exit focus mode" onClick={() => onFocusModeChange(false)}>
            <Minimize2 size={18} />
          </button>
        </div>
      )}

      {isTunerOpen && (
        <ChromaticTunerModal
          detectedNote={detectedNote}
          rmsLevel={rmsLevel}
          isMidiSupported={midiSupported}
          isMidiConnected={isMidiConnected}
          midiDeviceName={midiDeviceName}
          isAudioSuspended={isAudioSuspended}
          onUnlockAudio={() => void audioMgrRef.current?.unlockAudio()}
          onClose={() => setIsTunerOpen(false)}
        />
      )}

      {arcadeSummary && (
        <ArcadeSummaryModal
          summary={arcadeSummary}
          onPracticeBar={handlePracticeBarFromHeatmap}
          onClose={() => setArcadeSummary(null)}
        />
      )}

      {showTracksModal && (
        <div className="modal-backdrop" onClick={() => setShowTracksModal(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="page-header">
              <h3>Tracks & Mixer</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                {tracks.length > 0 && (
                  <button className="btn btn-outline" onClick={resetMix}><RotateCcw size={14} /> Reset Mix</button>
                )}
                <button className="icon-btn" onClick={() => setShowTracksModal(false)}><X size={18} /></button>
              </div>
            </div>
            {tracks.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Load a score to view its tracks.</p>
            ) : (
              tracks.map((track) => (
                <div key={track.index} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <button
                      className={`chip ${activeTrackIndex === track.index ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTrackIndex(track.index);
                        setShowTracksModal(false);
                      }}
                    >
                      {track.name}
                    </button>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className={`chip ${track.isMuted ? 'active' : ''}`} onClick={() => toggleMute(track.index)}>M</button>
                      <button className={`chip ${track.isSolo ? 'active' : ''}`} onClick={() => toggleSolo(track.index)}>S</button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)', width: 38 }}>{Math.round(track.volume * 100)}%</span>
                    <input type="range" min={0} max={1.5} step={0.05} value={track.volume} onChange={(e) => changeVolume(track.index, Number(e.target.value))} style={{ flex: 1 }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showControlsModal && (
        <PracticeControlsSheet
          activeCategory={activeCategory}
          practiceMode={practiceMode}
          hitWindow={hitWindow}
          waitGraceMs={waitGraceMs}
          comboStreak={comboStreak}
          perfectCount={perfectCount}
          goodCount={goodCount}
          missCount={missCount}
          abLoopBarA={abLoopBarA}
          abLoopBarB={abLoopBarB}
          abLoopStartSpeed={abLoopStartSpeed}
          abLoopAutoBump={abLoopAutoBump}
          countInEnabled={countInEnabled}
          countInClickEnabled={countInClickEnabled}
          playbackSpeed={playbackSpeed}
          baseBpm={baseBpm}
          settings={settings}
          enabledDrumLanes={enabledDrumLanes}
          onSelectPracticeMode={(mode) => { setPracticeMode(mode); setErrorMsg(null); }}
          onSetHitWindow={setHitWindow}
          onSetWaitGraceMs={(ms) => { setWaitGraceMs(ms); waitCtrlRef.current.setGraceWindowMs(ms); }}
          onSkipWaitNote={() => {
            const res = waitCtrlRef.current.skipCurrentTarget();
            if (res.type === 'ADVANCE_TO') stageRef.current?.seekToTick(res.nextTarget.startTick);
          }}
          onSetAbLoopStartSpeed={(spd) => { setAbLoopStartSpeed(spd); abLoopRef.current.startSpeed = spd; }}
          onToggleAbLoopAutoBump={() => { const next = !abLoopAutoBump; setAbLoopAutoBump(next); abLoopRef.current.autoBumpEnabled = next; }}
          onClearAbLoop={() => { abLoopRef.current.clearLoop(); setAbLoopBarA(null); setAbLoopBarB(null); }}
          onToggleCountIn={() => setCountInEnabled((v) => !v)}
          onToggleCountInClick={() => setCountInClickEnabled((v) => !v)}
          onSetSpeed={(spd) => setPlaybackSpeed(Math.max(0.1, Math.min(1.5, spd)))}
          onUpdateSettings={onUpdateSettings}
          onToggleDrumLane={toggleDrumLane}
          onClose={() => setShowControlsModal(false)}
        />
      )}
    </div>
  );
}
