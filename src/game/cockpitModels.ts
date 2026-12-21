import * as THREE from 'three';
import { ensureSmoothMaterials, loadSmoothGlb, loadSmoothObj } from './smoothShading';
import { HandlebarId, StemId } from './types';

export type CockpitModelId = Exclude<HandlebarId, 'custom'> | StemId;

interface HandlebarModelCalibration {
  url: string;
  format: 'glb' | 'obj';
  rotY: number;
  scale: number;
  clampPt: [number, number, number];
}

const HANDLEBAR_CALIBRATIONS: Record<
  Exclude<HandlebarId, 'custom'>,
  HandlebarModelCalibration
> = {
  'bullhorn-1': {
    url: '/models/bullhorn-1.glb',
    format: 'glb',
    rotY: Math.PI,
    scale: 0.2003,
    clampPt: [0.0006, 0.1539, 0.3795],
  },
  'dropbar-1': {
    url: '/models/dropbar-1.obj',
    format: 'obj',
    rotY: Math.PI,
    scale: 0.2106,
    clampPt: [0.0003, 0.2618, 0.0952],
  },
  'dropbar-2-velobike-skat': {
    url: '/models/dropbar-2-velobike-skat.glb',
    format: 'glb',
    rotY: Math.PI,
    scale: 0.2002,
    clampPt: [-0.0043, 0.3706, 0.2],
  },
  'ttbar-1': {
    url: '/models/ttbar-1.glb',
    format: 'glb',
    rotY: 0,
    scale: 0.2108,
    clampPt: [0.0002, -0.52, 0.35],
  },
};

const STEM_CALIBRATIONS: Record<
  StemId,
  {
    url: string;
    rotY: number;
    midpoint: [number, number, number];
    centerToCenterDist: number;
  }
> = {
  'stem-1': {
    url: '/models/stem-1.obj',
    rotY: Math.PI / 2,
    midpoint: [-0.0019, 0.0025, 0.0021],
    centerToCenterDist: 1.5491,
  },
};

const cachedRoots = new Map<CockpitModelId, THREE.Object3D>();
const loadPromises = new Map<CockpitModelId, Promise<THREE.Object3D>>();
const modelListeners = new Map<CockpitModelId, Set<() => void>>();
const anyListeners = new Set<() => void>();

export function isStockHandlebarModelId(
  id: string
): id is Exclude<HandlebarId, 'custom'> {
  return id in HANDLEBAR_CALIBRATIONS;
}

export function getCachedCockpitModel(id: CockpitModelId): THREE.Object3D | null {
  return cachedRoots.get(id) ?? null;
}

function getModelSourceSpec(id: CockpitModelId): { url: string; format: 'glb' | 'obj' } {
  if (id in HANDLEBAR_CALIBRATIONS) {
    const spec = HANDLEBAR_CALIBRATIONS[id as Exclude<HandlebarId, 'custom'>];
    return { url: spec.url, format: spec.format };
  }
  return { url: STEM_CALIBRATIONS[id as StemId].url, format: 'obj' };
}

export function loadCockpitModel(id: CockpitModelId): Promise<THREE.Object3D> {
  const existing = cachedRoots.get(id);
  if (existing) return Promise.resolve(existing);

  const pending = loadPromises.get(id);
  if (pending) return pending;

  const spec = getModelSourceSpec(id);
  const promise = (
    spec.format === 'glb'
      ? loadSmoothGlb(spec.url).then((gltf) => gltf.scene)
      : loadSmoothObj(spec.url)
  )
    .then((root) => {
      cachedRoots.set(id, root);
      const listeners = modelListeners.get(id);
      if (listeners) {
        for (const cb of Array.from(listeners)) cb();
        listeners.clear();
      }
      for (const cb of Array.from(anyListeners)) cb();
      return root;
    })
    .catch((err) => {
      loadPromises.delete(id);
      throw err;
    });

  loadPromises.set(id, promise);
  return promise;
}

export function onCockpitModelReady(
  id: CockpitModelId,
  cb: () => void,
  triggerLoad = true
): () => void {
  if (cachedRoots.has(id)) {
    cb();
    return () => {};
  }
  let set = modelListeners.get(id);
  if (!set) {
    set = new Set();
    modelListeners.set(id, set);
  }
  set.add(cb);
  if (triggerLoad) {
    loadCockpitModel(id).catch(() => {});
  }
  return () => {
    set?.delete(cb);
  };
}

export function onAnyCockpitModelReady(cb: () => void): () => void {
  anyListeners.add(cb);
  return () => {
    anyListeners.delete(cb);
  };
}

let cockpitPreloadStarted = false;

export function preloadCockpitModels(): void {
  if (cockpitPreloadStarted) return;
  cockpitPreloadStarted = true;
  const ids: CockpitModelId[] = [
    'stem-1',
    'dropbar-2-velobike-skat',
    'bullhorn-1',
    'dropbar-1',
    'ttbar-1',
  ];
  void (async () => {
    for (const id of ids) {
      if (!cachedRoots.has(id)) {
        try {
          await loadCockpitModel(id);
        } catch {
          // ignore preload failures
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    }
  })();
}

function clonePreparedMeshTree(
  source: THREE.Object3D,
  isObj: boolean,
  colorHex: string,
  disposables: Array<{ dispose: () => void }>,
  materialOverride?: THREE.Material | null
): THREE.Object3D {
  const clone = source.clone(true);
  let sharedObjMat: THREE.MeshStandardMaterial | null = null;
  if (isObj && !materialOverride) {
    sharedObjMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex || '#1f2328'),
      roughness: 0.34,
      metalness: 0.56,
    });
    disposables.push(sharedObjMat);
  }

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    if (materialOverride) {
      obj.material = materialOverride;
      ensureSmoothMaterials(materialOverride);
      return;
    }

    if (isObj && sharedObjMat) {
      obj.material = sharedObjMat;
      ensureSmoothMaterials(sharedObjMat);
      return;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const cloned = m.clone();
      disposables.push(cloned);
      ensureSmoothMaterials(cloned);
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });

  return clone;
}

/**
 * Instantiates one of the 4 MediaFire handlebar 3D models centered at its stem clamp `(0, 0, 0)`.
 * Returns null if the model has not finished loading yet.
 */
export function createMountedHandlebarModel(
  id: Exclude<HandlebarId, 'custom'>,
  colorHex: string,
  disposables: Array<{ dispose: () => void }>,
  materialOverride?: THREE.Material | null
): THREE.Group | null {
  const cached = cachedRoots.get(id);
  if (!cached) return null;

  const cal = HANDLEBAR_CALIBRATIONS[id];
  const clone = clonePreparedMeshTree(
    cached,
    cal.format === 'obj',
    colorHex,
    disposables,
    materialOverride
  );
  clone.rotation.y = cal.rotY;
  clone.position.set(-cal.clampPt[0], -cal.clampPt[1], -cal.clampPt[2]);

  const wrapper = new THREE.Group();
  wrapper.name = `HandlebarModel_${id}`;
  wrapper.scale.setScalar(cal.scale);
  wrapper.add(clone);
  return wrapper;
}

/**
 * Instantiates Stem_1.obj aligned cleanly between `stemStart` (steerer clamp) and `barCenter` (bar faceplate).
 * Returns null if Stem_1 has not finished loading yet.
 */
export function createMountedStemModel(
  id: StemId,
  stemStart: THREE.Vector3,
  barCenter: THREE.Vector3,
  colorHex: string,
  disposables: Array<{ dispose: () => void }>
): THREE.Group | null {
  const cached = cachedRoots.get(id);
  if (!cached) return null;

  const cal = STEM_CALIBRATIONS[id];
  const clone = clonePreparedMeshTree(cached, true, colorHex, disposables);
  clone.rotation.y = cal.rotY;
  clone.position.set(-cal.midpoint[0], -cal.midpoint[1], -cal.midpoint[2]);

  const dir = barCenter.clone().sub(stemStart);
  const len = Math.max(0.04, dir.length());
  const scaleFactor = len / cal.centerToCenterDist;

  const wrapper = new THREE.Group();
  wrapper.name = `StemModel_${id}`;
  wrapper.position.copy(stemStart.clone().lerp(barCenter, 0.5));
  wrapper.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir.normalize());
  wrapper.scale.setScalar(scaleFactor);
  wrapper.add(clone);
  return wrapper;
}
