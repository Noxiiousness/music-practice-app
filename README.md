# Music Practice

An offline-first multi-instrument music practice Progressive Web App (PWA) for **Guitar**, **Piano**, and **Drums**, built with React, TypeScript, Vite, and [alphaTab](https://alphatab.net/).

## Features

### Library
- Import and store `.gp`, `.gp3`, `.gp4`, `.gp5`, `.gpx`, `.musicxml`, `.mxl`, and `.mid` scores locally in **IndexedDB** (`idb`) so your library stays available offline.
- Includes built-in starter scores for immediate practice.

### Practice
- **alphaTab Notation & Offline Audio**: Built-in SoundFont playback with tempo control from `0.1x` to `1.5x`, multi-track selection, and per-track Mute / Solo / Volume controls.
- **Linked Notation Toggles**: Switch between Sheet + Tab, Sheet Only, Tab Only, and Drum Notation.
- **Decluttered Layout & Focus Mode**: Slim top header, collapsible notation/visualizer panels, a categorized Practice Controls modal sheet, and responsive landscape/iPad expansion.
- **60fps HTML5 `<canvas>` Visualizers**:
  - **Guitar / Bass Fretboard**: Angled perspective neck with smooth spring camera pan, lead-in anticipation rings, string vibration, double-stop bars, Ghost Hand overlay, and dynamic-programming auto-fingering when fingering metadata is absent.
  - **Piano Keyboard**: Auto-scrolling keyboard (`25`, `49`, `61`, or `88` keys) with distinct left/right-hand colors and a Split Hand toggle (`Both` / `Left Only` / `Right Only`).
  - **Drum Highway**: Scrolling rhythm lanes for Kick, Snare, Hi-Hat, Toms, and Crashes with hit feedback.

### Real-Time Audio, MIDI & Practice Modes
- **Microphone Input**: Web Audio pitch detection (`YIN`) with an RMS noise gate and pick-attack ignore window for Guitar/Piano, plus a 3-band FFT drum onset detector (`Low` / `Mid` / `High`).
- **Web MIDI Support**: Native USB-MIDI keyboard input on supported browsers (Chrome/Desktop/Android), gracefully hidden on iPadOS Safari.
- **Practice Modes**:
  - **Wait Mode**: Step-by-step note waiting with configurable sustain window and Skip Note control.
  - **Arcade / Tempo Mode**: Steady-clock scoring (`Perfect` / `Good` / `Miss`), combo tracking, hit-window strictness, and a saved bar-by-bar problem heatmap summary.
  - **A-B Loop & Auto Speed Trainer**: Loop any bar range with optional automatic tempo ramp-up at high accuracy.
- **Tools**: 4-beat Count-In (visual + click) and a built-in Chromatic Tuner modal.

### Learn
- **4-Pillar Hub**: **Learn** (guided drills with instant "Why You Missed It" explanations and synth playback), **Test** (graded 20-question checkpoints), **Challenge** (60-Second Blitz, Survival, and Boss Bar), and **Achievements** (milestones & skill badges).
- **Daily 5-Minute Warm-Up**: Guided tuner/drone, spaced-repetition weak-spot sight-reading, and active song loop.
- **Curriculum**: Treble Clef, Bass Clef, Rhythm & Rest Values, Key Signatures & Accidentals, Symbols & Dynamics, Ear Training, and Note-to-Instrument drills.
- **Spaced-Repetition Weak Spots**: Tracks per-item accuracy, streak, and response time in IndexedDB to prioritize weak notes and symbols.
- **Quick Metronome & Root Drone**: Built-in tap-tempo metronome and sustaining root-note drone.

### Settings & Offline PWA
- **Appearance**: Light / Dark / System theme, accent color presets, High-Contrast Staff mode, and tabular numeric typography (`Saira` / `Inter`).
- **Configurable Controls**: Notation/visualizer toggles, input source, mic sensitivity, pick-attack delay, count-in, metronome/backing volumes, hit window, wait sustain duration, default speed, and auto speed-up step.
- **Offline-First Caching**: `vite-plugin-pwa` (Workbox `autoUpdate`) precaches app bundles, Bravura music fonts, SoundFonts, and alphaTab workers. Built with `base: './'` for root or subpath hosting (e.g., GitHub Pages).

## Tech Stack

- **UI**: React 19, TypeScript, `lucide-react`
- **Build & PWA**: Vite 6, `vite-plugin-pwa`
- **Notation & Synth**: `@coderline/alphatab`, `@coderline/alphatab-vite`
- **Storage**: IndexedDB via `idb`, `localStorage` for preferences
- **Testing**: Vitest

## Getting Started

```bash
npm install
npm run dev
```

`@coderline/alphatab-vite` automatically copies the Bravura fonts and SoundFonts into `public/font/` and `public/soundfont/` during development and builds (these generated directories are gitignored).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run test` | Run Vitest unit tests |
| `npm run build` | Type-check (`tsc -b`) and build production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |

## Project Structure

```text
src/
├── __tests__/      # Vitest unit tests
├── components/     # alphaTab stage, modals, overlays, and canvas visualizers
├── data/           # Built-in starter scores
├── engine/         # Pitch/drum DSP, Web Audio/MIDI managers, Wait/Arcade/A-B engines
├── learn/          # Curriculum, spaced-repetition/streak/XP engines, Web Audio synth
├── music/          # Play-along extractors, auto-fingering solver, visualizer math
├── pages/          # Library, Practice, Learn, and Settings screens
├── storage/        # IndexedDB schema and persistence helpers
├── styles/         # Theme tokens and global CSS
└── utils/          # alphaTab asset path helpers and date formatting (dd-mm-yyyy)
```

## Browser Notes

- **HTTPS / `localhost`**: Required by browsers for Microphone access and Service Worker offline installation.
- **Web MIDI**: Works natively in Chromium-based browsers on desktop and Android; safely disabled/hidden in browsers without `navigator.requestMIDIAccess` (such as iPadOS Safari).
- **iOS / iPadOS Audio**: An unlock prompt activates the `AudioContext` after the first user tap so synth playback and mic input work reliably on Safari.
