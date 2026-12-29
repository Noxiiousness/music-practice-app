import { useEffect, useRef } from 'react';
import {
  ALL_DRUM_LANES,
  DRUM_LANE_META,
  type DrumLane,
  type DrumTrackTimeline,
} from '../../music/playAlongModels';

const HIT_WINDOW_TICKS = 140;
const SHOCKWAVE_MS = 280;

interface DrumHighwayCanvasProps {
  timeline?: DrumTrackTimeline;
  currentTick: number;
  effectiveBpm: number;
  isPlaying: boolean;
  lookaheadBeats: number;
  enabledLanes: DrumLane[];
}

export function DrumHighwayCanvas({
  timeline,
  currentTick,
  effectiveBpm,
  isPlaying,
  lookaheadBeats,
  enabledLanes,
}: DrumHighwayCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ timeline, currentTick, effectiveBpm, isPlaying, lookaheadBeats, enabledLanes });
  propsRef.current = { timeline, currentTick, effectiveBpm, isPlaying, lookaheadBeats, enabledLanes };

  const animRef = useRef({
    displayTick: currentTick,
    shockwaves: new Map<DrumLane, number>(),
    lastHitTick: new Map<DrumLane, number>(),
    rafId: 0,
    prevTime: 0,
    kick: () => {},
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const anim = animRef.current;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      anim.kick();
    };

    const drawFrame = (nowMs: number) => {
      const p = propsRef.current;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) {
        anim.rafId = 0;
        return;
      }

      const dtSec = anim.prevTime > 0 ? Math.min(0.05, Math.max(0, (nowMs - anim.prevTime) / 1000)) : 0;
      anim.prevTime = nowMs;

      if (p.isPlaying) {
        const ticksPerSec = (Math.max(10, p.effectiveBpm) / 60) * 960;
        const predicted = anim.displayTick + ticksPerSec * dtSec;
        const delta = p.currentTick - predicted;
        anim.displayTick = Math.abs(delta) > 480 ? p.currentTick : predicted + delta * 0.18;
      } else {
        anim.displayTick = p.currentTick;
      }

      const renderTick = anim.displayTick;
      const lookaheadTicks = Math.max(1, p.lookaheadBeats) * 960;
      const lanes = p.enabledLanes.length > 0 ? p.enabledLanes : ALL_DRUM_LANES;
      const laneW = width / lanes.length;
      const hitLineY = height * 0.78;
      const topY = 8;

      const visibleHits = (p.timeline?.hits ?? []).filter((h) => {
        if (!lanes.includes(h.lane)) return false;
        const dt = h.startTick - renderTick;
        return dt >= -HIT_WINDOW_TICKS && dt <= lookaheadTicks;
      });

      const activeLanes = new Set<DrumLane>();
      for (const h of visibleHits) {
        const dt = h.startTick - renderTick;
        if (dt >= -HIT_WINDOW_TICKS && dt <= HIT_WINDOW_TICKS) {
          activeLanes.add(h.lane);
        }
        if (dt >= -60 && dt <= 120) {
          const prev = anim.lastHitTick.get(h.lane);
          if (prev === undefined || Math.abs(prev - h.startTick) > 10) {
            anim.lastHitTick.set(h.lane, h.startTick);
            anim.shockwaves.set(h.lane, nowMs);
          }
        }
      }

      ctx.clearRect(0, 0, width, height);
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#0F172A');
      bg.addColorStop(1, '#070A12');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 12);
      ctx.fill();

      // Scrolling beat grid
      const gridStep = 960;
      let gTick = Math.floor(renderTick / gridStep) * gridStep;
      while (gTick <= renderTick + lookaheadTicks) {
        const ratio = (gTick - renderTick) / lookaheadTicks;
        if (ratio >= 0 && ratio <= 1) {
          const y = hitLineY - ratio * (hitLineY - topY);
          const isMeasure = gTick % (gridStep * 4) === 0;
          ctx.strokeStyle = `rgba(255,255,255,${isMeasure ? 0.16 : 0.07})`;
          ctx.lineWidth = isMeasure ? 2 : 1.1;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        gTick += gridStep;
      }

      let hasShockwave = false;
      lanes.forEach((lane, idx) => {
        const x = idx * laneW;
        const meta = DRUM_LANE_META[lane];
        const struckAt = anim.shockwaves.get(lane) ?? -9999;
        const elapsed = nowMs - struckAt;
        const fade = elapsed >= 0 && elapsed < SHOCKWAVE_MS ? 1 - elapsed / SHOCKWAVE_MS : 0;
        if (fade > 0) hasShockwave = true;

        if (idx % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.025)';
          ctx.fillRect(x, 0, laneW, height);
        }
        if (idx > 0) {
          ctx.strokeStyle = 'rgba(51,65,85,0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }

        const beamAlpha = Math.max(activeLanes.has(lane) ? 0.28 : 0, fade * 0.34);
        if (beamAlpha > 0.01) {
          const beam = ctx.createLinearGradient(0, topY, 0, hitLineY);
          beam.addColorStop(0, 'rgba(0,0,0,0)');
          beam.addColorStop(1, `${meta.color}${Math.round(beamAlpha * 255).toString(16).padStart(2, '0')}`);
          ctx.fillStyle = beam;
          ctx.fillRect(x + 2, topY, laneW - 4, hitLineY - topY);
        }
      });

      // Hit line
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(0, hitLineY);
      ctx.lineTo(width, hitLineY);
      ctx.stroke();

      // Falling drum pills
      for (const hit of visibleHits) {
        const idx = lanes.indexOf(hit.lane);
        if (idx < 0) continue;
        const ratio = Math.max(-0.06, Math.min(1, (hit.startTick - renderTick) / lookaheadTicks));
        const cy = hitLineY - ratio * (hitLineY - topY);
        const col = DRUM_LANE_META[hit.lane].color;
        const padW = Math.max(16, laneW * 0.78);
        const padH = 13;
        const left = idx * laneW + (laneW - padW) / 2;

        ctx.fillStyle = `${col}55`;
        ctx.beginPath();
        ctx.roundRect(left - 2.5, cy - padH / 2 - 2.5, padW + 5, padH + 5, 8);
        ctx.fill();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(left, cy - padH / 2, padW, padH, 6);
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.roundRect(left + 5, cy - 2, Math.max(4, padW - 10), 4, 2);
        ctx.fill();
      }

      // Pads + expanding shockwave rings
      lanes.forEach((lane, idx) => {
        const meta = DRUM_LANE_META[lane];
        const struckAt = anim.shockwaves.get(lane) ?? -9999;
        const elapsed = nowMs - struckAt;
        const prog = elapsed >= 0 && elapsed < SHOCKWAVE_MS ? elapsed / SHOCKWAVE_MS : null;
        const lit = activeLanes.has(lane) || (prog !== null && prog < 0.55);

        const padW = Math.max(18, laneW * 0.82);
        const padH = 22;
        const left = idx * laneW + (laneW - padW) / 2;
        const top = hitLineY + 6 + (lit ? 2 : 0);
        const cx = left + padW / 2;
        const cy = top + padH / 2;

        if (prog !== null) {
          const alpha = 1 - prog;
          ctx.strokeStyle = meta.color;
          ctx.globalAlpha = alpha * 0.72;
          ctx.lineWidth = 3 * (1 - prog * 0.5);
          ctx.beginPath();
          ctx.arc(cx, cy, padW * (0.28 + prog * 0.55), 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.globalAlpha = alpha * 0.52;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, padW * (0.18 + prog * 0.35), 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = lit ? meta.color : `${meta.color}38`;
        ctx.beginPath();
        ctx.roundRect(left, top, padW, padH, 7);
        ctx.fill();

        ctx.strokeStyle = lit ? 'rgba(255,255,255,0.92)' : meta.color;
        ctx.lineWidth = lit ? 2 : 1.4;
        ctx.stroke();

        ctx.fillStyle = lit ? '#FFFFFF' : '#E2E8F0';
        ctx.font = '700 9px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.shortLabel, cx, cy + 0.5);
      });

      if (p.isPlaying || hasShockwave) {
        anim.rafId = requestAnimationFrame(drawFrame);
      } else {
        anim.rafId = 0;
      }
    };

    anim.kick = () => {
      if (!anim.rafId) {
        anim.prevTime = 0;
        anim.rafId = requestAnimationFrame(drawFrame);
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    return () => {
      observer.disconnect();
      if (anim.rafId) cancelAnimationFrame(anim.rafId);
      anim.rafId = 0;
    };
  }, []);

  useEffect(() => {
    animRef.current.kick();
  }, [timeline, currentTick, effectiveBpm, isPlaying, lookaheadBeats, enabledLanes]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
