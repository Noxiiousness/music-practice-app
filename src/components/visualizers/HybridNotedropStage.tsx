import { useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { BarTickRange } from '../../engine/practiceModels';
import { getFretInlayDots } from '../../music/notedropGeometry';
import { DEFAULT_TICKS_PER_BEAT, type PlaybackClock } from '../../music/playbackClock';
import type {
  FretboardTrackTimeline,
  SolvedFretboardBeat,
} from '../../music/playAlongModels';
import { buildGuitarHardware, type BuiltGuitarHardware } from '../../music/threeGuitarBuilder';
import {
  BRIDGE_Z,
  computeFretSlotCenterZ,
  computeNeckFadeOutTicks,
  computeNeckLookaheadTicks,
  computeNeckNoteVisualState,
  computeNeckWidthAtZ,
  computeRuleOf18FretZ,
  computeStringRayX,
  computeTaperedStringX,
  computeTargetNeckSlideZ,
  computeThreeNeckCameraFraming,
  END_WIDTH,
  MAX_NECK_FRETS,
  NUT_WIDTH,
  type NeckNotePhase,
} from '../../music/threeNeckMath';
import type { GuitarStyle } from '../../storage/db';
import type { ResolvedTheme } from '../../utils/practiceLayout';
import { FloatingHorizontalTabOverlay } from './FloatingHorizontalTabOverlay';

const NECK_END_Z = computeRuleOf18FretZ(MAX_NECK_FRETS);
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
  isBassFallback: boolean;
  showTabOverlay?: boolean;
  resolvedTheme?: ResolvedTheme;
  guitarStyle?: GuitarStyle;
  onGuitarStyleChange?: (style: GuitarStyle) => void;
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
 * High-DPI circular amber/gold note pill texture for camera-facing THREE.Sprite.
 */
function createNoteBadgeTexture(fret: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Outer amber bloom
    const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 62);
    glow.addColorStop(0, 'rgba(245, 166, 35, 0.85)');
    glow.addColorStop(0.55, 'rgba(245, 166, 35, 0.28)');
    glow.addColorStop(1, 'rgba(245, 166, 35, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();

    // Solid amber-gold badge
    const disc = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, 38);
    disc.addColorStop(0, '#fef08a');
    disc.addColorStop(0.5, '#f5a623');
    disc.addColorStop(1, '#d97706');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, cy, 38, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 251, 235, 0.95)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Bold dark fret number
    ctx.fillStyle = '#0b1220';
    ctx.font = `800 ${fret >= 10 ? 40 : 46}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fret), cx, cy + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Semi-transparent hollow ring texture for upcoming "ghost" notes on the 3D fretboard.
 */
function createGhostBadgeTexture(fret: number, theme: ResolvedTheme): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const isLight = theme === 'light';

    // Very subtle translucent center fill
    ctx.fillStyle = isLight ? 'rgba(71, 85, 105, 0.14)' : 'rgba(203, 213, 225, 0.14)';
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();

    // Crisp hollow ring
    ctx.strokeStyle = isLight ? 'rgba(71, 85, 105, 0.85)' : 'rgba(226, 232, 240, 0.92)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.stroke();

    // Clean fret number inside ghost ring
    ctx.fillStyle = isLight ? '#1e293b' : '#f1f5f9';
    ctx.font = `700 ${fret >= 10 ? 36 : 42}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fret), cx, cy + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  isBassFallback,
  showTabOverlay = false,
  resolvedTheme = 'dark',
  guitarStyle = 'ELECTRIC',
  onGuitarStyleChange,
}: HybridNotedropStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    timeline,
    effectiveBpm,
    isPlaying,
    isBassFallback,
    showTabOverlay,
    resolvedTheme,
    guitarStyle,
  });
  propsRef.current = {
    timeline,
    effectiveBpm,
    isPlaying,
    isBassFallback,
    showTabOverlay,
    resolvedTheme,
    guitarStyle,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const disposables: Array<{ dispose: () => void }> = [];
    const badgeTextureCache = new Map<number, THREE.CanvasTexture>();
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

    // 1. Procedural Rosewood Fretboard Slab
    const rosewoodTex = createRosewoodTexture();
    disposables.push(rosewoodTex);
    const fretboardGeom = createTrapezoidSlabGeometry(
      NUT_WIDTH,
      END_WIDTH,
      0,
      NECK_END_Z,
      0,
      -FRETBOARD_THICKNESS
    );
    const fretboardMat = new THREE.MeshStandardMaterial({
      map: rosewoodTex,
      roughness: 0.8,
      metalness: 0.04,
    });
    const fretboardMesh = new THREE.Mesh(fretboardGeom, fretboardMat);
    neckGroup.add(fretboardMesh);
    disposables.push(fretboardGeom, fretboardMat);

    // 2. Warm Maple/Amber Neck Back & Visible Side Binding (#c88b4b)
    const mapleBackGeom = createTrapezoidSlabGeometry(
      NUT_WIDTH + 0.04,
      END_WIDTH + 0.04,
      0,
      NECK_END_Z,
      -FRETBOARD_THICKNESS,
      -FRETBOARD_THICKNESS - MAPLE_BACK_DEPTH
    );
    const mapleMat = new THREE.MeshStandardMaterial({
      color: 0xc88b4b,
      roughness: 0.52,
      metalness: 0.06,
    });
    const mapleMesh = new THREE.Mesh(mapleBackGeom, mapleMat);
    neckGroup.add(mapleMesh);
    disposables.push(mapleBackGeom, mapleMat);

    // Fine cream binding pinstripe along the -X (bottom-left) edge
    const bindingPts = [
      new THREE.Vector3(-NUT_WIDTH * 0.5 - 0.008, -FRETBOARD_THICKNESS * 0.5, 0),
      new THREE.Vector3(-END_WIDTH * 0.5 - 0.008, -FRETBOARD_THICKNESS * 0.5, NECK_END_Z),
    ];
    const bindingGeom = new THREE.CylinderGeometry(0.018, 0.018, 1, 8);
    const bindingMat = new THREE.MeshStandardMaterial({
      color: 0xf4e4c7,
      roughness: 0.42,
      metalness: 0.05,
    });
    const bindingMesh = new THREE.Mesh(bindingGeom, bindingMat);
    orientCylinderBetween(bindingMesh, bindingPts[0], bindingPts[1]);
    neckGroup.add(bindingMesh);
    disposables.push(bindingGeom, bindingMat);

    // 3. Hardware Container (Acoustic / Electric Headstock + Body, swappable & disposed cleanly)
    const hardwareContainer = new THREE.Group();
    neckGroup.add(hardwareContainer);
    let currentHardware: BuiltGuitarHardware | null = null;
    let builtHardwareStyle: GuitarStyle | null = null;

    // 4. Ivory / Bone Nut at fret 0
    const nutGeom = new THREE.BoxGeometry(NUT_WIDTH + 0.04, 0.095, 0.14);
    const nutMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe4,
      roughness: 0.45,
      metalness: 0.05,
    });
    const nutMesh = new THREE.Mesh(nutGeom, nutMat);
    nutMesh.position.set(0, 0.036, 0.01);
    neckGroup.add(nutMesh);
    disposables.push(nutGeom, nutMat);

    // 5. 22 Metallic Silver Fret Wires (rule-of-18 spacing)
    const fretGeom = new THREE.CylinderGeometry(0.022, 0.022, 1, 10);
    fretGeom.rotateZ(Math.PI / 2);
    const fretMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      metalness: 0.9,
      roughness: 0.25,
    });
    disposables.push(fretGeom, fretMat);

    for (let fret = 1; fret <= MAX_NECK_FRETS; fret++) {
      const z = computeRuleOf18FretZ(fret);
      const w = computeNeckWidthAtZ(z);
      const wire = new THREE.Mesh(fretGeom, fretMat);
      wire.scale.set(w + 0.02, 1, 1);
      wire.position.set(0, 0.022, z);
      neckGroup.add(wire);
    }

    // 6. Flat Pearl Inlay Discs (y + 0.005 -> zero z-fighting, exact positions)
    const inlayGeom = new THREE.CircleGeometry(0.115, 24);
    inlayGeom.rotateX(-Math.PI / 2);
    const inlayMat = new THREE.MeshStandardMaterial({
      color: 0xf1ece1,
      roughness: 0.28,
      metalness: 0.15,
    });
    disposables.push(inlayGeom, inlayMat);

    for (let fret = 1; fret <= MAX_NECK_FRETS; fret++) {
      const offsets = getFretInlayDots(fret);
      if (offsets.length === 0) continue;
      const midZ = computeFretSlotCenterZ(fret);
      const w = computeNeckWidthAtZ(midZ);
      for (const normOff of offsets) {
        const dot = new THREE.Mesh(inlayGeom, inlayMat);
        dot.position.set(normOff * w, 0.005, midZ);
        neckGroup.add(dot);
      }
    }

    // 7. Floating Fret Number Sprites along upper-right edge (+X)
    const fretLabelSprites = new Map<number, { sprite: THREE.Sprite; isActive: boolean; theme: ResolvedTheme }>();
    const getFretLabelTex = (fret: number, active: boolean, theme: ResolvedTheme) => {
      const key = `${fret}_${active ? 'a' : 'n'}_${theme}`;
      let tex = fretLabelCache.get(key);
      if (!tex) {
        tex = createFretLabelTexture(fret, active, theme);
        fretLabelCache.set(key, tex);
      }
      return tex;
    };

    const initialTheme = propsRef.current.resolvedTheme;
    for (let fret = 1; fret <= MAX_NECK_FRETS; fret++) {
      const midZ = computeFretSlotCenterZ(fret);
      const w = computeNeckWidthAtZ(midZ);
      const mat = new THREE.SpriteMaterial({
        map: getFretLabelTex(fret, false, initialTheme),
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(w * 0.5 + 0.30, 0.08, midZ);
      sprite.scale.set(0.50, 0.50, 1);
      neckGroup.add(sprite);
      fretLabelSprites.set(fret, { sprite, isActive: false, theme: initialTheme });
      disposables.push(mat);
    }

    // 8. Strings & Additive Amber Glow Tubes (dynamic for 4/5/6-string tracks)
    const glowFadeTex = createGlowFadeTexture();
    disposables.push(glowFadeTex);

    const stringsContainer = new THREE.Group();
    neckGroup.add(stringsContainer);
    let builtStringCount = 0;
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

    const syncHardwareAndStrings = (style: GuitarStyle, count: number, isBass: boolean) => {
      if (builtHardwareStyle === style && builtStringCount === count) return;

      // Dispose previous headstock/body hardware cleanly before building new style
      if (currentHardware) {
        hardwareContainer.remove(currentHardware.group);
        currentHardware.dispose();
        currentHardware = null;
      }
      currentHardware = buildGuitarHardware(style, count, FRETBOARD_THICKNESS);
      hardwareContainer.add(currentHardware.group);
      builtHardwareStyle = style;

      for (const obj of stringDisposables) obj.dispose();
      stringDisposables = [];
      stringsContainer.clear();
      stringMeshes = [];
      builtStringCount = count;

      const pegs = currentHardware.pegPositions;

      for (let sIdx = 0; sIdx < count; sIdx++) {
        const gauge = count <= 1 ? 0.5 : sIdx / (count - 1); // 0=high e, 1=low E
        const isWound = isBass || style === 'ACOUSTIC' ? gauge >= 0.3 : gauge >= 0.48;
        const radius = 0.011 + gauge * (isBass ? 0.025 : 0.021);
        const nutPos = new THREE.Vector3(computeStringRayX(sIdx, count, 0), 0.072, 0);
        const bridgePos = new THREE.Vector3(computeStringRayX(sIdx, count, BRIDGE_Z), 0.072, BRIDGE_Z);
        const unitDir = new THREE.Vector3().subVectors(bridgePos, nutPos).normalize();
        const stringColor = style === 'ACOUSTIC' && isWound
          ? 0xd69f56
          : isWound
            ? 0xd4c0a1
            : 0xe2e8f0;

        // Main playable string run: Nut (z=0) -> Bridge saddle / ivory pin (z=BRIDGE_Z)
        const geom = new THREE.CylinderGeometry(radius, radius, 1, 10);
        const mat = new THREE.MeshStandardMaterial({
          color: stringColor,
          metalness: 0.88,
          roughness: 0.25,
          emissive: new THREE.Color(0xf5a623),
          emissiveIntensity: 0,
        });
        const mesh = new THREE.Mesh(geom, mat);
        orientCylinderBetween(mesh, nutPos, bridgePos);
        stringsContainer.add(mesh);

        // Headstock string run: Nut slot -> Exact tuning post coordinate
        const pegPos = pegs[sIdx];
        if (pegPos) {
          const headStrGeom = new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 1, 8);
          const headStrMesh = new THREE.Mesh(headStrGeom, mat);
          orientCylinderBetween(headStrMesh, nutPos, pegPos);
          stringsContainer.add(headStrMesh);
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

    const getBadgeTex = (fret: number) => {
      let tex = badgeTextureCache.get(fret);
      if (!tex) {
        tex = createNoteBadgeTexture(fret);
        badgeTextureCache.set(fret, tex);
      }
      return tex;
    };

    const getGhostTex = (fret: number, theme: ResolvedTheme) => {
      const key = `${fret}_${theme}`;
      let tex = ghostTextureCache.get(key);
      if (!tex) {
        tex = createGhostBadgeTexture(fret, theme);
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
      const framing = computeThreeNeckCameraFraming(viewW, viewH, Boolean(propsRef.current.showTabOverlay));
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
      applyFraming(!framingInitialized);
      framingInitialized = true;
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
      const stringCount = p.timeline?.stringCount ?? (p.isBassFallback ? 4 : 6);
      syncHardwareAndStrings(p.guitarStyle, stringCount, p.isBassFallback);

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
      const targetSlideZ = computeTargetNeckSlideZ(targetAnchor, MAX_NECK_FRETS) + manualSlideOffsetZ;
      const lerpAlpha = 1 - Math.exp(-5.5 * dtSec);
      smoothSlideZ += (targetSlideZ - smoothSlideZ) * lerpAlpha;
      neckGroup.position.z = -smoothSlideZ;

      // Keep camera framing responsive when toggling Hybrid / Normal mode
      const liveFraming = computeThreeNeckCameraFraming(viewW, viewH, Boolean(p.showTabOverlay));
      targetCamZ = liveFraming.cameraZ;
      targetDiagRad = THREE.MathUtils.degToRad(liveFraming.diagonalAngleDeg);
      targetOffsetX = liveFraming.offsetX;
      targetOffsetY = liveFraming.offsetY;
      camera.position.z += (targetCamZ - camera.position.z) * lerpAlpha;
      diagonalGroup.rotation.z += (targetDiagRad - diagonalGroup.rotation.z) * lerpAlpha;
      diagonalGroup.position.x += (targetOffsetX - diagonalGroup.position.x) * lerpAlpha;
      diagonalGroup.position.y += (targetOffsetY - diagonalGroup.position.y) * lerpAlpha;

      const activeNotes = activeBeat?.notes ?? [];
      const activeFretSet = new Set<number>(activeNotes.map((n) => n.fret));
      const activeByString = new Map<number, number>();
      for (const n of activeNotes) {
        const sIdx = Math.max(0, Math.min(stringCount - 1, stringCount - n.stringNumber));
        activeByString.set(sIdx, n.fret);
      }

      // Update floating fret number highlights & theme color
      const curTheme = p.resolvedTheme;
      for (const [fret, entry] of fretLabelSprites.entries()) {
        const shouldBeActive = activeFretSet.has(fret);
        if (entry.isActive !== shouldBeActive || entry.theme !== curTheme) {
          entry.isActive = shouldBeActive;
          entry.theme = curTheme;
          const mat = entry.sprite.material as THREE.SpriteMaterial;
          mat.map = getFretLabelTex(fret, shouldBeActive, curTheme);
          mat.needsUpdate = true;
          entry.sprite.scale.setScalar(shouldBeActive ? 0.58 : 0.50);
        }
      }

      // Update per-string emissive & additive amber glow tube
      for (let sIdx = 0; sIdx < stringMeshes.length; sIdx++) {
        const sm = stringMeshes[sIdx];
        const activeFret = activeByString.get(sIdx);
        if (activeFret !== undefined) {
          const noteZ = computeFretSlotCenterZ(activeFret);
          const halfGlow = 2.6;
          const gStartZ = Math.max(0, noteZ - halfGlow);
          const gEndZ = Math.min(NECK_END_Z, noteZ + halfGlow);
          const gStart = new THREE.Vector3(computeTaperedStringX(sIdx, stringCount, gStartZ), 0.072, gStartZ);
          const gEnd = new THREE.Vector3(computeTaperedStringX(sIdx, stringCount, gEndZ), 0.072, gEndZ);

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
      const lookaheadTicks = computeNeckLookaheadTicks(p.effectiveBpm, DEFAULT_TICKS_PER_BEAT);
      const fadeOutTicks = computeNeckFadeOutTicks(p.effectiveBpm, 200, DEFAULT_TICKS_PER_BEAT);
      const phaseRank: Record<NeckNotePhase, number> = { ACTIVE: 3, PLAYED: 2, UPCOMING: 1 };
      const markerMap = new Map<
        string,
        {
          stringNumber: number;
          fret: number;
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
          fadeOutTicks
        );
        if (!visual || visual.opacity <= 0.015) continue;

        for (const n of beat.notes) {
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
        const noteZ = computeFretSlotCenterZ(marker.fret);
        const noteX = computeTaperedStringX(sIdx, stringCount, noteZ);
        const mat = sprite.material as THREE.SpriteMaterial;
        const tex = marker.phase === 'UPCOMING'
          ? getGhostTex(marker.fret, curTheme)
          : getBadgeTex(marker.fret);
        if (mat.map !== tex) {
          mat.map = tex;
          mat.needsUpdate = true;
        }
        mat.opacity = marker.opacity;
        sprite.renderOrder = marker.phase === 'ACTIVE' ? 25 : marker.phase === 'PLAYED' ? 22 : 18;
        const baseScale = marker.phase === 'UPCOMING' ? 0.52 : 0.64;
        sprite.scale.setScalar(baseScale * marker.scaleFactor);
        sprite.position.set(noteX, marker.phase === 'ACTIVE' ? 0.15 : 0.135, noteZ);
        sprite.visible = true;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (currentHardware) {
        currentHardware.dispose();
        currentHardware = null;
      }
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
      {/* Layer 1: Three.js 3D diagonal guitar (full Acoustic or Electric model) */}
      <canvas ref={canvasRef} className="notedrop-neck-canvas" />

      {/* Layer 2: Strictly unrotated (0°) floating horizontal 6-line tab overlay */}
      {showTabOverlay && (
        <FloatingHorizontalTabOverlay
          timeline={timeline}
          barRanges={barRanges}
          playbackClockRef={playbackClockRef}
          clockVersion={clockVersion}
          isPlaying={isPlaying}
          isBassFallback={isBassFallback}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* Compact persisted Acoustic | Electric style toggle */}
      {onGuitarStyleChange && (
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
      )}
    </div>
  );
}
