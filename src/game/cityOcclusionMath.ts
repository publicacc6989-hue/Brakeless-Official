/**
 * Pure-math visibility, hierarchical frustum culling, conservative 2D Software
 * Hi-Z occlusion culling, and off-screen chunk streaming helpers for the City map.
 *
 * Zero Three.js imports and zero hot-path heap allocations so culling stays
 * sub-millisecond and deterministically unit-testable in Node.
 */

export type CityChunkState = 'unloaded' | 'fetching' | 'staged' | 'mounted';
export type CityChunkAction = 'fetch' | 'mount' | 'evict' | 'defer' | 'keep';
export type CityMaterialSurface = 'tree' | 'foliage-ground' | 'glass' | 'metal' | 'road' | 'masonry';
export type CitySkyMood = 'day' | 'golden' | 'dusk' | 'night' | 'rain';
export type CityPolyHavenSlot =
  | 'asphalt'
  | 'concreteLayers'
  | 'brushedConcrete'
  | 'concretePavers'
  | 'concreteTiles'
  | 'cobblestone'
  | 'redBrick'
  | 'grass'
  | 'bark';
export type CityPolyHavenMode =
  | 'road-plain'
  | 'road-marked'
  | 'road-bike-lane'
  | 'planar'
  | 'triplanar';

export interface CityPolyHavenOverride {
  slot: CityPolyHavenSlot;
  mode: CityPolyHavenMode;
  worldFreq: number;
  macroFreq?: number;
  tint: readonly [number, number, number];
  normalStrength: number;
  baseRoughness: number;
  wetRoughness?: number;
  envMapIntensity: number;
  usesOriginalMapAsMask: boolean;
}

/**
 * Uniform scale factor applied to the raw Driving School 2016 NYC GLB chunks.
 * Raw driving lanes and red bus/bike lanes (`t_80` / `t_79`) are ~4.37m wide;
 * at 0.78x they become ~3.41m (real NYC avenue lane width), the 7.8m overpass
 * soffit scales to ~6.08m (deck 8.67m), parked sedans stay ~1.84–1.93m wide,
 * and traffic lights/storefronts/trees remain naturally proportioned around a
 * 700c bike and rider.
 */
export const CITY_WORLD_SCALE = 0.78;
export const CITY_RAW_BIKE_LANE_WIDTH_M = 4.37;
export const CITY_SPAWN_X = Number((4.8 * CITY_WORLD_SCALE).toFixed(3));
export const CITY_BIKE_LANE_CENTER_X = Number((13.815 * CITY_WORLD_SCALE).toFixed(3));

/** Requested opacity for all tree/foliage textures on the City map. */
export const CITY_TREE_OPACITY = 0.999;

/** Alpha cutout threshold for City foliage cards so leaf silhouettes discard cleanly in the opaque pass. */
export const CITY_FOLIAGE_ALPHA_TEST = 0.36;

/** Texture indices (t_87..t_98) verified via atlas inspection as trees, foliage, leaves, bushes & bark. */
export const CITY_TREE_TEXTURE_INDICES: ReadonlySet<number> = new Set([
  87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98,
]);

const CITY_GLASS_TEXTURE_INDICES: ReadonlySet<number> = new Set([
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 20, 23,
]);

const CITY_METAL_TEXTURE_INDICES: ReadonlySet<number> = new Set([
  24, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 56, 63, 67, 69, 70, 71, 72,
]);

const CITY_ROAD_TEXTURE_INDICES: ReadonlySet<number> = new Set([
  28, 76, 77, 78, 79, 80, 81, 82, 83, 84,
]);

const CITY_GROUND_FOLIAGE_INDICES: ReadonlySet<number> = new Set([27, 32, 53]);

const ROAD_MARKED_OVERRIDE: CityPolyHavenOverride = {
  slot: 'asphalt',
  mode: 'road-marked',
  worldFreq: 0.28,
  macroFreq: 0.082,
  tint: [0.42, 0.43, 0.46],
  normalStrength: 0.96,
  baseRoughness: 0.84,
  wetRoughness: 0.26,
  envMapIntensity: 0.58,
  usesOriginalMapAsMask: true,
};

const ROAD_PLAIN_OVERRIDE: CityPolyHavenOverride = {
  ...ROAD_MARKED_OVERRIDE,
  mode: 'road-plain',
  usesOriginalMapAsMask: false,
};

const ROAD_BIKE_LANE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'asphalt',
  mode: 'road-bike-lane',
  worldFreq: 0.28,
  macroFreq: 0.082,
  tint: [0.22, 0.052, 0.048],
  normalStrength: 0.78,
  baseRoughness: 0.8,
  wetRoughness: 0.28,
  envMapIntensity: 0.52,
  usesOriginalMapAsMask: false,
};

const DARK_ASPHALT_OVERRIDE: CityPolyHavenOverride = {
  slot: 'asphalt',
  mode: 'planar',
  worldFreq: 0.22,
  tint: [0.42, 0.43, 0.46],
  normalStrength: 0.68,
  baseRoughness: 0.88,
  envMapIntensity: 0.44,
  usesOriginalMapAsMask: false,
};

const OVERPASS_CONCRETE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'concreteLayers',
  mode: 'triplanar',
  worldFreq: 0.22,
  tint: [1.14, 1.13, 1.09],
  normalStrength: 0.84,
  baseRoughness: 0.89,
  envMapIntensity: 0.46,
  usesOriginalMapAsMask: false,
};

const PLAZA_CONCRETE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'brushedConcrete',
  mode: 'triplanar',
  worldFreq: 0.28,
  tint: [1.12, 1.11, 1.08],
  normalStrength: 0.54,
  baseRoughness: 0.88,
  envMapIntensity: 0.42,
  usesOriginalMapAsMask: false,
};

const WALL_CONCRETE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'brushedConcrete',
  mode: 'triplanar',
  worldFreq: 0.26,
  tint: [1.04, 1.04, 1.02],
  normalStrength: 0.52,
  baseRoughness: 0.89,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const CURB_CONCRETE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'brushedConcrete',
  mode: 'triplanar',
  worldFreq: 0.72,
  tint: [1.08, 1.07, 1.04],
  normalStrength: 0.66,
  baseRoughness: 0.86,
  envMapIntensity: 0.44,
  usesOriginalMapAsMask: false,
};

const SIDEWALK_PAVERS_OVERRIDE: CityPolyHavenOverride = {
  slot: 'concretePavers',
  mode: 'planar',
  worldFreq: 0.36,
  tint: [1.04, 1.02, 0.98],
  normalStrength: 0.95,
  baseRoughness: 0.86,
  envMapIntensity: 0.44,
  usesOriginalMapAsMask: false,
};

const SIDEWALK_TILES_OVERRIDE: CityPolyHavenOverride = {
  slot: 'concreteTiles',
  mode: 'planar',
  worldFreq: 0.22,
  tint: [0.88, 0.87, 0.85],
  normalStrength: 0.78,
  baseRoughness: 0.88,
  envMapIntensity: 0.42,
  usesOriginalMapAsMask: false,
};

const CONCRETE_BLOCK_OVERRIDE: CityPolyHavenOverride = {
  slot: 'concreteTiles',
  mode: 'triplanar',
  worldFreq: 0.34,
  tint: [1.08, 1.07, 1.04],
  normalStrength: 0.64,
  baseRoughness: 0.9,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const PLAZA_COBBLE_OVERRIDE: CityPolyHavenOverride = {
  slot: 'cobblestone',
  mode: 'planar',
  worldFreq: 0.34,
  tint: [0.98, 0.96, 0.92],
  normalStrength: 0.8,
  baseRoughness: 0.87,
  envMapIntensity: 0.44,
  usesOriginalMapAsMask: false,
};

const STONE_WALL_OVERRIDE: CityPolyHavenOverride = {
  slot: 'cobblestone',
  mode: 'triplanar',
  worldFreq: 0.4,
  tint: [0.96, 0.93, 0.87],
  normalStrength: 0.78,
  baseRoughness: 0.9,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const RED_BRICK_OVERRIDE: CityPolyHavenOverride = {
  slot: 'redBrick',
  mode: 'triplanar',
  worldFreq: 0.46,
  tint: [1.02, 0.98, 0.95],
  normalStrength: 0.82,
  baseRoughness: 0.9,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const TAN_BRICK_OVERRIDE: CityPolyHavenOverride = {
  slot: 'redBrick',
  mode: 'triplanar',
  worldFreq: 0.46,
  tint: [1.2, 1.1, 0.86],
  normalStrength: 0.78,
  baseRoughness: 0.9,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const VERGE_GRASS_OVERRIDE: CityPolyHavenOverride = {
  slot: 'grass',
  mode: 'planar',
  worldFreq: 0.28,
  tint: [0.94, 1.08, 0.82],
  normalStrength: 0.48,
  baseRoughness: 0.94,
  envMapIntensity: 0.38,
  usesOriginalMapAsMask: false,
};

const PARK_GRASS_OVERRIDE: CityPolyHavenOverride = {
  slot: 'grass',
  mode: 'planar',
  worldFreq: 0.3,
  tint: [0.78, 1.18, 0.72],
  normalStrength: 0.48,
  baseRoughness: 0.94,
  envMapIntensity: 0.38,
  usesOriginalMapAsMask: false,
};

const TREE_BARK_OVERRIDE: CityPolyHavenOverride = {
  slot: 'bark',
  mode: 'triplanar',
  worldFreq: 0.52,
  tint: [0.96, 0.91, 0.85],
  normalStrength: 0.82,
  baseRoughness: 0.94,
  envMapIntensity: 0.4,
  usesOriginalMapAsMask: false,
};

const CITY_POLYHAVEN_OVERRIDES: Readonly<Record<number, CityPolyHavenOverride>> = {
  // Roads (asphalt_04 1K with mask-preserved white lane markings & red bike lane)
  76: ROAD_MARKED_OVERRIDE,
  78: ROAD_MARKED_OVERRIDE,
  80: ROAD_MARKED_OVERRIDE,
  81: ROAD_MARKED_OVERRIDE,
  82: ROAD_MARKED_OVERRIDE,
  83: ROAD_MARKED_OVERRIDE,
  77: ROAD_PLAIN_OVERRIDE,
  84: ROAD_PLAIN_OVERRIDE,
  79: ROAD_BIKE_LANE_OVERRIDE,
  33: DARK_ASPHALT_OVERRIDE,
  // Overpass & bridge concrete (concrete_layers 1K)
  26: OVERPASS_CONCRETE_OVERRIDE,
  59: OVERPASS_CONCRETE_OVERRIDE,
  // Architectural / plaza concrete & curbs (brushed_concrete 1K)
  15: WALL_CONCRETE_OVERRIDE,
  18: WALL_CONCRETE_OVERRIDE,
  34: PLAZA_CONCRETE_OVERRIDE,
  49: WALL_CONCRETE_OVERRIDE,
  68: WALL_CONCRETE_OVERRIDE,
  74: CURB_CONCRETE_OVERRIDE,
  // Sidewalks, interlocking pavers, blocks & plaza cobbles
  75: SIDEWALK_PAVERS_OVERRIDE,
  86: SIDEWALK_TILES_OVERRIDE,
  16: CONCRETE_BLOCK_OVERRIDE,
  21: CONCRETE_BLOCK_OVERRIDE,
  85: PLAZA_COBBLE_OVERRIDE,
  25: STONE_WALL_OVERRIDE,
  // Brick facades
  19: RED_BRICK_OVERRIDE,
  22: TAN_BRICK_OVERRIDE,
  // Park grass & tree bark
  27: VERGE_GRASS_OVERRIDE,
  32: PARK_GRASS_OVERRIDE,
  89: TREE_BARK_OVERRIDE,
  91: TREE_BARK_OVERRIDE,
};

export function getCityPolyHavenOverride(texIdx: number): CityPolyHavenOverride | null {
  return CITY_POLYHAVEN_OVERRIDES[texIdx] ?? null;
}

export function isCityTreeTextureIndex(texIdx: number): boolean {
  return CITY_TREE_TEXTURE_INDICES.has(texIdx);
}

export function isCityFoliageCutoutTextureIndex(texIdx: number): boolean {
  return CITY_TREE_TEXTURE_INDICES.has(texIdx) && getCityPolyHavenOverride(texIdx) === null;
}

export function classifyCityMaterialSurface(texIdx: number): CityMaterialSurface {
  if (CITY_TREE_TEXTURE_INDICES.has(texIdx)) return 'tree';
  if (CITY_GROUND_FOLIAGE_INDICES.has(texIdx)) return 'foliage-ground';
  if (CITY_GLASS_TEXTURE_INDICES.has(texIdx)) return 'glass';
  if (CITY_METAL_TEXTURE_INDICES.has(texIdx)) return 'metal';
  if (CITY_ROAD_TEXTURE_INDICES.has(texIdx)) return 'road';
  return 'masonry';
}

/**
 * Maps the user's global render-distance slider onto the scaled City world
 * so ~3-4 blocks remain visible without pulling all 87 chunks at once.
 */
export function computeCityEffectiveRenderDistance(
  rawRenderDistance: number,
  isLowEnd = false
): number {
  const clamped = clampCityRenderDistance(rawRenderDistance, isLowEnd);
  return Math.max(160, Math.round(clamped * (isLowEnd ? 0.78 : 0.88)));
}

export function resolveCitySkyMood(timeMinutes: number, weather: string): CitySkyMood {
  const m = Number.isFinite(timeMinutes) ? ((Math.round(timeMinutes) % 1440) + 1440) % 1440 : 840;
  if (m < 310 || m >= 1130) return 'night';
  if (weather === 'rain') return 'rain';
  if ((m >= 310 && m < 380) || (m >= 1065 && m < 1130)) return 'dusk';
  if ((m >= 380 && m < 470) || (m >= 975 && m < 1065)) return 'golden';
  return 'day';
}

/**
 * Computes a normalized vector pointing toward the City sun/moon.
 * Positioned forward-right along the spawn avenue (-Z) at ~27° elevation around 2 PM
 * so sunrays stream past skyscrapers and shadows cut diagonally across the road.
 */
export function computeCitySunDirection(
  timeMinutes: number,
  out: { x: number; y: number; z: number }
): void {
  const m = Number.isFinite(timeMinutes) ? ((timeMinutes % 1440) + 1440) % 1440 : 840;
  // Night moon stays softly elevated forward-right for gentle rim & shadows
  if (m < 310 || m >= 1130) {
    const len = Math.hypot(0.28, 0.56, -0.78);
    out.x = 0.28 / len;
    out.y = 0.56 / len;
    out.z = -0.78 / len;
    return;
  }
  // Daylight arc: 05:10 (310) -> 18:50 (1130)
  const dayT = Math.max(0, Math.min(1, (m - 310) / (1130 - 310)));
  // Keep azimuth sweeping gracefully across the forward skyline gap (-Z)
  const az = -0.38 + dayT * 0.72; // radians around -Z (~+0.085 rad at 2 PM)
  const elevPeak = 0.44; // ~25° at midday (~23.5° at 2 PM, framed above the overpass)
  const elevMin = 0.18;  // ~10° at dawn/dusk (dramatic golden rays without clipping)
  const elev = elevMin + Math.sin(dayT * Math.PI) * (elevPeak - elevMin);
  const cosE = Math.cos(elev);
  out.x = Math.sin(az) * cosE;
  out.y = Math.sin(elev);
  out.z = -Math.cos(az) * cosE;
}

export function snapValueToStep(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 1e-6) return value;
  return Math.round(value / step) * step;
}

export interface CityAabb {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface CityStreamingRadii {
  renderDistance: number;
  detailDistance: number;
  loadRadius: number;
  unloadRadius: number;
  emergencyRadius: number;
}

export interface CityFogParams {
  fogNear: number;
  fogFar: number;
  cameraFar: number;
  renderDistance: number;
}

export function clampCityRenderDistance(renderDistance: number, isLowEnd = false): number {
  const maxRd = isLowEnd ? 400 : 600;
  if (!Number.isFinite(renderDistance)) return isLowEnd ? 280 : 350;
  return Math.max(160, Math.min(maxRd, Math.round(renderDistance)));
}

export function computeCityFogParams(renderDistance: number, isLowEnd = false): CityFogParams {
  const rd = clampCityRenderDistance(renderDistance, isLowEnd);
  return {
    fogNear: Math.round(rd * 0.72),
    fogFar: Math.round(rd * 1.02),
    cameraFar: Math.max(300, rd + 80),
    renderDistance: rd,
  };
}

export function computeCityStreamingRadii(
  renderDistance: number,
  isLowEnd = false
): CityStreamingRadii {
  const rd = clampCityRenderDistance(renderDistance, isLowEnd);
  const detailDistance = Math.min(Math.round(rd * (isLowEnd ? 0.56 : 0.72)), isLowEnd ? 140 : 250);
  const loadRadius = rd + (isLowEnd ? 60 : 120);
  const unloadRadius = loadRadius + (isLowEnd ? 100 : 160);
  const emergencyRadius = Math.max(85, Math.min(125, Math.round(rd * 0.36)));
  return {
    renderDistance: rd,
    detailDistance,
    loadRadius,
    unloadRadius,
    emergencyRadius,
  };
}

/**
 * Exact 2D Euclidean distance from point (x, z) to an AABB's XZ footprint (0 if inside).
 */
export function distanceToAabbXZ(
  x: number,
  z: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): number {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

/**
 * Extracts 6 normalized inward-pointing frustum planes from a column-major
 * projection * view-inverse matrix (Gribb-Hartmann method).
 *
 * `out` must have length >= 24 (6 planes * [nx, ny, nz, d]).
 * `marginMeters` expands each plane outward by the given world distance
 * (used to pad the screen-guard frustum for off-screen chunk loading).
 */
export function extractFrustumPlanes(
  m: ArrayLike<number>,
  out: Float32Array,
  marginMeters = 0
): void {
  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
  const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
  const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
  const m12 = m[12], m13 = m[13], m14 = m[14], m15 = m[15];

  const writePlane = (idx: number, a: number, b: number, c: number, d: number) => {
    const len = Math.hypot(a, b, c);
    const inv = len > 1e-12 ? 1 / len : 0;
    const o = idx * 4;
    out[o] = a * inv;
    out[o + 1] = b * inv;
    out[o + 2] = c * inv;
    out[o + 3] = d * inv + marginMeters;
  };

  // Left, Right, Bottom, Top, Near, Far
  writePlane(0, m3 + m0, m7 + m4, m11 + m8, m15 + m12);
  writePlane(1, m3 - m0, m7 - m4, m11 - m8, m15 - m12);
  writePlane(2, m3 + m1, m7 + m5, m11 + m9, m15 + m13);
  writePlane(3, m3 - m1, m7 - m5, m11 - m9, m15 - m13);
  writePlane(4, m3 + m2, m7 + m6, m11 + m10, m15 + m14);
  writePlane(5, m3 - m2, m7 - m6, m11 - m10, m15 - m14);
}

/**
 * Coarse bounding-sphere frustum test (stage 2 in hierarchical culling).
 */
export function testSphereFrustum(
  planes: Float32Array,
  cx: number,
  cy: number,
  cz: number,
  radius: number
): boolean {
  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    const dist = planes[o] * cx + planes[o + 1] * cy + planes[o + 2] * cz + planes[o + 3];
    if (dist < -radius) return false;
  }
  return true;
}

/**
 * Frame-coherent AABB vs frustum test using the positive vertex (p-vertex)
 * optimization and cached `lastRejectPlane` (tests the plane that culled this
 * box last frame first).
 *
 * Returns `-1` when visible (inside or intersecting), or the rejecting plane
 * index `0..5` when completely outside.
 */
export function testAabbFrustumCoherent(
  planes: Float32Array,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  lastRejectPlane = -1
): number {
  if (lastRejectPlane >= 0 && lastRejectPlane < 6) {
    const o = lastRejectPlane * 4;
    const nx = planes[o];
    const ny = planes[o + 1];
    const nz = planes[o + 2];
    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    if (nx * px + ny * py + nz * pz + planes[o + 3] < 0) {
      return lastRejectPlane;
    }
  }

  for (let i = 0; i < 6; i++) {
    if (i === lastRejectPlane) continue;
    const o = i * 4;
    const nx = planes[o];
    const ny = planes[o + 1];
    const nz = planes[o + 2];
    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    if (nx * px + ny * py + nz * pz + planes[o + 3] < 0) {
      return i;
    }
  }

  return -1;
}

/**
 * Conservative 2D Software Hi-Z Depth Pyramid for zero-latency occlusion culling.
 *
 * - Rasterizes only texels 100% enclosed inside a front-facing occluder quad,
 *   writing the farthest vertex depth of that quad (so it never over-occludes).
 * - Downsamples each mip with `Math.max` using `ceil(dim / 2)` so NPOT levels
 *   cover every base-level texel via simple `coord >> level` indexing.
 * - Queries expand candidate AABB bounds outward and test nearest vertex depth
 *   against a max `2x2` region in the coarsest matching mip.
 */
export interface HiZOcclusionBuffer {
  width: number;
  height: number;
  levels: Float32Array[];
  widths: number[];
  heights: number[];
  hasOccluders: boolean;
  rasterizedCount: number;
  dirtyPyramid: boolean;
}

export const HIZ_FAR_DEPTH = 1e9;
const OCCLUDER_NEAR_CLIP_W = 0.25;
const OCCLUDER_DEPTH_BIAS_M = 0.25;

export function createHiZBuffer(width = 64, height = 36): HiZOcclusionBuffer {
  const levels: Float32Array[] = [];
  const widths: number[] = [];
  const heights: number[] = [];
  let w = Math.max(2, Math.floor(width));
  let h = Math.max(2, Math.floor(height));

  while (true) {
    const arr = new Float32Array(w * h);
    arr.fill(HIZ_FAR_DEPTH);
    levels.push(arr);
    widths.push(w);
    heights.push(h);
    if (w === 1 && h === 1) break;
    w = Math.ceil(w / 2);
    h = Math.ceil(h / 2);
  }

  return {
    width: widths[0],
    height: heights[0],
    levels,
    widths,
    heights,
    hasOccluders: false,
    rasterizedCount: 0,
    dirtyPyramid: false,
  };
}

export function clearHiZBuffer(buf: HiZOcclusionBuffer): void {
  buf.levels[0].fill(HIZ_FAR_DEPTH);
  buf.hasOccluders = false;
  buf.rasterizedCount = 0;
  buf.dirtyPyramid = false;
}

// Scratch buffers for quad projection (avoids per-call allocations)
const _qx = new Float64Array(4);
const _qy = new Float64Array(4);

function rasterizeConservativeQuad(
  buf: HiZOcclusionBuffer,
  m: ArrayLike<number>,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number
): boolean {
  const m0 = m[0], m1 = m[1], m3 = m[3];
  const m4 = m[4], m5 = m[5], m7 = m[7];
  const m8 = m[8], m9 = m[9], m11 = m[11];
  const m12 = m[12], m13 = m[13], m15 = m[15];

  const halfW = buf.width * 0.5;
  const halfH = buf.height * 0.5;

  const vw0 = m3 * ax + m7 * ay + m11 * az + m15;
  if (vw0 <= OCCLUDER_NEAR_CLIP_W) return false;
  const vw1 = m3 * bx + m7 * by + m11 * bz + m15;
  if (vw1 <= OCCLUDER_NEAR_CLIP_W) return false;
  const vw2 = m3 * cx + m7 * cy + m11 * cz + m15;
  if (vw2 <= OCCLUDER_NEAR_CLIP_W) return false;
  const vw3 = m3 * dx + m7 * dy + m11 * dz + m15;
  if (vw3 <= OCCLUDER_NEAR_CLIP_W) return false;

  const vx0 = m0 * ax + m4 * ay + m8 * az + m12;
  const vy0 = m1 * ax + m5 * ay + m9 * az + m13;
  const vx1 = m0 * bx + m4 * by + m8 * bz + m12;
  const vy1 = m1 * bx + m5 * by + m9 * bz + m13;
  const vx2 = m0 * cx + m4 * cy + m8 * cz + m12;
  const vy2 = m1 * cx + m5 * cy + m9 * cz + m13;
  const vx3 = m0 * dx + m4 * dy + m8 * dz + m12;
  const vy3 = m1 * dx + m5 * dy + m9 * dz + m13;

  const iw0 = 1 / vw0;
  const iw1 = 1 / vw1;
  const iw2 = 1 / vw2;
  const iw3 = 1 / vw3;

  const x0 = (vx0 * iw0 + 1) * halfW;
  const y0 = (vy0 * iw0 + 1) * halfH;
  const x1 = (vx1 * iw1 + 1) * halfW;
  const y1 = (vy1 * iw1 + 1) * halfH;
  const x2 = (vx2 * iw2 + 1) * halfW;
  const y2 = (vy2 * iw2 + 1) * halfH;
  const x3 = (vx3 * iw3 + 1) * halfW;
  const y3 = (vy3 * iw3 + 1) * halfH;

  // Store linear view-space depth (clipW in meters) + conservative bias so
  // precision stays uniform at all distances even with small camera near planes.
  let maxDepth = vw0;
  if (vw1 > maxDepth) maxDepth = vw1;
  if (vw2 > maxDepth) maxDepth = vw2;
  if (vw3 > maxDepth) maxDepth = vw3;
  maxDepth += OCCLUDER_DEPTH_BIAS_M;
  if (maxDepth >= HIZ_FAR_DEPTH) return false;

  let minX = x0;
  if (x1 < minX) minX = x1;
  if (x2 < minX) minX = x2;
  if (x3 < minX) minX = x3;

  let maxX = x0;
  if (x1 > maxX) maxX = x1;
  if (x2 > maxX) maxX = x2;
  if (x3 > maxX) maxX = x3;

  let minY = y0;
  if (y1 < minY) minY = y1;
  if (y2 < minY) minY = y2;
  if (y3 < minY) minY = y3;

  let maxY = y0;
  if (y1 > maxY) maxY = y1;
  if (y2 > maxY) maxY = y2;
  if (y3 > maxY) maxY = y3;

  const w = buf.width;
  const h = buf.height;
  // Require the quad to span at least one full texel inside the buffer
  const ix0 = Math.max(0, Math.floor(minX));
  const ix1 = Math.min(w - 1, Math.floor(maxX));
  const iy0 = Math.max(0, Math.floor(minY));
  const iy1 = Math.min(h - 1, Math.floor(maxY));
  if (ix0 > ix1 || iy0 > iy1) return false;

  // Signed area of first triangle determines winding sign (CCW vs CW in screen space)
  const area2 = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (Math.abs(area2) < 0.5) return false;
  const sign = area2 > 0 ? 1 : -1;

  _qx[0] = x0; _qx[1] = x1; _qx[2] = x2; _qx[3] = x3;
  _qy[0] = y0; _qy[1] = y1; _qy[2] = y2; _qy[3] = y3;

  // Precompute inward-pointing edge normals and worst-case texel-corner offsets
  // for conservative inner rasterization (all 4 corners of [px,px+1]x[py,py+1] inside).
  const nx0 = -(_qy[1] - _qy[0]) * sign;
  const ny0 = (_qx[1] - _qx[0]) * sign;
  const c0 = nx0 * ((nx0 < 0 ? 1 : 0) - _qx[0]) + ny0 * ((ny0 < 0 ? 1 : 0) - _qy[0]);

  const nx1 = -(_qy[2] - _qy[1]) * sign;
  const ny1 = (_qx[2] - _qx[1]) * sign;
  const c1 = nx1 * ((nx1 < 0 ? 1 : 0) - _qx[1]) + ny1 * ((ny1 < 0 ? 1 : 0) - _qy[1]);

  const nx2 = -(_qy[3] - _qy[2]) * sign;
  const ny2 = (_qx[3] - _qx[2]) * sign;
  const c2 = nx2 * ((nx2 < 0 ? 1 : 0) - _qx[2]) + ny2 * ((ny2 < 0 ? 1 : 0) - _qy[2]);

  const nx3 = -(_qy[0] - _qy[3]) * sign;
  const ny3 = (_qx[0] - _qx[3]) * sign;
  const c3 = nx3 * ((nx3 < 0 ? 1 : 0) - _qx[3]) + ny3 * ((ny3 < 0 ? 1 : 0) - _qy[3]);

  const depthBuf = buf.levels[0];
  let wrote = false;

  for (let py = iy0; py <= iy1; py++) {
    const rowOff = py * w;
    let e0 = nx0 * ix0 + ny0 * py + c0;
    let e1 = nx1 * ix0 + ny1 * py + c1;
    let e2 = nx2 * ix0 + ny2 * py + c2;
    let e3 = nx3 * ix0 + ny3 * py + c3;
    for (let px = ix0; px <= ix1; px++) {
      if (e0 >= 0 && e1 >= 0 && e2 >= 0 && e3 >= 0) {
        const idx = rowOff + px;
        if (maxDepth < depthBuf[idx]) {
          depthBuf[idx] = maxDepth;
          wrote = true;
        }
      }
      e0 += nx0;
      e1 += nx1;
      e2 += nx2;
      e3 += nx3;
    }
  }

  return wrote;
}

/**
 * Conservatively stamps the visible front-facing sides of a solid building AABB
 * into the base level of the Hi-Z buffer.
 */
export function rasterizeOccluderBoxHiZ(
  buf: HiZOcclusionBuffer,
  m: ArrayLike<number>,
  camX: number,
  camY: number,
  camZ: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): boolean {
  // Never rasterize an occluder if the camera is inside or within 2m of it
  const pad = 2.0;
  if (
    camX >= minX - pad &&
    camX <= maxX + pad &&
    camY >= minY - pad &&
    camY <= maxY + pad &&
    camZ >= minZ - pad &&
    camZ <= maxZ + pad
  ) {
    return false;
  }

  let wroteAny = false;

  if (camX < minX) {
    if (
      rasterizeConservativeQuad(
        buf, m,
        minX, minY, minZ,
        minX, minY, maxZ,
        minX, maxY, maxZ,
        minX, maxY, minZ
      )
    ) {
      wroteAny = true;
    }
  } else if (camX > maxX) {
    if (
      rasterizeConservativeQuad(
        buf, m,
        maxX, minY, maxZ,
        maxX, minY, minZ,
        maxX, maxY, minZ,
        maxX, maxY, maxZ
      )
    ) {
      wroteAny = true;
    }
  }

  if (camZ < minZ) {
    if (
      rasterizeConservativeQuad(
        buf, m,
        maxX, minY, minZ,
        minX, minY, minZ,
        minX, maxY, minZ,
        maxX, maxY, minZ
      )
    ) {
      wroteAny = true;
    }
  } else if (camZ > maxZ) {
    if (
      rasterizeConservativeQuad(
        buf, m,
        minX, minY, maxZ,
        maxX, minY, maxZ,
        maxX, maxY, maxZ,
        minX, maxY, maxZ
      )
    ) {
      wroteAny = true;
    }
  }

  // Stamp roof face only when camera is above the building (e.g., high freecam)
  if (camY > maxY + 2.0) {
    if (
      rasterizeConservativeQuad(
        buf, m,
        minX, maxY, maxZ,
        maxX, maxY, maxZ,
        maxX, maxY, minZ,
        minX, maxY, minZ
      )
    ) {
      wroteAny = true;
    }
  }

  if (wroteAny) {
    buf.hasOccluders = true;
    buf.rasterizedCount += 1;
    buf.dirtyPyramid = true;
  }
  return wroteAny;
}

/**
 * Rebuilds the conservative max-depth mip chain from `levels[0]`.
 */
export function buildHiZMipPyramid(buf: HiZOcclusionBuffer): void {
  if (!buf.dirtyPyramid) return;
  for (let l = 1; l < buf.levels.length; l++) {
    const prev = buf.levels[l - 1];
    const curr = buf.levels[l];
    const pw = buf.widths[l - 1];
    const ph = buf.heights[l - 1];
    const cw = buf.widths[l];
    const ch = buf.heights[l];

    for (let y = 0; y < ch; y++) {
      const py0 = y * 2;
      const py1 = py0 + 1 < ph ? py0 + 1 : py0;
      const r0 = py0 * pw;
      const r1 = py1 * pw;
      const dstRow = y * cw;
      for (let x = 0; x < cw; x++) {
        const px0 = x * 2;
        const px1 = px0 + 1 < pw ? px0 + 1 : px0;
        const a = prev[r0 + px0];
        const b = prev[r0 + px1];
        const c = prev[r1 + px0];
        const d = prev[r1 + px1];
        const m0 = a > b ? a : b;
        const m1 = c > d ? c : d;
        curr[dstRow + x] = m0 > m1 ? m0 : m1;
      }
    }
  }
  buf.dirtyPyramid = false;
}

/**
 * Tests whether a candidate AABB is conservatively occluded by the Hi-Z pyramid.
 * Returns `true` only when the entire screen-space projection of the box is
 * strictly behind the farthest stamped occluder depth covering those texels.
 */
export function isAabbOccludedHiZ(
  buf: HiZOcclusionBuffer,
  m: ArrayLike<number>,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  nearClipW = 0.35
): boolean {
  if (!buf.hasOccluders) return false;
  if (buf.dirtyPyramid) buildHiZMipPyramid(buf);

  const m0 = m[0], m1 = m[1], m3 = m[3];
  const m4 = m[4], m5 = m[5], m7 = m[7];
  const m8 = m[8], m9 = m[9], m11 = m[11];
  const m12 = m[12], m13 = m[13], m15 = m[15];

  const halfW = buf.width * 0.5;
  const halfH = buf.height * 0.5;

  let sMinX = Infinity;
  let sMaxX = -Infinity;
  let sMinY = Infinity;
  let sMaxY = -Infinity;
  let minDepth = Infinity;

  for (let i = 0; i < 8; i++) {
    const cx = (i & 1) ? maxX : minX;
    const cy = (i & 2) ? maxY : minY;
    const cz = (i & 4) ? maxZ : minZ;

    const cw = m3 * cx + m7 * cy + m11 * cz + m15;
    if (cw <= nearClipW) {
      // Box crosses or touches the near clip plane -> treat as visible
      return false;
    }
    const invW = 1 / cw;
    const sx = ((m0 * cx + m4 * cy + m8 * cz + m12) * invW + 1) * halfW;
    const sy = ((m1 * cx + m5 * cy + m9 * cz + m13) * invW + 1) * halfH;

    if (sx < sMinX) sMinX = sx;
    if (sx > sMaxX) sMaxX = sx;
    if (sy < sMinY) sMinY = sy;
    if (sy > sMaxY) sMaxY = sy;
    if (cw < minDepth) minDepth = cw;
  }

  const w = buf.width;
  const h = buf.height;
  if (sMaxX < 0 || sMinX >= w || sMaxY < 0 || sMinY >= h) {
    return true;
  }

  const x0 = Math.max(0, Math.floor(sMinX));
  const y0 = Math.max(0, Math.floor(sMinY));
  const x1 = Math.min(w - 1, Math.floor(sMaxX));
  const y1 = Math.min(h - 1, Math.floor(sMaxY));

  let level = 0;
  const maxLevel = buf.levels.length - 1;
  while (
    level < maxLevel &&
    ((x1 >> level) - (x0 >> level) > 1 || (y1 >> level) - (y0 >> level) > 1)
  ) {
    level++;
  }

  return isHiZRectOccludedAtLevel(buf, level, x0, y0, x1, y1, minDepth - OCCLUDER_DEPTH_BIAS_M);
}

/**
 * Exact zero-allocation hierarchical Hi-Z rectangle test against mip `level`.
 * - If a tile's max depth is strictly `< testDepth`, the whole tile is occluded.
 * - If a tile is completely enclosed by `[x0..x1, y0..y1]` and fails, at least
 *   one base texel inside the query rect is guaranteed visible -> return false immediately.
 * - Otherwise only the straddling border tile descends one mip level.
 */
function isHiZRectOccludedAtLevel(
  buf: HiZOcclusionBuffer,
  level: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  testDepth: number
): boolean {
  const mip = buf.levels[level];
  const mw = buf.widths[level];
  const mx0 = x0 >> level;
  const mx1 = x1 >> level;
  const my0 = y0 >> level;
  const my1 = y1 >> level;

  if (level === 0) {
    for (let y = my0; y <= my1; y++) {
      const rowOff = y * mw;
      for (let x = mx0; x <= mx1; x++) {
        if (mip[rowOff + x] >= testDepth) return false;
      }
    }
    return true;
  }

  const tileSpan = 1 << level;
  const childLevel = level - 1;
  for (let my = my0; my <= my1; my++) {
    const rowOff = my * mw;
    const ty0 = my << level;
    const ty1 = Math.min(buf.height - 1, ty0 + tileSpan - 1);
    for (let mx = mx0; mx <= mx1; mx++) {
      if (mip[rowOff + mx] < testDepth) continue;
      const tx0 = mx << level;
      const tx1 = Math.min(buf.width - 1, tx0 + tileSpan - 1);
      // Tile is completely inside query rect -> at least one covered texel is visible
      if (tx0 >= x0 && tx1 <= x1 && ty0 >= y0 && ty1 <= y1) {
        return false;
      }
      // Straddling border tile -> refine only the clipped sub-rectangle
      const cx0 = tx0 > x0 ? tx0 : x0;
      const cx1 = tx1 < x1 ? tx1 : x1;
      const cy0 = ty0 > y0 ? ty0 : y0;
      const cy1 = ty1 < y1 ? ty1 : y1;
      if (!isHiZRectOccludedAtLevel(buf, childLevel, cx0, cy0, cx1, cy1, testDepth)) {
        return false;
      }
    }
  }
  return true;
}

export interface ChunkLoadDecisionInput {
  state: CityChunkState;
  distToEdge: number;
  inFrontOfScreen: boolean;
  loadRadius: number;
  unloadRadius: number;
  emergencyRadius: number;
}

/**
 * Off-screen-only chunk streaming policy.
 *
 * Chunks are fetched, mounted, and evicted ONLY when NOT in front of the screen
 * (outside the padded frustum or conservatively occluded behind buildings),
 * with a tight `emergencyRadius` fallback so riding straight down an avenue
 * without turning can never drop into an unloaded road void.
 */
export function classifyChunkLoadAction(input: ChunkLoadDecisionInput): CityChunkAction {
  const { state, distToEdge, inFrontOfScreen, loadRadius, unloadRadius, emergencyRadius } = input;

  if (state === 'unloaded') {
    if (distToEdge > loadRadius) return 'keep';
    if (distToEdge <= emergencyRadius) return 'fetch';
    return inFrontOfScreen ? 'defer' : 'fetch';
  }

  if (state === 'fetching') {
    return 'keep';
  }

  if (state === 'staged') {
    if (distToEdge > unloadRadius && !inFrontOfScreen) return 'evict';
    if (distToEdge <= emergencyRadius) return 'mount';
    if (!inFrontOfScreen && distToEdge <= loadRadius + 40) return 'mount';
    return 'defer';
  }

  // state === 'mounted'
  if (distToEdge > unloadRadius && !inFrontOfScreen) {
    return 'evict';
  }
  return 'keep';
}
