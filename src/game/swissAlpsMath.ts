import { SPEED_CALIBRATION_RATIO } from './environmentMath.ts';
import { DEFAULT_MAX_STEER_DEG, computeSpeedSensitiveSteeringLaw } from './rideMath.ts';

export const SWISS_ALPS_ROAD_HALF_WIDTH = 4.6;
export const SWISS_ALPS_SHOULDER_WIDTH = 1.15;
export const SWISS_ALPS_TOTAL_HALF_ROAD =
  SWISS_ALPS_ROAD_HALF_WIDTH + SWISS_ALPS_SHOULDER_WIDTH;

export const SWISS_ALPS_RIVER_OFFSET_X = -42;
export const SWISS_ALPS_RIVER_WIDTH = 28;
export const SWISS_ALPS_RIVER_DEPTH_BELOW_ROAD = 6.6;

/**
 * Geographic anchor reference for the Swiss Alps course (Göschenen -> Schöllenen Gorge / Teufelsbrücke approach):
 * Start: 46.6152837°N, 8.5710536°E (~1,135 m asl) -> End: 46.5969138°N, 8.5628433°E (~1,383 m asl)
 * Real topography: undulating ~+248 m alpine climb from Start to End (with gallery/bridge flats and dips).
 */
export const SWISS_ALPS_GEO_REFERENCE = {
  startLat: 46.6152837,
  startLon: 8.5710536,
  endLat: 46.5969138,
  endLon: 8.5628433,
  corridorSpanMeters: 2138,
  baseElevationMeters: 1135,
  summitElevationMeters: 1383,
} as const;

export const SWISS_ALPS_COURSE_START_Z = 0;
export const SWISS_ALPS_COURSE_LENGTH_M = SWISS_ALPS_GEO_REFERENCE.corridorSpanMeters; // 2138m
export const SWISS_ALPS_COURSE_END_Z = -SWISS_ALPS_COURSE_LENGTH_M; // -2138
export const SWISS_ALPS_ROAD_MAX_Z = 96; // Open north turnaround plaza behind start marker
export const SWISS_ALPS_ROAD_MIN_Z = -2234; // Open south turnaround plaza past end marker

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function getSwissAlpsCoordinatesAtZ(z: number): {
  lat: number;
  lon: number;
  progress01: number;
  distanceFromStartM: number;
  remainingM: number;
} {
  const distanceFromStartM =
    clamp01(-z / SWISS_ALPS_COURSE_LENGTH_M) * SWISS_ALPS_COURSE_LENGTH_M;
  const progress01 = distanceFromStartM / SWISS_ALPS_COURSE_LENGTH_M;
  const lat =
    SWISS_ALPS_GEO_REFERENCE.startLat +
    (SWISS_ALPS_GEO_REFERENCE.endLat - SWISS_ALPS_GEO_REFERENCE.startLat) *
      progress01;
  const lon =
    SWISS_ALPS_GEO_REFERENCE.startLon +
    (SWISS_ALPS_GEO_REFERENCE.endLon - SWISS_ALPS_GEO_REFERENCE.startLon) *
      progress01;
  return {
    lat,
    lon,
    progress01,
    distanceFromStartM,
    remainingM: Math.max(0, SWISS_ALPS_COURSE_LENGTH_M - distanceFromStartM),
  };
}

export type SwissAlpsQuality = 'low' | 'balanced' | 'high';

export type SwissAlpsFoliageKind =
  | 'fir-large-1'
  | 'fir-large-2'
  | 'fir-large-3'
  | 'fir-med-1'
  | 'fir-med-2'
  | 'fir-small-1'
  | 'stylized-tree-0'
  | 'stylized-tree-1'
  | 'stylized-tree-2'
  | 'stylized-tree-3'
  | 'stylized-tree-4'
  | 'stylized-tree-5'
  | 'stylized-tree-6'
  | 'bush-0'
  | 'bush-1'
  | 'bush-2'
  | 'rock-0'
  | 'rock-1'
  | 'rock-2';

export interface SwissAlpsFoliagePlacement {
  id: number;
  kind: SwissAlpsFoliageKind;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  scale: number;
  shadowRadius: number;
  tintShift: number;
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

export function swissFbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

export function swissRidgeFbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, z * freq) * 2 - 1;
    const ridge = 1 - Math.abs(n);
    sum += ridge * ridge * amp;
    norm += amp;
    freq *= 2.11;
    amp *= 0.49;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Continuous Gotthardstrasse centerline X(z) sweeping through the wider alpine valley.
 */
export function getSwissAlpsRoadCenterX(z: number): number {
  return (
    Math.sin(z * 0.0068) * 38 +
    Math.sin(z * 0.0172 + 0.65) * 20 +
    Math.cos(z * 0.0034 - 0.25) * 28
  );
}

export function getSwissAlpsRoadDxDz(z: number): number {
  return (
    Math.cos(z * 0.0068) * 38 * 0.0068 +
    Math.cos(z * 0.0172 + 0.65) * 20 * 0.0172 -
    Math.sin(z * 0.0034 - 0.25) * 28 * 0.0034
  );
}

export function getSwissAlpsRoadD2xDz2(z: number): number {
  return (
    -Math.sin(z * 0.0068) * 38 * 0.0068 * 0.0068 -
    Math.sin(z * 0.0172 + 0.65) * 20 * 0.0172 * 0.0172 -
    Math.cos(z * 0.0034 - 0.25) * 28 * 0.0034 * 0.0034
  );
}

/**
 * Precomputed C^1-continuous elevation profile between:
 *  - Start (z=0, s=0): 46.6152837°N, 8.5710536°E (Göschenen approach, ~1,135 m asl -> y=0)
 *  - End (z=-2138, s=2138): 46.5969138°N, 8.5628433°E (Schöllenen / Teufelsbrücke approach, ~1,383 m asl -> y=+248)
 * Includes realistic climbs, flatter rock-gallery shelves, and short downhill dips (~-2% to +13%).
 */
const ELEV_S_MIN = -160;
const ELEV_S_MAX = 2320;
const ELEV_TABLE_LEN = ELEV_S_MAX - ELEV_S_MIN;
const roadElevTable = new Float64Array(ELEV_TABLE_LEN + 1);

function rawSlopeAtS(s: number): number {
  // Base Göschenen approach climb -> mid-gorge steep pitches -> upper Ursern portal
  const baseApproach =
    0.092 * smoothstep(-25, 90, s) * (1 - smoothstep(2110, 2235, s));

  // Lower gorge slight shelf + brief side-stream bridge dip around s = 540..720m
  const bridgeShelfDip =
    -0.118 *
    smoothstep(490, 585, s) *
    (1 - smoothstep(690, 785, s));

  // Steep Schöllenen canyon climbing ramp (s = 820..1360m)
  const canyonRamp =
    0.056 *
    smoothstep(790, 920, s) *
    (1 - smoothstep(1290, 1410, s));

  // Teufelsbrücke gallery flat & dip (s = 1430..1620m)
  const teufelsDip =
    -0.125 *
    smoothstep(1400, 1495, s) *
    (1 - smoothstep(1575, 1665, s));

  // Final alpine climb toward 46.5969138, 8.5628433
  const finalRamp =
    0.042 *
    smoothstep(1660, 1770, s) *
    (1 - smoothstep(2050, 2160, s));

  const roller =
    Math.sin(s * 0.0155) *
    0.018 *
    smoothstep(40, 180, s) *
    (1 - smoothstep(2080, 2210, s));

  return baseApproach + bridgeShelfDip + canyonRamp + teufelsDip + finalRamp + roller;
}

(function initSwissAlpsElevationTable() {
  const zeroIdx = -ELEV_S_MIN;
  // Integrate raw curve first to measure exact net climb across 0..2138m
  let rawGain = 0;
  for (let s = 0; s < SWISS_ALPS_COURSE_LENGTH_M; s++) {
    rawGain += rawSlopeAtS(s + 0.5);
  }
  const targetGain =
    SWISS_ALPS_GEO_REFERENCE.summitElevationMeters -
    SWISS_ALPS_GEO_REFERENCE.baseElevationMeters; // +248 m
  const gainScale = rawGain > 1 ? targetGain / rawGain : 1;

  roadElevTable[zeroIdx] = 0;
  // Forward (s > 0 => negative Z toward End)
  for (let i = zeroIdx; i < ELEV_TABLE_LEN; i++) {
    const sMid = ELEV_S_MIN + i + 0.5;
    roadElevTable[i + 1] = roadElevTable[i] + rawSlopeAtS(sMid) * gainScale;
  }
  // Backward (s < 0 => positive Z behind Start plaza)
  for (let i = zeroIdx; i > 0; i--) {
    const sMid = ELEV_S_MIN + i - 0.5;
    roadElevTable[i - 1] = roadElevTable[i] - rawSlopeAtS(sMid) * gainScale;
  }
})();

export function getSwissAlpsRoadElevationY(z: number): number {
  const s = -z;
  if (s <= ELEV_S_MIN) {
    return roadElevTable[0];
  }
  if (s >= ELEV_S_MAX) {
    return roadElevTable[ELEV_TABLE_LEN];
  }
  const rel = s - ELEV_S_MIN;
  const i0 = Math.floor(rel);
  const i1 = Math.min(ELEV_TABLE_LEN, i0 + 1);
  const frac = rel - i0;
  return roadElevTable[i0] * (1 - frac) + roadElevTable[i1] * frac;
}

export function getSwissAlpsElevationAslMeters(worldY: number): number {
  return Math.round(SWISS_ALPS_GEO_REFERENCE.baseElevationMeters + worldY);
}

/**
 * Derivative dY/dz (note: when moving along -Z, forward climb slope is -dY/dz).
 */
export function getSwissAlpsRoadDyDz(z: number): number {
  const dz = 0.5;
  return (getSwissAlpsRoadElevationY(z + dz) - getSwissAlpsRoadElevationY(z - dz)) / (2 * dz);
}

/**
 * Signed road grade percentage along -Z (Start -> End):
 * Positive = climbing uphill (+%), Negative = descending downhill (-%).
 */
export function getSwissAlpsRoadGradePercent(z: number): number {
  const dz = 1.0;
  const yHere = getSwissAlpsRoadElevationY(z);
  const yAhead = getSwissAlpsRoadElevationY(z - dz);
  return ((yAhead - yHere) / dz) * 100;
}

export function getSwissAlpsRoadYawAngle(z: number): number {
  const dxdz = getSwissAlpsRoadDxDz(z);
  return Math.atan2(-dxdz, 1);
}

/**
 * Road forward pitch angle in radians facing -Z (positive = nose pitches UP on climbs).
 */
export function getSwissAlpsRoadPitchAngle(z: number): number {
  const dxdz = getSwissAlpsRoadDxDz(z);
  const dydz = getSwissAlpsRoadDyDz(z);
  const horiz = Math.hypot(1, dxdz);
  return Math.atan2(-dydz, horiz);
}

export function getSwissAlpsRoadCurvatureRate(z: number): number {
  const dxdz = getSwissAlpsRoadDxDz(z);
  const d2 = getSwissAlpsRoadD2xDz2(z);
  const denom = Math.pow(1 + dxdz * dxdz, 1.5);
  return denom > 1e-6 ? d2 / denom : 0;
}

export function getSwissAlpsRiverCenterX(z: number): number {
  return getSwissAlpsRoadCenterX(z) + SWISS_ALPS_RIVER_OFFSET_X + Math.sin(z * 0.011 + 0.5) * 3.5;
}

export function getSwissAlpsRiverElevationY(z: number): number {
  return getSwissAlpsRoadElevationY(z) - SWISS_ALPS_RIVER_DEPTH_BELOW_ROAD;
}

/**
 * Fast inner terrain height evaluator accepting precomputed roadX, roadY, and riverX for row-hoisted mesh builds.
 */
export function getSwissAlpsTerrainYWithRoad(
  x: number,
  z: number,
  roadX: number,
  roadY: number,
  riverX: number
): number {
  const dx = x - roadX;
  const absDx = Math.abs(dx);

  // Inner road shoulder shelf holds flush beneath asphalt (even on curved segments)
  if (absDx <= SWISS_ALPS_TOTAL_HALF_ROAD + 1.1) {
    return roadY - 0.035;
  }

  const edgeOffset = absDx - (SWISS_ALPS_TOTAL_HALF_ROAD + 1.1);
  const shoulderBlend = smoothstep(0, 6.0, edgeOffset);

  const warpZ = z + (swissFbm(x * 0.0075, z * 0.0075, 2) - 0.5) * 44;
  const warpX = x + (swissFbm(x * 0.0095 + 5.2, z * 0.0095 - 2.9, 2) - 0.5) * 28;

  const primaryGully = Math.abs(Math.sin(warpZ * 0.028 + Math.sin(warpX * 0.011) * 0.85));
  const secondaryGully = Math.abs(Math.sin(warpZ * 0.068 - warpX * 0.014 + 1.4));
  const gullyCut =
    Math.pow(1 - primaryGully, 1.9) * 16 + Math.pow(1 - secondaryGully, 2.2) * 7.0;

  const macroRidge = swissRidgeFbm(warpX * 0.0022 + 2.7, warpZ * 0.0022 - 1.3, 3);
  const cragSpurs = swissRidgeFbm(warpX * 0.0085 - 4.1, warpZ * 0.0085 + 3.8, 3);
  const fineButtress = swissRidgeFbm(x * 0.024 + 1.1, z * 0.024 - 6.4, 2);
  const talusBumps = (valueNoise2D(x * 0.055, z * 0.055) - 0.5) * 1.9;

  const rawCrag = cragSpurs * 26 + fineButtress * 8.0;
  const strataStep = Math.sin(rawCrag * 0.28 + z * 0.012) * 2.0;

  let naturalDelta = 0;

  if (dx > 0) {
    // +X valley shoulder: gentle sloped forested alpine bench (0..42m) before granite slope (>42m)
    const benchSlope = smoothstep(0, 42, edgeOffset) * 10.5;
    const mountainDist = Math.max(0, edgeOffset - 40);
    const steepFace = Math.pow(Math.min(mountainDist, 260) * 0.036, 1.16) * 22.0;
    const summitMassif =
      smoothstep(180, 1480, mountainDist) * (135 + macroRidge * 330);
    const wallSculpt =
      smoothstep(10, 72, mountainDist) *
      (cragSpurs * 36 + fineButtress * 10 + strataStep - gullyCut * 0.8);

    naturalDelta = benchSlope + steepFace + wallSculpt + summitMassif + talusBumps * 0.72;
  } else {
    // -X river valley floor & wide opposite alpine meadow before distant massif
    const distToRiverCenter = Math.abs(x - riverX);
    const riverHalfW = SWISS_ALPS_RIVER_WIDTH * 0.5;
    const bankDrop = -smoothstep(0, 16, edgeOffset) * 4.8;
    const riverChannel =
      -(1 - smoothstep(riverHalfW * 0.45, riverHalfW + 4.5, distToRiverCenter)) * 4.9;

    const meadowDist = Math.max(0, edgeOffset - 54);
    const valleyMeadow = smoothstep(0, 66, meadowDist) * 12.5;

    const oppositeDist = Math.max(0, edgeOffset - 118);
    const oppositeWall = Math.pow(Math.min(oppositeDist, 290) * 0.034, 1.18) * 22.0;
    const highPeaks =
      smoothstep(240, 1650, oppositeDist) * (150 + macroRidge * 360);
    const oppositeSculpt =
      smoothstep(12, 80, oppositeDist) *
      (cragSpurs * 38 + fineButtress * 11.5 + strataStep - gullyCut);

    const riverQuietFactor =
      1 - smoothstep(riverHalfW + 6, riverHalfW, distToRiverCenter) * 0.82;

    naturalDelta =
      bankDrop +
      riverChannel +
      valleyMeadow +
      oppositeWall +
      oppositeSculpt +
      highPeaks +
      talusBumps * riverQuietFactor;
  }

  return roadY - 0.035 + shoulderBlend * naturalDelta;
}

/**
 * Wide Swiss Alps Valley Terrain height Y(x, z):
 * - Mountains are set noticeably farther apart (~175 m wide valley floor between mountain bases)
 * - Clean carved riverbed channel on -X around dx ~ -42 m so river water sits nested below banks
 * - Sloped pine-forested meadows/benches on both sides rising into towering granite massifs
 */
export function getSwissAlpsTerrainY(x: number, z: number): number {
  const roadX = getSwissAlpsRoadCenterX(z);
  const roadY = getSwissAlpsRoadElevationY(z);
  const riverX = roadX + SWISS_ALPS_RIVER_OFFSET_X + Math.sin(z * 0.011 + 0.5) * 3.5;
  return getSwissAlpsTerrainYWithRoad(x, z, roadX, roadY, riverX);
}

/**
 * Seamless rideable surface Y(x, z): flush with road asphalt on the carriageway,
 * blending smoothly into off-road meadows and alpine terrain.
 */
export function getSwissAlpsSurfaceY(x: number, z: number): number {
  const roadX = getSwissAlpsRoadCenterX(z);
  const roadY = getSwissAlpsRoadElevationY(z);
  const absDx = Math.abs(x - roadX);
  if (absDx <= SWISS_ALPS_ROAD_HALF_WIDTH + 0.25) {
    return roadY;
  }
  const terrainY = getSwissAlpsTerrainY(x, z);
  if (absDx <= SWISS_ALPS_TOTAL_HALF_ROAD + 0.45) {
    const t = smoothstep(
      SWISS_ALPS_ROAD_HALF_WIDTH + 0.25,
      SWISS_ALPS_TOTAL_HALF_ROAD + 0.45,
      absDx
    );
    return roadY * (1 - t) + terrainY * t;
  }
  return terrainY;
}

export function computeSwissAlpsTerrainNormal(
  x: number,
  z: number,
  eps = 1.6
): [number, number, number] {
  const hL = getSwissAlpsTerrainY(x - eps, z);
  const hR = getSwissAlpsTerrainY(x + eps, z);
  const hD = getSwissAlpsTerrainY(x, z - eps);
  const hU = getSwissAlpsTerrainY(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function computeSwissAlpsBakedVertexColor(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  roadY: number,
  distFromRoad: number,
  sunDir: readonly [number, number, number] = [0.62, 0.68, -0.39],
  skipRidgeRay = false
): [number, number, number] {
  const relY = y - roadY;
  const nLen = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
  const sx = sunDir[0] / nLen;
  const sy = sunDir[1] / nLen;
  const sz = sunDir[2] / nLen;

  const macroVar = swissFbm(x * 0.022, z * 0.022, 2);
  const fineVar = valueNoise2D(x * 0.09, z * 0.09);

  const snowAlt = smoothstep(
    215,
    410,
    relY + (macroVar - 0.5) * 65 + Math.sin(x * 0.012 + z * 0.01) * 18
  );
  const snowSlope = smoothstep(0.50, 0.78, ny);
  const snowWeight = clamp01(snowAlt * snowSlope);

  const steepRock = clamp01(1 - smoothstep(0.46, 0.78, ny));
  const ridgeExposure = smoothstep(85, 245, relY) * (0.45 + 0.4 * macroVar);
  const screeStreak = clamp01((fineVar - 0.56) * 1.8) * smoothstep(10, 42, distFromRoad);
  const rockWeight =
    clamp01(Math.max(steepRock, ridgeExposure, screeStreak * 0.48)) * (1 - snowWeight);

  const lowerMoisture = 1 - smoothstep(-6, 52, relY + (macroVar - 0.5) * 18);
  const grassWeight = clamp01(1 - snowWeight - rockWeight);

  const ochreR = 0.41 + macroVar * 0.11 + fineVar * 0.04;
  const ochreG = 0.39 + macroVar * 0.09 + fineVar * 0.04;
  const ochreB = 0.21 + macroVar * 0.05;

  const lushR = 0.21 + macroVar * 0.07;
  const lushG = 0.36 + macroVar * 0.11;
  const lushB = 0.14 + macroVar * 0.04;

  const grassR = ochreR * (1 - lowerMoisture) + lushR * lowerMoisture;
  const grassG = ochreG * (1 - lowerMoisture) + lushG * lowerMoisture;
  const grassB = ochreB * (1 - lowerMoisture) + lushB * lowerMoisture;

  const riverX = getSwissAlpsRiverCenterX(z);
  const distRiver = Math.abs(x - riverX);
  const wetBedMask =
    1 - smoothstep(SWISS_ALPS_RIVER_WIDTH * 0.38, SWISS_ALPS_RIVER_WIDTH * 0.62, distRiver);

  const rockLum = (0.34 + macroVar * 0.16 + fineVar * 0.07) * (1 - wetBedMask * 0.32);
  const rockR = rockLum * 0.97;
  const rockG = rockLum * 0.96;
  const rockB = rockLum * 0.95;

  const snowR = 0.90 + fineVar * 0.06;
  const snowG = 0.93 + fineVar * 0.05;
  const snowB = 0.97 + fineVar * 0.03;

  let r = grassR * grassWeight + rockR * rockWeight + snowR * snowWeight;
  let g = grassG * grassWeight + rockG * rockWeight + snowG * snowWeight;
  let b = grassB * grassWeight + rockB * rockWeight + snowB * snowWeight;

  if (wetBedMask > 0.01) {
    r = r * (1 - wetBedMask * 0.55) + 0.22 * wetBedMask * 0.55;
    g = g * (1 - wetBedMask * 0.55) + 0.25 * wetBedMask * 0.55;
    b = b * (1 - wetBedMask * 0.55) + 0.26 * wetBedMask * 0.55;
  }

  const roadsideCut =
    distFromRoad < SWISS_ALPS_TOTAL_HALF_ROAD + 3.2
      ? (1 - smoothstep(SWISS_ALPS_TOTAL_HALF_ROAD, SWISS_ALPS_TOTAL_HALF_ROAD + 3.2, distFromRoad)) *
        0.48
      : 0;
  if (roadsideCut > 0) {
    r = r * (1 - roadsideCut) + 0.35 * roadsideCut;
    g = g * (1 - roadsideCut) + 0.34 * roadsideCut;
    b = b * (1 - roadsideCut) + 0.31 * roadsideCut;
  }

  const ndotl = Math.max(0, nx * sx + ny * sy + nz * sz);
  let sunVisibility = 1;
  if (!skipRidgeRay) {
    const probeY1 = getSwissAlpsTerrainY(x + sx * 42, z + sz * 42);
    const probeY2 = getSwissAlpsTerrainY(x + sx * 110, z + sz * 110);
    const rayY1 = y + sy * 42 * 0.68;
    const rayY2 = y + sy * 110 * 0.68;
    const occ1 = clamp01((probeY1 - rayY1) / 26);
    const occ2 = clamp01((probeY2 - rayY2) / 56);
    sunVisibility = 1 - Math.max(occ1, occ2) * 0.56;
  } else {
    sunVisibility = 0.72 + 0.28 * ny;
  }

  const gorgeAo = clamp01(0.68 + 0.32 * ny - (relY < -7 ? 0.1 : 0));
  const skyFill = 0.44 + 0.16 * ny;
  const directSun = 0.56 * ndotl * sunVisibility;
  const lightFactor = clamp01((skyFill + directSun) * gorgeAo);

  const tintR = lightFactor * (0.94 + 0.14 * ndotl * sunVisibility);
  const tintG = lightFactor * (0.95 + 0.08 * ndotl * sunVisibility);
  const tintB = lightFactor * (1.03 - 0.05 * ndotl * sunVisibility);

  return [clamp01(r * tintR), clamp01(g * tintG), clamp01(b * tintB)];
}

export function selectFoliageLodTier(
  distSq: number,
  quality: SwissAlpsQuality,
  isLowEnd = false
): 0 | 1 | 2 | 3 | -1 {
  if (isLowEnd || quality === 'low') {
    if (distSq < 28 * 28) return 1;
    if (distSq < 92 * 92) return 2;
    if (distSq < 240 * 240) return 3;
    return -1;
  }
  if (quality === 'balanced') {
    if (distSq < 18 * 18) return 0;
    if (distSq < 64 * 64) return 1;
    if (distSq < 155 * 155) return 2;
    if (distSq < 340 * 340) return 3;
    return -1;
  }
  if (distSq < 30 * 30) return 0;
  if (distSq < 92 * 92) return 1;
  if (distSq < 210 * 210) return 2;
  if (distSq < 460 * 460) return 3;
  return -1;
}

const FOLIAGE_KINDS: readonly SwissAlpsFoliageKind[] = [
  'fir-large-1',
  'fir-large-2',
  'fir-large-3',
  'fir-med-1',
  'fir-med-2',
  'fir-small-1',
  'stylized-tree-0',
  'stylized-tree-1',
  'stylized-tree-2',
  'stylized-tree-3',
  'stylized-tree-4',
  'stylized-tree-5',
  'stylized-tree-6',
];

const BUSH_KINDS: readonly SwissAlpsFoliageKind[] = ['bush-0', 'bush-1', 'bush-2'];
const ROCK_KINDS: readonly SwissAlpsFoliageKind[] = ['rock-0', 'rock-1', 'rock-2'];

/**
 * Deterministic high-density alpine forest & riverbank placement using ONLY MediaFire Foliage_Assets.
 * Hoists per-slice road math and uses single-tap slope approximation to avoid CPU frame spikes.
 */
export function computeSwissAlpsFoliagePlacements(
  centerZ: number,
  spanZ: number,
  density: SwissAlpsQuality = 'high'
): SwissAlpsFoliagePlacement[] {
  const stepZ = density === 'high' ? 5.6 : density === 'balanced' ? 7.2 : 9.4;
  const minBoundZ = SWISS_ALPS_ROAD_MIN_Z - 60;
  const maxBoundZ = SWISS_ALPS_ROAD_MAX_Z + 60;
  const winMinZ = Math.max(minBoundZ, centerZ - spanZ * 0.5);
  const winMaxZ = Math.min(maxBoundZ, centerZ + spanZ * 0.5);
  if (winMaxZ < winMinZ) return [];
  const startCell = Math.floor(winMinZ / stepZ);
  const endCell = Math.ceil(winMaxZ / stepZ);
  const placements: SwissAlpsFoliagePlacement[] = [];
  let idCounter = 0;

  // Bands carefully avoid the Reuss river channel (~dx -26..-58) while filling both valley slopes densely
  const bands =
    density === 'high'
      ? [
          -200, -162, -130, -104, -84, -68, -59, -22, -16, -10.5,
          10.2, 16, 23, 32, 43, 57, 74, 96, 124, 158, 196,
        ]
      : density === 'balanced'
      ? [
          -178, -136, -102, -74, -60, -21, -14.5, -10.2,
          10.5, 18, 28, 42, 62, 92, 134, 174,
        ]
      : [-136, -92, -60, -20, -10.5, 11, 23, 46, 84, 128];

  for (let cz = startCell; cz <= endCell; cz++) {
    for (let bi = 0; bi < bands.length; bi++) {
      const h1 = hash2D(cz * 13 + bi, bi * 31 + 7);
      const h2 = hash2D(cz * 29 + 3, bi * 17 + 19);
      const h3 = hash2D(cz * 41 + 9, bi * 53 + 23);
      const h4 = hash2D(cz * 19 + 5, bi * 43 + 11);

      const bandBase = bands[bi];
      const isRiverBank =
        (bandBase < -8 && bandBase > -24) || (bandBase <= -56 && bandBase >= -72);

      const skipThreshold = isRiverBank ? 0.14 : Math.abs(bandBase) > 125 ? 0.25 : 0.17;
      if (h1 < skipThreshold) continue;

      const z = (cz + (h2 - 0.5) * 0.88) * stepZ;
      const roadX = getSwissAlpsRoadCenterX(z);
      const roadY = getSwissAlpsRoadElevationY(z);
      const riverX = roadX + SWISS_ALPS_RIVER_OFFSET_X + Math.sin(z * 0.011 + 0.5) * 3.5;

      const jitterSpan =
        Math.abs(bandBase) > 90
          ? 20
          : isRiverBank
          ? 4.8
          : Math.abs(bandBase) > 35
          ? 11.5
          : 6.2;
      const dx = bandBase + (h3 - 0.5) * jitterSpan;
      const absDx = Math.abs(dx);

      if (absDx < SWISS_ALPS_TOTAL_HALF_ROAD + 2.4) continue;

      const x = roadX + dx;
      if (Math.abs(x - riverX) < SWISS_ALPS_RIVER_WIDTH * 0.5 + 1.8) continue;

      const y = getSwissAlpsTerrainYWithRoad(x, z, roadX, roadY, riverX);
      const relY = y - roadY;
      if (relY < -7.2 || relY > 140) continue;

      let ny = 0.85;
      if (!isRiverBank && (absDx > 34 || relY > 14)) {
        const yPlus = getSwissAlpsTerrainYWithRoad(x + 2.0, z, roadX, roadY, riverX);
        ny = 2.0 / Math.hypot(yPlus - y, 2.0);
      }

      let kind: SwissAlpsFoliageKind;
      let scale = 1;
      let shadowRadius = 2.6;

      if (isRiverBank && h4 < 0.56) {
        if (h2 < 0.72) {
          kind = BUSH_KINDS[Math.floor(h3 * BUSH_KINDS.length) % BUSH_KINDS.length];
          scale = 0.95 + h3 * 1.1;
          shadowRadius = scale * 1.45;
        } else {
          kind = ROCK_KINDS[Math.floor(h3 * ROCK_KINDS.length) % ROCK_KINDS.length];
          scale = 0.95 + h2 * 1.55;
          shadowRadius = scale * 1.35;
        }
      } else if (ny < 0.48 || (relY > 98 && h4 < 0.45)) {
        if (h2 < 0.45) {
          kind = ROCK_KINDS[Math.floor(h3 * ROCK_KINDS.length) % ROCK_KINDS.length];
          scale = 0.95 + h3 * 1.95;
          shadowRadius = scale * 1.35;
        } else if (h2 < 0.72) {
          kind = BUSH_KINDS[Math.floor(h3 * BUSH_KINDS.length) % BUSH_KINDS.length];
          scale = 0.75 + h3 * 0.85;
          shadowRadius = scale * 1.3;
        } else {
          const firIdx = Math.floor(h3 * 6) % 6;
          kind = FOLIAGE_KINDS[firIdx];
          scale = 0.85 + h4 * 0.55;
          shadowRadius = 2.4 * scale;
        }
      } else {
        if (h4 > 0.88) {
          kind = BUSH_KINDS[Math.floor(h3 * BUSH_KINDS.length) % BUSH_KINDS.length];
          scale = 0.9 + h3 * 0.95;
          shadowRadius = scale * 1.4;
        } else if (h2 < 0.68) {
          const firIdx = Math.floor((h2 / 0.68) * 6) % 6;
          kind = FOLIAGE_KINDS[firIdx];
          scale = 1.02 + h3 * 0.72;
          shadowRadius = (kind.startsWith('fir-large') ? 3.2 : 2.35) * scale;
        } else {
          const styIdx = 6 + (Math.floor(h3 * 7) % 7);
          kind = FOLIAGE_KINDS[styIdx];
          scale = 0.96 + h3 * 0.58;
          shadowRadius = 2.5 * scale;
        }
      }

      placements.push({
        id: ++idCounter,
        kind,
        x,
        y: y - 0.16,
        z,
        yawRad: h1 * Math.PI * 2,
        scale,
        shadowRadius,
        tintShift: h2,
      });
    }
  }

  return placements;
}

export interface SwissAlpsPhysicsParams {
  x: number;
  z: number;
  groundY?: number;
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
  dt: number;
}

export interface SwissAlpsPhysicsResult {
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
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function isBlockedSwissTerrain(x: number, z: number): boolean {
  if (z > SWISS_ALPS_ROAD_MAX_Z - 6 || z < SWISS_ALPS_ROAD_MIN_Z + 6) return true;
  const roadX = getSwissAlpsRoadCenterX(z);
  if (Math.abs(x - roadX) <= SWISS_ALPS_TOTAL_HALF_ROAD + 2.5) return false;

  // Keep player out of deep rushing Reuss river water
  const riverX = getSwissAlpsRiverCenterX(z);
  const riverY = getSwissAlpsRiverElevationY(z);
  const surfY = getSwissAlpsSurfaceY(x, z);
  if (Math.abs(x - riverX) < SWISS_ALPS_RIVER_WIDTH * 0.44 && surfY < riverY - 0.15) {
    return true;
  }

  // Keep player from riding far up vertical alpine cliffs
  const roadY = getSwissAlpsRoadElevationY(z);
  if (surfY - roadY > 42) return true;
  const [, ny] = computeSwissAlpsTerrainNormal(x, z, 1.5);
  if (ny < 0.56) return true;

  return false;
}

/**
 * Full 360-degree bidirectional Swiss Alps open-world cycling step:
 * - True directional slope physics (uphill climbing requires pedaling/gears; downhill accelerates via gravity)
 * - Turn around anywhere, backpedal/reverse, ride off-road onto valley shoulders & meadows
 * - Gently slides/deflects away from steep rock walls, deep river water, and valley perimeter bounds
 */
export function stepSwissAlpsFreeRoamPhysics(
  p: SwissAlpsPhysicsParams
): SwissAlpsPhysicsResult {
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

  const fwdX0 = Math.sin(prevHeading);
  const fwdZ0 = -Math.cos(prevHeading);
  const hFront = getSwissAlpsSurfaceY(x + fwdX0 * 0.65, z + fwdZ0 * 0.65);
  const hBack = getSwissAlpsSurfaceY(x - fwdX0 * 0.65, z - fwdZ0 * 0.65);
  const gradeRad = Math.max(-0.45, Math.min(0.45, Math.atan2(hFront - hBack, 1.3)));
  const gradePercent = Math.tan(gradeRad) * 100;

  const gravityAcc = -9.81 * Math.sin(gradeRad) * 1.45;
  const downhillExtra = gradePercent < -1.0 ? Math.min(11, (-gradePercent - 1) * 0.85) : 0;
  const baseTopSpeed =
    coastTargetWorldMps + (sprintTargetWorldMps - coastTargetWorldMps) * effectiveSprint;
  const topSpeed = baseTopSpeed + downhillExtra;

  let nextSpeed = prevSpeed;
  if (prevSpeed <= 0.15 && brakeOrReverseHeld && !pedalHeld) {
    nextSpeed = Math.max(-2.1, prevSpeed - 4.4 * dt);
  } else if (prevSpeed < 0 && !pedalHeld) {
    nextSpeed = Math.min(0, prevSpeed + 2.4 * dt);
  } else {
    const pedalPower = 10.6 + (16.2 - 10.6) * effectiveSprint;
    const pedalAcc = pedalHeld
      ? pedalPower *
        safeAccelScale *
        rollBonus *
        Math.max(0.22, 1 - Math.max(0, prevSpeed) / Math.max(4, topSpeed))
      : 0;
    const rollingDrag =
      prevSpeed > 0.05
        ? 0.22 + (0.0034 / aeroBonus + windDragAdd * 0.04) * prevSpeed * prevSpeed
        : 0;
    const skidDecel = 9.8 * skidGripMult * brakeForceMult;
    const backDecel = 7.6 * brakeForceMult;
    const brakeDecel = skidHeld ? skidDecel : backpedalHeld ? backDecel : 0;

    nextSpeed = prevSpeed + (gravityAcc + pedalAcc - rollingDrag - brakeDecel) * dt;
    if (!brakeOrReverseHeld && nextSpeed < 0) nextSpeed = 0;
    nextSpeed = Math.max(-2.1, Math.min(topSpeed, nextSpeed));
  }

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
  const substeps = Math.max(1, Math.min(4, Math.ceil(Math.abs(totalDs) / 0.25)));
  const subDs = totalDs / substeps;

  let curX = x;
  let curZ = z;
  let bumpedWall = false;
  const fwdX = Math.sin(nextHeading);
  const fwdZ = -Math.cos(nextHeading);

  for (let s = 0; s < substeps; s++) {
    const candX = curX + fwdX * subDs;
    const candZ = curZ + fwdZ * subDs;

    if (!isBlockedSwissTerrain(candX, candZ)) {
      curX = candX;
      curZ = candZ;
    } else {
      bumpedWall = true;
      // Slide cleanly along Z or X axis toward safer valley/road ground
      const candZOnly = Math.max(
        SWISS_ALPS_ROAD_MIN_Z + 6,
        Math.min(SWISS_ALPS_ROAD_MAX_Z - 6, candZ)
      );
      if (!isBlockedSwissTerrain(curX, candZOnly)) {
        curZ = candZOnly;
      } else if (!isBlockedSwissTerrain(candX, curZ)) {
        curX = candX;
      }
      // Gently nudge back toward road centerline if clipped a steep rock cliff or river
      const roadX = getSwissAlpsRoadCenterX(curZ);
      const riverX = getSwissAlpsRiverCenterX(curZ);
      if (Math.abs(curX - riverX) < SWISS_ALPS_RIVER_WIDTH * 0.5) {
        curX += curX >= riverX ? 0.35 : -0.35;
      } else {
        curX += Math.sign(roadX - curX) * 0.28;
      }
    }
  }

  if (bumpedWall) {
    nextSpeed *= 0.85;
  }

  const curGroundY = getSwissAlpsSurfaceY(curX, curZ);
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
  };
}
