import { Minus, Play, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { playMetronomeClick } from '../engine/WebAudioInputManager';
import { WebRootDrone } from '../learn/webSynth';

const DRONE_ROOTS: Array<[number, string]> = [
  [48, 'C'], [49, 'C♯'], [50, 'D'], [51, 'D♯'],
  [52, 'E'], [53, 'F'], [54, 'F♯'], [55, 'G'],
  [56, 'G♯'], [57, 'A'], [58, 'A♯'], [59, 'B'],
];

interface QuickMetronomeDroneModalProps {
  onClose: () => void;
}

export function QuickMetronomeDroneModal({ onClose }: QuickMetronomeDroneModalProps) {
  const [bpm, setBpm] = useState(100);
  const [isMetronomeOn, setIsMetronomeOn] = useState(false);
  const [isDroneOn, setIsDroneOn] = useState(false);
  const [droneMidi, setDroneMidi] = useState(48);
  const droneRef = useRef<WebRootDrone | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  useEffect(() => {
    droneRef.current = new WebRootDrone();
    return () => {
      droneRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!isMetronomeOn) return;
    let beat = 0;
    const intervalMs = Math.round(60_000 / Math.max(40, Math.min(220, bpm)));
    playMetronomeClick(true, 0.85);
    const id = window.setInterval(() => {
      beat++;
      playMetronomeClick(beat % 4 === 0, 0.85);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isMetronomeOn, bpm]);

  useEffect(() => {
    if (isDroneOn) {
      droneRef.current?.start(droneMidi, 0.22);
    } else {
      droneRef.current?.stop();
    }
  }, [isDroneOn]);

  useEffect(() => {
    if (isDroneOn) droneRef.current?.setRootMidi(droneMidi);
  }, [droneMidi, isDroneOn]);

  const handleTapTempo = () => {
    const now = Date.now();
    const list = tapTimesRef.current;
    if (list.length > 0 && now - list[list.length - 1] > 2200) list.length = 0;
    list.push(now);
    if (list.length > 5) list.shift();
    if (list.length >= 2) {
      let sum = 0;
      for (let i = 1; i < list.length; i++) sum += list[i] - list[i - 1];
      const avg = sum / (list.length - 1);
      if (avg > 0) setBpm(Math.max(40, Math.min(220, Math.round(60_000 / avg))));
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <h3>Quick Metronome & Root Drone</h3>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Tap-Tempo Metronome</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button className="icon-btn" onClick={() => setBpm((b) => Math.max(40, b - 5))}>
                <Minus size={16} />
              </button>
              <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700 }}>{bpm} BPM</span>
              <button className="icon-btn" onClick={() => setBpm((b) => Math.min(220, b + 5))}>
                +
              </button>
            </div>
            <button className="btn btn-primary" onClick={() => setIsMetronomeOn((v) => !v)}>
              {isMetronomeOn ? <Square size={15} /> : <Play size={15} />}
              {isMetronomeOn ? 'Stop' : 'Click'}
            </button>
          </div>
          <button className="btn btn-tonal" onClick={handleTapTempo}>Tap Tempo</button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>Sustaining Root Drone</span>
            <button className="btn btn-primary" onClick={() => setIsDroneOn((v) => !v)}>
              {isDroneOn ? <Square size={15} /> : <Play size={15} />}
              {isDroneOn ? 'Stop' : 'Drone'}
            </button>
          </div>
          <div className="chip-row">
            {DRONE_ROOTS.map(([midi, label]) => (
              <button
                key={midi}
                className={`chip ${droneMidi === midi ? 'active' : ''}`}
                onClick={() => setDroneMidi(midi)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
