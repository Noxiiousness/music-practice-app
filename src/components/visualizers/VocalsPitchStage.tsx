import { Mic, MicOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { DetectedNote } from '../../engine/audioModels';
import type { BarTickRange } from '../../engine/practiceModels';
import { DEFAULT_TICKS_PER_BEAT, type PlaybackClock } from '../../music/playbackClock';
import { midiNoteName } from '../../music/playAlongExtractor';
import type { TrackPlayAlongTimeline } from '../../music/playAlongModels';
import {
  classifyVocalAccuracy,
  computeVocalPitchRange,
  extractVocalMelodyNotes,
} from '../../music/vocalsUtils';
import type { UkuleleTuningMode } from '../../storage/db';
import type { ResolvedTheme } from '../../utils/practiceLayout';

const PIXELS_PER_BEAT = 92;
const TRAIL_MAX_POINTS = 140;
const SILENCE_FADE_MS = 480;

interface VocalsPitchStageProps {
  timeline?: TrackPlayAlongTimeline;
  barRanges: BarTickRange[];
  playbackClockRef: RefObject<PlaybackClock>;
  clockVersion: number;
  isPlaying: boolean;
  resolvedTheme?: ResolvedTheme;
  ukuleleTuningMode?: UkuleleTuningMode;
  liveDetectedNoteRef?: RefObject<DetectedNote | null>;
  isMicListening?: boolean;
  onToggleMic?: () => void;
  showNoteLabels?: boolean;
}

type BarState = 'upcoming' | 'active' | 'played';

interface PitchTrailPoint {
  tick: number;
  exactMidi: number;
  timeMs: number;
  band: 'ON_PITCH' | 'CLOSE' | 'OFF';
}

export function VocalsPitchStage({
  timeline,
  barRanges,
  playbackClockRef,
  clockVersion,
  isPlaying,
  resolvedTheme = 'dark',
  ukuleleTuningMode = 'HIGH_G',
  liveDetectedNoteRef,
  isMicListening = false,
  onToggleMic,
  showNoteLabels = true,
}: VocalsPitchStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barElRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const barStateCacheRef = useRef<Map<number, BarState>>(new Map());
  const trailRef = useRef<PitchTrailPoint[]>([]);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const [size, setSize] = useState({ width: 340, height: 220 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        setSize((prev) =>
          Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
            ? prev
            : { width: r.width, height: r.height }
        );
      }
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    sync();
    return () => observer.disconnect();
  }, []);

  const melodyNotes = useMemo(
    () => extractVocalMelodyNotes(timeline, ukuleleTuningMode),
    [timeline, ukuleleTuningMode]
  );

  const pitchRange = useMemo(
    () => computeVocalPitchRange(melodyNotes),
    [melodyNotes]
  );

  const midiSpan = Math.max(1, pitchRange.maxMidi - pitchRange.minMidi);
  const padTop = 18;
  const padBot = 18;
  const usableH = Math.max(60, size.height - padTop - padBot);
  const midiToY = (midi: number) =>
    padTop + ((pitchRange.maxMidi - midi) / midiSpan) * usableH;

  const playheadOffsetPx = Math.round(size.width * 0.28);

  const layout = useMemo(() => {
    let maxTick = 0;
    for (const b of barRanges) {
      if (b.endTick > maxTick) maxTick = b.endTick;
    }
    const items = melodyNotes.map((n, idx) => {
      const x = (n.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
      const w = Math.max(
        18,
        ((Math.max(120, n.endTick - n.startTick)) / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT - 3
      );
      if (n.endTick > maxTick) maxTick = n.endTick;
      return {
        idx,
        x,
        w,
        y: midiToY(n.midiNote),
        midiNote: n.midiNote,
        label: midiNoteName(n.midiNote),
        startTick: n.startTick,
        endTick: n.endTick,
      };
    });
    const bars = barRanges.map((b) => ({
      key: `vb_${b.barIndex}`,
      x: (b.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT,
    }));
    const totalWidth = Math.max(
      size.width + 240,
      Math.ceil((maxTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT) + 260
    );
    return { items, bars, totalWidth };
  }, [melodyNotes, barRanges, size.width, size.height, pitchRange.minMidi, pitchRange.maxMidi]);

  const axisLabels = useMemo(() => {
    const out: Array<{ midi: number; label: string; y: number }> = [];
    for (let m = pitchRange.minMidi; m <= pitchRange.maxMidi; m++) {
      const pc = ((m % 12) + 12) % 12;
      if (pc === 0 || pc === 4 || pc === 7) {
        out.push({ midi: m, label: midiNoteName(m), y: midiToY(m) });
      }
    }
    return out;
  }, [pitchRange.minMidi, pitchRange.maxMidi, size.height]);

  useEffect(() => {
    barStateCacheRef.current.clear();
  }, [layout]);

  // Unified rAF loop: GPU-scrolls target bars via translate3d + paints live voice pitch trail canvas
  useEffect(() => {
    const canvas = trailCanvasRef.current;
    const ctx = canvas ? canvas.getContext('2d') : null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas && ctx) {
      canvas.width = Math.round(size.width * dpr);
      canvas.height = Math.round(size.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const items = layout.items;
    let rafId = 0;

    const applyFrame = (nowMs: number) => {
      const clock = playbackClockRef.current;
      const trackEl = trackRef.current;
      if (!clock) return;

      const { tick } = clock.sample(nowMs);
      if (trackEl) {
        const tx = playheadOffsetPx - (tick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
        trackEl.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0)`;
      }

      // Update target bar highlight states only on boundary crossing
      const cache = barStateCacheRef.current;
      const els = barElRefs.current;
      let activeItem: (typeof items)[number] | undefined;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let st: BarState = 'upcoming';
        if (tick >= item.startTick && tick < item.endTick) {
          st = 'active';
          activeItem = item;
        } else if (tick >= item.endTick) {
          st = 'played';
        }
        if (cache.get(item.idx) !== st) {
          cache.set(item.idx, st);
          const el = els.get(item.idx);
          if (el) el.dataset.state = st;
        }
      }

      // Record live mic voice pitch point into rolling trail
      const liveNote = liveDetectedNoteRef?.current ?? null;
      const wallNow = Date.now();
      const trail = trailRef.current;
      let livePoint: PitchTrailPoint | null = null;

      if (liveNote && wallNow - liveNote.timestampMs < SILENCE_FADE_MS) {
        const exactMidi = liveNote.midiNote + liveNote.centsOffset / 100;
        const band = activeItem
          ? classifyVocalAccuracy(exactMidi, activeItem.midiNote)
          : Math.abs(liveNote.centsOffset) <= 25
            ? 'ON_PITCH'
            : Math.abs(liveNote.centsOffset) <= 45
              ? 'CLOSE'
              : 'OFF';
        livePoint = { tick, exactMidi, timeMs: wallNow, band };
        const last = trail[trail.length - 1];
        if (!last || wallNow - last.timeMs >= 20) {
          trail.push(livePoint);
          if (trail.length > TRAIL_MAX_POINTS) trail.shift();
        }
        if (readoutRef.current) {
          const sign = liveNote.centsOffset >= 0 ? '+' : '';
          readoutRef.current.textContent = `${midiNoteName(liveNote.midiNote)} • ${sign}${Math.round(liveNote.centsOffset)}¢`;
          readoutRef.current.dataset.band = band;
        }
      } else if (readoutRef.current) {
        readoutRef.current.textContent = activeItem ? `Target: ${activeItem.label}` : 'Sing to match pitch';
        readoutRef.current.dataset.band = 'IDLE';
      }

      // Prune stale trail points
      while (trail.length > 0 && wallNow - trail[0].timeMs > 4000) {
        trail.shift();
      }

      // Draw glowing live voice pitch trail onto overlay canvas
      if (ctx) {
        ctx.clearRect(0, 0, size.width, size.height);
        if (trail.length >= 2) {
          for (let i = 1; i < trail.length; i++) {
            const p0 = trail[i - 1];
            const p1 = trail[i];
            if (p1.timeMs - p0.timeMs > 260) continue;
            const ageFade = Math.max(0, Math.min(1, 1 - (wallNow - p1.timeMs) / 2800));
            const x0 = playheadOffsetPx + ((p0.tick - tick) / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
            const x1 = playheadOffsetPx + ((p1.tick - tick) / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
            if (x1 < -10 || x0 > size.width + 10) continue;
            const y0 = midiToY(p0.exactMidi);
            const y1 = midiToY(p1.exactMidi);
            const color = p1.band === 'ON_PITCH'
              ? '#10b981'
              : p1.band === 'CLOSE'
                ? '#f5a623'
                : '#ef4444';

            ctx.save();
            ctx.globalAlpha = ageFade * 0.92;
            ctx.strokeStyle = color;
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            ctx.shadowColor = color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Live indicator dot directly on the vertical playhead line
        if (livePoint) {
          const ly = Math.max(8, Math.min(size.height - 8, midiToY(livePoint.exactMidi)));
          const dotColor = livePoint.band === 'ON_PITCH'
            ? '#10b981'
            : livePoint.band === 'CLOSE'
              ? '#f5a623'
              : '#ef4444';
          ctx.save();
          ctx.fillStyle = dotColor;
          ctx.shadowColor = dotColor;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(playheadOffsetPx, ly, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      }
    };

    applyFrame(performance.now());
    const loop = (nowMs: number) => {
      applyFrame(nowMs);
      rafId = requestAnimationFrame(loop);
    };
    if (isPlaying || isMicListening) {
      rafId = requestAnimationFrame(loop);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isMicListening, playheadOffsetPx, layout, size.width, size.height, clockVersion, playbackClockRef, liveDetectedNoteRef]);

  return (
    <div className={`vocals-stage vocals-stage--${resolvedTheme}`}>
      {/* Left Pitch Axis Rail */}
      <div className="vocals-axis" aria-hidden="true">
        {axisLabels.map((a) => (
          <span key={a.midi} className="vocals-axis-label tabular-nums" style={{ top: a.y }}>
            {a.label}
          </span>
        ))}
      </div>

      {/* Main scrolling pitch-line viewport */}
      <div ref={viewportRef} className="vocals-viewport">
        {/* Horizontal reference pitch lines */}
        {axisLabels.map((a) => (
          <div key={`g_${a.midi}`} className="vocals-gridline" style={{ top: a.y }} />
        ))}

        {/* GPU-scrolled melody target bars */}
        <div
          ref={trackRef}
          className="vocals-track"
          style={{ width: layout.totalWidth }}
        >
          {layout.bars.map((bar) => (
            <div key={bar.key} className="vocals-barline" style={{ left: bar.x }} />
          ))}
          {layout.items.map((item) => (
            <div
              key={item.idx}
              className="vocals-target-bar tabular-nums"
              data-state="upcoming"
              style={{ left: item.x, width: item.w, top: item.y }}
              ref={(el) => {
                if (el) barElRefs.current.set(item.idx, el);
                else barElRefs.current.delete(item.idx);
              }}
            >
              {showNoteLabels && <span className="vocals-bar-label">{item.label}</span>}
            </div>
          ))}
        </div>

        {/* Live voice pitch trail overlay canvas */}
        <canvas ref={trailCanvasRef} className="vocals-trail-canvas" />

        {/* Fixed vertical amber playhead line */}
        <div className="vocals-playhead" style={{ left: playheadOffsetPx }} />

        {melodyNotes.length === 0 && (
          <div className="vocals-empty">
            Load a melody track (.gp, .musicxml, or .mid) to display vocal pitch bars.
          </div>
        )}
      </div>

      {/* Top HUD readout + mic quick toggle */}
      <div className="vocals-hud">
        <span ref={readoutRef} className="vocals-readout tabular-nums" data-band="IDLE">
          Sing to match pitch
        </span>
        {onToggleMic && (
          <button
            className={`chip ${isMicListening ? 'active' : ''}`}
            style={{ padding: '4px 9px', fontSize: 11 }}
            onClick={onToggleMic}
          >
            {isMicListening ? <Mic size={13} /> : <MicOff size={13} />}
            {isMicListening ? 'Mic On' : 'Enable Mic'}
          </button>
        )}
      </div>
    </div>
  );
}
