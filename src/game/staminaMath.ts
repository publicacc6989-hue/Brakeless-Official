import { MapId, MTB_CASSETTE_TEETH, isNonPayingMap } from './types';

export const SPRINT_DURATION_MIN_SEC = 15.0;
export const SPRINT_DURATION_FIXIE_SEC = 16.0;
export const COOLDOWN_NORMAL_SEC = 20.0;
export const COOLDOWN_MTB_CLIMB_SEC = 13.0;

export interface MtbGearPerformance {
  cogIndex: number;
  cogTeeth: number;
  modeLabel: 'CLIMB' | 'MID' | 'SPEED';
  /** Multiplier for uphill torque & climb speed (>1 = faster climb) */
  climbMultiplier: number;
  /** Multiplier for flat/sprint top speed (<1 = slower speed, >1 = faster speed) */
  flatTopSpeedMultiplier: number;
  /** Continuous sprint duration in seconds (>= 15s) */
  sprintDurationSec: number;
  /** Full 0->100% stamina recovery / cooldown duration in seconds (13s on climbing gears, 20s on speed gears) */
  cooldownSec: number;
  /** Extra stamina drain per second when pedaling hard in lower/smaller speed cogs (14T-11T) */
  pedalStaminaCostPerSec: number;
}

const GEAR_TABLE: MtbGearPerformance[] = [
  {
    cogIndex: 0,
    cogTeeth: MTB_CASSETTE_TEETH[0], // 32T (Highest climbing cog / Gear 1)
    modeLabel: 'CLIMB',
    climbMultiplier: 1.45,
    flatTopSpeedMultiplier: 0.76,
    sprintDurationSec: 17.5,
    cooldownSec: COOLDOWN_MTB_CLIMB_SEC, // 13s
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 1,
    cogTeeth: MTB_CASSETTE_TEETH[1], // 28T
    modeLabel: 'CLIMB',
    climbMultiplier: 1.36,
    flatTopSpeedMultiplier: 0.82,
    sprintDurationSec: 17.0,
    cooldownSec: COOLDOWN_MTB_CLIMB_SEC, // 13s
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 2,
    cogTeeth: MTB_CASSETTE_TEETH[2], // 24T
    modeLabel: 'CLIMB',
    climbMultiplier: 1.26,
    flatTopSpeedMultiplier: 0.88,
    sprintDurationSec: 16.5,
    cooldownSec: 14.5,
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 3,
    cogTeeth: MTB_CASSETTE_TEETH[3], // 21T
    modeLabel: 'MID',
    climbMultiplier: 1.15,
    flatTopSpeedMultiplier: 0.94,
    sprintDurationSec: 16.0,
    cooldownSec: 16.5,
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 4,
    cogTeeth: MTB_CASSETTE_TEETH[4], // 18T
    modeLabel: 'MID',
    climbMultiplier: 1.04,
    flatTopSpeedMultiplier: 1.0,
    sprintDurationSec: 15.8,
    cooldownSec: 18.5,
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 5,
    cogTeeth: MTB_CASSETTE_TEETH[5], // 16T
    modeLabel: 'MID',
    climbMultiplier: 0.95,
    flatTopSpeedMultiplier: 1.06,
    sprintDurationSec: 15.5,
    cooldownSec: COOLDOWN_NORMAL_SEC, // 20s
    pedalStaminaCostPerSec: 0,
  },
  {
    cogIndex: 6,
    cogTeeth: MTB_CASSETTE_TEETH[6], // 14T (Lower/smaller speed cog)
    modeLabel: 'SPEED',
    climbMultiplier: 0.86,
    flatTopSpeedMultiplier: 1.12,
    sprintDurationSec: 15.2,
    cooldownSec: COOLDOWN_NORMAL_SEC,
    pedalStaminaCostPerSec: 0.75,
  },
  {
    cogIndex: 7,
    cogTeeth: MTB_CASSETTE_TEETH[7], // 12T
    modeLabel: 'SPEED',
    climbMultiplier: 0.79,
    flatTopSpeedMultiplier: 1.18,
    sprintDurationSec: 15.1,
    cooldownSec: COOLDOWN_NORMAL_SEC,
    pedalStaminaCostPerSec: 1.25,
  },
  {
    cogIndex: 8,
    cogTeeth: MTB_CASSETTE_TEETH[8], // 11T (Fastest speed cog / Gear 9)
    modeLabel: 'SPEED',
    climbMultiplier: 0.72,
    flatTopSpeedMultiplier: 1.24,
    sprintDurationSec: SPRINT_DURATION_MIN_SEC, // 15.0s
    cooldownSec: COOLDOWN_NORMAL_SEC,
    pedalStaminaCostPerSec: 1.75,
  },
];

export function getMtbGearPerformance(cogIndex: number): MtbGearPerformance {
  const clamped = Math.max(0, Math.min(GEAR_TABLE.length - 1, Math.round(cogIndex)));
  return GEAR_TABLE[clamped];
}

export interface StaminaState {
  stamina: number; // 0..100
  inCooldown: boolean;
}

export interface StepStaminaParams {
  state: StaminaState;
  sprintRequested: boolean;
  pedalRequested: boolean;
  isMtb: boolean;
  cogIndex: number;
  draftingReduction?: number; // 0..0.5 reduces stamina drain while drafting
  drainMult?: number;
  recoverMult?: number;
  infiniteStamina?: boolean;
  mapId?: MapId;
  dt: number;
}

export interface StepStaminaResult {
  state: StaminaState;
  isSprintingActive: boolean;
  cooldownSec: number;
  remainingRecoverySec: number;
}

/**
 * Steps sprint stamina & cooldown:
 * - Continuous sprint lasts >= 15s from full stamina.
 * - Exhausting stamina to 0 triggers sprint cooldown (20s normally; 13s on MTB climbing gear).
 * - On MTB, lower/smaller speed cogs (14T-11T) also consume light stamina while pedaling hard;
 *   shifting up to climbing cogs (32T-28T) recovers stamina at the fast 13s cooldown rate.
 */
export function isInfiniteStaminaActive(mapId?: MapId, infiniteStamina?: boolean): boolean {
  return Boolean(infiniteStamina && mapId && isNonPayingMap(mapId));
}

export function stepStamina(params: StepStaminaParams): StepStaminaResult {
  const {
    state,
    sprintRequested,
    pedalRequested,
    isMtb,
    cogIndex,
    draftingReduction = 0,
    drainMult = 1.0,
    recoverMult = 1.0,
    infiniteStamina = false,
    mapId,
    dt,
  } = params;

  const gearPerf = isMtb ? getMtbGearPerformance(cogIndex) : null;
  const sprintDurationSec = gearPerf ? gearPerf.sprintDurationSec : SPRINT_DURATION_FIXIE_SEC;
  const cooldownSec = gearPerf ? gearPerf.cooldownSec : COOLDOWN_NORMAL_SEC;
  if (isInfiniteStaminaActive(mapId, infiniteStamina)) {
    return {
      state: { stamina: 100, inCooldown: false },
      isSprintingActive: sprintRequested,
      cooldownSec,
      remainingRecoverySec: 0,
    };
  }
  const draftRelief = Math.max(0.25, 1 - draftingReduction * 0.75);
  const clampedDrainMult = Math.max(0.25, drainMult);
  const clampedRecoverMult = Math.max(0.25, recoverMult);

  let stamina = Math.max(0, Math.min(100, state.stamina));
  let inCooldown = state.inCooldown;
  let isSprintingActive = false;

  if (sprintRequested && !inCooldown && stamina > 0) {
    isSprintingActive = true;
    const drainRate = (100 / sprintDurationSec) * draftRelief * clampedDrainMult;
    stamina -= drainRate * dt;
    if (stamina <= 0) {
      stamina = 0;
      inCooldown = true;
      isSprintingActive = false;
    }
  } else {
    const pedalCost =
      !inCooldown && isMtb && pedalRequested && gearPerf && gearPerf.pedalStaminaCostPerSec > 0
        ? gearPerf.pedalStaminaCostPerSec * draftRelief * clampedDrainMult
        : 0;
    const recoverRate = (100 / cooldownSec) * clampedRecoverMult;

    if (pedalCost > 0 && !inCooldown) {
      stamina -= pedalCost * dt;
      if (stamina <= 0) {
        stamina = 0;
        inCooldown = true;
      }
    } else {
      stamina += recoverRate * dt;
      if (stamina >= 100) {
        stamina = 100;
        inCooldown = false;
      }
    }
  }

  const remainingRecoverySec =
    inCooldown ? ((100 - stamina) / 100) * (cooldownSec / clampedRecoverMult) : 0;

  return {
    state: { stamina, inCooldown },
    isSprintingActive,
    cooldownSec,
    remainingRecoverySec,
  };
}
