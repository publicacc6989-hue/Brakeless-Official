import type { AccountBackupPayload } from './accountTypes.ts';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes.ts';
import type { BikeCategory, FitmentConfig, MapId } from './types.ts';

export const DEV_ACCOUNT_USERNAME = 'kaito';
export const DEV_ACCOUNT_CODE = 'CHUCKWRKS';
export const DEV_UPDATE_LOADING_MIN_MS = 10_000;

export type DevStudioTab =
  | 'modelling'
  | 'sprinting'
  | 'character'
  | 'autorig'
  | 'camera'
  | 'biketune'
  | 'hdri'
  | 'mapstudio'
  | 'typography'
  | 'earnings'
  | 'artworks'
  | 'availability'
  | 'admin'
  | 'version'
  | 'bad';

export type DevCatalogKind = 'bike' | 'part' | 'feature';

export interface DevTransform3D {
  pos: [number, number, number];
  rot: [number, number, number]; // degrees
  scale: [number, number, number];
}

export type DevImportedPartSlot =
  | 'frame'
  | 'fork'
  | 'handlebar'
  | 'stem'
  | 'frontWheel'
  | 'rearWheel'
  | 'crankset'
  | 'leftPedal'
  | 'rightPedal'
  | 'pedals'
  | 'saddle'
  | 'seatpost'
  | 'leftBrakeLever'
  | 'rightBrakeLever'
  | 'shifter'
  | 'accessory';

export interface DevMaterialTextureOverride {
  colorHex?: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  alphaTest?: number;
  transparent?: boolean;
  doubleSided?: boolean;
  normalScale?: number;
  displacementScale?: number;
  displacementBias?: number;
  mapDataUri?: string | null;
  alphaMapDataUri?: string | null;
  roughnessMapDataUri?: string | null;
  metalnessMapDataUri?: string | null;
  normalMapDataUri?: string | null;
  displacementMapDataUri?: string | null;
}

export type DevCustomPartCategory =
  | 'fork'
  | 'crankset'
  | 'pedals'
  | 'handlebar'
  | 'stem'
  | 'part';

export type DevOppositeSideMode = 'mirrorX' | 'rotateY180' | 'exact';

export interface DevImportedPartSpec {
  id: string;
  slot: DevImportedPartSlot;
  name: string;
  format: 'glb' | 'gltf' | 'obj';
  /** Base64 binary for GLB, or UTF-8 JSON/OBJ text for GLTF/OBJ (may be empty when payloadUrl is set) */
  payloadData: string;
  /** Optional server URL for large chunk-uploaded GLB/GLTF/OBJ assets */
  payloadUrl?: string;
  replaceStockSlot: boolean;
  /**
   * When true on a pedal import (`pedals`, `leftPedal`, or `rightPedal`), mounts this single
   * imported model onto BOTH counter-rotating left & right pedal crank mounts as one unified part.
   */
  duplicateBothSides?: boolean;
  /** Orientation mode for the opposite-side duplicate when `duplicateBothSides` is true (default `'mirrorX'`). */
  oppositeSideMode?: DevOppositeSideMode;
  /** Linked catalog entry ID in customParts / customWheelsets so multiple GLBs per slot become selectable parts */
  catalogPartId?: string;
  transform: DevTransform3D;
  subPartTransforms?: Record<string, DevTransform3D>;
  deletedSubParts?: string[];
  subPartSlots?: Record<string, DevImportedPartSlot>;
  materialOverrides?: Record<string, DevMaterialTextureOverride>;
}

export type DevCompatibilityCategoryKey =
  | 'wheelsets'
  | 'cranksets'
  | 'handlebars'
  | 'stems'
  | 'forks'
  | 'pedals'
  | 'customParts'
  | 'wheelSizes'
  | 'gearRatios'
  | 'tireStyles'
  | 'frameColors'
  | 'tsunamiColorways'
  | 'accentColors'
  | 'mtbPaintModes'
  | 'cockpitColors'
  | 'chainColors'
  | 'chainStyles'
  | 'chainSlacks';

export type DevCompatibilityMap = Partial<Record<DevCompatibilityCategoryKey, string[]>>;

export interface DevAudienceAvailability {
  dev: boolean;
  players: boolean;
}

export interface DevCustomBikeSpec {
  id: string;
  name: string;
  chassis: BikeCategory;
  description: string;
  baseFramesetId: string;
  frameColor: string;
  accentColor: string;
  available: boolean;
  /** In-game shop price set in Developer Studio (0 = Free) */
  price?: number;
  /** True when modifying an existing stock in-game bike rather than creating a new custom bike */
  isStockOverride?: boolean;
  fitment: Partial<FitmentConfig>;
  partTransforms: Partial<Record<DevImportedPartSlot, DevTransform3D>>;
  /** Optional per-part-variant transform overrides so swapped parts align cleanly in-game */
  variantTransforms?: Record<string, Partial<Record<DevImportedPartSlot, DevTransform3D>>>;
  deletedParts?: string[];
  /** When true, hides stock & catalog stems and disables the Stem tab (for frames with built-in stems) */
  disableStem?: boolean;
  /** When true, hides stock & catalog handlebars and disables the Handlebars tab (for frames with built-in bars) */
  disableHandlebar?: boolean;
  /** When true, hides the Finish tab in the customization menu for this bike */
  disableFinish?: boolean;
  /** When true, hides frame color / variant swatches in the Frames and Finish tabs for this bike */
  disableFrameColors?: boolean;
  /** Optional custom frame color variants created in Developer Studio for this bike */
  customFrameColorVariants?: Array<{ name: string; hex: string }>;
  importedParts: DevImportedPartSpec[];
  compatibleParts: DevCompatibilityMap;
  createdAt: string;
  updatedAt: string;
}

export interface DevAvailabilityItem {
  id: string;
  kind: DevCatalogKind;
  category: 'fixie' | 'mtb' | 'all';
  name: string;
  subtitle: string;
  available: boolean;
  availableForDev: boolean;
  availableForPlayers: boolean;
  price: number;
  stockLimit?: number | null;
  stockClaimed?: number;
  stockRemaining?: number | null;
  isDevCustom?: boolean;
  isStockModified?: boolean;
  devBikeId?: string;
}

export interface DevVersionRelease {
  id: string;
  version: string; // e.g. "1.0.0"
  bumpType: 'initial' | 'major' | 'minor';
  title: string;
  notes: string[];
  publishedAt: string;
  author: string;
}

export interface DevVersionState {
  currentVersion: string;
  releases: DevVersionRelease[];
}

export type DevHdriFormat = 'hdr' | 'exr' | 'png' | 'jpg' | 'webp';
export type DevHdriFogMode = 'horizon' | 'map' | 'off';

export interface DevMapHdriSpec {
  mapId: MapId;
  enabled: boolean;
  name: string;
  format: DevHdriFormat;
  /** Base64 binary (or data URI) when inline or hydrated for .brks export */
  payloadData: string;
  /** Server URL for chunk-uploaded HDR/EXR/image assets */
  payloadUrl?: string;
  envIntensity: number;
  backgroundIntensity: number;
  backgroundBlurriness: number;
  rotationDeg: number;
  exposure: number;
  useAsEnvironment: boolean;
  fogMode: DevHdriFogMode;
  updatedAt: string;
}

export interface DevCustomWheelsetSpec {
  id: string;
  name: string;
  chassis: BikeCategory;
  spec: string;
  rollBonus: number;
  gripBonus: number;
  available: boolean;
  price?: number;
  frontWheelPart: DevImportedPartSpec | null;
  rearWheelPart: DevImportedPartSpec | null;
  /** Manual transform for the excluded rear cog / cassette inside rearWheelSpinGroup */
  cogTransform: DevTransform3D;
  showCog?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DevCustomPartSpec {
  id: string;
  name: string;
  chassis: BikeCategory | 'all';
  slot: DevImportedPartSlot;
  category: DevCustomPartCategory;
  spec: string;
  available: boolean;
  price?: number;
  replaceStockSlot: boolean;
  part: DevImportedPartSpec;
  sourceBikeId?: string;
  createdAt: string;
  updatedAt: string;
}

export type DevSprintRigPointId =
  | 'hips'
  | 'torso'
  | 'head'
  | 'leftElbow'
  | 'rightElbow'
  | 'leftHand'
  | 'rightHand'
  | 'leftKnee'
  | 'rightKnee';

export interface DevSprintRigPoints {
  hips: [number, number, number];
  torso: [number, number, number];
  head: [number, number, number];
  leftElbow: [number, number, number];
  rightElbow: [number, number, number];
  leftHand: [number, number, number];
  rightHand: [number, number, number];
  leftKnee: [number, number, number];
  rightKnee: [number, number, number];
}

export interface DevSprintRigConfig {
  /** Multiplier for side-to-side bike sway aggressiveness during sprints (0..2.5) */
  swayAggressiveness: number;
  /** Multiplier for how fast the side-to-side sprint sway oscillates (0.25..2.0, default 1.0) */
  swaySpeed: number;
  /** Multiplier for rider hip/butt sway during sprinting (0..3.0, default 1.0) */
  buttSwayAmount: number;
  /** Extra spine curvature/bend rotation during sprinting in degrees (-60..60, default 0; negative bends downward, positive bends upward) */
  spineBendDeg: number;
  /** Spider-sprint forward/down lean & dynamic counter-sway intensity (0..2.0) */
  spiderLeanAmount: number;
  /** Extra forward pelvis/chest shift toward stem when sprinting (m, -0.25..0.35) */
  spiderForwardShift: number;
  /** Vertical chest/hip crouch drop during sprint (m, -0.2..0.25) */
  spiderHipDrop: number;
  /** Mirror bilateral constraint points (left/right elbows, hands, knees) across bike centerline (-X) */
  mirrorBilateral: boolean;
  /** Constraint point offsets in framePivot local space (meters) */
  points: DevSprintRigPoints;
  /** Extra sprint head rotation [pitchX, yawY, rollZ] in degrees (-85..85; negative pitch looks down) */
  headRotationDeg: [number, number, number];
  /** Target cadence RPM when riding at top sprint speed (0 = match stock gear ratio; 40..200 = explicit target RPM) */
  topSpeedCadenceRpm: number;
  updatedAt: string;
}

export type DevCameraPresetTarget = 'firstperson' | 'chest';

export interface DevCameraPoseConfig {
  /** Local position offset in meters relative to baseline camera mount ([X, Y, Z], -0.6..0.6) */
  pos: [number, number, number];
  /** Local YXZ Euler rotation offset in degrees ([Pitch, Yaw, Roll], -85..85) */
  rotDeg: [number, number, number];
  /** Camera vertical field of view in degrees (45..120) */
  fov: number;
}

export interface DevCameraRigConfig {
  firstPerson: DevCameraPoseConfig;
  chest: DevCameraPoseConfig;
  updatedAt: string;
}

export interface DevBikeTuneSpec {
  /** Frame key ('stock:tsunami-snm100', 'stock:elves-nandor', 'dev:<bikeId>', etc.) */
  frameKey: string;
  /** Tuned frame/frameset weight in kilograms (3.5..22.0 kg) */
  weightKg: number;
  /** Acceleration multiplier applied on top of weight physics (0.35..2.0, 1.0 = baseline) */
  accelFactor: number;
  /** Bunny-hop apex height in meters (0.15..2.20 m, default 0.65 m) */
  hopHeightM?: number;
  /** Target wheelie pitch angle in degrees (10..72 deg, default 36 deg) */
  wheelieAngleDeg?: number;
  updatedAt: string;
}

export interface DevCharacterRigConfig {
  /** Uniform overall character size multiplier (0.55..1.65, default 1.0) */
  overallScale: number;
  /** Torso vertical length multiplier (0.65..1.45, default 1.0) */
  torsoLengthScale: number;
  /** Torso side-to-side width multiplier (0.65..1.50, default 1.0) */
  torsoWidthScale: number;
  /** Torso front-to-back depth multiplier (0.65..1.50, default 1.0) */
  torsoDepthScale: number;
  /** Head scale multiplier (0.65..1.50, default 1.0) */
  headScale: number;
  /** Shoulder width multiplier (0.65..1.45, default 1.0) */
  shoulderWidthScale: number;
  /** Arm length multiplier (0.65..1.55, default 1.0) */
  armLengthScale: number;
  /** Arm thickness multiplier (0.65..1.50, default 1.0) */
  armThicknessScale: number;
  /** Leg length multiplier (0.65..1.60, default 1.0) */
  legLengthScale: number;
  /** Leg thickness multiplier (0.65..1.50, default 1.0) */
  legThicknessScale: number;
  /** Foot & shoe scale multiplier (0.55..1.50, default 1.0) */
  footScale: number;
  /** On-bike hip vertical offset in meters (-0.35..0.35, default 0) */
  hipHeightOffset: number;
  /** On-bike hip fore-aft offset (-Z forward, +Z back) in meters (-0.35..0.35, default 0) */
  hipForwardOffset: number;
  /** Extra forward/upright torso lean bias in degrees (-45..45, default 0) */
  torsoLeanBiasDeg: number;
  /** Spine curvature/bend rotation across waist and chest in degrees (-60..60, default 0; negative bends downward, positive bends upward) */
  spineBendDeg: number;
  /** Head vertical offset relative to the neck socket in meters (unrestricted, default 0) */
  headHeightOffset: number;
  /** Head fore-aft offset relative to the neck socket (-Z forward, +Z back) in meters (unrestricted, default 0) */
  headForwardOffset: number;
  /** Head left-right offset relative to the neck socket (-X left, +X right) in meters (unrestricted, default 0) */
  headSideOffset: number;
  /** Shoulder forward/back reach offset (-0.25..0.25, default 0) */
  shoulderForwardOffset: number;
  /** Hand fore-aft offset relative to bar grips (-Z forward, +Z back) (-0.25..0.25, default 0) */
  handReachOffset: number;
  /** Hand outward/inward width offset relative to bar grips (-0.20..0.20, default 0) */
  handSideOffset: number;
  /** Hand vertical offset relative to bar grips (-0.20..0.20, default 0) */
  handHeightOffset: number;
  /** Foot vertical offset relative to pedals (-0.20..0.20, default 0) */
  footHeightOffset: number;
  /** Foot fore-aft cleat offset relative to pedals (-0.20..0.20, default 0) */
  footForwardOffset: number;
  /** Knee outward flare pole offset (-0.25..0.25, default 0) */
  kneeOutwardOffset: number;
  /**
   * Optional independent fitment offsets applied when stopped/standing (blended by stationaryBlend).
   * When omitted, the stopped pose shares the riding offsets above for backwards compatibility.
   */
  stopOffsets?: DevCharacterStopOffsets;
  updatedAt: string;
}

export interface DevCharacterStopOffsets {
  hipHeightOffset: number;
  hipForwardOffset: number;
  hipSideOffset: number;
  torsoLeanBiasDeg: number;
  spineBendDeg: number;
  headHeightOffset: number;
  headForwardOffset: number;
  headSideOffset: number;
  handReachOffset: number;
  handSideOffset: number;
  handHeightOffset: number;
  footHeightOffset: number;
  footForwardOffset: number;
  kneeOutwardOffset: number;
}

export interface DevArtworkSpec {
  id: string;
  name: string;
  subtitle: string;
  path: string;
  createdAt: string;
}

export type DevFingerBoneName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export type DevCharacterJointKey =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'shoulderL'
  | 'elbowL'
  | 'wristL'
  | 'shoulderR'
  | 'elbowR'
  | 'wristR'
  | 'hipL'
  | 'kneeL'
  | 'ankleL'
  | 'hipR'
  | 'kneeR'
  | 'ankleR';

export interface DevFingerRigSpec {
  finger: DevFingerBoneName;
  side: 'L' | 'R';
  basePos: [number, number, number];
  tipPos: [number, number, number];
  curlDeg: number;
  spreadDeg: number;
}

export type DevClothingSlot =
  | 'top'
  | 'bottom'
  | 'helmet'
  | 'shoes'
  | 'gloves'
  | 'backpack'
  | 'accessory';

export interface DevClothingAttachment {
  id: string;
  name: string;
  slot: DevClothingSlot;
  format: 'glb' | 'gltf' | 'obj';
  payloadData: string;
  payloadUrl?: string;
  offset: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  autoGroupWithCharacter: boolean;
  bindToBones: boolean;
  visible: boolean;
}

export interface DevAutoRigCharacterSpec {
  id: string;
  name: string;
  format: 'glb' | 'gltf' | 'obj';
  payloadData: string;
  payloadUrl?: string;
  scale: number;
  rootOffset: [number, number, number];
  rootRotationDeg: [number, number, number];
  available: boolean;
  autoDetectedBones: string[];
  joints: Record<DevCharacterJointKey, [number, number, number]>;
  fingers: DevFingerRigSpec[];
  fingerCurlGrip: number;
  clothing: DevClothingAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface DevTypographyConfig {
  displayFont: string;
  bodyFont: string;
  monoFont: string;
  customFontCssUrl?: string;
  headingWeight: number;
  headingTrackingEm: number;
  uiScalePct: number;
  updatedAt: string;
}

export interface DevMapEarningRule {
  enabled: boolean;
  baseCash: number;
  cashPerKm: number;
  scoreMultiplier: number;
  winBonus: number;
  minDistanceM: number;
  maxPayout: number;
  requireFinish: boolean;
}

export type DevMapEarningsMap = Partial<Record<MapId, DevMapEarningRule>>;

export interface DevStudioState {
  version: number;
  availability: Record<string, DevAudienceAvailability>;
  pricing: Record<string, number>;
  stockLimits?: Record<string, number>;
  stockClaimed?: Record<string, number>;
  customBikes: DevCustomBikeSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  stockBikeOverrides: Record<string, DevCustomBikeSpec>;
  mapHdris: Partial<Record<MapId, DevMapHdriSpec>>;
  mapStudioScenes?: Partial<Record<MapId, MapStudioScene>>;
  mapStudioMeshes?: MapStudioMeshAsset[];
  mapStudioTextures?: MapStudioTextureAsset[];
  customArtworks: DevArtworkSpec[];
  autoRigCharacters?: DevAutoRigCharacterSpec[];
  typography?: DevTypographyConfig;
  mapEarnings?: DevMapEarningsMap;
  sprintConfig?: DevSprintRigConfig;
  mtbSprintConfig?: DevSprintRigConfig;
  sprintConfigs?: Record<string, DevSprintRigConfig>;
  characterConfig?: DevCharacterRigConfig;
  characterConfigs?: Record<string, DevCharacterRigConfig>;
  cameraConfig?: DevCameraRigConfig;
  bikeTunes?: Record<string, DevBikeTuneSpec>;
  versionState: DevVersionState;
  /** Autosaved active, present, and past player account backups (credentials, beta codes, owned items, cash, builds). Never exposed in DevPublicState. */
  accounts?: AccountBackupPayload[];
  updatedAt: string;
}

export interface DevPublicState {
  availability: Record<string, DevAudienceAvailability>;
  pricing: Record<string, number>;
  stockLimits?: Record<string, number>;
  stockClaimed?: Record<string, number>;
  customBikes: DevCustomBikeSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  stockBikeOverrides: Record<string, DevCustomBikeSpec>;
  mapHdris: Partial<Record<MapId, DevMapHdriSpec>>;
  mapStudioScenes?: Partial<Record<MapId, MapStudioScene>>;
  mapStudioMeshes?: MapStudioMeshAsset[];
  mapStudioTextures?: MapStudioTextureAsset[];
  customArtworks: DevArtworkSpec[];
  autoRigCharacters?: DevAutoRigCharacterSpec[];
  typography?: DevTypographyConfig;
  mapEarnings?: DevMapEarningsMap;
  sprintConfig?: DevSprintRigConfig;
  mtbSprintConfig?: DevSprintRigConfig;
  sprintConfigs?: Record<string, DevSprintRigConfig>;
  characterConfig?: DevCharacterRigConfig;
  characterConfigs?: Record<string, DevCharacterRigConfig>;
  cameraConfig?: DevCameraRigConfig;
  bikeTunes?: Record<string, DevBikeTuneSpec>;
  versionState: DevVersionState;
  catalogItems: DevAvailabilityItem[];
  updatedAt: string;
}

export type HandlebarPoseType = 'dropbar' | 'bullhorn' | 'straight';

