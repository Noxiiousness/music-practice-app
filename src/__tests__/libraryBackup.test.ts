import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type StoredPracticeSession, type StoredScore } from '../storage/db';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  buildBackupFilename,
  parseLibraryBackup,
  serializeLibraryBackup,
} from '../storage/libraryBackup';

describe('libraryBackup', () => {
  it('round-trips arbitrary binary ArrayBuffers cleanly through Base64', () => {
    const size = 40_000; // larger than a single chunk
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      bytes[i] = i % 256;
    }

    const encoded = arrayBufferToBase64(bytes.buffer);
    const decoded = new Uint8Array(base64ToArrayBuffer(encoded));
    expect(decoded.byteLength).toBe(size);
    expect(decoded[0]).toBe(0);
    expect(decoded[255]).toBe(255);
    expect(decoded[size - 1]).toBe((size - 1) % 256);
  });

  it('serializes and restores scores, binary files, sessions, and settings', () => {
    const sampleBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xaa, 0x55]).buffer;
    const score: StoredScore = {
      id: 'score-1',
      title: 'Test Riff',
      artist: 'Player',
      instrument: 'GUITAR',
      instruments: ['GUITAR', 'DRUMS'],
      trackCount: 2,
      bpm: 128,
      fileFormat: 'GPX',
      isFavorite: true,
      importedAtEpochMs: 1_700_000_000_000,
      lastPracticedAtEpochMs: null,
      fileBytes: sampleBytes,
      alphaTex: null,
    };
    const session: StoredPracticeSession = {
      id: 'ses-1',
      songId: 'score-1',
      songTitle: 'Test Riff',
      instrument: 'GUITAR',
      practicedAtEpochMs: 1_700_000_100_000,
      durationSeconds: 180,
      targetBpm: 128,
      accuracyPercent: 94,
    };

    const payload = serializeLibraryBackup({
      settings: { ...DEFAULT_SETTINGS, guitarStyle: 'ACOUSTIC', fretboardZoom: 1.5 },
      scores: [score],
      sessions: [session],
      exportedAtEpochMs: 1_700_000_200_000,
    });

    const json = JSON.stringify(payload);
    const restored = parseLibraryBackup(json);

    expect(restored.settings.guitarStyle).toBe('ACOUSTIC');
    expect(restored.settings.fretboardZoom).toBe(1.5);
    expect(restored.scores).toHaveLength(1);
    expect(restored.scores[0].title).toBe('Test Riff');
    expect(restored.scores[0].isFavorite).toBe(true);
    expect(Array.from(new Uint8Array(restored.scores[0].fileBytes!))).toEqual([0x50, 0x4b, 0x03, 0x04, 0xaa, 0x55]);
    expect(restored.sessions).toHaveLength(1);
    expect(restored.sessions[0].accuracyPercent).toBe(94);
  });

  it('defaults newly added fields gracefully when importing older records', () => {
    const legacyJson = JSON.stringify({
      settings: { themeMode: 'dark' },
      scores: [{ id: 'legacy-1', title: 'Old Song' }],
      sessions: [{ id: 'old-ses', durationSeconds: 60 }],
    });

    const restored = parseLibraryBackup(legacyJson);
    expect(restored.settings.themeMode).toBe('dark');
    expect(restored.settings.guitarStyle).toBe(DEFAULT_SETTINGS.guitarStyle);
    expect(restored.settings.practiceLayoutMode).toBe(DEFAULT_SETTINGS.practiceLayoutMode);
    expect(restored.scores[0].instrument).toBe('GUITAR');
    expect(restored.scores[0].instruments).toEqual(['GUITAR']);
    expect(restored.scores[0].trackCount).toBe(1);
    expect(restored.scores[0].fileBytes).toBeNull();
    expect(restored.sessions[0].songTitle).toBe('Practice Session');
  });

  it('rejects malformed backup JSON and formats backup filename with dd-mm-yyyy', () => {
    expect(() => parseLibraryBackup('{bad json')).toThrow('Invalid JSON');
    expect(() => parseLibraryBackup('{}')).toThrow();
    const epoch = new Date(2026, 11, 30, 12, 0, 0).getTime();
    expect(buildBackupFilename(epoch)).toBe('madds-backup-30-12-2026.json');
    // Confirm legacy backups written under 'music-practice-web' still import cleanly
    const legacyNamed = JSON.stringify({
      schemaVersion: 1,
      appName: 'music-practice-web',
      scores: [{ id: 'legacy-app-name', title: 'Saved Before Rebrand' }],
    });
    expect(parseLibraryBackup(legacyNamed).scores[0].title).toBe('Saved Before Rebrand');
  });
});
