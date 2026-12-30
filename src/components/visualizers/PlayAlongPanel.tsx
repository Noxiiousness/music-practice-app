import type { RefObject } from 'react';
import type { BarTickRange } from '../../engine/practiceModels';
import type { PlaybackClock } from '../../music/playbackClock';
import type { DrumLane, TrackCategory, TrackPlayAlongTimeline } from '../../music/playAlongModels';
import type { GuitarStyle, InstrumentType, PianoKeyCount, PianoSplitMode } from '../../storage/db';
import type { ResolvedTheme } from '../../utils/practiceLayout';
import { DrumHighwayCanvas } from './DrumHighwayCanvas';
import { HybridNotedropStage } from './HybridNotedropStage';
import { PianoCanvas } from './PianoCanvas';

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
  guitarStyle?: GuitarStyle;
  onGuitarStyleChange?: (style: GuitarStyle) => void;
  pianoSplitMode: PianoSplitMode;
  pianoKeyCount: PianoKeyCount;
  showPianoFallingNotes: boolean;
  showPianoKeyLabels: boolean;
  drumLookaheadBeats: number;
  enabledDrumLanes: DrumLane[];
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
  guitarStyle = 'ELECTRIC',
  onGuitarStyleChange,
  pianoSplitMode,
  pianoKeyCount,
  showPianoFallingNotes,
  showPianoKeyLabels,
  drumLookaheadBeats,
  enabledDrumLanes,
}: PlayAlongPanelProps) {
  const effectiveCategory: TrackCategory = timeline?.category
    ?? (category !== 'OTHER' ? category : fallbackInstrument);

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

  return (
    <HybridNotedropStage
      timeline={timeline?.fretboard}
      barRanges={barRanges}
      playbackClockRef={playbackClockRef}
      clockVersion={clockVersion}
      effectiveBpm={effectiveBpm}
      isPlaying={isPlaying}
      isBassFallback={effectiveCategory === 'BASS'}
      showTabOverlay={showTabOverlay}
      resolvedTheme={resolvedTheme}
      guitarStyle={guitarStyle}
      onGuitarStyleChange={onGuitarStyleChange}
    />
  );
}
