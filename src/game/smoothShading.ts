import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const DEFAULT_CREASE_ANGLE_DEG = 75;
const smoothedGeometries = new WeakSet<THREE.BufferGeometry>();

export interface SmoothShadingOptions {
  /** Recompute smooth vertex normals even when the geometry already has a normal attribute. */
  forceRecomputeNormals?: boolean;
  /** Skip expensive normal recomputation when geometry already has normals. */
  skipNormalRecomputeIfPresent?: boolean;
  /** Dihedral angle threshold (degrees) below which adjacent faces share smooth normals. */
  creaseAngleDeg?: number;
}

/**
 * Ensures every material on a Mesh/Object3D uses smooth shading (`flatShading = false`).
 * Returns true if any material had `flatShading` turned off.
 */
export function ensureSmoothMaterials(material: THREE.Material | THREE.Material[] | null | undefined): boolean {
  if (!material) return false;
  const list = Array.isArray(material) ? material : [material];
  let changed = false;
  for (const mat of list) {
    if (!mat) continue;
    const shaded = mat as THREE.Material & { flatShading?: boolean };
    if (shaded.flatShading === true) {
      shaded.flatShading = false;
      mat.needsUpdate = true;
      changed = true;
    }
  }
  return changed;
}

function configureTextureColorSpace(
  tex: THREE.Texture | null | undefined,
  colorSpace: THREE.ColorSpace
): void {
  if (!tex) return;
  if (tex.colorSpace !== colorSpace) {
    tex.colorSpace = colorSpace;
    tex.needsUpdate = true;
  }
}

/**
 * Converts legacy/non-standard mesh materials (Basic, Lambert, Phong, Toon) into
 * Three.js MeshStandardMaterial and normalizes albedo, opacity/alphaMap, normalMap,
 * displacementMap, roughnessMap, metalnessMap, bumpMap, and aoMap properties.
 */
export function standardizePbrMaterial(
  mat: THREE.Material
): THREE.MeshStandardMaterial | THREE.Material {
  if ((mat.userData as Record<string, unknown> | undefined)?.skipPbrUpgrade) {
    return mat;
  }

  let std: THREE.MeshStandardMaterial;
  if (mat instanceof THREE.MeshStandardMaterial) {
    std = mat;
  } else if (
    mat instanceof THREE.MeshBasicMaterial ||
    mat instanceof THREE.MeshLambertMaterial ||
    mat instanceof THREE.MeshPhongMaterial ||
    mat instanceof THREE.MeshToonMaterial
  ) {
    const src = mat as THREE.MeshPhongMaterial &
      THREE.MeshBasicMaterial &
      THREE.MeshLambertMaterial;
    const shininess = typeof src.shininess === 'number' ? src.shininess : 30;
    const derivedRoughness =
      mat instanceof THREE.MeshPhongMaterial
        ? THREE.MathUtils.clamp(1 - Math.sqrt(Math.max(0, shininess)) / 14, 0.14, 0.92)
        : 0.48;
    std = new THREE.MeshStandardMaterial({
      name: mat.name,
      color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
      map: src.map ?? null,
      alphaMap: src.alphaMap ?? null,
      aoMap: src.aoMap ?? null,
      aoMapIntensity: src.aoMapIntensity ?? 1,
      emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: src.emissiveMap ?? null,
      emissiveIntensity: src.emissiveIntensity ?? 1,
      normalMap: src.normalMap ?? null,
      normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
      normalMapType: src.normalMapType ?? THREE.TangentSpaceNormalMap,
      bumpMap: src.bumpMap ?? null,
      bumpScale: src.bumpScale ?? 1,
      displacementMap: src.displacementMap ?? null,
      displacementScale: src.displacementScale ?? 0.02,
      displacementBias: src.displacementBias ?? 0,
      roughness: derivedRoughness,
      metalness: 0.12,
      transparent: mat.transparent,
      opacity: mat.opacity,
      alphaTest: mat.alphaTest,
      depthWrite: mat.depthWrite,
      depthTest: mat.depthTest,
      side: mat.side,
      vertexColors: mat.vertexColors,
      fog: src.fog ?? true,
      flatShading: false,
    });
    std.userData = { ...(mat.userData || {}) };
  } else {
    return mat;
  }

  configureTextureColorSpace(std.map, THREE.SRGBColorSpace);
  configureTextureColorSpace(std.emissiveMap, THREE.SRGBColorSpace);
  configureTextureColorSpace(std.normalMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.displacementMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.bumpMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.roughnessMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.metalnessMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.alphaMap, THREE.NoColorSpace);
  configureTextureColorSpace(std.aoMap, THREE.NoColorSpace);

  if (std.alphaMap && !std.transparent && std.alphaTest <= 0) {
    std.transparent = true;
    std.alphaTest = 0.02;
    std.side = THREE.DoubleSide;
  }
  if (std.flatShading) {
    std.flatShading = false;
  }
  std.needsUpdate = true;
  return std;
}

export function ensureGeometryMapsSupported(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[]
): void {
  const mats = Array.isArray(material) ? material : [material];
  let needsAoUv = false;
  let needsTangent = false;
  for (const m of mats) {
    if (m instanceof THREE.MeshStandardMaterial) {
      if (m.aoMap) needsAoUv = true;
      if (m.normalMap) needsTangent = true;
    }
  }
  if (needsAoUv && geometry.attributes.uv && !geometry.attributes.uv1) {
    geometry.setAttribute('uv1', geometry.attributes.uv);
  }
  if (
    needsTangent &&
    geometry.index &&
    geometry.attributes.uv &&
    geometry.attributes.normal &&
    !geometry.attributes.tangent
  ) {
    try {
      geometry.computeTangents();
    } catch {
      // Non-manifold / degenerate UVs safely fall back to derivative tangent frame
    }
  }
}

/**
 * Ensures every mesh in an imported/loaded hierarchy uses MeshStandardMaterial with
 * proper linear/sRGB color spaces for albedo, opacity, normal, and displacement textures.
 */
export function standardizePbrHierarchy<T extends THREE.Object3D>(root: T): T {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh.userData as Record<string, unknown> | undefined)?.skipPbrUpgrade) {
      return;
    }
    if (!mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => (m ? standardizePbrMaterial(m) : m));
    } else {
      mesh.material = standardizePbrMaterial(mesh.material);
    }
    if (mesh.geometry) {
      ensureGeometryMapsSupported(mesh.geometry, mesh.material);
    }
  });
  return root;
}

/**
 * Computes crease-aware smooth vertex normals across coincident vertex positions
 * (preserving UV seams, index buffers, and sharp >= creaseAngleDeg corners).
 */
export function computeSmoothVertexNormals(
  geometry: THREE.BufferGeometry,
  creaseAngleDeg = DEFAULT_CREASE_ANGLE_DEG
): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return;

  const indexAttr = geometry.getIndex();
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);
  if (triCount <= 0) return;

  const vertCount = posAttr.count;
  const creaseCos = Math.cos(THREE.MathUtils.degToRad(creaseAngleDeg));

  // Bucket vertices by exact quantized XYZ position (1e-5 m = 0.01 mm precision)
  // using a zero-allocation open-addressing typed-array spatial hash table.
  const vertToBucket = new Int32Array(vertCount);
  let tableSize = 64;
  const targetTableSize = vertCount * 2;
  while (tableSize < targetTableSize) {
    tableSize <<= 1;
  }
  const tableMask = tableSize - 1;
  const hashSlots = new Int32Array(tableSize).fill(-1);
  const bucketQx = new Float64Array(vertCount);
  const bucketQy = new Float64Array(vertCount);
  const bucketQz = new Float64Array(vertCount);
  let bucketCount = 0;

  for (let v = 0; v < vertCount; v++) {
    const qx = Math.round(posAttr.getX(v) * 1e5) || 0;
    const qy = Math.round(posAttr.getY(v) * 1e5) || 0;
    const qz = Math.round(posAttr.getZ(v) * 1e5) || 0;
    let h =
      (Math.imul(qx | 0, 73856093) ^
        Math.imul(qy | 0, 19349663) ^
        Math.imul(qz | 0, 83492791)) &
      tableMask;

    let b = hashSlots[h];
    while (b !== -1) {
      if (bucketQx[b] === qx && bucketQy[b] === qy && bucketQz[b] === qz) {
        break;
      }
      h = (h + 1) & tableMask;
      b = hashSlots[h];
    }
    if (b === -1) {
      b = bucketCount++;
      hashSlots[h] = b;
      bucketQx[b] = qx;
      bucketQy[b] = qy;
      bucketQz[b] = qz;
    }
    vertToBucket[v] = b;
  }

  // Compute area-weighted & unit face normals, and build linked lists:
  // 1) corners attached to each position bucket (smooths across UV seams & split vertices)
  // 2) corners attached to each vertex index (determines the vertex's reference surface normal)
  const faceWeighted = new Float32Array(triCount * 3);
  const faceUnit = new Float32Array(triCount * 3);
  const faceValid = new Uint8Array(triCount);

  const cornerCount = triCount * 3;
  const cornerTri = new Int32Array(cornerCount);
  const bucketHead = new Int32Array(bucketCount).fill(-1);
  const bucketNext = new Int32Array(cornerCount).fill(-1);
  const vertHead = new Int32Array(vertCount).fill(-1);
  const vertNext = new Int32Array(cornerCount).fill(-1);

  for (let t = 0; t < triCount; t++) {
    const c0 = t * 3;
    const i0 = indexAttr ? indexAttr.getX(c0) : c0;
    const i1 = indexAttr ? indexAttr.getX(c0 + 1) : c0 + 1;
    const i2 = indexAttr ? indexAttr.getX(c0 + 2) : c0 + 2;

    const ax = posAttr.getX(i0);
    const ay = posAttr.getY(i0);
    const az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1);
    const by = posAttr.getY(i1);
    const bz = posAttr.getZ(i1);
    const cx = posAttr.getX(i2);
    const cy = posAttr.getY(i2);
    const cz = posAttr.getZ(i2);

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;

    // Raw cross product magnitude = 2 * triangle area (area-weighted normal)
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const lenSq = nx * nx + ny * ny + nz * nz;

    const t3 = t * 3;
    if (lenSq > 1e-20) {
      const invLen = 1 / Math.sqrt(lenSq);
      faceValid[t] = 1;
      faceWeighted[t3] = nx;
      faceWeighted[t3 + 1] = ny;
      faceWeighted[t3 + 2] = nz;
      faceUnit[t3] = nx * invLen;
      faceUnit[t3 + 1] = ny * invLen;
      faceUnit[t3 + 2] = nz * invLen;
    }

    const b0 = vertToBucket[i0];
    cornerTri[c0] = t;
    bucketNext[c0] = bucketHead[b0];
    bucketHead[b0] = c0;
    vertNext[c0] = vertHead[i0];
    vertHead[i0] = c0;

    const c1 = c0 + 1;
    const b1 = vertToBucket[i1];
    cornerTri[c1] = t;
    bucketNext[c1] = bucketHead[b1];
    bucketHead[b1] = c1;
    vertNext[c1] = vertHead[i1];
    vertHead[i1] = c1;

    const c2 = c0 + 2;
    const b2 = vertToBucket[i2];
    cornerTri[c2] = t;
    bucketNext[c2] = bucketHead[b2];
    bucketHead[b2] = c2;
    vertNext[c2] = vertHead[i2];
    vertHead[i2] = c2;
  }

  const outNormals = new Float32Array(vertCount * 3);

  for (let v = 0; v < vertCount; v++) {
    // Compute reference unit normal from faces directly using this vertex index
    let rx = 0;
    let ry = 0;
    let rz = 0;
    for (let slot = vertHead[v]; slot !== -1; slot = vertNext[slot]) {
      const t = cornerTri[slot];
      if (!faceValid[t]) continue;
      const t3 = t * 3;
      rx += faceUnit[t3];
      ry += faceUnit[t3 + 1];
      rz += faceUnit[t3 + 2];
    }

    const rLenSq = rx * rx + ry * ry + rz * rz;
    if (rLenSq <= 1e-20) {
      outNormals[v * 3 + 1] = 1;
      continue;
    }
    const invRLen = 1 / Math.sqrt(rLenSq);
    rx *= invRLen;
    ry *= invRLen;
    rz *= invRLen;

    // Accumulate all faces at the same XYZ position within the crease angle threshold
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const b = vertToBucket[v];
    for (let slot = bucketHead[b]; slot !== -1; slot = bucketNext[slot]) {
      const t = cornerTri[slot];
      if (!faceValid[t]) continue;
      const t3 = t * 3;
      const dot = rx * faceUnit[t3] + ry * faceUnit[t3 + 1] + rz * faceUnit[t3 + 2];
      if (dot >= creaseCos) {
        sx += faceWeighted[t3];
        sy += faceWeighted[t3 + 1];
        sz += faceWeighted[t3 + 2];
      }
    }

    const sLenSq = sx * sx + sy * sy + sz * sz;
    const v3 = v * 3;
    if (sLenSq > 1e-20) {
      const invSLen = 1 / Math.sqrt(sLenSq);
      outNormals[v3] = sx * invSLen;
      outNormals[v3 + 1] = sy * invSLen;
      outNormals[v3 + 2] = sz * invSLen;
    } else {
      outNormals[v3] = rx;
      outNormals[v3 + 1] = ry;
      outNormals[v3 + 2] = rz;
    }
  }

  geometry.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
}

function isPolyhedronGeometry(geo: THREE.BufferGeometry): boolean {
  const t = geo.type || '';
  return (
    t === 'DodecahedronGeometry' ||
    t === 'IcosahedronGeometry' ||
    t === 'OctahedronGeometry' ||
    t === 'TetrahedronGeometry' ||
    t === 'PolyhedronGeometry'
  );
}

/**
 * Traverses any Object3D (OBJ, GLB/GLTF, Group, Mesh, InstancedMesh) and enforces
 * smooth shading on its materials and vertex normals.
 */
export function applySmoothShading<T extends THREE.Object3D>(
  root: T,
  options: SmoothShadingOptions = {}
): T {
  const force = Boolean(options.forceRecomputeNormals);
  const creaseAngleDeg = options.creaseAngleDeg ?? DEFAULT_CREASE_ANGLE_DEG;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const hadFlatMat = ensureSmoothMaterials(mesh.material);
    const geo = mesh.geometry;
    if (!geo) return;

    if (geo.type === 'BoxGeometry' || geo.type === 'PlaneGeometry') {
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      return;
    }

    const vertCount = geo.attributes.position?.count ?? 0;
    const hasNormals = Boolean(geo.attributes.normal);
    const shouldRecompute =
      force ||
      !hasNormals ||
      ((hadFlatMat || isPolyhedronGeometry(geo)) && vertCount <= 35000);

    if (shouldRecompute && !smoothedGeometries.has(geo)) {
      computeSmoothVertexNormals(geo, creaseAngleDeg);
      smoothedGeometries.add(geo);
    }
  });

  return root;
}

const MAX_CONCURRENT_IMAGE_DECODES = 4;

function isPreviewIframeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getSafeMaxEmbeddedTextureDim(): number {
  if (typeof navigator === 'undefined') return 1024;
  const inIframe = isPreviewIframeRuntime();
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (inIframe && typeof devMem === 'number' && devMem <= 4) {
    return 256;
  }
  return inIframe || isMobile ? 512 : 1024;
}

const GLTF_WEBGL_FILTERS: Record<number, THREE.TextureFilter> = {
  9728: THREE.NearestFilter,
  9729: THREE.LinearFilter,
  9984: THREE.NearestMipmapNearestFilter,
  9985: THREE.LinearMipmapNearestFilter,
  9986: THREE.NearestMipmapLinearFilter,
  9987: THREE.LinearMipmapLinearFilter,
};

const GLTF_WEBGL_WRAPPINGS: Record<number, THREE.Wrapping> = {
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
  10497: THREE.RepeatWrapping,
};

function createConcurrencyLimiter(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= limit) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active++;
    try {
      return await task();
    } finally {
      active--;
      const next = queue.shift();
      if (next) next();
    }
  };
}

/**
 * Encodes raw image bytes into a base64 data URI without overflowing the call stack.
 */
export function bytesToDataUri(bytes: Uint8Array, mimeType = 'image/png'): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    chunks.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  const binary = chunks.join('');
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return `data:${mimeType};base64,${base64}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function downscaleImageToCanvasIfNeeded(
  img: HTMLImageElement,
  maxDim: number
): HTMLImageElement | HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= maxDim && h <= maxDim) return img;
  if (typeof document === 'undefined') return img;
  const scale = maxDim / Math.max(1, w, h);
  const dstW = Math.max(1, Math.round(w * scale));
  const dstH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0, dstW, dstH);
  return canvas;
}

async function decodeEmbeddedImageToTexture(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<THREE.Texture> {
  const bytes = new Uint8Array(buffer);
  const maxDim = getSafeMaxEmbeddedTextureDim();

  if (typeof createImageBitmap === 'function' && typeof Blob === 'function') {
    try {
      const blob = new Blob([bytes], { type: mimeType });
      let bitmap = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      const longest = Math.max(bitmap.width, bitmap.height);
      if (longest > maxDim) {
        const scale = maxDim / longest;
        const resizeWidth = Math.max(1, Math.round(bitmap.width * scale));
        const resizeHeight = Math.max(1, Math.round(bitmap.height * scale));
        try {
          const resized = await createImageBitmap(bitmap, {
            resizeWidth,
            resizeHeight,
            resizeQuality: 'medium',
          });
          bitmap.close();
          bitmap = resized;
        } catch {
          // Keep original bitmap if resize options are unsupported
        }
      }
      const tex = new THREE.Texture(bitmap);
      tex.needsUpdate = true;
      return tex;
    } catch {
      // Fall through to base64 HTMLImageElement decoding
    }
  }

  if (typeof Image !== 'undefined') {
    try {
      const dataUri = bytesToDataUri(bytes, mimeType);
      const img = await loadImageElement(dataUri);
      const source = downscaleImageToCanvasIfNeeded(img, maxDim);
      const tex = new THREE.Texture(source);
      tex.needsUpdate = true;
      return tex;
    } catch {
      // Fall through to 1x1 fallback texture so GLB loading never aborts
    }
  }

  const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallback.needsUpdate = true;
  return fallback;
}

/**
 * Creates a GLTFLoader that decodes embedded bufferView textures directly in-memory
 * with bounded concurrency and a data-URI fallback, avoiding `fetch(blob:...)` failures.
 */
export function createSafeGlbLoader(
  maxConcurrentImageDecodes = isPreviewIframeRuntime() ? 1 : MAX_CONCURRENT_IMAGE_DECODES
): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const runLimited = createConcurrencyLimiter(Math.max(1, maxConcurrentImageDecodes));

  const registerSafePlugin = (pluginFactory: Parameters<GLTFLoader['register']>[0]) => {
    const internal = loader as unknown as {
      pluginCallbacks?: Array<Parameters<GLTFLoader['register']>[0]>;
    };
    if (Array.isArray(internal.pluginCallbacks)) {
      internal.pluginCallbacks.unshift(pluginFactory);
    } else {
      loader.register(pluginFactory);
    }
  };

  registerSafePlugin((parser) => {
    const sourceCache = new Map<number, Promise<THREE.Texture>>();
    const textureCache = new Map<string, Promise<THREE.Texture>>();

    const loadEmbeddedSource = (sourceIndex: number, mimeType: string): Promise<THREE.Texture> => {
      const cached = sourceCache.get(sourceIndex);
      if (cached) {
        return cached.then((tex) => {
          const cloned = tex.clone();
          cloned.needsUpdate = true;
          return cloned;
        });
      }

      const sourceDef = parser.json?.images?.[sourceIndex];
      const bufferViewIndex = sourceDef?.bufferView;
      const promise = runLimited(async () => {
        const bufferView = (await parser.getDependency(
          'bufferView',
          bufferViewIndex
        )) as ArrayBuffer;
        const tex = await decodeEmbeddedImageToTexture(bufferView, mimeType);
        tex.userData = {
          ...(tex.userData || {}),
          ...(sourceDef?.extras ? { gltfExtensions: sourceDef.extras } : {}),
          mimeType,
        };
        return tex;
      });

      sourceCache.set(sourceIndex, promise);
      return promise;
    };

    const loadTexture = (textureIndex: number): Promise<THREE.Texture> | null => {
      const json = parser.json;
      const textureDef = json?.textures?.[textureIndex];
      if (!textureDef) return null;
      if (textureDef.extensions?.KHR_texture_basisu) return null;

      const sourceIndex: number | undefined =
        textureDef.extensions?.EXT_texture_webp?.source ??
        textureDef.extensions?.EXT_texture_avif?.source ??
        textureDef.source;
      if (sourceIndex === undefined) return null;
      const sourceDef = json?.images?.[sourceIndex];
      if (!sourceDef || sourceDef.bufferView === undefined) {
        return null;
      }

      const cacheKey = `${sourceDef.bufferView}:${textureDef.sampler ?? 'default'}`;
      const existing = textureCache.get(cacheKey);
      if (existing) return existing;

      const mimeType =
        sourceDef.mimeType ||
        (textureDef.extensions?.EXT_texture_webp
          ? 'image/webp'
          : textureDef.extensions?.EXT_texture_avif
            ? 'image/avif'
            : 'image/png');
      const promise = loadEmbeddedSource(sourceIndex, mimeType).then((texture) => {
        texture.flipY = false;
        texture.name = textureDef.name || sourceDef.name || '';

        const samplers = json.samplers || {};
        const sampler = samplers[textureDef.sampler] || {};
        texture.magFilter = (GLTF_WEBGL_FILTERS[sampler.magFilter] || THREE.LinearFilter) as THREE.MagnificationTextureFilter;
        texture.minFilter = GLTF_WEBGL_FILTERS[sampler.minFilter] || THREE.LinearMipmapLinearFilter;
        texture.wrapS = GLTF_WEBGL_WRAPPINGS[sampler.wrapS] || THREE.RepeatWrapping;
        texture.wrapT = GLTF_WEBGL_WRAPPINGS[sampler.wrapT] || THREE.RepeatWrapping;
        const isCompressed = Boolean(
          (texture as THREE.Texture & { isCompressedTexture?: boolean }).isCompressedTexture
        );
        texture.generateMipmaps =
          !isCompressed &&
          texture.minFilter !== THREE.NearestFilter &&
          texture.minFilter !== THREE.LinearFilter;

        parser.associations.set(texture, { textures: textureIndex });
        return texture;
      });

      textureCache.set(cacheKey, promise);
      return promise;
    };

    return {
      name: 'APEX_SAFE_EMBEDDED_TEXTURE_LOADER',
      loadTexture,
    };
  });

  return loader;
}

export function releaseGltfParserCache(
  gltf: { parser?: unknown } | null | undefined
): void {
  if (!gltf || typeof gltf !== 'object') return;
  const parser = gltf.parser as
    | {
        cache?: { removeAll?: () => void };
        associations?: { clear?: () => void };
        json?: unknown;
      }
    | null
    | undefined;
  if (parser) {
    try {
      parser.cache?.removeAll?.();
      parser.associations?.clear?.();
      parser.json = undefined;
    } catch {
      // ignore parser cleanup errors
    }
  }
  (gltf as { parser?: unknown }).parser = undefined;
}

const modelLoadLimiter = createConcurrencyLimiter(isPreviewIframeRuntime() ? 1 : 2);

/**
 * Loads a GLB/GLTF model and automatically renders all its meshes as smooth shaded.
 */
export async function loadSmoothGlb(
  url: string,
  options: SmoothShadingOptions & {
    maxConcurrentImageDecodes?: number;
    onProgress?: (progress01: number) => void;
  } = {}
): Promise<GLTF> {
  return modelLoadLimiter(async () => {
    await MeshoptDecoder.ready;
    const loader = createSafeGlbLoader(options.maxConcurrentImageDecodes);
    const gltf = await loader.loadAsync(url, (evt) => {
      if (options.onProgress && evt.lengthComputable && evt.total > 0) {
        options.onProgress(Math.max(0.02, Math.min(0.85, (evt.loaded / evt.total) * 0.85)));
      }
    });
    options.onProgress?.(0.88);
    applySmoothShading(gltf.scene, {
      ...options,
      forceRecomputeNormals: options.forceRecomputeNormals === true,
    });
    standardizePbrHierarchy(gltf.scene);
    releaseGltfParserCache(gltf);
    options.onProgress?.(0.92);
    if (isPreviewIframeRuntime() && typeof window !== 'undefined') {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
    }
    return gltf;
  });
}

/**
 * Loads an OBJ model and automatically renders all its meshes as smooth shaded.
 */
export async function loadSmoothObj(
  url: string,
  options: SmoothShadingOptions = {}
): Promise<THREE.Group> {
  return modelLoadLimiter(async () => {
    const loader = new OBJLoader();
    const group = await loader.loadAsync(url);
    applySmoothShading(group, {
      ...options,
      forceRecomputeNormals: options.forceRecomputeNormals === true,
    });
    standardizePbrHierarchy(group);
    if (isPreviewIframeRuntime() && typeof window !== 'undefined') {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
    }
    return group;
  });
}
