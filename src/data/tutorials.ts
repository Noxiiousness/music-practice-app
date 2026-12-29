export type TutorialScreenId = 'library' | 'practice' | 'learn' | 'settings';

export type TutorialIconName =
  | 'music'
  | 'library'
  | 'sliders'
  | 'mic'
  | 'sparkles'
  | 'target'
  | 'help'
  | 'wifi';

export interface WelcomeHighlight {
  icon: TutorialIconName;
  title: string;
  description: string;
}

export interface WelcomeSlide {
  id: string;
  title: string;
  subtitle: string;
  highlights: WelcomeHighlight[];
  tip?: string;
}

export interface ScreenGuideSection {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  tip?: string;
}

export interface ScreenGuide {
  screenId: TutorialScreenId;
  tabLabel: string;
  title: string;
  subtitle: string;
  sections: ScreenGuideSection[];
}

export const TUTORIAL_SCREEN_ORDER: TutorialScreenId[] = [
  'library',
  'practice',
  'learn',
  'settings',
];

export const WELCOME_SLIDES: WelcomeSlide[] = [
  {
    id: 'welcome',
    title: 'Welcome to Music Practice',
    subtitle: 'Your offline-first studio for Guitar, Piano, and Drums.',
    highlights: [
      {
        icon: 'music',
        title: 'Pick your starting instrument',
        description: 'Choose below to tailor default views and visualizers. You can switch anytime.',
      },
      {
        icon: 'wifi',
        title: 'Works completely offline',
        description: 'Scores, playback SoundFonts, progress, and settings stay right on your device.',
      },
    ],
  },
  {
    id: 'library-practice',
    title: 'Import Scores & Visual Play-Along',
    subtitle: 'Practice real songs with synced notation and animated instrument views.',
    highlights: [
      {
        icon: 'library',
        title: 'Bring your own tabs & sheets',
        description: 'Import .gp, .gp3–.gp5, .gpx, .musicxml, .mxl, or .mid files—or load the 3-track starter etude.',
      },
      {
        icon: 'sliders',
        title: 'Slow down & isolate tracks',
        description: 'Adjust tempo from 0.1x to 1.5x, toggle Mute/Solo/Volume per track, and switch Sheet, Tab, or Drum notation.',
      },
      {
        icon: 'target',
        title: 'Synced 60fps visualizers',
        description: 'Follow the Ghost Hand fretboard, split-hand Piano keyboard, or Drum Rhythm Highway—with Focus Mode for max space.',
      },
    ],
    tip: 'Tap Sheet Music or the visualizer pill above each panel to collapse or expand sections independently.',
  },
  {
    id: 'live-input',
    title: 'Play Live with Mic or USB-MIDI',
    subtitle: 'Turn passive playback into real-time feedback.',
    highlights: [
      {
        icon: 'mic',
        title: 'Mic pitch & drum detection',
        description: 'Enable the Mic button to track notes, chords, or drum hits—or connect a USB-MIDI keyboard on supported browsers.',
      },
      {
        icon: 'target',
        title: 'Wait, Arcade & A-B Loop modes',
        description: 'Step note-by-note in Wait Mode, score accuracy with a bar-by-bar heatmap in Arcade Mode, or auto speed-up loops.',
      },
      {
        icon: 'music',
        title: 'Count-In & Chromatic Tuner',
        description: 'Use the 4-beat Count-In before playback and open the waveform tuner icon anytime to check tuning.',
      },
    ],
    tip: 'On iPad/Safari, tap the audio unlock banner once if prompted to enable microphone listening.',
  },
  {
    id: 'learn-help',
    title: 'Build Skills Daily & Get Help Anytime',
    subtitle: 'Short daily sessions keep sight-reading, ear, and rhythm sharp.',
    highlights: [
      {
        icon: 'sparkles',
        title: 'Daily 5-Minute Warm-Up',
        description: 'Combines a root-note drone, weak-spot sight-reading drill, and a Boss Bar loop from your lowest-accuracy bar.',
      },
      {
        icon: 'target',
        title: 'Learn, Test, Challenge & Achievements',
        description: 'Read instant "Why You Missed It" explainers, pass 90% checkpoints, and push streaks with Blitz and Survival.',
      },
      {
        icon: 'help',
        title: 'Per-screen ? Help buttons',
        description: 'Tap the ? icon in the top bar of Library, Practice, Learn, or Settings anytime—or replay this tour from Settings.',
      },
    ],
    tip: 'Everything you unlock and import is saved automatically in local storage and IndexedDB.',
  },
];

export const SCREEN_GUIDES: Record<TutorialScreenId, ScreenGuide> = {
  library: {
    screenId: 'library',
    tabLabel: 'Library',
    title: 'Library Guide',
    subtitle: 'Import, organize, and revisit your offline score collection.',
    sections: [
      {
        id: 'library-import',
        title: 'Importing & Managing Scores',
        summary: 'All scores are parsed in the browser and saved locally for offline practice.',
        steps: [
          'Tap Import to pick .gp, .gp3–.gp5, .gpx, .musicxml, .mxl, or .mid files from your device.',
          'On desktop/tablet, you can also drag and drop score files directly onto the Library screen.',
          'Tap Sample anytime to add the built-in 3-track starter etude (Guitar, Piano, Drums).',
          'Tap any score card to open it straight in Practice.',
        ],
      },
      {
        id: 'library-filter',
        title: 'Search, Filters & Favorites',
        summary: 'Quickly find pieces as your library grows.',
        steps: [
          'Use the search box to filter by song title or artist.',
          'Tap All, Favorites, Guitar, Piano, or Drums chips to narrow the list.',
          'Tap the star icon to favorite a score, or the trash icon to remove it.',
        ],
      },
      {
        id: 'library-history',
        title: 'Practice History',
        summary: 'Track every logged practice session and Arcade accuracy run.',
        steps: [
          'Tap the clock/history icon in the top-right header to open Practice History.',
          'Review dates (dd-mm-yyyy), target BPM, instrument, and duration for each session.',
          'Use Clear inside the sheet if you want a fresh log.',
        ],
      },
    ],
  },
  practice: {
    screenId: 'practice',
    tabLabel: 'Practice',
    title: 'Practice Guide',
    subtitle: 'Master playback, visualizers, live mic/MIDI feedback, and Focus Mode.',
    sections: [
      {
        id: 'practice-playback',
        title: 'Playback, Tracks & Notation',
        summary: 'Keep the sheet music large and move secondary controls into sheets.',
        steps: [
          'Use Play/Pause, Stop, and Loop in the bottom transport bar; tap Log to save your session.',
          'Tap the Track chip in the top bar to switch tracks or adjust Mute (M), Solo (S), and Volume.',
          'Tap the sliders icon to open Practice Controls for speed (0.1x–1.5x), notation (Sheet+Tab, Sheet, Tab, Drums), and visual options.',
          'Tap Sheet Music or the visualizer pill to collapse/expand either panel—your layout is remembered.',
          'Tap the expand icon for Focus Mode, hiding chrome down to a floating Play/Exit pill.',
        ],
      },
      {
        id: 'practice-visualizers',
        title: 'Play-Along Visualizers',
        summary: 'Real-time 60fps visuals stay synced to the active track cursor.',
        steps: [
          'Guitar & Bass: View the angled perspective or flat neck with color-coded finger dots, spring camera pan, and the Ghost Hand overlay.',
          'Piano: Pick 25, 49, 61, or 88 keys and use Split Hand (Both / Left Only / Right Only) in Practice Controls.',
          'Drums: Follow the scrolling Drum Highway lanes and toggle individual lanes on or off.',
        ],
        tip: 'Rotate to landscape on a phone or tablet to expand notation and show Drums side-by-side.',
      },
      {
        id: 'practice-modes',
        title: 'Practice Modes (Wait, Arcade & A-B Loop)',
        summary: 'Switch modes inside the sliders (Controls) sheet.',
        steps: [
          'Wait Mode: Playback pauses at each beat until you match the pitch—use Skip if stuck, or tune sustain duration.',
          'Arcade Mode: Steady-clock scoring (Perfect / Good / Miss) with combo streaks and a saved bar-by-bar problem heatmap.',
          'A-B Loop: Select A-B Loop mode, then tap two bars on the sheet music to loop that section and enable optional auto speed-up (+5% or custom step at 95%+ accuracy).',
        ],
      },
      {
        id: 'practice-audio',
        title: 'Live Audio, USB-MIDI & Tuner',
        summary: 'Get real-time note feedback with minimal setup.',
        steps: [
          'Tap the Mic button in the bottom bar to start pitch detection (Guitar/Piano) or 3-band drum onset detection.',
          'Plug in a USB-MIDI keyboard on supported browsers (Chrome/Desktop/Android) for instant polyphonic input.',
          'Tap the waveform icon in the top bar anytime to open the Chromatic Tuner.',
        ],
        tip: 'On iPad/Safari, tap the audio unlock banner if it appears so the microphone AudioContext can resume.',
      },
    ],
  },
  learn: {
    screenId: 'learn',
    tabLabel: 'Learn',
    title: 'Learn Guide',
    subtitle: 'Build sight-reading, ear training, and rhythm fluency in short sessions.',
    sections: [
      {
        id: 'learn-daily',
        title: 'Daily Goal, Streaks & 5-Min Warm-Up',
        summary: 'Consistency beats cramming—a few minutes a day keeps skills sharp.',
        steps: [
          'Tap the Daily Goal ring at the top to cycle your target between 10, 15, and 20 minutes.',
          'Keep your streak growing daily; you earn 1 Streak Freeze every 7-day milestone.',
          'Tap Daily 5-Minute Warm-Up for a guided session: 1 min Root Drone/Tune-Up, 2 min Weak Spots, and 2 min Boss Bar loop.',
        ],
      },
      {
        id: 'learn-pillars',
        title: 'The 4 Pillars',
        summary: 'Choose guided practice, graded checkpoints, timed challenges, or milestones.',
        steps: [
          'Learn: Untimed drills across Treble/Bass Clef, Rhythms, Key Signatures, Symbols, Ear Training, and Note-to-Instrument (with instant "Why You Missed It" explainers and Hear It synth audio).',
          'Test: 20-question checkpoints with no hints—score 90%+ to pass and earn bonus XP.',
          'Challenge: Push speed in 60-Second Blitz, protect 3 hearts in Survival Mode, or launch your lowest-accuracy Boss Bar in Practice.',
          'Achievements: Filter All, Milestones, or Skill badges to track progress and unlock dates (dd-mm-yyyy).',
        ],
      },
      {
        id: 'learn-tools',
        title: 'Weak Spots & Quick Metronome/Drone',
        summary: 'Focus automatically on what needs the most work.',
        steps: [
          'Inside Learn, launch the Spaced-Repetition Weak-Spots Drill to prioritize missed items while mastered notes (5+ streak) fade down.',
          'Tap the timer icon in the Learn header anytime to open the Quick Metronome & Root Note Drone.',
        ],
      },
    ],
  },
  settings: {
    screenId: 'settings',
    tabLabel: 'Settings',
    title: 'Settings Guide',
    subtitle: 'Customize visuals, calibrate audio input, and manage offline preferences.',
    sections: [
      {
        id: 'settings-visuals',
        title: 'Appearance & Visuals',
        summary: 'Tailor contrast and visual cues for any music stand or screen size.',
        steps: [
          'Switch Theme (System / Light / Dark), pick an Accent Color preset, and toggle High-Contrast Staff Mode.',
          'Keep Screen Awake prevents your device from dimming while practicing.',
          'Customize Sheet/Tab defaults, Guitar Ghost Hand & finger numbers, Piano key count/labels, and Page vs. Horizontal scrolling.',
        ],
      },
      {
        id: 'settings-audio',
        title: 'Audio Calibration & Input',
        summary: 'Dial in mic accuracy so room noise or pick scrapes do not trigger false notes.',
        steps: [
          'Choose Phone / Device Mic or USB-MIDI (USB-MIDI is disabled automatically on unsupported browsers like iPadOS Safari).',
          'Raise the Mic Noise Gate slightly if background noise triggers notes; lower it for quieter instruments.',
          'Adjust the Pick-Attack Ignore Window (0–40 ms) to skip noisy string attack transients.',
          'Balance Metronome Click and Backing Track volumes and toggle the 4-Beat Count-In.',
        ],
      },
      {
        id: 'settings-offline',
        title: 'Offline Use & Tutorials',
        summary: 'Everything persists locally—and help is always one tap away.',
        steps: [
          'Once loaded over HTTPS, the offline PWA caches fonts, SoundFonts, and workers so you can practice in Airplane Mode.',
          'Use Reset Settings to restore defaults without deleting your imported scores.',
          'Use Replay Welcome Tour or Browse Screen Guides below anytime you want a refresher.',
        ],
      },
    ],
  },
};

export function getScreenGuide(screenId: TutorialScreenId): ScreenGuide {
  return SCREEN_GUIDES[screenId] ?? SCREEN_GUIDES.practice;
}

export function clampSlideIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, index));
}
