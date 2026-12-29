import type { StoredScore } from '../storage/db';

export function buildStarterEtudeScore(): StoredScore {
  const now = Date.now();
  const alphaTex = `
\\title "Multi-Instrument Starter Etude"
\\subtitle "Offline 3-Track Practice Demo"
\\artist "Music Practice"
\\tempo 96
.
\\track "Acoustic Guitar" "Gtr"
\\staff {score tabs}
\\tuning E4 B3 G3 D3 A2 E2
\\instrument acoustic_guitar_nylon
0.5 2.5 3.5 0.4 | 2.4 0.3 2.3 0.2 | 1.2 3.2 0.1 1.1 | 3.1.1 |
\\track "Piano Melody" "Pno"
\\staff {score}
\\instrument acoustic_grand_piano
C4.4 D4 E4 F4 | G4.4 A4 B4 C5 | B4.4 A4 G4 F4 | E4.2 C4.2 |
\\track "Drum Groove" "Drm"
\\instrument percussion
(bd hhc).8 hhc (sd hhc) hhc (bd hhc) hhc (sd hhc) hhc |
(bd hhc).8 hhc (sd hhc) hhc (bd hhc) hhc (sd hhc) hhc |
(bd hhc).8 hhc (sd hhc) hhc (bd hhc) hhc (sd hhc) hhc |
(bd cr).4 (sd hhc) (bd hhc) (sd hhc) |
`.trim();

  return {
    id: `starter-${now}`,
    title: 'Multi-Instrument Starter Etude',
    artist: 'Music Practice',
    instrument: 'GUITAR',
    instruments: ['GUITAR', 'PIANO', 'DRUMS'],
    trackCount: 3,
    bpm: 96,
    fileFormat: 'ATEX',
    isFavorite: true,
    importedAtEpochMs: now,
    lastPracticedAtEpochMs: null,
    fileBytes: null,
    alphaTex,
  };
}
