import { useEffect, useRef } from 'react';
import {
  FINGER_COLORS,
  type Finger,
  type FretboardTrackTimeline,
  type SolvedFretboardBeat,
} from '../../music/playAlongModels';
import {
  anticipationProgress,
  clampFretboardZoom,
  computeFretboardCameraTarget,
  dampedStringVibrationAmplitude,
  evaluatePitchCurve,
  formatBendIntervalBadge,
  normalizedFretU,
  stepCriticallyDampedSpring,
} from '../../music/visualizerMath';

const INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);
const STRIKE_EFFECT_MS = 300;
const ZOOM_STEP = 0.25;

interface FretboardCanvasProps {
  timeline?: FretboardTrackTimeline;
  currentTick: number;
  isBassFallback: boolean;
  isPerspective: boolean;
  zoom: number;
  onZoomChange: (zoom: number) => void;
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
  zoom,
  onZoomChange,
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
    zoom,
    onZoomChange,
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
    zoom,
    onZoomChange,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    isLandscape,
    isFocusMode,
    isPlaying,
  };

  const animRef = useRef({
    anchor: 1,
    anchorVel: 0,
    camX: 0,
    camXVel: 0,
    camY: 0,
    camYVel: 0,
    camZoom: clampFretboardZoom(zoom),
    camZoomVel: 0,
    whammySemitones: 0,
    whammyVel: 0,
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

    // Wheel & two-finger touch pinch zoom
    let pinchStartDist: number | null = null;
    let pinchStartZoom = 1.0;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -Math.sign(e.deltaY) * 0.14;
      const next = clampFretboardZoom(propsRef.current.zoom + delta);
      if (Math.abs(next - propsRef.current.zoom) > 0.001) {
        propsRef.current.onZoomChange(next);
      }
    };

    const getTouchDist = (t: TouchList) => {
      const dx = t[0].clientX - t[1].clientX;
      const dy = t[0].clientY - t[1].clientY;
      return Math.hypot(dx, dy);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist = getTouchDist(e.touches);
        pinchStartZoom = propsRef.current.zoom;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist && pinchStartDist > 12) {
        e.preventDefault();
        const dist = getTouchDist(e.touches);
        const ratio = dist / pinchStartDist;
        const next = clampFretboardZoom(pinchStartZoom * ratio);
        if (Math.abs(next - propsRef.current.zoom) > 0.005) {
          propsRef.current.onZoomChange(next);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = null;
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });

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
      const isElectricGuitar = p.timeline?.isElectricGuitar ?? !p.isBassFallback;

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

      const activeNotes = activeBeat?.notes ?? [];
      const beatProg = activeBeat
        ? Math.max(0, Math.min(1, (p.currentTick - activeBeat.startTick) / Math.max(1, activeBeat.endTick - activeBeat.startTick)))
        : 0;

      // Whammy spring animation
      const whammyEval = evaluatePitchCurve(activeBeat?.whammyPoints, beatProg);
      const whammyTarget = activeBeat?.whammyPoints && activeBeat.whammyPoints.length > 0
        ? whammyEval.semitones
        : 0;
      const wh = stepCriticallyDampedSpring(anim.whammySemitones, anim.whammyVel, whammyTarget, dtSec, 150);
      anim.whammySemitones = wh.value;
      anim.whammyVel = wh.velocity;

      // Ghost Hand anchor spring
      const targetAnchor = Math.max(1, Math.min(maxFret, activeBeat?.anchorFret ?? nextBeat?.anchorFret ?? 1));
      const gh = stepCriticallyDampedSpring(anim.anchor, anim.anchorVel, targetAnchor, dtSec, 130);
      anim.anchor = gh.value;
      anim.anchorVel = gh.velocity;

      const resolvedColor = (finger: Finger) => (p.colorCodeFingers ? FINGER_COLORS[finger] : '#3B82F6');

      // Full Guitar world layout (0..width, 0..height)
      const neckLeftX = Math.max(76, width * 0.135);
      const neckRightX = Math.min(width - 96, width * 0.755);
      const neckCenterY = height * 0.51;
      const neckHeight = Math.max(42, Math.min(height * 0.56, 138));
      const topY = neckCenterY - neckHeight * 0.5;
      const botY = neckCenterY + neckHeight * 0.5;

      const perspectiveInsetX = p.isPerspective ? (neckRightX - neckLeftX) * 0.045 : 0;
      const topLeftX = neckLeftX + perspectiveInsetX;
      const topRightX = neckRightX - perspectiveInsetX;
      const botLeftX = neckLeftX;
      const botRightX = neckRightX;

      const project = (u: number, vRaw: number) => {
        const vc = Math.max(0, Math.min(1, vRaw));
        const v = p.isPerspective ? vc * (0.89 + 0.11 * vc) : vc;
        const leftX = topLeftX + (botLeftX - topLeftX) * v;
        const rightX = topRightX + (botRightX - topRightX) * v;
        return {
          x: leftX + (rightX - leftX) * u,
          y: topY + (botY - topY) * v,
        };
      };

      const fretToU = (fret: number) => normalizedFretU(fret, 0, maxFret);

      // Determine camera focus point (active notes average, else ghost hand center)
      let focusX = project(Math.max(0, Math.min(1, fretToU(targetAnchor + 1.5))), 0.5).x;
      let focusY = neckCenterY;
      if (activeNotes.length > 0) {
        let sumX = 0;
        let sumY = 0;
        for (const n of activeNotes) {
          const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - n.stringNumber));
          const u = Math.max(0, Math.min(1, fretToU(n.fret === 0 ? 0 : n.fret - 0.5)));
          const pt = project(u, (sIdx + 0.5) / stringCount);
          sumX += pt.x;
          sumY += pt.y;
        }
        focusX = sumX / activeNotes.length;
        focusY = sumY / activeNotes.length;
      }

      const camTarget = computeFretboardCameraTarget({
        width,
        height,
        focusX,
        focusY,
        zoom: p.zoom,
      });

      const cz = stepCriticallyDampedSpring(anim.camZoom, anim.camZoomVel, camTarget.scale, dtSec, 110);
      const cx = stepCriticallyDampedSpring(anim.camX, anim.camXVel, camTarget.tx, dtSec, 95);
      const cy = stepCriticallyDampedSpring(anim.camY, anim.camYVel, camTarget.ty, dtSec, 95);
      anim.camZoom = cz.value;
      anim.camZoomVel = cz.velocity;
      anim.camX = cx.value;
      anim.camXVel = cx.velocity;
      anim.camY = cy.value;
      anim.camYVel = cy.velocity;

      // Background stage
      ctx.clearRect(0, 0, width, height);
      const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, width * 0.72);
      bgGrad.addColorStop(0, '#131B2E');
      bgGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 12);
      ctx.fill();

      // Apply unified 2D camera transform
      ctx.save();
      ctx.translate(anim.camX, anim.camY);
      ctx.scale(anim.camZoom, anim.camZoom);

      // ================= A. STYLIZED GUITAR BODY (RIGHT) =================
      const bodyStartX = neckRightX - 18;
      const bodyEndX = width - 10;
      const bodyW = Math.max(70, bodyEndX - bodyStartX);
      const bodyHalfH = Math.min(height * 0.45, neckHeight * 1.48);
      const bridgeX = bodyStartX + bodyW * 0.56;

      ctx.save();
      ctx.beginPath();
      if (isElectricGuitar) {
        // Sleek double-cutaway electric silhouette
        ctx.moveTo(bodyStartX + 4, topY - 4);
        ctx.bezierCurveTo(
          bodyStartX + bodyW * 0.16, neckCenterY - bodyHalfH * 1.15,
          bodyStartX + bodyW * 0.36, neckCenterY - bodyHalfH * 0.88,
          bodyStartX + bodyW * 0.48, neckCenterY - bodyHalfH * 0.62
        );
        ctx.bezierCurveTo(
          bodyStartX + bodyW * 0.7, neckCenterY - bodyHalfH * 1.08,
          bodyEndX, neckCenterY - bodyHalfH * 0.86,
          bodyEndX, neckCenterY
        );
        ctx.bezierCurveTo(
          bodyEndX, neckCenterY + bodyHalfH * 0.86,
          bodyStartX + bodyW * 0.7, neckCenterY + bodyHalfH * 1.1,
          bodyStartX + bodyW * 0.46, neckCenterY + bodyHalfH * 0.66
        );
        ctx.bezierCurveTo(
          bodyStartX + bodyW * 0.32, neckCenterY + bodyHalfH * 0.94,
          bodyStartX + bodyW * 0.14, neckCenterY + bodyHalfH * 1.12,
          bodyStartX + 4, botY + 4
        );
        ctx.closePath();

        const bodyGrad = ctx.createLinearGradient(bodyStartX, neckCenterY - bodyHalfH, bodyEndX, neckCenterY + bodyHalfH);
        bodyGrad.addColorStop(0, '#1E293B');
        bodyGrad.addColorStop(0.45, '#0F172A');
        bodyGrad.addColorStop(1, '#1E1B4B');
        ctx.fillStyle = bodyGrad;
        ctx.fill();

        ctx.strokeStyle = 'rgba(148,163,184,0.34)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Subtle pickguard contour
        ctx.fillStyle = 'rgba(226,232,240,0.06)';
        ctx.beginPath();
        ctx.ellipse(bodyStartX + bodyW * 0.34, neckCenterY + bodyHalfH * 0.28, bodyW * 0.28, bodyHalfH * 0.34, -0.15, 0, Math.PI * 2);
        ctx.fill();

        // Dual pickups with pole pieces
        const pickupXs = [bodyStartX + bodyW * 0.2, bodyStartX + bodyW * 0.4];
        for (const px of pickupXs) {
          const pw = Math.max(10, bodyW * 0.082);
          const ph = neckHeight * 0.96;
          ctx.fillStyle = '#0B1120';
          ctx.strokeStyle = 'rgba(203,213,225,0.4)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(px - pw / 2, neckCenterY - ph / 2, pw, ph, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#CBD5E1';
          for (let sIdx = 0; sIdx < stringCount; sIdx++) {
            const sv = stringCount === 1 ? 0.5 : (sIdx + 0.5) / stringCount;
            const sy = topY + neckHeight * sv;
            ctx.beginPath();
            ctx.arc(px, sy, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Control knobs
        const knobPositions = [
          { x: bodyStartX + bodyW * 0.56, y: neckCenterY + bodyHalfH * 0.52 },
          { x: bodyStartX + bodyW * 0.72, y: neckCenterY + bodyHalfH * 0.44 },
        ];
        for (const kp of knobPositions) {
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = 'rgba(226,232,240,0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(kp.x, kp.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Warm acoustic / bass body silhouette
        ctx.ellipse(bodyStartX + bodyW * 0.44, neckCenterY, bodyW * 0.56, bodyHalfH * 0.88, 0, 0, Math.PI * 2);
        const bodyGrad = ctx.createRadialGradient(bodyStartX + bodyW * 0.36, neckCenterY, 8, bodyStartX + bodyW * 0.44, neckCenterY, bodyW * 0.6);
        bodyGrad.addColorStop(0, '#5B3A24');
        bodyGrad.addColorStop(0.7, '#342014');
        bodyGrad.addColorStop(1, '#1E120B');
        ctx.fillStyle = bodyGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(214,199,178,0.28)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Soundhole or bass pickup
        if (p.isBassFallback) {
          const pw = Math.max(11, bodyW * 0.09);
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.roundRect(bodyStartX + bodyW * 0.25 - pw / 2, topY + 2, pw, neckHeight - 4, 4);
          ctx.fill();
        } else {
          ctx.fillStyle = '#090706';
          ctx.strokeStyle = 'rgba(214,199,178,0.42)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(bodyStartX + bodyW * 0.28, neckCenterY, neckHeight * 0.44, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Chrome Bridge & Saddles
      const bridgeW = Math.max(14, bodyW * 0.11);
      const bridgeH = neckHeight * 1.06;
      const bridgeGrad = ctx.createLinearGradient(bridgeX - bridgeW / 2, topY, bridgeX + bridgeW / 2, botY);
      bridgeGrad.addColorStop(0, '#E2E8F0');
      bridgeGrad.addColorStop(0.5, '#64748B');
      bridgeGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = bridgeGrad;
      ctx.beginPath();
      ctx.roundRect(bridgeX - bridgeW / 2, neckCenterY - bridgeH / 2, bridgeW, bridgeH, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.7)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      for (let sIdx = 0; sIdx < stringCount; sIdx++) {
        const sv = stringCount === 1 ? 0.5 : (sIdx + 0.5) / stringCount;
        const sy = topY + neckHeight * sv;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(bridgeX - bridgeW * 0.28, sy - 2, bridgeW * 0.56, 4);
      }
      ctx.restore();

      // ================= B. STYLIZED HEADSTOCK + TUNING PEGS (LEFT) =================
      const headEndX = neckLeftX + 2;
      const headStartX = Math.max(8, neckLeftX - Math.max(66, width * 0.12));
      const headW = Math.max(46, headEndX - headStartX);
      const headTopY = topY - Math.min(26, neckHeight * 0.24);
      const headBotY = botY + Math.min(10, neckHeight * 0.08);

      const pegPositions: Array<{ x: number; y: number }> = [];
      for (let sIdx = 0; sIdx < stringCount; sIdx++) {
        const t = stringCount === 1 ? 0.5 : sIdx / (stringCount - 1);
        const px = headEndX - headW * (0.2 + t * 0.68);
        const py = headTopY + 8 + t * (neckHeight * 0.16);
        pegPositions.push({ x: px, y: py });
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(headEndX, topY - 1);
      ctx.lineTo(headStartX + headW * 0.16, headTopY);
      ctx.quadraticCurveTo(headStartX - 4, headTopY + (headBotY - headTopY) * 0.24, headStartX + 4, neckCenterY + 6);
      ctx.quadraticCurveTo(headStartX + headW * 0.35, headBotY + 6, headEndX, botY + 1);
      ctx.closePath();

      const headGrad = ctx.createLinearGradient(headStartX, headTopY, headEndX, headBotY);
      headGrad.addColorStop(0, isElectricGuitar ? '#1E293B' : '#3E271A');
      headGrad.addColorStop(1, isElectricGuitar ? '#0F172A' : '#24160F');
      ctx.fillStyle = headGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(203,213,225,0.34)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Chrome tuning pegs
      for (const peg of pegPositions) {
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Outer tuning key button above headstock edge
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.roundRect(peg.x - 4.2, peg.y - 14, 8.4, 7.5, 3);
        ctx.fill();
      }
      ctx.restore();

      // ================= C. ROSEWOOD NECK & PROGRESSIVE FRETS =================
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(topLeftX, topY);
      ctx.lineTo(topRightX, topY);
      ctx.lineTo(botRightX, botY);
      ctx.lineTo(botLeftX, botY);
      ctx.closePath();
      ctx.clip();

      const woodGrad = ctx.createLinearGradient(0, topY, 0, botY);
      woodGrad.addColorStop(0, '#3D281C');
      woodGrad.addColorStop(0.55, '#2A1A12');
      woodGrad.addColorStop(1, '#1A100B');
      ctx.fillStyle = woodGrad;
      ctx.fillRect(neckLeftX - 4, topY, neckRightX - neckLeftX + 8, neckHeight);

      for (let g = 0; g < 18; g++) {
        const gv = g / 17;
        const p0 = project(0, gv);
        const p1 = project(1, Math.max(0, Math.min(1, gv + Math.sin(g * 1.7) * 0.018)));
        ctx.strokeStyle = g % 3 === 0 ? 'rgba(90,59,40,0.1)' : 'rgba(18,10,7,0.13)';
        ctx.lineWidth = g % 4 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      const vignette = ctx.createLinearGradient(botLeftX, 0, botRightX, 0);
      vignette.addColorStop(0, 'rgba(0,0,0,0.3)');
      vignette.addColorStop(0.12, 'rgba(0,0,0,0)');
      vignette.addColorStop(0.88, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = vignette;
      ctx.fillRect(neckLeftX, topY, neckRightX - neckLeftX, neckHeight);
      ctx.restore();

      // Cream-silver bindings
      ctx.strokeStyle = 'rgba(214,199,178,0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(topLeftX, topY);
      ctx.lineTo(topRightX, topY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(214,199,178,0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(botLeftX, botY);
      ctx.lineTo(botRightX, botY);
      ctx.stroke();

      // Ghost Hand zone bands + fingertip capsules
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
          const capW = Math.max(7, (pBR.x - pBL.x) * 0.65);
          ctx.fillStyle = `${col}42`;
          ctx.beginPath();
          ctx.roundRect(mid.x - capW / 2, mid.y - 3, capW, 12, 6);
          ctx.fill();
        });

        const palmStart = project(Math.max(0, Math.min(1, fretToU(anim.anchor - 0.92))), 1);
        const palmEnd = project(Math.max(0, Math.min(1, fretToU(anim.anchor + 3.1))), 1);
        if (palmEnd.x > palmStart.x) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.beginPath();
          ctx.roundRect(palmStart.x, botY + 2, palmEnd.x - palmStart.x, 10, 5);
          ctx.fill();
        }
      }

      // Fret wires, inlays & fret numbers
      for (let fret = 0; fret <= maxFret; fret++) {
        const u = fretToU(fret);
        if (u >= 0 && u <= 1) {
          const pTop = project(u, 0);
          const pBot = project(u, 1);
          const isNut = fret === 0;
          const wireW = isNut ? 4.8 : Math.max(1.0, 2.2 - 1.0 * u);

          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.lineWidth = wireW + 0.7;
          ctx.beginPath();
          ctx.moveTo(pTop.x + 1, pTop.y);
          ctx.lineTo(pBot.x + 1, pBot.y);
          ctx.stroke();

          ctx.strokeStyle = isNut ? '#F1ECE1' : `rgba(203,213,225,${0.78 - 0.2 * u})`;
          ctx.lineWidth = wireW;
          ctx.beginPath();
          ctx.moveTo(pTop.x, pTop.y);
          ctx.lineTo(pBot.x, pBot.y);
          ctx.stroke();
        }

        if (fret >= 1) {
          const midU = fretToU(fret - 0.5);
          if (INLAY_FRETS.has(fret)) {
            const c = project(midU, 0.5);
            const r = Math.max(2.2, Math.min(5.2, neckHeight * 0.052 * (1 - 0.16 * midU)));
            ctx.fillStyle = 'rgba(234,228,215,0.48)';
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
            ctx.fill();
          } else if (DOUBLE_INLAY_FRETS.has(fret)) {
            const r = Math.max(2.0, Math.min(4.6, neckHeight * 0.046 * (1 - 0.16 * midU)));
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
            ctx.fillStyle = 'rgba(203,213,225,0.82)';
            ctx.font = '500 9.5px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(String(fret), lbl.x, botY + 5);
          }
        }
      }

      // ================= D. METALLIC STRINGS + PHYSICAL BEND DEFLECTION =================
      const activeBendByString = new Map<
        number,
        {
          fret: number;
          deflectPx: number;
          badge: string;
          alpha: number;
          dotX: number;
          dotY: number;
          baseColor: string;
        }
      >();

      for (const note of activeNotes) {
        if (note.technique !== 'BEND') continue;
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const v = (sIdx + 0.5) / stringCount;
        const u = Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5)));
        const anchor = project(u, v);

        const curve = note.bendPoints && note.bendPoints.length > 0
          ? evaluatePitchCurve(note.bendPoints, beatProg)
          : {
              semitones: note.bendSemitones * Math.min(1, beatProg * 1.6),
              peakSemitones: Math.max(0.5, note.bendSemitones),
              isReleasing: false,
            };

        const dir = sIdx < stringCount / 2 ? 1 : -1;
        const maxShift = Math.max(10, (neckHeight / stringCount) * 1.15);
        const normBend = Math.max(0, Math.min(1.6, Math.abs(curve.semitones) / 2));
        const deflectPx = dir * normBend * maxShift;

        const fadeIn = beatProg < 0.12 ? beatProg / 0.12 : 1;
        const fadeOut = beatProg > 0.85 ? Math.max(0, (1 - beatProg) / 0.15) : 1;
        const badgeAlpha = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));

        activeBendByString.set(sIdx, {
          fret: note.fret,
          deflectPx,
          badge: formatBendIntervalBadge(curve.peakSemitones || note.bendSemitones || 2, curve.isReleasing),
          alpha: badgeAlpha,
          dotX: anchor.x,
          dotY: anchor.y + deflectPx,
          baseColor: '#FBBF24',
        });
      }

      const whammyGlow = Math.min(1, Math.abs(anim.whammySemitones) / 2.2);
      const hasActiveWhammy = whammyGlow > 0.03;
      let hasActiveVibration = false;

      for (let sIdx = 0; sIdx < stringCount; sIdx++) {
        const v = stringCount === 1 ? 0.5 : (sIdx + 0.5) / stringCount;
        const gauge = sIdx / Math.max(1, stringCount - 1);
        const isWound = p.isBassFallback || sIdx >= stringCount / 2;
        const thickness = 1.1 + gauge * (p.isBassFallback ? 3.0 : 2.3);
        const baseColor = isWound ? '#D8CCB8' : '#E2E8F0';
        const pNut = project(0, v);
        const pNeckEnd = project(1, v);
        const pBridge = { x: bridgeX, y: topY + neckHeight * v };
        const pPeg = pegPositions[sIdx] ?? { x: headStartX + 12, y: pNut.y };

        // Segment 1: Peg -> Nut (headstock)
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = Math.max(0.85, thickness * 0.85);
        ctx.beginPath();
        ctx.moveTo(pPeg.x, pPeg.y);
        ctx.lineTo(pNut.x, pNut.y);
        ctx.stroke();

        const bendInfo = activeBendByString.get(sIdx);
        const strikeAt = anim.stringStrikeMs.get(sIdx) ?? -9999;
        const elapsed = nowMs - strikeAt;
        const vibAmp = dampedStringVibrationAmplitude(elapsed, STRIKE_EFFECT_MS);
        if (elapsed >= 0 && elapsed < STRIKE_EFFECT_MS) hasActiveVibration = true;

        // Subtle whammy pitch-shift glow on sounding strings
        const isSounding = activeNotes.some((n) => (stringCount - n.stringNumber) === sIdx) || elapsed < 500;
        if (hasActiveWhammy && isSounding) {
          ctx.strokeStyle = anim.whammySemitones < 0
            ? `rgba(56, 189, 248, ${whammyGlow * 0.55})`
            : `rgba(192, 132, 252, ${whammyGlow * 0.55})`;
          ctx.lineWidth = thickness * 3.2;
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y);
          ctx.lineTo(pBridge.x, pBridge.y);
          ctx.stroke();
        }

        if (bendInfo) {
          // Physical quadratic Bézier string deflection across nut -> bent fret -> bridge
          const bx = bendInfo.dotX;
          const by = bendInfo.dotY;

          // Nut -> bent point
          ctx.strokeStyle = 'rgba(251,191,36,0.34)';
          ctx.lineWidth = thickness * 2.4;
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y);
          ctx.quadraticCurveTo((pNut.x + bx) * 0.5, pNut.y + bendInfo.deflectPx * 0.3, bx, by);
          ctx.stroke();

          ctx.strokeStyle = '#FEF3C7';
          ctx.lineWidth = thickness * 1.05;
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y);
          ctx.quadraticCurveTo((pNut.x + bx) * 0.5, pNut.y + bendInfo.deflectPx * 0.3, bx, by);
          ctx.stroke();

          // Bent point -> bridge saddle
          ctx.strokeStyle = 'rgba(251,191,36,0.38)';
          ctx.lineWidth = thickness * 2.6;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo((bx + pBridge.x) * 0.5, pBridge.y + bendInfo.deflectPx * 0.42, pBridge.x, pBridge.y);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = thickness * 1.1;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo((bx + pBridge.x) * 0.5, pBridge.y + bendInfo.deflectPx * 0.42, pBridge.x, pBridge.y);
          ctx.stroke();
        } else if (vibAmp !== 0) {
          const sf = anim.stringStrikeFret.get(sIdx) ?? 0;
          const uVib = sf <= 0 ? 0 : Math.max(0, Math.min(1, fretToU(sf - 0.5)));
          const anchorP = project(uVib, v);
          if (uVib > 0.005) {
            ctx.strokeStyle = baseColor;
            ctx.lineWidth = thickness;
            ctx.beginPath();
            ctx.moveTo(pNut.x, pNut.y);
            ctx.lineTo(anchorP.x, anchorP.y);
            ctx.stroke();
          }

          const maxDisp = (6.0 * (1 - gauge * 0.25)) * vibAmp;
          ctx.beginPath();
          const segs = 20;
          for (let k = 0; k <= segs; k++) {
            const t = k / segs;
            const x = anchorP.x + (pBridge.x - anchorP.x) * t;
            const baseY = anchorP.y + (pBridge.y - anchorP.y) * t;
            const wy = baseY + Math.sin(Math.PI * t) * maxDisp;
            if (k === 0) ctx.moveTo(x, wy);
            else ctx.lineTo(x, wy);
          }
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = thickness * 2.2;
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = thickness * 1.05;
          ctx.stroke();
        } else {
          // Drop shadow
          ctx.strokeStyle = 'rgba(0,0,0,0.38)';
          ctx.lineWidth = thickness * 0.9;
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y + thickness * 0.8);
          ctx.lineTo(pNeckEnd.x, pNeckEnd.y + thickness * 0.8);
          ctx.lineTo(pBridge.x, pBridge.y + thickness * 0.8);
          ctx.stroke();

          ctx.strokeStyle = baseColor;
          ctx.lineWidth = thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y);
          ctx.lineTo(pNeckEnd.x, pNeckEnd.y);
          ctx.lineTo(pBridge.x, pBridge.y);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.32)';
          ctx.lineWidth = Math.max(0.55, thickness * 0.28);
          ctx.beginPath();
          ctx.moveTo(pNut.x, pNut.y - thickness * 0.2);
          ctx.lineTo(pBridge.x, pBridge.y - thickness * 0.2);
          ctx.stroke();
        }

        // Crisp tuning label just left of the nut
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 9px Inter, system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(tuningLabels[sIdx] ?? '', pNut.x - 6, pNut.y);
      }

      // ================= E. ELECTRIC GUITAR WHAMMY BAR =================
      if (isElectricGuitar) {
        const armAnchorX = bridgeX + bridgeW * 0.1;
        const armAnchorY = botY - 8;
        const baseLen = Math.min(bodyW * 0.56, 76);
        const angleRad = 2.48 + Math.max(-0.55, Math.min(0.65, anim.whammySemitones * 0.13));
        const elbowX = armAnchorX + Math.cos(angleRad) * (baseLen * 0.56);
        const elbowY = armAnchorY + Math.sin(angleRad) * (baseLen * 0.56);
        const tipX = elbowX + Math.cos(angleRad - 0.18) * (baseLen * 0.44);
        const tipY = elbowY + Math.sin(angleRad - 0.18) * (baseLen * 0.44);

        // Collar socket
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(armAnchorX, armAnchorY, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Arm drop shadow
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(armAnchorX, armAnchorY + 4);
        ctx.quadraticCurveTo(elbowX, elbowY + 5, tipX, tipY + 6);
        ctx.stroke();

        // Pitch-shift glow around arm while active
        if (hasActiveWhammy) {
          ctx.strokeStyle = anim.whammySemitones < 0
            ? `rgba(56, 189, 248, ${whammyGlow * 0.6})`
            : `rgba(192, 132, 252, ${whammyGlow * 0.6})`;
          ctx.lineWidth = 8.5;
          ctx.beginPath();
          ctx.moveTo(armAnchorX, armAnchorY);
          ctx.quadraticCurveTo(elbowX, elbowY, tipX, tipY);
          ctx.stroke();
        }

        // Sleek chrome arm
        const armGrad = ctx.createLinearGradient(armAnchorX, armAnchorY, tipX, tipY);
        armGrad.addColorStop(0, '#F1F5F9');
        armGrad.addColorStop(0.5, '#94A3B8');
        armGrad.addColorStop(1, '#E2E8F0');
        ctx.strokeStyle = armGrad;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(armAnchorX, armAnchorY);
        ctx.quadraticCurveTo(elbowX, elbowY, tipX, tipY);
        ctx.stroke();

        // White tip cap
        const tipAngle = Math.atan2(tipY - elbowY, tipX - elbowX);
        ctx.save();
        ctx.translate(tipX, tipY);
        ctx.rotate(tipAngle);
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(-2, -3.2, 11, 6.4, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // ================= F. ANTICIPATION RINGS =================
      if (nextBeat) {
        const prog = anticipationProgress(p.currentTick, nextBeat.startTick, 1440) ?? 0.22;
        for (const note of nextBeat.notes) {
          const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
          const u = Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5)));
          const center = project(u, (sIdx + 0.5) / stringCount);
          const col = resolvedColor(note.finger);
          const baseR = Math.max(5.5, Math.min(11.5, (neckHeight / stringCount) * 0.36 * (1 - 0.14 * u)));
          const outerR = baseR * (1.08 + (1 - prog) * 0.88);

          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.28 + prog * 0.52;
          ctx.lineWidth = 1.6 + prog;
          ctx.beginPath();
          ctx.arc(center.x, center.y, outerR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = 0.78;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(center.x, center.y, baseR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // ================= G. DOUBLE-STOPS / CHORDS CONNECTOR =================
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
        ctx.lineWidth = Math.max(10, Math.min(20, (neckHeight / stringCount) * 0.86));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      // ================= H. SLIDES & HAMMER-ON / PULL-OFF =================
      for (const note of activeNotes) {
        if (note.technique !== 'SLIDE' && note.technique !== 'HAMMER_ON' && note.technique !== 'PULL_OFF') continue;
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const v = (sIdx + 0.5) / stringCount;
        const origin = project(Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5))), v);
        const col = resolvedColor(note.finger);

        if (note.technique === 'SLIDE') {
          const tFret = note.techniqueTargetFret ?? note.fret + 2;
          const target = project(Math.max(0, Math.min(1, fretToU(tFret === 0 ? 0 : tFret - 0.5))), v);
          ctx.strokeStyle = `${col}60`;
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();

          const cxPt = origin.x + (target.x - origin.x) * beatProg;
          const cyPt = origin.y + (target.y - origin.y) * beatProg;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(cxPt, cyPt, 4.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const tFret = note.techniqueTargetFret ?? (note.technique === 'HAMMER_ON' ? note.fret + 2 : Math.max(0, note.fret - 2));
          const target = project(Math.max(0, Math.min(1, fretToU(tFret === 0 ? 0 : tFret - 0.5))), v);
          const lift = (neckHeight / stringCount) * 0.7;
          const mx = (origin.x + target.x) * 0.5;
          const my = Math.min(origin.y, target.y) - lift;
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.quadraticCurveTo(mx, my, target.x, target.y);
          ctx.stroke();

          const inv = 1 - beatProg;
          const hx = inv * inv * origin.x + 2 * inv * beatProg * mx + beatProg * beatProg * target.x;
          const hy = inv * inv * origin.y + 2 * inv * beatProg * my + beatProg * beatProg * target.y;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 8.5px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(note.technique === 'HAMMER_ON' ? 'H' : 'P', mx, my - 2);
        }
      }

      // ================= I. ACTIVE FRET DOTS + BEND PILL BADGE =================
      for (const note of activeNotes) {
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - note.stringNumber));
        const u = Math.max(0, Math.min(1, fretToU(note.fret === 0 ? 0 : note.fret - 0.5)));
        const bendInfo = activeBendByString.get(sIdx);
        const baseCenter = project(u, (sIdx + 0.5) / stringCount);
        const center = bendInfo ? { x: bendInfo.dotX, y: bendInfo.dotY } : baseCenter;
        const col = bendInfo ? '#F59E0B' : resolvedColor(note.finger);
        const baseR = Math.max(6.2, Math.min(13, (neckHeight / stringCount) * 0.42 * (1 - 0.14 * u)));

        const strikeAt = anim.stringStrikeMs.get(sIdx) ?? -9999;
        const elapsed = nowMs - strikeAt;
        if (elapsed >= 0 && elapsed < STRIKE_EFFECT_MS) {
          const sp = elapsed / STRIKE_EFFECT_MS;
          ctx.strokeStyle = `rgba(255,255,255,${(1 - sp) * 0.62})`;
          ctx.lineWidth = 2.5 * (1 - sp * 0.55);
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

        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (p.showFingerNumbers) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 9.5px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(note.finger), center.x, center.y + 0.5);
        }

        // Minimal floating bend pill badge beside the active fret dot
        if (bendInfo && bendInfo.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = bendInfo.alpha;
          ctx.font = '700 9px Inter, system-ui, sans-serif';
          const textW = ctx.measureText(bendInfo.badge).width;
          const padX = 5;
          const badgeW = Math.max(18, textW + padX * 2);
          const badgeH = 15;
          const bx = center.x + baseR + 5;
          const by = center.y - badgeH * 0.5;

          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.strokeStyle = '#FBBF24';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.roundRect(bx, by, badgeW, badgeH, 999);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FEF3C7';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(bendInfo.badge, bx + badgeW * 0.5, by + badgeH * 0.5 + 0.4);
          ctx.restore();
        }
      }

      ctx.restore();

      const keepAnimating =
        p.isPlaying ||
        !gh.settled ||
        !cz.settled ||
        !cx.settled ||
        !cy.settled ||
        !wh.settled ||
        hasActiveVibration;

      if (keepAnimating) {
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
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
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
    zoom,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    isLandscape,
    isFocusMode,
    isPlaying,
  ]);

  const zoomLabel = Math.abs(zoom - 1.0) < 0.02
    ? 'Fit'
    : `${zoom.toFixed(2).replace(/\.?0+$/, '')}x`;

  return (
    <div className="fretboard-stage-wrap">
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      <div className="fretboard-zoom-bar" aria-label="Fretboard zoom controls">
        <button
          className="fretboard-zoom-btn"
          aria-label="Zoom out"
          disabled={zoom <= 0.85}
          onClick={() => onZoomChange(clampFretboardZoom(zoom - ZOOM_STEP))}
        >
          −
        </button>
        <button
          className="fretboard-zoom-btn tabular-nums"
          aria-label="Reset zoom to fit"
          onClick={() => onZoomChange(1.0)}
        >
          {zoomLabel}
        </button>
        <button
          className="fretboard-zoom-btn"
          aria-label="Zoom in"
          disabled={zoom >= 3.0}
          onClick={() => onZoomChange(clampFretboardZoom(zoom + ZOOM_STEP))}
        >
          +
        </button>
      </div>
    </div>
  );
}
