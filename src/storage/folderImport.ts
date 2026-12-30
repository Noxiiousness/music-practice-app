import * as alphaTab from '@coderline/alphatab';
import { extractScoreInstruments } from '../music/playAlongExtractor';
import {
  saveWatchedFolderHandle,
  SCORE_METADATA_VERSION,
  type InstrumentType,
  type StoredScore,
} from './db';

export const SUPPORTED_TAB_ACCEPT = '.gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gp8,.gpx,.musicxml,.mxl,.mid,.midi';
const SUPPORTED_TAB_REGEX = /\.(gp|gp3|gp4|gp5|gp6|gp7|gp8|gpx|musicxml|mxl|xml|mid|midi)$/i;

type PermissionStateResult = 'granted' | 'denied' | 'prompt';

interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionStateResult>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionStateResult>;
  values: () => AsyncIterableIterator<FileSystemHandle>;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export interface FolderScanResult {
  newScores: StoredScore[];
  addedCount: number;
  skippedCount: number;
  failedCount: number;
  permissionDenied?: boolean;
}

export function isSupportedTabFilename(name: string): boolean {
  return SUPPORTED_TAB_REGEX.test(name.trim());
}

export function isDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

function stripExt(name: string): string {
  return name.replace(SUPPORTED_TAB_REGEX, '').trim().toLowerCase();
}

function normalizeInstrumentTagList(score: StoredScore): string[] {
  const tags = new Set<string>();
  if (score.instrument) tags.add(score.instrument.trim().toLowerCase());
  if (Array.isArray(score.instruments)) {
    for (const inst of score.instruments) {
      if (inst) tags.add(String(inst).trim().toLowerCase());
    }
  }
  return Array.from(tags);
}

export type LibraryFilter = 'ALL' | 'FAVORITES' | InstrumentType;

const CANONICAL_LIBRARY_INSTRUMENTS: InstrumentType[] = [
  'GUITAR',
  'BASS',
  'UKULELE',
  'VIOLIN',
  'MANDOLIN',
  'HARMONICA',
  'VOCALS',
  'PIANO',
  'DRUMS',
];

/**
 * Returns only Library filter chips backed by at least 1 song in the local library.
 * Always keeps 'ALL' visible.
 */
export function getAvailableLibraryFilters(scores: StoredScore[]): LibraryFilter[] {
  const out: LibraryFilter[] = ['ALL'];
  if (scores.some((s) => s.isFavorite)) {
    out.push('FAVORITES');
  }
  for (const inst of CANONICAL_LIBRARY_INSTRUMENTS) {
    if (scores.some((s) => matchesLibraryFilter(s, inst, ''))) {
      out.push(inst);
    }
  }
  return out;
}

/**
 * Case-insensitive Library filter matching across all track instruments stored on a score.
 */
export function matchesLibraryFilter(
  score: StoredScore,
  filter: LibraryFilter,
  query: string
): boolean {
  if (filter === 'FAVORITES' && !score.isFavorite) return false;
  if (filter !== 'ALL' && filter !== 'FAVORITES') {
    const normalized = normalizeInstrumentTagList(score);
    if (!normalized.includes(filter.toLowerCase())) return false;
  }
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return score.title.toLowerCase().includes(q) || score.artist.toLowerCase().includes(q);
}

function sameInstrumentList(a: ReadonlyArray<InstrumentType>, b: ReadonlyArray<InstrumentType>): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((x) => setA.has(x));
}

/**
 * Re-parses a stored score's binary bytes with alphaTab to refresh full track instrument tags.
 */
export function reindexStoredScoreMetadata(
  score: StoredScore
): { updated: StoredScore; changed: boolean } {
  if (!score.fileBytes || score.fileBytes.byteLength === 0) {
    return { updated: score, changed: false };
  }
  try {
    const parsed = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(score.fileBytes));
    const instruments = extractScoreInstruments(parsed);
    const nextInstruments: InstrumentType[] =
      instruments.length > 0 ? instruments : score.instruments.length > 0 ? score.instruments : [score.instrument];
    const nextPrimary: InstrumentType = nextInstruments[0] ?? score.instrument;
    const nextTrackCount = Math.max(1, parsed.tracks.length);

    const changed =
      !sameInstrumentList(score.instruments, nextInstruments) ||
      score.instrument !== nextPrimary ||
      score.trackCount !== nextTrackCount ||
      (score.metadataVersion ?? 0) < SCORE_METADATA_VERSION;

    if (!changed) return { updated: score, changed: false };

    return {
      updated: {
        ...score,
        instrument: nextPrimary,
        instruments: nextInstruments,
        trackCount: nextTrackCount,
        metadataVersion: SCORE_METADATA_VERSION,
      },
      changed: true,
    };
  } catch {
    return { updated: score, changed: false };
  }
}

/**
 * Re-indexes saved scores in IndexedDB to refresh missing/outdated instrument tags.
 * When `onlyOutdated` is true, runs as a lightweight one-time migration on startup.
 */
export function reindexLibraryScores(
  scores: StoredScore[],
  onlyOutdated: boolean
): { updatedScores: StoredScore[]; scannedCount: number; updatedCount: number } {
  const updatedScores: StoredScore[] = [];
  let scannedCount = 0;

  for (const score of scores) {
    if (!score.fileBytes || score.fileBytes.byteLength === 0) continue;
    if (onlyOutdated && (score.metadataVersion ?? 0) >= SCORE_METADATA_VERSION) continue;
    scannedCount += 1;
    const { updated, changed } = reindexStoredScoreMetadata(score);
    if (changed) updatedScores.push(updated);
  }

  return {
    updatedScores,
    scannedCount,
    updatedCount: updatedScores.length,
  };
}

/**
 * Builds lookup signatures for deduplicating files already stored in IndexedDB.
 * Matches by filename+size, filename+lastModified, and legacy title+byteLength.
 */
export function buildExistingFileSignatureSet(scores: StoredScore[]): Set<string> {
  const sigs = new Set<string>();
  for (const s of scores) {
    const byteSize = typeof s.sourceFileSize === 'number'
      ? s.sourceFileSize
      : s.fileBytes?.byteLength ?? null;
    if (s.sourceFileName) {
      const lowerName = s.sourceFileName.trim().toLowerCase();
      if (byteSize !== null) sigs.add(`ns:${lowerName}:${byteSize}`);
      if (typeof s.sourceFileLastModified === 'number') {
        sigs.add(`nm:${lowerName}:${s.sourceFileLastModified}`);
      }
    }
    if (byteSize !== null && s.title) {
      sigs.add(`tb:${s.title.trim().toLowerCase()}:${byteSize}`);
    }
  }
  return sigs;
}

export function isDuplicateTabFile(
  file: { name: string; size: number; lastModified: number },
  existingSignatures: Set<string>
): boolean {
  const lowerName = file.name.trim().toLowerCase();
  if (existingSignatures.has(`ns:${lowerName}:${file.size}`)) return true;
  if (existingSignatures.has(`nm:${lowerName}:${file.lastModified}`)) return true;
  if (existingSignatures.has(`tb:${stripExt(lowerName)}:${file.size}`)) return true;
  return false;
}

function registerFileSignatures(
  file: { name: string; size: number; lastModified: number },
  title: string,
  sigs: Set<string>
): void {
  const lowerName = file.name.trim().toLowerCase();
  sigs.add(`ns:${lowerName}:${file.size}`);
  sigs.add(`nm:${lowerName}:${file.lastModified}`);
  sigs.add(`tb:${stripExt(lowerName)}:${file.size}`);
  if (title) sigs.add(`tb:${title.trim().toLowerCase()}:${file.size}`);
}

export async function parseTabFileToStoredScore(
  file: File,
  defaultInstrument: InstrumentType
): Promise<StoredScore> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const parsed = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
  const instruments = extractScoreInstruments(parsed);
  const ext = file.name.split('.').pop()?.toUpperCase() || 'GP';
  return {
    id: `score-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: parsed.title || file.name.replace(SUPPORTED_TAB_REGEX, ''),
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
    sourceFileName: file.name,
    sourceFileSize: file.size,
    sourceFileLastModified: file.lastModified,
    metadataVersion: SCORE_METADATA_VERSION,
  };
}

export async function pickWatchedFolder(): Promise<FileSystemDirectoryHandle | null> {
  const win = window as DirectoryPickerWindow;
  if (!win.showDirectoryPicker) return null;
  try {
    const handle = await win.showDirectoryPicker({ mode: 'read' });
    await saveWatchedFolderHandle(handle);
    return handle;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function scanWatchedFolder(
  handle: FileSystemDirectoryHandle,
  existingScores: StoredScore[],
  defaultInstrument: InstrumentType
): Promise<FolderScanResult> {
  const extHandle = handle as ExtendedDirectoryHandle;

  if (typeof extHandle.queryPermission === 'function') {
    let perm = await extHandle.queryPermission({ mode: 'read' });
    if (perm === 'prompt' && typeof extHandle.requestPermission === 'function') {
      perm = await extHandle.requestPermission({ mode: 'read' });
    }
    if (perm !== 'granted') {
      return {
        newScores: [],
        addedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        permissionDenied: true,
      };
    }
  }

  const sigs = buildExistingFileSignatureSet(existingScores);
  const newScores: StoredScore[] = [];
  let skippedCount = 0;
  let failedCount = 0;

  for await (const entry of extHandle.values()) {
    if (entry.kind !== 'file') continue;
    if (!isSupportedTabFilename(entry.name)) continue;

    try {
      const fileHandle = entry as FileSystemFileHandle;
      const file = await fileHandle.getFile();
      if (isDuplicateTabFile(file, sigs)) {
        skippedCount++;
        continue;
      }
      const parsed = await parseTabFileToStoredScore(file, defaultInstrument);
      registerFileSignatures(file, parsed.title, sigs);
      newScores.push(parsed);
    } catch {
      failedCount++;
    }
  }

  return {
    newScores,
    addedCount: newScores.length,
    skippedCount,
    failedCount,
  };
}

export async function importBatchFiles(
  files: FileList | File[],
  existingScores: StoredScore[],
  defaultInstrument: InstrumentType
): Promise<FolderScanResult> {
  const sigs = buildExistingFileSignatureSet(existingScores);
  const newScores: StoredScore[] = [];
  let skippedCount = 0;
  let failedCount = 0;

  for (const file of Array.from(files)) {
    if (!isSupportedTabFilename(file.name)) {
      failedCount++;
      continue;
    }
    if (isDuplicateTabFile(file, sigs)) {
      skippedCount++;
      continue;
    }
    try {
      const parsed = await parseTabFileToStoredScore(file, defaultInstrument);
      registerFileSignatures(file, parsed.title, sigs);
      newScores.push(parsed);
    } catch {
      failedCount++;
    }
  }

  return {
    newScores,
    addedCount: newScores.length,
    skippedCount,
    failedCount,
  };
}

export function formatScanSummary(result: {
  addedCount: number;
  skippedCount: number;
  failedCount: number;
  permissionDenied?: boolean;
}): string {
  if (result.permissionDenied) {
    return 'Folder access permission was denied.';
  }
  const parts: string[] = [];
  if (result.addedCount > 0) {
    parts.push(`Added ${result.addedCount} new ${result.addedCount === 1 ? 'tab' : 'tabs'}`);
  } else {
    parts.push('No new tabs found');
  }
  if (result.skippedCount > 0) {
    parts.push(`${result.skippedCount} already in library`);
  }
  if (result.failedCount > 0) {
    parts.push(`${result.failedCount} skipped/unreadable`);
  }
  return parts.join(' • ');
}
