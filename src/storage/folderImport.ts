import * as alphaTab from '@coderline/alphatab';
import { isBassTuning, isUkuleleTuning, isViolinTuning } from '../music/playAlongExtractor';
import { saveWatchedFolderHandle, type InstrumentType, type StoredScore } from './db';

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

function inferInstrument(
  name: string,
  isPercussion: boolean,
  tuningMidiPitches: number[] = [],
  midiProgram: number = -1
): InstrumentType {
  if (isPercussion || /drum|kit|perc/i.test(name)) return 'DRUMS';
  if (/bass/i.test(name) || (midiProgram >= 32 && midiProgram <= 39) || isBassTuning(tuningMidiPitches)) {
    return 'BASS';
  }
  if (/\buke\b|ukulele/i.test(name) || isUkuleleTuning(tuningMidiPitches)) return 'UKULELE';
  if (/mandolin/i.test(name)) return 'MANDOLIN';
  if (/violin|fiddle/i.test(name) || midiProgram === 40 || isViolinTuning(tuningMidiPitches)) return 'VIOLIN';
  if (
    /harmonica|blues\s*harp|mouth\s*organ/i.test(name) ||
    (/\bharp\b/i.test(name) && midiProgram !== 46 && !/orchestral|concert|celtic/i.test(name)) ||
    midiProgram === 22
  ) {
    return 'HARMONICA';
  }
  if (/vocal|voice|melody|sing/i.test(name) || (midiProgram >= 52 && midiProgram <= 54)) return 'VOCALS';
  if (/piano|key|synth|organ|rhodes|clav|grand/i.test(name) || (midiProgram >= 0 && midiProgram <= 7)) {
    return 'PIANO';
  }
  return 'GUITAR';
}

function stripExt(name: string): string {
  return name.replace(SUPPORTED_TAB_REGEX, '').trim().toLowerCase();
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
  const instruments = Array.from(
    new Set<InstrumentType>(
      parsed.tracks.map((t) =>
        inferInstrument(
          t.name,
          t.isPercussion,
          t.staves[0]?.tuning ? Array.from(t.staves[0].tuning) : [],
          t.playbackInfo?.program ?? -1
        )
      )
    )
  );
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
