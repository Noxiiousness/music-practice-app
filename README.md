# MADDS

**M**usic **A**nywhere — **D**aily **D**rills & **S**ongs. An offline-first multi-instrument music practice Progressive Web App (PWA) for **Guitar**, **Bass**, **Ukulele**, **Violin**, **Mandolin**, **Harmonica**, **Vocals**, **Piano**, and **Drums**, built with React, TypeScript, Vite, and [alphaTab](https://alphatab.net/). *Built for Maddisyn.*

> **Live App:** [https://noxiiousness.github.io/music-practice-app/](https://noxiiousness.github.io/music-practice-app/)  
> Open this link on your phone or tablet once, add it to your Home Screen, and use it 100% offline. No computer, Git, or app store needed.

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
- **In-App Tutorials**: Includes a skippable 4-slide first-run Welcome Tour (pick your starting instrument and optionally load the 3-track starter etude) plus a **`?`** Help guide button on every screen (replayable anytime from Settings).
- **Offline-First Caching**: `vite-plugin-pwa` (Workbox `autoUpdate`) precaches app bundles, Bravura music fonts, SoundFonts, and alphaTab workers. Built with `base: './'` for root or subpath hosting (e.g., GitHub Pages).

## Tech Stack

- **UI**: React 19, TypeScript, `lucide-react`
- **Build & PWA**: Vite 6, `vite-plugin-pwa`
- **Notation & Synth**: `@coderline/alphatab`, `@coderline/alphatab-vite`
- **Storage**: IndexedDB via `idb`, `localStorage` for preferences
- **Testing**: Vitest

## Install on Mobile & Run Offline

If you just want to use the app on your phone or tablet, you do **not** need Git, Node.js, or a computer. Just visit the live web link once and save it to your Home Screen.

### iPhone / iPad (Safari — Add to Home Screen)

1. Open [https://noxiiousness.github.io/music-practice-app/](https://noxiiousness.github.io/music-practice-app/) in **Safari**.
2. Wait about **5 seconds** on the page while connected to Wi-Fi or mobile data so your phone quietly downloads the app, sheet-music fonts, and SoundFont audio for offline use.
3. Tap the **Share** button (the square with an upward arrow).
4. Scroll down and tap **Add to Home Screen**.
5. Tap **Add** in the top-right corner.
6. Open **MADDS** from the new icon on your Home Screen—it launches full-screen like a normal app.

### Android (Chrome — Install App / Home Screen Shortcut)

1. Open [https://noxiiousness.github.io/music-practice-app/](https://noxiiousness.github.io/music-practice-app/) in **Chrome** (Edge and Brave also work).
2. Wait about **5 seconds** on the page while online so offline assets finish downloading.
3. If an **Install app** banner pops up, tap **Install**. Otherwise, tap the **⋮** menu (top-right) → **Install app** (or **Add to Home screen**) → **Install**.
4. Open **MADDS** from your Home Screen shortcut or app drawer—it launches full-screen with no browser bars.

### Running Offline

1. **One-time online load**: Opening the link once for ~5 seconds lets the app save its code, **Bravura** notation fonts, **SoundFonts**, and **alphaTab** workers directly on your device.
2. **Add your own songs**: Any `.gp`, `.gp3`–`.gp5`, `.gpx`, `.musicxml`, `.mxl`, or `.mid` files you import—along with your practice history, weak-spot stats, achievements, and settings—stay saved locally on your phone (or load the built-in 3-track starter etude).
3. **Use it anywhere**: Turn on **Airplane Mode** or disconnect Wi-Fi/cellular and tap your Home Screen icon. Your Library, sheet music/tabs, offline playback, visualizers, mic/MIDI modes, and Learn drills all work with zero internet.
   - *Tip:* On iPhone/iPad, don't clear Safari website data for this site or it will remove your cached offline copy and saved scores.
4. **Automatic updates**: Whenever you open the app with an internet connection later, it quietly downloads updates in the background.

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

### Deploying to GitHub Pages

This repo includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) to automatically test, build, and publish the PWA to GitHub Pages on every push to `main`:

1. On GitHub, open your repository's **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or trigger **Deploy to GitHub Pages** manually from the **Actions** tab). Your live HTTPS app will publish to `https://noxiiousness.github.io/music-practice-app/`.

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
