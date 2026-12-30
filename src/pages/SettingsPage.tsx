import { Download, HelpCircle, RotateCcw, Trash2, Upload, WifiOff } from 'lucide-react';
import { useRef, useState } from 'react';
import { isWebMidiSupported } from '../engine/WebMidiManager';
import type {
  AccentPreset,
  AppSettings,
  HitWindowId,
  InstrumentType,
  PianoKeyCount,
  PracticeLayoutMode,
  PreferredInputSource,
  ScrollingLayout,
  StoredPracticeSession,
  ThemeMode,
} from '../storage/db';
import { formatDateDdMmYyyy, formatDurationSeconds } from '../utils/dateFormatter';

interface SettingsPageProps {
  settings: AppSettings;
  sessions: StoredPracticeSession[];
  scoreCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportLibrary: () => { scoreCount: number; sessionCount: number };
  onImportLibrary: (jsonText: string) => Promise<{
    addedScores: number;
    updatedScores: number;
    totalSessions: number;
  }>;
  onClearSessions: () => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onOpenHelp: () => void;
  onReplayWelcome: () => void;
}

const ACCENTS: AccentPreset[] = ['cobalt', 'emerald', 'amber', 'crimson', 'violet'];
const THEMES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
const INSTRUMENTS: InstrumentType[] = ['GUITAR', 'PIANO', 'DRUMS'];

function ToggleRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 0' }}>
      <span style={{ fontSize: 13 }}>{label}</span>
      <button className={`chip ${checked ? 'active' : ''}`} onClick={onToggle}>
        {checked ? 'On' : 'Off'}
      </button>
    </div>
  );
}

export function SettingsPage({
  settings,
  sessions,
  scoreCount,
  onUpdateSettings,
  onExportLibrary,
  onImportLibrary,
  onClearSessions,
  onResetDefaults,
  onOpenHelp,
  onReplayWelcome,
}: SettingsPageProps) {
  const midiSupported = isWebMidiSupported();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const handleExport = () => {
    const res = onExportLibrary();
    setBackupStatus(`Exported ${res.scoreCount} song(s) and ${res.sessionCount} session(s) to .json.`);
  };

  const handleImportFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onImportLibrary(text);
      setBackupStatus(
        `Restored backup: ${res.addedScores} added, ${res.updatedScores} updated (${res.totalSessions} total sessions).`
      );
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Failed to import backup.');
    }
    if (importInputRef.current) importInputRef.current.value = '';
  };

  return (
    <div className="page-scroll">
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="badge">
            <WifiOff size={13} /> Offline PWA
          </span>
          <button className="icon-btn" aria-label="Settings help" onClick={onOpenHelp}>
            <HelpCircle size={20} />
          </button>
        </div>
      </div>

      {/* 1. Appearance */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ color: 'var(--primary)' }}>Appearance</h3>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Theme</div>
          <div className="chip-row">
            {THEMES.map((t) => (
              <button key={t.id} className={`chip ${settings.themeMode === t.id ? 'active' : ''}`} onClick={() => onUpdateSettings({ themeMode: t.id })}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Accent Color Preset</div>
          <div className="chip-row">
            {ACCENTS.map((a) => (
              <button key={a} className={`chip ${settings.accentPreset === a ? 'active' : ''}`} onClick={() => onUpdateSettings({ accentPreset: a })}>
                {a.charAt(0).toUpperCase() + a.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <ToggleRow label="High-Contrast Staff Mode" checked={settings.highContrastStaff} onToggle={() => onUpdateSettings({ highContrastStaff: !settings.highContrastStaff })} />
        <ToggleRow label="Keep Screen Awake During Practice" checked={settings.keepScreenOn} onToggle={() => onUpdateSettings({ keepScreenOn: !settings.keepScreenOn })} />
      </section>

      {/* 2. Notation & Visuals */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ color: 'var(--primary)' }}>Notation & Visuals</h3>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Practice View Layout</div>
          <div className="chip-row">
            {([
              { id: 'STANDARD', label: 'Standard' },
              { id: 'HYBRID', label: 'Hybrid (Neck + Tab)' },
            ] as Array<{ id: PracticeLayoutMode; label: string }>).map((mode) => (
              <button
                key={mode.id}
                className={`chip ${settings.practiceLayoutMode === mode.id ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ practiceLayoutMode: mode.id })}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
        <ToggleRow label="Show Sheet Music" checked={settings.showSheetMusic} onToggle={() => onUpdateSettings({ showSheetMusic: !settings.showSheetMusic })} />
        <ToggleRow label="Show Easy Tab (Tablature)" checked={settings.showTablature} onToggle={() => onUpdateSettings({ showTablature: !settings.showTablature })} />
        <ToggleRow label="Show Ghost Hand (Guitar)" checked={settings.showGhostHand} onToggle={() => onUpdateSettings({ showGhostHand: !settings.showGhostHand })} />
        <ToggleRow label="Show Finger Numbers (1–4)" checked={settings.showFingerNumbers} onToggle={() => onUpdateSettings({ showFingerNumbers: !settings.showFingerNumbers })} />
        <ToggleRow label="Color-Code Fingers" checked={settings.colorCodeFingers} onToggle={() => onUpdateSettings({ colorCodeFingers: !settings.colorCodeFingers })} />
        <ToggleRow label="Piano Key Labels (C4, etc.)" checked={settings.showPianoKeyLabels} onToggle={() => onUpdateSettings({ showPianoKeyLabels: !settings.showPianoKeyLabels })} />
        <ToggleRow label="Piano Falling Note Tails" checked={settings.showPianoFallingNotes} onToggle={() => onUpdateSettings({ showPianoFallingNotes: !settings.showPianoFallingNotes })} />
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Piano Key Range</div>
          <div className="chip-row">
            {([25, 49, 61, 88] as PianoKeyCount[]).map((kc) => (
              <button key={kc} className={`chip tabular-nums ${settings.pianoKeyCount === kc ? 'active' : ''}`} onClick={() => onUpdateSettings({ pianoKeyCount: kc })}>
                {kc} Keys
              </button>
            ))}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Scrolling Layout</div>
          <div className="chip-row">
            {(['PAGE', 'HORIZONTAL'] as ScrollingLayout[]).map((layout) => (
              <button key={layout} className={`chip ${settings.scrollingLayout === layout ? 'active' : ''}`} onClick={() => onUpdateSettings({ scrollingLayout: layout })}>
                {layout === 'PAGE' ? 'Page' : 'Horizontal'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Audio & Input */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ color: 'var(--primary)' }}>Audio & Input</h3>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Preferred Input Source</div>
          <div className="chip-row">
            {(['MICROPHONE', 'USB_MIDI'] as PreferredInputSource[]).map((src) => {
              const disabled = src === 'USB_MIDI' && !midiSupported;
              return (
                <button
                  key={src}
                  disabled={disabled}
                  className={`chip ${settings.preferredInputSource === src && !disabled ? 'active' : ''}`}
                  style={disabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                  onClick={() => onUpdateSettings({ preferredInputSource: src })}
                >
                  {src === 'MICROPHONE' ? 'Phone / Device Mic' : midiSupported ? 'USB-MIDI' : 'USB-MIDI (Unsupported)'}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Mic Noise Gate</span>
            <span>{settings.micNoiseGate.toFixed(3)}</span>
          </div>
          <input type="range" min={0.005} max={0.06} step={0.001} value={settings.micNoiseGate} onChange={(e) => onUpdateSettings({ micNoiseGate: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Pick-Attack Ignore Window</span>
            <span>{settings.pickAttackDelayMs} ms</span>
          </div>
          <input type="range" min={0} max={40} step={2} value={settings.pickAttackDelayMs} onChange={(e) => onUpdateSettings({ pickAttackDelayMs: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Metronome Click Volume</span>
            <span>{Math.round(settings.metronomeClickVolume * 100)}%</span>
          </div>
          <input type="range" min={0} max={1} step={0.05} value={settings.metronomeClickVolume} onChange={(e) => onUpdateSettings({ metronomeClickVolume: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Backing Track Volume</span>
            <span>{Math.round(settings.backingTrackVolume * 100)}%</span>
          </div>
          <input type="range" min={0} max={1} step={0.05} value={settings.backingTrackVolume} onChange={(e) => onUpdateSettings({ backingTrackVolume: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <ToggleRow label="4-Beat Count-In" checked={settings.countInEnabled} onToggle={() => onUpdateSettings({ countInEnabled: !settings.countInEnabled })} />
      </section>

      {/* 4. Practice & Scoring */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ color: 'var(--primary)' }}>Practice & Scoring</h3>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Hit Window Strictness</div>
          <div className="chip-row">
            {(['STRICT', 'NORMAL', 'RELAXED'] as HitWindowId[]).map((id) => (
              <button key={id} className={`chip ${settings.hitWindowPreset === id ? 'active' : ''}`} onClick={() => onUpdateSettings({ hitWindowPreset: id })}>
                {id.charAt(0) + id.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Wait Mode Sustain Duration</span>
            <span>{settings.waitModeSustainMs} ms</span>
          </div>
          <input type="range" min={50} max={250} step={10} value={settings.waitModeSustainMs} onChange={(e) => onUpdateSettings({ waitModeSustainMs: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <ToggleRow label="Show Problem-Bar Heatmap" checked={settings.showProblemBarHeatmap} onToggle={() => onUpdateSettings({ showProblemBarHeatmap: !settings.showProblemBarHeatmap })} />
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Auto-Speed-Up % Step</span>
            <span>+{settings.autoSpeedUpStepPercent}%</span>
          </div>
          <input type="range" min={2} max={20} step={1} value={settings.autoSpeedUpStepPercent} onChange={(e) => onUpdateSettings({ autoSpeedUpStepPercent: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <div>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Default Play Speed</span>
            <span>{settings.defaultPlaySpeed.toFixed(1)}x</span>
          </div>
          <input type="range" min={0.1} max={1.5} step={0.1} value={settings.defaultPlaySpeed} onChange={(e) => onUpdateSettings({ defaultPlaySpeed: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Default Instrument</div>
          <div className="chip-row">
            {INSTRUMENTS.map((inst) => (
              <button key={inst} className={`chip ${settings.defaultInstrument === inst ? 'active' : ''}`} onClick={() => onUpdateSettings({ defaultInstrument: inst })}>
                {inst.charAt(0) + inst.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Daily Practice Goal</div>
          <div className="chip-row">
            {([10, 15, 20] as const).map((mins) => (
              <button key={mins} className={`chip tabular-nums ${settings.dailyGoalMinutes === mins ? 'active' : ''}`} onClick={() => onUpdateSettings({ dailyGoalMinutes: mins })}>
                {mins} min
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Library Backup (IndexedDB + localStorage safe across PWA updates) */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="page-header">
          <h3 style={{ color: 'var(--primary)' }}>Library Backup</h3>
          <span className="badge tabular-nums">{scoreCount} saved</span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Songs and settings are stored in IndexedDB &amp; localStorage — safe across PWA updates. Export a JSON backup anytime to move between devices.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-tonal" onClick={handleExport}>
            <Download size={15} /> Export Library
          </button>
          <button className="btn btn-outline" onClick={() => importInputRef.current?.click()}>
            <Upload size={15} /> Import Library
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportFile(e.target.files)}
          />
        </div>
        {backupStatus && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {backupStatus}
          </div>
        )}
      </section>

      {/* Help & Tutorials */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ color: 'var(--primary)' }}>Help & Tutorials</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Revisit the quick welcome tour or browse step-by-step guides for any screen.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-tonal" onClick={onReplayWelcome}>
            <RotateCcw size={15} /> Replay Welcome Tour
          </button>
          <button className="btn btn-outline" onClick={onOpenHelp}>
            <HelpCircle size={15} /> Browse Screen Guides
          </button>
        </div>
      </section>

      {/* Recent History & Reset */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="page-header">
          <h3>Practice History</h3>
          <span className="badge tabular-nums">{sessions.length} logged</span>
        </div>
        {sessions.slice(0, 5).map((s) => (
          <div key={s.id} className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, paddingBottom: 4, borderBottom: '1px solid var(--outline-variant)' }}>
            <span>{s.songTitle}</span>
            <span style={{ color: 'var(--text-muted)' }}>{formatDurationSeconds(s.durationSeconds)} • {formatDateDdMmYyyy(s.practicedAtEpochMs)}</span>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={() => void onClearSessions()}><Trash2 size={15} /> Clear History</button>
          <button className="btn btn-outline" onClick={() => void onResetDefaults()}><RotateCcw size={15} /> Reset Settings</button>
        </div>
      </section>
    </div>
  );
}
