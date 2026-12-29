import * as alphaTab from '@coderline/alphatab';
import { FileUp, HelpCircle, History, Music, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { buildStarterEtudeScore } from '../data/starterScores';
import type { InstrumentType, StoredPracticeSession, StoredScore } from '../storage/db';
import { formatDateDdMmYyyy, formatDurationSeconds } from '../utils/dateFormatter';

interface LibraryPageProps {
  scores: StoredScore[];
  sessions: StoredPracticeSession[];
  defaultInstrument: InstrumentType;
  onImportScore: (score: StoredScore) => Promise<void>;
  onToggleFavorite: (score: StoredScore) => Promise<void>;
  onDeleteScore: (id: string) => Promise<void>;
  onClearSessions: () => Promise<void>;
  onOpenInPractice: (score: StoredScore) => void;
  onOpenHelp: () => void;
}

type LibraryFilter = 'ALL' | 'FAVORITES' | InstrumentType;

const SUPPORTED_EXT = /\.(gp|gp3|gp4|gp5|gpx|musicxml|mxl|xml|mid|midi)$/i;

function inferInstrument(name: string, isPercussion: boolean): InstrumentType {
  if (isPercussion || /drum|kit|perc/i.test(name)) return 'DRUMS';
  if (/piano|key|synth|organ/i.test(name)) return 'PIANO';
  return 'GUITAR';
}

export function LibraryPage({
  scores,
  sessions,
  defaultInstrument,
  onImportScore,
  onToggleFavorite,
  onDeleteScore,
  onClearSessions,
  onOpenInPractice,
  onOpenHelp,
}: LibraryPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('ALL');
  const [status, setStatus] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const filteredScores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scores.filter((s) => {
      if (filter === 'FAVORITES' && !s.isFavorite) return false;
      if ((filter === 'GUITAR' || filter === 'PIANO' || filter === 'DRUMS') && !s.instruments.includes(filter)) {
        return false;
      }
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q);
    });
  }, [scores, query, filter]);

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    setStatus(null);
    for (const file of Array.from(files)) {
      if (!SUPPORTED_EXT.test(file.name)) {
        setStatus(`Unsupported file: ${file.name}`);
        continue;
      }
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const parsed = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
        const instruments = Array.from(
          new Set<InstrumentType>(
            parsed.tracks.map((t) => inferInstrument(t.name, t.isPercussion))
          )
        );
        const ext = file.name.split('.').pop()?.toUpperCase() || 'GP';
        const score: StoredScore = {
          id: `score-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: parsed.title || file.name.replace(SUPPORTED_EXT, ''),
          artist: parsed.artist || 'Unknown Artist',
          instrument: instruments[0] || defaultInstrument,
          instruments: instruments.length > 0 ? instruments : [defaultInstrument],
          trackCount: Math.max(1, parsed.tracks.length),
          bpm: parsed.tempo || 100,
          fileFormat: ext,
          isFavorite: false,
          importedAtEpochMs: Date.now(),
          lastPracticedAtEpochMs: null,
          fileBytes: buffer,
          alphaTex: null,
        };
        await onImportScore(score);
        setStatus(`Imported "${score.title}" (${score.trackCount} tracks)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setStatus(`Could not parse ${file.name}: ${msg}`);
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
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
      <div className="page-header">
        <h1 className="page-title">Library</h1>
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
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.mxl,.xml,.mid,.midi"
            style={{ display: 'none' }}
            onChange={(e) => void handleFileSelect(e.target.files)}
          />
        </div>
      </div>

      {isDragging && (
        <div className="card" style={{ border: '2px dashed var(--primary)', textAlign: 'center', color: 'var(--primary)', fontWeight: 600 }}>
          Drop .gp, .gpx, .musicxml, .mxl, or .mid files to import offline
        </div>
      )}

      <div style={{ position: 'relative' }}>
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

      <div className="chip-row">
        {(['ALL', 'FAVORITES', 'GUITAR', 'PIANO', 'DRUMS'] as LibraryFilter[]).map((item) => (
          <button
            key={item}
            className={`chip ${filter === item ? 'active' : ''}`}
            onClick={() => setFilter(item)}
          >
            {item === 'ALL' ? 'All' : item === 'FAVORITES' ? 'Favorites' : item.charAt(0) + item.slice(1).toLowerCase()}
          </button>
        ))}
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
              <h3>Practice History</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                {sessions.length > 0 && (
                  <button className="btn btn-outline" onClick={() => void onClearSessions()}>
                    <Trash2 size={14} /> Clear
                  </button>
                )}
                <button className="icon-btn" onClick={() => setShowHistory(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>
            {sessions.length === 0 ? (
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
                      {s.instrument.charAt(0) + s.instrument.slice(1).toLowerCase()} • {s.targetBpm} BPM • {formatDateDdMmYyyy(s.practicedAtEpochMs)}
                    </div>
                  </div>
                  <span className="badge">{formatDurationSeconds(s.durationSeconds)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
