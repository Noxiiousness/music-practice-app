import { Download, FolderOpen, HelpCircle, RefreshCw, RotateCcw, Smartphone, Trash2, Upload, Users, WifiOff, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { isWebMidiSupported } from '../engine/WebMidiManager';
import { HARMONICA_KEYS } from '../music/harmonicaMapping';
import { isDirectoryPickerSupported, SUPPORTED_TAB_ACCEPT } from '../storage/folderImport';
import type { UserProfile } from '../storage/profiles';
import { INSTRUMENT_THEME_LIST, normalizeAccentPreset } from '../styles/instrumentThemes';
import type {
  AppSettings,
  HitWindowId,
  InstrumentType,
  PianoKeyCount,
  PracticeLayoutMode,
  PreferredInputSource,
  ScrollingLayout,
  StoredPracticeSession,
  ThemeMode,
  UkuleleTuningMode,
} from '../storage/db';
import { formatDateDdMmYyyy, formatDurationSeconds } from '../utils/dateFormatter';

interface SettingsPageProps {
  settings: AppSettings;
  sessions: StoredPracticeSession[];
  scoreCount: number;
  watchedFolderName: string | null;
  profiles: UserProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onOpenProfileSwitcher: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onChooseFolder: () => Promise<string>;
  onScanFolder: () => Promise<string>;
  onClearFolder: () => Promise<void>;
  onBatchImportFiles: (files: FileList | File[]) => Promise<string>;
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
  isStandalonePwa: boolean;
  onOpenInstallGuide: () => void;
}

const THEMES: Array<{ id: ThemeMode; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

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
  watchedFolderName,
  profiles,
  activeProfileId,
  onSelectProfile,
  onOpenProfileSwitcher,
  onUpdateSettings,
  onChooseFolder,
  onScanFolder,
  onClearFolder,
  onBatchImportFiles,
  onExportLibrary,
  onImportLibrary,
  onClearSessions,
  onResetDefaults,
  onOpenHelp,
  onReplayWelcome,
  isStandalonePwa,
  onOpenInstallGuide,
}: SettingsPageProps) {
  const midiSupported = isWebMidiSupported();
  const dirPickerSupported = isDirectoryPickerSupported();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const batchFilesInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [folderStatus, setFolderStatus] = useState<string | null>(null);
  const [isScanningFolder, setIsScanningFolder] = useState(false);

  const handleChooseFolderClick = async () => {
    setIsScanningFolder(true);
    try {
      const msg = await onChooseFolder();
      setFolderStatus(msg);
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handleScanFolderClick = async () => {
    setIsScanningFolder(true);
    try {
      const msg = await onScanFolder();
      setFolderStatus(msg);
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handleClearFolderClick = async () => {
    await onClearFolder();
    setFolderStatus('Cleared linked folder.');
  };

  const handleBatchFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsScanningFolder(true);
    try {
      const msg = await onBatchImportFiles(files);
      setFolderStatus(msg);
    } finally {
      setIsScanningFolder(false);
      if (batchFilesInputRef.current) batchFilesInputRef.current.value = '';
    }
  };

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
      const totalSongs = res.addedScores + res.updatedScores;
      setBackupStatus(
        `Restored ${totalSongs} ${totalSongs === 1 ? 'song' : 'songs'} & practice history (${res.totalSessions} sessions).`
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

      {/* 0. Local Family Profiles */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h3 style={{ color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={16} /> Local Profiles
          </h3>
          <button
            className="btn btn-tonal"
            style={{ padding: '6px 12px', fontSize: 12 }}
            onClick={onOpenProfileSwitcher}
          >
            Manage / Add
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Scores are shared across everyone on this device. Streaks, practice history, weak spots, and badges are scoped per profile.
        </div>
        <div className="chip-row">
          {profiles.map((p) => (
            <button
              key={p.id}
              className={`chip ${p.id === activeProfileId ? 'active' : ''}`}
              onClick={() => onSelectProfile(p.id)}
            >
              <span className="profile-dot" style={{ backgroundColor: p.color }} />
              {p.name}
            </button>
          ))}
        </div>
      </section>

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
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Instrument Color Theme</div>
          <div className="chip-row">
            {INSTRUMENT_THEME_LIST.map((theme) => {
              const active = normalizeAccentPreset(settings.accentPreset) === theme.id;
              return (
                <button
                  key={theme.id}
                  className={`chip ${active ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
                  onClick={() => onUpdateSettings({ accentPreset: theme.id })}
                >
                  <span
                    className="theme-swatch"
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(135deg, ${theme.swatchPrimary} 50%, ${theme.swatchSecondary} 50%)`,
                    }}
                  />
                  <span>{theme.label}</span>
                </button>
              );
            })}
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
        <ToggleRow label="Show Upcoming Note Fade-In" checked={settings.showUpcomingNotes} onToggle={() => onUpdateSettings({ showUpcomingNotes: !settings.showUpcomingNotes })} />
        <div style={{ opacity: settings.showUpcomingNotes ? 1 : 0.45 }}>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Upcoming Note Intensity</span>
            <span>{Math.round(settings.upcomingNoteIntensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={1.0}
            step={0.05}
            disabled={!settings.showUpcomingNotes}
            value={settings.upcomingNoteIntensity}
            onChange={(e) => onUpdateSettings({ upcomingNoteIntensity: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </div>
        <div style={{ opacity: settings.showUpcomingNotes ? 1 : 0.45 }}>
          <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Look-Ahead Window</span>
            <span>{settings.upcomingLookAheadSec.toFixed(2).replace(/\.?0+$/, '')}s</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3.0}
            step={0.25}
            disabled={!settings.showUpcomingNotes}
            value={settings.upcomingLookAheadSec}
            onChange={(e) => onUpdateSettings({ upcomingLookAheadSec: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </div>
        <ToggleRow label="Show Next-Note Guide Line" checked={settings.showNextNoteGuide} onToggle={() => onUpdateSettings({ showNextNoteGuide: !settings.showNextNoteGuide })} />
        <ToggleRow label="Show Beginner Finger Tapes (Violin)" checked={settings.showViolinFingerTapes} onToggle={() => onUpdateSettings({ showViolinFingerTapes: !settings.showViolinFingerTapes })} />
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
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Ukulele Tuning</div>
          <div className="chip-row">
            {([
              { id: 'HIGH_G', label: 'High-G (G4–C4–E4–A4)' },
              { id: 'LOW_G', label: 'Low-G (G3–C4–E4–A4)' },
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
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Harmonica Key (10-Hole Diatonic)</div>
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
            {([
              { key: 'GUITAR', label: 'Guitar', inst: 'GUITAR' as InstrumentType },
              { key: 'BASS_4', label: 'Bass (4-String)', inst: 'BASS' as InstrumentType, bass: 4 as const },
              { key: 'BASS_5', label: 'Bass (5-String)', inst: 'BASS' as InstrumentType, bass: 5 as const },
              { key: 'UKULELE', label: 'Ukulele', inst: 'UKULELE' as InstrumentType },
              { key: 'VIOLIN', label: 'Violin', inst: 'VIOLIN' as InstrumentType },
              { key: 'MANDOLIN', label: 'Mandolin', inst: 'MANDOLIN' as InstrumentType },
              { key: 'HARMONICA', label: 'Harmonica', inst: 'HARMONICA' as InstrumentType },
              { key: 'VOCALS', label: 'Vocals', inst: 'VOCALS' as InstrumentType },
              { key: 'PIANO', label: 'Piano', inst: 'PIANO' as InstrumentType },
              { key: 'DRUMS', label: 'Drums', inst: 'DRUMS' as InstrumentType },
            ]).map((opt) => {
              const isActive = opt.bass
                ? settings.defaultInstrument === 'BASS' && settings.bassStringCount === opt.bass
                : settings.defaultInstrument === opt.inst;
              return (
                <button
                  key={opt.key}
                  className={`chip ${isActive ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateSettings(
                      opt.bass
                        ? { defaultInstrument: opt.inst, bassStringCount: opt.bass }
                        : { defaultInstrument: opt.inst }
                    )
                  }
                >
                  {opt.label}
                </button>
              );
            })}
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

      {/* Library Folder (Watched / Import Folder) */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="page-header">
          <h3 style={{ color: 'var(--primary)' }}>Library Folder</h3>
          {watchedFolderName && dirPickerSupported && (
            <span className="badge">{watchedFolderName}</span>
          )}
        </div>
        {dirPickerSupported ? (
          <>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {watchedFolderName
                ? `Linked folder: "${watchedFolderName}" — scan anytime for new tabs.`
                : 'No folder set — using manual import.'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-tonal" disabled={isScanningFolder} onClick={() => void handleChooseFolderClick()}>
                <FolderOpen size={15} /> Choose Folder
              </button>
              <button
                className="btn btn-outline"
                disabled={!watchedFolderName || isScanningFolder}
                onClick={() => void handleScanFolderClick()}
              >
                <RefreshCw size={15} /> {isScanningFolder ? 'Scanning...' : 'Scan Folder Now'}
              </button>
              {watchedFolderName && (
                <button className="btn btn-outline" disabled={isScanningFolder} onClick={() => void handleClearFolderClick()}>
                  <X size={15} /> Clear Folder
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              No folder set — using manual import. Mobile browsers require picking files manually each time for security; duplicates are skipped automatically.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-tonal" disabled={isScanningFolder} onClick={() => batchFilesInputRef.current?.click()}>
                <FolderOpen size={15} /> {isScanningFolder ? 'Importing...' : 'Batch Import Files'}
              </button>
              <input
                ref={batchFilesInputRef}
                type="file"
                multiple
                accept={SUPPORTED_TAB_ACCEPT}
                style={{ display: 'none' }}
                onChange={(e) => void handleBatchFilesSelected(e.target.files)}
              />
            </div>
          </>
        )}
        {folderStatus && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {folderStatus}
          </div>
        )}
      </section>

      {/* Data & Backup (IndexedDB + localStorage safe across PWA updates) */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="page-header">
          <h3 style={{ color: 'var(--primary)' }}>Data & Backup</h3>
          <span className="badge tabular-nums">{scoreCount} saved</span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Songs, practice history, streaks, weak-spot queues, and settings are stored in IndexedDB &amp; localStorage — safe across PWA updates.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-tonal" onClick={handleExport}>
            <Download size={15} /> Export Backup (.json)
          </button>
          <button className="btn btn-outline" onClick={() => importInputRef.current?.click()}>
            <Upload size={15} /> Import Backup (.json)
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

      {/* About */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="page-header">
          <div>
            <h3 style={{ color: 'var(--primary)' }}>About MADDS</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              <strong>M</strong>usic <strong>A</strong>nywhere — <strong>D</strong>aily <strong>D</strong>rills &amp; <strong>S</strong>ongs
            </div>
          </div>
          <span className="badge" style={isStandalonePwa ? { color: 'var(--success)' } : undefined}>
            {isStandalonePwa ? 'Installed App' : 'Browser Mode'}
          </span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          MADDS runs offline on your device using IndexedDB, local audio analysis, and Web Audio synthesis — no account or server required.
        </p>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>
          Built for Maddisyn
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-tonal" onClick={onOpenInstallGuide}>
            <Smartphone size={15} /> Install App / How to Save
          </button>
        </div>
      </section>
    </div>
  );
}
