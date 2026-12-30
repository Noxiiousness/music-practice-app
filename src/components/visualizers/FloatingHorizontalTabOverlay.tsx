import { useEffect, useRef } from 'react';
import type { BarTickRange } from '../../engine/practiceModels';
import {
  computeHorizontalTabX,
  computeTabNoteOpacity,
} from '../../music/notedropGeometry';
import type { FretboardTrackTimeline } from '../../music/playAlongModels';
import { formatBendIntervalBadge } from '../../music/visualizerMath';
import type { ResolvedTheme } from '../../utils/practiceLayout';

const TICKS_PER_BEAT = 960;

interface FloatingHorizontalTabOverlayProps {
  timeline?: FretboardTrackTimeline;
  barRanges: BarTickRange[];
  currentTick: number;
  effectiveBpm: number;
  isPlaying: boolean;
  isBassFallback: boolean;
  resolvedTheme?: ResolvedTheme;
}

function displayTabLabel(raw: string, index: number, stringCount: number): string {
  if (stringCount === 6 && index === 0 && raw.toUpperCase() === 'E') return 'e';
  return raw;
}

export function FloatingHorizontalTabOverlay({
  timeline,
  barRanges,
  currentTick,
  effectiveBpm,
  isPlaying,
  isBassFallback,
  resolvedTheme = 'dark',
}: FloatingHorizontalTabOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    timeline,
    barRanges,
    currentTick,
    effectiveBpm,
    isPlaying,
    isBassFallback,
    resolvedTheme,
  });
  propsRef.current = {
    timeline,
    barRanges,
    currentTick,
    effectiveBpm,
    isPlaying,
    isBassFallback,
    resolvedTheme,
  };

  const clockRef = useRef({
    lastPropTick: currentTick,
    lastPropTimeMs: performance.now(),
    rafId: 0,
    kick: () => {},
  });

  useEffect(() => {
    clockRef.current.lastPropTick = currentTick;
    clockRef.current.lastPropTimeMs = performance.now();
    clockRef.current.kick();
  }, [currentTick, isPlaying, effectiveBpm, timeline, barRanges, resolvedTheme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clock = clockRef.current;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      clock.kick();
    };

    const drawFrame = (nowMs: number) => {
      const p = propsRef.current;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) {
        clock.rafId = 0;
        return;
      }

      // Smooth sub-tick interpolation while playing (clamped so pause/seek snaps cleanly)
      let displayTick = p.currentTick;
      if (p.isPlaying && p.effectiveBpm > 0) {
        const dtSec = Math.max(0, Math.min(0.28, (nowMs - clock.lastPropTimeMs) / 1000));
        const ticksPerSec = (p.effectiveBpm / 60) * TICKS_PER_BEAT;
        displayTick = clock.lastPropTick + dtSec * ticksPerSec;
      }

      ctx.clearRect(0, 0, width, height);

      const stringCount = p.timeline?.stringCount ?? (p.isBassFallback ? 4 : 6);
      const rawLabels = p.timeline?.tuningLabels ?? (p.isBassFallback ? ['G', 'D', 'A', 'E'] : ['E', 'B', 'G', 'D', 'A', 'E']);

      const topPad = 24;
      const botPad = 22;
      const staffH = Math.max(48, height - topPad - botPad);
      const lineY = (sIdx: number) =>
        stringCount <= 1 ? topPad + staffH * 0.5 : topPad + (sIdx / (stringCount - 1)) * staffH;

      const labelX = 14;
      const lineStartX = 28;
      const lineEndX = width - 8;
      const playheadX = Math.round(lineStartX + (lineEndX - lineStartX) * 0.24);
      const pixelsPerBeat = Math.max(52, Math.min(92, (lineEndX - playheadX) / 4.2));
      const fadeLeftPx = Math.max(42, playheadX - lineStartX);
      const fadeRightStartX = width - Math.max(56, width * 0.14);

      const isLight = p.resolvedTheme === 'light';
      const lineRgb = isLight ? '71, 85, 105' : '148, 163, 184';
      const labelColor = isLight ? 'rgba(51, 65, 85, 0.85)' : 'rgba(203, 213, 225, 0.78)';
      const upcomingColor = isLight ? '#1e293b' : '#e2e8f0';
      const activeColor = isLight ? '#d97706' : '#f5a623';
      const slurMutedColor = isLight ? 'rgba(51, 65, 85, 0.72)' : 'rgba(203, 213, 225, 0.72)';
      const slurActiveColor = isLight ? '#b45309' : '#fbbf24';

      // 1. Thin crisp horizontal string lines fading gently out on both edges
      for (let sIdx = 0; sIdx < stringCount; sIdx++) {
        const y = lineY(sIdx);
        const grad = ctx.createLinearGradient(lineStartX, y, lineEndX, y);
        grad.addColorStop(0, `rgba(${lineRgb}, 0)`);
        grad.addColorStop(0.08, `rgba(${lineRgb}, 0.28)`);
        grad.addColorStop(0.86, `rgba(${lineRgb}, 0.28)`);
        grad.addColorStop(1, `rgba(${lineRgb}, 0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lineStartX, y);
        ctx.lineTo(lineEndX, y);
        ctx.stroke();

        // String label on left edge (e B G D A E)
        ctx.fillStyle = labelColor;
        ctx.font = '600 10.5px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayTabLabel(rawLabels[sIdx] ?? '', sIdx, stringCount), labelX, y + 0.5);
      }

      // 2. Subtle scrolling bar lines
      const topLineY = lineY(0);
      const botLineY = lineY(stringCount - 1);
      for (const bar of p.barRanges) {
        const bx = computeHorizontalTabX(bar.startTick, displayTick, playheadX, pixelsPerBeat, TICKS_PER_BEAT);
        if (bx < lineStartX || bx > lineEndX) continue;
        const alpha = computeTabNoteOpacity(bx, playheadX, fadeLeftPx, fadeRightStartX, width) * 0.45;
        if (alpha <= 0.02) continue;
        ctx.strokeStyle = `rgba(${lineRgb}, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, topLineY);
        ctx.lineTo(bx, botLineY);
        ctx.stroke();
      }

      // 3. Fixed vertical amber playhead line with top/bottom tick marks
      ctx.save();
      const phGlow = ctx.createLinearGradient(playheadX - 10, 0, playheadX + 10, 0);
      phGlow.addColorStop(0, 'rgba(245, 166, 35, 0)');
      phGlow.addColorStop(0.5, isLight ? 'rgba(217, 119, 6, 0.14)' : 'rgba(245, 166, 35, 0.18)');
      phGlow.addColorStop(1, 'rgba(245, 166, 35, 0)');
      ctx.fillStyle = phGlow;
      ctx.fillRect(playheadX - 10, topLineY - 8, 20, botLineY - topLineY + 16);

      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, topLineY);
      ctx.lineTo(playheadX, botLineY);
      ctx.stroke();

      // Tick marks above high e and below low E
      ctx.fillStyle = activeColor;
      ctx.beginPath();
      ctx.roundRect(playheadX - 1.5, topLineY - 7, 3, 6, 1.5);
      ctx.roundRect(playheadX - 1.5, botLineY + 1, 3, 6, 1.5);
      ctx.fill();
      ctx.restore();

      // 4. Collect visible beats & render H/P slurs + bend curves + fret numbers
      const beats = p.timeline?.beats ?? [];
      for (let bIdx = 0; bIdx < beats.length; bIdx++) {
        const beat = beats[bIdx];
        const x = computeHorizontalTabX(beat.startTick, displayTick, playheadX, pixelsPerBeat, TICKS_PER_BEAT);
        if (x < lineStartX - 24 || x > width + 32) continue;

        const isActive =
          (displayTick >= beat.startTick && displayTick < beat.endTick) ||
          Math.abs(x - playheadX) <= 10;
        const opacity = isActive ? 1 : computeTabNoteOpacity(x, playheadX, fadeLeftPx, fadeRightStartX, width);
        if (opacity <= 0.02) continue;

        const nextBeat = beats[bIdx + 1];

        for (const note of beat.notes) {
          const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
          const y = lineY(sIdx);
          const fretText = String(note.fret);

          // Curved H/P slur horizontally above/below fret number
          if (note.technique === 'HAMMER_ON' || note.technique === 'PULL_OFF') {
            const targetBeat = nextBeat && nextBeat.notes.some((nn) => nn.stringNumber === note.stringNumber)
              ? nextBeat
              : undefined;
            const endTick = targetBeat ? targetBeat.startTick : Math.min(beat.endTick, beat.startTick + TICKS_PER_BEAT * 0.75);
            const x2 = computeHorizontalTabX(endTick, displayTick, playheadX, pixelsPerBeat, TICKS_PER_BEAT);
            if (x2 > x + 10) {
              const midX = (x + x2) * 0.5;
              const curveUp = sIdx <= 1;
              const ctrlY = curveUp ? y - 15 : y + 15;
              const arcStartY = curveUp ? y - 7 : y + 7;

              ctx.save();
              ctx.globalAlpha = Math.max(0.2, opacity * 0.9);
              ctx.strokeStyle = isActive ? slurActiveColor : slurMutedColor;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(x + 2, arcStartY);
              ctx.quadraticCurveTo(midX, ctrlY, x2 - 2, arcStartY);
              ctx.stroke();

              ctx.fillStyle = isActive ? activeColor : labelColor;
              ctx.font = '700 8px Inter, system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = curveUp ? 'bottom' : 'top';
              ctx.fillText(note.technique === 'HAMMER_ON' ? 'H' : 'P', midX, curveUp ? ctrlY + 1 : ctrlY - 1);
              ctx.restore();
            }
          }

          // Clean horizontal upward bend curve
          if (note.technique === 'BEND') {
            const endX = x + 18;
            const peakY = y - 15;
            ctx.save();
            ctx.globalAlpha = Math.max(0.25, opacity);
            ctx.strokeStyle = isActive ? slurActiveColor : 'rgba(217, 119, 6, 0.72)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(x + 5, y - 2);
            ctx.quadraticCurveTo(x + 15, y - 4, endX, peakY);
            ctx.stroke();

            ctx.fillStyle = isActive ? activeColor : labelColor;
            ctx.font = '700 7.5px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(formatBendIntervalBadge(note.bendSemitones || 2, false), endX, peakY - 1);
            ctx.restore();
          }

          // Erase tiny segment of the horizontal string line behind the digit for TRUE transparency
          ctx.save();
          ctx.font = isActive
            ? '700 13px Inter, system-ui, sans-serif'
            : '600 11.5px Inter, system-ui, sans-serif';
          const tw = Math.max(10, ctx.measureText(fretText).width + 6);
          ctx.clearRect(x - tw * 0.5, y - 5, tw, 10);
          ctx.restore();

          // Soft amber halo on active playhead note
          if (isActive) {
            ctx.save();
            const halo = ctx.createRadialGradient(x, y, 1, x, y, 13);
            halo.addColorStop(0, 'rgba(245, 166, 35, 0.52)');
            halo.addColorStop(1, 'rgba(245, 166, 35, 0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(x, y, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Fret number
          ctx.save();
          ctx.globalAlpha = opacity;
          ctx.fillStyle = isActive ? activeColor : upcomingColor;
          ctx.font = isActive
            ? '700 13px Inter, system-ui, sans-serif'
            : '600 11.5px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(fretText, x, y + 0.5);
          ctx.restore();
        }
      }

      if (p.isPlaying) {
        clock.rafId = requestAnimationFrame(drawFrame);
      } else {
        clock.rafId = 0;
      }
    };

    clock.kick = () => {
      if (!clock.rafId) {
        clock.rafId = requestAnimationFrame(drawFrame);
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    return () => {
      observer.disconnect();
      if (clock.rafId) cancelAnimationFrame(clock.rafId);
      clock.rafId = 0;
    };
  }, []);

  return (
    <div className="notedrop-tab-overlay" aria-label="Floating horizontal tablature">
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
