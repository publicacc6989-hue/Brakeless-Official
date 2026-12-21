import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FixedGearAudio } from './audio';
import { buildTrackBike, BIKE_GEO, BuiltTrackBike } from './bikeBuilder';
import { buildMtbBike } from './mtbBuilder';
import {
  MultiplayerBikeAppearance,
  MultiplayerPlayerState,
  MultiplayerPlayerTransform,
  clampMultiplayerLodDistanceM,
  computeRemotePlayerLodTier,
} from './multiplayerTypes';
import {
  onDevCustomModelReady,
  onDevCustomPartsMounted,
  resolveActiveCustomWheelset,
} from './devCustomModels';
import {
  disposeRendererHdriCache,
  getCachedDevHdriBundle,
  loadDevHdriBundle,
} from './devHdriSky';
import type {
  DevBikeTuneSpec,
  DevCameraRigConfig,
  DevCharacterRigConfig,
  DevMapHdriSpec,
  DevSprintRigConfig,
} from './devStudioTypes';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes';
import {
  createDefaultDevCameraRigConfig,
  createDefaultDevCharacterRigConfig,
  createDefaultDevSprintRigConfig,
  getBikeTuneFrameKeyForConfig,
  normalizeDevBikeTunesMap,
  normalizeDevCameraRigConfig,
  normalizeDevCharacterRigConfig,
  normalizeDevCharacterRigConfigsMap,
  normalizeDevSprintRigConfig,
  normalizeDevSprintRigConfigsMap,
  classifyHandlebarPoseType,
  resolveCharacterRigConfigForFrameAndBar,
  resolveSprintRigConfigForFrameAndBar,
  resolveFrameAccelFactor,
  resolveFrameHopHeightM,
  resolveFrameWeightKg,
  resolveFrameWheelieAngleDeg,
} from './devStudioMath';
import { onJayJoGlbReady } from './jayjoCharacterGlb';
import { ensureBikeAssetsLoaded, getLiveBikeAssetLoadingSnapshot } from './bikeLoading';
import {
  clampMtbCogIndex,
  computeCadenceRpm,
  computeCrankDeltaFromWheel,
  computeMtbCrankDelta,
  computeSprintTopSpeedCadenceScale,
  getGearOption,
  getGearRatio,
  getMtbCogTeeth,
  getMtbFrameGeometry,
  getMtbWheelOuterRadius,
  MtbShiftState,
  stepMtbDerailleurShift,
  WHEEL_RADIUS,
} from './chainMath';
import { onAnyMtbModelReady } from './mtbModels';
import {
  BikeVerticalState,
  MAX_REVERSE_PUSH_SPEED_MPS,
  StopAndReverseState,
  WheelieState,
  advanceFixieSwayPhase,
  applyFirstPersonLookDrag,
  clampChestMountFov,
  clampFirstPersonFov,
  clampShadowDistance,
  computeEffectiveBikeAccelScale,
  computeSkidLeanRad,
  computeSprintSwayTarget,
  computeWheeliePivotOffset,
  createInitialBikeVerticalState,
  createInitialStopAndReverseState,
  FAST_CRASH_RAGDOLL_SPEED_MPS,
  MOUNTAIN_FATAL_RAGDOLL_DURATION_SEC,
  WIPEOUT_RAGDOLL_DURATION_SEC,
  createInitialWheelieState,
  evaluateWipeoutRagdollTrigger,
  getSprintSwayDampRate,
  stepBicycleSteering,
  stepBikeVerticalPhysics,
  stepReversePushSpeed,
  stepSkidPhysics,
  stepSkidWheelAngles,
  stepSprintIntensity,
  stepStopAndReverseState,
  stepWheeliePhysics,
} from './rideMath';
import { buildRiderRig, RiderRig } from './riderRig';
import {
  OrientedBikeFootprint,
  checkOrientedBikeNearMiss,
  checkOrientedBikeTrafficCollision,
  checkTrafficCollision,
  getRoadCenterX,
  getRoadCurvatureRate,
  getRoadDims,
  getRoadElevationY,
  getRoadGradePercent,
  getRoadPitchAngle,
  getRoadYawAngle,
  setTerrainSeed,
  solveStandMountTransform,
  solveTwoWheelRoadContact,
} from './roadMath';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { MeasuredBikeTireMetrics, measureBuiltBikeTireMetrics } from './tireContact';
import { onTsunamiGlbReady } from './tsunamiGlb';
import {
  BikeConfig,
  ALL_MTB_FRAMESETS,
  FRAMESETS,
  FreecamControlKey,
  GamePhase,
  GameSettings,
  HANDLEBARS,
  HudTelemetry,
  MapId,
  MTB_DEFAULT_COG_INDEX,
  MTB_FRAMESETS,
  MTB_WHEELSETS,
  RunSummary,
  SkidType,
  DEFAULT_SETTINGS,
  DEFAULT_BIKE_CONFIG,
  isTrafficDisabledForMap,
} from './types';
import { buildWorld, createStandbyWorld, MountainWorld } from './worldBuilder';
import {
  ALLEYCAT_MAIN_HALF_W,
  stepAlleycatPhysics,
} from './alleycatMath';
import { stepLcg3FreeRoamPhysics } from './lcg3CollisionMath';
import { computeLcg3FogParams } from './lcg3OcclusionMath';
import { isLcg3AssetCached, releaseLcg3CachedAsset } from './lcg3World';
import {
  CITY_SPAWN_X,
  CitySkyMood,
  computeCityEffectiveRenderDistance,
  computeCityFogParams,
  computeCitySunDirection,
  resolveCitySkyMood,
} from './cityOcclusionMath';
import { CityGraphicsSystem } from './cityGraphics';
import { isCityAssetCached, releaseCityCachedAsset } from './cityWorld';
import { computeStagedLoadState, getMapLoadingProfile } from './mapLoadingProfile';
import {
  getSwissAlpsRoadCenterX,
  getSwissAlpsRoadYawAngle,
  getSwissAlpsSurfaceY,
  stepSwissAlpsFreeRoamPhysics,
} from './swissAlpsMath';
import {
  EnvironmentAtmosphere,
  SPEED_CALIBRATION_RATIO,
  computeCalibratedSpeedProfile,
  computeEnvironmentAtmosphere,
  computeWeatherPhysics,
  convertWorldMpsToDisplayKmh,
  isNightLightsActive,
  normalizeTimeMinutes,
} from './environmentMath';
import {
  DraftingResult,
  computeDraftingEffect,
  getPhilippinesCurvatureRate,
  getPhilippinesElevationY,
  getPhilippinesGradePercent,
  getPhilippinesLapNumber,
  getPhilippinesPitchAngle,
  getPhilippinesRoadCenterX,
  getPhilippinesRoadHalfWidth,
  getPhilippinesYawAngle,
  getPhilippinesZoneName,
} from './philippinesMath';
import {
  COOLDOWN_NORMAL_SEC,
  StaminaState,
  getMtbGearPerformance,
  stepStamina,
} from './staminaMath';
import {
  CRITERIUM_BREAKAWAY_GAP_M,
  CRITERIUM_PRE_RACE_COUNTDOWN_SEC,
  CRITERIUM_RACE_DISTANCE,
  CRITERIUM_RIDER_DRAFT_DRAG_REDUCTION,
  CollidableRaceRider,
  RaceRiderSnapshot,
  RaceStaminaState,
  RaceWindState,
  WindLabel,
  computeEscortMotorcycleTargets,
  computeRaceRiderDraft,
  computeSprintBlockSteer,
  createInitialRaceWind,
  evaluateAeroMode,
  isRiderAloneInFront,
  isSprintingRiderBlocked,
  stepRacePackCollisionsAndClash,
  stepRaceStamina,
  stepRaceWind,
} from './criteriumRaceMath';
import { buildWorkshopScene, createRearHubBikeStand, WorkshopScene } from './workshopBuilder';
import type { LodFrameStats } from './lodManager';
import {
  computeClashCrashChance,
  computeSpeedSkillBonusKmh,
  computeSpeedSkillBonusMps,
  computeWindHeadwindResistanceFactor,
  computeWindResistanceDragReduction,
  DEFAULT_PLAYER_STATS,
  normalizePlayerStats,
  PlayerStats,
} from './playerStats';
import {
  DEFAULT_FREECAM_SPEED,
  MontageKeyframe,
  MontagePortraitResolution,
  MontagePose,
  MontageSample,
  clampFreecamSpeed,
  clampMontageDof,
  clampMontageTotalDuration,
  computeMatchedVerticalFov,
  computePortraitCropRect,
  computeSafeMontageWebglSize,
  getTotalMontageDuration,
  sampleMontageAtTime,
} from './montageMath';
import { MontageDofPass } from './montageDofPass';
import {
  GameplayReplayClip,
  GameplayReplayFrame,
  WorldReplaySnapshot,
  clampGameplayClipDuration,
  mapMontageTimeToReplayTime,
  normalizeReplayTrimRange,
  sampleReplayFrameAtTime,
  stepIndependentReplayFrame,
} from './replayMath';
import { loadCustomHandlebars } from './customHandlebars';
import { applySmoothShading } from './smoothShading';
import {
  MontageRecorderSession,
  MontageRecordingResult,
  createMontageRecorderSession,
} from './montageRecorder';
import {
  DRAG_SPRINT_COUNTDOWN_SEC,
  DRAG_SPRINT_DISTANCE_METERS,
  DRAG_SPRINT_MAX_FALSE_STARTS,
  DragSprintState,
  DragStrokeSide,
  createInitialDragSprintState,
  stepDragSprint,
  triggerDragSprintAction,
} from './dragSprintMath';
import { DRAG_PLAYER_LANE_X } from './seasideDragWorld';
import type { DragMatchFoundPayload } from './multiplayerClient';

export interface InputState {
  left: boolean;
  right: boolean;
  pedal: boolean;
  sprint: boolean;
  skid: boolean;
  backpedal: boolean;
  hop: boolean;
  wheelie: boolean;
  steerAnalog: number; // -1..1 for touch drag or smooth pad
}

interface EngineCallbacks {
  onHudUpdate: (telemetry: HudTelemetry) => void;
  onGameOver: (summary: RunSummary) => void;
  onPhaseChange?: (phase: GamePhase) => void;
  onMtbGearChange?: (engagedCogIndex: number, targetCogIndex: number) => void;
  onDragStateSync?: (payload: {
    distanceMeters: number;
    speedMps: number;
    crankAngle: number;
    sprintAmount: number;
  }) => void;
  onDragFalseStart?: (falseStarts: number, dq: boolean) => void;
  onDragFinish?: (timeSec: number) => void;
  onReplayRecordProgress?: (
    state: 'idle' | 'armed' | 'recording',
    elapsedSec: number,
    maxSec: number
  ) => void;
  onReplayClipRecorded?: (clip: GameplayReplayClip) => void;
  onReplayPlaybackUpdate?: (
    active: boolean,
    playing: boolean,
    timeSec: number,
    durationSec: number
  ) => void;
  onFpsUpdate?: (fps: number) => void;
  onMultiplayerStateSync?: (tx: MultiplayerPlayerTransform) => void;
}

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _bikeForward = new THREE.Vector3();
const _roadRight = new THREE.Vector3();
const _fpvPos = new THREE.Vector3();
const _fpvHeadQuat = new THREE.Quaternion();
const _fpvLookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _fpvLookQuat = new THREE.Quaternion();
const _skyRotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _skyRotMat4 = new THREE.Matrix4();
const _freecamLookDir = new THREE.Vector3();
const _freecamRightDir = new THREE.Vector3();
const _freecamAnchorWorld = new THREE.Vector3();
const _freecamWorldPos = new THREE.Vector3();
const _dofFocusWorld = new THREE.Vector3();

export class FixedGearEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private textures: ProceduralTextures;
  private world: MountainWorld;
  private workshop: WorkshopScene;
  private bike: BuiltTrackBike;
  private rider: RiderRig;
  private bikeAnchor: THREE.Group;
  private contactShadow: THREE.Mesh;
  private audio = new FixedGearAudio();
  private isSoftwareGl: boolean;
  private isInIframe: boolean;
  private contextLost = false;

  private bikeConfig: BikeConfig;
  private settings: GameSettings;
  private playerStats: PlayerStats = { ...DEFAULT_PLAYER_STATS };
  private callbacks: EngineCallbacks;

  private phase: GamePhase = 'title';
  private orientationPaused = false;
  private isCustomizing = false;
  private customizerRiderVisible = false;
  private builtMapId: MapId | null = null;
  private builtQuality: GameSettings['quality'] | null = null;
  private activeLoadToken = 0;
  private defaultRoomEnvTexture: THREE.Texture;
  private hdriSkyboxMesh: THREE.Mesh;
  private hdriSkyboxMaterial: THREE.ShaderMaterial;
  private cityGraphics: CityGraphicsSystem | null = null;
  private montageDofPass: MontageDofPass | null = null;
  private citySunDir = new THREE.Vector3(0.08, 0.4, -0.91).normalize();
  private cityShadowHalfExtent = 52;
  private lastRawDtSec = 0.016;
  private lastCityEnv: EnvironmentAtmosphere | null = null;
  private lastCityMood: CitySkyMood = 'day';
  private devMapHdris: Partial<Record<MapId, DevMapHdriSpec>> = {};
  private devFixieSprintConfig: DevSprintRigConfig = createDefaultDevSprintRigConfig();
  private devMtbSprintConfig: DevSprintRigConfig = createDefaultDevSprintRigConfig();
  private devSprintConfigs: Record<string, DevSprintRigConfig> = {};
  private devCharacterConfig: DevCharacterRigConfig = createDefaultDevCharacterRigConfig();
  private devCharacterConfigs: Record<string, DevCharacterRigConfig> = {};
  private devCameraConfig: DevCameraRigConfig = createDefaultDevCameraRigConfig();
  private devBikeTunes: Record<string, DevBikeTuneSpec> = {};
  private devMapStudioScenes: Partial<Record<MapId, MapStudioScene>> = {};
  private devMapStudioMeshes: MapStudioMeshAsset[] = [];
  private devMapStudioTextures: MapStudioTextureAsset[] = [];
  private hdriLoadSeq = 0;
  private cachedTireMetrics: MeasuredBikeTireMetrics | null = null;
  private glbListenerUnsubs: Array<() => void> = [];

  // Multiplayer remote players state
  private multiplayerActive = false;
  private remotePlayers = new Map<
    string,
    {
      root: THREE.Group;
      fullGroup: THREE.Group;
      lodGroup: THREE.Group;
      lodMat: THREE.MeshStandardMaterial;
      nameSprite: THREE.Sprite;
      target: MultiplayerPlayerState;
      current: MultiplayerPlayerState;
      appearance: MultiplayerBikeAppearance;
      bike: BuiltTrackBike | ReturnType<typeof buildMtbBike>;
      rider: RiderRig;
      clientId: string;
      distSq: number;
    }
  >();
  private remoteSortedScratch: Array<{
    root: THREE.Group;
    fullGroup: THREE.Group;
    lodGroup: THREE.Group;
    lodMat: THREE.MeshStandardMaterial;
    nameSprite: THREE.Sprite;
    target: MultiplayerPlayerState;
    current: MultiplayerPlayerState;
    appearance: MultiplayerBikeAppearance;
    bike: BuiltTrackBike | ReturnType<typeof buildMtbBike>;
    rider: RiderRig;
    clientId: string;
    distSq: number;
  }> = [];
  private remoteLodFrameGeo: THREE.BoxGeometry | null = null;
  private remoteLodRiderGeo: THREE.CapsuleGeometry | null = null;
  private mpStateSyncAccumSec = 0;
  private mpTimeSinceSendSec = 10;
  private mpLastSentState: MultiplayerPlayerTransform | null = null;

  // Physics & drivetrain state
  private playerZ = 0;
  private lateralOffset = 2.15; // start cleanly in downhill right lane
  private roamX = 1.6;
  private roamY = 0;
  private roamZ = 0;
  private roamGradePercent = 0;
  private roamDistanceMeters = 0;
  private lcg3WasReady = false;
  private speedMps = 16.5;
  private wheelSpinAngle = 0;
  private frontWheelSpinAngle = 0;
  private rearWheelSpinAngle = 0;
  private rearLockBaseAngle = 0;
  private skidRockPhase = 0;
  private wasSkidding = false;
  private crankAngle = 0.35;
  private prevDragStepCrankAngle = 0.35;
  private steerAngle = 0;
  private steerVel = 0;
  private bikeHeading = 0;
  private leanAngle = 0;
  private bikeRockAngle = 0;
  private sprintSwayPhase = 0;
  private fixieSwayPhase = 0;
  private skidIntensity = 0;
  private skidTailYaw = 0;
  private skidTailVel = 0;
  private frontCounterSteer = 0;
  private skidType: SkidType = 'none';
  private lastSteerSign = 0;
  private timeSinceSteerFlip = 99;
  private tuckIntensity = 0;
  private sprintIntensity = 0;
  private brakeIntensity = 0;
  private stopAndReverse: StopAndReverseState = createInitialStopAndReverseState();
  private verticalState: BikeVerticalState = createInitialBikeVerticalState(0);
  private wheelieState: WheelieState = createInitialWheelieState();
  private hopKeyWasDown = false;
  private pendingHopTrigger = false;
  private lastGroundSurfaceY = 0;
  private mtbShiftState: MtbShiftState = {
    shifterCogIndex: MTB_DEFAULT_COG_INDEX,
    engagedCogIndex: MTB_DEFAULT_COG_INDEX,
    shiftCrankProgress: 0,
  };
  private standSpinning = false;
  private elapsedSec = 0;
  private score = 0;
  private skidPoints = 0;
  private bestScore = 0;
  private nearMisses = 0;
  private comboMultiplier = 1;
  private comboTimer = 0;
  private topSpeedKmh = 60;
  private invulnTimer = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private curbBumpCooldownSec = 0;
  private showcaseSpinSpeed = 2.6;
  private staminaState: StaminaState = { stamina: 100, inCooldown: false };
  private staminaCooldownSec = COOLDOWN_NORMAL_SEC;
  private staminaRemainingRecoverySec = 0;
  private isSprintingActive = false;
  private draftingResult: DraftingResult = {
    active: false,
    category: null,
    label: '',
    strength: 0,
    dragReduction: 0,
    towAccel: 0,
  };
  private phZone = '6-Lane Highway';
  private critLap = 1;
  private windIntensity01 = 0;
  private isWindDucking = false;

  // Criterium Race state (philippines-race)
  private raceCountdownSec = 0;
  private raceElapsedSec = 0;
  private raceWindState: RaceWindState = createInitialRaceWind();
  private raceWindSpeedKmh = 12;
  private raceWindLabel: WindLabel = 'LIGHT WIND';
  private raceWindIntensity01 = 0.25;
  private raceWindExposed = false;
  private raceAeroRequested = false;
  private raceAeroEligible = false;
  private raceAeroActive = false;
  private raceAeroIntensity = 0;
  private raceStaminaState: RaceStaminaState = {
    stamina: 100,
    inCooldown: false,
    final300mBoosted: false,
  };
  private raceFinalBoostActive = false;
  private raceRank = 1;
  private raceTotalRiders = 11;
  private raceRemainingMeters = CRITERIUM_RACE_DISTANCE;
  private playerRagdollTimer = 0;
  private playerRagdollSeed = 1;
  private pendingMountainCrashSummary: RunSummary | null = null;
  private playerBumpConsistency = 0;
  private playerClashCooldown = 0;
  private clashAlertTimer = 0;
  private breakawayGapMeters = 0;
  private blockingAlertTimer = 0;

  // Drag Sprint state (drag-sprint: Fixies-only 200m seaside sprint)
  private dragSprintState: DragSprintState = createInitialDragSprintState();
  private pendingDragMatch: DragMatchFoundPayload | null = null;
  private dragSyncAccum = 0;
  private dragRemoteOpponent: {
    distMeters: number;
    speedMps: number;
    crankAngle: number;
    sprintAmount: number;
    finishedTimeSec: number | null;
  } | null = null;

  // Showcase, Orbit, Workshop Freecam & Tokyo Freecam state
  private showcaseYaw = 1.15;
  private showcasePitch = 0.14;
  private customizerCamMode: 'orbit' | 'freecam' = 'orbit';
  private customizerSteerPreviewRad: number | null = null;
  private playOrbitYaw = 0.0;
  private playOrbitPitch = 0.24;
  private playOrbitDist = 3.35;
  private freecamPos = new THREE.Vector3(1.6, 2.4, 4.5);
  private freecamYaw = 0;
  private freecamPitch = -0.18;
  private freecamZoom = 1.0;
  private freecamTilt = 0;
  private freecamDof = 0;
  private freecamFollowTarget = false;
  private fpvLookYaw = 0;
  private fpvLookPitch = 0;
  private chestLookYaw = 0;
  private chestLookPitch = 0;
  private dragPointerId: number | null = null;

  // Freecam Montage preview, timeline scrub, rider toggle & MP4 export state
  private montageMode: 'idle' | 'preview' | 'recording' = 'idle';
  private montageActive = false;
  private montageRiderVisible = true;
  private montageStandGroup: THREE.Group | null = null;
  private montageStandDisposables: Array<{ dispose: () => void }> = [];
  private montageKeyframes: MontageKeyframe[] = [];
  private montageTotalDurationSec = 8;
  private montageTimeSec = 0;
  private montagePreviewCallbacks: {
    onProgress?: (t: number, total: number) => void;
    onComplete?: () => void;
  } | null = null;
  private montageRecordCancelled = false;
  private montageRecorderSession: MontageRecorderSession | null = null;
  private recordingTargetAspect: number | null = null;
  private recordingViewportAspect: number | null = null;

  // Gameplay clip capture & freecam replay state (1-30s)
  private replayRecordState: 'idle' | 'armed' | 'recording' = 'idle';
  private replayMaxDurationSec = 15;
  private replayCaptureElapsedSec = 0;
  private replayCaptureFrames: GameplayReplayFrame[] = [];
  private replayRecordedClip: GameplayReplayClip | null = null;
  private replayPlaybackActive = false;
  private replayPlaying = false;
  private replayLoop = true;
  private replayTimeSec = 0;
  private replayTrimStartSec = 0;
  private replayTrimEndSec = 0;
  private lastReplayRecordEmitMs = 0;
  private lastReplayPlaybackEmitMs = 0;
  private lastMontagePreviewEmitMs = 0;
  private preReplayBackup: {
    cameraPreset: GameSettings['cameraPreset'];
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
    verticalState: BikeVerticalState;
    wheelieState: WheelieState;
    stopAndReverse: StopAndReverseState;
    tuckIntensity: number;
    sprintIntensity: number;
    skidIntensity: number;
    skidType: SkidType;
    brakeIntensity: number;
    raceAeroIntensity: number;
    windIntensity01: number;
    playerRagdollTimer: number;
    playerRagdollSeed: number;
    worldSnapshot: WorldReplaySnapshot | null;
  } | null = null;
  private freecamKeys: Record<FreecamControlKey, boolean> = {
    fwd: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
    zoomIn: false,
    zoomOut: false,
    tiltLeft: false,
    tiltRight: false,
  };
  private isDraggingShowcase = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;

  // Loop & 60 FPS pacing
  private rafId = 0;
  private timerId = 0;
  private resizeRafId = 0;
  private modelRefreshRafId = 0;
  private lastResizeWidth = 0;
  private lastResizeHeight = 0;
  private disposed = false;
  private renderingPaused = false;
  private lastTimeMs = 0;
  private lastRenderMs = 0;
  private nextRenderMs = 0;
  private physicsAccumulator = 0;
  private hudEmitAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private measuredFps = 60;
  private devFpsFrames = 0;
  private devFpsWindowStartMs = 0;
  private skidParticleAccum = 0;
  private lastRearGroundY = 0;
  private raceSnapshotsBuffer: RaceRiderSnapshot[] = [];
  private raceCollidablesBuffer: CollidableRaceRider[] = [];

  public input: InputState = {
    left: false,
    right: false,
    pedal: false,
    sprint: false,
    skid: false,
    backpedal: false,
    hop: false,
    wheelie: false,
    steerAnalog: 0,
  };

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialBike: BikeConfig,
    initialSettings: GameSettings,
    initialBestScore: number,
    callbacks: EngineCallbacks,
    initialStats?: PlayerStats
  ) {
    this.container = container;
    const initialMapId: MapId = initialSettings.mapId ?? 'mountain';
    this.bikeConfig =
      initialMapId === 'philippines-race' && initialBike.category !== 'mtb'
        ? { ...initialBike, category: 'mtb' }
        : { ...initialBike };
    this.settings = { ...initialSettings };
    this.playerStats = normalizePlayerStats(initialStats);
    this.bestScore = initialBestScore;
    this.callbacks = callbacks;

    this.isInIframe = (() => {
      try {
        return typeof window !== 'undefined' && window.self !== window.top;
      } catch {
        return true;
      }
    })();

    const devMem =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
        : undefined;
    const cpuCores =
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
    const isLowEndMemOrCpu =
      (typeof devMem === 'number' && devMem <= 4) ||
      (typeof cpuCores === 'number' && cpuCores <= 4);

    const wantAntialias =
      initialSettings.quality !== 'low' && !this.isInIframe && !isLowEndMemOrCpu;
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: wantAntialias,
        preserveDrawingBuffer: false,
        powerPreference: this.isInIframe ? 'default' : 'high-performance',
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
      });
    }

    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQualityPixelRatio();

    const width = Math.max(2, container.clientWidth);
    const height = Math.max(2, container.clientHeight);
    this.lastResizeWidth = width;
    this.lastResizeHeight = height;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Scene & Map-Aware Sky / Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xbcd4ea);
    this.scene.fog = new THREE.FogExp2(0xbcd4ea, 0.0046);

    const roomEnv = new RoomEnvironment();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.defaultRoomEnvTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.defaultRoomEnvTexture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const skyGeo = new THREE.BoxGeometry(10, 10, 10);
    this.hdriSkyboxMaterial = new THREE.ShaderMaterial({
      name: 'HdriEarlyZSkybox',
      uniforms: {
        uSkyCube: { value: null },
        uSkyIntensity: { value: 1.0 },
        uBlurriness: { value: 0.0 },
        uSkyRotation: { value: new THREE.Matrix3() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          vec4 viewPos = mat4(mat3(viewMatrix)) * vec4(position, 1.0);
          vec4 clipPos = projectionMatrix * viewPos;
          gl_Position = clipPos.xyww;
        }
      `,
      fragmentShader: `
        uniform samplerCube uSkyCube;
        uniform float uSkyIntensity;
        uniform float uBlurriness;
        uniform mat3 uSkyRotation;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = uSkyRotation * normalize(vWorldDir);
          vec4 texColor = uBlurriness > 0.001
            ? textureCube(uSkyCube, dir, uBlurriness * 6.0)
            : textureCube(uSkyCube, dir);
          texColor.rgb *= uSkyIntensity;
          gl_FragColor = vec4(texColor.rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.hdriSkyboxMesh = new THREE.Mesh(skyGeo, this.hdriSkyboxMaterial);
    this.hdriSkyboxMesh.renderOrder = 10000;
    this.hdriSkyboxMesh.frustumCulled = false;
    this.hdriSkyboxMesh.matrixAutoUpdate = false;
    this.hdriSkyboxMesh.visible = false;
    this.scene.add(this.hdriSkyboxMesh);

    this.camera = new THREE.PerspectiveCamera(
      initialSettings.cameraFov || 62,
      width / height,
      0.15,
      650
    );

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f4e3c, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.mapSize.width = initialSettings.quality === 'low' ? 512 : 1024;
    this.sunLight.shadow.mapSize.height = initialSettings.quality === 'low' ? 512 : 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 90;
    const d = clampShadowDistance(initialSettings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance);
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.applyShadowSettings();

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.rimLight.position.set(-18, 12, -25);
    this.scene.add(this.rimLight);

    const maxAniso =
      this.isInIframe || this.isSoftwareGl
        ? 1
        : Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextures(maxAniso);
    const initialMap: MapId = initialSettings.mapId ?? 'mountain';
    setTerrainSeed(104729, initialMap);
    // Title screen does not preview or download course maps; keep a lightweight standby world until Play
    this.world = createStandbyWorld(initialMap);
    this.scene.add(this.world.root);

    this.workshop = buildWorkshopScene(this.textures);
    this.workshop.root.visible = true;
    this.scene.add(this.workshop.root);

    this.bikeAnchor = new THREE.Group();
    this.scene.add(this.bikeAnchor);

    const shadowGeo = new THREE.PlaneGeometry(0.9, 1.85);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.004;
    this.contactShadow.visible = false;
    this.bikeAnchor.add(this.contactShadow);

    this.bike = buildTrackBike(this.bikeConfig, this.textures);
    this.bike.framePivot.rotation.order = 'YXZ';
    this.rider = buildRiderRig(
      this.bikeConfig.accentColor,
      this.bikeConfig.rider,
      this.getActiveCharacterConfig(),
      this.devCameraConfig
    );
    this.bike.framePivot.add(this.rider.root);
    this.bikeAnchor.add(this.bike.root);
    this.syncWorkshopStandForActiveBike();
    this.rebuildMontageStand();

    this.audio.setEnabled(initialSettings.soundEnabled);
    this.audio.setHubConfig(this.bikeConfig.mtbHub);
    this.applyWorkshopAtmosphere();
    this.resetRunState(false);
    this.updateShowcasePose(0);

    this.bindEvents();
    const syncLoadedModelAssets = () => {
      if (this.disposed) return;
      this.invalidateTireMetrics();
      this.cityGraphics?.invalidateBikeCache();
      this.syncWorkshopStandForActiveBike();
      this.rebuildMontageStand();
      if (this.isCustomizing || this.phase === 'title') {
        const standTx = this.getWorkshopBikeTransform();
        this.bike.root.position.set(standTx.x, standTx.y, standTx.z);
        this.bike.root.rotation.set(standTx.rx, 0, 0);
      } else if (this.phase !== 'loading') {
        this.positionBikeOnRoad();
      }
      if (!this.disposed && (this.phase !== 'playing' || this.montageActive)) {
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        if (this.renderingPaused) {
          this.renderSceneSafe();
        }
      }
    };
    const handleModelAssetsReady = () => {
      if (this.disposed || this.modelRefreshRafId !== 0) return;
      this.modelRefreshRafId = requestAnimationFrame(() => {
        this.modelRefreshRafId = 0;
        syncLoadedModelAssets();
      });
    };
    this.glbListenerUnsubs.push(
      onTsunamiGlbReady(handleModelAssetsReady, false),
      onJayJoGlbReady(handleModelAssetsReady, false),
      onAnyMtbModelReady(handleModelAssetsReady),
      onDevCustomModelReady(handleModelAssetsReady),
      onDevCustomPartsMounted(handleModelAssetsReady)
    );
    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || this.resizeRafId !== 0) return;
      this.resizeRafId = requestAnimationFrame(() => {
        this.resizeRafId = 0;
        this.handleResize();
      });
    });
    this.resizeObserver.observe(container);

    this.lastTimeMs = performance.now();
    this.lastRenderMs = this.lastTimeMs;
    this.nextRenderMs = this.lastTimeMs;
    this.scheduleNextTick();
  }

  private isLowEndDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
    return this.isSoftwareGl || mem <= 4 || cores <= 4;
  }

  private isCityShadowsEnabled(): boolean {
    return (
      !this.isSoftwareGl &&
      Boolean(this.settings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false)
    );
  }

  private getCityShadowHalfExtent(): number {
    const raw = clampShadowDistance(
      this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
    );
    const isLow = this.settings.quality === 'low' || this.isLowEndDevice();
    return THREE.MathUtils.clamp(raw, 28, isLow ? 46 : 80);
  }

  private isCityGraphicsActive(): boolean {
    return (
      !this.isCustomizing &&
      this.phase !== 'title' &&
      (this.settings.mapId ?? 'mountain') === 'city' &&
      this.builtMapId === 'city'
    );
  }

  private isCityFullFxActive(): boolean {
    return (
      this.isCityGraphicsActive() &&
      !this.isSoftwareGl &&
      Boolean(this.settings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false) &&
      this.phase !== 'loading'
    );
  }

  private ensureCityGraphics(): CityGraphicsSystem {
    if (!this.cityGraphics) {
      this.cityGraphics = new CityGraphicsSystem(this.scene);
    }
    return this.cityGraphics;
  }

  private syncCitySunShadowCamera(): void {
    const groundY = Number.isFinite(this.roamY) ? this.roamY : 0;
    this.ensureCityGraphics().syncSunShadowCamera(
      this.sunLight,
      this.camera,
      this.citySunDir,
      groundY,
      this.cityShadowHalfExtent
    );
  }

  private getEffectiveShadowQuality(): 'off' | 'low' | 'medium' | 'high' {
    if (this.settings.shadowQuality) {
      if (this.settings.shadowQuality === 'off') return 'off';
      return this.settings.shadowQuality;
    }
    return this.settings.shadowsEnabled ? 'medium' : 'off';
  }

  private applyAnisotropySetting(): void {
    const level = this.settings.anisotropyLevel ?? DEFAULT_SETTINGS.anisotropyLevel ?? 4;
    const maxCap = Math.max(1, this.renderer.capabilities.getMaxAnisotropy?.() ?? 4);
    const targetAniso = Math.min(maxCap, Math.max(1, Math.round(level)));
    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        const m = mat as unknown as Record<string, unknown>;
        const texKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap'];
        for (const k of texKeys) {
          const t = m[k];
          if (t instanceof THREE.Texture && t.anisotropy !== targetAniso) {
            t.anisotropy = targetAniso;
            t.needsUpdate = true;
          }
        }
      }
    });
  }

  private applyShadowSettings(): void {
    const activeMapId: MapId = this.settings.mapId ?? 'mountain';
    const inWorkshop = this.isCustomizing || this.phase === 'title';
    const isSwissAlps = !inWorkshop && activeMapId === 'swiss-alps';
    const isCity = !inWorkshop && activeMapId === 'city';
    const devMem =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
        : undefined;
    const isLowEndRam = typeof devMem === 'number' && devMem <= 4;
    const shadowQual = this.getEffectiveShadowQuality();
    const shadowsOn = isCity
      ? this.isCityShadowsEnabled() && shadowQual !== 'off'
      : !this.isSoftwareGl &&
        !isLowEndRam &&
        Boolean(this.settings.shadowsEnabled) &&
        shadowQual !== 'off';
    const wasEnabled = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = shadowsOn;
    const desiredShadowType =
      isSwissAlps || isCity ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (this.renderer.shadowMap.type !== desiredShadowType) {
      this.renderer.shadowMap.type = desiredShadowType;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.sunLight.castShadow = shadowsOn;
    this.sunLight.shadow.radius = isCity ? 0.0 : shadowQual === 'high' ? 2.5 : 1.5;

    if (!shadowsOn) {
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      if (wasEnabled) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      if (this.builtMapId === 'city') {
        this.world.setRenderOptions?.({ shadowsEnabled: false });
      }
      return;
    }

    const nextShadowSize = isCity
      ? shadowQual === 'low' || isLowEndRam
        ? 1024
        : shadowQual === 'high'
        ? 2048
        : 1536
      : shadowQual === 'high'
      ? 2048
      : shadowQual === 'low'
      ? 512
      : 1024;
    if (this.sunLight.shadow.mapSize.width !== nextShadowSize) {
      this.sunLight.shadow.mapSize.width = nextShadowSize;
      this.sunLight.shadow.mapSize.height = nextShadowSize;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    // Tight shadow frustum around bike & rider for Swiss Alps; texel-snapped forward frustum for City
    const d =
      inWorkshop || isSwissAlps
        ? 4.2
        : isCity
        ? this.getCityShadowHalfExtent()
        : clampShadowDistance(this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance);
    if (isCity) {
      this.cityShadowHalfExtent = d;
    }
    const near = inWorkshop || isSwissAlps ? 0.4 : isCity ? 4 : 2;
    const far =
      inWorkshop || isSwissAlps
        ? 26
        : isCity
        ? Math.max(150, d * 3.4)
        : Math.max(90, d * 2.5 + 35);
    this.sunLight.shadow.bias = isCity ? -0.0004 : -0.0005;
    this.sunLight.shadow.normalBias = isCity ? 0.035 : 0.02;

    const shadowCam = this.sunLight.shadow.camera;
    if (
      shadowCam.right !== d ||
      shadowCam.near !== near ||
      shadowCam.far !== far
    ) {
      shadowCam.left = -d;
      shadowCam.right = d;
      shadowCam.top = d;
      shadowCam.bottom = -d;
      shadowCam.near = near;
      shadowCam.far = far;
      shadowCam.updateProjectionMatrix();
    }
    if (isCity && this.builtMapId === 'city') {
      this.world.setRenderOptions?.({ shadowsEnabled: true, shadowDistance: d + 12 });
    }
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private getMontageFocusWorld(): THREE.Vector3 {
    if (this.isWorkshopFreecam()) {
      _dofFocusWorld.set(0, 0.52, 0);
      return _dofFocusWorld;
    }
    this.bikeAnchor.getWorldPosition(_dofFocusWorld);
    _dofFocusWorld.y += 0.72;
    return _dofFocusWorld;
  }

  private getActiveMontageDof(): number {
    if (!this.montageActive || !this.isFreecamActive()) return 0;
    return Math.max(0, Math.min(1, Number.isFinite(this.freecamDof) ? this.freecamDof : 0));
  }

  private renderSceneSafe(snapDofFocus = false, explicitDof01?: number): void {
    if (this.disposed || this.contextLost) return;
    if (this.container.clientWidth < 2 || this.container.clientHeight < 2) return;
    const isMontageFreecam = this.montageActive && this.isFreecamActive();
    const montageDof =
      explicitDof01 !== undefined
        ? Math.max(0, Math.min(1, Number.isFinite(explicitDof01) ? explicitDof01 : 0))
        : this.getActiveMontageDof();

    if (this.isCityFullFxActive() && this.lastCityEnv) {
      this.syncCitySunShadowCamera();
      this.ensureCityGraphics().render({
        renderer: this.renderer,
        scene: this.scene,
        camera: this.camera,
        sunLight: this.sunLight,
        sunDir: this.citySunDir,
        bikeRoot: this.bike.root,
        riderRoot: this.rider.root,
        worldRoot: this.world.root,
        workshopRoot: this.workshop.root,
        hdriSkyboxMesh: this.hdriSkyboxMesh,
        contactShadow: this.contactShadow,
        bikeAnchor: this.bikeAnchor,
        roamY: this.roamY,
        roamGradePercent: this.roamGradePercent,
        airClearanceM: this.verticalState.airClearanceM,
        cameraPreset: this.settings.cameraPreset,
        quality: this.settings.quality,
        isLowEnd: this.isLowEndDevice(),
        env: this.lastCityEnv,
        mood: this.lastCityMood,
        dtSec: this.lastRawDtSec,
        dofOverride01: isMontageFreecam || explicitDof01 !== undefined ? montageDof : null,
        snapFocus: snapDofFocus,
        bloomEnabled: this.settings.bloomEnabled ?? DEFAULT_SETTINGS.bloomEnabled ?? true,
        bloomStrength: this.settings.bloomStrength ?? DEFAULT_SETTINGS.bloomStrength ?? 0.35,
        sunraysEnabled: this.settings.sunraysEnabled ?? DEFAULT_SETTINGS.sunraysEnabled ?? true,
        dofEnabled: this.settings.dofEnabled ?? DEFAULT_SETTINGS.dofEnabled ?? true,
        reflectionsEnabled:
          this.settings.reflectionsEnabled ?? DEFAULT_SETTINGS.reflectionsEnabled ?? true,
      });
      return;
    }
    this.cityGraphics?.hideHeroShadow();
    if (this.isCityGraphicsActive() && this.sunLight.castShadow && this.renderer.shadowMap.enabled) {
      this.syncCitySunShadowCamera();
    }
    if (montageDof > 0.001) {
      if (!this.montageDofPass) {
        this.montageDofPass = new MontageDofPass();
      }
      const renderedWithDof = this.montageDofPass.render({
        renderer: this.renderer,
        scene: this.scene,
        camera: this.camera,
        focusWorld: this.getMontageFocusWorld(),
        dof01: montageDof,
        dtSec: this.lastRawDtSec,
        snapFocus: snapDofFocus,
        isSoftwareGl: this.isSoftwareGl,
        isLowEnd: this.isLowEndDevice(),
      });
      if (renderedWithDof) return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private applyQualityPixelRatio(): void {
    const scaleRaw = Number(this.settings.renderScale ?? DEFAULT_SETTINGS.renderScale ?? 1.0);
    const renderScale = Number.isFinite(scaleRaw) ? THREE.MathUtils.clamp(scaleRaw, 0.6, 1.0) : 1.0;
    if (this.isSoftwareGl || this.isInIframe) {
      this.renderer.setPixelRatio(Math.max(0.6, renderScale));
      return;
    }
    const devMem =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
        : undefined;
    const isLowEndDevice =
      (typeof devMem === 'number' && devMem <= 4) ||
      (typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4);
    const baseMaxDpr = isLowEndDevice
      ? 1.0
      : this.settings.quality === 'low'
      ? 1.0
      : this.settings.quality === 'balanced'
      ? 1.25
      : 1.5;
    this.renderer.setPixelRatio(
      Math.max(0.6, Math.min(window.devicePixelRatio || 1, baseMaxDpr) * renderScale)
    );
  }

  public setRenderingPaused(paused: boolean): void {
    if (this.renderingPaused === paused) return;
    this.renderingPaused = paused;
    if (paused) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      clearTimeout(this.timerId);
      this.timerId = 0;
      this.audio.updateLoop(0, 0, false, false);
    } else if (!this.disposed && !this.contextLost) {
      this.lastTimeMs = performance.now();
      this.nextRenderMs = this.lastTimeMs;
      this.scheduleNextTick();
    }
  }

  public setDevMapHdris(hdris: Partial<Record<MapId, DevMapHdriSpec>> | undefined): void {
    this.devMapHdris = hdris ? { ...hdris } : {};
    const mapId: MapId = this.settings.mapId ?? 'mountain';
    // Do not download/compile map HDRIs while idling on the Title workshop or loading models
    if (this.phase === 'title' || this.isCustomizing) {
      this.applyWorkshopAtmosphere();
      return;
    }
    const activeHdri = this.devMapHdris[mapId];
    if (activeHdri && activeHdri.enabled) {
      void loadDevHdriBundle(this.renderer, activeHdri)
        .then(() => {
          if (this.disposed) return;
          if ((this.settings.mapId ?? 'mountain') === mapId) {
            this.applyMapAtmosphere(mapId);
            if (this.phase === 'paused' && this.renderingPaused) {
              this.renderSceneSafe();
            }
          }
        })
        .catch(() => {
          // ignore invalid HDRI preload error; falls back to stock procedural sky
        });
    }
    this.applyMapAtmosphere(mapId);
    if (this.phase === 'paused' && !this.disposed && this.renderingPaused) {
      this.renderSceneSafe();
    }
  }

  public setDevMapStudioData(
    scenes?: Partial<Record<MapId, MapStudioScene>> | null,
    meshes?: MapStudioMeshAsset[] | null,
    textures?: MapStudioTextureAsset[] | null
  ): void {
    this.devMapStudioScenes = scenes ? { ...scenes } : {};
    this.devMapStudioMeshes = Array.isArray(meshes) ? meshes : [];
    this.devMapStudioTextures = Array.isArray(textures) ? textures : [];
    const activeMap = this.builtMapId ?? this.settings.mapId ?? 'mountain';
    const sceneSpec = this.devMapStudioScenes[activeMap];
    if (sceneSpec && this.world?.applyMapStudioScene) {
      this.world.applyMapStudioScene(
        sceneSpec,
        this.devMapStudioMeshes,
        this.devMapStudioTextures
      );
    }
  }

  public setDevSprintConfig(
    fixieCfg?: DevSprintRigConfig | null,
    mtbCfg?: DevSprintRigConfig | null,
    byBike?: Record<string, DevSprintRigConfig> | null
  ): void {
    this.devFixieSprintConfig = normalizeDevSprintRigConfig(fixieCfg);
    if (mtbCfg !== undefined) {
      this.devMtbSprintConfig = normalizeDevSprintRigConfig(mtbCfg);
    }
    if (byBike !== undefined) {
      this.devSprintConfigs = normalizeDevSprintRigConfigsMap(byBike);
    }
  }

  public setDevCharacterConfig(
    cfg?: DevCharacterRigConfig | null,
    byBike?: Record<string, DevCharacterRigConfig> | null
  ): void {
    this.devCharacterConfig = normalizeDevCharacterRigConfig(cfg);
    if (byBike !== undefined) {
      this.devCharacterConfigs = normalizeDevCharacterRigConfigsMap(byBike);
    }
    this.rider?.setCharacterConfig?.(this.getActiveCharacterConfig());
    if (this.phase === 'paused' && !this.disposed && this.renderingPaused) {
      this.renderSceneSafe();
    }
  }

  private getActiveHandlebarPoseType(): 'dropbar' | 'bullhorn' | 'straight' {
    const customBarId = this.bikeConfig.customHandlebarId;
    const customBarName = customBarId
      ? loadCustomHandlebars().find((b) => b.id === customBarId)?.name ?? customBarId
      : null;
    const devPartBarId = this.bikeConfig.customPartIds?.handlebar ?? null;
    return classifyHandlebarPoseType({
      category: this.bikeConfig.category,
      handlebar: devPartBarId ? `${this.bikeConfig.handlebar} ${devPartBarId}` : this.bikeConfig.handlebar,
      mtbHandlebar: this.bikeConfig.mtbHandlebar,
      customName: customBarName,
    });
  }

  private getActiveCharacterConfig(): DevCharacterRigConfig {
    const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
    return resolveCharacterRigConfigForFrameAndBar(
      frameKey,
      this.getActiveHandlebarPoseType(),
      this.devCharacterConfig,
      this.devCharacterConfigs
    );
  }

  public setDevCameraConfig(cfg?: DevCameraRigConfig | null): void {
    this.devCameraConfig = normalizeDevCameraRigConfig(cfg);
    this.rider?.setCameraConfig?.(this.devCameraConfig);
    if (
      (this.settings.cameraPreset === 'firstperson' ||
        this.settings.cameraPreset === 'chest') &&
      this.phase !== 'title' &&
      this.phase !== 'loading' &&
      !this.isCustomizing
    ) {
      this.updateGameplayCamera(5, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
      if (this.phase === 'paused' && !this.disposed) {
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        this.renderSceneSafe();
      }
    }
  }

  private getActiveSprintConfig(
    category: 'fixie' | 'mtb' = this.bikeConfig.category
  ): DevSprintRigConfig {
    if (category === this.bikeConfig.category) {
      const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
      return resolveSprintRigConfigForFrameAndBar(
        frameKey,
        this.getActiveHandlebarPoseType(),
        category,
        this.devFixieSprintConfig,
        this.devMtbSprintConfig,
        this.devSprintConfigs
      );
    }
    return category === 'mtb' ? this.devMtbSprintConfig : this.devFixieSprintConfig;
  }

  private getSprintCadenceScale(
    category: 'fixie' | 'mtb',
    chainringTeeth: number,
    cogTeeth: number,
    wheelRadius: number,
    sprintWorldMps?: number
  ): number {
    const cfg = this.getActiveSprintConfig(category);
    const targetRpm = cfg.topSpeedCadenceRpm ?? 0;
    if (!(targetRpm > 0)) return 1;
    const topSpeedMps =
      sprintWorldMps ??
      computeCalibratedSpeedProfile({
        category,
        gearRatioId: this.bikeConfig.gearRatioId,
        cranksetId: this.bikeConfig.crankset,
        mtbCranksetId: this.bikeConfig.mtbCrankset,
        mtbChainringTeeth: this.bikeConfig.mtbChainringTeeth,
        mtbCogIndex: this.mtbShiftState.engagedCogIndex,
        speedSkill: this.playerStats.speed,
      }).sprintWorldMps;
    return computeSprintTopSpeedCadenceScale({
      topSpeedCadenceRpm: targetRpm,
      topSpeedWorldMps: topSpeedMps,
      chainringTeeth,
      cogTeeth,
      wheelRadius,
    });
  }

  public setDevBikeTunes(tunes?: Record<string, DevBikeTuneSpec> | null): void {
    this.devBikeTunes = normalizeDevBikeTunesMap(tunes);
  }

  private getActiveFrameWeightKg(): number {
    const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
    return resolveFrameWeightKg(frameKey, this.devBikeTunes, this.bikeConfig.category);
  }

  private getActiveFrameAccelScale(): number {
    const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
    const weightKg = resolveFrameWeightKg(frameKey, this.devBikeTunes, this.bikeConfig.category);
    const accelFactor = resolveFrameAccelFactor(frameKey, this.devBikeTunes);
    return computeEffectiveBikeAccelScale(weightKg, accelFactor);
  }

  private getActiveFrameHopHeightM(): number {
    const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
    return resolveFrameHopHeightM(frameKey, this.devBikeTunes);
  }

  private getActiveFrameWheelieAngleDeg(): number {
    const frameKey = getBikeTuneFrameKeyForConfig(this.bikeConfig);
    return resolveFrameWheelieAngleDeg(frameKey, this.devBikeTunes);
  }

  private getGroundSurfaceYAtCurrentPosition(mapId: MapId = this.settings.mapId ?? 'mountain'): number {
    if (mapId === 'lcg3' || mapId === 'city') {
      return this.roamY;
    }
    if (mapId === 'alleycat' || mapId === 'drag-sprint') {
      return 0.014;
    }
    if (mapId === 'philippines' || mapId === 'philippines-race') {
      return getPhilippinesElevationY(this.playerZ) + 0.025;
    }
    return getRoadElevationY(this.playerZ);
  }

  public triggerHop(): void {
    if (this.phase === 'playing') {
      this.pendingHopTrigger = true;
    }
  }

  private applyWorkshopAtmosphere(): void {
    const studioBg = 0x2a2d34;
    this.hdriSkyboxMesh.visible = false;
    this.cityGraphics?.hideHeroShadow();
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(studioBg);
    } else {
      this.scene.background = new THREE.Color(studioBg);
    }
    this.scene.backgroundIntensity = 1;
    this.scene.backgroundBlurriness = 0;
    this.scene.backgroundRotation.set(0, 0, 0);
    this.scene.environment = this.defaultRoomEnvTexture;
    this.scene.environmentIntensity = 1;
    this.scene.environmentRotation.set(0, 0, 0);
    this.scene.fog = new THREE.FogExp2(studioBg, 0.012);
    if (Math.abs(this.camera.far - 650) > 0.5) {
      this.camera.far = 650;
      this.camera.updateProjectionMatrix();
    }
    this.hemiLight.color.setHex(0xf8fafc);
    this.hemiLight.groundColor.setHex(0x3f3f46);
    this.hemiLight.intensity = 1.15;
    this.sunLight.color.setHex(0xfffbeb);
    this.sunLight.intensity = 2.05;
    this.rimLight.color.setHex(0xcbd5e1);
    this.rimLight.intensity = 0.85;
    this.renderer.toneMappingExposure = 1.12;
    this.applyShadowSettings();
  }

  private applyMapAtmosphere(mapId: MapId): void {
    if (this.phase === 'title' || this.isCustomizing) {
      this.applyWorkshopAtmosphere();
      return;
    }
    if (mapId === 'city') {
      const timeMin = this.settings.timeMinutes ?? 840;
      const weather = this.settings.weather ?? 'clear';
      const env = computeEnvironmentAtmosphere('city', timeMin, weather);
      const mood = resolveCitySkyMood(timeMin, weather);
      computeCitySunDirection(timeMin, this.citySunDir);
      this.lastCityEnv = env;
      this.lastCityMood = mood;

      const isLowEnd = this.isLowEndDevice();
      const fxEnabled = Boolean(
        this.settings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false
      );
      const effRd = computeCityEffectiveRenderDistance(
        this.settings.renderDistance ?? 350,
        isLowEnd
      );
      const fogParams = computeCityFogParams(effRd, isLowEnd);
      if (Math.abs(this.camera.far - fogParams.cameraFar) > 0.5) {
        this.camera.far = fogParams.cameraFar;
        this.camera.updateProjectionMatrix();
      }

      this.scene.backgroundIntensity = 1;
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundRotation.set(0, 0, 0);

      const hdriSpec = this.devMapHdris.city;
      const devHdriBundle =
        hdriSpec && hdriSpec.enabled ? getCachedDevHdriBundle(this.renderer, hdriSpec) : null;
      if (hdriSpec && hdriSpec.enabled && !devHdriBundle) {
        const seq = ++this.hdriLoadSeq;
        void loadDevHdriBundle(this.renderer, hdriSpec)
          .then(() => {
            if (this.disposed || this.hdriLoadSeq !== seq) return;
            if (
              (this.settings.mapId ?? 'mountain') === 'city' &&
              this.phase !== 'title' &&
              !this.isCustomizing
            ) {
              this.applyMapAtmosphere('city');
              if (this.phase === 'paused') this.renderSceneSafe();
            }
          })
          .catch(() => {
            // Fall back cleanly to procedural City HDRI sky
          });
      }

      let horizonHex = env.fogHex;
      let exposure = env.exposure * 1.02;

      if (hdriSpec && hdriSpec.enabled && devHdriBundle) {
        const yawRad = THREE.MathUtils.degToRad(hdriSpec.rotationDeg || 0);
        horizonHex = hdriSpec.fogMode === 'horizon' ? devHdriBundle.horizonHex : env.fogHex;
        this.hdriSkyboxMaterial.uniforms.uSkyCube.value = devHdriBundle.skyTexture;
        this.hdriSkyboxMaterial.uniforms.uSkyIntensity.value = hdriSpec.backgroundIntensity;
        this.hdriSkyboxMaterial.uniforms.uBlurriness.value = hdriSpec.backgroundBlurriness;
        _skyRotMat4.makeRotationFromEuler(_skyRotEuler.set(0, yawRad, 0));
        this.hdriSkyboxMaterial.uniforms.uSkyRotation.value
          .setFromMatrix4(_skyRotMat4)
          .transpose();
        if (this.hdriSkyboxMaterial.toneMapped !== devHdriBundle.isHdrSource) {
          this.hdriSkyboxMaterial.toneMapped = devHdriBundle.isHdrSource;
          this.hdriSkyboxMaterial.needsUpdate = true;
        }
        this.hdriSkyboxMesh.visible = true;
        if (hdriSpec.useAsEnvironment) {
          this.scene.environment = devHdriBundle.pmremEnvTexture;
          this.scene.environmentIntensity = hdriSpec.envIntensity;
          this.scene.environmentRotation.set(0, yawRad, 0);
        } else {
          this.scene.environment = this.defaultRoomEnvTexture;
          this.scene.environmentIntensity = 0.85;
          this.scene.environmentRotation.set(0, 0, 0);
        }
        exposure = env.exposure * hdriSpec.exposure;
      } else if (fxEnabled) {
        const cityHdri = this.ensureCityGraphics().getHdriBundle(
          this.renderer,
          mood,
          this.citySunDir,
          isLowEnd
        );
        horizonHex = cityHdri.horizonHex;
        this.hdriSkyboxMaterial.uniforms.uSkyCube.value = cityHdri.skyTexture;
        this.hdriSkyboxMaterial.uniforms.uSkyIntensity.value = 1.0;
        this.hdriSkyboxMaterial.uniforms.uBlurriness.value = 0.0;
        this.hdriSkyboxMaterial.uniforms.uSkyRotation.value.identity();
        if (!this.hdriSkyboxMaterial.toneMapped) {
          this.hdriSkyboxMaterial.toneMapped = true;
          this.hdriSkyboxMaterial.needsUpdate = true;
        }
        this.hdriSkyboxMesh.visible = true;
        this.scene.environment = cityHdri.pmremEnvTexture;
        this.scene.environmentIntensity = mood === 'night' ? 0.72 : 1.32;
        this.scene.environmentRotation.set(0, 0, 0);
      } else {
        this.hdriSkyboxMesh.visible = false;
        horizonHex = mood === 'night' ? 0x1a263b : mood === 'rain' ? 0x9aa6b2 : 0xb8cce0;
        this.scene.environment = this.defaultRoomEnvTexture;
        this.scene.environmentIntensity = 0.65;
        this.scene.environmentRotation.set(0, 0, 0);
      }

      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(horizonHex);
      } else {
        this.scene.background = new THREE.Color(horizonHex);
      }
      if (hdriSpec && hdriSpec.enabled && devHdriBundle && hdriSpec.fogMode === 'off') {
        this.scene.fog = null;
      } else {
        this.scene.fog = new THREE.Fog(horizonHex, fogParams.fogNear, fogParams.fogFar);
      }

      this.hemiLight.color.setHex(env.hemiSkyHex);
      this.hemiLight.groundColor.setHex(env.hemiGroundHex);
      this.hemiLight.intensity = Math.max(0.55, env.hemiIntensity * (fxEnabled ? 0.92 : 1.05));
      this.sunLight.color.setHex(env.sunHex);
      this.sunLight.intensity = env.sunIntensity * (fxEnabled ? 1.18 : 0.95);
      this.rimLight.color.setHex(0xa8c8ff);
      this.rimLight.intensity = fxEnabled ? (mood === 'night' ? 0.65 : 0.48) : 0.25;
      this.renderer.toneMappingExposure = exposure;
      this.world?.setEnvironment?.(env);
      this.applyShadowSettings();
      return;
    }
    const env = computeEnvironmentAtmosphere(
      mapId,
      this.settings.timeMinutes ?? 840,
      this.settings.weather ?? 'clear'
    );
    const hdriSpec = this.devMapHdris[mapId];
    const hdriBundle =
      hdriSpec && hdriSpec.enabled
        ? getCachedDevHdriBundle(this.renderer, hdriSpec)
        : null;

    if (hdriSpec && hdriSpec.enabled && !hdriBundle) {
      const seq = ++this.hdriLoadSeq;
      void loadDevHdriBundle(this.renderer, hdriSpec)
        .then(() => {
          if (this.disposed || this.hdriLoadSeq !== seq) return;
          if ((this.settings.mapId ?? 'mountain') === mapId && this.phase !== 'title' && !this.isCustomizing) {
            this.applyMapAtmosphere(mapId);
            if (this.phase === 'paused') {
              this.renderSceneSafe();
            }
          }
        })
        .catch(() => {
          // fallback cleanly to stock sky
        });
    }

    const fogDensity =
      mapId === 'alleycat'
        ? 0.0068
        : mapId === 'drag-sprint'
        ? 0.0024
        : mapId === 'philippines' || mapId === 'philippines-race'
        ? 0.0036
        : 0.0046;

    if (hdriSpec && hdriSpec.enabled && hdriBundle) {
      const yawRad = THREE.MathUtils.degToRad(hdriSpec.rotationDeg || 0);
      const clearHex =
        hdriSpec.fogMode === 'horizon' ? hdriBundle.horizonHex : env.fogHex;
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(clearHex);
      } else {
        this.scene.background = new THREE.Color(clearHex);
      }
      this.scene.backgroundIntensity = 1;
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundRotation.set(0, 0, 0);

      this.hdriSkyboxMaterial.uniforms.uSkyCube.value = hdriBundle.skyTexture;
      this.hdriSkyboxMaterial.uniforms.uSkyIntensity.value = hdriSpec.backgroundIntensity;
      this.hdriSkyboxMaterial.uniforms.uBlurriness.value = hdriSpec.backgroundBlurriness;
      _skyRotMat4.makeRotationFromEuler(_skyRotEuler.set(0, yawRad, 0));
      this.hdriSkyboxMaterial.uniforms.uSkyRotation.value
        .setFromMatrix4(_skyRotMat4)
        .transpose();
      if (this.hdriSkyboxMaterial.toneMapped !== hdriBundle.isHdrSource) {
        this.hdriSkyboxMaterial.toneMapped = hdriBundle.isHdrSource;
        this.hdriSkyboxMaterial.needsUpdate = true;
      }
      this.hdriSkyboxMesh.visible = true;

      if (hdriSpec.useAsEnvironment) {
        this.scene.environment = hdriBundle.pmremEnvTexture;
        this.scene.environmentIntensity = hdriSpec.envIntensity;
        this.scene.environmentRotation.set(0, yawRad, 0);
      } else {
        this.scene.environment = this.defaultRoomEnvTexture;
        this.scene.environmentIntensity = 1;
        this.scene.environmentRotation.set(0, 0, 0);
      }

      if (mapId === 'lcg3') {
        const fogParams = computeLcg3FogParams(this.settings.renderDistance ?? 350);
        if (Math.abs(this.camera.far - fogParams.cameraFar) > 0.5) {
          this.camera.far = fogParams.cameraFar;
          this.camera.updateProjectionMatrix();
        }
        if (hdriSpec.fogMode === 'off') {
          this.scene.fog = null;
        } else {
          const fogHex = hdriSpec.fogMode === 'horizon' ? hdriBundle.horizonHex : env.fogHex;
          this.scene.fog = new THREE.Fog(fogHex, fogParams.fogNear, fogParams.fogFar);
        }
      } else {
        if (Math.abs(this.camera.far - 650) > 0.5) {
          this.camera.far = 650;
          this.camera.updateProjectionMatrix();
        }
        if (hdriSpec.fogMode === 'off') {
          this.scene.fog = null;
        } else {
          const fogHex = hdriSpec.fogMode === 'horizon' ? hdriBundle.horizonHex : env.fogHex;
          this.scene.fog = new THREE.FogExp2(fogHex, fogDensity);
        }
      }

      this.hemiLight.color.setHex(env.hemiSkyHex);
      this.hemiLight.groundColor.setHex(env.hemiGroundHex);
      this.hemiLight.intensity = env.hemiIntensity;
      this.sunLight.color.setHex(env.sunHex);
      this.sunLight.intensity = env.sunIntensity;
      this.rimLight.color.setHex(env.nightLights ? 0x60a5fa : 0x93c5fd);
      this.rimLight.intensity = env.nightLights ? 0.9 : 0.65;
      this.renderer.toneMappingExposure = env.exposure * hdriSpec.exposure;
      this.world?.setEnvironment?.(env);
      this.applyShadowSettings();
      return;
    }

    this.hdriSkyboxMesh.visible = false;
    this.scene.backgroundIntensity = 1;
    this.scene.backgroundBlurriness = 0;
    this.scene.backgroundRotation.set(0, 0, 0);

    if (mapId === 'swiss-alps') {
      const preset =
        env.nightFactor > 0.65
          ? 'moonlit-alps'
          : env.sunElevationDeg < 22
            ? 'golden-alps'
            : 'swiss-day';
      const pbrEnv = this.world?.skyClouds?.rebuildEnvironment(this.renderer, preset);
      this.scene.environment = pbrEnv ?? this.defaultRoomEnvTexture;
      this.scene.environmentIntensity = 1.05;
      this.scene.environmentRotation.set(0, 0, 0);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(env.skyHex);
      } else {
        this.scene.background = new THREE.Color(env.skyHex);
      }
      // NO render distance cutoff or close distance fog on Swiss Alps terrain!
      this.scene.fog = null;
      if (Math.abs(this.camera.far - 4800) > 0.5) {
        this.camera.far = 4800;
        this.camera.updateProjectionMatrix();
      }
    } else if (mapId === 'lcg3') {
      this.scene.environment = this.defaultRoomEnvTexture;
      this.scene.environmentIntensity = 1;
      this.scene.environmentRotation.set(0, 0, 0);
      const fogParams = computeLcg3FogParams(this.settings.renderDistance ?? 350);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(env.fogHex);
      } else {
        this.scene.background = new THREE.Color(env.fogHex);
      }
      this.scene.fog = new THREE.Fog(env.fogHex, fogParams.fogNear, fogParams.fogFar);
      if (Math.abs(this.camera.far - fogParams.cameraFar) > 0.5) {
        this.camera.far = fogParams.cameraFar;
        this.camera.updateProjectionMatrix();
      }
    } else {
      this.scene.environment = this.defaultRoomEnvTexture;
      this.scene.environmentIntensity = 1;
      this.scene.environmentRotation.set(0, 0, 0);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(env.skyHex);
      } else {
        this.scene.background = new THREE.Color(env.skyHex);
      }
      this.scene.fog = new THREE.FogExp2(env.fogHex, fogDensity);
      if (Math.abs(this.camera.far - 650) > 0.5) {
        this.camera.far = 650;
        this.camera.updateProjectionMatrix();
      }
    }
    this.hemiLight.color.setHex(env.hemiSkyHex);
    this.hemiLight.groundColor.setHex(env.hemiGroundHex);
    this.hemiLight.intensity = env.hemiIntensity;
    this.sunLight.color.setHex(env.sunHex);
    this.sunLight.intensity = mapId === 'swiss-alps' ? env.sunIntensity * 1.18 : env.sunIntensity;
    this.rimLight.color.setHex(env.nightLights ? 0x60a5fa : 0x93c5fd);
    this.rimLight.intensity = env.nightLights ? 0.9 : 0.65;
    this.renderer.toneMappingExposure = env.exposure;
    this.world?.setEnvironment?.(env);
    this.applyShadowSettings();
  }

  private unloadHeavyWorldToStandby(): void {
    if (this.builtMapId === null) return;
    const prevMapId = this.builtMapId;
    this.scene.remove(this.world.root);
    this.world.dispose();
    if (prevMapId === 'lcg3') {
      releaseLcg3CachedAsset();
    } else if (prevMapId === 'city') {
      this.cityGraphics?.releaseTransientTargets();
      releaseCityCachedAsset();
    }
    const nextStandbyMap: MapId = this.settings.mapId ?? 'mountain';
    setTerrainSeed(104729, nextStandbyMap);
    this.world = createStandbyWorld(nextStandbyMap);
    this.world.root.visible = false;
    this.scene.add(this.world.root);
    this.builtMapId = null;
    this.builtQuality = null;
    this.lcg3WasReady = false;
  }

  private rebuildWorld(mapId: MapId, quality: GameSettings['quality']): void {
    const prevMapId = this.builtMapId;
    this.scene.remove(this.world.root);
    this.world.dispose();
    if (prevMapId === 'lcg3' && mapId !== 'lcg3') {
      releaseLcg3CachedAsset();
    } else if (prevMapId === 'city' && mapId !== 'city') {
      this.cityGraphics?.releaseTransientTargets();
      releaseCityCachedAsset();
    }
    this.lcg3WasReady = false;
    setTerrainSeed(104729, mapId);
    this.world = buildWorld(mapId, this.textures, quality, {
      occlusionCulling: this.settings.occlusionCulling ?? true,
      renderDistance: this.settings.renderDistance ?? 350,
      lcg3LodMode: this.settings.lcg3LodMode ?? 'balanced',
      lcg3LodDistance: this.settings.lcg3LodDistance ?? 140,
      shadowsEnabled:
        mapId === 'city' ? this.isCityShadowsEnabled() : Boolean(this.settings.shadowsEnabled),
      shadowDistance: mapId === 'city' ? this.getCityShadowHalfExtent() + 12 : undefined,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.world.setRenderOptions?.({
      cloudsEnabled: this.settings.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true,
      particlesQuality:
        this.settings.particlesQuality ?? DEFAULT_SETTINGS.particlesQuality ?? 'high',
    });
    this.applyAnisotropySetting();
    this.builtMapId = mapId;
    this.builtQuality = quality;
    this.world.root.visible = this.phase !== 'title' && !this.isCustomizing;
    this.scene.add(this.world.root);
    this.applyMapAtmosphere(mapId);
    const activeSceneSpec = this.devMapStudioScenes[mapId];
    if (activeSceneSpec && this.world.applyMapStudioScene) {
      this.world.applyMapStudioScene(
        activeSceneSpec,
        this.devMapStudioMeshes,
        this.devMapStudioTextures
      );
    }
    if (mapId === 'drag-sprint' && this.pendingDragMatch?.opponent) {
      this.world.seasideDrag?.setRivalProfile(this.pendingDragMatch.opponent);
    }
    this.world.resetWorld(this.playerZ, this.roamX);
    this.applyTrafficSetting();
    this.world.syncRaceBotsStats?.(this.playerStats);
    if (mapId !== 'lcg3' && mapId !== 'city' && mapId !== 'swiss-alps') {
      applySmoothShading(this.world.root);
    }
    if (!this.isSoftwareGl && this.phase !== 'title' && !this.isCustomizing && mapId !== 'lcg3' && mapId !== 'city') {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public getLoadedMapId(): MapId | null {
    return this.builtMapId;
  }

  public updatePlayerStats(nextStats: PlayerStats): void {
    this.playerStats = normalizePlayerStats(nextStats);
    this.world.syncRaceBotsStats?.(this.playerStats);
  }

  private onWebglContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.cityGraphics?.releaseTransientTargets();
    this.montageDofPass?.releaseTargets();
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timerId);
  };

  private onWebglContextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;
    this.lastTimeMs = performance.now();
    this.nextRenderMs = this.lastTimeMs;
    this.applyQualityPixelRatio();
    if (this.builtMapId === 'city') {
      this.cityGraphics?.dispose();
      this.cityGraphics = null;
      this.applyMapAtmosphere('city');
    }
    this.applyShadowSettings();
    this.scheduleNextTick();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', this.onWebglContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebglContextRestored);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearInputs);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private isFreecamActive(): boolean {
    const playFreecam =
      this.phase === 'playing' && this.settings.cameraPreset === 'freecam';
    const workshopFreecam =
      this.phase === 'title' && this.isCustomizing && this.customizerCamMode === 'freecam';
    return playFreecam || workshopFreecam;
  }

  private isWorkshopFreecam(): boolean {
    return this.phase === 'title' && this.isCustomizing && this.customizerCamMode === 'freecam';
  }

  private getFreecamAnchorWorld(out: THREE.Vector3): THREE.Vector3 {
    if (this.isWorkshopFreecam()) {
      return out.copy(this.bike.root.position);
    }
    return out.copy(this.bikeAnchor.position);
  }

  private getFreecamWorldPos(out: THREE.Vector3): THREE.Vector3 {
    if (this.freecamFollowTarget) {
      this.getFreecamAnchorWorld(_freecamAnchorWorld);
      return out.copy(_freecamAnchorWorld).add(this.freecamPos);
    }
    return out.copy(this.freecamPos);
  }

  public setFreecamFollowTarget(follow: boolean): void {
    const next = Boolean(follow);
    if (this.freecamFollowTarget === next) return;
    const anchor = this.getFreecamAnchorWorld(_freecamAnchorWorld);
    if (next) {
      this.freecamPos.sub(anchor);
    } else {
      this.freecamPos.add(anchor);
    }
    this.freecamFollowTarget = next;
    if (this.isFreecamActive()) {
      this.applyImmediateFreecamTransform();
      if (!this.disposed) {
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        this.renderSceneSafe(true);
      }
    }
  }

  public getFreecamFollowTarget(): boolean {
    return this.freecamFollowTarget;
  }

  private initFreecamNearBike(): void {
    const mapId = this.settings.mapId ?? 'mountain';
    const isPh = mapId === 'philippines' || mapId === 'philippines-race';
    const isMtn = mapId === 'mountain';
    if (!this.isWorkshopFreecam()) {
      this.positionBikeOnRoad();
    }
    if (isPh) {
      const roadX = getPhilippinesRoadCenterX(this.playerZ) + this.lateralOffset;
      const roadY = getPhilippinesElevationY(this.playerZ);
      this.freecamPos.set(roadX, roadY + 2.35, this.playerZ + 4.4);
      this.freecamYaw = getPhilippinesYawAngle(this.playerZ);
      this.freecamPitch = -0.18;
      this.freecamZoom = 1.0;
    } else if (isMtn) {
      const roadX = getRoadCenterX(this.playerZ) + this.lateralOffset;
      const roadY = getRoadElevationY(this.playerZ);
      this.freecamPos.set(roadX, roadY + 2.35, this.playerZ + 4.4);
      this.freecamYaw = getRoadYawAngle(this.playerZ);
      this.freecamPitch = -0.18;
      this.freecamZoom = 1.0;
    } else {
      const fwdX = Math.sin(this.bikeHeading);
      const fwdZ = -Math.cos(this.bikeHeading);
      const groundY =
        mapId === 'swiss-alps'
          ? getSwissAlpsSurfaceY(this.roamX, this.roamZ)
          : (mapId === 'lcg3' || mapId === 'city') && this.world.getGroundHeightAt
          ? this.world.getGroundHeightAt(this.roamX, this.roamZ, this.roamY)
          : 0;
      this.freecamPos.set(
        this.roamX - fwdX * 4.2,
        groundY + 2.35,
        this.roamZ - fwdZ * 4.2
      );
      this.freecamYaw = -this.bikeHeading;
      this.freecamPitch = -0.2;
      this.freecamZoom = 1.0;
      this.freecamTilt = 0;
      this.freecamDof = 0;
    }
    if (this.freecamFollowTarget) {
      const anchor = this.getFreecamAnchorWorld(_freecamAnchorWorld);
      this.freecamPos.sub(anchor);
    }
  }

  public setCustomizerCamMode(mode: 'orbit' | 'freecam'): void {
    if (this.customizerCamMode === mode) return;
    this.customizerCamMode = mode;
    this.freecamZoom = 1.0;
    this.freecamTilt = 0;
    this.freecamDof = 0;
    this.clearFreecamKeys();

    if (mode === 'freecam') {
      const anchor = this.getFreecamAnchorWorld(_freecamAnchorWorld);
      this.freecamPos.set(
        THREE.MathUtils.clamp(this.camera.position.x, -5.5, 5.5),
        THREE.MathUtils.clamp(this.camera.position.y, 0.25, 4.2),
        THREE.MathUtils.clamp(this.camera.position.z, -5.5, 5.5)
      );
      const target = new THREE.Vector3(0, 0.5, 0);
      const dir = target.sub(this.freecamPos).normalize();
      this.freecamYaw = Math.atan2(-dir.x, -dir.z);
      this.freecamPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
      if (this.freecamFollowTarget) {
        this.freecamPos.sub(anchor);
      }
    } else {
      this.freecamFollowTarget = false;
    }
  }

  public setFreecamKey(
    key: FreecamControlKey,
    pressed: boolean
  ): void {
    this.freecamKeys[key] = pressed;
  }

  public nudgeFreecamZoom(delta: number): void {
    this.freecamZoom = THREE.MathUtils.clamp(this.freecamZoom + delta, 0.55, 3.6);
  }

  public resetWorkshopFreecam(): void {
    this.freecamPos.set(2.35, 0.85, 0.72);
    const target = new THREE.Vector3(0, 0.48, 0);
    const dir = target.sub(this.freecamPos).normalize();
    this.freecamYaw = Math.atan2(-dir.x, -dir.z);
    this.freecamPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
    this.freecamZoom = 1.0;
    this.freecamTilt = 0;
    this.freecamDof = 0;
    if (this.freecamFollowTarget) {
      const anchor = this.getFreecamAnchorWorld(_freecamAnchorWorld);
      this.freecamPos.sub(anchor);
    }
  }

  public getFreecamPose(): MontagePose {
    return {
      x: this.freecamPos.x,
      y: this.freecamPos.y,
      z: this.freecamPos.z,
      yaw: this.freecamYaw,
      pitch: this.freecamPitch,
      zoom: this.freecamZoom,
      tilt: this.freecamTilt,
      dof: clampMontageDof(this.freecamDof),
      followTarget: this.freecamFollowTarget,
    };
  }

  public setFreecamTilt(tilt: number): void {
    const safe = Number.isFinite(tilt) ? tilt : 0;
    this.freecamTilt = THREE.MathUtils.clamp(safe, -360, 360);
    this.applyImmediateFreecamTransform();
    if (!this.disposed) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe(true);
    }
  }

  public getFreecamTilt(): number {
    return this.freecamTilt;
  }

  public setFreecamDof(dof: number): void {
    this.freecamDof = clampMontageDof(dof);
    if (!this.disposed) {
      if (this.isFreecamActive()) {
        this.applyImmediateFreecamTransform();
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      }
      this.renderSceneSafe(true);
    }
  }

  public getFreecamDof(): number {
    return clampMontageDof(this.freecamDof);
  }

  public setFreecamPose(pose: MontagePose): void {
    this.freecamFollowTarget = Boolean(pose.followTarget);
    this.freecamPos.set(pose.x, pose.y, pose.z);
    this.freecamYaw = pose.yaw;
    this.freecamPitch = THREE.MathUtils.clamp(pose.pitch, -1.35, 1.35);
    this.freecamZoom = THREE.MathUtils.clamp(pose.zoom, 0.55, 3.6);
    this.freecamTilt = THREE.MathUtils.clamp(pose.tilt ?? 0, -360, 360);
    this.freecamDof = clampMontageDof(pose.dof);
    this.applyImmediateFreecamTransform();
    if (!this.disposed) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe(true);
    }
  }

  private applyImmediateFreecamTransform(): void {
    const lookDir = _freecamLookDir
      .set(
        -Math.sin(this.freecamYaw) * Math.cos(this.freecamPitch),
        Math.sin(this.freecamPitch),
        -Math.cos(this.freecamYaw) * Math.cos(this.freecamPitch)
      )
      .normalize();

    const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
    this.camera.position.copy(camWorld);
    _camTarget.copy(camWorld).addScaledVector(lookDir, this.isWorkshopFreecam() ? 4.0 : 10.0);
    this.camera.lookAt(_camTarget);
    if (this.freecamTilt !== 0) {
      this.camera.rotateZ(THREE.MathUtils.degToRad(this.freecamTilt));
    }

    const baseFov = this.isWorkshopFreecam()
      ? 46
      : THREE.MathUtils.clamp(this.settings.cameraFov ?? 62, 45, 95);
    const minFov = this.isWorkshopFreecam() ? 12 : 14;
    const maxFov = this.isWorkshopFreecam() ? 88 : 96;
    if (this.recordingTargetAspect !== null && this.recordingViewportAspect !== null) {
      this.camera.aspect = this.recordingTargetAspect;
      const matchedBaseFov = computeMatchedVerticalFov(
        baseFov,
        this.recordingViewportAspect,
        this.recordingTargetAspect
      );
      this.camera.fov = THREE.MathUtils.clamp(matchedBaseFov / this.freecamZoom, 8, 120);
    } else {
      this.camera.fov = THREE.MathUtils.clamp(baseFov / this.freecamZoom, minFov, maxFov);
    }
    this.camera.updateProjectionMatrix();

    if (this.isWorkshopFreecam()) {
      this.sunLight.position.set(2.2, 4.2, 2.8);
      this.sunLight.target.position.set(0, 0.5, 0);
    } else {
      const sDist = clampShadowDistance(
        this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
      );
      const sunScale = Math.max(36, sDist * 1.05);
      this.sunLight.position.set(
        camWorld.x + sunScale * 0.56,
        camWorld.y + sunScale * 0.9,
        camWorld.z + sunScale * 0.38
      );
      this.sunLight.target.position.set(camWorld.x, camWorld.y - 4, camWorld.z);
    }
    this.sunLight.target.updateMatrixWorld();
  }

  private invalidateTireMetrics(): void {
    this.cachedTireMetrics = null;
  }

  private getMeasuredTireMetrics(): MeasuredBikeTireMetrics {
    if (this.cachedTireMetrics) return this.cachedTireMetrics;
    const axle = this.getActiveAxleGeometry();
    const measured = measureBuiltBikeTireMetrics(this.bike, {
      axleY: axle.axleY,
      frontAxleZ: axle.frontAxleZ,
      rearAxleZ: axle.rearAxleZ,
      frontWheelOffsetY: axle.frontWheelOffsetY,
      rearWheelOffsetY: axle.rearWheelOffsetY,
      rearWheelOffsetX: this.bikeConfig.fitment?.rearWheelX ?? 0,
    });
    this.cachedTireMetrics = measured;
    return measured;
  }

  private getPlayerOrientedFootprint(centerX: number, z: number): OrientedBikeFootprint {
    const metrics = this.getMeasuredTireMetrics();
    const halfLengthFront = Math.max(0.62, -metrics.frontAxleZ + metrics.frontTireRadius);
    const halfLengthRear = Math.max(0.58, metrics.rearAxleZ + metrics.rearTireRadius);
    const barHalfWidth = Math.max(
      0.24,
      Math.abs(this.bike.rightGripLocalPos.x - this.bike.leftGripLocalPos.x) * 0.5 + 0.03
    );
    const riderShoulderHalfWidth = 0.25;
    return {
      centerX,
      z,
      headingRad: this.bikeHeading,
      halfLengthFront,
      halfLengthRear,
      halfWidth: Math.max(barHalfWidth, riderShoulderHalfWidth),
      leanAngle: this.leanAngle,
    };
  }

  private rebuildMontageStand(): void {
    if (this.montageStandGroup) {
      this.bikeAnchor.remove(this.montageStandGroup);
      this.montageStandGroup = null;
    }
    for (const d of this.montageStandDisposables) {
      d.dispose();
    }
    this.montageStandDisposables = [];

    const axleInfo = this.getActiveAxleGeometry();
    const metrics = this.getMeasuredTireMetrics();
    const mount = solveStandMountTransform({
      axleY: axleInfo.axleY,
      frontAxleZ: metrics.frontAxleZ,
      rearAxleZ: metrics.rearAxleZ,
      frontTireBottomY: metrics.frontTireBottomY,
      rearTireBottomY: metrics.rearTireBottomY,
      frontTireRadius: metrics.frontTireRadius,
      rearTireRadius: metrics.rearTireRadius,
      surfaceY: 0,
      standLiftM: 0.028,
    });
    const stand = createRearHubBikeStand(
      this.montageStandDisposables,
      metrics.rearAxleZ + mount.standOffsetZ,
      mount.rearWheelCenterY,
      0.0105
    );
    stand.visible = !this.isCustomizing && this.montageActive && !this.montageRiderVisible;
    this.montageStandGroup = stand;
    this.bikeAnchor.add(stand);
  }

  private syncMontageStandVisibility(): void {
    const hideRiderForMontage = !this.isCustomizing && this.montageActive && !this.montageRiderVisible;
    if (this.isCustomizing) {
      this.rider.root.visible = this.customizerRiderVisible;
    } else {
      this.rider.root.visible = !hideRiderForMontage;
    }
    if (this.montageStandGroup) {
      this.montageStandGroup.visible = hideRiderForMontage;
    }
    this.positionBikeOnRoad();
    if (!this.disposed && (!this.renderingPaused || this.phase === 'paused')) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe();
    }
  }

  public setMontageActive(active: boolean): void {
    this.montageActive = active;
    if (!active) {
      this.stopMontagePreview();
      this.freecamDof = 0;
      this.montageRiderVisible = true;
      this.montageDofPass?.releaseTargets();
    }
    this.syncMontageStandVisibility();
  }

  public setMontageRiderVisible(visible: boolean): void {
    this.montageRiderVisible = visible;
    this.syncMontageStandVisibility();
  }

  public setReplayTrimRange(
    startSec: number,
    endSec: number,
    anchor: 'start' | 'end' = 'start'
  ): { trimStartSec: number; trimEndSec: number } {
    const dur = this.replayRecordedClip?.durationSec ?? 0;
    const normalized = normalizeReplayTrimRange(dur, startSec, endSec, anchor);
    this.replayTrimStartSec = normalized.trimStartSec;
    this.replayTrimEndSec = normalized.trimEndSec;
    return normalized;
  }

  public getReplayTrimRange(): { trimStartSec: number; trimEndSec: number } {
    const dur = this.replayRecordedClip?.durationSec ?? 0;
    return normalizeReplayTrimRange(dur, this.replayTrimStartSec, this.replayTrimEndSec);
  }

  private emitReplayPlaybackUpdate(force = false): void {
    if (!this.replayPlaybackActive || !this.replayRecordedClip) return;
    const nowMs = performance.now();
    if (!force && nowMs - this.lastReplayPlaybackEmitMs < 50) return;
    this.lastReplayPlaybackEmitMs = nowMs;
    this.callbacks.onReplayPlaybackUpdate?.(
      true,
      this.replayPlaying,
      this.replayTimeSec,
      this.replayRecordedClip.durationSec
    );
  }

  private syncReplayToMontageTime(
    montageTimeSec: number,
    montageDurationSec: number,
    emitHudUpdate = false,
    forceHudUpdate = false
  ): void {
    if (!this.replayPlaybackActive || !this.replayRecordedClip) return;
    const mappedTime = mapMontageTimeToReplayTime({
      montageTimeSec,
      montageTotalDurationSec: montageDurationSec,
      clipDurationSec: this.replayRecordedClip.durationSec,
      trimStartSec: this.replayTrimStartSec,
      trimEndSec: this.replayTrimEndSec,
    });
    this.replayTimeSec = mappedTime;
    this.applyReplayAtTime(mappedTime);
    if (emitHudUpdate) {
      this.emitReplayPlaybackUpdate(forceHudUpdate);
    }
  }

  public scrubMontageTime(
    timeSec: number,
    keyframes: MontageKeyframe[],
    totalDurationSec?: number
  ): MontageSample | null {
    this.stopMontagePreview();
    const dur =
      totalDurationSec !== undefined
        ? clampMontageTotalDuration(totalDurationSec)
        : getTotalMontageDuration(keyframes);
    this.montageTotalDurationSec = dur;
    this.montageTimeSec = Math.max(0, Math.min(dur, timeSec));
    if (this.replayPlaybackActive && this.replayRecordedClip) {
      this.replayPlaying = false;
      this.syncReplayToMontageTime(this.montageTimeSec, dur, true, true);
    }
    const sample = sampleMontageAtTime(keyframes, this.montageTimeSec, dur);
    if (sample) {
      this.freecamFollowTarget = Boolean(sample.followTarget);
      this.freecamPos.set(sample.x, sample.y, sample.z);
      this.freecamYaw = sample.yaw;
      this.freecamPitch = sample.pitch;
      this.freecamZoom = sample.zoom;
      this.freecamTilt = sample.tilt ?? 0;
      this.freecamDof = Math.max(0, Math.min(1, sample.dof ?? 0));
      this.applyImmediateFreecamTransform();
    }
    if (!this.disposed) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe(true);
    }
    return sample;
  }

  public startMontagePreview(
    keyframes: MontageKeyframe[],
    callbacks?: {
      onProgress?: (t: number, total: number) => void;
      onComplete?: () => void;
    },
    totalDurationSec?: number
  ): void {
    if (keyframes.length < 2 || this.montageMode === 'recording') return;
    this.montageKeyframes = keyframes.map((k) => ({ ...k }));
    this.montageTotalDurationSec =
      totalDurationSec !== undefined
        ? clampMontageTotalDuration(totalDurationSec)
        : getTotalMontageDuration(this.montageKeyframes);
    this.montageTimeSec = 0;
    this.montagePreviewCallbacks = callbacks ?? null;
    this.montageMode = 'preview';
    this.clearFreecamKeys();
    if (this.replayPlaybackActive && this.replayRecordedClip) {
      this.syncReplayToMontageTime(0, this.montageTotalDurationSec, true);
    }
    const firstSample = sampleMontageAtTime(this.montageKeyframes, 0, this.montageTotalDurationSec);
    if (firstSample) {
      this.setFreecamPose(firstSample);
    }
  }

  public stopMontagePreview(): void {
    if (this.montageMode === 'preview') {
      this.montageMode = 'idle';
      this.montagePreviewCallbacks = null;
    }
  }

  public cancelMontageRecording(): void {
    this.montageRecordCancelled = true;
    this.montageRecorderSession?.abort();
  }

  public async recordMontageMp4(
    keyframes: MontageKeyframe[],
    portrait: boolean,
    onProgress?: (progress01: number, currentSec: number, totalSec: number) => void,
    totalDurationSec?: number,
    portraitResolution: MontagePortraitResolution = '1080x1920'
  ): Promise<MontageRecordingResult> {
    if (keyframes.length < 2) {
      throw new Error('Add at least 2 keyframes before recording.');
    }
    if (this.montageMode === 'recording') {
      throw new Error('A montage recording is already in progress.');
    }

    const copiedKeyframes = keyframes.map((k) => ({ ...k }));
    const totalDuration =
      totalDurationSec !== undefined
        ? clampMontageTotalDuration(totalDurationSec)
        : getTotalMontageDuration(copiedKeyframes);
    if (totalDuration <= 0.1) {
      throw new Error('Montage duration must be greater than 0.1s.');
    }

    const fps = 30;
    const viewW = Math.max(2, this.container.clientWidth);
    const viewH = Math.max(2, this.container.clientHeight);
    const crop = computePortraitCropRect(viewW, viewH, portrait, portraitResolution);
    const targetW = crop.targetWidth;
    const targetH = crop.targetHeight;

    const session = await createMontageRecorderSession(targetW, targetH, fps);
    this.montageRecorderSession = session;
    this.montageRecordCancelled = false;
    this.montageMode = 'recording';
    this.recordingTargetAspect = targetW / targetH;
    this.recordingViewportAspect = viewW / viewH;
    this.clearFreecamKeys();

    // Pause background tick/afterDraw while encoding so competing rAF/fenceSync loops don't pile up
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    clearTimeout(this.timerId);
    this.timerId = 0;

    // Release City post-FX VRAM targets before allocating full-resolution export buffers
    this.cityGraphics?.hideHeroShadow();
    this.cityGraphics?.releaseTransientTargets();
    this.montageDofPass?.releaseTargets();

    // Cap internal WebGL buffer at 720p short-edge on SoftwareGL / low-memory GPUs to avoid GPU OOM
    const glSize = computeSafeMontageWebglSize(
      targetW,
      targetH,
      this.isSoftwareGl || this.isLowEndDevice() ? 720 : null
    );
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(glSize.width, glSize.height, false);

    const totalFrames = Math.max(2, Math.round(totalDuration * fps));
    const dt = 1 / fps;
    let completed = false;
    let lastProgressEmitMs = 0;

    try {
      for (let frameIdx = 0; frameIdx <= totalFrames; frameIdx++) {
        if (
          this.disposed ||
          this.contextLost ||
          this.montageRecordCancelled ||
          this.renderer.getContext()?.isContextLost?.()
        ) {
          throw new Error(
            this.montageRecordCancelled || this.disposed
              ? 'Recording cancelled.'
              : 'WebGL graphics context was lost during recording.'
          );
        }

        const t = Math.min(totalDuration, frameIdx * dt);
        const sample = sampleMontageAtTime(copiedKeyframes, t, totalDuration);
        const frameDof = sample ? Math.max(0, Math.min(1, sample.dof ?? 0)) : 0;
        if (sample) {
          this.freecamFollowTarget = Boolean(sample.followTarget);
          this.freecamPos.set(sample.x, sample.y, sample.z);
          this.freecamYaw = sample.yaw;
          this.freecamPitch = sample.pitch;
          this.freecamZoom = sample.zoom;
          this.freecamTilt = sample.tilt ?? 0;
          this.freecamDof = frameDof;
        }
        if (this.replayPlaybackActive && this.replayRecordedClip) {
          this.syncReplayToMontageTime(t, totalDuration, false);
        }

        if (this.phase === 'title' && this.isCustomizing) {
          this.updateShowcasePose(dt);
        } else {
          this.world.updateParticles?.(dt);
        }

        this.applyImmediateFreecamTransform();
        this.world.syncCameraOcclusion?.(this.camera, dt, this.isSoftwareGl);

        if (frameDof > 0.001) {
          if (!this.montageDofPass) {
            this.montageDofPass = new MontageDofPass();
          }
          const renderedDof = this.montageDofPass.render({
            renderer: this.renderer,
            scene: this.scene,
            camera: this.camera,
            focusWorld: this.getMontageFocusWorld(),
            dof01: frameDof,
            dtSec: dt,
            snapFocus: true,
            isSoftwareGl: this.isSoftwareGl,
            isLowEnd: this.isLowEndDevice(),
          });
          if (!renderedDof) {
            this.renderer.render(this.scene, this.camera);
          }
        } else {
          this.renderer.render(this.scene, this.camera);
        }

        const srcCanvas = this.renderer.domElement;
        session.ctx.drawImage(
          srcCanvas,
          0,
          0,
          srcCanvas.width,
          srcCanvas.height,
          0,
          0,
          targetW,
          targetH
        );
        await session.pushFrame(frameIdx);

        const nowMs = performance.now();
        if (frameIdx === 0 || frameIdx === totalFrames || nowMs - lastProgressEmitMs >= 66) {
          lastProgressEmitMs = nowMs;
          onProgress?.(frameIdx / totalFrames, t, totalDuration);
        }

        if (session.usingWebCodecs) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        } else {
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, Math.round(1000 / fps))
          );
        }
      }

      const result = await session.finish(totalDuration);
      completed = true;
      return result;
    } finally {
      if (!completed) {
        session.abort();
      }
      this.montageDofPass?.releaseTargets();
      this.recordingTargetAspect = null;
      this.recordingViewportAspect = null;
      this.montageRecorderSession = null;
      this.montageMode = 'idle';
      this.montageRecordCancelled = false;
      if (!this.disposed) {
        this.applyQualityPixelRatio();
        // Force renderer & camera aspect restore even when container CSS dimensions didn't change
        this.lastResizeWidth = 0;
        this.lastResizeHeight = 0;
        this.handleResize();
        if (this.replayPlaybackActive && this.replayRecordedClip) {
          this.emitReplayPlaybackUpdate(true);
        }
        if (!this.contextLost && !this.renderingPaused) {
          this.lastTimeMs = performance.now();
          this.nextRenderMs = this.lastTimeMs;
          this.scheduleNextTick();
        }
      }
    }
  }

  private captureCurrentWorldSnapshot(): WorldReplaySnapshot | null {
    const mapId = this.settings.mapId ?? 'mountain';
    if (mapId === 'drag-sprint') {
      return {
        drag: {
          opponentDistMeters: this.dragSprintState.opponentDistMeters,
          opponentSpeedMps: this.dragSprintState.opponentSpeedMps,
          opponentCrankAngle: this.dragSprintState.opponentCrankAngle,
          opponentSprintAmount: this.dragSprintState.opponentSprintAmount,
          holderReleaseProgress: this.dragSprintState.holderReleaseProgress,
        },
      };
    }
    return this.world.captureReplaySnapshot?.() ?? null;
  }

  private captureCurrentReplayFrame(timeSec: number): GameplayReplayFrame {
    const weatherMod = computeWeatherPhysics(
      this.settings.weather ?? 'clear',
      (this.settings.mapId ?? 'mountain') === 'philippines-race' ? this.raceWindIntensity01 : 0
    );
    return {
      timeSec,
      elapsedSec: this.elapsedSec,
      playerZ: this.playerZ,
      lateralOffset: this.lateralOffset,
      roamX: this.roamX,
      roamY: this.roamY,
      roamZ: this.roamZ,
      roamGradePercent: this.roamGradePercent,
      bikeHeading: this.bikeHeading,
      speedMps: this.speedMps,
      steerAngle: this.steerAngle,
      leanAngle: this.leanAngle,
      bikeRockAngle: this.bikeRockAngle,
      skidTailYaw: this.skidTailYaw,
      frontCounterSteer: this.frontCounterSteer,
      frontWheelSpinAngle: this.frontWheelSpinAngle,
      rearWheelSpinAngle: this.rearWheelSpinAngle,
      crankAngle: this.crankAngle,
      engagedCogIndex: this.mtbShiftState.engagedCogIndex,
      shifterCogIndex: this.mtbShiftState.shifterCogIndex,
      airClearanceM: this.verticalState.airClearanceM,
      landingCompressionM: this.verticalState.landingCompressionM,
      airPitchRad: this.verticalState.airPitchRad,
      isGrounded: this.verticalState.isGrounded,
      wheeliePitchRad: this.wheelieState.pitchRad,
      wheelieEasedIntensity: this.wheelieState.easedIntensity,
      stopAmount: this.stopAndReverse.stopAmount,
      stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
      reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
      reversePhase: this.stopAndReverse.reversePhase,
      tuckIntensity: this.tuckIntensity,
      sprintIntensity: this.sprintIntensity,
      skidIntensity: this.skidIntensity,
      skidType: this.skidType,
      brakeIntensity: this.brakeIntensity,
      raceAeroIntensity: this.raceAeroIntensity,
      windIntensity01: this.windIntensity01,
      windDuck01: weatherMod.windDuck01,
      windGustAmount:
        this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1),
      ragdollActive: this.playerRagdollTimer > 0,
      ragdollSeed: this.playerRagdollSeed,
      worldSnapshot: this.captureCurrentWorldSnapshot(),
    };
  }

  public armGameplayClipRecord(maxDurationSec: number): void {
    const clamped = clampGameplayClipDuration(maxDurationSec);
    this.replayMaxDurationSec = clamped;
    this.replayCaptureElapsedSec = 0;
    this.replayCaptureFrames = [];
    this.replayRecordState = 'armed';
    this.callbacks.onReplayRecordProgress?.('armed', 0, clamped);
  }

  public disarmGameplayClipRecord(): void {
    if (this.replayRecordState === 'idle') return;
    this.replayRecordState = 'idle';
    this.replayCaptureElapsedSec = 0;
    this.replayCaptureFrames = [];
    this.callbacks.onReplayRecordProgress?.('idle', 0, this.replayMaxDurationSec);
  }

  public startGameplayClipRecording(): void {
    if (this.phase !== 'playing' || this.replayPlaybackActive) return;
    this.replayCaptureElapsedSec = 0;
    this.replayCaptureFrames = [this.captureCurrentReplayFrame(0)];
    this.replayRecordState = 'recording';
    this.lastReplayRecordEmitMs = performance.now();
    this.callbacks.onReplayRecordProgress?.('recording', 0, this.replayMaxDurationSec);
  }

  public stopGameplayClipRecording(): GameplayReplayClip | null {
    if (this.replayRecordState !== 'recording') return null;
    return this.finishGameplayClipRecording();
  }

  private finishGameplayClipRecording(): GameplayReplayClip | null {
    if (this.replayRecordState !== 'recording') return null;
    const frames = this.replayCaptureFrames;
    this.replayCaptureFrames = [];
    this.replayRecordState = 'idle';
    const elapsed = Math.min(this.replayMaxDurationSec, this.replayCaptureElapsedSec);
    this.replayCaptureElapsedSec = 0;
    this.callbacks.onReplayRecordProgress?.('idle', 0, this.replayMaxDurationSec);

    if (frames.length === 0) return null;
    if (frames.length === 1) {
      frames.push({ ...frames[0], timeSec: Math.max(0.25, elapsed) });
    }
    const durationSec = Math.max(0.25, Number(frames[frames.length - 1].timeSec.toFixed(2)));
    const clip: GameplayReplayClip = {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mapId: (this.settings.mapId ?? 'mountain') as MapId,
      bikeCategory: this.bikeConfig.category,
      durationSec,
      maxDurationSec: this.replayMaxDurationSec,
      recordedAt: Date.now(),
      frames,
    };
    this.replayRecordedClip = clip;
    this.callbacks.onReplayClipRecorded?.(clip);
    return clip;
  }

  public clearRecordedReplayClip(): void {
    if (this.replayPlaybackActive) {
      this.exitReplayPlaybackMode();
    }
    this.replayRecordedClip = null;
  }

  public isReplayPlaybackActive(): boolean {
    return this.replayPlaybackActive;
  }

  public enterReplayPlaybackMode(clip?: GameplayReplayClip | null): boolean {
    const targetClip = clip ?? this.replayRecordedClip;
    if (!targetClip || targetClip.frames.length === 0) return false;
    if ((this.settings.mapId ?? 'mountain') !== targetClip.mapId) {
      return false;
    }

    this.replayRecordedClip = targetClip;
    this.disarmGameplayClipRecord();
    if (!this.replayPlaybackActive) {
      this.preReplayBackup = {
        cameraPreset: this.settings.cameraPreset,
        elapsedSec: this.elapsedSec,
        playerZ: this.playerZ,
        lateralOffset: this.lateralOffset,
        roamX: this.roamX,
        roamY: this.roamY,
        roamZ: this.roamZ,
        roamGradePercent: this.roamGradePercent,
        bikeHeading: this.bikeHeading,
        speedMps: this.speedMps,
        steerAngle: this.steerAngle,
        leanAngle: this.leanAngle,
        bikeRockAngle: this.bikeRockAngle,
        skidTailYaw: this.skidTailYaw,
        frontCounterSteer: this.frontCounterSteer,
        frontWheelSpinAngle: this.frontWheelSpinAngle,
        rearWheelSpinAngle: this.rearWheelSpinAngle,
        crankAngle: this.crankAngle,
        engagedCogIndex: this.mtbShiftState.engagedCogIndex,
        shifterCogIndex: this.mtbShiftState.shifterCogIndex,
        verticalState: { ...this.verticalState },
        wheelieState: { ...this.wheelieState },
        stopAndReverse: { ...this.stopAndReverse },
        tuckIntensity: this.tuckIntensity,
        sprintIntensity: this.sprintIntensity,
        skidIntensity: this.skidIntensity,
        skidType: this.skidType,
        brakeIntensity: this.brakeIntensity,
        raceAeroIntensity: this.raceAeroIntensity,
        windIntensity01: this.windIntensity01,
        playerRagdollTimer: this.playerRagdollTimer,
        playerRagdollSeed: this.playerRagdollSeed,
        worldSnapshot: this.captureCurrentWorldSnapshot(),
      };
    }

    this.replayPlaybackActive = true;
    this.replayPlaying = true;
    this.replayTimeSec = 0;
    this.replayTrimStartSec = 0;
    this.replayTrimEndSec = targetClip.durationSec;
    this.settings = { ...this.settings, cameraPreset: 'freecam' };
    this.clearInputs();
    this.clearFreecamKeys();
    this.audio.updateLoop(0, 0, false, false);
    this.applyReplayAtTime(0);
    this.initFreecamNearBike();
    this.applyImmediateFreecamTransform();
    const mapId = this.settings.mapId ?? 'mountain';
    if (mapId !== 'lcg3' && mapId !== 'city') {
      const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
      this.world.updateAroundPlayer(
        this.playerZ,
        0,
        false,
        camWorld.x,
        camWorld.z
      );
    }
    this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
    this.renderSceneSafe();
    this.emitHudTelemetry();
    this.callbacks.onReplayPlaybackUpdate?.(true, true, 0, targetClip.durationSec);
    return true;
  }

  public exitReplayPlaybackMode(): void {
    if (!this.replayPlaybackActive) return;
    this.stopMontagePreview();
    if (this.montageMode === 'recording') {
      this.cancelMontageRecording();
    }
    this.replayPlaybackActive = false;
    this.replayPlaying = false;
    this.replayTimeSec = 0;
    this.replayTrimStartSec = 0;
    this.replayTrimEndSec = 0;
    this.clearFreecamKeys();
    this.clearInputs();

    const backup = this.preReplayBackup;
    this.preReplayBackup = null;
    if (backup) {
      this.settings = { ...this.settings, cameraPreset: backup.cameraPreset };
      this.elapsedSec = backup.elapsedSec;
      this.playerZ = backup.playerZ;
      this.lateralOffset = backup.lateralOffset;
      this.roamX = backup.roamX;
      this.roamY = backup.roamY;
      this.roamZ = backup.roamZ;
      this.roamGradePercent = backup.roamGradePercent;
      this.bikeHeading = backup.bikeHeading;
      this.speedMps = backup.speedMps;
      this.steerAngle = backup.steerAngle;
      this.leanAngle = backup.leanAngle;
      this.bikeRockAngle = backup.bikeRockAngle;
      this.skidTailYaw = backup.skidTailYaw;
      this.frontCounterSteer = backup.frontCounterSteer;
      this.frontWheelSpinAngle = backup.frontWheelSpinAngle;
      this.rearWheelSpinAngle = backup.rearWheelSpinAngle;
      this.wheelSpinAngle = backup.rearWheelSpinAngle;
      this.crankAngle = backup.crankAngle;
      this.mtbShiftState.engagedCogIndex = backup.engagedCogIndex;
      this.mtbShiftState.shifterCogIndex = backup.shifterCogIndex;
      this.verticalState = { ...backup.verticalState };
      this.wheelieState = { ...backup.wheelieState };
      this.stopAndReverse = { ...backup.stopAndReverse };
      this.tuckIntensity = backup.tuckIntensity;
      this.sprintIntensity = backup.sprintIntensity;
      this.skidIntensity = backup.skidIntensity;
      this.skidType = backup.skidType;
      this.brakeIntensity = backup.brakeIntensity;
      this.raceAeroIntensity = backup.raceAeroIntensity;
      this.windIntensity01 = backup.windIntensity01;
      this.playerRagdollTimer = backup.playerRagdollTimer;
      this.playerRagdollSeed = backup.playerRagdollSeed;

      const mapId = this.settings.mapId ?? 'mountain';
      const isRoamMap = mapId === 'alleycat' || mapId === 'lcg3' || mapId === 'city' || mapId === 'swiss-alps';
      const focusX = isRoamMap ? this.roamX : 0;
      const focusZ = isRoamMap ? this.roamZ : this.playerZ;
      this.world.updateAroundPlayer(this.playerZ, 0, false, focusX, focusZ);
      if (backup.worldSnapshot?.drag) {
        this.world.seasideDrag?.updateVisuals({
          elapsedSec: this.elapsedSec,
          dt: 0,
          ...backup.worldSnapshot.drag,
        });
      } else if (backup.worldSnapshot) {
        this.world.applyReplaySnapshot?.(backup.worldSnapshot);
      }
      this.positionBikeOnRoad();
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle + this.frontCounterSteer,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: false,
          isStationary: Math.abs(this.speedMps) <= 0.2,
          speedMps: this.speedMps,
          crankDelta: 0,
          dt: 0,
        }
      );
      this.syncFirstPersonHeadVisibility();
      if (this.settings.cameraPreset === 'freecam') {
        this.initFreecamNearBike();
        this.applyImmediateFreecamTransform();
      } else {
        this.freecamFollowTarget = false;
        this.updateGameplayCamera(5, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
      }
    }

    this.callbacks.onReplayPlaybackUpdate?.(false, false, 0, 0);
    if (!this.disposed) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe();
      this.emitHudTelemetry();
    }
  }

  public setReplayPlaying(playing: boolean): void {
    if (!this.replayPlaybackActive || !this.replayRecordedClip) return;
    if (playing && this.replayTimeSec >= this.replayRecordedClip.durationSec - 1e-3) {
      this.replayTimeSec = 0;
      this.applyReplayAtTime(0);
    }
    this.replayPlaying = playing;
    this.callbacks.onReplayPlaybackUpdate?.(
      true,
      this.replayPlaying,
      this.replayTimeSec,
      this.replayRecordedClip.durationSec
    );
  }

  public setReplayLoop(loop: boolean): void {
    this.replayLoop = loop;
  }

  public scrubReplayTime(timeSec: number): void {
    if (!this.replayPlaybackActive || !this.replayRecordedClip) return;
    this.replayPlaying = false;
    this.replayTimeSec = Math.max(0, Math.min(this.replayRecordedClip.durationSec, timeSec));
    this.applyReplayAtTime(this.replayTimeSec);
    if (!this.disposed) {
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe();
      this.emitHudTelemetry();
    }
    this.callbacks.onReplayPlaybackUpdate?.(
      true,
      false,
      this.replayTimeSec,
      this.replayRecordedClip.durationSec
    );
  }

  private applyReplayAtTime(timeSec: number): void {
    const clip = this.replayRecordedClip;
    if (!clip) return;
    const frame = sampleReplayFrameAtTime(clip, timeSec);
    if (!frame) return;

    this.elapsedSec = frame.elapsedSec;
    this.playerZ = frame.playerZ;
    this.lateralOffset = frame.lateralOffset;
    this.roamX = frame.roamX;
    this.roamY = frame.roamY;
    this.roamZ = frame.roamZ;
    this.roamGradePercent = frame.roamGradePercent;
    this.bikeHeading = frame.bikeHeading;
    this.speedMps = frame.speedMps;
    this.steerAngle = frame.steerAngle;
    this.leanAngle = frame.leanAngle;
    this.bikeRockAngle = frame.bikeRockAngle;
    this.skidTailYaw = frame.skidTailYaw;
    this.frontCounterSteer = frame.frontCounterSteer;
    this.frontWheelSpinAngle = frame.frontWheelSpinAngle;
    this.rearWheelSpinAngle = frame.rearWheelSpinAngle;
    this.wheelSpinAngle = frame.rearWheelSpinAngle;
    const replayCrankDelta = frame.crankAngle - this.crankAngle;
    this.crankAngle = frame.crankAngle;
    this.mtbShiftState.engagedCogIndex = frame.engagedCogIndex;
    this.mtbShiftState.shifterCogIndex = frame.shifterCogIndex;

    this.verticalState.airClearanceM = frame.airClearanceM;
    this.verticalState.landingCompressionM = frame.landingCompressionM;
    this.verticalState.airPitchRad = frame.airPitchRad;
    this.verticalState.isGrounded = frame.isGrounded;
    this.wheelieState.pitchRad = frame.wheeliePitchRad;
    this.wheelieState.easedIntensity = frame.wheelieEasedIntensity;

    this.stopAndReverse.stopAmount = frame.stopAmount;
    this.stopAndReverse.bikeTiltAngle = frame.stopTiltAngle;
    this.stopAndReverse.reverseWalkAmount = frame.reverseWalkAmount;
    this.stopAndReverse.reversePhase = frame.reversePhase;

    this.tuckIntensity = frame.tuckIntensity;
    this.sprintIntensity = frame.sprintIntensity;
    this.skidIntensity = frame.skidIntensity;
    this.skidType = frame.skidType;
    this.brakeIntensity = frame.brakeIntensity;
    this.raceAeroIntensity = frame.raceAeroIntensity;
    this.windIntensity01 = frame.windIntensity01;
    this.playerRagdollTimer = frame.ragdollActive ? 1 : 0;
    this.playerRagdollSeed = frame.ragdollSeed;

    const mapId = this.settings.mapId ?? 'mountain';
    const isFreeRoam = mapId === 'alleycat' || mapId === 'lcg3' || mapId === 'city' || mapId === 'swiss-alps';
    const isPhFocus = mapId === 'philippines' || mapId === 'philippines-race';
    const bikeFocusX = isFreeRoam
      ? this.roamX
      : mapId === 'drag-sprint'
      ? this.lateralOffset
      : isPhFocus
      ? getPhilippinesRoadCenterX(this.playerZ) + this.lateralOffset
      : getRoadCenterX(this.playerZ) + this.lateralOffset;
    const bikeFocusZ = isFreeRoam ? this.roamZ : this.playerZ;
    const focusX = this.isFreecamActive()
      ? this.freecamFollowTarget
        ? bikeFocusX + this.freecamPos.x
        : this.freecamPos.x
      : bikeFocusX;
    const focusZ = this.isFreecamActive()
      ? this.freecamFollowTarget
        ? bikeFocusZ + this.freecamPos.z
        : this.freecamPos.z
      : bikeFocusZ;
    this.world.updateAroundPlayer(this.playerZ, 0, false, focusX, focusZ);

    if (frame.worldSnapshot?.drag) {
      this.world.seasideDrag?.updateVisuals({
        elapsedSec: frame.elapsedSec,
        dt: 1 / 60,
        ...frame.worldSnapshot.drag,
      });
    } else if (frame.worldSnapshot) {
      this.world.applyReplaySnapshot?.(frame.worldSnapshot);
    }

    this.positionBikeOnRoad();
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      this.steerAngle + this.frontCounterSteer,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: Math.abs(replayCrankDelta) > 0.002,
        isStationary: Math.abs(frame.speedMps) <= 0.2 && Math.abs(replayCrankDelta) <= 0.002,
        speedMps: frame.speedMps,
        crankDelta: replayCrankDelta,
        dt: 1 / 60,
      }
    );

    const isMtb = clip.bikeCategory === 'mtb';
    const activeSprintConfig = this.getActiveSprintConfig(isMtb ? 'mtb' : 'fixie');
    const barPitchBias = this.getActiveBarPitchBias();
    const hopPoseAmount = frame.isGrounded
      ? 0
      : THREE.MathUtils.clamp(frame.airClearanceM / 0.35, 0.25, 1);
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: frame.tuckIntensity,
      sprintAmount: frame.sprintIntensity,
      skidAmount: isMtb ? 0 : frame.skidIntensity,
      brakeAmount: isMtb ? frame.brakeIntensity : 0,
      aeroAmount: frame.raceAeroIntensity,
      windAmount: frame.windDuck01,
      windGustAmount: frame.windGustAmount,
      hopAmount: hopPoseAmount,
      wheelieAmount: frame.wheelieEasedIntensity,
      dt: 1 / 60,
      ragdollAmount: frame.ragdollActive ? 1 : 0,
      ragdollSeed: frame.ragdollSeed,
      barPitchBias,
      isMtb,
      leanAngle: frame.leanAngle,
      bikeRockAngle: frame.bikeRockAngle,
      stopAmount: frame.stopAmount,
      stopTiltAngle: frame.stopTiltAngle,
      reverseWalkAmount: frame.reverseWalkAmount,
      reversePhase: frame.reversePhase,
      sprintConfig: activeSprintConfig,
      characterConfig: this.getActiveCharacterConfig(),
      cameraConfig: this.devCameraConfig,
    });
  }

  private clearFreecamKeys(): void {
    this.freecamKeys.fwd = false;
    this.freecamKeys.back = false;
    this.freecamKeys.left = false;
    this.freecamKeys.right = false;
    this.freecamKeys.up = false;
    this.freecamKeys.down = false;
    this.freecamKeys.zoomIn = false;
    this.freecamKeys.zoomOut = false;
    this.freecamKeys.tiltLeft = false;
    this.freecamKeys.tiltRight = false;
  }

  private getFreecamSpeedMultiplier(): number {
    return clampFreecamSpeed(this.settings.freecamSpeed ?? DEFAULT_FREECAM_SPEED);
  }

  private getActiveWheelRadius(): number {
    return this.bikeConfig.category === 'mtb'
      ? getMtbWheelOuterRadius(this.bikeConfig.mtbWheelSize)
      : WHEEL_RADIUS;
  }

  private getActiveBarPitchBias(): number {
    const isMtb = this.bikeConfig.category === 'mtb';
    const activeBarId = isMtb ? this.bikeConfig.mtbHandlebar : this.bikeConfig.handlebar;
    if (activeBarId === 'custom') {
      const customBar = loadCustomHandlebars().find((b) => b.id === this.bikeConfig.customHandlebarId);
      return customBar?.pitchBias ?? 0;
    }
    if (isMtb) return 0;
    return HANDLEBARS.find((h) => h.id === this.bikeConfig.handlebar)?.pitchBias ?? 0;
  }

  private getActiveAxleGeometry(): {
    frontAxleZ: number;
    rearAxleZ: number;
    frontWheelOffsetY: number;
    rearWheelOffsetY: number;
    axleY: number;
  } {
    const isMtb = this.bikeConfig.category === 'mtb';
    if (isMtb) {
      const geo = getMtbFrameGeometry(this.bikeConfig.mtbFrameset, this.bikeConfig.mtbWheelSize);
      const fit = this.bikeConfig.fitment;
      return {
        frontAxleZ: geo.frontAxleZ + (fit?.frontWheelZ ?? 0),
        rearAxleZ: geo.rearAxleZ + (fit?.rearWheelZ ?? 0),
        frontWheelOffsetY: fit?.frontWheelY ?? 0,
        rearWheelOffsetY: fit?.rearWheelY ?? 0,
        axleY: geo.axleY,
      };
    }
    const fit = this.bikeConfig.fitment;
    return {
      frontAxleZ: BIKE_GEO.frontAxleZ + (fit?.frontWheelZ ?? 0),
      rearAxleZ: BIKE_GEO.rearAxleZ + (fit?.rearWheelZ ?? 0),
      frontWheelOffsetY: fit?.frontWheelY ?? 0,
      rearWheelOffsetY: fit?.rearWheelY ?? 0,
      axleY: BIKE_GEO.axleY,
    };
  }

  private getWorkshopStandTarget(): {
    standRearAxleY: number;
    standRearAxleZ: number;
    mount: ReturnType<typeof solveStandMountTransform>;
    metrics: MeasuredBikeTireMetrics;
  } {
    const axle = this.getActiveAxleGeometry();
    const metrics = this.getMeasuredTireMetrics();
    const workshopSurfaceY = 0.009; // Top face of rubber workshop mat (center 0.005 + height/2 0.004)
    const mount = solveStandMountTransform({
      axleY: axle.axleY,
      frontAxleZ: metrics.frontAxleZ,
      rearAxleZ: metrics.rearAxleZ,
      frontTireBottomY: metrics.frontTireBottomY,
      rearTireBottomY: metrics.rearTireBottomY,
      frontTireRadius: metrics.frontTireRadius,
      rearTireRadius: metrics.rearTireRadius,
      surfaceY: workshopSurfaceY,
      standLiftM: 0.028,
    });
    return {
      standRearAxleY: mount.rearWheelCenterY,
      standRearAxleZ: metrics.rearAxleZ + mount.standOffsetZ,
      mount,
      metrics,
    };
  }

  private syncWorkshopStandForActiveBike(): void {
    const { standRearAxleY, standRearAxleZ } = this.getWorkshopStandTarget();
    if (this.workshop) {
      this.workshop.updateStand(standRearAxleY, standRearAxleZ);
      this.workshop.root.visible = this.isCustomizing || this.phase === 'title';
      return;
    }
    this.workshop = buildWorkshopScene(this.textures, standRearAxleY, standRearAxleZ);
    this.workshop.root.visible = this.isCustomizing || this.phase === 'title';
    this.scene.add(this.workshop.root);
  }

  private getWorkshopBikeTransform(): { x: number; y: number; z: number; rx: number } {
    if (this.bike?.studioHandles?.standPivotGroup) {
      this.bike.studioHandles.standPivotGroup.rotation.x = 0;
    }
    // Always enforce front-wheel gravity on the workshop rear-hub stand so custom bikes never float or sink
    const { mount, metrics } = this.getWorkshopStandTarget();
    return {
      x: -metrics.rearAxleX,
      y: mount.frameOffsetY,
      z: mount.frameOffsetZ,
      rx: mount.pitchRad,
    };
  }

  private applyMtbShiftStep(crankDelta: number, isDrivetrainRunning: boolean): void {
    if (this.bikeConfig.category !== 'mtb') return;
    const res = stepMtbDerailleurShift({
      state: this.mtbShiftState,
      crankAngleDelta: crankDelta,
      isDrivetrainRunning,
    });
    this.mtbShiftState = res.state;
    if (res.didClimbOrFall) {
      this.audio.playShiftClick(true);
      this.callbacks.onMtbGearChange?.(
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex
      );
    }
  }

  public shiftGear(delta: -1 | 1): void {
    if (this.bikeConfig.category !== 'mtb') return;
    const next = clampMtbCogIndex(this.mtbShiftState.shifterCogIndex + delta);
    if (next !== this.mtbShiftState.shifterCogIndex) {
      this.mtbShiftState = {
        ...this.mtbShiftState,
        shifterCogIndex: next,
        shiftCrankProgress: 0,
      };
      this.audio.unlock();
      this.audio.playShiftClick(delta > 0);
      this.callbacks.onMtbGearChange?.(
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex
      );
    }
  }

  public setActiveCogIndex(idx: number): void {
    const next = clampMtbCogIndex(idx);
    if (next !== this.mtbShiftState.shifterCogIndex) {
      const up = next > this.mtbShiftState.shifterCogIndex;
      this.mtbShiftState = {
        ...this.mtbShiftState,
        shifterCogIndex: next,
        shiftCrankProgress: 0,
      };
      if (this.bikeConfig.category === 'mtb') {
        this.audio.unlock();
        this.audio.playShiftClick(up);
      }
      this.callbacks.onMtbGearChange?.(
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex
      );
    }
  }

  public getActiveCogIndex(): number {
    return this.mtbShiftState.engagedCogIndex;
  }

  public getShifterCogIndex(): number {
    return this.mtbShiftState.shifterCogIndex;
  }

  public setStandCrankSpin(spinning: boolean): void {
    this.standSpinning = spinning;
    if (spinning) {
      this.audio.unlock();
    }
  }

  public getStandCrankSpin(): boolean {
    return this.standSpinning;
  }

  public toggleAeroMode(): void {
    if ((this.settings.mapId ?? 'mountain') !== 'philippines-race') return;
    if (this.phase !== 'playing' || this.playerRagdollTimer > 0) return;
    if (!this.raceAeroEligible && !this.raceAeroRequested) return;
    this.raceAeroRequested = !this.raceAeroRequested;
  }

  public setAeroMode(active: boolean): void {
    this.raceAeroRequested = active && this.raceAeroEligible;
  }

  private getPinchDistance(): number {
    if (this.activePointers.size < 2) return 0;
    const pts = Array.from(this.activePointers.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const canOrbit =
      this.phase === 'title' ||
      (this.phase === 'playing' &&
        (this.settings.cameraPreset === 'orbit' ||
          this.settings.cameraPreset === 'firstperson' ||
          this.settings.cameraPreset === 'chest' ||
          this.isFreecamActive()));
    if (!canOrbit) return;

    if (this.activePointers.size === 1) {
      this.isDraggingShowcase = true;
      this.dragPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (this.activePointers.size === 2) {
      this.isDraggingShowcase = false;
      this.dragPointerId = null;
      this.lastPinchDist = this.getPinchDistance();
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size >= 2) {
      const dist = this.getPinchDistance();
      if (this.lastPinchDist > 0 && dist > 0) {
        const delta = dist - this.lastPinchDist;
        if (this.isFreecamActive()) {
          this.nudgeFreecamZoom(delta * 0.0065);
        } else if (this.phase === 'playing' && this.settings.cameraPreset === 'orbit') {
          this.playOrbitDist = THREE.MathUtils.clamp(this.playOrbitDist - delta * 0.012, 1.75, 6.2);
        }
      }
      this.lastPinchDist = dist;
      return;
    }

    if (!this.isDraggingShowcase) return;
    if (this.dragPointerId !== null && e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.isFreecamActive()) {
      this.freecamYaw -= dx * 0.007;
      this.freecamPitch = THREE.MathUtils.clamp(this.freecamPitch - dy * 0.006, -1.35, 1.35);
    } else if (this.phase === 'title') {
      this.showcaseYaw -= dx * 0.008;
      this.showcasePitch = THREE.MathUtils.clamp(
        this.showcasePitch + dy * 0.005,
        this.isCustomizing ? -0.04 : -0.04,
        0.55
      );
    } else if (this.phase === 'playing' && this.settings.cameraPreset === 'firstperson') {
      const next = applyFirstPersonLookDrag({
        yaw: this.fpvLookYaw,
        pitch: this.fpvLookPitch,
        dx,
        dy,
      });
      this.fpvLookYaw = next.yaw;
      this.fpvLookPitch = next.pitch;
    } else if (this.phase === 'playing' && this.settings.cameraPreset === 'chest') {
      const next = applyFirstPersonLookDrag({
        yaw: this.chestLookYaw,
        pitch: this.chestLookPitch,
        dx,
        dy,
      });
      this.chestLookYaw = next.yaw;
      this.chestLookPitch = next.pitch;
    } else if (this.phase === 'playing' && this.settings.cameraPreset === 'orbit') {
      this.playOrbitYaw -= dx * 0.009;
      this.playOrbitPitch = THREE.MathUtils.clamp(this.playOrbitPitch + dy * 0.006, -0.05, 1.15);
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.isFreecamActive()) {
      const lookDir = _freecamLookDir
        .set(
          -Math.sin(this.freecamYaw) * Math.cos(this.freecamPitch),
          Math.sin(this.freecamPitch),
          -Math.cos(this.freecamYaw) * Math.cos(this.freecamPitch)
        )
        .normalize();
      const stepScale =
        (this.isWorkshopFreecam() ? -0.004 : -0.015) * this.getFreecamSpeedMultiplier();
      this.freecamPos.addScaledVector(lookDir, e.deltaY * stepScale);
      if (this.isWorkshopFreecam()) {
        const anchor = this.freecamFollowTarget
          ? this.getFreecamAnchorWorld(_freecamAnchorWorld)
          : _freecamAnchorWorld.set(0, 0, 0);
        const worldPos = this.getFreecamWorldPos(_freecamWorldPos);
        worldPos.x = THREE.MathUtils.clamp(worldPos.x, -5.6, 5.6);
        worldPos.y = THREE.MathUtils.clamp(worldPos.y, 0.22, 4.2);
        worldPos.z = THREE.MathUtils.clamp(worldPos.z, -5.6, 5.6);
        this.freecamPos.copy(worldPos).sub(anchor);
      } else {
        const anchor = this.freecamFollowTarget
          ? this.getFreecamAnchorWorld(_freecamAnchorWorld)
          : _freecamAnchorWorld.set(0, 0, 0);
        const worldPos = this.getFreecamWorldPos(_freecamWorldPos);
        const minSurfaceY = Math.max(0.45, anchor.y - 0.55);
        const clampedWorldY = THREE.MathUtils.clamp(worldPos.y, minSurfaceY, minSurfaceY + 90);
        this.freecamPos.y = this.freecamFollowTarget ? clampedWorldY - anchor.y : clampedWorldY;
      }
    } else if (this.phase === 'playing' && this.settings.cameraPreset === 'orbit') {
      this.playOrbitDist = THREE.MathUtils.clamp(
        this.playOrbitDist + e.deltaY * 0.0025,
        1.75,
        6.2
      );
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.delete(e.pointerId);
    this.lastPinchDist = 0;
    if (this.activePointers.size === 1) {
      const [remainingId, remaining] = Array.from(this.activePointers.entries())[0];
      this.dragPointerId = remainingId;
      this.lastPointerX = remaining.x;
      this.lastPointerY = remaining.y;
      this.isDraggingShowcase = true;
    } else {
      this.dragPointerId = null;
      this.isDraggingShowcase = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return;
    }
    this.audio.unlock();
    const code = e.code;

    if (this.isWorkshopFreecam() || (this.replayPlaybackActive && this.isFreecamActive())) {
      if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyI') this.freecamKeys.fwd = true;
      if (code === 'KeyS' || code === 'ArrowDown' || code === 'KeyK') this.freecamKeys.back = true;
      if (code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyJ') this.freecamKeys.left = true;
      if (code === 'KeyD' || code === 'ArrowRight' || code === 'KeyL') this.freecamKeys.right = true;
      if (code === 'KeyE' || code === 'KeyO') this.freecamKeys.up = true;
      if (code === 'KeyQ' || code === 'KeyU') this.freecamKeys.down = true;
      if (code === 'Equal' || code === 'NumpadAdd') this.freecamKeys.zoomIn = true;
      if (code === 'Minus' || code === 'NumpadSubtract') this.freecamKeys.zoomOut = true;
      if (code === 'Comma') this.freecamKeys.tiltLeft = true;
      if (code === 'Period') this.freecamKeys.tiltRight = true;
      if (code === 'Slash') this.freecamTilt = 0;
      return;
    }

    if (this.phase === 'playing' && (this.settings.mapId ?? 'mountain') === 'drag-sprint') {
      if (!e.repeat) {
        if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
          e.preventDefault();
          this.triggerDragSprintInput('any');
        } else if (code === 'KeyA' || code === 'ArrowLeft') {
          e.preventDefault();
          this.triggerDragSprintInput('left');
        } else if (code === 'KeyD' || code === 'ArrowRight') {
          e.preventDefault();
          this.triggerDragSprintInput('right');
        }
      }
      return;
    }

    if (code === 'ArrowLeft' || code === 'KeyA') this.input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') this.input.right = true;
    if (code === 'ArrowUp' || code === 'KeyW') this.input.pedal = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'Space') {
      if (this.phase === 'playing') {
        this.input.skid = true;
      }
    }
    if (code === 'KeyB') {
      if (this.phase === 'playing') {
        this.input.backpedal = true;
      }
    }
    if (code === 'KeyX' || code === 'KeyH') {
      if (this.phase === 'playing') {
        this.input.hop = true;
        if (!e.repeat) {
          this.pendingHopTrigger = true;
        }
      }
    }
    if (code === 'KeyZ') {
      if (this.phase === 'playing') {
        this.input.wheelie = true;
      }
    }
    if (!e.repeat && this.phase === 'playing' && this.bikeConfig.category === 'mtb') {
      if (code === 'KeyE' || code === 'BracketRight') {
        this.shiftGear(1);
      } else if (code === 'KeyQ' || code === 'BracketLeft') {
        this.shiftGear(-1);
      }
    }
    if (!e.repeat && this.phase === 'playing' && code === 'KeyF') {
      this.toggleAeroMode();
    }
    if (code === 'KeyI') this.freecamKeys.fwd = true;
    if (code === 'KeyK') this.freecamKeys.back = true;
    if (code === 'KeyJ') this.freecamKeys.left = true;
    if (code === 'KeyL') this.freecamKeys.right = true;
    if (code === 'KeyO') this.freecamKeys.up = true;
    if (code === 'KeyU') this.freecamKeys.down = true;
    if (code === 'Equal' || code === 'NumpadAdd') this.freecamKeys.zoomIn = true;
    if (code === 'Minus' || code === 'NumpadSubtract') this.freecamKeys.zoomOut = true;
    if (code === 'Comma') this.freecamKeys.tiltLeft = true;
    if (code === 'Period') this.freecamKeys.tiltRight = true;
    if (code === 'Slash' && this.settings.cameraPreset === 'freecam') this.freecamTilt = 0;
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const code = e.code;
    if (this.isWorkshopFreecam() || (this.replayPlaybackActive && this.isFreecamActive())) {
      if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyI') this.freecamKeys.fwd = false;
      if (code === 'KeyS' || code === 'ArrowDown' || code === 'KeyK') this.freecamKeys.back = false;
      if (code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyJ') this.freecamKeys.left = false;
      if (code === 'KeyD' || code === 'ArrowRight' || code === 'KeyL') this.freecamKeys.right = false;
      if (code === 'KeyE' || code === 'KeyO') this.freecamKeys.up = false;
      if (code === 'KeyQ' || code === 'KeyU') this.freecamKeys.down = false;
      if (code === 'Equal' || code === 'NumpadAdd') this.freecamKeys.zoomIn = false;
      if (code === 'Minus' || code === 'NumpadSubtract') this.freecamKeys.zoomOut = false;
      if (code === 'Comma') this.freecamKeys.tiltLeft = false;
      if (code === 'Period') this.freecamKeys.tiltRight = false;
      return;
    }

    if (code === 'ArrowLeft' || code === 'KeyA') this.input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') this.input.right = false;
    if (code === 'ArrowUp' || code === 'KeyW') this.input.pedal = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = false;
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'Space') {
      this.input.skid = false;
    }
    if (code === 'KeyB') {
      this.input.backpedal = false;
    }
    if (code === 'KeyX' || code === 'KeyH') {
      this.input.hop = false;
    }
    if (code === 'KeyZ') {
      this.input.wheelie = false;
    }
    if (code === 'KeyI') this.freecamKeys.fwd = false;
    if (code === 'KeyK') this.freecamKeys.back = false;
    if (code === 'KeyJ') this.freecamKeys.left = false;
    if (code === 'KeyL') this.freecamKeys.right = false;
    if (code === 'KeyO') this.freecamKeys.up = false;
    if (code === 'KeyU') this.freecamKeys.down = false;
    if (code === 'Equal' || code === 'NumpadAdd') this.freecamKeys.zoomIn = false;
    if (code === 'Minus' || code === 'NumpadSubtract') this.freecamKeys.zoomOut = false;
    if (code === 'Comma') this.freecamKeys.tiltLeft = false;
    if (code === 'Period') this.freecamKeys.tiltRight = false;
  };

  public clearInputs = (): void => {
    this.input.left = false;
    this.input.right = false;
    this.input.pedal = false;
    this.input.sprint = false;
    this.input.skid = false;
    this.input.backpedal = false;
    this.input.hop = false;
    this.input.wheelie = false;
    this.input.steerAnalog = 0;
    this.hopKeyWasDown = false;
    this.pendingHopTrigger = false;
    this.clearFreecamKeys();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    } else if (!this.disposed && !this.contextLost) {
      this.lastTimeMs = performance.now();
      this.nextRenderMs = this.lastTimeMs;
    }
  };

  private handleResize(): void {
    if (this.disposed || this.montageMode === 'recording') return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width < 2 || height < 2) return;
    if (width === this.lastResizeWidth && height === this.lastResizeHeight) return;
    this.lastResizeWidth = width;
    this.lastResizeHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public updateBikeConfig(nextConfig: BikeConfig): void {
    const mapId = this.settings.mapId ?? 'mountain';
    const isRaceMode = mapId === 'philippines-race';
    const isDragSprint = mapId === 'drag-sprint';
    this.bikeConfig =
      isRaceMode && nextConfig.category !== 'mtb'
        ? { ...nextConfig, category: 'mtb' }
        : isDragSprint && nextConfig.category !== 'fixie'
        ? { ...nextConfig, category: 'fixie' }
        : { ...nextConfig };
    this.audio.setHubConfig(this.bikeConfig.mtbHub);
    this.bike.framePivot.remove(this.rider.root);
    this.bikeAnchor.remove(this.bike.root);
    this.bike.dispose();
    this.rider.dispose();

    this.bike = buildTrackBike(this.bikeConfig, this.textures);
    this.bike.framePivot.rotation.order = 'YXZ';
    this.invalidateTireMetrics();
    this.cityGraphics?.invalidateBikeCache();
    this.rider = buildRiderRig(
      this.bikeConfig.accentColor,
      this.bikeConfig.rider,
      this.getActiveCharacterConfig(),
      this.devCameraConfig
    );
    this.bike.framePivot.add(this.rider.root);
    this.bikeAnchor.add(this.bike.root);
    this.syncWorkshopStandForActiveBike();
    this.rebuildMontageStand();
    this.syncMontageStandVisibility();
    this.syncFirstPersonHeadVisibility();
    applySmoothShading(this.bike.root);
    applySmoothShading(this.rider.root);

    if (this.isCustomizing || this.phase === 'title') {
      const standTx = this.getWorkshopBikeTransform();
      this.bike.root.position.set(standTx.x, standTx.y, standTx.z);
      this.bike.root.rotation.set(standTx.rx, 0, 0);
    }

    const isMtb = this.bikeConfig.category === 'mtb';
    const barPitchBias = this.getActiveBarPitchBias();
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      this.steerAngle,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: this.standSpinning || this.customizerRiderVisible,
        isStationary:
          Math.abs(this.speedMps) <= 0.2 &&
          !this.standSpinning &&
          !this.customizerRiderVisible,
        speedMps: this.speedMps,
        crankDelta: 0,
        dt: 0,
      }
    );
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: this.tuckIntensity,
      sprintAmount: this.sprintIntensity,
      skidAmount: isMtb ? 0 : this.skidIntensity,
      brakeAmount: isMtb ? this.brakeIntensity : 0,
      isMtb,
      leanAngle: this.leanAngle,
      bikeRockAngle: this.bikeRockAngle,
      barPitchBias,
      sprintConfig: this.getActiveSprintConfig(isMtb ? 'mtb' : 'fixie'),
      characterConfig: this.getActiveCharacterConfig(),
    });
  }

  public updateSettings(nextSettings: GameSettings): void {
    const prevQuality = this.settings.quality;
    const prevMap = this.settings.mapId ?? 'mountain';
    const prevCam = this.settings.cameraPreset;
    const prevCamFov = this.settings.cameraFov;
    const prevFpvFov = this.settings.firstPersonFov;
    const prevChestFov = this.settings.chestMountFov;
    const prevCamDist = this.settings.cameraDistance;
    const prevCamHeight = this.settings.cameraHeight;
    const prevTime = normalizeTimeMinutes(this.settings.timeMinutes ?? 840);
    const prevWeather = this.settings.weather ?? 'clear';
    const prevOcclusion = this.settings.occlusionCulling ?? true;
    const prevRenderDist = this.settings.renderDistance ?? 350;
    const prevLodMode = this.settings.lcg3LodMode ?? 'balanced';
    const prevLodDist = this.settings.lcg3LodDistance ?? 140;
    const prevShadowsEnabled = Boolean(this.settings.shadowsEnabled);
    const prevShadowQuality = this.getEffectiveShadowQuality();
    const prevShadowDistance = clampShadowDistance(
      this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
    );
    const prevCityGraphics = Boolean(
      this.settings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false
    );
    const prevParticlesQuality =
      this.settings.particlesQuality ?? DEFAULT_SETTINGS.particlesQuality ?? 'high';
    const prevCloudsEnabled =
      this.settings.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true;
    const prevAnisotropy =
      this.settings.anisotropyLevel ?? DEFAULT_SETTINGS.anisotropyLevel ?? 4;
    const prevRenderScale =
      this.settings.renderScale ?? DEFAULT_SETTINGS.renderScale ?? 1.0;
    const prevBloomEnabled = this.settings.bloomEnabled ?? DEFAULT_SETTINGS.bloomEnabled ?? true;
    const prevBloomStrength = this.settings.bloomStrength ?? DEFAULT_SETTINGS.bloomStrength ?? 0.35;
    const prevSunraysEnabled =
      this.settings.sunraysEnabled ?? DEFAULT_SETTINGS.sunraysEnabled ?? true;
    const prevDofEnabled = this.settings.dofEnabled ?? DEFAULT_SETTINGS.dofEnabled ?? true;
    const prevReflectionsEnabled =
      this.settings.reflectionsEnabled ?? DEFAULT_SETTINGS.reflectionsEnabled ?? true;
    const prevDisableTraffic = Boolean(this.settings.disableTraffic);
    const nextMap = nextSettings.mapId ?? 'mountain';
    const nextTime = normalizeTimeMinutes(nextSettings.timeMinutes ?? 840);
    const nextWeather = nextSettings.weather ?? 'clear';
    const nextOcclusion = nextSettings.occlusionCulling ?? true;
    const nextRenderDist = nextSettings.renderDistance ?? 350;
    const nextLodMode = nextSettings.lcg3LodMode ?? 'balanced';
    const nextLodDist = nextSettings.lcg3LodDistance ?? 140;
    const nextShadowQuality =
      nextSettings.shadowQuality ?? (nextSettings.shadowsEnabled ? 'medium' : 'off');
    const nextShadowsEnabled =
      nextShadowQuality === 'off' ? false : Boolean(nextSettings.shadowsEnabled ?? true);
    const nextShadowDistance = clampShadowDistance(
      nextSettings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
    );
    const nextCityGraphics = Boolean(
      nextSettings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false
    );
    const nextParticlesQuality =
      nextSettings.particlesQuality ?? DEFAULT_SETTINGS.particlesQuality ?? 'high';
    const nextCloudsEnabled =
      nextSettings.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true;
    const nextAnisotropy =
      nextSettings.anisotropyLevel ?? DEFAULT_SETTINGS.anisotropyLevel ?? 4;
    const nextRenderScale =
      nextSettings.renderScale ?? DEFAULT_SETTINGS.renderScale ?? 1.0;
    const nextBloomEnabled = nextSettings.bloomEnabled ?? DEFAULT_SETTINGS.bloomEnabled ?? true;
    const nextBloomStrength =
      nextSettings.bloomStrength ?? DEFAULT_SETTINGS.bloomStrength ?? 0.35;
    const nextSunraysEnabled =
      nextSettings.sunraysEnabled ?? DEFAULT_SETTINGS.sunraysEnabled ?? true;
    const nextDofEnabled = nextSettings.dofEnabled ?? DEFAULT_SETTINGS.dofEnabled ?? true;
    const nextReflectionsEnabled =
      nextSettings.reflectionsEnabled ?? DEFAULT_SETTINGS.reflectionsEnabled ?? true;
    const nextDisableTraffic = Boolean(nextSettings.disableTraffic ?? DEFAULT_SETTINGS.disableTraffic);
    const nextFpvFov = clampFirstPersonFov(nextSettings.firstPersonFov ?? 82);
    const nextChestFov = clampChestMountFov(
      nextSettings.chestMountFov ?? DEFAULT_SETTINGS.chestMountFov
    );
    const sanitizedPreset = nextSettings.cameraPreset;
    this.settings = {
      ...nextSettings,
      cameraPreset: sanitizedPreset,
      firstPersonFov: nextFpvFov,
      chestMountFov: nextChestFov,
      timeMinutes: nextTime,
      weather: nextWeather,
      occlusionCulling: nextOcclusion,
      renderDistance: nextRenderDist,
      lcg3LodMode: nextLodMode,
      lcg3LodDistance: nextLodDist,
      shadowsEnabled: nextShadowsEnabled,
      shadowQuality: nextShadowQuality,
      shadowDistance: nextShadowDistance,
      cityGraphicsEnabled: nextCityGraphics,
      particlesQuality: nextParticlesQuality,
      cloudsEnabled: nextCloudsEnabled,
      anisotropyLevel: nextAnisotropy,
      renderScale: nextRenderScale,
      bloomEnabled: nextBloomEnabled,
      bloomStrength: nextBloomStrength,
      sunraysEnabled: nextSunraysEnabled,
      dofEnabled: nextDofEnabled,
      reflectionsEnabled: nextReflectionsEnabled,
      disableTraffic: nextDisableTraffic,
    };
    this.audio.setEnabled(nextSettings.soundEnabled);
    this.applyQualityPixelRatio();
    if (prevAnisotropy !== nextAnisotropy) {
      this.applyAnisotropySetting();
    }

    if (prevCityGraphics && !nextCityGraphics) {
      this.cityGraphics?.releaseTransientTargets();
    }

    if (nextMap === 'philippines-race' && this.bikeConfig.category !== 'mtb') {
      this.updateBikeConfig({ ...this.bikeConfig, category: 'mtb' });
    } else if (nextMap === 'drag-sprint' && this.bikeConfig.category !== 'fixie') {
      this.updateBikeConfig({ ...this.bikeConfig, category: 'fixie' });
    }

    if (
      prevQuality !== nextSettings.quality ||
      prevShadowsEnabled !== nextShadowsEnabled ||
      prevShadowQuality !== nextShadowQuality ||
      prevShadowDistance !== nextShadowDistance ||
      prevCityGraphics !== nextCityGraphics
    ) {
      this.applyShadowSettings();
    }

    const postFxChanged =
      prevBloomEnabled !== nextBloomEnabled ||
      prevBloomStrength !== nextBloomStrength ||
      prevSunraysEnabled !== nextSunraysEnabled ||
      prevDofEnabled !== nextDofEnabled ||
      prevReflectionsEnabled !== nextReflectionsEnabled ||
      prevRenderScale !== nextRenderScale ||
      prevAnisotropy !== nextAnisotropy;

    if (this.phase !== 'title' && this.phase !== 'loading') {
      if (prevMap !== nextMap || prevQuality !== nextSettings.quality) {
        if (nextMap === this.builtMapId && nextSettings.quality === this.builtQuality) {
          // Already built
        } else if (nextMap !== 'lcg3' && nextMap !== 'city') {
          const dims = getRoadDims(nextMap);
          this.lateralOffset = THREE.MathUtils.clamp(
            this.lateralOffset,
            -dims.playableHalfWidth,
            dims.playableHalfWidth
          );
          this.rebuildWorld(nextMap, nextSettings.quality);
          this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
          this.renderSceneSafe();
        }
      } else if (
        prevTime !== nextTime ||
        prevWeather !== nextWeather ||
        prevOcclusion !== nextOcclusion ||
        prevRenderDist !== nextRenderDist ||
        prevLodMode !== nextLodMode ||
        prevLodDist !== nextLodDist ||
        prevShadowsEnabled !== nextShadowsEnabled ||
        prevShadowQuality !== nextShadowQuality ||
        prevShadowDistance !== nextShadowDistance ||
        prevCityGraphics !== nextCityGraphics ||
        prevParticlesQuality !== nextParticlesQuality ||
        prevCloudsEnabled !== nextCloudsEnabled ||
        prevDisableTraffic !== nextDisableTraffic ||
        postFxChanged
      ) {
        this.world.setRenderOptions?.({
          occlusionCulling: nextOcclusion,
          renderDistance: nextRenderDist,
          lcg3LodMode: nextLodMode,
          lcg3LodDistance: nextLodDist,
          shadowsEnabled:
            nextMap === 'city' ? this.isCityShadowsEnabled() : nextShadowsEnabled,
          shadowDistance: nextMap === 'city' ? this.getCityShadowHalfExtent() + 12 : undefined,
          cloudsEnabled: nextCloudsEnabled,
          particlesQuality: nextParticlesQuality,
        });
        this.applyTrafficSetting();
        this.applyMapAtmosphere(nextMap);
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        if (this.phase !== 'playing') {
          this.renderSceneSafe();
        }
      }
    } else if (
      prevShadowsEnabled !== nextShadowsEnabled ||
      prevShadowQuality !== nextShadowQuality ||
      prevShadowDistance !== nextShadowDistance ||
      prevCityGraphics !== nextCityGraphics ||
      prevParticlesQuality !== nextParticlesQuality ||
      prevCloudsEnabled !== nextCloudsEnabled ||
      prevQuality !== nextSettings.quality ||
      prevDisableTraffic !== nextDisableTraffic ||
      postFxChanged
    ) {
      this.applyTrafficSetting();
      this.renderSceneSafe();
    }

    if (sanitizedPreset === 'freecam' && prevCam !== 'freecam') {
      this.initFreecamNearBike();
    } else if (sanitizedPreset !== 'freecam' && prevCam === 'freecam') {
      this.freecamFollowTarget = false;
      if (this.montageActive || !this.montageRiderVisible) {
        this.setMontageActive(false);
      }
    }

    this.syncFirstPersonHeadVisibility();
    if (
      this.phase === 'paused' &&
      (prevCam !== sanitizedPreset ||
        prevCamFov !== this.settings.cameraFov ||
        prevFpvFov !== this.settings.firstPersonFov ||
        prevChestFov !== this.settings.chestMountFov ||
        prevCamDist !== this.settings.cameraDistance ||
        prevCamHeight !== this.settings.cameraHeight)
    ) {
      if (sanitizedPreset === 'freecam') {
        this.applyImmediateFreecamTransform();
      } else {
        this.updateGameplayCamera(5, 0);
      }
      this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
      this.renderSceneSafe();
    }
  }

  private applyTrafficSetting(): void {
    const mapId = this.builtMapId ?? this.settings.mapId ?? 'mountain';
    const enabled = !isTrafficDisabledForMap(mapId, this.settings.disableTraffic);
    this.world.setTrafficEnabled?.(enabled);
  }

  public resetFirstPersonLook(): void {
    this.fpvLookYaw = 0;
    this.fpvLookPitch = 0;
    this.chestLookYaw = 0;
    this.chestLookPitch = 0;
    if (
      (this.settings.cameraPreset === 'firstperson' ||
        this.settings.cameraPreset === 'chest') &&
      this.phase !== 'title' &&
      this.phase !== 'loading' &&
      !this.isCustomizing
    ) {
      this.updateGameplayCamera(5, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
      if (this.phase === 'paused' && !this.disposed) {
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        this.renderSceneSafe();
      }
    }
  }

  private syncFirstPersonHeadVisibility(): void {
    const hidePovBody =
      (this.settings.cameraPreset === 'firstperson' ||
        this.settings.cameraPreset === 'chest') &&
      !this.isCustomizing &&
      this.phase !== 'title';
    this.rider.setHeadHidden(hidePovBody);
    this.rider.setTorsoHidden?.(hidePovBody);
  }

  public setOrientationPaused(paused: boolean): void {
    this.orientationPaused = paused;
    if (paused) {
      this.clearInputs();
      this.audio.updateLoop(0, 0, false, false);
    } else {
      this.lastTimeMs = performance.now();
      this.physicsAccumulator = 0;
    }
  }

  public setPhase(phase: GamePhase): void {
    if (phase === 'title') {
      this.activeLoadToken++;
      if (this.replayPlaybackActive) {
        this.exitReplayPlaybackMode();
      }
      this.disarmGameplayClipRecord();
    }
    this.phase = phase;
    if (phase !== 'playing') {
      this.clearInputs();
      this.stopMontagePreview();
      if (this.montageMode === 'recording') {
        this.cancelMontageRecording();
      }
    }
    if (phase === 'title') {
      this.audio.updateLoop(0, 0, false, false);
      this.cityGraphics?.releaseTransientTargets();
      this.unloadHeavyWorldToStandby();
      this.workshop.root.visible = true;
      this.world.root.visible = false;
      this.contactShadow.visible = false;
      this.rider.setHeadHidden(false);
      this.rider.setTorsoHidden?.(false);
      if (Math.abs(this.camera.near - 0.15) > 0.001) {
        this.camera.near = 0.15;
        this.camera.updateProjectionMatrix();
      }
      this.applyWorkshopAtmosphere();
      this.updateShowcasePose(0);
    }
  }

  public setCustomizerRiderVisible(visible: boolean): void {
    this.customizerRiderVisible = visible;
    this.rider.root.visible = !this.isCustomizing || visible;
    if (visible && this.isCustomizing && this.phase === 'title') {
      this.updateShowcasePose(0);
    }
  }

  public setCustomizerSteerPreview(rad: number | null): void {
    this.customizerSteerPreviewRad =
      typeof rad === 'number' && Number.isFinite(rad) ? rad : null;
    if (this.isCustomizing && this.phase === 'title') {
      this.updateShowcasePose(0);
    }
  }

  public setCustomizing(customizing: boolean): void {
    this.stopMontagePreview();
    if (this.montageMode === 'recording') {
      this.cancelMontageRecording();
    }
    this.isCustomizing = customizing;
    if (!customizing) {
      this.customizerRiderVisible = false;
      this.customizerSteerPreviewRad = null;
    }
    this.workshop.root.visible = customizing || this.phase === 'title';
    this.world.root.visible = !customizing && this.phase !== 'title';
    this.contactShadow.visible = !customizing && this.phase !== 'title';
    this.freecamZoom = 1.0;
    this.clearFreecamKeys();

    if (customizing) {
      if (this.montageStandGroup) this.montageStandGroup.visible = false;
      this.rider.root.visible = this.customizerRiderVisible;
      this.rider.setHeadHidden(false);
      if (Math.abs(this.camera.near - 0.15) > 0.001) {
        this.camera.near = 0.15;
        this.camera.updateProjectionMatrix();
      }
      this.customizerCamMode = 'orbit';
      this.freecamFollowTarget = false;
      this.showcaseYaw = 1.24;
      this.showcasePitch = 0.09;
      this.applyWorkshopAtmosphere();
      const standTx = this.getWorkshopBikeTransform();
      this.bike.root.position.set(standTx.x, standTx.y, standTx.z);
      this.bike.root.rotation.set(standTx.rx, 0, 0);
    } else {
      this.customizerCamMode = 'orbit';
      this.freecamFollowTarget = false;
      this.standSpinning = false;
      this.audio.stopHubPreview();
      this.rider.root.visible = true;
      this.syncFirstPersonHeadVisibility();
      this.bike.root.position.set(0, 0, 0);
      this.bike.root.rotation.set(0, 0, 0);
      if (this.bike.studioHandles?.standPivotGroup) {
        this.bike.studioHandles.standPivotGroup.rotation.x = 0;
      }
      this.syncMontageStandVisibility();
      this.applyMapAtmosphere(this.settings.mapId ?? 'mountain');
    }

    if (this.phase === 'title') {
      this.updateShowcasePose(0);
    }
  }

  public previewHubSound(speedKmh: number): void {
    this.audio.previewHub(speedKmh);
  }

  public stopHubSoundPreview(): void {
    this.audio.stopHubPreview();
  }

  public async setCustomHubSoundBlob(id: string, blob: Blob): Promise<void> {
    await this.audio.setCustomHubBlob(id, blob);
  }

  public async openMapAndStart(
    onProgress: (state: { progress01: number; status: string }) => void
  ): Promise<void> {
    const token = ++this.activeLoadToken;
    const mapId: MapId = this.settings.mapId ?? 'mountain';
    const quality = this.settings.quality;
    const profile = getMapLoadingProfile(mapId);

    const bikeSnapshotInitial = getLiveBikeAssetLoadingSnapshot(this.bikeConfig);
    let bikeLoadError: Error | null = null;
    if (!bikeSnapshotInitial.ready) {
      ensureBikeAssetsLoaded(this.bikeConfig).catch((err) => {
        bikeLoadError = err instanceof Error ? err : new Error(String(err));
      });
    }
    const isWarmCache =
      mapId === 'lcg3'
        ? isLcg3AssetCached()
        : mapId === 'city'
        ? isCityAssetCached()
        : this.builtMapId === mapId && this.builtQuality === quality;

    this.audio.unlock();
    this.audio.stopHubPreview();
    this.isCustomizing = false;
    this.customizerRiderVisible = false;
    this.phase = 'loading';
    this.clearInputs();
    this.stopMontagePreview();
    if (this.montageMode === 'recording') {
      this.cancelMontageRecording();
    }
    this.audio.updateLoop(0, 0, false, false);
    this.workshop.root.visible = false;
    this.world.root.visible = false;

    const startMs = performance.now();
    const initial = computeStagedLoadState({
      profile,
      elapsedMs: 0,
      realReady: false,
      realProgress01: 0,
      isWarmCache,
    });
    onProgress({ progress01: initial.progress01, status: initial.status });

    // Yield two animation frames so the full-screen loading overlay paints visibly before world build
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (this.disposed || this.activeLoadToken !== token) return;

    const needsBuild = this.builtMapId !== mapId || this.builtQuality !== quality;
    if (needsBuild) {
      this.rebuildWorld(mapId, quality);
    } else {
      this.world.setRenderOptions?.({
        occlusionCulling: this.settings.occlusionCulling ?? true,
        renderDistance: this.settings.renderDistance ?? 350,
        lcg3LodMode: this.settings.lcg3LodMode ?? 'balanced',
        lcg3LodDistance: this.settings.lcg3LodDistance ?? 140,
        shadowsEnabled:
          mapId === 'city' ? this.isCityShadowsEnabled() : Boolean(this.settings.shadowsEnabled),
        shadowDistance: mapId === 'city' ? this.getCityShadowHalfExtent() + 12 : undefined,
        cloudsEnabled: this.settings.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true,
        particlesQuality:
          this.settings.particlesQuality ?? DEFAULT_SETTINGS.particlesQuality ?? 'high',
      });
      this.applyAnisotropySetting();
      this.applyMapAtmosphere(mapId);
    }

    const mapHdriSpec = this.devMapHdris[mapId];
    let hdriReady = !(mapHdriSpec && mapHdriSpec.enabled && !getCachedDevHdriBundle(this.renderer, mapHdriSpec));
    if (!hdriReady && mapHdriSpec) {
      loadDevHdriBundle(this.renderer, mapHdriSpec)
        .then(() => {
          hdriReady = true;
        })
        .catch(() => {
          hdriReady = true;
        });
    }

    let assetReady = !this.world.waitUntilReady;
    let loadError: Error | null = null;
    if (this.world.waitUntilReady) {
      this.world
        .waitUntilReady()
        .then(() => {
          assetReady = true;
        })
        .catch((err) => {
          loadError = err instanceof Error ? err : new Error(String(err));
        });
    }

    // Drive smooth detail-scaled progress ticks until both real loading & staged time finish
    while (true) {
      if (this.disposed || this.activeLoadToken !== token) return;
      if (loadError) {
        this.builtMapId = null;
        this.builtQuality = null;
        throw loadError;
      }
      if (bikeLoadError) {
        throw bikeLoadError;
      }

      const elapsedMs = performance.now() - startMs;
      const worldProg = this.world.getLoadProgress?.();
      const bikeSnap = getLiveBikeAssetLoadingSnapshot(this.bikeConfig);

      const realReadyNow =
        (worldProg ? worldProg.ready && assetReady : assetReady) &&
        bikeSnap.ready &&
        hdriReady;
      const worldProg01 = worldProg ? worldProg.progress01 : assetReady ? 1 : 0.4;
      const realProg01 = Math.min(worldProg01, bikeSnap.progress01);
      const realStatus = !bikeSnap.ready ? bikeSnap.pendingLabel : worldProg?.status;

      const staged = computeStagedLoadState({
        profile,
        elapsedMs,
        realReady: realReadyNow,
        realProgress01: realProg01,
        realStatus,
        isWarmCache,
      });
      onProgress({ progress01: staged.progress01, status: staged.status });

      if (staged.canEnterWorld) {
        break;
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    if (this.disposed || this.activeLoadToken !== token) return;

    // Final warmup: position bike, render first real world frame cleanly, then reveal gameplay
    onProgress({ progress01: 0.99, status: `Entering ${profile.title}…` });
    this.bike.root.position.set(0, 0, 0);
    this.bike.root.rotation.set(0, 0, 0);
    if (this.bike.studioHandles?.standPivotGroup) {
      this.bike.studioHandles.standPivotGroup.rotation.x = 0;
    }
    this.rider.root.visible = true;
    this.workshop.root.visible = false;
    this.world.root.visible = true;
    this.contactShadow.visible = true;
    this.syncMontageStandVisibility();
    this.applyMapAtmosphere(mapId);

    this.resetRunState(true);
    this.hudEmitAccum = 0;
    this.clearInputs();
    this.positionBikeOnRoad();
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      0,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: false,
        isStationary: true,
        speedMps: this.speedMps,
        crankDelta: 0,
        dt: 0,
      }
    );
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: 0,
      sprintAmount: 0,
      skidAmount: 0,
      brakeAmount: 0,
      aeroAmount: 0,
      ragdollAmount: 0,
      isMtb: this.bikeConfig.category === 'mtb',
      leanAngle: 0,
      bikeRockAngle: 0,
      sprintConfig: this.getActiveSprintConfig(this.bikeConfig.category === 'mtb' ? 'mtb' : 'fixie'),
      characterConfig: this.getActiveCharacterConfig(),
      cameraConfig: this.devCameraConfig,
      dt: 0,
    });
    if (this.settings.cameraPreset === 'freecam') {
      this.initFreecamNearBike();
      this.applyImmediateFreecamTransform();
    } else {
      this.updateGameplayCamera(5, 0);
    }
    this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
    if (!this.isSoftwareGl && (mapId === 'lcg3' || mapId === 'city')) {
      this.lcg3WasReady = true;
    }
    this.renderSceneSafe();

    if (mapId === 'lcg3') {
      // Spread initial distant WebGL texture & VAO uploads over a few animation frames behind the loading screen
      for (let warmStep = 0; warmStep < 8; warmStep++) {
        if (this.disposed || this.activeLoadToken !== token) return;
        if (!this.world.hasPendingStreamingReveals?.()) break;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
        this.renderSceneSafe();
      }
    }

    onProgress({ progress01: 1, status: `Entering ${profile.title}…` });
    this.phase = 'playing';
    this.emitHudTelemetry();
  }

  public startRun(): void {
    const mapId: MapId = this.settings.mapId ?? 'mountain';
    const quality = this.settings.quality;
    if (this.builtMapId !== mapId || this.builtQuality !== quality) {
      this.rebuildWorld(mapId, quality);
    }
    this.audio.unlock();
    this.setCustomizing(false);
    this.resetRunState(true);
    this.phase = 'playing';
    this.workshop.root.visible = false;
    this.world.root.visible = true;
    this.contactShadow.visible = true;
    this.applyMapAtmosphere(mapId);
    this.hudEmitAccum = 0;
    this.clearInputs();
    this.positionBikeOnRoad();
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      0,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: false,
        isStationary: true,
        speedMps: this.speedMps,
        crankDelta: 0,
        dt: 0,
      }
    );
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: 0,
      sprintAmount: 0,
      skidAmount: 0,
      brakeAmount: 0,
      aeroAmount: 0,
      ragdollAmount: 0,
      isMtb: this.bikeConfig.category === 'mtb',
      leanAngle: 0,
      bikeRockAngle: 0,
      sprintConfig: this.getActiveSprintConfig(this.bikeConfig.category === 'mtb' ? 'mtb' : 'fixie'),
      characterConfig: this.getActiveCharacterConfig(),
      cameraConfig: this.devCameraConfig,
      dt: 0,
    });
    if (this.isFreecamActive()) {
      this.initFreecamNearBike();
      this.applyImmediateFreecamTransform();
    } else {
      this.updateGameplayCamera(5, 0);
    }
    this.world.syncCameraOcclusion?.(this.camera, undefined, this.isSoftwareGl);
    this.renderSceneSafe();
    this.emitHudTelemetry();
  }

  private resetRunState(randomizeTerrain: boolean): void {
    this.replayPlaybackActive = false;
    this.replayPlaying = false;
    this.replayTimeSec = 0;
    this.preReplayBackup = null;
    this.disarmGameplayClipRecord();
    this.callbacks.onReplayPlaybackUpdate?.(false, false, 0, 0);
    const mapId: MapId = this.settings.mapId ?? 'mountain';
    if (randomizeTerrain) {
      const seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 104729;
      setTerrainSeed(seed, mapId);
    } else {
      setTerrainSeed(104729, mapId);
    }

    const isSwissAlps = mapId === 'swiss-alps';
    const isFreeRoam = mapId === 'alleycat' || mapId === 'lcg3' || mapId === 'city' || isSwissAlps;
    const isRaceMode = mapId === 'philippines-race';
    const isDragSprint = mapId === 'drag-sprint';
    const isPhilippines = mapId === 'philippines' || isRaceMode;
    if (isRaceMode && this.bikeConfig.category !== 'mtb') {
      this.updateBikeConfig({ ...this.bikeConfig, category: 'mtb' });
    } else if (isDragSprint && this.bikeConfig.category !== 'fixie') {
      this.updateBikeConfig({ ...this.bikeConfig, category: 'fixie' });
    }
    const dims = getRoadDims(mapId);
    this.playerZ = 0;
    this.lateralOffset = isDragSprint
      ? DRAG_PLAYER_LANE_X
      : isFreeRoam
      ? 0.0
      : isRaceMode
      ? 3.8
      : isPhilippines
      ? 5.6
      : dims.downhillLaneCenter - 0.12;
    this.roamX = isSwissAlps
      ? getSwissAlpsRoadCenterX(0) + 2.0
      : mapId === 'city'
      ? CITY_SPAWN_X
      : 0.0;
    this.roamZ = 0;
    this.roamY = isSwissAlps
      ? getSwissAlpsSurfaceY(this.roamX, 0)
      : (mapId === 'lcg3' || mapId === 'city') && this.world.getGroundHeightAt
      ? this.world.getGroundHeightAt(this.roamX, 0, 0)
      : 0.014;
    this.roamGradePercent = 0;
    this.roamDistanceMeters = 0;
    this.speedMps = isFreeRoam || isRaceMode || isDragSprint ? 0 : isPhilippines ? 9.0 : 16.5;
    this.wheelSpinAngle = 0;
    this.frontWheelSpinAngle = 0;
    this.rearWheelSpinAngle = 0;
    this.rearLockBaseAngle = 0;
    this.skidRockPhase = 0;
    this.wasSkidding = false;
    this.crankAngle = 0.35;
    this.steerAngle = 0;
    this.steerVel = 0;
    this.bikeHeading = isSwissAlps ? getSwissAlpsRoadYawAngle(0) : 0;
    this.leanAngle = 0;
    this.bikeRockAngle = 0;
    this.sprintSwayPhase = 0;
    this.fixieSwayPhase = 0;
    this.skidIntensity = 0;
    this.skidTailYaw = 0;
    this.skidTailVel = 0;
    this.frontCounterSteer = 0;
    this.fpvLookYaw = 0;
    this.fpvLookPitch = 0;
    this.chestLookYaw = 0;
    this.chestLookPitch = 0;
    this.skidType = 'none';
    this.lastSteerSign = 0;
    this.timeSinceSteerFlip = 99;
    this.tuckIntensity = 0;
    this.sprintIntensity = 0;
    this.brakeIntensity = 0;
    this.stopAndReverse = createInitialStopAndReverseState();
    const initialSurfaceY = this.getGroundSurfaceYAtCurrentPosition(mapId);
    this.verticalState = createInitialBikeVerticalState(initialSurfaceY);
    this.wheelieState = createInitialWheelieState();
    this.hopKeyWasDown = false;
    this.pendingHopTrigger = false;
    this.lastGroundSurfaceY = initialSurfaceY;
    this.score = 0;
    this.skidPoints = 0;
    this.nearMisses = 0;
    this.comboMultiplier = 1;
    this.comboTimer = 0;
    this.topSpeedKmh =
      isFreeRoam || isRaceMode
        ? 0
        : isPhilippines
        ? convertWorldMpsToDisplayKmh(9.0)
        : convertWorldMpsToDisplayKmh(16.5);
    this.invulnTimer = 0;
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.windIntensity01 = 0;
    this.isWindDucking = false;
    this.staminaState = { stamina: 100, inCooldown: false };
    this.staminaCooldownSec = COOLDOWN_NORMAL_SEC;
    this.staminaRemainingRecoverySec = 0;
    this.isSprintingActive = false;
    this.draftingResult = {
      active: false,
      category: null,
      label: '',
      strength: 0,
      dragReduction: 0,
      towAccel: 0,
    };
    this.phZone = '6-Lane Highway';
    this.critLap = 1;

    // Reset Criterium Race state
    this.raceCountdownSec = isRaceMode ? CRITERIUM_PRE_RACE_COUNTDOWN_SEC : 0;
    this.raceElapsedSec = 0;
    this.raceWindState = createInitialRaceWind();
    this.raceWindSpeedKmh = Math.round(this.raceWindState.currentIntensity * 48);
    this.raceWindLabel = 'LIGHT WIND';
    this.raceWindIntensity01 = this.raceWindState.currentIntensity;
    this.raceWindExposed = false;
    this.raceAeroRequested = false;
    this.raceAeroEligible = false;
    this.raceAeroActive = false;
    this.raceAeroIntensity = 0;
    this.raceStaminaState = { stamina: 100, inCooldown: false, final300mBoosted: false };
    this.raceFinalBoostActive = false;
    this.raceRank = 11;
    this.raceTotalRiders = 11;
    this.raceRemainingMeters = CRITERIUM_RACE_DISTANCE;
    this.playerRagdollTimer = 0;
    this.playerRagdollSeed = 1;
    this.pendingMountainCrashSummary = null;
    this.playerBumpConsistency = 0;
    this.playerClashCooldown = 0;
    this.clashAlertTimer = 0;
    this.breakawayGapMeters = 0;
    this.blockingAlertTimer = 0;

    // Reset Drag Sprint state
    this.dragSyncAccum = 0;
    this.dragRemoteOpponent = null;
    this.dragSprintState = createInitialDragSprintState({
      opponentType: this.pendingDragMatch?.opponentType ?? 'bot',
      opponentName: this.pendingDragMatch?.opponent?.name ?? 'Keirin Rival Bot',
      countdownSec: this.pendingDragMatch?.countdownMs
        ? this.pendingDragMatch.countdownMs / 1000
        : DRAG_SPRINT_COUNTDOWN_SEC,
    });
    this.prevDragStepCrankAngle = this.dragSprintState.playerCrankAngle;
    if (isDragSprint && this.world.seasideDrag) {
      if (this.pendingDragMatch?.opponent) {
        this.world.seasideDrag.setRivalProfile(this.pendingDragMatch.opponent);
      }
      this.world.seasideDrag.updateVisuals({
        elapsedSec: 0,
        dt: 0,
        opponentDistMeters: 0,
        opponentSpeedMps: 0,
        opponentCrankAngle: 0.35,
        opponentSprintAmount: 0,
        holderReleaseProgress: 0,
      });
    }

    this.world.endSkidMark?.();
    this.world.resetWorld(0, this.roamX);
    this.applyTrafficSetting();
    this.world.syncRaceBotsStats?.(this.playerStats);
    this.positionBikeOnRoad();
  }

  private positionBikeOnRoad(): void {
    const mapId = this.settings.mapId ?? 'mountain';
    const isLcg3 = mapId === 'lcg3';
    const isSwissAlps = mapId === 'swiss-alps';
    const isWorldSpaceRoam = isLcg3 || mapId === 'city' || isSwissAlps;
    const isDragSprint = mapId === 'drag-sprint';
    const isFreeRoam = mapId === 'alleycat' || isWorldSpaceRoam;
    const isFlatStraight = isFreeRoam || isDragSprint;
    const isPhilippines = mapId === 'philippines' || mapId === 'philippines-race';
    const axle = this.getActiveAxleGeometry();
    const metrics = this.getMeasuredTireMetrics();

    // Always strip studio stand offsets/pitches during active road positioning so tires rest cleanly on terrain
    this.bike.root.position.set(0, 0, 0);
    this.bike.root.rotation.set(0, 0, 0);
    if (this.bike.studioHandles?.standPivotGroup) {
      this.bike.studioHandles.standPivotGroup.rotation.x = 0;
    }

    const hideRiderForMontage =
      !this.isCustomizing &&
      this.montageActive &&
      !this.montageRiderVisible &&
      this.playerRagdollTimer <= 0;
    // In Montage No-Rider stand mode, anchor sits directly on raw ground surface (`y = 0` = surface)
    // so solveStandMountTransform places outer front tire bottom flush on the ground without double-subtracting custom tire offsets.
    const anchorFrontOffsetY = hideRiderForMontage ? 0 : metrics.frontTireBottomY;
    const anchorRearOffsetY = hideRiderForMontage ? 0 : metrics.rearTireBottomY;

    const airLiftY = this.verticalState.airClearanceM;
    const squishY = this.verticalState.landingCompressionM;
    const verticalOffsetY = airLiftY - squishY;

    if (isWorldSpaceRoam) {
      const fwdX = Math.sin(this.bikeHeading);
      const fwdZ = -Math.cos(this.bikeHeading);
      const sampleSurfaceY = (sx: number, sz: number, refY: number): number => {
        if (isSwissAlps) return getSwissAlpsSurfaceY(sx, sz);
        return this.world.getGroundHeightAt ? this.world.getGroundHeightAt(sx, sz, refY) : refY;
      };
      const midY = this.verticalState.isGrounded
        ? sampleSurfaceY(this.roamX, this.roamZ, this.roamY)
        : this.roamY;
      // metrics.frontAxleZ is negative (-Z forward), metrics.rearAxleZ is positive (+Z rear)
      const frontSampleX = this.roamX + fwdX * (-metrics.frontAxleZ);
      const frontSampleZ = this.roamZ + fwdZ * (-metrics.frontAxleZ);
      const rearSampleX = this.roamX + fwdX * (-metrics.rearAxleZ);
      const rearSampleZ = this.roamZ + fwdZ * (-metrics.rearAxleZ);
      const frontRoadY = sampleSurfaceY(frontSampleX, frontSampleZ, midY);
      const rearRoadY = sampleSurfaceY(rearSampleX, rearSampleZ, midY);
      const frontGroundY = frontRoadY - anchorFrontOffsetY;
      const rearGroundY = rearRoadY - anchorRearOffsetY;
      const span = Math.max(0.4, Math.abs(metrics.rearAxleZ - metrics.frontAxleZ));
      const rawSlopePitch = THREE.MathUtils.clamp(
        Math.atan2(frontGroundY - rearGroundY, span),
        -0.45,
        0.45
      );
      const pitchRad = this.verticalState.isGrounded ? rawSlopePitch : rawSlopePitch * 0.25;
      const denom = metrics.frontAxleZ - metrics.rearAxleZ;
      const tZero = Math.abs(denom) > 1e-5 ? (0 - metrics.rearAxleZ) / denom : 0.5;
      const centerTireOffsetY =
        anchorRearOffsetY + tZero * (anchorFrontOffsetY - anchorRearOffsetY);
      const lineYAtCenter = rearGroundY + tZero * (frontGroundY - rearGroundY);
      const anchorY = Math.max(midY - centerTireOffsetY, lineYAtCenter) + 0.002 + verticalOffsetY;
      if (this.verticalState.isGrounded) {
        this.roamY = midY;
      }
      this.lastRearGroundY = rearRoadY;
      this.bikeAnchor.position.set(this.roamX, anchorY, this.roamZ);
      this.bikeAnchor.rotation.set(pitchRad, -this.bikeHeading, 0, 'YXZ');
    } else {
      const evalElev = isFlatStraight
        ? () => 0.014
        : isPhilippines
        ? getPhilippinesElevationY
        : getRoadElevationY;
      const zSample = isFreeRoam ? this.roamZ : this.playerZ;
      const roadYaw = isFlatStraight
        ? 0
        : isPhilippines
        ? getPhilippinesYawAngle(zSample)
        : getRoadYawAngle(zSample);

      const contact = solveTwoWheelRoadContact({
        playerZ: zSample,
        yawAngle: roadYaw - this.bikeHeading,
        frontAxleZ: metrics.frontAxleZ,
        rearAxleZ: metrics.rearAxleZ,
        frontWheelOffsetY: anchorFrontOffsetY,
        rearWheelOffsetY: anchorRearOffsetY,
        mapId,
        evalContinuousElevationY: evalElev,
        segLengthM: 2.0,
      });

      this.lastRearGroundY = contact.rearGroundY + anchorRearOffsetY;
      const pitchRad = this.verticalState.isGrounded ? contact.pitchRad : contact.pitchRad * 0.25;
      const anchorY = contact.anchorY + verticalOffsetY;

      if (isFreeRoam) {
        this.bikeAnchor.position.set(this.roamX, anchorY, this.roamZ);
        this.bikeAnchor.rotation.set(pitchRad, 0, 0, 'YXZ');
      } else if (isDragSprint) {
        this.bikeAnchor.position.set(this.lateralOffset, contact.anchorY, this.playerZ);
        this.bikeAnchor.rotation.set(contact.pitchRad, 0, 0, 'YXZ');
      } else if (isPhilippines) {
        const roadX = getPhilippinesRoadCenterX(this.playerZ);
        this.bikeAnchor.position.set(roadX + this.lateralOffset, anchorY, this.playerZ);
        this.bikeAnchor.rotation.set(pitchRad, roadYaw, 0, 'YXZ');
      } else {
        const roadX = getRoadCenterX(this.playerZ);
        this.bikeAnchor.position.set(roadX + this.lateralOffset, anchorY, this.playerZ);
        this.bikeAnchor.rotation.set(pitchRad, roadYaw, 0, 'YXZ');
      }
    }

    // Keep contact shadow anchored on the ground surface beneath the bike even when airborne
    if (!isDragSprint) {
      this.contactShadow.position.y = 0.004 - verticalOffsetY;
      const airShadowScale = 1 / (1 + airLiftY * 0.45);
      this.contactShadow.scale.set(airShadowScale, 1, airShadowScale);
      const shadowMat = this.contactShadow.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = 0.52 * Math.max(0.22, 1 - airLiftY * 0.35);
    } else {
      this.contactShadow.position.y = 0.004;
      this.contactShadow.scale.set(1, 1, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.52;
    }

    // During a ragdoll crash penalty, drop bike flat onto its side
    if (this.playerRagdollTimer > 0) {
      this.bike.framePivot.position.set(0, 0, 0);
      this.bike.framePivot.rotation.set(0, 0.25, 1.44, 'YXZ');
      return;
    }

    // When rider is removed in Montage mode, keep front tire flush on the road surface while rear sits on the stand
    if (hideRiderForMontage) {
      const mount = solveStandMountTransform({
        axleY: axle.axleY,
        frontAxleZ: metrics.frontAxleZ,
        rearAxleZ: metrics.rearAxleZ,
        frontTireBottomY: metrics.frontTireBottomY,
        rearTireBottomY: metrics.rearTireBottomY,
        frontTireRadius: metrics.frontTireRadius,
        rearTireRadius: metrics.rearTireRadius,
        surfaceY: 0,
        standLiftM: 0.028,
      });
      const baseYaw = isWorldSpaceRoam ? 0 : -this.bikeHeading;
      const sinYaw = Math.sin(baseYaw);
      const cosYaw = Math.cos(baseYaw);
      this.bike.framePivot.position.set(
        sinYaw * mount.frameOffsetZ,
        mount.frameOffsetY,
        cosYaw * mount.frameOffsetZ
      );
      this.bike.framePivot.rotation.set(mount.pitchRad, baseYaw, 0, 'YXZ');
      if (this.montageStandGroup) {
        // rebuildMontageStand already builds the stand at metrics.rearAxleZ + mount.standOffsetZ along local +Z
        this.montageStandGroup.position.set(
          cosYaw * metrics.rearAxleX,
          0,
          -sinYaw * metrics.rearAxleX
        );
        this.montageStandGroup.rotation.set(0, baseYaw, 0);
      }
      return;
    }

    // During a skid, pivot around the front contact patch so ONLY the rear portion swings out.
    // During a wheelie, pivot around the rear tire contact patch so the rear wheel stays planted.
    const baseYaw = isWorldSpaceRoam ? 0 : -this.bikeHeading;
    const a0 = baseYaw;
    const a1 = baseYaw + this.skidTailYaw;
    const fz = metrics.frontAxleZ;
    const skidX = fz * (Math.sin(a0) - Math.sin(a1));
    const skidZ = fz * (Math.cos(a0) - Math.cos(a1));

    const wp = isDragSprint ? 0 : this.wheelieState.pitchRad;
    const ap = isDragSprint ? 0 : this.verticalState.airPitchRad;
    const totalPitch = wp + ap;
    const totalRoll =
      this.leanAngle + this.bikeRockAngle + this.stopAndReverse.bikeTiltAngle;
    const { offsetY: wheelieOffY, offsetZ: wheelieOffZ } =
      wp > 1e-4
        ? computeWheeliePivotOffset({
            pitchRad: totalPitch,
            rearAxleY: metrics.rearAxleY,
            rearAxleZ: metrics.rearAxleZ,
            rollRad: totalRoll,
          })
        : { offsetY: 0, offsetZ: 0 };

    this.bike.framePivot.position.set(
      skidX + Math.sin(a1) * wheelieOffZ,
      wheelieOffY,
      skidZ + Math.cos(a1) * wheelieOffZ
    );
    this.bike.framePivot.rotation.set(totalPitch, a1, -totalRoll, 'YXZ');
  }

  private getRearTireWorldContact(): { x: number; y: number; z: number } {
    const mapId = this.settings.mapId ?? 'mountain';
    const isWorldSpaceRoam = mapId === 'lcg3' || mapId === 'city' || mapId === 'swiss-alps';
    const isFreeRoam = mapId === 'alleycat' || isWorldSpaceRoam;
    const isPhilippines = mapId === 'philippines' || mapId === 'philippines-race';
    const metrics = this.getMeasuredTireMetrics();
    const anchorX = isFreeRoam
      ? this.roamX
      : (isPhilippines
          ? getPhilippinesRoadCenterX(this.playerZ)
          : getRoadCenterX(this.playerZ)) + this.lateralOffset;
    const anchorZ = isFreeRoam ? this.roamZ : this.playerZ;
    const roadYaw = isWorldSpaceRoam
      ? -this.bikeHeading
      : isFreeRoam
      ? 0
      : isPhilippines
      ? getPhilippinesYawAngle(this.playerZ)
      : getRoadYawAngle(this.playerZ);

    const a0 = isWorldSpaceRoam ? 0 : -this.bikeHeading;
    const a1 = a0 + this.skidTailYaw;
    const fz = metrics.frontAxleZ;
    const rzLocal = metrics.rearAxleZ;
    const localX = fz * (Math.sin(a0) - Math.sin(a1)) + Math.sin(a1) * rzLocal;
    const localZ = fz * (Math.cos(a0) - Math.cos(a1)) + Math.cos(a1) * rzLocal;

    const cosR = Math.cos(roadYaw);
    const sinR = Math.sin(roadYaw);
    return {
      x: anchorX + localX * cosR + localZ * sinR,
      y: this.lastRearGroundY,
      z: anchorZ - localX * sinR + localZ * cosR,
    };
  }

  private updateSkidTrail(dt: number, isSkiddingNow: boolean, scoreRate: number): void {
    if (isSkiddingNow && this.speedMps > 0.35) {
      const styleMult =
        this.skidType === 'fishtail' ? 2.4 : this.skidType === 'whip' ? 1.8 : 1.0;
      const pts = dt * scoreRate * styleMult;
      this.skidPoints += pts;
      this.score += pts * this.comboMultiplier;

      const rearPt = this.getRearTireWorldContact();
      this.world.addSkidMarkPoint?.(rearPt.x, rearPt.y, rearPt.z);

      this.skidParticleAccum += dt;
      const spawnInterval = this.skidType === 'long' ? 0.022 : 0.015;
      if (this.skidParticleAccum >= spawnInterval) {
        this.skidParticleAccum = 0;
        const speedNorm = Math.min(18, Math.max(2, this.speedMps));
        const kickVx = -Math.sin(this.bikeHeading) * speedNorm * 0.45;
        const kickVz = Math.cos(this.bikeHeading) * speedNorm * 0.45;
        this.world.spawnSkidParticle(rearPt.x, rearPt.y, rearPt.z, kickVx, kickVz);
      }
    } else {
      this.world.endSkidMark?.();
    }
  }

  private updateShowcasePose(dt: number): void {
    this.elapsedSec += dt;
    const isMtb = this.bikeConfig.category === 'mtb';
    const barPitchBias = this.getActiveBarPitchBias();

    if (this.isCustomizing) {
      // Studio workshop inspection on the rear-hub stand (with optional rider preview)
      this.bikeAnchor.position.set(0, 0, 0);
      this.bikeAnchor.rotation.set(0, 0, 0, 'YXZ');
      this.bike.framePivot.position.set(0, 0, 0);
      this.bike.framePivot.rotation.set(0, 0, 0, 'YXZ');
      const standTx = this.getWorkshopBikeTransform();
      this.bike.root.position.set(standTx.x, standTx.y, standTx.z);
      this.bike.root.rotation.set(standTx.rx, 0, 0);
      this.steerAngle = this.customizerSteerPreviewRad ?? 0.04;

      if (this.standSpinning || this.customizerRiderVisible) {
        const gear = getGearOption(this.bikeConfig.gearRatioId);
        const ringTeeth = isMtb ? this.bikeConfig.mtbChainringTeeth : gear.chainringTeeth;
        const crankDelta = (this.standSpinning ? 2.6 : 1.1) * dt;
        this.crankAngle += crankDelta;
        if (isMtb) {
          this.applyMtbShiftStep(crankDelta, true);
        }
        const cogTeeth = isMtb
          ? getMtbCogTeeth(this.mtbShiftState.engagedCogIndex)
          : gear.cogTeeth;
        const rearWheelDelta = crankDelta * getGearRatio(ringTeeth, cogTeeth);
        this.rearWheelSpinAngle += rearWheelDelta;
        this.wheelSpinAngle = this.rearWheelSpinAngle;
      }

      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: this.standSpinning || this.customizerRiderVisible,
          isStationary: !this.standSpinning && !this.customizerRiderVisible,
          speedMps: 0,
          crankDelta:
            this.standSpinning || this.customizerRiderVisible
              ? (this.standSpinning ? 2.6 : 1.1) * dt
              : 0,
          dt,
        }
      );

      if (this.customizerRiderVisible) {
        this.rider.updatePose({
          leftPedal: this.bike.leftPedalLocalPos,
          rightPedal: this.bike.rightPedalLocalPos,
          leftGrip: this.bike.leftGripLocalPos,
          rightGrip: this.bike.rightGripLocalPos,
          saddlePos: this.bike.saddleTopLocalPos,
          tuckAmount: 0.2,
          sprintAmount: 0,
          skidAmount: 0,
          brakeAmount: 0,
          isMtb,
          leanAngle: 0,
          bikeRockAngle: 0,
          barPitchBias,
          sprintConfig: this.getActiveSprintConfig(isMtb ? 'mtb' : 'fixie'),
          characterConfig: this.getActiveCharacterConfig(),
        });
      }
    } else {
      // Title Screen: show clean bike + rider warming up in the studio workshop (no map preview)
      this.bikeAnchor.position.set(0, 0, 0);
      this.bikeAnchor.rotation.set(0, 0, 0, 'YXZ');
      this.bike.framePivot.position.set(0, 0, 0);
      this.bike.framePivot.rotation.set(0, 0, 0, 'YXZ');
      const standTx = this.getWorkshopBikeTransform();
      this.bike.root.position.set(standTx.x, standTx.y, standTx.z);
      this.bike.root.rotation.set(standTx.rx, 0, 0);

      const wheelDelta = this.showcaseSpinSpeed * dt;
      this.wheelSpinAngle += wheelDelta;
      this.frontWheelSpinAngle = this.wheelSpinAngle;
      this.rearWheelSpinAngle = this.wheelSpinAngle;
      const gear = getGearOption(this.bikeConfig.gearRatioId);
      const ringTeeth = isMtb ? this.bikeConfig.mtbChainringTeeth : gear.chainringTeeth;
      const cogTeeth = isMtb
        ? getMtbCogTeeth(this.mtbShiftState.engagedCogIndex)
        : gear.cogTeeth;
      const crankDelta = isMtb
        ? computeMtbCrankDelta(wheelDelta, ringTeeth, cogTeeth, true)
        : computeCrankDeltaFromWheel(wheelDelta, ringTeeth, cogTeeth);
      this.crankAngle += crankDelta;
      if (isMtb) {
        this.applyMtbShiftStep(crankDelta, true);
      }

      this.leanAngle = 0;
      this.bikeRockAngle = 0;
      this.skidTailYaw = 0;
      this.steerAngle = 0.04;
      this.skidIntensity = 0;
      this.brakeIntensity = 0;
      this.sprintIntensity = 0;
      this.tuckIntensity = 0.25;

      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: Math.abs(crankDelta) > 0.0005 || this.showcaseSpinSpeed > 0.05,
          isStationary: this.showcaseSpinSpeed <= 0.05 && Math.abs(crankDelta) <= 0.0005,
          speedMps: this.showcaseSpinSpeed * WHEEL_RADIUS,
          crankDelta,
          dt,
        }
      );
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: this.tuckIntensity,
        sprintAmount: 0,
        skidAmount: 0,
        brakeAmount: 0,
        isMtb,
        leanAngle: this.leanAngle,
        bikeRockAngle: 0,
        barPitchBias,
        sprintConfig: this.getActiveSprintConfig(isMtb ? 'mtb' : 'fixie'),
        characterConfig: this.getActiveCharacterConfig(),
      });

      if (!this.isDraggingShowcase) {
        this.showcaseYaw += dt * 0.16;
      }
    }

    if (this.isWorkshopFreecam()) {
      if (this.montageMode !== 'idle') {
        this.applyImmediateFreecamTransform();
        return;
      }

      const lookDir = _freecamLookDir
        .set(
          -Math.sin(this.freecamYaw) * Math.cos(this.freecamPitch),
          Math.sin(this.freecamPitch),
          -Math.cos(this.freecamYaw) * Math.cos(this.freecamPitch)
        )
        .normalize();
      const rightDir = _freecamRightDir
        .set(Math.cos(this.freecamYaw), 0, -Math.sin(this.freecamYaw))
        .normalize();

      const flySpeed = 2.6 * this.getFreecamSpeedMultiplier() * Math.max(dt, 0.016);
      if (this.freecamKeys.fwd) this.freecamPos.addScaledVector(lookDir, flySpeed);
      if (this.freecamKeys.back) this.freecamPos.addScaledVector(lookDir, -flySpeed);
      if (this.freecamKeys.right) this.freecamPos.addScaledVector(rightDir, flySpeed);
      if (this.freecamKeys.left) this.freecamPos.addScaledVector(rightDir, -flySpeed);
      if (this.freecamKeys.up) this.freecamPos.y += flySpeed;
      if (this.freecamKeys.down) this.freecamPos.y -= flySpeed;
      const anchor = this.freecamFollowTarget
        ? this.getFreecamAnchorWorld(_freecamAnchorWorld)
        : _freecamAnchorWorld.set(0, 0, 0);
      const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
      camWorld.x = THREE.MathUtils.clamp(camWorld.x, -5.6, 5.6);
      camWorld.y = THREE.MathUtils.clamp(camWorld.y, 0.22, 4.2);
      camWorld.z = THREE.MathUtils.clamp(camWorld.z, -5.6, 5.6);
      this.freecamPos.copy(camWorld).sub(anchor);

      if (this.freecamKeys.zoomIn) {
        this.nudgeFreecamZoom(1.45 * Math.max(dt, 0.016));
      }
      if (this.freecamKeys.zoomOut) {
        this.nudgeFreecamZoom(-1.45 * Math.max(dt, 0.016));
      }
      const tiltStep = 95 * Math.max(dt, 0.016);
      if (this.freecamKeys.tiltRight) {
        this.freecamTilt += tiltStep;
        if (this.freecamTilt > 360) this.freecamTilt -= 360;
      }
      if (this.freecamKeys.tiltLeft) {
        this.freecamTilt -= tiltStep;
        if (this.freecamTilt < -360) this.freecamTilt += 360;
      }

      this.camera.position.copy(camWorld);
      _camTarget.copy(camWorld).addScaledVector(lookDir, 4.0);
      this.camera.lookAt(_camTarget);
      if (this.freecamTilt !== 0) {
        this.camera.rotateZ(THREE.MathUtils.degToRad(this.freecamTilt));
      }
      const targetWorkshopFov = THREE.MathUtils.clamp(46 / this.freecamZoom, 12, 88);
      this.camera.fov = THREE.MathUtils.damp(
        this.camera.fov,
        targetWorkshopFov,
        10,
        Math.max(dt, 0.016)
      );
      this.camera.updateProjectionMatrix();

      this.sunLight.position.set(2.2, 4.2, 2.8);
      this.sunLight.target.position.set(0, 0.5, 0);
      return;
    }

    const isPortraitMobile = this.camera.aspect < 0.95;
    const isShortLandscape = this.container.clientHeight <= 520 && this.camera.aspect >= 1.15;
    const radius = this.isCustomizing
      ? isPortraitMobile
        ? THREE.MathUtils.clamp(2.15 / Math.max(0.42, this.camera.aspect), 3.4, 4.45)
        : isShortLandscape
        ? 3.05
        : 2.95
      : isPortraitMobile
      ? 4.65
      : 3.95;
    const center = this.bikeAnchor.position;
    const targetY = center.y + (this.isCustomizing ? 0.56 : 0.78);
    // Keep the bike vertically centered now that customizer panels sit on the left/right edges
    const customizerDownShift = this.isCustomizing
      ? isPortraitMobile
        ? 0.06
        : 0.04
      : 0.04;
    // Slight rightward lookAt shifts the bike left to center in the gap between left tabs and wider right parts rail
    const lateralShift = this.isCustomizing
      ? isPortraitMobile
        ? 0.0
        : isShortLandscape
        ? 0.18
        : 0.22
      : !isPortraitMobile
      ? -0.62
      : 0.0;
    const camX = center.x + Math.sin(this.showcaseYaw) * Math.cos(this.showcasePitch) * radius;
    const camY = Math.max(0.32, targetY + Math.sin(this.showcasePitch) * radius + 0.14);
    const camZ = center.z + Math.cos(this.showcaseYaw) * Math.cos(this.showcasePitch) * radius;

    _camDesired.set(camX, camY, camZ);
    if (dt <= 0 || this.camera.position.distanceToSquared(_camDesired) > 64) {
      this.camera.position.copy(_camDesired);
    } else {
      this.camera.position.lerp(
        _camDesired,
        1 - Math.exp(-8 * Math.max(dt, 0.016))
      );
    }
    this.camera.lookAt(
      center.x + lateralShift * Math.cos(this.showcaseYaw),
      targetY - customizerDownShift,
      center.z - lateralShift * Math.sin(this.showcaseYaw)
    );
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 6, Math.max(dt, 0.016));
    this.camera.updateProjectionMatrix();

    this.sunLight.position.set(2.2, 4.2, 2.8);
    this.sunLight.target.position.set(0, 0.5, 0);
    this.sunLight.target.updateMatrixWorld();
  }

  public prepareDragSprintMatch(match: DragMatchFoundPayload | null): void {
    this.pendingDragMatch = match;
    this.dragRemoteOpponent = null;
    this.dragSyncAccum = 0;
    this.dragSprintState = createInitialDragSprintState({
      opponentType: match?.opponentType ?? 'bot',
      opponentName: match?.opponent?.name ?? 'Keirin Rival Bot',
      countdownSec: match?.countdownMs
        ? match.countdownMs / 1000
        : DRAG_SPRINT_COUNTDOWN_SEC,
    });
    this.prevDragStepCrankAngle = this.dragSprintState.playerCrankAngle;
    if (this.world.seasideDrag && match?.opponent) {
      this.world.seasideDrag.setRivalProfile(match.opponent);
    }
  }

  public triggerDragSprintInput(side: DragStrokeSide | 'any' = 'any'): void {
    if (this.phase !== 'playing' || (this.settings.mapId ?? 'mountain') !== 'drag-sprint') {
      return;
    }
    this.audio.unlock();
    const res = triggerDragSprintAction(this.dragSprintState, side, {
      accelScale: this.getActiveFrameAccelScale(),
    });
    this.dragSprintState = res.state;

    if (res.event === 'false-start-restart' || res.event === 'false-start-dq') {
      this.audio.playBump();
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.3);
      this.playerZ = 0;
      this.speedMps = 0;
      this.dragRemoteOpponent = null;
      this.callbacks.onDragFalseStart?.(
        res.state.falseStarts,
        res.event === 'false-start-dq'
      );
      if (res.event === 'false-start-dq') {
        this.finishDragSprintRun();
        return;
      }
    } else if (res.event === 'launch-perfect' || res.event === 'stroke-perfect') {
      this.audio.playShiftClick(true);
    } else if (res.event === 'launch-good' || res.event === 'stroke-good') {
      this.audio.playShiftClick(false);
    } else if (res.event === 'stroke-miss') {
      this.audio.playBump();
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
    }

    this.emitHudTelemetry();
  }

  public applyRemoteDragState(payload: {
    distanceMeters: number;
    speedMps: number;
    crankAngle: number;
    sprintAmount: number;
  }): void {
    this.dragRemoteOpponent = {
      distMeters: Math.max(0, payload.distanceMeters),
      speedMps: Math.max(0, payload.speedMps),
      crankAngle: payload.crankAngle,
      sprintAmount: payload.sprintAmount,
      finishedTimeSec: this.dragRemoteOpponent?.finishedTimeSec ?? null,
    };
  }

  public applyRemoteDragRestart(falseStarts: number, opponentName?: string): void {
    if ((this.settings.mapId ?? 'mountain') !== 'drag-sprint') return;
    const prevFalseStarts = this.dragSprintState.falseStarts;
    const restarted = createInitialDragSprintState({
      opponentType: 'player',
      opponentName: opponentName || this.dragSprintState.opponentName,
      countdownSec: DRAG_SPRINT_COUNTDOWN_SEC,
    });
    restarted.falseStarts = prevFalseStarts;
    restarted.opponentFalseStarts = falseStarts;
    restarted.penaltyBannerText = `${restarted.opponentName} FALSE START (${falseStarts}/${DRAG_SPRINT_MAX_FALSE_STARTS}) — RESTARTED`;
    restarted.penaltyBannerTimer = 2.4;
    this.dragSprintState = restarted;
    this.dragRemoteOpponent = null;
    this.playerZ = 0;
    this.speedMps = 0;
    this.audio.playBump();
    this.emitHudTelemetry();
  }

  public applyRemoteDragDq(opponentName?: string): void {
    if ((this.settings.mapId ?? 'mountain') !== 'drag-sprint') return;
    if (this.dragSprintState.stage === 'finished') return;
    const rivalName = opponentName || this.dragSprintState.opponentName;
    this.dragSprintState = {
      ...this.dragSprintState,
      stage: 'finished',
      winner: 'player',
      winReason: 'opponent-false-start-dq',
      penaltyBannerText: `${rivalName} DISQUALIFIED (3 FALSE STARTS)`,
      penaltyBannerTimer: 4,
    };
    this.finishDragSprintRun();
  }

  public applyRemoteDragFinish(timeSec: number): void {
    if (!this.dragRemoteOpponent) {
      this.dragRemoteOpponent = {
        distMeters: DRAG_SPRINT_DISTANCE_METERS,
        speedMps: this.dragSprintState.opponentSpeedMps,
        crankAngle: this.dragSprintState.opponentCrankAngle,
        sprintAmount: 1,
        finishedTimeSec: timeSec,
      };
    } else {
      this.dragRemoteOpponent.distMeters = DRAG_SPRINT_DISTANCE_METERS;
      this.dragRemoteOpponent.finishedTimeSec = timeSec;
    }
    if (this.dragSprintState.opponentFinishTimeSec === null) {
      this.dragSprintState = {
        ...this.dragSprintState,
        opponentDistMeters: DRAG_SPRINT_DISTANCE_METERS,
        opponentFinishTimeSec: timeSec,
      };
    }
  }

  public applyRemoteDragOpponentLeft(): void {
    if ((this.settings.mapId ?? 'mountain') !== 'drag-sprint') return;
    if (this.phase !== 'playing' || this.dragSprintState.stage === 'finished') return;
    this.dragSprintState = {
      ...this.dragSprintState,
      stage: 'finished',
      winner: 'player',
      winReason: 'opponent-left',
      penaltyBannerText: 'OPPONENT LEFT — YOU WIN',
      penaltyBannerTimer: 4,
    };
    this.finishDragSprintRun();
  }

  private finishDragSprintRun(): void {
    this.phase = 'gameover';
    this.clearInputs();
    this.audio.updateLoop(0, 0, false, false);
    const ds = this.dragSprintState;
    const won = ds.winner === 'player';
    if (won) {
      this.audio.playNearMiss();
    } else {
      this.audio.playBump();
    }
    const baseScore = Math.round(
      ds.playerDistMeters * 5 + ds.perfectCount * 160 + ds.goodCount * 65 + (won ? 850 : 120)
    );
    const finalScore = Math.max(0, baseScore);
    if (finalScore > this.bestScore) this.bestScore = finalScore;
    if (ds.playerFinishTimeSec !== null) {
      this.callbacks.onDragFinish?.(Number(ds.playerFinishTimeSec.toFixed(2)));
    }
    this.emitHudTelemetry();
    this.callbacks.onGameOver({
      distanceMeters: Math.round(ds.playerDistMeters),
      topSpeedKmh: Math.round(this.topSpeedKmh),
      score: finalScore,
      bestScore: this.bestScore,
      nearMisses: ds.perfectCount,
      skidPoints: ds.goodCount,
      reason: 'finish',
      dragWinner: ds.winner ?? 'opponent',
      dragWinReason: ds.winReason ?? 'finish',
      dragPlayerTimeSec: ds.playerFinishTimeSec !== null ? Number(ds.playerFinishTimeSec.toFixed(2)) : null,
      dragOpponentTimeSec: ds.opponentFinishTimeSec !== null ? Number(ds.opponentFinishTimeSec.toFixed(2)) : null,
      dragOpponentName: ds.opponentName,
      dragOpponentType: ds.opponentType,
      dragFalseStarts: ds.falseStarts,
      dragPerfectCount: ds.perfectCount,
      dragGoodCount: ds.goodCount,
      dragMissCount: ds.missCount,
    });
  }

  private stepDragSprintGameplay(dt: number): void {
    const prevStage = this.dragSprintState.stage;
    const prevMissCount = this.dragSprintState.missCount;
    const prevPlayerFinished = this.dragSprintState.playerFinishTimeSec !== null;

    const { state: next } = stepDragSprint(this.dragSprintState, dt, {
      isRemoteOpponent: this.dragSprintState.opponentType === 'player',
      accelScale: this.getActiveFrameAccelScale(),
    });

    // If playing vs real remote player, smoothly blend rival lane position from remote telemetry
    if (next.opponentType === 'player' && this.dragRemoteOpponent) {
      next.opponentDistMeters = THREE.MathUtils.lerp(
        next.opponentDistMeters,
        this.dragRemoteOpponent.distMeters,
        1 - Math.exp(-14 * dt)
      );
      next.opponentSpeedMps = this.dragRemoteOpponent.speedMps;
      next.opponentCrankAngle = this.dragRemoteOpponent.crankAngle;
      next.opponentSprintAmount = this.dragRemoteOpponent.sprintAmount;
      if (this.dragRemoteOpponent.finishedTimeSec !== null && next.opponentFinishTimeSec === null) {
        next.opponentFinishTimeSec = this.dragRemoteOpponent.finishedTimeSec;
        if (next.playerFinishTimeSec !== null) {
          next.winner =
            next.playerFinishTimeSec <= next.opponentFinishTimeSec ? 'player' : 'opponent';
          next.winReason = 'finish';
          next.stage = 'finished';
        }
      }
    }

    this.dragSprintState = next;

    if (prevStage === 'countdown' && next.stage === 'launch') {
      this.audio.playShiftClick(true);
    }
    if (next.missCount > prevMissCount) {
      this.audio.playBump();
    }
    if (!prevPlayerFinished && next.playerFinishTimeSec !== null) {
      this.callbacks.onDragFinish?.(Number(next.playerFinishTimeSec.toFixed(2)));
    }

    const dragGear = getGearOption(this.bikeConfig.gearRatioId);
    const dragCadenceScale = this.getSprintCadenceScale(
      'fixie',
      dragGear.chainringTeeth,
      dragGear.cogTeeth,
      WHEEL_RADIUS
    );
    const rawDragDelta =
      next.stage === 'racing' || next.stage === 'finished'
        ? Math.max(0, next.playerCrankAngle - this.prevDragStepCrankAngle)
        : 0;
    this.prevDragStepCrankAngle = next.playerCrankAngle;
    this.playerZ = -next.playerDistMeters;
    this.lateralOffset = DRAG_PLAYER_LANE_X;
    this.speedMps = next.playerSpeedMps;
    const dragCrankDelta = rawDragDelta * dragCadenceScale;
    if (next.stage === 'countdown' || next.stage === 'launch') {
      this.crankAngle = next.playerCrankAngle;
    } else {
      this.crankAngle += dragCrankDelta;
    }
    const dragSprintCfg = this.getActiveSprintConfig('fixie');
    const dragSwaySpeed = dragSprintCfg.swaySpeed ?? 1.0;
    this.fixieSwayPhase = advanceFixieSwayPhase(
      this.fixieSwayPhase,
      dragCrankDelta,
      dragSwaySpeed,
      dt
    );
    this.sprintIntensity = next.playerSprintAmount;
    this.tuckIntensity = next.stage === 'racing' ? 0.45 : 0;
    this.skidIntensity = 0;
    this.brakeIntensity = 0;
    this.steerAngle = 0;
    this.leanAngle = 0;
    this.bikeRockAngle = computeSprintSwayTarget({
      isMtb: false,
      crankAngle: this.fixieSwayPhase,
      swayPhase: this.fixieSwayPhase,
      sprintIntensity: next.playerSprintAmount,
      swayAggressiveness: dragSprintCfg.swayAggressiveness,
      speedMps: next.playerSpeedMps,
    });
    this.frontWheelSpinAngle = next.playerDistMeters / WHEEL_RADIUS;
    this.rearWheelSpinAngle = this.frontWheelSpinAngle;
    this.wheelSpinAngle = this.rearWheelSpinAngle;
    const speedKmh = convertWorldMpsToDisplayKmh(next.playerSpeedMps);
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;
    this.score = Math.round(next.playerDistMeters * 5 + next.perfectCount * 160 + next.goodCount * 65);

    this.positionBikeOnRoad();
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      0,
      this.elapsedSec,
      undefined,
      undefined,
      {
        isPedaling:
          next.stage !== 'countdown' &&
          (Math.abs(dragCrankDelta) > 0.0005 || next.playerSpeedMps > 0.2),
        isStationary: Math.abs(next.playerSpeedMps) <= 0.2 && next.stage === 'countdown',
        speedMps: next.playerSpeedMps,
        crankDelta: dragCrankDelta,
        dt,
      }
    );
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: this.tuckIntensity,
      sprintAmount: this.sprintIntensity,
      skidAmount: 0,
      brakeAmount: 0,
      windAmount: 0,
      windGustAmount:
        next.stage === 'racing'
          ? THREE.MathUtils.clamp((next.playerSprintAmount - 0.15) / 0.85, 0, 1)
          : 0,
      dt,
      isMtb: false,
      leanAngle: 0,
      bikeRockAngle: this.bikeRockAngle,
      stopAmount: 0,
      stopTiltAngle: 0,
      reverseWalkAmount: 0,
      reversePhase: 0,
      sprintConfig: dragSprintCfg,
      characterConfig: this.getActiveCharacterConfig(),
      cameraConfig: this.devCameraConfig,
    });

    this.world.seasideDrag?.updateVisuals({
      elapsedSec: this.elapsedSec,
      dt,
      opponentDistMeters: next.opponentDistMeters,
      opponentSpeedMps: next.opponentSpeedMps,
      opponentCrankAngle: next.opponentCrankAngle,
      opponentSprintAmount: next.opponentSprintAmount,
      holderReleaseProgress: next.holderReleaseProgress,
    });

    const rpm =
      computeCadenceRpm(
        next.playerSpeedMps,
        dragGear.chainringTeeth,
        dragGear.cogTeeth,
        WHEEL_RADIUS
      ) * dragCadenceScale;
    this.audio.updateLoop(next.playerSpeedMps, rpm, false, next.playerSpeedMps > 0.3, {
      isMtb: false,
      isPedaling: next.stage === 'racing',
      isSprinting: next.playerSprintAmount > 0.45,
    });

    if (next.opponentType === 'player') {
      this.dragSyncAccum += dt;
      if (this.dragSyncAccum >= 0.05) {
        this.dragSyncAccum = 0;
        this.callbacks.onDragStateSync?.({
          distanceMeters: next.playerDistMeters,
          speedMps: next.playerSpeedMps,
          crankAngle: next.playerCrankAngle,
          sprintAmount: next.playerSprintAmount,
        });
      }
    }

    this.updateGameplayCamera(dt, speedKmh);

    if (next.stage === 'finished') {
      this.finishDragSprintRun();
    }
  }

  private triggerPlayerRagdoll(durationSec: number, invulnSec = 2.6): void {
    if (this.playerRagdollTimer > 0) return;
    this.playerRagdollTimer = durationSec;
    this.playerRagdollSeed = (this.playerRagdollSeed % 4) + 1;
    this.invulnTimer = Math.max(this.invulnTimer, invulnSec);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.68);
    this.skidIntensity = 0;
    this.brakeIntensity = 0;
    this.sprintIntensity = 0;
    this.tuckIntensity = 0;
    this.wheelieState = {
      ...createInitialWheelieState(),
      washoutCooldownSec: 0.75,
    };
    this.input.wheelie = false;
    this.audio.playCrash();
  }

  private stepGameplayPhysics(dt: number): void {
    this.elapsedSec += dt;
    const mapId: MapId = this.settings.mapId ?? 'mountain';
    if (mapId === 'drag-sprint') {
      this.stepDragSprintGameplay(dt);
      return;
    }
    const isFreeRoam = mapId === 'alleycat' || mapId === 'lcg3' || mapId === 'city' || mapId === 'swiss-alps';
    const isMtb = this.bikeConfig.category === 'mtb';
    const wheelRadius = this.getActiveWheelRadius();
    const gear = getGearOption(this.bikeConfig.gearRatioId);
    const chainringTeeth = isMtb ? this.bikeConfig.mtbChainringTeeth : gear.chainringTeeth;
    const cogTeeth = isMtb
      ? getMtbCogTeeth(this.mtbShiftState.engagedCogIndex)
      : gear.cogTeeth;
    const gearRatio = chainringTeeth / Math.max(1, cogTeeth);
    const dims = getRoadDims(mapId);
    const barPitchBias = this.getActiveBarPitchBias();

    const aeroBonus = isMtb
      ? ALL_MTB_FRAMESETS.find((f) => f.id === this.bikeConfig.mtbFrameset)?.aeroBonus ?? 1.08
      : FRAMESETS.find((f) => f.id === this.bikeConfig.frameset)?.aeroBonus ?? 1.09;
    const activeCustomWs = resolveActiveCustomWheelset(this.bikeConfig);
    const rollBonus = activeCustomWs
      ? activeCustomWs.rollBonus
      : isMtb
      ? MTB_WHEELSETS.find((w) => w.id === this.bikeConfig.mtbWheelset)?.rollBonus ?? 1.07
      : this.bikeConfig.wheelset === 'dual-disc'
      ? 1.11
      : this.bikeConfig.wheelset === 'trispoke-disc'
      ? 1.09
      : this.bikeConfig.wheelset === 'four-spoke-track'
      ? 1.08
      : this.bikeConfig.wheelset === 'five-spoke-88'
      ? 1.07
      : this.bikeConfig.wheelset === 'deep-carbon-88'
      ? 1.05
      : this.bikeConfig.wheelset === 'six-spoke-mag'
      ? 1.04
      : this.bikeConfig.wheelset === 'machined-42mm'
      ? 1.02
      : 1.0;

    // Steering input & flip detection
    let steerInput = this.input.steerAnalog;
    if (this.input.left) steerInput -= 1;
    if (this.input.right) steerInput += 1;
    steerInput = THREE.MathUtils.clamp(steerInput, -1, 1);

    this.timeSinceSteerFlip += dt;
    const steerSign = steerInput > 0.25 ? 1 : steerInput < -0.25 ? -1 : 0;
    if (steerSign !== 0 && steerSign !== this.lastSteerSign) {
      if (this.lastSteerSign !== 0) {
        this.timeSinceSteerFlip = 0;
      }
      this.lastSteerSign = steerSign;
    }

    const skidHeld = !isMtb && this.input.skid;
    const backpedalHeld = !isMtb && this.input.backpedal;
    const brakeHeld = isMtb && (this.input.skid || this.input.backpedal);
    const brakeOrReverseHeld = skidHeld || backpedalHeld || brakeHeld;
    const sprintRequested = this.input.sprint && !brakeOrReverseHeld;
    const pedalingHeld = (this.input.pedal || this.input.sprint) && !brakeOrReverseHeld;
    const isRaceMode = mapId === 'philippines-race';
    const isPhilippines = mapId === 'philippines';

    let isRagdoll = this.playerRagdollTimer > 0;
    if (!isRaceMode) {
      if (this.invulnTimer > 0) {
        this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      }
      if (isRagdoll) {
        this.playerRagdollTimer = Math.max(0, this.playerRagdollTimer - dt);
        if (this.playerRagdollTimer === 0) {
          isRagdoll = false;
          if (this.pendingMountainCrashSummary) {
            const summary = this.pendingMountainCrashSummary;
            this.pendingMountainCrashSummary = null;
            this.phase = 'gameover';
            this.audio.updateLoop(0, 0, false, false);
            this.callbacks.onGameOver(summary);
            return;
          }
          this.invulnTimer = Math.max(this.invulnTimer, 2.5);
          this.wheelieState = createInitialWheelieState();
          if (mapId === 'mountain') {
            this.speedMps = Math.max(this.speedMps, 10.5);
          }
        }
      }
    }

    const effectiveSteerInput = !isRaceMode && isRagdoll ? 0 : steerInput;
    const effectiveSkidHeld = !isRaceMode && isRagdoll ? false : skidHeld;
    const effectiveBackpedalHeld = !isRaceMode && isRagdoll ? false : backpedalHeld;
    const effectiveBrakeHeld = !isRaceMode && isRagdoll ? false : brakeHeld;
    const effectiveBrakeOrReverseHeld = !isRaceMode && isRagdoll ? false : brakeOrReverseHeld;
    const effectiveSprintRequested = !isRaceMode && isRagdoll ? false : sprintRequested;
    const effectivePedalingHeld = !isRaceMode && isRagdoll ? false : pedalingHeld;

    const speedProfile = computeCalibratedSpeedProfile({
      category: this.bikeConfig.category,
      gearRatioId: this.bikeConfig.gearRatioId,
      cranksetId: this.bikeConfig.crankset,
      mtbCranksetId: this.bikeConfig.mtbCrankset,
      mtbChainringTeeth: this.bikeConfig.mtbChainringTeeth,
      mtbCogIndex: this.mtbShiftState.engagedCogIndex,
      speedSkill: this.playerStats.speed,
    });
    const cadenceScale = this.getSprintCadenceScale(
      this.bikeConfig.category,
      chainringTeeth,
      cogTeeth,
      wheelRadius,
      speedProfile.sprintWorldMps
    );
    const weatherMod = computeWeatherPhysics(
      this.settings.weather ?? 'clear',
      isRaceMode ? this.raceWindIntensity01 : 0
    );
    this.windIntensity01 = weatherMod.effectiveWindIntensity01;
    this.isWindDucking = weatherMod.windDuck01 > 0.05;

    const trafficDisabled = isTrafficDisabledForMap(mapId, this.settings.disableTraffic);

    // Update drafting before stamina so slipstream saves stamina
    if (isPhilippines && !trafficDisabled && this.world.getDraftCandidates) {
      this.draftingResult = computeDraftingEffect(
        this.playerZ,
        this.lateralOffset,
        this.speedMps,
        this.world.getDraftCandidates()
      );
    } else if (!isRaceMode) {
      this.draftingResult.active = false;
      this.draftingResult.category = null;
      this.draftingResult.label = '';
      this.draftingResult.strength = 0;
      this.draftingResult.dragReduction = 0;
      this.draftingResult.towAccel = 0;
    }

    if (!isRaceMode) {
      const staminaStep = stepStamina({
        state: this.staminaState,
        sprintRequested: effectiveSprintRequested,
        pedalRequested: effectivePedalingHeld,
        isMtb,
        cogIndex: this.mtbShiftState.engagedCogIndex,
        draftingReduction: this.draftingResult.dragReduction,
        drainMult: weatherMod.staminaDrainMult,
        recoverMult: weatherMod.staminaRecoverMult,
        infiniteStamina: this.settings.infiniteStamina,
        mapId,
        dt,
      });
      this.staminaState = staminaStep.state;
      this.staminaCooldownSec = staminaStep.cooldownSec;
      this.staminaRemainingRecoverySec = staminaStep.remainingRecoverySec;
      this.isSprintingActive = staminaStep.isSprintingActive && !isRagdoll;
    }
    const sprintingHeld = this.isSprintingActive;

    if (isMtb) {
      this.skidTailYaw = 0;
      this.skidTailVel = 0;
      this.skidType = 'none';
      this.frontCounterSteer = 0;
      this.skidIntensity = 0;
      this.brakeIntensity = THREE.MathUtils.damp(
        this.brakeIntensity,
        effectiveBrakeHeld && ((!isFreeRoam && !isPhilippines) || this.speedMps > 0.25) ? 1 : 0,
        14,
        dt
      );
    } else {
      this.brakeIntensity = 0;
      const skidActiveNow =
        effectiveSkidHeld && ((!isFreeRoam && !isPhilippines) || this.speedMps > 0.35);
      const skidStep = stepSkidPhysics({
        skidActive: skidActiveNow,
        fishtailHeld: false,
        steerInput: effectiveSteerInput,
        skidTailYaw: this.skidTailYaw,
        skidTailVel: this.skidTailVel,
        timeSinceSteerFlip: this.timeSinceSteerFlip,
        dt,
      });
      this.skidTailYaw = skidStep.skidTailYaw;
      this.skidTailVel = skidStep.skidTailVel;
      this.skidType = skidStep.skidType;
      this.frontCounterSteer = skidStep.frontCounterSteer;
      this.skidIntensity = THREE.MathUtils.damp(
        this.skidIntensity,
        skidActiveNow ? 1 : 0,
        12,
        dt
      );
    }

    const skidLean = computeSkidLeanRad({
      skidIntensity: this.skidIntensity,
      skidTailYaw: this.skidTailYaw,
      steerInput: effectiveSteerInput,
      speedMps: this.speedMps,
      crankAngle: this.crankAngle,
      isMtb,
    });

    this.sprintIntensity = stepSprintIntensity(this.sprintIntensity, sprintingHeld, dt);
    const activeAccelScale = this.getActiveFrameAccelScale();
    const activeWeightKg = this.getActiveFrameWeightKg();
    const activeHopHeightM = this.getActiveFrameHopHeightM();
    const activeWheelieAngleDeg = this.getActiveFrameWheelieAngleDeg();
    const activeSprintConfig = this.getActiveSprintConfig(isMtb ? 'mtb' : 'fixie');
    const swaySpeed = activeSprintConfig.swaySpeed ?? 1.0;
    const tuckTarget = effectivePedalingHeld && !sprintingHeld ? 1 : 0;
    this.tuckIntensity = THREE.MathUtils.damp(this.tuckIntensity, tuckTarget, 7, dt);

    const hopPressed =
      !isRagdoll && (this.pendingHopTrigger || (this.input.hop && !this.hopKeyWasDown));
    this.pendingHopTrigger = false;
    this.hopKeyWasDown = this.input.hop;

    if (!isRaceMode) {
      this.wheelieState = stepWheeliePhysics({
        state: this.wheelieState,
        wheelieHeld: this.input.wheelie,
        steerInput: effectiveSteerInput,
        speedMps: this.speedMps,
        skidHeld: effectiveBrakeOrReverseHeld,
        isRagdoll,
        targetAngleDeg: activeWheelieAngleDeg,
        dt,
      });
      if (this.wheelieState.washedOut && !isRagdoll) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
        this.speedMps = Math.max(1.2, this.speedMps * 0.75);
        isRagdoll = true;
      }
    }

    const prevGroundSurfaceY = this.lastGroundSurfaceY;
    let ds = 0;

    if (mapId === 'lcg3' || mapId === 'city') {
      const collisionIndex = this.world.getCollisionIndex?.() ?? null;
      const preLcgSpeed = Math.abs(this.speedMps);
      const lcgFootprint = this.getPlayerOrientedFootprint(this.roamX, this.roamZ);
      const lcgStep = stepLcg3FreeRoamPhysics(
        {
          x: this.roamX,
          z: this.roamZ,
          groundY: this.roamY,
          heading: this.bikeHeading,
          speedMps: this.speedMps,
          steerInput: effectiveSteerInput,
          steerAngle: this.steerAngle,
          steerVel: this.steerVel,
          pedalHeld: effectivePedalingHeld,
          sprintHeld: sprintingHeld,
          sprintBlend: this.sprintIntensity,
          accelScale: activeAccelScale,
          skidHeld: effectiveSkidHeld || effectiveBrakeHeld,
          backpedalHeld: effectiveBackpedalHeld,
          aeroBonus,
          rollBonus,
          coastTargetWorldMps: speedProfile.coastWorldMps,
          sprintTargetWorldMps: speedProfile.sprintWorldMps,
          skidGripMult: weatherMod.skidGripMult,
          brakeForceMult: weatherMod.brakeForceMult,
          windDragAdd: weatherMod.windDragAdd,
          maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
          bikeBottomY: this.verticalState.bikeWorldY,
          isAirborne: !this.verticalState.isGrounded,
          orientedFootprint: {
            halfLengthFront: lcgFootprint.halfLengthFront,
            halfLengthRear: lcgFootprint.halfLengthRear,
            halfWidth: lcgFootprint.halfWidth,
            leanAngle: this.leanAngle,
          },
          wheelieIntensity: this.wheelieState.easedIntensity,
          wheelieBalanceDrift: this.wheelieState.balanceDrift,
          dt,
        },
        collisionIndex
      );
      this.roamX = lcgStep.x;
      this.roamY = lcgStep.groundY;
      this.roamZ = lcgStep.z;
      this.roamGradePercent = lcgStep.gradePercent;
      this.playerZ = lcgStep.z;
      this.bikeHeading = lcgStep.heading;
      this.speedMps = isRagdoll
        ? THREE.MathUtils.damp(lcgStep.speedMps, 0, 3.8, dt)
        : lcgStep.speedMps;
      this.steerAngle = lcgStep.steerAngle;
      this.steerVel = lcgStep.steerVel;
      this.leanAngle = THREE.MathUtils.damp(
        this.leanAngle,
        isRagdoll || this.speedMps < 0 ? 0 : lcgStep.leanAngle + skidLean,
        7.5,
        dt
      );
      ds = lcgStep.ds;
      this.roamDistanceMeters += Math.max(0, ds);

      const newSurfaceY = this.roamY;
      this.verticalState = stepBikeVerticalPhysics({
        state: this.verticalState,
        prevGroundSurfaceY,
        newGroundSurfaceY: newSurfaceY,
        speedMps: this.speedMps,
        hopTriggered: hopPressed,
        hopHeightM: activeHopHeightM,
        weightKg: activeWeightKg,
        isRagdoll,
        dt,
      });
      this.lastGroundSurfaceY = newSurfaceY;
      if (this.verticalState.justLanded && this.verticalState.landingImpactVy > 3.2) {
        this.cameraTrauma = Math.min(
          1,
          this.cameraTrauma + Math.min(0.32, (this.verticalState.landingImpactVy - 3.2) * 0.04)
        );
      }

      if (this.curbBumpCooldownSec > 0) {
        this.curbBumpCooldownSec = Math.max(0, this.curbBumpCooldownSec - dt);
      }
      if ((lcgStep.bumpedWall || lcgStep.bumpedCurb) && this.curbBumpCooldownSec <= 0) {
        const hitStrength = lcgStep.bumpedCurb
          ? Math.min(0.11, 0.04 + Math.max(0, lcgStep.curbImpactSpeedMps) * 0.01)
          : 0.06;
        if (hitStrength >= 0.045) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + hitStrength);
        }
        if (!isRagdoll && lcgStep.bumpedCurb && lcgStep.curbImpactSpeedMps >= 1.2 && lcgStep.curbImpactSpeedMps < FAST_CRASH_RAGDOLL_SPEED_MPS) {
          this.audio.playBump();
        }
        this.curbBumpCooldownSec = 0.65;
      }
      const lcgWallCrashImpact = lcgStep.bumpedCurb
        ? lcgStep.curbImpactSpeedMps
        : lcgStep.bumpedWall && preLcgSpeed - Math.abs(lcgStep.speedMps) >= 3.0
        ? preLcgSpeed
        : 0;
      const lcgLandingVy = this.verticalState.justLanded ? this.verticalState.landingImpactVy : 0;
      if (
        !isRagdoll &&
        this.invulnTimer <= 0 &&
        evaluateWipeoutRagdollTrigger({
          crashImpactSpeedMps: lcgWallCrashImpact,
          landingImpactVy: lcgLandingVy,
        }).trigger
      ) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
        isRagdoll = true;
      }

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboMultiplier = 1;
      }

      const speedKmh = convertWorldMpsToDisplayKmh(Math.abs(this.speedMps));
      if (!isRagdoll && this.speedMps > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: this.speedMps,
        pedalingHeld: effectivePedalingHeld,
        brakeOrBackpedalHeld: effectiveBrakeOrReverseHeld,
        isRagdoll,
        isCustomizing: this.isCustomizing,
        canPushReverse: true,
        dt,
      });

      const isSkiddingNow =
        !isRagdoll && !isMtb && effectiveSkidHeld && this.speedMps > 0.35 && this.verticalState.isGrounded;
      const wheelStep = stepSkidWheelAngles({
        frontSpinAngle: this.frontWheelSpinAngle,
        rearSpinAngle: this.rearWheelSpinAngle,
        rearLockBaseAngle: this.rearLockBaseAngle,
        skidRockPhase: this.skidRockPhase,
        ds,
        wheelRadius,
        isSkidding: isSkiddingNow,
        wasSkidding: this.wasSkidding,
        dt,
      });
      this.frontWheelSpinAngle = wheelStep.frontSpinAngle;
      this.rearWheelSpinAngle = wheelStep.rearSpinAngle;
      this.rearLockBaseAngle = wheelStep.rearLockBaseAngle;
      this.skidRockPhase = wheelStep.skidRockPhase;
      this.wasSkidding = isSkiddingNow;
      this.wheelSpinAngle = this.rearWheelSpinAngle;
      const crankDelta =
        (isMtb
          ? computeMtbCrankDelta(wheelStep.rearDelta, chainringTeeth, cogTeeth, effectivePedalingHeld)
          : computeCrankDeltaFromWheel(wheelStep.rearDelta, chainringTeeth, cogTeeth)) *
        cadenceScale;
      this.crankAngle += crankDelta;
      if (isMtb) {
        this.applyMtbShiftStep(crankDelta, effectivePedalingHeld && this.speedMps > 0.35);
      }

      const currentRpm =
        computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius) * cadenceScale;
      this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * swaySpeed;
      this.fixieSwayPhase = advanceFixieSwayPhase(this.fixieSwayPhase, crankDelta, swaySpeed, dt);
      const targetSprintRock = isRagdoll
        ? 0
        : computeSprintSwayTarget({
            isMtb,
            crankAngle: isMtb ? this.crankAngle : this.fixieSwayPhase,
            swayPhase: this.sprintSwayPhase,
            sprintIntensity: this.sprintIntensity,
            swayAggressiveness: activeSprintConfig.swayAggressiveness,
            speedMps: this.speedMps,
          });
      this.bikeRockAngle = THREE.MathUtils.damp(
        this.bikeRockAngle,
        targetSprintRock,
        getSprintSwayDampRate(isMtb, swaySpeed),
        dt
      );

      if (!isRagdoll) {
        this.score += Math.max(0, ds) * (0.8 + speedKmh * 0.04) * this.comboMultiplier;
      }

      const camFocus = this.isFreecamActive() ? this.getFreecamWorldPos(_freecamWorldPos) : null;
      const focusX = camFocus ? camFocus.x : this.roamX;
      const focusZ = camFocus ? camFocus.z : this.roamZ;
      this.world.updateAroundPlayer(this.roamZ, dt, true, focusX, focusZ);
      this.updateRemotePlayers(dt);
      this.positionBikeOnRoad();
      this.updateSkidTrail(dt, isSkiddingNow, 95);
      this.world.updateParticles(dt);
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle + this.frontCounterSteer,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: effectivePedalingHeld || (!isMtb && Math.abs(crankDelta) > 0.0005),
          isStationary: Math.abs(this.speedMps) <= 0.2 && !effectivePedalingHeld,
          speedMps: this.speedMps,
          crankDelta,
          dt,
        }
      );
      const sprintWindGust =
        this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
      const hopPoseAmount = this.verticalState.isGrounded
        ? 0
        : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: this.tuckIntensity,
        sprintAmount: this.sprintIntensity,
        skidAmount: isMtb ? 0 : this.skidIntensity,
        brakeAmount: isMtb ? this.brakeIntensity : 0,
        windAmount: weatherMod.windDuck01,
        windGustAmount: sprintWindGust,
        hopAmount: hopPoseAmount,
        wheelieAmount: this.wheelieState.easedIntensity,
        dt,
        ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
        ragdollSeed: this.playerRagdollSeed,
        barPitchBias,
        isMtb,
        leanAngle: this.leanAngle,
        bikeRockAngle: this.bikeRockAngle,
        stopAmount: this.stopAndReverse.stopAmount,
        stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
        reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
        reversePhase: this.stopAndReverse.reversePhase,
        sprintConfig: activeSprintConfig,
        characterConfig: this.getActiveCharacterConfig(),
      });

      const effectiveRpm = isRagdoll || isSkiddingNow || (isMtb && !effectivePedalingHeld) ? 0 : currentRpm;
      this.audio.updateLoop(isRagdoll ? 0 : Math.abs(this.speedMps), effectiveRpm, isSkiddingNow, true, {
        isMtb,
        isPedaling: effectivePedalingHeld,
        isBraking: (effectiveBrakeHeld || effectiveBackpedalHeld) && this.speedMps > 0.25,
      });

      this.updateGameplayCamera(dt, speedKmh);
      return;
    }

    if (mapId === 'swiss-alps') {
      const preSwissSpeed = Math.abs(this.speedMps);
      const swissStep = stepSwissAlpsFreeRoamPhysics({
        x: this.roamX,
        z: this.roamZ,
        heading: this.bikeHeading,
        speedMps: this.speedMps,
        steerInput: effectiveSteerInput,
        steerAngle: this.steerAngle,
        steerVel: this.steerVel,
        pedalHeld: effectivePedalingHeld,
        sprintHeld: sprintingHeld,
        sprintBlend: this.sprintIntensity,
        accelScale: activeAccelScale,
        skidHeld: effectiveSkidHeld || effectiveBrakeHeld,
        backpedalHeld: effectiveBackpedalHeld,
        aeroBonus,
        rollBonus,
        coastTargetWorldMps: speedProfile.coastWorldMps,
        sprintTargetWorldMps: speedProfile.sprintWorldMps,
        skidGripMult: weatherMod.skidGripMult,
        brakeForceMult: weatherMod.brakeForceMult,
        windDragAdd: weatherMod.windDragAdd,
        maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
        wheelieIntensity: this.wheelieState.easedIntensity,
        wheelieBalanceDrift: this.wheelieState.balanceDrift,
        dt,
      });
      this.roamX = swissStep.x;
      this.roamY = swissStep.groundY;
      this.roamZ = swissStep.z;
      this.roamGradePercent = swissStep.gradePercent;
      this.playerZ = swissStep.z;
      this.bikeHeading = swissStep.heading;
      this.speedMps = isRagdoll
        ? THREE.MathUtils.damp(swissStep.speedMps, 0, 3.8, dt)
        : swissStep.speedMps;
      this.steerAngle = swissStep.steerAngle;
      this.steerVel = swissStep.steerVel;
      this.leanAngle = THREE.MathUtils.damp(
        this.leanAngle,
        isRagdoll || this.speedMps < 0 ? 0 : swissStep.leanAngle + skidLean,
        7.5,
        dt
      );
      ds = swissStep.ds;
      this.roamDistanceMeters += Math.max(0, ds);

      const newSurfaceY = this.roamY;
      this.verticalState = stepBikeVerticalPhysics({
        state: this.verticalState,
        prevGroundSurfaceY,
        newGroundSurfaceY: newSurfaceY,
        speedMps: this.speedMps,
        hopTriggered: hopPressed,
        hopHeightM: activeHopHeightM,
        weightKg: activeWeightKg,
        isRagdoll,
        dt,
      });
      this.lastGroundSurfaceY = newSurfaceY;
      if (this.verticalState.justLanded && this.verticalState.landingImpactVy > 3.2) {
        this.cameraTrauma = Math.min(
          1,
          this.cameraTrauma + Math.min(0.32, (this.verticalState.landingImpactVy - 3.2) * 0.04)
        );
      }
      if (swissStep.bumpedWall) {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
      }
      const swissWallCrashImpact =
        swissStep.bumpedWall && preSwissSpeed - Math.abs(swissStep.speedMps) >= 3.0
          ? preSwissSpeed
          : 0;
      const swissLandingVy = this.verticalState.justLanded ? this.verticalState.landingImpactVy : 0;
      if (
        !isRagdoll &&
        this.invulnTimer <= 0 &&
        evaluateWipeoutRagdollTrigger({
          crashImpactSpeedMps: swissWallCrashImpact,
          landingImpactVy: swissLandingVy,
        }).trigger
      ) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
        isRagdoll = true;
      }

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboMultiplier = 1;
      }

      const speedKmh = convertWorldMpsToDisplayKmh(Math.abs(this.speedMps));
      if (!isRagdoll && this.speedMps > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

      const playerSwissBox = this.getPlayerOrientedFootprint(this.roamX, this.roamZ);

      if (!trafficDisabled) {
        for (const car of this.world.cars) {
          if (!car.group.visible) continue;
          const carWorldX = getSwissAlpsRoadCenterX(car.z) + car.laneOffsetX;
          const carBox = {
            centerX: carWorldX,
            z: car.z,
            halfWidth: car.halfWidth * 0.9,
            halfLength: car.halfLength * 0.92,
          };
          const carClearanceH = car.halfLength > 2.6 ? 2.15 : 1.38;
          if (
            !isRagdoll &&
            this.invulnTimer <= 0 &&
            this.verticalState.airClearanceM < carClearanceH &&
            checkOrientedBikeTrafficCollision(playerSwissBox, carBox)
          ) {
            const impactSpeed = Math.abs(this.speedMps);
            const pushDir = this.roamX >= carWorldX ? 1 : -1;
            this.roamX = carWorldX + pushDir * (car.halfWidth + 0.65);
            this.speedMps = Math.max(0, this.speedMps * 0.45);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.48);
            if (evaluateWipeoutRagdollTrigger({ crashImpactSpeedMps: impactSpeed }).trigger) {
              this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
              isRagdoll = true;
            } else {
              this.invulnTimer = Math.max(this.invulnTimer, 0.9);
              this.audio.playBump();
            }
          } else if (
            !isRagdoll &&
            !car.nearMissed &&
            checkOrientedBikeNearMiss(playerSwissBox, carBox, 1.15)
          ) {
            car.nearMissed = true;
            this.nearMisses += 1;
            this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
            this.comboTimer = 4.0;
            this.score += 140 * this.comboMultiplier;
            this.audio.playNearMiss();
          }
        }
      }

      if (!trafficDisabled && this.world.npcCyclists) {
        for (const npc of this.world.npcCyclists) {
          if (!npc.built.group.visible) continue;
          const npcWorldX = getSwissAlpsRoadCenterX(npc.z) + npc.laneOffsetX;
          const npcBox = {
            centerX: npcWorldX,
            z: npc.z,
            halfWidth: 0.3,
            halfLength: 0.82,
          };
          if (
            !isRagdoll &&
            npc.bumpCooldown <= 0 &&
            this.verticalState.airClearanceM < 1.25 &&
            checkOrientedBikeTrafficCollision(playerSwissBox, npcBox)
          ) {
            npc.bumpCooldown = 0.7;
            const impactSpeed = Math.abs(this.speedMps);
            const pushDir = this.roamX >= npcWorldX ? 1 : -1;
            this.roamX += pushDir * 0.52;
            this.speedMps = Math.max(0, this.speedMps * 0.88);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
            if (
              this.invulnTimer <= 0 &&
              evaluateWipeoutRagdollTrigger({
                crashImpactSpeedMps: impactSpeed,
                thresholdMps: FAST_CRASH_RAGDOLL_SPEED_MPS + 3.5,
              }).trigger
            ) {
              this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
              isRagdoll = true;
            } else {
              this.audio.playBump();
            }
          }
        }
      }

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: this.speedMps,
        pedalingHeld: effectivePedalingHeld,
        brakeOrBackpedalHeld: effectiveBrakeOrReverseHeld,
        isRagdoll,
        isCustomizing: this.isCustomizing,
        canPushReverse: true,
        dt,
      });

      const isSkiddingNow =
        !isRagdoll && !isMtb && effectiveSkidHeld && this.speedMps > 0.35 && this.verticalState.isGrounded;
      const wheelStep = stepSkidWheelAngles({
        frontSpinAngle: this.frontWheelSpinAngle,
        rearSpinAngle: this.rearWheelSpinAngle,
        rearLockBaseAngle: this.rearLockBaseAngle,
        skidRockPhase: this.skidRockPhase,
        ds,
        wheelRadius,
        isSkidding: isSkiddingNow,
        wasSkidding: this.wasSkidding,
        dt,
      });
      this.frontWheelSpinAngle = wheelStep.frontSpinAngle;
      this.rearWheelSpinAngle = wheelStep.rearSpinAngle;
      this.rearLockBaseAngle = wheelStep.rearLockBaseAngle;
      this.skidRockPhase = wheelStep.skidRockPhase;
      this.wasSkidding = isSkiddingNow;
      this.wheelSpinAngle = this.rearWheelSpinAngle;
      const crankDelta =
        (isMtb
          ? computeMtbCrankDelta(wheelStep.rearDelta, chainringTeeth, cogTeeth, effectivePedalingHeld)
          : computeCrankDeltaFromWheel(wheelStep.rearDelta, chainringTeeth, cogTeeth)) *
        cadenceScale;
      this.crankAngle += crankDelta;
      if (isMtb) {
        this.applyMtbShiftStep(crankDelta, effectivePedalingHeld && this.speedMps > 0.35);
      }

      const currentRpm =
        computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius) * cadenceScale;
      this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * swaySpeed;
      this.fixieSwayPhase = advanceFixieSwayPhase(this.fixieSwayPhase, crankDelta, swaySpeed, dt);
      const targetSprintRock = isRagdoll
        ? 0
        : computeSprintSwayTarget({
            isMtb,
            crankAngle: isMtb ? this.crankAngle : this.fixieSwayPhase,
            swayPhase: this.sprintSwayPhase,
            sprintIntensity: this.sprintIntensity,
            swayAggressiveness: activeSprintConfig.swayAggressiveness,
            speedMps: this.speedMps,
          });
      this.bikeRockAngle = THREE.MathUtils.damp(
        this.bikeRockAngle,
        targetSprintRock,
        getSprintSwayDampRate(isMtb, swaySpeed),
        dt
      );

      if (!isRagdoll) {
        this.score += Math.max(0, ds) * (0.9 + speedKmh * 0.04) * this.comboMultiplier;
      }

      const camFocus = this.isFreecamActive() ? this.getFreecamWorldPos(_freecamWorldPos) : null;
      const focusX = camFocus ? camFocus.x : this.roamX;
      const focusZ = camFocus ? camFocus.z : this.roamZ;
      this.world.updateAroundPlayer(this.roamZ, dt, true, focusX, focusZ);
      this.positionBikeOnRoad();
      this.updateSkidTrail(dt, isSkiddingNow, 95);
      this.world.updateParticles(dt);
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle + this.frontCounterSteer,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: effectivePedalingHeld || (!isMtb && Math.abs(crankDelta) > 0.0005),
          isStationary: Math.abs(this.speedMps) <= 0.2 && !effectivePedalingHeld,
          speedMps: this.speedMps,
          crankDelta,
          dt,
        }
      );
      const swissWindGust =
        this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
      const hopPoseAmount = this.verticalState.isGrounded
        ? 0
        : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: this.tuckIntensity,
        sprintAmount: this.sprintIntensity,
        skidAmount: isMtb ? 0 : this.skidIntensity,
        brakeAmount: isMtb ? this.brakeIntensity : 0,
        windAmount: weatherMod.windDuck01,
        windGustAmount: swissWindGust,
        hopAmount: hopPoseAmount,
        wheelieAmount: this.wheelieState.easedIntensity,
        dt,
        ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
        ragdollSeed: this.playerRagdollSeed,
        barPitchBias,
        isMtb,
        leanAngle: this.leanAngle,
        bikeRockAngle: this.bikeRockAngle,
        stopAmount: this.stopAndReverse.stopAmount,
        stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
        reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
        reversePhase: this.stopAndReverse.reversePhase,
        sprintConfig: activeSprintConfig,
        characterConfig: this.getActiveCharacterConfig(),
      });

      const effectiveRpm = isRagdoll || isSkiddingNow || (isMtb && !effectivePedalingHeld) ? 0 : currentRpm;
      this.audio.updateLoop(isRagdoll ? 0 : Math.abs(this.speedMps), effectiveRpm, isSkiddingNow, true, {
        isMtb,
        isPedaling: effectivePedalingHeld,
        isBraking: (effectiveBrakeHeld || effectiveBackpedalHeld) && this.speedMps > 0.25,
      });

      this.updateGameplayCamera(dt, speedKmh);
      return;
    }

    if (isFreeRoam) {
      // Manila Alleycat 360-degree Urban Free Roam (flat y=0, lane-splitting through packed slow traffic)
      const preFreeSpeed = Math.abs(this.speedMps);
      const preFreeHeading = this.bikeHeading;
      const alleycatFootprint = this.getPlayerOrientedFootprint(this.roamX, this.roamZ);
      const freeStep = stepAlleycatPhysics({
        x: this.roamX,
        z: this.roamZ,
        heading: this.bikeHeading,
        speedMps: this.speedMps,
        steerInput: effectiveSteerInput,
        steerAngle: this.steerAngle,
        steerVel: this.steerVel,
        pedalHeld: effectivePedalingHeld,
        sprintHeld: sprintingHeld,
        sprintBlend: this.sprintIntensity,
        accelScale: activeAccelScale,
        skidHeld: effectiveSkidHeld || effectiveBrakeHeld,
        backpedalHeld: effectiveBackpedalHeld,
        aeroBonus,
        rollBonus,
        coastTargetWorldMps: speedProfile.coastWorldMps,
        sprintTargetWorldMps: speedProfile.sprintWorldMps,
        skidGripMult: weatherMod.skidGripMult,
        brakeForceMult: weatherMod.brakeForceMult,
        windDragAdd: weatherMod.windDragAdd,
        maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
        wheelieIntensity: this.wheelieState.easedIntensity,
        wheelieBalanceDrift: this.wheelieState.balanceDrift,
        bikeHalfWidth: alleycatFootprint.halfWidth,
        bikeHalfLengthFront: alleycatFootprint.halfLengthFront,
        dt,
      });
      this.roamX = freeStep.x;
      this.roamZ = freeStep.z;
      this.playerZ = freeStep.z;
      this.bikeHeading = freeStep.heading;
      this.speedMps = isRagdoll
        ? THREE.MathUtils.damp(freeStep.speedMps, 0, 3.8, dt)
        : freeStep.speedMps;
      this.steerAngle = freeStep.steerAngle;
      this.steerVel = freeStep.steerVel;
      this.leanAngle = THREE.MathUtils.damp(
        this.leanAngle,
        isRagdoll || this.speedMps < 0 ? 0 : freeStep.leanAngle + skidLean,
        7.5,
        dt
      );
      ds = this.speedMps * dt;
      this.roamDistanceMeters += Math.max(0, ds);

      const newSurfaceY = 0.014;
      this.verticalState = stepBikeVerticalPhysics({
        state: this.verticalState,
        prevGroundSurfaceY,
        newGroundSurfaceY: newSurfaceY,
        speedMps: this.speedMps,
        hopTriggered: hopPressed,
        hopHeightM: activeHopHeightM,
        weightKg: activeWeightKg,
        isRagdoll,
        dt,
      });
      this.lastGroundSurfaceY = newSurfaceY;
      if (this.verticalState.justLanded && this.verticalState.landingImpactVy > 3.2) {
        this.cameraTrauma = Math.min(
          1,
          this.cameraTrauma + Math.min(0.32, (this.verticalState.landingImpactVy - 3.2) * 0.04)
        );
      }

      if (freeStep.bumpedWall) {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
        if (
          !isRagdoll &&
          this.invulnTimer <= 0 &&
          preFreeSpeed >= FAST_CRASH_RAGDOLL_SPEED_MPS &&
          Math.abs(Math.sin(preFreeHeading)) >= 0.28
        ) {
          this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
          isRagdoll = true;
        } else if (!isRagdoll) {
          this.audio.playBump();
        }
      }
      if (
        !isRagdoll &&
        this.invulnTimer <= 0 &&
        this.verticalState.justLanded &&
        evaluateWipeoutRagdollTrigger({ landingImpactVy: this.verticalState.landingImpactVy }).trigger
      ) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
        isRagdoll = true;
      }

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboMultiplier = 1;
      }

      // Soft bump + fast-crash ragdoll + near-miss detection against Manila gridlock vehicles (hop clears over roof!)
      if (!trafficDisabled && this.world.alleycatVehicles) {
        const playerBox = this.getPlayerOrientedFootprint(this.roamX, this.roamZ);
        for (const v of this.world.alleycatVehicles) {
          const box = {
            centerX: v.x,
            z: v.z,
            halfWidth: v.built.halfWidth * 0.92,
            halfLength: v.built.halfLength * 0.94,
          };
          const vehicleClearanceH = Math.max(1.15, (v.built.height || 1.55) * 0.88);
          if (
            !isRagdoll &&
            v.bumpCooldown <= 0 &&
            this.verticalState.airClearanceM < vehicleClearanceH &&
            checkOrientedBikeTrafficCollision(playerBox, box)
          ) {
            v.bumpCooldown = 0.8;
            const impactSpeed = Math.abs(this.speedMps);
            const pushDir = this.roamX >= v.x ? 1 : -1;
            this.roamX = v.x + pushDir * (v.built.halfWidth + 0.5);
            this.speedMps = Math.max(1.8, this.speedMps * 0.65);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
            if (
              this.invulnTimer <= 0 &&
              evaluateWipeoutRagdollTrigger({ crashImpactSpeedMps: impactSpeed }).trigger
            ) {
              this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
              isRagdoll = true;
            }
          } else if (
            !isRagdoll &&
            !v.nearMissed &&
            this.speedMps > 4.0 &&
            checkOrientedBikeNearMiss(playerBox, box, 0.95)
          ) {
            v.nearMissed = true;
            this.nearMisses += 1;
            this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
            this.comboTimer = 4.0;
            this.score += 130 * this.comboMultiplier;
            this.audio.playNearMiss();
          }
        }
      }

      const speedKmh = convertWorldMpsToDisplayKmh(Math.abs(this.speedMps));
      if (!isRagdoll && this.speedMps > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: this.speedMps,
        pedalingHeld: effectivePedalingHeld,
        brakeOrBackpedalHeld: effectiveBrakeOrReverseHeld,
        isRagdoll,
        isCustomizing: this.isCustomizing,
        canPushReverse: true,
        dt,
      });

      const isSkiddingNow =
        !isRagdoll && !isMtb && effectiveSkidHeld && this.speedMps > 0.35 && this.verticalState.isGrounded;
      const wheelStep = stepSkidWheelAngles({
        frontSpinAngle: this.frontWheelSpinAngle,
        rearSpinAngle: this.rearWheelSpinAngle,
        rearLockBaseAngle: this.rearLockBaseAngle,
        skidRockPhase: this.skidRockPhase,
        ds,
        wheelRadius,
        isSkidding: isSkiddingNow,
        wasSkidding: this.wasSkidding,
        dt,
      });
      this.frontWheelSpinAngle = wheelStep.frontSpinAngle;
      this.rearWheelSpinAngle = wheelStep.rearSpinAngle;
      this.rearLockBaseAngle = wheelStep.rearLockBaseAngle;
      this.skidRockPhase = wheelStep.skidRockPhase;
      this.wasSkidding = isSkiddingNow;
      this.wheelSpinAngle = this.rearWheelSpinAngle;
      const crankDelta =
        (isMtb
          ? computeMtbCrankDelta(wheelStep.rearDelta, chainringTeeth, cogTeeth, effectivePedalingHeld)
          : computeCrankDeltaFromWheel(wheelStep.rearDelta, chainringTeeth, cogTeeth)) *
        cadenceScale;
      this.crankAngle += crankDelta;
      if (isMtb) {
        this.applyMtbShiftStep(crankDelta, effectivePedalingHeld && this.speedMps > 0.35);
      }

      const currentRpm =
        computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius) * cadenceScale;
      this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * swaySpeed;
      this.fixieSwayPhase = advanceFixieSwayPhase(this.fixieSwayPhase, crankDelta, swaySpeed, dt);
      const targetSprintRock = isRagdoll
        ? 0
        : computeSprintSwayTarget({
            isMtb,
            crankAngle: isMtb ? this.crankAngle : this.fixieSwayPhase,
            swayPhase: this.sprintSwayPhase,
            sprintIntensity: this.sprintIntensity,
            swayAggressiveness: activeSprintConfig.swayAggressiveness,
            speedMps: this.speedMps,
          });
      this.bikeRockAngle = THREE.MathUtils.damp(
        this.bikeRockAngle,
        targetSprintRock,
        getSprintSwayDampRate(isMtb, swaySpeed),
        dt
      );

      if (!isRagdoll) {
        this.score += Math.max(0, ds) * (0.8 + speedKmh * 0.04) * this.comboMultiplier;
      }

      const camFocus = this.isFreecamActive() ? this.getFreecamWorldPos(_freecamWorldPos) : null;
      const focusX = camFocus ? camFocus.x : this.roamX;
      const focusZ = camFocus ? camFocus.z : this.roamZ;
      this.world.updateAroundPlayer(this.roamZ, dt, true, focusX, focusZ);
      this.positionBikeOnRoad();
      this.updateSkidTrail(dt, isSkiddingNow, 95);
      this.world.updateParticles(dt);
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle + this.frontCounterSteer,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: effectivePedalingHeld || (!isMtb && Math.abs(crankDelta) > 0.0005),
          isStationary: Math.abs(this.speedMps) <= 0.2 && !effectivePedalingHeld,
          speedMps: this.speedMps,
          crankDelta,
          dt,
        }
      );
      const sprintWindGust =
        this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
      const hopPoseAmount = this.verticalState.isGrounded
        ? 0
        : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: this.tuckIntensity,
        sprintAmount: this.sprintIntensity,
        skidAmount: isMtb ? 0 : this.skidIntensity,
        brakeAmount: isMtb ? this.brakeIntensity : 0,
        windAmount: weatherMod.windDuck01,
        windGustAmount: sprintWindGust,
        hopAmount: hopPoseAmount,
        wheelieAmount: this.wheelieState.easedIntensity,
        dt,
        ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
        ragdollSeed: this.playerRagdollSeed,
        barPitchBias,
        isMtb,
        leanAngle: this.leanAngle,
        bikeRockAngle: this.bikeRockAngle,
        stopAmount: this.stopAndReverse.stopAmount,
        stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
        reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
        reversePhase: this.stopAndReverse.reversePhase,
        sprintConfig: activeSprintConfig,
        characterConfig: this.getActiveCharacterConfig(),
      });

      const effectiveRpm = isRagdoll || isSkiddingNow || (isMtb && !effectivePedalingHeld) ? 0 : currentRpm;
      this.audio.updateLoop(isRagdoll ? 0 : Math.abs(this.speedMps), effectiveRpm, isSkiddingNow, true, {
        isMtb,
        isPedaling: effectivePedalingHeld,
        isBraking: (effectiveBrakeHeld || effectiveBackpedalHeld) && this.speedMps > 0.25,
      });

      this.updateGameplayCamera(dt, speedKmh);
      return;
    }

    if (isRaceMode) {
      this.stepCriteriumRacePhysics(
        dt,
        steerInput,
        pedalingHeld,
        sprintRequested,
        brakeHeld,
        wheelRadius,
        chainringTeeth,
        cogTeeth,
        aeroBonus,
        rollBonus,
        hopPressed
      );
      return;
    }

    if (isPhilippines) {
      // Philippines Free-Roam Highway / Mountain / Steep Descent / Sprint
      const prePhSpeed = Math.abs(this.speedMps);
      const prePhHeading = this.bikeHeading;
      const gradePct = getPhilippinesGradePercent(this.playerZ);
      const gradeRad = Math.atan(gradePct / 100);
      // Positive gradePct = uphill (resists forward motion); negative = downhill (accelerates)
      const gravityAcc = -9.81 * Math.sin(gradeRad) * 1.75;

      const mtbPerf = isMtb ? getMtbGearPerformance(this.mtbShiftState.engagedCogIndex) : null;
      const currentRpm =
        computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius) * cadenceScale;

      let gearAccelScale = 1.0;
      if (mtbPerf) {
        if (gradePct > 0.4) {
          const climbBlend = Math.min(1, gradePct / 6.0);
          gearAccelScale =
            mtbPerf.flatTopSpeedMultiplier * (1 - climbBlend) +
            mtbPerf.climbMultiplier * climbBlend;
        } else {
          gearAccelScale = mtbPerf.flatTopSpeedMultiplier;
        }
      }

      const playerSpeedBonusKmh = computeSpeedSkillBonusKmh(this.playerStats.speed);
      const playerSpeedBonusMps = computeSpeedSkillBonusMps(this.playerStats.speed);
      const playerStatDragRed = computeWindResistanceDragReduction(this.playerStats.windResistance);

      const downhillExtra = gradePct < -1 ? (-gradePct - 1) * 1.35 : 0;
      const draftExtra = this.draftingResult.active ? 3.2 * this.draftingResult.strength : 0;
      const baseFlatTop =
        speedProfile.coastWorldMps +
        (speedProfile.sprintWorldMps - speedProfile.coastWorldMps) * this.sprintIntensity;
      const maxSpeed = Math.min(
        42.0 + playerSpeedBonusMps * 0.7,
        Math.max(10.0, baseFlatTop + downhillExtra + draftExtra)
      );

      const pedalFactor = effectivePedalingHeld
        ? Math.max(0.2, 1 - Math.max(0, this.speedMps) / Math.max(8, maxSpeed * 1.08))
        : 0;
      const basePedalAcc =
        (9.2 + (14.2 - 9.2) * this.sprintIntensity) *
        (1 + playerSpeedBonusKmh * 0.015) *
        activeAccelScale;
      const pedalAcc = effectivePedalingHeld ? basePedalAcc * pedalFactor * rollBonus * gearAccelScale : 0;
      const stopScrub =
        (effectiveBrakeHeld
          ? 10.5
          : effectiveSkidHeld
          ? 7.8 * weatherMod.skidGripMult
          : effectiveBackpedalHeld
          ? 6.5
          : 0) * weatherMod.brakeForceMult;
      const rollingRes = this.speedMps > 0.12 ? 0.24 : 0;

      const draftDragFactor = Math.max(0.45, 1 - this.draftingResult.dragReduction - playerStatDragRed);
      const baseDragCoeff =
        (0.0022 / aeroBonus) *
        (1 - this.tuckIntensity * 0.16 - this.sprintIntensity * 0.12) *
        draftDragFactor +
        weatherMod.windDragAdd * 0.03;
      const dragAcc = baseDragCoeff * this.speedMps * Math.abs(this.speedMps);
      const towAcc = this.draftingResult.active ? this.draftingResult.towAccel : 0;

      if (isRagdoll) {
        this.speedMps = THREE.MathUtils.damp(this.speedMps, 0, 3.8, dt);
      } else if (this.speedMps <= 0.25 && effectiveBrakeOrReverseHeld && !effectivePedalingHeld) {
        this.speedMps = stepReversePushSpeed({
          speedMps: this.speedMps,
          brakeOrBackpedalHeld: true,
          pedalingHeld: false,
          dt,
        });
      } else if (this.speedMps < 0 && !effectivePedalingHeld) {
        this.speedMps = stepReversePushSpeed({
          speedMps: this.speedMps,
          brakeOrBackpedalHeld: false,
          pedalingHeld: false,
          dt,
        });
      } else {
        this.speedMps += (gravityAcc + pedalAcc + towAcc - stopScrub - rollingRes - dragAcc) * dt;
        this.speedMps = THREE.MathUtils.clamp(
          this.speedMps,
          effectiveBrakeOrReverseHeld ? MAX_REVERSE_PUSH_SPEED_MPS : 0,
          maxSpeed
        );
      }

      const speedKmh = convertWorldMpsToDisplayKmh(Math.abs(this.speedMps));
      if (!isRagdoll && this.speedMps > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: this.speedMps,
        pedalingHeld: effectivePedalingHeld,
        brakeOrBackpedalHeld: effectiveBrakeOrReverseHeld,
        isRagdoll,
        isCustomizing: this.isCustomizing,
        canPushReverse: true,
        dt,
      });

      const steerStep = stepBicycleSteering({
        steerInput: effectiveSteerInput,
        steerAngle: this.steerAngle,
        steerVel: this.steerVel,
        bikeHeading: this.bikeHeading,
        speedMps: this.speedMps,
        roadCurvatureRate: getPhilippinesCurvatureRate(this.playerZ),
        skidIntensity: this.skidIntensity,
        maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
        wheelieIntensity: this.wheelieState.easedIntensity,
        wheelieBalanceDrift: this.wheelieState.balanceDrift,
        dt,
      });
      this.steerAngle = steerStep.steerAngle;
      this.steerVel = steerStep.steerVel;
      this.bikeHeading = steerStep.bikeHeading;
      this.leanAngle = THREE.MathUtils.damp(
        this.leanAngle,
        isRagdoll || this.speedMps < 0 ? 0 : steerStep.leanAngle + skidLean,
        6.4,
        dt
      );

      ds = steerStep.ds;
      this.playerZ = Math.min(20, this.playerZ - ds);
      this.lateralOffset += steerStep.dLateral;

      const phHalfW = getPhilippinesRoadHalfWidth(this.playerZ) - 0.65;
      if (this.lateralOffset < -phHalfW) {
        this.lateralOffset = -phHalfW;
        this.bikeHeading = Math.max(0.03, -this.bikeHeading * 0.45);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.1);
        if (
          !isRagdoll &&
          this.invulnTimer <= 0 &&
          prePhSpeed >= FAST_CRASH_RAGDOLL_SPEED_MPS &&
          Math.abs(Math.sin(prePhHeading)) >= 0.42
        ) {
          this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
          isRagdoll = true;
        }
      } else if (this.lateralOffset > phHalfW) {
        this.lateralOffset = phHalfW;
        this.bikeHeading = Math.min(-0.03, -this.bikeHeading * 0.45);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.1);
        if (
          !isRagdoll &&
          this.invulnTimer <= 0 &&
          prePhSpeed >= FAST_CRASH_RAGDOLL_SPEED_MPS &&
          Math.abs(Math.sin(prePhHeading)) >= 0.42
        ) {
          this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
          isRagdoll = true;
        }
      }

      const newSurfaceY = getPhilippinesElevationY(this.playerZ) + 0.025;
      this.verticalState = stepBikeVerticalPhysics({
        state: this.verticalState,
        prevGroundSurfaceY,
        newGroundSurfaceY: newSurfaceY,
        speedMps: this.speedMps,
        hopTriggered: hopPressed,
        hopHeightM: activeHopHeightM,
        weightKg: activeWeightKg,
        isRagdoll,
        dt,
      });
      this.lastGroundSurfaceY = newSurfaceY;
      if (this.verticalState.justLanded && this.verticalState.landingImpactVy > 3.2) {
        this.cameraTrauma = Math.min(
          1,
          this.cameraTrauma + Math.min(0.32, (this.verticalState.landingImpactVy - 3.2) * 0.04)
        );
      }
      if (
        !isRagdoll &&
        this.invulnTimer <= 0 &&
        this.verticalState.justLanded &&
        evaluateWipeoutRagdollTrigger({ landingImpactVy: this.verticalState.landingImpactVy }).trigger
      ) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
        isRagdoll = true;
      }

      const isSkiddingNow =
        !isRagdoll && !isMtb && effectiveSkidHeld && this.speedMps > 0.35 && this.verticalState.isGrounded;
      const wheelStep = stepSkidWheelAngles({
        frontSpinAngle: this.frontWheelSpinAngle,
        rearSpinAngle: this.rearWheelSpinAngle,
        rearLockBaseAngle: this.rearLockBaseAngle,
        skidRockPhase: this.skidRockPhase,
        ds,
        wheelRadius,
        isSkidding: isSkiddingNow,
        wasSkidding: this.wasSkidding,
        dt,
      });
      this.frontWheelSpinAngle = wheelStep.frontSpinAngle;
      this.rearWheelSpinAngle = wheelStep.rearSpinAngle;
      this.rearLockBaseAngle = wheelStep.rearLockBaseAngle;
      this.skidRockPhase = wheelStep.skidRockPhase;
      this.wasSkidding = isSkiddingNow;
      this.wheelSpinAngle = this.rearWheelSpinAngle;
      const crankDelta =
        (isMtb
          ? computeMtbCrankDelta(wheelStep.rearDelta, chainringTeeth, cogTeeth, effectivePedalingHeld)
          : computeCrankDeltaFromWheel(wheelStep.rearDelta, chainringTeeth, cogTeeth)) *
        cadenceScale;
      this.crankAngle += crankDelta;
      if (isMtb) {
        this.applyMtbShiftStep(crankDelta, effectivePedalingHeld && this.speedMps > 0.35);
      }

      this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * swaySpeed;
      this.fixieSwayPhase = advanceFixieSwayPhase(this.fixieSwayPhase, crankDelta, swaySpeed, dt);
      const targetSprintRock = isRagdoll
        ? 0
        : computeSprintSwayTarget({
            isMtb,
            crankAngle: isMtb ? this.crankAngle : this.fixieSwayPhase,
            swayPhase: this.sprintSwayPhase,
            sprintIntensity: this.sprintIntensity,
            swayAggressiveness: activeSprintConfig.swayAggressiveness,
            speedMps: this.speedMps,
          });
      this.bikeRockAngle = THREE.MathUtils.damp(
        this.bikeRockAngle,
        targetSprintRock,
        getSprintSwayDampRate(isMtb, swaySpeed),
        dt
      );

      this.phZone = getPhilippinesZoneName(this.playerZ);
      this.critLap = getPhilippinesLapNumber(this.playerZ);

      this.world.updateAroundPlayer(this.playerZ, dt, true);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboMultiplier = 1;
      }
      if (!isRagdoll) {
        const draftScoreBonus = this.draftingResult.active ? 1.25 : 1.0;
        this.score += ds * (1 + speedKmh * 0.04) * this.comboMultiplier * draftScoreBonus;
      }

      // Soft bump collision + fast-crash ragdoll + near-miss combos for Philippine vehicles & NPC cyclists (hop clears vehicles!)
      const playerBox = this.getPlayerOrientedFootprint(this.lateralOffset, this.playerZ);
      if (!trafficDisabled && this.world.phVehicles) {
        for (const v of this.world.phVehicles) {
          const box = {
            centerX: v.laneOffsetX,
            z: v.z,
            halfWidth: v.built.halfWidth * 0.9,
            halfLength: v.built.halfLength * 0.92,
          };
          const vehicleClearanceH = Math.max(1.15, (v.built.height || 1.55) * 0.88);
          if (
            !isRagdoll &&
            v.bumpCooldown <= 0 &&
            this.verticalState.airClearanceM < vehicleClearanceH &&
            checkOrientedBikeTrafficCollision(playerBox, box)
          ) {
            v.bumpCooldown = 0.85;
            const impactSpeed = Math.abs(this.speedMps);
            const pushDir = this.lateralOffset >= v.laneOffsetX ? 1 : -1;
            this.lateralOffset = THREE.MathUtils.clamp(
              v.laneOffsetX + pushDir * (v.built.halfWidth + 0.55),
              -phHalfW,
              phHalfW
            );
            this.speedMps = Math.max(2.0, this.speedMps * 0.68);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
            if (
              this.invulnTimer <= 0 &&
              evaluateWipeoutRagdollTrigger({ crashImpactSpeedMps: impactSpeed }).trigger
            ) {
              this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
              isRagdoll = true;
            }
          } else if (
            !isRagdoll &&
            !v.nearMissed &&
            checkOrientedBikeNearMiss(playerBox, box, 1.15)
          ) {
            v.nearMissed = true;
            this.nearMisses += 1;
            this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
            this.comboTimer = 4.0;
            this.score += 120 * this.comboMultiplier;
            this.audio.playNearMiss();
          }
        }
      }

      if (!trafficDisabled && this.world.npcCyclists) {
        for (const npc of this.world.npcCyclists) {
          if (!npc.built.group.visible) continue;
          const box = {
            centerX: npc.laneOffsetX,
            z: npc.z,
            halfWidth: 0.3,
            halfLength: 0.82,
          };
          if (
            !isRagdoll &&
            npc.bumpCooldown <= 0 &&
            this.verticalState.airClearanceM < 1.25 &&
            checkOrientedBikeTrafficCollision(playerBox, box)
          ) {
            npc.bumpCooldown = 0.7;
            const impactSpeed = Math.abs(this.speedMps);
            const pushDir = this.lateralOffset >= npc.laneOffsetX ? 1 : -1;
            this.lateralOffset = THREE.MathUtils.clamp(
              this.lateralOffset + pushDir * 0.55,
              -phHalfW,
              phHalfW
            );
            this.speedMps = Math.max(2.0, this.speedMps * 0.88);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
            if (
              this.invulnTimer <= 0 &&
              evaluateWipeoutRagdollTrigger({
                crashImpactSpeedMps: impactSpeed,
                thresholdMps: FAST_CRASH_RAGDOLL_SPEED_MPS + 3.5,
              }).trigger
            ) {
              this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
              isRagdoll = true;
            }
          }
        }
      }

      this.positionBikeOnRoad();
      this.updateSkidTrail(dt, isSkiddingNow, 95);
      this.world.updateParticles(dt);
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        this.steerAngle + this.frontCounterSteer,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: effectivePedalingHeld || (!isMtb && Math.abs(crankDelta) > 0.0005),
          isStationary: Math.abs(this.speedMps) <= 0.2 && !effectivePedalingHeld,
          speedMps: this.speedMps,
          crankDelta,
          dt,
        }
      );
      const phWindGust =
        this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
      const hopPoseAmount = this.verticalState.isGrounded
        ? 0
        : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: this.tuckIntensity,
        sprintAmount: this.sprintIntensity,
        skidAmount: isMtb ? 0 : this.skidIntensity,
        brakeAmount: isMtb ? this.brakeIntensity : 0,
        windAmount: weatherMod.windDuck01,
        windGustAmount: phWindGust,
        hopAmount: hopPoseAmount,
        wheelieAmount: this.wheelieState.easedIntensity,
        dt,
        ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
        ragdollSeed: this.playerRagdollSeed,
        barPitchBias,
        isMtb,
        leanAngle: this.leanAngle,
        bikeRockAngle: this.bikeRockAngle,
        stopAmount: this.stopAndReverse.stopAmount,
        stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
        reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
        reversePhase: this.stopAndReverse.reversePhase,
        sprintConfig: activeSprintConfig,
        characterConfig: this.getActiveCharacterConfig(),
      });

      const effectiveRpm = isRagdoll || isSkiddingNow || (isMtb && !effectivePedalingHeld) ? 0 : currentRpm;
      this.audio.updateLoop(isRagdoll ? 0 : Math.abs(this.speedMps), effectiveRpm, isSkiddingNow, true, {
        isMtb,
        isPedaling: effectivePedalingHeld,
        isBraking: (effectiveBrakeHeld || effectiveBackpedalHeld) && this.speedMps > 0.25,
      });

      this.updateGameplayCamera(dt, speedKmh);
      return;
    }

    // Alpine Pass Mountain Downhill Mode
    const gradePct = getRoadGradePercent(this.playerZ);
    const gradeRad = Math.atan(gradePct / 100);
    const gravityAcc = 9.81 * Math.sin(gradeRad) * 2.25;

    const currentRpm =
      computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius) * cadenceScale;
    const alpineSpeedBonusKmh = computeSpeedSkillBonusKmh(this.playerStats.speed);
    const alpineSpeedBonusMps = computeSpeedSkillBonusMps(this.playerStats.speed);
    const alpineStatDragRed = computeWindResistanceDragReduction(this.playerStats.windResistance);
    const basePedalAcc =
      (8.8 + (13.8 - 8.8) * this.sprintIntensity) *
      (1 + alpineSpeedBonusKmh * 0.015) *
      activeAccelScale;
    const gearTorqueBoost = isMtb ? THREE.MathUtils.clamp(2.8 / gearRatio, 0.72, 1.58) : 1.0;
    const downhillTarget =
      speedProfile.coastWorldMps +
      (speedProfile.sprintWorldMps - speedProfile.coastWorldMps) * this.sprintIntensity +
      3.8;
    const pedalFactor = effectivePedalingHeld
      ? Math.max(0.2, 1 - Math.max(0, this.speedMps) / Math.max(10, downhillTarget * 1.15))
      : 0;
    const pedalAcc = effectivePedalingHeld ? basePedalAcc * pedalFactor * rollBonus * gearTorqueBoost : 0;
    const stopScrub =
      (effectiveBrakeHeld
        ? 8.2
        : effectiveBackpedalHeld
        ? 5.2
        : effectiveSkidHeld
        ? 2.1 * weatherMod.skidGripMult
        : 0) * weatherMod.brakeForceMult;

    const dragCoeff =
      (0.0024 / aeroBonus) *
      (1 - this.tuckIntensity * 0.16 - this.sprintIntensity * 0.12) *
      Math.max(0.5, 1 - alpineStatDragRed) +
      weatherMod.windDragAdd * 0.03;
    const dragAcc = dragCoeff * this.speedMps * this.speedMps;

    this.stopAndReverse = createInitialStopAndReverseState();
    if (isRagdoll) {
      this.speedMps = THREE.MathUtils.damp(this.speedMps, 0, 3.6, dt);
    } else {
      this.speedMps += (gravityAcc + pedalAcc - stopScrub - dragAcc) * dt;
      const minDownhillSpeed = effectiveBrakeHeld
        ? 6.5
        : effectiveBackpedalHeld
        ? 10.5
        : effectiveSkidHeld
        ? 14.0
        : 15.6;
      const maxDownhillSpeed =
        Math.max(speedProfile.sprintWorldMps + 4.5, 34.0) + alpineSpeedBonusMps * 0.75;
      this.speedMps = THREE.MathUtils.clamp(this.speedMps, minDownhillSpeed, maxDownhillSpeed);
    }

    const speedKmh = convertWorldMpsToDisplayKmh(this.speedMps);
    if (!isRagdoll && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    const steerStep = stepBicycleSteering({
      steerInput: effectiveSteerInput,
      steerAngle: this.steerAngle,
      steerVel: this.steerVel,
      bikeHeading: this.bikeHeading,
      speedMps: this.speedMps,
      roadCurvatureRate: getRoadCurvatureRate(this.playerZ),
      skidIntensity: this.skidIntensity,
      maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
      wheelieIntensity: this.wheelieState.easedIntensity,
      wheelieBalanceDrift: this.wheelieState.balanceDrift,
      dt,
    });
    this.steerAngle = steerStep.steerAngle;
    this.steerVel = steerStep.steerVel;
    this.bikeHeading = steerStep.bikeHeading;
    this.leanAngle = THREE.MathUtils.damp(
      this.leanAngle,
      isRagdoll ? 0 : steerStep.leanAngle + skidLean,
      6.2,
      dt
    );

    ds = steerStep.ds;
    this.playerZ -= ds;
    this.lateralOffset += steerStep.dLateral;

    const hitLeftBarrier = this.lateralOffset < -dims.playableHalfWidth;
    const hitRightBarrier = this.lateralOffset > dims.playableHalfWidth;
    if (hitLeftBarrier || hitRightBarrier) {
      this.lateralOffset = hitLeftBarrier ? -dims.playableHalfWidth : dims.playableHalfWidth;
      this.bikeHeading = hitLeftBarrier
        ? Math.max(0.04, -this.bikeHeading * 0.45)
        : Math.min(-0.04, -this.bikeHeading * 0.45);
      if (
        !isRagdoll &&
        this.invulnTimer <= 0 &&
        !this.pendingMountainCrashSummary
      ) {
        const finalScore = Math.round(this.score);
        if (finalScore > this.bestScore) this.bestScore = finalScore;
        this.pendingMountainCrashSummary = {
          distanceMeters: Math.round(-this.playerZ),
          topSpeedKmh: Math.round(this.topSpeedKmh),
          score: finalScore,
          bestScore: this.bestScore,
          nearMisses: this.nearMisses,
          skidPoints: Math.round(this.skidPoints),
          reason: 'crash',
        };
        this.triggerPlayerRagdoll(MOUNTAIN_FATAL_RAGDOLL_DURATION_SEC, 99);
        this.cameraTrauma = 1.0;
        this.hitstopTimer = 0.08;
        this.speedMps = Math.min(this.speedMps, 14);
        isRagdoll = true;
      } else {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
      }
    }

    const newSurfaceY = getRoadElevationY(this.playerZ);
    this.verticalState = stepBikeVerticalPhysics({
      state: this.verticalState,
      prevGroundSurfaceY,
      newGroundSurfaceY: newSurfaceY,
      speedMps: this.speedMps,
      hopTriggered: hopPressed,
      hopHeightM: activeHopHeightM,
      weightKg: activeWeightKg,
      isRagdoll,
      dt,
    });
    this.lastGroundSurfaceY = newSurfaceY;
    if (this.verticalState.justLanded && this.verticalState.landingImpactVy > 3.2) {
      this.cameraTrauma = Math.min(
        1,
        this.cameraTrauma + Math.min(0.32, (this.verticalState.landingImpactVy - 3.2) * 0.04)
      );
    }
    if (
      !isRagdoll &&
      this.invulnTimer <= 0 &&
      this.verticalState.justLanded &&
      evaluateWipeoutRagdollTrigger({ landingImpactVy: this.verticalState.landingImpactVy }).trigger
    ) {
      this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC);
      isRagdoll = true;
    }

    // Fixed gear: rear locks/rocks when skidding; MTB: hydraulic disc brakes keep wheels rolling smoothly
    const isSkiddingNow = !isRagdoll && !isMtb && effectiveSkidHeld && this.verticalState.isGrounded;
    const wheelStep = stepSkidWheelAngles({
      frontSpinAngle: this.frontWheelSpinAngle,
      rearSpinAngle: this.rearWheelSpinAngle,
      rearLockBaseAngle: this.rearLockBaseAngle,
      skidRockPhase: this.skidRockPhase,
      ds,
      wheelRadius,
      isSkidding: isSkiddingNow,
      wasSkidding: this.wasSkidding,
      dt,
    });
    this.frontWheelSpinAngle = wheelStep.frontSpinAngle;
    this.rearWheelSpinAngle = wheelStep.rearSpinAngle;
    this.rearLockBaseAngle = wheelStep.rearLockBaseAngle;
    this.skidRockPhase = wheelStep.skidRockPhase;
    this.wasSkidding = isSkiddingNow;
    this.wheelSpinAngle = this.rearWheelSpinAngle;
    const crankDelta =
      (isMtb
        ? computeMtbCrankDelta(wheelStep.rearDelta, chainringTeeth, cogTeeth, effectivePedalingHeld)
        : computeCrankDeltaFromWheel(wheelStep.rearDelta, chainringTeeth, cogTeeth)) *
      cadenceScale;
    this.crankAngle += crankDelta;
    if (isMtb) {
      this.applyMtbShiftStep(crankDelta, effectivePedalingHeld && this.speedMps > 0.35);
    }

    this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * swaySpeed;
    this.fixieSwayPhase = advanceFixieSwayPhase(this.fixieSwayPhase, crankDelta, swaySpeed, dt);
    const targetSprintRock = isRagdoll
      ? 0
      : computeSprintSwayTarget({
          isMtb,
          crankAngle: isMtb ? this.crankAngle : this.fixieSwayPhase,
          swayPhase: this.sprintSwayPhase,
          sprintIntensity: this.sprintIntensity,
          swayAggressiveness: activeSprintConfig.swayAggressiveness,
          speedMps: this.speedMps,
        });
    this.bikeRockAngle = THREE.MathUtils.damp(
      this.bikeRockAngle,
      targetSprintRock,
      getSprintSwayDampRate(isMtb, swaySpeed),
      dt
    );

    this.world.updateAroundPlayer(this.playerZ, dt, true);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboMultiplier = 1;
    }
    if (!isRagdoll) {
      this.score += ds * (1 + speedKmh * 0.04) * this.comboMultiplier;
    }

    const playerBox = this.getPlayerOrientedFootprint(this.lateralOffset, this.playerZ);

    if (!trafficDisabled && !isRagdoll && !this.pendingMountainCrashSummary) {
      for (const car of this.world.cars) {
        if (!car.group.visible) continue;
        const carBox = {
          centerX: car.laneOffsetX,
          z: car.z,
          halfWidth: car.halfWidth * 0.9,
          halfLength: car.halfLength * 0.92,
        };
        const carClearanceH = car.halfLength > 2.6 ? 2.15 : 1.38;
        if (
          this.invulnTimer <= 0 &&
          this.verticalState.airClearanceM < carClearanceH &&
          checkOrientedBikeTrafficCollision(playerBox, carBox)
        ) {
          const finalScore = Math.round(this.score);
          if (finalScore > this.bestScore) this.bestScore = finalScore;
          this.pendingMountainCrashSummary = {
            distanceMeters: Math.round(-this.playerZ),
            topSpeedKmh: Math.round(this.topSpeedKmh),
            score: finalScore,
            bestScore: this.bestScore,
            nearMisses: this.nearMisses,
            skidPoints: Math.round(this.skidPoints),
            reason: 'crash',
          };
          this.triggerPlayerRagdoll(MOUNTAIN_FATAL_RAGDOLL_DURATION_SEC, 99);
          this.cameraTrauma = 1.0;
          this.hitstopTimer = 0.08;
          this.speedMps = Math.min(this.speedMps, 14);
          isRagdoll = true;
          break;
        } else if (!car.nearMissed && checkOrientedBikeNearMiss(playerBox, carBox, 1.05)) {
          car.nearMissed = true;
          this.nearMisses += 1;
          this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
          this.comboTimer = 4.0;
          this.score += 150 * this.comboMultiplier;
          this.audio.playNearMiss();
        }
      }
    }

    this.positionBikeOnRoad();
    this.updateSkidTrail(dt, isSkiddingNow, 110);
    this.world.updateParticles(dt);
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      this.steerAngle + this.frontCounterSteer,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: effectivePedalingHeld || (!isMtb && Math.abs(crankDelta) > 0.0005),
        isStationary: Math.abs(this.speedMps) <= 0.2 && !effectivePedalingHeld,
        speedMps: this.speedMps,
        crankDelta,
        dt,
      }
    );
    const alpineWindGust =
      this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
    const hopPoseAmount = this.verticalState.isGrounded
      ? 0
      : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: this.tuckIntensity,
      sprintAmount: this.sprintIntensity,
      skidAmount: isMtb ? 0 : this.skidIntensity,
      brakeAmount: isMtb ? this.brakeIntensity : 0,
      windAmount: weatherMod.windDuck01,
      windGustAmount: alpineWindGust,
      hopAmount: hopPoseAmount,
      wheelieAmount: this.wheelieState.easedIntensity,
      dt,
      ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
      ragdollSeed: this.playerRagdollSeed,
      barPitchBias,
      isMtb,
      leanAngle: this.leanAngle,
      bikeRockAngle: this.bikeRockAngle,
      sprintConfig: activeSprintConfig,
      characterConfig: this.getActiveCharacterConfig(),
    });

    const effectiveRpm = isRagdoll || isSkiddingNow || (isMtb && !effectivePedalingHeld) ? 0 : currentRpm;
    this.audio.updateLoop(isRagdoll ? 0 : this.speedMps, effectiveRpm, isSkiddingNow, true, {
      isMtb,
      isPedaling: effectivePedalingHeld,
      isBraking: effectiveBrakeHeld,
    });

    this.updateGameplayCamera(dt, speedKmh);
  }

  private stepCriteriumRacePhysics(
    dt: number,
    steerInput: number,
    pedalingHeld: boolean,
    sprintRequested: boolean,
    brakeHeld: boolean,
    wheelRadius: number,
    chainringTeeth: number,
    cogTeeth: number,
    aeroBonus: number,
    rollBonus: number,
    hopPressed = false
  ): void {
    const bots = this.world.raceBots ?? [];
    const motos = this.world.escortMotos ?? [];

    if (this.clashAlertTimer > 0) this.clashAlertTimer = Math.max(0, this.clashAlertTimer - dt);
    if (this.blockingAlertTimer > 0) {
      this.blockingAlertTimer = Math.max(0, this.blockingAlertTimer - dt);
    }

    // Dynamic Wind oscillates between calm and heavy gusts + Ambient weather wind floor
    const windReading = stepRaceWind(this.raceWindState, dt);
    this.raceWindState = windReading.state;
    const weatherRaceMod = computeWeatherPhysics(
      this.settings.weather ?? 'clear',
      windReading.intensity01
    );
    this.raceWindIntensity01 = weatherRaceMod.effectiveWindIntensity01;
    this.raceWindSpeedKmh = Math.max(
      windReading.speedKmh,
      Math.round(this.raceWindIntensity01 * 48)
    );
    this.raceWindLabel =
      this.raceWindSpeedKmh >= 34
        ? 'HEAVY GUST'
        : this.raceWindSpeedKmh >= 20
        ? 'STRONG GUST'
        : windReading.label;
    this.windIntensity01 = weatherRaceMod.effectiveWindIntensity01;
    this.isWindDucking = weatherRaceMod.windDuck01 > 0.05;

    // Gather all rider Z positions for 6-motorcycle formation & breakaway escort
    const riderZs: number[] = [this.playerZ];
    for (let i = 0; i < bots.length; i++) {
      riderZs.push(bots[i].z);
    }

    // 20-second Pre-Race Countdown: riders hold line while 6 motorcycles move into 3-front / 3-back box
    if (this.raceCountdownSec > 0) {
      this.raceCountdownSec = Math.max(0, this.raceCountdownSec - dt);
      this.speedMps = 0;
      this.isSprintingActive = false;
      this.sprintIntensity = 0;
      this.tuckIntensity = 0;
      this.raceAeroActive = false;
      this.raceAeroEligible = false;
      this.raceAeroIntensity = 0;
      this.raceWindExposed = false;
      this.draftingResult.active = false;
      this.raceRemainingMeters = CRITERIUM_RACE_DISTANCE;

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: 0,
        pedalingHeld: false,
        brakeOrBackpedalHeld: false,
        isRagdoll: false,
        isCustomizing: this.isCustomizing,
        canPushReverse: false,
        dt,
      });

      const targets = computeEscortMotorcycleTargets({
        countdownRemainingSec: this.raceCountdownSec,
        riderZs,
        roadHalfWAtZ: getPhilippinesRoadHalfWidth,
      });
      this.world.updateEscortMotos?.(targets, dt, true, this.elapsedSec);
      this.world.updateAroundPlayer(this.playerZ, dt, true);
      this.world.syncRaceBotsVisuals?.(dt, this.elapsedSec, false);
      this.positionBikeOnRoad();
      this.bike.updateDrivetrain(
        this.frontWheelSpinAngle,
        this.rearWheelSpinAngle,
        this.crankAngle,
        0,
        this.elapsedSec,
        this.mtbShiftState.engagedCogIndex,
        this.mtbShiftState.shifterCogIndex,
        {
          isPedaling: false,
          isStationary: true,
          speedMps: 0,
          crankDelta: 0,
          dt,
        }
      );
      this.rider.updatePose({
        leftPedal: this.bike.leftPedalLocalPos,
        rightPedal: this.bike.rightPedalLocalPos,
        leftGrip: this.bike.leftGripLocalPos,
        rightGrip: this.bike.rightGripLocalPos,
        saddlePos: this.bike.saddleTopLocalPos,
        tuckAmount: 0,
        sprintAmount: 0,
        skidAmount: 0,
        brakeAmount: 0,
        aeroAmount: 0,
        ragdollAmount: 0,
        isMtb: true,
        leanAngle: 0,
        bikeRockAngle: 0,
        stopAmount: this.stopAndReverse.stopAmount,
        stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
        reverseWalkAmount: 0,
        reversePhase: 0,
        sprintConfig: this.getActiveSprintConfig('mtb'),
        characterConfig: this.getActiveCharacterConfig(),
      });
      this.audio.updateLoop(0, 0, false, true, { isMtb: true, isPedaling: false, isBraking: false });
      this.updateGameplayCamera(dt, 0);
      return;
    }

    // Active Race Clock
    this.raceElapsedSec += dt;
    this.raceRemainingMeters = Math.max(0, CRITERIUM_RACE_DISTANCE - Math.max(0, -this.playerZ));

    if (this.playerClashCooldown > 0) {
      this.playerClashCooldown = Math.max(0, this.playerClashCooldown - dt);
    }

    // Player ragdoll 8s penalty countdown
    let justRecovered = false;
    if (this.playerRagdollTimer > 0) {
      this.playerRagdollTimer = Math.max(0, this.playerRagdollTimer - dt);
      if (this.playerRagdollTimer === 0) {
        justRecovered = true;
        this.playerClashCooldown = 3.5;
        this.speedMps = 6.0;
      }
    }

    // Build/reuse rider snapshots for rider-to-rider drafting, solo Aero check, and sprint blocking
    const neededRiders = 1 + bots.length;
    while (this.raceSnapshotsBuffer.length < neededRiders) {
      this.raceSnapshotsBuffer.push({
        id: '',
        z: 0,
        lateralOffset: 0,
        speedMps: 0,
        isSprinting: false,
        ragdollTimer: 0,
      });
    }
    this.raceSnapshotsBuffer.length = neededRiders;
    const snapshots = this.raceSnapshotsBuffer;
    const playerSnap = snapshots[0];
    playerSnap.id = 'player';
    playerSnap.z = this.playerZ;
    playerSnap.lateralOffset = this.lateralOffset;
    playerSnap.speedMps = this.speedMps;
    playerSnap.isSprinting = this.isSprintingActive;
    playerSnap.ragdollTimer = this.playerRagdollTimer;

    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      const bs = snapshots[i + 1];
      bs.id = b.id;
      bs.z = b.z;
      bs.lateralOffset = b.lateralOffset;
      bs.speedMps = b.speedMps;
      bs.isSprinting = b.isSprinting;
      bs.ragdollTimer = b.ragdollTimer;
    }

    // Player Drafting (-3% drag) + Wind Exposure + Aero Mode (-2% drag, solo upfront only)
    const playerDraft = computeRaceRiderDraft(
      'player',
      this.playerZ,
      this.lateralOffset,
      this.speedMps,
      snapshots
    );
    this.draftingResult.active = playerDraft.active;
    this.draftingResult.category = null;
    this.draftingResult.label = playerDraft.active ? 'Rider' : '';
    this.draftingResult.strength = playerDraft.active ? 1 : 0;
    this.draftingResult.dragReduction = playerDraft.dragReduction; // strictly 0.03 (-3%)
    this.draftingResult.towAccel = playerDraft.active ? 0.32 : 0;

    const aloneInFront = isRiderAloneInFront('player', this.playerZ, snapshots, 2.5);
    const aeroEval = evaluateAeroMode({
      requested: this.raceAeroRequested,
      aloneInFront,
      speedMps: this.speedMps,
      ragdollTimer: this.playerRagdollTimer,
      isBraking: brakeHeld,
    });
    this.raceAeroEligible = aeroEval.eligible;
    this.raceAeroActive = aeroEval.active;
    if (!aeroEval.eligible) {
      this.raceAeroRequested = false;
    }
    this.raceAeroIntensity = THREE.MathUtils.damp(
      this.raceAeroIntensity,
      aeroEval.active ? 1 : 0,
      8,
      dt
    );

    this.raceWindExposed =
      this.playerRagdollTimer <= 0 && !playerDraft.windSheltered && this.speedMps > 3.5;

    const playerWindFactor = computeWindHeadwindResistanceFactor(this.playerStats.windResistance);
    const playerStatDragRed = computeWindResistanceDragReduction(this.playerStats.windResistance);
    const playerSpeedBonusKmh = computeSpeedSkillBonusKmh(this.playerStats.speed);
    const playerSpeedBonusMps = computeSpeedSkillBonusMps(this.playerStats.speed);

    const mtbPerf = getMtbGearPerformance(this.mtbShiftState.engagedCogIndex);
    const raceStamRes = stepRaceStamina({
      state: this.raceStaminaState,
      sprintRequested: sprintRequested && this.playerRagdollTimer <= 0,
      windExposed: this.raceWindExposed,
      windIntensity01: this.raceWindIntensity01,
      remainingMeters: this.raceRemainingMeters,
      cooldownSec: mtbPerf.cooldownSec,
      speedMps: this.speedMps,
      dt,
      windDrainScale: playerWindFactor,
    });
    this.raceStaminaState = raceStamRes.state;
    this.staminaState = {
      stamina: raceStamRes.state.stamina,
      inCooldown: raceStamRes.state.inCooldown,
    };
    this.staminaCooldownSec = mtbPerf.cooldownSec;
    this.staminaRemainingRecoverySec = raceStamRes.remainingRecoverySec;
    this.isSprintingActive = raceStamRes.isSprintingActive;
    this.raceFinalBoostActive = raceStamRes.finalBoostActive;

    const playerBlocked = isSprintingRiderBlocked(
      'player',
      this.playerZ,
      this.lateralOffset,
      this.isSprintingActive,
      snapshots
    );
    if (playerBlocked) {
      this.blockingAlertTimer = 0.45;
    }

    // Player Race Physics
    const gradePct = getPhilippinesGradePercent(this.playerZ);
    const gradeRad = Math.atan(gradePct / 100);
    const gravityAcc = -9.81 * Math.sin(gradeRad) * 1.75;
    const playerSpeedProfile = computeCalibratedSpeedProfile({
      category: 'mtb',
      gearRatioId: this.bikeConfig.gearRatioId,
      cranksetId: this.bikeConfig.crankset,
      mtbCranksetId: this.bikeConfig.mtbCrankset,
      mtbChainringTeeth: this.bikeConfig.mtbChainringTeeth,
      mtbCogIndex: this.mtbShiftState.engagedCogIndex,
      speedSkill: this.playerStats.speed,
    });
    const raceCadenceScale = this.getSprintCadenceScale(
      'mtb',
      chainringTeeth,
      cogTeeth,
      wheelRadius,
      playerSpeedProfile.sprintWorldMps
    );
    const rawWheelRpm = computeCadenceRpm(this.speedMps, chainringTeeth, cogTeeth, wheelRadius);
    const currentRpm = rawWheelRpm * raceCadenceScale;
    const maxPedalRpm = this.isSprintingActive ? 168 : 138;
    const pedalFactor = pedalingHeld ? Math.max(0.22, 1 - rawWheelRpm / maxPedalRpm) : 0;

    let gearAccelScale = mtbPerf.flatTopSpeedMultiplier;
    if (gradePct > 0.4) {
      const climbBlend = Math.min(1, gradePct / 6.0);
      gearAccelScale =
        mtbPerf.flatTopSpeedMultiplier * (1 - climbBlend) + mtbPerf.climbMultiplier * climbBlend;
    }

    this.sprintIntensity = stepSprintIntensity(this.sprintIntensity, this.isSprintingActive, dt);
    this.tuckIntensity = THREE.MathUtils.damp(
      this.tuckIntensity,
      pedalingHeld && !this.isSprintingActive ? 1 : 0,
      7,
      dt
    );
    this.brakeIntensity = THREE.MathUtils.damp(
      this.brakeIntensity,
      brakeHeld && this.speedMps > 0.25 ? 1 : 0,
      14,
      dt
    );

    const phHalfW = getPhilippinesRoadHalfWidth(this.playerZ) - 0.65;
    let ds = 0;

    if (this.playerRagdollTimer > 0) {
      this.speedMps = 0;
      this.leanAngle = 0;
      this.bikeRockAngle = 0;
      this.stopAndReverse = createInitialStopAndReverseState();
    } else {
      const raceAccelScale = this.getActiveFrameAccelScale();
      const basePedalAcc =
        (9.4 + (14.5 - 9.4) * this.sprintIntensity) *
        (1 + playerSpeedBonusKmh * 0.015) *
        raceAccelScale;
      const blockDamp = playerBlocked ? 0.52 : 1.0;
      const stopScrub = brakeHeld ? 10.5 * weatherRaceMod.brakeForceMult : 0;
      const rollingRes = this.speedMps > 0.12 ? 0.24 : 0;

      // -3% draft reduction (0.03), -2% Aero Mode (0.02), and -0.1%/pt Wind Resistance skill
      const totalDragRed = playerDraft.dragReduction + aeroEval.dragReduction + playerStatDragRed;
      const dragFactor = Math.max(0.45, 1 - totalDragRed);
      const baseDragCoeff =
        (0.0022 / aeroBonus) *
        (1 - this.tuckIntensity * 0.14 - this.sprintIntensity * 0.1) *
        dragFactor +
        weatherRaceMod.windDragAdd * 0.03;
      const windResistAcc = this.raceWindExposed
        ? this.raceWindIntensity01 * 0.95 * playerWindFactor
        : 0;
      const dragAcc = baseDragCoeff * this.speedMps * Math.abs(this.speedMps);

      const downhillExtra = gradePct < -1 ? (-gradePct - 1) * 1.35 : 0;
      const aeroExtra = aeroEval.active ? 0.95 : 0;
      const draftExtra = playerDraft.active ? 1.25 : 0;
      const baseFlatTop =
        playerSpeedProfile.coastWorldMps +
        (playerSpeedProfile.sprintWorldMps - playerSpeedProfile.coastWorldMps) *
          this.sprintIntensity;
      let maxSpeed = Math.max(10.0, baseFlatTop + downhillExtra + aeroExtra + draftExtra);
      if (playerBlocked) {
        maxSpeed = Math.min(maxSpeed, playerSpeedProfile.coastWorldMps + 0.8);
      }
      const clampedTop = Math.min(42.0 + playerSpeedBonusMps * 0.7, maxSpeed);
      const calibratedPedalFactor = pedalingHeld
        ? Math.max(0.22, 1 - Math.max(0, this.speedMps) / Math.max(10, clampedTop * 1.08))
        : 0;
      const pedalAcc = pedalingHeld
        ? basePedalAcc * calibratedPedalFactor * rollBonus * gearAccelScale * blockDamp
        : 0;

      if (!justRecovered && this.speedMps <= 0.25 && brakeHeld && !pedalingHeld) {
        this.speedMps = stepReversePushSpeed({
          speedMps: this.speedMps,
          brakeOrBackpedalHeld: true,
          pedalingHeld: false,
          dt,
        });
      } else if (!justRecovered && this.speedMps < 0 && !pedalingHeld) {
        this.speedMps = stepReversePushSpeed({
          speedMps: this.speedMps,
          brakeOrBackpedalHeld: false,
          pedalingHeld: false,
          dt,
        });
      } else {
        this.speedMps +=
          (gravityAcc + pedalAcc + this.draftingResult.towAccel - stopScrub - rollingRes - windResistAcc - dragAcc) *
          dt;
        this.speedMps = THREE.MathUtils.clamp(
          justRecovered ? Math.max(6.0, this.speedMps) : this.speedMps,
          brakeHeld ? MAX_REVERSE_PUSH_SPEED_MPS : 0,
          clampedTop
        );
      }

      const speedKmh = convertWorldMpsToDisplayKmh(Math.abs(this.speedMps));
      if (this.speedMps > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

      this.stopAndReverse = stepStopAndReverseState({
        state: this.stopAndReverse,
        speedMps: this.speedMps,
        pedalingHeld,
        brakeOrBackpedalHeld: brakeHeld,
        isRagdoll: false,
        isCustomizing: this.isCustomizing,
        canPushReverse: true,
        dt,
      });

      this.wheelieState = stepWheeliePhysics({
        state: this.wheelieState,
        wheelieHeld: this.input.wheelie,
        steerInput,
        speedMps: this.speedMps,
        skidHeld: brakeHeld,
        isRagdoll: false,
        targetAngleDeg: this.getActiveFrameWheelieAngleDeg(),
        dt,
      });
      if (this.wheelieState.washedOut) {
        this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC, 3.0);
        this.playerClashCooldown = 3.0;
        this.speedMps = Math.max(1.2, this.speedMps * 0.75);
      }

      const steerStep = stepBicycleSteering({
        steerInput,
        steerAngle: this.steerAngle,
        steerVel: this.steerVel,
        bikeHeading: this.bikeHeading,
        speedMps: this.speedMps,
        roadCurvatureRate: getPhilippinesCurvatureRate(this.playerZ),
        skidIntensity: 0,
        maxSteerAngleDeg: this.bikeConfig.maxSteerAngleDeg,
        wheelieIntensity: this.wheelieState.easedIntensity,
        wheelieBalanceDrift: this.wheelieState.balanceDrift,
        dt,
      });
      this.steerAngle = steerStep.steerAngle;
      this.steerVel = steerStep.steerVel;
      this.bikeHeading = steerStep.bikeHeading;
      this.leanAngle = THREE.MathUtils.damp(
        this.leanAngle,
        this.speedMps < 0 ? 0 : steerStep.leanAngle,
        6.4,
        dt
      );

      const prevRaceSurfaceY = this.lastGroundSurfaceY;
      ds = steerStep.ds;
      this.playerZ = Math.min(20, this.playerZ - ds);
      this.lateralOffset += steerStep.dLateral;
      if (this.lateralOffset < -phHalfW) {
        this.lateralOffset = -phHalfW;
        this.bikeHeading = Math.max(0.03, -this.bikeHeading * 0.45);
      } else if (this.lateralOffset > phHalfW) {
        this.lateralOffset = phHalfW;
        this.bikeHeading = Math.min(-0.03, -this.bikeHeading * 0.45);
      }
      const nextRaceSurfaceY = getPhilippinesElevationY(this.playerZ) + 0.025;
      this.verticalState = stepBikeVerticalPhysics({
        state: this.verticalState,
        prevGroundSurfaceY: prevRaceSurfaceY,
        newGroundSurfaceY: nextRaceSurfaceY,
        speedMps: this.speedMps,
        hopTriggered: hopPressed,
        hopHeightM: this.getActiveFrameHopHeightM(),
        weightKg: this.getActiveFrameWeightKg(),
        dt,
      });
      this.lastGroundSurfaceY = nextRaceSurfaceY;

      const wDelta = ds / wheelRadius;
      this.frontWheelSpinAngle += wDelta;
      this.rearWheelSpinAngle += wDelta;
      this.wheelSpinAngle = this.rearWheelSpinAngle;
      const crankDelta =
        computeMtbCrankDelta(wDelta, chainringTeeth, cogTeeth, pedalingHeld) * raceCadenceScale;
      this.crankAngle += crankDelta;
      this.applyMtbShiftStep(crankDelta, pedalingHeld && this.speedMps > 0.35);

      const raceSprintCfg = this.getActiveSprintConfig('mtb');
      const raceSwaySpeed = raceSprintCfg.swaySpeed ?? 1.0;
      this.sprintSwayPhase += dt * (3.1 + Math.min(1.2, currentRpm / 140)) * raceSwaySpeed;
      const targetRock = computeSprintSwayTarget({
        isMtb: true,
        crankAngle: this.crankAngle,
        swayPhase: this.sprintSwayPhase,
        sprintIntensity: this.sprintIntensity,
        swayAggressiveness: raceSprintCfg.swayAggressiveness,
        speedMps: this.speedMps,
      });
      this.bikeRockAngle = THREE.MathUtils.damp(
        this.bikeRockAngle,
        targetRock,
        getSprintSwayDampRate(true, raceSwaySpeed),
        dt
      );
    }

    // Step 10 Full-Detail MTB Bots AI
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      if (bot.ragdollTimer > 0) {
        bot.ragdollTimer = Math.max(0, bot.ragdollTimer - dt);
        bot.speedMps = 0;
        bot.isSprinting = false;
        bot.isBlocking = false;
        bot.aeroActive = false;
        if (bot.ragdollTimer === 0) {
          bot.clashCooldown = 3.5;
          bot.speedMps = 6.5;
        }
        continue;
      }

      const bGrade = getPhilippinesGradePercent(bot.z);
      bot.cogIndex = bGrade > 3.5 ? 1 : bGrade > 1.2 ? 3 : bGrade < -3.0 ? 8 : 5;
      const bPerf = getMtbGearPerformance(bot.cogIndex);
      const bRemM = Math.max(0, CRITERIUM_RACE_DISTANCE - Math.max(0, -bot.z));

      const bDraft = computeRaceRiderDraft(bot.id, bot.z, bot.lateralOffset, bot.speedMps, snapshots);
      const bAlone = isRiderAloneInFront(bot.id, bot.z, snapshots, 2.5);
      const bWindExposed = !bDraft.windSheltered && bot.speedMps > 3.5;

      // Tactical sprint: final 450m, occasional attacks when fresh, or closing onto pack
      const wantSprint =
        !bot.staminaState.inCooldown &&
        ((bRemM < 450 && bot.staminaState.stamina > 12) ||
          (bAlone && bot.staminaState.stamina > 68 && i % 3 === 0) ||
          (bot.z - this.playerZ > 16 && bot.staminaState.stamina > 50));

      const botWindFactor = computeWindHeadwindResistanceFactor(bot.windResistanceStat);
      const botStatDragRed = computeWindResistanceDragReduction(bot.windResistanceStat);
      const botSpeedBonusKmh = computeSpeedSkillBonusKmh(bot.speedStat);
      const botSpeedBonusMps = computeSpeedSkillBonusMps(bot.speedStat);

      const bStam = stepRaceStamina({
        state: bot.staminaState,
        sprintRequested: wantSprint,
        windExposed: bWindExposed,
        windIntensity01: this.raceWindIntensity01,
        remainingMeters: bRemM,
        cooldownSec: bPerf.cooldownSec,
        speedMps: bot.speedMps,
        dt,
        windDrainScale: botWindFactor,
      });
      bot.staminaState = bStam.state;
      bot.isSprinting = bStam.isSprintingActive;

      const bAero = evaluateAeroMode({
        requested: bAlone && !bot.isSprinting && bot.speedMps > 8.5,
        aloneInFront: bAlone,
        speedMps: bot.speedMps,
        ragdollTimer: 0,
        isBraking: false,
      });
      bot.aeroActive = bAero.active;

      // Sprint Blocking: swerve in front of a closely chasing sprinting rider
      const blockCmd = computeSprintBlockSteer(bot.z, bot.lateralOffset, snapshots);
      bot.isBlocking = blockCmd.isBlocking;
      const bHw = getPhilippinesRoadHalfWidth(bot.z) - 0.7;

      let targetLaneX = 1.4 + (i % 4) * 1.15;
      if (blockCmd.isBlocking) {
        targetLaneX = THREE.MathUtils.clamp(blockCmd.targetX, 0.4, bHw);
      } else if (bDraft.active) {
        targetLaneX = bot.lateralOffset;
      }
      targetLaneX = THREE.MathUtils.clamp(targetLaneX, 0.4, bHw);
      const latDelta = THREE.MathUtils.clamp(
        (targetLaneX - bot.lateralOffset) * (blockCmd.isBlocking ? 2.6 : 1.1) * dt,
        -2.8 * dt,
        2.8 * dt
      );
      bot.lateralOffset += latDelta;
      bot.leanAngle = THREE.MathUtils.damp(bot.leanAngle, latDelta * 6.5, 6, dt);
      bot.steerAngle = THREE.MathUtils.damp(bot.steerAngle, -latDelta * 2.5, 8, dt);

      const bGradeRad = Math.atan(bGrade / 100);
      const bGrav = -9.81 * Math.sin(bGradeRad) * 1.75;
      const bDragRed = bDraft.dragReduction + bAero.dragReduction + botStatDragRed;
      const bWindRes = bWindExposed ? this.raceWindIntensity01 * 0.95 * botWindFactor : 0;
      const bAcc =
        (bot.isSprinting ? 13.0 : 8.6) *
        bot.baseSkill *
        (1 + botSpeedBonusKmh * 0.015) *
        (bGrade > 0.4 ? bPerf.climbMultiplier : bPerf.flatTopSpeedMultiplier);
      const bDrag =
        (0.0022 * Math.max(0.45, 1 - bDragRed) + weatherRaceMod.windDragAdd * 0.03) *
        bot.speedMps *
        bot.speedMps;

      bot.speedMps += (bGrav + bAcc + (bDraft.active ? 0.35 : 0) - bWindRes - bDrag) * dt;
      const bDownExtra = bGrade < -1 ? (-bGrade - 1) * 1.35 : 0;
      const botProfile = computeCalibratedSpeedProfile({
        category: 'mtb',
        gearRatioId: '49x15',
        cranksetId: 'cnc-5arm',
        mtbCranksetId: 'mtb-shimano-deore',
        mtbChainringTeeth: 38,
        mtbCogIndex: bot.cogIndex,
        speedSkill: bot.speedStat,
      });
      const bBaseWorld = bot.isSprinting ? botProfile.sprintWorldMps : botProfile.coastWorldMps;
      const bTop =
        bBaseWorld * (0.9 + bot.baseSkill * 0.12) +
        (bAero.active ? 0.9 : 0) +
        (bDraft.active ? 1.15 : 0) +
        bDownExtra;
      bot.speedMps = THREE.MathUtils.clamp(
        bot.speedMps,
        5.5,
        Math.min(42.0 + botSpeedBonusMps * 0.7, bTop)
      );
      bot.z -= bot.speedMps * dt;
    }

    // Soft Progressive Pack Collisions + 5+ Rider Peloton Clash (25% ragdoll + 8s penalty)
    const neededColliders = 1 + bots.length;
    while (this.raceCollidablesBuffer.length < neededColliders) {
      this.raceCollidablesBuffer.push({
        id: '',
        z: 0,
        lateralOffset: 0,
        speedMps: 0,
        ragdollTimer: 0,
        bumpConsistency: 0,
        bumpingCount: 0,
        clashCooldown: 0,
      });
    }
    this.raceCollidablesBuffer.length = neededColliders;
    const collidables = this.raceCollidablesBuffer;
    const pc = collidables[0];
    pc.id = 'player';
    pc.z = this.playerZ;
    pc.lateralOffset = this.lateralOffset;
    pc.speedMps = this.speedMps;
    pc.ragdollTimer = this.playerRagdollTimer;
    pc.bumpConsistency = this.playerBumpConsistency;
    pc.bumpingCount = 0;
    pc.clashCooldown = this.playerClashCooldown;
    pc.clashCrashProb = computeClashCrashChance(this.playerStats.strength);

    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      const bc = collidables[i + 1];
      bc.id = b.id;
      bc.z = b.z;
      bc.lateralOffset = b.lateralOffset;
      bc.speedMps = b.speedMps;
      bc.ragdollTimer = b.ragdollTimer;
      bc.bumpConsistency = b.bumpConsistency;
      bc.bumpingCount = b.bumpingCount;
      bc.clashCooldown = b.clashCooldown;
      bc.clashCrashProb = computeClashCrashChance(b.strengthStat);
    }

    const clashRes = stepRacePackCollisionsAndClash(collidables, getPhilippinesRoadHalfWidth, dt);

    // Apply collision separation & clash outcomes back
    this.playerZ = collidables[0].z;
    this.lateralOffset = collidables[0].lateralOffset;
    this.speedMps = collidables[0].speedMps;
    this.playerBumpConsistency = collidables[0].bumpConsistency;
    this.playerClashCooldown = collidables[0].clashCooldown;
    if (collidables[0].ragdollTimer > 0 && this.playerRagdollTimer <= 0) {
      this.playerRagdollTimer = collidables[0].ragdollTimer;
      this.cameraTrauma = 0.85;
      this.audio.playCrash();
    }

    for (let i = 0; i < bots.length; i++) {
      const c = collidables[i + 1];
      const b = bots[i];
      b.z = c.z;
      b.lateralOffset = c.lateralOffset;
      b.speedMps = c.speedMps;
      b.ragdollTimer = c.ragdollTimer;
      b.bumpConsistency = c.bumpConsistency;
      b.bumpingCount = c.bumpingCount;
      b.clashCooldown = c.clashCooldown;
    }

    if (clashRes.clashTriggered) {
      this.clashAlertTimer = 2.8;
    }

    // Soft separation between riders and the 6 escort motorcycles (riders can pass motos freely!)
    for (let i = 0; i < motos.length; i++) {
      const m = motos[i];
      if (Math.abs(this.playerZ - m.z) < 1.35 && Math.abs(this.lateralOffset - m.laneOffsetX) < 0.82) {
        const pushSign = this.lateralOffset >= m.laneOffsetX ? 1 : -1;
        this.lateralOffset = THREE.MathUtils.clamp(
          this.lateralOffset + pushSign * 2.2 * dt,
          -phHalfW,
          phHalfW
        );
      }
    }

    // Update 6 Escort Motorcycles (3 front, 3 back; #0 chases any breakaway >= 14m!)
    const updatedRiderZs: number[] = [this.playerZ];
    for (let i = 0; i < bots.length; i++) updatedRiderZs.push(bots[i].z);
    const motoTargets = computeEscortMotorcycleTargets({
      countdownRemainingSec: 0,
      riderZs: updatedRiderZs,
      roadHalfWAtZ: getPhilippinesRoadHalfWidth,
    });
    this.world.updateEscortMotos?.(motoTargets, dt, true, this.elapsedSec);

    // Compute race standings (1..11) and breakaway gap
    let rank = 1;
    let leadZ = this.playerZ;
    let secondZ = Infinity;
    for (let i = 0; i < bots.length; i++) {
      if (bots[i].z < this.playerZ) rank += 1;
      if (bots[i].z < leadZ) {
        secondZ = leadZ;
        leadZ = bots[i].z;
      } else if (bots[i].z < secondZ) {
        secondZ = bots[i].z;
      }
    }
    this.raceRank = rank;
    this.raceTotalRiders = 1 + bots.length;
    this.breakawayGapMeters =
      secondZ < Infinity && secondZ - leadZ >= CRITERIUM_BREAKAWAY_GAP_M
        ? Number((secondZ - leadZ).toFixed(1))
        : 0;

    // Oncoming traffic (left side lanes ONLY during race): soft knock back or ragdoll on high-speed crash
    if (
      !isTrafficDisabledForMap('philippines-race', this.settings.disableTraffic) &&
      this.world.phVehicles &&
      this.playerRagdollTimer <= 0
    ) {
      const playerBox = {
        centerX: this.lateralOffset,
        z: this.playerZ,
        halfWidth: 0.35,
        halfLength: 0.86,
      };
      for (const v of this.world.phVehicles) {
        const box = {
          centerX: v.laneOffsetX,
          z: v.z,
          halfWidth: v.built.halfWidth * 0.88,
          halfLength: v.built.halfLength * 0.9,
        };
        const vehicleClearanceH = Math.max(1.15, (v.built.height || 1.55) * 0.88);
        if (
          v.bumpCooldown <= 0 &&
          this.verticalState.airClearanceM < vehicleClearanceH &&
          checkTrafficCollision(playerBox, box)
        ) {
          v.bumpCooldown = 1.0;
          const impactSpeed = Math.abs(this.speedMps);
          this.lateralOffset = Math.max(0.8, Math.min(phHalfW, v.laneOffsetX + v.built.halfWidth + 0.85));
          this.speedMps = Math.max(3.0, this.speedMps * 0.55);
          this.cameraTrauma = 0.65;
          if (evaluateWipeoutRagdollTrigger({ crashImpactSpeedMps: impactSpeed }).trigger) {
            this.triggerPlayerRagdoll(WIPEOUT_RAGDOLL_DURATION_SEC, 3.5);
            this.playerClashCooldown = 3.5;
          } else {
            this.audio.playCrash();
          }
        }
      }
    }

    this.phZone = getPhilippinesZoneName(this.playerZ);
    this.critLap = 1;

    this.world.updateAroundPlayer(this.playerZ, dt, true);
    this.world.updateParticles(dt);
    this.world.syncRaceBotsVisuals?.(dt, this.elapsedSec, true);

    this.score += ds * (1.2 + this.speedMps * 0.14) * (12 - this.raceRank);

    // Finish line check at 3600m!
    if (-this.playerZ >= CRITERIUM_RACE_DISTANCE) {
      this.audio.updateLoop(0, 0, false, false);
      this.phase = 'gameover';
      const rankBonus = (12 - this.raceRank) * 1500;
      const finalScore = Math.round(this.score + rankBonus);
      if (finalScore > this.bestScore) this.bestScore = finalScore;
      this.callbacks.onGameOver({
        distanceMeters: CRITERIUM_RACE_DISTANCE,
        topSpeedKmh: Math.round(this.topSpeedKmh),
        score: finalScore,
        bestScore: this.bestScore,
        nearMisses: this.nearMisses,
        skidPoints: Math.round(this.skidPoints),
        reason: 'finish',
        raceRank: this.raceRank,
        raceTotalRiders: this.raceTotalRiders,
        raceTimeSec: Number(this.raceElapsedSec.toFixed(1)),
      });
      return;
    }

    this.positionBikeOnRoad();
    const raceRagdoll = this.playerRagdollTimer > 0;
    this.bike.updateDrivetrain(
      this.frontWheelSpinAngle,
      this.rearWheelSpinAngle,
      this.crankAngle,
      this.steerAngle,
      this.elapsedSec,
      this.mtbShiftState.engagedCogIndex,
      this.mtbShiftState.shifterCogIndex,
      {
        isPedaling: !raceRagdoll && pedalingHeld,
        isStationary: Math.abs(this.speedMps) <= 0.2 && (raceRagdoll || !pedalingHeld),
        speedMps: this.speedMps,
        crankDelta: !raceRagdoll && pedalingHeld ? Math.abs(this.speedMps) * dt : 0,
        dt,
      }
    );
    const raceWindGust =
      this.sprintIntensity * THREE.MathUtils.clamp(Math.abs(this.speedMps) / 1.5, 0, 1);
    const raceHopPose = this.verticalState.isGrounded
      ? 0
      : THREE.MathUtils.clamp(this.verticalState.airClearanceM / 0.35, 0.25, 1);
    this.rider.updatePose({
      leftPedal: this.bike.leftPedalLocalPos,
      rightPedal: this.bike.rightPedalLocalPos,
      leftGrip: this.bike.leftGripLocalPos,
      rightGrip: this.bike.rightGripLocalPos,
      saddlePos: this.bike.saddleTopLocalPos,
      tuckAmount: this.tuckIntensity,
      sprintAmount: this.sprintIntensity,
      skidAmount: 0,
      brakeAmount: this.brakeIntensity,
      aeroAmount: this.raceAeroIntensity,
      windAmount: weatherRaceMod.windDuck01,
      windGustAmount: raceWindGust,
      hopAmount: raceHopPose,
      wheelieAmount: this.wheelieState.easedIntensity,
      dt,
      ragdollAmount: this.playerRagdollTimer > 0 ? 1 : 0,
      ragdollSeed: 2.15,
      isMtb: true,
      leanAngle: this.leanAngle,
      bikeRockAngle: this.bikeRockAngle,
      stopAmount: this.stopAndReverse.stopAmount,
      stopTiltAngle: this.stopAndReverse.bikeTiltAngle,
      reverseWalkAmount: this.stopAndReverse.reverseWalkAmount,
      reversePhase: this.stopAndReverse.reversePhase,
      sprintConfig: this.getActiveSprintConfig('mtb'),
      characterConfig: this.getActiveCharacterConfig(),
    });

    const effectiveRpm = !pedalingHeld || this.playerRagdollTimer > 0 ? 0 : currentRpm;
    this.audio.updateLoop(Math.abs(this.speedMps), effectiveRpm, false, true, {
      isMtb: true,
      isPedaling: pedalingHeld,
      isBraking: brakeHeld && this.speedMps > 0.25,
    });

    this.updateGameplayCamera(dt, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
  }

  private updateGameplayCamera(dt: number, speedKmh: number): void {
    const mapId = this.settings.mapId ?? 'mountain';
    const isSwissAlps = mapId === 'swiss-alps';
    const isWorldSpaceRoam = mapId === 'lcg3' || mapId === 'city' || isSwissAlps;
    const isFreeRoam = mapId === 'alleycat' || isWorldSpaceRoam;
    const isDragSprint = mapId === 'drag-sprint';
    const isPhilippines = mapId === 'philippines' || mapId === 'philippines-race';
    const preset = this.settings.cameraPreset;
    const userFov = THREE.MathUtils.clamp(this.settings.cameraFov ?? 62, 45, 95);
    const userDist = THREE.MathUtils.clamp(this.settings.cameraDistance ?? 3.25, 2.0, 4.8);
    const userHeight = THREE.MathUtils.clamp(this.settings.cameraHeight ?? 1.48, 0.8, 2.4);

    this.syncFirstPersonHeadVisibility();
    const desiredNear =
      preset === 'firstperson' || preset === 'chest' ? 0.04 : 0.15;
    if (Math.abs(this.camera.near - desiredNear) > 0.001) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    if (preset === 'freecam') {
      if (this.montageMode !== 'idle') {
        this.applyImmediateFreecamTransform();
        return;
      }

      const lookDir = _freecamLookDir
        .set(
          -Math.sin(this.freecamYaw) * Math.cos(this.freecamPitch),
          Math.sin(this.freecamPitch),
          -Math.cos(this.freecamYaw) * Math.cos(this.freecamPitch)
        )
        .normalize();
      const rightDir = _freecamRightDir
        .set(Math.cos(this.freecamYaw), 0, -Math.sin(this.freecamYaw))
        .normalize();

      const flySpeed = 18.0 * this.getFreecamSpeedMultiplier() * dt;
      if (this.freecamKeys.fwd) this.freecamPos.addScaledVector(lookDir, flySpeed);
      if (this.freecamKeys.back) this.freecamPos.addScaledVector(lookDir, -flySpeed);
      if (this.freecamKeys.right) this.freecamPos.addScaledVector(rightDir, flySpeed);
      if (this.freecamKeys.left) this.freecamPos.addScaledVector(rightDir, -flySpeed);
      if (this.freecamKeys.up) this.freecamPos.y += flySpeed;
      if (this.freecamKeys.down) this.freecamPos.y -= flySpeed;
      const anchor = this.freecamFollowTarget
        ? this.getFreecamAnchorWorld(_freecamAnchorWorld)
        : _freecamAnchorWorld.set(0, 0, 0);
      const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
      const minY = isPhilippines
        ? getPhilippinesElevationY(camWorld.z) + 0.45
        : isSwissAlps
        ? getSwissAlpsSurfaceY(camWorld.x, camWorld.z) + 0.45
        : (mapId === 'lcg3' || mapId === 'city') && this.world.getGroundHeightAt
        ? this.world.getGroundHeightAt(camWorld.x, camWorld.z, camWorld.y) + 0.45
        : isFreeRoam || isDragSprint
        ? 0.45
        : getRoadElevationY(camWorld.z) + 0.45;
      camWorld.y = THREE.MathUtils.clamp(camWorld.y, minY, minY + 120);
      this.freecamPos.y = this.freecamFollowTarget ? camWorld.y - anchor.y : camWorld.y;

      if (this.freecamKeys.zoomIn) this.nudgeFreecamZoom(1.45 * dt);
      if (this.freecamKeys.zoomOut) this.nudgeFreecamZoom(-1.45 * dt);
      const tiltStep = 95 * dt;
      if (this.freecamKeys.tiltRight) {
        this.freecamTilt += tiltStep;
        if (this.freecamTilt > 360) this.freecamTilt -= 360;
      }
      if (this.freecamKeys.tiltLeft) {
        this.freecamTilt -= tiltStep;
        if (this.freecamTilt < -360) this.freecamTilt += 360;
      }

      this.camera.position.copy(camWorld);
      _camTarget.copy(camWorld).addScaledVector(lookDir, 10);
      this.camera.lookAt(_camTarget);
      if (this.freecamTilt !== 0) {
        this.camera.rotateZ(THREE.MathUtils.degToRad(this.freecamTilt));
      }
      const freecamTargetFov = THREE.MathUtils.clamp(userFov / this.freecamZoom, 14, 96);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, freecamTargetFov, 10, dt);
      this.camera.updateProjectionMatrix();

      const sDist = clampShadowDistance(
        this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
      );
      const sunScale = Math.max(36, sDist * 1.05);
      this.sunLight.position.set(
        camWorld.x + sunScale * 0.56,
        camWorld.y + sunScale * 0.9,
        camWorld.z + sunScale * 0.38
      );
      this.sunLight.target.position.set(camWorld.x, camWorld.y - 4, camWorld.z);
      this.sunLight.target.updateMatrixWorld();
      this.world.syncCameraPosition?.(this.camera.position, dt);
      return;
    }

    const baseX = isFreeRoam
      ? this.roamX
      : isDragSprint
      ? this.lateralOffset
      : isPhilippines
      ? getPhilippinesRoadCenterX(this.playerZ) + this.lateralOffset
      : getRoadCenterX(this.playerZ) + this.lateralOffset;
    const baseSurfaceY =
      isWorldSpaceRoam
        ? this.roamY
        : isFreeRoam || isDragSprint
        ? 0.014
        : isPhilippines
        ? getPhilippinesElevationY(this.playerZ) + 0.025
        : getRoadElevationY(this.playerZ);
    const baseY =
      baseSurfaceY +
      (isDragSprint ? 0 : this.verticalState.airClearanceM - this.verticalState.landingCompressionM);
    const baseZ = isFreeRoam ? this.roamZ : this.playerZ;
    const yaw =
      isWorldSpaceRoam
        ? -this.bikeHeading
        : isFreeRoam || isDragSprint
        ? 0
        : isPhilippines
        ? getPhilippinesYawAngle(this.playerZ)
        : getRoadYawAngle(this.playerZ);
    const pitch =
      isWorldSpaceRoam
        ? THREE.MathUtils.clamp(Math.atan(this.roamGradePercent / 100), -0.35, 0.35)
        : isFreeRoam || isDragSprint
        ? 0
        : isPhilippines
        ? getPhilippinesPitchAngle(this.playerZ)
        : getRoadPitchAngle(this.playerZ);

    _bikeForward.set(-Math.sin(yaw), Math.sin(pitch), -Math.cos(yaw)).normalize();
    _roadRight.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    if (preset === 'firstperson' || preset === 'chest') {
      this.bikeAnchor.updateMatrixWorld(true);
      const isChest = preset === 'chest';
      if (isChest) {
        this.rider.chestAnchor.getWorldPosition(_fpvPos);
        this.rider.chestAnchor.getWorldQuaternion(_fpvHeadQuat);
        _fpvLookEuler.set(this.chestLookPitch, this.chestLookYaw, 0, 'YXZ');
      } else {
        this.rider.faceAnchor.getWorldPosition(_fpvPos);
        this.rider.faceAnchor.getWorldQuaternion(_fpvHeadQuat);
        _fpvLookEuler.set(this.fpvLookPitch, this.fpvLookYaw, 0, 'YXZ');
      }
      _fpvLookQuat.setFromEuler(_fpvLookEuler);
      this.camera.position.copy(_fpvPos);
      this.camera.quaternion.copy(_fpvHeadQuat).multiply(_fpvLookQuat);

      const userChestFov = this.settings.chestMountFov;
      const userFpvFov = this.settings.firstPersonFov;
      const povTargetFov = isChest
        ? clampChestMountFov(
            userChestFov !== undefined && userChestFov !== DEFAULT_SETTINGS.chestMountFov
              ? userChestFov
              : this.devCameraConfig.chest.fov
          )
        : clampFirstPersonFov(
            userFpvFov !== undefined && userFpvFov !== DEFAULT_SETTINGS.firstPersonFov
              ? userFpvFov
              : this.devCameraConfig.firstPerson.fov
          );
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, povTargetFov, 12, dt);
      this.camera.updateProjectionMatrix();

      if (this.cameraTrauma > 0) {
        this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.4);
        const shake = this.cameraTrauma * this.cameraTrauma * 0.04;
        this.camera.rotation.z += (Math.random() - 0.5) * shake;
        this.camera.rotation.x += (Math.random() - 0.5) * shake;
      }

      const sDist = clampShadowDistance(
        this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
      );
      const sunScale = mapId === 'swiss-alps' ? 12 : Math.max(36, sDist * 1.05);
      this.sunLight.position.set(
        baseX + sunScale * 0.56,
        baseY + sunScale * 0.9,
        baseZ + sunScale * 0.34
      );
      this.sunLight.target.position.set(
        baseX,
        baseY,
        mapId === 'swiss-alps' ? baseZ : baseZ - 12
      );
      this.sunLight.target.updateMatrixWorld();
      this.world.syncCameraPosition?.(this.camera.position, dt);
      return;
    }

    if (preset === 'cockpit') {
      _camDesired
        .set(baseX, baseY + 1.18, baseZ)
        .addScaledVector(_bikeForward, -0.04);
      _camTarget
        .set(baseX, baseY + 0.92, baseZ)
        .addScaledVector(_bikeForward, 14);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-18 * dt));
      this.camera.lookAt(_camTarget);
    } else if (preset === 'orbit') {
      const orbitDist = THREE.MathUtils.clamp(this.playOrbitDist, 1.75, 6.2);
      const totalYaw = yaw + this.playOrbitYaw;
      const cosP = Math.cos(this.playOrbitPitch);
      _camDesired.set(
        baseX + Math.sin(totalYaw) * cosP * orbitDist,
        Math.max(baseY + 0.22, baseY + 0.78 + Math.sin(this.playOrbitPitch) * orbitDist),
        baseZ + Math.cos(totalYaw) * cosP * orbitDist
      );
      _camTarget.set(baseX, baseY + 0.76, baseZ);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-14 * dt));
      this.camera.lookAt(_camTarget);
    } else if (preset === 'side') {
      const sideDist = mapId === 'alleycat' ? Math.min(userDist, ALLEYCAT_MAIN_HALF_W * 0.9) : userDist;
      _camDesired
        .set(baseX, baseY + userHeight * 0.68, baseZ)
        .addScaledVector(_roadRight, -sideDist * 0.76)
        .addScaledVector(_bikeForward, -sideDist * 0.48);
      _camTarget
        .set(baseX, baseY + 0.72, baseZ)
        .addScaledVector(_bikeForward, 1.35);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-12 * dt));
      this.camera.lookAt(_camTarget);
    } else {
      const isDragCountdown = isDragSprint && this.dragSprintState.stage === 'countdown';
      const distBack = isDragCountdown
        ? Math.max(3.85, userDist)
        : preset === 'low'
        ? userDist * 0.74
        : userDist;
      const heightUp = isDragCountdown
        ? Math.max(1.55, userHeight)
        : preset === 'low'
        ? userHeight * 0.72
        : userHeight;
      const sidePull = isDragSprint ? (isDragCountdown ? 1.15 : 0.65) : 0;
      _camDesired
        .set(baseX + sidePull, baseY + heightUp, baseZ)
        .addScaledVector(_bikeForward, -distBack);

      _camTarget
        .set(baseX + (isDragSprint ? 0.55 : 0), baseY + 0.85, baseZ)
        .addScaledVector(_bikeForward, isDragCountdown ? 3.5 : 8.5);

      this.camera.position.lerp(_camDesired, 1 - Math.exp(-11 * dt));
      this.camera.lookAt(_camTarget);
    }

    const speedFovKick = Math.min(12, Math.max(0, speedKmh - 30) * 0.25) + this.sprintIntensity * 3.5;
    const targetFov = THREE.MathUtils.clamp(userFov + speedFovKick, 45, 105);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();

    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.4);
      const shake = this.cameraTrauma * this.cameraTrauma * 0.04;
      this.camera.rotation.z += (Math.random() - 0.5) * shake;
      this.camera.rotation.x += (Math.random() - 0.5) * shake;
    }

    const sDist = clampShadowDistance(
      this.settings.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance
    );
    const sunScale = mapId === 'swiss-alps' ? 12 : Math.max(36, sDist * 1.05);
    this.sunLight.position.set(
      baseX + sunScale * 0.56,
      baseY + sunScale * 0.9,
      baseZ + sunScale * 0.34
    );
    this.sunLight.target.position.set(
      baseX,
      baseY,
      mapId === 'swiss-alps' ? baseZ : baseZ - 12
    );
    this.sunLight.target.updateMatrixWorld();
    this.world.syncCameraPosition?.(this.camera.position, dt);
  }

  private scheduleNextTick(): void {
    if (this.disposed || this.contextLost || this.renderingPaused) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.timerId = window.setTimeout(() => this.tick(), 250);
      return;
    }
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || gl.isContextLost?.() || !gl.fenceSync) {
      this.timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed || this.contextLost || gl.isContextLost?.()) {
        if (sync && !gl.isContextLost?.()) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.timerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(cb, 80);
      }
    };
    this.timerId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed || this.contextLost || this.renderingPaused) return;

    if (typeof document !== 'undefined' && document.hidden) {
      this.audio.updateLoop(0, 0, false, false);
      this.scheduleNextTick();
      return;
    }

    if (this.montageMode === 'recording') {
      this.scheduleNextTick();
      return;
    }

    const nowMs = performance.now();
    const rawFpsTarget = this.settings.fpsTarget ?? 120;
    const fpsTarget = this.isInIframe
      ? this.phase === 'title'
        ? 45
        : rawFpsTarget > 0
        ? Math.min(rawFpsTarget, 60)
        : 60
      : rawFpsTarget;
    if (!this.isSoftwareGl && fpsTarget > 0) {
      const targetFrameMs = 1000 / fpsTarget;
      if (nowMs + 1.2 < this.nextRenderMs) {
        this.scheduleNextTick();
        return;
      }
      if (nowMs - this.nextRenderMs > targetFrameMs * 2) {
        this.nextRenderMs = nowMs + targetFrameMs;
      } else {
        this.nextRenderMs += targetFrameMs;
      }
    }

    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.lastRenderMs = nowMs;

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.measuredFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Unclamped wall-clock FPS sampler for the developer FPS counter
    if (this.devFpsWindowStartMs === 0) {
      this.devFpsWindowStartMs = nowMs;
      this.devFpsFrames = 0;
    } else {
      this.devFpsFrames += 1;
      const wallElapsedMs = nowMs - this.devFpsWindowStartMs;
      if (wallElapsedMs >= 5000) {
        this.devFpsWindowStartMs = nowMs;
        this.devFpsFrames = 0;
      } else if (wallElapsedMs >= 250) {
        const devFps = Math.max(1, Math.round((this.devFpsFrames * 1000) / wallElapsedMs));
        this.callbacks.onFpsUpdate?.(devFps);
        this.devFpsWindowStartMs = nowMs;
        this.devFpsFrames = 0;
      }
    }

    let montagePreviewSampleThisFrame: { timeSec: number; totalDurationSec: number } | null =
      null;
    if (this.montageMode === 'preview') {
      this.montageTimeSec += rawDt;
      const sample = sampleMontageAtTime(
        this.montageKeyframes,
        this.montageTimeSec,
        this.montageTotalDurationSec
      );
      if (sample) {
        montagePreviewSampleThisFrame = {
          timeSec: sample.timeSec,
          totalDurationSec: sample.totalDurationSec,
        };
        this.freecamFollowTarget = Boolean(sample.followTarget);
        this.freecamPos.set(sample.x, sample.y, sample.z);
        this.freecamYaw = sample.yaw;
        this.freecamPitch = sample.pitch;
        this.freecamZoom = sample.zoom;
        this.freecamTilt = sample.tilt ?? 0;
        this.freecamDof = Math.max(0, Math.min(1, sample.dof ?? 0));
        if (sample.finished || nowMs - this.lastMontagePreviewEmitMs >= 40) {
          this.lastMontagePreviewEmitMs = nowMs;
          this.montagePreviewCallbacks?.onProgress?.(sample.timeSec, sample.totalDurationSec);
        }
        if (sample.finished) {
          const doneCb = this.montagePreviewCallbacks?.onComplete;
          this.montageMode = 'idle';
          this.montagePreviewCallbacks = null;
          doneCb?.();
        }
      } else {
        this.montageMode = 'idle';
        this.montagePreviewCallbacks = null;
      }
    }

    if (this.phase === 'title') {
      this.updateShowcasePose(rawDt);
    } else if (this.phase === 'loading') {
      this.audio.updateLoop(0, 0, false, false);
      this.scheduleNextTick();
      return;
    } else if (this.phase === 'playing') {
      if (this.orientationPaused) {
        this.audio.updateLoop(0, 0, false, false);
        this.physicsAccumulator = 0;
      } else if (montagePreviewSampleThisFrame) {
        const syncedReplayThisFrame = Boolean(this.replayPlaybackActive && this.replayRecordedClip);
        if (syncedReplayThisFrame) {
          this.syncReplayToMontageTime(
            montagePreviewSampleThisFrame.timeSec,
            montagePreviewSampleThisFrame.totalDurationSec,
            true,
            this.montageMode !== 'preview'
          );
        }
        this.world.updateParticles?.(rawDt);
        this.audio.updateLoop(0, 0, false, false);
        this.updateGameplayCamera(rawDt, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
        const activePreviewMap = this.settings.mapId ?? 'mountain';
        if (
          !syncedReplayThisFrame &&
          this.isFreecamActive() &&
          activePreviewMap !== 'lcg3' &&
          activePreviewMap !== 'city'
        ) {
          const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
          this.world.updateAroundPlayer(
            this.playerZ,
            0,
            false,
            camWorld.x,
            camWorld.z
          );
        }
      } else if (this.replayPlaybackActive && this.replayRecordedClip) {
        const prevPlaying = this.replayPlaying;
        const replayStep = stepIndependentReplayFrame({
          replayActive: true,
          replayPlaying: this.replayPlaying,
          currentTimeSec: this.replayTimeSec,
          durationSec: this.replayRecordedClip.durationSec,
          loop: this.replayLoop,
          dt: rawDt,
        });
        if (replayStep.didAdvance) {
          this.replayTimeSec = replayStep.nextTimeSec;
          this.replayPlaying = replayStep.nextPlaying;
          this.applyReplayAtTime(this.replayTimeSec);
          this.emitReplayPlaybackUpdate(prevPlaying !== this.replayPlaying);
        } else {
          this.world.updateParticles?.(rawDt);
        }
        this.audio.updateLoop(0, 0, false, false);
        this.updateGameplayCamera(rawDt, convertWorldMpsToDisplayKmh(Math.abs(this.speedMps)));
        const activeFreecamMap = this.settings.mapId ?? 'mountain';
        if (
          !replayStep.didAdvance &&
          this.isFreecamActive() &&
          activeFreecamMap !== 'lcg3' &&
          activeFreecamMap !== 'city'
        ) {
          const camWorld = this.getFreecamWorldPos(_freecamWorldPos);
          this.world.updateAroundPlayer(
            this.playerZ,
            0,
            false,
            camWorld.x,
            camWorld.z
          );
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer -= rawDt;
      } else {
        const FIXED_DT = 1 / 60;
        this.physicsAccumulator += rawDt;
        let substeps = 0;
        while (this.physicsAccumulator >= FIXED_DT && substeps < 3) {
          this.stepGameplayPhysics(FIXED_DT);
          this.physicsAccumulator -= FIXED_DT;
          substeps++;
          if (this.replayRecordState === 'recording') {
            if (this.phase !== 'playing') {
              this.finishGameplayClipRecording();
              break;
            }
            this.replayCaptureElapsedSec += FIXED_DT;
            this.replayCaptureFrames.push(
              this.captureCurrentReplayFrame(this.replayCaptureElapsedSec)
            );
            const reachedEnd = this.replayCaptureElapsedSec >= this.replayMaxDurationSec;
            const emitNow = performance.now();
            if (reachedEnd || emitNow - this.lastReplayRecordEmitMs >= 80) {
              this.lastReplayRecordEmitMs = emitNow;
              this.callbacks.onReplayRecordProgress?.(
                'recording',
                this.replayCaptureElapsedSec,
                this.replayMaxDurationSec
              );
            }
            if (reachedEnd) {
              this.finishGameplayClipRecording();
            }
          } else if (this.phase !== 'playing') {
            break;
          }
        }
      }
    } else {
      this.audio.updateLoop(0, 0, false, false);
      if (this.phase === 'paused') {
        this.emitMultiplayerStateIfNeeded(rawDt, true);
      }
    }

    const activeTickMap = this.settings.mapId ?? 'mountain';
    if ((activeTickMap === 'lcg3' || activeTickMap === 'city') && !this.lcg3WasReady) {
      const prog = this.world.getLoadProgress?.();
      if (prog?.ready) {
        this.lcg3WasReady = true;
        if (this.world.getGroundHeightAt) {
          this.roamY = this.world.getGroundHeightAt(this.roamX, this.roamZ, 0);
        }
        this.verticalState = createInitialBikeVerticalState(this.roamY);
        this.lastGroundSurfaceY = this.roamY;
        this.positionBikeOnRoad();
        if (activeTickMap === 'city' && this.multiplayerActive) {
          this.mpTimeSinceSendSec = 10;
          this.mpStateSyncAccumSec = 10;
          this.mpLastSentState = null;
          this.emitMultiplayerStateIfNeeded(0, true);
        }
        if (this.phase === 'playing') {
          this.emitHudTelemetry();
        }
      }
    }

    if (this.phase !== 'title') {
      this.world.syncCameraOcclusion?.(this.camera, rawDt, this.isSoftwareGl);
    }
    this.lastRawDtSec = rawDt;
    this.renderSceneSafe();

    this.hudEmitAccum += rawDt;
    const hudInterval = (this.settings.mapId ?? 'mountain') === 'drag-sprint' ? 0.016 : 0.1;
    if (this.phase === 'playing' && this.hudEmitAccum >= hudInterval) {
      this.hudEmitAccum = 0;
      this.emitHudTelemetry();
    }

    this.scheduleNextTick();
  }

  private emitHudTelemetry(): void {
    const isMtb = this.bikeConfig.category === 'mtb';
    const wheelRadius = this.getActiveWheelRadius();
    const gear = getGearOption(this.bikeConfig.gearRatioId);
    const chainringTeeth = isMtb ? this.bikeConfig.mtbChainringTeeth : gear.chainringTeeth;
    const cassetteTeeth = isMtb
      ? getMtbCogTeeth(this.mtbShiftState.engagedCogIndex)
      : gear.cogTeeth;
    const targetCassetteTeeth = isMtb
      ? getMtbCogTeeth(this.mtbShiftState.shifterCogIndex)
      : gear.cogTeeth;
    const mapId = this.settings.mapId ?? 'mountain';
    const isLcg3 = mapId === 'lcg3';
    const isCity = mapId === 'city';
    const isSwissAlps = mapId === 'swiss-alps';
    const isDragSprint = mapId === 'drag-sprint';
    const isFreeRoam = mapId === 'alleycat' || isLcg3 || isCity || isSwissAlps;
    const isRaceMode = mapId === 'philippines-race';
    const isPhilippines = mapId === 'philippines' || isRaceMode;
    const ds = this.dragSprintState;
    const pedalingActive = isDragSprint
      ? ds.stage === 'racing'
      : (this.input.pedal || this.input.sprint) && !this.input.skid && !this.input.backpedal;
    const cadenceScale = this.getSprintCadenceScale(
      this.bikeConfig.category,
      chainringTeeth,
      cassetteTeeth,
      wheelRadius
    );
    const rawRpm =
      computeCadenceRpm(Math.abs(this.speedMps), chainringTeeth, cassetteTeeth, wheelRadius) *
      cadenceScale;
    const cadenceRpm =
      (!isMtb && this.skidIntensity > 0.35) ||
      (isMtb && !pedalingActive) ||
      this.playerRagdollTimer > 0 ||
      this.stopAndReverse.stopAmount > 0.35 ||
      this.stopAndReverse.reverseWalkAmount > 0.35
        ? 0
        : Math.round(rawRpm);
    const gradePercent =
      isLcg3 || isCity || isSwissAlps
        ? Math.round(this.roamGradePercent)
        : isFreeRoam || isDragSprint
        ? 0
        : isPhilippines
        ? Math.round(getPhilippinesGradePercent(this.playerZ))
        : Math.round(getRoadGradePercent(this.playerZ));
    const timeMinutes = normalizeTimeMinutes(this.settings.timeMinutes ?? 840);
    const weather = this.settings.weather ?? 'clear';
    const loadProg = isLcg3 || isCity ? this.world.getLoadProgress?.() : undefined;

    this.callbacks.onHudUpdate({
      speedKmh: Math.round(convertWorldMpsToDisplayKmh(Math.abs(this.speedMps))),
      cadenceRpm,
      gradePercent,
      distanceMeters: isFreeRoam
        ? Math.round(this.roamDistanceMeters)
        : Math.max(0, Math.round(-this.playerZ)),
      score: Math.round(this.score),
      nearMisses: isDragSprint ? ds.perfectCount : this.nearMisses,
      comboMultiplier: this.comboMultiplier,
      isSkidding: !isMtb && this.skidIntensity > 0.35,
      skidType: !isMtb && this.skidIntensity > 0.35 ? this.skidType : 'none',
      isSprinting: this.isSprintingActive || this.sprintIntensity > 0.35,
      isPedaling: pedalingActive,
      fps: this.measuredFps,
      bikeCategory: this.bikeConfig.category,
      gearIndex: this.mtbShiftState.engagedCogIndex + 1,
      targetGearIndex: this.mtbShiftState.shifterCogIndex + 1,
      cassetteTeeth,
      targetCassetteTeeth,
      chainringTeeth,
      isBraking:
        (isMtb && this.brakeIntensity > 0.35) ||
        (!isMtb && this.input.backpedal && this.speedMps > 0.25),
      isReversing: this.speedMps < -0.15 || this.stopAndReverse.reverseWalkAmount > 0.25,
      isCoasting:
        isMtb && !pedalingActive && this.speedMps > 1.2 && !this.input.skid && !this.input.backpedal,
      stamina: Math.round(this.staminaState.stamina),
      staminaCooldown: this.staminaState.inCooldown,
      staminaRecoverySec: Number(this.staminaRemainingRecoverySec.toFixed(1)),
      staminaMaxCooldownSec: this.staminaCooldownSec,
      draftingActive: this.draftingResult.active,
      draftingVehicleLabel: this.draftingResult.label,
      draftingBonusPct: Math.round(this.draftingResult.dragReduction * 100),
      philippinesZone: isDragSprint
        ? 'Seaside 200m Strip'
        : isLcg3
        ? 'LCG3 Mega World'
        : isCity
        ? 'New York City'
        : isSwissAlps
        ? 'Göschenen · Schöllenen'
        : this.phZone,
      critLap: this.critLap,
      weather,
      timeMinutes,
      isNightLights: isNightLightsActive(timeMinutes),
      windIntensity01: this.windIntensity01,
      isWindDucking: this.isWindDucking,
      isSlowMoRagdoll: this.hitstopTimer > 0 || this.playerRagdollTimer > 0,
      isRaceMode,
      raceCountdownSec: Number(this.raceCountdownSec.toFixed(1)),
      raceRank: this.raceRank,
      raceTotalRiders: this.raceTotalRiders,
      raceRemainingMeters: Math.round(this.raceRemainingMeters),
      windSpeedKmh: this.raceWindSpeedKmh,
      windLabel: this.raceWindLabel,
      windExposed: this.raceWindExposed,
      aeroEligible: this.raceAeroEligible,
      aeroActive: this.raceAeroActive,
      finalBoostActive: this.raceFinalBoostActive,
      ragdollPenaltySec: Number(this.playerRagdollTimer.toFixed(1)),
      clashAlertSec: Number(this.clashAlertTimer.toFixed(1)),
      breakawayGapMeters: this.breakawayGapMeters,
      blockingActive: this.blockingAlertTimer > 0,
      worldLoading: Boolean(loadProg && !loadProg.ready),
      worldLoadProgress: loadProg ? loadProg.progress01 : 1,
      worldLoadStatus: loadProg ? loadProg.status : undefined,
      isDragSprint,
      dragStage: ds.stage,
      dragCountdownSec: Number(ds.countdownSec.toFixed(2)),
      dragFalseStarts: ds.falseStarts,
      dragMaxFalseStarts: DRAG_SPRINT_MAX_FALSE_STARTS,
      dragPenaltyBannerText: ds.penaltyBannerTimer > 0 ? ds.penaltyBannerText : '',
      dragPlayerDistMeters: Number(ds.playerDistMeters.toFixed(1)),
      dragOpponentDistMeters: Number(ds.opponentDistMeters.toFixed(1)),
      dragOpponentType: ds.opponentType,
      dragOpponentName: ds.opponentName,
      dragPromptSide: ds.activePrompt ? ds.activePrompt.side : null,
      dragPromptProgress01: ds.activePrompt ? ds.activePrompt.progress01 : 0,
      dragPromptId: ds.activePrompt ? ds.activePrompt.id : 0,
      dragPerfectCount: ds.perfectCount,
      dragGoodCount: ds.goodCount,
      dragMissCount: ds.missCount,
      dragStreak: ds.streak,
      dragLastJudgment: ds.lastJudgmentTimer > 0 ? ds.lastJudgment : null,
      dragHolderReleased: ds.holderReleased,
      freecamTilt: Math.round(this.freecamTilt),
      isAirborne: !isDragSprint && !this.verticalState.isGrounded && this.verticalState.airClearanceM > 0.05,
      hopCooldownSec: isDragSprint ? 0 : Number((this.verticalState.hopCooldownSec ?? 0).toFixed(1)),
      isWheelie: !isDragSprint && this.wheelieState.easedIntensity > 0.12,
      wheelieOutOfControl: !isDragSprint && this.wheelieState.isOutOfControl,
      wheelieAngleDeg: isDragSprint
        ? 0
        : Math.round(THREE.MathUtils.radToDeg(this.wheelieState.pitchRad)),
    });
  }

  public getLodStats(): LodFrameStats | null {
    return this.world.getLodStats?.() ?? null;
  }

  public async captureSnapshot(
    format: 'landscape' | 'portrait',
    dofOverride?: number,
    _portraitResolution: MontagePortraitResolution = '1080x1920'
  ): Promise<{ blob: Blob; filename: string }> {
    void _portraitResolution;
    // Always capture HD still photos: 1080x1920 for 9:16 portrait, 1920x1080 for 16:9 landscape
    const targetW = format === 'portrait' ? 1080 : 1920;
    const targetH = format === 'portrait' ? 1920 : 1080;

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create canvas context for capture.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const srcCanvas = this.renderer.domElement;
    if (this.montageMode === 'recording') {
      if (this.isFreecamActive()) {
        this.applyImmediateFreecamTransform();
      }
      this.renderSceneSafe(true, dofOverride);
      const srcW = srcCanvas.width;
      const srcH = srcCanvas.height;
      const targetRatio = targetW / targetH;
      const srcRatio = srcW / srcH;
      let dw = srcW;
      let dh = srcH;
      let dx = 0;
      let dy = 0;
      if (srcRatio > targetRatio) {
        dw = Math.round(srcH * targetRatio);
        dx = Math.round((srcW - dw) / 2);
      } else {
        dh = Math.round(srcW / targetRatio);
        dy = Math.round((srcH - dh) / 2);
      }
      ctx.drawImage(srcCanvas, dx, dy, dw, dh, 0, 0, targetW, targetH);
    } else {
      const viewW = Math.max(2, this.container.clientWidth);
      const viewH = Math.max(2, this.container.clientHeight);
      const gl = this.renderer.getContext();
      const maxTex = this.renderer.capabilities?.maxTextureSize || 4096;
      const maxRb = gl ? Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096 : 4096;
      const maxDim = Math.max(512, Math.min(maxTex, maxRb));
      const scale = Math.min(1, maxDim / Math.max(targetW, targetH));
      const glW = Math.max(2, Math.round((targetW * scale) / 2) * 2);
      const glH = Math.max(2, Math.round((targetH * scale) / 2) * 2);

      const prevAspect = this.camera.aspect;
      const prevFov = this.camera.fov;
      const prevRecTarget = this.recordingTargetAspect;
      const prevRecView = this.recordingViewportAspect;
      const targetRatio = targetW / targetH;
      const viewRatio = viewW / viewH;

      try {
        this.recordingTargetAspect = targetRatio;
        this.recordingViewportAspect = viewRatio;
        this.cityGraphics?.releaseTransientTargets();
        this.montageDofPass?.releaseTargets();
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(glW, glH, false);

        if (this.isFreecamActive()) {
          this.applyImmediateFreecamTransform();
        } else {
          this.camera.aspect = targetRatio;
          this.camera.fov = THREE.MathUtils.clamp(
            computeMatchedVerticalFov(prevFov, viewRatio, targetRatio),
            8,
            120
          );
          this.camera.updateProjectionMatrix();
        }
        this.world.syncCameraOcclusion?.(this.camera, 0, this.isSoftwareGl);
        this.renderSceneSafe(true, dofOverride);
        ctx.drawImage(srcCanvas, 0, 0, srcCanvas.width, srcCanvas.height, 0, 0, targetW, targetH);
      } finally {
        this.recordingTargetAspect = prevRecTarget;
        this.recordingViewportAspect = prevRecView;
        this.montageDofPass?.releaseTargets();
        this.cityGraphics?.releaseTransientTargets();
        this.camera.aspect = prevAspect;
        this.camera.fov = prevFov;
        this.camera.updateProjectionMatrix();
        if (!this.disposed) {
          this.applyQualityPixelRatio();
          this.lastResizeWidth = 0;
          this.lastResizeHeight = 0;
          this.handleResize();
          if (this.isFreecamActive()) {
            this.applyImmediateFreecamTransform();
          }
          if (!this.contextLost) {
            this.renderSceneSafe(true);
          }
        }
      }
    }

    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 6;
    ctx.fillText('BRAKELESS', 36, targetH - 40);
    ctx.restore();

    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          const b = blob ?? new Blob([], { type: 'image/png' });
          const filename = `brakeless-${format}-${Date.now()}.png`;
          resolve({ blob: b, filename });
        },
        'image/png',
        0.95
      );
    });
  }

  public setMultiplayerActive(active: boolean): void {
    this.multiplayerActive = active;
    this.mpLastSentState = null;
    this.mpTimeSinceSendSec = 10;
    this.mpStateSyncAccumSec = 10;
    if (!active) {
      this.clearMultiplayerPlayers();
    }
  }

  private disposeRemoteEntry(entry: {
    root: THREE.Group;
    lodMat: THREE.MeshStandardMaterial;
    nameSprite: THREE.Sprite;
    bike: BuiltTrackBike | ReturnType<typeof buildMtbBike>;
    rider: RiderRig;
  }): void {
    entry.bike.dispose();
    entry.rider.dispose();
    entry.lodMat.dispose();
    const spriteMat = entry.nameSprite.material as THREE.SpriteMaterial;
    spriteMat.map?.dispose();
    spriteMat.dispose();
    this.scene.remove(entry.root);
  }

  public clearMultiplayerPlayers(): void {
    for (const entry of this.remotePlayers.values()) {
      this.disposeRemoteEntry(entry);
    }
    this.remotePlayers.clear();
    this.remoteSortedScratch.length = 0;
  }

  public removeMultiplayerPlayer(clientId: string): void {
    const entry = this.remotePlayers.get(clientId);
    if (entry) {
      this.disposeRemoteEntry(entry);
      this.remotePlayers.delete(clientId);
    }
  }

  public syncMultiplayerPlayers(players: MultiplayerPlayerState[], selfClientId: string | null): void {
    if (!this.multiplayerActive) return;
    const validIds = new Set<string>();
    for (const p of players) {
      if (selfClientId && p.clientId === selfClientId) continue;
      validIds.add(p.clientId);
      this.upsertMultiplayerPlayer(p, selfClientId);
    }
    for (const existingId of [...this.remotePlayers.keys()]) {
      if (!validIds.has(existingId)) {
        this.removeMultiplayerPlayer(existingId);
      }
    }
  }

  public migrateMultiplayerPlayer(
    oldClientId: string,
    player: MultiplayerPlayerState,
    selfClientId: string | null
  ): void {
    if (!this.multiplayerActive || (selfClientId && player.clientId === selfClientId)) return;
    const existingOld = this.remotePlayers.get(oldClientId);
    if (existingOld && oldClientId !== player.clientId) {
      this.remotePlayers.delete(oldClientId);
      existingOld.clientId = player.clientId;
      existingOld.target = { ...player };
      this.remotePlayers.set(player.clientId, existingOld);
      return;
    }
    this.upsertMultiplayerPlayer(player, selfClientId);
  }

  public upsertMultiplayerPlayer(player: MultiplayerPlayerState, selfClientId: string | null): void {
    if (!this.multiplayerActive || (selfClientId && player.clientId === selfClientId)) return;
    let entry = this.remotePlayers.get(player.clientId);
    if (!entry) {
      const built = this.createRemoteCyclist(player);
      entry = {
        root: built.root,
        fullGroup: built.fullGroup,
        lodGroup: built.lodGroup,
        lodMat: built.lodMat,
        nameSprite: built.nameSprite,
        bike: built.bike,
        rider: built.rider,
        target: { ...player },
        current: { ...player },
        appearance: { ...player.appearance },
        clientId: player.clientId,
        distSq: 0,
      };
      this.remotePlayers.set(player.clientId, entry);
    } else {
      entry.target = { ...player };
    }
  }

  private createRemoteCyclist(player: MultiplayerPlayerState): {
    root: THREE.Group;
    fullGroup: THREE.Group;
    lodGroup: THREE.Group;
    lodMat: THREE.MeshStandardMaterial;
    nameSprite: THREE.Sprite;
    bike: BuiltTrackBike | ReturnType<typeof buildMtbBike>;
    rider: RiderRig;
  } {
    const root = new THREE.Group();
    const fullGroup = new THREE.Group();
    const lodGroup = new THREE.Group();

    const isMtb = player.appearance.category === 'mtb';
    const cfg: BikeConfig = {
      ...DEFAULT_BIKE_CONFIG,
      category: isMtb ? 'mtb' : 'fixie',
      frameset: (player.appearance.frameset as any) || 'tsunami-snm100',
      mtbFrameset: (player.appearance.mtbFrameset as any) || 'nandor-hardtail',
      frameColor: player.appearance.frameColor || '#dc2626',
      accentColor: player.appearance.accentColor || '#f59e0b',
      wheelset: (player.appearance.wheelset as any) || 'alloy-track',
      mtbWheelset: (player.appearance.mtbWheelset as any) || 'ffwd-carbon-mtb',
      handlebar: (player.appearance.handlebar as any) || 'dropbar-1',
      mtbHandlebar: (player.appearance.mtbHandlebar as any) || 'mtb-riser-760',
      rider: {
        ...DEFAULT_BIKE_CONFIG.rider,
        characterVariant:
          player.appearance.characterVariant === 'cyclist-1' ||
          player.appearance.characterVariant === 'cyclist-2' ||
          player.appearance.characterVariant === 'cyclist-3'
            ? player.appearance.characterVariant
            : 'default',
        jerseyId: (player.appearance.jerseyId as any) || 'apex-factory-red',
        helmetColor: player.appearance.helmetColor || '#f8fafc',
      },
    };

    const bike = isMtb
      ? buildMtbBike(cfg, this.textures)
      : (buildTrackBike(cfg, this.textures) as BuiltTrackBike | ReturnType<typeof buildMtbBike>);
    bike.framePivot.rotation.order = 'YXZ';
    const rider = buildRiderRig(cfg.accentColor, cfg.rider);
    bike.framePivot.add(rider.root);
    fullGroup.add(bike.root);
    applySmoothShading(fullGroup);

    if (!this.remoteLodFrameGeo) {
      this.remoteLodFrameGeo = new THREE.BoxGeometry(0.15, 0.7, 1.2);
    }
    if (!this.remoteLodRiderGeo) {
      this.remoteLodRiderGeo = new THREE.CapsuleGeometry(0.22, 0.75, 4, 8);
    }

    const lodMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.frameColor || '#dc2626'),
      roughness: 0.6,
      metalness: 0.2,
    });
    const frameBox = new THREE.Mesh(this.remoteLodFrameGeo, lodMat);
    frameBox.position.set(0, 0.65, 0);
    lodGroup.add(frameBox);
    const riderCapsule = new THREE.Mesh(this.remoteLodRiderGeo, lodMat);
    riderCapsule.position.set(0, 1.15, -0.1);
    lodGroup.add(riderCapsule);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.roundRect?.(4, 4, 248, 56, 12);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${player.name}${player.rankName ? ` · ${player.rankName}` : ''}`;
      ctx.fillText(label.slice(0, 24), 128, 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: texture, depthTest: false });
    const nameSprite = new THREE.Sprite(spriteMat);
    nameSprite.scale.set(1.8, 0.45, 1);
    nameSprite.position.set(0, 2.3, 0);

    root.add(fullGroup);
    root.add(lodGroup);
    root.add(nameSprite);
    root.visible = false;
    this.scene.add(root);

    return { root, fullGroup, lodGroup, lodMat, nameSprite, bike, rider };
  }

  private emitMultiplayerStateIfNeeded(dt: number, forceKeepalive = false): void {
    if (!this.multiplayerActive || (this.settings.mapId ?? 'mountain') !== 'city') return;
    if (!this.lcg3WasReady) return;

    this.mpStateSyncAccumSec += dt;
    this.mpTimeSinceSendSec += dt;

    if (!forceKeepalive && this.mpStateSyncAccumSec < 0.065) return;

    const q = (v: number): number => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);
    const nextState: MultiplayerPlayerTransform = {
      x: q(this.roamX),
      y: q(this.roamY),
      z: q(this.roamZ),
      heading: q(this.bikeHeading),
      speedMps: q(this.speedMps),
      crankAngle: q(this.crankAngle),
      wheelAngle: q(this.wheelSpinAngle),
      steerAngle: q(this.steerAngle),
      leanAngle: q(this.leanAngle),
      sprintAmount: q(this.sprintIntensity),
      isPedaling: Math.abs(this.speedMps) > 0.3,
      isSkidding: this.wasSkidding,
      wheeliePitchRad: q(this.wheelieState.pitchRad),
    };

    const prev = this.mpLastSentState;
    const moved =
      !prev ||
      Math.abs(nextState.x - prev.x) > 0.008 ||
      Math.abs(nextState.y - prev.y) > 0.008 ||
      Math.abs(nextState.z - prev.z) > 0.008 ||
      Math.abs(nextState.heading - prev.heading) > 0.005 ||
      Math.abs(nextState.speedMps - prev.speedMps) > 0.03 ||
      Math.abs(nextState.steerAngle - prev.steerAngle) > 0.01 ||
      Math.abs(nextState.leanAngle - prev.leanAngle) > 0.01 ||
      Math.abs(nextState.wheeliePitchRad - prev.wheeliePitchRad) > 0.01 ||
      nextState.isPedaling !== prev.isPedaling ||
      nextState.isSkidding !== prev.isSkidding;

    // When moving, sync up to ~15Hz; when AFK/paused, drop to 1Hz keepalive to save bandwidth
    if (!moved && this.mpTimeSinceSendSec < 1.0) {
      return;
    }

    this.mpStateSyncAccumSec = 0;
    this.mpTimeSinceSendSec = 0;
    this.mpLastSentState = nextState;
    this.callbacks.onMultiplayerStateSync?.(nextState);
  }

  private updateRemotePlayers(dt: number): void {
    if (!this.multiplayerActive || (this.settings.mapId ?? 'mountain') !== 'city') return;

    this.emitMultiplayerStateIfNeeded(dt, false);

    if (this.remotePlayers.size === 0) return;

    const alpha = 1 - Math.exp(-12 * dt);
    const lodMode = this.settings.multiplayerPlayerLod ?? DEFAULT_SETTINGS.multiplayerPlayerLod ?? 'moderate';

    const list = this.remoteSortedScratch;
    list.length = 0;
    for (const entry of this.remotePlayers.values()) {
      const dx = entry.current.x - this.roamX;
      const dz = entry.current.z - this.roamZ;
      entry.distSq = dx * dx + dz * dz;
      list.push(entry);
    }
    if (list.length > 1) {
      list.sort((a, b) => a.distSq - b.distSq);
    }

    for (let rank = 0; rank < list.length; rank++) {
      const entry = list[rank];
      const dxT = entry.target.x - entry.current.x;
      const dyT = entry.target.y - entry.current.y;
      const dzT = entry.target.z - entry.current.z;
      const distJumpSq = dxT * dxT + dzT * dzT;
      if (distJumpSq > 400) {
        entry.current.x = entry.target.x;
        entry.current.y = entry.target.y;
        entry.current.z = entry.target.z;
        entry.current.heading = entry.target.heading;
      } else {
        entry.current.x += dxT * alpha;
        entry.current.y += dyT * alpha;
        entry.current.z += dzT * alpha;
        const hDiff = Math.atan2(
          Math.sin(entry.target.heading - entry.current.heading),
          Math.cos(entry.target.heading - entry.current.heading)
        );
        entry.current.heading += hDiff * alpha;
      }
      entry.current.speedMps += (entry.target.speedMps - entry.current.speedMps) * alpha;
      entry.current.leanAngle += (entry.target.leanAngle - entry.current.leanAngle) * alpha;
      entry.current.wheeliePitchRad +=
        (entry.target.wheeliePitchRad - entry.current.wheeliePitchRad) * alpha;

      entry.root.position.set(entry.current.x, entry.current.y + 0.014, entry.current.z);
      entry.root.rotation.set(0, -entry.current.heading, 0, 'YXZ');

      const dx = entry.current.x - this.roamX;
      const dz = entry.current.z - this.roamZ;
      const distM = Math.hypot(dx, dz);

      const lodDistM = clampMultiplayerLodDistanceM(
        this.settings.multiplayerLodDistanceM,
        42
      );
      const tier = computeRemotePlayerLodTier({
        lodMode,
        distanceM: distM,
        rankByDistance: rank,
        lodDistanceMOverride: lodDistM,
      });

      if (tier === 'culled') {
        entry.root.visible = false;
        continue;
      }

      entry.root.visible = true;
      if (tier === 'full') {
        entry.fullGroup.visible = true;
        entry.lodGroup.visible = false;
        entry.nameSprite.visible = true;

        entry.bike.framePivot.rotation.set(
          -entry.current.wheeliePitchRad,
          0,
          entry.current.leanAngle
        );

        const remoteSpin = entry.target.wheelAngle || entry.current.x * 2.8 + entry.current.z * 2.8;
        entry.bike.updateDrivetrain(
          remoteSpin,
          remoteSpin,
          entry.target.crankAngle,
          entry.target.steerAngle,
          this.elapsedSec,
          undefined,
          undefined,
          {
            isPedaling: entry.target.isPedaling,
            isStationary: Math.abs(entry.target.speedMps) <= 0.2,
            speedMps: entry.target.speedMps,
            crankDelta: entry.target.speedMps * dt,
            dt,
          }
        );
        entry.rider.updatePose({
          leftPedal: entry.bike.leftPedalLocalPos,
          rightPedal: entry.bike.rightPedalLocalPos,
          leftGrip: entry.bike.leftGripLocalPos,
          rightGrip: entry.bike.rightGripLocalPos,
          saddlePos: entry.bike.saddleTopLocalPos,
          tuckAmount: entry.target.sprintAmount * 0.35,
          sprintAmount: entry.target.sprintAmount,
          skidAmount: entry.target.isSkidding ? 1 : 0,
          brakeAmount: 0,
          windAmount: 0,
          windGustAmount: 0,
          hopAmount: 0,
          wheelieAmount: Math.min(1, Math.abs(entry.current.wheeliePitchRad) * 1.4),
          dt,
          ragdollAmount: 0,
          leanAngle: entry.current.leanAngle,
        });
      } else {
        entry.fullGroup.visible = false;
        entry.lodGroup.visible = true;
        entry.nameSprite.visible = true;
      }
    }
  }

  public dispose(): void {
    this.activeLoadToken++;
    this.disposed = true;
    this.clearMultiplayerPlayers();
    this.remoteLodFrameGeo?.dispose();
    this.remoteLodFrameGeo = null;
    this.remoteLodRiderGeo?.dispose();
    this.remoteLodRiderGeo = null;
    for (const unsub of this.glbListenerUnsubs) {
      unsub();
    }
    this.glbListenerUnsubs = [];
    this.stopMontagePreview();
    this.cancelMontageRecording();
    cancelAnimationFrame(this.rafId);
    cancelAnimationFrame(this.resizeRafId);
    cancelAnimationFrame(this.modelRefreshRafId);
    clearTimeout(this.timerId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.onWebglContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebglContextRestored);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    this.audio.dispose();
    if (this.montageStandGroup) {
      this.bikeAnchor.remove(this.montageStandGroup);
    }
    for (const d of this.montageStandDisposables) {
      d.dispose();
    }
    this.bike.dispose();
    this.rider.dispose();
    this.world.dispose();
    if (this.builtMapId === 'lcg3') {
      releaseLcg3CachedAsset();
    } else if (this.builtMapId === 'city') {
      releaseCityCachedAsset();
    }
    this.workshop.dispose();
    this.textures.dispose();
    this.defaultRoomEnvTexture.dispose();
    this.cityGraphics?.dispose();
    this.cityGraphics = null;
    this.montageDofPass?.dispose();
    this.montageDofPass = null;
    this.hdriSkyboxMesh.geometry.dispose();
    this.hdriSkyboxMaterial.dispose();
    disposeRendererHdriCache(this.renderer);
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.renderer.dispose();
    dom.width = 0;
    dom.height = 0;
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
