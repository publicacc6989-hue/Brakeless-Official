/**
 * Streamed open-world City map loader and renderer.
 *
 * Asset attribution: "Map 02 (New York) - Driving School 2016" by
 * Villanueva-Jonatan-32621 (CC-BY-4.0), pre-optimized and split into
 * 160m x 160m Meshopt + quantized chunks under /public/models/city-map/.
 *
 * Rendering & optimization pipeline:
 *  - PBR THREE.MeshStandardMaterial with surface roughness/metalness classes,
 *    0.999 opacity on tree/foliage textures, and dynamic rain wetness on roads.
 *  - Uniform CITY_WORLD_SCALE (0.78x) for realistic NYC lane, overpass & prop proportions.
 *  - Poly Haven 1024x1024 (1K) CC0 PBR textures on roads, overpass, sidewalks, plazas,
 *    brick, grass & bark (world-space planar/triplanar, preserving original road markings).
 *  - Shared lazy-loaded WebP textures (flipY = false for glTF UVs) for unique atlases.
 *  - 3-stage hierarchical frustum culling (distance -> sphere -> plane-coherent AABB).
 *  - Conservative 2D Software Hi-Z depth pyramid occlusion culling (zero GPU stall).
 *  - Screen-only hard shadow casting (culled chunks/meshes never cast shadows).
 *  - Off-screen-only chunk streaming (fetch/mount/evict only when outside the
 *    padded view or occluded by buildings, with a tight emergency safety net).
 */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSafeGlbLoader, releaseGltfParserCache } from './smoothShading';
import {
  createLcg3CollisionIndex,
  Lcg3CollisionIndex,
  queryLcg3GroundHeight,
} from './lcg3CollisionMath';
import {
  buildHiZMipPyramid,
  CITY_FOLIAGE_ALPHA_TEST,
  CITY_SPAWN_X,
  CITY_TREE_OPACITY,
  CITY_WORLD_SCALE,
  CityChunkState,
  CityMaterialSurface,
  classifyChunkLoadAction,
  classifyCityMaterialSurface,
  clearHiZBuffer,
  computeCityEffectiveRenderDistance,
  computeCityStreamingRadii,
  createHiZBuffer,
  distanceToAabbXZ,
  extractFrustumPlanes,
  getCityPolyHavenOverride,
  HiZOcclusionBuffer,
  isAabbOccludedHiZ,
  isCityFoliageCutoutTextureIndex,
  isCityTreeTextureIndex,
  rasterizeOccluderBoxHiZ,
  testAabbFrustumCoherent,
  testSphereFrustum,
} from './cityOcclusionMath';
import {
  applyCityPolyHavenShader,
  CityPolyHavenTextureSet,
  createCityPolyHavenTextureSet,
} from './cityTextures';
import type { EnvironmentAtmosphere } from './environmentMath';
import type { LodFrameStats } from './lodManager';
import type { Lcg3RenderOptions } from './lcg3World';
import type { QualityLevel } from './types';

const CITY_MANIFEST_URL = '/models/city-map/manifest.json';
const CITY_CHUNKS_BASE_URL = '/models/city-map/chunks/';
const INITIAL_FETCH_CONCURRENCY = 4;
const STREAM_FETCH_CONCURRENCY = 2;
const STREAM_FETCH_COOLDOWN_MS = 350;
const MAX_MOUNTS_PER_FRAME = 1;
const SCREEN_GUARD_MARGIN_M = 8;
const MAX_COLLISION_HEIGHT_M = 20 * CITY_WORLD_SCALE;
const COLLISION_INCLUDE_RADIUS_M = 115;
const COLLISION_EXCLUDE_RADIUS_M = 155;
const INITIAL_TEXTURE_WAIT_TIMEOUT_MS = 2800;
const CHUNK_MAX_ATTEMPTS = 2;

type CityLayer = 'g' | 'dec' | 's' | 'd';

interface CityManifestMaterial {
  i: number;
  c: [number, number, number];
  t: number;
}

interface CityManifestChunk {
  id: string;
  gx: number;
  gz: number;
  path: string;
  bytes: number;
  tris: number;
  draws: number;
  min: [number, number, number];
  max: [number, number, number];
}

type CityManifestOccluder = [number, number, number, number, number, number];

interface CityManifest {
  version: number;
  chunkSize: number;
  spawn: [number, number, number];
  sourceOrigin: [number, number, number];
  worldMin: [number, number, number];
  worldMax: [number, number, number];
  textures: string[];
  materials: CityManifestMaterial[];
  chunks: CityManifestChunk[];
  occluders: CityManifestOccluder[];
}

interface CityMeshEntry {
  mesh: THREE.Mesh;
  layer: CityLayer;
  canCastShadow: boolean;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  lastRejectPlane: number;
}

interface CityChunkRuntime {
  index: number;
  meta: CityManifestChunk;
  state: CityChunkState;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
  lastRejectPlane: number;
  distToEdge: number;
  group: THREE.Group | null;
  meshes: CityMeshEntry[];
  geometries: THREE.BufferGeometry[];
  collisionTris: Float32Array | null;
  collisionTriCount: number;
  inCollisionSet: boolean;
  retryAfterMs: number;
  fetchGen: number;
}

interface CityOccluderRuntime {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  ownerChunkIndex: number;
  lastRejectPlane: number;
  distToEdge: number;
}

interface CityResourceCache {
  manifest: CityManifest;
  textures: Map<number, THREE.Texture>;
  texturePromises: Map<number, Promise<void>>;
  materials: Map<string, THREE.MeshStandardMaterial>;
  roadMaterials: THREE.MeshStandardMaterial[];
  textureLoader: THREE.TextureLoader;
  glbLoader: GLTFLoader;
  anisotropy: number;
  isLowEnd: boolean;
  polyHaven: CityPolyHavenTextureSet;
}

let cachedManifest: CityManifest | null = null;
let cachedResources: CityResourceCache | null = null;
let cityLoadGeneration = 0;

function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
  return mem <= 4 || cores <= 4;
}

function disposeResourceCache(cache: CityResourceCache): void {
  for (const mat of cache.materials.values()) {
    mat.dispose();
  }
  cache.materials.clear();
  cache.roadMaterials.length = 0;

  for (const tex of cache.textures.values()) {
    const img = tex.image as { close?: () => void; width?: number; height?: number } | undefined;
    tex.dispose();
    if (img && typeof img.close === 'function') {
      try {
        img.close();
      } catch {
        // ignore already closed ImageBitmap
      }
    }
  }
  cache.textures.clear();
  cache.texturePromises.clear();
  cache.polyHaven.dispose();
}

export function isCityAssetCached(): boolean {
  return cachedManifest !== null && cachedResources !== null;
}

export function releaseCityCachedAsset(): void {
  cityLoadGeneration += 1;
  if (cachedResources) {
    disposeResourceCache(cachedResources);
    cachedResources = null;
  }
  cachedManifest = null;
}

function parseMaterialDescriptor(
  origMatName: string | undefined,
  meshName: string | undefined
): { matIdx: number; doubleSided: boolean; layer: CityLayer } {
  // Material name pattern: m_<matIdx>_<ss|ds>_<g|dec|s|d>
  if (origMatName) {
    const parts = origMatName.split('_');
    if (parts.length >= 4 && parts[0] === 'm') {
      const matIdx = Number.parseInt(parts[1], 10);
      const ds = parts[2] === 'ds';
      const rawLayer = parts[3];
      const layer: CityLayer =
        rawLayer === 'g' || rawLayer === 'dec' || rawLayer === 's' || rawLayer === 'd'
          ? rawLayer
          : 's';
      if (Number.isFinite(matIdx) && matIdx >= 0) {
        return { matIdx, doubleSided: ds || layer === 'dec', layer };
      }
    }
  }
  // Fallback mesh name pattern: <layer>_<matIdx>_<0|1>
  if (meshName) {
    const parts = meshName.split('_');
    if (parts.length >= 3) {
      const rawLayer = parts[0];
      const layer: CityLayer =
        rawLayer === 'g' || rawLayer === 'dec' || rawLayer === 's' || rawLayer === 'd'
          ? rawLayer
          : 's';
      const matIdx = Number.parseInt(parts[1], 10);
      const ds = parts[2] === '1';
      if (Number.isFinite(matIdx) && matIdx >= 0) {
        return { matIdx, doubleSided: ds || layer === 'dec', layer };
      }
    }
  }
  return { matIdx: 0, doubleSided: false, layer: 's' };
}

function getOrCreateCityTexture(
  cache: CityResourceCache,
  texIdx: number,
  collectPromises?: Promise<void>[]
): THREE.Texture | null {
  if (texIdx < 0 || texIdx >= cache.manifest.textures.length) return null;
  const existing = cache.textures.get(texIdx);
  if (existing) {
    if (collectPromises) {
      const p = cache.texturePromises.get(texIdx);
      if (p) collectPromises.push(p);
    }
    return existing;
  }

  const url = cache.manifest.textures[texIdx];
  let resolveDone!: () => void;
  const loadPromise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  cache.texturePromises.set(texIdx, loadPromise);

  const tex = cache.textureLoader.load(
    url,
    (loaded) => {
      loaded.needsUpdate = true;
      resolveDone();
    },
    undefined,
    () => {
      resolveDone();
    }
  );
  // glTF/GLB UV convention is flipY = false
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = cache.anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;

  cache.textures.set(texIdx, tex);
  if (collectPromises) collectPromises.push(loadPromise);
  return tex;
}

function getOrCreateCityMaterial(
  cache: CityResourceCache,
  matIdx: number,
  doubleSided: boolean,
  layer: CityLayer,
  collectTexPromises?: Promise<void>[]
): THREE.MeshStandardMaterial {
  const key = `${matIdx}_${doubleSided ? '1' : '0'}_${layer}`;
  const existing = cache.materials.get(key);
  if (existing) {
    if (collectTexPromises) {
      const def = cache.manifest.materials[matIdx];
      if (def && def.t >= 0) {
        const p = cache.texturePromises.get(def.t);
        if (p) collectTexPromises.push(p);
      }
    }
    return existing;
  }

  const def = cache.manifest.materials[matIdx] ?? { i: matIdx, c: [255, 255, 255], t: -1 };
  const colorHex =
    ((def.c[0] & 0xff) << 16) | ((def.c[1] & 0xff) << 8) | (def.c[2] & 0xff);
  const phOverride = def.t >= 0 ? getCityPolyHavenOverride(def.t) : null;
  const shouldLoadOrigMap = def.t >= 0 && (!phOverride || phOverride.usesOriginalMapAsMask);
  const map = shouldLoadOrigMap
    ? getOrCreateCityTexture(cache, def.t, collectTexPromises)
    : null;
  const isDecal = layer === 'dec';
  const surface: CityMaterialSurface = classifyCityMaterialSurface(def.t);
  const isTreeTex = isCityTreeTextureIndex(def.t);
  const isCutoutFoliage = isCityFoliageCutoutTextureIndex(def.t);

  let roughness = 0.9;
  let metalness = 0.02;
  let envMapIntensity = 0.4;
  switch (surface) {
    case 'tree':
      roughness = 0.92;
      metalness = 0.0;
      envMapIntensity = 0.45;
      break;
    case 'foliage-ground':
      roughness = 0.94;
      metalness = 0.0;
      envMapIntensity = 0.4;
      break;
    case 'glass':
      roughness = 0.26;
      metalness = 0.46;
      envMapIntensity = 1.2;
      break;
    case 'metal':
      roughness = 0.36;
      metalness = 0.52;
      envMapIntensity = 0.95;
      break;
    case 'road':
      roughness = 0.84;
      metalness = 0.04;
      envMapIntensity = 0.56;
      break;
    case 'masonry':
    default:
      roughness = 0.9;
      metalness = 0.02;
      envMapIntensity = 0.4;
      break;
  }

  if (phOverride) {
    roughness = phOverride.baseRoughness;
    envMapIntensity = phOverride.envMapIntensity;
  }

  const mat = new THREE.MeshStandardMaterial({
    color: phOverride && !phOverride.usesOriginalMapAsMask ? 0xffffff : colorHex,
    map,
    roughness,
    metalness,
    envMapIntensity,
    transparent: false,
    alphaTest: isCutoutFoliage ? CITY_FOLIAGE_ALPHA_TEST : 0,
    opacity: isTreeTex ? CITY_TREE_OPACITY : 1.0,
    depthWrite: true,
    side: doubleSided || isTreeTex ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: isDecal,
    polygonOffsetFactor: isDecal ? -1 : 0,
    polygonOffsetUnits: isDecal ? -2 : 0,
    fog: true,
    toneMapped: true,
  });
  mat.userData.citySurface = surface;
  mat.userData.baseRoughness = roughness;
  mat.userData.wetRoughness = phOverride?.wetRoughness ?? 0.24;

  if (phOverride) {
    applyCityPolyHavenShader(mat, phOverride, cache.polyHaven, cache.isLowEnd);
  }

  cache.materials.set(key, mat);
  if (surface === 'road') {
    cache.roadMaterials.push(mat);
  }
  return mat;
}

async function fetchArrayBufferWithRetry(url: string): Promise<ArrayBuffer> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= CHUNK_MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, { cache: 'default' });
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
      return await res.arrayBuffer();
    } catch (err) {
      lastErr = err;
      if (attempt < CHUNK_MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 180 * attempt));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function disposeChunkPayload(chunk: CityChunkRuntime): void {
  if (chunk.group) {
    chunk.group.parent?.remove(chunk.group);
    chunk.group.clear();
    chunk.group = null;
  }
  for (let i = 0; i < chunk.geometries.length; i++) {
    chunk.geometries[i].dispose();
  }
  chunk.geometries.length = 0;
  chunk.meshes.length = 0;
  chunk.collisionTris = null;
  chunk.collisionTriCount = 0;
}

function isAabbInScreenCone(
  planes: Float32Array,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): boolean {
  // Check Left, Right, Bottom, Top, Near (skip Far plane 5 so distant chunks
  // straight down the avenue remain classified as "in front of screen").
  for (let i = 0; i < 5; i++) {
    const o = i * 4;
    const nx = planes[o];
    const ny = planes[o + 1];
    const nz = planes[o + 2];
    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    if (nx * px + ny * py + nz * pz + planes[o + 3] < 0) {
      return false;
    }
  }
  return true;
}

const _projScreenMatrix = new THREE.Matrix4();
const _camForward = new THREE.Vector3();
const _frustumPlanes = new Float32Array(24);
const _guardFrustumPlanes = new Float32Array(24);
const _tmpWorldBox = new THREE.Box3();
const _tmpCorner = new THREE.Vector3();

function computeWorldBoxOfMesh(mesh: THREE.Mesh, out: THREE.Box3): void {
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox;
  out.makeEmpty();
  if (!bb) return;
  const min = bb.min;
  const max = bb.max;
  const mw = mesh.matrixWorld;
  for (let i = 0; i < 8; i++) {
    _tmpCorner.set(
      i & 1 ? max.x : min.x,
      i & 2 ? max.y : min.y,
      i & 4 ? max.z : min.z
    );
    _tmpCorner.applyMatrix4(mw);
    out.expandByPoint(_tmpCorner);
  }
}

export interface CityStreamStats {
  mounted: number;
  staged: number;
  fetching: number;
  unloaded: number;
  visibleMeshes: number;
  culledMeshes: number;
  occludersRasterized: number;
}

export function createCityWorldInstance(
  _quality: QualityLevel,
  initialRenderOptions?: Partial<Lcg3RenderOptions> & { isSoftwareGl?: boolean }
) {
  let disposed = false;
  const instanceGen = cityLoadGeneration;
  const isLowEnd = detectLowEndDevice();
  let isSoftwareGlFlag = Boolean(initialRenderOptions?.isSoftwareGl);
  let occlusionCullingEnabled = initialRenderOptions?.occlusionCulling ?? true;
  let rawRenderDistance = initialRenderOptions?.renderDistance ?? 350;
  let hardShadowsEnabled = Boolean(initialRenderOptions?.shadowsEnabled);
  let shadowCastDistance = Math.max(
    24,
    Math.min(120, initialRenderOptions?.shadowDistance ?? 60)
  );
  let lastWetRoad01 = 0;
  let radii = computeCityStreamingRadii(
    computeCityEffectiveRenderDistance(rawRenderDistance, isLowEnd || isSoftwareGlFlag),
    isLowEnd || isSoftwareGlFlag
  );

  const root = new THREE.Group();
  const cityContainer = new THREE.Group();
  cityContainer.matrixAutoUpdate = false;
  cityContainer.updateMatrix();
  root.add(cityContainer);

  // Neutral fallback pad shown only while the initial spawn ring loads
  const tempPadGeo = new THREE.PlaneGeometry(240, 240);
  tempPadGeo.rotateX(-Math.PI / 2);
  const tempPadMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.9,
    metalness: 0.0,
    fog: true,
  });
  const tempPad = new THREE.Mesh(tempPadGeo, tempPadMat);
  tempPad.position.set(0, -0.05, 0);
  tempPad.receiveShadow = hardShadowsEnabled;
  tempPad.castShadow = false;
  root.add(tempPad);

  // Subtle asphalt-grey plane below river/water skirts so hairline 1px quantized
  // triangle seams on roads never flash bright sky color.
  const underCityGeo = new THREE.PlaneGeometry(2600, 2600);
  underCityGeo.rotateX(-Math.PI / 2);
  const underCityMat = new THREE.MeshStandardMaterial({
    color: 0x45494e,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.3,
    fog: true,
  });
  const underCityPlane = new THREE.Mesh(underCityGeo, underCityMat);
  underCityPlane.position.set(0, -12 * CITY_WORLD_SCALE, 0);
  underCityPlane.receiveShadow = hardShadowsEnabled;
  underCityPlane.castShadow = false;
  underCityPlane.renderOrder = -10;
  underCityPlane.matrixAutoUpdate = false;
  underCityPlane.updateMatrix();
  root.add(underCityPlane);

  const hiZ: HiZOcclusionBuffer = createHiZBuffer(64, 36);
  let resources: CityResourceCache | null = null;
  let chunks: CityChunkRuntime[] = [];
  let occluders: CityOccluderRuntime[] = [];
  let collisionIndex: Lcg3CollisionIndex | null = null;
  let collisionDirty = false;
  let spawnY = 0.02;
  let ready = false;
  let loadProgress01 = 0;
  let loadStatus = 'Connecting to City map manifest…';

  let activeFetches = 0;
  let lastStreamFetchMs = 0;
  let fetchSerial = 0;
  let totalMountedMeshes = 0;
  let streamTickCounter = 0;
  let lastCamX = NaN;
  let lastCamY = NaN;
  let lastCamZ = NaN;
  let lastFwdX = NaN;
  let lastFwdY = NaN;
  let lastFwdZ = NaN;
  let lastMountedSetVersion = -1;
  let mountedSetVersion = 0;

  const visibleMountedChunks: CityChunkRuntime[] = [];
  const candidateOccluders: CityOccluderRuntime[] = [];
  const fetchQueue: CityChunkRuntime[] = [];
  const mountQueue: CityChunkRuntime[] = [];

  const lodStats: LodFrameStats = {
    lod0: 0,
    lod1: 0,
    lod2: 0,
    culled: 0,
    total: 0,
    adaptiveScale: 1.0,
  };

  const streamStats: CityStreamStats = {
    mounted: 0,
    staged: 0,
    fetching: 0,
    unloaded: 0,
    visibleMeshes: 0,
    culledMeshes: 0,
    occludersRasterized: 0,
  };

  const isStale = () => disposed || instanceGen !== cityLoadGeneration;

  const rebuildCollisionIndex = () => {
    collisionDirty = false;
    let totalTris = 0;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (c.state === 'mounted' && c.inCollisionSet && c.collisionTris && c.collisionTriCount > 0) {
        totalTris += c.collisionTriCount;
      }
    }
    if (totalTris === 0) {
      collisionIndex = null;
      return;
    }
    const merged = new Float32Array(totalTris * 10);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (c.state === 'mounted' && c.inCollisionSet && c.collisionTris && c.collisionTriCount > 0) {
        const len = c.collisionTriCount * 10;
        merged.set(c.collisionTris.subarray(0, len), offset);
        offset += len;
      }
    }
    collisionIndex = createLcg3CollisionIndex(merged, totalTris, 6.0);
  };

  const mountChunkNow = (chunk: CityChunkRuntime) => {
    if (chunk.state !== 'staged' || !chunk.group) return;
    cityContainer.add(chunk.group);
    chunk.group.visible = false;
    chunk.state = 'mounted';
    chunk.lastRejectPlane = -1;
    totalMountedMeshes += chunk.meshes.length;
    if (chunk.distToEdge <= COLLISION_INCLUDE_RADIUS_M) {
      chunk.inCollisionSet = true;
      collisionDirty = true;
    } else {
      chunk.inCollisionSet = false;
    }
    mountedSetVersion += 1;
  };

  const evictChunkNow = (chunk: CityChunkRuntime) => {
    const wasMounted = chunk.state === 'mounted';
    if (wasMounted) {
      totalMountedMeshes = Math.max(0, totalMountedMeshes - chunk.meshes.length);
      if (chunk.inCollisionSet) {
        chunk.inCollisionSet = false;
        collisionDirty = true;
      }
      mountedSetVersion += 1;
    }
    disposeChunkPayload(chunk);
    chunk.state = 'unloaded';
    chunk.fetchGen = ++fetchSerial;
  };

  const fetchAndStageChunk = async (
    chunk: CityChunkRuntime,
    collectTexPromises?: Promise<void>[]
  ): Promise<boolean> => {
    if (!resources || isStale()) return false;
    if (chunk.state !== 'unloaded') return chunk.state === 'staged' || chunk.state === 'mounted';

    const cache = resources;
    const myGen = ++fetchSerial;
    chunk.state = 'fetching';
    chunk.fetchGen = myGen;
    activeFetches += 1;

    try {
      const ab = await fetchArrayBufferWithRetry(chunk.meta.path);
      if (isStale() || chunk.fetchGen !== myGen) {
        return false;
      }

      const gltf = await new Promise<{ scene: THREE.Group; parser?: unknown }>(
        (resolve, reject) => {
          cache.glbLoader.parse(
            ab,
            CITY_CHUNKS_BASE_URL,
            (parsed) => resolve(parsed),
            (err) => reject(err instanceof Error ? err : new Error(String(err)))
          );
        }
      );
      releaseGltfParserCache(gltf);

      if (isStale() || chunk.fetchGen !== myGen) {
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            if (Array.isArray(m.material)) {
              for (const mat of m.material) mat.dispose();
            } else {
              m.material?.dispose();
            }
          }
        });
        return false;
      }

      const group = gltf.scene;
      group.name = `city_chunk_${chunk.meta.id}`;
      group.scale.setScalar(CITY_WORLD_SCALE);
      group.updateMatrixWorld(true);

      const meshes: CityMeshEntry[] = [];
      const geometries: THREE.BufferGeometry[] = [];
      const collisionSources: Array<{ mesh: THREE.Mesh; triCount: number }> = [];
      let maxColTris = 0;

      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;

        const origMat = Array.isArray(m.material) ? m.material[0] : m.material;
        const desc = parseMaterialDescriptor(origMat?.name, m.name);
        const sharedMat = getOrCreateCityMaterial(
          cache,
          desc.matIdx,
          desc.doubleSided,
          desc.layer,
          collectTexPromises
        );

        // Dispose GLTFLoader's placeholder material (we use shared PBR MeshStandardMaterial)
        if (Array.isArray(m.material)) {
          for (const pm of m.material) pm.dispose();
        } else {
          m.material?.dispose();
        }

        m.material = sharedMat;
        m.castShadow = false; // Enabled dynamically only for visible on-screen meshes in range
        m.receiveShadow = true;
        m.frustumCulled = false; // Handled explicitly by hierarchical frustum + Hi-Z pass
        m.visible = false;
        if (desc.layer === 'dec') {
          m.renderOrder = 1;
        }

        computeWorldBoxOfMesh(m, _tmpWorldBox);
        const canCastShadow =
          desc.layer === 's' ||
          desc.layer === 'd' ||
          (desc.layer === 'g' && _tmpWorldBox.max.y > 1.0 * CITY_WORLD_SCALE);
        geometries.push(m.geometry);
        meshes.push({
          mesh: m,
          layer: desc.layer,
          canCastShadow,
          minX: _tmpWorldBox.min.x,
          minY: _tmpWorldBox.min.y,
          minZ: _tmpWorldBox.min.z,
          maxX: _tmpWorldBox.max.x,
          maxY: _tmpWorldBox.max.y,
          maxZ: _tmpWorldBox.max.z,
          lastRejectPlane: -1,
        });

        // Include ground & structure geometry below MAX_COLLISION_HEIGHT_M for physics
        if (
          (desc.layer === 'g' || desc.layer === 's') &&
          _tmpWorldBox.min.y <= MAX_COLLISION_HEIGHT_M
        ) {
          const posAttr = m.geometry.getAttribute('position');
          const idxAttr = m.geometry.getIndex();
          if (posAttr) {
            const triCount = idxAttr
              ? Math.floor(idxAttr.count / 3)
              : Math.floor(posAttr.count / 3);
            if (triCount > 0) {
              collisionSources.push({ mesh: m, triCount });
              maxColTris += triCount;
            }
          }
        }
      });

      // Extract world-space collision triangles (transforming quantized KHR_mesh_quantization nodes)
      let collisionTris: Float32Array | null = null;
      let collisionTriCount = 0;
      if (maxColTris > 0) {
        const buf = new Float32Array(maxColTris * 10);
        let cursor = 0;
        for (let s = 0; s < collisionSources.length; s++) {
          const { mesh, triCount } = collisionSources[s];
          const geo = mesh.geometry;
          const posAttr = geo.getAttribute('position');
          const idxAttr = geo.getIndex();
          const e = mesh.matrixWorld.elements;
          const m00 = e[0], m01 = e[4], m02 = e[8], m03 = e[12];
          const m10 = e[1], m11 = e[5], m12 = e[9], m13 = e[13];
          const m20 = e[2], m21 = e[6], m22 = e[10], m23 = e[14];

          const posInterleaved = (posAttr as unknown as { isInterleavedBufferAttribute?: boolean })
            .isInterleavedBufferAttribute;
          const idxInterleaved = idxAttr
            ? (idxAttr as unknown as { isInterleavedBufferAttribute?: boolean })
                .isInterleavedBufferAttribute
            : false;
          const fastPos =
            !posInterleaved &&
            !posAttr.normalized &&
            posAttr.itemSize === 3 &&
            posAttr.array instanceof Float32Array
              ? posAttr.array
              : null;
          const fastIdx =
            idxAttr && !idxInterleaved && idxAttr.array ? idxAttr.array : null;

          if (fastPos) {
            for (let t = 0; t < triCount; t++) {
              const c0 = t * 3;
              const i0 = (fastIdx ? fastIdx[c0] : c0) * 3;
              const i1 = (fastIdx ? fastIdx[c0 + 1] : c0 + 1) * 3;
              const i2 = (fastIdx ? fastIdx[c0 + 2] : c0 + 2) * 3;

              const lx0 = fastPos[i0], ly0 = fastPos[i0 + 1], lz0 = fastPos[i0 + 2];
              const lx1 = fastPos[i1], ly1 = fastPos[i1 + 1], lz1 = fastPos[i1 + 2];
              const lx2 = fastPos[i2], ly2 = fastPos[i2 + 1], lz2 = fastPos[i2 + 2];

              const ay = m10 * lx0 + m11 * ly0 + m12 * lz0 + m13;
              const by = m10 * lx1 + m11 * ly1 + m12 * lz1 + m13;
              const cy = m10 * lx2 + m11 * ly2 + m12 * lz2 + m13;
              if (
                ay > MAX_COLLISION_HEIGHT_M &&
                by > MAX_COLLISION_HEIGHT_M &&
                cy > MAX_COLLISION_HEIGHT_M
              ) {
                continue;
              }

              const ax = m00 * lx0 + m01 * ly0 + m02 * lz0 + m03;
              const az = m20 * lx0 + m21 * ly0 + m22 * lz0 + m23;
              const bx = m00 * lx1 + m01 * ly1 + m02 * lz1 + m03;
              const bz = m20 * lx1 + m21 * ly1 + m22 * lz1 + m23;
              const cx = m00 * lx2 + m01 * ly2 + m02 * lz2 + m03;
              const cz = m20 * lx2 + m21 * ly2 + m22 * lz2 + m23;

              const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
              const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
              const nx = e1y * e2z - e1z * e2y;
              const ny = e1z * e2x - e1x * e2z;
              const nz = e1x * e2y - e1y * e2x;
              const nLen = Math.hypot(nx, ny, nz);
              if (nLen <= 1e-7) continue;

              const base = cursor * 10;
              buf[base] = ax;
              buf[base + 1] = ay;
              buf[base + 2] = az;
              buf[base + 3] = bx;
              buf[base + 4] = by;
              buf[base + 5] = bz;
              buf[base + 6] = cx;
              buf[base + 7] = cy;
              buf[base + 8] = cz;
              buf[base + 9] = ny / nLen;
              cursor += 1;
            }
          } else {
            for (let t = 0; t < triCount; t++) {
              const c0 = t * 3;
              const i0 = idxAttr ? idxAttr.getX(c0) : c0;
              const i1 = idxAttr ? idxAttr.getX(c0 + 1) : c0 + 1;
              const i2 = idxAttr ? idxAttr.getX(c0 + 2) : c0 + 2;

              const lx0 = posAttr.getX(i0), ly0 = posAttr.getY(i0), lz0 = posAttr.getZ(i0);
              const lx1 = posAttr.getX(i1), ly1 = posAttr.getY(i1), lz1 = posAttr.getZ(i1);
              const lx2 = posAttr.getX(i2), ly2 = posAttr.getY(i2), lz2 = posAttr.getZ(i2);

              const ay = m10 * lx0 + m11 * ly0 + m12 * lz0 + m13;
              const by = m10 * lx1 + m11 * ly1 + m12 * lz1 + m13;
              const cy = m10 * lx2 + m11 * ly2 + m12 * lz2 + m13;
              if (
                ay > MAX_COLLISION_HEIGHT_M &&
                by > MAX_COLLISION_HEIGHT_M &&
                cy > MAX_COLLISION_HEIGHT_M
              ) {
                continue;
              }

              const ax = m00 * lx0 + m01 * ly0 + m02 * lz0 + m03;
              const az = m20 * lx0 + m21 * ly0 + m22 * lz0 + m23;
              const bx = m00 * lx1 + m01 * ly1 + m02 * lz1 + m03;
              const bz = m20 * lx1 + m21 * ly1 + m22 * lz1 + m23;
              const cx = m00 * lx2 + m01 * ly2 + m02 * lz2 + m03;
              const cz = m20 * lx2 + m21 * ly2 + m22 * lz2 + m23;

              const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
              const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
              const nx = e1y * e2z - e1z * e2y;
              const ny = e1z * e2x - e1x * e2z;
              const nz = e1x * e2y - e1y * e2x;
              const nLen = Math.hypot(nx, ny, nz);
              if (nLen <= 1e-7) continue;

              const base = cursor * 10;
              buf[base] = ax;
              buf[base + 1] = ay;
              buf[base + 2] = az;
              buf[base + 3] = bx;
              buf[base + 4] = by;
              buf[base + 5] = bz;
              buf[base + 6] = cx;
              buf[base + 7] = cy;
              buf[base + 8] = cz;
              buf[base + 9] = ny / nLen;
              cursor += 1;
            }
          }
        }
        collisionTriCount = cursor;
        collisionTris = cursor === maxColTris ? buf : buf.slice(0, cursor * 10);
      }

      group.traverse((obj) => {
        obj.matrixAutoUpdate = false;
      });
      group.visible = false;

      chunk.group = group;
      chunk.meshes = meshes;
      chunk.geometries = geometries;
      chunk.collisionTris = collisionTris;
      chunk.collisionTriCount = collisionTriCount;
      chunk.state = 'staged';
      return true;
    } catch {
      if (!isStale() && chunk.fetchGen === myGen) {
        chunk.state = 'unloaded';
        chunk.retryAfterMs = performance.now() + 2500;
      }
      return false;
    } finally {
      activeFetches = Math.max(0, activeFetches - 1);
    }
  };

  const loadReadyPromise = (async () => {
    try {
      loadProgress01 = 0.03;
      loadStatus = 'Initializing Meshopt decoder…';
      await MeshoptDecoder.ready;
      if (isStale()) return;

      if (!cachedManifest) {
        loadProgress01 = 0.08;
        loadStatus = 'Fetching City map manifest…';
        const res = await fetch(CITY_MANIFEST_URL, { cache: 'default' });
        if (!res.ok) throw new Error(`Failed to fetch City manifest (HTTP ${res.status})`);
        cachedManifest = (await res.json()) as CityManifest;
      }
      if (isStale()) return;

      const manifest = cachedManifest;
      const desiredAniso = isSoftwareGlFlag ? 1 : isLowEnd ? 2 : 4;
      if (!cachedResources || cachedResources.manifest !== manifest) {
        if (cachedResources) disposeResourceCache(cachedResources);
        const glbLoader = createSafeGlbLoader(2);
        glbLoader.setMeshoptDecoder(MeshoptDecoder);
        const textureLoader = new THREE.TextureLoader();
        const polyHaven = createCityPolyHavenTextureSet(textureLoader, desiredAniso, isLowEnd);
        cachedResources = {
          manifest,
          textures: new Map(),
          texturePromises: new Map(),
          materials: new Map(),
          roadMaterials: [],
          textureLoader,
          glbLoader,
          anisotropy: desiredAniso,
          isLowEnd,
          polyHaven,
        };
      } else {
        cachedResources.anisotropy = desiredAniso;
        cachedResources.polyHaven.setAnisotropy(desiredAniso);
      }
      resources = cachedResources;

      const chunkSize = (manifest.chunkSize || 160) * CITY_WORLD_SCALE;
      const chunkByGrid = new Map<string, number>();

      chunks = manifest.chunks.map((meta, index) => {
        const minX = meta.min[0] * CITY_WORLD_SCALE;
        const minY = meta.min[1] * CITY_WORLD_SCALE;
        const minZ = meta.min[2] * CITY_WORLD_SCALE;
        const maxX = meta.max[0] * CITY_WORLD_SCALE;
        const maxY = meta.max[1] * CITY_WORLD_SCALE;
        const maxZ = meta.max[2] * CITY_WORLD_SCALE;
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5;
        chunkByGrid.set(`${meta.gx}_${meta.gz}`, index);
        return {
          index,
          meta,
          state: 'unloaded',
          minX,
          minY,
          minZ,
          maxX,
          maxY,
          maxZ,
          centerX: cx,
          centerY: cy,
          centerZ: cz,
          radius,
          lastRejectPlane: -1,
          distToEdge: Infinity,
          group: null,
          meshes: [],
          geometries: [],
          collisionTris: null,
          collisionTriCount: 0,
          inCollisionSet: false,
          retryAfterMs: 0,
          fetchGen: 0,
        };
      });

      // Bind each building occluder to its owning grid chunk so unloaded buildings never occlude
      occluders = manifest.occluders.map((o) => {
        const oMinX = o[0] * CITY_WORLD_SCALE;
        const oMinY = o[1] * CITY_WORLD_SCALE;
        const oMinZ = o[2] * CITY_WORLD_SCALE;
        const oMaxX = o[3] * CITY_WORLD_SCALE;
        const oMaxY = o[4] * CITY_WORLD_SCALE;
        const oMaxZ = o[5] * CITY_WORLD_SCALE;
        const cx = (oMinX + oMaxX) * 0.5;
        const cz = (oMinZ + oMaxZ) * 0.5;
        const gx = Math.floor(cx / chunkSize);
        const gz = Math.floor(cz / chunkSize);
        const ownerIdx = chunkByGrid.get(`${gx}_${gz}`) ?? -1;
        return {
          minX: oMinX,
          minY: oMinY,
          minZ: oMinZ,
          maxX: oMaxX,
          maxY: oMaxY,
          maxZ: oMaxZ,
          ownerChunkIndex: ownerIdx,
          lastRejectPlane: -1,
          distToEdge: Infinity,
        };
      });

      // Select initial spawn ring + forward avenue sightline behind the loading screen
      const spawnX = (manifest.spawn[0] ?? 0) * CITY_WORLD_SCALE;
      const spawnZ = (manifest.spawn[2] ?? 0) * CITY_WORLD_SCALE;
      const initialRadius = Math.round((isLowEnd || isSoftwareGlFlag ? 115 : 175) * CITY_WORLD_SCALE);
      const forwardExtent = Math.round((isLowEnd || isSoftwareGlFlag ? 210 : 320) * CITY_WORLD_SCALE);
      const forwardHalfWidth = Math.round(130 * CITY_WORLD_SCALE);
      const backMargin = 40 * CITY_WORLD_SCALE;
      const initialChunks: CityChunkRuntime[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const d = distanceToAabbXZ(spawnX, spawnZ, c.minX, c.minZ, c.maxX, c.maxZ);
        const inForwardCorridor =
          c.maxX >= spawnX - forwardHalfWidth &&
          c.minX <= spawnX + forwardHalfWidth &&
          c.minZ <= spawnZ + backMargin &&
          c.maxZ >= spawnZ - forwardExtent;
        if (d <= initialRadius || inForwardCorridor) {
          c.distToEdge = d;
          initialChunks.push(c);
        }
      }
      initialChunks.sort((a, b) => a.distToEdge - b.distToEdge);

      const totalInitialBytes = Math.max(
        1,
        initialChunks.reduce((sum, c) => sum + c.meta.bytes, 0)
      );
      let loadedBytes = 0;
      let loadedCount = 0;
      const initialTexPromises: Promise<void>[] = [];

      loadProgress01 = 0.14;
      loadStatus = `Streaming spawn district (${initialChunks.length} chunks)…`;

      let cursor = 0;
      const worker = async () => {
        while (!isStale()) {
          const idx = cursor++;
          if (idx >= initialChunks.length) return;
          const chunk = initialChunks[idx];
          const ok = await fetchAndStageChunk(chunk, initialTexPromises);
          if (isStale()) return;
          if (ok) {
            mountChunkNow(chunk);
          }
          loadedBytes += chunk.meta.bytes;
          loadedCount += 1;
          loadProgress01 = 0.14 + (loadedBytes / totalInitialBytes) * 0.68;
          loadStatus = `Streaming spawn district (${loadedCount} / ${initialChunks.length} chunks)…`;
        }
      };

      const workers: Promise<void>[] = [];
      const concurrency = Math.min(INITIAL_FETCH_CONCURRENCY, initialChunks.length);
      for (let w = 0; w < concurrency; w++) workers.push(worker());
      await Promise.all(workers);
      if (isStale()) return;

      loadProgress01 = 0.86;
      loadStatus = 'Indexing road & building collisions…';
      rebuildCollisionIndex();
      if (collisionIndex) {
        const hit = queryLcg3GroundHeight(collisionIndex, CITY_SPAWN_X, spawnZ, 0, 3.0);
        spawnY = hit.found ? hit.y + 0.02 : 0.02;
      }

      if (resources) {
        initialTexPromises.push(resources.polyHaven.waitForCore());
      }
      if (initialTexPromises.length > 0) {
        loadProgress01 = 0.92;
        loadStatus = 'Decoding city 1K PBR textures…';
        await Promise.race([
          Promise.all(initialTexPromises),
          new Promise<void>((r) => setTimeout(r, INITIAL_TEXTURE_WAIT_TIMEOUT_MS)),
        ]);
      }
      if (isStale()) return;

      tempPad.visible = false;
      if (resources) {
        resources.polyHaven.wetRoadUniform.value = lastWetRoad01;
        for (let i = 0; i < resources.roadMaterials.length; i++) {
          const rm = resources.roadMaterials[i];
          const baseR = typeof rm.userData.baseRoughness === 'number' ? rm.userData.baseRoughness : 0.84;
          const wetR = typeof rm.userData.wetRoughness === 'number' ? rm.userData.wetRoughness : 0.26;
          rm.roughness = THREE.MathUtils.lerp(baseR, wetR, lastWetRoad01);
        }
      }
      ready = true;
      loadProgress01 = 1;
      loadStatus = 'Ready';
      lastCamX = NaN;
    } catch (err) {
      if (!isStale()) {
        loadStatus = err instanceof Error ? err.message : 'Failed to load City map';
      }
      throw err instanceof Error ? err : new Error(String(err));
    }
  })();

  const setRenderOptions = (
    opts: Partial<Lcg3RenderOptions> & { isSoftwareGl?: boolean }
  ) => {
    let radiiDirty = false;
    if (opts.isSoftwareGl !== undefined) {
      isSoftwareGlFlag = Boolean(opts.isSoftwareGl);
      radiiDirty = true;
    }
    if (opts.occlusionCulling !== undefined) {
      occlusionCullingEnabled = Boolean(opts.occlusionCulling);
    }
    if (opts.renderDistance !== undefined) {
      rawRenderDistance = opts.renderDistance;
      radiiDirty = true;
    }
    if (opts.shadowsEnabled !== undefined) {
      hardShadowsEnabled = Boolean(opts.shadowsEnabled);
      tempPad.receiveShadow = hardShadowsEnabled;
      underCityPlane.receiveShadow = hardShadowsEnabled;
    }
    if (opts.shadowDistance !== undefined) {
      shadowCastDistance = Math.max(24, Math.min(120, opts.shadowDistance));
    }
    if (radiiDirty) {
      const low = isLowEnd || isSoftwareGlFlag;
      radii = computeCityStreamingRadii(
        computeCityEffectiveRenderDistance(rawRenderDistance, low),
        low
      );
    }
    lastCamX = NaN;
  };

  const getGroundHeightAt = (x: number, z: number, referenceY = 0): number => {
    if (!collisionIndex) return spawnY;
    const hit = queryLcg3GroundHeight(collisionIndex, x, z, referenceY, 1.1);
    return hit.found ? hit.y + 0.02 : referenceY + 0.02;
  };

  const getCollisionIndex = (): Lcg3CollisionIndex | null => collisionIndex;

  const syncCameraOcclusion = (
    camera: THREE.Camera,
    _frameDtSec?: number,
    isSoftwareGl?: boolean
  ) => {
    if (!ready || !resources || disposed) return;
    if (isSoftwareGl !== undefined && isSoftwareGl !== isSoftwareGlFlag) {
      isSoftwareGlFlag = isSoftwareGl;
      const low = isLowEnd || isSoftwareGlFlag;
      radii = computeCityStreamingRadii(
        computeCityEffectiveRenderDistance(rawRenderDistance, low),
        low
      );
      lastCamX = NaN;
    }

    camera.updateMatrixWorld();
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    camera.getWorldDirection(_camForward);
    const fwdX = _camForward.x;
    const fwdY = _camForward.y;
    const fwdZ = _camForward.z;

    const cameraMoved =
      !Number.isFinite(lastCamX) ||
      Math.hypot(camX - lastCamX, camY - lastCamY, camZ - lastCamZ) > 0.08 ||
      fwdX * lastFwdX + fwdY * lastFwdY + fwdZ * lastFwdZ < 0.99998 ||
      lastMountedSetVersion !== mountedSetVersion;

    streamTickCounter += 1;
    const hasPendingStreamWork =
      streamStats.staged > 0 || activeFetches > 0 || (streamTickCounter & 31) === 0;

    if (!cameraMoved && !hasPendingStreamWork && !collisionDirty) {
      return;
    }

    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const m = _projScreenMatrix.elements;
    extractFrustumPlanes(m, _frustumPlanes, 0);
    extractFrustumPlanes(m, _guardFrustumPlanes, SCREEN_GUARD_MARGIN_M);

    const rd = radii.renderDistance;
    const detailDist = radii.detailDistance;

    // 1. Hierarchical frustum cull on mounted chunks
    visibleMountedChunks.length = 0;
    let culledMeshes = 0;

    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      c.distToEdge = distanceToAabbXZ(camX, camZ, c.minX, c.minZ, c.maxX, c.maxZ);
      if (c.state !== 'mounted' || !c.group) continue;

      if (!c.inCollisionSet && c.distToEdge <= COLLISION_INCLUDE_RADIUS_M) {
        c.inCollisionSet = true;
        collisionDirty = true;
      } else if (c.inCollisionSet && c.distToEdge > COLLISION_EXCLUDE_RADIUS_M) {
        c.inCollisionSet = false;
        collisionDirty = true;
      }

      if (c.distToEdge > rd) {
        c.group.visible = false;
        culledMeshes += c.meshes.length;
        continue;
      }

      if (!testSphereFrustum(_frustumPlanes, c.centerX, c.centerY, c.centerZ, c.radius)) {
        c.group.visible = false;
        culledMeshes += c.meshes.length;
        continue;
      }

      const reject = testAabbFrustumCoherent(
        _frustumPlanes,
        c.minX,
        c.minY,
        c.minZ,
        c.maxX,
        c.maxY,
        c.maxZ,
        c.lastRejectPlane
      );
      c.lastRejectPlane = reject;
      if (reject >= 0) {
        c.group.visible = false;
        culledMeshes += c.meshes.length;
        continue;
      }

      visibleMountedChunks.push(c);
    }

    // Sort visible chunks front-to-back for early-Z & clean culling
    visibleMountedChunks.sort((a, b) => a.distToEdge - b.distToEdge);

    // 2. Conservative 2D Software Hi-Z Depth Pyramid from mounted solid building occluders
    clearHiZBuffer(hiZ);
    if (occlusionCullingEnabled) {
      candidateOccluders.length = 0;
      for (let i = 0; i < occluders.length; i++) {
        const occ = occluders[i];
        if (occ.ownerChunkIndex >= 0 && chunks[occ.ownerChunkIndex].state !== 'mounted') {
          continue;
        }
        const d = distanceToAabbXZ(camX, camZ, occ.minX, occ.minZ, occ.maxX, occ.maxZ);
        if (d > rd) continue;
        const reject = testAabbFrustumCoherent(
          _frustumPlanes,
          occ.minX,
          occ.minY,
          occ.minZ,
          occ.maxX,
          occ.maxY,
          occ.maxZ,
          occ.lastRejectPlane
        );
        occ.lastRejectPlane = reject;
        if (reject >= 0) continue;
        occ.distToEdge = d;
        candidateOccluders.push(occ);
      }
      candidateOccluders.sort((a, b) => a.distToEdge - b.distToEdge);
      const maxOccluders = isLowEnd || isSoftwareGlFlag ? 40 : 64;
      const limit = Math.min(maxOccluders, candidateOccluders.length);
      for (let i = 0; i < limit; i++) {
        const occ = candidateOccluders[i];
        rasterizeOccluderBoxHiZ(
          hiZ,
          m,
          camX,
          camY,
          camZ,
          occ.minX,
          occ.minY,
          occ.minZ,
          occ.maxX,
          occ.maxY,
          occ.maxZ
        );
      }
      buildHiZMipPyramid(hiZ);
    }

    // 3. Per-chunk & per-mesh frustum + Hi-Z occlusion + detail distance cull
    let visibleMeshes = 0;
    const useHiZ = occlusionCullingEnabled && hiZ.hasOccluders;

    for (let i = 0; i < visibleMountedChunks.length; i++) {
      const c = visibleMountedChunks[i];
      const group = c.group!;
      const camInsideChunk =
        camX >= c.minX - 6 &&
        camX <= c.maxX + 6 &&
        camY >= c.minY - 6 &&
        camY <= c.maxY + 6 &&
        camZ >= c.minZ - 6 &&
        camZ <= c.maxZ + 6;

      if (
        useHiZ &&
        !camInsideChunk &&
        c.distToEdge > 18 &&
        isAabbOccludedHiZ(hiZ, m, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ)
      ) {
        group.visible = false;
        culledMeshes += c.meshes.length;
        continue;
      }

      group.visible = true;
      const meshes = c.meshes;
      for (let j = 0; j < meshes.length; j++) {
        const me = meshes[j];
        const mDist = distanceToAabbXZ(camX, camZ, me.minX, me.minZ, me.maxX, me.maxZ);
        const maxDist = me.layer === 'd' ? detailDist : rd;
        if (mDist > maxDist) {
          me.mesh.visible = false;
          me.mesh.castShadow = false;
          culledMeshes += 1;
          continue;
        }

        const reject = testAabbFrustumCoherent(
          _frustumPlanes,
          me.minX,
          me.minY,
          me.minZ,
          me.maxX,
          me.maxY,
          me.maxZ,
          me.lastRejectPlane
        );
        me.lastRejectPlane = reject;
        if (reject >= 0) {
          me.mesh.visible = false;
          me.mesh.castShadow = false;
          culledMeshes += 1;
          continue;
        }

        if (useHiZ && mDist > 16) {
          const camInsideMesh =
            camX >= me.minX - 4 &&
            camX <= me.maxX + 4 &&
            camY >= me.minY - 4 &&
            camY <= me.maxY + 4 &&
            camZ >= me.minZ - 4 &&
            camZ <= me.maxZ + 4;
          if (
            !camInsideMesh &&
            isAabbOccludedHiZ(hiZ, m, me.minX, me.minY, me.minZ, me.maxX, me.maxY, me.maxZ)
          ) {
            me.mesh.visible = false;
            me.mesh.castShadow = false;
            culledMeshes += 1;
            continue;
          }
        }

        me.mesh.visible = true;
        me.mesh.castShadow = hardShadowsEnabled && me.canCastShadow && mDist <= shadowCastDistance;
        visibleMeshes += 1;
      }
    }

    // 4. Off-screen-only chunk streaming (fetch/mount/evict only when not in front of screen)
    const nowMs = performance.now();
    fetchQueue.length = 0;
    mountQueue.length = 0;
    let mountedCount = 0;
    let stagedCount = 0;
    let fetchingCount = 0;
    let unloadedCount = 0;

    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (c.state === 'unloaded' && c.distToEdge > radii.loadRadius) {
        unloadedCount += 1;
        continue;
      }

      const inScreenCone = isAabbInScreenCone(
        _guardFrustumPlanes,
        c.minX,
        c.minY,
        c.minZ,
        c.maxX,
        c.maxY,
        c.maxZ
      );
      const occluded =
        inScreenCone &&
        useHiZ &&
        c.distToEdge > 24 &&
        isAabbOccludedHiZ(hiZ, m, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
      const inFrontOfScreen = inScreenCone && !occluded;

      const action = classifyChunkLoadAction({
        state: c.state,
        distToEdge: c.distToEdge,
        inFrontOfScreen,
        loadRadius: radii.loadRadius,
        unloadRadius: radii.unloadRadius,
        emergencyRadius: radii.emergencyRadius,
      });

      if (action === 'fetch') {
        if (nowMs >= c.retryAfterMs) {
          fetchQueue.push(c);
        }
      } else if (action === 'mount') {
        mountQueue.push(c);
      } else if (action === 'evict') {
        evictChunkNow(c);
      }

      if (c.state === 'mounted') mountedCount += 1;
      else if (c.state === 'staged') stagedCount += 1;
      else if (c.state === 'fetching') fetchingCount += 1;
      else unloadedCount += 1;
    }

    if (mountQueue.length > 0) {
      mountQueue.sort((a, b) => a.distToEdge - b.distToEdge);
      const mountLimit = Math.min(MAX_MOUNTS_PER_FRAME, mountQueue.length);
      for (let i = 0; i < mountLimit; i++) {
        mountChunkNow(mountQueue[i]);
        mountedCount += 1;
        stagedCount = Math.max(0, stagedCount - 1);
      }
      // Force one follow-up visibility pass so the newly mounted chunk's meshes update promptly
      lastCamX = NaN;
    }

    const maxStreamConcurrency = isLowEnd || isSoftwareGlFlag ? 1 : STREAM_FETCH_CONCURRENCY;
    if (fetchQueue.length > 0 && activeFetches < maxStreamConcurrency) {
      fetchQueue.sort((a, b) => a.distToEdge - b.distToEdge);
      const isEmergency = fetchQueue[0].distToEdge <= radii.emergencyRadius;
      if (isEmergency || nowMs - lastStreamFetchMs >= STREAM_FETCH_COOLDOWN_MS) {
        void fetchAndStageChunk(fetchQueue[0]);
        lastStreamFetchMs = nowMs;
        fetchingCount += 1;
        unloadedCount = Math.max(0, unloadedCount - 1);
      }
    }

    if (collisionDirty) {
      rebuildCollisionIndex();
    }

    lodStats.lod0 = visibleMeshes;
    lodStats.lod1 = 0;
    lodStats.lod2 = 0;
    lodStats.culled = culledMeshes;
    lodStats.total = totalMountedMeshes;

    streamStats.mounted = mountedCount;
    streamStats.staged = stagedCount;
    streamStats.fetching = fetchingCount;
    streamStats.unloaded = unloadedCount;
    streamStats.visibleMeshes = visibleMeshes;
    streamStats.culledMeshes = culledMeshes;
    streamStats.occludersRasterized = hiZ.rasterizedCount;

    if (mountQueue.length === 0) {
      lastCamX = camX;
      lastCamY = camY;
      lastCamZ = camZ;
      lastFwdX = fwdX;
      lastFwdY = fwdY;
      lastFwdZ = fwdZ;
      lastMountedSetVersion = mountedSetVersion;
    }
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    lastWetRoad01 = THREE.MathUtils.clamp(env.wetRoad01 ?? 0, 0, 1);
    underCityMat.roughness = THREE.MathUtils.lerp(0.92, 0.45, lastWetRoad01);
    if (resources) {
      resources.polyHaven.wetRoadUniform.value = lastWetRoad01;
      for (let i = 0; i < resources.roadMaterials.length; i++) {
        const rm = resources.roadMaterials[i];
        const baseR = typeof rm.userData.baseRoughness === 'number' ? rm.userData.baseRoughness : 0.84;
        const wetR = typeof rm.userData.wetRoughness === 'number' ? rm.userData.wetRoughness : 0.26;
        rm.roughness = THREE.MathUtils.lerp(baseR, wetR, lastWetRoad01);
      }
    }
  };

  const updateAroundPlayer = (
    _playerZ: number,
    _dt: number,
    _isPlaying: boolean,
    _focusX = 0,
    _focusZ = 0
  ) => {
    // Driven by syncCameraOcclusion(camera)
  };

  const resetWorld = (startZ: number, startX = 0) => {
    lastCamX = NaN;
    if (!ready) return;
    // Immediately re-stage any evicted chunk directly under the respawn point
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const d = distanceToAabbXZ(startX, startZ, c.minX, c.minZ, c.maxX, c.maxZ);
      if (d <= radii.emergencyRadius) {
        if (c.state === 'staged') {
          mountChunkNow(c);
        } else if (c.state === 'unloaded' && activeFetches < INITIAL_FETCH_CONCURRENCY) {
          void fetchAndStageChunk(c);
        }
      }
    }
    if (collisionDirty) {
      rebuildCollisionIndex();
    }
  };

  const dispose = () => {
    disposed = true;
    for (let i = 0; i < chunks.length; i++) {
      disposeChunkPayload(chunks[i]);
    }
    chunks.length = 0;
    occluders.length = 0;
    collisionIndex = null;
    tempPadGeo.dispose();
    tempPadMat.dispose();
    underCityGeo.dispose();
    underCityMat.dispose();
    root.clear();
  };

  return {
    root,
    getLodStats: () => lodStats,
    getStreamStats: () => streamStats,
    getGroundHeightAt,
    getCollisionIndex,
    isReady: () => ready,
    hasPendingStreamingReveals: () => false,
    getLoadProgress: () => ({
      ready,
      progress01: ready ? 1 : loadProgress01,
      status: ready ? 'Ready' : loadStatus,
    }),
    waitUntilReady: () => loadReadyPromise,
    setRenderOptions,
    syncCameraOcclusion,
    setEnvironment,
    updateAroundPlayer,
    resetWorld,
    dispose,
  };
}
