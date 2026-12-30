import { useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { BarTickRange } from '../../engine/practiceModels';
import {
  getProfileInlayDots,
  type FrettedInstrumentProfile,
} from '../../music/frettedProfiles';
import { DEFAULT_TICKS_PER_BEAT, type PlaybackClock } from '../../music/playbackClock';
import {
  DEFAULT_ACTIVE_AMBER,
  FINGER_COLORS,
  formatFingerBadge,
  resolveActiveNoteColor,
  type Finger,
  type FretboardTrackTimeline,
  type SolvedFretboardBeat,
} from '../../music/playAlongModels';
import {
  buildCapoMesh,
  buildGuitarHardware,
  type BuiltCapoMesh,
  type BuiltGuitarHardware,
} from '../../music/threeGuitarBuilder';
import {
  computeGhostFingerTargets,
  computeGhostHandPalmGeometry,
  computeGhostKnucklePoint,
  computeNeckFadeOutTicks,
  computeNeckLookaheadTicks,
  computeNeckNoteVisualState,
  computeNeckWidthAtZ,
  computeNextNoteGuideArc,
  computeNotePhysicalZ,
  computePitchStopZ,
  computeRuleOf18FretZ,
  computeStringRayX,
  computeTaperedStringX,
  computeTargetNeckSlideZ,
  computeThreeNeckCameraFraming,
  GUITAR_NECK_DIMENSIONS,
  resolvePhysicalFret,
  type NeckDimensions,
  type NeckNotePhase,
  type NextNoteGuideArc,
} from '../../music/threeNeckMath';
import { stepCriticallyDampedSpring } from '../../music/visualizerMath';
import type { AccentPreset, BassStringCount, GuitarStyle, UkuleleTuningMode } from '../../storage/db';
import {
  INSTRUMENT_THEMES,
  normalizeAccentPreset,
  type InstrumentThemeId,
} from '../../styles/instrumentThemes';
import type { ResolvedTheme } from '../../utils/practiceLayout';
import { FloatingHorizontalTabOverlay } from './FloatingHorizontalTabOverlay';

const FRETBOARD_THICKNESS = 0.09;
const MAPLE_BACK_DEPTH = 0.24;
const MAX_NOTE_SPRITES = 24;

interface HybridNotedropStageProps {
  timeline?: FretboardTrackTimeline;
  barRanges: BarTickRange[];
  playbackClockRef: RefObject<PlaybackClock>;
  clockVersion: number;
  effectiveBpm: number;
  isPlaying: boolean;
  frettedProfile: FrettedInstrumentProfile;
  showTabOverlay?: boolean;
  resolvedTheme?: ResolvedTheme;
  accentPreset?: AccentPreset;
  guitarStyle?: GuitarStyle;
  onGuitarStyleChange?: (style: GuitarStyle) => void;
  onBassStringCountChange?: (count: BassStringCount) => void;
  ukuleleTuningMode?: UkuleleTuningMode;
  onUkuleleTuningModeChange?: (mode: UkuleleTuningMode) => void;
  showViolinFingerTapes?: boolean;
  onShowViolinFingerTapesChange?: (show: boolean) => void;
  showGhostHand?: boolean;
  showFingerNumbers?: boolean;
  colorCodeFingers?: boolean;
  showUpcomingNotes?: boolean;
  upcomingNoteIntensity?: number;
  upcomingLookAheadSec?: number;
  showNextNoteGuide?: boolean;
}

/**
 * Generates a high-resolution procedural dark rosewood wood-grain texture
 * so the 3D neck renders cleanly offline with zero external image requests.
 */
function createRosewoodTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
    baseGrad.addColorStop(0, '#1d100a');
    baseGrad.addColorStop(0.35, '#331c12');
    baseGrad.addColorStop(0.7, '#3f2416');
    baseGrad.addColorStop(1, '#26140d');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Organic longitudinal rosewood streaks
    for (let i = 0; i < 160; i++) {
      const x = (i / 159) * w + Math.sin(i * 1.9) * 3;
      const alpha = 0.06 + (i % 5) * 0.025;
      ctx.strokeStyle = i % 3 === 0 ? `rgba(116, 68, 38, ${alpha})` : `rgba(16, 8, 5, ${alpha + 0.04})`;
      ctx.lineWidth = 1 + (i % 4) * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + Math.sin(i * 0.7) * 7,
        h * 0.33,
        x - Math.cos(i * 0.5) * 7,
        h * 0.66,
        x + Math.sin(i * 1.1) * 4,
        h
      );
      ctx.stroke();
    }

    // Subtle pore grain speckles
    ctx.fillStyle = 'rgba(10, 5, 3, 0.24)';
    for (let p = 0; p < 550; p++) {
      const px = (Math.sin(p * 12.9898) * 43758.5453) % 1;
      const py = (Math.sin(p * 78.233) * 43758.5453) % 1;
      ctx.fillRect(Math.abs(px) * w, Math.abs(py) * h, 1.4, 3 + (p % 6));
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a soft vertical fade alpha texture for the amber-gold string glow tube.
 */
function createGlowFadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(245, 166, 35, 0)');
    grad.addColorStop(0.28, 'rgba(245, 166, 35, 0.35)');
    grad.addColorStop(0.5, 'rgba(255, 224, 150, 0.95)');
    grad.addColorStop(0.72, 'rgba(245, 166, 35, 0.35)');
    grad.addColorStop(1, 'rgba(245, 166, 35, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a clean tapered trapezoidal 3D box (narrow at z0, wider at z1).
 */
function createTrapezoidSlabGeometry(
  widthStart: number,
  widthEnd: number,
  zStart: number,
  zEnd: number,
  yTop: number,
  yBottom: number
): THREE.BufferGeometry {
  const hw0 = widthStart * 0.5;
  const hw1 = widthEnd * 0.5;

  // 8 corners
  const v = {
    tln: [-hw0, yTop, zStart],
    trn: [hw0, yTop, zStart],
    tlf: [-hw1, yTop, zEnd],
    trf: [hw1, yTop, zEnd],
    bln: [-hw0, yBottom, zStart],
    brn: [hw0, yBottom, zStart],
    blf: [-hw1, yBottom, zEnd],
    brf: [hw1, yBottom, zEnd],
  };

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };

  // Top face (+Y)
  pushQuad(v.tln, v.tlf, v.trf, v.trn, 0, 0, 1, 2.2);
  // Bottom face (-Y)
  pushQuad(v.bln, v.brn, v.brf, v.blf);
  // Left side (-X, warm maple/amber binding edge)
  pushQuad(v.tln, v.bln, v.blf, v.tlf, 0, 0, 1, 2);
  // Right side (+X)
  pushQuad(v.trn, v.trf, v.brf, v.brn);
  // Near end (zStart)
  pushQuad(v.tln, v.trn, v.brn, v.bln);
  // Far end (zEnd)
  pushQuad(v.tlf, v.blf, v.brf, v.trf);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * High-DPI circular active note pill texture for camera-facing THREE.Sprite.
 * Supports finger color-coding, fallback amber, and optional mini finger badge.
 */
function createNoteBadgeTexture(
  fret: number,
  colorHex: string,
  fingerBadge: string
): THREE.CanvasTexture {
  const size = 144;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const isLightFill = colorHex.toLowerCase() === DEFAULT_ACTIVE_AMBER || colorHex.toLowerCase() === '#22c55e' || colorHex.toLowerCase() === '#f97316';

    // Outer glow bloom
    const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 66);
    glow.addColorStop(0, `${colorHex}cc`);
    glow.addColorStop(0.55, `${colorHex}48`);
    glow.addColorStop(1, `${colorHex}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 66, 0, Math.PI * 2);
    ctx.fill();

    // Solid color-coded disc
    ctx.fillStyle = colorHex;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();

    // Subtle specular rim highlight
    const sheen = ctx.createRadialGradient(cx - 12, cy - 14, 2, cx, cy, 40);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Bold fret number (never obscured)
    ctx.fillStyle = isLightFill ? '#0b1220' : '#ffffff';
    ctx.font = `800 ${fret >= 10 ? 40 : 48}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fret), cx, cy + 2);

    // Mini finger number badge tucked on upper-right shoulder
    if (fingerBadge) {
      const bx = cx + 32;
      const by = cy - 30;
      ctx.fillStyle = '#0b1220';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, by, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = colorHex;
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fingerBadge, bx, by + 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Translucent preview ring texture for upcoming "ghost" notes on the 3D fretboard.
 * Uses a readable backing disc + crisp outline (tinted softly by finger color when enabled)
 * so previews remain unmistakable against dark rosewood and silver frets without string glow.
 */
function createGhostBadgeTexture(
  fret: number,
  theme: ResolvedTheme,
  accentHex: string | null
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const isLight = theme === 'light';

    // Readable semi-transparent backing disc
    ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(11, 18, 32, 0.58)';
    ctx.beginPath();
    ctx.arc(cx, cy, 38, 0, Math.PI * 2);
    ctx.fill();

    // Subtle muted accent wash when finger color-coding is enabled
    if (accentHex) {
      ctx.fillStyle = `${accentHex}38`;
      ctx.beginPath();
      ctx.arc(cx, cy, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp outer ring
    ctx.strokeStyle = accentHex
      ? accentHex
      : (isLight ? 'rgba(51, 65, 85, 0.92)' : 'rgba(226, 232, 240, 0.96)');
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.stroke();

    // Sharp fret number inside ghost ring
    ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
    ctx.font = `800 ${fret >= 10 ? 36 : 44}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fret), cx, cy + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft-edged dashed alpha texture along U (0 -> 1) that fades gently
 * from the active note toward the next upcoming note.
 */
function createGuideArcTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const dashCount = 7;
    const slotW = w / dashCount;
    for (let i = 0; i < dashCount; i++) {
      const x0 = i * slotW + slotW * 0.16;
      const dashW = slotW * 0.62;
      const t = (i + 0.5) / dashCount;
      const edgeFade = t < 0.08 ? t / 0.08 : 1;
      const alpha = (0.95 - t * 0.73) * Math.max(0.25, edgeFade);
      const grad = ctx.createLinearGradient(x0, 0, x0 + dashW, 0);
      grad.addColorStop(0, `rgba(255, 255, 255, 0)`);
      grad.addColorStop(0.22, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.78, `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 255, 255, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, dashW, h);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a slender quadratic Bezier tube geometry with vertex-color gradient
 * interpolating smoothly from startColorHex to endColorHex along uv.x.
 */
function buildGuideTubeGeometry(
  arc: NextNoteGuideArc,
  startColorHex: string,
  endColorHex: string
): THREE.TubeGeometry {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(arc.start.x, arc.start.y, arc.start.z),
    new THREE.Vector3(arc.control.x, arc.control.y, arc.control.z),
    new THREE.Vector3(arc.end.x, arc.end.y, arc.end.z)
  );
  const geom = new THREE.TubeGeometry(curve, 24, 0.022, 6, false);
  const uvAttr = geom.getAttribute('uv');
  const startCol = new THREE.Color(startColorHex);
  const endCol = new THREE.Color(endColorHex);
  const workCol = new THREE.Color();
  const colors = new Float32Array(uvAttr.count * 3);
  for (let i = 0; i < uvAttr.count; i++) {
    const t = Math.max(0, Math.min(1, uvAttr.getX(i)));
    workCol.copy(startCol).lerp(endCol, t);
    colors[i * 3] = workCol.r;
    colors[i * 3 + 1] = workCol.g;
    colors[i * 3 + 2] = workCol.b;
  }
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geom;
}

/**
 * Crisp floating fret number texture placed alongside the upper-right neck edge.
 */
function createFretLabelTexture(fret: number, active: boolean, theme: ResolvedTheme): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (theme === 'light') {
      ctx.fillStyle = active ? '#d97706' : 'rgba(51, 65, 85, 0.78)';
    } else {
      ctx.fillStyle = active ? '#f5a623' : 'rgba(203, 213, 225, 0.72)';
    }
    ctx.font = `${active ? '800' : '600'} 44px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fret), size * 0.5, size * 0.5 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a straight cylindrical tube running between two 3D points.
 */
function orientCylinderBetween(
  mesh: THREE.Mesh,
  start: THREE.Vector3,
  end: THREE.Vector3
) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  if (len > 1e-6) {
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
}

export function HybridNotedropStage({
  timeline,
  barRanges,
  playbackClockRef,
  clockVersion,
  effectiveBpm,
  isPlaying,
  frettedProfile,
  showTabOverlay = false,
  resolvedTheme = 'dark',
  accentPreset = 'lake-placid-blue',
  guitarStyle = 'ELECTRIC',
  onGuitarStyleChange,
  onBassStringCountChange,
  ukuleleTuningMode = 'HIGH_G',
  onUkuleleTuningModeChange,
  showViolinFingerTapes = true,
  onShowViolinFingerTapesChange,
  showGhostHand = true,
  showFingerNumbers = true,
  colorCodeFingers = true,
  showUpcomingNotes = true,
  upcomingNoteIntensity = 0.7,
  upcomingLookAheadSec = 1.5,
  showNextNoteGuide = true,
}: HybridNotedropStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    timeline,
    effectiveBpm,
    isPlaying,
    frettedProfile,
    showTabOverlay,
    resolvedTheme,
    accentPreset,
    guitarStyle,
    ukuleleTuningMode,
    showViolinFingerTapes,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    showUpcomingNotes,
    upcomingNoteIntensity,
    upcomingLookAheadSec,
    showNextNoteGuide,
  });
  propsRef.current = {
    timeline,
    effectiveBpm,
    isPlaying,
    frettedProfile,
    showTabOverlay,
    resolvedTheme,
    accentPreset,
    guitarStyle,
    ukuleleTuningMode,
    showViolinFingerTapes,
    showGhostHand,
    showFingerNumbers,
    colorCodeFingers,
    showUpcomingNotes,
    upcomingNoteIntensity,
    upcomingLookAheadSec,
    showNextNoteGuide,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ghostCanvas = ghostCanvasRef.current;
    if (!canvas) return;
    const ghostCtx = ghostCanvas ? ghostCanvas.getContext('2d') : null;

    const disposables: Array<{ dispose: () => void }> = [];
    const badgeTextureCache = new Map<string, THREE.CanvasTexture>();
    const ghostTextureCache = new Map<string, THREE.CanvasTexture>();
    const fretLabelCache = new Map<string, THREE.CanvasTexture>();

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 12.6);
    camera.lookAt(0, 0, 0);

    // Scene lighting: Hemisphere + warm angled directional + warm maple edge rim light
    const hemiLight = new THREE.HemisphereLight(0xd6e8ff, 0x162640, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(5.5, 8.5, 10);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf6b96b, 1.05);
    rimLight.position.set(-7.5, -2.5, 5);
    scene.add(rimLight);

    // Transform hierarchy: diagonalGroup -> tiltGroup -> faceCameraGroup -> neckGroup
    const diagonalGroup = new THREE.Group();
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.set(THREE.MathUtils.degToRad(-11), THREE.MathUtils.degToRad(22), 0);
    const faceCameraGroup = new THREE.Group();
    faceCameraGroup.rotation.x = Math.PI / 2;
    const neckGroup = new THREE.Group();

    faceCameraGroup.add(neckGroup);
    tiltGroup.add(faceCameraGroup);
    diagonalGroup.add(tiltGroup);
    scene.add(diagonalGroup);

    // Shared textures & materials for dynamically rebuilt neck geometry
    const rosewoodTex = createRosewoodTexture();
    const fretboardMat = new THREE.MeshStandardMaterial({
      map: rosewoodTex,
      roughness: 0.8,
      metalness: 0.04,
    });
    const ebonyBoardMat = new THREE.MeshStandardMaterial({
      color: 0x101216,
      roughness: 0.42,
      metalness: 0.08,
    });
    const mapleMat = new THREE.MeshStandardMaterial({
      color: 0xc88b4b,
      roughness: 0.52,
      metalness: 0.06,
    });
    const violinNeckMat = new THREE.MeshStandardMaterial({
      color: 0x9e6334,
      roughness: 0.48,
      metalness: 0.05,
    });
    const bindingMat = new THREE.MeshStandardMaterial({
      color: 0xf4e4c7,
      roughness: 0.42,
      metalness: 0.05,
    });
    const nutMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe4,
      roughness: 0.45,
      metalness: 0.05,
    });
    const ebonyNutMat = new THREE.MeshStandardMaterial({
      color: 0x181a20,
      roughness: 0.42,
      metalness: 0.08,
    });
    const tapeMat = new THREE.MeshBasicMaterial({
      color: 0xf5f0e6,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const fretGeom = new THREE.CylinderGeometry(0.022, 0.022, 1, 10);
    fretGeom.rotateZ(Math.PI / 2);
    const fretMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      metalness: 0.9,
      roughness: 0.25,
    });
    const inlayGeom = new THREE.CircleGeometry(0.115, 24);
    inlayGeom.rotateX(-Math.PI / 2);
    const inlayMat = new THREE.MeshStandardMaterial({
      color: 0xf1ece1,
      roughness: 0.28,
      metalness: 0.15,
    });
    disposables.push(
      rosewoodTex,
      fretboardMat,
      ebonyBoardMat,
      mapleMat,
      violinNeckMat,
      bindingMat,
      nutMat,
      ebonyNutMat,
      tapeMat,
      fretGeom,
      fretMat,
      inlayGeom,
      inlayMat
    );

    const getFretLabelTex = (fret: number, active: boolean, theme: ResolvedTheme) => {
      const key = `${fret}_${active ? 'a' : 'n'}_${theme}`;
      let tex = fretLabelCache.get(key);
      if (!tex) {
        tex = createFretLabelTexture(fret, active, theme);
        fretLabelCache.set(key, tex);
      }
      return tex;
    };

    // Dynamic neck geometry container (rebuilt cleanly on profile switch)
    const neckGeometryContainer = new THREE.Group();
    neckGroup.add(neckGeometryContainer);
    let neckGeometryDisposables: Array<{ dispose: () => void }> = [];
    const fretLabelSprites = new Map<number, { sprite: THREE.Sprite; isActive: boolean; theme: ResolvedTheme; visible: boolean }>();
    let fingerTapesGroup: THREE.Group | null = null;
    let builtNeckProfileId: string | null = null;
    let activeDims: NeckDimensions = GUITAR_NECK_DIMENSIONS;
    let activeNeckEndZ = computeRuleOf18FretZ(activeDims.maxFrets, activeDims.scaleLength);

    const rebuildNeckGeometry = (profile: FrettedInstrumentProfile) => {
      for (const obj of neckGeometryDisposables) obj.dispose();
      neckGeometryDisposables = [];
      neckGeometryContainer.clear();
      fretLabelSprites.clear();
      fingerTapesGroup = null;

      activeDims = profile.neckDimensions;
      activeNeckEndZ = computeRuleOf18FretZ(activeDims.maxFrets, activeDims.scaleLength);
      const isFretless = Boolean(profile.isFretless);
      const curTheme = propsRef.current.resolvedTheme;

      // 1. Fingerboard slab (smooth dark ebony for fretless Violin; rosewood for fretted)
      const fretboardGeom = createTrapezoidSlabGeometry(
        activeDims.nutWidth,
        activeDims.endWidth,
        0,
        activeNeckEndZ,
        0,
        -FRETBOARD_THICKNESS
      );
      neckGeometryContainer.add(
        new THREE.Mesh(fretboardGeom, isFretless ? ebonyBoardMat : fretboardMat)
      );
      neckGeometryDisposables.push(fretboardGeom);

      // 2. Neck Back (dark maple on Violin; warm maple/amber + cream binding on Guitar/Bass/Uke)
      const mapleBackGeom = createTrapezoidSlabGeometry(
        activeDims.nutWidth + (isFretless ? 0.02 : 0.04),
        activeDims.endWidth + (isFretless ? 0.02 : 0.04),
        0,
        activeNeckEndZ,
        -FRETBOARD_THICKNESS,
        -FRETBOARD_THICKNESS - MAPLE_BACK_DEPTH
      );
      neckGeometryContainer.add(
        new THREE.Mesh(mapleBackGeom, isFretless ? violinNeckMat : mapleMat)
      );
      neckGeometryDisposables.push(mapleBackGeom);

      if (!isFretless) {
        const bindingGeom = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
        const bindingMesh = new THREE.Mesh(bindingGeom, bindingMat);
        orientCylinderBetween(
          bindingMesh,
          new THREE.Vector3(-activeDims.nutWidth * 0.5 - 0.008, -FRETBOARD_THICKNESS * 0.5, 0),
          new THREE.Vector3(-activeDims.endWidth * 0.5 - 0.008, -FRETBOARD_THICKNESS * 0.5, activeNeckEndZ)
        );
        neckGeometryContainer.add(bindingMesh);
        neckGeometryDisposables.push(bindingGeom);
      }

      // 4. Nut at fret 0 (ebony for Violin; ivory bone for fretted)
      const nutGeom = new THREE.BoxGeometry(activeDims.nutWidth + 0.04, 0.095, 0.14);
      const nutMesh = new THREE.Mesh(nutGeom, isFretless ? ebonyNutMat : nutMat);
      nutMesh.position.set(0, 0.036, 0.01);
      neckGeometryContainer.add(nutMesh);
      neckGeometryDisposables.push(nutGeom);

      if (isFretless) {
        // Optional beginner tape strips across 1st-position stops (2, 4, 5, 7) — NO fret wires, NO pearl dots
        const tapePositions = profile.fingerTapePositions ?? [];
        if (tapePositions.length > 0) {
          fingerTapesGroup = new THREE.Group();
          for (const pos of tapePositions) {
            const z = computeRuleOf18FretZ(pos, activeDims.scaleLength);
            const w = computeNeckWidthAtZ(z, activeDims.maxFrets, activeDims);
            const tapeGeom = new THREE.BoxGeometry(w + 0.01, 0.008, 0.042);
            const tapeMesh = new THREE.Mesh(tapeGeom, tapeMat);
            tapeMesh.position.set(0, 0.005, z);
            fingerTapesGroup.add(tapeMesh);
            neckGeometryDisposables.push(tapeGeom);
          }
          fingerTapesGroup.visible = propsRef.current.showViolinFingerTapes;
          neckGeometryContainer.add(fingerTapesGroup);
        }
      } else {
        // 5. Metallic Silver Fret Wires (rule-of-18 spacing)
        for (let fret = 1; fret <= activeDims.maxFrets; fret++) {
          const z = computeRuleOf18FretZ(fret, activeDims.scaleLength);
          const w = computeNeckWidthAtZ(z, activeDims.maxFrets, activeDims);
          const wire = new THREE.Mesh(fretGeom, fretMat);
          wire.scale.set(w + 0.02, 1, 1);
          wire.position.set(0, 0.022, z);
          neckGeometryContainer.add(wire);
        }

        // 6. Flat Pearl Inlay Discs driven by profile config
        for (let fret = 1; fret <= activeDims.maxFrets; fret++) {
          const offsets = getProfileInlayDots(fret, profile);
          if (offsets.length === 0) continue;
          const midZ = computePitchStopZ(fret, activeDims.scaleLength, false);
          const w = computeNeckWidthAtZ(midZ, activeDims.maxFrets, activeDims);
          for (const normOff of offsets) {
            const dot = new THREE.Mesh(inlayGeom, inlayMat);
            dot.position.set(normOff * w, 0.005, midZ);
            neckGeometryContainer.add(dot);
          }
        }
      }

      // 7. Floating Position/Fret Number Sprites along upper-right edge (+X)
      const tapeSet = new Set(profile.fingerTapePositions ?? []);
      for (let fret = 1; fret <= activeDims.maxFrets; fret++) {
        const midZ = computePitchStopZ(fret, activeDims.scaleLength, isFretless);
        const w = computeNeckWidthAtZ(midZ, activeDims.maxFrets, activeDims);
        const mat = new THREE.SpriteMaterial({
          map: getFretLabelTex(fret, false, curTheme),
          transparent: true,
          depthTest: false,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(w * 0.5 + 0.30, 0.08, midZ);
        sprite.scale.set(0.50, 0.50, 1);
        const showDefault = !isFretless || (propsRef.current.showViolinFingerTapes && (tapeSet.has(fret) || fret === 12));
        sprite.visible = showDefault;
        neckGeometryContainer.add(sprite);
        fretLabelSprites.set(fret, { sprite, isActive: false, theme: curTheme, visible: showDefault });
        neckGeometryDisposables.push(mat);
      }

      builtNeckProfileId = profile.id;
    };

    // 3. Hardware Container (Guitar / Bass / Ukulele Headstock + Body)
    const hardwareContainer = new THREE.Group();
    neckGroup.add(hardwareContainer);
    let currentHardware: BuiltGuitarHardware | null = null;
    let builtHardwareKey = '';

    // 3b. Procedural 3D Capo Container (attached inside neckGroup so it moves/pans/zooms in lockstep)
    const capoContainer = new THREE.Group();
    neckGroup.add(capoContainer);
    let currentCapoMesh: BuiltCapoMesh | null = null;
    let builtCapoKey = '';
    const clearCapoMesh = () => {
      if (currentCapoMesh) {
        capoContainer.remove(currentCapoMesh.group);
        currentCapoMesh.dispose();
        currentCapoMesh = null;
      }
      builtCapoKey = '';
    };

    // 8. Strings & Additive Amber Glow Tubes (driven by FrettedInstrumentProfile)
    const glowFadeTex = createGlowFadeTexture();
    disposables.push(glowFadeTex);

    const stringsContainer = new THREE.Group();
    neckGroup.add(stringsContainer);
    let stringMeshes: Array<{
      base: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      glow: THREE.Mesh;
      glowMat: THREE.MeshBasicMaterial;
      startPos: THREE.Vector3;
      endPos: THREE.Vector3;
      unitDir: THREE.Vector3;
    }> = [];
    let stringDisposables: Array<{ dispose: () => void }> = [];

    const syncHardwareAndStrings = (
      profile: FrettedInstrumentProfile,
      style: GuitarStyle,
      ukeTuning: UkuleleTuningMode,
      themeId: InstrumentThemeId
    ) => {
      const count = profile.stringCount;
      const key = `${profile.id}_${style}_${themeId}_${profile.category === 'UKULELE' ? ukeTuning : 'std'}`;
      if (builtHardwareKey === key && builtNeckProfileId === profile.id) return;

      // Update fretboard side binding tint live without rebuilding geometry
      bindingMat.color.setHex(INSTRUMENT_THEMES[themeId].bindingColorHex);

      if (builtNeckProfileId !== profile.id) {
        rebuildNeckGeometry(profile);
      }

      // Dispose previous headstock/body hardware cleanly before building new style/instrument
      if (currentHardware) {
        hardwareContainer.remove(currentHardware.group);
        currentHardware.dispose();
        currentHardware = null;
      }
      currentHardware = buildGuitarHardware(
        style,
        count,
        FRETBOARD_THICKNESS,
        profile.category,
        profile.neckDimensions,
        themeId
      );
      hardwareContainer.add(currentHardware.group);
      builtHardwareKey = key;

      for (const obj of stringDisposables) obj.dispose();
      stringDisposables = [];
      stringsContainer.clear();
      stringMeshes = [];

      const pegs = currentHardware.pegPositions;
      const isUke = profile.category === 'UKULELE';

      for (let sIdx = 0; sIdx < count; sIdx++) {
        const gaugeCfg = profile.stringGauges[sIdx] ?? profile.stringGauges[profile.stringGauges.length - 1];
        let radius = gaugeCfg?.radius ?? 0.018;
        let isWound = gaugeCfg?.wound ?? false;
        let stringColor = gaugeCfg?.colorHex ?? (isWound ? 0xd4c0a1 : 0xe2e8f0);
        let metalness = gaugeCfg?.metalness ?? (isUke ? 0.12 : 0.88);
        let roughness = gaugeCfg?.roughness ?? (isUke ? 0.34 : 0.25);

        if (isUke && sIdx === count - 1 && ukeTuning === 'LOW_G') {
          // Wound low-G string override when Low-G tuning mode is active
          radius = 0.0235;
          isWound = true;
          stringColor = 0xd4c0a1;
          metalness = 0.8;
          roughness = 0.28;
        } else if (profile.category === 'GUITAR' && style === 'ACOUSTIC') {
          const frac = count <= 1 ? 0.5 : sIdx / (count - 1);
          if (frac >= 0.3) {
            isWound = true;
            stringColor = 0xd69f56;
          }
        }

        const nutPos = new THREE.Vector3(
          computeStringRayX(sIdx, count, 0, activeDims.maxFrets, activeDims),
          0.072,
          0
        );
        const bridgePos = new THREE.Vector3(
          computeStringRayX(sIdx, count, activeDims.bridgeZ, activeDims.maxFrets, activeDims),
          0.072,
          activeDims.bridgeZ
        );
        const unitDir = new THREE.Vector3().subVectors(bridgePos, nutPos).normalize();

        // Main playable string run: Nut (z=0) -> Bridge saddle / ivory pin / tie slot
        // Double-course instruments (Mandolin) render two closely paired parallel strings per course
        const geom = new THREE.CylinderGeometry(radius, radius, 1, 10);
        const mat = new THREE.MeshStandardMaterial({
          color: stringColor,
          metalness,
          roughness,
          emissive: new THREE.Color(0xf5a623),
          emissiveIntensity: 0,
        });
        const courseOffsets = profile.doubleCourse ? [-0.028, 0.028] : [0];
        let mesh!: THREE.Mesh;
        for (const dx of courseOffsets) {
          const courseNut = new THREE.Vector3(nutPos.x + dx, nutPos.y, nutPos.z);
          const courseBridge = new THREE.Vector3(bridgePos.x + dx, bridgePos.y, bridgePos.z);
          const m = new THREE.Mesh(geom, mat);
          orientCylinderBetween(m, courseNut, courseBridge);
          stringsContainer.add(m);
          mesh = m;
        }

        // Headstock string run: Nut slot -> Exact tuning post coordinate
        const pegPos = pegs[sIdx];
        if (pegPos) {
          const headStrGeom = new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 1, 8);
          for (const dx of courseOffsets) {
            const headStrMesh = new THREE.Mesh(headStrGeom, mat);
            orientCylinderBetween(
              headStrMesh,
              new THREE.Vector3(nutPos.x + dx, nutPos.y, nutPos.z),
              new THREE.Vector3(pegPos.x + dx, pegPos.y, pegPos.z)
            );
            stringsContainer.add(headStrMesh);
          }
          stringDisposables.push(headStrGeom);
        }

        // Additive amber-gold glow tube fading smoothly along the string
        const glowGeom = new THREE.CylinderGeometry(radius * 3.1, radius * 3.1, 1, 10, 1, true);
        const glowMat = new THREE.MeshBasicMaterial({
          map: glowFadeTex,
          color: 0xf5a623,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const glowMesh = new THREE.Mesh(glowGeom, glowMat);
        glowMesh.visible = false;
        stringsContainer.add(glowMesh);

        stringMeshes.push({
          base: mesh,
          mat,
          glow: glowMesh,
          glowMat,
          startPos: nutPos,
          endPos: bridgePos,
          unitDir,
        });
        stringDisposables.push(geom, mat, glowGeom, glowMat);
      }
    };

    // 9. Pooled Camera-Facing Active Note Pill Sprites
    const noteSprites: THREE.Sprite[] = [];
    for (let i = 0; i < MAX_NOTE_SPRITES; i++) {
      const mat = new THREE.SpriteMaterial({
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 20;
      neckGroup.add(sprite);
      noteSprites.push(sprite);
      disposables.push(mat);
    }

    // 10. Optional Subtle Next-Note Guide Arc (disposed cleanly on target change / unmount)
    const guideTex = createGuideArcTexture();
    const guideMat = new THREE.MeshBasicMaterial({
      map: guideTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    disposables.push(guideTex, guideMat);
    let guideMesh: THREE.Mesh | null = null;
    let currentGuideKey: string | null = null;
    const clearGuideMesh = () => {
      if (guideMesh) {
        neckGroup.remove(guideMesh);
        guideMesh.geometry.dispose();
        guideMesh = null;
        currentGuideKey = null;
      }
    };

    const getBadgeTex = (fret: number, colorHex: string, fingerBadge: string) => {
      const key = `${fret}_${colorHex}_${fingerBadge}`;
      let tex = badgeTextureCache.get(key);
      if (!tex) {
        tex = createNoteBadgeTexture(fret, colorHex, fingerBadge);
        badgeTextureCache.set(key, tex);
      }
      return tex;
    };

    const getGhostTex = (fret: number, theme: ResolvedTheme, accentHex: string | null) => {
      const key = `${fret}_${theme}_${accentHex ?? 'neutral'}`;
      let tex = ghostTextureCache.get(key);
      if (!tex) {
        tex = createGhostBadgeTexture(fret, theme, accentHex);
        ghostTextureCache.set(key, tex);
      }
      return tex;
    };

    // Gentle pointer drag to slide along the neck manually
    let isDragging = false;
    let dragStartY = 0;
    let manualSlideOffsetZ = 0;
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragStartY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dy = e.clientY - dragStartY;
      dragStartY = e.clientY;
      manualSlideOffsetZ = Math.max(-6, Math.min(12, manualSlideOffsetZ - dy * 0.028));
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let viewW = 1;
    let viewH = 1;
    let framingInitialized = false;
    let targetCamZ = 16.5;
    let targetDiagRad = THREE.MathUtils.degToRad(42);
    let targetOffsetX = -0.35;
    let targetOffsetY = 0;

    const applyFraming = (instant: boolean) => {
      const curProfile = propsRef.current.frettedProfile;
      const framing = computeThreeNeckCameraFraming(
        viewW,
        viewH,
        Boolean(propsRef.current.showTabOverlay),
        curProfile.category === 'UKULELE',
        curProfile.neckDimensions.scaleLength
      );
      camera.fov = framing.fovDeg;
      camera.aspect = viewW / Math.max(1, viewH);
      camera.updateProjectionMatrix();
      targetCamZ = framing.cameraZ;
      targetDiagRad = THREE.MathUtils.degToRad(framing.diagonalAngleDeg);
      targetOffsetX = framing.offsetX;
      targetOffsetY = framing.offsetY;
      if (instant) {
        camera.position.set(0, 0, targetCamZ);
        diagonalGroup.rotation.z = targetDiagRad;
        diagonalGroup.position.set(targetOffsetX, targetOffsetY, 0);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      viewW = rect.width;
      viewH = rect.height;
      renderer.setSize(viewW, viewH, false);
      if (ghostCanvas && ghostCtx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ghostCanvas.width = Math.round(viewW * dpr);
        ghostCanvas.height = Math.round(viewH * dpr);
        ghostCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      applyFraming(!framingInitialized);
      framingInitialized = true;
    };

    // Spring-damped Ghost Hand state (persists smoothly across frames & setting toggles)
    const ghFingers = [1, 2, 3, 4, 5].map((f, idx) => ({
      finger: f as 1 | 2 | 3 | 4 | 5,
      fret: f <= 4 ? 1 + idx : 1,
      fretVel: 0,
      strIdx: 2.2,
      strIdxVel: 0,
      press: 0,
      pressVel: 0,
      active: f <= 4 ? 1 : 0,
      activeVel: 0,
    }));
    const tmpVec = new THREE.Vector3();
    const projectNeckPointToScreen = (lx: number, ly: number, lz: number) => {
      tmpVec.set(lx, ly, lz).applyMatrix4(neckGroup.matrixWorld).project(camera);
      return {
        x: (tmpVec.x * 0.5 + 0.5) * viewW,
        y: (-tmpVec.y * 0.5 + 0.5) * viewH,
      };
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let smoothSlideZ = computeTargetNeckSlideZ(1);
    let prevMs = 0;
    let rafId = 0;

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const dtSec = prevMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000)) : 1 / 60;
      prevMs = nowMs;

      const p = propsRef.current;
      const curProfile = p.frettedProfile;
      const isUke = curProfile.category === 'UKULELE';
      const isFretless = Boolean(curProfile.isFretless);
      const stringCount = curProfile.stringCount;
      const themeId = normalizeAccentPreset(p.accentPreset);
      syncHardwareAndStrings(curProfile, p.guitarStyle, p.ukuleleTuningMode, themeId);

      // Sync procedural 3D Capo mesh (only when capo > 0 on fretted instruments)
      const activeCapo = !isFretless
        ? Math.max(0, Math.min(activeDims.maxFrets - 2, Math.round(p.timeline?.capo ?? 0)))
        : 0;
      if (activeCapo > 0) {
        const capoKey = `${curProfile.id}_${activeCapo}_${themeId}`;
        if (capoKey !== builtCapoKey) {
          clearCapoMesh();
          currentCapoMesh = buildCapoMesh(activeCapo, activeDims, themeId);
          capoContainer.add(currentCapoMesh.group);
          builtCapoKey = capoKey;
        }
      } else if (currentCapoMesh) {
        clearCapoMesh();
      }

      if (fingerTapesGroup) {
        fingerTapesGroup.visible = p.showViolinFingerTapes;
      }

      const displayTick = playbackClockRef.current
        ? playbackClockRef.current.sample(nowMs).tick
        : 0;

      const beats = p.timeline?.beats ?? [];
      let activeBeat: SolvedFretboardBeat | undefined;
      for (let i = beats.length - 1; i >= 0; i--) {
        if (displayTick >= beats[i].startTick && displayTick < beats[i].endTick) {
          activeBeat = beats[i];
          break;
        }
      }
      if (!activeBeat && displayTick === 0 && beats.length > 0) {
        activeBeat = beats[0];
      }
      const nextBeat = activeBeat
        ? beats.find((b) => b.startTick > activeBeat!.startTick)
        : beats.find((b) => b.startTick > displayTick);

      // Smoothly decay manual drag offset once playback resumes
      if (p.isPlaying && !isDragging) {
        manualSlideOffsetZ *= Math.exp(-3.5 * dtSec);
      }

      const targetAnchor = activeBeat?.anchorFret ?? nextBeat?.anchorFret ?? 1;
      const physicalAnchor = activeCapo > 0
        ? Math.max(activeCapo + 1, resolvePhysicalFret(targetAnchor, activeCapo, activeDims.maxFrets))
        : targetAnchor;
      const targetSlideZ = computeTargetNeckSlideZ(
        physicalAnchor,
        activeDims.maxFrets,
        activeDims.scaleLength,
        isFretless
      ) + manualSlideOffsetZ;
      const lerpAlpha = 1 - Math.exp(-5.5 * dtSec);
      smoothSlideZ += (targetSlideZ - smoothSlideZ) * lerpAlpha;
      neckGroup.position.z = -smoothSlideZ;

      // Keep camera framing responsive when toggling Hybrid / Normal or switching profiles
      const liveFraming = computeThreeNeckCameraFraming(
        viewW,
        viewH,
        Boolean(p.showTabOverlay),
        isUke,
        activeDims.scaleLength
      );
      targetCamZ = liveFraming.cameraZ;
      targetDiagRad = THREE.MathUtils.degToRad(liveFraming.diagonalAngleDeg);
      targetOffsetX = liveFraming.offsetX;
      targetOffsetY = liveFraming.offsetY;
      camera.position.z += (targetCamZ - camera.position.z) * lerpAlpha;
      diagonalGroup.rotation.z += (targetDiagRad - diagonalGroup.rotation.z) * lerpAlpha;
      diagonalGroup.position.x += (targetOffsetX - diagonalGroup.position.x) * lerpAlpha;
      diagonalGroup.position.y += (targetOffsetY - diagonalGroup.position.y) * lerpAlpha;

      const activeNotes = (activeBeat?.notes ?? []).filter(
        (n) => n.stringNumber >= 1 && n.stringNumber <= stringCount
      );
      const nextNotes = (nextBeat?.notes ?? []).filter(
        (n) => n.stringNumber >= 1 && n.stringNumber <= stringCount
      );
      const activeFretSet = new Set<number>(
        activeNotes.map((n) => (activeCapo > 0 ? resolvePhysicalFret(n.fret, activeCapo, activeDims.maxFrets) : n.fret))
      );
      const activeByString = new Map<number, { fret: number; finger: Finger }>();
      for (const n of activeNotes) {
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - n.stringNumber));
        activeByString.set(sIdx, { fret: n.fret, finger: n.finger });
      }

      // Update floating fret/position number highlights, theme color & fretless tape visibility
      const curTheme = p.resolvedTheme;
      const tapeSet = isFretless ? new Set(curProfile.fingerTapePositions ?? []) : null;
      for (const [fret, entry] of fretLabelSprites.entries()) {
        const shouldBeActive = activeFretSet.has(fret);
        const shouldBeVisible = !isFretless
          || shouldBeActive
          || (p.showViolinFingerTapes && (Boolean(tapeSet?.has(fret)) || fret === 12));
        if (entry.visible !== shouldBeVisible) {
          entry.visible = shouldBeVisible;
          entry.sprite.visible = shouldBeVisible;
        }
        if (entry.isActive !== shouldBeActive || entry.theme !== curTheme) {
          entry.isActive = shouldBeActive;
          entry.theme = curTheme;
          const mat = entry.sprite.material as THREE.SpriteMaterial;
          mat.map = getFretLabelTex(fret, shouldBeActive, curTheme);
          mat.needsUpdate = true;
          entry.sprite.scale.setScalar(shouldBeActive ? 0.58 : 0.50);
        }
      }

      // Update per-string emissive & additive glow tube (tinted by finger color when enabled)
      for (let sIdx = 0; sIdx < stringMeshes.length; sIdx++) {
        const sm = stringMeshes[sIdx];
        const activeEntry = activeByString.get(sIdx);
        if (activeEntry !== undefined) {
          const glowHex = resolveActiveNoteColor(activeEntry.finger, p.colorCodeFingers);
          sm.mat.emissive.set(glowHex);
          sm.glowMat.color.set(glowHex);
          const noteZ = computeNotePhysicalZ(
            activeEntry.fret,
            activeCapo,
            activeDims.scaleLength,
            isFretless,
            activeDims.maxFrets
          );
          const halfGlow = 2.6;
          const gStartZ = Math.max(0, noteZ - halfGlow);
          const gEndZ = Math.min(activeNeckEndZ, noteZ + halfGlow);
          const gStart = new THREE.Vector3(
            computeTaperedStringX(sIdx, stringCount, gStartZ, activeDims),
            0.072,
            gStartZ
          );
          const gEnd = new THREE.Vector3(
            computeTaperedStringX(sIdx, stringCount, gEndZ, activeDims),
            0.072,
            gEndZ
          );

          orientCylinderBetween(sm.glow, gStart, gEnd);
          sm.glow.visible = true;
          sm.glowMat.opacity += (0.85 - sm.glowMat.opacity) * Math.min(1, dtSec * 14);
          sm.mat.emissiveIntensity += (0.65 - sm.mat.emissiveIntensity) * Math.min(1, dtSec * 14);
        } else {
          sm.glowMat.opacity += (0 - sm.glowMat.opacity) * Math.min(1, dtSec * 10);
          sm.mat.emissiveIntensity += (0 - sm.mat.emissiveIntensity) * Math.min(1, dtSec * 10);
          if (sm.glowMat.opacity < 0.02) {
            sm.glow.visible = false;
            sm.glowMat.opacity = 0;
          }
        }
      }

      // Collect visible note markers (Active > Played > earliest Upcoming ghost),
      // deduplicated by string + fret so overlapping events never fight.
      const lookaheadTicks = p.showUpcomingNotes
        ? computeNeckLookaheadTicks(p.effectiveBpm, p.upcomingLookAheadSec, DEFAULT_TICKS_PER_BEAT)
        : 0;
      const fadeOutTicks = computeNeckFadeOutTicks(p.effectiveBpm, 200, DEFAULT_TICKS_PER_BEAT);
      const visualOptions = {
        showUpcomingNotes: p.showUpcomingNotes,
        upcomingNoteIntensity: p.upcomingNoteIntensity,
      };
      const phaseRank: Record<NeckNotePhase, number> = { ACTIVE: 3, PLAYED: 2, UPCOMING: 1 };
      const markerMap = new Map<
        string,
        {
          stringNumber: number;
          fret: number;
          finger: Finger;
          phase: NeckNotePhase;
          opacity: number;
          scaleFactor: number;
        }
      >();

      for (const beat of beats) {
        if (beat.endTick < displayTick - fadeOutTicks) continue;
        if (beat.startTick > displayTick + lookaheadTicks) break;
        const visual = computeNeckNoteVisualState(
          displayTick,
          beat.startTick,
          beat.endTick,
          lookaheadTicks,
          fadeOutTicks,
          visualOptions
        );
        if (!visual || visual.opacity <= 0.015) continue;

        for (const n of beat.notes) {
          if (n.stringNumber < 1 || n.stringNumber > stringCount) continue;
          const key = `${n.stringNumber}_${n.fret}`;
          const prev = markerMap.get(key);
          if (
            !prev ||
            phaseRank[visual.phase] > phaseRank[prev.phase] ||
            (visual.phase === prev.phase && visual.opacity > prev.opacity)
          ) {
            markerMap.set(key, {
              stringNumber: n.stringNumber,
              fret: n.fret,
              finger: n.finger,
              phase: visual.phase,
              opacity: visual.opacity,
              scaleFactor: visual.scaleFactor,
            });
          }
        }
      }

      // Render upcoming ghosts behind played fade-outs, and active pills on top
      const markers = Array.from(markerMap.values()).sort(
        (a, b) => phaseRank[a.phase] - phaseRank[b.phase]
      );

      for (let i = 0; i < MAX_NOTE_SPRITES; i++) {
        const sprite = noteSprites[i];
        const marker = markers[i];
        if (!marker) {
          sprite.visible = false;
          continue;
        }
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - marker.stringNumber));
        const noteZ = computeNotePhysicalZ(
          marker.fret,
          activeCapo,
          activeDims.scaleLength,
          isFretless,
          activeDims.maxFrets
        );
        const noteX = computeTaperedStringX(sIdx, stringCount, noteZ, activeDims);
        const mat = sprite.material as THREE.SpriteMaterial;
        const tex = marker.phase === 'UPCOMING'
          ? getGhostTex(
              marker.fret,
              curTheme,
              p.colorCodeFingers && marker.finger !== 0 ? FINGER_COLORS[marker.finger] : null
            )
          : getBadgeTex(
              marker.fret,
              resolveActiveNoteColor(marker.finger, p.colorCodeFingers),
              p.showFingerNumbers ? formatFingerBadge(marker.finger) : ''
            );
        if (mat.map !== tex) {
          mat.map = tex;
          mat.needsUpdate = true;
        }
        mat.opacity = marker.opacity;
        sprite.renderOrder = marker.phase === 'ACTIVE' ? 25 : marker.phase === 'PLAYED' ? 22 : 18;
        const baseScale = marker.phase === 'UPCOMING' ? 0.52 : 0.72;
        sprite.scale.setScalar(baseScale * marker.scaleFactor);
        sprite.position.set(noteX, marker.phase === 'ACTIVE' ? 0.15 : 0.135, noteZ);
        sprite.visible = true;
      }

      // Update optional arched guide line connecting active note(s) to next upcoming note(s)
      const guideLookaheadTicks = computeNeckLookaheadTicks(
        p.effectiveBpm,
        p.upcomingLookAheadSec,
        DEFAULT_TICKS_PER_BEAT
      );
      if (p.showNextNoteGuide && activeBeat && nextBeat) {
        const arc = computeNextNoteGuideArc(
          activeNotes,
          nextNotes,
          stringCount,
          nextBeat.startTick,
          displayTick,
          guideLookaheadTicks,
          activeDims,
          isFretless,
          activeCapo
        );
        if (arc) {
          const startColorHex = p.colorCodeFingers
            ? resolveActiveNoteColor(arc.startFinger, true)
            : DEFAULT_ACTIVE_AMBER;
          const endColorHex = p.colorCodeFingers
            ? (arc.endFinger !== 0 ? FINGER_COLORS[arc.endFinger] : (curTheme === 'light' ? '#475569' : '#cbd5e1'))
            : (curTheme === 'light' ? '#475569' : '#e2e8f0');
          const key = `${arc.start.x.toFixed(3)}_${arc.start.z.toFixed(3)}_${arc.end.x.toFixed(3)}_${arc.end.z.toFixed(3)}_${startColorHex}_${endColorHex}`;
          if (key !== currentGuideKey) {
            const nextGeom = buildGuideTubeGeometry(arc, startColorHex, endColorHex);
            if (guideMesh) {
              guideMesh.geometry.dispose();
              guideMesh.geometry = nextGeom;
            } else {
              guideMesh = new THREE.Mesh(nextGeom, guideMat);
              guideMesh.renderOrder = 15;
              neckGroup.add(guideMesh);
            }
            currentGuideKey = key;
          }
        } else {
          clearGuideMesh();
        }
      } else {
        clearGuideMesh();
      }

      renderer.render(scene, camera);

      // Draw synchronized 3D-projected translucent Ghost Hand overlay
      if (ghostCtx) {
        ghostCtx.clearRect(0, 0, viewW, viewH);
        if (p.showGhostHand && viewW > 0 && viewH > 0) {
          const ghostActiveNotes = activeCapo > 0
            ? activeNotes.map((n) => ({
                ...n,
                fret: n.fret > 0 ? resolvePhysicalFret(n.fret, activeCapo, activeDims.maxFrets) : 0,
              }))
            : activeNotes;
          const fingerTargets = computeGhostFingerTargets(
            physicalAnchor,
            ghostActiveNotes,
            stringCount,
            activeDims.maxFrets
          );
          const isLight = curTheme === 'light';

          // Step all 5 finger springs first so the palm hull frames the live hand span
          for (let i = 0; i < ghFingers.length; i++) {
            const st = ghFingers[i];
            const tgt = fingerTargets[i];
            if (!tgt) continue;

            const fS = stepCriticallyDampedSpring(st.fret, st.fretVel, tgt.fret, dtSec, 145);
            const sS = stepCriticallyDampedSpring(st.strIdx, st.strIdxVel, tgt.stringIndex, dtSec, 155);
            const prS = stepCriticallyDampedSpring(st.press, st.pressVel, tgt.pressed ? 1 : 0, dtSec, 180);
            const acS = stepCriticallyDampedSpring(st.active, st.activeVel, tgt.active ? 1 : 0, dtSec, 140);
            st.fret = fS.value; st.fretVel = fS.velocity;
            st.strIdx = sS.value; st.strIdxVel = sS.velocity;
            st.press = prS.value; st.pressVel = prS.velocity;
            st.active = acS.value; st.activeVel = acS.velocity;
          }

          // Compute palm bounding box directly from 3D-projected screen coordinates of fingers 1–4
          let minFret = activeDims.maxFrets;
          let maxFret = 1;
          for (let i = 0; i < 4; i++) {
            minFret = Math.min(minFret, ghFingers[i].fret);
            maxFret = Math.max(maxFret, ghFingers[i].fret);
          }
          const fretMid = (minFret + maxFret) * 0.5;
          const halfSpan = Math.max(1.25, (maxFret - minFret) * 0.5);
          const palmMinFret = Math.max(1, fretMid - halfSpan);
          const palmMaxFret = Math.min(activeDims.maxFrets, fretMid + halfSpan);

          const zPalmMin = computePitchStopZ(palmMinFret, activeDims.scaleLength, isFretless);
          const zPalmMax = computePitchStopZ(palmMaxFret, activeDims.scaleLength, isFretless);
          const zPalmMid = (zPalmMin + zPalmMax) * 0.5;
          const midHalfW = computeNeckWidthAtZ(zPalmMid, activeDims.maxFrets, activeDims) * 0.5;

          const centerStart = projectNeckPointToScreen(0, 0.2, zPalmMin);
          const centerEnd = projectNeckPointToScreen(0, 0.2, zPalmMax);
          const trebleEdgeMid = projectNeckPointToScreen(midHalfW, 0.2, zPalmMid);

          const palmGeom = computeGhostHandPalmGeometry(
            centerStart,
            centerEnd,
            trebleEdgeMid,
            'RIGHT'
          );

          ghostCtx.save();
          ghostCtx.beginPath();
          ghostCtx.moveTo(palmGeom.outerStart.x, palmGeom.outerStart.y);
          ghostCtx.quadraticCurveTo(
            palmGeom.outerControl.x,
            palmGeom.outerControl.y,
            palmGeom.outerEnd.x,
            palmGeom.outerEnd.y
          );
          ghostCtx.lineTo(palmGeom.innerEnd.x, palmGeom.innerEnd.y);
          ghostCtx.lineTo(palmGeom.innerStart.x, palmGeom.innerStart.y);
          ghostCtx.closePath();
          ghostCtx.fillStyle = isLight ? 'rgba(51, 65, 85, 0.14)' : 'rgba(226, 232, 240, 0.09)';
          ghostCtx.strokeStyle = isLight ? 'rgba(51, 65, 85, 0.22)' : 'rgba(226, 232, 240, 0.18)';
          ghostCtx.lineWidth = 1.4;
          ghostCtx.lineJoin = 'round';
          ghostCtx.fill();
          ghostCtx.stroke();

          // Project & draw 4 finger capsules + optional thumb anchored directly to palm inner edge
          for (let i = 0; i < ghFingers.length; i++) {
            const st = ghFingers[i];
            if (st.active < 0.04) continue;

            const tipZ = computePitchStopZ(Math.max(1, st.fret), activeDims.scaleLength, isFretless);
            const tipX = computeStringRayX(
              Math.max(0, Math.min(stringCount - 1, st.strIdx)),
              stringCount,
              tipZ,
              activeDims.maxFrets,
              activeDims
            );
            const tipScreen = projectNeckPointToScreen(tipX, 0.17, tipZ);
            const fretCenterScreen = projectNeckPointToScreen(0, 0.2, tipZ);
            const knuckleScreen = computeGhostKnucklePoint(
              fretCenterScreen,
              palmGeom,
              st.finger === 5
            );

            const col = p.colorCodeFingers ? FINGER_COLORS[st.finger] : (isLight ? '#475569' : '#f5a623');
            const alphaScale = st.active * (0.38 + st.press * 0.42);
            const capWidth = 10 + st.press * 4;
            const archLift = Math.max(4, palmGeom.halfNeckPx * 0.14);
            const archSign = st.finger === 5 ? -1 : 1;

            // Translucent finger capsule arching naturally from palm edge to fretted string
            ghostCtx.globalAlpha = alphaScale * 0.52;
            ghostCtx.strokeStyle = col;
            ghostCtx.lineCap = 'round';
            ghostCtx.lineWidth = capWidth;
            ghostCtx.beginPath();
            ghostCtx.moveTo(knuckleScreen.x, knuckleScreen.y);
            ghostCtx.quadraticCurveTo(
              (knuckleScreen.x + tipScreen.x) * 0.5 + palmGeom.normal.x * archLift * archSign - palmGeom.tangent.x * 2,
              (knuckleScreen.y + tipScreen.y) * 0.5 + palmGeom.normal.y * archLift * archSign - palmGeom.tangent.y * 2,
              tipScreen.x,
              tipScreen.y
            );
            ghostCtx.stroke();

            // Fingertip halo pad
            const tipR = 8 + st.press * 3;
            ghostCtx.globalAlpha = alphaScale * 0.85;
            ghostCtx.fillStyle = `${col}55`;
            ghostCtx.strokeStyle = col;
            ghostCtx.lineWidth = 1.6;
            ghostCtx.beginPath();
            ghostCtx.arc(tipScreen.x, tipScreen.y, tipR, 0, Math.PI * 2);
            ghostCtx.fill();
            ghostCtx.stroke();

            // Crisp finger number inside resting/hovering fingertip when enabled
            if (p.showFingerNumbers && st.press < 0.65) {
              ghostCtx.globalAlpha = Math.max(0.4, alphaScale);
              ghostCtx.fillStyle = isLight ? '#0b1220' : '#f8fafc';
              ghostCtx.font = '700 9.5px Inter, system-ui, sans-serif';
              ghostCtx.textAlign = 'center';
              ghostCtx.textBaseline = 'middle';
              ghostCtx.fillText(formatFingerBadge(st.finger), tipScreen.x, tipScreen.y + 0.5);
            }
          }
          ghostCtx.restore();
        }
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      clearGuideMesh();
      clearCapoMesh();
      if (currentHardware) {
        currentHardware.dispose();
        currentHardware = null;
      }
      for (const obj of neckGeometryDisposables) obj.dispose();
      for (const obj of stringDisposables) obj.dispose();
      for (const obj of disposables) obj.dispose();
      badgeTextureCache.forEach((t) => t.dispose());
      ghostTextureCache.forEach((t) => t.dispose());
      fretLabelCache.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div className="notedrop-stage">
      {/* Layer 1: Three.js 3D diagonal guitar, bass, or ukulele model */}
      <canvas ref={canvasRef} className="notedrop-neck-canvas" />

      {/* Layer 2: Synchronized 3D-projected translucent Ghost Hand overlay */}
      <canvas ref={ghostCanvasRef} className="notedrop-ghost-canvas" />

      {/* Layer 3: Strictly unrotated (0°) floating horizontal tab overlay matched to stringCount */}
      {showTabOverlay && (
        <FloatingHorizontalTabOverlay
          timeline={timeline}
          barRanges={barRanges}
          playbackClockRef={playbackClockRef}
          clockVersion={clockVersion}
          isPlaying={isPlaying}
          frettedProfile={frettedProfile}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* Compact persisted 4-Str/5-Str (Bass), High-G/Low-G (Ukulele), Tapes (Violin), or Acoustic/Electric (Guitar) toggle */}
      {frettedProfile.category === 'VIOLIN' && onShowViolinFingerTapesChange ? (
        <div
          className={`notedrop-style-toggle notedrop-style-toggle--${resolvedTheme}`}
          role="group"
          aria-label="Beginner finger tapes"
        >
          <button
            className={`notedrop-style-btn ${showViolinFingerTapes ? 'active' : ''}`}
            onClick={() => onShowViolinFingerTapesChange(true)}
          >
            Tapes On
          </button>
          <button
            className={`notedrop-style-btn ${!showViolinFingerTapes ? 'active' : ''}`}
            onClick={() => onShowViolinFingerTapesChange(false)}
          >
            Tapes Off
          </button>
        </div>
      ) : frettedProfile.category === 'BASS' && onBassStringCountChange ? (
        <div
          className={`notedrop-style-toggle notedrop-style-toggle--${resolvedTheme}`}
          role="group"
          aria-label="Bass string count"
        >
          <button
            className={`notedrop-style-btn ${frettedProfile.stringCount === 4 ? 'active' : ''}`}
            onClick={() => onBassStringCountChange(4)}
          >
            4-Str
          </button>
          <button
            className={`notedrop-style-btn ${frettedProfile.stringCount === 5 ? 'active' : ''}`}
            onClick={() => onBassStringCountChange(5)}
          >
            5-Str
          </button>
        </div>
      ) : frettedProfile.category === 'UKULELE' && onUkuleleTuningModeChange ? (
        <div
          className={`notedrop-style-toggle notedrop-style-toggle--${resolvedTheme}`}
          role="group"
          aria-label="Ukulele tuning"
        >
          <button
            className={`notedrop-style-btn ${ukuleleTuningMode === 'HIGH_G' ? 'active' : ''}`}
            onClick={() => onUkuleleTuningModeChange('HIGH_G')}
          >
            High-G
          </button>
          <button
            className={`notedrop-style-btn ${ukuleleTuningMode === 'LOW_G' ? 'active' : ''}`}
            onClick={() => onUkuleleTuningModeChange('LOW_G')}
          >
            Low-G
          </button>
        </div>
      ) : onGuitarStyleChange ? (
        <div
          className={`notedrop-style-toggle notedrop-style-toggle--${resolvedTheme}`}
          role="group"
          aria-label="Guitar body style"
        >
          <button
            className={`notedrop-style-btn ${guitarStyle === 'ACOUSTIC' ? 'active' : ''}`}
            onClick={() => onGuitarStyleChange('ACOUSTIC')}
          >
            Acoustic
          </button>
          <button
            className={`notedrop-style-btn ${guitarStyle === 'ELECTRIC' ? 'active' : ''}`}
            onClick={() => onGuitarStyleChange('ELECTRIC')}
          >
            Electric
          </button>
        </div>
      ) : null}
    </div>
  );
}
