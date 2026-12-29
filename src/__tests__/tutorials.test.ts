import { describe, expect, it } from 'vitest';
import {
  clampSlideIndex,
  getScreenGuide,
  SCREEN_GUIDES,
  TUTORIAL_SCREEN_ORDER,
  WELCOME_SLIDES,
} from '../data/tutorials';
import { DEFAULT_SETTINGS } from '../storage/db';

describe('tutorials data and helpers', () => {
  it('has onboarding incomplete by default for new users', () => {
    expect(DEFAULT_SETTINGS.hasCompletedOnboarding).toBe(false);
  });

  it('defines a concise 4-slide welcome tour', () => {
    expect(WELCOME_SLIDES).toHaveLength(4);
    for (const slide of WELCOME_SLIDES) {
      expect(slide.id.length).toBeGreaterThan(0);
      expect(slide.title.length).toBeGreaterThan(0);
      expect(slide.highlights.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('defines complete screen guides for every top-level screen', () => {
    expect(TUTORIAL_SCREEN_ORDER).toEqual(['library', 'practice', 'learn', 'settings']);
    for (const screenId of TUTORIAL_SCREEN_ORDER) {
      const guide = getScreenGuide(screenId);
      expect(guide).toBe(SCREEN_GUIDES[screenId]);
      expect(guide.sections.length).toBeGreaterThanOrEqual(3);
      for (const section of guide.sections) {
        expect(section.steps.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('clamps slide indices within valid bounds', () => {
    expect(clampSlideIndex(-2, 4)).toBe(0);
    expect(clampSlideIndex(0, 4)).toBe(0);
    expect(clampSlideIndex(2, 4)).toBe(2);
    expect(clampSlideIndex(9, 4)).toBe(3);
    expect(clampSlideIndex(1, 0)).toBe(0);
  });
});
