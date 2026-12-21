import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildTrackBike, BuiltTrackBike } from '../game/bikeBuilder';
import { GAME_ARTWORKS } from '../game/gameArtworks';
import { getFixieFrameGeometry, getMtbFrameGeometry } from '../game/chainMath';
import { onAnyCockpitModelReady } from '../game/cockpitModels';
import {
  applyDevPartTransformsToBuiltBike,
  applySubPartTransformToPivot,
  decodeBase64ToArrayBuffer,
  encodeArrayBufferToBase64,
  getDevImportedPartSubNodes,
  isPedalImportedSlot,
  onDevCustomModelReady,
  parseDevModelAsset,
  preloadDataUriTexture,
  preloadDevImportedPart,
  registerParsedDevModelTemplate,
  setPreviewCustomWheelset,
  setRegisteredDevBikeProfiles,
  transformForOppositePedalSide,
  transformSubPartForOppositeSide,
} from '../game/devCustomModels';
import {
  ActiveVariantPartConfig,
  applyDevBikeToBikeConfig,
  areCharacterStopOffsetsEqual,
  buildCatalogItems,
  buildCompoundVariantKey,
  buildEffectivePricingMap,
  bumpSemverVersion,
  cloneDevCameraRigConfig,
  cloneDevCharacterRigConfig,
  cloneDevCustomBikeSpec,
  cloneDevCustomWheelsetSpec,
  cloneDevSprintRigConfig,
  composeDevTransforms,
  createDefaultDevBikeTuneSpec,
  createDefaultDevCameraPoseConfig,
  createDefaultDevCameraRigConfig,
  createDefaultDevCharacterRigConfig,
  createDefaultDevCharacterStopOffsets,
  createDefaultDevSprintRigConfig,
  createIdentityDevTransform,
  createNewDevBikeSpec,
  createNewDevWheelsetSpec,
  createStockOverrideBikeSpec,
  DEFAULT_FRAME_TUNE_HOP_HEIGHT_M,
  DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  DEV_CHARACTER_DEFAULT_FRAME_KEY,
  DEV_SPRINT_DEFAULT_FRAME_KEY,
  extractStopOffsetsFromCharacterRig,
  formatCatalogPrice,
  formatVersionBadge,
  getBikeTuneFrameKeyForConfig,
  getCompatibilityOptionsForChassis,
  getCustomPartCatalogId,
  getCustomWheelsetCatalogId,
  getDevBikeEffectiveDeletedParts,
  getInGameStockBikeSeeds,
  getItemStockInfo,
  getPrimaryVariantKeyForSlot,
  getVariantKeysForConfig,
  hasCustomCharacterRigForFrame,
  hasCustomSprintRigForFrame,
  listAllTunableFrames,
  MAX_FRAME_TUNE_ACCEL,
  MAX_FRAME_TUNE_HOP_HEIGHT_M,
  MAX_FRAME_TUNE_WEIGHT_KG,
  MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  MIN_FRAME_TUNE_ACCEL,
  MIN_FRAME_TUNE_HOP_HEIGHT_M,
  MIN_FRAME_TUNE_WEIGHT_KG,
  MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG,
  mirrorAllSprintPointsFromSide,
  normalizeAudienceAvailability,
  normalizeCatalogPrice,
  normalizeDevBikeTuneSpec,
  normalizeDevBikeTunesMap,
  normalizeDevCameraPoseConfig,
  normalizeDevCameraRigConfig,
  normalizeDevCharacterRigConfig,
  normalizeDevCharacterRigConfigsMap,
  normalizeDevSprintRigConfig,
  normalizeDevTransform,
  normalizeStockLimitValue,
  normalizeStockLimitsMap,
  normalizeVariantRuleKey,
  resolveCatalogItemPrice,
  HANDLEBAR_POSE_TYPES,
  hasCustomCharacterRigForFrameAndBar,
  hasCustomSprintRigForFrameAndBar,
  makeHandlebarPoseRigKey,
  resolveCharacterRigConfigForFrame,
  resolveCharacterRigConfigForFrameAndBar,
  resolveDevBikeSlotTransforms,
  resolveFrameAccelFactor,
  resolveFrameHopHeightM,
  resolveFrameWeightKg,
  resolveFrameWheelieAngleDeg,
  resolveSprintRigConfigForFrame,
  resolveSprintRigConfigForFrameAndBar,
  updateSprintRigPointWithMirror,
} from '../game/devStudioMath';
import { DEV_UPDATE_LOADING_MIN_MS } from '../game/devStudioTypes';
import type {
  DevAudienceAvailability,
  DevBikeTuneSpec,
  DevCameraPoseConfig,
  DevCameraPresetTarget,
  DevCameraRigConfig,
  DevCatalogKind,
  DevCharacterRigConfig,
  DevCharacterStopOffsets,
  DevCompatibilityCategoryKey,
  DevCustomBikeSpec,
  DevCustomPartSpec,
  DevCustomWheelsetSpec,
  DevImportedPartSlot,
  DevImportedPartSpec,
  DevMapHdriSpec,
  DevMaterialTextureOverride,
  DevOppositeSideMode,
  DevPublicState,
  DevSprintRigConfig,
  DevSprintRigPointId,
  DevStudioState,
  DevStudioTab,
  HandlebarPoseType,
  DevTransform3D,
} from '../game/devStudioTypes';
import type { AccountBackupPayload, PlayerAccountPublic } from '../game/accountTypes';
import { loadSavedDeviceAccounts } from '../game/deviceAccountStorage';
import { beginFullscreenPopupGuard, triggerProtectedDownload } from '../game/fullscreen';
import { onAnyMtbModelReady } from '../game/mtbModels';
import {
  advanceFixieSwayPhase,
  clampChestMountFov,
  clampFirstPersonFov,
  computeEffectiveBikeAccelScale,
  computeSprintSwayTarget,
  computeWheeliePivotOffset,
} from '../game/rideMath';
import { solveStandMountTransform } from '../game/roadMath';
import { disposeRendererHdriCache } from '../game/devHdriSky';
import { createProceduralTextures } from '../game/textures';
import { measureBuiltBikeTireMetrics } from '../game/tireContact';
import { onTsunamiGlbReady } from '../game/tsunamiGlb';
import { JAYJO_REST_METRICS, onJayJoGlbReady } from '../game/jayjoCharacterGlb';
import {
  ALL_MTB_FRAMESETS,
  BikeCategory,
  BikeConfig,
  CableEndKey,
  CRANKSETS,
  DEFAULT_BIKE_CONFIG,
  DEFAULT_ELVES_NANDOR_FITMENT,
  DEFAULT_FITMENT,
  DEFAULT_FIXIE_STOCK_CONFIG,
  DEFAULT_MTB_STOCK_CONFIG,
  DEFAULT_TSUNAMI_FITMENT,
  FitmentConfig,
  FRAMESETS,
  FramesetId,
  HANDLEBARS,
  MAPS,
  MapId,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_HANDLEBARS,
  MTB_WHEELSETS,
  MTB_WHEEL_SIZES,
  PEDAL_STYLES,
  STEMS,
  WHEELSETS,
} from '../game/types';
import { createRearHubBikeStand } from '../game/workshopBuilder';
import { buildRiderRig, RiderRig } from '../game/riderRig';
import { DevAdminPanel } from './DevAdminPanel';
import { DevHdriStudioPanel } from './DevHdriStudioPanel';
import { DevStudioAutoRigPanel } from './DevStudioAutoRigPanel';
import { DevStudioEarningsPanel } from './DevStudioEarningsPanel';
import { DevStudioTypographyPanel } from './DevStudioTypographyPanel';
import { MapBuildingStudio } from './MapBuildingStudio';
import { PrecisionNumberInput } from './PrecisionNumberInput';
import { DevStudioBadTab } from './DevStudioBadTab';
import {
  createDefaultMaintenanceState,
  type MaintenanceHoldState,
} from '../game/maintenanceTypes';
import { getCloudAdminEmail } from '../firebase';

interface DeveloperStudioModalProps {
  authToken: string | null;
  secondCode: string;
  initialStudioState: DevStudioState;
  onStudioStateSync: (studioState: DevStudioState, publicState: DevPublicState) => void;
  onFlushActiveAccount?: () => Promise<void>;
  onAccountDataRestored?: (payload?: {
    account?: PlayerAccountPublic;
    accountBackup?: AccountBackupPayload;
  }) => void;
  onAdminSelfUpdated?: (account: PlayerAccountPublic) => void;
  onTriggerGlobalGameUpdate: (minLoadingMs: number, publicState: DevPublicState) => void;
  cloudConfigured?: boolean;
  cloudAdminConnected?: boolean;
  cloudUserEmail?: string | null;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error' | 'quota';
  cloudSyncMessage?: string | null;
  onConnectGoogleCloud?: () => void;
  onForceCloudSync?: () => void;
  maintenanceState?: MaintenanceHoldState;
  onMaintenanceStateChange?: (next: MaintenanceHoldState) => void;
  onWipeCloudMeshes?: () => Promise<{ deletedItems: number } | null>;
  onClearLocalCache?: () => Promise<void>;
  onPlayersChanged?: () => void;
  onClose: () => void;
}

type StudioSlotTarget =
  | { kind: 'slot'; slot: Exclude<DevImportedPartSlot, 'accessory'> }
  | { kind: 'forkPivot' }
  | { kind: 'cableEnd'; key: CableEndKey }
  | { kind: 'imported'; partId: string }
  | { kind: 'importedSub'; partId: string; subNodeId: string };

type CenterPopup = 'none' | 'new-bike' | 'import-part' | 'bike-list';
type EditTransformScope = 'bike' | 'variant' | 'condition' | 'pair';

const CABLE_END_OPTIONS: Array<{ key: CableEndKey; label: string }> = [
  { key: 'frontCableStart', label: 'Front Brake Start' },
  { key: 'frontCableEnd', label: 'Front Brake End' },
  { key: 'rearBrakeHeadStart', label: 'Rear Head Start' },
  { key: 'rearBrakeHeadEnd', label: 'Rear Head End' },
  { key: 'rearBrakeTailStart', label: 'Rear Tail Start' },
  { key: 'rearBrakeTailEnd', label: 'Rear Tail End' },
  { key: 'shiftHeadStart', label: 'Shift Start' },
  { key: 'shiftHeadEnd', label: 'Shift End' },
  { key: 'shiftTailStart', label: 'Derailleur Start' },
  { key: 'shiftTailEnd', label: 'Derailleur End' },
];

const BASE_SLOT_OPTIONS: Array<{ slot: Exclude<DevImportedPartSlot, 'accessory'>; label: string }> = [
  { slot: 'frame', label: 'Frame' },
  { slot: 'fork', label: 'Fork' },
  { slot: 'stem', label: 'Stem' },
  { slot: 'handlebar', label: 'Handlebar' },
  { slot: 'frontWheel', label: 'Front Wheel' },
  { slot: 'rearWheel', label: 'Rear Wheel' },
  { slot: 'crankset', label: 'Crankset' },
  { slot: 'leftPedal', label: 'L. Pedal' },
  { slot: 'rightPedal', label: 'R. Pedal' },
  { slot: 'saddle', label: 'Saddle' },
  { slot: 'seatpost', label: 'Seatpost' },
];

const MTB_EXTRA_SLOT_OPTIONS: Array<{ slot: Exclude<DevImportedPartSlot, 'accessory'>; label: string }> = [
  { slot: 'leftBrakeLever', label: 'L. Lever' },
  { slot: 'rightBrakeLever', label: 'R. Lever' },
  { slot: 'shifter', label: 'Shifter' },
];

const SLOT_OPTIONS: Array<{ slot: Exclude<DevImportedPartSlot, 'accessory'>; label: string }> = [
  ...BASE_SLOT_OPTIONS,
  ...MTB_EXTRA_SLOT_OPTIONS,
  { slot: 'pedals', label: 'Pedals (Both)' },
];

const IMPORT_SLOT_OPTIONS: Array<{ slot: DevImportedPartSlot; label: string }> = [
  { slot: 'frame', label: 'Frame' },
  { slot: 'fork', label: 'Fork' },
  { slot: 'stem', label: 'Stem' },
  { slot: 'handlebar', label: 'Handlebar' },
  { slot: 'frontWheel', label: 'Front Wheel' },
  { slot: 'rearWheel', label: 'Rear Wheel' },
  { slot: 'crankset', label: 'Crankset' },
  { slot: 'leftPedal', label: 'Left Pedal (Single Side)' },
  { slot: 'rightPedal', label: 'Right Pedal (Single Side)' },
  { slot: 'pedals', label: 'Pedals (Both Sides · 1 Asset)' },
  { slot: 'saddle', label: 'Saddle' },
  { slot: 'seatpost', label: 'Seatpost' },
  ...MTB_EXTRA_SLOT_OPTIONS,
  { slot: 'accessory', label: 'Accessory (Frame Pivot)' },
];

const FITMENT_POS_KEYS: Partial<
  Record<
    Exclude<DevImportedPartSlot, 'accessory'>,
    [keyof FitmentConfig, keyof FitmentConfig, keyof FitmentConfig]
  >
> = {
  frame: ['frameX', 'frameY', 'frameZ'],
  fork: ['forkX', 'forkY', 'forkZ'],
  stem: ['stemX', 'stemY', 'stemZ'],
  handlebar: ['handlebarX', 'handlebarY', 'handlebarZ'],
  frontWheel: ['frontWheelX', 'frontWheelY', 'frontWheelZ'],
  rearWheel: ['rearWheelX', 'rearWheelY', 'rearWheelZ'],
  crankset: ['crankX', 'crankY', 'crankZ'],
  saddle: ['saddleX', 'saddleY', 'saddleZ'],
  seatpost: ['seatpostBaseX', 'seatpostBaseY', 'seatpostBaseZ'],
  leftBrakeLever: ['leftBrakeLeverX', 'leftBrakeLeverY', 'leftBrakeLeverZ'],
  rightBrakeLever: ['rightBrakeLeverX', 'rightBrakeLeverY', 'rightBrakeLeverZ'],
  shifter: ['shifterX', 'shifterY', 'shifterZ'],
};

const CLAMPED_FITMENT_SLOTS = new Set<Exclude<DevImportedPartSlot, 'accessory'>>([
  'frame',
  'frontWheel',
  'rearWheel',
  'saddle',
  'seatpost',
  'stem',
]);

const SPRINT_POINT_META: Array<{
  id: DevSprintRigPointId;
  label: string;
  short: string;
  color: number;
  dotClass: string;
  group: 'spine' | 'left' | 'right';
}> = [
  { id: 'hips', label: 'Hips / Pelvis', short: 'Hips', color: 0xf59e0b, dotClass: 'bg-amber-400', group: 'spine' },
  { id: 'torso', label: 'Torso / Chest', short: 'Torso', color: 0xfbbf24, dotClass: 'bg-amber-300', group: 'spine' },
  { id: 'head', label: 'Head / Helmet', short: 'Head', color: 0xfde047, dotClass: 'bg-yellow-300', group: 'spine' },
  { id: 'leftElbow', label: 'Left Elbow', short: 'L. Elbow', color: 0x38bdf8, dotClass: 'bg-sky-400', group: 'left' },
  { id: 'rightElbow', label: 'Right Elbow', short: 'R. Elbow', color: 0xf43f5e, dotClass: 'bg-rose-400', group: 'right' },
  { id: 'leftHand', label: 'Left Hand', short: 'L. Hand', color: 0x06b6d4, dotClass: 'bg-cyan-400', group: 'left' },
  { id: 'rightHand', label: 'Right Hand', short: 'R. Hand', color: 0xfb7185, dotClass: 'bg-rose-300', group: 'right' },
  { id: 'leftKnee', label: 'Left Knee', short: 'L. Knee', color: 0x10b981, dotClass: 'bg-emerald-400', group: 'left' },
  { id: 'rightKnee', label: 'Right Knee', short: 'R. Knee', color: 0xa855f7, dotClass: 'bg-purple-400', group: 'right' },
];

function computeClampedSprintHandleOffset(
  pid: DevSprintRigPointId,
  objPos: THREE.Vector3,
  rider: RiderRig,
  overallScale: number
): [number, number, number] {
  const clampN = (v: number, lim = 0.6) =>
    Math.max(-lim, Math.min(lim, Number.isFinite(v) ? Number(v.toFixed(3)) : 0));

  // Head moves freely in any direction relative to its anchor
  if (pid === 'head') {
    const base = rider.baseAnchors.head;
    const ox = clampN(objPos.x - base.x, 10);
    const oy = clampN(objPos.y - base.y, 10);
    const oz = clampN(objPos.z - base.z, 10);
    objPos.set(base.x + ox, base.y + oy, base.z + oz);
    return [ox, oy, oz];
  }

  // Torso point moves along fixed chest radius around hips so spine rotates without stretching
  if (pid === 'torso') {
    const hips = rider.joints.hips;
    const base = rider.baseAnchors.torso;
    const dx = objPos.x - hips.x;
    const dy = objPos.y - hips.y;
    const dz = objPos.z - hips.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const fixedRadius = 0.36 * overallScale;
    objPos.set(
      hips.x + (dx / len) * fixedRadius,
      hips.y + (dy / len) * fixedRadius,
      hips.z + (dz / len) * fixedRadius
    );
    return [
      clampN(objPos.x - base.x),
      clampN(objPos.y - base.y),
      clampN(objPos.z - base.z),
    ];
  }

  // Left / Right Hand offsets clamp strictly within natural non-stretching arm span around shoulder
  if (pid === 'leftHand' || pid === 'rightHand') {
    const shoulder = pid === 'leftHand' ? rider.joints.shoulderL : rider.joints.shoulderR;
    const base = rider.baseAnchors[pid];
    const maxArmReach =
      (JAYJO_REST_METRICS.upperArmLen + JAYJO_REST_METRICS.forearmLen) * overallScale * 0.985;
    const minArmReach =
      Math.abs(JAYJO_REST_METRICS.upperArmLen - JAYJO_REST_METRICS.forearmLen) * overallScale + 0.03;
    const dx = objPos.x - shoulder.x;
    const dy = objPos.y - shoulder.y;
    const dz = objPos.z - shoulder.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const clampedDist = Math.max(minArmReach, Math.min(maxArmReach, dist));
    if (Math.abs(clampedDist - dist) > 1e-4) {
      objPos.set(
        shoulder.x + (dx / dist) * clampedDist,
        shoulder.y + (dy / dist) * clampedDist,
        shoulder.z + (dz / dist) * clampedDist
      );
    }
    return [
      clampN(objPos.x - base.x),
      clampN(objPos.y - base.y),
      clampN(objPos.z - base.z),
    ];
  }

  // Elbows & knees control IK bend direction only (bounded offset, zero limb stretching)
  const base = rider.baseAnchors[pid];
  const offLim = pid === 'hips' ? 0.45 : 0.35;
  const ox = clampN(objPos.x - base.x, offLim);
  const oy = clampN(objPos.y - base.y, offLim);
  const oz = clampN(objPos.z - base.z, offLim);
  objPos.set(base.x + ox, base.y + oy, base.z + oz);
  return [ox, oy, oz];
}

function splitSlotPosForDraft(
  slot: Exclude<DevImportedPartSlot, 'accessory'>,
  totalPos: number
): { fitVal: number; extraVal: number } {
  const clampedTotal = Math.max(-2, Math.min(2, Number(totalPos.toFixed(3))));
  if (!CLAMPED_FITMENT_SLOTS.has(slot)) {
    return { fitVal: clampedTotal, extraVal: 0 };
  }
  const fitVal = Math.max(-0.25, Math.min(0.25, clampedTotal));
  const extraVal = Number((clampedTotal - fitVal).toFixed(3));
  return { fitVal, extraVal };
}

function buildChassisGuidesGroup(chassis: BikeCategory): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const group = new THREE.Group();
  group.name = 'DevChassisGuides';

  const geo = chassis === 'mtb' ? getMtbFrameGeometry('elves-nandor') : getFixieFrameGeometry('tsunami-snm100');
  const mtbGeo = chassis === 'mtb' ? getMtbFrameGeometry('elves-nandor') : null;
  const crankLength = mtbGeo ? mtbGeo.crankLength : 0.165;
  const chainLineX = mtbGeo ? mtbGeo.chainLineX : 0.044;
  const pedalStanceX = mtbGeo ? mtbGeo.pedalStanceX : 0.088;

  // 1. Reference Chainring + Crank Arms + Pedals Chassis Guide (amber translucent/semi-opaque)
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.4,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const forkGuideMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.25,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  disposables.push(ringMat, forkGuideMat);

  const ringRadius = chassis === 'mtb' ? 0.08 : 0.105;
  const ringGeo = new THREE.TorusGeometry(ringRadius, 0.0085, 10, 32);
  ringGeo.rotateY(Math.PI / 2);
  const armGeo = new THREE.BoxGeometry(0.014, 0.022, crankLength);
  const pedalGeo = new THREE.BoxGeometry(0.075, 0.018, 0.068);
  const axleStubGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.11, 12);
  axleStubGeo.rotateZ(Math.PI / 2);
  disposables.push(ringGeo, armGeo, pedalGeo, axleStubGeo);

  const chainringGuide = new THREE.Group();
  chainringGuide.position.set(0, geo.bbY, geo.bbZ);

  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.x = chainLineX;
  const bbAxle = new THREE.Mesh(axleStubGeo, ringMat);

  const armR = new THREE.Mesh(armGeo, ringMat);
  armR.position.set(chainLineX + 0.022, 0, -crankLength * 0.5);
  const pedalR = new THREE.Mesh(pedalGeo, ringMat);
  pedalR.position.set(pedalStanceX, 0, -crankLength);

  const armL = new THREE.Mesh(armGeo, ringMat);
  armL.position.set(-(chainLineX + 0.022), 0, crankLength * 0.5);
  const pedalL = new THREE.Mesh(pedalGeo, ringMat);
  pedalL.position.set(-pedalStanceX, 0, crankLength);

  chainringGuide.add(ringMesh, bbAxle, armR, pedalR, armL, pedalL);
  group.add(chainringGuide);

  // 2. Semi-transparent ("kind of opaque") Steering Fork Guide showing steering axis + crown + blades
  const headTop = new THREE.Vector3(0, geo.headTopY, geo.headTopZ);
  const headBot = new THREE.Vector3(0, geo.headBotY, geo.headBotZ);
  const steererVec = new THREE.Vector3().subVectors(headTop, headBot);
  const steererDir = steererVec.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);

  const makeCylinderBetween = (a: THREE.Vector3, b: THREE.Vector3, rad: number) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.01, dir.length());
    const cGeo = new THREE.CylinderGeometry(rad, rad * 0.9, len, 12);
    disposables.push(cGeo);
    const mesh = new THREE.Mesh(cGeo, forkGuideMat);
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    return mesh;
  };

  const steererTopExt = headTop.clone().addScaledVector(steererDir, 0.12);
  const steererBotExt = headBot.clone().addScaledVector(steererDir, -0.04);
  const steererGuide = makeCylinderBetween(steererBotExt, steererTopExt, 0.0175);

  const crownL = new THREE.Vector3(-0.056, geo.headBotY - 0.02, geo.headBotZ - 0.012);
  const crownR = new THREE.Vector3(0.056, geo.headBotY - 0.02, geo.headBotZ - 0.012);
  const dropL = new THREE.Vector3(-0.056, geo.axleY, geo.frontAxleZ);
  const dropR = new THREE.Vector3(0.056, geo.axleY, geo.frontAxleZ);

  const crownBar = makeCylinderBetween(crownL, crownR, 0.015);
  const bladeL = makeCylinderBetween(crownL, dropL, 0.0145);
  const bladeR = makeCylinderBetween(crownR, dropR, 0.0145);
  const frontAxleGuide = makeCylinderBetween(dropL, dropR, 0.011);

  group.add(steererGuide, crownBar, bladeL, bladeR, frontAxleGuide);
  return { group, disposables };
}

export const DeveloperStudioModal: React.FC<DeveloperStudioModalProps> = ({
  authToken,
  secondCode,
  initialStudioState,
  onStudioStateSync,
  onFlushActiveAccount,
  onAccountDataRestored,
  onAdminSelfUpdated,
  onTriggerGlobalGameUpdate,
  cloudConfigured = false,
  cloudAdminConnected = false,
  cloudUserEmail = null,
  cloudSyncStatus = 'idle',
  cloudSyncMessage = null,
  onConnectGoogleCloud,
  onForceCloudSync,
  maintenanceState,
  onMaintenanceStateChange,
  onWipeCloudMeshes,
  onClearLocalCache,
  onPlayersChanged,
  onClose,
}) => {
  const [studioState, setStudioState] = useState<DevStudioState>(initialStudioState);
  const studioStateRef = useRef<DevStudioState>(studioState);
  studioStateRef.current = studioState;
  const [activeTab, setActiveTab] = useState<DevStudioTab>('modelling');
  const activeTabRef = useRef<DevStudioTab>(activeTab);
  activeTabRef.current = activeTab;
  const [modellingSubMode, setModellingSubMode] = useState<'bike' | 'wheelsets'>('bike');
  const modellingSubModeRef = useRef<'bike' | 'wheelsets'>(modellingSubMode);
  modellingSubModeRef.current = modellingSubMode;
  const resolveCharConfigForChassis = useCallback((ch: BikeCategory): DevCharacterRigConfig => {
    const previewCfg = ch === 'mtb' ? DEFAULT_MTB_STOCK_CONFIG : DEFAULT_FIXIE_STOCK_CONFIG;
    const frameKey = getBikeTuneFrameKeyForConfig(previewCfg);
    return resolveCharacterRigConfigForFrame(
      frameKey,
      studioStateRef.current.characterConfig,
      studioStateRef.current.characterConfigs
    );
  }, []);
  const resolveCharConfigForFrameKey = useCallback(
    (frameKey: string | null | undefined, ch: BikeCategory): DevCharacterRigConfig => {
      if (frameKey && frameKey !== DEV_CHARACTER_DEFAULT_FRAME_KEY) {
        return resolveCharacterRigConfigForFrame(
          frameKey,
          studioStateRef.current.characterConfig,
          studioStateRef.current.characterConfigs
        );
      }
      return resolveCharConfigForChassis(ch);
    },
    [resolveCharConfigForChassis]
  );
  const resolveSprintConfigForFrameKey = useCallback(
    (frameKey: string | null | undefined, ch: BikeCategory): DevSprintRigConfig => {
      return resolveSprintRigConfigForFrame(
        frameKey,
        ch,
        studioStateRef.current.sprintConfig,
        studioStateRef.current.mtbSprintConfig,
        studioStateRef.current.sprintConfigs
      );
    },
    []
  );
  const is3DTab =
    activeTab === 'modelling' ||
    activeTab === 'sprinting' ||
    activeTab === 'character' ||
    activeTab === 'camera' ||
    activeTab === 'biketune';

  // --- Bike Tune (Weight & Acceleration) state ---
  const tunableFrames = useMemo(
    () => listAllTunableFrames(studioState),
    [studioState.customBikes, studioState.stockBikeOverrides]
  );
  const [selectedTuneFrameKey, setSelectedTuneFrameKey] = useState<string>('stock:tsunami-snm100');
  const selectedTuneFrameKeyRef = useRef<string>(selectedTuneFrameKey);
  selectedTuneFrameKeyRef.current = selectedTuneFrameKey;
  const [tuneWeightKg, setTuneWeightKg] = useState<number>(() =>
    resolveFrameWeightKg('stock:tsunami-snm100', initialStudioState.bikeTunes, 'fixie')
  );
  const [tuneAccelFactor, setTuneAccelFactor] = useState<number>(() =>
    resolveFrameAccelFactor('stock:tsunami-snm100', initialStudioState.bikeTunes)
  );
  const [tuneHopHeightM, setTuneHopHeightM] = useState<number>(() =>
    resolveFrameHopHeightM('stock:tsunami-snm100', initialStudioState.bikeTunes)
  );
  const [tuneWheelieAngleDeg, setTuneWheelieAngleDeg] = useState<number>(() =>
    resolveFrameWheelieAngleDeg('stock:tsunami-snm100', initialStudioState.bikeTunes)
  );
  const [tunePreviewWheelie, setTunePreviewWheelie] = useState<boolean>(false);
  const tuneWheelieAngleDegRef = useRef<number>(tuneWheelieAngleDeg);
  tuneWheelieAngleDegRef.current = tuneWheelieAngleDeg;
  const tunePreviewWheelieRef = useRef<boolean>(tunePreviewWheelie);
  tunePreviewWheelieRef.current = tunePreviewWheelie;
  const [tuneSaving, setTuneSaving] = useState<boolean>(false);
  const [tuneBanner, setTuneBanner] = useState<string | null>(null);

  useEffect(() => {
    const meta = tunableFrames.find((f) => f.frameKey === selectedTuneFrameKey) ?? tunableFrames[0];
    if (!meta) return;
    if (meta.frameKey !== selectedTuneFrameKey) {
      setSelectedTuneFrameKey(meta.frameKey);
    }
    setTuneWeightKg(resolveFrameWeightKg(meta.frameKey, studioState.bikeTunes, meta.chassis));
    setTuneAccelFactor(resolveFrameAccelFactor(meta.frameKey, studioState.bikeTunes));
    setTuneHopHeightM(resolveFrameHopHeightM(meta.frameKey, studioState.bikeTunes));
    setTuneWheelieAngleDeg(resolveFrameWheelieAngleDeg(meta.frameKey, studioState.bikeTunes));
  }, [selectedTuneFrameKey, studioState.bikeTunes, tunableFrames]);

  // --- Sprinting Rig & Preview state (separate Fixie/MTB defaults + optional per-bike overrides) ---
  const [selectedSprintFrameKey, setSelectedSprintFrameKey] = useState<string>(
    DEV_SPRINT_DEFAULT_FRAME_KEY
  );
  const selectedSprintFrameKeyRef = useRef<string>(selectedSprintFrameKey);
  selectedSprintFrameKeyRef.current = selectedSprintFrameKey;
  const [sprintHandlebarType, setSprintHandlebarType] = useState<'all' | HandlebarPoseType>('all');
  const [sprintPreviewChassis, setSprintPreviewChassis] = useState<BikeCategory>('fixie');
  const sprintPreviewChassisRef = useRef<BikeCategory>(sprintPreviewChassis);
  sprintPreviewChassisRef.current = sprintPreviewChassis;
  const [sprintDraft, setSprintDraftState] = useState<DevSprintRigConfig>(() =>
    normalizeDevSprintRigConfig(initialStudioState.sprintConfig)
  );
  const sprintDraftRef = useRef<DevSprintRigConfig>(sprintDraft);
  sprintDraftRef.current = sprintDraft;
  const setSprintDraft = useCallback(
    (
      updater:
        | DevSprintRigConfig
        | ((prev: DevSprintRigConfig) => DevSprintRigConfig)
    ) => {
      setSprintDraftState((prev) => {
        const nextCfg = typeof updater === 'function' ? updater(prev) : updater;
        sprintDraftRef.current = nextCfg;
        return nextCfg;
      });
    },
    []
  );
  const [sprintSelectedPoint, setSprintSelectedPoint] = useState<DevSprintRigPointId>('leftElbow');
  const sprintSelectedPointRef = useRef<DevSprintRigPointId>(sprintSelectedPoint);
  sprintSelectedPointRef.current = sprintSelectedPoint;
  const [sprintGizmoMode, setSprintGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const sprintGizmoModeRef = useRef<'translate' | 'rotate'>(sprintGizmoMode);
  sprintGizmoModeRef.current = sprintGizmoMode;
  const [sprintPreviewPlaying, setSprintPreviewPlaying] = useState<boolean>(true);
  const sprintPreviewPlayingRef = useRef<boolean>(sprintPreviewPlaying);
  sprintPreviewPlayingRef.current = sprintPreviewPlaying;
  const [sprintPreviewCadenceRpm, setSprintPreviewCadenceRpm] = useState<number>(108);
  const sprintPreviewCadenceRpmRef = useRef<number>(sprintPreviewCadenceRpm);
  sprintPreviewCadenceRpmRef.current = sprintPreviewCadenceRpm;
  const [sprintPreviewAmount, setSprintPreviewAmount] = useState<number>(1.0);
  const sprintPreviewAmountRef = useRef<number>(sprintPreviewAmount);
  sprintPreviewAmountRef.current = sprintPreviewAmount;
  const [sprintCyclePhaseDeg, setSprintCyclePhaseDeg] = useState<number>(35);
  const sprintCyclePhaseDegRef = useRef<number>(sprintCyclePhaseDeg);
  sprintCyclePhaseDegRef.current = sprintCyclePhaseDeg;
  const [showSprintRigHandles, setShowSprintRigHandles] = useState<boolean>(true);
  const showSprintRigHandlesRef = useRef<boolean>(showSprintRigHandles);
  showSprintRigHandlesRef.current = showSprintRigHandles;
  const [sprintSaving, setSprintSaving] = useState<boolean>(false);
  const [sprintBanner, setSprintBanner] = useState<string | null>(null);
  const sprintCrankAngleRef = useRef<number>(THREE.MathUtils.degToRad(35));
  const sprintSwayPhaseRef = useRef<number>(THREE.MathUtils.degToRad(35));
  const sprintFixieSwayPhaseRef = useRef<number>(THREE.MathUtils.degToRad(35));

  // --- Character Adjuster state (JayJo proportions & on-bike fitment) ---
  const [selectedCharFrameKey, setSelectedCharFrameKey] = useState<string>(
    DEV_CHARACTER_DEFAULT_FRAME_KEY
  );
  const selectedCharFrameKeyRef = useRef<string>(selectedCharFrameKey);
  selectedCharFrameKeyRef.current = selectedCharFrameKey;
  const [charHandlebarType, setCharHandlebarType] = useState<'all' | HandlebarPoseType>('all');
  const [charDraft, setCharDraft] = useState<DevCharacterRigConfig>(() =>
    normalizeDevCharacterRigConfig(initialStudioState.characterConfig)
  );
  const charDraftRef = useRef<DevCharacterRigConfig>(charDraft);
  charDraftRef.current = charDraft;
  const [charChassis, setCharChassis] = useState<BikeCategory>('fixie');
  const charChassisRef = useRef<BikeCategory>(charChassis);
  charChassisRef.current = charChassis;
  const [charPoseMode, setCharPoseMode] = useState<'seated' | 'sprint' | 'aero' | 'skid' | 'stop'>('seated');
  const charPoseModeRef = useRef<'seated' | 'sprint' | 'aero' | 'skid' | 'stop'>(charPoseMode);
  charPoseModeRef.current = charPoseMode;
  const [charPedalPlaying, setCharPedalPlaying] = useState<boolean>(true);
  const charPedalPlayingRef = useRef<boolean>(charPedalPlaying);
  charPedalPlayingRef.current = charPedalPlaying;
  const [charSaving, setCharSaving] = useState<boolean>(false);
  const [charBanner, setCharBanner] = useState<string | null>(null);
  const charCrankAngleRef = useRef<number>(THREE.MathUtils.degToRad(25));
  const charSwayPhaseRef = useRef<number>(0);
  const charFixieSwayPhaseRef = useRef<number>(0);

  // --- Camera Rig Adjuster state (First Person & Chest Mount gizmo + dual PiP) ---
  const [cameraDraft, setCameraDraft] = useState<DevCameraRigConfig>(() =>
    normalizeDevCameraRigConfig(initialStudioState.cameraConfig)
  );
  const cameraDraftRef = useRef<DevCameraRigConfig>(cameraDraft);
  cameraDraftRef.current = cameraDraft;
  const [cameraTarget, setCameraTarget] = useState<DevCameraPresetTarget>('firstperson');
  const cameraTargetRef = useRef<DevCameraPresetTarget>(cameraTarget);
  cameraTargetRef.current = cameraTarget;
  const [cameraGizmoMode, setCameraGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const cameraGizmoModeRef = useRef<'translate' | 'rotate'>(cameraGizmoMode);
  cameraGizmoModeRef.current = cameraGizmoMode;
  const [cameraViewLayout, setCameraViewLayout] = useState<'pip' | 'pov-only' | 'rig-only'>('pip');
  const cameraViewLayoutRef = useRef<'pip' | 'pov-only' | 'rig-only'>(cameraViewLayout);
  cameraViewLayoutRef.current = cameraViewLayout;
  const [cameraChassis, setCameraChassis] = useState<BikeCategory>('fixie');
  const cameraChassisRef = useRef<BikeCategory>(cameraChassis);
  cameraChassisRef.current = cameraChassis;
  const [cameraPoseMode, setCameraPoseMode] = useState<'seated' | 'sprint' | 'aero'>('seated');
  const cameraPoseModeRef = useRef<'seated' | 'sprint' | 'aero'>(cameraPoseMode);
  cameraPoseModeRef.current = cameraPoseMode;
  const [cameraPedalPlaying, setCameraPedalPlaying] = useState<boolean>(true);
  const cameraPedalPlayingRef = useRef<boolean>(cameraPedalPlaying);
  cameraPedalPlayingRef.current = cameraPedalPlaying;
  const [cameraSaving, setCameraSaving] = useState<boolean>(false);
  const [cameraBanner, setCameraBanner] = useState<string | null>(null);
  const [cameraViewportSize, setCameraViewportSize] = useState<{ w: number; h: number }>({
    w: 640,
    h: 360,
  });
  const cameraCrankAngleRef = useRef<number>(THREE.MathUtils.degToRad(25));
  const cameraSwayPhaseRef = useRef<number>(0);
  const cameraFixieSwayPhaseRef = useRef<number>(0);

  // --- Custom Wheelsets state ---
  const [wsDraft, setWsDraft] = useState<DevCustomWheelsetSpec | null>(() => {
    const first = initialStudioState.customWheelsets?.[0];
    return first ? cloneDevCustomWheelsetSpec(first) : null;
  });
  const wsDraftRef = useRef<DevCustomWheelsetSpec | null>(wsDraft);
  wsDraftRef.current = wsDraft;
  const [wsSelectedTarget, setWsSelectedTarget] = useState<'cog' | 'frontWheel' | 'rearWheel'>('cog');
  const wsSelectedTargetRef = useRef<'cog' | 'frontWheel' | 'rearWheel'>(wsSelectedTarget);
  wsSelectedTargetRef.current = wsSelectedTarget;
  const [wsMatSide, setWsMatSide] = useState<'front' | 'rear'>('front');
  const [wsMatScopeKey, setWsMatScopeKey] = useState<string>('__all__');
  const [wsSaving, setWsSaving] = useState<boolean>(false);
  const [wsImportBusy, setWsImportBusy] = useState<boolean>(false);
  const [wsBanner, setWsBanner] = useState<string | null>(null);
  const wsImportSideRef = useRef<'front' | 'rear'>('front');
  const wsFileInputRef = useRef<HTMLInputElement | null>(null);

  const stockBikeSeeds = useMemo(() => getInGameStockBikeSeeds(), []);

  // --- Modelling state ---
  const [draftBike, setDraftBike] = useState<DevCustomBikeSpec>(() => {
    const existing = initialStudioState.customBikes[0];
    if (existing) return cloneDevCustomBikeSpec(existing);
    return createStockOverrideBikeSpec(
      'tsunami-snm100',
      initialStudioState.stockBikeOverrides?.['tsunami-snm100'] ?? null
    );
  });
  const draftBikeRef = useRef<DevCustomBikeSpec>(draftBike);
  draftBikeRef.current = draftBike;

  const charTargetOptions = useMemo(() => {
    const list: Array<{
      frameKey: string;
      label: string;
      chassis: BikeCategory | null;
      isDefault: boolean;
      isDraftOnly: boolean;
    }> = [
      {
        frameKey: DEV_CHARACTER_DEFAULT_FRAME_KEY,
        label: 'Global Default (Fallback)',
        chassis: null,
        isDefault: true,
        isDraftOnly: false,
      },
    ];
    if (!draftBike.isStockOverride) {
      const draftKey = `dev:${draftBike.id}`;
      if (!tunableFrames.some((f) => f.frameKey === draftKey)) {
        list.push({
          frameKey: draftKey,
          label: `${draftBike.name.trim() || 'Untitled Custom Bike'} (Draft)`,
          chassis: draftBike.chassis,
          isDefault: false,
          isDraftOnly: true,
        });
      }
    }
    for (const f of tunableFrames) {
      list.push({
        frameKey: f.frameKey,
        label: f.label,
        chassis: f.chassis,
        isDefault: false,
        isDraftOnly: false,
      });
    }
    return list;
  }, [tunableFrames, draftBike.id, draftBike.isStockOverride, draftBike.name, draftBike.chassis]);

  const selectedCharTarget = useMemo(
    () => charTargetOptions.find((o) => o.frameKey === selectedCharFrameKey) ?? charTargetOptions[0],
    [charTargetOptions, selectedCharFrameKey]
  );

  const selectedSprintTarget = useMemo(
    () => charTargetOptions.find((o) => o.frameKey === selectedSprintFrameKey) ?? charTargetOptions[0],
    [charTargetOptions, selectedSprintFrameKey]
  );

  useEffect(() => {
    const match = charTargetOptions.find((o) => o.frameKey === selectedCharFrameKey);
    const effectiveKey = match ? match.frameKey : DEV_CHARACTER_DEFAULT_FRAME_KEY;
    if (effectiveKey !== selectedCharFrameKey) {
      setSelectedCharFrameKey(effectiveKey);
      return;
    }
    if (match?.chassis) {
      setCharChassis(match.chassis);
    }
    setCharDraft(
      charHandlebarType === 'all'
        ? resolveCharacterRigConfigForFrame(
            effectiveKey,
            studioState.characterConfig,
            studioState.characterConfigs
          )
        : resolveCharacterRigConfigForFrameAndBar(
            effectiveKey,
            charHandlebarType,
            studioState.characterConfig,
            studioState.characterConfigs
          )
    );
  }, [
    selectedCharFrameKey,
    charHandlebarType,
    studioState.characterConfig,
    studioState.characterConfigs,
    charTargetOptions,
  ]);

  useEffect(() => {
    const match = charTargetOptions.find((o) => o.frameKey === selectedSprintFrameKey);
    const effectiveKey = match ? match.frameKey : DEV_SPRINT_DEFAULT_FRAME_KEY;
    if (effectiveKey !== selectedSprintFrameKey) {
      setSelectedSprintFrameKey(effectiveKey);
      return;
    }
    const effectiveChassis: BikeCategory = match?.chassis ?? sprintPreviewChassis;
    if (match?.chassis && match.chassis !== sprintPreviewChassis) {
      setSprintPreviewChassis(match.chassis);
    }
    const resolved =
      sprintHandlebarType === 'all'
        ? resolveSprintRigConfigForFrame(
            effectiveKey,
            effectiveChassis,
            studioState.sprintConfig,
            studioState.mtbSprintConfig,
            studioState.sprintConfigs
          )
        : resolveSprintRigConfigForFrameAndBar(
            effectiveKey,
            sprintHandlebarType,
            effectiveChassis,
            studioState.sprintConfig,
            studioState.mtbSprintConfig,
            studioState.sprintConfigs
          );
    sprintDraftRef.current = resolved;
    setSprintDraft(resolved);
  }, [
    selectedSprintFrameKey,
    sprintHandlebarType,
    sprintPreviewChassis,
    studioState.sprintConfig,
    studioState.mtbSprintConfig,
    studioState.sprintConfigs,
    charTargetOptions,
    setSprintDraft,
  ]);

  useEffect(() => {
    if (wsSelectedTarget === 'frontWheel' && wsDraft?.frontWheelPart) {
      setWsMatSide('front');
    } else if (wsSelectedTarget === 'rearWheel' && wsDraft?.rearWheelPart) {
      setWsMatSide('rear');
    } else if (wsDraft?.frontWheelPart && !wsDraft?.rearWheelPart) {
      setWsMatSide('front');
    } else if (wsDraft?.rearWheelPart && !wsDraft?.frontWheelPart) {
      setWsMatSide('rear');
    }
  }, [wsSelectedTarget, wsDraft?.frontWheelPart?.id, wsDraft?.rearWheelPart?.id]);

  useEffect(() => {
    setWsMatScopeKey('__all__');
  }, [wsDraft?.id, wsMatSide, wsDraft?.frontWheelPart?.id, wsDraft?.rearWheelPart?.id]);

  const [selectedTarget, setSelectedTarget] = useState<StudioSlotTarget>({
    kind: 'slot',
    slot: 'frame',
  });
  const selectedTargetRef = useRef<StudioSlotTarget>(selectedTarget);
  selectedTargetRef.current = selectedTarget;

  const [previewParts, setPreviewParts] = useState<ActiveVariantPartConfig>({
    fixieFork: DEFAULT_BIKE_CONFIG.fixieFork,
    wheelset: DEFAULT_BIKE_CONFIG.wheelset,
    crankset: DEFAULT_BIKE_CONFIG.crankset,
    handlebar: DEFAULT_BIKE_CONFIG.handlebar,
    stem: DEFAULT_BIKE_CONFIG.stem,
    pedalStyle: DEFAULT_BIKE_CONFIG.pedalStyle,
    mtbFork: DEFAULT_BIKE_CONFIG.mtbFork,
    mtbWheelset: DEFAULT_BIKE_CONFIG.mtbWheelset,
    mtbWheelSize: DEFAULT_BIKE_CONFIG.mtbWheelSize,
    mtbCrankset: DEFAULT_BIKE_CONFIG.mtbCrankset,
    mtbHandlebar: DEFAULT_BIKE_CONFIG.mtbHandlebar,
  });
  const previewPartsRef = useRef<ActiveVariantPartConfig>(previewParts);
  previewPartsRef.current = previewParts;

  const [editScope, setEditScope] = useState<EditTransformScope>('bike');
  const editScopeRef = useRef<EditTransformScope>('bike');
  editScopeRef.current = editScope;
  const [conditionCategory, setConditionCategory] = useState<string>('');

  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [showChassisGuides, setShowChassisGuides] = useState<boolean>(true);
  const [showStandPreview, setShowStandPreview] = useState<boolean>(true);
  const showStandPreviewRef = useRef<boolean>(true);
  showStandPreviewRef.current = showStandPreview;
  const [steerTestDeg, setSteerTestDeg] = useState<number>(0);
  const [crankSpinDeg, setCrankSpinDeg] = useState<number>(20);
  const steerTestDegRef = useRef<number>(0);
  steerTestDegRef.current = steerTestDeg;
  const crankSpinDegRef = useRef<number>(20);
  crankSpinDegRef.current = crankSpinDeg;
  const [lastClickedSubMesh, setLastClickedSubMesh] = useState<{
    key: string;
    label: string;
    slot: string;
  } | null>(null);
  const [expandedImportedParts, setExpandedImportedParts] = useState<Record<string, boolean>>({});
  const [importedReadyTick, setImportedReadyTick] = useState<number>(0);
  const [centerPopup, setCenterPopup] = useState<CenterPopup>('none');
  const [savingBike, setSavingBike] = useState<boolean>(false);
  const [modellingBanner, setModellingBanner] = useState<string | null>(null);
  const [openCompatGroup, setOpenCompatGroup] = useState<DevCompatibilityCategoryKey | null>(
    'wheelsets'
  );
  const [newVariantColorName, setNewVariantColorName] = useState<string>('');
  const [newVariantColorHex, setNewVariantColorHex] = useState<string>('#34d399');

  // New bike popup form state
  const [newBikeName, setNewBikeName] = useState<string>('');
  const [newBikeChassis, setNewBikeChassis] = useState<BikeCategory>('fixie');

  // Importer popup state
  const [importSlot, setImportSlot] = useState<DevImportedPartSlot>('frame');
  const [importReplaceStock, setImportReplaceStock] = useState<boolean>(false);
  const [importDuplicatePedalSides, setImportDuplicatePedalSides] = useState<boolean>(true);
  const [importPedalOppositeMode, setImportPedalOppositeMode] =
    useState<DevOppositeSideMode>('mirrorX');
  const [importPartPrice, setImportPartPrice] = useState<number>(0);
  const [draftImportedPartPrices, setDraftImportedPartPrices] = useState<Record<string, number>>({});
  const [importBusy, setImportBusy] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Availability & Pricing state ---
  const [stagedAvailability, setStagedAvailability] = useState<
    Record<string, DevAudienceAvailability>
  >(() => {
    const map: Record<string, DevAudienceAvailability> = {};
    for (const [k, v] of Object.entries(initialStudioState.availability)) {
      map[k] = normalizeAudienceAvailability(v, true);
    }
    return map;
  });
  const [stagedPricing, setStagedPricing] = useState<Record<string, number>>(() =>
    buildEffectivePricingMap(initialStudioState)
  );
  const [stagedStockLimits, setStagedStockLimits] = useState<Record<string, number>>(() =>
    normalizeStockLimitsMap(initialStudioState.stockLimits)
  );
  const [resetStockClaimIds, setResetStockClaimIds] = useState<Set<string>>(() => new Set());
  const [batchPriceInput, setBatchPriceInput] = useState<string>('');
  const [batchStockInput, setBatchStockInput] = useState<string>('');
  const [availFilter, setAvailFilter] = useState<'all' | 'menus' | DevCatalogKind>('all');
  const [availSearch, setAvailSearch] = useState<string>('');
  const [selectedAvailIds, setSelectedAvailIds] = useState<Set<string>>(() => new Set());
  const [applyingAvailability, setApplyingAvailability] = useState<boolean>(false);
  const [savingPrices, setSavingPrices] = useState<boolean>(false);
  const [availError, setAvailError] = useState<string | null>(null);
  const [availNotice, setAvailNotice] = useState<string | null>(null);

  // --- Version Publish state ---
  const [bumpType, setBumpType] = useState<'major' | 'minor'>('minor');
  const [releaseTitle, setReleaseTitle] = useState<string>('');
  const [releaseNotesText, setReleaseNotesText] = useState<string>('');
  const [publishingVersion, setPublishingVersion] = useState<boolean>(false);
  const [versionBanner, setVersionBanner] = useState<string | null>(null);
  const brksInputRef = useRef<HTMLInputElement | null>(null);
  const [importingBrks, setImportingBrks] = useState<boolean>(false);
  const [importBrksBanner, setImportBrksBanner] = useState<string | null>(null);

  // --- Artworks state ---
  interface PendingArtworkDraft {
    localId: string;
    name: string;
    subtitle: string;
    path: string;
  }
  const [newArtName, setNewArtName] = useState<string>('');
  const [newArtSubtitle, setNewArtSubtitle] = useState<string>('');
  const [newArtPath, setNewArtPath] = useState<string>('');
  const [pendingArtworks, setPendingArtworks] = useState<PendingArtworkDraft[]>([]);
  const [artDragOver, setArtDragOver] = useState<boolean>(false);
  const [artSaving, setArtSaving] = useState<boolean>(false);
  const [artBanner, setArtBanner] = useState<string | null>(null);
  const artworkFileInputRef = useRef<HTMLInputElement | null>(null);

  const enqueueArtworkFiles = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) =>
      f.type ? f.type.startsWith('image/') : /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f.name)
    );
    if (imageFiles.length === 0) {
      setArtBanner('No supported image files were selected.');
      return;
    }
    const readAsDataUrl = (file: File) =>
      new Promise<PendingArtworkDraft | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = (evt) => {
          const dataUri = evt.target?.result;
          if (typeof dataUri === 'string') {
            resolve({
              localId: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              name: file.name.replace(/\.[^/.]+$/, '') || 'Custom Artwork',
              subtitle: newArtSubtitle.trim() || 'User Added Artwork & Loading Background',
              path: dataUri,
            });
          } else {
            resolve(null);
          }
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });

    const loaded = (await Promise.all(imageFiles.map(readAsDataUrl))).filter(
      (item): item is PendingArtworkDraft => item !== null
    );
    if (loaded.length > 0) {
      setPendingArtworks((prev) => [...prev, ...loaded]);
      setArtBanner(`Queued ${loaded.length} image${loaded.length === 1 ? '' : 's'} for upload.`);
    }
  };

  const handleArtworkFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void enqueueArtworkFiles(files);
    }
    if (e.target) e.target.value = '';
  };

  const handleAddUrlToQueue = () => {
    const raw = newArtPath.trim();
    if (!raw) return;
    const urls = raw
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length === 0) return;
    const nextDrafts: PendingArtworkDraft[] = urls.map((u, idx) => ({
      localId: `pending-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      name:
        urls.length === 1 && newArtName.trim()
          ? newArtName.trim()
          : newArtName.trim()
          ? `${newArtName.trim()} #${idx + 1}`
          : `Custom Artwork ${pendingArtworks.length + idx + 1}`,
      subtitle: newArtSubtitle.trim() || 'User Added Artwork & Loading Background',
      path: u,
    }));
    setPendingArtworks((prev) => [...prev, ...nextDrafts]);
    setNewArtName('');
    setNewArtPath('');
  };

  const handleSaveCustomArtwork = async () => {
    const batchItems: Array<{
      id: string;
      name: string;
      subtitle: string;
      path: string;
    }> = pendingArtworks.map((item, idx) => ({
      id: `art-custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: item.name.trim() || 'Custom Artwork',
      subtitle: item.subtitle.trim() || 'User Added Artwork & Loading Background',
      path: item.path.trim(),
    }));

    const rawUrlInput = newArtPath.trim();
    if (rawUrlInput) {
      const urls = rawUrlInput
        .split(/\r?\n/)
        .map((u) => u.trim())
        .filter(Boolean);
      urls.forEach((u, idx) => {
        batchItems.push({
          id: `art-custom-${Date.now()}-url-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name:
            urls.length === 1 && newArtName.trim()
              ? newArtName.trim()
              : newArtName.trim()
              ? `${newArtName.trim()} #${idx + 1}`
              : 'Custom Artwork',
          subtitle: newArtSubtitle.trim() || 'User Added Artwork & Loading Background',
          path: u,
        });
      });
    }

    if (batchItems.length === 0) {
      setArtBanner('Please select one or more image files or enter an image URL.');
      return;
    }

    setArtSaving(true);
    setArtBanner(null);
    try {
      const res = await fetch('/api/dev/artworks', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(
          batchItems.length === 1 ? batchItems[0] : { artworks: batchItems }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save artwork');
      }
      setStudioState(data.studioState);
      onStudioStateSync(data.studioState, data.publicState);
      setNewArtName('');
      setNewArtSubtitle('');
      setNewArtPath('');
      setPendingArtworks([]);
      setArtBanner(
        batchItems.length === 1
          ? 'Artwork successfully added!'
          : `${batchItems.length} artworks successfully added!`
      );
      setTimeout(() => setArtBanner(null), 3500);
    } catch (err: unknown) {
      setArtBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setArtSaving(false);
    }
  };

  const handleDeleteCustomArtwork = async (artId: string) => {
    setArtSaving(true);
    setArtBanner(null);
    try {
      const res = await fetch(`/api/dev/artworks/${encodeURIComponent(artId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete artwork');
      }
      setStudioState(data.studioState);
      onStudioStateSync(data.studioState, data.publicState);
      setArtBanner('Artwork removed.');
      setTimeout(() => setArtBanner(null), 3000);
    } catch (err: unknown) {
      setArtBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setArtSaving(false);
    }
  };

  // --- 3D Viewport refs ---
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    povCamera: THREE.PerspectiveCamera;
    orbit: OrbitControls;
    transform: TransformControls;
    textures: ReturnType<typeof createProceduralTextures>;
    bike: BuiltTrackBike | null;
    guidesGroup: THREE.Group | null;
    guidesDisposables: Array<{ dispose: () => void }>;
    pivotGuideGroup: THREE.Group | null;
    pivotGuideDisposables: Array<{ dispose: () => void }>;
    standPreviewGroup: THREE.Group | null;
    standDisposables: Array<{ dispose: () => void }>;
    lastStandKey: string;
    sprintRider: RiderRig | null;
    sprintRigGroup: THREE.Group | null;
    sprintHandles: Partial<Record<DevSprintRigPointId, THREE.Mesh>>;
    sprintHandleMaterials: Partial<Record<DevSprintRigPointId, THREE.MeshStandardMaterial>>;
    sprintBoneLines: THREE.LineSegments | null;
    sprintPullLines: THREE.LineSegments | null;
    sprintDisposables: Array<{ dispose: () => void }>;
    cameraRigGroup: THREE.Group | null;
    cameraFrustumLine: THREE.LineSegments | null;
    cameraRigDisposables: Array<{ dispose: () => void }>;
    syncSprintPose: (skipHandleId?: DevSprintRigPointId | null) => void;
    syncCharacterPose: () => void;
    syncCameraRigPose: (skipGizmoSync?: boolean) => void;
    syncStandPreview: (rearLocal: THREE.Vector3, groundOffset: number) => void;
    requestRender: () => void;
    rebuildBike: () => void;
    attachTargetGizmo: () => void;
  } | null>(null);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      'x-dev-passcode': secondCode,
    }),
    [authToken, secondCode]
  );

  // Keep studioState customBikes + stockBikeOverrides + customWheelsets synchronized in devCustomModels cache
  useEffect(() => {
    const nextStockOverrides = { ...(studioState.stockBikeOverrides ?? {}) };
    const nextCustom = studioState.customBikes.filter((b) => b.id !== draftBike.id);
    if (draftBike.isStockOverride) {
      nextStockOverrides[draftBike.baseFramesetId] = draftBike;
    } else {
      nextCustom.unshift(draftBike);
    }
    setRegisteredDevBikeProfiles({
      customBikes: nextCustom,
      stockBikeOverrides: nextStockOverrides,
      customWheelsets: studioState.customWheelsets ?? [],
      customParts: studioState.customParts ?? [],
    });
    setPreviewCustomWheelset(
      activeTab === 'modelling' && modellingSubMode === 'wheelsets' && wsDraft ? wsDraft : null
    );
    return () => {
      setPreviewCustomWheelset(null);
    };
  }, [
    draftBike,
    studioState.customBikes,
    studioState.stockBikeOverrides,
    studioState.customWheelsets,
    studioState.customParts,
    activeTab,
    modellingSubMode,
    wsDraft,
  ]);

  useEffect(() => {
    const fitted = applyDevBikeToBikeConfig(DEFAULT_BIKE_CONFIG, draftBikeRef.current);
    setPreviewParts({
      fixieFork: fitted.fixieFork,
      wheelset: fitted.wheelset,
      crankset: fitted.crankset,
      handlebar: fitted.handlebar,
      stem: fitted.stem,
      pedalStyle: fitted.pedalStyle,
      mtbFork: fitted.mtbFork,
      mtbWheelset: fitted.mtbWheelset,
      mtbWheelSize: fitted.mtbWheelSize,
      mtbCrankset: fitted.mtbCrankset,
      mtbHandlebar: fitted.mtbHandlebar,
    });
  }, [draftBike.id, draftBike.isStockOverride, draftBike.chassis]);

  const previewBikeConfig = useMemo<BikeConfig>(() => {
    const applied = applyDevBikeToBikeConfig(
      {
        ...DEFAULT_BIKE_CONFIG,
        ...previewParts,
      },
      draftBike
    );
    return {
      ...applied,
      ...previewParts,
    };
  }, [draftBike, previewParts]);
  const previewBikeConfigRef = useRef<BikeConfig>(previewBikeConfig);
  previewBikeConfigRef.current = previewBikeConfig;

  const activeSlotVariantKey = useMemo<string | null>(() => {
    if (selectedTarget.kind !== 'slot') return null;
    return getPrimaryVariantKeyForSlot(draftBike.chassis, selectedTarget.slot, previewBikeConfig);
  }, [draftBike.chassis, selectedTarget, previewBikeConfig]);

  const activeConditionOptions = useMemo<
    Array<{ category: string; label: string; token: string; partName: string }>
  >(() => {
    const customPartName = (id: string) => {
      if (!id.startsWith('custom:')) return null;
      const cid = id.slice(7);
      return (studioState.customParts ?? []).find((p) => p.id === cid)?.name ?? cid;
    };
    const customWsName = (id: string) => {
      if (!id.startsWith('custom:')) return null;
      const wid = id.slice(7);
      return (studioState.customWheelsets ?? []).find((w) => w.id === wid)?.name ?? wid;
    };
    const stemName =
      customPartName(previewBikeConfig.stem) ??
      STEMS.find((s) => s.id === previewBikeConfig.stem)?.name ??
      previewBikeConfig.stem;
    const pedalName =
      customPartName(previewBikeConfig.pedalStyle) ??
      PEDAL_STYLES.find((p) => p.id === previewBikeConfig.pedalStyle)?.name ??
      previewBikeConfig.pedalStyle;

    if (draftBike.chassis === 'mtb') {
      const forkName =
        customPartName(previewBikeConfig.mtbFork) ??
        MTB_FORKS.find((f) => f.id === previewBikeConfig.mtbFork)?.name ??
        previewBikeConfig.mtbFork;
      const barName =
        customPartName(previewBikeConfig.mtbHandlebar) ??
        MTB_HANDLEBARS.find((h) => h.id === previewBikeConfig.mtbHandlebar)?.name ??
        previewBikeConfig.mtbHandlebar;
      const crankName =
        customPartName(previewBikeConfig.mtbCrankset) ??
        MTB_CRANKSETS.find((c) => c.id === previewBikeConfig.mtbCrankset)?.name ??
        previewBikeConfig.mtbCrankset;
      const wsName =
        customWsName(previewBikeConfig.mtbWheelset) ??
        MTB_WHEELSETS.find((w) => w.id === previewBikeConfig.mtbWheelset)?.name ??
        previewBikeConfig.mtbWheelset;
      const wsSizeName =
        MTB_WHEEL_SIZES.find((s) => s.id === previewBikeConfig.mtbWheelSize)?.name ??
        previewBikeConfig.mtbWheelSize;
      return [
        { category: 'stem', label: `Stem: ${stemName}`, token: `stem:${previewBikeConfig.stem}`, partName: stemName },
        { category: 'mtbFork', label: `Fork: ${forkName}`, token: `mtbFork:${previewBikeConfig.mtbFork}`, partName: forkName },
        { category: 'mtbHandlebar', label: `Bar: ${barName}`, token: `mtbHandlebar:${previewBikeConfig.mtbHandlebar}`, partName: barName },
        { category: 'mtbCrankset', label: `Crank: ${crankName}`, token: `mtbCrankset:${previewBikeConfig.mtbCrankset}`, partName: crankName },
        { category: 'mtbWheelset', label: `Wheelset: ${wsName}`, token: `mtbWheelset:${previewBikeConfig.mtbWheelset}`, partName: wsName },
        { category: 'mtbWheelSize', label: `Wheel Size: ${wsSizeName}`, token: `mtbWheelSize:${previewBikeConfig.mtbWheelSize}`, partName: wsSizeName },
        { category: 'pedalStyle', label: `Pedals: ${pedalName}`, token: `pedalStyle:${previewBikeConfig.pedalStyle}`, partName: pedalName },
      ];
    }

    const fixieForkId = previewBikeConfig.fixieFork ?? 'stock';
    const forkName =
      fixieForkId === 'stock'
        ? 'Stock Fork'
        : customPartName(fixieForkId) ?? fixieForkId;
    const barName =
      customPartName(previewBikeConfig.handlebar) ??
      HANDLEBARS.find((h) => h.id === previewBikeConfig.handlebar)?.name ??
      previewBikeConfig.handlebar;
    const crankName =
      customPartName(previewBikeConfig.crankset) ??
      CRANKSETS.find((c) => c.id === previewBikeConfig.crankset)?.name ??
      previewBikeConfig.crankset;
    const wsName =
      customWsName(previewBikeConfig.wheelset) ??
      WHEELSETS.find((w) => w.id === previewBikeConfig.wheelset)?.name ??
      previewBikeConfig.wheelset;

    return [
      { category: 'stem', label: `Stem: ${stemName}`, token: `stem:${previewBikeConfig.stem}`, partName: stemName },
      { category: 'fixieFork', label: `Fork: ${forkName}`, token: `fixieFork:${fixieForkId}`, partName: forkName },
      { category: 'handlebar', label: `Bar: ${barName}`, token: `handlebar:${previewBikeConfig.handlebar}`, partName: barName },
      { category: 'crankset', label: `Crank: ${crankName}`, token: `crankset:${previewBikeConfig.crankset}`, partName: crankName },
      { category: 'wheelset', label: `Wheelset: ${wsName}`, token: `wheelset:${previewBikeConfig.wheelset}`, partName: wsName },
      { category: 'pedalStyle', label: `Pedals: ${pedalName}`, token: `pedalStyle:${previewBikeConfig.pedalStyle}`, partName: pedalName },
    ];
  }, [draftBike.chassis, previewBikeConfig, studioState.customParts, studioState.customWheelsets]);

  const defaultConditionCategoryForSlot = useMemo<string>(() => {
    if (selectedTarget.kind !== 'slot') return 'stem';
    switch (selectedTarget.slot) {
      case 'handlebar':
      case 'leftBrakeLever':
      case 'rightBrakeLever':
      case 'shifter':
        return 'stem';
      case 'stem':
      case 'frontWheel':
        return draftBike.chassis === 'mtb' ? 'mtbFork' : 'fixieFork';
      case 'fork':
        return draftBike.chassis === 'mtb' ? 'mtbWheelSize' : 'wheelset';
      case 'leftPedal':
      case 'rightPedal':
        return draftBike.chassis === 'mtb' ? 'mtbCrankset' : 'crankset';
      default:
        return 'stem';
    }
  }, [selectedTarget, draftBike.chassis]);

  const selectedConditionOption = useMemo(() => {
    const desired = conditionCategory || defaultConditionCategoryForSlot;
    return (
      activeConditionOptions.find((o) => o.category === desired) ??
      activeConditionOptions.find((o) => o.category === defaultConditionCategoryForSlot) ??
      activeConditionOptions[0] ??
      null
    );
  }, [conditionCategory, defaultConditionCategoryForSlot, activeConditionOptions]);

  const activeEditRuleKey = useMemo<string | null>(() => {
    if (selectedTarget.kind !== 'slot') return null;
    if (editScope === 'bike') return null;
    if (editScope === 'variant') return activeSlotVariantKey;
    if (editScope === 'condition') return selectedConditionOption?.token ?? null;
    if (editScope === 'pair') {
      if (!activeSlotVariantKey || !selectedConditionOption) return null;
      if (activeSlotVariantKey === selectedConditionOption.token) {
        return activeSlotVariantKey;
      }
      return buildCompoundVariantKey(selectedConditionOption.token, activeSlotVariantKey);
    }
    return null;
  }, [selectedTarget, editScope, activeSlotVariantKey, selectedConditionOption]);
  const activeEditRuleKeyRef = useRef<string | null>(null);
  activeEditRuleKeyRef.current = activeEditRuleKey;

  useEffect(() => {
    if (selectedTarget.kind !== 'slot' && editScope !== 'bike') {
      setEditScope('bike');
    } else if (editScope === 'variant' && !activeSlotVariantKey) {
      setEditScope('bike');
    }
  }, [selectedTarget.kind, activeSlotVariantKey, editScope]);

  // Helper to get active target's 3D Object in the current built bike
  const getTargetObjectForBuiltBike = useCallback(
    (bike: BuiltTrackBike | null, target: StudioSlotTarget): {
      obj: THREE.Object3D | null;
      basePos: THREE.Vector3;
    } => {
      if (!bike) return { obj: null, basePos: new THREE.Vector3() };
      const handles = bike.studioHandles;
      if (target.kind === 'forkPivot') {
        return {
          obj: handles?.forkPivotGroup ?? null,
          basePos: handles?.forkPivotBasePos ?? new THREE.Vector3(),
        };
      }
      if (target.kind === 'cableEnd') {
        const ce = handles?.cableEnds?.[target.key];
        return {
          obj: ce?.group ?? null,
          basePos: ce?.basePos ?? new THREE.Vector3(),
        };
      }
      if (target.kind === 'imported') {
        let found: THREE.Object3D | null = null;
        bike.root.traverse((child) => {
          if (
            !found &&
            child.userData?.studioKind === 'devImported' &&
            child.userData?.devPartId === target.partId &&
            !child.userData?.devOppositeDuplicate
          ) {
            found = child;
          }
        });
        return { obj: found, basePos: new THREE.Vector3() };
      }
      if (target.kind === 'importedSub') {
        let found: THREE.Object3D | null = null;
        bike.root.traverse((child) => {
          if (
            !found &&
            child.userData?.studioKind === 'devImportedSub' &&
            child.userData?.devPartId === target.partId &&
            child.userData?.subNodeId === target.subNodeId &&
            !child.userData?.devOppositeDuplicate &&
            String(child.name || '').startsWith('devSub:')
          ) {
            found = child;
          }
        });
        const baseArr = found
          ? ((found as THREE.Object3D).userData?.subBasePos as [number, number, number] | undefined)
          : undefined;
        return {
          obj: found,
          basePos: baseArr ? new THREE.Vector3(baseArr[0], baseArr[1], baseArr[2]) : new THREE.Vector3(),
        };
      }

      switch (target.slot) {
        case 'frame':
          return { obj: handles?.frameGroup ?? null, basePos: new THREE.Vector3() };
        case 'fork':
          return {
            obj: handles?.forkGroup ?? null,
            basePos: handles?.forkBasePos ?? new THREE.Vector3(),
          };
        case 'stem':
          return {
            obj: handles?.stemGroup ?? null,
            basePos: handles?.stemBasePos ?? new THREE.Vector3(),
          };
        case 'handlebar':
          return {
            obj: handles?.handlebarGroup ?? null,
            basePos: handles?.handlebarBasePos ?? new THREE.Vector3(),
          };
        case 'frontWheel':
          return {
            obj: handles?.frontWheelGroup ?? null,
            basePos: handles?.frontWheelBasePos ?? new THREE.Vector3(),
          };
        case 'rearWheel':
          return {
            obj: handles?.rearWheelGroup ?? null,
            basePos: handles?.rearWheelBasePos ?? new THREE.Vector3(),
          };
        case 'crankset':
          return {
            obj: handles?.crankGroup ?? null,
            basePos: handles?.crankBasePos ?? new THREE.Vector3(),
          };
        case 'leftPedal':
          return {
            obj: handles?.leftPedalGroup ?? null,
            basePos: handles?.leftPedalBasePos ?? new THREE.Vector3(),
          };
        case 'rightPedal':
          return {
            obj: handles?.rightPedalGroup ?? null,
            basePos: handles?.rightPedalBasePos ?? new THREE.Vector3(),
          };
        case 'pedals':
          return {
            obj: handles?.pedalsGroup ?? null,
            basePos: handles?.pedalsBasePos ?? new THREE.Vector3(),
          };
        case 'saddle':
          return {
            obj: handles?.saddleGroup ?? null,
            basePos: handles?.saddleBasePos ?? new THREE.Vector3(),
          };
        case 'seatpost':
          return {
            obj: handles?.seatpostBaseGroup ?? null,
            basePos: handles?.seatpostBaseDefaultPos ?? new THREE.Vector3(),
          };
        case 'leftBrakeLever':
          return {
            obj: handles?.leftBrakeLeverGroup ?? null,
            basePos: handles?.leftBrakeLeverBasePos ?? new THREE.Vector3(),
          };
        case 'rightBrakeLever':
          return {
            obj: handles?.rightBrakeLeverGroup ?? null,
            basePos: handles?.rightBrakeLeverBasePos ?? new THREE.Vector3(),
          };
        case 'shifter':
          return {
            obj: handles?.shifterGroup ?? null,
            basePos: handles?.shifterBasePos ?? new THREE.Vector3(),
          };
      }
    },
    []
  );

  const getWheelsetTargetObject = useCallback(
    (
      bike: BuiltTrackBike | null,
      targetSide: 'cog' | 'frontWheel' | 'rearWheel'
    ): { obj: THREE.Object3D | null; basePos: THREE.Vector3 } => {
      if (!bike) return { obj: null, basePos: new THREE.Vector3() };
      if (targetSide === 'cog') {
        return {
          obj: bike.studioHandles?.cogGroup ?? null,
          basePos: bike.studioHandles?.cogBasePos ?? new THREE.Vector3(),
        };
      }
      const wantedSide = targetSide === 'frontWheel' ? 'front' : 'rear';
      let found: THREE.Object3D | null = null;
      bike.root.traverse((child) => {
        if (
          !found &&
          child.userData?.studioKind === 'devCustomWheelsetPart' &&
          child.userData?.wheelSide === wantedSide
        ) {
          found = child;
        }
      });
      return { obj: found, basePos: new THREE.Vector3() };
    },
    []
  );

  // Sync gizmo object transform back into draftBike (or wsDraft in Wheelsets mode)
  const commitSceneObjectToDraft = useCallback(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle?.bike) return;
    const round3 = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(3)) : 0);
    const round1 = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(1)) : 0);
    const safeScale = (n: number) => Math.max(0.05, Math.min(5, round3(n)));

    if (activeTabRef.current === 'camera') {
      if (bundle.cameraRigGroup && bundle.sprintRider) {
        const tgt = cameraTargetRef.current;
        const anchor = tgt === 'chest' ? bundle.sprintRider.chestAnchor : bundle.sprintRider.faceAnchor;
        const baseMount = bundle.sprintRider.baseCameraMounts[tgt];
        const parentObj = anchor.parent;
        if (parentObj) {
          parentObj.updateMatrixWorld(true);
          bundle.cameraRigGroup.updateMatrixWorld(true);
          const pInv = new THREE.Matrix4().copy(parentObj.matrixWorld).invert();
          const localMat = new THREE.Matrix4().multiplyMatrices(pInv, bundle.cameraRigGroup.matrixWorld);
          const lPos = new THREE.Vector3();
          const lQuat = new THREE.Quaternion();
          const lScale = new THREE.Vector3();
          localMat.decompose(lPos, lQuat, lScale);
          const bInv = baseMount.quat.clone().invert();
          const posOffset = lPos.sub(baseMount.pos).applyQuaternion(bInv);
          const rotQuat = bInv.clone().multiply(lQuat);
          const rotEuler = new THREE.Euler().setFromQuaternion(rotQuat, 'YXZ');
          const clampPos = (v: number) => Math.max(-0.6, Math.min(0.6, round3(v)));
          const clampDeg = (v: number) =>
            Math.max(-85, Math.min(85, Number.isFinite(v) ? Number(v.toFixed(1)) : 0));
          const nextPos: [number, number, number] = [
            clampPos(posOffset.x),
            clampPos(posOffset.y),
            clampPos(posOffset.z),
          ];
          const nextRotDeg: [number, number, number] = [
            clampDeg(THREE.MathUtils.radToDeg(rotEuler.x)),
            clampDeg(THREE.MathUtils.radToDeg(rotEuler.y)),
            clampDeg(THREE.MathUtils.radToDeg(rotEuler.z)),
          ];
          const fieldKey = tgt === 'chest' ? 'chest' : 'firstPerson';
          const updatedCfg = normalizeDevCameraRigConfig({
            ...cameraDraftRef.current,
            [fieldKey]: {
              ...cameraDraftRef.current[fieldKey],
              pos: nextPos,
              rotDeg: nextRotDeg,
            },
            updatedAt: new Date().toISOString(),
          });
          cameraDraftRef.current = updatedCfg;
          setCameraDraft(updatedCfg);
          bundle.sprintRider?.setCameraConfig?.(updatedCfg);
          bundle.syncCameraRigPose(false);
        }
      }
      return;
    }

    if (activeTabRef.current === 'sprinting') {
      const obj = bundle.transform.object;
      const pid = obj?.userData?.studioKind === 'sprintPoint'
        ? (obj.userData.pointId as DevSprintRigPointId)
        : null;
      if (obj && pid && bundle.sprintRider) {
        const activeCh = sprintPreviewChassisRef.current;
        const activeFrameKey = selectedSprintFrameKeyRef.current;
        if (pid === 'head' && bundle.transform.getMode() === 'rotate') {
          const clampDeg = (v: number) =>
            Math.max(-85, Math.min(85, Number.isFinite(v) ? Number(v.toFixed(1)) : 0));
          const euler = new THREE.Euler().setFromQuaternion(obj.quaternion, 'YXZ');
          const nextRot: [number, number, number] = [
            clampDeg(THREE.MathUtils.radToDeg(euler.x)),
            clampDeg(THREE.MathUtils.radToDeg(euler.y)),
            clampDeg(THREE.MathUtils.radToDeg(euler.z)),
          ];
          setSprintDraft((prev) => ({
            ...prev,
            headRotationDeg: nextRot,
            updatedAt: new Date().toISOString(),
          }));
          return;
        }
        const offset = computeClampedSprintHandleOffset(
          pid,
          obj.position,
          bundle.sprintRider,
          resolveCharConfigForFrameKey(activeFrameKey, activeCh).overallScale
        );
        const nextCfg = updateSprintRigPointWithMirror(
          sprintDraftRef.current,
          pid,
          offset
        );
        sprintDraftRef.current = nextCfg;
        setSprintDraft(nextCfg);
      }
      return;
    }

    if (activeTabRef.current === 'modelling' && modellingSubModeRef.current === 'wheelsets') {
      const curWs = wsDraftRef.current;
      if (!curWs) return;
      const side = wsSelectedTargetRef.current;
      const { obj, basePos } = getWheelsetTargetObject(bundle.bike, side);
      if (!obj) return;
      const nextTx: DevTransform3D = normalizeDevTransform({
        pos: [
          round3(obj.position.x - basePos.x),
          round3(obj.position.y - basePos.y),
          round3(obj.position.z - basePos.z),
        ],
        rot: [
          round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ],
        scale: [safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z)],
      });
      setWsDraft((prev) => {
        if (!prev) return prev;
        if (side === 'cog') {
          return { ...prev, cogTransform: nextTx };
        }
        if (side === 'frontWheel' && prev.frontWheelPart) {
          return { ...prev, frontWheelPart: { ...prev.frontWheelPart, transform: nextTx } };
        }
        if (side === 'rearWheel' && prev.rearWheelPart) {
          return { ...prev, rearWheelPart: { ...prev.rearWheelPart, transform: nextTx } };
        }
        return prev;
      });
      return;
    }

    const target = selectedTargetRef.current;
    const { obj, basePos } = getTargetObjectForBuiltBike(bundle.bike, target);
    if (!obj) return;

    if (target.kind === 'forkPivot') {
      const px = Math.max(-2, Math.min(2, round3(obj.position.x - basePos.x)));
      const py = Math.max(-2, Math.min(2, round3(obj.position.y - basePos.y)));
      const pz = Math.max(-2, Math.min(2, round3(obj.position.z - basePos.z)));
      const rotX = round1(THREE.MathUtils.radToDeg(obj.rotation.x));
      const rotY = round1(THREE.MathUtils.radToDeg(obj.rotation.y));
      const rotZ = round1(THREE.MathUtils.radToDeg(obj.rotation.z));
      setDraftBike((prev) => ({
        ...prev,
        fitment: {
          ...prev.fitment,
          forkPivotX: px,
          forkPivotY: py,
          forkPivotZ: pz,
          ...(gizmoMode === 'rotate'
            ? {
                forkPivotRotX: Math.max(-180, Math.min(180, (prev.fitment.forkPivotRotX ?? 0) + rotX)),
                forkPivotRotY: Math.max(-180, Math.min(180, (prev.fitment.forkPivotRotY ?? 0) + rotY)),
                forkPivotRotZ: Math.max(-180, Math.min(180, (prev.fitment.forkPivotRotZ ?? 0) + rotZ)),
              }
            : {}),
        },
      }));
      return;
    }

    if (target.kind === 'cableEnd') {
      const k = target.key;
      const clampPos = (n: number) => Math.max(-2, Math.min(2, round3(n)));
      const clampDeg = (n: number) => Math.max(-180, Math.min(180, round1(n)));
      setDraftBike((prev) => ({
        ...prev,
        fitment: {
          ...prev.fitment,
          [`${k}X`]: clampPos(obj.position.x - basePos.x),
          [`${k}Y`]: clampPos(obj.position.y - basePos.y),
          [`${k}Z`]: clampPos(obj.position.z - basePos.z),
          [`${k}RotX`]: clampDeg(THREE.MathUtils.radToDeg(obj.rotation.x)),
          [`${k}RotY`]: clampDeg(THREE.MathUtils.radToDeg(obj.rotation.y)),
          [`${k}RotZ`]: clampDeg(THREE.MathUtils.radToDeg(obj.rotation.z)),
        },
      }));
      return;
    }

    if (target.kind === 'imported') {
      const nextTx: DevTransform3D = normalizeDevTransform({
        pos: [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
        rot: [
          round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ],
        scale: [safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z)],
      });
      const srcPart = draftBikeRef.current.importedParts.find((p) => p.id === target.partId);
      if (srcPart?.duplicateBothSides) {
        const oppTx = transformForOppositePedalSide(nextTx, srcPart.oppositeSideMode ?? 'mirrorX');
        bundle.bike.root.traverse((node) => {
          if (
            node instanceof THREE.Group &&
            node.userData?.studioKind === 'devImported' &&
            node.userData?.devPartId === target.partId &&
            node.userData?.devOppositeDuplicate
          ) {
            node.position.set(oppTx.pos[0], oppTx.pos[1], oppTx.pos[2]);
            node.rotation.set(
              THREE.MathUtils.degToRad(oppTx.rot[0]),
              THREE.MathUtils.degToRad(oppTx.rot[1]),
              THREE.MathUtils.degToRad(oppTx.rot[2])
            );
            node.scale.set(oppTx.scale[0], oppTx.scale[1], oppTx.scale[2]);
          }
        });
      }
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) =>
          p.id === target.partId ? { ...p, transform: nextTx } : p
        ),
      }));
      return;
    }

    if (target.kind === 'importedSub') {
      const nextSubTx: DevTransform3D = normalizeDevTransform({
        pos: [
          round3(obj.position.x - basePos.x),
          round3(obj.position.y - basePos.y),
          round3(obj.position.z - basePos.z),
        ],
        rot: [
          round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
          round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ],
        scale: [safeScale(obj.scale.x), safeScale(obj.scale.y), safeScale(obj.scale.z)],
      });
      const srcPart = draftBikeRef.current.importedParts.find((p) => p.id === target.partId);
      if (srcPart?.duplicateBothSides) {
        const oppSubTx = transformSubPartForOppositeSide(
          nextSubTx,
          srcPart.oppositeSideMode ?? 'mirrorX'
        );
        bundle.bike.root.traverse((node) => {
          if (
            node instanceof THREE.Group &&
            node.userData?.studioKind === 'devImportedSub' &&
            node.userData?.devPartId === target.partId &&
            node.userData?.subNodeId === target.subNodeId &&
            node.userData?.devOppositeDuplicate &&
            String(node.name || '').startsWith('devSub:')
          ) {
            applySubPartTransformToPivot(node, oppSubTx);
          }
        });
      }
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) =>
          p.id === target.partId
            ? {
                ...p,
                subPartTransforms: {
                  ...(p.subPartTransforms ?? {}),
                  [target.subNodeId]: nextSubTx,
                },
              }
            : p
        ),
      }));
      return;
    }

    const slot = target.slot;
    const posKeys = FITMENT_POS_KEYS[slot];
    const curDraft = draftBikeRef.current;
    const curPreviewCfg = previewBikeConfigRef.current;
    const isUnderForkPivot =
      slot === 'fork' ||
      slot === 'stem' ||
      slot === 'handlebar' ||
      slot === 'frontWheel';
    const pivotOffsetX = isUnderForkPivot ? curDraft.fitment.forkPivotX ?? 0 : 0;
    const pivotOffsetY = isUnderForkPivot ? curDraft.fitment.forkPivotY ?? 0 : 0;
    const pivotOffsetZ = isUnderForkPivot ? curDraft.fitment.forkPivotZ ?? 0 : 0;

    const extraX = slot === 'handlebar' ? curDraft.fitment.stemX ?? 0 : 0;
    const extraY = slot === 'handlebar' ? curDraft.fitment.stemY ?? 0 : 0;
    const extraZ = slot === 'handlebar' ? curDraft.fitment.stemZ ?? 0 : 0;

    const scenePosOffset: [number, number, number] = [
      round3(obj.position.x - (basePos.x - pivotOffsetX) - extraX),
      round3(obj.position.y - (basePos.y - pivotOffsetY) - extraY),
      round3(obj.position.z - (basePos.z - pivotOffsetZ) - extraZ),
    ];

    const stockFitDefaults =
      curDraft.chassis === 'mtb' ? DEFAULT_ELVES_NANDOR_FITMENT : DEFAULT_TSUNAMI_FITMENT;
    const effectiveBaseFit = {
      ...DEFAULT_FITMENT,
      ...stockFitDefaults,
      ...curDraft.fitment,
    };
    const baseRotX =
      slot === 'fork'
        ? effectiveBaseFit.forkRotX
        : slot === 'stem'
        ? effectiveBaseFit.stemRotX
        : slot === 'handlebar'
        ? effectiveBaseFit.handlebarRotX
        : slot === 'leftBrakeLever'
        ? effectiveBaseFit.leftBrakeLeverRotX
        : slot === 'rightBrakeLever'
        ? effectiveBaseFit.rightBrakeLeverRotX
        : slot === 'shifter'
        ? effectiveBaseFit.shifterRotX
        : 0;
    const baseRotY =
      slot === 'fork'
        ? effectiveBaseFit.forkRotY
        : slot === 'stem'
        ? effectiveBaseFit.stemRotY
        : slot === 'handlebar'
        ? effectiveBaseFit.handlebarRotY
        : slot === 'leftBrakeLever'
        ? effectiveBaseFit.leftBrakeLeverRotY
        : slot === 'rightBrakeLever'
        ? effectiveBaseFit.rightBrakeLeverRotY
        : slot === 'shifter'
        ? effectiveBaseFit.shifterRotY
        : 0;
    const baseRotZ =
      slot === 'fork'
        ? effectiveBaseFit.forkRotZ
        : slot === 'stem'
        ? effectiveBaseFit.stemRotZ
        : slot === 'handlebar'
        ? effectiveBaseFit.handlebarRotZ
        : slot === 'leftBrakeLever'
        ? effectiveBaseFit.leftBrakeLeverRotZ
        : slot === 'rightBrakeLever'
        ? effectiveBaseFit.rightBrakeLeverRotZ
        : slot === 'shifter'
        ? effectiveBaseFit.shifterRotZ
        : 0;
    const baseScaleX =
      slot === 'fork'
        ? Math.max(0.05, effectiveBaseFit.forkScaleX)
        : slot === 'stem'
        ? Math.max(0.05, effectiveBaseFit.stemScaleX)
        : 1;
    const baseScaleY =
      slot === 'fork'
        ? Math.max(0.05, effectiveBaseFit.forkScaleY)
        : slot === 'stem'
        ? Math.max(0.05, effectiveBaseFit.stemScaleY)
        : 1;
    const baseScaleZ =
      slot === 'fork'
        ? Math.max(0.05, effectiveBaseFit.forkScaleZ)
        : slot === 'stem'
        ? Math.max(0.05, effectiveBaseFit.stemScaleZ)
        : 1;

    const sceneRotOffset: [number, number, number] = [
      round1(THREE.MathUtils.radToDeg(obj.rotation.x) - baseRotX),
      round1(THREE.MathUtils.radToDeg(obj.rotation.y) - baseRotY),
      round1(THREE.MathUtils.radToDeg(obj.rotation.z) - baseRotZ),
    ];
    const sceneScaleRatio: [number, number, number] = [
      safeScale(obj.scale.x / baseScaleX),
      safeScale(obj.scale.y / baseScaleY),
      safeScale(obj.scale.z / baseScaleZ),
    ];

    const vKey = activeEditRuleKeyRef.current;

    if (vKey) {
      const nextVarMap = { ...(curDraft.variantTransforms ?? {}) };
      const cleanedSlotMap = { ...(nextVarMap[vKey] ?? {}) };
      delete cleanedSlotMap[slot];
      nextVarMap[vKey] = cleanedSlotMap;
      const baseResolved = resolveDevBikeSlotTransforms(
        {
          chassis: curDraft.chassis,
          partTransforms: curDraft.partTransforms,
          variantTransforms: nextVarMap,
        },
        curPreviewCfg
      )[slot];
      const fitVals: [number, number, number] = posKeys
        ? [
            curDraft.fitment[posKeys[0]] ?? 0,
            curDraft.fitment[posKeys[1]] ?? 0,
            curDraft.fitment[posKeys[2]] ?? 0,
          ]
        : [0, 0, 0];
      const nextVarTx = normalizeDevTransform({
        pos: [
          round3(scenePosOffset[0] - fitVals[0] - (baseResolved?.pos[0] ?? 0)),
          round3(scenePosOffset[1] - fitVals[1] - (baseResolved?.pos[1] ?? 0)),
          round3(scenePosOffset[2] - fitVals[2] - (baseResolved?.pos[2] ?? 0)),
        ],
        rot: [
          round1(sceneRotOffset[0] - (baseResolved?.rot[0] ?? 0)),
          round1(sceneRotOffset[1] - (baseResolved?.rot[1] ?? 0)),
          round1(sceneRotOffset[2] - (baseResolved?.rot[2] ?? 0)),
        ],
        scale: [
          safeScale(sceneScaleRatio[0] / Math.max(0.05, baseResolved?.scale[0] ?? 1)),
          safeScale(sceneScaleRatio[1] / Math.max(0.05, baseResolved?.scale[1] ?? 1)),
          safeScale(sceneScaleRatio[2] / Math.max(0.05, baseResolved?.scale[2] ?? 1)),
        ],
      });
      setDraftBike((prev) => ({
        ...prev,
        variantTransforms: {
          ...(prev.variantTransforms ?? {}),
          [vKey]: {
            ...(prev.variantTransforms?.[vKey] ?? {}),
            [slot]: nextVarTx,
          },
        },
      }));
      return;
    }

    const activeVarOnly = resolveDevBikeSlotTransforms(
      {
        chassis: curDraft.chassis,
        partTransforms: {},
        variantTransforms: curDraft.variantTransforms,
      },
      curPreviewCfg
    )[slot];
    const totalBasePos: [number, number, number] = [
      round3(scenePosOffset[0] - (activeVarOnly?.pos[0] ?? 0)),
      round3(scenePosOffset[1] - (activeVarOnly?.pos[1] ?? 0)),
      round3(scenePosOffset[2] - (activeVarOnly?.pos[2] ?? 0)),
    ];
    const s0 = splitSlotPosForDraft(slot, totalBasePos[0]);
    const s1 = splitSlotPosForDraft(slot, totalBasePos[1]);
    const s2 = splitSlotPosForDraft(slot, totalBasePos[2]);
    const baseRotDeg: [number, number, number] = [
      round1(sceneRotOffset[0] - (activeVarOnly?.rot[0] ?? 0)),
      round1(sceneRotOffset[1] - (activeVarOnly?.rot[1] ?? 0)),
      round1(sceneRotOffset[2] - (activeVarOnly?.rot[2] ?? 0)),
    ];
    const baseScl: [number, number, number] = [
      safeScale(sceneScaleRatio[0] / Math.max(0.05, activeVarOnly?.scale[0] ?? 1)),
      safeScale(sceneScaleRatio[1] / Math.max(0.05, activeVarOnly?.scale[1] ?? 1)),
      safeScale(sceneScaleRatio[2] / Math.max(0.05, activeVarOnly?.scale[2] ?? 1)),
    ];

    setDraftBike((prev) => ({
      ...prev,
      ...(posKeys
        ? {
            fitment: {
              ...prev.fitment,
              [posKeys[0]]: s0.fitVal,
              [posKeys[1]]: s1.fitVal,
              [posKeys[2]]: s2.fitVal,
            },
          }
        : {}),
      partTransforms: {
        ...prev.partTransforms,
        [slot]: {
          pos: posKeys ? [s0.extraVal, s1.extraVal, s2.extraVal] : totalBasePos,
          rot: baseRotDeg,
          scale: baseScl,
        },
      },
    }));
  }, [getTargetObjectForBuiltBike, getWheelsetTargetObject, gizmoMode]);

  const commitSceneObjectRef = useRef(commitSceneObjectToDraft);
  commitSceneObjectRef.current = commitSceneObjectToDraft;

  // Mount Three.js 3D viewport when Modelling or Custom Wheelsets tab is active (single clean WebGLRenderer)
  useEffect(() => {
    if (!is3DTab) return;
    const container = viewportRef.current;
    if (!container) return;

    const isInIframe =
      typeof window !== 'undefined' &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isInIframe,
      preserveDrawingBuffer: false,
      powerPreference: isInIframe ? 'default' : 'high-performance',
    });
    const isSoftwareGl = (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl || isInIframe ? 1 : 1.5));

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0a09);

    const roomEnv = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1c1917, 0.7);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.0);
    keyLight.position.set(-2.5, 4.0, 2.5);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.1);
    rimLight.position.set(2.5, 2.0, -2.5);
    scene.add(hemi, keyLight, rimLight);

    const gridHelper = new THREE.GridHelper(3.8, 19, 0x57534e, 0x292524);
    const axesHelper = new THREE.AxesHelper(0.32);
    axesHelper.position.set(0, 0.002, 0);
    scene.add(gridHelper, axesHelper);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 40);
    camera.position.set(-1.38, 0.88, 1.38);
    const povCamera = new THREE.PerspectiveCamera(92, 16 / 9, 0.04, 40);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 0.54, -0.05);
    orbit.enableDamping = false;
    orbit.minDistance = 0.45;
    orbit.maxDistance = 5.5;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    transform.setMode(gizmoMode);
    scene.add(transform.getHelper());
    const _sprintHeadEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _camAnchorPos = new THREE.Vector3();
    const _camAnchorQuat = new THREE.Quaternion();
    const _camParentInv = new THREE.Matrix4();
    const _camLocalMat = new THREE.Matrix4();
    const _camLocalPos = new THREE.Vector3();
    const _camLocalQuat = new THREE.Quaternion();
    const _camLocalScale = new THREE.Vector3();
    const _camBaseQuatInv = new THREE.Quaternion();
    const _camRotOffsetQuat = new THREE.Quaternion();
    const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _rendererSize = new THREE.Vector2();

    const maxAniso = isSoftwareGl || isInIframe ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const textures = createProceduralTextures(maxAniso);

    let disposed = false;
    let renderPending = false;
    let rafId = 0;

    const requestRender = () => {
      if (disposed || renderPending) return;
      renderPending = true;
      rafId = window.requestAnimationFrame(() => {
        renderPending = false;
        if (disposed) return;
        renderer.getSize(_rendererSize);
        const sizeW = Math.max(1, Math.round(_rendererSize.x));
        const sizeH = Math.max(1, Math.round(_rendererSize.y));
        const b = sceneBundleRef.current;

        if (activeTabRef.current === 'camera' && b?.sprintRider && b.cameraRigGroup) {
          const layout = cameraViewLayoutRef.current;
          const rider = b.sprintRider;
          const rigGroup = b.cameraRigGroup;
          const gizmoHelper = transform.getHelper();
          const prevGizmoVis = gizmoHelper.visible;
          const prevRigVis = rigGroup.visible;

          const renderPovPass = (vx: number, vy: number, vw: number, vh: number) => {
            if (vw < 4 || vh < 4) return;
            b.povCamera.aspect = vw / vh;
            b.povCamera.updateProjectionMatrix();
            rider.setHeadHidden(true);
            rider.setTorsoHidden(true);
            rigGroup.visible = false;
            gizmoHelper.visible = false;
            renderer.setViewport(vx, vy, vw, vh);
            renderer.setScissor(vx, vy, vw, vh);
            renderer.setScissorTest(true);
            renderer.render(scene, b.povCamera);
          };

          const renderRigPass = () => {
            camera.aspect = sizeW / Math.max(1, sizeH);
            camera.updateProjectionMatrix();
            rider.setHeadHidden(false);
            rider.setTorsoHidden(false);
            rigGroup.visible = true;
            gizmoHelper.visible = prevGizmoVis;
            renderer.setViewport(0, 0, sizeW, sizeH);
            renderer.setScissorTest(false);
            renderer.render(scene, camera);
          };

          if (layout === 'pov-only') {
            renderPovPass(0, 0, sizeW, sizeH);
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, sizeW, sizeH);
            rider.setHeadHidden(false);
            rider.setTorsoHidden(false);
            rigGroup.visible = prevRigVis;
            gizmoHelper.visible = prevGizmoVis;
          } else if (layout === 'rig-only') {
            renderRigPass();
          } else {
            renderRigPass();
            const pipW = Math.max(120, Math.round(sizeW * 0.36));
            const pipH = Math.max(84, Math.round(pipW * (9 / 16)));
            const pad = 12;
            if (sizeW > pipW + pad * 2 && sizeH > pipH + pad * 2) {
              renderPovPass(sizeW - pipW - pad, pad, pipW, pipH);
            }
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, sizeW, sizeH);
            rider.setHeadHidden(false);
            rider.setTorsoHidden(false);
            rigGroup.visible = prevRigVis;
            gizmoHelper.visible = prevGizmoVis;
          }
          return;
        }

        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, sizeW, sizeH);
        renderer.render(scene, camera);
      });
    };

    const syncStandPreview = (rearLocal: THREE.Vector3, groundOffset: number) => {
      const b = sceneBundleRef.current;
      if (!b || disposed) return;
      const wx = Number(rearLocal.x.toFixed(4));
      const wy = Number((rearLocal.y + groundOffset).toFixed(4));
      const wz = Number(rearLocal.z.toFixed(4));
      const nextKey = `${wx}:${wy}:${wz}`;
      if (b.standPreviewGroup && b.lastStandKey === nextKey) {
        b.standPreviewGroup.visible = showStandPreviewRef.current;
        return;
      }

      if (b.standPreviewGroup) {
        b.standPreviewGroup.removeFromParent();
        for (const d of b.standDisposables) d.dispose();
        b.standPreviewGroup = null;
        b.standDisposables = [];
      }

      const sGroup = new THREE.Group();
      sGroup.name = 'DevRearHubStandPreview';
      sGroup.userData = { studioKind: 'guide' };
      const sDisposables: Array<{ dispose: () => void }> = [];

      const cradleY = Math.max(0.08, wy);
      const standMesh = createRearHubBikeStand(sDisposables, wz, cradleY, 0.005);
      standMesh.position.x = wx;
      sGroup.add(standMesh);

      const lineMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      const axleLineGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.25, 10);
      axleLineGeo.rotateZ(Math.PI / 2);
      const pivotRingGeo = new THREE.TorusGeometry(0.044, 0.0038, 8, 28);
      pivotRingGeo.rotateY(Math.PI / 2);
      const pivotDotGeo = new THREE.SphereGeometry(0.011, 12, 10);
      sDisposables.push(lineMat, axleLineGeo, pivotRingGeo, pivotDotGeo);

      const axleLineMesh = new THREE.Mesh(axleLineGeo, lineMat);
      axleLineMesh.position.set(wx, wy, wz);
      const pivotRingMesh = new THREE.Mesh(pivotRingGeo, lineMat);
      pivotRingMesh.position.set(wx, wy, wz);
      const pivotDotMesh = new THREE.Mesh(pivotDotGeo, lineMat);
      pivotDotMesh.position.set(wx, wy, wz);

      sGroup.add(axleLineMesh, pivotRingMesh, pivotDotMesh);
      sGroup.traverse((child) => {
        child.userData = { studioKind: 'guide' };
      });
      sGroup.visible = showStandPreviewRef.current;

      scene.add(sGroup);
      b.standPreviewGroup = sGroup;
      b.standDisposables = sDisposables;
      b.lastStandKey = nextKey;
    };

    const attachTargetGizmo = () => {
      const b = sceneBundleRef.current;
      if (!b || !b.bike) {
        transform.detach();
        return;
      }
      if (activeTabRef.current === 'camera') {
        const mode = cameraGizmoModeRef.current;
        transform.setMode(mode);
        transform.setSpace('local');
        if (cameraViewLayoutRef.current === 'pov-only' || !b.cameraRigGroup) {
          transform.detach();
          transform.getHelper().visible = false;
        } else {
          transform.getHelper().visible = true;
          transform.attach(b.cameraRigGroup);
        }
        requestRender();
        return;
      }
      transform.getHelper().visible = true;
      if (activeTabRef.current === 'sprinting') {
        const mode =
          sprintSelectedPointRef.current === 'head' ? sprintGizmoModeRef.current : 'translate';
        transform.setMode(mode);
        transform.setSpace(mode === 'rotate' ? 'local' : 'world');
        if (!showSprintRigHandlesRef.current) {
          transform.detach();
          requestRender();
          return;
        }
        const handle = b.sprintHandles[sprintSelectedPointRef.current] ?? null;
        if (handle) {
          transform.attach(handle);
        } else {
          transform.detach();
        }
        requestRender();
        return;
      }
      transform.setSpace('world');
      if (activeTabRef.current === 'modelling' && modellingSubModeRef.current === 'wheelsets') {
        const { obj } = wsDraftRef.current
          ? getWheelsetTargetObject(b.bike, wsSelectedTargetRef.current)
          : { obj: null };
        if (obj) {
          transform.attach(obj);
        } else {
          transform.detach();
        }
        requestRender();
        return;
      }
      if (activeTabRef.current === 'biketune' || activeTabRef.current === 'character') {
        transform.detach();
        requestRender();
        return;
      }
      const { obj } = getTargetObjectForBuiltBike(b.bike, selectedTargetRef.current);
      if (obj) {
        transform.attach(obj);
      } else {
        transform.detach();
      }
      requestRender();
    };

    const syncSprintPose = (skipHandleId: DevSprintRigPointId | null = null) => {
      const b = sceneBundleRef.current;
      if (!b?.bike || !b.sprintRider || disposed) return;
      const activeCh = sprintPreviewChassisRef.current;
      const activeFrameKey = selectedSprintFrameKeyRef.current;
      const cfg = sprintDraftRef.current;
      const sprintAmt = sprintPreviewAmountRef.current;
      const isMtb = activeCh === 'mtb';
      const crankRad = sprintCrankAngleRef.current;
      const swayPhase = sprintSwayPhaseRef.current;
      const rockAngle = computeSprintSwayTarget({
        isMtb,
        crankAngle: isMtb ? crankRad : sprintFixieSwayPhaseRef.current,
        swayPhase,
        sprintIntensity: sprintAmt,
        swayAggressiveness: cfg.swayAggressiveness,
        speedMps: 12,
      });

      b.bike.framePivot.rotation.set(0, 0, -rockAngle, 'YXZ');
      b.bike.root.position.set(0, Math.abs(Math.sin(rockAngle)) * 0.015, 0);
      b.bike.updateDrivetrain(crankRad * 2.4, crankRad * 2.4, crankRad, 0, performance.now() * 0.001);

      b.sprintRider.updatePose({
        leftPedal: b.bike.leftPedalLocalPos,
        rightPedal: b.bike.rightPedalLocalPos,
        leftGrip: b.bike.leftGripLocalPos,
        rightGrip: b.bike.rightGripLocalPos,
        saddlePos: b.bike.saddleTopLocalPos,
        tuckAmount: 0.25,
        sprintAmount: sprintAmt,
        skidAmount: 0,
        brakeAmount: 0,
        isMtb,
        leanAngle: 0,
        bikeRockAngle: rockAngle,
        sprintConfig: cfg,
        characterConfig: resolveCharConfigForFrameKey(activeFrameKey, activeCh),
      });

      if (b.sprintRigGroup) {
        b.sprintRigGroup.visible = showSprintRigHandlesRef.current;
      }

      const activeId = sprintSelectedPointRef.current;
      const headRot = cfg.headRotationDeg ?? [0, 0, 0];
      for (const meta of SPRINT_POINT_META) {
        const mesh = b.sprintHandles[meta.id];
        const mat = b.sprintHandleMaterials[meta.id];
        const base = b.sprintRider.baseAnchors[meta.id];
        const off = cfg.points[meta.id];
        if (mesh && skipHandleId !== meta.id) {
          mesh.position.set(base.x + off[0], base.y + off[1], base.z + off[2]);
          if (meta.id === 'head') {
            mesh.rotation.set(
              THREE.MathUtils.degToRad(headRot[0]),
              THREE.MathUtils.degToRad(headRot[1]),
              THREE.MathUtils.degToRad(headRot[2]),
              'YXZ'
            );
          }
        }
        if (mesh) {
          const isSel = meta.id === activeId;
          mesh.scale.setScalar(isSel ? 1.42 : 0.95);
          if (mat) {
            mat.emissiveIntensity = isSel ? 1.45 : 0.45;
            mat.opacity = isSel ? 1.0 : 0.85;
          }
        }
      }

      if (b.sprintPullLines) {
        const posAttr = b.sprintPullLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        let idx = 0;
        for (const meta of SPRINT_POINT_META) {
          const base = b.sprintRider.baseAnchors[meta.id];
          const mesh = b.sprintHandles[meta.id];
          const px = mesh ? mesh.position.x : base.x;
          const py = mesh ? mesh.position.y : base.y;
          const pz = mesh ? mesh.position.z : base.z;
          arr[idx++] = base.x;
          arr[idx++] = base.y;
          arr[idx++] = base.z;
          arr[idx++] = px;
          arr[idx++] = py;
          arr[idx++] = pz;
        }
        posAttr.needsUpdate = true;
      }

      if (b.sprintBoneLines) {
        const posAttr = b.sprintBoneLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const j = b.sprintRider.joints;
        let idx = 0;
        const pushSeg = (a: THREE.Vector3, c: THREE.Vector3) => {
          arr[idx++] = a.x;
          arr[idx++] = a.y;
          arr[idx++] = a.z;
          arr[idx++] = c.x;
          arr[idx++] = c.y;
          arr[idx++] = c.z;
        };
        pushSeg(j.hips, j.chest);
        pushSeg(j.chest, j.head);
        pushSeg(j.chest, j.shoulderL);
        pushSeg(j.chest, j.shoulderR);
        pushSeg(j.shoulderL, j.elbowL);
        pushSeg(j.elbowL, j.handL);
        pushSeg(j.shoulderR, j.elbowR);
        pushSeg(j.elbowR, j.handR);
        pushSeg(j.hips, j.hipL);
        pushSeg(j.hipL, j.kneeL);
        pushSeg(j.kneeL, j.footL);
        pushSeg(j.hips, j.hipR);
        pushSeg(j.hipR, j.kneeR);
        pushSeg(j.kneeR, j.footR);
        posAttr.needsUpdate = true;
      }
    };

    const syncCharacterPose = () => {
      const b = sceneBundleRef.current;
      if (!b?.bike || !b.sprintRider || disposed) return;
      const ch = charChassisRef.current;
      const isMtb = ch === 'mtb';
      const poseMode = charPoseModeRef.current;
      const sprintCfg = resolveSprintConfigForFrameKey(selectedCharFrameKeyRef.current, ch);
      const charCfg = charDraftRef.current;
      const crankRad = charCrankAngleRef.current;
      const sprintAmt = poseMode === 'sprint' ? 1.0 : 0;
      const tuckAmt = poseMode === 'aero' ? 1.0 : poseMode === 'seated' || poseMode === 'sprint' ? 0.25 : 0;
      const skidAmt = poseMode === 'skid' ? 1.0 : 0;
      const stopAmt = poseMode === 'stop' ? 1.0 : 0;
      const stopTilt = poseMode === 'stop' ? 0.16 : 0;
      const rockAngle =
        poseMode === 'sprint' && charPedalPlayingRef.current
          ? computeSprintSwayTarget({
              isMtb,
              crankAngle: isMtb ? crankRad : charFixieSwayPhaseRef.current,
              swayPhase: charSwayPhaseRef.current,
              sprintIntensity: sprintAmt,
              swayAggressiveness: sprintCfg.swayAggressiveness,
              speedMps: 12,
            })
          : 0;

      b.bike.framePivot.rotation.set(0, 0, -(rockAngle + stopTilt), 'YXZ');
      b.bike.root.position.set(0, Math.abs(Math.sin(rockAngle)) * 0.012, 0);
      b.bike.updateDrivetrain(crankRad * 2.4, crankRad * 2.4, crankRad, 0, performance.now() * 0.001);

      b.sprintRider.updatePose({
        leftPedal: b.bike.leftPedalLocalPos,
        rightPedal: b.bike.rightPedalLocalPos,
        leftGrip: b.bike.leftGripLocalPos,
        rightGrip: b.bike.rightGripLocalPos,
        saddlePos: b.bike.saddleTopLocalPos,
        tuckAmount: tuckAmt,
        sprintAmount: sprintAmt,
        skidAmount: skidAmt,
        brakeAmount: 0,
        isMtb,
        leanAngle: 0,
        bikeRockAngle: rockAngle,
        stopAmount: stopAmt,
        stopTiltAngle: stopTilt,
        sprintConfig: sprintCfg,
        characterConfig: charCfg,
      });
    };

    const syncCameraRigPose = (skipGizmoSync = false) => {
      const b = sceneBundleRef.current;
      if (!b?.bike || !b.sprintRider || disposed) return;
      const ch = cameraChassisRef.current;
      const isMtb = ch === 'mtb';
      const poseMode = cameraPoseModeRef.current;
      const sprintCfg = resolveSprintConfigForFrameKey(DEV_SPRINT_DEFAULT_FRAME_KEY, ch);
      const charCfg = resolveCharConfigForChassis(ch);
      const camCfg = cameraDraftRef.current;
      const crankRad = cameraCrankAngleRef.current;
      const sprintAmt = poseMode === 'sprint' ? 1.0 : 0;
      const tuckAmt = poseMode === 'aero' ? 1.0 : 0.25;
      const rockAngle =
        poseMode === 'sprint' && cameraPedalPlayingRef.current
          ? computeSprintSwayTarget({
              isMtb,
              crankAngle: isMtb ? crankRad : cameraFixieSwayPhaseRef.current,
              swayPhase: cameraSwayPhaseRef.current,
              sprintIntensity: sprintAmt,
              swayAggressiveness: sprintCfg.swayAggressiveness,
              speedMps: 12,
            })
          : 0;

      b.bike.framePivot.rotation.set(0, 0, -rockAngle, 'YXZ');
      b.bike.root.position.set(0, Math.abs(Math.sin(rockAngle)) * 0.012, 0);
      b.bike.updateDrivetrain(crankRad * 2.4, crankRad * 2.4, crankRad, 0, performance.now() * 0.001);

      b.sprintRider?.setCameraConfig?.(camCfg);
      b.sprintRider.updatePose({
        leftPedal: b.bike.leftPedalLocalPos,
        rightPedal: b.bike.rightPedalLocalPos,
        leftGrip: b.bike.leftGripLocalPos,
        rightGrip: b.bike.rightGripLocalPos,
        saddlePos: b.bike.saddleTopLocalPos,
        tuckAmount: tuckAmt,
        sprintAmount: sprintAmt,
        skidAmount: 0,
        brakeAmount: 0,
        isMtb,
        leanAngle: 0,
        bikeRockAngle: rockAngle,
        sprintConfig: sprintCfg,
        characterConfig: charCfg,
        cameraConfig: camCfg,
      });

      scene.updateMatrixWorld(true);
      const tgt = cameraTargetRef.current;
      const anchor = tgt === 'chest' ? b.sprintRider.chestAnchor : b.sprintRider.faceAnchor;
      anchor.getWorldPosition(_camAnchorPos);
      anchor.getWorldQuaternion(_camAnchorQuat);

      b.povCamera.position.copy(_camAnchorPos);
      b.povCamera.quaternion.copy(_camAnchorQuat);
      const targetFov =
        tgt === 'chest'
          ? clampChestMountFov(camCfg.chest.fov)
          : clampFirstPersonFov(camCfg.firstPerson.fov);
      b.povCamera.fov = targetFov;
      b.povCamera.updateProjectionMatrix();

      if (!skipGizmoSync && b.cameraRigGroup) {
        b.cameraRigGroup.position.copy(_camAnchorPos);
        b.cameraRigGroup.quaternion.copy(_camAnchorQuat);
      }
      if (b.cameraFrustumLine) {
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
        b.cameraFrustumLine.scale.set(tanHalf * (16 / 9), tanHalf, 1);
      }
    };

    const rebuildBike = () => {
      const b = sceneBundleRef.current;
      if (!b || disposed) return;
      transform.detach();

      if (b.sprintRider) {
        b.sprintRider.root.removeFromParent();
        b.sprintRider.dispose();
        b.sprintRider = null;
      }
      if (b.sprintRigGroup) {
        b.sprintRigGroup.removeFromParent();
        b.sprintRigGroup = null;
      }
      for (const d of b.sprintDisposables) d.dispose();
      b.sprintDisposables = [];
      b.sprintHandles = {};
      b.sprintHandleMaterials = {};
      b.sprintBoneLines = null;
      b.sprintPullLines = null;

      if (b.cameraRigGroup) {
        b.cameraRigGroup.removeFromParent();
        b.cameraRigGroup = null;
      }
      b.cameraFrustumLine = null;
      for (const d of b.cameraRigDisposables) d.dispose();
      b.cameraRigDisposables = [];

      if (b.bike) {
        b.bike.root.removeFromParent();
        b.bike.dispose();
        b.bike = null;
      }
      if (b.guidesGroup) {
        b.guidesGroup.removeFromParent();
        for (const d of b.guidesDisposables) d.dispose();
        b.guidesGroup = null;
        b.guidesDisposables = [];
      }

      if (b.pivotGuideGroup) {
        b.pivotGuideGroup.removeFromParent();
        for (const d of b.pivotGuideDisposables) d.dispose();
        b.pivotGuideGroup = null;
        b.pivotGuideDisposables = [];
      }

      const curStudio = studioStateRef.current;
      const currentDraft = draftBikeRef.current;
      const nextStockOverrides = { ...(curStudio.stockBikeOverrides ?? {}) };
      const nextCustomBikes = curStudio.customBikes.filter((cb) => cb.id !== currentDraft.id);
      if (currentDraft.isStockOverride) {
        nextStockOverrides[currentDraft.baseFramesetId] = currentDraft;
      } else {
        nextCustomBikes.unshift(currentDraft);
      }
      setRegisteredDevBikeProfiles({
        customBikes: nextCustomBikes,
        stockBikeOverrides: nextStockOverrides,
        customWheelsets: curStudio.customWheelsets ?? [],
        customParts: curStudio.customParts ?? [],
      });

      const inWheelsetsMode =
        activeTabRef.current === 'modelling' && modellingSubModeRef.current === 'wheelsets';
      const inSprintingMode = activeTabRef.current === 'sprinting';
      const inCharacterMode = activeTabRef.current === 'character';
      const inCameraMode = activeTabRef.current === 'camera';
      const inBikeTuneMode = activeTabRef.current === 'biketune';
      const curWs = wsDraftRef.current;
      setPreviewCustomWheelset(inWheelsetsMode ? curWs : null);

      const buildPreviewForFrameKey = (
        key: string,
        allowUnsavedDraft: boolean
      ): { cfg: BikeConfig; chassis: BikeCategory } | null => {
        if (key.startsWith('dev:')) {
          const devId = key.slice(4);
          const cb =
            curStudio.customBikes.find((x) => x.id === devId) ??
            (allowUnsavedDraft && !currentDraft.isStockOverride && currentDraft.id === devId
              ? currentDraft
              : undefined);
          if (cb) {
            return {
              chassis: cb.chassis,
              cfg: applyDevBikeToBikeConfig({ ...DEFAULT_BIKE_CONFIG }, cb),
            };
          }
          return null;
        }
        if (key.startsWith('stock:')) {
          const stockId = key.slice(6);
          const ov =
            curStudio.stockBikeOverrides?.[stockId] ??
            (allowUnsavedDraft &&
            currentDraft.isStockOverride &&
            currentDraft.baseFramesetId === stockId
              ? currentDraft
              : undefined);
          if (ov) {
            return {
              chassis: ov.chassis,
              cfg: applyDevBikeToBikeConfig({ ...DEFAULT_BIKE_CONFIG }, ov),
            };
          }
          if (stockId === 'custom') {
            return {
              chassis: 'fixie',
              cfg: { ...DEFAULT_FIXIE_STOCK_CONFIG, frameset: 'custom' },
            };
          }
          if (ALL_MTB_FRAMESETS.some((f) => f.id === stockId)) {
            return {
              chassis: 'mtb',
              cfg: {
                ...DEFAULT_MTB_STOCK_CONFIG,
                mtbFrameset: stockId as BikeConfig['mtbFrameset'],
              },
            };
          }
          const fallbackFrameId: FramesetId = FRAMESETS.some((f) => f.id === stockId)
            ? (stockId as FramesetId)
            : 'tsunami-snm100';
          return {
            chassis: 'fixie',
            cfg: {
              ...DEFAULT_FIXIE_STOCK_CONFIG,
              frameset: fallbackFrameId,
            },
          };
        }
        return null;
      };

      const tunePreview = inBikeTuneMode
        ? buildPreviewForFrameKey(selectedTuneFrameKeyRef.current, false)
        : null;
      const charFrameKey = selectedCharFrameKeyRef.current;
      const charPreview =
        inCharacterMode && charFrameKey !== DEV_CHARACTER_DEFAULT_FRAME_KEY
          ? buildPreviewForFrameKey(charFrameKey, true)
          : null;
      const sprintFrameKey = selectedSprintFrameKeyRef.current;
      const sprintPreview =
        inSprintingMode && sprintFrameKey !== DEV_SPRINT_DEFAULT_FRAME_KEY
          ? buildPreviewForFrameKey(sprintFrameKey, true)
          : null;

      const cfg: BikeConfig = inBikeTuneMode
        ? tunePreview?.cfg ?? { ...DEFAULT_FIXIE_STOCK_CONFIG }
        : inCameraMode
        ? cameraChassisRef.current === 'mtb'
          ? { ...DEFAULT_MTB_STOCK_CONFIG }
          : { ...DEFAULT_FIXIE_STOCK_CONFIG }
        : inCharacterMode
        ? charPreview?.cfg ??
          (charChassisRef.current === 'mtb'
            ? { ...DEFAULT_MTB_STOCK_CONFIG }
            : { ...DEFAULT_FIXIE_STOCK_CONFIG })
        : inSprintingMode
        ? sprintPreview?.cfg ??
          (sprintPreviewChassisRef.current === 'mtb'
            ? { ...DEFAULT_MTB_STOCK_CONFIG }
            : { ...DEFAULT_FIXIE_STOCK_CONFIG })
        : inWheelsetsMode
        ? curWs
          ? curWs.chassis === 'mtb'
            ? {
                ...DEFAULT_MTB_STOCK_CONFIG,
                mtbWheelset: `custom:${curWs.id}`,
              }
            : {
                ...DEFAULT_FIXIE_STOCK_CONFIG,
                wheelset: `custom:${curWs.id}`,
              }
          : { ...DEFAULT_FIXIE_STOCK_CONFIG }
        : applyDevBikeToBikeConfig(
            {
              ...DEFAULT_BIKE_CONFIG,
              ...previewPartsRef.current,
            },
            currentDraft
          );
      const built = buildTrackBike(cfg, textures);
      b.bike = built;
      scene.add(built.root);

      const activeChassis = inBikeTuneMode
        ? tunePreview?.chassis ?? 'fixie'
        : inCameraMode
        ? cameraChassisRef.current
        : inCharacterMode
        ? charPreview?.chassis ?? charChassisRef.current
        : inSprintingMode
        ? sprintPreview?.chassis ?? sprintPreviewChassisRef.current
        : inWheelsetsMode
        ? curWs?.chassis ?? 'fixie'
        : currentDraft.chassis;
      const guides = buildChassisGuidesGroup(activeChassis);
      guides.group.visible =
        !inWheelsetsMode &&
        !inSprintingMode &&
        !inCharacterMode &&
        !inCameraMode &&
        !inBikeTuneMode &&
        showChassisGuides;
      b.guidesGroup = guides.group;
      b.guidesDisposables = guides.disposables;
      scene.add(guides.group);

      // Attach a dedicated glowing steering-pivot ring & axis rod onto frontForkPivot
      const pvGroup = new THREE.Group();
      pvGroup.name = 'DevSteeringPivotGuide';
      pvGroup.userData = { studioKind: 'guide' };
      const pvDisposables: Array<{ dispose: () => void }> = [];
      const pvMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const ringGeo = new THREE.TorusGeometry(0.052, 0.0045, 8, 28);
      ringGeo.rotateX(Math.PI / 2);
      const rodGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.34, 10);
      pvDisposables.push(pvMat, ringGeo, rodGeo);
      const ringMesh = new THREE.Mesh(ringGeo, pvMat);
      ringMesh.userData = { studioKind: 'guide' };
      const rodMesh = new THREE.Mesh(rodGeo, pvMat);
      rodMesh.userData = { studioKind: 'guide' };
      pvGroup.add(ringMesh, rodMesh);
      const axis = built.studioHandles?.steererAxisActive ?? new THREE.Vector3(0, 1, 0);
      pvGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
      pvGroup.visible =
        !inWheelsetsMode &&
        !inSprintingMode &&
        !inCharacterMode &&
        !inCameraMode &&
        !inBikeTuneMode &&
        (showChassisGuides || selectedTargetRef.current.kind === 'forkPivot');
      built.frontForkPivot.add(pvGroup);
      b.pivotGuideGroup = pvGroup;
      b.pivotGuideDisposables = pvDisposables;

      if (!inWheelsetsMode && !inSprintingMode && !inCharacterMode && !inCameraMode && !inBikeTuneMode) {
        built.applyDevDeletedParts?.(getDevBikeEffectiveDeletedParts(currentDraft));
      }
      built.updateDrivetrain(
        0,
        0,
        THREE.MathUtils.degToRad(
          inCameraMode
            ? THREE.MathUtils.radToDeg(cameraCrankAngleRef.current)
            : inCharacterMode
            ? THREE.MathUtils.radToDeg(charCrankAngleRef.current)
            : inSprintingMode
            ? sprintCyclePhaseDegRef.current
            : crankSpinDegRef.current
        ),
        THREE.MathUtils.degToRad(
          inWheelsetsMode || inSprintingMode || inCharacterMode || inCameraMode || inBikeTuneMode
            ? 0
            : steerTestDegRef.current
        ),
        0
      );

      const cableEndsMap = built.studioHandles?.cableEnds;
      if (cableEndsMap) {
        const activeKey =
          !inWheelsetsMode &&
          !inSprintingMode &&
          !inCharacterMode &&
          !inCameraMode &&
          !inBikeTuneMode &&
          selectedTargetRef.current.kind === 'cableEnd'
            ? selectedTargetRef.current.key
            : null;
        for (const [k, handle] of Object.entries(cableEndsMap)) {
          if (!handle) continue;
          const markerScale = k === activeKey ? 1.35 : 0.95;
          handle.group.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.visible =
                !inWheelsetsMode &&
                !inSprintingMode &&
                !inCharacterMode &&
                !inCameraMode &&
                !inBikeTuneMode;
            }
          });
          for (const child of handle.group.children) {
            if (child instanceof THREE.Mesh) {
              child.scale.setScalar(markerScale);
            }
          }
        }
      }

      if (inCameraMode) {
        const rider = buildRiderRig(
          cfg.accentColor,
          undefined,
          resolveCharConfigForChassis(cameraChassisRef.current),
          cameraDraftRef.current
        );
        built.framePivot.add(rider.root);
        b.sprintRider = rider;

        const camRigGroup = new THREE.Group();
        camRigGroup.name = 'DevCameraRigProp';
        camRigGroup.rotation.order = 'YXZ';
        camRigGroup.userData = { studioKind: 'cameraRig' };

        const camBodyGeo = new THREE.BoxGeometry(0.064, 0.044, 0.042);
        const camBodyMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.38,
          metalness: 0.65,
        });
        const camBodyMesh = new THREE.Mesh(camBodyGeo, camBodyMat);
        camBodyMesh.position.set(0, 0, 0.012);

        const lensGeo = new THREE.CylinderGeometry(0.016, 0.017, 0.024, 16);
        lensGeo.rotateX(Math.PI / 2);
        const lensMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.6,
          roughness: 0.25,
          metalness: 0.8,
        });
        const lensMesh = new THREE.Mesh(lensGeo, lensMat);
        lensMesh.position.set(0, 0, -0.014);

        const frustumDepth = 0.62;
        const fVerts = new Float32Array([
          // Pyramid rays from optical origin (0,0,0) to near frustum plane (-Z)
          0, 0, 0, -frustumDepth, frustumDepth, -frustumDepth,
          0, 0, 0, frustumDepth, frustumDepth, -frustumDepth,
          0, 0, 0, frustumDepth, -frustumDepth, -frustumDepth,
          0, 0, 0, -frustumDepth, -frustumDepth, -frustumDepth,
          // Frustum far rectangle
          -frustumDepth, frustumDepth, -frustumDepth, frustumDepth, frustumDepth, -frustumDepth,
          frustumDepth, frustumDepth, -frustumDepth, frustumDepth, -frustumDepth, -frustumDepth,
          frustumDepth, -frustumDepth, -frustumDepth, -frustumDepth, -frustumDepth, -frustumDepth,
          -frustumDepth, -frustumDepth, -frustumDepth, -frustumDepth, frustumDepth, -frustumDepth,
        ]);
        const frustumGeo = new THREE.BufferGeometry();
        frustumGeo.setAttribute('position', new THREE.BufferAttribute(fVerts, 3));
        const frustumMat = new THREE.LineBasicMaterial({
          color: cameraTargetRef.current === 'chest' ? 0x34d399 : 0x38bdf8,
          transparent: true,
          opacity: 0.82,
        });
        const frustumLine = new THREE.LineSegments(frustumGeo, frustumMat);
        frustumLine.userData = { studioKind: 'cameraFrustum' };

        camRigGroup.add(camBodyMesh, lensMesh, frustumLine);
        scene.add(camRigGroup);
        b.cameraRigGroup = camRigGroup;
        b.cameraFrustumLine = frustumLine;
        b.cameraRigDisposables.push(
          camBodyGeo,
          camBodyMat,
          lensGeo,
          lensMat,
          frustumGeo,
          frustumMat
        );
      } else if (inCharacterMode) {
        const rider = buildRiderRig(cfg.accentColor, undefined, charDraftRef.current);
        built.framePivot.add(rider.root);
        b.sprintRider = rider;
      } else if (inSprintingMode) {
        const rider = buildRiderRig(
          cfg.accentColor,
          undefined,
          resolveCharConfigForFrameKey(
            sprintFrameKey,
            sprintPreview?.chassis ?? sprintPreviewChassisRef.current
          )
        );
        built.framePivot.add(rider.root);
        b.sprintRider = rider;

        const rigGroup = new THREE.Group();
        rigGroup.name = 'DevSprintRigGroup';
        const sphereGeo = new THREE.SphereGeometry(0.026, 14, 10);
        b.sprintDisposables.push(sphereGeo);

        for (const meta of SPRINT_POINT_META) {
          const mat = new THREE.MeshStandardMaterial({
            color: meta.color,
            emissive: meta.color,
            emissiveIntensity: 0.45,
            roughness: 0.35,
            transparent: true,
            opacity: 0.88,
            depthTest: false,
          });
          const handleMesh = new THREE.Mesh(sphereGeo, mat);
          handleMesh.name = `SprintHandle_${meta.id}`;
          if (meta.id === 'head') {
            handleMesh.rotation.order = 'YXZ';
          }
          handleMesh.renderOrder = 14;
          handleMesh.userData = { studioKind: 'sprintPoint', pointId: meta.id };
          rigGroup.add(handleMesh);
          b.sprintHandles[meta.id] = handleMesh;
          b.sprintHandleMaterials[meta.id] = mat;
          b.sprintDisposables.push(mat);
        }

        const pullPositions = new Float32Array(SPRINT_POINT_META.length * 2 * 3);
        const pullGeo = new THREE.BufferGeometry();
        pullGeo.setAttribute('position', new THREE.BufferAttribute(pullPositions, 3));
        const pullMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
          depthTest: false,
        });
        const pullLines = new THREE.LineSegments(pullGeo, pullMat);
        pullLines.renderOrder = 12;
        pullLines.userData = { studioKind: 'guide' };
        rigGroup.add(pullLines);
        b.sprintPullLines = pullLines;
        b.sprintDisposables.push(pullGeo, pullMat);

        const bonePositions = new Float32Array(14 * 2 * 3);
        const boneGeo = new THREE.BufferGeometry();
        boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePositions, 3));
        const boneMat = new THREE.LineBasicMaterial({
          color: 0xfef3c7,
          transparent: true,
          opacity: 0.7,
          depthTest: false,
        });
        const boneLines = new THREE.LineSegments(boneGeo, boneMat);
        boneLines.renderOrder = 11;
        boneLines.userData = { studioKind: 'guide' };
        rigGroup.add(boneLines);
        b.sprintBoneLines = boneLines;
        b.sprintDisposables.push(boneGeo, boneMat);

        built.framePivot.add(rigGroup);
        b.sprintRigGroup = rigGroup;
      }

      const rearLocal =
        built.studioHandles?.rearAxleCenterLocal ??
        new THREE.Vector3(0, 0.34, 0.49);
      syncStandPreview(rearLocal, cfg.fitment.groundOffset ?? 0);
      if (b.standPreviewGroup) {
        b.standPreviewGroup.visible =
          !inSprintingMode && !inCharacterMode && !inCameraMode && showStandPreviewRef.current;
      }

      if (inCameraMode) {
        syncCameraRigPose(false);
      } else if (inSprintingMode) {
        syncSprintPose();
      } else if (inCharacterMode) {
        syncCharacterPose();
      } else if (inBikeTuneMode && tunePreviewWheelieRef.current) {
        const pitch = THREE.MathUtils.degToRad(tuneWheelieAngleDegRef.current);
        const { offsetY, offsetZ } = computeWheeliePivotOffset({
          pitchRad: pitch,
          rearAxleY: rearLocal.y,
          rearAxleZ: rearLocal.z,
        });
        built.framePivot.rotation.set(pitch, 0, 0);
        built.framePivot.position.set(0, offsetY, offsetZ);
      }

      attachTargetGizmo();
      requestRender();
    };

    sceneBundleRef.current = {
      scene,
      camera,
      povCamera,
      orbit,
      transform,
      textures,
      bike: null,
      guidesGroup: null,
      guidesDisposables: [],
      pivotGuideGroup: null,
      pivotGuideDisposables: [],
      standPreviewGroup: null,
      standDisposables: [],
      lastStandKey: '',
      sprintRider: null,
      sprintRigGroup: null,
      sprintHandles: {},
      sprintHandleMaterials: {},
      sprintBoneLines: null,
      sprintPullLines: null,
      sprintDisposables: [],
      cameraRigGroup: null,
      cameraFrustumLine: null,
      cameraRigDisposables: [],
      syncSprintPose,
      syncCharacterPose,
      syncCameraRigPose,
      syncStandPreview,
      requestRender,
      rebuildBike,
      attachTargetGizmo,
    };

    orbit.addEventListener('change', requestRender);
    transform.addEventListener('change', requestRender);
    transform.addEventListener('objectChange', () => {
      const b = sceneBundleRef.current;
      if (!b?.bike) return;
      if (activeTabRef.current === 'camera') {
        if (b.cameraRigGroup && b.sprintRider) {
          const tgt = cameraTargetRef.current;
          const anchor = tgt === 'chest' ? b.sprintRider.chestAnchor : b.sprintRider.faceAnchor;
          const baseMount = b.sprintRider.baseCameraMounts[tgt];
          const parentObj = anchor.parent;
          if (parentObj) {
            parentObj.updateMatrixWorld(true);
            b.cameraRigGroup.updateMatrixWorld(true);
            _camParentInv.copy(parentObj.matrixWorld).invert();
            _camLocalMat.multiplyMatrices(_camParentInv, b.cameraRigGroup.matrixWorld);
            _camLocalMat.decompose(_camLocalPos, _camLocalQuat, _camLocalScale);
            _camBaseQuatInv.copy(baseMount.quat).invert();
            _camLocalPos.sub(baseMount.pos).applyQuaternion(_camBaseQuatInv);
            _camRotOffsetQuat.copy(_camBaseQuatInv).multiply(_camLocalQuat);
            _camEuler.setFromQuaternion(_camRotOffsetQuat, 'YXZ');

            const clampPos = (v: number) =>
              Math.max(-0.6, Math.min(0.6, Number.isFinite(v) ? Number(v.toFixed(3)) : 0));
            const clampDeg = (v: number) =>
              Math.max(-85, Math.min(85, Number.isFinite(v) ? Number(v.toFixed(1)) : 0));
            const nextPos: [number, number, number] = [
              clampPos(_camLocalPos.x),
              clampPos(_camLocalPos.y),
              clampPos(_camLocalPos.z),
            ];
            const nextRotDeg: [number, number, number] = [
              clampDeg(THREE.MathUtils.radToDeg(_camEuler.x)),
              clampDeg(THREE.MathUtils.radToDeg(_camEuler.y)),
              clampDeg(THREE.MathUtils.radToDeg(_camEuler.z)),
            ];
            const fieldKey = tgt === 'chest' ? 'chest' : 'firstPerson';
            const updatedCfg = normalizeDevCameraRigConfig({
              ...cameraDraftRef.current,
              [fieldKey]: {
                ...cameraDraftRef.current[fieldKey],
                pos: nextPos,
                rotDeg: nextRotDeg,
              },
              updatedAt: new Date().toISOString(),
            });
            cameraDraftRef.current = updatedCfg;
            setCameraDraft(updatedCfg);
            b.syncCameraRigPose(true);
          }
        }
        requestRender();
        return;
      }
      if (activeTabRef.current === 'sprinting') {
        const obj = transform.object;
        const pid =
          obj?.userData?.studioKind === 'sprintPoint'
            ? (obj.userData.pointId as DevSprintRigPointId)
            : null;
        if (obj && pid && b.sprintRider) {
          const activeCh = sprintPreviewChassisRef.current;
          const activeFrameKey = selectedSprintFrameKeyRef.current;
          if (pid === 'head' && transform.getMode() === 'rotate') {
            const clampDeg = (v: number) =>
              Math.max(-85, Math.min(85, Number.isFinite(v) ? Number(v.toFixed(1)) : 0));
            _sprintHeadEuler.setFromQuaternion(obj.quaternion, 'YXZ');
            const nextRot: [number, number, number] = [
              clampDeg(THREE.MathUtils.radToDeg(_sprintHeadEuler.x)),
              clampDeg(THREE.MathUtils.radToDeg(_sprintHeadEuler.y)),
              clampDeg(THREE.MathUtils.radToDeg(_sprintHeadEuler.z)),
            ];
            const nextCfg: DevSprintRigConfig = {
              ...sprintDraftRef.current,
              headRotationDeg: nextRot,
              updatedAt: new Date().toISOString(),
            };
            sprintDraftRef.current = nextCfg;
            setSprintDraft(nextCfg);
            syncSprintPose('head');
            requestRender();
            return;
          }
          const offset = computeClampedSprintHandleOffset(
            pid,
            obj.position,
            b.sprintRider,
            resolveCharConfigForFrameKey(activeFrameKey, activeCh).overallScale
          );
          const nextCfg = updateSprintRigPointWithMirror(
            sprintDraftRef.current,
            pid,
            offset
          );
          sprintDraftRef.current = nextCfg;
          setSprintDraft(nextCfg);
          syncSprintPose(pid);
        }
        requestRender();
        return;
      }
      b.bike.updateDrivetrain(
        0,
        0,
        THREE.MathUtils.degToRad(crankSpinDegRef.current),
        THREE.MathUtils.degToRad(steerTestDegRef.current),
        0
      );
      requestRender();
    });
    transform.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      orbit.enabled = !dragging;
      if (!dragging) {
        commitSceneObjectRef.current();
      }
      requestRender();
    });

    // Click-to-select 3D parts / imported assets
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      if (transform.dragging) return;
      const b = sceneBundleRef.current;
      if (!b?.bike) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (activeTabRef.current === 'character' || activeTabRef.current === 'camera') {
        return;
      }
      if (activeTabRef.current === 'sprinting') {
        if (b.sprintRigGroup && showSprintRigHandlesRef.current) {
          const rigHits = raycaster.intersectObject(b.sprintRigGroup, true);
          for (const hit of rigHits) {
            if (hit.object.userData?.studioKind === 'sprintPoint' && hit.object.userData?.pointId) {
              setSprintSelectedPoint(hit.object.userData.pointId as DevSprintRigPointId);
              return;
            }
          }
        }
        return;
      }
      const hits = raycaster.intersectObject(b.bike.root, true);
      if (activeTabRef.current === 'modelling' && modellingSubModeRef.current === 'wheelsets') {
        for (const hit of hits) {
          if (hit.object.userData?.studioKind === 'guide') continue;
          let cur: THREE.Object3D | null = hit.object;
          while (cur && cur !== b.bike.root) {
            if (cur.userData?.studioKind === 'guide') break;
            if (cur.userData?.studioKind === 'part' && cur.userData?.studioPart === 'cog') {
              setWsSelectedTarget('cog');
              return;
            }
            if (cur.userData?.studioKind === 'devCustomWheelsetPart') {
              setWsSelectedTarget(cur.userData.wheelSide === 'front' ? 'frontWheel' : 'rearWheel');
              return;
            }
            cur = cur.parent;
          }
        }
        return;
      }
      for (const hit of hits) {
        if (hit.object.userData?.studioKind === 'guide') continue;
        let cur: THREE.Object3D | null = hit.object;
        while (cur && cur !== b.bike.root) {
          if (cur.userData?.studioKind === 'guide') break;
          if (cur.userData?.studioKind === 'cableEnd' && cur.userData?.cableEndKey) {
            setSelectedTarget({ kind: 'cableEnd', key: cur.userData.cableEndKey as CableEndKey });
            return;
          }
          if (cur.userData?.studioKind === 'devImportedSub' && cur.userData?.devPartId && cur.userData?.subNodeId) {
            const pId = String(cur.userData.devPartId);
            const subId = String(cur.userData.subNodeId);
            const nodes = getDevImportedPartSubNodes(pId);
            if (nodes.length > 1) {
              setExpandedImportedParts((prev) => ({ ...prev, [pId]: true }));
              setSelectedTarget({ kind: 'importedSub', partId: pId, subNodeId: subId });
            } else {
              setSelectedTarget({ kind: 'imported', partId: pId });
            }
            return;
          }
          if (cur.userData?.studioKind === 'devImported' && cur.userData?.devPartId) {
            setSelectedTarget({ kind: 'imported', partId: String(cur.userData.devPartId) });
            return;
          }
          if (cur.userData?.studioKind === 'part' && cur.userData?.studioPart) {
            const rawPart = String(cur.userData.studioPart);
            const normalizedPart = (
              rawPart === 'seatpostBase' ? 'seatpost' : rawPart
            ) as Exclude<DevImportedPartSlot, 'accessory'>;
            if (hit.object.userData?.studioMeshKey) {
              setLastClickedSubMesh({
                key: String(hit.object.userData.studioMeshKey),
                label: String(hit.object.userData.studioMeshLabel || normalizedPart),
                slot: normalizedPart,
              });
            }
            if (SLOT_OPTIONS.some((o) => o.slot === normalizedPart)) {
              setSelectedTarget({ kind: 'slot', slot: normalizedPart });
              return;
            }
          }
          if (cur.userData?.studioKind === 'tube') {
            const tKey = String(cur.userData.tubeKey || 'frame');
            setLastClickedSubMesh({
              key: `tube:${tKey}`,
              label: `Tube: ${tKey}`,
              slot: tKey === 'fork' ? 'fork' : 'frame',
            });
            setSelectedTarget({ kind: 'slot', slot: tKey === 'fork' ? 'fork' : 'frame' });
            return;
          }
          cur = cur.parent;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    setCameraViewportSize({ w: width, h: height });
    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      setCameraViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      requestRender();
    });
    resizeObserver.observe(container);

    const cancelTsunami = onTsunamiGlbReady(() => {
      rebuildBike();
    });
    const cancelJayJo = onJayJoGlbReady(() => {
      rebuildBike();
    });
    const cancelCockpit = onAnyCockpitModelReady(() => {
      requestRender();
    });
    const cancelMtb = onAnyMtbModelReady(() => {
      rebuildBike();
    });
    const cancelDevModel = onDevCustomModelReady(() => {
      setImportedReadyTick((n) => n + 1);
      const b = sceneBundleRef.current;
      b?.attachTargetGizmo();
      b?.requestRender();
    });

    rebuildBike();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      cancelTsunami();
      cancelJayJo();
      cancelCockpit();
      cancelMtb();
      cancelDevModel();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      const b = sceneBundleRef.current;
      if (b?.sprintRider) {
        b.sprintRider.dispose();
      }
      if (b?.sprintDisposables) {
        for (const d of b.sprintDisposables) d.dispose();
      }
      if (b?.cameraRigDisposables) {
        for (const d of b.cameraRigDisposables) d.dispose();
      }
      if (b?.bike) {
        b.bike.dispose();
      }
      if (b?.guidesDisposables) {
        for (const d of b.guidesDisposables) d.dispose();
      }
      if (b?.pivotGuideDisposables) {
        for (const d of b.pivotGuideDisposables) d.dispose();
      }
      if (b?.standDisposables) {
        for (const d of b.standDisposables) d.dispose();
      }
      textures.dispose();
      gridHelper.dispose();
      axesHelper.dispose();
      envTarget.dispose();
      disposeRendererHdriCache(renderer);
      renderer.dispose();
      renderer.domElement.width = 0;
      renderer.domElement.height = 0;
      renderer.domElement.remove();
      sceneBundleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is3DTab]);

  // Sync gizmo mode, guide visibility & steer/crank test cleanly without full rebuild
  useEffect(() => {
    const b = sceneBundleRef.current;
    if (!b) return;
    const inWheelsetsMode = activeTab === 'modelling' && modellingSubMode === 'wheelsets';
    const inSprintingMode = activeTab === 'sprinting';
    const inCharacterMode = activeTab === 'character';
    const inCameraMode = activeTab === 'camera';
    const inBikeTuneMode = activeTab === 'biketune';
    const sprintMode = sprintSelectedPoint === 'head' ? sprintGizmoMode : 'translate';
    b.transform.setMode(
      inCameraMode ? cameraGizmoMode : inSprintingMode ? sprintMode : gizmoMode
    );
    b.transform.setSpace(
      inCameraMode || (inSprintingMode && sprintMode === 'rotate') ? 'local' : 'world'
    );
    if (b.guidesGroup) {
      b.guidesGroup.visible =
        !inWheelsetsMode &&
        !inSprintingMode &&
        !inCharacterMode &&
        !inCameraMode &&
        !inBikeTuneMode &&
        showChassisGuides;
    }
    if (b.standPreviewGroup) {
      b.standPreviewGroup.visible =
        !inSprintingMode && !inCharacterMode && !inCameraMode && showStandPreview;
    }
    if (b.pivotGuideGroup) {
      b.pivotGuideGroup.visible =
        !inWheelsetsMode &&
        !inSprintingMode &&
        !inCharacterMode &&
        !inCameraMode &&
        !inBikeTuneMode &&
        (showChassisGuides || selectedTarget.kind === 'forkPivot');
    }
    const cableEndsMap = b.bike?.studioHandles?.cableEnds;
    if (cableEndsMap) {
      const activeKey =
        !inWheelsetsMode &&
        !inSprintingMode &&
        !inCharacterMode &&
        !inCameraMode &&
        !inBikeTuneMode &&
        selectedTarget.kind === 'cableEnd'
          ? selectedTarget.key
          : null;
      for (const [k, handle] of Object.entries(cableEndsMap)) {
        if (!handle) continue;
        const markerScale = k === activeKey ? 1.35 : 0.95;
        handle.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.visible =
              !inWheelsetsMode &&
              !inSprintingMode &&
              !inCharacterMode &&
              !inCameraMode &&
              !inBikeTuneMode;
          }
        });
        for (const child of handle.group.children) {
          if (child instanceof THREE.Mesh) {
            child.scale.setScalar(markerScale);
          }
        }
      }
    }
    if (!inSprintingMode && !inCharacterMode && !inCameraMode) {
      b.bike?.updateDrivetrain(
        0,
        0,
        THREE.MathUtils.degToRad(crankSpinDeg),
        THREE.MathUtils.degToRad(inWheelsetsMode ? 0 : steerTestDeg),
        0
      );
    }
    if (inCameraMode) {
      b.attachTargetGizmo();
    }
    b.requestRender();
  }, [
    gizmoMode,
    sprintGizmoMode,
    sprintSelectedPoint,
    cameraGizmoMode,
    cameraViewLayout,
    cameraTarget,
    showChassisGuides,
    showStandPreview,
    steerTestDeg,
    crankSpinDeg,
    selectedTarget,
    activeTab,
    modellingSubMode,
  ]);

  // Rebuild 3D bike when structural attributes or active preview parts change
  const structuralKey = useMemo(() => {
    const importedSig = draftBike.importedParts
      .map(
        (p) =>
          `${p.id}:${p.slot}:${p.replaceStockSlot}:${Boolean(p.duplicateBothSides)}:${
            p.oppositeSideMode ?? 'mirrorX'
          }:${JSON.stringify(p.subPartSlots ?? {})}:${JSON.stringify(p.materialOverrides ?? {})}`
      )
      .join('|');
    const partsSig =
      draftBike.chassis === 'mtb'
        ? `${previewBikeConfig.mtbFork}:${previewBikeConfig.mtbWheelset}:${previewBikeConfig.mtbWheelSize}:${previewBikeConfig.mtbCrankset}:${previewBikeConfig.mtbHandlebar}:${previewBikeConfig.stem}:${previewBikeConfig.pedalStyle}`
        : `${previewBikeConfig.fixieFork ?? 'stock'}:${previewBikeConfig.wheelset}:${previewBikeConfig.crankset}:${previewBikeConfig.handlebar}:${previewBikeConfig.stem}:${previewBikeConfig.pedalStyle}`;
    return `${draftBike.id}::${draftBike.chassis}::${draftBike.baseFramesetId}::${draftBike.frameColor}::${draftBike.accentColor}::${partsSig}::${importedSig}`;
  }, [draftBike, previewBikeConfig]);

  useEffect(() => {
    if (activeTab === 'modelling' && modellingSubMode === 'bike') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [activeTab, modellingSubMode, structuralKey]);

  const wsStructuralKey = useMemo(() => {
    if (!wsDraft) return 'none';
    const fKey = wsDraft.frontWheelPart
      ? `${wsDraft.frontWheelPart.id}:${wsDraft.frontWheelPart.payloadUrl ?? ''}:${JSON.stringify(
          wsDraft.frontWheelPart.materialOverrides ?? {}
        )}`
      : 'none';
    const rKey = wsDraft.rearWheelPart
      ? `${wsDraft.rearWheelPart.id}:${wsDraft.rearWheelPart.payloadUrl ?? ''}:${JSON.stringify(
          wsDraft.rearWheelPart.materialOverrides ?? {}
        )}`
      : 'none';
    return `${wsDraft.id}::${wsDraft.chassis}::${fKey}::${rKey}`;
  }, [wsDraft]);

  useEffect(() => {
    if (activeTab === 'modelling' && modellingSubMode === 'wheelsets') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [activeTab, modellingSubMode, wsStructuralKey]);

  useEffect(() => {
    if (activeTab === 'biketune') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [activeTab, selectedTuneFrameKey, studioState.customBikes, studioState.stockBikeOverrides]);

  useEffect(() => {
    if (activeTab !== 'biketune') return;
    const b = sceneBundleRef.current;
    if (!b?.bike) return;
    if (tunePreviewWheelie) {
      const pitch = THREE.MathUtils.degToRad(tuneWheelieAngleDeg);
      const rearLocal =
        b.bike.studioHandles?.rearAxleCenterLocal ?? new THREE.Vector3(0, 0.34, 0.49);
      const { offsetY, offsetZ } = computeWheeliePivotOffset({
        pitchRad: pitch,
        rearAxleY: rearLocal.y,
        rearAxleZ: rearLocal.z,
      });
      b.bike.framePivot.rotation.set(pitch, 0, 0);
      b.bike.framePivot.position.set(0, offsetY, offsetZ);
    } else {
      b.bike.framePivot.rotation.set(0, 0, 0);
      b.bike.framePivot.position.set(0, 0, 0);
    }
    b.requestRender();
  }, [activeTab, tunePreviewWheelie, tuneWheelieAngleDeg]);

  useEffect(() => {
    if (activeTab === 'sprinting') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [
    activeTab,
    sprintPreviewChassis,
    selectedSprintFrameKey,
    studioState.customBikes,
    studioState.stockBikeOverrides,
    draftBike.id,
    draftBike.chassis,
    draftBike.baseFramesetId,
  ]);

  // Continuous live sprinting animation loop + paused phase scrubbing
  useEffect(() => {
    if (activeTab !== 'sprinting') return;
    let cancelled = false;
    let animId = 0;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      if (cancelled) return;
      const b = sceneBundleRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) * 0.001));
      lastMs = nowMs;
      if (b?.bike && b.sprintRider) {
        if (sprintPreviewPlayingRef.current && !b.transform.dragging) {
          const rpm = sprintPreviewCadenceRpmRef.current;
          const swaySpeed = sprintDraftRef.current.swaySpeed ?? 1.0;
          const crankStep = (rpm / 60) * Math.PI * 2 * dt;
          sprintCrankAngleRef.current += crankStep;
          sprintSwayPhaseRef.current += dt * (3.1 + Math.min(1.2, rpm / 140)) * swaySpeed;
          sprintFixieSwayPhaseRef.current = advanceFixieSwayPhase(
            sprintFixieSwayPhaseRef.current,
            crankStep,
            swaySpeed,
            dt
          );
          b.syncSprintPose(null);
          b.requestRender();
        }
      }
      animId = window.requestAnimationFrame(tick);
    };
    if (sprintPreviewPlaying) {
      animId = window.requestAnimationFrame(tick);
    } else {
      sprintCrankAngleRef.current = THREE.MathUtils.degToRad(sprintCyclePhaseDeg);
      sprintSwayPhaseRef.current = THREE.MathUtils.degToRad(sprintCyclePhaseDeg);
      sprintFixieSwayPhaseRef.current = THREE.MathUtils.degToRad(sprintCyclePhaseDeg);
      sceneBundleRef.current?.syncSprintPose(null);
      sceneBundleRef.current?.requestRender();
    }
    return () => {
      cancelled = true;
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, [activeTab, sprintPreviewPlaying, sprintCyclePhaseDeg]);

  // Live-update sprinting pose & constraint handles when sliders/points change while paused
  useEffect(() => {
    if (activeTab !== 'sprinting') return;
    const b = sceneBundleRef.current;
    if (!b?.bike || !b.sprintRider) return;
    if (!b.transform.dragging) {
      b.syncSprintPose(null);
      b.requestRender();
    }
  }, [activeTab, sprintDraft, sprintSelectedPoint, sprintPreviewAmount, showSprintRigHandles]);

  // Rebuild bike & JayJo character when entering Character Adjuster tab or changing target bike / chassis
  useEffect(() => {
    if (activeTab === 'character') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [
    activeTab,
    charChassis,
    selectedCharFrameKey,
    studioState.customBikes,
    studioState.stockBikeOverrides,
    draftBike.id,
    draftBike.chassis,
    draftBike.baseFramesetId,
  ]);

  // Continuous pedaling / sway loop in Character Adjuster tab
  useEffect(() => {
    if (activeTab !== 'character') return;
    let cancelled = false;
    let animId = 0;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      if (cancelled) return;
      const b = sceneBundleRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) * 0.001));
      lastMs = nowMs;
      if (b?.bike && b.sprintRider) {
        const poseMode = charPoseModeRef.current;
        if (charPedalPlayingRef.current && poseMode !== 'stop' && poseMode !== 'skid') {
          const rpm = poseMode === 'sprint' ? 104 : poseMode === 'aero' ? 92 : 82;
          const swaySpeed =
            resolveSprintConfigForFrameKey(selectedCharFrameKeyRef.current, charChassisRef.current)
              .swaySpeed ?? 1.0;
          const crankStep = (rpm / 60) * Math.PI * 2 * dt;
          charCrankAngleRef.current += crankStep;
          charSwayPhaseRef.current += dt * (3.1 + Math.min(1.2, rpm / 140)) * swaySpeed;
          charFixieSwayPhaseRef.current = advanceFixieSwayPhase(
            charFixieSwayPhaseRef.current,
            crankStep,
            swaySpeed,
            dt
          );
          b.syncCharacterPose();
          b.requestRender();
        }
      }
      animId = window.requestAnimationFrame(tick);
    };

    if (charPedalPlaying && charPoseMode !== 'stop' && charPoseMode !== 'skid') {
      animId = window.requestAnimationFrame(tick);
    } else {
      sceneBundleRef.current?.syncCharacterPose();
      sceneBundleRef.current?.requestRender();
    }

    return () => {
      cancelled = true;
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, [activeTab, charPedalPlaying, charPoseMode]);

  // Live-update JayJo proportions & fitment immediately on slider adjustments
  useEffect(() => {
    if (activeTab !== 'character') return;
    const b = sceneBundleRef.current;
    if (!b?.bike || !b.sprintRider) return;
    b.sprintRider.setCharacterConfig?.(charDraft);
    b.syncCharacterPose();
    b.requestRender();
  }, [activeTab, charDraft, charPoseMode]);

  // Rebuild bike & JayJo character when entering Camera tab or changing chassis / target frustum tint
  useEffect(() => {
    if (activeTab === 'camera') {
      sceneBundleRef.current?.rebuildBike();
    }
  }, [activeTab, cameraChassis, cameraTarget]);

  // Continuous pedaling loop in Camera tab
  useEffect(() => {
    if (activeTab !== 'camera') return;
    let cancelled = false;
    let animId = 0;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      if (cancelled) return;
      const b = sceneBundleRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) * 0.001));
      lastMs = nowMs;
      if (b?.bike && b.sprintRider && cameraPedalPlayingRef.current && !b.transform.dragging) {
        const poseMode = cameraPoseModeRef.current;
        const rpm = poseMode === 'sprint' ? 104 : poseMode === 'aero' ? 92 : 82;
        const swaySpeed =
          resolveSprintConfigForFrameKey(DEV_SPRINT_DEFAULT_FRAME_KEY, cameraChassisRef.current)
            .swaySpeed ?? 1.0;
        const crankStep = (rpm / 60) * Math.PI * 2 * dt;
        cameraCrankAngleRef.current += crankStep;
        cameraSwayPhaseRef.current += dt * (3.1 + Math.min(1.2, rpm / 140)) * swaySpeed;
        cameraFixieSwayPhaseRef.current = advanceFixieSwayPhase(
          cameraFixieSwayPhaseRef.current,
          crankStep,
          swaySpeed,
          dt
        );
        b.syncCameraRigPose(false);
        b.requestRender();
      }
      animId = window.requestAnimationFrame(tick);
    };

    if (cameraPedalPlaying) {
      animId = window.requestAnimationFrame(tick);
    } else {
      sceneBundleRef.current?.syncCameraRigPose(false);
      sceneBundleRef.current?.requestRender();
    }

    return () => {
      cancelled = true;
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, [activeTab, cameraPedalPlaying, cameraPoseMode]);

  // Live-update camera anchor & PiP when cameraDraft sliders or pose change while paused or dragging
  useEffect(() => {
    if (activeTab !== 'camera') return;
    const b = sceneBundleRef.current;
    if (!b?.bike || !b.sprintRider) return;
    if (!b.transform.dragging) {
      b.syncCameraRigPose(false);
      b.requestRender();
    }
  }, [activeTab, cameraDraft, cameraTarget, cameraPoseMode, cameraViewLayout]);

  // Re-attach gizmo when target changes (and ensure Scale mode steps down to Translate on rotation/position-only targets)
  useEffect(() => {
    if (
      activeTab === 'modelling' &&
      modellingSubMode === 'bike' &&
      gizmoMode === 'scale' &&
      (selectedTarget.kind === 'forkPivot' || selectedTarget.kind === 'cableEnd')
    ) {
      setGizmoMode('translate');
    }
    if (activeTab === 'sprinting' && sprintSelectedPoint !== 'head' && sprintGizmoMode !== 'translate') {
      setSprintGizmoMode('translate');
    }
    sceneBundleRef.current?.attachTargetGizmo();
  }, [
    selectedTarget,
    wsSelectedTarget,
    sprintSelectedPoint,
    sprintGizmoMode,
    showSprintRigHandles,
    activeTab,
    modellingSubMode,
    gizmoMode,
  ]);

  // Live-update custom wheelset cog & wheel transforms without rebuilding bike mesh
  useEffect(() => {
    if (activeTab !== 'modelling' || modellingSubMode !== 'wheelsets') return;
    const b = sceneBundleRef.current;
    if (!b?.bike || !wsDraft) return;

    const cogGroup = b.bike.studioHandles?.cogGroup;
    const cogBase = b.bike.studioHandles?.cogBasePos;
    if (cogGroup && cogBase) {
      cogGroup.visible = wsDraft.showCog !== false;
      const cogTx = wsDraft.cogTransform;
      cogGroup.position.set(
        cogBase.x + cogTx.pos[0],
        cogBase.y + cogTx.pos[1],
        cogBase.z + cogTx.pos[2]
      );
      cogGroup.rotation.set(
        THREE.MathUtils.degToRad(cogTx.rot[0]),
        THREE.MathUtils.degToRad(cogTx.rot[1]),
        THREE.MathUtils.degToRad(cogTx.rot[2])
      );
      cogGroup.scale.set(
        Math.max(0.05, cogTx.scale[0]),
        Math.max(0.05, cogTx.scale[1]),
        Math.max(0.05, cogTx.scale[2])
      );
    }

    b.bike.root.traverse((node) => {
      if (node.userData?.studioKind !== 'devCustomWheelsetPart') return;
      const side = node.userData.wheelSide === 'front' ? 'front' : 'rear';
      const partSpec = side === 'front' ? wsDraft.frontWheelPart : wsDraft.rearWheelPart;
      if (!partSpec) return;
      node.position.set(
        partSpec.transform.pos[0],
        partSpec.transform.pos[1],
        partSpec.transform.pos[2]
      );
      node.rotation.set(
        THREE.MathUtils.degToRad(partSpec.transform.rot[0]),
        THREE.MathUtils.degToRad(partSpec.transform.rot[1]),
        THREE.MathUtils.degToRad(partSpec.transform.rot[2])
      );
      node.scale.set(
        Math.max(0.05, partSpec.transform.scale[0]),
        Math.max(0.05, partSpec.transform.scale[1]),
        Math.max(0.05, partSpec.transform.scale[2])
      );
    });

    b.bike.updateDrivetrain(0, 0, THREE.MathUtils.degToRad(crankSpinDegRef.current), 0, 0);
    b.requestRender();
  }, [activeTab, modellingSubMode, wsDraft]);

  // Update 3D object transforms & deletions directly when sliders/buttons change (zero rebuild lag!)
  useEffect(() => {
    if (activeTab !== 'modelling' || modellingSubMode !== 'bike') return;
    const b = sceneBundleRef.current;
    if (!b?.bike) return;
    const baseCfg = previewBikeConfig;
    const fullFit: FitmentConfig = {
      ...(draftBike.chassis === 'mtb' ? DEFAULT_ELVES_NANDOR_FITMENT : DEFAULT_TSUNAMI_FITMENT),
      ...baseCfg.fitment,
      ...draftBike.fitment,
    };
    const resolvedSlotOverrides = resolveDevBikeSlotTransforms(draftBike, baseCfg);
    b.bike.updateFitmentPreview?.(fullFit, resolvedSlotOverrides);
    b.bike.applyDevDeletedParts?.(getDevBikeEffectiveDeletedParts(draftBike));

    const rearLocal =
      b.bike.studioHandles?.rearAxleCenterLocal ?? new THREE.Vector3(0, 0.34, 0.49);
    b.syncStandPreview(rearLocal, fullFit.groundOffset ?? 0);

    if (b.pivotGuideGroup && b.bike.studioHandles?.steererAxisActive) {
      b.pivotGuideGroup.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        b.bike.studioHandles.steererAxisActive.clone().normalize()
      );
    }

    for (const part of draftBike.importedParts) {
      applyDevPartTransformsToBuiltBike(b.bike.root, part);
    }

    b.bike.updateDrivetrain(
      0,
      0,
      THREE.MathUtils.degToRad(crankSpinDegRef.current),
      THREE.MathUtils.degToRad(steerTestDegRef.current),
      0
    );
    b.requestRender();
  }, [activeTab, modellingSubMode, draftBike, previewBikeConfig, getTargetObjectForBuiltBike]);

  // Helper: read & update current selected target's Pos/Rot/Scale from Right Sidebar controls
  const activeTransformValues = useMemo<DevTransform3D>(() => {
    if (selectedTarget.kind === 'forkPivot') {
      return {
        pos: [
          draftBike.fitment.forkPivotX ?? 0,
          draftBike.fitment.forkPivotY ?? 0,
          draftBike.fitment.forkPivotZ ?? 0,
        ],
        rot: [
          draftBike.fitment.forkPivotRotX ?? 0,
          draftBike.fitment.forkPivotRotY ?? 0,
          draftBike.fitment.forkPivotRotZ ?? 0,
        ],
        scale: [1, 1, 1],
      };
    }
    if (selectedTarget.kind === 'cableEnd') {
      const k = selectedTarget.key;
      const fitRec = draftBike.fitment as unknown as Record<string, number>;
      return {
        pos: [fitRec[`${k}X`] ?? 0, fitRec[`${k}Y`] ?? 0, fitRec[`${k}Z`] ?? 0],
        rot: [fitRec[`${k}RotX`] ?? 0, fitRec[`${k}RotY`] ?? 0, fitRec[`${k}RotZ`] ?? 0],
        scale: [1, 1, 1],
      };
    }
    if (selectedTarget.kind === 'imported') {
      const part = draftBike.importedParts.find((p) => p.id === selectedTarget.partId);
      return part?.transform ?? createIdentityDevTransform();
    }
    if (selectedTarget.kind === 'importedSub') {
      const part = draftBike.importedParts.find((p) => p.id === selectedTarget.partId);
      return part?.subPartTransforms?.[selectedTarget.subNodeId] ?? createIdentityDevTransform();
    }
    if (activeEditRuleKey) {
      return (
        draftBike.variantTransforms?.[activeEditRuleKey]?.[selectedTarget.slot] ??
        createIdentityDevTransform()
      );
    }
    const posKeys = FITMENT_POS_KEYS[selectedTarget.slot];
    const extra = draftBike.partTransforms[selectedTarget.slot];
    const round3 = (n: number) => Number(n.toFixed(3));
    return {
      pos: [
        round3((posKeys ? draftBike.fitment[posKeys[0]] ?? 0 : 0) + (extra?.pos[0] ?? 0)),
        round3((posKeys ? draftBike.fitment[posKeys[1]] ?? 0 : 0) + (extra?.pos[1] ?? 0)),
        round3((posKeys ? draftBike.fitment[posKeys[2]] ?? 0 : 0) + (extra?.pos[2] ?? 0)),
      ],
      rot: extra?.rot ?? [0, 0, 0],
      scale: extra?.scale ?? [1, 1, 1],
    };
  }, [draftBike, selectedTarget, activeEditRuleKey]);

  const activePosRange = useMemo<{ min: number; max: number }>(() => {
    return { min: -2, max: 2 };
  }, []);

  const updateActiveTransformAxis = useCallback(
    (field: 'pos' | 'rot' | 'scale', axisIdx: 0 | 1 | 2, val: number) => {
      if (!Number.isFinite(val)) return;
      if (selectedTarget.kind === 'forkPivot') {
        if (field === 'scale') return;
        const posKeys = ['forkPivotX', 'forkPivotY', 'forkPivotZ'] as const;
        const rotKeys = ['forkPivotRotX', 'forkPivotRotY', 'forkPivotRotZ'] as const;
        const key = field === 'pos' ? posKeys[axisIdx] : rotKeys[axisIdx];
        const clamped =
          field === 'pos'
            ? Math.max(-2, Math.min(2, Number(val.toFixed(3))))
            : Math.max(-180, Math.min(180, Number(val.toFixed(1))));
        setDraftBike((prev) => ({
          ...prev,
          fitment: {
            ...prev.fitment,
            [key]: clamped,
          },
        }));
        return;
      }

      if (selectedTarget.kind === 'cableEnd') {
        if (field === 'scale') return;
        const k = selectedTarget.key;
        const axisSuffix = (['X', 'Y', 'Z'] as const)[axisIdx];
        const key = (field === 'pos' ? `${k}${axisSuffix}` : `${k}Rot${axisSuffix}`) as keyof FitmentConfig;
        const clamped =
          field === 'pos'
            ? Math.max(-2, Math.min(2, Number(val.toFixed(3))))
            : Math.max(-180, Math.min(180, Number(val.toFixed(1))));
        setDraftBike((prev) => ({
          ...prev,
          fitment: {
            ...prev.fitment,
            [key]: clamped,
          },
        }));
        return;
      }

      if (selectedTarget.kind === 'imported') {
        setDraftBike((prev) => ({
          ...prev,
          importedParts: prev.importedParts.map((p) => {
            if (p.id !== selectedTarget.partId) return p;
            const nextVec = [...p.transform[field]] as [number, number, number];
            nextVec[axisIdx] =
              field === 'scale'
                ? Math.max(0.05, Math.min(5, Number(val.toFixed(3))))
                : field === 'rot'
                ? Math.max(-180, Math.min(180, Number(val.toFixed(1))))
                : Math.max(-2, Math.min(2, Number(val.toFixed(3))));
            return {
              ...p,
              transform: {
                ...p.transform,
                [field]: nextVec,
              },
            };
          }),
        }));
        return;
      }

      if (selectedTarget.kind === 'importedSub') {
        setDraftBike((prev) => ({
          ...prev,
          importedParts: prev.importedParts.map((p) => {
            if (p.id !== selectedTarget.partId) return p;
            const curSub = p.subPartTransforms?.[selectedTarget.subNodeId] ?? createIdentityDevTransform();
            const nextVec = [...curSub[field]] as [number, number, number];
            nextVec[axisIdx] =
              field === 'scale'
                ? Math.max(0.05, Math.min(5, Number(val.toFixed(3))))
                : field === 'rot'
                ? Math.max(-180, Math.min(180, Number(val.toFixed(1))))
                : Math.max(-2, Math.min(2, Number(val.toFixed(3))));
            return {
              ...p,
              subPartTransforms: {
                ...(p.subPartTransforms ?? {}),
                [selectedTarget.subNodeId]: {
                  ...curSub,
                  [field]: nextVec,
                },
              },
            };
          }),
        }));
        return;
      }

      const slot = selectedTarget.slot;
      if (activeEditRuleKey) {
        const vKey = activeEditRuleKey;
        setDraftBike((prev) => {
          const cur = prev.variantTransforms?.[vKey]?.[slot] ?? createIdentityDevTransform();
          const nextVec = [...cur[field]] as [number, number, number];
          nextVec[axisIdx] =
            field === 'scale'
              ? Math.max(0.05, Math.min(4, Number(val.toFixed(3))))
              : field === 'rot'
              ? Math.max(-180, Math.min(180, Number(val.toFixed(1))))
              : Math.max(-2, Math.min(2, Number(val.toFixed(3))));
          return {
            ...prev,
            variantTransforms: {
              ...(prev.variantTransforms ?? {}),
              [vKey]: {
                ...(prev.variantTransforms?.[vKey] ?? {}),
                [slot]: {
                  ...cur,
                  [field]: nextVec,
                },
              },
            },
          };
        });
        return;
      }

      if (field === 'pos') {
        const posKeys = FITMENT_POS_KEYS[slot];
        if (!posKeys) {
          const clamped = Math.max(-2, Math.min(2, Number(val.toFixed(3))));
          setDraftBike((prev) => {
            const cur = prev.partTransforms[slot] ?? createIdentityDevTransform();
            const nextPos = [...cur.pos] as [number, number, number];
            nextPos[axisIdx] = clamped;
            return {
              ...prev,
              partTransforms: {
                ...prev.partTransforms,
                [slot]: {
                  ...cur,
                  pos: nextPos,
                },
              },
            };
          });
          return;
        }
        const key = posKeys[axisIdx];
        const { fitVal, extraVal } = splitSlotPosForDraft(slot, val);
        setDraftBike((prev) => {
          const cur = prev.partTransforms[slot] ?? createIdentityDevTransform();
          const nextPos = [...cur.pos] as [number, number, number];
          nextPos[axisIdx] = extraVal;
          return {
            ...prev,
            fitment: {
              ...prev.fitment,
              [key]: fitVal,
            },
            partTransforms: {
              ...prev.partTransforms,
              [slot]: {
                ...cur,
                pos: nextPos,
              },
            },
          };
        });
      } else {
        setDraftBike((prev) => {
          const cur = prev.partTransforms[slot] ?? createIdentityDevTransform();
          const nextVec = [...cur[field]] as [number, number, number];
          nextVec[axisIdx] =
            field === 'scale'
              ? Math.max(0.05, Math.min(4, Number(val.toFixed(3))))
              : Math.max(-180, Math.min(180, Number(val.toFixed(1))));
          return {
            ...prev,
            partTransforms: {
              ...prev.partTransforms,
              [slot]: {
                ...cur,
                [field]: nextVec,
              },
            },
          };
        });
      }
    },
    [selectedTarget, activeEditRuleKey]
  );

  const resetActiveTargetTransform = useCallback(() => {
    if (selectedTarget.kind === 'forkPivot') {
      setDraftBike((prev) => ({
        ...prev,
        fitment: {
          ...prev.fitment,
          forkPivotX: 0,
          forkPivotY: 0,
          forkPivotZ: 0,
          forkPivotRotX: 0,
          forkPivotRotY: 0,
          forkPivotRotZ: 0,
        },
      }));
      return;
    }
    if (selectedTarget.kind === 'cableEnd') {
      const k = selectedTarget.key;
      setDraftBike((prev) => ({
        ...prev,
        fitment: {
          ...prev.fitment,
          [`${k}X`]: 0,
          [`${k}Y`]: 0,
          [`${k}Z`]: 0,
          [`${k}RotX`]: 0,
          [`${k}RotY`]: 0,
          [`${k}RotZ`]: 0,
        },
      }));
      return;
    }
    if (selectedTarget.kind === 'imported') {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) =>
          p.id === selectedTarget.partId ? { ...p, transform: createIdentityDevTransform() } : p
        ),
      }));
      return;
    }
    if (selectedTarget.kind === 'importedSub') {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) =>
          p.id === selectedTarget.partId
            ? {
                ...p,
                subPartTransforms: {
                  ...(p.subPartTransforms ?? {}),
                  [selectedTarget.subNodeId]: createIdentityDevTransform(),
                },
              }
            : p
        ),
      }));
      return;
    }
    const slot = selectedTarget.slot;
    if (activeEditRuleKey) {
      const vKey = activeEditRuleKey;
      setDraftBike((prev) => {
        const nextVarMap = { ...(prev.variantTransforms ?? {}) };
        if (nextVarMap[vKey]) {
          const nextSlots = { ...nextVarMap[vKey] };
          delete nextSlots[slot];
          if (Object.keys(nextSlots).length === 0) {
            delete nextVarMap[vKey];
          } else {
            nextVarMap[vKey] = nextSlots;
          }
        }
        return {
          ...prev,
          variantTransforms: nextVarMap,
        };
      });
      return;
    }
    const keys = FITMENT_POS_KEYS[slot];
    setDraftBike((prev) => ({
      ...prev,
      ...(keys
        ? {
            fitment: {
              ...prev.fitment,
              [keys[0]]: 0,
              [keys[1]]: 0,
              [keys[2]]: 0,
            },
          }
        : {}),
      partTransforms: {
        ...prev.partTransforms,
        [slot]: createIdentityDevTransform(),
      },
    }));
  }, [selectedTarget, activeEditRuleKey]);

  const toggleDeletedPartKey = useCallback((deleteKey: string) => {
    setDraftBike((prev) => {
      const list = prev.deletedParts ?? [];
      const exists = list.includes(deleteKey);
      return {
        ...prev,
        deletedParts: exists ? list.filter((k) => k !== deleteKey) : [...list, deleteKey],
      };
    });
  }, []);

  const toggleImportedSubPartDeleted = useCallback((partId: string, subNodeId: string) => {
    setDraftBike((prev) => ({
      ...prev,
      importedParts: prev.importedParts.map((p) => {
        if (p.id !== partId) return p;
        const list = p.deletedSubParts ?? [];
        const exists = list.includes(subNodeId);
        return {
          ...p,
          deletedSubParts: exists ? list.filter((id) => id !== subNodeId) : [...list, subNodeId],
        };
      }),
    }));
  }, []);

  const updateImportedSubPartSlot = useCallback(
    (partId: string, subNodeId: string, newSlot: DevImportedPartSlot) => {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) => {
          if (p.id !== partId) return p;
          const nextMap = { ...(p.subPartSlots ?? {}) };
          if (newSlot === p.slot) {
            delete nextMap[subNodeId];
          } else {
            nextMap[subNodeId] = newSlot;
          }
          return {
            ...p,
            subPartSlots: nextMap,
          };
        }),
      }));
    },
    []
  );

  const updateImportedPartSlot = useCallback(
    (partId: string, newSlot: DevImportedPartSlot) => {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) => {
          if (p.id !== partId) return p;
          if (!isPedalImportedSlot(newSlot)) {
            const { duplicateBothSides: _d, oppositeSideMode: _m, ...rest } = p;
            return { ...rest, slot: newSlot };
          }
          if (newSlot === 'pedals' && !isPedalImportedSlot(p.slot)) {
            return {
              ...p,
              slot: newSlot,
              duplicateBothSides: true,
              oppositeSideMode: p.oppositeSideMode ?? 'mirrorX',
            };
          }
          return { ...p, slot: newSlot };
        }),
      }));
    },
    []
  );

  const toggleImportedPartReplace = useCallback((partId: string) => {
    setDraftBike((prev) => ({
      ...prev,
      importedParts: prev.importedParts.map((p) =>
        p.id === partId ? { ...p, replaceStockSlot: !p.replaceStockSlot } : p
      ),
    }));
  }, []);

  const togglePedalDuplicateBothSides = useCallback((partId: string) => {
    let nextEnabled = false;
    setDraftBike((prev) => ({
      ...prev,
      importedParts: prev.importedParts.map((p) => {
        if (p.id !== partId || !isPedalImportedSlot(p.slot)) return p;
        nextEnabled = !p.duplicateBothSides;
        return {
          ...p,
          duplicateBothSides: nextEnabled,
          ...(nextEnabled ? { oppositeSideMode: p.oppositeSideMode ?? 'mirrorX' } : {}),
        };
      }),
    }));
    setModellingBanner(
      nextEnabled
        ? 'Pedal is now duplicated onto both Left & Right sides as one unified part.'
        : 'Switched pedal back to single-instance mounting.'
    );
  }, []);

  const updatePedalOppositeSideMode = useCallback(
    (partId: string, mode: DevOppositeSideMode) => {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) =>
          p.id === partId ? { ...p, oppositeSideMode: mode } : p
        ),
      }));
    },
    []
  );

  const updateMaterialOverride = useCallback(
    (
      partId: string,
      scopeKey: string,
      patch: Partial<DevMaterialTextureOverride>
    ) => {
      setDraftBike((prev) => ({
        ...prev,
        importedParts: prev.importedParts.map((p) => {
          if (p.id !== partId) return p;
          const existing = p.materialOverrides?.[scopeKey] ?? {};
          return {
            ...p,
            materialOverrides: {
              ...(p.materialOverrides ?? {}),
              [scopeKey]: {
                ...existing,
                ...patch,
              },
            },
          };
        }),
      }));
    },
    []
  );

  const loadAndResizeTextureDataUri = useCallback(async (file: File): Promise<string> => {
    const rawDataUri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });
    // Compress oversized raster images (>512px) to clean PNG <= 512px so JSON payloads stay fast
    if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
      return await new Promise<string>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = Math.max(img.width, img.height);
          if (maxDim <= 512) {
            resolve(rawDataUri);
            return;
          }
          const s = 512 / maxDim;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * s));
          canvas.height = Math.max(1, Math.round(img.height * s));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUri);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(rawDataUri);
        img.src = rawDataUri;
      });
    }
    return rawDataUri;
  }, []);

  const handleTextureUpload = useCallback(
    async (
      partId: string,
      scopeKey: string,
      field:
        | 'mapDataUri'
        | 'alphaMapDataUri'
        | 'roughnessMapDataUri'
        | 'metalnessMapDataUri'
        | 'normalMapDataUri'
        | 'displacementMapDataUri',
      file: File | undefined
    ) => {
      if (!file) return;
      try {
        const finalDataUri = await loadAndResizeTextureDataUri(file);
        const colorSpace =
          field === 'mapDataUri' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        await preloadDataUriTexture(finalDataUri, colorSpace);
        updateMaterialOverride(partId, scopeKey, {
          [field]: finalDataUri,
          ...(field === 'alphaMapDataUri' ? { transparent: true, doubleSided: true } : {}),
        });
        setModellingBanner(`Applied ${field.replace('DataUri', '')} texture (${file.name}).`);
      } catch {
        setModellingBanner('Could not load texture image.');
      }
    },
    [loadAndResizeTextureDataUri, updateMaterialOverride]
  );

  const uploadRawAssetInChunks = useCallback(
    async (
      assetId: string,
      ext: string,
      rawData: Blob | ArrayBuffer | string
    ): Promise<{ filename: string; payloadUrl: string }> => {
      const blob =
        rawData instanceof Blob
          ? rawData
          : typeof rawData === 'string'
          ? new Blob([rawData], { type: 'text/plain;charset=utf-8' })
          : new Blob([rawData], { type: 'application/octet-stream' });

      const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB chunks (safe under proxy/Cloud Run limits for any file size)
      const totalChunks = Math.max(1, Math.ceil(blob.size / CHUNK_SIZE));
      let lastResult: { filename?: string; payloadUrl?: string } = {};

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * CHUNK_SIZE;
        const end = Math.min(blob.size, start + CHUNK_SIZE);
        const chunkSlice = blob.slice(start, end);
        const url = `/api/dev/assets/chunk?assetId=${encodeURIComponent(assetId)}&ext=${encodeURIComponent(ext)}&chunkIndex=${chunkIndex}&totalChunks=${totalChunks}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            'x-dev-passcode': secondCode,
          },
          body: chunkSlice,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof data?.error === 'string' ? data.error : `Asset upload failed (HTTP ${res.status}).`);
        }
        lastResult = data;
      }

      if (!lastResult.payloadUrl || !lastResult.filename) {
        throw new Error('Asset upload did not complete on server.');
      }
      return {
        filename: lastResult.filename,
        payloadUrl: lastResult.payloadUrl,
      };
    },
    [authToken, secondCode]
  );

  const uploadOversizedPartTextures = useCallback(
    async (part: DevImportedPartSpec): Promise<DevImportedPartSpec> => {
      if (!part.materialOverrides) return part;
      const nextMatOverrides = { ...part.materialOverrides };
      const texFields = [
        'mapDataUri',
        'alphaMapDataUri',
        'roughnessMapDataUri',
        'metalnessMapDataUri',
        'normalMapDataUri',
        'displacementMapDataUri',
      ] as const;
      let anyChanged = false;
      for (const [scopeKey, mo] of Object.entries(nextMatOverrides)) {
        if (!mo) continue;
        const nextMo = { ...mo };
        let moChanged = false;
        for (const tf of texFields) {
          const val = nextMo[tf];
          if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 512 * 1024) {
            const mimeMatch = val.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
            const extRaw = (mimeMatch?.[1] || 'png').toLowerCase();
            const texExt =
              extRaw.includes('jpeg') || extRaw.includes('jpg')
                ? 'jpg'
                : extRaw.includes('webp')
                ? 'webp'
                : 'png';
            const texBuf = decodeBase64ToArrayBuffer(val);
            const texId = `${part.id}-${scopeKey}-${tf}-${Date.now()}`;
            const uploaded = await uploadRawAssetInChunks(texId, texExt, texBuf);
            nextMo[tf] = uploaded.payloadUrl;
            moChanged = true;
            anyChanged = true;
          }
        }
        if (moChanged) {
          nextMatOverrides[scopeKey] = nextMo;
        }
      }
      return anyChanged ? { ...part, materialOverrides: nextMatOverrides } : part;
    },
    [uploadRawAssetInChunks]
  );

  const prepareBikeForServerSave = useCallback(
    async (bike: DevCustomBikeSpec): Promise<DevCustomBikeSpec> => {
      const nextParts: DevImportedPartSpec[] = [];
      for (const part of bike.importedParts) {
        let updatedPart = { ...part };
        if (updatedPart.payloadData && (!updatedPart.payloadUrl || updatedPart.payloadData.length > 64 * 1024)) {
          const uploadData =
            updatedPart.format === 'glb'
              ? decodeBase64ToArrayBuffer(updatedPart.payloadData)
              : updatedPart.payloadData;
          const uploaded = await uploadRawAssetInChunks(updatedPart.id, updatedPart.format, uploadData);
          updatedPart = {
            ...updatedPart,
            payloadData: '',
            payloadUrl: uploaded.payloadUrl,
          };
        }

        updatedPart = await uploadOversizedPartTextures(updatedPart);
        nextParts.push(updatedPart);
      }

      return {
        ...bike,
        importedParts: nextParts,
      };
    },
    [uploadOversizedPartTextures, uploadRawAssetInChunks]
  );

  const handleImportModelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportBusy(true);
    try {
      const lower = file.name.toLowerCase();
      const format: 'glb' | 'gltf' | 'obj' = lower.endsWith('.obj')
        ? 'obj'
        : lower.endsWith('.gltf')
        ? 'gltf'
        : 'glb';

      const partId = `part-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const parsedSource = format === 'glb' ? await file.arrayBuffer() : await file.text();
      const parsedGroup = await parseDevModelAsset(format, parsedSource);
      registerParsedDevModelTemplate(partId, parsedGroup);

      const uploaded = await uploadRawAssetInChunks(partId, format, file);

      const isPedalImport = isPedalImportedSlot(importSlot);
      const newPart: DevImportedPartSpec = {
        id: partId,
        slot: importSlot,
        name: file.name.replace(/\.(glb|gltf|obj)$/i, '').slice(0, 42) || `Imported ${importSlot}`,
        format,
        payloadData: '',
        payloadUrl: uploaded.payloadUrl,
        replaceStockSlot: importReplaceStock,
        ...(isPedalImport && importDuplicatePedalSides
          ? {
              duplicateBothSides: true,
              oppositeSideMode: importPedalOppositeMode,
            }
          : {}),
        transform: createIdentityDevTransform(),
      };

      const initialPrice = normalizeCatalogPrice(importPartPrice, 0);
      setDraftBike((prev) => ({
        ...prev,
        importedParts: [...prev.importedParts, newPart],
      }));
      setDraftImportedPartPrices((prev) => ({ ...prev, [newPart.id]: initialPrice }));
      setImportPartPrice(0);
      setExpandedImportedParts((prev) => ({ ...prev, [newPart.id]: true }));
      setImportedReadyTick((n) => n + 1);
      setSelectedTarget({ kind: 'imported', partId: newPart.id });
      setModellingSubMode('bike');
      setCenterPopup('none');
      setModellingBanner(
        newPart.duplicateBothSides
          ? `Imported "${newPart.name}" onto both L & R pedal sides as one part (${formatCatalogPrice(initialPrice)}).`
          : `Imported "${newPart.name}" onto ${importSlot} slot (${formatCatalogPrice(initialPrice)}).`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse or upload 3D model file.');
    } finally {
      setImportBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateNewBike = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createNewDevBikeSpec({
      name: newBikeName,
      chassis: newBikeChassis,
    });
    setDraftBike(created);
    setSelectedTarget({ kind: 'slot', slot: 'frame' });
    setModellingSubMode('bike');
    setCenterPopup('none');
    setNewBikeName('');
    setModellingBanner(
      `Created new ${created.chassis.toUpperCase()} prototype "${created.name}". Save & Finish when ready.`
    );
  };

  const syncAvailabilityMapFromState = (rawAvail: Record<string, DevAudienceAvailability>) => {
    const nextMap: Record<string, DevAudienceAvailability> = {};
    for (const [k, v] of Object.entries(rawAvail)) {
      nextMap[k] = normalizeAudienceAvailability(v, true);
    }
    return nextMap;
  };

  const buildImportedPartPricesPayload = (bike: DevCustomBikeSpec): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const ip of bike.importedParts) {
      if (draftImportedPartPrices[ip.id] !== undefined) {
        out[ip.id] = normalizeCatalogPrice(draftImportedPartPrices[ip.id], 0);
        continue;
      }
      if (ip.catalogPartId) {
        const linkedWs = (studioState.customWheelsets ?? []).find((w) => w.id === ip.catalogPartId);
        if (linkedWs) {
          const catId = getCustomWheelsetCatalogId(linkedWs);
          out[ip.id] = resolveCatalogItemPrice(stagedPricing, catId, linkedWs.price);
          continue;
        }
        const linkedPart = (studioState.customParts ?? []).find((cp) => cp.id === ip.catalogPartId);
        if (linkedPart) {
          const catId = getCustomPartCatalogId(linkedPart);
          out[ip.id] = resolveCatalogItemPrice(stagedPricing, catId, linkedPart.price);
        }
      }
    }
    return out;
  };

  const handleLoadStockBike = (stockId: string) => {
    const existingOverride = studioState.stockBikeOverrides?.[stockId] ?? null;
    const spec = createStockOverrideBikeSpec(stockId, existingOverride);
    setDraftBike(spec);
    setDraftImportedPartPrices({});
    setSelectedTarget({ kind: 'slot', slot: 'frame' });
    setModellingSubMode('bike');
    setCenterPopup('none');
    setModellingBanner(
      existingOverride
        ? `Loaded modified in-game bike "${spec.name}" (${stockId}).`
        : `Loaded in-game bike "${spec.name}" (${stockId}) for customization.`
    );
  };

  const handleSaveStockBikeOverride = async () => {
    if (savingBike) return;
    setSavingBike(true);
    setModellingBanner(null);
    try {
      const preparedBike = await prepareBikeForServerSave(draftBike);
      preparedBike.price = resolveCatalogItemPrice(
        stagedPricing,
        `bike:${preparedBike.baseFramesetId}`,
        preparedBike.price
      );
      const partPrices = buildImportedPartPricesPayload(preparedBike);
      const res = await fetch('/api/dev/stock-bikes', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ bike: preparedBike, partPrices }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.bike) {
        setModellingBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save in-game bike edits (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      setDraftBike(cloneDevCustomBikeSpec(data.bike as DevCustomBikeSpec));
      onStudioStateSync(nextStudio, nextPublic);
      setModellingBanner(
        `Saved in-game bike edits for "${(data.bike as DevCustomBikeSpec).name}".`
      );
    } catch (err) {
      setModellingBanner(
        err instanceof Error && err.message
          ? `Save error: ${err.message}`
          : 'Network error while saving in-game bike edits.'
      );
    } finally {
      setSavingBike(false);
    }
  };

  const handleResetStockBikeOverride = async (stockId: string) => {
    if (savingBike) return;
    setSavingBike(true);
    setModellingBanner(null);
    try {
      const res = await fetch(`/api/dev/stock-bikes/${encodeURIComponent(stockId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.studioState) {
        const nextStudio = data.studioState as DevStudioState;
        const nextPublic = data.publicState as DevPublicState;
        setStudioState(nextStudio);
        setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
        setStagedPricing(buildEffectivePricingMap(nextStudio));
        setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
        setResetStockClaimIds(new Set());
        onStudioStateSync(nextStudio, nextPublic);
        if (draftBike.isStockOverride && draftBike.baseFramesetId === stockId) {
          setDraftBike(createStockOverrideBikeSpec(stockId, null));
          setSelectedTarget({ kind: 'slot', slot: 'frame' });
        }
        setModellingBanner(`Reset "${stockId}" back to factory stock defaults.`);
      }
    } catch {
      setModellingBanner('Network error resetting stock bike.');
    } finally {
      setSavingBike(false);
    }
  };

  const handleSaveAndFinishBike = async () => {
    if (draftBike.isStockOverride) {
      await handleSaveStockBikeOverride();
      return;
    }
    if (savingBike) return;
    setSavingBike(true);
    setModellingBanner(null);
    try {
      const preparedBike = await prepareBikeForServerSave(draftBike);
      preparedBike.price = resolveCatalogItemPrice(
        stagedPricing,
        `bike:dev:${preparedBike.id}`,
        preparedBike.price
      );
      const partPrices = buildImportedPartPricesPayload(preparedBike);
      const res = await fetch('/api/dev/bikes', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          bike: preparedBike,
          partPrices,
          markUnavailableOnFinish: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.bike) {
        setModellingBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Save failed (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      setDraftBike(cloneDevCustomBikeSpec(data.bike as DevCustomBikeSpec));
      onStudioStateSync(nextStudio, nextPublic);
      setModellingBanner(
        `Saved "${(data.bike as DevCustomBikeSpec).name}" -> Marked UNAVAILABLE (Dev & Players) until enabled in Availability.`
      );
    } catch (err) {
      setModellingBanner(
        err instanceof Error && err.message
          ? `Save error: ${err.message}`
          : 'Network error while saving bike.'
      );
    } finally {
      setSavingBike(false);
    }
  };

  const handleDeleteSavedDevBike = async (bikeId: string) => {
    try {
      const res = await fetch(`/api/dev/bikes/${encodeURIComponent(bikeId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.studioState) {
        const nextStudio = data.studioState as DevStudioState;
        const nextPublic = data.publicState as DevPublicState;
        setStudioState(nextStudio);
        setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
        setStagedPricing(buildEffectivePricingMap(nextStudio));
        setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
        setResetStockClaimIds(new Set());
        onStudioStateSync(nextStudio, nextPublic);
        if (!draftBike.isStockOverride && draftBike.id === bikeId) {
          setDraftBike(
            nextStudio.customBikes[0]
              ? { ...nextStudio.customBikes[0] }
              : createStockOverrideBikeSpec(
                  'tsunami-snm100',
                  nextStudio.stockBikeOverrides?.['tsunami-snm100'] ?? null
                )
          );
        }
      }
    } catch {
      // ignore
    }
  };

  const toggleCompatOption = (key: DevCompatibilityCategoryKey, id: string) => {
    setDraftBike((prev) => {
      const current = prev.compatibleParts?.[key] ?? [];
      const exists = current.includes(id);
      const next = exists ? current.filter((x) => x !== id) : [...current, id];
      return {
        ...prev,
        compatibleParts: {
          ...prev.compatibleParts,
          [key]: next,
        },
      };
    });
  };

  const setCompatCategoryOptions = (key: DevCompatibilityCategoryKey, ids: string[]) => {
    setDraftBike((prev) => ({
      ...prev,
      compatibleParts: {
        ...prev.compatibleParts,
        [key]: ids,
      },
    }));
  };

  // --- Custom Wheelset Handlers ---
  const handleCreateNewWheelset = (chassis: BikeCategory) => {
    const created = createNewDevWheelsetSpec({ chassis });
    setWsDraft(created);
    setWsSelectedTarget('cog');
    setWsMatScopeKey('__all__');
    setWsBanner(
      `Created new ${chassis.toUpperCase()} custom wheelset "${created.name}". Upload front/rear wheel meshes and adjust rear cog position.`
    );
  };

  const handleImportWheelsetSideFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file || !wsDraft) return;
    const side = wsImportSideRef.current;
    setWsBanner(null);
    setWsImportBusy(true);
    try {
      const lower = file.name.toLowerCase();
      const format: 'glb' | 'gltf' | 'obj' = lower.endsWith('.obj')
        ? 'obj'
        : lower.endsWith('.gltf')
        ? 'gltf'
        : 'glb';

      const partId = `ws-${side}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const parsedSource = format === 'glb' ? await file.arrayBuffer() : await file.text();
      const parsedGroup = await parseDevModelAsset(format, parsedSource);
      registerParsedDevModelTemplate(partId, parsedGroup);

      const uploaded = await uploadRawAssetInChunks(partId, format, file);
      const slot: DevImportedPartSlot = side === 'front' ? 'frontWheel' : 'rearWheel';
      const newPart: DevImportedPartSpec = {
        id: partId,
        slot,
        name: file.name.replace(/\.(glb|gltf|obj)$/i, '').slice(0, 42) || `${side} Wheel`,
        format,
        payloadData: '',
        payloadUrl: uploaded.payloadUrl,
        replaceStockSlot: true,
        transform: createIdentityDevTransform(),
      };

      setWsDraft((prev) => {
        if (!prev) return prev;
        return side === 'front'
          ? { ...prev, frontWheelPart: newPart }
          : { ...prev, rearWheelPart: newPart };
      });
      setWsSelectedTarget(side === 'front' ? 'frontWheel' : 'rearWheel');
      setWsMatSide(side);
      setWsMatScopeKey('__all__');
      setImportedReadyTick((n) => n + 1);
      setWsBanner(`Imported ${side} wheel "${newPart.name}" (cog excluded).`);
    } catch (err) {
      setWsBanner(err instanceof Error ? err.message : 'Failed to parse or upload wheel 3D model.');
    } finally {
      setWsImportBusy(false);
      if (wsFileInputRef.current) wsFileInputRef.current.value = '';
    }
  };

  const wsActiveTransform = useMemo<DevTransform3D>(() => {
    if (!wsDraft) return createIdentityDevTransform();
    if (wsSelectedTarget === 'cog') return wsDraft.cogTransform;
    if (wsSelectedTarget === 'frontWheel') {
      return wsDraft.frontWheelPart?.transform ?? createIdentityDevTransform();
    }
    return wsDraft.rearWheelPart?.transform ?? createIdentityDevTransform();
  }, [wsDraft, wsSelectedTarget]);

  const updateWsTransformAxis = (
    field: 'pos' | 'rot' | 'scale',
    axisIdx: 0 | 1 | 2,
    val: number
  ) => {
    if (!Number.isFinite(val)) return;
    setWsDraft((prev) => {
      if (!prev) return prev;
      const clampVal =
        field === 'scale'
          ? Math.max(0.05, Math.min(5, Number(val.toFixed(3))))
          : field === 'rot'
          ? Math.max(-180, Math.min(180, Number(val.toFixed(1))))
          : Math.max(-2, Math.min(2, Number(val.toFixed(3))));
      if (wsSelectedTarget === 'cog') {
        const nextVec = [...prev.cogTransform[field]] as [number, number, number];
        nextVec[axisIdx] = clampVal;
        return {
          ...prev,
          cogTransform: { ...prev.cogTransform, [field]: nextVec },
        };
      }
      const targetPart =
        wsSelectedTarget === 'frontWheel' ? prev.frontWheelPart : prev.rearWheelPart;
      if (!targetPart) return prev;
      const nextVec = [...targetPart.transform[field]] as [number, number, number];
      nextVec[axisIdx] = clampVal;
      const updatedPart: DevImportedPartSpec = {
        ...targetPart,
        transform: { ...targetPart.transform, [field]: nextVec },
      };
      return wsSelectedTarget === 'frontWheel'
        ? { ...prev, frontWheelPart: updatedPart }
        : { ...prev, rearWheelPart: updatedPart };
    });
  };

  const handleResetWsTransform = () => {
    setWsDraft((prev) => {
      if (!prev) return prev;
      const idTx = createIdentityDevTransform();
      if (wsSelectedTarget === 'cog') {
        return { ...prev, cogTransform: idTx };
      }
      if (wsSelectedTarget === 'frontWheel' && prev.frontWheelPart) {
        return { ...prev, frontWheelPart: { ...prev.frontWheelPart, transform: idTx } };
      }
      if (wsSelectedTarget === 'rearWheel' && prev.rearWheelPart) {
        return { ...prev, rearWheelPart: { ...prev.rearWheelPart, transform: idTx } };
      }
      return prev;
    });
  };

  const updateWsMaterialOverride = useCallback(
    (
      side: 'front' | 'rear',
      scopeKey: string,
      patch: Partial<DevMaterialTextureOverride>
    ) => {
      setWsDraft((prev) => {
        if (!prev) return prev;
        const part = side === 'front' ? prev.frontWheelPart : prev.rearWheelPart;
        if (!part) return prev;
        const prevMap = part.materialOverrides ?? {};
        const nextScope: Record<string, unknown> = {
          ...(prevMap[scopeKey] ?? {}),
          ...patch,
        };
        for (const [k, v] of Object.entries(nextScope)) {
          if (v === undefined) delete nextScope[k];
        }
        const nextMap: Record<string, DevMaterialTextureOverride> = { ...prevMap };
        if (Object.keys(nextScope).length === 0) {
          delete nextMap[scopeKey];
        } else {
          nextMap[scopeKey] = nextScope as DevMaterialTextureOverride;
        }
        const updatedPart: DevImportedPartSpec = {
          ...part,
          materialOverrides: Object.keys(nextMap).length > 0 ? nextMap : undefined,
        };
        return side === 'front'
          ? { ...prev, frontWheelPart: updatedPart }
          : { ...prev, rearWheelPart: updatedPart };
      });
    },
    []
  );

  const resetWsMaterialOverride = useCallback(
    (side: 'front' | 'rear', scopeKey?: string) => {
      setWsDraft((prev) => {
        if (!prev) return prev;
        const part = side === 'front' ? prev.frontWheelPart : prev.rearWheelPart;
        if (!part || !part.materialOverrides) return prev;
        let nextMap: Record<string, DevMaterialTextureOverride> | undefined;
        if (scopeKey) {
          const copy = { ...part.materialOverrides };
          delete copy[scopeKey];
          nextMap = Object.keys(copy).length > 0 ? copy : undefined;
        }
        const updatedPart: DevImportedPartSpec = {
          ...part,
          materialOverrides: nextMap,
        };
        return side === 'front'
          ? { ...prev, frontWheelPart: updatedPart }
          : { ...prev, rearWheelPart: updatedPart };
      });
    },
    []
  );

  const copyWsMaterialsToOtherSide = useCallback((fromSide: 'front' | 'rear') => {
    setWsDraft((prev) => {
      if (!prev) return prev;
      const src = fromSide === 'front' ? prev.frontWheelPart : prev.rearWheelPart;
      const dst = fromSide === 'front' ? prev.rearWheelPart : prev.frontWheelPart;
      if (!src || !dst) return prev;
      const clonedOverrides = src.materialOverrides
        ? (JSON.parse(JSON.stringify(src.materialOverrides)) as Record<
            string,
            DevMaterialTextureOverride
          >)
        : undefined;
      const updatedDst: DevImportedPartSpec = {
        ...dst,
        materialOverrides: clonedOverrides,
      };
      return fromSide === 'front'
        ? { ...prev, rearWheelPart: updatedDst }
        : { ...prev, frontWheelPart: updatedDst };
    });
    setWsBanner(
      `Copied material & texture overrides from ${fromSide} wheel to ${
        fromSide === 'front' ? 'rear' : 'front'
      } wheel.`
    );
  }, []);

  const handleWsTextureUpload = useCallback(
    async (
      side: 'front' | 'rear',
      scopeKey: string,
      field:
        | 'mapDataUri'
        | 'alphaMapDataUri'
        | 'roughnessMapDataUri'
        | 'metalnessMapDataUri'
        | 'normalMapDataUri'
        | 'displacementMapDataUri',
      file: File | undefined
    ) => {
      if (!file) return;
      try {
        const finalDataUri = await loadAndResizeTextureDataUri(file);
        const colorSpace =
          field === 'mapDataUri' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        await preloadDataUriTexture(finalDataUri, colorSpace);
        updateWsMaterialOverride(side, scopeKey, {
          [field]: finalDataUri,
          ...(field === 'alphaMapDataUri' ? { transparent: true, doubleSided: true } : {}),
        });
        setWsBanner(
          `Applied ${field.replace('DataUri', '')} texture to ${side} wheel (${file.name}).`
        );
      } catch {
        setWsBanner('Could not load wheel texture image.');
      }
    },
    [loadAndResizeTextureDataUri, updateWsMaterialOverride]
  );

  const prepareWheelPartForSave = async (
    part: DevImportedPartSpec | null
  ): Promise<DevImportedPartSpec | null> => {
    if (!part) return null;
    let updatedPart: DevImportedPartSpec = { ...part };
    if (
      updatedPart.payloadData &&
      (!updatedPart.payloadUrl || updatedPart.payloadData.length > 64 * 1024)
    ) {
      const uploadData =
        updatedPart.format === 'glb'
          ? decodeBase64ToArrayBuffer(updatedPart.payloadData)
          : updatedPart.payloadData;
      const uploaded = await uploadRawAssetInChunks(
        updatedPart.id,
        updatedPart.format,
        uploadData
      );
      updatedPart = {
        ...updatedPart,
        payloadData: '',
        payloadUrl: uploaded.payloadUrl,
      };
    }
    return await uploadOversizedPartTextures(updatedPart);
  };

  const handleSaveWheelset = async () => {
    if (!wsDraft || wsSaving) return;
    setWsSaving(true);
    setWsBanner(null);
    try {
      const prepared: DevCustomWheelsetSpec = {
        ...cloneDevCustomWheelsetSpec(wsDraft),
        frontWheelPart: await prepareWheelPartForSave(wsDraft.frontWheelPart),
        rearWheelPart: await prepareWheelPartForSave(wsDraft.rearWheelPart),
        updatedAt: new Date().toISOString(),
      };
      const catalogId = getCustomWheelsetCatalogId(prepared);
      if (stagedPricing[catalogId] !== undefined) {
        prepared.price = stagedPricing[catalogId];
      }
      const res = await fetch('/api/dev/wheelsets', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ wheelset: prepared }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.wheelset) {
        setWsBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save wheelset (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      setWsDraft(cloneDevCustomWheelsetSpec(data.wheelset as DevCustomWheelsetSpec));
      onStudioStateSync(nextStudio, nextPublic);
      setWsBanner(`Saved custom wheelset "${(data.wheelset as DevCustomWheelsetSpec).name}"!`);
    } catch (err) {
      setWsBanner(err instanceof Error ? err.message : 'Network error saving custom wheelset.');
    } finally {
      setWsSaving(false);
    }
  };

  const handleDeleteWheelset = async (wsId: string) => {
    try {
      const res = await fetch(`/api/dev/wheelsets/${encodeURIComponent(wsId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.studioState) {
        const nextStudio = data.studioState as DevStudioState;
        const nextPublic = data.publicState as DevPublicState;
        setStudioState(nextStudio);
        setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
        setStagedPricing(buildEffectivePricingMap(nextStudio));
        setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
        setResetStockClaimIds(new Set());
        onStudioStateSync(nextStudio, nextPublic);
        if (wsDraft?.id === wsId) {
          const nextFirst = nextStudio.customWheelsets?.[0];
          setWsDraft(nextFirst ? cloneDevCustomWheelsetSpec(nextFirst) : null);
          setWsSelectedTarget('cog');
          setWsMatScopeKey('__all__');
        }
        setWsBanner('Deleted custom wheelset.');
      }
    } catch {
      setWsBanner('Network error deleting wheelset.');
    }
  };

  const handleSaveSprintRig = async () => {
    if (sprintSaving) return;
    const baseKey = selectedSprintFrameKey;
    const isTypedBar = sprintHandlebarType !== 'all';
    const targetKey = isTypedBar
      ? makeHandlebarPoseRigKey(baseKey, sprintHandlebarType)
      : baseKey;
    const isDefaultTarget = !isTypedBar && baseKey === DEV_SPRINT_DEFAULT_FRAME_KEY;
    const targetChassis: BikeCategory = selectedSprintTarget?.chassis ?? sprintPreviewChassis;
    const barLabel = isTypedBar
      ? HANDLEBAR_POSE_TYPES.find((b) => b.id === sprintHandlebarType)?.label ?? sprintHandlebarType
      : '';
    const targetLabel = `${selectedSprintTarget?.label ?? baseKey}${isTypedBar ? ` · ${barLabel}` : ''}`;
    setSprintSaving(true);
    setSprintBanner(null);
    try {
      const prepared = normalizeDevSprintRigConfig({
        ...cloneDevSprintRigConfig(sprintDraft),
        updatedAt: new Date().toISOString(),
      });
      const res = await fetch('/api/dev/sprint', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          chassis: targetChassis,
          ...(isDefaultTarget ? {} : { frameKey: targetKey }),
          sprintConfig: prepared,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (!data?.sprintConfig && !data?.mtbSprintConfig && !data?.studioState)) {
        setSprintBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save ${targetChassis.toUpperCase()} sprint rig (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      const savedForTarget = isTypedBar
        ? resolveSprintRigConfigForFrameAndBar(
            baseKey,
            sprintHandlebarType,
            targetChassis,
            nextStudio.sprintConfig,
            nextStudio.mtbSprintConfig,
            nextStudio.sprintConfigs
          )
        : resolveSprintRigConfigForFrame(
            baseKey,
            targetChassis,
            nextStudio.sprintConfig,
            nextStudio.mtbSprintConfig,
            nextStudio.sprintConfigs
          );
      sprintDraftRef.current = savedForTarget;
      setSprintDraft(savedForTarget);
      onStudioStateSync(nextStudio, nextPublic);
      setSprintBanner(
        isDefaultTarget
          ? `Saved ${targetChassis === 'mtb' ? 'MTB' : 'Fixie'} Default Sprinting & Spider-Sprint Rig live for all bikes without a custom override!`
          : `Saved custom Sprinting & Spider-Sprint Rig for "${targetLabel}" live for all riders!`
      );
    } catch (err) {
      setSprintBanner(err instanceof Error ? err.message : 'Network error saving sprint rig.');
    } finally {
      setSprintSaving(false);
    }
  };

  const handleRevertSprintRigToDefault = async () => {
    const baseKey = selectedSprintFrameKey;
    const isTypedBar = sprintHandlebarType !== 'all';
    const targetKey = isTypedBar
      ? makeHandlebarPoseRigKey(baseKey, sprintHandlebarType)
      : baseKey;
    if (sprintSaving || (!isTypedBar && baseKey === DEV_SPRINT_DEFAULT_FRAME_KEY)) return;
    const targetChassis: BikeCategory = selectedSprintTarget?.chassis ?? sprintPreviewChassis;
    const barLabel = isTypedBar
      ? HANDLEBAR_POSE_TYPES.find((b) => b.id === sprintHandlebarType)?.label ?? sprintHandlebarType
      : '';
    const targetLabel = `${selectedSprintTarget?.label ?? baseKey}${isTypedBar ? ` · ${barLabel}` : ''}`;
    setSprintSaving(true);
    setSprintBanner(null);
    try {
      const res = await fetch('/api/dev/sprint', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          chassis: targetChassis,
          frameKey: targetKey,
          resetToDefault: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setSprintBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to revert sprint rig (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      const resolved = isTypedBar
        ? resolveSprintRigConfigForFrameAndBar(
            baseKey,
            sprintHandlebarType,
            targetChassis,
            nextStudio.sprintConfig,
            nextStudio.mtbSprintConfig,
            nextStudio.sprintConfigs
          )
        : resolveSprintRigConfigForFrame(
            baseKey,
            targetChassis,
            nextStudio.sprintConfig,
            nextStudio.mtbSprintConfig,
            nextStudio.sprintConfigs
          );
      sprintDraftRef.current = resolved;
      setSprintDraft(resolved);
      onStudioStateSync(nextStudio, nextPublic);
      setSprintBanner(
        `Reverted "${targetLabel}" to inherit the ${targetChassis === 'mtb' ? 'MTB' : 'Fixie'} default sprint rig.`
      );
    } catch (err) {
      setSprintBanner(err instanceof Error ? err.message : 'Network error reverting sprint rig.');
    } finally {
      setSprintSaving(false);
    }
  };

  const handleSaveCharacterRig = async () => {
    if (charSaving) return;
    setCharSaving(true);
    setCharBanner(null);
    const baseKey = selectedCharFrameKey;
    const isTypedBar = charHandlebarType !== 'all';
    const targetKey = isTypedBar
      ? makeHandlebarPoseRigKey(baseKey, charHandlebarType)
      : baseKey;
    const isDefaultTarget = !isTypedBar && baseKey === DEV_CHARACTER_DEFAULT_FRAME_KEY;
    const barLabel = isTypedBar
      ? HANDLEBAR_POSE_TYPES.find((b) => b.id === charHandlebarType)?.label ?? charHandlebarType
      : '';
    const targetLabel = `${selectedCharTarget?.label ?? baseKey}${isTypedBar ? ` · ${barLabel}` : ''}`;
    try {
      const prepared = normalizeDevCharacterRigConfig({
        ...cloneDevCharacterRigConfig(charDraft),
        updatedAt: new Date().toISOString(),
      });
      const res = await fetch('/api/dev/character', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          ...(isDefaultTarget ? {} : { frameKey: targetKey }),
          characterConfig: prepared,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setCharBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save character rig (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setCharDraft(
        isTypedBar
          ? resolveCharacterRigConfigForFrameAndBar(
              baseKey,
              charHandlebarType,
              nextStudio.characterConfig,
              nextStudio.characterConfigs
            )
          : resolveCharacterRigConfigForFrame(
              baseKey,
              nextStudio.characterConfig,
              nextStudio.characterConfigs
            )
      );
      onStudioStateSync(nextStudio, nextPublic);
      setCharBanner(
        isDefaultTarget
          ? 'Saved Global Default character fitment live for all bikes without a custom override.'
          : `Saved custom character fitment for "${targetLabel}".`
      );
    } catch (err) {
      setCharBanner(err instanceof Error ? err.message : 'Network error saving character rig.');
    } finally {
      setCharSaving(false);
    }
  };

  const handleRevertCharacterRigToDefault = async () => {
    const baseKey = selectedCharFrameKey;
    const isTypedBar = charHandlebarType !== 'all';
    const targetKey = isTypedBar
      ? makeHandlebarPoseRigKey(baseKey, charHandlebarType)
      : baseKey;
    if (charSaving || (!isTypedBar && baseKey === DEV_CHARACTER_DEFAULT_FRAME_KEY)) return;
    setCharSaving(true);
    setCharBanner(null);
    const barLabel = isTypedBar
      ? HANDLEBAR_POSE_TYPES.find((b) => b.id === charHandlebarType)?.label ?? charHandlebarType
      : '';
    const targetLabel = `${selectedCharTarget?.label ?? baseKey}${isTypedBar ? ` · ${barLabel}` : ''}`;
    try {
      const res = await fetch('/api/dev/character', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          frameKey: targetKey,
          resetToDefault: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setCharBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to revert character fitment (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setCharDraft(
        isTypedBar
          ? resolveCharacterRigConfigForFrameAndBar(
              baseKey,
              charHandlebarType,
              nextStudio.characterConfig,
              nextStudio.characterConfigs
            )
          : resolveCharacterRigConfigForFrame(
              baseKey,
              nextStudio.characterConfig,
              nextStudio.characterConfigs
            )
      );
      onStudioStateSync(nextStudio, nextPublic);
      setCharBanner(`Reverted "${targetLabel}" to inherit the Global Default character fitment.`);
    } catch (err) {
      setCharBanner(err instanceof Error ? err.message : 'Network error reverting character rig.');
    } finally {
      setCharSaving(false);
    }
  };

  const handleSaveCameraRig = async () => {
    if (cameraSaving) return;
    setCameraSaving(true);
    setCameraBanner(null);
    try {
      const prepared = normalizeDevCameraRigConfig({
        ...cloneDevCameraRigConfig(cameraDraft),
        updatedAt: new Date().toISOString(),
      });
      const res = await fetch('/api/dev/camera', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ cameraConfig: prepared }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.cameraConfig) {
        setCameraBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save camera rig (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setCameraDraft(normalizeDevCameraRigConfig(data.cameraConfig));
      onStudioStateSync(nextStudio, nextPublic);
      setCameraBanner('Saved First-Person & Chest camera positions and FOVs live for all riders.');
    } catch (err) {
      setCameraBanner(err instanceof Error ? err.message : 'Network error saving camera rig.');
    } finally {
      setCameraSaving(false);
    }
  };

  const handleSaveBikeTune = async (overrideTune?: Partial<DevBikeTuneSpec>) => {
    if (tuneSaving) return;
    const frameKey = overrideTune?.frameKey ?? selectedTuneFrameKey;
    const meta = tunableFrames.find((f) => f.frameKey === frameKey);
    const prepared = normalizeDevBikeTuneSpec({
      frameKey,
      weightKg: overrideTune?.weightKg ?? tuneWeightKg,
      accelFactor: overrideTune?.accelFactor ?? tuneAccelFactor,
      hopHeightM: overrideTune?.hopHeightM ?? tuneHopHeightM,
      wheelieAngleDeg: overrideTune?.wheelieAngleDeg ?? tuneWheelieAngleDeg,
      updatedAt: new Date().toISOString(),
    });
    if (!prepared) return;
    setTuneSaving(true);
    setTuneBanner(null);
    try {
      const res = await fetch('/api/dev/bike-tune', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ tune: prepared }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.tune) {
        setTuneBanner(
          typeof data?.error === 'string'
            ? data.error
            : `Failed to save bike tune (HTTP ${res.status}).`
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setTuneWeightKg(data.tune.weightKg);
      setTuneAccelFactor(data.tune.accelFactor);
      setTuneHopHeightM(data.tune.hopHeightM ?? DEFAULT_FRAME_TUNE_HOP_HEIGHT_M);
      setTuneWheelieAngleDeg(data.tune.wheelieAngleDeg ?? DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG);
      onStudioStateSync(nextStudio, nextPublic);
      setTuneBanner(
        `Saved ${meta?.label ?? frameKey}: ${data.tune.weightKg.toFixed(1)} kg · ×${data.tune.accelFactor.toFixed(2)} Accel · Hop ${(data.tune.hopHeightM ?? DEFAULT_FRAME_TUNE_HOP_HEIGHT_M).toFixed(2)} m · Wheelie ${Math.round(data.tune.wheelieAngleDeg ?? DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG)}°.`
      );
    } catch (err) {
      setTuneBanner(err instanceof Error ? err.message : 'Network error saving bike tune.');
    } finally {
      setTuneSaving(false);
    }
  };

  // --- Availability & Pricing computed helpers ---
  const stagedClaimedPreview = useMemo(() => {
    const out: Record<string, number> = { ...(studioState.stockClaimed ?? {}) };
    for (const id of resetStockClaimIds) {
      delete out[id];
    }
    return out;
  }, [studioState.stockClaimed, resetStockClaimIds]);

  const catalogItems = useMemo(
    () =>
      buildCatalogItems(
        stagedAvailability,
        studioState.customBikes,
        studioState.stockBikeOverrides,
        stagedPricing,
        studioState.customWheelsets,
        studioState.customParts,
        stagedStockLimits,
        stagedClaimedPreview
      ),
    [
      stagedAvailability,
      studioState.customBikes,
      studioState.stockBikeOverrides,
      stagedPricing,
      studioState.customWheelsets,
      studioState.customParts,
      stagedStockLimits,
      stagedClaimedPreview,
    ]
  );

  const savedCatalogById = useMemo(() => {
    const items = buildCatalogItems(
      studioState.availability,
      studioState.customBikes,
      studioState.stockBikeOverrides,
      buildEffectivePricingMap(studioState),
      studioState.customWheelsets,
      studioState.customParts,
      studioState.stockLimits,
      studioState.stockClaimed
    );
    return new Map(items.map((i) => [i.id, i]));
  }, [studioState]);

  const handleDeleteCustomPart = async (partId: string) => {
    try {
      const res = await fetch(`/api/dev/parts/${encodeURIComponent(partId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.studioState) {
        const nextStudio = data.studioState as DevStudioState;
        const nextPublic = data.publicState as DevPublicState;
        setStudioState(nextStudio);
        setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
        setStagedPricing(buildEffectivePricingMap(nextStudio));
        setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
        setResetStockClaimIds(new Set());
        onStudioStateSync(nextStudio, nextPublic);
        setAvailNotice('Deleted custom 3D part from catalog.');
      }
    } catch {
      setAvailError('Network error deleting custom 3D part.');
    }
  };

  const filteredAvailItems = useMemo(() => {
    const q = availSearch.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (availFilter === 'menus') {
        if (
          !item.id.startsWith('feature:category-') &&
          !item.id.startsWith('feature:customizer-tab-')
        ) {
          return false;
        }
      } else if (availFilter !== 'all' && item.kind !== availFilter) {
        return false;
      }
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.subtitle.toLowerCase().includes(q) &&
        !item.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [catalogItems, availFilter, availSearch]);

  const pendingChangesCount = useMemo(() => {
    let count = 0;
    for (const item of catalogItems) {
      const saved = savedCatalogById.get(item.id);
      if (
        !saved ||
        item.availableForDev !== saved.availableForDev ||
        item.availableForPlayers !== saved.availableForPlayers ||
        (item.kind !== 'feature' && item.price !== saved.price) ||
        (item.kind === 'bike' &&
          ((item.stockLimit ?? 0) !== (saved.stockLimit ?? 0) ||
            resetStockClaimIds.has(item.id)))
      ) {
        count += 1;
      }
    }
    return count;
  }, [catalogItems, savedCatalogById, resetStockClaimIds]);

  const pendingPriceChangesCount = useMemo(() => {
    let count = 0;
    for (const item of catalogItems) {
      if (item.kind === 'feature') continue;
      const saved = savedCatalogById.get(item.id);
      if (
        !saved ||
        item.price !== saved.price ||
        (item.kind === 'bike' &&
          ((item.stockLimit ?? 0) !== (saved.stockLimit ?? 0) ||
            resetStockClaimIds.has(item.id)))
      ) {
        count += 1;
      }
    }
    return count;
  }, [catalogItems, savedCatalogById, resetStockClaimIds]);

  const devOnCount = useMemo(
    () => catalogItems.filter((i) => i.availableForDev).length,
    [catalogItems]
  );
  const playersOnCount = useMemo(
    () => catalogItems.filter((i) => i.availableForPlayers).length,
    [catalogItems]
  );
  const bothOffCount = useMemo(
    () => catalogItems.filter((i) => !i.availableForDev && !i.availableForPlayers).length,
    [catalogItems]
  );

  const setItemAudienceAvail = (
    itemId: string,
    audience: 'dev' | 'players',
    val: boolean
  ) => {
    setAvailNotice(null);
    setStagedAvailability((prev) => {
      const saved = savedCatalogById.get(itemId);
      const fallback = saved
        ? { dev: saved.availableForDev, players: saved.availableForPlayers }
        : { dev: !itemId.startsWith('bike:dev:'), players: !itemId.startsWith('bike:dev:') };
      const cur = prev[itemId] ? normalizeAudienceAvailability(prev[itemId], fallback.dev) : fallback;
      return {
        ...prev,
        [itemId]: {
          ...cur,
          [audience]: val,
        },
      };
    });
  };

  const setItemPrice = (itemId: string, rawPrice: unknown) => {
    if (itemId.startsWith('feature:')) return;
    setAvailNotice(null);
    const nextPrice = normalizeCatalogPrice(rawPrice);
    setStagedPricing((prev) => ({
      ...prev,
      [itemId]: nextPrice,
    }));
    const activeBikeId = draftBike.isStockOverride
      ? `bike:${draftBike.baseFramesetId}`
      : `bike:dev:${draftBike.id}`;
    if (itemId === activeBikeId) {
      setDraftBike((prev) => ({ ...prev, price: nextPrice }));
    }
  };

  const setItemStockLimit = (itemId: string, rawVal: unknown) => {
    if (!itemId.startsWith('bike:')) return;
    setAvailNotice(null);
    const nextLimit = normalizeStockLimitValue(rawVal);
    setStagedStockLimits((prev) => ({
      ...prev,
      [itemId]: nextLimit,
    }));
  };

  const toggleResetStockClaim = (itemId: string) => {
    setAvailNotice(null);
    setResetStockClaimIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleBatchSetSelectedAudience = (patch: Partial<DevAudienceAvailability>) => {
    if (selectedAvailIds.size === 0) return;
    setAvailNotice(null);
    setStagedAvailability((prev) => {
      const next = { ...prev };
      for (const id of selectedAvailIds) {
        const saved = savedCatalogById.get(id);
        const fallback = saved
          ? { dev: saved.availableForDev, players: saved.availableForPlayers }
          : { dev: !id.startsWith('bike:dev:'), players: !id.startsWith('bike:dev:') };
        const cur = next[id] ? normalizeAudienceAvailability(next[id], fallback.dev) : fallback;
        next[id] = {
          dev: patch.dev !== undefined ? patch.dev : cur.dev,
          players: patch.players !== undefined ? patch.players : cur.players,
        };
      }
      return next;
    });
  };

  const handleBatchSetSelectedPrice = (explicitPrice?: number) => {
    if (selectedAvailIds.size === 0) return;
    const raw = explicitPrice !== undefined ? explicitPrice : batchPriceInput;
    if (explicitPrice === undefined && String(raw).trim() === '') return;
    const nextPrice = normalizeCatalogPrice(raw);
    setAvailNotice(null);
    setStagedPricing((prev) => {
      const next = { ...prev };
      for (const id of selectedAvailIds) {
        if (id.startsWith('feature:')) continue;
        next[id] = nextPrice;
      }
      return next;
    });
    const activeBikeId = draftBike.isStockOverride
      ? `bike:${draftBike.baseFramesetId}`
      : `bike:dev:${draftBike.id}`;
    if (selectedAvailIds.has(activeBikeId)) {
      setDraftBike((prev) => ({ ...prev, price: nextPrice }));
    }
  };

  const handleBatchSetSelectedStockLimit = (explicitLimit?: number) => {
    if (selectedAvailIds.size === 0) return;
    const raw = explicitLimit !== undefined ? explicitLimit : batchStockInput;
    if (explicitLimit === undefined && String(raw).trim() === '') return;
    const nextLimit = normalizeStockLimitValue(raw);
    setAvailNotice(null);
    setStagedStockLimits((prev) => {
      const next = { ...prev };
      for (const id of selectedAvailIds) {
        if (!id.startsWith('bike:')) continue;
        next[id] = nextLimit;
      }
      return next;
    });
  };

  const handleSavePricesNow = async () => {
    if (savingPrices) return;
    setSavingPrices(true);
    setAvailError(null);
    setAvailNotice(null);
    try {
      const res = await fetch('/api/dev/pricing', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          pricing: stagedPricing,
          stockLimits: stagedStockLimits,
          resetStockClaims: Array.from(resetStockClaimIds),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.studioState) {
        setAvailError(
          typeof data?.error === 'string'
            ? data.error
            : 'Failed to save pricing and stock updates.'
        );
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      onStudioStateSync(nextStudio, nextPublic);
      setAvailNotice(
        `Saved live pricing & stock (${Number(data.changedCount) || 0} change${
          Number(data.changedCount) === 1 ? '' : 's'
        })!`
      );
    } catch {
      setAvailError('Server connection error saving prices and stock limits.');
    } finally {
      setSavingPrices(false);
    }
  };

  const handleApplyAvailabilityUpdate = async () => {
    if (applyingAvailability) return;
    setApplyingAvailability(true);
    setAvailError(null);
    setAvailNotice(null);
    try {
      const res = await fetch('/api/dev/availability', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          updates: stagedAvailability,
          pricing: stagedPricing,
          stockLimits: stagedStockLimits,
          resetStockClaims: Array.from(resetStockClaimIds),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.studioState) {
        setAvailError(
          typeof data?.error === 'string' ? data.error : 'Failed to apply availability update.'
        );
        setApplyingAvailability(false);
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      onStudioStateSync(nextStudio, nextPublic);
      if (data.devOnly === true) {
        setAvailNotice('Updated for Dev only — live players were not disturbed.');
      } else {
        onTriggerGlobalGameUpdate(Number(data.minLoadingMs) || DEV_UPDATE_LOADING_MIN_MS, nextPublic);
      }
    } catch {
      setAvailError('Server connection error applying availability update.');
    } finally {
      setApplyingAvailability(false);
    }
  };

  // --- Version Publish handlers ---
  const nextVersionPreview = useMemo(
    () => bumpSemverVersion(studioState.versionState.currentVersion, bumpType),
    [studioState.versionState.currentVersion, bumpType]
  );

  const handlePublishVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishingVersion) return;
    setPublishingVersion(true);
    setVersionBanner(null);
    const notes = releaseNotesText
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);

    try {
      const res = await fetch('/api/dev/publish', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          bumpType,
          title: releaseTitle.trim() || undefined,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setVersionBanner(typeof data?.error === 'string' ? data.error : 'Publish failed.');
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      onStudioStateSync(nextStudio, nextPublic);
      setReleaseTitle('');
      setReleaseNotesText('');
      setVersionBanner(
        `Published ${formatVersionBadge(nextStudio.versionState.currentVersion)} to Changelog & News!`
      );
    } catch {
      setVersionBanner('Network error publishing version.');
    } finally {
      setPublishingVersion(false);
    }
  };

  const hydrateSinglePartForExport = useCallback(
    async (part: DevImportedPartSpec): Promise<DevImportedPartSpec> => {
      const texFields = [
        'mapDataUri',
        'alphaMapDataUri',
        'roughnessMapDataUri',
        'metalnessMapDataUri',
        'normalMapDataUri',
        'displacementMapDataUri',
      ] as const;
      let nextPart = { ...part };
      if (!nextPart.payloadData && nextPart.payloadUrl) {
        try {
          const res = await fetch(nextPart.payloadUrl);
          if (res.ok) {
            const dataStr =
              nextPart.format === 'glb'
                ? encodeArrayBufferToBase64(await res.arrayBuffer())
                : await res.text();
            nextPart = { ...nextPart, payloadData: dataStr };
          }
        } catch {
          // fall through with existing part metadata
        }
      }
      if (nextPart.materialOverrides) {
        const nextMatOverrides = { ...nextPart.materialOverrides };
        for (const [scopeKey, mo] of Object.entries(nextMatOverrides)) {
          if (!mo) continue;
          const nextMo = { ...mo };
          for (const tf of texFields) {
            const val = nextMo[tf];
            if (typeof val === 'string' && val.startsWith('/api/dev/assets/')) {
              try {
                const res = await fetch(val);
                if (res.ok) {
                  const mime = res.headers.get('content-type') || 'image/png';
                  const b64 = encodeArrayBufferToBase64(await res.arrayBuffer());
                  nextMo[tf] = `data:${mime};base64,${b64}`;
                }
              } catch {
                // ignore
              }
            }
          }
          nextMatOverrides[scopeKey] = nextMo;
        }
        nextPart = { ...nextPart, materialOverrides: nextMatOverrides };
      }
      return nextPart;
    },
    []
  );

  const hydrateBikeAssetsForExport = useCallback(
    async (bike: DevCustomBikeSpec): Promise<DevCustomBikeSpec> => {
      const nextParts: DevImportedPartSpec[] = [];
      for (const part of bike.importedParts) {
        nextParts.push(await hydrateSinglePartForExport(part));
      }
      return { ...bike, importedParts: nextParts };
    },
    [hydrateSinglePartForExport]
  );

  const hydrateWheelsetAssetsForExport = useCallback(
    async (ws: DevCustomWheelsetSpec): Promise<DevCustomWheelsetSpec> => ({
      ...ws,
      frontWheelPart: ws.frontWheelPart
        ? await hydrateSinglePartForExport(ws.frontWheelPart)
        : null,
      rearWheelPart: ws.rearWheelPart
        ? await hydrateSinglePartForExport(ws.rearWheelPart)
        : null,
    }),
    [hydrateSinglePartForExport]
  );

  const hydrateHdriAssetsForExport = useCallback(
    async (
      mapHdris: Partial<Record<MapId, DevMapHdriSpec>> | undefined
    ): Promise<Partial<Record<MapId, DevMapHdriSpec>>> => {
      const out: Partial<Record<MapId, DevMapHdriSpec>> = {};
      if (!mapHdris) return out;
      for (const [key, spec] of Object.entries(mapHdris)) {
        if (!spec) continue;
        let nextSpec: DevMapHdriSpec = { ...spec };
        if (!nextSpec.payloadData && nextSpec.payloadUrl) {
          try {
            const res = await fetch(nextSpec.payloadUrl);
            if (res.ok) {
              const b64 = encodeArrayBufferToBase64(await res.arrayBuffer());
              nextSpec = { ...nextSpec, payloadData: b64 };
            }
          } catch {
            // keep existing metadata if offline
          }
        }
        out[key as MapId] = nextSpec;
      }
      return out;
    },
    []
  );

  const handleExportBrks = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    beginFullscreenPopupGuard(document.documentElement, 15000);
    setImportBrksBanner('Autosaving user accounts & preparing .brks export…');
    try {
      await onFlushActiveAccount?.().catch(() => {});

      const deviceAccountBackups = loadSavedDeviceAccounts()
        .map((entry) => entry.accountBackup)
        .filter((backup): backup is AccountBackupPayload => Boolean(backup));

      let latestStudio: DevStudioState = studioStateRef.current;
      try {
        const exportRes = await fetch('/api/dev/export', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ deviceAccountBackups }),
        });
        const exportData = await exportRes.json().catch(() => ({}));
        if (exportRes.ok && exportData?.studioState) {
          latestStudio = exportData.studioState as DevStudioState;
          setStudioState(latestStudio);
          if (exportData.publicState) {
            onStudioStateSync(latestStudio, exportData.publicState as DevPublicState);
          }
        }
      } catch {
        // fallback cleanly to current studioState + local device backups if offline
      }

      const customBikes = await Promise.all(
        latestStudio.customBikes.map((b) => hydrateBikeAssetsForExport(b))
      );
      const customWheelsets = await Promise.all(
        (latestStudio.customWheelsets ?? []).map((ws) => hydrateWheelsetAssetsForExport(ws))
      );
      const customParts: DevCustomPartSpec[] = await Promise.all(
        (latestStudio.customParts ?? []).map(async (cp) => ({
          ...cp,
          part: await hydrateSinglePartForExport(cp.part),
        }))
      );
      const stockBikeOverrides: Record<string, DevCustomBikeSpec> = {};
      for (const [k, ov] of Object.entries(latestStudio.stockBikeOverrides ?? {})) {
        stockBikeOverrides[k] = await hydrateBikeAssetsForExport(ov);
      }
      const mapHdris = await hydrateHdriAssetsForExport(latestStudio.mapHdris);

      const exportedAccountsMap = new Map<string, AccountBackupPayload>();
      for (const acc of latestStudio.accounts ?? []) {
        exportedAccountsMap.set(acc.username.toLowerCase(), acc);
      }
      for (const devAcc of deviceAccountBackups) {
        const key = devAcc.username.toLowerCase();
        if (!exportedAccountsMap.has(key)) {
          exportedAccountsMap.set(key, devAcc);
        }
      }
      const accounts = Array.from(exportedAccountsMap.values()).sort(
        (a, b) => a.betaSlot - b.betaSlot || a.username.localeCompare(b.username)
      );

      const bikeTunes = normalizeDevBikeTunesMap(latestStudio.bikeTunes);
      const exportPayload = {
        version: latestStudio.version ?? 3,
        availability: latestStudio.availability,
        pricing: latestStudio.pricing,
        stockLimits: normalizeStockLimitsMap(latestStudio.stockLimits),
        stockClaimed: latestStudio.stockClaimed ?? {},
        customBikes,
        customWheelsets,
        customParts,
        stockBikeOverrides,
        mapHdris,
        sprintConfig: normalizeDevSprintRigConfig(latestStudio.sprintConfig),
        mtbSprintConfig: normalizeDevSprintRigConfig(latestStudio.mtbSprintConfig),
        characterConfig: normalizeDevCharacterRigConfig(latestStudio.characterConfig),
        characterConfigs: normalizeDevCharacterRigConfigsMap(latestStudio.characterConfigs),
        cameraConfig: normalizeDevCameraRigConfig(latestStudio.cameraConfig),
        bikeTunes,
        versionState: latestStudio.versionState,
        accounts,
        updatedAt: new Date().toISOString(),
      };
      const json = JSON.stringify(exportPayload);
      const blob = new Blob([json], { type: 'application/json' });
      const versionStr = latestStudio.versionState.currentVersion.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filename = `brakeless-project-v${versionStr}-${Date.now()}.brks`;
      triggerProtectedDownload({ filename, blob });
      const hdriCount = Object.keys(mapHdris).length;
      const tuneCount = Object.keys(bikeTunes).length;
      setImportBrksBanner(
        `Successfully exported .brks project (v${latestStudio.versionState.currentVersion}, ${customBikes.length} custom bikes, ${customWheelsets.length} wheelsets, ${customParts.length} parts, ${tuneCount} tunes, ${hdriCount} HDRIs, ${accounts.length} users)!`
      );
    } catch (err) {
      setImportBrksBanner(
        err instanceof Error ? `Export error: ${err.message}` : 'Failed to export .brks project.'
      );
    }
  };

  const handleBrksFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingBrks(true);
    setImportBrksBanner(null);
    try {
      const importAssetId = `brks-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const uploaded = await uploadRawAssetInChunks(importAssetId, 'brks', file);

      const res = await fetch('/api/dev/import', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ assetFilename: uploaded.filename }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.studioState) {
        setImportBrksBanner(typeof data?.error === 'string' ? data.error : 'Failed to import .brks project file.');
        return;
      }
      const nextStudio = data.studioState as DevStudioState;
      const nextPublic = data.publicState as DevPublicState;
      setStudioState(nextStudio);
      setStagedAvailability(syncAvailabilityMapFromState(nextStudio.availability));
      setStagedPricing(buildEffectivePricingMap(nextStudio));
      setStagedStockLimits(normalizeStockLimitsMap(nextStudio.stockLimits));
      setResetStockClaimIds(new Set());
      onStudioStateSync(nextStudio, nextPublic);
      onAccountDataRestored?.({
        account: data.account as PlayerAccountPublic | undefined,
        accountBackup: data.accountBackup as AccountBackupPayload | undefined,
      });
      if (nextStudio.customBikes[0]) {
        setDraftBike(cloneDevCustomBikeSpec(nextStudio.customBikes[0]));
      }
      setSprintDraft(
        resolveSprintRigConfigForFrame(
          selectedSprintFrameKey,
          selectedSprintTarget?.chassis ?? sprintPreviewChassis,
          nextStudio.sprintConfig,
          nextStudio.mtbSprintConfig,
          nextStudio.sprintConfigs
        )
      );
      setCharDraft(
        resolveCharacterRigConfigForFrame(
          selectedCharFrameKey,
          nextStudio.characterConfig,
          nextStudio.characterConfigs
        )
      );
      setCameraDraft(normalizeDevCameraRigConfig(nextStudio.cameraConfig));
      const importedHdriCount = Object.keys(nextStudio.mapHdris ?? {}).length;
      const importedUsersCount = Number(data.importedAccountsCount) || 0;
      setImportBrksBanner(
        `Successfully imported .brks project (${nextStudio.customBikes.length} bikes, ${importedHdriCount} HDRIs, ${importedUsersCount} user accounts restored, v${nextStudio.versionState.currentVersion})!`
      );
    } catch (err) {
      setImportBrksBanner(
        err instanceof Error ? `Import error: ${err.message}` : 'Error parsing or importing .brks file.'
      );
    } finally {
      setImportingBrks(false);
      if (brksInputRef.current) {
        brksInputRef.current.value = '';
      }
    }
  };

  const compatCategories = useMemo(
    () =>
      getCompatibilityOptionsForChassis(
        draftBike.chassis,
        studioState.customWheelsets ?? [],
        studioState.customParts ?? [],
        draftBike
      ),
    [
      draftBike.chassis,
      draftBike.frameColor,
      draftBike.accentColor,
      draftBike.baseFramesetId,
      draftBike.compatibleParts,
      draftBike.customFrameColorVariants,
      studioState.customWheelsets,
      studioState.customParts,
    ]
  );

  return (
    <div
      data-testid="developer-studio-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Studio"
      className="fixed inset-0 z-50 flex flex-col bg-stone-950 text-stone-100 select-none overflow-hidden"
    >
      {/* Compact Top Bar */}
      <header className="h-10 shrink-0 px-3 flex items-center justify-between gap-2 bg-stone-900 border-b border-stone-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-mono-num font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 shrink-0">
            DEV STUDIO
          </span>
          <span className="text-xs font-display font-bold text-stone-100 truncate">
            {activeTab === 'modelling'
              ? modellingSubMode === 'wheelsets'
                ? `Modelling · Wheelsets · ${wsDraft ? wsDraft.name : 'Select or Create'}`
                : `Modelling · ${draftBike.name}`
              : activeTab === 'sprinting'
              ? selectedSprintFrameKey === DEV_SPRINT_DEFAULT_FRAME_KEY
                ? `Sprinting & Spider Rig · ${sprintPreviewChassis.toUpperCase()} Default`
                : `Sprinting & Spider Rig · ${selectedSprintTarget?.label ?? selectedSprintFrameKey}`
              : activeTab === 'character'
              ? selectedCharFrameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY
                ? `Character Adjuster · Global Default (${charChassis.toUpperCase()})`
                : `Character Adjuster · ${selectedCharTarget?.label ?? selectedCharFrameKey}`
              : activeTab === 'biketune'
              ? `Bike Tune · ${
                  tunableFrames.find((f) => f.frameKey === selectedTuneFrameKey)?.label ??
                  selectedTuneFrameKey
                }`
              : activeTab === 'hdri'
              ? 'HDRI Sky Maps · All Maps'
              : activeTab === 'mapstudio'
              ? '3D Map Building Studio'
              : activeTab === 'autorig'
              ? 'Auto Rigging · Arms, Head, 10 Fingers & Grouped Clothing'
              : activeTab === 'typography'
              ? 'Texts & Headers · Global Game Fonts'
              : activeTab === 'earnings'
              ? 'Map Earnings · Per-Map Cash Rules'
              : activeTab === 'availability'
              ? 'Availability, Pricing & Limited Stock'
              : activeTab === 'admin'
              ? 'Admin & Players'
              : activeTab === 'bad'
              ? 'Bad · Danger Zone'
              : 'Version Publish & News'}
          </span>
          <span className="px-1.5 py-0.5 text-[10px] font-mono-num font-bold bg-stone-800 border border-stone-700 text-amber-300 rounded shrink-0">
            {formatVersionBadge(studioState.versionState.currentVersion)}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!cloudConfigured ? (
            <span
              data-testid="dev-cloud-local-badge"
              title="Firestore is disabled — Developer Studio changes and accounts are saved locally on the server."
              className="px-2.5 py-1 text-[11px] font-semibold text-stone-300 bg-stone-800/90 border border-stone-700 rounded-md shrink-0"
            >
              Local Save Mode
            </span>
          ) : cloudAdminConnected ? (
            <button
              type="button"
              data-testid="dev-cloud-sync-btn"
              onClick={() => onForceCloudSync?.()}
              disabled={cloudSyncStatus === 'syncing'}
              title={
                cloudSyncMessage ||
                `Google Cloud Sync active (${cloudUserEmail || 'admin'}) — click to sync now`
              }
              className={`px-2.5 py-1 text-[11px] font-semibold border rounded-md cursor-pointer shrink-0 transition-colors ${
                cloudSyncStatus === 'syncing'
                  ? 'bg-sky-900/60 border-sky-500/60 text-sky-200 animate-pulse'
                  : cloudSyncStatus === 'error' || cloudSyncStatus === 'quota'
                  ? 'bg-rose-900/70 border-rose-500/70 text-rose-200 hover:bg-rose-800'
                  : 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300 hover:bg-emerald-900/80'
              }`}
            >
              {cloudSyncStatus === 'syncing'
                ? 'Cloud Syncing…'
                : cloudSyncStatus === 'quota'
                ? 'Quota Reached'
                : cloudSyncStatus === 'error'
                ? 'Cloud Sync Retry'
                : 'Cloud Saved'}
            </button>
          ) : (
            <button
              type="button"
              data-testid="dev-cloud-connect-btn"
              data-no-fullscreen-trigger="true"
              onClick={() => onConnectGoogleCloud?.()}
              title={(() => {
                const adminEmail = getCloudAdminEmail();
                if (cloudUserEmail) {
                  return adminEmail
                    ? `Signed in as ${cloudUserEmail} — connect ${adminEmail} to persist Dev Studio across resets`
                    : `Signed in as ${cloudUserEmail} — connect a Cloud Admin Google account to persist Dev Studio across resets`;
                }
                return adminEmail
                  ? `Connect ${adminEmail} so Dev Studio edits persist permanently`
                  : 'Connect your Cloud Admin Google account so Dev Studio edits persist permanently';
              })()}
              className="px-2.5 py-1 text-[11px] font-semibold text-amber-200 bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/60 rounded-md cursor-pointer shrink-0"
            >
              Connect Cloud Save
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 text-[11px] font-semibold text-stone-200 bg-stone-800 hover:bg-rose-700 border border-stone-700 rounded-md cursor-pointer shrink-0"
          >
            Exit Studio
          </button>
        </div>
      </header>

      {/* Main 3-Pane Compact Layout (stacked cleanly on mobile/narrow viewports) */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* LEFT SIDEBAR: Horizontal strip on narrow viewports, vertical rail on desktop */}
        <aside className="w-full md:w-44 shrink-0 bg-stone-900/95 border-b md:border-b-0 md:border-r border-stone-800 flex flex-row md:flex-col overflow-x-auto md:overflow-x-hidden md:overflow-y-auto p-1.5 md:p-2 gap-1.5 items-stretch">
          <div className="hidden md:block text-[9px] font-mono-num uppercase tracking-wider text-stone-500 px-1.5 pt-0.5">
            Studio Tabs
          </div>

          <button
            type="button"
            data-testid="dev-tab-modelling"
            onClick={() => setActiveTab('modelling')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'modelling'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Modelling</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'modelling' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {stockBikeSeeds.length} stock · {studioState.customBikes.length} custom ·{' '}
              {(studioState.customWheelsets ?? []).length} wheelsets
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-sprinting"
            onClick={() => setActiveTab('sprinting')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'sprinting'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Sprinting ({sprintPreviewChassis.toUpperCase()})</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 font-mono-num ${
                activeTab === 'sprinting' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {Object.keys(studioState.sprintConfigs ?? {}).length > 0
                ? `${Object.keys(studioState.sprintConfigs ?? {}).length} bike sprints · Sway ×${sprintDraft.swayAggressiveness.toFixed(2)}`
                : `Sway ×${sprintDraft.swayAggressiveness.toFixed(2)} · Speed ×${sprintDraft.swaySpeed.toFixed(2)}`}
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-character"
            onClick={() => setActiveTab('character')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'character'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Character Adjuster</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 font-mono-num ${
                activeTab === 'character' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {Object.keys(studioState.characterConfigs ?? {}).length > 0
                ? `${Object.keys(studioState.characterConfigs ?? {}).length} bike fits · Scale ×${charDraft.overallScale.toFixed(2)}`
                : `Scale ×${charDraft.overallScale.toFixed(2)} · Hip ${
                    charDraft.hipHeightOffset >= 0 ? '+' : ''
                  }${charDraft.hipHeightOffset.toFixed(2)}m`}
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-camera"
            onClick={() => setActiveTab('camera')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'camera'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Camera</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 font-mono-num ${
                activeTab === 'camera' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              1P {cameraDraft.firstPerson.fov}° · Chest {cameraDraft.chest.fov}°
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-biketune"
            onClick={() => setActiveTab('biketune')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'biketune'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Bike Tune</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 font-mono-num ${
                activeTab === 'biketune' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {Object.keys(studioState.bikeTunes ?? {}).length} tuned · {tuneWeightKg.toFixed(1)} kg
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-hdri"
            onClick={() => setActiveTab('hdri')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'hdri'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>HDRI Sky Maps</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'hdri' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {Object.values(studioState.mapHdris ?? {}).filter((h) => h && h.enabled && (h.payloadUrl || h.payloadData)).length} / {MAPS.length} maps active
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-mapstudio"
            onClick={() => setActiveTab('mapstudio')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'mapstudio'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Map Studio</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'mapstudio' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              3D World Builder · {Object.keys(studioState.mapStudioScenes ?? {}).length} scenes
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-artworks"
            onClick={() => setActiveTab('artworks')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'artworks'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Artworks &amp; Posters</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'artworks' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {GAME_ARTWORKS.length} built-in · {(studioState.customArtworks ?? []).length} custom
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-autorig"
            onClick={() => setActiveTab('autorig')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'autorig'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Auto Rigging</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'autorig' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {(studioState.autoRigCharacters ?? []).length} rigs · Arms, 10 fingers &amp; clothing
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-typography"
            onClick={() => setActiveTab('typography')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'typography'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Texts and Headers</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'typography' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {studioState.typography?.displayFont ?? 'Space Grotesk'} · Game Fonts
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-earnings"
            onClick={() => setActiveTab('earnings')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'earnings'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Map Earnings</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'earnings' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              Per-Map Cash Rules
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-availability"
            onClick={() => setActiveTab('availability')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'availability'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Availability &amp; Pricing</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'availability' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              Dev {devOnCount} · Players {playersOnCount}
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-admin"
            onClick={() => setActiveTab('admin')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'admin'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Admin &amp; Players</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 ${
                activeTab === 'admin' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              Players · Grants · Ban / Kick
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-version"
            onClick={() => setActiveTab('version')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal ${
              activeTab === 'version'
                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-600'
            }`}
          >
            <div>Version Publish</div>
            <div
              className={`hidden md:block text-[10px] mt-0.5 font-mono-num ${
                activeTab === 'version' ? 'text-stone-800' : 'text-stone-500'
              }`}
            >
              {formatVersionBadge(studioState.versionState.currentVersion)}
            </div>
          </button>

          <button
            type="button"
            data-testid="dev-tab-bad"
            onClick={() => setActiveTab('bad')}
            className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap md:whitespace-normal animate-pulse ${
              activeTab === 'bad'
                ? 'bg-red-600 border-red-300 text-white shadow-[0_0_20px_rgba(239,68,68,0.85)]'
                : 'bg-red-700/85 hover:bg-red-600 border-red-400 text-white shadow-[0_0_16px_rgba(239,68,68,0.65)]'
            }`}
          >
            <div>Bad</div>
            <div className="hidden md:block text-[10px] mt-0.5 text-red-100/90">
              Resets · Wipe · Backups
            </div>
          </button>

          <div className="shrink-0 flex items-center gap-1 md:block md:mt-2 md:pt-2 md:border-t md:border-stone-800 md:space-y-1">
            <input
              type="file"
              ref={brksInputRef}
              onChange={handleBrksFileSelected}
              accept=".brks,.json"
              className="hidden"
            />
            <div className="flex md:grid md:grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="import-brks-btn"
                disabled={importingBrks}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  brksInputRef.current?.click();
                }}
                className="py-1.5 px-2 text-[10px] font-display font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded cursor-pointer disabled:opacity-50 text-center whitespace-nowrap md:truncate shadow"
              >
                {importingBrks ? 'Importing…' : '📁 Import .brks'}
              </button>
              <button
                type="button"
                data-testid="export-brks-btn"
                onClick={(e) => void handleExportBrks(e)}
                className="py-1.5 px-2 text-[10px] font-display font-bold bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded cursor-pointer text-center whitespace-nowrap md:truncate shadow"
              >
                📤 Export .brks
              </button>
            </div>
            {importBrksBanner && (
              <p className="hidden md:block text-[9px] text-amber-300 leading-tight mt-1 px-0.5">{importBrksBanner}</p>
            )}
          </div>

          {activeTab === 'modelling' && (
            <div className="shrink-0 flex items-center gap-1 md:block md:mt-2 md:pt-2 md:border-t md:border-stone-800 md:space-y-1">
              <div className="hidden md:block text-[9px] font-mono-num uppercase tracking-wider text-stone-500 px-1">
                Modelling Tools
              </div>
              <button
                type="button"
                data-testid="dev-open-new-bike-popup"
                onClick={() => {
                  setModellingSubMode('bike');
                  setCenterPopup((p) => (p === 'new-bike' ? 'none' : 'new-bike'));
                }}
                className="shrink-0 md:w-full text-left px-2 py-1.5 text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-800 rounded-md text-amber-300 cursor-pointer whitespace-nowrap md:whitespace-normal"
              >
                + New Bike (Chassis)
              </button>
              <button
                type="button"
                data-testid="dev-open-import-popup"
                onClick={() =>
                  setCenterPopup((p) => {
                    if (p === 'import-part') return 'none';
                    setModellingSubMode('bike');
                    if (selectedTarget.kind === 'slot') {
                      setImportSlot(selectedTarget.slot);
                    }
                    return 'import-part';
                  })
                }
                className="shrink-0 md:w-full text-left px-2 py-1.5 text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-800 rounded-md text-sky-300 cursor-pointer whitespace-nowrap md:whitespace-normal"
              >
                + Import GLB / OBJ
              </button>
              <button
                type="button"
                data-testid="dev-open-wheelsets-submode"
                onClick={() => {
                  setCenterPopup('none');
                  setModellingSubMode((m) => (m === 'wheelsets' ? 'bike' : 'wheelsets'));
                }}
                className={`shrink-0 md:w-full text-left px-2 py-1.5 text-[11px] font-semibold border rounded-md cursor-pointer whitespace-nowrap md:whitespace-normal ${
                  modellingSubMode === 'wheelsets'
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-stone-950 hover:bg-stone-800 border-stone-800 text-emerald-300'
                }`}
              >
                Wheelsets ({(studioState.customWheelsets ?? []).length})
              </button>
              <button
                type="button"
                data-testid="dev-open-bike-list"
                onClick={() => {
                  setModellingSubMode('bike');
                  setCenterPopup((p) => (p === 'bike-list' ? 'none' : 'bike-list'));
                }}
                className="shrink-0 md:w-full text-left px-2 py-1.5 text-[11px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-800 rounded-md text-stone-200 cursor-pointer whitespace-nowrap md:whitespace-normal"
              >
                Edit In-Game / Saved Bike ({stockBikeSeeds.length + studioState.customBikes.length})
              </button>
            </div>
          )}
        </aside>

        {/* MIDDLE WORKSPACE & RIGHT SIDEBAR */}
        {activeTab === 'mapstudio' ? (
          <MapBuildingStudio
            authToken={authToken ?? ''}
            secondCode={secondCode}
            studioState={studioState}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
            onExit={() => setActiveTab('modelling')}
          />
        ) : activeTab === 'hdri' ? (
          <DevHdriStudioPanel
            studioState={studioState}
            authHeaders={authHeaders}
            uploadRawAssetInChunks={uploadRawAssetInChunks}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
          />
        ) : activeTab === 'admin' ? (
          <DevAdminPanel
            authHeaders={authHeaders}
            studioState={studioState}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
            onAccountUpdated={onAdminSelfUpdated}
          />
        ) : activeTab === 'autorig' ? (
          <DevStudioAutoRigPanel
            studioState={studioState}
            authHeaders={authHeaders}
            uploadRawAssetInChunks={uploadRawAssetInChunks}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
          />
        ) : activeTab === 'typography' ? (
          <DevStudioTypographyPanel
            studioState={studioState}
            authHeaders={authHeaders}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
          />
        ) : activeTab === 'earnings' ? (
          <DevStudioEarningsPanel
            studioState={studioState}
            authHeaders={authHeaders}
            onStudioStateSync={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
          />
        ) : activeTab === 'bad' ? (
          <DevStudioBadTab
            authToken={authToken ?? ''}
            secondCode={secondCode}
            maintenanceState={maintenanceState ?? createDefaultMaintenanceState()}
            cloudAdminConnected={cloudAdminConnected}
            onMaintenanceStateChange={(next) => onMaintenanceStateChange?.(next)}
            onStudioDataReplaced={(nextStudio, nextPublic) => {
              setStudioState(nextStudio);
              onStudioStateSync(nextStudio, nextPublic);
            }}
            onWipeCloudMeshes={onWipeCloudMeshes}
            onClearLocalCache={onClearLocalCache}
            onPlayersChanged={onPlayersChanged}
          />
        ) : (
          <>
            {/* MIDDLE WORKSPACE: Open Canvas / Center Popups */}
            <section
              className={`relative min-w-0 flex flex-col bg-stone-950 overflow-hidden ${
                is3DTab
                  ? 'h-44 sm:h-52 md:h-auto md:flex-1 md:min-h-0 shrink-0'
                  : 'flex-1 min-h-0'
              }`}
            >
          {is3DTab && (
            <>
              <div ref={viewportRef} data-testid="dev-modelling-viewport" className="w-full h-full" />

              {activeTab === 'modelling' && modellingSubMode === 'wheelsets' && (
                <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
                  <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => setShowStandPreview((v) => !v)}
                      className={`px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                        showStandPreview
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-stone-900/90 border-stone-700 text-stone-400'
                      }`}
                    >
                      {showStandPreview ? 'Stand Preview: ON' : 'Stand Preview: OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const b = sceneBundleRef.current;
                        if (!b) return;
                        b.camera.position.set(-1.38, 0.88, 1.38);
                        b.orbit.target.set(0, 0.54, -0.05);
                        b.orbit.update();
                        b.requestRender();
                      }}
                      className="px-2 py-1 text-[10px] font-semibold rounded-md bg-stone-900/90 border border-stone-700 text-stone-200 hover:bg-stone-800 cursor-pointer"
                    >
                      Center View
                    </button>
                    <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                      <span className="text-amber-300 font-semibold">Spin</span>
                      <input
                        type="range"
                        aria-label="Wheelset Crank Spin Degrees"
                        min={0}
                        max={360}
                        step={5}
                        value={crankSpinDeg}
                        onChange={(e) => setCrankSpinDeg(Number(e.target.value))}
                        className="w-16 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono-num w-8 text-right">{crankSpinDeg}°</span>
                    </div>
                  </div>
                  <div className="px-2.5 py-1 text-[10px] bg-stone-900/90 border border-amber-500/40 text-amber-200 rounded-md pointer-events-auto">
                    Cog excluded from custom wheels — click &amp; drag Rear Cog manually
                  </div>
                </div>
              )}

              {activeTab === 'modelling' && modellingSubMode === 'wheelsets' && wsBanner && (
                <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900/95 border border-amber-500/50 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                  <span>{wsBanner}</span>
                  <button
                    type="button"
                    onClick={() => setWsBanner(null)}
                    className="text-stone-400 hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {activeTab === 'sprinting' && (
                <>
                  <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
                    <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                      <button
                        type="button"
                        data-testid="sprint-preview-toggle-play"
                        onClick={() => setSprintPreviewPlaying((v) => !v)}
                        className={`px-2.5 py-1 text-[10px] font-bold rounded-md border cursor-pointer ${
                          sprintPreviewPlaying
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                            : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        }`}
                      >
                        {sprintPreviewPlaying ? '⏸ Pause Sprint' : '▶ Play Sprint'}
                      </button>

                      {selectedSprintFrameKey === DEV_SPRINT_DEFAULT_FRAME_KEY ? (
                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                          {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setSprintPreviewChassis(ch)}
                              className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                                sprintPreviewChassis === ch
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'text-stone-300 hover:bg-stone-800'
                              }`}
                            >
                              {ch.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-2.5 py-1 text-[10px] font-bold bg-stone-900/90 border border-stone-700 text-amber-300 rounded-md whitespace-nowrap shrink-0">
                          {selectedSprintTarget?.label ?? selectedSprintFrameKey} ·{' '}
                          {sprintPreviewChassis.toUpperCase()}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowSprintRigHandles((v) => !v)}
                        className={`px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                          showSprintRigHandles
                            ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                            : 'bg-stone-900/90 border-stone-700 text-stone-400'
                        }`}
                      >
                        {showSprintRigHandles ? 'Rig Handles: ON' : 'Rig Handles: OFF'}
                      </button>

                      <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                        <button
                          type="button"
                          data-testid="sprint-gizmo-translate"
                          title="Move selected rig offset point"
                          onClick={() => setSprintGizmoMode('translate')}
                          className={`px-2 py-1 text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                            sprintGizmoMode === 'translate'
                              ? 'bg-amber-400 text-stone-950 font-bold'
                              : 'text-stone-300 hover:bg-stone-800'
                          }`}
                        >
                          Move
                        </button>
                        <button
                          type="button"
                          data-testid="sprint-gizmo-rotate-head"
                          onClick={() => {
                            setSprintSelectedPoint('head');
                            setSprintGizmoMode('rotate');
                            setShowSprintRigHandles(true);
                          }}
                          className={`px-2 py-1 text-[10px] font-semibold border-l border-stone-700 cursor-pointer whitespace-nowrap ${
                            sprintSelectedPoint === 'head' && sprintGizmoMode === 'rotate'
                              ? 'bg-yellow-300 text-stone-950 font-bold'
                              : 'text-yellow-200 hover:bg-stone-800'
                          }`}
                        >
                          Rotate Head
                        </button>
                      </div>

                      <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-1.55, 1.02, 1.45);
                            b.orbit.target.set(0, 0.78, -0.05);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 cursor-pointer"
                        >
                          3/4
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-2.25, 0.92, -0.05);
                            b.orbit.target.set(0, 0.82, -0.05);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer"
                        >
                          Side
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(0, 1.05, -2.05);
                            b.orbit.target.set(0, 0.82, -0.1);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer"
                        >
                          Front
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-0.01, 2.6, 0.15);
                            b.orbit.target.set(0, 0.78, -0.08);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer"
                        >
                          Top
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                        <span className="text-amber-300 font-semibold">Cadence</span>
                        <input
                          type="range"
                          aria-label="Sprint Preview Cadence RPM"
                          min={40}
                          max={160}
                          step={2}
                          value={sprintPreviewCadenceRpm}
                          onChange={(e) => setSprintPreviewCadenceRpm(Number(e.target.value))}
                          className="w-16 accent-amber-400 cursor-pointer"
                        />
                        <span className="font-mono-num w-11 text-right">{sprintPreviewCadenceRpm} rpm</span>
                      </div>

                      <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                        <span className="text-cyan-300 font-semibold">Sprint</span>
                        <input
                          type="range"
                          aria-label="Sprint Blend Amount"
                          min={0}
                          max={1}
                          step={0.05}
                          value={sprintPreviewAmount}
                          onChange={(e) => setSprintPreviewAmount(Number(e.target.value))}
                          className="w-14 accent-cyan-400 cursor-pointer"
                        />
                        <span className="font-mono-num w-8 text-right">
                          {Math.round(sprintPreviewAmount * 100)}%
                        </span>
                      </div>

                      {!sprintPreviewPlaying && (
                        <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                          <span className="text-amber-300 font-semibold">Phase</span>
                          <input
                            type="range"
                            aria-label="Sprint Crank Phase Degrees"
                            min={0}
                            max={360}
                            step={5}
                            value={sprintCyclePhaseDeg}
                            onChange={(e) => setSprintCyclePhaseDeg(Number(e.target.value))}
                            className="w-16 accent-amber-400 cursor-pointer"
                          />
                          <span className="font-mono-num w-8 text-right">{sprintCyclePhaseDeg}°</span>
                        </div>
                      )}
                    </div>

                    <div className="px-2.5 py-1 text-[10px] bg-stone-900/90 border border-sky-500/40 text-sky-200 rounded-md pointer-events-auto">
                      Drag handles to position · Select Head → Rotate Head for Pitch/Yaw/Roll · Mirror {sprintDraft.mirrorBilateral ? 'ON' : 'OFF'}
                    </div>
                  </div>

                  {sprintBanner && (
                    <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900/95 border border-amber-500/50 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                      <span>{sprintBanner}</span>
                      <button
                        type="button"
                        onClick={() => setSprintBanner(null)}
                        className="text-stone-400 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'character' && (
                <>
                  <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
                    <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                      <button
                        type="button"
                        data-testid="character-pedal-toggle"
                        onClick={() => setCharPedalPlaying((v) => !v)}
                        className={`px-2.5 py-1 text-[10px] font-bold rounded-md border cursor-pointer whitespace-nowrap shrink-0 ${
                          charPedalPlaying
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                            : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        }`}
                      >
                        {charPedalPlaying ? 'Pause Cranks' : 'Pedal Cranks'}
                      </button>

                      {selectedCharFrameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY ? (
                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                          {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setCharChassis(ch)}
                              className={`px-2 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                                charChassis === ch
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'text-stone-300 hover:bg-stone-800'
                              }`}
                            >
                              {ch.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-2.5 py-1 text-[10px] font-bold bg-stone-900/90 border border-stone-700 text-amber-300 rounded-md whitespace-nowrap shrink-0">
                          {selectedCharTarget?.label ?? selectedCharFrameKey} ·{' '}
                          {charChassis.toUpperCase()}
                        </div>
                      )}

                      <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                        {(
                          [
                            { id: 'seated', label: 'Seated' },
                            { id: 'sprint', label: 'Sprint' },
                            { id: 'aero', label: 'Aero' },
                            { id: 'skid', label: 'Skid' },
                            { id: 'stop', label: 'Stopped' },
                          ] as const
                        ).map((pm, idx) => (
                          <button
                            key={pm.id}
                            type="button"
                            data-testid={`character-pose-${pm.id}`}
                            onClick={() => setCharPoseMode(pm.id)}
                            className={`px-2 py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                              idx > 0 ? 'border-l border-stone-700' : ''
                            } ${
                              charPoseMode === pm.id
                                ? 'bg-amber-400 text-stone-950 font-bold'
                                : 'text-stone-200 hover:bg-stone-800'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900/90">
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-2.15, 0.95, 0.05);
                            b.orbit.target.set(0, 0.85, -0.05);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Side
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-1.35, 1.08, -1.55);
                            b.orbit.target.set(0, 0.85, -0.08);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Front 3/4
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-1.45, 1.05, 1.45);
                            b.orbit.target.set(0, 0.84, -0.05);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Rear 3/4
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const b = sceneBundleRef.current;
                            if (!b) return;
                            b.camera.position.set(-0.78, 1.24, -0.68);
                            b.orbit.target.set(0, 0.95, -0.18);
                            b.orbit.update();
                            b.requestRender();
                          }}
                          className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Cockpit
                        </button>
                      </div>
                    </div>
                  </div>

                  {charBanner && (
                    <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900/95 border border-amber-500/50 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                      <span>{charBanner}</span>
                      <button
                        type="button"
                        onClick={() => setCharBanner(null)}
                        className="text-stone-400 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'camera' && (() => {
                const pipW = Math.max(120, Math.round(cameraViewportSize.w * 0.36));
                const pipH = Math.max(84, Math.round(pipW * (9 / 16)));
                const pipPad = 12;
                const showPipFrame =
                  cameraViewLayout === 'pip' &&
                  cameraViewportSize.w > pipW + pipPad * 2 &&
                  cameraViewportSize.h > pipH + pipPad * 2;
                return (
                  <>
                    <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
                      <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                          {(
                            [
                              { id: 'firstperson', label: 'First Person' },
                              { id: 'chest', label: 'Chest Mount' },
                            ] as const
                          ).map((item, idx) => (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`camera-target-${item.id}`}
                              onClick={() => setCameraTarget(item.id)}
                              className={`px-2 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                                idx > 0 ? 'border-l border-stone-700' : ''
                              } ${
                                cameraTarget === item.id
                                  ? item.id === 'chest'
                                    ? 'bg-emerald-400 text-stone-950'
                                    : 'bg-sky-400 text-stone-950'
                                  : 'text-stone-300 hover:bg-stone-800'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                          {(
                            [
                              { id: 'translate', label: 'Move Gizmo' },
                              { id: 'rotate', label: 'Rotate Gizmo' },
                            ] as const
                          ).map((gm, idx) => (
                            <button
                              key={gm.id}
                              type="button"
                              data-testid={`camera-gizmo-${gm.id}`}
                              onClick={() => setCameraGizmoMode(gm.id)}
                              className={`px-2 py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                idx > 0 ? 'border-l border-stone-700' : ''
                              } ${
                                cameraGizmoMode === gm.id
                                  ? 'bg-amber-400 text-stone-950 font-bold'
                                  : 'text-stone-300 hover:bg-stone-800'
                              }`}
                            >
                              {gm.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                          {(
                            [
                              { id: 'pip', label: 'Split PiP' },
                              { id: 'pov-only', label: 'In-Cam Only' },
                              { id: 'rig-only', label: 'On-Bike Only' },
                            ] as const
                          ).map((vl, idx) => (
                            <button
                              key={vl.id}
                              type="button"
                              data-testid={`camera-layout-${vl.id}`}
                              onClick={() => setCameraViewLayout(vl.id)}
                              className={`px-2 py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                idx > 0 ? 'border-l border-stone-700' : ''
                              } ${
                                cameraViewLayout === vl.id
                                  ? 'bg-amber-400 text-stone-950 font-bold'
                                  : 'text-stone-200 hover:bg-stone-800'
                              }`}
                            >
                              {vl.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                          {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setCameraChassis(ch)}
                              className={`px-2 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                                cameraChassis === ch
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'text-stone-300 hover:bg-stone-800'
                              }`}
                            >
                              {ch.toUpperCase()}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                          {(
                            [
                              { id: 'seated', label: 'Seated' },
                              { id: 'sprint', label: 'Sprint' },
                              { id: 'aero', label: 'Aero' },
                            ] as const
                          ).map((pm, idx) => (
                            <button
                              key={pm.id}
                              type="button"
                              data-testid={`camera-pose-${pm.id}`}
                              onClick={() => setCameraPoseMode(pm.id)}
                              className={`px-2 py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                idx > 0 ? 'border-l border-stone-700' : ''
                              } ${
                                cameraPoseMode === pm.id
                                  ? 'bg-amber-400 text-stone-950 font-bold'
                                  : 'text-stone-200 hover:bg-stone-800'
                              }`}
                            >
                              {pm.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          data-testid="camera-pedal-toggle"
                          onClick={() => setCameraPedalPlaying((v) => !v)}
                          className={`px-2 py-1 text-[10px] font-bold rounded-md border cursor-pointer whitespace-nowrap shrink-0 ${
                            cameraPedalPlaying
                              ? 'bg-emerald-950 border-emerald-500/70 text-emerald-200'
                              : 'bg-stone-900 border-amber-500/70 text-amber-200'
                          }`}
                        >
                          {cameraPedalPlaying ? 'Pause' : 'Pedal'}
                        </button>

                        {cameraViewLayout !== 'pov-only' && (
                          <div className="flex items-center rounded-md overflow-hidden border border-stone-700 bg-stone-900">
                            <button
                              type="button"
                              onClick={() => {
                                const b = sceneBundleRef.current;
                                if (!b) return;
                                b.camera.position.set(-1.35, 1.38, -0.55);
                                b.orbit.target.set(0, 1.15, -0.15);
                                b.orbit.update();
                                b.requestRender();
                              }}
                              className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Head / Chest
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const b = sceneBundleRef.current;
                                if (!b) return;
                                b.camera.position.set(-2.1, 1.05, 0.05);
                                b.orbit.target.set(0, 0.95, -0.12);
                                b.orbit.update();
                                b.requestRender();
                              }}
                              className="px-2 py-1 text-[10px] font-semibold text-stone-200 hover:bg-stone-800 border-l border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Side
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {showPipFrame && (
                      <div
                        data-testid="camera-pip-frame"
                        style={{
                          right: `${pipPad}px`,
                          bottom: `${pipPad}px`,
                          width: `${pipW}px`,
                          height: `${pipH}px`,
                        }}
                        className={`absolute pointer-events-none rounded-md border-2 ${
                          cameraTarget === 'chest' ? 'border-emerald-400' : 'border-sky-400'
                        }`}
                      >
                        <div
                          className={`px-1.5 py-0.5 text-[9px] font-mono-num uppercase tracking-wider font-bold inline-block rounded-br ${
                            cameraTarget === 'chest'
                              ? 'bg-emerald-400 text-stone-950'
                              : 'bg-sky-400 text-stone-950'
                          }`}
                        >
                          {cameraTarget === 'chest' ? 'In-Cam · Chest' : 'In-Cam · 1st Person'} (Arms &amp; Legs Only)
                        </div>
                      </div>
                    )}

                    {cameraViewLayout === 'pov-only' && (
                      <div className="absolute bottom-3 left-3 pointer-events-none px-2 py-1 rounded border border-sky-400 bg-stone-950 text-[10px] font-mono-num text-sky-200">
                        {cameraTarget === 'chest' ? 'In-Cam · Chest' : 'In-Cam · 1st Person'} · Head &amp; Torso Hidden
                      </div>
                    )}

                    {cameraBanner && (
                      <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900 border border-amber-500/60 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                        <span>{cameraBanner}</span>
                        <button
                          type="button"
                          onClick={() => setCameraBanner(null)}
                          className="text-stone-400 hover:text-white cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}

              {activeTab === 'biketune' && (
                <>
                  <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2.5 py-1.5 bg-stone-900/92 border border-stone-700 rounded-lg pointer-events-auto">
                      <div className="text-[11px] font-bold text-amber-300">
                        {tunableFrames.find((f) => f.frameKey === selectedTuneFrameKey)?.label ??
                          selectedTuneFrameKey}
                      </div>
                      <div className="text-[10px] font-mono-num text-stone-300">
                        {tuneWeightKg.toFixed(1)} kg · Accel ×{tuneAccelFactor.toFixed(2)} · Hop{' '}
                        {tuneHopHeightM.toFixed(2)} m · Wheelie {Math.round(tuneWheelieAngleDeg)}°
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 pointer-events-auto">
                      <button
                        type="button"
                        data-testid="biketune-preview-wheelie-btn"
                        onClick={() => setTunePreviewWheelie((v) => !v)}
                        className={`px-2.5 py-1 text-[10px] font-semibold rounded-md border cursor-pointer transition-colors ${
                          tunePreviewWheelie
                            ? 'bg-orange-400 border-orange-300 text-stone-950 font-bold'
                            : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
                        }`}
                      >
                        {tunePreviewWheelie
                          ? `Wheelie Pose (${Math.round(tuneWheelieAngleDeg)}°)`
                          : 'Preview Wheelie'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const b = sceneBundleRef.current;
                          if (!b) return;
                          b.camera.position.set(-1.38, 0.88, 1.38);
                          b.orbit.target.set(0, 0.54, -0.05);
                          b.orbit.update();
                          b.requestRender();
                        }}
                        className="px-2.5 py-1 text-[10px] font-semibold rounded-md bg-stone-900/90 border border-stone-700 text-stone-200 hover:bg-stone-800 cursor-pointer"
                      >
                        Center View
                      </button>
                    </div>
                  </div>
                  {tuneBanner && (
                    <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900/95 border border-amber-500/50 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                      <span>{tuneBanner}</span>
                      <button
                        type="button"
                        onClick={() => setTuneBanner(null)}
                        className="text-stone-400 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'modelling' && (
              <>
              {/* Uncluttered top-left quick controls (Bike & Parts sub-mode) */}
              {modellingSubMode === 'bike' && (
              <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1.5 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setShowChassisGuides((v) => !v)}
                  className={`px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                    showChassisGuides
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-stone-900/90 border-stone-700 text-stone-400'
                  }`}
                >
                  {showChassisGuides ? 'Guides: Fork & Chainring ON' : 'Guides: OFF'}
                </button>
                <button
                  type="button"
                  data-testid="dev-toggle-stand-preview"
                  onClick={() => setShowStandPreview((v) => !v)}
                  className={`px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                    showStandPreview
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-stone-900/90 border-stone-700 text-stone-400'
                  }`}
                >
                  {showStandPreview ? 'Stand Preview: ON' : 'Stand Preview: OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const b = sceneBundleRef.current;
                    if (!b) return;
                    b.camera.position.set(-1.38, 0.88, 1.38);
                    b.orbit.target.set(0, 0.54, -0.05);
                    b.orbit.update();
                    b.requestRender();
                  }}
                  className="px-2 py-1 text-[10px] font-semibold rounded-md bg-stone-900/90 border border-stone-700 text-stone-200 hover:bg-stone-800 cursor-pointer"
                >
                  Center View
                </button>
                <span className="px-2 py-1 text-[10px] font-mono-num bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                  Chassis: {draftBike.chassis.toUpperCase()}
                </span>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                  <span className="text-amber-300 font-semibold">Stand Angle</span>
                  <input
                    type="range"
                    aria-label="Stand Angle Quick Slider"
                    min={-45}
                    max={45}
                    step={0.5}
                    value={draftBike.fitment.standPitch ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setDraftBike((prev) => ({
                        ...prev,
                        fitment: { ...prev.fitment, standPitch: val },
                      }));
                    }}
                    className="w-16 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono-num w-9 text-right">
                    {(draftBike.fitment.standPitch ?? 0).toFixed(1)}°
                  </span>
                  {(draftBike.fitment.standPitch ?? 0) !== 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftBike((prev) => ({
                          ...prev,
                          fitment: { ...prev.fitment, standPitch: 0 },
                        }))
                      }
                      className="text-stone-400 hover:text-white cursor-pointer"
                    >
                      0
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                  <span className="text-cyan-300 font-semibold">Steer</span>
                  <input
                    type="range"
                    aria-label="Steer Test Degrees"
                    min={-45}
                    max={45}
                    step={1}
                    value={steerTestDeg}
                    onChange={(e) => setSteerTestDeg(Number(e.target.value))}
                    className="w-16 accent-cyan-400 cursor-pointer"
                  />
                  <span className="font-mono-num w-8 text-right">{steerTestDeg}°</span>
                  {steerTestDeg !== 0 && (
                    <button
                      type="button"
                      onClick={() => setSteerTestDeg(0)}
                      className="text-stone-400 hover:text-white cursor-pointer"
                    >
                      0
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] bg-stone-900/90 border border-stone-800 rounded-md text-stone-300">
                  <span className="text-amber-300 font-semibold">Crank</span>
                  <input
                    type="range"
                    aria-label="Crank Spin Degrees"
                    min={0}
                    max={360}
                    step={5}
                    value={crankSpinDeg}
                    onChange={(e) => setCrankSpinDeg(Number(e.target.value))}
                    className="w-16 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono-num w-8 text-right">{crankSpinDeg}°</span>
                </div>
              </div>
              )}

              {modellingSubMode === 'bike' && modellingBanner && (
                <div className="absolute bottom-2 left-2 right-2 max-w-lg mx-auto px-3 py-1.5 text-[11px] bg-stone-900/95 border border-amber-500/50 text-amber-200 rounded-lg shadow-lg flex items-center justify-between gap-2">
                  <span>{modellingBanner}</span>
                  <button
                    type="button"
                    onClick={() => setModellingBanner(null)}
                    className="text-stone-400 hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Center Popup: New Bike + Chassis Selector */}
              {centerPopup === 'new-bike' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-stone-950/70">
                  <form
                    onSubmit={handleCreateNewBike}
                    className="w-full max-w-sm bg-stone-900 border border-amber-500/50 rounded-xl p-4 shadow-2xl space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-stone-100">
                        New Bike Prototype
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCenterPopup('none')}
                        className="text-xs text-stone-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-400 mb-1">Bike Name</label>
                      <input
                        type="text"
                        value={newBikeName}
                        onChange={(e) => setNewBikeName(e.target.value)}
                        placeholder={newBikeChassis === 'mtb' ? 'e.g. Custom Carbon XC' : 'e.g. Track Pursuit Pro'}
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-stone-400 mb-1">
                        Chassis Type (Required)
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setNewBikeChassis(ch)}
                            className={`py-2 px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                              newBikeChassis === ch
                                ? 'bg-amber-400 border-amber-300 text-stone-950'
                                : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            {ch === 'fixie' ? 'Fixie Chassis' : 'MTB Chassis'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-lg cursor-pointer"
                    >
                      Create &amp; Load in 3D Space
                    </button>
                  </form>
                </div>
              )}

              {/* Center Popup: GLB / GLTF / OBJ Importer */}
              {centerPopup === 'import-part' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-stone-950/70">
                  <div className="w-full max-w-sm bg-stone-900 border border-sky-500/50 rounded-xl p-4 shadow-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-stone-100">
                        Import 3D Model (.GLB / .GLTF / .OBJ)
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCenterPopup('none')}
                        className="text-xs text-stone-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] text-stone-400 mb-1">
                        Target Bike Slot
                      </label>
                      <select
                        value={importSlot}
                        onChange={(e) => {
                          const nextSlot = e.target.value as DevImportedPartSlot;
                          setImportSlot(nextSlot);
                          if (nextSlot === 'pedals') {
                            setImportDuplicatePedalSides(true);
                          } else if (nextSlot === 'leftPedal' || nextSlot === 'rightPedal') {
                            setImportDuplicatePedalSides(false);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded-md text-stone-100"
                      >
                        {IMPORT_SLOT_OPTIONS.map((opt) => (
                          <option key={opt.slot} value={opt.slot}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {(importSlot === 'frontWheel' || importSlot === 'rearWheel') && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-amber-500/10 border border-amber-400/40 text-[10px] text-amber-200">
                          <span>Importing a reusable shop Wheelset Pair?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCenterPopup('none');
                              setModellingSubMode('wheelsets');
                            }}
                            className="px-2 py-0.5 font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded cursor-pointer shrink-0"
                          >
                            Open Wheelsets
                          </button>
                        </div>
                      )}
                      {isPedalImportedSlot(importSlot) && (
                        <div className="mt-2 p-2 rounded-lg bg-emerald-950/35 border border-emerald-500/40 space-y-1.5">
                          <label className="flex items-center gap-2 text-xs text-emerald-100 cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="import-duplicate-pedal-sides"
                              checked={importDuplicatePedalSides}
                              onChange={(e) => setImportDuplicatePedalSides(e.target.checked)}
                              className="accent-emerald-400"
                            />
                            <span>Duplicate onto both L &amp; R sides (as 1 part)</span>
                          </label>
                          {importDuplicatePedalSides && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-emerald-300/90">
                                Opposite side orientation
                              </span>
                              <select
                                data-testid="import-pedal-opposite-mode"
                                value={importPedalOppositeMode}
                                onChange={(e) =>
                                  setImportPedalOppositeMode(e.target.value as DevOppositeSideMode)
                                }
                                className="px-2 py-1 text-[11px] bg-stone-950 border border-stone-700 rounded text-emerald-100"
                              >
                                <option value="mirrorX">Mirror X (Left ↔ Right)</option>
                                <option value="rotateY180">Flip 180° Y (No Mirror)</option>
                                <option value="exact">Exact Copy</option>
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importReplaceStock}
                        onChange={(e) => setImportReplaceStock(e.target.checked)}
                        className="accent-amber-400"
                      />
                      <span>Replace stock geometry in this slot</span>
                    </label>

                    <div>
                      <label
                        htmlFor="import-part-price-input"
                        className="block text-[11px] text-stone-400 mb-1"
                      >
                        Shop Price (₱) when promoted to Customization Catalog
                      </label>
                      <input
                        id="import-part-price-input"
                        data-testid="import-part-price-input"
                        type="number"
                        min={0}
                        step={50}
                        value={importPartPrice}
                        onChange={(e) => setImportPartPrice(normalizeCatalogPrice(e.target.value, 0))}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-stone-950 border border-stone-700 rounded-md text-stone-100"
                      />
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".glb,.gltf,.obj"
                      className="hidden"
                      onChange={handleImportModelFile}
                    />

                    {importError && (
                      <div className="text-[11px] text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded px-2.5 py-1.5">
                        {importError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={() => {
                        beginFullscreenPopupGuard();
                        fileInputRef.current?.click();
                      }}
                      className="w-full py-2 text-xs font-display font-bold bg-sky-400 hover:bg-sky-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
                    >
                      {importBusy ? 'Parsing 3D File…' : 'Choose .GLB / .GLTF / .OBJ File'}
                    </button>
                  </div>
                </div>
              )}

              {/* Center Popup: In-Game Stock Bikes + Saved Studio Bikes */}
              {centerPopup === 'bike-list' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-stone-950/70">
                  <div className="w-full max-w-lg max-h-[80dvh] flex flex-col bg-stone-900 border border-stone-700 rounded-xl p-4 shadow-2xl">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-display text-sm font-bold text-stone-100">
                        Select Bike to Model or Modify
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCenterPopup('none')}
                        className="text-xs text-stone-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                          In-Game Stock Bikes ({stockBikeSeeds.length})
                        </div>
                        {stockBikeSeeds.map((seed) => {
                          const override = studioState.stockBikeOverrides?.[seed.id];
                          const active =
                            draftBike.isStockOverride && draftBike.baseFramesetId === seed.id;
                          return (
                            <div
                              key={seed.id}
                              className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${
                                active
                                  ? 'bg-stone-950 border-sky-400/70'
                                  : 'bg-stone-950 border-stone-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-stone-100 truncate">
                                    {override?.name || seed.name}
                                  </span>
                                  {override && (
                                    <span className="px-1 py-0.5 text-[9px] font-bold uppercase rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 shrink-0">
                                      MODIFIED
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-stone-400 truncate flex items-center gap-1.5">
                                  <span>{seed.chassis.toUpperCase()} · Stock ID: {seed.id}</span>
                                  <span className="font-mono-num text-amber-300 font-bold">
                                    {formatCatalogPrice(
                                      resolveCatalogItemPrice(stagedPricing, `bike:${seed.id}`, override?.price)
                                    )}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`dev-load-stock-${seed.id}`}
                                  onClick={() => handleLoadStockBike(seed.id)}
                                  className="px-2 py-1 text-[10px] font-bold bg-sky-400 hover:bg-sky-300 text-stone-950 rounded cursor-pointer"
                                >
                                  Edit
                                </button>
                                {override && (
                                  <button
                                    type="button"
                                    data-testid={`dev-reset-stock-${seed.id}`}
                                    onClick={() => void handleResetStockBikeOverride(seed.id)}
                                    className="px-2 py-1 text-[10px] font-semibold bg-stone-800 hover:bg-rose-600 text-stone-200 hover:text-white rounded cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-stone-800">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Studio Custom Bikes ({studioState.customBikes.length})
                        </div>
                        {studioState.customBikes.length === 0 ? (
                          <p className="text-xs text-stone-400 py-2 text-center">
                            No Studio custom bikes saved yet. Click + New Bike to create one.
                          </p>
                        ) : (
                          studioState.customBikes.map((b) => {
                            const entry = stagedAvailability[`bike:dev:${b.id}`];
                            const devOn = entry ? entry.dev : b.available;
                            const playersOn = entry ? entry.players : b.available;
                            return (
                              <div
                                key={b.id}
                                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-stone-950 border border-stone-800"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-stone-100 truncate">
                                    {b.name}
                                  </div>
                                  <div className="text-[10px] text-stone-400 flex items-center gap-1.5 flex-wrap">
                                    <span>{b.chassis.toUpperCase()}</span>
                                    <span>·</span>
                                    <span className="font-mono-num text-amber-300 font-bold">
                                      {formatCatalogPrice(
                                        resolveCatalogItemPrice(stagedPricing, `bike:dev:${b.id}`, b.price)
                                      )}
                                    </span>
                                    <span>·</span>
                                    <span
                                      className={
                                        devOn ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'
                                      }
                                    >
                                      DEV:{devOn ? 'ON' : 'OFF'}
                                    </span>
                                    <span
                                      className={
                                        playersOn
                                          ? 'text-emerald-400 font-bold'
                                          : 'text-rose-400 font-bold'
                                      }
                                    >
                                      PLAYERS:{playersOn ? 'ON' : 'OFF'}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    data-testid={`dev-load-custom-${b.id}`}
                                    onClick={() => {
                                      setDraftBike(cloneDevCustomBikeSpec(b));
                                      setSelectedTarget({ kind: 'slot', slot: 'frame' });
                                      setModellingSubMode('bike');
                                      setCenterPopup('none');
                                    }}
                                    className="px-2 py-1 text-[10px] font-bold bg-amber-400 text-stone-950 rounded cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSavedDevBike(b.id)}
                                    className="px-2 py-1 text-[10px] font-semibold bg-stone-800 hover:bg-rose-600 text-stone-300 hover:text-white rounded cursor-pointer"
                                  >
                                    Del
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              </>
              )}
            </>
          )}

          {activeTab === 'availability' && (
            <div className="flex-1 flex flex-col min-h-0 p-3 space-y-2.5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'all', label: `All (${catalogItems.length})` },
                      { id: 'menus', label: 'Customizer Tabs & Bikes' },
                      { id: 'bike', label: 'Bikes' },
                      { id: 'part', label: 'Parts' },
                      { id: 'feature', label: 'Features' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAvailFilter(f.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                        availFilter === f.id
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={availSearch}
                  onChange={(e) => setAvailSearch(e.target.value)}
                  placeholder="Filter bikes, parts, features…"
                  className="w-64 sm:w-72 px-2.5 py-1 text-xs bg-stone-900 border border-stone-700 rounded-md text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 content-start pr-1">
                {filteredAvailItems.map((item) => {
                  const isChecked = selectedAvailIds.has(item.id);
                  const audienceBadge =
                    item.availableForDev && item.availableForPlayers
                      ? { label: 'Dev + Players', cls: 'bg-emerald-500/20 text-emerald-300' }
                      : item.availableForDev
                      ? { label: 'Dev Only', cls: 'bg-amber-500/20 text-amber-300' }
                      : item.availableForPlayers
                      ? { label: 'Players Only', cls: 'bg-sky-500/20 text-sky-300' }
                      : { label: 'Unavailable', cls: 'bg-rose-500/20 text-rose-300' };
                  const cardBorder =
                    item.availableForDev && item.availableForPlayers
                      ? 'bg-stone-900/90 border-emerald-500/40'
                      : !item.availableForDev && !item.availableForPlayers
                      ? 'bg-stone-900/70 border-rose-500/45'
                      : 'bg-stone-900/85 border-amber-500/45';

                  return (
                    <div
                      key={item.id}
                      data-avail-item={item.id}
                      className={`p-2.5 rounded-xl border flex flex-col justify-between gap-2 ${cardBorder}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap mb-0.5">
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-stone-800 text-stone-300">
                              {item.kind} · {item.category}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded ${audienceBadge.cls}`}
                            >
                              {audienceBadge.label}
                            </span>
                            {item.isDevCustom && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-400/20 text-amber-300">
                                Studio Bike
                              </span>
                            )}
                            {item.isStockModified && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-sky-500/20 text-sky-300">
                                Modified Stock
                              </span>
                            )}
                            {item.kind !== 'feature' && (
                              <span
                                className={`px-1.5 py-0.5 text-[9px] font-mono-num font-bold rounded ${
                                  item.price <= 0
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-amber-400/20 text-amber-200'
                                }`}
                              >
                                {formatCatalogPrice(item.price)}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-stone-100 truncate">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-stone-400 truncate">
                            {item.subtitle}
                          </div>
                        </div>

                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name}`}
                          checked={isChecked}
                          onChange={() => {
                            setSelectedAvailIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            });
                          }}
                          className="w-4 h-4 accent-amber-400 cursor-pointer shrink-0 mt-0.5"
                        />
                      </div>

                      {/* Audience-Scoped Availability Buttons: Dev vs Players */}
                      <div className="space-y-1 pt-1.5 border-t border-stone-800/80">
                        <div className="grid grid-cols-[46px_1fr_1fr] items-center gap-1">
                          <span className="text-[9px] font-bold uppercase text-amber-300">
                            Dev
                          </span>
                          <button
                            type="button"
                            data-testid={`avail-dev-green-${item.id}`}
                            onClick={() => setItemAudienceAvail(item.id, 'dev', true)}
                            className={`py-1 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                              item.availableForDev
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-emerald-500/50 hover:text-emerald-300'
                            }`}
                          >
                            Available
                          </button>
                          <button
                            type="button"
                            data-testid={`avail-dev-red-${item.id}`}
                            onClick={() => setItemAudienceAvail(item.id, 'dev', false)}
                            className={`py-1 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                              !item.availableForDev
                                ? 'bg-rose-600 border-rose-400 text-white'
                                : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-rose-500/50 hover:text-rose-300'
                            }`}
                          >
                            Unavailable
                          </button>
                        </div>

                        <div className="grid grid-cols-[46px_1fr_1fr] items-center gap-1">
                          <span className="text-[9px] font-bold uppercase text-sky-300">
                            Players
                          </span>
                          <button
                            type="button"
                            data-testid={`avail-players-green-${item.id}`}
                            onClick={() => setItemAudienceAvail(item.id, 'players', true)}
                            className={`py-1 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                              item.availableForPlayers
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-emerald-500/50 hover:text-emerald-300'
                            }`}
                          >
                            Available
                          </button>
                          <button
                            type="button"
                            data-testid={`avail-players-red-${item.id}`}
                            onClick={() => setItemAudienceAvail(item.id, 'players', false)}
                            className={`py-1 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                              !item.availableForPlayers
                                ? 'bg-rose-600 border-rose-400 text-white'
                                : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-rose-500/50 hover:text-rose-300'
                            }`}
                          >
                            Unavailable
                          </button>
                        </div>

                        {item.kind !== 'feature' && (
                          <div className="grid grid-cols-[46px_1fr_auto] items-center gap-1 pt-0.5">
                            <span className="text-[9px] font-bold uppercase text-amber-300">
                              Price ₱
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={50}
                              data-testid={`price-input-${item.id}`}
                              aria-label={`Price for ${item.name}`}
                              value={item.price}
                              onChange={(e) => setItemPrice(item.id, e.target.value)}
                              className="w-full px-2 py-0.5 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
                            />
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setItemPrice(item.id, 0)}
                                className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer ${
                                  item.price <= 0
                                    ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-300'
                                    : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-emerald-400 hover:text-emerald-300'
                                }`}
                              >
                                Free
                              </button>
                              {(() => {
                                const customPartEntry = (studioState.customParts ?? []).find(
                                  (cp) => getCustomPartCatalogId(cp) === item.id
                                );
                                if (!customPartEntry) return null;
                                return (
                                  <button
                                    type="button"
                                    data-testid={`delete-custom-part-${customPartEntry.id}`}
                                    onClick={() => void handleDeleteCustomPart(customPartEntry.id)}
                                    className="px-1.5 py-0.5 text-[10px] font-bold rounded border border-rose-500/40 bg-rose-950/60 text-rose-300 hover:bg-rose-700 hover:text-white cursor-pointer"
                                  >
                                    Del
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                        {item.kind === 'bike' && (() => {
                          const stockVal = stagedStockLimits[item.id] ?? item.stockLimit ?? 0;
                          const stockInfo = getItemStockInfo(
                            item.id,
                            stockVal > 0 ? { [item.id]: stockVal } : {},
                            stagedClaimedPreview
                          );
                          const rawClaimed = Math.max(0, Math.floor(Number(studioState.stockClaimed?.[item.id]) || 0));
                          const resetPending = resetStockClaimIds.has(item.id);
                          return (
                            <div className="space-y-1 pt-0.5">
                              <div className="grid grid-cols-[46px_1fr_auto] items-center gap-1">
                                <span className="text-[9px] font-bold uppercase text-rose-300">
                                  Stock
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  data-testid={`stock-limit-input-${item.id}`}
                                  aria-label={`Limited stock for ${item.name}`}
                                  value={stockVal}
                                  onChange={(e) => setItemStockLimit(item.id, e.target.value)}
                                  className="w-full px-2 py-0.5 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => setItemStockLimit(item.id, 0)}
                                  className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer ${
                                    stockVal <= 0
                                      ? 'bg-stone-800 border-stone-600 text-stone-200'
                                      : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-100'
                                  }`}
                                >
                                  Unlim
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-1 text-[9px] font-mono-num">
                                <span
                                  className={
                                    stockInfo.soldOut
                                      ? 'text-rose-400 font-bold'
                                      : stockInfo.isLimited
                                      ? 'text-amber-300 font-semibold'
                                      : 'text-stone-500'
                                  }
                                >
                                  {stockInfo.isLimited
                                    ? stockInfo.soldOut
                                      ? `LIMITED · SOLD OUT (${stockInfo.claimed}/${stockInfo.limit})`
                                      : `LIMITED · ${stockInfo.remaining}/${stockInfo.limit} left`
                                    : 'Unlimited stock (0 = no cap)'}
                                </span>
                                {rawClaimed > 0 && (
                                  <button
                                    type="button"
                                    data-testid={`stock-reset-claims-${item.id}`}
                                    onClick={() => toggleResetStockClaim(item.id)}
                                    className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                                      resetPending
                                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                                        : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {resetPending ? 'Reset Pending' : `Reset Claims (${rawClaimed})`}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'version' && (
            <div className="flex-1 flex flex-col min-h-0 p-4 overflow-y-auto space-y-3">
              <div className="bg-stone-900 border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono-num uppercase tracking-wider text-amber-400">
                    Current Live Game Version
                  </div>
                  <div
                    data-testid="dev-current-version"
                    className="font-display text-2xl sm:text-3xl font-bold text-stone-100 mt-0.5"
                  >
                    {formatVersionBadge(studioState.versionState.currentVersion)}
                  </div>
                </div>
                <div className="text-right text-xs text-stone-400">
                  <div>Total Releases: {studioState.versionState.releases.length}</div>
                  <div className="text-[11px] font-mono-num">
                    Last updated {new Date(studioState.updatedAt).toLocaleTimeString()}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                  Release News &amp; Update Notes
                </h3>
                {studioState.versionState.releases.map((rel) => (
                  <div
                    key={rel.id}
                    className="bg-stone-900/90 border border-stone-800 rounded-xl p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-mono-num font-bold rounded ${
                            rel.bumpType === 'major'
                              ? 'bg-amber-400 text-stone-950'
                              : rel.bumpType === 'minor'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-stone-800 text-stone-200'
                          }`}
                        >
                          {formatVersionBadge(rel.version)}
                        </span>
                        <span className="text-xs font-bold text-stone-100">{rel.title}</span>
                      </div>
                      <span className="text-[10px] font-mono-num text-stone-500">
                        {new Date(rel.publishedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-stone-300">
                      {rel.notes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'artworks' && (
            <div className="flex-1 flex flex-col min-h-0 p-4 overflow-y-auto space-y-4">
              <div>
                <h3 className="text-sm font-display font-bold text-stone-100">
                  Background Artworks &amp; Posters Studio
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Add and remove background imagery, posters, and key art for the title menu and loading screens.
                </p>
              </div>

              {artBanner && (
                <div className="bg-amber-950/70 border border-amber-500/50 rounded-xl p-3 text-xs text-amber-200">
                  {artBanner}
                </div>
              )}

              {/* Add New Artwork(s) Form */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setArtDragOver(true);
                }}
                onDragLeave={() => setArtDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setArtDragOver(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    void enqueueArtworkFiles(e.dataTransfer.files);
                  }
                }}
                className={`bg-stone-900 border rounded-xl p-4 space-y-3 transition-colors ${
                  artDragOver ? 'border-amber-400 bg-amber-950/20' : 'border-stone-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Add Artworks (Single or Batch Upload)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      ref={artworkFileInputRef}
                      onChange={handleArtworkFileSelected}
                      accept="image/*"
                      multiple
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        beginFullscreenPopupGuard();
                        artworkFileInputRef.current?.click();
                      }}
                      className="px-3 py-1.5 bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 font-semibold text-xs rounded-lg border border-amber-400/40 cursor-pointer whitespace-nowrap"
                    >
                      + Choose Multiple Images…
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-stone-400">
                  Select or drag &amp; drop multiple image files at once, or paste one or more image URLs (one per line).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-stone-300">Title / Name (for URL or default)</span>
                    <input
                      type="text"
                      value={newArtName}
                      onChange={(e) => setNewArtName(e.target.value)}
                      placeholder="e.g. Neon Midnight Pursuit"
                      className="mt-1 w-full bg-stone-950 border border-stone-800 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-stone-300">Default Subtitle / Tagline</span>
                    <input
                      type="text"
                      value={newArtSubtitle}
                      onChange={(e) => setNewArtSubtitle(e.target.value)}
                      placeholder="e.g. Fixed-Gear Night Alleycat Speed"
                      className="mt-1 w-full bg-stone-950 border border-stone-800 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-stone-300">Image URL(s) (optional, one per line)</span>
                  <div className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={newArtPath}
                      onChange={(e) => setNewArtPath(e.target.value)}
                      placeholder="https://... or /assets/..."
                      className="flex-1 bg-stone-950 border border-stone-800 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-400 font-mono-num resize-y"
                    />
                    <button
                      type="button"
                      disabled={!newArtPath.trim()}
                      onClick={handleAddUrlToQueue}
                      className="px-3 py-2 bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 font-semibold text-xs rounded-lg border border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Queue URL(s)
                    </button>
                  </div>
                </div>

                {pendingArtworks.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-stone-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-200">
                        Upload Queue ({pendingArtworks.length} ready)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingArtworks([])}
                        className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        Clear Queue
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                      {pendingArtworks.map((item) => (
                        <div
                          key={item.localId}
                          className="bg-stone-950 border border-stone-800 rounded-lg p-2 flex gap-2.5 items-start"
                        >
                          <img
                            src={item.path}
                            alt={item.name}
                            className="w-16 h-16 rounded object-cover shrink-0 border border-stone-800 bg-stone-900"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPendingArtworks((prev) =>
                                  prev.map((p) =>
                                    p.localId === item.localId ? { ...p, name: val } : p
                                  )
                                );
                              }}
                              placeholder="Artwork Title"
                              className="w-full bg-stone-900 border border-stone-800 rounded px-2 py-1 text-[11px] text-stone-100 focus:outline-none focus:border-amber-400"
                            />
                            <input
                              type="text"
                              value={item.subtitle}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPendingArtworks((prev) =>
                                  prev.map((p) =>
                                    p.localId === item.localId ? { ...p, subtitle: val } : p
                                  )
                                );
                              }}
                              placeholder="Subtitle"
                              className="w-full bg-stone-900 border border-stone-800 rounded px-2 py-1 text-[10px] text-stone-300 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingArtworks((prev) =>
                                prev.filter((p) => p.localId !== item.localId)
                              )
                            }
                            aria-label="Remove from queue"
                            className="px-1.5 py-0.5 text-xs font-bold text-stone-400 hover:text-rose-400 cursor-pointer shrink-0"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {newArtPath && pendingArtworks.length === 0 && !newArtPath.includes('\n') && (
                  <div className="w-full h-32 rounded-lg overflow-hidden border border-stone-800 bg-stone-950">
                    <img src={newArtPath} alt="Preview" className="w-full h-full object-cover object-center" />
                  </div>
                )}

                <button
                  type="button"
                  disabled={artSaving || (pendingArtworks.length === 0 && !newArtPath.trim())}
                  onClick={() => void handleSaveCustomArtwork()}
                  className="w-full py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-stone-950 font-display font-bold text-xs rounded-lg cursor-pointer transition-colors"
                >
                  {artSaving
                    ? 'Saving Artworks…'
                    : pendingArtworks.length > 0
                    ? `Publish & Add ${pendingArtworks.length + (newArtPath.trim() ? newArtPath.trim().split(/\r?\n/).filter(Boolean).length : 0)} Artwork${pendingArtworks.length + (newArtPath.trim() ? 1 : 0) === 1 ? '' : 's'}`
                    : 'Publish & Add Artwork'}
                </button>
              </div>

              {/* List of Current Artworks */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-400">
                  Active Artworks ({GAME_ARTWORKS.length} built-in · {(studioState.customArtworks ?? []).length} custom)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {GAME_ARTWORKS.map((art) => (
                    <div key={art.id} className="bg-stone-900 border border-stone-800 rounded-xl overflow-hidden flex flex-col">
                      <div className="h-28 w-full bg-stone-950 overflow-hidden relative">
                        <img src={art.path} alt={art.name} className="w-full h-full object-cover object-center" />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono-num font-bold text-amber-300 uppercase">
                          Built-in
                        </span>
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="font-bold text-xs text-stone-100">{art.name}</div>
                          <div className="text-[11px] text-stone-400 mt-0.5">{art.subtitle}</div>
                        </div>
                      </div>
                    </div>
                  ))}

                  {(studioState.customArtworks ?? []).map((art) => (
                    <div key={art.id} className="bg-stone-900 border border-amber-500/40 rounded-xl overflow-hidden flex flex-col">
                      <div className="h-28 w-full bg-stone-950 overflow-hidden relative">
                        <img src={art.path} alt={art.name} className="w-full h-full object-cover object-center" />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-amber-400 text-stone-950 text-[10px] font-mono-num font-bold uppercase">
                          Custom
                        </span>
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                        <div>
                          <div className="font-bold text-xs text-stone-100">{art.name}</div>
                          <div className="text-[11px] text-stone-400 mt-0.5">{art.subtitle}</div>
                        </div>
                        <button
                          type="button"
                          disabled={artSaving}
                          onClick={() => void handleDeleteCustomArtwork(art.id)}
                          className="w-full py-1.5 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 font-semibold text-[11px] rounded-lg cursor-pointer transition-colors"
                        >
                          Remove Artwork
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT SIDEBAR: Context-Sensitive Transform, Compatibility & Batch Controls */}
        <aside className="w-full md:w-72 lg:w-80 flex-1 md:flex-none shrink-0 bg-stone-900/95 border-t md:border-t-0 md:border-l border-stone-800 flex flex-col min-h-0 overflow-hidden">
          {activeTab === 'modelling' && (
            <div className="px-2.5 py-2 border-b border-stone-800 bg-stone-950/90 shrink-0 grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="dev-modelling-mode-bike"
                onClick={() => setModellingSubMode('bike')}
                className={`py-1.5 px-2 text-[10px] font-bold rounded-md border cursor-pointer transition-colors ${
                  modellingSubMode === 'bike'
                    ? 'bg-amber-400 border-amber-300 text-stone-950'
                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
                }`}
              >
                Bike &amp; Parts
              </button>
              <button
                type="button"
                data-testid="dev-modelling-mode-wheelsets"
                onClick={() => setModellingSubMode('wheelsets')}
                className={`py-1.5 px-2 text-[10px] font-bold rounded-md border cursor-pointer transition-colors ${
                  modellingSubMode === 'wheelsets'
                    ? 'bg-amber-400 border-amber-300 text-stone-950'
                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600'
                }`}
              >
                Wheelsets ({(studioState.customWheelsets ?? []).length})
              </button>
            </div>
          )}

          {activeTab === 'modelling' && modellingSubMode === 'bike' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
              {/* Bike Identity & Chassis */}
              <div className="space-y-1.5 pb-2 border-b border-stone-800">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Bike &amp; Chassis
                  </span>
                  <div className="flex items-center gap-1">
                    {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        disabled={Boolean(draftBike.isStockOverride)}
                        onClick={() =>
                          setDraftBike((prev) => ({
                            ...prev,
                            chassis: ch,
                            baseFramesetId: ch === 'mtb' ? 'elves-nandor' : 'tsunami-snm100',
                          }))
                        }
                        className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                          draftBike.isStockOverride ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                          draftBike.chassis === ch
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-950 border-stone-700 text-stone-300'
                        }`}
                      >
                        {ch.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                {draftBike.isStockOverride && (
                  <div className="px-2 py-1 text-[10px] font-semibold rounded bg-sky-500/15 border border-sky-500/40 text-sky-300">
                    In-Game Stock Bike · {draftBike.baseFramesetId}
                  </div>
                )}
                <input
                  type="text"
                  value={draftBike.name}
                  maxLength={48}
                  onChange={(e) => setDraftBike((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Bike Name"
                  className="w-full px-2 py-1 text-xs bg-stone-950 border border-stone-700 rounded text-stone-100"
                />
                <div className="flex items-center gap-2 text-[10px] text-stone-400">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <span>Frame</span>
                    <input
                      type="color"
                      value={draftBike.frameColor}
                      onChange={(e) =>
                        setDraftBike((prev) => ({ ...prev, frameColor: e.target.value }))
                      }
                      className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={draftBike.accentColor}
                      onChange={(e) =>
                        setDraftBike((prev) => ({ ...prev, accentColor: e.target.value }))
                      }
                      className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                    />
                  </label>
                </div>
                {(() => {
                  const activeBikeCatalogId = draftBike.isStockOverride
                    ? `bike:${draftBike.baseFramesetId}`
                    : `bike:dev:${draftBike.id}`;
                  const activePrice = resolveCatalogItemPrice(
                    stagedPricing,
                    activeBikeCatalogId,
                    draftBike.price
                  );
                  return (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                        Price (₱)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        data-testid="dev-modelling-bike-price"
                        value={activePrice}
                        onChange={(e) => setItemPrice(activeBikeCatalogId, e.target.value)}
                        className="flex-1 min-w-0 px-2 py-0.5 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => setItemPrice(activeBikeCatalogId, 0)}
                        className="px-1.5 py-0.5 text-[10px] font-bold bg-stone-950 hover:bg-emerald-700 border border-stone-700 text-stone-300 hover:text-white rounded cursor-pointer shrink-0"
                      >
                        Free
                      </button>
                      <span className="text-[10px] font-mono-num font-bold text-amber-300 shrink-0">
                        {formatCatalogPrice(activePrice)}
                      </span>
                    </div>
                  );
                })()}
                <div className="space-y-2 pt-1.5 border-t border-stone-800">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Stand &amp; Ground Placement
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="dev-snap-tires-ground"
                        onClick={() => {
                          const b = sceneBundleRef.current;
                          if (!b?.bike) return;
                          const geo =
                            draftBike.chassis === 'mtb'
                              ? getMtbFrameGeometry(
                                  previewBikeConfig.mtbFrameset,
                                  previewBikeConfig.mtbWheelSize
                                )
                              : getFixieFrameGeometry(
                                  previewBikeConfig.frameset === 'custom'
                                    ? undefined
                                    : previewBikeConfig.frameset
                                );
                          const fit = draftBike.fitment;
                          const metrics = measureBuiltBikeTireMetrics(b.bike, {
                            axleY: geo.axleY,
                            frontAxleZ: geo.frontAxleZ + (fit.frontWheelZ ?? 0),
                            rearAxleZ: geo.rearAxleZ + (fit.rearWheelZ ?? 0),
                            frontWheelOffsetY: fit.frontWheelY ?? 0,
                            rearWheelOffsetY: fit.rearWheelY ?? 0,
                            rearWheelOffsetX: fit.rearWheelX ?? 0,
                          });
                          const standLiftM = showStandPreview ? 0.028 : 0;
                          const mount = solveStandMountTransform({
                            axleY: geo.axleY,
                            frontAxleZ: metrics.frontAxleZ,
                            rearAxleZ: metrics.rearAxleZ,
                            frontTireBottomY: metrics.frontTireBottomY,
                            rearTireBottomY: metrics.rearTireBottomY,
                            frontTireRadius: metrics.frontTireRadius,
                            rearTireRadius: metrics.rearTireRadius,
                            surfaceY: 0,
                            standLiftM,
                          });
                          const nextPitch = Number(
                            THREE.MathUtils.radToDeg(mount.pitchRad).toFixed(1)
                          );
                          const nextGroundOffset = Number(
                            (standLiftM - metrics.rearTireBottomY).toFixed(3)
                          );
                          setDraftBike((prev) => ({
                            ...prev,
                            fitment: {
                              ...prev.fitment,
                              standPitch: Math.max(-45, Math.min(45, nextPitch)),
                              groundOffset: Math.max(-0.5, Math.min(0.5, nextGroundOffset)),
                            },
                          }));
                        }}
                        className="px-1.5 py-0.5 text-[9px] font-semibold bg-emerald-800/80 hover:bg-emerald-700 rounded text-emerald-100 cursor-pointer"
                      >
                        Snap Tires
                      </button>
                      {((draftBike.fitment.standPitch ?? 0) !== 0 ||
                        (draftBike.fitment.groundOffset ?? 0) !== 0) && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftBike((prev) => ({
                              ...prev,
                              fitment: { ...prev.fitment, standPitch: 0, groundOffset: 0 },
                            }))
                          }
                          className="px-1.5 py-0.5 text-[9px] font-semibold bg-stone-800 hover:bg-stone-700 rounded text-stone-300 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Rear-Wheel Stand Pivot Angle Slider + Number Input */}
                  <div className="bg-stone-950 border border-stone-800 rounded px-2 py-1.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] text-stone-300 font-semibold">
                        Stand Angle (Rear Pivot)
                      </span>
                      <div className="flex items-center gap-1">
                        <PrecisionNumberInput
                          ariaLabel="Stand Pitch"
                          value={draftBike.fitment.standPitch ?? 0}
                          min={-45}
                          max={45}
                          step={0.5}
                          onChange={(v) =>
                            setDraftBike((prev) => ({
                              ...prev,
                              fitment: { ...prev.fitment, standPitch: v },
                            }))
                          }
                          className="w-14 bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-right text-[10px] font-mono-num text-amber-300 focus:outline-none focus:border-amber-400"
                        />
                        <span className="text-[9px] text-stone-500">°</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Stand Pitch Slider"
                      data-testid="dev-stand-pitch-slider"
                      min={-45}
                      max={45}
                      step={0.5}
                      value={draftBike.fitment.standPitch ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraftBike((prev) => ({
                          ...prev,
                          fitment: { ...prev.fitment, standPitch: val },
                        }));
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  {/* Ground Offset Slider + Number Input */}
                  <div className="bg-stone-950 border border-stone-800 rounded px-2 py-1.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] text-stone-300 font-semibold">
                        Ground Offset (Y)
                      </span>
                      <div className="flex items-center gap-1">
                        <PrecisionNumberInput
                          ariaLabel="Ground Offset"
                          value={draftBike.fitment.groundOffset ?? 0}
                          min={-0.5}
                          max={0.5}
                          step={0.005}
                          onChange={(v) =>
                            setDraftBike((prev) => ({
                              ...prev,
                              fitment: { ...prev.fitment, groundOffset: v },
                            }))
                          }
                          className="w-14 bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-right text-[10px] font-mono-num text-stone-100 focus:outline-none focus:border-amber-400"
                        />
                        <span className="text-[9px] text-stone-500">m</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Ground Offset Slider"
                      data-testid="dev-ground-offset-slider"
                      min={-0.5}
                      max={0.5}
                      step={0.005}
                      value={draftBike.fitment.groundOffset ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraftBike((prev) => ({
                          ...prev,
                          fitment: { ...prev.fitment, groundOffset: val },
                        }));
                      }}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Part / Pivot / Imported Asset Selector */}
              <div className="space-y-1.5 pb-2 border-b border-stone-800">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Select Part to Transform
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(draftBike.chassis === 'mtb'
                    ? [...BASE_SLOT_OPTIONS, ...MTB_EXTRA_SLOT_OPTIONS]
                    : BASE_SLOT_OPTIONS
                  ).map((opt) => {
                    const active =
                      selectedTarget.kind === 'slot' && selectedTarget.slot === opt.slot;
                    const isDeleted = (draftBike.deletedParts ?? []).includes(`slot:${opt.slot}`);
                    return (
                      <div key={opt.slot} className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`dev-select-slot-${opt.slot}`}
                          onClick={() => setSelectedTarget({ kind: 'slot', slot: opt.slot })}
                          className={`flex-1 min-w-0 px-1.5 py-1 text-[10px] font-semibold rounded-l border text-left truncate cursor-pointer ${
                            active
                              ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                              : isDeleted
                              ? 'bg-stone-950/50 border-rose-900/60 text-stone-500 line-through'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                        <button
                          type="button"
                          data-testid={`dev-toggle-delete-slot-${opt.slot}`}
                          title={isDeleted ? `Restore ${opt.label}` : `Delete ${opt.label}`}
                          onClick={() => toggleDeletedPartKey(`slot:${opt.slot}`)}
                          className={`px-1.5 py-1 text-[10px] font-bold rounded-r border cursor-pointer ${
                            isDeleted
                              ? 'bg-emerald-900/60 border-emerald-600 text-emerald-200 hover:bg-emerald-700'
                              : 'bg-stone-950 border-stone-800 text-rose-400 hover:bg-rose-700 hover:text-white'
                          }`}
                        >
                          {isDeleted ? '↺' : '✕'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Moveable Fork Steering Pivot + Extra Deletable Chain */}
                <div className="space-y-1 pt-1">
                  <button
                    type="button"
                    data-testid="dev-select-fork-pivot"
                    onClick={() => setSelectedTarget({ kind: 'forkPivot' })}
                    className={`w-full px-2 py-1 text-[10px] font-bold rounded border flex items-center justify-between cursor-pointer ${
                      selectedTarget.kind === 'forkPivot'
                        ? 'bg-cyan-400 border-cyan-300 text-stone-950'
                        : 'bg-stone-950 border-cyan-800/70 text-cyan-300 hover:border-cyan-500'
                    }`}
                  >
                    <span>Fork Steering Pivot</span>
                    <span className="text-[9px] font-mono-num opacity-80">Turn Origin</span>
                  </button>

                  <div className="flex flex-wrap gap-1">
                    {([{ key: 'slot:chain', label: 'Chain' }] as const).map((extra) => {
                      const isDeleted = (draftBike.deletedParts ?? []).includes(extra.key);
                      return (
                        <button
                          key={extra.key}
                          type="button"
                          data-testid={`dev-toggle-delete-${extra.key}`}
                          onClick={() => toggleDeletedPartKey(extra.key)}
                          className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                            isDeleted
                              ? 'bg-rose-950/70 border-rose-500/60 text-rose-300 line-through'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-rose-500/60'
                          }`}
                        >
                          {isDeleted ? `Restore ${extra.label}` : `Del ${extra.label}`}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="dev-toggle-disable-stem"
                      title="Hide stock & catalog stems and remove the Stem tab for bikes with built-in stems"
                      onClick={() =>
                        setDraftBike((prev) => ({
                          ...prev,
                          disableStem: !prev.disableStem || undefined,
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                        draftBike.disableStem
                          ? 'bg-rose-950/80 border-rose-500/70 text-rose-200'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-amber-500/60'
                      }`}
                    >
                      {draftBike.disableStem ? 'Stem: Disabled (Enable)' : 'Disable Stem (Built-in)'}
                    </button>
                    <button
                      type="button"
                      data-testid="dev-toggle-disable-handlebar"
                      title="Hide stock & catalog handlebars and remove the Handlebars tab for bikes with built-in bars"
                      onClick={() =>
                        setDraftBike((prev) => ({
                          ...prev,
                          disableHandlebar: !prev.disableHandlebar || undefined,
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                        draftBike.disableHandlebar
                          ? 'bg-rose-950/80 border-rose-500/70 text-rose-200'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-amber-500/60'
                      }`}
                    >
                      {draftBike.disableHandlebar
                        ? 'Handlebar: Disabled (Enable)'
                        : 'Disable Handlebar (Built-in)'}
                    </button>
                    <button
                      type="button"
                      data-testid="dev-toggle-disable-finish"
                      title="Hide the Finish tab in the customization menu for this bike"
                      onClick={() =>
                        setDraftBike((prev) => ({
                          ...prev,
                          disableFinish: !prev.disableFinish || undefined,
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                        draftBike.disableFinish
                          ? 'bg-rose-950/80 border-rose-500/70 text-rose-200'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-amber-500/60'
                      }`}
                    >
                      {draftBike.disableFinish
                        ? 'Finish Tab: Disabled (Enable)'
                        : 'Disable Finish Tab'}
                    </button>
                    <button
                      type="button"
                      data-testid="dev-toggle-disable-frame-colors"
                      title="Hide frame color swatches on the Frames and Finish tabs for this bike"
                      onClick={() =>
                        setDraftBike((prev) => ({
                          ...prev,
                          disableFrameColors: !prev.disableFrameColors || undefined,
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                        draftBike.disableFrameColors
                          ? 'bg-rose-950/80 border-rose-500/70 text-rose-200'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-amber-500/60'
                      }`}
                    >
                      {draftBike.disableFrameColors
                        ? 'Frame Colors: Disabled (Enable)'
                        : 'Disable Frame Colors'}
                    </button>
                  </div>

                  {lastClickedSubMesh && (
                    <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-stone-950 border border-stone-700 text-[10px]">
                      <span className="truncate text-stone-300">
                        Piece: <strong className="text-amber-300">{lastClickedSubMesh.label}</strong>
                      </span>
                      <button
                        type="button"
                        data-testid="dev-delete-clicked-mesh"
                        onClick={() => toggleDeletedPartKey(lastClickedSubMesh.key)}
                        className="px-1.5 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-white text-[9px] font-bold shrink-0 cursor-pointer"
                      >
                        {(draftBike.deletedParts ?? []).includes(lastClickedSubMesh.key)
                          ? 'Restore'
                          : 'Delete'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Levers, Shifter & Move/Rotate Cable Endpoints (MTB) */}
                {draftBike.chassis === 'mtb' && (
                  <div className="space-y-1.5 pt-1.5 border-t border-stone-800/80">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        Levers, Shifter &amp; Cables
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftBike((prev) => {
                            const resetFit = { ...prev.fitment };
                            for (const opt of CABLE_END_OPTIONS) {
                              const rec = resetFit as unknown as Record<string, number>;
                              rec[`${opt.key}X`] = 0;
                              rec[`${opt.key}Y`] = 0;
                              rec[`${opt.key}Z`] = 0;
                              rec[`${opt.key}RotX`] = 0;
                              rec[`${opt.key}RotY`] = 0;
                              rec[`${opt.key}RotZ`] = 0;
                            }
                            return { ...prev, fitment: resetFit };
                          });
                        }}
                        className="px-1.5 py-0.5 text-[9px] font-semibold bg-stone-800 hover:bg-stone-700 rounded text-stone-300 cursor-pointer"
                      >
                        Reset Cables
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {MTB_EXTRA_SLOT_OPTIONS.map((opt) => {
                        const active =
                          selectedTarget.kind === 'slot' && selectedTarget.slot === opt.slot;
                        return (
                          <button
                            key={opt.slot}
                            type="button"
                            onClick={() => setSelectedTarget({ kind: 'slot', slot: opt.slot })}
                            className={`px-1 py-1 text-[9px] font-bold rounded border truncate cursor-pointer ${
                              active
                                ? 'bg-amber-400 border-amber-300 text-stone-950'
                                : 'bg-stone-950 border-stone-800 text-stone-200 hover:border-stone-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {CABLE_END_OPTIONS.map((opt) => {
                        const active =
                          selectedTarget.kind === 'cableEnd' && selectedTarget.key === opt.key;
                        const isStart = opt.key.endsWith('Start');
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            data-testid={`dev-select-cable-${opt.key}`}
                            onClick={() => setSelectedTarget({ kind: 'cableEnd', key: opt.key })}
                            className={`px-1.5 py-1 text-[9px] font-semibold rounded border text-left truncate cursor-pointer flex items-center gap-1 ${
                              active
                                ? 'bg-emerald-400 border-emerald-300 text-stone-950 font-bold'
                                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-emerald-600/60'
                            }`}
                          >
                            <span
                              className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                active
                                  ? 'bg-stone-950'
                                  : isStart
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                              }`}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Imported Models + Separable / Moveable Sub-Meshes */}
                {draftBike.importedParts.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-stone-800/80" data-ready-tick={importedReadyTick}>
                    <div className="text-[10px] text-sky-300 font-semibold">
                      Imported Models &amp; Group Meshes
                    </div>
                    {draftBike.importedParts.map((p) => {
                      const activeRoot =
                        selectedTarget.kind === 'imported' && selectedTarget.partId === p.id;
                      const subNodes = getDevImportedPartSubNodes(p.id);
                      const isExpanded = expandedImportedParts[p.id] ?? subNodes.length > 1;
                      const rootHidden = (draftBike.deletedParts ?? []).includes(`imported:${p.id}`);
                      return (
                        <div
                          key={p.id}
                          className="rounded border border-stone-800 bg-stone-950/90 overflow-hidden"
                        >
                          <div
                            className={`flex items-center justify-between gap-1 px-1.5 py-1 text-[10px] ${
                              activeRoot
                                ? 'bg-sky-500/25 text-sky-100'
                                : 'text-stone-300'
                            }`}
                          >
                            {subNodes.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedImportedParts((prev) => ({
                                    ...prev,
                                    [p.id]: !isExpanded,
                                  }))
                                }
                                className="px-1 text-sky-300 cursor-pointer shrink-0"
                                title="Toggle group sub-meshes"
                              >
                                {isExpanded ? '▾' : '▸'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedTarget({ kind: 'imported', partId: p.id })}
                              className={`flex-1 text-left truncate cursor-pointer font-semibold ${
                                rootHidden ? 'line-through text-stone-500' : ''
                              }`}
                            >
                              {p.name} ({p.slot})
                            </button>
                            <button
                              type="button"
                              title="Remove imported asset completely"
                              onClick={() => {
                                setDraftBike((prev) => ({
                                  ...prev,
                                  importedParts: prev.importedParts.filter((x) => x.id !== p.id),
                                }));
                                if (
                                  (selectedTarget.kind === 'imported' ||
                                    selectedTarget.kind === 'importedSub') &&
                                  selectedTarget.partId === p.id
                                ) {
                                  setSelectedTarget({ kind: 'slot', slot: 'frame' });
                                }
                              }}
                              className="text-rose-400 hover:text-rose-300 cursor-pointer px-1"
                            >
                              ✕
                            </button>
                          </div>

                          <div className="px-1.5 py-1 border-t border-stone-800/70 flex flex-wrap items-center gap-1.5 text-[9px] text-stone-300 bg-stone-950/60">
                            <select
                              aria-label={`Target slot for ${p.name}`}
                              data-testid={`dev-part-slot-${p.id}`}
                              value={p.slot}
                              onChange={(e) =>
                                updateImportedPartSlot(p.id, e.target.value as DevImportedPartSlot)
                              }
                              className="bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[9px] text-sky-200 max-w-[110px]"
                            >
                              {IMPORT_SLOT_OPTIONS.map((opt) => (
                                <option key={opt.slot} value={opt.slot}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <label className="flex items-center gap-1 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(p.replaceStockSlot)}
                                onChange={() => toggleImportedPartReplace(p.id)}
                                className="accent-amber-400"
                              />
                              <span className="text-stone-400">Replace</span>
                            </label>
                            {(p.slot !== 'frame' || p.catalogPartId) && (() => {
                              const linkedWs = p.catalogPartId
                                ? (studioState.customWheelsets ?? []).find((w) => w.id === p.catalogPartId)
                                : undefined;
                              const linkedPart = p.catalogPartId
                                ? (studioState.customParts ?? []).find((cp) => cp.id === p.catalogPartId)
                                : undefined;
                              const linkedCatId = linkedWs
                                ? getCustomWheelsetCatalogId(linkedWs)
                                : linkedPart
                                ? getCustomPartCatalogId(linkedPart)
                                : null;
                              const priceVal =
                                draftImportedPartPrices[p.id] ??
                                (linkedCatId ? stagedPricing[linkedCatId] : undefined) ??
                                linkedWs?.price ??
                                linkedPart?.price ??
                                0;
                              return (
                                <label className="flex items-center gap-1 text-[9px] text-amber-300">
                                  <span>₱</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={50}
                                    data-testid={`dev-part-price-${p.id}`}
                                    aria-label={`Catalog price for ${p.name}`}
                                    value={priceVal}
                                    onChange={(e) => {
                                      const nextVal = normalizeCatalogPrice(e.target.value, 0);
                                      setDraftImportedPartPrices((prev) => ({
                                        ...prev,
                                        [p.id]: nextVal,
                                      }));
                                      if (linkedCatId) {
                                        setItemPrice(linkedCatId, nextVal);
                                      }
                                    }}
                                    className="w-14 bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[9px] font-mono-num text-amber-200"
                                  />
                                </label>
                              );
                            })()}
                            {isPedalImportedSlot(p.slot) && (
                              <div className="ml-auto flex items-center gap-1">
                                <button
                                  type="button"
                                  data-testid={`dev-duplicate-pedal-${p.id}`}
                                  title="Duplicate this single pedal onto both left and right crank mounts as one unified part"
                                  onClick={() => togglePedalDuplicateBothSides(p.id)}
                                  className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                                    p.duplicateBothSides
                                      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 hover:bg-emerald-500/30'
                                      : 'bg-sky-950/70 hover:bg-sky-800 border-sky-700/70 text-sky-200'
                                  }`}
                                >
                                  {p.duplicateBothSides ? 'Both Sides: ON' : 'Duplicate Both Sides'}
                                </button>
                                {p.duplicateBothSides && (
                                  <select
                                    aria-label={`Opposite side orientation for ${p.name}`}
                                    data-testid={`dev-pedal-mirror-mode-${p.id}`}
                                    value={p.oppositeSideMode ?? 'mirrorX'}
                                    onChange={(e) =>
                                      updatePedalOppositeSideMode(
                                        p.id,
                                        e.target.value as DevOppositeSideMode
                                      )
                                    }
                                    className="bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[9px] text-emerald-200"
                                  >
                                    <option value="mirrorX">Mirror X</option>
                                    <option value="rotateY180">Flip 180° Y</option>
                                    <option value="exact">Exact</option>
                                  </select>
                                )}
                              </div>
                            )}
                          </div>

                          {isExpanded && subNodes.length > 0 && (
                            <div className="px-1.5 py-1 space-y-1 border-t border-stone-800/80 bg-stone-950 max-h-40 overflow-y-auto">
                              {subNodes.map((sn) => {
                                const subActive =
                                  selectedTarget.kind === 'importedSub' &&
                                  selectedTarget.partId === p.id &&
                                  selectedTarget.subNodeId === sn.subNodeId;
                                const subDel = (p.deletedSubParts ?? []).includes(sn.subNodeId);
                                const curSlot = p.subPartSlots?.[sn.subNodeId] ?? p.slot;
                                return (
                                  <div
                                    key={sn.subNodeId}
                                    className={`flex items-center gap-1 px-1 py-0.5 rounded border text-[9px] ${
                                      subActive
                                        ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                                        : 'border-stone-800/80 text-stone-300'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      data-testid={`dev-select-sub-${p.id}-${sn.subNodeId}`}
                                      onClick={() =>
                                        setSelectedTarget({
                                          kind: 'importedSub',
                                          partId: p.id,
                                          subNodeId: sn.subNodeId,
                                        })
                                      }
                                      className={`flex-1 min-w-0 text-left truncate cursor-pointer ${
                                        subDel ? 'line-through text-stone-500' : ''
                                      }`}
                                    >
                                      {sn.name}
                                    </button>
                                    <select
                                      aria-label={`Separate slot for ${sn.name}`}
                                      data-testid={`dev-slot-sub-${sn.subNodeId}`}
                                      value={curSlot}
                                      onChange={(e) =>
                                        updateImportedSubPartSlot(
                                          p.id,
                                          sn.subNodeId,
                                          e.target.value as DevImportedPartSlot
                                        )
                                      }
                                      className="bg-stone-900 border border-stone-700 rounded px-1 py-0.5 text-[9px] text-sky-200 max-w-[68px]"
                                    >
                                      {IMPORT_SLOT_OPTIONS.map((opt) => (
                                        <option key={opt.slot} value={opt.slot}>
                                          {opt.slot}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      data-testid={`dev-del-sub-${sn.subNodeId}`}
                                      title={subDel ? 'Restore sub-mesh' : 'Delete sub-mesh'}
                                      onClick={() =>
                                        toggleImportedSubPartDeleted(p.id, sn.subNodeId)
                                      }
                                      className={`px-1 py-0.5 rounded font-bold cursor-pointer ${
                                        subDel
                                          ? 'bg-emerald-800 text-emerald-200'
                                          : 'text-rose-400 hover:bg-rose-700 hover:text-white'
                                      }`}
                                    >
                                      {subDel ? '↺' : '✕'}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Deleted Parts & Sub-Meshes Recovery List */}
                {((draftBike.deletedParts?.length ?? 0) > 0 ||
                  draftBike.importedParts.some((p) => (p.deletedSubParts?.length ?? 0) > 0)) && (
                  <div className="p-1.5 rounded bg-rose-950/30 border border-rose-500/40 space-y-1">
                    <div className="flex items-center justify-between text-[9px] font-bold text-rose-300">
                      <span>Deleted Items</span>
                      <button
                        type="button"
                        data-testid="dev-restore-all-deleted"
                        onClick={() =>
                          setDraftBike((prev) => ({
                            ...prev,
                            deletedParts: [],
                            importedParts: prev.importedParts.map((ip) => ({
                              ...ip,
                              deletedSubParts: [],
                            })),
                          }))
                        }
                        className="text-emerald-300 hover:underline cursor-pointer"
                      >
                        Restore All
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                      {(draftBike.deletedParts ?? []).map((dk) => (
                        <button
                          key={dk}
                          type="button"
                          onClick={() => toggleDeletedPartKey(dk)}
                          className="px-1.5 py-0.5 text-[9px] rounded bg-stone-900 border border-stone-700 text-stone-200 hover:border-emerald-400 cursor-pointer"
                        >
                          {dk} ↺
                        </button>
                      ))}
                      {draftBike.importedParts.flatMap((ip) =>
                        (ip.deletedSubParts ?? []).map((snId) => (
                          <button
                            key={`${ip.id}:${snId}`}
                            type="button"
                            onClick={() => toggleImportedSubPartDeleted(ip.id, snId)}
                            className="px-1.5 py-0.5 text-[9px] rounded bg-stone-900 border border-stone-700 text-sky-200 hover:border-emerald-400 cursor-pointer"
                          >
                            {ip.name}:{snId} ↺
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Active In-Game Parts Preview Switcher */}
              <div className="space-y-1.5 pb-2 border-b border-stone-800">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                    Active Part Preview (In-Game)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(() => {
                    const customPartOptionsFor = (cat: DevCustomPartSpec['category']) =>
                      (studioState.customParts ?? [])
                        .filter(
                          (cp) =>
                            cp.category === cat &&
                            (cp.chassis === 'all' || cp.chassis === draftBike.chassis)
                        )
                        .map((cp) => ({ id: `custom:${cp.id}`, name: `${cp.name} (Custom)` }));
                    const rows =
                      draftBike.chassis === 'mtb'
                        ? [
                            {
                              label: 'Fork',
                              key: 'mtbFork' as const,
                              val: previewBikeConfig.mtbFork,
                              options: [
                                ...MTB_FORKS.map((f) => ({ id: f.id, name: f.name })),
                                ...customPartOptionsFor('fork'),
                              ],
                            },
                            {
                              label: 'Wheelset',
                              key: 'mtbWheelset' as const,
                              val: previewBikeConfig.mtbWheelset,
                              options: [
                                ...MTB_WHEELSETS.map((w) => ({ id: w.id, name: w.name })),
                                ...(studioState.customWheelsets ?? [])
                                  .filter((w) => w.chassis === 'mtb')
                                  .map((w) => ({ id: `custom:${w.id}`, name: `${w.name} (Custom)` })),
                              ],
                            },
                            {
                              label: 'Wheel Size',
                              key: 'mtbWheelSize' as const,
                              val: previewBikeConfig.mtbWheelSize,
                              options: MTB_WHEEL_SIZES.map((s) => ({ id: s.id, name: s.name })),
                            },
                            {
                              label: 'Crankset',
                              key: 'mtbCrankset' as const,
                              val: previewBikeConfig.mtbCrankset,
                              options: [
                                ...MTB_CRANKSETS.map((c) => ({ id: c.id, name: c.name })),
                                ...customPartOptionsFor('crankset'),
                              ],
                            },
                            {
                              label: 'Handlebar',
                              key: 'mtbHandlebar' as const,
                              val: previewBikeConfig.mtbHandlebar,
                              options: [
                                ...MTB_HANDLEBARS.map((h) => ({ id: h.id, name: h.name })),
                                ...customPartOptionsFor('handlebar'),
                              ],
                            },
                            {
                              label: 'Stem',
                              key: 'stem' as const,
                              val: previewBikeConfig.stem,
                              options: [
                                ...STEMS.map((s) => ({ id: s.id, name: s.name })),
                                ...customPartOptionsFor('stem'),
                              ],
                            },
                            {
                              label: 'Pedals',
                              key: 'pedalStyle' as const,
                              val: previewBikeConfig.pedalStyle,
                              options: [
                                ...PEDAL_STYLES.map((p) => ({ id: p.id, name: p.name })),
                                ...customPartOptionsFor('pedals'),
                              ],
                            },
                          ]
                        : [
                            {
                              label: 'Fork',
                              key: 'fixieFork' as const,
                              val: previewBikeConfig.fixieFork ?? 'stock',
                              options: [
                                { id: 'stock', name: 'Stock Fork' },
                                ...customPartOptionsFor('fork'),
                              ],
                            },
                            {
                              label: 'Wheelset',
                              key: 'wheelset' as const,
                              val: previewBikeConfig.wheelset,
                              options: [
                                ...WHEELSETS.map((w) => ({ id: w.id, name: w.name })),
                                ...(studioState.customWheelsets ?? [])
                                  .filter((w) => w.chassis === 'fixie')
                                  .map((w) => ({ id: `custom:${w.id}`, name: `${w.name} (Custom)` })),
                              ],
                            },
                            {
                              label: 'Crankset',
                              key: 'crankset' as const,
                              val: previewBikeConfig.crankset,
                              options: [
                                ...CRANKSETS.map((c) => ({ id: c.id, name: c.name })),
                                ...customPartOptionsFor('crankset'),
                              ],
                            },
                            {
                              label: 'Handlebar',
                              key: 'handlebar' as const,
                              val: previewBikeConfig.handlebar,
                              options: [
                                ...HANDLEBARS.map((h) => ({ id: h.id, name: h.name })),
                                ...customPartOptionsFor('handlebar'),
                              ],
                            },
                            {
                              label: 'Stem',
                              key: 'stem' as const,
                              val: previewBikeConfig.stem,
                              options: [
                                ...STEMS.map((s) => ({ id: s.id, name: s.name })),
                                ...customPartOptionsFor('stem'),
                              ],
                            },
                            {
                              label: 'Pedals',
                              key: 'pedalStyle' as const,
                              val: previewBikeConfig.pedalStyle,
                              options: [
                                ...PEDAL_STYLES.map((p) => ({ id: p.id, name: p.name })),
                                ...customPartOptionsFor('pedals'),
                              ],
                            },
                          ];
                    return rows.map((row) => (
                      <label key={row.key} className="block space-y-0.5">
                        <span className="block text-[9px] font-semibold text-stone-400">
                          {row.label}
                        </span>
                        <select
                          aria-label={`Preview ${row.label}`}
                          data-testid={`dev-preview-part-${row.key}`}
                          value={row.val}
                          onChange={(e) =>
                            setPreviewParts((prev) => ({
                              ...prev,
                              [row.key]: e.target.value,
                            }))
                          }
                          className="w-full px-1.5 py-1 text-[10px] bg-stone-950 border border-stone-800 rounded text-stone-200 truncate"
                        >
                          {row.options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ));
                  })()}
                </div>
              </div>

              {/* 3D Transform Gizmo + XYZ Pos / Rot / Scale */}
              <div className="space-y-2 pb-2 border-b border-stone-800">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Transform Tools
                  </span>
                  <div className="flex items-center gap-1">
                    {selectedTarget.kind === 'slot' && (
                      <button
                        type="button"
                        data-testid="dev-transform-delete-btn"
                        onClick={() => toggleDeletedPartKey(`slot:${selectedTarget.slot}`)}
                        className="px-1.5 py-0.5 text-[10px] bg-rose-900/70 hover:bg-rose-700 rounded text-rose-100 cursor-pointer"
                      >
                        {(draftBike.deletedParts ?? []).includes(`slot:${selectedTarget.slot}`)
                          ? 'Restore'
                          : 'Delete'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetActiveTargetTransform}
                      className="px-1.5 py-0.5 text-[10px] bg-stone-800 hover:bg-stone-700 rounded text-stone-300 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {selectedTarget.kind === 'slot' && (
                  <div className="space-y-1.5 p-1.5 rounded bg-stone-950/70 border border-stone-800">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-sky-400">
                        Rule Scope
                      </span>
                      <span className="text-[9px] text-stone-400 truncate">
                        {activeEditRuleKey
                          ? activeEditRuleKey.includes('+')
                            ? 'Paired Rule'
                            : 'Conditional Rule'
                          : 'Base Fit'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        data-testid="dev-scope-bike"
                        onClick={() => setEditScope('bike')}
                        className={`py-1 px-1.5 text-[9px] font-bold rounded border truncate cursor-pointer ${
                          editScope === 'bike'
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-950 border-stone-800 text-stone-300'
                        }`}
                      >
                        Bike Base
                      </button>
                      <button
                        type="button"
                        data-testid="dev-scope-variant"
                        disabled={!activeSlotVariantKey}
                        onClick={() => setEditScope('variant')}
                        className={`py-1 px-1.5 text-[9px] font-bold rounded border truncate cursor-pointer disabled:opacity-40 ${
                          editScope === 'variant'
                            ? 'bg-sky-400 border-sky-300 text-stone-950'
                            : 'bg-stone-950 border-stone-800 text-sky-300'
                        }`}
                      >
                        {activeSlotVariantKey
                          ? `This ${SLOT_OPTIONS.find((s) => s.slot === selectedTarget.slot)?.label ?? 'Part'}`
                          : 'No Part Key'}
                      </button>
                      <button
                        type="button"
                        data-testid="dev-scope-condition"
                        disabled={!selectedConditionOption}
                        onClick={() => setEditScope('condition')}
                        className={`py-1 px-1.5 text-[9px] font-bold rounded border truncate cursor-pointer disabled:opacity-40 ${
                          editScope === 'condition'
                            ? 'bg-emerald-400 border-emerald-300 text-stone-950'
                            : 'bg-stone-950 border-stone-800 text-emerald-300'
                        }`}
                      >
                        If {selectedConditionOption?.partName ?? 'Condition'}
                      </button>
                      <button
                        type="button"
                        data-testid="dev-scope-pair"
                        disabled={
                          !activeSlotVariantKey ||
                          !selectedConditionOption ||
                          activeSlotVariantKey === selectedConditionOption.token
                        }
                        onClick={() => setEditScope('pair')}
                        className={`py-1 px-1.5 text-[9px] font-bold rounded border truncate cursor-pointer disabled:opacity-40 ${
                          editScope === 'pair'
                            ? 'bg-violet-400 border-violet-300 text-stone-950'
                            : 'bg-stone-950 border-stone-800 text-violet-300'
                        }`}
                      >
                        If {selectedConditionOption?.partName ?? 'Cond'} + This
                      </button>
                    </div>
                    {(editScope === 'condition' || editScope === 'pair') &&
                      activeConditionOptions.length > 0 && (
                        <label className="block space-y-0.5">
                          <span className="block text-[9px] text-stone-400">
                            If Equipped Part Is (Condition)
                          </span>
                          <select
                            aria-label="Condition Part"
                            data-testid="dev-condition-part-select"
                            value={selectedConditionOption?.category ?? ''}
                            onChange={(e) => setConditionCategory(e.target.value)}
                            className="w-full px-1.5 py-1 text-[10px] bg-stone-900 border border-stone-700 rounded text-stone-200 truncate"
                          >
                            {activeConditionOptions.map((opt) => (
                              <option key={opt.category} value={opt.category}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    {(() => {
                      const slot = selectedTarget.slot;
                      const activeSet = new Set(
                        getVariantKeysForConfig(draftBike.chassis, previewBikeConfig)
                      );
                      const savedRules = Object.entries(draftBike.variantTransforms ?? {})
                        .filter(([, slots]) => Boolean(slots?.[slot]))
                        .map(([ruleKey]) => ({
                          ruleKey,
                          isMatch: ruleKey
                            .split('+')
                            .filter(Boolean)
                            .every((t) => activeSet.has(t)),
                        }));
                      if (savedRules.length === 0) return null;
                      return (
                        <div className="space-y-1 pt-1 border-t border-stone-800/80">
                          <span className="block text-[9px] font-semibold text-stone-400">
                            Saved Rules ({savedRules.length})
                          </span>
                          <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                            {savedRules.map(({ ruleKey, isMatch }) => (
                              <div
                                key={ruleKey}
                                className={`flex items-center justify-between gap-1 px-1.5 py-0.5 rounded text-[9px] border ${
                                  activeEditRuleKey === ruleKey
                                    ? 'bg-sky-950/70 border-sky-500 text-sky-100'
                                    : isMatch
                                    ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-200'
                                    : 'bg-stone-900 border-stone-800 text-stone-400'
                                }`}
                              >
                                <button
                                  type="button"
                                  title={`Preview & edit rule: ${ruleKey}`}
                                  onClick={() => {
                                    const tokens = ruleKey.split('+').filter(Boolean);
                                    const nextParts: Partial<ActiveVariantPartConfig> = {};
                                    for (const tok of tokens) {
                                      const idx = tok.indexOf(':');
                                      if (idx > 0) {
                                        const k = tok.slice(0, idx);
                                        const v = tok.slice(idx + 1);
                                        if (k in DEFAULT_BIKE_CONFIG) {
                                          (nextParts as Record<string, string>)[k] = v;
                                        }
                                      }
                                    }
                                    if (Object.keys(nextParts).length > 0) {
                                      setPreviewParts((prev) => ({ ...prev, ...nextParts }));
                                    }
                                    const primary = activeSlotVariantKey;
                                    if (tokens.length === 1 && tokens[0] === primary) {
                                      setEditScope('variant');
                                    } else if (tokens.length === 1) {
                                      const cat = tokens[0].split(':')[0];
                                      setConditionCategory(cat);
                                      setEditScope('condition');
                                    } else {
                                      const other = tokens.find((t) => t !== primary) ?? tokens[0];
                                      setConditionCategory(other.split(':')[0]);
                                      setEditScope('pair');
                                    }
                                  }}
                                  className="flex-1 text-left truncate cursor-pointer"
                                >
                                  {isMatch ? '● ' : '○ '}
                                  {ruleKey.replace(/\+/g, ' + ')}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove rule ${ruleKey}`}
                                  onClick={() => {
                                    setDraftBike((prev) => {
                                      const nextVarMap = { ...(prev.variantTransforms ?? {}) };
                                      if (nextVarMap[ruleKey]) {
                                        const nextSlots = { ...nextVarMap[ruleKey] };
                                        delete nextSlots[slot];
                                        if (Object.keys(nextSlots).length === 0) {
                                          delete nextVarMap[ruleKey];
                                        } else {
                                          nextVarMap[ruleKey] = nextSlots;
                                        }
                                      }
                                      return { ...prev, variantTransforms: nextVarMap };
                                    });
                                  }}
                                  className="px-1 text-rose-400 hover:text-rose-200 cursor-pointer"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'translate', label: 'Move' },
                      { id: 'rotate', label: 'Rotate' },
                      { id: 'scale', label: 'Scale' },
                    ] as const
                  )
                    .filter(
                      (m) =>
                        !(
                          (selectedTarget.kind === 'forkPivot' ||
                            selectedTarget.kind === 'cableEnd') &&
                          m.id === 'scale'
                        )
                    )
                    .map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setGizmoMode(m.id)}
                        className={`py-1 text-[10px] font-bold rounded border cursor-pointer ${
                          gizmoMode === m.id
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-950 border-stone-800 text-stone-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                </div>

                {(
                  [
                    {
                      field: 'pos',
                      label: 'Position (m)',
                      step: 0.005,
                      min: activePosRange.min,
                      max: activePosRange.max,
                    },
                    { field: 'rot', label: 'Rotation (°)', step: 1, min: -180, max: 180 },
                    ...(selectedTarget.kind === 'forkPivot' || selectedTarget.kind === 'cableEnd'
                      ? []
                      : [{ field: 'scale' as const, label: 'Scale (×)', step: 0.02, min: 0.05, max: 4 }]),
                  ] as const
                ).map((grp) => (
                  <div key={grp.field} className="space-y-1">
                    <div className="text-[10px] font-semibold text-stone-400">{grp.label}</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['X', 'Y', 'Z'] as const).map((axisLabel, idx) => {
                        const val = activeTransformValues[grp.field][idx as 0 | 1 | 2];
                        return (
                          <div
                            key={axisLabel}
                            className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1 flex items-center gap-1"
                          >
                            <span
                              className={`text-[9px] font-bold ${
                                idx === 0
                                  ? 'text-rose-400'
                                  : idx === 1
                                  ? 'text-emerald-400'
                                  : 'text-sky-400'
                              }`}
                            >
                              {axisLabel}
                            </span>
                            <PrecisionNumberInput
                              ariaLabel={`${grp.label} ${axisLabel}`}
                              value={val}
                              min={grp.min}
                              max={grp.max}
                              step={grp.step}
                              onChange={(v) =>
                                updateActiveTransformAxis(grp.field, idx as 0 | 1 | 2, v)
                              }
                              className="w-full min-w-0 bg-transparent text-[10px] font-mono-num text-stone-100 text-right focus:outline-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Standard PBR Material & Texture Maps (Albedo / Opacity / Normal / Displacement) */}
              {(selectedTarget.kind === 'imported' || selectedTarget.kind === 'importedSub') && (() => {
                const activePart = draftBike.importedParts.find(
                  (ip) => ip.id === selectedTarget.partId
                );
                if (!activePart) return null;
                const scopeKey =
                  selectedTarget.kind === 'importedSub' ? selectedTarget.subNodeId : '__all__';
                const matOv = activePart.materialOverrides?.[scopeKey] ?? {};
                const subNodes = getDevImportedPartSubNodes(activePart.id);
                const subInfo =
                  selectedTarget.kind === 'importedSub'
                    ? subNodes.find((s) => s.subNodeId === selectedTarget.subNodeId)
                    : subNodes[0];

                const texRows: Array<{
                  field:
                    | 'mapDataUri'
                    | 'alphaMapDataUri'
                    | 'roughnessMapDataUri'
                    | 'metalnessMapDataUri'
                    | 'normalMapDataUri'
                    | 'displacementMapDataUri';
                  label: string;
                  hasBuiltIn: boolean;
                }> = [
                  { field: 'mapDataUri', label: 'Albedo', hasBuiltIn: Boolean(subInfo?.hasMap) },
                  { field: 'alphaMapDataUri', label: 'Opacity', hasBuiltIn: Boolean(subInfo?.hasAlphaMap) },
                  { field: 'roughnessMapDataUri', label: 'Rough', hasBuiltIn: Boolean(subInfo?.hasRoughnessMap) },
                  { field: 'metalnessMapDataUri', label: 'Metal', hasBuiltIn: Boolean(subInfo?.hasMetalnessMap) },
                  { field: 'normalMapDataUri', label: 'Normal', hasBuiltIn: Boolean(subInfo?.hasNormalMap) },
                  {
                    field: 'displacementMapDataUri',
                    label: 'Displace',
                    hasBuiltIn: Boolean(subInfo?.hasDisplacementMap),
                  },
                ];

                return (
                  <div className="space-y-2 pb-2 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                        PBR Textures ({scopeKey === '__all__' ? 'Group' : scopeKey})
                      </span>
                      <label className="flex items-center gap-1 text-[9px] text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={matOv.doubleSided ?? subInfo?.doubleSided ?? false}
                          onChange={(e) =>
                            updateMaterialOverride(activePart.id, scopeKey, {
                              doubleSided: e.target.checked,
                            })
                          }
                          className="accent-sky-400"
                        />
                        <span>2-Sided</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {texRows.map((row) => {
                        const uri = matOv[row.field];
                        const isActive = Boolean(uri) || (uri !== null && row.hasBuiltIn);
                        return (
                          <div
                            key={row.field}
                            className="flex items-center justify-between gap-1 px-1.5 py-1 rounded bg-stone-950 border border-stone-800 text-[9px]"
                          >
                            <label className="flex-1 truncate cursor-pointer text-stone-200 hover:text-sky-300 font-semibold">
                              <span>
                                {row.label} {isActive ? '●' : '+'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleTextureUpload(
                                    activePart.id,
                                    scopeKey,
                                    row.field,
                                    e.target.files?.[0]
                                  );
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {isActive && (
                              <button
                                type="button"
                                title={`Clear ${row.label}`}
                                onClick={() =>
                                  updateMaterialOverride(activePart.id, scopeKey, {
                                    [row.field]: null,
                                  })
                                }
                                className="text-rose-400 hover:text-rose-300 cursor-pointer"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          {
                            key: 'opacity',
                            label: 'Opacity',
                            val: matOv.opacity ?? subInfo?.opacity ?? 1,
                            min: 0,
                            max: 1,
                            step: 0.05,
                          },
                          {
                            key: 'alphaTest',
                            label: 'AlphaCut',
                            val: matOv.alphaTest ?? subInfo?.alphaTest ?? 0,
                            min: 0,
                            max: 1,
                            step: 0.05,
                          },
                          {
                            key: 'normalScale',
                            label: 'NormAmt',
                            val: matOv.normalScale ?? subInfo?.normalScale ?? 1,
                            min: 0,
                            max: 4,
                            step: 0.1,
                          },
                          {
                            key: 'displacementScale',
                            label: 'DispAmt',
                            val: matOv.displacementScale ?? subInfo?.displacementScale ?? 0,
                            min: -0.2,
                            max: 0.2,
                            step: 0.005,
                          },
                          {
                            key: 'roughness',
                            label: 'Rough',
                            val: matOv.roughness ?? subInfo?.roughness ?? 0.45,
                            min: 0,
                            max: 1,
                            step: 0.05,
                          },
                          {
                            key: 'metalness',
                            label: 'Metal',
                            val: matOv.metalness ?? subInfo?.metalness ?? 0.12,
                            min: 0,
                            max: 1,
                            step: 0.05,
                          },
                        ] as const
                      ).map((num) => (
                        <div
                          key={num.key}
                          className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1"
                        >
                          <div className="text-[8px] text-stone-400 truncate">{num.label}</div>
                          <PrecisionNumberInput
                            ariaLabel={num.label}
                            value={num.val}
                            min={num.min}
                            max={num.max}
                            step={num.step}
                            onChange={(v) =>
                              updateMaterialOverride(activePart.id, scopeKey, {
                                [num.key]: v,
                                ...(num.key === 'opacity' && v < 0.999 ? { transparent: true } : {}),
                              })
                            }
                            className="w-full bg-transparent text-[10px] font-mono-num text-stone-100 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Compatible In-Game Parts & Customization Availability Restrictions */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Available Parts &amp; Options (In-Game)
                </div>
                <p className="text-[10px] text-stone-400 leading-snug">
                  Uncheck incompatible parts, colors, finishes, or chain options so players only see what this bike supports.
                </p>
                {compatCategories.map((cat) => {
                  const hasExplicitList = Array.isArray(draftBike.compatibleParts?.[cat.key]);
                  const rawSelected = hasExplicitList ? (draftBike.compatibleParts?.[cat.key] ?? []) : cat.options.map((o) => o.id);
                  const selected = rawSelected.filter((id) =>
                    cat.options.some((opt) => opt.id.toLowerCase() === id.toLowerCase())
                  );
                  const isNoneSelected = hasExplicitList && selected.length === 0;
                  const expanded = openCompatGroup === cat.key;
                  const isStemCat = cat.key === 'stems';
                  const isBarCat = cat.key === 'handlebars';
                  const isFrameColorCat = cat.key === 'frameColors';
                  const isCatDisabled =
                    (isStemCat && Boolean(draftBike.disableStem)) ||
                    (isBarCat && Boolean(draftBike.disableHandlebar)) ||
                    (isFrameColorCat && Boolean(draftBike.disableFrameColors));
                  const preferredOnlyId =
                    cat.key === 'frameColors'
                      ? cat.options.find(
                          (o) => o.id.toLowerCase() === draftBike.frameColor.toLowerCase()
                        )?.id ?? cat.options[0]?.id
                      : cat.key === 'accentColors'
                      ? cat.options.find(
                          (o) => o.id.toLowerCase() === draftBike.accentColor.toLowerCase()
                        )?.id ?? cat.options[0]?.id
                      : cat.options[0]?.id;
                  return (
                    <div
                      key={cat.key}
                      className="bg-stone-950 border border-stone-800 rounded-lg overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCompatGroup((prev) => (prev === cat.key ? null : cat.key))
                        }
                        className="w-full px-2 py-1.5 flex items-center justify-between text-[10px] font-semibold text-stone-200 hover:bg-stone-900 cursor-pointer"
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <span className="truncate">{cat.label}</span>
                          {(isCatDisabled || isNoneSelected) && (
                            <span className="px-1 py-0.2 text-[8px] font-bold uppercase tracking-wider rounded bg-rose-950 border border-rose-500/60 text-rose-300 shrink-0">
                              {isCatDisabled ? 'Disabled' : 'None'}
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-mono-num shrink-0 ${
                            isCatDisabled || isNoneSelected
                              ? 'text-rose-400'
                              : selected.length === 1
                              ? 'text-emerald-300'
                              : selected.length < cat.options.length
                              ? 'text-amber-300'
                              : 'text-stone-400'
                          }`}
                        >
                          {isCatDisabled ? 'OFF' : isNoneSelected ? `0/${cat.options.length}` : `${selected.length}/${cat.options.length}`}
                        </span>
                      </button>
                      {expanded && (
                        <div className="px-2 pb-2 pt-1.5 space-y-1.5 border-t border-stone-800/80">
                          <div className="flex items-center justify-between gap-1">
                            {(isStemCat || isBarCat || isFrameColorCat) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftBike((prev) =>
                                    isStemCat
                                      ? { ...prev, disableStem: !prev.disableStem || undefined }
                                      : isBarCat
                                      ? { ...prev, disableHandlebar: !prev.disableHandlebar || undefined }
                                      : { ...prev, disableFrameColors: !prev.disableFrameColors || undefined }
                                  )
                                }
                                className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border cursor-pointer ${
                                  isCatDisabled
                                    ? 'bg-emerald-950/70 hover:bg-emerald-900/70 border-emerald-500/50 text-emerald-300'
                                    : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-500/50 text-rose-300'
                                }`}
                              >
                                {isCatDisabled
                                  ? 'Enable'
                                  : isFrameColorCat
                                  ? 'Disable Colors'
                                  : 'Disable (Built-in)'}
                              </button>
                            ) : (
                              <span />
                            )}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                data-testid={`compat-none-${cat.key}`}
                                onClick={() => setCompatCategoryOptions(cat.key, [])}
                                className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/50 text-rose-300 cursor-pointer"
                              >
                                None
                              </button>
                              <button
                                type="button"
                                data-testid={`compat-all-${cat.key}`}
                                onClick={() =>
                                  setCompatCategoryOptions(
                                    cat.key,
                                    cat.options.map((o) => o.id)
                                  )
                                }
                                className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
                              >
                                All
                              </button>
                              {preferredOnlyId && (
                                <button
                                  type="button"
                                  data-testid={`compat-only1-${cat.key}`}
                                  onClick={() => setCompatCategoryOptions(cat.key, [preferredOnlyId])}
                                  className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-amber-300 cursor-pointer"
                                >
                                  Only 1
                                </button>
                              )}
                            </div>
                          </div>
                          {isCatDisabled && (
                            <p className="text-[9px] text-rose-300/90 leading-snug">
                              {isFrameColorCat
                                ? 'Frame color swatches are hidden on both the Frames and Finish tabs for this bike.'
                                : `Stock & catalog ${isStemCat ? 'stems' : 'handlebars'} are hidden and the in-game ${isStemCat ? 'Stem' : 'Handlebars'} tab is removed. Your bike's own imported cockpit stays visible.`}
                            </p>
                          )}
                          {isFrameColorCat && !isCatDisabled && (
                            <div className="flex items-center gap-1 p-1.5 rounded bg-stone-900 border border-stone-800">
                              <input
                                type="color"
                                aria-label="New frame color hex"
                                value={newVariantColorHex}
                                onChange={(e) => setNewVariantColorHex(e.target.value)}
                                className="w-6 h-6 rounded border border-stone-700 bg-transparent cursor-pointer shrink-0"
                              />
                              <input
                                type="text"
                                data-testid="dev-new-color-name-input"
                                value={newVariantColorName}
                                onChange={(e) => setNewVariantColorName(e.target.value)}
                                placeholder="Color name (e.g. Jade)"
                                className="flex-1 min-w-0 px-1.5 py-1 text-[10px] bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
                              />
                              <button
                                type="button"
                                data-testid="dev-add-color-variant-btn"
                                onClick={() => {
                                  const hex = newVariantColorHex.trim().toLowerCase();
                                  if (!/^#[0-9a-f]{6}$/.test(hex)) return;
                                  const label = newVariantColorName.trim() || hex.toUpperCase();
                                  setDraftBike((prev) => {
                                    const prevVars = prev.customFrameColorVariants ?? [];
                                    const nextVars = [
                                      ...prevVars.filter((v) => v.hex.toLowerCase() !== hex),
                                      { name: label.slice(0, 40), hex },
                                    ];
                                    const prevAllowed = prev.compatibleParts?.frameColors ?? [];
                                    const nextAllowed = prevAllowed.some(
                                      (c) => c.toLowerCase() === hex
                                    )
                                      ? prevAllowed
                                      : [...prevAllowed, hex];
                                    return {
                                      ...prev,
                                      disableFrameColors: undefined,
                                      customFrameColorVariants: nextVars,
                                      compatibleParts: {
                                        ...prev.compatibleParts,
                                        frameColors: nextAllowed,
                                      },
                                    };
                                  });
                                  setNewVariantColorName('');
                                }}
                                className="px-2 py-1 text-[9px] font-bold rounded bg-amber-400 hover:bg-amber-300 text-stone-950 shrink-0 cursor-pointer"
                              >
                                + Add
                              </button>
                            </div>
                          )}
                          <div className={`space-y-1 max-h-36 overflow-y-auto ${isCatDisabled ? 'opacity-45 pointer-events-none' : ''}`}>
                            {cat.options.map((opt) => {
                              const checked = selected.some(
                                (s) => s.toLowerCase() === opt.id.toLowerCase()
                              );
                              const customVariantMatch = isFrameColorCat
                                ? (draftBike.customFrameColorVariants ?? []).find(
                                    (v) => v.hex.toLowerCase() === opt.id.toLowerCase()
                                  )
                                : undefined;
                              return (
                                <div
                                  key={opt.id}
                                  className="flex items-center justify-between gap-1"
                                >
                                  <label className="flex items-center gap-1.5 text-[10px] text-stone-300 cursor-pointer min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleCompatOption(cat.key, opt.id)}
                                      className="accent-amber-400 shrink-0"
                                    />
                                    {opt.hex && (
                                      <span
                                        aria-hidden="true"
                                        className="w-3 h-3 rounded-sm border border-stone-600 shrink-0"
                                        style={{ backgroundColor: opt.hex }}
                                      />
                                    )}
                                    <span className="truncate">{opt.label}</span>
                                  </label>
                                  {customVariantMatch && (
                                    <button
                                      type="button"
                                      title="Remove custom color variant"
                                      onClick={() =>
                                        setDraftBike((prev) => ({
                                          ...prev,
                                          customFrameColorVariants: (
                                            prev.customFrameColorVariants ?? []
                                          ).filter(
                                            (v) => v.hex.toLowerCase() !== opt.id.toLowerCase()
                                          ),
                                          compatibleParts: {
                                            ...prev.compatibleParts,
                                            frameColors: (
                                              prev.compatibleParts?.frameColors ?? []
                                            ).filter((c) => c.toLowerCase() !== opt.id.toLowerCase()),
                                          },
                                        }))
                                      }
                                      className="px-1 text-[10px] font-bold text-rose-400 hover:text-rose-200 cursor-pointer shrink-0"
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'modelling' && modellingSubMode === 'bike' && (
            <div className="p-2.5 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1.5">
              <button
                type="button"
                data-testid="dev-finish-save-bike"
                disabled={savingBike}
                onClick={handleSaveAndFinishBike}
                className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
              >
                {savingBike
                  ? 'Saving…'
                  : draftBike.isStockOverride
                  ? 'Save In-Game Bike Edits'
                  : 'Save & Finish Bike'}
              </button>
              <button
                type="button"
                data-testid="dev-edit-bike-character-fit"
                onClick={() => {
                  const fk = draftBike.isStockOverride
                    ? `stock:${draftBike.baseFramesetId}`
                    : `dev:${draftBike.id}`;
                  setCharChassis(draftBike.chassis);
                  setSelectedCharFrameKey(fk);
                  setCharBanner(null);
                  setActiveTab('character');
                }}
                className="w-full py-1.5 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-400/60 text-amber-300 rounded-lg cursor-pointer"
              >
                Edit Character Fitment →
              </button>
              {draftBike.isStockOverride &&
                Boolean(studioState.stockBikeOverrides?.[draftBike.baseFramesetId]) && (
                  <button
                    type="button"
                    data-testid="dev-reset-active-stock-bike"
                    disabled={savingBike}
                    onClick={() => void handleResetStockBikeOverride(draftBike.baseFramesetId)}
                    className="w-full py-1.5 text-[11px] font-semibold bg-stone-900 hover:bg-rose-700 border border-stone-700 text-stone-200 rounded-lg cursor-pointer"
                  >
                    Reset to Stock Defaults
                  </button>
                )}
              <p className="text-[9px] text-stone-400 text-center">
                {draftBike.isStockOverride
                  ? `Updates the in-game ${draftBike.chassis.toUpperCase()} bike directly.`
                  : 'Auto-marked Unavailable (Dev & Players) until enabled in Availability'}
              </p>
            </div>
          )}

          {activeTab === 'modelling' && modellingSubMode === 'wheelsets' && (
            <>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
                <input
                  ref={wsFileInputRef}
                  type="file"
                  accept=".glb,.gltf,.obj"
                  className="hidden"
                  onChange={handleImportWheelsetSideFile}
                />

                {/* Create New Custom Wheelset */}
                <div className="space-y-1.5 pb-2 border-b border-stone-800">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Custom Wheelsets (Cog Excluded)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="dev-new-fixie-wheelset"
                      onClick={() => handleCreateNewWheelset('fixie')}
                      className="py-1.5 px-2 text-[10px] font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md cursor-pointer"
                    >
                      + New Fixie
                    </button>
                    <button
                      type="button"
                      data-testid="dev-new-mtb-wheelset"
                      onClick={() => handleCreateNewWheelset('mtb')}
                      className="py-1.5 px-2 text-[10px] font-bold bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded-md cursor-pointer"
                    >
                      + New MTB
                    </button>
                  </div>

                  {(studioState.customWheelsets ?? []).length > 0 && (
                    <div className="space-y-1 max-h-32 overflow-y-auto pt-1">
                      {(studioState.customWheelsets ?? []).map((ws) => {
                        const isSelected = wsDraft?.id === ws.id;
                        return (
                          <div
                            key={ws.id}
                            className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border text-[10px] ${
                              isSelected
                                ? 'bg-stone-950 border-amber-400 text-stone-100'
                                : 'bg-stone-950/70 border-stone-800 text-stone-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setWsDraft(cloneDevCustomWheelsetSpec(ws));
                                setWsSelectedTarget('cog');
                                setWsMatScopeKey('__all__');
                              }}
                              className="flex-1 min-w-0 text-left truncate cursor-pointer"
                            >
                              <span className="font-bold">{ws.name}</span>{' '}
                              <span className="text-[9px] text-stone-400">
                                ({ws.chassis.toUpperCase()})
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteWheelset(ws.id)}
                              className="px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-700 hover:text-white rounded cursor-pointer"
                            >
                              Del
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {!wsDraft ? (
                  <p className="text-xs text-stone-400 py-4 text-center">
                    Create a Fixie or MTB custom wheelset above to import front/rear wheel meshes and position the rear cog manually.
                  </p>
                ) : (
                  <>
                    {/* Metadata */}
                    <div className="space-y-1.5 pb-2 border-b border-stone-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Wheelset Details
                        </span>
                        <span className="px-1.5 py-0.5 text-[9px] font-mono-num font-bold rounded bg-stone-800 text-amber-300">
                          {wsDraft.chassis.toUpperCase()}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={wsDraft.name}
                        maxLength={48}
                        onChange={(e) =>
                          setWsDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                        }
                        placeholder="Wheelset Name"
                        className="w-full px-2 py-1 text-xs bg-stone-950 border border-stone-700 rounded text-stone-100"
                      />
                      <input
                        type="text"
                        value={wsDraft.spec}
                        maxLength={80}
                        onChange={(e) =>
                          setWsDraft((prev) => (prev ? { ...prev, spec: e.target.value } : prev))
                        }
                        placeholder="Spec description"
                        className="w-full px-2 py-1 text-[11px] bg-stone-950 border border-stone-700 rounded text-stone-300"
                      />
                      <div className="grid grid-cols-3 gap-1">
                        <label className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1">
                          <span className="block text-[8px] text-stone-400">Price ₱</span>
                          <PrecisionNumberInput
                            ariaLabel="Wheelset Price"
                            value={wsDraft.price ?? 0}
                            min={0}
                            max={1000000}
                            step={50}
                            onChange={(v) =>
                              setWsDraft((prev) =>
                                prev ? { ...prev, price: Math.max(0, Math.round(v)) } : prev
                              )
                            }
                            className="w-full bg-transparent text-[10px] font-mono-num text-amber-300 focus:outline-none"
                          />
                        </label>
                        <label className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1">
                          <span className="block text-[8px] text-stone-400">Roll ×</span>
                          <PrecisionNumberInput
                            ariaLabel="Wheelset Roll Bonus"
                            value={wsDraft.rollBonus}
                            min={0.85}
                            max={1.25}
                            step={0.01}
                            onChange={(v) =>
                              setWsDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      rollBonus: Math.max(0.85, Math.min(1.25, Number(v.toFixed(3)))),
                                    }
                                  : prev
                              )
                            }
                            className="w-full bg-transparent text-[10px] font-mono-num text-stone-100 focus:outline-none"
                          />
                        </label>
                        <label className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1">
                          <span className="block text-[8px] text-stone-400">Grip ×</span>
                          <PrecisionNumberInput
                            ariaLabel="Wheelset Grip Bonus"
                            value={wsDraft.gripBonus}
                            min={0.85}
                            max={1.25}
                            step={0.01}
                            onChange={(v) =>
                              setWsDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      gripBonus: Math.max(0.85, Math.min(1.25, Number(v.toFixed(3)))),
                                    }
                                  : prev
                              )
                            }
                            className="w-full bg-transparent text-[10px] font-mono-num text-stone-100 focus:outline-none"
                          />
                        </label>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-stone-300">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={wsDraft.available !== false}
                            onChange={(e) =>
                              setWsDraft((prev) =>
                                prev ? { ...prev, available: e.target.checked } : prev
                              )
                            }
                            className="accent-amber-400"
                          />
                          <span>Available</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={wsDraft.showCog !== false}
                            onChange={(e) =>
                              setWsDraft((prev) =>
                                prev ? { ...prev, showCog: e.target.checked } : prev
                              )
                            }
                            className="accent-amber-400"
                          />
                          <span>Show Rear Cog</span>
                        </label>
                      </div>
                    </div>

                    {/* Wheel Mesh Uploaders (Cog Excluded) */}
                    <div className="space-y-1.5 pb-2 border-b border-stone-800">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                        Wheel Meshes (Cog Excluded)
                      </div>
                      {(
                        [
                          { side: 'front' as const, label: 'Front Wheel', part: wsDraft.frontWheelPart },
                          { side: 'rear' as const, label: 'Rear Wheel (No Cog)', part: wsDraft.rearWheelPart },
                        ] as const
                      ).map((row) => (
                        <div
                          key={row.side}
                          className="p-1.5 rounded bg-stone-950 border border-stone-800 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="font-semibold text-stone-200">{row.label}</span>
                            <span className="text-[9px] text-stone-400 truncate max-w-[110px]">
                              {row.part ? row.part.name : 'Procedural Stock'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={wsImportBusy}
                              data-testid={`dev-upload-${row.side}-wheel`}
                              onClick={() => {
                                beginFullscreenPopupGuard();
                                wsImportSideRef.current = row.side;
                                wsFileInputRef.current?.click();
                              }}
                              className="flex-1 py-1 text-[10px] font-bold bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 rounded cursor-pointer disabled:opacity-50"
                            >
                              {wsImportBusy && wsImportSideRef.current === row.side
                                ? 'Loading…'
                                : row.part
                                ? 'Replace .GLB/.OBJ'
                                : 'Upload .GLB/.OBJ'}
                            </button>
                            {row.part && (
                              <button
                                type="button"
                                onClick={() =>
                                  setWsDraft((prev) =>
                                    prev
                                      ? row.side === 'front'
                                        ? { ...prev, frontWheelPart: null }
                                        : { ...prev, rearWheelPart: null }
                                      : prev
                                  )
                                }
                                className="px-2 py-1 text-[10px] bg-stone-900 hover:bg-rose-700 border border-stone-700 text-rose-300 hover:text-white rounded cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Manual Cog & Wheel 3D Transform Tools */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Gizmo Target (Manual Cog)
                        </span>
                        <button
                          type="button"
                          onClick={handleResetWsTransform}
                          className="px-1.5 py-0.5 text-[10px] bg-stone-800 hover:bg-stone-700 rounded text-stone-300 cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'cog' as const, label: 'Rear Cog', enabled: true },
                            {
                              id: 'frontWheel' as const,
                              label: 'Front',
                              enabled: Boolean(wsDraft.frontWheelPart),
                            },
                            {
                              id: 'rearWheel' as const,
                              label: 'Rear',
                              enabled: Boolean(wsDraft.rearWheelPart),
                            },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            disabled={!t.enabled}
                            data-testid={`dev-ws-target-${t.id}`}
                            onClick={() => setWsSelectedTarget(t.id)}
                            className={`py-1 text-[10px] font-bold rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              wsSelectedTarget === t.id
                                ? 'bg-amber-400 border-amber-300 text-stone-950'
                                : 'bg-stone-950 border-stone-800 text-stone-300'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['translate', 'rotate', 'scale'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setGizmoMode(m)}
                            className={`py-1 text-[10px] font-bold uppercase rounded border cursor-pointer ${
                              gizmoMode === m
                                ? 'bg-sky-500 border-sky-400 text-stone-950'
                                : 'bg-stone-950 border-stone-800 text-stone-300'
                            }`}
                          >
                            {m === 'translate' ? 'Move' : m === 'rotate' ? 'Rot' : 'Scale'}
                          </button>
                        ))}
                      </div>
                      {(
                        [
                          { label: 'Position (m)', field: 'pos' as const, step: 0.005, min: -2, max: 2 },
                          { label: 'Rotation (°)', field: 'rot' as const, step: 1, min: -180, max: 180 },
                          { label: 'Scale (×)', field: 'scale' as const, step: 0.05, min: 0.05, max: 5 },
                        ] as const
                      ).map((grp) => (
                        <div key={grp.field} className="space-y-0.5">
                          <div className="text-[9px] font-semibold text-stone-400">{grp.label}</div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                              <label
                                key={axis}
                                className="bg-stone-950 border border-stone-800 rounded px-1.5 py-0.5"
                              >
                                <span className="block text-[8px] text-stone-500">{axis}</span>
                                <PrecisionNumberInput
                                  ariaLabel={`${wsSelectedTarget} ${grp.field} ${axis}`}
                                  value={wsActiveTransform[grp.field][i]}
                                  min={grp.min}
                                  max={grp.max}
                                  step={grp.step}
                                  onChange={(v) =>
                                    updateWsTransformAxis(grp.field, i as 0 | 1 | 2, v)
                                  }
                                  className="w-full bg-transparent text-[10px] font-mono-num text-stone-100 focus:outline-none"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Wheelset PBR Material & Texture Maps */}
                    {(wsDraft.frontWheelPart || wsDraft.rearWheelPart) && (() => {
                      const activeSide: 'front' | 'rear' =
                        wsMatSide === 'rear'
                          ? wsDraft.rearWheelPart
                            ? 'rear'
                            : 'front'
                          : wsDraft.frontWheelPart
                          ? 'front'
                          : 'rear';
                      const activeWsPart =
                        activeSide === 'front' ? wsDraft.frontWheelPart : wsDraft.rearWheelPart;
                      if (!activeWsPart) return null;
                      const otherSide: 'front' | 'rear' = activeSide === 'front' ? 'rear' : 'front';
                      const hasOtherSide =
                        otherSide === 'front'
                          ? Boolean(wsDraft.frontWheelPart)
                          : Boolean(wsDraft.rearWheelPart);
                      const subNodes = getDevImportedPartSubNodes(activeWsPart.id);
                      const scopeKey =
                        wsMatScopeKey === '__all__' ||
                        subNodes.some((s) => s.subNodeId === wsMatScopeKey)
                          ? wsMatScopeKey
                          : '__all__';
                      const matOv = activeWsPart.materialOverrides?.[scopeKey] ?? {};
                      const subInfo =
                        scopeKey === '__all__'
                          ? subNodes[0]
                          : subNodes.find((s) => s.subNodeId === scopeKey);
                      const hasAnyOverrideForScope = Boolean(
                        activeWsPart.materialOverrides?.[scopeKey] &&
                          Object.keys(activeWsPart.materialOverrides[scopeKey]).length > 0
                      );
                      const texRows: Array<{
                        field:
                          | 'mapDataUri'
                          | 'alphaMapDataUri'
                          | 'roughnessMapDataUri'
                          | 'metalnessMapDataUri'
                          | 'normalMapDataUri'
                          | 'displacementMapDataUri';
                        label: string;
                        hasBuiltIn: boolean;
                      }> = [
                        { field: 'mapDataUri', label: 'Albedo', hasBuiltIn: Boolean(subInfo?.hasMap) },
                        {
                          field: 'alphaMapDataUri',
                          label: 'Opacity',
                          hasBuiltIn: Boolean(subInfo?.hasAlphaMap),
                        },
                        {
                          field: 'roughnessMapDataUri',
                          label: 'Rough',
                          hasBuiltIn: Boolean(subInfo?.hasRoughnessMap),
                        },
                        {
                          field: 'metalnessMapDataUri',
                          label: 'Metal',
                          hasBuiltIn: Boolean(subInfo?.hasMetalnessMap),
                        },
                        {
                          field: 'normalMapDataUri',
                          label: 'Normal',
                          hasBuiltIn: Boolean(subInfo?.hasNormalMap),
                        },
                        {
                          field: 'displacementMapDataUri',
                          label: 'Displace',
                          hasBuiltIn: Boolean(subInfo?.hasDisplacementMap),
                        },
                      ];

                      return (
                        <div
                          data-testid="dev-ws-pbr-editor"
                          data-ready-tick={importedReadyTick}
                          className="space-y-2 pt-2 border-t border-stone-800"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                              Material &amp; PBR Textures
                            </span>
                            <div className="flex items-center gap-1.5">
                              {hasAnyOverrideForScope && (
                                <button
                                  type="button"
                                  data-testid="dev-ws-mat-reset"
                                  onClick={() => resetWsMaterialOverride(activeSide, scopeKey)}
                                  className="px-1.5 py-0.5 text-[9px] bg-stone-800 hover:bg-rose-700 text-stone-300 hover:text-white rounded cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                              <label className="flex items-center gap-1 text-[9px] text-stone-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={matOv.doubleSided ?? subInfo?.doubleSided ?? false}
                                  onChange={(e) =>
                                    updateWsMaterialOverride(activeSide, scopeKey, {
                                      doubleSided: e.target.checked,
                                    })
                                  }
                                  className="accent-sky-400"
                                />
                                <span>2-Sided</span>
                              </label>
                            </div>
                          </div>

                          {wsDraft.frontWheelPart && wsDraft.rearWheelPart && (
                            <div className="flex items-center gap-1">
                              {(['front', 'rear'] as const).map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  data-testid={`dev-ws-mat-side-${s}`}
                                  onClick={() => setWsMatSide(s)}
                                  className={`flex-1 py-1 text-[10px] font-bold rounded border cursor-pointer ${
                                    activeSide === s
                                      ? 'bg-sky-500 border-sky-400 text-stone-950'
                                      : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                                  }`}
                                >
                                  {s === 'front' ? 'Front' : 'Rear'}
                                </button>
                              ))}
                              {hasOtherSide && (
                                <button
                                  type="button"
                                  data-testid="dev-ws-mat-copy-other"
                                  title={`Copy materials to ${otherSide} wheel`}
                                  onClick={() => copyWsMaterialsToOtherSide(activeSide)}
                                  className="px-2 py-1 text-[9px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 rounded cursor-pointer whitespace-nowrap"
                                >
                                  Copy → {otherSide === 'front' ? 'Front' : 'Rear'}
                                </button>
                              )}
                            </div>
                          )}

                          <label className="block space-y-0.5">
                            <span className="text-[9px] text-stone-400">
                              Mesh Scope ({activeSide === 'front' ? 'Front' : 'Rear'})
                            </span>
                            <select
                              aria-label="Wheel Mesh Scope"
                              data-testid="dev-ws-mat-scope"
                              value={scopeKey}
                              onChange={(e) => setWsMatScopeKey(e.target.value)}
                              className="w-full px-1.5 py-1 text-[10px] bg-stone-950 border border-stone-800 rounded text-stone-200 focus:outline-none focus:border-sky-400"
                            >
                              <option value="__all__">Whole Wheel</option>
                              {subNodes.map((sn) => (
                                <option key={sn.subNodeId} value={sn.subNodeId}>
                                  {sn.name || sn.subNodeId}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="flex items-center justify-between gap-2 px-1.5 py-1 rounded bg-stone-950 border border-stone-800">
                            <span className="text-[9px] text-stone-300 font-semibold">Color Tint</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                aria-label="Wheel Material Color Tint"
                                data-testid="dev-ws-mat-color"
                                value={matOv.colorHex ?? '#ffffff'}
                                onChange={(e) =>
                                  updateWsMaterialOverride(activeSide, scopeKey, {
                                    colorHex: e.target.value,
                                  })
                                }
                                className="w-6 h-5 bg-transparent border border-stone-700 rounded cursor-pointer"
                              />
                              <span className="text-[9px] font-mono-num text-stone-400 w-14 text-right">
                                {matOv.colorHex ? matOv.colorHex.toUpperCase() : 'Original'}
                              </span>
                              {matOv.colorHex && (
                                <button
                                  type="button"
                                  title="Clear Color Tint"
                                  onClick={() =>
                                    updateWsMaterialOverride(activeSide, scopeKey, {
                                      colorHex: undefined,
                                    })
                                  }
                                  className="text-rose-400 hover:text-rose-300 text-[10px] cursor-pointer"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1">
                            {texRows.map((row) => {
                              const uri = matOv[row.field];
                              const isActive = Boolean(uri) || (uri !== null && row.hasBuiltIn);
                              return (
                                <div
                                  key={row.field}
                                  className="flex items-center justify-between gap-1 px-1.5 py-1 rounded bg-stone-950 border border-stone-800 text-[9px]"
                                >
                                  <label className="flex-1 truncate cursor-pointer text-stone-200 hover:text-sky-300 font-semibold">
                                    <span>
                                      {row.label} {isActive ? '●' : '+'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        void handleWsTextureUpload(
                                          activeSide,
                                          scopeKey,
                                          row.field,
                                          e.target.files?.[0]
                                        );
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  {isActive && (
                                    <button
                                      type="button"
                                      title={`Clear ${row.label}`}
                                      onClick={() =>
                                        updateWsMaterialOverride(activeSide, scopeKey, {
                                          [row.field]: null,
                                          ...(row.field === 'alphaMapDataUri'
                                            ? {
                                                transparent:
                                                  (matOv.opacity ?? subInfo?.opacity ?? 1) < 0.999,
                                              }
                                            : {}),
                                        })
                                      }
                                      className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                {
                                  key: 'opacity',
                                  label: 'Opacity',
                                  val: matOv.opacity ?? subInfo?.opacity ?? 1,
                                  min: 0,
                                  max: 1,
                                  step: 0.05,
                                },
                                {
                                  key: 'alphaTest',
                                  label: 'AlphaCut',
                                  val: matOv.alphaTest ?? subInfo?.alphaTest ?? 0,
                                  min: 0,
                                  max: 1,
                                  step: 0.05,
                                },
                                {
                                  key: 'normalScale',
                                  label: 'NormAmt',
                                  val: matOv.normalScale ?? subInfo?.normalScale ?? 1,
                                  min: 0,
                                  max: 4,
                                  step: 0.1,
                                },
                                {
                                  key: 'displacementScale',
                                  label: 'DispAmt',
                                  val: matOv.displacementScale ?? subInfo?.displacementScale ?? 0,
                                  min: -0.2,
                                  max: 0.2,
                                  step: 0.005,
                                },
                                {
                                  key: 'roughness',
                                  label: 'Rough',
                                  val: matOv.roughness ?? subInfo?.roughness ?? 0.45,
                                  min: 0,
                                  max: 1,
                                  step: 0.05,
                                },
                                {
                                  key: 'metalness',
                                  label: 'Metal',
                                  val: matOv.metalness ?? subInfo?.metalness ?? 0.12,
                                  min: 0,
                                  max: 1,
                                  step: 0.05,
                                },
                              ] as const
                            ).map((num) => (
                              <div
                                key={num.key}
                                className="bg-stone-950 border border-stone-800 rounded px-1.5 py-1"
                              >
                                <div className="text-[8px] text-stone-400 truncate">{num.label}</div>
                                <PrecisionNumberInput
                                  ariaLabel={`Wheel ${num.label}`}
                                  value={num.val}
                                  min={num.min}
                                  max={num.max}
                                  step={num.step}
                                  onChange={(v) =>
                                    updateWsMaterialOverride(activeSide, scopeKey, {
                                      [num.key]: v,
                                      ...(num.key === 'opacity'
                                        ? {
                                            transparent:
                                              v < 0.999 || Boolean(matOv.alphaMapDataUri),
                                          }
                                        : {}),
                                    })
                                  }
                                  className="w-full bg-transparent text-[10px] font-mono-num text-stone-100 focus:outline-none"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>

              {wsDraft && (
                <div className="p-2.5 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1">
                  <button
                    type="button"
                    data-testid="dev-save-wheelset"
                    disabled={wsSaving}
                    onClick={() => void handleSaveWheelset()}
                    className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
                  >
                    {wsSaving ? 'Saving Wheelset…' : 'Save Custom Wheelset'}
                  </button>
                </div>
              )}
            </>
          )}

          {activeTab === 'sprinting' && (() => {
            const isTypedSprintBar = sprintHandlebarType !== 'all';
            const sprintBarLabel = isTypedSprintBar
              ? HANDLEBAR_POSE_TYPES.find((b) => b.id === sprintHandlebarType)?.label ?? sprintHandlebarType
              : null;
            const isDefaultSprintTarget =
              !isTypedSprintBar && selectedSprintFrameKey === DEV_SPRINT_DEFAULT_FRAME_KEY;
            const activeSprintChassis: BikeCategory =
              selectedSprintTarget?.chassis ?? sprintPreviewChassis;
            const savedSprintForSelected = isTypedSprintBar
              ? resolveSprintRigConfigForFrameAndBar(
                  selectedSprintFrameKey,
                  sprintHandlebarType,
                  activeSprintChassis,
                  studioState.sprintConfig,
                  studioState.mtbSprintConfig,
                  studioState.sprintConfigs
                )
              : resolveSprintRigConfigForFrame(
                  selectedSprintFrameKey,
                  activeSprintChassis,
                  studioState.sprintConfig,
                  studioState.mtbSprintConfig,
                  studioState.sprintConfigs
                );
            const hasSavedSprintOverride = isTypedSprintBar
              ? hasCustomSprintRigForFrameAndBar(
                  selectedSprintFrameKey,
                  sprintHandlebarType,
                  studioState.sprintConfigs
                )
              : !isDefaultSprintTarget &&
                hasCustomSprintRigForFrame(selectedSprintFrameKey, studioState.sprintConfigs);
            const selectedSprintLabel = selectedSprintTarget?.label ?? selectedSprintFrameKey;
            const isSprintDirty =
              JSON.stringify(normalizeDevSprintRigConfig({ ...sprintDraft, updatedAt: 'x' })) !==
              JSON.stringify(normalizeDevSprintRigConfig({ ...savedSprintForSelected, updatedAt: 'x' }));
            const chassisDefaultSaved = normalizeDevSprintRigConfig(
              activeSprintChassis === 'mtb' ? studioState.mtbSprintConfig : studioState.sprintConfig
            );

            return (
            <>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
                {/* Target Bike Selector (per-bike sprint fitment mirroring Character Adjuster) */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Target Bike (Sprint Fitment)
                    </span>
                    {isSprintDirty && (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-400/20 border border-amber-400/50 text-amber-300">
                        Unsaved
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-stone-400 leading-snug">
                    Customize sprint sway, cadence, and spider rig per bike. Bikes without an override inherit their Fixie or MTB default.
                  </p>
                  <div className="space-y-1 max-h-36 md:max-h-44 overflow-y-auto pr-0.5">
                    {charTargetOptions.map((item) => {
                      const isSel = item.frameKey === selectedSprintFrameKey;
                      const hasCustom =
                        !item.isDefault &&
                        hasCustomSprintRigForFrame(item.frameKey, studioState.sprintConfigs);
                      return (
                        <button
                          key={item.frameKey}
                          type="button"
                          data-testid={`sprint-frame-${item.frameKey}`}
                          onClick={() => {
                            if (item.chassis) setSprintPreviewChassis(item.chassis);
                            setSelectedSprintFrameKey(item.frameKey);
                            setSprintBanner(null);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded-md border text-[10px] transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                              : 'bg-stone-950 border-stone-800 text-stone-200 hover:border-stone-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate">
                              {item.isDefault ? 'Chassis Defaults (Fallback)' : item.label}
                            </span>
                            {item.chassis && (
                              <span
                                className={`text-[8px] font-mono-num uppercase shrink-0 ${
                                  isSel ? 'text-stone-800' : 'text-stone-500'
                                }`}
                              >
                                {item.chassis}
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[9px] mt-0.5 ${
                              isSel
                                ? 'text-stone-800'
                                : item.isDefault
                                ? 'text-sky-300'
                                : hasCustom
                                ? 'text-emerald-400'
                                : 'text-stone-400'
                            }`}
                          >
                            {item.isDefault
                              ? 'Fixie & MTB fallback profiles'
                              : hasCustom
                              ? 'Custom Sprint'
                              : `Inherits ${item.chassis === 'mtb' ? 'MTB' : 'Fixie'} Default`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Handlebar Type Selector (Dropbar / Bullhorn / Straight Bar) */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Handlebar Type Pose
                    </span>
                    <span className="text-[9px] text-stone-400">
                      {sprintHandlebarType === 'all' ? 'All Bars Fallback' : `${HANDLEBAR_POSE_TYPES.find((b) => b.id === sprintHandlebarType)?.label} Override`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      data-testid="sprint-bar-type-all"
                      onClick={() => {
                        setSprintHandlebarType('all');
                        setSprintBanner(null);
                      }}
                      className={`py-1.5 px-2 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                        sprintHandlebarType === 'all'
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                      }`}
                    >
                      All Bars (Default)
                    </button>
                    {HANDLEBAR_POSE_TYPES.map((bar) => {
                      const active = sprintHandlebarType === bar.id;
                      const hasBarCustom = hasCustomSprintRigForFrameAndBar(
                        selectedSprintFrameKey,
                        bar.id,
                        studioState.sprintConfigs
                      );
                      return (
                        <button
                          key={bar.id}
                          type="button"
                          data-testid={`sprint-bar-type-${bar.id}`}
                          onClick={() => {
                            setSprintHandlebarType(bar.id);
                            setSprintBanner(null);
                          }}
                          className={`py-1.5 px-2 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors flex items-center justify-center gap-1 ${
                            active
                              ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                          }`}
                        >
                          <span className="truncate">{bar.label}</span>
                          {hasBarCustom && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                active ? 'bg-stone-950' : 'bg-emerald-400'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[9.5px] text-stone-400 leading-snug">
                    Tune separate sprint poses for Dropbar, Bullhorn, and Straight Bar setups.
                  </p>
                </div>

                {/* Chassis Switcher (only shown when editing Chassis Defaults) */}
                {isDefaultSprintTarget && (
                  <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
                        Chassis Sprint Profile
                      </span>
                      <span className="text-[9px] font-mono-num text-stone-400">
                        Saved Separately
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['fixie', 'mtb'] as BikeCategory[]).map((ch) => {
                        const active = sprintPreviewChassis === ch;
                        return (
                          <button
                            key={ch}
                            type="button"
                            data-testid={`sprint-chassis-tab-${ch}`}
                            onClick={() => setSprintPreviewChassis(ch)}
                            className={`py-1.5 px-2 text-[11px] font-bold rounded-md border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-400 border-amber-300 text-stone-950'
                                : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                            }`}
                          >
                            {ch === 'fixie' ? 'Fixie Sprinting' : 'MTB Sprinting'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Side-to-Side Sway Slider */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Side-to-Side Sway
                    </span>
                    <span className="text-[11px] font-mono-num font-bold text-amber-300">
                      ×{sprintDraft.swayAggressiveness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    data-testid="sprint-sway-slider"
                    aria-label="Side to Side Sway Aggressiveness"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={sprintDraft.swayAggressiveness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSprintDraft((prev) => ({ ...prev, swayAggressiveness: val }));
                    }}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>0.00 (Locked)</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSprintDraft((prev) => ({ ...prev, swayAggressiveness: 1.0 }))}
                        className="text-stone-400 hover:text-amber-300 cursor-pointer"
                      >
                        Default (1.00)
                      </button>
                      <button
                        type="button"
                        data-testid="sprint-whip-preset"
                        onClick={() =>
                          setSprintDraft((prev) => ({
                            ...prev,
                            swayAggressiveness: 1.75,
                            spiderLeanAmount: Math.max(prev.spiderLeanAmount, 1.35),
                          }))
                        }
                        className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                      >
                        Whip (1.75)
                      </button>
                    </div>
                    <span>2.50 (Aggressive)</span>
                  </div>

                  {/* Sway Speed Slider */}
                  <div className="pt-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        Sway Speed
                      </span>
                      <span className="text-[11px] font-mono-num font-bold text-emerald-300">
                        ×{sprintDraft.swaySpeed.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-sway-speed-slider"
                      aria-label="Sway Speed Multiplier"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={sprintDraft.swaySpeed}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, swaySpeed: val }));
                      }}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[9px] text-stone-500">
                      <span>0.25 (Slow)</span>
                      <button
                        type="button"
                        onClick={() => setSprintDraft((prev) => ({ ...prev, swaySpeed: 1.0 }))}
                        className="text-stone-400 hover:text-emerald-300 cursor-pointer"
                      >
                        Default (1.00)
                      </button>
                      <span>2.00 (Fast)</span>
                    </div>
                  </div>

                  {/* Back / Butt Sway Slider */}
                  <div className="pt-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                        Back / Butt Sway
                      </span>
                      <span className="text-[11px] font-mono-num font-bold text-rose-300">
                        ×{(sprintDraft.buttSwayAmount ?? 1.0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-butt-sway-slider"
                      aria-label="Sprint Back Butt Sway"
                      min={0}
                      max={3.0}
                      step={0.05}
                      value={sprintDraft.buttSwayAmount ?? 1.0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, buttSwayAmount: val }));
                      }}
                      className="w-full accent-rose-400 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[9px] text-stone-500">
                      <span>0.00 (Still)</span>
                      <button
                        type="button"
                        onClick={() => setSprintDraft((prev) => ({ ...prev, buttSwayAmount: 1.0 }))}
                        className="text-stone-400 hover:text-rose-300 cursor-pointer"
                      >
                        Default (1.00)
                      </button>
                      <span>3.00 (Wide)</span>
                    </div>
                  </div>
                </div>

                {/* Top-Speed Cadence Adjustment */}
                <div className="space-y-2 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Top-Speed Cadence
                    </span>
                    <span className="text-[11px] font-mono-num font-bold tabular-nums text-amber-200">
                      {sprintDraft.topSpeedCadenceRpm > 0
                        ? `${sprintDraft.topSpeedCadenceRpm} rpm`
                        : 'Stock Gear'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="sprint-top-cadence-stock-btn"
                      onClick={() =>
                        setSprintDraft((prev) => ({
                          ...prev,
                          topSpeedCadenceRpm: prev.topSpeedCadenceRpm > 0 ? 0 : 120,
                        }))
                      }
                      className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                        sprintDraft.topSpeedCadenceRpm === 0
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                          : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {sprintDraft.topSpeedCadenceRpm === 0 ? 'Stock Gear Active' : 'Use Stock Gear'}
                    </button>
                    <PrecisionNumberInput
                      value={sprintDraft.topSpeedCadenceRpm}
                      min={0}
                      max={200}
                      step={2}
                      decimals={0}
                      onChange={(val) => {
                        const rpm = val <= 0 ? 0 : Math.max(40, Math.min(200, Math.round(val)));
                        setSprintDraft((prev) => ({ ...prev, topSpeedCadenceRpm: rpm }));
                      }}
                      className="w-16 px-1.5 py-1 text-[11px] text-right font-mono-num bg-stone-950 border border-stone-700 rounded text-amber-200 focus:outline-none focus:border-amber-400"
                    />
                    <span className="text-[10px] font-mono-num text-stone-400">rpm</span>
                    {sprintDraft.topSpeedCadenceRpm > 0 && (
                      <button
                        type="button"
                        data-testid="sprint-top-cadence-preview-btn"
                        onClick={() =>
                          setSprintPreviewCadenceRpm(
                            Math.max(40, Math.min(160, sprintDraft.topSpeedCadenceRpm))
                          )
                        }
                        className="ml-auto px-2 py-1 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-emerald-300 rounded cursor-pointer whitespace-nowrap"
                      >
                        Preview
                      </button>
                    )}
                  </div>

                  <input
                    type="range"
                    data-testid="sprint-top-cadence-slider"
                    aria-label="Top Speed Cadence RPM"
                    min={40}
                    max={200}
                    step={2}
                    value={sprintDraft.topSpeedCadenceRpm > 0 ? sprintDraft.topSpeedCadenceRpm : 120}
                    onChange={(e) => {
                      const rpm = Math.max(40, Math.min(200, Math.round(Number(e.target.value))));
                      setSprintDraft((prev) => ({ ...prev, topSpeedCadenceRpm: rpm }));
                    }}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>40 rpm (Grind)</span>
                    <span>0 = stock gear ratio</span>
                    <span>200 rpm (Spin)</span>
                  </div>
                </div>

                {/* Spider Sprint Leaning Controls */}
                <div className="space-y-2 pb-2.5 border-b border-stone-800">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                    Spider Sprint Lean
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-stone-300 font-semibold">Spider Lean Intensity</span>
                      <span className="font-mono-num text-sky-300">
                        {sprintDraft.spiderLeanAmount.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-spider-lean-slider"
                      aria-label="Spider Sprint Lean Intensity"
                      min={0}
                      max={2.0}
                      step={0.05}
                      value={sprintDraft.spiderLeanAmount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, spiderLeanAmount: val }));
                      }}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-stone-300 font-semibold">Forward Over Bars</span>
                      <span className="font-mono-num text-stone-200">
                        {sprintDraft.spiderForwardShift.toFixed(3)} m
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-forward-shift-slider"
                      aria-label="Spider Forward Shift Over Bars"
                      min={-0.25}
                      max={0.35}
                      step={0.005}
                      value={sprintDraft.spiderForwardShift}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, spiderForwardShift: val }));
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-stone-300 font-semibold">Chest / Hip Crouch Drop</span>
                      <span className="font-mono-num text-stone-200">
                        {sprintDraft.spiderHipDrop.toFixed(3)} m
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-hip-drop-slider"
                      aria-label="Spider Chest Hip Drop"
                      min={-0.2}
                      max={0.25}
                      step={0.005}
                      value={sprintDraft.spiderHipDrop}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, spiderHipDrop: val }));
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-stone-300 font-semibold">Spine Bend (Down / Up)</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-amber-300">
                          {(sprintDraft.spineBendDeg ?? 0) >= 0 ? '+' : ''}
                          {(sprintDraft.spineBendDeg ?? 0).toFixed(1)}°
                        </span>
                        {Math.abs(sprintDraft.spineBendDeg ?? 0) > 1e-3 && (
                          <button
                            type="button"
                            onClick={() => setSprintDraft((prev) => ({ ...prev, spineBendDeg: 0 }))}
                            className="text-[9px] text-stone-400 hover:text-amber-300 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      data-testid="sprint-spine-bend-slider"
                      aria-label="Sprint Spine Bend Down or Up"
                      min={-60}
                      max={60}
                      step={0.5}
                      value={sprintDraft.spineBendDeg ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSprintDraft((prev) => ({ ...prev, spineBendDeg: val }));
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Head Angle / Rotation Controls (Look Down / Turn / Tilt) */}
                <div className="space-y-2 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-yellow-300">
                      Head Rotation
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="sprint-head-move-gizmo-btn"
                        onClick={() => {
                          setSprintSelectedPoint('head');
                          setSprintGizmoMode('translate');
                          setShowSprintRigHandles(true);
                        }}
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                          sprintSelectedPoint === 'head' && sprintGizmoMode === 'translate'
                            ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                            : 'bg-stone-950 border-stone-700 text-stone-200 hover:border-amber-400/60'
                        }`}
                      >
                        3D Move
                      </button>
                      <button
                        type="button"
                        data-testid="sprint-head-gizmo-btn"
                        onClick={() => {
                          setSprintSelectedPoint('head');
                          setSprintGizmoMode('rotate');
                          setShowSprintRigHandles(true);
                        }}
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer whitespace-nowrap ${
                          sprintSelectedPoint === 'head' && sprintGizmoMode === 'rotate'
                            ? 'bg-yellow-300 border-yellow-200 text-stone-950 font-bold'
                            : 'bg-stone-950 border-stone-700 text-yellow-200 hover:border-yellow-400/60'
                        }`}
                      >
                        {sprintSelectedPoint === 'head' && sprintGizmoMode === 'rotate'
                          ? '3D Rotate: ON'
                          : '3D Rotate'}
                      </button>
                      <button
                        type="button"
                        data-testid="sprint-head-zero-rot-btn"
                        onClick={() =>
                          setSprintDraft((prev) => ({
                            ...prev,
                            headRotationDeg: [0, 0, 0],
                          }))
                        }
                        className="text-[10px] text-stone-400 hover:text-yellow-300 cursor-pointer whitespace-nowrap"
                      >
                        Zero
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      data-testid="sprint-head-look-down-preset"
                      onClick={() =>
                        setSprintDraft((prev) => ({
                          ...prev,
                          headRotationDeg: [-20, prev.headRotationDeg[1], prev.headRotationDeg[2]],
                        }))
                      }
                      className="py-1 px-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-yellow-200 rounded cursor-pointer whitespace-nowrap"
                    >
                      Look Down −20°
                    </button>
                    <button
                      type="button"
                      data-testid="sprint-head-tuck-preset"
                      onClick={() =>
                        setSprintDraft((prev) => ({
                          ...prev,
                          headRotationDeg: [-36, prev.headRotationDeg[1], prev.headRotationDeg[2]],
                        }))
                      }
                      className="py-1 px-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-amber-200 rounded cursor-pointer whitespace-nowrap"
                    >
                      Deep Tuck −36°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSprintDraft((prev) => ({
                          ...prev,
                          headRotationDeg: [0, 0, 0],
                        }))
                      }
                      className="py-1 px-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 rounded cursor-pointer whitespace-nowrap"
                    >
                      Neutral 0°
                    </button>
                  </div>

                  {(
                    [
                      { idx: 0 as const, label: 'Pitch (Down − / Up +)', testId: 'sprint-head-pitch' },
                      { idx: 1 as const, label: 'Yaw (Turn L/R)', testId: 'sprint-head-yaw' },
                      { idx: 2 as const, label: 'Roll (Tilt L/R)', testId: 'sprint-head-roll' },
                    ]
                  ).map((axis) => {
                    const degVal = sprintDraft.headRotationDeg?.[axis.idx] ?? 0;
                    const updateAxis = (nextDeg: number) => {
                      const clamped = Math.max(
                        -85,
                        Math.min(85, Number.isFinite(nextDeg) ? Number(nextDeg.toFixed(1)) : 0)
                      );
                      setSprintDraft((prev) => {
                        const cur = prev.headRotationDeg ?? [0, 0, 0];
                        const nextArr: [number, number, number] = [cur[0], cur[1], cur[2]];
                        nextArr[axis.idx] = clamped;
                        return { ...prev, headRotationDeg: nextArr };
                      });
                    };
                    return (
                      <div key={axis.testId} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-stone-300 font-semibold">{axis.label}</span>
                          <div className="flex items-center gap-1">
                            <PrecisionNumberInput
                              value={degVal}
                              min={-85}
                              max={85}
                              step={1}
                              decimals={1}
                              onChange={updateAxis}
                              className="w-14 px-1.5 py-0.5 text-[10px] text-right font-mono-num bg-stone-950 border border-stone-700 rounded text-yellow-200 focus:outline-none focus:border-yellow-400"
                            />
                            <span className="text-[10px] font-mono-num text-stone-400">°</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          data-testid={axis.testId}
                          aria-label={axis.label}
                          min={-85}
                          max={85}
                          step={0.5}
                          value={degVal}
                          onChange={(e) => updateAxis(Number(e.target.value))}
                          className="w-full accent-yellow-400 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Rigging Tools & Bilateral Mirroring */}
                <div className="space-y-2 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Rig Constraint Points
                    </span>
                    <button
                      type="button"
                      data-testid="sprint-mirror-toggle"
                      onClick={() =>
                        setSprintDraft((prev) => ({
                          ...prev,
                          mirrorBilateral: !prev.mirrorBilateral,
                        }))
                      }
                      className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer ${
                        sprintDraft.mirrorBilateral
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-stone-950 border-stone-700 text-stone-400'
                      }`}
                    >
                      Mirror: {sprintDraft.mirrorBilateral ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="sprint-mirror-l-to-r"
                      onClick={() =>
                        setSprintDraft((prev) => mirrorAllSprintPointsFromSide(prev, 'left'))
                      }
                      className="py-1 px-2 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-sky-300 rounded cursor-pointer"
                    >
                      Mirror L → R
                    </button>
                    <button
                      type="button"
                      data-testid="sprint-mirror-r-to-l"
                      onClick={() =>
                        setSprintDraft((prev) => mirrorAllSprintPointsFromSide(prev, 'right'))
                      }
                      className="py-1 px-2 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-rose-300 rounded cursor-pointer"
                    >
                      Mirror R → L
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {SPRINT_POINT_META.map((meta) => {
                      const isSel = sprintSelectedPoint === meta.id;
                      return (
                        <button
                          key={meta.id}
                          type="button"
                          data-testid={`sprint-point-btn-${meta.id}`}
                          onClick={() => setSprintSelectedPoint(meta.id)}
                          className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[10px] font-semibold cursor-pointer ${
                            isSel
                              ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                          <span className="truncate">{meta.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Point XYZ Constraint Offset */}
                <div className="space-y-2 pb-2 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-stone-200">
                      {SPRINT_POINT_META.find((m) => m.id === sprintSelectedPoint)?.label ??
                        sprintSelectedPoint}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSprintDraft((prev) =>
                            updateSprintRigPointWithMirror(prev, sprintSelectedPoint, [0, 0, 0])
                          )
                        }
                        className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Zero Point
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['X', 'Y', 'Z'] as const).map((axisLabel, axisIdx) => {
                      const offLim =
                        sprintSelectedPoint === 'head'
                          ? 10
                          : sprintSelectedPoint === 'hips'
                          ? 0.45
                          : 0.35;
                      return (
                        <div key={axisLabel} className="space-y-0.5">
                          <label className="block text-[9px] font-mono-num uppercase text-stone-400">
                            {axisLabel} (m)
                          </label>
                          <PrecisionNumberInput
                            value={sprintDraft.points[sprintSelectedPoint][axisIdx]}
                            min={-offLim}
                            max={offLim}
                            step={0.005}
                            decimals={3}
                            onChange={(nextVal) => {
                              const curPt = sprintDraft.points[sprintSelectedPoint];
                              const nextPt: [number, number, number] = [curPt[0], curPt[1], curPt[2]];
                              nextPt[axisIdx] = nextVal;
                              setSprintDraft((prev) =>
                                updateSprintRigPointWithMirror(prev, sprintSelectedPoint, nextPt)
                              );
                            }}
                            className="w-full px-1.5 py-1 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="sprint-reset-all-btn"
                  onClick={() => {
                    const resetCfg = isDefaultSprintTarget
                      ? createDefaultDevSprintRigConfig()
                      : cloneDevSprintRigConfig(chassisDefaultSaved);
                    sprintDraftRef.current = resetCfg;
                    setSprintDraft(resetCfg);
                    setSprintBanner(
                      isDefaultSprintTarget
                        ? `Reset ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} Sprint & Spider Rig to factory defaults (unsaved).`
                        : `Copied ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} default sprint rig into this bike draft (unsaved).`
                    );
                  }}
                  className="w-full py-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-rose-900/60 border border-stone-700 text-stone-300 rounded-md cursor-pointer"
                >
                  {isDefaultSprintTarget
                    ? `Reset ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} Sprint Settings`
                    : `Reset Draft to ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} Default`}
                </button>
              </div>

              <div className="p-2.5 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1.5">
                <button
                  type="button"
                  data-testid="dev-save-sprint"
                  disabled={sprintSaving}
                  onClick={() => void handleSaveSprintRig()}
                  className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer truncate px-2"
                >
                  {sprintSaving
                    ? 'Saving Sprint Rig…'
                    : isTypedSprintBar
                    ? `Save ${sprintBarLabel} Sprint (${selectedSprintFrameKey === DEV_SPRINT_DEFAULT_FRAME_KEY ? 'Default' : selectedSprintLabel})`
                    : isDefaultSprintTarget
                    ? `Save ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} Default Sprint`
                    : `Save Sprint for ${selectedSprintLabel}`}
                </button>
                {hasSavedSprintOverride && (
                  <button
                    type="button"
                    data-testid="sprint-revert-default-btn"
                    disabled={sprintSaving}
                    onClick={() => void handleRevertSprintRigToDefault()}
                    className="w-full py-1.5 px-3 text-[11px] font-semibold bg-stone-900 hover:bg-rose-800/80 border border-stone-700 text-stone-200 rounded-lg cursor-pointer"
                  >
                    {isTypedSprintBar
                      ? `Revert ${sprintBarLabel} Override`
                      : `Revert to ${activeSprintChassis === 'mtb' ? 'MTB' : 'Fixie'} Default`}
                  </button>
                )}
                <p className="text-[9px] text-stone-400 text-center leading-snug">
                  {isTypedSprintBar
                    ? `Overrides sprint pose specifically when riding a ${sprintBarLabel} handlebar.`
                    : isDefaultSprintTarget
                    ? 'Used by any bike on this chassis without a custom sprint override. Exports with .brks.'
                    : 'Applies live to this bike for all riders and exports with .brks.'}
                </p>
              </div>
            </>
            );
          })()}

          {activeTab === 'character' && (() => {
            type CharNumericKey = keyof Omit<DevCharacterRigConfig, 'updatedAt' | 'stopOffsets'>;
            type CharStopKey = keyof DevCharacterStopOffsets;
            type CharSharedOffsetKey = Exclude<CharStopKey, 'hipSideOffset'>;

            const isTypedCharBar = charHandlebarType !== 'all';
            const charBarLabel = isTypedCharBar
              ? HANDLEBAR_POSE_TYPES.find((b) => b.id === charHandlebarType)?.label ?? charHandlebarType
              : null;
            const isDefaultTarget =
              !isTypedCharBar && selectedCharFrameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY;
            const globalSaved = normalizeDevCharacterRigConfig(studioState.characterConfig);
            const defaults = isDefaultTarget
              ? createDefaultDevCharacterRigConfig()
              : globalSaved;
            const savedForSelected = isTypedCharBar
              ? resolveCharacterRigConfigForFrameAndBar(
                  selectedCharFrameKey,
                  charHandlebarType,
                  studioState.characterConfig,
                  studioState.characterConfigs
                )
              : resolveCharacterRigConfigForFrame(
                  selectedCharFrameKey,
                  studioState.characterConfig,
                  studioState.characterConfigs
                );
            const hasSavedOverride = isTypedCharBar
              ? hasCustomCharacterRigForFrameAndBar(
                  selectedCharFrameKey,
                  charHandlebarType,
                  studioState.characterConfigs
                )
              : !isDefaultTarget &&
                hasCustomCharacterRigForFrame(selectedCharFrameKey, studioState.characterConfigs);
            const editingStopFit = charPoseMode === 'stop';
            const activeStopOffsets =
              charDraft.stopOffsets ?? extractStopOffsetsFromCharacterRig(charDraft);
            const defaultStopOffsets =
              defaults.stopOffsets ?? createDefaultDevCharacterStopOffsets();
            const charNumKeys: ReadonlyArray<CharNumericKey> = [
              'overallScale',
              'hipHeightOffset',
              'hipForwardOffset',
              'torsoLeanBiasDeg',
              'spineBendDeg',
              'headHeightOffset',
              'headForwardOffset',
              'headSideOffset',
              'handReachOffset',
              'handSideOffset',
              'handHeightOffset',
              'kneeOutwardOffset',
              'footHeightOffset',
              'footForwardOffset',
            ];
            const isCharDirty =
              charNumKeys.some(
                (k) => Math.abs((charDraft[k] ?? 0) - (savedForSelected[k] ?? 0)) > 1e-4
              ) || !areCharacterStopOffsetsEqual(charDraft.stopOffsets, savedForSelected.stopOffsets);
            const selectedCharLabel = selectedCharTarget?.label ?? selectedCharFrameKey;

            const updateCharField = <K extends CharNumericKey>(
              key: K,
              value: number
            ) => {
              setCharDraft((prev) => {
                if (key === 'overallScale') {
                  return normalizeDevCharacterRigConfig({
                    ...prev,
                    overallScale: value,
                  });
                }
                if (editingStopFit) {
                  const baseStop = prev.stopOffsets ?? extractStopOffsetsFromCharacterRig(prev);
                  return normalizeDevCharacterRigConfig({
                    ...prev,
                    stopOffsets: {
                      ...baseStop,
                      [key as CharSharedOffsetKey]: value,
                    },
                  });
                }
                // Snapshot current offsets into stopOffsets when first modifying riding fitment so stopped pose stays independent
                const nextStop = prev.stopOffsets ?? extractStopOffsetsFromCharacterRig(prev);
                return normalizeDevCharacterRigConfig({
                  ...prev,
                  [key]: value,
                  stopOffsets: nextStop,
                });
              });
            };

            const updateStopOnlyField = (key: CharStopKey, value: number) => {
              setCharDraft((prev) => {
                const baseStop = prev.stopOffsets ?? extractStopOffsetsFromCharacterRig(prev);
                return normalizeDevCharacterRigConfig({
                  ...prev,
                  stopOffsets: {
                    ...baseStop,
                    [key]: value,
                  },
                });
              });
            };

            const renderSliderRow = (
              key: CharNumericKey,
              label: string,
              min: number,
              max: number,
              step: number,
              unit: string,
              decimals = 2
            ) => {
              const isStopScoped = editingStopFit && key !== 'overallScale';
              const val = isStopScoped
                ? activeStopOffsets[key as CharSharedOffsetKey]
                : charDraft[key];
              const defVal = isStopScoped
                ? defaultStopOffsets[key as CharSharedOffsetKey]
                : defaults[key];
              const isModified = Math.abs(val - defVal) > 1e-4;
              const displayLabel =
                key === 'overallScale' && editingStopFit
                  ? `${label} (All Poses)`
                  : label;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-stone-200 font-medium truncate">{displayLabel}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono-num tabular-nums ${
                          isStopScoped ? 'text-sky-300' : 'text-amber-300'
                        }`}
                      >
                        {unit === '×' ? `×${val.toFixed(decimals)}` : `${val >= 0 && min < 0 ? '+' : ''}${val.toFixed(decimals)}${unit}`}
                      </span>
                      {isModified && (
                        <button
                          type="button"
                          onClick={() => updateCharField(key, defVal)}
                          className="text-[9px] text-stone-400 hover:text-amber-300 cursor-pointer"
                          title={`Reset ${displayLabel}`}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid={`char-slider-${key}`}
                    aria-label={displayLabel}
                    min={min}
                    max={max}
                    step={step}
                    value={val}
                    onChange={(e) => updateCharField(key, Number(e.target.value))}
                    className={`w-full cursor-pointer ${
                      isStopScoped ? 'accent-sky-400' : 'accent-amber-400'
                    }`}
                  />
                </div>
              );
            };

            return (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-4">
                  <div className="space-y-1.5 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        Target Bike (Character Fitment)
                      </span>
                      {isCharDirty && (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-400/20 border border-amber-400/50 text-amber-300">
                          Unsaved
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-stone-400 leading-snug">
                      Customize rider scale and posture per bike. Bikes without an override inherit Global Default.
                    </p>
                    <div className="space-y-1 max-h-36 md:max-h-44 overflow-y-auto pr-0.5">
                      {charTargetOptions.map((item) => {
                        const isSel = item.frameKey === selectedCharFrameKey;
                        const hasCustom =
                          !item.isDefault &&
                          hasCustomCharacterRigForFrame(item.frameKey, studioState.characterConfigs);
                        return (
                          <button
                            key={item.frameKey}
                            type="button"
                            data-testid={`char-frame-${item.frameKey}`}
                            onClick={() => {
                              if (item.chassis) setCharChassis(item.chassis);
                              setSelectedCharFrameKey(item.frameKey);
                              setCharBanner(null);
                            }}
                            className={`w-full text-left px-2 py-1.5 rounded-md border text-[10px] transition-colors cursor-pointer ${
                              isSel
                                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                                : 'bg-stone-950 border-stone-800 text-stone-200 hover:border-stone-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate">{item.label}</span>
                              {item.chassis && (
                                <span
                                  className={`text-[8px] font-mono-num uppercase shrink-0 ${
                                    isSel ? 'text-stone-800' : 'text-stone-500'
                                  }`}
                                >
                                  {item.chassis}
                                </span>
                              )}
                            </div>
                            <div
                              className={`text-[9px] mt-0.5 ${
                                isSel
                                  ? 'text-stone-800'
                                  : item.isDefault
                                  ? 'text-sky-300'
                                  : hasCustom
                                  ? 'text-emerald-400'
                                  : 'text-stone-400'
                              }`}
                            >
                              {item.isDefault
                                ? 'Fallback for all bikes'
                                : hasCustom
                                ? 'Custom Fit'
                                : 'Inherits Default'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Handlebar Type Selector (Dropbar / Bullhorn / Straight Bar) */}
                  <div className="space-y-1.5 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        Handlebar Type Fitment
                      </span>
                      <span className="text-[9px] text-stone-400">
                        {charHandlebarType === 'all' ? 'All Bars Fallback' : `${HANDLEBAR_POSE_TYPES.find((b) => b.id === charHandlebarType)?.label} Override`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        data-testid="char-bar-type-all"
                        onClick={() => {
                          setCharHandlebarType('all');
                          setCharBanner(null);
                        }}
                        className={`py-1.5 px-2 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                          charHandlebarType === 'all'
                            ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                            : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                        }`}
                      >
                        All Bars (Default)
                      </button>
                      {HANDLEBAR_POSE_TYPES.map((bar) => {
                        const active = charHandlebarType === bar.id;
                        const hasBarCustom = hasCustomCharacterRigForFrameAndBar(
                          selectedCharFrameKey,
                          bar.id,
                          studioState.characterConfigs
                        );
                        return (
                          <button
                            key={bar.id}
                            type="button"
                            data-testid={`char-bar-type-${bar.id}`}
                            onClick={() => {
                              setCharHandlebarType(bar.id);
                              setCharBanner(null);
                            }}
                            className={`py-1.5 px-2 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors flex items-center justify-center gap-1 ${
                              active
                                ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600'
                            }`}
                          >
                            <span className="truncate">{bar.label}</span>
                            {hasBarCustom && (
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  active ? 'bg-stone-950' : 'bg-emerald-400'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[9.5px] text-stone-400 leading-snug">
                      Adjust hand reach, torso lean, and offsets separately for Dropbar, Bullhorn, and Straight Bar riders.
                    </p>
                  </div>

                  {/* Pose Fitment Scope: Riding vs Stopped/Standing */}
                  <div className="space-y-1.5 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-200">
                        Pose Fitment Scope
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[9px] font-semibold rounded border ${
                          charDraft.stopOffsets
                            ? 'bg-sky-950/70 border-sky-500/50 text-sky-300'
                            : 'bg-stone-950 border-stone-700 text-stone-400'
                        }`}
                      >
                        {charDraft.stopOffsets ? 'Separate Stop Fit' : 'Inheriting Riding Fit'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="char-scope-riding"
                        onClick={() => {
                          if (charPoseMode === 'stop') setCharPoseMode('seated');
                        }}
                        className={`py-1.5 px-2 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                          !editingStopFit
                            ? 'bg-amber-400 border-amber-300 text-stone-950'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        Riding Fit
                      </button>
                      <button
                        type="button"
                        data-testid="char-scope-stopped"
                        onClick={() => setCharPoseMode('stop')}
                        className={`py-1.5 px-2 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                          editingStopFit
                            ? 'bg-sky-400 border-sky-300 text-stone-950'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        Stopped / Standing
                      </button>
                    </div>
                    <p className="text-[9.5px] text-stone-400 leading-snug">
                      {editingStopFit
                        ? 'Editing Stopped / Standing offsets only (smoothly blends when stopping or trackstanding). Riding poses stay unchanged.'
                        : 'Editing Riding offsets (Seated, Sprint, Aero, Skid). Stopped / Standing fitment stays separate.'}
                    </p>
                    {editingStopFit && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCharDraft((prev) =>
                              normalizeDevCharacterRigConfig({
                                ...prev,
                                stopOffsets: extractStopOffsetsFromCharacterRig(prev),
                              })
                            )
                          }
                          className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
                        >
                          Copy Riding → Stopped
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCharDraft((prev) =>
                              normalizeDevCharacterRigConfig({
                                ...prev,
                                stopOffsets: createDefaultDevCharacterStopOffsets(),
                              })
                            )
                          }
                          className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-stone-900 hover:bg-rose-900/60 border border-stone-700 text-stone-200 cursor-pointer"
                        >
                          Reset Stopped to 0
                        </button>
                        {charDraft.stopOffsets && (
                          <button
                            type="button"
                            onClick={() =>
                              setCharDraft((prev) => {
                                const next = cloneDevCharacterRigConfig(prev);
                                delete next.stopOffsets;
                                return normalizeDevCharacterRigConfig(next);
                              })
                            }
                            className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-stone-900 hover:bg-sky-900/60 border border-sky-700/60 text-sky-300 cursor-pointer"
                          >
                            Inherit Riding Fit
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-semibold ${
                          editingStopFit ? 'text-sky-300' : 'text-amber-300'
                        }`}
                      >
                        {editingStopFit
                          ? 'Scale & Stopped / Standing Hip Fit'
                          : 'Whole-Character Scale & Saddle Fit'}
                      </span>
                      <span className="text-[10px] font-mono-num tabular-nums text-stone-400">
                        Cyclist GLB
                      </span>
                    </div>
                    {renderSliderRow('overallScale', 'Overall Character Scale', 0.55, 1.65, 0.01, '×', 2)}
                    {renderSliderRow('hipHeightOffset', editingStopFit ? 'Hip Height (Stopped)' : 'Hip Height on Saddle', -0.35, 0.35, 0.005, ' m', 3)}
                    {renderSliderRow('hipForwardOffset', editingStopFit ? 'Hip Fore / Aft (Stopped)' : 'Hip Fore / Aft Offset', -0.35, 0.35, 0.005, ' m', 3)}
                    {editingStopFit && (() => {
                      const val = activeStopOffsets.hipSideOffset;
                      const defVal = defaultStopOffsets.hipSideOffset;
                      const isModified = Math.abs(val - defVal) > 1e-4;
                      return (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-stone-200 font-medium truncate">
                              Hip Left / Right (Stopped)
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono-num tabular-nums text-sky-300">
                                {`${val >= 0 ? '+' : ''}${val.toFixed(3)} m`}
                              </span>
                              {isModified && (
                                <button
                                  type="button"
                                  onClick={() => updateStopOnlyField('hipSideOffset', defVal)}
                                  className="text-[9px] text-stone-400 hover:text-sky-300 cursor-pointer"
                                  title="Reset Hip Left / Right (Stopped)"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="range"
                            data-testid="char-slider-stop-hipSideOffset"
                            aria-label="Hip Left / Right (Stopped)"
                            min={-0.35}
                            max={0.35}
                            step={0.005}
                            value={val}
                            onChange={(e) =>
                              updateStopOnlyField('hipSideOffset', Number(e.target.value))
                            }
                            className="w-full accent-sky-400 cursor-pointer"
                          />
                        </div>
                      );
                    })()}
                    {renderSliderRow('torsoLeanBiasDeg', 'Torso Lean Bias', -45, 45, 0.5, '°', 1)}
                    {renderSliderRow('spineBendDeg', 'Spine Bend (Down / Up)', -60, 60, 0.5, '°', 1)}
                    <p className="text-[10px] text-stone-400 leading-snug pt-1">
                      Body &amp; limb proportions stay locked to original character sizing (no limb stretching). Use Spine Bend to arch the back up or curve it down.
                    </p>
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="text-[11px] font-semibold text-stone-200">
                      {editingStopFit ? 'Head Position (Stopped)' : 'Head Position'}
                    </div>
                    {(
                      [
                        { key: 'headHeightOffset' as const, label: 'Head Up / Down' },
                        { key: 'headForwardOffset' as const, label: 'Head Fore / Aft' },
                        { key: 'headSideOffset' as const, label: 'Head Left / Right' },
                      ]
                    ).map(({ key, label }) => {
                      const val = editingStopFit ? activeStopOffsets[key] : charDraft[key];
                      const defVal = editingStopFit ? defaultStopOffsets[key] : defaults[key];
                      const isModified = Math.abs(val - defVal) > 1e-4;
                      return (
                        <div key={key} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-stone-200 font-medium truncate">{label}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <PrecisionNumberInput
                                value={val}
                                min={-10}
                                max={10}
                                step={0.005}
                                decimals={3}
                                onChange={(nextVal) => updateCharField(key, nextVal)}
                                className={`w-16 px-1.5 py-0.5 text-[10px] text-right font-mono-num bg-stone-950 border border-stone-700 rounded focus:outline-none ${
                                  editingStopFit
                                    ? 'text-sky-300 focus:border-sky-400'
                                    : 'text-amber-300 focus:border-amber-400'
                                }`}
                              />
                              <span className="text-[10px] font-mono-num text-stone-400">m</span>
                              {isModified && (
                                <button
                                  type="button"
                                  onClick={() => updateCharField(key, defVal)}
                                  className="text-[9px] text-stone-400 hover:text-amber-300 cursor-pointer"
                                  title={`Reset ${label}`}
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="range"
                            data-testid={`char-slider-${key}`}
                            aria-label={label}
                            min={-0.6}
                            max={0.6}
                            step={0.005}
                            value={Math.max(-0.6, Math.min(0.6, val))}
                            onChange={(e) => updateCharField(key, Number(e.target.value))}
                            className={`w-full cursor-pointer ${
                              editingStopFit ? 'accent-sky-400' : 'accent-amber-400'
                            }`}
                          />
                        </div>
                      );
                    })}
                    <p className="text-[10px] text-stone-400 leading-snug pt-0.5">
                      Move the head freely in any direction (type larger values if needed); head size stays locked while the upper chest follows only slightly.
                    </p>
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="text-[11px] font-semibold text-stone-200">
                      {editingStopFit ? 'Handlebar Grip Offsets (Stopped)' : 'Handlebar Grip Offsets'}
                    </div>
                    {renderSliderRow('handReachOffset', 'Hand Grip Fore / Aft', -0.25, 0.25, 0.005, ' m', 3)}
                    {renderSliderRow('handSideOffset', 'Hand Grip Width Offset', -0.2, 0.2, 0.005, ' m', 3)}
                    {renderSliderRow('handHeightOffset', 'Hand Grip Height Offset', -0.2, 0.2, 0.005, ' m', 3)}
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="text-[11px] font-semibold text-stone-200">
                      {editingStopFit ? 'Knee Flare & Foot Offsets (Stopped)' : 'Knee Flare & Pedal Offsets'}
                    </div>
                    {renderSliderRow('kneeOutwardOffset', 'Knee Outward Flare', -0.25, 0.25, 0.005, ' m', 3)}
                    {renderSliderRow('footHeightOffset', editingStopFit ? 'Foot Height (Stopped)' : 'Shoe Height on Pedal', -0.2, 0.2, 0.005, ' m', 3)}
                    {renderSliderRow('footForwardOffset', editingStopFit ? 'Foot Fore / Aft (Stopped)' : 'Shoe Cleat Fore / Aft', -0.2, 0.2, 0.005, ' m', 3)}
                  </div>

                  <button
                    type="button"
                    data-testid="char-reset-all-btn"
                    onClick={() => {
                      setCharDraft(
                        isDefaultTarget
                          ? createDefaultDevCharacterRigConfig()
                          : cloneDevCharacterRigConfig(globalSaved)
                      );
                      setCharBanner(
                        isDefaultTarget
                          ? 'Reset character scale & fitment offsets to factory defaults (unsaved).'
                          : 'Copied Global Default fitment into this bike draft (unsaved).'
                      );
                    }}
                    className="w-full py-1.5 px-3 text-[11px] font-semibold bg-stone-950 hover:bg-rose-900/60 border border-stone-700 text-stone-300 rounded-md cursor-pointer"
                  >
                    {isDefaultTarget
                      ? 'Reset Character Fit & Offsets'
                      : 'Reset Draft to Global Default'}
                  </button>
                </div>

                <div className="p-3 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1.5">
                  <button
                    type="button"
                    data-testid="dev-save-character"
                    disabled={charSaving}
                    onClick={() => void handleSaveCharacterRig()}
                    className="w-full py-2 px-4 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer truncate"
                  >
                    {charSaving
                      ? 'Saving Character Fit…'
                      : isTypedCharBar
                      ? `Save ${charBarLabel} Fit (${selectedCharFrameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY ? 'Default' : selectedCharLabel})`
                      : isDefaultTarget
                      ? 'Save Global Default Fit'
                      : `Save Fit for ${selectedCharLabel}`}
                  </button>
                  {hasSavedOverride && (
                    <button
                      type="button"
                      data-testid="char-revert-default-btn"
                      disabled={charSaving}
                      onClick={() => void handleRevertCharacterRigToDefault()}
                      className="w-full py-1.5 px-3 text-[11px] font-semibold bg-stone-900 hover:bg-rose-800/80 border border-stone-700 text-stone-200 rounded-lg cursor-pointer"
                    >
                      {isTypedCharBar
                        ? `Revert ${charBarLabel} Override`
                        : 'Revert to Global Default'}
                    </button>
                  )}
                  <p className="text-[10px] text-stone-400 text-center leading-snug">
                    {isTypedCharBar
                      ? `Overrides rider posture specifically when using a ${charBarLabel} handlebar.`
                      : isDefaultTarget
                      ? 'Used by any bike without a custom fitment. Exports with .brks projects.'
                      : 'Applies to this bike (both riding and stopped fitment) and exports with .brks projects.'}
                  </p>
                </div>
              </>
            );
          })()}

          {activeTab === 'camera' && (() => {
            const poseKey = cameraTarget === 'chest' ? 'chest' : 'firstPerson';
            const poseCfg: DevCameraPoseConfig = cameraDraft[poseKey];
            const minFov = cameraTarget === 'chest' ? 60 : 65;
            const maxFov = cameraTarget === 'chest' ? 115 : 120;
            const updatePosePatch = (patch: Partial<DevCameraPoseConfig>) => {
              setCameraDraft((prev) =>
                normalizeDevCameraRigConfig({
                  ...prev,
                  [poseKey]: normalizeDevCameraPoseConfig(
                    { ...prev[poseKey], ...patch },
                    cameraTarget === 'chest' ? 'chest' : 'firstperson'
                  ),
                  updatedAt: new Date().toISOString(),
                })
              );
            };
            const updatePosAxis = (idx: 0 | 1 | 2, val: number) => {
              const clamped = Math.max(-0.6, Math.min(0.6, Number(val.toFixed(3))));
              const nextPos: [number, number, number] = [poseCfg.pos[0], poseCfg.pos[1], poseCfg.pos[2]];
              nextPos[idx] = clamped;
              updatePosePatch({ pos: nextPos });
            };
            const updateRotAxis = (idx: 0 | 1 | 2, val: number) => {
              const clamped = Math.max(-85, Math.min(85, Number(val.toFixed(1))));
              const nextRot: [number, number, number] = [
                poseCfg.rotDeg[0],
                poseCfg.rotDeg[1],
                poseCfg.rotDeg[2],
              ];
              nextRot[idx] = clamped;
              updatePosePatch({ rotDeg: nextRot });
            };
            return (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-4">
                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-amber-300">
                        {cameraTarget === 'chest' ? 'Chest Mount Camera' : 'First-Person Camera'}
                      </span>
                      <span className="text-[10px] font-mono-num text-stone-400">
                        Arms &amp; Legs Only
                      </span>
                    </div>
                    <p className="text-[10px] text-stone-400 leading-snug">
                      Drag the 3D gizmo on the action camera to position or aim it, and monitor the live In-Cam view simultaneously. Head &amp; torso hide automatically in both views during rides.
                    </p>
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-stone-200">
                        Mount Offset (Local m)
                      </span>
                      <button
                        type="button"
                        onClick={() => updatePosePatch({ pos: [0, 0, 0] })}
                        className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Zero Pos
                      </button>
                    </div>
                    {(
                      [
                        { idx: 0 as const, label: 'Left / Right (X)' },
                        { idx: 1 as const, label: 'Up / Down (Y)' },
                        { idx: 2 as const, label: 'Forward / Back (Z)' },
                      ]
                    ).map((ax) => (
                      <div key={ax.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-stone-300 font-medium">{ax.label}</span>
                          <PrecisionNumberInput
                            value={poseCfg.pos[ax.idx]}
                            min={-0.6}
                            max={0.6}
                            step={0.005}
                            decimals={3}
                            onChange={(v) => updatePosAxis(ax.idx, v)}
                            className="w-16 px-1.5 py-0.5 text-[10px] text-right font-mono-num bg-stone-950 border border-stone-700 rounded text-amber-200 focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        <input
                          type="range"
                          data-testid={`camera-pos-${ax.idx}`}
                          aria-label={ax.label}
                          min={-0.35}
                          max={0.35}
                          step={0.005}
                          value={poseCfg.pos[ax.idx]}
                          onChange={(e) => updatePosAxis(ax.idx, Number(e.target.value))}
                          className="w-full accent-amber-400 cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-stone-200">
                        Aim Angles (deg)
                      </span>
                      <button
                        type="button"
                        onClick={() => updatePosePatch({ rotDeg: [0, 0, 0] })}
                        className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Zero Angles
                      </button>
                    </div>
                    {(
                      [
                        { idx: 0 as const, label: 'Pitch (Down − / Up +)' },
                        { idx: 1 as const, label: 'Yaw (Left + / Right −)' },
                        { idx: 2 as const, label: 'Roll (Tilt)' },
                      ]
                    ).map((ax) => (
                      <div key={ax.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-stone-300 font-medium">{ax.label}</span>
                          <PrecisionNumberInput
                            value={poseCfg.rotDeg[ax.idx]}
                            min={-85}
                            max={85}
                            step={0.5}
                            decimals={1}
                            onChange={(v) => updateRotAxis(ax.idx, v)}
                            className="w-16 px-1.5 py-0.5 text-[10px] text-right font-mono-num bg-stone-950 border border-stone-700 rounded text-sky-200 focus:outline-none focus:border-sky-400"
                          />
                        </div>
                        <input
                          type="range"
                          data-testid={`camera-rot-${ax.idx}`}
                          aria-label={ax.label}
                          min={-60}
                          max={60}
                          step={0.5}
                          value={poseCfg.rotDeg[ax.idx]}
                          onChange={(e) => updateRotAxis(ax.idx, Number(e.target.value))}
                          className="w-full accent-sky-400 cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-stone-200">Camera FOV</span>
                      <span className="font-mono-num tabular-nums font-bold text-amber-300">
                        {poseCfg.fov}°
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="camera-fov-slider"
                      aria-label="Camera Field of View"
                      min={minFov}
                      max={maxFov}
                      step={1}
                      value={poseCfg.fov}
                      onChange={(e) => updatePosePatch({ fov: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="camera-reset-pose-btn"
                    onClick={() => {
                      const defRig = createDefaultDevCameraRigConfig();
                      updatePosePatch(defRig[poseKey]);
                      setCameraBanner(
                        `Reset ${cameraTarget === 'chest' ? 'Chest Mount' : 'First Person'} camera to defaults (unsaved).`
                      );
                    }}
                    className="w-full py-1.5 px-3 text-[11px] font-semibold bg-stone-950 hover:bg-rose-900/60 border border-stone-700 text-stone-300 rounded-md cursor-pointer"
                  >
                    Reset {cameraTarget === 'chest' ? 'Chest Mount' : 'First-Person'} Camera
                  </button>
                </div>

                <div className="p-3 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1.5">
                  <button
                    type="button"
                    data-testid="dev-save-camera"
                    disabled={cameraSaving}
                    onClick={() => void handleSaveCameraRig()}
                    className="w-full py-2 px-4 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
                  >
                    {cameraSaving ? 'Saving Camera Rig…' : 'Save Camera Rig Live'}
                  </button>
                  <p className="text-[10px] text-stone-400 text-center leading-snug">
                    Saves First-Person &amp; Chest mounts live for all riders and exports with .brks.
                  </p>
                </div>
              </>
            );
          })()}

          {activeTab === 'biketune' && (() => {
            const activeTuneMeta = tunableFrames.find((f) => f.frameKey === selectedTuneFrameKey);
            const savedWeightKg = resolveFrameWeightKg(
              selectedTuneFrameKey,
              studioState.bikeTunes,
              activeTuneMeta?.chassis
            );
            const savedAccelFactor = resolveFrameAccelFactor(
              selectedTuneFrameKey,
              studioState.bikeTunes
            );
            const savedHopHeightM = resolveFrameHopHeightM(
              selectedTuneFrameKey,
              studioState.bikeTunes
            );
            const savedWheelieAngleDeg = resolveFrameWheelieAngleDeg(
              selectedTuneFrameKey,
              studioState.bikeTunes
            );
            const isTuneDirty =
              Math.abs(tuneWeightKg - savedWeightKg) > 0.005 ||
              Math.abs(tuneAccelFactor - savedAccelFactor) > 0.005 ||
              Math.abs(tuneHopHeightM - savedHopHeightM) > 0.005 ||
              Math.abs(tuneWheelieAngleDeg - savedWheelieAngleDeg) > 0.1;
            const adjustWeight = (delta: number) => {
              const next = Math.max(
                MIN_FRAME_TUNE_WEIGHT_KG,
                Math.min(MAX_FRAME_TUNE_WEIGHT_KG, Number((tuneWeightKg + delta).toFixed(1)))
              );
              setTuneWeightKg(next);
            };
            const adjustAccel = (delta: number) => {
              const next = Math.max(
                MIN_FRAME_TUNE_ACCEL,
                Math.min(MAX_FRAME_TUNE_ACCEL, Number((tuneAccelFactor + delta).toFixed(2)))
              );
              setTuneAccelFactor(next);
            };
            const adjustHopHeight = (delta: number) => {
              const next = Math.max(
                MIN_FRAME_TUNE_HOP_HEIGHT_M,
                Math.min(MAX_FRAME_TUNE_HOP_HEIGHT_M, Number((tuneHopHeightM + delta).toFixed(2)))
              );
              setTuneHopHeightM(next);
            };
            const adjustWheelieAngle = (delta: number) => {
              const next = Math.max(
                MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG,
                Math.min(
                  MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG,
                  Math.round(tuneWheelieAngleDeg + delta)
                )
              );
              setTuneWheelieAngleDeg(next);
            };
            return (
            <>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                <div className="space-y-1.5 pb-2 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Select Frameset / Custom Bike
                    </span>
                    {isTuneDirty && (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-400/20 border border-amber-400/50 text-amber-300">
                        Unsaved
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-stone-400 leading-snug">
                    Weight, acceleration, hop height, and wheelie target angle are tuned per frameset.
                  </p>
                  <div className="space-y-1 max-h-28 md:max-h-40 overflow-y-auto pr-0.5">
                    {tunableFrames.map((item) => {
                      const isSel = item.frameKey === selectedTuneFrameKey;
                      const effWeight = resolveFrameWeightKg(
                        item.frameKey,
                        studioState.bikeTunes,
                        item.chassis
                      );
                      const effAccel = resolveFrameAccelFactor(
                        item.frameKey,
                        studioState.bikeTunes
                      );
                      const effHop = resolveFrameHopHeightM(
                        item.frameKey,
                        studioState.bikeTunes
                      );
                      const effWheelie = resolveFrameWheelieAngleDeg(
                        item.frameKey,
                        studioState.bikeTunes
                      );
                      return (
                        <button
                          key={item.frameKey}
                          type="button"
                          data-testid={`biketune-frame-${item.frameKey}`}
                          onClick={() => setSelectedTuneFrameKey(item.frameKey)}
                          className={`w-full text-left px-2 py-1.5 rounded-md border text-[10px] transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                              : 'bg-stone-950 border-stone-800 text-stone-200 hover:border-stone-600'
                          }`}
                        >
                          <div className="truncate">{item.label}</div>
                          <div
                            className={`text-[9px] font-mono-num mt-0.5 ${
                              isSel ? 'text-stone-800' : 'text-stone-400'
                            }`}
                          >
                            {effWeight.toFixed(1)} kg · ×{effAccel.toFixed(2)} · Hop{' '}
                            {effHop.toFixed(2)}m · {Math.round(effWheelie)}°
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weight Tuning */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                      Frame Weight (kg)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease Frame Weight"
                        onClick={() => adjustWeight(-0.1)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-sky-300 cursor-pointer"
                      >
                        −
                      </button>
                      <div className="w-16">
                        <PrecisionNumberInput
                          ariaLabel="Frame Weight Kilograms"
                          value={tuneWeightKg}
                          min={MIN_FRAME_TUNE_WEIGHT_KG}
                          max={MAX_FRAME_TUNE_WEIGHT_KG}
                          step={0.1}
                          decimals={1}
                          onChange={(v) => setTuneWeightKg(v)}
                          className="w-full px-1.5 py-0.5 text-[11px] font-mono-num text-right bg-stone-950 border border-stone-700 rounded text-sky-300 focus:outline-none focus:border-sky-400"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Increase Frame Weight"
                        onClick={() => adjustWeight(0.1)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-sky-300 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid="biketune-weight-slider"
                    aria-label="Frame Weight Slider"
                    min={MIN_FRAME_TUNE_WEIGHT_KG}
                    max={MAX_FRAME_TUNE_WEIGHT_KG}
                    step={0.1}
                    value={tuneWeightKg}
                    onChange={(e) => setTuneWeightKg(Number(e.target.value))}
                    className="w-full h-6 accent-sky-400 cursor-pointer touch-pan-x"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>{MIN_FRAME_TUNE_WEIGHT_KG.toFixed(1)} kg (Ultra Light)</span>
                    <span>{MAX_FRAME_TUNE_WEIGHT_KG.toFixed(1)} kg (Heavy)</span>
                  </div>
                </div>

                {/* Acceleration Multiplier */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      Acceleration Tune
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease Acceleration Tune"
                        onClick={() => adjustAccel(-0.05)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-emerald-300 cursor-pointer"
                      >
                        −
                      </button>
                      <div className="w-16">
                        <PrecisionNumberInput
                          ariaLabel="Frame Acceleration Multiplier"
                          value={tuneAccelFactor}
                          min={MIN_FRAME_TUNE_ACCEL}
                          max={MAX_FRAME_TUNE_ACCEL}
                          step={0.05}
                          decimals={2}
                          onChange={(v) => setTuneAccelFactor(v)}
                          className="w-full px-1.5 py-0.5 text-[11px] font-mono-num text-right bg-stone-950 border border-stone-700 rounded text-emerald-300 focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Increase Acceleration Tune"
                        onClick={() => adjustAccel(0.05)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-emerald-300 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid="biketune-accel-slider"
                    aria-label="Frame Acceleration Slider"
                    min={MIN_FRAME_TUNE_ACCEL}
                    max={MAX_FRAME_TUNE_ACCEL}
                    step={0.05}
                    value={tuneAccelFactor}
                    onChange={(e) => setTuneAccelFactor(Number(e.target.value))}
                    className="w-full h-6 accent-emerald-400 cursor-pointer touch-pan-x"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>{MIN_FRAME_TUNE_ACCEL.toFixed(2)}× (Slow Launch)</span>
                    <span>{MAX_FRAME_TUNE_ACCEL.toFixed(2)}× (Snappy)</span>
                  </div>
                </div>

                {/* Bunny Hop Height */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-violet-400">
                      Hop Height (m)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease Hop Height"
                        onClick={() => adjustHopHeight(-0.05)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-violet-300 cursor-pointer"
                      >
                        −
                      </button>
                      <div className="w-16">
                        <PrecisionNumberInput
                          ariaLabel="Hop Height Meters"
                          value={tuneHopHeightM}
                          min={MIN_FRAME_TUNE_HOP_HEIGHT_M}
                          max={MAX_FRAME_TUNE_HOP_HEIGHT_M}
                          step={0.05}
                          decimals={2}
                          onChange={(v) => setTuneHopHeightM(v)}
                          className="w-full px-1.5 py-0.5 text-[11px] font-mono-num text-right bg-stone-950 border border-stone-700 rounded text-violet-300 focus:outline-none focus:border-violet-400"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Increase Hop Height"
                        onClick={() => adjustHopHeight(0.05)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-violet-300 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid="biketune-hop-slider"
                    aria-label="Hop Height Slider"
                    min={MIN_FRAME_TUNE_HOP_HEIGHT_M}
                    max={MAX_FRAME_TUNE_HOP_HEIGHT_M}
                    step={0.05}
                    value={tuneHopHeightM}
                    onChange={(e) => setTuneHopHeightM(Number(e.target.value))}
                    className="w-full h-6 accent-violet-400 cursor-pointer touch-pan-x"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>{MIN_FRAME_TUNE_HOP_HEIGHT_M.toFixed(2)} m (Low Curb)</span>
                    <span>{MAX_FRAME_TUNE_HOP_HEIGHT_M.toFixed(2)} m (High Jump)</span>
                  </div>
                </div>

                {/* Wheelie Angle */}
                <div className="space-y-1.5 pb-2.5 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                      Wheelie Angle (°)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease Wheelie Angle"
                        onClick={() => adjustWheelieAngle(-1)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-orange-300 cursor-pointer"
                      >
                        −
                      </button>
                      <div className="w-16">
                        <PrecisionNumberInput
                          ariaLabel="Wheelie Angle Degrees"
                          value={tuneWheelieAngleDeg}
                          min={MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG}
                          max={MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG}
                          step={1}
                          decimals={0}
                          onChange={(v) => setTuneWheelieAngleDeg(Math.round(v))}
                          className="w-full px-1.5 py-0.5 text-[11px] font-mono-num text-right bg-stone-950 border border-stone-700 rounded text-orange-300 focus:outline-none focus:border-orange-400"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Increase Wheelie Angle"
                        onClick={() => adjustWheelieAngle(1)}
                        className="w-6 h-6 text-xs font-bold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-orange-300 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid="biketune-wheelie-slider"
                    aria-label="Wheelie Angle Slider"
                    min={MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG}
                    max={MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG}
                    step={1}
                    value={tuneWheelieAngleDeg}
                    onChange={(e) => setTuneWheelieAngleDeg(Math.round(Number(e.target.value)))}
                    className="w-full h-6 accent-orange-400 cursor-pointer touch-pan-x"
                  />
                  <div className="flex items-center justify-between text-[9px] text-stone-500">
                    <span>{MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG}° (Manual)</span>
                    <span>{MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG}° (12 O&apos;Clock)</span>
                  </div>
                </div>

                {/* Live Physics Readout */}
                <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 space-y-1">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Effective Acceleration Index
                  </div>
                  <div className="text-sm font-mono-num font-bold text-amber-300">
                    {Math.round(
                      (computeEffectiveBikeAccelScale(tuneWeightKg, tuneAccelFactor) / 0.64) * 100
                    )}
                    % of 7.0 kg Stock Baseline
                  </div>
                  <p className="text-[9px] text-stone-400 leading-snug">
                    Heavier bikes fall with stronger mass and accelerate slower; steep wheelies drift harder out of control.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="biketune-reset-btn"
                  onClick={() => {
                    const def = createDefaultDevBikeTuneSpec(
                      selectedTuneFrameKey,
                      activeTuneMeta?.chassis
                    );
                    setTuneWeightKg(def.weightKg);
                    setTuneAccelFactor(def.accelFactor);
                    setTuneHopHeightM(def.hopHeightM ?? DEFAULT_FRAME_TUNE_HOP_HEIGHT_M);
                    setTuneWheelieAngleDeg(
                      def.wheelieAngleDeg ?? DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG
                    );
                    void handleSaveBikeTune(def);
                  }}
                  className="w-full py-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 rounded-md cursor-pointer"
                >
                  Reset Frame to Stock Physics Defaults
                </button>
              </div>

              <div className="p-2.5 border-t border-stone-800 bg-stone-950 shrink-0 space-y-1.5">
                {tuneBanner && (
                  <div
                    data-testid="biketune-status-banner"
                    className="px-2 py-1 text-[10px] bg-amber-500/10 border border-amber-500/40 text-amber-200 rounded leading-snug"
                  >
                    {tuneBanner}
                  </div>
                )}
                <button
                  type="button"
                  data-testid="dev-save-biketune"
                  disabled={tuneSaving}
                  onClick={() => void handleSaveBikeTune()}
                  className="w-full py-2 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
                >
                  {tuneSaving ? 'Saving Bike Tune…' : 'Save Bike Tune'}
                </button>
                <p className="text-[9px] text-stone-400 text-center leading-snug">
                  Updates weight, acceleration, hop height &amp; wheelie angle live and exports with .brks.
                </p>
              </div>
            </>
            );
          })()}

          {activeTab === 'availability' && (
            <div className="flex-1 flex flex-col justify-between p-3 space-y-3 overflow-y-auto">
              <div className="space-y-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Multi-Select &amp; Batch Tools
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    Toggle multiple items Available or Unavailable separately for Dev (Kaito) or Players.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-1 text-center">
                  <div className="p-1.5 rounded-lg bg-stone-950 border border-amber-500/40">
                    <div className="text-xs font-mono-num font-bold text-amber-300">
                      {devOnCount}
                    </div>
                    <div className="text-[9px] text-stone-400">Dev On</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-stone-950 border border-sky-500/40">
                    <div className="text-xs font-mono-num font-bold text-sky-300">
                      {playersOnCount}
                    </div>
                    <div className="text-[9px] text-stone-400">Players On</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-stone-950 border border-rose-500/40">
                    <div className="text-xs font-mono-num font-bold text-rose-400">
                      {bothOffCount}
                    </div>
                    <div className="text-[9px] text-stone-400">All Off</div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-stone-800">
                  <div className="text-[10px] font-semibold text-stone-300">
                    Selected: {selectedAvailIds.size} item(s)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAvailIds(new Set(filteredAvailItems.map((i) => i.id)))
                      }
                      className="py-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-stone-200 cursor-pointer"
                    >
                      Select Visible
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAvailIds(new Set())}
                      className="py-1.5 text-[10px] font-semibold bg-stone-950 hover:bg-stone-800 border border-stone-700 rounded text-stone-300 cursor-pointer"
                    >
                      Clear Select
                    </button>
                  </div>

                  <div className="pt-1 space-y-1">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                      Available (Green)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        data-testid="avail-batch-dev-green"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedAudience({ dev: true })}
                        className="py-1.5 text-[10px] font-bold bg-emerald-700 hover:bg-emerald-600 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                      >
                        Available for Dev
                      </button>
                      <button
                        type="button"
                        data-testid="avail-batch-players-green"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedAudience({ players: true })}
                        className="py-1.5 text-[10px] font-bold bg-emerald-700 hover:bg-emerald-600 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                      >
                        Available for Players
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid="avail-batch-green"
                      disabled={selectedAvailIds.size === 0}
                      onClick={() =>
                        handleBatchSetSelectedAudience({ dev: true, players: true })
                      }
                      className="w-full py-1.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                    >
                      Available for Both
                    </button>
                  </div>

                  <div className="pt-1 space-y-1">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-rose-400">
                      Unavailable (Red)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        data-testid="avail-batch-dev-red"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedAudience({ dev: false })}
                        className="py-1.5 text-[10px] font-bold bg-rose-700 hover:bg-rose-600 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                      >
                        Unavailable for Dev
                      </button>
                      <button
                        type="button"
                        data-testid="avail-batch-players-red"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedAudience({ players: false })}
                        className="py-1.5 text-[10px] font-bold bg-rose-700 hover:bg-rose-600 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                      >
                        Unavailable for Players
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid="avail-batch-red"
                      disabled={selectedAvailIds.size === 0}
                      onClick={() =>
                        handleBatchSetSelectedAudience({ dev: false, players: false })
                      }
                      className="w-full py-1.5 text-[11px] font-bold bg-rose-600 hover:bg-rose-500 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer"
                    >
                      Unavailable for Both
                    </button>
                  </div>
                  <div className="pt-1.5 mt-1 border-t border-stone-800 space-y-1.5">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-amber-400">
                      Batch Pricing (Selected)
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step={50}
                        data-testid="avail-batch-price-input"
                        value={batchPriceInput}
                        onChange={(e) => setBatchPriceInput(e.target.value)}
                        placeholder="Price ₱"
                        className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        data-testid="avail-batch-set-price"
                        disabled={selectedAvailIds.size === 0 || batchPriceInput.trim() === ''}
                        onClick={() => handleBatchSetSelectedPrice()}
                        className="px-2.5 py-1 text-[10px] font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-md cursor-pointer shrink-0"
                      >
                        Set
                      </button>
                      <button
                        type="button"
                        data-testid="avail-batch-set-free"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedPrice(0)}
                        className="px-2 py-1 text-[10px] font-bold bg-emerald-700 hover:bg-emerald-600 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-md cursor-pointer shrink-0"
                      >
                        Free
                      </button>
                    </div>
                  </div>
                  <div className="pt-1.5 mt-1 border-t border-stone-800 space-y-1.5">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-rose-300">
                      Batch Limited Stock (Selected Bikes)
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        data-testid="avail-batch-stock-input"
                        value={batchStockInput}
                        onChange={(e) => setBatchStockInput(e.target.value)}
                        placeholder="Limit (0 = Unlim)"
                        className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono-num bg-stone-950 border border-stone-700 rounded text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        data-testid="avail-batch-set-stock"
                        disabled={selectedAvailIds.size === 0 || batchStockInput.trim() === ''}
                        onClick={() => handleBatchSetSelectedStockLimit()}
                        className="px-2.5 py-1 text-[10px] font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-md cursor-pointer shrink-0"
                      >
                        Set
                      </button>
                      <button
                        type="button"
                        data-testid="avail-batch-set-unlimited"
                        disabled={selectedAvailIds.size === 0}
                        onClick={() => handleBatchSetSelectedStockLimit(0)}
                        className="px-2 py-1 text-[10px] font-bold bg-stone-800 hover:bg-stone-700 disabled:bg-stone-900 disabled:text-stone-600 text-stone-200 rounded-md cursor-pointer shrink-0"
                      >
                        Unlim
                      </button>
                    </div>
                  </div>
                </div>

                {availError && (
                  <div className="text-[11px] text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded p-2">
                    {availError}
                  </div>
                )}
                {availNotice && (
                  <div className="text-[11px] text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 rounded p-2">
                    {availNotice}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-stone-800 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-stone-400">
                  <span>Pending edits: {pendingChangesCount}</span>
                  {pendingChangesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStagedAvailability(syncAvailabilityMapFromState(studioState.availability));
                        setStagedPricing(buildEffectivePricingMap(studioState));
                        setStagedStockLimits(normalizeStockLimitsMap(studioState.stockLimits));
                        setResetStockClaimIds(new Set());
                        setAvailNotice(null);
                      }}
                      className="text-amber-300 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="dev-save-pricing"
                  disabled={savingPrices || pendingPriceChangesCount === 0}
                  onClick={handleSavePricesNow}
                  className="w-full py-2 text-[11px] font-display font-bold bg-emerald-600 hover:bg-emerald-500 disabled:bg-stone-800 disabled:text-stone-500 text-white rounded-lg cursor-pointer"
                >
                  {savingPrices
                    ? 'Saving Live Updates…'
                    : `Save Prices & Stock Live (${pendingPriceChangesCount})`}
                </button>
                <button
                  type="button"
                  data-testid="dev-apply-availability"
                  disabled={applyingAvailability}
                  onClick={handleApplyAvailabilityUpdate}
                  className="w-full py-2.5 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
                >
                  {applyingAvailability ? 'Updating Game…' : 'Apply Update to Game'}
                </button>
                <p className="text-[9px] text-stone-400 leading-snug text-center">
                  Save Prices &amp; Stock pushes limits &amp; pricing instantly. Dev-only availability edits update only you without disturbing live players.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'version' && (
            <form
              onSubmit={handlePublishVersion}
              className="flex-1 flex flex-col justify-between p-3 space-y-3 overflow-y-auto"
            >
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Publish Update &amp; News
                </div>

                <div>
                  <span className="block text-[10px] font-semibold text-stone-400 mb-1">
                    Update Type
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="dev-bump-major"
                      onClick={() => setBumpType('major')}
                      className={`py-2 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        bumpType === 'major'
                          ? 'bg-amber-400 border-amber-300 text-stone-950'
                          : 'bg-stone-950 border-stone-800 text-stone-300'
                      }`}
                    >
                      Major (+0.1.0)
                    </button>
                    <button
                      type="button"
                      data-testid="dev-bump-minor"
                      onClick={() => setBumpType('minor')}
                      className={`py-2 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        bumpType === 'minor'
                          ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                          : 'bg-stone-950 border-stone-800 text-stone-300'
                      }`}
                    >
                      QoL (+0.0.1)
                    </button>
                  </div>
                  <div className="mt-1.5 text-[11px] font-mono-num text-amber-300">
                    Next Version: {formatVersionBadge(nextVersionPreview)}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-stone-400 mb-1">
                    Update Title
                  </label>
                  <input
                    type="text"
                    value={releaseTitle}
                    onChange={(e) => setReleaseTitle(e.target.value)}
                    placeholder={
                      bumpType === 'major'
                        ? 'e.g. Track Frames & Crit Season'
                        : 'e.g. Drivetrain & Physics QoL'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-stone-400 mb-1">
                    News / Changelog Notes (1 per line)
                  </label>
                  <textarea
                    rows={6}
                    value={releaseNotesText}
                    onChange={(e) => setReleaseNotesText(e.target.value)}
                    placeholder={'- Added custom chassis bike\n- Refined steering clearance'}
                    className="w-full px-2.5 py-1.5 text-xs bg-stone-950 border border-stone-700 rounded-md text-stone-100 focus:outline-none focus:border-amber-400 resize-y"
                  />
                </div>

                {versionBanner && (
                  <div className="text-[11px] text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 rounded p-2">
                    {versionBanner}
                  </div>
                )}
              </div>

              <button
                type="submit"
                data-testid="dev-publish-version-btn"
                disabled={publishingVersion}
                className="w-full py-2.5 text-xs font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 text-stone-950 rounded-lg cursor-pointer"
              >
                {publishingVersion
                  ? 'Publishing…'
                  : `Publish ${formatVersionBadge(nextVersionPreview)}`}
              </button>
            </form>
          )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
};
