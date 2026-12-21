import * as THREE from 'three';

export interface CableColliderCapsule {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
}

export interface CableCollisionOptions {
  /** Preferred X push direction (-1 left, +1 right) if a spine point lands dead-center on a tube axis. */
  preferredSideSign?: -1 | 1;
  /** Normalized arc fraction [0..1] over which the start endpoint gently blends from anchored to full collision. */
  startPinFraction?: number;
  /** Normalized arc fraction [0..1] over which the end endpoint gently blends from anchored to full collision. */
  endPinFraction?: number;
  /** Extra clearance around tube radii in meters (default 0.0025). */
  clearance?: number;
  /** Number of push-out + fairing relaxation passes (default 3). */
  iterations?: number;
}

const _smoothed = new THREE.Vector3();

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pushPointOutOfCapsules(
  pt: THREE.Vector3,
  colliders: readonly CableColliderCapsule[],
  cableRadius: number,
  weight: number,
  preferredSideSign: -1 | 1
): boolean {
  let pushed = false;
  for (let c = 0; c < colliders.length; c++) {
    const cap = colliders[c];
    const abx = cap.bx - cap.ax;
    const aby = cap.by - cap.ay;
    const abz = cap.bz - cap.az;
    const abLenSq = abx * abx + aby * aby + abz * abz;

    let t = 0;
    if (abLenSq > 1e-10) {
      const apx = pt.x - cap.ax;
      const apy = pt.y - cap.ay;
      const apz = pt.z - cap.az;
      t = (apx * abx + apy * aby + apz * abz) / abLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }

    const cx = cap.ax + abx * t;
    const cy = cap.ay + aby * t;
    const cz = cap.az + abz * t;

    let dx = pt.x - cx;
    let dy = pt.y - cy;
    let dz = pt.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    const minR = cap.radius + cableRadius;

    if (distSq < minR * minR) {
      if (distSq > 1e-10) {
        const dist = Math.sqrt(distSq);
        const push = ((minR - dist) / dist) * weight;
        pt.x += dx * push;
        pt.y += dy * push;
        pt.z += dz * push;
      } else {
        // Point sits right on the tube axis; pick a deterministic outward vector orthogonal to the tube axis
        const absAx = Math.abs(abx);
        const absAz = Math.abs(abz);
        if (absAx < 0.9 * Math.sqrt(abLenSq + 1e-10)) {
          dx = preferredSideSign;
          dy = 0.22;
          dz = absAz < 0.2 ? 0.15 : 0;
        } else {
          dx = 0;
          dy = 0.65;
          dz = -0.76;
        }
        const nLen = Math.hypot(dx, dy, dz) || 1;
        const push = (minR / nLen) * weight;
        pt.x += dx * push;
        pt.y += dy * push;
        pt.z += dz * push;
      }
      pushed = true;
    }
  }
  return pushed;
}

/**
 * Resolves intersections between a sampled cable polyline and frame/fork capsule colliders in-place
 * while keeping lever ferrules and frame ports anchored. Zero heap allocations.
 */
export function resolveCableSpineFrameCollisions(
  spine: THREE.Vector3[],
  cableRadius: number,
  colliders: readonly CableColliderCapsule[],
  options: CableCollisionOptions = {}
): void {
  const count = spine.length;
  if (count < 3 || colliders.length === 0) return;

  const preferredSideSign = options.preferredSideSign ?? -1;
  const startPin = Math.max(0.01, Math.min(0.45, options.startPinFraction ?? 0.08));
  const endPin = Math.max(0.01, Math.min(0.45, options.endPinFraction ?? 0.08));
  const clearance = options.clearance ?? 0.0025;
  const iterations = Math.max(1, Math.min(6, options.iterations ?? 3));
  const effRadius = Math.max(0.001, cableRadius + clearance);
  const invLast = 1 / (count - 1);

  for (let pass = 0; pass < iterations; pass++) {
    for (let i = 1; i < count - 1; i++) {
      const u = i * invLast;
      const wStart = smoothstep01(0, startPin, u);
      const wEnd = smoothstep01(0, endPin, 1 - u);
      const weight = wStart * wEnd;
      if (weight <= 0.001) continue;
      pushPointOutOfCapsules(spine[i], colliders, effRadius, weight, preferredSideSign);
    }

    // Gentle Laplacian fairing between collision projections so the cable wraps cleanly without sharp kinks
    if (pass < iterations - 1) {
      for (let i = 1; i < count - 1; i++) {
        const u = i * invLast;
        const weight = smoothstep01(0, startPin, u) * smoothstep01(0, endPin, 1 - u);
        if (weight <= 0.001) continue;
        _smoothed.copy(spine[i - 1]).add(spine[i + 1]).multiplyScalar(0.5);
        spine[i].lerp(_smoothed, 0.24 * weight);
      }
    }
  }

  // Final hard projection pass so exterior points strictly clear frame tubes after smoothing
  for (let i = 1; i < count - 1; i++) {
    const u = i * invLast;
    const weight = smoothstep01(0, startPin, u) * smoothstep01(0, endPin, 1 - u);
    if (weight <= 0.001) continue;
    pushPointOutOfCapsules(spine[i], colliders, effRadius, weight, preferredSideSign);
  }
}

export function setCapsuleFromPoints(
  out: CableColliderCapsule,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number
): CableColliderCapsule {
  out.ax = a.x;
  out.ay = a.y;
  out.az = a.z;
  out.bx = b.x;
  out.by = b.y;
  out.bz = b.z;
  out.radius = radius;
  return out;
}
