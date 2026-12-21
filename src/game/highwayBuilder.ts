import type { MapStudioMeshProps, MapStudioObject } from './mapStudioTypes.ts';

export type HighwayBuilderMode = 'stretch' | 'city';
export type CityHighwayLayout = 'grid' | 'cross' | 'boulevard';
export type HighwayLaneCount = 2 | 4 | 6 | 8;

export interface HighwayStretchConfig {
  lanes: HighwayLaneCount;
  laneWidthM: number;
  shoulderWidthM: number;
  segments: number;
  segmentLengthM: number;
  gradePct: number;
  elevationM: number;
  medianBarrier: boolean;
  outerGuardrails: boolean;
  laneMarkings: boolean;
  streetlights: boolean;
  gantries: boolean;
  gantryEverySegments: number;
  roadSigns: boolean;
  overpassPillars: boolean;
}

export interface HighwayCityConfig {
  layout: CityHighwayLayout;
  lanes: 2 | 4 | 6;
  laneWidthM: number;
  cols: number;
  rows: number;
  blockLengthM: number;
  sidewalkWidthM: number;
  crosswalks: boolean;
  trafficLights: boolean;
  streetlights: boolean;
  medianBarrier: boolean;
  gantries: boolean;
  bollards: boolean;
  buildingPads: boolean;
}

export interface HighwayBuilderConfig {
  mode: HighwayBuilderMode;
  headingDeg: number;
  yOffsetM: number;
  stretch: HighwayStretchConfig;
  city: HighwayCityConfig;
}

export interface HighwayBuildResult {
  batchId: string;
  objects: MapStudioObject[];
  totalLengthM: number;
  totalWidthM: number;
  intersectionCount: number;
}

export const HIGHWAY_OBJECT_PREFIX = 'hwy-';

export const DEFAULT_HIGHWAY_BUILDER_CONFIG: HighwayBuilderConfig = {
  mode: 'stretch',
  headingDeg: 0,
  yOffsetM: 0,
  stretch: {
    lanes: 6,
    laneWidthM: 3.5,
    shoulderWidthM: 2.0,
    segments: 6,
    segmentLengthM: 40,
    gradePct: 0,
    elevationM: 0,
    medianBarrier: true,
    outerGuardrails: true,
    laneMarkings: true,
    streetlights: true,
    gantries: true,
    gantryEverySegments: 2,
    roadSigns: true,
    overpassPillars: true,
  },
  city: {
    layout: 'grid',
    lanes: 4,
    laneWidthM: 3.4,
    cols: 2,
    rows: 2,
    blockLengthM: 52,
    sidewalkWidthM: 4.5,
    crosswalks: true,
    trafficLights: true,
    streetlights: true,
    medianBarrier: true,
    gantries: true,
    bollards: true,
    buildingPads: true,
  },
};

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function makeMeshProps(
  assetId: 'primitive:block' | 'primitive:cylinder' | 'primitive:truss',
  colorHex: string,
  opts: {
    roughness?: number;
    metalness?: number;
    emissiveHex?: string;
    emissiveIntensity?: number;
    collidable?: boolean;
    castBakedShadow?: boolean;
    uvRepeat?: [number, number];
  } = {}
): MapStudioMeshProps {
  return {
    assetId,
    colorHex,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.05,
    emissiveHex: opts.emissiveHex ?? '#000000',
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    opacity: 1,
    uvRepeat: opts.uvRepeat ?? [1, 1],
    textureSlots: {},
    castBakedShadow: opts.castBakedShadow ?? true,
    collidable: opts.collidable ?? false,
  };
}

interface TransformHelper {
  origin: [number, number, number];
  cosY: number;
  sinY: number;
  headingDeg: number;
  batchId: string;
  counter: number;
}

function pushLocalPart(
  list: MapStudioObject[],
  tf: TransformHelper,
  label: string,
  assetId: 'primitive:block' | 'primitive:cylinder' | 'primitive:truss',
  localPos: [number, number, number],
  scale: [number, number, number],
  colorHex: string,
  localRotDeg: [number, number, number] = [0, 0, 0],
  matOpts: Parameters<typeof makeMeshProps>[2] = {}
): void {
  const [lx, ly, lz] = localPos;
  const wx = tf.origin[0] + lx * tf.cosY + lz * tf.sinY;
  const wy = tf.origin[1] + ly;
  const wz = tf.origin[2] - lx * tf.sinY + lz * tf.cosY;
  const idx = ++tf.counter;
  list.push({
    id: `${HIGHWAY_OBJECT_PREFIX}${tf.batchId}-${idx}`,
    name: `[HWY] ${label}`,
    kind: 'mesh',
    parentId: null,
    visible: true,
    locked: false,
    position: [round3(wx), round3(wy), round3(wz)],
    rotationDeg: [
      round3(localRotDeg[0]),
      round3(tf.headingDeg + localRotDeg[1]),
      round3(localRotDeg[2]),
    ],
    scale: [round3(scale[0]), round3(scale[1]), round3(scale[2])],
    meshProps: makeMeshProps(assetId, colorHex, matOpts),
  });
}

function pushGantry(
  list: MapStudioObject[],
  tf: TransformHelper,
  totalWidth: number,
  baseY: number,
  z: number,
  rotYDeg = 0,
  label = 'Overhead Gantry'
): void {
  const clearance = 6.2;
  const span = totalWidth + 1.4;
  const halfSpan = span * 0.5;
  const sinR = Math.sin((rotYDeg * Math.PI) / 180);
  const cosR = Math.cos((rotYDeg * Math.PI) / 180);

  const localAt = (ox: number, oy: number, oz: number): [number, number, number] => [
    ox * cosR + oz * sinR,
    baseY + oy,
    z - ox * sinR + oz * cosR,
  ];

  // Left & right support columns
  pushLocalPart(
    list,
    tf,
    `${label} Left Pole`,
    'primitive:cylinder',
    localAt(-halfSpan, clearance * 0.5, 0),
    [0.42, clearance + 0.4, 0.42],
    '#64748b',
    [0, rotYDeg, 0],
    { roughness: 0.42, metalness: 0.68, collidable: true }
  );
  pushLocalPart(
    list,
    tf,
    `${label} Right Pole`,
    'primitive:cylinder',
    localAt(halfSpan, clearance * 0.5, 0),
    [0.42, clearance + 0.4, 0.42],
    '#64748b',
    [0, rotYDeg, 0],
    { roughness: 0.42, metalness: 0.68, collidable: true }
  );
  // Overhead steel truss beam
  pushLocalPart(
    list,
    tf,
    `${label} Truss`,
    'primitive:truss',
    localAt(0, clearance + 0.15, 0),
    [span + 0.4, 0.8, 0.75],
    '#94a3b8',
    [0, rotYDeg, 0],
    { roughness: 0.4, metalness: 0.72, collidable: false }
  );
  // Green highway directional sign panels
  const signW = Math.min(7.2, Math.max(3.6, span * 0.34));
  const offsets = span >= 16 ? [-span * 0.2, span * 0.2] : [0];
  for (let i = 0; i < offsets.length; i++) {
    pushLocalPart(
      list,
      tf,
      `${label} Sign ${i + 1}`,
      'primitive:block',
      localAt(offsets[i], clearance + 0.15, 0.48),
      [signW, 1.85, 0.14],
      '#0f6b3a',
      [0, rotYDeg, 0],
      { roughness: 0.38, metalness: 0.15, emissiveHex: '#134e32', emissiveIntensity: 0.25 }
    );
  }
}

function pushStreetlight(
  list: MapStudioObject[],
  tf: TransformHelper,
  x: number,
  baseY: number,
  z: number,
  armDirX: number,
  armDirZ: number,
  label = 'Streetlight'
): void {
  const poleH = 8.4;
  pushLocalPart(
    list,
    tf,
    `${label} Pole`,
    'primitive:cylinder',
    [x, baseY + poleH * 0.5, z],
    [0.2, poleH, 0.2],
    '#475569',
    [0, 0, 0],
    { roughness: 0.45, metalness: 0.65, collidable: true }
  );
  const armLen = 2.6;
  const armRotY = armDirZ !== 0 ? 90 : 0;
  pushLocalPart(
    list,
    tf,
    `${label} Arm`,
    'primitive:block',
    [x + armDirX * armLen * 0.5, baseY + poleH - 0.1, z + armDirZ * armLen * 0.5],
    [armLen, 0.14, 0.16],
    '#475569',
    [0, armRotY, 0],
    { roughness: 0.45, metalness: 0.65 }
  );
  pushLocalPart(
    list,
    tf,
    `${label} Lamp`,
    'primitive:block',
    [x + armDirX * (armLen - 0.2), baseY + poleH - 0.22, z + armDirZ * (armLen - 0.2)],
    [0.55, 0.14, 0.42],
    '#fef3c7',
    [0, armRotY, 0],
    { roughness: 0.2, metalness: 0.1, emissiveHex: '#fde68a', emissiveIntensity: 2.2 }
  );
}

function pushTrafficLightPortal(
  list: MapStudioObject[],
  tf: TransformHelper,
  x: number,
  baseY: number,
  z: number,
  rotYDeg: number,
  label = 'Traffic Signal'
): void {
  const sinR = Math.sin((rotYDeg * Math.PI) / 180);
  const cosR = Math.cos((rotYDeg * Math.PI) / 180);
  const at = (ox: number, oy: number, oz: number): [number, number, number] => [
    x + ox * cosR + oz * sinR,
    baseY + oy,
    z - ox * sinR + oz * cosR,
  ];
  const poleH = 6.2;
  const armLen = 4.6;
  pushLocalPart(
    list,
    tf,
    `${label} Pole`,
    'primitive:cylinder',
    at(0, poleH * 0.5, 0),
    [0.24, poleH, 0.24],
    '#334155',
    [0, rotYDeg, 0],
    { roughness: 0.48, metalness: 0.62, collidable: true }
  );
  pushLocalPart(
    list,
    tf,
    `${label} Arm`,
    'primitive:block',
    at(armLen * 0.5, poleH - 0.25, 0),
    [armLen, 0.18, 0.18],
    '#334155',
    [0, rotYDeg, 0],
    { roughness: 0.48, metalness: 0.62 }
  );
  // Signal housing + glowing R / A / G lenses
  pushLocalPart(
    list,
    tf,
    `${label} Box`,
    'primitive:block',
    at(armLen * 0.82, poleH - 0.72, 0),
    [0.42, 1.05, 0.34],
    '#18181b',
    [0, rotYDeg, 0],
    { roughness: 0.6, metalness: 0.3 }
  );
  const lenses: Array<[number, string, string]> = [
    [0.3, '#ef4444', '#dc2626'],
    [0, '#f59e0b', '#d97706'],
    [-0.3, '#22c55e', '#16a34a'],
  ];
  for (const [dy, col, em] of lenses) {
    pushLocalPart(
      list,
      tf,
      `${label} Lens`,
      'primitive:block',
      at(armLen * 0.82, poleH - 0.72 + dy, 0.18),
      [0.22, 0.22, 0.08],
      col,
      [0, rotYDeg, 0],
      { roughness: 0.15, emissiveHex: em, emissiveIntensity: 1.9 }
    );
  }
}

export function buildLongStretchHighway(
  config: HighwayBuilderConfig,
  origin: [number, number, number],
  batchId = `${Date.now()}`
): HighwayBuildResult {
  const s = config.stretch;
  const lanes = ([2, 4, 6, 8].includes(s.lanes) ? s.lanes : 6) as HighwayLaneCount;
  const laneW = clamp(s.laneWidthM, 2.8, 4.5);
  const shoulderW = clamp(s.shoulderWidthM, 0.6, 4.0);
  const segments = Math.round(clamp(s.segments, 1, 16));
  const segLen = clamp(s.segmentLengthM, 20, 80);
  const gradePct = clamp(s.gradePct, -8, 8);
  const elevBase = clamp(s.elevationM, 0, 24);
  const headingDeg = clamp(config.headingDeg, -360, 360);
  const headingRad = (headingDeg * Math.PI) / 180;
  const pitchRad = Math.atan(gradePct / 100);
  const pitchDeg = (pitchRad * 180) / Math.PI;
  const deckThickness = elevBase > 0.2 ? 1.15 : 0.42;

  const roadBodyW = lanes * laneW;
  const totalWidth = roadBodyW + shoulderW * 2;
  const totalLength = segments * segLen;
  const slopeDyPerSeg = Math.tan(pitchRad) * segLen;
  const slopeHypLen = segLen / Math.cos(pitchRad);

  const tf: TransformHelper = {
    origin: [origin[0], origin[1] + clamp(config.yOffsetM, -20, 120) + elevBase, origin[2]],
    cosY: Math.cos(headingRad),
    sinY: Math.sin(headingRad),
    headingDeg,
    batchId,
    counter: 0,
  };

  const objects: MapStudioObject[] = [];
  const halfRoad = roadBodyW * 0.5;
  const halfTotal = totalWidth * 0.5;

  for (let i = 0; i < segments; i++) {
    const zCenter = -(i + 0.5) * segLen;
    const yCenter = (i + 0.5) * slopeDyPerSeg;
    const segLabel = `Seg ${i + 1}`;

    // Main asphalt roadbed (collidable surface)
    pushLocalPart(
      objects,
      tf,
      `${segLabel} Asphalt`,
      'primitive:block',
      [0, yCenter - deckThickness * 0.5, zCenter],
      [totalWidth, deckThickness, slopeHypLen + 0.12],
      '#27272a',
      [pitchDeg, 0, 0],
      { roughness: 0.9, metalness: 0.04, collidable: true }
    );

    // Painted white edge shoulder lines
    if (s.laneMarkings) {
      for (const side of [-1, 1]) {
        pushLocalPart(
          objects,
          tf,
          `${segLabel} Edge Line`,
          'primitive:block',
          [side * (halfRoad + 0.12), yCenter + 0.02, zCenter],
          [0.18, 0.03, slopeHypLen],
          '#e5e7eb',
          [pitchDeg, 0, 0],
          { roughness: 0.65, castBakedShadow: false }
        );
      }

      // Double yellow center line when no median barrier blocks it
      if (!s.medianBarrier) {
        for (const ox of [-0.14, 0.14]) {
          pushLocalPart(
            objects,
            tf,
            `${segLabel} Center Yellow`,
            'primitive:block',
            [ox, yCenter + 0.022, zCenter],
            [0.13, 0.03, slopeHypLen],
            '#facc15',
            [pitchDeg, 0, 0],
            { roughness: 0.6, castBakedShadow: false }
          );
        }
      }

      // Dashed white lane dividers (2 crisp dashes per segment keeps object count lean)
      const dashLen = Math.min(7.5, segLen * 0.22);
      const dashOffsets = [-segLen * 0.25, segLen * 0.25];
      for (let li = 1; li < lanes; li++) {
        if (li === lanes / 2) continue;
        const lx = -halfRoad + li * laneW;
        for (const dz of dashOffsets) {
          const dy = -dz * Math.tan(pitchRad);
          pushLocalPart(
            objects,
            tf,
            `${segLabel} Lane Dash`,
            'primitive:block',
            [lx, yCenter + dy + 0.022, zCenter + dz],
            [0.15, 0.03, dashLen],
            '#f4f4f5',
            [pitchDeg, 0, 0],
            { roughness: 0.65, castBakedShadow: false }
          );
        }
      }
    }

    // Center Jersey concrete median divider
    if (s.medianBarrier && lanes >= 4) {
      pushLocalPart(
        objects,
        tf,
        `${segLabel} Median Barrier`,
        'primitive:block',
        [0, yCenter + 0.52, zCenter],
        [0.82, 1.04, slopeHypLen + 0.05],
        '#94a3b8',
        [pitchDeg, 0, 0],
        { roughness: 0.85, metalness: 0.06, collidable: true }
      );
      pushLocalPart(
        objects,
        tf,
        `${segLabel} Median Cap`,
        'primitive:block',
        [0, yCenter + 1.08, zCenter],
        [0.44, 0.14, slopeHypLen + 0.05],
        '#cbd5e1',
        [pitchDeg, 0, 0],
        { roughness: 0.82, collidable: true }
      );
    }

    // Outer concrete Jersey guardrails
    if (s.outerGuardrails) {
      for (const side of [-1, 1]) {
        const gx = side * (halfTotal - 0.34);
        pushLocalPart(
          objects,
          tf,
          `${segLabel} ${side < 0 ? 'Left' : 'Right'} Barrier`,
          'primitive:block',
          [gx, yCenter + 0.5, zCenter],
          [0.64, 1.0, slopeHypLen + 0.05],
          '#a1a1aa',
          [pitchDeg, 0, 0],
          { roughness: 0.86, metalness: 0.06, collidable: true }
        );
      }
    }

    // Streetlights at each segment center
    if (s.streetlights) {
      if (s.medianBarrier && lanes >= 4) {
        // Double-arm center median lamp pole
        pushStreetlight(objects, tf, 0, yCenter + 1.0, zCenter, -1, 0, `${segLabel} Center Lamp L`);
        pushStreetlight(objects, tf, 0, yCenter + 1.0, zCenter, 1, 0, `${segLabel} Center Lamp R`);
      } else {
        for (const side of [-1, 1]) {
          pushStreetlight(
            objects,
            tf,
            side * (halfTotal - 0.45),
            yCenter,
            zCenter,
            -side,
            0,
            `${segLabel} Lamp`
          );
        }
      }
    }

    // Overhead truss sign gantries every N segments
    const gantryEvery = Math.max(1, Math.round(clamp(s.gantryEverySegments, 1, 6)));
    if (s.gantries && i % gantryEvery === Math.min(1, gantryEvery - 1)) {
      pushGantry(objects, tf, totalWidth, yCenter, zCenter, 0, `${segLabel} Gantry`);
    }

    // Shoulder highway speed / chevron marker signs
    if (s.roadSigns && i % 2 === 0) {
      const sx = halfTotal + 0.35;
      pushLocalPart(
        objects,
        tf,
        `${segLabel} Sign Post`,
        'primitive:cylinder',
        [sx, yCenter + 1.6, zCenter + segLen * 0.3],
        [0.12, 3.2, 0.12],
        '#64748b',
        [0, 0, 0],
        { roughness: 0.45, metalness: 0.7 }
      );
      pushLocalPart(
        objects,
        tf,
        `${segLabel} Speed Sign`,
        'primitive:block',
        [sx, yCenter + 3.05, zCenter + segLen * 0.3],
        [1.15, 1.35, 0.12],
        '#f8fafc',
        [0, 0, 0],
        { roughness: 0.4, metalness: 0.1 }
      );
    }

    // Concrete viaduct piers when elevated above terrain
    const worldClearance = elevBase + yCenter;
    if (s.overpassPillars && worldClearance > 1.2) {
      const pierH = worldClearance - deckThickness + 1.5;
      for (const side of lanes >= 4 ? [-halfTotal * 0.32, halfTotal * 0.32] : [0]) {
        pushLocalPart(
          objects,
          tf,
          `${segLabel} Viaduct Pier`,
          'primitive:cylinder',
          [side, yCenter - deckThickness - pierH * 0.5 + 0.75, zCenter],
          [1.65, pierH, 1.65],
          '#71717a',
          [0, 0, 0],
          { roughness: 0.9, collidable: true }
        );
      }
    }
  }

  return {
    batchId,
    objects,
    totalLengthM: round3(totalLength),
    totalWidthM: round3(totalWidth),
    intersectionCount: 0,
  };
}

export function buildCityHighwayNetwork(
  config: HighwayBuilderConfig,
  origin: [number, number, number],
  batchId = `${Date.now()}`
): HighwayBuildResult {
  const c = config.city;
  const lanes = (c.lanes === 2 || c.lanes === 4 || c.lanes === 6 ? c.lanes : 4) as 2 | 4 | 6;
  const laneW = clamp(c.laneWidthM, 2.8, 4.2);
  const roadW = lanes * laneW;
  const halfRoad = roadW * 0.5;
  const blockLen = clamp(c.blockLengthM, 36, 90);
  const sidewalkW = clamp(c.sidewalkWidthM, 2.2, 7.5);
  const step = roadW + blockLen;
  const deckH = 0.36;
  const curbH = 0.18;

  const cols = c.layout === 'cross' ? 1 : Math.round(clamp(c.cols, 1, 4));
  const rows = c.layout === 'boulevard' ? 1 : c.layout === 'cross' ? 1 : Math.round(clamp(c.rows, 1, 4));
  const headingDeg = clamp(config.headingDeg, -360, 360);
  const headingRad = (headingDeg * Math.PI) / 180;

  const tf: TransformHelper = {
    origin: [origin[0], origin[1] + clamp(config.yOffsetM, -20, 120), origin[2]],
    cosY: Math.cos(headingRad),
    sinY: Math.sin(headingRad),
    headingDeg,
    batchId,
    counter: 0,
  };

  const objects: MapStudioObject[] = [];
  const startOffsetX = -((cols - 1) * step) * 0.5;
  const startOffsetZ = -((rows - 1) * step) * 0.5;

  const addCrosswalk = (cx: number, cz: number, axis: 'x' | 'z', label: string) => {
    const stripeCount = Math.max(4, Math.min(8, lanes + 2));
    const usable = roadW - 1.2;
    const stripeSpacing = usable / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      const off = -usable * 0.5 + (s + 0.5) * stripeSpacing;
      const sx = axis === 'x' ? cx : cx + off;
      const sz = axis === 'x' ? cz + off : cz;
      const w = axis === 'x' ? 2.6 : Math.max(0.45, stripeSpacing * 0.52);
      const l = axis === 'x' ? Math.max(0.45, stripeSpacing * 0.52) : 2.6;
      pushLocalPart(
        objects,
        tf,
        label,
        'primitive:block',
        [sx, 0.025, sz],
        [w, 0.03, l],
        '#f4f4f5',
        [0, 0, 0],
        { roughness: 0.65, castBakedShadow: false }
      );
    }
  };

  const addCorridor = (
    cx: number,
    cz: number,
    axis: 'x' | 'z',
    lengthM: number,
    label: string
  ) => {
    const w = axis === 'z' ? roadW : lengthM;
    const l = axis === 'z' ? lengthM : roadW;
    // Asphalt road segment
    pushLocalPart(
      objects,
      tf,
      `${label} Road`,
      'primitive:block',
      [cx, -deckH * 0.5, cz],
      [w, deckH, l],
      '#27272a',
      [0, 0, 0],
      { roughness: 0.9, metalness: 0.04, collidable: true }
    );

    // Center divider or double-yellow line
    if (c.medianBarrier && lanes >= 4 && lengthM >= 20) {
      pushLocalPart(
        objects,
        tf,
        `${label} Median`,
        'primitive:block',
        [cx, 0.42, cz],
        [axis === 'z' ? 0.72 : lengthM - 6, 0.84, axis === 'z' ? lengthM - 6 : 0.72],
        '#94a3b8',
        [0, 0, 0],
        { roughness: 0.86, collidable: true }
      );
    } else {
      pushLocalPart(
        objects,
        tf,
        `${label} Center Line`,
        'primitive:block',
        [cx, 0.022, cz],
        [axis === 'z' ? 0.22 : lengthM, 0.03, axis === 'z' ? lengthM : 0.22],
        '#facc15',
        [0, 0, 0],
        { roughness: 0.6, castBakedShadow: false }
      );
    }

    // Dashed lane dividers for 4/6-lane avenues
    if (lanes >= 4) {
      for (let li = 1; li < lanes; li++) {
        if (li === lanes / 2) continue;
        const off = -halfRoad + li * laneW;
        for (const t of [-0.26, 0.26]) {
          const sx = axis === 'z' ? cx + off : cx + t * lengthM;
          const sz = axis === 'z' ? cz + t * lengthM : cz + off;
          pushLocalPart(
            objects,
            tf,
            `${label} Dash`,
            'primitive:block',
            [sx, 0.022, sz],
            [axis === 'z' ? 0.14 : 6.0, 0.03, axis === 'z' ? 6.0 : 0.14],
            '#f4f4f5',
            [0, 0, 0],
            { roughness: 0.65, castBakedShadow: false }
          );
        }
      }
    }

    // Streetlights flanking corridor midpoint
    if (c.streetlights) {
      for (const side of [-1, 1]) {
        const sx = axis === 'z' ? cx + side * (halfRoad + 1.1) : cx;
        const sz = axis === 'z' ? cz : cz + side * (halfRoad + 1.1);
        pushStreetlight(
          objects,
          tf,
          sx,
          curbH,
          sz,
          axis === 'z' ? -side : 0,
          axis === 'z' ? 0 : -side,
          `${label} Lamp`
        );
      }
    }
  };

  let intersectionCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const ix = startOffsetX + col * step;
      const iz = startOffsetZ + r * step;
      intersectionCount++;
      const jLabel = `J${r + 1}-${col + 1}`;

      // Intersection asphalt square
      pushLocalPart(
        objects,
        tf,
        `${jLabel} Intersection`,
        'primitive:block',
        [ix, -deckH * 0.5, iz],
        [roadW, deckH, roadW],
        '#202024',
        [0, 0, 0],
        { roughness: 0.9, metalness: 0.04, collidable: true }
      );

      // 4 crosswalk approaches
      if (c.crosswalks) {
        addCrosswalk(ix, iz - halfRoad - 1.6, 'z', `${jLabel} Crosswalk N`);
        addCrosswalk(ix, iz + halfRoad + 1.6, 'z', `${jLabel} Crosswalk S`);
        addCrosswalk(ix - halfRoad - 1.6, iz, 'x', `${jLabel} Crosswalk W`);
        addCrosswalk(ix + halfRoad + 1.6, iz, 'x', `${jLabel} Crosswalk E`);
      }

      // Traffic light portals on diagonal corners facing incoming lanes
      if (c.trafficLights) {
        pushTrafficLightPortal(
          objects,
          tf,
          ix + halfRoad + 1.3,
          curbH,
          iz + halfRoad + 1.3,
          180,
          `${jLabel} Signal SE`
        );
        pushTrafficLightPortal(
          objects,
          tf,
          ix - halfRoad - 1.3,
          curbH,
          iz - halfRoad - 1.3,
          0,
          `${jLabel} Signal NW`
        );
      }

      // Corner bollards
      if (c.bollards) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            pushLocalPart(
              objects,
              tf,
              `${jLabel} Bollard`,
              'primitive:cylinder',
              [ix + sx * (halfRoad + 0.85), curbH + 0.45, iz + sz * (halfRoad + 0.85)],
              [0.24, 0.9, 0.24],
              '#fbbf24',
              [0, 0, 0],
              { roughness: 0.5, metalness: 0.3, collidable: true }
            );
          }
        }
      }

      // Approach arms extending north/south/east/west
      const armLen = blockLen * 0.5;
      if (r === 0) {
        addCorridor(ix, iz - halfRoad - armLen * 0.5, 'z', armLen, `${jLabel} N-Arm`);
      }
      if (r === rows - 1) {
        addCorridor(ix, iz + halfRoad + armLen * 0.5, 'z', armLen, `${jLabel} S-Arm`);
      }
      if (col === 0) {
        addCorridor(ix - halfRoad - armLen * 0.5, iz, 'x', armLen, `${jLabel} W-Arm`);
      }
      if (col === cols - 1) {
        addCorridor(ix + halfRoad + armLen * 0.5, iz, 'x', armLen, `${jLabel} E-Arm`);
      }

      // Connecting corridor to next intersection along +X and +Z
      if (col < cols - 1) {
        const cx = ix + halfRoad + blockLen * 0.5;
        addCorridor(cx, iz, 'x', blockLen, `Ave ${r + 1}-${col + 1}`);
        if (c.gantries && r === 0) {
          pushGantry(objects, tf, roadW, 0, iz, 90, `Ave Gantry ${col + 1}`);
        }
      }
      if (r < rows - 1) {
        const cz = iz + halfRoad + blockLen * 0.5;
        addCorridor(ix, cz, 'z', blockLen, `St ${r + 1}-${col + 1}`);
        if (c.gantries && col === 0 && c.layout === 'grid') {
          pushGantry(objects, tf, roadW, 0, cz, 0, `St Gantry ${r + 1}`);
        }
      }

      // Cross/Boulevard single gantry
      if (c.gantries && (c.layout === 'cross' || (c.layout === 'boulevard' && col === 0))) {
        pushGantry(objects, tf, roadW, 0, iz - halfRoad - armLen * 0.65, 0, `${jLabel} Gantry`);
      }
    }
  }

  // City blocks (raised sidewalks + optional building pads/masses)
  const blockCountX = cols + 1;
  const blockCountZ = rows + 1;
  const padSize = Math.max(10, blockLen - 0.5);
  for (let bz = 0; bz < blockCountZ; bz++) {
    for (let bx = 0; bx < blockCountX; bx++) {
      // Only populate corner/interior blocks near intersections
      const cx = startOffsetX + (bx - 0.5) * step;
      const cz = startOffsetZ + (bz - 0.5) * step;
      const blockW = bx === 0 || bx === blockCountX - 1 ? blockLen * 0.5 : blockLen;
      const blockL = bz === 0 || bz === blockCountZ - 1 ? blockLen * 0.5 : blockLen;
      const adjX =
        bx === 0
          ? cx + blockLen * 0.25
          : bx === blockCountX - 1
          ? cx - blockLen * 0.25
          : cx;
      const adjZ =
        bz === 0
          ? cz + blockLen * 0.25
          : bz === blockCountZ - 1
          ? cz - blockLen * 0.25
          : cz;

      pushLocalPart(
        objects,
        tf,
        `Block ${bz + 1}-${bx + 1} Sidewalk`,
        'primitive:block',
        [adjX, curbH * 0.5 - 0.02, adjZ],
        [blockW, curbH + 0.04, blockL],
        '#64748b',
        [0, 0, 0],
        { roughness: 0.9, collidable: true }
      );

      if (c.buildingPads) {
        const bW = Math.max(4, Math.min(padSize, blockW - sidewalkW * 1.4));
        const bL = Math.max(4, Math.min(padSize, blockL - sidewalkW * 1.4));
        const seed = (bx * 7 + bz * 13 + cols * 3) % 5;
        const bH = 12 + seed * 6.5;
        const palette = ['#475569', '#52525b', '#334155', '#57534e', '#3f3f46'];
        pushLocalPart(
          objects,
          tf,
          `Block ${bz + 1}-${bx + 1} Building`,
          'primitive:block',
          [adjX, curbH + bH * 0.5, adjZ],
          [bW, bH, bL],
          palette[seed],
          [0, 0, 0],
          { roughness: 0.72, metalness: 0.14, collidable: true }
        );
      }
    }
  }

  const totalWidth = cols * step;
  const totalLength = rows * step;

  return {
    batchId,
    objects,
    totalLengthM: round3(totalLength),
    totalWidthM: round3(totalWidth),
    intersectionCount,
  };
}

export function buildHighwayObjects(
  config: HighwayBuilderConfig,
  origin: [number, number, number],
  batchId = `${Date.now()}`
): HighwayBuildResult {
  if (config.mode === 'city') {
    return buildCityHighwayNetwork(config, origin, batchId);
  }
  return buildLongStretchHighway(config, origin, batchId);
}

export function estimateHighwayStats(config: HighwayBuilderConfig): {
  partCount: number;
  totalLengthM: number;
  totalWidthM: number;
  intersectionCount: number;
} {
  const res = buildHighwayObjects(config, [0, 0, 0], 'preview');
  return {
    partCount: res.objects.length,
    totalLengthM: res.totalLengthM,
    totalWidthM: res.totalWidthM,
    intersectionCount: res.intersectionCount,
  };
}
