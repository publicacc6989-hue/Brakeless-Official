import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { DevCharacterRigConfig } from './devStudioTypes';
import { createDefaultDevCharacterRigConfig } from './devStudioMath';
import type { Vec3Like } from './ik';
import { ensureSmoothMaterials, loadSmoothGlb } from './smoothShading';
import {
  type CharacterVariantId,
  getCharacterVariantModelUrl,
  normalizeCharacterVariantId,
} from './types';

/**
 * Uniform base scale converting raw Cyclist GLB stature (~1.83m after node 0.01 scale)
 * into realistic ~1.74m cyclist stature in framePivot coordinates.
 */
export const JAYJO_BASE_SCALE = 0.95;

/** Vertical center offset in raw meter space so pelvis centers near y=0 before Y180 bake. */
const CYCLIST_CENTER_Y = 0.9;

/** Foot sole offset below ankle center at scale 1.0 (measured from Cyclist sole y = -0.855 vs ankle y = -0.774). */
export const JAYJO_BASE_ANKLE_TO_SOLE = 0.081;

// Measured rest joint centers in post-center, post-Y180, JAYJO_BASE_SCALE=0.95 meters
const REST_PELVIS: readonly [number, number, number] = [0, -0.019, -0.005];
const REST_SPINE_MID: readonly [number, number, number] = [0, 0.19, -0.028];
const REST_CHEST_MID: readonly [number, number, number] = [0, 0.418, -0.034];
const REST_NECK: readonly [number, number, number] = [0, 0.6365, -0.034];
const REST_HEAD_TOP: readonly [number, number, number] = [0, 0.8835, -0.025];

const REST_SHOULDER_L: readonly [number, number, number] = [-0.1805, 0.527, 0.055];
const REST_SHOULDER_R: readonly [number, number, number] = [0.1805, 0.527, 0.055];
const REST_ELBOW_L: readonly [number, number, number] = [-0.437, 0.534, 0.065];
const REST_ELBOW_R: readonly [number, number, number] = [0.437, 0.534, 0.065];
const REST_WRIST_L: readonly [number, number, number] = [-0.686, 0.543, 0.055];
const REST_WRIST_R: readonly [number, number, number] = [0.686, 0.543, 0.055];
const REST_HAND_END_L: readonly [number, number, number] = [-0.836, 0.546, 0.054];
const REST_HAND_END_R: readonly [number, number, number] = [0.836, 0.546, 0.054];

const REST_HIP_L: readonly [number, number, number] = [-0.093, -0.02, -0.005];
const REST_HIP_R: readonly [number, number, number] = [0.093, -0.02, -0.005];
const REST_KNEE_L: readonly [number, number, number] = [-0.094, -0.399, 0.013];
const REST_KNEE_R: readonly [number, number, number] = [0.094, -0.399, 0.013];
const REST_ANKLE_L: readonly [number, number, number] = [-0.117, -0.774, -0.01];
const REST_ANKLE_R: readonly [number, number, number] = [0.117, -0.774, -0.01];
const REST_TOE_L: readonly [number, number, number] = [-0.138, -0.836, -0.15];
const REST_TOE_R: readonly [number, number, number] = [0.138, -0.836, -0.15];

const NECK_HEAD_SPLIT_Y = 0.635;

const enum JayJoBoneIdx {
  PELVIS = 0,
  WAIST = 1,
  CHEST = 2,
  HEAD = 3,
  THIGH_L = 4,
  CALF_L = 5,
  FOOT_L = 6,
  THIGH_R = 7,
  CALF_R = 8,
  FOOT_R = 9,
  UPPER_ARM_L = 10,
  FOREARM_L = 11,
  HAND_L = 12,
  UPPER_ARM_R = 13,
  FOREARM_R = 14,
  HAND_R = 15,
  COUNT = 16,
}

interface BoneRestSpec {
  name: string;
  start: readonly [number, number, number];
  end: readonly [number, number, number];
  poleHint: readonly [number, number, number];
}

const BONE_REST_SPECS: readonly BoneRestSpec[] = [
  { name: 'pelvis', start: REST_PELVIS, end: REST_SPINE_MID, poleHint: [0, 0, -1] },
  { name: 'waist', start: REST_SPINE_MID, end: REST_CHEST_MID, poleHint: [0, 0, -1] },
  { name: 'chest', start: REST_CHEST_MID, end: REST_NECK, poleHint: [0, 0, -1] },
  { name: 'head', start: REST_NECK, end: REST_HEAD_TOP, poleHint: [0, 0, -1] },
  { name: 'thighL', start: REST_HIP_L, end: REST_KNEE_L, poleHint: [0, 0, -1] },
  { name: 'calfL', start: REST_KNEE_L, end: REST_ANKLE_L, poleHint: [0, 0, -1] },
  { name: 'footL', start: REST_ANKLE_L, end: REST_TOE_L, poleHint: [0, 1, 0] },
  { name: 'thighR', start: REST_HIP_R, end: REST_KNEE_R, poleHint: [0, 0, -1] },
  { name: 'calfR', start: REST_KNEE_R, end: REST_ANKLE_R, poleHint: [0, 0, -1] },
  { name: 'footR', start: REST_ANKLE_R, end: REST_TOE_R, poleHint: [0, 1, 0] },
  { name: 'upperArmL', start: REST_SHOULDER_L, end: REST_ELBOW_L, poleHint: [0, 0, 1] },
  { name: 'forearmL', start: REST_ELBOW_L, end: REST_WRIST_L, poleHint: [0, 0, 1] },
  { name: 'handL', start: REST_WRIST_L, end: REST_HAND_END_L, poleHint: [0, 0, 1] },
  { name: 'upperArmR', start: REST_SHOULDER_R, end: REST_ELBOW_R, poleHint: [0, 0, 1] },
  { name: 'forearmR', start: REST_ELBOW_R, end: REST_WRIST_R, poleHint: [0, 0, 1] },
  { name: 'handR', start: REST_WRIST_R, end: REST_HAND_END_R, poleHint: [0, 0, 1] },
];

function dist3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

const REST_PELVIS_SEG_LEN = dist3(REST_PELVIS, REST_SPINE_MID);
const REST_WAIST_SEG_LEN = dist3(REST_SPINE_MID, REST_CHEST_MID);
const REST_CHEST_SEG_LEN = dist3(REST_CHEST_MID, REST_NECK);
const REST_SPINE_SEG_SUM = REST_PELVIS_SEG_LEN + REST_WAIST_SEG_LEN + REST_CHEST_SEG_LEN;

export const SPINE_SEG_RATIOS: readonly [number, number, number] = [
  REST_PELVIS_SEG_LEN / REST_SPINE_SEG_SUM,
  REST_WAIST_SEG_LEN / REST_SPINE_SEG_SUM,
  REST_CHEST_SEG_LEN / REST_SPINE_SEG_SUM,
];
export const SPINE_WAIST_BEND_SHARE = 0.45;
export const SPINE_CHEST_BEND_SHARE = 1.0;
/** Max combined head displacement radius (at overallScale = 1) so the neck stretches only slightly */
export const MAX_HEAD_OFFSET_MAG_M = 0.06;
const CHEST_HEAD_FOLLOW = 0.4;
const CHEST_NECK_STRETCH_MIN = 0.94;
const CHEST_NECK_STRETCH_MAX = 1.1;

export interface BentSpineSample {
  y: number;
  z: number;
  angle: number;
}

/**
 * Maps a local torso point (y along spine up, z along back/front) onto the 3-segment curved spine
 * rotated around local +X (positive bendRad arches/bends upward, negative bends downward).
 */
export function evaluateBentSpineLocal(
  y: number,
  z: number,
  spineLen: number,
  bendRad: number,
  out: BentSpineSample
): BentSpineSample {
  if (Math.abs(bendRad) < 1e-5 || spineLen <= 1e-5) {
    out.y = y;
    out.z = z;
    out.angle = 0;
    return out;
  }
  const l0 = spineLen * SPINE_SEG_RATIOS[0];
  const l1 = spineLen * SPINE_SEG_RATIOS[1];
  if (y <= l0) {
    out.y = y;
    out.z = z;
    out.angle = 0;
    return out;
  }
  const a1 = bendRad * SPINE_WAIST_BEND_SHARE;
  const c1 = Math.cos(a1);
  const s1 = Math.sin(a1);
  if (y <= l0 + l1) {
    const u = y - l0;
    out.y = l0 + u * c1 - z * s1;
    out.z = u * s1 + z * c1;
    out.angle = a1;
    return out;
  }
  const a2 = bendRad * SPINE_CHEST_BEND_SHARE;
  const c2 = Math.cos(a2);
  const s2 = Math.sin(a2);
  const u = y - l0 - l1;
  out.y = l0 + l1 * c1 + u * c2 - z * s2;
  out.z = l1 * s1 + u * s2 + z * c2;
  out.angle = a2;
  return out;
}

/** Softly caps head movement magnitude proportionally to overallScale to keep neck stretch subtle. */
export function clampHeadMoveOffset(
  dx: number,
  dy: number,
  dz: number,
  overallScale: number,
  out: Vec3Like
): Vec3Like {
  const maxMag = MAX_HEAD_OFFSET_MAG_M * Math.max(0.55, overallScale);
  const magSq = dx * dx + dy * dy + dz * dz;
  if (magSq <= maxMag * maxMag || magSq < 1e-12) {
    out.x = dx;
    out.y = dy;
    out.z = dz;
    return out;
  }
  const k = maxMag / Math.sqrt(magSq);
  out.x = dx * k;
  out.y = dy * k;
  out.z = dz * k;
  return out;
}

export const JAYJO_REST_METRICS = {
  thighLen: dist3(REST_HIP_L, REST_KNEE_L),
  calfLen: dist3(REST_KNEE_L, REST_ANKLE_L),
  upperArmLen: dist3(REST_SHOULDER_L, REST_ELBOW_L),
  forearmLen: dist3(REST_ELBOW_L, REST_WRIST_L),
  torsoLen: dist3(REST_PELVIS, REST_NECK),
  shoulderHeightFromHips: REST_SHOULDER_L[1] - REST_PELVIS[1],
  shoulderHalfW: Math.abs(REST_SHOULDER_L[0]),
  shoulderZBias: REST_SHOULDER_L[2] - REST_PELVIS[2],
  hipHalfW: Math.abs(REST_HIP_L[0]),
  ankleToSole: JAYJO_BASE_ANKLE_TO_SOLE,
};

interface TemplatePartEntry {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  kind: 'torso' | 'limbs' | 'head' | 'shoeL' | 'shoeR';
}

interface JayJoTemplate {
  parts: TemplatePartEntry[];
  boneInverses: THREE.Matrix4[];
  boneRestQuats: THREE.Quaternion[];
  boneRestLengths: Float32Array;
}

const cachedTemplates = new Map<CharacterVariantId, JayJoTemplate>();
const loadPromises = new Map<CharacterVariantId, Promise<JayJoTemplate | null>>();
const readyListenersByVariant = new Map<CharacterVariantId, Set<() => void>>();
const variantLoadProgress = new Map<CharacterVariantId, number>();
const variantLoadStatus = new Map<CharacterVariantId, string>();
const progressListenersByVariant = new Map<CharacterVariantId, Set<() => void>>();

function notifyProgressListeners(key: CharacterVariantId): void {
  const listeners = progressListenersByVariant.get(key);
  if (!listeners) return;
  for (const cb of Array.from(listeners)) {
    cb();
  }
}

export function getJayJoGlbLoadProgress(
  variantId?: CharacterVariantId | null
): { loaded: boolean; progress01: number; status: string } {
  const key = normalizeCharacterVariantId(variantId);
  if (cachedTemplates.has(key)) {
    return { loaded: true, progress01: 1, status: 'Ready' };
  }
  const progress01 = variantLoadProgress.get(key) ?? (loadPromises.has(key) ? 0.05 : 0);
  const status =
    variantLoadStatus.get(key) ??
    (loadPromises.has(key) ? 'Downloading 3D Cyclist Model…' : 'Queued');
  return { loaded: false, progress01, status };
}

export function onJayJoGlbProgress(
  cb: () => void,
  variantId?: CharacterVariantId | null
): () => void {
  const key = normalizeCharacterVariantId(variantId);
  let listeners = progressListenersByVariant.get(key);
  if (!listeners) {
    listeners = new Set();
    progressListenersByVariant.set(key, listeners);
  }
  listeners.add(cb);
  return () => {
    listeners?.delete(cb);
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

function computeOrthonormalBoneQuat(
  startX: number,
  startY: number,
  startZ: number,
  endX: number,
  endY: number,
  endZ: number,
  poleX: number,
  poleY: number,
  poleZ: number,
  outQuat: THREE.Quaternion
): number {
  _basisY.set(endX - startX, endY - startY, endZ - startZ);
  const len = _basisY.length();
  if (len < 1e-6) {
    return len;
  }
  _basisY.divideScalar(len);

  _basisZ.set(poleX, poleY, poleZ);
  // Orthogonalize pole against bone Y axis
  const dot = _basisZ.dot(_basisY);
  _basisZ.addScaledVector(_basisY, -dot);
  if (_basisZ.lengthSq() < 1e-8) {
    if (Math.abs(_basisY.z) < 0.9) {
      _basisZ.set(0, 0, -1);
    } else {
      _basisZ.set(0, 1, 0);
    }
    const d2 = _basisZ.dot(_basisY);
    _basisZ.addScaledVector(_basisY, -d2);
  }
  _basisZ.normalize();

  _basisX.crossVectors(_basisY, _basisZ);
  if (_basisX.lengthSq() < 1e-8) {
    _basisX.set(1, 0, 0);
  } else {
    _basisX.normalize();
  }
  _basisZ.crossVectors(_basisX, _basisY).normalize();

  _basisMat.makeBasis(_basisX, _basisY, _basisZ);
  outQuat.setFromRotationMatrix(_basisMat);
  return len;
}

/**
 * Extracts a triangle subset of a BufferGeometry into a compact indexed BufferGeometry.
 */
function extractSubGeometryByTriangles(
  srcGeo: THREE.BufferGeometry,
  keepTri: (cx: number, cy: number, cz: number) => boolean
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return null;
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const srcIndex = srcGeo.getIndex();
  const triCount = srcIndex
    ? Math.floor(srcIndex.count / 3)
    : Math.floor(posAttr.count / 3);

  const remap = new Int32Array(posAttr.count).fill(-1);
  const newIndices: number[] = [];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  let nextVert = 0;

  const pushVertex = (oldIdx: number): number => {
    const existing = remap[oldIdx];
    if (existing !== -1) return existing;
    const ni = nextVert++;
    remap[oldIdx] = ni;
    positions.push(posAttr.getX(oldIdx), posAttr.getY(oldIdx), posAttr.getZ(oldIdx));
    if (normAttr) {
      normals.push(normAttr.getX(oldIdx), normAttr.getY(oldIdx), normAttr.getZ(oldIdx));
    }
    if (uvAttr) {
      uvs.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx));
    }
    return ni;
  };

  for (let t = 0; t < triCount; t++) {
    const c0 = t * 3;
    const i0 = srcIndex ? srcIndex.getX(c0) : c0;
    const i1 = srcIndex ? srcIndex.getX(c0 + 1) : c0 + 1;
    const i2 = srcIndex ? srcIndex.getX(c0 + 2) : c0 + 2;
    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
    if (!keepTri(cx, cy, cz)) continue;
    newIndices.push(pushVertex(i0), pushVertex(i1), pushVertex(i2));
  }

  if (newIndices.length === 0) return null;

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length > 0) {
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  } else {
    out.computeVertexNormals();
  }
  if (uvs.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  out.setIndex(newIndices);
  return out;
}

function extractSkinnedSubGeometryByTriangles(
  srcGeo: THREE.BufferGeometry,
  keepTri: (i0: number, i1: number, i2: number) => boolean
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return null;
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const skinIdxAttr = srcGeo.getAttribute('skinIndex');
  const skinWgtAttr = srcGeo.getAttribute('skinWeight');
  const srcIndex = srcGeo.getIndex();
  const triCount = srcIndex
    ? Math.floor(srcIndex.count / 3)
    : Math.floor(posAttr.count / 3);

  const remap = new Int32Array(posAttr.count).fill(-1);
  const newIndices: number[] = [];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let nextVert = 0;

  const pushVertex = (oldIdx: number): number => {
    const existing = remap[oldIdx];
    if (existing !== -1) return existing;
    const ni = nextVert++;
    remap[oldIdx] = ni;
    positions.push(posAttr.getX(oldIdx), posAttr.getY(oldIdx), posAttr.getZ(oldIdx));
    if (normAttr) {
      normals.push(normAttr.getX(oldIdx), normAttr.getY(oldIdx), normAttr.getZ(oldIdx));
    }
    if (uvAttr) {
      uvs.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx));
    }
    if (skinIdxAttr) {
      skinIndices.push(
        skinIdxAttr.getX(oldIdx),
        skinIdxAttr.getY(oldIdx),
        skinIdxAttr.getZ(oldIdx),
        skinIdxAttr.getW(oldIdx)
      );
    }
    if (skinWgtAttr) {
      skinWeights.push(
        skinWgtAttr.getX(oldIdx),
        skinWgtAttr.getY(oldIdx),
        skinWgtAttr.getZ(oldIdx),
        skinWgtAttr.getW(oldIdx)
      );
    }
    return ni;
  };

  for (let t = 0; t < triCount; t++) {
    const c0 = t * 3;
    const i0 = srcIndex ? srcIndex.getX(c0) : c0;
    const i1 = srcIndex ? srcIndex.getX(c0 + 1) : c0 + 1;
    const i2 = srcIndex ? srcIndex.getX(c0 + 2) : c0 + 2;
    if (!keepTri(i0, i1, i2)) continue;
    newIndices.push(pushVertex(i0), pushVertex(i1), pushVertex(i2));
  }

  if (newIndices.length === 0) return null;

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length > 0) {
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  } else {
    out.computeVertexNormals();
  }
  if (uvs.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  if (skinIndices.length > 0) {
    out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  }
  if (skinWeights.length > 0) {
    out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  }
  out.setIndex(newIndices);
  return out;
}

function isBodyTriangleTorsoDominant(
  skinIdxAttr: THREE.BufferAttribute,
  skinWgtAttr: THREE.BufferAttribute,
  i0: number,
  i1: number,
  i2: number
): boolean {
  let torsoSum = 0;
  let limbSum = 0;
  const verts = [i0, i1, i2];
  for (let k = 0; k < 3; k++) {
    const vi = verts[k];
    const b0 = skinIdxAttr.getX(vi);
    const b1 = skinIdxAttr.getY(vi);
    const b2 = skinIdxAttr.getZ(vi);
    const b3 = skinIdxAttr.getW(vi);
    const w0 = skinWgtAttr.getX(vi);
    const w1 = skinWgtAttr.getY(vi);
    const w2 = skinWgtAttr.getZ(vi);
    const w3 = skinWgtAttr.getW(vi);
    if (b0 <= JayJoBoneIdx.HEAD) torsoSum += w0;
    else limbSum += w0;
    if (b1 <= JayJoBoneIdx.HEAD) torsoSum += w1;
    else limbSum += w1;
    if (b2 <= JayJoBoneIdx.HEAD) torsoSum += w2;
    else limbSum += w2;
    if (b3 <= JayJoBoneIdx.HEAD) torsoSum += w3;
    else limbSum += w3;
  }
  return torsoSum > limbSum;
}

function attachRigidSkinWeights(geo: THREE.BufferGeometry, boneIndex: JayJoBoneIdx): void {
  const count = geo.getAttribute('position').count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let v = 0; v < count; v++) {
    const o = v * 4;
    skinIndices[o] = boneIndex;
    skinWeights[o] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * Rest-pose handlebar grip center offset relative to REST_WRIST_L/R (meters at overallScale = 1)
 * after curlCyclistHandsInGeometry wraps the palm, 4 fingers, and thumb around a ~30 mm grip.
 * Measured right-hand pocket center: (0.759, 0.506, 0.055) vs REST_WRIST_R: (0.686, 0.543, 0.055).
 */
export const HAND_GRIP_ALONG_WRIST_M = 0.071;
export const HAND_GRIP_PALM_OFFSET_M = 0.035;

const HAND_CURL_X0 = 0.71;
const HAND_CURL_Y0 = 0.5445;
const HAND_CURL_MIN_Y = 0.46;
const HAND_CURL_MAX_Y = 0.62;
const HAND_FINGER_SPAN = 0.175;
const HAND_FINGER_STEPS = 128;

const HAND_THUMB_OX = 0.71;
const HAND_THUMB_OY = 0.526;
const HAND_THUMB_OZ = 0.008;
const HAND_THUMB_SPAN = 0.095;
const HAND_THUMB_STEPS = 96;

interface HandCurlTables {
  fCx: Float32Array;
  fCy: Float32Array;
  fTh: Float32Array;
  tUx: number;
  tUy: number;
  tUz: number;
  tCx: Float32Array;
  tCy: Float32Array;
  tCz: Float32Array;
  tQx: Float32Array;
  tQy: Float32Array;
  tQz: Float32Array;
  tQw: Float32Array;
}

let cachedHandCurlTables: HandCurlTables | null = null;

function evalFingerCurlAngle(s: number): number {
  const mcp = 0.068; // x = 0.778 (MCP knuckles)
  const pip = 0.111; // x = 0.821 (PIP mid-joints)
  const dip = 0.144; // x = 0.854 (DIP tip joints)
  const palm = 0.18 * smoothstep(0, mcp - 0.012, s);
  const aMcp = 1.38 * smoothstep(mcp - 0.025, mcp + 0.025, s);
  const aPip = 1.56 * smoothstep(pip - 0.023, pip + 0.023, s);
  const aDip = 1.02 * smoothstep(dip - 0.017, dip + 0.017, s);
  return palm + aMcp + aPip + aDip;
}

function getHandCurlTables(): HandCurlTables {
  if (cachedHandCurlTables) return cachedHandCurlTables;

  // 1. Unified 4-finger arc-length-preserving 2D centerline (wraps all 4 fingers around the same bar cylinder)
  const fCx = new Float32Array(HAND_FINGER_STEPS + 1);
  const fCy = new Float32Array(HAND_FINGER_STEPS + 1);
  const fTh = new Float32Array(HAND_FINGER_STEPS + 1);
  const fDs = HAND_FINGER_SPAN / HAND_FINGER_STEPS;
  let cx = HAND_CURL_X0;
  let cy = HAND_CURL_Y0;
  fCx[0] = cx;
  fCy[0] = cy;
  fTh[0] = 0;
  for (let i = 1; i <= HAND_FINGER_STEPS; i++) {
    const thMid = evalFingerCurlAngle((i - 0.5) * fDs);
    cx += Math.cos(thMid) * fDs;
    cy -= Math.sin(thMid) * fDs;
    fCx[i] = cx;
    fCy[i] = cy;
    fTh[i] = evalFingerCurlAngle(i * fDs);
  }

  // 2. Parallel-transport (Bishop frame) thumb curve dropping behind and curling underneath the bar
  const tU0 = new THREE.Vector3(0.784, -0.253, -0.567).normalize();
  const d1 = new THREE.Vector3(0.2, -0.95, -0.22).normalize();
  const d2 = new THREE.Vector3(0.78, -0.58, 0.24).normalize();
  const d3 = new THREE.Vector3(0.9, 0.14, 0.42).normalize();
  const sampleThumbDir = (s: number, out: THREE.Vector3): THREE.Vector3 => {
    const w1 = smoothstep(0, 0.04, s);
    const w2 = smoothstep(0.034, 0.068, s);
    const w3 = smoothstep(0.056, 0.088, s);
    out.copy(tU0).lerp(d1, w1).normalize();
    if (w2 > 0) out.lerp(d2, w2).normalize();
    if (w3 > 0) out.lerp(d3, w3).normalize();
    return out;
  };

  const tCx = new Float32Array(HAND_THUMB_STEPS + 1);
  const tCy = new Float32Array(HAND_THUMB_STEPS + 1);
  const tCz = new Float32Array(HAND_THUMB_STEPS + 1);
  const tQx = new Float32Array(HAND_THUMB_STEPS + 1);
  const tQy = new Float32Array(HAND_THUMB_STEPS + 1);
  const tQz = new Float32Array(HAND_THUMB_STEPS + 1);
  const tQw = new Float32Array(HAND_THUMB_STEPS + 1);
  const tDs = HAND_THUMB_SPAN / HAND_THUMB_STEPS;
  const curP = new THREE.Vector3(HAND_THUMB_OX, HAND_THUMB_OY, HAND_THUMB_OZ);
  const curQ = new THREE.Quaternion();
  const prevT = tU0.clone();
  const midT = new THREE.Vector3();
  const nextT = new THREE.Vector3();
  const qStep = new THREE.Quaternion();

  tCx[0] = curP.x;
  tCy[0] = curP.y;
  tCz[0] = curP.z;
  tQx[0] = 0;
  tQy[0] = 0;
  tQz[0] = 0;
  tQw[0] = 1;
  for (let i = 1; i <= HAND_THUMB_STEPS; i++) {
    sampleThumbDir((i - 0.5) * tDs, midT);
    curP.addScaledVector(midT, tDs);
    sampleThumbDir(i * tDs, nextT);
    qStep.setFromUnitVectors(prevT, nextT);
    curQ.premultiply(qStep).normalize();
    prevT.copy(nextT);
    tCx[i] = curP.x;
    tCy[i] = curP.y;
    tCz[i] = curP.z;
    tQx[i] = curQ.x;
    tQy[i] = curQ.y;
    tQz[i] = curQ.z;
    tQw[i] = curQ.w;
  }

  cachedHandCurlTables = {
    fCx,
    fCy,
    fTh,
    tUx: tU0.x,
    tUy: tU0.y,
    tUz: tU0.z,
    tCx,
    tCy,
    tCz,
    tQx,
    tQy,
    tQz,
    tQw,
  };
  return cachedHandCurlTables;
}

function ensureWritableFloat32Vec3(
  geo: THREE.BufferGeometry,
  name: string
): THREE.BufferAttribute | null {
  const attr = geo.getAttribute(name);
  if (!attr) return null;
  const isInterleaved = 'isInterleavedBufferAttribute' in attr && Boolean(attr.isInterleavedBufferAttribute);
  if (!isInterleaved && attr.array instanceof Float32Array) {
    return attr as THREE.BufferAttribute;
  }
  const out = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) {
    out[i * 3] = attr.getX(i);
    out[i * 3 + 1] = attr.getY(i);
    out[i * 3 + 2] = attr.getZ(i);
  }
  const fresh = new THREE.Float32BufferAttribute(out, 3);
  geo.setAttribute(name, fresh);
  return fresh;
}

const _curlThumbQ0 = new THREE.Quaternion();
const _curlThumbQ1 = new THREE.Quaternion();
const _curlFingerQ = new THREE.Quaternion();
const _curlVec = new THREE.Vector3();

/**
 * Curls the open T-pose fingers and thumb of a baked cyclist mesh into a closed
 * handlebar-grabbing grip (applied identically across skin, gloves, and nails).
 * Returns true if any vertex lay inside the hand region and was deformed.
 */
export function curlCyclistHandsInGeometry(geo: THREE.BufferGeometry): boolean {
  const rawPos = geo.getAttribute('position');
  if (!rawPos) return false;

  let hasHandVertex = false;
  for (let i = 0; i < rawPos.count; i++) {
    const ax = Math.abs(rawPos.getX(i));
    if (ax > HAND_CURL_X0) {
      const y = rawPos.getY(i);
      if (y >= HAND_CURL_MIN_Y && y <= HAND_CURL_MAX_Y) {
        hasHandVertex = true;
        break;
      }
    }
  }
  if (!hasHandVertex) return false;

  const posAttr = ensureWritableFloat32Vec3(geo, 'position')!;
  const normAttr = ensureWritableFloat32Vec3(geo, 'normal');
  const tbl = getHandCurlTables();
  const fScale = HAND_FINGER_STEPS / HAND_FINGER_SPAN;
  const fMax = HAND_FINGER_STEPS - 1e-4;
  const tScale = HAND_THUMB_STEPS / HAND_THUMB_SPAN;
  const tMax = HAND_THUMB_STEPS - 1e-4;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const side = x < 0 ? -1 : 1;
    const ax = x * side;
    if (ax <= HAND_CURL_X0) continue;
    const y = posAttr.getY(i);
    if (y < HAND_CURL_MIN_Y || y > HAND_CURL_MAX_Y) continue;
    const z = posAttr.getZ(i);

    const uf = Math.max(0, Math.min(fMax, (ax - HAND_CURL_X0) * fScale));
    const fi = Math.floor(uf);
    const ff = uf - fi;
    const fcx = tbl.fCx[fi] + (tbl.fCx[fi + 1] - tbl.fCx[fi]) * ff;
    const fcy = tbl.fCy[fi] + (tbl.fCy[fi + 1] - tbl.fCy[fi]) * ff;
    const th = tbl.fTh[fi] + (tbl.fTh[fi + 1] - tbl.fTh[fi]) * ff;
    const sinTh = Math.sin(th);
    const cosTh = Math.cos(th);
    const d = y - HAND_CURL_Y0;
    const fx = fcx + sinTh * d;
    const fy = fcy + cosTh * d;

    // Diagonal saddle separating thumb from index finger across both skin and glove shells
    const zSep = 0.008 - 0.25 * (ax - 0.735);
    const thumbZ = 1 - smoothstep(zSep - 0.004, zSep + 0.004, z);
    const sThumb =
      (ax - HAND_THUMB_OX) * tbl.tUx +
      (y - HAND_THUMB_OY) * tbl.tUy +
      (z - HAND_THUMB_OZ) * tbl.tUz;
    const thumbW =
      thumbZ * smoothstep(-0.002, 0.016, sThumb) * (1 - smoothstep(0.779, 0.785, ax));

    if (thumbW <= 1e-4) {
      posAttr.setXYZ(i, fx * side, fy, z);
      if (normAttr) {
        const nx = normAttr.getX(i) * side;
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rnx = nx * cosTh + ny * sinTh;
        const rny = -nx * sinTh + ny * cosTh;
        const len = Math.hypot(rnx, rny, nz) || 1;
        normAttr.setXYZ(i, (rnx / len) * side, rny / len, nz / len);
      }
      continue;
    }

    const ut = Math.max(0, Math.min(tMax, sThumb * tScale));
    const ti = Math.floor(ut);
    const tf = ut - ti;
    const tcx = tbl.tCx[ti] + (tbl.tCx[ti + 1] - tbl.tCx[ti]) * tf;
    const tcy = tbl.tCy[ti] + (tbl.tCy[ti + 1] - tbl.tCy[ti]) * tf;
    const tcz = tbl.tCz[ti] + (tbl.tCz[ti + 1] - tbl.tCz[ti]) * tf;
    _curlThumbQ0.set(tbl.tQx[ti], tbl.tQy[ti], tbl.tQz[ti], tbl.tQw[ti]);
    _curlThumbQ1.set(tbl.tQx[ti + 1], tbl.tQy[ti + 1], tbl.tQz[ti + 1], tbl.tQw[ti + 1]);
    _curlThumbQ0.slerp(_curlThumbQ1, tf);

    const rx = ax - (HAND_THUMB_OX + tbl.tUx * sThumb);
    const ry = y - (HAND_THUMB_OY + tbl.tUy * sThumb);
    const rz = z - (HAND_THUMB_OZ + tbl.tUz * sThumb);
    _curlVec.set(rx, ry, rz).applyQuaternion(_curlThumbQ0);
    const tx = tcx + _curlVec.x;
    const ty = tcy + _curlVec.y;
    const tz = tcz + _curlVec.z;

    const fw = 1 - thumbW;
    posAttr.setXYZ(
      i,
      (fx * fw + tx * thumbW) * side,
      fy * fw + ty * thumbW,
      z * fw + tz * thumbW
    );
    if (normAttr) {
      _curlFingerQ.set(0, 0, Math.sin(-th * 0.5), Math.cos(-th * 0.5));
      if (thumbW < 0.9999) {
        _curlFingerQ.slerp(_curlThumbQ0, thumbW);
      } else {
        _curlFingerQ.copy(_curlThumbQ0);
      }
      _curlVec
        .set(normAttr.getX(i) * side, normAttr.getY(i), normAttr.getZ(i))
        .applyQuaternion(_curlFingerQ)
        .normalize();
      normAttr.setXYZ(i, _curlVec.x * side, _curlVec.y, _curlVec.z);
    }
  }

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  if (geo.boundingBox) geo.computeBoundingBox();
  if (geo.boundingSphere) geo.computeBoundingSphere();
  return true;
}

/**
 * Computes the posed hand forward direction, pinky-edge pole vector (rest bone +Z),
 * and inward palm normal for a given forearm direction, handlebar right axis, and
 * pronation factor (0 = neutral handshake grip, 1 = full palm-down flat-bar grip).
 */
export function computeCyclistHandFrame(
  side: -1 | 1,
  forearmX: number,
  forearmY: number,
  forearmZ: number,
  barRightX: number,
  barRightY: number,
  barRightZ: number,
  pronation: number,
  outDir: Vec3Like,
  outPole: Vec3Like,
  outPalm: Vec3Like
): void {
  const p = Math.max(0, Math.min(1, pronation));
  let dx = forearmX;
  let dy = forearmY;
  let dz = forearmZ;
  let dLen = Math.hypot(dx, dy, dz);
  if (dLen < 1e-6) {
    dx = 0;
    dy = -0.35;
    dz = -0.94;
    dLen = Math.hypot(dx, dy, dz);
  }
  dx /= dLen;
  dy /= dLen;
  dz /= dLen;
  // Slight downward alignment on flat bars so knuckles crest smoothly over the top of the grip
  dy -= 0.08 * p;
  const dLen2 = Math.hypot(dx, dy, dz) || 1;
  dx /= dLen2;
  dy /= dLen2;
  dz /= dLen2;
  outDir.x = dx;
  outDir.y = dy;
  outDir.z = dz;

  let rx = barRightX;
  let ry = barRightY;
  let rz = barRightZ;
  let rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-6) {
    rx = 1;
    ry = 0;
    rz = 0;
    rLen = 1;
  }
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // Flat-bar pinky pole: outward along side * barRight, orthogonalized against outDir
  let fx = side * rx;
  let fy = side * ry;
  let fz = side * rz;
  const fDot = fx * dx + fy * dy + fz * dz;
  fx -= dx * fDot;
  fy -= dy * fDot;
  fz -= dz * fDot;
  let fLen = Math.hypot(fx, fy, fz);
  if (fLen < 1e-5) {
    fx = side;
    fy = 0;
    fz = 0;
    fLen = 1;
  }
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // Neutral-grip pinky pole: pointing down-back (cross(outDir, barRight)) for both hands
  let nx = dy * rz - dz * ry;
  let ny = dz * rx - dx * rz;
  let nz = dx * ry - dy * rx;
  let nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-5) {
    nx = 0;
    ny = -1;
    nz = 0;
    nLen = 1;
  }
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const alpha = p * (Math.PI * 0.5);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  let px = fx * sinA + nx * cosA;
  let py = fy * sinA + ny * cosA;
  let pz = fz * sinA + nz * cosA;
  const pLen = Math.hypot(px, py, pz) || 1;
  px /= pLen;
  py /= pLen;
  pz /= pLen;
  outPole.x = px;
  outPole.y = py;
  outPole.z = pz;

  // Palm normal points toward rest -Y: side * cross(outDir, outPole)
  const pmx = side * (dy * pz - dz * py);
  const pmy = side * (dz * px - dx * pz);
  const pmz = side * (dx * py - dy * px);
  const pmLen = Math.hypot(pmx, pmy, pmz) || 1;
  outPalm.x = pmx / pmLen;
  outPalm.y = pmy / pmLen;
  outPalm.z = pmz / pmLen;
}

function attachAutoBodySkinWeights(geo: THREE.BufferGeometry): void {
  const posAttr = geo.getAttribute('position');
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const wMap = new Float32Array(JayJoBoneIdx.COUNT);
  const shoulderXAbs = Math.abs(REST_SHOULDER_L[0]);
  const elbowXAbs = Math.abs(REST_ELBOW_L[0]);
  const wristXAbs = Math.abs(REST_WRIST_L[0]);
  const kneeY = REST_KNEE_L[1];
  const ankleY = REST_ANKLE_L[1];

  for (let v = 0; v < count; v++) {
    const vx = posAttr.getX(v);
    const vy = posAttr.getY(v);
    const absX = Math.abs(vx);
    const isLeft = vx < 0;
    wMap.fill(0);

    // 1. Arms + hands (upper body lateral branches above chest/armpit seam)
    if (vy > 0.37 && absX > 0.17) {
      const upperArmIdx = isLeft ? JayJoBoneIdx.UPPER_ARM_L : JayJoBoneIdx.UPPER_ARM_R;
      const forearmIdx = isLeft ? JayJoBoneIdx.FOREARM_L : JayJoBoneIdx.FOREARM_R;
      const handIdx = isLeft ? JayJoBoneIdx.HAND_L : JayJoBoneIdx.HAND_R;

      const armEntry = smoothstep(0.168, shoulderXAbs + 0.045, absX);
      const elbowBlend = smoothstep(elbowXAbs - 0.055, elbowXAbs + 0.055, absX);
      const handBlend = smoothstep(wristXAbs - 0.025, wristXAbs + 0.025, absX);

      const torsoShare = 1 - armEntry;
      if (torsoShare > 0) {
        wMap[JayJoBoneIdx.CHEST] += torsoShare;
      }
      const armShare = armEntry;
      const wUpper = armShare * (1 - elbowBlend);
      const wFore = armShare * elbowBlend * (1 - handBlend);
      const wHand = armShare * elbowBlend * handBlend;
      wMap[upperArmIdx] += wUpper;
      wMap[forearmIdx] += wFore;
      wMap[handIdx] += wHand;
    } else if (vy < 0.01) {
      // 2. Legs + lower pelvis bridge
      const thighIdx = isLeft ? JayJoBoneIdx.THIGH_L : JayJoBoneIdx.THIGH_R;
      const calfIdx = isLeft ? JayJoBoneIdx.CALF_L : JayJoBoneIdx.CALF_R;
      const footIdx = isLeft ? JayJoBoneIdx.FOOT_L : JayJoBoneIdx.FOOT_R;

      // Center crotch/zipper bridge stays smoothly tied to pelvis so legs never tear across x=0
      const crotchBridge =
        (1 - smoothstep(0.0, 0.045, absX)) * smoothstep(-0.14, -0.03, vy);
      const hipBlend = smoothstep(-0.11, 0.01, vy);
      const pelvisW = Math.max(crotchBridge, hipBlend);

      const legW = 1 - pelvisW;
      const kneeBlend = smoothstep(kneeY + 0.055, kneeY - 0.055, vy);
      const ankleBlend = smoothstep(ankleY + 0.035, ankleY - 0.025, vy);

      wMap[JayJoBoneIdx.PELVIS] += pelvisW;
      wMap[thighIdx] += legW * (1 - kneeBlend);
      wMap[calfIdx] += legW * kneeBlend * (1 - ankleBlend);
      wMap[footIdx] += legW * kneeBlend * ankleBlend;
    } else {
      // 3. Spine (pelvis -> waist -> chest -> neck/head base)
      const waistT = smoothstep(-0.03, 0.19, vy);
      const chestT = smoothstep(0.19, 0.42, vy);
      const headT = smoothstep(0.57, 0.635, vy);

      const wPelvis = 1 - waistT;
      const wWaist = waistT * (1 - chestT);
      const wChest = chestT * (1 - headT);
      const wHead = chestT * headT;

      wMap[JayJoBoneIdx.PELVIS] += wPelvis;
      wMap[JayJoBoneIdx.WAIST] += wWaist;
      wMap[JayJoBoneIdx.CHEST] += wChest;
      wMap[JayJoBoneIdx.HEAD] += wHead;
    }

    // Pick top 4 bone weights & normalize
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    let v0 = 0, v1 = 0, v2 = 0, v3 = 0;
    for (let bi = 0; bi < JayJoBoneIdx.COUNT; bi++) {
      const w = wMap[bi];
      if (w <= 1e-5) continue;
      if (w > v0) {
        b3 = b2; v3 = v2;
        b2 = b1; v2 = v1;
        b1 = b0; v1 = v0;
        b0 = bi; v0 = w;
      } else if (w > v1) {
        b3 = b2; v3 = v2;
        b2 = b1; v2 = v1;
        b1 = bi; v1 = w;
      } else if (w > v2) {
        b3 = b2; v3 = v2;
        b2 = bi; v2 = w;
      } else if (w > v3) {
        b3 = bi; v3 = w;
      }
    }
    const sum = v0 + v1 + v2 + v3;
    const o = v * 4;
    if (sum > 1e-6) {
      const inv = 1 / sum;
      skinIndices[o] = b0;
      skinIndices[o + 1] = b1;
      skinIndices[o + 2] = b2;
      skinIndices[o + 3] = b3;
      skinWeights[o] = v0 * inv;
      skinWeights[o + 1] = v1 * inv;
      skinWeights[o + 2] = v2 * inv;
      skinWeights[o + 3] = v3 * inv;
    } else {
      skinIndices[o] = JayJoBoneIdx.CHEST;
      skinWeights[o] = 1;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function flipTriangleWinding(geo: THREE.BufferGeometry): void {
  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  } else {
    for (const key of Object.keys(geo.attributes)) {
      const attr = geo.getAttribute(key) as THREE.BufferAttribute;
      const itemSize = attr.itemSize;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < attr.count; i += 3) {
        const i1 = (i + 1) * itemSize;
        const i2 = (i + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[i1 + k];
          arr[i1 + k] = arr[i2 + k];
          arr[i2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
}

function buildTemplateFromGltf(gltf: GLTF): JayJoTemplate {
  gltf.scene.updateMatrixWorld(true);

  // Center Y at pelvis (0, -CYCLIST_CENTER_Y, 0), rotate Y=180 deg to face -Z, and scale uniformly
  const alignBakeMat = new THREE.Matrix4()
    .makeScale(JAYJO_BASE_SCALE, JAYJO_BASE_SCALE, JAYJO_BASE_SCALE)
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
    .multiply(new THREE.Matrix4().makeTranslation(0, -CYCLIST_CENTER_Y, 0));
  const combinedMat = new THREE.Matrix4();
  const box = new THREE.Box3();

  const parts: TemplatePartEntry[] = [];

  const pushSplitBodyMesh = (srcGeo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]) => {
    attachAutoBodySkinWeights(srcGeo);
    // Curl fingers after assigning T-pose skin weights so tucked fingertips remain 100% bound to HAND_L/R
    curlCyclistHandsInGeometry(srcGeo);
    const sIdxAttr = srcGeo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sWgtAttr = srcGeo.getAttribute('skinWeight') as THREE.BufferAttribute;
    const torsoGeo = extractSkinnedSubGeometryByTriangles(srcGeo, (i0, i1, i2) =>
      isBodyTriangleTorsoDominant(sIdxAttr, sWgtAttr, i0, i1, i2)
    );
    const limbsGeo = extractSkinnedSubGeometryByTriangles(
      srcGeo,
      (i0, i1, i2) => !isBodyTriangleTorsoDominant(sIdxAttr, sWgtAttr, i0, i1, i2)
    );
    if (torsoGeo) {
      parts.push({ geometry: torsoGeo, material, kind: 'torso' });
    }
    if (limbsGeo) {
      parts.push({ geometry: limbsGeo, material, kind: 'limbs' });
    }
  };

  gltf.scene.traverse((obj) => {
    const nomadMeta = (obj.userData as { nomad?: { visible?: boolean } } | undefined)?.nomad;
    if (nomadMeta && nomadMeta.visible === false) {
      return;
    }
    let hierarchyNames = (obj.name || '').toLowerCase();
    let p: THREE.Object3D | null = obj.parent;
    while (p) {
      const pNomad = (p.userData as { nomad?: { visible?: boolean } } | undefined)?.nomad;
      if (pNomad && pNomad.visible === false) return;
      if (p.name) hierarchyNames += ' ' + p.name.toLowerCase();
      p = p.parent;
    }

    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;

    const geo = obj.geometry.clone();
    combinedMat.multiplyMatrices(alignBakeMat, obj.matrixWorld);
    const det = combinedMat.determinant();
    geo.applyMatrix4(combinedMat);
    if (det < 0) {
      flipTriangleWinding(geo);
      geo.computeVertexNormals();
    }

    box.setFromBufferAttribute(geo.getAttribute('position') as THREE.BufferAttribute);

    const nm = (obj.name || '').toLowerCase();
    const isExplicitHeadAccessory =
      hierarchyNames.includes('helmet') ||
      hierarchyNames.includes('sunglass') ||
      hierarchyNames.includes('hair');
    const isShoePart =
      hierarchyNames.includes('shoes') ||
      nm.includes('shoe') ||
      nm.includes('lambert3');

    // 1. Headwear / Glasses / Hair / Upper-head facial meshes (eyes, teeth, brows, ears)
    if (isExplicitHeadAccessory || box.min.y >= NECK_HEAD_SPLIT_Y - 0.06) {
      attachRigidSkinWeights(geo, JayJoBoneIdx.HEAD);
      parts.push({
        geometry: geo,
        material: obj.material,
        kind: 'head',
      });
      return;
    }

    // 2. Shoes / Feet parts (left & right may share one mesh, so split cleanly along X=0)
    if (isShoePart && box.max.y < -0.6) {
      const leftShoeGeo = extractSubGeometryByTriangles(geo, (cx) => cx < 0);
      const rightShoeGeo = extractSubGeometryByTriangles(geo, (cx) => cx >= 0);
      geo.dispose();
      if (leftShoeGeo) {
        attachRigidSkinWeights(leftShoeGeo, JayJoBoneIdx.FOOT_L);
        parts.push({ geometry: leftShoeGeo, material: obj.material, kind: 'shoeL' });
      }
      if (rightShoeGeo) {
        attachRigidSkinWeights(rightShoeGeo, JayJoBoneIdx.FOOT_R);
        parts.push({ geometry: rightShoeGeo, material: obj.material, kind: 'shoeR' });
      }
      return;
    }

    // 3. Meshes spanning neck (e.g. Character skin torso+neck+head): split cleanly at NECK_HEAD_SPLIT_Y
    if (box.max.y >= NECK_HEAD_SPLIT_Y && box.min.y < NECK_HEAD_SPLIT_Y) {
      const bodyGeo = extractSubGeometryByTriangles(geo, (_, cy) => cy < NECK_HEAD_SPLIT_Y);
      const headGeo = extractSubGeometryByTriangles(geo, (_, cy) => cy >= NECK_HEAD_SPLIT_Y);
      geo.dispose();
      if (bodyGeo) {
        pushSplitBodyMesh(bodyGeo, obj.material);
        bodyGeo.dispose();
      }
      if (headGeo) {
        attachRigidSkinWeights(headGeo, JayJoBoneIdx.HEAD);
        parts.push({ geometry: headGeo, material: obj.material, kind: 'head' });
      }
      return;
    }

    // 4. All other clothing / body / limb meshes (jersey, shorts, arms, gloves, legs, socks)
    pushSplitBodyMesh(geo, obj.material);
    geo.dispose();
  });

  // Precompute canonical rest bone quaternions, lengths, and inverse bind matrices
  const restBones: THREE.Bone[] = [];
  const boneRestQuats: THREE.Quaternion[] = [];
  const boneRestLengths = new Float32Array(JayJoBoneIdx.COUNT);
  const restRoot = new THREE.Group();

  for (let i = 0; i < BONE_REST_SPECS.length; i++) {
    const spec = BONE_REST_SPECS[i];
    const bone = new THREE.Bone();
    bone.name = spec.name;
    const q = new THREE.Quaternion();
    const len = computeOrthonormalBoneQuat(
      spec.start[0],
      spec.start[1],
      spec.start[2],
      spec.end[0],
      spec.end[1],
      spec.end[2],
      spec.poleHint[0],
      spec.poleHint[1],
      spec.poleHint[2],
      q
    );
    bone.position.set(spec.start[0], spec.start[1], spec.start[2]);
    bone.quaternion.copy(q);
    bone.scale.set(1, 1, 1);
    restRoot.add(bone);
    restBones.push(bone);
    boneRestQuats.push(q);
    boneRestLengths[i] = Math.max(0.02, len);
  }
  restRoot.updateMatrixWorld(true);

  const restSkeleton = new THREE.Skeleton(restBones);
  restSkeleton.calculateInverses();
  const boneInverses = restSkeleton.boneInverses.map((m) => m.clone());
  restSkeleton.dispose();

  // Release original source geometries from gltf.scene since every part cloned/extracted its own geometry
  // (materials are still referenced by `parts` and must stay intact).
  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      obj.geometry.dispose();
    }
  });
  gltf.scene.clear();

  return {
    parts,
    boneInverses,
    boneRestQuats,
    boneRestLengths,
  };
}

export function getCachedJayJoGlb(
  variantId?: CharacterVariantId | null
): JayJoTemplate | null {
  const key = normalizeCharacterVariantId(variantId);
  return cachedTemplates.get(key) ?? null;
}

export function loadJayJoGlb(
  variantId?: CharacterVariantId | null
): Promise<JayJoTemplate | null> {
  const key = normalizeCharacterVariantId(variantId);
  const cached = cachedTemplates.get(key);
  if (cached) return Promise.resolve(cached);
  if (typeof window === 'undefined') return Promise.resolve(null);
  let pending = loadPromises.get(key);
  if (!pending) {
    const modelUrl = getCharacterVariantModelUrl(key);
    variantLoadProgress.set(key, 0.04);
    variantLoadStatus.set(key, 'Downloading 3D Cyclist Model…');
    notifyProgressListeners(key);
    pending = loadSmoothGlb(modelUrl, {
      onProgress: (p) => {
        if (cachedTemplates.has(key)) return;
        const scaled = Math.max(0.04, Math.min(0.88, p * 0.92));
        variantLoadProgress.set(key, scaled);
        variantLoadStatus.set(
          key,
          p >= 0.85 ? 'Preparing Cyclist Materials & Normals…' : 'Downloading 3D Cyclist Model…'
        );
        notifyProgressListeners(key);
      },
    })
      .then((gltf) => {
        variantLoadProgress.set(key, 0.92);
        variantLoadStatus.set(key, 'Building Cyclist Skeleton & Rig…');
        notifyProgressListeners(key);
        const tpl = buildTemplateFromGltf(gltf);
        cachedTemplates.set(key, tpl);
        variantLoadProgress.set(key, 1);
        variantLoadStatus.set(key, 'Ready');
        notifyProgressListeners(key);
        const listeners = readyListenersByVariant.get(key);
        if (listeners) {
          for (const cb of Array.from(listeners)) {
            cb();
          }
          listeners.clear();
        }
        return tpl;
      })
      .catch((err) => {
        loadPromises.delete(key);
        variantLoadProgress.delete(key);
        variantLoadStatus.delete(key);
        notifyProgressListeners(key);
        throw err;
      });
    loadPromises.set(key, pending);
  }
  return pending;
}

export function onJayJoGlbReady(
  cb: () => void,
  triggerLoad = true,
  variantId?: CharacterVariantId | null
): () => void {
  const key = normalizeCharacterVariantId(variantId);
  if (cachedTemplates.has(key)) {
    cb();
    return () => {};
  }
  if (typeof window === 'undefined') {
    return () => {};
  }
  let listeners = readyListenersByVariant.get(key);
  if (!listeners) {
    listeners = new Set();
    readyListenersByVariant.set(key, listeners);
  }
  listeners.add(cb);
  if (triggerLoad) {
    loadJayJoGlb(key).catch(() => {});
  }
  return () => {
    listeners?.delete(cb);
  };
}

export interface JayJoPoseParams {
  hips: Vec3Like;
  torsoQuat: THREE.Quaternion;
  torsoUpDir: THREE.Vector3;
  torsoForwardDir: THREE.Vector3;
  pelvisForwardDir?: THREE.Vector3;
  neckPos: Vec3Like;
  /** Optional sagittal spine bend in radians around torso right axis (+ upward, - downward) */
  spineBendRad?: number;
  /** Optional head displacement from the bent neck socket in rig root space (subtle neck stretch) */
  headOffset?: Vec3Like;
  headWorldQuat: THREE.Quaternion;
  hipL: Vec3Like;
  kneeL: Vec3Like;
  ankleL: Vec3Like;
  kneePoleL: Vec3Like;
  hipR: Vec3Like;
  kneeR: Vec3Like;
  ankleR: Vec3Like;
  kneePoleR: Vec3Like;
  shoulderL: Vec3Like;
  elbowL: Vec3Like;
  wristL: Vec3Like;
  elbowPoleL: Vec3Like;
  shoulderR: Vec3Like;
  elbowR: Vec3Like;
  wristR: Vec3Like;
  elbowPoleR: Vec3Like;
  /** Optional unit handlebar right axis (leftGrip -> rightGrip) for aligning curled grip poles */
  barRightDir?: Vec3Like;
  /** Optional wrist pronation factor in [0, 1] (0 = neutral handshake grip, 1 = palm-down flat bar) */
  handPronation?: number;
  bikeRollZ: number;
  stationaryBlend: number;
  effectiveReverse: number;
  charCfg?: DevCharacterRigConfig | null;
}

export interface RiggedJayJoInstance {
  group: THREE.Group;
  setHeadHidden: (hidden: boolean) => void;
  setTorsoHidden: (hidden: boolean) => void;
  applyPose: (params: JayJoPoseParams) => void;
}

const DEFAULT_CHAR_CFG = createDefaultDevCharacterRigConfig('2026-01-01T00:00:00.000Z');
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpDirA = new THREE.Vector3();
const _tmpDirB = new THREE.Vector3();
const _spineRight = new THREE.Vector3();
const _waistDir = new THREE.Vector3();
const _waistFwd = new THREE.Vector3();
const _chestDir = new THREE.Vector3();
const _chestFwd = new THREE.Vector3();
const _pelvisMid: Vec3Like = { x: 0, y: 0, z: 0 };
const _chestStart: Vec3Like = { x: 0, y: 0, z: 0 };
const _clampedHeadOff: Vec3Like = { x: 0, y: 0, z: 0 };
const _footEndL: Vec3Like = { x: 0, y: 0, z: 0 };
const _footEndR: Vec3Like = { x: 0, y: 0, z: 0 };
const _handEndL: Vec3Like = { x: 0, y: 0, z: 0 };
const _handEndR: Vec3Like = { x: 0, y: 0, z: 0 };
const _handPoleL: Vec3Like = { x: 0, y: 0, z: 0 };
const _handPoleR: Vec3Like = { x: 0, y: 0, z: 0 };
const _handPalmScratch: Vec3Like = { x: 0, y: 0, z: 0 };
const _forearmPoleScratch: Vec3Like = { x: 0, y: 0, z: 0 };

function cloneTemplateMaterial(
  mat: THREE.Material | THREE.Material[],
  disposables: Array<{ dispose: () => void }>
): THREE.Material | THREE.Material[] {
  const cloneOne = (m: THREE.Material): THREE.Material => {
    const cloned = m.clone();
    disposables.push(cloned);
    if (cloned instanceof THREE.MeshStandardMaterial) {
      cloned.side = THREE.DoubleSide;
      // Preserve embedded maps but prevent harsh specular burnout
      if (cloned.map && cloned.roughness >= 0.99 && !cloned.roughnessMap) {
        cloned.roughness = 0.72;
      }
      ensureSmoothMaterials(cloned);
      cloned.needsUpdate = true;
    }
    return cloned;
  };
  return Array.isArray(mat) ? mat.map(cloneOne) : cloneOne(mat);
}

/**
 * Instantiates a live skinned JayJo cyclist character bound to a shared 16-bone Skeleton.
 */
export function instantiateRiggedJayJo(
  template: JayJoTemplate,
  disposables: Array<{ dispose: () => void }>
): RiggedJayJoInstance {
  const group = new THREE.Group();
  group.name = 'jayjo_character_root';

  const bones: THREE.Bone[] = [];
  for (let i = 0; i < BONE_REST_SPECS.length; i++) {
    const spec = BONE_REST_SPECS[i];
    const bone = new THREE.Bone();
    bone.name = spec.name;
    bone.position.set(spec.start[0], spec.start[1], spec.start[2]);
    bone.quaternion.copy(template.boneRestQuats[i]);
    bone.scale.set(1, 1, 1);
    group.add(bone);
    bones.push(bone);
  }

  const skeleton = new THREE.Skeleton(
    bones,
    template.boneInverses.map((m) => m.clone())
  );
  disposables.push({ dispose: () => skeleton.dispose() });

  const headMeshes: THREE.Object3D[] = [];
  const torsoMeshes: THREE.Object3D[] = [];
  let headHidden = false;
  let torsoHidden = false;

  for (const part of template.parts) {
    const mat = cloneTemplateMaterial(part.material, disposables);
    const skinned = new THREE.SkinnedMesh(part.geometry, mat);
    skinned.name = `jayjo_${part.kind}`;
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    skinned.frustumCulled = false;
    skinned.bind(skeleton, new THREE.Matrix4());
    group.add(skinned);
    if (part.kind === 'head') {
      headMeshes.push(skinned);
    } else if (part.kind === 'torso') {
      torsoMeshes.push(skinned);
    }
  }

  const setLimbSegmentBone = (
    boneIdx: JayJoBoneIdx,
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    px: number,
    py: number,
    pz: number,
    uniformScale: number
  ) => {
    const bone = bones[boneIdx];
    computeOrthonormalBoneQuat(
      sx,
      sy,
      sz,
      ex,
      ey,
      ez,
      px,
      py,
      pz,
      bone.quaternion
    );
    bone.position.set(sx, sy, sz);
    // Strict uniform whole-character scaling only — prevents any rubber-band limb/torso stretching
    bone.scale.setScalar(uniformScale);
  };

  const applyPose: RiggedJayJoInstance['applyPose'] = (p) => {
    const cfg = p.charCfg ?? DEFAULT_CHAR_CFG;
    const ov = cfg.overallScale;

    const spineDx = p.neckPos.x - p.hips.x;
    const spineDy = p.neckPos.y - p.hips.y;
    const spineDz = p.neckPos.z - p.hips.z;
    const spineRawLen = Math.hypot(spineDx, spineDy, spineDz) || 1;
    const spineDirX = spineDx / spineRawLen;
    const spineDirY = spineDy / spineRawLen;
    const spineDirZ = spineDz / spineRawLen;

    // 3-segment spine with locked anatomical bone lengths * overallScale (optionally curved by spineBendRad)
    const pelvisLen = template.boneRestLengths[JayJoBoneIdx.PELVIS] * ov;
    const waistLen = template.boneRestLengths[JayJoBoneIdx.WAIST] * ov;
    const chestLen = template.boneRestLengths[JayJoBoneIdx.CHEST] * ov;

    const fwdX = p.torsoForwardDir.x;
    const fwdY = p.torsoForwardDir.y;
    const fwdZ = p.torsoForwardDir.z;
    const pFwdX = p.pelvisForwardDir ? p.pelvisForwardDir.x : fwdX;
    const pFwdY = p.pelvisForwardDir ? p.pelvisForwardDir.y : fwdY;
    const pFwdZ = p.pelvisForwardDir ? p.pelvisForwardDir.z : fwdZ;

    _pelvisMid.x = p.hips.x + spineDirX * pelvisLen;
    _pelvisMid.y = p.hips.y + spineDirY * pelvisLen;
    _pelvisMid.z = p.hips.z + spineDirZ * pelvisLen;

    const spineBendRad = p.spineBendRad ?? 0;
    let wDirX = spineDirX;
    let wDirY = spineDirY;
    let wDirZ = spineDirZ;
    let cDirX = spineDirX;
    let cDirY = spineDirY;
    let cDirZ = spineDirZ;
    let wFwdX = (pFwdX + fwdX) * 0.5;
    let wFwdY = (pFwdY + fwdY) * 0.5;
    let wFwdZ = (pFwdZ + fwdZ) * 0.5;
    let cFwdX = fwdX;
    let cFwdY = fwdY;
    let cFwdZ = fwdZ;

    if (Math.abs(spineBendRad) > 1e-5) {
      _tmpDirA.set(spineDirX, spineDirY, spineDirZ);
      _tmpDirB.set(fwdX, fwdY, fwdZ);
      _spineRight.crossVectors(_tmpDirB, _tmpDirA);
      if (_spineRight.lengthSq() < 1e-8) {
        _spineRight.set(1, 0, 0);
      } else {
        _spineRight.normalize();
      }
      _tmpQuatA.setFromAxisAngle(_spineRight, spineBendRad * SPINE_WAIST_BEND_SHARE);
      _tmpQuatB.setFromAxisAngle(_spineRight, spineBendRad * SPINE_CHEST_BEND_SHARE);

      _waistDir.copy(_tmpDirA).applyQuaternion(_tmpQuatA);
      _waistFwd.set(wFwdX, wFwdY, wFwdZ).applyQuaternion(_tmpQuatA);
      wDirX = _waistDir.x;
      wDirY = _waistDir.y;
      wDirZ = _waistDir.z;
      wFwdX = _waistFwd.x;
      wFwdY = _waistFwd.y;
      wFwdZ = _waistFwd.z;

      _chestDir.copy(_tmpDirA).applyQuaternion(_tmpQuatB);
      _chestFwd.copy(_tmpDirB).applyQuaternion(_tmpQuatB);
      cDirX = _chestDir.x;
      cDirY = _chestDir.y;
      cDirZ = _chestDir.z;
      cFwdX = _chestFwd.x;
      cFwdY = _chestFwd.y;
      cFwdZ = _chestFwd.z;
    }

    _chestStart.x = _pelvisMid.x + wDirX * waistLen;
    _chestStart.y = _pelvisMid.y + wDirY * waistLen;
    _chestStart.z = _pelvisMid.z + wDirZ * waistLen;

    const fixedNeckX = _chestStart.x + cDirX * chestLen;
    const fixedNeckY = _chestStart.y + cDirY * chestLen;
    const fixedNeckZ = _chestStart.z + cDirZ * chestLen;

    // Optional head displacement with a subtle, capped upper-chest/neck stretch (head itself stays uniform)
    let chestEndX = fixedNeckX;
    let chestEndY = fixedNeckY;
    let chestEndZ = fixedNeckZ;
    let chestScaleY = ov;
    let headPosX = fixedNeckX;
    let headPosY = fixedNeckY;
    let headPosZ = fixedNeckZ;

    if (p.headOffset) {
      const hox = p.headOffset.x;
      const hoy = p.headOffset.y;
      const hoz = p.headOffset.z;
      if (hox * hox + hoy * hoy + hoz * hoz > 1e-10) {
        headPosX = fixedNeckX + hox;
        headPosY = fixedNeckY + hoy;
        headPosZ = fixedNeckZ + hoz;
        // Keep only the upper-chest pull/stretch subtle while letting the head itself move freely
        clampHeadMoveOffset(hox, hoy, hoz, ov, _clampedHeadOff);
        chestEndX = fixedNeckX + _clampedHeadOff.x * CHEST_HEAD_FOLLOW;
        chestEndY = fixedNeckY + _clampedHeadOff.y * CHEST_HEAD_FOLLOW;
        chestEndZ = fixedNeckZ + _clampedHeadOff.z * CHEST_HEAD_FOLLOW;
        const pulledLen = Math.hypot(
          chestEndX - _chestStart.x,
          chestEndY - _chestStart.y,
          chestEndZ - _chestStart.z
        );
        const stretchRatio =
          chestLen > 1e-5
            ? THREE.MathUtils.clamp(pulledLen / chestLen, CHEST_NECK_STRETCH_MIN, CHEST_NECK_STRETCH_MAX)
            : 1;
        chestScaleY = ov * stretchRatio;
      }
    }

    setLimbSegmentBone(
      JayJoBoneIdx.PELVIS,
      p.hips.x,
      p.hips.y,
      p.hips.z,
      _pelvisMid.x,
      _pelvisMid.y,
      _pelvisMid.z,
      pFwdX,
      pFwdY,
      pFwdZ,
      ov
    );
    setLimbSegmentBone(
      JayJoBoneIdx.WAIST,
      _pelvisMid.x,
      _pelvisMid.y,
      _pelvisMid.z,
      _chestStart.x,
      _chestStart.y,
      _chestStart.z,
      wFwdX,
      wFwdY,
      wFwdZ,
      ov
    );
    setLimbSegmentBone(
      JayJoBoneIdx.CHEST,
      _chestStart.x,
      _chestStart.y,
      _chestStart.z,
      chestEndX,
      chestEndY,
      chestEndZ,
      cFwdX,
      cFwdY,
      cFwdZ,
      ov
    );
    if (chestScaleY !== ov) {
      bones[JayJoBoneIdx.CHEST].scale.set(ov, chestScaleY, ov);
    }

    // Head bone: orient down road via headWorldQuat anchored to neck socket (+ subtle offset if set)
    const headBone = bones[JayJoBoneIdx.HEAD];
    headBone.position.set(headPosX, headPosY, headPosZ);
    headBone.quaternion.copy(p.headWorldQuat).multiply(template.boneRestQuats[JayJoBoneIdx.HEAD]);
    headBone.scale.setScalar(ov);

    // Left & Right Legs (uniform ov scale)
    setLimbSegmentBone(
      JayJoBoneIdx.THIGH_L,
      p.hipL.x,
      p.hipL.y,
      p.hipL.z,
      p.kneeL.x,
      p.kneeL.y,
      p.kneeL.z,
      p.kneePoleL.x,
      p.kneePoleL.y,
      p.kneePoleL.z,
      ov
    );
    setLimbSegmentBone(
      JayJoBoneIdx.CALF_L,
      p.kneeL.x,
      p.kneeL.y,
      p.kneeL.z,
      p.ankleL.x,
      p.ankleL.y,
      p.ankleL.z,
      p.kneePoleL.x,
      p.kneePoleL.y,
      p.kneePoleL.z,
      ov
    );

    setLimbSegmentBone(
      JayJoBoneIdx.THIGH_R,
      p.hipR.x,
      p.hipR.y,
      p.hipR.z,
      p.kneeR.x,
      p.kneeR.y,
      p.kneeR.z,
      p.kneePoleR.x,
      p.kneePoleR.y,
      p.kneePoleR.z,
      ov
    );
    setLimbSegmentBone(
      JayJoBoneIdx.CALF_R,
      p.kneeR.x,
      p.kneeR.y,
      p.kneeR.z,
      p.ankleR.x,
      p.ankleR.y,
      p.ankleR.z,
      p.kneePoleR.x,
      p.kneePoleR.y,
      p.kneePoleR.z,
      ov
    );

    // Sneakers / Feet: keep soles natural & flat when pedaling, level onto pavement when stopped
    const restFootLenL = template.boneRestLengths[JayJoBoneIdx.FOOT_L];
    const shinTiltFwdL = THREE.MathUtils.clamp(
      (p.ankleL.z - p.kneeL.z) * 0.25,
      -0.18,
      0.16
    );
    _tmpEuler.set(shinTiltFwdL * (1 - p.stationaryBlend), 0, -p.bikeRollZ * p.stationaryBlend, 'YXZ');
    _tmpQuatA.setFromEuler(_tmpEuler);
    _tmpDirA.set(-0.023, -0.028, -0.125).normalize().applyQuaternion(_tmpQuatA);
    _tmpDirB.set(0, 1, 0).applyQuaternion(_tmpQuatA);
    _footEndL.x = p.ankleL.x + _tmpDirA.x * restFootLenL;
    _footEndL.y = p.ankleL.y + _tmpDirA.y * restFootLenL;
    _footEndL.z = p.ankleL.z + _tmpDirA.z * restFootLenL;
    computeOrthonormalBoneQuat(
      p.ankleL.x,
      p.ankleL.y,
      p.ankleL.z,
      _footEndL.x,
      _footEndL.y,
      _footEndL.z,
      _tmpDirB.x,
      _tmpDirB.y,
      _tmpDirB.z,
      bones[JayJoBoneIdx.FOOT_L].quaternion
    );
    bones[JayJoBoneIdx.FOOT_L].position.set(p.ankleL.x, p.ankleL.y, p.ankleL.z);
    bones[JayJoBoneIdx.FOOT_L].scale.setScalar(ov);

    const restFootLenR = template.boneRestLengths[JayJoBoneIdx.FOOT_R];
    const shinTiltFwdR = THREE.MathUtils.clamp(
      (p.ankleR.z - p.kneeR.z) * 0.25,
      -0.18,
      0.16
    );
    _tmpEuler.set(shinTiltFwdR * (1 - p.effectiveReverse), 0, -p.bikeRollZ * p.effectiveReverse, 'YXZ');
    _tmpQuatB.setFromEuler(_tmpEuler);
    _tmpDirA.set(0.023, -0.028, -0.125).normalize().applyQuaternion(_tmpQuatB);
    _tmpDirB.set(0, 1, 0).applyQuaternion(_tmpQuatB);
    _footEndR.x = p.ankleR.x + _tmpDirA.x * restFootLenR;
    _footEndR.y = p.ankleR.y + _tmpDirA.y * restFootLenR;
    _footEndR.z = p.ankleR.z + _tmpDirA.z * restFootLenR;
    computeOrthonormalBoneQuat(
      p.ankleR.x,
      p.ankleR.y,
      p.ankleR.z,
      _footEndR.x,
      _footEndR.y,
      _footEndR.z,
      _tmpDirB.x,
      _tmpDirB.y,
      _tmpDirB.z,
      bones[JayJoBoneIdx.FOOT_R].quaternion
    );
    bones[JayJoBoneIdx.FOOT_R].position.set(p.ankleR.x, p.ankleR.y, p.ankleR.z);
    bones[JayJoBoneIdx.FOOT_R].scale.setScalar(ov);

    // Left & Right Arms + Hands (strictly uniform ov scale)
    setLimbSegmentBone(
      JayJoBoneIdx.UPPER_ARM_L,
      p.shoulderL.x,
      p.shoulderL.y,
      p.shoulderL.z,
      p.elbowL.x,
      p.elbowL.y,
      p.elbowL.z,
      p.elbowPoleL.x,
      p.elbowPoleL.y,
      p.elbowPoleL.z,
      ov
    );
    const barRx = p.barRightDir ? p.barRightDir.x : p.wristR.x - p.wristL.x;
    const barRy = p.barRightDir ? p.barRightDir.y : p.wristR.y - p.wristL.y;
    const barRz = p.barRightDir ? p.barRightDir.z : p.wristR.z - p.wristL.z;
    const pronation = p.handPronation ?? 0.5;

    computeCyclistHandFrame(
      -1,
      p.wristL.x - p.elbowL.x,
      p.wristL.y - p.elbowL.y,
      p.wristL.z - p.elbowL.z,
      barRx,
      barRy,
      barRz,
      pronation,
      _tmpDirA,
      _handPoleL,
      _handPalmScratch
    );
    const ePoleLLen = Math.hypot(p.elbowPoleL.x, p.elbowPoleL.y, p.elbowPoleL.z) || 1;
    // Share pronation across the forearm so the wrist never candy-wrapper twists on flat bars
    _forearmPoleScratch.x = (p.elbowPoleL.x / ePoleLLen) * 0.55 + _handPoleL.x * 0.45;
    _forearmPoleScratch.y = (p.elbowPoleL.y / ePoleLLen) * 0.55 + _handPoleL.y * 0.45;
    _forearmPoleScratch.z = (p.elbowPoleL.z / ePoleLLen) * 0.55 + _handPoleL.z * 0.45;
    setLimbSegmentBone(
      JayJoBoneIdx.FOREARM_L,
      p.elbowL.x,
      p.elbowL.y,
      p.elbowL.z,
      p.wristL.x,
      p.wristL.y,
      p.wristL.z,
      _forearmPoleScratch.x,
      _forearmPoleScratch.y,
      _forearmPoleScratch.z,
      ov
    );
    _handEndL.x = p.wristL.x + _tmpDirA.x * template.boneRestLengths[JayJoBoneIdx.HAND_L] * ov;
    _handEndL.y = p.wristL.y + _tmpDirA.y * template.boneRestLengths[JayJoBoneIdx.HAND_L] * ov;
    _handEndL.z = p.wristL.z + _tmpDirA.z * template.boneRestLengths[JayJoBoneIdx.HAND_L] * ov;
    setLimbSegmentBone(
      JayJoBoneIdx.HAND_L,
      p.wristL.x,
      p.wristL.y,
      p.wristL.z,
      _handEndL.x,
      _handEndL.y,
      _handEndL.z,
      _handPoleL.x,
      _handPoleL.y,
      _handPoleL.z,
      ov
    );

    setLimbSegmentBone(
      JayJoBoneIdx.UPPER_ARM_R,
      p.shoulderR.x,
      p.shoulderR.y,
      p.shoulderR.z,
      p.elbowR.x,
      p.elbowR.y,
      p.elbowR.z,
      p.elbowPoleR.x,
      p.elbowPoleR.y,
      p.elbowPoleR.z,
      ov
    );
    computeCyclistHandFrame(
      1,
      p.wristR.x - p.elbowR.x,
      p.wristR.y - p.elbowR.y,
      p.wristR.z - p.elbowR.z,
      barRx,
      barRy,
      barRz,
      pronation,
      _tmpDirA,
      _handPoleR,
      _handPalmScratch
    );
    const ePoleRLen = Math.hypot(p.elbowPoleR.x, p.elbowPoleR.y, p.elbowPoleR.z) || 1;
    _forearmPoleScratch.x = (p.elbowPoleR.x / ePoleRLen) * 0.55 + _handPoleR.x * 0.45;
    _forearmPoleScratch.y = (p.elbowPoleR.y / ePoleRLen) * 0.55 + _handPoleR.y * 0.45;
    _forearmPoleScratch.z = (p.elbowPoleR.z / ePoleRLen) * 0.55 + _handPoleR.z * 0.45;
    setLimbSegmentBone(
      JayJoBoneIdx.FOREARM_R,
      p.elbowR.x,
      p.elbowR.y,
      p.elbowR.z,
      p.wristR.x,
      p.wristR.y,
      p.wristR.z,
      _forearmPoleScratch.x,
      _forearmPoleScratch.y,
      _forearmPoleScratch.z,
      ov
    );
    _handEndR.x = p.wristR.x + _tmpDirA.x * template.boneRestLengths[JayJoBoneIdx.HAND_R] * ov;
    _handEndR.y = p.wristR.y + _tmpDirA.y * template.boneRestLengths[JayJoBoneIdx.HAND_R] * ov;
    _handEndR.z = p.wristR.z + _tmpDirA.z * template.boneRestLengths[JayJoBoneIdx.HAND_R] * ov;
    setLimbSegmentBone(
      JayJoBoneIdx.HAND_R,
      p.wristR.x,
      p.wristR.y,
      p.wristR.z,
      _handEndR.x,
      _handEndR.y,
      _handEndR.z,
      _handPoleR.x,
      _handPoleR.y,
      _handPoleR.z,
      ov
    );
  };

  return {
    group,
    setHeadHidden: (hidden: boolean) => {
      if (headHidden === hidden) return;
      headHidden = hidden;
      for (const m of headMeshes) {
        m.visible = !hidden;
      }
    },
    setTorsoHidden: (hidden: boolean) => {
      if (torsoHidden === hidden) return;
      torsoHidden = hidden;
      for (const m of torsoMeshes) {
        m.visible = !hidden;
      }
    },
    applyPose,
  };
}
