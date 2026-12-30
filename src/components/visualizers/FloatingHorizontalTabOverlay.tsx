import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { BarTickRange } from '../../engine/practiceModels';
import type { FrettedInstrumentProfile } from '../../music/frettedProfiles';
import { DEFAULT_TICKS_PER_BEAT, type PlaybackClock } from '../../music/playbackClock';
import type { FretboardTrackTimeline } from '../../music/playAlongModels';
import { formatBendIntervalBadge } from '../../music/visualizerMath';
import type { ResolvedTheme } from '../../utils/practiceLayout';

const PIXELS_PER_BEAT = 72;
const LABEL_COL_WIDTH = 28;

interface FloatingHorizontalTabOverlayProps {
  timeline?: FretboardTrackTimeline;
  barRanges: BarTickRange[];
  playbackClockRef: RefObject<PlaybackClock>;
  isPlaying: boolean;
  frettedProfile: FrettedInstrumentProfile;
  resolvedTheme?: ResolvedTheme;
  clockVersion: number;
}

type TabNoteState = 'upcoming' | 'active' | 'played';

interface RenderedNoteEntry {
  key: string;
  x: number;
  y: number;
  fretText: string;
  startTick: number;
  endTick: number;
}

interface SlurPathEntry {
  key: string;
  d: string;
  label: string;
  labelX: number;
  labelY: number;
  isBend: boolean;
}

function displayTabLabel(raw: string, index: number, stringCount: number): string {
  if (stringCount === 6 && index === 0 && raw.toUpperCase() === 'E') return 'e';
  return raw;
}

export const FloatingHorizontalTabOverlay = memo(function FloatingHorizontalTabOverlay({
  timeline,
  barRanges,
  playbackClockRef,
  isPlaying,
  frettedProfile,
  resolvedTheme = 'dark',
  clockVersion,
}: FloatingHorizontalTabOverlayProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const noteSpanRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const noteStateCacheRef = useRef<Map<string, TabNoteState>>(new Map());
  const [viewportMetrics, setViewportMetrics] = useState({ width: 320, height: 124 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      setViewportMetrics((prev) =>
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    sync();
    return () => observer.disconnect();
  }, []);

  const stringCount = frettedProfile.stringCount;
  const rawLabels = timeline &&
    timeline.stringCount === frettedProfile.stringCount &&
    timeline.tuningLabels.length === frettedProfile.stringCount
      ? timeline.tuningLabels
      : frettedProfile.stringLabels;

  const topPad = 24;
  const botPad = 22;
  const staffHeight = Math.max(48, viewportMetrics.height - topPad - botPad);
  const lineY = (sIdx: number) =>
    stringCount <= 1 ? topPad + staffHeight * 0.5 : topPad + (sIdx / (stringCount - 1)) * staffHeight;

  const playheadOffsetPx = Math.round(viewportMetrics.width * 0.24);
  const topLineY = lineY(0);
  const botLineY = lineY(stringCount - 1);

  // Precompute static DOM/SVG coordinates once per score/track/resize (zero per-frame layout work)
  const sceneData = useMemo(() => {
    const beats = timeline?.beats ?? [];
    const notes: RenderedNoteEntry[] = [];
    const slurs: SlurPathEntry[] = [];
    let maxTick = 0;

    for (const bar of barRanges) {
      if (bar.endTick > maxTick) maxTick = bar.endTick;
    }

    for (let bIdx = 0; bIdx < beats.length; bIdx++) {
      const beat = beats[bIdx];
      if (beat.endTick > maxTick) maxTick = beat.endTick;
      const x = (beat.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
      const nextBeat = beats[bIdx + 1];

      for (const note of beat.notes) {
        if (note.stringNumber < 1 || note.stringNumber > stringCount) continue;
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const y = lineY(sIdx);
        const key = `${bIdx}_${note.stringNumber}_${note.fret}`;
        notes.push({
          key,
          x,
          y,
          fretText: String(note.fret),
          startTick: beat.startTick,
          endTick: beat.endTick,
        });

        if (note.technique === 'HAMMER_ON' || note.technique === 'PULL_OFF') {
          const targetBeat = nextBeat && nextBeat.notes.some((nn) => nn.stringNumber === note.stringNumber)
            ? nextBeat
            : undefined;
          const endTick = targetBeat
            ? targetBeat.startTick
            : Math.min(beat.endTick, beat.startTick + DEFAULT_TICKS_PER_BEAT * 0.75);
          const x2 = (endTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
          if (x2 > x + 10) {
            const midX = (x + x2) * 0.5;
            const curveUp = sIdx <= 1;
            const ctrlY = curveUp ? y - 16 : y + 16;
            const arcY = curveUp ? y - 7 : y + 7;
            slurs.push({
              key: `hp_${key}`,
              d: `M ${x + 3} ${arcY} Q ${midX} ${ctrlY} ${x2 - 3} ${arcY}`,
              label: note.technique === 'HAMMER_ON' ? 'H' : 'P',
              labelX: midX,
              labelY: curveUp ? ctrlY + 1 : ctrlY + 10,
              isBend: false,
            });
          }
        } else if (note.technique === 'BEND') {
          const endX = x + 20;
          const peakY = y - 16;
          slurs.push({
            key: `bd_${key}`,
            d: `M ${x + 7} ${y - 2} Q ${x + 17} ${y - 4} ${endX} ${peakY}`,
            label: formatBendIntervalBadge(note.bendSemitones || 2, false),
            labelX: endX,
            labelY: peakY - 3,
            isBend: true,
          });
        }
      }
    }

    const totalTrackWidth = Math.max(
      viewportMetrics.width + 200,
      Math.ceil((maxTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT) + 240
    );

    const bars = barRanges.map((bar) => ({
      key: `bar_${bar.barIndex}`,
      x: (bar.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT,
    }));

    return { notes, slurs, bars, totalTrackWidth };
  }, [timeline, barRanges, stringCount, viewportMetrics.height, viewportMetrics.width]);

  // Reset cached note state labels whenever the rendered note list changes
  useEffect(() => {
    noteStateCacheRef.current.clear();
  }, [sceneData]);

  // Pure GPU-composited requestAnimationFrame scroll loop (zero React setState!)
  useEffect(() => {
    const notesList = sceneData.notes;
    const applyFrame = (nowMs: number) => {
      const clock = playbackClockRef.current;
      const trackEl = trackRef.current;
      if (!clock || !trackEl) return;

      const { tick } = clock.sample(nowMs);
      const translateX = playheadOffsetPx - (tick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
      trackEl.style.transform = `translate3d(${translateX.toFixed(2)}px, 0, 0)`;

      // Mutate data-state ONLY when a note crosses upcoming/active/played boundary
      const cache = noteStateCacheRef.current;
      const spans = noteSpanRefs.current;
      for (let i = 0; i < notesList.length; i++) {
        const n = notesList[i];
        let nextState: TabNoteState = 'upcoming';
        if (tick >= n.startTick && tick < n.endTick) {
          nextState = 'active';
        } else if (tick >= n.endTick) {
          nextState = 'played';
        }
        if (cache.get(n.key) !== nextState) {
          cache.set(n.key, nextState);
          const span = spans.get(n.key);
          if (span) span.dataset.state = nextState;
        }
      }
    };

    // Always draw one immediate frame on seek / pause / mount
    applyFrame(performance.now());

    if (!isPlaying) return;

    let rafId = 0;
    const loop = (nowMs: number) => {
      applyFrame(nowMs);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, playheadOffsetPx, sceneData, clockVersion, playbackClockRef]);

  return (
    <div
      className={`notedrop-tab-overlay notedrop-tab-overlay--${resolvedTheme}`}
      aria-label="Floating horizontal tablature"
    >
      {/* Left string labels (e B G D A E) */}
      <div className="notedrop-tab-labels" style={{ width: LABEL_COL_WIDTH }}>
        {Array.from({ length: stringCount }).map((_, sIdx) => (
          <span
            key={sIdx}
            className="notedrop-tab-label"
            style={{ top: lineY(sIdx) }}
          >
            {displayTabLabel(rawLabels[sIdx] ?? '', sIdx, stringCount)}
          </span>
        ))}
      </div>

      {/* Edge-faded viewport containing static lines, fixed playhead & GPU-scrolling track */}
      <div
        ref={viewportRef}
        className="notedrop-tab-viewport"
        style={{ left: LABEL_COL_WIDTH }}
      >
        {/* Static thin horizontal string lines */}
        <div className="notedrop-tab-strings">
          {Array.from({ length: stringCount }).map((_, sIdx) => (
            <div
              key={sIdx}
              className="notedrop-tab-string-line"
              style={{ top: lineY(sIdx) }}
            />
          ))}
        </div>

        {/* GPU-composited scrolling track (moved exclusively with translate3d) */}
        <div
          ref={trackRef}
          className="notedrop-tab-track"
          style={{ width: sceneData.totalTrackWidth }}
        >
          {/* Bar separator lines */}
          {sceneData.bars.map((bar) => (
            <div
              key={bar.key}
              className="notedrop-tab-barline"
              style={{
                left: bar.x,
                top: topLineY,
                height: Math.max(2, botLineY - topLineY),
              }}
            />
          ))}

          {/* Curved H/P slurs & horizontal bend arcs */}
          <svg
            className="notedrop-tab-svg"
            width={sceneData.totalTrackWidth}
            height={viewportMetrics.height}
            viewBox={`0 0 ${sceneData.totalTrackWidth} ${viewportMetrics.height}`}
          >
            {sceneData.slurs.map((slur) => (
              <g key={slur.key}>
                <path
                  d={slur.d}
                  fill="none"
                  className={slur.isBend ? 'notedrop-tab-bend' : 'notedrop-tab-slur'}
                />
                <text
                  x={slur.labelX}
                  y={slur.labelY}
                  textAnchor="middle"
                  className={slur.isBend ? 'notedrop-tab-bend-text' : 'notedrop-tab-slur-text'}
                >
                  {slur.label}
                </text>
              </g>
            ))}
          </svg>

          {/* Note digits (fixed box size -> zero layout shift when hitting playhead) */}
          {sceneData.notes.map((n) => (
            <span
              key={n.key}
              data-state="upcoming"
              className="notedrop-tab-note tabular-nums"
              style={{ left: n.x, top: n.y }}
              ref={(el) => {
                if (el) noteSpanRefs.current.set(n.key, el);
                else noteSpanRefs.current.delete(n.key);
              }}
            >
              {n.fretText}
            </span>
          ))}
        </div>

        {/* Fixed vertical amber playhead line with top/bottom tick marks */}
        <div
          className="notedrop-tab-playhead"
          style={{
            left: playheadOffsetPx,
            top: topLineY,
            height: Math.max(2, botLineY - topLineY),
          }}
        >
          <span className="notedrop-tab-playhead-tick notedrop-tab-playhead-tick--top" />
          <span className="notedrop-tab-playhead-tick notedrop-tab-playhead-tick--bot" />
        </div>
      </div>
    </div>
  );
});
