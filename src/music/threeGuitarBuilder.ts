import * as THREE from 'three';
import type { GuitarStyle } from '../storage/db';
import {
  INSTRUMENT_THEMES,
  normalizeAccentPreset,
  type InstrumentThemeId,
} from '../styles/instrumentThemes';
import type { FretboardInstrumentProfile } from './playAlongModels';
import {
  BASS_4_NECK_DIMENSIONS,
  BASS_5_NECK_DIMENSIONS,
  BRIDGE_Z,
  computeCapoBarZ,
  computeNeckWidthAtZ,
  computeRuleOf18FretZ,
  computeStringRayX,
  MAX_NECK_FRETS,
  NUT_WIDTH,
  MANDOLIN_NECK_DIMENSIONS,
  UKULELE_NECK_DIMENSIONS,
  VIOLIN_NECK_DIMENSIONS,
  type NeckDimensions,
} from './threeNeckMath';

const NECK_END_Z = computeRuleOf18FretZ(MAX_NECK_FRETS);

export interface BuiltGuitarHardware {
  group: THREE.Group;
  pegPositions: THREE.Vector3[];
  dispose: () => void;
}

function createSpruceTopTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm honey-spruce sunburst gradient
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 30, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, '#e3be86');
    grad.addColorStop(0.58, '#c69353');
    grad.addColorStop(1, '#8c5a29');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fine vertical spruce grain lines
    for (let i = 0; i < 200; i++) {
      const x = (i / 199) * w;
      const alpha = 0.04 + (i % 4) * 0.02;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(110, 68, 28, ${alpha})` : `rgba(255, 240, 210, ${alpha * 0.75})`;
      ctx.lineWidth = i % 5 === 0 ? 1.5 : 0.85;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + Math.sin(i * 0.5) * 1.5, h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.14, 0.14);
  tex.offset.set(0.5, -2.5);
  return tex;
}

function createTortoiseshellTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#311408';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 48; i++) {
      const x = Math.abs(Math.sin(i * 12.98) * 43758.5) % 1;
      const y = Math.abs(Math.sin(i * 78.23) * 19341.3) % 1;
      const r = 6 + (i % 10);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(180, 82, 24, 0.5)' : 'rgba(92, 34, 10, 0.55)';
      ctx.beginPath();
      ctx.ellipse(x * size, y * size, r, r * 0.65, i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPearloidTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e9edf2';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      const x = (Math.abs(Math.sin(i * 9.31) * 12345.6) % 1) * size;
      const y = (Math.abs(Math.sin(i * 41.77) * 9876.5) % 1) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(191,204,220,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, 8 + (i % 14), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.2, 0.2);
  return tex;
}

/**
 * Helper to transform a point from a tilted headstock pivot group into neckGroup space.
 */
function transformHeadstockPoint(
  pivot: THREE.Vector3,
  rotXRad: number,
  localPt: THREE.Vector3
): THREE.Vector3 {
  const cos = Math.cos(rotXRad);
  const sin = Math.sin(rotXRad);
  return new THREE.Vector3(
    pivot.x + localPt.x,
    pivot.y + localPt.y * cos - localPt.z * sin,
    pivot.z + localPt.y * sin + localPt.z * cos
  );
}

/**
 * Builds the procedural Acoustic dreadnought headstock + body + hardware.
 */
function buildAcousticGuitar(
  stringCount: number,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Shared Materials ---
  const mahoganyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4e2a17, roughness: 0.48, metalness: 0.05 })
  );
  const darkRosewoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x26140c, roughness: 0.72, metalness: 0.05 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 })
  );
  const ivoryMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.4, metalness: 0.05 })
  );
  const spruceTex = track(createSpruceTopTexture());
  const spruceMat = track(
    new THREE.MeshStandardMaterial({ map: spruceTex, roughness: 0.36, metalness: 0.04 })
  );

  // --- 1. Angled-Back Acoustic Headstock (3 + 3 pegs) ---
  const pivotPos = new THREE.Vector3(0, -0.02, 0);
  const tiltRad = THREE.MathUtils.degToRad(-10);
  const headPivot = new THREE.Group();
  headPivot.position.copy(pivotPos);
  headPivot.rotation.x = tiltRad;
  group.add(headPivot);

  const hsShape = new THREE.Shape();
  hsShape.moveTo(-NUT_WIDTH * 0.5, 0);
  hsShape.lineTo(NUT_WIDTH * 0.5, 0);
  hsShape.quadraticCurveTo(1.25, -0.8, 1.38, -2.5);
  hsShape.lineTo(1.28, -4.65);
  hsShape.quadraticCurveTo(0.65, -4.85, 0, -4.78);
  hsShape.quadraticCurveTo(-0.65, -4.85, -1.28, -4.65);
  hsShape.lineTo(-1.38, -2.5);
  hsShape.quadraticCurveTo(-1.25, -0.8, -NUT_WIDTH * 0.5, 0);

  const hsGeom = track(
    new THREE.ExtrudeGeometry(hsShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  hsGeom.rotateX(Math.PI / 2);
  const hsMesh = new THREE.Mesh(hsGeom, [darkRosewoodMat, mahoganyMat]);
  headPivot.add(hsMesh);

  // 3 tuning pegs per side (supports 4/5/6-string tracks cleanly)
  const postGeom = track(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 12));
  const shaftGeom = track(new THREE.CylinderGeometry(0.06, 0.06, 0.56, 8));
  shaftGeom.rotateZ(Math.PI / 2);
  const knobGeom = track(new THREE.BoxGeometry(0.28, 0.18, 0.42));

  const pegPositions: THREE.Vector3[] = new Array<THREE.Vector3>(stringCount);
  const perSide = Math.ceil(stringCount / 2);

  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    // Low strings (higher sIdx) route to -X side, high strings to +X side
    const isRightSide = sIdx < perSide;
    const row = isRightSide ? perSide - 1 - sIdx : sIdx - perSide;
    const sideSign = isRightSide ? 1 : -1;
    const px = sideSign * 0.78;
    const pz = -1.45 - row * 1.18;

    const post = new THREE.Mesh(postGeom, chromeMat);
    post.position.set(px, 0.16, pz);
    headPivot.add(post);

    const shaft = new THREE.Mesh(shaftGeom, chromeMat);
    shaft.position.set(sideSign * 1.48, -0.14, pz);
    headPivot.add(shaft);

    const knob = new THREE.Mesh(knobGeom, chromeMat);
    knob.position.set(sideSign * 1.84, -0.14, pz);
    headPivot.add(knob);

    pegPositions[sIdx] = transformHeadstockPoint(
      pivotPos,
      tiltRad,
      new THREE.Vector3(px, 0.2, pz)
    );
  }

  // --- 2. Dreadnought Acoustic Body ---
  const bodyShape = new THREE.Shape();
  const neckJoinZ = NECK_END_Z - 1.75; // ~16.95
  bodyShape.moveTo(-1.2, neckJoinZ);
  // Left shoulder & upper bout (-X)
  bodyShape.bezierCurveTo(-3.9, neckJoinZ - 0.1, -5.85, neckJoinZ + 1.8, -5.8, neckJoinZ + 4.3);
  // Subtle waist (-X)
  bodyShape.bezierCurveTo(-5.75, neckJoinZ + 6.4, -4.65, neckJoinZ + 7.2, -4.75, neckJoinZ + 8.9);
  // Wide lower bout (-X)
  bodyShape.bezierCurveTo(-4.88, neckJoinZ + 11.4, -7.15, neckJoinZ + 12.6, -6.75, neckJoinZ + 15.2);
  bodyShape.bezierCurveTo(-6.35, neckJoinZ + 17.5, -3.5, neckJoinZ + 18.0, 0, neckJoinZ + 18.0);
  // Mirror lower bout (+X)
  bodyShape.bezierCurveTo(3.5, neckJoinZ + 18.0, 6.35, neckJoinZ + 17.5, 6.75, neckJoinZ + 15.2);
  bodyShape.bezierCurveTo(7.15, neckJoinZ + 12.6, 4.88, neckJoinZ + 11.4, 4.75, neckJoinZ + 8.9);
  bodyShape.bezierCurveTo(4.65, neckJoinZ + 7.2, 5.75, neckJoinZ + 6.4, 5.8, neckJoinZ + 4.3);
  bodyShape.bezierCurveTo(5.85, neckJoinZ + 1.8, 3.9, neckJoinZ - 0.1, 1.2, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 2.05,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2,
      curveSegments: 16,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, [spruceMat, mahoganyMat]);
  bodyMesh.position.y = -fretboardThickness;
  group.add(bodyMesh);

  // Subtle cream binding ring tracing the body perimeter
  const pts2d = bodyShape.getPoints(48);
  const bindingPts3d = pts2d.map((pt) => new THREE.Vector3(pt.x, -fretboardThickness + 0.012, pt.y));
  const bindingGeom = track(new THREE.BufferGeometry().setFromPoints(bindingPts3d));
  const bindingMat = track(new THREE.LineBasicMaterial({ color: 0xf5ebd6 }));
  group.add(new THREE.LineLoop(bindingGeom, bindingMat));

  // --- 3. Soundhole & Rosette ---
  const soundholeZ = 21.75;
  const soundholeY = -fretboardThickness + 0.012;
  const holeGeom = track(new THREE.CircleGeometry(1.92, 32));
  holeGeom.rotateX(-Math.PI / 2);
  const holeMat = track(
    new THREE.MeshBasicMaterial({ color: 0x090503 })
  );
  const holeMesh = new THREE.Mesh(holeGeom, holeMat);
  holeMesh.position.set(0, soundholeY, soundholeZ);
  group.add(holeMesh);

  const rosetteOuterGeom = track(new THREE.RingGeometry(2.04, 2.26, 36));
  rosetteOuterGeom.rotateX(-Math.PI / 2);
  const rosetteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xebd9b7, roughness: 0.45, metalness: 0.08 })
  );
  const rosetteOuter = new THREE.Mesh(rosetteOuterGeom, rosetteMat);
  rosetteOuter.position.set(0, soundholeY + 0.002, soundholeZ);
  group.add(rosetteOuter);

  const rosetteInnerGeom = track(new THREE.RingGeometry(1.94, 2.01, 36));
  rosetteInnerGeom.rotateX(-Math.PI / 2);
  const rosetteInnerMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8f4e22, roughness: 0.55 })
  );
  const rosetteInner = new THREE.Mesh(rosetteInnerGeom, rosetteInnerMat);
  rosetteInner.position.set(0, soundholeY + 0.003, soundholeZ);
  group.add(rosetteInner);

  // --- 4. Tortoiseshell Teardrop Pickguard (+X treble side) ---
  const pgShape = new THREE.Shape();
  pgShape.moveTo(1.75, soundholeZ - 0.9);
  pgShape.bezierCurveTo(2.9, soundholeZ - 0.4, 3.8, soundholeZ + 1.1, 4.15, soundholeZ + 3.0);
  pgShape.bezierCurveTo(4.35, soundholeZ + 4.3, 3.25, soundholeZ + 5.1, 2.25, soundholeZ + 4.65);
  pgShape.bezierCurveTo(1.3, soundholeZ + 4.1, 1.55, soundholeZ + 2.1, 1.92, soundholeZ + 1.25);
  pgShape.quadraticCurveTo(2.15, soundholeZ + 0.1, 1.75, soundholeZ - 0.9);

  const pgGeom = track(
    new THREE.ExtrudeGeometry(pgShape, {
      depth: 0.025,
      bevelEnabled: false,
      curveSegments: 12,
    })
  );
  pgGeom.rotateX(Math.PI / 2);
  const tortoiseTex = track(createTortoiseshellTexture());
  const pgMat = track(
    new THREE.MeshStandardMaterial({ map: tortoiseTex, roughness: 0.28, metalness: 0.06 })
  );
  const pgMesh = new THREE.Mesh(pgGeom, pgMat);
  pgMesh.position.y = soundholeY + 0.028;
  group.add(pgMesh);

  // --- 5. Rosewood Bridge, Bone Saddle & 6 Ivory Bridge Pins ---
  const bridgePlateGeom = track(new THREE.BoxGeometry(5.1, 0.22, 1.28));
  const bridgePlate = new THREE.Mesh(bridgePlateGeom, darkRosewoodMat);
  bridgePlate.position.set(0, -fretboardThickness + 0.09, BRIDGE_Z + 0.25);
  group.add(bridgePlate);

  const saddleGeom = track(new THREE.BoxGeometry(3.1, 0.16, 0.12));
  const saddleMesh = new THREE.Mesh(saddleGeom, ivoryMat);
  saddleMesh.position.set(0, 0.05, BRIDGE_Z);
  group.add(saddleMesh);

  const pinGeom = track(new THREE.CylinderGeometry(0.085, 0.075, 0.14, 10));
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const px = computeStringRayX(sIdx, stringCount, BRIDGE_Z);
    const pin = new THREE.Mesh(pinGeom, ivoryMat);
    pin.position.set(px, 0.11, BRIDGE_Z + 0.42);
    group.add(pin);
  }

  return { group, pegPositions };
}

function createSunburstBodyTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Classic 3-tone honey-amber -> warm mahogany -> deep tobacco sunburst
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 28, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, '#f0b24a');
    grad.addColorStop(0.36, '#c86a1f');
    grad.addColorStop(0.7, '#64240d');
    grad.addColorStop(1, '#1c0c06');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 160; i++) {
      const x = (i / 159) * w;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(60, 20, 6, 0.08)' : 'rgba(255, 220, 150, 0.05)';
      ctx.lineWidth = 1 + (i % 3) * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + Math.sin(i * 0.4) * 2, h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.11, 0.11);
  tex.offset.set(0.5, -2.25);
  return tex;
}

/**
 * Builds the procedural Electric Strat/Modern double-cutaway headstock + body + hardware.
 */
function buildElectricGuitar(
  stringCount: number,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>,
  themeId: InstrumentThemeId = 'lake-placid-blue'
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const theme = INSTRUMENT_THEMES[themeId];
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Shared Materials ---
  const mapleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd49c5a, roughness: 0.42, metalness: 0.06 })
  );
  const bodyTex = theme.useSunburstTexture ? track(createSunburstBodyTexture()) : null;
  const bodyMat = track(
    new THREE.MeshStandardMaterial(
      bodyTex
        ? { map: bodyTex, roughness: theme.bodyRoughness, metalness: theme.bodyMetalness }
        : { color: theme.bodyColorHex, roughness: theme.bodyRoughness, metalness: theme.bodyMetalness }
    )
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.18 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.28 })
  );
  const pgTex = theme.pickguardUsePearloid ? track(createPearloidTexture()) : null;
  const pickguardMat = track(
    new THREE.MeshStandardMaterial(
      pgTex
        ? { map: pgTex, color: theme.pickguardColorHex, roughness: theme.pickguardRoughness, metalness: 0.08 }
        : { color: theme.pickguardColorHex, roughness: theme.pickguardRoughness, metalness: 0.06 }
    )
  );
  const pickupCoverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.05 })
  );
  const knobMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.08 })
  );

  // --- 1. Maple 6-in-Line Strat-Style Headstock ---
  const pivotPos = new THREE.Vector3(0, -0.02, 0);
  const tiltRad = THREE.MathUtils.degToRad(-6);
  const headPivot = new THREE.Group();
  headPivot.position.copy(pivotPos);
  headPivot.rotation.x = tiltRad;
  group.add(headPivot);

  const hsShape = new THREE.Shape();
  hsShape.moveTo(-NUT_WIDTH * 0.5, 0);
  hsShape.lineTo(NUT_WIDTH * 0.5, 0);
  hsShape.quadraticCurveTo(1.18, -0.6, 1.0, -1.6);
  hsShape.quadraticCurveTo(0.86, -2.9, 1.16, -4.15);
  hsShape.quadraticCurveTo(1.38, -5.05, 0.48, -5.32);
  hsShape.quadraticCurveTo(-0.35, -5.52, -0.82, -4.85);
  hsShape.lineTo(-1.02, -1.1);
  hsShape.quadraticCurveTo(-1.02, -0.3, -NUT_WIDTH * 0.5, 0);

  const hsGeom = track(
    new THREE.ExtrudeGeometry(hsShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.045,
      bevelSegments: 2,
      curveSegments: 12,
    })
  );
  hsGeom.rotateX(Math.PI / 2);
  headPivot.add(new THREE.Mesh(hsGeom, mapleMat));

  const postGeom = track(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12));
  const shaftGeom = track(new THREE.CylinderGeometry(0.055, 0.055, 0.5, 8));
  shaftGeom.rotateZ(Math.PI / 2);
  const knobGeom = track(new THREE.BoxGeometry(0.24, 0.16, 0.38));

  const pegPositions: THREE.Vector3[] = new Array<THREE.Vector3>(stringCount);
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    // Low E (highest sIdx) closest to nut, high e farthest at tip (classic 6-in-line)
    const idxFromLow = stringCount - 1 - sIdx;
    const px = -0.45 + idxFromLow * 0.03;
    const pz = -1.15 - idxFromLow * 0.68;

    const post = new THREE.Mesh(postGeom, chromeMat);
    post.position.set(px, 0.15, pz);
    headPivot.add(post);

    const shaft = new THREE.Mesh(shaftGeom, chromeMat);
    shaft.position.set(-1.12, -0.14, pz);
    headPivot.add(shaft);

    const btn = new THREE.Mesh(knobGeom, chromeMat);
    btn.position.set(-1.44, -0.14, pz);
    headPivot.add(btn);

    pegPositions[sIdx] = transformHeadstockPoint(
      pivotPos,
      tiltRad,
      new THREE.Vector3(px, 0.2, pz)
    );
  }

  // --- 2. Contoured Double-Cutaway Solid Body ---
  const neckJoinZ = NECK_END_Z - 1.1; // ~17.6
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.12, neckJoinZ);
  // Deep upper horn (-X)
  bodyShape.bezierCurveTo(-1.75, neckJoinZ - 1.9, -3.5, neckJoinZ - 3.0, -4.35, neckJoinZ - 1.7);
  bodyShape.bezierCurveTo(-5.0, neckJoinZ - 0.5, -4.75, neckJoinZ + 2.4, -3.95, neckJoinZ + 4.4);
  // Waist (-X)
  bodyShape.bezierCurveTo(-3.4, neckJoinZ + 5.7, -3.5, neckJoinZ + 6.9, -4.25, neckJoinZ + 8.6);
  // Lower bout (-X)
  bodyShape.bezierCurveTo(-5.2, neckJoinZ + 10.8, -5.0, neckJoinZ + 13.8, -2.55, neckJoinZ + 14.4);
  bodyShape.quadraticCurveTo(0, neckJoinZ + 14.75, 2.55, neckJoinZ + 14.4);
  // Lower bout (+X)
  bodyShape.bezierCurveTo(5.0, neckJoinZ + 13.8, 5.2, neckJoinZ + 10.8, 4.25, neckJoinZ + 8.6);
  bodyShape.bezierCurveTo(3.5, neckJoinZ + 6.9, 3.4, neckJoinZ + 5.7, 3.95, neckJoinZ + 4.4);
  // Shorter lower treble horn (+X)
  bodyShape.bezierCurveTo(4.75, neckJoinZ + 2.4, 4.5, neckJoinZ + 0.1, 3.65, neckJoinZ - 0.65);
  bodyShape.bezierCurveTo(2.75, neckJoinZ - 1.25, 1.55, neckJoinZ - 0.75, 1.12, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.12,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 3,
      curveSegments: 16,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyMesh.position.y = -fretboardThickness;
  group.add(bodyMesh);

  // --- 3. Contoured White Pearloid Pickguard ---
  const pgShape = new THREE.Shape();
  pgShape.moveTo(-1.15, neckJoinZ + 0.45);
  pgShape.lineTo(1.2, neckJoinZ + 0.45);
  pgShape.bezierCurveTo(2.7, neckJoinZ + 0.75, 3.1, neckJoinZ + 2.9, 2.85, neckJoinZ + 5.2);
  pgShape.bezierCurveTo(3.35, neckJoinZ + 6.8, 3.55, neckJoinZ + 9.2, 2.25, neckJoinZ + 10.75);
  pgShape.bezierCurveTo(1.1, neckJoinZ + 11.4, -0.5, neckJoinZ + 9.9, -1.5, neckJoinZ + 9.35);
  pgShape.bezierCurveTo(-2.5, neckJoinZ + 8.6, -2.15, neckJoinZ + 4.9, -1.65, neckJoinZ + 2.5);
  pgShape.closePath();

  const pgGeom = track(
    new THREE.ExtrudeGeometry(pgShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 1,
      curveSegments: 12,
    })
  );
  pgGeom.rotateX(Math.PI / 2);
  const pgMesh = new THREE.Mesh(pgGeom, pickguardMat);
  pgMesh.position.y = -fretboardThickness + 0.065;
  group.add(pgMesh);

  // --- 4. Three Single-Coil Pickups (Neck, Middle, Angled Bridge) ---
  const pickupGeom = track(new THREE.BoxGeometry(2.65, 0.14, 0.52));
  const poleGeom = track(new THREE.CylinderGeometry(0.065, 0.065, 0.16, 10));
  const pickupSpecs = [
    { z: 19.75, rotY: 0 },
    { z: 22.0, rotY: 0 },
    { z: 24.15, rotY: THREE.MathUtils.degToRad(-9) },
  ];

  for (const spec of pickupSpecs) {
    const pGroup = new THREE.Group();
    pGroup.position.set(0, -fretboardThickness + 0.09, spec.z);
    pGroup.rotation.y = spec.rotY;
    pGroup.add(new THREE.Mesh(pickupGeom, pickupCoverMat));

    for (let sIdx = 0; sIdx < stringCount; sIdx++) {
      const pole = new THREE.Mesh(poleGeom, chromeMat);
      pole.position.set(computeStringRayX(sIdx, stringCount, spec.z), 0.01, 0);
      pGroup.add(pole);
    }
    group.add(pGroup);
  }

  // --- 5. Chrome Bridge Plate & Individual Saddles at BRIDGE_Z ---
  const plateGeom = track(new THREE.BoxGeometry(3.55, 0.11, 1.38));
  const plate = new THREE.Mesh(plateGeom, chromeMat);
  plate.position.set(0, -fretboardThickness + 0.09, BRIDGE_Z + 0.15);
  group.add(plate);

  const saddleGeom = track(new THREE.BoxGeometry(0.32, 0.18, 0.48));
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const sx = computeStringRayX(sIdx, stringCount, BRIDGE_Z);
    const saddle = new THREE.Mesh(saddleGeom, darkMetalMat);
    const staggerZ = (sIdx % 3) * 0.09;
    saddle.position.set(sx, 0.03, BRIDGE_Z + staggerZ);
    group.add(saddle);
  }

  // --- 6. Volume / Tone Knobs, 5-Way Switch & Output Jack Boat ---
  const potGeom = track(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 18));
  const potCoords = [
    { x: 2.05, z: 24.45 },
    { x: 2.35, z: 25.9 },
    { x: 2.05, z: 27.3 },
  ];
  for (const pt of potCoords) {
    const knob = new THREE.Mesh(potGeom, knobMat);
    knob.position.set(pt.x, -fretboardThickness + 0.18, pt.z);
    group.add(knob);
  }

  const switchSlotGeom = track(new THREE.BoxGeometry(0.14, 0.05, 1.15));
  const switchSlot = new THREE.Mesh(switchSlotGeom, darkMetalMat);
  switchSlot.position.set(2.55, -fretboardThickness + 0.09, 22.8);
  group.add(switchSlot);

  const switchTipGeom = track(new THREE.BoxGeometry(0.24, 0.34, 0.22));
  const switchTip = new THREE.Mesh(switchTipGeom, knobMat);
  switchTip.position.set(2.55, -fretboardThickness + 0.22, 22.48);
  group.add(switchTip);

  // Recessed chrome output jack boat
  const jackPlateGeom = track(new THREE.BoxGeometry(0.75, 0.08, 1.5));
  const jackPlate = new THREE.Mesh(jackPlateGeom, chromeMat);
  jackPlate.position.set(2.85, -fretboardThickness + 0.03, 29.45);
  jackPlate.rotation.y = THREE.MathUtils.degToRad(34);
  group.add(jackPlate);

  const jackHoleGeom = track(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 14));
  const jackHole = new THREE.Mesh(jackHoleGeom, darkMetalMat);
  jackHole.position.set(2.85, -fretboardThickness + 0.04, 29.45);
  group.add(jackHole);

  return { group, pegPositions };
}

function createKoaTopTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 24, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, '#dfa05e');
    grad.addColorStop(0.55, '#b66e32');
    grad.addColorStop(1, '#783f1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Rich koa ribbon grain
    for (let i = 0; i < 160; i++) {
      const x = (i / 159) * w;
      const alpha = 0.06 + (i % 4) * 0.025;
      ctx.strokeStyle = i % 3 === 0
        ? `rgba(74, 34, 12, ${alpha})`
        : `rgba(255, 214, 158, ${alpha * 0.75})`;
      ctx.lineWidth = 1.2 + (i % 5) * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + Math.sin(i * 0.6) * 4,
        h * 0.35,
        x - Math.cos(i * 0.5) * 4,
        h * 0.7,
        x + Math.sin(i * 0.8) * 3,
        h
      );
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.16, 0.16);
  tex.offset.set(0.5, -2.0);
  return tex;
}

/**
 * Builds a compact soprano/concert 4-string Ukulele headstock (2+2 pegs) and body silhouette.
 */
function buildUkuleleHardware(
  stringCount: number,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>,
  themeId: InstrumentThemeId = 'lake-placid-blue'
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const theme = INSTRUMENT_THEMES[themeId];
  const dims = UKULELE_NECK_DIMENSIONS;
  const ukeNeckEndZ = computeRuleOf18FretZ(dims.maxFrets, dims.scaleLength);
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const koaTex = track(createKoaTopTexture());
  const koaMat = track(
    new THREE.MeshStandardMaterial({ map: koaTex, roughness: 0.38, metalness: 0.04 })
  );
  const mahoganyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x5c2d15, roughness: 0.48, metalness: 0.05 })
  );
  const rosewoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x26140c, roughness: 0.72, metalness: 0.04 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.22 })
  );
  const creamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.36, metalness: 0.04 })
  );

  // --- 1. Compact 2+2 Angled-Back Ukulele Headstock ---
  const pivotPos = new THREE.Vector3(0, -0.015, 0);
  const tiltRad = THREE.MathUtils.degToRad(-8);
  const headPivot = new THREE.Group();
  headPivot.position.copy(pivotPos);
  headPivot.rotation.x = tiltRad;
  group.add(headPivot);

  const hw = dims.nutWidth * 0.5;
  const hsShape = new THREE.Shape();
  hsShape.moveTo(-hw, 0);
  hsShape.lineTo(hw, 0);
  hsShape.quadraticCurveTo(0.95, -0.55, 1.04, -1.55);
  hsShape.lineTo(0.94, -3.22);
  hsShape.quadraticCurveTo(0.45, -3.48, 0, -3.38);
  hsShape.quadraticCurveTo(-0.45, -3.48, -0.94, -3.22);
  hsShape.lineTo(-1.04, -1.55);
  hsShape.quadraticCurveTo(-0.95, -0.55, -hw, 0);

  const hsGeom = track(
    new THREE.ExtrudeGeometry(hsShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  hsGeom.rotateX(Math.PI / 2);
  const hsMesh = new THREE.Mesh(hsGeom, [mahoganyMat, koaMat]);
  headPivot.add(hsMesh);

  // 2 open-gear tuning pegs per side (A/E on +X, C/G on -X)
  const postGeom = track(new THREE.CylinderGeometry(0.085, 0.085, 0.30, 12));
  const shaftGeom = track(new THREE.CylinderGeometry(0.05, 0.05, 0.44, 8));
  shaftGeom.rotateZ(Math.PI / 2);
  const knobGeom = track(new THREE.SphereGeometry(0.16, 10, 8));

  const pegPositions: THREE.Vector3[] = new Array<THREE.Vector3>(stringCount);
  const perSide = Math.ceil(stringCount / 2);

  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const isRightSide = sIdx < perSide;
    const row = isRightSide ? perSide - 1 - sIdx : sIdx - perSide;
    const sideSign = isRightSide ? 1 : -1;
    const px = sideSign * 0.58;
    const pz = -1.12 - row * 1.15;

    const post = new THREE.Mesh(postGeom, chromeMat);
    post.position.set(px, 0.14, pz);
    headPivot.add(post);

    const shaft = new THREE.Mesh(shaftGeom, chromeMat);
    shaft.position.set(sideSign * 1.14, -0.1, pz);
    headPivot.add(shaft);

    const knob = new THREE.Mesh(knobGeom, creamMat);
    knob.scale.set(0.85, 0.65, 1.2);
    knob.position.set(sideSign * 1.44, -0.1, pz);
    headPivot.add(knob);

    pegPositions[sIdx] = transformHeadstockPoint(
      pivotPos,
      tiltRad,
      new THREE.Vector3(px, 0.18, pz)
    );
  }

  // --- 2. Compact Soprano / Concert Figure-8 Body ---
  const neckJoinZ = computeRuleOf18FretZ(12, dims.scaleLength) + 0.1; // ~9.85
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.92, neckJoinZ);
  // Upper bout (-X)
  bodyShape.bezierCurveTo(-2.35, neckJoinZ - 0.12, -3.18, neckJoinZ + 1.1, -3.12, neckJoinZ + 2.95);
  // Waist (-X)
  bodyShape.bezierCurveTo(-3.08, neckJoinZ + 4.35, -2.42, neckJoinZ + 4.9, -2.48, neckJoinZ + 6.1);
  // Lower bout (-X)
  bodyShape.bezierCurveTo(-2.58, neckJoinZ + 7.9, -4.15, neckJoinZ + 8.95, -3.98, neckJoinZ + 10.95);
  bodyShape.bezierCurveTo(-3.78, neckJoinZ + 12.75, -1.95, neckJoinZ + 13.25, 0, neckJoinZ + 13.25);
  // Mirror lower bout (+X)
  bodyShape.bezierCurveTo(1.95, neckJoinZ + 13.25, 3.78, neckJoinZ + 12.75, 3.98, neckJoinZ + 10.95);
  bodyShape.bezierCurveTo(4.15, neckJoinZ + 8.95, 2.58, neckJoinZ + 7.9, 2.48, neckJoinZ + 6.1);
  bodyShape.bezierCurveTo(2.42, neckJoinZ + 4.9, 3.08, neckJoinZ + 4.35, 3.12, neckJoinZ + 2.95);
  bodyShape.bezierCurveTo(3.18, neckJoinZ + 1.1, 2.35, neckJoinZ - 0.12, 0.92, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.45,
      bevelEnabled: true,
      bevelThickness: 0.065,
      bevelSize: 0.065,
      bevelSegments: 2,
      curveSegments: 16,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, [koaMat, mahoganyMat]);
  bodyMesh.position.y = -fretboardThickness;
  group.add(bodyMesh);

  // Cream/theme binding outline
  const pts2d = bodyShape.getPoints(48);
  const bindingPts3d = pts2d.map((pt) => new THREE.Vector3(pt.x, -fretboardThickness + 0.012, pt.y));
  const bindingGeom = track(new THREE.BufferGeometry().setFromPoints(bindingPts3d));
  const bindingMat = track(new THREE.LineBasicMaterial({ color: theme.bindingColorHex }));
  group.add(new THREE.LineLoop(bindingGeom, bindingMat));

  // --- 3. Soundhole & Abalone/Cream Rosette ---
  const soundholeZ = Math.max(ukeNeckEndZ + 3.55, 14.85);
  const soundholeY = -fretboardThickness + 0.012;
  const holeGeom = track(new THREE.CircleGeometry(1.22, 32));
  holeGeom.rotateX(-Math.PI / 2);
  const holeMat = track(new THREE.MeshBasicMaterial({ color: 0x090503 }));
  const holeMesh = new THREE.Mesh(holeGeom, holeMat);
  holeMesh.position.set(0, soundholeY, soundholeZ);
  group.add(holeMesh);

  const rosetteOuterGeom = track(new THREE.RingGeometry(1.30, 1.48, 36));
  rosetteOuterGeom.rotateX(-Math.PI / 2);
  const rosetteOuter = new THREE.Mesh(rosetteOuterGeom, creamMat);
  rosetteOuter.position.set(0, soundholeY + 0.002, soundholeZ);
  group.add(rosetteOuter);

  const rosetteInnerGeom = track(new THREE.RingGeometry(1.24, 1.29, 36));
  rosetteInnerGeom.rotateX(-Math.PI / 2);
  const abaloneMat = track(
    new THREE.MeshStandardMaterial({ color: theme.rosetteAccentHex, roughness: 0.35, metalness: 0.32 })
  );
  const rosetteInner = new THREE.Mesh(rosetteInnerGeom, abaloneMat);
  rosetteInner.position.set(0, soundholeY + 0.003, soundholeZ);
  group.add(rosetteInner);

  // --- 4. Rosewood Tie-Bar Bridge, Bone Saddle & 4 Tie Slots ---
  const bridgePlateGeom = track(new THREE.BoxGeometry(3.3, 0.16, 0.92));
  const bridgePlate = new THREE.Mesh(bridgePlateGeom, rosewoodMat);
  bridgePlate.position.set(0, -fretboardThickness + 0.07, dims.bridgeZ + 0.18);
  group.add(bridgePlate);

  const saddleGeom = track(new THREE.BoxGeometry(2.3, 0.14, 0.095));
  const saddleMesh = new THREE.Mesh(saddleGeom, creamMat);
  saddleMesh.position.set(0, 0.045, dims.bridgeZ);
  group.add(saddleMesh);

  const slotGeom = track(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8));
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const px = computeStringRayX(sIdx, stringCount, dims.bridgeZ, dims.maxFrets, dims);
    const knot = new THREE.Mesh(slotGeom, creamMat);
    knot.position.set(px, 0.06, dims.bridgeZ + 0.28);
    group.add(knot);
  }

  return { group, pegPositions };
}

/**
 * Builds a procedural 4- or 5-string Bass Guitar headstock (4-in-line or 3+2 cloverleaf pegs),
 * contoured offset Jazz/Modern bass body, dual J-bass pickups, and high-mass bridge.
 */
function buildBassHardware(
  stringCount: number,
  dims: NeckDimensions,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>,
  themeId: InstrumentThemeId = 'lake-placid-blue'
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const theme = INSTRUMENT_THEMES[themeId];
  const neckEndZ = computeRuleOf18FretZ(dims.maxFrets, dims.scaleLength);
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const mapleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd2a46c, roughness: 0.42, metalness: 0.05 })
  );
  const bodyTex = theme.useSunburstTexture ? track(createSunburstBodyTexture()) : null;
  const bodyMat = track(
    new THREE.MeshStandardMaterial(
      bodyTex
        ? { map: bodyTex, roughness: theme.bodyRoughness, metalness: theme.bodyMetalness }
        : { color: theme.bodyColorHex, roughness: theme.bodyRoughness, metalness: theme.bodyMetalness }
    )
  );
  const bodyBackMat = track(
    new THREE.MeshStandardMaterial({
      color: theme.useSunburstTexture ? 0x2b1208 : theme.bodyColorHex,
      roughness: Math.min(0.45, theme.bodyRoughness + 0.08),
      metalness: Math.max(0.08, theme.bodyMetalness * 0.7),
    })
  );
  const pgTex = theme.pickguardUsePearloid ? track(createPearloidTexture()) : null;
  const pickguardMat = track(
    new THREE.MeshStandardMaterial(
      pgTex
        ? { map: pgTex, color: theme.pickguardColorHex, roughness: theme.pickguardRoughness, metalness: 0.08 }
        : { color: theme.pickguardColorHex, roughness: theme.pickguardRoughness, metalness: 0.08 }
    )
  );
  const pickupMat = track(
    new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.45, metalness: 0.1 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 })
  );

  // --- 1. Bass Headstock (4-in-line for 4-string; 3+2 for 5-string) ---
  const hw = dims.nutWidth * 0.5;
  const isFive = stringCount >= 5;
  const hsShape = new THREE.Shape();
  if (isFive) {
    // Modern 3+2 contoured bass headstock
    hsShape.moveTo(-hw, 0);
    hsShape.lineTo(hw, 0);
    hsShape.quadraticCurveTo(1.55, -0.9, 1.62, -2.5);
    hsShape.lineTo(1.48, -4.45);
    hsShape.quadraticCurveTo(0.8, -5.05, 0, -4.95);
    hsShape.quadraticCurveTo(-0.85, -5.15, -1.55, -4.65);
    hsShape.lineTo(-1.72, -2.4);
    hsShape.quadraticCurveTo(-1.62, -0.9, -hw, 0);
  } else {
    // Classic 4-in-line Fender/Jazz bass headstock (tuner edge on -X)
    hsShape.moveTo(-hw, 0);
    hsShape.lineTo(hw, 0);
    hsShape.quadraticCurveTo(1.02, -1.1, 0.88, -2.6);
    hsShape.bezierCurveTo(0.8, -3.7, 1.05, -5.2, 0.12, -5.85);
    hsShape.bezierCurveTo(-0.68, -6.32, -1.68, -5.95, -1.92, -4.95);
    hsShape.lineTo(-1.68, -1.25);
    hsShape.quadraticCurveTo(-1.5, -0.45, -hw, 0);
  }

  const hsGeom = track(
    new THREE.ExtrudeGeometry(hsShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  hsGeom.rotateX(Math.PI / 2);
  const hsMesh = new THREE.Mesh(hsGeom, [mapleMat, mapleMat]);
  hsMesh.position.y = -0.02;
  group.add(hsMesh);

  // Chunky chrome cloverleaf bass tuning machines
  const postGeom = track(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 14));
  const shaftGeom = track(new THREE.CylinderGeometry(0.065, 0.065, 0.65, 8));
  shaftGeom.rotateZ(Math.PI / 2);
  const earGeom = track(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14));
  earGeom.rotateX(Math.PI / 2);

  const pegPositions: THREE.Vector3[] = new Array<THREE.Vector3>(stringCount);
  if (isFive) {
    // 3+2: sIdx 0,1 (G,D) on +X edge; sIdx 2,3,4 (A,E,B) on -X edge
    for (let sIdx = 0; sIdx < stringCount; sIdx++) {
      const isRightSide = sIdx < 2;
      const sideSign = isRightSide ? 1 : -1;
      const row = isRightSide ? 1 - sIdx : sIdx - 2;
      const px = sideSign * (isRightSide ? 0.96 : 1.04);
      const pz = isRightSide ? -1.55 - row * 1.45 : -1.35 - row * 1.25;

      const post = new THREE.Mesh(postGeom, chromeMat);
      post.position.set(px, 0.18, pz);
      group.add(post);

      const shaft = new THREE.Mesh(shaftGeom, chromeMat);
      shaft.position.set(sideSign * 1.72, -0.14, pz);
      group.add(shaft);

      const ear = new THREE.Mesh(earGeom, chromeMat);
      ear.position.set(sideSign * 2.1, -0.14, pz);
      group.add(ear);

      pegPositions[sIdx] = new THREE.Vector3(px, 0.22, pz);
    }
  } else {
    // 4-in-line along -X edge: sIdx 3 (E) closest to nut -> sIdx 0 (G) furthest
    for (let sIdx = 0; sIdx < stringCount; sIdx++) {
      const orderFromNut = stringCount - 1 - sIdx;
      const px = -0.96 - orderFromNut * 0.08;
      const pz = -1.35 - orderFromNut * 1.18;

      const post = new THREE.Mesh(postGeom, chromeMat);
      post.position.set(px, 0.18, pz);
      group.add(post);

      const shaft = new THREE.Mesh(shaftGeom, chromeMat);
      shaft.position.set(px - 0.72, -0.14, pz);
      group.add(shaft);

      const ear = new THREE.Mesh(earGeom, chromeMat);
      ear.position.set(px - 1.1, -0.14, pz);
      group.add(ear);

      pegPositions[sIdx] = new THREE.Vector3(px, 0.22, pz);
    }
  }

  // --- 2. Contoured Offset Jazz/Modern Bass Double-Cutaway Body ---
  const neckJoinZ = neckEndZ - 2.4;
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-hw - 0.2, neckJoinZ);
  // Long upper bass horn (-X)
  bodyShape.bezierCurveTo(-1.8, neckJoinZ - 1.5, -2.55, neckJoinZ - 4.2, -3.5, neckJoinZ - 4.1);
  bodyShape.bezierCurveTo(-4.45, neckJoinZ - 4.0, -5.25, neckJoinZ - 1.2, -4.95, neckJoinZ + 1.8);
  // Waist (-X)
  bodyShape.bezierCurveTo(-4.65, neckJoinZ + 3.9, -4.05, neckJoinZ + 4.9, -4.45, neckJoinZ + 7.2);
  // Offset lower bout (-X)
  bodyShape.bezierCurveTo(-4.95, neckJoinZ + 9.8, -6.55, neckJoinZ + 11.4, -6.1, neckJoinZ + 14.3);
  bodyShape.bezierCurveTo(-5.55, neckJoinZ + 17.0, -2.5, neckJoinZ + 17.4, 0.4, neckJoinZ + 17.0);
  // Lower bout (+X)
  bodyShape.bezierCurveTo(3.6, neckJoinZ + 16.6, 6.25, neckJoinZ + 14.8, 6.1, neckJoinZ + 11.6);
  // Waist (+X)
  bodyShape.bezierCurveTo(5.9, neckJoinZ + 8.6, 4.45, neckJoinZ + 7.1, 4.5, neckJoinZ + 4.8);
  // Lower treble horn (+X)
  bodyShape.bezierCurveTo(4.55, neckJoinZ + 2.5, 4.95, neckJoinZ - 0.8, 3.85, neckJoinZ - 1.6);
  bodyShape.bezierCurveTo(2.95, neckJoinZ - 2.2, 1.95, neckJoinZ - 0.6, hw + 0.2, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.55,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 2,
      curveSegments: 14,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, [bodyMat, bodyBackMat]);
  bodyMesh.position.y = -fretboardThickness;
  group.add(bodyMesh);

  // Subtle dark pickguard
  const pgGeom = track(new THREE.BoxGeometry(3.4, 0.05, 5.4));
  const pgMesh = new THREE.Mesh(pgGeom, pickguardMat);
  pgMesh.position.set(1.5, -fretboardThickness + 0.04, neckJoinZ + 4.4);
  pgMesh.rotation.y = THREE.MathUtils.degToRad(-8);
  group.add(pgMesh);

  // Dual J-Bass Pickups with metallic pole pieces
  const pickupGeom = track(new THREE.BoxGeometry(3.55, 0.18, 0.72));
  const poleGeom = track(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 10));
  const pickupZs = [dims.bridgeZ - 6.1, dims.bridgeZ - 2.7];
  for (const pz of pickupZs) {
    const cover = new THREE.Mesh(pickupGeom, pickupMat);
    cover.position.set(0, -fretboardThickness + 0.1, pz);
    group.add(cover);

    for (let sIdx = 0; sIdx < stringCount; sIdx++) {
      const px = computeStringRayX(sIdx, stringCount, pz, dims.maxFrets, dims);
      const pole = new THREE.Mesh(poleGeom, chromeMat);
      pole.position.set(px, -fretboardThickness + 0.11, pz);
      group.add(pole);
    }
  }

  // Heavy High-Mass Chrome Bass Bridge & Barrel Saddles at dims.bridgeZ
  const plateGeom = track(new THREE.BoxGeometry(dims.endWidth + 1.35, 0.16, 1.65));
  const plate = new THREE.Mesh(plateGeom, chromeMat);
  plate.position.set(0, -fretboardThickness + 0.09, dims.bridgeZ + 0.18);
  group.add(plate);

  const saddleGeom = track(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 12));
  saddleGeom.rotateZ(Math.PI / 2);
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const sx = computeStringRayX(sIdx, stringCount, dims.bridgeZ, dims.maxFrets, dims);
    const saddle = new THREE.Mesh(saddleGeom, darkMetalMat);
    saddle.position.set(sx, 0.02, dims.bridgeZ + (sIdx % 2) * 0.12);
    group.add(saddle);
  }

  // 3 Knurled Chrome Control Knobs (Vol / Vol / Tone)
  const knobGeom = track(new THREE.CylinderGeometry(0.28, 0.32, 0.26, 16));
  const knobCoords = [
    { x: 2.3, z: dims.bridgeZ - 1.7 },
    { x: 2.65, z: dims.bridgeZ - 0.1 },
    { x: 2.35, z: dims.bridgeZ + 1.4 },
  ];
  for (const pt of knobCoords) {
    const knob = new THREE.Mesh(knobGeom, chromeMat);
    knob.position.set(pt.x, -fretboardThickness + 0.18, pt.z);
    group.add(knob);
  }

  return { group, pegPositions };
}

function createViolinSpruceTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich golden-amber varnished spruce violin top
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 22, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, '#c8772b');
    grad.addColorStop(0.55, '#994c19');
    grad.addColorStop(1, '#5d260c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 220; i++) {
      const x = (i / 219) * w;
      const alpha = 0.05 + (i % 4) * 0.02;
      ctx.strokeStyle = i % 2 === 0
        ? `rgba(60, 22, 6, ${alpha})`
        : `rgba(245, 195, 120, ${alpha * 0.7})`;
      ctx.lineWidth = i % 6 === 0 ? 1.4 : 0.8;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + Math.sin(i * 0.35) * 1.2, h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.16, 0.16);
  tex.offset.set(0.5, -2.1);
  return tex;
}

/**
 * Builds a procedural 4-string fretless Violin scroll/pegbox, varnished spruce body
 * with C-bouts & f-holes, carved maple bridge, ebony tailpiece, and chinrest.
 */
function buildViolinHardware(
  stringCount: number,
  dims: NeckDimensions,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const spruceTex = track(createViolinSpruceTexture());
  const topMat = track(
    new THREE.MeshStandardMaterial({ map: spruceTex, roughness: 0.24, metalness: 0.08 })
  );
  const varnishMat = track(
    new THREE.MeshStandardMaterial({ color: 0x6f3112, roughness: 0.32, metalness: 0.08 })
  );
  const mapleBridgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdfb27c, roughness: 0.56, metalness: 0.04 })
  );
  const ebonyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.44, metalness: 0.08 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
  );

  // --- 1. Tapered Pegbox & Curled Spiral Scroll ---
  const pivotPos = new THREE.Vector3(0, -0.015, 0);
  const tiltRad = THREE.MathUtils.degToRad(-9);
  const headPivot = new THREE.Group();
  headPivot.position.copy(pivotPos);
  headPivot.rotation.x = tiltRad;
  group.add(headPivot);

  const hw = dims.nutWidth * 0.5;
  const pbShape = new THREE.Shape();
  pbShape.moveTo(-hw, 0);
  pbShape.lineTo(hw, 0);
  pbShape.lineTo(0.46, -2.95);
  pbShape.lineTo(-0.46, -2.95);
  pbShape.closePath();

  const pbGeom = track(
    new THREE.ExtrudeGeometry(pbShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
    })
  );
  pbGeom.rotateX(Math.PI / 2);
  headPivot.add(new THREE.Mesh(pbGeom, varnishMat));

  // Recessed dark interior slot in pegbox
  const slotGeom = track(new THREE.BoxGeometry(0.56, 0.06, 2.55));
  const slotMesh = new THREE.Mesh(slotGeom, ebonyMat);
  slotMesh.position.set(0, -0.01, -1.42);
  headPivot.add(slotMesh);

  // Carved spiral scroll volute at the tip of the pegbox
  const scrollGeom = track(new THREE.CylinderGeometry(0.42, 0.42, 0.62, 18));
  scrollGeom.rotateZ(Math.PI / 2);
  const scrollMesh = new THREE.Mesh(scrollGeom, varnishMat);
  scrollMesh.position.set(0, -0.1, -3.28);
  headPivot.add(scrollMesh);

  const scrollEyeGeom = track(new THREE.TorusGeometry(0.24, 0.09, 8, 18));
  scrollEyeGeom.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(scrollEyeGeom, varnishMat);
    eye.position.set(side * 0.32, -0.1, -3.28);
    headPivot.add(eye);
  }

  // 4 Ebony friction tuning pegs (2 on +X for E5/A4, 2 on -X for D4/G3)
  const pegShaftGeom = track(new THREE.CylinderGeometry(0.06, 0.06, 0.92, 10));
  pegShaftGeom.rotateZ(Math.PI / 2);
  const pegHeadGeom = track(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 14));
  pegHeadGeom.rotateZ(Math.PI / 2);

  const pegPositions: THREE.Vector3[] = new Array<THREE.Vector3>(stringCount);
  const pegSpecs = [
    { side: 1, pz: -1.12, anchorX: 0.2 },   // E5
    { side: 1, pz: -2.18, anchorX: 0.1 },   // A4
    { side: -1, pz: -1.58, anchorX: -0.1 }, // D4
    { side: -1, pz: -2.55, anchorX: -0.2 }, // G3
  ];

  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const spec = pegSpecs[sIdx] ?? pegSpecs[pegSpecs.length - 1];
    const shaft = new THREE.Mesh(pegShaftGeom, ebonyMat);
    shaft.position.set(spec.side * 0.65, -0.16, spec.pz);
    headPivot.add(shaft);

    const head = new THREE.Mesh(pegHeadGeom, ebonyMat);
    head.scale.set(1, 0.72, 1.35);
    head.position.set(spec.side * 1.15, -0.16, spec.pz);
    headPivot.add(head);

    pegPositions[sIdx] = transformHeadstockPoint(
      pivotPos,
      tiltRad,
      new THREE.Vector3(spec.anchorX, 0.04, spec.pz)
    );
  }

  // --- 2. Classic Violin Body with C-Bout Waist ---
  const neckJoinZ = computeRuleOf18FretZ(8, dims.scaleLength) + 1.0; // ~8.95
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.78, neckJoinZ);
  // Upper bout (-X)
  bodyShape.bezierCurveTo(-2.6, neckJoinZ - 0.15, -3.55, neckJoinZ + 1.1, -3.48, neckJoinZ + 3.2);
  bodyShape.bezierCurveTo(-3.42, neckJoinZ + 4.8, -2.5, neckJoinZ + 5.2, -2.25, neckJoinZ + 5.85);
  // Deep C-bout waist (-X)
  bodyShape.bezierCurveTo(-2.12, neckJoinZ + 6.9, -2.18, neckJoinZ + 8.3, -2.42, neckJoinZ + 9.2);
  // Lower bout (-X)
  bodyShape.bezierCurveTo(-2.75, neckJoinZ + 9.85, -4.35, neckJoinZ + 10.6, -4.25, neckJoinZ + 13.0);
  bodyShape.bezierCurveTo(-4.15, neckJoinZ + 15.65, -2.2, neckJoinZ + 16.55, 0, neckJoinZ + 16.55);
  // Mirror lower bout (+X)
  bodyShape.bezierCurveTo(2.2, neckJoinZ + 16.55, 4.15, neckJoinZ + 15.65, 4.25, neckJoinZ + 13.0);
  bodyShape.bezierCurveTo(4.35, neckJoinZ + 10.6, 2.75, neckJoinZ + 9.85, 2.42, neckJoinZ + 9.2);
  // Deep C-bout waist (+X)
  bodyShape.bezierCurveTo(2.18, neckJoinZ + 8.3, 2.12, neckJoinZ + 6.9, 2.25, neckJoinZ + 5.85);
  // Upper bout (+X)
  bodyShape.bezierCurveTo(2.5, neckJoinZ + 5.2, 3.42, neckJoinZ + 4.8, 3.48, neckJoinZ + 3.2);
  bodyShape.bezierCurveTo(3.55, neckJoinZ + 1.1, 2.6, neckJoinZ - 0.15, 0.78, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.55,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.08,
      bevelSegments: 2,
      curveSegments: 16,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, [topMat, varnishMat]);
  bodyMesh.position.y = -fretboardThickness - 0.12;
  group.add(bodyMesh);

  // Subtle dark purfling line tracing body edge
  const pts2d = bodyShape.getPoints(56);
  const purflingPts = pts2d.map((pt) => new THREE.Vector3(pt.x * 0.94, -fretboardThickness + 0.015, pt.y));
  const purflingGeom = track(new THREE.BufferGeometry().setFromPoints(purflingPts));
  const purflingMat = track(new THREE.LineBasicMaterial({ color: 0x1e0e06 }));
  group.add(new THREE.LineLoop(purflingGeom, purflingMat));

  // Twin curved dark f-holes flanking the bridge
  const fHoleGeom = track(new THREE.CapsuleGeometry(0.11, 2.8, 4, 8));
  fHoleGeom.rotateX(Math.PI / 2);
  const fHoleMat = track(new THREE.MeshBasicMaterial({ color: 0x120804 }));
  for (const side of [-1, 1]) {
    const fHole = new THREE.Mesh(fHoleGeom, fHoleMat);
    fHole.scale.set(0.75, 0.25, 1.0);
    fHole.position.set(side * 1.62, -fretboardThickness + 0.018, dims.bridgeZ - 0.2);
    fHole.rotation.y = side * THREE.MathUtils.degToRad(-12);
    group.add(fHole);
  }

  // Carved Maple Bridge at dims.bridgeZ
  const bridgeGeom = track(new THREE.BoxGeometry(2.15, 0.26, 0.16));
  const bridgeMesh = new THREE.Mesh(bridgeGeom, mapleBridgeMat);
  bridgeMesh.position.set(0, -fretboardThickness + 0.14, dims.bridgeZ);
  group.add(bridgeMesh);

  // Ebony Tailpiece & 4 Fine Tuners behind bridge
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.56, dims.bridgeZ + 1.25);
  tailShape.lineTo(0.56, dims.bridgeZ + 1.25);
  tailShape.lineTo(0.28, dims.bridgeZ + 4.1);
  tailShape.lineTo(-0.28, dims.bridgeZ + 4.1);
  tailShape.closePath();

  const tailGeom = track(
    new THREE.ExtrudeGeometry(tailShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02 })
  );
  tailGeom.rotateX(Math.PI / 2);
  const tailMesh = new THREE.Mesh(tailGeom, ebonyMat);
  tailMesh.position.y = -fretboardThickness + 0.16;
  group.add(tailMesh);

  const tunerGeom = track(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10));
  for (let sIdx = 0; sIdx < stringCount; sIdx++) {
    const sx = computeStringRayX(sIdx, stringCount, dims.bridgeZ, dims.maxFrets, dims);
    const fine = new THREE.Mesh(tunerGeom, chromeMat);
    fine.position.set(sx * 0.62, -fretboardThickness + 0.2, dims.bridgeZ + 1.48);
    group.add(fine);
  }

  // Classic Ebony Chinrest on lower-left (-X) bout
  const chinGeom = track(new THREE.CylinderGeometry(1.15, 1.15, 0.2, 20));
  const chinMesh = new THREE.Mesh(chinGeom, ebonyMat);
  chinMesh.scale.set(1.22, 1, 0.78);
  chinMesh.position.set(-1.65, -fretboardThickness + 0.12, dims.bridgeZ + 2.9);
  group.add(chinMesh);

  return { group, pegPositions };
}

/**
 * Builds a procedural A-style teardrop 4-course Mandolin body (twin f-holes, teardrop pickguard,
 * adjustable rosewood bridge, chrome tailpiece) and 4+4 paddle headstock.
 */
function buildMandolinHardware(
  stringCount: number,
  dims: NeckDimensions,
  fretboardThickness: number,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; pegPositions: THREE.Vector3[] } {
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const spruceTex = track(createViolinSpruceTexture());
  const topMat = track(
    new THREE.MeshStandardMaterial({ map: spruceTex, roughness: 0.28, metalness: 0.06 })
  );
  const backMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4c210e, roughness: 0.42, metalness: 0.06 })
  );
  const rosewoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x26140c, roughness: 0.68, metalness: 0.04 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 })
  );
  const creamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf4ebd7, roughness: 0.36, metalness: 0.04 })
  );

  // --- 1. Compact 4+4 Paddle Headstock ---
  const pivotPos = new THREE.Vector3(0, -0.015, 0);
  const tiltRad = THREE.MathUtils.degToRad(-9);
  const headPivot = new THREE.Group();
  headPivot.position.copy(pivotPos);
  headPivot.rotation.x = tiltRad;
  group.add(headPivot);

  const hw = dims.nutWidth * 0.5;
  const hsShape = new THREE.Shape();
  hsShape.moveTo(-hw, 0);
  hsShape.lineTo(hw, 0);
  hsShape.quadraticCurveTo(1.12, -0.8, 1.24, -2.2);
  hsShape.lineTo(1.18, -4.15);
  hsShape.quadraticCurveTo(0.55, -4.45, 0, -4.35);
  hsShape.quadraticCurveTo(-0.55, -4.45, -1.18, -4.15);
  hsShape.lineTo(-1.24, -2.2);
  hsShape.quadraticCurveTo(-1.12, -0.8, -hw, 0);

  const hsGeom = track(
    new THREE.ExtrudeGeometry(hsShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  hsGeom.rotateX(Math.PI / 2);
  headPivot.add(new THREE.Mesh(hsGeom, [rosewoodMat, backMat]));

  // 4 tuning pegs per side (paired visually for the 4 double courses)
  const postGeom = track(new THREE.CylinderGeometry(0.065, 0.065, 0.3, 10));
  const shaftGeom = track(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8));
  shaftGeom.rotateZ(Math.PI / 2);
  const knobGeom = track(new THREE.SphereGeometry(0.125, 10, 8));

  for (const side of [-1, 1]) {
    for (let r = 0; r < 4; r++) {
      const pz = -0.95 - r * 0.88;
      const post = new THREE.Mesh(postGeom, chromeMat);
      post.position.set(side * 0.68, 0.14, pz);
      headPivot.add(post);

      const shaft = new THREE.Mesh(shaftGeom, chromeMat);
      shaft.position.set(side * 1.24, -0.1, pz);
      headPivot.add(shaft);

      const knob = new THREE.Mesh(knobGeom, creamMat);
      knob.scale.set(0.85, 0.62, 1.15);
      knob.position.set(side * 1.5, -0.1, pz);
      headPivot.add(knob);
    }
  }

  // Course center anchor posts on headstock
  const pegPositions: THREE.Vector3[] = [
    transformHeadstockPoint(pivotPos, tiltRad, new THREE.Vector3(0.68, 0.18, -1.39)),  // E5 course
    transformHeadstockPoint(pivotPos, tiltRad, new THREE.Vector3(0.68, 0.18, -3.15)),  // A4 course
    transformHeadstockPoint(pivotPos, tiltRad, new THREE.Vector3(-0.68, 0.18, -1.39)), // D4 course
    transformHeadstockPoint(pivotPos, tiltRad, new THREE.Vector3(-0.68, 0.18, -3.15)), // G3 course
  ];

  // --- 2. Teardrop A-Style Mandolin Body ---
  const neckJoinZ = computeRuleOf18FretZ(12, dims.scaleLength) - 0.15;
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.88, neckJoinZ);
  bodyShape.bezierCurveTo(-2.85, neckJoinZ + 0.35, -4.55, neckJoinZ + 3.6, -4.75, neckJoinZ + 7.2);
  bodyShape.bezierCurveTo(-4.95, neckJoinZ + 10.6, -3.25, neckJoinZ + 13.8, 0, neckJoinZ + 14.0);
  bodyShape.bezierCurveTo(3.25, neckJoinZ + 13.8, 4.95, neckJoinZ + 10.6, 4.75, neckJoinZ + 7.2);
  bodyShape.bezierCurveTo(4.55, neckJoinZ + 3.6, 2.85, neckJoinZ + 0.35, 0.88, neckJoinZ);
  bodyShape.closePath();

  const bodyGeom = track(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.5,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.08,
      bevelSegments: 2,
      curveSegments: 16,
    })
  );
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeom, [topMat, backMat]);
  bodyMesh.position.y = -fretboardThickness - 0.08;
  group.add(bodyMesh);

  // Cream binding loop
  const pts2d = bodyShape.getPoints(48);
  const bindingPts = pts2d.map((pt) => new THREE.Vector3(pt.x, -fretboardThickness + 0.015, pt.y));
  const bindingGeom = track(new THREE.BufferGeometry().setFromPoints(bindingPts));
  const bindingMat = track(new THREE.LineBasicMaterial({ color: 0xf5ebd6 }));
  group.add(new THREE.LineLoop(bindingGeom, bindingMat));

  // Twin dark f-holes
  const fHoleGeom = track(new THREE.CapsuleGeometry(0.11, 2.5, 4, 8));
  fHoleGeom.rotateX(Math.PI / 2);
  const fHoleMat = track(new THREE.MeshBasicMaterial({ color: 0x100703 }));
  for (const side of [-1, 1]) {
    const fHole = new THREE.Mesh(fHoleGeom, fHoleMat);
    fHole.scale.set(0.75, 0.25, 1.0);
    fHole.position.set(side * 1.95, -fretboardThickness + 0.02, dims.bridgeZ - 0.4);
    fHole.rotation.y = side * THREE.MathUtils.degToRad(-16);
    group.add(fHole);
  }

  // Dark teardrop pickguard (+X treble side)
  const pgShape = new THREE.Shape();
  pgShape.moveTo(1.2, neckJoinZ + 2.2);
  pgShape.bezierCurveTo(2.9, neckJoinZ + 2.6, 3.8, neckJoinZ + 5.2, 3.55, neckJoinZ + 8.1);
  pgShape.quadraticCurveTo(2.6, neckJoinZ + 8.9, 1.65, neckJoinZ + 7.2);
  pgShape.quadraticCurveTo(1.15, neckJoinZ + 5.0, 1.2, neckJoinZ + 2.2);
  const pgGeom = track(new THREE.ExtrudeGeometry(pgShape, { depth: 0.04, bevelEnabled: false }));
  pgGeom.rotateX(Math.PI / 2);
  const pgMesh = new THREE.Mesh(pgGeom, rosewoodMat);
  pgMesh.position.y = -fretboardThickness + 0.06;
  group.add(pgMesh);

  // Adjustable Rosewood Bridge & Chrome Tailpiece
  const bridgeGeom = track(new THREE.BoxGeometry(3.2, 0.2, 0.34));
  const bridgeMesh = new THREE.Mesh(bridgeGeom, rosewoodMat);
  bridgeMesh.position.set(0, -fretboardThickness + 0.11, dims.bridgeZ);
  group.add(bridgeMesh);

  const tailGeom = track(new THREE.BoxGeometry(1.75, 0.14, 1.3));
  const tailMesh = new THREE.Mesh(tailGeom, chromeMat);
  tailMesh.position.set(0, -fretboardThickness + 0.1, dims.bridgeZ + 2.45);
  group.add(tailMesh);

  return { group, pegPositions: pegPositions.slice(0, stringCount) };
}

/**
 * Builds the complete Guitar, Bass, Ukulele, Violin, or Mandolin headstock + body hardware group
 * with clean resource disposal when swapping styles/instruments or unmounting.
 */
export function buildGuitarHardware(
  style: GuitarStyle,
  stringCount: number,
  fretboardThickness: number = 0.09,
  instrumentProfile: FretboardInstrumentProfile = 'GUITAR',
  dims?: NeckDimensions,
  accentPreset?: InstrumentThemeId
): BuiltGuitarHardware {
  const themeId = normalizeAccentPreset(accentPreset);
  const disposables: Array<{ dispose: () => void }> = [];
  const built = instrumentProfile === 'UKULELE'
    ? buildUkuleleHardware(stringCount, fretboardThickness, disposables, themeId)
    : instrumentProfile === 'VIOLIN'
      ? buildViolinHardware(stringCount, dims ?? VIOLIN_NECK_DIMENSIONS, fretboardThickness, disposables)
      : instrumentProfile === 'MANDOLIN'
        ? buildMandolinHardware(stringCount, dims ?? MANDOLIN_NECK_DIMENSIONS, fretboardThickness, disposables)
        : instrumentProfile === 'BASS'
          ? buildBassHardware(
              stringCount,
              dims ?? (stringCount >= 5 ? BASS_5_NECK_DIMENSIONS : BASS_4_NECK_DIMENSIONS),
              fretboardThickness,
              disposables,
              themeId
            )
          : style === 'ACOUSTIC'
            ? buildAcousticGuitar(stringCount, fretboardThickness, disposables)
            : buildElectricGuitar(stringCount, fretboardThickness, disposables, themeId);

  return {
    group: built.group,
    pegPositions: built.pegPositions,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
      disposables.length = 0;
    },
  };
}

export interface BuiltCapoMesh {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds a sleek procedural clamp-style 3D capo sitting just behind `capoFret`.
 * - Matte dark-charcoal rubber pad spans cleanly across all strings just above string tops.
 * - Brushed silver / theme-tinted anodized aluminum spine + bass-side clamp arm wrap cleanly
 *   outside the fretboard edge with zero wood clipping.
 */
export function buildCapoMesh(
  capoFret: number,
  dims: NeckDimensions,
  accentPreset?: InstrumentThemeId
): BuiltCapoMesh {
  const disposables: Array<{ dispose: () => void }> = [];
  const theme = INSTRUMENT_THEMES[normalizeAccentPreset(accentPreset)];
  const safeCapo = Math.max(1, Math.min(dims.maxFrets - 1, Math.round(capoFret)));
  const zCapo = computeCapoBarZ(safeCapo, dims.scaleLength);
  const neckW = computeNeckWidthAtZ(zCapo, dims.maxFrets, dims);

  const group = new THREE.Group();
  group.position.set(0, 0, zCapo);

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e25,
    roughness: 0.88,
    metalness: 0.05,
  });
  const aluminumMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e2,
    roughness: 0.26,
    metalness: 0.86,
  });
  const anodizedMat = new THREE.MeshStandardMaterial({
    color: theme.rosetteAccentHex,
    roughness: 0.34,
    metalness: 0.65,
  });
  disposables.push(rubberMat, aluminumMat, anodizedMat);

  // 1. Matte dark rubber fret bar flush just above string tops (strings sit at y ≈ 0.072..0.09)
  const barLen = neckW + 0.16;
  const rubberGeom = new THREE.CylinderGeometry(0.036, 0.036, barLen, 12);
  rubberGeom.rotateZ(Math.PI / 2);
  const rubberMesh = new THREE.Mesh(rubberGeom, rubberMat);
  rubberMesh.position.set(0, 0.122, 0);
  group.add(rubberMesh);
  disposables.push(rubberGeom);

  // 2. Slim brushed-aluminum spine resting directly above the rubber pad
  const spineGeom = new THREE.BoxGeometry(barLen + 0.04, 0.055, 0.11);
  const spineMesh = new THREE.Mesh(spineGeom, aluminumMat);
  spineMesh.position.set(0, 0.165, 0);
  group.add(spineMesh);
  disposables.push(spineGeom);

  // Theme-matched anodized accent inlay strip along top of the capo spine
  const trimGeom = new THREE.BoxGeometry(barLen - 0.14, 0.016, 0.044);
  const trimMesh = new THREE.Mesh(trimGeom, anodizedMat);
  trimMesh.position.set(0, 0.197, 0);
  group.add(trimMesh);
  disposables.push(trimGeom);

  // 3. Treble-side (+X) neat end-cap clasp
  const endCapGeom = new THREE.BoxGeometry(0.06, 0.12, 0.12);
  const endCapMesh = new THREE.Mesh(endCapGeom, aluminumMat);
  endCapMesh.position.set(neckW * 0.5 + 0.1, 0.132, 0);
  group.add(endCapMesh);
  disposables.push(endCapGeom);

  // 4. Bass-side (-X) C-clamp arm wrapping outside the neck edge (no fretboard clipping)
  const clampX = -neckW * 0.5 - 0.115;
  const sideArmGeom = new THREE.BoxGeometry(0.065, 0.44, 0.12);
  const sideArm = new THREE.Mesh(sideArmGeom, aluminumMat);
  sideArm.position.set(clampX, -0.04, 0);
  group.add(sideArm);
  disposables.push(sideArmGeom);

  // Lower jaw pad curving cleanly underneath the neck back
  const jawGeom = new THREE.BoxGeometry(neckW * 0.52, 0.05, 0.11);
  const jaw = new THREE.Mesh(jawGeom, rubberMat);
  jaw.position.set(-neckW * 0.27, -0.26, 0);
  group.add(jaw);
  disposables.push(jawGeom);

  // Hinge barrel + angled tension lever extending slightly outward on the bass side
  const hingeGeom = new THREE.CylinderGeometry(0.048, 0.048, 0.14, 12);
  hingeGeom.rotateX(Math.PI / 2);
  const hinge = new THREE.Mesh(hingeGeom, anodizedMat);
  hinge.position.set(clampX - 0.02, -0.19, 0);
  group.add(hinge);
  disposables.push(hingeGeom);

  const leverGeom = new THREE.BoxGeometry(0.32, 0.044, 0.075);
  const lever = new THREE.Mesh(leverGeom, aluminumMat);
  lever.position.set(clampX - 0.15, -0.24, 0);
  lever.rotation.z = THREE.MathUtils.degToRad(18);
  group.add(lever);
  disposables.push(leverGeom);

  return {
    group,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
      disposables.length = 0;
    },
  };
}
