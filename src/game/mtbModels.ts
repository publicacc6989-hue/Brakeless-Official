import * as THREE from 'three';
import { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ensureSmoothMaterials, loadSmoothGlb } from './smoothShading';
import { MTB_FORKS, MtbForkId, MtbFramesetId, MtbWheelSizeId } from './types';

export const NANDOR_FRAME_GLB_URL = '/models/nandor-frame.glb';

export const MTB_FORK_URLS: Record<MtbForkId, string> = {
  'enchanted-gravel-27': '/models/enchanted-gravel-27-fork.glb',
  'hassns-rigid-fork': '/models/hassns-rigid-fork.glb',
  'kocevlo-gravel-fork': '/models/kocevlo-gravel-fork.glb',
};

// Measured from /public/models/nandor-frame.glb raw vertex bounds:
// Mirror (BB cups) center ≈ (0, -0.0248, +0.0766)
// Rear dropout center ≈ (0, +0.2718, +1.5276), inner spacing 0.5048
// Seat tube collar top ≈ (0, +1.2446, +0.2432)
// Head tube top ≈ (0, +1.835, -1.400), head tube bottom ≈ (0, +1.595, -1.495)
// At scale 0.312 and rotX = 0.104091 rad (5.964 deg):
// - BB lands on (0, geo.bbY, geo.bbZ)
// - Rear dropout axle lands on (0, geo.axleY, 0.4799) -> BB drop = 45mm
// - 29er rear tire has +24mm seatstay/BB clearance
const NANDOR_GLB_SCALE = 0.312;
const NANDOR_GLB_ROT_X = 0.104091;
const NANDOR_RAW_BB = new THREE.Vector3(0, -0.0248, 0.0766);
const NANDOR_RAW_SEAT_TOP = new THREE.Vector3(0, 1.2446, 0.2432);
const NANDOR_RAW_HEAD_TOP = new THREE.Vector3(0, 1.835, -1.4);
const NANDOR_RAW_HEAD_BOT = new THREE.Vector3(0, 1.595, -1.495);

// Measured from raw GLB vertices after rotating Y by PI (-Z forward in Apex Fixed):
// Target inner dropout width ≈ 0.114m cleanly brackets the 104mm front disc hub & 160mm rotor.
interface ForkCalibration {
  rotY: number;
  crownPt: [number, number, number];
  axlePt: [number, number, number];
  rawInnerWidth: number;
  steererClipMaxY: number | null;
}

const FORK_CALIBRATIONS: Record<MtbForkId, ForkCalibration> = {
  'enchanted-gravel-27': {
    rotY: Math.PI,
    crownPt: [0, 0.24, 0.0337],
    axlePt: [0, -0.9207, -0.0677],
    rawInnerWidth: 0.298,
    steererClipMaxY: null,
  },
  'hassns-rigid-fork': {
    rotY: Math.PI,
    crownPt: [0, 0.22, -0.0028],
    axlePt: [0, -0.9232, -0.0206],
    rawInnerWidth: 0.26,
    steererClipMaxY: null,
  },
  'kocevlo-gravel-fork': {
    rotY: Math.PI,
    crownPt: [0, 0.46, 0.0614],
    axlePt: [0, -0.9217, -0.0775],
    rawInnerWidth: 0.282,
    steererClipMaxY: 0.525,
  },
};

const TARGET_FORK_INNER_WIDTH_METERS = 0.114;

let cachedNandorGltf: GLTF | null = null;
let nandorLoadPromise: Promise<GLTF> | null = null;
const nandorListeners = new Set<() => void>();

const cachedForkScenes = new Map<MtbForkId, THREE.Object3D>();
const forkLoadPromises = new Map<MtbForkId, Promise<THREE.Object3D>>();
const forkListeners = new Map<MtbForkId, Set<() => void>>();

const anyMtbModelListeners = new Set<() => void>();

function notifyAnyMtbModelReady(): void {
  for (const cb of Array.from(anyMtbModelListeners)) {
    cb();
  }
}

export function onAnyMtbModelReady(cb: () => void): () => void {
  anyMtbModelListeners.add(cb);
  return () => {
    anyMtbModelListeners.delete(cb);
  };
}

export function getCachedNandorFrameGlb(): GLTF | null {
  return cachedNandorGltf;
}

export function loadNandorFrameGlb(): Promise<GLTF> {
  if (cachedNandorGltf) return Promise.resolve(cachedNandorGltf);
  if (!nandorLoadPromise) {
    nandorLoadPromise = loadSmoothGlb(NANDOR_FRAME_GLB_URL)
      .then((gltf) => {
        cachedNandorGltf = gltf;
        for (const cb of Array.from(nandorListeners)) {
          cb();
        }
        nandorListeners.clear();
        notifyAnyMtbModelReady();
        return gltf;
      })
      .catch((err) => {
        nandorLoadPromise = null;
        throw err;
      });
  }
  return nandorLoadPromise;
}

export function onNandorFrameGlbReady(cb: () => void): () => void {
  if (cachedNandorGltf) {
    cb();
    return () => {};
  }
  nandorListeners.add(cb);
  loadNandorFrameGlb().catch(() => {});
  return () => {
    nandorListeners.delete(cb);
  };
}

export function getCachedMtbForkGlb(id: MtbForkId): THREE.Object3D | null {
  return cachedForkScenes.get(id) ?? null;
}

export function loadMtbForkGlb(id: MtbForkId): Promise<THREE.Object3D> {
  const existing = cachedForkScenes.get(id);
  if (existing) return Promise.resolve(existing);

  const pending = forkLoadPromises.get(id);
  if (pending) return pending;

  const url = MTB_FORK_URLS[id];
  const promise = loadSmoothGlb(url)
    .then((gltf) => {
      cachedForkScenes.set(id, gltf.scene);
      const listeners = forkListeners.get(id);
      if (listeners) {
        for (const cb of Array.from(listeners)) cb();
        listeners.clear();
      }
      notifyAnyMtbModelReady();
      return gltf.scene;
    })
    .catch((err) => {
      forkLoadPromises.delete(id);
      throw err;
    });

  forkLoadPromises.set(id, promise);
  return promise;
}

export function onMtbForkGlbReady(id: MtbForkId, cb: () => void): () => void {
  if (cachedForkScenes.has(id)) {
    cb();
    return () => {};
  }
  let set = forkListeners.get(id);
  if (!set) {
    set = new Set();
    forkListeners.set(id, set);
  }
  set.add(cb);
  loadMtbForkGlb(id).catch(() => {});
  return () => {
    set?.delete(cb);
  };
}

let mtbPreloadStarted = false;

export function preloadMtbModels(): void {
  if (mtbPreloadStarted) return;
  mtbPreloadStarted = true;
  void (async () => {
    if (!cachedNandorGltf) {
      try {
        await loadNandorFrameGlb();
      } catch {
        // ignore preload failures
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    for (const fork of MTB_FORKS) {
      if (!cachedForkScenes.has(fork.id)) {
        try {
          await loadMtbForkGlb(fork.id);
        } catch {
          // ignore preload failures
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    }
  })();
}

export function transformNandorRawPoint(
  raw: THREE.Vector3,
  bbY: number,
  bbZ: number
): THREE.Vector3 {
  const dy = (raw.y - NANDOR_RAW_BB.y) * NANDOR_GLB_SCALE;
  const dz = (raw.z - NANDOR_RAW_BB.z) * NANDOR_GLB_SCALE;
  const c = Math.cos(NANDOR_GLB_ROT_X);
  const s = Math.sin(NANDOR_GLB_ROT_X);
  return new THREE.Vector3(
    raw.x * NANDOR_GLB_SCALE,
    bbY + dy * c - dz * s,
    bbZ + dy * s + dz * c
  );
}

export interface MountedNandorGlb {
  frameGroup: THREE.Group;
  seatCollarLocalPos: THREE.Vector3;
  headTopLocalPos: THREE.Vector3;
  headBotLocalPos: THREE.Vector3;
}

export function createNandorFrameGlbAssembly(
  gltf: GLTF,
  bbY: number,
  bbZ: number,
  disposables: Array<{ dispose: () => void }>,
  customPaint: boolean,
  customHex: string
): MountedNandorGlb {
  const clone = gltf.scene.clone(true);
  const customColor = customPaint ? new THREE.Color(customHex || '#e6e8ec') : null;

  const nodesToRemove: THREE.Object3D[] = [];
  clone.traverse((obj) => {
    const nm = (obj.name || '').toLowerCase();
    // Skip Blender horizontal origin stencil planes lying at Y=0 across [-0.5..+0.5]
    if (nm === 'plane' || nm.startsWith('plane ') || nm.startsWith('plane_')) {
      nodesToRemove.push(obj);
      return;
    }
    if (!(obj instanceof THREE.Mesh)) return;

    const isBbCup = nm === 'mirror' || nm.startsWith('mirror');
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const cloned = m.clone();
      disposables.push(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (customColor && !isBbCup) {
          cloned.color.copy(customColor);
        }
        ensureSmoothMaterials(cloned);
        cloned.needsUpdate = true;
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: 'frame' };
  });

  for (const n of nodesToRemove) {
    n.removeFromParent();
  }

  // Shift raw model so rawBB is at local origin before rotX + scale, then place at (0, bbY, bbZ)
  const rawShift = new THREE.Group();
  clone.position.copy(NANDOR_RAW_BB).multiplyScalar(-1);
  rawShift.add(clone);

  const frameGroup = new THREE.Group();
  frameGroup.name = 'ElvesNandorGlbFrame';
  frameGroup.userData = { studioKind: 'part', studioPart: 'frame' };
  frameGroup.position.set(0, bbY, bbZ);
  frameGroup.rotation.x = NANDOR_GLB_ROT_X;
  frameGroup.scale.setScalar(NANDOR_GLB_SCALE);
  frameGroup.add(rawShift);

  return {
    frameGroup,
    seatCollarLocalPos: transformNandorRawPoint(NANDOR_RAW_SEAT_TOP, bbY, bbZ),
    headTopLocalPos: transformNandorRawPoint(NANDOR_RAW_HEAD_TOP, bbY, bbZ),
    headBotLocalPos: transformNandorRawPoint(NANDOR_RAW_HEAD_BOT, bbY, bbZ),
  };
}

function createSteererTrimmedGeometry(
  sourceGeo: THREE.BufferGeometry,
  maxY: number
): THREE.BufferGeometry {
  const nonIndexed = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  const posAttr = nonIndexed.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = nonIndexed.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = nonIndexed.getAttribute('uv') as THREE.BufferAttribute | undefined;

  const triCount = Math.floor(posAttr.count / 3);
  const keptPos: number[] = [];
  const keptNorm: number[] = [];
  const keptUv: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const y0 = posAttr.getY(i0);
    const y1 = posAttr.getY(i0 + 1);
    const y2 = posAttr.getY(i0 + 2);
    // Keep triangles below the cut plane; clamp straddling boundary vertices cleanly into headtube
    if (y0 > maxY && y1 > maxY && y2 > maxY) continue;
    for (let k = 0; k < 3; k++) {
      const idx = i0 + k;
      keptPos.push(
        posAttr.getX(idx),
        Math.min(posAttr.getY(idx), maxY),
        posAttr.getZ(idx)
      );
      if (normAttr) {
        keptNorm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      }
      if (uvAttr) {
        keptUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }
  }

  nonIndexed.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keptPos, 3));
  if (normAttr && keptNorm.length === keptPos.length) {
    out.setAttribute('normal', new THREE.Float32BufferAttribute(keptNorm, 3));
  } else {
    out.computeVertexNormals();
  }
  if (uvAttr && keptUv.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(keptUv, 2));
  }
  return out;
}

export function createMountedMtbForkModel(
  forkId: MtbForkId,
  localHeadBot: THREE.Vector3,
  localFrontAxle: THREE.Vector3,
  disposables: Array<{ dispose: () => void }>
): THREE.Group | null {
  const source = cachedForkScenes.get(forkId);
  if (!source) return null;

  const cal = FORK_CALIBRATIONS[forkId];
  const clone = source.clone(true);

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (cal.steererClipMaxY !== null && obj.geometry instanceof THREE.BufferGeometry) {
      const trimmedGeo = createSteererTrimmedGeometry(obj.geometry, cal.steererClipMaxY);
      disposables.push(trimmedGeo);
      obj.geometry = trimmedGeo;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const cloned = m.clone();
      disposables.push(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (forkId === 'enchanted-gravel-27') {
          // Raw Enchanted GLB has zero albedo/roughness; give it deep gloss carbon specular richness
          cloned.color.setHex(0x16181d);
          cloned.roughness = 0.16;
          cloned.metalness = 0.22;
        }
        ensureSmoothMaterials(cloned);
        cloned.needsUpdate = true;
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  const rawCrown = new THREE.Vector3(...cal.crownPt);
  const rawAxle = new THREE.Vector3(...cal.axlePt);
  const rawVec = rawAxle.clone().sub(rawCrown);
  const targetVec = localFrontAxle.clone().sub(localHeadBot);

  const rawLen = Math.max(0.05, rawVec.length());
  const targetLen = Math.max(0.05, targetVec.length());
  const scaleYZ = targetLen / rawLen;
  const scaleX = Math.max(scaleYZ, TARGET_FORK_INNER_WIDTH_METERS / cal.rawInnerWidth);

  const orientWrap = new THREE.Group();
  clone.rotation.y = cal.rotY;
  orientWrap.add(clone);

  const pivotShift = new THREE.Group();
  orientWrap.position.copy(rawCrown).multiplyScalar(-1);
  pivotShift.add(orientWrap);

  const forkGroup = new THREE.Group();
  forkGroup.name = `MtbForkModel_${forkId}`;
  forkGroup.position.copy(localHeadBot);
  forkGroup.quaternion.setFromUnitVectors(rawVec.normalize(), targetVec.normalize());
  forkGroup.scale.set(scaleX, scaleYZ, scaleYZ);
  forkGroup.add(pivotShift);

  return forkGroup;
}

export function getNandorFramePresetContext(
  _framesetId: MtbFramesetId,
  _wheelSizeId: MtbWheelSizeId
): boolean {
  return _framesetId === 'elves-nandor';
}
