import {
  HelpCircle,
  Library,
  Mic,
  Music2,
  SlidersHorizontal,
  Sparkles,
  Target,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { clampSlideIndex, WELCOME_SLIDES, type TutorialIconName } from '../data/tutorials';
import type { InstrumentType } from '../storage/db';

interface OnboardingModalProps {
  defaultInstrument: InstrumentType;
  hasExistingScores: boolean;
  onSelectInstrument: (inst: InstrumentType) => void;
  onComplete: (options: { loadStarterScore: boolean }) => void;
}

const INSTRUMENT_OPTIONS: Array<{ id: InstrumentType; label: string }> = [
  { id: 'GUITAR', label: 'Guitar' },
  { id: 'BASS', label: 'Bass' },
  { id: 'UKULELE', label: 'Ukulele' },
  { id: 'VIOLIN', label: 'Violin' },
  { id: 'MANDOLIN', label: 'Mandolin' },
  { id: 'HARMONICA', label: 'Harmonica' },
  { id: 'VOCALS', label: 'Vocals' },
  { id: 'PIANO', label: 'Piano' },
  { id: 'DRUMS', label: 'Drums' },
];

function SlideIcon({ name }: { name: TutorialIconName }) {
  switch (name) {
    case 'library':
      return <Library size={18} />;
    case 'sliders':
      return <SlidersHorizontal size={18} />;
    case 'mic':
      return <Mic size={18} />;
    case 'sparkles':
      return <Sparkles size={18} />;
    case 'target':
      return <Target size={18} />;
    case 'help':
      return <HelpCircle size={18} />;
    case 'wifi':
      return <WifiOff size={18} />;
    case 'music':
    default:
      return <Music2 size={18} />;
  }
}

export function OnboardingModal({
  defaultInstrument,
  hasExistingScores,
  onSelectInstrument,
  onComplete,
}: OnboardingModalProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [loadStarterScore, setLoadStarterScore] = useState(!hasExistingScores);
  const total = WELCOME_SLIDES.length;
  const slide = WELCOME_SLIDES[clampSlideIndex(slideIndex, total)];
  const isFirst = slideIndex === 0;
  const isLast = slideIndex === total - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onComplete({ loadStarterScore: false });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onComplete]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={() => onComplete({ loadStarterScore: false })}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header" style={{ alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0 }}>
            <span className="badge tabular-nums" style={{ marginBottom: 8 }}>
              Step {slideIndex + 1} of {total}
            </span>
            <h2 id="onboarding-title" style={{ fontSize: 22 }}>
              {slide.title}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
              {slide.subtitle}
            </p>
          </div>
          <button
            className="btn btn-outline"
            style={{ padding: '6px 12px', flexShrink: 0 }}
            onClick={() => onComplete({ loadStarterScore: false })}
          >
            Skip
          </button>
        </div>

        <div className="tutorial-highlight-list">
          {slide.highlights.map((h) => (
            <div key={h.title} className="tutorial-highlight-item">
              <div className="tutorial-highlight-icon">
                <SlideIcon name={h.icon} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{h.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4, marginTop: 2 }}>
                  {h.description}
                </div>
              </div>
            </div>
          ))}
        </div>

        {isFirst && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                Default Instrument
              </div>
              <div className="chip-row">
                {INSTRUMENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    className={`chip ${defaultInstrument === opt.id ? 'active' : ''}`}
                    onClick={() => onSelectInstrument(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {!hasExistingScores && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  cursor: 'pointer',
                  paddingTop: 4,
                  borderTop: '1px solid var(--outline-variant)',
                }}
              >
                <input
                  type="checkbox"
                  checked={loadStarterScore}
                  onChange={(e) => setLoadStarterScore(e.target.checked)}
                />
                <span>Load 3-Track Starter Etude into Library</span>
              </label>
            )}
          </div>
        )}

        {slide.tip && <div className="tutorial-tip">{slide.tip}</div>}

        <div className="tutorial-dots" aria-label="Tour progress">
          {WELCOME_SLIDES.map((s, idx) => (
            <span
              key={s.id}
              className={`tutorial-dot ${idx === slideIndex ? 'active' : ''}`}
            />
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button
            className="btn btn-outline"
            disabled={isFirst}
            onClick={() => setSlideIndex((i) => clampSlideIndex(i - 1, total))}
          >
            Back
          </button>
          <button
            className="btn btn-primary"
            style={{ minWidth: 140 }}
            onClick={() => {
              if (isLast) {
                onComplete({ loadStarterScore: !hasExistingScores && loadStarterScore });
              } else {
                setSlideIndex((i) => clampSlideIndex(i + 1, total));
              }
            }}
          >
            {isLast ? 'Start Practicing' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
