import { SPEED_CALIBRATION_RATIO } from './environmentMath';
import { DEFAULT_MAX_STEER_DEG, computeSpeedSensitiveSteeringLaw } from './rideMath';

export interface Lcg3CollisionIndex {
  cellSize: number;
  originX: number;
  originZ: number;
  cols: number;
  rows: number;
  triData: Float32Array; // 10 floats per tri: ax,ay,az, bx,by,bz, cx,cy,cz, ny
  triCount: number;
  cellOffsets: Int32Array;
  cellTris: Int32Array;
  seenStamp: Uint32Array;
  stampCounter: number;
}

export interface Lcg3GroundHit {
  found: boolean;
  y: number;
  ny: number;
}

export interface Lcg3CollisionResolveResult {
  x: number;
  z: number;
  vx: number;
  vz: number;
  hit: boolean;
  hitNormalX: number;
  hitNormalZ: number;
  impactDot: number;
}

/**
 * Builds an O(1)-lookup 2D CSR spatial hash over world-space triangles.
 */
export function createLcg3CollisionIndex(
  triData: Float32Array,
  triCount: number,
  cellSize = 6.0
): Lcg3CollisionIndex {
  if (triCount <= 0) {
    return {
      cellSize,
      originX: 0,
      originZ: 0,
      cols: 1,
      rows: 1,
      triData,
      triCount: 0,
      cellOffsets: new Int32Array(2),
      cellTris: new Int32Array(0),
      seenStamp: new Uint32Array(0),
      stampCounter: 0,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let t = 0; t < triCount; t++) {
    const b = t * 10;
    const ax = triData[b];
    const az = triData[b + 2];
    const bx = triData[b + 3];
    const bz = triData[b + 5];
    const cx = triData[b + 6];
    const cz = triData[b + 8];
    if (ax < minX) minX = ax;
    if (ax > maxX) maxX = ax;
    if (bx < minX) minX = bx;
    if (bx > maxX) maxX = bx;
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (az < minZ) minZ = az;
    if (az > maxZ) maxZ = az;
    if (bz < minZ) minZ = bz;
    if (bz > maxZ) maxZ = bz;
    if (cz < minZ) minZ = cz;
    if (cz > maxZ) maxZ = cz;
  }

  const originX = Math.floor(minX / cellSize) * cellSize;
  const originZ = Math.floor(minZ / cellSize) * cellSize;
  const cols = Math.max(1, Math.ceil((maxX - originX) / cellSize) + 1);
  const rows = Math.max(1, Math.ceil((maxZ - originZ) / cellSize) + 1);
  const totalCells = cols * rows;
  const counts = new Int32Array(totalCells);

  let totalEntries = 0;
  for (let t = 0; t < triCount; t++) {
    const b = t * 10;
    const ax = triData[b];
    const az = triData[b + 2];
    const bx = triData[b + 3];
    const bz = triData[b + 5];
    const cx = triData[b + 6];
    const cz = triData[b + 8];

    const x0 = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
    const x1 = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
    const z0 = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
    const z1 = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;

    const gx0 = Math.max(0, Math.min(cols - 1, Math.floor((x0 - originX) / cellSize)));
    const gx1 = Math.max(0, Math.min(cols - 1, Math.floor((x1 - originX) / cellSize)));
    const gz0 = Math.max(0, Math.min(rows - 1, Math.floor((z0 - originZ) / cellSize)));
    const gz1 = Math.max(0, Math.min(rows - 1, Math.floor((z1 - originZ) / cellSize)));

    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        counts[rowOff + gx]++;
        totalEntries++;
      }
    }
  }

  const cellOffsets = new Int32Array(totalCells + 1);
  for (let c = 0; c < totalCells; c++) {
    cellOffsets[c + 1] = cellOffsets[c] + counts[c];
  }

  const cellTris = new Int32Array(totalEntries);
  const writeOffsets = new Int32Array(cellOffsets);

  for (let t = 0; t < triCount; t++) {
    const b = t * 10;
    const ax = triData[b];
    const az = triData[b + 2];
    const bx = triData[b + 3];
    const bz = triData[b + 5];
    const cx = triData[b + 6];
    const cz = triData[b + 8];

    const x0 = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
    const x1 = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
    const z0 = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
    const z1 = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;

    const gx0 = Math.max(0, Math.min(cols - 1, Math.floor((x0 - originX) / cellSize)));
    const gx1 = Math.max(0, Math.min(cols - 1, Math.floor((x1 - originX) / cellSize)));
    const gz0 = Math.max(0, Math.min(rows - 1, Math.floor((z0 - originZ) / cellSize)));
    const gz1 = Math.max(0, Math.min(rows - 1, Math.floor((z1 - originZ) / cellSize)));

    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cellIdx = rowOff + gx;
        cellTris[writeOffsets[cellIdx]++] = t;
      }
    }
  }

  return {
    cellSize,
    originX,
    originZ,
    cols,
    rows,
    triData,
    triCount,
    cellOffsets,
    cellTris,
    seenStamp: new Uint32Array(triCount),
    stampCounter: 0,
  };
}

/**
 * Exact vertical triangle-ray query at (x, z) filtered around `referenceY`
 * so multi-level overpasses/bridges/tunnels stay accurate without snapping to roofs above.
 */
export function queryLcg3GroundHeight(
  index: Lcg3CollisionIndex,
  x: number,
  z: number,
  referenceY = 0,
  maxStepUp = 0.95
): Lcg3GroundHit {
  if (index.triCount === 0) {
    return { found: false, y: referenceY, ny: 1 };
  }

  const gx = Math.floor((x - index.originX) / index.cellSize);
  const gz = Math.floor((z - index.originZ) / index.cellSize);
  if (gx < 0 || gx >= index.cols || gz < 0 || gz >= index.rows) {
    return { found: false, y: referenceY, ny: 1 };
  }

  const cellIdx = gz * index.cols + gx;
  const start = index.cellOffsets[cellIdx];
  const end = index.cellOffsets[cellIdx + 1];
  const triData = index.triData;
  const cellTris = index.cellTris;

  let bestBelowY = -Infinity;
  let bestBelowNy = 1;
  let foundBelow = false;

  let bestAboveY = Infinity;
  let bestAboveNy = 1;
  let foundAbove = false;

  const yLimit = referenceY + maxStepUp;

  for (let k = start; k < end; k++) {
    const t = cellTris[k];
    const b = t * 10;
    const ny = triData[b + 9];
    if (ny < 0.52) continue;

    const ax = triData[b];
    const az = triData[b + 2];
    const bx = triData[b + 3];
    const bz = triData[b + 5];
    const cx = triData[b + 6];
    const cz = triData[b + 8];

    const minX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
    const maxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
    if (x < minX - 1e-3 || x > maxX + 1e-3) continue;

    const minZ = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
    const maxZ = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
    if (z < minZ - 1e-3 || z > maxZ + 1e-3) continue;

    const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denom) < 1e-8) continue;

    const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denom;
    const w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denom;
    const w2 = 1 - w0 - w1;
    if (w0 < -1e-3 || w1 < -1e-3 || w2 < -1e-3) continue;

    const hitY = w0 * triData[b + 1] + w1 * triData[b + 4] + w2 * triData[b + 7];
    if (hitY <= yLimit) {
      if (!foundBelow || hitY > bestBelowY) {
        bestBelowY = hitY;
        bestBelowNy = ny;
        foundBelow = true;
      }
    } else if (hitY < bestAboveY) {
      bestAboveY = hitY;
      bestAboveNy = ny;
      foundAbove = true;
    }
  }

  if (foundBelow) {
    return { found: true, y: bestBelowY, ny: bestBelowNy };
  }
  if (foundAbove && bestAboveY - referenceY <= 12.0) {
    return { found: true, y: bestAboveY, ny: bestAboveNy };
  }
  return { found: false, y: referenceY, ny: 1 };
}

// Pre-allocated scratch buffers for zero-GC horizontal triangle clipping
const _inX = new Float32Array(8);
const _inY = new Float32Array(8);
const _inZ = new Float32Array(8);
const _midX = new Float32Array(8);
const _midY = new Float32Array(8);
const _midZ = new Float32Array(8);
const _outX = new Float32Array(8);
const _outZ = new Float32Array(8);

function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { x: number; z: number; distSq: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-10) {
    const ex = px - ax;
    const ez = pz - az;
    return { x: ax, z: az, distSq: ex * ex + ez * ez };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + dx * t;
  const cz = az + dz * t;
  const ex = px - cx;
  const ez = pz - cz;
  return { x: cx, z: cz, distSq: ex * ex + ez * ez };
}

function pointInConvexPolyXZ(px: number, pz: number, polyX: Float32Array, polyZ: Float32Array, n: number): boolean {
  if (n < 3) return false;
  let pos = false;
  let neg = false;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cross = (polyX[j] - polyX[i]) * (pz - polyZ[i]) - (polyZ[j] - polyZ[i]) * (px - polyX[i]);
    if (cross > 1e-6) pos = true;
    else if (cross < -1e-6) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

/**
 * Resolves precise horizontal cylinder-vs-triangle collisions against non-walkable walls,
 * buildings, subway barriers, pillars, and tire-height obstacles overlapping `[groundY + 0.19, groundY + 1.72]`.
 */
export function resolveLcg3HorizontalCollisions(
  index: Lcg3CollisionIndex,
  x: number,
  z: number,
  groundY: number,
  vx: number,
  vz: number,
  radius = 0.44,
  prevX = x,
  prevZ = z
): Lcg3CollisionResolveResult {
  if (index.triCount === 0) {
    return { x, z, vx, vz, hit: false, hitNormalX: 0, hitNormalZ: 0, impactDot: 0 };
  }

  let curX = x;
  let curZ = z;
  let curVx = vx;
  let curVz = vz;
  let anyHit = false;
  let accumNx = 0;
  let accumNz = 0;
  let worstImpactDot = 0;

  const bandMinY = groundY + 0.055;
  const bandMaxY = groundY + 1.72;
  const radiusSq = radius * radius;
  const triData = index.triData;
  const cellTris = index.cellTris;
  const cellOffsets = index.cellOffsets;

  for (let iter = 0; iter < 2; iter++) {
    index.stampCounter = (index.stampCounter + 1) >>> 0;
    if (index.stampCounter === 0) {
      index.seenStamp.fill(0);
      index.stampCounter = 1;
    }
    const stamp = index.stampCounter;

    const gx0 = Math.max(0, Math.min(index.cols - 1, Math.floor((curX - radius - index.originX) / index.cellSize)));
    const gx1 = Math.max(0, Math.min(index.cols - 1, Math.floor((curX + radius - index.originX) / index.cellSize)));
    const gz0 = Math.max(0, Math.min(index.rows - 1, Math.floor((curZ - radius - index.originZ) / index.cellSize)));
    const gz1 = Math.max(0, Math.min(index.rows - 1, Math.floor((curZ + radius - index.originZ) / index.cellSize)));

    let iterMoved = false;

    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * index.cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cellIdx = rowOff + gx;
        const start = cellOffsets[cellIdx];
        const end = cellOffsets[cellIdx + 1];

        for (let k = start; k < end; k++) {
          const t = cellTris[k];
          if (index.seenStamp[t] === stamp) continue;
          index.seenStamp[t] = stamp;

          const b = t * 10;
          const ny = triData[b + 9];
          // Walkable floors / gentle ramps are handled by ground height query; steep surfaces block horizontally
          if (Math.abs(ny) >= 0.58) continue;

          const ay = triData[b + 1];
          const by = triData[b + 4];
          const cy = triData[b + 7];
          const minY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy;
          const maxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
          if (maxY < bandMinY || minY > bandMaxY) continue;

          const ax = triData[b];
          const az = triData[b + 2];
          const bx = triData[b + 3];
          const bz = triData[b + 5];
          const cx = triData[b + 6];
          const cz = triData[b + 8];

          const minX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
          const maxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
          if (curX + radius < minX || curX - radius > maxX) continue;

          const minZ = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
          const maxZ = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
          if (curZ + radius < minZ || curZ - radius > maxZ) continue;

          // Clip triangle against Y >= bandMinY
          _inX[0] = ax; _inY[0] = ay; _inZ[0] = az;
          _inX[1] = bx; _inY[1] = by; _inZ[1] = bz;
          _inX[2] = cx; _inY[2] = cy; _inZ[2] = cz;

          let midCount = 0;
          for (let i = 0; i < 3; i++) {
            const j = (i + 1) % 3;
            const y0 = _inY[i];
            const y1 = _inY[j];
            const in0 = y0 >= bandMinY;
            const in1 = y1 >= bandMinY;
            if (in0) {
              _midX[midCount] = _inX[i];
              _midY[midCount] = y0;
              _midZ[midCount] = _inZ[i];
              midCount++;
            }
            if (in0 !== in1) {
              const frac = (bandMinY - y0) / (y1 - y0);
              _midX[midCount] = _inX[i] + (_inX[j] - _inX[i]) * frac;
              _midY[midCount] = bandMinY;
              _midZ[midCount] = _inZ[i] + (_inZ[j] - _inZ[i]) * frac;
              midCount++;
            }
          }
          if (midCount < 2) continue;

          // Clip polygon against Y <= bandMaxY into XZ
          let outCount = 0;
          for (let i = 0; i < midCount; i++) {
            const j = (i + 1) % midCount;
            const y0 = _midY[i];
            const y1 = _midY[j];
            const in0 = y0 <= bandMaxY;
            const in1 = y1 <= bandMaxY;
            if (in0) {
              _outX[outCount] = _midX[i];
              _outZ[outCount] = _midZ[i];
              outCount++;
            }
            if (in0 !== in1) {
              const frac = (bandMaxY - y0) / (y1 - y0);
              _outX[outCount] = _midX[i] + (_midX[j] - _midX[i]) * frac;
              _outZ[outCount] = _midZ[i] + (_midZ[j] - _midZ[i]) * frac;
              outCount++;
            }
          }
          if (outCount < 2) continue;

          // Find closest point on clipped XZ polygon edges
          let bestDistSq = Infinity;
          let bestCx = _outX[0];
          let bestCz = _outZ[0];
          const edgeCount = outCount === 2 ? 1 : outCount;
          for (let i = 0; i < edgeCount; i++) {
            const j = (i + 1) % outCount;
            const hit = closestPointOnSegment2D(curX, curZ, _outX[i], _outZ[i], _outX[j], _outZ[j]);
            if (hit.distSq < bestDistSq) {
              bestDistSq = hit.distSq;
              bestCx = hit.x;
              bestCz = hit.z;
            }
          }

          const inside = outCount >= 3 && pointInConvexPolyXZ(curX, curZ, _outX, _outZ, outCount);
          if (!inside && bestDistSq >= radiusSq) continue;

          let nrmX = curX - bestCx;
          let nrmZ = curZ - bestCz;
          let dist = Math.sqrt(bestDistSq);

          if (dist < 1e-5 || inside) {
            // Compute horizontal face normal oriented toward prev position
            const e1x = bx - ax;
            const e1y = by - ay;
            const e1z = bz - az;
            const e2x = cx - ax;
            const e2y = cy - ay;
            const e2z = cz - az;
            let fnx = e1y * e2z - e1z * e2y;
            let fnz = e1x * e2y - e1y * e2x;
            const flen = Math.hypot(fnx, fnz);
            if (flen > 1e-6) {
              fnx /= flen;
              fnz /= flen;
              // Orient normal toward previous safe position
              if (fnx * (prevX - bestCx) + fnz * (prevZ - bestCz) < 0) {
                fnx = -fnx;
                fnz = -fnz;
              }
              nrmX = fnx;
              nrmZ = fnz;
            } else {
              const px = prevX - curX;
              const pz = prevZ - curZ;
              const plen = Math.hypot(px, pz);
              nrmX = plen > 1e-6 ? px / plen : 0;
              nrmZ = plen > 1e-6 ? pz / plen : 1;
            }
            const penetration = inside ? radius + dist : radius;
            curX += nrmX * penetration;
            curZ += nrmZ * penetration;
          } else {
            nrmX /= dist;
            nrmZ /= dist;
            const push = radius - dist;
            curX += nrmX * push;
            curZ += nrmZ * push;
          }

          const vn = curVx * nrmX + curVz * nrmZ;
          if (vn < 0) {
            const speedMag = Math.hypot(curVx, curVz);
            const dot = speedMag > 1e-4 ? vn / speedMag : -1;
            if (dot < worstImpactDot) worstImpactDot = dot;
            curVx -= nrmX * vn;
            curVz -= nrmZ * vn;
          }

          anyHit = true;
          iterMoved = true;
          accumNx += nrmX;
          accumNz += nrmZ;
        }
      }
    }

    if (!iterMoved) break;
  }

  const nLen = Math.hypot(accumNx, accumNz);
  return {
    x: curX,
    z: curZ,
    vx: curVx,
    vz: curVz,
    hit: anyHit,
    hitNormalX: nLen > 1e-6 ? accumNx / nLen : 0,
    hitNormalZ: nLen > 1e-6 ? accumNz / nLen : 0,
    impactDot: worstImpactDot,
  };
}

export interface Lcg3BikeFootprint {
  heading: number;
  halfLengthFront?: number;
  halfLengthRear?: number;
  halfWidth?: number;
  leanAngle?: number;
}

/**
 * Multi-circle oriented hull resolution covering front wheel + bars, rider/frame body (with lean),
 * and rear wheel so collision matches the actual silhouette of bike and rider.
 */
export function resolveLcg3OrientedBikeCollisions(
  index: Lcg3CollisionIndex,
  x: number,
  z: number,
  groundY: number,
  vx: number,
  vz: number,
  footprint: Lcg3BikeFootprint,
  prevX = x,
  prevZ = z
): Lcg3CollisionResolveResult {
  const sinH = Math.sin(footprint.heading);
  const cosH = Math.cos(footprint.heading);
  const fwdX = sinH;
  const fwdZ = -cosH;
  const rightX = cosH;
  const rightZ = sinH;

  const frontExtent = Math.max(0.55, footprint.halfLengthFront ?? 0.86);
  const rearExtent = Math.max(0.5, footprint.halfLengthRear ?? 0.82);
  const halfW = Math.max(0.24, Math.min(0.42, footprint.halfWidth ?? 0.29));
  const sinLean = Math.sin(footprint.leanAngle ?? 0);

  const circles = [
    {
      offX: rightX * (sinLean * 0.2),
      offZ: rightZ * (sinLean * 0.2),
      r: Math.min(0.36, halfW * 0.92 + Math.abs(sinLean) * 0.1),
    },
    {
      offX: fwdX * Math.max(0.25, frontExtent - 0.26),
      offZ: fwdZ * Math.max(0.25, frontExtent - 0.26),
      r: 0.25,
    },
    {
      offX: -fwdX * Math.max(0.25, rearExtent - 0.25),
      offZ: -fwdZ * Math.max(0.25, rearExtent - 0.25),
      r: 0.24,
    },
  ];

  let curX = x;
  let curZ = z;
  let curVx = vx;
  let curVz = vz;
  let anyHit = false;
  let accumNx = 0;
  let accumNz = 0;
  let worstImpactDot = 0;

  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const cx = curX + c.offX;
    const cz = curZ + c.offZ;
    const res = resolveLcg3HorizontalCollisions(
      index,
      cx,
      cz,
      groundY,
      curVx,
      curVz,
      c.r,
      prevX + c.offX,
      prevZ + c.offZ
    );
    if (res.hit) {
      curX += res.x - cx;
      curZ += res.z - cz;
      curVx = res.vx;
      curVz = res.vz;
      anyHit = true;
      accumNx += res.hitNormalX;
      accumNz += res.hitNormalZ;
      if (res.impactDot < worstImpactDot) worstImpactDot = res.impactDot;
    }
  }

  const nLen = Math.hypot(accumNx, accumNz);
  return {
    x: curX,
    z: curZ,
    vx: curVx,
    vz: curVz,
    hit: anyHit,
    hitNormalX: nLen > 1e-6 ? accumNx / nLen : 0,
    hitNormalZ: nLen > 1e-6 ? accumNz / nLen : 0,
    impactDot: worstImpactDot,
  };
}

export interface Lcg3PhysicsParams {
  x: number;
  z: number;
  groundY: number;
  heading: number;
  speedMps: number;
  steerInput: number;
  steerAngle: number;
  steerVel: number;
  pedalHeld: boolean;
  sprintHeld: boolean;
  skidHeld: boolean;
  backpedalHeld?: boolean;
  aeroBonus: number;
  rollBonus: number;
  coastTargetWorldMps?: number;
  sprintTargetWorldMps?: number;
  sprintBlend?: number;
  accelScale?: number;
  skidGripMult?: number;
  brakeForceMult?: number;
  windDragAdd?: number;
  maxSteerAngleDeg?: number;
  /** Current bike vertical height (used so bunny hops clear barriers and land on raised platforms) */
  bikeBottomY?: number;
  /** Whether the bike is currently airborne */
  isAirborne?: boolean;
  /** Oriented bike & rider footprint dimensions */
  orientedFootprint?: Omit<Lcg3BikeFootprint, 'heading'>;
  /** Eased wheelie intensity 0..1 */
  wheelieIntensity?: number;
  /** Wheelie balance drift pull -1.25..1.25 */
  wheelieBalanceDrift?: number;
  dt: number;
}

export interface Lcg3PhysicsResult {
  x: number;
  z: number;
  groundY: number;
  gradePercent: number;
  heading: number;
  speedMps: number;
  steerAngle: number;
  steerVel: number;
  leanAngle: number;
  ds: number;
  bumpedWall: boolean;
  bumpedCurb: boolean;
  curbImpactSpeedMps: number;
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Full 360-degree open-world city cycling step with slope gravity,
 * multi-level mesh ground tracking, and substepped mesh wall collisions.
 */
export function stepLcg3FreeRoamPhysics(
  p: Lcg3PhysicsParams,
  index: Lcg3CollisionIndex | null
): Lcg3PhysicsResult {
  const {
    x,
    z,
    groundY: prevGroundY,
    heading: prevHeading,
    speedMps: prevSpeed,
    steerInput,
    steerAngle: prevSteer,
    steerVel: prevSteerVel,
    pedalHeld,
    sprintHeld,
    skidHeld,
    backpedalHeld = false,
    aeroBonus,
    rollBonus,
    coastTargetWorldMps = 48 / (3.6 * SPEED_CALIBRATION_RATIO),
    sprintTargetWorldMps = 58 / (3.6 * SPEED_CALIBRATION_RATIO),
    sprintBlend,
    accelScale = 0.64,
    skidGripMult = 1.0,
    brakeForceMult = 1.0,
    windDragAdd = 0,
    maxSteerAngleDeg = DEFAULT_MAX_STEER_DEG,
    bikeBottomY,
    isAirborne = false,
    orientedFootprint,
    wheelieIntensity = 0,
    wheelieBalanceDrift = 0,
    dt,
  } = p;

  const brakeOrReverseHeld = skidHeld || backpedalHeld;
  const WHEELBASE_M = 1.0;
  const effectiveSprint =
    typeof sprintBlend === 'number' && Number.isFinite(sprintBlend)
      ? Math.max(0, Math.min(1, sprintBlend))
      : sprintHeld
      ? 1
      : 0;
  const safeAccelScale = Math.max(0.2, Math.min(2.2, accelScale));

  // Estimate ground slope ahead/behind along current bike heading
  let gradeRad = 0;
  if (index) {
    const fwdX = Math.sin(prevHeading);
    const fwdZ = -Math.cos(prevHeading);
    const hFront = queryLcg3GroundHeight(index, x + fwdX * 0.65, z + fwdZ * 0.65, prevGroundY, 0.95);
    const hBack = queryLcg3GroundHeight(index, x - fwdX * 0.65, z - fwdZ * 0.65, prevGroundY, 0.95);
    if (hFront.found && hBack.found) {
      const rise = hFront.y - hBack.y;
      gradeRad = Math.max(-0.45, Math.min(0.45, Math.atan2(rise, 1.3)));
    }
  }
  const gradePercent = Math.tan(gradeRad) * 100;
  const gravityAcc = -9.81 * Math.sin(gradeRad) * 1.45;
  const downhillExtra = gradePercent < -1.0 ? Math.min(10, (-gradePercent - 1) * 0.85) : 0;
  const baseTopSpeed =
    coastTargetWorldMps + (sprintTargetWorldMps - coastTargetWorldMps) * effectiveSprint;
  const topSpeed = baseTopSpeed + downhillExtra;

  let nextSpeed = prevSpeed;
  if (prevSpeed <= 0.15 && brakeOrReverseHeld && !pedalHeld) {
    nextSpeed = Math.max(-1.85, prevSpeed - 4.4 * dt);
  } else if (prevSpeed < 0 && !pedalHeld) {
    nextSpeed = Math.min(0, prevSpeed + 2.4 * dt);
  } else {
    const pedalPower = 9.4 + (14.5 - 9.4) * effectiveSprint;
    const pedalAcc = pedalHeld
      ? pedalPower *
        safeAccelScale *
        rollBonus *
        Math.max(0.18, 1 - Math.max(0, prevSpeed) / Math.max(4, topSpeed))
      : 0;
    const rollingDrag =
      prevSpeed > 0.05
        ? 0.24 + (0.0038 / aeroBonus + windDragAdd * 0.04) * prevSpeed * prevSpeed
        : 0;
    const skidDecel = 9.8 * skidGripMult * brakeForceMult;
    const backDecel = 7.6 * brakeForceMult;
    const brakeDecel = skidHeld ? skidDecel : backpedalHeld ? backDecel : 0;

    nextSpeed = prevSpeed + (gravityAcc + pedalAcc - rollingDrag - brakeDecel) * dt;
    if (!brakeOrReverseHeld && nextSpeed < 0) nextSpeed = 0;
    nextSpeed = Math.max(-1.85, Math.min(topSpeed, nextSpeed));
  }

  // Speed-sensitive 360-degree steering: sharp & fast at low speed, narrower & steadier at high speed
  const skidIntensity = skidHeld && nextSpeed > 0.35 ? 1 : 0;
  const law = computeSpeedSensitiveSteeringLaw(nextSpeed, maxSteerAngleDeg, skidIntensity, 0.24);
  const targetSteer = -steerInput * law.maxSteerRad;

  const steerAccel = (targetSteer - prevSteer) * law.springK - prevSteerVel * law.damping;
  const steerVel = Math.max(
    -law.maxSteerRateRadPerSec,
    Math.min(law.maxSteerRateRadPerSec, prevSteerVel + steerAccel * dt)
  );
  const steerAngle = Math.max(
    -law.maxSteerRad * 1.05,
    Math.min(law.maxSteerRad * 1.05, prevSteer + steerVel * dt)
  );

  const safeWheelie = Math.max(0, Math.min(1, wheelieIntensity));
  const frontGripFactor = (1 - skidIntensity * 0.52) * (1 - safeWheelie * 0.64);
  const forkYawRate = -(nextSpeed / WHEELBASE_M) * Math.tan(steerAngle) * frontGripFactor * law.turnGain;
  const wheelieDriftRate = wheelieBalanceDrift * (0.42 + 0.38 * safeWheelie) * safeWheelie;
  const nextHeading = wrapAngleRad(prevHeading + (forkYawRate + wheelieDriftRate) * dt);

  const totalDs = nextSpeed * dt;
  const substeps = Math.max(1, Math.min(4, Math.ceil(Math.abs(totalDs) / 0.22)));
  const subDs = totalDs / substeps;

  let curX = x;
  let curZ = z;
  let curGroundY = prevGroundY;
  const effBottomY =
    typeof bikeBottomY === 'number' && Number.isFinite(bikeBottomY)
      ? Math.max(prevGroundY, bikeBottomY)
      : prevGroundY;
  let curVx = Math.sin(nextHeading) * nextSpeed;
  let curVz = -Math.cos(nextHeading) * nextSpeed;
  let bumpedWall = false;
  let bumpedCurb = false;
  let curbImpactSpeedMps = 0;

  for (let s = 0; s < substeps; s++) {
    const prevStepX = curX;
    const prevStepZ = curZ;
    const fwdX = Math.sin(nextHeading);
    const fwdZ = -Math.cos(nextHeading);
    const candX = curX + fwdX * subDs;
    const candZ = curZ + fwdZ * subDs;

    if (index) {
      const collisionBaseY = isAirborne ? Math.max(curGroundY, effBottomY) : curGroundY;
      const col = resolveLcg3OrientedBikeCollisions(
        index,
        candX,
        candZ,
        collisionBaseY,
        curVx,
        curVz,
        {
          heading: nextHeading,
          leanAngle: wheelieBalanceDrift * 0.15,
          ...orientedFootprint,
        },
        prevStepX,
        prevStepZ
      );
      curX = col.x;
      curZ = col.z;
      curVx = col.vx;
      curVz = col.vz;
      if (col.hit) {
        bumpedWall = true;
        // Detect sharp front/oblique curb or barrier impact on ground
        if (!isAirborne && Math.abs(col.impactDot) >= 0.45) {
          curbImpactSpeedMps = Math.max(curbImpactSpeedMps, Math.abs(nextSpeed));
        }
      }

      if (!isAirborne) {
        const gHit = queryLcg3GroundHeight(index, curX, curZ, curGroundY, 0.55);
        if (gHit.found) {
          const stepRise = gHit.y - curGroundY;
          if (Math.abs(stepRise) <= 0.014) {
            // Ignore tiny mesh/tile seam jitter so the bike stays planted smoothly
          } else if (stepRise <= 0.055) {
            curGroundY = gHit.y;
          } else {
            // Distinguish smooth rideable ramp vs sharp vertical curb step
            const stepDist = Math.hypot(curX - prevStepX, curZ - prevStepZ);
            const midHit = queryLcg3GroundHeight(
              index,
              (prevStepX + curX) * 0.5,
              (prevStepZ + curZ) * 0.5,
              curGroundY,
              0.55
            );
            const r1 = midHit.found ? Math.abs(midHit.y - curGroundY) : 0;
            const r2 = midHit.found ? Math.abs(gHit.y - midHit.y) : stepRise;
            const sharpMidJump = Math.max(r1, r2) > Math.max(0.055, stepDist * 0.55);
            const flatStepTop = gHit.ny >= 0.985 && stepRise > 0.055;
            const tooSteep = stepRise > Math.max(0.07, stepDist * 0.85);
            if (!flatStepTop && !sharpMidJump && !tooSteep) {
              curGroundY = gHit.y;
            } else {
              // Curb hit while grounded: try axis-separated slide along the sidewalk edge before stopping
              const canSlideX = (() => {
                if (Math.abs(curX - prevStepX) < 1e-4) return null;
                const hx = queryLcg3GroundHeight(index, curX, prevStepZ, curGroundY, 0.55);
                if (!hx.found || hx.y - curGroundY <= 0.055) {
                  return hx.found && Math.abs(hx.y - curGroundY) > 0.014 ? hx.y : curGroundY;
                }
                return null;
              })();
              const canSlideZ = (() => {
                if (Math.abs(curZ - prevStepZ) < 1e-4) return null;
                const hz = queryLcg3GroundHeight(index, prevStepX, curZ, curGroundY, 0.55);
                if (!hz.found || hz.y - curGroundY <= 0.055) {
                  return hz.found && Math.abs(hz.y - curGroundY) > 0.014 ? hz.y : curGroundY;
                }
                return null;
              })();

              if (canSlideX !== null && (canSlideZ === null || Math.abs(curX - prevStepX) >= Math.abs(curZ - prevStepZ))) {
                curZ = prevStepZ;
                curGroundY = canSlideX;
                curVz *= 0.1;
                bumpedWall = true;
                if (Math.abs(nextSpeed) >= 2.2) {
                  bumpedCurb = true;
                  curbImpactSpeedMps = Math.max(curbImpactSpeedMps, Math.abs(curVz) * 0.5);
                }
              } else if (canSlideZ !== null) {
                curX = prevStepX;
                curGroundY = canSlideZ;
                curVx *= 0.1;
                bumpedWall = true;
                if (Math.abs(nextSpeed) >= 2.2) {
                  bumpedCurb = true;
                  curbImpactSpeedMps = Math.max(curbImpactSpeedMps, Math.abs(curVx) * 0.5);
                }
              } else {
                // Dead-on curb block: stay on road surface and stop pushing into the curb
                const impactMag = Math.abs(nextSpeed);
                curX = prevStepX;
                curZ = prevStepZ;
                curVx = 0;
                curVz = 0;
                bumpedWall = true;
                if (impactMag >= 1.2) {
                  bumpedCurb = true;
                  curbImpactSpeedMps = Math.max(curbImpactSpeedMps, impactMag);
                }
                break;
              }
            }
          }
        }
      } else {
        // Airborne: only land on raised surfaces (curbs/sidewalks/ledges) if hop cleared them
        const gHit = queryLcg3GroundHeight(index, curX, curZ, effBottomY, 0.08);
        if (gHit.found && gHit.y <= effBottomY + 0.06) {
          curGroundY = gHit.y;
        }
      }
    } else {
      curX = candX;
      curZ = candZ;
    }
  }

  if (bumpedCurb && curVx === 0 && curVz === 0) {
    // Dead-on stop so the next frame doesn't keep slamming into the curb lip
    nextSpeed = 0;
  } else if (bumpedCurb) {
    nextSpeed = (nextSpeed >= 0 ? 1 : -1) * Math.min(Math.abs(nextSpeed) * 0.55, Math.hypot(curVx, curVz));
  } else if (bumpedWall) {
    // Project velocity back onto bike forward axis after wall slide
    const slideSpeed = Math.hypot(curVx, curVz);
    const sign = nextSpeed >= 0 ? 1 : -1;
    nextSpeed = sign * Math.min(Math.abs(nextSpeed), slideSpeed * 0.92);
  }

  const wheelieLeanBias = wheelieBalanceDrift * 0.26 * safeWheelie;
  const targetLean =
    nextSpeed < 0
      ? 0
      : Math.max(-0.52, Math.min(0.52, forkYawRate * 0.46 + wheelieLeanBias));

  return {
    x: curX,
    z: curZ,
    groundY: curGroundY,
    gradePercent,
    heading: nextHeading,
    speedMps: nextSpeed,
    steerAngle,
    steerVel,
    leanAngle: targetLean,
    ds: totalDs,
    bumpedWall,
    bumpedCurb,
    curbImpactSpeedMps,
  };
}
