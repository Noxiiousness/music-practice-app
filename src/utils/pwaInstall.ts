export const PWA_INSTALL_DISMISSED_KEY = 'pwa_install_dismissed';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches === true;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaMatch || iosStandalone;
}

export function isIosDevice(
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number
): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const plat = platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '');
  const touchPoints =
    maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS Safari reports desktop Macintosh UA with touch support
  if ((/Macintosh|MacIntel/i.test(ua) || /Mac/i.test(plat)) && touchPoints > 1) return true;
  return false;
}

export function isInAppBrowser(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Snapchat|TikTok|Twitter|MicroMessenger|;\s*wv\)/i.test(
    ua
  );
}

export function isInstallPromptDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PWA_INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setInstallPromptDismissed(dismissed: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (dismissed) localStorage.setItem(PWA_INSTALL_DISMISSED_KEY, '1');
    else localStorage.removeItem(PWA_INSTALL_DISMISSED_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export function shouldAutoShowInstallPrompt(opts: {
  isStandalone: boolean;
  isDismissedPermanently: boolean;
  isDismissedForSession: boolean;
  isOnboardingOpen: boolean;
}): boolean {
  return (
    !opts.isStandalone &&
    !opts.isDismissedPermanently &&
    !opts.isDismissedForSession &&
    !opts.isOnboardingOpen
  );
}
