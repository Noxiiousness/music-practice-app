import { Minus, Plus, SkipForward, X } from 'lucide-react';
import { HIT_WINDOWS, type HitWindowConfig, type PracticeMode } from '../engine/practiceModels';
import { HARMONICA_KEYS } from '../music/harmonicaMapping';
import {
  ALL_DRUM_LANES,
  DRUM_LANE_META,
  FINGER_COLORS,
  FINGER_LABELS,
  type DrumLane,
  type Finger,
  type TrackCategory,
} from '../music/playAlongModels';
import type {
  AppSettings,
  BassStringCount,
  GuitarStyle,
  PianoKeyCount,
  PianoSplitMode,
  PracticeLayoutMode,
  ScrollingLayout,
  UkuleleTuningMode,
} from '../storage/db';

interface PracticeControlsSheetProps {
  activeCategory: TrackCategory;
  practiceMode: PracticeMode;
  hitWindow: HitWindowConfig;
  waitGraceMs: number;
  comboStreak: number;
  perfectCount: number;
  goodCount: number;
  missCount: number;
  abLoopBarA: number | null;
  abLoopBarB: number | null;
  abLoopStartSpeed: number;
  abLoopAutoBump: boolean;
  countInEnabled: boolean;
  countInClickEnabled: boolean;
  playbackSpeed: number;
  baseBpm: number;
  settings: AppSettings;
  bassStringCount?: BassStringCount;
  onBassStringCountChange?: (count: BassStringCount) => void;
  enabledDrumLanes: DrumLane[];
  onSelectPracticeMode: (mode: PracticeMode) => void;
  onSetHitWindow: (preset: HitWindowConfig) => void;
  onSetWaitGraceMs: (ms: number) => void;
  onSkipWaitNote: () => void;
  onSetAbLoopStartSpeed: (spd: number) => void;
  onToggleAbLoopAutoBump: () => void;
  onClearAbLoop: () => void;
  onToggleCountIn: () => void;
  onToggleCountInClick: () => void;
  onSetSpeed: (speed: number) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleDrumLane: (lane: DrumLane) => void;
  onClose: () => void;
}

export function PracticeControlsSheet({
  activeCategory,
  practiceMode,
  hitWindow,
  waitGraceMs,
  comboStreak,
  perfectCount,
  goodCount,
  missCount,
  abLoopBarA,
  abLoopBarB,
  abLoopStartSpeed,
  abLoopAutoBump,
  countInEnabled,
  countInClickEnabled,
  playbackSpeed,
  baseBpm,
  settings,
  bassStringCount,
  onBassStringCountChange,
  enabledDrumLanes,
  onSelectPracticeMode,
  onSetHitWindow,
  onSetWaitGraceMs,
  onSkipWaitNote,
  onSetAbLoopStartSpeed,
  onToggleAbLoopAutoBump,
  onClearAbLoop,
  onToggleCountIn,
  onToggleCountInClick,
  onSetSpeed,
  onUpdateSettings,
  onToggleDrumLane,
  onClose,
}: PracticeControlsSheetProps) {
  const effectiveBpm = Math.round(baseBpm * playbackSpeed);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <h3>Practice Controls</h3>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Practice Mode */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Practice Mode</div>
          <div className="chip-row">
            {([
              { id: 'WAIT', label: 'Wait Mode' },
              { id: 'ARCADE', label: 'Arcade' },
              { id: 'AB_LOOP', label: 'A-B Loop' },
            ] as Array<{ id: PracticeMode; label: string }>).map((m) => (
              <button
                key={m.id}
                className={`chip ${practiceMode === m.id ? 'active' : ''}`}
                onClick={() => onSelectPracticeMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {practiceMode === 'WAIT' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span>Sustain Grace Window</span>
                <span className="tabular-nums">{waitGraceMs} ms</span>
              </div>
              <input
                type="range"
                min={0}
                max={250}
                step={10}
                value={waitGraceMs}
                onChange={(e) => onSetWaitGraceMs(Number(e.target.value))}
              />
              <button className="btn btn-tonal" style={{ alignSelf: 'flex-start' }} onClick={onSkipWaitNote}>
                <SkipForward size={14} /> Skip Current Note
              </button>
            </div>
          )}

          {practiceMode === 'ARCADE' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="chip-row">
                {Object.values(HIT_WINDOWS).map((preset) => (
                  <button
                    key={preset.id}
                    className={`chip ${hitWindow.id === preset.id ? 'active' : ''}`}
                    onClick={() => onSetHitWindow(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Combo x{comboStreak} • P:{perfectCount} G:{goodCount} M:{missCount}
              </div>
            </div>
          )}

          {practiceMode === 'AB_LOOP' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {abLoopBarA !== null && abLoopBarB !== null
                  ? `Looping Bars ${abLoopBarA + 1}–${abLoopBarB + 1}`
                  : abLoopBarA !== null
                    ? `Bar A: ${abLoopBarA + 1} (tap Bar B on score)`
                    : 'Tap two bars on the score to loop'}
              </div>
              <div className="chip-row">
                {[0.5, 0.75, 1.0].map((spd) => (
                  <button
                    key={spd}
                    className={`chip tabular-nums ${Math.abs(abLoopStartSpeed - spd) < 0.02 ? 'active' : ''}`}
                    onClick={() => onSetAbLoopStartSpeed(spd)}
                  >
                    {spd}x
                  </button>
                ))}
                <button
                  className={`chip ${abLoopAutoBump ? 'active' : ''}`}
                  onClick={onToggleAbLoopAutoBump}
                >
                  +5% @95%
                </button>
                {abLoopBarA !== null && (
                  <button className="chip" onClick={onClearAbLoop}>Clear</button>
                )}
              </div>
            </div>
          )}

          <div className="chip-row">
            <button className={`chip ${countInEnabled ? 'active' : ''}`} onClick={onToggleCountIn}>
              4-Beat Count-In
            </button>
            {countInEnabled && (
              <button className={`chip ${countInClickEnabled ? 'active' : ''}`} onClick={onToggleCountInClick}>
                Click Sound
              </button>
            )}
          </div>
        </div>

        {/* Tempo & Speed */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Tempo & Speed</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button className="icon-btn" onClick={() => onSetSpeed(Math.max(0.1, (effectiveBpm - 5) / Math.max(1, baseBpm)))}>
                <Minus size={16} />
              </button>
              <span className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{effectiveBpm} BPM</span>
              <button className="icon-btn" onClick={() => onSetSpeed(Math.min(1.5, (effectiveBpm + 5) / Math.max(1, baseBpm)))}>
                <Plus size={16} />
              </button>
            </div>
            <span className="badge tabular-nums" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>
              {playbackSpeed.toFixed(playbackSpeed * 100 % 10 === 0 ? 1 : 2)}x
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.5}
            step={0.05}
            value={playbackSpeed}
            onChange={(e) => onSetSpeed(Number(e.target.value))}
            style={{ width: '100%' }}
          />
          <div className="chip-row">
            {[0.5, 0.75, 1.0, 1.25].map((spd) => (
              <button
                key={spd}
                className={`chip tabular-nums ${Math.abs(playbackSpeed - spd) < 0.02 ? 'active' : ''}`}
                onClick={() => onSetSpeed(spd)}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Notation & Layout */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Notation & Layout</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Practice View</div>
          <div className="chip-row">
            {([
              { id: 'STANDARD', label: 'Standard' },
              { id: 'HYBRID', label: 'Hybrid (Neck + Tab)' },
            ] as Array<{ id: PracticeLayoutMode; label: string }>).map((view) => (
              <button
                key={view.id}
                className={`chip ${settings.practiceLayoutMode === view.id ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ practiceLayoutMode: view.id })}
              >
                {view.label}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Staves</div>
          <div className="chip-row">
            <button
              className={`chip ${settings.showSheetMusic ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ showSheetMusic: !settings.showSheetMusic })}
            >
              Show Sheet Music
            </button>
            <button
              className={`chip ${settings.showTablature ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ showTablature: !settings.showTablature })}
            >
              Show Easy Tab
            </button>
          </div>
          {!settings.showSheetMusic && !settings.showTablature ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Both off — Visualizer Focus mode active.
            </div>
          ) : settings.practiceLayoutMode === 'HYBRID' ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Horizontal fading tab strip aligned above the angled neck.
            </div>
          ) : null}
          {settings.practiceLayoutMode === 'STANDARD' && (
            <div className="chip-row">
              {(['PAGE', 'HORIZONTAL'] as ScrollingLayout[]).map((layout) => (
                <button
                  key={layout}
                  className={`chip ${settings.scrollingLayout === layout ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ scrollingLayout: layout })}
                >
                  {layout === 'PAGE' ? 'Page Flow' : 'Horizontal Scroll'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Instrument-Specific Visualizer Controls */}
        {(activeCategory === 'GUITAR' || activeCategory === 'BASS' || activeCategory === 'UKULELE' || activeCategory === 'VIOLIN' || activeCategory === 'MANDOLIN') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>
              {activeCategory === 'VIOLIN'
                ? 'Violin 3D Model & Visualizer'
                : activeCategory === 'MANDOLIN'
                  ? 'Mandolin 3D Model & Visualizer'
                  : activeCategory === 'UKULELE'
                    ? 'Ukulele 3D Model & Visualizer'
                    : activeCategory === 'BASS'
                      ? 'Bass 3D Model & Visualizer'
                      : 'Guitar 3D Model & Visualizer'}
            </div>
            {activeCategory === 'MANDOLIN' ? null : activeCategory === 'VIOLIN' ? (
              <div className="chip-row">
                <button
                  className={`chip ${settings.showViolinFingerTapes ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ showViolinFingerTapes: !settings.showViolinFingerTapes })}
                >
                  Beginner Finger Tapes
                </button>
              </div>
            ) : activeCategory === 'UKULELE' ? (
              <div className="chip-row">
                {([
                  { id: 'HIGH_G', label: 'High-G (G4)' },
                  { id: 'LOW_G', label: 'Low-G (G3)' },
                ] as Array<{ id: UkuleleTuningMode; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    className={`chip ${settings.ukuleleTuningMode === opt.id ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ ukuleleTuningMode: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : activeCategory === 'BASS' ? (
              <div className="chip-row">
                {([
                  { id: 4, label: '4-String (E–A–D–G)' },
                  { id: 5, label: '5-String (B–E–A–D–G)' },
                ] as Array<{ id: BassStringCount; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    className={`chip ${(bassStringCount ?? settings.bassStringCount) === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      if (onBassStringCountChange) onBassStringCountChange(opt.id);
                      else onUpdateSettings({ bassStringCount: opt.id });
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="chip-row">
                {([
                  { id: 'ELECTRIC', label: 'Electric' },
                  { id: 'ACOUSTIC', label: 'Acoustic' },
                ] as Array<{ id: GuitarStyle; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    className={`chip ${settings.guitarStyle === opt.id ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ guitarStyle: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            <div className="chip-row">
              <button
                className={`chip ${settings.isFretboardPerspective ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ isFretboardPerspective: !settings.isFretboardPerspective })}
              >
                {settings.isFretboardPerspective ? '3D Perspective' : 'Flat'}
              </button>
              <button
                className={`chip ${settings.showGhostHand ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showGhostHand: !settings.showGhostHand })}
              >
                Ghost Hand
              </button>
              <button
                className={`chip ${settings.showFingerNumbers ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showFingerNumbers: !settings.showFingerNumbers })}
              >
                Finger #
              </button>
              <button
                className={`chip ${settings.colorCodeFingers ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ colorCodeFingers: !settings.colorCodeFingers })}
              >
                Color Fingers
              </button>
              <button
                className={`chip ${settings.showUpcomingNotes ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showUpcomingNotes: !settings.showUpcomingNotes })}
              >
                Upcoming Fade-In
              </button>
              <button
                className={`chip ${settings.showNextNoteGuide ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showNextNoteGuide: !settings.showNextNoteGuide })}
              >
                Next-Note Guide
              </button>
            </div>
            {settings.showUpcomingNotes && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                    <span>Upcoming Note Intensity</span>
                    <span>{Math.round(settings.upcomingNoteIntensity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    value={settings.upcomingNoteIntensity}
                    onChange={(e) => onUpdateSettings({ upcomingNoteIntensity: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                    <span>Look-Ahead Window</span>
                    <span>{settings.upcomingLookAheadSec.toFixed(2).replace(/\.?0+$/, '')}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3.0}
                    step={0.25}
                    value={settings.upcomingLookAheadSec}
                    onChange={(e) => onUpdateSettings({ upcomingLookAheadSec: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>
            )}
            <div className="chip-row">
              {([1, 2, 3, 4] as Finger[]).map((f) => {
                const col = settings.colorCodeFingers ? FINGER_COLORS[f] : 'var(--primary)';
                return (
                  <span key={f} className="badge" style={{ color: col }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: col, display: 'inline-block' }} />
                    {f} {FINGER_LABELS[f]}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {activeCategory === 'VOCALS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Vocals Pitch Line</div>
            <div className="chip-row">
              <button
                className={`chip ${settings.showPianoKeyLabels ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showPianoKeyLabels: !settings.showPianoKeyLabels })}
              >
                Show Note Labels
              </button>
            </div>
          </div>
        )}

        {activeCategory === 'HARMONICA' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Harmonica (10-Hole Diatonic)</div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Harmonica Key</div>
              <div className="chip-row">
                {HARMONICA_KEYS.map((k) => (
                  <button
                    key={k}
                    className={`chip ${settings.harmonicaKey === k ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ harmonicaKey: k })}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div className="chip-row">
              <button
                className={`chip ${settings.showUpcomingNotes ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showUpcomingNotes: !settings.showUpcomingNotes })}
              >
                Upcoming Hole Preview
              </button>
            </div>
            {settings.showUpcomingNotes && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                    <span>Upcoming Note Intensity</span>
                    <span>{Math.round(settings.upcomingNoteIntensity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    value={settings.upcomingNoteIntensity}
                    onChange={(e) => onUpdateSettings({ upcomingNoteIntensity: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                    <span>Look-Ahead Window</span>
                    <span>{settings.upcomingLookAheadSec.toFixed(2).replace(/\.?0+$/, '')}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3.0}
                    step={0.25}
                    value={settings.upcomingLookAheadSec}
                    onChange={(e) => onUpdateSettings({ upcomingLookAheadSec: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {(activeCategory === 'PIANO' || activeCategory === 'OTHER') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Piano Visualizer</div>
            <div className="chip-row">
              {(['BOTH', 'LEFT_ONLY', 'RIGHT_ONLY'] as PianoSplitMode[]).map((mode) => (
                <button
                  key={mode}
                  className={`chip ${settings.pianoSplitMode === mode ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ pianoSplitMode: mode })}
                >
                  {mode === 'BOTH' ? 'Both Hands' : mode === 'LEFT_ONLY' ? 'Left Only' : 'Right Only'}
                </button>
              ))}
            </div>
            <div className="chip-row">
              {([25, 49, 61, 88] as PianoKeyCount[]).map((kc) => (
                <button
                  key={kc}
                  className={`chip tabular-nums ${settings.pianoKeyCount === kc ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ pianoKeyCount: kc })}
                >
                  {kc} Keys
                </button>
              ))}
            </div>
            <div className="chip-row">
              <button
                className={`chip ${settings.showPianoFallingNotes ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showPianoFallingNotes: !settings.showPianoFallingNotes })}
              >
                Falling Note Tails
              </button>
              <button
                className={`chip ${settings.showPianoKeyLabels ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ showPianoKeyLabels: !settings.showPianoKeyLabels })}
              >
                Key Labels
              </button>
            </div>
          </div>
        )}

        {activeCategory === 'DRUMS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--outline-variant)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Drum Highway</div>
            <div className="chip-row">
              {([
                { beats: 6, label: 'Slow (6b)' },
                { beats: 4, label: 'Normal (4b)' },
                { beats: 2.5, label: 'Fast (2.5b)' },
              ]).map((opt) => (
                <button
                  key={opt.beats}
                  className={`chip ${settings.drumLookaheadBeats === opt.beats ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ drumLookaheadBeats: opt.beats })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="chip-row">
              {ALL_DRUM_LANES.map((lane) => (
                <button
                  key={lane}
                  className={`chip ${enabledDrumLanes.includes(lane) ? 'active' : ''}`}
                  onClick={() => onToggleDrumLane(lane)}
                >
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: DRUM_LANE_META[lane].color, display: 'inline-block' }} />
                  {DRUM_LANE_META[lane].label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
