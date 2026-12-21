import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SwissAlpsFoliageKind } from './swissAlpsMath';

export interface NormalizedFoliagePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface SwissAlpsFoliageAssetSet {
  /** Maps kind -> LOD tier array (0..3) strictly sourced from the MediaFire Foliage_Assets GLBs */
  variants: Record<SwissAlpsFoliageKind, NormalizedFoliagePart[][]>;
  shadowDiscGeo: THREE.BufferGeometry;
  shadowDiscMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

let cachedPromise: Promise<SwissAlpsFoliageAssetSet> | null = null;
const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function normalizeNodeKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isLowEndFoliageDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const isTouch = navigator.maxTouchPoints > 0;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  return (
    isTouch ||
    (typeof devMem === 'number' && devMem <= 4) ||
    (typeof cores === 'number' && cores <= 4)
  );
}

function getMaxFoliageTextureDim(): number {
  return isLowEndFoliageDevice() ? 192 : 512;
}

function createSoftShadowDiscTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.06,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0.0, 'rgba(8, 14, 24, 0.58)');
    grad.addColorStop(0.45, 'rgba(10, 18, 30, 0.34)');
    grad.addColorStop(0.78, 'rgba(14, 22, 36, 0.10)');
    grad.addColorStop(1.0, 'rgba(14, 22, 36, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function downscaleTexture(
  srcTex: THREE.Texture,
  maxDim: number,
  downscaledCache: Map<string, THREE.Texture>
): THREE.Texture {
  const cacheKey = `${srcTex.uuid}:${maxDim}`;
  const cached = downscaledCache.get(cacheKey);
  if (cached) return cached;

  const img = srcTex.image as
    | { width?: number; height?: number; close?: () => void }
    | undefined;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;

  if (!img || w <= 0 || h <= 0 || (w <= maxDim && h <= maxDim) || typeof document === 'undefined') {
    downscaledCache.set(cacheKey, srcTex);
    return srcTex;
  }

  const scale = maxDim / Math.max(w, h);
  const targetW = Math.max(4, Math.round(w * scale));
  const targetH = Math.max(4, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    downscaledCache.set(cacheKey, srcTex);
    return srcTex;
  }

  ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH);
  const resized = new THREE.CanvasTexture(canvas);
  resized.colorSpace = srcTex.colorSpace;
  resized.wrapS = srcTex.wrapS;
  resized.wrapT = srcTex.wrapT;
  resized.repeat.copy(srcTex.repeat);
  resized.offset.copy(srcTex.offset);
  resized.flipY = srcTex.flipY;
  resized.magFilter = srcTex.magFilter;
  resized.minFilter = THREE.LinearMipmapLinearFilter;
  resized.needsUpdate = true;

  downscaledCache.set(cacheKey, resized);
  return resized;
}

function tuneFoliageMaterial(
  src: THREE.Material,
  tunedCache: Map<string, THREE.Material>,
  downscaledTextures: Map<string, THREE.Texture>,
  maxTexDim: number,
  stripNormals = false
): THREE.Material {
  const existing = tunedCache.get(src.uuid);
  if (existing) return existing;

  const mat = src.clone();
  const isBillboard = /billboard|atlas/i.test(src.name);
  const texDim = isBillboard || stripNormals ? Math.min(256, maxTexDim) : maxTexDim;

  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    mat.roughness = Math.max(0.76, mat.roughness);
    mat.metalness = Math.min(0.04, mat.metalness);
    mat.envMapIntensity = 0.78;

    if (mat.map) {
      mat.map = downscaleTexture(mat.map, texDim, downscaledTextures);
    }
    if (mat.alphaMap) {
      mat.alphaMap = downscaleTexture(mat.alphaMap, texDim, downscaledTextures);
    }

    // Drop heavy secondary PBR maps on distant cards and foliage to stay lightweight in VRAM
    mat.roughnessMap = null;
    mat.metalnessMap = null;
    mat.aoMap = null;
    if (isBillboard || stripNormals) {
      mat.normalMap = null;
    } else if (mat.normalMap) {
      mat.normalMap = downscaleTexture(mat.normalMap, Math.min(256, texDim), downscaledTextures);
    }

    if (mat.map || mat.alphaMap) {
      mat.alphaTest = Math.max(0.38, mat.alphaTest || 0);
      mat.transparent = false;
      mat.side = THREE.DoubleSide;
      mat.color.setHex(0xffffff);
    }
    mat.needsUpdate = true;
  }

  tunedCache.set(src.uuid, mat);
  return mat;
}

/**
 * Spatial grid vertex-clustering decimator for continuous bark/branch meshes.
 * Cuts ~6k–8k vertex trunks down cleanly in <2ms without collapsing UV seams badly.
 */
function decimateTrunkGeometry(
  srcGeo: THREE.BufferGeometry,
  cellSize: number
): THREE.BufferGeometry {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr || posAttr.count < 180) return srcGeo;

  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const indexAttr = srcGeo.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount <= 0) return srcGeo;

  const cellMap = new Map<string, number>();
  const sumPos: number[] = [];
  const sumNorm: number[] = [];
  const sumUv: number[] = [];
  const counts: number[] = [];
  const vertToCell = new Int32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const gx = Math.round(x / cellSize);
    const gy = Math.round(y / cellSize);
    const gz = Math.round(z / cellSize);
    const key = `${gx},${gy},${gz}`;
    let cid = cellMap.get(key);
    if (cid === undefined) {
      cid = counts.length;
      cellMap.set(key, cid);
      sumPos.push(0, 0, 0);
      sumNorm.push(0, 0, 0);
      sumUv.push(0, 0);
      counts.push(0);
    }
    vertToCell[i] = cid;
    sumPos[cid * 3 + 0] += x;
    sumPos[cid * 3 + 1] += y;
    sumPos[cid * 3 + 2] += z;
    if (normAttr) {
      sumNorm[cid * 3 + 0] += normAttr.getX(i);
      sumNorm[cid * 3 + 1] += normAttr.getY(i);
      sumNorm[cid * 3 + 2] += normAttr.getZ(i);
    }
    if (uvAttr) {
      sumUv[cid * 2 + 0] += uvAttr.getX(i);
      sumUv[cid * 2 + 1] += uvAttr.getY(i);
    }
    counts[cid] += 1;
  }

  const outIndices: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const ia = indexAttr ? indexAttr.getX(t * 3 + 0) : t * 3 + 0;
    const ib = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const ic = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const ca = vertToCell[ia];
    const cb = vertToCell[ib];
    const cc = vertToCell[ic];
    if (ca === cb || cb === cc || ca === cc) continue;
    outIndices.push(ca, cb, cc);
  }

  if (outIndices.length < 12) return srcGeo;

  const uniqueVerts = counts.length;
  const outPos = new Float32Array(uniqueVerts * 3);
  const outNorm = normAttr ? new Float32Array(uniqueVerts * 3) : null;
  const outUv = uvAttr ? new Float32Array(uniqueVerts * 2) : null;

  for (let cid = 0; cid < uniqueVerts; cid++) {
    const inv = 1 / counts[cid];
    outPos[cid * 3 + 0] = sumPos[cid * 3 + 0] * inv;
    outPos[cid * 3 + 1] = sumPos[cid * 3 + 1] * inv;
    outPos[cid * 3 + 2] = sumPos[cid * 3 + 2] * inv;
    if (outNorm) {
      const nx = sumNorm[cid * 3 + 0];
      const ny = sumNorm[cid * 3 + 1];
      const nz = sumNorm[cid * 3 + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      outNorm[cid * 3 + 0] = nx / len;
      outNorm[cid * 3 + 1] = ny / len;
      outNorm[cid * 3 + 2] = nz / len;
    }
    if (outUv) {
      outUv[cid * 2 + 0] = sumUv[cid * 2 + 0] * inv;
      outUv[cid * 2 + 1] = sumUv[cid * 2 + 1] * inv;
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outUv) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  out.setIndex(outIndices);
  if (!outNorm) out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Strided leaf-card decimator with centroid-preserving slight expansion so stylized canopies
 * stay dense and lush at 1/4th to 1/12th of the original vertex count.
 */
function decimateLeafCardsGeometry(
  srcGeo: THREE.BufferGeometry,
  stride: number,
  expand: number
): THREE.BufferGeometry {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return srcGeo;
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const indexAttr = srcGeo.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount <= 24 || stride <= 1) return srcGeo;

  const keptTris: number[] = [];
  for (let t = 0; t < triCount; t += stride) {
    keptTris.push(t);
  }

  const outPos = new Float32Array(keptTris.length * 9);
  const outNorm = normAttr ? new Float32Array(keptTris.length * 9) : null;
  const outUv = uvAttr ? new Float32Array(keptTris.length * 6) : null;

  for (let k = 0; k < keptTris.length; k++) {
    const t = keptTris[k];
    const i0 = indexAttr ? indexAttr.getX(t * 3 + 0) : t * 3 + 0;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = posAttr.getX(i0);
    const y0 = posAttr.getY(i0);
    const z0 = posAttr.getZ(i0);
    const x1 = posAttr.getX(i1);
    const y1 = posAttr.getY(i1);
    const z1 = posAttr.getZ(i1);
    const x2 = posAttr.getX(i2);
    const y2 = posAttr.getY(i2);
    const z2 = posAttr.getZ(i2);

    const cx = (x0 + x1 + x2) / 3;
    const cy = (y0 + y1 + y2) / 3;
    const cz = (z0 + z1 + z2) / 3;

    const vBase = k * 9;
    outPos[vBase + 0] = cx + (x0 - cx) * expand;
    outPos[vBase + 1] = cy + (y0 - cy) * expand;
    outPos[vBase + 2] = cz + (z0 - cz) * expand;
    outPos[vBase + 3] = cx + (x1 - cx) * expand;
    outPos[vBase + 4] = cy + (y1 - cy) * expand;
    outPos[vBase + 5] = cz + (z1 - cz) * expand;
    outPos[vBase + 6] = cx + (x2 - cx) * expand;
    outPos[vBase + 7] = cy + (y2 - cy) * expand;
    outPos[vBase + 8] = cz + (z2 - cz) * expand;

    if (outNorm && normAttr) {
      outNorm[vBase + 0] = normAttr.getX(i0);
      outNorm[vBase + 1] = normAttr.getY(i0);
      outNorm[vBase + 2] = normAttr.getZ(i0);
      outNorm[vBase + 3] = normAttr.getX(i1);
      outNorm[vBase + 4] = normAttr.getY(i1);
      outNorm[vBase + 5] = normAttr.getZ(i1);
      outNorm[vBase + 6] = normAttr.getX(i2);
      outNorm[vBase + 7] = normAttr.getY(i2);
      outNorm[vBase + 8] = normAttr.getZ(i2);
    }

    if (outUv && uvAttr) {
      const uBase = k * 6;
      outUv[uBase + 0] = uvAttr.getX(i0);
      outUv[uBase + 1] = uvAttr.getY(i0);
      outUv[uBase + 2] = uvAttr.getX(i1);
      outUv[uBase + 3] = uvAttr.getY(i1);
      outUv[uBase + 4] = uvAttr.getX(i2);
      outUv[uBase + 5] = uvAttr.getY(i2);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outUv) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (!outNorm) out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Extracts all child Mesh geometries under `targetNode` in Three.js world Y-up space,
 * removing horizontal/vertical offset and scaling to `targetHeightMeters` resting flush at y = 0.
 */
function extractNormalizedParts(
  sceneRoot: THREE.Object3D,
  targetNode: THREE.Object3D,
  targetHeightMeters: number,
  tunedCache: Map<string, THREE.Material>,
  downscaledTextures: Map<string, THREE.Texture>,
  maxTexDim: number,
  fallbackMat: THREE.Material,
  stripNormals = false
): NormalizedFoliagePart[] {
  sceneRoot.updateWorldMatrix(true, true);
  const rawParts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  const box = new THREE.Box3();

  targetNode.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    const g = child.geometry.clone();
    g.applyMatrix4(child.matrixWorld);
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);

    const rawMat = Array.isArray(child.material) ? child.material[0] : child.material;
    const tunedMat = rawMat
      ? tuneFoliageMaterial(rawMat, tunedCache, downscaledTextures, maxTexDim, stripNormals)
      : fallbackMat;
    rawParts.push({ geo: g, mat: tunedMat });
  });

  if (rawParts.length === 0 || box.isEmpty()) return [];

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const curHeight = Math.max(0.001, size.y);
  const scale = targetHeightMeters / curHeight;
  const normMatrix = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

  return rawParts.map(({ geo, mat }) => {
    geo.applyMatrix4(normMatrix);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return { geometry: geo, material: mat };
  });
}

function buildDecimatedStylizedLods(
  baseParts: NormalizedFoliagePart[],
  distantFallback: NormalizedFoliagePart[] | null,
  isBush = false
): NormalizedFoliagePart[][] {
  const simplifyParts = (leafStride: number, leafExpand: number, trunkCell: number): NormalizedFoliagePart[] => {
    const out: NormalizedFoliagePart[] = [];
    for (const part of baseParts) {
      const matName = (part.material.name || '').toLowerCase();
      const isLeaves = matName.includes('leaves') || matName.includes('leaf') || matName.includes('foliage');
      const simplified = isLeaves
        ? decimateLeafCardsGeometry(part.geometry, leafStride, leafExpand)
        : decimateTrunkGeometry(part.geometry, trunkCell);
      out.push({ geometry: simplified, material: part.material });
    }
    return out;
  };

  const lod0 = simplifyParts(3, 1.32, isBush ? 0.035 : 0.08);
  const lod1 = simplifyParts(6, 1.65, isBush ? 0.075 : 0.16);
  const lod2 = simplifyParts(12, 2.05, isBush ? 0.14 : 0.28);
  const lod3 = distantFallback ?? lod2;

  // Dispose the unsimplified full-resolution clone buffers now that LOD0..LOD2 own decimated buffers
  for (const p of baseParts) {
    if (!lod0.some((q) => q.geometry === p.geometry)) {
      p.geometry.dispose();
    }
  }

  return [lod0, lod1, lod2, lod3];
}

function disposeUnusedGlbResources(
  sceneRoot: THREE.Object3D,
  tunedCache: Map<string, THREE.Material>
): void {
  const retainedTextures = new Set<THREE.Texture>();
  for (const mat of tunedCache.values()) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) retainedTextures.add(std.map);
    if (std.alphaMap) retainedTextures.add(std.alphaMap);
    if (std.normalMap) retainedTextures.add(std.normalMap);
  }

  const origGeometries = new Set<THREE.BufferGeometry>();
  const origMaterials = new Set<THREE.Material>();
  const origTextures = new Set<THREE.Texture>();

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) origGeometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      origMaterials.add(m);
      const anyM = m as unknown as Record<string, unknown>;
      for (const val of Object.values(anyM)) {
        if (val instanceof THREE.Texture && !retainedTextures.has(val)) {
          origTextures.add(val);
        }
      }
    }
  });

  for (const g of origGeometries) g.dispose();
  for (const m of origMaterials) m.dispose();
  for (const t of origTextures) {
    const img = t.image as { close?: () => void } | undefined;
    if (img && typeof img.close === 'function') {
      try {
        img.close();
      } catch {
        // Ignore non-closeable image handles
      }
    }
    t.dispose();
  }
}

async function loadGlb(url: string): Promise<THREE.Group | null> {
  await MeshoptDecoder.ready;
  return new Promise((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      () => resolve(null)
    );
  });
}

export async function loadSwissAlpsFoliageAssets(): Promise<SwissAlpsFoliageAssetSet> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x24502e, roughness: 0.86 });
    const tunedMaterialCache = new Map<string, THREE.Material>();
    const downscaledTextures = new Map<string, THREE.Texture>();
    const lowEndDevice = isLowEndFoliageDevice();
    const maxTexDim = getMaxFoliageTextureDim();

    const emptyVariants: Record<SwissAlpsFoliageKind, NormalizedFoliagePart[][]> = {
      'fir-large-1': [[], [], [], []],
      'fir-large-2': [[], [], [], []],
      'fir-large-3': [[], [], [], []],
      'fir-med-1': [[], [], [], []],
      'fir-med-2': [[], [], [], []],
      'fir-small-1': [[], [], [], []],
      'stylized-tree-0': [[], [], [], []],
      'stylized-tree-1': [[], [], [], []],
      'stylized-tree-2': [[], [], [], []],
      'stylized-tree-3': [[], [], [], []],
      'stylized-tree-4': [[], [], [], []],
      'stylized-tree-5': [[], [], [], []],
      'stylized-tree-6': [[], [], [], []],
      'bush-0': [[], [], [], []],
      'bush-1': [[], [], [], []],
      'bush-2': [[], [], [], []],
      'rock-0': [[], [], [], []],
      'rock-1': [[], [], [], []],
      'rock-2': [[], [], [], []],
    };

    // Load the 3 MediaFire Foliage_Assets GLBs SEQUENTIALLY so raw PNG decode &
    // geometry memory never peaks concurrently.
    const firScene = await loadGlb('/models/foliage/realistic-fir-lods.glb');
    if (firScene) {
      firScene.updateWorldMatrix(true, true);
      const firSpecs: Array<{
        kind: SwissAlpsFoliageKind;
        groupKey: string;
        heightM: number;
      }> = [
        { kind: 'fir-large-1', groupKey: 'largetree1', heightM: 14.5 },
        { kind: 'fir-large-2', groupKey: 'largetree2', heightM: 13.8 },
        { kind: 'fir-large-3', groupKey: 'largetree3', heightM: 13.0 },
        { kind: 'fir-med-1', groupKey: 'mediumtree1', heightM: 9.8 },
        { kind: 'fir-med-2', groupKey: 'mediumtree2', heightM: 9.2 },
        { kind: 'fir-small-1', groupKey: 'smalltree1', heightM: 6.4 },
      ];

      const groupByNorm = new Map<string, THREE.Object3D>();
      firScene.traverse((o) => {
        if (o.name) groupByNorm.set(normalizeNodeKey(o.name), o);
      });

      for (const spec of firSpecs) {
        const parentGroup = groupByNorm.get(spec.groupKey);
        if (!parentGroup) continue;

        const lodChildren: THREE.Object3D[] = [];
        parentGroup.traverse((c) => {
          if (c !== parentGroup && c.name) lodChildren.push(c);
        });

        const lodArrays: NormalizedFoliagePart[][] = [];
        for (let lod = 0; lod <= 3; lod++) {
          const targetSuffix = `lod${lod}`;
          const matched = lodChildren.find((c) => normalizeNodeKey(c.name).endsWith(targetSuffix));
          if (matched) {
            const parts = extractNormalizedParts(
              firScene,
              matched,
              spec.heightM,
              tunedMaterialCache,
              downscaledTextures,
              maxTexDim,
              fallbackMat,
              lowEndDevice || lod >= 2
            );
            if (parts.length > 0) {
              lodArrays.push(parts);
              continue;
            }
          }
          if (lodArrays.length > 0) {
            lodArrays.push(lodArrays[lodArrays.length - 1]);
          }
        }
        if (lodArrays.length > 0) {
          emptyVariants[spec.kind] = lodArrays;
        }
      }

      disposeUnusedGlbResources(firScene, tunedMaterialCache);
    }

    // 2. Load MediaFire stylized-nature-pack.glb (7 trees + 3 bushes) and decimate into crisp LOD0..LOD3
    const stylizedScene = await loadGlb('/models/foliage/stylized-nature-pack.glb');
    if (stylizedScene) {
      stylizedScene.updateWorldMatrix(true, true);
      const normMap = new Map<string, THREE.Object3D>();
      stylizedScene.traverse((o) => {
        if (o.name) normMap.set(normalizeNodeKey(o.name), o);
      });

      const firDistantCard = emptyVariants['fir-med-1'][3]?.length
        ? emptyVariants['fir-med-1'][3]
        : null;

      const stylizedTreeNames = [
        'Tree1_2',
        'Tree_5',
        'Tree.001_8',
        'Tree.002_11',
        'Tree.003_14',
        'Tree.006_23',
        'Tree.007_26',
      ];
      stylizedTreeNames.forEach((name, idx) => {
        const node =
          stylizedScene.getObjectByName(name) ??
          normMap.get(normalizeNodeKey(name));
        if (node) {
          const baseParts = extractNormalizedParts(
            stylizedScene,
            node,
            9.2 + (idx % 3) * 1.35,
            tunedMaterialCache,
            downscaledTextures,
            maxTexDim,
            fallbackMat,
            lowEndDevice
          );
          if (baseParts.length > 0) {
            const key = `stylized-tree-${idx}` as SwissAlpsFoliageKind;
            emptyVariants[key] = buildDecimatedStylizedLods(baseParts, firDistantCard);
          }
        }
      });

      const bushNames = ['Tree.004_17', 'Tree.005_20', 'Tree.008_29'];
      bushNames.forEach((name, idx) => {
        const node =
          stylizedScene.getObjectByName(name) ??
          normMap.get(normalizeNodeKey(name));
        if (node) {
          const baseParts = extractNormalizedParts(
            stylizedScene,
            node,
            2.1 + (idx % 2) * 0.45,
            tunedMaterialCache,
            downscaledTextures,
            maxTexDim,
            fallbackMat,
            lowEndDevice
          );
          if (baseParts.length > 0) {
            const key = `bush-${idx}` as SwissAlpsFoliageKind;
            emptyVariants[key] = buildDecimatedStylizedLods(baseParts, null, true);
          }
        }
      });

      disposeUnusedGlbResources(stylizedScene, tunedMaterialCache);
    }

    // 3. Load MediaFire low-poly-forest-pack.glb for alpine rocks (and distant atlas trees if needed)
    const lowPolyScene = await loadGlb('/models/foliage/low-poly-forest-pack.glb');
    if (lowPolyScene) {
      lowPolyScene.updateWorldMatrix(true, true);
      const rockCandidates: THREE.Object3D[] = [];
      lowPolyScene.traverse((o) => {
        if (/^Rocks($|\.)/i.test(o.name) || /^Rocks\d*$/i.test(o.name)) {
          rockCandidates.push(o);
        }
      });
      for (let i = 0; i < 3; i++) {
        const node = rockCandidates[i % Math.max(1, rockCandidates.length)];
        if (node) {
          const parts = extractNormalizedParts(
            lowPolyScene,
            node,
            1.35 + i * 0.35,
            tunedMaterialCache,
            downscaledTextures,
            Math.min(256, maxTexDim),
            fallbackMat,
            true
          );
          if (parts.length > 0) {
            const key = `rock-${i}` as SwissAlpsFoliageKind;
            emptyVariants[key] = [parts, parts, parts, parts];
          }
        }
      }

      disposeUnusedGlbResources(lowPolyScene, tunedMaterialCache);
    }

    const shadowTex = createSoftShadowDiscTexture();
    const shadowDiscGeo = new THREE.PlaneGeometry(2, 2);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    return {
      variants: emptyVariants,
      shadowDiscGeo,
      shadowDiscMat,
      dispose: () => {
        // Warm cached assets persist cleanly across course restarts
      },
    };
  })();

  return cachedPromise;
}
