/**
 * Pure deterministic Philippines Criterium & Free-Roam route geometry, drafting physics,
 * and terrain-crest occlusion checks.
 *
 * Route Loop (3600m C1-continuous periodic circuit advancing along -Z):
 *  - 0m   .. 750m  : 6-Lane Highway start (21.6m wide, flat/gentle fast roll, crit pack launch)
 *  - 750m .. 2150m : Mountain Climbs (14.4m 4-lane mountain road, mildly long uphills & downhills)
 *  - 2150m .. 2850m: Steep Descent (hard downhill -9% to -13% sweeping off the mountain)
 *  - 2850m .. 3600m: Sprint Straight (widens back to 21.6m 6-lane flat-out sprint straight -> Finish Arch)
 */

export const PHILIPPINES_LAP_LENGTH = 3600;
export const PH_HIGHWAY_HALF_W = 10.8; // 21.6m total = 6 lanes (~3.4m/lane + shoulders)
export const PH_MOUNTAIN_HALF_W = 7.2; // 14.4m total = 4-lane mountain highway

export type PhZoneName =
  | '6-Lane Highway'
  | 'Mountain Climbs'
  | 'Steep Descent'
  | 'Sprint Straight';

export type PhVehicleCategory = 'tricycle' | 'car' | 'truck';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function wrapLapS(z: number): number {
  const raw = -z;
  return ((raw % PHILIPPINES_LAP_LENGTH) + PHILIPPINES_LAP_LENGTH) % PHILIPPINES_LAP_LENGTH;
}

// Precompute periodic elevation and road center-X tables at 1m resolution for O(1) runtime lookup
const TABLE_N = PHILIPPINES_LAP_LENGTH;
const yTable = new Float64Array(TABLE_N + 1);
const xTable = new Float64Array(TABLE_N + 1);

function rawGradeAtS(s: number): number {
  // Zone 1: 0..750m flat 6-lane highway
  if (s < 720) return 0;
  // Smooth ramp into Climb 1 (750..1260m): mild long uphill ~+6.4%
  const c1Up = smoothstep(720, 840, s) * (1 - smoothstep(1180, 1290, s)) * 0.064;
  // Mild downhill roller (1260..1560m): ~-4.2%
  const rollerDown = smoothstep(1230, 1340, s) * (1 - smoothstep(1500, 1600, s)) * -0.042;
  // Climb 2 (1560..2150m): mildly long uphill ~+7.8%
  const c2Up = smoothstep(1550, 1660, s) * (1 - smoothstep(2060, 2170, s)) * 0.078;
  // Hard downhill (2150..2850m): steep -11.4% peak descent back to valley floor
  const hardDown = smoothstep(2130, 2240, s) * (1 - smoothstep(2750, 2860, s)) * -0.112;
  return c1Up + rollerDown + c2Up + hardDown;
}

function rawDxDsAtS(s: number): number {
  // Periodic smooth S-curves (integer multiples of 2*PI over 3600m)
  const theta = (s / PHILIPPINES_LAP_LENGTH) * Math.PI * 2;
  // Keep start (0..650) and final sprint straight (2920..3600) relatively straight for clean pack/sprint lines
  const curveMask = smoothstep(520, 820, s) * (1 - smoothstep(2800, 3040, s));
  return (
    (Math.sin(theta * 3) * 0.14 +
      Math.cos(theta * 5) * 0.09 -
      Math.sin(theta * 8) * 0.05) *
    curveMask
  );
}

(function initPhilippinesTables() {
  // 1. Balance positive and negative grade integrals so y(3600) === 0 exactly
  let posSum = 0;
  let negSum = 0;
  for (let i = 0; i < TABLE_N; i++) {
    const g = rawGradeAtS(i + 0.5);
    if (g >= 0) posSum += g;
    else negSum += -g;
  }
  const negScale = negSum > 0 ? posSum / negSum : 1;

  yTable[0] = 0;
  for (let i = 0; i < TABLE_N; i++) {
    const g = rawGradeAtS(i + 0.5);
    const balancedG = g >= 0 ? g : g * negScale;
    yTable[i + 1] = yTable[i] + balancedG;
  }
  yTable[TABLE_N] = 0;

  // 2. Balance lateral X drift so x(3600) === 0 cleanly
  let xSum = 0;
  for (let i = 0; i < TABLE_N; i++) {
    xSum += rawDxDsAtS(i + 0.5);
  }
  const xBias = xSum / TABLE_N;
  xTable[0] = 0;
  for (let i = 0; i < TABLE_N; i++) {
    const mask = smoothstep(520, 820, i + 0.5) * (1 - smoothstep(2800, 3040, i + 0.5));
    // Subtract bias weighted inside curved zone so straightaways stay dead straight
    xTable[i + 1] = xTable[i] + rawDxDsAtS(i + 0.5) - (mask > 0.01 ? xBias * 1.68 : 0);
  }
  // Exact periodic closure correction across curved mid-section
  const residual = xTable[TABLE_N];
  if (Math.abs(residual) > 1e-9) {
    for (let i = 1; i <= TABLE_N; i++) {
      const t = smoothstep(600, 2900, i);
      xTable[i] -= residual * t;
    }
  }
  xTable[TABLE_N] = 0;
})();

function sampleTable(table: Float64Array, s: number): number {
  const idx0 = Math.floor(s) % TABLE_N;
  const idx1 = idx0 + 1;
  const frac = s - Math.floor(s);
  return table[idx0] * (1 - frac) + table[idx1] * frac;
}

export function getPhilippinesLapNumber(z: number): number {
  return Math.floor(Math.max(0, -z) / PHILIPPINES_LAP_LENGTH) + 1;
}

export function getPhilippinesZoneName(z: number): PhZoneName {
  const s = wrapLapS(z);
  if (s < 750) return '6-Lane Highway';
  if (s < 2150) return 'Mountain Climbs';
  if (s < 2850) return 'Steep Descent';
  return 'Sprint Straight';
}

export function getPhilippinesRoadHalfWidth(z: number): number {
  const s = wrapLapS(z);
  const narrow = smoothstep(700, 860, s) * (1 - smoothstep(2740, 2920, s));
  return PH_HIGHWAY_HALF_W * (1 - narrow) + PH_MOUNTAIN_HALF_W * narrow;
}

export function getPhilippinesRoadCenterX(z: number): number {
  return sampleTable(xTable, wrapLapS(z));
}

export function getPhilippinesElevationY(z: number): number {
  return sampleTable(yTable, wrapLapS(z));
}

/**
 * Signed road grade percentage along travel direction (-Z):
 * Positive = UPHILL (+6%), Negative = DOWNHILL (-10%).
 */
export function getPhilippinesGradePercent(z: number): number {
  const dz = 1.0;
  const yHere = getPhilippinesElevationY(z);
  const yAhead = getPhilippinesElevationY(z - dz);
  return ((yAhead - yHere) / dz) * 100;
}

export function getPhilippinesPitchAngle(z: number): number {
  const dz = 1.0;
  const yBehind = getPhilippinesElevationY(z + dz * 0.5);
  const yAhead = getPhilippinesElevationY(z - dz * 0.5);
  return Math.atan2(yAhead - yBehind, dz);
}

export function getPhilippinesYawAngle(z: number): number {
  const dx = getPhilippinesRoadCenterX(z - 0.5) - getPhilippinesRoadCenterX(z + 0.5);
  return Math.atan2(-dx, 1.0);
}

export function getPhilippinesCurvatureRate(z: number): number {
  const yawAhead = getPhilippinesYawAngle(z - 1.0);
  const yawBehind = getPhilippinesYawAngle(z + 1.0);
  let diff = yawAhead - yawBehind;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff / 2.0;
}

export function getPhilippinesTerrainY(worldX: number, z: number): number {
  const roadX = getPhilippinesRoadCenterX(z);
  const roadY = getPhilippinesElevationY(z);
  const halfW = getPhilippinesRoadHalfWidth(z);
  const offset = worldX - roadX;
  const absOff = Math.abs(offset);
  const shoulderEdge = halfW + 1.9;

  // Keep roadbed + immediate drainage shoulder strictly below roadY so triangles never poke through or hide asphalt
  if (absOff <= shoulderEdge) {
    const centerDip = Math.max(0, 1 - absOff / shoulderEdge) * 0.08;
    return roadY - 0.24 - centerDip;
  }

  const s = wrapLapS(z);
  const mountainFactor = smoothstep(650, 950, s) * (1 - smoothstep(2680, 2980, s));
  const distOut = absOff - shoulderEdge;

  if (mountainFactor < 0.05) {
    // Lowland tropical plains & slight roadside embankments along 6-lane highway / sprint straight
    const gentle = Math.sin(worldX * 0.09 + z * 0.06) * 0.45;
    return roadY - 0.24 + gentle * smoothstep(0, 12, distOut);
  }

  // Mountain cliffs on alternating side + tropical ravine on other side
  const cliffSign = Math.sin(s * 0.0045) >= 0 ? -1 : 1;
  const noise =
    Math.sin(worldX * 0.11 + z * 0.07) * 1.4 +
    Math.cos(worldX * 0.055 - z * 0.045) * 1.9;

  if (offset * cliffSign > 0) {
    return (
      roadY -
      0.24 +
      (Math.pow(distOut, 1.15) * 0.62 + Math.abs(noise) * 0.55 * smoothstep(0, 4.5, distOut)) *
        mountainFactor
    );
  }
  return (
    roadY -
    0.24 -
    (Math.pow(distOut, 1.08) * 0.36 - noise * 0.35 * smoothstep(0, 4.5, distOut)) * mountainFactor
  );
}

// ---------------------------------------------------------------------------
// Drafting / Slipstream Physics (Tricycles, Cars, Trucks)
// ---------------------------------------------------------------------------

export interface DraftCandidate {
  category: PhVehicleCategory;
  z: number;
  laneOffsetX: number;
  halfWidth: number;
  halfLength: number;
  speedMps: number; // > 0 means moving forward along -Z (same direction as rider)
}

export interface DraftingResult {
  active: boolean;
  category: PhVehicleCategory | null;
  label: string;
  strength: number; // 0..1
  dragReduction: number; // 0..0.48
  towAccel: number; // m/s^2 extra slipstream pull
}

const DRAFT_SPECS: Record<
  PhVehicleCategory,
  { label: string; maxWakeDist: number; lateralPad: number; maxDragRed: number; maxTow: number }
> = {
  truck: {
    label: 'Truck',
    maxWakeDist: 15.5,
    lateralPad: 0.58,
    maxDragRed: 0.48,
    maxTow: 2.9,
  },
  car: {
    label: 'Car',
    maxWakeDist: 10.8,
    lateralPad: 0.44,
    maxDragRed: 0.36,
    maxTow: 2.0,
  },
  tricycle: {
    label: 'Tricycle',
    maxWakeDist: 8.0,
    lateralPad: 0.4,
    maxDragRed: 0.26,
    maxTow: 1.45,
  },
};

/**
 * Computes slipstream drafting behind same-direction Philippine tricycles, cars, and trucks.
 * Player must be behind vehicle's rear bumper (playerZ > car.z + car.halfLength) and aligned laterally.
 */
export function computeDraftingEffect(
  playerZ: number,
  playerLaneX: number,
  playerSpeedMps: number,
  candidates: ReadonlyArray<DraftCandidate>
): DraftingResult {
  if (playerSpeedMps < 3.5) {
    return {
      active: false,
      category: null,
      label: '',
      strength: 0,
      dragReduction: 0,
      towAccel: 0,
    };
  }

  let best: DraftingResult = {
    active: false,
    category: null,
    label: '',
    strength: 0,
    dragReduction: 0,
    towAccel: 0,
  };

  for (let i = 0; i < candidates.length; i++) {
    const v = candidates[i];
    if (v.speedMps <= 1.0) continue; // Only same-direction (-Z) vehicles create a forward wake

    const spec = DRAFT_SPECS[v.category];
    const rearBumperZ = v.z + v.halfLength;
    const distBehind = playerZ - rearBumperZ;
    if (distBehind < 0.35 || distBehind > spec.maxWakeDist) continue;

    const dx = Math.abs(playerLaneX - v.laneOffsetX);
    const maxLat = v.halfWidth + spec.lateralPad;
    if (dx > maxLat) continue;

    const longFactor = 1 - Math.pow((distBehind - 0.35) / spec.maxWakeDist, 1.15);
    const latFactor = 1 - Math.pow(dx / maxLat, 1.6);
    const speedMatch = Math.min(1, playerSpeedMps / 9.0);
    const strength = Math.max(0, Math.min(1, longFactor * latFactor * speedMatch));

    if (strength > best.strength && strength > 0.08) {
      best = {
        active: true,
        category: v.category,
        label: spec.label,
        strength,
        dragReduction: spec.maxDragRed * strength,
        towAccel: spec.maxTow * strength,
      };
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// Terrain-Crest Occlusion Helper
// ---------------------------------------------------------------------------

/**
 * Checks if an object at (objZ, objTopY) is occluded behind a mountain crest when viewed from (camZ, camY).
 * Samples intermediate road/ridge heights between camera and object so objects tucked behind hills
 * can be culled cleanly to keep FPS smooth.
 */
export function isOccludedByTerrainCrest(
  camZ: number,
  camY: number,
  objZ: number,
  objTopY: number
): boolean {
  const dz = objZ - camZ;
  if (Math.abs(dz) < 38) return false;

  // Sample 3 intermediate points along the sightline
  for (let k = 1; k <= 3; k++) {
    const t = k / 4;
    const sampleZ = camZ + dz * t;
    const rayY = camY + (objTopY - camY) * t;
    const roadY = getPhilippinesElevationY(sampleZ);
    // Add 0.4m tolerance so crest silhouettes never pop prematurely
    if (roadY - 0.4 > rayY) {
      return true;
    }
  }
  return false;
}
