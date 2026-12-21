import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  createSafeGlbLoader,
  getSafeMaxEmbeddedTextureDim,
  releaseGltfParserCache,
} from './smoothShading';
import {
  createLcg3CollisionIndex,
  Lcg3CollisionIndex,
  queryLcg3GroundHeight,
} from './lcg3CollisionMath';
import {
  buildLcg3OccluderColumns,
  clampLcg3LodDistance,
  clampLcg3RenderDistance,
  createHorizonOcclusionBuffer,
  HorizonOcclusionBuffer,
  isBoxOccludedByHorizon,
  Lcg3OccluderColumn,
  normalizeLcg3LodMode,
  resetHorizonOcclusionBuffer,
  resolveLcg3ChunkLodTier,
  stampOccluderIntoHorizon,
} from './lcg3OcclusionMath';
import { LodFrameStats } from './lodManager';
import type { EnvironmentAtmosphere } from './environmentMath';
import type { Lcg3LodMode, QualityLevel } from './types';

const RENDER_CELL_SIZE = 128;
const SPLIT_THRESHOLD_METERS = 140;
const MIN_SPLIT_TRIS = 64;
const MAX_LOD_PROXIES = 4096;

interface RenderChunkEntry {
  mesh: THREE.Mesh;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  maxSpan: number;
  centerX: number;
  centerZ: number;
  approxRadius: number;
  isGroundDeck: boolean;
  isFoliage: boolean;
  lodColorHex: number;
  lastVisitedStamp: number;
  camDist: number;
  hasRendered: boolean;
}

interface Lcg3CachedAsset {
  cityRoot: THREE.Group;
  entries: RenderChunkEntry[];
  materials: THREE.Material[];
  disposableGeometries: THREE.BufferGeometry[];
  collisionIndex: Lcg3CollisionIndex;
  occluderColumns: Lcg3OccluderColumn[];
  gridOriginX: number;
  gridOriginZ: number;
  gridCols: number;
  gridRows: number;
  gridOffsets: Int32Array;
  gridEntries: Int32Array;
  spawnY: number;
}

interface Lcg3ChunkManifest {
  totalBytes: number;
  partSize: number;
  compression?: 'gzip';
  uncompressedBytes?: number;
  parts: Array<{ path: string; bytes: number }>;
}

const CHUNK_DOWNLOAD_CONCURRENCY = 3;
const CHUNK_MAX_ATTEMPTS = 3;

let cachedAssetPromise: Promise<Lcg3CachedAsset> | null = null;
let cachedAssetReady: Lcg3CachedAsset | null = null;
let cachedLoadProgress01 = 0;
let cachedLoadStatus = 'Connecting to LCG3 world…';
let lcg3LoadGeneration = 0;

function disposeLcg3AssetResources(asset: Lcg3CachedAsset): void {
  asset.cityRoot.parent?.remove(asset.cityRoot);
  for (const geo of asset.disposableGeometries) {
    geo.dispose();
  }
  const seenTex = new Set<THREE.Texture>();
  for (const mat of asset.materials) {
    const anyMat = mat as unknown as Record<string, unknown>;
    const texKeys = [
      'map',
      'alphaMap',
      'aoMap',
      'emissiveMap',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'bumpMap',
    ];
    for (const k of texKeys) {
      const tex = anyMat[k];
      if (tex instanceof THREE.Texture && !seenTex.has(tex)) {
        seenTex.add(tex);
        const img = tex.image as { close?: () => void; width?: number; height?: number } | undefined;
        tex.dispose();
        if (img && typeof img.close === 'function') {
          try {
            img.close();
          } catch {
            // ignore
          }
        } else if (
          typeof HTMLCanvasElement !== 'undefined' &&
          img instanceof HTMLCanvasElement
        ) {
          img.width = 0;
          img.height = 0;
        }
      }
    }
    mat.dispose();
  }
  asset.cityRoot.clear();
  asset.entries.length = 0;
  asset.materials.length = 0;
  asset.disposableGeometries.length = 0;
  asset.occluderColumns.length = 0;
}

export function releaseLcg3CachedAsset(): void {
  lcg3LoadGeneration++;
  cachedAssetPromise = null;
  if (cachedAssetReady) {
    const toFree = cachedAssetReady;
    cachedAssetReady = null;
    disposeLcg3AssetResources(toFree);
  }
  cachedLoadProgress01 = 0;
  cachedLoadStatus = 'Connecting to LCG3 world…';
}

export function isLcg3AssetCached(): boolean {
  return cachedAssetReady !== null;
}

export function getLcg3GlobalLoadState(): {
  ready: boolean;
  progress01: number;
  status: string;
} {
  return {
    ready: cachedAssetReady !== null,
    progress01: cachedAssetReady ? 1 : cachedLoadProgress01,
    status: cachedAssetReady ? 'Ready' : cachedLoadStatus,
  };
}

async function fetchWithTimeoutAndProgress(
  url: string,
  expectedBytes: number,
  onDeltaBytes: (delta: number) => void
): Promise<Uint8Array> {
  const res = await fetch(url, { cache: 'default' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const out = new Uint8Array(expectedBytes > 0 ? expectedBytes : 8 * 1024 * 1024);
    let written = 0;
    const extraChunks: Uint8Array[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      onDeltaBytes(value.byteLength);
      if (written + value.byteLength <= out.byteLength) {
        out.set(value, written);
        written += value.byteLength;
      } else {
        extraChunks.push(value);
        written += value.byteLength;
      }
    }

    if (extraChunks.length === 0) {
      return written === out.byteLength ? out : out.subarray(0, written);
    }

    const merged = new Uint8Array(written);
    const baseSliceLen = written - extraChunks.reduce((acc, c) => acc + c.byteLength, 0);
    merged.set(out.subarray(0, baseSliceLen), 0);
    let cursor = baseSliceLen;
    for (const chunk of extraChunks) {
      merged.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
    return merged;
  }

  const ab = await res.arrayBuffer();
  onDeltaBytes(ab.byteLength);
  return new Uint8Array(ab);
}

async function fetchChunkWithRetries(
  part: { path: string; bytes: number },
  onBytesDelta: (delta: number) => void
): Promise<Uint8Array> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= CHUNK_MAX_ATTEMPTS; attempt++) {
    let attemptReported = 0;
    try {
      const data = await fetchWithTimeoutAndProgress(
        part.path,
        part.bytes,
        (delta) => {
          attemptReported += delta;
          onBytesDelta(delta);
        }
      );
      return data;
    } catch (err) {
      if (attemptReported > 0) {
        onBytesDelta(-attemptReported);
      }
      lastErr = err;
      if (attempt < CHUNK_MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchChunkedLcg3Glb(): Promise<ArrayBuffer> {
  cachedLoadProgress01 = 0.02;
  cachedLoadStatus = 'Fetching LCG3 chunk manifest…';

  const manifestRes = await fetch('/models/lcg3-parts/manifest.json', { cache: 'default' });
  if (!manifestRes.ok) {
    throw new Error(`Failed to fetch LCG3 manifest (HTTP ${manifestRes.status})`);
  }
  const manifest = (await manifestRes.json()) as Lcg3ChunkManifest;
  if (
    !manifest ||
    !Array.isArray(manifest.parts) ||
    manifest.parts.length === 0 ||
    !(manifest.totalBytes > 0)
  ) {
    throw new Error('Invalid LCG3 chunk manifest');
  }

  const totalBytes = manifest.totalBytes;
  const totalMb = Math.round(totalBytes / (1024 * 1024));
  let assembled: Uint8Array | null = new Uint8Array(totalBytes);
  const partOffsets: number[] = new Array(manifest.parts.length);
  let runningOffset = 0;
  for (let i = 0; i < manifest.parts.length; i++) {
    partOffsets[i] = runningOffset;
    runningOffset += manifest.parts[i].bytes;
  }

  let downloadedBytes = 0;
  let nextIdx = 0;

  const updateDownloadProgress = (delta: number) => {
    downloadedBytes = Math.max(0, Math.min(totalBytes, downloadedBytes + delta));
    const ratio = downloadedBytes / totalBytes;
    cachedLoadProgress01 = 0.02 + ratio * 0.56;
    const doneMb = Math.min(totalMb, Math.round(downloadedBytes / (1024 * 1024)));
    cachedLoadStatus = `Downloading LCG3 city chunks (${doneMb} / ${totalMb} MB)…`;
  };

  const worker = async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= manifest.parts.length) return;
      const part = manifest.parts[idx];
      const chunkBytes = await fetchChunkWithRetries(part, updateDownloadProgress);
      if (!assembled || partOffsets[idx] + chunkBytes.byteLength > totalBytes) {
        throw new Error(`LCG3 chunk ${idx} exceeded manifest byte range`);
      }
      assembled.set(chunkBytes, partOffsets[idx]);
    }
  };

  const workers: Promise<void>[] = [];
  const workerCount = Math.min(CHUNK_DOWNLOAD_CONCURRENCY, manifest.parts.length);
  for (let w = 0; w < workerCount; w++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  let glbBytes: Uint8Array = assembled;
  if (manifest.compression === 'gzip') {
    cachedLoadProgress01 = 0.59;
    cachedLoadStatus = 'Decompressing LCG3 city package…';
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Browser does not support gzip DecompressionStream for LCG3 world');
    }
    const ds = new DecompressionStream('gzip');
    const sourceStream =
      typeof Response === 'function'
        ? new Response(assembled as BodyInit).body ??
          new Blob([assembled as Uint8Array<ArrayBuffer>]).stream()
        : new Blob([assembled as Uint8Array<ArrayBuffer>]).stream();
    const decompressedStream = sourceStream.pipeThrough(ds);
    assembled = null; // Allow compressed 21 MB buffer to be GC'd while streaming out
    const decompressedAb = await new Response(decompressedStream).arrayBuffer();
    glbBytes = new Uint8Array(decompressedAb);
  } else {
    assembled = null;
  }

  // Verify GLB binary header ("glTF")
  if (
    glbBytes.byteLength < 12 ||
    glbBytes[0] !== 0x67 ||
    glbBytes[1] !== 0x6c ||
    glbBytes[2] !== 0x54 ||
    glbBytes[3] !== 0x46
  ) {
    throw new Error('Assembled LCG3 binary is corrupted (invalid GLB header)');
  }

  if (glbBytes.byteOffset === 0 && glbBytes.byteLength === glbBytes.buffer.byteLength) {
    return glbBytes.buffer as ArrayBuffer;
  }
  return (glbBytes.buffer as ArrayBuffer).slice(
    glbBytes.byteOffset,
    glbBytes.byteOffset + glbBytes.byteLength
  );
}

async function splitAndBuildCachedAsset(gltfScene: THREE.Group): Promise<Lcg3CachedAsset> {
  const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));

  gltfScene.scale.set(1, 1, 1);
  gltfScene.position.set(0, 0, 0);
  gltfScene.updateMatrixWorld(true);

  const sourceMeshes: THREE.Mesh[] = [];
  gltfScene.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      sourceMeshes.push(m);
    }
  });

  // First pass: count solid triangles, deduplicate textures, convert PBR to lightweight MeshLambertMaterial,
  // and enable cutout opacity + collision-free pass-through on trees, bushes, and foliage textures.
  let solidTris = 0;
  const materialSet = new Set<THREE.Material>();
  const geometrySet = new Set<THREE.BufferGeometry>();
  for (let i = 0; i < sourceMeshes.length; i++) {
    geometrySet.add(sourceMeshes[i].geometry);
  }
  const noCollisionMaterials = new Set<THREE.Material>();
  const materialAvgHexMap = new Map<THREE.Material, number>();
  const convertedMatMap = new Map<THREE.Material, THREE.Material>();

  interface PreparedLcg3TexInfo {
    texture: THREE.Texture;
    hasAlphaCutout: boolean;
    hasTranslucentMid: boolean;
    isBlackKeyCutout: boolean;
    isWhiteKeyFoliage: boolean;
    isFoliage: boolean;
    avgColorHex: number;
  }
  const textureInfoByImage = new Map<unknown, PreparedLcg3TexInfo>();
  const sampleCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const sampleCtx = sampleCanvas ? sampleCanvas.getContext('2d', { willReadFrequently: true }) : null;

  const inspectAndPrepareTexture = (origTex: THREE.Texture): PreparedLcg3TexInfo => {
    origTex.colorSpace = THREE.SRGBColorSpace;
    origTex.anisotropy = 1;
    const imgKey = origTex.image as
      | (HTMLImageElement | HTMLCanvasElement | ImageBitmap)
      | undefined;
    if (!imgKey) {
      return {
        texture: origTex,
        hasAlphaCutout: false,
        hasTranslucentMid: false,
        isBlackKeyCutout: false,
        isWhiteKeyFoliage: false,
        isFoliage: false,
        avgColorHex: 0x9aa3af,
      };
    }

    const cached = textureInfoByImage.get(imgKey);
    if (cached) {
      if (cached.texture !== origTex) origTex.dispose();
      return cached;
    }

    let hasAlphaCutout = false;
    let hasTranslucentMid = false;
    let isBlackKeyCutout = false;
    let isWhiteKeyFoliage = false;
    let isFoliage = false;
    let avgColorHex = 0x9aa3af;
    let finalTex = origTex;

    const iw = Number((imgKey as { width?: number }).width || 0);
    const ih = Number((imgKey as { height?: number }).height || 0);
    if (sampleCanvas && sampleCtx && iw > 0 && ih > 0) {
      const sw = Math.min(48, iw);
      const sh = Math.min(48, ih);
      sampleCanvas.width = sw;
      sampleCanvas.height = sh;
      sampleCtx.clearRect(0, 0, sw, sh);
      sampleCtx.drawImage(imgKey as CanvasImageSource, 0, 0, sw, sh);
      const px = sampleCtx.getImageData(0, 0, sw, sh).data;

      let zeroA = 0;
      let midA = 0;
      let blackCount = 0;
      let whiteCount = 0;
      let brightCount = 0;
      let greenCount = 0;
      let topBlack = 0;
      let topWhite = 0;
      let sideBlack = 0;
      let greenSum = 0;
      let blueSum = 0;
      let nonBlackCount = 0;
      let colorSumR = 0;
      let colorSumG = 0;
      let colorSumB = 0;
      let colorSamples = 0;

      const total = sw * sh;
      const topRows = Math.max(1, Math.floor(sh * 0.14));
      const sideCols = Math.max(1, Math.floor(sw * 0.12));
      let topSamples = 0;
      let sideSamples = 0;

      for (let y = 0; y < sh; y++) {
        const inTop = y < topRows;
        for (let x = 0; x < sw; x++) {
          const p = (y * sw + x) * 4;
          const r = px[p];
          const g = px[p + 1];
          const b = px[p + 2];
          const a = px[p + 3];
          const inSide = x < sideCols || x >= sw - sideCols;

          if (inTop) topSamples++;
          if (inSide) sideSamples++;

          if (a < 28) {
            zeroA++;
          } else {
            colorSumR += r;
            colorSumG += g;
            colorSumB += b;
            colorSamples++;
            if (a < 236) midA++;
            if (g > r + 4 && g > b + 2 && g > 38) greenCount++;
            if (r < 22 && g < 22 && b < 22) {
              blackCount++;
              if (inTop) topBlack++;
              if (inSide) sideBlack++;
            } else {
              nonBlackCount++;
              greenSum += g;
              blueSum += b;
              if (r + g + b > 120) brightCount++;
            }
            if (r > 232 && g > 232 && b > 232) {
              whiteCount++;
              if (inTop) topWhite++;
            }
          }
        }
      }

      if (colorSamples > 0) {
        const avgR = Math.max(0, Math.min(255, Math.round(colorSumR / colorSamples)));
        const avgGC = Math.max(0, Math.min(255, Math.round(colorSumG / colorSamples)));
        const avgBC = Math.max(0, Math.min(255, Math.round(colorSumB / colorSamples)));
        avgColorHex = (avgR << 16) | (avgGC << 8) | avgBC;
      }

      const zeroAlphaRatio = zeroA / total;
      const midAlphaRatio = midA / total;
      const blackRatio = blackCount / total;
      const whiteRatio = whiteCount / total;
      const brightRatio = brightCount / total;
      const greenRatio = greenCount / total;
      const topBlackRatio = topSamples > 0 ? topBlack / topSamples : 0;
      const sideBlackRatio = sideSamples > 0 ? sideBlack / sideSamples : 0;
      const topWhiteRatio = topSamples > 0 ? topWhite / topSamples : 0;
      const avgG = nonBlackCount > 0 ? greenSum / nonBlackCount : 0;
      const avgB = nonBlackCount > 0 ? blueSum / nonBlackCount : 0;

      if (zeroAlphaRatio >= 0.015) {
        if (midAlphaRatio > 0.12 && zeroAlphaRatio < 0.08) {
          hasTranslucentMid = true;
        } else {
          hasAlphaCutout = true;
          if (greenRatio >= 0.03) {
            isFoliage = true;
          }
        }
      } else {
        if (
          blackRatio >= 0.12 &&
          topBlackRatio >= 0.28 &&
          sideBlackRatio >= 0.18 &&
          brightRatio >= 0.07 &&
          (greenRatio >= 0.03 || avgG >= avgB + 2)
        ) {
          isBlackKeyCutout = true;
          isFoliage = true;
        } else if (
          whiteRatio >= 0.08 &&
          whiteRatio <= 0.48 &&
          topWhiteRatio >= 0.36 &&
          greenRatio >= 0.22
        ) {
          isWhiteKeyFoliage = true;
          isFoliage = true;
        }
      }

      if (isBlackKeyCutout || isWhiteKeyFoliage) {
        const kw = Math.min(512, iw);
        const kh = Math.min(512, ih);
        const keyCanvas = document.createElement('canvas');
        keyCanvas.width = kw;
        keyCanvas.height = kh;
        const kCtx = keyCanvas.getContext('2d');
        if (kCtx) {
          kCtx.drawImage(imgKey as CanvasImageSource, 0, 0, kw, kh);
          const imgData = kCtx.getImageData(0, 0, kw, kh);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i];
            const g = d[i + 1];
            const b = d[i + 2];
            if (isBlackKeyCutout) {
              const maxRgb = r > g ? (r > b ? r : b) : g > b ? g : b;
              if (maxRgb <= 18) {
                d[i + 3] = 0;
              } else if (maxRgb < 42) {
                d[i + 3] = Math.round(((maxRgb - 18) / 24) * 255);
              } else {
                d[i + 3] = 255;
              }
            } else {
              const minRgb = r < g ? (r < b ? r : b) : g < b ? g : b;
              if (minRgb >= 228) {
                d[i + 3] = 0;
              } else if (minRgb > 210) {
                d[i + 3] = Math.round(((228 - minRgb) / 18) * 255);
              } else {
                d[i + 3] = 255;
              }
            }
          }
          kCtx.putImageData(imgData, 0, 0);
          const canvasTex = new THREE.CanvasTexture(keyCanvas);
          canvasTex.colorSpace = THREE.SRGBColorSpace;
          canvasTex.wrapS = origTex.wrapS;
          canvasTex.wrapT = origTex.wrapT;
          canvasTex.repeat.copy(origTex.repeat);
          canvasTex.offset.copy(origTex.offset);
          canvasTex.flipY = origTex.flipY;
          canvasTex.anisotropy = 1;
          canvasTex.needsUpdate = true;
          origTex.dispose();
          if (typeof ImageBitmap !== 'undefined' && imgKey instanceof ImageBitmap) {
            try {
              imgKey.close();
            } catch {
              // Ignore closed bitmap
            }
          }
          finalTex = canvasTex;
        }
      } else if (Math.max(iw, ih) > getSafeMaxEmbeddedTextureDim()) {
        const maxDim = getSafeMaxEmbeddedTextureDim();
        const scale = maxDim / Math.max(iw, ih);
        const dw = Math.max(1, Math.round(iw * scale));
        const dh = Math.max(1, Math.round(ih * scale));
        const capCanvas = document.createElement('canvas');
        capCanvas.width = dw;
        capCanvas.height = dh;
        const cCtx = capCanvas.getContext('2d');
        if (cCtx) {
          cCtx.drawImage(imgKey as CanvasImageSource, 0, 0, dw, dh);
          const canvasTex = new THREE.CanvasTexture(capCanvas);
          canvasTex.colorSpace = THREE.SRGBColorSpace;
          canvasTex.wrapS = origTex.wrapS;
          canvasTex.wrapT = origTex.wrapT;
          canvasTex.repeat.copy(origTex.repeat);
          canvasTex.offset.copy(origTex.offset);
          canvasTex.flipY = origTex.flipY;
          canvasTex.anisotropy = 1;
          canvasTex.needsUpdate = true;
          origTex.dispose();
          if (typeof ImageBitmap !== 'undefined' && imgKey instanceof ImageBitmap) {
            try {
              imgKey.close();
            } catch {
              // Ignore closed bitmap
            }
          }
          finalTex = canvasTex;
        }
      }
    }

    const info: PreparedLcg3TexInfo = {
      texture: finalTex,
      hasAlphaCutout,
      hasTranslucentMid,
      isBlackKeyCutout,
      isWhiteKeyFoliage,
      isFoliage,
      avgColorHex,
    };
    textureInfoByImage.set(imgKey, info);
    return info;
  };

  const _tmpColor = new THREE.Color();
  const toFastCityMaterial = (orig: THREE.Material): THREE.Material => {
    const existing = convertedMatMap.get(orig);
    if (existing) return existing;

    const std = orig as THREE.MeshStandardMaterial;
    if (!std || !std.isMeshStandardMaterial) {
      materialSet.add(orig);
      materialAvgHexMap.set(orig, 0x9aa3af);
      convertedMatMap.set(orig, orig);
      return orig;
    }

    // Preserve PBR only if advanced texture maps exist (LCG3 uses diffuse color maps only)
    if (std.normalMap || std.roughnessMap || std.metalnessMap) {
      std.flatShading = false;
      std.envMapIntensity = 0.22;
      let texHex = 0xffffff;
      if (std.map) {
        const tInfo = inspectAndPrepareTexture(std.map);
        std.map = tInfo.texture;
        texHex = tInfo.avgColorHex;
      }
      _tmpColor.setHex(texHex).multiply(std.color);
      materialAvgHexMap.set(std, _tmpColor.getHex());
      materialSet.add(std);
      convertedMatMap.set(orig, std);
      return std;
    }

    let diffuseMap = std.map ?? null;
    let texInfo: PreparedLcg3TexInfo | null = null;
    if (diffuseMap) {
      texInfo = inspectAndPrepareTexture(diffuseMap);
      diffuseMap = texInfo.texture;
    }

    const isCutout = Boolean(
      texInfo &&
        (texInfo.hasAlphaCutout || texInfo.isBlackKeyCutout || texInfo.isWhiteKeyFoliage)
    );
    const isSoftTranslucent = Boolean(texInfo?.hasTranslucentMid);
    const isFoliage = Boolean(texInfo?.isFoliage);

    const lambert = new THREE.MeshLambertMaterial({
      color: std.color,
      map: diffuseMap,
      emissive: std.emissive,
      emissiveIntensity: std.emissiveIntensity ?? 1,
      transparent: isSoftTranslucent ? true : !isCutout && std.transparent,
      opacity: isSoftTranslucent ? (isFoliage ? 0.9 : 0.94) : isCutout ? 1.0 : std.opacity,
      alphaTest: isSoftTranslucent ? 0.02 : isCutout ? 0.36 : std.alphaTest,
      depthWrite: isSoftTranslucent ? false : true,
      side: isCutout || isSoftTranslucent ? THREE.DoubleSide : std.side,
      vertexColors: std.vertexColors,
      fog: true,
    });
    _tmpColor.setHex(texInfo ? texInfo.avgColorHex : 0xffffff).multiply(std.color);
    const proxyHex = _tmpColor.getHex();
    std.dispose();
    materialAvgHexMap.set(lambert, proxyHex);
    materialSet.add(lambert);
    if (isFoliage) {
      noCollisionMaterials.add(lambert);
    }
    convertedMatMap.set(orig, lambert);
    return lambert;
  };

  const meshHasNoCollision = (mat: THREE.Material | THREE.Material[]): boolean => {
    if (Array.isArray(mat)) {
      return mat.some((m) => noCollisionMaterials.has(m));
    }
    return noCollisionMaterials.has(mat);
  };

  for (let i = 0; i < sourceMeshes.length; i++) {
    const mesh = sourceMeshes[i];
    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) continue;

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(toFastCityMaterial);
    } else if (mesh.material) {
      mesh.material = toFastCityMaterial(mesh.material);
    }

    if (!meshHasNoCollision(mesh.material)) {
      const idxAttr = geo.getIndex();
      solidTris += idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    }

    if (i > 0 && i % 80 === 0) {
      cachedLoadProgress01 = 0.66 + (i / sourceMeshes.length) * 0.12;
      await yieldFrame();
    }
  }

  if (sampleCanvas) {
    sampleCanvas.width = 0;
    sampleCanvas.height = 0;
  }

  const resolveMeshLodColorHex = (mat: THREE.Material | THREE.Material[]): number => {
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        const hex = materialAvgHexMap.get(mat[i]);
        if (hex !== undefined) return hex;
      }
      return 0x9aa3af;
    }
    return materialAvgHexMap.get(mat) ?? 0x9aa3af;
  };

  const isChunkGroundDeck = (
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    isFoliage: boolean
  ): boolean => {
    if (isFoliage) return false;
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const spanZ = maxZ - minZ;
    return minY <= 1.2 && maxY <= 1.8 && spanY <= 1.6 && Math.max(spanX, spanZ) > 10;
  };

  cachedLoadProgress01 = 0.78;
  cachedLoadStatus = 'Building spatial collision & city chunks…';
  await yieldFrame();

  const triData = new Float32Array(solidTris * 10);
  let triCursor = 0;
  const entries: RenderChunkEntry[] = [];

  for (let mIdx = 0; mIdx < sourceMeshes.length; mIdx++) {
    if (mIdx > 0 && mIdx % 100 === 0) {
      cachedLoadProgress01 = 0.78 + (mIdx / sourceMeshes.length) * 0.12;
      await yieldFrame();
    }

    const mesh = sourceMeshes[mIdx];
    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) continue;

    const idxAttr = geo.getIndex();
    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    if (triCount === 0) continue;

    const skipCollision = meshHasNoCollision(mesh.material);

    const e = mesh.matrixWorld.elements;
    const m00 = e[0], m01 = e[4], m02 = e[8], m03 = e[12];
    const m10 = e[1], m11 = e[5], m12 = e[9], m13 = e[13];
    const m20 = e[2], m21 = e[6], m22 = e[10], m23 = e[14];

    let mMinX = Infinity, mMinY = Infinity, mMinZ = Infinity;
    let mMaxX = -Infinity, mMaxY = -Infinity, mMaxZ = -Infinity;

    for (let t = 0; t < triCount; t++) {
      const c0 = t * 3;
      const i0 = idxAttr ? idxAttr.getX(c0) : c0;
      const i1 = idxAttr ? idxAttr.getX(c0 + 1) : c0 + 1;
      const i2 = idxAttr ? idxAttr.getX(c0 + 2) : c0 + 2;

      const lx0 = posAttr.getX(i0), ly0 = posAttr.getY(i0), lz0 = posAttr.getZ(i0);
      const lx1 = posAttr.getX(i1), ly1 = posAttr.getY(i1), lz1 = posAttr.getZ(i1);
      const lx2 = posAttr.getX(i2), ly2 = posAttr.getY(i2), lz2 = posAttr.getZ(i2);

      const ax = m00 * lx0 + m01 * ly0 + m02 * lz0 + m03;
      const ay = m10 * lx0 + m11 * ly0 + m12 * lz0 + m13;
      const az = m20 * lx0 + m21 * ly0 + m22 * lz0 + m23;

      const bx = m00 * lx1 + m01 * ly1 + m02 * lz1 + m03;
      const by = m10 * lx1 + m11 * ly1 + m12 * lz1 + m13;
      const bz = m20 * lx1 + m21 * ly1 + m22 * lz1 + m23;

      const cx = m00 * lx2 + m01 * ly2 + m02 * lz2 + m03;
      const cy = m10 * lx2 + m11 * ly2 + m12 * lz2 + m13;
      const cz = m20 * lx2 + m21 * ly2 + m22 * lz2 + m23;

      if (!skipCollision) {
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const nLen = Math.hypot(nx, ny, nz);

        const base = triCursor * 10;
        triData[base] = ax;
        triData[base + 1] = ay;
        triData[base + 2] = az;
        triData[base + 3] = bx;
        triData[base + 4] = by;
        triData[base + 5] = bz;
        triData[base + 6] = cx;
        triData[base + 7] = cy;
        triData[base + 8] = cz;
        triData[base + 9] = nLen > 1e-7 ? ny / nLen : 0;
        triCursor++;
      }

      const tMinX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
      const tMaxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
      const tMinY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy;
      const tMaxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
      const tMinZ = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
      const tMaxZ = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;

      if (tMinX < mMinX) mMinX = tMinX;
      if (tMaxX > mMaxX) mMaxX = tMaxX;
      if (tMinY < mMinY) mMinY = tMinY;
      if (tMaxY > mMaxY) mMaxY = tMaxY;
      if (tMinZ < mMinZ) mMinZ = tMinZ;
      if (tMaxZ > mMaxZ) mMaxZ = tMaxZ;
    }

    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;

    const spanX = mMaxX - mMinX;
    const spanY = mMaxY - mMinY;
    const spanZ = mMaxZ - mMinZ;

    const lodColorHex = resolveMeshLodColorHex(mesh.material);

    if (Math.max(spanX, spanZ) <= SPLIT_THRESHOLD_METERS || triCount <= MIN_SPLIT_TRIS) {
      mesh.visible = false;
      entries.push({
        mesh,
        minX: mMinX,
        minY: mMinY,
        minZ: mMinZ,
        maxX: mMaxX,
        maxY: mMaxY,
        maxZ: mMaxZ,
        maxSpan: Math.max(spanX, spanY, spanZ),
        centerX: (mMinX + mMaxX) * 0.5,
        centerZ: (mMinZ + mMaxZ) * 0.5,
        approxRadius: Math.hypot(spanX, spanY, spanZ) * 0.5,
        isGroundDeck: isChunkGroundDeck(mMinX, mMinY, mMinZ, mMaxX, mMaxY, mMaxZ, skipCollision),
        isFoliage: skipCollision,
        lodColorHex,
        lastVisitedStamp: 0,
        camDist: 0,
        hasRendered: false,
      });
    } else {
      // Split city-spanning material meshes into localized chunks
      // sharing the original vertex attributes and material (zero vertex duplication!)
      const parentObj = mesh.parent ?? gltfScene;
      parentObj.remove(mesh);

      const cellBuckets = new Map<
        number,
        {
          indices: number[];
          minX: number;
          minY: number;
          minZ: number;
          maxX: number;
          maxY: number;
          maxZ: number;
        }
      >();

      for (let t = 0; t < triCount; t++) {
        const c0 = t * 3;
        const i0 = idxAttr ? idxAttr.getX(c0) : c0;
        const i1 = idxAttr ? idxAttr.getX(c0 + 1) : c0 + 1;
        const i2 = idxAttr ? idxAttr.getX(c0 + 2) : c0 + 2;

        const lx0 = posAttr.getX(i0), ly0 = posAttr.getY(i0), lz0 = posAttr.getZ(i0);
        const lx1 = posAttr.getX(i1), ly1 = posAttr.getY(i1), lz1 = posAttr.getZ(i1);
        const lx2 = posAttr.getX(i2), ly2 = posAttr.getY(i2), lz2 = posAttr.getZ(i2);

        const ax = m00 * lx0 + m01 * ly0 + m02 * lz0 + m03;
        const ay = m10 * lx0 + m11 * ly0 + m12 * lz0 + m13;
        const az = m20 * lx0 + m21 * ly0 + m22 * lz0 + m23;

        const bx = m00 * lx1 + m01 * ly1 + m02 * lz1 + m03;
        const by = m10 * lx1 + m11 * ly1 + m12 * lz1 + m13;
        const bz = m20 * lx1 + m21 * ly1 + m22 * lz1 + m23;

        const cx = m00 * lx2 + m01 * ly2 + m02 * lz2 + m03;
        const cy = m10 * lx2 + m11 * ly2 + m12 * lz2 + m13;
        const cz = m20 * lx2 + m21 * ly2 + m22 * lz2 + m23;

        const centerX = (ax + bx + cx) / 3;
        const centerZ = (az + bz + cz) / 3;
        const cellX = Math.floor(centerX / RENDER_CELL_SIZE);
        const cellZ = Math.floor(centerZ / RENDER_CELL_SIZE);
        const key = (cellX + 32768) * 65536 + (cellZ + 32768);

        let bucket = cellBuckets.get(key);
        if (!bucket) {
          bucket = {
            indices: [],
            minX: Infinity,
            minY: Infinity,
            minZ: Infinity,
            maxX: -Infinity,
            maxY: -Infinity,
            maxZ: -Infinity,
          };
          cellBuckets.set(key, bucket);
        }

        bucket.indices.push(i0, i1, i2);

        if (ax < bucket.minX) bucket.minX = ax;
        if (ax > bucket.maxX) bucket.maxX = ax;
        if (bx < bucket.minX) bucket.minX = bx;
        if (bx > bucket.maxX) bucket.maxX = bx;
        if (cx < bucket.minX) bucket.minX = cx;
        if (cx > bucket.maxX) bucket.maxX = cx;

        if (ay < bucket.minY) bucket.minY = ay;
        if (ay > bucket.maxY) bucket.maxY = ay;
        if (by < bucket.minY) bucket.minY = by;
        if (by > bucket.maxY) bucket.maxY = by;
        if (cy < bucket.minY) bucket.minY = cy;
        if (cy > bucket.maxY) bucket.maxY = cy;

        if (az < bucket.minZ) bucket.minZ = az;
        if (az > bucket.maxZ) bucket.maxZ = az;
        if (bz < bucket.minZ) bucket.minZ = bz;
        if (bz > bucket.maxZ) bucket.maxZ = bz;
        if (cz < bucket.minZ) bucket.minZ = cz;
        if (cz > bucket.maxZ) bucket.maxZ = cz;
      }

      const normAttr = geo.getAttribute('normal');
      const uvAttr = geo.getAttribute('uv');
      const maxVertIdx = posAttr.count;

      for (const bucket of cellBuckets.values()) {
        const subGeo = new THREE.BufferGeometry();
        geometrySet.add(subGeo);
        subGeo.setAttribute('position', posAttr);
        if (normAttr) subGeo.setAttribute('normal', normAttr);
        if (uvAttr) subGeo.setAttribute('uv', uvAttr);

        const subIndex =
          maxVertIdx > 65535
            ? new Uint32Array(bucket.indices)
            : new Uint16Array(bucket.indices);
        bucket.indices.length = 0;
        subGeo.setIndex(new THREE.BufferAttribute(subIndex, 1));

        const subMesh = new THREE.Mesh(subGeo, mesh.material);
        subMesh.position.copy(mesh.position);
        subMesh.rotation.copy(mesh.rotation);
        subMesh.scale.copy(mesh.scale);
        subMesh.castShadow = false;
        subMesh.receiveShadow = false;
        subMesh.frustumCulled = false;
        subMesh.visible = false;
        parentObj.add(subMesh);

        const bSpanX = bucket.maxX - bucket.minX;
        const bSpanY = bucket.maxY - bucket.minY;
        const bSpanZ = bucket.maxZ - bucket.minZ;
        entries.push({
          mesh: subMesh,
          minX: bucket.minX,
          minY: bucket.minY,
          minZ: bucket.minZ,
          maxX: bucket.maxX,
          maxY: bucket.maxY,
          maxZ: bucket.maxZ,
          maxSpan: Math.max(bSpanX, bSpanY, bSpanZ),
          centerX: (bucket.minX + bucket.maxX) * 0.5,
          centerZ: (bucket.minZ + bucket.maxZ) * 0.5,
          approxRadius: Math.hypot(bSpanX, bSpanY, bSpanZ) * 0.5,
          isGroundDeck: isChunkGroundDeck(
            bucket.minX,
            bucket.minY,
            bucket.minZ,
            bucket.maxX,
            bucket.maxY,
            bucket.maxZ,
            skipCollision
          ),
          isFoliage: skipCollision,
          lodColorHex,
          lastVisitedStamp: 0,
          camDist: 0,
          hasRendered: false,
        });
      }
      cellBuckets.clear();
    }
  }

  gltfScene.updateMatrixWorld(true);
  // Freeze transforms on all static city objects
  gltfScene.traverse((obj) => {
    obj.matrixAutoUpdate = false;
  });

  cachedLoadProgress01 = 0.91;
  cachedLoadStatus = 'Indexing LCG3 collision & visibility grid…';
  await yieldFrame();

  // Build spatial hash for triangle collision queries & solid multi-floor building wall occluders
  const collisionIndex = createLcg3CollisionIndex(triData, triCursor, 6.0);
  const occluderColumns = buildLcg3OccluderColumns(triData, triCursor, 14);
  const spawnHit = queryLcg3GroundHeight(collisionIndex, 0, 0, 0, 2.0);
  const spawnY = spawnHit.found ? spawnHit.y + 0.02 : 0.02;

  // Build 2D spatial grid for render chunks so syncCameraOcclusion visits only active cells
  let gMinX = Infinity, gMaxX = -Infinity, gMinZ = Infinity, gMaxZ = -Infinity;
  for (let i = 0; i < entries.length; i++) {
    const ent = entries[i];
    if (ent.minX < gMinX) gMinX = ent.minX;
    if (ent.maxX > gMaxX) gMaxX = ent.maxX;
    if (ent.minZ < gMinZ) gMinZ = ent.minZ;
    if (ent.maxZ > gMaxZ) gMaxZ = ent.maxZ;
  }
  const gridOriginX = Math.floor(gMinX / RENDER_CELL_SIZE) * RENDER_CELL_SIZE;
  const gridOriginZ = Math.floor(gMinZ / RENDER_CELL_SIZE) * RENDER_CELL_SIZE;
  const gridCols = Math.max(1, Math.ceil((gMaxX - gridOriginX) / RENDER_CELL_SIZE) + 1);
  const gridRows = Math.max(1, Math.ceil((gMaxZ - gridOriginZ) / RENDER_CELL_SIZE) + 1);
  const cellCount = gridCols * gridRows;
  const cellCounts = new Int32Array(cellCount);
  let totalGridRefs = 0;

  for (let i = 0; i < entries.length; i++) {
    const ent = entries[i];
    const gx0 = Math.max(0, Math.min(gridCols - 1, Math.floor((ent.minX - gridOriginX) / RENDER_CELL_SIZE)));
    const gx1 = Math.max(0, Math.min(gridCols - 1, Math.floor((ent.maxX - gridOriginX) / RENDER_CELL_SIZE)));
    const gz0 = Math.max(0, Math.min(gridRows - 1, Math.floor((ent.minZ - gridOriginZ) / RENDER_CELL_SIZE)));
    const gz1 = Math.max(0, Math.min(gridRows - 1, Math.floor((ent.maxZ - gridOriginZ) / RENDER_CELL_SIZE)));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * gridCols;
      for (let gx = gx0; gx <= gx1; gx++) {
        cellCounts[rowOff + gx]++;
        totalGridRefs++;
      }
    }
  }

  const gridOffsets = new Int32Array(cellCount + 1);
  for (let c = 0; c < cellCount; c++) {
    gridOffsets[c + 1] = gridOffsets[c] + cellCounts[c];
  }
  const gridEntries = new Int32Array(totalGridRefs);
  const writePos = new Int32Array(gridOffsets);

  for (let i = 0; i < entries.length; i++) {
    const ent = entries[i];
    const gx0 = Math.max(0, Math.min(gridCols - 1, Math.floor((ent.minX - gridOriginX) / RENDER_CELL_SIZE)));
    const gx1 = Math.max(0, Math.min(gridCols - 1, Math.floor((ent.maxX - gridOriginX) / RENDER_CELL_SIZE)));
    const gz0 = Math.max(0, Math.min(gridRows - 1, Math.floor((ent.minZ - gridOriginZ) / RENDER_CELL_SIZE)));
    const gz1 = Math.max(0, Math.min(gridRows - 1, Math.floor((ent.maxZ - gridOriginZ) / RENDER_CELL_SIZE)));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * gridCols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cIdx = rowOff + gx;
        gridEntries[writePos[cIdx]++] = i;
      }
    }
  }

  return {
    cityRoot: gltfScene,
    entries,
    materials: Array.from(materialSet),
    disposableGeometries: Array.from(geometrySet),
    collisionIndex,
    occluderColumns,
    gridOriginX,
    gridOriginZ,
    gridCols,
    gridRows,
    gridOffsets,
    gridEntries,
    spawnY,
  };
}

function getOrLoadLcg3Asset(): Promise<Lcg3CachedAsset> {
  if (cachedAssetReady) {
    return Promise.resolve(cachedAssetReady);
  }
  if (cachedAssetPromise) {
    return cachedAssetPromise;
  }

  const loadGen = lcg3LoadGeneration;
  cachedLoadProgress01 = 0.02;
  cachedLoadStatus = 'Connecting to LCG3 world chunks…';

  const loader = createSafeGlbLoader();
  cachedAssetPromise = (async () => {
    try {
      await MeshoptDecoder.ready;
      let glbBuffer: ArrayBuffer | null = await fetchChunkedLcg3Glb();
      if (loadGen !== lcg3LoadGeneration) {
        glbBuffer = null;
        throw new Error('LCG3 world load cancelled');
      }
      cachedLoadProgress01 = 0.62;
      cachedLoadStatus = 'Decoding LCG3 city textures…';
      await new Promise((r) => setTimeout(r, 16));

      const gltf = await new Promise<{ scene: THREE.Group; parser?: unknown }>((resolve, reject) => {
        loader.parse(
          glbBuffer as ArrayBuffer,
          '/models/',
          (parsed) => resolve(parsed),
          (err) => reject(err instanceof Error ? err : new Error(String(err)))
        );
      });
      glbBuffer = null; // Free raw GLB bytes before building spatial index & split chunks
      releaseGltfParserCache(gltf);

      if (loadGen !== lcg3LoadGeneration) {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            obj.geometry.dispose();
          }
        });
        throw new Error('LCG3 world load cancelled');
      }

      cachedLoadProgress01 = 0.66;
      cachedLoadStatus = 'Optimizing city materials & chunks…';
      await new Promise((r) => setTimeout(r, 16));

      const built = await splitAndBuildCachedAsset(gltf.scene);
      if (loadGen !== lcg3LoadGeneration) {
        disposeLcg3AssetResources(built);
        throw new Error('LCG3 world load cancelled');
      }
      cachedAssetReady = built;
      cachedLoadProgress01 = 1;
      cachedLoadStatus = 'Ready';
      return built;
    } catch (err) {
      if (loadGen === lcg3LoadGeneration) {
        cachedAssetPromise = null;
        cachedLoadProgress01 = 0;
        const msg = err instanceof Error ? err.message : String(err);
        cachedLoadStatus = msg || 'Failed to load LCG3 city';
      }
      throw err instanceof Error ? err : new Error(String(err));
    }
  })();

  return cachedAssetPromise;
}

export interface Lcg3RenderOptions {
  occlusionCulling: boolean;
  renderDistance: number;
  lcg3LodMode: Lcg3LodMode;
  lcg3LodDistance: number;
  shadowsEnabled?: boolean;
  shadowDistance?: number;
}

const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _camForward = new THREE.Vector3();
const _evalBox = new THREE.Box3();
const _proxyPos = new THREE.Vector3();
const _proxyQuat = new THREE.Quaternion();
const _proxyScale = new THREE.Vector3();
const _proxyMat = new THREE.Matrix4();
const _proxyColor = new THREE.Color();
const _initColor = new THREE.Color(0xffffff);

export function createLcg3WorldInstance(
  quality: QualityLevel,
  initialRenderOptions?: Partial<Lcg3RenderOptions>
) {
  let disposed = false;
  let currentQuality: QualityLevel = quality;
  let occlusionCullingEnabled = initialRenderOptions?.occlusionCulling ?? true;
  let renderDistanceMeters = clampLcg3RenderDistance(
    initialRenderOptions?.renderDistance ?? 350
  );
  let lcg3LodMode: Lcg3LodMode = normalizeLcg3LodMode(initialRenderOptions?.lcg3LodMode);
  let lcg3LodDistanceMeters = clampLcg3LodDistance(
    initialRenderOptions?.lcg3LodDistance ?? 140
  );
  let shadowsEnabled = Boolean(initialRenderOptions?.shadowsEnabled ?? false);

  const root = new THREE.Group();
  const cityContainer = new THREE.Group();
  root.add(cityContainer);

  // Shared lightweight instanced LOD proxy mesh for distant LCG3 city blocks beyond lcg3LodDistance
  const lodProxyGeo = new THREE.BoxGeometry(1, 1, 1);
  const lodProxyMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    fog: true,
  });
  const lodProxyMesh = new THREE.InstancedMesh(lodProxyGeo, lodProxyMat, MAX_LOD_PROXIES);
  lodProxyMesh.setColorAt(0, _initColor);
  lodProxyMesh.count = 0;
  lodProxyMesh.visible = false;
  lodProxyMesh.frustumCulled = false;
  lodProxyMesh.matrixAutoUpdate = false;
  lodProxyMesh.updateMatrix();
  root.add(lodProxyMesh);

  // Instant clean street pad shown ONLY while the 131MB GLB finishes initial decoding
  const tempPadGeo = new THREE.PlaneGeometry(180, 180);
  tempPadGeo.rotateX(-Math.PI / 2);
  const tempPadMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.88,
    metalness: 0.04,
  });
  const tempPad = new THREE.Mesh(tempPadGeo, tempPadMat);
  tempPad.position.set(0, -0.02, 0);
  tempPad.receiveShadow = true;
  root.add(tempPad);

  let asset: Lcg3CachedAsset | null = cachedAssetReady;

  const applyQualityToAsset = (loaded: Lcg3CachedAsset) => {
    const allowShadows = shadowsEnabled;
    for (let i = 0; i < loaded.entries.length; i++) {
      loaded.entries[i].mesh.receiveShadow = allowShadows;
    }
  };

  let loadReadyPromise: Promise<void>;
  if (asset) {
    tempPad.visible = false;
    applyQualityToAsset(asset);
    cityContainer.add(asset.cityRoot);
    loadReadyPromise = Promise.resolve();
  } else {
    loadReadyPromise = getOrLoadLcg3Asset().then((loaded) => {
      if (disposed) return;
      asset = loaded;
      tempPad.visible = false;
      applyQualityToAsset(loaded);
      cityContainer.add(loaded.cityRoot);
    });
  }

  const horizonBuf: HorizonOcclusionBuffer = createHorizonOcclusionBuffer(72, 1.25);
  let visibleEntries: RenderChunkEntry[] = [];
  let activeCandidates: RenderChunkEntry[] = [];
  const activeOccluders: Array<{ col: Lcg3OccluderColumn; dist: number }> = [];
  let visitStamp = 0;
  let lastCamX = NaN;
  let lastCamY = NaN;
  let lastCamZ = NaN;
  let lastFwdX = NaN;
  let lastFwdZ = NaN;
  let lastOcclusionFlag = occlusionCullingEnabled;
  let lastRenderDist = renderDistanceMeters;
  let lastLodMode: Lcg3LodMode = lcg3LodMode;
  let lastLodDist = lcg3LodDistanceMeters;

  const lodStats: LodFrameStats = {
    lod0: 0,
    lod1: 0,
    lod2: 0,
    culled: 0,
    total: 0,
    adaptiveScale: 1.0,
  };

  const setRenderOptions = (opts: Partial<Lcg3RenderOptions>) => {
    if (opts.occlusionCulling !== undefined) {
      occlusionCullingEnabled = opts.occlusionCulling;
    }
    if (opts.renderDistance !== undefined) {
      renderDistanceMeters = clampLcg3RenderDistance(opts.renderDistance);
    }
    if (opts.lcg3LodMode !== undefined) {
      lcg3LodMode = normalizeLcg3LodMode(opts.lcg3LodMode);
    }
    if (opts.lcg3LodDistance !== undefined) {
      lcg3LodDistanceMeters = clampLcg3LodDistance(opts.lcg3LodDistance);
    }
    if (opts.shadowsEnabled !== undefined && opts.shadowsEnabled !== shadowsEnabled) {
      shadowsEnabled = Boolean(opts.shadowsEnabled);
      if (asset) applyQualityToAsset(asset);
    }
    // Force re-evaluation on next sync
    lastCamX = NaN;
  };

  const getGroundHeightAt = (x: number, z: number, referenceY = 0): number => {
    if (!asset) return 0.02;
    const hit = queryLcg3GroundHeight(asset.collisionIndex, x, z, referenceY, 0.95);
    return hit.found ? hit.y + 0.02 : referenceY + 0.02;
  };

  const getCollisionIndex = (): Lcg3CollisionIndex | null => {
    return asset ? asset.collisionIndex : null;
  };

  let pendingStreamingReveals = false;

  const syncCameraOcclusion = (
    camera: THREE.Camera,
    _frameDtSec?: number,
    isSoftwareGl?: boolean
  ) => {
    if (!asset) return;

    camera.updateMatrixWorld();
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    camera.getWorldDirection(_camForward);
    const fwdLen = Math.hypot(_camForward.x, _camForward.z) || 1;
    const fwdX = _camForward.x / fwdLen;
    const fwdZ = _camForward.z / fwdLen;

    // Micro-cache if camera hasn't moved significantly, settings haven't changed,
    // and no incremental distant texture/VAO reveals are still pending
    if (
      !pendingStreamingReveals &&
      lastOcclusionFlag === occlusionCullingEnabled &&
      lastRenderDist === renderDistanceMeters &&
      lastLodMode === lcg3LodMode &&
      lastLodDist === lcg3LodDistanceMeters &&
      Math.abs(camX - lastCamX) < 0.18 &&
      Math.abs(camY - lastCamY) < 0.18 &&
      Math.abs(camZ - lastCamZ) < 0.18 &&
      fwdX * lastFwdX + fwdZ * lastFwdZ > 0.9996
    ) {
      return;
    }

    lastCamX = camX;
    lastCamY = camY;
    lastCamZ = camZ;
    lastFwdX = fwdX;
    lastFwdZ = fwdZ;
    lastOcclusionFlag = occlusionCullingEnabled;
    lastRenderDist = renderDistanceMeters;
    lastLodMode = lcg3LodMode;
    lastLodDist = lcg3LodDistanceMeters;

    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    // Hide previously visible entries first (only touches active subset)
    for (let i = 0; i < visibleEntries.length; i++) {
      visibleEntries[i].mesh.visible = false;
    }
    visibleEntries.length = 0;
    activeCandidates.length = 0;
    let proxyCount = 0;
    const pushLodProxy = (ent: RenderChunkEntry): boolean => {
      if (proxyCount >= MAX_LOD_PROXIES) return false;
      const sx = Math.max(0.4, ent.maxX - ent.minX) * (ent.isFoliage ? 0.78 : 1);
      const sy = Math.max(0.35, ent.maxY - ent.minY) * (ent.isFoliage ? 0.85 : 1);
      const sz = Math.max(0.4, ent.maxZ - ent.minZ) * (ent.isFoliage ? 0.78 : 1);
      _proxyPos.set(
        (ent.minX + ent.maxX) * 0.5,
        (ent.minY + ent.maxY) * 0.5,
        (ent.minZ + ent.maxZ) * 0.5
      );
      _proxyScale.set(sx, sy, sz);
      _proxyMat.compose(_proxyPos, _proxyQuat, _proxyScale);
      lodProxyMesh.setMatrixAt(proxyCount, _proxyMat);
      _proxyColor.setHex(ent.lodColorHex);
      lodProxyMesh.setColorAt(proxyCount, _proxyColor);
      proxyCount++;
      return true;
    };

    visitStamp = (visitStamp + 1) >>> 0;
    if (visitStamp === 0) {
      for (let i = 0; i < asset.entries.length; i++) {
        asset.entries[i].lastVisitedStamp = 0;
      }
      visitStamp = 1;
    }

    const rDist = renderDistanceMeters;
    const microPropCutoff = Math.min(rDist * 0.45, 115);
    const smallPropCutoff = Math.min(rDist * 0.65, 190);
    const gx0 = Math.max(
      0,
      Math.min(
        asset.gridCols - 1,
        Math.floor((camX - rDist - asset.gridOriginX) / RENDER_CELL_SIZE)
      )
    );
    const gx1 = Math.max(
      0,
      Math.min(
        asset.gridCols - 1,
        Math.floor((camX + rDist - asset.gridOriginX) / RENDER_CELL_SIZE)
      )
    );
    const gz0 = Math.max(
      0,
      Math.min(
        asset.gridRows - 1,
        Math.floor((camZ - rDist - asset.gridOriginZ) / RENDER_CELL_SIZE)
      )
    );
    const gz1 = Math.max(
      0,
      Math.min(
        asset.gridRows - 1,
        Math.floor((camZ + rDist - asset.gridOriginZ) / RENDER_CELL_SIZE)
      )
    );

    const gridCols = asset.gridCols;
    const gridOffsets = asset.gridOffsets;
    const gridEntries = asset.gridEntries;
    const allEntries = asset.entries;
    let culledCount = 0;

    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * gridCols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cellIdx = rowOff + gx;
        const start = gridOffsets[cellIdx];
        const end = gridOffsets[cellIdx + 1];
        for (let k = start; k < end; k++) {
          const ent = allEntries[gridEntries[k]];
          if (ent.lastVisitedStamp === visitStamp) continue;
          ent.lastVisitedStamp = visitStamp;

          // Exact closest point distance from camera to world AABB in XZ
          const nearX = Math.max(ent.minX, Math.min(ent.maxX, camX));
          const nearZ = Math.max(ent.minZ, Math.min(ent.maxZ, camZ));
          const dist = Math.hypot(nearX - camX, nearZ - camZ);
          const effectiveCutoff =
            ent.maxSpan < 4.0
              ? microPropCutoff
              : ent.maxSpan < 10.0
              ? smallPropCutoff
              : rDist;
          if (dist > effectiveCutoff) {
            culledCount++;
            continue;
          }

          _evalBox.min.set(ent.minX, ent.minY, ent.minZ);
          _evalBox.max.set(ent.maxX, ent.maxY, ent.maxZ);
          if (!_frustum.intersectsBox(_evalBox)) {
            culledCount++;
            continue;
          }

          ent.camDist = dist;
          activeCandidates.push(ent);
        }
      }
    }

    // Stream unseen distant meshes (> 80m) incrementally across frames so WebGL texture/VAO uploads never trip Chrome's GPU watchdog
    const maxNewDistantUploads = isSoftwareGl ? 64 : 110;
    let newDistantUploads = 0;
    let deferredDistantReveal = false;

    if (!occlusionCullingEnabled) {
      activeCandidates.sort((a, b) => a.camDist - b.camDist);
      for (let i = 0; i < activeCandidates.length; i++) {
        const ent = activeCandidates[i];
        const tier = resolveLcg3ChunkLodTier({
          distMeters: ent.camDist,
          lodDistanceMeters: lcg3LodDistanceMeters,
          renderDistanceMeters: rDist,
          lodMode: lcg3LodMode,
          maxSpan: ent.maxSpan,
          isGroundDeck: ent.isGroundDeck,
        });
        if (tier === 'cull') {
          continue;
        }
        if (tier === 'proxy' && pushLodProxy(ent)) {
          continue;
        }
        if (!ent.hasRendered && ent.camDist > 80) {
          if (newDistantUploads >= maxNewDistantUploads) {
            deferredDistantReveal = true;
            continue;
          }
          newDistantUploads++;
        }
        ent.hasRendered = true;
        ent.mesh.visible = true;
        visibleEntries.push(ent);
      }
      pendingStreamingReveals = deferredDistantReveal;
      lodProxyMesh.count = proxyCount;
      lodProxyMesh.visible = proxyCount > 0;
      if (proxyCount > 0) {
        lodProxyMesh.instanceMatrix.clearUpdateRanges();
        lodProxyMesh.instanceMatrix.addUpdateRange(0, proxyCount * 16);
        lodProxyMesh.instanceMatrix.needsUpdate = true;
        if (lodProxyMesh.instanceColor) {
          lodProxyMesh.instanceColor.clearUpdateRanges();
          lodProxyMesh.instanceColor.addUpdateRange(0, proxyCount * 3);
          lodProxyMesh.instanceColor.needsUpdate = true;
        }
      }
      lodStats.lod0 = visibleEntries.length;
      lodStats.lod1 = proxyCount;
      lodStats.lod2 = 0;
      lodStats.culled = allEntries.length - visibleEntries.length - proxyCount;
      lodStats.total = allEntries.length;
      return;
    }

    // 1. Stamp multi-floor solid building wall columns front-to-back into the horizon buffer
    resetHorizonOcclusionBuffer(horizonBuf);
    activeOccluders.length = 0;
    const occluderRange = Math.min(rDist, 210);
    const colsList = asset.occluderColumns;
    for (let i = 0; i < colsList.length; i++) {
      const col = colsList[i];
      const dx = col.centerX - camX;
      const dz = col.centerZ - camZ;
      const dSq = dx * dx + dz * dz;
      if (dSq > occluderRange * occluderRange) continue;
      // Forward hemisphere check
      if (dx * fwdX + dz * fwdZ < -12) continue;
      activeOccluders.push({ col, dist: Math.sqrt(dSq) });
    }
    activeOccluders.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < activeOccluders.length; i++) {
      const c = activeOccluders[i].col;
      stampOccluderIntoHorizon(
        horizonBuf,
        camX,
        camY,
        camZ,
        fwdX,
        fwdZ,
        c.minX,
        c.minY,
        c.minZ,
        c.maxX,
        c.maxY,
        c.maxZ
      );
    }

    // 2. Front-to-back sort on active mesh candidates and cull any behind solid building horizons
    activeCandidates.sort((a, b) => a.camDist - b.camDist);

    for (let i = 0; i < activeCandidates.length; i++) {
      const ent = activeCandidates[i];
      if (
        isBoxOccludedByHorizon(
          horizonBuf,
          camX,
          camY,
          camZ,
          fwdX,
          fwdZ,
          ent.minX,
          ent.minY,
          ent.minZ,
          ent.maxX,
          ent.maxY,
          ent.maxZ,
          18
        )
      ) {
        culledCount++;
        continue;
      }

      const tier = resolveLcg3ChunkLodTier({
        distMeters: ent.camDist,
        lodDistanceMeters: lcg3LodDistanceMeters,
        renderDistanceMeters: rDist,
        lodMode: lcg3LodMode,
        maxSpan: ent.maxSpan,
        isGroundDeck: ent.isGroundDeck,
      });
      if (tier === 'cull') {
        culledCount++;
        continue;
      }

      if (tier === 'proxy' && pushLodProxy(ent)) {
        stampOccluderIntoHorizon(
          horizonBuf,
          camX,
          camY,
          camZ,
          fwdX,
          fwdZ,
          ent.minX,
          ent.minY,
          ent.minZ,
          ent.maxX,
          ent.maxY,
          ent.maxZ
        );
        continue;
      }

      if (!ent.hasRendered && ent.camDist > 80) {
        if (newDistantUploads >= maxNewDistantUploads) {
          deferredDistantReveal = true;
          continue;
        }
        newDistantUploads++;
      }
      ent.hasRendered = true;
      ent.mesh.visible = true;
      visibleEntries.push(ent);

      stampOccluderIntoHorizon(
        horizonBuf,
        camX,
        camY,
        camZ,
        fwdX,
        fwdZ,
        ent.minX,
        ent.minY,
        ent.minZ,
        ent.maxX,
        ent.maxY,
        ent.maxZ
      );
    }

    pendingStreamingReveals = deferredDistantReveal;
    lodProxyMesh.count = proxyCount;
    lodProxyMesh.visible = proxyCount > 0;
    if (proxyCount > 0) {
      lodProxyMesh.instanceMatrix.clearUpdateRanges();
      lodProxyMesh.instanceMatrix.addUpdateRange(0, proxyCount * 16);
      lodProxyMesh.instanceMatrix.needsUpdate = true;
      if (lodProxyMesh.instanceColor) {
        lodProxyMesh.instanceColor.clearUpdateRanges();
        lodProxyMesh.instanceColor.addUpdateRange(0, proxyCount * 3);
        lodProxyMesh.instanceColor.needsUpdate = true;
      }
    }

    lodStats.lod0 = visibleEntries.length;
    lodStats.lod1 = proxyCount;
    lodStats.lod2 = 0;
    lodStats.culled = allEntries.length - visibleEntries.length - proxyCount;
    lodStats.total = allEntries.length;
  };

  const setEnvironment = (_env: EnvironmentAtmosphere) => {
    // Fog & sky handled by FixedGearEngine.applyMapAtmosphere
  };

  const updateAroundPlayer = (
    _playerZ: number,
    _dt: number,
    _isPlaying: boolean,
    _focusX = 0,
    _focusZ = 0
  ) => {
    // Visibility & culling are driven accurately by syncCameraOcclusion(camera)
  };

  const resetWorld = (_startZ: number, _startX = 0) => {
    lastCamX = NaN;
  };

  const dispose = () => {
    disposed = true;
    if (asset && asset.cityRoot.parent === cityContainer) {
      cityContainer.remove(asset.cityRoot);
    }
    lodProxyMesh.dispose();
    lodProxyGeo.dispose();
    lodProxyMat.dispose();
    tempPadGeo.dispose();
    tempPadMat.dispose();
  };

  return {
    root,
    getLodStats: () => lodStats,
    getGroundHeightAt,
    getCollisionIndex,
    isReady: () => asset !== null,
    hasPendingStreamingReveals: () => pendingStreamingReveals,
    getLoadProgress: getLcg3GlobalLoadState,
    waitUntilReady: () => loadReadyPromise,
    setRenderOptions,
    syncCameraOcclusion,
    setEnvironment,
    updateAroundPlayer,
    resetWorld,
    dispose,
  };
}
