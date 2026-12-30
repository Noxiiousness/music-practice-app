import type { RefObject } from 'react';
import type { DetectedNote } from '../../engine/audioModels';
import type { BarTickRange } from '../../engine/practiceModels';
import {
  getFrettedProfile,
  resolveFrettedProfileId,
  type FrettedInstrumentProfileId,
} from '../../music/frettedProfiles';
import type { PlaybackClock } from '../../music/playbackClock';
import type {
  DrumLane,
  TrackCategory,
  TrackPlayAlongTimeline,
} from '../../music/playAlongModels';
import type {
  AccentPreset,
  BassStringCount,
  GuitarStyle,
  HarmonicaKey,
  InstrumentType,
  PianoKeyCount,
  PianoSplitMode,
  UkuleleTuningMode,
} from '../../storage/db';
import type { ResolvedTheme } from '../../utils/practiceLayout';
import { DrumHighwayCanvas } from './DrumHighwayCanvas';
import { HarmonicaStage } from './HarmonicaStage';
import { HybridNotedropStage } from './HybridNotedropStage';
import { PianoCanvas } from './PianoCanvas';
import { VocalsPitchStage } from './VocalsPitchStage';

interface PlayAlongPanelProps {
  category: TrackCategory;
  fallbackInstrument: InstrumentType;
  timeline?: TrackPlayAlongTimeline;
  barRanges: BarTickRange[];
  currentTick: number;
  playbackClockRef: RefObject<PlaybackClock>;
  clockVersion: number;
  effectiveBpm: number;
  isPlaying: boolean;
  showTabOverlay?: boolean;
  resolvedTheme?: ResolvedTheme;
  accentPreset?: AccentPreset;
  guitarStyle?: GuitarStyle;
  onGuitarStyleChange?: (style: GuitarStyle) => void;
  bassStringCount?: BassStringCount;
  onBassStringCountChange?: (count: BassStringCount) => void;
  frettedProfileId?: FrettedInstrumentProfileId;
  ukuleleTuningMode?: UkuleleTuningMode;
  onUkuleleTuningModeChange?: (mode: UkuleleTuningMode) => void;
  harmonicaKey?: HarmonicaKey;
  onHarmonicaKeyChange?: (key: HarmonicaKey) => void;
  showViolinFingerTapes?: boolean;
  onShowViolinFingerTapesChange?: (show: boolean) => void;
  showGhostHand?: boolean;
  showFingerNumbers?: boolean;
  colorCodeFingers?: boolean;
  showUpcomingNotes?: boolean;
  upcomingNoteIntensity?: number;
  upcomingLookAheadSec?: number;
  showNextNoteGuide?: boolean;
  pianoSplitMode: PianoSplitMode;
  pianoKeyCount: PianoKeyCount;
  showPianoFallingNotes: boolean;
  showPianoKeyLabels: boolean;
  drumLookaheadBeats: number;
  enabledDrumLanes: DrumLane[];
  liveDetectedNoteRef?: RefObject<DetectedNote | null>;
  isMicListening?: boolean;
  onToggleMic?: () => void;
}

export function PlayAlongPanel({
  category,
  fallbackInstrument,
  timeline,
  barRanges,
  currentTick,
  playbackClockRef,
  clockVersion,
  effectiveBpm,
  isPlaying,
  showTabOverlay = false,
  resolvedTheme = 'dark',
  accentPreset = 'lake-placid-blue',
  guitarStyle = 'ELECTRIC',
  onGuitarStyleChange,
  bassStringCount = 4,
  onBassStringCountChange,
  frettedProfileId,
  ukuleleTuningMode = 'HIGH_G',
  onUkuleleTuningModeChange,
  harmonicaKey = 'C',
  onHarmonicaKeyChange,
  showViolinFingerTapes = true,
  onShowViolinFingerTapesChange,
  showGhostHand = true,
  showFingerNumbers = true,
  colorCodeFingers = true,
  showUpcomingNotes = true,
  upcomingNoteIntensity = 0.7,
  upcomingLookAheadSec = 1.5,
  showNextNoteGuide = true,
  pianoSplitMode,
  pianoKeyCount,
  showPianoFallingNotes,
  showPianoKeyLabels,
  drumLookaheadBeats,
  enabledDrumLanes,
  liveDetectedNoteRef,
  isMicListening,
  onToggleMic,
}: PlayAlongPanelProps) {
  const effectiveCategory: TrackCategory = timeline?.category
    ?? (category !== 'OTHER' ? category : fallbackInstrument);

  if (effectiveCategory === 'VOCALS') {
    return (
      <VocalsPitchStage
        timeline={timeline}
        barRanges={barRanges}
        playbackClockRef={playbackClockRef}
        clockVersion={clockVersion}
        isPlaying={isPlaying}
        resolvedTheme={resolvedTheme}
        ukuleleTuningMode={ukuleleTuningMode}
        liveDetectedNoteRef={liveDetectedNoteRef}
        isMicListening={isMicListening}
        onToggleMic={onToggleMic}
        showNoteLabels={showPianoKeyLabels}
      />
    );
  }

  if (effectiveCategory === 'HARMONICA') {
    return (
      <HarmonicaStage
        timeline={timeline}
        barRanges={barRanges}
        playbackClockRef={playbackClockRef}
        clockVersion={clockVersion}
        effectiveBpm={effectiveBpm}
        isPlaying={isPlaying}
        resolvedTheme={resolvedTheme}
        harmonicaKey={harmonicaKey}
        onHarmonicaKeyChange={onHarmonicaKeyChange}
        ukuleleTuningMode={ukuleleTuningMode}
        showUpcomingNotes={showUpcomingNotes}
        upcomingNoteIntensity={upcomingNoteIntensity}
        upcomingLookAheadSec={upcomingLookAheadSec}
      />
    );
  }

  if (effectiveCategory === 'DRUMS') {
    return (
      <DrumHighwayCanvas
        timeline={timeline?.drums}
        currentTick={currentTick}
        effectiveBpm={effectiveBpm}
        isPlaying={isPlaying}
        lookaheadBeats={drumLookaheadBeats}
        enabledLanes={enabledDrumLanes}
      />
    );
  }

  if (effectiveCategory === 'PIANO' || effectiveCategory === 'OTHER') {
    return (
      <PianoCanvas
        timeline={timeline?.piano}
        currentTick={currentTick}
        splitMode={pianoSplitMode}
        keyCount={pianoKeyCount}
        showKeyLabels={showPianoKeyLabels}
        showFallingNotes={showPianoFallingNotes}
        isPlaying={isPlaying}
      />
    );
  }

  const resolvedProfileId: FrettedInstrumentProfileId =
    frettedProfileId ??
    resolveFrettedProfileId(effectiveCategory, timeline?.fretboard?.stringCount, bassStringCount);
  const frettedProfile = getFrettedProfile(resolvedProfileId);

  return (
    <HybridNotedropStage
      timeline={timeline?.fretboard}
      barRanges={barRanges}
      playbackClockRef={playbackClockRef}
      clockVersion={clockVersion}
      effectiveBpm={effectiveBpm}
      isPlaying={isPlaying}
      frettedProfile={frettedProfile}
      showTabOverlay={showTabOverlay}
      resolvedTheme={resolvedTheme}
      accentPreset={accentPreset}
      guitarStyle={guitarStyle}
      onGuitarStyleChange={onGuitarStyleChange}
      onBassStringCountChange={onBassStringCountChange}
      ukuleleTuningMode={ukuleleTuningMode}
      onUkuleleTuningModeChange={onUkuleleTuningModeChange}
      showViolinFingerTapes={showViolinFingerTapes}
      onShowViolinFingerTapesChange={onShowViolinFingerTapesChange}
      showGhostHand={showGhostHand}
      showFingerNumbers={showFingerNumbers}
      colorCodeFingers={colorCodeFingers}
      showUpcomingNotes={showUpcomingNotes}
      upcomingNoteIntensity={upcomingNoteIntensity}
      upcomingLookAheadSec={upcomingLookAheadSec}
      showNextNoteGuide={showNextNoteGuide}
    />
  );
}
