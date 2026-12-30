import { CheckCircle2, Mic, MicOff, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { midiToFrequency, type DetectedNote } from '../engine/audioModels';
import { playMetronomeClick } from '../engine/WebAudioInputManager';
import type { BarTickRange } from '../engine/practiceModels';
import {
  advanceVocalHoldProgress,
  evaluateTimingPulseDeltaMs,
  type InstrumentSkillQuestionMeta,
} from '../learn/instrumentSkills';
import { resolveFrettedProfileId } from '../music/frettedProfiles';
import { DEFAULT_TICKS_PER_BEAT, PlaybackClock } from '../music/playbackClock';
import { midiNoteName } from '../music/playAlongExtractor';
import { ALL_DRUM_LANES, DRUM_LANE_META, type DrumLane } from '../music/playAlongModels';
import type { AppSettings } from '../storage/db';
import type { ResolvedTheme } from '../utils/practiceLayout';
import { LearnVisualStage } from './LearnNotationSvg';
import { PlayAlongPanel } from './visualizers/PlayAlongPanel';

interface InstrumentSkillStageProps {
  meta: InstrumentSkillQuestionMeta;
  questionKey: string;
  settings: AppSettings;
  resolvedTheme: ResolvedTheme;
  isMicOn: boolean;
  liveDetectedNoteRef: RefObject<DetectedNote | null>;
  lastLiveNote: number | null;
  lastDrumLane: DrumLane | null;
  disabled: boolean;
  onToggleMic: () => void;
  onHearIt: () => void;
  onToggleViolinTapes: () => void;
  onDrumPadHit: (lane: DrumLane) => void;
  onTimingResult: (verdict: 'TIGHT' | 'GOOD' | 'MISS', absOffsetMs: number) => void;
  onVocalHoldComplete: () => void;
}

export function InstrumentSkillStage({
  meta,
  questionKey,
  settings,
  resolvedTheme,
  isMicOn,
  liveDetectedNoteRef,
  lastLiveNote,
  lastDrumLane,
  disabled,
  onToggleMic,
  onHearIt,
  onToggleViolinTapes,
  onDrumPadHit,
  onTimingResult,
  onVocalHoldComplete,
}: InstrumentSkillStageProps) {
  const playbackClockRef = useRef(new PlaybackClock());
  const [clockVersion, setClockVersion] = useState(0);
  const [currentTick, setCurrentTick] = useState(0);
  const [pulsePhase, setPulsePhase] = useState(0);
  const [pulseOriginMs, setPulseOriginMs] = useState(() => performance.now());
  const [lastTimingMsg, setLastTimingMsg] = useState<string | null>(null);
  const [holdMs, setHoldMs] = useState(0);
  const [liveCents, setLiveCents] = useState<number | null>(null);
  const holdCompletedRef = useRef(false);

  const isFretboard =
    meta.instrument === 'GUITAR' ||
    meta.instrument === 'BASS' ||
    meta.instrument === 'UKULELE' ||
    meta.instrument === 'VIOLIN' ||
    meta.instrument === 'MANDOLIN';

  const barRanges: BarTickRange[] = useMemo(
    () => [{ barIndex: 0, barNumber: 1, startTick: 0, endTick: DEFAULT_TICKS_PER_BEAT * 4 }],
    []
  );

  const frettedProfileId = resolveFrettedProfileId(
    meta.instrument,
    meta.timeline.fretboard?.stringCount,
    settings.bassStringCount
  );

  // Reset local clock & hold state smoothly whenever the question advances
  useEffect(() => {
    const now = performance.now();
    playbackClockRef.current.setTempo(1.0, meta.bpm, now);
    playbackClockRef.current.setPlaying(true, now);
    playbackClockRef.current.snapTo(0, 0, now);
    setClockVersion((v) => v + 1);
    setCurrentTick(0);
    setPulseOriginMs(now);
    setLastTimingMsg(null);
    setHoldMs(0);
    setLiveCents(null);
    holdCompletedRef.current = false;
  }, [questionKey, meta.bpm]);

  // Smooth loop clock + timing pulse + vocal ±15¢ hold tracker
  useEffect(() => {
    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastBeatIdx = -1;
    let lastTickUiMs = 0;
    const loopTicks = DEFAULT_TICKS_PER_BEAT * (meta.interaction === 'TIMING_PULSE' ? 4 : 3);
    const periodMs = Math.max(300, Math.round(60_000 / Math.max(40, meta.bpm)));

    const step = (now: number) => {
      const dt = Math.max(0, Math.min(100, now - lastFrameMs));
      lastFrameMs = now;

      const sample = playbackClockRef.current.sample(now);
      if (sample.tick >= loopTicks) {
        playbackClockRef.current.snapTo(0, 0, now);
        setClockVersion((v) => v + 1);
      }

      if (now - lastTickUiMs > 60) {
        lastTickUiMs = now;
        if (!isFretboard && meta.instrument !== 'HARMONICA' && meta.instrument !== 'VOCALS') {
          setCurrentTick(sample.tick % loopTicks);
        }
        if (meta.interaction === 'TIMING_PULSE') {
          const elapsed = now - pulseOriginMs;
          const phase = (((elapsed % periodMs) + periodMs) % periodMs) / periodMs;
          setPulsePhase(phase);
          const beatIdx = Math.floor(elapsed / periodMs);
          if (beatIdx > lastBeatIdx && !disabled) {
            lastBeatIdx = beatIdx;
            if (settings.metronomeClickVolume > 0) {
              playMetronomeClick(beatIdx % 4 === 0, Math.min(0.4, settings.metronomeClickVolume));
            }
          }
        }
      }

      if (meta.interaction === 'VOCAL_HOLD' && !disabled && !holdCompletedRef.current) {
        const targetMidi = meta.targetMidis[0] ?? 60;
        const targetFreq = midiToFrequency(targetMidi);
        const tol = meta.holdToleranceCents ?? 15;
        const targetMs = meta.holdDurationMs ?? 2000;
        const live = liveDetectedNoteRef.current;
        const isFresh = live !== null && performance.now() - live.timestampMs < 350;
        const cents = isFresh && live.frequency > 0 ? 1200 * Math.log2(live.frequency / targetFreq) : null;
        setLiveCents(cents);
        setHoldMs((prev) => {
          const next = advanceVocalHoldProgress(prev, dt, cents, tol, targetMs);
          if (next >= targetMs && !holdCompletedRef.current) {
            holdCompletedRef.current = true;
            window.setTimeout(onVocalHoldComplete, 60);
          }
          return next;
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    meta.bpm,
    meta.instrument,
    meta.interaction,
    meta.targetMidis,
    meta.holdDurationMs,
    meta.holdToleranceCents,
    isFretboard,
    disabled,
    pulseOriginMs,
    settings.metronomeClickVolume,
    liveDetectedNoteRef,
    onVocalHoldComplete,
  ]);

  const handleTimingTap = () => {
    if (disabled) return;
    const periodMs = Math.max(300, Math.round(60_000 / Math.max(40, meta.bpm)));
    const res = evaluateTimingPulseDeltaMs(performance.now(), periodMs, pulseOriginMs);
    setLastTimingMsg(`${res.verdict} (${res.absOffsetMs}ms)`);
    onTimingResult(res.verdict, res.absOffsetMs);
  };

  const holdTargetMs = meta.holdDurationMs ?? 2000;
  const holdPct = Math.min(100, Math.round((holdMs / Math.max(1, holdTargetMs)) * 100));
  const vizHeight = isFretboard ? 224 : meta.instrument === 'VOCALS' ? 196 : 164;

  return (
    <div className="instrument-skill-stage">
      {meta.showStaffVisual && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
          <LearnVisualStage visual={meta.showStaffVisual} onHearIt={onHearIt} />
        </div>
      )}

      <div className="instrument-skill-viz" style={{ height: vizHeight }}>
        <PlayAlongPanel
          category={meta.instrument}
          fallbackInstrument={meta.instrument}
          timeline={meta.timeline}
          barRanges={barRanges}
          currentTick={currentTick}
          playbackClockRef={playbackClockRef}
          clockVersion={clockVersion}
          effectiveBpm={meta.bpm}
          isPlaying={!disabled}
          showTabOverlay={false}
          resolvedTheme={resolvedTheme}
          accentPreset={settings.accentPreset}
          guitarStyle={settings.guitarStyle}
          bassStringCount={settings.bassStringCount}
          frettedProfileId={frettedProfileId}
          ukuleleTuningMode={settings.ukuleleTuningMode}
          harmonicaKey={settings.harmonicaKey}
          showViolinFingerTapes={settings.showViolinFingerTapes}
          showGhostHand={settings.showGhostHand}
          showFingerNumbers={settings.showFingerNumbers}
          colorCodeFingers={settings.colorCodeFingers}
          showUpcomingNotes={settings.showUpcomingNotes}
          upcomingNoteIntensity={settings.upcomingNoteIntensity}
          upcomingLookAheadSec={settings.upcomingLookAheadSec}
          showNextNoteGuide={settings.showNextNoteGuide}
          pianoSplitMode="BOTH"
          pianoKeyCount={25}
          showPianoFallingNotes={false}
          showPianoKeyLabels={settings.showPianoKeyLabels}
          drumLookaheadBeats={2}
          enabledDrumLanes={ALL_DRUM_LANES}
          liveDetectedNoteRef={liveDetectedNoteRef}
          isMicListening={isMicOn}
          onToggleMic={onToggleMic}
        />
      </div>

      {/* Compact Control Strip */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button className={`chip ${isMicOn ? 'active' : ''}`} onClick={onToggleMic}>
            {isMicOn ? <Mic size={14} /> : <MicOff size={14} />}
            {isMicOn ? 'Mic On' : 'Use Mic'}
          </button>
          <button className="chip" onClick={onHearIt}>
            <Volume2 size={14} /> Hear
          </button>
          {meta.instrument === 'VIOLIN' && (
            <button
              className={`chip ${settings.showViolinFingerTapes ? 'active' : ''}`}
              onClick={onToggleViolinTapes}
            >
              Finger Tapes: {settings.showViolinFingerTapes ? 'On' : 'Off'}
            </button>
          )}
        </div>
        <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {meta.instrument === 'DRUMS'
            ? lastDrumLane ? `Hit: ${lastDrumLane}` : 'Tap pad or play'
            : lastLiveNote !== null ? `Heard ${midiNoteName(lastLiveNote)}` : `${meta.bpm} BPM`}
        </span>
      </div>

      {/* Timing Beat-Lock Pulse UI */}
      {meta.interaction === 'TIMING_PULSE' && (
        <div className="timing-pulse-box">
          <div className="timing-pulse-track">
            <div className="timing-pulse-zone" />
            <div
              className="timing-pulse-dot"
              style={{ left: `${Math.round(pulsePhase * 100)}%` }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <button className="btn btn-primary" style={{ flex: 1 }} disabled={disabled} onClick={handleTimingTap}>
              Tap / Play On Beat
            </button>
            {lastTimingMsg && <span className="badge tabular-nums">{lastTimingMsg}</span>}
          </div>
        </div>
      )}

      {/* Sustained Vocal Pitch Hold (±15 cents for 2.0s) */}
      {meta.interaction === 'VOCAL_HOLD' && (
        <div className="vocal-hold-box">
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span>
              {liveCents === null
                ? 'Sing target note into mic'
                : `${liveCents >= 0 ? '+' : ''}${Math.round(liveCents)}¢ (${Math.abs(liveCents) <= (meta.holdToleranceCents ?? 15) ? 'In tune!' : 'Adjust pitch'})`}
            </span>
            <strong>{(holdMs / 1000).toFixed(1)}s / {(holdTargetMs / 1000).toFixed(1)}s</strong>
          </div>
          <div className="vocal-hold-meter">
            <div
              className="vocal-hold-fill"
              style={{ width: `${holdPct}%` }}
            />
          </div>
          <button
            className="btn btn-tonal"
            style={{ fontSize: 12, padding: '6px 12px' }}
            disabled={disabled}
            onClick={onVocalHoldComplete}
          >
            <CheckCircle2 size={14} /> Mark Hold Complete (No Mic)
          </button>
        </div>
      )}

      {/* Compact Drum Pads */}
      {meta.interaction === 'DRUM_PAD_OR_MIC' && (
        <div className="drum-pad-row">
          {ALL_DRUM_LANES.map((lane) => (
            <button
              key={lane}
              className="drum-pad-btn"
              style={{ borderColor: DRUM_LANE_META[lane].color }}
              disabled={disabled}
              onClick={() => onDrumPadHit(lane)}
            >
              {DRUM_LANE_META[lane].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
