import { clampMtbCogIndex, getGearOption, getMtbCogTeeth } from './chainMath.ts';
import { type BikeCategory, CRANKSETS, MTB_CRANKSETS, type MapId, type WeatherType } from './types.ts';

/**
 * Speed calibration: old 50 km/h becomes 30 km/h across all speed units (km/h & mph).
 */
export const SPEED_CALIBRATION_RATIO = 30 / 50; // 0.6

export const NIGHT_START_MINUTES = 17 * 60 + 30; // 5:30 PM = 1050
export const NIGHT_END_MINUTES = 5 * 60 + 30; // 5:30 AM = 330

export interface TimePresetOption {
  id: 'dawn' | 'morning' | 'afternoon' | 'sunset' | 'dusk' | 'night';
  label: string;
  minutes: number;
}

export const TIME_PRESETS: TimePresetOption[] = [
  { id: 'dawn', label: '05:15 AM', minutes: 5 * 60 + 15 },
  { id: 'morning', label: '08:30 AM', minutes: 8 * 60 + 30 },
  { id: 'afternoon', label: '02:00 PM', minutes: 14 * 60 },
  { id: 'sunset', label: '05:35 PM', minutes: 17 * 60 + 35 },
  { id: 'dusk', label: '07:00 PM', minutes: 19 * 60 },
  { id: 'night', label: '10:30 PM', minutes: 22 * 60 + 30 },
];

export const WEATHER_OPTIONS: Array<{
  id: WeatherType;
  label: string;
  effectHint: string;
}> = [
  { id: 'clear', label: 'Clear', effectHint: 'Crisp dry tarmac & balanced grip' },
  { id: 'sunny-hot', label: 'Sunny · Hot', effectHint: 'Heat taxes stamina slightly faster' },
  { id: 'rain', label: 'Rainstorm', effectHint: 'Wet tarmac: longer skids, softer brakes' },
  { id: 'windy', label: 'Strong Wind', effectHint: 'Heavy headwinds: rider auto-ducks' },
];

export function normalizeTimeMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 14 * 60;
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return wrapped;
}

export function formatTimeClock(minutes: number): string {
  const m = normalizeTimeMinutes(minutes);
  const h24 = Math.floor(m / 60);
  const min = m % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${min.toString().padStart(2, '0')} ${suffix}`;
}

/**
 * Streetlights, headlights, and taillights turn ON automatically from 5:30 PM (17:30)
 * through 5:30 AM (05:30).
 */
export function isNightLightsActive(timeMinutes: number): boolean {
  const m = normalizeTimeMinutes(timeMinutes);
  return m >= NIGHT_START_MINUTES || m <= NIGHT_END_MINUTES;
}

export interface EnvironmentAtmosphere {
  skyHex: number;
  fogHex: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  exposure: number;
  nightLights: boolean;
  nightFactor: number; // 0 = bright day, 1 = deep night
  wetRoad01: number; // 0 = dry, 1 = glossy rain-slicked
  sunElevationDeg: number;
}

function lerpColorHex(aHex: number, bHex: number, tInput: number): number {
  const t = Math.max(0, Math.min(1, tInput));
  const ar = (aHex >> 16) & 0xff;
  const ag = (aHex >> 8) & 0xff;
  const ab = aHex & 0xff;
  const br = (bHex >> 16) & 0xff;
  const bg = (bHex >> 8) & 0xff;
  const bb = bHex & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const b = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | b;
}

export function computeEnvironmentAtmosphere(
  mapId: MapId,
  timeMinutes: number,
  weather: WeatherType
): EnvironmentAtmosphere {
  const m = normalizeTimeMinutes(timeMinutes);
  const nightLights = isNightLightsActive(m);

  // Smooth daylight curve: noon (720) = 1.0 brightness, midnight (0/1440) = 0.0
  // Transition bands around 05:00..06:30 and 17:00..18:30
  let daylight = 0;
  if (m >= 390 && m <= 1020) {
    // 06:30 .. 17:00
    daylight = 1;
  } else if (m > 300 && m < 390) {
    // Dawn 05:00 .. 06:30
    daylight = (m - 300) / 90;
  } else if (m > 1020 && m < 1110) {
    // Dusk 17:00 .. 18:30
    daylight = 1 - (m - 1020) / 90;
  } else {
    daylight = 0;
  }
  const nightFactor = 1 - daylight;
  const sunsetGlow = Math.max(0, 1 - Math.abs(m - 1055) / 55) + Math.max(0, 1 - Math.abs(m - 345) / 55);
  const clampedSunset = Math.min(1, sunsetGlow);

  const daySky =
    mapId === 'swiss-alps'
      ? 0x5ca4e8
      : mapId === 'mountain'
        ? 0x7db3e8
        : mapId === 'alleycat'
          ? 0x82b6df
          : 0x8bc8f4;
  const duskSky = mapId === 'swiss-alps' ? 0xe58559 : 0xd97752;
  const nightSky = mapId === 'alleycat' ? 0x091022 : 0x080e1d;

  let skyHex = lerpColorHex(nightSky, daySky, daylight);
  if (clampedSunset > 0.05) {
    skyHex = lerpColorHex(skyHex, duskSky, clampedSunset * 0.55);
  }

  let wetRoad01 = 0;
  if (weather === 'rain') {
    skyHex = lerpColorHex(skyHex, nightLights ? 0x0b1324 : 0x5f6e80, 0.58);
    wetRoad01 = 0.92;
  } else if (weather === 'windy') {
    skyHex = lerpColorHex(skyHex, nightLights ? 0x0c1428 : 0x7e94ab, 0.22);
  } else if (weather === 'sunny-hot') {
    skyHex = lerpColorHex(skyHex, nightLights ? 0x161224 : 0xf4c47f, daylight * 0.24);
  }

  const fogHex = lerpColorHex(skyHex, nightLights ? 0x101a2e : 0xcfe0ee, 0.28);
  const sunHex =
    nightLights && daylight < 0.2
      ? 0x7fa4e6
      : clampedSunset > 0.2
        ? lerpColorHex(0xffd7b0, 0xff8f4d, clampedSunset)
        : weather === 'sunny-hot'
          ? 0xfff0c8
          : 0xfff5e4;

  const baseSunInt = nightLights && daylight < 0.2 ? 0.42 : 0.65 + daylight * 1.55;
  const sunIntensity =
    weather === 'rain'
      ? baseSunInt * 0.55
      : weather === 'sunny-hot'
        ? baseSunInt * 1.15
        : baseSunInt;

  const hemiSkyHex = lerpColorHex(0x283c63, weather === 'rain' ? 0x8b9eb2 : 0xcce4ff, daylight);
  const hemiGroundHex = lerpColorHex(0x0b0f18, 0x3b444f, daylight);
  const hemiIntensity = (0.42 + daylight * 0.64) * (weather === 'rain' ? 0.85 : 1.0);
  const exposure = (0.86 + daylight * 0.26) * (weather === 'rain' ? 0.94 : 1.02);

  // Elevation for sun angle visual cue
  const sunElevationDeg = daylight > 0 ? 12 + Math.sin(daylight * Math.PI * 0.5) * 58 : -12;

  return {
    skyHex,
    fogHex,
    sunHex,
    sunIntensity,
    hemiSkyHex,
    hemiGroundHex,
    hemiIntensity,
    exposure,
    nightLights,
    nightFactor,
    wetRoad01,
    sunElevationDeg,
  };
}

export interface WeatherPhysicsModifiers {
  skidGripMult: number; // < 1 means rear skids further & slides more easily
  brakeForceMult: number; // < 1 means longer braking distance
  staminaDrainMult: number; // > 1 drains faster (sunny-hot)
  staminaRecoverMult: number; // < 1 recovers slightly slower (sunny-hot)
  windDuck01: number; // 0..1 triggers rider wind-duck crouch
  windDragAdd: number; // aerodynamic penalty when fighting strong wind
  effectiveWindIntensity01: number;
}

export function computeWeatherPhysics(
  weather: WeatherType,
  raceOrAmbientWindIntensity01 = 0
): WeatherPhysicsModifiers {
  let effectiveWind = Math.max(0, Math.min(1, raceOrAmbientWindIntensity01));
  if (weather === 'windy') {
    effectiveWind = Math.max(effectiveWind, 0.85);
  }

  let skidGripMult = 1.0;
  let brakeForceMult = 1.0;
  let staminaDrainMult = 1.0;
  let staminaRecoverMult = 1.0;

  if (weather === 'rain') {
    // Rainstorm makes bike skid further & reduces braking bite noticeably
    skidGripMult = 0.58;
    brakeForceMult = 0.68;
  } else if (weather === 'sunny-hot') {
    // Sunny / super hot taxes stamina moderately (not too harsh, not negligible)
    staminaDrainMult = 1.24;
    staminaRecoverMult = 0.86;
  }

  // Rider ducks into headwind when wind intensity is high (>= 0.42)
  const windDuck01 =
    effectiveWind <= 0.42 ? 0 : Math.min(1, (effectiveWind - 0.42) / 0.48);

  const windDragAdd = effectiveWind > 0.35 ? (effectiveWind - 0.35) * 0.045 : 0;

  return {
    skidGripMult,
    brakeForceMult,
    staminaDrainMult,
    staminaRecoverMult,
    windDuck01,
    windDragAdd,
    effectiveWindIntensity01: effectiveWind,
  };
}

export interface CalibratedBikeSpeedProfile {
  /** Target flat cruising / coasting pace (km/h displayed) */
  coastTargetKmh: number;
  /** Target flat sprinting top speed in km/h (always within 52..65 km/h depending on stats, crankset & gearing) */
  sprintTopKmh: number;
  /** Internal world physics speed (m/s) corresponding to coastTargetKmh */
  coastWorldMps: number;
  /** Internal world physics speed (m/s) corresponding to sprintTopKmh */
  sprintWorldMps: number;
}

/**
 * Calibrated unit conversion: 50 old km/h = 30 new km/h across all speed units (km/h & mph).
 */
export function convertWorldMpsToDisplayKmh(worldSpeedMps: number): number {
  return Math.max(0, worldSpeedMps * 3.6 * SPEED_CALIBRATION_RATIO);
}

export function convertDisplayKmhToWorldMps(displayKmh: number): number {
  return Math.max(0, displayKmh / (3.6 * SPEED_CALIBRATION_RATIO));
}

export function convertDisplayKmhToMph(displayKmh: number): number {
  return displayKmh * 0.621371;
}

/**
 * Unified balanced speed curve for BOTH Fixie and MTB:
 * - Fixie flat cruising/coasting pace = 48.0 km/h (display calibrated)
 * - Fixie & MTB sprint top speeds scale smoothly from 52.0 km/h to 65.0 km/h
 *   driven equally by player speed skill (0..30), crankset stiffness, and drivetrain gear ratio.
 * - MTB coasting speed follows the 9-speed cassette shifting model cleanly.
 */
export function computeCalibratedSpeedProfile(params: {
  category: BikeCategory;
  gearRatioId: string;
  cranksetId: string;
  mtbCranksetId: string;
  mtbChainringTeeth: number;
  mtbCogIndex?: number;
  speedSkill: number; // 0..30
}): CalibratedBikeSpeedProfile {
  const {
    category,
    gearRatioId,
    cranksetId,
    mtbCranksetId,
    mtbChainringTeeth,
    mtbCogIndex = 6,
    speedSkill,
  } = params;

  const skillNorm = Math.max(0, Math.min(1, speedSkill / 30));

  if (category === 'fixie') {
    const gear = getGearOption(gearRatioId);
    const ratio = gear.chainringTeeth / Math.max(1, gear.cogTeeth); // 3.00 .. 4.23
    const ratioNorm = Math.max(0, Math.min(1, (ratio - 3.0) / (4.23 - 3.0)));
    const crank = CRANKSETS.find((c) => c.id === cranksetId);
    const stiffness = crank?.stiffnessBonus ?? 1.05; // 1.01 .. 1.12
    const crankNorm = Math.max(0, Math.min(1, (stiffness - 1.01) / (1.12 - 1.01)));

    // Fixie cruise / coast speed fixed cleanly at 48 km/h
    const coastTargetKmh = 48.0;
    // Top sprint varies dynamically 52..65 km/h from stats (52%), gear ratio (28%), crankset (20%)
    const sprintFactor = skillNorm * 0.52 + ratioNorm * 0.28 + crankNorm * 0.20;
    const sprintTopKmh = Math.max(52, Math.min(65, 52 + sprintFactor * 13));

    return {
      coastTargetKmh,
      sprintTopKmh,
      coastWorldMps: convertDisplayKmhToWorldMps(coastTargetKmh),
      sprintWorldMps: convertDisplayKmhToWorldMps(sprintTopKmh),
    };
  }

  // MTB: coasting tracks 9-speed gear shifting; sprint top speed uses the exact same 52..65 km/h curve
  const cogTeeth = getMtbCogTeeth(clampMtbCogIndex(mtbCogIndex));
  const mtbCrank = MTB_CRANKSETS.find((c) => c.id === mtbCranksetId);
  const stiffness = mtbCrank?.stiffnessBonus ?? 1.07; // 1.05 .. 1.11
  const crankNorm = Math.max(0, Math.min(1, (stiffness - 1.05) / (1.11 - 1.05)));
  const ringNorm = Math.max(0, Math.min(1, (mtbChainringTeeth - 32) / (42 - 32)));
  const cogNorm = Math.max(0, Math.min(1, (32 - cogTeeth) / (32 - 11))); // higher gear cog gives higher coasting speed

  // Gear-dependent MTB cruising/coasting speed (from 26 km/h climbing gear up to 48 km/h on 11T high gear)
  const coastTargetKmh = 26.0 + cogNorm * 22.0 * (0.9 + ringNorm * 0.14);
  // Top sprint varies smoothly 52..65 km/h matching Fixie parity based on speed stats + MTB crankset + chainring/cog
  const sprintFactor =
    skillNorm * 0.52 + (ringNorm * 0.6 + cogNorm * 0.4) * 0.28 + crankNorm * 0.20;
  const sprintTopKmh = Math.max(52, Math.min(65, 52 + sprintFactor * 13));

  return {
    coastTargetKmh: Math.min(50, coastTargetKmh),
    sprintTopKmh,
    coastWorldMps: convertDisplayKmhToWorldMps(Math.min(50, coastTargetKmh)),
    sprintWorldMps: convertDisplayKmhToWorldMps(sprintTopKmh),
  };
}
