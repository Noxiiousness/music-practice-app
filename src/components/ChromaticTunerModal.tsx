import { Mic, Usb, Volume2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BASS_4_STANDARD_STRINGS,
  BASS_5_STANDARD_STRINGS,
  buildHarmonicaTunerTargets,
  findNearestTargetString,
  GUITAR_STANDARD_STRINGS,
  MANDOLIN_STANDARD_STRINGS,
  UKULELE_HIGH_G_STRINGS,
  UKULELE_LOW_G_STRINGS,
  VIOLIN_STANDARD_STRINGS,
  type DetectedNote,
  type TunerStringTarget,
} from '../engine/audioModels';
import { getPitchFrequencyRange, type PitchRangeConfig } from '../engine/PitchDetector';
import { playAudioDemo } from '../learn/webSynth';
import { HARMONICA_KEYS } from '../music/harmonicaMapping';
import { midiNoteName } from '../music/playAlongExtractor';
import type { TrackCategory } from '../music/playAlongModels';
import type { BassStringCount, HarmonicaKey, UkuleleTuningMode } from '../storage/db';

type TunerTab = 'CHROMATIC' | 'GUITAR' | 'BASS_4' | 'BASS_5' | 'UKULELE' | 'VIOLIN' | 'MANDOLIN' | 'HARMONICA';

interface ChromaticTunerModalProps {
  detectedNote: DetectedNote | null;
  rmsLevel: number;
  isMidiSupported: boolean;
  isMidiConnected: boolean;
  midiDeviceName: string | null;
  isAudioSuspended: boolean;
  activeCategory?: TrackCategory;
  bassStringCount?: BassStringCount;
  ukuleleTuningMode?: UkuleleTuningMode;
  onUkuleleTuningModeChange?: (mode: UkuleleTuningMode) => void;
  harmonicaKey?: HarmonicaKey;
  onHarmonicaKeyChange?: (key: HarmonicaKey) => void;
  onTunerPresetRangeChange?: (range: PitchRangeConfig) => void;
  onUnlockAudio: () => void;
  onClose: () => void;
}

function initialTunerTab(category?: TrackCategory, bassStringCount: BassStringCount = 4): TunerTab {
  if (category === 'HARMONICA') return 'HARMONICA';
  if (category === 'MANDOLIN') return 'MANDOLIN';
  if (category === 'VIOLIN') return 'VIOLIN';
  if (category === 'UKULELE') return 'UKULELE';
  if (category === 'BASS') return bassStringCount === 5 ? 'BASS_5' : 'BASS_4';
  if (category === 'GUITAR') return 'GUITAR';
  return 'CHROMATIC';
}

function rangeForPreset(preset: TunerTab, ukuleleTuningMode: UkuleleTuningMode): PitchRangeConfig {
  if (preset === 'HARMONICA') return getPitchFrequencyRange('HARMONICA', ukuleleTuningMode, 4);
  if (preset === 'MANDOLIN') return getPitchFrequencyRange('MANDOLIN', ukuleleTuningMode, 4);
  if (preset === 'VIOLIN') return getPitchFrequencyRange('VIOLIN', ukuleleTuningMode, 4);
  if (preset === 'BASS_5') return getPitchFrequencyRange('BASS', ukuleleTuningMode, 5);
  if (preset === 'BASS_4') return getPitchFrequencyRange('BASS', ukuleleTuningMode, 4);
  if (preset === 'UKULELE') return getPitchFrequencyRange('UKULELE', ukuleleTuningMode, 4);
  return getPitchFrequencyRange('OTHER', ukuleleTuningMode, 4);
}

export function ChromaticTunerModal({
  detectedNote,
  rmsLevel,
  isMidiSupported,
  isMidiConnected,
  midiDeviceName,
  isAudioSuspended,
  activeCategory,
  bassStringCount = 4,
  ukuleleTuningMode = 'HIGH_G',
  onUkuleleTuningModeChange,
  harmonicaKey = 'C',
  onHarmonicaKeyChange,
  onTunerPresetRangeChange,
  onUnlockAudio,
  onClose,
}: ChromaticTunerModalProps) {
  const [preset, setPreset] = useState<TunerTab>(() => initialTunerTab(activeCategory, bassStringCount));
  const [lockedStringNum, setLockedStringNum] = useState<number | null>(null);

  useEffect(() => {
    onTunerPresetRangeChange?.(rangeForPreset(preset, ukuleleTuningMode));
  }, [preset, ukuleleTuningMode, onTunerPresetRangeChange]);

  const targets: TunerStringTarget[] = preset === 'HARMONICA'
    ? buildHarmonicaTunerTargets(harmonicaKey)
    : preset === 'MANDOLIN'
      ? MANDOLIN_STANDARD_STRINGS
      : preset === 'VIOLIN'
        ? VIOLIN_STANDARD_STRINGS
      : preset === 'UKULELE'
        ? (ukuleleTuningMode === 'LOW_G' ? UKULELE_LOW_G_STRINGS : UKULELE_HIGH_G_STRINGS)
        : preset === 'GUITAR'
          ? GUITAR_STANDARD_STRINGS
          : preset === 'BASS_5'
            ? BASS_5_STANDARD_STRINGS
            : preset === 'BASS_4'
              ? BASS_4_STANDARD_STRINGS
              : [];

  const lockedTarget = lockedStringNum !== null
    ? targets.find((t) => t.stringNumber === lockedStringNum) ?? null
    : null;

  const matched = detectedNote && targets.length > 0
    ? (lockedTarget
        ? {
            target: lockedTarget,
            centsOffset: 1200 * Math.log2(detectedNote.frequency / lockedTarget.frequencyHz),
          }
        : findNearestTargetString(detectedNote.frequency, targets))
    : null;

  const rawCents = matched ? matched.centsOffset : (detectedNote ? detectedNote.centsOffset : 0);
  const cents = detectedNote ? Math.max(-50, Math.min(50, rawCents)) : 0;
  const isInTune = detectedNote !== null && Math.abs(cents) <= 5;
  const needlePct = 50 + (cents / 50) * 45;
  const statusColor = isInTune
    ? 'var(--success)'
    : Math.abs(cents) <= 18
      ? 'var(--warning)'
      : 'var(--error)';

  const presetTitle = preset === 'CHROMATIC'
    ? 'Chromatic Tuner'
    : preset === 'BASS_4'
      ? 'Bass 4-String Tuner'
      : preset === 'BASS_5'
        ? 'Bass 5-String Tuner'
        : `${preset.charAt(0) + preset.slice(1).toLowerCase()} Tuner`;

  const handleSelectPreset = (next: TunerTab) => {
    setPreset(next);
    setLockedStringNum(null);
  };

  const handleTapString = (target: TunerStringTarget) => {
    setLockedStringNum((prev) => (prev === target.stringNumber ? null : target.stringNumber));
    playAudioDemo({ type: 'PITCH', midi: target.midiNote });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <h3>{presetTitle}</h3>
          <button className="icon-btn" aria-label="Close tuner" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Instrument preset selector */}
        <div className="chip-row">
          {([
            { id: 'CHROMATIC', label: 'Chromatic' },
            { id: 'GUITAR', label: 'Guitar' },
            { id: 'BASS_4', label: 'Bass 4' },
            { id: 'BASS_5', label: 'Bass 5' },
            { id: 'UKULELE', label: 'Ukulele' },
            { id: 'VIOLIN', label: 'Violin' },
            { id: 'MANDOLIN', label: 'Mandolin' },
            { id: 'HARMONICA', label: 'Harmonica' },
          ] as Array<{ id: TunerTab; label: string }>).map((tab) => (
            <button
              key={tab.id}
              className={`chip ${preset === tab.id ? 'active' : ''}`}
              onClick={() => handleSelectPreset(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Harmonica key selector */}
        {preset === 'HARMONICA' && onHarmonicaKeyChange && (
          <div className="chip-row">
            {HARMONICA_KEYS.map((k) => (
              <button
                key={k}
                className={`chip ${harmonicaKey === k ? 'active' : ''}`}
                onClick={() => {
                  onHarmonicaKeyChange(k);
                  setLockedStringNum(null);
                }}
              >
                Key {k}
              </button>
            ))}
          </div>
        )}

        {/* Ukulele High-G / Low-G toggle */}
        {preset === 'UKULELE' && onUkuleleTuningModeChange && (
          <div className="chip-row">
            <button
              className={`chip ${ukuleleTuningMode === 'HIGH_G' ? 'active' : ''}`}
              onClick={() => {
                onUkuleleTuningModeChange('HIGH_G');
                setLockedStringNum(null);
              }}
            >
              High-G (G4–C4–E4–A4)
            </button>
            <button
              className={`chip ${ukuleleTuningMode === 'LOW_G' ? 'active' : ''}`}
              onClick={() => {
                onUkuleleTuningModeChange('LOW_G');
                setLockedStringNum(null);
              }}
            >
              Low-G (G3–C4–E4–A4)
            </button>
          </div>
        )}

        {isAudioSuspended && (
          <button className="btn btn-tonal" style={{ width: '100%' }} onClick={onUnlockAudio}>
            <Volume2 size={16} />
            Tap to Enable Microphone Audio (iPad/Safari)
          </button>
        )}

        {/* Target string pills with reference pitch preview */}
        {targets.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            {targets.map((target) => {
              const isMatched = matched?.target.stringNumber === target.stringNumber;
              const isLocked = lockedStringNum === target.stringNumber;
              return (
                <button
                  key={target.stringNumber}
                  className={`chip tabular-nums ${isLocked || isMatched ? 'active' : ''}`}
                  style={{
                    flexDirection: 'column',
                    padding: '6px 10px',
                    lineHeight: 1.15,
                    borderColor: isLocked ? 'var(--primary)' : isMatched && isInTune ? 'var(--success)' : undefined,
                  }}
                  onClick={() => handleTapString(target)}
                >
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{target.label}</span>
                  <span style={{ fontSize: 10, opacity: 0.78 }}>{target.frequencyHz.toFixed(1)} Hz</span>
                </button>
              );
            })}
          </div>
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
            {detectedNote
              ? (matched ? matched.target.label : midiNoteName(detectedNote.midiNote))
              : (lockedTarget ? lockedTarget.label : '—')}
          </div>

          <div className="tabular-nums" style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            {detectedNote
              ? `${detectedNote.frequency.toFixed(1)} Hz • ${cents >= 0 ? '+' : ''}${cents.toFixed(0)}¢`
              : matched
                ? `Target ${matched.target.frequencyHz.toFixed(1)} Hz`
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
