import { describe, expect, it } from 'vitest';
import type { StoredScore } from '../storage/db';
import {
  buildExistingFileSignatureSet,
  formatScanSummary,
  isDuplicateTabFile,
  isSupportedTabFilename,
} from '../storage/folderImport';

describe('folderImport', () => {
  it('filters supported tab extensions accurately', () => {
    for (const ok of ['riff.gp', 'song.GP3', 'track.gp4', 'solo.gp5', 'full.gpx', 'score.musicxml', 'sheet.mxl', 'beat.mid', 'keys.midi']) {
      expect(isSupportedTabFilename(ok)).toBe(true);
    }
    for (const bad of ['notes.txt', 'cover.png', 'audio.mp3', 'readme.pdf']) {
      expect(isSupportedTabFilename(bad)).toBe(false);
    }
  });

  it('deduplicates by filename+size, filename+lastModified, and legacy title+byteLength', () => {
    const existing: StoredScore[] = [
      {
        id: '1',
        title: 'Wonderwall',
        artist: 'Oasis',
        instrument: 'GUITAR',
        instruments: ['GUITAR'],
        trackCount: 1,
        bpm: 87,
        fileFormat: 'GP5',
        isFavorite: false,
        importedAtEpochMs: 1000,
        lastPracticedAtEpochMs: null,
        fileBytes: new ArrayBuffer(2048),
        alphaTex: null,
        sourceFileName: 'Wonderwall.gp5',
        sourceFileSize: 2048,
        sourceFileLastModified: 555555,
      },
      {
        id: '2',
        title: 'Legacy Riff',
        artist: 'Unknown',
        instrument: 'GUITAR',
        instruments: ['GUITAR'],
        trackCount: 1,
        bpm: 120,
        fileFormat: 'GPX',
        isFavorite: false,
        importedAtEpochMs: 1000,
        lastPracticedAtEpochMs: null,
        fileBytes: new ArrayBuffer(1024),
        alphaTex: null,
      },
    ];

    const sigs = buildExistingFileSignatureSet(existing);
    expect(isDuplicateTabFile({ name: 'wonderwall.gp5', size: 2048, lastModified: 999 }, sigs)).toBe(true);
    expect(isDuplicateTabFile({ name: 'Wonderwall.gp5', size: 9999, lastModified: 555555 }, sigs)).toBe(true);
    expect(isDuplicateTabFile({ name: 'Legacy Riff.gpx', size: 1024, lastModified: 1 }, sigs)).toBe(true);
    expect(isDuplicateTabFile({ name: 'New Song.gpx', size: 4096, lastModified: 222 }, sigs)).toBe(false);
  });

  it('formats concise scan summary messages', () => {
    expect(formatScanSummary({ addedCount: 3, skippedCount: 12, failedCount: 0 })).toBe(
      'Added 3 new tabs • 12 already in library'
    );
    expect(formatScanSummary({ addedCount: 1, skippedCount: 0, failedCount: 0 })).toBe(
      'Added 1 new tab'
    );
    expect(formatScanSummary({ addedCount: 0, skippedCount: 4, failedCount: 1 })).toBe(
      'No new tabs found • 4 already in library • 1 skipped/unreadable'
    );
    expect(formatScanSummary({ addedCount: 0, skippedCount: 0, failedCount: 0, permissionDenied: true })).toBe(
      'Folder access permission was denied.'
    );
  });
});
