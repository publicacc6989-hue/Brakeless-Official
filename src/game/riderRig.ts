import * as THREE from 'three';
import {
  createDefaultDevCameraRigConfig,
  createDefaultDevCharacterRigConfig,
  normalizeDevCameraRigConfig,
  normalizeDevCharacterRigConfig,
} from './devStudioMath';
import type {
  DevCameraRigConfig,
  DevCharacterRigConfig,
  DevSprintRigConfig,
  DevSprintRigPointId,
} from './devStudioTypes';
import { solveTwoBoneIK, Vec3Like } from './ik';
import {
  type BentSpineSample,
  computeCyclistHandFrame,
  evaluateBentSpineLocal,
  getCachedJayJoGlb,
  HAND_GRIP_ALONG_WRIST_M,
  HAND_GRIP_PALM_OFFSET_M,
  instantiateRiggedJayJo,
  JAYJO_BASE_ANKLE_TO_SOLE,
  JAYJO_REST_METRICS,
  onJayJoGlbReady,
  type RiggedJayJoInstance,
} from './jayjoCharacterGlb';
import {
  type AutoRiggedCharacterInstance,
  getRegisteredAutoRigCharacter,
  instantiateAutoRigCharacter,
  onAutoRigCharactersChange,
} from './customCharacterRig';
import type { DevAutoRigCharacterSpec } from './devStudioTypes';
import { buildJerseyCanvasTexture } from './textures';
import {
  DEFAULT_RIDER_CUSTOMIZATION,
  JERSEY_DESIGNS,
  normalizeCharacterVariantId,
  RiderCustomization,
} from './types';

export interface RiderRig {
  root: THREE.Group;
  faceAnchor: THREE.Object3D;
  chestAnchor: THREE.Object3D;
  /** Baseline (un-offset) local camera mount transforms inside headGroup (firstperson) and torsoGroup (chest) */
  baseCameraMounts: {
    firstperson: { pos: THREE.Vector3; quat: THREE.Quaternion };
    chest: { pos: THREE.Vector3; quat: THREE.Quaternion };
  };
  /** Baseline (un-offset) 3D positions of rig constraint anchors in framePivot space */
  baseAnchors: Record<DevSprintRigPointId, THREE.Vector3>;
  /** Final solved 3D joint positions in framePivot space */
  joints: {
    hips: THREE.Vector3;
    chest: THREE.Vector3;
    head: THREE.Vector3;
    hipL: THREE.Vector3;
    hipR: THREE.Vector3;
    kneeL: THREE.Vector3;
    kneeR: THREE.Vector3;
    footL: THREE.Vector3;
    footR: THREE.Vector3;
    shoulderL: THREE.Vector3;
    shoulderR: THREE.Vector3;
    elbowL: THREE.Vector3;
    elbowR: THREE.Vector3;
    handL: THREE.Vector3;
    handR: THREE.Vector3;
  };
  setHeadHidden: (hidden: boolean) => void;
  setTorsoHidden: (hidden: boolean) => void;
  setCharacterConfig?: (cfg?: DevCharacterRigConfig | null) => void;
  setCameraConfig?: (cfg?: DevCameraRigConfig | null) => void;
  updatePose: (params: {
    leftPedal: THREE.Vector3;
    rightPedal: THREE.Vector3;
    leftGrip: THREE.Vector3;
    rightGrip: THREE.Vector3;
    saddlePos: THREE.Vector3;
    tuckAmount: number; // 0..1 aero tuck
    sprintAmount: number; // 0..1 standing out-of-the-saddle sprint
    skidAmount: number; // 0..1 weight forward over bars
    leanAngle: number;
    bikeRockAngle?: number;
    isMtb?: boolean;
    brakeAmount?: number;
    aeroAmount?: number; // 0..1 solo front aero tuck
    windAmount?: number; // 0..1 wind gust ducking
    barPitchBias?: number; // handlebar grip pitch bias
    ragdollAmount?: number; // 0..1 crashed tumble
    ragdollSeed?: number;
    stopAmount?: number; // 0..1 stopped idle pose with foot planted on ground
    stopTiltAngle?: number; // bike roll angle while stopped (radians)
    reverseWalkAmount?: number; // 0..1 reverse push walk cycle when braking from stop
    reversePhase?: number; // reverse walk stride phase (radians)
    windGustAmount?: number; // 0..1 visible aerodynamic wind streaks around rider
    hopAmount?: number; // 0..1 airborne / bunny-hop crouch
    wheelieAmount?: number; // 0..1 eased wheelie posture compensation
    sprintConfig?: DevSprintRigConfig | null;
    characterConfig?: DevCharacterRigConfig | null;
    cameraConfig?: DevCameraRigConfig | null;
    dt?: number;
  }) => void;
  dispose: () => void;
}

const _upAxis = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _hipL: Vec3Like = { x: 0, y: 0, z: 0 };
const _hipR: Vec3Like = { x: 0, y: 0, z: 0 };
const _kneeL: Vec3Like = { x: 0, y: 0, z: 0 };
const _kneeR: Vec3Like = { x: 0, y: 0, z: 0 };
const _footL: Vec3Like = { x: 0, y: 0, z: 0 };
const _footR: Vec3Like = { x: 0, y: 0, z: 0 };
const _shoulderL: Vec3Like = { x: 0, y: 0, z: 0 };
const _shoulderR: Vec3Like = { x: 0, y: 0, z: 0 };
const _elbowL: Vec3Like = { x: 0, y: 0, z: 0 };
const _elbowR: Vec3Like = { x: 0, y: 0, z: 0 };
const _handL: Vec3Like = { x: 0, y: 0, z: 0 };
const _handR: Vec3Like = { x: 0, y: 0, z: 0 };
const _kneePoleL: Vec3Like = { x: 0, y: 0.28, z: -1.0 };
const _kneePoleR: Vec3Like = { x: 0, y: 0.28, z: -1.0 };
const _baseKneePoleL: Vec3Like = { x: 0, y: 0.28, z: -1.0 };
const _baseKneePoleR: Vec3Like = { x: 0, y: 0.28, z: -1.0 };
const _baseElbowMidL: Vec3Like = { x: 0, y: 0, z: 0 };
const _baseElbowMidR: Vec3Like = { x: 0, y: 0, z: 0 };
const _baseKneeMidL: Vec3Like = { x: 0, y: 0, z: 0 };
const _baseKneeMidR: Vec3Like = { x: 0, y: 0, z: 0 };
const _headWorldOff = new THREE.Vector3();
const _chestLocalVec = new THREE.Vector3();
const _headTargetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _headTargetQuat = new THREE.Quaternion();
const _seatedHeadEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _seatedHeadQuat = new THREE.Quaternion();
const _frameRollEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _headParentQuat = new THREE.Quaternion();
const _torsoLocalQuat = new THREE.Quaternion();
const _chestCamTargetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _chestCamTargetQuat = new THREE.Quaternion();
const _chestCamParentQuat = new THREE.Quaternion();
const _jayjoHeadWorldQuat = new THREE.Quaternion();
const _jayjoTorsoUpDir = new THREE.Vector3();
const _jayjoTorsoForwardDir = new THREE.Vector3();
const _jayjoPelvisForwardDir = new THREE.Vector3();
const _pelvisSwayEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pelvisSwayQuat = new THREE.Quaternion();
const _jayjoNeckVec = new THREE.Vector3();
const _jayjoNeckPos: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoKneePoleL: Vec3Like = { x: 0, y: 0, z: -1 };
const _jayjoKneePoleR: Vec3Like = { x: 0, y: 0, z: -1 };
const _jayjoElbowPoleL: Vec3Like = { x: 0, y: 0, z: 1 };
const _jayjoElbowPoleR: Vec3Like = { x: 0, y: 0, z: 1 };
const _jayjoElbowL: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoElbowR: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoWristL: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoWristR: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoWristTarget: Vec3Like = { x: 0, y: 0, z: 0 };
const _jayjoBarRight: Vec3Like = { x: 1, y: 0, z: 0 };
const _jayjoHandDir: Vec3Like = { x: 0, y: 0, z: -1 };
const _jayjoHandPole: Vec3Like = { x: 1, y: 0, z: 0 };
const _jayjoHandPalm: Vec3Like = { x: 0, y: -1, z: 0 };
const _camMountOff = new THREE.Vector3();
const _camMountEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _camMountQuat = new THREE.Quaternion();

function positionLimbSegment(
  mesh: THREE.Object3D,
  start: Vec3Like,
  end: Vec3Like
): void {
  const mx = (start.x + end.x) * 0.5;
  const my = (start.y + end.y) * 0.5;
  const mz = (start.z + end.z) * 0.5;
  mesh.position.set(mx, my, mz);
  _dir.set(end.x - start.x, end.y - start.y, end.z - start.z);
  const len = _dir.length();
  if (len > 1e-5) {
    _dir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(_upAxis, _dir);
  }
}

/**
 * Skinned JayJo 3D GLB character rider rig (with lightweight procedural fallback when GLB is pending):
 * - Auto-rigged 16-bone skeleton (pelvis, waist, chest, head, thighs, calves, sneakers, arms, hands)
 * - Supports DevCharacterRigConfig scaling, proportions, and on-bike placement offsets
 * - Preserves 2-bone IK pedaling, spider sprint lean/constraints, wind ribbons, FPV/chest anchors, crash ragdoll, and stopped foot-down
 */
export function buildRiderRig(
  accentColorHex: string,
  customization?: Partial<RiderCustomization>,
  initialCharacterConfig?: DevCharacterRigConfig | null,
  initialCameraConfig?: DevCameraRigConfig | null
): RiderRig {
  const riderCfg: RiderCustomization = {
    ...DEFAULT_RIDER_CUSTOMIZATION,
    ...customization,
  };
  const variantId = normalizeCharacterVariantId(riderCfg.characterVariant);
  const jerseyDesign =
    JERSEY_DESIGNS.find((j) => j.id === riderCfg.jerseyId) ?? JERSEY_DESIGNS[0];

  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  let activeCharConfig: DevCharacterRigConfig = initialCharacterConfig
    ? normalizeDevCharacterRigConfig(initialCharacterConfig)
    : createDefaultDevCharacterRigConfig();
  let activeCameraConfig: DevCameraRigConfig = initialCameraConfig
    ? normalizeDevCameraRigConfig(initialCameraConfig)
    : createDefaultDevCameraRigConfig();
  let headHiddenState = false;
  let torsoHiddenState = false;
  let riggedJayJo: RiggedJayJoInstance | null = null;
  let cancelJayJoSub: (() => void) | null = null;
  let autoRigInstance: AutoRiggedCharacterInstance | null = null;
  let autoRigSpec: DevAutoRigCharacterSpec | null = null;
  let cancelAutoRigSub: (() => void) | null = null;
  let autoRigMountSeq = 0;
  let disposed = false;

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(riderCfg.skinTone),
    roughness: 0.62,
    metalness: 0.02,
  });
  const jerseyMap = buildJerseyCanvasTexture(riderCfg.jerseyId);
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyMap,
    roughness: 0.68,
    metalness: 0.04,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(jerseyDesign.primary),
    roughness: 0.68,
    metalness: 0.05,
  });
  const bibMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.72,
    metalness: 0.06,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f5,
    roughness: 0.65,
    metalness: 0.02,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentColorHex),
    roughness: 0.55,
    metalness: 0.1,
  });
  const shoeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.1,
    clearcoat: 0.4,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
  });

  disposables.push(
    skinMat,
    jerseyMap,
    jerseyMat,
    sleeveMat,
    bibMat,
    sockMat,
    gloveMat,
    shoeMat,
    shoeSoleMat
  );

  const THIGH_LEN = 0.47;
  const CALF_LEN = 0.46;
  const UPPER_ARM_LEN = 0.32;
  const FOREARM_LEN = 0.305;

  // Anatomical Pelvis / Bib Chamois
  const pelvisGeo = new THREE.CapsuleGeometry(0.072, 0.11, 8, 12);
  pelvisGeo.rotateZ(Math.PI / 2);
  disposables.push(pelvisGeo);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, bibMat);
  pelvisMesh.scale.set(1.06, 0.95, 0.88);
  pelvisMesh.castShadow = true;
  root.add(pelvisMesh);

  // Sculpted Human Torso + Ribcage + Waist + Back Pockets
  const torsoGroup = new THREE.Group();
  root.add(torsoGroup);

  const waistGeo = new THREE.CylinderGeometry(0.114, 0.094, 0.17, 14);
  const chestGeo = new THREE.CylinderGeometry(0.132, 0.112, 0.24, 14);
  const chestCapGeo = new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const pocketGeo = new THREE.BoxGeometry(0.155, 0.09, 0.028);
  const shoulderCollarGeo = new THREE.CapsuleGeometry(0.044, 0.29, 8, 12);
  shoulderCollarGeo.rotateZ(Math.PI / 2);
  disposables.push(waistGeo, chestGeo, chestCapGeo, pocketGeo, shoulderCollarGeo);

  const waistMesh = new THREE.Mesh(waistGeo, jerseyMat);
  waistMesh.position.y = 0.14;
  waistMesh.scale.set(1.08, 1, 0.72);
  waistMesh.castShadow = true;

  const chestMesh = new THREE.Mesh(chestGeo, jerseyMat);
  chestMesh.position.y = 0.335;
  chestMesh.scale.set(1.16, 1, 0.76);
  chestMesh.castShadow = true;

  const chestCap = new THREE.Mesh(chestCapGeo, jerseyMat);
  chestCap.position.y = 0.445;
  chestCap.scale.set(1.16, 0.48, 0.76);

  const backPockets = new THREE.Mesh(pocketGeo, sleeveMat);
  backPockets.position.set(0, 0.13, 0.072);

  const collarMesh = new THREE.Mesh(shoulderCollarGeo, sleeveMat);
  collarMesh.position.set(0, 0.468, 0);

  torsoGroup.add(waistMesh, chestMesh, chestCap, backPockets, collarMesh);

  // Head & Neck Frame (FPV faceAnchor & Chest cam anchor; old procedural shape head meshes removed)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.525, -0.02);
  torsoGroup.add(headGroup);

  const faceAnchor = new THREE.Object3D();
  faceAnchor.name = 'rider_face_anchor';
  faceAnchor.position.set(0, 0.134, -0.095);
  headGroup.add(faceAnchor);

  const chestAnchor = new THREE.Object3D();
  chestAnchor.name = 'rider_chest_anchor';
  chestAnchor.position.set(0, 0.335, -0.155);
  torsoGroup.add(chestAnchor);

  // Sculpted Human Legs & Arms (Thighs with bib-short upper sleeve + exposed lower quad, Calves with sock + exposed calf)
  const buildThighGroup = () => {
    const g = new THREE.Group();
    const upperBibGeo = new THREE.CylinderGeometry(0.062, 0.055, THIGH_LEN * 0.62, 12);
    const lowerSkinGeo = new THREE.CylinderGeometry(0.052, 0.042, THIGH_LEN * 0.42, 12);
    const kneeCapGeo = new THREE.SphereGeometry(0.042, 10, 10);
    disposables.push(upperBibGeo, lowerSkinGeo, kneeCapGeo);

    const upperBib = new THREE.Mesh(upperBibGeo, bibMat);
    upperBib.position.y = -THIGH_LEN * 0.19;
    upperBib.castShadow = true;

    const lowerSkin = new THREE.Mesh(lowerSkinGeo, skinMat);
    lowerSkin.position.y = THIGH_LEN * 0.26;
    lowerSkin.castShadow = true;

    const kneeCap = new THREE.Mesh(kneeCapGeo, skinMat);
    kneeCap.position.y = THIGH_LEN * 0.46;

    g.add(upperBib, lowerSkin, kneeCap);
    root.add(g);
    return g;
  };

  const buildCalfGroup = () => {
    const g = new THREE.Group();
    const calfMuscleGeo = new THREE.CylinderGeometry(0.044, 0.032, CALF_LEN * 0.62, 12);
    const sockGeo = new THREE.CylinderGeometry(0.033, 0.028, CALF_LEN * 0.36, 10);
    disposables.push(calfMuscleGeo, sockGeo);

    const calfSkin = new THREE.Mesh(calfMuscleGeo, skinMat);
    calfSkin.position.y = -CALF_LEN * 0.16;
    calfSkin.castShadow = true;

    const sock = new THREE.Mesh(sockGeo, sockMat);
    sock.position.y = CALF_LEN * 0.28;
    sock.castShadow = true;

    g.add(calfSkin, sock);
    root.add(g);
    return g;
  };

  const buildUpperArmGroup = () => {
    const g = new THREE.Group();
    const sleeveGeo = new THREE.CylinderGeometry(0.045, 0.04, UPPER_ARM_LEN * 0.56, 10);
    const skinArmGeo = new THREE.CylinderGeometry(0.037, 0.031, UPPER_ARM_LEN * 0.48, 10);
    const elbowCapGeo = new THREE.SphereGeometry(0.031, 8, 8);
    disposables.push(sleeveGeo, skinArmGeo, elbowCapGeo);

    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.position.y = -UPPER_ARM_LEN * 0.2;
    sleeve.castShadow = true;

    const skinArm = new THREE.Mesh(skinArmGeo, skinMat);
    skinArm.position.y = UPPER_ARM_LEN * 0.22;
    skinArm.castShadow = true;

    const elbowCap = new THREE.Mesh(elbowCapGeo, skinMat);
    elbowCap.position.y = UPPER_ARM_LEN * 0.45;

    g.add(sleeve, skinArm, elbowCap);
    root.add(g);
    return g;
  };

  const buildForearmGroup = () => {
    const g = new THREE.Group();
    const foreGeo = new THREE.CylinderGeometry(0.031, 0.024, FOREARM_LEN * 0.85, 10);
    const gloveGeo = new THREE.BoxGeometry(0.044, 0.054, 0.042);
    disposables.push(foreGeo, gloveGeo);

    const fore = new THREE.Mesh(foreGeo, skinMat);
    fore.position.y = -FOREARM_LEN * 0.05;
    fore.castShadow = true;

    const glove = new THREE.Mesh(gloveGeo, gloveMat);
    glove.position.set(0, FOREARM_LEN * 0.45, -0.008);
    glove.castShadow = true;

    g.add(fore, glove);
    root.add(g);
    return g;
  };

  const buildShoeGroup = () => {
    const g = new THREE.Group();
    const upperGeo = new THREE.BoxGeometry(0.072, 0.036, 0.148);
    const soleGeo = new THREE.BoxGeometry(0.074, 0.011, 0.152);
    const strapGeo = new THREE.BoxGeometry(0.076, 0.01, 0.022);
    disposables.push(upperGeo, soleGeo, strapGeo);

    const upper = new THREE.Mesh(upperGeo, shoeMat);
    upper.castShadow = true;
    const sole = new THREE.Mesh(soleGeo, shoeSoleMat);
    sole.position.y = -0.018;
    const strap = new THREE.Mesh(strapGeo, gloveMat);
    strap.position.set(0, 0.01, -0.02);

    g.add(upper, sole, strap);
    root.add(g);
    return g;
  };

  const thighL = buildThighGroup();
  const thighR = buildThighGroup();
  const calfL = buildCalfGroup();
  const calfR = buildCalfGroup();
  const upperArmL = buildUpperArmGroup();
  const upperArmR = buildUpperArmGroup();
  const forearmL = buildForearmGroup();
  const forearmR = buildForearmGroup();
  const shoeL = buildShoeGroup();
  const shoeR = buildShoeGroup();

  const proceduralTorsoObjects: THREE.Object3D[] = [
    pelvisMesh,
    waistMesh,
    chestMesh,
    chestCap,
    backPockets,
    collarMesh,
  ];
  const proceduralLimbObjects: THREE.Object3D[] = [
    thighL,
    thighR,
    calfL,
    calfR,
    upperArmL,
    upperArmR,
    forearmL,
    forearmR,
    shoeL,
    shoeR,
  ];
  const setProceduralVisible = (visible: boolean) => {
    for (const obj of proceduralTorsoObjects) {
      obj.visible = visible && !torsoHiddenState;
    }
    for (const obj of proceduralLimbObjects) {
      obj.visible = visible;
    }
  };
  const isCustomAutoRigVariant = variantId.startsWith('custom:');
  const mountJayJoTemplate = () => {
    if (disposed || riggedJayJo || isCustomAutoRigVariant) return;
    const tpl = getCachedJayJoGlb(variantId);
    if (!tpl) return;
    riggedJayJo = instantiateRiggedJayJo(tpl, disposables);
    riggedJayJo.setHeadHidden(headHiddenState);
    riggedJayJo.setTorsoHidden(torsoHiddenState);
    root.add(riggedJayJo.group);
    setProceduralVisible(false);
  };
  const mountCustomAutoRig = () => {
    if (disposed || !isCustomAutoRigVariant) return;
    const foundSpec = getRegisteredAutoRigCharacter(variantId);
    if (!foundSpec) return;
    const seq = ++autoRigMountSeq;
    void instantiateAutoRigCharacter(foundSpec)
      .then((inst) => {
        if (disposed || seq !== autoRigMountSeq) {
          inst.dispose();
          return;
        }
        if (autoRigInstance) {
          root.remove(autoRigInstance.root);
          autoRigInstance.dispose();
        }
        autoRigInstance = inst;
        autoRigSpec = foundSpec;
        inst.setHeadHidden(headHiddenState);
        inst.setTorsoHidden(torsoHiddenState);
        root.add(inst.root);
        setProceduralVisible(false);
        reapplyLastPose();
      })
      .catch(() => {
        // Fallback to procedural cyclist if custom asset fails to decode
      });
  };
  if (isCustomAutoRigVariant) {
    mountCustomAutoRig();
  } else if (getCachedJayJoGlb(variantId)) {
    mountJayJoTemplate();
  }

  // Pooled 3D Front-Cone -> Body-Cylinder Aerodynamic Wind Ribbons wrapping bike + rider as a whole (parented to root, zero per-frame GC)
  const windGustGroup = new THREE.Group();
  windGustGroup.name = 'bike_rider_wind_gust';
  windGustGroup.visible = false;
  root.add(windGustGroup);

  const WIND_RIBBON_SEGS = 24;
  const WIND_VERT_COUNT = (WIND_RIBBON_SEGS + 1) * 2;
  const windRibbonIndices: number[] = [];
  for (let sIdx = 0; sIdx < WIND_RIBBON_SEGS; sIdx++) {
    const base = sIdx * 2;
    windRibbonIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const windStreakMat = new THREE.MeshBasicMaterial({
    color: 0xeef8ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(windStreakMat);

  interface WindEnvelopeSlot {
    mesh: THREE.Mesh;
    geo: THREE.BufferGeometry;
    posArr: Float32Array;
    posAttr: THREE.BufferAttribute;
    baseAngle: number;
    swirlDir: -1 | 1;
    swirlTurns: number;
    ringOffset: number;
    yJitter: number;
    arcSpan: number;
    halfWidth: number;
    phase: number;
    speed: number;
  }

  const WIND_SLOT_COUNT = 18;
  const windSlots: WindEnvelopeSlot[] = Array.from({ length: WIND_SLOT_COUNT }, (_, idx) => {
    const posArr = new Float32Array(WIND_VERT_COUNT * 3);
    const posAttr = new THREE.BufferAttribute(posArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setIndex(windRibbonIndices);
    disposables.push(geo);

    const m = new THREE.Mesh(geo, windStreakMat);
    m.frustumCulled = false;
    windGustGroup.add(m);

    const ring = idx % 4;
    const swirlDir: -1 | 1 = idx % 2 === 0 ? 1 : -1;
    const arcSpan = 0.34 + (idx % 3) * 0.06;
    return {
      mesh: m,
      geo,
      posArr,
      posAttr,
      baseAngle: (idx / WIND_SLOT_COUNT) * Math.PI * 2 + ring * 0.28,
      swirlDir,
      swirlTurns: 1.15 + (idx % 4) * 0.22,
      ringOffset: ring * 0.018,
      yJitter: ((idx % 5) - 2) * 0.015,
      arcSpan,
      halfWidth: 0.016 + (idx % 3) * 0.003,
      phase: ((idx * 0.17) % 1) * (1 + arcSpan),
      speed: 1.45 + (idx % 4) * 0.22,
    };
  });
  let windEase01 = 0;

  const _hipPos = new THREE.Vector3();
  const _shoulderOffset = new THREE.Vector3();
  const _torsoInvQuat = new THREE.Quaternion();
  const _bentSpinePt: BentSpineSample = { y: 0, z: 0, angle: 0 };
  const _jayjoHeadOffset: Vec3Like = { x: 0, y: 0, z: 0 };
  const _dynElbowPoleL: Vec3Like = { x: -0.35, y: -0.4, z: 0.85 };
  const _dynElbowPoleR: Vec3Like = { x: 0.35, y: -0.4, z: 0.85 };
  const _footGroundL: Vec3Like = { x: 0, y: 0, z: 0 };
  const _footGroundR: Vec3Like = { x: 0, y: 0, z: 0 };

  const sampleReverseFoot = (
    phase: number,
    sideSign: -1 | 1,
    rollZ: number,
    out: Vec3Like
  ) => {
    const tau = Math.PI * 2;
    const norm = (((phase % tau) + tau) % tau) / tau;
    let wz: number;
    let wy: number;
    if (norm <= 0.55) {
      const t = norm / 0.55;
      wz = 0.18 - t * 0.36;
      wy = 0.026;
    } else {
      const t = (norm - 0.55) / 0.45;
      wz = -0.18 + t * 0.36;
      wy = 0.026 + Math.sin(t * Math.PI) * 0.088;
    }
    const wx = sideSign * 0.245;
    const cosR = Math.cos(rollZ);
    const sinR = Math.sin(rollZ);
    out.x = wx * cosR + wy * sinR;
    out.y = -wx * sinR + wy * cosR;
    out.z = wz;
  };

  const baseCameraMounts: RiderRig['baseCameraMounts'] = {
    firstperson: { pos: new THREE.Vector3(0, 0.134, -0.095), quat: new THREE.Quaternion() },
    chest: { pos: new THREE.Vector3(0, 0.335, -0.145), quat: new THREE.Quaternion() },
  };
  const baseAnchors: RiderRig['baseAnchors'] = {
    hips: new THREE.Vector3(),
    torso: new THREE.Vector3(),
    head: new THREE.Vector3(),
    leftElbow: new THREE.Vector3(),
    rightElbow: new THREE.Vector3(),
    leftHand: new THREE.Vector3(),
    rightHand: new THREE.Vector3(),
    leftKnee: new THREE.Vector3(),
    rightKnee: new THREE.Vector3(),
  };
  const joints: RiderRig['joints'] = {
    hips: new THREE.Vector3(),
    chest: new THREE.Vector3(),
    head: new THREE.Vector3(),
    hipL: new THREE.Vector3(),
    hipR: new THREE.Vector3(),
    kneeL: new THREE.Vector3(),
    kneeR: new THREE.Vector3(),
    footL: new THREE.Vector3(),
    footR: new THREE.Vector3(),
    shoulderL: new THREE.Vector3(),
    shoulderR: new THREE.Vector3(),
    elbowL: new THREE.Vector3(),
    elbowR: new THREE.Vector3(),
    handL: new THREE.Vector3(),
    handR: new THREE.Vector3(),
  };

  const lastPosePedalL = new THREE.Vector3(-0.15, 0.28, 0);
  const lastPosePedalR = new THREE.Vector3(0.15, 0.42, 0);
  const lastPoseGripL = new THREE.Vector3(-0.22, 0.93, -0.44);
  const lastPoseGripR = new THREE.Vector3(0.22, 0.93, -0.44);
  const lastPoseSaddle = new THREE.Vector3(0, 0.97, 0.16);
  let lastPoseTuck = 0;
  let lastPoseSprint = 0;
  let lastPoseSkid = 0;
  let lastPoseLean = 0;
  let lastPoseRock = 0;
  let lastPoseIsMtb = false;
  let lastPoseBrake = 0;
  let lastPoseAero = 0;
  let lastPoseWind = 0;
  let lastPoseBarBias = 0;
  let lastPoseRagdoll = 0;
  let lastPoseRagdollSeed = 1;
  let lastPoseStop = 0;
  let lastPoseStopTilt = 0;
  let lastPoseReverseWalk = 0;
  let lastPoseReversePhase = 0;
  let lastPoseWindGust = 0;
  let lastPoseSprintCfg: DevSprintRigConfig | null = null;
  let hasLastPose = false;

  const updatePose: RiderRig['updatePose'] = ({
    leftPedal,
    rightPedal,
    leftGrip,
    rightGrip,
    saddlePos,
    tuckAmount,
    sprintAmount,
    skidAmount,
    leanAngle,
    bikeRockAngle = 0,
    isMtb = false,
    brakeAmount = 0,
    aeroAmount = 0,
    windAmount = 0,
    barPitchBias = 0,
    ragdollAmount = 0,
    ragdollSeed = 1,
    stopAmount = 0,
    stopTiltAngle = 0,
    reverseWalkAmount = 0,
    reversePhase = 0,
    windGustAmount = 0,
    hopAmount = 0,
    wheelieAmount = 0,
    sprintConfig = null,
    characterConfig = undefined,
    cameraConfig = undefined,
    dt = 0.016,
  }) => {
    if (characterConfig !== undefined) {
      activeCharConfig = characterConfig
        ? normalizeDevCharacterRigConfig(characterConfig)
        : createDefaultDevCharacterRigConfig();
    }
    if (cameraConfig !== undefined) {
      activeCameraConfig = cameraConfig
        ? normalizeDevCameraRigConfig(cameraConfig)
        : createDefaultDevCameraRigConfig();
    }
    const charCfg = activeCharConfig;
    const camCfg = activeCameraConfig;

    lastPosePedalL.copy(leftPedal);
    lastPosePedalR.copy(rightPedal);
    lastPoseGripL.copy(leftGrip);
    lastPoseGripR.copy(rightGrip);
    lastPoseSaddle.copy(saddlePos);
    lastPoseTuck = tuckAmount;
    lastPoseSprint = sprintAmount;
    lastPoseSkid = skidAmount;
    lastPoseLean = leanAngle;
    lastPoseRock = bikeRockAngle;
    lastPoseIsMtb = isMtb;
    lastPoseBrake = brakeAmount;
    lastPoseAero = aeroAmount;
    lastPoseWind = windAmount;
    lastPoseBarBias = barPitchBias;
    lastPoseRagdoll = ragdollAmount;
    lastPoseRagdollSeed = ragdollSeed;
    lastPoseStop = stopAmount;
    lastPoseStopTilt = stopTiltAngle;
    lastPoseReverseWalk = reverseWalkAmount;
    lastPoseReversePhase = reversePhase;
    lastPoseWindGust = windGustAmount;
    lastPoseSprintCfg = sprintConfig;
    hasLastPose = true;

    const ov = charCfg.overallScale;
    const usingJayJo = Boolean(riggedJayJo || autoRigInstance);

    const effectiveRagdoll = Math.max(0, Math.min(1, ragdollAmount));
    if (effectiveRagdoll > 0.05) {
      const dirSign = ragdollSeed % 2 === 0 ? 1 : -1;
      root.position.set(
        dirSign * 0.44 * effectiveRagdoll,
        -0.54 * effectiveRagdoll,
        0.18 * effectiveRagdoll
      );
      root.rotation.set(
        0.38 * effectiveRagdoll,
        dirSign * 0.52 * effectiveRagdoll,
        dirSign * 1.48 * effectiveRagdoll,
        'YXZ'
      );
    } else {
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0, 'YXZ');
    }

    const effectiveAero = Math.max(0, Math.min(1, aeroAmount)) * (1 - effectiveRagdoll);
    const effectiveWindDuck = Math.max(0, Math.min(1, windAmount)) * (1 - effectiveRagdoll);
    const effectiveHop = Math.max(0, Math.min(1, hopAmount)) * (1 - effectiveRagdoll);
    const effectiveWheelie = Math.max(0, Math.min(1, wheelieAmount)) * (1 - effectiveRagdoll);
    const effectiveStop = Math.max(0, Math.min(1, stopAmount)) * (1 - effectiveRagdoll);
    const effectiveReverse = Math.max(0, Math.min(1, reverseWalkAmount)) * (1 - effectiveRagdoll);
    const stationaryBlend = Math.max(effectiveStop, effectiveReverse);
    const stopOff = charCfg.stopOffsets;
    const blendOff = stopOff && stationaryBlend > 0 ? stationaryBlend : 0;
    const effHipHeightOffset =
      blendOff > 0
        ? charCfg.hipHeightOffset + (stopOff!.hipHeightOffset - charCfg.hipHeightOffset) * blendOff
        : charCfg.hipHeightOffset;
    const effHipForwardOffset =
      blendOff > 0
        ? charCfg.hipForwardOffset + (stopOff!.hipForwardOffset - charCfg.hipForwardOffset) * blendOff
        : charCfg.hipForwardOffset;
    const effHipSideOffset = blendOff > 0 ? stopOff!.hipSideOffset * blendOff : 0;
    const effSpineBendDeg =
      blendOff > 0
        ? charCfg.spineBendDeg + (stopOff!.spineBendDeg - charCfg.spineBendDeg) * blendOff
        : charCfg.spineBendDeg;
    const effHeadSideOffset =
      blendOff > 0
        ? charCfg.headSideOffset + (stopOff!.headSideOffset - charCfg.headSideOffset) * blendOff
        : charCfg.headSideOffset;
    const effHeadHeightOffset =
      blendOff > 0
        ? charCfg.headHeightOffset + (stopOff!.headHeightOffset - charCfg.headHeightOffset) * blendOff
        : charCfg.headHeightOffset;
    const effHeadForwardOffset =
      blendOff > 0
        ? charCfg.headForwardOffset + (stopOff!.headForwardOffset - charCfg.headForwardOffset) * blendOff
        : charCfg.headForwardOffset;
    const effFootHeightOffset =
      blendOff > 0
        ? charCfg.footHeightOffset + (stopOff!.footHeightOffset - charCfg.footHeightOffset) * blendOff
        : charCfg.footHeightOffset;
    const effFootForwardOffset =
      blendOff > 0
        ? charCfg.footForwardOffset + (stopOff!.footForwardOffset - charCfg.footForwardOffset) * blendOff
        : charCfg.footForwardOffset;
    const effKneeOutwardOffset =
      blendOff > 0
        ? charCfg.kneeOutwardOffset + (stopOff!.kneeOutwardOffset - charCfg.kneeOutwardOffset) * blendOff
        : charCfg.kneeOutwardOffset;
    const effHandSideOffset =
      blendOff > 0
        ? charCfg.handSideOffset + (stopOff!.handSideOffset - charCfg.handSideOffset) * blendOff
        : charCfg.handSideOffset;
    const effHandHeightOffset =
      blendOff > 0
        ? charCfg.handHeightOffset + (stopOff!.handHeightOffset - charCfg.handHeightOffset) * blendOff
        : charCfg.handHeightOffset;
    const effHandReachOffset =
      blendOff > 0
        ? charCfg.handReachOffset + (stopOff!.handReachOffset - charCfg.handReachOffset) * blendOff
        : charCfg.handReachOffset;
    const effectiveSkid = isMtb ? 0 : skidAmount * (1 - stationaryBlend);
    const effectiveBrake = isMtb
      ? Math.max(0, Math.min(1, brakeAmount)) * (1 - stationaryBlend)
      : 0;
    const sprintFactor =
      Math.max(0, Math.min(1, sprintAmount)) *
      (1 - effectiveSkid * 0.85 - effectiveBrake * 0.8 - effectiveAero * 0.85 - stationaryBlend);

    const pts = sprintConfig?.points ?? null;
    const spiderMult = sprintConfig ? sprintConfig.spiderLeanAmount : 1.0;
    const spiderFwdShift = sprintConfig ? sprintConfig.spiderForwardShift : 0.05;
    const spiderHipDrop = sprintConfig ? sprintConfig.spiderHipDrop : 0.035;
    const spiderEff = sprintFactor * spiderMult;

    // Sprinting bends the rider further forward toward the stem (spider sprint); strong wind makes the rider duck low
    const rideForwardShift = isMtb
      ? sprintFactor * (0.2 + spiderFwdShift) +
        spiderEff * 0.045 +
        tuckAmount * 0.05 +
        effectiveAero * 0.12 +
        effectiveWindDuck * 0.08 +
        effectiveHop * 0.045 -
        effectiveWheelie * 0.085 -
        effectiveBrake * 0.09 +
        0.02
      : effectiveSkid * 0.34 +
        sprintFactor * (0.22 + spiderFwdShift) +
        spiderEff * 0.06 +
        tuckAmount * 0.04 +
        effectiveAero * 0.11 +
        effectiveWindDuck * 0.07 +
        effectiveHop * 0.045 -
        effectiveWheelie * 0.085 +
        0.025;
    const rideLiftY = isMtb
      ? sprintFactor * (0.11 - spiderHipDrop) -
        spiderEff * 0.035 -
        tuckAmount * 0.015 -
        effectiveAero * 0.045 -
        effectiveWindDuck * 0.03 +
        effectiveHop * 0.055 +
        effectiveWheelie * 0.035 -
        effectiveBrake * 0.035
      : effectiveSkid * 0.065 +
        sprintFactor * (0.068 - spiderHipDrop) -
        spiderEff * 0.035 -
        tuckAmount * 0.02 -
        effectiveAero * 0.04 -
        effectiveWindDuck * 0.025 +
        effectiveHop * 0.055 +
        effectiveWheelie * 0.035;

    const forwardShift =
      rideForwardShift * (1 - stationaryBlend) +
      effectiveStop * 0.125 +
      effectiveReverse * 0.095;
    const liftY =
      rideLiftY * (1 - stationaryBlend) -
      effectiveStop * 0.095 -
      effectiveReverse * 0.09;
    const crankSpanApprox = 0.35;
    const pedalDriveLR = THREE.MathUtils.clamp(
      (leftPedal.y - rightPedal.y) / crankSpanApprox,
      -1,
      1
    );
    const pedalCycleForeAft = THREE.MathUtils.clamp(
      (leftPedal.z - rightPedal.z) / crankSpanApprox,
      -1,
      1
    );
    const buttSwayMult = sprintConfig?.buttSwayAmount ?? 1.0;
    const sprintButtScale = 1 + (buttSwayMult - 1) * sprintFactor;
    const buttSwayFade =
      (1 - stationaryBlend) * (1 - effectiveSkid * 0.78) * (1 - effectiveRagdoll);
    const buttSwayX = THREE.MathUtils.clamp(
      (pedalDriveLR * ((isMtb ? 0.012 : 0.014) + sprintFactor * (isMtb ? 0.022 : 0.028)) +
        pedalCycleForeAft * 0.004) *
        buttSwayFade *
        sprintButtScale,
      -0.16,
      0.16
    );
    const buttBobY = THREE.MathUtils.clamp(
      (Math.abs(pedalDriveLR) - 0.5) * -(0.006 + sprintFactor * 0.014) * buttSwayFade * sprintButtScale,
      -0.06,
      0.06
    );
    const buttRollZ = THREE.MathUtils.clamp(
      (-pedalDriveLR * (0.068 + sprintFactor * 0.095) +
        bikeRockAngle * (0.36 + spiderEff * 0.16) * sprintFactor) *
        buttSwayFade *
        sprintButtScale,
      -0.55,
      0.55
    );
    const buttYawY = THREE.MathUtils.clamp(
      (pedalCycleForeAft * (0.055 + sprintFactor * 0.05) -
        bikeRockAngle * 0.25 * sprintFactor) *
        buttSwayFade *
        sprintButtScale,
      -0.45,
      0.45
    );

    const hipCounterSwayScale = THREE.MathUtils.clamp(sprintButtScale, 0, 1.6);
    const stopHipX =
      -bikeRockAngle * (isMtb ? 0.26 : 0.44) * sprintFactor * hipCounterSwayScale -
      effectiveStop * 0.048 +
      effectiveReverse * Math.sin(reversePhase) * 0.016 +
      buttSwayX;

    const baseSaddleY = isMtb ? 0.96 : 0.99;
    const heightDelta = saddlePos.y - baseSaddleY;
    const lowRelax = Math.max(0, Math.min(1, -heightDelta / 0.25));
    const highAeroLean = Math.max(0, Math.min(1, heightDelta / 0.25));

    baseAnchors.hips.set(
      saddlePos.x + stopHipX,
      saddlePos.y + 0.055 + liftY + buttBobY,
      saddlePos.z - forwardShift
    );
    _hipPos.set(
      baseAnchors.hips.x + (pts ? pts.hips[0] * sprintFactor : 0) + effHipSideOffset,
      baseAnchors.hips.y + (pts ? pts.hips[1] * sprintFactor : 0) + effHipHeightOffset,
      baseAnchors.hips.z + (pts ? pts.hips[2] * sprintFactor : 0) + effHipForwardOffset
    );
    pelvisMesh.position.copy(_hipPos);
    joints.hips.copy(_hipPos);

    // Torso forward bend: spider sprint flattens the back over the top tube with authentic counter-lean opposite the bike whip
    const leanBiasRad = THREE.MathUtils.degToRad(charCfg.torsoLeanBiasDeg);
    const stopLeanBiasRad = THREE.MathUtils.degToRad(
      stopOff ? stopOff.torsoLeanBiasDeg : charCfg.torsoLeanBiasDeg
    );
    const spiderPitchExtra = spiderEff * (isMtb ? 0.24 : 0.34);
    const rideTorsoPitchBase = isMtb
      ? -(
          0.92 +
          tuckAmount * 0.24 +
          sprintFactor * 0.62 +
          spiderPitchExtra +
          effectiveAero * 0.56 +
          effectiveWindDuck * 0.36 +
          effectiveHop * 0.14 -
          effectiveWheelie * 0.22 -
          effectiveBrake * 0.18 +
          leanBiasRad
        )
      : -(
          0.94 +
          barPitchBias +
          tuckAmount * 0.2 +
          sprintFactor * 0.56 +
          spiderPitchExtra +
          effectiveAero * 0.48 +
          effectiveWindDuck * 0.34 +
          effectiveHop * 0.14 -
          effectiveWheelie * 0.22 +
          effectiveSkid * 0.46 +
          leanBiasRad
        );
    const rideTorsoPitch = Math.max(
      -2.1,
      Math.min(-0.2, rideTorsoPitchBase + lowRelax * 0.36 - highAeroLean * 0.48)
    );
    const stationaryTorsoPitch = Math.max(-2.1, Math.min(-0.15, -0.62 - stopLeanBiasRad));
    const baseTorsoPitch =
      rideTorsoPitch * (1 - stationaryBlend) + stationaryTorsoPitch * stationaryBlend;
    // Counter-lean torso in the opposite world direction (+bikeRockAngle) of the thrown bike frame (-bikeRockAngle)
    const counterRollGain = (isMtb ? 0.72 : 0.94) + spiderEff * 0.18;
    const baseTorsoRoll =
      -leanAngle * (0.22 + effectiveSkid * 0.16) +
      bikeRockAngle * counterRollGain * sprintFactor -
      stopTiltAngle * 0.35 * effectiveStop;
    // When horizontal (-pi/2 pitch), local Ry levels the shoulders against frame roll (-bikeRockAngle)
    const spiderTorsoYaw =
      -bikeRockAngle * ((isMtb ? 0.55 : 0.78) + spiderEff * 0.14) * sprintFactor * (1 - stationaryBlend);

    // Uniform whole-character scaling only (torso/limbs keep original anatomical sizing)
    const torsoScaleY = ov;
    const chestBoneLen = 0.36 * torsoScaleY;
    const cosBaseRoll = Math.cos(baseTorsoRoll);
    const sinBaseRoll = Math.sin(baseTorsoRoll);
    const cosBasePitch = Math.cos(baseTorsoPitch);
    const sinBasePitch = Math.sin(baseTorsoPitch);
    baseAnchors.torso.set(
      _hipPos.x - chestBoneLen * sinBaseRoll,
      _hipPos.y + chestBoneLen * cosBaseRoll * cosBasePitch,
      _hipPos.z + chestBoneLen * cosBaseRoll * sinBasePitch
    );

    let torsoPitch = baseTorsoPitch;
    let torsoRoll = baseTorsoRoll;
    if (pts && sprintFactor > 0.001) {
      const tx = pts.torso[0] * sprintFactor;
      const ty = pts.torso[1] * sprintFactor;
      const tz = pts.torso[2] * sprintFactor;
      if (Math.abs(tx) > 1e-5 || Math.abs(ty) > 1e-5 || Math.abs(tz) > 1e-5) {
        const dx = baseAnchors.torso.x + tx - _hipPos.x;
        const dy = baseAnchors.torso.y + ty - _hipPos.y;
        const dz = baseAnchors.torso.z + tz - _hipPos.z;
        const dLen = Math.hypot(dx, dy, dz) || chestBoneLen;
        torsoRoll = Math.asin(Math.max(-0.88, Math.min(0.88, -dx / dLen)));
        const cosR = Math.cos(torsoRoll) || 1e-4;
        torsoPitch = Math.max(-2.1, Math.min(-0.2, Math.atan2(dz / cosR, dy / cosR)));
      }
    }

    torsoGroup.position.copy(_hipPos);
    torsoGroup.rotation.set(
      torsoPitch + effectiveRagdoll * 0.35,
      spiderTorsoYaw + effectiveRagdoll * 0.28 * (ragdollSeed % 2 === 0 ? 1 : -1),
      torsoRoll
    );
    torsoGroup.updateMatrix();
    const fitFade = 1 - effectiveRagdoll;
    const totalSpineBendDeg = THREE.MathUtils.clamp(
      effSpineBendDeg + (sprintConfig?.spineBendDeg ?? 0) * sprintFactor,
      -85,
      85
    );
    const spineBendRad = THREE.MathUtils.degToRad(totalSpineBendDeg) * fitFade;
    const headBaseY = (usingJayJo ? JAYJO_REST_METRICS.torsoLen : 0.525) * torsoScaleY;
    const headBaseZ = (usingJayJo ? -0.029 : -0.02) * ov;

    evaluateBentSpineLocal(0.36 * torsoScaleY, 0, headBaseY, spineBendRad, _bentSpinePt);
    _chestLocalVec.set(0, _bentSpinePt.y, _bentSpinePt.z).applyMatrix4(torsoGroup.matrix);
    joints.chest.copy(_chestLocalVec);

    if (!usingJayJo) {
      evaluateBentSpineLocal(0.14, 0, 0.525, spineBendRad, _bentSpinePt);
      waistMesh.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
      waistMesh.rotation.x = _bentSpinePt.angle;

      evaluateBentSpineLocal(0.13, 0.072, 0.525, spineBendRad, _bentSpinePt);
      backPockets.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
      backPockets.rotation.x = _bentSpinePt.angle;

      evaluateBentSpineLocal(0.335, 0, 0.525, spineBendRad, _bentSpinePt);
      chestMesh.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
      chestMesh.rotation.x = _bentSpinePt.angle;

      evaluateBentSpineLocal(0.445, 0, 0.525, spineBendRad, _bentSpinePt);
      chestCap.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
      chestCap.rotation.x = _bentSpinePt.angle;

      evaluateBentSpineLocal(0.468, 0, 0.525, spineBendRad, _bentSpinePt);
      collarMesh.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
      collarMesh.rotation.x = _bentSpinePt.angle;
    }

    // Orient chest mount anchor forward-down over bars/front tire without burying into top tube on deep sprints
    const deepSprintChestPull =
      torsoPitch < -1.05 ? Math.min(1, (-1.05 - torsoPitch) / 0.85) : 0;
    evaluateBentSpineLocal(
      (usingJayJo ? 0.38 : 0.335) * torsoScaleY,
      (-0.145 + deepSprintChestPull * 0.085) * ov,
      headBaseY,
      spineBendRad,
      _bentSpinePt
    );
    baseCameraMounts.chest.pos.set(0, _bentSpinePt.y, _bentSpinePt.z);
    const chestCamPitchWorld =
      -0.22 + (torsoPitch < -0.95 ? (torsoPitch + 0.95) * 0.16 : 0) - effectiveWindDuck * 0.05;
    _chestCamTargetEuler.set(
      chestCamPitchWorld,
      0,
      -(leanAngle * 0.68 + bikeRockAngle * 0.42 * sprintFactor + stopTiltAngle),
      'YXZ'
    );
    _chestCamTargetQuat.setFromEuler(_chestCamTargetEuler);
    _frameRollEuler.set(0, 0, -(leanAngle + bikeRockAngle + stopTiltAngle), 'YXZ');
    _chestCamParentQuat.setFromEuler(_frameRollEuler).multiply(torsoGroup.quaternion).invert();
    baseCameraMounts.chest.quat.copy(_chestCamParentQuat).multiply(_chestCamTargetQuat);

    _camMountOff
      .set(camCfg.chest.pos[0], camCfg.chest.pos[1], camCfg.chest.pos[2])
      .applyQuaternion(baseCameraMounts.chest.quat);
    chestAnchor.position.copy(baseCameraMounts.chest.pos).add(_camMountOff);
    _camMountEuler.set(
      THREE.MathUtils.degToRad(camCfg.chest.rotDeg[0]),
      THREE.MathUtils.degToRad(camCfg.chest.rotDeg[1]),
      THREE.MathUtils.degToRad(camCfg.chest.rotDeg[2]),
      'YXZ'
    );
    _camMountQuat.setFromEuler(_camMountEuler);
    chestAnchor.quaternion.copy(baseCameraMounts.chest.quat).multiply(_camMountQuat);

    baseCameraMounts.firstperson.pos.set(0, 0.134 * ov, -0.095 * ov);
    baseCameraMounts.firstperson.quat.identity();
    _camMountOff
      .set(camCfg.firstPerson.pos[0], camCfg.firstPerson.pos[1], camCfg.firstPerson.pos[2])
      .applyQuaternion(baseCameraMounts.firstperson.quat);
    faceAnchor.position.copy(baseCameraMounts.firstperson.pos).add(_camMountOff);
    _camMountEuler.set(
      THREE.MathUtils.degToRad(camCfg.firstPerson.rotDeg[0]),
      THREE.MathUtils.degToRad(camCfg.firstPerson.rotDeg[1]),
      THREE.MathUtils.degToRad(camCfg.firstPerson.rotDeg[2]),
      'YXZ'
    );
    _camMountQuat.setFromEuler(_camMountEuler);
    faceAnchor.quaternion.copy(baseCameraMounts.firstperson.quat).multiply(_camMountQuat);

    // Unbent neck target defines the straight spine axis so JayJo applies spineBendRad exactly once
    _headWorldOff.set(0, headBaseY, headBaseZ).applyMatrix4(torsoGroup.matrix);
    _jayjoNeckPos.x = _headWorldOff.x;
    _jayjoNeckPos.y = _headWorldOff.y;
    _jayjoNeckPos.z = _headWorldOff.z;

    // Base head anchor sits at bent neck socket + character head offset (zero drag drift in sprint mode)
    evaluateBentSpineLocal(headBaseY, headBaseZ, headBaseY, spineBendRad, _bentSpinePt);
    const charHeadX = effHeadSideOffset * fitFade;
    const charHeadY = effHeadHeightOffset * fitFade;
    const charHeadZ = effHeadForwardOffset * fitFade;
    baseAnchors.head.set(0, _bentSpinePt.y, _bentSpinePt.z).applyMatrix4(torsoGroup.matrix);
    baseAnchors.head.x += charHeadX;
    baseAnchors.head.y += charHeadY;
    baseAnchors.head.z += charHeadZ;

    // Combine character and sprint head offsets freely without radial clamp restriction
    const sprintHeadX = pts ? pts.head[0] * sprintFactor * fitFade : 0;
    const sprintHeadY = pts ? pts.head[1] * sprintFactor * fitFade : 0;
    const sprintHeadZ = pts ? pts.head[2] * sprintFactor * fitFade : 0;
    _jayjoHeadOffset.x = charHeadX + sprintHeadX;
    _jayjoHeadOffset.y = charHeadY + sprintHeadY;
    _jayjoHeadOffset.z = charHeadZ + sprintHeadZ;
    _headWorldOff.set(
      baseAnchors.head.x + sprintHeadX,
      baseAnchors.head.y + sprintHeadY,
      baseAnchors.head.z + sprintHeadZ
    );
    if (
      Math.abs(_jayjoHeadOffset.x) > 1e-6 ||
      Math.abs(_jayjoHeadOffset.y) > 1e-6 ||
      Math.abs(_jayjoHeadOffset.z) > 1e-6
    ) {
      _torsoInvQuat.copy(torsoGroup.quaternion).invert();
      headGroup.position.copy(_headWorldOff).sub(_hipPos).applyQuaternion(_torsoInvQuat);
    } else {
      headGroup.position.set(0, _bentSpinePt.y, _bentSpinePt.z);
    }

    // Keep rider eyes level and focused naturally forward-down over bars/road during sprints (with configurable Dev Studio headRotationDeg)
    const seatedPitchLocal =
      -torsoPitch * (isMtb ? 0.91 : 0.88) + effectiveWindDuck * 0.14;
    _seatedHeadEuler.set(
      seatedPitchLocal,
      0,
      bikeRockAngle * (0.42 + spiderEff * 0.22) * sprintFactor,
      'YXZ'
    );
    _seatedHeadQuat.setFromEuler(_seatedHeadEuler);

    if (sprintFactor > 0.005 && effectiveRagdoll < 0.05) {
      const headRotDeg = sprintConfig?.headRotationDeg;
      const userHeadPitch = headRotDeg
        ? THREE.MathUtils.degToRad(headRotDeg[0]) * sprintFactor
        : 0;
      const userHeadYaw = headRotDeg
        ? THREE.MathUtils.degToRad(headRotDeg[1]) * sprintFactor
        : 0;
      const userHeadRoll = headRotDeg
        ? THREE.MathUtils.degToRad(headRotDeg[2]) * sprintFactor
        : 0;

      const baseSprintPitchWorld =
        -0.12 -
        (torsoPitch < -1.0 ? (-torsoPitch - 1.0) * 0.1 : 0) -
        effectiveWindDuck * 0.08 -
        spiderEff * 0.06;
      const headPitchWorld = Math.max(
        -1.55,
        Math.min(1.2, baseSprintPitchWorld + userHeadPitch)
      );
      _headTargetEuler.set(
        headPitchWorld,
        userHeadYaw,
        -(leanAngle * 0.8 + bikeRockAngle * 0.26 * sprintFactor + stopTiltAngle) + userHeadRoll,
        'YXZ'
      );
      _headTargetQuat.setFromEuler(_headTargetEuler);
      _frameRollEuler.set(0, 0, -(leanAngle + bikeRockAngle + stopTiltAngle), 'YXZ');
      _headParentQuat.setFromEuler(_frameRollEuler);
      _torsoLocalQuat.copy(torsoGroup.quaternion);
      _headParentQuat.multiply(_torsoLocalQuat).invert();
      headGroup.quaternion.copy(_headParentQuat).multiply(_headTargetQuat);

      if (sprintFactor < 0.15) {
        const blendT = sprintFactor / 0.15;
        const smoothT = blendT * blendT * (3 - 2 * blendT);
        _seatedHeadQuat.slerp(headGroup.quaternion, smoothT);
        headGroup.quaternion.copy(_seatedHeadQuat);
      }
    } else {
      headGroup.quaternion.copy(_seatedHeadQuat);
    }
    headGroup.updateMatrix();
    joints.head.copy(_headWorldOff);
    _jayjoHeadWorldQuat.copy(torsoGroup.quaternion).multiply(headGroup.quaternion);
    _jayjoTorsoUpDir.set(0, 1, 0).applyQuaternion(torsoGroup.quaternion).normalize();
    _jayjoTorsoForwardDir.set(0, 0, -1).applyQuaternion(torsoGroup.quaternion).normalize();
    _pelvisSwayEuler.set(0, buttYawY, buttRollZ, 'YXZ');
    _pelvisSwayQuat.setFromEuler(_pelvisSwayEuler);
    _jayjoPelvisForwardDir
      .copy(_jayjoTorsoForwardDir)
      .applyQuaternion(_pelvisSwayQuat)
      .normalize();
    pelvisMesh.rotation.set(torsoPitch * 0.32, buttYawY, buttRollZ, 'YXZ');

    const hipHalfW = (usingJayJo ? JAYJO_REST_METRICS.hipHalfW : 0.096) * ov;
    const hipDropY = Math.sin(buttRollZ) * hipHalfW;
    const hipTwistZ = Math.sin(buttYawY) * hipHalfW;
    _hipL.x = _hipPos.x - hipHalfW;
    _hipL.y = _hipPos.y - 0.01 * ov - hipDropY;
    _hipL.z = _hipPos.z - hipTwistZ;
    _hipR.x = _hipPos.x + hipHalfW;
    _hipR.y = _hipPos.y - 0.01 * ov + hipDropY;
    _hipR.z = _hipPos.z + hipTwistZ;
    joints.hipL.set(_hipL.x, _hipL.y, _hipL.z);
    joints.hipR.set(_hipR.x, _hipR.y, _hipR.z);

    const bikeRollZ = -(leanAngle + bikeRockAngle + stopTiltAngle);
    const cosRoll = Math.cos(bikeRollZ);
    const sinRoll = Math.sin(bikeRollZ);

    const plantedWx = -0.265;
    const plantedWy = 0.026;
    const plantedLocalL: Vec3Like = {
      x: plantedWx * cosRoll + plantedWy * sinRoll,
      y: -plantedWx * sinRoll + plantedWy * cosRoll,
      z: 0.05,
    };

    if (effectiveReverse > 0.01) {
      sampleReverseFoot(reversePhase, -1, bikeRollZ, _footGroundL);
      sampleReverseFoot(reversePhase + Math.PI, 1, bikeRollZ, _footGroundR);
    }

    const soleLiftY = (usingJayJo ? JAYJO_BASE_ANKLE_TO_SOLE * ov : 0) + effFootHeightOffset;
    const footFwdZ = (usingJayJo ? 0.032 * ov : 0) + effFootForwardOffset;

    let targetFootL: Vec3Like = {
      x: leftPedal.x,
      y: leftPedal.y + soleLiftY,
      z: leftPedal.z + footFwdZ,
    };
    let targetFootR: Vec3Like = {
      x: rightPedal.x,
      y: rightPedal.y + soleLiftY,
      z: rightPedal.z + footFwdZ,
    };
    if (effectiveRagdoll > 0.1) {
      targetFootL = {
        x: leftPedal.x - 0.28 * effectiveRagdoll,
        y: leftPedal.y + soleLiftY + 0.12 * effectiveRagdoll,
        z: leftPedal.z + footFwdZ + 0.35 * effectiveRagdoll,
      };
      targetFootR = {
        x: rightPedal.x + 0.32 * effectiveRagdoll,
        y: rightPedal.y + soleLiftY - 0.08 * effectiveRagdoll,
        z: rightPedal.z + footFwdZ + 0.25 * effectiveRagdoll,
      };
    } else if (stationaryBlend > 0.01) {
      const stopTargetL: Vec3Like = {
        x: leftPedal.x + (plantedLocalL.x - leftPedal.x) * effectiveStop,
        y: leftPedal.y + (plantedLocalL.y - leftPedal.y) * effectiveStop,
        z: leftPedal.z + (plantedLocalL.z - leftPedal.z) * effectiveStop,
      };
      targetFootL = {
        x: stopTargetL.x + (_footGroundL.x - stopTargetL.x) * effectiveReverse,
        y: stopTargetL.y + (_footGroundL.y - stopTargetL.y) * effectiveReverse + soleLiftY,
        z: stopTargetL.z + (_footGroundL.z - stopTargetL.z) * effectiveReverse + footFwdZ,
      };
      targetFootR = {
        x: rightPedal.x + (_footGroundR.x - rightPedal.x) * effectiveReverse,
        y: rightPedal.y + (_footGroundR.y - rightPedal.y) * effectiveReverse + soleLiftY,
        z: rightPedal.z + (_footGroundR.z - rightPedal.z) * effectiveReverse + footFwdZ,
      };
    }

    // Lock leg IK segment lengths to exact natural character proportions (no rubber leg stretching)
    const baseThighLen = usingJayJo ? JAYJO_REST_METRICS.thighLen : THIGH_LEN;
    const baseCalfLen = usingJayJo ? JAYJO_REST_METRICS.calfLen : CALF_LEN;
    const effThighLen = baseThighLen * ov;
    const effCalfLen = baseCalfLen * ov;

    _baseKneePoleL.x = -0.02 * spiderEff - effKneeOutwardOffset * 2.4;
    _baseKneePoleL.y = 0.28 + lowRelax * 0.22;
    _baseKneePoleL.z = -1.0;
    _baseKneePoleR.x = 0.02 * spiderEff + effKneeOutwardOffset * 2.4;
    _baseKneePoleR.y = 0.28 + lowRelax * 0.22;
    _baseKneePoleR.z = -1.0;

    // Baseline neutral knee positions for constraint gizmo anchoring
    solveTwoBoneIK(_hipL, targetFootL, effThighLen, effCalfLen, _baseKneePoleL, _baseKneeMidL);
    solveTwoBoneIK(_hipR, targetFootR, effThighLen, effCalfLen, _baseKneePoleR, _baseKneeMidR);
    baseAnchors.leftKnee.set(_baseKneeMidL.x, _baseKneeMidL.y, _baseKneeMidL.z);
    baseAnchors.rightKnee.set(_baseKneeMidR.x, _baseKneeMidR.y, _baseKneeMidR.z);

    if (pts && sprintFactor > 0.001) {
      const klx = pts.leftKnee[0] * sprintFactor;
      const kly = pts.leftKnee[1] * sprintFactor;
      const klz = pts.leftKnee[2] * sprintFactor;
      if (Math.abs(klx) > 1e-5 || Math.abs(kly) > 1e-5 || Math.abs(klz) > 1e-5) {
        const midX = (_hipL.x + targetFootL.x) * 0.5;
        const midY = (_hipL.y + targetFootL.y) * 0.5;
        const midZ = (_hipL.z + targetFootL.z) * 0.5;
        _kneePoleL.x = _baseKneeMidL.x + klx * 2.2 - midX;
        _kneePoleL.y = _baseKneeMidL.y + kly * 2.2 - midY;
        _kneePoleL.z = _baseKneeMidL.z + klz * 2.2 - midZ;
      } else {
        _kneePoleL.x = _baseKneePoleL.x;
        _kneePoleL.y = _baseKneePoleL.y;
        _kneePoleL.z = _baseKneePoleL.z;
      }
      const krx = pts.rightKnee[0] * sprintFactor;
      const kry = pts.rightKnee[1] * sprintFactor;
      const krz = pts.rightKnee[2] * sprintFactor;
      if (Math.abs(krx) > 1e-5 || Math.abs(kry) > 1e-5 || Math.abs(krz) > 1e-5) {
        const midX = (_hipR.x + targetFootR.x) * 0.5;
        const midY = (_hipR.y + targetFootR.y) * 0.5;
        const midZ = (_hipR.z + targetFootR.z) * 0.5;
        _kneePoleR.x = _baseKneeMidR.x + krx * 2.2 - midX;
        _kneePoleR.y = _baseKneeMidR.y + kry * 2.2 - midY;
        _kneePoleR.z = _baseKneeMidR.z + krz * 2.2 - midZ;
      } else {
        _kneePoleR.x = _baseKneePoleR.x;
        _kneePoleR.y = _baseKneePoleR.y;
        _kneePoleR.z = _baseKneePoleR.z;
      }
    } else {
      _kneePoleL.x = _baseKneePoleL.x;
      _kneePoleL.y = _baseKneePoleL.y;
      _kneePoleL.z = _baseKneePoleL.z;
      _kneePoleR.x = _baseKneePoleR.x;
      _kneePoleR.y = _baseKneePoleR.y;
      _kneePoleR.z = _baseKneePoleR.z;
    }

    solveTwoBoneIK(_hipL, targetFootL, effThighLen, effCalfLen, _kneePoleL, _kneeL, _footL);
    solveTwoBoneIK(_hipR, targetFootR, effThighLen, effCalfLen, _kneePoleR, _kneeR, _footR);
    joints.kneeL.set(_kneeL.x, _kneeL.y, _kneeL.z);
    joints.kneeR.set(_kneeR.x, _kneeR.y, _kneeR.z);
    joints.footL.set(_footL.x, _footL.y, _footL.z);
    joints.footR.set(_footR.x, _footR.y, _footR.z);

    if (!usingJayJo) {
      positionLimbSegment(thighL, _hipL, _kneeL);
      positionLimbSegment(calfL, _kneeL, _footL);
      positionLimbSegment(thighR, _hipR, _kneeR);
      positionLimbSegment(calfR, _kneeR, _footR);
      thighL.scale.setScalar(ov);
      calfL.scale.setScalar(ov);
      thighR.scale.setScalar(ov);
      calfR.scale.setScalar(ov);

      shoeL.position.set(_footL.x, _footL.y + 0.005, _footL.z - 0.03);
      shoeR.position.set(_footR.x, _footR.y + 0.005, _footR.z - 0.03);
      shoeL.rotation.set(0, 0, -bikeRollZ * stationaryBlend);
      shoeR.rotation.set(0, 0, -bikeRollZ * effectiveReverse);
      shoeL.scale.setScalar(ov);
      shoeR.scale.setScalar(ov);
    }

    const shoulderHalfW = (usingJayJo ? JAYJO_REST_METRICS.shoulderHalfW : 0.168) * ov;
    const shoulderY = (usingJayJo ? JAYJO_REST_METRICS.shoulderHeightFromHips : 0.468) * torsoScaleY;
    const shoulderZ = (usingJayJo ? JAYJO_REST_METRICS.shoulderZBias : 0) * ov;
    evaluateBentSpineLocal(shoulderY, shoulderZ, headBaseY, spineBendRad, _bentSpinePt);
    _shoulderOffset.set(-shoulderHalfW, _bentSpinePt.y, _bentSpinePt.z).applyMatrix4(torsoGroup.matrix);
    _shoulderL.x = _shoulderOffset.x;
    _shoulderL.y = _shoulderOffset.y;
    _shoulderL.z = _shoulderOffset.z;
    joints.shoulderL.set(_shoulderL.x, _shoulderL.y, _shoulderL.z);

    _shoulderOffset.set(shoulderHalfW, _bentSpinePt.y, _bentSpinePt.z).applyMatrix4(torsoGroup.matrix);
    _shoulderR.x = _shoulderOffset.x;
    _shoulderR.y = _shoulderOffset.y;
    _shoulderR.z = _shoulderOffset.z;
    joints.shoulderR.set(_shoulderR.x, _shoulderR.y, _shoulderR.z);

    const aeroHandPullX = effectiveAero * (isMtb ? 0.18 : 0.06);
    const baseHandL =
      effectiveRagdoll > 0.1
        ? {
            x: leftGrip.x - 0.35 * effectiveRagdoll,
            y: leftGrip.y - 0.25 * effectiveRagdoll,
            z: leftGrip.z - 0.12 * effectiveRagdoll,
          }
        : {
            x: leftGrip.x + aeroHandPullX - effHandSideOffset,
            y: leftGrip.y - effectiveAero * 0.02 + effHandHeightOffset,
            z: leftGrip.z - effectiveAero * 0.03 + effHandReachOffset,
          };
    const baseHandR =
      effectiveRagdoll > 0.1
        ? {
            x: rightGrip.x + 0.28 * effectiveRagdoll,
            y: rightGrip.y - 0.32 * effectiveRagdoll,
            z: rightGrip.z + 0.15 * effectiveRagdoll,
          }
        : {
            x: rightGrip.x - aeroHandPullX + effHandSideOffset,
            y: rightGrip.y - effectiveAero * 0.02 + effHandHeightOffset,
            z: rightGrip.z - effectiveAero * 0.03 + effHandReachOffset,
          };

    baseAnchors.leftHand.set(baseHandL.x, baseHandL.y, baseHandL.z);
    baseAnchors.rightHand.set(baseHandR.x, baseHandR.y, baseHandR.z);

    const handTargetL = {
      x: baseHandL.x + (pts ? pts.leftHand[0] * sprintFactor : 0),
      y: baseHandL.y + (pts ? pts.leftHand[1] * sprintFactor : 0),
      z: baseHandL.z + (pts ? pts.leftHand[2] * sprintFactor : 0),
    };
    const handTargetR = {
      x: baseHandR.x + (pts ? pts.rightHand[0] * sprintFactor : 0),
      y: baseHandR.y + (pts ? pts.rightHand[1] * sprintFactor : 0),
      z: baseHandR.z + (pts ? pts.rightHand[2] * sprintFactor : 0),
    };

    const flareX =
      (isMtb
        ? 0.52 + sprintFactor * 0.24 + spiderEff * 0.14
        : 0.35 + sprintFactor * 0.08 + spiderEff * 0.28) *
      (1 - effectiveAero * 0.72 - effectiveWindDuck * 0.28);
    const poleY =
      (isMtb
        ? -0.22 + sprintFactor * 0.08 - spiderEff * 0.08
        : -0.38 - sprintFactor * 0.04 - spiderEff * 0.14) -
      effectiveAero * 0.18 -
      effectiveWindDuck * 0.12;
    const poleZ = (isMtb ? 0.72 : 0.85) - spiderEff * 0.1;
    _dynElbowPoleL.x = -flareX;
    _dynElbowPoleL.y = poleY;
    _dynElbowPoleL.z = poleZ;
    _dynElbowPoleR.x = flareX;
    _dynElbowPoleR.y = poleY;
    _dynElbowPoleR.z = poleZ;

    // Lock arm IK segment lengths to exact natural character proportions (no rubber arm stretching)
    const baseUpperLen = usingJayJo ? JAYJO_REST_METRICS.upperArmLen : UPPER_ARM_LEN;
    const baseForeLen = usingJayJo ? JAYJO_REST_METRICS.forearmLen : FOREARM_LEN;
    const effUpperArmLen = baseUpperLen * ov;
    const effForearmLen = baseForeLen * ov;

    // Baseline neutral elbow positions for 3D constraint gizmo anchoring
    solveTwoBoneIK(
      _shoulderL,
      handTargetL,
      effUpperArmLen,
      effForearmLen,
      _dynElbowPoleL,
      _baseElbowMidL
    );
    solveTwoBoneIK(
      _shoulderR,
      handTargetR,
      effUpperArmLen,
      effForearmLen,
      _dynElbowPoleR,
      _baseElbowMidR
    );
    baseAnchors.leftElbow.set(_baseElbowMidL.x, _baseElbowMidL.y, _baseElbowMidL.z);
    baseAnchors.rightElbow.set(_baseElbowMidR.x, _baseElbowMidR.y, _baseElbowMidR.z);

    if (pts && sprintFactor > 0.001) {
      const elx = pts.leftElbow[0] * sprintFactor;
      const ely = pts.leftElbow[1] * sprintFactor;
      const elz = pts.leftElbow[2] * sprintFactor;
      if (Math.abs(elx) > 1e-5 || Math.abs(ely) > 1e-5 || Math.abs(elz) > 1e-5) {
        const midX = (_shoulderL.x + handTargetL.x) * 0.5;
        const midY = (_shoulderL.y + handTargetL.y) * 0.5;
        const midZ = (_shoulderL.z + handTargetL.z) * 0.5;
        _dynElbowPoleL.x = _baseElbowMidL.x + elx - midX;
        _dynElbowPoleL.y = _baseElbowMidL.y + ely - midY;
        _dynElbowPoleL.z = _baseElbowMidL.z + elz - midZ;
      }
      const erx = pts.rightElbow[0] * sprintFactor;
      const ery = pts.rightElbow[1] * sprintFactor;
      const erz = pts.rightElbow[2] * sprintFactor;
      if (Math.abs(erx) > 1e-5 || Math.abs(ery) > 1e-5 || Math.abs(erz) > 1e-5) {
        const midX = (_shoulderR.x + handTargetR.x) * 0.5;
        const midY = (_shoulderR.y + handTargetR.y) * 0.5;
        const midZ = (_shoulderR.z + handTargetR.z) * 0.5;
        _dynElbowPoleR.x = _baseElbowMidR.x + erx - midX;
        _dynElbowPoleR.y = _baseElbowMidR.y + ery - midY;
        _dynElbowPoleR.z = _baseElbowMidR.z + erz - midZ;
      }
    }

    solveTwoBoneIK(
      _shoulderL,
      handTargetL,
      effUpperArmLen,
      effForearmLen,
      _dynElbowPoleL,
      _elbowL,
      _handL
    );
    solveTwoBoneIK(
      _shoulderR,
      handTargetR,
      effUpperArmLen,
      effForearmLen,
      _dynElbowPoleR,
      _elbowR,
      _handR
    );
    joints.elbowL.set(_elbowL.x, _elbowL.y, _elbowL.z);
    joints.elbowR.set(_elbowR.x, _elbowR.y, _elbowR.z);
    joints.handL.set(_handL.x, _handL.y, _handL.z);
    joints.handR.set(_handR.x, _handR.y, _handR.z);

    if (riggedJayJo || (autoRigInstance && autoRigSpec)) {
      // Orient and seat the curled grip pocket center directly on handTargetL/R (not wrist-clamped
      // _handL/_handR, since the palm sits ~7 cm past the wrist) while keeping joints.* untouched.
      const brx = handTargetR.x - handTargetL.x;
      const bry = handTargetR.y - handTargetL.y;
      const brz = handTargetR.z - handTargetL.z;
      const brLen = Math.hypot(brx, bry, brz);
      if (brLen > 1e-4) {
        _jayjoBarRight.x = brx / brLen;
        _jayjoBarRight.y = bry / brLen;
        _jayjoBarRight.z = brz / brLen;
      } else {
        _jayjoBarRight.x = 1;
        _jayjoBarRight.y = 0;
        _jayjoBarRight.z = 0;
      }
      const handPronation = isMtb
        ? 0.92
        : THREE.MathUtils.clamp(0.92 - (Math.max(0, barPitchBias) / 0.16) * 0.78, 0.14, 0.92);
      const gripAlong = HAND_GRIP_ALONG_WRIST_M * ov;
      const gripPalm = HAND_GRIP_PALM_OFFSET_M * ov;

      const solveGrippedWrist = (
        side: -1 | 1,
        shoulder: Vec3Like,
        seedElbow: Vec3Like,
        grip: Vec3Like,
        pole: Vec3Like,
        outElbow: Vec3Like,
        outWrist: Vec3Like
      ) => {
        let fx = grip.x - seedElbow.x;
        let fy = grip.y - seedElbow.y;
        let fz = grip.z - seedElbow.z;
        for (let iter = 0; iter < 2; iter++) {
          computeCyclistHandFrame(
            side,
            fx,
            fy,
            fz,
            _jayjoBarRight.x,
            _jayjoBarRight.y,
            _jayjoBarRight.z,
            handPronation,
            _jayjoHandDir,
            _jayjoHandPole,
            _jayjoHandPalm
          );
          _jayjoWristTarget.x = grip.x - _jayjoHandDir.x * gripAlong - _jayjoHandPalm.x * gripPalm;
          _jayjoWristTarget.y = grip.y - _jayjoHandDir.y * gripAlong - _jayjoHandPalm.y * gripPalm;
          _jayjoWristTarget.z = grip.z - _jayjoHandDir.z * gripAlong - _jayjoHandPalm.z * gripPalm;
          solveTwoBoneIK(
            shoulder,
            _jayjoWristTarget,
            effUpperArmLen,
            effForearmLen,
            pole,
            outElbow,
            outWrist
          );
          fx = outWrist.x - outElbow.x;
          fy = outWrist.y - outElbow.y;
          fz = outWrist.z - outElbow.z;
        }
      };

      solveGrippedWrist(
        -1,
        _shoulderL,
        _elbowL,
        handTargetL,
        _dynElbowPoleL,
        _jayjoElbowL,
        _jayjoWristL
      );
      solveGrippedWrist(
        1,
        _shoulderR,
        _elbowR,
        handTargetR,
        _dynElbowPoleR,
        _jayjoElbowR,
        _jayjoWristR
      );

      _jayjoKneePoleL.x = _kneeL.x - (_hipL.x + _footL.x) * 0.5;
      _jayjoKneePoleL.y = _kneeL.y - (_hipL.y + _footL.y) * 0.5;
      _jayjoKneePoleL.z = _kneeL.z - (_hipL.z + _footL.z) * 0.5;
      _jayjoKneePoleR.x = _kneeR.x - (_hipR.x + _footR.x) * 0.5;
      _jayjoKneePoleR.y = _kneeR.y - (_hipR.y + _footR.y) * 0.5;
      _jayjoKneePoleR.z = _kneeR.z - (_hipR.z + _footR.z) * 0.5;

      _jayjoElbowPoleL.x = _jayjoElbowL.x - (_shoulderL.x + _jayjoWristL.x) * 0.5;
      _jayjoElbowPoleL.y = _jayjoElbowL.y - (_shoulderL.y + _jayjoWristL.y) * 0.5;
      _jayjoElbowPoleL.z = _jayjoElbowL.z - (_shoulderL.z + _jayjoWristL.z) * 0.5;
      _jayjoElbowPoleR.x = _jayjoElbowR.x - (_shoulderR.x + _jayjoWristR.x) * 0.5;
      _jayjoElbowPoleR.y = _jayjoElbowR.y - (_shoulderR.y + _jayjoWristR.y) * 0.5;
      _jayjoElbowPoleR.z = _jayjoElbowR.z - (_shoulderR.z + _jayjoWristR.z) * 0.5;

      if (riggedJayJo) {
        riggedJayJo.applyPose({
          hips: _hipPos,
          torsoQuat: torsoGroup.quaternion,
          torsoUpDir: _jayjoTorsoUpDir,
          torsoForwardDir: _jayjoTorsoForwardDir,
          pelvisForwardDir: _jayjoPelvisForwardDir,
          neckPos: _jayjoNeckPos,
          spineBendRad,
          headOffset: _jayjoHeadOffset,
          headWorldQuat: _jayjoHeadWorldQuat,
          hipL: _hipL,
          kneeL: _kneeL,
          ankleL: _footL,
          kneePoleL: _jayjoKneePoleL,
          hipR: _hipR,
          kneeR: _kneeR,
          ankleR: _footR,
          kneePoleR: _jayjoKneePoleR,
          shoulderL: _shoulderL,
          elbowL: _jayjoElbowL,
          wristL: _jayjoWristL,
          elbowPoleL: _jayjoElbowPoleL,
          shoulderR: _shoulderR,
          elbowR: _jayjoElbowR,
          wristR: _jayjoWristR,
          elbowPoleR: _jayjoElbowPoleR,
          barRightDir: _jayjoBarRight,
          handPronation,
          bikeRollZ,
          stationaryBlend,
          effectiveReverse,
          charCfg,
        });
      } else if (autoRigInstance && autoRigSpec) {
        autoRigInstance.applyPose({
          hips: _hipPos,
          torsoQuat: torsoGroup.quaternion,
          headWorldQuat: _jayjoHeadWorldQuat,
          headOffset: _jayjoHeadOffset,
          spineBendRad,
          hipL: _hipL,
          kneeL: _kneeL,
          ankleL: _footL,
          hipR: _hipR,
          kneeR: _kneeR,
          ankleR: _footR,
          shoulderL: _shoulderL,
          elbowL: _jayjoElbowL,
          wristL: _jayjoWristL,
          shoulderR: _shoulderR,
          elbowR: _jayjoElbowR,
          wristR: _jayjoWristR,
          barRightDir: _jayjoBarRight,
          handPronation,
          gripAmount: effectiveRagdoll > 0.2 ? 0.15 : 0.9,
          spec: autoRigSpec,
        });
      }
    } else {
      positionLimbSegment(upperArmL, _shoulderL, _elbowL);
      positionLimbSegment(forearmL, _elbowL, _handL);
      positionLimbSegment(upperArmR, _shoulderR, _elbowR);
      positionLimbSegment(forearmR, _elbowR, _handR);
      upperArmL.scale.setScalar(ov);
      forearmL.scale.setScalar(ov);
      upperArmR.scale.setScalar(ov);
      forearmR.scale.setScalar(ov);
    }

    // Sprint-only whole-bike + rider aerodynamic wind streams: front cone tapering into body cylinder & rear wake with ease-in/ease-out
    const stepDt = Math.max(0.002, Math.min(0.05, dt));
    const gustTarget =
      Math.max(0, Math.min(1, windGustAmount)) * (1 - effectiveRagdoll) * (1 - stationaryBlend);
    const easeLambda = gustTarget > windEase01 ? 8.5 : 6.0;
    windEase01 += (gustTarget - windEase01) * (1 - Math.exp(-easeLambda * stepDt));
    if (windEase01 < 0.004 && gustTarget <= 0.004) windEase01 = 0;
    if (windEase01 > 0.996 && gustTarget >= 0.996) windEase01 = 1;

    const easeCurve = windEase01 * windEase01 * (3 - 2 * windEase01);

    if (easeCurve > 0.004) {
      windGustGroup.visible = true;
      windStreakMat.opacity = 0.66 * easeCurve;
      const tau = Math.PI * 2;
      const flowSpeedMult = 0.65 + easeCurve * 0.85;
      const envScale = 0.9 + 0.1 * easeCurve;

      // Bounding cone-to-cylinder envelope enclosing the full bike + rider in root (framePivot) space
      const gripZ = Math.min(leftGrip.z, rightGrip.z);
      const halfBarW = Math.max(Math.abs(leftGrip.x), Math.abs(rightGrip.x));
      const baseBodyRx = Math.max(isMtb ? 0.45 : 0.35, halfBarW + 0.13);
      const bottomY = 0.10;
      const topY = Math.max(1.24, joints.head.y + 0.18);
      const bodyCenterY = (bottomY + topY) * 0.5;
      const baseBodyRy = (topY - bottomY) * 0.5;
      const zFrontNose = Math.min(isMtb ? -1.24 : -1.10, gripZ - 0.68);
      const zRearWake = Math.max(isMtb ? 1.30 : 1.18, saddlePos.z + 0.96);
      const zSpan = zRearWake - zFrontNose;
      const coneApexY = 0.48;
      const sConeEnd = 0.34;
      const sWakeStart = 0.84;

      for (let i = 0; i < windSlots.length; i++) {
        const slot = windSlots[i];
        const cycleLen = 1 + slot.arcSpan;
        slot.phase = (slot.phase + stepDt * slot.speed * flowSpeedMult) % cycleLen;

        const ringRx = baseBodyRx + slot.ringOffset;
        const ringRy = baseBodyRy + slot.ringOffset * 0.85;
        const arr = slot.posArr;

        for (let k = 0; k <= WIND_RIBBON_SEGS; k++) {
          const segFrac = k / WIND_RIBBON_SEGS;
          const sRaw = slot.phase - (1 - segFrac) * slot.arcSpan;
          const s = sRaw < 0 ? 0 : sRaw > 1 ? 1 : sRaw;
          const inWindow = sRaw > 0 && sRaw < 1 ? Math.sin(sRaw * Math.PI) : 0;

          // 1) Front cone (0 <= s < sConeEnd) -> 2) Body cylinder (sConeEnd..sWakeStart) -> 3) Rear wake
          let profile = 1.0;
          let yCenter = bodyCenterY;
          if (s < sConeEnd) {
            const u = s / sConeEnd;
            const coneEase = Math.pow(Math.sin(u * Math.PI * 0.5), 0.82);
            profile = 0.06 + 0.94 * coneEase;
            const yBlend = u * u * (3 - 2 * u);
            yCenter = coneApexY + (bodyCenterY - coneApexY) * yBlend;
          } else if (s > sWakeStart) {
            const w = (s - sWakeStart) / (1 - sWakeStart);
            profile = 1.0 - 0.14 * w * w;
            yCenter = bodyCenterY + w * w * 0.04;
          }

          const rx = ringRx * profile * envScale;
          const ry = ringRy * profile * envScale;
          const theta = slot.baseAngle + slot.swirlDir * s * slot.swirlTurns * tau;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);

          const cx = cosT * rx;
          const cy = yCenter + sinT * ry + slot.yJitter * profile;
          const cz = zFrontNose + s * zSpan;

          // Finite-difference forward tangent along streamline (zero GC)
          const dtS = s < 0.992 ? 0.008 : -0.008;
          const s2 = s + dtS;
          let profile2 = 1.0;
          let yCenter2 = bodyCenterY;
          if (s2 < sConeEnd) {
            const u2 = s2 / sConeEnd;
            const coneEase2 = Math.pow(Math.sin(u2 * Math.PI * 0.5), 0.82);
            profile2 = 0.06 + 0.94 * coneEase2;
            const yBlend2 = u2 * u2 * (3 - 2 * u2);
            yCenter2 = coneApexY + (bodyCenterY - coneApexY) * yBlend2;
          } else if (s2 > sWakeStart) {
            const w2 = (s2 - sWakeStart) / (1 - sWakeStart);
            profile2 = 1.0 - 0.14 * w2 * w2;
            yCenter2 = bodyCenterY + w2 * w2 * 0.04;
          }
          const rx2 = ringRx * profile2 * envScale;
          const ry2 = ringRy * profile2 * envScale;
          const theta2 = slot.baseAngle + slot.swirlDir * s2 * slot.swirlTurns * tau;
          const cx2 = Math.cos(theta2) * rx2;
          const cy2 = yCenter2 + Math.sin(theta2) * ry2 + slot.yJitter * profile2;
          const cz2 = zFrontNose + s2 * zSpan;

          const sgn = dtS > 0 ? 1 : -1;
          const tx = (cx2 - cx) * sgn;
          const ty = (cy2 - cy) * sgn;
          const tz = (cz2 - cz) * sgn;

          // Cross(tangent, radial) gives surface-hugging ribbon width vector; blend slightly outward for silhouette clarity
          let bx = -tz * sinT;
          let by = tz * cosT;
          let bz = tx * sinT - ty * cosT;
          const bNorm = Math.hypot(bx, by, bz) || 1;
          bx = (bx / bNorm) * 0.84 + cosT * 0.24;
          by = (by / bNorm) * 0.84 + sinT * 0.24;
          bz = (bz / bNorm) * 0.84;
          const bLen = Math.hypot(bx, by, bz) || 1;

          const segTaper = Math.pow(Math.sin(segFrac * Math.PI), 0.78);
          const coneWidthScale = 0.35 + 0.65 * Math.min(1, profile * 2.5);
          const halfW =
            slot.halfWidth * segTaper * inWindow * coneWidthScale * (0.35 + 0.65 * easeCurve);
          const ox = (bx / bLen) * halfW;
          const oy = (by / bLen) * halfW;
          const oz = (bz / bLen) * halfW;

          const vIdx = k * 6;
          arr[vIdx] = cx - ox;
          arr[vIdx + 1] = cy - oy;
          arr[vIdx + 2] = cz - oz;
          arr[vIdx + 3] = cx + ox;
          arr[vIdx + 4] = cy + oy;
          arr[vIdx + 5] = cz + oz;
        }
        slot.posAttr.needsUpdate = true;
      }
    } else {
      windGustGroup.visible = false;
      windStreakMat.opacity = 0;
    }
  };

  const reapplyLastPose = () => {
    if (!hasLastPose) return;
    updatePose({
      leftPedal: lastPosePedalL,
      rightPedal: lastPosePedalR,
      leftGrip: lastPoseGripL,
      rightGrip: lastPoseGripR,
      saddlePos: lastPoseSaddle,
      tuckAmount: lastPoseTuck,
      sprintAmount: lastPoseSprint,
      skidAmount: lastPoseSkid,
      leanAngle: lastPoseLean,
      bikeRockAngle: lastPoseRock,
      isMtb: lastPoseIsMtb,
      brakeAmount: lastPoseBrake,
      aeroAmount: lastPoseAero,
      windAmount: lastPoseWind,
      barPitchBias: lastPoseBarBias,
      ragdollAmount: lastPoseRagdoll,
      ragdollSeed: lastPoseRagdollSeed,
      stopAmount: lastPoseStop,
      stopTiltAngle: lastPoseStopTilt,
      reverseWalkAmount: lastPoseReverseWalk,
      reversePhase: lastPoseReversePhase,
      windGustAmount: lastPoseWindGust,
      sprintConfig: lastPoseSprintCfg,
      characterConfig: activeCharConfig,
      cameraConfig: activeCameraConfig,
      dt: 0,
    });
  };

  if (isCustomAutoRigVariant) {
    cancelAutoRigSub = onAutoRigCharactersChange(() => {
      if (!autoRigInstance) {
        mountCustomAutoRig();
      }
    });
  } else if (!riggedJayJo) {
    cancelJayJoSub = onJayJoGlbReady(
      () => {
        mountJayJoTemplate();
        reapplyLastPose();
      },
      true,
      variantId
    );
  }

  return {
    root,
    faceAnchor,
    chestAnchor,
    baseCameraMounts,
    baseAnchors,
    joints,
    setHeadHidden: (hidden: boolean) => {
      headHiddenState = hidden;
      riggedJayJo?.setHeadHidden(hidden);
      autoRigInstance?.setHeadHidden(hidden);
    },
    setTorsoHidden: (hidden: boolean) => {
      torsoHiddenState = hidden;
      riggedJayJo?.setTorsoHidden(hidden);
      autoRigInstance?.setTorsoHidden(hidden);
      if (!riggedJayJo && !autoRigInstance) {
        setProceduralVisible(true);
      }
    },
    setCharacterConfig: (cfg?: DevCharacterRigConfig | null) => {
      activeCharConfig = cfg
        ? normalizeDevCharacterRigConfig(cfg)
        : createDefaultDevCharacterRigConfig();
      reapplyLastPose();
    },
    setCameraConfig: (cfg?: DevCameraRigConfig | null) => {
      activeCameraConfig = cfg
        ? normalizeDevCameraRigConfig(cfg)
        : createDefaultDevCameraRigConfig();
      reapplyLastPose();
    },
    updatePose,
    dispose: () => {
      disposed = true;
      cancelJayJoSub?.();
      cancelJayJoSub = null;
      cancelAutoRigSub?.();
      cancelAutoRigSub = null;
      autoRigInstance?.dispose();
      autoRigInstance = null;
      for (const d of disposables) d.dispose();
    },
  };
}
