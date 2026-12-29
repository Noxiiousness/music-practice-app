import { HelpCircle, RotateCcw, X } from 'lucide-react';
import { useEffect } from 'react';
import {
  getScreenGuide,
  SCREEN_GUIDES,
  TUTORIAL_SCREEN_ORDER,
  type TutorialScreenId,
} from '../data/tutorials';

interface ScreenGuideModalProps {
  screenId: TutorialScreenId;
  onSelectScreen: (id: TutorialScreenId) => void;
  onReplayWelcome: () => void;
  onClose: () => void;
}

export function ScreenGuideModal({
  screenId,
  onSelectScreen,
  onReplayWelcome,
  onClose,
}: ScreenGuideModalProps) {
  const guide = getScreenGuide(screenId);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-guide-title"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header" style={{ alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <HelpCircle size={20} color="var(--primary)" />
              <h2 id="screen-guide-title" style={{ fontSize: 20 }}>
                {guide.title}
              </h2>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              {guide.subtitle}
            </p>
          </div>
          <button className="icon-btn" aria-label="Close guide" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="chip-row" aria-label="Switch screen guide">
          {TUTORIAL_SCREEN_ORDER.map((id) => (
            <button
              key={id}
              className={`chip ${screenId === id ? 'active' : ''}`}
              onClick={() => onSelectScreen(id)}
            >
              {SCREEN_GUIDES[id].tabLabel}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {guide.sections.map((section) => (
            <section
              key={section.id}
              className="card"
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div>
                <h3 style={{ fontSize: 15, color: 'var(--primary)' }}>{section.title}</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {section.summary}
                </p>
              </div>
              <ol className="tutorial-step-list">
                {section.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {section.tip && <div className="tutorial-tip">{section.tip}</div>}
            </section>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-outline" onClick={onReplayWelcome}>
            <RotateCcw size={15} />
            Replay Welcome Tour
          </button>
          <button className="btn btn-primary" onClick={onClose}>
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
