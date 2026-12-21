import {
  type FramesetId,
  GEAR_RATIOS,
  type GearRatioOption,
  MTB_RIM_WIDTH_METERS,
  MTB_WHEEL_SIZES,
  type MtbFramesetId,
  type MtbWheelSizeId,
} from './types.ts';

export const WHEEL_RADIUS = 0.34; // 700x25c track wheel outer radius in meters
export const SPROCKET_SCALE = 0.0022; // meters per tooth radius
export const FIXED_CHAIN_LINK_PITCH = 0.0185; // constant physical link pitch (never stretched)
export const MAX_CHAIN_LINK_PAIRS = 180;

export function computeFixedPitchChainLayout(
  totalLength: number,
  linkPitch = FIXED_CHAIN_LINK_PITCH,
  minPairs = 14,
  maxPairs = MAX_CHAIN_LINK_PAIRS
): { halfPairs: number; chainLinkCount: number; step: number } {
  const safeLength = Math.max(linkPitch * 4, totalLength);
  const halfPairs = Math.max(
    minPairs,
    Math.min(maxPairs, Math.round(safeLength / (linkPitch * 2)))
  );
  const chainLinkCount = halfPairs * 2;
  const step = safeLength / chainLinkCount;
  return { halfPairs, chainLinkCount, step };
}

export function getMtbWheelSizeOption(sizeId?: MtbWheelSizeId) {
  return MTB_WHEEL_SIZES.find((w) => w.id === sizeId) ?? MTB_WHEEL_SIZES[2]; // default 29er
}

export function getMtbWheelOuterRadius(sizeId?: MtbWheelSizeId): number {
  return getMtbWheelSizeOption(sizeId).outerRadiusMeters;
}

export interface MtbFrameGeometry {
  frontAxleZ: number;
  rearAxleZ: number;
  axleY: number;
  rimOuterRadius: number;
  rimWidthMeters: number;
  bbZ: number;
  bbY: number;
  chainLineX: number;
  pedalStanceX: number;
  crankLength: number;
  seatClusterZ: number;
  seatClusterY: number;
  seatStayJoinZ: number;
  seatStayJoinY: number;
  seatClampZ: number;
  seatClampY: number;
  headTopZ: number;
  headTopY: number;
  headBotZ: number;
  headBotY: number;
  crownZ: number;
  crownY: number;
  topTubeArchY: number;
  hasHeadGussetWeb: boolean;
  hasHydroformedHeadBox: boolean;
  droppedSeatstays: boolean;
}

export type LegacyFixieFramesetId =
  | Exclude<FramesetId, 'custom'>
  | 'manila-animal-pursuit'
  | 'shukaku-pursuit'
  | 'dosnoventa-tokyo'
  | 'look-564-mondrian';

export interface FixieFrameGeometry {
  framesetId: LegacyFixieFramesetId;
  frontAxleZ: number;
  rearAxleZ: number;
  axleY: number;
  wheelRadius: number;
  bbZ: number;
  bbY: number;
  seatClusterZ: number;
  seatClusterY: number;
  seatMastTopZ: number;
  seatMastTopY: number;
  seatClampZ: number;
  seatClampY: number;
  headTopZ: number;
  headTopY: number;
  headBotZ: number;
  headBotY: number;
  topTubeFrontZ: number;
  topTubeFrontY: number;
  downTubeFrontZ: number;
  downTubeFrontY: number;
  crownZ: number;
  crownY: number;
  topTubeRadii: [number, number];
  topTubeScale: [number, number];
  downTubeRadii: [number, number];
  downTubeScale: [number, number];
  seatTubeRadii: [number, number];
  seatTubeScale: [number, number];
  forkBladeScale: [number, number];
  hasSeatMastStub: boolean;
  hasTwoToneStays: boolean;
  hasRearCutout: boolean;
  hasMonocoqueGusset: boolean;
  isCarbonWeave: boolean;
  chainStayRedFraction: number;
  seatStayRedFraction: number;
  forkTipBlackFraction: number;
}

export type ManilaPursuitFrameGeometry = FixieFrameGeometry;

/**
 * Computes exact track frame geometry for stock Fixie framesets while keeping
 * wheels, BB, chainline, cockpit stem mount, and rider IK anchors seamlessly compatible.
 */
export function getFixieFrameGeometry(
  framesetId: LegacyFixieFramesetId = 'tsunami-snm100'
): FixieFrameGeometry {
  const wheelRadius = WHEEL_RADIUS; // 0.34m (700x25c)
  const axleY = wheelRadius;
  const frontAxleZ = -0.575;
  const rearAxleZ = 0.425;
  const bbZ = 0.025;
  const bbY = 0.275; // 65mm track BB drop

  if (framesetId === 'shukaku-pursuit') {
    // Pizz Shukaku: extreme lo-pro forward-sloping pursuit (~ -12.5° top tube), massive bladed downtube
    return {
      framesetId,
      frontAxleZ,
      rearAxleZ,
      axleY,
      wheelRadius,
      bbZ,
      bbY,
      seatClusterZ: 0.174,
      seatClusterY: 0.892,
      seatMastTopZ: 0.180,
      seatMastTopY: 0.916,
      seatClampZ: 0.205,
      seatClampY: 0.960,
      headTopZ: -0.402,
      headTopY: 0.774,
      headBotZ: -0.431,
      headBotY: 0.688,
      topTubeFrontZ: -0.407,
      topTubeFrontY: 0.758,
      downTubeFrontZ: -0.426,
      downTubeFrontY: 0.706,
      crownZ: -0.435,
      crownY: 0.680,
      topTubeRadii: [0.0205, 0.0215],
      topTubeScale: [0.78, 1.36],
      downTubeRadii: [0.0295, 0.0275],
      downTubeScale: [0.76, 1.52],
      seatTubeRadii: [0.0225, 0.0205],
      seatTubeScale: [0.80, 1.44],
      forkBladeScale: [0.54, 1.62],
      hasSeatMastStub: true,
      hasTwoToneStays: false,
      hasRearCutout: true,
      hasMonocoqueGusset: false,
      isCarbonWeave: false,
      chainStayRedFraction: 1,
      seatStayRedFraction: 1,
      forkTipBlackFraction: 0.2,
    };
  }

  if (framesetId === 'tsunami-snm100') {
    // Tsunami SNM100: classic horizontal top-tube 6061-T6 alloy aero track frame
    return {
      framesetId,
      frontAxleZ,
      rearAxleZ,
      axleY,
      wheelRadius,
      bbZ,
      bbY,
      seatClusterZ: 0.165,
      seatClusterY: 0.858,
      seatMastTopZ: 0.167,
      seatMastTopY: 0.866,
      seatClampZ: 0.205,
      seatClampY: 0.962,
      headTopZ: -0.406,
      headTopY: 0.864,
      headBotZ: -0.448,
      headBotY: 0.702,
      topTubeFrontZ: -0.411,
      topTubeFrontY: 0.848,
      downTubeFrontZ: -0.442,
      downTubeFrontY: 0.722,
      crownZ: -0.451,
      crownY: 0.691,
      topTubeRadii: [0.0185, 0.019],
      topTubeScale: [0.95, 1.06],
      downTubeRadii: [0.0245, 0.023],
      downTubeScale: [0.92, 1.18],
      seatTubeRadii: [0.0195, 0.018],
      seatTubeScale: [0.98, 1.04],
      forkBladeScale: [0.60, 1.48],
      hasSeatMastStub: false,
      hasTwoToneStays: false,
      hasRearCutout: false,
      hasMonocoqueGusset: false,
      isCarbonWeave: false,
      chainStayRedFraction: 1,
      seatStayRedFraction: 1,
      forkTipBlackFraction: 0.12,
    };
  }

  if (framesetId === 'dosnoventa-tokyo') {
    // Dosnoventa Tokyo: 3K raw carbon aero monocoque with Kamm-tail downtube & deep rear wheel cutout
    return {
      framesetId,
      frontAxleZ,
      rearAxleZ,
      axleY,
      wheelRadius,
      bbZ,
      bbY,
      seatClusterZ: 0.164,
      seatClusterY: 0.854,
      seatMastTopZ: 0.172,
      seatMastTopY: 0.888,
      seatClampZ: 0.206,
      seatClampY: 0.960,
      headTopZ: -0.405,
      headTopY: 0.858,
      headBotZ: -0.446,
      headBotY: 0.698,
      topTubeFrontZ: -0.410,
      topTubeFrontY: 0.842,
      downTubeFrontZ: -0.440,
      downTubeFrontY: 0.719,
      crownZ: -0.449,
      crownY: 0.688,
      topTubeRadii: [0.0205, 0.022],
      topTubeScale: [1.14, 0.92],
      downTubeRadii: [0.031, 0.029],
      downTubeScale: [0.74, 1.58],
      seatTubeRadii: [0.0235, 0.021],
      seatTubeScale: [0.74, 1.52],
      forkBladeScale: [0.50, 1.72],
      hasSeatMastStub: true,
      hasTwoToneStays: false,
      hasRearCutout: true,
      hasMonocoqueGusset: true,
      isCarbonWeave: true,
      chainStayRedFraction: 1,
      seatStayRedFraction: 1,
      forkTipBlackFraction: 0,
    };
  }

  if (framesetId === 'look-564-mondrian') {
    // Look 564: classic LOOK carbon aero track geometry with Mondrian racing blocks
    return {
      framesetId,
      frontAxleZ,
      rearAxleZ,
      axleY,
      wheelRadius,
      bbZ,
      bbY,
      seatClusterZ: 0.166,
      seatClusterY: 0.856,
      seatMastTopZ: 0.170,
      seatMastTopY: 0.874,
      seatClampZ: 0.207,
      seatClampY: 0.960,
      headTopZ: -0.406,
      headTopY: 0.862,
      headBotZ: -0.446,
      headBotY: 0.700,
      topTubeFrontZ: -0.411,
      topTubeFrontY: 0.847,
      downTubeFrontZ: -0.440,
      downTubeFrontY: 0.720,
      crownZ: -0.449,
      crownY: 0.690,
      topTubeRadii: [0.0195, 0.0205],
      topTubeScale: [0.94, 1.16],
      downTubeRadii: [0.0275, 0.0255],
      downTubeScale: [0.80, 1.42],
      seatTubeRadii: [0.0215, 0.0195],
      seatTubeScale: [0.82, 1.38],
      forkBladeScale: [0.52, 1.66],
      hasSeatMastStub: true,
      hasTwoToneStays: false,
      hasRearCutout: false,
      hasMonocoqueGusset: true,
      isCarbonWeave: false,
      chainStayRedFraction: 1,
      seatStayRedFraction: 1,
      forkTipBlackFraction: 0.14,
    };
  }

  // Default: 'manila-animal-pursuit' (The Project Manila Animal forward-sloping pursuit)
  return {
    framesetId: 'manila-animal-pursuit',
    frontAxleZ,
    rearAxleZ,
    axleY,
    wheelRadius,
    bbZ,
    bbY,
    seatClusterZ: 0.168,
    seatClusterY: 0.872,
    seatMastTopZ: 0.173,
    seatMastTopY: 0.893,
    seatClampZ: 0.21,
    seatClampY: 0.96,
    headTopZ: -0.405,
    headTopY: 0.802,
    headBotZ: -0.436,
    headBotY: 0.694,
    topTubeFrontZ: -0.41,
    topTubeFrontY: 0.784,
    downTubeFrontZ: -0.431,
    downTubeFrontY: 0.713,
    crownZ: -0.439,
    crownY: 0.684,
    topTubeRadii: [0.0195, 0.0205],
    topTubeScale: [0.85, 1.18],
    downTubeRadii: [0.0265, 0.0242],
    downTubeScale: [0.84, 1.32],
    seatTubeRadii: [0.0205, 0.0185],
    seatTubeScale: [0.94, 1.08],
    forkBladeScale: [0.56, 1.58],
    hasSeatMastStub: true,
    hasTwoToneStays: true,
    hasRearCutout: false,
    hasMonocoqueGusset: false,
    isCarbonWeave: false,
    chainStayRedFraction: 0.27,
    seatStayRedFraction: 0.4,
    forkTipBlackFraction: 0.16,
  };
}

export function getManilaPursuitFrameGeometry(): FixieFrameGeometry {
  return getFixieFrameGeometry('manila-animal-pursuit');
}

/**
 * Computes true MTB XC hardtail frame coordinates parameterized by frameset
 * (ELVES Nandor, Mountainpeak Everest, Tanke TK5) and wheel size (26er / 27.5er / 29er).
 */
export function getMtbFrameGeometry(
  framesetId: MtbFramesetId = 'elves-nandor',
  wheelSizeId: MtbWheelSizeId = '29er'
): MtbFrameGeometry {
  const wheel = getMtbWheelSizeOption(wheelSizeId);
  const axleY = wheel.outerRadiusMeters;
  const isNandor = framesetId === 'elves-nandor';
  const isMountainpeak = framesetId === 'mountainpeak-everest';
  const isTanke = framesetId === 'tanke-tk5';

  const rearAxleZ = isNandor ? 0.4799 : 0.455;
  const frontAxleZ = -0.685;
  const bbZ = 0.02;
  const bbY = axleY - 0.045; // 45mm XC bottom-bracket drop

  const headBotY = isNandor
    ? axleY + 0.5086
    : 2 * axleY + 0.03 + (isMountainpeak || isTanke ? 0.022 : 0.02);
  const headBotZ = isNandor ? -0.4152 : isTanke ? -0.516 : -0.512;
  const headTopY = isNandor
    ? axleY + 0.58
    : 2 * axleY + 0.03 + (isMountainpeak ? 0.152 : 0.146);
  const headTopZ = isNandor ? -0.3779 : isTanke ? -0.474 : -0.464;

  const crownY = isNandor ? Math.max(2 * axleY + 0.03, headBotY - 0.02) : 2 * axleY + 0.03;
  const crownZ = isNandor ? headBotZ - 0.015 : -0.52;

  // ELVES Nandor GLB: seat/top-tube junction + coaxial 76.6deg seatpost line; Mountainpeak: 0.224; Tanke TK5: 0.194
  const seatClusterZ = isNandor ? 0.1128 : isMountainpeak ? 0.166 : 0.162;
  const seatClusterY =
    axleY + (isNandor ? 0.245 : isMountainpeak ? 0.224 : 0.194);
  const seatClampZ = isNandor ? 0.1765 : 0.235;
  const seatClampY = axleY + 0.61;

  const seatStayDrop = isMountainpeak ? 0.036 : isTanke ? 0.032 : 0.015;
  const seatStayJoinY = seatClusterY - seatStayDrop;
  const stayJoinT = (seatStayJoinY - bbY) / Math.max(0.05, seatClusterY - bbY);
  const seatStayJoinZ = bbZ + (seatClusterZ - bbZ) * stayJoinT;

  return {
    frontAxleZ,
    rearAxleZ,
    axleY,
    rimOuterRadius: wheel.rimOuterRadius,
    rimWidthMeters: MTB_RIM_WIDTH_METERS,
    bbZ,
    bbY,
    chainLineX: 0.05,
    pedalStanceX: 0.12,
    crankLength: 0.172,
    seatClusterZ,
    seatClusterY,
    seatStayJoinZ,
    seatStayJoinY,
    seatClampZ,
    seatClampY,
    headTopZ,
    headTopY,
    headBotZ,
    headBotY,
    crownZ,
    crownY,
    topTubeArchY: isMountainpeak ? 0.002 : isTanke ? 0.003 : 0.024,
    hasHeadGussetWeb: isTanke,
    hasHydroformedHeadBox: isMountainpeak,
    droppedSeatstays: isMountainpeak || isTanke,
  };
}

export function getGearOption(gearRatioId: string): GearRatioOption {
  return GEAR_RATIOS.find((g) => g.id === gearRatioId) ?? GEAR_RATIOS[1];
}

export function getGearRatio(chainringTeeth: number, cogTeeth: number): number {
  return chainringTeeth / Math.max(1, cogTeeth);
}

export function getChainringRadius(chainringTeeth: number): number {
  return chainringTeeth * SPROCKET_SCALE;
}

export function getCogRadius(cogTeeth: number): number {
  return cogTeeth * SPROCKET_SCALE;
}

/**
 * Fixed-gear transmission: wheel rotation is mechanically locked to crank rotation.
 * Zero freewheel: rear wheel spinning forward ALWAYS turns the cranks by 1 / gearRatio.
 */
export function computeCrankDeltaFromWheel(
  wheelAngleDelta: number,
  chainringTeeth: number,
  cogTeeth: number
): number {
  const ratio = getGearRatio(chainringTeeth, cogTeeth);
  return wheelAngleDelta / ratio;
}

export function computeCadenceRpm(
  speedMps: number,
  chainringTeeth: number,
  cogTeeth: number,
  wheelRadius = WHEEL_RADIUS
): number {
  const wheelRps = speedMps / (2 * Math.PI * wheelRadius);
  const ratio = getGearRatio(chainringTeeth, cogTeeth);
  return Math.max(0, (wheelRps / ratio) * 60);
}

/**
 * Computes a multiplier applied to crank angular velocity and cadence RPM when
 * Developer Studio defines an explicit top-speed sprint cadence target (40..200 RPM).
 * Returns 1.0 when topSpeedCadenceRpm <= 0 (Stock Gear Ratio).
 */
export function computeSprintTopSpeedCadenceScale(params: {
  topSpeedCadenceRpm?: number;
  topSpeedWorldMps: number;
  chainringTeeth: number;
  cogTeeth: number;
  wheelRadius?: number;
}): number {
  const targetRpm = Number(params.topSpeedCadenceRpm ?? 0);
  if (!Number.isFinite(targetRpm) || targetRpm <= 0) {
    return 1;
  }
  const clampedTarget = Math.max(40, Math.min(200, targetRpm));
  const naturalTopRpm = computeCadenceRpm(
    Math.max(1, params.topSpeedWorldMps),
    params.chainringTeeth,
    params.cogTeeth,
    params.wheelRadius ?? WHEEL_RADIUS
  );
  if (!Number.isFinite(naturalTopRpm) || naturalTopRpm <= 1) {
    return 1;
  }
  return Math.max(0.25, Math.min(3.5, clampedTarget / naturalTopRpm));
}

export function computeGearInches(
  chainringTeeth: number,
  cogTeeth: number,
  wheelDiameterInches = 27
): number {
  return getGearRatio(chainringTeeth, cogTeeth) * wheelDiameterInches;
}

export interface ChainLoopGeometry {
  frontCenter: { z: number; y: number };
  rearCenter: { z: number; y: number };
  frontRadius: number;
  rearRadius: number;
  totalLength: number;
  // Precomputed tangent points and segment lengths in 2D (z, y) side plane
  topTangentStart: { z: number; y: number };
  topTangentEnd: { z: number; y: number };
  bottomTangentStart: { z: number; y: number };
  bottomTangentEnd: { z: number; y: number };
  frontStartAngle: number;
  frontArcSpan: number;
  rearStartAngle: number;
  rearArcSpan: number;
  lenTop: number;
  lenRearArc: number;
  lenBottom: number;
  lenFrontArc: number;
}

/**
 * Computes the exact closed external-tangent loop around the front chainring
 * and rear track cog in the bike's (z, y) side-view plane.
 * Bike faces -Z, so front chainring has smaller z (frontCenter.z < rearCenter.z).
 */
export function buildChainLoopGeometry(
  frontZ: number,
  frontY: number,
  frontRadius: number,
  rearZ: number,
  rearY: number,
  rearRadius: number
): ChainLoopGeometry {
  const rawDz = rearZ - frontZ;
  const dy = rearY - frontY;
  const minCenterDist = Math.abs(frontRadius - rearRadius) + 0.05;
  const rawDist = Math.hypot(rawDz, dy);
  const dz =
    rawDist < minCenterDist
      ? (rawDz >= 0 ? 1 : -1) * Math.sqrt(Math.max(0.001, minCenterDist * minCenterDist - dy * dy))
      : rawDz;
  const dist = Math.max(minCenterDist, Math.hypot(dz, dy));
  const clampedDiff = Math.max(-dist + 1e-4, Math.min(dist - 1e-4, frontRadius - rearRadius));

  // Center-line angle from front to rear in (z, y) plane
  const baseAngle = Math.atan2(dy, dz);
  // External tangent offset angle relative to baseAngle
  const phi = Math.acos(clampedDiff / dist);

  // Upper external tangent normal angle and lower external tangent normal angle
  // In (z, y) where +y is up and +z is rearwards:
  // If frontZ < rearZ and frontY ~ rearY, baseAngle ~ 0.
  // Upper normal has angle +phi (points toward +y), lower normal has angle -phi (points toward -y).
  const topNormalAngle = baseAngle + phi;
  const botNormalAngle = baseAngle - phi;

  const topFront = {
    z: frontZ + frontRadius * Math.cos(topNormalAngle),
    y: frontY + frontRadius * Math.sin(topNormalAngle),
  };
  const topRear = {
    z: rearZ + rearRadius * Math.cos(topNormalAngle),
    y: rearY + rearRadius * Math.sin(topNormalAngle),
  };

  const botRear = {
    z: rearZ + rearRadius * Math.cos(botNormalAngle),
    y: rearY + rearRadius * Math.sin(botNormalAngle),
  };
  const botFront = {
    z: frontZ + frontRadius * Math.cos(botNormalAngle),
    y: frontY + rearRadius * 0 + frontRadius * Math.sin(botNormalAngle),
  };

  // Traverse clockwise when viewed from +X (so top run moves front->rear? Wait:
  // When pedaling forward (bike moves -Z), top of chainring moves -Z (rear -> front),
  // bottom of chainring moves +Z (front -> rear)!
  // Let's parameterize s increasing in the direction of forward chain travel:
  // front top -> front arc (wrapping around front -Z nose) -> front bottom -> bottom run (front->rear) -> rear arc -> top run (rear->front)!
  // Wait: let's trace continuously around the loop:
  // Segment 0 (Top Run, rear -> front): topRear -> topFront (moving -Z, forward!)
  // Segment 1 (Front Arc, top -> bottom via -Z side): topNormalAngle -> botNormalAngle passing through PI!
  // Segment 2 (Bottom Run, front -> rear): botFront -> botRear (moving +Z, rearward!)
  // Segment 3 (Rear Arc, bottom -> top via +Z side): botNormalAngle -> topNormalAngle passing through 0!

  const normalizeAngle = (a: number) => {
    let res = a % (Math.PI * 2);
    if (res < 0) res += Math.PI * 2;
    return res;
  };

  // Front arc goes from topNormalAngle COUNTER-CLOCKWISE or CLOCKWISE?
  // topNormalAngle ~ +pi/2 (up), botNormalAngle ~ -pi/2 (down).
  // Front nose is at angle pi (-Z, since cos(pi)=-1, sin(pi)=0).
  // Going from +pi/2 -> +pi -> +3pi/2 (= -pi/2) increases angle!
  const frontStartAngle = topNormalAngle;
  let frontEndAngle = botNormalAngle;
  while (frontEndAngle <= frontStartAngle) {
    frontEndAngle += Math.PI * 2;
  }
  const frontArcSpan = frontEndAngle - frontStartAngle;

  // Rear arc goes from botNormalAngle (-pi/2) -> 0 (+Z rear) -> +pi/2 (topNormalAngle).
  // Angle also increases!
  const rearStartAngle = botNormalAngle;
  let rearEndAngle = topNormalAngle;
  while (rearEndAngle <= rearStartAngle) {
    rearEndAngle += Math.PI * 2;
  }
  const rearArcSpan = rearEndAngle - rearStartAngle;

  const lenTop = Math.hypot(topFront.z - topRear.z, topFront.y - topRear.y);
  const lenFrontArc = frontRadius * frontArcSpan;
  const lenBottom = Math.hypot(botRear.z - botFront.z, botRear.y - botFront.y);
  const lenRearArc = rearRadius * rearArcSpan;
  const totalLength = lenTop + lenFrontArc + lenBottom + lenRearArc;

  return {
    frontCenter: { z: frontZ, y: frontY },
    rearCenter: { z: rearZ, y: rearY },
    frontRadius,
    rearRadius,
    totalLength,
    topTangentStart: topRear,
    topTangentEnd: topFront,
    bottomTangentStart: botFront,
    bottomTangentEnd: botRear,
    frontStartAngle: normalizeAngle(frontStartAngle),
    frontArcSpan,
    rearStartAngle: normalizeAngle(rearStartAngle),
    rearArcSpan,
    lenTop,
    lenRearArc,
    lenBottom,
    lenFrontArc,
  };
}

export interface ChainSample {
  z: number;
  y: number;
  tangentAngle: number; // angle in (z, y) plane: atan2(dy, dz)
}

export interface ChainMotionState {
  isPedaling?: boolean;
  isStationary?: boolean;
  speedMps?: number;
  crankDelta?: number;
  dt?: number;
}

/**
 * Computes target visual chain slack in [0..1].
 * Whenever pedaling or moving under drive/load, the chain tightens to 0;
 * only when stationary and not pedaling does it relax to the bike's configured slack.
 */
export function computeTargetChainSlack(
  configuredSlack: number,
  motion?: ChainMotionState
): number {
  const baseSlack = Math.max(0, Math.min(1, configuredSlack));
  if (!motion) return baseSlack;
  const isMoving =
    motion.isStationary === false || Math.abs(motion.speedMps ?? 0) > 0.2;
  const isPedaling =
    Boolean(motion.isPedaling) || Math.abs(motion.crankDelta ?? 0) > 0.002;
  if (isPedaling || isMoving) {
    return 0;
  }
  return baseSlack;
}

/**
 * Smoothly steps visual chain slack toward target:
 * snaps tight quickly when pedaling/moving (~16/s), relaxes gently when stationary (~7/s).
 */
export function stepChainSlack(
  currentSlack: number,
  configuredSlack: number,
  dtSec: number,
  motion?: ChainMotionState
): number {
  const target = computeTargetChainSlack(configuredSlack, motion);
  const dt = Math.max(0, Math.min(0.1, dtSec));
  if (dt <= 0) return target;
  const rate = target < currentSlack ? 16 : 7;
  const alpha = 1 - Math.exp(-rate * dt);
  const next = currentSlack + (target - currentSlack) * alpha;
  return Math.abs(next - target) < 0.001 ? target : next;
}

/**
 * Samples a point and tangent direction along the closed chain loop at distance `s`.
 * Increasing `s` moves the chain in the forward pedaling direction:
 * top run (rear -> front), around front chainring, bottom run (front -> rear), around rear cog.
 */
export function sampleChainLoop(
  loop: ChainLoopGeometry,
  sInput: number,
  out: ChainSample = { z: 0, y: 0, tangentAngle: 0 },
  slackAmount = 0
): ChainSample {
  const L = loop.totalLength;
  let s = sInput % L;
  if (s < 0) s += L;
  const slack = Math.max(0, Math.min(1, slackAmount));

  // Segment 0: Top run (topTangentStart -> topTangentEnd, rear -> front)
  if (s < loop.lenTop) {
    const t = s / Math.max(1e-6, loop.lenTop);
    const dz = loop.topTangentEnd.z - loop.topTangentStart.z;
    const dy = loop.topTangentEnd.y - loop.topTangentStart.y;
    const sagTop = slack * 0.006; // subtle top-run relax at high track slack
    out.z = loop.topTangentStart.z + dz * t;
    out.y = loop.topTangentStart.y + dy * t - sagTop * Math.sin(Math.PI * t);
    const dySlope = dy - sagTop * Math.PI * Math.cos(Math.PI * t);
    out.tangentAngle = Math.atan2(dySlope, dz);
    return out;
  }
  s -= loop.lenTop;

  // Segment 1: Front chainring arc
  if (s < loop.lenFrontArc) {
    const t = s / Math.max(1e-6, loop.lenFrontArc);
    const angle = loop.frontStartAngle + loop.frontArcSpan * t;
    out.z = loop.frontCenter.z + loop.frontRadius * Math.cos(angle);
    out.y = loop.frontCenter.y + loop.frontRadius * Math.sin(angle);
    // Tangent of increasing angle on circle: (-sin(angle), cos(angle)) -> angle + pi/2
    out.tangentAngle = angle + Math.PI * 0.5;
    return out;
  }
  s -= loop.lenFrontArc;

  // Segment 2: Bottom run (bottomTangentStart -> bottomTangentEnd, front -> rear)
  if (s < loop.lenBottom) {
    const t = s / Math.max(1e-6, loop.lenBottom);
    const dz = loop.bottomTangentEnd.z - loop.bottomTangentStart.z;
    const dy = loop.bottomTangentEnd.y - loop.bottomTangentStart.y;
    const sagBottom = slack * 0.022; // up to 22mm realistic track slack catenary belly
    out.z = loop.bottomTangentStart.z + dz * t;
    out.y = loop.bottomTangentStart.y + dy * t - sagBottom * Math.sin(Math.PI * t);
    const dySlope = dy - sagBottom * Math.PI * Math.cos(Math.PI * t);
    out.tangentAngle = Math.atan2(dySlope, dz);
    return out;
  }
  s -= loop.lenBottom;

  // Segment 3: Rear cog arc
  const t = s / Math.max(1e-6, loop.lenRearArc);
  const angle = loop.rearStartAngle + loop.rearArcSpan * t;
  out.z = loop.rearCenter.z + loop.rearRadius * Math.cos(angle);
  out.y = loop.rearCenter.y + loop.rearRadius * Math.sin(angle);
  out.tangentAngle = angle + Math.PI * 0.5;
  return out;
}

// ---------------------------------------------------------------------------
// MTB Crit 1x9 Drivetrain (32-42T 1x Chainring + 11-32T 9-Speed Cassette + XT)
// ---------------------------------------------------------------------------

export const MTB_CASSETTE_SPROCKETS = [32, 28, 24, 21, 18, 16, 14, 12, 11] as const;
export const MTB_COG_PITCH_X = 0.0042; // 9-speed cog spacing (~4.2mm)

export function clampMtbCogIndex(cogIndex: number): number {
  return Math.max(0, Math.min(MTB_CASSETTE_SPROCKETS.length - 1, Math.round(cogIndex)));
}

export function getMtbCogTeeth(cogIndex: number): number {
  return MTB_CASSETTE_SPROCKETS[clampMtbCogIndex(cogIndex)];
}

/**
 * Lateral X coordinate of a 9-speed cassette sprocket relative to baseChainLineX.
 * Index 0 (32T climbing cog) sits inboard (-X); index 8 (11T sprint cog) sits outboard (+X).
 * Middle index 4 (18T) sits cleanly on baseChainLineX.
 */
export function getMtbCogLateralX(cogIndex: number, baseChainLineX: number): number {
  const clamped = Math.max(0, Math.min(MTB_CASSETTE_SPROCKETS.length - 1, cogIndex));
  return baseChainLineX + (clamped - 4) * MTB_COG_PITCH_X;
}

/**
 * Freehub crank coupling: unlike a fixed-gear bike, MTB cranks spin ONLY while pedaling.
 * When coasting (!isPedaling), cranks hold position and freehub ratchet clicks.
 */
export function computeMtbCrankDelta(
  wheelAngleDelta: number,
  chainringTeeth: number,
  cogTeeth: number,
  isPedaling: boolean
): number {
  if (!isPedaling) return 0;
  return wheelAngleDelta / getGearRatio(chainringTeeth, cogTeeth);
}

export interface MtbShiftState {
  shifterCogIndex: number; // Trigger position (0..8) — changes immediately on shift click
  engagedCogIndex: number; // Physical cassette cog (0..8) — only climbs/falls when drivetrain turns
  shiftCrankProgress: number; // Accumulated crank travel (rad) since shift queued
}

/**
 * Real mechanical rear derailleur shifting:
 * Trigger clicks can queue any target cog even when stationary or coasting,
 * but the chain ONLY climbs or falls to the next cog while the drivetrain is running
 * (cranks turning forward). Each ~0.42 rad of crank travel advances 1 cog step.
 */
export function stepMtbDerailleurShift(params: {
  state: MtbShiftState;
  crankAngleDelta: number;
  isDrivetrainRunning: boolean;
}): { state: MtbShiftState; didClimbOrFall: boolean } {
  const shifterCogIndex = clampMtbCogIndex(params.state.shifterCogIndex);
  let engagedCogIndex = clampMtbCogIndex(params.state.engagedCogIndex);
  let shiftCrankProgress = params.state.shiftCrankProgress;

  if (engagedCogIndex === shifterCogIndex) {
    return {
      state: { shifterCogIndex, engagedCogIndex, shiftCrankProgress: 0 },
      didClimbOrFall: false,
    };
  }

  if (!params.isDrivetrainRunning || params.crankAngleDelta <= 1e-5) {
    // Bike/cranks aren't running: trigger stays queued, chain does NOT climb or fall
    return {
      state: { shifterCogIndex, engagedCogIndex, shiftCrankProgress },
      didClimbOrFall: false,
    };
  }

  const STEP_RAD = 0.64; // ~37 deg of smooth crank travel per cog ramp so multi-shifts cascade cleanly
  shiftCrankProgress += params.crankAngleDelta;
  let didClimbOrFall = false;

  if (shiftCrankProgress >= STEP_RAD && engagedCogIndex !== shifterCogIndex) {
    shiftCrankProgress = Math.min(STEP_RAD * 0.35, shiftCrankProgress - STEP_RAD);
    engagedCogIndex += engagedCogIndex < shifterCogIndex ? 1 : -1;
    didClimbOrFall = true;
  }

  if (engagedCogIndex === shifterCogIndex) {
    shiftCrankProgress = 0;
  }

  return {
    state: { shifterCogIndex, engagedCogIndex, shiftCrankProgress },
    didClimbOrFall,
  };
}

export interface XtDerailleurPose {
  lateralX: number;
  cogRadius: number;
  guidePulley: { z: number; y: number; r: number };
  tensionPulley: { z: number; y: number; r: number };
  cagePivotAngle: number; // rotation.x in bike frame (positive swings cage forward -Z for big cogs)
}

/**
 * Computes Shimano XT Shadow+ rear derailleur guide/tension pulley positions & cage swing
 * for any active cassette cog index (0..8 -> 32T..11T).
 */
export function computeXtDerailleurPose(
  cogIndex: number,
  rearZ: number,
  rearY: number,
  baseChainLineX: number,
  slackAmount = 0
): XtDerailleurPose {
  const clamped = Math.max(0, Math.min(MTB_CASSETTE_SPROCKETS.length - 1, cogIndex));
  const lo = Math.floor(clamped);
  const hi = Math.min(MTB_CASSETTE_SPROCKETS.length - 1, lo + 1);
  const frac = clamped - lo;
  const cogTeeth =
    MTB_CASSETTE_SPROCKETS[lo] * (1 - frac) + MTB_CASSETTE_SPROCKETS[hi] * frac;
  const cogRadius = getCogRadius(cogTeeth);
  const lateralX = getMtbCogLateralX(clamped, baseChainLineX);

  const slack = Math.max(0, Math.min(1, slackAmount));
  const pulleyR = 0.021; // 11T XT pulley radius
  // Upper guide pulley tracks directly beneath & slightly forward of active cog perimeter
  const guideZ = rearZ + 0.008;
  const guideY = rearY - cogRadius - pulleyR - 0.015 - slack * 0.004;

  // Bigger cogs (32T) pull cage forward (-Z); smaller cogs (11T) tuck cage back (+Z)
  // Increasing slack relaxes clutch tension slightly rearward
  const cageSpan = 0.086;
  const normBig = (cogTeeth - 11) / (32 - 11); // 0 on 11T .. 1 on 32T
  const cageAngle = -0.32 + normBig * 0.68 - slack * 0.22;
  const tensionZ = guideZ - Math.sin(cageAngle) * cageSpan;
  const tensionY = guideY - Math.cos(cageAngle) * cageSpan;

  return {
    lateralX,
    cogRadius,
    guidePulley: { z: guideZ, y: guideY, r: pulleyR },
    tensionPulley: { z: tensionZ, y: tensionY, r: pulleyR },
    cagePivotAngle: cageAngle,
  };
}

export interface MtbChainLoopGeometry {
  frontCenter: { z: number; y: number };
  rearCenter: { z: number; y: number };
  guideCenter: { z: number; y: number };
  tensionCenter: { z: number; y: number };
  frontRadius: number;
  rearRadius: number;
  pulleyRadius: number;
  frontX: number;
  rearX: number;
  slackAmount: number;
  totalLength: number;
  // Segments in order of forward pedaling travel:
  // 0: Top run (rearCog top -> frontRing top), X: rearX -> frontX
  // 1: Front chainring CCW arc (frontRing top -> -Z nose -> frontRing bottom), X: frontX
  // 2: Bottom run (frontRing bottom -> tensionPulley bottom), X: frontX -> rearX
  // 3: Tension pulley CCW arc (bottom -> +Z rear -> internal tangent exit), X: rearX
  // 4: S-bridge (tensionPulley exit -> guidePulley entry), X: rearX
  // 5: Guide pulley CW arc (front -Z entry -> top/rear internal exit), X: rearX
  // 6: Guide-to-Cog bridge (guide exit -> rearCog bottom), X: rearX
  // 7: Rear cog CCW arc (rearCog bottom -> +Z rear -> rearCog top), X: rearX
  topStart: { z: number; y: number };
  topEnd: { z: number; y: number };
  frontStartAngle: number;
  frontArcSpan: number;
  botStart: { z: number; y: number };
  botEnd: { z: number; y: number };
  tensionStartAngle: number;
  tensionArcSpan: number;
  bridgeStart: { z: number; y: number };
  bridgeEnd: { z: number; y: number };
  guideStartAngle: number;
  guideArcSpan: number; // negative for CW wrap
  cogEntryStart: { z: number; y: number };
  cogEntryEnd: { z: number; y: number };
  rearStartAngle: number;
  rearArcSpan: number;
  lengths: [number, number, number, number, number, number, number, number];
}

export interface MtbChainSample extends ChainSample {
  x: number;
}

/**
 * Computes an exact, zero-discontinuity 8-segment closed 3D MTB chain path through:
 * Rear Cog -> Front 1x Chainring -> Lower Tension Pulley -> Upper Guide Pulley -> Rear Cog.
 */
export function buildMtbChainLoopGeometry(
  frontZ: number,
  frontY: number,
  frontR: number,
  frontX: number,
  rearZ: number,
  rearY: number,
  cogIndex: number,
  baseChainLineX: number,
  slackAmount = 0
): MtbChainLoopGeometry {
  const slack = Math.max(0, Math.min(1, slackAmount));
  const pose = computeXtDerailleurPose(cogIndex, rearZ, rearY, baseChainLineX, slack);
  const rearR = pose.cogRadius;
  const rearX = pose.lateralX;
  const pr = pose.guidePulley.r;
  const gz = pose.guidePulley.z;
  const gy = pose.guidePulley.y;
  const tz = pose.tensionPulley.z;
  const ty = pose.tensionPulley.y;

  const normA = (a: number) => {
    let r = a % (Math.PI * 2);
    if (r < 0) r += Math.PI * 2;
    return r;
  };
  const ccwSpan = (from: number, to: number) => {
    let end = to;
    while (end <= from) end += Math.PI * 2;
    return end - from;
  };
  const cwSpan = (from: number, to: number) => {
    let end = to;
    while (end >= from) end -= Math.PI * 2;
    return end - from; // negative
  };

  // Helper: external tangent normal angle for CCW arc on circle A -> CCW arc on circle B
  const externalTopAngle = (z1: number, y1: number, r1: number, z2: number, y2: number, r2: number) => {
    const dist = Math.max(Math.abs(r1 - r2) + 0.01, Math.hypot(z2 - z1, y2 - y1));
    const diff = Math.max(-dist + 1e-4, Math.min(dist - 1e-4, r1 - r2));
    return Math.atan2(y2 - y1, z2 - z1) + Math.acos(diff / dist);
  };
  const externalBotAngle = (z1: number, y1: number, r1: number, z2: number, y2: number, r2: number) => {
    const dist = Math.max(Math.abs(r1 - r2) + 0.01, Math.hypot(z2 - z1, y2 - y1));
    const diff = Math.max(-dist + 1e-4, Math.min(dist - 1e-4, r1 - r2));
    return Math.atan2(y2 - y1, z2 - z1) - Math.acos(diff / dist);
  };

  // Helper: internal (crossing) tangent from CCW circle 1 to CW circle 2
  // Radial normal n1 on circle 1 equals -n2 on circle 2, with (p2 - p1) . n1 = r1 + r2
  const internalAngleCcwToCw = (z1: number, y1: number, r1: number, z2: number, y2: number, r2: number) => {
    const dist = Math.hypot(z2 - z1, y2 - y1);
    const sum = Math.min(dist - 1e-4, r1 + r2);
    const base = Math.atan2(y2 - y1, z2 - z1);
    const offset = Math.acos(sum / dist);
    // For CCW circle 1 -> CW circle 2, chain leaves circle 1 after wrapping CCW (+angle):
    // Tangent dir is n1 + pi/2; we want dot(tangent, dir12) > 0 -> n1 = base - offset!
    const n1 = base - offset;
    const n2 = n1 + Math.PI;
    return { n1, n2 };
  };

  // Helper: internal (crossing) tangent from CW circle 1 to CCW circle 2
  const internalAngleCwToCcw = (z1: number, y1: number, r1: number, z2: number, y2: number, r2: number) => {
    const dist = Math.hypot(z2 - z1, y2 - y1);
    const sum = Math.min(dist - 1e-4, r1 + r2);
    const base = Math.atan2(y2 - y1, z2 - z1);
    const offset = Math.acos(sum / dist);
    // On CW circle 1, tangent dir is n1 - pi/2; we want dot(tangent, dir12) > 0 -> n1 = base + offset
    const n1 = base + offset;
    const n2 = n1 + Math.PI;
    return { n1, n2 };
  };

  // 0. Top external tangent: Rear Cog (CCW) -> Front Chainring (CCW)
  // From front->rear perspective, top external normal:
  const topNormal = externalTopAngle(frontZ, frontY, frontR, rearZ, rearY, rearR);
  const topStart = {
    z: rearZ + rearR * Math.cos(topNormal),
    y: rearY + rearR * Math.sin(topNormal),
  };
  const topEnd = {
    z: frontZ + frontR * Math.cos(topNormal),
    y: frontY + frontR * Math.sin(topNormal),
  };

  // 2. Bottom external tangent: Front Chainring (CCW) -> Tension Pulley (CCW)
  const botNormal = externalBotAngle(frontZ, frontY, frontR, tz, ty, pr);
  const botStart = {
    z: frontZ + frontR * Math.cos(botNormal),
    y: frontY + frontR * Math.sin(botNormal),
  };
  const botEnd = {
    z: tz + pr * Math.cos(botNormal),
    y: ty + pr * Math.sin(botNormal),
  };

  // 4. S-bridge: Tension Pulley (CCW) -> Guide Pulley (CW)
  const tg = internalAngleCcwToCw(tz, ty, pr, gz, gy, pr);
  const bridgeStart = {
    z: tz + pr * Math.cos(tg.n1),
    y: ty + pr * Math.sin(tg.n1),
  };
  const bridgeEnd = {
    z: gz + pr * Math.cos(tg.n2),
    y: gy + pr * Math.sin(tg.n2),
  };

  // 6. Guide-to-Cog bridge: Guide Pulley (CW) -> Rear Cog (CCW)
  const gc = internalAngleCwToCcw(gz, gy, pr, rearZ, rearY, rearR);
  const cogEntryStart = {
    z: gz + pr * Math.cos(gc.n1),
    y: gy + pr * Math.sin(gc.n1),
  };
  const cogEntryEnd = {
    z: rearZ + rearR * Math.cos(gc.n2),
    y: rearY + rearR * Math.sin(gc.n2),
  };

  const frontStartAngle = normA(topNormal);
  const frontArcSpan = ccwSpan(topNormal, botNormal);

  const tensionStartAngle = normA(botNormal);
  const tensionArcSpan = ccwSpan(botNormal, tg.n1);

  const guideStartAngle = normA(tg.n2);
  const guideArcSpan = cwSpan(tg.n2, gc.n1);

  const rearStartAngle = normA(gc.n2);
  const rearArcSpan = ccwSpan(gc.n2, topNormal);

  const segDist = (a: { z: number; y: number }, b: { z: number; y: number }) =>
    Math.hypot(b.z - a.z, b.y - a.y);

  const lengths: [number, number, number, number, number, number, number, number] = [
    segDist(topStart, topEnd),
    frontR * frontArcSpan,
    segDist(botStart, botEnd),
    pr * tensionArcSpan,
    segDist(bridgeStart, bridgeEnd),
    pr * Math.abs(guideArcSpan),
    segDist(cogEntryStart, cogEntryEnd),
    rearR * rearArcSpan,
  ];
  const totalLength = lengths.reduce((acc, v) => acc + v, 0);

  return {
    frontCenter: { z: frontZ, y: frontY },
    rearCenter: { z: rearZ, y: rearY },
    guideCenter: { z: gz, y: gy },
    tensionCenter: { z: tz, y: ty },
    frontRadius: frontR,
    rearRadius: rearR,
    pulleyRadius: pr,
    frontX,
    rearX,
    slackAmount: slack,
    totalLength,
    topStart,
    topEnd,
    frontStartAngle,
    frontArcSpan,
    botStart,
    botEnd,
    tensionStartAngle,
    tensionArcSpan,
    bridgeStart,
    bridgeEnd,
    guideStartAngle,
    guideArcSpan,
    cogEntryStart,
    cogEntryEnd,
    rearStartAngle,
    rearArcSpan,
    lengths,
  };
}

export function sampleMtbChainLoop(
  loop: MtbChainLoopGeometry,
  sInput: number,
  out: MtbChainSample = { x: 0, z: 0, y: 0, tangentAngle: 0 },
  slackOverride?: number
): MtbChainSample {
  const L = loop.totalLength;
  let s = sInput % L;
  if (s < 0) s += L;
  const slack = Math.max(0, Math.min(1, slackOverride ?? loop.slackAmount ?? 0));

  // 0: Top run (rearX -> frontX)
  if (s < loop.lengths[0]) {
    const t = s / Math.max(1e-6, loop.lengths[0]);
    const dz = loop.topEnd.z - loop.topStart.z;
    const dy = loop.topEnd.y - loop.topStart.y;
    const sagTop = slack * 0.006;
    out.x = loop.rearX + (loop.frontX - loop.rearX) * t;
    out.z = loop.topStart.z + dz * t;
    out.y = loop.topStart.y + dy * t - sagTop * Math.sin(Math.PI * t);
    const dySlope = dy - sagTop * Math.PI * Math.cos(Math.PI * t);
    out.tangentAngle = Math.atan2(dySlope, dz);
    return out;
  }
  s -= loop.lengths[0];

  // 1: Front chainring CCW arc
  if (s < loop.lengths[1]) {
    const t = s / Math.max(1e-6, loop.lengths[1]);
    const angle = loop.frontStartAngle + loop.frontArcSpan * t;
    out.x = loop.frontX;
    out.z = loop.frontCenter.z + loop.frontRadius * Math.cos(angle);
    out.y = loop.frontCenter.y + loop.frontRadius * Math.sin(angle);
    out.tangentAngle = angle + Math.PI * 0.5;
    return out;
  }
  s -= loop.lengths[1];

  // 2: Bottom run (frontX -> rearX)
  if (s < loop.lengths[2]) {
    const t = s / Math.max(1e-6, loop.lengths[2]);
    const dz = loop.botEnd.z - loop.botStart.z;
    const dy = loop.botEnd.y - loop.botStart.y;
    const sagBot = slack * 0.024;
    out.x = loop.frontX + (loop.rearX - loop.frontX) * t;
    out.z = loop.botStart.z + dz * t;
    out.y = loop.botStart.y + dy * t - sagBot * Math.sin(Math.PI * t);
    const dySlope = dy - sagBot * Math.PI * Math.cos(Math.PI * t);
    out.tangentAngle = Math.atan2(dySlope, dz);
    return out;
  }
  s -= loop.lengths[2];

  // 3: Tension pulley CCW arc
  if (s < loop.lengths[3]) {
    const t = s / Math.max(1e-6, loop.lengths[3]);
    const angle = loop.tensionStartAngle + loop.tensionArcSpan * t;
    out.x = loop.rearX;
    out.z = loop.tensionCenter.z + loop.pulleyRadius * Math.cos(angle);
    out.y = loop.tensionCenter.y + loop.pulleyRadius * Math.sin(angle);
    out.tangentAngle = angle + Math.PI * 0.5;
    return out;
  }
  s -= loop.lengths[3];

  // 4: S-bridge (tension -> guide)
  if (s < loop.lengths[4]) {
    const t = s / Math.max(1e-6, loop.lengths[4]);
    const dz = loop.bridgeEnd.z - loop.bridgeStart.z;
    const dy = loop.bridgeEnd.y - loop.bridgeStart.y;
    out.x = loop.rearX;
    out.z = loop.bridgeStart.z + dz * t;
    out.y = loop.bridgeStart.y + dy * t;
    out.tangentAngle = Math.atan2(dy, dz);
    return out;
  }
  s -= loop.lengths[4];

  // 5: Guide pulley CW arc
  if (s < loop.lengths[5]) {
    const t = s / Math.max(1e-6, loop.lengths[5]);
    const angle = loop.guideStartAngle + loop.guideArcSpan * t;
    out.x = loop.rearX;
    out.z = loop.guideCenter.z + loop.pulleyRadius * Math.cos(angle);
    out.y = loop.guideCenter.y + loop.pulleyRadius * Math.sin(angle);
    out.tangentAngle = angle - Math.PI * 0.5;
    return out;
  }
  s -= loop.lengths[5];

  // 6: Guide-to-Cog bridge
  if (s < loop.lengths[6]) {
    const t = s / Math.max(1e-6, loop.lengths[6]);
    const dz = loop.cogEntryEnd.z - loop.cogEntryStart.z;
    const dy = loop.cogEntryEnd.y - loop.cogEntryStart.y;
    out.x = loop.rearX;
    out.z = loop.cogEntryStart.z + dz * t;
    out.y = loop.cogEntryStart.y + dy * t;
    out.tangentAngle = Math.atan2(dy, dz);
    return out;
  }
  s -= loop.lengths[6];

  // 7: Rear cog CCW arc
  const t = s / Math.max(1e-6, loop.lengths[7]);
  const angle = loop.rearStartAngle + loop.rearArcSpan * t;
  out.x = loop.rearX;
  out.z = loop.rearCenter.z + loop.rearRadius * Math.cos(angle);
  out.y = loop.rearCenter.y + loop.rearRadius * Math.sin(angle);
  out.tangentAngle = angle + Math.PI * 0.5;
  return out;
}
