import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  applySmoothShading,
  createSafeGlbLoader,
  ensureGeometryMapsSupported,
  standardizePbrHierarchy,
  standardizePbrMaterial,
} from './smoothShading.ts';
import type {
  DevCustomBikeSpec,
  DevCustomPartCategory,
  DevCustomPartSpec,
  DevCustomWheelsetSpec,
  DevImportedPartSlot,
  DevImportedPartSpec,
  DevMaterialTextureOverride,
  DevOppositeSideMode,
  DevTransform3D,
} from './devStudioTypes.ts';
import type { BikeCategory, BikeConfig } from './types.ts';
import {
  canAttemptLoadPart,
  estimateValueByteSize,
  getLocalAssetBlob,
  putLocalAssetBlob,
} from './localAssetCache.ts';

export interface DevSubNodeInfo {
  subNodeId: string;
  name: string;
  basePos: [number, number, number];
  hasMap: boolean;
  hasAlphaMap: boolean;
  hasRoughnessMap: boolean;
  hasMetalnessMap: boolean;
  hasNormalMap: boolean;
  hasDisplacementMap: boolean;
  roughness: number;
  metalness: number;
  opacity: number;
  alphaTest: number;
  normalScale: number;
  displacementScale: number;
  doubleSided: boolean;
}

let activeDevBikes: DevCustomBikeSpec[] = [];
let activeStockOverrides: Record<string, DevCustomBikeSpec> = {};
let activeCustomWheelsets: DevCustomWheelsetSpec[] = [];
let activeCustomParts: DevCustomPartSpec[] = [];
let previewCustomWheelset: DevCustomWheelsetSpec | null = null;
let previewCustomPart: DevCustomPartSpec | null = null;
const modelTemplateCache = new Map<string, THREE.Group>();
const modelLoadPromises = new Map<string, Promise<THREE.Group | null>>();
const failedPartErrors = new Map<string, string>();
const dataUriTextureCache = new Map<string, THREE.Texture>();
const dataUriTexturePromises = new Map<string, Promise<THREE.Texture | null>>();
const missingAssetUrls = new Set<string>();
const readyListeners = new Set<() => void>();
const mountedListeners = new Set<() => void>();

export function clearMissingAssetUrlCache(): void {
  missingAssetUrls.clear();
  failedPartErrors.clear();
}

export function getDevImportedPartLoadError(partId: string): string | null {
  return failedPartErrors.get(partId) ?? null;
}

export function clearDevImportedPartLoadErrors(partId?: string): void {
  if (partId) {
    failedPartErrors.delete(partId);
  } else {
    failedPartErrors.clear();
    missingAssetUrls.clear();
  }
}

export function isDevImportedPartAttemptable(
  part: DevImportedPartSpec | null | undefined
): boolean {
  return canAttemptLoadPart(part, missingAssetUrls);
}

export function isDevImportedPartLoading(partId: string): boolean {
  return modelLoadPromises.has(partId);
}

export function isAssetUrlKnownMissing(url: string | null | undefined): boolean {
  return Boolean(url && missingAssetUrls.has(url));
}

function preloadPartAndTextures(part: DevImportedPartSpec | null | undefined): void {
  if (!part) return;
  if (!modelTemplateCache.has(part.id) && !modelLoadPromises.has(part.id)) {
    void preloadDevImportedPart(part);
  }
  if (part.materialOverrides) {
    for (const mo of Object.values(part.materialOverrides)) {
      if (mo.mapDataUri) void preloadDataUriTexture(mo.mapDataUri, THREE.SRGBColorSpace);
      if (mo.alphaMapDataUri) void preloadDataUriTexture(mo.alphaMapDataUri, THREE.NoColorSpace);
      if (mo.roughnessMapDataUri) void preloadDataUriTexture(mo.roughnessMapDataUri, THREE.NoColorSpace);
      if (mo.metalnessMapDataUri) void preloadDataUriTexture(mo.metalnessMapDataUri, THREE.NoColorSpace);
      if (mo.normalMapDataUri) void preloadDataUriTexture(mo.normalMapDataUri, THREE.NoColorSpace);
      if (mo.displacementMapDataUri) void preloadDataUriTexture(mo.displacementMapDataUri, THREE.NoColorSpace);
    }
  }
}

function preloadPartsForBike(bike: DevCustomBikeSpec | null | undefined): void {
  if (!bike) return;
  for (const part of bike.importedParts) {
    preloadPartAndTextures(part);
  }
}

function preloadPartsForWheelset(ws: DevCustomWheelsetSpec | null | undefined): void {
  if (!ws) return;
  preloadPartAndTextures(ws.frontWheelPart);
  preloadPartAndTextures(ws.rearWheelPart);
}

export function setRegisteredDevBikeProfiles(profiles: {
  customBikes?: DevCustomBikeSpec[];
  stockBikeOverrides?: Record<string, DevCustomBikeSpec>;
  customWheelsets?: DevCustomWheelsetSpec[];
  customParts?: DevCustomPartSpec[];
}): void {
  if (Array.isArray(profiles.customBikes)) {
    activeDevBikes = [...profiles.customBikes];
    for (const bike of activeDevBikes) {
      preloadPartsForBike(bike);
    }
  }
  if (profiles.stockBikeOverrides && typeof profiles.stockBikeOverrides === 'object') {
    activeStockOverrides = { ...profiles.stockBikeOverrides };
    for (const bike of Object.values(activeStockOverrides)) {
      preloadPartsForBike(bike);
    }
  }
  if (Array.isArray(profiles.customWheelsets)) {
    activeCustomWheelsets = [...profiles.customWheelsets];
    for (const ws of activeCustomWheelsets) {
      preloadPartsForWheelset(ws);
    }
  }
  if (Array.isArray(profiles.customParts)) {
    activeCustomParts = [...profiles.customParts];
    for (const cp of activeCustomParts) {
      preloadPartAndTextures(cp.part);
    }
  }
}

export function setPreviewCustomWheelset(ws: DevCustomWheelsetSpec | null): void {
  previewCustomWheelset = ws;
  if (ws) {
    preloadPartsForWheelset(ws);
  }
}

export function setPreviewCustomPart(part: DevCustomPartSpec | null): void {
  previewCustomPart = part;
  if (part) {
    preloadPartAndTextures(part.part);
  }
}

export function setRegisteredDevCustomBikes(
  bikes: DevCustomBikeSpec[],
  stockOverrides?: Record<string, DevCustomBikeSpec>
): void {
  setRegisteredDevBikeProfiles({
    customBikes: bikes,
    ...(stockOverrides !== undefined ? { stockBikeOverrides: stockOverrides } : {}),
  });
}

export function getRegisteredDevCustomBikes(): DevCustomBikeSpec[] {
  return activeDevBikes;
}

export function getRegisteredDevStockOverrides(): Record<string, DevCustomBikeSpec> {
  return activeStockOverrides;
}

export function getRegisteredDevCustomWheelsets(): DevCustomWheelsetSpec[] {
  return activeCustomWheelsets;
}

export function getRegisteredDevCustomParts(): DevCustomPartSpec[] {
  return activeCustomParts;
}

export function getDevCustomPartById(
  idOrCustomToken: string | null | undefined,
  category?: DevCustomPartCategory,
  chassis?: BikeCategory
): DevCustomPartSpec | null {
  if (!idOrCustomToken) return null;
  const cleanId = idOrCustomToken.startsWith('custom:')
    ? idOrCustomToken.slice(7)
    : idOrCustomToken;
  if (!cleanId) return null;
  const matches = (p: DevCustomPartSpec) =>
    p.id === cleanId &&
    (!category || p.category === category) &&
    (!chassis || p.chassis === 'all' || p.chassis === chassis);
  if (previewCustomPart && matches(previewCustomPart)) {
    return previewCustomPart;
  }
  return activeCustomParts.find(matches) ?? null;
}

export function resolveSelectedCustomPartsForConfig(
  config: Pick<
    BikeConfig,
    | 'category'
    | 'fixieFork'
    | 'mtbFork'
    | 'crankset'
    | 'mtbCrankset'
    | 'pedalStyle'
    | 'handlebar'
    | 'mtbHandlebar'
    | 'stem'
    | 'customPartIds'
    | 'extraCustomParts'
  >
): DevCustomPartSpec[] {
  const result: DevCustomPartSpec[] = [];
  const seen = new Set<string>();
  const pushIf = (cp: DevCustomPartSpec | null) => {
    if (!cp || seen.has(cp.id)) return;
    seen.add(cp.id);
    result.push(cp);
  };

  const forkToken = config.category === 'mtb' ? config.mtbFork : config.fixieFork;
  if (forkToken && forkToken.startsWith('custom:')) {
    pushIf(getDevCustomPartById(forkToken, 'fork', config.category));
  }
  const crankToken = config.category === 'mtb' ? config.mtbCrankset : config.crankset;
  if (crankToken && crankToken.startsWith('custom:')) {
    pushIf(getDevCustomPartById(crankToken, 'crankset', config.category));
  }
  if (config.pedalStyle && config.pedalStyle.startsWith('custom:')) {
    pushIf(getDevCustomPartById(config.pedalStyle, 'pedals', config.category));
  }
  const barToken = config.category === 'mtb' ? config.mtbHandlebar : config.handlebar;
  if (barToken && barToken.startsWith('custom:')) {
    pushIf(getDevCustomPartById(barToken, 'handlebar', config.category));
  }
  if (config.stem && config.stem.startsWith('custom:')) {
    pushIf(getDevCustomPartById(config.stem, 'stem', config.category));
  }
  for (const partId of Object.values(config.customPartIds ?? {})) {
    if (partId) {
      pushIf(getDevCustomPartById(partId, 'part', config.category));
    }
  }
  for (const partId of config.extraCustomParts ?? []) {
    if (partId) {
      pushIf(getDevCustomPartById(partId, 'part', config.category));
    }
  }
  return result;
}

export function getDevCustomWheelsetById(
  id: string | null | undefined,
  chassis?: BikeCategory
): DevCustomWheelsetSpec | null {
  if (!id) return null;
  if (
    previewCustomWheelset &&
    previewCustomWheelset.id === id &&
    (!chassis || previewCustomWheelset.chassis === chassis)
  ) {
    return previewCustomWheelset;
  }
  return (
    activeCustomWheelsets.find(
      (w) => w.id === id && (!chassis || w.chassis === chassis)
    ) ?? null
  );
}

export function resolveActiveCustomWheelset(
  config: Pick<BikeConfig, 'category' | 'wheelset' | 'mtbWheelset'>
): DevCustomWheelsetSpec | null {
  const rawId = config.category === 'mtb' ? config.mtbWheelset : config.wheelset;
  if (typeof rawId !== 'string' || !rawId.startsWith('custom:')) return null;
  const wsId = rawId.slice(7);
  return getDevCustomWheelsetById(wsId, config.category);
}

export function getDevCustomBikeById(id: string | null | undefined): DevCustomBikeSpec | null {
  if (!id) return null;
  return activeDevBikes.find((b) => b.id === id) ?? null;
}

export function getDevStockBikeOverrideById(
  stockFramesetId: string | null | undefined
): DevCustomBikeSpec | null {
  if (!stockFramesetId) return null;
  return activeStockOverrides[stockFramesetId] ?? null;
}

export function getActiveDevBikeForConfig(
  config: Pick<BikeConfig, 'category' | 'frameset' | 'mtbFrameset' | 'devBikeId'>
): DevCustomBikeSpec | null {
  if (config.devBikeId) {
    return getDevCustomBikeById(config.devBikeId);
  }
  if (config.category === 'mtb') {
    return getDevStockBikeOverrideById(config.mtbFrameset);
  }
  if (config.frameset !== 'custom') {
    return getDevStockBikeOverrideById(config.frameset);
  }
  return null;
}

export type ResolvedDevMeshKind = 'frame' | 'fork' | 'wheel' | 'cockpit' | 'part';

export interface ResolvedDevMeshEntry {
  part: DevImportedPartSpec;
  label: string;
  kind: ResolvedDevMeshKind;
}

function getSlotMeshKind(slot: DevImportedPartSlot): ResolvedDevMeshKind {
  switch (slot) {
    case 'frame':
      return 'frame';
    case 'fork':
      return 'fork';
    case 'frontWheel':
    case 'rearWheel':
      return 'wheel';
    case 'handlebar':
    case 'stem':
    case 'leftBrakeLever':
    case 'rightBrakeLever':
    case 'shifter':
      return 'cockpit';
    default:
      return 'part';
  }
}

function formatDevMeshLabel(part: DevImportedPartSpec, fallbackName?: string): string {
  const baseName = (part.name || fallbackName || part.slot || '3D Mesh').trim();
  const fmt = (part.format || 'glb').toUpperCase();
  return `${baseName} (${fmt})`;
}

/**
 * Returns every custom uploaded mesh (frameset/stock-override parts, custom wheelsets,
 * and custom fork/crankset/pedals/handlebar/stem/general parts) required for a bike config.
 */
export function resolveRequiredDevMeshPartsForConfig(
  config: BikeConfig
): ResolvedDevMeshEntry[] {
  const entries: ResolvedDevMeshEntry[] = [];
  const seen = new Set<string>();

  const pushPart = (
    part: DevImportedPartSpec | null | undefined,
    kind: ResolvedDevMeshKind,
    fallbackName?: string
  ) => {
    if (!part || !part.id || seen.has(part.id)) return;
    seen.add(part.id);
    entries.push({
      part,
      label: formatDevMeshLabel(part, fallbackName),
      kind,
    });
  };

  const activeDevBike = getActiveDevBikeForConfig(config);
  if (activeDevBike && Array.isArray(activeDevBike.importedParts)) {
    const deletedSet = new Set(activeDevBike.deletedParts ?? []);
    for (const part of activeDevBike.importedParts) {
      if (deletedSet.has(`imported:${part.id}`)) continue;
      if (part.catalogPartId) {
        const managedByCatalog =
          part.slot === 'frontWheel' || part.slot === 'rearWheel'
            ? activeCustomWheelsets.some((ws) => ws.id === part.catalogPartId)
            : activeCustomParts.some((cp) => cp.id === part.catalogPartId);
        if (managedByCatalog) continue;
      }
      pushPart(part, getSlotMeshKind(part.slot), activeDevBike.name);
    }
  }

  const activeCustomWs = resolveActiveCustomWheelset(config);
  if (activeCustomWs) {
    if (activeCustomWs.frontWheelPart) {
      pushPart(activeCustomWs.frontWheelPart, 'wheel', `${activeCustomWs.name} Front Wheel`);
    }
    if (activeCustomWs.rearWheelPart) {
      pushPart(activeCustomWs.rearWheelPart, 'wheel', `${activeCustomWs.name} Rear Wheel`);
    }
  }

  for (const cp of resolveSelectedCustomPartsForConfig(config)) {
    const kind: ResolvedDevMeshKind =
      cp.category === 'fork'
        ? 'fork'
        : cp.category === 'handlebar' || cp.category === 'stem'
        ? 'cockpit'
        : 'part';
    pushPart(cp.part, kind, cp.name);
  }

  return entries;
}

export function onDevCustomModelReady(cb: () => void): () => void {
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

export function onDevCustomPartsMounted(cb: () => void): () => void {
  mountedListeners.add(cb);
  return () => {
    mountedListeners.delete(cb);
  };
}

function notifyMounted(): void {
  for (const listener of mountedListeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

function notifyReady(): void {
  for (const listener of readyListeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

export function decodeBase64ToArrayBuffer(base64Raw: string): ArrayBuffer {
  const clean = base64Raw.includes(',') ? base64Raw.split(',')[1] : base64Raw;
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }
  const buf = Buffer.from(clean, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

export function encodeArrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize))));
  }
  const binary = parts.join('');
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

function getTextureCacheKey(dataUri: string, colorSpace: THREE.ColorSpace): string {
  return `${colorSpace}::${dataUri}`;
}

export function preloadDataUriTexture(
  dataUri: string,
  colorSpace: THREE.ColorSpace
): Promise<THREE.Texture | null> {
  const cacheKey = getTextureCacheKey(dataUri, colorSpace);
  const existing = dataUriTextureCache.get(cacheKey);
  if (existing) return Promise.resolve(existing);

  const inflight = dataUriTexturePromises.get(cacheKey);
  if (inflight) return inflight;

  const p = new Promise<THREE.Texture | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = colorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.flipY = false;
      tex.needsUpdate = true;
      dataUriTextureCache.set(cacheKey, tex);
      notifyReady();
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = dataUri;
  }).finally(() => {
    dataUriTexturePromises.delete(cacheKey);
  });

  dataUriTexturePromises.set(cacheKey, p);
  return p;
}

function getOrLoadDataUriTexture(
  dataUri: string,
  colorSpace: THREE.ColorSpace,
  onReady?: (tex: THREE.Texture) => void
): THREE.Texture | null {
  const cacheKey = getTextureCacheKey(dataUri, colorSpace);
  const cached = dataUriTextureCache.get(cacheKey);
  if (cached) return cached;
  void preloadDataUriTexture(dataUri, colorSpace).then((tex) => {
    if (tex && onReady) onReady(tex);
  });
  return null;
}

const _boxTmp = new THREE.Box3();
const _centerLocal = new THREE.Vector3();
const _basePosWorld = new THREE.Vector3();
const _invTransMat = new THREE.Matrix4();

/**
 * Normalizes an imported GLB/GLTF/OBJ hierarchy:
 * 1. Enforces smooth shading + full MeshStandardMaterial PBR & texture colorSpaces.
 * 2. Normalizes overly large mm/cm assets into bike-scale (~0.75m).
 * 3. Extracts every individual mesh into its own centroid-centered `subPivot` group
 *    with a deterministic `subNodeId` so each sub-part inside the imported group
 *    can be independently selected, moved/rotated/scaled around its center, hidden/deleted,
 *    or separated to another bike slot without distorting original geometry.
 */
function normalizeImportedRoot(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = root.clone(true);
  applySmoothShading(clone, { skipNormalRecomputeIfPresent: true });
  standardizePbrHierarchy(clone);

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 3.5) {
      const scaleFactor = 0.75 / maxDim;
      clone.scale.multiplyScalar(scaleFactor);
      clone.updateMatrixWorld(true);
    }
  }

  // Collect all meshes deterministically in hierarchy order
  const collectedMeshes: Array<{ mesh: THREE.Mesh; bakedMatrix: THREE.Matrix4 }> = [];
  clone.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const posAttr = child.geometry.getAttribute('position');
      if (!posAttr || posAttr.count === 0) return;
      collectedMeshes.push({
        mesh: child,
        bakedMatrix: child.matrixWorld.clone(),
      });
    }
  });

  if (collectedMeshes.length === 0) {
    wrapper.add(clone);
    return wrapper;
  }

  for (let idx = 0; idx < collectedMeshes.length; idx++) {
    const { mesh, bakedMatrix } = collectedMeshes[idx];
    const subNodeId = `node-${idx}`;
    const rawName = (mesh.name || mesh.parent?.name || `Part ${idx + 1}`).trim();
    const displayName = rawName.slice(0, 42) || `Part ${idx + 1}`;

    mesh.removeFromParent();
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    if (mesh.geometry.boundingBox && !mesh.geometry.boundingBox.isEmpty()) {
      mesh.geometry.boundingBox.getCenter(_centerLocal);
    } else {
      _centerLocal.set(0, 0, 0);
    }
    _basePosWorld.copy(_centerLocal).applyMatrix4(bakedMatrix);

    const subPivot = new THREE.Group();
    subPivot.name = `devSub:${subNodeId}:${displayName}`;
    subPivot.position.copy(_basePosWorld);
    subPivot.userData = {
      studioKind: 'devImportedSub',
      subNodeId,
      subNodeName: displayName,
      subBasePos: [
        Number(_basePosWorld.x.toFixed(5)),
        Number(_basePosWorld.y.toFixed(5)),
        Number(_basePosWorld.z.toFixed(5)),
      ],
    };

    const subOffset = new THREE.Group();
    subOffset.name = `devSubOffset:${subNodeId}`;
    subOffset.matrixAutoUpdate = false;
    _invTransMat.makeTranslation(-_basePosWorld.x, -_basePosWorld.y, -_basePosWorld.z);
    subOffset.matrix.multiplyMatrices(_invTransMat, bakedMatrix);
    subOffset.matrixWorldNeedsUpdate = true;

    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.userData = {
      ...mesh.userData,
      studioKind: 'devImportedSub',
      subNodeId,
      subNodeName: displayName,
    };

    subOffset.add(mesh);
    subPivot.add(subOffset);
    wrapper.add(subPivot);
  }

  return wrapper;
}

export async function parseDevModelAsset(
  format: 'glb' | 'gltf' | 'obj',
  payloadData: string | ArrayBuffer
): Promise<THREE.Group> {
  if (format === 'obj') {
    const loader = new OBJLoader();
    const text =
      typeof payloadData === 'string'
        ? payloadData
        : new TextDecoder().decode(payloadData);
    const objGroup = loader.parse(text);
    return normalizeImportedRoot(objGroup);
  }

  await MeshoptDecoder.ready;
  const loader = createSafeGlbLoader(4);
  const data =
    format === 'glb'
      ? typeof payloadData === 'string'
        ? decodeBase64ToArrayBuffer(payloadData)
        : payloadData
      : typeof payloadData === 'string'
      ? payloadData
      : new TextDecoder().decode(payloadData);

  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      data,
      '',
      (res) => resolve(res),
      (err) => reject(err instanceof Error ? err : new Error(String(err)))
    );
  });

  return normalizeImportedRoot(gltf.scene);
}

export function registerParsedDevModelTemplate(partId: string, group: THREE.Group): void {
  modelTemplateCache.set(partId, group);
  notifyReady();
}

export function getCachedDevImportedPart(partId: string): THREE.Group | null {
  return modelTemplateCache.get(partId) ?? null;
}

export function inspectGroupSubNodes(group: THREE.Object3D | null): DevSubNodeInfo[] {
  if (!group) return [];
  const list: DevSubNodeInfo[] = [];
  group.traverse((child) => {
    if (child.userData?.studioKind !== 'devImportedSub' || !(child instanceof THREE.Group)) return;
    if (!child.userData?.subNodeId || !String(child.name || '').startsWith('devSub:')) return;
    const subNodeId = String(child.userData.subNodeId);
    const name = String(child.userData.subNodeName || subNodeId);
    const baseRaw = child.userData.subBasePos as [number, number, number] | undefined;
    const basePos: [number, number, number] = baseRaw
      ? [baseRaw[0], baseRaw[1], baseRaw[2]]
      : [child.position.x, child.position.y, child.position.z];

    let firstMat: THREE.MeshStandardMaterial | null = null;
    child.traverse((m) => {
      if (!firstMat && m instanceof THREE.Mesh) {
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          firstMat = mat;
        }
      }
    });

    const std = firstMat as THREE.MeshStandardMaterial | null;
    list.push({
      subNodeId,
      name,
      basePos,
      hasMap: Boolean(std?.map),
      hasAlphaMap: Boolean(std?.alphaMap),
      hasRoughnessMap: Boolean(std?.roughnessMap),
      hasMetalnessMap: Boolean(std?.metalnessMap),
      hasNormalMap: Boolean(std?.normalMap),
      hasDisplacementMap: Boolean(std?.displacementMap),
      roughness: std ? Number(std.roughness.toFixed(2)) : 0.45,
      metalness: std ? Number(std.metalness.toFixed(2)) : 0.12,
      opacity: std ? Number(std.opacity.toFixed(2)) : 1,
      alphaTest: std ? Number(std.alphaTest.toFixed(2)) : 0,
      normalScale: std ? Number((std.normalScale?.x ?? 1).toFixed(2)) : 1,
      displacementScale: std ? Number((std.displacementScale ?? 0).toFixed(3)) : 0,
      doubleSided: std ? std.side === THREE.DoubleSide : false,
    });
  });
  return list;
}

export function getDevImportedPartSubNodes(partId: string): DevSubNodeInfo[] {
  return inspectGroupSubNodes(modelTemplateCache.get(partId) ?? null);
}

export async function preloadDevImportedPart(
  part: DevImportedPartSpec
): Promise<THREE.Group | null> {
  const cached = modelTemplateCache.get(part.id);
  if (cached) {
    failedPartErrors.delete(part.id);
    return cached;
  }

  if (!canAttemptLoadPart(part, missingAssetUrls)) {
    if (part.payloadUrl && missingAssetUrls.has(part.payloadUrl) && !failedPartErrors.has(part.id)) {
      failedPartErrors.set(part.id, `Mesh file not found (${part.name || part.slot})`);
      notifyReady();
    }
    return null;
  }

  const inflight = modelLoadPromises.get(part.id);
  if (inflight) return inflight;

  failedPartErrors.delete(part.id);
  const p = (async (): Promise<THREE.Group | null> => {
    let rawPayload: string | ArrayBuffer = part.payloadData;
    const blobKeyByPart = `part:${part.id}`;
    const blobKeyByUrl = part.payloadUrl ? part.payloadUrl : '';

    // 1. Check phone/browser IndexedDB cache FIRST (0 network, 0 Firestore reads!)
    if (!rawPayload) {
      const localByPart = await getLocalAssetBlob(blobKeyByPart);
      if (localByPart?.payload) {
        rawPayload = localByPart.payload;
      }
    }
    if (!rawPayload && blobKeyByUrl) {
      const localByUrl = await getLocalAssetBlob(blobKeyByUrl);
      if (localByUrl?.payload) {
        rawPayload = localByUrl.payload;
      }
    }

    // 2. If not cached locally yet, fetch ONCE from URL and persist straight into IndexedDB
    if (!rawPayload && part.payloadUrl) {
      if (missingAssetUrls.has(part.payloadUrl)) {
        failedPartErrors.set(part.id, `Mesh file not found (${part.name || part.slot})`);
        notifyReady();
        return null;
      }
      const res = await fetch(part.payloadUrl);
      if (!res.ok) {
        if (res.status === 404 || res.status === 410) {
          missingAssetUrls.add(part.payloadUrl);
        }
        failedPartErrors.set(part.id, `Failed to download ${part.name || part.slot} (HTTP ${res.status})`);
        notifyReady();
        return null;
      }
      rawPayload = part.format === 'glb' ? await res.arrayBuffer() : await res.text();
      await putLocalAssetBlob({
        blobKey: blobKeyByUrl,
        format: part.format === 'obj' ? 'obj' : 'glb',
        payload: rawPayload,
        byteSize: estimateValueByteSize(rawPayload),
        versionTag: part.payloadUrl || part.id || '1',
        savedAt: new Date().toISOString(),
      });
    } else if (part.payloadData) {
      // Persist inline/chunked payloadData onto device so future reloads work offline
      const existing = await getLocalAssetBlob(blobKeyByPart);
      if (!existing) {
        await putLocalAssetBlob({
          blobKey: blobKeyByPart,
          format: part.format === 'obj' ? 'obj' : 'glb',
          payload: part.payloadData,
          byteSize: estimateValueByteSize(part.payloadData),
          versionTag: part.payloadUrl || part.id || '1',
          savedAt: new Date().toISOString(),
        });
      }
    }

    if (!rawPayload) {
      failedPartErrors.set(part.id, `Missing mesh data for ${part.name || part.slot}`);
      notifyReady();
      return null;
    }
    const group = await parseDevModelAsset(part.format, rawPayload);
    failedPartErrors.delete(part.id);
    modelTemplateCache.set(part.id, group);
    notifyReady();
    return group;
  })()
    .catch((err) => {
      failedPartErrors.set(
        part.id,
        err instanceof Error ? err.message : `Failed to load ${part.name || part.slot}`
      );
      notifyReady();
      return null;
    })
    .finally(() => {
      modelLoadPromises.delete(part.id);
    });

  modelLoadPromises.set(part.id, p);
  return p;
}

function applyMaterialOverrideToMesh(
  mesh: THREE.Mesh,
  override: DevMaterialTextureOverride,
  onAsyncTextureApplied?: () => void
): void {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (let i = 0; i < mats.length; i++) {
    const rawMat = mats[i];
    if (!rawMat) continue;
    const upgraded = standardizePbrMaterial(rawMat);
    if (upgraded !== rawMat) {
      mats[i] = upgraded;
    }
    if (!(upgraded instanceof THREE.MeshStandardMaterial)) continue;
    const mat = upgraded;

    if (override.colorHex) {
      mat.color.set(override.colorHex);
    }
    if (override.roughness !== undefined) {
      mat.roughness = override.roughness;
    }
    if (override.metalness !== undefined) {
      mat.metalness = override.metalness;
    }
    if (override.opacity !== undefined) {
      mat.opacity = override.opacity;
      if (override.opacity < 0.999) {
        mat.transparent = true;
      }
    }
    if (override.transparent !== undefined) {
      mat.transparent = override.transparent;
    }
    if (override.alphaTest !== undefined) {
      mat.alphaTest = override.alphaTest;
    }
    if (override.doubleSided !== undefined) {
      mat.side = override.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    }
    if (override.normalScale !== undefined && mat.normalScale) {
      mat.normalScale.set(override.normalScale, override.normalScale);
    }
    if (override.displacementScale !== undefined) {
      mat.displacementScale = override.displacementScale;
    }
    if (override.displacementBias !== undefined) {
      mat.displacementBias = override.displacementBias;
    }

    const bindTex = (
      val: string | null | undefined,
      colorSpace: THREE.ColorSpace,
      assign: (t: THREE.Texture | null) => void
    ) => {
      if (val === undefined) return;
      if (val === null || val === '') {
        assign(null);
        return;
      }
      const loaded = getOrLoadDataUriTexture(val, colorSpace, (tex) => {
        assign(tex);
        ensureGeometryMapsSupported(mesh.geometry, mat);
        mat.needsUpdate = true;
        onAsyncTextureApplied?.();
      });
      if (loaded) {
        assign(loaded);
      }
    };

    bindTex(override.mapDataUri, THREE.SRGBColorSpace, (t) => {
      mat.map = t;
    });
    bindTex(override.alphaMapDataUri, THREE.NoColorSpace, (t) => {
      mat.alphaMap = t;
      if (t) {
        if (override.transparent === undefined) mat.transparent = true;
        if (override.alphaTest === undefined && mat.alphaTest <= 0) mat.alphaTest = 0.02;
        if (override.doubleSided === undefined) mat.side = THREE.DoubleSide;
      }
    });
    bindTex(override.roughnessMapDataUri, THREE.NoColorSpace, (t) => {
      mat.roughnessMap = t;
    });
    bindTex(override.metalnessMapDataUri, THREE.NoColorSpace, (t) => {
      mat.metalnessMap = t;
    });
    bindTex(override.normalMapDataUri, THREE.NoColorSpace, (t) => {
      mat.normalMap = t;
    });
    bindTex(override.displacementMapDataUri, THREE.NoColorSpace, (t) => {
      mat.displacementMap = t;
      if (t && override.displacementScale === undefined && mat.displacementScale === 1) {
        mat.displacementScale = 0.015;
      }
    });

    ensureGeometryMapsSupported(mesh.geometry, mat);
    mat.needsUpdate = true;
  }
  mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
}

export function isPedalImportedSlot(slot: DevImportedPartSlot): boolean {
  return slot === 'pedals' || slot === 'leftPedal' || slot === 'rightPedal';
}

export function getPrimaryPedalMountSlot(part: DevImportedPartSpec): DevImportedPartSlot {
  if (part.duplicateBothSides && part.slot === 'pedals') {
    return 'rightPedal';
  }
  return part.slot;
}

export function getOppositePedalMountSlot(
  part: DevImportedPartSpec
): 'leftPedal' | 'rightPedal' | null {
  if (!part.duplicateBothSides || !isPedalImportedSlot(part.slot)) return null;
  return part.slot === 'leftPedal' ? 'rightPedal' : 'leftPedal';
}

export function transformForOppositePedalSide(
  tx: DevTransform3D,
  mode: DevOppositeSideMode = 'mirrorX'
): DevTransform3D {
  if (mode === 'exact') {
    return {
      pos: [-tx.pos[0], tx.pos[1], tx.pos[2]],
      rot: [tx.rot[0], tx.rot[1], tx.rot[2]],
      scale: [tx.scale[0], tx.scale[1], tx.scale[2]],
    };
  }
  // Both 'mirrorX' and 'rotateY180' negate local X position and Y/Z Euler angles on the outer group
  // (for 'rotateY180', the 180° Y rotation is applied cleanly to the inner sub-nodes/geometry).
  return {
    pos: [-tx.pos[0], tx.pos[1], tx.pos[2]],
    rot: [tx.rot[0], -tx.rot[1], -tx.rot[2]],
    scale: [tx.scale[0], tx.scale[1], tx.scale[2]],
  };
}

export function transformSubPartForOppositeSide(
  tx: DevTransform3D | undefined,
  mode: DevOppositeSideMode = 'mirrorX'
): DevTransform3D | undefined {
  if (!tx) return undefined;
  if (mode === 'exact') {
    return {
      pos: [tx.pos[0], tx.pos[1], tx.pos[2]],
      rot: [tx.rot[0], tx.rot[1], tx.rot[2]],
      scale: [tx.scale[0], tx.scale[1], tx.scale[2]],
    };
  }
  if (mode === 'rotateY180') {
    return {
      pos: [-tx.pos[0], tx.pos[1], -tx.pos[2]],
      rot: [-tx.rot[0], tx.rot[1], -tx.rot[2]],
      scale: [tx.scale[0], tx.scale[1], tx.scale[2]],
    };
  }
  // 'mirrorX'
  return {
    pos: [-tx.pos[0], tx.pos[1], tx.pos[2]],
    rot: [tx.rot[0], -tx.rot[1], -tx.rot[2]],
    scale: [tx.scale[0], tx.scale[1], tx.scale[2]],
  };
}

function swapAttributeItems(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  i1: number,
  i2: number
): void {
  const itemSize = attr.itemSize;
  const x1 = attr.getX(i1);
  attr.setX(i1, attr.getX(i2));
  attr.setX(i2, x1);
  if (itemSize >= 2) {
    const y1 = attr.getY(i1);
    attr.setY(i1, attr.getY(i2));
    attr.setY(i2, y1);
  }
  if (itemSize >= 3) {
    const z1 = attr.getZ(i1);
    attr.setZ(i1, attr.getZ(i2));
    attr.setZ(i2, z1);
  }
  if (itemSize >= 4) {
    const w1 = attr.getW(i1);
    attr.setW(i1, attr.getW(i2));
    attr.setW(i2, w1);
  }
}

function cloneMirroredGeometryX(
  sourceGeo: THREE.BufferGeometry,
  disposables: Array<{ dispose: () => void }>
): THREE.BufferGeometry {
  const geo = sourceGeo.clone();
  disposables.push(geo);

  const posAttr = geo.getAttribute('position');
  if (posAttr) {
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setX(i, -posAttr.getX(i));
    }
    posAttr.needsUpdate = true;
  }

  const normAttr = geo.getAttribute('normal');
  if (normAttr) {
    for (let i = 0; i < normAttr.count; i++) {
      normAttr.setX(i, -normAttr.getX(i));
    }
    normAttr.needsUpdate = true;
  }

  const tangentAttr = geo.getAttribute('tangent');
  if (tangentAttr) {
    for (let i = 0; i < tangentAttr.count; i++) {
      tangentAttr.setX(i, -tangentAttr.getX(i));
    }
    tangentAttr.needsUpdate = true;
  }

  // Reverse triangle winding so FrontSide culling & outward shading remain valid after X reflection
  const index = geo.getIndex();
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      const i1 = index.getX(i + 1);
      const i2 = index.getX(i + 2);
      index.setX(i + 1, i2);
      index.setX(i + 2, i1);
    }
    index.needsUpdate = true;
  } else if (posAttr) {
    for (const attr of Object.values(geo.attributes)) {
      if (!attr) continue;
      const ba = attr as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      if (typeof ba.getX !== 'function' || typeof ba.setX !== 'function') continue;
      for (let i = 0; i + 2 < ba.count; i += 3) {
        swapAttributeItems(ba, i + 1, i + 2);
      }
      ba.needsUpdate = true;
    }
  }

  if (!normAttr) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function applySubPartTransformToPivot(
  subPivot: THREE.Object3D,
  tx?: DevTransform3D | null
): void {
  const baseRaw = (subPivot.userData?.subBasePos as [number, number, number] | undefined) ?? [0, 0, 0];
  const pos = tx?.pos ?? [0, 0, 0];
  const rot = tx?.rot ?? [0, 0, 0];
  const scale = tx?.scale ?? [1, 1, 1];
  subPivot.position.set(baseRaw[0] + pos[0], baseRaw[1] + pos[1], baseRaw[2] + pos[2]);
  subPivot.rotation.set(
    THREE.MathUtils.degToRad(rot[0]),
    THREE.MathUtils.degToRad(rot[1]),
    THREE.MathUtils.degToRad(rot[2])
  );
  subPivot.scale.set(
    Math.max(0.05, scale[0]),
    Math.max(0.05, scale[1]),
    Math.max(0.05, scale[2])
  );
}

export function applyDevPartTransformsToBuiltBike(
  root: THREE.Object3D,
  part: DevImportedPartSpec
): void {
  const deletedSub = new Set(part.deletedSubParts ?? []);
  const oppMode: DevOppositeSideMode = part.oppositeSideMode ?? 'mirrorX';
  const oppRootTx = transformForOppositePedalSide(part.transform, oppMode);

  root.traverse((node) => {
    if (
      node instanceof THREE.Group &&
      node.userData?.studioKind === 'devImported' &&
      node.userData?.devPartId === part.id
    ) {
      const isOpp = Boolean(node.userData?.devOppositeDuplicate);
      const tx = isOpp ? oppRootTx : part.transform;
      node.position.set(tx.pos[0], tx.pos[1], tx.pos[2]);
      node.rotation.set(
        THREE.MathUtils.degToRad(tx.rot[0]),
        THREE.MathUtils.degToRad(tx.rot[1]),
        THREE.MathUtils.degToRad(tx.rot[2])
      );
      node.scale.set(
        Math.max(0.05, tx.scale[0]),
        Math.max(0.05, tx.scale[1]),
        Math.max(0.05, tx.scale[2])
      );
    } else if (
      node instanceof THREE.Group &&
      node.userData?.studioKind === 'devImportedSub' &&
      node.userData?.devPartId === part.id &&
      String(node.name || '').startsWith('devSub:')
    ) {
      const subId = String(node.userData.subNodeId);
      const isOpp = Boolean(node.userData?.devOppositeDuplicate);
      node.visible = !deletedSub.has(subId);
      const rawSubTx = part.subPartTransforms?.[subId];
      const subTx = isOpp
        ? transformSubPartForOppositeSide(rawSubTx, oppMode)
        : rawSubTx;
      applySubPartTransformToPivot(node, subTx);
    }
  });
}

export function createMountedDevPartInstance(
  part: DevImportedPartSpec,
  disposables: Array<{ dispose: () => void }>,
  options?: {
    oppositeDuplicate?: boolean;
  }
): THREE.Group | null {
  const cached = modelTemplateCache.get(part.id);
  if (!cached) {
    void preloadDevImportedPart(part);
    return null;
  }

  const isOpposite = Boolean(options?.oppositeDuplicate);
  const oppMode: DevOppositeSideMode = part.oppositeSideMode ?? 'mirrorX';
  const rootTransform = isOpposite
    ? transformForOppositePedalSide(part.transform, oppMode)
    : part.transform;

  const inst = cached.clone(true);
  inst.name = isOpposite
    ? `devImportedOpp:${part.slot}:${part.id}`
    : `devImported:${part.slot}:${part.id}`;
  inst.position.set(rootTransform.pos[0], rootTransform.pos[1], rootTransform.pos[2]);
  inst.rotation.set(
    THREE.MathUtils.degToRad(rootTransform.rot[0]),
    THREE.MathUtils.degToRad(rootTransform.rot[1]),
    THREE.MathUtils.degToRad(rootTransform.rot[2])
  );
  inst.scale.set(
    Math.max(0.05, rootTransform.scale[0]),
    Math.max(0.05, rootTransform.scale[1]),
    Math.max(0.05, rootTransform.scale[2])
  );
  inst.userData = {
    studioKind: 'devImported',
    devPartId: part.id,
    devPartSlot: part.slot,
    ...(isOpposite ? { devOppositeDuplicate: true, devOppositeMode: oppMode } : {}),
  };

  const deletedSubSet = new Set(part.deletedSubParts ?? []);
  const globalOverride = part.materialOverrides?.['__all__'];

  inst.traverse((obj) => {
    if (
      obj instanceof THREE.Group &&
      obj.userData?.studioKind === 'devImportedSub' &&
      String(obj.name || '').startsWith('devSub:')
    ) {
      const subNodeId = String(obj.userData.subNodeId);
      const effectiveSlot = part.subPartSlots?.[subNodeId] ?? part.slot;

      if (isOpposite && oppMode !== 'exact') {
        const oldBase = (obj.userData.subBasePos as [number, number, number] | undefined) ?? [0, 0, 0];
        const newBase: [number, number, number] =
          oppMode === 'rotateY180'
            ? [-oldBase[0], oldBase[1], -oldBase[2]]
            : [-oldBase[0], oldBase[1], oldBase[2]];
        const subOffset = obj.children.find((ch) =>
          String(ch.name || '').startsWith('devSubOffset:')
        );
        if (subOffset) {
          const baked = new THREE.Matrix4()
            .makeTranslation(oldBase[0], oldBase[1], oldBase[2])
            .multiply(subOffset.matrix);
          const e = baked.elements;
          if (oppMode === 'rotateY180') {
            // Left-multiply by diag(-1, 1, -1, 1) (negate row 0 and row 2)
            e[0] = -e[0]; e[4] = -e[4]; e[8] = -e[8]; e[12] = -e[12];
            e[2] = -e[2]; e[6] = -e[6]; e[10] = -e[10]; e[14] = -e[14];
          } else {
            // Conjugate by M_x = diag(-1, 1, 1, 1) (negate row 0 and col 0)
            e[1] = -e[1]; e[2] = -e[2]; e[3] = -e[3];
            e[4] = -e[4]; e[8] = -e[8]; e[12] = -e[12];
          }
          subOffset.matrix
            .makeTranslation(-newBase[0], -newBase[1], -newBase[2])
            .multiply(baked);
          subOffset.matrixWorldNeedsUpdate = true;
        }
        obj.userData = {
          ...obj.userData,
          subBasePos: newBase,
          devPartId: part.id,
          devPartSlot: effectiveSlot,
          devOppositeDuplicate: true,
        };
      } else {
        obj.userData = {
          ...obj.userData,
          devPartId: part.id,
          devPartSlot: effectiveSlot,
          ...(isOpposite ? { devOppositeDuplicate: true } : {}),
        };
      }

      obj.visible = !deletedSubSet.has(subNodeId);
      const subTx = isOpposite
        ? transformSubPartForOppositeSide(part.subPartTransforms?.[subNodeId], oppMode)
        : part.subPartTransforms?.[subNodeId];
      applySubPartTransformToPivot(obj, subTx);
    } else if (obj instanceof THREE.Mesh) {
      const subNodeId = obj.userData?.subNodeId ? String(obj.userData.subNodeId) : '';
      const effectiveSlot =
        (subNodeId && part.subPartSlots?.[subNodeId]) || part.slot;
      obj.userData = {
        ...obj.userData,
        studioKind: subNodeId ? 'devImportedSub' : 'devImported',
        devPartId: part.id,
        devPartSlot: effectiveSlot,
        ...(isOpposite ? { devOppositeDuplicate: true } : {}),
      };
      if (isOpposite && oppMode === 'mirrorX' && obj.geometry) {
        obj.geometry = cloneMirroredGeometryX(obj.geometry, disposables);
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const cloned = mats.map((m) => {
          const c = m.clone();
          const up = standardizePbrMaterial(c);
          disposables.push(up);
          return up;
        });
        obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
      }
      if (globalOverride) {
        applyMaterialOverrideToMesh(obj, globalOverride, notifyReady);
      }
      if (subNodeId && part.materialOverrides?.[subNodeId]) {
        applyMaterialOverrideToMesh(obj, part.materialOverrides[subNodeId], notifyReady);
      }
    }
  });

  // Unused helper marker prevention
  void _boxTmp;
  return inst;
}

function hideStockChildrenForReplacedSlot(
  targetParent: THREE.Object3D | undefined,
  expectedSlot: string
): void {
  if (!targetParent) return;
  for (const child of [...targetParent.children]) {
    const k = child.userData?.studioKind;
    if (k === 'devImported' || k === 'devImportedSub' || k === 'cableEnd') continue;
    const childPart = child.userData?.studioPart ? String(child.userData.studioPart) : '';
    if (childPart && childPart !== expectedSlot) continue;
    child.userData = { ...child.userData, devHiddenByReplace: true };
    child.visible = false;
  }
}

function hideStockChildrenForPart(
  part: DevImportedPartSpec,
  parents: Partial<Record<DevImportedPartSlot, THREE.Object3D>>
): void {
  if (!part.replaceStockSlot) return;
  if (part.slot === 'pedals' || (isPedalImportedSlot(part.slot) && part.duplicateBothSides)) {
    hideStockChildrenForReplacedSlot(parents.leftPedal, 'leftPedal');
    hideStockChildrenForReplacedSlot(parents.rightPedal, 'rightPedal');
  } else if (parents[part.slot]) {
    hideStockChildrenForReplacedSlot(parents[part.slot], part.slot);
  }
}

function mountOppositePedalDuplicateIfEnabled(
  part: DevImportedPartSpec,
  parents: Partial<Record<DevImportedPartSlot, THREE.Object3D>>,
  disposables: Array<{ dispose: () => void }>
): void {
  const oppSlot = getOppositePedalMountSlot(part);
  if (!oppSlot) return;
  const oppParent = parents[oppSlot];
  if (!oppParent) return;
  const oppInst = createMountedDevPartInstance(part, disposables, { oppositeDuplicate: true });
  if (!oppInst) return;
  if (part.subPartSlots) {
    for (const child of [...oppInst.children]) {
      const subId = child.userData?.subNodeId ? String(child.userData.subNodeId) : '';
      const targetSlot = subId ? part.subPartSlots[subId] : undefined;
      if (targetSlot && !isPedalImportedSlot(targetSlot)) {
        child.removeFromParent();
      }
    }
  }
  oppParent.add(oppInst);
}

export function mountDevBikeImportedParts(
  devBike: DevCustomBikeSpec,
  parents: Partial<Record<DevImportedPartSlot, THREE.Object3D>>,
  disposables: Array<{ dispose: () => void }>,
  mountedOut?: Map<string, THREE.Group>,
  config?: BikeConfig | null
): () => void {
  const attachedIds = new Set<string>();
  const deletedSet = new Set(devBike.deletedParts ?? []);
  let disposed = false;

  const isManagedByConfigCatalog = (part: DevImportedPartSpec): boolean => {
    if (!config || !part.catalogPartId) return false;
    if (part.slot === 'frontWheel' || part.slot === 'rearWheel') {
      return activeCustomWheelsets.some((ws) => ws.id === part.catalogPartId);
    }
    return activeCustomParts.some((cp) => cp.id === part.catalogPartId);
  };

  const attachReadyParts = (notify = false) => {
    if (disposed) return;
    let attachedAny = false;
    for (const part of devBike.importedParts) {
      if (attachedIds.has(part.id)) continue;
      if (deletedSet.has(`imported:${part.id}`)) continue;
      if (isManagedByConfigCatalog(part)) continue;
      const primarySlot = getPrimaryPedalMountSlot(part);
      const parent = parents[primarySlot] ?? parents[part.slot] ?? parents.frame ?? parents.accessory;
      if (!parent) continue;
      const inst = createMountedDevPartInstance(part, disposables);
      if (inst) {
        hideStockChildrenForPart(part, parents);
        parent.add(inst);

        // If any sub-meshes were separated onto another slot, reparent their subPivot there!
        if (part.subPartSlots) {
          const toMove: Array<{ subPivot: THREE.Object3D; targetSlot: DevImportedPartSlot }> = [];
          for (const child of inst.children) {
            const subId = child.userData?.subNodeId ? String(child.userData.subNodeId) : '';
            const targetSlot = subId ? part.subPartSlots[subId] : undefined;
            if (
              targetSlot &&
              targetSlot !== part.slot &&
              !(part.duplicateBothSides && isPedalImportedSlot(targetSlot)) &&
              parents[targetSlot]
            ) {
              toMove.push({ subPivot: child, targetSlot });
            }
          }
          for (const { subPivot, targetSlot } of toMove) {
            const slotParent = parents[targetSlot];
            if (!slotParent) continue;
            subPivot.removeFromParent();
            slotParent.add(subPivot);
          }
        }

        mountOppositePedalDuplicateIfEnabled(part, parents, disposables);

        mountedOut?.set(part.id, inst);
        attachedIds.add(part.id);
        attachedAny = true;
      }
    }
    if (notify && attachedAny) {
      notifyMounted();
    }
  };

  attachReadyParts(false);
  const unsubscribe = onDevCustomModelReady(() => attachReadyParts(true));
  return () => {
    disposed = true;
    unsubscribe();
  };
}

export function mountSelectedCustomPartsForConfig(
  config: BikeConfig,
  parents: Partial<Record<DevImportedPartSlot, THREE.Object3D>>,
  disposables: Array<{ dispose: () => void }>,
  onPartMounted?: (cp: DevCustomPartSpec, inst: THREE.Group) => void
): () => void {
  const selectedParts = resolveSelectedCustomPartsForConfig(config);
  if (selectedParts.length === 0) return () => {};

  const attachedIds = new Set<string>();
  let disposed = false;

  // Hide replaced stock children upfront so stock meshes don't flash before async GLB decode finishes
  for (const cp of selectedParts) {
    if (!cp.replaceStockSlot) continue;
    hideStockChildrenForPart({ ...cp.part, replaceStockSlot: true }, parents);
  }

  const attachReadySelected = (notify = false) => {
    if (disposed) return;
    let attachedAny = false;
    for (const cp of selectedParts) {
      if (attachedIds.has(cp.id)) continue;
      const part = cp.part;
      const primarySlot = getPrimaryPedalMountSlot(part);
      const parent = parents[primarySlot] ?? parents[part.slot] ?? parents.accessory ?? parents.frame;
      if (!parent) continue;
      const inst = createMountedDevPartInstance(part, disposables);
      if (!inst) continue;

      inst.userData = {
        ...inst.userData,
        catalogPartId: cp.id,
        customPartCategory: cp.category,
      };
      if (cp.replaceStockSlot) {
        hideStockChildrenForPart({ ...part, replaceStockSlot: true }, parents);
      }
      parent.add(inst);

      if (part.subPartSlots) {
        const toMove: Array<{ subPivot: THREE.Object3D; targetSlot: DevImportedPartSlot }> = [];
        for (const child of inst.children) {
          const subId = child.userData?.subNodeId ? String(child.userData.subNodeId) : '';
          const targetSlot = subId ? part.subPartSlots[subId] : undefined;
          if (
            targetSlot &&
            targetSlot !== part.slot &&
            !(part.duplicateBothSides && isPedalImportedSlot(targetSlot)) &&
            parents[targetSlot]
          ) {
            toMove.push({ subPivot: child, targetSlot });
          }
        }
        for (const { subPivot, targetSlot } of toMove) {
          const slotParent = parents[targetSlot];
          if (!slotParent) continue;
          subPivot.userData = {
            ...subPivot.userData,
            catalogPartId: cp.id,
            customPartCategory: cp.category,
          };
          subPivot.removeFromParent();
          slotParent.add(subPivot);
        }
      }

      mountOppositePedalDuplicateIfEnabled(part, parents, disposables);

      onPartMounted?.(cp, inst);
      attachedIds.add(cp.id);
      attachedAny = true;
    }
    if (notify && attachedAny) {
      notifyMounted();
    }
  };

  attachReadySelected(false);
  const needsAsync = selectedParts.some((cp) => !attachedIds.has(cp.id));
  const unsubscribe = needsAsync
    ? onDevCustomModelReady(() => attachReadySelected(true))
    : () => {};
  return () => {
    disposed = true;
    unsubscribe();
  };
}

export function mountCustomWheelsetSidePart(
  part: DevImportedPartSpec,
  parent: THREE.Object3D,
  disposables: Array<{ dispose: () => void }>,
  side: 'front' | 'rear'
): () => void {
  let mounted = false;
  let disposed = false;

  const tryMount = (notify = false) => {
    if (disposed || mounted) return;
    const inst = createMountedDevPartInstance(part, disposables);
    if (!inst) return;
    inst.userData = {
      ...inst.userData,
      studioKind: 'devCustomWheelsetPart',
      wheelSide: side,
    };
    parent.add(inst);
    mounted = true;
    if (notify) {
      notifyMounted();
    }
  };

  tryMount(false);
  const unsubscribe = mounted
    ? () => {}
    : onDevCustomModelReady(() => tryMount(true));
  return () => {
    disposed = true;
    unsubscribe();
  };
}

