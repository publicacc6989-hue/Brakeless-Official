import type { MapId } from './types.ts';
import {
  getSwissAlpsRoadCenterX,
  getSwissAlpsRoadDxDz,
  getSwissAlpsRoadElevationY,
  SWISS_ALPS_ROAD_HALF_WIDTH,
} from './swissAlpsMath.ts';

/**
 * Pure deterministic + seeded randomized downhill road geometry and traffic math.
 * Coordinate convention:
 * - Road advances along -Z (so progress `s = -z` >= 0 as the rider descends).
 * - Elevation `y` drops smoothly with sweeping S-curves and varying downhill grades.
 * - Mountain Pass width is 9.6m; Manila Alleycat dense avenue width is 11.2m (10.0m curb-to-curb playable).
 */

export const ROAD_HALF_WIDTH = 4.8; // Default mountain asphalt half-width (9.6m total)
export const PLAYABLE_HALF_WIDTH = 4.35; // Default guardrail clearance
export const DOWNHILL_LANE_CENTER = 2.25;
export const ONCOMING_LANE_CENTER = -2.25;

export interface RoadDimensions {
  roadHalfWidth: number;
  playableHalfWidth: number;
  downhillLaneCenter: number;
  oncomingLaneCenter: number;
}

export function getRoadDims(mapId: MapId): RoadDimensions {
  if (mapId === 'alleycat') {
    // 18.6m 6-lane Manila urban highway (3 lanes each side + center divider)
    return {
      roadHalfWidth: 9.3,
      playableHalfWidth: 8.75,
      downhillLaneCenter: 4.8,
      oncomingLaneCenter: -4.8,
    };
  }
  if (mapId === 'philippines' || mapId === 'philippines-race') {
    return {
      roadHalfWidth: 10.8,
      playableHalfWidth: 10.1,
      downhillLaneCenter: 5.4,
      oncomingLaneCenter: -5.4,
    };
  }
  if (mapId === 'drag-sprint') {
    return {
      roadHalfWidth: 3.2,
      playableHalfWidth: 2.9,
      downhillLaneCenter: -1.35,
      oncomingLaneCenter: 1.35,
    };
  }
  if (mapId === 'swiss-alps') {
    return {
      roadHalfWidth: SWISS_ALPS_ROAD_HALF_WIDTH,
      playableHalfWidth: SWISS_ALPS_ROAD_HALF_WIDTH - 0.35,
      downhillLaneCenter: 2.1,
      oncomingLaneCenter: -2.1,
    };
  }
  return {
    roadHalfWidth: ROAD_HALF_WIDTH,
    playableHalfWidth: PLAYABLE_HALF_WIDTH,
    downhillLaneCenter: DOWNHILL_LANE_CENTER,
    oncomingLaneCenter: ONCOMING_LANE_CENTER,
  };
}

export interface TerrainSeedParams {
  seed: number;
  mapId: MapId;
  freq1: number;
  freq2: number;
  freq3: number;
  amp1: number;
  amp2: number;
  amp3: number;
  phase1: number;
  phase2: number;
  phase3: number;
  baseGrade: number; // 0.065 .. 0.135
  gradeWaveAmp: number;
  gradeWaveFreq: number;
  gradePhase: number;
  cliffFlipFreq: number;
  cliffPhase: number;
  terrainRoughness: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTerrainParams(
  seed: number,
  mapId: MapId = 'mountain'
): TerrainSeedParams {
  const rng = mulberry32(seed);
  if (mapId === 'alleycat' || mapId === 'drag-sprint') {
    // Flat Manila Alleycat urban free-roam grid (y = 0, 0% grade)
    return {
      seed,
      mapId,
      freq1: 0.009,
      freq2: 0.023,
      freq3: 0.0045,
      amp1: 0,
      amp2: 0,
      amp3: 0,
      phase1: 0,
      phase2: 0,
      phase3: 0,
      baseGrade: 0,
      gradeWaveAmp: 0,
      gradeWaveFreq: 0.0065,
      gradePhase: 0,
      cliffFlipFreq: 0.005,
      cliffPhase: 0,
      terrainRoughness: 0,
    };
  }
  return {
    seed,
    mapId,
    freq1: 0.0085 + rng() * 0.0055,
    freq2: 0.021 + rng() * 0.012,
    freq3: 0.0042 + rng() * 0.0032,
    amp1: 15 + rng() * 14,
    amp2: 5.5 + rng() * 6.5,
    amp3: 10 + rng() * 14,
    phase1: rng() * Math.PI * 2,
    phase2: rng() * Math.PI * 2,
    phase3: rng() * Math.PI * 2,
    baseGrade: 0.088 + rng() * 0.036,
    gradeWaveAmp: 1.8 + rng() * 2.4,
    gradeWaveFreq: 0.007 + rng() * 0.005,
    gradePhase: rng() * Math.PI * 2,
    cliffFlipFreq: 0.0045 + rng() * 0.004,
    cliffPhase: rng() * Math.PI * 2,
    terrainRoughness: 0.8 + rng() * 0.7,
  };
}

let activeTerrain: TerrainSeedParams = createTerrainParams(104729, 'mountain');

export function setTerrainSeed(
  seed: number,
  mapId: MapId = activeTerrain.mapId
): TerrainSeedParams {
  activeTerrain = createTerrainParams(seed, mapId);
  return activeTerrain;
}

export function getTerrainParams(): TerrainSeedParams {
  return activeTerrain;
}

/**
 * Lateral X center of the winding mountain road at longitudinal coordinate z (where z <= 0 forward).
 * Smoothly anchored near 0 at z = 0 using phase-shifted offsets.
 */
export function getRoadCenterX(z: number, p: TerrainSeedParams = activeTerrain): number {
  if (p.mapId === 'swiss-alps') return getSwissAlpsRoadCenterX(z);
  if (p.mapId === 'alleycat' || p.mapId === 'drag-sprint') return 0;
  const s = -z;
  const raw =
    Math.sin(s * p.freq1 + p.phase1) * p.amp1 +
    Math.sin(s * p.freq2 + p.phase2) * p.amp2 +
    Math.cos(s * p.freq3 + p.phase3) * p.amp3;
  const zeroOffset =
    Math.sin(p.phase1) * p.amp1 +
    Math.sin(p.phase2) * p.amp2 +
    Math.cos(p.phase3) * p.amp3;
  return raw - zeroOffset;
}

/**
 * First derivative dX/dz used to compute exact road heading yaw.
 */
export function getRoadSlopeDXDZ(z: number, p: TerrainSeedParams = activeTerrain): number {
  if (p.mapId === 'swiss-alps') return getSwissAlpsRoadDxDz(z);
  if (p.mapId === 'alleycat' || p.mapId === 'drag-sprint') return 0;
  const s = -z;
  const dXds =
    Math.cos(s * p.freq1 + p.phase1) * p.amp1 * p.freq1 +
    Math.cos(s * p.freq2 + p.phase2) * p.amp2 * p.freq2 -
    Math.sin(s * p.freq3 + p.phase3) * p.amp3 * p.freq3;
  return -dXds;
}

/**
 * Downhill elevation Y at longitudinal coordinate z (starts at y=0 at z=0 and descends steadily).
 */
export function getRoadElevationY(z: number, p: TerrainSeedParams = activeTerrain): number {
  if (p.mapId === 'swiss-alps') return getSwissAlpsRoadElevationY(z);
  if (p.mapId === 'alleycat' || p.mapId === 'drag-sprint') return 0;
  const s = Math.max(0, -z);
  const baseDrop = -s * p.baseGrade;
  const wave =
    (Math.sin(s * p.gradeWaveFreq + p.gradePhase) - Math.sin(p.gradePhase)) * p.gradeWaveAmp;
  const steepRoller =
    (Math.cos(s * p.gradeWaveFreq * 0.45 + p.phase1) - Math.cos(p.phase1)) * 1.9;
  return baseDrop + wave + steepRoller;
}

/**
 * Local downhill grade percentage (positive = downhill slope steepness, e.g. 9.5%).
 */
export function getRoadGradePercent(z: number, p: TerrainSeedParams = activeTerrain): number {
  if (p.mapId === 'alleycat' || p.mapId === 'drag-sprint') return 0;
  const dz = 1.0;
  const y1 = getRoadElevationY(z, p);
  const y2 = getRoadElevationY(z - dz, p);
  return Math.max(4, ((y1 - y2) / dz) * 100);
}

/**
 * Road forward pitch angle in radians (negative = sloping down along -Z).
 */
export function getRoadPitchAngle(z: number, p: TerrainSeedParams = activeTerrain): number {
  const dz = 1.0;
  const y1 = getRoadElevationY(z + dz * 0.5, p);
  const y2 = getRoadElevationY(z - dz * 0.5, p);
  return Math.atan2(y2 - y1, dz);
}

/**
 * Road heading yaw angle around Y axis (facing tangent along -Z).
 */
export function getRoadYawAngle(z: number, p: TerrainSeedParams = activeTerrain): number {
  const dx = getRoadCenterX(z - 0.5, p) - getRoadCenterX(z + 0.5, p);
  return Math.atan2(-dx, 1.0);
}

/**
 * Road curvature rate (dYaw/ds) used so bicycle steering naturally experiences centrifugal curve drift.
 */
export function getRoadCurvatureRate(z: number, p: TerrainSeedParams = activeTerrain): number {
  const yawAhead = getRoadYawAngle(z - 1.0, p);
  const yawBehind = getRoadYawAngle(z + 1.0, p);
  let diff = yawAhead - yawBehind;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff / 2.0;
}

/**
 * Mathematical procedural terrain height outside the road corridor using multi-octave trigonometric
 * ridge functions + seeded rock/valley alternation.
 */
export function getMountainTerrainY(
  worldX: number,
  z: number,
  p: TerrainSeedParams = activeTerrain
): number {
  const roadX = getRoadCenterX(z, p);
  const roadY = getRoadElevationY(z, p);
  const offset = worldX - roadX;
  const absOff = Math.abs(offset);

  if (absOff <= ROAD_HALF_WIDTH + 0.6) {
    return roadY - 0.03;
  }

  const distOutside = absOff - (ROAD_HALF_WIDTH + 0.6);
  const cliffBlend = Math.sin(-z * p.cliffFlipFreq + p.cliffPhase);
  const cliffSideScore = offset * (cliffBlend >= 0 ? -1 : 1);
  const isCliffSide = cliffSideScore > 0;

  // Multi-octave procedural mountain noise
  const ridge1 = Math.sin(worldX * 0.13 + z * 0.08 + p.phase1) * 1.5;
  const ridge2 = Math.cos(worldX * 0.065 - z * 0.055 + p.phase2) * 2.3;
  const ridge3 = Math.abs(Math.sin(worldX * 0.24 + z * 0.19 + p.phase3)) * 1.1;
  const noise = (ridge1 + ridge2 + ridge3) * p.terrainRoughness;

  if (isCliffSide) {
    return roadY + Math.pow(distOutside, 1.2) * 0.76 + Math.abs(noise) * 0.65;
  } else {
    return roadY - Math.pow(distOutside, 1.1) * 0.45 + noise * 0.45;
  }
}

export interface AABBBox {
  centerX: number; // lateral offset from road center
  z: number;
  halfWidth: number;
  halfLength: number;
}

export function checkTrafficCollision(player: AABBBox, car: AABBBox): boolean {
  const dx = Math.abs(player.centerX - car.centerX);
  const dz = Math.abs(player.z - car.z);
  return dx < player.halfWidth + car.halfWidth && dz < player.halfLength + car.halfLength;
}

export function checkNearMiss(
  player: AABBBox,
  car: AABBBox,
  nearMissMargin = 0.85
): boolean {
  if (checkTrafficCollision(player, car)) return false;
  const dx = Math.abs(player.centerX - car.centerX);
  const dz = Math.abs(player.z - car.z);
  return (
    dx < player.halfWidth + car.halfWidth + nearMissMargin &&
    dz < player.halfLength + car.halfLength + 0.6
  );
}

export interface OrientedBikeFootprint {
  centerX: number;
  z: number;
  headingRad: number;
  halfLengthFront: number;
  halfLengthRear: number;
  halfWidth: number;
  leanAngle?: number;
}

export function computeOrientedBikeBoxParams(player: OrientedBikeFootprint) {
  const sinH = Math.sin(player.headingRad);
  const cosH = Math.cos(player.headingRad);
  const fwdX = sinH;
  const fwdZ = -cosH;
  const rightX = cosH;
  const rightZ = sinH;

  const front = Math.max(0.2, player.halfLengthFront);
  const rear = Math.max(0.2, player.halfLengthRear);
  const halfLen = (front + rear) * 0.5;
  const fwdOffset = (front - rear) * 0.5;

  const sinLean = Math.sin(player.leanAngle ?? 0);
  const latOffset = sinLean * 0.24;
  const effHalfWidth = Math.max(0.18, player.halfWidth) + Math.abs(sinLean) * 0.14;

  return {
    cx: player.centerX + fwdX * fwdOffset + rightX * latOffset,
    cz: player.z + fwdZ * fwdOffset + rightZ * latOffset,
    fwdX,
    fwdZ,
    rightX,
    rightZ,
    halfWidth: effHalfWidth,
    halfLen,
    absCosH: Math.abs(cosH),
    absSinH: Math.abs(sinH),
  };
}

export function checkOrientedBikeTrafficCollision(
  player: OrientedBikeFootprint,
  car: AABBBox,
  expandWidth = 0,
  expandLength = 0
): boolean {
  const b = computeOrientedBikeBoxParams(player);
  const carHW = car.halfWidth + expandWidth;
  const carHL = car.halfLength + expandLength;
  const dx = b.cx - car.centerX;
  const dz = b.cz - car.z;

  if (Math.abs(dx) >= carHW + b.halfWidth * b.absCosH + b.halfLen * b.absSinH) {
    return false;
  }
  if (Math.abs(dz) >= carHL + b.halfWidth * b.absSinH + b.halfLen * b.absCosH) {
    return false;
  }
  const distRight = Math.abs(dx * b.rightX + dz * b.rightZ);
  if (distRight >= b.halfWidth + carHW * b.absCosH + carHL * b.absSinH) {
    return false;
  }
  const distFwd = Math.abs(dx * b.fwdX + dz * b.fwdZ);
  if (distFwd >= b.halfLen + carHW * b.absSinH + carHL * b.absCosH) {
    return false;
  }
  return true;
}

export function checkOrientedBikeNearMiss(
  player: OrientedBikeFootprint,
  car: AABBBox,
  nearMissMargin = 0.85
): boolean {
  if (checkOrientedBikeTrafficCollision(player, car)) return false;
  return checkOrientedBikeTrafficCollision(player, car, nearMissMargin, 0.6);
}

/**
 * Computes the exact rendered road mesh surface Y at longitudinal position `z`,
 * matching the 2.0m Z-tessellation of road chunks plus each map's road ribbon vertical offset
 * so bicycle tires sit tangentially on top of the asphalt without sinking.
 */
export function sampleRenderedRoadSurfaceY(
  z: number,
  mapId: MapId,
  evalContinuousElevationY: (zSample: number) => number,
  segLengthM = 2.0
): number {
  if (mapId === 'alleycat') {
    // Alleycat main highway strip sits cleanly at y = 0.014 above base asphalt
    return 0.014;
  }
  const roadMeshOffsetY =
    mapId === 'philippines' || mapId === 'philippines-race' ? 0.025 : 0.0;
  const zHi = Math.ceil(z / segLengthM) * segLengthM;
  const zLo = zHi - segLengthM;
  const t = Math.max(0, Math.min(1, (zHi - z) / segLengthM));
  const yHi = evalContinuousElevationY(zHi);
  const yLo = evalContinuousElevationY(zLo);
  return yHi + (yLo - yHi) * t + roadMeshOffsetY;
}

export interface TwoWheelRoadContactResult {
  anchorY: number;
  pitchRad: number;
  frontGroundY: number;
  rearGroundY: number;
  midGroundY: number;
}

/**
 * Solves exact front- and rear-wheel ground contact points on the rendered road surface
 * so neither wheel clips into asphalt across crests, dips, flat highways, or custom wheel fitment Y offsets.
 */
export function solveTwoWheelRoadContact(params: {
  playerZ: number;
  yawAngle: number;
  frontAxleZ: number;
  rearAxleZ: number;
  frontWheelOffsetY?: number;
  rearWheelOffsetY?: number;
  mapId: MapId;
  evalContinuousElevationY: (zSample: number) => number;
  segLengthM?: number;
}): TwoWheelRoadContactResult {
  const {
    playerZ,
    yawAngle,
    frontAxleZ,
    rearAxleZ,
    frontWheelOffsetY = 0,
    rearWheelOffsetY = 0,
    mapId,
    evalContinuousElevationY,
    segLengthM = 2.0,
  } = params;

  const cosY = Math.cos(yawAngle);
  const frontWorldZ = playerZ + frontAxleZ * cosY;
  const rearWorldZ = playerZ + rearAxleZ * cosY;

  const denom = frontAxleZ - rearAxleZ;
  const tZero = Math.abs(denom) > 1e-5 ? (0 - rearAxleZ) / denom : 0.5;
  const centerOffsetY =
    rearWheelOffsetY + tZero * (frontWheelOffsetY - rearWheelOffsetY);

  const frontGroundY =
    sampleRenderedRoadSurfaceY(frontWorldZ, mapId, evalContinuousElevationY, segLengthM) -
    frontWheelOffsetY;
  const rearGroundY =
    sampleRenderedRoadSurfaceY(rearWorldZ, mapId, evalContinuousElevationY, segLengthM) -
    rearWheelOffsetY;
  const midGroundY =
    sampleRenderedRoadSurfaceY(playerZ, mapId, evalContinuousElevationY, segLengthM) -
    centerOffsetY;

  const span = Math.max(0.4, Math.abs(rearAxleZ - frontAxleZ));
  const pitchRad = Math.atan2(frontGroundY - rearGroundY, span);

  const lineYAtCenter = rearGroundY + tZero * (frontGroundY - rearGroundY);
  const anchorY = Math.max(lineYAtCenter, midGroundY) + 0.002;

  return {
    anchorY,
    pitchRad,
    frontGroundY,
    rearGroundY,
    midGroundY,
  };
}

export interface StandMountTransformResult {
  frameOffsetY: number;
  frameOffsetZ: number;
  pitchRad: number; // rotation around +X (negative pitches rear up, keeping front wheel flush)
  standOffsetZ: number; // Z shift along bike heading to keep rear stand cradles aligned under rear axle
  frontWheelCenterY: number; // exact height of front axle inside bikeAnchor (`surfaceY + frontTireRadius` when flush)
  rearWheelCenterY: number; // exact height of rear axle inside bikeAnchor (`surfaceY + rearTireRadius + standLiftM`)
  frontTireBottomWorldY: number; // exact height of front tire outer bottom (`surfaceY` when flush)
  rearTireBottomWorldY: number; // exact height of rear tire outer bottom (`surfaceY + standLiftM`)
}

/**
 * Computes rigid-body pitch & translation inside bikeAnchor when the rear wheel is lifted
 * onto the rear-hub stand (`standLiftM`) with no rider mounted.
 * Guarantees the front tire outer bottom remains 100% flush with `y = surfaceY` on the floor/road
 * while the rear hub sits centered in the stand at `surfaceY + rearTireRadius + standLiftM`.
 */
export function solveStandMountTransform(params: {
  axleY: number;
  frontAxleZ: number;
  rearAxleZ: number;
  frontWheelOffsetY?: number;
  rearWheelOffsetY?: number;
  frontTireBottomY?: number;
  rearTireBottomY?: number;
  frontTireRadius?: number;
  rearTireRadius?: number;
  surfaceY?: number;
  standLiftM?: number;
}): StandMountTransformResult {
  const {
    axleY,
    frontAxleZ,
    rearAxleZ,
    frontWheelOffsetY = 0,
    rearWheelOffsetY = 0,
    frontTireBottomY,
    rearTireBottomY,
    frontTireRadius,
    rearTireRadius,
    surfaceY = 0,
    standLiftM = 0.028,
  } = params;

  const fR = Math.max(0.05, frontTireRadius ?? axleY);
  const rR = Math.max(0.05, rearTireRadius ?? axleY);
  const fBottomLocal = frontTireBottomY ?? frontWheelOffsetY;
  const rBottomLocal = rearTireBottomY ?? rearWheelOffsetY;

  const fY = fBottomLocal + fR;
  const fZ = frontAxleZ;
  const rY = rBottomLocal + rR;
  const rZ = rearAxleZ;

  const dz = rZ - fZ;
  const dy = rY - fY;
  const d = Math.max(0.4, Math.hypot(dz, dy));
  const alpha = Math.atan2(dy, dz);

  // Target front tire bottom at y=surfaceY (center = surfaceY + fR)
  // and rear tire bottom at y=surfaceY+standLiftM (center = surfaceY + rR + standLiftM)
  const targetFrontCenterY = surfaceY + fR;
  const targetRearCenterY = surfaceY + rR + standLiftM;
  const sinTarget = Math.max(-0.85, Math.min(0.85, (targetRearCenterY - targetFrontCenterY) / d));
  const tiltRad = Math.asin(sinTarget) - alpha;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);

  // Rigid rotation around +X by (-tiltRad):
  // y' = y * cos(-tiltRad) - z * sin(-tiltRad) = y * cosT + z * sinT
  // z' = y * sin(-tiltRad) + z * cos(-tiltRad) = -y * sinT + z * cosT
  const rotFY = fY * cosT + fZ * sinT;
  const rotFZ = -fY * sinT + fZ * cosT;
  const rotRY = rY * cosT + rZ * sinT;
  const rotRZ = -rY * sinT + rZ * cosT;

  const frameOffsetY = targetFrontCenterY - rotFY;
  const frameOffsetZ = fZ - rotFZ;
  const mountedFrontY = frameOffsetY + rotFY;
  const mountedRearY = frameOffsetY + rotRY;
  const mountedRearZ = frameOffsetZ + rotRZ;

  return {
    frameOffsetY,
    frameOffsetZ,
    pitchRad: -tiltRad,
    standOffsetZ: mountedRearZ - rearAxleZ,
    frontWheelCenterY: mountedFrontY,
    rearWheelCenterY: mountedRearY,
    frontTireBottomWorldY: mountedFrontY - fR,
    rearTireBottomWorldY: mountedRearY - rR,
  };
}


