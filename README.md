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

## Install on Mobile & Run Offline

> **Prerequisite (HTTPS):** iOS and Android require the app to be served over **HTTPS** (for example, via GitHub Pages—supported out of the box with `base: './'`) for Home Screen installation, offline Service Worker caching, and microphone access.

### iOS / iPadOS (Safari — Add to Home Screen)

1. Open the app's **HTTPS** URL in **Safari** (Home Screen PWA installation on iOS/iPadOS works best from Safari).
2. Wait a few seconds for the page to finish loading so the Service Worker can cache the app, fonts, and SoundFont for offline use.
3. Tap the **Share** button (square with an arrow pointing up).
4. Scroll down and tap **Add to Home Screen**.
5. (Optional) Edit the shortcut name, then tap **Add** in the top-right corner.
6. Launch **Music Practice** from the new Home Screen icon—it opens full-screen like a native app.

### Android (Chrome — Install App / Home Screen Shortcut)

1. Open the app's **HTTPS** URL in **Chrome** (Edge and Brave also support installation).
2. Wait a few seconds for the page to finish loading so offline assets are cached.
3. If an **Install app** prompt or banner appears, tap **Install**. Otherwise, tap the **⋮** menu (top-right) and choose **Install app** or **Add to Home screen**, then confirm **Install**.
4. Launch **Music Practice** from your Home Screen shortcut or app drawer—it opens full-screen without browser bars.

### Running Offline

1. **One-time online setup**: Open the app once while connected to Wi-Fi or mobile data and wait a few seconds for the initial load to complete. The Workbox Service Worker automatically precaches the app bundle, **Bravura** notation fonts, **SoundFonts**, and **alphaTab** workers.
2. **Import your scores while handy**: Any `.gp`, `.gp3`–`.gp5`, `.gpx`, `.musicxml`, `.mxl`, or `.mid` files you import—along with your practice history, weak-spot stats, achievements, and settings—are stored locally on your device in **IndexedDB** / `localStorage`.
3. **Go offline**: Turn on Airplane Mode or disconnect Wi-Fi/cellular and open **Music Practice** from your Home Screen shortcut. Library browsing, sheet music/tab rendering, offline SoundFont playback, visualizers, mic/MIDI practice modes, and Learn drills all work without an internet connection.
   - *Tip:* On iOS/iPadOS, keep your browser data for the site intact so cached assets and IndexedDB scores aren't cleared.
4. **Automatic updates**: When you open the app again with an internet connection, the Service Worker checks for updates in the background (`autoUpdate`) and caches the latest version automatically.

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
