import type { DrumLane, TrackCategory, TrackPlayAlongTimeline } from '../../music/playAlongModels';
import type { InstrumentType, PianoKeyCount, PianoSplitMode } from '../../storage/db';
import { DrumHighwayCanvas } from './DrumHighwayCanvas';
import { FretboardCanvas } from './FretboardCanvas';
import { PianoCanvas } from './PianoCanvas';

interface PlayAlongPanelProps {
  category: TrackCategory;
  fallbackInstrument: InstrumentType;
  timeline?: TrackPlayAlongTimeline;
  currentTick: number;
  effectiveBpm: number;
  isPlaying: boolean;
  isLandscape: boolean;
  isFocusMode: boolean;
  isFretboardPerspective: boolean;
  fretboardZoom: number;
  onFretboardZoomChange: (zoom: number) => void;
  showGhostHand: boolean;
  showFingerNumbers: boolean;
  colorCodeFingers: boolean;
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
  currentTick,
  effectiveBpm,
  isPlaying,
  isLandscape,
  isFocusMode,
  isFretboardPerspective,
  fretboardZoom,
  onFretboardZoomChange,
  showGhostHand,
  showFingerNumbers,
  colorCodeFingers,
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
    <FretboardCanvas
      timeline={timeline?.fretboard}
      currentTick={currentTick}
      isBassFallback={effectiveCategory === 'BASS'}
      isPerspective={isFretboardPerspective}
      zoom={fretboardZoom}
      onZoomChange={onFretboardZoomChange}
      showGhostHand={showGhostHand}
      showFingerNumbers={showFingerNumbers}
      colorCodeFingers={colorCodeFingers}
      isLandscape={isLandscape}
      isFocusMode={isFocusMode}
      isPlaying={isPlaying}
    />
  );
}
