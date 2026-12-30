import * as THREE from 'three';
import type { GuitarStyle } from '../storage/db';
import {
  BRIDGE_Z,
  computeRuleOf18FretZ,
  computeStringRayX,
  MAX_NECK_FRETS,
  NUT_WIDTH,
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

/**
 * Builds the procedural Electric Strat/Modern double-cutaway headstock + body + hardware.
 */
function buildElectricGuitar(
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
  const mapleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd49c5a, roughness: 0.42, metalness: 0.06 })
  );
  const bodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.24, metalness: 0.44 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.18 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.28 })
  );
  const pearlTex = track(createPearloidTexture());
  const pickguardMat = track(
    new THREE.MeshStandardMaterial({ map: pearlTex, roughness: 0.26, metalness: 0.08 })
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

/**
 * Builds the complete Guitar headstock + body hardware group for the requested style
 * with clean resource disposal when swapping styles or unmounting.
 */
export function buildGuitarHardware(
  style: GuitarStyle,
  stringCount: number,
  fretboardThickness: number = 0.09
): BuiltGuitarHardware {
  const disposables: Array<{ dispose: () => void }> = [];
  const built = style === 'ACOUSTIC'
    ? buildAcousticGuitar(stringCount, fretboardThickness, disposables)
    : buildElectricGuitar(stringCount, fretboardThickness, disposables);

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
