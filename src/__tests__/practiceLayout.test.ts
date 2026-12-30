import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../storage/db';
import { getAlphaTabThemeResources, resolvePracticeNotationConfig } from '../utils/practiceLayout';

describe('practiceLayout', () => {
  it('defaults to Standard layout with both Sheet and Easy Tab enabled', () => {
    expect(DEFAULT_SETTINGS.practiceLayoutMode).toBe('STANDARD');
    expect(DEFAULT_SETTINGS.showSheetMusic).toBe(true);
    expect(DEFAULT_SETTINGS.showTablature).toBe(true);
    expect(DEFAULT_SETTINGS.fretboardZoom).toBe(1.0);
  });

  it('computes theme-aware alphaTab RenderingResources colors', () => {
    const darkHybrid = getAlphaTabThemeResources('dark', true, true);
    expect(darkHybrid.mainGlyphColor).toBe('#F8FAFC');
    expect(darkHybrid.barNumberColor).toBe('#60A5FA');

    const lightHybrid = getAlphaTabThemeResources('light', true, true);
    expect(lightHybrid.mainGlyphColor).toBe('#0F172A');
    expect(lightHybrid.barNumberColor).toBe('#1D4ED8');

    const standard = getAlphaTabThemeResources('dark', false, true);
    expect(standard.mainGlyphColor).toBe('#0F172A');
    expect(standard.barNumberColor).toBe('#B91C1C');
  });

  it('resolves independent Sheet and Easy Tab toggles in Standard mode', () => {
    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: true,
        showTablature: true,
        practiceLayoutMode: 'STANDARD',
        scrollingLayout: 'PAGE',
        activeCategory: 'GUITAR',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'SCORE_TAB',
      layoutMode: 'PAGE',
      compactStrip: false,
      scale: 1.0,
    });

    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: true,
        showTablature: false,
        practiceLayoutMode: 'STANDARD',
        scrollingLayout: 'HORIZONTAL',
        activeCategory: 'GUITAR',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'SCORE',
      layoutMode: 'HORIZONTAL',
      compactStrip: false,
      scale: 1.0,
    });

    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: false,
        showTablature: true,
        practiceLayoutMode: 'STANDARD',
        scrollingLayout: 'PAGE',
        activeCategory: 'BASS',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'TAB',
      layoutMode: 'PAGE',
      compactStrip: false,
      scale: 1.0,
    });

    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: false,
        showTablature: false,
        practiceLayoutMode: 'STANDARD',
        scrollingLayout: 'PAGE',
        activeCategory: 'GUITAR',
      }).isNotationVisible
    ).toBe(false);
  });

  it('keeps drums on Score stave whenever notation is visible', () => {
    const res = resolvePracticeNotationConfig({
      showSheetMusic: false,
      showTablature: true,
      practiceLayoutMode: 'STANDARD',
      scrollingLayout: 'PAGE',
      activeCategory: 'DRUMS',
    });
    expect(res.isNotationVisible).toBe(true);
    expect(res.staveProfile).toBe('SCORE');

    const hidden = resolvePracticeNotationConfig({
      showSheetMusic: false,
      showTablature: false,
      practiceLayoutMode: 'HYBRID',
      scrollingLayout: 'PAGE',
      activeCategory: 'DRUMS',
    });
    expect(hidden.isNotationVisible).toBe(false);
  });

  it('forces Horizontal compact strip in Hybrid mode', () => {
    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: false,
        showTablature: true,
        practiceLayoutMode: 'HYBRID',
        scrollingLayout: 'PAGE',
        activeCategory: 'GUITAR',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'TAB',
      layoutMode: 'HORIZONTAL',
      compactStrip: true,
      scale: 0.88,
    });

    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: true,
        showTablature: true,
        practiceLayoutMode: 'HYBRID',
        scrollingLayout: 'PAGE',
        activeCategory: 'GUITAR',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'SCORE_TAB',
      layoutMode: 'HORIZONTAL',
      compactStrip: true,
      scale: 0.82,
    });

    expect(
      resolvePracticeNotationConfig({
        showSheetMusic: true,
        showTablature: false,
        practiceLayoutMode: 'HYBRID',
        scrollingLayout: 'PAGE',
        activeCategory: 'PIANO',
      })
    ).toEqual({
      isNotationVisible: true,
      staveProfile: 'SCORE',
      layoutMode: 'HORIZONTAL',
      compactStrip: true,
      scale: 0.88,
    });
  });
});
