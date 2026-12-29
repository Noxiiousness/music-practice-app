import { Mic, Usb, Volume2, X } from 'lucide-react';
import type { DetectedNote } from '../engine/audioModels';
import { midiNoteName } from '../music/playAlongExtractor';

interface ChromaticTunerModalProps {
  detectedNote: DetectedNote | null;
  rmsLevel: number;
  isMidiSupported: boolean;
  isMidiConnected: boolean;
  midiDeviceName: string | null;
  isAudioSuspended: boolean;
  onUnlockAudio: () => void;
  onClose: () => void;
}

export function ChromaticTunerModal({
  detectedNote,
  rmsLevel,
  isMidiSupported,
  isMidiConnected,
  midiDeviceName,
  isAudioSuspended,
  onUnlockAudio,
  onClose,
}: ChromaticTunerModalProps) {
  const cents = detectedNote ? Math.max(-50, Math.min(50, detectedNote.centsOffset)) : 0;
  const isInTune = detectedNote !== null && Math.abs(cents) <= 5;
  const needlePct = 50 + (cents / 50) * 45;
  const statusColor = isInTune
    ? 'var(--success)'
    : Math.abs(cents) <= 18
      ? 'var(--warning)'
      : 'var(--error)';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <h3>Chromatic Tuner</h3>
          <button className="icon-btn" aria-label="Close tuner" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {isAudioSuspended && (
          <button className="btn btn-tonal" style={{ width: '100%' }} onClick={onUnlockAudio}>
            <Volume2 size={16} />
            Tap to Enable Microphone Audio (iPad/Safari)
          </button>
        )}

        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
            {isMidiConnected && isMidiSupported ? <Usb size={14} /> : <Mic size={14} />}
            <span>
              {isMidiConnected && isMidiSupported
                ? `USB-MIDI: ${midiDeviceName ?? 'Connected'}`
                : 'Listening via Microphone'}
            </span>
          </div>

          <div
            className="tabular-nums"
            style={{
              fontSize: 54,
              fontWeight: 700,
              fontFamily: 'var(--font-heading)',
              color: detectedNote ? statusColor : 'var(--text-muted)',
              lineHeight: 1.05,
            }}
          >
            {detectedNote ? midiNoteName(detectedNote.midiNote) : '—'}
          </div>

          <div className="tabular-nums" style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            {detectedNote
              ? `${detectedNote.frequency.toFixed(1)} Hz • ${cents >= 0 ? '+' : ''}${cents.toFixed(0)}¢`
              : 'Play a single note...'}
          </div>

          {/* Cents indicator bar */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 16,
              borderRadius: 999,
              background: 'var(--surface-high)',
              overflow: 'hidden',
              marginTop: 4,
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: '48%',
                width: '4%',
                top: 0,
                bottom: 0,
                background: 'var(--success)',
                opacity: 0.45,
              }}
            />
            {detectedNote && (
              <div
                style={{
                  position: 'absolute',
                  left: `${needlePct}%`,
                  top: 1,
                  bottom: 1,
                  width: 8,
                  marginLeft: -4,
                  borderRadius: 999,
                  background: statusColor,
                  transition: 'left 80ms linear',
                }}
              />
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 11, color: 'var(--text-muted)' }} className="tabular-nums">
            <span>-50¢ Flat</span>
            <span style={{ color: isInTune ? 'var(--success)' : undefined, fontWeight: isInTune ? 700 : 500 }}>
              {isInTune ? 'In Tune' : '0¢'}
            </span>
            <span>+50¢ Sharp</span>
          </div>

          {/* RMS Signal meter */}
          <div style={{ width: '100%', marginTop: 6 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Input Level</div>
            <div style={{ height: 6, borderRadius: 999, background: 'var(--surface-high)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, rmsLevel * 420)}%`,
                  background: 'var(--primary)',
                  transition: 'width 60ms linear',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
