import type { MapId } from './types.ts';
import type {
  MapStudioCsgBakedData,
  MapStudioCsgSourceSnapshot,
  MapStudioEffectsProps,
  MapStudioLightProps,
  MapStudioMeshAsset,
  MapStudioMeshProps,
  MapStudioObject,
  MapStudioScene,
  MapStudioSpawnProps,
  MapStudioTextureAsset,
  MapStudioWaterProps,
} from './mapStudioTypes.ts';
import { PRIMITIVE_SHAPE_SPECS } from './csgMath.ts';
import {
  getSwissAlpsRiverCenterX,
  getSwissAlpsRiverElevationY,
  getSwissAlpsRoadCenterX,
  getSwissAlpsRoadElevationY,
  getSwissAlpsTerrainY,
} from './swissAlpsMath.ts';
import {
  getMountainTerrainY,
  getRoadCenterX,
  getRoadDims,
  getRoadElevationY,
} from './roadMath.ts';
import {
  getPhilippinesElevationY,
  getPhilippinesRoadCenterX,
  getPhilippinesRoadHalfWidth,
  getPhilippinesTerrainY,
} from './philippinesMath.ts';
import { CITY_SPAWN_X } from './cityOcclusionMath.ts';

export const BUILTIN_MAP_STUDIO_MESHES: MapStudioMeshAsset[] = [
  ...PRIMITIVE_SHAPE_SPECS.map((spec) => ({
    id: spec.assetId,
    name: spec.name,
    category: 'shapes' as const,
    sourceKind: 'builtin' as const,
    builtinKey: spec.kind,
    previewColorHex: spec.previewColorHex,
    createdAt: '2026-01-01T00:00:00.000Z',
  })),
  {
    id: 'builtin:fir-large',
    name: 'Alpine Fir (Large LOD)',
    category: 'foliage',
    sourceKind: 'builtin',
    builtinKey: 'fir-large',
    previewColorHex: '#1f5e36',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:fir-medium',
    name: 'Alpine Fir (Medium LOD)',
    category: 'foliage',
    sourceKind: 'builtin',
    builtinKey: 'fir-medium',
    previewColorHex: '#256c3f',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:stylized-pine',
    name: 'Stylized Pine Tree',
    category: 'foliage',
    sourceKind: 'builtin',
    builtinKey: 'stylized-pine',
    previewColorHex: '#2f7a44',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:alpine-bush',
    name: 'Alpine Bush Cluster',
    category: 'foliage',
    sourceKind: 'builtin',
    builtinKey: 'alpine-bush',
    previewColorHex: '#3f8446',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:granite-boulder',
    name: 'Swiss Granite Boulder',
    category: 'alpine',
    sourceKind: 'builtin',
    builtinKey: 'granite-boulder',
    previewColorHex: '#64748b',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:alpine-chalet',
    name: 'Timber Alpine Refuge',
    category: 'props',
    sourceKind: 'builtin',
    builtinKey: 'alpine-chalet',
    previewColorHex: '#92400e',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:snow-pole',
    name: 'Swiss Pass Snow Marker',
    category: 'props',
    sourceKind: 'builtin',
    builtinKey: 'snow-pole',
    previewColorHex: '#dc2626',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin:stone-parapet',
    name: 'Alpine Stone Parapet',
    category: 'props',
    sourceKind: 'builtin',
    builtinKey: 'stone-parapet',
    previewColorHex: '#94a3b8',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export const BUILTIN_MAP_STUDIO_TEXTURES: MapStudioTextureAsset[] = [
  {
    id: 'tex:alpine-granite',
    name: 'Swiss Granite Albedo',
    category: 'terrain',
    sourceKind: 'builtin',
    builtinKey: 'alpine-granite',
    previewHex: '#717885',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tex:alpine-meadow',
    name: 'Alpine Pasture Grass',
    category: 'terrain',
    sourceKind: 'builtin',
    builtinKey: 'alpine-meadow',
    previewHex: '#3f7c3c',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tex:glacier-snow',
    name: 'Glacier Firn Snow',
    category: 'terrain',
    sourceKind: 'builtin',
    builtinKey: 'glacier-snow',
    previewHex: '#eef6ff',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tex:alpine-tarmac',
    name: 'Mountain Pass Tarmac',
    category: 'road',
    sourceKind: 'builtin',
    builtinKey: 'alpine-tarmac',
    previewHex: '#2f353d',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tex:pine-bark',
    name: 'Conifer Bark',
    category: 'foliage',
    sourceKind: 'builtin',
    builtinKey: 'pine-bark',
    previewHex: '#5c4033',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tex:rock-normal',
    name: 'Crag Normal Bump',
    category: 'terrain',
    sourceKind: 'builtin',
    builtinKey: 'rock-normal',
    previewHex: '#8080ff',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < min ? min : n > max ? max : n;
}

function clampVec3(
  raw: unknown,
  fallback: [number, number, number],
  min = -10000,
  max = 10000
): [number, number, number] {
  if (!Array.isArray(raw) || raw.length < 3) return [...fallback];
  return [
    clampNum(raw[0], min, max, fallback[0]),
    clampNum(raw[1], min, max, fallback[1]),
    clampNum(raw[2], min, max, fallback[2]),
  ];
}

export function createDefaultEffectsProps(): MapStudioEffectsProps {
  return {
    cloudsEnabled: true,
    cloudCoverage: 0.54,
    cloudDensity: 0.76,
    cloudAltitude: 420,
    cloudSpeed: 1.0,
    fogEnabled: false,
    fogColorHex: '#cfe4f7',
    fogDensity: 0.00025,
    exposure: 1.08,
    ambientIntensity: 0.92,
    particlesKind: 'none',
    particleDensity: 0.45,
  };
}

export function createDefaultSunProps(): MapStudioLightProps {
  return {
    lightType: 'sun',
    colorHex: '#fff5e4',
    intensity: 2.65,
    distance: 0,
    decay: 1,
    azimuthDeg: 42,
    elevationDeg: 46,
    castShadow: true,
  };
}

export function createDefaultPointLightProps(): MapStudioLightProps {
  return {
    lightType: 'point',
    colorHex: '#ffd79a',
    intensity: 14,
    distance: 48,
    decay: 1.6,
    azimuthDeg: 0,
    elevationDeg: 0,
    castShadow: false,
  };
}

export function createDefaultDirectionalLightProps(): MapStudioLightProps {
  return {
    lightType: 'directional',
    colorHex: '#dbeafe',
    intensity: 0.85,
    distance: 0,
    decay: 1,
    azimuthDeg: -125,
    elevationDeg: 32,
    castShadow: false,
  };
}

export function createDefaultWaterProps(): MapStudioWaterProps {
  return {
    sizeX: 280,
    sizeZ: 340,
    colorHex: '#187b9c',
    deepColorHex: '#0c3b57',
    opacity: 0.82,
    roughness: 0.14,
    reflectivity: 0.88,
    waveSpeed: 1.0,
    waveHeight: 0.35,
  };
}

export function createDefaultSpawnProps(): MapStudioSpawnProps {
  return {
    headingDeg: 0,
    role: 'player',
    laneOffsetX: 2.1,
  };
}

export function createDefaultMeshProps(assetId: string): MapStudioMeshProps {
  return {
    assetId,
    colorHex: '#ffffff',
    roughness: 0.68,
    metalness: 0.06,
    emissiveHex: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
    uvRepeat: [1, 1],
    textureSlots: {},
    castBakedShadow: true,
    collidable: true,
  };
}

/**
 * Converts solar azimuth + elevation degrees into a unit world sun vector (sun position / 1).
 */
export function sunAnglesToDirection(
  azimuthDeg: number,
  elevationDeg: number
): [number, number, number] {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (clampNum(elevationDeg, -5, 89, 46) * Math.PI) / 180;
  const cosEl = Math.cos(el);
  return [
    Math.sin(az) * cosEl,
    Math.sin(el),
    -Math.cos(az) * cosEl,
  ];
}

export interface MapStudioAnchor {
  x: number;
  y: number;
  z: number;
  camOffset: [number, number, number];
  targetOffset: [number, number, number];
  gridYOffset: number;
  defaultWaterLevel: number;
}

export function getMapStudioAnchor(mapId: MapId): MapStudioAnchor {
  if (mapId === 'swiss-alps') {
    const z = -18;
    const x = getSwissAlpsRoadCenterX(z);
    const y = getSwissAlpsRoadElevationY(z);
    return {
      x,
      y,
      z,
      camOffset: [-24, 22, 38],
      targetOffset: [0, 3, -20],
      gridYOffset: -0.1,
      defaultWaterLevel: Number(getSwissAlpsRiverElevationY(z).toFixed(2)),
    };
  }
  if (mapId === 'mountain') {
    const z = -18;
    const x = getRoadCenterX(z);
    const y = getRoadElevationY(z);
    return {
      x,
      y,
      z,
      camOffset: [-22, 18, 34],
      targetOffset: [0, 2.5, -22],
      gridYOffset: -0.08,
      defaultWaterLevel: Number((y - 12).toFixed(2)),
    };
  }
  if (mapId === 'philippines' || mapId === 'philippines-race') {
    const z = -18;
    const x = getPhilippinesRoadCenterX(z);
    const y = getPhilippinesElevationY(z);
    return {
      x,
      y,
      z,
      camOffset: [-24, 18, 36],
      targetOffset: [0, 2.5, -24],
      gridYOffset: -0.08,
      defaultWaterLevel: Number((y - 8).toFixed(2)),
    };
  }
  if (mapId === 'city') {
    return {
      x: CITY_SPAWN_X,
      y: 0,
      z: 0,
      camOffset: [-18, 16, 28],
      targetOffset: [0, 2.5, -22],
      gridYOffset: -0.05,
      defaultWaterLevel: -6,
    };
  }
  if (mapId === 'lcg3') {
    return {
      x: 0,
      y: 0,
      z: 0,
      camOffset: [-18, 16, 28],
      targetOffset: [0, 2.5, -20],
      gridYOffset: -0.05,
      defaultWaterLevel: -6,
    };
  }
  if (mapId === 'drag-sprint') {
    return {
      x: 0,
      y: 0,
      z: -16,
      camOffset: [-16, 12, 26],
      targetOffset: [0, 2, -22],
      gridYOffset: -0.05,
      defaultWaterLevel: -1.2,
    };
  }
  // alleycat
  return {
    x: 0,
    y: 0,
    z: -18,
    camOffset: [-20, 15, 30],
    targetOffset: [0, 2.5, -24],
    gridYOffset: -0.05,
    defaultWaterLevel: -6,
  };
}

export function getMapStudioTerrainY(mapId: MapId, x: number, z: number, fallbackY = 0): number {
  if (mapId === 'swiss-alps') {
    return getSwissAlpsTerrainY(x, z);
  }
  if (mapId === 'mountain') {
    const roadX = getRoadCenterX(z);
    const dims = getRoadDims('mountain');
    if (Math.abs(x - roadX) <= dims.roadHalfWidth) {
      return getRoadElevationY(z);
    }
    return getMountainTerrainY(x, z);
  }
  if (mapId === 'philippines' || mapId === 'philippines-race') {
    const roadX = getPhilippinesRoadCenterX(z);
    const hw = getPhilippinesRoadHalfWidth(z);
    if (Math.abs(x - roadX) <= hw) {
      return getPhilippinesElevationY(z);
    }
    return getPhilippinesTerrainY(x, z);
  }
  return fallbackY;
}

export function createDefaultMapStudioScene(mapId: MapId = 'swiss-alps'): MapStudioScene {
  const anchor = getMapStudioAnchor(mapId);
  const startZ = anchor.z;
  const roadX = anchor.x;
  const roadY = anchor.y;
  const waterLevel = anchor.defaultWaterLevel;
  const sunDir = sunAnglesToDirection(42, 46);
  const r2 = (n: number) => Number(n.toFixed(2));
  const firX = roadX + 12;
  const firZ = startZ - 24;
  const firY = mapId === 'swiss-alps' ? getSwissAlpsTerrainY(firX, firZ) : roadY;
  const chaletX = roadX + 16;
  const chaletZ = startZ - 42;
  const chaletY = mapId === 'swiss-alps' ? getSwissAlpsTerrainY(chaletX, chaletZ) : roadY;

  const baseObjects: MapStudioObject[] = [
    {
      id: 'obj-sun',
      name: mapId === 'swiss-alps' ? 'Alpine Sun' : 'World Sun',
      kind: 'light',
      parentId: null,
      visible: true,
      locked: false,
      position: [r2(roadX + sunDir[0] * 60), r2(roadY + sunDir[1] * 60), r2(startZ + sunDir[2] * 60)],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      lightProps: createDefaultSunProps(),
    },
    {
      id: 'obj-effects',
      name: 'Atmosphere & Clouds',
      kind: 'effects',
      parentId: null,
      visible: true,
      locked: true,
      position: [r2(roadX), r2(roadY + 28), startZ],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      effectsProps: createDefaultEffectsProps(),
    },
    {
      id: 'obj-spawn-main',
      name: 'Player Spawn',
      kind: 'spawn',
      parentId: null,
      visible: true,
      locked: false,
      position: [r2(roadX + (mapId === 'city' || mapId === 'lcg3' ? 0 : 2.1)), r2(roadY), startZ],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      spawnProps: createDefaultSpawnProps(),
    },
  ];

  if (mapId === 'swiss-alps') {
    baseObjects.push(
      {
        id: 'obj-water-lake',
        name: 'Reuss Gorge River',
        kind: 'water',
        parentId: null,
        visible: true,
        locked: false,
        position: [r2(getSwissAlpsRiverCenterX(startZ)), waterLevel, startZ - 140],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        waterProps: { ...createDefaultWaterProps(), sizeX: 34, sizeZ: 420 },
      },
      {
        id: 'obj-fir-hero-1',
        name: 'Pass Summit Fir',
        kind: 'mesh',
        parentId: null,
        visible: true,
        locked: false,
        position: [r2(firX), r2(firY), firZ],
        rotationDeg: [0, 28, 0],
        scale: [1.15, 1.15, 1.15],
        meshProps: createDefaultMeshProps('builtin:fir-large'),
      },
      {
        id: 'obj-chalet-1',
        name: 'Mountain Refuge',
        kind: 'mesh',
        parentId: null,
        visible: true,
        locked: false,
        position: [r2(chaletX), r2(chaletY), chaletZ],
        rotationDeg: [0, -78, 0],
        scale: [1, 1, 1],
        meshProps: createDefaultMeshProps('builtin:alpine-chalet'),
      }
    );
  }

  return {
    id: `scene-${mapId}`,
    mapId,
    name: mapId === 'swiss-alps' ? 'Swiss Alps Master Scene' : `${mapId} Studio Scene`,
    waterLevel,
    skyPreset: 'swiss-day',
    objects: baseObjects,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeMapStudioObject(raw: unknown, idx = 0): MapStudioObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<MapStudioObject>;
  const kind =
    src.kind === 'mesh' ||
    src.kind === 'light' ||
    src.kind === 'water' ||
    src.kind === 'spawn' ||
    src.kind === 'effects'
      ? src.kind
      : 'mesh';

  const id =
    typeof src.id === 'string' && src.id.trim().length > 0
      ? src.id.trim()
      : `obj-${Date.now()}-${idx}`;
  const name =
    typeof src.name === 'string' && src.name.trim().length > 0
      ? src.name.trim()
      : `Object ${idx + 1}`;

  const out: MapStudioObject = {
    id,
    name,
    kind,
    parentId: typeof src.parentId === 'string' ? src.parentId : null,
    visible: src.visible !== false,
    locked: Boolean(src.locked),
    position: clampVec3(src.position, [0, 0, 0], -20000, 20000),
    rotationDeg: clampVec3(src.rotationDeg, [0, 0, 0], -3600, 3600),
    scale: clampVec3(src.scale, [1, 1, 1], 0.02, 500),
  };

  if (kind === 'mesh') {
    const def = createDefaultMeshProps(
      typeof src.meshProps?.assetId === 'string' && src.meshProps.assetId
        ? src.meshProps.assetId
        : 'builtin:granite-boulder'
    );
    const mp = src.meshProps ?? def;
    const rawBaked = mp.csgBaked;
    let csgBaked: MapStudioCsgBakedData | undefined;
    if (
      rawBaked &&
      Array.isArray(rawBaked.positions) &&
      rawBaked.positions.length >= 9 &&
      Array.isArray(rawBaked.normals) &&
      Array.isArray(rawBaked.uvs)
    ) {
      csgBaked = {
        positions: rawBaked.positions.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)),
        normals: rawBaked.normals.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)),
        uvs: rawBaked.uvs.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)),
      };
    }
    const csgSources: MapStudioCsgSourceSnapshot[] | undefined = Array.isArray(mp.csgSources)
      ? mp.csgSources
          .filter((s): s is MapStudioCsgSourceSnapshot => Boolean(s && typeof s === 'object' && s.meshProps))
          .slice(0, 32)
          .map((s) => ({
            name: typeof s.name === 'string' && s.name ? s.name : 'Part',
            position: clampVec3(s.position, [0, 0, 0], -20000, 20000),
            rotationDeg: clampVec3(s.rotationDeg, [0, 0, 0], -3600, 3600),
            scale: clampVec3(s.scale, [1, 1, 1], 0.02, 500),
            meshProps: {
              ...createDefaultMeshProps(s.meshProps.assetId || 'primitive:block'),
              ...s.meshProps,
              textureSlots: s.meshProps.textureSlots ? { ...s.meshProps.textureSlots } : {},
            },
          }))
      : undefined;
    out.meshProps = {
      assetId: typeof mp.assetId === 'string' && mp.assetId ? mp.assetId : def.assetId,
      colorHex: typeof mp.colorHex === 'string' ? mp.colorHex : def.colorHex,
      roughness: clampNum(mp.roughness, 0, 1, def.roughness),
      metalness: clampNum(mp.metalness, 0, 1, def.metalness),
      emissiveHex: typeof mp.emissiveHex === 'string' ? mp.emissiveHex : def.emissiveHex,
      emissiveIntensity: clampNum(mp.emissiveIntensity, 0, 10, def.emissiveIntensity),
      opacity: clampNum(mp.opacity, 0.05, 1, def.opacity),
      uvRepeat: [
        clampNum(mp.uvRepeat?.[0], 0.1, 64, 1),
        clampNum(mp.uvRepeat?.[1], 0.1, 64, 1),
      ],
      textureSlots: mp.textureSlots ? { ...mp.textureSlots } : {},
      castBakedShadow: mp.castBakedShadow !== false,
      collidable: mp.collidable !== false,
      ...(mp.isNegated ? { isNegated: true } : {}),
      ...(mp.csgOperation === 'union' || mp.csgOperation === 'intersect' || mp.csgOperation === 'subtract'
        ? { csgOperation: mp.csgOperation }
        : {}),
      ...(csgBaked ? { csgBaked } : {}),
      ...(csgSources && csgSources.length > 0 ? { csgSources } : {}),
    };
  } else if (kind === 'light') {
    const lightType =
      src.lightProps?.lightType === 'sun' ||
      src.lightProps?.lightType === 'directional' ||
      src.lightProps?.lightType === 'point'
        ? src.lightProps.lightType
        : 'point';
    const def =
      lightType === 'sun'
        ? createDefaultSunProps()
        : lightType === 'directional'
        ? createDefaultDirectionalLightProps()
        : createDefaultPointLightProps();
    const lp = src.lightProps ?? def;
    out.lightProps = {
      lightType,
      colorHex: typeof lp.colorHex === 'string' ? lp.colorHex : def.colorHex,
      intensity: clampNum(lp.intensity, 0, 120, def.intensity),
      distance: clampNum(lp.distance, 0, 2000, def.distance),
      decay: clampNum(lp.decay, 0, 4, def.decay),
      azimuthDeg: clampNum(lp.azimuthDeg, -360, 360, def.azimuthDeg),
      elevationDeg: clampNum(lp.elevationDeg, -10, 89, def.elevationDeg),
      castShadow: Boolean(lp.castShadow),
    };
  } else if (kind === 'water') {
    const def = createDefaultWaterProps();
    const wp = src.waterProps ?? def;
    out.waterProps = {
      sizeX: clampNum(wp.sizeX, 4, 4000, def.sizeX),
      sizeZ: clampNum(wp.sizeZ, 4, 4000, def.sizeZ),
      colorHex: typeof wp.colorHex === 'string' ? wp.colorHex : def.colorHex,
      deepColorHex: typeof wp.deepColorHex === 'string' ? wp.deepColorHex : def.deepColorHex,
      opacity: clampNum(wp.opacity, 0.05, 1, def.opacity),
      roughness: clampNum(wp.roughness, 0.01, 1, def.roughness),
      reflectivity: clampNum(wp.reflectivity, 0, 1, def.reflectivity),
      waveSpeed: clampNum(wp.waveSpeed, 0, 5, def.waveSpeed),
      waveHeight: clampNum(wp.waveHeight, 0, 4, def.waveHeight),
    };
  } else if (kind === 'spawn') {
    const def = createDefaultSpawnProps();
    const sp = src.spawnProps ?? def;
    out.spawnProps = {
      headingDeg: clampNum(sp.headingDeg, -360, 360, def.headingDeg),
      role:
        sp.role === 'player' || sp.role === 'checkpoint' || sp.role === 'bot'
          ? sp.role
          : def.role,
      laneOffsetX: clampNum(sp.laneOffsetX, -12, 12, def.laneOffsetX),
    };
  } else if (kind === 'effects') {
    const def = createDefaultEffectsProps();
    const ep = src.effectsProps ?? def;
    out.effectsProps = {
      cloudsEnabled: ep.cloudsEnabled !== false,
      cloudCoverage: clampNum(ep.cloudCoverage, 0, 1, def.cloudCoverage),
      cloudDensity: clampNum(ep.cloudDensity, 0, 1.5, def.cloudDensity),
      cloudAltitude: clampNum(ep.cloudAltitude, 120, 1800, def.cloudAltitude),
      cloudSpeed: clampNum(ep.cloudSpeed, 0, 5, def.cloudSpeed),
      fogEnabled: Boolean(ep.fogEnabled),
      fogColorHex: typeof ep.fogColorHex === 'string' ? ep.fogColorHex : def.fogColorHex,
      fogDensity: clampNum(ep.fogDensity, 0, 0.02, def.fogDensity),
      exposure: clampNum(ep.exposure, 0.4, 2.5, def.exposure),
      ambientIntensity: clampNum(ep.ambientIntensity, 0.1, 3, def.ambientIntensity),
      particlesKind:
        ep.particlesKind === 'snow' ||
        ep.particlesKind === 'pollen' ||
        ep.particlesKind === 'dust' ||
        ep.particlesKind === 'none'
          ? ep.particlesKind
          : def.particlesKind,
      particleDensity: clampNum(ep.particleDensity, 0, 1, def.particleDensity),
    };
  }

  return out;
}

export function normalizeMapStudioScene(
  raw: unknown,
  fallbackMapId: MapId = 'swiss-alps'
): MapStudioScene {
  const def = createDefaultMapStudioScene(fallbackMapId);
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Partial<MapStudioScene>;
  const mapId = (typeof src.mapId === 'string' && src.mapId ? src.mapId : fallbackMapId) as MapId;
  const objects = Array.isArray(src.objects)
    ? src.objects
        .map((o, i) => normalizeMapStudioObject(o, i))
        .filter((o): o is MapStudioObject => Boolean(o))
    : def.objects;

  return {
    id: typeof src.id === 'string' && src.id ? src.id : `scene-${mapId}`,
    mapId,
    name: typeof src.name === 'string' && src.name ? src.name : def.name,
    waterLevel: clampNum(src.waterLevel, -500, 500, def.waterLevel),
    skyPreset:
      src.skyPreset === 'swiss-day' ||
      src.skyPreset === 'golden-alps' ||
      src.skyPreset === 'moonlit-alps' ||
      src.skyPreset === 'overcast'
        ? src.skyPreset
        : 'swiss-day',
    objects: objects.length > 0 ? objects : def.objects,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
  };
}

export function cloneMapStudioScene(scene: MapStudioScene): MapStudioScene {
  return JSON.parse(JSON.stringify(scene)) as MapStudioScene;
}

/**
 * Multi-select helper for the Workspace hierarchy & 3D raycast selection.
 */
export function applyWorkspaceSelection(
  orderedIds: string[],
  currentSelectedIds: string[],
  clickedId: string,
  mode: 'single' | 'toggle' | 'range',
  anchorId?: string | null
): { selectedIds: string[]; primaryId: string | null; anchorId: string | null } {
  if (!orderedIds.includes(clickedId)) {
    return {
      selectedIds: currentSelectedIds.filter((id) => orderedIds.includes(id)),
      primaryId: currentSelectedIds[0] ?? null,
      anchorId: anchorId ?? null,
    };
  }

  if (mode === 'single') {
    return {
      selectedIds: [clickedId],
      primaryId: clickedId,
      anchorId: clickedId,
    };
  }

  if (mode === 'toggle') {
    const exists = currentSelectedIds.includes(clickedId);
    const next = exists
      ? currentSelectedIds.filter((id) => id !== clickedId)
      : [...currentSelectedIds, clickedId];
    return {
      selectedIds: next,
      primaryId: next.length > 0 ? (exists ? next[next.length - 1] : clickedId) : null,
      anchorId: clickedId,
    };
  }

  // range select
  const effectiveAnchor =
    anchorId && orderedIds.includes(anchorId)
      ? anchorId
      : currentSelectedIds[0] && orderedIds.includes(currentSelectedIds[0])
      ? currentSelectedIds[0]
      : clickedId;
  const iA = orderedIds.indexOf(effectiveAnchor);
  const iB = orderedIds.indexOf(clickedId);
  const lo = Math.min(iA, iB);
  const hi = Math.max(iA, iB);
  const slice = orderedIds.slice(lo, hi + 1);
  return {
    selectedIds: slice,
    primaryId: clickedId,
    anchorId: effectiveAnchor,
  };
}

/**
 * Applies a transform delta (or absolute axis override) to all selected non-locked objects.
 */
export function applyBatchTransformField(
  objects: MapStudioObject[],
  selectedIds: string[],
  field: 'position' | 'rotationDeg' | 'scale',
  axis: 0 | 1 | 2,
  value: number
): MapStudioObject[] {
  const selSet = new Set(selectedIds);
  if (!Number.isFinite(value)) return objects;
  return objects.map((obj) => {
    if (!selSet.has(obj.id) || obj.locked) return obj;
    const nextVec: [number, number, number] = [...obj[field]];
    nextVec[axis] = field === 'scale' ? Math.max(0.02, Math.min(500, value)) : value;
    return {
      ...obj,
      [field]: nextVec,
    };
  });
}

/**
 * Moves global water level and updates all water objects' Y elevation in sync.
 */
export function setSceneWaterLevel(scene: MapStudioScene, waterLevel: number): MapStudioScene {
  const clamped = clampNum(waterLevel, -500, 500, scene.waterLevel);
  return {
    ...scene,
    waterLevel: clamped,
    objects: scene.objects.map((obj) =>
      obj.kind === 'water'
        ? {
            ...obj,
            position: [obj.position[0], clamped, obj.position[2]],
          }
        : obj
    ),
    updatedAt: new Date().toISOString(),
  };
}
