import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewDevCustomPartSpec } from './devStudioMath';
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalAccountStore } from './accountStore';
import { BETA_MAX_ACCOUNTS } from './accountTypes';
import {
  type StorageLike,
  findSavedDeviceBackupForUsername,
  loadActiveDeviceSession,
  loadSavedDeviceAccounts,
  markDeviceSessionSignedOut,
  removeSavedDeviceAccount,
  saveActiveDeviceSession,
} from './deviceAccountStorage';
import {
  applySmoothShading,
  bytesToDataUri,
  computeSmoothVertexNormals,
  createSafeGlbLoader,
  ensureSmoothMaterials,
} from './smoothShading';
import { createTsunamiGlbAssembly } from './tsunamiGlb';
import {
  MTB_FORK_URLS,
  NANDOR_FRAME_GLB_URL,
  createMountedMtbForkModel,
  createNandorFrameGlbAssembly,
} from './mtbModels';
import {
  FIXED_CHAIN_LINK_PITCH,
  buildChainLoopGeometry,
  buildMtbChainLoopGeometry,
  computeCadenceRpm,
  computeCrankDeltaFromWheel,
  computeFixedPitchChainLayout,
  computeMtbCrankDelta,
  computeXtDerailleurPose,
  getChainringRadius,
  getCogRadius,
  getFixieFrameGeometry,
  getManilaPursuitFrameGeometry,
  getMtbFrameGeometry,
  getMtbWheelOuterRadius,
  getMtbWheelSizeOption,
  sampleChainLoop,
  sampleMtbChainLoop,
  stepMtbDerailleurShift,
} from './chainMath';
import {
  areBikeConfigsEqual,
  createDefaultCategoryBuilds,
  createDefaultSavedBuilds,
  createSavedBuild,
  deleteSavedBuild,
  describeBikeBuild,
  findMatchingSavedBuild,
  getBikeConfigRequiredItems,
  getBuildDisplayColors,
  getSavedBuildLoadability,
  normalizeBikeConfig,
  normalizeSavedBuilds,
  renameSavedBuild,
  sanitizeBikeConfigOwnership,
  suggestBuildName,
  switchBikeCategory,
  updateSavedBuild,
} from './bikeBuilds';
import {
  evaluateBikeAssetLoading,
  resolveRequiredCockpitModelIds,
} from './bikeLoading';
import {
  buildMachinedSprocketGeometry,
  buildTaperedSpiderArmGeometry,
  sampleSprocketProfilePoints,
} from './sprocketGeo';
import {
  DEFAULT_BIKE_CONFIG,
  DEFAULT_FIXIE_STOCK_CONFIG,
  DEFAULT_MTB_STOCK_CONFIG,
  DEFAULT_SETTINGS,
  STEMS,
  TSUNAMI_COLORWAYS,
  isNonPayingMap,
  isPayingMap,
} from './types';
import { SkidRibbonBuffer } from './skidMarks';
import {
  PRIMITIVE_SHAPE_OPTIONS,
  createCustomPrimitive,
  createDefaultCustomFrame,
  duplicateCustomPrimitive,
  duplicateStockFrameset,
  normalizeCustomFrames,
  normalizePrimitiveTransform,
  normalizeTubeTransform,
} from './customFrames';
import {
  duplicateCustomHandlebarDesign,
  duplicateStockHandlebar,
  normalizeCustomHandlebars,
} from './customHandlebars';
import { buildPrimitiveGeometry } from './customFramePrimitives';
import {
  beginFullscreenPopupGuard,
  clearFullscreenPopupGuard,
  getDesiredFullscreen,
  isFullscreenPopupGuardActive,
  isLandscapeViewport,
  isMobileOrTouchDevice,
  setDesiredFullscreen,
  shouldAutoEnterFullscreen,
  shouldShowPortraitRotateOverlay,
} from './fullscreen';
import {
  MAX_CUSTOM_HUB_DURATION_SEC,
  clampCustomHubDurationSec,
  clampCustomHubWindow,
  computeCustomHubDynamicParams,
  normalizeMtbHubConfig,
} from './hubSound';
import { solveTwoBoneIK } from './ik';
import {
  FIRST_PERSON_FOV_DEFAULT,
  FIRST_PERSON_FOV_MAX,
  FIRST_PERSON_FOV_MIN,
  FIRST_PERSON_PITCH_LIMIT_RAD,
  MAX_REVERSE_PUSH_SPEED_MPS,
  STOPPED_BIKE_TILT_RAD,
  SHADOW_DISTANCE_DEFAULT,
  SHADOW_DISTANCE_MAX,
  SHADOW_DISTANCE_MIN,
  applyFirstPersonLookDrag,
  clampFirstPersonFov,
  clampShadowDistance,
  clampMaxSteerAngleDeg,
  classifySkidType,
  computeSkidLeanRad,
  computeSpeedSensitiveSteeringLaw,
  computeWeightGravityMps2,
  computeWheeliePivotOffset,
  FAST_CRASH_RAGDOLL_SPEED_MPS,
  HOP_COOLDOWN_SEC,
  createInitialBikeVerticalState,
  createInitialStopAndReverseState,
  createInitialWheelieState,
  evaluateWipeoutRagdollTrigger,
  stepBicycleSteering,
  stepBikeVerticalPhysics,
  stepReversePushSpeed,
  stepSkidPhysics,
  stepSkidWheelAngles,
  stepStopAndReverseState,
  stepWheeliePhysics,
} from './rideMath';
import {
  checkNearMiss,
  checkTrafficCollision,
  createTerrainParams,
  getRoadCenterX,
  getRoadDims,
  getRoadElevationY,
  getRoadGradePercent,
  solveStandMountTransform,
  solveTwoWheelRoadContact,
} from './roadMath';
import { measureBuiltBikeTireMetrics } from './tireContact';
import { resolveCableSpineFrameCollisions } from './cableCollisionMath';
import type { BuiltTrackBike } from './bikeBuilder';
import {
  ALLEYCAT_LANE_CENTERS_X,
  ALLEYCAT_PLAYABLE_HALF_W,
  HighwayTrafficBody,
  resolveAlleycatBlockCollision,
  stepAlleycatPhysics,
  stepHighwayTrafficCollisions,
} from './alleycatMath';
import {
  SPEED_CALIBRATION_RATIO,
  computeCalibratedSpeedProfile,
  computeEnvironmentAtmosphere,
  computeWeatherPhysics,
  convertDisplayKmhToWorldMps,
  convertWorldMpsToDisplayKmh,
  isNightLightsActive,
} from './environmentMath';
import {
  PH_HIGHWAY_HALF_W,
  PH_MOUNTAIN_HALF_W,
  PHILIPPINES_LAP_LENGTH,
  computeDraftingEffect,
  getPhilippinesElevationY,
  getPhilippinesGradePercent,
  getPhilippinesRoadCenterX,
  getPhilippinesRoadHalfWidth,
  getPhilippinesTerrainY,
  getPhilippinesZoneName,
  isOccludedByTerrainCrest,
} from './philippinesMath';
import {
  CRITERIUM_AERO_DRAG_REDUCTION,
  CRITERIUM_PRE_RACE_COUNTDOWN_SEC,
  CRITERIUM_RAGDOLL_PENALTY_SEC,
  CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION,
  computeEscortMotorcycleTargets,
  computeRaceRiderDraft,
  computeSprintBlockSteer,
  evaluateAeroMode,
  isRiderAloneInFront,
  isSprintingRiderBlocked,
  stepRacePackCollisionsAndClash,
  stepRaceStamina,
  stepRaceWind,
  createInitialRaceWind,
} from './criteriumRaceMath';
import {
  COOLDOWN_MTB_CLIMB_SEC,
  COOLDOWN_NORMAL_SEC,
  SPRINT_DURATION_MIN_SEC,
  getMtbGearPerformance,
  isInfiniteStaminaActive,
  stepStamina,
} from './staminaMath';
import {
  LODManager,
  computeLodTier,
  createInitialAdaptiveLodState,
  getLodThresholdsForQuality,
  resolveVehicleLodThresholds,
  stepAdaptiveLodScale,
} from './lodManager';
import {
  DEFAULT_PLAYER_PROGRESSION,
  MAX_SPEED_SKILL,
  MAX_STRENGTH,
  MAX_WIND_RESISTANCE,
  adminGrantRankPoints,
  adminGrantSkillPoints,
  allocateSkillPoint,
  awardProgressionFromRun,
  computeBalancedBotStats,
  computeClashCrashChance,
  computeSpeedSkillBonusKmh,
  computeWindHeadwindResistanceFactor,
  computeWindResistanceDragDisplay,
  computeWindResistanceDragReduction,
  getRankTier,
  respecPlayerSkills,
} from './playerStats';
import {
  DEFAULT_FREECAM_SPEED,
  FREECAM_SLIDER_STEPS,
  MAX_FREECAM_SPEED,
  MAX_MONTAGE_DURATION_SEC,
  MIN_FREECAM_SPEED,
  MONTAGE_PORTRAIT_RESOLUTIONS,
  MontageKeyframe,
  applyMontageEasing,
  clampFreecamSpeed,
  clampMontageDof,
  clampMontageTimestamp,
  clampMontageTotalDuration,
  computeMatchedVerticalFov,
  computePortraitCropRect,
  computePortraitMatteFrame,
  computeSafeMontageWebglSize,
  freecamSpeedToSlider,
  getTotalMontageDuration,
  sampleMontageAtTime,
  shortestAngleLerp,
  sliderToFreecamSpeed,
  sortMontageKeyframes,
} from './montageMath';
import { waitForEncoderQueueDrain } from './montageRecorder';
import {
  DEFAULT_GAMEPLAY_CLIP_SEC,
  GameplayReplayClip,
  GameplayReplayFrame,
  MAX_GAMEPLAY_CLIP_SEC,
  MIN_GAMEPLAY_CLIP_SEC,
  clampGameplayClipDuration,
  computeReplayPlaybackStep,
  computeRoadChunkWindowUpdates,
  mapMontageTimeToReplayTime,
  normalizeReplayTrimRange,
  resolveRoadChunkWindowAnchorZ,
  sampleReplayFrameAtTime,
  stepIndependentReplayFrame,
} from './replayMath';
import { isValidFirebaseConfig, resolveCloudAdminEmail } from './firebaseConfigMath';
import {
  DRAG_SPRINT_COUNTDOWN_SEC,
  DRAG_SPRINT_DISTANCE_METERS,
  DRAG_SPRINT_MAX_FALSE_STARTS,
  createInitialDragSprintState,
  normalizeDragAccelRatio,
  stepDragSprint,
  triggerDragSprintAction,
} from './dragSprintMath';
import {
  ALL_MTB_FRAMESETS,
  CHAIN_PALETTE,
  CHARACTER_VARIANTS,
  CRANKSETS,
  FRAMESETS,
  HANDLEBARS,
  JERSEY_DESIGNS,
  MAPS,
  MTB_CASSETTE_TEETH,
  MTB_CHAINRING_TEETH,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_FRAMESETS,
  MTB_HANDLEBARS,
  MTB_RIM_WIDTH_METERS,
  MTB_WHEEL_SIZES,
  MTB_WHEELSETS,
  PEDAL_STYLES,
  WHEELSETS,
  getCharacterVariantOption,
  isRaceMap,
  isTrafficDisabledForMap,
} from './types';
import { extractBikeAppearance } from './multiplayerTypes';

test('fixed-gear crank rotation is mechanically locked to rear wheel rotation', () => {
  // 48T / 16T = 3.0 gear ratio -> 3 wheel revolutions per 1 crank revolution
  const crankDelta = computeCrankDeltaFromWheel(Math.PI * 6, 48, 16);
  assert.ok(Math.abs(crankDelta - Math.PI * 2) < 1e-9);

  // At ~38.4 km/h (10.68 m/s) with 0.34m wheel radius, wheel RPS is 5.0 -> 300 wheel RPM
  // With 48/16 (3.0), cadence must be exactly 100 RPM
  const speedMps = 5.0 * 2 * Math.PI * 0.34;
  const rpm = computeCadenceRpm(speedMps, 48, 16, 0.34);
  assert.ok(Math.abs(rpm - 100) < 1e-6);
});

test('chain loop tangent geometry is continuous around all 4 segments', () => {
  const rFront = getChainringRadius(49);
  const rRear = getCogRadius(15);
  const loop = buildChainLoopGeometry(0.09, 0.285, rFront, 0.50, 0.34, rRear);

  assert.ok(loop.totalLength > 0.85 && loop.totalLength < 1.35);

  // Sample across segment boundaries and verify zero positional discontinuity
  const samples = 200;
  const maxStep = (loop.totalLength / samples) * 1.15;
  let prev = sampleChainLoop(loop, 0);

  for (let i = 1; i <= samples; i++) {
    const s = (i / samples) * loop.totalLength;
    const curr = sampleChainLoop(loop, s);
    const jump = Math.hypot(curr.z - prev.z, curr.y - prev.y);
    assert.ok(
      jump <= maxStep,
      `Chain discontinuity at step ${i}: jump=${jump.toFixed(5)} > maxStep=${maxStep.toFixed(5)}`
    );
    prev = curr;
  }

  // Wrapping around totalLength returns to start point
  const start = sampleChainLoop(loop, 0);
  const end = sampleChainLoop(loop, loop.totalLength);
  assert.ok(Math.hypot(end.z - start.z, end.y - start.y) < 1e-6);
});

test('two-bone IK preserves bone lengths and respects pole direction', () => {
  const hip = { x: 0.1, y: 0.82, z: 0.24 };
  const pedal = { x: 0.11, y: 0.285 - 0.17, z: 0.09 };
  const thighLen = 0.41;
  const calfLen = 0.40;
  const knee = { x: 0, y: 0, z: 0 };
  const clampedEnd = { x: 0, y: 0, z: 0 };

  solveTwoBoneIK(hip, pedal, thighLen, calfLen, { x: 0, y: 0.2, z: -1 }, knee, clampedEnd);

  const dThigh = Math.hypot(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z);
  const dCalf = Math.hypot(clampedEnd.x - knee.x, clampedEnd.y - knee.y, clampedEnd.z - knee.z);

  assert.ok(Math.abs(dThigh - thighLen) < 1e-4, `Thigh length mismatch: ${dThigh}`);
  assert.ok(Math.abs(dCalf - calfLen) < 1e-4, `Calf length mismatch: ${dCalf}`);
  // Knee must bend forward (-Z) relative to hip->pedal line
  assert.ok(knee.z < hip.z, `Expected knee forward (-Z), got knee.z=${knee.z}`);
});

test('mountain road spline descends steadily with smooth curves', () => {
  const y0 = getRoadElevationY(0);
  const y500 = getRoadElevationY(-500);
  const y1000 = getRoadElevationY(-1000);

  assert.ok(y500 < y0 - 25, `Expected steady descent at 500m, got y500=${y500}`);
  assert.ok(y1000 < y500 - 25, `Expected steady descent at 1000m, got y1000=${y1000}`);

  const grade = getRoadGradePercent(-250);
  assert.ok(grade > 3 && grade < 16, `Expected realistic mountain grade, got ${grade}%`);

  // Road curvature varies smoothly laterally
  const xA = getRoadCenterX(-100);
  const xB = getRoadCenterX(-220);
  assert.ok(Math.abs(xA - xB) > 2.0, 'Road should weave smoothly down the mountain');
});

test('traffic collision and near-miss detection distinguish overlap from close pass', () => {
  const player = { centerX: 2.0, z: -100, halfWidth: 0.38, halfLength: 0.9 };
  const hitCar = { centerX: 2.2, z: -101.2, halfWidth: 0.95, halfLength: 2.2 };
  const closeCar = { centerX: 3.7, z: -100.5, halfWidth: 0.95, halfLength: 2.2 };
  const farCar = { centerX: -2.2, z: -100.5, halfWidth: 0.95, halfLength: 2.2 };

  assert.equal(checkTrafficCollision(player, hitCar), true);
  assert.equal(checkNearMiss(player, hitCar), false);

  assert.equal(checkTrafficCollision(player, closeCar), false);
  assert.equal(checkNearMiss(player, closeCar), true);

  assert.equal(checkTrafficCollision(player, farCar), false);
  assert.equal(checkNearMiss(player, farCar), false);
});



test('mobile and landscape viewport detection behaves deterministically', () => {
  assert.equal(isLandscapeViewport(844, 390), true);
  assert.equal(isLandscapeViewport(390, 844), false);
  assert.equal(isMobileOrTouchDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', false, 0), true);
  assert.equal(isMobileOrTouchDevice('Mozilla/5.0 (X11; Linux x86_64)', true, 0), true);
  assert.equal(isMobileOrTouchDevice('Mozilla/5.0 (X11; Linux x86_64)', false, 0), false);
});

test('heavy downhill steering builds smooth weighted curves without instant snapping', () => {
  const step1 = stepBicycleSteering({
    steerInput: 1,
    steerAngle: 0,
    steerVel: 0,
    bikeHeading: 0,
    speedMps: 24,
    roadCurvatureRate: 0,
    skidIntensity: 0,
    dt: 1 / 60,
  });

  assert.ok(step1.steerAngle < 0 && step1.steerAngle > -0.015, 'Heavy fork inertia resists instant snapping');
  assert.ok(step1.bikeHeading >= 0 && step1.bikeHeading < 0.01, 'Heading turns gradually at 86 km/h');
  assert.ok(step1.dLateral < 0.01, 'No lateral strafing jump');

  let steerAngle = 0;
  let steerVel = 0;
  let bikeHeading = 0;
  for (let i = 0; i < 30; i++) {
    const res = stepBicycleSteering({
      steerInput: 1,
      steerAngle,
      steerVel,
      bikeHeading,
      speedMps: 24,
      roadCurvatureRate: 0,
      skidIntensity: 0,
      dt: 1 / 60,
    });
    steerAngle = res.steerAngle;
    steerVel = res.steerVel;
    bikeHeading = res.bikeHeading;
  }
  assert.ok(bikeHeading > 0.14 && bikeHeading <= 0.48, `Expected weighted carve heading, got ${bikeHeading}`);
});

test('pure steering-driven skid physics keeps straight long skid and kicks only rear tail when steering', () => {
  let tailYaw = 0;
  let tailVel = 0;
  for (let i = 0; i < 30; i++) {
    const res = stepSkidPhysics({
      skidActive: true,
      fishtailHeld: false,
      steerInput: 0,
      skidTailYaw: tailYaw,
      skidTailVel: tailVel,
      timeSinceSteerFlip: 5,
      dt: 1 / 60,
    });
    tailYaw = res.skidTailYaw;
    tailVel = res.skidTailVel;
    assert.equal(res.skidType, 'long');
  }
  assert.equal(tailYaw, 0);

  tailYaw = 0;
  tailVel = 0;
  let lastResult = stepSkidPhysics({
    skidActive: true,
    fishtailHeld: false,
    steerInput: 1,
    skidTailYaw: 0,
    skidTailVel: 0,
    timeSinceSteerFlip: 5,
    dt: 1 / 60,
  });
  for (let i = 0; i < 40; i++) {
    lastResult = stepSkidPhysics({
      skidActive: true,
      fishtailHeld: false,
      steerInput: 1,
      skidTailYaw: lastResult.skidTailYaw,
      skidTailVel: lastResult.skidTailVel,
      timeSinceSteerFlip: 5,
      dt: 1 / 60,
    });
  }
  assert.equal(lastResult.skidType, 'whip');
  assert.ok(lastResult.skidTailYaw < -0.25, `Expected rear tail kickout < -0.25, got ${lastResult.skidTailYaw}`);
  assert.ok(lastResult.frontCounterSteer < -0.05, 'Front fork applies subtle counter-steer');

  assert.equal(
    classifySkidType({ skidActive: true, fishtailHeld: false, steerInput: -0.9, timeSinceSteerFlip: 0.2 }),
    'fishtail'
  );
});

test('seeded mathematical terrain generates distinct downhill passes anchored at origin', () => {
  const seedA = createTerrainParams(12345);
  const seedB = createTerrainParams(98765);

  assert.equal(getRoadCenterX(0, seedA), 0);
  assert.equal(getRoadCenterX(0, seedB), 0);
  assert.equal(getRoadElevationY(0, seedA), 0);
  assert.equal(getRoadElevationY(0, seedB), 0);

  const xA = getRoadCenterX(-200, seedA);
  const xB = getRoadCenterX(-200, seedB);
  assert.ok(Math.abs(xA - xB) > 1.0, 'Different seeds must produce different road curves');
});

test('Manila Alleycat Free Roam is completely flat with zero downhill grade', () => {
  const alleycatSeed = createTerrainParams(4242, 'alleycat');
  assert.equal(getRoadCenterX(0, alleycatSeed), 0);
  assert.equal(getRoadCenterX(-400, alleycatSeed), 0);
  assert.equal(getRoadElevationY(0, alleycatSeed), 0);
  assert.equal(getRoadElevationY(-400, alleycatSeed), 0);
  assert.equal(getRoadGradePercent(-200, alleycatSeed), 0);
  assert.equal(ALLEYCAT_LANE_CENTERS_X.length, 6);
  assert.deepEqual(ALLEYCAT_LANE_CENTERS_X, [-7.5, -4.8, -2.1, 2.1, 4.8, 7.5]);
});

test('Manila Alleycat physics supports 360-degree steering, sliding building collision, and rain skid elongation', () => {
  let state = {
    x: 0,
    z: 0,
    heading: 0,
    speedMps: 0,
    steerInput: 0,
    steerAngle: 0,
    steerVel: 0,
    pedalHeld: true,
    sprintHeld: false,
    skidHeld: false,
    aeroBonus: 1.05,
    rollBonus: 1.04,
    dt: 1 / 60,
  };

  // Pedal from standstill on flat street
  for (let i = 0; i < 60; i++) {
    const res = stepAlleycatPhysics(state);
    state = { ...state, ...res };
  }
  assert.ok(state.speedMps > 4.0, `Expected acceleration on flat street, got ${state.speedMps}`);
  assert.ok(state.z < -2.0, `Expected forward north motion (-Z), got z=${state.z}`);

  // Steer right to turn across lanes using unified bicycle steering physics
  const initialHeading = state.heading;
  for (let i = 0; i < 45; i++) {
    const res = stepAlleycatPhysics({ ...state, steerInput: 1 });
    state = { ...state, ...res };
  }
  assert.ok(state.heading > initialHeading + 0.2, `Expected realistic right heading turn, got ${state.heading}`);

  // Dry vs rain braking distance on open avenue: rain slides noticeably further
  const drySkidStart = {
    ...state,
    x: 0,
    z: 0,
    heading: 0,
    steerInput: 0,
    steerAngle: 0,
    steerVel: 0,
    pedalHeld: false,
    skidHeld: true,
    speedMps: 20,
  };
  const rainSkidStart = {
    ...drySkidStart,
    skidGripMult: 0.58,
    brakeForceMult: 0.68,
  };
  let dryEnd = drySkidStart.speedMps;
  let rainEnd = rainSkidStart.speedMps;
  let dState = { ...drySkidStart };
  let rState = { ...rainSkidStart };
  for (let i = 0; i < 60; i++) {
    dState = { ...dState, ...stepAlleycatPhysics(dState) };
    rState = { ...rState, ...stepAlleycatPhysics(rState) };
  }
  dryEnd = dState.speedMps;
  rainEnd = rState.speedMps;
  assert.ok(rainEnd > dryEnd + 2.0, `Rain skid should retain more speed (${rainEnd}) than dry (${dryEnd})`);

  // Skid cleanly down to stop over time
  for (let i = 0; i < 160; i++) {
    const res = stepAlleycatPhysics({ ...state, pedalHeld: false, skidHeld: true, steerInput: 0 });
    state = { ...state, ...res };
  }
  assert.ok(state.speedMps < 0.25, `Expected skid brake to bring bike near stop, got ${state.speedMps}`);

  // Highway curb collision slides cleanly back inside playable 6-lane corridor
  const col = resolveAlleycatBlockCollision(ALLEYCAT_PLAYABLE_HALF_W + 0.5, -10.0, 0, 8.0);
  assert.equal(col.hit, true);
  assert.ok(col.x <= ALLEYCAT_PLAYABLE_HALF_W, `Expected push back inside 6-lane highway, got x=${col.x}`);
});

test('skidding locks rear wheel with slow < 1/4 turn rock while front wheel keeps rolling freely', () => {
  let frontSpinAngle = 1.0;
  let rearSpinAngle = 1.0;
  let rearLockBaseAngle = 1.0;
  let skidRockPhase = 0;
  const ds = 0.25;
  const wheelRadius = 0.34;
  const expectedFrontGainPerStep = ds / wheelRadius;

  let minRearDeltaFromLock = Infinity;
  let maxRearDeltaFromLock = -Infinity;

  for (let step = 0; step < 180; step++) {
    const res = stepSkidWheelAngles({
      frontSpinAngle,
      rearSpinAngle,
      rearLockBaseAngle,
      skidRockPhase,
      ds,
      wheelRadius,
      isSkidding: true,
      wasSkidding: step > 0,
      dt: 1 / 60,
    });
    assert.ok(
      Math.abs(res.frontSpinAngle - frontSpinAngle - expectedFrontGainPerStep) < 1e-9,
      'Front wheel must keep rotating freely at road speed while skidding'
    );
    frontSpinAngle = res.frontSpinAngle;
    rearSpinAngle = res.rearSpinAngle;
    rearLockBaseAngle = res.rearLockBaseAngle;
    skidRockPhase = res.skidRockPhase;

    const offsetFromLock = rearSpinAngle - rearLockBaseAngle;
    if (offsetFromLock < minRearDeltaFromLock) minRearDeltaFromLock = offsetFromLock;
    if (offsetFromLock > maxRearDeltaFromLock) maxRearDeltaFromLock = offsetFromLock;
  }

  // Must rock both clockwise (> 0) and counterclockwise (< 0), strictly less than 1/4 turn (PI / 2)
  assert.ok(maxRearDeltaFromLock > 0.08, `Expected slow positive rock, got ${maxRearDeltaFromLock}`);
  assert.ok(minRearDeltaFromLock < -0.08, `Expected slow negative rock, got ${minRearDeltaFromLock}`);
  assert.ok(
    maxRearDeltaFromLock < Math.PI / 2 && Math.abs(minRearDeltaFromLock) < Math.PI / 2,
    'Rear wheel oscillation during skid must be strictly smaller than a quarter turn'
  );
  // Front wheel rotated many revolutions over 3 seconds while rear stayed locked near base angle
  assert.ok(frontSpinAngle > 100, `Front wheel should spin freely (>100 rad), got ${frontSpinAngle}`);
  assert.ok(Math.abs(rearSpinAngle - rearLockBaseAngle) < 0.35, 'Rear wheel should stay locked');
});

test('Fixie catalog features Tsunami SNM100 stock frameset, 4 handlebars, 8 chains, 22 jerseys, and pedal straps', () => {
  assert.ok(MAPS.some((m) => m.id === 'alleycat'));
  assert.equal(FRAMESETS.length, 1);
  assert.deepEqual(
    FRAMESETS.map((f) => f.id),
    ['tsunami-snm100']
  );
  const manila = getManilaPursuitFrameGeometry();
  assert.ok(manila.topTubeFrontY < manila.seatClusterY, 'Manila Animal top tube must slope forward (pursuit)');
  assert.equal(manila.wheelRadius, 0.34);
  assert.ok(manila.axleY - manila.bbY > 0.055 && manila.axleY - manila.bbY < 0.075, 'Track BB drop ~65mm');
  assert.ok(manila.chainStayRedFraction > 0.2 && manila.chainStayRedFraction < 0.35);
  assert.ok(manila.seatStayRedFraction > 0.3 && manila.seatStayRedFraction < 0.5);
  assert.ok(CRANKSETS.some((c) => c.id === 'weapon-musashi'));
  assert.ok(CRANKSETS.some((c) => c.id === 'skeace-powerpoint'));
  assert.ok(CRANKSETS.some((c) => c.id === 'cybrei-carbon'));
  assert.equal(HANDLEBARS.length, 4);
  assert.deepEqual(
    HANDLEBARS.map((h) => h.id),
    ['bullhorn-1', 'dropbar-1', 'dropbar-2-velobike-skat', 'ttbar-1']
  );
  assert.equal(STEMS.length, 1);
  assert.equal(STEMS[0].id, 'stem-1');
  assert.equal(CHAIN_PALETTE.length, 8);
  assert.equal(JERSEY_DESIGNS.length, 22);
  assert.ok(PEDAL_STYLES.some((p) => p.id === 'velcro-straps'));
  assert.ok(PEDAL_STYLES.some((p) => p.id === 'toe-cages'));
  assert.ok(PEDAL_STYLES.some((p) => p.id === 'platform-clean'));
  assert.ok(WHEELSETS.some((w) => w.id === 'four-spoke-track'));
  assert.ok(WHEELSETS.some((w) => w.id === 'six-spoke-mag'));
  assert.ok(WHEELSETS.some((w) => w.id === 'machined-42mm'));
});

test('MTB Crit catalog features ELVES Nandor in customizer while keeping all 3 Criterium bot framesets, 3 rigid forks, 5 1x cranks (32-42T), 5 bars, and 11-32T 9-speed cassette', () => {
  assert.equal(MTB_FRAMESETS.length, 1);
  assert.deepEqual(
    MTB_FRAMESETS.map((f) => f.id),
    ['elves-nandor']
  );
  assert.equal(ALL_MTB_FRAMESETS.length, 3);
  assert.deepEqual(
    ALL_MTB_FRAMESETS.map((f) => f.id),
    ['elves-nandor', 'mountainpeak-everest', 'tanke-tk5']
  );

  assert.equal(MTB_FORKS.length, 3);
  assert.deepEqual(
    MTB_FORKS.map((f) => f.id),
    ['enchanted-gravel-27', 'hassns-rigid-fork', 'kocevlo-gravel-fork']
  );
  assert.deepEqual(
    MTB_FORKS.map((f) => f.name),
    ['Enchanted Gravel 27', 'Hassns Rigid Fork', 'Kocevlo Gravel Fork']
  );

  assert.equal(MTB_CRANKSETS.length, 5);
  for (const crank of MTB_CRANKSETS) {
    assert.ok(crank.name.includes('1x'), `All MTB cranksets must be 1x: ${crank.name}`);
  }

  assert.equal(MTB_HANDLEBARS.length, 5);
  assert.ok(MTB_HANDLEBARS.some((h) => h.id === 'mtb-flat-straight'));
  assert.ok(MTB_HANDLEBARS.some((h) => h.id === 'mtb-sweepback'));
  assert.ok(MTB_HANDLEBARS.some((h) => h.id === 'mtb-riser-low'));
  assert.ok(MTB_HANDLEBARS.some((h) => h.id === 'mtb-riser-high'));

  assert.equal(MTB_CHAINRING_TEETH[0], 32);
  assert.equal(MTB_CHAINRING_TEETH[MTB_CHAINRING_TEETH.length - 1], 42);
  assert.deepEqual([...MTB_CASSETTE_TEETH], [32, 28, 24, 21, 18, 16, 14, 12, 11]);
});

test('MTB 9-speed chain path is continuous across all 8 segments and shifts laterally with XT derailleur', () => {
  const frontR = getChainringRadius(38);
  const frontX = 0.049;
  const baseChainLineX = 0.049;
  const rearXs: number[] = [];

  for (let cogIndex = 0; cogIndex < MTB_CASSETTE_TEETH.length; cogIndex++) {
    const loop = buildMtbChainLoopGeometry(0.11, 0.295, frontR, frontX, 0.56, 0.34, cogIndex, baseChainLineX);
    const pose = computeXtDerailleurPose(cogIndex, 0.56, 0.34, baseChainLineX);

    // Chain rear X tracks XT derailleur guide/tension lateral position exactly
    assert.ok(Math.abs(loop.rearX - pose.lateralX) < 1e-6);
    rearXs.push(loop.rearX);

    assert.ok(loop.totalLength > 1.0 && loop.totalLength < 1.65);

    const samples = 240;
    const maxStep = (loop.totalLength / samples) * 1.2;
    let prev = sampleMtbChainLoop(loop, 0);
    for (let i = 1; i <= samples; i++) {
      const s = (i / samples) * loop.totalLength;
      const curr = sampleMtbChainLoop(loop, s);
      const jump = Math.hypot(curr.x - prev.x, curr.y - prev.y, curr.z - prev.z);
      assert.ok(
        jump <= maxStep,
        `MTB chain discontinuity at cog ${cogIndex} step ${i}: jump=${jump.toFixed(5)} > ${maxStep.toFixed(5)}`
      );
      prev = curr;
    }

    const start = sampleMtbChainLoop(loop, 0);
    const end = sampleMtbChainLoop(loop, loop.totalLength);
    assert.ok(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) < 1e-6);
  }

  // Shifting from 32T (gear 1) -> 11T (gear 9) moves strictly outboard (+X)
  for (let i = 1; i < rearXs.length; i++) {
    assert.ok(rearXs[i] > rearXs[i - 1], `Expected lateral shift outward at index ${i}`);
  }

  // Climbing cog (32T) pulls XT cage forward (+angle); sprint cog (11T) tucks cage rearward (-angle)
  const climbPose = computeXtDerailleurPose(0, 0.56, 0.34, baseChainLineX);
  const sprintPose = computeXtDerailleurPose(8, 0.56, 0.34, baseChainLineX);
  assert.ok(climbPose.cagePivotAngle > 0.2, `Expected forward cage swing on 32T, got ${climbPose.cagePivotAngle}`);
  assert.ok(sprintPose.cagePivotAngle < -0.2, `Expected tucked cage swing on 11T, got ${sprintPose.cagePivotAngle}`);
});

test('MTB freehub stops cranks while coasting and drives cranks by active gear ratio while pedaling', () => {
  assert.equal(computeMtbCrankDelta(Math.PI * 2, 38, 19, false), 0);
  const pedaled = computeMtbCrankDelta(Math.PI * 2, 38, 19, true);
  assert.ok(Math.abs(pedaled - Math.PI) < 1e-9);
});

test('adjustable chain slack increases bottom-run sag smoothly while keeping sprocket endpoints continuous', () => {
  // Fixie loop at slack = 0 vs slack = 1
  const rFront = getChainringRadius(49);
  const rRear = getCogRadius(15);
  const fixieLoop = buildChainLoopGeometry(0.09, 0.285, rFront, 0.50, 0.34, rRear);

  const midBottomS = fixieLoop.lenTop + fixieLoop.lenFrontArc + fixieLoop.lenBottom * 0.5;
  const tautMid = sampleChainLoop(fixieLoop, midBottomS, undefined, 0);
  const looseMid = sampleChainLoop(fixieLoop, midBottomS, undefined, 1);

  assert.ok(
    tautMid.y - looseMid.y > 0.02,
    `Expected >= 20mm Fixie bottom sag at slack=1, got ${(tautMid.y - looseMid.y).toFixed(4)}m`
  );

  // Verify zero positional discontinuity at slack = 1 across full loop
  const samples = 240;
  const maxStep = (fixieLoop.totalLength / samples) * 1.3;
  let prev = sampleChainLoop(fixieLoop, 0, undefined, 1);
  for (let i = 1; i <= samples; i++) {
    const curr = sampleChainLoop(fixieLoop, (i / samples) * fixieLoop.totalLength, undefined, 1);
    const jump = Math.hypot(curr.z - prev.z, curr.y - prev.y);
    assert.ok(jump <= maxStep, `Fixie slack discontinuity at step ${i}: jump=${jump.toFixed(5)}`);
    prev = curr;
  }

  // MTB loop at slack = 0 vs slack = 1 also relaxes XT cage and droops lower span continuously
  const mtbTaut = buildMtbChainLoopGeometry(0.015, 0.285, getChainringRadius(38), 0.05, 0.455, 0.34, 4, 0.05, 0);
  const mtbLoose = buildMtbChainLoopGeometry(0.015, 0.285, getChainringRadius(38), 0.05, 0.455, 0.34, 4, 0.05, 1);
  const poseTaut = computeXtDerailleurPose(4, 0.455, 0.34, 0.05, 0);
  const poseLoose = computeXtDerailleurPose(4, 0.455, 0.34, 0.05, 1);
  assert.ok(poseLoose.cagePivotAngle < poseTaut.cagePivotAngle - 0.15, 'XT cage relaxes rearward under high slack');

  const mtbBotMidS = mtbLoose.lengths[0] + mtbLoose.lengths[1] + mtbLoose.lengths[2] * 0.5;
  const mtbTautMid = sampleMtbChainLoop(mtbTaut, mtbTaut.lengths[0] + mtbTaut.lengths[1] + mtbTaut.lengths[2] * 0.5);
  const mtbLooseMid = sampleMtbChainLoop(mtbLoose, mtbBotMidS);
  assert.ok(
    mtbTautMid.y - mtbLooseMid.y > 0.02,
    `Expected >= 20mm MTB bottom sag at slack=1, got ${(mtbTautMid.y - mtbLooseMid.y).toFixed(4)}m`
  );
});

test('MTB wheel sizes enforce 26er/27.5er/29er outer radii and exact 25mm rim width', () => {
  assert.equal(MTB_RIM_WIDTH_METERS, 0.025);
  assert.deepEqual(
    MTB_WHEEL_SIZES.map((s) => s.id),
    ['26er', '27.5er', '29er']
  );
  assert.equal(MTB_WHEELSETS.length, 4);

  for (const size of MTB_WHEEL_SIZES) {
    assert.equal(size.rimWidthMeters, 0.025, `${size.id} rim width must be strictly 25mm`);
    assert.ok(size.outerRadiusMeters > size.rimOuterRadius);
    assert.equal(getMtbWheelSizeOption(size.id).id, size.id);
    assert.equal(getMtbWheelOuterRadius(size.id), size.outerRadiusMeters);
  }

  const r26 = getMtbWheelOuterRadius('26er');
  const r275 = getMtbWheelOuterRadius('27.5er');
  const r29 = getMtbWheelOuterRadius('29er');
  assert.ok(r26 < r275 && r275 < r29, `Expected 26er < 27.5er < 29er outer radii, got ${r26}, ${r275}, ${r29}`);
});

test('MTB ELVES Nandor frame geometries match sloping XC proportions and fit 26er/27.5er/29er wheels', () => {
  const g26 = getMtbFrameGeometry('elves-nandor', '26er');
  const g275 = getMtbFrameGeometry('elves-nandor', '27.5er');
  const g29 = getMtbFrameGeometry('elves-nandor', '29er');

  for (const [size, g] of [
    ['26er', g26],
    ['27.5er', g275],
    ['29er', g29],
  ] as const) {
    assert.equal(g.rimWidthMeters, 0.025, `${size} rim width must stay 25mm`);
    assert.ok(g.seatClusterY < g.headTopY - 0.14, `${size} must have sloping XC top tube`);
    assert.ok(g.seatClampY - g.seatClusterY > 0.35, `${size} must expose long XC seatpost`);
    assert.ok(g.crownY > 2 * g.axleY + 0.02, `${size} rigid fork crown must clear front tire`);
    assert.ok(g.topTubeArchY > 0.01, `${size} ELVES Nandor must have arched top tube`);
    assert.ok(Math.abs(g.axleY - g.bbY - 0.045) < 1e-6, `${size} BB drop must be 45mm`);
  }

  assert.ok(g26.axleY < g275.axleY && g275.axleY < g29.axleY);
});

test('MTB mechanical derailleur queues shifter trigger immediately but shifts chain only when drivetrain is running', () => {
  let state = {
    shifterCogIndex: 4, // 18T
    engagedCogIndex: 4,
    shiftCrankProgress: 0,
  };

  // User clicks shifter to 11T (index 8) while bike is stationary / not pedaling
  state = { ...state, shifterCogIndex: 8 };
  const stoppedStep = stepMtbDerailleurShift({
    state,
    crankAngleDelta: 0,
    isDrivetrainRunning: false,
  });
  assert.equal(stoppedStep.didClimbOrFall, false);
  assert.equal(stoppedStep.state.shifterCogIndex, 8);
  assert.equal(stoppedStep.state.engagedCogIndex, 4, 'Chain must NOT move when bike is not running');

  // Even if drivetrain flag were true with zero crank angle delta (coasting / paused), chain stays put
  const zeroCrankStep = stepMtbDerailleurShift({
    state: stoppedStep.state,
    crankAngleDelta: 0,
    isDrivetrainRunning: true,
  });
  assert.equal(zeroCrankStep.didClimbOrFall, false);
  assert.equal(zeroCrankStep.state.engagedCogIndex, 4);

  // Once drivetrain runs and cranks spin forward, chain climbs/falls step by step onto target cog 8
  let current = stoppedStep.state;
  let stepCount = 0;
  for (let i = 0; i < 40; i++) {
    const res = stepMtbDerailleurShift({
      state: current,
      crankAngleDelta: 0.22,
      isDrivetrainRunning: true,
    });
    if (res.didClimbOrFall) stepCount++;
    current = res.state;
  }
  assert.equal(current.engagedCogIndex, 8, 'Chain should finish shifting to queued cog 8 after pedaling');
  assert.ok(stepCount >= 3, 'Chain should traverse intermediate cogs smoothly');
});

test('Philippines route transitions cleanly from 6-lane highway into mountain climbs, steep descent, and sprint straight', () => {
  assert.ok(MAPS.some((m) => m.id === 'philippines'));

  // Exact periodic closure at 3600m lap boundary
  assert.ok(Math.abs(getPhilippinesElevationY(0)) < 1e-6);
  assert.ok(Math.abs(getPhilippinesElevationY(-PHILIPPINES_LAP_LENGTH)) < 1e-4);
  assert.ok(Math.abs(getPhilippinesRoadCenterX(0)) < 1e-6);
  assert.ok(Math.abs(getPhilippinesRoadCenterX(-PHILIPPINES_LAP_LENGTH)) < 1e-4);

  // 6-lane highway width at start & sprint straight vs narrower mountain section
  assert.equal(getPhilippinesRoadHalfWidth(-100), PH_HIGHWAY_HALF_W);
  assert.equal(getPhilippinesRoadHalfWidth(-3300), PH_HIGHWAY_HALF_W);
  assert.equal(getPhilippinesRoadHalfWidth(-1400), PH_MOUNTAIN_HALF_W);

  // Zone names & signed grade profile
  assert.equal(getPhilippinesZoneName(-200), '6-Lane Highway');
  assert.equal(getPhilippinesGradePercent(-200), 0);

  assert.equal(getPhilippinesZoneName(-1000), 'Mountain Climbs');
  assert.ok(getPhilippinesGradePercent(-1000) > 4.0, 'Expected uphill grade on Climb 1');
  assert.ok(getPhilippinesGradePercent(-1420) < -2.5, 'Expected mild downhill roller between climbs');
  assert.ok(getPhilippinesGradePercent(-1850) > 5.0, 'Expected uphill grade on Climb 2');

  assert.equal(getPhilippinesZoneName(-2500), 'Steep Descent');
  assert.ok(getPhilippinesGradePercent(-2500) < -7.5, 'Expected hard downhill grade');

  assert.equal(getPhilippinesZoneName(-3200), 'Sprint Straight');
  assert.ok(Math.abs(getPhilippinesGradePercent(-3200)) < 0.2);
});

test('Drafting system activates behind same-direction tricycles, cars, and trucks with tiered slipstream strength', () => {
  const tricycle = {
    category: 'tricycle' as const,
    z: -105,
    laneOffsetX: 5.5,
    halfWidth: 0.84,
    halfLength: 1.08,
    speedMps: 9.8,
  };
  const car = {
    category: 'car' as const,
    z: -205,
    laneOffsetX: 2.5,
    halfWidth: 0.9,
    halfLength: 2.15,
    speedMps: 15.0,
  };
  const truck = {
    category: 'truck' as const,
    z: -306,
    laneOffsetX: 4.5,
    halfWidth: 1.15,
    halfLength: 3.5,
    speedMps: 13.0,
  };
  const oncomingCar = {
    category: 'car' as const,
    z: -404,
    laneOffsetX: -3.0,
    halfWidth: 0.9,
    halfLength: 2.15,
    speedMps: -14.0,
  };

  const dTric = computeDraftingEffect(-102, 5.5, 11.0, [tricycle]);
  const dCar = computeDraftingEffect(-200, 2.5, 11.0, [car]);
  const dTruck = computeDraftingEffect(-299, 4.5, 11.0, [truck]);
  const dOncoming = computeDraftingEffect(-400, -3.0, 11.0, [oncomingCar]);
  const dOffLane = computeDraftingEffect(-299, 9.0, 11.0, [truck]);

  assert.equal(dTric.active, true);
  assert.equal(dTric.label, 'Tricycle');
  assert.equal(dCar.active, true);
  assert.equal(dCar.label, 'Car');
  assert.equal(dTruck.active, true);
  assert.equal(dTruck.label, 'Truck');
  assert.ok(dTruck.dragReduction > dCar.dragReduction && dCar.dragReduction > dTric.dragReduction);
  assert.equal(dOncoming.active, false, 'Oncoming traffic must not grant a forward draft wake');
  assert.equal(dOffLane.active, false, 'Riding outside wake lateral envelope must not draft');
});

test('Terrain-crest occlusion hides distant objects tucked behind mountain summits while keeping flat views clear', () => {
  // On flat highway (-100 -> -250) sightline is completely clear
  assert.equal(isOccludedByTerrainCrest(-100, 2.0, -250, 2.0), false);

  // Looking from climb base (-700) over the 2100m mountain crest toward far valley (-2800) is occluded by terrain crest
  const crestY = getPhilippinesElevationY(-2100);
  assert.ok(crestY > 25, `Expected significant mountain crest elevation, got ${crestY}`);
  assert.equal(isOccludedByTerrainCrest(-700, 2.0, -2800, 2.5), true);
});

test('Sprint stamina lasts >= 15s, enforces 20s cooldown normally and 13s fast recovery on MTB climbing gear', () => {
  // 1. Verify >= 15s continuous sprint on fastest 11T cog (cogIndex 8) and Fixie
  let state = { stamina: 100, inCooldown: false };
  let activeSecs = 0;
  const dt = 0.1;
  for (let i = 0; i < 200; i++) {
    const res = stepStamina({
      state,
      sprintRequested: true,
      pedalRequested: true,
      isMtb: true,
      cogIndex: 8,
      dt,
    });
    state = res.state;
    if (res.isSprintingActive) activeSecs += dt;
    if (state.inCooldown) break;
  }
  assert.ok(
    activeSecs >= SPRINT_DURATION_MIN_SEC - 0.11,
    `Expected sprint >= 15s, got ${activeSecs.toFixed(2)}s`
  );
  assert.equal(state.inCooldown, true);
  assert.equal(state.stamina, 0);

  // 2. Verify normal 20s cooldown when on speed gear (cogIndex 8)
  let normalRecoverSecs = 0;
  let recState = { stamina: 0, inCooldown: true };
  for (let i = 0; i < 250; i++) {
    const res = stepStamina({
      state: recState,
      sprintRequested: false,
      pedalRequested: false,
      isMtb: true,
      cogIndex: 8,
      dt,
    });
    recState = res.state;
    normalRecoverSecs += dt;
    if (!recState.inCooldown) break;
  }
  assert.ok(
    Math.abs(normalRecoverSecs - COOLDOWN_NORMAL_SEC) <= 0.25,
    `Expected ~20s normal cooldown, got ${normalRecoverSecs.toFixed(2)}s`
  );

  // 3. Verify faster 13s cooldown recovery on MTB climbing gear (32T, cogIndex 0)
  let fastRecoverSecs = 0;
  let fastState = { stamina: 0, inCooldown: true };
  for (let i = 0; i < 200; i++) {
    const res = stepStamina({
      state: fastState,
      sprintRequested: false,
      pedalRequested: true,
      isMtb: true,
      cogIndex: 0,
      dt,
    });
    fastState = res.state;
    fastRecoverSecs += dt;
    if (!fastState.inCooldown) break;
  }
  assert.ok(
    Math.abs(fastRecoverSecs - COOLDOWN_MTB_CLIMB_SEC) <= 0.25,
    `Expected ~13s fast MTB climb cooldown, got ${fastRecoverSecs.toFixed(2)}s`
  );

  // 4. Verify MTB gear trade-offs: higher climbing cog (32T) vs lower speed cog (11T)
  const climbGear = getMtbGearPerformance(0);
  const speedGear = getMtbGearPerformance(8);
  assert.ok(climbGear.climbMultiplier > speedGear.climbMultiplier);
  assert.ok(climbGear.flatTopSpeedMultiplier < speedGear.flatTopSpeedMultiplier);
  assert.equal(climbGear.pedalStaminaCostPerSec, 0);
  assert.ok(speedGear.pedalStaminaCostPerSec > 0);
});

test('Philippines mountain terrain always stays cleanly below the asphalt road across the full 3600m circuit', () => {
  for (let s = 0; s < PHILIPPINES_LAP_LENGTH; s += 5) {
    const z = -s;
    const roadX = getPhilippinesRoadCenterX(z);
    const roadY = getPhilippinesElevationY(z);
    const halfW = getPhilippinesRoadHalfWidth(z);
    for (const frac of [-1, -0.5, 0, 0.5, 1]) {
      const worldX = roadX + frac * halfW;
      const terrainY = getPhilippinesTerrainY(worldX, z);
      assert.ok(
        roadY - terrainY >= 0.2,
        `Terrain too close or poking through road at s=${s}, frac=${frac}: roadY=${roadY.toFixed(3)}, terrainY=${terrainY.toFixed(3)}`
      );
    }
  }
});

test('Criterium Race enforces -3% rider draft, -2% solo Aero tuck, 10s->30s stamina boost, and exposed wind drain', () => {
  assert.ok(MAPS.some((m) => m.id === 'philippines-race'));

  const riders = [
    { id: 'player', z: -500, lateralOffset: 1.0, speedMps: 13.5, isSprinting: false, ragdollTimer: 0 },
    { id: 'bot-0', z: -502.5, lateralOffset: 1.1, speedMps: 13.4, isSprinting: false, ragdollTimer: 0 },
  ];

  // Trailing bot-0 grants strictly -3% drag reduction and shelters from wind
  const trailingDraft = computeRaceRiderDraft('player', riders[0].z, riders[0].lateralOffset, riders[0].speedMps, riders);
  assert.equal(trailingDraft.active, true);
  assert.equal(trailingDraft.dragReduction, CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION);
  assert.equal(CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION, 0.03);
  assert.equal(trailingDraft.windSheltered, true);

  // Player cannot activate Aero Mode while trailing behind bot-0
  const aloneBehind = isRiderAloneInFront('player', -500, riders);
  assert.equal(aloneBehind, false);
  const aeroDenied = evaluateAeroMode({
    requested: true,
    aloneInFront: aloneBehind,
    speedMps: 13.5,
    ragdollTimer: 0,
    isBraking: false,
  });
  assert.equal(aeroDenied.eligible, false);
  assert.equal(aeroDenied.active, false);

  // When player surges >= 2.5m clear ahead, Aero Mode activates with -2% drag
  const soloRiders = [
    { id: 'player', z: -510, lateralOffset: 1.0, speedMps: 14.0, isSprinting: false, ragdollTimer: 0 },
    { id: 'bot-0', z: -504, lateralOffset: 1.1, speedMps: 13.0, isSprinting: false, ragdollTimer: 0 },
  ];
  const aloneLead = isRiderAloneInFront('player', -510, soloRiders);
  assert.equal(aloneLead, true);
  const aeroGranted = evaluateAeroMode({
    requested: true,
    aloneInFront: aloneLead,
    speedMps: 14.0,
    ragdollTimer: 0,
    isBraking: false,
  });
  assert.equal(aeroGranted.eligible, true);
  assert.equal(aeroGranted.active, true);
  assert.equal(aeroGranted.dragReduction, CRITERIUM_AERO_DRAG_REDUCTION);
  assert.equal(CRITERIUM_AERO_DRAG_REDUCTION, 0.02);

  // Race sprint stamina lasts 10s before final 300m
  let st = { stamina: 100, inCooldown: false, final300mBoosted: false };
  let sprintSec = 0;
  for (let i = 0; i < 150; i++) {
    const res = stepRaceStamina({
      state: st,
      sprintRequested: true,
      windExposed: false,
      windIntensity01: 0,
      remainingMeters: 1200,
      cooldownSec: 20,
      speedMps: 14,
      dt: 0.1,
    });
    st = res.state;
    if (res.isSprintingActive) sprintSec += 0.1;
    if (st.inCooldown) break;
  }
  assert.ok(sprintSec >= 9.85 && sprintSec <= 10.1, `Expected ~10s race sprint, got ${sprintSec.toFixed(2)}s`);

  // Exposed upfront in wind drains stamina without sprinting
  const windDrainStep = stepRaceStamina({
    state: { stamina: 100, inCooldown: false, final300mBoosted: false },
    sprintRequested: false,
    windExposed: true,
    windIntensity01: 0.9,
    remainingMeters: 1500,
    cooldownSec: 20,
    speedMps: 12,
    dt: 1.0,
  });
  assert.ok(windDrainStep.windDraining);
  assert.ok(windDrainStep.state.stamina < 95, 'Exposed headwind must drain stamina without sprinting');

  // Entering final 300m switches stamina capacity to 30 seconds and clears cooldown
  const boostRes = stepRaceStamina({
    state: { stamina: 0, inCooldown: true, final300mBoosted: false },
    sprintRequested: true,
    windExposed: false,
    windIntensity01: 0,
    remainingMeters: 295,
    cooldownSec: 20,
    speedMps: 15,
    dt: 0.1,
  });
  assert.equal(boostRes.finalBoostActive, true);
  assert.equal(boostRes.activeSprintCapacitySec, 30);
  assert.equal(boostRes.isSprintingActive, true);
  assert.equal(boostRes.state.inCooldown, false);

  // Wind state shifts between calm and heavy gusts cleanly
  let wind = createInitialRaceWind();
  wind = stepRaceWind(wind, 8.0, () => 0.1).state; // roll < 0.26 => calm target 0
  for (let i = 0; i < 20; i++) {
    wind = stepRaceWind(wind, 0.25, () => 0.1).state;
  }
  assert.ok(wind.currentIntensity < 0.08);
});

test('Criterium Race supports soft progressive collisions, 5+ rider Peloton Clash (25% ragdoll / 8s penalty), sprint blocking, and 6 escort motos', () => {
  // 1. 5+ riders rubbing together consistently trigger a Clash -> 25% crash probability -> 8s ragdoll
  const pack = Array.from({ length: 5 }, (_, i) => ({
    id: `r-${i}`,
    z: -400 - i * 0.45,
    lateralOffset: 1.0 + (i % 2 === 0 ? 0.12 : -0.12),
    speedMps: 12.0,
    ragdollTimer: 0,
    bumpConsistency: 0.8,
    bumpingCount: 0,
    clashCooldown: 0,
  }));

  let clashResult = stepRacePackCollisionsAndClash(pack, () => 10.8, 0.2, () => 0.1);
  if (!clashResult.clashTriggered) {
    clashResult = stepRacePackCollisionsAndClash(pack, () => 10.8, 0.2, () => 0.1);
  }
  assert.equal(clashResult.clashTriggered, true);
  assert.equal(clashResult.clashRiderIds.length, 5);
  assert.equal(clashResult.crashedRiderIds.length, 5); // rng()=0.1 < 0.25 => all crash
  assert.equal(pack[0].ragdollTimer, CRITERIUM_RAGDOLL_PENALTY_SEC);
  assert.equal(pack[0].speedMps, 0);

  // 2. Sprint blocking: ahead rider swerves in front of sprinting chaser
  const blockSteer = computeSprintBlockSteer(-505, 1.0, [
    { id: 'player', z: -501, lateralOffset: 2.0, speedMps: 16.0, isSprinting: true, ragdollTimer: 0 },
  ]);
  assert.equal(blockSteer.isBlocking, true);
  assert.ok(blockSteer.steerInput > 0);
  assert.equal(
    isSprintingRiderBlocked('player', -501, 2.0, true, [
      { id: 'bot-1', z: -503.5, lateralOffset: 2.1, speedMps: 14.0, isSprinting: false, ragdollTimer: 0 },
    ]),
    true
  );

  // 3. 6 Escort Motorcycles: beside riders at t=20s countdown, 3-front/3-back at race start, moto #0 chases breakaway >= 14m
  const riderZs = [-10, -10.5, -11, -11.5];
  const atStart = computeEscortMotorcycleTargets({
    countdownRemainingSec: CRITERIUM_PRE_RACE_COUNTDOWN_SEC,
    riderZs,
    roadHalfWAtZ: () => 10.8,
  });
  assert.equal(atStart.length, 6);
  assert.ok(Math.abs(atStart[0].targetLaneX) > 7.5, 'At t=20s countdown, escort motos start beside riders');

  const formed = computeEscortMotorcycleTargets({
    countdownRemainingSec: 0,
    riderZs: [-300, -301, -302, -303],
    roadHalfWAtZ: () => 10.8,
  });
  assert.equal(formed.filter((m) => m.role === 'front').length, 3);
  assert.equal(formed.filter((m) => m.role === 'back').length, 3);

  const breakaway = computeEscortMotorcycleTargets({
    countdownRemainingSec: 0,
    riderZs: [-420, -400, -399, -398], // leader 20m clear (>= 14m)
    roadHalfWAtZ: () => 10.8,
  });
  assert.equal(breakaway[0].role, 'breakaway');
  assert.ok(breakaway[0].targetZ < -420, 'Camera motorcycle #0 catches up in front of breakaway leader');
});

test('LOD manager computes progressive tiers with hysteresis, frustum/terrain culling, quality profiles, and 60 FPS adaptive scaling', () => {
  const highRacer = getLodThresholdsForQuality('racer', 'high');
  const balancedRacer = getLodThresholdsForQuality('racer', 'balanced');
  const lowRacer = getLodThresholdsForQuality('racer', 'low');

  assert.ok(lowRacer.lod1Meters < balancedRacer.lod1Meters && balancedRacer.lod1Meters < highRacer.lod1Meters);
  assert.ok(lowRacer.cullMeters < balancedRacer.cullMeters && balancedRacer.cullMeters < highRacer.cullMeters);

  // Nearby Criterium bots stay at full hero detail (LOD0)
  assert.equal(
    computeLodTier({ distanceMeters: 12, currentTier: 0, thresholds: highRacer }),
    0
  );

  // Hysteresis prevents rapid oscillation right on the LOD0 <-> LOD1 boundary (30m ± 3.5m)
  assert.equal(
    computeLodTier({ distanceMeters: 31.5, currentTier: 0, thresholds: highRacer }),
    0,
    'Should hold LOD0 until exceeding threshold + hysteresis'
  );
  assert.equal(
    computeLodTier({ distanceMeters: 34.0, currentTier: 0, thresholds: highRacer }),
    1,
    'Should switch to LOD1 cleanly beyond threshold + hysteresis'
  );
  assert.equal(
    computeLodTier({ distanceMeters: 28.0, currentTier: 1, thresholds: highRacer }),
    1,
    'Should hold LOD1 inside deadband on approach'
  );
  assert.equal(
    computeLodTier({ distanceMeters: 25.5, currentTier: 1, thresholds: highRacer }),
    0,
    'Should restore LOD0 inside threshold - hysteresis'
  );

  // Mid-far and beyond cull distance progression
  assert.equal(
    computeLodTier({ distanceMeters: 95, currentTier: 1, thresholds: highRacer }),
    2
  );
  assert.equal(
    computeLodTier({ distanceMeters: 240, currentTier: 2, thresholds: highRacer }),
    3
  );

  // Out-of-frustum or terrain-occluded objects immediately cull to tier 3
  assert.equal(
    computeLodTier({ distanceMeters: 8, currentTier: 0, thresholds: highRacer, inFrustum: false }),
    3
  );
  assert.equal(
    computeLodTier({ distanceMeters: 15, currentTier: 0, thresholds: highRacer, occluded: true }),
    3
  );

  // Adaptive LOD scale drops toward 0.62 under sustained <60 FPS frames (>18.3ms) and recovers when fast (<15.6ms)
  let adaptive = createInitialAdaptiveLodState();
  assert.equal(adaptive.scale, 1.0);
  for (let i = 0; i < 60; i++) {
    adaptive = stepAdaptiveLodScale(adaptive, 0.028, 60); // ~35 FPS slow frames
  }
  assert.ok(adaptive.scale < 0.9, `Expected adaptive LOD scale to tighten under load, got ${adaptive.scale}`);
  assert.ok(adaptive.scale >= 0.62, 'Adaptive LOD scale must never drop below 0.62 floor');

  const throttledScale = adaptive.scale;
  for (let i = 0; i < 120; i++) {
    adaptive = stepAdaptiveLodScale(adaptive, 0.012, 60); // ~83 FPS fast frames
  }
  assert.ok(adaptive.scale > throttledScale, 'Adaptive LOD scale should recover smoothly once frame times beat 60 FPS budget');
});

test('Ranking & stats system enforces caps (20/10/30), skill effects, respec, admin grants, and 1-ace-rival bot balancing', () => {
  assert.equal(MAX_WIND_RESISTANCE, 20);
  assert.equal(MAX_STRENGTH, 10);
  assert.equal(MAX_SPEED_SKILL, 30);

  // Wind Resistance: -0.1 drag display per point up to -2.0
  assert.equal(computeWindResistanceDragDisplay(0), 0);
  assert.equal(computeWindResistanceDragDisplay(1), -0.1);
  assert.equal(computeWindResistanceDragDisplay(20), -2.0);
  assert.ok(Math.abs(computeWindResistanceDragReduction(15) - 0.015) < 1e-9);
  assert.ok(computeWindHeadwindResistanceFactor(20) < computeWindHeadwindResistanceFactor(0));

  // Strength: reduces clash crash chance monotonically from 25% -> 5%
  assert.equal(computeClashCrashChance(0), 0.25);
  assert.equal(computeClashCrashChance(10), 0.05);
  assert.ok(computeClashCrashChance(5) < computeClashCrashChance(0));

  // Strength/Speed: +1 speed every 2 skill points added
  assert.equal(computeSpeedSkillBonusKmh(0), 0);
  assert.equal(computeSpeedSkillBonusKmh(1), 0);
  assert.equal(computeSpeedSkillBonusKmh(2), 1);
  assert.equal(computeSpeedSkillBonusKmh(3), 1);
  assert.equal(computeSpeedSkillBonusKmh(4), 2);
  assert.equal(computeSpeedSkillBonusKmh(30), 15);

  // Admin SP/RP grants + allocation + respec
  let prog = adminGrantSkillPoints(DEFAULT_PLAYER_PROGRESSION, 60);
  assert.equal(prog.skillPoints, 60);
  prog = allocateSkillPoint(prog, 'windResistance', 25); // clamped at 20
  prog = allocateSkillPoint(prog, 'strength', 12); // clamped at 10
  prog = allocateSkillPoint(prog, 'speed', 40); // clamped at 30
  assert.equal(prog.stats.windResistance, 20);
  assert.equal(prog.stats.strength, 10);
  assert.equal(prog.stats.speed, 30);
  assert.equal(prog.skillPoints, 0);

  // Respec refunds all 60 SP cleanly
  const respecced = respecPlayerSkills(prog);
  assert.equal(respecced.skillPoints, 60);
  assert.equal(respecced.stats.windResistance, 0);
  assert.equal(respecced.stats.strength, 0);
  assert.equal(respecced.stats.speed, 0);

  // Rank progression from race/admin RP
  const ranked = adminGrantRankPoints(DEFAULT_PLAYER_PROGRESSION, 2000);
  assert.ok(getRankTier(ranked.rankPoints).index > 0);
  assert.notEqual(getRankTier(ranked.rankPoints).name, 'Beginner');
  const runAward = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'philippines-race',
    distanceMeters: 3600,
    score: 12000,
    reason: 'finish',
    raceRank: 1,
  });
  assert.ok(runAward.rankPointsEarned > 0);
  assert.ok(runAward.skillPointsEarned >= 1);

  // Beginner stats -> all 10 bots stay at beginner stats (0/0/0)
  for (let i = 0; i < 10; i++) {
    const botZero = computeBalancedBotStats(DEFAULT_PLAYER_PROGRESSION.stats, i, 10);
    assert.equal(botZero.isAceRival, false);
    assert.equal(botZero.windResistance, 0);
    assert.equal(botZero.strength, 0);
    assert.equal(botZero.speed, 0);
  }

  // Upgraded player stats -> strictly ONE bot (index 0) matches on par, others scale below
  const playerHigh = { windResistance: 16, strength: 8, speed: 24 };
  let aceCount = 0;
  for (let i = 0; i < 10; i++) {
    const bot = computeBalancedBotStats(playerHigh, i, 10);
    if (i === 0) {
      aceCount++;
      assert.equal(bot.isAceRival, true);
      assert.equal(bot.windResistance, playerHigh.windResistance);
      assert.equal(bot.strength, playerHigh.strength);
      assert.equal(bot.speed, playerHigh.speed);
    } else {
      assert.equal(bot.isAceRival, false);
      assert.ok(bot.windResistance < playerHigh.windResistance);
      assert.ok(bot.strength <= playerHigh.strength);
      assert.ok(bot.speed < playerHigh.speed);
    }
  }
  assert.equal(aceCount, 1);
});

test('Montage keyframe interpolation supports easings, shortest-arc yaw wrap, and 9:16 portrait crop/matte', () => {
  // Easing curve properties
  for (const easing of ['linear', 'easeIn', 'easeOut', 'easeInOut', 'cubicInOut', 'smoothstep'] as const) {
    assert.equal(applyMontageEasing(0, easing), 0);
    assert.equal(applyMontageEasing(1, easing), 1);
  }
  assert.ok(applyMontageEasing(0.5, 'easeIn') < 0.5);
  assert.ok(applyMontageEasing(0.5, 'easeOut') > 0.5);
  assert.ok(Math.abs(applyMontageEasing(0.5, 'easeInOut') - 0.5) < 1e-9);
  assert.ok(Math.abs(applyMontageEasing(0.5, 'cubicInOut') - 0.5) < 1e-9);

  // Shortest-arc angle wraparound across ±PI
  const wrappedMid = shortestAngleLerp(Math.PI * 0.9, -Math.PI * 0.9, 0.5);
  assert.ok(Math.abs(Math.abs(wrappedMid) - Math.PI) < 1e-6, `Expected wrap near PI, got ${wrappedMid}`);

  // Multi-keyframe timeline sampling
  const kfs: MontageKeyframe[] = [
    { id: '1', x: 0, y: 1, z: 0, yaw: 0, pitch: 0, zoom: 1, durationSec: 2, easing: 'linear' },
    { id: '2', x: 10, y: 3, z: -10, yaw: 1.0, pitch: -0.2, zoom: 2, durationSec: 2, easing: 'easeIn' },
    { id: '3', x: 10, y: 5, z: -20, yaw: 1.0, pitch: 0.1, zoom: 1.5, durationSec: 4, easing: 'easeOut' },
  ];
  assert.equal(getTotalMontageDuration(kfs), 6);

  const sMid1 = sampleMontageAtTime(kfs, 1.0);
  assert.ok(sMid1);
  assert.ok(sMid1.x > 0 && sMid1.x < 5, 'easeIn should move slower during first half of segment 0->1');
  assert.equal(sMid1.segmentIndex, 0);
  assert.equal(sMid1.finished, false);

  const sEnd = sampleMontageAtTime(kfs, 10.0);
  assert.ok(sEnd);
  assert.equal(sEnd.x, 10);
  assert.equal(sEnd.z, -20);
  assert.equal(sEnd.finished, true);

  // Portrait 9:16 native 1080x1920 export inside 1280x720 landscape viewport
  const portraitCrop = computePortraitCropRect(1280, 720, true);
  assert.equal(portraitCrop.targetWidth, 1080);
  assert.equal(portraitCrop.targetHeight, 1920);
  assert.equal(portraitCrop.sh, 720);
  assert.equal(portraitCrop.sw, 405);
  assert.ok(portraitCrop.sx > 400);

  const portraitMatte = computePortraitMatteFrame(1280, 720);
  assert.equal(portraitMatte.frameWidth, 405);
  assert.equal(portraitMatte.frameHeight, 720);
  assert.ok(portraitMatte.barHorizontalPx > 400);
  assert.equal(portraitMatte.barVerticalPx, 0);

  // Matched vertical FOV keeps portrait framing consistent across landscape and ultra-narrow viewports
  const landscapeViewFov = computeMatchedVerticalFov(50, 1280 / 720, 9 / 16);
  assert.equal(landscapeViewFov, 50);
  const narrowViewFov = computeMatchedVerticalFov(50, 0.4, 9 / 16);
  assert.ok(narrowViewFov < 50 && narrowViewFov > 30);

  // Landscape 16:9 native 1920x1080 export dimensions
  const landscapeCrop = computePortraitCropRect(1280, 720, false);
  assert.equal(landscapeCrop.targetWidth, 1920);
  assert.equal(landscapeCrop.targetHeight, 1080);
});

test('Stopped bike plants foot with sideways tilt and braking pushes backward on Fixie & MTB', () => {
  let sr = createInitialStopAndReverseState();
  for (let i = 0; i < 90; i++) {
    sr = stepStopAndReverseState({
      state: sr,
      speedMps: 0,
      pedalingHeld: false,
      brakeOrBackpedalHeld: false,
      isRagdoll: false,
      isCustomizing: false,
      canPushReverse: true,
      dt: 1 / 60,
    });
  }
  assert.ok(sr.stopAmount > 0.99, `Expected stopAmount near 1, got ${sr.stopAmount}`);
  assert.ok(
    Math.abs(sr.bikeTiltAngle - STOPPED_BIKE_TILT_RAD) < 0.01,
    `Expected sideways bike tilt near ${STOPPED_BIKE_TILT_RAD}, got ${sr.bikeTiltAngle}`
  );
  assert.equal(sr.reverseWalkAmount, 0);

  // Holding brake/backpedal when stopped pushes speed smoothly backward to MAX_REVERSE_PUSH_SPEED_MPS
  let speed = 0;
  for (let i = 0; i < 60; i++) {
    speed = stepReversePushSpeed({
      speedMps: speed,
      brakeOrBackpedalHeld: true,
      pedalingHeld: false,
      dt: 1 / 60,
    });
    sr = stepStopAndReverseState({
      state: sr,
      speedMps: speed,
      pedalingHeld: false,
      brakeOrBackpedalHeld: true,
      isRagdoll: false,
      isCustomizing: false,
      canPushReverse: true,
      dt: 1 / 60,
    });
  }
  assert.equal(speed, MAX_REVERSE_PUSH_SPEED_MPS);
  assert.ok(sr.reverseWalkAmount > 0.99);
  assert.ok(sr.reversePhase > 0);

  // Free-roam physics also accepts backpedalHeld from a stop and moves backward (+Z)
  let freeRoam = {
    x: 0,
    z: 0,
    heading: 0,
    speedMps: 0,
    steerAngle: 0,
    steerVel: 0,
    leanAngle: 0,
  };
  for (let i = 0; i < 45; i++) {
    freeRoam = stepAlleycatPhysics({
      x: freeRoam.x,
      z: freeRoam.z,
      heading: freeRoam.heading,
      speedMps: freeRoam.speedMps,
      steerInput: 0,
      steerAngle: freeRoam.steerAngle,
      steerVel: freeRoam.steerVel,
      pedalHeld: false,
      sprintHeld: false,
      skidHeld: false,
      backpedalHeld: true,
      aeroBonus: 0,
      rollBonus: 0,
      dt: 1 / 60,
    });
  }
  assert.ok(freeRoam.speedMps < -1.0, `Expected negative speedMps, got ${freeRoam.speedMps}`);
  assert.ok(freeRoam.z > 0.2, `Expected backward +Z displacement, got ${freeRoam.z}`);
});

test('Fixie skid adds lean into whip slides and subtle cant on straight long skids while ignoring MTB', () => {
  // Whip skid right (steerInput > 0, rear tail swings negative): positive roll lean into the slide
  const whipRight = computeSkidLeanRad({
    skidIntensity: 1,
    skidTailYaw: -0.45,
    steerInput: 1,
    speedMps: 14,
    crankAngle: 0.4,
    isMtb: false,
  });
  assert.ok(whipRight > 0.18 && whipRight <= 0.26, `Expected right skid lean in (0.18, 0.26], got ${whipRight}`);

  // Whip skid left: symmetric negative lean
  const whipLeft = computeSkidLeanRad({
    skidIntensity: 1,
    skidTailYaw: 0.45,
    steerInput: -1,
    speedMps: 14,
    crankAngle: 0.4,
    isMtb: false,
  });
  assert.ok(whipLeft < -0.18 && whipLeft >= -0.26, `Expected left skid lean in [-0.26, -0.18), got ${whipLeft}`);

  // Straight long skid adds subtle cant for light rear feel
  const straightCant = computeSkidLeanRad({
    skidIntensity: 1,
    skidTailYaw: 0,
    steerInput: 0,
    speedMps: 12,
    crankAngle: 0.2,
    isMtb: false,
  });
  assert.ok(Math.abs(straightCant) >= 0.08 && Math.abs(straightCant) <= 0.14);

  // MTB or stationary Fixie produces zero skid lean
  assert.equal(
    computeSkidLeanRad({
      skidIntensity: 1,
      skidTailYaw: -0.4,
      steerInput: 1,
      speedMps: 14,
      crankAngle: 0.2,
      isMtb: true,
    }),
    0
  );
  assert.equal(
    computeSkidLeanRad({
      skidIntensity: 1,
      skidTailYaw: 0,
      steerInput: 0,
      speedMps: 0.1,
      crankAngle: 0.2,
      isMtb: false,
    }),
    0
  );
});
test('Saved bike builds support creating, updating, renaming, deleting, matching, and MTB-only race guard', () => {
  // Normalizer migrates unknown frameset IDs and clamps invalid fields while preserving all valid Fixie/MTB IDs
  const normalized = normalizeBikeConfig({
    frameset: 'removed-legacy-fixie' as unknown as typeof DEFAULT_BIKE_CONFIG.frameset,
    mtbFrameset: 'removed-legacy-mtb' as unknown as typeof DEFAULT_BIKE_CONFIG.mtbFrameset,
    mtbFork: 'rigid-carbon-tapered' as unknown as typeof DEFAULT_BIKE_CONFIG.mtbFork,
    chainSlack: 9,
    mtbChainringTeeth: 99,
  });
  assert.equal(normalized.frameset, 'tsunami-snm100');
  assert.equal(normalized.mtbFrameset, 'elves-nandor');
  assert.equal(normalized.mtbFork, 'enchanted-gravel-27');
  assert.equal(
    normalizeBikeConfig({
      mtbFork: 'rigid-hassns-m5' as unknown as typeof DEFAULT_BIKE_CONFIG.mtbFork,
    }).mtbFork,
    'hassns-rigid-fork'
  );
  assert.equal(
    normalizeBikeConfig({
      mtbFork: 'rigid-3k-utility' as unknown as typeof DEFAULT_BIKE_CONFIG.mtbFork,
    }).mtbFork,
    'kocevlo-gravel-fork'
  );
  assert.equal(normalized.chainSlack, 1);
  assert.equal(normalized.mtbChainringTeeth, DEFAULT_BIKE_CONFIG.mtbChainringTeeth);

  for (const fs of FRAMESETS) {
    assert.equal(normalizeBikeConfig({ frameset: fs.id }).frameset, fs.id);
  }
  for (const mfs of MTB_FRAMESETS) {
    assert.equal(normalizeBikeConfig({ mtbFrameset: mfs.id }).mtbFrameset, mfs.id);
  }

  // Default saved builds seed Tsunami SNM100 49/15 and ELVES Nandor 42T 29er stock presets
  const defaults = createDefaultSavedBuilds(1000);
  assert.equal(defaults.length, 2);
  assert.equal(defaults[0].category, 'fixie');
  assert.equal(defaults[0].name, 'Tsunami SNM100 · 49/15');
  assert.equal(defaults[1].category, 'mtb');
  assert.equal(defaults[1].name, 'ELVES Nandor 27.5 · 42T 29er');
  assert.equal(getSavedBuildLoadability(defaults[0], false).loadable, true);
  assert.equal(getSavedBuildLoadability(defaults[0], true).loadable, false);
  assert.equal(getSavedBuildLoadability(defaults[1], true).loadable, true);

  // Create custom Fixie build (blank name falls back to suggested name)
  const customFixie = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    category: 'fixie',
    frameset: 'tsunami-snm100',
    wheelset: 'dual-disc',
    gearRatioId: '53x14',
    frameColor: '#2563eb',
    accentColor: '#06b6d4',
  });
  assert.ok(suggestBuildName(customFixie).includes('53/14'));
  assert.ok(describeBikeBuild(customFixie).includes('53/14'));
  const created1 = createSavedBuild(defaults, '  Manila Crit Blue  ', customFixie, 2000);
  assert.equal(created1.saved.name, 'Manila Crit Blue');
  assert.equal(created1.saved.category, 'fixie');
  assert.equal(created1.builds.length, 3);
  assert.equal(areBikeConfigsEqual(created1.saved.config, customFixie), true);

  // Unrelated MTB field tweak does not break Fixie build equality matching
  const fixieWithUnrelatedMtbEdit = { ...customFixie, mtbChainringTeeth: 42 };
  assert.equal(areBikeConfigsEqual(created1.saved.config, fixieWithUnrelatedMtbEdit), true);
  assert.equal(
    findMatchingSavedBuild(created1.builds, customFixie, created1.saved.id)?.id,
    created1.saved.id
  );

  // Create custom MTB build with factory fade swatch inspection
  const customMtb = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    category: 'mtb',
    mtbFrameset: 'elves-nandor',
    mtbWheelSize: '27.5er',
    mtbChainringTeeth: 40,
    mtbCustomPaint: false,
    accentColor: '#f59e0b',
  });
  assert.equal(getBuildDisplayColors(customMtb).frameHex, '#e6e8ec');
  const created2 = createSavedBuild(created1.builds, '', customMtb, 3000);
  assert.ok(created2.saved.name.includes('40T'));
  assert.equal(created2.saved.category, 'mtb');

  // Update / Overwrite an existing saved build converts cleanly and updates timestamp
  const updated = updateSavedBuild(
    created2.builds,
    created1.saved.id,
    { ...customFixie, frameColor: '#059669' },
    undefined,
    4000
  );
  const updatedSlot = updated.find((b) => b.id === created1.saved.id)!;
  assert.equal(updatedSlot.config.frameColor, '#059669');
  assert.equal(updatedSlot.updatedAt, 4000);

  // Rename and Delete
  const renamed = renameSavedBuild(updated, created1.saved.id, 'Emerald Manila Animal', 5000);
  assert.equal(renamed.find((b) => b.id === created1.saved.id)?.name, 'Emerald Manila Animal');
  const deleted = deleteSavedBuild(renamed, created1.saved.id);
  assert.equal(deleted.some((b) => b.id === created1.saved.id), false);

  // Roundtrip normalization deduplicates IDs and drops malformed items
  const roundtripped = normalizeSavedBuilds([
    ...deleted,
    { ...deleted[0] },
    null,
    'invalid',
  ]);
  assert.equal(roundtripped.length, deleted.length + 1);
  assert.notEqual(roundtripped[0].id, roundtripped[roundtripped.length - 1].id);
});

test('Machined cogs, chainrings, and crank spiders use tapered bicycle gear teeth instead of cubes', () => {
  const pitchR = getChainringRadius(49);
  const profile = sampleSprocketProfilePoints(49, pitchR, 0.0056, false);

  assert.equal(profile.points.length, 49 * 7);
  assert.ok(profile.rValley < profile.rRoot);
  assert.ok(profile.rRoot < pitchR);
  assert.ok(pitchR < profile.rShoulder);
  assert.ok(profile.rShoulder < profile.rTip);

  // Verify each tooth tapers from root to tip (not a square block/cube)
  const pRootL = profile.points[1];
  const pTipL = profile.points[3];
  const pTipR = profile.points[4];
  const pRootR = profile.points[6];
  const rootChord = Math.hypot(pRootR.x - pRootL.x, pRootR.y - pRootL.y);
  const tipChord = Math.hypot(pTipR.x - pTipL.x, pTipR.y - pTipL.y);
  assert.ok(tipChord < rootChord * 0.45, `Expected tapered tip chord < 45% of root, got ${tipChord}/${rootChord}`);

  // Build actual Three.js geometries for Fixie cog (15T), chainring (49T), MTB cassette (32T), and spider arm
  const cogGeo = buildMachinedSprocketGeometry({
    teeth: 15,
    pitchRadius: getCogRadius(15),
    thickness: 0.0034,
    innerRadius: 0.0155,
    cutouts: { count: 5, innerRadius: 0.019, outerRadius: getCogRadius(15) - 0.0042 },
    bevel: true,
  });
  cogGeo.computeBoundingBox();
  assert.ok((cogGeo.getAttribute('position')?.count ?? 0) > 200);
  const cogSize = cogGeo.boundingBox!.max.y - cogGeo.boundingBox!.min.y;
  assert.ok(cogSize > getCogRadius(15) * 2);
  cogGeo.dispose();

  const cassetteGeo = buildMachinedSprocketGeometry({
    teeth: 32,
    pitchRadius: getCogRadius(32),
    thickness: 0.0022,
    innerRadius: 0.0155,
    cutouts: { count: 6, innerRadius: 0.0195, outerRadius: getCogRadius(32) - 0.0055 },
    bevel: true,
  });
  assert.ok((cassetteGeo.getAttribute('position')?.count ?? 0) > 400);
  cassetteGeo.dispose();

  const spiderGeo = buildTaperedSpiderArmGeometry(0.08, 0.026, 0.013, 0.0058, 0.005, true);
  spiderGeo.computeBoundingBox();
  assert.ok((spiderGeo.boundingBox?.max.y ?? 0) > 0.075);
  assert.ok(Math.abs(spiderGeo.boundingBox!.min.x + spiderGeo.boundingBox!.max.x) < 1e-4);
  spiderGeo.dispose();
});

test('Environment atmosphere toggles night lights 17:30-05:30, weather physics modifiers, and 0.6 speed calibration', () => {
  // Lights ON strictly between 17:30 (1050) and 05:30 (330)
  assert.equal(isNightLightsActive(17 * 60 + 29), false);
  assert.equal(isNightLightsActive(17 * 60 + 30), true);
  assert.equal(isNightLightsActive(22 * 60 + 30), true);
  assert.equal(isNightLightsActive(5 * 60 + 30), true);
  assert.equal(isNightLightsActive(5 * 60 + 31), false);

  const rainNight = computeEnvironmentAtmosphere('alleycat', 22 * 60 + 30, 'rain');
  assert.equal(rainNight.nightLights, true);
  assert.ok(rainNight.wetRoad01 > 0.8);

  const rainMod = computeWeatherPhysics('rain', 0);
  assert.ok(rainMod.skidGripMult < 0.7);
  assert.ok(rainMod.brakeForceMult < 0.8);

  const hotMod = computeWeatherPhysics('sunny-hot', 0);
  assert.ok(hotMod.staminaDrainMult > 1.15);
  assert.ok(hotMod.staminaRecoverMult < 1.0);

  const windMod = computeWeatherPhysics('windy', 0);
  assert.ok(windMod.windDuck01 > 0.5);
  assert.ok(windMod.effectiveWindIntensity01 >= 0.85);

  // Calibrated conversion: 50/3.6 world m/s (old 50 km/h) -> 30.0 display km/h
  assert.equal(SPEED_CALIBRATION_RATIO, 0.6);
  const old50Mps = 50 / 3.6;
  assert.ok(Math.abs(convertWorldMpsToDisplayKmh(old50Mps) - 30) < 1e-6);
  assert.ok(Math.abs(convertDisplayKmhToWorldMps(48) - 48 / (3.6 * 0.6)) < 1e-6);

  // Unified speed profile: Fixie coast=48 km/h, sprint within 52..65 km/h
  const fixieSlow = computeCalibratedSpeedProfile({
    category: 'fixie',
    gearRatioId: '48x16',
    cranksetId: 'classic-fluted',
    mtbCranksetId: 'mtb-ixf',
    mtbChainringTeeth: 32,
    speedSkill: 0,
  });
  const fixieFast = computeCalibratedSpeedProfile({
    category: 'fixie',
    gearRatioId: '55x13',
    cranksetId: 'cybrei-carbon',
    mtbCranksetId: 'mtb-shimano-slx',
    mtbChainringTeeth: 42,
    speedSkill: 30,
  });
  assert.equal(fixieSlow.coastTargetKmh, 48);
  assert.ok(fixieSlow.sprintTopKmh >= 52 && fixieSlow.sprintTopKmh <= 65);
  assert.ok(Math.abs(fixieFast.sprintTopKmh - 65) < 1e-6);
});

test('3D Custom Frame Builder supports cube/cylinder/sphere/cone/torus/capsule figures on frame & wheels plus fitment', () => {
  // Custom frameset + fitment preserved cleanly through normalizeBikeConfig
  const customCfg = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    frameset: 'custom',
    customFrameId: 'proto-1',
    fitment: {
      ...DEFAULT_BIKE_CONFIG.fitment,
      frameX: 0.02,
      frameY: -0.01,
      frameZ: 0.03,
      frontWheelX: 0.015,
      frontWheelY: 0,
      frontWheelZ: -0.04,
      rearWheelX: 0,
      rearWheelY: 0.01,
      rearWheelZ: 0.99, // clamps to max 0.25
      crankX: 0,
      crankY: 0,
      crankZ: 0,
      saddleX: 0,
      saddleY: 0.12,
      saddleZ: -0.02,
    },
  });
  assert.equal(customCfg.frameset, 'custom');
  assert.equal(customCfg.fitment.saddleY, 0.12);
  assert.equal(customCfg.fitment.saddleZ, -0.02);
  assert.equal(customCfg.customFrameId, 'proto-1');
  assert.equal(customCfg.fitment.frontWheelZ, -0.04);
  assert.equal(customCfg.fitment.rearWheelZ, 0.25);

  // Create and duplicate 3D primitives attached to frame and wheels
  const frameCube = createCustomPrimitive('box', 'frame', 0, 1000);
  const wheelTorus = createCustomPrimitive('torus', 'frontWheel', 1, 2000);
  const rearCylinder = createCustomPrimitive('cylinder', 'rearWheel', 2, 3000);
  assert.equal(frameCube.parentPart, 'frame');
  assert.equal(wheelTorus.parentPart, 'frontWheel');
  assert.deepEqual(wheelTorus.transform.pos, [0, 0, 0]);
  assert.equal(rearCylinder.parentPart, 'rearWheel');

  const dup = duplicateCustomPrimitive(frameCube, 4000);
  assert.notEqual(dup.id, frameCube.id);
  assert.ok(dup.transform.pos[0] > frameCube.transform.pos[0]);

  // Primitive transform normalization clamps outliers safely
  const clampedTx = normalizePrimitiveTransform({
    pos: [5, -5, 0.2],
    scale: [0.001, 20, 1.5],
    rot: [360, -360, 45],
  });
  assert.deepEqual(clampedTx.pos, [1.25, -1.25, 0.2]);
  assert.deepEqual(clampedTx.scale, [0.08, 6.0, 1.5]);
  assert.deepEqual(clampedTx.rot, [180, -180, 45]);

  // Normalize full custom frame with primitives + duplicate IDs
  const baseFrame = createDefaultCustomFrame('Blender Track', 5000);
  const normalizedFrames = normalizeCustomFrames([
    {
      ...baseFrame,
      primitives: [frameCube, wheelTorus, { ...wheelTorus }, { shape: 'invalid-shape' as unknown as 'box' }],
    },
  ]);
  assert.equal(normalizedFrames.length, 1);
  assert.equal(normalizedFrames[0].primitives.length, 4);
  assert.notEqual(normalizedFrames[0].primitives[1].id, normalizedFrames[0].primitives[2].id);
  assert.equal(normalizedFrames[0].primitives[3].shape, 'box');

  // Verify every primitive shape constructs valid non-empty Three.js BufferGeometry
  for (const opt of PRIMITIVE_SHAPE_OPTIONS) {
    const geo = buildPrimitiveGeometry(opt.shape);
    const posAttr = geo.getAttribute('position');
    assert.ok((posAttr?.count ?? 0) >= 24, `Expected valid geometry for ${opt.shape}`);
    geo.dispose();
  }
});

test('Fixed-pitch chain layout adds/removes links when crankset or rear wheel moves without stretching', () => {
  const shortLoop = buildChainLoopGeometry(-0.02, 0.275, 0.095, 0.32, 0.34, 0.032);
  const stockLoop = buildChainLoopGeometry(-0.02, 0.275, 0.095, 0.42, 0.34, 0.032);
  const longLoop = buildChainLoopGeometry(-0.08, 0.275, 0.095, 0.48, 0.34, 0.032);

  const shortLayout = computeFixedPitchChainLayout(shortLoop.totalLength, FIXED_CHAIN_LINK_PITCH);
  const stockLayout = computeFixedPitchChainLayout(stockLoop.totalLength, FIXED_CHAIN_LINK_PITCH);
  const longLayout = computeFixedPitchChainLayout(longLoop.totalLength, FIXED_CHAIN_LINK_PITCH);

  assert.ok(shortLayout.chainLinkCount < stockLayout.chainLinkCount);
  assert.ok(longLayout.chainLinkCount > stockLayout.chainLinkCount);
  // Link pitch remains locked (evenly quantized pairs matching FIXED_CHAIN_LINK_PITCH)
  const actualStockPitch = stockLoop.totalLength / stockLayout.chainLinkCount;
  const actualLongPitch = longLoop.totalLength / longLayout.chainLinkCount;
  assert.ok(Math.abs(actualStockPitch - FIXED_CHAIN_LINK_PITCH) < 0.004);
  assert.ok(Math.abs(actualLongPitch - FIXED_CHAIN_LINK_PITCH) < 0.004);
});

test('Stock framesets and handlebars duplicate cleanly into custom studio designs', () => {
  const clonedFrame = duplicateStockFrameset('tsunami-snm100', undefined, 7000);
  assert.equal(clonedFrame.baseFramesetId, 'tsunami-snm100');
  assert.ok(clonedFrame.id.startsWith('custom-frame-'));
  assert.ok(clonedFrame.name.toLowerCase().includes('tsunami'));

  const clonedBar = duplicateStockHandlebar('bullhorn-1', undefined, 8000);
  assert.equal(clonedBar.baseHandlebarId, 'bullhorn-1');
  assert.equal(clonedBar.gripX, 0.18);
  const dupBar2 = duplicateCustomHandlebarDesign(clonedBar, 9000);
  assert.notEqual(dupBar2.id, clonedBar.id);
  const normBars = normalizeCustomHandlebars([clonedBar, { ...clonedBar }]);
  assert.equal(normBars.length, 2);
  assert.notEqual(normBars[0].id, normBars[1].id);
});

test('Two-wheel road contact places both wheels accurately on sloped road without sinking', () => {
  const playerZ = -10;
  const frontAxleZ = -0.58;
  const rearAxleZ = 0.42;
  const evalContinuousElevationY = (z: number) => -z * 0.12; // 12% slope
  const contact = solveTwoWheelRoadContact({
    playerZ,
    yawAngle: 0,
    frontAxleZ,
    rearAxleZ,
    mapId: 'mountain',
    evalContinuousElevationY,
  });
  // Verify exact ground pitch and support at front and rear axle positions
  const yFrontExpected = evalContinuousElevationY(playerZ + frontAxleZ);
  const yRearExpected = evalContinuousElevationY(playerZ + rearAxleZ);
  const expectedPitch = Math.atan2(yFrontExpected - yRearExpected, rearAxleZ - frontAxleZ);
  assert.ok(Math.abs(contact.pitchRad - expectedPitch) < 1e-3);
  assert.ok(contact.anchorY >= Math.min(yFrontExpected, yRearExpected));
});

test('Manila Alleycat 6-lane highway traffic resolves car-to-car collisions without overlap', () => {
  const cars: HighwayTrafficBody[] = [
    {
      laneIdx: 4,
      x: 4.8,
      z: -40,
      halfLength: 2.35,
      halfWidth: 0.92,
      targetSpeedMps: 0,
      speedMps: 0,
      isStoppedJam: true,
    },
    {
      laneIdx: 4,
      x: 4.8,
      z: -35.8, // trailing behind stopped car in forward -Z lane
      halfLength: 2.35,
      halfWidth: 0.92,
      targetSpeedMps: 12,
      speedMps: 12,
      isStoppedJam: false,
    },
  ];
  for (let i = 0; i < 60; i++) {
    stepHighwayTrafficCollisions(cars, 1 / 60, 0.85);
  }
  const minSafeGap = cars[0].halfLength + cars[1].halfLength + 0.85;
  assert.ok(
    cars[1].z - cars[0].z >= minSafeGap - 0.01,
    `Expected following car to hold bumper gap >= ${minSafeGap}, got ${cars[1].z - cars[0].z}`
  );
  assert.ok(cars[1].speedMps < 1.0, `Expected trailing car to brake in jam, got ${cars[1].speedMps}`);
});

test('CapCut-style 1-30s Montage timeline sorts keyframes by timestamp and interpolates explicitly', () => {
  assert.equal(MAX_MONTAGE_DURATION_SEC, 30);
  assert.equal(clampMontageTotalDuration(99), 30);
  assert.equal(clampMontageTotalDuration(0.1), 1);
  assert.equal(clampMontageTimestamp(22.5, 20), 20);

  assert.equal(clampMontageDof(undefined), 0);
  assert.equal(clampMontageDof(-0.5), 0);
  assert.equal(clampMontageDof(1.5), 1);
  assert.equal(clampMontageDof(0.456), 0.46);

  const timelineKfs: MontageKeyframe[] = [
    { id: 'b', timeSec: 12, x: 12, y: 2, z: -12, yaw: 1, pitch: 0, zoom: 1.5, tilt: 360, dof: 0.8, durationSec: 2, easing: 'linear' },
    { id: 'a', timeSec: 2, x: 0, y: 1, z: 0, yaw: 0, pitch: 0, zoom: 1, tilt: 0, dof: 0, durationSec: 2, easing: 'linear' },
  ];
  const sorted = sortMontageKeyframes(timelineKfs);
  assert.equal(sorted[0].id, 'a');
  assert.equal(sorted[1].id, 'b');

  assert.equal(getTotalMontageDuration(sorted, 20), 20);
  const atMid = sampleMontageAtTime(sorted, 7, 20)!;
  assert.ok(Math.abs(atMid.x - 6) < 1e-6);
  assert.ok(Math.abs((atMid.tilt ?? 0) - 180) < 1e-6, 'Tilt interpolates cleanly across 360°');
  assert.ok(Math.abs((atMid.dof ?? 0) - 0.4) < 1e-6, 'Linear DOF interpolates cleanly at midpoint');
  const atTail = sampleMontageAtTime(sorted, 18, 20)!;
  assert.equal(atTail.x, 12);
  assert.equal(atTail.tilt, 360);
  assert.equal(atTail.dof, 0.8);

  const easedKfs: MontageKeyframe[] = [
    { id: 'k1', timeSec: 0, x: 0, y: 1, z: 0, yaw: 0, pitch: 0, zoom: 1, dof: 0, durationSec: 2, easing: 'easeInOut' },
    { id: 'k2', timeSec: 4, x: 4, y: 1, z: 0, yaw: 0, pitch: 0, zoom: 1, dof: 1.0, durationSec: 4, easing: 'easeIn' },
    { id: 'k3', timeSec: 8, x: 8, y: 1, z: 0, yaw: 0, pitch: 0, zoom: 1, dof: 0.0, durationSec: 4, easing: 'easeOut' },
  ];
  const quarterIn = sampleMontageAtTime(easedKfs, 1, 8)!; // localT = 0.25, easeIn = 0.0625
  assert.ok(Math.abs((quarterIn.dof ?? 0) - 0.0625) < 1e-6, 'Ease In slows DOF ramp at start');
  const quarterOut = sampleMontageAtTime(easedKfs, 5, 8)!; // localT = 0.25, easeOut = 0.4375 -> 1 -> 0 = 0.5625
  assert.ok(Math.abs((quarterOut.dof ?? 0) - 0.5625) < 1e-6, 'Ease Out smoothly decelerates DOF back down');
});

test('All Fixie and MTB framesets produce authentic distinct geometry specs and 3-decimal builder transforms', () => {
  const shukaku = getFixieFrameGeometry('shukaku-pursuit');
  const tsunami = getFixieFrameGeometry('tsunami-snm100');
  const tokyo = getFixieFrameGeometry('dosnoventa-tokyo');
  const look564 = getFixieFrameGeometry('look-564-mondrian');

  assert.ok(shukaku.topTubeFrontY < shukaku.seatClusterY - 0.11, 'Pizz Shukaku has aggressive lo-pro forward pursuit slope');
  assert.equal(shukaku.hasRearCutout, true);
  assert.ok(Math.abs(tsunami.topTubeFrontY - tsunami.seatClusterY) < 0.02, 'Tsunami SNM100 has classic level horizontal top tube');
  assert.equal(tsunami.hasRearCutout, false);
  assert.equal(tokyo.isCarbonWeave, true);
  assert.equal(tokyo.hasMonocoqueGusset, true);
  assert.equal(tokyo.hasRearCutout, true);
  assert.equal(look564.hasMonocoqueGusset, true);

  const elves = getMtbFrameGeometry('elves-nandor', '29er');
  const mountainpeak = getMtbFrameGeometry('mountainpeak-everest', '29er');
  const tanke = getMtbFrameGeometry('tanke-tk5', '29er');

  assert.ok(elves.topTubeArchY > 0.015, 'ELVES Nandor has pronounced arched carbon top tube');
  assert.equal(mountainpeak.hasHydroformedHeadBox, true);
  assert.equal(mountainpeak.droppedSeatstays, true);
  assert.ok(mountainpeak.topTubeArchY < 0.005, 'Mountainpeak Everest has straight hydroformed top tube');
  assert.equal(tanke.hasHeadGussetWeb, true);
  assert.equal(tanke.droppedSeatstays, true);
  assert.ok(tanke.seatClusterY < elves.seatClusterY - 0.03, 'Tanke TK5 has lower aggressive sloping seat cluster');

  // 3-decimal transform values remain exact across frame tube, primitive, and handlebar normalization
  const tubeTx = normalizeTubeTransform({
    pos: [0.125, -0.037, 0.249],
    rot: [12.345, -45.678, 0.125],
    scale: [1.125, 0.875, 1.375],
  });
  assert.deepEqual(tubeTx.pos, [0.125, -0.037, 0.249]);
  assert.deepEqual(tubeTx.rot, [12.345, -45.678, 0.125]);
  assert.deepEqual(tubeTx.scale, [1.125, 0.875, 1.375]);

  const primTx = normalizePrimitiveTransform({
    pos: [-0.333, 0.777, 0.125],
    rot: [135.375, -120.125, 45.625],
    scale: [2.125, 0.375, 1.625],
  });
  assert.deepEqual(primTx.pos, [-0.333, 0.777, 0.125]);
  assert.deepEqual(primTx.rot, [135.375, -120.125, 45.625]);
  assert.deepEqual(primTx.scale, [2.125, 0.375, 1.625]);

  const customBars = normalizeCustomHandlebars([
    {
      id: 'precision-bar',
      name: 'Precision Bar',
      barTransform: tubeTx,
      gripX: 0.215,
      gripOffsetY: -0.035,
      gripOffsetZ: -0.115,
      pitchBias: 0.125,
    },
  ]);
  assert.deepEqual(customBars[0].barTransform, tubeTx);
});

test('Tsunami SNM100 GLB colorways normalize, describe, and compare properly', () => {
  assert.equal(TSUNAMI_COLORWAYS.length, 5);
  assert.deepEqual(
    TSUNAMI_COLORWAYS.map((c) => c.nodeName),
    ['RED', 'PURPLE', 'WHITE', 'ROSE PINK', 'BLACK']
  );

  const normalized = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    frameset: 'tsunami-snm100',
    tsunamiColorway: 'rose-pink',
  });
  assert.equal(normalized.tsunamiColorway, 'rose-pink');

  const fallback = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    frameset: 'tsunami-snm100',
    tsunamiColorway: 'invalid-color' as any,
  });
  assert.equal(fallback.tsunamiColorway, DEFAULT_BIKE_CONFIG.tsunamiColorway);

  const desc = describeBikeBuild(normalized);
  assert.match(desc, /Rose Pink/);

  const redCfg = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    frameset: 'tsunami-snm100',
    tsunamiColorway: 'red',
  });
  assert.equal(areBikeConfigsEqual(normalized, redCfg), false);
  assert.equal(areBikeConfigsEqual(normalized, { ...normalized }), true);
});

test('SkidRibbonBuffer draws one continuous stitched ribbon that stays anchored in world space during turns', () => {
  const ribbon = new SkidRibbonBuffer({
    maxQuads: 64,
    halfWidth: 0.03,
    minStepDist: 0.08,
    yOffset: 0.018,
  });

  // First point starts stroke without emitting a loose ruler quad
  assert.equal(ribbon.addPoint(0, 0, 0), false);
  assert.equal(ribbon.totalQuadsWritten, 0);

  // Move forward along -Z then curve strongly right (+X) as if turning/whipping
  assert.equal(ribbon.addPoint(0, 0, -0.5), true);
  assert.equal(ribbon.totalQuadsWritten, 1);

  // Snapshot quad 0 vertices before turning
  const quad0Before = Array.from(ribbon.positions.slice(0, 18));

  assert.equal(ribbon.addPoint(0.25, 0, -0.9), true);
  assert.equal(ribbon.addPoint(0.75, 0, -1.2), true);
  assert.equal(ribbon.totalQuadsWritten, 3);

  // Earlier quad vertices must remain completely stationary when subsequent turning points are added
  const quad0After = Array.from(ribbon.positions.slice(0, 18));
  assert.deepEqual(quad0After, quad0Before);

  // Adjacent quads must stitch edge-to-edge (quad 1's L0, R0 match quad 0's L1, R1)
  const q0L1 = [ribbon.positions[6], ribbon.positions[7], ribbon.positions[8]];
  const q0R1 = [ribbon.positions[12], ribbon.positions[13], ribbon.positions[14]];
  const q1L0 = [ribbon.positions[18], ribbon.positions[19], ribbon.positions[20]];
  const q1R0 = [ribbon.positions[21], ribbon.positions[22], ribbon.positions[23]];
  assert.deepEqual(q1L0, q0L1);
  assert.deepEqual(q1R0, q0R1);

  // Ending stroke and starting a new stroke far away must not bridge across
  ribbon.endStroke();
  assert.equal(ribbon.addPoint(-4.0, 0, -5.0), false);
  assert.equal(ribbon.addPoint(-4.0, 0, -5.4), true);
  assert.equal(ribbon.totalQuadsWritten, 4);

  const q3L0Z = ribbon.positions[3 * 18 + 2];
  assert.ok(Math.abs(q3L0Z - -5.0) < 0.001, 'new stroke starts cleanly at new location without connecting to previous skid');
});

test('Saddle & seatpost ride height and seatpost bottom clamp normalize, clamp, and compare cleanly', () => {
  const raised = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    fitment: {
      ...DEFAULT_BIKE_CONFIG.fitment,
      saddleY: 0.22,
      saddleZ: 0.04,
      seatpostBaseY: -0.04,
      seatpostBaseZ: 0.03,
    },
  });
  const slammed = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    fitment: {
      ...DEFAULT_BIKE_CONFIG.fitment,
      saddleY: -0.99, // clamps to -0.25
      seatpostBaseZ: 0.99, // clamps to 0.25
    },
  });

  assert.equal(raised.fitment.saddleY, 0.22);
  assert.equal(raised.fitment.saddleZ, 0.04);
  assert.equal(raised.fitment.seatpostBaseY, -0.04);
  assert.equal(raised.fitment.seatpostBaseZ, 0.03);
  assert.equal(slammed.fitment.saddleY, -0.25);
  assert.equal(slammed.fitment.seatpostBaseZ, 0.25);
  assert.equal(areBikeConfigsEqual(raised, slammed), false);
  assert.equal(areBikeConfigsEqual(raised, { ...raised }), true);

  const shiftedBase = normalizeBikeConfig({
    ...raised,
    fitment: {
      ...raised.fitment,
      seatpostBaseZ: 0.09,
    },
  });
  assert.equal(areBikeConfigsEqual(raised, shiftedBase), false);
});

test('Freecam movement speed supports 0.001 super-slow up to 100 super-fast via log slider and exact number clamping', () => {
  assert.equal(MIN_FREECAM_SPEED, 0.001);
  assert.equal(DEFAULT_FREECAM_SPEED, 1);
  assert.equal(MAX_FREECAM_SPEED, 100);

  // Clamping preserves 0.001 precision and bounds extremes
  assert.equal(clampFreecamSpeed(0.001), 0.001);
  assert.equal(clampFreecamSpeed(0), 0.001);
  assert.equal(clampFreecamSpeed(-5), 0.001);
  assert.equal(clampFreecamSpeed(0.025), 0.025);
  assert.equal(clampFreecamSpeed(1), 1);
  assert.equal(clampFreecamSpeed(500), 100);
  assert.equal(clampFreecamSpeed(Number.NaN), DEFAULT_FREECAM_SPEED);

  // Log-scale slider spans super slow (0.001) to super fast (100) smoothly
  assert.equal(freecamSpeedToSlider(0.001), 0);
  assert.equal(sliderToFreecamSpeed(0), 0.001);

  assert.equal(freecamSpeedToSlider(1), 600);
  assert.equal(sliderToFreecamSpeed(600), 1);

  assert.equal(freecamSpeedToSlider(100), FREECAM_SLIDER_STEPS);
  assert.equal(sliderToFreecamSpeed(FREECAM_SLIDER_STEPS), 100);

  // Intermediate log steps: 0.01 at 20%, 0.1 at 40%, 10 at 80%
  assert.equal(sliderToFreecamSpeed(200), 0.01);
  assert.equal(sliderToFreecamSpeed(400), 0.1);
  assert.equal(sliderToFreecamSpeed(800), 10);
});

test('applySmoothShading enforces flatShading=false across meshes, material arrays, and InstancedMesh and computes smooth normals', () => {
  const root = new THREE.Group();

  // 1. Mesh missing normals (e.g. GLB primitive without NORMAL attribute) with flatShading=true
  const noNormalGeo = new THREE.SphereGeometry(0.5, 8, 6);
  noNormalGeo.deleteAttribute('normal');
  const flatMat = new THREE.MeshStandardMaterial({ flatShading: true });
  const sphereMesh = new THREE.Mesh(noNormalGeo, flatMat);
  root.add(sphereMesh);

  // 2. Non-indexed OBJ-style cylinder soup with split face normals & material array
  const rawCyl = new THREE.CylinderGeometry(0.25, 0.25, 1, 12, 1, true);
  const nonIndexedCyl = rawCyl.toNonIndexed();
  nonIndexedCyl.computeVertexNormals(); // yields flat per-triangle normals because vertices are unshared
  rawCyl.dispose();
  const matA = new THREE.MeshStandardMaterial({ flatShading: true });
  const matB = new THREE.MeshPhysicalMaterial({ flatShading: true });
  const objMesh = new THREE.Mesh(nonIndexedCyl, [matA, matB]);
  root.add(objMesh);

  // 3. InstancedMesh using DodecahedronGeometry (normally flat-faceted)
  const dodeca = new THREE.DodecahedronGeometry(0.4, 0);
  const instMat = new THREE.MeshStandardMaterial({ flatShading: true });
  const instMesh = new THREE.InstancedMesh(dodeca, instMat, 2);
  root.add(instMesh);

  // 4. BoxGeometry with crisp 90-degree faces should switch flatShading=false while keeping crisp box normals
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshStandardMaterial({ flatShading: true });
  const boxMesh = new THREE.Mesh(boxGeo, boxMat);
  root.add(boxMesh);

  applySmoothShading(root);

  assert.equal(flatMat.flatShading, false);
  assert.equal(matA.flatShading, false);
  assert.equal(matB.flatShading, false);
  assert.equal(instMat.flatShading, false);
  assert.equal(boxMat.flatShading, false);

  // Sphere missing normals gained normalized smooth normals
  const sphereNormals = noNormalGeo.getAttribute('normal');
  assert.ok(sphereNormals && sphereNormals.count === noNormalGeo.getAttribute('position').count);
  const nLen = Math.hypot(sphereNormals.getX(0), sphereNormals.getY(0), sphereNormals.getZ(0));
  assert.ok(Math.abs(nLen - 1) < 1e-4);

  // Non-indexed cylinder vertices sharing the same XYZ position now share identical smooth radial normals
  const cylPos = nonIndexedCyl.getAttribute('position');
  const cylNorm = nonIndexedCyl.getAttribute('normal');
  const normalsAtFirstVertex: Array<[number, number, number]> = [];
  const p0x = cylPos.getX(0);
  const p0y = cylPos.getY(0);
  const p0z = cylPos.getZ(0);
  for (let i = 0; i < cylPos.count; i++) {
    if (
      Math.abs(cylPos.getX(i) - p0x) < 1e-4 &&
      Math.abs(cylPos.getY(i) - p0y) < 1e-4 &&
      Math.abs(cylPos.getZ(i) - p0z) < 1e-4
    ) {
      normalsAtFirstVertex.push([cylNorm.getX(i), cylNorm.getY(i), cylNorm.getZ(i)]);
    }
  }
  assert.ok(normalsAtFirstVertex.length >= 2);
  for (const n of normalsAtFirstVertex) {
    assert.ok(Math.abs(n[0] - normalsAtFirstVertex[0][0]) < 1e-4);
    assert.ok(Math.abs(n[1] - normalsAtFirstVertex[0][1]) < 1e-4);
    assert.ok(Math.abs(n[2] - normalsAtFirstVertex[0][2]) < 1e-4);
  }

  // Dodecahedron coincident corners share identical smooth averaged radial normals across adjacent faces
  const dodecaPos = dodeca.getAttribute('position');
  const dodecaNorm = dodeca.getAttribute('normal');
  const d0x = dodecaPos.getX(0);
  const d0y = dodecaPos.getY(0);
  const d0z = dodecaPos.getZ(0);
  const radialLen = Math.hypot(d0x, d0y, d0z);
  const dot =
    (d0x / radialLen) * dodecaNorm.getX(0) +
    (d0y / radialLen) * dodecaNorm.getY(0) +
    (d0z / radialLen) * dodecaNorm.getZ(0);
  assert.ok(dot > 0.95, `Expected smoothed dodecahedron corner normal to point radially, dot=${dot}`);
  let sharedCorners = 0;
  for (let i = 0; i < dodecaPos.count; i++) {
    if (
      Math.abs(dodecaPos.getX(i) - d0x) < 1e-4 &&
      Math.abs(dodecaPos.getY(i) - d0y) < 1e-4 &&
      Math.abs(dodecaPos.getZ(i) - d0z) < 1e-4
    ) {
      sharedCorners++;
      assert.ok(Math.abs(dodecaNorm.getX(i) - dodecaNorm.getX(0)) < 1e-4);
      assert.ok(Math.abs(dodecaNorm.getY(i) - dodecaNorm.getY(0)) < 1e-4);
      assert.ok(Math.abs(dodecaNorm.getZ(i) - dodecaNorm.getZ(0)) < 1e-4);
    }
  }
  assert.ok(sharedCorners >= 3);

  // BoxGeometry 90-degree face normals remain axis-aligned
  const boxNorm = boxGeo.getAttribute('normal');
  assert.equal(Math.abs(boxNorm.getX(0)) + Math.abs(boxNorm.getY(0)) + Math.abs(boxNorm.getZ(0)), 1);

  // ensureSmoothMaterials returns false once already smooth
  assert.equal(ensureSmoothMaterials(flatMat), false);

  // Explicit crease-aware normal helper keeps 90-deg edges sharp while smoothing 45-deg bevels
  const customGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.5, 16);
  const nonIdxCustom = customGeo.toNonIndexed();
  computeSmoothVertexNormals(nonIdxCustom, 75);
  assert.ok(nonIdxCustom.getAttribute('normal'));

  noNormalGeo.dispose();
  nonIndexedCyl.dispose();
  dodeca.dispose();
  boxGeo.dispose();
  customGeo.dispose();
  nonIdxCustom.dispose();
  flatMat.dispose();
  matA.dispose();
  matB.dispose();
  instMat.dispose();
  boxMat.dispose();
});

test('createSafeGlbLoader decodes embedded GLB textures without blob URL errors and renders tsunami-snm100 smoothly', async () => {
  const sampleBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const uri = bytesToDataUri(sampleBytes, 'image/png');
  assert.ok(uri.startsWith('data:image/png;base64,iVBORw0KGgo='));

  const origConsoleError = console.error;
  const errors: string[] = [];
  console.error = (...args: unknown[]) => {
    errors.push(args.map(String).join(' '));
  };

  try {
    const glbFile = readFileSync('public/models/tsunami-snm100.glb');
    const arrayBuffer = glbFile.buffer.slice(glbFile.byteOffset, glbFile.byteOffset + glbFile.byteLength);
    const loader = createSafeGlbLoader();
    const gltf = await loader.parseAsync(arrayBuffer, '');
    applySmoothShading(gltf.scene, { forceRecomputeNormals: true });

    let meshCount = 0;
    let texturedCount = 0;
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        const mat = obj.material as THREE.MeshStandardMaterial;
        assert.equal(mat.flatShading, false);
        if (mat.map) texturedCount++;
      }
    });
    assert.ok(meshCount >= 100, `Expected Tsunami GLB meshes >= 100, got ${meshCount}`);
    assert.ok(texturedCount >= 20, `Expected textured meshes >= 20, got ${texturedCount}`);
    assert.equal(errors.length, 0, `Unexpected loader errors: ${errors.join('; ')}`);
  } finally {
    console.error = origConsoleError;
  }
});
test('Cockpit migration normalizes legacy handlebars/stem/colors and all 5 MediaFire models load smoothly', async () => {
  const migratedDrop = normalizeBikeConfig({ handlebar: 'pista-deep-sprint' } as unknown as Partial<typeof DEFAULT_BIKE_CONFIG>);
  assert.equal(migratedDrop.handlebar, 'dropbar-2-velobike-skat');
  assert.equal(migratedDrop.stem, 'stem-1');

  const migratedObjDrop = normalizeBikeConfig({ handlebar: 'crit-compact-hoods', handlebarColor: '#dc2626' } as unknown as Partial<typeof DEFAULT_BIKE_CONFIG>);
  assert.equal(migratedObjDrop.handlebar, 'dropbar-1');
  assert.equal(migratedObjDrop.handlebarColor, '#dc2626');

  const migratedBullhorn = normalizeBikeConfig({ handlebar: 'aero-pursuit-horns' } as unknown as Partial<typeof DEFAULT_BIKE_CONFIG>);
  assert.equal(migratedBullhorn.handlebar, 'bullhorn-1');

  const migratedTt = normalizeBikeConfig({ handlebar: 'chronos-tt-extensions', stemColor: '#06b6d4' } as unknown as Partial<typeof DEFAULT_BIKE_CONFIG>);
  assert.equal(migratedTt.handlebar, 'ttbar-1');
  assert.equal(migratedTt.stemColor, '#06b6d4');

  const base = normalizeBikeConfig({});
  const diffStemCol = normalizeBikeConfig({ stemColor: '#eab308' });
  assert.equal(areBikeConfigsEqual(base, diffStemCol), false);

  const glbLoader = createSafeGlbLoader();
  const objLoader = new OBJLoader();
  const glbFiles = [
    'public/models/bullhorn-1.glb',
    'public/models/dropbar-2-velobike-skat.glb',
    'public/models/ttbar-1.glb',
  ];
  for (const path of glbFiles) {
    const buf = readFileSync(path);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await glbLoader.parseAsync(ab, '');
    applySmoothShading(gltf.scene, { forceRecomputeNormals: true });
    let count = 0;
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        count++;
        assert.equal((o.material as THREE.MeshStandardMaterial).flatShading, false);
      }
    });
    assert.ok(count >= 1, `Expected meshes in ${path}`);
  }

  for (const objPath of ['public/models/dropbar-1.obj', 'public/models/stem-1.obj']) {
    const text = readFileSync(objPath, 'utf8');
    const group = objLoader.parse(text);
    applySmoothShading(group, { forceRecomputeNormals: true });
    let count = 0;
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        count++;
        assert.ok(o.geometry.getAttribute('normal'), `Missing smooth normals in ${objPath}`);
      }
    });
    assert.ok(count >= 1, `Expected meshes in ${objPath}`);
  }
});

test('Stem placement fitment (stemX/stemY/stemZ) clamps and preserves equality checks', () => {
  const base = normalizeBikeConfig({});
  assert.equal(base.fitment.stemX, 0);
  assert.equal(base.fitment.stemY, 0);
  assert.equal(base.fitment.stemZ, 0);

  const clamped = normalizeBikeConfig({
    fitment: {
      ...base.fitment,
      stemX: 0.9,
      stemY: -0.9,
      stemZ: 0.042,
    },
  });
  assert.equal(clamped.fitment.stemX, 0.25);
  assert.equal(clamped.fitment.stemY, -0.25);
  assert.equal(clamped.fitment.stemZ, 0.042);

  assert.equal(areBikeConfigsEqual(base, clamped), false);
  assert.equal(areBikeConfigsEqual(clamped, normalizeBikeConfig(clamped)), true);
});

test('Tsunami SNM100 removes white fork cylinder across all 5 colorways while preserving frameset & rear bridge', async () => {
  const glbFile = readFileSync('public/models/tsunami-snm100.glb');
  const arrayBuffer = glbFile.buffer.slice(glbFile.byteOffset, glbFile.byteOffset + glbFile.byteLength);
  const loader = createSafeGlbLoader();
  const gltf = await loader.parseAsync(arrayBuffer, '');
  const headTop = new THREE.Vector3(0, 0.85, -0.34);

  for (const cw of TSUNAMI_COLORWAYS) {
    const disposables: Array<{ dispose: () => void }> = [];
    const assembly = createTsunamiGlbAssembly(gltf, cw.id, headTop, disposables);
    assert.ok(assembly, `Expected Tsunami assembly for colorway ${cw.id}`);

    let forkCylinders = 0;
    let forkMeshCount = 0;
    assembly.forkGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) forkMeshCount++;
      const nm = (obj.name || '').toLowerCase();
      if (nm === 'cylinder' || nm.startsWith('cylinder ') || nm.startsWith('cylinder_')) {
        forkCylinders++;
      }
    });
    assert.ok(forkMeshCount >= 2, `Expected fork meshes for ${cw.id}, got ${forkMeshCount}`);
    assert.equal(forkCylinders, 0, `Expected 0 cylinder meshes in forkGroup for ${cw.id}, found ${forkCylinders}`);

    const box = new THREE.Box3();
    let frontFrameCylinders = 0;
    assembly.frameGroup.traverse((obj) => {
      const nm = (obj.name || '').toLowerCase();
      if (nm === 'cylinder' || nm.startsWith('cylinder ') || nm.startsWith('cylinder_')) {
        box.setFromObject(obj);
        if (!box.isEmpty() && box.max.z < -0.5) {
          frontFrameCylinders++;
        }
      }
    });
    assert.equal(
      frontFrameCylinders,
      0,
      `Expected 0 front fork cylinders in frameGroup for ${cw.id}, found ${frontFrameCylinders}`
    );

    for (const d of disposables) {
      d.dispose();
    }
  }
});

test('ELVES Nandor frame GLB and all 3 new MTB fork GLBs parse cleanly and align with MTB geometry', async () => {
  const loader = createSafeGlbLoader();
  const toArrayBuffer = (buf: Buffer): ArrayBuffer =>
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;

  const nandorBuf = readFileSync(`${process.cwd()}/public${NANDOR_FRAME_GLB_URL}`);
  assert.equal(nandorBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const nandorGltf = await new Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>(
    (resolve, reject) => loader.parse(toArrayBuffer(nandorBuf), '', resolve, reject)
  );

  const geo29 = getMtbFrameGeometry('elves-nandor', '29er');
  const disposables: Array<{ dispose: () => void }> = [];
  const mountedNandor = createNandorFrameGlbAssembly(
    nandorGltf,
    geo29.bbY,
    geo29.bbZ,
    disposables,
    false,
    '#e6e8ec'
  );
  let strayPlanes = 0;
  let frameMeshes = 0;
  mountedNandor.frameGroup.traverse((obj) => {
    const nm = (obj.name || '').toLowerCase();
    if (nm === 'plane' || nm.startsWith('plane ') || nm.startsWith('plane_')) {
      strayPlanes++;
    }
    if (obj instanceof THREE.Mesh) frameMeshes++;
  });
  assert.equal(strayPlanes, 0, 'Stray origin Plane meshes must be stripped from Nandor GLB');
  assert.ok(frameMeshes >= 2, `Expected frame + BB cup meshes on Nandor GLB, got ${frameMeshes}`);
  assert.ok(
    Math.abs(mountedNandor.headTopLocalPos.y - geo29.headTopY) < 0.005,
    'Nandor GLB headTop Y matches getMtbFrameGeometry'
  );
  assert.ok(
    Math.abs(mountedNandor.headBotLocalPos.y - geo29.headBotY) < 0.005,
    'Nandor GLB headBot Y matches getMtbFrameGeometry'
  );

  for (const forkId of ['enchanted-gravel-27', 'hassns-rigid-fork', 'kocevlo-gravel-fork'] as const) {
    const url = MTB_FORK_URLS[forkId];
    const fBuf = readFileSync(`${process.cwd()}/public${url}`);
    assert.equal(fBuf.subarray(0, 4).toString('ascii'), 'glTF', `${forkId} GLB header`);
    const fGltf = await new Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => loader.parse(toArrayBuffer(fBuf), '', resolve, reject)
    );
    assert.ok(fGltf.scene.children.length > 0, `${forkId} scene must contain fork geometry`);

    // Verify fork vertex span scales cleanly to target axle distance
    const headBotLocal = new THREE.Vector3(
      0,
      geo29.headBotY - geo29.headTopY,
      geo29.headBotZ - geo29.headTopZ
    );
    const axleLocal = new THREE.Vector3(
      0,
      geo29.axleY - geo29.headTopY,
      geo29.frontAxleZ - geo29.headTopZ
    );
    assert.ok(headBotLocal.distanceTo(axleLocal) > 0.4);
    assert.equal(createMountedMtbForkModel(forkId, headBotLocal, axleLocal, disposables), null);
  }

  for (const d of disposables) d.dispose();
});

test('speed-sensitive steering: sharper and faster at low speeds, narrower radius and slower at high speeds, customizable 35-55 deg', () => {
  assert.equal(clampMaxSteerAngleDeg(undefined), 40);
  assert.equal(clampMaxSteerAngleDeg(20), 35);
  assert.equal(clampMaxSteerAngleDeg(60), 55);
  assert.equal(clampMaxSteerAngleDeg(55), 55);
  assert.equal(clampMaxSteerAngleDeg(42.4), 42);

  const low55 = computeSpeedSensitiveSteeringLaw(2.0, 55);
  const low45 = computeSpeedSensitiveSteeringLaw(2.0, 45);
  const low35 = computeSpeedSensitiveSteeringLaw(2.0, 35);
  const high45 = computeSpeedSensitiveSteeringLaw(24.0, 45);

  assert.ok(low55.maxSteerRad > low45.maxSteerRad, '55 deg setting yields wider low-speed lock than 45 deg');
  assert.ok(low45.maxSteerRad > low35.maxSteerRad, '45 deg setting yields wider low-speed lock than 35 deg');
  assert.ok(low45.maxSteerRad > high45.maxSteerRad * 2.2, 'Low speed permits much sharper steer angle than high speed');
  assert.ok(low45.springK > high45.springK, 'Low speed steering stiffness is snappier than high speed');
  assert.ok(
    low45.maxSteerRateRadPerSec > high45.maxSteerRateRadPerSec * 2.0,
    'Low speed steering speed is substantially faster than high speed'
  );
  assert.ok(low45.turnGain > high45.turnGain, 'High speed lowers steering gain for larger turning radius');

  // Dynamic step simulation comparison: low speed reaches a wider angle much faster than high speed
  let lowSteer = 0;
  let lowVel = 0;
  let highSteer = 0;
  let highVel = 0;
  for (let i = 0; i < 12; i++) {
    const rLow = stepBicycleSteering({
      steerInput: 1,
      steerAngle: lowSteer,
      steerVel: lowVel,
      bikeHeading: 0,
      speedMps: 3.0,
      roadCurvatureRate: 0,
      skidIntensity: 0,
      maxSteerAngleDeg: 55,
      dt: 1 / 60,
    });
    lowSteer = rLow.steerAngle;
    lowVel = rLow.steerVel;

    const rHigh = stepBicycleSteering({
      steerInput: 1,
      steerAngle: highSteer,
      steerVel: highVel,
      bikeHeading: 0,
      speedMps: 24.0,
      roadCurvatureRate: 0,
      skidIntensity: 0,
      maxSteerAngleDeg: 55,
      dt: 1 / 60,
    });
    highSteer = rHigh.steerAngle;
    highVel = rHigh.steerVel;
  }
  assert.ok(
    Math.abs(lowSteer) > Math.abs(highSteer) * 2.2,
    `Expected sharper faster low-speed steer (${Math.abs(lowSteer)}) vs high-speed (${Math.abs(highSteer)})`
  );

  const normalized35 = normalizeBikeConfig({ maxSteerAngleDeg: 35 });
  const normalized55 = normalizeBikeConfig({ maxSteerAngleDeg: 55 });
  assert.equal(normalized35.maxSteerAngleDeg, 35);
  assert.equal(normalized55.maxSteerAngleDeg, 55);
  assert.equal(areBikeConfigsEqual(normalized35, normalized55), false);
});

test('solveStandMountTransform keeps front tire 100% flush with ground while lifting rear axle onto stand', () => {
  const fixieMount = solveStandMountTransform({
    axleY: 0.34,
    frontAxleZ: -0.515,
    rearAxleZ: 0.455,
    standLiftM: 0.028,
  });
  assert.ok(Math.abs(fixieMount.frontWheelCenterY - 0.34) < 1e-6, 'Fixie front wheel sits flush at y=0');
  assert.ok(Math.abs(fixieMount.rearWheelCenterY - (0.34 + 0.028)) < 1e-6, 'Fixie rear wheel lifted cleanly into stand');
  assert.ok(fixieMount.pitchRad < 0, 'Stand mount pitches frame slightly nose-down');

  const mtbCustomFit = solveStandMountTransform({
    axleY: 0.368,
    frontAxleZ: -0.58,
    rearAxleZ: 0.47,
    frontWheelOffsetY: 0.04,
    rearWheelOffsetY: -0.02,
    standLiftM: 0.028,
  });
  assert.ok(
    Math.abs(mtbCustomFit.frontWheelCenterY - 0.368) < 1e-6,
    `MTB custom fitment front wheel must still sit flush at ground (${mtbCustomFit.frontWheelCenterY})`
  );
  assert.ok(
    Math.abs(mtbCustomFit.rearWheelCenterY - (0.368 + 0.028)) < 1e-6,
    `MTB custom fitment rear axle must still center in stand (${mtbCustomFit.rearWheelCenterY})`
  );
});

test('Stock Tsunami SNM100 and ELVES Nandor builds match MediaFire specs and isolate edits across categories', () => {
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.category, 'fixie');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.frameset, 'tsunami-snm100');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.wheelset, 'trispoke-disc');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.crankset, 'cybrei-carbon');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.gearRatioId, '49x15');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.tsunamiColorway, 'red');
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.fitment.saddleY, 0.176);
  assert.equal(DEFAULT_FIXIE_STOCK_CONFIG.fitment.stemY, -0.032);

  assert.equal(DEFAULT_MTB_STOCK_CONFIG.category, 'mtb');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbFrameset, 'elves-nandor');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbFork, 'kocevlo-gravel-fork');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbCrankset, 'mtb-sram-sx');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbWheelSize, '29er');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbWheelset, 'mtb-ffwd-carbon');
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.mtbChainringTeeth, 42);
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.fitment.frontWheelY, 0.139);
  assert.equal(DEFAULT_MTB_STOCK_CONFIG.fitment.forkScaleY, 0.642);

  const initialCategoryBuilds = createDefaultCategoryBuilds();
  const editedTsunami = normalizeBikeConfig({
    ...initialCategoryBuilds.fixie,
    frameColor: '#2563eb',
    accentColor: '#22d3ee',
    pedalStyle: 'velcro-straps',
    chainSlack: 0.45,
    maxSteerAngleDeg: 35,
    customHandlebarId: 'edited-fixie-bar',
    fitment: {
      ...initialCategoryBuilds.fixie.fitment,
      saddleY: 0.21,
      stemY: -0.05,
    },
    rider: {
      ...initialCategoryBuilds.fixie.rider,
      jerseyId: 'cyber-cyan-grid',
    },
  });

  // Switching from edited Tsunami (fixie) to MTB leaves MTB stock build completely untouched
  const toMtb = switchBikeCategory(initialCategoryBuilds, editedTsunami, 'mtb');
  assert.equal(toMtb.nextConfig.category, 'mtb');
  assert.equal(toMtb.nextConfig.mtbFrameset, 'elves-nandor');
  assert.equal(toMtb.nextConfig.pedalStyle, DEFAULT_MTB_STOCK_CONFIG.pedalStyle);
  assert.equal(toMtb.nextConfig.accentColor, DEFAULT_MTB_STOCK_CONFIG.accentColor);
  assert.equal(toMtb.nextConfig.chainSlack, DEFAULT_MTB_STOCK_CONFIG.chainSlack);
  assert.equal(toMtb.nextConfig.maxSteerAngleDeg, DEFAULT_MTB_STOCK_CONFIG.maxSteerAngleDeg);
  assert.equal(toMtb.nextConfig.fitment.saddleY, DEFAULT_MTB_STOCK_CONFIG.fitment.saddleY);
  assert.equal(toMtb.nextConfig.fitment.frontWheelY, 0.139);
  assert.equal(toMtb.nextConfig.rider.jerseyId, DEFAULT_MTB_STOCK_CONFIG.rider.jerseyId);
  assert.equal(toMtb.nextConfig.customHandlebarId, DEFAULT_MTB_STOCK_CONFIG.customHandlebarId);

  // Edit MTB and switch back to Fixie: Fixie retains its edits and does not inherit MTB edits
  const editedMtb = normalizeBikeConfig({
    ...toMtb.nextConfig,
    mtbCustomPaint: true,
    frameColor: '#10b981',
    fitment: {
      ...toMtb.nextConfig.fitment,
      frontWheelY: 0.095,
    },
  });
  const backToFixie = switchBikeCategory(toMtb.nextCategoryBuilds, editedMtb, 'fixie');
  assert.equal(backToFixie.nextConfig.category, 'fixie');
  assert.equal(backToFixie.nextConfig.frameColor, '#2563eb');
  assert.equal(backToFixie.nextConfig.pedalStyle, 'velcro-straps');
  assert.equal(backToFixie.nextConfig.fitment.saddleY, 0.21);
  assert.equal(backToFixie.nextConfig.fitment.frontWheelY, DEFAULT_FIXIE_STOCK_CONFIG.fitment.frontWheelY);
  assert.equal(backToFixie.nextConfig.rider.jerseyId, 'cyber-cyan-grid');
  assert.equal(backToFixie.nextCategoryBuilds.mtb.frameColor, '#10b981');
  assert.equal(backToFixie.nextCategoryBuilds.mtb.fitment.frontWheelY, 0.095);
});

test('Bike loading tracker blocks until GLB frameset, GLB fork, and OBJ/GLB cockpit models are loaded', () => {
  // Fixie Tsunami SNM100 requires Tsunami GLB + stem-1 + handlebar model
  const fixieUnloaded = evaluateBikeAssetLoading(DEFAULT_FIXIE_STOCK_CONFIG, {
    tsunamiGlbLoaded: false,
    nandorGlbLoaded: false,
    mtbForkLoaded: {},
    cockpitLoaded: {},
  });
  assert.equal(fixieUnloaded.ready, false);
  assert.equal(fixieUnloaded.loadedCount, 0);
  assert.equal(fixieUnloaded.totalCount, 3);
  assert.ok(fixieUnloaded.pendingLabel.includes('Tsunami SNM100'));

  const fixiePartial = evaluateBikeAssetLoading(DEFAULT_FIXIE_STOCK_CONFIG, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: false,
    mtbForkLoaded: {},
    cockpitLoaded: { 'stem-1': true },
  });
  assert.equal(fixiePartial.ready, false);
  assert.equal(fixiePartial.loadedCount, 2);
  assert.equal(fixiePartial.totalCount, 3);

  const fixieReady = evaluateBikeAssetLoading(DEFAULT_FIXIE_STOCK_CONFIG, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: false,
    mtbForkLoaded: {},
    cockpitLoaded: { 'stem-1': true, 'dropbar-2-velobike-skat': true },
  });
  assert.equal(fixieReady.ready, true);
  assert.equal(fixieReady.progress01, 1);

  // MTB ELVES Nandor + Kocevlo fork requires Nandor GLB + Kocevlo fork GLB + stem-1
  assert.deepEqual(resolveRequiredCockpitModelIds(DEFAULT_MTB_STOCK_CONFIG), ['stem-1']);
  const mtbMissingFork = evaluateBikeAssetLoading(DEFAULT_MTB_STOCK_CONFIG, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: true,
    mtbForkLoaded: { 'kocevlo-gravel-fork': false },
    cockpitLoaded: { 'stem-1': true },
  });
  assert.equal(mtbMissingFork.ready, false);
  assert.equal(mtbMissingFork.loadedCount, 2);
  assert.equal(mtbMissingFork.totalCount, 3);
  assert.ok(mtbMissingFork.pendingLabel.includes('Kocevlo Gravel Fork'));

  const mtbReady = evaluateBikeAssetLoading(DEFAULT_MTB_STOCK_CONFIG, {
    tsunamiGlbLoaded: false,
    nandorGlbLoaded: true,
    mtbForkLoaded: { 'kocevlo-gravel-fork': true },
    cockpitLoaded: { 'stem-1': true },
  });
  assert.equal(mtbReady.ready, true);
  assert.equal(mtbReady.progress01, 1);
});

test('Mobile portrait overlay, automatic landscape fullscreen, Quit unlock, and download fullscreen guard behave accurately', () => {
  // Portrait overlay appears only on mobile/touch devices in portrait orientation
  assert.equal(
    shouldShowPortraitRotateOverlay({ isMobile: true, width: 390, height: 844 }),
    true
  );
  assert.equal(
    shouldShowPortraitRotateOverlay({ isMobile: true, width: 844, height: 390 }),
    false
  );
  assert.equal(
    shouldShowPortraitRotateOverlay({ isMobile: false, width: 600, height: 900 }),
    false
  );

  // Auto-fullscreen triggers in mobile landscape unless user pressed Quit or already fullscreen
  assert.equal(
    shouldAutoEnterFullscreen({
      isMobile: true,
      width: 844,
      height: 390,
      mobileFullscreenEnabled: true,
      userQuitToPortrait: false,
      isFullscreen: false,
      isInIframe: false,
    }),
    true
  );
  assert.equal(
    shouldAutoEnterFullscreen({
      isMobile: true,
      width: 844,
      height: 390,
      mobileFullscreenEnabled: true,
      userQuitToPortrait: false,
      isFullscreen: false,
      isInIframe: true,
    }),
    false
  );
  assert.equal(
    shouldAutoEnterFullscreen({
      isMobile: true,
      width: 844,
      height: 390,
      mobileFullscreenEnabled: true,
      userQuitToPortrait: true,
      isFullscreen: false,
    }),
    false
  );
  assert.equal(
    shouldAutoEnterFullscreen({
      isMobile: true,
      width: 390,
      height: 844,
      mobileFullscreenEnabled: true,
      userQuitToPortrait: false,
      isFullscreen: false,
    }),
    false
  );

  // Download/popup guard remains armed only while desiredFullscreen is true and clears on Quit
  setDesiredFullscreen(false);
  clearFullscreenPopupGuard();
  assert.equal(beginFullscreenPopupGuard(null, 5000), false);
  assert.equal(isFullscreenPopupGuardActive(), false);

  setDesiredFullscreen(true);
  assert.equal(getDesiredFullscreen(), true);
  assert.equal(beginFullscreenPopupGuard(null, 5000), true);
  assert.equal(isFullscreenPopupGuardActive(), true);

  setDesiredFullscreen(false);
  clearFullscreenPopupGuard();
  assert.equal(getDesiredFullscreen(), false);
  assert.equal(isFullscreenPopupGuardActive(), false);
});

test('MTB custom hub enforces 10s max length and applies fast coasting + slowing-down fall-off DSP', () => {
  assert.equal(MAX_CUSTOM_HUB_DURATION_SEC, 10);
  assert.equal(clampCustomHubDurationSec(18.5), 10);
  assert.equal(clampCustomHubDurationSec(-3), 0);
  assert.equal(clampCustomHubDurationSec(6.42), 6.42);

  // Slicing a 25-second clip clamps window cleanly to 10s max
  const slice = clampCustomHubWindow(25, 20);
  assert.equal(slice.durationSec, 10);
  assert.equal(slice.startSec, 15);

  const shortSlice = clampCustomHubWindow(4.2, 1.5);
  assert.equal(shortSlice.startSec, 0);
  assert.equal(shortSlice.durationSec, 4.2);

  // Normalization clamps invalid values and requires customSoundId when mode='custom'
  const fallbackHub = normalizeMtbHubConfig({ mode: 'custom', customSoundId: null, durationSec: 22 });
  assert.equal(fallbackHub.mode, 'stock');
  assert.equal(fallbackHub.durationSec, 10);

  const validCustom = normalizeMtbHubConfig({
    mode: 'custom',
    customSoundId: 'hub-test-1',
    customSoundName: 'Industry Nine Hydra',
    durationSec: 14,
    gain: 3.5,
    referenceSpeedKmh: 28,
  });
  assert.equal(validCustom.mode, 'custom');
  assert.equal(validCustom.durationSec, 10);
  assert.equal(validCustom.gain, 2.0);
  assert.equal(validCustom.referenceSpeedKmh, 28);

  // Fixie or pedaling MTB or stopped bike must mute freehub completely
  const fixieCoast = computeCustomHubDynamicParams({
    isMtb: false,
    isPedaling: false,
    speedMps: 18,
  });
  assert.equal(fixieCoast.active, false);
  assert.equal(fixieCoast.volume, 0);

  const mtbPedaling = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: true,
    speedMps: 18,
  });
  assert.equal(mtbPedaling.active, false);
  assert.equal(mtbPedaling.volume, 0);

  // Fast non-pedaling MTB coasting boosts rate, opens filter, and increases output vs cruise & slowing down
  const fastCoast = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: false,
    speedMps: 28, // ~60.5 km/h calibrated
    gain: 1.0,
    referenceSpeedKmh: 25,
  });
  const midCoast = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: false,
    speedMps: 12, // ~25.9 km/h calibrated
    gain: 1.0,
    referenceSpeedKmh: 25,
  });
  const slowingCoast = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: false,
    speedMps: 2.0, // ~4.3 km/h calibrated
    gain: 1.0,
    referenceSpeedKmh: 25,
  });
  const stoppedCoast = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: false,
    speedMps: 0.1,
    gain: 1.0,
    referenceSpeedKmh: 25,
  });

  assert.equal(fastCoast.active, true);
  assert.equal(midCoast.active, true);
  assert.equal(slowingCoast.active, true);
  assert.equal(stoppedCoast.active, false);

  assert.ok(fastCoast.playbackRate > midCoast.playbackRate && midCoast.playbackRate > slowingCoast.playbackRate);
  assert.ok(fastCoast.lowpassHz > midCoast.lowpassHz && midCoast.lowpassHz > slowingCoast.lowpassHz);
  assert.ok(fastCoast.volume > midCoast.volume && midCoast.volume > slowingCoast.volume);
});

test('Drag Sprint is Fixies-only on a narrow flat seaside strip and releases bike holders cleanly at countdown 0', () => {
  assert.ok(MAPS.some((m) => m.id === 'drag-sprint'));
  assert.equal(DRAG_SPRINT_DISTANCE_METERS, 200);
  assert.equal(DRAG_SPRINT_MAX_FALSE_STARTS, 3);

  // Seaside narrow straight road: 6.4m wide, zero elevation/grade
  const dims = getRoadDims('drag-sprint');
  assert.equal(dims.roadHalfWidth, 3.2);
  assert.equal(dims.downhillLaneCenter, -1.35);
  assert.equal(dims.oncomingLaneCenter, 1.35);
  const seed = createTerrainParams(104729, 'drag-sprint');
  assert.equal(getRoadCenterX(-100, seed), 0);
  assert.equal(getRoadElevationY(-100, seed), 0);
  assert.equal(getRoadGradePercent(-100, seed), 0);

  // Saved MTB builds are blocked when Drag Sprint Fixies-only mode is active
  const savedDefaults = createDefaultSavedBuilds();
  const mtbBuild = savedDefaults.find((b) => b.config.category === 'mtb')!;
  const fixieBuild = savedDefaults.find((b) => b.config.category === 'fixie')!;
  assert.equal(getSavedBuildLoadability(mtbBuild, false, true).loadable, false);
  assert.equal(getSavedBuildLoadability(fixieBuild, false, true).loadable, true);

  // Holder stays holding the bike during countdown, then releases at t=0
  let state = createInitialDragSprintState({
    opponentType: 'bot',
    opponentName: 'Test Bot',
    countdownSec: DRAG_SPRINT_COUNTDOWN_SEC,
  });
  assert.equal(state.stage, 'countdown');
  assert.equal(state.holderReleased, false);
  assert.equal(state.holderReleaseProgress, 0);

  // Advance partway through countdown
  for (let i = 0; i < 15; i++) {
    state = stepDragSprint(state, 0.1).state;
  }
  assert.equal(state.stage, 'countdown');
  assert.equal(state.holderReleased, false);

  // Advance past countdown 0
  let releasedEvent = false;
  for (let i = 0; i < 25; i++) {
    const res = stepDragSprint(state, 0.1);
    state = res.state;
    if (res.holderJustReleased) releasedEvent = true;
    if (state.stage === 'launch') break;
  }
  assert.equal(releasedEvent, true);
  assert.equal(state.stage, 'launch');
  assert.equal(state.holderReleased, true);
});

test('Drag Sprint false starts restart the match and disqualify on 3rd violation; perfect timing wins while missed strokes lag slightly behind', () => {
  // 1. False starts 1 & 2 restart countdown with penalty; 3rd false start awards automatic win to opponent
  let ds = createInitialDragSprintState({ opponentType: 'bot', opponentName: 'Keirin Bot' });
  ds = stepDragSprint(ds, 0.5).state;

  const fs1 = triggerDragSprintAction(ds, 'any');
  assert.equal(fs1.event, 'false-start-restart');
  assert.equal(fs1.state.falseStarts, 1);
  assert.equal(fs1.state.stage, 'countdown');
  assert.equal(fs1.state.playerDistMeters, 0);

  const fs2 = triggerDragSprintAction(fs1.state, 'left');
  assert.equal(fs2.event, 'false-start-restart');
  assert.equal(fs2.state.falseStarts, 2);

  const fs3 = triggerDragSprintAction(fs2.state, 'any');
  assert.equal(fs3.event, 'false-start-dq');
  assert.equal(fs3.state.falseStarts, 3);
  assert.equal(fs3.state.stage, 'finished');
  assert.equal(fs3.state.winner, 'opponent');
  assert.equal(fs3.state.winReason, 'false-start-dq');

  // 2. Perfect timing run vs Bot -> beats the bot to 200m
  let perfectRun = createInitialDragSprintState({ opponentType: 'bot', countdownSec: 0.2 });
  for (let i = 0; i < 3; i++) perfectRun = stepDragSprint(perfectRun, 0.1).state;
  assert.equal(perfectRun.stage, 'launch');
  perfectRun = triggerDragSprintAction(perfectRun, 'any').state;
  assert.equal(perfectRun.stage, 'racing');

  for (let step = 0; step < 3000 && perfectRun.stage !== 'finished'; step++) {
    perfectRun = stepDragSprint(perfectRun, 0.016).state;
    const p = perfectRun.activePrompt;
    if (p && p.progress01 >= p.perfectMin01 && p.progress01 <= p.perfectMax01) {
      const hit = triggerDragSprintAction(perfectRun, p.side);
      assert.equal(hit.event, 'stroke-perfect');
      perfectRun = hit.state;
    }
  }
  assert.equal(perfectRun.stage, 'finished');
  assert.equal(perfectRun.winner, 'player');
  assert.ok(perfectRun.perfectCount >= 5);

  // 3. Missed-strokes run -> loses ground and finishes slightly behind the bot
  let missRun = createInitialDragSprintState({ opponentType: 'bot', countdownSec: 0.2 });
  for (let i = 0; i < 3; i++) missRun = stepDragSprint(missRun, 0.1).state;
  missRun = triggerDragSprintAction(missRun, 'any').state;

  for (let step = 0; step < 3000 && missRun.stage !== 'finished'; step++) {
    missRun = stepDragSprint(missRun, 0.016).state;
  }
  assert.equal(missRun.stage, 'finished');
  assert.equal(missRun.winner, 'opponent');
  assert.ok(missRun.missCount > 0);
  assert.ok(missRun.playerDistMeters < DRAG_SPRINT_DISTANCE_METERS);

  // Drag Sprint progression tracking
  const winAward = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'drag-sprint',
    distanceMeters: 200,
    score: 2500,
    reason: 'finish',
    dragWinner: 'player',
    dragPlayerTimeSec: 14.32,
  });
  assert.equal(winAward.rankPointsEarned, 160);
  assert.equal(winAward.nextProgression.raceWins, 1);
  assert.equal(winAward.nextProgression.dsRaces, 1);
  assert.equal(winAward.nextProgression.dsWins, 1);
  assert.equal(winAward.nextProgression.dsLosses, 0);
  assert.equal(winAward.nextProgression.dsBestTimeSec, 14.32);

  const lossAward = awardProgressionFromRun(winAward.nextProgression, {
    mapId: 'drag-sprint',
    distanceMeters: 196,
    score: 1400,
    reason: 'finish',
    dragWinner: 'opponent',
    dragPlayerTimeSec: 15.1,
  });
  assert.equal(lossAward.nextProgression.dsRaces, 2);
  assert.equal(lossAward.nextProgression.dsWins, 1);
  assert.equal(lossAward.nextProgression.dsLosses, 1);
  assert.equal(lossAward.nextProgression.dsBestTimeSec, 14.32);
});

test('First-person FOV clamping respects bounds and defaults, and drag-to-look persists without snap-back while clamping pitch', () => {
  assert.equal(DEFAULT_SETTINGS.firstPersonFov, FIRST_PERSON_FOV_DEFAULT);
  assert.equal(clampFirstPersonFov(Number.NaN), FIRST_PERSON_FOV_DEFAULT);
  assert.equal(clampFirstPersonFov(20), FIRST_PERSON_FOV_MIN);
  assert.equal(clampFirstPersonFov(180), FIRST_PERSON_FOV_MAX);
  assert.equal(clampFirstPersonFov(94.6), 95);

  // Dragging updates yaw/pitch and releasing (dx=0, dy=0) stays locked at the last looked orientation
  const firstDrag = applyFirstPersonLookDrag({ yaw: 0, pitch: 0, dx: 120, dy: -60 });
  assert.ok(firstDrag.yaw < 0);
  assert.ok(firstDrag.pitch > 0);

  const afterRelease = applyFirstPersonLookDrag({ yaw: firstDrag.yaw, pitch: firstDrag.pitch, dx: 0, dy: 0 });
  assert.equal(afterRelease.yaw, firstDrag.yaw);
  assert.equal(afterRelease.pitch, firstDrag.pitch);

  // Cumulative drags accumulate yaw freely (full 360 look) while pitch is clamped within limits
  const extremeUp = applyFirstPersonLookDrag({ yaw: afterRelease.yaw, pitch: afterRelease.pitch, dx: -500, dy: -2000 });
  assert.equal(extremeUp.pitch, FIRST_PERSON_PITCH_LIMIT_RAD);
  assert.ok(extremeUp.yaw > afterRelease.yaw);

  const extremeDown = applyFirstPersonLookDrag({ yaw: extremeUp.yaw, pitch: extremeUp.pitch, dx: 0, dy: 5000 });
  assert.equal(extremeDown.pitch, -FIRST_PERSON_PITCH_LIMIT_RAD);
});

test('LocalAccountStore removes the 100-account cap, creates accounts without codes, and persists DS stats in local files', async () => {
  assert.equal(BETA_MAX_ACCOUNTS, 0);
  const tempDir = mkdtempSync(path.join(tmpdir(), 'brakeless-accounts-'));
  const storePath = path.join(tempDir, 'accounts.json');

  try {
    const store = new LocalAccountStore(storePath);
    assert.equal(store.getBetaStatus().maxAccounts, 0);
    assert.equal(store.getBetaStatus().betaFull, false);

    // 1. Register player 1 with just username + password (no Beta Code issued)
    const r1 = await store.registerAccount({ username: 'Kiyoshi', password: 'secret-pass-1' });
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    assert.equal(r1.account.betaSlot, 2);
    assert.equal(r1.account.betaCode, '');
    assert.equal(r1.betaStatus.betaFull, false);

    // Raw file must exist locally and never contain plaintext password
    const rawJson = readFileSync(storePath, 'utf8');
    assert.equal(rawJson.includes('secret-pass-1'), false);

    // Duplicate username blocked
    const dup = await store.registerAccount({ username: 'kiyoshi', password: 'other-password' });
    assert.equal(dup.ok, false);

    // 2. Register more than 100 accounts without hitting any 100-player cap
    for (let i = 2; i <= 105; i++) {
      const reg = await store.registerAccount({
        username: `RiderLimit${i}`,
        password: `secret-pass-${i}`,
      });
      assert.equal(reg.ok, true);
      if (!reg.ok) return;
      assert.equal(reg.account.betaCode, '');
      assert.equal(reg.betaStatus.betaFull, false);
    }
    assert.equal(store.getBetaStatus().totalAccounts >= 106, true);
    assert.equal(store.getBetaStatus().betaFull, false);

    // 3. Sign in requires username + password only (no code required for normal players)
    const wrongPass = store.loginAccount({
      username: 'Kiyoshi',
      password: 'bad-password',
    });
    assert.equal(wrongPass.ok, false);

    const goodLogin = store.loginAccount({
      username: 'Kiyoshi',
      password: 'secret-pass-1',
    });
    assert.equal(goodLogin.ok, true);

    // 4. Save DS stats and verify persistence across a fresh store instance (e.g. remix / restart)
    const saved = await store.saveAccountProgress(r1.account.id, {
      bestScore: 4200,
      progression: {
        ...r1.account.progression,
        rankPoints: 320,
        dsRaces: 3,
        dsWins: 2,
        dsLosses: 1,
        dsBestTimeSec: 13.85,
      },
    });
    assert.ok(saved);
    assert.equal(saved.progression.dsWins, 2);

    const reloadedStore = new LocalAccountStore(storePath);
    const reloaded = reloadedStore.getAccountById(r1.account.id);
    assert.ok(reloaded);
    assert.equal(reloaded.bestScore, 4200);
    assert.equal(reloaded.progression.dsWins, 2);
    assert.equal(reloaded.progression.dsBestTimeSec, 13.85);

    assert.equal(reloadedStore.listAllAccounts().length, 106);
    const board = reloadedStore.getDsLeaderboard();
    assert.equal(board.length, 25);
    assert.equal(reloadedStore.getDsLeaderboard(200).length, 106);
    assert.equal(board[0].username, 'Kiyoshi');
    assert.equal(board[0].dsWins, 2);
    assert.equal(board[0].dsBestTimeSec, 13.85);
    assert.equal('betaCode' in board[0], false);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Code-less accounts, persistent session tokens across restarts, and device backup recovery work reliably', async () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'brakeless-codeless-accounts-'));
  const storePath = path.join(tempDir, 'accounts.json');
  const freshPath = path.join(tempDir, 'wiped-accounts.json');

  try {
    const store = new LocalAccountStore(storePath);

    // 1. Register ignores any customBetaCode and emits no personal code
    const reg = await store.registerAccount({
      username: 'RicoTrack',
      password: 'my-password-99',
      customBetaCode: 'manila 77',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.equal(reg.account.betaCode, '');

    // 2. Session token remains valid across fresh store instance (simulates server restart)
    const restartedStore = new LocalAccountStore(storePath);
    const claims = restartedStore.verifySessionToken(reg.token);
    assert.ok(claims);
    assert.equal(claims.accountId, reg.account.id);

    // 3. Forgiving login: accepts leading @username without any code
    const loginForgiving = restartedStore.loginAccount({
      username: '@ricotrack',
      password: 'my-password-99',
    });
    assert.equal(loginForgiving.ok, true);
    if (!loginForgiving.ok) return;
    assert.equal(loginForgiving.account.betaCode, '');

    // 4. Save account info on device ("phone" storage) without betaCode
    const memMap = new Map<string, string>();
    const mockStorage: StorageLike = {
      getItem: (k) => memMap.get(k) ?? null,
      setItem: (k, v) => {
        memMap.set(k, v);
      },
      removeItem: (k) => {
        memMap.delete(k);
      },
    };

    saveActiveDeviceSession(
      {
        token: loginForgiving.token,
        account: { ...loginForgiving.account, bestScore: 7500 },
        accountBackup: loginForgiving.accountBackup,
        rememberOnDevice: true,
      },
      mockStorage
    );

    const activeOnReopen = loadActiveDeviceSession(mockStorage);
    assert.ok(activeOnReopen);
    assert.equal(activeOnReopen.autoLogin, true);
    assert.equal(activeOnReopen.account.username, 'RicoTrack');
    assert.equal(activeOnReopen.account.betaCode, '');
    assert.equal(activeOnReopen.account.bestScore, 7500);

    // Signing out clears autoLogin active session while preserving saved account on phone for 1-tap resume
    markDeviceSessionSignedOut(mockStorage);
    assert.equal(loadActiveDeviceSession(mockStorage), null);
    const savedList = loadSavedDeviceAccounts(mockStorage);
    assert.equal(savedList.length, 1);
    assert.equal(savedList[0].betaCode, '');

    const deviceBackup = findSavedDeviceBackupForUsername('@RicoTrack', mockStorage);
    assert.ok(deviceBackup);

    // 5. Simulate ephemeral server disk wipe (brand new empty accounts file) -> login & auto-restore recover full account without code
    const wipedServer = new LocalAccountStore(freshPath);
    const wrongPassOnWiped = wipedServer.loginAccount({
      username: 'RicoTrack',
      password: 'wrong-password',
      deviceBackup,
    });
    assert.equal(wrongPassOnWiped.ok, false);

    const recoveredLogin = wipedServer.loginAccount({
      username: 'RicoTrack',
      password: 'my-password-99',
      deviceBackup,
    });
    assert.equal(recoveredLogin.ok, true);
    if (!recoveredLogin.ok) return;
    assert.equal(recoveredLogin.account.username, 'RicoTrack');
    assert.equal(recoveredLogin.account.betaCode, '');
    assert.equal(recoveredLogin.account.bestScore, 7500);

    // And auto-restore merges even higher local progression
    const restoredAuto = await wipedServer.restoreFromDeviceBackup({
      accountBackup: deviceBackup,
      localBestScore: 9900,
      localProgression: {
        ...recoveredLogin.account.progression,
        dsWins: 4,
        dsRaces: 5,
        rankPoints: 600,
      },
    });
    assert.equal(restoredAuto.ok, true);
    if (!restoredAuto.ok) return;
    assert.equal(restoredAuto.account.bestScore, 9900);
    assert.equal(restoredAuto.account.progression.dsWins, 4);

    // Forgetting account removes it from device
    const afterForget = removeSavedDeviceAccount(recoveredLogin.account.id, mockStorage);
    assert.equal(afterForget.length, 0);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('measureBuiltBikeTireMetrics measures true scaled tire bottoms and axle centers in framePivot space', () => {
  const root = new THREE.Group();
  const framePivot = new THREE.Group();
  root.add(framePivot);

  const frontForkPivot = new THREE.Group();
  framePivot.add(frontForkPivot);

  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.position.set(0, 0.32, -0.58);
  frontForkPivot.add(frontWheelGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.position.set(0.01, 0.36, 0.47);
  framePivot.add(rearWheelGroup);

  // Build front tire torus scaled 0.9x (outer radius 0.34 * 0.9 = 0.306m) -> bottom = 0.32 - 0.306 = +0.014m
  const fGeo = new THREE.TorusGeometry(0.31, 0.03, 8, 24);
  fGeo.rotateY(Math.PI / 2);
  const fMesh = new THREE.Mesh(fGeo, new THREE.MeshBasicMaterial());
  fMesh.scale.setScalar(0.9);
  frontWheelGroup.add(fMesh);

  // Build rear tire torus scaled 1.1x (outer radius 0.34 * 1.1 = 0.374m) -> bottom = 0.36 - 0.374 = -0.014m
  const rGeo = new THREE.TorusGeometry(0.31, 0.03, 8, 24);
  rGeo.rotateY(Math.PI / 2);
  const rMesh = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial());
  rMesh.scale.setScalar(1.1);
  rearWheelGroup.add(rMesh);

  const fakeBike = {
    root,
    framePivot,
    frontForkPivot,
    frontWheelGroup,
    rearWheelGroup,
    studioHandles: {
      frameGroup: framePivot,
      frontWheelGroup,
      rearWheelGroup,
      crankGroup: new THREE.Group(),
      frontWheelBasePos: new THREE.Vector3(),
      rearWheelBasePos: new THREE.Vector3(),
      crankBasePos: new THREE.Vector3(),
      tubes: {},
      primitives: new Map(),
    },
  } as unknown as BuiltTrackBike;

  const metrics = measureBuiltBikeTireMetrics(fakeBike, {
    axleY: 0.34,
    frontAxleZ: -0.58,
    rearAxleZ: 0.47,
  });

  assert.equal(metrics.hasMeasuredFront, true);
  assert.equal(metrics.hasMeasuredRear, true);
  assert.ok(Math.abs(metrics.frontTireBottomY - 0.014) < 0.004, `frontTireBottomY=${metrics.frontTireBottomY}`);
  assert.ok(Math.abs(metrics.rearTireBottomY - -0.014) < 0.004, `rearTireBottomY=${metrics.rearTireBottomY}`);
  assert.ok(Math.abs(metrics.frontTireRadius - 0.306) < 0.004, `frontTireRadius=${metrics.frontTireRadius}`);
  assert.ok(Math.abs(metrics.rearTireRadius - 0.374) < 0.004, `rearTireRadius=${metrics.rearTireRadius}`);
  assert.ok(Math.abs(metrics.frontAxleZ - -0.58) < 0.004);
  assert.ok(Math.abs(metrics.rearAxleZ - 0.47) < 0.004);

  const stand = solveStandMountTransform({
    axleY: 0.34,
    frontAxleZ: metrics.frontAxleZ,
    rearAxleZ: metrics.rearAxleZ,
    frontTireBottomY: metrics.frontTireBottomY,
    rearTireBottomY: metrics.rearTireBottomY,
    frontTireRadius: metrics.frontTireRadius,
    rearTireRadius: metrics.rearTireRadius,
    surfaceY: 0.009,
    standLiftM: 0.028,
  });
  assert.ok(Math.abs(stand.frontTireBottomWorldY - 0.009) < 1e-5, 'Front tire touches workshop mat top');
  assert.ok(Math.abs(stand.rearTireBottomWorldY - (0.009 + 0.028)) < 1e-5, 'Rear tire hovers cleanly on stand');

  fGeo.dispose();
  rGeo.dispose();
  fMesh.material.dispose();
  rMesh.material.dispose();
});

test('solveTwoWheelRoadContact anchors both unequal tire bottoms tangentially onto flat and sloped roads', () => {
  const flat = solveTwoWheelRoadContact({
    playerZ: 0,
    yawAngle: 0,
    frontAxleZ: -0.58,
    rearAxleZ: 0.47,
    frontWheelOffsetY: 0.04,
    rearWheelOffsetY: -0.02,
    mapId: 'alleycat',
    evalContinuousElevationY: () => 0.014,
  });
  const frontWorldBottom = flat.anchorY + 0.04 - (-0.58) * Math.sin(flat.pitchRad);
  const rearWorldBottom = flat.anchorY + -0.02 - 0.47 * Math.sin(flat.pitchRad);
  assert.ok(Math.abs(frontWorldBottom - 0.016) < 0.002, `Front bottom=${frontWorldBottom}`);
  assert.ok(Math.abs(rearWorldBottom - 0.016) < 0.002, `Rear bottom=${rearWorldBottom}`);
});

test('normalizeBikeConfig and areBikeConfigsEqual track lever and shifter cable endpoint rotations', () => {
  const a = normalizeBikeConfig({
    ...DEFAULT_MTB_STOCK_CONFIG,
    fitment: {
      ...DEFAULT_MTB_STOCK_CONFIG.fitment,
      frontCableStartRotX: 18.5,
      shiftTailEndRotY: -42,
    },
  });
  const b = normalizeBikeConfig({
    ...DEFAULT_MTB_STOCK_CONFIG,
    fitment: {
      ...DEFAULT_MTB_STOCK_CONFIG.fitment,
      frontCableStartRotX: 0,
      shiftTailEndRotY: -42,
    },
  });
  assert.equal(a.fitment.frontCableStartRotX, 18.5);
  assert.equal(a.fitment.shiftTailEndRotY, -42);
  assert.equal(areBikeConfigsEqual(a, b), false);
});

test('resolveCableSpineFrameCollisions deflects interior spine outside headtube and fork capsules while preserving endpoints', () => {
  const spine = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    // Direct straight line cutting straight through the head tube capsule along X=0
    return new THREE.Vector3(0, 0.72, -0.45 + t * 0.4);
  });
  const startBefore = spine[0].clone();
  const endBefore = spine[spine.length - 1].clone();

  const headTubeCapsule = {
    ax: 0,
    ay: 0.62,
    az: -0.25,
    bx: 0,
    by: 0.82,
    bz: -0.25,
    radius: 0.032,
  };

  resolveCableSpineFrameCollisions(spine, 0.0026, [headTubeCapsule], {
    preferredSideSign: -1,
    startPinFraction: 0.08,
    endPinFraction: 0.08,
    clearance: 0.0025,
  });

  // Endpoints remain anchored at lever ferrule and frame port
  assert.ok(spine[0].distanceTo(startBefore) < 1e-6);
  assert.ok(spine[spine.length - 1].distanceTo(endBefore) < 1e-6);

  // Midpoint crossing the head tube must be pushed cleanly outside the capsule radius on the preferred -X side
  const mid = spine[7];
  const radialDist = Math.hypot(mid.x - 0, mid.z - -0.25);
  assert.ok(radialDist >= headTubeCapsule.radius + 0.0026, `radialDist=${radialDist}`);
  assert.ok(mid.x < -0.02, `Expected cable pushed toward preferred -X side, got x=${mid.x}`);
});

test('solveStandMountTransform pulls even extreme custom front wheel heights onto floor/mat surface without clipping', () => {
  const extremeCustomMount = solveStandMountTransform({
    axleY: 0.34,
    frontAxleZ: -0.58,
    rearAxleZ: 0.47,
    frontTireBottomY: 0.18,
    rearTireBottomY: -0.10,
    frontTireRadius: 0.42,
    rearTireRadius: 0.24,
    surfaceY: 0.009,
    standLiftM: 0.028,
  });
  assert.ok(
    Math.abs(extremeCustomMount.frontTireBottomWorldY - 0.009) < 1e-4,
    `frontTireBottomWorldY=${extremeCustomMount.frontTireBottomWorldY}`
  );
  assert.ok(
    Math.abs(extremeCustomMount.rearTireBottomWorldY - (0.009 + 0.028)) < 1e-4,
    `rearTireBottomWorldY=${extremeCustomMount.rearTireBottomWorldY}`
  );
});

test('DEFAULT_SETTINGS disables shadows by default and clampShadowDistance bounds render distance cleanly', () => {
  assert.equal(DEFAULT_SETTINGS.shadowsEnabled, false);
  assert.equal(DEFAULT_SETTINGS.shadowDistance, SHADOW_DISTANCE_DEFAULT);
  assert.equal(clampShadowDistance(Number.NaN), SHADOW_DISTANCE_DEFAULT);
  assert.equal(clampShadowDistance(2), SHADOW_DISTANCE_MIN);
  assert.equal(clampShadowDistance(500), SHADOW_DISTANCE_MAX);
  assert.equal(clampShadowDistance(64.6), 65);
});

test('getBikeConfigRequiredItems charges tsunami-snm100 when priced > 0 and lists all unowned paid parts', () => {
  const prices: Record<string, number> = {
    'bike:tsunami-snm100': 1200,
    'part:wheelset:deep-carbon-88': 1500,
    'part:crankset:weapon-musashi': 1800,
    'part:handlebar:ttbar-1': 1250,
    'part:stem:stem-1': 0,
  };
  const cfg = normalizeBikeConfig({
    ...DEFAULT_FIXIE_STOCK_CONFIG,
    frameset: 'tsunami-snm100',
    wheelset: 'deep-carbon-88',
    crankset: 'weapon-musashi',
    handlebar: 'ttbar-1',
    stem: 'stem-1',
  });

  const missingAll = getBikeConfigRequiredItems(
    cfg,
    (id) => prices[id] ?? 0,
    [],
    false
  );
  assert.deepEqual(
    missingAll.map((m) => m.id),
    [
      'bike:tsunami-snm100',
      'part:wheelset:deep-carbon-88',
      'part:crankset:weapon-musashi',
      'part:handlebar:ttbar-1',
    ]
  );

  // Owned items and dev users are never flagged
  const missingPartial = getBikeConfigRequiredItems(
    cfg,
    (id) => prices[id] ?? 0,
    ['bike:tsunami-snm100', 'part:wheelset:deep-carbon-88'],
    false
  );
  assert.deepEqual(
    missingPartial.map((m) => m.id),
    ['part:crankset:weapon-musashi', 'part:handlebar:ttbar-1']
  );

  const missingDev = getBikeConfigRequiredItems(
    cfg,
    (id) => prices[id] ?? 0,
    [],
    true
  );
  assert.equal(missingDev.length, 0);
});

test('sanitizeBikeConfigOwnership automatically switches unowned paid bikes/parts to owned or free compatible parts', () => {
  const prices: Record<string, number> = {
    // Fixie pricing (if stock Tsunami is priced > 0, auto-falls back to free dev custom bike)
    'bike:tsunami-snm100': 1000,
    'bike:dev:fixie-free': 0,
    'part:wheelset:trispoke-disc': 500,
    'part:wheelset:deep-carbon-88': 1500,
    'part:wheelset:custom:ws-free': 0,
    'part:crankset:cybrei-carbon': 600,
    'part:crankset:classic-fluted': 0,
    'part:handlebar:dropbar-2-velobike-skat': 400,
    'part:handlebar:bullhorn-1': 800,
    'part:handlebar:dropbar-1': 0,
    'part:stem:stem-1': 0,
    // MTB pricing
    'bike:elves-nandor': 2500,
    'bike:dev:mtb-free': 0,
    'part:mtb-fork:kocevlo-gravel-fork': 900,
    'part:mtb-fork:hassns-rigid-fork': 650,
    'part:mtb-fork:enchanted-gravel-27': 0,
    'part:mtb-wheelset:mtb-ffwd-carbon': 700,
    'part:mtb-wheelset:mtb-dt-alloy': 0,
    'part:mtb-crankset:mtb-sram-sx': 500,
    'part:mtb-crankset:mtb-ixf': 0,
    'part:mtb-handlebar:mtb-flat-straight': 300,
    'part:mtb-handlebar:mtb-riser-low': 0,
  };

  // Fixie build using unowned paid parts -> falls back to owned first, else free (including free compatible custom wheelset & free dev bike)
  const fixieRaw = normalizeBikeConfig({
    ...DEFAULT_FIXIE_STOCK_CONFIG,
    frameset: 'tsunami-snm100',
    wheelset: 'deep-carbon-88',
    crankset: 'cybrei-carbon',
    handlebar: 'bullhorn-1',
  });
  const sanitizedFixie = sanitizeBikeConfigOwnership(
    fixieRaw,
    [],
    false,
    (id) => prices[id] ?? 999,
    {
      customBikes: [{ id: 'fixie-free', chassis: 'fixie', available: true }],
      customWheelsets: [{ id: 'ws-free', chassis: 'fixie', available: true }],
    }
  );
  assert.equal(sanitizedFixie.devBikeId, 'fixie-free');
  assert.equal(sanitizedFixie.wheelset, 'custom:ws-free');
  assert.equal(sanitizedFixie.crankset, 'classic-fluted');
  assert.equal(sanitizedFixie.handlebar, 'dropbar-1');

  // If the player owns tsunami-snm100, trispoke-disc and bullhorn-1, keep owned parts
  const sanitizedFixieOwned = sanitizeBikeConfigOwnership(
    normalizeBikeConfig({
      ...DEFAULT_FIXIE_STOCK_CONFIG,
      frameset: 'tsunami-snm100',
      wheelset: 'trispoke-disc',
      crankset: 'cybrei-carbon',
      handlebar: 'bullhorn-1',
    }),
    ['bike:tsunami-snm100', 'part:wheelset:trispoke-disc', 'part:handlebar:bullhorn-1'],
    false,
    (id) => prices[id] ?? 999,
    {
      customBikes: [{ id: 'fixie-free', chassis: 'fixie', available: true }],
      customWheelsets: [{ id: 'ws-free', chassis: 'fixie', available: true }],
    }
  );
  assert.equal(sanitizedFixieOwned.devBikeId, null);
  assert.equal(sanitizedFixieOwned.frameset, 'tsunami-snm100');
  assert.equal(sanitizedFixieOwned.wheelset, 'trispoke-disc');
  assert.equal(sanitizedFixieOwned.handlebar, 'bullhorn-1');

  // MTB build with owned hassns-rigid-fork -> preserves owned fork and auto-picks free dev chassis + wheelset/crankset/handlebar
  const mtbRaw = normalizeBikeConfig({
    ...DEFAULT_MTB_STOCK_CONFIG,
    mtbFrameset: 'elves-nandor',
    mtbFork: 'hassns-rigid-fork',
    mtbWheelset: 'mtb-ffwd-carbon',
    mtbCrankset: 'mtb-sram-sx',
    mtbHandlebar: 'mtb-flat-straight',
  });
  const sanitizedMtb = sanitizeBikeConfigOwnership(
    mtbRaw,
    ['part:mtb-fork:hassns-rigid-fork'],
    false,
    (id) => prices[id] ?? 999,
    {
      customBikes: [{ id: 'mtb-free', chassis: 'mtb', available: true }],
    }
  );
  assert.equal(sanitizedMtb.devBikeId, 'mtb-free');
  assert.equal(sanitizedMtb.mtbFork, 'hassns-rigid-fork');
  assert.equal(sanitizedMtb.mtbWheelset, 'mtb-dt-alloy');
  assert.equal(sanitizedMtb.mtbCrankset, 'mtb-ixf');
  assert.equal(sanitizedMtb.mtbHandlebar, 'mtb-riser-low');

  // Dev user bypasses sanitization
  const devSanitized = sanitizeBikeConfigOwnership(
    fixieRaw,
    [],
    true,
    (id) => prices[id] ?? 999
  );
  assert.equal(devSanitized.frameset, 'tsunami-snm100');
  assert.equal(devSanitized.wheelset, 'deep-carbon-88');
});

test('getBikeConfigRequiredItems and sanitizeBikeConfigOwnership enforce prices and free fallbacks for all custom GLB part slots', () => {
  const mkPart = (id: string, slot: 'fork' | 'crankset' | 'handlebar' | 'stem' | 'pedals' | 'saddle', name: string) => ({
    id,
    slot,
    name,
    format: 'glb' as const,
    payloadData: '',
    replaceStockSlot: true,
    transform: { pos: [0, 0, 0] as [number, number, number], rot: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] },
  });
  const customParts = [
    createNewDevCustomPartSpec({
      id: 'cfork-1',
      name: 'Aero Track Fork',
      chassis: 'fixie',
      slot: 'fork',
      price: 1800,
      part: mkPart('p-fork-1', 'fork', 'Aero Track Fork'),
    }),
    createNewDevCustomPartSpec({
      id: 'ccrank-1',
      name: 'Rotor Track Crank',
      chassis: 'fixie',
      slot: 'crankset',
      price: 2200,
      part: mkPart('p-crank-1', 'crankset', 'Rotor Track Crank'),
    }),
    createNewDevCustomPartSpec({
      id: 'chbar-1',
      name: 'Velobike Scat Bar',
      chassis: 'fixie',
      slot: 'handlebar',
      price: 1400,
      part: mkPart('p-hbar-1', 'handlebar', 'Velobike Scat Bar'),
    }),
    createNewDevCustomPartSpec({
      id: 'cstem-1',
      name: 'Thomson Stem',
      chassis: 'all',
      slot: 'stem',
      price: 900,
      part: mkPart('p-stem-1', 'stem', 'Thomson Stem'),
    }),
    createNewDevCustomPartSpec({
      id: 'cpedal-1',
      name: 'MKS Pedal',
      chassis: 'all',
      slot: 'pedals',
      price: 600,
      part: mkPart('p-pedal-1', 'pedals', 'MKS Pedal'),
    }),
    createNewDevCustomPartSpec({
      id: 'csaddle-1',
      name: 'Carbon Saddle',
      chassis: 'all',
      slot: 'saddle',
      price: 750,
      part: mkPart('p-saddle-1', 'saddle', 'Carbon Saddle'),
    }),
  ];

  const prices: Record<string, number> = {
    'bike:tsunami-snm100': 0,
    'part:wheelset:trispoke-disc': 0,
    'part:crankset:classic-fluted': 0,
    'part:handlebar:dropbar-1': 0,
    'part:stem:stem-1': 0,
    'part:pedal:velcro-straps': 0,
    'part:fixie-fork:stock': 0,
    'part:fixie-fork:custom:cfork-1': 1800,
    'part:crankset:custom:ccrank-1': 2200,
    'part:handlebar:custom:chbar-1': 1400,
    'part:stem:custom:cstem-1': 900,
    'part:pedal:custom:cpedal-1': 600,
    'part:custom-part:custom:csaddle-1': 750,
  };

  const rawCfg = normalizeBikeConfig({
    ...DEFAULT_FIXIE_STOCK_CONFIG,
    fixieFork: 'custom:cfork-1',
    crankset: 'custom:ccrank-1',
    handlebar: 'custom:chbar-1',
    stem: 'custom:cstem-1',
    pedalStyle: 'custom:cpedal-1',
    customPartIds: { saddle: 'custom:csaddle-1' },
    extraCustomParts: ['custom:csaddle-1'],
  });

  // Unowned paid custom parts are all reported by getBikeConfigRequiredItems
  const required = getBikeConfigRequiredItems(
    rawCfg,
    (id) => prices[id] ?? 0,
    [],
    false,
    customParts
  );
  assert.deepEqual(
    required.map((r) => r.id),
    [
      'part:fixie-fork:custom:cfork-1',
      'part:crankset:custom:ccrank-1',
      'part:handlebar:custom:chbar-1',
      'part:stem:custom:cstem-1',
      'part:pedal:custom:cpedal-1',
      'part:custom-part:custom:csaddle-1',
    ]
  );

  // Unowned custom parts revert cleanly to free defaults while purchased ones remain equipped
  const partialOwned = sanitizeBikeConfigOwnership(
    rawCfg,
    ['part:stem:custom:cstem-1', 'part:custom-part:custom:csaddle-1'],
    false,
    (id) => prices[id] ?? 0,
    { customParts }
  );
  assert.equal(partialOwned.fixieFork, 'stock');
  assert.equal(partialOwned.crankset, DEFAULT_FIXIE_STOCK_CONFIG.crankset);
  assert.equal(partialOwned.handlebar, 'bullhorn-1');
  assert.equal(partialOwned.stem, 'custom:cstem-1');
  assert.equal(partialOwned.pedalStyle, DEFAULT_FIXIE_STOCK_CONFIG.pedalStyle);
  assert.equal(partialOwned.customPartIds?.saddle, 'custom:csaddle-1');
  assert.deepEqual(partialOwned.extraCustomParts, ['custom:csaddle-1']);

  const noneOwned = sanitizeBikeConfigOwnership(
    rawCfg,
    [],
    false,
    (id) => prices[id] ?? 0,
    { customParts }
  );
  assert.equal(noneOwned.stem, 'stem-1');
  assert.equal(noneOwned.customPartIds?.saddle, undefined);
  assert.deepEqual(noneOwned.extraCustomParts, []);
});

test('Infinite Stamina setting works strictly on non-paying maps and stays disabled on paying maps', () => {
  assert.equal(DEFAULT_SETTINGS.infiniteStamina, false);
  assert.equal(isPayingMap('mountain'), true);
  assert.equal(isPayingMap('philippines-race'), true);
  assert.equal(isPayingMap('drag-sprint'), true);
  assert.equal(isNonPayingMap('swiss-alps'), true);
  assert.equal(isNonPayingMap('alleycat'), true);
  assert.equal(isNonPayingMap('philippines'), true);
  assert.equal(isNonPayingMap('lcg3'), true);

  assert.equal(isInfiniteStaminaActive('swiss-alps', true), true);
  assert.equal(isInfiniteStaminaActive('alleycat', true), true);
  assert.equal(isInfiniteStaminaActive('philippines', true), true);
  assert.equal(isInfiniteStaminaActive('lcg3', true), true);
  assert.equal(isInfiniteStaminaActive('mountain', true), false);
  assert.equal(isInfiniteStaminaActive('philippines-race', true), false);
  assert.equal(isInfiniteStaminaActive('drag-sprint', true), false);

  for (const mapId of ['swiss-alps', 'alleycat', 'philippines', 'lcg3'] as const) {
    let state = { stamina: 12, inCooldown: true };
    for (let i = 0; i < 120; i++) {
      const res = stepStamina({
        state,
        sprintRequested: true,
        pedalRequested: true,
        isMtb: false,
        cogIndex: 4,
        infiniteStamina: true,
        mapId,
        dt: 0.25,
      });
      state = res.state;
      assert.equal(res.isSprintingActive, true);
      assert.equal(state.stamina, 100);
      assert.equal(state.inCooldown, false);
      assert.equal(res.remainingRecoverySec, 0);
    }
  }

  const swissNoPayAward = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'swiss-alps',
    distanceMeters: 1800,
    score: 5200,
    reason: 'finish',
  });
  assert.equal(swissNoPayAward.cashEarned, 0);

  // Paying map ('mountain') must ignore infiniteStamina and drain normally into cooldown
  let mtnState = { stamina: 100, inCooldown: false };
  for (let i = 0; i < 70; i++) {
    const res = stepStamina({
      state: mtnState,
      sprintRequested: true,
      pedalRequested: true,
      isMtb: false,
      cogIndex: 4,
      infiniteStamina: true,
      mapId: 'mountain',
      dt: 0.25,
    });
    mtnState = res.state;
  }
  assert.equal(mtnState.inCooldown, true);
  assert.ok(mtnState.stamina < 100);
});

test('Losing Criterium Race or 200m Drag Sprint awards zero cash while wins pay full prize', () => {
  const critWin = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'philippines-race',
    distanceMeters: 3600,
    score: 12000,
    reason: 'finish',
    raceRank: 1,
  });
  assert.equal(critWin.cashEarned, 1200);
  assert.equal(critWin.nextProgression.cash, DEFAULT_PLAYER_PROGRESSION.cash + 1200);

  for (const losingRank of [2, 3, 6, 11]) {
    const critLoss = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
      mapId: 'philippines-race',
      distanceMeters: 3600,
      score: 8000,
      reason: 'finish',
      raceRank: losingRank,
    });
    assert.equal(critLoss.cashEarned, 0);
    assert.equal(critLoss.nextProgression.cash, DEFAULT_PLAYER_PROGRESSION.cash);
    assert.ok(critLoss.rankPointsEarned > 0);
  }

  const dragWin = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'drag-sprint',
    distanceMeters: 200,
    score: 2500,
    reason: 'finish',
    dragWinner: 'player',
    dragPlayerTimeSec: 13.8,
  });
  assert.equal(dragWin.cashEarned, 450);

  const dragLoss = awardProgressionFromRun(DEFAULT_PLAYER_PROGRESSION, {
    mapId: 'drag-sprint',
    distanceMeters: 194,
    score: 1400,
    reason: 'finish',
    dragWinner: 'opponent',
    dragPlayerTimeSec: 14.9,
  });
  assert.equal(dragLoss.cashEarned, 0);
  assert.equal(dragLoss.nextProgression.cash, DEFAULT_PLAYER_PROGRESSION.cash);
});

test('Drag Sprint acceleration and speed honor tuned bike accelScale', () => {
  assert.equal(normalizeDragAccelRatio(0.64), 1);
  assert.ok(normalizeDragAccelRatio(0.85) > 1);
  assert.ok(normalizeDragAccelRatio(0.45) < 1);

  const init = () => {
    let s = createInitialDragSprintState({ opponentType: 'bot', countdownSec: 0.05 });
    s = stepDragSprint(s, 0.06).state;
    return s;
  };

  let lightState = init();
  let heavyState = init();
  lightState = triggerDragSprintAction(lightState, 'left', { accelScale: 0.85 }).state;
  heavyState = triggerDragSprintAction(heavyState, 'left', { accelScale: 0.45 }).state;

  assert.ok(lightState.playerSpeedMps > heavyState.playerSpeedMps);

  for (let i = 0; i < 40; i++) {
    lightState = stepDragSprint(lightState, 0.05, { accelScale: 0.85 }).state;
    heavyState = stepDragSprint(heavyState, 0.05, { accelScale: 0.45 }).state;
  }
  assert.ok(lightState.playerDistMeters > heavyState.playerDistMeters + 1.0);
});

test('Bike weight physics arcs smoothly off drops without instant-snapping and hits tuned hopHeightM apex', () => {
  // Heavier frame has higher downward gravitational acceleration than an ultralight frame
  assert.ok(computeWeightGravityMps2(14.0) > computeWeightGravityMps2(5.5));

  // 1. Sudden 1.2m drop off a ledge detaches into ballistic fall instead of instant ground-snapping
  let vState = createInitialBikeVerticalState(1.2);
  vState = stepBikeVerticalPhysics({
    state: vState,
    prevGroundSurfaceY: 1.2,
    newGroundSurfaceY: 0,
    speedMps: 10,
    hopTriggered: false,
    hopHeightM: 0.65,
    weightKg: 7.5,
    dt: 1 / 60,
  });
  assert.equal(vState.isGrounded, false, 'Bike must detach from ground on steep drop');
  assert.ok(vState.bikeWorldY > 1.1, `Bike must not teleport to y=0 on drop, got ${vState.bikeWorldY}`);
  assert.ok(vState.airClearanceM > 1.0);

  // Fall cleanly until landing, triggering landing compression squish
  let landed = false;
  for (let i = 0; i < 90; i++) {
    vState = stepBikeVerticalPhysics({
      state: vState,
      prevGroundSurfaceY: 0,
      newGroundSurfaceY: 0,
      speedMps: 10,
      hopTriggered: false,
      hopHeightM: 0.65,
      weightKg: 7.5,
      dt: 1 / 60,
    });
    if (vState.justLanded) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(vState.isGrounded, true);
  assert.ok(vState.landingCompressionM > 0.01);

  // 2. Bunny hop reaches tuned hopHeightM apex smoothly (within discrete timestep tolerance)
  const measureApex = (targetHopM: number) => {
    let hopState = createInitialBikeVerticalState(0);
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      hopState = stepBikeVerticalPhysics({
        state: hopState,
        prevGroundSurfaceY: 0,
        newGroundSurfaceY: 0,
        speedMps: 12,
        hopTriggered: i === 0,
        hopHeightM: targetHopM,
        weightKg: 7.5,
        dt: 1 / 60,
      });
      maxY = Math.max(maxY, hopState.bikeWorldY);
    }
    return maxY;
  };
  const lowApex = measureApex(0.45);
  const highApex = measureApex(1.35);
  assert.ok(lowApex >= 0.42 && lowApex <= 0.52, `Expected ~0.45m hop apex, got ${lowApex}`);
  assert.ok(highApex >= 1.28 && highApex <= 1.45, `Expected ~1.35m hop apex, got ${highApex}`);
});

test('Wheelie uses cubic ease-in/ease-out transitions and degrades handling with unstable drift', () => {
  let w = createInitialWheelieState();

  // Ease-in: rises smoothly over ~0.95s (still mid-climb at 0.45s, full target by 1.0s)
  const pitches: number[] = [];
  for (let i = 0; i < 60; i++) {
    w = stepWheeliePhysics({
      state: w,
      wheelieHeld: true,
      steerInput: 0,
      speedMps: 11,
      skidHeld: false,
      isRagdoll: false,
      targetAngleDeg: 40,
      dt: 1 / 60,
    });
    pitches.push(w.pitchRad);
  }
  assert.ok(pitches[1] - pitches[0] < pitches[24] - pitches[23], 'Ease-in starts softer than mid-rise');
  assert.ok(pitches[26] < (40 * Math.PI) / 180 * 0.75, 'Wheelie pulls up gradually without rushing');
  assert.ok(w.easedIntensity > 0.98);
  assert.ok(w.pitchRad >= (40 * Math.PI) / 180 - 0.02);

  // Sustained hard steering at steep wheelie angle triggers drift & OUT OF CONTROL state
  let wildW = w;
  let sawOutOfControl = false;
  for (let i = 0; i < 120; i++) {
    wildW = stepWheeliePhysics({
      state: wildW,
      wheelieHeld: true,
      steerInput: 1,
      speedMps: 14,
      skidHeld: false,
      isRagdoll: false,
      targetAngleDeg: 64,
      dt: 1 / 60,
    });
    if (wildW.isOutOfControl) {
      sawOutOfControl = true;
      break;
    }
  }
  assert.equal(sawOutOfControl, true, 'Steep wheelie with hard inputs should go out of control');
  assert.ok(Math.abs(wildW.balanceDrift) > 0.2);

  // Ease-out when released drops smoothly rather than snapping to 0 in one frame
  const released = stepWheeliePhysics({
    state: w,
    wheelieHeld: false,
    steerInput: 0,
    speedMps: 11,
    skidHeld: false,
    isRagdoll: false,
    targetAngleDeg: 40,
    dt: 1 / 60,
  });
  assert.ok(released.pitchRad > w.pitchRad * 0.85 && released.pitchRad < w.pitchRad);

  // Steering grip & centering degrade noticeably while wheelieing with balanceDrift
  const normalSteer = stepBicycleSteering({
    steerInput: 0.7,
    steerAngle: 0.08,
    steerVel: 0,
    bikeHeading: 0,
    speedMps: 12,
    roadCurvatureRate: 0,
    skidIntensity: 0,
    wheelieIntensity: 0,
    wheelieBalanceDrift: 0,
    dt: 1 / 60,
  });
  const wheelieSteer = stepBicycleSteering({
    steerInput: 0.7,
    steerAngle: 0.08,
    steerVel: 0,
    bikeHeading: 0,
    speedMps: 12,
    roadCurvatureRate: 0,
    skidIntensity: 0,
    wheelieIntensity: 1,
    wheelieBalanceDrift: 0.7,
    dt: 1 / 60,
  });
  assert.ok(
    wheelieSteer.bikeHeading !== normalSteer.bikeHeading &&
      wheelieSteer.leanAngle !== normalSteer.leanAngle
  );
});

test('computeWheeliePivotOffset keeps rear tire circular contact strictly flush on ground across 0-72 deg wheelies', () => {
  const rearRadius = 0.34;
  const rearAxleY = 0.34;
  const rearAxleZ = 0.49;

  // Sample 36 rim points around rear wheel circle in framePivot space
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i < 36; i++) {
    const theta = (i / 36) * Math.PI * 2;
    rimPts.push(
      new THREE.Vector3(
        0,
        rearAxleY + rearRadius * Math.sin(theta),
        rearAxleZ + rearRadius * Math.cos(theta)
      )
    );
  }

  const framePivot = new THREE.Group();
  for (const angleDeg of [0, 15, 36, 52, 72]) {
    const pitchRad = THREE.MathUtils.degToRad(angleDeg);
    const { offsetY, offsetZ } = computeWheeliePivotOffset({
      pitchRad,
      rearAxleY,
      rearAxleZ,
    });
    framePivot.rotation.set(pitchRad, 0.35, 0, 'YXZ');
    framePivot.position.set(Math.sin(0.35) * offsetZ, offsetY, Math.cos(0.35) * offsetZ);
    framePivot.updateMatrixWorld(true);

    let minY = Infinity;
    for (const pt of rimPts) {
      const worldPt = pt.clone().applyMatrix4(framePivot.matrixWorld);
      if (worldPt.y < minY) minY = worldPt.y;
    }
    assert.ok(
      minY >= -0.002 && minY <= 0.005,
      `Expected rear tire bottom flush at y~0 for ${angleDeg}° wheelie, got minY=${minY.toFixed(5)}`
    );
  }
});

test('Bunny hop enforces strict 5-second cooldown before allowing the next hop', () => {
  assert.equal(HOP_COOLDOWN_SEC, 5.0);
  let state = createInitialBikeVerticalState(0);

  // First hop fires cleanly
  state = stepBikeVerticalPhysics({
    state,
    prevGroundSurfaceY: 0,
    newGroundSurfaceY: 0,
    speedMps: 12,
    hopTriggered: true,
    hopHeightM: 0.65,
    weightKg: 7.5,
    dt: 1 / 60,
  });
  assert.equal(state.didHop, true);
  assert.ok(state.hopCooldownSec > 4.9 && state.hopCooldownSec <= 5.0);

  // Let bike land and step for 4.8 seconds while attempting to spam hop every frame
  for (let i = 0; i < 288; i++) {
    state = stepBikeVerticalPhysics({
      state,
      prevGroundSurfaceY: 0,
      newGroundSurfaceY: 0,
      speedMps: 12,
      hopTriggered: true,
      hopHeightM: 0.65,
      weightKg: 7.5,
      dt: 1 / 60,
    });
    assert.equal(state.didHop, false, `Hop should remain locked during 5s cooldown (step ${i})`);
  }
  assert.equal(state.isGrounded, true);
  assert.ok(state.hopCooldownSec > 0 && state.hopCooldownSec < 0.3);

  // Finish ticking down past 5.0s, then next hop succeeds immediately
  for (let i = 0; i < 20; i++) {
    state = stepBikeVerticalPhysics({
      state,
      prevGroundSurfaceY: 0,
      newGroundSurfaceY: 0,
      speedMps: 12,
      hopTriggered: false,
      hopHeightM: 0.65,
      weightKg: 7.5,
      dt: 1 / 60,
    });
  }
  assert.equal(state.hopCooldownSec, 0);

  const secondHop = stepBikeVerticalPhysics({
    state,
    prevGroundSurfaceY: 0,
    newGroundSurfaceY: 0,
    speedMps: 12,
    hopTriggered: true,
    hopHeightM: 0.65,
    weightKg: 7.5,
    dt: 1 / 60,
  });
  assert.equal(secondHop.didHop, true);
  assert.ok(secondHop.hopCooldownSec > 4.9);
});

test('Ragdoll wipeout triggers on fast crashes and wheelie washouts but ignores gentle low-speed bumps', () => {
  // Low-speed bump stays a nudge without ragdoll
  assert.deepEqual(
    evaluateWipeoutRagdollTrigger({
      wheelieWashedOut: false,
      crashImpactSpeedMps: FAST_CRASH_RAGDOLL_SPEED_MPS - 4.0,
    }),
    { trigger: false, reason: null }
  );

  // Fast impact triggers fast-crash ragdoll
  assert.deepEqual(
    evaluateWipeoutRagdollTrigger({
      wheelieWashedOut: false,
      crashImpactSpeedMps: FAST_CRASH_RAGDOLL_SPEED_MPS + 2.5,
    }),
    { trigger: true, reason: 'fast-crash' }
  );

  // Pushing a steep wheelie until washout triggers wheelie ragdoll
  let w = createInitialWheelieState();
  let washedOut = false;
  for (let i = 0; i < 240; i++) {
    w = stepWheeliePhysics({
      state: w,
      wheelieHeld: true,
      steerInput: 1,
      speedMps: 16,
      skidHeld: false,
      isRagdoll: false,
      targetAngleDeg: 66,
      dt: 1 / 60,
    });
    if (w.washedOut) {
      washedOut = true;
      break;
    }
  }
  assert.equal(washedOut, true, 'Looping out a steep wheelie should trigger washedOut');
  assert.deepEqual(
    evaluateWipeoutRagdollTrigger({ wheelieWashedOut: washedOut, crashImpactSpeedMps: 8 }),
    { trigger: true, reason: 'wheelie' }
  );
});

test('Disable Traffic applies to non-race maps only and stays off on race maps', () => {
  assert.equal(DEFAULT_SETTINGS.disableTraffic, false);

  // Non-race maps allow disabling traffic
  for (const mapId of ['mountain', 'swiss-alps', 'alleycat', 'philippines', 'lcg3'] as const) {
    assert.equal(isRaceMap(mapId), false, `${mapId} must not be classified as a race map`);
    assert.equal(isTrafficDisabledForMap(mapId, true), true, `${mapId} should disable traffic when enabled`);
    assert.equal(isTrafficDisabledForMap(mapId, false), false, `${mapId} should keep traffic when disabled`);
  }

  // Race maps never disable traffic regardless of setting
  for (const mapId of ['philippines-race', 'drag-sprint'] as const) {
    assert.equal(isRaceMap(mapId), true, `${mapId} must be classified as a race map`);
    assert.equal(isTrafficDisabledForMap(mapId, true), false, `${mapId} must never disable traffic`);
    assert.equal(isTrafficDisabledForMap(mapId, false), false);
  }

  // LODManager.setEntryHidden keeps hidden vehicles invisible across LOD updates and restores on re-enable
  const lod = new LODManager('balanced');
  const root = new THREE.Group();
  const lod0 = new THREE.Group();
  root.add(lod0);
  const entry = lod.register({
    category: 'vehicle',
    root,
    lod0,
    boundingRadius: 2,
    centerOffsetY: 1,
    occlusionHeight: 1.5,
  });
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 300);
  cam.position.set(0, 1.5, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();

  lod.update(cam);
  assert.equal(root.visible, true);

  lod.setEntryHidden(entry, true);
  assert.equal(root.visible, false);
  lod.update(cam);
  assert.equal(root.visible, false, 'Hidden traffic entry must remain hidden after LOD update');

  lod.setEntryHidden(entry, false);
  lod.update(cam);
  assert.equal(root.visible, true, 'Re-enabled traffic entry should reappear on LOD update');
});

test('Gameplay clip duration clamps to 1..30s and portrait crop supports 1080x1920 and 720x1280', () => {
  assert.equal(clampGameplayClipDuration(0), MIN_GAMEPLAY_CLIP_SEC);
  assert.equal(clampGameplayClipDuration(-12), MIN_GAMEPLAY_CLIP_SEC);
  assert.equal(clampGameplayClipDuration(45), MAX_GAMEPLAY_CLIP_SEC);
  assert.equal(clampGameplayClipDuration(Number.NaN), DEFAULT_GAMEPLAY_CLIP_SEC);
  assert.equal(clampGameplayClipDuration(18.4), 18);

  assert.equal(MONTAGE_PORTRAIT_RESOLUTIONS['1080x1920'].width, 1080);
  assert.equal(MONTAGE_PORTRAIT_RESOLUTIONS['1080x1920'].height, 1920);
  assert.equal(MONTAGE_PORTRAIT_RESOLUTIONS['720x1280'].width, 720);
  assert.equal(MONTAGE_PORTRAIT_RESOLUTIONS['720x1280'].height, 1280);

  const hd1080 = computePortraitCropRect(1920, 1080, true, '1080x1920');
  assert.equal(hd1080.targetWidth, 1080);
  assert.equal(hd1080.targetHeight, 1920);
  assert.ok(Math.abs(hd1080.sw / hd1080.sh - 9 / 16) < 1e-3);

  const hd720 = computePortraitCropRect(1920, 1080, true, '720x1280');
  assert.equal(hd720.targetWidth, 720);
  assert.equal(hd720.targetHeight, 1280);
  assert.ok(Math.abs(hd720.sw / hd720.sh - 9 / 16) < 1e-3);

  const landscape = computePortraitCropRect(1920, 1080, false, '720x1280');
  assert.equal(landscape.targetWidth, 1920);
  assert.equal(landscape.targetHeight, 1080);
});

test('Gameplay replay sampler interpolates bike/rider pose, wraps heading across PI, guards recycled traffic jumps, and steps playback cleanly', () => {
  const makeFrame = (overrides: Partial<GameplayReplayFrame>): GameplayReplayFrame => ({
    timeSec: 0,
    elapsedSec: 10,
    playerZ: -100,
    lateralOffset: 0,
    roamX: 0,
    roamY: 0,
    roamZ: -100,
    roamGradePercent: 0,
    bikeHeading: 0,
    speedMps: 14,
    steerAngle: 0,
    leanAngle: 0,
    bikeRockAngle: 0,
    skidTailYaw: 0,
    frontCounterSteer: 0,
    frontWheelSpinAngle: 0,
    rearWheelSpinAngle: 0,
    crankAngle: 0,
    engagedCogIndex: 4,
    shifterCogIndex: 4,
    airClearanceM: 0,
    landingCompressionM: 0,
    airPitchRad: 0,
    isGrounded: true,
    wheeliePitchRad: 0,
    wheelieEasedIntensity: 0,
    stopAmount: 0,
    stopTiltAngle: 0,
    reverseWalkAmount: 0,
    reversePhase: 0,
    tuckIntensity: 0,
    sprintIntensity: 0,
    skidIntensity: 0,
    skidType: 'none',
    brakeIntensity: 0,
    raceAeroIntensity: 0,
    windIntensity01: 0,
    windDuck01: 0,
    windGustAmount: 0,
    ragdollActive: false,
    ragdollSeed: 0,
    worldSnapshot: null,
    ...overrides,
  });

  const clip: GameplayReplayClip = {
    id: 'clip-test',
    mapId: 'alleycat',
    bikeCategory: 'fixie',
    durationSec: 2,
    maxDurationSec: 10,
    recordedAt: 1000,
    frames: [
      makeFrame({
        timeSec: 0,
        roamX: 0,
        roamZ: 0,
        bikeHeading: Math.PI - 0.1,
        crankAngle: 0,
        wheeliePitchRad: 0.2,
        airClearanceM: 0,
        windDuck01: 0,
        ragdollActive: false,
        worldSnapshot: {
          alleycatVehicles: [
            { laneIdx: 0, x: -7.5, z: -20, speedMps: 12, wheelAngle: 0 },
            { laneIdx: 1, x: -4.8, z: 25, speedMps: 12, wheelAngle: 0 },
          ],
        },
      }),
      makeFrame({
        timeSec: 2,
        roamX: 4,
        roamZ: -20,
        bikeHeading: -Math.PI + 0.1,
        crankAngle: 4,
        wheeliePitchRad: 0.8,
        airClearanceM: 0.6,
        windDuck01: 0.8,
        ragdollActive: true,
        ragdollSeed: 42,
        worldSnapshot: {
          alleycatVehicles: [
            { laneIdx: 0, x: -7.5, z: -32, speedMps: 12, wheelAngle: 2 },
            // Recycled vehicle jumped > 35m
            { laneIdx: 1, x: -4.8, z: -90, speedMps: 12, wheelAngle: 2 },
          ],
        },
      }),
    ],
  };

  const mid = sampleReplayFrameAtTime(clip, 1.0);
  assert.ok(mid !== null);
  assert.ok(Math.abs(mid.roamX - 2.0) < 1e-6);
  assert.ok(Math.abs(mid.roamZ - -10.0) < 1e-6);
  assert.ok(Math.abs(mid.crankAngle - 2.0) < 1e-6);
  assert.ok(Math.abs(mid.wheeliePitchRad - 0.5) < 1e-6);
  assert.ok(Math.abs(mid.airClearanceM - 0.3) < 1e-6);
  assert.ok(Math.abs(mid.windDuck01 - 0.4) < 1e-6);
  // Shortest angle between +PI-0.1 and -PI+0.1 passes smoothly through PI (not 0)
  assert.ok(Math.abs(Math.abs(mid.bikeHeading) - Math.PI) < 0.05);

  const late = sampleReplayFrameAtTime(clip, 1.5);
  assert.ok(late !== null);
  assert.equal(late.ragdollActive, true);
  assert.equal(late.ragdollSeed, 42);
  // Regular smooth vehicle interpolates linearly (-20 -> -32 => -29 at 0.75)
  assert.ok(Math.abs(late.worldSnapshot!.alleycatVehicles![0].z - -29) < 1e-6);
  // Recycled vehicle snaps rather than sweeping across the road
  assert.equal(late.worldSnapshot!.alleycatVehicles![1].z, -90);

  const looped = computeReplayPlaybackStep({
    currentTimeSec: 1.9,
    durationSec: 2.0,
    loop: true,
    dt: 0.25,
  });
  assert.equal(looped.reachedEnd, false);
  assert.ok(Math.abs(looped.nextTimeSec - 0.15) < 1e-6);

  const stopped = computeReplayPlaybackStep({
    currentTimeSec: 1.9,
    durationSec: 2.0,
    loop: false,
    dt: 0.25,
  });
  assert.equal(stopped.reachedEnd, true);
  assert.equal(stopped.nextTimeSec, 2.0);
});

test('Road chunk window supports forward riding, backward scrubbing, jump resync on re-film, and freecam offset', () => {
  const CHUNK_COUNT = 12;
  const CHUNK_LEN = 28;
  const startZs = Array.from({ length: CHUNK_COUNT }, (_, i) => CHUNK_LEN - i * CHUNK_LEN);

  const coversZ = (zs: number[], targetZ: number) =>
    zs.some((sz) => targetZ <= sz + 1e-4 && targetZ >= sz - CHUNK_LEN - 1e-4);

  // 1. Ride forward from 0m to -920m incrementally
  for (let z = 0; z >= -920; z -= 4) {
    const res = computeRoadChunkWindowUpdates({
      chunkStartZs: startZs,
      chunkLength: CHUNK_LEN,
      playerZ: z,
      focusZ: z,
    });
    for (const u of res.updates) {
      startZs[u.index] = u.startZ;
    }
    assert.ok(coversZ(startZs, z), `Missing road chunk at playerZ=${z}`);
    assert.ok(coversZ(startZs, z - 120), `Missing ahead road chunk at z=${z - 120}`);
  }

  // 2. Enter Re-Film -> jump backward from -920m to -35m (earlier recorded clip start)
  const enterJump = computeRoadChunkWindowUpdates({
    chunkStartZs: startZs,
    chunkLength: CHUNK_LEN,
    playerZ: -35,
    focusZ: -25,
  });
  assert.equal(enterJump.updates.length, CHUNK_COUNT);
  for (const u of enterJump.updates) {
    startZs[u.index] = u.startZ;
  }
  assert.ok(coversZ(startZs, -35), 'Bike position must have road after rewind jump');
  assert.ok(coversZ(startZs, -25), 'Freecam position must have road after rewind jump');
  assert.ok(coversZ(startZs, -220), 'Road ahead must be present after rewind jump');

  // 3. Scrub or fly freecam backward smoothly toward +60m
  for (let z = -35; z <= 60; z += 4) {
    const res = computeRoadChunkWindowUpdates({
      chunkStartZs: startZs,
      chunkLength: CHUNK_LEN,
      playerZ: z,
      focusZ: z + 15,
    });
    for (const u of res.updates) {
      startZs[u.index] = u.startZ;
    }
    assert.ok(coversZ(startZs, z), `Missing road chunk while scrubbing backward at z=${z}`);
    assert.ok(coversZ(startZs, z + 15), `Missing road chunk under freecam while moving backward at z=${z + 15}`);
  }

  // 4. Exit Re-Film -> jump forward back to -920m
  const exitJump = computeRoadChunkWindowUpdates({
    chunkStartZs: startZs,
    chunkLength: CHUNK_LEN,
    playerZ: -920,
    focusZ: -920,
  });
  for (const u of exitJump.updates) {
    startZs[u.index] = u.startZ;
  }
  assert.ok(coversZ(startZs, -920), 'Bike position must have road when exiting replay');

  // 5. Extreme freecam distance is clamped around playerZ so road under bike never disappears
  const clampedAnchor = resolveRoadChunkWindowAnchorZ(-200, -1000, 95);
  assert.equal(clampedAnchor, -247.5);
});

test('Replay playback steps independently from Montage Studio scrub/preview/MP4 frames', () => {
  // Paused replay holds exact user frame even when montage advances
  const paused = stepIndependentReplayFrame({
    replayActive: true,
    replayPlaying: false,
    currentTimeSec: 4.25,
    durationSec: 10,
    loop: true,
    dt: 1 / 30,
  });
  assert.equal(paused.didAdvance, false);
  assert.equal(paused.nextTimeSec, 4.25);
  assert.equal(paused.nextPlaying, false);

  // Playing replay steps from its own playhead and wraps independently on loop=true
  const looped = stepIndependentReplayFrame({
    replayActive: true,
    replayPlaying: true,
    currentTimeSec: 9.98,
    durationSec: 10,
    loop: true,
    dt: 0.05,
  });
  assert.equal(looped.didAdvance, true);
  assert.ok(looped.nextTimeSec < 0.1, `Expected looped wrap, got ${looped.nextTimeSec}`);
  assert.equal(looped.nextPlaying, true);

  // Non-looping replay stops cleanly at clip end instead of following longer montage
  const ended = stepIndependentReplayFrame({
    replayActive: true,
    replayPlaying: true,
    currentTimeSec: 9.98,
    durationSec: 10,
    loop: false,
    dt: 0.05,
  });
  assert.equal(ended.didAdvance, true);
  assert.equal(ended.nextTimeSec, 10);
  assert.equal(ended.nextPlaying, false);
});

test('Montage timeline maps cleanly onto custom Replay In-Out trim windows', () => {
  const full = normalizeReplayTrimRange(15, 0, 15);
  assert.deepEqual(full, { trimStartSec: 0, trimEndSec: 15 });

  // Clamps out-of-bounds and enforces minimum span when end <= start
  const clamped = normalizeReplayTrimRange(12, 10, 8);
  assert.equal(clamped.trimStartSec, 10);
  assert.equal(clamped.trimEndSec, 10.25);

  const clampedEnd = normalizeReplayTrimRange(12, 12, 12);
  assert.equal(clampedEnd.trimStartSec, 11.75);
  assert.equal(clampedEnd.trimEndSec, 12);

  // Moving Out earlier than In with anchor='end' pulls Start back cleanly
  const pulledStart = normalizeReplayTrimRange(12, 6, 3, 'end');
  assert.equal(pulledStart.trimStartSec, 2.75);
  assert.equal(pulledStart.trimEndSec, 3);

  // Maps Montage 0..6s linearly onto Replay 4..10s regardless of replay pause state
  assert.ok(
    Math.abs(
      mapMontageTimeToReplayTime({
        montageTimeSec: 0,
        montageTotalDurationSec: 6,
        clipDurationSec: 15,
        trimStartSec: 4,
        trimEndSec: 10,
      }) - 4
    ) < 1e-6
  );
  assert.ok(
    Math.abs(
      mapMontageTimeToReplayTime({
        montageTimeSec: 3,
        montageTotalDurationSec: 6,
        clipDurationSec: 15,
        trimStartSec: 4,
        trimEndSec: 10,
      }) - 7
    ) < 1e-6
  );
  assert.ok(
    Math.abs(
      mapMontageTimeToReplayTime({
        montageTimeSec: 6,
        montageTotalDurationSec: 6,
        clipDurationSec: 15,
        trimStartSec: 4,
        trimEndSec: 10,
      }) - 10
    ) < 1e-6
  );

  // Slow-mo: 10s Montage spanning 2s Replay window (5s..7s) maps smoothly at 0.2x
  assert.ok(
    Math.abs(
      mapMontageTimeToReplayTime({
        montageTimeSec: 5,
        montageTotalDurationSec: 10,
        clipDurationSec: 15,
        trimStartSec: 5,
        trimEndSec: 7,
      }) - 6
    ) < 1e-6
  );
});

test('Firebase remix validation detects placeholder configs and scopes default admin email', () => {
  assert.equal(isValidFirebaseConfig(null), false);
  assert.equal(
    isValidFirebaseConfig({
      projectId: 'remixed-project-id',
      apiKey: 'AIzaSyFake',
      appId: '1:123:web:abc',
    }),
    false
  );
  assert.equal(
    isValidFirebaseConfig({
      projectId: 'default_ghp_project',
      apiKey: 'AIzaSyFake',
      appId: '1:123:web:abc',
    }),
    false
  );
  assert.equal(
    isValidFirebaseConfig({
      projectId: 'my-real-remix-123',
      apiKey: 'AIzaSyRealKey123',
      appId: '1:999:web:def',
      firestoreDatabaseId: '(default)',
    }),
    true
  );

  // Never fall back to a hardcoded personal email; require explicit env override or Firestore /admins doc
  assert.equal(resolveCloudAdminEmail(undefined, 'any-project-id'), '');
  assert.equal(resolveCloudAdminEmail('   ', 'some-remixed-project'), '');
  assert.equal(
    resolveCloudAdminEmail('remixer@example.com', 'some-remixed-project'),
    'remixer@example.com'
  );
  assert.equal(
    resolveCloudAdminEmail('  remixer@example.com  '),
    'remixer@example.com'
  );
});

test('Montage WebGL recording buffer caps short edge on constrained GPUs and VideoEncoder backpressure drains queue', async () => {
  assert.deepEqual(computeSafeMontageWebglSize(1080, 1920, null), {
    width: 1080,
    height: 1920,
  });
  assert.deepEqual(computeSafeMontageWebglSize(1080, 1920, 720), {
    width: 720,
    height: 1280,
  });
  assert.deepEqual(computeSafeMontageWebglSize(1920, 1080, 720), {
    width: 1280,
    height: 720,
  });
  assert.deepEqual(computeSafeMontageWebglSize(720, 1280, 720), {
    width: 720,
    height: 1280,
  });

  // Immediate return when queue is below threshold
  const fastEncoder = {
    encodeQueueSize: 1,
    state: 'configured',
    ondequeue: null as ((ev: Event) => unknown) | null,
  };
  await waitForEncoderQueueDrain(fastEncoder, 2);

  // Waits until ondequeue lowers encodeQueueSize below threshold
  let drained = false;
  const busyEncoder = {
    encodeQueueSize: 3,
    state: 'configured',
    ondequeue: null as ((ev: Event) => unknown) | null,
  };
  const drainPromise = waitForEncoderQueueDrain(busyEncoder, 2).then(() => {
    drained = true;
  });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(drained, false);
  busyEncoder.encodeQueueSize = 1;
  busyEncoder.ondequeue?.({} as Event);
  await drainPromise;
  assert.equal(drained, true);
  assert.equal(busyEncoder.ondequeue, null);

  // Unblocks cleanly if cancelled/aborted mid-wait
  let stopped = false;
  const stalledEncoder = {
    encodeQueueSize: 4,
    state: 'configured',
    ondequeue: null as ((ev: Event) => unknown) | null,
  };
  const cancelPromise = waitForEncoderQueueDrain(stalledEncoder, 2, () => stopped);
  setTimeout(() => {
    stopped = true;
  }, 10);
  await cancelPromise;
  assert.equal(stalledEncoder.ondequeue, null);
});

test('Traffic car LOD thresholds and LODManager coincide with Settings LOD mode, LOD distance, and render distance', () => {
  const balancedDefault = resolveVehicleLodThresholds({
    quality: 'balanced',
    lodMode: 'balanced',
    lodDistanceMeters: 140,
    renderDistanceMeters: 350,
  });
  const aggressiveDefault = resolveVehicleLodThresholds({
    quality: 'balanced',
    lodMode: 'aggressive',
    lodDistanceMeters: 140,
    renderDistanceMeters: 350,
  });
  const offDefault = resolveVehicleLodThresholds({
    quality: 'balanced',
    lodMode: 'off',
    lodDistanceMeters: 140,
    renderDistanceMeters: 350,
  });
  const farSlider = resolveVehicleLodThresholds({
    quality: 'balanced',
    lodMode: 'balanced',
    lodDistanceMeters: 300,
    renderDistanceMeters: 350,
  });
  const nearSlider = resolveVehicleLodThresholds({
    quality: 'balanced',
    lodMode: 'balanced',
    lodDistanceMeters: 40,
    renderDistanceMeters: 350,
  });

  // Strict tier ordering
  assert.ok(balancedDefault.lod1Meters < balancedDefault.lod2Meters);
  assert.ok(balancedDefault.lod2Meters < balancedDefault.cullMeters);

  // Aggressive switches sooner than Balanced, which switches sooner than larger LOD distance
  assert.ok(aggressiveDefault.lod1Meters < balancedDefault.lod1Meters);
  assert.ok(aggressiveDefault.lod2Meters < balancedDefault.lod2Meters);
  assert.ok(nearSlider.lod1Meters < balancedDefault.lod1Meters && balancedDefault.lod1Meters < farSlider.lod1Meters);
  assert.ok(nearSlider.lod2Meters < balancedDefault.lod2Meters && balancedDefault.lod2Meters < farSlider.lod2Meters);

  // Off keeps vehicles at LOD0 all the way up to cullMeters (never downgrades to LOD1/LOD2)
  assert.ok(offDefault.lod1Meters > offDefault.cullMeters);
  assert.equal(
    computeLodTier({ distanceMeters: 220, currentTier: 0, thresholds: offDefault }),
    0
  );
  assert.equal(
    computeLodTier({ distanceMeters: offDefault.cullMeters + 10, currentTier: 0, thresholds: offDefault }),
    3
  );

  // Live LODManager.setRenderOptions switches a vehicle 80m away cleanly across modes/distances
  const lod = new LODManager('balanced', undefined, {
    lcg3LodMode: 'balanced',
    lcg3LodDistance: 140,
    renderDistance: 350,
    occlusionCulling: true,
  });
  const root = new THREE.Group();
  root.position.set(0, 0, -80);
  const lod0 = new THREE.Group();
  const lod1 = new THREE.Group();
  const lod2 = new THREE.Mesh();
  const shadow = new THREE.Mesh();
  root.add(lod0, lod1, lod2, shadow);

  const entry = lod.register({
    category: 'vehicle',
    root,
    lod0,
    lod1,
    lod2,
    shadow,
    boundingRadius: 2.5,
    centerOffsetY: 1,
    occlusionHeight: 1.5,
  });

  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 600);
  cam.position.set(0, 1.5, 0);
  cam.lookAt(0, 0, -100);
  cam.updateMatrixWorld();

  // At 80m with balanced 140m (lod1=59, lod2=129) -> tier 1 (2-box proxy)
  lod.update(cam);
  assert.equal(entry.currentTier, 1);
  assert.equal(lod0.visible, false);
  assert.equal(lod1.visible, true);

  // Raising LOD switch distance to 300m -> tier 0 (full GLB detail)
  lod.setRenderOptions({ lcg3LodDistance: 300 });
  lod.update(cam);
  assert.equal(entry.currentTier, 0);
  assert.equal(lod0.visible, true);
  assert.equal(lod1.visible, false);

  // Lowering LOD switch distance to 40m -> tier 2 (far impostor)
  lod.setRenderOptions({ lcg3LodDistance: 40 });
  lod.update(cam);
  assert.equal(entry.currentTier, 2);
  assert.equal(lod2.visible, true);

  // Turning LOD mode Off restores full GLB LOD0 at 80m
  lod.setRenderOptions({ lcg3LodMode: 'off' });
  lod.update(cam);
  assert.equal(entry.currentTier, 0);
  assert.equal(lod0.visible, true);
  assert.equal(lod1.visible, false);
  assert.equal(lod2.visible, false);
});

test('character variants normalize, compare, sanitize by Dev Studio availability, and extract for multiplayer', () => {
  assert.equal(CHARACTER_VARIANTS.length, 4);
  assert.equal(CHARACTER_VARIANTS[0].id, 'default');
  assert.equal(CHARACTER_VARIANTS[0].name, 'Navy Blue and Yellow');
  assert.equal(getCharacterVariantOption('default').name, 'Navy Blue and Yellow');

  const v1 = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    rider: { ...DEFAULT_BIKE_CONFIG.rider, characterVariant: 'cyclist-1' },
  });
  const v2 = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    rider: { ...DEFAULT_BIKE_CONFIG.rider, characterVariant: 'cyclist-2' },
  });
  const invalid = normalizeBikeConfig({
    ...DEFAULT_BIKE_CONFIG,
    rider: {
      ...DEFAULT_BIKE_CONFIG.rider,
      characterVariant: 'unknown-variant' as unknown as 'default',
    },
  });

  assert.equal(v1.rider.characterVariant, 'cyclist-1');
  assert.equal(v2.rider.characterVariant, 'cyclist-2');
  assert.equal(invalid.rider.characterVariant, 'default');
  assert.equal(areBikeConfigsEqual(v1, v2), false);
  assert.equal(areBikeConfigsEqual(v1, normalizeBikeConfig(v1)), true);

  // Disabled variant resets back to 'default' for both players and dev
  const sanitizedPlayer = sanitizeBikeConfigOwnership(v1, [], false, () => 0, {
    isItemAvailable: (id) => id !== 'feature:character-cyclist-1',
  });
  const sanitizedDev = sanitizeBikeConfigOwnership(v2, [], true, () => 0, {
    isItemAvailable: (id) => id !== 'feature:character-cyclist-2',
  });
  const keptPlayer = sanitizeBikeConfigOwnership(v1, [], false, () => 0, {
    isItemAvailable: () => true,
  });

  assert.equal(sanitizedPlayer.rider.characterVariant, 'default');
  assert.equal(sanitizedDev.rider.characterVariant, 'default');
  assert.equal(keptPlayer.rider.characterVariant, 'cyclist-1');

  const appearance = extractBikeAppearance(v1);
  assert.equal(appearance.characterVariant, 'cyclist-1');

  const cockpitLoadedV1 = Object.fromEntries(
    resolveRequiredCockpitModelIds(v1).map((id) => [id, true])
  );
  const charOnlySnap = evaluateBikeAssetLoading(v1, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: true,
    jayjoGlbLoaded: false,
    mtbForkLoaded: {},
    cockpitLoaded: cockpitLoadedV1,
  });
  assert.equal(charOnlySnap.ready, false);
  assert.equal(charOnlySnap.characterLoadingOnly, true);
  assert.equal(charOnlySnap.characterVariantId, 'cyclist-1');
  assert.equal(charOnlySnap.characterLabel, 'Rose Team Kit');
  assert.ok(
    charOnlySnap.items.some(
      (it) => it.kind === 'character' && it.label === 'Rose Team Kit Rider Rig (GLB)'
    )
  );

  const cockpitLoadedDefault = Object.fromEntries(
    resolveRequiredCockpitModelIds(DEFAULT_BIKE_CONFIG).map((id) => [id, true])
  );
  const defaultSnap = evaluateBikeAssetLoading(DEFAULT_BIKE_CONFIG, {
    tsunamiGlbLoaded: true,
    nandorGlbLoaded: true,
    jayjoGlbLoaded: false,
    mtbForkLoaded: {},
    cockpitLoaded: cockpitLoadedDefault,
  });
  assert.equal(defaultSnap.characterLabel, 'Navy Blue and Yellow');
  assert.ok(
    defaultSnap.items.some(
      (it) => it.kind === 'character' && it.label === 'Navy Blue and Yellow Rider Rig (GLB)'
    )
  );
});
