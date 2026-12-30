import { Swords, X } from 'lucide-react';
import {
  formatChallengeBannerText,
  type ChallengePayload,
} from '../social/challengeShare';

interface ChallengeBannerProps {
  challenge: ChallengePayload;
  onAccept: (challenge: ChallengePayload) => void;
  onDismiss: () => void;
}

export function ChallengeBanner({
  challenge,
  onAccept,
  onDismiss,
}: ChallengeBannerProps) {
  return (
    <div className="challenge-banner" role="status" aria-live="polite">
      <div className="challenge-banner-content">
        <span className="challenge-banner-icon" aria-hidden="true">
          <Swords size={18} />
        </span>
        <div className="challenge-banner-text">
          <div className="challenge-banner-title">
            {formatChallengeBannerText(challenge)}
          </div>
          <div className="challenge-banner-meta tabular-nums">
            {challenge.instrument} • {challenge.date}
          </div>
        </div>
      </div>
      <div className="challenge-banner-actions">
        <button
          className="btn btn-primary"
          style={{ padding: '7px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
          onClick={() => onAccept(challenge)}
        >
          Accept Challenge
        </button>
        <button
          className="icon-btn"
          aria-label="Dismiss challenge"
          onClick={onDismiss}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
