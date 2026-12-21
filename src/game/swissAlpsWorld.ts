import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { EnvironmentAtmosphere } from './environmentMath';
import type { MapStudioMeshAsset, MapStudioScene, MapStudioTextureAsset } from './mapStudioTypes';
import { createDefaultMapStudioScene, sunAnglesToDirection } from './mapStudioMath';
import {
  buildBufferGeometryFromBakedCsg,
  buildPrimitiveShapeGeometry,
  getPrimitiveShapeKind,
  isPrimitiveShapeAssetId,
} from './csgMath';
import { createSkidMarkRibbon } from './skidMarks';
import { createSkidSmokePool } from './skidSmoke';
import type { ParticlesQualityLevel } from './types';
import { PhVehicleAssetBank, type BuiltNpcCyclist } from './phVehicleBuilder';
import {
  buildGlbTrafficCarWithLod,
  loadTrafficCarGlbTemplates,
} from './trafficCarGlbBank';
import {
  computeSwissAlpsFoliagePlacements,
  getSwissAlpsRiverCenterX,
  getSwissAlpsRiverElevationY,
  getSwissAlpsRoadCenterX,
  getSwissAlpsRoadCurvatureRate,
  getSwissAlpsRoadDxDz,
  getSwissAlpsRoadElevationY,
  getSwissAlpsRoadGradePercent,
  getSwissAlpsRoadPitchAngle,
  getSwissAlpsRoadYawAngle,
  getSwissAlpsTerrainYWithRoad,
  selectFoliageLodTier,
  SWISS_ALPS_COURSE_END_Z,
  SWISS_ALPS_COURSE_START_Z,
  SWISS_ALPS_RIVER_OFFSET_X,
  SWISS_ALPS_RIVER_WIDTH,
  SWISS_ALPS_ROAD_HALF_WIDTH,
  SWISS_ALPS_ROAD_MAX_Z,
  SWISS_ALPS_ROAD_MIN_Z,
  SWISS_ALPS_TOTAL_HALF_ROAD,
  type SwissAlpsFoliageKind,
  type SwissAlpsFoliagePlacement,
  type SwissAlpsQuality,
} from './swissAlpsMath';
import {
  createSwissAlpsMountainMaterial,
  createSwissAlpsRoadMaterial,
} from './swissAlpsTerrainShader';
import { getSwissAlpsPolyHavenTextures } from './swissAlpsTextures';
import { loadSwissAlpsFoliageAssets, type SwissAlpsFoliageAssetSet } from './swissAlpsFoliageLoader';
import { createSwissAlpsSkyClouds, type SwissAlpsSkyCloudsHandle } from './swissAlpsSkyClouds';
import type { ProceduralTextures } from './textures';
import {
  computeLodTier,
  resolveVehicleLodThresholds,
  type LodFrameStats,
  type LodTier,
  type VehicleLodRenderOptions,
} from './lodManager';
import {
  clampLcg3LodDistance,
  clampLcg3RenderDistance,
  normalizeLcg3LodMode,
} from './lcg3OcclusionMath';
import type { Lcg3LodMode } from './types';

const CORRIDOR_CHUNK_LEN = 28;
const SKIRT_HALF_W = 285;

const RIVER_SEGS_Z = 72;
const RIVER_SPAN_BEHIND_Z = 220;
const RIVER_SPAN_AHEAD_Z = 560;

const HORIZON_HALF_W = 2250;
const HORIZON_AHEAD_Z = 1850;
const HORIZON_BEHIND_Z = 1550;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();
const _camFwd = new THREE.Vector3();

function computeSmooth01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export interface SwissAlpsNpcCyclist {
  built: BuiltNpcCyclist;
  z: number;
  laneOffsetX: number;
  baseSpeedMps: number; // + = uphill (-Z), - = downhill (+Z)
  speedMps: number;
  wheelAngle: number;
  crankAngle: number;
  bumpCooldown: number;
}

export interface SwissAlpsWorldHandle {
  mapId: 'swiss-alps';
  root: THREE.Group;
  chunks: never[];
  cars: Array<{
    group: THREE.Group;
    lod0: THREE.Group;
    lod1: THREE.Group;
    lod2: THREE.Object3D;
    shadow: THREE.Mesh;
    wheels: THREE.Mesh[];
    archetype: 'sedan' | 'suv' | 'coupe';
    z: number;
    laneOffsetX: number;
    speedMps: number;
    halfWidth: number;
    halfLength: number;
    nearMissed: boolean;
    wheelAngle: number;
  }>;
  npcCyclists: SwissAlpsNpcCyclist[];
  skyClouds: SwissAlpsSkyCloudsHandle;
  waitUntilReady: () => Promise<void>;
  getLoadProgress: () => { ready: boolean; progress01: number; status: string };
  syncCameraPosition: (camPos: THREE.Vector3, dt: number) => void;
  getLodStats?: () => LodFrameStats;
  setRenderOptions?: (
    opts: VehicleLodRenderOptions & {
      isSoftwareGl?: boolean;
      cloudsEnabled?: boolean;
      particlesQuality?: ParticlesQualityLevel;
    }
  ) => void;
  syncCameraOcclusion: (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl?: boolean
  ) => void;
  setEnvironment: (env: EnvironmentAtmosphere) => void;
  setTrafficEnabled: (enabled: boolean) => void;
  applyMapStudioScene: (
    sceneSpec: MapStudioScene,
    meshAssets?: MapStudioMeshAsset[],
    textureAssets?: MapStudioTextureAsset[]
  ) => void;
  updateAroundPlayer: (
    playerZ: number,
    dt: number,
    isPlaying: boolean,
    focusX?: number,
    focusZ?: number
  ) => void;
  resetWorld: (startZ: number, startX?: number) => void;
  spawnSkidParticle: (x: number, y: number, z: number, kickVx?: number, kickVz?: number) => void;
  addSkidMarkPoint: (x: number, y: number, z: number) => void;
  endSkidMark: () => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

interface CorridorChunk {
  startZ: number;
  roadGeo: THREE.BufferGeometry;
  roadMesh: THREE.Mesh;
  skirtGeo: THREE.BufferGeometry;
  skirtMesh: THREE.Mesh;
  guardrailGeo: THREE.BufferGeometry;
  guardrailMesh: THREE.Mesh;
}

function buildRoadChunkGeo(roadSegsZ: number): THREE.BufferGeometry {
  const vertsZ = roadSegsZ + 1;
  const positions = new Float32Array(2 * vertsZ * 3);
  const uvs = new Float32Array(2 * vertsZ * 2);
  const indices: number[] = [];

  for (let iz = 0; iz < vertsZ; iz++) {
    const v = iz / roadSegsZ;
    uvs[iz * 4 + 0] = 0;
    uvs[iz * 4 + 1] = v * 2.8;
    uvs[iz * 4 + 2] = 1;
    uvs[iz * 4 + 3] = v * 2.8;
  }
  for (let iz = 0; iz < roadSegsZ; iz++) {
    const a = iz * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildSkirtGeo(skirtCols: number, roadSegsZ: number): THREE.BufferGeometry {
  const vertsX = skirtCols + 1;
  const vertsZ = roadSegsZ + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const meta = new Float32Array(vertsX * vertsZ * 4);
  const indices: number[] = [];

  for (let iz = 0; iz < roadSegsZ; iz++) {
    for (let ix = 0; ix < skirtCols; ix++) {
      const a = iz * vertsX + ix;
      const b = a + 1;
      const c = a + vertsX;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aTerrainMeta', new THREE.BufferAttribute(meta, 4));
  geo.setIndex(indices);
  return geo;
}

function buildGuardrailGeo(roadSegsZ: number): THREE.BufferGeometry {
  const vertsZ = roadSegsZ + 1;
  const ptsPerSlice = 6;
  const positions = new Float32Array(vertsZ * ptsPerSlice * 3);
  const indices: number[] = [];
  for (let iz = 0; iz < roadSegsZ; iz++) {
    const base = iz * ptsPerSlice;
    const next = base + ptsPerSlice;
    for (let k = 0; k < ptsPerSlice - 1; k++) {
      const a = base + k;
      const b = base + k + 1;
      const c = next + k;
      const d = next + k + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function buildRiverRibbonGeo(): THREE.BufferGeometry {
  const vertsZ = RIVER_SEGS_Z + 1;
  const positions = new Float32Array(vertsZ * 2 * 3);
  const uvs = new Float32Array(vertsZ * 2 * 2);
  const indices: number[] = [];
  for (let iz = 0; iz < RIVER_SEGS_Z; iz++) {
    const a = iz * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createWaterRippleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const nx = Math.round(128 + Math.sin(x * 0.25 + y * 0.14) * 28);
        const ny = Math.round(128 + Math.cos(y * 0.28 - x * 0.12) * 28);
        ctx.fillStyle = `rgb(${nx},${ny},240)`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 18);
  tex.needsUpdate = true;
  return tex;
}

export function buildSwissAlpsWorld(
  textures: ProceduralTextures,
  quality: SwissAlpsQuality,
  options?: VehicleLodRenderOptions & { isSoftwareGl?: boolean }
): SwissAlpsWorldHandle {
  let lodMode: Lcg3LodMode = normalizeLcg3LodMode(options?.lcg3LodMode ?? 'balanced');
  let lodDistanceMeters = clampLcg3LodDistance(options?.lcg3LodDistance ?? 140);
  let renderDistanceMeters = clampLcg3RenderDistance(options?.renderDistance ?? 350);
  let occlusionCullingEnabled = options?.occlusionCulling ?? true;

  const devMem =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const cpuCores =
    typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
  const isLowEndDevice =
    Boolean(options?.isSoftwareGl) ||
    (typeof devMem === 'number' && devMem <= 4) ||
    (typeof cpuCores === 'number' && cpuCores <= 4);
  const effectiveQuality: SwissAlpsQuality = isLowEndDevice ? 'low' : quality;

  const corridorChunkCount = effectiveQuality === 'low' ? 12 : 14;
  const roadSegsZ = effectiveQuality === 'low' ? 8 : 10;
  const skirtCols =
    effectiveQuality === 'low' ? 20 : effectiveQuality === 'balanced' ? 24 : 28;
  const horizonGridX = effectiveQuality === 'low' ? 42 : 58;
  const horizonGridZ = effectiveQuality === 'low' ? 36 : 48;

  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.name = 'SwissAlpsWorldRoot';

  const sunDirTuple: [number, number, number] = [0.62, 0.68, -0.39];
  const sunDirVec = new THREE.Vector3(...sunDirTuple).normalize();

  // Sky Dome + PBR HDRI + Clouds (auto-switches to lightweight sky clouds on <=4GB/low-core devices)
  const skyClouds = createSwissAlpsSkyClouds({
    isSoftwareGl: options?.isSoftwareGl,
    isLowEnd: isLowEndDevice,
  });
  root.add(skyClouds.group);

  // Poly Haven 1024x1024 PBR Materials
  const phTextures = getSwissAlpsPolyHavenTextures();
  const roadMat = createSwissAlpsRoadMaterial({ envMapIntensity: 0.86 });

  const terrainMat = createSwissAlpsMountainMaterial({
    sunDir: sunDirVec,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.72,
  });

  const horizonTerrainMat = createSwissAlpsMountainMaterial({
    sunDir: sunDirVec,
    roughness: 0.91,
    metalness: 0.03,
    envMapIntensity: 0.74,
  });

  const guardrailMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.34,
    metalness: 0.74,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide,
  });

  disposables.push(roadMat, terrainMat, horizonTerrainMat, guardrailMat);

  // 1. High-density Rolling Gorge Corridor Chunks (road + ±285m valley + steel W-beam guardrail)
  const corridorChunks: CorridorChunk[] = [];
  const latNorms: number[] = [];
  const halfCols = Math.max(2, Math.floor(skirtCols / 2));
  const roadShoulderNorm = (SWISS_ALPS_TOTAL_HALF_ROAD + 1.0) / SKIRT_HALF_W;
  for (let ix = 0; ix <= skirtCols; ix++) {
    const step = ix - halfCols;
    if (step === 0) {
      latNorms.push(0);
    } else {
      const k = Math.abs(step);
      const s = Math.sign(step);
      if (k === 1) {
        latNorms.push(s * roadShoulderNorm);
      } else {
        const u = (k - 1) / Math.max(1, halfCols - 1);
        latNorms.push(s * (roadShoulderNorm + Math.pow(u, 1.85) * (1 - roadShoulderNorm)));
      }
    }
  }

  const wBeamProfile: ReadonlyArray<readonly [number, number]> = [
    [-0.04, 0.76],
    [0.055, 0.7],
    [-0.015, 0.62],
    [0.055, 0.54],
    [-0.04, 0.48],
    [-0.1, 0.48],
  ];

  const rowSkirtCy = new Float64Array(roadSegsZ + 1);
  const rowSkirtRiverX = new Float64Array(roadSegsZ + 1);
  const riverEdge0 = SWISS_ALPS_RIVER_WIDTH * 0.36;
  const riverEdge1 = SWISS_ALPS_RIVER_WIDTH * 0.62;

  const updateCorridorChunk = (chunk: CorridorChunk, startZ: number) => {
    chunk.startZ = startZ;
    const roadPos = chunk.roadGeo.getAttribute('position') as THREE.BufferAttribute;
    const roadUv = chunk.roadGeo.getAttribute('uv') as THREE.BufferAttribute;
    const skirtPos = chunk.skirtGeo.getAttribute('position') as THREE.BufferAttribute;
    const skirtMeta = chunk.skirtGeo.getAttribute('aTerrainMeta') as THREE.BufferAttribute;
    const railPos = chunk.guardrailGeo.getAttribute('position') as THREE.BufferAttribute;

    const chunkEndZ = startZ - CORRIDOR_CHUNK_LEN;
    const hasRoad = startZ > SWISS_ALPS_ROAD_MIN_Z && chunkEndZ < SWISS_ALPS_ROAD_MAX_Z;
    chunk.roadMesh.visible = hasRoad;
    chunk.guardrailMesh.visible = hasRoad;

    const vertsX = skirtCols + 1;
    for (let iz = 0; iz <= roadSegsZ; iz++) {
      const z = startZ - (iz / roadSegsZ) * CORRIDOR_CHUNK_LEN;
      const cx = getSwissAlpsRoadCenterX(z);
      const cy = getSwissAlpsRoadElevationY(z);
      const riverX = cx + SWISS_ALPS_RIVER_OFFSET_X + Math.sin(z * 0.011 + 0.5) * 3.5;
      rowSkirtCy[iz] = cy;
      rowSkirtRiverX[iz] = riverX;

      if (hasRoad) {
        const rz = Math.max(SWISS_ALPS_ROAD_MIN_Z, Math.min(SWISS_ALPS_ROAD_MAX_Z, z));
        const rcx = rz === z ? cx : getSwissAlpsRoadCenterX(rz);
        const rcy = rz === z ? cy : getSwissAlpsRoadElevationY(rz);
        const rdxdz = getSwissAlpsRoadDxDz(rz);
        const roadHalfX = SWISS_ALPS_ROAD_HALF_WIDTH * Math.min(1.38, Math.hypot(1, rdxdz));

        roadPos.setXYZ(iz * 2 + 0, rcx - roadHalfX, rcy, rz);
        roadPos.setXYZ(iz * 2 + 1, rcx + roadHalfX, rcy, rz);
        const uvV = (SWISS_ALPS_ROAD_MAX_Z - rz) * 0.1;
        roadUv.setXY(iz * 2 + 0, 0, uvV);
        roadUv.setXY(iz * 2 + 1, 1, uvV);

        const railX = rcx - roadHalfX - 0.52;
        const rBase = iz * 6;
        for (let k = 0; k < 6; k++) {
          railPos.setXYZ(rBase + k, railX + wBeamProfile[k][0], rcy + wBeamProfile[k][1], rz);
        }
      }

      for (let ix = 0; ix < vertsX; ix++) {
        const latOffset = latNorms[ix] * SKIRT_HALF_W;
        const sx = cx + latOffset;
        const sy = getSwissAlpsTerrainYWithRoad(sx, z, cx, cy, riverX) - 0.02;
        skirtPos.setXYZ(iz * vertsX + ix, sx, sy, z);
      }
    }

    if (hasRoad) {
      roadPos.needsUpdate = true;
      roadUv.needsUpdate = true;
      chunk.roadGeo.computeVertexNormals();
      chunk.roadGeo.computeBoundingSphere();

      railPos.needsUpdate = true;
      chunk.guardrailGeo.computeVertexNormals();
      chunk.guardrailGeo.computeBoundingSphere();
    }

    skirtPos.needsUpdate = true;
    chunk.skirtGeo.computeVertexNormals();
    const normAttr = chunk.skirtGeo.getAttribute('normal') as THREE.BufferAttribute;

    for (let iz = 0; iz <= roadSegsZ; iz++) {
      const cy = rowSkirtCy[iz];
      const riverX = rowSkirtRiverX[iz];
      for (let ix = 0; ix < vertsX; ix++) {
        const vIdx = iz * vertsX + ix;
        const sx = skirtPos.getX(vIdx);
        const sy = skirtPos.getY(vIdx);
        const absLat = Math.abs(latNorms[ix] * SKIRT_HALF_W);
        const wetBedMask = 1 - computeSmooth01(riverEdge0, riverEdge1, Math.abs(sx - riverX));
        const ny = normAttr.getY(vIdx);
        const relY = sy - cy;
        const gorgeAo = Math.max(
          0.55,
          Math.min(1, 0.72 + 0.28 * ny - (relY < -7 ? 0.08 : 0))
        );
        skirtMeta.setXYZW(vIdx, relY, absLat, wetBedMask, gorgeAo);
      }
    }

    skirtMeta.needsUpdate = true;
    chunk.skirtGeo.computeBoundingSphere();
  };

  for (let i = 0; i < corridorChunkCount; i++) {
    const roadGeo = buildRoadChunkGeo(roadSegsZ);
    const skirtGeo = buildSkirtGeo(skirtCols, roadSegsZ);
    const guardrailGeo = buildGuardrailGeo(roadSegsZ);
    disposables.push(roadGeo, skirtGeo, guardrailGeo);

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = !isLowEndDevice;
    roadMesh.frustumCulled = false;

    const skirtMesh = new THREE.Mesh(skirtGeo, terrainMat);
    skirtMesh.receiveShadow = !isLowEndDevice;
    skirtMesh.frustumCulled = false;

    const guardrailMesh = new THREE.Mesh(guardrailGeo, guardrailMat);
    guardrailMesh.receiveShadow = false;
    guardrailMesh.frustumCulled = false;

    root.add(skirtMesh, roadMesh, guardrailMesh);
    corridorChunks.push({
      startZ: 0,
      roadGeo,
      roadMesh,
      skirtGeo,
      skirtMesh,
      guardrailGeo,
      guardrailMesh,
    });
  }

  // 2. Surrounding Alpine Massif Mesh (wide valley + 360° distant mountain peaks)
  const horizonGeo = (() => {
    const vx = horizonGridX + 1;
    const vz = horizonGridZ + 1;
    const positions = new Float32Array(vx * vz * 3);
    const meta = new Float32Array(vx * vz * 4);
    const indices: number[] = [];
    for (let iz = 0; iz < horizonGridZ; iz++) {
      for (let ix = 0; ix < horizonGridX; ix++) {
        const a = iz * vx + ix;
        const b = a + 1;
        const c = a + vx;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aTerrainMeta', new THREE.BufferAttribute(meta, 4));
    geo.setIndex(indices);
    return geo;
  })();
  disposables.push(horizonGeo);

  const horizonMesh = new THREE.Mesh(horizonGeo, horizonTerrainMat);
  horizonMesh.frustumCulled = false;
  horizonMesh.receiveShadow = false;
  horizonMesh.castShadow = false;
  root.add(horizonMesh);

  const rowHorizonRoadY = new Float64Array(horizonGridZ + 1);
  const rowHorizonRiverX = new Float64Array(horizonGridZ + 1);
  let lastHorizonSnapZ = Number.NaN;
  const rebuildHorizonMassifAround = (centerZ: number, force = false) => {
    const snapZ = Math.round(centerZ / 260) * 260;
    if (!force && snapZ === lastHorizonSnapZ) return;
    lastHorizonSnapZ = snapZ;

    const posAttr = horizonGeo.getAttribute('position') as THREE.BufferAttribute;
    const metaAttr = horizonGeo.getAttribute('aTerrainMeta') as THREE.BufferAttribute;
    const vx = horizonGridX + 1;

    for (let iz = 0; iz <= horizonGridZ; iz++) {
      const tz = iz / horizonGridZ;
      const z = snapZ + HORIZON_BEHIND_Z - tz * (HORIZON_BEHIND_Z + HORIZON_AHEAD_Z);
      const roadX = getSwissAlpsRoadCenterX(z);
      const roadY = getSwissAlpsRoadElevationY(z);
      const riverX = roadX + SWISS_ALPS_RIVER_OFFSET_X + Math.sin(z * 0.011 + 0.5) * 3.5;
      rowHorizonRoadY[iz] = roadY;
      rowHorizonRiverX[iz] = riverX;

      for (let ix = 0; ix <= horizonGridX; ix++) {
        const tx = (ix / horizonGridX) * 2 - 1;
        const latSign = Math.sign(tx);
        const latMag = Math.pow(Math.abs(tx), 1.52) * HORIZON_HALF_W;
        const dx = latSign * latMag;
        const x = roadX + dx;
        let y = getSwissAlpsTerrainYWithRoad(x, z, roadX, roadY, riverX);

        // Tuck outer horizon grid neatly beneath active high-res corridor skirt
        if (Math.abs(dx) < SKIRT_HALF_W * 0.92 && Math.abs(z - centerZ) < 195) {
          y -= 3.2;
        } else {
          y -= 0.16;
        }

        const idx = iz * vx + ix;
        posAttr.setXYZ(idx, x, y, z);
      }
    }

    posAttr.needsUpdate = true;
    horizonGeo.computeVertexNormals();
    const normAttr = horizonGeo.getAttribute('normal') as THREE.BufferAttribute;

    for (let iz = 0; iz <= horizonGridZ; iz++) {
      const roadY = rowHorizonRoadY[iz];
      const riverX = rowHorizonRiverX[iz];
      for (let ix = 0; ix <= horizonGridX; ix++) {
        const idx = iz * vx + ix;
        const x = posAttr.getX(idx);
        const y = posAttr.getY(idx);
        const tx = (ix / horizonGridX) * 2 - 1;
        const absDx = Math.pow(Math.abs(tx), 1.52) * HORIZON_HALF_W;
        const wetBedMask = 1 - computeSmooth01(riverEdge0, riverEdge1, Math.abs(x - riverX));
        const ny = normAttr.getY(idx);
        const relY = y - roadY;
        const gorgeAo = Math.max(
          0.55,
          Math.min(1, 0.72 + 0.28 * ny - (relY < -7 ? 0.08 : 0))
        );
        metaAttr.setXYZW(idx, relY, absDx, wetBedMask, gorgeAo);
      }
    }

    metaAttr.needsUpdate = true;
    horizonGeo.computeBoundingSphere();
  };

  // 3. Terrain-Following Sloped Reuss River Ribbon nested inside -X riverbed channel
  const waterRippleTex = createWaterRippleTexture();
  disposables.push(waterRippleTex);
  const waterGeo = buildRiverRibbonGeo();
  const waterMat: THREE.Material =
    effectiveQuality === 'low'
      ? new THREE.MeshStandardMaterial({
          color: 0x1e7e8c,
          roughness: 0.16,
          metalness: 0.12,
          normalMap: waterRippleTex,
          normalScale: new THREE.Vector2(0.42, 0.42),
          transparent: true,
          opacity: 0.88,
          envMapIntensity: 1.05,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x1e7e8c,
          roughness: 0.14,
          metalness: 0.08,
          reflectivity: 0.9,
          clearcoat: 0.85,
          clearcoatRoughness: 0.16,
          normalMap: waterRippleTex,
          normalScale: new THREE.Vector2(0.45, 0.45),
          transparent: true,
          opacity: 0.88,
          envMapIntensity: 1.25,
          side: THREE.DoubleSide,
        });
  disposables.push(waterGeo, waterMat);
  const glacialLakeMesh = new THREE.Mesh(waterGeo, waterMat);
  glacialLakeMesh.frustumCulled = false;
  glacialLakeMesh.receiveShadow = false;
  root.add(glacialLakeMesh);
  let studioWaterLevelOverride: number | null = null;
  let lastRiverSnapZ = Number.NaN;

  const rebuildRiverRibbonAround = (centerZ: number, force = false) => {
    const snapZ = Math.round(centerZ / 24) * 24;
    if (!force && snapZ === lastRiverSnapZ) return;
    lastRiverSnapZ = snapZ;

    const posAttr = waterGeo.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = waterGeo.getAttribute('uv') as THREE.BufferAttribute;
    const totalLen = RIVER_SPAN_BEHIND_Z + RIVER_SPAN_AHEAD_Z;
    const halfSpanX = SWISS_ALPS_RIVER_WIDTH * 0.62;

    for (let iz = 0; iz <= RIVER_SEGS_Z; iz++) {
      const tz = iz / RIVER_SEGS_Z;
      const z = snapZ + RIVER_SPAN_BEHIND_Z - tz * totalLen;
      const rx = getSwissAlpsRiverCenterX(z);
      const ry =
        studioWaterLevelOverride !== null
          ? studioWaterLevelOverride
          : getSwissAlpsRiverElevationY(z);
      posAttr.setXYZ(iz * 2 + 0, rx - halfSpanX, ry, z);
      posAttr.setXYZ(iz * 2 + 1, rx + halfSpanX, ry, z);
      const v = z * 0.035;
      uvAttr.setXY(iz * 2 + 0, 0, v);
      uvAttr.setXY(iz * 2 + 1, 1, v);
    }

    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    waterGeo.computeVertexNormals();
    waterGeo.computeBoundingSphere();
  };

  // 4. Steel Guardrail I-Posts (`InstancedMesh`) + Swiss Black/White Delineator Posts (`Leitpfosten`)
  const RAIL_POST_COUNT = 128;
  const railPostGeo = new THREE.BoxGeometry(0.09, 0.82, 0.07);
  railPostGeo.translate(0, 0.41, 0);
  const railPostMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.42,
    metalness: 0.68,
    envMapIntensity: 1.0,
  });
  disposables.push(railPostGeo, railPostMat);
  const guardrailPosts = new THREE.InstancedMesh(railPostGeo, railPostMat, RAIL_POST_COUNT);
  guardrailPosts.frustumCulled = false;
  root.add(guardrailPosts);

  const DELINEATOR_COUNT = 72;
  const delBodyGeo = new THREE.BoxGeometry(0.11, 0.92, 0.06);
  delBodyGeo.translate(0, 0.46, 0);
  const delBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.36 });
  const delBandGeo = new THREE.BoxGeometry(0.116, 0.24, 0.068);
  delBandGeo.translate(0, 0.72, 0);
  const delBandMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.62 });
  const delRefGeo = new THREE.CircleGeometry(0.028, 8);
  delRefGeo.translate(0, 0.72, 0.036);
  const delRefMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  disposables.push(delBodyGeo, delBodyMat, delBandGeo, delBandMat, delRefGeo, delRefMat);

  const delBodyInst = new THREE.InstancedMesh(delBodyGeo, delBodyMat, DELINEATOR_COUNT);
  const delBandInst = new THREE.InstancedMesh(delBandGeo, delBandMat, DELINEATOR_COUNT);
  const delRefInst = new THREE.InstancedMesh(delRefGeo, delRefMat, DELINEATOR_COUNT);
  delBodyInst.frustumCulled = false;
  delBandInst.frustumCulled = false;
  delRefInst.frustumCulled = false;
  root.add(delBodyInst, delBandInst, delRefInst);

  // 5. Open-World Scenic Coordinate Arches (no blocking barriers!)
  const buildPassBannerTexture = (topText: string, bottomText: string, accentHex: string) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, 512, 12);
      ctx.fillRect(0, 116, 512, 12);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(topText, 256, 58);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 22px monospace';
      ctx.fillText(bottomText, 256, 94);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    disposables.push(tex);
    return tex;
  };

  const gatePostGeo = new THREE.BoxGeometry(0.26, 4.8, 0.26);
  gatePostGeo.translate(0, 2.4, 0);
  const gatePostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.55 });
  const gateBeamGeo = new THREE.BoxGeometry(SWISS_ALPS_ROAD_HALF_WIDTH * 2 + 0.9, 1.05, 0.22);
  const gateLineGeo = new THREE.PlaneGeometry(SWISS_ALPS_ROAD_HALF_WIDTH * 2, 0.95);
  gateLineGeo.rotateX(-Math.PI / 2);
  disposables.push(gatePostGeo, gatePostMat, gateBeamGeo, gateLineGeo);

  const placeGateAtZ = (zPos: number, topText: string, coordText: string, accentHex: string, lineColorHex: number) => {
    const grp = new THREE.Group();
    const cx = getSwissAlpsRoadCenterX(zPos);
    const cy = getSwissAlpsRoadElevationY(zPos);
    const yaw = getSwissAlpsRoadYawAngle(zPos);
    const halfW = SWISS_ALPS_ROAD_HALF_WIDTH + 0.45;

    grp.position.set(cx, cy, zPos);
    grp.rotation.y = -yaw;

    const pL = new THREE.Mesh(gatePostGeo, gatePostMat);
    pL.position.x = -halfW - 0.15;
    const pR = new THREE.Mesh(gatePostGeo, gatePostMat);
    pR.position.x = halfW + 0.15;

    const bannerMat = new THREE.MeshStandardMaterial({
      map: buildPassBannerTexture(topText, coordText, accentHex),
      roughness: 0.45,
      metalness: 0.1,
    });
    const lineMat = new THREE.MeshBasicMaterial({ color: lineColorHex });
    disposables.push(bannerMat, lineMat);

    const beam = new THREE.Mesh(gateBeamGeo, bannerMat);
    beam.position.y = 4.35;
    const stripe = new THREE.Mesh(gateLineGeo, lineMat);
    stripe.position.y = 0.03;

    grp.add(pL, pR, beam, stripe);
    root.add(grp);
  };

  placeGateAtZ(
    SWISS_ALPS_COURSE_START_Z,
    'GÖSCHENEN · 1,135M',
    '46.6152837°N, 8.5710536°E',
    '#22c55e',
    0xf8fafc
  );
  placeGateAtZ(
    SWISS_ALPS_COURSE_END_Z,
    'SCHÖLLENEN · 1,383M',
    '46.5969138°N, 8.5628433°E',
    '#f59e0b',
    0xfbbf24
  );

  // 6. High-Density MediaFire Foliage Asset Pools with True LOD0..LOD3 + Baked Shadow Discs
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'SwissAlpsFoliageLODs';
  root.add(foliageGroup);

  const FOLIAGE_WINDOW_SPAN = effectiveQuality === 'low' ? 500 : 660;
  let foliagePlacements: SwissAlpsFoliagePlacement[] = computeSwissAlpsFoliagePlacements(
    0,
    FOLIAGE_WINDOW_SPAN,
    effectiveQuality
  );
  let lastFoliageCenterZ = 0;

  let loadedAssets: SwissAlpsFoliageAssetSet | null = null;
  let foliageReady = false;

  const instancedPools = new Map<string, THREE.InstancedMesh[]>();
  const shadowCapacity = Math.min(800, Math.max(420, foliagePlacements.length + 120));
  const fallbackShadowGeo = new THREE.PlaneGeometry(2, 2);
  fallbackShadowGeo.rotateX(-Math.PI / 2);
  const fallbackShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposables.push(fallbackShadowGeo, fallbackShadowMat);
  const bakedShadowInst = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>(
    fallbackShadowGeo,
    fallbackShadowMat,
    shadowCapacity
  );
  bakedShadowInst.frustumCulled = false;
  bakedShadowInst.renderOrder = 1;
  foliageGroup.add(bakedShadowInst);

  const rebuildFoliageInstancedPools = (assets: SwissAlpsFoliageAssetSet) => {
    bakedShadowInst.geometry = assets.shadowDiscGeo;
    bakedShadowInst.material = assets.shadowDiscMat;

    for (const meshes of instancedPools.values()) {
      for (const m of meshes) {
        foliageGroup.remove(m);
        m.dispose();
      }
    }
    instancedPools.clear();

    const maxPerBucket = Math.max(140, Math.ceil(foliagePlacements.length * 0.25));
    const kinds = Object.keys(assets.variants) as SwissAlpsFoliageKind[];
    for (const kind of kinds) {
      const lodList = assets.variants[kind];
      for (let lod = 0; lod < lodList.length; lod++) {
        if (effectiveQuality === 'low' && lod === 0) continue;
        const parts = lodList[lod];
        const bucketKey = `${kind}|${lod}`;
        const bucketMeshes: THREE.InstancedMesh[] = [];
        for (const part of parts) {
          const im = new THREE.InstancedMesh(part.geometry, part.material, maxPerBucket);
          im.castShadow = false;
          im.receiveShadow = false;
          im.frustumCulled = false;
          im.visible = false;
          im.count = 0;
          foliageGroup.add(im);
          bucketMeshes.push(im);
        }
        instancedPools.set(bucketKey, bucketMeshes);
      }
    }
  };

  let lastFoliageSyncCamZ = Number.NaN;
  let lastFoliageSyncCamX = Number.NaN;
  let lastFoliageSyncFwdX = 0;
  let lastFoliageSyncFwdZ = -1;
  let lastPlayerZ = 0;
  let lastCamX = 0;
  let lastCamZ = 0;
  let lastCamFwdX = 0;
  let lastCamFwdZ = -1;
  const bucketCursorMap = new Map<string, number>();

  const syncFoliageMatrices = (
    playerZ: number,
    camZ: number,
    force = false,
    camX = getSwissAlpsRoadCenterX(camZ),
    camFwdX = 0,
    camFwdZ = -1
  ) => {
    const windowShifted = Math.abs(playerZ - lastFoliageCenterZ) > 95;
    const turnedEnough =
      camFwdX * lastFoliageSyncFwdX + camFwdZ * lastFoliageSyncFwdZ < 0.96;
    if (
      !force &&
      !windowShifted &&
      !turnedEnough &&
      !Number.isNaN(lastFoliageSyncCamZ) &&
      Math.abs(camZ - lastFoliageSyncCamZ) < 4.0 &&
      Math.abs(camX - lastFoliageSyncCamX) < 4.0
    ) {
      return;
    }
    lastFoliageSyncCamZ = camZ;
    lastFoliageSyncCamX = camX;
    lastFoliageSyncFwdX = camFwdX;
    lastFoliageSyncFwdZ = camFwdZ;

    if (windowShifted) {
      lastFoliageCenterZ = playerZ;
      foliagePlacements = computeSwissAlpsFoliagePlacements(
        playerZ,
        FOLIAGE_WINDOW_SPAN,
        effectiveQuality
      );
    }

    let shadowCount = 0;

    if (!loadedAssets) {
      bakedShadowInst.count = 0;
      bakedShadowInst.visible = false;
      return;
    }

    bucketCursorMap.clear();
    for (const k of instancedPools.keys()) bucketCursorMap.set(k, 0);

    const maxDist =
      effectiveQuality === 'low'
        ? 245
        : effectiveQuality === 'balanced'
          ? 345
          : 465;
    const maxDistSq = maxDist * maxDist;
    const shadowMaxDistSq = effectiveQuality === 'high' ? 72 * 72 : 52 * 52;

    for (let i = 0; i < foliagePlacements.length; i++) {
      const p = foliagePlacements[i];
      const dz = p.z - camZ;
      if (Math.abs(dz) > maxDist) continue;
      const dx = p.x - camX;
      if (Math.abs(dx) > maxDist) continue;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxDistSq) continue;
      if (
        distSq > 34 * 34 &&
        dx * camFwdX + dz * camFwdZ < -Math.sqrt(distSq) * 0.2
      ) {
        continue;
      }
      const lodTier = selectFoliageLodTier(distSq, effectiveQuality, isLowEndDevice);
      if (lodTier < 0) continue;

      const bucketKey = `${p.kind}|${lodTier}`;
      const bucketMeshes = instancedPools.get(bucketKey);
      if (!bucketMeshes || bucketMeshes.length === 0) continue;
      const idx = bucketCursorMap.get(bucketKey) ?? 0;
      if (idx >= bucketMeshes[0].instanceMatrix.count) continue;

      _pos.set(p.x, p.y, p.z);
      _quat.setFromAxisAngle(_up, p.yawRad);
      _scale.setScalar(p.scale);
      _mat.compose(_pos, _quat, _scale);

      for (let mIdx = 0; mIdx < bucketMeshes.length; mIdx++) {
        bucketMeshes[mIdx].setMatrixAt(idx, _mat);
      }
      bucketCursorMap.set(bucketKey, idx + 1);

      if (
        shadowCount < shadowCapacity &&
        distSq <= shadowMaxDistSq &&
        lodTier <= 2
      ) {
        _pos.set(p.x + 0.72, p.y + 0.24, p.z - 0.45);
        _quat.identity();
        _scale.set(p.shadowRadius, 1, p.shadowRadius * 1.18);
        _mat.compose(_pos, _quat, _scale);
        bakedShadowInst.setMatrixAt(shadowCount++, _mat);
      }
    }

    for (const [bucketKey, meshes] of instancedPools.entries()) {
      const count = bucketCursorMap.get(bucketKey) ?? 0;
      for (const im of meshes) {
        im.count = count;
        im.visible = count > 0;
        if (count > 0) {
          im.instanceMatrix.needsUpdate = true;
        }
      }
    }
    bakedShadowInst.count = shadowCount;
    bakedShadowInst.visible = shadowCount > 0;
    if (shadowCount > 0) {
      bakedShadowInst.instanceMatrix.needsUpdate = true;
    }
  };

  let disposed = false;
  const foliageLoadPromise = loadSwissAlpsFoliageAssets()
    .then((assets) => {
      if (disposed) return;
      loadedAssets = assets;
      foliageReady = true;
      rebuildFoliageInstancedPools(assets);
      syncFoliageMatrices(lastFoliageCenterZ, lastFoliageCenterZ, true);
    })
    .catch(() => {
      foliageReady = true;
    });

  // 7. Removable Alpine Pass Traffic Cars (MediaFire GLB non-bus cars with car-only 3-tier LOD)
  const carGlbLoadPromise = loadTrafficCarGlbTemplates();
  const carCount = 10;
  const carColors = [0xdc2626, 0xf8fafc, 0x2563eb, 0x334155, 0x059669, 0xd97706];
  const cars: SwissAlpsWorldHandle['cars'] = [];
  for (let i = 0; i < carCount; i++) {
    const isSouthbound = i % 2 === 0; // southbound = -Z (Start -> End), northbound = +Z (End -> Start)
    const archetypes = ['sedan', 'suv', 'coupe'] as const;
    const arch = archetypes[i % archetypes.length];
    const carRecord: SwissAlpsWorldHandle['cars'][number] = {
      group: new THREE.Group(),
      lod0: new THREE.Group(),
      lod1: new THREE.Group(),
      lod2: new THREE.Group(),
      shadow: new THREE.Mesh(),
      wheels: [],
      archetype: arch,
      z: -95 - i * 42,
      laneOffsetX: isSouthbound ? 2.0 : -2.0,
      speedMps: isSouthbound ? 12 + (i % 3) * 1.4 : -(13 + (i % 3) * 1.5),
      halfWidth: 0.9,
      halfLength: 2.15,
      nearMissed: false,
      wheelAngle: 0,
    };
    const builtCar = buildGlbTrafficCarWithLod({
      category: arch,
      variantIndex: i,
      fallbackColorHex: carColors[i % carColors.length],
      contactShadowMap: textures.contactShadowMap,
      onBoundsUpdated: (dims) => {
        carRecord.halfWidth = dims.halfWidth;
        carRecord.halfLength = dims.halfLength;
      },
    });
    disposables.push(builtCar);
    carRecord.group = builtCar.group;
    carRecord.lod0 = builtCar.lod0;
    carRecord.lod1 = builtCar.lod1;
    carRecord.lod2 = builtCar.lod2;
    carRecord.shadow = builtCar.shadow;
    carRecord.wheels = builtCar.wheels;
    carRecord.halfWidth = builtCar.halfWidth;
    carRecord.halfLength = builtCar.halfLength;
    root.add(builtCar.group);
    cars.push(carRecord);
  }
  const carLodTiers: LodTier[] = cars.map(() => 0);
  const carLodStats: LodFrameStats = {
    lod0: cars.length,
    lod1: 0,
    lod2: 0,
    culled: 0,
    total: cars.length,
    adaptiveScale: 1.0,
  };

  let userCloudsEnabled = true;

  const setRenderOptions = (
    opts: VehicleLodRenderOptions & {
      isSoftwareGl?: boolean;
      cloudsEnabled?: boolean;
      particlesQuality?: ParticlesQualityLevel;
    }
  ) => {
    if (opts.lcg3LodMode !== undefined) {
      lodMode = normalizeLcg3LodMode(opts.lcg3LodMode);
    }
    if (opts.lcg3LodDistance !== undefined) {
      lodDistanceMeters = clampLcg3LodDistance(opts.lcg3LodDistance);
    }
    if (opts.renderDistance !== undefined) {
      renderDistanceMeters = clampLcg3RenderDistance(opts.renderDistance);
    }
    if (opts.occlusionCulling !== undefined) {
      occlusionCullingEnabled = Boolean(opts.occlusionCulling);
    }
    if (opts.cloudsEnabled !== undefined) {
      userCloudsEnabled = Boolean(opts.cloudsEnabled);
      const studioClouds =
        customSceneRef.objects.find((o) => o.kind === 'effects')?.effectsProps?.cloudsEnabled ?? true;
      skyClouds.update(0, _pos, { cloudsEnabled: userCloudsEnabled && studioClouds });
    }
    if (opts.particlesQuality) {
      skidSmoke.setQuality(opts.particlesQuality);
    }
  };

  const positionCar = (car: SwissAlpsWorldHandle['cars'][number]) => {
    const rx = getSwissAlpsRoadCenterX(car.z);
    const ry = getSwissAlpsRoadElevationY(car.z);
    const yaw = getSwissAlpsRoadYawAngle(car.z);
    const pitch = getSwissAlpsRoadPitchAngle(car.z);
    const isNorthbound = car.speedMps < 0;
    car.group.position.set(rx + car.laneOffsetX, ry, car.z);
    car.group.rotation.set(
      isNorthbound ? -pitch : pitch,
      yaw + (isNorthbound ? Math.PI : 0),
      0,
      'YXZ'
    );
  };

  // 8. Other Bikers on the Road (NPC Cyclists riding in both directions — stay active even when traffic is hidden)
  const vehicleAssetBank = new PhVehicleAssetBank(textures);
  disposables.push(vehicleAssetBank);

  const npcFramePalette = [
    0xef4444, 0x22c55e, 0x3b82f6, 0xf59e0b, 0x14b8a6, 0xeab308,
    0xec4899, 0xf8fafc, 0x6366f1, 0xf97316, 0x84cc16, 0x06b6d4,
  ];
  const npcJerseyPalette = [
    0x1e293b, 0xdc2626, 0x0284c7, 0x16a34a, 0xd97706, 0x7c3aed,
    0x0f766e, 0xbe123c, 0x334155, 0x2563eb, 0xca8a04, 0x059669,
  ];

  const npcCyclists: SwissAlpsNpcCyclist[] = Array.from({ length: 12 }, (_, idx) => {
    const kind: 'mtb' | 'fixie' = idx % 3 === 0 ? 'mtb' : 'fixie';
    const built = vehicleAssetBank.buildNpcCyclist(
      kind,
      npcFramePalette[idx % npcFramePalette.length],
      npcJerseyPalette[idx % npcJerseyPalette.length]
    );
    root.add(built.group);
    const climbsNorthToSouth = idx % 2 === 0; // + = climbing -Z; - = descending +Z
    const baseSpeed = climbsNorthToSouth
      ? 5.6 + (idx % 4) * 0.75
      : -(10.8 + (idx % 4) * 1.15);
    return {
      built,
      z: -16 - idx * 34,
      laneOffsetX: climbsNorthToSouth ? 2.75 + (idx % 2) * 0.5 : -(2.75 + (idx % 2) * 0.5),
      baseSpeedMps: baseSpeed,
      speedMps: baseSpeed,
      wheelAngle: idx * 0.7,
      crankAngle: idx * 0.9,
      bumpCooldown: 0,
    };
  });

  const positionNpcCyclist = (npc: SwissAlpsNpcCyclist, camZ: number) => {
    const rx = getSwissAlpsRoadCenterX(npc.z);
    const ry = getSwissAlpsRoadElevationY(npc.z);
    const yaw = getSwissAlpsRoadYawAngle(npc.z);
    const pitch = getSwissAlpsRoadPitchAngle(npc.z);
    const isDescending = npc.baseSpeedMps < 0;
    const curveLean = THREE.MathUtils.clamp(
      getSwissAlpsRoadCurvatureRate(npc.z) * npc.speedMps * 1.6,
      -0.28,
      0.28
    );

    npc.built.group.position.set(rx + npc.laneOffsetX, ry, npc.z);
    npc.built.group.rotation.set(
      isDescending ? -pitch : pitch,
      yaw + (isDescending ? Math.PI : 0),
      curveLean,
      'YXZ'
    );

    const dist = Math.abs(npc.z - camZ);
    const useLod2 = dist > 175;
    const useLod1 = !useLod2 && dist > 68;
    npc.built.lod0.visible = !useLod1 && !useLod2;
    npc.built.lod1.visible = useLod1;
    npc.built.lod2.visible = useLod2;
  };

  // 9. Detailed Volumetric Skid Smoke & World-Anchored Tire Skid Ribbon
  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  root.add(skidSmoke.mesh);

  const skidRibbon = createSkidMarkRibbon(disposables);
  root.add(skidRibbon.mesh);

  // 10. Custom Studio Scene Overlay Group
  const customStudioGroup = new THREE.Group();
  customStudioGroup.name = 'SwissAlpsCustomStudioLayer';
  root.add(customStudioGroup);
  const customGlbLoader = new GLTFLoader();
  const customObjLoader = new OBJLoader();
  let customSceneRef: MapStudioScene = createDefaultMapStudioScene('swiss-alps');

  const clearCustomStudioGroup = () => {
    while (customStudioGroup.children.length > 0) {
      const child = customStudioGroup.children[0];
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m?.dispose();
        }
      });
      customStudioGroup.remove(child);
    }
  };

  const applyMapStudioScene = (
    sceneSpec: MapStudioScene,
    meshAssets: MapStudioMeshAsset[] = [],
    textureAssets: MapStudioTextureAsset[] = []
  ) => {
    customSceneRef = sceneSpec;
    studioWaterLevelOverride =
      typeof sceneSpec.waterLevel === 'number' &&
      Math.abs(sceneSpec.waterLevel - getSwissAlpsRiverElevationY(0)) < 15
        ? sceneSpec.waterLevel
        : null;
    clearCustomStudioGroup();
    rebuildRiverRibbonAround(lastRiverSnapZ || 0, true);

    const texLoader = new THREE.TextureLoader();
    const resolveStudioTex = (texId: string | null | undefined, isData = false) => {
      if (!texId) return null;
      const tAsset = textureAssets.find((t) => t.id === texId);
      const url = tAsset?.payloadUrl || tAsset?.dataUri;
      if (!url) return null;
      const tex = texLoader.load(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      return tex;
    };

    for (const obj of sceneSpec.objects) {
      if (!obj.visible) continue;

      if (obj.kind === 'effects' && obj.effectsProps) {
        const sunObj = sceneSpec.objects.find(
          (o) => o.kind === 'light' && o.lightProps?.lightType === 'sun'
        );
        const sunDirVal = sunObj?.lightProps
          ? sunAnglesToDirection(sunObj.lightProps.azimuthDeg, sunObj.lightProps.elevationDeg)
          : [0.62, 0.68, -0.39];
        sunDirVec.set(sunDirVal[0], sunDirVal[1], sunDirVal[2]).normalize();
        if (terrainMat.userData.uSunDir) terrainMat.userData.uSunDir.value.copy(sunDirVec);
        if (horizonTerrainMat.userData.uSunDir) horizonTerrainMat.userData.uSunDir.value.copy(sunDirVec);
        skyClouds.update(0, new THREE.Vector3(), {
          skyPreset: sceneSpec.skyPreset,
          sunDir: sunDirVec,
          cloudsEnabled: userCloudsEnabled && obj.effectsProps.cloudsEnabled,
          cloudCoverage: obj.effectsProps.cloudCoverage,
          cloudDensity: obj.effectsProps.cloudDensity,
          cloudAltitude: obj.effectsProps.cloudAltitude,
          cloudSpeed: obj.effectsProps.cloudSpeed,
        });
      }

      if (obj.kind === 'light' && obj.lightProps && obj.lightProps.lightType !== 'sun') {
        if (obj.lightProps.lightType === 'point') {
          const pl = new THREE.PointLight(
            obj.lightProps.colorHex,
            obj.lightProps.intensity,
            obj.lightProps.distance,
            obj.lightProps.decay
          );
          pl.position.set(...obj.position);
          customStudioGroup.add(pl);
        } else {
          const dl = new THREE.DirectionalLight(
            obj.lightProps.colorHex,
            obj.lightProps.intensity
          );
          dl.position.set(...obj.position);
          customStudioGroup.add(dl);
        }
      }

      if (obj.kind === 'water' && obj.waterProps && obj.id !== 'obj-water-lake') {
        const wg = new THREE.PlaneGeometry(obj.waterProps.sizeX, obj.waterProps.sizeZ);
        wg.rotateX(-Math.PI / 2);
        const wm = new THREE.MeshPhysicalMaterial({
          color: obj.waterProps.colorHex,
          roughness: obj.waterProps.roughness,
          reflectivity: obj.waterProps.reflectivity,
          transparent: true,
          opacity: obj.waterProps.opacity,
          normalMap: waterRippleTex,
        });
        const wMesh = new THREE.Mesh(wg, wm);
        wMesh.position.set(...obj.position);
        wMesh.rotation.set(
          THREE.MathUtils.degToRad(obj.rotationDeg[0]),
          THREE.MathUtils.degToRad(obj.rotationDeg[1]),
          THREE.MathUtils.degToRad(obj.rotationDeg[2])
        );
        customStudioGroup.add(wMesh);
      }

      if (obj.kind === 'mesh' && obj.meshProps) {
        const mp = obj.meshProps;
        if (mp.isNegated) continue;

        const isDefaultProp = obj.id === 'obj-fir-hero-1' || obj.id === 'obj-chalet-1';
        const asset = meshAssets.find((a) => a.id === mp.assetId);
        const holder = new THREE.Group();
        holder.position.set(...obj.position);
        holder.rotation.set(
          THREE.MathUtils.degToRad(obj.rotationDeg[0]),
          THREE.MathUtils.degToRad(obj.rotationDeg[1]),
          THREE.MathUtils.degToRad(obj.rotationDeg[2])
        );
        holder.scale.set(...obj.scale);
        customStudioGroup.add(holder);

        const buildStdMat = () => {
          const mapTex = resolveStudioTex(mp.textureSlots.mapId, false);
          const normTex = resolveStudioTex(mp.textureSlots.normalMapId, true);
          const roughTex = resolveStudioTex(mp.textureSlots.roughnessMapId, true);
          const metalTex = resolveStudioTex(mp.textureSlots.metalnessMapId, true);
          const aoTex = resolveStudioTex(mp.textureSlots.aoMapId, true);
          [mapTex, normTex, roughTex, metalTex, aoTex].forEach((t) => {
            if (t) t.repeat.set(mp.uvRepeat[0], mp.uvRepeat[1]);
          });
          return new THREE.MeshStandardMaterial({
            color: mp.colorHex,
            roughness: mp.roughness,
            metalness: mp.metalness,
            emissive: mp.emissiveHex,
            emissiveIntensity: mp.emissiveIntensity,
            opacity: mp.opacity,
            transparent: mp.opacity < 0.99,
            map: mapTex,
            normalMap: normTex,
            roughnessMap: roughTex,
            metalnessMap: metalTex,
            aoMap: aoTex,
          });
        };

        const primKind = getPrimitiveShapeKind(mp.assetId);
        if (mp.csgBaked && mp.csgBaked.positions.length >= 9) {
          const csgMesh = new THREE.Mesh(buildBufferGeometryFromBakedCsg(mp.csgBaked), buildStdMat());
          csgMesh.receiveShadow = true;
          holder.add(csgMesh);
        } else if (primKind || isPrimitiveShapeAssetId(mp.assetId)) {
          const primMesh = new THREE.Mesh(
            buildPrimitiveShapeGeometry(primKind ?? 'block'),
            buildStdMat()
          );
          primMesh.receiveShadow = true;
          holder.add(primMesh);
        } else if (
          (asset?.sourceKind === 'imported' || asset?.sourceKind === 'polyhaven') &&
          (asset.payloadUrl || asset.payloadData)
        ) {
          const urlOrData =
            asset.payloadUrl ||
            (asset.format === 'glb'
              ? `data:model/gltf-binary;base64,${asset.payloadData}`
              : undefined);
          if (urlOrData && (asset.format === 'glb' || asset.format === 'gltf')) {
            customGlbLoader.load(urlOrData, (gltf) => {
              gltf.scene.traverse((c) => {
                if (c instanceof THREE.Mesh) c.castShadow = false;
              });
              holder.add(gltf.scene);
            });
          } else if (asset.format === 'obj' && asset.payloadData) {
            const parsed = customObjLoader.parse(asset.payloadData);
            holder.add(parsed);
          }
        } else if (mp.assetId === 'builtin:alpine-chalet') {
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(5.8, 3.2, 4.4),
            new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
          );
          base.position.y = 1.6;
          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(4.6, 2.2, 4),
            new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 })
          );
          roof.rotation.y = Math.PI * 0.25;
          roof.position.y = 4.2;
          holder.add(base, roof);
        } else if (!isDefaultProp) {
          const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 1), buildStdMat());
          mesh.position.y = 0.8;
          holder.add(mesh);
        }
      }
    }
  };

  let trafficEnabled = true;
  const setTrafficEnabled = (enabled: boolean) => {
    trafficEnabled = enabled;
    for (const c of cars) {
      c.group.visible = enabled;
    }
    for (const npc of npcCyclists) {
      npc.built.group.visible = enabled;
    }
  };

  let lastRoadSideSnapZ = Number.NaN;
  const syncRoadsideHardware = (playerZ: number, force = false) => {
    const snapZ = Math.floor(playerZ / 16) * 16;
    if (!force && snapZ === lastRoadSideSnapZ) return;
    lastRoadSideSnapZ = snapZ;

    // 1. Galvanized steel guardrail I-posts every 4m along -X road shoulder symmetrically around player
    const postSpacing = 4;
    const basePostGrid = snapZ + 224;
    for (let i = 0; i < RAIL_POST_COUNT; i++) {
      const pz = basePostGrid - i * postSpacing;
      if (pz > SWISS_ALPS_ROAD_MAX_Z - 1 || pz < SWISS_ALPS_ROAD_MIN_Z + 1) {
        _pos.set(0, -1000, 0);
        _quat.identity();
        _scale.set(0, 0, 0);
        _mat.compose(_pos, _quat, _scale);
        guardrailPosts.setMatrixAt(i, _mat);
        continue;
      }
      const dxdz = getSwissAlpsRoadDxDz(pz);
      const roadHalfX = SWISS_ALPS_ROAD_HALF_WIDTH * Math.min(1.38, Math.hypot(1, dxdz));
      const px = getSwissAlpsRoadCenterX(pz) - roadHalfX - 0.62;
      const py = getSwissAlpsRoadElevationY(pz) - 0.08;
      _pos.set(px, py, pz);
      _quat.setFromAxisAngle(_up, getSwissAlpsRoadYawAngle(pz));
      _scale.set(1, 1, 1);
      _mat.compose(_pos, _quat, _scale);
      guardrailPosts.setMatrixAt(i, _mat);
    }
    guardrailPosts.instanceMatrix.needsUpdate = true;

    // 2. Swiss Leitpfosten delineator posts every 16m on both shoulders symmetrically around player
    const delSpacing = 16;
    const baseDelGrid = snapZ + 272;
    for (let i = 0; i < DELINEATOR_COUNT; i++) {
      const pz = baseDelGrid - Math.floor(i / 2) * delSpacing;
      if (pz > SWISS_ALPS_ROAD_MAX_Z - 2 || pz < SWISS_ALPS_ROAD_MIN_Z + 2) {
        _pos.set(0, -1000, 0);
        _quat.identity();
        _scale.set(0, 0, 0);
        _mat.compose(_pos, _quat, _scale);
        delBodyInst.setMatrixAt(i, _mat);
        delBandInst.setMatrixAt(i, _mat);
        delRefInst.setMatrixAt(i, _mat);
        continue;
      }
      const side = i % 2 === 0 ? -1 : 1;
      const dxdz = getSwissAlpsRoadDxDz(pz);
      const roadHalfX = SWISS_ALPS_ROAD_HALF_WIDTH * Math.min(1.38, Math.hypot(1, dxdz));
      const px = getSwissAlpsRoadCenterX(pz) + side * (roadHalfX + 0.56);
      const py = getSwissAlpsRoadElevationY(pz);
      _pos.set(px, py, pz);
      _quat.setFromAxisAngle(_up, getSwissAlpsRoadYawAngle(pz));
      _scale.set(1, 1, 1);
      _mat.compose(_pos, _quat, _scale);
      delBodyInst.setMatrixAt(i, _mat);
      delBandInst.setMatrixAt(i, _mat);
      delRefInst.setMatrixAt(i, _mat);
    }
    delBodyInst.instanceMatrix.needsUpdate = true;
    delBandInst.instanceMatrix.needsUpdate = true;
    delRefInst.instanceMatrix.needsUpdate = true;
  };

  const resetWorld = (startZ: number) => {
    lastPlayerZ = startZ;
    lastCamX = getSwissAlpsRoadCenterX(startZ);
    lastCamZ = startZ + 6;
    const halfSpan = (corridorChunkCount * CORRIDOR_CHUNK_LEN) * 0.5;
    for (let i = 0; i < corridorChunkCount; i++) {
      const cStartZ = startZ + halfSpan - i * CORRIDOR_CHUNK_LEN;
      updateCorridorChunk(corridorChunks[i], cStartZ);
    }
    rebuildHorizonMassifAround(startZ, true);
    rebuildRiverRibbonAround(startZ, true);
    syncRoadsideHardware(startZ, true);
    lastFoliageCenterZ = startZ;
    foliagePlacements = computeSwissAlpsFoliagePlacements(
      startZ,
      FOLIAGE_WINDOW_SPAN,
      effectiveQuality
    );
    syncFoliageMatrices(startZ, startZ, true, lastCamX, lastCamFwdX, lastCamFwdZ);

    const minRoadZ = SWISS_ALPS_ROAD_MIN_Z + 28;
    const maxRoadZ = SWISS_ALPS_ROAD_MAX_Z - 24;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const isSouthbound = i % 2 === 0;
      c.laneOffsetX = isSouthbound ? 2.0 : -2.0;
      c.z = Math.max(minRoadZ, Math.min(maxRoadZ, startZ + 120 - i * 44));
      c.nearMissed = false;
      c.group.visible = trafficEnabled;
      positionCar(c);
    }

    for (let i = 0; i < npcCyclists.length; i++) {
      const npc = npcCyclists[i];
      npc.z = Math.max(minRoadZ, Math.min(maxRoadZ, startZ + 90 - i * 34));
      npc.bumpCooldown = 0;
      npc.speedMps = npc.baseSpeedMps;
      npc.built.group.visible = trafficEnabled;
      if (trafficEnabled) {
        positionNpcCyclist(npc, startZ);
      }
    }

    skidSmoke.clear();
    skidRibbon.clear();
  };

  const totalSpan = corridorChunkCount * CORRIDOR_CHUNK_LEN;
  const halfSpan = totalSpan * 0.5;
  const updateAroundPlayer = (
    playerZ: number,
    dt: number,
    isPlaying: boolean,
    _focusX?: number,
    focusZ?: number
  ) => {
    lastPlayerZ = playerZ;
    let wrappedThisFrame = 0;
    for (let i = 0; i < corridorChunkCount; i++) {
      const ch = corridorChunks[i];
      const endZ = ch.startZ - CORRIDOR_CHUNK_LEN;
      const needsJump = Math.abs(ch.startZ - playerZ) > totalSpan + CORRIDOR_CHUNK_LEN * 2;
      if (endZ > playerZ + halfSpan + CORRIDOR_CHUNK_LEN * 0.5) {
        if (needsJump || wrappedThisFrame < 2) {
          updateCorridorChunk(ch, ch.startZ - totalSpan);
          wrappedThisFrame++;
        }
      } else if (ch.startZ < playerZ - halfSpan - CORRIDOR_CHUNK_LEN * 0.5) {
        if (needsJump || wrappedThisFrame < 2) {
          updateCorridorChunk(ch, ch.startZ + totalSpan);
          wrappedThisFrame++;
        }
      }
    }

    rebuildHorizonMassifAround(playerZ, false);
    rebuildRiverRibbonAround(playerZ, false);
    syncRoadsideHardware(playerZ, false);

    const activeCamZ = typeof focusZ === 'number' ? focusZ : playerZ;
    syncFoliageMatrices(
      playerZ,
      activeCamZ,
      false,
      lastCamX,
      lastCamFwdX,
      lastCamFwdZ
    );

    waterRippleTex.offset.y -= dt * 0.42;
    waterRippleTex.offset.x += dt * 0.03;

    const camTrackPos = _pos.set(
      getSwissAlpsRoadCenterX(activeCamZ),
      getSwissAlpsRoadElevationY(activeCamZ) + 4,
      activeCamZ
    );
    skyClouds.update(dt, camTrackPos, {});

    const minRoadZ = SWISS_ALPS_ROAD_MIN_Z + 28;
    const maxRoadZ = SWISS_ALPS_ROAD_MAX_Z - 24;
    const windowBack = playerZ + 240;
    const windowAhead = playerZ - 280;

    if (trafficEnabled) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (isPlaying) {
          c.z -= c.speedMps * dt;
          c.wheelAngle += (Math.abs(c.speedMps) * dt) / 0.32;
          for (const w of c.wheels) w.rotation.x = -c.wheelAngle;
        }
        if (c.z > Math.min(maxRoadZ, windowBack)) {
          c.z = Math.max(minRoadZ, playerZ - 240 - (i % 4) * 28);
          c.nearMissed = false;
        } else if (c.z < Math.max(minRoadZ, windowAhead)) {
          c.z = Math.min(maxRoadZ, playerZ + 190 + (i % 4) * 24);
          c.nearMissed = false;
        }
        c.group.visible = c.z >= minRoadZ && c.z <= maxRoadZ;
        if (c.group.visible) {
          positionCar(c);
        }
      }
    } else {
      for (let i = 0; i < cars.length; i++) {
        cars[i].group.visible = false;
      }
    }

    // Update other cyclists riding in both directions along Gotthardstrasse (hidden when Disable Traffic is enabled)
    if (trafficEnabled) {
      for (let i = 0; i < npcCyclists.length; i++) {
        const npc = npcCyclists[i];
        if (npc.bumpCooldown > 0) npc.bumpCooldown = Math.max(0, npc.bumpCooldown - dt);
        if (isPlaying) {
          const gradePct = getSwissAlpsRoadGradePercent(npc.z);
          const dirGrade = npc.baseSpeedMps >= 0 ? gradePct : -gradePct;
          const gradeFactor =
            dirGrade >= 0
              ? Math.max(0.62, 1 - dirGrade * 0.028)
              : Math.min(1.45, 1 + -dirGrade * 0.032);
          npc.speedMps = npc.baseSpeedMps * gradeFactor;
          npc.z -= npc.speedMps * dt;

          const wDelta = (Math.abs(npc.speedMps) * dt) / npc.built.wheelRadius;
          npc.wheelAngle += wDelta;
          npc.crankAngle += wDelta * 0.52;
          if (npc.built.lod0.visible) {
            npc.built.frontWheel.rotation.x = -npc.wheelAngle;
            npc.built.rearWheel.rotation.x = -npc.wheelAngle;
            npc.built.crankGroup.rotation.x = -npc.crankAngle;
            npc.built.leftThigh.rotation.x = 0.35 + Math.sin(npc.crankAngle) * 0.38;
            npc.built.rightThigh.rotation.x = 0.35 - Math.sin(npc.crankAngle) * 0.38;
          }
          if (npc.z > Math.min(maxRoadZ, windowBack)) {
            npc.z = Math.max(minRoadZ, playerZ - 220 - (i % 5) * 22);
          } else if (npc.z < Math.max(minRoadZ, windowAhead)) {
            npc.z = Math.min(maxRoadZ, playerZ + 185 + (i % 5) * 20);
          }
        }
        npc.built.group.visible = npc.z >= minRoadZ && npc.z <= maxRoadZ;
        if (npc.built.group.visible) {
          positionNpcCyclist(npc, activeCamZ);
        }
      }
    } else {
      for (let i = 0; i < npcCyclists.length; i++) {
        npcCyclists[i].built.group.visible = false;
      }
    }
  };

  const syncCameraPosition = (camPos: THREE.Vector3, dt: number) => {
    lastCamX = camPos.x;
    lastCamZ = camPos.z;
    skyClouds.update(dt, camPos, {});
  };

  const syncCameraOcclusion = (
    camera: THREE.Camera,
    _frameDtSec?: number,
    _isSoftwareGl?: boolean
  ) => {
    camera.getWorldDirection(_camFwd);
    const fwdLen = Math.hypot(_camFwd.x, _camFwd.z) || 1;
    const cfx = _camFwd.x / fwdLen;
    const cfz = _camFwd.z / fwdLen;
    lastCamX = camera.position.x;
    lastCamZ = camera.position.z;
    lastCamFwdX = cfx;
    lastCamFwdZ = cfz;

    for (let i = 0; i < corridorChunkCount; i++) {
      const ch = corridorChunks[i];
      const midZ = ch.startZ - CORRIDOR_CHUNK_LEN * 0.5;
      const midX = getSwissAlpsRoadCenterX(midZ);
      const dx = midX - lastCamX;
      const dz = midZ - lastCamZ;
      const distSq = dx * dx + dz * dz;
      const behind =
        distSq > 48 * 48 &&
        dx * cfx + dz * cfz < -Math.sqrt(distSq) * 0.25;
      const hasRoad =
        ch.startZ > SWISS_ALPS_ROAD_MIN_Z &&
        ch.startZ - CORRIDOR_CHUNK_LEN < SWISS_ALPS_ROAD_MAX_Z;
      ch.skirtMesh.visible = !behind;
      ch.roadMesh.visible = hasRoad && !behind;
      ch.guardrailMesh.visible = hasRoad && !behind && distSq < 220 * 220;
    }

    // Car-only LOD switching coinciding with Settings LOD mode/distance & render distance
    const vehicleThresholds = resolveVehicleLodThresholds({
      quality: effectiveQuality,
      lodMode,
      lodDistanceMeters,
      renderDistanceMeters,
    });
    const minRoadZ = SWISS_ALPS_ROAD_MIN_Z + 28;
    const maxRoadZ = SWISS_ALPS_ROAD_MAX_Z - 24;
    const camY = camera.position.y;
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    let c3 = 0;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!trafficEnabled || car.z < minRoadZ || car.z > maxRoadZ) {
        car.group.visible = false;
        car.shadow.visible = false;
        carLodTiers[i] = 3;
        c3++;
        continue;
      }
      const dx = car.group.position.x - lastCamX;
      const dy = car.group.position.y - camY;
      const dz = car.group.position.z - lastCamZ;
      const dist = Math.hypot(dx, dy, dz);
      const behind =
        occlusionCullingEnabled &&
        dist > 28 &&
        dx * cfx + dz * cfz < -dist * 0.28;
      const nextTier = computeLodTier({
        distanceMeters: dist,
        currentTier: carLodTiers[i] ?? 0,
        thresholds: vehicleThresholds,
        hysteresisMeters: 3.5,
        inFrustum: !behind,
      });
      carLodTiers[i] = nextTier;
      const visible = nextTier < 3;
      car.group.visible = visible;
      if (visible) {
        car.lod0.visible = nextTier === 0;
        car.lod1.visible = nextTier === 1;
        car.lod2.visible = nextTier === 2;
        car.shadow.visible = nextTier <= 1;
      } else {
        car.shadow.visible = false;
      }
      if (nextTier === 0) c0++;
      else if (nextTier === 1) c1++;
      else if (nextTier === 2) c2++;
      else c3++;
    }
    carLodStats.lod0 = c0;
    carLodStats.lod1 = c1;
    carLodStats.lod2 = c2;
    carLodStats.culled = c3;
    carLodStats.total = cars.length;

    syncFoliageMatrices(lastPlayerZ, lastCamZ, false, lastCamX, cfx, cfz);
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    const preset =
      env.nightFactor > 0.65
        ? 'moonlit-alps'
        : env.sunElevationDeg < 22
          ? 'golden-alps'
          : 'swiss-day';
    const elRad = THREE.MathUtils.degToRad(Math.max(12, env.sunElevationDeg));
    sunDirVec.set(0.62 * Math.cos(elRad), Math.sin(elRad), -0.39 * Math.cos(elRad)).normalize();
    if (terrainMat.userData.uSunDir) terrainMat.userData.uSunDir.value.copy(sunDirVec);
    if (horizonTerrainMat.userData.uSunDir) horizonTerrainMat.userData.uSunDir.value.copy(sunDirVec);
    skyClouds.update(0, _pos, {
      skyPreset: preset,
      sunDir: sunDirVec,
      sunColorHex: env.sunHex,
      cloudsEnabled:
        userCloudsEnabled &&
        (customSceneRef.objects.find((o) => o.kind === 'effects')?.effectsProps?.cloudsEnabled ?? true),
    });
  };

  const spawnSkidParticle = (x: number, y: number, z: number, kickVx = 0, kickVz = 0) => {
    skidSmoke.spawn(x, y, z, kickVx, kickVz);
  };

  const updateParticles = (dt: number) => {
    skidSmoke.update(dt);
  };

  resetWorld(0);

  return {
    mapId: 'swiss-alps',
    root,
    chunks: [],
    cars,
    npcCyclists,
    skyClouds,
    waitUntilReady: () =>
      Promise.all([foliageLoadPromise, carGlbLoadPromise, phTextures.waitUntilLoaded()]).then(
        () => undefined
      ),
    getLoadProgress: () => ({
      ready: foliageReady,
      progress01: foliageReady ? 1 : 0.72,
      status: foliageReady ? 'Swiss Alps Ready' : 'Streaming Alpine Foliage & 1K PBR Maps…',
    }),
    syncCameraPosition,
    getLodStats: () => carLodStats,
    setRenderOptions,
    syncCameraOcclusion,
    setEnvironment,
    setTrafficEnabled,
    applyMapStudioScene,
    updateAroundPlayer,
    resetWorld,
    spawnSkidParticle,
    addSkidMarkPoint: (x, y, z) => skidRibbon.addPoint(x, y, z),
    endSkidMark: () => skidRibbon.endStroke(),
    updateParticles,
    dispose: () => {
      disposed = true;
      skyClouds.dispose();
      clearCustomStudioGroup();
      for (const meshes of instancedPools.values()) {
        for (const m of meshes) {
          foliageGroup.remove(m);
          m.dispose();
        }
      }
      instancedPools.clear();
      bakedShadowInst.dispose();
      guardrailPosts.dispose();
      delBodyInst.dispose();
      delBandInst.dispose();
      delRefInst.dispose();
      skidSmoke.dispose();
      for (const d of disposables) d.dispose();
      _col.setRGB(1, 1, 1);
    },
  };
}
