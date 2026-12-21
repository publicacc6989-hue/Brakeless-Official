import * as THREE from 'three';
import {
  buildChainLoopGeometry,
  ChainLoopGeometry,
  ChainMotionState,
  ChainSample,
  computeFixedPitchChainLayout,
  FIXED_CHAIN_LINK_PITCH,
  getChainringRadius,
  getCogRadius,
  getFixieFrameGeometry,
  getGearOption,
  getManilaPursuitFrameGeometry,
  MAX_CHAIN_LINK_PAIRS,
  MtbChainLoopGeometry,
  sampleChainLoop,
  stepChainSlack,
  WHEEL_RADIUS,
} from './chainMath';
import { buildMtbBike } from './mtbBuilder';
import {
  buildMachinedSprocketGeometry,
  buildTaperedSpiderArmGeometry,
} from './sprocketGeo';
import { BikeConfig, CableEndKey, FitmentConfig, HANDLEBARS, HandlebarId, TSUNAMI_COLORWAYS } from './types';
import { ProceduralTextures } from './textures';
import {
  createTsunamiGlbAssembly,
  getCachedTsunamiSnm100Glb,
  onTsunamiGlbReady,
} from './tsunamiGlb';
import {
  createMountedHandlebarModel,
  createMountedStemModel,
  onCockpitModelReady,
} from './cockpitModels';
import {
  CustomFrameDesign,
  FrameTubeKey,
  createDefaultCustomFrame,
  loadCustomFrames,
} from './customFrames';
import { mountCustomPrimitives } from './customFramePrimitives';
import {
  CustomHandlebarDesign,
  createDefaultCustomHandlebar,
  loadCustomHandlebars,
} from './customHandlebars';
import { buildCustomHandlebarAssembly } from './customHandlebarMesh';
import {
  getActiveDevBikeForConfig,
  getDevCustomPartById,
  mountCustomWheelsetSidePart,
  mountDevBikeImportedParts,
  mountSelectedCustomPartsForConfig,
  resolveActiveCustomWheelset,
} from './devCustomModels';
import {
  DEV_DISABLE_HANDLEBAR_KEY,
  DEV_DISABLE_STEM_KEY,
  getDevBikeEffectiveDeletedParts,
  resolveDevBikeSlotTransforms,
} from './devStudioMath';
import type { DevImportedPartSlot, DevTransform3D } from './devStudioTypes';

/**
 * Compact, straight-geometry 700c track frame coordinates (inspired by Tsunami SNM100 / Look 564 / Cervelo T4):
 * - Tight 1.00m wheelbase with rear tire tucked right behind the seat tube
 * - Horizontal straight top tube with tall track seatpost (saddle higher than slammed stem)
 * - Guaranteed tire-to-frame clearance around both 700c wheels
 */
export const BIKE_GEO = {
  frontAxleZ: -0.575,
  rearAxleZ: 0.425,
  axleY: WHEEL_RADIUS, // 0.34
  bbZ: 0.025,
  bbY: 0.275,
  chainLineX: 0.048,
  pedalStanceX: 0.118,
  crankLength: 0.168,
  seatClampZ: 0.21,
  seatClampY: 0.96,
  headTopZ: -0.405,
  headTopY: 0.83,
  headBotZ: -0.44,
  headBotY: 0.715,
  barHalfWidth: 0.19,
};

export interface StudioTubeHandle {
  group: THREE.Group;
  center: THREE.Vector3;
}

export interface StudioCableEndHandle {
  key: CableEndKey;
  label: string;
  group: THREE.Group;
  basePos: THREE.Vector3;
}

export interface BikeStudioHandles {
  frameGroup: THREE.Group;
  frontWheelGroup: THREE.Group;
  rearWheelGroup: THREE.Group;
  frontWheelSpinGroup?: THREE.Group;
  rearWheelSpinGroup?: THREE.Group;
  crankGroup: THREE.Group;
  leftPedalGroup?: THREE.Group;
  leftPedalBasePos?: THREE.Vector3;
  rightPedalGroup?: THREE.Group;
  rightPedalBasePos?: THREE.Vector3;
  pedalsGroup?: THREE.Group;
  pedalsBasePos?: THREE.Vector3;
  saddleGroup?: THREE.Group;
  seatpostBaseGroup?: THREE.Group;
  stemGroup?: THREE.Group;
  forkPivotGroup?: THREE.Group;
  forkPivotBasePos?: THREE.Vector3;
  steererAxisBase?: THREE.Vector3;
  steererAxisActive?: THREE.Vector3;
  frontWheelBasePos: THREE.Vector3;
  rearWheelBasePos: THREE.Vector3;
  crankBasePos: THREE.Vector3;
  saddleBasePos?: THREE.Vector3;
  seatpostBaseDefaultPos?: THREE.Vector3;
  stemBasePos?: THREE.Vector3;
  tubes: Partial<Record<FrameTubeKey, StudioTubeHandle>>;
  primitives: Map<string, THREE.Mesh>;
  barGroup?: THREE.Group;
  baseBarPivot?: THREE.Group;
  barPrimitives?: Map<string, THREE.Mesh>;
  forkGroup?: THREE.Group;
  forkBasePos?: THREE.Vector3;
  handlebarGroup?: THREE.Group;
  handlebarBasePos?: THREE.Vector3;
  leftBrakeLeverGroup?: THREE.Group;
  leftBrakeLeverBasePos?: THREE.Vector3;
  rightBrakeLeverGroup?: THREE.Group;
  rightBrakeLeverBasePos?: THREE.Vector3;
  shifterGroup?: THREE.Group;
  shifterBasePos?: THREE.Vector3;
  cableEnds?: Partial<Record<CableEndKey, StudioCableEndHandle>>;
  cogGroup?: THREE.Group;
  cogBasePos?: THREE.Vector3;
  standPivotGroup?: THREE.Group;
  rearAxleCenterLocal?: THREE.Vector3;
}

export interface BuiltTrackBike {
  root: THREE.Group;
  framePivot: THREE.Group;
  frontForkPivot: THREE.Group;
  frontWheelGroup: THREE.Group;
  rearWheelGroup: THREE.Group;
  crankGroup: THREE.Group;
  leftPedalGroup: THREE.Group;
  rightPedalGroup: THREE.Group;
  chainInstancedMesh: THREE.InstancedMesh;
  innerChainInstancedMesh: THREE.InstancedMesh;
  chainLoop: ChainLoopGeometry | MtbChainLoopGeometry;
  chainLinkCount: number;
  leftPedalLocalPos: THREE.Vector3;
  rightPedalLocalPos: THREE.Vector3;
  leftGripLocalPos: THREE.Vector3;
  rightGripLocalPos: THREE.Vector3;
  saddleTopLocalPos: THREE.Vector3;
  tailLightMat: THREE.MeshStandardMaterial | null;
  studioHandles?: BikeStudioHandles;
  updateFitmentPreview?: (
    nextFit: FitmentConfig,
    extraPartTransforms?: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => void;
  applyDevDeletedParts?: (deletedParts: string[]) => void;
  updateDrivetrain: (
    frontWheelSpinAngle: number,
    rearWheelSpinAngle: number,
    crankAngle: number,
    steerAngle: number,
    elapsedSec?: number,
    activeCogIndex?: number,
    targetCogIndex?: number,
    skipChainLinksOrMotion?: boolean | ChainMotionState,
    motion?: ChainMotionState
  ) => void;
  dispose: () => void;
}

const _dummyMat = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3(1, 1, 1);
const _dummyEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _upAxis = new THREE.Vector3(0, 1, 0);
const _spDir = new THREE.Vector3();
const _chainSample: ChainSample = { z: 0, y: 0, tangentAngle: 0 };
const _pedalTmp = new THREE.Vector3();
const _pivotRotEuler = new THREE.Euler(0, 0, 0, 'XYZ');

export function tagSlotSubMeshes(root: THREE.Object3D, slotName: string): void {
  let idx = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const uk = obj.userData?.studioKind;
    if (uk === 'devImported' || uk === 'devImportedSub' || uk === 'cableEnd') return;
    if (!obj.userData) obj.userData = {};
    if (!obj.userData.studioMeshKey) {
      obj.userData.studioMeshKey = `mesh:${slotName}:${idx}`;
      const rawName = (obj.name || '').trim();
      obj.userData.studioMeshLabel = rawName
        ? `${slotName}: ${rawName}`
        : `${slotName} #${idx + 1}`;
    }
    if (!obj.userData.studioKind) {
      obj.userData.studioKind = 'part';
      obj.userData.studioPart = slotName;
    }
    idx += 1;
  });
}

export function createTaperedTubeBetween(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radiusStart: number,
  radiusEnd: number,
  radialSegments = 12,
  scaleX = 1.0,
  scaleZ = 1.0
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  // Note: CylinderGeometry top is +Y (p2), bottom is -Y (p1)
  const geo = new THREE.CylinderGeometry(radiusEnd, radiusStart, len, radialSegments, 1);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
  }
  const mesh = new THREE.Mesh(geo);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createTubeBetween(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  radialSegments = 12,
  scaleX = 1.0,
  scaleZ = 1.0
): THREE.Mesh {
  return createTaperedTubeBetween(p1, p2, radius, radius, radialSegments, scaleX, scaleZ);
}

/**
 * Loads an external image URL, center-crops it to 1:1 aspect ratio, and draws it into a
 * 512x512 circular CanvasTexture so it cleanly fills a track disc wheel.
 */
function applyCroppedDiscImage(
  url: string,
  targetMat: THREE.MeshPhysicalMaterial,
  disposables: Array<{ dispose: () => void }>,
  isDisposed: () => boolean
): void {
  const trimmed = url.trim();
  if (!trimmed) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const cancelLoad = () => {
    img.onload = null;
    img.onerror = null;
  };
  disposables.push({ dispose: cancelLoad });
  img.onerror = cancelLoad;
  img.onload = () => {
    img.onload = null;
    img.onerror = null;
    if (isDisposed() || img.width <= 0 || img.height <= 0) return;
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (iw <= 0 || ih <= 0) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    const scale = Math.max(size / iw, size / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = (size - drawW) * 0.5;
    const dy = (size - drawH) * 0.5;

    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, size * 0.495, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();

    // Subtle carbon outer rim shading ring
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.38,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    disposables.push(tex);
    targetMat.map = tex;
    targetMat.color.setHex(0xffffff);
    targetMat.roughness = 0.3;
    targetMat.needsUpdate = true;
  };
  img.src = trimmed;
}

/**
 * Builds a high-flange CNC machined track hub via LatheGeometry + hexagonal track axle nuts.
 */
function buildMachinedTrackHub(
  hubMat: THREE.Material,
  nutMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();

  // Lathe profile along Y then rotated to X axle axis
  const pts = [
    new THREE.Vector2(0.008, -0.054),
    new THREE.Vector2(0.013, -0.052),
    new THREE.Vector2(0.013, -0.036),
    new THREE.Vector2(0.031, -0.034), // Left high flange
    new THREE.Vector2(0.031, -0.029),
    new THREE.Vector2(0.015, -0.026), // Tapered center shell
    new THREE.Vector2(0.013, 0.0),
    new THREE.Vector2(0.015, 0.026),
    new THREE.Vector2(0.031, 0.029), // Right high flange
    new THREE.Vector2(0.031, 0.034),
    new THREE.Vector2(0.013, 0.036),
    new THREE.Vector2(0.013, 0.052),
    new THREE.Vector2(0.008, 0.054),
  ];
  const hubGeo = new THREE.LatheGeometry(pts, 20);
  hubGeo.rotateZ(Math.PI / 2);
  disposables.push(hubGeo);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  hubMesh.castShadow = true;
  g.add(hubMesh);

  // Hexagonal track axle nuts on both outer ends
  const nutGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.011, 6);
  nutGeo.rotateZ(Math.PI / 2);
  const washerGeo = new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 14);
  washerGeo.rotateZ(Math.PI / 2);
  disposables.push(nutGeo, washerGeo);

  for (const side of [-1, 1]) {
    const nut = new THREE.Mesh(nutGeo, nutMat);
    nut.position.x = side * 0.062;
    const washer = new THREE.Mesh(washerGeo, nutMat);
    washer.position.x = side * 0.055;
    g.add(nut, washer);
  }

  return g;
}

/**
 * Builds planar-UV RingGeometry so a 1:1 cropped texture maps cleanly onto a wheel disc face.
 */
export function buildPlanarDiscFaceGeo(innerR: number, outerR: number): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, 48, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (outerR * 2), 0.5 + y / (outerR * 2));
  }
  uv.needsUpdate = true;
  geo.rotateY(Math.PI / 2);
  return geo;
}

export function createWheel(
  isFront: boolean,
  config: BikeConfig,
  cogTeeth: number,
  textures: ProceduralTextures,
  disposables: Array<{ dispose: () => void }>,
  isDisposed: () => boolean,
  skipSingleCog = false,
  skipProceduralWheel = false
): THREE.Group {
  const wheelGroup = new THREE.Group();
  if (skipProceduralWheel) {
    return wheelGroup;
  }
  const R = WHEEL_RADIUS;

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161618,
    roughness: 0.88,
    metalness: 0.04,
  });

  const sidewallHex =
    config.tireStyle === 'tan-wall'
      ? 0xc29b61
      : config.tireStyle === 'white-wall'
      ? 0xe7e5e4
      : config.tireStyle === 'red-line'
      ? 0xdc2626
      : config.tireStyle === 'accent-stripe'
      ? new THREE.Color(config.accentColor).getHex()
      : 0x222226;

  const sidewallMat = new THREE.MeshStandardMaterial({
    color: sidewallHex,
    roughness: 0.72,
    metalness: 0.06,
  });
  const carbonRimMat = new THREE.MeshPhysicalMaterial({
    color: 0x202024,
    map: textures.carbonMap,
    roughness: 0.24,
    metalness: 0.16,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0x1e1e22,
    roughness: 0.28,
    metalness: 0.78,
  });
  const cncAlloyMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    roughness: 0.2,
    metalness: 0.92,
  });
  const hubAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor),
    roughness: 0.26,
    metalness: 0.86,
  });
  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0xa8a29e,
    roughness: 0.3,
    metalness: 0.88,
  });
  disposables.push(tireMat, sidewallMat, carbonRimMat, alloyMat, cncAlloyMat, hubAccentMat, spokeMat);

  // Tire tread
  const tireGeo = new THREE.TorusGeometry(R - 0.014, 0.014, 12, 42);
  tireGeo.rotateY(Math.PI / 2);
  disposables.push(tireGeo);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  wheelGroup.add(tireMesh);

  // Sidewall stripe (tan-wall, white-wall, red-line, accent-stripe)
  if (config.tireStyle !== 'stealth-black') {
    const innerRing = config.tireStyle === 'white-wall' || config.tireStyle === 'tan-wall' ? R - 0.032 : R - 0.027;
    const swGeo = new THREE.RingGeometry(innerRing, R - 0.019, 38);
    swGeo.rotateY(Math.PI / 2);
    disposables.push(swGeo);
    const swL = new THREE.Mesh(swGeo, sidewallMat);
    swL.position.x = -0.0135;
    const swR = new THREE.Mesh(swGeo, sidewallMat);
    swR.position.x = 0.0135;
    swR.rotation.y = Math.PI;
    wheelGroup.add(swL, swR);
  }

  const useTriSpoke = config.wheelset === 'trispoke-disc' && isFront;
  const useFourSpoke = config.wheelset === 'four-spoke-track' && isFront;
  const useFiveSpoke = config.wheelset === 'five-spoke-88' && isFront;
  const useSixMag = config.wheelset === 'six-spoke-mag';
  const useDisc =
    config.wheelset === 'dual-disc' || (config.wheelset === 'trispoke-disc' && !isFront);

  if (useTriSpoke || useFourSpoke || useFiveSpoke || useSixMag) {
    const bladeCount = useTriSpoke ? 3 : useFourSpoke ? 4 : useFiveSpoke ? 5 : 6;
    const rimGeo = new THREE.TorusGeometry(R - 0.042, useSixMag ? 0.017 : 0.02, 10, 40);
    rimGeo.rotateY(Math.PI / 2);
    rimGeo.scale(0.55, 1, 1);
    disposables.push(rimGeo);
    const magMat = useSixMag ? alloyMat : carbonRimMat;
    const rimMesh = new THREE.Mesh(rimGeo, magMat);
    rimMesh.castShadow = true;
    wheelGroup.add(rimMesh);

    const bladeWidth = useTriSpoke ? 0.025 : useFourSpoke ? 0.021 : useFiveSpoke ? 0.017 : 0.014;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-bladeWidth, 0.02);
    bladeShape.lineTo(bladeWidth, 0.02);
    bladeShape.lineTo(bladeWidth * 0.72, R - 0.044);
    bladeShape.lineTo(-bladeWidth * 0.72, R - 0.044);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: useSixMag ? 0.013 : 0.016,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0, useSixMag ? -0.0065 : -0.008);
    bladeGeo.rotateY(Math.PI / 2);
    disposables.push(bladeGeo);

    for (let i = 0; i < bladeCount; i++) {
      const blade = new THREE.Mesh(bladeGeo, magMat);
      blade.rotation.x = (i * Math.PI * 2) / bladeCount;
      blade.castShadow = true;
      wheelGroup.add(blade);
    }
  } else if (useDisc) {
    // Structural lenticular outer carbon rim + planar-UV circular disc faces (supports 1:1 custom image!)
    const rimRingGeo = new THREE.TorusGeometry(R - 0.032, 0.014, 10, 44);
    rimRingGeo.rotateY(Math.PI / 2);
    rimRingGeo.scale(0.72, 1, 1);
    disposables.push(rimRingGeo);
    const rimMesh = new THREE.Mesh(rimRingGeo, carbonRimMat);
    wheelGroup.add(rimMesh);

    const discMat = new THREE.MeshPhysicalMaterial({
      color: 0x222226,
      map: textures.carbonMap,
      roughness: 0.25,
      metalness: 0.14,
      clearcoat: 0.75,
      side: THREE.DoubleSide,
    });
    disposables.push(discMat);

    if (config.discImageUrl && config.discImageUrl.trim().length > 0) {
      applyCroppedDiscImage(config.discImageUrl, discMat, disposables, isDisposed);
    }

    const faceGeo = buildPlanarDiscFaceGeo(0.026, R - 0.026);
    disposables.push(faceGeo);
    const faceL = new THREE.Mesh(faceGeo, discMat);
    faceL.position.x = -0.011;
    faceL.castShadow = true;
    const faceR = new THREE.Mesh(faceGeo, discMat);
    faceR.position.x = 0.011;
    faceR.castShadow = true;
    wheelGroup.add(faceL, faceR);

    // Subtle accent stripe when no custom decal is set
    if (!config.discImageUrl?.trim()) {
      const stripeGeo = new THREE.RingGeometry(R - 0.064, R - 0.054, 40);
      stripeGeo.rotateY(Math.PI / 2);
      disposables.push(stripeGeo);
      const stripeL = new THREE.Mesh(stripeGeo, hubAccentMat);
      stripeL.position.x = -0.0125;
      const stripeR = new THREE.Mesh(stripeGeo, hubAccentMat);
      stripeR.position.x = 0.0125;
      stripeR.rotation.y = Math.PI;
      wheelGroup.add(stripeL, stripeR);
    }
  } else {
    const isDeep =
      config.wheelset === 'deep-carbon-88' ||
      config.wheelset === 'five-spoke-88' ||
      config.wheelset === 'four-spoke-track';
    const isMid42 = config.wheelset === 'machined-42mm';
    const rimTubeR = isDeep ? 0.032 : isMid42 ? 0.021 : 0.016;
    const rimRadius = R - 0.026 - rimTubeR;
    const rimGeo = new THREE.TorusGeometry(rimRadius, rimTubeR, 10, 42);
    rimGeo.rotateY(Math.PI / 2);
    rimGeo.scale(isDeep ? 0.38 : isMid42 ? 0.52 : 0.65, 1, 1);
    disposables.push(rimGeo);

    const rimMesh = new THREE.Mesh(rimGeo, isDeep ? carbonRimMat : alloyMat);
    rimMesh.castShadow = true;
    wheelGroup.add(rimMesh);

    if (isMid42) {
      // Bright CNC machined silver brake-track ring along outer rim perimeter
      const trackGeo = new THREE.RingGeometry(R - 0.036, R - 0.026, 40);
      trackGeo.rotateY(Math.PI / 2);
      disposables.push(trackGeo);
      const tL = new THREE.Mesh(trackGeo, cncAlloyMat);
      tL.position.x = -0.0105;
      const tR = new THREE.Mesh(trackGeo, cncAlloyMat);
      tR.position.x = 0.0105;
      tR.rotation.y = Math.PI;
      wheelGroup.add(tL, tR);
    }

    const spokeCount = isDeep ? 20 : isMid42 ? 24 : 28;
    const spokeLen = rimRadius - 0.028;
    const spokeGeo = new THREE.CylinderGeometry(0.0014, 0.0014, spokeLen, 4);
    disposables.push(spokeGeo);

    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const spoke = new THREE.Mesh(spokeGeo, spokeMat);
      const midR = 0.03 + spokeLen * 0.5;
      spoke.position.set(side * 0.021, Math.sin(a) * midR, Math.cos(a) * midR);
      spoke.rotation.x = Math.PI / 2 - a;
      spoke.rotation.z = side * 0.05;
      wheelGroup.add(spoke);
    }
  }

  // Machined High-Flange CNC Track Hub + Hex Axle Nuts
  wheelGroup.add(buildMachinedTrackHub(hubAccentMat, cncAlloyMat, disposables));

  // Rear fixed-gear track cog + stepped lockring on drive side (+X)
  if (!isFront && !skipSingleCog) {
    const cogR = getCogRadius(cogTeeth);
    const cogGeo = buildMachinedSprocketGeometry({
      teeth: cogTeeth,
      pitchRadius: cogR,
      thickness: 0.0034,
      toothHeight: 0.0054,
      innerRadius: 0.0155,
      cutouts:
        cogTeeth >= 15
          ? {
              count: 5,
              innerRadius: 0.019,
              outerRadius: cogR - 0.0042,
              arcFill: 0.48,
            }
          : undefined,
      bevel: true,
    });
    disposables.push(cogGeo);
    const cogMesh = new THREE.Mesh(cogGeo, cncAlloyMat);
    cogMesh.position.x = BIKE_GEO.chainLineX;
    wheelGroup.add(cogMesh);

    const lockGeo = new THREE.CylinderGeometry(0.0175, 0.0175, 0.007, 16);
    lockGeo.rotateZ(Math.PI / 2);
    disposables.push(lockGeo);
    const lockMesh = new THREE.Mesh(lockGeo, hubAccentMat);
    lockMesh.position.x = BIKE_GEO.chainLineX + 0.0055;
    wheelGroup.add(lockMesh);
  }

  return wheelGroup;
}

function buildWeaponMusashiTextures(disposables: Array<{ dispose: () => void }>): {
  ringTex: THREE.CanvasTexture;
  capTex: THREE.CanvasTexture;
  armTex: THREE.CanvasTexture;
} {
  // 512x512 Solid Black Aero Chainring with Brushed Core, 武藏 Calligraphy, BCD144 48T, Bolts & WEAPON Badge
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#0e1014';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal radial core fading into gloss black rim
  const coreGrad = ctx.createRadialGradient(cx, cy, 42, cx, cy, 178);
  coreGrad.addColorStop(0, '#5a606a');
  coreGrad.addColorStop(0.55, '#2b2f37');
  coreGrad.addColorStop(0.86, '#14171c');
  coreGrad.addColorStop(1, '#0b0c10');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 182, 0, Math.PI * 2);
  ctx.fill();

  // Inner machined bevel line
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 172, 0, Math.PI * 2);
  ctx.stroke();

  // 5 CNC circular bolt rosettes at 144 BCD radius
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + 0.18;
    const bx = cx + Math.cos(a) * 195;
    const by = cy + Math.sin(a) * 195;
    ctx.fillStyle = '#d4d4d8';
    ctx.beginPath();
    ctx.arc(bx, by, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(bx, by, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(bx, by, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // White Japanese Calligraphy "武藏" + BCD144 48T along left upper outer arc
  ctx.save();
  ctx.translate(cx - 175, cy - 82);
  ctx.rotate(-0.34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 42px serif';
  ctx.textAlign = 'center';
  ctx.fillText('武', 0, -14);
  ctx.fillText('藏', -6, 30);
  ctx.font = '700 13px "Chakra Petch", sans-serif';
  ctx.fillText('BCD144 48T', -4, 56);
  ctx.restore();

  // WEAPON circular crosshair roundel badge (bottom-left)
  ctx.save();
  ctx.translate(cx - 155, cy + 128);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(18, 0);
  ctx.moveTo(0, -18);
  ctx.lineTo(0, 18);
  ctx.stroke();
  ctx.restore();

  const ringTex = new THREE.CanvasTexture(c);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  ringTex.anisotropy = 4;

  // Spindle Cap with MM double-crown emblem
  const capC = document.createElement('canvas');
  capC.width = 128;
  capC.height = 128;
  const cc = capC.getContext('2d')!;
  cc.fillStyle = '#18181b';
  cc.fillRect(0, 0, 128, 128);
  cc.strokeStyle = '#d4d4d8';
  cc.lineWidth = 4;
  cc.beginPath();
  cc.arc(64, 64, 54, 0, Math.PI * 2);
  cc.stroke();
  cc.fillStyle = '#f4f4f5';
  cc.font = '900 46px "Chakra Petch", sans-serif';
  cc.textAlign = 'center';
  cc.textBaseline = 'middle';
  cc.fillText('M', 64, 66);
  const capTex = new THREE.CanvasTexture(capC);
  capTex.colorSpace = THREE.SRGBColorSpace;

  // Crank arm gloss black + WEAPON decal
  const armC = document.createElement('canvas');
  armC.width = 256;
  armC.height = 64;
  const ac = armC.getContext('2d')!;
  ac.fillStyle = '#101216';
  ac.fillRect(0, 0, 256, 64);
  ac.fillStyle = '#f4f4f5';
  ac.font = 'italic 900 22px "Chakra Petch", sans-serif';
  ac.textAlign = 'right';
  ac.textBaseline = 'middle';
  ac.fillText('WEAPON', 216, 42);
  const armTex = new THREE.CanvasTexture(armC);
  armTex.colorSpace = THREE.SRGBColorSpace;

  disposables.push(ringTex, capTex, armTex);
  return { ringTex, capTex, armTex };
}

function buildSkeacePowerpointTextures(disposables: Array<{ dispose: () => void }>): {
  ringTex: THREE.CanvasTexture;
  armTex: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, 512, 512);

  // Inner faceted geometric spider lattice
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 1.6;
  const rInner = 92;
  const rMid = 148;
  const segs = 18;
  for (let i = 0; i < segs; i++) {
    const a1 = (i / segs) * Math.PI * 2;
    const a2 = ((i + 1) / segs) * Math.PI * 2;
    const aMid = (a1 + a2) * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a1) * rInner, cy + Math.sin(a1) * rInner);
    ctx.lineTo(cx + Math.cos(aMid) * rMid, cy + Math.sin(aMid) * rMid);
    ctx.lineTo(cx + Math.cos(a2) * rInner, cy + Math.sin(a2) * rInner);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, rMid, 0, Math.PI * 2);
  ctx.stroke();

  // Star constellations etched around the outer chainring perimeter
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.fillStyle = '#f8fafc';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i++) {
    const baseA = (i / 8) * Math.PI * 2 + 0.2;
    const pts = [
      [cx + Math.cos(baseA) * 176, cy + Math.sin(baseA) * 176],
      [cx + Math.cos(baseA + 0.16) * 204, cy + Math.sin(baseA + 0.16) * 204],
      [cx + Math.cos(baseA + 0.34) * 190, cy + Math.sin(baseA + 0.34) * 190],
      [cx + Math.cos(baseA + 0.48) * 212, cy + Math.sin(baseA + 0.48) * 212],
    ];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.stroke();
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 5 subtle bolts
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 162, cy + Math.sin(a) * 162, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const ringTex = new THREE.CanvasTexture(c);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  ringTex.anisotropy = 4;

  // Crank arm with POWERPOINT SKEACE graphic
  const armC = document.createElement('canvas');
  armC.width = 256;
  armC.height = 64;
  const ac = armC.getContext('2d')!;
  ac.fillStyle = '#14161a';
  ac.fillRect(0, 0, 256, 64);
  ac.strokeStyle = '#e2e8f0';
  ac.lineWidth = 2;
  ac.strokeRect(44, 21, 108, 22);
  ac.fillStyle = '#f8fafc';
  ac.font = '700 13px "Chakra Petch", sans-serif';
  ac.textAlign = 'center';
  ac.textBaseline = 'middle';
  ac.fillText('POWERPOINT', 98, 32);
  ac.font = 'italic 900 15px "Chakra Petch", sans-serif';
  ac.textAlign = 'left';
  ac.fillText('SKEACE', 158, 32);
  const armTex = new THREE.CanvasTexture(armC);
  armTex.colorSpace = THREE.SRGBColorSpace;

  disposables.push(ringTex, armTex);
  return { ringTex, armTex };
}

function buildCybreiCarbonTextures(disposables: Array<{ dispose: () => void }>): {
  ringTex: THREE.CanvasTexture;
  armTex: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // 3K diagonal twill carbon weave
  ctx.fillStyle = '#16181d';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 10) {
    for (let x = 0; x < 512; x += 10) {
      const diag = ((x + y) / 10) % 3;
      ctx.fillStyle = diag === 0 ? '#272a32' : diag === 1 ? '#1c1e24' : '#121318';
      ctx.fillRect(x, y, 9, 9);
    }
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic 900 30px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('cybrei', 200, 96);

  const ringTex = new THREE.CanvasTexture(c);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  ringTex.anisotropy = 4;

  const armC = document.createElement('canvas');
  armC.width = 256;
  armC.height = 64;
  const ac = armC.getContext('2d')!;
  ac.fillStyle = '#141519';
  ac.fillRect(0, 0, 256, 64);
  ac.fillStyle = '#ffffff';
  ac.font = 'italic 900 26px "Chakra Petch", sans-serif';
  ac.textAlign = 'center';
  ac.textBaseline = 'middle';
  ac.fillText('cybrei', 132, 32);
  const armTex = new THREE.CanvasTexture(armC);
  armTex.colorSpace = THREE.SRGBColorSpace;

  disposables.push(ringTex, armTex);
  return { ringTex, armTex };
}

export function buildBandanaStrapTexture(disposables: Array<{ dispose: () => void }>): {
  strapTex: THREE.CanvasTexture;
  patchTex: THREE.CanvasTexture;
} {
  // B&W bandana / bicycle illustration pattern
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(0, 0, 256, 256);

  // Dark illustrated paisley/fixie motif pattern
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#111827';
  for (let y = 16; y < 256; y += 36) {
    for (let x = 16; x < 256; x += 42) {
      ctx.lineWidth = 2.5;
      // Mini track wheel motif
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 22, y + 4, 9, 0, Math.PI * 2);
      ctx.stroke();
      // Diamond frame crossbar
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 11, y - 6);
      ctx.lineTo(x + 22, y + 4);
      ctx.stroke();
      // Stipple paisley dots
      ctx.fillRect(x + 10, y + 14, 5, 5);
      ctx.fillRect(x + 26, y - 10, 4, 4);
    }
  }
  // Black heavy nylon border binding
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 234, 256, 22);

  const strapTex = new THREE.CanvasTexture(c);
  strapTex.colorSpace = THREE.SRGBColorSpace;
  strapTex.anisotropy = 4;

  // Woven grim-reaper-on-bike square patch
  const pc = document.createElement('canvas');
  pc.width = 128;
  pc.height = 128;
  const pctx = pc.getContext('2d')!;
  pctx.fillStyle = '#09090b';
  pctx.fillRect(0, 0, 128, 128);
  pctx.strokeStyle = '#f4f4f5';
  pctx.lineWidth = 5;
  pctx.strokeRect(10, 10, 108, 108);
  // Track wheel silhouette + figure + scythe curve inside square patch
  pctx.beginPath();
  pctx.arc(40, 82, 16, 0, Math.PI * 2);
  pctx.stroke();
  pctx.beginPath();
  pctx.arc(88, 82, 16, 0, Math.PI * 2);
  pctx.stroke();
  pctx.beginPath();
  pctx.moveTo(40, 82);
  pctx.lineTo(64, 58);
  pctx.lineTo(88, 82);
  pctx.moveTo(64, 58);
  pctx.lineTo(54, 34);
  pctx.lineTo(88, 32);
  pctx.stroke();
  const patchTex = new THREE.CanvasTexture(pc);
  patchTex.colorSpace = THREE.SRGBColorSpace;

  disposables.push(strapTex, patchTex);
  return { strapTex, patchTex };
}

export function buildSculptedCrankArmGeo(
  length: number,
  widthY: number,
  thicknessX: number,
  disposables: Array<{ dispose: () => void }>
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const rBase = widthY * 0.56;
  const rTip = widthY * 0.42;
  s.absarc(0, 0, rBase, Math.PI / 2, (Math.PI * 3) / 2, false);
  s.lineTo(length, -rTip);
  s.absarc(length, 0, rTip, -Math.PI / 2, Math.PI / 2, false);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thicknessX,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thicknessX * 0.5);
  // Shape extends along +X -> rotate so +X aligns with -Z (forward crank arm) and Z thickness aligns with X
  geo.rotateY(Math.PI / 2);
  disposables.push(geo);
  return geo;
}

function createCrankset(
  config: BikeConfig,
  chainringTeeth: number,
  textures: ProceduralTextures,
  disposables: Array<{ dispose: () => void }>
): {
  crankGroup: THREE.Group;
  leftPedalGroup: THREE.Group;
  rightPedalGroup: THREE.Group;
} {
  const crankGroup = new THREE.Group();
  const ringR = getChainringRadius(chainringTeeth);

  const isWeapon = config.crankset === 'weapon-musashi';
  const isSkeace = config.crankset === 'skeace-powerpoint';
  const isCybrei = config.crankset === 'cybrei-carbon';
  const isClassic = config.crankset === 'classic-fluted';
  const isDisc = config.crankset === 'aero-disc' || isWeapon || isSkeace || isCybrei;
  const isDirect4 = config.crankset === 'direct-4arm';
  const isHollow = config.crankset === 'omnim-hollow';

  const crankMat = new THREE.MeshPhysicalMaterial({
    color: isClassic ? 0xe5e5e5 : isHollow ? 0x27272a : 0x14161a,
    map: config.crankset === 'aero-disc' || isCybrei ? textures.carbonMap : null,
    roughness: isClassic ? 0.16 : isWeapon || isCybrei ? 0.18 : 0.28,
    metalness: isClassic ? 0.94 : isCybrei ? 0.25 : 0.78,
    clearcoat: isWeapon || isCybrei ? 0.85 : 0.2,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: isClassic ? 0xd4d4d8 : isWeapon || isSkeace ? 0x14161a : 0x24262c,
    roughness: 0.24,
    metalness: 0.86,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: isWeapon || isSkeace || isCybrei ? 0xd4d4d8 : new THREE.Color(config.accentColor),
    roughness: 0.24,
    metalness: 0.88,
  });
  const pedalMat = new THREE.MeshStandardMaterial({
    color: config.pedalStyle === 'toe-cages' ? 0x2e3138 : 0x16171b,
    roughness: 0.45,
    metalness: 0.58,
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.92,
  });
  disposables.push(crankMat, ringMat, boltMat, pedalMat, silverMetalMat);

  const bbGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.125, 16);
  bbGeo.rotateZ(Math.PI / 2);
  disposables.push(bbGeo);
  crankGroup.add(new THREE.Mesh(bbGeo, isWeapon || isSkeace || isCybrei ? ringMat : boltMat));

  // CNC machined track chainring with tapered beveled teeth & gullets (zero cube teeth)
  const ringInnerR = isDisc ? ringR - 0.014 : ringR - 0.0165;
  const machinedRingGeo = buildMachinedSprocketGeometry({
    teeth: chainringTeeth,
    pitchRadius: ringR,
    thickness: 0.0034,
    toothHeight: 0.0056,
    innerRadius: ringInnerR,
    bevel: true,
  });
  disposables.push(machinedRingGeo);
  const ringMesh = new THREE.Mesh(machinedRingGeo, ringMat);
  ringMesh.position.x = BIKE_GEO.chainLineX;
  crankGroup.add(ringMesh);

  let customArmTex: THREE.CanvasTexture | null = null;
  let customCapTex: THREE.CanvasTexture | null = null;

  if (isWeapon || isSkeace || isCybrei) {
    let ringTex: THREE.CanvasTexture;
    if (isWeapon) {
      const texs = buildWeaponMusashiTextures(disposables);
      ringTex = texs.ringTex;
      customCapTex = texs.capTex;
      customArmTex = texs.armTex;
    } else if (isSkeace) {
      const texs = buildSkeacePowerpointTextures(disposables);
      ringTex = texs.ringTex;
      customArmTex = texs.armTex;
    } else {
      const texs = buildCybreiCarbonTextures(disposables);
      ringTex = texs.ringTex;
      customArmTex = texs.armTex;
    }

    const discMat = new THREE.MeshPhysicalMaterial({
      map: ringTex,
      roughness: isSkeace ? 0.42 : 0.2,
      metalness: isWeapon ? 0.35 : 0.18,
      clearcoat: isWeapon || isCybrei ? 0.85 : 0.15,
      side: THREE.DoubleSide,
    });
    disposables.push(discMat);

    const discCoreGeo = new THREE.CylinderGeometry(ringR - 0.009, ringR - 0.009, 0.0044, 40);
    discCoreGeo.rotateZ(Math.PI / 2);
    const faceGeo = buildPlanarDiscFaceGeo(0.017, ringR - 0.0075);
    disposables.push(discCoreGeo, faceGeo);

    const coreMesh = new THREE.Mesh(discCoreGeo, ringMat);
    coreMesh.position.x = BIKE_GEO.chainLineX + 0.0045;
    const faceR = new THREE.Mesh(faceGeo, discMat);
    faceR.position.x = BIKE_GEO.chainLineX + 0.0074;
    const faceL = new THREE.Mesh(faceGeo, ringMat);
    faceL.position.x = BIKE_GEO.chainLineX + 0.0016;
    crankGroup.add(coreMesh, faceR, faceL);

    // CYBREI raised 4-arm sculpted CNC aluminum inner spider on top of the 3K carbon ring
    if (isCybrei) {
      const spiderHubGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.006, 20);
      spiderHubGeo.rotateZ(Math.PI / 2);
      const spiderArmGeo = buildTaperedSpiderArmGeometry(
        ringR * 0.62,
        0.028,
        0.015,
        0.0055,
        0,
        true
      );
      const boltGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.008, 12);
      boltGeo.rotateZ(Math.PI / 2);
      disposables.push(spiderHubGeo, spiderArmGeo, boltGeo);
      const spiderHub = new THREE.Mesh(spiderHubGeo, ringMat);
      spiderHub.position.x = BIKE_GEO.chainLineX + 0.01;
      crankGroup.add(spiderHub);

      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const arm = new THREE.Mesh(spiderArmGeo, ringMat);
        arm.position.set(BIKE_GEO.chainLineX + 0.0102, 0, 0);
        arm.rotation.x = Math.PI / 2 - a;
        crankGroup.add(arm);

        const bolt = new THREE.Mesh(boltGeo, silverMetalMat);
        bolt.position.set(
          BIKE_GEO.chainLineX + 0.0115,
          Math.sin(a) * (ringR * 0.61),
          Math.cos(a) * (ringR * 0.61)
        );
        crankGroup.add(bolt);
      }
    }
  } else if (isDisc || isHollow) {
    const spiderR = isDisc ? ringR - 0.01 : ringR * 0.68;
    const discGeo = new THREE.CylinderGeometry(spiderR, spiderR, 0.006, 36);
    discGeo.rotateZ(Math.PI / 2);
    disposables.push(discGeo);
    const discMesh = new THREE.Mesh(discGeo, crankMat);
    discMesh.position.x = BIKE_GEO.chainLineX + 0.0055;
    crankGroup.add(discMesh);
  }

  if (!isDisc) {
    const armCount = isDirect4 ? 4 : 5;
    const spiderCoreGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.007, 20);
    spiderCoreGeo.rotateZ(Math.PI / 2);
    const armLen = ringR - 0.011;
    const armGeo = buildTaperedSpiderArmGeometry(
      armLen,
      isDirect4 || isHollow ? 0.032 : 0.024,
      isDirect4 || isHollow ? 0.016 : 0.013,
      0.0062,
      isDirect4 ? 0.005 : 0,
      true
    );
    const boltGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.01, 10);
    boltGeo.rotateZ(Math.PI / 2);
    disposables.push(spiderCoreGeo, armGeo, boltGeo);

    const spiderCore = new THREE.Mesh(spiderCoreGeo, crankMat);
    spiderCore.position.x = BIKE_GEO.chainLineX + 0.0055;
    crankGroup.add(spiderCore);

    for (let i = 0; i < armCount; i++) {
      const a = (i / armCount) * Math.PI * 2;
      const arm = new THREE.Mesh(armGeo, crankMat);
      arm.position.set(BIKE_GEO.chainLineX + 0.0055, 0, 0);
      arm.rotation.x = Math.PI / 2 - a;
      crankGroup.add(arm);

      const boltAngle = a + (isDirect4 ? Math.atan2(0.005, armLen) : 0);
      const boltR = ringR - 0.012;
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(
        BIKE_GEO.chainLineX + 0.0055,
        Math.sin(boltAngle) * boltR,
        Math.cos(boltAngle) * boltR
      );
      crankGroup.add(bolt);
    }
  }

  // Sculpted tapered pill-profile crank arms (with printed arm branding for WEAPON / SKEACE / CYBREI)
  const crankArmGeo = buildSculptedCrankArmGeo(
    BIKE_GEO.crankLength,
    isHollow || isWeapon || isSkeace || isCybrei ? 0.036 : 0.03,
    0.012,
    disposables
  );

  const rightArm = new THREE.Mesh(crankArmGeo, crankMat);
  rightArm.position.set(0.074, 0, 0);
  rightArm.castShadow = true;
  crankGroup.add(rightArm);

  const leftArm = new THREE.Mesh(crankArmGeo, crankMat);
  leftArm.rotation.y = Math.PI;
  leftArm.position.set(-0.074, 0, 0);
  leftArm.castShadow = true;
  crankGroup.add(leftArm);

  if (customArmTex) {
    const decalPlaneGeo = new THREE.PlaneGeometry(BIKE_GEO.crankLength * 0.86, 0.026);
    decalPlaneGeo.rotateY(Math.PI / 2);
    const armDecalMat = new THREE.MeshStandardMaterial({
      map: customArmTex,
      roughness: isSkeace ? 0.38 : 0.22,
      metalness: 0.25,
    });
    disposables.push(decalPlaneGeo, armDecalMat);
    const armDecal = new THREE.Mesh(decalPlaneGeo, armDecalMat);
    armDecal.position.set(0.0826, 0, -BIKE_GEO.crankLength * 0.5);
    crankGroup.add(armDecal);
  }

  if (customCapTex) {
    const capGeo = new THREE.CircleGeometry(0.018, 20);
    capGeo.rotateY(Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({
      map: customCapTex,
      roughness: 0.22,
      metalness: 0.65,
    });
    disposables.push(capGeo, capMat);
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.set(0.0832, 0, 0);
    crankGroup.add(capMesh);
  }

  // Pedal Retention Styles: Bandana Velcro Straps, Double-Strap Toe Cages, or Clean Track Pedals
  const strapTexBundle =
    config.pedalStyle === 'velcro-straps' ? buildBandanaStrapTexture(disposables) : null;
  const strapCanvasMat = strapTexBundle
    ? new THREE.MeshStandardMaterial({
        map: strapTexBundle.strapTex,
        roughness: 0.88,
        metalness: 0.04,
      })
    : null;
  const reaperPatchMat = strapTexBundle
    ? new THREE.MeshStandardMaterial({
        map: strapTexBundle.patchTex,
        roughness: 0.82,
        metalness: 0.05,
      })
    : null;
  const nylonStrapMat = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.86,
    metalness: 0.06,
  });
  if (strapCanvasMat) disposables.push(strapCanvasMat);
  if (reaperPatchMat) disposables.push(reaperPatchMat);
  disposables.push(nylonStrapMat);

  const buildPedal = (sideSign: number) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(
      sideSign * BIKE_GEO.pedalStanceX,
      0,
      sideSign > 0 ? -BIKE_GEO.crankLength : BIKE_GEO.crankLength
    );

    const isWide = config.pedalStyle === 'velcro-straps';
    const bodyW = isWide ? 0.092 : 0.082;
    const bodyL = isWide ? 0.094 : 0.082;

    // Platform pedal body + spindle axle
    const spindleGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.044, 10);
    spindleGeo.rotateZ(Math.PI / 2);
    const bodyGeo = new THREE.BoxGeometry(bodyW, 0.016, bodyL);
    disposables.push(spindleGeo, bodyGeo);
    const spindle = new THREE.Mesh(spindleGeo, silverMetalMat);
    spindle.position.x = -sideSign * 0.04;
    const body = new THREE.Mesh(bodyGeo, pedalMat);
    body.castShadow = true;
    pGroup.add(spindle, body);

    if (config.pedalStyle === 'velcro-straps' && strapCanvasMat && reaperPatchMat) {
      // Traction pins along top platform edges
      const pinGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.005, 6);
      disposables.push(pinGeo);
      for (const px of [-0.036, 0, 0.036]) {
        for (const pz of [-0.038, 0.038]) {
          const pin = new THREE.Mesh(pinGeo, silverMetalMat);
          pin.position.set(px, 0.01, pz);
          pGroup.add(pin);
        }
      }

      // Wide arched freestyle Velcro strap wrapped in B&W bandana print
      const strapShape = new THREE.Shape();
      strapShape.moveTo(-0.046, 0.002);
      strapShape.bezierCurveTo(-0.048, 0.056, 0.048, 0.056, 0.046, 0.002);
      strapShape.lineTo(0.038, 0.002);
      strapShape.bezierCurveTo(0.039, 0.044, -0.039, 0.044, -0.038, 0.002);
      strapShape.closePath();
      const archGeo = new THREE.ExtrudeGeometry(strapShape, {
        depth: 0.052,
        bevelEnabled: true,
        bevelThickness: 0.0018,
        bevelSize: 0.0018,
        bevelSegments: 2,
      });
      archGeo.translate(0, 0, -0.026);
      disposables.push(archGeo);
      const archMesh = new THREE.Mesh(archGeo, strapCanvasMat);
      archMesh.position.z = -0.006;
      archMesh.castShadow = true;
      pGroup.add(archMesh);

      // Woven grim-reaper fixie patch on outer face
      const patchGeo = new THREE.PlaneGeometry(0.028, 0.028);
      patchGeo.rotateY((sideSign > 0 ? 1 : -1) * (Math.PI / 2));
      disposables.push(patchGeo);
      const patch = new THREE.Mesh(patchGeo, reaperPatchMat);
      patch.position.set(sideSign * 0.0475, 0.028, -0.006);
      pGroup.add(patch);
    } else if (config.pedalStyle === 'toe-cages') {
      // Sculpted alloy toe cage bumper curving over the front (-Z) of pedal + circular crest button
      for (const railX of [-0.03, 0.03]) {
        const cageCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(railX, 0.004, -0.036),
          new THREE.Vector3(railX * 0.92, 0.018, -0.09),
          new THREE.Vector3(railX * 0.78, 0.048, -0.084),
          new THREE.Vector3(railX * 0.85, 0.048, -0.02),
          new THREE.Vector3(railX, 0.014, 0.008),
        ]);
        const cageGeo = new THREE.TubeGeometry(cageCurve, 16, 0.005, 8, false);
        disposables.push(cageGeo);
        const cageRail = new THREE.Mesh(cageGeo, pedalMat);
        cageRail.castShadow = true;
        pGroup.add(cageRail);
      }

      // Cross bridge connecting left/right toe cage rails + emblem medallion
      const bridgeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.028, 0.034, -0.088),
        new THREE.Vector3(0, 0.045, -0.092),
        new THREE.Vector3(0.028, 0.034, -0.088),
      ]);
      const bridgeGeo = new THREE.TubeGeometry(bridgeCurve, 10, 0.006, 8, false);
      const crestGeo = new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 12);
      crestGeo.rotateZ(Math.PI / 2);
      disposables.push(bridgeGeo, crestGeo);
      const bridge = new THREE.Mesh(bridgeGeo, pedalMat);
      const crest = new THREE.Mesh(crestGeo, silverMetalMat);
      crest.position.set(sideSign * 0.034, 0.024, -0.044);
      pGroup.add(bridge, crest);

      // Twin parallel woven retention straps + chrome roller buckles
      const strapShape = new THREE.Shape();
      strapShape.moveTo(-0.042, 0.002);
      strapShape.bezierCurveTo(-0.044, 0.055, 0.044, 0.055, 0.042, 0.002);
      strapShape.lineTo(0.036, 0.002);
      strapShape.bezierCurveTo(0.038, 0.047, -0.038, 0.047, -0.036, 0.002);
      strapShape.closePath();
      const singleStrapGeo = new THREE.ExtrudeGeometry(strapShape, {
        depth: 0.012,
        bevelEnabled: false,
      });
      singleStrapGeo.translate(0, 0, -0.006);
      const buckleGeo = new THREE.BoxGeometry(0.004, 0.014, 0.016);
      disposables.push(singleStrapGeo, buckleGeo);

      for (const zOff of [-0.026, -0.006]) {
        const sMesh = new THREE.Mesh(singleStrapGeo, nylonStrapMat);
        sMesh.position.z = zOff;
        const buckle = new THREE.Mesh(buckleGeo, silverMetalMat);
        buckle.position.set(sideSign * 0.041, 0.018, zOff);
        pGroup.add(sMesh, buckle);
      }
    }

    return pGroup;
  };

  const rightPedalGroup = buildPedal(1);
  const leftPedalGroup = buildPedal(-1);
  crankGroup.add(rightPedalGroup, leftPedalGroup);

  return { crankGroup, leftPedalGroup, rightPedalGroup };
}

/**
 * Builds sculpted horizontal track rear dropouts (stainless silver inner axle plates
 * plus triangular cutout web pocket matching The Project Manila Animal Pursuit).
 */
function buildTrackDropoutPlate(disposables: Array<{ dispose: () => void }>): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.032, -0.014);
  s.lineTo(0.015, -0.015);
  s.absarc(0.015, 0, 0.015, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-0.022, 0.018);
  s.quadraticCurveTo(-0.036, 0.008, -0.032, -0.014);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.0055,
    bevelEnabled: true,
    bevelThickness: 0.0014,
    bevelSize: 0.0014,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.00275);
  geo.rotateY(Math.PI / 2);
  disposables.push(geo);
  return geo;
}

function buildTrackDropoutGussetWeb(
  sideSign: number,
  disposables: Array<{ dispose: () => void }>
): THREE.BufferGeometry {
  // Coordinates in side-view plane: Shape X -> +Z after rotateY(-PI/2)
  const web = new THREE.Shape();
  web.moveTo(-0.072, -0.013);
  web.lineTo(0.006, -0.017);
  web.lineTo(0.014, 0.005);
  web.lineTo(-0.008, 0.024);
  web.lineTo(-0.056, 0.072);
  web.lineTo(-0.068, 0.054);
  web.quadraticCurveTo(-0.042, 0.024, -0.072, 0.006);
  web.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-0.048, -0.001);
  hole.lineTo(-0.014, -0.003);
  hole.lineTo(-0.038, 0.036);
  hole.closePath();
  web.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(web, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.0055);
  geo.rotateY(-Math.PI / 2);
  if (sideSign < 0) {
    geo.scale(-1, 1, 1);
  }
  disposables.push(geo);
  return geo;
}

/**
 * Creates a crisp transparent CanvasTexture decal wrap for cylindrical/oval frame tubes
 * so brand typography and racing stripes read cleanly on both left and right sides.
 */
export function createTubeDecalSleeve(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  rStart: number,
  rEnd: number,
  scaleX: number,
  scaleZ: number,
  opts: {
    text?: string;
    subText?: string;
    italic?: boolean;
    fontScale?: number;
    textColor: string;
    strokeColor?: string;
    accentColor?: string;
    diagonalStripes?: boolean;
    forkLadderStripes?: boolean;
    headBadge?: boolean;
    teamBands?: boolean;
    mondrianLivery?: boolean;
    shukakuGraphics?: boolean;
    snm100Bands?: boolean;
    dosnoventaTokyo?: boolean;
    spanStart?: number;
    spanEnd?: number;
    stripeTiltCosPx?: number;
  },
  disposables: Array<{ dispose: () => void }>
): THREE.Mesh {
  const spanA = opts.spanStart ?? 0.14;
  const spanB = opts.spanEnd ?? 0.88;
  const s1 = p1.clone().lerp(p2, spanA);
  const s2 = p1.clone().lerp(p2, spanB);
  const r1 = THREE.MathUtils.lerp(rStart, rEnd, spanA) * 1.028;
  const r2 = THREE.MathUtils.lerp(rStart, rEnd, spanB) * 1.028;

  const dir = new THREE.Vector3().subVectors(s2, s1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r2, r1, len, 24, 1, true);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (opts.mondrianLivery) {
    // Authentic LOOK 564 Mondrian geometric color-block racing livery (Red, Blue, Yellow, Black, White)
    ctx.fillStyle = '#0a0b0e';
    ctx.fillRect(0, 0, 512, 110);
    ctx.fillRect(0, 914, 512, 110);

    ctx.fillStyle = '#dc2626'; // Mondrian Red block (upper)
    ctx.fillRect(0, 122, 512, 148);

    ctx.fillStyle = '#1d4ed8'; // Mondrian Cobalt Blue block (upper-mid)
    ctx.fillRect(0, 282, 512, 116);

    ctx.fillStyle = '#f8fafc'; // Crisp white center plaque for bold black LOOK / 564 typography
    ctx.fillRect(0, 412, 512, 200);

    ctx.fillStyle = '#facc15'; // Mondrian Racing Yellow block (lower-mid)
    ctx.fillRect(0, 626, 512, 144);

    ctx.fillStyle = '#dc2626'; // Lower Mondrian Red accent block
    ctx.fillRect(0, 782, 512, 120);

    // Crisp Mondrian black grid separator rules
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 110, 512, 14);
    ctx.fillRect(0, 270, 512, 14);
    ctx.fillRect(0, 398, 512, 14);
    ctx.fillRect(0, 612, 512, 14);
    ctx.fillRect(0, 770, 512, 14);
    ctx.fillRect(0, 902, 512, 14);
    // Vertical Mondrian cross-bars strictly above/below the center logo plaque
    ctx.fillRect(210, 122, 20, 276);
    ctx.fillRect(464, 122, 20, 276);
    ctx.fillRect(48, 626, 20, 276);
    ctx.fillRect(300, 626, 20, 276);
  }

  if (opts.shukakuGraphics) {
    // Pizz Shukaku bold angular stencil bands + crimson/obsidian razor stripes
    ctx.fillStyle = '#0d0f13';
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(512, 12);
    ctx.lineTo(512, 148);
    ctx.lineTo(0, 198);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(0, 214);
    ctx.lineTo(512, 164);
    ctx.lineTo(512, 204);
    ctx.lineTo(0, 254);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0d0f13';
    ctx.beginPath();
    ctx.moveTo(0, 790);
    ctx.lineTo(512, 742);
    ctx.lineTo(512, 878);
    ctx.lineTo(0, 926);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 944, 512, 28);
  }

  if (opts.snm100Bands) {
    // Tsunami SNM100 crisp racing dual bands + subtle chevron
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 36, 512, 28);
    ctx.fillRect(0, 82, 512, 12);
    ctx.fillStyle = '#0b0c10';
    ctx.fillRect(0, 924, 512, 52);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 904, 512, 14);
  }

  if (opts.dosnoventaTokyo) {
    // Dosnoventa Tokyo minimal crimson/white Japanese block accent
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 48, 512, 34);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(128, 134, 24, 0, Math.PI * 2);
    ctx.arc(384, 134, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 932, 512, 26);
  }

  if (opts.diagonalStripes) {
    // Manila Animal downtube: solid upper black wedge + 13 crisp world-horizontal black racing bars
    const amp = opts.stripeTiltCosPx ?? 34;
    ctx.fillStyle = '#090b0e';

    // Top solid black wedge below headtube junction
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    for (let x = 512; x >= 0; x -= 16) {
      const theta = (x / 512) * Math.PI * 2;
      ctx.lineTo(x, 146 + amp * Math.cos(theta));
    }
    ctx.closePath();
    ctx.fill();

    // 13 thick black horizontal-cut bands descending cleanly down to the BB gap
    const stepY = 58;
    const barThick = 34;
    for (let baseY = 176; baseY <= 890; baseY += stepY) {
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const theta = (x / 512) * Math.PI * 2;
        const yTop = baseY + amp * Math.cos(theta);
        if (x === 0) ctx.moveTo(x, yTop);
        else ctx.lineTo(x, yTop);
      }
      for (let x = 512; x >= 0; x -= 16) {
        const theta = (x / 512) * Math.PI * 2;
        const yBot = baseY + barThick + amp * Math.cos(theta);
        ctx.lineTo(x, yBot);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  if (opts.forkLadderStripes) {
    // Straight-blade track fork outer/front black hash ladder graphic
    ctx.fillStyle = '#0a0b0e';
    const stepY = 36;
    const barH = 19;
    for (let y = 76; y < 950; y += stepY) {
      // Cover outer + front flanks (around u=0.25, u=0.5, u=0.75) leaving rear clean
      ctx.fillRect(92, y, 328, barH);
    }
  }

  if (opts.headBadge) {
    // Black-and-white crest headbadge centered on front (-Z, u=0.5) of headtube
    const cx = 256;
    const cy = 512;
    ctx.save();
    ctx.fillStyle = '#0b0c10';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy - 110);
    ctx.lineTo(cx + 46, cy - 110);
    ctx.lineTo(cx + 42, cy + 45);
    ctx.lineTo(cx, cy + 120);
    ctx.lineTo(cx - 42, cy + 45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx, cy - 26, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 24, cy + 18, 48, 12);
    ctx.fillRect(cx - 18, cy + 42, 36, 10);
    ctx.restore();
  }

  if (opts.teamBands) {
    ctx.fillStyle = opts.accentColor ?? '#f59e0b';
    ctx.fillRect(0, 32, 512, 46);
    ctx.fillRect(0, 946, 512, 46);
  }

  const drawSideText = (uCenter: number, rotRad: number) => {
    if (!opts.text) return;
    ctx.save();
    ctx.translate(uCenter * canvas.width, canvas.height * 0.5);
    ctx.rotate(rotRad);
    const px = Math.round(76 * (opts.fontScale ?? 1));
    const style = opts.italic ? 'italic 900' : '900';
    ctx.font = `${style} ${px}px "Chakra Petch", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (opts.strokeColor) {
      ctx.lineWidth = 10;
      ctx.strokeStyle = opts.strokeColor;
      ctx.strokeText(opts.text, 0, 0);
    }
    ctx.fillStyle = opts.textColor;
    ctx.fillText(opts.text, 0, 0);

    if (opts.subText) {
      ctx.font = `800 ${Math.round(px * 0.62)}px "Chakra Petch", sans-serif`;
      if (opts.strokeColor) {
        ctx.lineWidth = 6;
        ctx.strokeStyle = opts.strokeColor;
        ctx.strokeText(opts.subText, 0, px * 0.85);
      }
      ctx.fillStyle = opts.accentColor ?? opts.textColor;
      ctx.fillText(opts.subText, 0, px * 0.85);
    }
    ctx.restore();
  };

  // u=0.25 is +X (right side), u=0.75 is -X (left side)
  drawSideText(0.25, -Math.PI / 2);
  drawSideText(0.75, Math.PI / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.36,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    depthWrite: false,
  });

  disposables.push(geo, tex, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(s1).add(s2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.renderOrder = 2;
  return mesh;
}

function mergeNonIndexedGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let pIdx = 0; pIdx < nonIndexed.length; pIdx++) {
    const g = nonIndexed[pIdx];
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const idx = (offset + i) * 3;
      positions[idx + 0] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);
      normals[idx + 0] = norm.getX(i);
      normals[idx + 1] = norm.getY(i);
      normals[idx + 2] = norm.getZ(i);
    }
    offset += pos.count;
    if (g !== parts[pIdx]) {
      g.dispose();
    }
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

/**
 * Builds KMC K1 Peanut-style outer and inner chain link BufferGeometries.
 */
export function buildPeanutChainGeometries(
  linkPitch: number,
  disposables: Array<{ dispose: () => void }>
): { outerGeo: THREE.BufferGeometry; innerGeo: THREE.BufferGeometry } {
  const halfSpan = linkPitch * 0.54;
  const lobeR = 0.0044;
  const waistY = 0.0023;

  const makePeanutPlate = (scale: number, depth: number) => {
    const s = new THREE.Shape();
    const hs = halfSpan * scale;
    const lr = lobeR * scale;
    const wy = waistY * scale;
    s.moveTo(0, wy);
    s.quadraticCurveTo(hs * 0.55, lr * 1.05, hs, lr);
    s.absarc(hs, 0, lr, Math.PI * 0.5, -Math.PI * 0.5, true);
    s.quadraticCurveTo(hs * 0.55, -lr * 1.05, 0, -wy);
    s.quadraticCurveTo(-hs * 0.55, -lr * 1.05, -hs, -lr);
    s.absarc(-hs, 0, lr, -Math.PI * 0.5, Math.PI * 0.5, true);
    s.quadraticCurveTo(-hs * 0.55, lr * 1.05, 0, wy);

    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.00025,
      bevelSize: 0.00025,
      bevelSegments: 1,
      curveSegments: 6,
    });
    g.translate(0, 0, -depth * 0.5);
    g.rotateY(Math.PI / 2);
    return g;
  };

  // Outer Link: twin silver peanut side plates + front/rear rivet pins
  const outerPlateBase = makePeanutPlate(1.0, 0.0012);
  const outerPlateL = outerPlateBase.clone();
  outerPlateL.translate(-0.0036, 0, 0);
  const outerPlateR = outerPlateBase.clone();
  outerPlateR.translate(0.0036, 0, 0);
  outerPlateBase.dispose();

  const pinGeoBase = new THREE.CylinderGeometry(0.0018, 0.0018, 0.0094, 8).toNonIndexed();
  pinGeoBase.rotateZ(Math.PI / 2);
  const pinFront = pinGeoBase.clone();
  pinFront.translate(0, 0, -halfSpan);
  const pinRear = pinGeoBase.clone();
  pinRear.translate(0, 0, halfSpan);
  pinGeoBase.dispose();

  const outerGeo = mergeNonIndexedGeometries([outerPlateL, outerPlateR, pinFront, pinRear]);
  outerPlateL.dispose();
  outerPlateR.dispose();
  pinFront.dispose();
  pinRear.dispose();

  // Inner Link: twin gunmetal peanut side plates + twin rollers
  const innerPlateBase = makePeanutPlate(0.92, 0.0011);
  const innerPlateL = innerPlateBase.clone();
  innerPlateL.translate(-0.0021, 0, 0);
  const innerPlateR = innerPlateBase.clone();
  innerPlateR.translate(0.0021, 0, 0);
  innerPlateBase.dispose();

  const rollerBase = new THREE.CylinderGeometry(0.0027, 0.0027, 0.0042, 8).toNonIndexed();
  rollerBase.rotateZ(Math.PI / 2);
  const rollerF = rollerBase.clone();
  rollerF.translate(0, 0, -halfSpan);
  const rollerR = rollerBase.clone();
  rollerR.translate(0, 0, halfSpan);
  rollerBase.dispose();

  const innerGeo = mergeNonIndexedGeometries([innerPlateL, innerPlateR, rollerF, rollerR]);
  innerPlateL.dispose();
  innerPlateR.dispose();
  rollerF.dispose();
  rollerR.dispose();

  disposables.push(outerGeo, innerGeo);
  return { outerGeo, innerGeo };
}

export function buildTrackBike(
  config: BikeConfig,
  textures: ProceduralTextures
): BuiltTrackBike {
  if (config.category === 'mtb') {
    return buildMtbBike(config, textures);
  }
  const disposables: Array<{ dispose: () => void }> = [];
  const cancelCockpitListeners: Array<() => void> = [];
  let disposedFlag = false;
  const isDisposed = () => disposedFlag;

  const gear = getGearOption(config.gearRatioId);
  const frontR = getChainringRadius(gear.chainringTeeth);
  const rearR = getCogRadius(gear.cogTeeth);

  const customFramesList = loadCustomFrames();
  const activeCustom: CustomFrameDesign | null =
    config.frameset === 'custom'
      ? customFramesList.find((f) => f.id === config.customFrameId) ??
        customFramesList[0] ??
        createDefaultCustomFrame()
      : config.customFrameId
      ? customFramesList.find((f) => f.id === config.customFrameId) ?? null
      : null;

  const resolvedFramesetId =
    config.frameset === 'custom'
      ? activeCustom?.baseFramesetId ?? 'tsunami-snm100'
      : config.frameset;

  const manilaGeo = getFixieFrameGeometry(resolvedFramesetId);

  const root = new THREE.Group();
  const trackFit = config.fitment;
  root.position.y = trackFit.groundOffset ?? 0;

  const rearAxleCenterLocal = new THREE.Vector3(
    trackFit.rearWheelX ?? 0,
    BIKE_GEO.axleY + (trackFit.rearWheelY ?? 0),
    BIKE_GEO.rearAxleZ + (trackFit.rearWheelZ ?? 0)
  );

  const standPivotGroup = new THREE.Group();
  standPivotGroup.position.copy(rearAxleCenterLocal);
  standPivotGroup.rotation.x = THREE.MathUtils.degToRad(trackFit.standPitch ?? 0);
  root.add(standPivotGroup);

  const standCounterGroup = new THREE.Group();
  standCounterGroup.position.copy(rearAxleCenterLocal).negate();
  standPivotGroup.add(standCounterGroup);

  const framePivot = new THREE.Group();
  standCounterGroup.add(framePivot);
  const frameColorObj = new THREE.Color(config.frameColor || '#e6391f');
  const frameLum =
    0.2126 * frameColorObj.r + 0.7152 * frameColorObj.g + 0.0722 * frameColorObj.b;
  const decalInk = frameLum > 0.62 ? '#111827' : '#ffffff';
  const decalStroke = frameLum > 0.62 ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.5)';

  // Per-frameset surface finish: 3K weave for Dosnoventa Tokyo, satin alloy for Shukaku, high-gloss clearcoat for Manila/Tsunami/Look 564
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: frameColorObj,
    map: manilaGeo.isCarbonWeave ? textures.carbonMap : null,
    roughness: manilaGeo.isCarbonWeave ? 0.24 : manilaGeo.framesetId === 'shukaku-pursuit' ? 0.28 : 0.16,
    metalness: manilaGeo.isCarbonWeave ? 0.18 : manilaGeo.framesetId === 'shukaku-pursuit' ? 0.62 : 0.34,
    clearcoat: manilaGeo.framesetId === 'shukaku-pursuit' ? 0.48 : 0.94,
    clearcoatRoughness: 0.08,
  });
  const rearContrastMat = new THREE.MeshPhysicalMaterial({
    color: manilaGeo.hasTwoToneStays ? 0x46535b : frameColorObj,
    map: manilaGeo.isCarbonWeave ? textures.carbonMap : null,
    roughness: manilaGeo.hasTwoToneStays ? 0.24 : 0.18,
    metalness: manilaGeo.hasTwoToneStays ? 0.16 : 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
  });
  const forkTipBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0c10,
    map: manilaGeo.isCarbonWeave ? textures.carbonMap : null,
    roughness: 0.22,
    metalness: 0.25,
    clearcoat: 0.85,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor),
    roughness: 0.26,
    metalness: 0.78,
  });
  const darkCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x18191d,
    map: textures.carbonMap,
    roughness: 0.34,
    metalness: 0.2,
  });
  const barTapeMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.05,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe7e5e4,
    roughness: 0.14,
    metalness: 0.96,
  });
  const chainOuterHex = config.chainColor || '#d4d4d8';
  const isDarkChain = chainOuterHex.toLowerCase() === '#1f2328';
  const chainOuterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(chainOuterHex),
    roughness: isDarkChain ? 0.38 : 0.22,
    metalness: isDarkChain ? 0.72 : 0.92,
  });
  const isOliveChain = config.chainStyle === 'olive';
  const chainInnerMat = new THREE.MeshStandardMaterial({
    color: isOliveChain ? 0x4d5d33 : 0x27272a,
    roughness: isOliveChain ? 0.48 : 0.34,
    metalness: isOliveChain ? 0.62 : 0.84,
  });
  disposables.push(
    frameMat,
    rearContrastMat,
    forkTipBlackMat,
    accentMat,
    darkCarbonMat,
    barTapeMat,
    chromeMat,
    chainOuterMat,
    chainInnerMat
  );

  // Exact Track Coordinates resolved per Fixie frameset
  const bb = new THREE.Vector3(0, manilaGeo.bbY, manilaGeo.bbZ);
  const seatCluster = new THREE.Vector3(0, manilaGeo.seatClusterY, manilaGeo.seatClusterZ);
  const seatMastTop = new THREE.Vector3(0, manilaGeo.seatMastTopY, manilaGeo.seatMastTopZ);
  const saddleClamp = new THREE.Vector3(0, manilaGeo.seatClampY, manilaGeo.seatClampZ);
  const headTop = new THREE.Vector3(0, manilaGeo.headTopY, manilaGeo.headTopZ);
  const headBot = new THREE.Vector3(0, manilaGeo.headBotY, manilaGeo.headBotZ);
  const topTubeFront = new THREE.Vector3(0, manilaGeo.topTubeFrontY, manilaGeo.topTubeFrontZ);
  const downTubeFront = new THREE.Vector3(0, manilaGeo.downTubeFrontY, manilaGeo.downTubeFrontZ);
  const rearDropL = new THREE.Vector3(-0.06, manilaGeo.axleY, manilaGeo.rearAxleZ);
  const rearDropR = new THREE.Vector3(0.06, manilaGeo.axleY, manilaGeo.rearAxleZ);
  const bbL = new THREE.Vector3(-0.036, manilaGeo.bbY, manilaGeo.bbZ);
  const bbR = new THREE.Vector3(0.036, manilaGeo.bbY, manilaGeo.bbZ);

  const [tubeScaleX, tubeScaleZ] = manilaGeo.downTubeScale;

  const procFrameGroup = new THREE.Group();
  procFrameGroup.userData = { studioKind: 'part', studioPart: 'frame' };
  framePivot.add(procFrameGroup);

  const fit = config.fitment;
  if (config.frameset === 'custom' && activeCustom) {
    const ct = activeCustom.chassisTransform;
    procFrameGroup.position.set(
      ct.pos[0] + fit.frameX,
      ct.pos[1] + fit.frameY,
      ct.pos[2] + fit.frameZ
    );
    procFrameGroup.scale.set(ct.scale[0], ct.scale[1], ct.scale[2]);
    procFrameGroup.rotation.set(
      THREE.MathUtils.degToRad(ct.rot[0]),
      THREE.MathUtils.degToRad(ct.rot[1]),
      THREE.MathUtils.degToRad(ct.rot[2])
    );
  } else {
    procFrameGroup.position.set(fit.frameX, fit.frameY, fit.frameZ);
  }

  const tubeBuckets: Record<FrameTubeKey, THREE.Object3D[]> = {
    headTube: [],
    downTube: [],
    topTube: [],
    seatTube: [],
    chainStays: [],
    seatStays: [],
    fork: [],
  };

  const addFramePart = (mesh: THREE.Mesh, mat: THREE.Material, tubeKey?: FrameTubeKey) => {
    if (isGlbTsunami) {
      mesh.geometry.dispose();
      return;
    }
    mesh.material = mat;
    disposables.push(mesh.geometry);
    if (tubeKey) {
      tubeBuckets[tubeKey].push(mesh);
    } else {
      procFrameGroup.add(mesh);
    }
  };

  const isGlbTsunami = config.frameset === 'tsunami-snm100';
  // 1. Integrated Tapered/Hourglass Head Tube + Top/Bottom Machined Bearing Rings + Headbadge
  const headMid = headBot.clone().lerp(headTop, 0.5);
  const headLowerR = manilaGeo.hasMonocoqueGusset ? 0.0275 : 0.0255;
  const headMidR = manilaGeo.hasMonocoqueGusset ? 0.0248 : 0.0228;
  const headUpperR = manilaGeo.hasMonocoqueGusset ? 0.0256 : 0.0242;
  addFramePart(
    createTaperedTubeBetween(headBot, headMid, headLowerR, headMidR, 16, 0.96, 1.06),
    frameMat,
    'headTube'
  );
  addFramePart(
    createTaperedTubeBetween(headMid, headTop, headMidR, headUpperR, 16, 0.96, 1.06),
    frameMat,
    'headTube'
  );
  const topCupEnd = headTop.clone().add(new THREE.Vector3(0, 0.008, 0.002));
  const botCupStart = headBot.clone().add(new THREE.Vector3(0, -0.007, -0.002));
  addFramePart(
    createTaperedTubeBetween(headTop, topCupEnd, headUpperR, headUpperR - 0.0022, 16),
    forkTipBlackMat,
    'headTube'
  );
  addFramePart(
    createTaperedTubeBetween(botCupStart, headBot, headLowerR + 0.001, headLowerR, 16),
    frameMat,
    'headTube'
  );
  tubeBuckets.headTube.push(
    createTubeDecalSleeve(
      headBot,
      headTop,
      headLowerR - 0.001,
      headUpperR - 0.0005,
      0.97,
      1.07,
      { headBadge: true, textColor: '#ffffff', spanStart: 0.34, spanEnd: 0.72 },
      disposables
    )
  );

  // Monocoque flush headtube-to-downtube gusset flare (Dosnoventa Tokyo & Look 564)
  if (manilaGeo.hasMonocoqueGusset) {
    const gShape = new THREE.Shape();
    gShape.moveTo(headTop.z + 0.005, headTop.y - 0.008);
    gShape.lineTo(headTop.z + 0.068, headTop.y - 0.022);
    gShape.quadraticCurveTo(headMid.z + 0.024, headMid.y, headBot.z + 0.072, headBot.y - 0.036);
    gShape.lineTo(headBot.z + 0.006, headBot.y + 0.006);
    gShape.closePath();
    const gGeo = new THREE.ExtrudeGeometry(gShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    gGeo.translate(0, 0, -0.012);
    gGeo.rotateY(-Math.PI / 2);
    addFramePart(new THREE.Mesh(gGeo), frameMat, 'headTube');
  }

  // 2. Oversized Aero-Ovalized Downtube
  const [downRBot, downRTop] = manilaGeo.downTubeRadii;
  addFramePart(
    createTaperedTubeBetween(bb, downTubeFront, downRBot, downRTop, 16, tubeScaleX, tubeScaleZ),
    frameMat,
    'downTube'
  );

  // BSA 68mm BB Shell with shiny machined silver bearing cup rims
  const bbShell = createTubeBetween(
    new THREE.Vector3(-0.036, manilaGeo.bbY, manilaGeo.bbZ),
    new THREE.Vector3(0.036, manilaGeo.bbY, manilaGeo.bbZ),
    0.0235,
    18
  );
  addFramePart(bbShell, frameMat, 'seatTube');
  for (const side of [-1, 1]) {
    const bbCup = createTubeBetween(
      new THREE.Vector3(side * 0.035, manilaGeo.bbY, manilaGeo.bbZ),
      new THREE.Vector3(side * 0.041, manilaGeo.bbY, manilaGeo.bbZ),
      0.022,
      16
    );
    addFramePart(bbCup, chromeMat, 'seatTube');
  }

  // 3. Top Tube (Forward-Sloping Pursuit on Manila Animal / Pizz Shukaku; Horizontal Track on Tsunami / Dosnoventa / Look 564)
  const [topRRear, topRFront] = manilaGeo.topTubeRadii;
  const [topScaleX, topScaleZ] = manilaGeo.topTubeScale;
  addFramePart(
    createTaperedTubeBetween(seatCluster, topTubeFront, topRRear, topRFront, 16, topScaleX, topScaleZ),
    frameMat,
    'topTube'
  );

  // 4. Steep Track Seat Tube + Integrated Seatmast / Collar + Optional Wheel-Hugging Aero Cutout
  const [seatRBot, seatRTop] = manilaGeo.seatTubeRadii;
  const [seatScaleX, seatScaleZ] = manilaGeo.seatTubeScale;
  addFramePart(
    createTaperedTubeBetween(bb, seatMastTop, seatRBot, seatRTop, 16, seatScaleX, seatScaleZ),
    frameMat,
    'seatTube'
  );

  if (manilaGeo.hasRearCutout) {
    // Aero track seat-tube trailing fairing hugging the 700c rear tire
    const aeroFinShape = new THREE.Shape();
    aeroFinShape.moveTo(bb.z + 0.012, bb.y + 0.045);
    aeroFinShape.lineTo(bb.z + 0.046, bb.y + 0.088);
    aeroFinShape.quadraticCurveTo(bb.z + 0.056, bb.y + 0.24, seatCluster.z + 0.034, seatCluster.y - 0.14);
    aeroFinShape.lineTo(seatCluster.z - 0.004, seatCluster.y - 0.04);
    aeroFinShape.lineTo(bb.z + 0.004, bb.y + 0.045);
    aeroFinShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(aeroFinShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    finGeo.translate(0, 0, -0.011);
    finGeo.rotateY(-Math.PI / 2);
    addFramePart(new THREE.Mesh(finGeo), frameMat, 'seatTube');
  }

  // Seatmast collar lip & clamp band
  const collarTop = seatMastTop.clone().add(new THREE.Vector3(0, 0.009, 0.002));
  addFramePart(
    createTaperedTubeBetween(seatMastTop, collarTop, seatRTop + 0.0022, seatRTop + 0.0022, 16, seatScaleX, seatScaleZ),
    frameMat,
    'seatTube'
  );
  const collarBand = createTubeBetween(
    seatMastTop.clone().add(new THREE.Vector3(0, -0.005, -0.001)),
    seatMastTop.clone().add(new THREE.Vector3(0, 0.002, 0.001)),
    seatRTop + 0.0018,
    16,
    seatScaleX,
    seatScaleZ
  );
  addFramePart(collarBand, forkTipBlackMat, 'seatTube');

  // 5. Chainstays (Two-Tone for Manila Animal; full frame-matched aero stays for others)
  if (manilaGeo.hasTwoToneStays) {
    const csSplitL = bbL.clone().lerp(rearDropL, manilaGeo.chainStayRedFraction);
    const csSplitR = bbR.clone().lerp(rearDropR, manilaGeo.chainStayRedFraction);
    const csMidRL = THREE.MathUtils.lerp(0.0145, 0.0095, manilaGeo.chainStayRedFraction);
    addFramePart(createTaperedTubeBetween(bbL, csSplitL, 0.0145, csMidRL, 10, 0.88, 1.24), frameMat, 'chainStays');
    addFramePart(createTaperedTubeBetween(bbR, csSplitR, 0.0145, csMidRL, 10, 0.88, 1.24), frameMat, 'chainStays');
    addFramePart(createTaperedTubeBetween(csSplitL, rearDropL, csMidRL, 0.009, 10, 0.88, 1.2), rearContrastMat, 'chainStays');
    addFramePart(createTaperedTubeBetween(csSplitR, rearDropR, csMidRL, 0.009, 10, 0.88, 1.2), rearContrastMat, 'chainStays');
  } else {
    const csScaleZ = manilaGeo.framesetId === 'dosnoventa-tokyo' || manilaGeo.framesetId === 'shukaku-pursuit' ? 1.38 : 1.22;
    addFramePart(createTaperedTubeBetween(bbL, rearDropL, 0.0155, 0.0092, 10, 0.86, csScaleZ), frameMat, 'chainStays');
    addFramePart(createTaperedTubeBetween(bbR, rearDropR, 0.0155, 0.0092, 10, 0.86, csScaleZ), frameMat, 'chainStays');
  }

  // 6. Seatstays + Brake Bridge
  const stayDropOffset = manilaGeo.framesetId === 'shukaku-pursuit' || manilaGeo.framesetId === 'dosnoventa-tokyo' ? 0.036 : 0.024;
  const stayTopL = new THREE.Vector3(-0.019, manilaGeo.seatClusterY - stayDropOffset, manilaGeo.seatClusterZ - 0.002);
  const stayTopR = new THREE.Vector3(0.019, manilaGeo.seatClusterY - stayDropOffset, manilaGeo.seatClusterZ - 0.002);
  if (manilaGeo.hasTwoToneStays) {
    const ssSplitL = stayTopL.clone().lerp(rearDropL, manilaGeo.seatStayRedFraction);
    const ssSplitR = stayTopR.clone().lerp(rearDropR, manilaGeo.seatStayRedFraction);
    const ssMidR = THREE.MathUtils.lerp(0.0108, 0.0078, manilaGeo.seatStayRedFraction);
    addFramePart(createTaperedTubeBetween(stayTopL, ssSplitL, 0.0108, ssMidR, 10), frameMat, 'seatStays');
    addFramePart(createTaperedTubeBetween(stayTopR, ssSplitR, 0.0108, ssMidR, 10), frameMat, 'seatStays');
    addFramePart(createTaperedTubeBetween(ssSplitL, rearDropL, ssMidR, 0.0078, 10), rearContrastMat, 'seatStays');
    addFramePart(createTaperedTubeBetween(ssSplitR, rearDropR, ssMidR, 0.0078, 10), rearContrastMat, 'seatStays');
  } else {
    const ssScaleZ = manilaGeo.framesetId === 'dosnoventa-tokyo' ? 1.32 : 1.08;
    addFramePart(createTaperedTubeBetween(stayTopL, rearDropL, 0.0112, 0.0078, 10, 0.88, ssScaleZ), frameMat, 'seatStays');
    addFramePart(createTaperedTubeBetween(stayTopR, rearDropR, 0.0112, 0.0078, 10, 0.88, ssScaleZ), frameMat, 'seatStays');
  }

  const bridgeL = stayTopL.clone().lerp(rearDropL, 0.28);
  const bridgeR = stayTopR.clone().lerp(rearDropR, 0.28);
  addFramePart(createTubeBetween(bridgeL, bridgeR, 0.0075, 10), frameMat, 'seatStays');

  // 7. Authentic Per-Frameset Decals, Stripes & Mondrian Color-Blocking
  const addDecal = (
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    r1: number,
    r2: number,
    sx: number,
    sz: number,
    opts: Parameters<typeof createTubeDecalSleeve>[6],
    tubeKey?: FrameTubeKey
  ) => {
    const sleeve = createTubeDecalSleeve(p1, p2, r1, r2, sx, sz, opts, disposables);
    if (tubeKey) tubeBuckets[tubeKey].push(sleeve);
    else procFrameGroup.add(sleeve);
  };

  if (manilaGeo.framesetId === 'manila-animal-pursuit') {
    addDecal(
      bb,
      downTubeFront,
      downRBot,
      downRTop,
      tubeScaleX,
      tubeScaleZ,
      { diagonalStripes: true, textColor: decalInk, spanStart: 0.08, spanEnd: 0.94, stripeTiltCosPx: 36 },
      'downTube'
    );
    addDecal(
      seatCluster,
      topTubeFront,
      topRRear,
      topRFront,
      topScaleX,
      topScaleZ,
      { text: 'MANILA ANIMAL', italic: true, fontScale: 0.62, textColor: decalInk, strokeColor: decalStroke, spanStart: 0.44, spanEnd: 0.9 },
      'topTube'
    );
    addDecal(
      bb,
      seatCluster,
      seatRBot,
      seatRTop,
      seatScaleX,
      seatScaleZ,
      { text: 'THE', subText: 'PROJECT', italic: false, fontScale: 0.64, textColor: decalInk, spanStart: 0.64, spanEnd: 0.91 },
      'seatTube'
    );
  } else if (manilaGeo.framesetId === 'shukaku-pursuit') {
    addDecal(
      bb,
      downTubeFront,
      downRBot,
      downRTop,
      tubeScaleX,
      tubeScaleZ,
      { shukakuGraphics: true, text: 'SHUKAKU', italic: true, fontScale: 0.94, textColor: '#0f172a', strokeColor: '#ffffff', spanStart: 0.14, spanEnd: 0.9 },
      'downTube'
    );
    addDecal(
      seatCluster,
      topTubeFront,
      topRRear,
      topRFront,
      topScaleX,
      topScaleZ,
      { text: 'PIZZ', subText: 'LO-PRO', italic: true, fontScale: 0.72, textColor: '#0f172a', accentColor: '#dc2626', strokeColor: '#f8fafc', spanStart: 0.35, spanEnd: 0.85 },
      'topTube'
    );
    addDecal(
      bb,
      seatCluster,
      seatRBot,
      seatRTop,
      seatScaleX,
      seatScaleZ,
      { text: 'PIZZ', italic: false, fontScale: 0.68, textColor: '#dc2626', strokeColor: '#09090b', spanStart: 0.48, spanEnd: 0.84 },
      'seatTube'
    );
  } else if (manilaGeo.framesetId === 'tsunami-snm100') {
    addDecal(
      bb,
      downTubeFront,
      downRBot,
      downRTop,
      tubeScaleX,
      tubeScaleZ,
      { snm100Bands: true, text: 'TSUNAMI', italic: true, fontScale: 0.92, textColor: '#ffffff', strokeColor: 'rgba(0,0,0,0.6)', spanStart: 0.14, spanEnd: 0.9 },
      'downTube'
    );
    addDecal(
      seatCluster,
      topTubeFront,
      topRRear,
      topRFront,
      topScaleX,
      topScaleZ,
      { text: 'SNM100', subText: '6061-T6', italic: false, fontScale: 0.66, textColor: decalInk, accentColor: '#38bdf8', strokeColor: decalStroke, spanStart: 0.42, spanEnd: 0.88 },
      'topTube'
    );
    addDecal(
      bb,
      seatCluster,
      seatRBot,
      seatRTop,
      seatScaleX,
      seatScaleZ,
      { teamBands: true, text: 'WEAPON', accentColor: '#f8fafc', italic: true, fontScale: 0.54, textColor: decalInk, spanStart: 0.56, spanEnd: 0.88 },
      'seatTube'
    );
  } else if (manilaGeo.framesetId === 'dosnoventa-tokyo') {
    addDecal(
      bb,
      downTubeFront,
      downRBot,
      downRTop,
      tubeScaleX,
      tubeScaleZ,
      { dosnoventaTokyo: true, text: 'DOSNOVENTA', italic: false, fontScale: 0.82, textColor: '#f8fafc', strokeColor: '#09090b', spanStart: 0.14, spanEnd: 0.9 },
      'downTube'
    );
    addDecal(
      seatCluster,
      topTubeFront,
      topRRear,
      topRFront,
      topScaleX,
      topScaleZ,
      { text: 'TOKYO', subText: 'CARBON', italic: false, fontScale: 0.72, textColor: '#f8fafc', accentColor: '#ef4444', strokeColor: '#09090b', spanStart: 0.36, spanEnd: 0.88 },
      'topTube'
    );
    addDecal(
      bb,
      seatCluster,
      seatRBot,
      seatRTop,
      seatScaleX,
      seatScaleZ,
      { text: 'DSNV', italic: false, fontScale: 0.62, textColor: '#f8fafc', spanStart: 0.56, spanEnd: 0.86 },
      'seatTube'
    );
  } else {
    // look-564-mondrian
    addDecal(
      bb,
      downTubeFront,
      downRBot,
      downRTop,
      tubeScaleX,
      tubeScaleZ,
      { mondrianLivery: true, text: 'LOOK', italic: false, fontScale: 1.04, textColor: '#09090b', spanStart: 0.08, spanEnd: 0.92 },
      'downTube'
    );
    addDecal(
      seatCluster,
      topTubeFront,
      topRRear,
      topRFront,
      topScaleX,
      topScaleZ,
      { mondrianLivery: true, text: '564', italic: true, fontScale: 0.84, textColor: '#09090b', spanStart: 0.18, spanEnd: 0.9 },
      'topTube'
    );
    addDecal(
      bb,
      seatCluster,
      seatRBot,
      seatRTop,
      seatScaleX,
      seatScaleZ,
      { mondrianLivery: true, text: 'LOOK', italic: false, fontScale: 0.68, textColor: '#09090b', spanStart: 0.34, spanEnd: 0.86 },
      'seatTube'
    );
  }

  // 8. Sculpted Triangular-Cutout Rear Track Dropouts + Stainless Silver Inner Slot Plates
  const dropoutGeo = buildTrackDropoutPlate(disposables);
  const dropL = new THREE.Mesh(dropoutGeo, chromeMat);
  dropL.position.copy(rearDropL);
  const dropR = new THREE.Mesh(dropoutGeo, chromeMat);
  dropR.position.copy(rearDropR);

  const webGeoL = buildTrackDropoutGussetWeb(-1, disposables);
  const webMeshL = new THREE.Mesh(webGeoL, rearContrastMat);
  webMeshL.position.copy(rearDropL);
  webMeshL.castShadow = true;

  const webGeoR = buildTrackDropoutGussetWeb(1, disposables);
  const webMeshR = new THREE.Mesh(webGeoR, rearContrastMat);
  webMeshR.position.copy(rearDropR);
  webMeshR.castShadow = true;

  tubeBuckets.chainStays.push(dropL, dropR, webMeshL, webMeshR);

  // 9. Dynamic Carbon Seatpost (Bladed Aero for Dosnoventa/Shukaku/Look; Round 27.2mm for Manila/Tsunami) + Movable Saddle Group
  const spScaleZ = manilaGeo.hasRearCutout || manilaGeo.framesetId === 'look-564-mondrian' ? 1.52 : 1.0;
  const seatpostGeo = new THREE.CylinderGeometry(0.0136, 0.0136, 1, 12);
  disposables.push(seatpostGeo);
  const seatpostMesh = new THREE.Mesh(seatpostGeo, darkCarbonMat);
  seatpostMesh.castShadow = true;
  seatpostMesh.receiveShadow = true;
  seatpostMesh.userData = { studioKind: 'part', studioPart: 'seatpost' };
  framePivot.add(seatpostMesh);

  const seatpostBaseDefaultPos = seatMastTop.clone();
  const seatpostBaseGroup = new THREE.Group();
  seatpostBaseGroup.userData = { studioKind: 'part', studioPart: 'seatpostBase' };
  seatpostBaseGroup.position.set(
    seatpostBaseDefaultPos.x + fit.seatpostBaseX,
    seatpostBaseDefaultPos.y + fit.seatpostBaseY,
    seatpostBaseDefaultPos.z + fit.seatpostBaseZ
  );
  const seatpostBaseCollarGeo = new THREE.CylinderGeometry(0.0155, 0.0155, 0.016, 14);
  disposables.push(seatpostBaseCollarGeo);
  const seatpostBaseCollarMesh = new THREE.Mesh(seatpostBaseCollarGeo, darkCarbonMat);
  seatpostBaseCollarMesh.castShadow = true;
  seatpostBaseCollarMesh.userData = { studioKind: 'part', studioPart: 'seatpostBase' };
  seatpostBaseGroup.add(seatpostBaseCollarMesh);
  framePivot.add(seatpostBaseGroup);

  const saddleGroup = new THREE.Group();
  saddleGroup.userData = { studioKind: 'part', studioPart: 'saddle' };
  const saddleBasePos = saddleClamp.clone();
  saddleGroup.position.set(
    saddleBasePos.x + fit.saddleX,
    saddleBasePos.y + fit.saddleY,
    saddleBasePos.z + fit.saddleZ
  );
  framePivot.add(saddleGroup);

  const clampHeadGeo = new THREE.CylinderGeometry(0.017, 0.0135, 0.018, 10);
  clampHeadGeo.scale(0.86, 1, 1.45);
  disposables.push(clampHeadGeo);
  const clampHeadMesh = new THREE.Mesh(clampHeadGeo, darkCarbonMat);
  clampHeadMesh.position.set(0, 0.002, 0.0);
  clampHeadMesh.userData = { studioKind: 'part', studioPart: 'saddle' };
  saddleGroup.add(clampHeadMesh);

  const saddleShape = new THREE.Shape();
  saddleShape.moveTo(0, -0.14);
  saddleShape.quadraticCurveTo(0.022, -0.05, 0.062, 0.09);
  saddleShape.quadraticCurveTo(0, 0.125, -0.062, 0.09);
  saddleShape.quadraticCurveTo(-0.022, -0.05, 0, -0.14);
  const saddleGeo = new THREE.ExtrudeGeometry(saddleShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  saddleGeo.rotateX(Math.PI / 2);
  disposables.push(saddleGeo);
  const saddleMesh = new THREE.Mesh(saddleGeo, darkCarbonMat);
  saddleMesh.position.set(0, 0.024, -0.01);
  saddleMesh.castShadow = true;
  saddleMesh.userData = { studioKind: 'part', studioPart: 'saddle' };
  saddleGroup.add(saddleMesh);

  // Blinking Red Rear Tail Light (moves cleanly with saddle/seatpost)
  let tailLightMat: THREE.MeshStandardMaterial | null = null;
  let tlMesh: THREE.Mesh | null = null;
  if (config.rearTailLight) {
    tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xff1e1e,
      emissive: 0xff1e1e,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const tlGeo = new THREE.CapsuleGeometry(0.011, 0.02, 4, 8);
    disposables.push(tailLightMat, tlGeo);
    tlMesh = new THREE.Mesh(tlGeo, tailLightMat);
    tlMesh.position.set(0, -0.045, 0.012);
    tlMesh.userData = { studioKind: 'part', studioPart: 'saddle' };
    saddleGroup.add(tlMesh);
  }

  // Deletion tracking hoisted above async/cached GLB & cockpit attach callbacks
  let activeDeletedParts: string[] = [];
  let deletedSet = new Set<string>();
  let applyDevDeletedPartsFn: ((deletedParts: string[]) => void) | null = null;

  // 10. Straight-Blade / Aero Carbon Track Fork with Per-Frameset Crown & Fork Graphics + Moveable Steering Pivot
  const forkPivotBasePos = headTop.clone();
  const baseSteererAxis = new THREE.Vector3().subVectors(headTop, headBot).normalize();
  const steererAxis = baseSteererAxis.clone();
  const forkPivotX = fit.forkPivotX ?? 0;
  const forkPivotY = fit.forkPivotY ?? 0;
  const forkPivotZ = fit.forkPivotZ ?? 0;

  const frontForkPivot = new THREE.Group();
  frontForkPivot.name = 'FixieForkSteeringPivot';
  frontForkPivot.userData = { studioKind: 'forkPivot' };
  frontForkPivot.position.set(
    forkPivotBasePos.x + forkPivotX,
    forkPivotBasePos.y + forkPivotY,
    forkPivotBasePos.z + forkPivotZ
  );
  _pivotRotEuler.set(
    THREE.MathUtils.degToRad(fit.forkPivotRotX ?? 0),
    THREE.MathUtils.degToRad(fit.forkPivotRotY ?? 0),
    THREE.MathUtils.degToRad(fit.forkPivotRotZ ?? 0)
  );
  steererAxis.copy(baseSteererAxis).applyEuler(_pivotRotEuler).normalize();
  framePivot.add(frontForkPivot);

  const forkFitGroup = new THREE.Group();
  forkFitGroup.name = 'FixieForkFitmentGroup';
  forkFitGroup.userData = { studioKind: 'part', studioPart: 'fork' };
  const forkBasePos = new THREE.Vector3(0, 0, 0);
  forkFitGroup.position.set(
    fit.forkX - forkPivotX,
    fit.forkY - forkPivotY,
    fit.forkZ - forkPivotZ
  );
  forkFitGroup.rotation.set(
    THREE.MathUtils.degToRad(fit.forkRotX),
    THREE.MathUtils.degToRad(fit.forkRotY),
    THREE.MathUtils.degToRad(fit.forkRotZ)
  );
  forkFitGroup.scale.set(
    Math.max(0.05, fit.forkScaleX),
    Math.max(0.05, fit.forkScaleY),
    Math.max(0.05, fit.forkScaleZ)
  );
  frontForkPivot.add(forkFitGroup);

  const customFixieForkPart =
    config.fixieFork?.startsWith('custom:')
      ? getDevCustomPartById(config.fixieFork, 'fork', 'fixie')
      : null;
  const hideStockFixieFork = Boolean(
    customFixieForkPart && customFixieForkPart.replaceStockSlot !== false
  );

  const procForkBlades = new THREE.Group();
  procForkBlades.visible = !hideStockFixieFork;
  forkFitGroup.add(procForkBlades);

  const toForkLocal = (v: THREE.Vector3) => v.clone().sub(headTop);
  let steererExtensionMesh: THREE.Mesh | null = null;

  if (!isGlbTsunami && !hideStockFixieFork) {
  const fDropL = toForkLocal(new THREE.Vector3(-0.054, manilaGeo.axleY, manilaGeo.frontAxleZ));
  const fDropR = toForkLocal(new THREE.Vector3(0.054, manilaGeo.axleY, manilaGeo.frontAxleZ));
  const fCrownL = toForkLocal(new THREE.Vector3(-0.034, manilaGeo.crownY - 0.008, manilaGeo.crownZ));
  const fCrownR = toForkLocal(new THREE.Vector3(0.034, manilaGeo.crownY - 0.008, manilaGeo.crownZ));
  const fCrownCenter = toForkLocal(new THREE.Vector3(0, manilaGeo.crownY, manilaGeo.crownZ));

  const crownCurve = new THREE.CatmullRomCurve3([
    fCrownL,
    new THREE.Vector3(-0.017, fCrownCenter.y + 0.009, fCrownCenter.z),
    fCrownCenter,
    new THREE.Vector3(0.017, fCrownCenter.y + 0.009, fCrownCenter.z),
    fCrownR,
  ]);
  const crownGeo = new THREE.TubeGeometry(crownCurve, 14, 0.0165, 10, false);
  crownGeo.scale(1, 1, 1.38);
  disposables.push(crownGeo);
  const crownMesh = new THREE.Mesh(crownGeo, frameMat);
  crownMesh.castShadow = true;
  procForkBlades.add(crownMesh);

  const [fScaleX, fScaleZ] = manilaGeo.forkBladeScale;
  const tipFrac = manilaGeo.forkTipBlackFraction;
  const fTipSplitL = fDropL.clone().lerp(fCrownL, tipFrac);
  const fTipSplitR = fDropR.clone().lerp(fCrownR, tipFrac);
  const rBladeBot = 0.01;
  const rBladeTop = manilaGeo.hasMonocoqueGusset ? 0.0205 : 0.0185;
  const rBladeMid = THREE.MathUtils.lerp(rBladeBot, rBladeTop, tipFrac);

  if (tipFrac > 0.01) {
    const tipBladeL = createTaperedTubeBetween(fDropL, fTipSplitL, rBladeBot, rBladeMid, 12, fScaleX, fScaleZ);
    const tipBladeR = createTaperedTubeBetween(fDropR, fTipSplitR, rBladeBot, rBladeMid, 12, fScaleX, fScaleZ);
    tipBladeL.material = forkTipBlackMat;
    tipBladeR.material = forkTipBlackMat;
    disposables.push(tipBladeL.geometry, tipBladeR.geometry);
    procForkBlades.add(tipBladeL, tipBladeR);
  }

  const upperBladeL = createTaperedTubeBetween(fTipSplitL, fCrownL, rBladeMid, rBladeTop, 12, fScaleX, fScaleZ);
  const upperBladeR = createTaperedTubeBetween(fTipSplitR, fCrownR, rBladeMid, rBladeTop, 12, fScaleX, fScaleZ);
  upperBladeL.material = frameMat;
  upperBladeR.material = frameMat;
  disposables.push(upperBladeL.geometry, upperBladeR.geometry);
  procForkBlades.add(upperBladeL, upperBladeR);

  const forkSleeveOpts =
    manilaGeo.framesetId === 'manila-animal-pursuit'
      ? { forkLadderStripes: true, textColor: '#ffffff', spanStart: 0.02, spanEnd: 0.72 }
      : manilaGeo.framesetId === 'look-564-mondrian'
      ? { mondrianLivery: true, text: 'LOOK', fontScale: 0.64, textColor: '#ffffff', strokeColor: '#09090b', spanStart: 0.14, spanEnd: 0.86 }
      : manilaGeo.framesetId === 'dosnoventa-tokyo'
      ? { dosnoventaTokyo: true, text: 'DSNV', fontScale: 0.56, textColor: '#f8fafc', spanStart: 0.25, spanEnd: 0.82 }
      : manilaGeo.framesetId === 'shukaku-pursuit'
      ? { shukakuGraphics: true, text: 'PIZZ', italic: true, fontScale: 0.58, textColor: '#ffffff', strokeColor: '#09090b', spanStart: 0.2, spanEnd: 0.82 }
      : { snm100Bands: true, text: 'SNM', fontScale: 0.56, textColor: '#ffffff', spanStart: 0.22, spanEnd: 0.84 };

  procForkBlades.add(
    createTubeDecalSleeve(fTipSplitL, fCrownL, rBladeMid, rBladeTop, fScaleX, fScaleZ, forkSleeveOpts, disposables),
    createTubeDecalSleeve(fTipSplitR, fCrownR, rBladeMid, rBladeTop, fScaleX, fScaleZ, forkSleeveOpts, disposables)
  );

  // Machined Front Fork Dropout Axle Caps & Steerer Spacer
  const fTipGeo = new THREE.CylinderGeometry(0.0115, 0.0115, 0.008, 12);
  fTipGeo.rotateZ(Math.PI / 2);
  const steererExtension = createTubeBetween(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.024, 0.005),
    0.0145,
    10
  );
  steererExtension.material = darkCarbonMat;
  steererExtension.userData = { studioKind: 'part', studioPart: 'fork' };
  steererExtension.position.set(-forkPivotX, -forkPivotY, -forkPivotZ);
  steererExtensionMesh = steererExtension;
  disposables.push(fTipGeo, steererExtension.geometry);

  const fTipL = new THREE.Mesh(fTipGeo, chromeMat);
  fTipL.position.copy(fDropL);
  const fTipR = new THREE.Mesh(fTipGeo, chromeMat);
  fTipR.position.copy(fDropR);
  procForkBlades.add(fTipL, fTipR);
  frontForkPivot.add(steererExtension);
  }

  // Assemble centroid-centered tube pivot groups so custom geometry & 3D Studio gizmos scale/rotate cleanly around each tube center
  const studioTubes: Partial<Record<FrameTubeKey, StudioTubeHandle>> = {};
  const mountTubePivotGroup = (
    key: FrameTubeKey,
    parentGroup: THREE.Group,
    items: THREE.Object3D[]
  ) => {
    if (items.length === 0) return;
    const box = new THREE.Box3();
    for (const obj of items) {
      obj.traverse((n) => {
        if (n instanceof THREE.Mesh && n.geometry) {
          if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
          if (n.geometry.boundingBox) {
            box.union(n.geometry.boundingBox.clone().translate(n.position));
          }
        }
      });
    }
    const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    const pivotGroup = new THREE.Group();
    pivotGroup.userData = { studioKind: 'tube', tubeKey: key };
    for (const obj of items) {
      obj.position.sub(center);
      obj.traverse((n) => {
        if (n instanceof THREE.Mesh) {
          n.userData = { ...n.userData, studioKind: 'tube', tubeKey: key };
        }
      });
      pivotGroup.add(obj);
    }
    const tx = config.frameset === 'custom' && activeCustom ? activeCustom.tubes[key] : null;
    if (tx) {
      pivotGroup.position.set(center.x + tx.pos[0], center.y + tx.pos[1], center.z + tx.pos[2]);
      pivotGroup.rotation.set(
        THREE.MathUtils.degToRad(tx.rot[0]),
        THREE.MathUtils.degToRad(tx.rot[1]),
        THREE.MathUtils.degToRad(tx.rot[2])
      );
      pivotGroup.scale.set(tx.scale[0], tx.scale[1], tx.scale[2]);
    } else {
      pivotGroup.position.copy(center);
    }
    parentGroup.add(pivotGroup);
    studioTubes[key] = { group: pivotGroup, center: center.clone() };
  };

  for (const key of ['headTube', 'downTube', 'topTube', 'seatTube', 'chainStays', 'seatStays'] as FrameTubeKey[]) {
    mountTubePivotGroup(key, procFrameGroup, tubeBuckets[key]);
  }
  const forkChildren = [...procForkBlades.children];
  for (const fc of forkChildren) procForkBlades.remove(fc);
  mountTubePivotGroup('fork', procForkBlades, forkChildren);

  // Stem_1 3D OBJ Stem seated cleanly above the track headtube (wrapped in movable stemGroup for fitment/gizmo)
  const stemStart = new THREE.Vector3(0, 0.02, 0.005);
  const barCenterWorldY = manilaGeo.headTopY + 0.008;
  const stemEnd = toForkLocal(
    new THREE.Vector3(0, barCenterWorldY, manilaGeo.headTopZ - 0.115)
  );
  const stemBasePos = stemStart.clone().lerp(stemEnd, 0.5);
  const stemGroup = new THREE.Group();
  stemGroup.name = 'FixieStemFitmentGroup';
  stemGroup.userData = { studioKind: 'part', studioPart: 'stem' };
  stemGroup.position.set(
    stemBasePos.x - forkPivotX + fit.stemX,
    stemBasePos.y - forkPivotY + fit.stemY,
    stemBasePos.z - forkPivotZ + fit.stemZ
  );
  stemGroup.rotation.set(
    THREE.MathUtils.degToRad(fit.stemRotX),
    THREE.MathUtils.degToRad(fit.stemRotY),
    THREE.MathUtils.degToRad(fit.stemRotZ)
  );
  stemGroup.scale.set(
    Math.max(0.05, fit.stemScaleX),
    Math.max(0.05, fit.stemScaleY),
    Math.max(0.05, fit.stemScaleZ)
  );
  frontForkPivot.add(stemGroup);

  const tagStemPart = (obj: THREE.Object3D) => {
    obj.userData = { ...obj.userData, studioKind: 'part', studioPart: 'stem' };
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { ...child.userData, studioKind: 'part', studioPart: 'stem' };
      }
    });
  };

  const customFixieStemPart =
    config.stem.startsWith('custom:')
      ? getDevCustomPartById(config.stem, 'stem', 'fixie')
      : null;
  const hideStockFixieStem = Boolean(
    customFixieStemPart && customFixieStemPart.replaceStockSlot !== false
  );
  const stockStemModelId = config.stem.startsWith('custom:') ? 'stem-1' : config.stem;

  const stemColorHex = config.stemColor || '#1f2328';
  if (!hideStockFixieStem) {
    const mountedStem = createMountedStemModel(
      stockStemModelId,
      stemStart,
      stemEnd,
      stemColorHex,
      disposables
    );
    if (mountedStem) {
      mountedStem.position.sub(stemBasePos);
      tagStemPart(mountedStem);
      stemGroup.add(mountedStem);
    } else {
      const stemFallbackMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(stemColorHex),
        roughness: 0.36,
        metalness: 0.54,
      });
      const stemFallback = createTaperedTubeBetween(stemStart, stemEnd, 0.014, 0.013, 10, 1.0, 1.0);
      stemFallback.material = stemFallbackMat;
      stemFallback.position.sub(stemBasePos);
      tagStemPart(stemFallback);
      disposables.push(stemFallbackMat, stemFallback.geometry);
      stemGroup.add(stemFallback);

      const cancelStem = onCockpitModelReady(stockStemModelId, () => {
        if (isDisposed()) return;
        const readyStem = createMountedStemModel(
          stockStemModelId,
          stemStart,
          stemEnd,
          stemColorHex,
          disposables
        );
        if (readyStem) {
          stemFallback.removeFromParent();
          readyStem.position.sub(stemBasePos);
          tagStemPart(readyStem);
          tagSlotSubMeshes(readyStem, 'stem');
          stemGroup.add(readyStem);
          applyDevDeletedPartsFn?.(activeDeletedParts);
        }
      });
      cancelCockpitListeners.push(cancelStem);
    }
  }

  const stemLen = 0.115;
  const barCenter = stemEnd.clone();

  const handlebarBasePos = barCenter.clone();
  const handlebarGroup = new THREE.Group();
  handlebarGroup.name = 'FixieHandlebarFitmentGroup';
  handlebarGroup.userData = { studioKind: 'part', studioPart: 'handlebar' };
  handlebarGroup.position.set(
    handlebarBasePos.x - forkPivotX + fit.stemX + fit.handlebarX,
    handlebarBasePos.y - forkPivotY + fit.stemY + fit.handlebarY,
    handlebarBasePos.z - forkPivotZ + fit.stemZ + fit.handlebarZ
  );
  handlebarGroup.rotation.set(
    THREE.MathUtils.degToRad(fit.handlebarRotX),
    THREE.MathUtils.degToRad(fit.handlebarRotY),
    THREE.MathUtils.degToRad(fit.handlebarRotZ)
  );
  frontForkPivot.add(handlebarGroup);

  const tagFixieBarPart = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData?.studioKind) {
        child.userData = { ...child.userData, studioKind: 'part', studioPart: 'handlebar' };
      }
    });
  };

  let gripOffsetZ = -stemLen - 0.1;
  let gripOffsetY = 0;
  let gripX = 0.2;
  let studioBarGroup: THREE.Group | undefined;
  let studioBaseBarPivot: THREE.Group | undefined;
  let studioBarPrimitives: Map<string, THREE.Mesh> | undefined;

  const customFixieBarPart =
    config.handlebar.startsWith('custom:')
      ? getDevCustomPartById(config.handlebar, 'handlebar', 'fixie')
      : null;
  const hideStockFixieBar = Boolean(
    customFixieBarPart && customFixieBarPart.replaceStockSlot !== false
  );

  if (config.handlebar === 'custom') {
    const customBars = loadCustomHandlebars();
    const activeBar: CustomHandlebarDesign =
      customBars.find((b) => b.id === config.customHandlebarId) ??
      customBars[0] ??
      createDefaultCustomHandlebar();
    const builtBar = buildCustomHandlebarAssembly({
      design: activeBar,
      barCenter: new THREE.Vector3(0, 0, 0),
      textures,
      materials: {
        frameMat,
        carbonMat: darkCarbonMat,
        chromeMat,
        accentMat,
        barTapeMat,
      },
      disposables,
      handlebarColor: config.handlebarColor,
      isDisposed,
      registerCleanup: (fn) => cancelCockpitListeners.push(fn),
    });
    tagFixieBarPart(builtBar.barGroup);
    handlebarGroup.add(builtBar.barGroup);
    studioBarGroup = builtBar.barGroup;
    studioBaseBarPivot = builtBar.baseBarPivot;
    studioBarPrimitives = builtBar.primitivesMap;
    gripX = builtBar.gripX;
    gripOffsetY = builtBar.gripOffsetY;
    gripOffsetZ = -stemLen + builtBar.gripOffsetZ;
  } else if (!hideStockFixieBar) {
    const hbSpec = HANDLEBARS.find((h) => h.id === config.handlebar) ?? HANDLEBARS[0];
    const hbId = hbSpec.id as Exclude<HandlebarId, 'custom' | `custom:${string}`>;
    const barColorHex = config.handlebarColor || '#1f2328';

    gripOffsetZ = -stemLen + hbSpec.gripOffsetZ;
    gripOffsetY = hbSpec.gripOffsetY;
    gripX = hbSpec.gripX;

    const barHolder = new THREE.Group();
    handlebarGroup.add(barHolder);

    const mountedBar = createMountedHandlebarModel(hbId, barColorHex, disposables);
    if (mountedBar) {
      tagFixieBarPart(mountedBar);
      barHolder.add(mountedBar);
    } else {
      const barFallbackMat =
        hbSpec.format === 'obj'
          ? new THREE.MeshStandardMaterial({
              color: new THREE.Color(barColorHex),
              roughness: 0.34,
              metalness: 0.56,
            })
          : darkCarbonMat;
      if (barFallbackMat !== darkCarbonMat) disposables.push(barFallbackMat);
      const fallbackCross = createTubeBetween(
        new THREE.Vector3(-hbSpec.gripX, 0, 0),
        new THREE.Vector3(hbSpec.gripX, 0, 0),
        0.0125,
        10
      );
      fallbackCross.material = barFallbackMat;
      tagFixieBarPart(fallbackCross);
      disposables.push(fallbackCross.geometry);
      barHolder.add(fallbackCross);

      const cancelBar = onCockpitModelReady(hbId, () => {
        if (isDisposed()) return;
        const readyBar = createMountedHandlebarModel(hbId, barColorHex, disposables);
        if (readyBar) {
          fallbackCross.removeFromParent();
          tagFixieBarPart(readyBar);
          tagSlotSubMeshes(readyBar, 'handlebar');
          barHolder.add(readyBar);
          applyDevDeletedPartsFn?.(activeDeletedParts);
        }
      });
      cancelCockpitListeners.push(cancelBar);
    }
  }

  const activeCustomWs = resolveActiveCustomWheelset(config);
  const fixieCustomWs =
    activeCustomWs && activeCustomWs.chassis === 'fixie' ? activeCustomWs : null;

  // Front & Rear Wheels (outer fitment group decoupled from inner rolling spin group so static rotations/scale persist cleanly)
  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.name = 'FixieFrontWheelFitmentGroup';
  frontWheelGroup.userData = { studioKind: 'part', studioPart: 'frontWheel' };
  const frontWheelSpinGroup = createWheel(
    true,
    config,
    gear.cogTeeth,
    textures,
    disposables,
    isDisposed,
    false,
    Boolean(fixieCustomWs?.frontWheelPart)
  );
  frontWheelSpinGroup.userData = { studioKind: 'part', studioPart: 'frontWheel' };
  if (fixieCustomWs?.frontWheelPart) {
    const cancelFrontWs = mountCustomWheelsetSidePart(
      fixieCustomWs.frontWheelPart,
      frontWheelSpinGroup,
      disposables,
      'front'
    );
    cancelCockpitListeners.push(cancelFrontWs);
  }
  frontWheelGroup.add(frontWheelSpinGroup);
  const frontWheelBasePos = toForkLocal(
    new THREE.Vector3(0, BIKE_GEO.axleY, BIKE_GEO.frontAxleZ)
  );
  frontWheelGroup.position.set(
    frontWheelBasePos.x - forkPivotX + fit.frontWheelX,
    frontWheelBasePos.y - forkPivotY + fit.frontWheelY,
    frontWheelBasePos.z - forkPivotZ + fit.frontWheelZ
  );
  frontForkPivot.add(frontWheelGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.name = 'FixieRearWheelFitmentGroup';
  rearWheelGroup.userData = { studioKind: 'part', studioPart: 'rearWheel' };
  const rearWheelSpinGroup = createWheel(
    false,
    config,
    gear.cogTeeth,
    textures,
    disposables,
    isDisposed,
    true,
    Boolean(fixieCustomWs?.rearWheelPart)
  );
  rearWheelSpinGroup.userData = { studioKind: 'part', studioPart: 'rearWheel' };
  if (fixieCustomWs?.rearWheelPart) {
    const cancelRearWs = mountCustomWheelsetSidePart(
      fixieCustomWs.rearWheelPart,
      rearWheelSpinGroup,
      disposables,
      'rear'
    );
    cancelCockpitListeners.push(cancelRearWs);
  }

  // Separate rear cog + lockring group (always excluded from custom wheelset models so it can be moved manually)
  const cogGroup = new THREE.Group();
  cogGroup.name = 'FixieCogGroup';
  cogGroup.userData = { studioKind: 'part', studioPart: 'cog' };
  const cogBasePos = new THREE.Vector3(BIKE_GEO.chainLineX, 0, 0);
  {
    const cogR = getCogRadius(gear.cogTeeth);
    const cogGeo = buildMachinedSprocketGeometry({
      teeth: gear.cogTeeth,
      pitchRadius: cogR,
      thickness: 0.0034,
      toothHeight: 0.0054,
      innerRadius: 0.0155,
      cutouts:
        gear.cogTeeth >= 15
          ? {
              count: 5,
              innerRadius: 0.019,
              outerRadius: cogR - 0.0042,
              arcFill: 0.48,
            }
          : undefined,
      bevel: true,
    });
    const cogMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      roughness: 0.2,
      metalness: 0.92,
    });
    const lockGeo = new THREE.CylinderGeometry(0.0175, 0.0175, 0.007, 16);
    lockGeo.rotateZ(Math.PI / 2);
    const lockMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.accentColor),
      roughness: 0.26,
      metalness: 0.86,
    });
    disposables.push(cogGeo, cogMat, lockGeo, lockMat);
    const cogMesh = new THREE.Mesh(cogGeo, cogMat);
    cogMesh.userData = { studioKind: 'part', studioPart: 'cog' };
    const lockMesh = new THREE.Mesh(lockGeo, lockMat);
    lockMesh.position.x = 0.0055;
    lockMesh.userData = { studioKind: 'part', studioPart: 'cog' };
    cogGroup.add(cogMesh, lockMesh);
  }
  const cogTx = fixieCustomWs?.cogTransform;
  cogGroup.position.set(
    cogBasePos.x + (cogTx?.pos[0] ?? 0),
    cogBasePos.y + (cogTx?.pos[1] ?? 0),
    cogBasePos.z + (cogTx?.pos[2] ?? 0)
  );
  if (cogTx) {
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
  cogGroup.visible = fixieCustomWs ? fixieCustomWs.showCog !== false : true;
  rearWheelSpinGroup.add(cogGroup);

  rearWheelGroup.add(rearWheelSpinGroup);
  const rearWheelBasePos = new THREE.Vector3(0, BIKE_GEO.axleY, BIKE_GEO.rearAxleZ);
  rearWheelGroup.position.set(
    rearWheelBasePos.x + fit.rearWheelX,
    rearWheelBasePos.y + fit.rearWheelY,
    rearWheelBasePos.z + fit.rearWheelZ
  );
  framePivot.add(rearWheelGroup);

  // Mount user-added 3D primitives (cubes, cylinders, spheres, etc.) onto Frame or Wheels
  const studioPrimitives = new Map<string, THREE.Mesh>();
  if (activeCustom && activeCustom.primitives.length > 0) {
    mountCustomPrimitives(
      activeCustom.primitives,
      {
        frame: procFrameGroup,
        frontWheel: frontWheelSpinGroup,
        rearWheel: rearWheelSpinGroup,
      },
      {
        frameMat,
        carbonMat: darkCarbonMat,
        chromeMat,
        accentMat,
      },
      disposables,
      studioPrimitives
    );
  }

  // Crankset & Pedals (outer fitment group decoupled from inner pedaling spin group so static rotations/scale persist cleanly)
  const { crankGroup: crankSpinGroup, leftPedalGroup, rightPedalGroup } = createCrankset(
    config,
    gear.chainringTeeth,
    textures,
    disposables
  );
  const crankGroup = new THREE.Group();
  crankGroup.name = 'FixieCrankFitmentGroup';
  crankGroup.userData = { studioKind: 'part', studioPart: 'crankset' };
  const crankBasePos = bb.clone();
  crankGroup.position.set(
    crankBasePos.x + fit.crankX,
    crankBasePos.y + fit.crankY,
    crankBasePos.z + fit.crankZ
  );
  crankSpinGroup.userData = { studioKind: 'part', studioPart: 'crankset' };
  crankGroup.add(crankSpinGroup);
  framePivot.add(crankGroup);

  const leftPedalFitGroup = new THREE.Group();
  leftPedalFitGroup.name = 'FixieLeftPedalFitGroup';
  leftPedalFitGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
  for (const ch of [...leftPedalGroup.children]) {
    leftPedalFitGroup.add(ch);
  }
  leftPedalGroup.userData = { studioKind: 'part', studioPart: 'leftPedal' };
  leftPedalGroup.add(leftPedalFitGroup);

  const rightPedalFitGroup = new THREE.Group();
  rightPedalFitGroup.name = 'FixieRightPedalFitGroup';
  rightPedalFitGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
  for (const ch of [...rightPedalGroup.children]) {
    rightPedalFitGroup.add(ch);
  }
  rightPedalGroup.userData = { studioKind: 'part', studioPart: 'rightPedal' };
  rightPedalGroup.add(rightPedalFitGroup);

  const pedalsFitGroup = new THREE.Group();
  pedalsFitGroup.name = 'FixiePedalsFitGroup';
  pedalsFitGroup.userData = { studioKind: 'part', studioPart: 'pedals' };
  crankSpinGroup.add(pedalsFitGroup);
  for (const ch of crankSpinGroup.children) {
    if (
      ch !== leftPedalGroup &&
      ch !== rightPedalGroup &&
      ch !== pedalsFitGroup &&
      !ch.userData?.studioPart
    ) {
      ch.userData = { ...ch.userData, studioKind: 'part', studioPart: 'crankset' };
    }
  }
  const leftPedalBasePos = new THREE.Vector3();
  const rightPedalBasePos = new THREE.Vector3();
  const pedalsBasePos = new THREE.Vector3();

  const activeCrankOffset = { x: fit.crankX, y: fit.crankY, z: fit.crankZ };
  const activeRearWheelOffset = { x: fit.rearWheelX, y: fit.rearWheelY, z: fit.rearWheelZ };

  // Working KMC K1 Peanut-Link Roller Chain with Constant Physical Pitch (links add/remove with distance, never stretch)
  let chainLoop = buildChainLoopGeometry(
    BIKE_GEO.bbZ + activeCrankOffset.z,
    BIKE_GEO.bbY + activeCrankOffset.y,
    frontR,
    BIKE_GEO.rearAxleZ + activeRearWheelOffset.z,
    BIKE_GEO.axleY + activeRearWheelOffset.y,
    rearR
  );
  let activeLayout = computeFixedPitchChainLayout(
    chainLoop.totalLength,
    FIXED_CHAIN_LINK_PITCH,
    12,
    MAX_CHAIN_LINK_PAIRS
  );

  const { outerGeo, innerGeo } = buildPeanutChainGeometries(FIXED_CHAIN_LINK_PITCH, disposables);
  const chainInstancedMesh = new THREE.InstancedMesh(outerGeo, chainOuterMat, MAX_CHAIN_LINK_PAIRS);
  chainInstancedMesh.frustumCulled = false;
  chainInstancedMesh.castShadow = true;
  chainInstancedMesh.count = activeLayout.halfPairs;
  chainInstancedMesh.userData = { studioKind: 'part', studioPart: 'chain' };
  const innerChainInstancedMesh = new THREE.InstancedMesh(innerGeo, chainInnerMat, MAX_CHAIN_LINK_PAIRS);
  innerChainInstancedMesh.frustumCulled = false;
  innerChainInstancedMesh.castShadow = true;
  innerChainInstancedMesh.count = activeLayout.halfPairs;
  innerChainInstancedMesh.userData = { studioKind: 'part', studioPart: 'chain' };
  framePivot.add(chainInstancedMesh, innerChainInstancedMesh);

  const leftPedalLocalPos = new THREE.Vector3();
  const rightPedalLocalPos = new THREE.Vector3();
  const leftGripLocalPos = new THREE.Vector3();
  const rightGripLocalPos = new THREE.Vector3();
  const saddleTopLocalPos = new THREE.Vector3(
    saddleBasePos.x + fit.saddleX,
    saddleBasePos.y + fit.saddleY + 0.036,
    saddleBasePos.z + fit.saddleZ - 0.01
  );

  const activeDevBike = getActiveDevBikeForConfig(config);
  let activeExtraPartTransforms: Partial<Record<DevImportedPartSlot, DevTransform3D>> =
    activeDevBike && activeDevBike.chassis === 'fixie'
      ? resolveDevBikeSlotTransforms(activeDevBike, config)
      : {};

  // Tag all stock sub-meshes deterministically so Studio can inspect/delete individual pieces
  tagSlotSubMeshes(procFrameGroup, 'frame');
  tagSlotSubMeshes(forkFitGroup, 'fork');
  tagSlotSubMeshes(stemGroup, 'stem');
  tagSlotSubMeshes(handlebarGroup, 'handlebar');
  tagSlotSubMeshes(frontWheelSpinGroup, 'frontWheel');
  tagSlotSubMeshes(rearWheelSpinGroup, 'rearWheel');
  tagSlotSubMeshes(leftPedalFitGroup, 'leftPedal');
  tagSlotSubMeshes(rightPedalFitGroup, 'rightPedal');
  tagSlotSubMeshes(crankSpinGroup, 'crankset');
  tagSlotSubMeshes(saddleGroup, 'saddle');
  tagSlotSubMeshes(seatpostMesh, 'seatpost');
  tagSlotSubMeshes(seatpostBaseGroup, 'seatpost');

  let activeFit: FitmentConfig = { ...fit };
  let mountedTsunami: ReturnType<typeof createTsunamiGlbAssembly> | null = null;
  const currentSaddleTopOffset = new THREE.Vector3(0, 0.036, -0.01);
  const _frameSeatAnchor = new THREE.Vector3();
  const _postTopPos = new THREE.Vector3();

  const syncSaddleAndSeatpost = (
    nextFit: FitmentConfig,
    overrides?: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    const extra = overrides ?? activeExtraPartTransforms;
    const sadTx = extra.saddle;
    const spTx = extra.seatpost;

    saddleGroup.position.set(
      saddleBasePos.x + nextFit.saddleX + (sadTx?.pos[0] ?? 0),
      saddleBasePos.y + nextFit.saddleY + (sadTx?.pos[1] ?? 0),
      saddleBasePos.z + nextFit.saddleZ + (sadTx?.pos[2] ?? 0)
    );

    procFrameGroup.updateMatrix();
    if (mountedTsunami) {
      _frameSeatAnchor
        .copy(mountedTsunami.thomsonCollarLocalPos)
        .applyMatrix4(procFrameGroup.matrix);
    } else {
      const seatTubeHandle = studioTubes.seatTube;
      if (seatTubeHandle) {
        seatTubeHandle.group.updateMatrix();
        _frameSeatAnchor
          .copy(seatMastTop)
          .sub(seatTubeHandle.center)
          .applyMatrix4(seatTubeHandle.group.matrix)
          .applyMatrix4(procFrameGroup.matrix);
      } else {
        _frameSeatAnchor.copy(seatMastTop).applyMatrix4(procFrameGroup.matrix);
      }
    }
    seatpostBaseDefaultPos.copy(_frameSeatAnchor);
    seatpostBaseGroup.position.set(
      seatpostBaseDefaultPos.x + nextFit.seatpostBaseX + (spTx?.pos[0] ?? 0),
      seatpostBaseDefaultPos.y + nextFit.seatpostBaseY + (spTx?.pos[1] ?? 0),
      seatpostBaseDefaultPos.z + nextFit.seatpostBaseZ + (spTx?.pos[2] ?? 0)
    );

    const hideSeatpost = deletedSet.has('slot:seatpost') || deletedSet.has('slot:seatpostBase');
    const hideSaddle = deletedSet.has('slot:saddle');
    const spMeshKey = seatpostMesh.userData?.studioMeshKey ? String(seatpostMesh.userData.studioMeshKey) : '';
    const spCollarKey = seatpostBaseCollarMesh.userData?.studioMeshKey
      ? String(seatpostBaseCollarMesh.userData.studioMeshKey)
      : '';
    const hideSeatpostShaft = hideSeatpost || Boolean(spMeshKey && deletedSet.has(spMeshKey));
    const hideSeatpostCollar = hideSeatpost || Boolean(spCollarKey && deletedSet.has(spCollarKey));
    seatpostBaseGroup.visible = !hideSeatpost;
    seatpostBaseCollarMesh.visible = !hideSeatpostCollar;

    const spExtraScaleX = spTx ? Math.max(0.05, spTx.scale[0]) : 1;
    const spExtraScaleZ = spTx ? Math.max(0.05, spTx.scale[2]) : 1;
    const hasCustomSeatpostTx = Boolean(
      spTx &&
        (Math.abs(spTx.pos[0]) > 0.001 ||
          Math.abs(spTx.pos[1]) > 0.001 ||
          Math.abs(spTx.pos[2]) > 0.001 ||
          Math.abs(spTx.rot[0]) > 0.1 ||
          Math.abs(spTx.rot[1]) > 0.1 ||
          Math.abs(spTx.rot[2]) > 0.1 ||
          Math.abs(spTx.scale[0] - 1) > 0.01 ||
          Math.abs(spTx.scale[1] - 1) > 0.01 ||
          Math.abs(spTx.scale[2] - 1) > 0.01)
    );
    const hasCustomSaddlePos = Boolean(
      sadTx &&
        (Math.abs(sadTx.pos[0]) > 0.001 ||
          Math.abs(sadTx.pos[1]) > 0.001 ||
          Math.abs(sadTx.pos[2]) > 0.001)
    );

    if (mountedTsunami) {
      mountedTsunami.thomsonGroup.position.set(
        mountedTsunami.thomsonBasePos.x + nextFit.saddleX + (sadTx?.pos[0] ?? 0),
        mountedTsunami.thomsonBasePos.y + nextFit.saddleY + (sadTx?.pos[1] ?? 0),
        mountedTsunami.thomsonBasePos.z + nextFit.saddleZ + (sadTx?.pos[2] ?? 0)
      );
      mountedTsunami.thomsonGroup.visible = !hideSaddle;
      const baseMoved =
        Math.abs(nextFit.seatpostBaseX) > 0.001 ||
        Math.abs(nextFit.seatpostBaseY) > 0.001 ||
        Math.abs(nextFit.seatpostBaseZ) > 0.001 ||
        Math.abs(nextFit.frameX) > 0.001 ||
        Math.abs(nextFit.frameY) > 0.001 ||
        Math.abs(nextFit.frameZ) > 0.001 ||
        Boolean(extra.frame && (Math.abs(extra.frame.pos[0]) > 0.001 || Math.abs(extra.frame.pos[1]) > 0.001 || Math.abs(extra.frame.pos[2]) > 0.001));
      const saddleShifted =
        Math.abs(nextFit.saddleX) > 0.001 ||
        Math.abs(nextFit.saddleZ) > 0.001 ||
        nextFit.saddleY > 0.012;

      if (!baseMoved && !saddleShifted && !hasCustomSeatpostTx && !hasCustomSaddlePos) {
        mountedTsunami.thomsonShaftGroup.visible = !hideSeatpost;
        mountedTsunami.thomsonShaftGroup.position.set(
          mountedTsunami.thomsonBasePos.x,
          mountedTsunami.thomsonBasePos.y + nextFit.saddleY,
          mountedTsunami.thomsonBasePos.z
        );
        seatpostMesh.visible = false;
        seatpostBaseCollarMesh.quaternion.identity();
      } else {
        mountedTsunami.thomsonShaftGroup.visible = false;
        _postTopPos.set(
          saddleGroup.position.x,
          saddleGroup.position.y - 0.016,
          saddleGroup.position.z
        );
        _spDir.subVectors(_postTopPos, seatpostBaseGroup.position);
        const len = _spDir.length();
        if (!hideSeatpostShaft && _postTopPos.y >= seatpostBaseGroup.position.y - 0.005 && len > 0.008) {
          seatpostMesh.visible = true;
          seatpostMesh.position
            .copy(seatpostBaseGroup.position)
            .add(_postTopPos)
            .multiplyScalar(0.5);
          seatpostMesh.scale.set(0.95 * spExtraScaleX, len, 0.95 * spExtraScaleZ);
          seatpostMesh.quaternion.setFromUnitVectors(_upAxis, _spDir.normalize());
          seatpostBaseCollarMesh.quaternion.copy(seatpostMesh.quaternion);
        } else {
          seatpostMesh.visible = false;
          seatpostBaseCollarMesh.quaternion.identity();
        }
      }
    } else {
      _spDir.subVectors(saddleGroup.position, seatpostBaseGroup.position);
      const len = _spDir.length();
      if (!hideSeatpostShaft && saddleGroup.position.y >= seatpostBaseGroup.position.y - 0.005 && len > 0.008) {
        seatpostMesh.visible = true;
        seatpostMesh.position
          .copy(seatpostBaseGroup.position)
          .add(saddleGroup.position)
          .multiplyScalar(0.5);
        seatpostMesh.scale.set(0.84 * spExtraScaleX, len, spScaleZ * spExtraScaleZ);
        seatpostMesh.quaternion.setFromUnitVectors(_upAxis, _spDir.normalize());
        seatpostBaseCollarMesh.quaternion.copy(seatpostMesh.quaternion);
      } else {
        seatpostMesh.visible = false;
        seatpostBaseCollarMesh.quaternion.identity();
      }
    }

    saddleTopLocalPos.set(
      saddleGroup.position.x + currentSaddleTopOffset.x,
      saddleGroup.position.y + currentSaddleTopOffset.y,
      saddleGroup.position.z + currentSaddleTopOffset.z
    );
  };

  syncSaddleAndSeatpost(activeFit);

  // Mount the authentic 3D Tsunami SNM100 GLB frameset (5 factory colorways) when selected
  let cancelTsunamiListener: (() => void) | null = null;
  if (config.frameset === 'tsunami-snm100') {
    const colorwaySpec =
      TSUNAMI_COLORWAYS.find((c) => c.id === config.tsunamiColorway) ?? TSUNAMI_COLORWAYS[0];
    const matchesOfficialHex = TSUNAMI_COLORWAYS.some(
      (c) => c.hex.toLowerCase() === (config.frameColor || '').toLowerCase()
    );
    const useCustomTint = Boolean(config.frameColor) && !matchesOfficialHex;
    const targetColorway = useCustomTint ? 'white' : colorwaySpec.id;
    const customTint = useCustomTint ? config.frameColor : null;

    const attachTsunamiGlb = () => {
      if (isDisposed()) return;
      const gltf = getCachedTsunamiSnm100Glb();
      if (!gltf) return;
      const mounted = createTsunamiGlbAssembly(
        gltf,
        targetColorway,
        headTop,
        disposables,
        customTint
      );
      if (!mounted) return;
      mountedTsunami = mounted;

      for (const key of [
        'headTube',
        'downTube',
        'topTube',
        'seatTube',
        'chainStays',
        'seatStays',
        'fork',
      ] as FrameTubeKey[]) {
        const handle = studioTubes[key];
        if (handle) handle.group.visible = false;
      }

      tagSlotSubMeshes(mounted.frameGroup, 'frame');
      tagSlotSubMeshes(mounted.forkGroup, 'fork');
      tagSlotSubMeshes(mounted.thomsonGroup, 'saddle');
      tagSlotSubMeshes(mounted.thomsonShaftGroup, 'seatpost');

      procFrameGroup.add(mounted.frameGroup);
      if (hideStockFixieFork) {
        mounted.forkGroup.userData = { ...mounted.forkGroup.userData, devHiddenByReplace: true };
        mounted.forkGroup.visible = false;
      }
      forkFitGroup.add(mounted.forkGroup);
      framePivot.add(mounted.thomsonGroup, mounted.thomsonShaftGroup);

      const customSaddlePart = config.customPartIds?.saddle
        ? getDevCustomPartById(config.customPartIds.saddle, 'part', 'fixie')
        : null;
      if (customSaddlePart?.replaceStockSlot) {
        mounted.thomsonGroup.userData = { ...mounted.thomsonGroup.userData, devHiddenByReplace: true };
        mounted.thomsonGroup.visible = false;
      }
      const customPostPart = config.customPartIds?.seatpost
        ? getDevCustomPartById(config.customPartIds.seatpost, 'part', 'fixie')
        : null;
      if (customPostPart?.replaceStockSlot) {
        mounted.thomsonShaftGroup.userData = {
          ...mounted.thomsonShaftGroup.userData,
          devHiddenByReplace: true,
        };
        mounted.thomsonShaftGroup.visible = false;
      }

      // Seat the saddle & strobe tail light cleanly onto the GLB Thomson seatpost clamp
      clampHeadMesh.visible = false;
      saddleBasePos.copy(mounted.thomsonSeatClampLocalPos);
      saddleMesh.position.set(0, 0.012, -0.008);
      if (tlMesh) {
        tlMesh.position.set(0, -0.042, 0.015);
      }
      currentSaddleTopOffset.set(0, 0.024, -0.008);
      syncSaddleAndSeatpost(activeFit);
      applyDevDeletedPartsFn?.(activeDeletedParts);
    };

    if (getCachedTsunamiSnm100Glb()) {
      attachTsunamiGlb();
    } else {
      cancelTsunamiListener = onTsunamiGlbReady(attachTsunamiGlb);
    }
  }

  const isInsideImportedBranch = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== framePivot) {
      const k = cur.userData?.studioKind;
      if (k === 'devImported' || k === 'devImportedSub') return true;
      cur = cur.parent;
    }
    return false;
  };

  const applyStockSlotVisibility = (
    group: THREE.Object3D,
    slotKey: string,
    ignoreTsunamiProceduralTubes = false
  ) => {
    const stemDisabled = deletedSet.has(DEV_DISABLE_STEM_KEY);
    const handlebarDisabled = deletedSet.has(DEV_DISABLE_HANDLEBAR_KEY);
    const slotDeleted =
      deletedSet.has(`slot:${slotKey}`) ||
      (slotKey === 'stem' && stemDisabled) ||
      (slotKey === 'handlebar' && handlebarDisabled) ||
      (slotKey === 'seatpost' && deletedSet.has('slot:seatpostBase'));
    group.traverse((obj) => {
      if (obj === group) return;
      if (isInsideImportedBranch(obj)) return;
      if (obj.userData?.devHiddenByReplace) {
        obj.visible = false;
        return;
      }
      if (
        ignoreTsunamiProceduralTubes &&
        obj.userData?.studioKind === 'tube' &&
        studioTubes[obj.userData.tubeKey as FrameTubeKey]?.group === obj
      ) {
        obj.visible = false;
        return;
      }
      if (obj instanceof THREE.Mesh) {
        const partOwner = obj.userData?.studioPart ? String(obj.userData.studioPart) : slotKey;
        const ownerDeleted =
          deletedSet.has(`slot:${partOwner}`) ||
          (partOwner === 'stem' && stemDisabled) ||
          (partOwner === 'handlebar' && handlebarDisabled) ||
          ((partOwner === 'leftPedal' || partOwner === 'rightPedal') &&
            deletedSet.has('slot:pedals')) ||
          ((partOwner === 'seatpost' || partOwner === 'seatpostBase') &&
            (deletedSet.has('slot:seatpost') || deletedSet.has('slot:seatpostBase')));
        const tubeKey = obj.userData?.tubeKey ? String(obj.userData.tubeKey) : '';
        const meshKey = obj.userData?.studioMeshKey ? String(obj.userData.studioMeshKey) : '';
        const tubeDeleted = Boolean(tubeKey && deletedSet.has(`tube:${tubeKey}`));
        const meshDeleted = Boolean(meshKey && deletedSet.has(meshKey));
        const effectiveSlotDeleted = obj.userData?.studioPart ? ownerDeleted : slotDeleted;
        obj.visible = !effectiveSlotDeleted && !tubeDeleted && !meshDeleted;
      }
    });
  };

  const applyDevDeletedParts = (deletedParts: string[]) => {
    activeDeletedParts = [...deletedParts];
    deletedSet = new Set(deletedParts);

    applyStockSlotVisibility(procFrameGroup, 'frame', Boolean(mountedTsunami));
    applyStockSlotVisibility(forkFitGroup, 'fork', Boolean(mountedTsunami));
    if (steererExtensionMesh) {
      const meshKey = steererExtensionMesh.userData?.studioMeshKey
        ? String(steererExtensionMesh.userData.studioMeshKey)
        : '';
      steererExtensionMesh.visible =
        !deletedSet.has('slot:fork') &&
        !deletedSet.has('tube:fork') &&
        !(meshKey && deletedSet.has(meshKey));
    }
    applyStockSlotVisibility(stemGroup, 'stem');
    applyStockSlotVisibility(handlebarGroup, 'handlebar');
    applyStockSlotVisibility(frontWheelSpinGroup, 'frontWheel');
    applyStockSlotVisibility(rearWheelSpinGroup, 'rearWheel');
    applyStockSlotVisibility(crankSpinGroup, 'crankset');
    applyStockSlotVisibility(leftPedalFitGroup, 'leftPedal');
    applyStockSlotVisibility(rightPedalFitGroup, 'rightPedal');
    applyStockSlotVisibility(saddleGroup, 'saddle');
    applyStockSlotVisibility(seatpostBaseGroup, 'seatpost');
    if (mountedTsunami) {
      applyStockSlotVisibility(mountedTsunami.thomsonGroup, 'saddle');
      applyStockSlotVisibility(mountedTsunami.thomsonShaftGroup, 'seatpost');
    }
    syncSaddleAndSeatpost(activeFit);
    if (clampHeadMesh && mountedTsunami) {
      clampHeadMesh.visible = false;
    }
    const hideChain = deletedSet.has('slot:chain');
    chainInstancedMesh.visible = !hideChain;
    innerChainInstancedMesh.visible = !hideChain;

    // Also allow instant hide/restore of imported root parts and disabled catalog cockpit parts inside Studio without rebuilding
    const stemDisabled = deletedSet.has(DEV_DISABLE_STEM_KEY);
    const handlebarDisabled = deletedSet.has(DEV_DISABLE_HANDLEBAR_KEY);
    framePivot.traverse((obj) => {
      const kind = obj.userData?.studioKind;
      const customCat = obj.userData?.customPartCategory;
      const disabledByCockpit =
        (customCat === 'stem' && stemDisabled) ||
        (customCat === 'handlebar' && handlebarDisabled);
      if (kind === 'devImported' && obj.userData?.devPartId) {
        obj.visible = !deletedSet.has(`imported:${String(obj.userData.devPartId)}`) && !disabledByCockpit;
      } else if (kind === 'devImportedSub' && (customCat === 'stem' || customCat === 'handlebar')) {
        obj.visible = !disabledByCockpit;
      }
    });
  };
  applyDevDeletedPartsFn = applyDevDeletedParts;

  const applySlotTransformOverride = (
    obj: THREE.Object3D,
    baseRotDeg: [number, number, number],
    baseScale: [number, number, number],
    tx?: DevTransform3D
  ) => {
    const rx = baseRotDeg[0] + (tx ? tx.rot[0] : 0);
    const ry = baseRotDeg[1] + (tx ? tx.rot[1] : 0);
    const rz = baseRotDeg[2] + (tx ? tx.rot[2] : 0);
    const sx = Math.max(0.05, baseScale[0] * (tx ? Math.max(0.05, tx.scale[0]) : 1));
    const sy = Math.max(0.05, baseScale[1] * (tx ? Math.max(0.05, tx.scale[1]) : 1));
    const sz = Math.max(0.05, baseScale[2] * (tx ? Math.max(0.05, tx.scale[2]) : 1));
    obj.rotation.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz)
    );
    obj.scale.set(sx, sy, sz);
  };

  const applyAllSlotTransformOverrides = (
    nextFit: FitmentConfig,
    overrides: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    applySlotTransformOverride(procFrameGroup, [0, 0, 0], [1, 1, 1], overrides.frame);
    applySlotTransformOverride(
      forkFitGroup,
      [nextFit.forkRotX, nextFit.forkRotY, nextFit.forkRotZ],
      [Math.max(0.05, nextFit.forkScaleX), Math.max(0.05, nextFit.forkScaleY), Math.max(0.05, nextFit.forkScaleZ)],
      overrides.fork
    );
    applySlotTransformOverride(
      stemGroup,
      [nextFit.stemRotX, nextFit.stemRotY, nextFit.stemRotZ],
      [Math.max(0.05, nextFit.stemScaleX), Math.max(0.05, nextFit.stemScaleY), Math.max(0.05, nextFit.stemScaleZ)],
      overrides.stem
    );
    applySlotTransformOverride(
      handlebarGroup,
      [nextFit.handlebarRotX, nextFit.handlebarRotY, nextFit.handlebarRotZ],
      [1, 1, 1],
      overrides.handlebar
    );
    applySlotTransformOverride(frontWheelGroup, [0, 0, 0], [1, 1, 1], overrides.frontWheel);
    applySlotTransformOverride(rearWheelGroup, [0, 0, 0], [1, 1, 1], overrides.rearWheel);
    applySlotTransformOverride(crankGroup, [0, 0, 0], [1, 1, 1], overrides.crankset);
    applySlotTransformOverride(leftPedalFitGroup, [0, 0, 0], [1, 1, 1], overrides.leftPedal);
    applySlotTransformOverride(rightPedalFitGroup, [0, 0, 0], [1, 1, 1], overrides.rightPedal);
    applySlotTransformOverride(pedalsFitGroup, [0, 0, 0], [1, 1, 1], overrides.pedals);
    applySlotTransformOverride(saddleGroup, [0, 0, 0], [1, 1, 1], overrides.saddle);
    applySlotTransformOverride(seatpostBaseGroup, [0, 0, 0], [1, 1, 1], overrides.seatpost);
  };

  const applyFixiePositionsAndOverrides = (
    nextFit: FitmentConfig,
    overrides: Partial<Record<DevImportedPartSlot, DevTransform3D>>
  ) => {
    const nextPx = nextFit.forkPivotX ?? 0;
    const nextPy = nextFit.forkPivotY ?? 0;
    const nextPz = nextFit.forkPivotZ ?? 0;
    frontForkPivot.position.set(
      forkPivotBasePos.x + nextPx,
      forkPivotBasePos.y + nextPy,
      forkPivotBasePos.z + nextPz
    );
    _pivotRotEuler.set(
      THREE.MathUtils.degToRad(nextFit.forkPivotRotX ?? 0),
      THREE.MathUtils.degToRad(nextFit.forkPivotRotY ?? 0),
      THREE.MathUtils.degToRad(nextFit.forkPivotRotZ ?? 0)
    );
    steererAxis.copy(baseSteererAxis).applyEuler(_pivotRotEuler).normalize();
    if (steererExtensionMesh) {
      steererExtensionMesh.position.set(-nextPx, -nextPy, -nextPz);
    }

    const frPos = overrides.frame?.pos;
    if (config.frameset === 'custom' && activeCustom) {
      const ct = activeCustom.chassisTransform;
      procFrameGroup.position.set(
        ct.pos[0] + nextFit.frameX + (frPos?.[0] ?? 0),
        ct.pos[1] + nextFit.frameY + (frPos?.[1] ?? 0),
        ct.pos[2] + nextFit.frameZ + (frPos?.[2] ?? 0)
      );
    } else {
      procFrameGroup.position.set(
        nextFit.frameX + (frPos?.[0] ?? 0),
        nextFit.frameY + (frPos?.[1] ?? 0),
        nextFit.frameZ + (frPos?.[2] ?? 0)
      );
    }
    const fkPos = overrides.fork?.pos;
    forkFitGroup.position.set(
      nextFit.forkX - nextPx + (fkPos?.[0] ?? 0),
      nextFit.forkY - nextPy + (fkPos?.[1] ?? 0),
      nextFit.forkZ - nextPz + (fkPos?.[2] ?? 0)
    );
    const fwPos = overrides.frontWheel?.pos;
    frontWheelGroup.position.set(
      frontWheelBasePos.x - nextPx + nextFit.frontWheelX + (fwPos?.[0] ?? 0),
      frontWheelBasePos.y - nextPy + nextFit.frontWheelY + (fwPos?.[1] ?? 0),
      frontWheelBasePos.z - nextPz + nextFit.frontWheelZ + (fwPos?.[2] ?? 0)
    );
    const rwPos = overrides.rearWheel?.pos;
    rearWheelGroup.position.set(
      rearWheelBasePos.x + nextFit.rearWheelX + (rwPos?.[0] ?? 0),
      rearWheelBasePos.y + nextFit.rearWheelY + (rwPos?.[1] ?? 0),
      rearWheelBasePos.z + nextFit.rearWheelZ + (rwPos?.[2] ?? 0)
    );
    const crPos = overrides.crankset?.pos;
    crankGroup.position.set(
      crankBasePos.x + nextFit.crankX + (crPos?.[0] ?? 0),
      crankBasePos.y + nextFit.crankY + (crPos?.[1] ?? 0),
      crankBasePos.z + nextFit.crankZ + (crPos?.[2] ?? 0)
    );
    const stPos = overrides.stem?.pos;
    stemGroup.position.set(
      stemBasePos.x - nextPx + nextFit.stemX + (stPos?.[0] ?? 0),
      stemBasePos.y - nextPy + nextFit.stemY + (stPos?.[1] ?? 0),
      stemBasePos.z - nextPz + nextFit.stemZ + (stPos?.[2] ?? 0)
    );
    const hbPos = overrides.handlebar?.pos;
    handlebarGroup.position.set(
      handlebarBasePos.x - nextPx + nextFit.stemX + nextFit.handlebarX + (hbPos?.[0] ?? 0),
      handlebarBasePos.y - nextPy + nextFit.stemY + nextFit.handlebarY + (hbPos?.[1] ?? 0),
      handlebarBasePos.z - nextPz + nextFit.stemZ + nextFit.handlebarZ + (hbPos?.[2] ?? 0)
    );
    const lpPos = overrides.leftPedal?.pos;
    leftPedalFitGroup.position.set(lpPos?.[0] ?? 0, lpPos?.[1] ?? 0, lpPos?.[2] ?? 0);
    const rpPos = overrides.rightPedal?.pos;
    rightPedalFitGroup.position.set(rpPos?.[0] ?? 0, rpPos?.[1] ?? 0, rpPos?.[2] ?? 0);
    const pdsPos = overrides.pedals?.pos;
    pedalsFitGroup.position.set(pdsPos?.[0] ?? 0, pdsPos?.[1] ?? 0, pdsPos?.[2] ?? 0);
    applyAllSlotTransformOverrides(nextFit, overrides);
    syncSaddleAndSeatpost(nextFit, overrides);

    activeCrankOffset.x = nextFit.crankX + (crPos?.[0] ?? 0);
    activeCrankOffset.y = nextFit.crankY + (crPos?.[1] ?? 0);
    activeCrankOffset.z = nextFit.crankZ + (crPos?.[2] ?? 0);
    activeRearWheelOffset.x = nextFit.rearWheelX + (rwPos?.[0] ?? 0);
    activeRearWheelOffset.y = nextFit.rearWheelY + (rwPos?.[1] ?? 0);
    activeRearWheelOffset.z = nextFit.rearWheelZ + (rwPos?.[2] ?? 0);

    rearAxleCenterLocal.copy(rearWheelGroup.position);
    standPivotGroup.position.copy(rearAxleCenterLocal);
    standCounterGroup.position.copy(rearAxleCenterLocal).negate();
  };

  if (Object.keys(activeExtraPartTransforms).length > 0) {
    applyFixiePositionsAndOverrides(activeFit, activeExtraPartTransforms);
    chainLoop = buildChainLoopGeometry(
      BIKE_GEO.bbZ + activeCrankOffset.z,
      BIKE_GEO.bbY + activeCrankOffset.y,
      frontR,
      BIKE_GEO.rearAxleZ + activeRearWheelOffset.z,
      BIKE_GEO.axleY + activeRearWheelOffset.y,
      rearR
    );
    activeLayout = computeFixedPitchChainLayout(
      chainLoop.totalLength,
      FIXED_CHAIN_LINK_PITCH,
      12,
      MAX_CHAIN_LINK_PAIRS
    );
  }

  const slotParents: Record<DevImportedPartSlot, THREE.Object3D> = {
    frame: procFrameGroup,
    fork: forkFitGroup,
    handlebar: handlebarGroup,
    stem: stemGroup,
    frontWheel: frontWheelSpinGroup,
    rearWheel: rearWheelSpinGroup,
    crankset: crankSpinGroup,
    leftPedal: leftPedalFitGroup,
    rightPedal: rightPedalFitGroup,
    pedals: pedalsFitGroup,
    saddle: saddleGroup,
    seatpost: seatpostBaseGroup,
    leftBrakeLever: handlebarGroup,
    rightBrakeLever: handlebarGroup,
    shifter: handlebarGroup,
    accessory: framePivot,
  };

  if (activeDevBike && activeDevBike.chassis === 'fixie') {
    const cancelDevParts = mountDevBikeImportedParts(
      activeDevBike,
      slotParents,
      disposables,
      undefined,
      config
    );
    cancelCockpitListeners.push(cancelDevParts);
  }

  const cancelCustomCatalogParts = mountSelectedCustomPartsForConfig(
    config,
    slotParents,
    disposables,
    () => {
      applyDevDeletedPartsFn?.(activeDeletedParts);
    }
  );
  cancelCockpitListeners.push(cancelCustomCatalogParts);

  if (activeDevBike && activeDevBike.chassis === 'fixie') {
    const initDeleted = getDevBikeEffectiveDeletedParts(activeDevBike);
    if (initDeleted.length > 0) {
      applyDevDeletedParts(initDeleted);
    }
  }

  const _gripLocalMat = new THREE.Matrix4();
  const _gripPt = new THREE.Vector3();
  const configuredChainSlack = Math.max(0, Math.min(1, config.chainSlack ?? 0.25));
  let activeChainSlack = configuredChainSlack;
  let lastFrontSpin = 0;
  let lastRearSpin = 0;
  let lastCrankAngle = 0.35;
  let lastSteerAngle = 0;
  let lastElapsedSec = 0;
  const updateDrivetrain = (
    frontWheelSpinAngle: number,
    rearWheelSpinAngle: number,
    crankAngle: number,
    steerAngle: number,
    elapsedSec = 0,
    _activeCogIndex?: number,
    _targetCogIndex?: number,
    skipChainLinksOrMotion: boolean | ChainMotionState = false,
    motionArg?: ChainMotionState
  ) => {
    const motion = typeof skipChainLinksOrMotion === 'object' && skipChainLinksOrMotion !== null ? skipChainLinksOrMotion : motionArg;
    const skipChainLinks = typeof skipChainLinksOrMotion === 'boolean' ? skipChainLinksOrMotion : false;
    const dtFrame = motion?.dt ?? Math.max(0.001, Math.min(0.1, elapsedSec - lastElapsedSec || 0.016));
    const crankDelta = crankAngle - lastCrankAngle;
    const wheelDelta = rearWheelSpinAngle - lastRearSpin;
    const inferredMotion: ChainMotionState = motion ?? {
      isPedaling: Math.abs(crankDelta) > 0.002,
      isStationary: Math.abs(crankDelta) <= 0.002 && Math.abs(wheelDelta) <= 0.003,
      crankDelta,
      dt: dtFrame,
    };
    activeChainSlack = stepChainSlack(
      activeChainSlack,
      configuredChainSlack,
      inferredMotion.dt ?? dtFrame,
      inferredMotion
    );

    lastFrontSpin = frontWheelSpinAngle;
    lastRearSpin = rearWheelSpinAngle;
    lastCrankAngle = crankAngle;
    lastSteerAngle = steerAngle;
    lastElapsedSec = elapsedSec;

    frontForkPivot.quaternion.setFromAxisAngle(steererAxis, steerAngle);
    frontWheelSpinGroup.rotation.x = -frontWheelSpinAngle;
    rearWheelSpinGroup.rotation.x = -rearWheelSpinAngle;

    crankSpinGroup.rotation.x = -crankAngle;
    leftPedalGroup.rotation.x = crankAngle;
    rightPedalGroup.rotation.x = crankAngle;

    if (tailLightMat) {
      const pulse = Math.sin(elapsedSec * 14) > 0 ? 2.6 : 0.45;
      tailLightMat.emissiveIntensity = pulse;
    }

    if (!skipChainLinks) {
      const chainSlack = activeChainSlack;
      const chainTravel = frontR * crankAngle;
      const count = activeLayout.chainLinkCount;
      const step = activeLayout.step;
      const frontChainX = BIKE_GEO.chainLineX + activeCrankOffset.x;
      const rearChainX = BIKE_GEO.chainLineX + activeRearWheelOffset.x;
      const zSpan = Math.max(0.04, Math.abs(chainLoop.rearCenter.z - chainLoop.frontCenter.z));
      let outerIdx = 0;
      let innerIdx = 0;

      for (let i = 0; i < count; i++) {
        const s = i * step + chainTravel;
        sampleChainLoop(chainLoop, s, _chainSample, chainSlack);
        const tRear = THREE.MathUtils.clamp(
          (_chainSample.z - chainLoop.frontCenter.z) / zSpan,
          0,
          1
        );
        const linkX = frontChainX + (rearChainX - frontChainX) * tRear;
        _dummyPos.set(linkX, _chainSample.y, _chainSample.z);
        _dummyEuler.set(-_chainSample.tangentAngle, 0, 0);
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.set(1, 1, 1);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        if (i % 2 === 0 && outerIdx < MAX_CHAIN_LINK_PAIRS) {
          chainInstancedMesh.setMatrixAt(outerIdx++, _dummyMat);
        } else if (innerIdx < MAX_CHAIN_LINK_PAIRS) {
          innerChainInstancedMesh.setMatrixAt(innerIdx++, _dummyMat);
        }
      }
      chainInstancedMesh.count = outerIdx;
      innerChainInstancedMesh.count = innerIdx;
      chainInstancedMesh.instanceMatrix.needsUpdate = true;
      innerChainInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    const cosA = Math.cos(crankAngle);
    const sinA = Math.sin(crankAngle);
    crankGroup.updateMatrix();
    _pedalTmp
      .set(
        BIKE_GEO.pedalStanceX + rightPedalFitGroup.position.x,
        -BIKE_GEO.crankLength * sinA + rightPedalFitGroup.position.y,
        -BIKE_GEO.crankLength * cosA + rightPedalFitGroup.position.z
      )
      .applyMatrix4(crankGroup.matrix);
    rightPedalLocalPos.set(_pedalTmp.x, _pedalTmp.y + 0.025, _pedalTmp.z);
    _pedalTmp
      .set(
        -BIKE_GEO.pedalStanceX + leftPedalFitGroup.position.x,
        BIKE_GEO.crankLength * sinA + leftPedalFitGroup.position.y,
        BIKE_GEO.crankLength * cosA + leftPedalFitGroup.position.z
      )
      .applyMatrix4(crankGroup.matrix);
    leftPedalLocalPos.set(_pedalTmp.x, _pedalTmp.y + 0.025, _pedalTmp.z);

    frontForkPivot.updateMatrix();
    handlebarGroup.updateMatrix();
    _gripLocalMat.multiplyMatrices(frontForkPivot.matrix, handlebarGroup.matrix);
    const localGripZ = gripOffsetZ + stemLen;
    _gripPt.set(gripX, gripOffsetY, localGripZ).applyMatrix4(_gripLocalMat);
    rightGripLocalPos.copy(_gripPt);
    _gripPt.set(-gripX, gripOffsetY, localGripZ).applyMatrix4(_gripLocalMat);
    leftGripLocalPos.copy(_gripPt);
  };

  updateDrivetrain(0, 0, 0.35, 0, 0);

  const builtObj: BuiltTrackBike = {
    root,
    framePivot,
    frontForkPivot,
    frontWheelGroup,
    rearWheelGroup,
    crankGroup,
    leftPedalGroup,
    rightPedalGroup,
    chainInstancedMesh,
    innerChainInstancedMesh,
    chainLoop,
    chainLinkCount: activeLayout.chainLinkCount,
    leftPedalLocalPos,
    rightPedalLocalPos,
    leftGripLocalPos,
    rightGripLocalPos,
    saddleTopLocalPos,
    tailLightMat,
    studioHandles: {
      frameGroup: procFrameGroup,
      frontWheelGroup,
      rearWheelGroup,
      frontWheelSpinGroup,
      rearWheelSpinGroup,
      crankGroup,
      leftPedalGroup: leftPedalFitGroup,
      leftPedalBasePos,
      rightPedalGroup: rightPedalFitGroup,
      rightPedalBasePos,
      pedalsGroup: pedalsFitGroup,
      pedalsBasePos,
      saddleGroup,
      seatpostBaseGroup,
      stemGroup,
      forkPivotGroup: frontForkPivot,
      forkPivotBasePos,
      steererAxisBase: baseSteererAxis,
      steererAxisActive: steererAxis,
      forkGroup: forkFitGroup,
      handlebarGroup,
      frontWheelBasePos,
      rearWheelBasePos,
      crankBasePos,
      saddleBasePos,
      seatpostBaseDefaultPos,
      stemBasePos,
      forkBasePos,
      handlebarBasePos,
      tubes: studioTubes,
      primitives: studioPrimitives,
      barGroup: studioBarGroup,
      baseBarPivot: studioBaseBarPivot,
      barPrimitives: studioBarPrimitives,
      cogGroup,
      cogBasePos,
      standPivotGroup,
      rearAxleCenterLocal,
    },
    applyDevDeletedParts,
    updateFitmentPreview: (
      nextFit: FitmentConfig,
      extraPartTransforms?: Partial<Record<DevImportedPartSlot, DevTransform3D>>
    ) => {
      activeFit = { ...nextFit };
      root.position.y = activeFit.groundOffset ?? 0;
      standPivotGroup.rotation.x = THREE.MathUtils.degToRad(activeFit.standPitch ?? 0);
      if (extraPartTransforms !== undefined) {
        activeExtraPartTransforms = extraPartTransforms;
      }
      applyFixiePositionsAndOverrides(activeFit, activeExtraPartTransforms);

      chainLoop = buildChainLoopGeometry(
        BIKE_GEO.bbZ + activeCrankOffset.z,
        BIKE_GEO.bbY + activeCrankOffset.y,
        frontR,
        BIKE_GEO.rearAxleZ + activeRearWheelOffset.z,
        BIKE_GEO.axleY + activeRearWheelOffset.y,
        rearR
      );
      activeLayout = computeFixedPitchChainLayout(
        chainLoop.totalLength,
        FIXED_CHAIN_LINK_PITCH,
        12,
        MAX_CHAIN_LINK_PAIRS
      );
      builtObj.chainLoop = chainLoop;
      builtObj.chainLinkCount = activeLayout.chainLinkCount;
      updateDrivetrain(
        lastFrontSpin,
        lastRearSpin,
        lastCrankAngle,
        lastSteerAngle,
        lastElapsedSec
      );
    },
    updateDrivetrain,
    dispose: () => {
      disposedFlag = true;
      cancelTsunamiListener?.();
      cancelTsunamiListener = null;
      for (const cancel of cancelCockpitListeners) cancel();
      cancelCockpitListeners.length = 0;
      for (const d of disposables) d.dispose();
    },
  };

  return builtObj;
}
