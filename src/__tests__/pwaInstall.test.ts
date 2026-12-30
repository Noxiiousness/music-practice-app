import { describe, expect, it } from 'vitest';
import {
  isInAppBrowser,
  isIosDevice,
  shouldAutoShowInstallPrompt,
} from '../utils/pwaInstall';

describe('pwaInstall helpers', () => {
  it('detects iPhone, iPad, and iPadOS desktop-mode Safari correctly', () => {
    expect(
      isIosDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
        'iPhone',
        5
      )
    ).toBe(true);
    expect(
      isIosDevice(
        'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
        'iPad',
        5
      )
    ).toBe(true);
    expect(
      isIosDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        'MacIntel',
        5
      )
    ).toBe(true);
    // Desktop macOS has 0 touch points
    expect(
      isIosDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        'MacIntel',
        0
      )
    ).toBe(false);
    // Android Chrome
    expect(
      isIosDevice(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0',
        'Linux armv81',
        5
      )
    ).toBe(false);
  });

  it('detects group-chat and social in-app browsers', () => {
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) WhatsApp/2.24.5')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 [FBAN/MessengerForiOS;FBAV/440.0]')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 Instagram 320.0.0.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36')).toBe(true);
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1'
      )
    ).toBe(false);
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36'
      )
    ).toBe(false);
  });

  it('auto-shows only when not standalone, not dismissed, and onboarding is closed', () => {
    expect(
      shouldAutoShowInstallPrompt({
        isStandalone: false,
        isDismissedPermanently: false,
        isDismissedForSession: false,
        isOnboardingOpen: false,
      })
    ).toBe(true);

    expect(
      shouldAutoShowInstallPrompt({
        isStandalone: true,
        isDismissedPermanently: false,
        isDismissedForSession: false,
        isOnboardingOpen: false,
      })
    ).toBe(false);

    expect(
      shouldAutoShowInstallPrompt({
        isStandalone: false,
        isDismissedPermanently: true,
        isDismissedForSession: false,
        isOnboardingOpen: false,
      })
    ).toBe(false);

    expect(
      shouldAutoShowInstallPrompt({
        isStandalone: false,
        isDismissedPermanently: false,
        isDismissedForSession: true,
        isOnboardingOpen: false,
      })
    ).toBe(false);

    expect(
      shouldAutoShowInstallPrompt({
        isStandalone: false,
        isDismissedPermanently: false,
        isDismissedForSession: false,
        isOnboardingOpen: true,
      })
    ).toBe(false);
  });
});
