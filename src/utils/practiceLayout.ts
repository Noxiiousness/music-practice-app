import type { TrackCategory } from '../music/playAlongModels';
import type { PracticeLayoutMode, ScrollingLayout } from '../storage/db';

export type StaveProfileKey = 'SCORE_TAB' | 'SCORE' | 'TAB';
export type ResolvedTheme = 'dark' | 'light';

export interface AlphaTabResourceColors {
  mainGlyphColor: string;
  secondaryGlyphColor: string;
  staffLineColor: string;
  barSeparatorColor: string;
  barNumberColor: string;
  scoreInfoColor: string;
}

export function getAlphaTabThemeResources(
  resolvedTheme: ResolvedTheme,
  isHybridTransparent: boolean,
  highContrastStaff: boolean
): AlphaTabResourceColors {
  if (isHybridTransparent) {
    if (resolvedTheme === 'dark') {
      return {
        mainGlyphColor: highContrastStaff ? '#F8FAFC' : '#E2E8F0',
        secondaryGlyphColor: 'rgba(203, 213, 225, 0.58)',
        staffLineColor: highContrastStaff ? 'rgba(148, 163, 184, 0.62)' : 'rgba(148, 163, 184, 0.45)',
        barSeparatorColor: 'rgba(203, 213, 225, 0.72)',
        barNumberColor: '#60A5FA',
        scoreInfoColor: '#E2E8F0',
      };
    }
    return {
      mainGlyphColor: highContrastStaff ? '#0F172A' : '#1E293B',
      secondaryGlyphColor: 'rgba(30, 41, 59, 0.5)',
      staffLineColor: highContrastStaff ? 'rgba(71, 85, 105, 0.58)' : 'rgba(71, 85, 105, 0.45)',
      barSeparatorColor: 'rgba(30, 41, 59, 0.72)',
      barNumberColor: '#1D4ED8',
      scoreInfoColor: '#0F172A',
    };
  }

  return {
    mainGlyphColor: highContrastStaff ? '#0F172A' : '#1E293B',
    secondaryGlyphColor: 'rgba(15, 23, 42, 0.45)',
    staffLineColor: highContrastStaff ? 'rgba(71, 85, 105, 0.55)' : 'rgba(100, 116, 139, 0.45)',
    barSeparatorColor: '#1E293B',
    barNumberColor: '#B91C1C',
    scoreInfoColor: '#0F172A',
  };
}

export interface ResolvedPracticeNotation {
  isNotationVisible: boolean;
  staveProfile: StaveProfileKey;
  layoutMode: ScrollingLayout;
  compactStrip: boolean;
  scale: number;
}

export function resolvePracticeNotationConfig(params: {
  showSheetMusic: boolean;
  showTablature: boolean;
  practiceLayoutMode: PracticeLayoutMode;
  scrollingLayout: ScrollingLayout;
  activeCategory: TrackCategory;
}): ResolvedPracticeNotation {
  const {
    showSheetMusic,
    showTablature,
    practiceLayoutMode,
    scrollingLayout,
    activeCategory,
  } = params;

  const isHybrid = practiceLayoutMode === 'HYBRID';

  if (!showSheetMusic && !showTablature) {
    return {
      isNotationVisible: false,
      staveProfile: 'SCORE_TAB',
      layoutMode: isHybrid ? 'HORIZONTAL' : scrollingLayout,
      compactStrip: isHybrid,
      scale: 1.0,
    };
  }

  let staveProfile: StaveProfileKey;
  if (activeCategory === 'DRUMS') {
    staveProfile = 'SCORE';
  } else if (activeCategory === 'VIOLIN' && isHybrid && showSheetMusic) {
    // Keep Treble Clef standard notation crisp above the 3D violin fingerboard
    // while the floating E-A-D-G tab strip overlays the neck when Easy Tab is on.
    staveProfile = 'SCORE';
  } else if (showSheetMusic && showTablature) {
    staveProfile = 'SCORE_TAB';
  } else if (showSheetMusic) {
    staveProfile = 'SCORE';
  } else {
    staveProfile = 'TAB';
  }

  if (isHybrid) {
    return {
      isNotationVisible: true,
      staveProfile,
      layoutMode: 'HORIZONTAL',
      compactStrip: true,
      scale: staveProfile === 'SCORE_TAB' ? 0.82 : 0.88,
    };
  }

  return {
    isNotationVisible: true,
    staveProfile,
    layoutMode: scrollingLayout,
    compactStrip: false,
    scale: 1.0,
  };
}
