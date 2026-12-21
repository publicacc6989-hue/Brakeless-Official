import type { SkidType } from './types.ts';

export const MIN_MAX_STEER_DEG = 35;
export const MAX_MAX_STEER_DEG = 55;
export const DEFAULT_MAX_STEER_DEG = 40;

export function clampMaxSteerAngleDeg(deg?: number): number {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) {
    return DEFAULT_MAX_STEER_DEG;
  }
  return Math.max(MIN_MAX_STEER_DEG, Math.min(MAX_MAX_STEER_DEG, Math.round(deg)));
}

export interface SpeedSensitiveSteeringLaw {
  speedNorm: number;
  maxSteerDeg: number;
  maxSteerRad: number;
  springK: number;
  damping: number;
  maxSteerRateRadPerSec: number;
  turnGain: number;
}

/**
 * Computes speed-sensitive steering limits and angular responsiveness:
 * - Low speeds (0..5 m/s): sharp max deflection (35..45 deg) + fast steer rate + tight turning radius
 * - High speeds (18..30+ m/s): smaller max deflection (~9-11 deg) + heavier/slower steer rate + wider radius
 */
export function computeSpeedSensitiveSteeringLaw(
  speedMps: number,
  maxSteerAngleDeg = DEFAULT_MAX_STEER_DEG,
  skidIntensity = 0,
  baseTurnGain = 0.34
): SpeedSensitiveSteeringLaw {
  const maxSteerDeg = clampMaxSteerAngleDeg(maxSteerAngleDeg);
  const absSpeed = Math.abs(speedMps);
  const speedNorm = 1 - Math.exp(-Math.max(0, absSpeed - 0.8) / 8.8);

  const lowSpeedMaxRad = (maxSteerDeg * Math.PI) / 180;
  const degStep = maxSteerDeg - MIN_MAX_STEER_DEG;
  const highSpeedFloorRad = 0.14 + degStep * 0.004; // 0.14 rad at 35°, 0.16 at 40°, 0.18 at 45°, 0.22 at 55°
  const maxSteerRad =
    lowSpeedMaxRad - (lowSpeedMaxRad - highSpeedFloorRad) * Math.pow(speedNorm, 0.85);

  const springK = (34.0 - speedNorm * 20.5) * (1 - Math.max(0, Math.min(1, skidIntensity)) * 0.25);
  const damping = 8.4 + speedNorm * 2.4;
  const maxSteerRateRadPerSec = 6.4 - speedNorm * 4.85;
  const turnGain = baseTurnGain * (1.16 - speedNorm * 0.38);

  return {
    speedNorm,
    maxSteerDeg,
    maxSteerRad,
    springK,
    damping,
    maxSteerRateRadPerSec,
    turnGain,
  };
}

export interface SteeringInputParams {
  steerInput: number; // -1..1
  steerAngle: number; // current front fork angle (rad)
  steerVel: number; // current angular velocity of handlebars (rad/s)
  bikeHeading: number; // current yaw relative to road tangent (rad)
  speedMps: number;
  roadCurvatureRate: number; // dRoadYaw / ds (rad/m)
  skidIntensity: number; // 0..1
  maxSteerAngleDeg?: number; // 35..45 degrees
  wheelieIntensity?: number; // 0..1 eased wheelie state
  wheelieBalanceDrift?: number; // -1.25..1.25 unstable balance pull
  dt: number;
}

export interface SteeringStepResult {
  steerAngle: number;
  steerVel: number;
  bikeHeading: number;
  leanAngle: number;
  ds: number; // longitudinal progress along road (-Z)
  dLateral: number; // lateral displacement across road (+X)
}

/**
 * Speed-sensitive bicycle steering kinematics:
 * Low speeds allow sharp (35-45 deg) rapid handlebar turns and tight turning radii,
 * while high speeds smoothly restrict steering angle and steering angular speed.
 */
export function stepBicycleSteering(p: SteeringInputParams): SteeringStepResult {
  const {
    steerInput,
    steerAngle: prevSteer,
    steerVel: prevSteerVel,
    bikeHeading: prevHeading,
    speedMps,
    roadCurvatureRate,
    skidIntensity,
    maxSteerAngleDeg = DEFAULT_MAX_STEER_DEG,
    wheelieIntensity = 0,
    wheelieBalanceDrift = 0,
    dt,
  } = p;

  const WHEELBASE_M = 1.00;
  const safeWheelie = Math.max(0, Math.min(1, wheelieIntensity));
  const law = computeSpeedSensitiveSteeringLaw(speedMps, maxSteerAngleDeg, skidIntensity, 0.32);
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

  // Cornering yaw rate calibrated for tight low-speed radius & planted high-speed stability.
  // Front tire loses bite in a wheelie, reducing steer authority and self-centering while adding drift.
  const frontGripFactor = (1 - skidIntensity * 0.52) * (1 - safeWheelie * 0.64);
  const forkYawRate =
    -(speedMps / WHEELBASE_M) * Math.tan(steerAngle) * frontGripFactor * law.turnGain;

  // Road curvature exerts noticeable outward centrifugal inertia during fast mountain bends
  const curveDriftRate = roadCurvatureRate * speedMps * (0.48 + law.speedNorm * 0.14);

  // Subtle self-aligning stability when rider lets off steering (weakened on one wheel)
  const baseCentering = Math.abs(steerInput) < 0.08 ? -prevHeading * 0.72 : -prevHeading * 0.12;
  const centeringRate = baseCentering * (1 - safeWheelie * 0.85);
  const wheelieDriftRate = wheelieBalanceDrift * (0.42 + 0.38 * safeWheelie) * safeWheelie;

  let bikeHeading =
    prevHeading + (forkYawRate + curveDriftRate + centeringRate + wheelieDriftRate) * dt;
  const MAX_HEADING = 0.48 + safeWheelie * 0.16;
  if (bikeHeading > MAX_HEADING) bikeHeading = MAX_HEADING;
  if (bikeHeading < -MAX_HEADING) bikeHeading = -MAX_HEADING;

  const ds = speedMps * Math.cos(bikeHeading) * dt;
  const dLateral = speedMps * Math.sin(bikeHeading) * dt;

  // Weighted lean angle lags slightly behind steer input due to rider+bike roll inertia
  const wheelieLeanBias = wheelieBalanceDrift * 0.26 * safeWheelie;
  const targetLean = Math.max(
    -0.52,
    Math.min(0.52, forkYawRate * 0.46 + bikeHeading * 0.34 + wheelieLeanBias)
  );

  return {
    steerAngle,
    steerVel,
    bikeHeading,
    leanAngle: targetLean,
    ds,
    dLateral,
  };
}

export interface SkidPhysicsParams {
  skidActive: boolean;
  fishtailHeld: boolean;
  steerInput: number;
  skidTailYaw: number;
  skidTailVel: number;
  timeSinceSteerFlip: number;
  dt: number;
}

export interface SkidStepResult {
  skidTailYaw: number;
  skidTailVel: number;
  skidType: SkidType;
  frontCounterSteer: number;
}

/**
 * Pure physics-driven rear-wheel skid dynamics (zero canned sinusoidal animation).
 * - Not steering while skidding = straight LONG SKID (tail stays aligned behind front wheel).
 * - Steering while skidding breaks rear lateral traction and kicks ONLY the back portion out
 *   opposite your steer direction, with a subtle counter-steer on the front fork.
 */
export function stepSkidPhysics(p: SkidPhysicsParams): SkidStepResult {
  const {
    skidActive,
    fishtailHeld,
    steerInput,
    skidTailYaw: prevYaw,
    skidTailVel: prevVel,
    timeSinceSteerFlip,
    dt,
  } = p;

  if (!skidActive) {
    // Rear wheel regains grip and snaps smoothly straight behind front wheel
    const returnAccel = -prevYaw * 24 - prevVel * 9.5;
    const nextVel = prevVel + returnAccel * dt;
    const nextYaw = prevYaw + nextVel * dt;
    return {
      skidTailYaw: Math.abs(nextYaw) < 0.002 && Math.abs(nextVel) < 0.02 ? 0 : nextYaw,
      skidTailVel: nextVel,
      skidType: 'none',
      frontCounterSteer: 0,
    };
  }

  // Only steer input drives tail kickout (no fake animation when user isn't steering)
  const effectiveSteer = fishtailHeld
    ? steerInput !== 0
      ? steerInput
      : prevYaw >= 0
      ? 0.85
      : -0.85
    : steerInput;

  const isSteering = Math.abs(effectiveSteer) >= 0.14;
  // Steering right (+1) kicks rear tail left (-yaw); steering left (-1) kicks rear tail right (+yaw)
  const targetTailYaw = isSteering ? -effectiveSteer * 0.48 : 0;
  const springK = isSteering ? 10.5 : 8.5;
  const damping = isSteering ? 4.8 : 6.2;

  const accel = (targetTailYaw - prevYaw) * springK - prevVel * damping;
  const nextVel = prevVel + accel * dt;
  const nextYaw = Math.max(-0.56, Math.min(0.56, prevYaw + nextVel * dt));

  const skidType = classifySkidType({
    skidActive: true,
    fishtailHeld,
    steerInput: effectiveSteer,
    tailYaw: nextYaw,
    timeSinceSteerFlip,
  });

  // Subtle front fork counter-steer proportional to rear tail angle
  const frontCounterSteer = nextYaw * 0.24;

  return {
    skidTailYaw: nextYaw,
    skidTailVel: nextVel,
    skidType,
    frontCounterSteer,
  };
}

/**
 * Classifies active fixed-gear skid style strictly from rider steering + tail angle:
 * - 'long': locked rear wheel with no steering (or straight tail)
 * - 'whip': steering into a locked skid so the rear wheel swings wide
 * - 'fishtail': rapid steering reversals whipping the rear wheel across left/right
 */
export function classifySkidType(params: {
  skidActive: boolean;
  fishtailHeld: boolean;
  steerInput: number;
  tailYaw?: number;
  timeSinceSteerFlip: number;
}): SkidType {
  if (!params.skidActive) return 'none';
  if (params.fishtailHeld || (params.timeSinceSteerFlip < 0.75 && Math.abs(params.steerInput) >= 0.14)) {
    return 'fishtail';
  }
  if (Math.abs(params.steerInput) >= 0.14 || Math.abs(params.tailYaw ?? 0) >= 0.12) {
    return 'whip';
  }
  return 'long';
}

/**
 * Computes additional fixed-gear frame roll lean (radians) during a rear-wheel skid.
 * Because locking the rear wheel makes the back end feel light, steering into a skid
 * lays the frame into the slide while a straight skid adds a subtle weight-side cant.
 */
export function computeSkidLeanRad(params: {
  skidIntensity: number;
  skidTailYaw: number;
  steerInput: number;
  speedMps: number;
  crankAngle: number;
  isMtb: boolean;
}): number {
  const { skidIntensity, skidTailYaw, steerInput, speedMps, crankAngle, isMtb } = params;
  if (isMtb || skidIntensity <= 0.01 || speedMps <= 0.35) return 0;

  const clampedSkid = Math.max(0, Math.min(1, skidIntensity));
  const speedFactor = Math.min(1, Math.max(0.28, speedMps / 10));
  const turnBlend = Math.min(
    1,
    Math.max(Math.abs(steerInput) / 0.18, Math.abs(skidTailYaw) / 0.14)
  );
  const straightCantSign = Math.cos(crankAngle) >= 0 ? -1 : 1;
  const straightCant = straightCantSign * 0.105 * (1 - turnBlend);
  const slideLean = -skidTailYaw * 0.42 + steerInput * 0.14;
  const rawLean = (straightCant + slideLean) * clampedSkid * speedFactor;

  return Math.max(-0.26, Math.min(0.26, rawLean));
}

export const MAX_REVERSE_PUSH_SPEED_MPS = -1.85;
export const STOPPED_BIKE_TILT_RAD = -0.18; // leans left onto planted left foot

export interface StopAndReverseState {
  stopAmount: number;
  reverseWalkAmount: number;
  reversePhase: number;
  bikeTiltAngle: number;
}

export function createInitialStopAndReverseState(): StopAndReverseState {
  return {
    stopAmount: 0,
    reverseWalkAmount: 0,
    reversePhase: 0,
    bikeTiltAngle: 0,
  };
}

function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Computes stopped idle stance (one foot planted on road + sideways bike tilt)
 * and reverse foot-push gait when braking/backpedaling from a stop.
 */
export function stepStopAndReverseState(params: {
  state: StopAndReverseState;
  speedMps: number;
  pedalingHeld: boolean;
  brakeOrBackpedalHeld: boolean;
  isRagdoll: boolean;
  isCustomizing: boolean;
  canPushReverse: boolean;
  dt: number;
}): StopAndReverseState {
  const {
    state,
    speedMps,
    pedalingHeld,
    brakeOrBackpedalHeld,
    isRagdoll,
    isCustomizing,
    canPushReverse,
    dt,
  } = params;

  if (isCustomizing || isRagdoll) {
    return {
      stopAmount: 0,
      reverseWalkAmount: 0,
      reversePhase: 0,
      bikeTiltAngle: 0,
    };
  }

  const activelyReversing =
    canPushReverse &&
    !pedalingHeld &&
    (speedMps < -0.12 || (brakeOrBackpedalHeld && speedMps <= 0.28));

  const stoppedIdle = !activelyReversing && Math.abs(speedMps) < 0.35 && !pedalingHeld;

  const stopTarget = stoppedIdle ? 1 : 0;
  const reverseTarget = activelyReversing ? 1 : 0;
  const tiltTarget = stoppedIdle ? STOPPED_BIKE_TILT_RAD : activelyReversing ? -0.04 : 0;

  const stopAmount = dampValue(state.stopAmount, stopTarget, stoppedIdle ? 7.5 : 13.0, dt);
  const reverseWalkAmount = dampValue(
    state.reverseWalkAmount,
    reverseTarget,
    activelyReversing ? 9.0 : 12.0,
    dt
  );
  const bikeTiltAngle = dampValue(state.bikeTiltAngle, tiltTarget, stoppedIdle ? 7.0 : 11.0, dt);

  const reverseStrideRate =
    activelyReversing && speedMps < -0.05 ? Math.max(2.4, Math.abs(speedMps) * 3.8) : 0;
  const reversePhase = (state.reversePhase + reverseStrideRate * dt) % (Math.PI * 2);

  return {
    stopAmount: stopAmount < 0.002 ? 0 : stopAmount > 0.998 ? 1 : stopAmount,
    reverseWalkAmount:
      reverseWalkAmount < 0.002 ? 0 : reverseWalkAmount > 0.998 ? 1 : reverseWalkAmount,
    reversePhase,
    bikeTiltAngle: Math.abs(bikeTiltAngle) < 0.001 ? 0 : bikeTiltAngle,
  };
}

/**
 * Updates longitudinal speed when stopped/reversing so holding brake/backpedal
 * walks the bike backward smoothly for both Fixie and MTB.
 */
export function stepReversePushSpeed(params: {
  speedMps: number;
  brakeOrBackpedalHeld: boolean;
  pedalingHeld: boolean;
  dt: number;
}): number {
  const { speedMps, brakeOrBackpedalHeld, pedalingHeld, dt } = params;
  if (pedalingHeld) return speedMps;

  if (brakeOrBackpedalHeld && speedMps <= 0.25) {
    const next = speedMps - 4.4 * dt;
    return Math.max(MAX_REVERSE_PUSH_SPEED_MPS, next);
  }
  if (speedMps < 0) {
    return Math.min(0, speedMps + 2.4 * dt);
  }
  return speedMps;
}

/**
 * Wheel rotation helper during a fixed-gear skid:
 * - Front wheel keeps rolling freely with forward travel `ds`.
 * - Rear wheel locks forward spin completely and gently oscillates clockwise and
 *   counterclockwise by < 1/4 turn (max ±0.32 rad, strictly < π/2 = 1.57 rad) slowly.
 */
export function stepSkidWheelAngles(params: {
  frontSpinAngle: number;
  rearSpinAngle: number;
  rearLockBaseAngle: number;
  skidRockPhase: number;
  ds: number;
  wheelRadius: number;
  isSkidding: boolean;
  wasSkidding: boolean;
  dt: number;
}): {
  frontSpinAngle: number;
  rearSpinAngle: number;
  rearLockBaseAngle: number;
  skidRockPhase: number;
  rearDelta: number;
  skidTypeCheck?: SkidType;
} {
  const {
    frontSpinAngle,
    rearSpinAngle,
    rearLockBaseAngle,
    skidRockPhase,
    ds,
    wheelRadius,
    isSkidding,
    wasSkidding,
    dt,
  } = params;

  const forwardDelta = ds / wheelRadius;
  const nextFront = frontSpinAngle + forwardDelta;

  if (!isSkidding) {
    const nextRear = rearSpinAngle + forwardDelta;
    return {
      frontSpinAngle: nextFront,
      rearSpinAngle: nextRear,
      rearLockBaseAngle: nextRear,
      skidRockPhase: 0,
      rearDelta: forwardDelta,
    };
  }

  const lockBase = wasSkidding ? rearLockBaseAngle : rearSpinAngle;
  const nextPhase = skidRockPhase + dt * 1.85;
  const microRockOffset = Math.sin(nextPhase) * 0.24;
  const nextRear = lockBase + microRockOffset;
  return {
    frontSpinAngle: nextFront,
    rearSpinAngle: nextRear,
    rearLockBaseAngle: lockBase,
    skidRockPhase: nextPhase,
    rearDelta: nextRear - rearSpinAngle,
  };
}

export const FIRST_PERSON_FOV_MIN = 45;
export const FIRST_PERSON_FOV_MAX = 120;
export const FIRST_PERSON_FOV_DEFAULT = 82;
export const FIRST_PERSON_PITCH_LIMIT_RAD = 1.35;

export function clampFirstPersonFov(fov: number): number {
  if (!Number.isFinite(fov)) return FIRST_PERSON_FOV_DEFAULT;
  return Math.round(Math.max(FIRST_PERSON_FOV_MIN, Math.min(FIRST_PERSON_FOV_MAX, fov)));
}

export const CHEST_MOUNT_FOV_MIN = 45;
export const CHEST_MOUNT_FOV_MAX = 120;
export const CHEST_MOUNT_FOV_DEFAULT = 92;

export function clampChestMountFov(fov: number): number {
  if (!Number.isFinite(fov)) return CHEST_MOUNT_FOV_DEFAULT;
  return Math.round(Math.max(CHEST_MOUNT_FOV_MIN, Math.min(CHEST_MOUNT_FOV_MAX, fov)));
}

export const SHADOW_DISTANCE_MIN = 15;
export const SHADOW_DISTANCE_MAX = 150;
export const SHADOW_DISTANCE_DEFAULT = 40;

export function clampShadowDistance(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters)) return SHADOW_DISTANCE_DEFAULT;
  return Math.round(
    Math.max(SHADOW_DISTANCE_MIN, Math.min(SHADOW_DISTANCE_MAX, distanceMeters))
  );
}

export function applyFirstPersonLookDrag(params: {
  yaw: number;
  pitch: number;
  dx: number;
  dy: number;
  yawSensitivity?: number;
  pitchSensitivity?: number;
}): { yaw: number; pitch: number } {
  const yawSens = params.yawSensitivity ?? 0.0065;
  const pitchSens = params.pitchSensitivity ?? 0.0055;
  const nextYaw = params.yaw - params.dx * yawSens;
  const nextPitch = Math.max(
    -FIRST_PERSON_PITCH_LIMIT_RAD,
    Math.min(FIRST_PERSON_PITCH_LIMIT_RAD, params.pitch - params.dy * pitchSens)
  );
  return { yaw: nextYaw, pitch: nextPitch };
}

export const SPRINT_EASE_IN_LAMBDA = 2.4;
export const SPRINT_EASE_OUT_LAMBDA = 3.2;

/**
 * Smooth asymmetric ease-in / ease-out for sprinting posture and speed ramp.
 */
export function stepSprintIntensity(
  current: number,
  sprintingHeld: boolean,
  dt: number
): number {
  const safeCurrent = Number.isFinite(current) ? Math.max(0, Math.min(1, current)) : 0;
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const target = sprintingHeld ? 1 : 0;
  const lambda = sprintingHeld ? SPRINT_EASE_IN_LAMBDA : SPRINT_EASE_OUT_LAMBDA;
  const next = dampValue(safeCurrent, target, lambda, safeDt);
  if (next < 0.001) return 0;
  if (next > 0.999) return 1;
  return next;
}

export const REFERENCE_FRAME_WEIGHT_KG = 7.0;
export const BASE_BIKE_ACCEL_PACE_MULT = 0.64;

/**
 * Computes longitudinal acceleration multiplier from frame weight and Dev Bike Tune factor.
 * Heavier framesets accelerate noticeably slower than featherweight frames, and overall
 * bike launch feels weighted rather than instant.
 */
export function computeEffectiveBikeAccelScale(
  weightKg = REFERENCE_FRAME_WEIGHT_KG,
  tuneAccelFactor = 1.0
): number {
  const safeWeight =
    typeof weightKg === 'number' && Number.isFinite(weightKg)
      ? Math.max(3.5, Math.min(22.0, weightKg))
      : REFERENCE_FRAME_WEIGHT_KG;
  const safeTune =
    typeof tuneAccelFactor === 'number' && Number.isFinite(tuneAccelFactor)
      ? Math.max(0.35, Math.min(2.0, tuneAccelFactor))
      : 1.0;
  return (
    Math.pow(REFERENCE_FRAME_WEIGHT_KG / safeWeight, 0.78) *
    BASE_BIKE_ACCEL_PACE_MULT *
    safeTune
  );
}

export const FIXIE_SPRINT_SWAY_BASE_RAD = 0.24;
export const MTB_SPRINT_SWAY_BASE_RAD = 0.088;
export const MAX_FIXIE_SPRINT_SWAY_RAD = 0.50;
const FIXIE_WHIP_SHARPNESS = 1.75;
const FIXIE_WHIP_NORM = Math.tanh(FIXIE_WHIP_SHARPNESS);

export function advanceFixieSwayPhase(
  currentPhase: number,
  crankDelta: number,
  swaySpeed = 1.0,
  dt = 1 / 60
): number {
  const speedScale = Number.isFinite(swaySpeed)
    ? Math.max(0.2, Math.min(2.5, swaySpeed))
    : 1.0;
  const cappedDelta = Math.min(Math.max(0, crankDelta), Math.max(0.05, 11.5 * dt));
  return currentPhase + cappedDelta * 0.78 * speedScale;
}

export interface SprintSwayParams {
  isMtb: boolean;
  crankAngle: number;
  swayPhase: number;
  sprintIntensity: number;
  swayAggressiveness: number;
  speedMps: number;
}

/**
 * Computes target side-to-side bike throw (`bikeRockAngle`, rad) while sprinting.
 * - Fixed-gear (`!isMtb`): aggressive whip throw throwing the bike opposite each downstroke
 *   with rapid snap transitions across center.
 * - MTB (`isMtb`): smoother suspension-friendly sinusoidal cadence sway.
 */
export function computeSprintSwayTarget(params: SprintSwayParams): number {
  const sprint = Math.max(0, Math.min(1, params.sprintIntensity));
  const agg = Math.max(0, Number.isFinite(params.swayAggressiveness) ? params.swayAggressiveness : 1);
  if (sprint <= 1e-4 || agg <= 1e-4) return 0;

  if (params.isMtb) {
    return Math.sin(params.swayPhase) * MTB_SPRINT_SWAY_BASE_RAD * agg * sprint;
  }

  const speedFactor = Math.max(0, Math.min(1, (Math.abs(params.speedMps) - 0.8) / 3.6));
  if (speedFactor <= 1e-4) return 0;

  // Right pedal downstroke (+X) throws top tube left (-X => bikeRockAngle < 0), and vice versa.
  const strokeDrive = -Math.cos(params.crankAngle - 0.18);
  const whipWave = Math.tanh(FIXIE_WHIP_SHARPNESS * strokeDrive) / FIXIE_WHIP_NORM;
  const rawAmp = FIXIE_SPRINT_SWAY_BASE_RAD * agg;
  // Softly saturate extreme >2x settings so cranks/pedals stay clear of the asphalt
  const clampedAmp =
    rawAmp <= MAX_FIXIE_SPRINT_SWAY_RAD * 0.85
      ? rawAmp
      : MAX_FIXIE_SPRINT_SWAY_RAD *
        Math.tanh(rawAmp / MAX_FIXIE_SPRINT_SWAY_RAD);

  return whipWave * clampedAmp * sprint * speedFactor;
}

export function getSprintSwayDampRate(isMtb: boolean, swaySpeed = 1.0): number {
  const safeSpeed = Number.isFinite(swaySpeed)
    ? Math.max(0.25, Math.min(2.0, swaySpeed))
    : 1.0;
  const base = isMtb ? 5.5 : 14.5;
  return base * (0.55 + 0.45 * safeSpeed);
}

export const HOP_COOLDOWN_SEC = 5.0;
export const FAST_CRASH_RAGDOLL_SPEED_MPS = 15.5;
export const WIPEOUT_RAGDOLL_DURATION_SEC = 2.6;
export const MOUNTAIN_FATAL_RAGDOLL_DURATION_SEC = 1.25;

export interface BikeVerticalState {
  bikeWorldY: number;
  velY: number;
  isGrounded: boolean;
  coyoteTimeSec: number;
  airClearanceM: number;
  airPitchRad: number;
  landingCompressionM: number;
  justLanded: boolean;
  landingImpactVy: number;
  didHop: boolean;
  hopCooldownSec: number;
}

export function createInitialBikeVerticalState(groundY = 0): BikeVerticalState {
  return {
    bikeWorldY: groundY,
    velY: 0,
    isGrounded: true,
    coyoteTimeSec: 0,
    airClearanceM: 0,
    airPitchRad: 0,
    landingCompressionM: 0,
    justLanded: false,
    landingImpactVy: 0,
    didHop: false,
    hopCooldownSec: 0,
  };
}

export function evaluateWipeoutRagdollTrigger(params: {
  wheelieWashedOut?: boolean;
  crashImpactSpeedMps?: number;
  thresholdMps?: number;
  landingImpactVy?: number;
}): { trigger: boolean; reason: 'wheelie' | 'fast-crash' | 'heavy-landing' | null } {
  const {
    wheelieWashedOut = false,
    crashImpactSpeedMps = 0,
    thresholdMps = FAST_CRASH_RAGDOLL_SPEED_MPS,
    landingImpactVy = 0,
  } = params;

  if (wheelieWashedOut) {
    return { trigger: true, reason: 'wheelie' };
  }
  if (Number.isFinite(crashImpactSpeedMps) && Math.abs(crashImpactSpeedMps) >= thresholdMps) {
    return { trigger: true, reason: 'fast-crash' };
  }
  if (Number.isFinite(landingImpactVy) && landingImpactVy >= 11.5) {
    return { trigger: true, reason: 'heavy-landing' };
  }
  return { trigger: false, reason: null };
}

/**
 * Computes downward gravitational acceleration scaled subtly by frame weight
 * so lighter bikes hang slightly longer and heavier bikes fall with convincing mass,
 * without snapping like a 2000kg brick onto drops or ledges.
 */
export function computeWeightGravityMps2(weightKg = REFERENCE_FRAME_WEIGHT_KG): number {
  const safeWeight =
    typeof weightKg === 'number' && Number.isFinite(weightKg)
      ? Math.max(3.5, Math.min(22.0, weightKg))
      : REFERENCE_FRAME_WEIGHT_KG;
  return 13.4 * (0.88 + 0.16 * (safeWeight / REFERENCE_FRAME_WEIGHT_KG));
}

export interface StepBikeVerticalParams {
  state: BikeVerticalState;
  prevGroundSurfaceY: number;
  newGroundSurfaceY: number;
  speedMps: number;
  hopTriggered: boolean;
  hopHeightM: number;
  weightKg: number;
  isRagdoll?: boolean;
  dt: number;
}

/**
 * Steps vertical kinematics, ballistic drop detachment, bunny-hop launch (with 5s cooldown),
 * and damped landing squish. Guarantees the bike arcs cleanly over drops/ledges instead of magnet-sticking.
 */
export function stepBikeVerticalPhysics(p: StepBikeVerticalParams): BikeVerticalState {
  const {
    state,
    prevGroundSurfaceY,
    newGroundSurfaceY,
    speedMps,
    hopTriggered,
    hopHeightM,
    weightKg,
    isRagdoll = false,
    dt,
  } = p;

  const safeDt = Math.max(1e-4, Math.min(0.08, dt));
  const gravityMps2 = computeWeightGravityMps2(weightKg);
  const safeHopHeight = Math.max(0.15, Math.min(2.2, hopHeightM));
  const rawSlopeVelY = (newGroundSurfaceY - prevGroundSurfaceY) / safeDt;
  const slopeVelY = Math.max(-14, Math.min(14, rawSlopeVelY));

  let bikeWorldY = state.bikeWorldY;
  let velY = state.velY;
  let isGrounded = state.isGrounded;
  let coyoteTimeSec = state.coyoteTimeSec;
  let hopCooldownSec = Math.max(0, (state.hopCooldownSec ?? 0) - safeDt);
  let landingCompressionM = dampValue(state.landingCompressionM, 0, 14, safeDt);
  let justLanded = false;
  let landingImpactVy = 0;
  let didHop = false;

  if (isGrounded) {
    coyoteTimeSec = 0.095;
  } else {
    coyoteTimeSec = Math.max(0, coyoteTimeSec - safeDt);
  }

  // Trigger bunny hop only when cooldown has expired and grounded or inside short coyote-time window
  if (hopTriggered && !isRagdoll && hopCooldownSec <= 0 && (isGrounded || coyoteTimeSec > 0)) {
    const hopImpulse = Math.sqrt(2 * gravityMps2 * safeHopHeight);
    const launchBaseVy = isGrounded ? Math.max(0, slopeVelY) : Math.max(0, velY * 0.35);
    velY = launchBaseVy + hopImpulse;
    bikeWorldY = Math.max(bikeWorldY, prevGroundSurfaceY) + 0.025;
    isGrounded = false;
    coyoteTimeSec = 0;
    hopCooldownSec = HOP_COOLDOWN_SEC;
    landingCompressionM = Math.max(landingCompressionM, 0.03);
    didHop = true;
  } else if (isGrounded) {
    // Check if road/ledge dropped faster than gravity pulls the bike downward
    const ballisticY = bikeWorldY + velY * safeDt - 0.5 * gravityMps2 * safeDt * safeDt;
    if (ballisticY > newGroundSurfaceY + 0.045) {
      isGrounded = false;
      bikeWorldY = ballisticY;
      velY = velY - gravityMps2 * safeDt;
    } else {
      bikeWorldY = newGroundSurfaceY;
      velY = slopeVelY;
      isGrounded = true;
    }
  }

  if (!isGrounded && !didHop) {
    velY -= gravityMps2 * safeDt;
    const nextY = bikeWorldY + velY * safeDt;
    if (nextY <= newGroundSurfaceY) {
      const impactVy = Math.max(0, -velY);
      justLanded = impactVy > 1.25;
      landingImpactVy = impactVy;
      const weightRatio = Math.max(0.5, Math.min(3.0, weightKg / REFERENCE_FRAME_WEIGHT_KG));
      landingCompressionM = Math.min(
        0.11,
        Math.max(landingCompressionM, impactVy * 0.011 * (0.85 + 0.15 * weightRatio))
      );
      bikeWorldY = newGroundSurfaceY;
      velY = slopeVelY;
      isGrounded = true;
      coyoteTimeSec = 0.095;
    } else {
      bikeWorldY = nextY;
    }
  }

  const airClearanceM = isGrounded ? 0 : Math.max(0, bikeWorldY - newGroundSurfaceY);
  const forwardRef = Math.max(4.5, Math.abs(speedMps));
  const targetAirPitch = isGrounded
    ? 0
    : Math.max(-0.34, Math.min(0.34, Math.atan2(velY, forwardRef) * 0.38));
  const airPitchRad = dampValue(state.airPitchRad, targetAirPitch, isGrounded ? 16 : 9, safeDt);

  return {
    bikeWorldY,
    velY,
    isGrounded,
    coyoteTimeSec,
    airClearanceM,
    airPitchRad: Math.abs(airPitchRad) < 1e-4 ? 0 : airPitchRad,
    landingCompressionM: landingCompressionM < 1e-4 ? 0 : landingCompressionM,
    justLanded,
    landingImpactVy,
    didHop,
    hopCooldownSec: hopCooldownSec < 1e-4 ? 0 : hopCooldownSec,
  };
}

export interface WheelieState {
  /** Linear ramp progress 0..1 */
  progress: number;
  /** Cubic ease-in / ease-out intensity 0..1 */
  easedIntensity: number;
  /** Resulting rear-axle wheelie pitch angle (radians, positive = nose up) */
  pitchRad: number;
  /** Inverted-pendulum balance drift (-1.25..1.25) pulling steering/lean */
  balanceDrift: number;
  /** Angular velocity of balance drift */
  balanceDriftVel: number;
  /** Deterministic phase for subtle tire scrub / balance wobble */
  wobblePhase: number;
  /** Normalized 0..1.25 instability indicator */
  instability01: number;
  /** True when rider is fighting hard sway near the balance limit */
  isOutOfControl: boolean;
  /** True on the frame the wheelie loops/washes out */
  washedOut: boolean;
  /** Brief lockout after looping/washing out before another wheelie can rise */
  washoutCooldownSec: number;
}

export function createInitialWheelieState(): WheelieState {
  return {
    progress: 0,
    easedIntensity: 0,
    pitchRad: 0,
    balanceDrift: 0,
    balanceDriftVel: 0,
    wobblePhase: 0,
    instability01: 0,
    isOutOfControl: false,
    washedOut: false,
    washoutCooldownSec: 0,
  };
}

export interface StepWheelieParams {
  state: WheelieState;
  wheelieHeld: boolean;
  steerInput: number;
  speedMps: number;
  skidHeld: boolean;
  isRagdoll: boolean;
  targetAngleDeg: number;
  dt: number;
}

/**
 * Steps wheelie state with cubic ease-in & ease-out transitions and unstable inverted-pendulum
 * balance physics that degrade handling and can spiral out of control when pushed too far.
 */
export function stepWheeliePhysics(p: StepWheelieParams): WheelieState {
  const {
    state,
    wheelieHeld,
    steerInput,
    speedMps,
    skidHeld,
    isRagdoll,
    targetAngleDeg,
    dt,
  } = p;

  const safeDt = Math.max(1e-4, Math.min(0.08, dt));
  const safeTargetDeg = Math.max(10, Math.min(72, targetAngleDeg));
  const targetAngleRad = (safeTargetDeg * Math.PI) / 180;

  let washoutCooldownSec = Math.max(0, state.washoutCooldownSec - safeDt);
  const canHoldWheelie =
    wheelieHeld && !skidHeld && !isRagdoll && washoutCooldownSec <= 0 && speedMps >= 0.25;

  let progress = state.progress;
  if (canHoldWheelie) {
    progress = Math.min(1, progress + safeDt / 0.95);
  } else {
    const easeOutDuration = skidHeld || isRagdoll ? 0.16 : 0.36;
    progress = Math.max(0, progress - safeDt / easeOutDuration);
  }

  // Smoothstep (3p^2 - 2p^3) gives zero-derivative ease-in and ease-out at both ends
  const easedIntensity = progress * progress * (3 - 2 * progress);

  let balanceDrift = state.balanceDrift;
  let balanceDriftVel = state.balanceDriftVel;
  let wobblePhase = state.wobblePhase;
  let washedOut = false;

  const speedNorm = Math.max(0, Math.min(1, Math.abs(speedMps) / 16));
  const angleFactor = Math.max(0.25, Math.min(1.55, (safeTargetDeg - 20) / 34));

  if (easedIntensity > 0.08 && !isRagdoll) {
    wobblePhase += safeDt * (4.1 + speedNorm * 4.4);
    const lowSpeedWobble = speedMps < 2.2 ? (2.2 - Math.max(0, speedMps)) * 0.65 : 0;
    const microDisturbance =
      Math.sin(wobblePhase * 1.37 + steerInput * 2.0) *
      (1.35 + angleFactor * 1.4 + lowSpeedWobble) *
      easedIntensity;
    const pendulumDiv = balanceDrift * (2.55 * angleFactor + 0.55);
    const steerKick = steerInput * (1.75 + speedNorm * 1.25) * easedIntensity;
    const driftAccel =
      pendulumDiv + microDisturbance + steerKick - balanceDriftVel * 2.35;

    balanceDriftVel += driftAccel * safeDt;
    balanceDrift = Math.max(-1.25, Math.min(1.25, balanceDrift + balanceDriftVel * safeDt));
  } else {
    balanceDrift = dampValue(balanceDrift, 0, 9.5, safeDt);
    balanceDriftVel = dampValue(balanceDriftVel, 0, 11.0, safeDt);
    if (Math.abs(balanceDrift) < 1e-3) balanceDrift = 0;
    if (Math.abs(balanceDriftVel) < 1e-3) balanceDriftVel = 0;
  }

  const instability01 =
    easedIntensity <= 0.05
      ? 0
      : Math.min(
          1.25,
          Math.abs(balanceDrift) * 0.92 + Math.max(0, angleFactor - 0.88) * 0.26 * easedIntensity
        );
  const isOutOfControl = easedIntensity > 0.22 && instability01 >= 0.62;

  if (canHoldWheelie && easedIntensity > 0.55 && instability01 >= 1.12) {
    washedOut = true;
    washoutCooldownSec = 0.55;
    progress = Math.max(0, progress - 0.45);
    balanceDriftVel = 0;
  }

  const finalEase = progress * progress * (3 - 2 * progress);
  const pitchRad =
    targetAngleRad * finalEase + Math.abs(balanceDrift) * 0.06 * finalEase;

  return {
    progress,
    easedIntensity: finalEase < 1e-4 ? 0 : finalEase,
    pitchRad: pitchRad < 1e-4 ? 0 : pitchRad,
    balanceDrift,
    balanceDriftVel,
    wobblePhase,
    instability01,
    isOutOfControl,
    washedOut,
    washoutCooldownSec,
  };
}

/**
 * Computes framePivot local (Y, Z) offset for a wheelie pitch (YXZ Euler: Ry * Rx * Rz(-roll))
 * so the circular rear tire's axle center remains fixed at true height `rearAxleY * cos(rollRad)`,
 * keeping the rear tire contact patch flush on the road without clipping underground at any angle.
 */
export function computeWheeliePivotOffset(params: {
  pitchRad: number;
  rearAxleY: number;
  rearAxleZ: number;
  rollRad?: number;
}): { offsetY: number; offsetZ: number } {
  const { pitchRad, rearAxleY, rearAxleZ, rollRad = 0 } = params;
  if (Math.abs(pitchRad) <= 1e-5) {
    return { offsetY: 0, offsetZ: 0 };
  }
  const ay = rearAxleY * Math.cos(rollRad);
  const az = rearAxleZ;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  return {
    offsetY: ay * (1 - cosP) + az * sinP,
    offsetZ: az * (1 - cosP) - ay * sinP,
  };
}




