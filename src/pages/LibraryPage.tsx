import { FileUp, HelpCircle, History, ListMusic, Music, Plus, RefreshCw, Search, Share2, SlidersHorizontal, Star, Swords, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HeadToHeadPanel } from '../components/HeadToHeadPanel';
import { ProfileBadgePill } from '../components/ProfileSwitcherModal';
import { buildStarterEtudeScore } from '../data/starterScores';
import {
  formatChallengeBannerText,
  shareOrDownloadScoreFile,
  type ChallengePayload,
} from '../social/challengeShare';
import type { StoredPracticeSession, StoredScore } from '../storage/db';
import {
  getAvailableLibraryFilters,
  isDirectoryPickerSupported,
  matchesLibraryFilter,
  SUPPORTED_TAB_ACCEPT,
  type LibraryFilter,
} from '../storage/folderImport';
import type { UserProfile } from '../storage/profiles';
import { formatDateDdMmYyyy, formatDurationSeconds } from '../utils/dateFormatter';

interface LibraryPageProps {
  scores: StoredScore[];
  sessions: StoredPracticeSession[];
  allSessions: StoredPracticeSession[];
  activeProfile: UserProfile;
  profiles: UserProfile[];
  blitzBestByProfileId: Record<string, number>;
  watchedFolderName: string | null;
  pendingChallengeImport: ChallengePayload | null;
  onDismissPendingChallengeImport: () => void;
  onOpenProfileSwitcher: () => void;
  onImportScore: (score: StoredScore) => Promise<void>;
  onBatchImportFiles: (files: FileList | File[]) => Promise<string>;
  onScanFolder: () => Promise<string>;
  onRescanTracks: () => Promise<string>;
  onToggleFavorite: (score: StoredScore) => Promise<void>;
  onDeleteScore: (id: string) => Promise<void>;
  onClearSessions: () => Promise<void>;
  onOpenInPractice: (score: StoredScore) => void;
  onOpenHelp: () => void;
}

const LIBRARY_FILTERS_OPEN_KEY = 'library_filters_open_v1';

function loadLibraryFiltersOpen(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LIBRARY_FILTERS_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function saveLibraryFiltersOpen(open: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LIBRARY_FILTERS_OPEN_KEY, open ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

function formatLibraryFilterLabel(filter: LibraryFilter): string {
  if (filter === 'ALL') return 'All';
  if (filter === 'FAVORITES') return 'Favorites';
  return filter.charAt(0) + filter.slice(1).toLowerCase();
}

export function LibraryPage({
  scores,
  sessions,
  allSessions,
  activeProfile,
  profiles,
  blitzBestByProfileId,
  watchedFolderName,
  pendingChallengeImport,
  onDismissPendingChallengeImport,
  onOpenProfileSwitcher,
  onImportScore,
  onBatchImportFiles,
  onScanFolder,
  onRescanTracks,
  onToggleFavorite,
  onDeleteScore,
  onClearSessions,
  onOpenInPractice,
  onOpenHelp,
}: LibraryPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dirPickerSupported = isDirectoryPickerSupported();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('ALL');
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() => loadLibraryFiltersOpen());
  const [status, setStatus] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyTab, setHistoryTab] = useState<'MINE' | 'H2H'>('MINE');

  const availableFilters = useMemo(() => getAvailableLibraryFilters(scores), [scores]);

  useEffect(() => {
    if (filter !== 'ALL' && !availableFilters.includes(filter)) {
      setFilter('ALL');
    }
  }, [availableFilters, filter]);

  const toggleFiltersOpen = () => {
    setFiltersOpen((prev) => {
      const next = !prev;
      saveLibraryFiltersOpen(next);
      return next;
    });
  };

  const filteredScores = useMemo(
    () => scores.filter((s) => matchesLibraryFilter(s, filter, query)),
    [scores, query, filter]
  );

  async function handleRescanTracks() {
    setIsScanning(true);
    try {
      const msg = await onRescanTracks();
      setStatus(msg);
    } finally {
      setIsScanning(false);
    }
  }

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    setStatus(null);
    setIsScanning(true);
    try {
      const msg = await onBatchImportFiles(files);
      setStatus(msg);
    } finally {
      setIsScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleQuickScan() {
    if (!dirPickerSupported) {
      fileInputRef.current?.click();
      return;
    }
    setIsScanning(true);
    try {
      const msg = await onScanFolder();
      setStatus(msg);
    } finally {
      setIsScanning(false);
    }
  }

  return (
    <div
      className="page-scroll"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFileSelect(e.dataTransfer.files);
      }}
    >
      <div className="page-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h1 className="page-title">Library</h1>
          <ProfileBadgePill profile={activeProfile} onClick={onOpenProfileSwitcher} />
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            className="icon-btn"
            aria-label="Library help"
            onClick={onOpenHelp}
          >
            <HelpCircle size={20} />
          </button>
          <button
            className="icon-btn"
            aria-label="Practice history"
            onClick={() => setShowHistory(true)}
          >
            <History size={20} />
          </button>
          <button
            className="btn btn-tonal"
            onClick={() => void onImportScore(buildStarterEtudeScore())}
          >
            <Plus size={16} />
            Sample
          </button>
          <button
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={16} />
            Import
          </button>
          <button
            className="icon-btn"
            aria-label="Rescan tracks and refresh metadata"
            title="Rescan Tracks / Refresh Metadata"
            disabled={isScanning || scores.length === 0}
            onClick={() => void handleRescanTracks()}
          >
            <ListMusic size={18} />
          </button>
          <button
            className="icon-btn"
            aria-label={watchedFolderName ? `Scan ${watchedFolderName} for new tabs` : 'Scan folder for new tabs'}
            title={watchedFolderName ? `Scan "${watchedFolderName}"` : 'Scan folder / batch import'}
            disabled={isScanning}
            onClick={() => void handleQuickScan()}
          >
            <RefreshCw size={18} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={SUPPORTED_TAB_ACCEPT}
            style={{ display: 'none' }}
            onChange={(e) => void handleFileSelect(e.target.files)}
          />
        </div>
      </div>

      {pendingChallengeImport && (
        <div
          className="card"
          style={{
            borderColor: 'var(--primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
            <Swords size={18} color="var(--primary)" />
            <div style={{ fontSize: 12 }}>
              <div style={{ fontWeight: 600 }}>{formatChallengeBannerText(pendingChallengeImport)}</div>
              <div style={{ color: 'var(--text-muted)' }}>
                Import the tab file (.gp / .musicxml / .mid) to accept this challenge.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              className="btn btn-primary"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={14} /> Import File
            </button>
            <button
              className="icon-btn"
              aria-label="Dismiss import prompt"
              onClick={onDismissPendingChallengeImport}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {isDragging && (
        <div className="card" style={{ border: '2px dashed var(--primary)', textAlign: 'center', color: 'var(--primary)', fontWeight: 600 }}>
          Drop .gp, .gpx, .musicxml, .mxl, or .mid files to import offline
        </div>
      )}

      <div className="library-search-row">
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Search scores or artists..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={`library-filter-btn ${filtersOpen || filter !== 'ALL' ? 'active' : ''}`}
          aria-expanded={filtersOpen}
          aria-label={filter === 'ALL' ? 'Toggle instrument filters' : `Filter active: ${formatLibraryFilterLabel(filter)}. Toggle filters`}
          onClick={toggleFiltersOpen}
        >
          <SlidersHorizontal size={14} />
          <span>{filter === 'ALL' ? 'Filter' : `Filter: ${formatLibraryFilterLabel(filter)}`}</span>
          {filter !== 'ALL' && <span className="library-filter-dot" aria-hidden="true" />}
        </button>
        {filter !== 'ALL' && (
          <button
            type="button"
            className="library-filter-clear"
            aria-label="Clear active filter"
            title="Clear filter"
            onClick={() => setFilter('ALL')}
          >
            <X size={15} />
          </button>
        )}
      </div>

      <div
        className={`library-filter-drawer ${filtersOpen ? 'library-filter-drawer--open' : ''}`}
        aria-hidden={!filtersOpen}
      >
        <div className="library-filter-drawer-inner">
          <div className="chip-row" style={{ paddingTop: 2 }}>
            {availableFilters.map((item) => (
              <button
                key={item}
                type="button"
                tabIndex={filtersOpen ? 0 : -1}
                className={`chip ${filter === item ? 'active' : ''}`}
                onClick={() => setFilter(item)}
              >
                {formatLibraryFilterLabel(item)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {status && (
        <div className="card" style={{ padding: '10px 12px', fontSize: 13 }}>
          {status}
        </div>
      )}

      {filteredScores.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Music size={34} color="var(--primary)" />
          <h3>No scores yet</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 320 }}>
            Import or drop a Guitar Pro (.gp–.gpx), MusicXML, or MIDI file from your device, or add our 3-track starter etude.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => void onImportScore(buildStarterEtudeScore())}
          >
            Add 3-Track Starter Etude
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredScores.map((score) => (
            <div
              key={score.id}
              className="card"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}
              onClick={() => onOpenInPractice(score)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {score.title}
                </div>
                <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {score.artist} • {score.fileFormat} • {score.bpm} BPM • {formatDateDdMmYyyy(score.importedAtEpochMs)}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {score.instruments.map((inst) => (
                    <span key={inst} className="badge">
                      {inst.charAt(0) + inst.slice(1).toLowerCase()}
                    </span>
                  ))}
                  <span className="badge tabular-nums">{score.trackCount} {score.trackCount === 1 ? 'track' : 'tracks'}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                <button
                  className="icon-btn"
                  aria-label="Share song file"
                  title="Share tab file (AirDrop / Messages / Download)"
                  onClick={() => {
                    void shareOrDownloadScoreFile(score).then((res) => {
                      if (res === 'shared') setStatus(`Shared "${score.title}"`);
                      else if (res === 'downloaded') setStatus(`Downloaded "${score.title}"`);
                    });
                  }}
                >
                  <Share2 size={17} color="var(--text-muted)" />
                </button>
                <button className="icon-btn" aria-label="Toggle favorite" onClick={() => void onToggleFavorite(score)}>
                  <Star
                    size={18}
                    fill={score.isFavorite ? 'var(--tertiary)' : 'none'}
                    color={score.isFavorite ? 'var(--tertiary)' : 'var(--text-muted)'}
                  />
                </button>
                <button className="icon-btn" aria-label="Delete score" onClick={() => void onDeleteScore(score.id)}>
                  <Trash2 size={18} color="var(--text-muted)" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showHistory && (
        <div className="modal-backdrop" onClick={() => setShowHistory(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="page-header">
              <h3>{historyTab === 'MINE' ? `${activeProfile.name}'s History` : 'Head-to-Head'}</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                {historyTab === 'MINE' && sessions.length > 0 && (
                  <button className="btn btn-outline" onClick={() => void onClearSessions()}>
                    <Trash2 size={14} /> Clear
                  </button>
                )}
                <button className="icon-btn" onClick={() => setShowHistory(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="chip-row">
              <button
                className={`chip ${historyTab === 'MINE' ? 'active' : ''}`}
                onClick={() => setHistoryTab('MINE')}
              >
                My History
              </button>
              <button
                className={`chip ${historyTab === 'H2H' ? 'active' : ''}`}
                onClick={() => setHistoryTab('H2H')}
              >
                <Swords size={13} /> Head-to-Head
              </button>
            </div>
            {historyTab === 'H2H' ? (
              <HeadToHeadPanel
                profiles={profiles}
                allSessions={allSessions}
                blitzBestByProfileId={blitzBestByProfileId}
                onOpenProfileSwitcher={() => {
                  setShowHistory(false);
                  onOpenProfileSwitcher();
                }}
              />
            ) : sessions.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No logged practice sessions yet.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="card tabular-nums"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{s.songTitle}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {s.instrument.charAt(0) + s.instrument.slice(1).toLowerCase()} • {s.targetBpm} BPM
                      {s.playbackSpeed ? ` (${s.playbackSpeed.toFixed(1)}x)` : ''} • {formatDateDdMmYyyy(s.practicedAtEpochMs)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {s.accuracyPercent > 0 && <span className="badge">{Math.round(s.accuracyPercent)}%</span>}
                    <span className="badge">{formatDurationSeconds(s.durationSeconds)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
