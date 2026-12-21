import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BikeStudioHandles, BuiltTrackBike, StudioCableEndHandle } from './bikeBuilder';
import {
  buildBandanaStrapTexture,
  buildPeanutChainGeometries,
  buildSculptedCrankArmGeo,
  createTaperedTubeBetween,
  createTubeBetween,
  createTubeDecalSleeve,
  tagSlotSubMeshes,
} from './bikeBuilder';
import {
  CableColliderCapsule,
  setCapsuleFromPoints,
} from './cableCollisionMath';
import { DynamicBezierCable } from './dynamicCable';
import { loadCustomFrames } from './customFrames';
import { mountCustomPrimitives } from './customFramePrimitives';
import {
  duplicateStockHandlebar,
  loadCustomHandlebars,
} from './customHandlebars';
import { buildCustomHandlebarAssembly } from './customHandlebarMesh';
import {
  createMountedStemModel,
  onCockpitModelReady,
} from './cockpitModels';
import {
  createMountedMtbForkModel,
  createNandorFrameGlbAssembly,
  getCachedMtbForkGlb,
  getCachedNandorFrameGlb,
  onMtbForkGlbReady,
  onNandorFrameGlbReady,
} from './mtbModels';
import {
  getActiveDevBikeForConfig,
  getDevCustomPartById,
  mountCustomWheelsetSidePart,
  mountDevBikeImportedParts,
  mountSelectedCustomPartsForConfig,
  resolveActiveCustomWheelset,
} from './devCustomModels';
import {
  DEV_DISABLE_HANDLEBAR_KEY,
  DEV_DISABLE_STEM_KEY,
  getDevBikeEffectiveDeletedParts,
  resolveDevBikeSlotTransforms,
} from './devStudioMath';
import type { DevImportedPartSlot, DevTransform3D } from './devStudioTypes';
import {
  buildMtbChainLoopGeometry,
  ChainMotionState,
  clampMtbCogIndex,
  computeFixedPitchChainLayout,
  computeXtDerailleurPose,
  FIXED_CHAIN_LINK_PITCH,
  getChainringRadius,
  getCogRadius,
  getMtbFrameGeometry,
  getMtbWheelSizeOption,
  MAX_CHAIN_LINK_PAIRS,
  MTB_CASSETTE_SPROCKETS,
  MtbChainLoopGeometry,
  MtbChainSample,
  MtbFrameGeometry,
  sampleMtbChainLoop,
  stepChainSlack,
} from './chainMath';
import {
  buildMachinedSprocketGeometry,
  buildTaperedSpiderArmGeometry,
} from './sprocketGeo';
import { ProceduralTextures } from './textures';
import {
  BikeConfig,
  CableEndKey,
  FitmentConfig,
  MTB_DEFAULT_COG_INDEX,
  MTB_RIM_WIDTH_METERS,
  MTB_WHEELSETS,
  MtbFramesetId,
} from './types';

export { getMtbFrameGeometry } from './chainMath';

export interface MtbBuildOptions {
  detailLevel?: 'hero' | 'racer';
}

const _dummyMat = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3(1, 1, 1);
const _dummyEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _sampleLo: MtbChainSample = { x: 0, z: 0, y: 0, tangentAngle: 0 };
const _sampleHi: MtbChainSample = { x: 0, z: 0, y: 0, tangentAngle: 0 };
const _upAxis = new THREE.Vector3(0, 1, 0);
const _spDir = new THREE.Vector3();
const _xtPB = new THREE.Vector3();
const _xtLinkDir = new THREE.Vector3();

const _mergeMat = new THREE.Matrix4();
const _mergePos = new THREE.Vector3();
const _mergeQuat = new THREE.Quaternion();
const _mergeScale = new THREE.Vector3(1, 1, 1);
const _mergeEuler = new THREE.Euler(0, 0, 0, 'XYZ');

const _invFramePivotMat = new THREE.Matrix4();
const _frameWorldQuat = new THREE.Quaternion();
const _invFrameWorldQuat = new THREE.Quaternion();
const _endWorldQuat = new THREE.Quaternion();
const _endLocalA = new THREE.Vector3();
const _endLocalB = new THREE.Vector3();
const _dirStart = new THREE.Vector3();
const _dirEnd = new THREE.Vector3();
const _gripLocalMat = new THREE.Matrix4();
const _gripTmp = new THREE.Vector3();
const _pedalTmp = new THREE.Vector3();
const _pivotRotEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _colliderSpaceMat = new THREE.Matrix4();
const _capA = new THREE.Vector3();
const _capB = new THREE.Vector3();

interface GeoTransformPart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  quat?: THREE.Quaternion;
  scale?: [number, number, number];
}

function mergeTransformedGeometries(
  parts: GeoTransformPart[],
  disposeSources = false
): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();
  const transformed: THREE.BufferGeometry[] = [];
  const uniqueSources = disposeSources ? new Set<THREE.BufferGeometry>() : null;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (uniqueSources) uniqueSources.add(p.geo);
    const cloned = p.geo.clone();
    if (p.pos) _mergePos.set(p.pos[0], p.pos[1], p.pos[2]);
    else _mergePos.set(0, 0, 0);

    if (p.quat) _mergeQuat.copy(p.quat);
    else if (p.rotX || p.rotY || p.rotZ) {
      _mergeEuler.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0, 'XYZ');
      _mergeQuat.setFromEuler(_mergeEuler);
    } else _mergeQuat.identity();

    if (p.scale) _mergeScale.set(p.scale[0], p.scale[1], p.scale[2]);
    else _mergeScale.set(1, 1, 1);

    _mergeMat.compose(_mergePos, _mergeQuat, _mergeScale);
    cloned.applyMatrix4(_mergeMat);
    transformed.push(cloned);
  }

  const anyNonIndexed = transformed.some((g) => !g.index);
  const normalized = anyNonIndexed
    ? transformed.map((g) => (g.index ? g.toNonIndexed() : g))
    : transformed;

  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (anyNonIndexed) {
    for (const g of transformed) g.dispose();
  }
  if (uniqueSources) {
    for (const s of uniqueSources) s.dispose();
  }
  return merged ?? new THREE.BufferGeometry();
}

const rimDecalTexCache = new Map<string, THREE.CanvasTexture>();
const crankArmTexCache = new Map<string, THREE.CanvasTexture>();
let cachedXtBadgeTex: THREE.CanvasTexture | null = null;

function createVariableCurvedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  radialSegments: number,
  rStart: number,
  rEnd: number,
  scaleX = 1,
  scaleY = 1,
  flattenTop = 0
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const points = curve.getSpacedPoints(tubularSegments);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const P = points[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = rStart + (rEnd - rStart) * t;

    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);

      normal.x = cos * N.x + sin * B.x;
      normal.y = cos * N.y + sin * B.y;
      normal.z = cos * N.z + sin * B.z;
      normal.normalize();

      let rx = normal.x * r * scaleX;
      let ry = normal.y * r * scaleY;
      const rz = normal.z * r;

      if (flattenTop > 0 && ry > 0) {
        ry *= 1 - flattenTop * Math.min(1, ry / Math.max(1e-5, r * scaleY));
      }

      if (Math.abs(normal.x) < 0.99 && scaleX !== 1) {
        rx = normal.x * r * scaleX;
      }

      vertex.set(P.x + rx, P.y + ry, P.z + rz);
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(t, v);
    }
  }

  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setIndex(indices);
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.computeVertexNormals();
  return out;
}

const _paintV = new THREE.Vector3();

function paintMtbFrameGeometry(
  mesh: THREE.Mesh,
  frameGeo: MtbFrameGeometry,
  framesetId: MtbFramesetId,
  customPaint: boolean,
  customHex: string
): THREE.BufferGeometry {
  const bufferGeo = mesh.geometry;
  const pos = bufferGeo.getAttribute('position');
  if (!pos) return bufferGeo;
  mesh.updateMatrix();
  const mat4 = mesh.matrix;

  const colors = new Float32Array(pos.count * 3);
  const axisZ = frameGeo.headTopZ - frameGeo.bbZ;
  const axisY = (frameGeo.headTopY - frameGeo.bbY) * 0.85;
  const denom = Math.max(1e-4, axisZ * axisZ + axisY * axisY);
  const tmp = new THREE.Color();

  if (customPaint) {
    const customCol = new THREE.Color(customHex || '#272a30');
    const darkHeadCol = new THREE.Color('#101216');
    const midCol = new THREE.Color().lerpColors(customCol, darkHeadCol, 0.35);

    for (let i = 0; i < pos.count; i++) {
      _paintV.fromBufferAttribute(pos, i).applyMatrix4(mat4);
      const proj = THREE.MathUtils.clamp(
        ((_paintV.z - frameGeo.bbZ) * axisZ + (_paintV.y - frameGeo.bbY) * axisY) / denom,
        0,
        1
      );
      if (proj >= 0.78) {
        tmp.copy(darkHeadCol);
      } else if (proj >= 0.56) {
        const k = (proj - 0.56) / 0.22;
        tmp.lerpColors(midCol, darkHeadCol, k * k * (3 - 2 * k));
      } else if (proj >= 0.36) {
        const k = (proj - 0.36) / 0.2;
        tmp.lerpColors(customCol, midCol, k * k * (3 - 2 * k));
      } else {
        tmp.copy(customCol);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    bufferGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return bufferGeo;
  }

  if (framesetId === 'mountainpeak-everest') {
    // Factory Mountainpeak Everest: matte stealth dark charcoal headtube fading into gunmetal titanium-slate
    const headDarkCol = new THREE.Color('#1b1f26');
    const midSlateCol = new THREE.Color('#343944');
    const rearTitaniumCol = new THREE.Color('#464e5b');

    for (let i = 0; i < pos.count; i++) {
      _paintV.fromBufferAttribute(pos, i).applyMatrix4(mat4);
      const proj = ((_paintV.z - frameGeo.bbZ) * axisZ + (_paintV.y - frameGeo.bbY) * axisY) / denom;
      if (proj >= 0.74) {
        tmp.copy(headDarkCol);
      } else if (proj >= 0.36) {
        const k = (proj - 0.36) / 0.38;
        const smooth = k * k * (3 - 2 * k);
        tmp.lerpColors(midSlateCol, headDarkCol, smooth);
      } else {
        const rearBlend = THREE.MathUtils.clamp(
          (_paintV.z - frameGeo.bbZ) / Math.max(0.1, frameGeo.rearAxleZ - frameGeo.bbZ),
          0,
          1
        );
        tmp.lerpColors(midSlateCol, rearTitaniumCol, rearBlend * 0.85);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    bufferGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return bufferGeo;
  }

  if (framesetId === 'tanke-tk5') {
    // Factory Tanke TK5: glossy black headtube fading smoothly into deep metallic crimson
    const headBlackCol = new THREE.Color('#101217');
    const deepRedCol = new THREE.Color('#8f1616');
    const brightCrimsonCol = new THREE.Color('#dc1c1c');

    for (let i = 0; i < pos.count; i++) {
      _paintV.fromBufferAttribute(pos, i).applyMatrix4(mat4);
      const proj = ((_paintV.z - frameGeo.bbZ) * axisZ + (_paintV.y - frameGeo.bbY) * axisY) / denom;
      if (proj >= 0.74) {
        tmp.copy(headBlackCol);
      } else if (proj >= 0.50) {
        const k = (proj - 0.50) / 0.24;
        const smooth = k * k * (3 - 2 * k);
        tmp.lerpColors(deepRedCol, headBlackCol, smooth);
      } else if (proj >= 0.26) {
        const k = (proj - 0.26) / 0.24;
        const smooth = k * k * (3 - 2 * k);
        tmp.lerpColors(brightCrimsonCol, deepRedCol, smooth);
      } else {
        tmp.copy(brightCrimsonCol);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    bufferGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return bufferGeo;
  }

  // Factory ELVES NANDOR Black -> Metallic Silver -> Pearl White airbrushed fade
  const blackCol = new THREE.Color('#0c0e12');
  const silverCol = new THREE.Color('#9ea5b1');
  const pearlLowCol = new THREE.Color('#e7ecf2');
  const pearlRearCol = new THREE.Color('#f7f9fc');

  for (let i = 0; i < pos.count; i++) {
    _paintV.fromBufferAttribute(pos, i).applyMatrix4(mat4);
    const z = _paintV.z;
    const y = _paintV.y;
    const proj = ((z - frameGeo.bbZ) * axisZ + (y - frameGeo.bbY) * axisY) / denom;

    if (proj >= 0.63) {
      tmp.copy(blackCol);
    } else if (proj >= 0.41) {
      const k = (proj - 0.41) / 0.22;
      const smooth = k * k * (3 - 2 * k);
      tmp.lerpColors(silverCol, blackCol, smooth);
    } else if (proj >= 0.24) {
      const k = (proj - 0.24) / 0.17;
      const smooth = k * k * (3 - 2 * k);
      tmp.lerpColors(pearlLowCol, silverCol, smooth);
    } else {
      const rearBlend = THREE.MathUtils.clamp((z - frameGeo.bbZ) / Math.max(0.1, frameGeo.rearAxleZ - frameGeo.bbZ), 0, 1);
      tmp.lerpColors(pearlLowCol, pearlRearCol, rearBlend * 0.85);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  bufferGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return bufferGeo;
}

function buildDiscRotorGroup(
  rotorMat: THREE.Material,
  boltMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const rotor = new THREE.Group();
  const outerR = 0.08; // 160mm hydraulic disc rotor (0.080m radius)

  const trackGeo = new THREE.RingGeometry(0.058, outerR, 28);
  trackGeo.rotateY(Math.PI / 2);
  const carrierGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.0028, 14);
  carrierGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.0024, 0.034, 0.0095);
  const boltGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0045, 6);
  boltGeo.rotateZ(Math.PI / 2);
  const ventGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 0.0032, 6);
  ventGeo.rotateZ(Math.PI / 2);

  const rotorParts: GeoTransformPart[] = [
    { geo: trackGeo },
    { geo: trackGeo, rotY: Math.PI },
    { geo: carrierGeo },
  ];
  const boltParts: GeoTransformPart[] = [];

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const midR = 0.044;
    rotorParts.push({
      geo: spokeGeo,
      pos: [0, Math.sin(a) * midR, Math.cos(a) * midR],
      rotX: Math.PI / 2 - a + 0.3,
    });
    boltParts.push({
      geo: boltGeo,
      pos: [-0.0018, Math.sin(a) * 0.022, Math.cos(a) * 0.022],
    });
  }

  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.066 : 0.072;
    boltParts.push({
      geo: ventGeo,
      pos: [0, Math.sin(a) * r, Math.cos(a) * r],
    });
  }

  const mergedRotorGeo = mergeTransformedGeometries(rotorParts, true);
  const mergedBoltsGeo = mergeTransformedGeometries(boltParts, true);
  disposables.push(mergedRotorGeo, mergedBoltsGeo);

  rotor.add(new THREE.Mesh(mergedRotorGeo, rotorMat));
  rotor.add(new THREE.Mesh(mergedBoltsGeo, boltMat));
  return rotor;
}

function buildHydraulicCaliper(
  caliperMat: THREE.Material,
  silverMat: THREE.Material,
  accentMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; banjoLocal: THREE.Vector3 } {
  const g = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(0.028, 0.036, 0.048);
  const bridgeGeo = new THREE.BoxGeometry(0.031, 0.015, 0.032);
  const mountFootGeo = new THREE.BoxGeometry(0.016, 0.014, 0.056);
  const pistonGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.031, 10);
  pistonGeo.rotateZ(Math.PI / 2);
  const banjoGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.014, 8);
  const boltGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.016, 6);
  const bleedGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.012, 6);

  const mergedBodyGeo = mergeTransformedGeometries(
    [
      { geo: bodyGeo },
      { geo: bridgeGeo, pos: [0, 0.014, 0] },
      { geo: mountFootGeo, pos: [0.003, -0.018, 0] },
    ],
    true
  );
  const mergedSilverGeo = mergeTransformedGeometries(
    [
      { geo: pistonGeo, pos: [0, -0.001, 0.002] },
      { geo: banjoGeo, pos: [0.008, 0.018, -0.014] },
      { geo: boltGeo, pos: [0.003, -0.014, -0.02] },
      { geo: boltGeo, pos: [0.003, -0.014, 0.02] },
    ],
    true
  );
  disposables.push(mergedBodyGeo, mergedSilverGeo, bleedGeo);

  const bleed = new THREE.Mesh(bleedGeo, accentMat);
  bleed.position.set(-0.006, 0.022, 0.012);
  g.add(new THREE.Mesh(mergedBodyGeo, caliperMat), new THREE.Mesh(mergedSilverGeo, silverMat), bleed);
  return { group: g, banjoLocal: new THREE.Vector3(0.008, 0.022, -0.014) };
}

function buildMtbRimDecalTexture(
  wheelsetId: BikeConfig['mtbWheelset'],
  accentHex: string
): THREE.CanvasTexture {
  const key = `${wheelsetId}|${accentHex}`;
  const cached = rimDecalTexCache.get(key);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 64);

  const label =
    wheelsetId === 'mtb-ffwd-carbon'
      ? 'FFWD'
      : wheelsetId === 'mtb-dt-alloy'
      ? 'DT SWISS XR'
      : wheelsetId === 'mtb-koozer-stealth'
      ? 'KOOZER XM490'
      : 'MAVIC CROSSMAX';

  const textColor =
    wheelsetId === 'mtb-koozer-stealth' ? '#94a3b8' : '#f8fafc';

  for (const cx of [128, 384]) {
    ctx.save();
    ctx.translate(cx, 32);
    ctx.fillStyle = wheelsetId === 'mtb-ffwd-carbon' ? '#ffffff' : accentHex;
    ctx.fillRect(-65, -17, 12, 34);
    ctx.fillStyle = textColor;
    ctx.font =
      wheelsetId === 'mtb-ffwd-carbon'
        ? 'italic 900 31px "Chakra Petch", sans-serif'
        : 'italic 800 17px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, -48, 1);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  rimDecalTexCache.set(key, tex);
  return tex;
}

/**
 * Dedicated MTB Wheel Builder (26er / 27.5er / 29er) enforcing strictly 25mm (0.025m) rim width,
 * 32-hole J-bend stainless spokes, 6-bolt flanged disc hub, and 2.0" crit semi-slick tire.
 */
function createMtbWheel(
  isFront: boolean,
  config: BikeConfig,
  textures: ProceduralTextures,
  disposables: Array<{ dispose: () => void }>,
  isRacerDetail: boolean,
  skipProceduralWheel = false
): THREE.Group {
  const wheelGroup = new THREE.Group();
  if (skipProceduralWheel) {
    return wheelGroup;
  }
  const sizeMeta = getMtbWheelSizeOption(config.mtbWheelSize);
  const outerR = sizeMeta.outerRadiusMeters; // 0.330 / 0.348 / 0.368
  const rimOuterR = sizeMeta.rimOuterRadius; // 0.285 / 0.303 / 0.323
  const rimHalfW = MTB_RIM_WIDTH_METERS * 0.5; // strictly 0.0125m -> total width = 0.025m (25mm)

  const wsMeta = MTB_WHEELSETS.find((w) => w.id === config.mtbWheelset) ?? MTB_WHEELSETS[0];
  const isCarbonDeep = wsMeta.id === 'mtb-ffwd-carbon';
  const isMavic = wsMeta.id === 'mtb-mavic-race';
  const rimDepth = isCarbonDeep ? 0.032 : isMavic ? 0.022 : 0.018;
  const rimInnerR = rimOuterR - rimDepth;

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x151618,
    roughness: 0.86,
    metalness: 0.04,
  });
  const sidewallHex =
    config.tireStyle === 'tan-wall'
      ? 0xc29b61
      : config.tireStyle === 'white-wall'
      ? 0xe7e5e4
      : config.tireStyle === 'red-line'
      ? 0xdc2626
      : config.tireStyle === 'accent-stripe'
      ? new THREE.Color(config.accentColor).getHex()
      : 0x222327;
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: sidewallHex,
    roughness: 0.72,
    metalness: 0.05,
  });
  const rimColor = isCarbonDeep ? 0x1e2024 : wsMeta.id === 'mtb-koozer-stealth' ? 0x15171b : 0x22252b;
  const rimMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: rimColor,
        map: isCarbonDeep ? textures.carbonMap : null,
        roughness: isCarbonDeep ? 0.22 : 0.32,
        metalness: isCarbonDeep ? 0.16 : 0.65,
      })
    : new THREE.MeshPhysicalMaterial({
        color: rimColor,
        map: isCarbonDeep ? textures.carbonMap : null,
        roughness: isCarbonDeep ? 0.22 : 0.32,
        metalness: isCarbonDeep ? 0.16 : 0.65,
        clearcoat: isCarbonDeep ? 0.82 : 0.25,
      });
  const hubShellMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d22,
    roughness: 0.28,
    metalness: 0.84,
  });
  const hubFlangeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor),
    roughness: 0.24,
    metalness: 0.88,
  });
  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0xb8b5b0,
    roughness: 0.26,
    metalness: 0.9,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.2,
    metalness: 0.92,
  });
  disposables.push(tireMat, sidewallMat, rimMat, hubShellMat, hubFlangeMat, spokeMat, silverMat);

  // 1. 2.0" Crit Semi-Slick MTB Tire (tread outer surface matches outerR exactly)
  const tireTubeR = (outerR - rimOuterR + 0.004) * 0.5;
  const tireMajorR = outerR - tireTubeR;
  const tireGeo = new THREE.TorusGeometry(tireMajorR, tireTubeR, isRacerDetail ? 10 : 14, isRacerDetail ? 36 : 48);
  tireGeo.rotateY(Math.PI / 2);
  tireGeo.scale(0.95, 1, 1); // ~43mm 2.0" crit carcass
  disposables.push(tireGeo);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = !isRacerDetail;
  wheelGroup.add(tireMesh);

  if (config.tireStyle !== 'stealth-black') {
    const swGeo = new THREE.RingGeometry(rimOuterR + 0.004, outerR - 0.015, isRacerDetail ? 32 : 42);
    swGeo.rotateY(Math.PI / 2);
    const mergedSw = mergeTransformedGeometries(
      [
        { geo: swGeo, pos: [-0.021, 0, 0] },
        { geo: swGeo, pos: [0.021, 0, 0], rotY: Math.PI },
      ],
      true
    );
    disposables.push(mergedSw);
    wheelGroup.add(new THREE.Mesh(mergedSw, sidewallMat));
  }

  // 2. Exact 25mm-Wide (0.025m) Box-Section / Aero Carbon MTB Rim via LatheGeometry
  const rimProfile = [
    new THREE.Vector2(rimOuterR, -rimHalfW),
    new THREE.Vector2(rimOuterR, rimHalfW),
    new THREE.Vector2(rimInnerR + 0.005, rimHalfW),
    new THREE.Vector2(rimInnerR, rimHalfW * 0.68),
    new THREE.Vector2(rimInnerR, -rimHalfW * 0.68),
    new THREE.Vector2(rimInnerR + 0.005, -rimHalfW),
    new THREE.Vector2(rimOuterR, -rimHalfW),
  ];
  const rimGeo = new THREE.LatheGeometry(rimProfile, isRacerDetail ? 36 : 48);
  rimGeo.rotateZ(Math.PI / 2);
  disposables.push(rimGeo);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = !isRacerDetail;
  wheelGroup.add(rimMesh);

  // Subtle Wheelset Brand Decals along both 25mm rim walls (merged L+R)
  const rimDecalTex = buildMtbRimDecalTexture(wsMeta.id, config.accentColor);
  const decalMat = new THREE.MeshBasicMaterial({
    map: rimDecalTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const decalRingGeo = new THREE.RingGeometry(rimInnerR + 0.003, rimOuterR - 0.003, isRacerDetail ? 32 : 44, 1);
  const posAttr = decalRingGeo.attributes.position;
  const uvAttr = decalRingGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const r = Math.hypot(vx, vy);
    const ang = (Math.atan2(vy, vx) + Math.PI) / (Math.PI * 2);
    const v = THREE.MathUtils.clamp((r - rimInnerR) / Math.max(0.005, rimDepth), 0, 1);
    uvAttr.setXY(i, ang, v);
  }
  uvAttr.needsUpdate = true;
  decalRingGeo.rotateY(Math.PI / 2);
  const mergedDecalGeo = mergeTransformedGeometries(
    [
      { geo: decalRingGeo, pos: [-rimHalfW - 0.0004, 0, 0] },
      { geo: decalRingGeo, pos: [rimHalfW + 0.0004, 0, 0] },
    ],
    true
  );
  disposables.push(decalMat, mergedDecalGeo);
  wheelGroup.add(new THREE.Mesh(mergedDecalGeo, decalMat));

  // 3. 32H 2-Cross Laced Stainless Spokes (Merged into 1 Spoke Mesh + 1 Nipple Mesh)
  const spokeCount = 32;
  const flangeRadius = 0.029;
  const flangeOffset = 0.027;
  const spokeLen = Math.hypot(rimInnerR - flangeRadius, flangeOffset) + 0.004;
  const spokeGeo = new THREE.CylinderGeometry(0.0012, 0.0012, spokeLen, 4);
  const nippleGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.009, 5);

  const pHub = new THREE.Vector3();
  const pRim = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const midPos = new THREE.Vector3();
  const spokeParts: GeoTransformPart[] = [];
  const nippleParts: GeoTransformPart[] = [];

  for (let i = 0; i < spokeCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const crossSign = i % 4 < 2 ? 1 : -1;
    const rimAngle = (i / spokeCount) * Math.PI * 2;
    const hubAngle = rimAngle + crossSign * 0.24;

    pHub.set(side * flangeOffset, Math.sin(hubAngle) * flangeRadius, Math.cos(hubAngle) * flangeRadius);
    pRim.set(side * (rimHalfW * 0.25), Math.sin(rimAngle) * rimInnerR, Math.cos(rimAngle) * rimInnerR);

    dir.subVectors(pRim, pHub);
    const len = dir.length();
    midPos.addVectors(pHub, pRim).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(_upAxis, dir.normalize());

    spokeParts.push({
      geo: spokeGeo,
      pos: [midPos.x, midPos.y, midPos.z],
      quat: q,
      scale: [1, len / spokeLen, 1],
    });
    nippleParts.push({
      geo: nippleGeo,
      pos: [pRim.x, pRim.y, pRim.z],
      quat: q,
    });
  }

  const mergedSpokesGeo = mergeTransformedGeometries(spokeParts, true);
  const mergedNipplesGeo = mergeTransformedGeometries(nippleParts, true);
  disposables.push(mergedSpokesGeo, mergedNipplesGeo);
  wheelGroup.add(new THREE.Mesh(mergedSpokesGeo, spokeMat));
  wheelGroup.add(new THREE.Mesh(mergedNipplesGeo, silverMat));

  // 4. 6-Bolt Boost Disc MTB Hub Shell + Anodized Flanges (Flanges + Carrier merged)
  const hubBodyGeo = new THREE.CylinderGeometry(0.015, 0.015, isFront ? 0.104 : 0.128, 14);
  hubBodyGeo.rotateZ(Math.PI / 2);
  const flangeGeo = new THREE.CylinderGeometry(flangeRadius, flangeRadius, 0.004, 18);
  flangeGeo.rotateZ(Math.PI / 2);
  const discCarrierGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.008, 14);
  discCarrierGeo.rotateZ(Math.PI / 2);
  const mergedFlangesGeo = mergeTransformedGeometries(
    [
      { geo: flangeGeo, pos: [-flangeOffset, 0, 0] },
      { geo: flangeGeo, pos: [flangeOffset, 0, 0] },
      { geo: discCarrierGeo, pos: [-0.042, 0, 0] },
    ],
    true
  );
  disposables.push(hubBodyGeo, mergedFlangesGeo);

  wheelGroup.add(new THREE.Mesh(hubBodyGeo, hubShellMat));
  wheelGroup.add(new THREE.Mesh(mergedFlangesGeo, hubFlangeMat));

  return wheelGroup;
}

function buildMtbCrankArmTextures(
  crankId: BikeConfig['mtbCrankset']
): { armTex: THREE.CanvasTexture } {
  const cached = crankArmTexCache.get(crankId);
  if (cached) return { armTex: cached };

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;

  if (crankId === 'mtb-ixf') {
    ctx.fillStyle = '#15171c';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#e5e7eb';
    ctx.font = 'italic 900 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('iXF', 34, 32);
    ctx.font = 'italic 700 11px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText('JIANKUN', 152, 36);
  } else if (crankId === 'mtb-sram-sx') {
    ctx.fillStyle = '#131418';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic 900 18px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('SRAM', 34, 32);
    ctx.save();
    ctx.beginPath();
    ctx.rect(142, 12, 88, 40);
    ctx.clip();
    ctx.fillStyle = '#d4d4d8';
    ctx.font = 'italic 900 42px "Chakra Petch", sans-serif';
    ctx.fillText('SX', 146, 36);
    ctx.fillStyle = '#131418';
    for (let x = 140; x < 236; x += 6) {
      ctx.fillRect(x, 8, 2.5, 48);
    }
    ctx.restore();
  } else if (crankId === 'mtb-shimano-deore') {
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#313640';
    ctx.fillRect(16, 26, 224, 12);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHIMANO', 124, 32);
  } else if (crankId === 'mtb-shimano-cues') {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, '#464a53');
    g.addColorStop(1, '#262930');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 10px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SHIMANO', 72, 22);
    ctx.font = 'italic 900 20px "Chakra Petch", sans-serif';
    ctx.fillText('CUES', 72, 42);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#64748b');
    g.addColorStop(0.45, '#334155');
    g.addColorStop(1, '#111827');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'italic 900 26px "Chakra Petch", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('SLX', 218, 34);
  }

  const armTex = new THREE.CanvasTexture(c);
  armTex.colorSpace = THREE.SRGBColorSpace;
  armTex.anisotropy = 4;
  crankArmTexCache.set(crankId, armTex);

  return { armTex };
}

function createMtbCrankset(
  config: BikeConfig,
  geo: MtbFrameGeometry,
  chainringTeeth: number,
  disposables: Array<{ dispose: () => void }>,
  isRacerDetail: boolean
): {
  crankGroup: THREE.Group;
  leftPedalGroup: THREE.Group;
  rightPedalGroup: THREE.Group;
} {
  const crankGroup = new THREE.Group();
  const ringR = getChainringRadius(chainringTeeth);
  const crankId = config.mtbCrankset;

  const isCues = crankId === 'mtb-shimano-cues';
  const isSlx = crankId === 'mtb-shimano-slx';
  const isIxf = crankId === 'mtb-ixf';
  const isSram = crankId === 'mtb-sram-sx';

  const armColor = isCues ? 0x4b5059 : isSlx ? 0x3b424d : 0x16181d;
  const armMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: armColor,
        roughness: isSlx ? 0.24 : 0.34,
        metalness: isSlx || isCues ? 0.84 : 0.65,
      })
    : new THREE.MeshPhysicalMaterial({
        color: armColor,
        roughness: isSlx ? 0.24 : 0.34,
        metalness: isSlx || isCues ? 0.84 : 0.65,
        clearcoat: isSlx ? 0.45 : 0.15,
      });
  const ringMat = new THREE.MeshStandardMaterial({
    color: isSlx ? 0x525864 : 0x1b1e24,
    roughness: 0.28,
    metalness: 0.88,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.2,
    metalness: 0.92,
  });
  const pedalMat = new THREE.MeshStandardMaterial({
    color: config.pedalStyle === 'toe-cages' ? 0x2e3138 : 0x16171b,
    roughness: 0.45,
    metalness: 0.58,
  });
  disposables.push(armMat, ringMat, silverMat, pedalMat);

  const bbGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.132, 16);
  bbGeo.rotateZ(Math.PI / 2);
  const ringGeo = buildMachinedSprocketGeometry({
    teeth: chainringTeeth,
    pitchRadius: ringR,
    thickness: 0.0032,
    toothHeight: 0.0054,
    innerRadius: ringR - 0.0145,
    narrowWide: true,
    bevel: !isRacerDetail,
  });

  const ringParts: GeoTransformPart[] = [
    { geo: bbGeo },
    { geo: ringGeo, pos: [geo.chainLineX, 0, 0] },
  ];
  const silverParts: GeoTransformPart[] = [];
  const armExtraParts: GeoTransformPart[] = [];

  const cleanupSpiders: THREE.BufferGeometry[] = [];
  const spiderHubGeo = new THREE.CylinderGeometry(0.023, 0.025, 0.0065, 18);
  spiderHubGeo.rotateZ(Math.PI / 2);
  cleanupSpiders.push(spiderHubGeo);

  if (isSlx) {
    // PAPS PRO 5-spoke CNC swept star spider + SLX charcoal hub collar
    armExtraParts.push({ geo: spiderHubGeo, pos: [geo.chainLineX + 0.003, 0, 0] });
    const spokeLen = ringR - 0.01;
    const spokeGeo = buildTaperedSpiderArmGeometry(
      spokeLen,
      0.017,
      0.009,
      0.0046,
      0.0085,
      !isRacerDetail
    );
    const boltGeo = new THREE.CylinderGeometry(0.0036, 0.0036, 0.007, 8);
    boltGeo.rotateZ(Math.PI / 2);
    cleanupSpiders.push(spokeGeo, boltGeo);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.15;
      silverParts.push({
        geo: spokeGeo,
        pos: [geo.chainLineX + 0.0025, 0, 0],
        rotX: Math.PI / 2 - a,
      });
      const tipAngle = a + Math.atan2(0.0085, spokeLen);
      ringParts.push({
        geo: boltGeo,
        pos: [
          geo.chainLineX + 0.0025,
          Math.sin(tipAngle) * (ringR - 0.011),
          Math.cos(tipAngle) * (ringR - 0.011),
        ],
      });
    }
  } else if (isSram) {
    // SRAM direct-mount 6-spoke swept CNC spider
    ringParts.push({ geo: spiderHubGeo, pos: [geo.chainLineX + 0.003, 0, 0] });
    const spokeLen = ringR - 0.0105;
    const spiderGeo = buildTaperedSpiderArmGeometry(
      spokeLen,
      0.019,
      0.011,
      0.0048,
      0.0065,
      !isRacerDetail
    );
    cleanupSpiders.push(spiderGeo);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ringParts.push({
        geo: spiderGeo,
        pos: [geo.chainLineX + 0.003, 0, 0],
        rotX: Math.PI / 2 - a,
      });
    }
  } else {
    // Asymmetric 96BCD 4-arm sculpted tapered spider (Deore / CUES / iXF)
    const armAngles = [0.35, 1.85, 3.49, 4.99];
    const armLen = ringR - 0.011;
    const spiderArmGeo = buildTaperedSpiderArmGeometry(
      armLen,
      0.025,
      0.0135,
      0.0056,
      0.0035,
      !isRacerDetail
    );
    const boltGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0085, 8);
    boltGeo.rotateZ(Math.PI / 2);
    cleanupSpiders.push(spiderArmGeo, boltGeo);

    const targetArmParts = isIxf ? silverParts : armExtraParts;
    targetArmParts.push({ geo: spiderHubGeo, pos: [geo.chainLineX + 0.0045, 0, 0] });

    for (const a of armAngles) {
      targetArmParts.push({
        geo: spiderArmGeo,
        pos: [geo.chainLineX + 0.0045, 0, 0],
        rotX: Math.PI / 2 - a,
      });
      const boltAngle = a + Math.atan2(0.0035, armLen);
      const targetBoltParts = isIxf ? ringParts : silverParts;
      targetBoltParts.push({
        geo: boltGeo,
        pos: [
          geo.chainLineX + 0.0045,
          Math.sin(boltAngle) * (ringR - 0.012),
          Math.cos(boltAngle) * (ringR - 0.012),
        ],
      });
    }
  }

  const mergedRingGeo = mergeTransformedGeometries(ringParts);
  disposables.push(mergedRingGeo);
  crankGroup.add(new THREE.Mesh(mergedRingGeo, ringMat));

  if (silverParts.length > 0) {
    const mergedSilverGeo = mergeTransformedGeometries(silverParts);
    disposables.push(mergedSilverGeo);
    crankGroup.add(new THREE.Mesh(mergedSilverGeo, silverMat));
  }
  if (armExtraParts.length > 0) {
    const mergedSpiderArmsGeo = mergeTransformedGeometries(armExtraParts);
    disposables.push(mergedSpiderArmsGeo);
    crankGroup.add(new THREE.Mesh(mergedSpiderArmsGeo, armMat));
  }
  bbGeo.dispose();
  ringGeo.dispose();
  for (const g of cleanupSpiders) g.dispose();

  const crankArmGeo = buildSculptedCrankArmGeo(geo.crankLength, 0.036, 0.013, disposables);
  const rightArm = new THREE.Mesh(crankArmGeo, armMat);
  rightArm.position.set(0.076, 0, 0);
  rightArm.castShadow = !isRacerDetail;
  const leftArm = new THREE.Mesh(crankArmGeo, armMat);
  leftArm.rotation.y = Math.PI;
  leftArm.position.set(-0.076, 0, 0);
  leftArm.castShadow = !isRacerDetail;
  crankGroup.add(rightArm, leftArm);

  const { armTex } = buildMtbCrankArmTextures(crankId);
  const decalGeo = new THREE.PlaneGeometry(geo.crankLength * 0.85, 0.025);
  decalGeo.rotateY(Math.PI / 2);
  const decalMat = new THREE.MeshStandardMaterial({
    map: armTex,
    roughness: 0.28,
    metalness: 0.35,
  });
  const mergedDecalGeo = mergeTransformedGeometries(
    [
      { geo: decalGeo, pos: [0.0846, 0, -geo.crankLength * 0.5] },
      { geo: decalGeo, pos: [-0.0846, 0, geo.crankLength * 0.5], rotY: Math.PI },
    ],
    true
  );
  disposables.push(mergedDecalGeo, decalMat);
  crankGroup.add(new THREE.Mesh(mergedDecalGeo, decalMat));

  const strapTexBundle =
    config.pedalStyle === 'velcro-straps' ? buildBandanaStrapTexture(disposables) : null;
  const strapCanvasMat = strapTexBundle
    ? new THREE.MeshStandardMaterial({ map: strapTexBundle.strapTex, roughness: 0.88 })
    : null;
  const reaperPatchMat = strapTexBundle
    ? new THREE.MeshStandardMaterial({ map: strapTexBundle.patchTex, roughness: 0.82 })
    : null;
  const nylonStrapMat = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.86 });
  if (strapCanvasMat) disposables.push(strapCanvasMat);
  if (reaperPatchMat) disposables.push(reaperPatchMat);
  disposables.push(nylonStrapMat);

  const buildPedal = (sideSign: number) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(
      sideSign * geo.pedalStanceX,
      0,
      sideSign > 0 ? -geo.crankLength : geo.crankLength
    );

    const isWide = config.pedalStyle === 'velcro-straps';
    const bodyW = isWide ? 0.094 : 0.086;
    const bodyL = isWide ? 0.094 : 0.086;

    const spindleGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.044, 8);
    spindleGeo.rotateZ(Math.PI / 2);
    const bodyGeo = new THREE.BoxGeometry(bodyW, 0.015, bodyL);
    const pinGeo = new THREE.CylinderGeometry(0.002, 0.002, 0.005, 5);

    const pinAndSpindleParts: GeoTransformPart[] = [
      { geo: spindleGeo, pos: [-sideSign * 0.04, 0, 0] },
    ];
    for (const px of [-0.036, 0, 0.036]) {
      for (const pz of [-0.038, 0.038]) {
        pinAndSpindleParts.push({ geo: pinGeo, pos: [px, 0.0095, pz] });
      }
    }
    const mergedPinsSpindle = mergeTransformedGeometries(pinAndSpindleParts, true);
    disposables.push(bodyGeo, mergedPinsSpindle);

    const body = new THREE.Mesh(bodyGeo, pedalMat);
    body.castShadow = !isRacerDetail;
    pGroup.add(new THREE.Mesh(mergedPinsSpindle, silverMat), body);

    if (config.pedalStyle === 'velcro-straps' && strapCanvasMat && reaperPatchMat) {
      const strapShape = new THREE.Shape();
      strapShape.moveTo(-0.046, 0.002);
      strapShape.bezierCurveTo(-0.048, 0.056, 0.048, 0.056, 0.046, 0.002);
      strapShape.lineTo(0.038, 0.002);
      strapShape.bezierCurveTo(0.039, 0.044, -0.039, 0.044, -0.038, 0.002);
      strapShape.closePath();
      const archGeo = new THREE.ExtrudeGeometry(strapShape, {
        depth: 0.052,
        bevelEnabled: !isRacerDetail,
        bevelThickness: 0.0018,
        bevelSize: 0.0018,
        bevelSegments: 1,
      });
      archGeo.translate(0, 0, -0.026);
      disposables.push(archGeo);
      const archMesh = new THREE.Mesh(archGeo, strapCanvasMat);
      archMesh.position.z = -0.006;
      archMesh.castShadow = !isRacerDetail;
      pGroup.add(archMesh);

      const patchGeo = new THREE.PlaneGeometry(0.028, 0.028);
      patchGeo.rotateY((sideSign > 0 ? 1 : -1) * (Math.PI / 2));
      disposables.push(patchGeo);
      const patch = new THREE.Mesh(patchGeo, reaperPatchMat);
      patch.position.set(sideSign * 0.0475, 0.028, -0.006);
      pGroup.add(patch);
    } else if (config.pedalStyle === 'toe-cages') {
      const cageGeos: GeoTransformPart[] = [];
      for (const railX of [-0.03, 0.03]) {
        const cageCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(railX, 0.004, -0.036),
          new THREE.Vector3(railX * 0.92, 0.018, -0.09),
          new THREE.Vector3(railX * 0.78, 0.048, -0.084),
          new THREE.Vector3(railX * 0.85, 0.048, -0.02),
          new THREE.Vector3(railX, 0.014, 0.008),
        ]);
        cageGeos.push({ geo: new THREE.TubeGeometry(cageCurve, 12, 0.005, 6, false) });
      }
      const mergedCageGeo = mergeTransformedGeometries(cageGeos, true);
      disposables.push(mergedCageGeo);
      pGroup.add(new THREE.Mesh(mergedCageGeo, pedalMat));

      const strapShape = new THREE.Shape();
      strapShape.moveTo(-0.042, 0.002);
      strapShape.bezierCurveTo(-0.044, 0.055, 0.044, 0.055, 0.042, 0.002);
      strapShape.lineTo(0.036, 0.002);
      strapShape.bezierCurveTo(0.038, 0.047, -0.038, 0.047, -0.036, 0.002);
      strapShape.closePath();
      const sGeo = new THREE.ExtrudeGeometry(strapShape, { depth: 0.012, bevelEnabled: false });
      sGeo.translate(0, 0, -0.006);
      const mergedStrapsGeo = mergeTransformedGeometries(
        [
          { geo: sGeo, pos: [0, 0, -0.026] },
          { geo: sGeo, pos: [0, 0, -0.006] },
        ],
        true
      );
      disposables.push(mergedStrapsGeo);
      pGroup.add(new THREE.Mesh(mergedStrapsGeo, nylonStrapMat));
    }
    return pGroup;
  };

  const rightPedalGroup = buildPedal(1);
  const leftPedalGroup = buildPedal(-1);
  crankGroup.add(rightPedalGroup, leftPedalGroup);
  return { crankGroup, leftPedalGroup, rightPedalGroup };
}

function buildMtbCassette(
  chainLineX: number,
  cogMatDark: THREE.Material,
  cogMatSteel: THREE.Material,
  lockringMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
  isRacerDetail = false
): THREE.Group {
  const cassette = new THREE.Group();
  const darkParts: GeoTransformPart[] = [];
  const steelParts: GeoTransformPart[] = [];
  const plateGeos: THREE.BufferGeometry[] = [];

  for (let i = 0; i < MTB_CASSETTE_SPROCKETS.length; i++) {
    const teeth = MTB_CASSETTE_SPROCKETS[i];
    const r = getCogRadius(teeth);
    const xPos = chainLineX + (i - 4) * 0.0042;
    const targetParts = i <= 1 ? darkParts : steelParts;

    const cogGeo = buildMachinedSprocketGeometry({
      teeth,
      pitchRadius: r,
      thickness: 0.0022,
      toothHeight: 0.0048,
      innerRadius: Math.min(0.0155, r - 0.0055),
      cutouts:
        !isRacerDetail && teeth >= 18
          ? {
              count: teeth >= 28 ? 6 : 5,
              innerRadius: 0.0195,
              outerRadius: r - 0.0055,
              arcFill: 0.56,
              angleOffset: i * 0.25,
            }
          : undefined,
      bevel: !isRacerDetail,
    });
    plateGeos.push(cogGeo);
    targetParts.push({ geo: cogGeo, pos: [xPos, 0, 0] });
  }

  const mergedDarkGeo = mergeTransformedGeometries(darkParts);
  const mergedSteelGeo = mergeTransformedGeometries(steelParts);
  for (const g of plateGeos) g.dispose();

  const lockGeo = new THREE.CylinderGeometry(0.0155, 0.0155, 0.0055, 16);
  lockGeo.rotateZ(Math.PI / 2);
  disposables.push(mergedDarkGeo, mergedSteelGeo, lockGeo);

  const lockMesh = new THREE.Mesh(lockGeo, lockringMat);
  lockMesh.position.x = chainLineX + 5 * 0.0042;
  cassette.add(
    new THREE.Mesh(mergedDarkGeo, cogMatDark),
    new THREE.Mesh(mergedSteelGeo, cogMatSteel),
    lockMesh
  );

  return cassette;
}

function buildXtPulley(
  teeth: number,
  radius: number,
  mat: THREE.Material,
  boltMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  const pulleyGeo = buildMachinedSprocketGeometry({
    teeth,
    pitchRadius: Math.max(0.012, radius - 0.0012),
    thickness: 0.0036,
    toothHeight: 0.0042,
    innerRadius: 0.0044,
    bevel: false,
  });
  const boltGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0085, 10);
  boltGeo.rotateZ(Math.PI / 2);
  disposables.push(pulleyGeo, boltGeo);

  g.add(new THREE.Mesh(pulleyGeo, mat));
  g.add(new THREE.Mesh(boltGeo, boltMat));
  return g;
}

function getXtBadgeTexture(): THREE.CanvasTexture {
  if (cachedXtBadgeTex) return cachedXtBadgeTex;
  const xtPlateC = document.createElement('canvas');
  xtPlateC.width = 128;
  xtPlateC.height = 64;
  const xctx = xtPlateC.getContext('2d')!;
  xctx.fillStyle = '#14171c';
  xctx.fillRect(0, 0, 128, 64);
  xctx.fillStyle = '#cbd5e1';
  xctx.font = '700 13px "Chakra Petch", sans-serif';
  xctx.fillText('DEORE', 18, 24);
  xctx.fillStyle = '#f8fafc';
  xctx.font = 'italic 900 26px "Chakra Petch", sans-serif';
  xctx.fillText('XT', 18, 52);
  const xtTex = new THREE.CanvasTexture(xtPlateC);
  xtTex.colorSpace = THREE.SRGBColorSpace;
  cachedXtBadgeTex = xtTex;
  return xtTex;
}

function buildXtDerailleurAssembly(
  geo: MtbFrameGeometry,
  disposables: Array<{ dispose: () => void }>
): {
  root: THREE.Group;
  parallelogramGroup: THREE.Group;
  cageGroup: THREE.Group;
  guidePulley: THREE.Group;
  tensionPulley: THREE.Group;
  linkMesh: THREE.Mesh;
  bKnucklePos: THREE.Vector3;
  cableStopLocal: THREE.Vector3;
} {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: 0.3, metalness: 0.72 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.22, metalness: 0.9 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x20232a, roughness: 0.36, metalness: 0.58 });
  disposables.push(bodyMat, silverMat, cageMat);

  const bKnuckleGeo = new THREE.BoxGeometry(0.012, 0.032, 0.024);
  const bBoltGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.014, 8);
  bBoltGeo.rotateZ(Math.PI / 2);
  const barrelAdjGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.016, 8);
  barrelAdjGeo.rotateX(Math.PI / 2);

  const bKnucklePos = new THREE.Vector3(0.072, geo.axleY - 0.022, geo.rearAxleZ + 0.012);
  const barrelPos = bKnucklePos.clone().add(new THREE.Vector3(0.006, 0.012, 0.014));
  const mergedKnuckleSilverGeo = mergeTransformedGeometries(
    [
      { geo: bBoltGeo, pos: [bKnucklePos.x, bKnucklePos.y, bKnucklePos.z] },
      { geo: barrelAdjGeo, pos: [barrelPos.x, barrelPos.y, barrelPos.z] },
    ],
    true
  );
  disposables.push(bKnuckleGeo, mergedKnuckleSilverGeo);

  const bKnuckle = new THREE.Mesh(bKnuckleGeo, bodyMat);
  bKnuckle.position.copy(bKnucklePos);
  root.add(bKnuckle, new THREE.Mesh(mergedKnuckleSilverGeo, silverMat));

  const linkGeo = new THREE.CylinderGeometry(0.006, 0.007, 1, 8);
  disposables.push(linkGeo);
  const linkMesh = new THREE.Mesh(linkGeo, silverMat);
  root.add(linkMesh);

  const parallelogramGroup = new THREE.Group();
  root.add(parallelogramGroup);

  const clutchGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.018, 10);
  clutchGeo.rotateZ(Math.PI / 2);
  const xtTex = getXtBadgeTexture();
  const xtPlateMat = new THREE.MeshStandardMaterial({ map: xtTex, roughness: 0.28, metalness: 0.5 });
  const xtBadgeGeo = new THREE.BoxGeometry(0.014, 0.026, 0.044);
  disposables.push(clutchGeo, xtPlateMat, xtBadgeGeo);

  const clutch = new THREE.Mesh(clutchGeo, bodyMat);
  clutch.position.set(0.006, 0.014, 0.006);
  const xtBadge = new THREE.Mesh(xtBadgeGeo, xtPlateMat);
  xtBadge.position.set(0.013, 0.022, 0.012);
  parallelogramGroup.add(clutch, xtBadge);

  const cageGroup = new THREE.Group();
  parallelogramGroup.add(cageGroup);

  const cagePlateGeo = new THREE.BoxGeometry(0.003, 0.106, 0.022);
  const mergedPlatesGeo = mergeTransformedGeometries(
    [
      { geo: cagePlateGeo, pos: [0.009, -0.043, 0] },
      { geo: cagePlateGeo, pos: [-0.009, -0.043, 0] },
    ],
    true
  );
  disposables.push(mergedPlatesGeo);
  cageGroup.add(new THREE.Mesh(mergedPlatesGeo, cageMat));

  const guidePulley = buildXtPulley(11, 0.021, bodyMat, silverMat, disposables);
  const tensionPulley = buildXtPulley(11, 0.021, bodyMat, silverMat, disposables);
  tensionPulley.position.set(0, -0.086, 0);
  cageGroup.add(guidePulley, tensionPulley);

  return {
    root,
    parallelogramGroup,
    cageGroup,
    guidePulley,
    tensionPulley,
    linkMesh,
    bKnucklePos,
    cableStopLocal: barrelPos.clone().add(new THREE.Vector3(0, 0, 0.008)),
  };
}

export function buildMtbBike(
  config: BikeConfig,
  textures: ProceduralTextures,
  buildOptions?: MtbBuildOptions
): BuiltTrackBike {
  const isRacerDetail = buildOptions?.detailLevel === 'racer';
  const disposables: Array<{ dispose: () => void }> = [];
  const cancelCockpitListeners: Array<() => void> = [];
  let disposedFlag = false;

  const geo = getMtbFrameGeometry(config.mtbFrameset, config.mtbWheelSize);

  const root = new THREE.Group();
  const rootMtbFit = config.fitment;
  root.position.y = rootMtbFit.groundOffset ?? 0;

  const rearAxleCenterLocal = new THREE.Vector3(
    rootMtbFit.rearWheelX ?? 0,
    geo.axleY + (rootMtbFit.rearWheelY ?? 0),
    geo.rearAxleZ + (rootMtbFit.rearWheelZ ?? 0)
  );

  const standPivotGroup = new THREE.Group();
  standPivotGroup.position.copy(rearAxleCenterLocal);
  standPivotGroup.rotation.x = THREE.MathUtils.degToRad(rootMtbFit.standPitch ?? 0);
  root.add(standPivotGroup);

  const standCounterGroup = new THREE.Group();
  standCounterGroup.position.copy(rearAxleCenterLocal).negate();
  standPivotGroup.add(standCounterGroup);

  const framePivot = new THREE.Group();
  standCounterGroup.add(framePivot);
  const frontTeeth = config.mtbChainringTeeth;
  const frontR = getChainringRadius(frontTeeth);

  const customHex = config.frameColor;
  const isMatteMountainpeak = !config.mtbCustomPaint && config.mtbFrameset === 'mountainpeak-everest';
  const frameMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: isMatteMountainpeak ? 0.44 : 0.18,
        metalness: isMatteMountainpeak ? 0.32 : 0.22,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: isMatteMountainpeak ? 0.42 : 0.14,
        metalness: isMatteMountainpeak ? 0.34 : 0.2,
        clearcoat: isMatteMountainpeak ? 0.25 : 0.94,
        clearcoatRoughness: isMatteMountainpeak ? 0.38 : 0.08,
      });
  const customBarFrameMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(config.mtbCustomPaint ? customHex : isMatteMountainpeak ? '#272c36' : '#14171d'),
        roughness: isMatteMountainpeak ? 0.44 : 0.18,
        metalness: isMatteMountainpeak ? 0.32 : 0.22,
      })
    : new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(config.mtbCustomPaint ? customHex : isMatteMountainpeak ? '#272c36' : '#14171d'),
        roughness: isMatteMountainpeak ? 0.42 : 0.14,
        metalness: isMatteMountainpeak ? 0.34 : 0.2,
        clearcoat: isMatteMountainpeak ? 0.25 : 0.92,
      });
  disposables.push(frameMat, customBarFrameMat);

  const carbonMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: 0x181a1f,
        map: textures.carbonMap,
        roughness: 0.28,
        metalness: 0.2,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0x181a1f,
        map: textures.carbonMap,
        roughness: 0.28,
        metalness: 0.2,
        clearcoat: 0.65,
      });
  const glossForkMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: 0x101216,
        map: textures.carbonMap,
        roughness: 0.18,
        metalness: 0.22,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0x101216,
        map: textures.carbonMap,
        roughness: 0.12,
        metalness: 0.18,
        clearcoat: 0.96,
        clearcoatRoughness: 0.06,
      });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor),
    roughness: 0.26,
    metalness: 0.78,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    roughness: 0.18,
    metalness: 0.92,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x24262b,
    roughness: 0.36,
    metalness: 0.78,
  });
  const cableMat = isRacerDetail
    ? new THREE.MeshStandardMaterial({
        color: 0x0b0c0e,
        roughness: 0.34,
        metalness: 0.1,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0x0b0c0e,
        roughness: 0.34,
        metalness: 0.1,
        clearcoat: 0.45,
      });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x141518,
    roughness: 0.88,
    metalness: 0.04,
  });
  const chainOuterHex = config.chainColor || '#d4d4d8';
  const isDarkChain = chainOuterHex.toLowerCase() === '#1f2328';
  const chainOuterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(chainOuterHex),
    roughness: isDarkChain ? 0.38 : 0.22,
    metalness: isDarkChain ? 0.72 : 0.92,
  });
  const isOliveChain = config.chainStyle === 'olive';
  const chainInnerMat = new THREE.MeshStandardMaterial({
    color: isOliveChain ? 0x4d5d33 : 0x27272a,
    roughness: isOliveChain ? 0.48 : 0.34,
    metalness: isOliveChain ? 0.62 : 0.84,
  });
  disposables.push(
    carbonMat,
    glossForkMat,
    accentMat,
    silverMat,
    darkMetalMat,
    cableMat,
    gripMat,
    chainOuterMat,
    chainInnerMat
  );

  // -------------------------------------------------------------------------
  // ELVES NANDOR Carbon Monocoque XC Criterium Hardtail Frame
  // -------------------------------------------------------------------------
  const bb = new THREE.Vector3(0, geo.bbY, geo.bbZ);
  const seatCluster = new THREE.Vector3(0, geo.seatClusterY, geo.seatClusterZ);
  const stayJoinCenter = new THREE.Vector3(0, geo.seatStayJoinY, geo.seatStayJoinZ);
  const saddleClamp = new THREE.Vector3(0, geo.seatClampY, geo.seatClampZ);
  const headTop = new THREE.Vector3(0, geo.headTopY, geo.headTopZ);
  const headBot = new THREE.Vector3(0, geo.headBotY, geo.headBotZ);
  const rearDropL = new THREE.Vector3(-0.068, geo.axleY, geo.rearAxleZ);
  const rearDropR = new THREE.Vector3(0.068, geo.axleY, geo.rearAxleZ);
  const bbL = new THREE.Vector3(-0.041, geo.bbY, geo.bbZ);
  const bbR = new THREE.Vector3(0.041, geo.bbY, geo.bbZ);

  const frameGroup = new THREE.Group();
  frameGroup.userData = { studioKind: 'part', studioPart: 'frame' };
  const mtbFit = config.fitment;
  let activeMtbFit: FitmentConfig = { ...mtbFit };
  frameGroup.position.set(mtbFit.frameX, mtbFit.frameY, mtbFit.frameZ);
  framePivot.add(frameGroup);

  const isGlbNandor = config.mtbFrameset === 'elves-nandor';
  const procFrameGroup = new THREE.Group();
  frameGroup.add(procFrameGroup);

  const addPaintedFrameMesh = (mesh: THREE.Mesh) => {
    if (isGlbNandor) {
      mesh.geometry.dispose();
      return;
    }
    paintMtbFrameGeometry(mesh, geo, config.mtbFrameset, config.mtbCustomPaint, customHex);
    mesh.material = frameMat;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    disposables.push(mesh.geometry);
    procFrameGroup.add(mesh);
  };

  // 1. Tapered 1.125" -> 1.5" Headtube + Upper/Lower Integrated Headset Rings
  addPaintedFrameMesh(createTaperedTubeBetween(headBot, headTop, 0.0305, 0.025, 16, 1.0, 1.14));
  const headCapGeo = new THREE.CylinderGeometry(0.0245, 0.0255, 0.009, 16);
  const headLowerCupGeo = new THREE.CylinderGeometry(0.031, 0.0295, 0.008, 16);
  disposables.push(headCapGeo, headLowerCupGeo);
  const headDir = headTop.clone().sub(headBot).normalize();
  const headQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), headDir);
  const upperRing = new THREE.Mesh(headCapGeo, darkMetalMat);
  upperRing.position.copy(headTop).addScaledVector(headDir, 0.003);
  upperRing.quaternion.copy(headQuat);
  const lowerRing = new THREE.Mesh(headLowerCupGeo, darkMetalMat);
  lowerRing.position.copy(headBot).addScaledVector(headDir, -0.003);
  lowerRing.quaternion.copy(headQuat);
  procFrameGroup.add(upperRing, lowerRing);

  // Per-Frameset Head-Junction Gusset Architecture
  const headMidZ = (headTop.z + headBot.z) * 0.5;
  const headMidY = (headTop.y + headBot.y) * 0.5;
  if (geo.hasHeadGussetWeb) {
    // Tanke TK5: open slotted triangular headtube gusset web connecting top tube & downtube
    const tkGusset = new THREE.Shape();
    tkGusset.moveTo(headTop.z + 0.004, headTop.y - 0.010);
    tkGusset.lineTo(headTop.z + 0.132, headTop.y - 0.056);
    tkGusset.lineTo(headBot.z + 0.118, headBot.y - 0.052);
    tkGusset.lineTo(headBot.z + 0.006, headBot.y + 0.008);
    tkGusset.closePath();

    const slotHole = new THREE.Path();
    slotHole.moveTo(headTop.z + 0.026, headTop.y - 0.026);
    slotHole.lineTo(headTop.z + 0.104, headTop.y - 0.056);
    slotHole.lineTo(headBot.z + 0.092, headBot.y - 0.036);
    slotHole.lineTo(headBot.z + 0.026, headBot.y + 0.006);
    slotHole.closePath();
    tkGusset.holes.push(slotHole);

    const tkGeo = new THREE.ExtrudeGeometry(tkGusset, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.0028,
      bevelSize: 0.0028,
      bevelSegments: 2,
    });
    tkGeo.translate(0, 0, -0.007);
    tkGeo.rotateY(-Math.PI / 2);
    addPaintedFrameMesh(new THREE.Mesh(tkGeo));
  } else if (geo.hasHydroformedHeadBox) {
    // Mountainpeak Everest: sleek tapered hydroformed throat gusset tucked cleanly between top & down tubes
    const mpBox = new THREE.Shape();
    mpBox.moveTo(headTop.z + 0.004, headTop.y - 0.012);
    mpBox.lineTo(headTop.z + 0.068, headTop.y - 0.020);
    mpBox.quadraticCurveTo(headMidZ + 0.024, headMidY - 0.006, headBot.z + 0.076, headBot.y - 0.034);
    mpBox.lineTo(headBot.z + 0.004, headBot.y + 0.008);
    mpBox.closePath();
    const mpGeo = new THREE.ExtrudeGeometry(mpBox, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.0035,
      bevelSegments: 2,
    });
    mpGeo.translate(0, 0, -0.011);
    mpGeo.rotateY(-Math.PI / 2);
    addPaintedFrameMesh(new THREE.Mesh(mpGeo));
  } else {
    // ELVES Nandor: sculpted monocoque concave carbon fillet behind headtube
    const noseShape = new THREE.Shape();
    noseShape.moveTo(headTop.z + 0.004, headTop.y - 0.008);
    noseShape.lineTo(headTop.z + 0.078, headTop.y - 0.025);
    noseShape.quadraticCurveTo(headMidZ + 0.024, headMidY - 0.002, headBot.z + 0.088, headBot.y - 0.052);
    noseShape.lineTo(headBot.z + 0.004, headBot.y + 0.008);
    noseShape.closePath();
    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.0045,
      bevelSize: 0.0045,
      bevelSegments: 2,
    });
    noseGeo.translate(0, 0, -0.011);
    noseGeo.rotateY(-Math.PI / 2);
    addPaintedFrameMesh(new THREE.Mesh(noseGeo));
  }

  // 2. Top Tube (arched carbon on ELVES, crisp straight hydroformed on Mountainpeak, aggressive sloping on Tanke TK5)
  const midTT = seatCluster
    .clone()
    .lerp(headTop, 0.54)
    .add(new THREE.Vector3(0, geo.topTubeArchY, 0));
  const ttCurve = new THREE.CatmullRomCurve3([seatCluster.clone(), midTT, headTop.clone()]);
  const ttGeo = createVariableCurvedTube(
    ttCurve,
    22,
    12,
    geo.hasHydroformedHeadBox ? 0.0165 : 0.0175,
    geo.hasHydroformedHeadBox ? 0.0245 : 0.0235,
    geo.hasHydroformedHeadBox ? 1.18 : 1.24,
    geo.hasHydroformedHeadBox ? 0.84 : 0.78,
    0.24
  );
  addPaintedFrameMesh(new THREE.Mesh(ttGeo));

  // 3. Seat-Cluster Junction (ELVES concave aero web vs Mountainpeak/Tanke dropped-stay gusset brace)
  if (!geo.droppedSeatstays) {
    const gussetShape = new THREE.Shape();
    gussetShape.moveTo(seatCluster.z - 0.068, seatCluster.y + 0.016);
    gussetShape.lineTo(seatCluster.z + 0.006, seatCluster.y + 0.012);
    gussetShape.lineTo(seatCluster.z - 0.019, seatCluster.y - 0.064);
    gussetShape.quadraticCurveTo(seatCluster.z - 0.032, seatCluster.y - 0.014, seatCluster.z - 0.068, seatCluster.y + 0.016);
    gussetShape.closePath();
    const gGeo = new THREE.ExtrudeGeometry(gussetShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    gGeo.translate(0, 0, -0.011);
    gGeo.rotateY(-Math.PI / 2);
    addPaintedFrameMesh(new THREE.Mesh(gGeo));
  } else {
    // Clean dropped-seatstay brace & top-tube weld fillet
    const stayBrace = createTaperedTubeBetween(
      new THREE.Vector3(-0.018, stayJoinCenter.y - 0.004, stayJoinCenter.z + 0.012),
      new THREE.Vector3(0.018, stayJoinCenter.y - 0.004, stayJoinCenter.z + 0.012),
      0.008,
      0.008,
      10
    );
    addPaintedFrameMesh(stayBrace);
  }

  // 4. Angular Box-Oval Hydroformed Downtube + BB92 Press-Fit Shell
  const dtEntry = bb.clone().lerp(headBot, 0.03);
  const dtHeadJoin = headBot.clone().add(new THREE.Vector3(0, 0.014, 0.004));
  const dtMid = dtEntry.clone().lerp(dtHeadJoin, 0.5).add(new THREE.Vector3(0, -0.006, 0.004));
  const dtCurve = new THREE.CatmullRomCurve3([dtEntry, dtMid, dtHeadJoin]);
  const dtGeo = createVariableCurvedTube(
    dtCurve,
    20,
    10,
    geo.hasHydroformedHeadBox ? 0.027 : 0.025,
    geo.hasHydroformedHeadBox ? 0.0335 : 0.0315,
    geo.hasHydroformedHeadBox ? 1.1 : 1.04,
    geo.hasHydroformedHeadBox ? 1.28 : 1.32,
    0.12
  );
  addPaintedFrameMesh(new THREE.Mesh(dtGeo));

  // Wide BB92 Shell + Dark Bearing Cups + Bore Ring
  const bbShellGeo = new THREE.CylinderGeometry(0.0285, 0.0285, 0.090, 18);
  bbShellGeo.rotateZ(Math.PI / 2);
  bbShellGeo.translate(bb.x, bb.y, bb.z);
  addPaintedFrameMesh(new THREE.Mesh(bbShellGeo));

  const bbCupGeo = new THREE.CylinderGeometry(0.0225, 0.0225, 0.094, 16);
  bbCupGeo.rotateZ(Math.PI / 2);
  const bbBoreGeo = new THREE.CylinderGeometry(0.0135, 0.0135, 0.096, 14);
  bbBoreGeo.rotateZ(Math.PI / 2);
  disposables.push(bbCupGeo, bbBoreGeo);
  const bbCupMesh = new THREE.Mesh(bbCupGeo, darkMetalMat);
  bbCupMesh.position.copy(bb);
  const bbBoreMesh = new THREE.Mesh(bbBoreGeo, gripMat);
  bbBoreMesh.position.copy(bb);
  procFrameGroup.add(bbCupMesh, bbBoreMesh);

  // 5. Tapered Carbon Seat Tube + Twin Bottle-Cage Bolts + FD Guide Block + Seatclamp Collar
  const seatTopStub =
    config.mtbFrameset === 'elves-nandor'
      ? new THREE.Vector3(0, geo.axleY + 0.3435, 0.1128)
      : seatCluster.clone().lerp(saddleClamp, 0.075);
  addPaintedFrameMesh(createTaperedTubeBetween(bb, seatTopStub, 0.0205, 0.018, 16, 1.04, 1.06));

  // Twin Silver Bottle-Cage Bolts + Black Direct-Mount FD Block on Front Face of Seat Tube
  const cageBoltGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.008, 8);
  cageBoltGeo.rotateX(Math.PI / 2);
  const fdMountGeo = new THREE.BoxGeometry(0.016, 0.022, 0.014);
  disposables.push(cageBoltGeo, fdMountGeo);
  const stDir = seatTopStub.clone().sub(bb).normalize();
  const stFrontNormal = new THREE.Vector3(0, stDir.z, -stDir.y).normalize();
  for (const t of [0.34, 0.50]) {
    const bolt = new THREE.Mesh(cageBoltGeo, silverMat);
    bolt.position.copy(bb).lerp(seatTopStub, t).addScaledVector(stFrontNormal, 0.0195);
    bolt.rotation.x = 0.25;
    procFrameGroup.add(bolt);
  }
  const fdBlock = new THREE.Mesh(fdMountGeo, darkMetalMat);
  fdBlock.position.copy(bb).lerp(seatTopStub, 0.23).addScaledVector(stFrontNormal, 0.021);
  fdBlock.rotation.x = 0.22;
  procFrameGroup.add(fdBlock);

  // Internal Routing Entry Port Grommets on Upper Downtube sides
  const portLeft = bb.clone().lerp(headBot, 0.80).add(new THREE.Vector3(-0.027, 0.010, 0));
  const portRight = bb.clone().lerp(headBot, 0.80).add(new THREE.Vector3(0.027, 0.010, 0));
  const grommetGeo = new THREE.BoxGeometry(0.008, 0.014, 0.026);
  disposables.push(grommetGeo);
  for (const pt of [portLeft, portRight]) {
    const g = new THREE.Mesh(grommetGeo, gripMat);
    g.position.copy(pt);
    g.rotation.x = -0.75;
    procFrameGroup.add(g);
  }

  // 6. Boxy Hydroformed Chainstays + Bowed Flattened Carbon Seatstays
  for (const [sideSign, drop, bbSide] of [
    [-1, rearDropL, bbL],
    [1, rearDropR, bbR],
  ] as const) {
    const csCurve = new THREE.CatmullRomCurve3([
      bbSide.clone().add(new THREE.Vector3(0, -0.003, 0.008)),
      new THREE.Vector3(sideSign * 0.062, geo.bbY + 0.008, (geo.bbZ + geo.rearAxleZ) * 0.44),
      drop.clone().add(new THREE.Vector3(-sideSign * 0.002, -0.002, -0.022)),
    ]);
    const csGeo = createVariableCurvedTube(csCurve, 16, 8, 0.0165, 0.0115, 0.86, 1.14, 0);
    addPaintedFrameMesh(new THREE.Mesh(csGeo));

    const stayTarget = new THREE.Vector3(
      sideSign * 0.0155,
      stayJoinCenter.y,
      stayJoinCenter.z + 0.007
    );
    const ssMid = drop
      .clone()
      .lerp(stayTarget, 0.54)
      .add(new THREE.Vector3(sideSign * 0.018, 0.021, -0.011));
    const ssCurve = new THREE.CatmullRomCurve3([
      drop.clone().add(new THREE.Vector3(-sideSign * 0.002, 0.012, -0.014)),
      ssMid,
      stayTarget,
    ]);
    const ssGeo = createVariableCurvedTube(ssCurve, 14, 8, 0.0082, 0.0095, 1.28, 0.72, 0);
    addPaintedFrameMesh(new THREE.Mesh(ssGeo));
  }

  // 7. Sculpted Carbon Thru-Axle Dropouts + Black CNC Derailleur Hanger + Rear Thru-Axle
  const dropWingShape = new THREE.Shape();
  dropWingShape.moveTo(geo.rearAxleZ - 0.036, geo.axleY - 0.015);
  dropWingShape.lineTo(geo.rearAxleZ + 0.014, geo.axleY - 0.014);
  dropWingShape.quadraticCurveTo(geo.rearAxleZ + 0.024, geo.axleY, geo.rearAxleZ + 0.012, geo.axleY + 0.016);
  dropWingShape.lineTo(geo.rearAxleZ - 0.024, geo.axleY + 0.025);
  dropWingShape.closePath();

  for (const drop of [rearDropL, rearDropR]) {
    const dropWingGeo = new THREE.ExtrudeGeometry(dropWingShape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.0022,
      bevelSize: 0.0022,
      bevelSegments: 2,
    });
    dropWingGeo.translate(0, 0, -0.0055);
    dropWingGeo.rotateY(-Math.PI / 2);
    dropWingGeo.translate(drop.x, 0, 0);
    addPaintedFrameMesh(new THREE.Mesh(dropWingGeo));
  }

  // Rear 12x142mm Thru-Axle Caps + Black CNC Derailleur Hanger on Drive Side (+X)
  const rearAxleCapGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 12);
  rearAxleCapGeo.rotateZ(Math.PI / 2);
  const hangerGeo = new THREE.BoxGeometry(0.005, 0.028, 0.018);
  disposables.push(rearAxleCapGeo, hangerGeo);
  for (const drop of [rearDropL, rearDropR]) {
    const cap = new THREE.Mesh(rearAxleCapGeo, darkMetalMat);
    cap.position.copy(drop);
    procFrameGroup.add(cap);
  }
  const hanger = new THREE.Mesh(hangerGeo, darkMetalMat);
  hanger.position.set(rearDropR.x - 0.006, geo.axleY - 0.018, geo.rearAxleZ + 0.009);
  hanger.rotation.x = 0.25;
  procFrameGroup.add(hanger);

  // Rear Chainstay Cable Exit Port
  const csExitGeo = new THREE.BoxGeometry(0.006, 0.007, 0.018);
  disposables.push(csExitGeo);
  const csExit = new THREE.Mesh(csExitGeo, gripMat);
  csExit.position.set(0.064, geo.axleY - 0.004, geo.rearAxleZ - 0.072);
  procFrameGroup.add(csExit);

  // Left Chainstay Post-Mount Hydraulic Disc Caliper Bracket + Caliper (inside triangle)
  const rearCaliperPos = new THREE.Vector3(-0.046, geo.axleY + 0.048, geo.rearAxleZ - 0.062);
  const rearBrakeTab = createTaperedTubeBetween(
    new THREE.Vector3(-0.058, geo.axleY + 0.018, geo.rearAxleZ - 0.078),
    rearCaliperPos.clone().add(new THREE.Vector3(0, -0.015, 0)),
    0.007,
    0.009,
    8
  );
  addPaintedFrameMesh(rearBrakeTab);

  const rearCaliperBuilt = buildHydraulicCaliper(darkMetalMat, silverMat, accentMat, disposables);
  rearCaliperBuilt.group.position.copy(rearCaliperPos);
  rearCaliperBuilt.group.rotation.x = 0.62;
  framePivot.add(rearCaliperBuilt.group);
  const rearBanjoWorld = rearCaliperBuilt.banjoLocal
    .clone()
    .applyEuler(rearCaliperBuilt.group.rotation)
    .add(rearCaliperPos);

  // Authentic Per-Frameset MTB Brand Decals
  if (config.mtbFrameset === 'mountainpeak-everest') {
    procFrameGroup.add(
      createTubeDecalSleeve(
        bb,
        headBot,
        0.0275,
        0.0335,
        1.1,
        1.28,
        {
          text: 'MOUNTAINPEAK',
          italic: true,
          fontScale: 0.62,
          textColor: '#e2e8f0',
          strokeColor: '#09090b',
          spanStart: 0.2,
          spanEnd: 0.86,
        },
        disposables
      ),
      createTubeDecalSleeve(
        seatCluster,
        headTop,
        0.0175,
        0.0235,
        1.18,
        0.84,
        {
          text: 'EVEREST',
          subText: config.mtbWheelSize.toUpperCase(),
          italic: true,
          fontScale: 0.44,
          textColor: '#f8fafc',
          accentColor: '#94a3b8',
          strokeColor: '#09090b',
          spanStart: 0.42,
          spanEnd: 0.86,
        },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropR,
        bbR,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'EVEREST', italic: true, fontScale: 0.4, textColor: '#cbd5e1', spanStart: 0.2, spanEnd: 0.78 },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropL,
        bbL,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'EVEREST', italic: true, fontScale: 0.4, textColor: '#cbd5e1', spanStart: 0.2, spanEnd: 0.78 },
        disposables
      )
    );
  } else if (config.mtbFrameset === 'tanke-tk5') {
    procFrameGroup.add(
      createTubeDecalSleeve(
        bb,
        headBot,
        0.0255,
        0.0315,
        1.04,
        1.32,
        {
          text: 'TANKE',
          italic: true,
          fontScale: 0.96,
          textColor: '#f8fafc',
          strokeColor: '#09090b',
          spanStart: 0.22,
          spanEnd: 0.84,
        },
        disposables
      ),
      createTubeDecalSleeve(
        seatCluster,
        headTop,
        0.0175,
        0.0235,
        1.24,
        0.78,
        {
          text: 'TK5',
          subText: 'SLOPE CRIT',
          italic: true,
          fontScale: 0.56,
          textColor: '#ffffff',
          accentColor: '#fca5a5',
          strokeColor: '#09090b',
          spanStart: 0.38,
          spanEnd: 0.82,
        },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropR,
        bbR,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'TK5', italic: true, fontScale: 0.46, textColor: '#09090b', spanStart: 0.24, spanEnd: 0.74 },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropL,
        bbL,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'TK5', italic: true, fontScale: 0.46, textColor: '#09090b', spanStart: 0.24, spanEnd: 0.74 },
        disposables
      )
    );
  } else {
    procFrameGroup.add(
      createTubeDecalSleeve(
        bb,
        headBot,
        0.0255,
        0.0315,
        1.04,
        1.32,
        {
          text: 'ELVES',
          italic: true,
          fontScale: 0.96,
          textColor: '#d8dde6',
          strokeColor: '#0b0d11',
          spanStart: 0.22,
          spanEnd: 0.84,
        },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropR,
        bbR,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'NANDOR', italic: true, fontScale: 0.42, textColor: '#18181b', spanStart: 0.2, spanEnd: 0.78 },
        disposables
      ),
      createTubeDecalSleeve(
        rearDropL,
        bbL,
        0.0115,
        0.014,
        0.86,
        1.14,
        { text: 'NANDOR', italic: true, fontScale: 0.42, textColor: '#18181b', spanStart: 0.2, spanEnd: 0.78 },
        disposables
      )
    );
  }

  // Matte Black Carbon Seatpost + Vertical Brand Decal + 2-Bolt Micro-Adjust Saddle Clamp + Sculpted Crit Saddle
  const spMeshGeo = new THREE.CylinderGeometry(0.0145, 0.0145, 1, 14);
  disposables.push(spMeshGeo);
  const spMesh = new THREE.Mesh(spMeshGeo, carbonMat);
  spMesh.castShadow = true;
  spMesh.receiveShadow = true;
  spMesh.userData = { studioKind: 'part', studioPart: 'seatpost' };
  framePivot.add(spMesh);

  const spDecalUnitLen = seatTopStub.distanceTo(saddleClamp);
  const spDecal = createTubeDecalSleeve(
    new THREE.Vector3(0, -spDecalUnitLen * 0.5, 0),
    new THREE.Vector3(0, spDecalUnitLen * 0.5, 0),
    0.0148,
    0.0148,
    1,
    1,
    {
      text: config.mtbFrameset === 'mountainpeak-everest' ? 'MTP' : config.mtbFrameset === 'tanke-tk5' ? 'TANKE' : 'ELVES',
      italic: true,
      fontScale: 0.46,
      textColor: '#525866',
      spanStart: 0.24,
      spanEnd: 0.72,
    },
    disposables
  );
  spDecal.userData = { studioKind: 'part', studioPart: 'seatpost' };
  framePivot.add(spDecal);

  // CNC Black Seatpost Collar + Pinch Bolt (moves with MTB frameGroup)
  const clampGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.018, 16);
  const clampBoltGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.018, 8);
  clampBoltGeo.rotateZ(Math.PI / 2);
  disposables.push(clampGeo, clampBoltGeo);
  const clamp = new THREE.Mesh(clampGeo, darkMetalMat);
  clamp.position.copy(seatTopStub);
  const clampBolt = new THREE.Mesh(clampBoltGeo, silverMat);
  clampBolt.position.copy(seatTopStub).add(new THREE.Vector3(0, 0, 0.019));
  procFrameGroup.add(clamp, clampBolt);

  // Movable Seatpost Bottom Anchor (aligns bottom of seatpost with seatclamp)
  const seatpostBaseDefaultPos = seatTopStub.clone();
  const seatpostBaseGroup = new THREE.Group();
  seatpostBaseGroup.userData = { studioKind: 'part', studioPart: 'seatpostBase' };
  seatpostBaseGroup.position.set(
    seatpostBaseDefaultPos.x + mtbFit.seatpostBaseX,
    seatpostBaseDefaultPos.y + mtbFit.seatpostBaseY,
    seatpostBaseDefaultPos.z + mtbFit.seatpostBaseZ
  );
  const seatpostBaseCollarGeo = new THREE.CylinderGeometry(0.0165, 0.0165, 0.016, 14);
  disposables.push(seatpostBaseCollarGeo);
  const seatpostBaseCollarMesh = new THREE.Mesh(seatpostBaseCollarGeo, carbonMat);
  seatpostBaseCollarMesh.castShadow = true;
  seatpostBaseCollarMesh.userData = { studioKind: 'part', studioPart: 'seatpostBase' };
  seatpostBaseGroup.add(seatpostBaseCollarMesh);
  framePivot.add(seatpostBaseGroup);

  // Movable Saddle & Cradle Group (tracks Ride Height + Setback Fitment)
  const saddleGroup = new THREE.Group();
  saddleGroup.userData = { studioKind: 'part', studioPart: 'saddle' };
  const saddleBasePos = saddleClamp.clone();
  saddleGroup.position.set(
    saddleBasePos.x + mtbFit.saddleX,
    saddleBasePos.y + mtbFit.saddleY,
    saddleBasePos.z + mtbFit.saddleZ
  );
  framePivot.add(saddleGroup);

  // 2-Bolt Flared Carbon Seatpost Cradle + Silver Clamping Bolts
  const spHeadGeo = new THREE.CylinderGeometry(0.021, 0.015, 0.022, 12);
  spHeadGeo.scale(0.85, 1, 1.45);
  const spCradleBoltGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.026, 8);
  disposables.push(spHeadGeo, spCradleBoltGeo);
  const spHead = new THREE.Mesh(spHeadGeo, carbonMat);
  spHead.position.set(0, -0.004, 0.002);
  spHead.userData = { studioKind: 'part', studioPart: 'saddle' };
  const spBoltF = new THREE.Mesh(spCradleBoltGeo, silverMat);
  spBoltF.position.set(0, 0.004, -0.014);
  spBoltF.userData = { studioKind: 'part', studioPart: 'saddle' };
  const spBoltR = new THREE.Mesh(spCradleBoltGeo, silverMat);
  spBoltR.position.set(0, 0.004, 0.018);
  spBoltR.userData = { studioKind: 'part', studioPart: 'saddle' };
  saddleGroup.add(spHead, spBoltF, spBoltR);

  // Sculpted Tapered XC Crit Saddle + Twin Curved Rails
  const saddleShape = new THREE.Shape();
  saddleShape.moveTo(0, -0.132);
  saddleShape.quadraticCurveTo(0.021, -0.08, 0.026, -0.015);
  saddleShape.quadraticCurveTo(0.068, 0.04, 0.064, 0.095);
  saddleShape.quadraticCurveTo(0.036, 0.125, 0, 0.118);
  saddleShape.quadraticCurveTo(-0.036, 0.125, -0.064, 0.095);
  saddleShape.quadraticCurveTo(-0.068, 0.04, -0.026, -0.015);
  saddleShape.quadraticCurveTo(-0.021, -0.08, 0, -0.132);
  const saddleGeo = new THREE.ExtrudeGeometry(saddleShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  saddleGeo.rotateX(Math.PI / 2);
  disposables.push(saddleGeo);
  const saddle = new THREE.Mesh(saddleGeo, gripMat);
  saddle.position.set(0, 0.028, -0.01);
  saddle.castShadow = true;
  saddle.userData = { studioKind: 'part', studioPart: 'saddle' };
  saddleGroup.add(saddle);

  for (const sideX of [-0.021, 0.021]) {
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sideX * 0.45, 0.014, -0.095),
      new THREE.Vector3(sideX, 0.004, -0.025),
      new THREE.Vector3(sideX, 0.004, 0.025),
      new THREE.Vector3(sideX * 1.15, 0.016, 0.075),
    ]);
    const railGeo = new THREE.TubeGeometry(railCurve, 10, 0.0032, 6, false);
    disposables.push(railGeo);
    const rail = new THREE.Mesh(railGeo, darkMetalMat);
    rail.userData = { studioKind: 'part', studioPart: 'saddle' };
    saddleGroup.add(rail);
  }

  let tailLightMat: THREE.MeshStandardMaterial | null = null;
  if (config.rearTailLight) {
    const lightHousingGeo = new THREE.BoxGeometry(0.024, 0.028, 0.016);
    const lensGeo = new THREE.BoxGeometry(0.018, 0.022, 0.008);
    tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xff1e38,
      emissive: 0xff1e38,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    disposables.push(lightHousingGeo, lensGeo, tailLightMat);
    const housing = new THREE.Mesh(lightHousingGeo, darkMetalMat);
    housing.position.set(0, -0.024, 0.026);
    housing.userData = { studioKind: 'part', studioPart: 'saddle' };
    const lens = new THREE.Mesh(lensGeo, tailLightMat);
    lens.position.set(0, -0.024, 0.034);
    lens.userData = { studioKind: 'part', studioPart: 'saddle' };
    saddleGroup.add(housing, lens);
  }

  // -------------------------------------------------------------------------
  // Front 3D GLB Rigid Fork Assembly (Enchanted Gravel 27 / Hassns / Kocevlo) + Moveable Steering Pivot
  // -------------------------------------------------------------------------
  const forkPivotBasePos = headTop.clone();
  const baseSteererAxis = new THREE.Vector3().subVectors(headTop, headBot).normalize();
  const steererAxis = baseSteererAxis.clone();
  const mtbForkPivotX = mtbFit.forkPivotX ?? 0;
  const mtbForkPivotY = mtbFit.forkPivotY ?? 0;
  const mtbForkPivotZ = mtbFit.forkPivotZ ?? 0;

  const frontForkPivot = new THREE.Group();
  frontForkPivot.name = 'MtbForkSteeringPivot';
  frontForkPivot.userData = { studioKind: 'forkPivot' };
  frontForkPivot.position.set(
    forkPivotBasePos.x + mtbForkPivotX,
    forkPivotBasePos.y + mtbForkPivotY,
    forkPivotBasePos.z + mtbForkPivotZ
  );
  _pivotRotEuler.set(
    THREE.MathUtils.degToRad(mtbFit.forkPivotRotX ?? 0),
    THREE.MathUtils.degToRad(mtbFit.forkPivotRotY ?? 0),
    THREE.MathUtils.degToRad(mtbFit.forkPivotRotZ ?? 0)
  );
  steererAxis.copy(baseSteererAxis).applyEuler(_pivotRotEuler).normalize();
  framePivot.add(frontForkPivot);

  const tagMtbForkPart = (obj: THREE.Object3D) => {
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: 'fork' };
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData?.studioKind !== 'cableEnd') {
        child.userData = { ...child.userData, studioKind: 'part', studioPart: 'fork' };
      }
    });
  };

  const forkGroup = new THREE.Group();
  forkGroup.name = 'MtbForkFitmentGroup';
  forkGroup.userData = { studioKind: 'part', studioPart: 'fork' };
  const forkBasePos = new THREE.Vector3(0, 0, 0);
  forkGroup.position.set(
    mtbFit.forkX - mtbForkPivotX,
    mtbFit.forkY - mtbForkPivotY,
    mtbFit.forkZ - mtbForkPivotZ
  );
  forkGroup.rotation.set(
    THREE.MathUtils.degToRad(mtbFit.forkRotX),
    THREE.MathUtils.degToRad(mtbFit.forkRotY),
    THREE.MathUtils.degToRad(mtbFit.forkRotZ)
  );
  forkGroup.scale.set(
    Math.max(0.05, mtbFit.forkScaleX),
    Math.max(0.05, mtbFit.forkScaleY),
    Math.max(0.05, mtbFit.forkScaleZ)
  );
  frontForkPivot.add(forkGroup);

  const toForkLocal = (pt: THREE.Vector3) => pt.clone().sub(headTop);

  const fLocalHeadBot = toForkLocal(headBot);
  const fLocalAxle = toForkLocal(new THREE.Vector3(0, geo.axleY, geo.frontAxleZ));
  const fDropL = toForkLocal(new THREE.Vector3(-0.056, geo.axleY, geo.frontAxleZ));
  const fDropR = toForkLocal(new THREE.Vector3(0.056, geo.axleY, geo.frontAxleZ));

  let forkPlaceholderGroup: THREE.Group | null = null;
  let activeDeletedParts: string[] = [];
  let deletedSet = new Set<string>();
  let applyDevDeletedPartsFn: ((deletedParts: string[]) => void) | null = null;

  const customMtbForkPart =
    config.mtbFork.startsWith('custom:')
      ? getDevCustomPartById(config.mtbFork, 'fork', 'mtb')
      : null;
  const hideStockMtbFork = Boolean(
    customMtbForkPart && customMtbForkPart.replaceStockSlot !== false
  );
  const stockMtbForkId = config.mtbFork.startsWith('custom:')
    ? 'enchanted-gravel-27'
    : config.mtbFork;

  const attachMtbForkGlb = () => {
    if (disposedFlag) return;
    const mountedFork = createMountedMtbForkModel(
      stockMtbForkId,
      fLocalHeadBot,
      fLocalAxle,
      disposables
    );
    if (!mountedFork) return;
    if (forkPlaceholderGroup) {
      forkPlaceholderGroup.removeFromParent();
      forkPlaceholderGroup = null;
    }
    tagMtbForkPart(mountedFork);
    tagSlotSubMeshes(mountedFork, 'fork');
    forkGroup.add(mountedFork);
    applyDevDeletedPartsFn?.(activeDeletedParts);
  };

  if (!hideStockMtbFork) {
    if (getCachedMtbForkGlb(stockMtbForkId)) {
      attachMtbForkGlb();
    } else {
      const placeholder = new THREE.Group();
      tagMtbForkPart(placeholder);
      forkPlaceholderGroup = placeholder;
      forkGroup.add(placeholder);
      cancelCockpitListeners.push(onMtbForkGlbReady(stockMtbForkId, attachMtbForkGlb));
    }

    // Front Thru-Axle & Left Post-Mount Hydraulic Disc Caliper
    const thruAxleGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.122, 10);
    thruAxleGeo.rotateZ(Math.PI / 2);
    disposables.push(thruAxleGeo);
    const frontThruAxle = new THREE.Mesh(thruAxleGeo, darkMetalMat);
    frontThruAxle.position.copy(fLocalAxle);
    tagMtbForkPart(frontThruAxle);
    forkGroup.add(frontThruAxle);
  }

  const frontCaliperPos = fDropL.clone().add(new THREE.Vector3(0.01, 0.058, 0.044));
  const frontCaliperBuilt = buildHydraulicCaliper(darkMetalMat, silverMat, accentMat, disposables);
  frontCaliperBuilt.group.position.copy(frontCaliperPos);
  frontCaliperBuilt.group.rotation.x = -0.62;
  tagMtbForkPart(frontCaliperBuilt.group);
  if (hideStockMtbFork) {
    frontCaliperBuilt.group.userData = {
      ...frontCaliperBuilt.group.userData,
      devHiddenByReplace: true,
    };
    frontCaliperBuilt.group.visible = false;
  }
  forkGroup.add(frontCaliperBuilt.group);
  const frontBanjoFork = frontCaliperBuilt.banjoLocal
    .clone()
    .applyEuler(frontCaliperBuilt.group.rotation)
    .add(frontCaliperPos);

  // -------------------------------------------------------------------------
  // 5 MTB Handlebars (or Custom Handlebar) + Hydraulic Levers + XT Shifter
  // -------------------------------------------------------------------------
  const customMtbBarPart =
    config.mtbHandlebar.startsWith('custom:')
      ? getDevCustomPartById(config.mtbHandlebar, 'handlebar', 'mtb')
      : null;
  const hideStockMtbBar = Boolean(
    customMtbBarPart && customMtbBarPart.replaceStockSlot !== false
  );
  const isIntegrated = config.mtbHandlebar === 'mtb-integrated-cockpit';
  const isSweep = config.mtbHandlebar === 'mtb-sweepback';
  const isLowRiser = config.mtbHandlebar === 'mtb-riser-low';
  const isHighRiser = config.mtbHandlebar === 'mtb-riser-high';
  const isCustomMtbBar = config.mtbHandlebar === 'custom';

  const stemLen = isIntegrated ? 0.095 : 0.078;
  const stemRise = isIntegrated ? -0.014 : 0.016;
  const stemStart = new THREE.Vector3(0, 0.018, 0.006);
  const barCenter = new THREE.Vector3(0, 0.018 + stemRise, -stemLen);
  const stemBasePos = stemStart.clone().lerp(barCenter, 0.5);
  const stemGroup = new THREE.Group();
  stemGroup.name = 'MtbStemFitmentGroup';
  stemGroup.userData = { studioKind: 'part', studioPart: 'stem' };
  stemGroup.position.set(
    stemBasePos.x - mtbForkPivotX + mtbFit.stemX,
    stemBasePos.y - mtbForkPivotY + mtbFit.stemY,
    stemBasePos.z - mtbForkPivotZ + mtbFit.stemZ
  );
  stemGroup.rotation.set(
    THREE.MathUtils.degToRad(mtbFit.stemRotX),
    THREE.MathUtils.degToRad(mtbFit.stemRotY),
    THREE.MathUtils.degToRad(mtbFit.stemRotZ)
  );
  stemGroup.scale.set(
    Math.max(0.05, mtbFit.stemScaleX),
    Math.max(0.05, mtbFit.stemScaleY),
    Math.max(0.05, mtbFit.stemScaleZ)
  );
  frontForkPivot.add(stemGroup);

  const tagMtbStemPart = (obj: THREE.Object3D) => {
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: 'stem' };
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { ...child.userData, studioKind: 'part', studioPart: 'stem' };
      }
    });
  };

  const customMtbStemPart =
    config.stem.startsWith('custom:')
      ? getDevCustomPartById(config.stem, 'stem', 'mtb')
      : null;
  const hideStockMtbStem = Boolean(
    customMtbStemPart && customMtbStemPart.replaceStockSlot !== false
  );
  const stockMtbStemId = config.stem.startsWith('custom:') ? 'stem-1' : config.stem;

  if (!hideStockMtbStem) {
    if (isIntegrated) {
      const stemMesh = createTaperedTubeBetween(
        stemStart,
        barCenter,
        0.02,
        0.017,
        10,
        1.15,
        1.0
      );
      stemMesh.material = glossForkMat;
      stemMesh.position.sub(stemBasePos);
      tagMtbStemPart(stemMesh);
      disposables.push(stemMesh.geometry);
      stemGroup.add(stemMesh);
    } else {
      const stemColorHex = config.stemColor || '#1f2328';
      const mountedStem = createMountedStemModel(
        stockMtbStemId,
        stemStart,
        barCenter,
        stemColorHex,
        disposables
      );
      if (mountedStem) {
        mountedStem.position.sub(stemBasePos);
        tagMtbStemPart(mountedStem);
        stemGroup.add(mountedStem);
      } else {
        const stemFallbackMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(stemColorHex),
          roughness: 0.36,
          metalness: 0.56,
        });
        const stemMesh = createTaperedTubeBetween(
          stemStart,
          barCenter,
          0.016,
          0.015,
          10,
          1.15,
          1.0
        );
        stemMesh.material = stemFallbackMat;
        stemMesh.position.sub(stemBasePos);
        tagMtbStemPart(stemMesh);
        disposables.push(stemFallbackMat, stemMesh.geometry);
        stemGroup.add(stemMesh);

        const cancelStem = onCockpitModelReady(stockMtbStemId, () => {
          if (disposedFlag) return;
          const readyStem = createMountedStemModel(
            stockMtbStemId,
            stemStart,
            barCenter,
            stemColorHex,
            disposables
          );
          if (readyStem) {
            stemMesh.removeFromParent();
            readyStem.position.sub(stemBasePos);
            tagMtbStemPart(readyStem);
            tagSlotSubMeshes(readyStem, 'stem');
            stemGroup.add(readyStem);
            applyDevDeletedPartsFn?.(activeDeletedParts);
          }
        });
        cancelCockpitListeners.push(cancelStem);
      }
    }
  }

  const halfW = isSweep ? 0.345 : isHighRiser ? 0.365 : 0.355;
  const barRiseY = isHighRiser ? 0.042 : isLowRiser ? 0.025 : 0;
  const backSweepZ = isSweep ? 0.072 : isHighRiser || isLowRiser ? 0.022 : 0.01;

  const handlebarBasePos = barCenter.clone();
  const handlebarGroup = new THREE.Group();
  handlebarGroup.name = 'MtbHandlebarFitmentGroup';
  handlebarGroup.userData = { studioKind: 'part', studioPart: 'handlebar' };
  handlebarGroup.position.set(
    handlebarBasePos.x - mtbForkPivotX + mtbFit.stemX + mtbFit.handlebarX,
    handlebarBasePos.y - mtbForkPivotY + mtbFit.stemY + mtbFit.handlebarY,
    handlebarBasePos.z - mtbForkPivotZ + mtbFit.stemZ + mtbFit.handlebarZ
  );
  handlebarGroup.rotation.set(
    THREE.MathUtils.degToRad(mtbFit.handlebarRotX),
    THREE.MathUtils.degToRad(mtbFit.handlebarRotY),
    THREE.MathUtils.degToRad(mtbFit.handlebarRotZ)
  );
  frontForkPivot.add(handlebarGroup);

  const tagMtbStudioPart = (
    obj: THREE.Object3D,
    partName: 'handlebar' | 'leftBrakeLever' | 'rightBrakeLever' | 'shifter'
  ) => {
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: partName };
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData?.studioKind !== 'cableEnd') {
        child.userData = { ...child.userData, studioKind: 'part', studioPart: partName };
      }
    });
  };

  let gripLocalX = halfW * 0.88;
  let gripLocalY = barRiseY;
  let gripLocalZ = backSweepZ;
  let studioBarGroup: THREE.Group | undefined;
  let studioBaseBarPivot: THREE.Group | undefined;
  let studioBarPrimitives: Map<string, THREE.Mesh> | undefined;

  const leftLeverBasePos = new THREE.Vector3(-0.085, barRiseY * 0.65, backSweepZ * 0.15).lerp(
    new THREE.Vector3(-halfW, barRiseY, backSweepZ),
    0.56
  );
  const rightLeverBasePos = new THREE.Vector3(0.085, barRiseY * 0.65, backSweepZ * 0.15).lerp(
    new THREE.Vector3(halfW, barRiseY, backSweepZ),
    0.56
  );
  const shifterBasePos = new THREE.Vector3(
    halfW * 0.56,
    barRiseY * 0.8 - 0.015,
    backSweepZ * 0.55 + 0.012
  );

  if (isCustomMtbBar) {
    const customBars = loadCustomHandlebars();
    const activeBar =
      customBars.find((b) => b.id === config.customHandlebarId) ??
      duplicateStockHandlebar('mtb-flat-straight');
    const builtBar = buildCustomHandlebarAssembly({
      design: activeBar,
      barCenter: new THREE.Vector3(0, 0, 0),
      textures,
      materials: {
        frameMat: customBarFrameMat,
        carbonMat,
        chromeMat: silverMat,
        accentMat,
        barTapeMat: gripMat,
      },
      disposables,
      handlebarColor: config.handlebarColor,
      isDisposed: () => disposedFlag,
      registerCleanup: (fn) => cancelCockpitListeners.push(fn),
    });
    tagMtbStudioPart(builtBar.barGroup, 'handlebar');
    handlebarGroup.add(builtBar.barGroup);
    studioBarGroup = builtBar.barGroup;
    studioBaseBarPivot = builtBar.baseBarPivot;
    studioBarPrimitives = builtBar.primitivesMap;
    gripLocalX = builtBar.gripX;
    gripLocalY = builtBar.gripOffsetY;
    gripLocalZ = builtBar.gripOffsetZ;
    leftLeverBasePos.set(-gripLocalX * 0.65, builtBar.gripOffsetY, -0.02);
    rightLeverBasePos.set(gripLocalX * 0.65, builtBar.gripOffsetY, -0.02);
    shifterBasePos.set(gripLocalX * 0.56, builtBar.gripOffsetY - 0.015, 0.012);
  } else if (!hideStockMtbBar) {
    for (const side of [-1, 1]) {
      const midX = side * 0.085;
      const endX = side * halfW;
      const pClamp = new THREE.Vector3(0, 0, 0);
      const pBend = new THREE.Vector3(midX, barRiseY * 0.65, backSweepZ * 0.15);
      const pTip = new THREE.Vector3(endX, barRiseY, backSweepZ);

      const barCurve = new THREE.CatmullRomCurve3([pClamp, pBend, pTip]);
      const barGeo = new THREE.TubeGeometry(barCurve, 14, 0.0115, 8, false);
      const barMesh = new THREE.Mesh(barGeo, isIntegrated ? glossForkMat : darkMetalMat);
      barMesh.castShadow = true;
      tagMtbStudioPart(barMesh, 'handlebar');
      disposables.push(barGeo);
      handlebarGroup.add(barMesh);

      const gripStart = pBend.clone().lerp(pTip, 0.64);
      const gripMesh = createTubeBetween(gripStart, pTip, 0.0155, 10);
      gripMesh.material = gripMat;
      tagMtbStudioPart(gripMesh, 'handlebar');
      disposables.push(gripMesh.geometry);
      handlebarGroup.add(gripMesh);
    }
  }

  // Sculpted Hydraulic Brake Master Cylinder Levers (Independently Moveable & Rotatable on Handlebar)
  const buildBrakeLeverGroup = (
    side: -1 | 1,
    partName: 'leftBrakeLever' | 'rightBrakeLever',
    basePos: THREE.Vector3,
    fitOffset: [number, number, number],
    fitRot: [number, number, number]
  ) => {
    const grp = new THREE.Group();
    grp.name = partName;
    grp.userData = { studioKind: 'part', studioPart: partName };
    grp.position.set(
      basePos.x + fitOffset[0],
      basePos.y + fitOffset[1],
      basePos.z + fitOffset[2]
    );
    grp.rotation.set(
      THREE.MathUtils.degToRad(fitRot[0]),
      THREE.MathUtils.degToRad(fitRot[1]),
      THREE.MathUtils.degToRad(fitRot[2])
    );

    const resGeo = new THREE.BoxGeometry(0.036, 0.016, 0.026);
    const clampRingGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.011, 10);
    clampRingGeo.rotateZ(Math.PI / 2);
    const ferruleGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.014, 8);
    ferruleGeo.rotateZ(Math.PI / 2);
    disposables.push(resGeo, clampRingGeo, ferruleGeo);

    const resMesh = new THREE.Mesh(resGeo, darkMetalMat);
    resMesh.position.set(-side * 0.004, 0.006, -0.014);
    const clampRing = new THREE.Mesh(clampRingGeo, darkMetalMat);
    const hoseFerrule = new THREE.Mesh(ferruleGeo, silverMat);
    hoseFerrule.position.set(-side * 0.024, 0.006, -0.02);

    const bladeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.006, -0.026),
      new THREE.Vector3(side * 0.028, -0.011, -0.038),
      new THREE.Vector3(side * 0.056, -0.015, -0.03),
    ]);
    const bladeGeo = new THREE.TubeGeometry(bladeCurve, 10, 0.0042, 6, false);
    disposables.push(bladeGeo);
    const bladeMesh = new THREE.Mesh(bladeGeo, silverMat);

    grp.add(resMesh, clampRing, hoseFerrule, bladeMesh);
    tagMtbStudioPart(grp, partName);
    handlebarGroup.add(grp);
    return { group: grp, ferruleLocal: hoseFerrule.position.clone() };
  };

  const leftBrakeLeverBuilt = buildBrakeLeverGroup(
    -1,
    'leftBrakeLever',
    leftLeverBasePos,
    [mtbFit.leftBrakeLeverX, mtbFit.leftBrakeLeverY, mtbFit.leftBrakeLeverZ],
    [mtbFit.leftBrakeLeverRotX, mtbFit.leftBrakeLeverRotY, mtbFit.leftBrakeLeverRotZ]
  );
  const rightBrakeLeverBuilt = buildBrakeLeverGroup(
    1,
    'rightBrakeLever',
    rightLeverBasePos,
    [mtbFit.rightBrakeLeverX, mtbFit.rightBrakeLeverY, mtbFit.rightBrakeLeverZ],
    [mtbFit.rightBrakeLeverRotX, mtbFit.rightBrakeLeverRotY, mtbFit.rightBrakeLeverRotZ]
  );

  // Right-Hand 9-Speed Shimano XT Trigger Shifter Pod + Thumb/Index Paddles + Barrel Adjuster
  const shifterGroup = new THREE.Group();
  shifterGroup.name = 'shifter';
  shifterGroup.userData = { studioKind: 'part', studioPart: 'shifter' };
  shifterGroup.position.set(
    shifterBasePos.x + mtbFit.shifterX,
    shifterBasePos.y + mtbFit.shifterY,
    shifterBasePos.z + mtbFit.shifterZ
  );
  shifterGroup.rotation.set(
    THREE.MathUtils.degToRad(mtbFit.shifterRotX),
    THREE.MathUtils.degToRad(mtbFit.shifterRotY),
    THREE.MathUtils.degToRad(mtbFit.shifterRotZ)
  );
  const shifterPodGeo = new THREE.BoxGeometry(0.034, 0.022, 0.032);
  const paddleGeo = new THREE.BoxGeometry(0.012, 0.006, 0.028);
  const shiftAdjusterGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.016, 8);
  shiftAdjusterGeo.rotateZ(Math.PI / 2);
  disposables.push(shifterPodGeo, paddleGeo, shiftAdjusterGeo);
  const shifterPod = new THREE.Mesh(shifterPodGeo, darkMetalMat);
  const thumbPaddle = new THREE.Mesh(paddleGeo, silverMat);
  thumbPaddle.position.set(-0.012, -0.013, 0.014);
  const shiftAdjuster = new THREE.Mesh(shiftAdjusterGeo, silverMat);
  shiftAdjuster.position.set(-0.022, 0.003, -0.012);
  shifterGroup.add(shifterPod, thumbPaddle, shiftAdjuster);
  tagMtbStudioPart(shifterGroup, 'shifter');
  handlebarGroup.add(shifterGroup);

  const activeCustomWs = !isRacerDetail ? resolveActiveCustomWheelset(config) : null;
  const mtbCustomWs =
    activeCustomWs && activeCustomWs.chassis === 'mtb' ? activeCustomWs : null;
  const skipFrontProc = Boolean(mtbCustomWs?.frontWheelPart);
  const skipRearProc = Boolean(mtbCustomWs?.rearWheelPart);

  // -------------------------------------------------------------------------
  // Front & Rear 25mm MTB Wheels (26er/27.5er/29er) + 160mm Rotors + 9-Speed Cassette
  // (Outer fitment group decoupled from inner rolling spin group so static rotations/scale persist cleanly)
  // -------------------------------------------------------------------------
  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.name = 'MtbFrontWheelFitmentGroup';
  frontWheelGroup.userData = { studioKind: 'part', studioPart: 'frontWheel' };
  const frontWheelSpinGroup = createMtbWheel(
    true,
    config,
    textures,
    disposables,
    isRacerDetail,
    skipFrontProc
  );
  frontWheelSpinGroup.userData = { studioKind: 'part', studioPart: 'frontWheel' };
  if (skipFrontProc && mtbCustomWs?.frontWheelPart) {
    const cancelFrontWs = mountCustomWheelsetSidePart(
      mtbCustomWs.frontWheelPart,
      frontWheelSpinGroup,
      disposables,
      'front'
    );
    cancelCockpitListeners.push(cancelFrontWs);
  } else {
    const frontRotor = buildDiscRotorGroup(silverMat, darkMetalMat, disposables);
    frontRotor.position.x = -0.046;
    frontWheelSpinGroup.add(frontRotor);
  }
  frontWheelGroup.add(frontWheelSpinGroup);
  const frontWheelBasePos = toForkLocal(new THREE.Vector3(0, geo.axleY, geo.frontAxleZ));
  frontWheelGroup.position.set(
    frontWheelBasePos.x - mtbForkPivotX + mtbFit.frontWheelX,
    frontWheelBasePos.y - mtbForkPivotY + mtbFit.frontWheelY,
    frontWheelBasePos.z - mtbForkPivotZ + mtbFit.frontWheelZ
  );
  frontForkPivot.add(frontWheelGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.name = 'MtbRearWheelFitmentGroup';
  rearWheelGroup.userData = { studioKind: 'part', studioPart: 'rearWheel' };
  const rearWheelSpinGroup = createMtbWheel(
    false,
    config,
    textures,
    disposables,
    isRacerDetail,
    skipRearProc
  );
  rearWheelSpinGroup.userData = { studioKind: 'part', studioPart: 'rearWheel' };
  if (skipRearProc && mtbCustomWs?.rearWheelPart) {
    const cancelRearWs = mountCustomWheelsetSidePart(
      mtbCustomWs.rearWheelPart,
      rearWheelSpinGroup,
      disposables,
      'rear'
    );
    cancelCockpitListeners.push(cancelRearWs);
  } else {
    const rearRotor = buildDiscRotorGroup(silverMat, darkMetalMat, disposables);
    rearRotor.position.x = -0.046;
    rearWheelSpinGroup.add(rearRotor);
  }

  // Separate movable cassette/cog group (excluded from custom wheelset models)
  const cogGroup = new THREE.Group();
  cogGroup.name = 'MtbCogGroup';
  cogGroup.userData = { studioKind: 'part', studioPart: 'cog' };
  const cogBasePos = new THREE.Vector3(geo.chainLineX, 0, 0);
  const cassetteGroup = buildMtbCassette(
    0,
    darkMetalMat,
    silverMat,
    accentMat,
    disposables,
    isRacerDetail
  );
  cassetteGroup.traverse((obj) => {
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: 'cog' };
  });
  cogGroup.add(cassetteGroup);
  const cogTx = mtbCustomWs?.cogTransform;
  cogGroup.position.set(
    cogBasePos.x + (cogTx?.pos[0] ?? 0),
    cogBasePos.y + (cogTx?.pos[1] ?? 0),
    cogBasePos.z + (cogTx?.pos[2] ?? 0)
  );
  if (cogTx) {
    cogGroup.rotation.set(
      THREE.MathUtils.degToRad(cogTx.rot[0]),
      THREE.MathUtils.degToRad(cogTx.rot[1]),
      THREE.MathUtils.degToRad(cogTx.rot[2])
    );
    cogGroup.scale.set(
      Math.max(0.05, cogTx.scale[0]),
      Math.max(0.05, cogTx.scale[1]),
      Math.max(0.05, cogTx.scale[2])
    );
  }
  cogGroup.visible = mtbCustomWs ? mtbCustomWs.showCog !== false : true;
  rearWheelSpinGroup.add(cogGroup);
  rearWheelGroup.add(rearWheelSpinGroup);
  const rearWheelBasePos = new THREE.Vector3(0, geo.axleY, geo.rearAxleZ);
  rearWheelGroup.position.set(
    rearWheelBasePos.x + mtbFit.rearWheelX,
    rearWheelBasePos.y + mtbFit.rearWheelY,
    rearWheelBasePos.z + mtbFit.rearWheelZ
  );
  framePivot.add(rearWheelGroup);

  // Mount custom 3D primitives (cubes, cylinders, etc.) on hero MTB frame/wheels
  const studioPrimitives = new Map<string, THREE.Mesh>();
  if (!isRacerDetail && config.customFrameId) {
    const activeCustom = loadCustomFrames().find((f) => f.id === config.customFrameId);
    if (activeCustom && activeCustom.primitives.length > 0) {
      mountCustomPrimitives(
        activeCustom.primitives,
        {
          frame: frameGroup,
          frontWheel: frontWheelSpinGroup,
          rearWheel: rearWheelSpinGroup,
        },
        {
          frameMat: customBarFrameMat,
          carbonMat,
          chromeMat: silverMat,
          accentMat,
        },
        disposables,
        studioPrimitives
      );
    }
  }

  // -------------------------------------------------------------------------
  // Crankset (outer fitment group + inner spin group) + Shimano XT Rear Derailleur
  // -------------------------------------------------------------------------
  const { crankGroup: crankSpinGroup, leftPedalGroup, rightPedalGroup } = createMtbCrankset(
    config,
    geo,
    frontTeeth,
    disposables,
    isRacerDetail
  );
  const crankGroup = new THREE.Group();
  crankGroup.name = 'MtbCrankFitmentGroup';
  crankGroup.userData = { studioKind: 'part', studioPart: 'crankset' };
  const crankBasePos = bb.clone();
  crankGroup.position.set(
    crankBasePos.x + mtbFit.crankX,
    crankBasePos.y + mtbFit.crankY,
    crankBasePos.z + mtbFit.crankZ
  );
  crankSpinGroup.userData = { studioKind: 'part', studioPart: 'crankset' };
  crankGroup.add(crankSpinGroup);
  framePivot.add(crankGroup);

  const leftPedalFitGroup = new THREE.Group();
  leftPedalFitGroup.name = 'MtbLeftPedalFitGroup';
  leftPedalFitGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
  for (const ch of [...leftPedalGroup.children]) {
    leftPedalFitGroup.add(ch);
  }
  leftPedalGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
  leftPedalGroup.add(leftPedalFitGroup);

  const rightPedalFitGroup = new THREE.Group();
  rightPedalFitGroup.name = 'MtbRightPedalFitGroup';
  rightPedalFitGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
  for (const ch of [...rightPedalGroup.children]) {
    rightPedalFitGroup.add(ch);
  }
  rightPedalGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
  rightPedalGroup.add(rightPedalFitGroup);

  const pedalsFitGroup = new THREE.Group();
  pedalsFitGroup.name = 'MtbPedalsFitGroup';
  pedalsFitGroup.userData = { studioKind: 'part', studioPart: 'pedals' };
  crankSpinGroup.add(pedalsFitGroup);
  for (const ch of crankSpinGroup.children) {
    if (
      ch !== leftPedalGroup &&
      ch !== rightPedalGroup &&
      ch !== pedalsFitGroup &&
      !ch.userData?.studioPart
    ) {
      ch.userData = { ...ch.userData, studioKind: 'part', studioPart: 'crankset' };
    }
  }
  const leftPedalBasePos = new THREE.Vector3();
  const rightPedalBasePos = new THREE.Vector3();
  const pedalsBasePos = new THREE.Vector3();

  const xtDerailleur = buildXtDerailleurAssembly(geo, disposables);
  xtDerailleur.root.userData = { studioKind: 'part', studioPart: 'chain' };
  framePivot.add(xtDerailleur.root);

  // -------------------------------------------------------------------------
  // Editable Cable Endpoints + Dynamic Cubic-Bezier Hydraulic & Shift Cables
  // -------------------------------------------------------------------------
  const cableEndMarkerGeo = new THREE.SphereGeometry(0.011, 10, 8);
  const cableEndArrowGeo = new THREE.ConeGeometry(0.0055, 0.024, 8);
  cableEndArrowGeo.translate(0, 0.019, 0);
  const cableEndStartMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  });
  const cableEndDestMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  });
  disposables.push(cableEndMarkerGeo, cableEndArrowGeo, cableEndStartMat, cableEndDestMat);

  const cableBaseDirs: Record<CableEndKey, THREE.Vector3> = {
    frontCableStart: new THREE.Vector3(0.32, -0.58, -0.75).normalize(),
    frontCableEnd: new THREE.Vector3(-0.22, -0.78, 0.58).normalize(),
    rearBrakeHeadStart: new THREE.Vector3(-0.42, -0.45, -0.78).normalize(),
    rearBrakeHeadEnd: new THREE.Vector3(-0.18, -0.72, 0.67).normalize(),
    rearBrakeTailStart: new THREE.Vector3(0.0, -0.15, 0.98).normalize(),
    rearBrakeTailEnd: new THREE.Vector3(0.05, -0.42, 0.91).normalize(),
    shiftHeadStart: new THREE.Vector3(-0.38, -0.48, -0.79).normalize(),
    shiftHeadEnd: new THREE.Vector3(0.18, -0.72, 0.67).normalize(),
    shiftTailStart: new THREE.Vector3(0.28, -0.12, 0.95).normalize(),
    shiftTailEnd: new THREE.Vector3(-0.32, 0.42, -0.85).normalize(),
  };

  const cableEnds: Partial<Record<CableEndKey, StudioCableEndHandle>> = {};
  const createCableEndHandle = (
    key: CableEndKey,
    label: string,
    parentGroup: THREE.Object3D,
    basePos: THREE.Vector3,
    fitX: number,
    fitY: number,
    fitZ: number,
    rotX: number,
    rotY: number,
    rotZ: number
  ) => {
    const grp = new THREE.Group();
    grp.name = `cableEnd:${key}`;
    grp.userData = { studioKind: 'cableEnd', cableEndKey: key };
    grp.position.set(basePos.x + fitX, basePos.y + fitY, basePos.z + fitZ);
    grp.rotation.set(
      THREE.MathUtils.degToRad(rotX),
      THREE.MathUtils.degToRad(rotY),
      THREE.MathUtils.degToRad(rotZ)
    );
    const mat = key.endsWith('Start') ? cableEndStartMat : cableEndDestMat;
    const marker = new THREE.Mesh(cableEndMarkerGeo, mat);
    marker.visible = false; // Enabled automatically inside 3D Studio
    marker.renderOrder = 25;
    marker.userData = { studioKind: 'cableEnd', cableEndKey: key };
    const arrow = new THREE.Mesh(cableEndArrowGeo, mat);
    arrow.quaternion.setFromUnitVectors(_upAxis, cableBaseDirs[key]);
    arrow.renderOrder = 25;
    arrow.userData = { studioKind: 'cableEnd', cableEndKey: key };
    marker.add(arrow);
    grp.add(marker);
    parentGroup.add(grp);
    const handle: StudioCableEndHandle = {
      key,
      label,
      group: grp,
      basePos: basePos.clone(),
    };
    cableEnds[key] = handle;
    return handle;
  };

  const rearStayExit = new THREE.Vector3(-0.058, geo.bbY + 0.02, geo.bbZ + 0.19);
  const shiftRearExit = new THREE.Vector3(0.058, geo.axleY - 0.002, geo.rearAxleZ - 0.12);

  createCableEndHandle(
    'frontCableStart',
    'Front Brake Lever Out',
    leftBrakeLeverBuilt.group,
    leftBrakeLeverBuilt.ferruleLocal,
    mtbFit.frontCableStartX,
    mtbFit.frontCableStartY,
    mtbFit.frontCableStartZ,
    mtbFit.frontCableStartRotX,
    mtbFit.frontCableStartRotY,
    mtbFit.frontCableStartRotZ
  );
  createCableEndHandle(
    'frontCableEnd',
    'Front Caliper Banjo',
    forkGroup,
    frontBanjoFork,
    mtbFit.frontCableEndX,
    mtbFit.frontCableEndY,
    mtbFit.frontCableEndZ,
    mtbFit.frontCableEndRotX,
    mtbFit.frontCableEndRotY,
    mtbFit.frontCableEndRotZ
  );
  createCableEndHandle(
    'rearBrakeHeadStart',
    'Rear Brake Lever Out',
    rightBrakeLeverBuilt.group,
    rightBrakeLeverBuilt.ferruleLocal,
    mtbFit.rearBrakeHeadStartX,
    mtbFit.rearBrakeHeadStartY,
    mtbFit.rearBrakeHeadStartZ,
    mtbFit.rearBrakeHeadStartRotX,
    mtbFit.rearBrakeHeadStartRotY,
    mtbFit.rearBrakeHeadStartRotZ
  );
  createCableEndHandle(
    'rearBrakeHeadEnd',
    'Rear Brake Frame Port',
    frameGroup,
    portLeft,
    mtbFit.rearBrakeHeadEndX,
    mtbFit.rearBrakeHeadEndY,
    mtbFit.rearBrakeHeadEndZ,
    mtbFit.rearBrakeHeadEndRotX,
    mtbFit.rearBrakeHeadEndRotY,
    mtbFit.rearBrakeHeadEndRotZ
  );
  createCableEndHandle(
    'rearBrakeTailStart',
    'Rear Brake Stay Exit',
    frameGroup,
    rearStayExit,
    mtbFit.rearBrakeTailStartX,
    mtbFit.rearBrakeTailStartY,
    mtbFit.rearBrakeTailStartZ,
    mtbFit.rearBrakeTailStartRotX,
    mtbFit.rearBrakeTailStartRotY,
    mtbFit.rearBrakeTailStartRotZ
  );
  createCableEndHandle(
    'rearBrakeTailEnd',
    'Rear Caliper Banjo',
    framePivot,
    rearBanjoWorld,
    mtbFit.rearBrakeTailEndX,
    mtbFit.rearBrakeTailEndY,
    mtbFit.rearBrakeTailEndZ,
    mtbFit.rearBrakeTailEndRotX,
    mtbFit.rearBrakeTailEndRotY,
    mtbFit.rearBrakeTailEndRotZ
  );
  createCableEndHandle(
    'shiftHeadStart',
    'XT Shifter Barrel Out',
    shifterGroup,
    shiftAdjuster.position,
    mtbFit.shiftHeadStartX,
    mtbFit.shiftHeadStartY,
    mtbFit.shiftHeadStartZ,
    mtbFit.shiftHeadStartRotX,
    mtbFit.shiftHeadStartRotY,
    mtbFit.shiftHeadStartRotZ
  );
  createCableEndHandle(
    'shiftHeadEnd',
    'Shift Cable Frame Port',
    frameGroup,
    portRight,
    mtbFit.shiftHeadEndX,
    mtbFit.shiftHeadEndY,
    mtbFit.shiftHeadEndZ,
    mtbFit.shiftHeadEndRotX,
    mtbFit.shiftHeadEndRotY,
    mtbFit.shiftHeadEndRotZ
  );
  createCableEndHandle(
    'shiftTailStart',
    'Shift Stay Exit',
    frameGroup,
    shiftRearExit,
    mtbFit.shiftTailStartX,
    mtbFit.shiftTailStartY,
    mtbFit.shiftTailStartZ,
    mtbFit.shiftTailStartRotX,
    mtbFit.shiftTailStartRotY,
    mtbFit.shiftTailStartRotZ
  );
  createCableEndHandle(
    'shiftTailEnd',
    'XT Derailleur Stop',
    framePivot,
    xtDerailleur.cableStopLocal,
    mtbFit.shiftTailEndX,
    mtbFit.shiftTailEndY,
    mtbFit.shiftTailEndZ,
    mtbFit.shiftTailEndRotX,
    mtbFit.shiftTailEndRotY,
    mtbFit.shiftTailEndRotZ
  );

  const frontBrakeCable = new DynamicBezierCable(cableMat, 0.0026, 22, 6, disposables);
  const rearBrakeHeadCable = new DynamicBezierCable(cableMat, 0.0026, 22, 6, disposables);
  const rearBrakeTailCable = new DynamicBezierCable(cableMat, 0.0026, 16, 6, disposables);
  const shiftHeadCable = new DynamicBezierCable(cableMat, 0.0023, 22, 6, disposables);
  const shiftTailCable = new DynamicBezierCable(cableMat, 0.0023, 18, 6, disposables);
  framePivot.add(
    frontBrakeCable.mesh,
    rearBrakeHeadCable.mesh,
    rearBrakeTailCable.mesh,
    shiftHeadCable.mesh,
    shiftTailCable.mesh
  );

  const fCrownLocalY = fLocalHeadBot.y - 0.025;
  const fCrownLocalZ = fLocalHeadBot.z - 0.015;
  const fCrownL = new THREE.Vector3(-0.058, fCrownLocalY, fCrownLocalZ);
  const fCrownR = new THREE.Vector3(0.058, fCrownLocalY, fCrownLocalZ);
  const fSteererTop = new THREE.Vector3(0, 0.012, 0);
  const stayJoinL = new THREE.Vector3(-0.016, stayJoinCenter.y, stayJoinCenter.z + 0.007);
  const stayJoinR = new THREE.Vector3(0.016, stayJoinCenter.y, stayJoinCenter.z + 0.007);

  const mkCapsules = (n: number): CableColliderCapsule[] =>
    Array.from({ length: n }, () => ({
      ax: 0,
      ay: 0,
      az: 0,
      bx: 0,
      by: 0,
      bz: 0,
      radius: 0.02,
    }));

  const frameCapPool = mkCapsules(8); // head, top, down, seat, csL, csR, ssL, ssR
  const forkCapPool = mkCapsules(4); // crown, steerer, legL, legR
  const stemCapPool = mkCapsules(1); // stem
  const activeHeadColliders: CableColliderCapsule[] = [];
  const activeTailColliders: CableColliderCapsule[] = [];

  const pushTransformedCapsule = (
    destList: CableColliderCapsule[],
    slot: CableColliderCapsule,
    localA: THREE.Vector3,
    localB: THREE.Vector3,
    baseRadius: number,
    mat: THREE.Matrix4,
    scaleAvg: number
  ) => {
    _capA.copy(localA).applyMatrix4(mat);
    _capB.copy(localB).applyMatrix4(mat);
    setCapsuleFromPoints(slot, _capA, _capB, Math.max(0.006, baseRadius * scaleAvg));
    destList.push(slot);
  };

  const getCablePointInFramePivot = (key: CableEndKey, out: THREE.Vector3) => {
    const h = cableEnds[key];
    if (!h) return out.set(0, 0, 0);
    return out.setFromMatrixPosition(h.group.matrixWorld).applyMatrix4(_invFramePivotMat);
  };

  const getCableTangentInFramePivot = (key: CableEndKey, out: THREE.Vector3) => {
    const h = cableEnds[key];
    out.copy(cableBaseDirs[key]);
    if (h) {
      h.group.getWorldQuaternion(_endWorldQuat);
      _endWorldQuat.premultiply(_invFrameWorldQuat);
      out.applyQuaternion(_endWorldQuat);
    }
    return out.normalize();
  };

  const syncMtbCables = () => {
    const hideFrame = deletedSet.has('slot:frame');
    const hideFork = deletedSet.has('slot:fork');
    const hideStem = deletedSet.has('slot:stem') || deletedSet.has(DEV_DISABLE_STEM_KEY);
    const hideL = deletedSet.has('slot:leftBrakeLever');
    const hideR = deletedSet.has('slot:rightBrakeLever');
    const hideShifter = deletedSet.has('slot:shifter');
    const hideChain = deletedSet.has('slot:chain');

    frontBrakeCable.mesh.visible = !hideL && !hideFork;
    rearBrakeHeadCable.mesh.visible = !hideR && !hideFrame;
    rearBrakeTailCable.mesh.visible = !hideFrame;
    shiftHeadCable.mesh.visible = !hideShifter && !hideFrame;
    shiftTailCable.mesh.visible = !hideFrame && !hideChain;

    framePivot.updateMatrixWorld(true);
    _invFramePivotMat.copy(framePivot.matrixWorld).invert();
    framePivot.getWorldQuaternion(_frameWorldQuat);
    _invFrameWorldQuat.copy(_frameWorldQuat).invert();

    activeHeadColliders.length = 0;
    activeTailColliders.length = 0;

    if (!hideFrame) {
      _colliderSpaceMat.multiplyMatrices(_invFramePivotMat, frameGroup.matrixWorld);
      const frameScaleAvg =
        (Math.abs(frameGroup.scale.x) +
          Math.abs(frameGroup.scale.y) +
          Math.abs(frameGroup.scale.z)) /
        3;
      pushTransformedCapsule(
        activeHeadColliders,
        frameCapPool[0],
        headBot,
        headTop,
        0.031,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        frameCapPool[1],
        seatCluster,
        headTop,
        0.023,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        frameCapPool[2],
        bb,
        headBot,
        0.032,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        frameCapPool[3],
        bb,
        seatTopStub,
        0.02,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeTailColliders,
        frameCapPool[4],
        bbL,
        rearDropL,
        0.016,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeTailColliders,
        frameCapPool[5],
        bbR,
        rearDropR,
        0.016,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeTailColliders,
        frameCapPool[6],
        stayJoinL,
        rearDropL,
        0.012,
        _colliderSpaceMat,
        frameScaleAvg
      );
      pushTransformedCapsule(
        activeTailColliders,
        frameCapPool[7],
        stayJoinR,
        rearDropR,
        0.012,
        _colliderSpaceMat,
        frameScaleAvg
      );
      activeTailColliders.push(frameCapPool[3]); // seat tube for rear hose clearance
    }

    if (!hideFork) {
      _colliderSpaceMat.multiplyMatrices(_invFramePivotMat, forkGroup.matrixWorld);
      const forkScaleAvg =
        (Math.abs(forkGroup.scale.x) +
          Math.abs(forkGroup.scale.y) +
          Math.abs(forkGroup.scale.z)) /
        3;
      pushTransformedCapsule(
        activeHeadColliders,
        forkCapPool[0],
        fCrownL,
        fCrownR,
        0.024,
        _colliderSpaceMat,
        forkScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        forkCapPool[1],
        fLocalHeadBot,
        fSteererTop,
        0.02,
        _colliderSpaceMat,
        forkScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        forkCapPool[2],
        fCrownL,
        fDropL,
        0.018,
        _colliderSpaceMat,
        forkScaleAvg
      );
      pushTransformedCapsule(
        activeHeadColliders,
        forkCapPool[3],
        fCrownR,
        fDropR,
        0.018,
        _colliderSpaceMat,
        forkScaleAvg
      );
    }

    if (!hideStem) {
      _colliderSpaceMat.multiplyMatrices(_invFramePivotMat, stemGroup.matrixWorld);
      const stemScaleAvg =
        (Math.abs(stemGroup.scale.x) +
          Math.abs(stemGroup.scale.y) +
          Math.abs(stemGroup.scale.z)) /
        3;
      // Stem local extends along Z around half-length stemLen * 0.5
      _capA.set(0, 0, stemLen * 0.45).applyMatrix4(_colliderSpaceMat);
      _capB.set(0, 0, -stemLen * 0.45).applyMatrix4(_colliderSpaceMat);
      setCapsuleFromPoints(stemCapPool[0], _capA, _capB, Math.max(0.006, 0.018 * stemScaleAvg));
      activeHeadColliders.push(stemCapPool[0]);
    }

    // 1. Front Hydraulic Brake Hose (Left Brake Lever -> Front Fork Caliper)
    getCablePointInFramePivot('frontCableStart', _endLocalA);
    getCablePointInFramePivot('frontCableEnd', _endLocalB);
    getCableTangentInFramePivot('frontCableStart', _dirStart);
    getCableTangentInFramePivot('frontCableEnd', _dirEnd);
    frontBrakeCable.updateFromTangents(
      _endLocalA,
      _dirStart,
      0.36,
      _endLocalB,
      _dirEnd,
      0.34,
      activeHeadColliders,
      { preferredSideSign: -1, startPinFraction: 0.08, endPinFraction: 0.09 }
    );

    // 2. Rear Hydraulic Brake Head Hose (Right Brake Lever -> Frame Left Port, arcs cleanly outside frame when steering!)
    getCablePointInFramePivot('rearBrakeHeadStart', _endLocalA);
    getCablePointInFramePivot('rearBrakeHeadEnd', _endLocalB);
    getCableTangentInFramePivot('rearBrakeHeadStart', _dirStart);
    getCableTangentInFramePivot('rearBrakeHeadEnd', _dirEnd);
    rearBrakeHeadCable.updateFromTangents(
      _endLocalA,
      _dirStart,
      0.42,
      _endLocalB,
      _dirEnd,
      0.44,
      activeHeadColliders,
      { preferredSideSign: -1, startPinFraction: 0.08, endPinFraction: 0.14 }
    );

    // 3. Rear Hydraulic Brake Tail Hose (Left Chainstay Exit -> Rear Caliper)
    getCablePointInFramePivot('rearBrakeTailStart', _endLocalA);
    getCablePointInFramePivot('rearBrakeTailEnd', _endLocalB);
    getCableTangentInFramePivot('rearBrakeTailStart', _dirStart);
    getCableTangentInFramePivot('rearBrakeTailEnd', _dirEnd);
    rearBrakeTailCable.updateFromTangents(
      _endLocalA,
      _dirStart,
      0.38,
      _endLocalB,
      _dirEnd,
      0.35,
      activeTailColliders,
      { preferredSideSign: -1, startPinFraction: 0.12, endPinFraction: 0.1 }
    );

    // 4. XT Shifter Head Housing (Right Shifter -> Frame Right Port, arcs cleanly outside frame when steering!)
    getCablePointInFramePivot('shiftHeadStart', _endLocalA);
    getCablePointInFramePivot('shiftHeadEnd', _endLocalB);
    getCableTangentInFramePivot('shiftHeadStart', _dirStart);
    getCableTangentInFramePivot('shiftHeadEnd', _dirEnd);
    shiftHeadCable.updateFromTangents(
      _endLocalA,
      _dirStart,
      0.42,
      _endLocalB,
      _dirEnd,
      0.44,
      activeHeadColliders,
      { preferredSideSign: 1, startPinFraction: 0.08, endPinFraction: 0.14 }
    );

    // 5. XT Rear Derailleur Housing Loop (Right Stay Exit -> XT B-Knuckle Stop)
    getCablePointInFramePivot('shiftTailStart', _endLocalA);
    getCablePointInFramePivot('shiftTailEnd', _endLocalB);
    getCableTangentInFramePivot('shiftTailStart', _dirStart);
    getCableTangentInFramePivot('shiftTailEnd', _dirEnd);
    shiftTailCable.updateFromTangents(
      _endLocalA,
      _dirStart,
      0.55,
      _endLocalB,
      _dirEnd,
      0.55,
      activeTailColliders,
      { preferredSideSign: 1, startPinFraction: 0.12, endPinFraction: 0.1 }
    );
  };

  // -------------------------------------------------------------------------
  // 9-Speed Live Shifting MTB Chain (Constant Physical Pitch, Tracks Crank + Rear Fitment)
  // -------------------------------------------------------------------------
  const activeCrankOffset = { x: mtbFit.crankX, y: mtbFit.crankY, z: mtbFit.crankZ };
  const activeRearWheelOffset = { x: mtbFit.rearWheelX, y: mtbFit.rearWheelY, z: mtbFit.rearWheelZ };
  const chainSlack = Math.max(0, Math.min(1, config.chainSlack ?? 0.25));

  const buildChainLoopsForOffsets = () =>
    MTB_CASSETTE_SPROCKETS.map((_, idx) =>
      buildMtbChainLoopGeometry(
        geo.bbZ + activeCrankOffset.z,
        geo.bbY + activeCrankOffset.y,
        frontR,
        geo.chainLineX + activeCrankOffset.x,
        geo.rearAxleZ + activeRearWheelOffset.z,
        geo.axleY + activeRearWheelOffset.y,
        idx,
        geo.chainLineX + activeRearWheelOffset.x,
        chainSlack
      )
    );

  let chainLoops: MtbChainLoopGeometry[] = buildChainLoopsForOffsets();
  let refLoop = chainLoops[MTB_DEFAULT_COG_INDEX];
  let activeLayout = computeFixedPitchChainLayout(
    refLoop.totalLength,
    FIXED_CHAIN_LINK_PITCH,
    16,
    MAX_CHAIN_LINK_PAIRS
  );

  const { outerGeo, innerGeo } = buildPeanutChainGeometries(
    FIXED_CHAIN_LINK_PITCH,
    disposables
  );
  const chainInstancedMesh = new THREE.InstancedMesh(outerGeo, chainOuterMat, MAX_CHAIN_LINK_PAIRS);
  chainInstancedMesh.frustumCulled = false;
  chainInstancedMesh.castShadow = true;
  chainInstancedMesh.count = activeLayout.halfPairs;
  chainInstancedMesh.userData = { studioKind: 'part', studioPart: 'chain' };
  const innerChainInstancedMesh = new THREE.InstancedMesh(innerGeo, chainInnerMat, MAX_CHAIN_LINK_PAIRS);
  innerChainInstancedMesh.frustumCulled = false;
  innerChainInstancedMesh.castShadow = true;
  innerChainInstancedMesh.count = activeLayout.halfPairs;
  innerChainInstancedMesh.userData = { studioKind: 'part', studioPart: 'chain' };
  framePivot.add(chainInstancedMesh, innerChainInstancedMesh);

  const leftPedalLocalPos = new THREE.Vector3();
  const rightPedalLocalPos = new THREE.Vector3();
  const leftGripLocalPos = new THREE.Vector3();
  const rightGripLocalPos = new THREE.Vector3();
  const saddleTopLocalPos = new THREE.Vector3(
    saddleBasePos.x + mtbFit.saddleX,
    saddleBasePos.y + mtbFit.saddleY + 0.036,
    saddleBasePos.z + mtbFit.saddleZ - 0.012
  );

  const activeDevBike = !isRacerDetail ? getActiveDevBikeForConfig(config) : null;
  let activeExtraPartTransforms: Partial<Record<DevImportedPartSlot, DevTransform3D>> =
    activeDevBike && activeDevBike.chassis === 'mtb'
      ? resolveDevBikeSlotTransforms(activeDevBike, config)
      : {};

  // Tag all stock sub-meshes deterministically
  tagSlotSubMeshes(procFrameGroup, 'frame');
  tagSlotSubMeshes(clamp, 'frame');
  tagSlotSubMeshes(clampBolt, 'frame');
  tagSlotSubMeshes(forkGroup, 'fork');
  tagSlotSubMeshes(stemGroup, 'stem');
  tagSlotSubMeshes(handlebarGroup, 'handlebar');
  tagSlotSubMeshes(leftBrakeLeverBuilt.group, 'leftBrakeLever');
  tagSlotSubMeshes(rightBrakeLeverBuilt.group, 'rightBrakeLever');
  tagSlotSubMeshes(shifterGroup, 'shifter');
  tagSlotSubMeshes(frontWheelSpinGroup, 'frontWheel');
  tagSlotSubMeshes(rearWheelSpinGroup, 'rearWheel');
  tagSlotSubMeshes(leftPedalFitGroup, 'leftPedal');
  tagSlotSubMeshes(rightPedalFitGroup, 'rightPedal');
  tagSlotSubMeshes(crankSpinGroup, 'crankset');
  tagSlotSubMeshes(saddleGroup, 'saddle');
  tagSlotSubMeshes(spMesh, 'seatpost');
  tagSlotSubMeshes(spDecal, 'seatpost');
  tagSlotSubMeshes(seatpostBaseGroup, 'seatpost');

  const _mtbSeatAnchor = new THREE.Vector3();
  const syncSaddleAndSeatpost = (
    nextFit: FitmentConfig,
    overrides?: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    const extra = overrides ?? activeExtraPartTransforms;
    const sadTx = extra.saddle;
    const spTx = extra.seatpost;

    const hideSeatpost = deletedSet.has('slot:seatpost') || deletedSet.has('slot:seatpostBase');
    const spMeshKey = spMesh.userData?.studioMeshKey ? String(spMesh.userData.studioMeshKey) : '';
    const spDecalKey = spDecal.userData?.studioMeshKey ? String(spDecal.userData.studioMeshKey) : '';
    const spCollarKey = seatpostBaseCollarMesh.userData?.studioMeshKey
      ? String(seatpostBaseCollarMesh.userData.studioMeshKey)
      : '';
    const hideShaft = hideSeatpost || Boolean(spMeshKey && deletedSet.has(spMeshKey));
    const hideDecal = hideSeatpost || Boolean(spDecalKey && deletedSet.has(spDecalKey));
    const hideCollar = hideSeatpost || Boolean(spCollarKey && deletedSet.has(spCollarKey));
    seatpostBaseGroup.visible = !hideSeatpost;
    seatpostBaseCollarMesh.visible = !hideCollar;

    saddleGroup.position.set(
      saddleBasePos.x + nextFit.saddleX + (sadTx?.pos[0] ?? 0),
      saddleBasePos.y + nextFit.saddleY + (sadTx?.pos[1] ?? 0),
      saddleBasePos.z + nextFit.saddleZ + (sadTx?.pos[2] ?? 0)
    );
    frameGroup.updateMatrix();
    _mtbSeatAnchor.copy(seatTopStub).applyMatrix4(frameGroup.matrix);
    seatpostBaseDefaultPos.copy(_mtbSeatAnchor);
    seatpostBaseGroup.position.set(
      seatpostBaseDefaultPos.x + nextFit.seatpostBaseX + (spTx?.pos[0] ?? 0),
      seatpostBaseDefaultPos.y + nextFit.seatpostBaseY + (spTx?.pos[1] ?? 0),
      seatpostBaseDefaultPos.z + nextFit.seatpostBaseZ + (spTx?.pos[2] ?? 0)
    );

    const spExtraScaleX = spTx ? Math.max(0.05, spTx.scale[0]) : 1;
    const spExtraScaleZ = spTx ? Math.max(0.05, spTx.scale[2]) : 1;

    _spDir.subVectors(saddleGroup.position, seatpostBaseGroup.position);
    const len = _spDir.length();
    if (!hideSeatpost && saddleGroup.position.y >= seatpostBaseGroup.position.y - 0.005 && len > 0.01) {
      spMesh.visible = !hideShaft;
      spMesh.position
        .copy(seatpostBaseGroup.position)
        .add(saddleGroup.position)
        .multiplyScalar(0.5);
      spMesh.scale.set(spExtraScaleX, len, spExtraScaleZ);
      spMesh.quaternion.setFromUnitVectors(_upAxis, _spDir.normalize());
      seatpostBaseCollarMesh.quaternion.copy(spMesh.quaternion);

      spDecal.visible = !hideDecal && len > 0.14;
      spDecal.position.copy(spMesh.position);
      spDecal.quaternion.copy(spMesh.quaternion);
    } else {
      spMesh.visible = false;
      spDecal.visible = false;
      seatpostBaseCollarMesh.quaternion.identity();
    }

    saddleTopLocalPos.set(
      saddleGroup.position.x,
      saddleGroup.position.y + 0.036,
      saddleGroup.position.z - 0.012
    );
  };

  syncSaddleAndSeatpost(mtbFit);

  let mountedNandorFrameGroup: THREE.Group | null = null;
  if (config.mtbFrameset === 'elves-nandor') {
    const attachNandorGlb = () => {
      if (disposedFlag) return;
      const gltf = getCachedNandorFrameGlb();
      if (!gltf) return;
      const mounted = createNandorFrameGlbAssembly(
        gltf,
        geo.bbY,
        geo.bbZ,
        disposables,
        config.mtbCustomPaint,
        customHex
      );
      procFrameGroup.visible = false;
      mountedNandorFrameGroup = mounted.frameGroup;
      tagSlotSubMeshes(mounted.frameGroup, 'frame');
      frameGroup.add(mounted.frameGroup);
      seatTopStub.copy(mounted.seatCollarLocalPos);
      syncSaddleAndSeatpost(activeMtbFit);
      applyDevDeletedPartsFn?.(activeDeletedParts);
    };

    if (getCachedNandorFrameGlb()) {
      attachNandorGlb();
    } else {
      cancelCockpitListeners.push(onNandorFrameGlbReady(attachNandorGlb));
    }
  }

  const isInsideImportedBranch = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== framePivot) {
      const k = cur.userData?.studioKind;
      if (k === 'devImported' || k === 'devImportedSub') return true;
      cur = cur.parent;
    }
    return false;
  };

  const applyStockSlotVisibility = (group: THREE.Object3D, slotKey: string) => {
    const stemDisabled = deletedSet.has(DEV_DISABLE_STEM_KEY);
    const handlebarDisabled = deletedSet.has(DEV_DISABLE_HANDLEBAR_KEY);
    const slotDeleted =
      deletedSet.has(`slot:${slotKey}`) ||
      (slotKey === 'stem' && stemDisabled) ||
      (slotKey === 'handlebar' && handlebarDisabled) ||
      (slotKey === 'seatpost' && deletedSet.has('slot:seatpostBase'));
    group.traverse((obj) => {
      if (obj === group) return;
      if (isInsideImportedBranch(obj)) return;
      if (obj.userData?.studioKind === 'cableEnd') return;
      if (obj.userData?.devHiddenByReplace) {
        obj.visible = false;
        return;
      }
      if (mountedNandorFrameGroup && obj === procFrameGroup) {
        obj.visible = false;
        return;
      }
      if (obj instanceof THREE.Mesh) {
        const partOwner = obj.userData?.studioPart ? String(obj.userData.studioPart) : slotKey;
        const effectiveSlotDeleted =
          deletedSet.has(`slot:${partOwner}`) ||
          (partOwner === 'stem' && stemDisabled) ||
          (partOwner === 'handlebar' && handlebarDisabled) ||
          ((partOwner === 'leftPedal' || partOwner === 'rightPedal') &&
            deletedSet.has('slot:pedals')) ||
          ((partOwner === 'seatpost' || partOwner === 'seatpostBase') &&
            (deletedSet.has('slot:seatpost') || deletedSet.has('slot:seatpostBase'))) ||
          (!obj.userData?.studioPart && slotDeleted);
        const meshKey = obj.userData?.studioMeshKey ? String(obj.userData.studioMeshKey) : '';
        const meshDeleted = Boolean(meshKey && deletedSet.has(meshKey));
        obj.visible = !effectiveSlotDeleted && !meshDeleted;
      }
    });
  };

  const applyDevDeletedParts = (deletedParts: string[]) => {
    activeDeletedParts = [...deletedParts];
    deletedSet = new Set(deletedParts);

    applyStockSlotVisibility(frameGroup, 'frame');
    procFrameGroup.visible = !mountedNandorFrameGroup && !deletedSet.has('slot:frame');
    applyStockSlotVisibility(forkGroup, 'fork');
    applyStockSlotVisibility(stemGroup, 'stem');
    applyStockSlotVisibility(handlebarGroup, 'handlebar');
    applyStockSlotVisibility(leftBrakeLeverBuilt.group, 'leftBrakeLever');
    applyStockSlotVisibility(rightBrakeLeverBuilt.group, 'rightBrakeLever');
    applyStockSlotVisibility(shifterGroup, 'shifter');
    applyStockSlotVisibility(frontWheelSpinGroup, 'frontWheel');
    applyStockSlotVisibility(rearWheelSpinGroup, 'rearWheel');
    applyStockSlotVisibility(crankSpinGroup, 'crankset');
    applyStockSlotVisibility(leftPedalFitGroup, 'leftPedal');
    applyStockSlotVisibility(rightPedalFitGroup, 'rightPedal');
    applyStockSlotVisibility(saddleGroup, 'saddle');
    applyStockSlotVisibility(seatpostBaseGroup, 'seatpost');
    syncSaddleAndSeatpost(activeMtbFit);

    const hideChain = deletedSet.has('slot:chain');
    chainInstancedMesh.visible = !hideChain;
    innerChainInstancedMesh.visible = !hideChain;
    xtDerailleur.root.visible = !hideChain;
    rearCaliperBuilt.group.visible = !deletedSet.has('slot:frame');

    const stemDisabled = deletedSet.has(DEV_DISABLE_STEM_KEY);
    const handlebarDisabled = deletedSet.has(DEV_DISABLE_HANDLEBAR_KEY);
    framePivot.traverse((obj) => {
      const kind = obj.userData?.studioKind;
      const customCat = obj.userData?.customPartCategory;
      const disabledByCockpit =
        (customCat === 'stem' && stemDisabled) ||
        (customCat === 'handlebar' && handlebarDisabled);
      if (kind === 'devImported' && obj.userData?.devPartId) {
        obj.visible = !deletedSet.has(`imported:${String(obj.userData.devPartId)}`) && !disabledByCockpit;
      } else if (kind === 'devImportedSub' && (customCat === 'stem' || customCat === 'handlebar')) {
        obj.visible = !disabledByCockpit;
      }
    });
    syncMtbCables();
  };
  applyDevDeletedPartsFn = applyDevDeletedParts;

  const applySlotTransformOverride = (
    obj: THREE.Object3D,
    baseRotDeg: [number, number, number],
    baseScale: [number, number, number],
    tx?: DevTransform3D
  ) => {
    const rx = baseRotDeg[0] + (tx ? tx.rot[0] : 0);
    const ry = baseRotDeg[1] + (tx ? tx.rot[1] : 0);
    const rz = baseRotDeg[2] + (tx ? tx.rot[2] : 0);
    const sx = Math.max(0.05, baseScale[0] * (tx ? Math.max(0.05, tx.scale[0]) : 1));
    const sy = Math.max(0.05, baseScale[1] * (tx ? Math.max(0.05, tx.scale[1]) : 1));
    const sz = Math.max(0.05, baseScale[2] * (tx ? Math.max(0.05, tx.scale[2]) : 1));
    obj.rotation.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz)
    );
    obj.scale.set(sx, sy, sz);
  };

  const applyAllSlotTransformOverrides = (
    nextFit: FitmentConfig,
    overrides: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    applySlotTransformOverride(frameGroup, [0, 0, 0], [1, 1, 1], overrides.frame);
    applySlotTransformOverride(
      forkGroup,
      [nextFit.forkRotX, nextFit.forkRotY, nextFit.forkRotZ],
      [Math.max(0.05, nextFit.forkScaleX), Math.max(0.05, nextFit.forkScaleY), Math.max(0.05, nextFit.forkScaleZ)],
      overrides.fork
    );
    applySlotTransformOverride(
      stemGroup,
      [nextFit.stemRotX, nextFit.stemRotY, nextFit.stemRotZ],
      [Math.max(0.05, nextFit.stemScaleX), Math.max(0.05, nextFit.stemScaleY), Math.max(0.05, nextFit.stemScaleZ)],
      overrides.stem
    );
    applySlotTransformOverride(
      handlebarGroup,
      [nextFit.handlebarRotX, nextFit.handlebarRotY, nextFit.handlebarRotZ],
      [1, 1, 1],
      overrides.handlebar
    );
    applySlotTransformOverride(frontWheelGroup, [0, 0, 0], [1, 1, 1], overrides.frontWheel);
    applySlotTransformOverride(rearWheelGroup, [0, 0, 0], [1, 1, 1], overrides.rearWheel);
    applySlotTransformOverride(crankGroup, [0, 0, 0], [1, 1, 1], overrides.crankset);
    applySlotTransformOverride(leftPedalFitGroup, [0, 0, 0], [1, 1, 1], overrides.leftPedal);
    applySlotTransformOverride(rightPedalFitGroup, [0, 0, 0], [1, 1, 1], overrides.rightPedal);
    applySlotTransformOverride(pedalsFitGroup, [0, 0, 0], [1, 1, 1], overrides.pedals);
    applySlotTransformOverride(saddleGroup, [0, 0, 0], [1, 1, 1], overrides.saddle);
    applySlotTransformOverride(seatpostBaseGroup, [0, 0, 0], [1, 1, 1], overrides.seatpost);
    applySlotTransformOverride(
      leftBrakeLeverBuilt.group,
      [nextFit.leftBrakeLeverRotX, nextFit.leftBrakeLeverRotY, nextFit.leftBrakeLeverRotZ],
      [1, 1, 1],
      overrides.leftBrakeLever
    );
    applySlotTransformOverride(
      rightBrakeLeverBuilt.group,
      [nextFit.rightBrakeLeverRotX, nextFit.rightBrakeLeverRotY, nextFit.rightBrakeLeverRotZ],
      [1, 1, 1],
      overrides.rightBrakeLever
    );
    applySlotTransformOverride(
      shifterGroup,
      [nextFit.shifterRotX, nextFit.shifterRotY, nextFit.shifterRotZ],
      [1, 1, 1],
      overrides.shifter
    );
  };

  const applyMtbPositionsAndOverrides = (
    nextFit: FitmentConfig,
    overrides: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    const nextPx = nextFit.forkPivotX ?? 0;
    const nextPy = nextFit.forkPivotY ?? 0;
    const nextPz = nextFit.forkPivotZ ?? 0;
    frontForkPivot.position.set(
      forkPivotBasePos.x + nextPx,
      forkPivotBasePos.y + nextPy,
      forkPivotBasePos.z + nextPz
    );
    _pivotRotEuler.set(
      THREE.MathUtils.degToRad(nextFit.forkPivotRotX ?? 0),
      THREE.MathUtils.degToRad(nextFit.forkPivotRotY ?? 0),
      THREE.MathUtils.degToRad(nextFit.forkPivotRotZ ?? 0)
    );
    steererAxis.copy(baseSteererAxis).applyEuler(_pivotRotEuler).normalize();

    const frPos = overrides.frame?.pos;
    frameGroup.position.set(
      nextFit.frameX + (frPos?.[0] ?? 0),
      nextFit.frameY + (frPos?.[1] ?? 0),
      nextFit.frameZ + (frPos?.[2] ?? 0)
    );
    const fkPos = overrides.fork?.pos;
    forkGroup.position.set(
      nextFit.forkX - nextPx + (fkPos?.[0] ?? 0),
      nextFit.forkY - nextPy + (fkPos?.[1] ?? 0),
      nextFit.forkZ - nextPz + (fkPos?.[2] ?? 0)
    );
    const fwPos = overrides.frontWheel?.pos;
    frontWheelGroup.position.set(
      frontWheelBasePos.x - nextPx + nextFit.frontWheelX + (fwPos?.[0] ?? 0),
      frontWheelBasePos.y - nextPy + nextFit.frontWheelY + (fwPos?.[1] ?? 0),
      frontWheelBasePos.z - nextPz + nextFit.frontWheelZ + (fwPos?.[2] ?? 0)
    );
    const rwPos = overrides.rearWheel?.pos;
    rearWheelGroup.position.set(
      rearWheelBasePos.x + nextFit.rearWheelX + (rwPos?.[0] ?? 0),
      rearWheelBasePos.y + nextFit.rearWheelY + (rwPos?.[1] ?? 0),
      rearWheelBasePos.z + nextFit.rearWheelZ + (rwPos?.[2] ?? 0)
    );
    const crPos = overrides.crankset?.pos;
    crankGroup.position.set(
      crankBasePos.x + nextFit.crankX + (crPos?.[0] ?? 0),
      crankBasePos.y + nextFit.crankY + (crPos?.[1] ?? 0),
      crankBasePos.z + nextFit.crankZ + (crPos?.[2] ?? 0)
    );
    const stPos = overrides.stem?.pos;
    stemGroup.position.set(
      stemBasePos.x - nextPx + nextFit.stemX + (stPos?.[0] ?? 0),
      stemBasePos.y - nextPy + nextFit.stemY + (stPos?.[1] ?? 0),
      stemBasePos.z - nextPz + nextFit.stemZ + (stPos?.[2] ?? 0)
    );
    const hbPos = overrides.handlebar?.pos;
    handlebarGroup.position.set(
      handlebarBasePos.x - nextPx + nextFit.stemX + nextFit.handlebarX + (hbPos?.[0] ?? 0),
      handlebarBasePos.y - nextPy + nextFit.stemY + nextFit.handlebarY + (hbPos?.[1] ?? 0),
      handlebarBasePos.z - nextPz + nextFit.stemZ + nextFit.handlebarZ + (hbPos?.[2] ?? 0)
    );
    const llPos = overrides.leftBrakeLever?.pos;
    leftBrakeLeverBuilt.group.position.set(
      leftLeverBasePos.x + nextFit.leftBrakeLeverX + (llPos?.[0] ?? 0),
      leftLeverBasePos.y + nextFit.leftBrakeLeverY + (llPos?.[1] ?? 0),
      leftLeverBasePos.z + nextFit.leftBrakeLeverZ + (llPos?.[2] ?? 0)
    );
    const rlPos = overrides.rightBrakeLever?.pos;
    rightBrakeLeverBuilt.group.position.set(
      rightLeverBasePos.x + nextFit.rightBrakeLeverX + (rlPos?.[0] ?? 0),
      rightLeverBasePos.y + nextFit.rightBrakeLeverY + (rlPos?.[1] ?? 0),
      rightLeverBasePos.z + nextFit.rightBrakeLeverZ + (rlPos?.[2] ?? 0)
    );
    const shPos = overrides.shifter?.pos;
    shifterGroup.position.set(
      shifterBasePos.x + nextFit.shifterX + (shPos?.[0] ?? 0),
      shifterBasePos.y + nextFit.shifterY + (shPos?.[1] ?? 0),
      shifterBasePos.z + nextFit.shifterZ + (shPos?.[2] ?? 0)
    );

    const lpPos = overrides.leftPedal?.pos;
    leftPedalFitGroup.position.set(lpPos?.[0] ?? 0, lpPos?.[1] ?? 0, lpPos?.[2] ?? 0);
    const rpPos = overrides.rightPedal?.pos;
    rightPedalFitGroup.position.set(rpPos?.[0] ?? 0, rpPos?.[1] ?? 0, rpPos?.[2] ?? 0);
    const pdsPos = overrides.pedals?.pos;
    pedalsFitGroup.position.set(pdsPos?.[0] ?? 0, pdsPos?.[1] ?? 0, pdsPos?.[2] ?? 0);

    applyAllSlotTransformOverrides(nextFit, overrides);
    syncSaddleAndSeatpost(nextFit, overrides);
    activeCrankOffset.x = nextFit.crankX + (crPos?.[0] ?? 0);
    activeCrankOffset.y = nextFit.crankY + (crPos?.[1] ?? 0);
    activeCrankOffset.z = nextFit.crankZ + (crPos?.[2] ?? 0);
    activeRearWheelOffset.x = nextFit.rearWheelX + (rwPos?.[0] ?? 0);
    activeRearWheelOffset.y = nextFit.rearWheelY + (rwPos?.[1] ?? 0);
    activeRearWheelOffset.z = nextFit.rearWheelZ + (rwPos?.[2] ?? 0);

    rearAxleCenterLocal.copy(rearWheelGroup.position);
    standPivotGroup.position.copy(rearAxleCenterLocal);
    standCounterGroup.position.copy(rearAxleCenterLocal).negate();
  };

  if (Object.keys(activeExtraPartTransforms).length > 0) {
    applyMtbPositionsAndOverrides(activeMtbFit, activeExtraPartTransforms);
    chainLoops = buildChainLoopsForOffsets();
    refLoop = chainLoops[MTB_DEFAULT_COG_INDEX];
    activeLayout = computeFixedPitchChainLayout(
      refLoop.totalLength,
      FIXED_CHAIN_LINK_PITCH,
      16,
      MAX_CHAIN_LINK_PAIRS
    );
  }

  if (!isRacerDetail) {
    const slotParents: Record<DevImportedPartSlot, THREE.Object3D> = {
      frame: frameGroup,
      fork: forkGroup,
      handlebar: handlebarGroup,
      stem: stemGroup,
      frontWheel: frontWheelSpinGroup,
      rearWheel: rearWheelSpinGroup,
      crankset: crankSpinGroup,
      leftPedal: leftPedalFitGroup,
      rightPedal: rightPedalFitGroup,
      pedals: pedalsFitGroup,
      saddle: saddleGroup,
      seatpost: seatpostBaseGroup,
      leftBrakeLever: leftBrakeLeverBuilt.group,
      rightBrakeLever: rightBrakeLeverBuilt.group,
      shifter: shifterGroup,
      accessory: framePivot,
    };

    if (activeDevBike && activeDevBike.chassis === 'mtb') {
      const cancelDevParts = mountDevBikeImportedParts(
        activeDevBike,
        slotParents,
        disposables,
        undefined,
        config
      );
      cancelCockpitListeners.push(cancelDevParts);
    }

    const cancelCustomCatalogParts = mountSelectedCustomPartsForConfig(
      config,
      slotParents,
      disposables,
      () => {
        applyDevDeletedPartsFn?.(activeDeletedParts);
      }
    );
    cancelCockpitListeners.push(cancelCustomCatalogParts);

    if (activeDevBike && activeDevBike.chassis === 'mtb') {
      const initDeleted = getDevBikeEffectiveDeletedParts(activeDevBike);
      if (initDeleted.length > 0) {
        applyDevDeletedParts(initDeleted);
      }
    }
  }

  let visualCogFloat = MTB_DEFAULT_COG_INDEX;
  let lastUpdateSec = 0;
  let lastFrontSpin = 0;
  let lastRearSpin = 0;
  let lastCrankAngle = 0.35;
  let lastSteerAngle = 0;
  let lastActiveCog = MTB_DEFAULT_COG_INDEX;
  let lastTargetCog = MTB_DEFAULT_COG_INDEX;

  let activeMtbSlack = chainSlack;
  const updateDrivetrain = (
    frontWheelSpinAngle: number,
    rearWheelSpinAngle: number,
    crankAngle: number,
    steerAngle: number,
    elapsedSec = 0,
    activeCogIndex = MTB_DEFAULT_COG_INDEX,
    targetCogIndex = activeCogIndex,
    skipChainLinksOrMotion: boolean | ChainMotionState = false,
    motionArg?: ChainMotionState
  ) => {
    const motion = typeof skipChainLinksOrMotion === 'object' && skipChainLinksOrMotion !== null ? skipChainLinksOrMotion : motionArg;
    const skipChainLinks = typeof skipChainLinksOrMotion === 'boolean' ? skipChainLinksOrMotion : false;
    const dtFrame = motion?.dt ?? Math.max(0.001, Math.min(0.1, elapsedSec - lastUpdateSec || 0.016));
    const crankDelta = crankAngle - lastCrankAngle;
    const wheelDelta = rearWheelSpinAngle - lastRearSpin;
    const inferredMotion: ChainMotionState = motion ?? {
      isPedaling: Math.abs(crankDelta) > 0.002,
      isStationary: Math.abs(crankDelta) <= 0.002 && Math.abs(wheelDelta) <= 0.003,
      crankDelta,
      dt: dtFrame,
    };
    activeMtbSlack = stepChainSlack(
      activeMtbSlack,
      chainSlack,
      inferredMotion.dt ?? dtFrame,
      inferredMotion
    );

    lastFrontSpin = frontWheelSpinAngle;
    lastRearSpin = rearWheelSpinAngle;
    lastCrankAngle = crankAngle;
    lastSteerAngle = steerAngle;
    lastActiveCog = activeCogIndex;
    lastTargetCog = targetCogIndex;
    lastUpdateSec = elapsedSec;

    const engagedCog = clampMtbCogIndex(activeCogIndex);
    const queuedCog = clampMtbCogIndex(targetCogIndex);
    visualCogFloat = THREE.MathUtils.damp(visualCogFloat, engagedCog, 24, dtFrame);
    if (Math.abs(visualCogFloat - engagedCog) < 0.004) {
      visualCogFloat = engagedCog;
    }

    frontForkPivot.quaternion.setFromAxisAngle(steererAxis, steerAngle);
    frontWheelSpinGroup.rotation.x = -frontWheelSpinAngle;
    rearWheelSpinGroup.rotation.x = -rearWheelSpinAngle;

    crankSpinGroup.rotation.x = -crankAngle;
    leftPedalGroup.rotation.x = crankAngle;
    rightPedalGroup.rotation.x = crankAngle;

    if (tailLightMat) {
      tailLightMat.emissiveIntensity = Math.sin(elapsedSec * 14) > 0 ? 2.6 : 0.45;
    }

    // Subtle cable preload tension on derailleur cage when shifter is clicked while stationary
    const preloadNudge =
      queuedCog === engagedCog ? 0 : Math.sign(queuedCog - engagedCog) * 0.22;
    const xtCogFloat = Math.max(
      0,
      Math.min(MTB_CASSETTE_SPROCKETS.length - 1, visualCogFloat + preloadNudge)
    );

    const xtPose = computeXtDerailleurPose(
      xtCogFloat,
      geo.rearAxleZ + activeRearWheelOffset.z,
      geo.axleY + activeRearWheelOffset.y,
      geo.chainLineX + activeRearWheelOffset.x,
      activeMtbSlack
    );
    xtDerailleur.parallelogramGroup.position.set(
      xtPose.lateralX,
      xtPose.guidePulley.y,
      xtPose.guidePulley.z
    );
    xtDerailleur.cageGroup.rotation.x = xtPose.cagePivotAngle;
    const pulleySpin = rearWheelSpinAngle * 1.4;
    xtDerailleur.guidePulley.rotation.x = pulleySpin;
    xtDerailleur.tensionPulley.rotation.x = -pulleySpin;

    _xtPB.set(
      xtPose.lateralX + 0.008,
      xtPose.guidePulley.y + 0.022,
      xtPose.guidePulley.z + 0.012
    );
    _xtLinkDir.subVectors(_xtPB, xtDerailleur.bKnucklePos);
    const linkLen = Math.max(0.005, _xtLinkDir.length());
    xtDerailleur.linkMesh.position.addVectors(xtDerailleur.bKnucklePos, _xtPB).multiplyScalar(0.5);
    xtDerailleur.linkMesh.scale.set(1, linkLen, 1);
    xtDerailleur.linkMesh.quaternion.setFromUnitVectors(_upAxis, _xtLinkDir.normalize());

    if (!skipChainLinks) {
      // Physical chain stays strictly on engagedCog (visualCogFloat) — never jumps unless cranks turn
      const lo = Math.floor(visualCogFloat);
      const hi = Math.min(MTB_CASSETTE_SPROCKETS.length - 1, lo + 1);
      const frac = visualCogFloat - lo;
      const loopLo = chainLoops[lo];
      const loopHi = chainLoops[hi];
      const chainTravel = frontR * crankAngle;
      const cogLayout = computeFixedPitchChainLayout(
        loopLo.totalLength,
        FIXED_CHAIN_LINK_PITCH,
        16,
        MAX_CHAIN_LINK_PAIRS
      );
      const linkCount = cogLayout.chainLinkCount;

      let outerIdx = 0;
      let innerIdx = 0;
      for (let i = 0; i < linkCount; i++) {
        const fracIdx = i / linkCount;
        sampleMtbChainLoop(loopLo, fracIdx * loopLo.totalLength + chainTravel, _sampleLo, activeMtbSlack);
        if (frac > 0.002 && lo !== hi) {
          sampleMtbChainLoop(loopHi, fracIdx * loopHi.totalLength + chainTravel, _sampleHi, activeMtbSlack);
          _dummyPos.set(
            THREE.MathUtils.lerp(_sampleLo.x, _sampleHi.x, frac),
            THREE.MathUtils.lerp(_sampleLo.y, _sampleHi.y, frac),
            THREE.MathUtils.lerp(_sampleLo.z, _sampleHi.z, frac)
          );
          const angle = THREE.MathUtils.lerp(_sampleLo.tangentAngle, _sampleHi.tangentAngle, frac);
          _dummyEuler.set(-angle, 0, 0);
        } else {
          _dummyPos.set(_sampleLo.x, _sampleLo.y, _sampleLo.z);
          _dummyEuler.set(-_sampleLo.tangentAngle, 0, 0);
        }
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        if (i % 2 === 0 && outerIdx < MAX_CHAIN_LINK_PAIRS) {
          chainInstancedMesh.setMatrixAt(outerIdx++, _dummyMat);
        } else if (innerIdx < MAX_CHAIN_LINK_PAIRS) {
          innerChainInstancedMesh.setMatrixAt(innerIdx++, _dummyMat);
        }
      }
      chainInstancedMesh.count = outerIdx;
      innerChainInstancedMesh.count = innerIdx;
      chainInstancedMesh.instanceMatrix.needsUpdate = true;
      innerChainInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    const cosA = Math.cos(crankAngle);
    const sinA = Math.sin(crankAngle);
    crankGroup.updateMatrix();
    _pedalTmp
      .set(
        geo.pedalStanceX + rightPedalFitGroup.position.x,
        -geo.crankLength * sinA + rightPedalFitGroup.position.y,
        -geo.crankLength * cosA + rightPedalFitGroup.position.z
      )
      .applyMatrix4(crankGroup.matrix);
    rightPedalLocalPos.set(_pedalTmp.x, _pedalTmp.y + 0.025, _pedalTmp.z);
    _pedalTmp
      .set(
        -geo.pedalStanceX + leftPedalFitGroup.position.x,
        geo.crankLength * sinA + leftPedalFitGroup.position.y,
        geo.crankLength * cosA + leftPedalFitGroup.position.z
      )
      .applyMatrix4(crankGroup.matrix);
    leftPedalLocalPos.set(_pedalTmp.x, _pedalTmp.y + 0.025, _pedalTmp.z);

    frontForkPivot.updateMatrix();
    handlebarGroup.updateMatrix();
    _gripLocalMat.multiplyMatrices(frontForkPivot.matrix, handlebarGroup.matrix);
    _gripTmp.set(gripLocalX, gripLocalY, gripLocalZ).applyMatrix4(_gripLocalMat);
    rightGripLocalPos.copy(_gripTmp);
    _gripTmp.set(-gripLocalX, gripLocalY, gripLocalZ).applyMatrix4(_gripLocalMat);
    leftGripLocalPos.copy(_gripTmp);

    syncMtbCables();
  };

  updateDrivetrain(0, 0, 0.35, 0, 0, MTB_DEFAULT_COG_INDEX, MTB_DEFAULT_COG_INDEX);

  const studioHandles: BikeStudioHandles = {
    frameGroup,
    frontWheelGroup,
    rearWheelGroup,
    frontWheelSpinGroup,
    rearWheelSpinGroup,
    crankGroup,
    leftPedalGroup: leftPedalFitGroup,
    leftPedalBasePos,
    rightPedalGroup: rightPedalFitGroup,
    rightPedalBasePos,
    pedalsGroup: pedalsFitGroup,
    pedalsBasePos,
    saddleGroup,
    seatpostBaseGroup,
    stemGroup,
    forkPivotGroup: frontForkPivot,
    forkPivotBasePos,
    steererAxisBase: baseSteererAxis,
    steererAxisActive: steererAxis,
    forkGroup,
    handlebarGroup,
    leftBrakeLeverGroup: leftBrakeLeverBuilt.group,
    rightBrakeLeverGroup: rightBrakeLeverBuilt.group,
    shifterGroup,
    frontWheelBasePos,
    rearWheelBasePos,
    crankBasePos,
    saddleBasePos,
    seatpostBaseDefaultPos,
    stemBasePos,
    forkBasePos,
    handlebarBasePos,
    leftBrakeLeverBasePos: leftLeverBasePos.clone(),
    rightBrakeLeverBasePos: rightLeverBasePos.clone(),
    shifterBasePos: shifterBasePos.clone(),
    cableEnds,
    tubes: {},
    primitives: studioPrimitives,
    barGroup: studioBarGroup,
    baseBarPivot: studioBaseBarPivot,
    barPrimitives: studioBarPrimitives,
    cogGroup,
    cogBasePos,
    standPivotGroup,
    rearAxleCenterLocal,
  };

  const applyCableEndFitment = (
    key: CableEndKey,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number
  ) => {
    const h = cableEnds[key];
    if (!h) return;
    h.group.position.set(h.basePos.x + x, h.basePos.y + y, h.basePos.z + z);
    h.group.rotation.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz)
    );
  };

  const builtObj: BuiltTrackBike = {
    root,
    framePivot,
    frontForkPivot,
    frontWheelGroup,
    rearWheelGroup,
    crankGroup,
    leftPedalGroup,
    rightPedalGroup,
    chainInstancedMesh,
    innerChainInstancedMesh,
    chainLoop: refLoop,
    chainLinkCount: activeLayout.chainLinkCount,
    leftPedalLocalPos,
    rightPedalLocalPos,
    leftGripLocalPos,
    rightGripLocalPos,
    saddleTopLocalPos,
    tailLightMat,
    studioHandles,
    applyDevDeletedParts,
    updateFitmentPreview: (
      nextFit: FitmentConfig,
      extraPartTransforms?: Partial<Record<DevImportedPartSlot, DevTransform3D>>
    ) => {
      activeMtbFit = { ...nextFit };
      root.position.y = activeMtbFit.groundOffset ?? 0;
      standPivotGroup.rotation.x = THREE.MathUtils.degToRad(activeMtbFit.standPitch ?? 0);
      if (extraPartTransforms !== undefined) {
        activeExtraPartTransforms = extraPartTransforms;
      }
      applyMtbPositionsAndOverrides(activeMtbFit, activeExtraPartTransforms);
      applyCableEndFitment('frontCableStart', nextFit.frontCableStartX, nextFit.frontCableStartY, nextFit.frontCableStartZ, nextFit.frontCableStartRotX ?? 0, nextFit.frontCableStartRotY ?? 0, nextFit.frontCableStartRotZ ?? 0);
      applyCableEndFitment('frontCableEnd', nextFit.frontCableEndX, nextFit.frontCableEndY, nextFit.frontCableEndZ, nextFit.frontCableEndRotX ?? 0, nextFit.frontCableEndRotY ?? 0, nextFit.frontCableEndRotZ ?? 0);
      applyCableEndFitment('rearBrakeHeadStart', nextFit.rearBrakeHeadStartX, nextFit.rearBrakeHeadStartY, nextFit.rearBrakeHeadStartZ, nextFit.rearBrakeHeadStartRotX ?? 0, nextFit.rearBrakeHeadStartRotY ?? 0, nextFit.rearBrakeHeadStartRotZ ?? 0);
      applyCableEndFitment('rearBrakeHeadEnd', nextFit.rearBrakeHeadEndX, nextFit.rearBrakeHeadEndY, nextFit.rearBrakeHeadEndZ, nextFit.rearBrakeHeadEndRotX ?? 0, nextFit.rearBrakeHeadEndRotY ?? 0, nextFit.rearBrakeHeadEndRotZ ?? 0);
      applyCableEndFitment('rearBrakeTailStart', nextFit.rearBrakeTailStartX, nextFit.rearBrakeTailStartY, nextFit.rearBrakeTailStartZ, nextFit.rearBrakeTailStartRotX ?? 0, nextFit.rearBrakeTailStartRotY ?? 0, nextFit.rearBrakeTailStartRotZ ?? 0);
      applyCableEndFitment('rearBrakeTailEnd', nextFit.rearBrakeTailEndX, nextFit.rearBrakeTailEndY, nextFit.rearBrakeTailEndZ, nextFit.rearBrakeTailEndRotX ?? 0, nextFit.rearBrakeTailEndRotY ?? 0, nextFit.rearBrakeTailEndRotZ ?? 0);
      applyCableEndFitment('shiftHeadStart', nextFit.shiftHeadStartX, nextFit.shiftHeadStartY, nextFit.shiftHeadStartZ, nextFit.shiftHeadStartRotX ?? 0, nextFit.shiftHeadStartRotY ?? 0, nextFit.shiftHeadStartRotZ ?? 0);
      applyCableEndFitment('shiftHeadEnd', nextFit.shiftHeadEndX, nextFit.shiftHeadEndY, nextFit.shiftHeadEndZ, nextFit.shiftHeadEndRotX ?? 0, nextFit.shiftHeadEndRotY ?? 0, nextFit.shiftHeadEndRotZ ?? 0);
      applyCableEndFitment('shiftTailStart', nextFit.shiftTailStartX, nextFit.shiftTailStartY, nextFit.shiftTailStartZ, nextFit.shiftTailStartRotX ?? 0, nextFit.shiftTailStartRotY ?? 0, nextFit.shiftTailStartRotZ ?? 0);
      applyCableEndFitment('shiftTailEnd', nextFit.shiftTailEndX, nextFit.shiftTailEndY, nextFit.shiftTailEndZ, nextFit.shiftTailEndRotX ?? 0, nextFit.shiftTailEndRotY ?? 0, nextFit.shiftTailEndRotZ ?? 0);

      chainLoops = buildChainLoopsForOffsets();
      refLoop = chainLoops[MTB_DEFAULT_COG_INDEX];
      activeLayout = computeFixedPitchChainLayout(
        refLoop.totalLength,
        FIXED_CHAIN_LINK_PITCH,
        16,
        MAX_CHAIN_LINK_PAIRS
      );
      builtObj.chainLoop = refLoop;
      builtObj.chainLinkCount = activeLayout.chainLinkCount;
      updateDrivetrain(
        lastFrontSpin,
        lastRearSpin,
        lastCrankAngle,
        lastSteerAngle,
        lastUpdateSec,
        lastActiveCog,
        lastTargetCog,
        false
      );
    },
    updateDrivetrain,
    dispose: () => {
      disposedFlag = true;
      for (const cancel of cancelCockpitListeners) cancel();
      cancelCockpitListeners.length = 0;
      for (const d of disposables) d.dispose();
    },
  };

  return builtObj;
}
