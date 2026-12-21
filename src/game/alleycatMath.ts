import { SPEED_CALIBRATION_RATIO } from './environmentMath';
import { DEFAULT_MAX_STEER_DEG, computeSpeedSensitiveSteeringLaw } from './rideMath';

/**
 * Manila Alleycat 6-Lane Urban Highway (flat y = 0, 3 lanes each direction).
 *
 * Cross-section around X = 0:
 *  - Left 3 oncoming lanes (+Z travel): X = -7.5, -4.8, -2.1 (2.7m lane width)
 *  - Center painted median buffer around X = 0 (-0.95 .. +0.95)
 *  - Right 3 forward lanes (-Z travel): X = +2.1, +4.8, +7.5 (2.7m lane width)
 *  - Total highway width: 18.6m (half-width 9.3m, barrier/curb playable limit ±8.8m)
 */

export const ALLEYCAT_TILE_SIZE = 64;
export const ALLEYCAT_MAIN_HALF_W = 9.3; // 18.6m 6-lane Manila highway
export const ALLEYCAT_PLAYABLE_HALF_W = 8.8;
export const ALLEYCAT_ALLEY_HALF_W = 2.2;
export const ALLEYCAT_BLOCK_MIN = 10.6; // sidewalk curb outside 6-lane highway
export const ALLEYCAT_BLOCK_MAX = 31.0;

/**
 * 6-lane highway lane centers (3 oncoming lanes on left, 3 forward lanes on right):
 * Adjacent lane spacing = 2.7m (typical car width 1.72..1.94m -> ~0.82m filtering gap).
 */
export const ALLEYCAT_LANE_CENTERS_X = [-7.5, -4.8, -2.1, 2.1, 4.8, 7.5] as const;

export interface HighwayTrafficBody {
  laneIdx: number;
  x: number;
  z: number;
  speedMps: number;
  targetSpeedMps: number;
  halfLength: number;
  halfWidth: number;
  isStoppedJam?: boolean;
}

export interface AlleycatBuildingBlock {
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
}

export function getNearbyAlleycatBlocks(
  worldX: number,
  worldZ: number
): AlleycatBuildingBlock[] {
  const baseTileZ = Math.round(worldZ / ALLEYCAT_TILE_SIZE) * ALLEYCAT_TILE_SIZE;
  const midX = (ALLEYCAT_BLOCK_MIN + ALLEYCAT_BLOCK_MAX) * 0.5;
  const halfW = (ALLEYCAT_BLOCK_MAX - ALLEYCAT_BLOCK_MIN) * 0.5;
  const blocks: AlleycatBuildingBlock[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 0, 1]) {
      blocks.push({
        centerX: sx * midX + Math.round(worldX / 1000) * 0,
        centerZ: baseTileZ + sz * ALLEYCAT_TILE_SIZE,
        halfW,
        halfD: ALLEYCAT_TILE_SIZE * 0.45,
      });
    }
  }
  return blocks;
}

export function resolveAlleycatBlockCollision(
  x: number,
  z: number,
  heading: number,
  speedMps: number,
  bikeRadius = 0.44,
  halfWidth?: number,
  halfLengthFront?: number
): { x: number; z: number; heading: number; speedMps: number; hit: boolean } {
  const latExtent =
    typeof halfWidth === 'number' && typeof halfLengthFront === 'number'
      ? halfWidth * Math.abs(Math.cos(heading)) + halfLengthFront * Math.abs(Math.sin(heading))
      : bikeRadius * 0.3;
  const maxX = ALLEYCAT_PLAYABLE_HALF_W - latExtent;
  if (x < -maxX) {
    return {
      x: -maxX,
      z,
      heading: Math.max(0.03, -heading * 0.45),
      speedMps: speedMps * 0.52,
      hit: true,
    };
  }
  if (x > maxX) {
    return {
      x: maxX,
      z,
      heading: Math.min(-0.03, -heading * 0.45),
      speedMps: speedMps * 0.52,
      hit: true,
    };
  }
  return { x, z, heading, speedMps, hit: false };
}

const _laneBuckets: HighwayTrafficBody[][] = [[], [], [], [], [], []];

/**
 * Pure deterministic bumper-to-bumper highway traffic & car-to-car collision solver:
 * - Zero car-to-car overlap across all 6 lanes (lanes 0..2 oncoming +Z, lanes 3..5 forward -Z).
 * - Trailing vehicles smoothly brake when approaching slower/stopped jam cars ahead and never
 *   interpenetrate bumpers (`minBumperGap` strictly preserved).
 */
export function stepHighwayTrafficCollisions<T extends HighwayTrafficBody>(
  vehicles: T[],
  dt: number,
  minBumperGap = 0.85
): void {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  for (let l = 0; l < _laneBuckets.length; l++) {
    _laneBuckets[l].length = 0;
  }

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const lane = Math.max(0, Math.min(5, v.laneIdx));
    _laneBuckets[lane].push(v);
  }

  // Forward lanes 3..5 move toward -Z (positive speedMps -> z -= speedMps * dt).
  // Lead vehicle has the SMALLEST z.
  for (let lane = 3; lane <= 5; lane++) {
    const list = _laneBuckets[lane];
    if (list.length === 0) continue;
    list.sort((a, b) => a.z - b.z);

    const lead = list[0];
    const leadTarget = lead.isStoppedJam ? 0 : Math.max(0, lead.targetSpeedMps);
    lead.speedMps += (leadTarget - lead.speedMps) * Math.min(1, safeDt * 3.5);
    lead.z -= lead.speedMps * safeDt;

    for (let i = 1; i < list.length; i++) {
      const ahead = list[i - 1];
      const behind = list[i];
      const desiredTarget = behind.isStoppedJam ? 0 : Math.max(0, behind.targetSpeedMps);

      // Compute lookahead gap before moving
      const aheadBackZ = ahead.z + ahead.halfLength;
      const behindFrontZ = behind.z - behind.halfLength;
      const gapBefore = behindFrontZ - aheadBackZ;

      let effectiveTarget = desiredTarget;
      if (gapBefore < 7.5) {
        const followT = Math.max(0, Math.min(1, (gapBefore - minBumperGap) / (7.5 - minBumperGap)));
        const maxFollowSpeed = ahead.speedMps + followT * Math.max(0, desiredTarget - ahead.speedMps);
        effectiveTarget = Math.min(desiredTarget, Math.max(0, maxFollowSpeed));
      }

      const rate = effectiveTarget < behind.speedMps ? 7.5 : 2.8;
      behind.speedMps += (effectiveTarget - behind.speedMps) * Math.min(1, safeDt * rate);
      behind.z -= behind.speedMps * safeDt;

      // Strict bumper-to-bumper collision resolution: behind cannot overlap ahead
      const minCenterZ = ahead.z + ahead.halfLength + behind.halfLength + minBumperGap;
      if (behind.z < minCenterZ) {
        behind.z = minCenterZ;
        if (behind.speedMps > ahead.speedMps) {
          behind.speedMps = Math.max(0, ahead.speedMps);
        }
      }
    }
  }

  // Oncoming lanes 0..2 move toward +Z (negative speedMps -> z -= speedMps * dt increases z).
  // Lead vehicle has the LARGEST z.
  for (let lane = 0; lane <= 2; lane++) {
    const list = _laneBuckets[lane];
    if (list.length === 0) continue;
    list.sort((a, b) => b.z - a.z);

    const lead = list[0];
    const leadTarget = lead.isStoppedJam ? 0 : Math.min(0, lead.targetSpeedMps);
    lead.speedMps += (leadTarget - lead.speedMps) * Math.min(1, safeDt * 3.5);
    lead.z -= lead.speedMps * safeDt;

    for (let i = 1; i < list.length; i++) {
      const ahead = list[i - 1];
      const behind = list[i];
      const desiredTarget = behind.isStoppedJam ? 0 : Math.min(0, behind.targetSpeedMps);

      const aheadBackZ = ahead.z - ahead.halfLength;
      const behindFrontZ = behind.z + behind.halfLength;
      const gapBefore = aheadBackZ - behindFrontZ;

      let effectiveTarget = desiredTarget;
      if (gapBefore < 7.5) {
        const followT = Math.max(0, Math.min(1, (gapBefore - minBumperGap) / (7.5 - minBumperGap)));
        const maxFollowMag = Math.abs(ahead.speedMps) + followT * Math.max(0, Math.abs(desiredTarget) - Math.abs(ahead.speedMps));
        effectiveTarget = -Math.min(Math.abs(desiredTarget), maxFollowMag);
      }

      const rate = Math.abs(effectiveTarget) < Math.abs(behind.speedMps) ? 7.5 : 2.8;
      behind.speedMps += (effectiveTarget - behind.speedMps) * Math.min(1, safeDt * rate);
      behind.z -= behind.speedMps * safeDt;

      // Strict bumper-to-bumper collision resolution: behind cannot pass ahead
      const maxCenterZ = ahead.z - (ahead.halfLength + behind.halfLength + minBumperGap);
      if (behind.z > maxCenterZ) {
        behind.z = maxCenterZ;
        if (behind.speedMps < ahead.speedMps) {
          behind.speedMps = Math.min(0, ahead.speedMps);
        }
      }
    }
  }
}

export interface AlleycatStepParams {
  x: number;
  z: number;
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
  wheelieIntensity?: number;
  wheelieBalanceDrift?: number;
  bikeHalfWidth?: number;
  bikeHalfLengthFront?: number;
  dt: number;
}

export interface AlleycatStepResult {
  x: number;
  z: number;
  heading: number;
  speedMps: number;
  steerAngle: number;
  steerVel: number;
  leanAngle: number;
  ds: number;
  bumpedWall: boolean;
}

/**
 * Flat 6-lane Manila Alleycat speed/propulsion step.
 * Uses identical steering physics parameters as `stepBicycleSteering` (maxSteerRad, springK, damping, heading cap)
 * so steering feels 100% consistent across every map.
 */
export function stepAlleycatPhysics(p: AlleycatStepParams): AlleycatStepResult {
  const {
    x,
    z,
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
    wheelieIntensity = 0,
    wheelieBalanceDrift = 0,
    bikeHalfWidth,
    bikeHalfLengthFront,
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

  const topSpeed =
    coastTargetWorldMps + (sprintTargetWorldMps - coastTargetWorldMps) * effectiveSprint;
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
        ? 0.28 + (0.0042 / aeroBonus + windDragAdd * 0.04) * prevSpeed * prevSpeed
        : 0;
    const skidDecel = 9.8 * skidGripMult * brakeForceMult;
    const backDecel = 7.6 * brakeForceMult;
    const brakeDecel = skidHeld ? skidDecel : backpedalHeld ? backDecel : 0;

    nextSpeed = prevSpeed + (pedalAcc - rollingDrag - brakeDecel) * dt;
    if (!brakeOrReverseHeld && nextSpeed < 0) nextSpeed = 0;
    nextSpeed = Math.max(-1.85, Math.min(topSpeed, nextSpeed));
  }

  // Speed-sensitive steering: sharp & fast at low speed, narrower radius/speed at high speed
  const skidIntensity = skidHeld && nextSpeed > 0.35 ? 1 : 0;
  const law = computeSpeedSensitiveSteeringLaw(nextSpeed, maxSteerAngleDeg, skidIntensity, 0.26);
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
  const baseCentering =
    Math.abs(steerInput) < 0.08 ? -prevHeading * 0.72 : -prevHeading * 0.12;
  const centeringRate = baseCentering * (1 - safeWheelie * 0.85);
  const wheelieDriftRate = wheelieBalanceDrift * (0.42 + 0.38 * safeWheelie) * safeWheelie;

  let nextHeading = prevHeading + (forkYawRate + centeringRate + wheelieDriftRate) * dt;
  const MAX_HEADING = 0.48 + safeWheelie * 0.16;
  if (nextHeading > MAX_HEADING) nextHeading = MAX_HEADING;
  if (nextHeading < -MAX_HEADING) nextHeading = -MAX_HEADING;

  const ds = nextSpeed * dt;
  const fwdX = Math.sin(nextHeading);
  const fwdZ = -Math.cos(nextHeading);

  const rawX = x + fwdX * ds;
  const rawZ = z + fwdZ * ds;

  const resolved = resolveAlleycatBlockCollision(
    rawX,
    rawZ,
    nextHeading,
    nextSpeed,
    0.44,
    bikeHalfWidth,
    bikeHalfLengthFront
  );

  const wheelieLeanBias = wheelieBalanceDrift * 0.26 * safeWheelie;
  const targetLean =
    nextSpeed < 0
      ? 0
      : Math.max(-0.52, Math.min(0.52, forkYawRate * 0.46 + nextHeading * 0.34 + wheelieLeanBias));

  return {
    x: resolved.x,
    z: resolved.z,
    heading: resolved.heading,
    speedMps: resolved.speedMps,
    steerAngle,
    steerVel,
    leanAngle: targetLean,
    ds,
    bumpedWall: resolved.hit,
  };
}
