import { useEffect, useRef } from 'react';
import {
  PIANO_KEY_RANGES,
  type PianoHand,
  type PianoTrackTimeline,
} from '../../music/playAlongModels';
import { midiNoteName } from '../../music/playAlongExtractor';
import { stepCriticallyDampedSpring } from '../../music/visualizerMath';
import type { PianoKeyCount, PianoSplitMode } from '../../storage/db';

const LEFT_HAND_COLOR = '#F59E0B';
const RIGHT_HAND_COLOR = '#3B82F6';
const FALLING_LOOKAHEAD_TICKS = 2400;
const KEY_GLOW_DECAY_MS = 240;

function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

interface PianoCanvasProps {
  timeline?: PianoTrackTimeline;
  currentTick: number;
  splitMode: PianoSplitMode;
  keyCount: PianoKeyCount;
  showKeyLabels: boolean;
  showFallingNotes: boolean;
  isPlaying: boolean;
}

export function PianoCanvas({
  timeline,
  currentTick,
  splitMode,
  keyCount,
  showKeyLabels,
  showFallingNotes,
  isPlaying,
}: PianoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ timeline, currentTick, splitMode, keyCount, showKeyLabels, showFallingNotes, isPlaying });
  propsRef.current = { timeline, currentTick, splitMode, keyCount, showKeyLabels, showFallingNotes, isPlaying };

  const animRef = useRef({
    scrollX: 0,
    scrollVel: 0,
    keyLastActiveMs: new Map<number, number>(),
    keyLastHand: new Map<number, PianoHand>(),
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

      const dtSec = anim.prevTime > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - anim.prevTime) / 1000)) : 1 / 60;
      anim.prevTime = nowMs;

      const range = PIANO_KEY_RANGES[p.keyCount];
      const whiteKeys: number[] = [];
      const whiteIndexByMidi = new Map<number, number>();
      for (let m = range.minMidi; m <= range.maxMidi; m++) {
        if (!isBlackKey(m)) {
          whiteIndexByMidi.set(m, whiteKeys.length);
          whiteKeys.push(m);
        }
      }

      const handFilter = (hand: PianoHand) =>
        p.splitMode === 'BOTH' || (p.splitMode === 'LEFT_ONLY' ? hand === 'LEFT' : hand === 'RIGHT');

      const allNotes = p.timeline?.notes ?? [];
      const activeNotes = allNotes.filter(
        (n) => p.currentTick >= n.startTick && p.currentTick < n.endTick && handFilter(n.hand)
      );
      const activeByMidi = new Map(activeNotes.map((n) => [n.midiNote, n]));
      for (const n of activeNotes) {
        anim.keyLastActiveMs.set(n.midiNote, nowMs);
        anim.keyLastHand.set(n.midiNote, n.hand);
      }

      const whiteW = whiteKeys.length <= 22 ? Math.max(22, width / whiteKeys.length) : Math.max(26, Math.min(36, width / 22));
      const totalW = whiteW * whiteKeys.length;
      const maxScroll = Math.max(0, totalW - width);

      const focusMidi = activeNotes.length > 0
        ? activeNotes.reduce((acc, n) => acc + n.midiNote, 0) / activeNotes.length
        : 60;
      const focusIdx = whiteKeys.findIndex((m) => m >= Math.round(focusMidi));
      const targetScroll = maxScroll === 0
        ? 0
        : Math.max(0, Math.min(maxScroll, (focusIdx >= 0 ? focusIdx : whiteKeys.length / 2) * whiteW - width / 2 + whiteW / 2));

      const scrollSpring = stepCriticallyDampedSpring(anim.scrollX, anim.scrollVel, targetScroll, dtSec, 90);
      anim.scrollX = scrollSpring.value;
      anim.scrollVel = scrollSpring.velocity;

      const offsetX = totalW < width ? (width - totalW) / 2 : -anim.scrollX;
      const runwayH = p.showFallingNotes ? height * 0.38 : 0;
      const keyTop = runwayH;
      const keyH = Math.max(24, height - keyTop);
      const blackW = whiteW * 0.62;
      const blackH = keyH * 0.58;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#0A0F1C';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 12);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 12);
      ctx.clip();
      ctx.translate(offsetX, 0);

      // 1. Falling-note anticipation runway
      if (p.showFallingNotes && runwayH > 12) {
        const bg = ctx.createLinearGradient(0, 0, 0, runwayH);
        bg.addColorStop(0, '#070B14');
        bg.addColorStop(1, '#0F172A');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, totalW, runwayH);

        // Octave guide lines
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        whiteKeys.forEach((midi, idx) => {
          if (midi % 12 === 0) {
            ctx.beginPath();
            ctx.moveTo(idx * whiteW, 0);
            ctx.lineTo(idx * whiteW, runwayH);
            ctx.stroke();
          }
        });

        const upcoming = allNotes.filter(
          (n) => n.endTick >= p.currentTick && n.startTick <= p.currentTick + FALLING_LOOKAHEAD_TICKS && handFilter(n.hand)
        );
        for (const note of upcoming) {
          let tx = 0;
          let tw = 0;
          if (!isBlackKey(note.midiNote)) {
            const idx = whiteIndexByMidi.get(note.midiNote);
            if (idx === undefined) continue;
            tx = idx * whiteW + 2;
            tw = Math.max(5, whiteW - 4);
          } else {
            const prevIdx = whiteIndexByMidi.get(note.midiNote - 1);
            if (prevIdx === undefined) continue;
            tx = (prevIdx + 1) * whiteW - blackW / 2 + 1.5;
            tw = Math.max(4, blackW - 3);
          }

          const sr = Math.max(0, Math.min(1, (note.startTick - p.currentTick) / FALLING_LOOKAHEAD_TICKS));
          const er = Math.max(0, Math.min(1, (note.endTick - p.currentTick) / FALLING_LOOKAHEAD_TICKS));
          const by = keyTop - sr * runwayH;
          const ty = keyTop - er * runwayH;
          const th = Math.max(6, by - ty);
          const col = note.hand === 'LEFT' ? LEFT_HAND_COLOR : RIGHT_HAND_COLOR;

          const tg = ctx.createLinearGradient(0, ty, 0, by);
          tg.addColorStop(0, `${col}55`);
          tg.addColorStop(1, col);
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.roundRect(tx, ty, tw, th, 4);
          ctx.fill();

          if (sr <= 0.04) {
            ctx.fillStyle = 'rgba(255,255,255,0.82)';
            ctx.fillRect(tx, keyTop - 4, tw, 4);
          }
        }

        // Red felt rail
        ctx.fillStyle = '#991B1B';
        ctx.fillRect(0, keyTop - 2, totalW, 3);
      }

      let hasDecay = false;
      const getGlow = (midi: number) => {
        if (activeByMidi.has(midi)) return 1;
        const last = anim.keyLastActiveMs.get(midi);
        if (last === undefined) return 0;
        const elapsed = nowMs - last;
        if (elapsed >= 0 && elapsed < KEY_GLOW_DECAY_MS) {
          hasDecay = true;
          return 1 - elapsed / KEY_GLOW_DECAY_MS;
        }
        return 0;
      };

      // 2. White keys with depression shadows & glow fades
      whiteKeys.forEach((midi, idx) => {
        const x = idx * whiteW;
        const glow = getGlow(midi);
        const hand = activeByMidi.get(midi)?.hand ?? anim.keyLastHand.get(midi) ?? 'RIGHT';
        const col = hand === 'LEFT' ? LEFT_HAND_COLOR : RIGHT_HAND_COLOR;

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(x, keyTop, whiteW, keyH);

        if (glow > 0.02) {
          ctx.globalAlpha = glow * 0.85;
          ctx.fillStyle = col;
          ctx.fillRect(x, keyTop, whiteW, keyH);
          ctx.globalAlpha = 1;

          // Depression shadow
          const dep = ctx.createLinearGradient(0, keyTop, 0, keyTop + keyH);
          dep.addColorStop(0, `rgba(0,0,0,${0.34 * glow})`);
          dep.addColorStop(0.6, 'rgba(0,0,0,0)');
          ctx.fillStyle = dep;
          ctx.fillRect(x, keyTop, whiteW, keyH);
        } else {
          ctx.fillStyle = 'rgba(203,213,225,0.65)';
          ctx.fillRect(x, keyTop + keyH - 4, whiteW, 4);
        }

        ctx.strokeStyle = 'rgba(71,85,105,0.72)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x, keyTop, whiteW, keyH);

        if (p.showKeyLabels && (midi % 12 === 0 || glow > 0.5)) {
          ctx.fillStyle = glow > 0.5 ? '#FFFFFF' : '#334155';
          ctx.font = `${glow > 0.5 ? 700 : 500} 9px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(midiNoteName(midi), x + whiteW / 2, keyTop + keyH - 5 + (glow > 0.5 ? 2 : 0));
        }
      });

      // 3. Black keys
      whiteKeys.forEach((midi, idx) => {
        const nextMidi = midi + 1;
        if (nextMidi > range.maxMidi || !isBlackKey(nextMidi)) return;
        const x = (idx + 1) * whiteW - blackW / 2;
        const glow = getGlow(nextMidi);
        const hand = activeByMidi.get(nextMidi)?.hand ?? anim.keyLastHand.get(nextMidi) ?? 'RIGHT';
        const col = hand === 'LEFT' ? LEFT_HAND_COLOR : RIGHT_HAND_COLOR;
        const drop = glow > 0.5 ? 2.2 : 0;

        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.roundRect(x - 1, keyTop, blackW + 2, blackH + 4 - drop, 4);
        ctx.fill();

        ctx.fillStyle = glow > 0.05 ? col : '#0F172A';
        ctx.beginPath();
        ctx.roundRect(x, keyTop + drop, blackW, blackH - drop * 0.4, 4);
        ctx.fill();

        if (glow > 0.2) {
          ctx.strokeStyle = `rgba(255,255,255,${0.85 * glow})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      });

      ctx.restore();

      if (p.isPlaying || !scrollSpring.settled || hasDecay) {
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
  }, [timeline, currentTick, splitMode, keyCount, showKeyLabels, showFallingNotes, isPlaying]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
