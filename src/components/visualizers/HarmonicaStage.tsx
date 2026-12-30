import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { BarTickRange } from '../../engine/practiceModels';
import {
  extractHarmonicaEventsFromTimeline,
  formatHarmonicaTechniqueBadge,
  getHarmonicaHoleInfo,
  HARMONICA_KEYS,
} from '../../music/harmonicaMapping';
import { DEFAULT_TICKS_PER_BEAT, type PlaybackClock } from '../../music/playbackClock';
import type { TrackPlayAlongTimeline } from '../../music/playAlongModels';
import { computeNeckLookaheadTicks } from '../../music/threeNeckMath';
import type { HarmonicaKey, UkuleleTuningMode } from '../../storage/db';
import type { ResolvedTheme } from '../../utils/practiceLayout';

const PIXELS_PER_BEAT = 76;

interface HarmonicaStageProps {
  timeline?: TrackPlayAlongTimeline;
  barRanges: BarTickRange[];
  playbackClockRef: RefObject<PlaybackClock>;
  clockVersion: number;
  effectiveBpm: number;
  isPlaying: boolean;
  resolvedTheme?: ResolvedTheme;
  harmonicaKey: HarmonicaKey;
  onHarmonicaKeyChange?: (key: HarmonicaKey) => void;
  ukuleleTuningMode?: UkuleleTuningMode;
  showUpcomingNotes?: boolean;
  upcomingNoteIntensity?: number;
  upcomingLookAheadSec?: number;
}

type TabNoteState = 'upcoming' | 'active' | 'played';

export function HarmonicaStage({
  timeline,
  barRanges,
  playbackClockRef,
  clockVersion,
  effectiveBpm,
  isPlaying,
  resolvedTheme = 'dark',
  harmonicaKey,
  onHarmonicaKeyChange,
  ukuleleTuningMode = 'HIGH_G',
  showUpcomingNotes = true,
  upcomingNoteIntensity = 0.7,
  upcomingLookAheadSec = 1.5,
}: HarmonicaStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const noteSpanRefs = useRef<Map<number, HTMLSpanElement>>(new Map());
  const noteStateCacheRef = useRef<Map<number, TabNoteState>>(new Map());
  const holeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const topBadgeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const botBadgeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const statusPillRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(340);

  const propsRef = useRef({
    effectiveBpm,
    showUpcomingNotes,
    upcomingNoteIntensity,
    upcomingLookAheadSec,
  });
  propsRef.current = {
    effectiveBpm,
    showUpcomingNotes,
    upcomingNoteIntensity,
    upcomingLookAheadSec,
  };

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 20) setViewportWidth((prev) => (Math.abs(prev - w) < 1 ? prev : w));
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    sync();
    return () => observer.disconnect();
  }, []);

  const events = useMemo(
    () => extractHarmonicaEventsFromTimeline(timeline, harmonicaKey, ukuleleTuningMode),
    [timeline, harmonicaKey, ukuleleTuningMode]
  );

  const holeInfos = useMemo(
    () => Array.from({ length: 10 }, (_, idx) => getHarmonicaHoleInfo(idx + 1, harmonicaKey)),
    [harmonicaKey]
  );

  const playheadOffsetPx = Math.round(viewportWidth * 0.28);

  const tabLayout = useMemo(() => {
    let maxTick = 0;
    for (const bar of barRanges) {
      if (bar.endTick > maxTick) maxTick = bar.endTick;
    }
    const items = events.map((evt, idx) => ({
      idx,
      x: (evt.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT,
      startTick: evt.startTick,
      endTick: evt.endTick,
      mapped: evt.mapped,
    }));
    if (events.length > 0 && events[events.length - 1].endTick > maxTick) {
      maxTick = events[events.length - 1].endTick;
    }
    const bars = barRanges.map((b) => ({
      key: `hb_${b.barIndex}`,
      x: (b.startTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT,
    }));
    const totalWidth = Math.max(
      viewportWidth + 240,
      Math.ceil((maxTick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT) + 260
    );
    return { items, bars, totalWidth };
  }, [events, barRanges, viewportWidth]);

  useEffect(() => {
    noteStateCacheRef.current.clear();
  }, [tabLayout]);

  // Unified 60/120fps rAF loop driving BOTH the GPU-composited tab strip
  // and the 10-hole comb blow/draw/upcoming indicators (zero setState!).
  useEffect(() => {
    const items = tabLayout.items;
    let prevStatusText = '__init__';

    const applyFrame = (nowMs: number) => {
      const clock = playbackClockRef.current;
      const trackEl = trackRef.current;
      if (!clock) return;

      const { tick } = clock.sample(nowMs);
      if (trackEl) {
        const tx = playheadOffsetPx - (tick / DEFAULT_TICKS_PER_BEAT) * PIXELS_PER_BEAT;
        trackEl.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0)`;
      }

      // 1. Update scrolling tab pill states only on boundary crossings
      const cache = noteStateCacheRef.current;
      const spans = noteSpanRefs.current;
      let activeItem: (typeof items)[number] | undefined;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let state: TabNoteState = 'upcoming';
        if (tick >= item.startTick && tick < item.endTick) {
          state = 'active';
          activeItem = item;
        } else if (tick >= item.endTick) {
          state = 'played';
        }
        if (cache.get(item.idx) !== state) {
          cache.set(item.idx, state);
          const span = spans.get(item.idx);
          if (span) span.dataset.state = state;
        }
      }

      if (!activeItem && tick === 0 && items.length > 0) {
        activeItem = items[0];
      }

      // 2. Compute upcoming preview hole within look-ahead window
      const p = propsRef.current;
      const lookaheadTicks = p.showUpcomingNotes
        ? computeNeckLookaheadTicks(p.effectiveBpm, p.upcomingLookAheadSec, DEFAULT_TICKS_PER_BEAT)
        : 0;
      let upcomingItem: (typeof items)[number] | undefined;
      let upcomingAlpha = 0;
      if (p.showUpcomingNotes && lookaheadTicks > 0) {
        const next = items.find((it) => it.startTick > tick && it.startTick - tick <= lookaheadTicks);
        if (next && (!activeItem || next.mapped.hole !== activeItem.mapped.hole || next.mapped.breath !== activeItem.mapped.breath)) {
          upcomingItem = next;
          const progress = Math.max(0, Math.min(1, 1 - (next.startTick - tick) / lookaheadTicks));
          const intensity = Math.max(0.2, Math.min(1.0, p.upcomingNoteIntensity));
          upcomingAlpha = intensity * (0.25 + 0.75 * progress);
        }
      }

      // 3. Apply live DOM styling to holes 1..10
      for (let h = 1; h <= 10; h++) {
        const idx = h - 1;
        const holeEl = holeRefs.current[idx];
        const topEl = topBadgeRefs.current[idx];
        const botEl = botBadgeRefs.current[idx];
        if (!holeEl || !topEl || !botEl) continue;

        if (activeItem && activeItem.mapped.hole === h) {
          const isBlow = activeItem.mapped.breath === 'BLOW';
          holeEl.dataset.mode = isBlow ? 'blow' : 'draw';
          holeEl.style.setProperty('--hole-preview-alpha', '1');
          topEl.textContent = isBlow ? `↑ ${activeItem.mapped.tabLabel}` : '';
          topEl.dataset.active = isBlow ? 'true' : 'false';
          botEl.textContent = !isBlow ? `↓ ${activeItem.mapped.tabLabel}` : '';
          botEl.dataset.active = !isBlow ? 'true' : 'false';
        } else if (upcomingItem && upcomingItem.mapped.hole === h) {
          const isBlow = upcomingItem.mapped.breath === 'BLOW';
          holeEl.dataset.mode = isBlow ? 'upcoming-blow' : 'upcoming-draw';
          holeEl.style.setProperty('--hole-preview-alpha', upcomingAlpha.toFixed(3));
          topEl.textContent = isBlow ? upcomingItem.mapped.tabLabel : '';
          topEl.dataset.active = 'false';
          botEl.textContent = !isBlow ? upcomingItem.mapped.tabLabel : '';
          botEl.dataset.active = 'false';
        } else {
          holeEl.dataset.mode = 'idle';
          holeEl.style.setProperty('--hole-preview-alpha', '0');
          topEl.textContent = '';
          topEl.dataset.active = 'false';
          botEl.textContent = '';
          botEl.dataset.active = 'false';
        }
      }

      // 4. Update subtle bend / overblow / out-of-range status badge
      const statusEl = statusPillRef.current;
      if (statusEl) {
        const badgeText = activeItem ? (formatHarmonicaTechniqueBadge(activeItem.mapped) ?? '') : '';
        if (badgeText !== prevStatusText) {
          prevStatusText = badgeText;
          statusEl.textContent = badgeText;
          statusEl.style.opacity = badgeText ? '1' : '0';
          statusEl.dataset.warn = activeItem?.mapped.isOutOfRange ? 'true' : 'false';
        }
      }
    };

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
  }, [isPlaying, playheadOffsetPx, tabLayout, clockVersion, playbackClockRef]);

  return (
    <div className={`harmonica-stage harmonica-stage--${resolvedTheme}`}>
      {/* Compact scrolling Harmonica Tab Strip (GPU-accelerated translate3d) */}
      <div className="harmonica-tab-strip" aria-label="Scrolling harmonica tab">
        <div ref={viewportRef} className="harmonica-tab-viewport">
          <div className="harmonica-tab-centerline" />
          <div
            ref={trackRef}
            className="harmonica-tab-track"
            style={{ width: tabLayout.totalWidth }}
          >
            {tabLayout.bars.map((bar) => (
              <div
                key={bar.key}
                className="harmonica-tab-barline"
                style={{ left: bar.x }}
              />
            ))}
            {tabLayout.items.map((item) => (
              <span
                key={item.idx}
                className="harmonica-tab-note tabular-nums"
                data-breath={item.mapped.breath}
                data-state="upcoming"
                style={{ left: item.x }}
                ref={(el) => {
                  if (el) noteSpanRefs.current.set(item.idx, el);
                  else noteSpanRefs.current.delete(item.idx);
                }}
              >
                {item.mapped.tabLabel}
              </span>
            ))}
          </div>
          <div className="harmonica-tab-playhead" style={{ left: playheadOffsetPx }} />
        </div>
      </div>

      {/* Responsive 2D 10-Hole Metallic Diatonic Harmonica Comb */}
      <div className="harmonica-comb-wrap">
        <div className="harmonica-badges-row" aria-hidden="true">
          {Array.from({ length: 10 }, (_, idx) => (
            <div
              key={`top_${idx}`}
              className="harmonica-dir-badge harmonica-dir-badge--blow tabular-nums"
              data-active="false"
              ref={(el) => { topBadgeRefs.current[idx] = el; }}
            />
          ))}
        </div>

        <div className="harmonica-body" role="img" aria-label={`10-hole diatonic harmonica in key of ${harmonicaKey}`}>
          {/* Top metallic silver coverplate */}
          <div className="harmonica-cover harmonica-cover--top">
            <span className="harmonica-screw" />
            <span className="harmonica-engrave">DIATONIC • KEY OF {harmonicaKey}</span>
            <span className="harmonica-screw" />
          </div>

          {/* 10 numbered recessed holes */}
          <div className="harmonica-holes-grid">
            {holeInfos.map((info, idx) => (
              <div
                key={idx}
                className="harmonica-hole-cell"
                data-mode="idle"
                title={`Hole ${idx + 1}: Blow ${info.blowNote} / Draw ${info.drawNote}`}
                ref={(el) => { holeRefs.current[idx] = el; }}
              >
                <span className="harmonica-hole-num tabular-nums">{idx + 1}</span>
                <span className="harmonica-hole-slot" />
              </div>
            ))}
          </div>

          {/* Bottom metallic silver coverplate */}
          <div className="harmonica-cover harmonica-cover--bottom">
            <span className="harmonica-legend harmonica-legend--blow">↑ Blow (+N)</span>
            <span className="harmonica-legend harmonica-legend--draw">↓ Draw (-N)</span>
          </div>
        </div>

        <div className="harmonica-badges-row" aria-hidden="true">
          {Array.from({ length: 10 }, (_, idx) => (
            <div
              key={`bot_${idx}`}
              className="harmonica-dir-badge harmonica-dir-badge--draw tabular-nums"
              data-active="false"
              ref={(el) => { botBadgeRefs.current[idx] = el; }}
            />
          ))}
        </div>

        {/* Subtle bend / overblow / out-of-range indicator */}
        <div
          ref={statusPillRef}
          className="harmonica-status-pill"
          data-warn="false"
          style={{ opacity: 0 }}
        />

        {events.length === 0 && (
          <div className="harmonica-empty-hint">
            Load a melody track (.gp, .musicxml, or .mid) to map notes to holes 1–10.
          </div>
        )}
      </div>

      {/* Compact persisted Harmonica Key selector bar */}
      {onHarmonicaKeyChange && (
        <div className="harmonica-key-bar" role="group" aria-label="Harmonica key">
          <span className="harmonica-key-label">Key</span>
          {HARMONICA_KEYS.map((k) => (
            <button
              key={k}
              className={`harmonica-key-btn ${harmonicaKey === k ? 'active' : ''}`}
              onClick={() => onHarmonicaKeyChange(k)}
            >
              {k}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
