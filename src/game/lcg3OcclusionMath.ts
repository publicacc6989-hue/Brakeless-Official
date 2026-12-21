import type { Lcg3LodMode } from './types';

export interface Lcg3FogParams {
  fogNear: number;
  fogFar: number;
  cameraFar: number;
  renderDistance: number;
}

export type Lcg3ChunkLodTier = 'full' | 'proxy' | 'cull';

export function clampLcg3RenderDistance(renderDistance: number): number {
  if (!Number.isFinite(renderDistance)) return 350;
  return Math.max(120, Math.min(600, Math.round(renderDistance)));
}

export function clampLcg3LodDistance(lodDistance: number): number {
  if (!Number.isFinite(lodDistance)) return 140;
  return Math.max(40, Math.min(500, Math.round(lodDistance)));
}

export function normalizeLcg3LodMode(mode: unknown): Lcg3LodMode {
  if (mode === 'off' || mode === 'balanced' || mode === 'aggressive') {
    return mode;
  }
  return 'balanced';
}

/**
 * Resolves whether an LCG3 world chunk should render at full textured detail,
 * swap to a lightweight low-poly LOD proxy block, or cull early based on distance
 * and the active LOD mode/distance settings.
 */
export function resolveLcg3ChunkLodTier(params: {
  distMeters: number;
  lodDistanceMeters: number;
  renderDistanceMeters: number;
  lodMode: Lcg3LodMode;
  maxSpan: number;
  isGroundDeck: boolean;
}): Lcg3ChunkLodTier {
  const rDist = clampLcg3RenderDistance(params.renderDistanceMeters);
  if (params.distMeters > rDist) return 'cull';

  if (params.lodMode === 'off' || params.isGroundDeck) {
    return 'full';
  }

  const baseLodDist = clampLcg3LodDistance(params.lodDistanceMeters);
  const modeScale = params.lodMode === 'aggressive' ? 0.72 : 1.0;
  const effectiveLodDist = Math.min(rDist, Math.max(30, baseLodDist * modeScale));

  if (params.distMeters <= effectiveLodDist) {
    return 'full';
  }

  // Beyond LOD threshold: cull small props/foliage clutter; swap substantial structures to LOD proxy blocks
  const minProxySpan = params.lodMode === 'aggressive' ? 7.0 : 4.8;
  if (params.maxSpan < minProxySpan) {
    return 'cull';
  }

  return 'proxy';
}

/**
 * Computes linear fog near/far and camera far plane so distant geometry fades
 * cleanly to 100% sky/fog color just before the spatial cull cutoff.
 */
export function computeLcg3FogParams(renderDistance: number): Lcg3FogParams {
  const rd = clampLcg3RenderDistance(renderDistance);
  const fogNear = Math.round(rd * 0.28);
  const fogFar = Math.round(rd * 0.92);
  const cameraFar = Math.max(250, rd + 60);
  return {
    fogNear,
    fogFar,
    cameraFar,
    renderDistance: rd,
  };
}

export interface HorizonOcclusionBuffer {
  binCount: number;
  halfSpanRad: number;
  horizonPhi: Float32Array;
  horizonDist: Float32Array;
}

export function createHorizonOcclusionBuffer(
  binCount = 72,
  halfSpanRad = 1.25
): HorizonOcclusionBuffer {
  return {
    binCount,
    halfSpanRad,
    horizonPhi: new Float32Array(binCount),
    horizonDist: new Float32Array(binCount),
  };
}

export function resetHorizonOcclusionBuffer(buf: HorizonOcclusionBuffer): void {
  buf.horizonPhi.fill(-Math.PI * 0.5);
  buf.horizonDist.fill(Infinity);
}

function wrapAzimuthDelta(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Computes conservative horizontal angular span & min/max distances from camera
 * to an axis-aligned world bounding box.
 */
function projectAabbToCameraBins(
  camX: number,
  camY: number,
  camZ: number,
  camForwardX: number,
  camForwardZ: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  binCount: number,
  halfSpanRad: number
): {
  valid: boolean;
  b0: number;
  b1: number;
  minDist: number;
  maxDist: number;
  topPhiConservative: number;
  topPhiOptimistic: number;
} {
  // If camera is inside or very close to the AABB, never occlude or stamp it
  if (
    camX >= minX - 2 &&
    camX <= maxX + 2 &&
    camZ >= minZ - 2 &&
    camZ <= maxZ + 2 &&
    camY >= minY - 2 &&
    camY <= maxY + 2
  ) {
    return {
      valid: false,
      b0: 0,
      b1: -1,
      minDist: 0,
      maxDist: 0,
      topPhiConservative: -Math.PI,
      topPhiOptimistic: Math.PI,
    };
  }

  const camYaw = Math.atan2(camForwardX, camForwardZ);
  let minDelta = Infinity;
  let maxDelta = -Infinity;
  let minDistSq = Infinity;
  let maxDistSq = 0;

  // Test the 4 XZ corners of the AABB
  const cx0 = minX;
  const cx1 = maxX;
  const cz0 = minZ;
  const cz1 = maxZ;

  for (let i = 0; i < 4; i++) {
    const px = (i & 1) === 0 ? cx0 : cx1;
    const pz = (i & 2) === 0 ? cz0 : cz1;
    const dx = px - camX;
    const dz = pz - camZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
    if (dSq > maxDistSq) maxDistSq = dSq;
    const angle = Math.atan2(dx, dz);
    const delta = wrapAzimuthDelta(angle - camYaw);
    if (delta < minDelta) minDelta = delta;
    if (delta > maxDelta) maxDelta = delta;
  }

  // Clamp closest distance to AABB in XZ accurately
  const nearX = Math.max(minX, Math.min(maxX, camX));
  const nearZ = Math.max(minZ, Math.min(maxZ, camZ));
  const nearDx = nearX - camX;
  const nearDz = nearZ - camZ;
  const nearDist = Math.max(0.5, Math.hypot(nearDx, nearDz));
  const farDist = Math.max(nearDist, Math.sqrt(maxDistSq));

  // If AABB wraps behind camera (> 150 deg span), bail conservatively
  if (maxDelta - minDelta > Math.PI * 0.95) {
    return {
      valid: false,
      b0: 0,
      b1: -1,
      minDist: nearDist,
      maxDist: farDist,
      topPhiConservative: -Math.PI,
      topPhiOptimistic: Math.PI,
    };
  }

  if (maxDelta < -halfSpanRad || minDelta > halfSpanRad) {
    return {
      valid: false,
      b0: 0,
      b1: -1,
      minDist: nearDist,
      maxDist: farDist,
      topPhiConservative: -Math.PI,
      topPhiOptimistic: Math.PI,
    };
  }

  const clamped0 = Math.max(-halfSpanRad, minDelta);
  const clamped1 = Math.min(halfSpanRad, maxDelta);
  const invSpan = binCount / (2 * halfSpanRad);
  const b0 = Math.max(0, Math.min(binCount - 1, Math.floor((clamped0 + halfSpanRad) * invSpan)));
  const b1 = Math.max(0, Math.min(binCount - 1, Math.floor((clamped1 + halfSpanRad) * invSpan)));

  // Conservative occlusion top angle uses farDist (smallest elevation angle of roofline)
  // Optimistic candidate top angle uses nearDist (largest elevation angle of target)
  const topPhiConservative = Math.atan2(maxY - camY, farDist);
  const topPhiOptimistic = Math.atan2(maxY - camY, nearDist);

  return {
    valid: b1 >= b0,
    b0,
    b1,
    minDist: nearDist,
    maxDist: farDist,
    topPhiConservative,
    topPhiOptimistic,
  };
}

/**
 * Checks whether a candidate world AABB is completely hidden behind previously
 * stamped solid building occluders across every angular bin it spans.
 */
export function isBoxOccludedByHorizon(
  buf: HorizonOcclusionBuffer,
  camX: number,
  camY: number,
  camZ: number,
  camForwardX: number,
  camForwardZ: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  safetyNearDist = 22
): boolean {
  const proj = projectAabbToCameraBins(
    camX,
    camY,
    camZ,
    camForwardX,
    camForwardZ,
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    buf.binCount,
    buf.halfSpanRad
  );
  if (!proj.valid || proj.minDist <= safetyNearDist) return false;

  // Require every spanned bin to have a closer blocker taller than this box's peak elevation
  const phiMargin = 0.018; // ~1 degree safety margin prevents edge flicker
  for (let b = proj.b0; b <= proj.b1; b++) {
    if (proj.minDist <= buf.horizonDist[b] + 4.0) {
      return false;
    }
    if (proj.topPhiOptimistic + phiMargin > buf.horizonPhi[b]) {
      return false;
    }
  }
  return true;
}

/**
 * Stamps a solid building/wall occluder AABB into the angular horizon buffer
 * if it rises from near ground level well above camera eye height.
 */
export function stampOccluderIntoHorizon(
  buf: HorizonOcclusionBuffer,
  camX: number,
  camY: number,
  camZ: number,
  camForwardX: number,
  camForwardZ: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): void {
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const height = maxY - minY;
  // Only large solid structures (never streetlights, signs, thin poles, or high skybridges) act as occluders
  if (Math.max(width, depth) < 6.5 || height < 6.0) return;
  if (minY > camY + 0.35 || maxY < camY + 2.5) return;

  const proj = projectAabbToCameraBins(
    camX,
    camY,
    camZ,
    camForwardX,
    camForwardZ,
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    buf.binCount,
    buf.halfSpanRad
  );
  if (!proj.valid || proj.minDist < 5.0) return;

  // Inset edge bins by 1 bin on each side if wide enough to stay strictly conservative
  const startBin = proj.b1 - proj.b0 >= 3 ? proj.b0 + 1 : proj.b0;
  const endBin = proj.b1 - proj.b0 >= 3 ? proj.b1 - 1 : proj.b1;

  for (let b = startBin; b <= endBin; b++) {
    if (proj.topPhiConservative > buf.horizonPhi[b]) {
      buf.horizonPhi[b] = proj.topPhiConservative;
      buf.horizonDist[b] = proj.maxDist;
    }
  }
}

export interface Lcg3OccluderColumn {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
}

/**
 * Merges multi-material building facades (which GLTF exports split per floor/window)
 * into solid ground-to-roof building wall occluder columns per `cellSize x cellSize` cell.
 */
export function buildLcg3OccluderColumns(
  triData: Float32Array,
  triCount: number,
  cellSize = 14
): Lcg3OccluderColumn[] {
  if (triCount <= 0) return [];

  interface AccumCell {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    wallTris: number;
  }

  const cells = new Map<number, AccumCell>();

  for (let t = 0; t < triCount; t++) {
    const b = t * 10;
    const ny = triData[b + 9];
    // Steep walls / building facades only
    if (Math.abs(ny) >= 0.58) continue;

    const ax = triData[b], ay = triData[b + 1], az = triData[b + 2];
    const bx = triData[b + 3], by = triData[b + 4], bz = triData[b + 5];
    const cx = triData[b + 6], cy = triData[b + 7], cz = triData[b + 8];

    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const gx = Math.floor(mx / cellSize);
    const gz = Math.floor(mz / cellSize);
    const key = (gx + 32768) * 65536 + (gz + 32768);

    const tMinX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
    const tMaxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
    const tMinY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy;
    const tMaxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
    const tMinZ = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
    const tMaxZ = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;

    let cell = cells.get(key);
    if (!cell) {
      cell = {
        minX: tMinX,
        minY: tMinY,
        minZ: tMinZ,
        maxX: tMaxX,
        maxY: tMaxY,
        maxZ: tMaxZ,
        wallTris: 1,
      };
      cells.set(key, cell);
    } else {
      if (tMinX < cell.minX) cell.minX = tMinX;
      if (tMaxX > cell.maxX) cell.maxX = tMaxX;
      if (tMinY < cell.minY) cell.minY = tMinY;
      if (tMaxY > cell.maxY) cell.maxY = tMaxY;
      if (tMinZ < cell.minZ) cell.minZ = tMinZ;
      if (tMaxZ > cell.maxZ) cell.maxZ = tMaxZ;
      cell.wallTris++;
    }
  }

  const out: Lcg3OccluderColumn[] = [];
  for (const cell of cells.values()) {
    const height = cell.maxY - cell.minY;
    const span = Math.max(cell.maxX - cell.minX, cell.maxZ - cell.minZ);
    // Require substantial ground-anchored solid building structure
    if (cell.wallTris >= 10 && cell.minY <= 3.0 && height >= 7.5 && span >= 6.0) {
      out.push({
        minX: cell.minX,
        minY: cell.minY,
        minZ: cell.minZ,
        maxX: cell.maxX,
        maxY: cell.maxY,
        maxZ: cell.maxZ,
        centerX: (cell.minX + cell.maxX) * 0.5,
        centerZ: (cell.minZ + cell.maxZ) * 0.5,
      });
    }
  }
  return out;
}

