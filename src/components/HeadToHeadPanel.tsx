import { Crown, Flame, Gauge, UserPlus, Zap } from 'lucide-react';
import { useMemo } from 'react';
import type { StoredPracticeSession } from '../storage/db';
import {
  computeHeadToHeadLeaderboard,
  type UserProfile,
} from '../storage/profiles';

interface HeadToHeadPanelProps {
  profiles: UserProfile[];
  allSessions: StoredPracticeSession[];
  blitzBestByProfileId: Record<string, number>;
  onOpenProfileSwitcher: () => void;
}

export function HeadToHeadPanel({
  profiles,
  allSessions,
  blitzBestByProfileId,
  onOpenProfileSwitcher,
}: HeadToHeadPanelProps) {
  const summary = useMemo(
    () => computeHeadToHeadLeaderboard(profiles, allSessions, blitzBestByProfileId),
    [profiles, allSessions, blitzBestByProfileId]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {profiles.length < 2 && (
        <div
          className="card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            borderColor: 'var(--primary)',
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Add another local profile (e.g. Dad, Daughter, Guest) to race head-to-head on this device.
          </div>
          <button
            className="btn btn-tonal"
            style={{ flexShrink: 0, fontSize: 12, padding: '6px 12px' }}
            onClick={onOpenProfileSwitcher}
          >
            <UserPlus size={14} /> Add Profile
          </button>
        </div>
      )}

      {/* Overall Record Highlights */}
      <div className="h2h-leaders-grid tabular-nums">
        <div className="card h2h-leader-card">
          <div className="h2h-leader-label">
            <Flame size={14} color="var(--tertiary)" /> Longest Combo
          </div>
          <div className="h2h-leader-value">
            {summary.overallLeaders.longestCombo ? `x${summary.overallLeaders.longestCombo.value}` : '—'}
          </div>
          <div className="h2h-leader-owner">
            {summary.overallLeaders.longestCombo ? (
              <>
                <span className="profile-dot" style={{ backgroundColor: summary.overallLeaders.longestCombo.profile.color }} />
                {summary.overallLeaders.longestCombo.profile.name}
              </>
            ) : (
              'No combos yet'
            )}
          </div>
        </div>

        <div className="card h2h-leader-card">
          <div className="h2h-leader-label">
            <Gauge size={14} color="var(--success)" /> Clean Speed (90%+)
          </div>
          <div className="h2h-leader-value">
            {summary.overallLeaders.fastestCleanSpeed
              ? `${summary.overallLeaders.fastestCleanSpeed.value.toFixed(1)}x`
              : '—'}
          </div>
          <div className="h2h-leader-owner">
            {summary.overallLeaders.fastestCleanSpeed ? (
              <>
                <span className="profile-dot" style={{ backgroundColor: summary.overallLeaders.fastestCleanSpeed.profile.color }} />
                {summary.overallLeaders.fastestCleanSpeed.profile.name}
              </>
            ) : (
              'Hit 90%+ to rank'
            )}
          </div>
        </div>

        <div className="card h2h-leader-card">
          <div className="h2h-leader-label">
            <Zap size={14} color="var(--primary)" /> 60s Blitz Best
          </div>
          <div className="h2h-leader-value">
            {summary.overallLeaders.blitzBest ? `${summary.overallLeaders.blitzBest.value} pts` : '—'}
          </div>
          <div className="h2h-leader-owner">
            {summary.overallLeaders.blitzBest ? (
              <>
                <span className="profile-dot" style={{ backgroundColor: summary.overallLeaders.blitzBest.profile.color }} />
                {summary.overallLeaders.blitzBest.profile.name}
              </>
            ) : (
              'No Blitz runs yet'
            )}
          </div>
        </div>
      </div>

      {/* Overall Profile Comparison Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
          Players ({summary.profileCards.length})
        </div>
        {summary.profileCards.map((card, idx) => (
          <div
            key={card.profile.id}
            className="card tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                className="profile-avatar"
                style={{ backgroundColor: card.profile.color }}
                aria-hidden="true"
              >
                {card.profile.name.slice(0, 1).toUpperCase()}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, fontSize: 14 }}>
                  {idx === 0 && card.totalSessions > 0 && <Crown size={14} color="#f5a623" />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {card.profile.name}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {card.totalSessions} {card.totalSessions === 1 ? 'session' : 'sessions'} • Blitz {card.blitzBestScore} pts
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--primary)' }}>
                {Math.round(card.bestAccuracyPercent)}%
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                x{card.longestCombo} • {card.fastestCleanSpeed ? `${card.fastestCleanSpeed.toFixed(1)}x` : '—'}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Per-Song Head-to-Head Rankings */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
          Per-Song Head-to-Head
        </div>
        {summary.perSongRankings.length === 0 ? (
          <div className="card" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Finish a song session in Arcade Mode or log a practice run to start comparing scores.
          </div>
        ) : (
          summary.perSongRankings.map((song) => (
            <div key={song.songKey} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{song.songTitle}</div>
              {song.entries.map((entry, idx) => (
                <div
                  key={entry.profile.id}
                  className="tabular-nums"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    padding: '4px 0',
                    borderTop: idx > 0 ? '1px solid var(--outline-variant)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span style={{ width: 16, fontWeight: 700, color: idx === 0 ? '#f5a623' : 'var(--text-muted)' }}>
                      #{idx + 1}
                    </span>
                    <span className="profile-dot" style={{ backgroundColor: entry.profile.color }} />
                    <span style={{ fontWeight: 600 }}>{entry.profile.name}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 10, color: 'var(--text-muted)', flexShrink: 0 }}>
                    <strong style={{ color: 'var(--text)' }}>{Math.round(entry.bestAccuracyPercent)}%</strong>
                    <span>x{entry.maxCombo}</span>
                    <span>{entry.fastestCleanSpeed ? `${entry.fastestCleanSpeed.toFixed(1)}x` : `${entry.bestBpm} BPM`}</span>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
