import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { decodeBase64ToArrayBuffer } from './devCustomModels.ts';
import {
  estimateValueByteSize,
  getLocalAssetBlob,
  putLocalAssetBlob,
} from './localAssetCache.ts';
import type { DevHdriFormat, DevMapHdriSpec } from './devStudioTypes.ts';

export interface LoadedHdriBundle {
  key: string;
  skyTexture: THREE.CubeTexture;
  skyCubeTarget: THREE.WebGLCubeRenderTarget;
  pmremEnvTexture: THREE.Texture;
  pmremRenderTarget: THREE.WebGLRenderTarget;
  isHdrSource: boolean;
  horizonHex: number;
  width: number;
  height: number;
}

const resolvedCacheByRenderer = new WeakMap<
  THREE.WebGLRenderer,
  Map<string, LoadedHdriBundle>
>();
const pendingCacheByRenderer = new WeakMap<
  THREE.WebGLRenderer,
  Map<string, Promise<LoadedHdriBundle>>
>();
const pmremGeneratorByRenderer = new WeakMap<
  THREE.WebGLRenderer,
  THREE.PMREMGenerator
>();
const softwareGlByRenderer = new WeakMap<THREE.WebGLRenderer, boolean>();

function getResolvedMap(renderer: THREE.WebGLRenderer): Map<string, LoadedHdriBundle> {
  let map = resolvedCacheByRenderer.get(renderer);
  if (!map) {
    map = new Map();
    resolvedCacheByRenderer.set(renderer, map);
  }
  return map;
}

function getPendingMap(renderer: THREE.WebGLRenderer): Map<string, Promise<LoadedHdriBundle>> {
  let map = pendingCacheByRenderer.get(renderer);
  if (!map) {
    map = new Map();
    pendingCacheByRenderer.set(renderer, map);
  }
  return map;
}

function isRendererSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  const cached = softwareGlByRenderer.get(renderer);
  if (cached !== undefined) return cached;
  let result = false;
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    result = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    result = false;
  }
  softwareGlByRenderer.set(renderer, result);
  return result;
}

function getCachedPmremGenerator(renderer: THREE.WebGLRenderer): THREE.PMREMGenerator {
  let gen = pmremGeneratorByRenderer.get(renderer);
  if (!gen) {
    gen = new THREE.PMREMGenerator(renderer);
    gen.compileCubemapShader();
    pmremGeneratorByRenderer.set(renderer, gen);
  }
  return gen;
}

/**
 * Caps baked skybox cubemap face resolution to prevent Three.js WebGLEnvironments
 * from allocating 2048x2048x6 or 4096x4096x6 (268 MB - 1.07 GB) cubemaps for 4K/8K HDRIs.
 */
export function computeCompactSkyCubeFaceSize(
  rawHeight: number,
  isSoftwareGl: boolean
): number {
  const maxFace = isSoftwareGl ? 256 : 512;
  if (!Number.isFinite(rawHeight) || rawHeight <= 0) {
    return maxFace;
  }
  const halfH = Math.max(256, Math.round(rawHeight * 0.5));
  const pow2 = Math.pow(2, Math.floor(Math.log2(halfH)));
  return Math.max(256, Math.min(maxFace, pow2));
}

function hashQuick(str: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(str.length / 256));
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}:${(h >>> 0).toString(16)}`;
}

export function getDevHdriCacheKey(
  spec: Pick<DevMapHdriSpec, 'format' | 'payloadUrl' | 'payloadData'>
): string {
  if (spec.payloadUrl) {
    return `${spec.format}:url:${spec.payloadUrl}`;
  }
  return `${spec.format}:inline:${hashQuick(spec.payloadData || '')}`;
}

export function inferHdriFormatFromFilename(filename: string): DevHdriFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.exr')) return 'exr';
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpg';
  return 'hdr';
}

function linearHdrToSrgbByte(linear: number): number {
  const safe = Math.max(0, Number.isFinite(linear) ? linear : 0);
  // Soft ACES-like shoulder so bright HDR skies map to realistic horizon fog color
  const mapped = safe / (1 + safe * 0.85);
  const srgb = Math.pow(Math.max(0, Math.min(1, mapped)), 1 / 2.2);
  return Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

function sampleHorizonHexFromTexture(tex: THREE.Texture): {
  horizonHex: number;
  width: number;
  height: number;
} {
  const fallback = { horizonHex: 0x8fb4d8, width: 0, height: 0 };
  const img = tex.image as
    | {
        width?: number;
        height?: number;
        data?: ArrayLike<number>;
      }
    | HTMLImageElement
    | ImageBitmap
    | undefined;
  if (!img) return fallback;

  const width = Number(img.width) || 0;
  const height = Number(img.height) || 0;
  if (width <= 0 || height <= 0) return fallback;

  // 1. Float / HalfFloat / Uint8 DataTexture (from HDRLoader or EXRLoader)
  if ('data' in img && img.data && typeof img.data.length === 'number') {
    const data = img.data;
    const isHalf = data instanceof Uint16Array;
    const isFloat = data instanceof Float32Array;
    const channels = Math.max(3, Math.round(data.length / (width * height)));
    const yStart = Math.max(0, Math.floor(height * 0.44));
    const yEnd = Math.min(height - 1, Math.ceil(height * 0.54));
    const xStep = Math.max(1, Math.floor(width / 48));
    const yStep = Math.max(1, Math.floor((yEnd - yStart + 1) / 4));

    let rAcc = 0;
    let gAcc = 0;
    let bAcc = 0;
    let count = 0;

    for (let y = yStart; y <= yEnd; y += yStep) {
      for (let x = 0; x < width; x += xStep) {
        const idx = (y * width + x) * channels;
        if (idx + 2 >= data.length) continue;
        let r = data[idx];
        let g = data[idx + 1];
        let b = data[idx + 2];
        if (isHalf) {
          r = THREE.DataUtils.fromHalfFloat(r);
          g = THREE.DataUtils.fromHalfFloat(g);
          b = THREE.DataUtils.fromHalfFloat(b);
        } else if (!isFloat) {
          r /= 255;
          g /= 255;
          b /= 255;
        }
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
          rAcc += Math.min(8, Math.max(0, r));
          gAcc += Math.min(8, Math.max(0, g));
          bAcc += Math.min(8, Math.max(0, b));
          count++;
        }
      }
    }
    if (count > 0) {
      const rByte = linearHdrToSrgbByte(rAcc / count);
      const gByte = linearHdrToSrgbByte(gAcc / count);
      const bByte = linearHdrToSrgbByte(bAcc / count);
      return {
        horizonHex: (rByte << 16) | (gByte << 8) | bByte,
        width,
        height,
      };
    }
    return { horizonHex: 0x8fb4d8, width, height };
  }

  // 2. Standard HTMLImageElement / ImageBitmap (PNG / JPG / WEBP)
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img as CanvasImageSource, 0, 0, 64, 32);
        const px = ctx.getImageData(0, 14, 64, 4).data;
        let rAcc = 0;
        let gAcc = 0;
        let bAcc = 0;
        const n = px.length / 4;
        for (let i = 0; i < px.length; i += 4) {
          rAcc += px[i];
          gAcc += px[i + 1];
          bAcc += px[i + 2];
        }
        if (n > 0) {
          const rByte = Math.round(rAcc / n);
          const gByte = Math.round(gAcc / n);
          const bByte = Math.round(bAcc / n);
          return {
            horizonHex: (rByte << 16) | (gByte << 8) | bByte,
            width,
            height,
          };
        }
      }
    } catch {
      // ignore canvas read errors
    }
  }

  return { horizonHex: 0x8fb4d8, width, height };
}

async function loadEquirectTextureFromUrl(
  url: string,
  format: DevHdriFormat
): Promise<THREE.Texture> {
  if (format === 'hdr') {
    const loader = new HDRLoader();
    const tex = await loader.loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
  if (format === 'exr') {
    const loader = new EXRLoader();
    const tex = await loader.loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
  const loader = new THREE.TextureLoader();
  const tex = await loader.loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function bakeCompactSkyCubeTarget(
  renderer: THREE.WebGLRenderer,
  rawEquirectTexture: THREE.Texture,
  faceSize: number
): THREE.WebGLCubeRenderTarget {
  rawEquirectTexture.generateMipmaps = false;
  rawEquirectTexture.minFilter = THREE.LinearFilter;
  rawEquirectTexture.magFilter = THREE.LinearFilter;

  const cubeTarget = new THREE.WebGLCubeRenderTarget(faceSize, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const geo = new THREE.BoxGeometry(5, 5, 5);
  const mat = new THREE.ShaderMaterial({
    name: 'CompactSkyCubeBake',
    uniforms: {
      tEquirect: { value: rawEquirectTexture },
    },
    vertexShader: `
      varying vec3 vWorldDirection;
      void main() {
        vWorldDirection = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tEquirect;
      varying vec3 vWorldDirection;
      #include <common>
      void main() {
        vec3 direction = normalize(vWorldDirection);
        vec2 sampleUV = equirectUv(direction);
        gl_FragColor = texture2D(tEquirect, sampleUV);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  const cubeCam = new THREE.CubeCamera(0.5, 20, cubeTarget);
  cubeCam.update(renderer, mesh);
  geo.dispose();
  mat.dispose();
  return cubeTarget;
}

function buildBundleFromTexture(
  renderer: THREE.WebGLRenderer,
  key: string,
  rawSkyTexture: THREE.Texture,
  format: DevHdriFormat
): LoadedHdriBundle {
  const { horizonHex, width, height } = sampleHorizonHexFromTexture(rawSkyTexture);
  const faceSize = computeCompactSkyCubeFaceSize(
    height,
    isRendererSoftwareGl(renderer)
  );
  const skyCubeTarget = bakeCompactSkyCubeTarget(renderer, rawSkyTexture, faceSize);

  const pmrem = getCachedPmremGenerator(renderer);
  const envRt = pmrem.fromCubemap(skyCubeTarget.texture);

  // Immediately release the giant 4K/8K equirectangular GPU texture & ImageBitmap
  const rawImg = rawSkyTexture.image as { close?: () => void } | undefined;
  rawSkyTexture.dispose();
  if (rawImg && typeof rawImg.close === 'function') {
    try {
      rawImg.close();
    } catch {
      // ignore
    }
  }

  return {
    key,
    skyTexture: skyCubeTarget.texture,
    skyCubeTarget,
    pmremEnvTexture: envRt.texture,
    pmremRenderTarget: envRt,
    isHdrSource: format === 'hdr' || format === 'exr',
    horizonHex,
    width,
    height,
  };
}

const MAX_CACHED_HDRI_BUNDLES = 3;

function storeHdriBundleWithEviction(
  resolved: Map<string, LoadedHdriBundle>,
  key: string,
  bundle: LoadedHdriBundle
): void {
  if (resolved.has(key)) {
    resolved.delete(key);
  }
  resolved.set(key, bundle);
  while (resolved.size > MAX_CACHED_HDRI_BUNDLES) {
    const oldestKey = resolved.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = resolved.get(oldestKey);
    resolved.delete(oldestKey);
    if (evicted) {
      evicted.skyCubeTarget.dispose();
      evicted.pmremRenderTarget.dispose();
    }
  }
}

export function getCachedDevHdriBundle(
  renderer: THREE.WebGLRenderer,
  spec: Pick<DevMapHdriSpec, 'format' | 'payloadUrl' | 'payloadData'>
): LoadedHdriBundle | null {
  const key = getDevHdriCacheKey(spec);
  return getResolvedMap(renderer).get(key) ?? null;
}

export async function loadDevHdriBundle(
  renderer: THREE.WebGLRenderer,
  spec: Pick<DevMapHdriSpec, 'format' | 'payloadUrl' | 'payloadData'>
): Promise<LoadedHdriBundle> {
  const key = getDevHdriCacheKey(spec);
  const resolved = getResolvedMap(renderer);
  const hit = resolved.get(key);
  if (hit) return hit;

  const pending = getPendingMap(renderer);
  const existingPromise = pending.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<LoadedHdriBundle> => {
    let skyTexture: THREE.Texture;
    if (spec.payloadData) {
      const trimmed = spec.payloadData.trim();
      if (trimmed.startsWith('data:')) {
        if (spec.format === 'hdr' || spec.format === 'exr') {
          const buf = decodeBase64ToArrayBuffer(trimmed);
          const blobUrl = URL.createObjectURL(new Blob([buf]));
          try {
            skyTexture = await loadEquirectTextureFromUrl(blobUrl, spec.format);
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        } else {
          skyTexture = await loadEquirectTextureFromUrl(trimmed, spec.format);
        }
      } else {
        const buf = decodeBase64ToArrayBuffer(trimmed);
        const mime =
          spec.format === 'png'
            ? 'image/png'
            : spec.format === 'jpg'
            ? 'image/jpeg'
            : spec.format === 'webp'
            ? 'image/webp'
            : 'application/octet-stream';
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
        try {
          skyTexture = await loadEquirectTextureFromUrl(blobUrl, spec.format);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      }
    } else if (spec.payloadUrl) {
      const cached = await getLocalAssetBlob(spec.payloadUrl);
      if (cached?.payload) {
        const blobUrl = URL.createObjectURL(new Blob([cached.payload]));
        try {
          skyTexture = await loadEquirectTextureFromUrl(blobUrl, spec.format);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      } else {
        const res = await fetch(spec.payloadUrl);
        if (!res.ok) {
          throw new Error(`Failed to fetch HDRI asset (HTTP ${res.status})`);
        }
        const buf = await res.arrayBuffer();
        await putLocalAssetBlob({
          blobKey: spec.payloadUrl,
          format: 'binary',
          payload: buf,
          byteSize: estimateValueByteSize(buf),
          versionTag: spec.payloadUrl,
          savedAt: new Date().toISOString(),
        }).catch(() => {});
        const blobUrl = URL.createObjectURL(new Blob([buf]));
        try {
          skyTexture = await loadEquirectTextureFromUrl(blobUrl, spec.format);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      }
    } else {
      throw new Error('HDRI spec has no payloadData or payloadUrl.');
    }

    const bundle = buildBundleFromTexture(renderer, key, skyTexture, spec.format);
    storeHdriBundleWithEviction(resolved, key, bundle);
    return bundle;
  })();

  pending.set(key, task);
  try {
    return await task;
  } finally {
    pending.delete(key);
  }
}

export async function preloadHdriFileIntoRendererCache(
  renderer: THREE.WebGLRenderer,
  file: File,
  spec: Pick<DevMapHdriSpec, 'format' | 'payloadUrl' | 'payloadData'>
): Promise<LoadedHdriBundle> {
  const key = getDevHdriCacheKey(spec);
  const resolved = getResolvedMap(renderer);
  const existing = resolved.get(key);
  if (existing) return existing;

  const blobUrl = URL.createObjectURL(file);
  try {
    const skyTexture = await loadEquirectTextureFromUrl(blobUrl, spec.format);
    const bundle = buildBundleFromTexture(renderer, key, skyTexture, spec.format);
    storeHdriBundleWithEviction(resolved, key, bundle);
    return bundle;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function disposeRendererHdriCache(renderer: THREE.WebGLRenderer): void {
  const resolved = resolvedCacheByRenderer.get(renderer);
  if (resolved) {
    for (const bundle of resolved.values()) {
      bundle.skyCubeTarget.dispose();
      bundle.pmremRenderTarget.dispose();
    }
    resolved.clear();
  }
  const pmrem = pmremGeneratorByRenderer.get(renderer);
  if (pmrem) {
    pmrem.dispose();
    pmremGeneratorByRenderer.delete(renderer);
  }
}
