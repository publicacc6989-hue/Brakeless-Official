import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  createDefaultAutoRigFingers,
  createDefaultAutoRigJoints,
  normalizeDevAutoRigCharacterSpec,
} from './devStudioMath';
import type {
  DevAutoRigCharacterSpec,
  DevCharacterJointKey,
  DevClothingAttachment,
  DevFingerBoneName,
  DevFingerRigSpec,
} from './devStudioTypes';
import {
  estimateValueByteSize,
  getLocalAssetBlob,
  putLocalAssetBlob,
} from './localAssetCache';
import type { Vec3Like } from './ik';

const registeredCharacters = new Map<string, DevAutoRigCharacterSpec>();
const characterRegistryListeners = new Set<() => void>();

export function registerAutoRigCharacters(list?: DevAutoRigCharacterSpec[] | null): void {
  registeredCharacters.clear();
  if (Array.isArray(list)) {
    for (const raw of list) {
      const norm = normalizeDevAutoRigCharacterSpec(raw);
      if (norm) {
        registeredCharacters.set(norm.id, norm);
      }
    }
  }
  for (const cb of characterRegistryListeners) {
    try {
      cb();
    } catch {
      // ignore subscriber failure
    }
  }
}

export function getRegisteredAutoRigCharacters(): DevAutoRigCharacterSpec[] {
  return [...registeredCharacters.values()];
}

export function getRegisteredAutoRigCharacter(idOrVariant: string): DevAutoRigCharacterSpec | null {
  const cleanId = idOrVariant.startsWith('custom:') ? idOrVariant.slice(7) : idOrVariant;
  return registeredCharacters.get(cleanId) ?? null;
}

export function onAutoRigCharactersChange(cb: () => void): () => void {
  characterRegistryListeners.add(cb);
  return () => {
    characterRegistryListeners.delete(cb);
  };
}

let sharedGltfLoader: GLTFLoader | null = null;
let sharedObjLoader: OBJLoader | null = null;

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
  return sharedGltfLoader;
}

function getObjLoader(): OBJLoader {
  if (!sharedObjLoader) sharedObjLoader = new OBJLoader();
  return sharedObjLoader;
}

export function inferModelFormatFromName(
  filename: string,
  explicit?: string
): 'glb' | 'gltf' | 'obj' {
  const ext = (explicit || filename.split('.').pop() || '').toLowerCase();
  if (ext === 'obj') return 'obj';
  if (ext === 'gltf') return 'gltf';
  return 'glb';
}

export async function loadCharacterAssetObject(
  urlOrData: string,
  format: 'glb' | 'gltf' | 'obj'
): Promise<THREE.Group> {
  const src = (urlOrData || '').trim();
  if (!src) {
    throw new Error('Missing character or clothing model URL or payload.');
  }
  const isUrlLike =
    src.startsWith('/') ||
    src.startsWith('http://') ||
    src.startsWith('https://') ||
    src.startsWith('data:') ||
    src.startsWith('blob:');
  let cachedPayload: ArrayBuffer | string | null = null;
  if (isUrlLike && !src.startsWith('data:') && !src.startsWith('blob:')) {
    const cached = await getLocalAssetBlob(src);
    if (cached?.payload) {
      cachedPayload = cached.payload;
    } else {
      try {
        const res = await fetch(src);
        if (res.ok) {
          const isText = format === 'obj' || format === 'gltf';
          cachedPayload = isText ? await res.text() : await res.arrayBuffer();
          await putLocalAssetBlob({
            blobKey: src,
            format: format === 'obj' ? 'obj' : format === 'gltf' ? 'text' : 'glb',
            payload: cachedPayload,
            byteSize: estimateValueByteSize(cachedPayload),
            versionTag: src,
            savedAt: new Date().toISOString(),
          }).catch(() => {});
        }
      } catch {
        // fallback to loader URL
      }
    }
  }

  if (format === 'obj') {
    if (cachedPayload !== null) {
      const text =
        typeof cachedPayload === 'string'
          ? cachedPayload
          : new TextDecoder().decode(cachedPayload);
      const obj = getObjLoader().parse(text);
      const group = new THREE.Group();
      group.add(obj);
      return group;
    }
    if (!isUrlLike) {
      const obj = getObjLoader().parse(src);
      const group = new THREE.Group();
      group.add(obj);
      return group;
    }
    const obj = await getObjLoader().loadAsync(src);
    const group = new THREE.Group();
    group.add(obj);
    return group;
  }
  if (cachedPayload !== null) {
    const blobUrl = URL.createObjectURL(new Blob([cachedPayload]));
    try {
      const gltf = await getGltfLoader().loadAsync(blobUrl);
      const group = new THREE.Group();
      group.add(gltf.scene);
      return group;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }
  const resolvedUrl = isUrlLike ? src : `data:model/gltf-binary;base64,${src}`;
  const gltf = await getGltfLoader().loadAsync(resolvedUrl);
  const group = new THREE.Group();
  group.add(gltf.scene);
  return group;
}

/** Normalize raw uploaded character model into ~1.72m cyclist space centered around hips (y=0), facing -Z */
function normalizeRawModelBounds(root: THREE.Object3D, targetHeight = 1.72): { scale: number; pelvisYOffset: number } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return { scale: 1, pelvisYOffset: 0 };
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawH = Math.max(0.05, size.y);
  const scale = targetHeight / rawH;
  // Cyclist hips sit ~51% up from feet
  const pelvisRawY = box.min.y + rawH * 0.51;
  root.scale.multiplyScalar(scale);
  root.position.set(-center.x * scale, -pelvisRawY * scale, -center.z * scale);
  root.updateMatrixWorld(true);
  return { scale, pelvisYOffset: pelvisRawY * scale };
}

function matchBoneKeyByName(rawName: string): string | null {
  const n = rawName.toLowerCase().replace(/[\s_.-]+/g, '');
  const isLeft = /(^|[^a-z])(left|l)(?=[a-z0-9]|$)/.test(rawName.toLowerCase()) || n.includes('left') || n.endsWith('l');
  const isRight = /(^|[^a-z])(right|r)(?=[a-z0-9]|$)/.test(rawName.toLowerCase()) || n.includes('right') || n.endsWith('r');
  const side = isLeft && !isRight ? 'L' : isRight && !isLeft ? 'R' : null;

  // Fingers first
  if (n.includes('thumb')) {
    if (!side) return null;
    if (n.includes('2') || n.includes('3') || n.includes('dist') || n.includes('end') || n.includes('mid')) {
      return side === 'L' ? 'leftThumb2' : 'rightThumb2';
    }
    return side === 'L' ? 'leftThumb1' : 'rightThumb1';
  }
  if (n.includes('index')) {
    if (!side) return null;
    if (n.includes('2') || n.includes('3') || n.includes('dist') || n.includes('mid')) {
      return side === 'L' ? 'leftIndex2' : 'rightIndex2';
    }
    return side === 'L' ? 'leftIndex1' : 'rightIndex1';
  }
  if (n.includes('middle')) {
    if (!side) return null;
    if (n.includes('2') || n.includes('3') || n.includes('dist') || n.includes('mid')) {
      return side === 'L' ? 'leftMiddle2' : 'rightMiddle2';
    }
    return side === 'L' ? 'leftMiddle1' : 'rightMiddle1';
  }
  if (n.includes('ring')) {
    if (!side) return null;
    if (n.includes('2') || n.includes('3') || n.includes('dist') || n.includes('mid')) {
      return side === 'L' ? 'leftRing2' : 'rightRing2';
    }
    return side === 'L' ? 'leftRing1' : 'rightRing1';
  }
  if (n.includes('pinky') || n.includes('little')) {
    if (!side) return null;
    if (n.includes('2') || n.includes('3') || n.includes('dist') || n.includes('mid')) {
      return side === 'L' ? 'leftPinky2' : 'rightPinky2';
    }
    return side === 'L' ? 'leftPinky1' : 'rightPinky1';
  }

  // Core spine & head
  if (n.includes('hip') && !side) return 'hips';
  if (n.includes('pelvis')) return 'hips';
  if (n.includes('chest') || n.includes('upperchest') || n.includes('spine2')) return 'chest';
  if (n.includes('spine1') || n === 'spine' || n.includes('waist')) return 'spine';
  if (n.includes('neck')) return 'neck';
  if (n.includes('head') && !n.includes('top') && !n.includes('end')) return 'head';

  // Arms
  if (side && (n.includes('upperarm') || (n.includes('arm') && !n.includes('fore') && !n.includes('lower')) || n.includes('shoulder'))) {
    return side === 'L' ? 'shoulderL' : 'shoulderR';
  }
  if (side && (n.includes('forearm') || n.includes('lowerarm') || n.includes('elbow'))) {
    return side === 'L' ? 'elbowL' : 'elbowR';
  }
  if (side && (n.includes('hand') || n.includes('wrist'))) {
    return side === 'L' ? 'wristL' : 'wristR';
  }

  // Legs
  if (side && (n.includes('upleg') || n.includes('thigh'))) {
    return side === 'L' ? 'hipL' : 'hipR';
  }
  if (side && (n.includes('leg') || n.includes('calf') || n.includes('shin') || n.includes('knee'))) {
    return side === 'L' ? 'kneeL' : 'kneeR';
  }
  if (side && (n.includes('foot') || n.includes('ankle'))) {
    return side === 'L' ? 'ankleL' : 'ankleR';
  }
  return null;
}

export interface AutoDetectRigResult {
  joints: Record<DevCharacterJointKey, [number, number, number]>;
  fingers: DevFingerRigSpec[];
  detectedBoneCount: number;
  detectedFingerBoneCount: number;
  detectedNames: string[];
  hadNativeSkeleton: boolean;
}

export function autoDetectRigFromObject(object3d: THREE.Object3D): AutoDetectRigResult {
  const clone = object3d.clone(true);
  normalizeRawModelBounds(clone, 1.72);
  clone.updateMatrixWorld(true);

  const joints = createDefaultAutoRigJoints();
  const fingers = createDefaultAutoRigFingers();
  const detectedNames: string[] = [];
  let detectedBoneCount = 0;
  let detectedFingerBoneCount = 0;
  let hadNativeSkeleton = false;

  const worldPos = new THREE.Vector3();
  const foundJointMap = new Map<string, THREE.Vector3>();

  clone.traverse((child) => {
    if ((child as THREE.Bone).isBone) {
      hadNativeSkeleton = true;
      const mapped = matchBoneKeyByName(child.name);
      if (mapped && !foundJointMap.has(mapped)) {
        child.getWorldPosition(worldPos);
        foundJointMap.set(mapped, worldPos.clone());
        detectedNames.push(`${child.name} → ${mapped}`);
        detectedBoneCount++;
        if (mapped.includes('Thumb') || mapped.includes('Index') || mapped.includes('Middle') || mapped.includes('Ring') || mapped.includes('Pinky')) {
          detectedFingerBoneCount++;
        }
      }
    }
  });

  if (foundJointMap.size > 0) {
    for (const key of Object.keys(joints) as DevCharacterJointKey[]) {
      const p = foundJointMap.get(key);
      if (p) {
        joints[key] = [
          Number(p.x.toFixed(4)),
          Number(p.y.toFixed(4)),
          Number(p.z.toFixed(4)),
        ];
      }
    }
    // Realign finger base/tip positions to matched wrist/finger world coordinates
    for (const fSpec of fingers) {
      const bone1Pos = foundJointMap.get(
        `${fSpec.side === 'L' ? 'left' : 'right'}${fSpec.finger[0].toUpperCase()}${fSpec.finger.slice(1)}1`
      );
      if (bone1Pos) {
        const dx = fSpec.tipPos[0] - fSpec.basePos[0];
        const dy = fSpec.tipPos[1] - fSpec.basePos[1];
        const dz = fSpec.tipPos[2] - fSpec.basePos[2];
        fSpec.basePos = [
          Number(bone1Pos.x.toFixed(4)),
          Number(bone1Pos.y.toFixed(4)),
          Number(bone1Pos.z.toFixed(4)),
        ];
        fSpec.tipPos = [
          Number((bone1Pos.x + dx).toFixed(4)),
          Number((bone1Pos.y + dy).toFixed(4)),
          Number((bone1Pos.z + dz).toFixed(4)),
        ];
      }
    }
  } else {
    // Infer clean proportional joints from normalized mesh bounding box (works for any OBJ or unrigged GLB)
    const box = new THREE.Box3().setFromObject(clone);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      box.getSize(size);
      const halfArmSpan = Math.max(0.28, Math.min(0.88, size.x * 0.44));
      const shoulderY = box.min.y + size.y * 0.78;
      const headTopY = box.max.y - 0.02;
      const neckY = box.min.y + size.y * 0.855;
      const chestY = box.min.y + size.y * 0.71;
      const spineY = box.min.y + size.y * 0.6;
      const hipY = box.min.y + size.y * 0.51;
      const kneeY = box.min.y + size.y * 0.27;
      const ankleY = box.min.y + size.y * 0.05;

      joints.hips = [0, Number(hipY.toFixed(3)), 0];
      joints.spine = [0, Number(spineY.toFixed(3)), 0];
      joints.chest = [0, Number(chestY.toFixed(3)), 0];
      joints.neck = [0, Number(neckY.toFixed(3)), 0];
      joints.head = [0, Number(headTopY.toFixed(3)), 0];

      joints.shoulderL = [-Number((halfArmSpan * 0.27).toFixed(3)), Number(shoulderY.toFixed(3)), 0];
      joints.shoulderR = [Number((halfArmSpan * 0.27).toFixed(3)), Number(shoulderY.toFixed(3)), 0];
      joints.elbowL = [-Number((halfArmSpan * 0.62).toFixed(3)), Number((shoulderY - 0.02).toFixed(3)), 0];
      joints.elbowR = [Number((halfArmSpan * 0.62).toFixed(3)), Number((shoulderY - 0.02).toFixed(3)), 0];
      joints.wristL = [-Number((halfArmSpan * 0.94).toFixed(3)), Number((shoulderY - 0.04).toFixed(3)), 0];
      joints.wristR = [Number((halfArmSpan * 0.94).toFixed(3)), Number((shoulderY - 0.04).toFixed(3)), 0];

      const hipSep = Math.max(0.08, Math.min(0.14, size.x * 0.14));
      joints.hipL = [-Number(hipSep.toFixed(3)), Number(hipY.toFixed(3)), 0];
      joints.hipR = [Number(hipSep.toFixed(3)), Number(hipY.toFixed(3)), 0];
      joints.kneeL = [-Number(hipSep.toFixed(3)), Number(kneeY.toFixed(3)), 0];
      joints.kneeR = [Number(hipSep.toFixed(3)), Number(kneeY.toFixed(3)), 0];
      joints.ankleL = [-Number(hipSep.toFixed(3)), Number(ankleY.toFixed(3)), 0];
      joints.ankleR = [Number(hipSep.toFixed(3)), Number(ankleY.toFixed(3)), 0];
    }
  }

  return {
    joints,
    fingers,
    detectedBoneCount,
    detectedFingerBoneCount,
    detectedNames,
    hadNativeSkeleton,
  };
}

interface RigBoneDef {
  name: string;
  parentIndex: number;
  start: [number, number, number];
  end: [number, number, number];
  radius: number;
  role:
    | 'hips'
    | 'spine'
    | 'chest'
    | 'neck'
    | 'head'
    | 'upperArmL'
    | 'forearmL'
    | 'handL'
    | 'upperArmR'
    | 'forearmR'
    | 'handR'
    | 'thighL'
    | 'calfL'
    | 'footL'
    | 'thighR'
    | 'calfR'
    | 'footR'
    | 'fingerProxL'
    | 'fingerDistL'
    | 'fingerProxR'
    | 'fingerDistR';
  fingerSide?: 'left' | 'right';
  fingerName?: DevFingerBoneName;
}

const FINGER_NAMES: readonly DevFingerBoneName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

function buildRigBoneDefs(spec: DevAutoRigCharacterSpec): RigBoneDef[] {
  const j = spec.joints;
  const defs: RigBoneDef[] = [
    // 0: hips
    { name: 'hips', parentIndex: -1, start: j.hips, end: j.spine, radius: 0.16, role: 'hips' },
    // 1: spine
    { name: 'spine', parentIndex: 0, start: j.spine, end: j.chest, radius: 0.15, role: 'spine' },
    // 2: chest
    { name: 'chest', parentIndex: 1, start: j.chest, end: j.neck, radius: 0.16, role: 'chest' },
    // 3: neck
    { name: 'neck', parentIndex: 2, start: j.neck, end: [j.neck[0], (j.neck[1] + j.head[1]) * 0.45 + j.neck[1] * 0.15, j.neck[2]], radius: 0.08, role: 'neck' },
    // 4: head
    { name: 'head', parentIndex: 3, start: [j.neck[0], j.neck[1] + 0.07, j.neck[2]], end: j.head, radius: 0.14, role: 'head' },
    // 5: thighL, 6: calfL, 7: footL
    { name: 'thighL', parentIndex: 0, start: j.hipL, end: j.kneeL, radius: 0.11, role: 'thighL' },
    { name: 'calfL', parentIndex: 5, start: j.kneeL, end: j.ankleL, radius: 0.09, role: 'calfL' },
    { name: 'footL', parentIndex: 6, start: j.ankleL, end: [j.ankleL[0], j.ankleL[1] - 0.05, j.ankleL[2] - 0.14], radius: 0.08, role: 'footL' },
    // 8: thighR, 9: calfR, 10: footR
    { name: 'thighR', parentIndex: 0, start: j.hipR, end: j.kneeR, radius: 0.11, role: 'thighR' },
    { name: 'calfR', parentIndex: 8, start: j.kneeR, end: j.ankleR, radius: 0.09, role: 'calfR' },
    { name: 'footR', parentIndex: 9, start: j.ankleR, end: [j.ankleR[0], j.ankleR[1] - 0.05, j.ankleR[2] - 0.14], radius: 0.08, role: 'footR' },
    // 11: upperArmL, 12: forearmL, 13: handL
    { name: 'upperArmL', parentIndex: 2, start: j.shoulderL, end: j.elbowL, radius: 0.08, role: 'upperArmL' },
    { name: 'forearmL', parentIndex: 11, start: j.elbowL, end: j.wristL, radius: 0.07, role: 'forearmL' },
    { name: 'handL', parentIndex: 12, start: j.wristL, end: [j.wristL[0] - 0.07, j.wristL[1], j.wristL[2]], radius: 0.055, role: 'handL' },
    // 14: upperArmR, 15: forearmR, 16: handR
    { name: 'upperArmR', parentIndex: 2, start: j.shoulderR, end: j.elbowR, radius: 0.08, role: 'upperArmR' },
    { name: 'forearmR', parentIndex: 14, start: j.elbowR, end: j.wristR, radius: 0.07, role: 'forearmR' },
    { name: 'handR', parentIndex: 15, start: j.wristR, end: [j.wristR[0] + 0.07, j.wristR[1], j.wristR[2]], radius: 0.055, role: 'handR' },
  ];

  // Add 10 finger chains (proximal + distal = 20 bones)
  for (const side of ['left', 'right'] as const) {
    const handIdx = side === 'left' ? 13 : 16;
    const wrist = side === 'left' ? j.wristL : j.wristR;
    const sideSign = side === 'left' ? -1 : 1;
    const schemaSide = side === 'left' ? 'L' : 'R';
    for (const finger of FINGER_NAMES) {
      const fSpec = spec.fingers.find((f) => f.side === schemaSide && f.finger === finger);
      const len = fSpec
        ? Math.max(
            0.025,
            Math.hypot(
              fSpec.tipPos[0] - fSpec.basePos[0],
              fSpec.tipPos[1] - fSpec.basePos[1],
              fSpec.tipPos[2] - fSpec.basePos[2]
            )
          )
        : 0.07;
      const fx = fSpec ? fSpec.basePos[0] : wrist[0] + sideSign * 0.08;
      const fy = fSpec ? fSpec.basePos[1] : wrist[1];
      const fz = fSpec ? fSpec.basePos[2] : wrist[2];
      const mid: [number, number, number] = [fx + sideSign * len * 0.52, fy, fz];
      const tip: [number, number, number] = [fx + sideSign * len, fy, fz];
      const proxIdx = defs.length;
      defs.push({
        name: `${side}_${finger}_1`,
        parentIndex: handIdx,
        start: [fx, fy, fz],
        end: mid,
        radius: 0.02,
        role: side === 'left' ? 'fingerProxL' : 'fingerProxR',
        fingerSide: side,
        fingerName: finger,
      });
      defs.push({
        name: `${side}_${finger}_2`,
        parentIndex: proxIdx,
        start: mid,
        end: tip,
        radius: 0.017,
        role: side === 'left' ? 'fingerDistL' : 'fingerDistR',
        fingerSide: side,
        fingerName: finger,
      });
    }
  }
  return defs;
}

function pointSegmentDistanceSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const vz = bz - az;
  const wx = px - ax;
  const wy = py - ay;
  const wz = pz - az;
  const c1 = wx * vx + wy * vy + wz * vz;
  if (c1 <= 0) return wx * wx + wy * wy + wz * wz;
  const c2 = vx * vx + vy * vy + vz * vz;
  if (c2 <= c1) {
    const dx = px - bx;
    const dy = py - by;
    const dz = pz - bz;
    return dx * dx + dy * dy + dz * dz;
  }
  const b = c1 / c2;
  const dx = px - (ax + b * vx);
  const dy = py - (ay + b * vy);
  const dz = pz - (az + b * vz);
  return dx * dx + dy * dy + dz * dz;
}

function computeCapsuleSkinAttributes(
  geometry: THREE.BufferGeometry,
  boneDefs: RigBoneDef[],
  allowedBoneIndices?: Set<number>
): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const candidateIndices: number[] = [];
  for (let b = 0; b < boneDefs.length; b++) {
    if (!allowedBoneIndices || allowedBoneIndices.has(b)) {
      candidateIndices.push(b);
    }
  }
  if (candidateIndices.length === 0) {
    for (let b = 0; b < boneDefs.length; b++) candidateIndices.push(b);
  }

  for (let v = 0; v < count; v++) {
    const px = posAttr.getX(v);
    const py = posAttr.getY(v);
    const pz = posAttr.getZ(v);

    let best0 = candidateIndices[0];
    let best1 = candidateIndices[0];
    let best2 = candidateIndices[0];
    let best3 = candidateIndices[0];
    let w0 = -1;
    let w1 = -1;
    let w2 = -1;
    let w3 = -1;

    for (let k = 0; k < candidateIndices.length; k++) {
      const b = candidateIndices[k];
      const def = boneDefs[b];
      const dSq = pointSegmentDistanceSq(
        px,
        py,
        pz,
        def.start[0],
        def.start[1],
        def.start[2],
        def.end[0],
        def.end[1],
        def.end[2]
      );
      const rSq = Math.max(0.0004, def.radius * def.radius);
      const score = Math.exp(-dSq / (rSq * 2.4)) + 1e-6 / (dSq + 0.002);
      if (score > w0) {
        w3 = w2; best3 = best2;
        w2 = w1; best2 = best1;
        w1 = w0; best1 = best0;
        w0 = score; best0 = b;
      } else if (score > w1) {
        w3 = w2; best3 = best2;
        w2 = w1; best2 = best1;
        w1 = score; best1 = b;
      } else if (score > w2) {
        w3 = w2; best3 = best2;
        w2 = score; best2 = b;
      } else if (score > w3) {
        w3 = score; best3 = b;
      }
    }

    const total = Math.max(1e-7, Math.max(0, w0) + Math.max(0, w1) + Math.max(0, w2) + Math.max(0, w3));
    const o = v * 4;
    skinIndices[o] = best0;
    skinIndices[o + 1] = best1;
    skinIndices[o + 2] = best2;
    skinIndices[o + 3] = best3;
    skinWeights[o] = Math.max(0, w0) / total;
    skinWeights[o + 1] = Math.max(0, w1) / total;
    skinWeights[o + 2] = Math.max(0, w2) / total;
    skinWeights[o + 3] = Math.max(0, w3) / total;
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function getAllowedBoneSetForClothingSlot(slot: DevClothingAttachment['slot'], boneDefs: RigBoneDef[]): Set<number> | undefined {
  if (slot === 'helmet') return new Set([3, 4]);
  if (slot === 'top') {
    const s = new Set([0, 1, 2, 3, 11, 12, 14, 15]);
    return s;
  }
  if (slot === 'bottom') return new Set([0, 5, 6, 8, 9]);
  if (slot === 'shoes') return new Set([6, 7, 9, 10]);
  if (slot === 'backpack') return new Set([1, 2]);
  if (slot === 'gloves') {
    const s = new Set([12, 13, 15, 16]);
    boneDefs.forEach((d, idx) => {
      if (d.role.startsWith('finger')) s.add(idx);
    });
    return s;
  }
  return undefined;
}

export interface AutoRiggedCharacterInstance {
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  boneDefs: RigBoneDef[];
  headGroup: THREE.Group;
  clothingRoot: THREE.Group;
  setHeadHidden: (hidden: boolean) => void;
  setTorsoHidden: (hidden: boolean) => void;
  applyPose: (params: {
    hips: Vec3Like;
    torsoQuat: THREE.Quaternion;
    headWorldQuat: THREE.Quaternion;
    headOffset: Vec3Like;
    spineBendRad: number;
    hipL: Vec3Like;
    kneeL: Vec3Like;
    ankleL: Vec3Like;
    hipR: Vec3Like;
    kneeR: Vec3Like;
    ankleR: Vec3Like;
    shoulderL: Vec3Like;
    elbowL: Vec3Like;
    wristL: Vec3Like;
    shoulderR: Vec3Like;
    elbowR: Vec3Like;
    wristR: Vec3Like;
    barRightDir: Vec3Like;
    handPronation: number;
    gripAmount?: number;
    spec: DevAutoRigCharacterSpec;
  }) => void;
  buildSkeletonOverlay: () => THREE.Group;
  dispose: () => void;
}

function orientBoneWorld(
  bone: THREE.Bone,
  startWorld: Vec3Like,
  endWorld: Vec3Like,
  poleWorld: Vec3Like,
  restStart: [number, number, number],
  restEnd: [number, number, number],
  restDirInv: THREE.Quaternion
): void {
  const dx = endWorld.x - startWorld.x;
  const dy = endWorld.y - startWorld.y;
  const dz = endWorld.z - startWorld.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) return;

  const restLen = Math.hypot(
    restEnd[0] - restStart[0],
    restEnd[1] - restStart[1],
    restEnd[2] - restStart[2]
  );

  const forward = new THREE.Vector3(dx / len, dy / len, dz / len);
  const up = new THREE.Vector3(poleWorld.x, poleWorld.y, poleWorld.z);
  const side = new THREE.Vector3().crossVectors(up, forward);
  if (side.lengthSq() < 1e-6) {
    up.set(0, 1, 0);
    side.crossVectors(up, forward);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  }
  side.normalize();
  const orthoUp = new THREE.Vector3().crossVectors(forward, side).normalize();

  const targetBasis = new THREE.Matrix4().makeBasis(side, orthoUp, forward);
  const worldQuat = new THREE.Quaternion().setFromRotationMatrix(targetBasis).multiply(restDirInv);

  bone.position.set(startWorld.x, startWorld.y, startWorld.z);
  bone.quaternion.copy(worldQuat);
  const scaleFactor = restLen > 1e-4 ? THREE.MathUtils.clamp(len / restLen, 0.72, 1.35) : 1;
  bone.scale.setScalar(scaleFactor);
}

/**
 * Loads an Auto-Rigged character spec + its grouped clothing into a single unified
 * THREE.Skeleton with arm, spine, head, leg, and 10-finger articulation.
 */
export async function instantiateAutoRigCharacter(
  spec: DevAutoRigCharacterSpec
): Promise<AutoRiggedCharacterInstance> {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.name = `autorig_${spec.id}`;

  const rawModel = await loadCharacterAssetObject(
    spec.payloadUrl || spec.payloadData,
    spec.format
  );
  normalizeRawModelBounds(rawModel, 1.72 * (spec.scale || 1));
  if (spec.rootOffset) {
    rawModel.position.x += spec.rootOffset[0];
    rawModel.position.y += spec.rootOffset[1];
    rawModel.position.z += spec.rootOffset[2];
  }
  if (spec.rootRotationDeg) {
    rawModel.rotation.x += THREE.MathUtils.degToRad(spec.rootRotationDeg[0]);
    rawModel.rotation.y += THREE.MathUtils.degToRad(spec.rootRotationDeg[1]);
    rawModel.rotation.z += THREE.MathUtils.degToRad(spec.rootRotationDeg[2]);
  }
  rawModel.updateMatrixWorld(true);

  const boneDefs = buildRigBoneDefs(spec);
  const bones: THREE.Bone[] = boneDefs.map((def) => {
    const b = new THREE.Bone();
    b.name = def.name;
    b.position.set(def.start[0], def.start[1], def.start[2]);
    return b;
  });

  // Flat root hierarchy inside skeletonGroup allows exact world-space bone matrix driving without parent-inverse drift
  const skeletonAnchor = new THREE.Group();
  for (const b of bones) skeletonAnchor.add(b);
  root.add(skeletonAnchor);
  root.updateMatrixWorld(true);

  const boneInverses = boneDefs.map((def) => {
    const m = new THREE.Matrix4().makeTranslation(def.start[0], def.start[1], def.start[2]);
    return m.invert();
  });
  const skeleton = new THREE.Skeleton(bones, boneInverses);

  // Compute rest inverse basis per bone
  const restDirInvs = boneDefs.map((def) => {
    const rx = def.end[0] - def.start[0];
    const ry = def.end[1] - def.start[1];
    const rz = def.end[2] - def.start[2];
    const rLen = Math.hypot(rx, ry, rz) || 1;
    const fwd = new THREE.Vector3(rx / rLen, ry / rLen, rz / rLen);
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(up, fwd);
    if (side.lengthSq() < 1e-6) {
      up.set(0, 0, 1);
      side.crossVectors(up, fwd);
    }
    side.normalize();
    const oUp = new THREE.Vector3().crossVectors(fwd, side).normalize();
    const basis = new THREE.Matrix4().makeBasis(side, oUp, fwd);
    return new THREE.Quaternion().setFromRotationMatrix(basis).invert();
  });

  const headMeshes: THREE.Object3D[] = [];
  const torsoMeshes: THREE.Object3D[] = [];
  const boundMeshesGroup = new THREE.Group();
  const clothingRoot = new THREE.Group();
  clothingRoot.name = `${spec.id}_clothing_group`;
  root.add(boundMeshesGroup);
  boundMeshesGroup.add(clothingRoot);

  const bindTreeToSkeleton = (
    sourceTree: THREE.Object3D,
    targetParent: THREE.Object3D,
    allowedBoneSet?: Set<number>,
    tintColor?: string,
    slot?: DevClothingAttachment['slot']
  ) => {
    sourceTree.updateMatrixWorld(true);
    sourceTree.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      geo.computeBoundingBox();
      disposables.push(geo);

      computeCapsuleSkinAttributes(geo, boneDefs, allowedBoneSet);

      let mat: THREE.Material | THREE.Material[];
      if (Array.isArray(mesh.material)) {
        mat = mesh.material.map((m) => {
          const cloned = m.clone();
          if (tintColor && 'color' in cloned && (cloned as any).color?.set) {
            (cloned as any).color.set(tintColor);
          }
          disposables.push(cloned);
          return cloned;
        });
      } else if (mesh.material) {
        const cloned = mesh.material.clone();
        if (tintColor && 'color' in cloned && (cloned as any).color?.set) {
          (cloned as any).color.set(tintColor);
        }
        disposables.push(cloned);
        mat = cloned;
      } else {
        const fallback = new THREE.MeshStandardMaterial({
          color: tintColor || '#94a3b8',
          roughness: 0.65,
          metalness: 0.08,
        });
        disposables.push(fallback);
        mat = fallback;
      }

      const skinned = new THREE.SkinnedMesh(geo, mat);
      skinned.castShadow = true;
      skinned.receiveShadow = true;
      skinned.frustumCulled = false;
      skinned.bind(skeleton, new THREE.Matrix4());
      targetParent.add(skinned);

      // Track head / torso regions for FPV / chest camera hiding
      const box = geo.boundingBox;
      if (box) {
        const cy = (box.min.y + box.max.y) * 0.5;
        if (slot === 'helmet' || cy >= spec.joints.neck[1] + 0.03) {
          headMeshes.push(skinned);
        } else if (
          slot === 'top' ||
          slot === 'backpack' ||
          (cy >= spec.joints.hips[1] + 0.12 && cy < spec.joints.neck[1] + 0.03)
        ) {
          torsoMeshes.push(skinned);
        }
      }
    });
  };

  // Bind main character meshes
  bindTreeToSkeleton(rawModel, boundMeshesGroup);

  // Load and auto-group clothing attachments into the character skeleton
  for (const cloth of spec.clothing) {
    if (!cloth.autoGroupWithCharacter || cloth.visible === false) continue;
    try {
      const clothObj = await loadCharacterAssetObject(
        cloth.payloadUrl || cloth.payloadData,
        cloth.format
      );
      clothObj.position.set(cloth.offset[0], cloth.offset[1], cloth.offset[2]);
      clothObj.rotation.set(
        THREE.MathUtils.degToRad(cloth.rotationDeg[0]),
        THREE.MathUtils.degToRad(cloth.rotationDeg[1]),
        THREE.MathUtils.degToRad(cloth.rotationDeg[2])
      );
      clothObj.scale.set(cloth.scale[0], cloth.scale[1], cloth.scale[2]);
      clothObj.updateMatrixWorld(true);

      if (cloth.bindToBones) {
        const allowed = getAllowedBoneSetForClothingSlot(cloth.slot, boneDefs);
        bindTreeToSkeleton(clothObj, clothingRoot, allowed, undefined, cloth.slot);
      } else {
        // Attach statically to nearest logical bone (e.g., helmet -> head bone, backpack -> chest bone)
        const targetBoneIdx =
          cloth.slot === 'helmet'
            ? 4
            : cloth.slot === 'backpack' || cloth.slot === 'top'
              ? 2
              : cloth.slot === 'bottom'
                ? 0
                : 2;
        bones[targetBoneIdx]?.add(clothObj);
        if (cloth.slot === 'helmet') headMeshes.push(clothObj);
        else if (cloth.slot === 'top' || cloth.slot === 'backpack') torsoMeshes.push(clothObj);
      }
    } catch {
      // Ignore individual broken clothing asset URL so character still renders cleanly
    }
  }

  const headGroup = new THREE.Group();
  root.add(headGroup);

  const _up = new THREE.Vector3(0, 1, 0);
  const _fwd = new THREE.Vector3(0, 0, -1);
  const _vA = new THREE.Vector3();
  const _vB = new THREE.Vector3();
  const _vC = new THREE.Vector3();

  const applyPose: AutoRiggedCharacterInstance['applyPose'] = ({
    hips,
    torsoQuat,
    headWorldQuat,
    headOffset,
    hipL,
    kneeL,
    ankleL,
    hipR,
    kneeR,
    ankleR,
    shoulderL,
    elbowL,
    wristL,
    shoulderR,
    elbowR,
    wristR,
    barRightDir,
    gripAmount = 0.85,
    spec: activeSpec,
  }) => {
    const torsoUp = _vA.set(0, 1, 0).applyQuaternion(torsoQuat).normalize();
    const torsoFwd = _vB.set(0, 0, -1).applyQuaternion(torsoQuat).normalize();

    const j = activeSpec.joints;
    const pelvisLen = Math.max(0.1, j.spine[1] - j.hips[1]);
    const spineLen = Math.max(0.1, j.chest[1] - j.spine[1]);
    const chestLen = Math.max(0.1, j.neck[1] - j.chest[1]);
    const neckLen = Math.max(0.05, 0.08);
    const headLen = Math.max(0.1, j.head[1] - j.neck[1] - neckLen);

    const pSpine = {
      x: hips.x + torsoUp.x * pelvisLen,
      y: hips.y + torsoUp.y * pelvisLen,
      z: hips.z + torsoUp.z * pelvisLen,
    };
    const pChest = {
      x: pSpine.x + torsoUp.x * spineLen,
      y: pSpine.y + torsoUp.y * spineLen,
      z: pSpine.z + torsoUp.z * spineLen,
    };
    const pNeck = {
      x: pChest.x + torsoUp.x * chestLen,
      y: pChest.y + torsoUp.y * chestLen,
      z: pChest.z + torsoUp.z * chestLen,
    };
    const pHeadBase = {
      x: pNeck.x + headOffset.x * 0.4 + _up.set(0, 1, 0).applyQuaternion(headWorldQuat).x * neckLen,
      y: pNeck.y + headOffset.y * 0.4 + _up.y * neckLen,
      z: pNeck.z + headOffset.z * 0.4 + _up.z * neckLen,
    };
    const headUp = _vC.set(0, 1, 0).applyQuaternion(headWorldQuat).normalize();
    const headFwd = _fwd.set(0, 0, -1).applyQuaternion(headWorldQuat).normalize();
    const pHeadTop = {
      x: pHeadBase.x + headUp.x * headLen,
      y: pHeadBase.y + headUp.y * headLen,
      z: pHeadBase.z + headUp.z * headLen,
    };

    orientBoneWorld(bones[0], hips, pSpine, torsoFwd, boneDefs[0].start, boneDefs[0].end, restDirInvs[0]);
    orientBoneWorld(bones[1], pSpine, pChest, torsoFwd, boneDefs[1].start, boneDefs[1].end, restDirInvs[1]);
    orientBoneWorld(bones[2], pChest, pNeck, torsoFwd, boneDefs[2].start, boneDefs[2].end, restDirInvs[2]);
    orientBoneWorld(bones[3], pNeck, pHeadBase, headFwd, boneDefs[3].start, boneDefs[3].end, restDirInvs[3]);
    orientBoneWorld(bones[4], pHeadBase, pHeadTop, headFwd, boneDefs[4].start, boneDefs[4].end, restDirInvs[4]);

    // Legs
    orientBoneWorld(bones[5], hipL, kneeL, { x: 0, y: 0, z: -1 }, boneDefs[5].start, boneDefs[5].end, restDirInvs[5]);
    orientBoneWorld(bones[6], kneeL, ankleL, { x: 0, y: 0, z: -1 }, boneDefs[6].start, boneDefs[6].end, restDirInvs[6]);
    orientBoneWorld(
      bones[7],
      ankleL,
      { x: ankleL.x, y: ankleL.y - 0.04, z: ankleL.z - 0.14 },
      { x: 0, y: 1, z: 0 },
      boneDefs[7].start,
      boneDefs[7].end,
      restDirInvs[7]
    );
    orientBoneWorld(bones[8], hipR, kneeR, { x: 0, y: 0, z: -1 }, boneDefs[8].start, boneDefs[8].end, restDirInvs[8]);
    orientBoneWorld(bones[9], kneeR, ankleR, { x: 0, y: 0, z: -1 }, boneDefs[9].start, boneDefs[9].end, restDirInvs[9]);
    orientBoneWorld(
      bones[10],
      ankleR,
      { x: ankleR.x, y: ankleR.y - 0.04, z: ankleR.z - 0.14 },
      { x: 0, y: 1, z: 0 },
      boneDefs[10].start,
      boneDefs[10].end,
      restDirInvs[10]
    );

    // Arms
    orientBoneWorld(bones[11], shoulderL, elbowL, { x: 0, y: 1, z: 0 }, boneDefs[11].start, boneDefs[11].end, restDirInvs[11]);
    orientBoneWorld(bones[12], elbowL, wristL, { x: 0, y: 1, z: 0 }, boneDefs[12].start, boneDefs[12].end, restDirInvs[12]);
    orientBoneWorld(bones[14], shoulderR, elbowR, { x: 0, y: 1, z: 0 }, boneDefs[14].start, boneDefs[14].end, restDirInvs[14]);
    orientBoneWorld(bones[15], elbowR, wristR, { x: 0, y: 1, z: 0 }, boneDefs[15].start, boneDefs[15].end, restDirInvs[15]);

    // Hands & 10 Fingers (curled cleanly around handlebar grip!)
    const poseSideHandAndFingers = (
      side: 'left' | 'right',
      handBoneIdx: number,
      firstFingerBoneIdx: number,
      elbowPos: Vec3Like,
      wristPos: Vec3Like
    ) => {
      const fDir = new THREE.Vector3(
        wristPos.x - elbowPos.x,
        wristPos.y - elbowPos.y,
        wristPos.z - elbowPos.z
      ).normalize();
      if (fDir.lengthSq() < 1e-5) fDir.set(side === 'left' ? -1 : 1, -0.3, -0.5).normalize();

      const palmAxis = new THREE.Vector3(barRightDir.x, barRightDir.y, barRightDir.z).normalize();
      if (palmAxis.lengthSq() < 1e-5) palmAxis.set(1, 0, 0);
      const handEnd = {
        x: wristPos.x + fDir.x * 0.07,
        y: wristPos.y + fDir.y * 0.07,
        z: wristPos.z + fDir.z * 0.07,
      };
      orientBoneWorld(
        bones[handBoneIdx],
        wristPos,
        handEnd,
        { x: 0, y: 1, z: 0 },
        boneDefs[handBoneIdx].start,
        boneDefs[handBoneIdx].end,
        restDirInvs[handBoneIdx]
      );

      const handDown = new THREE.Vector3(0, -1, 0);
      const sideSign = side === 'left' ? -1 : 1;

      for (let fi = 0; fi < FINGER_NAMES.length; fi++) {
        const finger = FINGER_NAMES[fi];
        const proxIdx = firstFingerBoneIdx + fi * 2;
        const distIdx = proxIdx + 1;
        const schemaSide = side === 'left' ? 'L' : 'R';
        const fSpec = activeSpec.fingers.find((f) => f.side === schemaSide && f.finger === finger);
        const fingerCurlNorm = fSpec ? fSpec.curlDeg / 90 : 0.55;
        const curlVal = Math.max(0, Math.min(1, fingerCurlNorm * (0.45 + 0.55 * gripAmount)));
        const spreadRad = THREE.MathUtils.degToRad((fSpec?.spreadDeg ?? 0) + (fi - 2) * 3.5);
        const fLen = fSpec
          ? Math.max(
              0.025,
              Math.hypot(
                fSpec.tipPos[0] - fSpec.basePos[0],
                fSpec.tipPos[1] - fSpec.basePos[1],
                fSpec.tipPos[2] - fSpec.basePos[2]
              )
            )
          : 0.068;
        const segLen = fLen * 0.5;

        const baseZ = (fi - 2) * 0.017;
        const startPos = {
          x: handEnd.x + (finger === 'thumb' ? -fDir.x * 0.025 + sideSign * 0.018 : 0),
          y: handEnd.y + (finger === 'thumb' ? -0.012 : 0.005),
          z: handEnd.z + baseZ + (finger === 'thumb' ? -0.02 : 0),
        };

        const ang1 = curlVal * 1.15;
        const ang2 = curlVal * 2.1;
        const dir1 = fDir
          .clone()
          .multiplyScalar(Math.cos(ang1))
          .addScaledVector(handDown, Math.sin(ang1))
          .addScaledVector(palmAxis, Math.sin(spreadRad) * 0.25)
          .normalize();
        const midPos = {
          x: startPos.x + dir1.x * segLen,
          y: startPos.y + dir1.y * segLen,
          z: startPos.z + dir1.z * segLen,
        };
        const dir2 = fDir
          .clone()
          .multiplyScalar(Math.cos(ang2))
          .addScaledVector(handDown, Math.sin(ang2))
          .normalize();
        const tipPos = {
          x: midPos.x + dir2.x * segLen,
          y: midPos.y + dir2.y * segLen,
          z: midPos.z + dir2.z * segLen,
        };

        orientBoneWorld(
          bones[proxIdx],
          startPos,
          midPos,
          { x: 0, y: 1, z: 0 },
          boneDefs[proxIdx].start,
          boneDefs[proxIdx].end,
          restDirInvs[proxIdx]
        );
        orientBoneWorld(
          bones[distIdx],
          midPos,
          tipPos,
          { x: 0, y: 1, z: 0 },
          boneDefs[distIdx].start,
          boneDefs[distIdx].end,
          restDirInvs[distIdx]
        );
      }
    };

    // Finger bones start at index 17: left 17..26 (5x2), right 27..36 (5x2)
    poseSideHandAndFingers('left', 13, 17, elbowL, wristL);
    poseSideHandAndFingers('right', 16, 27, elbowR, wristR);
  };

  const buildSkeletonOverlay = (): THREE.Group => {
    const overlay = new THREE.Group();
    const jointGeo = new THREE.SphereGeometry(0.017, 10, 8);
    const fingerGeo = new THREE.SphereGeometry(0.0085, 8, 6);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
    const fingerLineMat = new THREE.LineBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.9 });
    const jointMatCore = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const jointMatLimb = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const jointMatFinger = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    boneDefs.forEach((def, idx) => {
      const isFinger = def.role.startsWith('finger');
      const sphere = new THREE.Mesh(
        isFinger ? fingerGeo : jointGeo,
        isFinger ? jointMatFinger : idx <= 4 ? jointMatCore : jointMatLimb
      );
      sphere.position.set(def.start[0], def.start[1], def.start[2]);
      overlay.add(sphere);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(def.start[0], def.start[1], def.start[2]),
        new THREE.Vector3(def.end[0], def.end[1], def.end[2]),
      ]);
      overlay.add(new THREE.Line(lineGeo, isFinger ? fingerLineMat : lineMat));
    });

    return overlay;
  };

  return {
    root,
    skeleton,
    bones,
    boneDefs,
    headGroup,
    clothingRoot,
    setHeadHidden: (hidden: boolean) => {
      for (const m of headMeshes) m.visible = !hidden;
    },
    setTorsoHidden: (hidden: boolean) => {
      for (const m of torsoMeshes) m.visible = !hidden;
    },
    applyPose,
    buildSkeletonOverlay,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
