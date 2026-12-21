export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Pure analytical 2-bone Inverse Kinematics solver in 3D.
 * Given root joint (e.g. hip), target (e.g. pedal), bone lengths (upperLen, lowerLen),
 * and a pole direction hint (e.g. forward -Z for knees, backward +Z for elbows),
 * writes the mid joint (knee/elbow) world/local coordinates into `outMid` and clamped target into `outEnd`.
 */
export function solveTwoBoneIK(
  root: Vec3Like,
  target: Vec3Like,
  upperLen: number,
  lowerLen: number,
  poleHint: Vec3Like,
  outMid: Vec3Like,
  outEnd?: Vec3Like
): void {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const dz = target.z - root.z;
  const rawDist = Math.hypot(dx, dy, dz);

  const minReach = Math.abs(upperLen - lowerLen) + 0.015;
  const maxReach = upperLen + lowerLen - 0.008;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const invRaw = rawDist > 1e-6 ? 1 / rawDist : 0;
  const dirX = rawDist > 1e-6 ? dx * invRaw : 0;
  const dirY = rawDist > 1e-6 ? dy * invRaw : -1;
  const dirZ = rawDist > 1e-6 ? dz * invRaw : 0;

  if (outEnd) {
    outEnd.x = root.x + dirX * dist;
    outEnd.y = root.y + dirY * dist;
    outEnd.z = root.z + dirZ * dist;
  }

  // Law of cosines for distance along root->target axis (a) and perpendicular height (h)
  const a = (upperLen * upperLen - lowerLen * lowerLen + dist * dist) / (2 * dist);
  const hSq = Math.max(0, upperLen * upperLen - a * a);
  const h = Math.sqrt(hSq);

  // Orthonormalize poleHint perpendicular to dir
  const dot = poleHint.x * dirX + poleHint.y * dirY + poleHint.z * dirZ;
  let px = poleHint.x - dot * dirX;
  let py = poleHint.y - dot * dirY;
  let pz = poleHint.z - dot * dirZ;
  let pLen = Math.hypot(px, py, pz);

  if (pLen < 1e-5) {
    // Fallback perpendicular axis
    px = 0;
    py = 0;
    pz = -1;
    const d2 = px * dirX + py * dirY + pz * dirZ;
    px -= d2 * dirX;
    py -= d2 * dirY;
    pz -= d2 * dirZ;
    pLen = Math.hypot(px, py, pz) || 1;
  }

  const invP = 1 / pLen;
  px *= invP;
  py *= invP;
  pz *= invP;

  outMid.x = root.x + dirX * a + px * h;
  outMid.y = root.y + dirY * a + py * h;
  outMid.z = root.z + dirZ * a + pz * h;
}
