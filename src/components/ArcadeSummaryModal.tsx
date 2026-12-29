import { Repeat, X } from 'lucide-react';
import { barAccuracyPercent, type ArcadeSessionSummary } from '../engine/practiceModels';
import { formatDateDdMmYyyy } from '../utils/dateFormatter';

interface ArcadeSummaryModalProps {
  summary: ArcadeSessionSummary;
  onPracticeBar: (barNumber: number) => void;
  onClose: () => void;
}

export function ArcadeSummaryModal({
  summary,
  onPracticeBar,
  onClose,
}: ArcadeSummaryModalProps) {
  const accuracyColor = summary.accuracyPercent >= 90
    ? 'var(--success)'
    : summary.accuracyPercent >= 70
      ? 'var(--warning)'
      : 'var(--error)';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <div>
            <h3>Arcade Summary</h3>
            <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {summary.songTitle} • {formatDateDdMmYyyy(summary.practicedAtEpochMillis)}
            </div>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div className="tabular-nums" style={{ fontSize: 44, fontWeight: 700, fontFamily: 'var(--font-heading)', color: accuracyColor }}>
            {Math.round(summary.accuracyPercent)}%
          </div>
          <div className="chip-row tabular-nums" style={{ justifyContent: 'center' }}>
            <span className="badge" style={{ color: 'var(--success)' }}>Perfect: {summary.perfectCount}</span>
            <span className="badge" style={{ color: 'var(--warning)' }}>Good: {summary.goodCount}</span>
            <span className="badge" style={{ color: 'var(--error)' }}>Miss: {summary.missCount}</span>
            <span className="badge" style={{ color: 'var(--primary)' }}>Max Combo: x{summary.maxCombo}</span>
          </div>
        </div>

        {summary.barHeatmap.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              Problem Bar Heatmap — tap any bar to loop
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))', gap: 8 }}>
              {summary.barHeatmap.map((bar) => {
                const pct = Math.round(barAccuracyPercent(bar));
                const bg = pct >= 90
                  ? 'rgba(52, 211, 153, 0.22)'
                  : pct >= 70
                    ? 'rgba(251, 191, 36, 0.22)'
                    : 'rgba(248, 113, 113, 0.24)';
                const border = pct >= 90
                  ? 'var(--success)'
                  : pct >= 70
                    ? 'var(--warning)'
                    : 'var(--error)';
                return (
                  <button
                    key={bar.barNumber}
                    className="card tabular-nums"
                    style={{
                      padding: '8px 6px',
                      background: bg,
                      borderColor: border,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                    }}
                    onClick={() => onPracticeBar(bar.barNumber)}
                  >
                    <span style={{ fontSize: 11, fontWeight: 600 }}>Bar {bar.barNumber}</span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: border }}>{pct}%</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          {summary.barHeatmap.length > 0 && (
            <button
              className="btn btn-tonal"
              style={{ flex: 1 }}
              onClick={() => {
                const worst = [...summary.barHeatmap].sort((a, b) => barAccuracyPercent(a) - barAccuracyPercent(b))[0];
                if (worst) onPracticeBar(worst.barNumber);
              }}
            >
              <Repeat size={15} /> Loop Worst Bar
            </button>
          )}
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
