import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const TRAFFIC_CAR_GLB_URL = '/models/cars/traffic-cars.glb';

export type TrafficCarGlbCategory =
  | 'sedan'
  | 'coupe'
  | 'suv'
  | 'van'
  | 'taxi'
  | 'kei-van'
  | 'kei-truck'
  | 'ph-sedan'
  | 'ph-taxi'
  | 'ph-uv-van'
  | 'ph-suv';

export interface TrafficCarTemplate {
  name: string;
  scene: THREE.Group;
  width: number;
  height: number;
  length: number;
  halfWidth: number;
  halfLength: number;
  accentHex: number;
  kind: 'sedan' | 'suv' | 'van' | 'pickup' | 'box';
}

export interface BuiltTrafficCarLodInstance {
  group: THREE.Group;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Mesh;
  shadow: THREE.Mesh;
  wheels: THREE.Mesh[];
  halfWidth: number;
  halfLength: number;
  height: number;
  dispose: () => void;
}

const EXCLUDED_BUS_PATTERN = /\bbus\b|bus[_\s-]|school.?bus|transit.?bus|city.?bus|coach|minibus/i;

/**
 * Strictly excludes any bus model or node name (per user requirement: do not include busses).
 */
export function isExcludedBusNodeName(name: string): boolean {
  return EXCLUDED_BUS_PATTERN.test(name.trim());
}

/**
 * Extracts all eligible non-bus vehicle node names from a loaded GLTF root scene.
 */
export function filterTrafficCarNodeNames(names: string[]): string[] {
  return names.filter((n) => n.trim().length > 0 && !isExcludedBusNodeName(n));
}

function classifyCarKind(name: string): TrafficCarTemplate['kind'] {
  const lower = name.toLowerCase();
  if (lower.includes('box') || lower.includes('ambulance') || lower.includes('ankot')) {
    return 'box';
  }
  if (lower.includes('pickup')) return 'pickup';
  if (lower.includes('alphard') || lower.includes('xenia') || lower.includes('innova')) {
    return 'van';
  }
  if (lower.includes('fortuner') || lower.includes('trooper')) {
    return 'suv';
  }
  return 'sedan';
}

function extractDominantColorHex(obj: THREE.Object3D): number {
  let picked = 0x94a3b8;
  obj.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m) continue;
      const matName = (m.name || '').toLowerCase();
      if (matName.includes('light') || matName.includes('glass') || matName.includes('other')) continue;
      if ('color' in m && m.color instanceof THREE.Color) {
        picked = m.color.getHex();
        return;
      }
    }
  });
  return picked;
}

function disposeClonedScene(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose?.();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.dispose?.();
      }
    }
  });
}

function buildNormalizedTemplate(carNode: THREE.Object3D): TrafficCarTemplate | null {
  const name = (carNode.name || '').trim();
  if (!name || isExcludedBusNodeName(name)) return null;

  // Each top-level car node under RootNode houses 1:1 metric submeshes centered near (0,0,0),
  // whereas the parent Sketchfab diorama nodes scaled everything down ~0.208x for tabletop display.
  // Extracting the sub-children into a clean upright group recovers authentic real-world dimensions.
  const modelGroup = new THREE.Group();
  const children = carNode.children.length > 0 ? carNode.children : [carNode];
  for (const child of children) {
    const c = child.clone(true);
    c.position.set(0, 0, 0);
    c.rotation.set(0, 0, 0);
    c.scale.set(1, 1, 1);
    c.traverse((sub) => {
      if (sub instanceof THREE.Mesh) {
        sub.castShadow = true;
        sub.receiveShadow = true;
      }
    });
    modelGroup.add(c);
  }

  modelGroup.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(modelGroup);
  if (rawBox.isEmpty()) return null;

  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);

  // Rotate +PI around Y so cars authored facing +Z face -Z (game forward direction)
  const orientedRoot = new THREE.Group();
  modelGroup.rotation.y = Math.PI;
  orientedRoot.add(modelGroup);
  orientedRoot.updateMatrixWorld(true);

  const orientedBox = new THREE.Box3().setFromObject(orientedRoot);
  orientedBox.getSize(rawSize);
  orientedBox.getCenter(rawCenter);

  // Keep kei dimensions realistic while gently clamping wide SUVs/Vans to lane-safe 2.02m max width
  const targetScale = rawSize.x > 2.02 ? 2.02 / rawSize.x : rawSize.x < 1.35 ? 1.55 / rawSize.x : 1.0;
  modelGroup.scale.setScalar(targetScale);
  modelGroup.position.set(
    -rawCenter.x * targetScale,
    -orientedBox.min.y * targetScale,
    -rawCenter.z * targetScale
  );
  orientedRoot.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(orientedRoot);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  return {
    name,
    scene: orientedRoot,
    width: finalSize.x,
    height: finalSize.y,
    length: finalSize.z,
    halfWidth: finalSize.x * 0.5,
    halfLength: finalSize.z * 0.5,
    accentHex: extractDominantColorHex(orientedRoot),
    kind: classifyCarKind(name),
  };
}

let cachedTemplatesPromise: Promise<TrafficCarTemplate[]> | null = null;
let cachedTemplates: TrafficCarTemplate[] | null = null;

export function getLoadedTrafficCarTemplates(): TrafficCarTemplate[] | null {
  return cachedTemplates;
}

export function loadTrafficCarGlbTemplates(): Promise<TrafficCarTemplate[]> {
  if (cachedTemplates) return Promise.resolve(cachedTemplates);
  if (cachedTemplatesPromise) return cachedTemplatesPromise;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  cachedTemplatesPromise = MeshoptDecoder.ready
    .then(() => loader.loadAsync(TRAFFIC_CAR_GLB_URL))
    .then((gltf) => {
      const templates: TrafficCarTemplate[] = [];
      let rootContainer: THREE.Object3D = gltf.scene;
      gltf.scene.traverse((obj) => {
        if (obj.name === 'RootNode') {
          rootContainer = obj;
        }
      });

      const candidates =
        rootContainer.children.length > 0 ? rootContainer.children : gltf.scene.children;
      for (const node of candidates) {
        if (isExcludedBusNodeName(node.name || '')) continue;
        const tpl = buildNormalizedTemplate(node);
        if (tpl) templates.push(tpl);
      }

      cachedTemplates = templates;
      return templates;
    })
    .catch((err) => {
      console.warn('[trafficCarGlbBank] Failed to load traffic cars GLB:', err);
      return [];
    });

  return cachedTemplatesPromise;
}

export function selectTrafficCarTemplateIndex(
  templates: TrafficCarTemplate[],
  category: TrafficCarGlbCategory,
  variantIndex: number
): number {
  if (templates.length === 0) return -1;
  const wantKinds: TrafficCarTemplate['kind'][] =
    category === 'suv' || category === 'ph-suv'
      ? ['suv', 'pickup', 'van']
      : category === 'van' || category === 'ph-uv-van'
      ? ['van', 'box', 'pickup']
      : category === 'kei-van' || category === 'kei-truck'
      ? ['box', 'pickup', 'van']
      : category === 'taxi' || category === 'ph-taxi'
      ? ['sedan', 'van']
      : ['sedan', 'suv', 'van', 'pickup', 'box'];

  const matchingIndices: number[] = [];
  for (let i = 0; i < templates.length; i++) {
    if (wantKinds.includes(templates[i].kind)) {
      matchingIndices.push(i);
    }
  }
  const pool = matchingIndices.length > 0 ? matchingIndices : templates.map((_, i) => i);
  return pool[Math.abs(variantIndex) % pool.length];
}

function getFallbackDimensions(category: TrafficCarGlbCategory): {
  w: number;
  h: number;
  len: number;
} {
  if (category === 'suv' || category === 'ph-suv') return { w: 1.92, h: 1.68, len: 4.45 };
  if (category === 'van' || category === 'ph-uv-van') return { w: 1.92, h: 1.82, len: 4.55 };
  if (category === 'kei-van' || category === 'kei-truck') return { w: 1.5, h: 1.68, len: 3.35 };
  return { w: 1.84, h: 1.48, len: 4.35 };
}

/**
 * Builds an AI traffic car mesh with 3 explicit LOD tiers (strictly for AI cars):
 * - LOD0: Full MediaFire GLB car mesh (swapped in seamlessly once GLB cache finishes loading)
 * - LOD1: Lightweight 2-box body + glass cabin proxy (zero shadows)
 * - LOD2: Single-box silhouette impostor (zero shadows)
 */
export function buildGlbTrafficCarWithLod(params: {
  category: TrafficCarGlbCategory;
  variantIndex: number;
  fallbackColorHex: number;
  contactShadowMap: THREE.Texture;
  onBoundsUpdated?: (dims: { halfWidth: number; halfLength: number; height: number }) => void;
}): BuiltTrafficCarLodInstance {
  const { category, variantIndex, fallbackColorHex, contactShadowMap, onBoundsUpdated } = params;
  const fallback = getFallbackDimensions(category);

  const group = new THREE.Group();
  const lod0 = new THREE.Group();
  const lod1 = new THREE.Group();
  lod1.visible = false;
  group.add(lod0, lod1);

  const disposables: Array<{ dispose: () => void }> = [];
  let disposed = false;

  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  const shadowGeo = new THREE.PlaneGeometry(fallback.w * 1.24, fallback.len * 1.12);
  shadowGeo.rotateX(-Math.PI / 2);
  disposables.push(shadowMat, shadowGeo);

  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.03;
  group.add(shadow);

  const proxyBodyMat = new THREE.MeshStandardMaterial({
    color: fallbackColorHex,
    roughness: 0.42,
    metalness: 0.35,
  });
  const proxyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.18,
    metalness: 0.8,
  });
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(proxyBodyMat, proxyGlassMat, unitBox);

  // LOD1 2-box proxy
  const lod1Body = new THREE.Mesh(unitBox, proxyBodyMat);
  const lod1Cab = new THREE.Mesh(unitBox, proxyGlassMat);
  lod1.add(lod1Body, lod1Cab);

  // LOD2 1-box impostor
  const lod2 = new THREE.Mesh(unitBox, proxyBodyMat);
  lod2.visible = false;
  group.add(lod2);

  // Temporary fallback proxy inside LOD0 while async GLB loads (only present if GLB isn't cached yet)
  let tempFallbackLod0: THREE.Group | null = null;
  let glbCloneRef: THREE.Group | null = null;

  const syncProxyDims = (w: number, h: number, len: number, colorHex?: number) => {
    if (colorHex !== undefined) {
      proxyBodyMat.color.setHex(colorHex);
    }
    const lowerH = h * 0.52;
    const upperH = h * 0.42;
    lod1Body.scale.set(w, lowerH, len);
    lod1Body.position.set(0, 0.2 + lowerH * 0.5, 0);
    lod1Cab.scale.set(w * 0.84, upperH, len * 0.58);
    lod1Cab.position.set(0, 0.2 + lowerH + upperH * 0.45, len * 0.04);

    lod2.scale.set(w, h * 0.92, len);
    lod2.position.set(0, 0.12 + h * 0.46, 0);

    shadow.scale.set((w * 1.24) / (fallback.w * 1.24), 1, (len * 1.12) / (fallback.len * 1.12));
  };

  syncProxyDims(fallback.w, fallback.h, fallback.len);

  const attachTemplate = (tpl: TrafficCarTemplate) => {
    if (disposed) return;
    if (tempFallbackLod0) {
      lod0.remove(tempFallbackLod0);
      tempFallbackLod0 = null;
    }
    if (glbCloneRef) {
      lod0.remove(glbCloneRef);
      disposeClonedScene(glbCloneRef);
      glbCloneRef = null;
    }
    const clone = tpl.scene.clone(true);
    glbCloneRef = clone;
    lod0.add(clone);
    syncProxyDims(tpl.width, tpl.height, tpl.length, tpl.accentHex);
    instance.halfWidth = tpl.halfWidth;
    instance.halfLength = tpl.halfLength;
    instance.height = tpl.height;
    onBoundsUpdated?.({
      halfWidth: tpl.halfWidth,
      halfLength: tpl.halfLength,
      height: tpl.height,
    });
  };

  const instance: BuiltTrafficCarLodInstance = {
    group,
    lod0,
    lod1,
    lod2,
    shadow,
    wheels: [],
    halfWidth: fallback.w * 0.5,
    halfLength: fallback.len * 0.5,
    height: fallback.h,
    dispose: () => {
      disposed = true;
      if (glbCloneRef) {
        disposeClonedScene(glbCloneRef);
        glbCloneRef = null;
      }
      for (const d of disposables) d.dispose();
    },
  };

  const ready = getLoadedTrafficCarTemplates();
  if (ready && ready.length > 0) {
    const idx = selectTrafficCarTemplateIndex(ready, category, variantIndex);
    if (idx >= 0) {
      attachTemplate(ready[idx]);
    }
  } else {
    tempFallbackLod0 = new THREE.Group();
    const fbBody = new THREE.Mesh(unitBox, proxyBodyMat);
    fbBody.scale.set(fallback.w, fallback.h * 0.52, fallback.len);
    fbBody.position.set(0, 0.22 + fallback.h * 0.26, 0);
    const fbCab = new THREE.Mesh(unitBox, proxyGlassMat);
    fbCab.scale.set(fallback.w * 0.84, fallback.h * 0.42, fallback.len * 0.58);
    fbCab.position.set(0, 0.22 + fallback.h * 0.72, 0.1);
    tempFallbackLod0.add(fbBody, fbCab);
    lod0.add(tempFallbackLod0);

    void loadTrafficCarGlbTemplates().then((templates) => {
      if (disposed || templates.length === 0) return;
      const idx = selectTrafficCarTemplateIndex(templates, category, variantIndex);
      if (idx >= 0) {
        attachTemplate(templates[idx]);
      }
    });
  }

  return instance;
}
