import {
  AlertCircle,
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { BeforeInstallPromptEvent } from '../utils/pwaInstall';

interface InstallAppPromptProps {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isIos: boolean;
  isInAppWebView: boolean;
  isStandalone: boolean;
  hasActiveChallenge: boolean;
  isManualOpen: boolean;
  onPromptInstall: () => Promise<void>;
  onDismissSession: () => void;
  onDismissForever: () => void;
}

export function InstallAppPrompt({
  deferredPrompt,
  isIos,
  isInAppWebView,
  isStandalone,
  hasActiveChallenge,
  isManualOpen,
  onPromptInstall,
  onDismissSession,
  onDismissForever,
}: InstallAppPromptProps) {
  const cardBody = (
    <>
      <div className="install-prompt-header">
        <div className="install-prompt-icon" aria-hidden="true">
          <Smartphone size={18} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3 className="install-prompt-title">Install MADDS for Offline Practice</h3>
          <p className="install-prompt-subtitle">
            Save MADDS to your Home Screen for fullscreen practice, offline access, and faster mic loading.
          </p>
        </div>
        <button
          className="icon-btn"
          aria-label="Close install prompt"
          onClick={onDismissSession}
        >
          <X size={18} />
        </button>
      </div>

      {isStandalone ? (
        <div className="install-installed-badge">
          <CheckCircle2 size={16} />
          Already installed as an app ✓
        </div>
      ) : (
        <>
          {isInAppWebView && (
            <div className="install-inapp-tip">
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>Tip: Open in Safari or Chrome first so you can install it properly.</span>
            </div>
          )}

          {deferredPrompt ? (
            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => void onPromptInstall()}
            >
              <Download size={16} />
              Install App
            </button>
          ) : isIos ? (
            <div className="install-steps-list">
              <div className="install-step-item">
                <span className="install-step-icon" aria-hidden="true">
                  <Share size={15} />
                </span>
                <span>
                  1. Tap the <strong>Share</strong> button (<strong>↑</strong> icon in Safari&apos;s toolbar).
                </span>
              </div>
              <div className="install-step-item">
                <span className="install-step-icon" aria-hidden="true">
                  <PlusSquare size={15} />
                </span>
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </div>
              <div className="install-step-item">
                <span className="install-step-icon" aria-hidden="true">
                  <CheckCircle2 size={15} />
                </span>
                <span>
                  3. Tap <strong>Add</strong> in the top-right corner.
                </span>
              </div>
            </div>
          ) : (
            <div className="install-steps-list">
              <div className="install-step-item">
                <span className="install-step-icon" aria-hidden="true">
                  <MoreVertical size={15} />
                </span>
                <span>
                  1. Open your browser menu (<strong>⋮</strong> or <strong>⋯</strong>).
                </span>
              </div>
              <div className="install-step-item">
                <span className="install-step-icon" aria-hidden="true">
                  <Download size={15} />
                </span>
                <span>
                  2. Select <strong>Install App</strong> or <strong>Add to Home Screen</strong> (or open in Chrome / Edge / Safari).
                </span>
              </div>
            </div>
          )}
        </>
      )}

      <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
        Music Anywhere — Daily Drills &amp; Songs • Built for Maddisyn
      </div>

      <div className="install-prompt-actions">
        {isManualOpen ? (
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={onDismissSession}>
            Got it
          </button>
        ) : (
          <>
            <button className="btn btn-tonal" style={{ flex: 1 }} onClick={onDismissSession}>
              {hasActiveChallenge && !deferredPrompt ? 'Got it' : 'Not now'}
            </button>
            <button className="btn btn-outline" style={{ flex: 1 }} onClick={onDismissForever}>
              Don&apos;t show again
            </button>
          </>
        )}
      </div>
    </>
  );

  if (isManualOpen) {
    return (
      <div className="modal-backdrop" onClick={onDismissSession}>
        <div
          className="modal-sheet"
          style={{ gap: 12 }}
          onClick={(e) => e.stopPropagation()}
        >
          {cardBody}
        </div>
      </div>
    );
  }

  return (
    <aside
      className="install-prompt-sheet"
      role="dialog"
      aria-label="Install MADDS for Offline Practice"
    >
      {cardBody}
    </aside>
  );
}
