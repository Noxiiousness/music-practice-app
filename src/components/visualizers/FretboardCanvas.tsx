import { useEffect, useRef } from 'react';
import {
  FINGER_COLORS,
  type Finger,
  type FretboardTrackTimeline,
  type SolvedFretboardBeat,
} from '../../music/playAlongModels';
import {
  anticipationProgress,
  computeTargetStartFret,
  computeVisibleFretCount,
  dampedStringVibrationAmplitude,
  normalizedFretU,
  stepCriticallyDampedSpring,
} from '../../music/visualizerMath';

const INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);
const STRIKE_EFFECT_MS = 300;

interface FretboardCanvasProps {
  timeline?: FretboardTrackTimeline;
  currentTick: number;
  isBassFallback: boolean;
  isPerspective: boolean;
  showGhostHand: boolean;
  showFingerNumbers: boolean;
  colorCodeFingers: boolean;
  isLandscape: boolean;
  isFocusMode: boolean;
  isPlaying: boolean;
}

export function FretboardCanvas({
  timeline,
  currentTick,
  isBassFallback,
  isPerspective,
  showGhostHand,
  showFingerNumbers,
  colorCodeFingers,
  isLandscape,
  isFocusMode,
  isPlaying,
}: FretboardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    timeline,
    currentTick,
    isBassFallback,
    isPerspective,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    isLandscape,
    isFocusMode,
    isPlaying,
  });
  propsRef.current = {
    timeline,
    currentTick,
    isBassFallback,
    isPerspective,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    isLandscape,
    isFocusMode,
    isPlaying,
  };

  const animRef = useRef({
    startFret: 0,
    startFretVel: 0,
    anchor: 1,
    anchorVel: 0,
    lastBeatTick: -1,
    stringStrikeMs: new Map<number, number>(),
    stringStrikeFret: new Map<number, number>(),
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

      const stringCount = p.timeline?.stringCount ?? (p.isBassFallback ? 4 : 6);
      const tuningLabels = p.timeline?.tuningLabels ?? (p.isBassFallback ? ['G', 'D', 'A', 'E'] : ['E', 'B', 'G', 'D', 'A', 'E']);
      const maxFret = Math.max(12, Math.min(24, p.timeline?.maxFret ?? 18));
      const visibleFrets = computeVisibleFretCount(p.isLandscape, p.isFocusMode, maxFret);

      const beats = p.timeline?.beats ?? [];
      let activeBeat: SolvedFretboardBeat | undefined;
      for (let i = beats.length - 1; i >= 0; i--) {
        if (p.currentTick >= beats[i].startTick && p.currentTick < beats[i].endTick) {
          activeBeat = beats[i];
          break;
        }
      }
      if (!activeBeat && p.currentTick === 0 && beats.length > 0) {
        activeBeat = beats[0];
      }
      const nextBeat = activeBeat
        ? beats.find((b) => b.startTick > activeBeat!.startTick)
        : beats.find((b) => b.startTick > p.currentTick);

      if (activeBeat && activeBeat.startTick !== anim.lastBeatTick) {
        anim.lastBeatTick = activeBeat.startTick;
        for (const n of activeBeat.notes) {
          const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - n.stringNumber));
          anim.stringStrikeMs.set(sIdx, nowMs);
          anim.stringStrikeFret.set(sIdx, n.fret);
        }
      }

      const targetAnchor = Math.max(1, Math.min(maxFret, activeBeat?.anchorFret ?? nextBeat?.anchorFret ?? 1));
      const targetStartFret = computeTargetStartFret(targetAnchor, visibleFrets, maxFret);

      const cam = stepCriticallyDampedSpring(anim.startFret, anim.startFretVel, targetStartFret, dtSec, 95);
      anim.startFret = cam.value;
      anim.startFretVel = cam.velocity;

      const gh = stepCriticallyDampedSpring(anim.anchor, anim.anchorVel, targetAnchor, dtSec, 130);
      anim.anchor = gh.value;
      anim.anchorVel = gh.velocity;

      const resolvedColor = (finger: Finger) => (p.colorCodeFingers ? FINGER_COLORS[finger] : '#3B82F6');

      // Background
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#0B0E14';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 12);
      ctx.fill();

      const leftMargin = 34;
      const rightMargin = 14;
      const topMargin = p.isPerspective ? 20 : 12;
      const bottomMargin = 22;
      const neckHeight = Math.max(32, height - topMargin - bottomMargin);

      const topInset = p.isPerspective ? width * 0.092 : 0;
      const topLeftX = leftMargin + topInset;
      const topRightX = width - rightMargin - topInset;
      const botLeftX = leftMargin;
      const botRightX = width - rightMargin;
      const topY = topMargin;
      const botY = topMargin + neckHeight;

      const project = (u: number, vRaw: number) => {
        const vc = Math.max(0, Math.min(1, vRaw));
        const v = p.isPerspective ? vc * (0.88 + 0.12 * vc) : vc;
        const leftX = topLeftX + (botLeftX - topLeftX) * v;
        const rightX = topRightX + (botRightX - topRightX) * v;
        return {
          x: leftX + (rightX - leftX) * u,
          y: topY + (botY - topY) * v,
        };
      };

      const fretToU = (fret: number) => normalizedFretU(fret, anim.startFret, visibleFrets);

      // 1. Rosewood neck surface & organic grain
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(topLeftX, topY);
      ctx.lineTo(topRightX, topY);
      ctx.lineTo(botRightX, botY);
      ctx.lineTo(botLeftX, botY);
      ctx.closePath();
      ctx.clip();

      const woodGrad = ctx.createLinearGradient(0, topY, 0, botY);
      woodGrad.addColorStop(0, '#3A261B');
      woodGrad.addColorStop(0.55, '#281912');
      woodGrad.addColorStop(1, '#1A100B');
      ctx.fillStyle = woodGrad;
      ctx.fillRect(0, topY, width, neckHeight);

      for (let g = 0; g < 20; g++) {
        const gv = g / 19;
        const p0 = project(0, gv);
        const p1 = project(1, Math.max(0, Math.min(1, gv + Math.sin(g * 1.7) * 0.018)));
        ctx.strokeStyle = g % 3 === 0 ? 'rgba(90,59,40,0.09)' : 'rgba(18,10,7,0.12)';
        ctx.lineWidth = g % 4 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      const vignette = ctx.createLinearGradient(botLeftX, 0, botRightX, 0);
      vignette.addColorStop(0, 'rgba(0,0,0,0.32)');
      vignette.addColorStop(0.14, 'rgba(0,0,0,0)');
      vignette.addColorStop(0.86, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.38)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, topY, width, neckHeight);
      ctx.restore();

      // Cream-silver bindings
      ctx.strokeStyle = 'rgba(214,199,178,0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(topLeftX, topY);
      ctx.lineTo(topRightX, topY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(214,199,178,0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(botLeftX, botY);
      ctx.lineTo(botRightX, botY);
      ctx.stroke();

      // 2. Gliding Ghost Hand zone bands + fingertip capsules
      if (p.showGhostHand) {
        const fingers: Finger[] = [1, 2, 3, 4];
        fingers.forEach((f, idx) => {
          const fNum = anim.anchor + idx;
          const u0 = Math.max(0, Math.min(1, fretToU(fNum - 0.96)));
          const u1 = Math.max(0, Math.min(1, fretToU(fNum - 0.04)));
          if (u1 <= u0) return;
          const col = resolvedColor(f);
          const pTL = project(u0, 0);
          const pTR = project(u1, 0);
          const pBR = project(u1, 1);
          const pBL = project(u0, 1);

          const grad = ctx.createLinearGradient(0, topY, 0, botY);
          grad.addColorStop(0, `${col}12`);
          grad.addColorStop(1, `${col}32`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(pTL.x, pTL.y);
          ctx.lineTo(pTR.x, pTR.y);
          ctx.lineTo(pBR.x, pBR.y);
          ctx.lineTo(pBL.x, pBL.y);
          ctx.closePath();
          ctx.fill();

          const mid = project((u0 + u1) * 0.5, 1);
          const capW = Math.max(10, (pBR.x - pBL.x) * 0.62);
          ctx.fillStyle = `${col}40`;
          ctx.beginPath();
          ctx.roundRect(mid.x - capW / 2, mid.y - 4, capW, 14, 7);
          ctx.fill();
        });

        const palmStart = project(Math.max(0, Math.min(1, fretToU(anim.anchor - 0.92))), 1);
        const palmEnd = project(Math.max(0, Math.min(1, fretToU(anim.anchor + 3.1))), 1);
        if (palmEnd.x > palmStart.x) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.beginPath();
          ctx.roundRect(palmStart.x, botY + 2, palmEnd.x - palmStart.x, 12, 6);
          ctx.fill();
        }
      }

      // 3. Progressive fret wires, inlays & numbers
      const firstFret = Math.max(0, Math.floor(anim.startFret));
      const lastFret = Math.ceil(anim.startFret + visibleFrets) + 1;
      for (let fret = firstFret; fret <= lastFret; fret++) {
        const u = fretToU(fret);
        if (u >= 0 && u <= 1) {
          const pTop = project(u, 0);
          const pBot = project(u, 1);
          const isNut = fret === 0;
          const wireW = isNut ? 5 : Math.max(1.2, 2.5 - 1.1 * u);

          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.lineWidth = wireW + 0.8;
          ctx.beginPath();
          ctx.moveTo(pTop.x + 1.2, pTop.y);
          ctx.lineTo(pBot.x + 1.2, pBot.y);
          ctx.stroke();

          ctx.strokeStyle = isNut ? '#F1ECE1' : `rgba(203,213,225,${0.78 - 0.18 * u})`;
          ctx.lineWidth = wireW;
          ctx.beginPath();
          ctx.moveTo(pTop.x, pTop.y);
          ctx.lineTo(pBot.x, pBot.y);
          ctx.stroke();
        }

        const midU = fretToU(fret - 0.5);
        if (midU > 0.025 && midU < 0.975 && fret >= 1) {
          if (INLAY_FRETS.has(fret)) {
            const c = project(midU, 0.5);
            const r = Math.max(2.6, Math.min(5.8, neckHeight * 0.056 * (1 - 0.16 * midU)));
            ctx.fillStyle = 'rgba(234,228,215,0.48)';
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
            ctx.fill();
          } else if (DOUBLE_INLAY_FRETS.has(fret)) {
            const r = Math.max(2.4, Math.min(5.2, neckHeight * 0.05 * (1 - 0.16 * midU)));
            ctx.fillStyle = 'rgba(234,228,215,0.48)';
            for (const dv of [0.28, 0.72]) {
              const c = project(midU, dv);
              ctx.beginPath();
              ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          if (fret === 1 || fret % 2 === 1 || fret === 12 || fret === 24) {
            const lbl = project(midU, 1);
            ctx.fillStyle = 'rgba(203,213,225,0.85)';
            ctx.font = '500 10px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(String(fret), lbl.x, botY + 5);
          }
        }
      }

      // 4. Metallic strings + damped sinusoidal vibration (~300 ms)
      let hasActiveVibration = false;
      for (let sIdx = 0; sIdx < stringCount; sIdx++) {
        const v = stringCount === 1 ? 0.5 : (sIdx + 0.5) / stringCount;
        const gauge = sIdx / Math.max(1, stringCount - 1);
        const isWound = p.isBassFallback || sIdx >= stringCount / 2;
        const thickness = 1.2 + gauge * (p.isBassFallback ? 3.2 : 2.5);
        const baseColor = isWound ? '#D8CCB8' : '#E2E8F0';
        const pStart = project(0, v);
        const pEnd = project(1, v);

        const strikeAt = anim.stringStrikeMs.get(sIdx) ?? -9999;
        const elapsed = nowMs - strikeAt;
        const vibAmp = dampedStringVibrationAmplitude(elapsed, STRIKE_EFFECT_MS);
        if (elapsed >= 0 && elapsed < STRIKE_EFFECT_MS) hasActiveVibration = true;

        // Shadow
        ctx.strokeStyle = 'rgba(0,0,0,0.42)';
        ctx.lineWidth = thickness * 0.9;
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y + thickness * 0.8);
        ctx.lineTo(pEnd.x, pEnd.y + thickness * 0.8);
        ctx.stroke();

        if (vibAmp !== 0) {
          const sf = anim.stringStrikeFret.get(sIdx) ?? 0;
          const uVib = sf <= 0 ? 0 : Math.max(0, Math.min(1, fretToU(sf - 0.5)));
          const anchorP = project(uVib, v);
          if (uVib > 0.005) {
            ctx.strokeStyle = baseColor;
            ctx.lineWidth = thickness;
            ctx.beginPath();
            ctx.moveTo(pStart.x, pStart.y);
            ctx.lineTo(anchorP.x, anchorP.y);
            ctx.stroke();
          }

          const maxDisp = (6.5 * (1 - gauge * 0.25)) * vibAmp;
          ctx.beginPath();
          const segs = 22;
          for (let k = 0; k <= segs; k++) {
            const t = k / segs;
            const u = uVib + (1 - uVib) * t;
            const pt = project(u, v);
            const wy = pt.y + Math.sin(Math.PI * t) * maxDisp;
            if (k === 0) ctx.moveTo(pt.x, wy);
            else ctx.lineTo(pt.x, wy);
          }
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = thickness * 2.3;
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = thickness * 1.05;
          ctx.stroke();
        } else {
          ctx.strokeStyle = baseColor;
          ctx.lineWidth = thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(pEnd.x, pEnd.y);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.34)';
          ctx.lineWidth = Math.max(0.6, thickness * 0.3);
          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y - thickness * 0.22);
          ctx.lineTo(pEnd.x, pEnd.y - thickness * 0.22);
          ctx.stroke();
        }

        // Tuning label
        ctx.fillStyle = '#A3B1C6';
        ctx.font = '600 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tuningLabels[sIdx] ?? '', leftMargin * 0.45, pStart.y);
      }

      // 5. Anticipation lead-in rings
      if (nextBeat) {
        const prog = anticipationProgress(p.currentTick, nextBeat.startTick, 1440) ?? 0.22;
        for (const note of nextBeat.notes) {
          const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
          const u = Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5)));
          const center = project(u, (sIdx + 0.5) / stringCount);
          const col = resolvedColor(note.finger);
          const baseR = Math.max(6, Math.min(13, (neckHeight / stringCount) * 0.36 * (1 - 0.14 * u)));
          const outerR = baseR * (1.08 + (1 - prog) * 0.92);

          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.28 + prog * 0.52;
          ctx.lineWidth = 1.8 + prog;
          ctx.beginPath();
          ctx.arc(center.x, center.y, outerR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = 0.78;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(center.x, center.y, baseR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      const activeNotes = activeBeat?.notes ?? [];
      const beatProg = activeBeat
        ? Math.max(0, Math.min(1, (p.currentTick - activeBeat.startTick) / Math.max(1, activeBeat.endTick - activeBeat.startTick)))
        : 0;

      // 6. Double-stops / chords glowing pill connector
      if (activeNotes.length >= 2) {
        const sorted = [...activeNotes].sort((a, b) => (stringCount - a.stringNumber) - (stringCount - b.stringNumber));
        const n0 = sorted[0];
        const n1 = sorted[sorted.length - 1];
        const p0 = project(
          Math.max(0, Math.min(1, fretToU(n0.fret === 0 ? 0 : n0.fret - 0.5))),
          (Math.max(0, Math.min(stringCount - 1, stringCount - n0.stringNumber)) + 0.5) / stringCount
        );
        const p1 = project(
          Math.max(0, Math.min(1, fretToU(n1.fret === 0 ? 0 : n1.fret - 0.5))),
          (Math.max(0, Math.min(stringCount - 1, stringCount - n1.stringNumber)) + 0.5) / stringCount
        );
        const pillGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
        pillGrad.addColorStop(0, `${resolvedColor(n0.finger)}88`);
        pillGrad.addColorStop(1, `${resolvedColor(n1.finger)}88`);
        ctx.strokeStyle = pillGrad;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(12, Math.min(24, (neckHeight / stringCount) * 0.88));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = Math.max(5, Math.min(10, (neckHeight / stringCount) * 0.36));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      // 7. Technique visuals (slides, H/P hop arcs, bends)
      for (const note of activeNotes) {
        if (note.technique === 'NONE') continue;
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const v = (sIdx + 0.5) / stringCount;
        const origin = project(Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5))), v);
        const col = resolvedColor(note.finger);

        if (note.technique === 'SLIDE') {
          const tFret = note.techniqueTargetFret ?? note.fret + 2;
          const target = project(Math.max(0, Math.min(1, fretToU(tFret === 0 ? 0 : tFret - 0.5))), v);
          ctx.strokeStyle = `${col}60`;
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();

          const cx = origin.x + (target.x - origin.x) * beatProg;
          const cy = origin.y + (target.y - origin.y) * beatProg;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (note.technique === 'HAMMER_ON' || note.technique === 'PULL_OFF') {
          const tFret = note.techniqueTargetFret ?? (note.technique === 'HAMMER_ON' ? note.fret + 2 : Math.max(0, note.fret - 2));
          const target = project(Math.max(0, Math.min(1, fretToU(tFret === 0 ? 0 : tFret - 0.5))), v);
          const lift = (neckHeight / stringCount) * 0.72;
          const mx = (origin.x + target.x) * 0.5;
          const my = Math.min(origin.y, target.y) - lift;
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.quadraticCurveTo(mx, my, target.x, target.y);
          ctx.stroke();

          const inv = 1 - beatProg;
          const hx = inv * inv * origin.x + 2 * inv * beatProg * mx + beatProg * beatProg * target.x;
          const hy = inv * inv * origin.y + 2 * inv * beatProg * my + beatProg * beatProg * target.y;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 9px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(note.technique === 'HAMMER_ON' ? 'H' : 'P', mx, my - 2);
        } else if (note.technique === 'BEND') {
          const bendLift = (neckHeight / stringCount) * (0.72 + note.bendSemitones * 0.2) * (0.35 + 0.65 * beatProg);
          const ctrlX = origin.x + 10;
          const ctrlY = origin.y - bendLift * 0.45;
          const tipX = origin.x + 16;
          const tipY = origin.y - bendLift;
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(tipX - 5, tipY + 5);
          ctx.lineTo(tipX, tipY);
          ctx.lineTo(tipX + 5, tipY + 5);
          ctx.stroke();
        }
      }

      // 8. Active dots & radial strike glow burst
      for (const note of activeNotes) {
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const u = Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5)));
        const center = project(u, (sIdx + 0.5) / stringCount);
        const col = resolvedColor(note.finger);
        const baseR = Math.max(7, Math.min(15, (neckHeight / stringCount) * 0.41 * (1 - 0.14 * u)));

        const strikeAt = anim.stringStrikeMs.get(sIdx) ?? -9999;
        const elapsed = nowMs - strikeAt;
        if (elapsed >= 0 && elapsed < STRIKE_EFFECT_MS) {
          const sp = elapsed / STRIKE_EFFECT_MS;
          ctx.strokeStyle = `rgba(255,255,255,${(1 - sp) * 0.62})`;
          ctx.lineWidth = 2.8 * (1 - sp * 0.55);
          ctx.beginPath();
          ctx.arc(center.x, center.y, baseR * (1 + sp * 1.3), 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = `${col}40`;
        ctx.beginPath();
        ctx.arc(center.x, center.y, baseR * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(center.x, center.y, baseR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        if (p.showFingerNumbers) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 10px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(note.finger), center.x, center.y + 0.5);
        }
      }

      if (p.isPlaying || !cam.settled || !gh.settled || hasActiveVibration) {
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
  }, [
    timeline,
    currentTick,
    isBassFallback,
    isPerspective,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    isLandscape,
    isFocusMode,
    isPlaying,
  ]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
