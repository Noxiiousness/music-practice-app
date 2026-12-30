import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { extractScoreInstruments, isBassTuning } from '../music/playAlongExtractor';
import { SCORE_METADATA_VERSION, type StoredScore } from '../storage/db';
import {
  buildExistingFileSignatureSet,
  formatScanSummary,
  getAvailableLibraryFilters,
  isDuplicateTabFile,
  isSupportedTabFilename,
  matchesLibraryFilter,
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

  it('detects written-octave 4-string bass tuning without colliding with guitar/ukulele/violin', () => {
    expect(isBassTuning([28, 33, 38, 43])).toBe(true); // E1-A1-D2-G2
    expect(isBassTuning([23, 28, 33, 38, 43])).toBe(true); // 5-string B0-G2
    expect(isBassTuning([40, 45, 50, 55])).toBe(true); // written-octave 4-str GP bass E2-G3
    expect(isBassTuning([38, 45, 50, 55])).toBe(true); // written-octave Drop D bass
    expect(isBassTuning([40, 45, 50, 55, 59, 64])).toBe(false); // 6-string guitar
    expect(isBassTuning([67, 60, 64, 69])).toBe(false); // ukulele
    expect(isBassTuning([55, 62, 69, 76])).toBe(false); // violin
  });

  it('extracts every instrument tag (including bass via MIDI program/tuning/name) and filters reliably', () => {
    const fakeScore = {
      tracks: [
        {
          name: 'Mark Knopfler',
          shortName: 'Lead',
          isPercussion: false,
          playbackInfo: { primaryChannel: 0, program: 27 },
          staves: [{ isPercussion: false, showTablature: true, tuning: [64, 59, 55, 50, 45, 40], transpositionPitch: 0 }],
        },
        {
          name: 'John Illsley',
          shortName: 'E-Bs',
          isPercussion: false,
          playbackInfo: { primaryChannel: 2, program: 33 },
          staves: [{ isPercussion: false, showTablature: true, tuning: [55, 50, 45, 40], transpositionPitch: -12 }],
        },
        {
          name: 'Pick Withers',
          shortName: 'Drums',
          isPercussion: true,
          playbackInfo: { primaryChannel: 9, program: 0 },
          staves: [{ isPercussion: true, showTablature: false, tuning: [], transpositionPitch: 0 }],
        },
      ],
    } as unknown as alphaTab.model.Score;

    const instruments = extractScoreInstruments(fakeScore);
    expect(instruments).toEqual(['GUITAR', 'BASS', 'DRUMS']);

    const score: StoredScore = {
      id: 'sos-1',
      title: 'Sultans of Swing',
      artist: 'Dire Straits',
      instrument: instruments[0],
      instruments,
      trackCount: 3,
      bpm: 148,
      fileFormat: 'GP5',
      isFavorite: false,
      importedAtEpochMs: 1000,
      lastPracticedAtEpochMs: null,
      fileBytes: null,
      alphaTex: null,
      metadataVersion: SCORE_METADATA_VERSION,
    };

    expect(matchesLibraryFilter(score, 'BASS', '')).toBe(true);
    expect(matchesLibraryFilter(score, 'BASS', 'sultans')).toBe(true);
    expect(matchesLibraryFilter(score, 'DRUMS', '')).toBe(true);
    expect(matchesLibraryFilter(score, 'PIANO', '')).toBe(false);
  });

  it('auto-hides empty instruments in getAvailableLibraryFilters while keeping ALL visible', () => {
    expect(getAvailableLibraryFilters([])).toEqual(['ALL']);

    const mk = (id: string, instruments: StoredScore['instruments'], isFavorite = false): StoredScore => ({
      id,
      title: id,
      artist: 'A',
      instrument: instruments[0],
      instruments,
      trackCount: instruments.length,
      bpm: 100,
      fileFormat: 'GP5',
      isFavorite,
      importedAtEpochMs: 1,
      lastPracticedAtEpochMs: null,
      fileBytes: null,
      alphaTex: null,
    });

    expect(getAvailableLibraryFilters([mk('s1', ['GUITAR', 'BASS', 'DRUMS'])])).toEqual([
      'ALL',
      'GUITAR',
      'BASS',
      'DRUMS',
    ]);

    expect(
      getAvailableLibraryFilters([mk('u1', ['UKULELE'], true), mk('p1', ['PIANO'], false)])
    ).toEqual(['ALL', 'FAVORITES', 'UKULELE', 'PIANO']);
  });
});
