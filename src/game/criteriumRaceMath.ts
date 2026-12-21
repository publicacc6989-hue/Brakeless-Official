/**
 * Pure deterministic Philippines Criterium Race rules, physics helpers,
 * dynamic wind, -3% rider drafting, -2% solo-leader Aero Mode,
 * 10s -> 30s final-300m stamina boost, soft progressive collisions,
 * sprint blocking, 5+ rider Peloton Clash (25% ragdoll + 8s penalty),
 * and 6-motorcycle pre-race formation & breakaway escort logic.
 */

export const CRITERIUM_RACE_DISTANCE = 3600;
export const CRITERIUM_PRE_RACE_COUNTDOWN_SEC = 20.0;
export const CRITERIUM_MAX_BOTS = 10;
export const CRITERIUM_FINAL_BOOST_DISTANCE = 300;
export const CRITERIUM_BASE_SPRINT_SEC = 10.0;
export const CRITERIUM_FINAL_BOOST_SPRINT_SEC = 30.0;
export const CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION = 0.03; // Strictly -3% drag
export const CRITERIUM_AERO_DRAG_REDUCTION = 0.02; // Strictly -2% drag when alone in front
export const CRITERIUM_CLASH_MIN_RIDERS = 5;
export const CRITERIUM_CLASH_CRASH_PROB = 0.25;
export const CRITERIUM_RAGDOLL_PENALTY_SEC = 8.0;
export const CRITERIUM_ESCORT_MOTO_COUNT = 6;
export const CRITERIUM_BREAKAWAY_GAP_M = 14.0;

export type WindLabel = 'CALM' | 'LIGHT WIND' | 'STRONG GUST' | 'HEAVY GUST';

export interface RaceWindState {
  phaseSec: number;
  nextChangeSec: number;
  targetIntensity: number; // 0..1
  currentIntensity: number; // 0..1
  gustCycle: number;
}

export interface RaceWindReading {
  state: RaceWindState;
  intensity01: number;
  speedKmh: number;
  label: WindLabel;
}

export function createInitialRaceWind(): RaceWindState {
  return {
    phaseSec: 0,
    nextChangeSec: 7.5,
    targetIntensity: 0.35,
    currentIntensity: 0.25,
    gustCycle: 0,
  };
}

/**
 * Dynamic race wind oscillating smoothly between dead calm (0 km/h) and powerful gusts (~48 km/h).
 */
export function stepRaceWind(
  prev: RaceWindState,
  dt: number,
  rng: () => number = Math.random
): RaceWindReading {
  let phaseSec = prev.phaseSec + dt;
  let nextChangeSec = prev.nextChangeSec;
  let targetIntensity = prev.targetIntensity;
  let gustCycle = prev.gustCycle;

  if (phaseSec >= nextChangeSec) {
    phaseSec = 0;
    gustCycle += 1;
    // Alternate realistic calm windows, moderate breezes, and powerful gusts
    const roll = rng();
    if (roll < 0.26) {
      targetIntensity = 0; // Calm / no wind
      nextChangeSec = 5.5 + rng() * 4.0;
    } else if (roll < 0.58) {
      targetIntensity = 0.32 + rng() * 0.28; // Moderate headwind
      nextChangeSec = 6.0 + rng() * 5.0;
    } else {
      targetIntensity = 0.72 + rng() * 0.28; // Powerful gust
      nextChangeSec = 4.5 + rng() * 4.5;
    }
  }

  const blend = 1 - Math.exp(-1.15 * dt);
  const currentIntensity = Math.max(
    0,
    Math.min(1, prev.currentIntensity + (targetIntensity - prev.currentIntensity) * blend)
  );
  const speedKmh = Math.round(currentIntensity * 48);
  const label: WindLabel =
    currentIntensity < 0.08
      ? 'CALM'
      : currentIntensity < 0.42
      ? 'LIGHT WIND'
      : currentIntensity < 0.74
      ? 'STRONG GUST'
      : 'HEAVY GUST';

  return {
    state: {
      phaseSec,
      nextChangeSec,
      targetIntensity,
      currentIntensity,
      gustCycle,
    },
    intensity01: currentIntensity,
    speedKmh,
    label,
  };
}

export interface RaceRiderSnapshot {
  id: string;
  z: number; // smaller z = further ahead along -Z
  lateralOffset: number;
  speedMps: number;
  isSprinting: boolean;
  ragdollTimer: number; // >0 means crashed & ragdolling on ground
}

export interface RiderDraftResult {
  active: boolean;
  leaderId: string | null;
  dragReduction: number; // 0.03 when drafting, 0 otherwise
  windSheltered: boolean;
}

/**
 * Checks if a rider is drafting directly behind another racer (bot or player).
 * Draft grants strictly -3% drag (0.03) and shields the trailing rider from headwind stamina drain.
 */
export function computeRaceRiderDraft(
  riderId: string,
  riderZ: number,
  riderLatX: number,
  riderSpeedMps: number,
  allRiders: ReadonlyArray<RaceRiderSnapshot>
): RiderDraftResult {
  if (riderSpeedMps < 3.0) {
    return { active: false, leaderId: null, dragReduction: 0, windSheltered: false };
  }

  let bestLeaderId: string | null = null;
  let bestScore = 0;

  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === riderId || other.ragdollTimer > 0) continue;

    // Leader must be ahead along -Z (other.z < riderZ)
    const distBehind = riderZ - other.z;
    if (distBehind < 0.45 || distBehind > 6.5) continue;

    const dx = Math.abs(riderLatX - other.lateralOffset);
    if (dx > 1.15) continue;

    const score = (1 - distBehind / 6.5) * (1 - dx / 1.15);
    if (score > bestScore) {
      bestScore = score;
      bestLeaderId = other.id;
    }
  }

  if (bestLeaderId !== null && bestScore > 0.05) {
    return {
      active: true,
      leaderId: bestLeaderId,
      dragReduction: CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION,
      windSheltered: true,
    };
  }

  return { active: false, leaderId: null, dragReduction: 0, windSheltered: false };
}

/**
 * True iff rider is leading every active rival by >= minLeadMeters (alone in front).
 */
export function isRiderAloneInFront(
  riderId: string,
  riderZ: number,
  allRiders: ReadonlyArray<RaceRiderSnapshot>,
  minLeadMeters = 2.5
): boolean {
  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === riderId || other.ragdollTimer > 0) continue;
    // If any rival is ahead or within minLeadMeters behind, rider is not alone in front
    if (other.z <= riderZ + minLeadMeters) {
      return false;
    }
  }
  return true;
}

export interface AeroModeResult {
  eligible: boolean;
  active: boolean;
  dragReduction: number;
}

export function evaluateAeroMode(params: {
  requested: boolean;
  aloneInFront: boolean;
  speedMps: number;
  ragdollTimer: number;
  isBraking: boolean;
}): AeroModeResult {
  const eligible =
    params.aloneInFront && params.speedMps > 4.0 && params.ragdollTimer <= 0 && !params.isBraking;
  const active = eligible && params.requested;
  return {
    eligible,
    active,
    dragReduction: active ? CRITERIUM_AERO_DRAG_REDUCTION : 0,
  };
}

export interface RaceStaminaState {
  stamina: number; // 0..100
  inCooldown: boolean;
  final300mBoosted: boolean;
}

export interface StepRaceStaminaParams {
  state: RaceStaminaState;
  sprintRequested: boolean;
  windExposed: boolean;
  windIntensity01: number;
  remainingMeters: number;
  cooldownSec: number; // 13s on MTB climb gears .. 20s normal
  speedMps: number;
  dt: number;
  windDrainScale?: number; // 1.0 baseline, lower with Wind Resistance skill
}

export interface StepRaceStaminaResult {
  state: RaceStaminaState;
  isSprintingActive: boolean;
  activeSprintCapacitySec: number;
  windDraining: boolean;
  finalBoostActive: boolean;
  remainingRecoverySec: number;
}

/**
 * Race Stamina Rules:
 * - Normal race sprint stamina lasts 10 seconds.
 * - Entering final 300m triggers a 30s stamina boost (30s sprint capacity + immediate reserve surge).
 * - Being upfront punching into wind aggressively drains stamina even without sprinting.
 */
export function stepRaceStamina(params: StepRaceStaminaParams): StepRaceStaminaResult {
  const {
    state,
    sprintRequested,
    windExposed,
    windIntensity01,
    remainingMeters,
    cooldownSec,
    speedMps,
    dt,
    windDrainScale = 1,
  } = params;

  const finalBoostActive = remainingMeters <= CRITERIUM_FINAL_BOOST_DISTANCE;
  const activeSprintCapacitySec = finalBoostActive
    ? CRITERIUM_FINAL_BOOST_SPRINT_SEC
    : CRITERIUM_BASE_SPRINT_SEC;

  let stamina = Math.max(0, Math.min(100, state.stamina));
  let inCooldown = state.inCooldown;
  let final300mBoosted = state.final300mBoosted;

  // Entering final 300m boosts stamina reserve and clears fatigue cooldown
  if (finalBoostActive && !final300mBoosted) {
    final300mBoosted = true;
    inCooldown = false;
    stamina = Math.min(100, Math.max(stamina, 65) + 35);
  }

  let isSprintingActive = false;
  const windActive = windExposed && windIntensity01 > 0.08 && speedMps > 2.5;
  const windDrainRate = windActive ? windIntensity01 * 7.6 * Math.max(0.35, windDrainScale) : 0; // Heavy gust eats ~7.6%/s even without sprinting

  if (sprintRequested && !inCooldown && stamina > 0) {
    isSprintingActive = true;
    const sprintDrain = 100 / activeSprintCapacitySec;
    stamina -= (sprintDrain + windDrainRate * 0.65) * dt;
    if (stamina <= 0) {
      stamina = 0;
      inCooldown = true;
      isSprintingActive = false;
    }
  } else if (windActive && !inCooldown) {
    // Punching through the wind aggressively eats through stamina without sprinting
    stamina -= windDrainRate * dt;
    if (stamina <= 0) {
      stamina = 0;
      inCooldown = true;
    }
  } else {
    // Recover when sheltered or in cooldown
    const recoverRate = 100 / Math.max(1, cooldownSec);
    stamina += recoverRate * dt;
    if (stamina >= 100) {
      stamina = 100;
      inCooldown = false;
    }
  }

  const remainingRecoverySec = inCooldown ? ((100 - stamina) / 100) * cooldownSec : 0;

  return {
    state: {
      stamina,
      inCooldown,
      final300mBoosted,
    },
    isSprintingActive,
    activeSprintCapacitySec,
    windDraining: windActive && !inCooldown,
    finalBoostActive,
    remainingRecoverySec,
  };
}

export interface CollidableRaceRider {
  id: string;
  z: number;
  lateralOffset: number;
  speedMps: number;
  ragdollTimer: number;
  bumpConsistency: number; // ramps up when bumping in a tight pack, decays cleanly
  bumpingCount: number;
  clashCooldown: number;
  clashCrashProb?: number; // Strength skill lowers crash probability from 25% down to 5%
}

export interface SoftCollisionResult {
  clashTriggered: boolean;
  clashRiderIds: string[];
  crashedRiderIds: string[];
}

/**
 * Resolves soft progressive lateral & longitudinal nudges between riders (no hard teleports),
 * tracks pack bumping consistency, and triggers a Peloton 'Clash' when >= 5 riders keep
 * bumping consistently -> each involved rider has a 25% chance of ragdolling for 8 seconds.
 */
export function stepRacePackCollisionsAndClash(
  riders: CollidableRaceRider[],
  roadHalfWAtZ: (z: number) => number,
  dt: number,
  rng: () => number = Math.random
): SoftCollisionResult {
  const n = riders.length;
  for (let i = 0; i < n; i++) {
    riders[i].bumpingCount = 0;
    if (riders[i].clashCooldown > 0) {
      riders[i].clashCooldown = Math.max(0, riders[i].clashCooldown - dt);
    }
  }

  const adj: number[][] = Array.from({ length: n }, () => []);

  for (let i = 0; i < n; i++) {
    const a = riders[i];
    if (a.ragdollTimer > 0) continue;
    for (let j = i + 1; j < n; j++) {
      const b = riders[j];
      if (b.ragdollTimer > 0) continue;

      const dz = a.z - b.z;
      const dx = a.lateralOffset - b.lateralOffset;
      const absDz = Math.abs(dz);
      const absDx = Math.abs(dx);

      if (absDz < 1.85 && absDx < 0.96) {
        // Soft progressive separation force (stronger laterally so riders rub shoulders gently)
        const latPen = 0.96 - absDx;
        const longPen = 1.85 - absDz;
        const latSign = dx === 0 ? (i % 2 === 0 ? -1 : 1) : Math.sign(dx);
        const softLatPush = Math.min(1.6, latPen * 5.2) * dt;
        a.lateralOffset += latSign * softLatPush;
        b.lateralOffset -= latSign * softLatPush;

        // Slight progressive longitudinal shoulder rub if nose-to-wheel
        if (absDx < 0.55 && longPen > 0.15) {
          const zSign = dz >= 0 ? 1 : -1; // >0 means a is behind b
          const softZPush = Math.min(0.9, longPen * 2.4) * dt;
          a.z += zSign * softZPush;
          b.z -= zSign * softZPush;
          if (zSign > 0 && a.speedMps > b.speedMps) {
            a.speedMps -= Math.min(1.5 * dt, (a.speedMps - b.speedMps) * 0.25);
          } else if (zSign < 0 && b.speedMps > a.speedMps) {
            b.speedMps -= Math.min(1.5 * dt, (b.speedMps - a.speedMps) * 0.25);
          }
        }

        a.bumpingCount += 1;
        b.bumpingCount += 1;
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  // Clamp riders softly inside road edges & update consistent-bump accumulators
  for (let i = 0; i < n; i++) {
    const r = riders[i];
    const hw = Math.max(2.0, roadHalfWAtZ(r.z) - 0.65);
    if (r.lateralOffset < -hw) r.lateralOffset = -hw;
    else if (r.lateralOffset > hw) r.lateralOffset = hw;

    if (r.bumpingCount > 0 && r.ragdollTimer <= 0) {
      r.bumpConsistency += dt * (1 + r.bumpingCount * 0.35);
    } else {
      r.bumpConsistency = Math.max(0, r.bumpConsistency - dt * 1.4);
    }
  }

  // Detect connected bumping cluster of >= 5 riders keeping consistent contact
  const visited = new Uint8Array(n);
  const clashRiderIds: string[] = [];
  const crashedRiderIds: string[] = [];
  let clashTriggered = false;

  for (let i = 0; i < n; i++) {
    if (visited[i] || adj[i].length === 0) continue;
    const queue = [i];
    const cluster: number[] = [];
    visited[i] = 1;
    while (queue.length > 0) {
      const curr = queue.pop()!;
      cluster.push(curr);
      for (const nb of adj[curr]) {
        if (!visited[nb]) {
          visited[nb] = 1;
          queue.push(nb);
        }
      }
    }

    if (cluster.length >= CRITERIUM_CLASH_MIN_RIDERS) {
      let consistentCount = 0;
      let anyReady = false;
      for (const idx of cluster) {
        if (riders[idx].bumpConsistency >= 0.85) consistentCount += 1;
        if (riders[idx].clashCooldown <= 0) anyReady = true;
      }

      if (consistentCount >= CRITERIUM_CLASH_MIN_RIDERS && anyReady) {
        clashTriggered = true;
        for (const idx of cluster) {
          const member = riders[idx];
          clashRiderIds.push(member.id);
          member.bumpConsistency = 0;
          member.clashCooldown = 4.5;
          const crashProb = member.clashCrashProb ?? CRITERIUM_CLASH_CRASH_PROB;
          if (rng() < crashProb) {
            member.ragdollTimer = CRITERIUM_RAGDOLL_PENALTY_SEC;
            member.speedMps = 0;
            crashedRiderIds.push(member.id);
          }
        }
      }
    }
  }

  return {
    clashTriggered,
    clashRiderIds,
    crashedRiderIds,
  };
}

/**
 * Sprint blocking check: returns lateral steer target (-1..1) if a sprinting rider is
 * attempting to overtake closely from behind and the ahead rider can swerve in front to block.
 */
export function computeSprintBlockSteer(
  blockerZ: number,
  blockerLatX: number,
  chasers: ReadonlyArray<RaceRiderSnapshot>
): { isBlocking: boolean; steerInput: number; targetX: number } {
  let closestChaser: RaceRiderSnapshot | null = null;
  let closestGap = Infinity;

  for (let i = 0; i < chasers.length; i++) {
    const c = chasers[i];
    if (!c.isSprinting || c.ragdollTimer > 0) continue;
    const gapZ = c.z - blockerZ; // positive = chaser is behind blocker
    if (gapZ > 0.6 && gapZ < 11.5) {
      const dx = Math.abs(c.lateralOffset - blockerLatX);
      if (dx < 3.2 && gapZ < closestGap) {
        closestGap = gapZ;
        closestChaser = c;
      }
    }
  }

  if (!closestChaser) {
    return { isBlocking: false, steerInput: 0, targetX: blockerLatX };
  }

  const diffX = closestChaser.lateralOffset - blockerLatX;
  const steerInput = Math.abs(diffX) < 0.14 ? 0 : Math.max(-1, Math.min(1, diffX * 1.4));
  return {
    isBlocking: true,
    steerInput,
    targetX: closestChaser.lateralOffset,
  };
}

/**
 * Checks whether a trailing sprinting rider is currently being blocked by someone ahead in their line.
 */
export function isSprintingRiderBlocked(
  riderId: string,
  riderZ: number,
  riderLatX: number,
  isSprinting: boolean,
  allRiders: ReadonlyArray<RaceRiderSnapshot>
): boolean {
  if (!isSprinting) return false;
  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === riderId || other.ragdollTimer > 0) continue;
    const gap = riderZ - other.z; // >0 means other is ahead
    if (gap > 0.65 && gap < 5.0 && Math.abs(other.lateralOffset - riderLatX) < 0.92) {
      return true;
    }
  }
  return false;
}

export interface EscortMotoTarget {
  index: number;
  role: 'front' | 'back' | 'breakaway';
  targetZ: number;
  targetLaneX: number;
}

/**
 * Computes positions for the 6 race motorcycles:
 * - During the 20s pre-race countdown, all 6 start beside the riders on the flanks
 *   and slowly move into 3-front + 3-back protective box formation.
 * - During the race, 3 stay ahead and 3 stay behind the peloton to shield from oncoming traffic,
 *   unless a breakaway pulls >= 14m ahead, in which case motorcycle #0 catches up to escort/film them!
 */
export function computeEscortMotorcycleTargets(params: {
  countdownRemainingSec: number;
  riderZs: ReadonlyArray<number>;
  roadHalfWAtZ: (z: number) => number;
}): EscortMotoTarget[] {
  const { countdownRemainingSec, riderZs, roadHalfWAtZ } = params;

  let minZ = 0;
  let maxZ = 0;
  const sorted = [...riderZs].sort((a, b) => a - b); // ascending: index 0 is furthest ahead (-Z)
  if (sorted.length > 0) {
    minZ = sorted[0];
    maxZ = sorted[sorted.length - 1];
  }

  // Median / peloton anchor excluding solo breakaway leader
  const pelotonFrontZ = sorted.length > 2 ? sorted[1] : minZ;
  const pelotonBackZ = maxZ;
  const breakawayGap = pelotonFrontZ - minZ;
  const hasBreakaway =
    countdownRemainingSec <= 0 && breakawayGap >= CRITERIUM_BREAKAWAY_GAP_M;

  // Smoothly interpolate from beside-riders (progress=0) to protective box (progress=1) during 20s timer
  const progress =
    countdownRemainingSec <= 0
      ? 1
      : Math.max(
          0,
          Math.min(1, 1 - countdownRemainingSec / CRITERIUM_PRE_RACE_COUNTDOWN_SEC)
        );
  const smooth = progress * progress * (3 - 2 * progress);

  const halfWStart = roadHalfWAtZ(minZ);
  // Start beside the riders on left/right edges of the 6-lane highway
  const besideSlots: Array<{ z: number; x: number }> = [
    { z: -2.0, x: -(halfWStart - 1.5) },
    { z: -5.5, x: halfWStart - 1.5 },
    { z: -9.0, x: -(halfWStart - 1.9) },
    { z: 1.5, x: halfWStart - 1.8 },
    { z: -0.5, x: -(halfWStart - 2.3) },
    { z: 3.5, x: halfWStart - 2.3 },
  ];

  // Formation slots (3 in front, 3 behind)
  const frontHw = roadHalfWAtZ(pelotonFrontZ - 14);
  const backHw = roadHalfWAtZ(pelotonBackZ + 10);
  const formFrontZ = [-15.5, -13.0, -14.2];
  const formFrontX = [
    -Math.min(4.2, frontHw * 0.42),
    Math.min(4.8, frontHw * 0.56),
    0.4,
  ];
  const formBackZ = [9.5, 11.5, 10.5];
  const formBackX = [
    -Math.min(3.8, backHw * 0.36),
    Math.min(4.8, backHw * 0.55),
    0.6,
  ];

  const targets: EscortMotoTarget[] = [];

  for (let i = 0; i < CRITERIUM_ESCORT_MOTO_COUNT; i++) {
    if (i < 3) {
      // Breakaway camera motorcycle (#0) catches up to the breakaway leader!
      if (i === 0 && hasBreakaway) {
        const breakHw = roadHalfWAtZ(minZ - 6.0);
        targets.push({
          index: 0,
          role: 'breakaway',
          targetZ: minZ - 6.5,
          targetLaneX: -Math.min(2.6, breakHw * 0.25),
        });
        continue;
      }
      const goalZ = pelotonFrontZ + formFrontZ[i];
      const goalX = formFrontX[i];
      targets.push({
        index: i,
        role: 'front',
        targetZ: besideSlots[i].z * (1 - smooth) + goalZ * smooth,
        targetLaneX: besideSlots[i].x * (1 - smooth) + goalX * smooth,
      });
    } else {
      const bi = i - 3;
      const goalZ = pelotonBackZ + formBackZ[bi];
      const goalX = formBackX[bi];
      targets.push({
        index: i,
        role: 'back',
        targetZ: besideSlots[i].z * (1 - smooth) + goalZ * smooth,
        targetLaneX: besideSlots[i].x * (1 - smooth) + goalX * smooth,
      });
    }
  }

  return targets;
}
