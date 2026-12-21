import { MapId, SkidType } from './types';
import { shortestAngleLerp } from './montageMath';

export const MIN_GAMEPLAY_CLIP_SEC = 1;
export const MAX_GAMEPLAY_CLIP_SEC = 30;
export const DEFAULT_GAMEPLAY_CLIP_SEC = 15;
export const GAMEPLAY_CLIP_PRESETS = [5, 10, 15, 30] as const;

export interface WorldReplayCarSnapshot {
  z: number;
  laneOffsetX: number;
  speedMps: number;
  wheelAngle: number;
}

export interface WorldReplayAlleycatVehicleSnapshot {
  laneIdx: number;
  x: number;
  z: number;
  speedMps: number;
  wheelAngle: number;
}

export interface WorldReplayPhVehicleSnapshot {
  z: number;
  speedMps: number;
  wheelAngle: number;
}

export interface WorldReplayNpcSnapshot {
  z: number;
  speedMps: number;
  wheelAngle: number;
  crankAngle: number;
}

export interface WorldReplayRaceBotSnapshot {
  z: number;
  lateralOffset: number;
  speedMps: number;
  wheelAngle: number;
  crankAngle: number;
  steerAngle: number;
  leanAngle: number;
  bikeRockAngle: number;
  cogIndex: number;
  sprintIntensity: number;
  aeroIntensity: number;
  tuckIntensity: number;
  ragdollActive: boolean;
  ragdollSeed: number;
}

export interface WorldReplayEscortMotoSnapshot {
  z: number;
  laneOffsetX: number;
  speedMps: number;
  wheelAngle: number;
}

export interface WorldReplayDragSnapshot {
  opponentDistMeters: number;
  opponentSpeedMps: number;
  opponentCrankAngle: number;
  opponentSprintAmount: number;
  holderReleaseProgress: number;
}

export interface WorldReplaySnapshot {
  cars?: WorldReplayCarSnapshot[];
  alleycatVehicles?: WorldReplayAlleycatVehicleSnapshot[];
  phVehicles?: WorldReplayPhVehicleSnapshot[];
  npcCyclists?: WorldReplayNpcSnapshot[];
  raceBots?: WorldReplayRaceBotSnapshot[];
  escortMotos?: WorldReplayEscortMotoSnapshot[];
  drag?: WorldReplayDragSnapshot;
}

export interface GameplayReplayFrame {
  timeSec: number;
  elapsedSec: number;
  playerZ: number;
  lateralOffset: number;
  roamX: number;
  roamY: number;
  roamZ: number;
  roamGradePercent: number;
  bikeHeading: number;
  speedMps: number;
  steerAngle: number;
  leanAngle: number;
  bikeRockAngle: number;
  skidTailYaw: number;
  frontCounterSteer: number;
  frontWheelSpinAngle: number;
  rearWheelSpinAngle: number;
  crankAngle: number;
  engagedCogIndex: number;
  shifterCogIndex: number;
  airClearanceM: number;
  landingCompressionM: number;
  airPitchRad: number;
  isGrounded: boolean;
  wheeliePitchRad: number;
  wheelieEasedIntensity: number;
  stopAmount: number;
  stopTiltAngle: number;
  reverseWalkAmount: number;
  reversePhase: number;
  tuckIntensity: number;
  sprintIntensity: number;
  skidIntensity: number;
  skidType: SkidType;
  brakeIntensity: number;
  raceAeroIntensity: number;
  windIntensity01: number;
  windDuck01: number;
  windGustAmount: number;
  ragdollActive: boolean;
  ragdollSeed: number;
  worldSnapshot: WorldReplaySnapshot | null;
}

export interface GameplayReplayClip {
  id: string;
  mapId: MapId;
  bikeCategory: 'fixie' | 'mtb';
  durationSec: number;
  maxDurationSec: number;
  recordedAt: number;
  frames: GameplayReplayFrame[];
}

export function clampGameplayClipDuration(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_GAMEPLAY_CLIP_SEC;
  return Math.max(MIN_GAMEPLAY_CLIP_SEC, Math.min(MAX_GAMEPLAY_CLIP_SEC, Math.round(sec)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Avoid interpolating across the map when a traffic vehicle recycles from behind to ahead. */
function lerpJumpGuarded(a: number, b: number, t: number, maxDelta = 30): number {
  if (Math.abs(b - a) > maxDelta) {
    return t < 0.5 ? a : b;
  }
  return a + (b - a) * t;
}

function interpolateWorldSnapshot(
  a: WorldReplaySnapshot | null,
  b: WorldReplaySnapshot | null,
  t: number
): WorldReplaySnapshot | null {
  if (!a && !b) return null;
  if (!a) return b;
  if (!b) return a;
  const pickA = t < 0.5;
  const out: WorldReplaySnapshot = {};

  if (a.cars && b.cars && a.cars.length === b.cars.length) {
    out.cars = a.cars.map((ca, i) => {
      const cb = b.cars![i];
      const jumped = Math.abs(cb.z - ca.z) > 35;
      return {
        z: lerpJumpGuarded(ca.z, cb.z, t, 35),
        laneOffsetX: jumped ? (pickA ? ca.laneOffsetX : cb.laneOffsetX) : lerp(ca.laneOffsetX, cb.laneOffsetX, t),
        speedMps: lerp(ca.speedMps, cb.speedMps, t),
        wheelAngle: lerp(ca.wheelAngle, cb.wheelAngle, t),
      };
    });
  } else if (a.cars || b.cars) {
    out.cars = pickA ? a.cars : b.cars;
  }

  if (a.alleycatVehicles && b.alleycatVehicles && a.alleycatVehicles.length === b.alleycatVehicles.length) {
    out.alleycatVehicles = a.alleycatVehicles.map((va, i) => {
      const vb = b.alleycatVehicles![i];
      return {
        laneIdx: pickA ? va.laneIdx : vb.laneIdx,
        x: lerpJumpGuarded(va.x, vb.x, t, 8),
        z: lerpJumpGuarded(va.z, vb.z, t, 35),
        speedMps: lerp(va.speedMps, vb.speedMps, t),
        wheelAngle: lerp(va.wheelAngle, vb.wheelAngle, t),
      };
    });
  } else if (a.alleycatVehicles || b.alleycatVehicles) {
    out.alleycatVehicles = pickA ? a.alleycatVehicles : b.alleycatVehicles;
  }

  if (a.phVehicles && b.phVehicles && a.phVehicles.length === b.phVehicles.length) {
    out.phVehicles = a.phVehicles.map((va, i) => {
      const vb = b.phVehicles![i];
      return {
        z: lerpJumpGuarded(va.z, vb.z, t, 35),
        speedMps: lerp(va.speedMps, vb.speedMps, t),
        wheelAngle: lerp(va.wheelAngle, vb.wheelAngle, t),
      };
    });
  } else if (a.phVehicles || b.phVehicles) {
    out.phVehicles = pickA ? a.phVehicles : b.phVehicles;
  }

  if (a.npcCyclists && b.npcCyclists && a.npcCyclists.length === b.npcCyclists.length) {
    out.npcCyclists = a.npcCyclists.map((na, i) => {
      const nb = b.npcCyclists![i];
      return {
        z: lerpJumpGuarded(na.z, nb.z, t, 35),
        speedMps: lerp(na.speedMps, nb.speedMps, t),
        wheelAngle: lerp(na.wheelAngle, nb.wheelAngle, t),
        crankAngle: lerp(na.crankAngle, nb.crankAngle, t),
      };
    });
  } else if (a.npcCyclists || b.npcCyclists) {
    out.npcCyclists = pickA ? a.npcCyclists : b.npcCyclists;
  }

  if (a.raceBots && b.raceBots && a.raceBots.length === b.raceBots.length) {
    out.raceBots = a.raceBots.map((ba, i) => {
      const bb = b.raceBots![i];
      return {
        z: lerp(ba.z, bb.z, t),
        lateralOffset: lerp(ba.lateralOffset, bb.lateralOffset, t),
        speedMps: lerp(ba.speedMps, bb.speedMps, t),
        wheelAngle: lerp(ba.wheelAngle, bb.wheelAngle, t),
        crankAngle: lerp(ba.crankAngle, bb.crankAngle, t),
        steerAngle: lerp(ba.steerAngle, bb.steerAngle, t),
        leanAngle: lerp(ba.leanAngle, bb.leanAngle, t),
        bikeRockAngle: lerp(ba.bikeRockAngle, bb.bikeRockAngle, t),
        cogIndex: pickA ? ba.cogIndex : bb.cogIndex,
        sprintIntensity: lerp(ba.sprintIntensity, bb.sprintIntensity, t),
        aeroIntensity: lerp(ba.aeroIntensity, bb.aeroIntensity, t),
        tuckIntensity: lerp(ba.tuckIntensity, bb.tuckIntensity, t),
        ragdollActive: pickA ? ba.ragdollActive : bb.ragdollActive,
        ragdollSeed: pickA ? ba.ragdollSeed : bb.ragdollSeed,
      };
    });
  } else if (a.raceBots || b.raceBots) {
    out.raceBots = pickA ? a.raceBots : b.raceBots;
  }

  if (a.escortMotos && b.escortMotos && a.escortMotos.length === b.escortMotos.length) {
    out.escortMotos = a.escortMotos.map((ma, i) => {
      const mb = b.escortMotos![i];
      return {
        z: lerp(ma.z, mb.z, t),
        laneOffsetX: lerp(ma.laneOffsetX, mb.laneOffsetX, t),
        speedMps: lerp(ma.speedMps, mb.speedMps, t),
        wheelAngle: lerp(ma.wheelAngle, mb.wheelAngle, t),
      };
    });
  } else if (a.escortMotos || b.escortMotos) {
    out.escortMotos = pickA ? a.escortMotos : b.escortMotos;
  }

  if (a.drag && b.drag) {
    out.drag = {
      opponentDistMeters: lerp(a.drag.opponentDistMeters, b.drag.opponentDistMeters, t),
      opponentSpeedMps: lerp(a.drag.opponentSpeedMps, b.drag.opponentSpeedMps, t),
      opponentCrankAngle: lerp(a.drag.opponentCrankAngle, b.drag.opponentCrankAngle, t),
      opponentSprintAmount: lerp(a.drag.opponentSprintAmount, b.drag.opponentSprintAmount, t),
      holderReleaseProgress: lerp(a.drag.holderReleaseProgress, b.drag.holderReleaseProgress, t),
    };
  } else if (a.drag || b.drag) {
    out.drag = pickA ? a.drag : b.drag;
  }

  return out;
}

export function sampleReplayFrameAtTime(
  clip: GameplayReplayClip | null | undefined,
  timeSecRaw: number
): GameplayReplayFrame | null {
  if (!clip || clip.frames.length === 0) return null;
  const frames = clip.frames;
  if (frames.length === 1) {
    return frames[0];
  }

  const maxT = Math.max(frames[frames.length - 1].timeSec, clip.durationSec, 0);
  const clampedTime = Math.max(0, Math.min(maxT, Number.isFinite(timeSecRaw) ? timeSecRaw : 0));

  if (clampedTime <= frames[0].timeSec) {
    return frames[0];
  }
  const last = frames[frames.length - 1];
  if (clampedTime >= last.timeSec) {
    return last;
  }

  // Binary search for largest index lo where frames[lo].timeSec <= clampedTime
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timeSec <= clampedTime) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = b.timeSec - a.timeSec;
  const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (clampedTime - a.timeSec) / span)) : 0;
  const pickA = alpha < 0.5;

  return {
    timeSec: clampedTime,
    elapsedSec: lerp(a.elapsedSec, b.elapsedSec, alpha),
    playerZ: lerp(a.playerZ, b.playerZ, alpha),
    lateralOffset: lerp(a.lateralOffset, b.lateralOffset, alpha),
    roamX: lerp(a.roamX, b.roamX, alpha),
    roamY: lerp(a.roamY, b.roamY, alpha),
    roamZ: lerp(a.roamZ, b.roamZ, alpha),
    roamGradePercent: lerp(a.roamGradePercent, b.roamGradePercent, alpha),
    bikeHeading: shortestAngleLerp(a.bikeHeading, b.bikeHeading, alpha),
    speedMps: lerp(a.speedMps, b.speedMps, alpha),
    steerAngle: lerp(a.steerAngle, b.steerAngle, alpha),
    leanAngle: lerp(a.leanAngle, b.leanAngle, alpha),
    bikeRockAngle: lerp(a.bikeRockAngle, b.bikeRockAngle, alpha),
    skidTailYaw: shortestAngleLerp(a.skidTailYaw, b.skidTailYaw, alpha),
    frontCounterSteer: lerp(a.frontCounterSteer, b.frontCounterSteer, alpha),
    frontWheelSpinAngle: lerp(a.frontWheelSpinAngle, b.frontWheelSpinAngle, alpha),
    rearWheelSpinAngle: lerp(a.rearWheelSpinAngle, b.rearWheelSpinAngle, alpha),
    crankAngle: lerp(a.crankAngle, b.crankAngle, alpha),
    engagedCogIndex: pickA ? a.engagedCogIndex : b.engagedCogIndex,
    shifterCogIndex: pickA ? a.shifterCogIndex : b.shifterCogIndex,
    airClearanceM: lerp(a.airClearanceM, b.airClearanceM, alpha),
    landingCompressionM: lerp(a.landingCompressionM, b.landingCompressionM, alpha),
    airPitchRad: lerp(a.airPitchRad, b.airPitchRad, alpha),
    isGrounded: a.isGrounded && b.isGrounded,
    wheeliePitchRad: lerp(a.wheeliePitchRad, b.wheeliePitchRad, alpha),
    wheelieEasedIntensity: lerp(a.wheelieEasedIntensity, b.wheelieEasedIntensity, alpha),
    stopAmount: lerp(a.stopAmount, b.stopAmount, alpha),
    stopTiltAngle: lerp(a.stopTiltAngle, b.stopTiltAngle, alpha),
    reverseWalkAmount: lerp(a.reverseWalkAmount, b.reverseWalkAmount, alpha),
    reversePhase: lerp(a.reversePhase, b.reversePhase, alpha),
    tuckIntensity: lerp(a.tuckIntensity, b.tuckIntensity, alpha),
    sprintIntensity: lerp(a.sprintIntensity, b.sprintIntensity, alpha),
    skidIntensity: lerp(a.skidIntensity, b.skidIntensity, alpha),
    skidType: pickA ? a.skidType : b.skidType,
    brakeIntensity: lerp(a.brakeIntensity, b.brakeIntensity, alpha),
    raceAeroIntensity: lerp(a.raceAeroIntensity, b.raceAeroIntensity, alpha),
    windIntensity01: lerp(a.windIntensity01, b.windIntensity01, alpha),
    windDuck01: lerp(a.windDuck01, b.windDuck01, alpha),
    windGustAmount: lerp(a.windGustAmount, b.windGustAmount, alpha),
    ragdollActive: pickA ? a.ragdollActive : b.ragdollActive,
    ragdollSeed: pickA ? a.ragdollSeed : b.ragdollSeed,
    worldSnapshot: interpolateWorldSnapshot(a.worldSnapshot, b.worldSnapshot, alpha),
  };
}

export function computeReplayPlaybackStep(params: {
  currentTimeSec: number;
  durationSec: number;
  loop: boolean;
  dt: number;
}): { nextTimeSec: number; reachedEnd: boolean } {
  const dur = Math.max(0.05, Number.isFinite(params.durationSec) ? params.durationSec : 0.05);
  const dt = Math.max(0, Number.isFinite(params.dt) ? params.dt : 0);
  const candidate = Math.max(0, params.currentTimeSec) + dt;
  if (candidate >= dur) {
    if (params.loop) {
      return { nextTimeSec: candidate % dur, reachedEnd: false };
    }
    return { nextTimeSec: dur, reachedEnd: true };
  }
  return { nextTimeSec: candidate, reachedEnd: false };
}

export function stepIndependentReplayFrame(params: {
  replayActive: boolean;
  replayPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  loop: boolean;
  dt: number;
}): { nextTimeSec: number; nextPlaying: boolean; didAdvance: boolean } {
  if (!params.replayActive || !params.replayPlaying) {
    return {
      nextTimeSec: params.currentTimeSec,
      nextPlaying: params.replayPlaying,
      didAdvance: false,
    };
  }
  const step = computeReplayPlaybackStep({
    currentTimeSec: params.currentTimeSec,
    durationSec: params.durationSec,
    loop: params.loop,
    dt: params.dt,
  });
  return {
    nextTimeSec: step.nextTimeSec,
    nextPlaying: step.reachedEnd ? false : true,
    didAdvance: true,
  };
}

export const MIN_REPLAY_TRIM_SPAN_SEC = 0.25;

export function normalizeReplayTrimRange(
  clipDurationSec: number,
  startSecRaw: number,
  endSecRaw: number,
  anchor: 'start' | 'end' = 'start'
): { trimStartSec: number; trimEndSec: number } {
  const dur = Math.max(0, Number.isFinite(clipDurationSec) ? clipDurationSec : 0);
  if (dur <= 0) {
    return { trimStartSec: 0, trimEndSec: 0 };
  }
  const minSpan = Math.min(dur, MIN_REPLAY_TRIM_SPAN_SEC);
  let start = Number.isFinite(startSecRaw) ? Math.max(0, Math.min(dur, startSecRaw)) : 0;
  let end = Number.isFinite(endSecRaw) ? Math.max(0, Math.min(dur, endSecRaw)) : dur;

  if (end < start + minSpan) {
    if (anchor === 'end') {
      if (end - minSpan >= 0) {
        start = end - minSpan;
      } else {
        start = 0;
        end = minSpan;
      }
    } else if (start + minSpan <= dur) {
      end = start + minSpan;
    } else {
      end = dur;
      start = Math.max(0, dur - minSpan);
    }
  }

  const trimStartSec = Number(start.toFixed(2));
  const trimEndSec = Math.max(trimStartSec, Math.min(dur, Number(end.toFixed(2))));
  return { trimStartSec, trimEndSec };
}

export function mapMontageTimeToReplayTime(params: {
  montageTimeSec: number;
  montageTotalDurationSec: number;
  clipDurationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
}): number {
  const { trimStartSec, trimEndSec } = normalizeReplayTrimRange(
    params.clipDurationSec,
    params.trimStartSec ?? 0,
    params.trimEndSec ?? params.clipDurationSec
  );
  const total = Math.max(
    0.01,
    Number.isFinite(params.montageTotalDurationSec) ? params.montageTotalDurationSec : 0.01
  );
  const t = Number.isFinite(params.montageTimeSec)
    ? Math.max(0, Math.min(total, params.montageTimeSec))
    : 0;
  const progress01 = t / total;
  return trimStartSec + (trimEndSec - trimStartSec) * progress01;
}

export function resolveRoadChunkWindowAnchorZ(
  playerZ: number,
  focusZ?: number,
  maxFocusOffsetMeters = 95
): number {
  if (!Number.isFinite(focusZ) || focusZ === undefined) {
    return playerZ;
  }
  const clampedFocusZ = Math.max(
    playerZ - maxFocusOffsetMeters,
    Math.min(playerZ + maxFocusOffsetMeters, focusZ)
  );
  return (playerZ + clampedFocusZ) * 0.5;
}

export interface RoadChunkWindowUpdate {
  index: number;
  startZ: number;
}

/**
 * Computes incremental or full-window updates for a pool of road/terrain chunks
 * spanning `chunkLength` each along -Z. Supports normal forward riding (-Z),
 * backward scrubbing/freecam (+Z), and instant teleport/rewind resyncs.
 */
export function computeRoadChunkWindowUpdates(params: {
  chunkStartZs: readonly number[];
  chunkLength: number;
  playerZ: number;
  focusZ?: number;
}): { anchorZ: number; updates: RoadChunkWindowUpdate[] } {
  const { chunkStartZs, chunkLength, playerZ, focusZ } = params;
  const count = chunkStartZs.length;
  const anchorZ = resolveRoadChunkWindowAnchorZ(playerZ, focusZ);
  if (count === 0 || !(chunkLength > 0)) {
    return { anchorZ, updates: [] };
  }

  let minStartZ = Infinity;
  let maxStartZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const sz = chunkStartZs[i];
    if (sz < minStartZ) minStartZ = sz;
    if (sz > maxStartZ) maxStartZ = sz;
  }

  const totalSpan = count * chunkLength;
  const behindMargin = chunkLength * 1.5;
  const aheadCutoffZ = anchorZ - (totalSpan - chunkLength * 2.2);
  const behindCutoffZ = anchorZ + behindMargin;

  // Detect out-of-window jump (e.g. entering/exiting replay or large timeline scrub)
  const needsFullResync =
    maxStartZ < anchorZ + chunkLength * 0.9 ||
    minStartZ - chunkLength > anchorZ - chunkLength * 2.5;

  if (!needsFullResync) {
    const moveForwardIndices: number[] = [];
    const moveBackwardIndices: number[] = [];
    for (let i = 0; i < count; i++) {
      const sz = chunkStartZs[i];
      if (sz - chunkLength > behindCutoffZ) {
        moveForwardIndices.push(i);
      } else if (sz < aheadCutoffZ) {
        moveBackwardIndices.push(i);
      }
    }

    const totalMoves = moveForwardIndices.length + moveBackwardIndices.length;
    if (totalMoves === 0) {
      return { anchorZ, updates: [] };
    }

    if (totalMoves < Math.max(3, Math.floor(count / 2))) {
      const updates: RoadChunkWindowUpdate[] = [];
      let nextMinStart = minStartZ;
      for (let i = 0; i < moveForwardIndices.length; i++) {
        nextMinStart -= chunkLength;
        updates.push({ index: moveForwardIndices[i], startZ: nextMinStart });
      }
      let nextMaxStart = maxStartZ;
      for (let i = 0; i < moveBackwardIndices.length; i++) {
        nextMaxStart += chunkLength;
        updates.push({ index: moveBackwardIndices[i], startZ: nextMaxStart });
      }
      return { anchorZ, updates };
    }
  }

  const topStartZ = anchorZ + chunkLength * 2;
  const updates: RoadChunkWindowUpdate[] = new Array(count);
  for (let i = 0; i < count; i++) {
    updates[i] = { index: i, startZ: topStartZ - i * chunkLength };
  }
  return { anchorZ, updates };
}

