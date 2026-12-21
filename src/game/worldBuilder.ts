import * as THREE from 'three';
import {
  getMountainTerrainY,
  getRoadCenterX,
  getRoadDims,
  getRoadElevationY,
  getRoadPitchAngle,
  getRoadYawAngle,
} from './roadMath';
import { ProceduralTextures } from './textures';
import { applySmoothShading, loadSmoothGlb } from './smoothShading';
import {
  buildGlbTrafficCarWithLod,
  loadTrafficCarGlbTemplates,
} from './trafficCarGlbBank';
import { MapId, type ParticlesQualityLevel } from './types';
import { createSkidSmokePool } from './skidSmoke';
import { computeRoadChunkWindowUpdates, type WorldReplaySnapshot } from './replayMath';
import {
  ALLEYCAT_BLOCK_MAX,
  ALLEYCAT_BLOCK_MIN,
  ALLEYCAT_LANE_CENTERS_X,
  ALLEYCAT_MAIN_HALF_W,
  ALLEYCAT_TILE_SIZE,
  HighwayTrafficBody,
  stepHighwayTrafficCollisions,
} from './alleycatMath';
import type { EnvironmentAtmosphere } from './environmentMath';
import { DraftCandidate } from './philippinesMath';
import { EscortMotoTarget } from './criteriumRaceMath';
import { BuiltPhVehicle, PhVehicleArchetype, PhVehicleAssetBank } from './phVehicleBuilder';
import {
  buildPhilippinesWorld,
  PhNpcCyclist,
  PhTrafficVehicle,
  RaceBotRacer,
  RaceEscortMoto,
} from './philippinesWorld';
import {
  LODManager,
  LodFrameStats,
  LodManagedObject,
  type VehicleLodRenderOptions,
} from './lodManager';
import type { PlayerStats } from './playerStats';
import { createSkidMarkRibbon } from './skidMarks';
import { createLcg3WorldInstance, Lcg3RenderOptions } from './lcg3World';
import { createCityWorldInstance } from './cityWorld';
import type { Lcg3CollisionIndex } from './lcg3CollisionMath';
import {
  createSeasideDragWorld,
  SeasideDragWorldHandle,
} from './seasideDragWorld';
import { buildSwissAlpsWorld } from './swissAlpsWorld';
import type { SwissAlpsSkyCloudsHandle } from './swissAlpsSkyClouds';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes';

export const CHUNK_LENGTH = 28;
export const CHUNK_COUNT = 12;
const ROAD_SEGS_Z = 14;
const TERRAIN_HALF_W = 48;
const TERRAIN_COLS = 14; // lateral columns across left + right shoulders

export type CarArchetype = 'coupe' | 'sedan' | 'suv' | 'van' | 'kei-van' | 'taxi' | 'kei-truck';

export interface TrafficCar {
  group: THREE.Group;
  lodEntry?: LodManagedObject;
  wheels: THREE.Mesh[];
  archetype: CarArchetype;
  z: number;
  laneOffsetX: number; // lateral offset from road center
  speedMps: number; // positive = moving downhill (-Z), negative = oncoming (+Z)
  halfWidth: number;
  halfLength: number;
  nearMissed: boolean;
  wheelAngle: number;
}

interface RoadChunk {
  startZ: number; // near edge (larger Z, e.g. 0) -> extends to startZ - CHUNK_LENGTH
  midZ: number;
  midX: number;
  midY: number;
  roadGeo: THREE.BufferGeometry;
  roadMesh: THREE.Mesh;
  terrainGeo: THREE.BufferGeometry;
  terrainMesh: THREE.Mesh;
  railLGeo: THREE.BufferGeometry;
  railLMesh: THREE.Mesh;
  railRGeo: THREE.BufferGeometry;
  railRMesh: THREE.Mesh;
}

export interface AlleycatTrafficVehicle {
  built: BuiltPhVehicle;
  lodEntry?: LodManagedObject;
  laneIdx: number;
  x: number;
  z: number;
  speedMps: number;
  targetSpeedMps: number;
  baseTargetSpeedMps: number;
  isStoppedJam: boolean;
  jamWaveOffset: number;
  bumpCooldown: number;
  nearMissed: boolean;
  wheelAngle: number;
}

export interface MountainWorld {
  mapId: MapId;
  root: THREE.Group;
  chunks: RoadChunk[];
  cars: TrafficCar[];
  alleycatVehicles?: AlleycatTrafficVehicle[];
  phVehicles?: PhTrafficVehicle[];
  npcCyclists?: PhNpcCyclist[];
  raceBots?: RaceBotRacer[];
  escortMotos?: RaceEscortMoto[];
  seasideDrag?: SeasideDragWorldHandle;
  skyClouds?: SwissAlpsSkyCloudsHandle;
  syncCameraPosition?: (camPos: THREE.Vector3, dt: number) => void;
  applyMapStudioScene?: (
    sceneSpec: MapStudioScene,
    meshAssets?: MapStudioMeshAsset[],
    textureAssets?: MapStudioTextureAsset[]
  ) => void;
  getDraftCandidates?: () => DraftCandidate[];
  getLodStats?: () => LodFrameStats;
  getGroundHeightAt?: (x: number, z: number, referenceY?: number) => number;
  getCollisionIndex?: () => Lcg3CollisionIndex | null;
  getLoadProgress?: () => { ready: boolean; progress01: number; status: string };
  hasPendingStreamingReveals?: () => boolean;
  waitUntilReady?: () => Promise<void>;
  setRenderOptions?: (
    opts: Partial<Lcg3RenderOptions> & {
      isSoftwareGl?: boolean;
      cloudsEnabled?: boolean;
      particlesQuality?: ParticlesQualityLevel;
    }
  ) => void;
  syncCameraOcclusion?: (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl?: boolean
  ) => void;
  setEnvironment?: (env: EnvironmentAtmosphere) => void;
  setTrafficEnabled?: (enabled: boolean) => void;
  captureReplaySnapshot?: () => WorldReplaySnapshot | null;
  applyReplaySnapshot?: (snap: WorldReplaySnapshot) => void;
  syncRaceBotsVisuals?: (dt: number, elapsedSec: number, isPlaying: boolean) => void;
  syncRaceBotsStats?: (playerStats: PlayerStats) => void;
  updateEscortMotos?: (
    targets: EscortMotoTarget[],
    dt: number,
    isPlaying: boolean,
    elapsedSec: number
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
  addSkidMarkPoint?: (x: number, y: number, z: number) => void;
  endSkidMark?: () => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

function buildRoadChunkGeometry(): THREE.BufferGeometry {
  const vertsX = 2;
  const vertsZ = ROAD_SEGS_Z + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const uvs = new Float32Array(vertsX * vertsZ * 2);
  const indices: number[] = [];

  for (let iz = 0; iz < vertsZ; iz++) {
    const v = iz / ROAD_SEGS_Z;
    uvs[iz * 4 + 0] = 0;
    uvs[iz * 4 + 1] = v * 3;
    uvs[iz * 4 + 2] = 1;
    uvs[iz * 4 + 3] = v * 3;
  }

  for (let iz = 0; iz < ROAD_SEGS_Z; iz++) {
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

function buildTerrainChunkGeometry(): THREE.BufferGeometry {
  const vertsX = TERRAIN_COLS + 1;
  const vertsZ = ROAD_SEGS_Z + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const colors = new Float32Array(vertsX * vertsZ * 3);
  const indices: number[] = [];

  for (let iz = 0; iz < ROAD_SEGS_Z; iz++) {
    for (let ix = 0; ix < TERRAIN_COLS; ix++) {
      const a = iz * vertsX + ix;
      const b = a + 1;
      const c = a + vertsX;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function buildRailGeometry(): THREE.BufferGeometry {
  const vertsX = 2;
  const vertsZ = ROAD_SEGS_Z + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const indices: number[] = [];
  for (let iz = 0; iz < ROAD_SEGS_Z; iz++) {
    const a = iz * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function updateChunkVertices(chunk: RoadChunk, startZ: number, mapId: MapId): void {
  chunk.startZ = startZ;
  chunk.midZ = startZ - CHUNK_LENGTH * 0.5;
  chunk.midX = getRoadCenterX(chunk.midZ);
  chunk.midY = getRoadElevationY(chunk.midZ);
  const dims = getRoadDims(mapId);
  const roadHalfW = dims.roadHalfWidth;

  // 1. Update Road ribbon vertices
  const roadPos = chunk.roadGeo.attributes.position as THREE.BufferAttribute;
  for (let iz = 0; iz <= ROAD_SEGS_Z; iz++) {
    const z = startZ - (iz / ROAD_SEGS_Z) * CHUNK_LENGTH;
    const cx = getRoadCenterX(z);
    const cy = getRoadElevationY(z);
    roadPos.setXYZ(iz * 2 + 0, cx - roadHalfW, cy, z);
    roadPos.setXYZ(iz * 2 + 1, cx + roadHalfW, cy, z);
  }
  roadPos.needsUpdate = true;
  chunk.roadGeo.computeVertexNormals();
  chunk.roadGeo.computeBoundingSphere();

  // 2. Update Guardrail
  const railLPos = chunk.railLGeo.attributes.position as THREE.BufferAttribute;
  const railRPos = chunk.railRGeo.attributes.position as THREE.BufferAttribute;
  const lowY = 0.38;
  const highY = 0.72;
  const railGap = 0.28;
  for (let iz = 0; iz <= ROAD_SEGS_Z; iz++) {
    const z = startZ - (iz / ROAD_SEGS_Z) * CHUNK_LENGTH;
    const cx = getRoadCenterX(z);
    const cy = getRoadElevationY(z);
    const lx = cx - roadHalfW - railGap;
    const rx = cx + roadHalfW + railGap;
    railLPos.setXYZ(iz * 2 + 0, lx, cy + lowY, z);
    railLPos.setXYZ(iz * 2 + 1, lx, cy + highY, z);
    railRPos.setXYZ(iz * 2 + 0, rx, cy + lowY, z);
    railRPos.setXYZ(iz * 2 + 1, rx, cy + highY, z);
  }
  railLPos.needsUpdate = true;
  railRPos.needsUpdate = true;
  chunk.railLGeo.computeVertexNormals();
  chunk.railRGeo.computeVertexNormals();
  chunk.railLGeo.computeBoundingSphere();
  chunk.railRGeo.computeBoundingSphere();

  // 3. Update Mountain Terrain skirt
  const tPos = chunk.terrainGeo.attributes.position as THREE.BufferAttribute;
  const tCol = chunk.terrainGeo.attributes.color as THREE.BufferAttribute;
  const vertsX = TERRAIN_COLS + 1;

  for (let iz = 0; iz <= ROAD_SEGS_Z; iz++) {
    const z = startZ - (iz / ROAD_SEGS_Z) * CHUNK_LENGTH;
    const cx = getRoadCenterX(z);
    const roadY = getRoadElevationY(z);

    for (let ix = 0; ix <= TERRAIN_COLS; ix++) {
      const t = ix / TERRAIN_COLS;
      const signed = (t - 0.5) * 2;
      const offset = Math.sign(signed) * Math.pow(Math.abs(signed), 1.45) * TERRAIN_HALF_W;
      const wx = cx + offset;
      const idx = iz * vertsX + ix;

      const wy = getMountainTerrainY(wx, z);
      tPos.setXYZ(idx, wx, wy, z);

      const relY = wy - roadY;
      const rockNoise = Math.sin(wx * 0.45 + z * 0.32) * 0.05;
      if (Math.abs(offset) < roadHalfW + 1.2) {
        tCol.setXYZ(idx, 0.22, 0.22, 0.21);
      } else if (relY > 1.0) {
        const shade = 0.24 + Math.min(0.22, relY * 0.011) + rockNoise;
        tCol.setXYZ(idx, shade * 0.96, shade * 0.94, shade * 0.92);
      } else {
        const depthFade = Math.max(0.45, 1.0 - Math.abs(relY) * 0.015);
        tCol.setXYZ(idx, 0.11 * depthFade, 0.26 * depthFade, 0.14 * depthFade);
      }
    }
  }
  tPos.needsUpdate = true;
  tCol.needsUpdate = true;
  chunk.terrainGeo.computeVertexNormals();
  chunk.terrainGeo.computeBoundingSphere();
}

function createTrafficCarMesh(
  archetype: CarArchetype,
  paintHex: number,
  textures: ProceduralTextures,
  disposables: Array<{ dispose: () => void }>,
  variantIndex = 0,
  onBoundsUpdated?: (dims: { halfWidth: number; halfLength: number; height: number }) => void
): {
  group: THREE.Group;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Object3D;
  shadow: THREE.Mesh;
  wheels: THREE.Mesh[];
  halfWidth: number;
  halfLength: number;
  height: number;
} {
  const built = buildGlbTrafficCarWithLod({
    category: archetype,
    variantIndex,
    fallbackColorHex: paintHex,
    contactShadowMap: textures.contactShadowMap,
    onBoundsUpdated,
  });
  disposables.push(built);
  return built;
}

function createManilaSignTexture(text: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 384);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 112, 368);
  ctx.fillStyle = fgHex;
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...text];
  chars.forEach((ch, idx) => {
    const y = 52 + idx * (280 / Math.max(1, chars.length));
    ctx.fillText(ch, 64, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _instMat = new THREE.Matrix4();
const _instPos = new THREE.Vector3();
const _instQuat = new THREE.Quaternion();
const _instScale = new THREE.Vector3();
const _instColor = new THREE.Color();
const _upAxis = new THREE.Vector3(0, 1, 0);

function buildAlleycatWorld(
  textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high',
  renderOptions?: VehicleLodRenderOptions & { isSoftwareGl?: boolean }
): MountainWorld {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const lodManager = new LODManager(quality, undefined, renderOptions);

  // Continuous 6-lane Manila Highway corridor centered on X = 0
  const Z_TILE_MIN = -3;
  const Z_TILE_MAX = 2;
  const TILE_COUNT = Z_TILE_MAX - Z_TILE_MIN + 1; // 6 tiles (384m highway corridor)
  const BLOCK_SPAN = ALLEYCAT_BLOCK_MAX - ALLEYCAT_BLOCK_MIN; // 20.4m
  const BLOCK_MID = (ALLEYCAT_BLOCK_MIN + ALLEYCAT_BLOCK_MAX) * 0.5; // 20.8m

  // 1. Flat Dark Manila Urban Asphalt Ground Plane (y = 0)
  const baseAsphaltGeo = new THREE.PlaneGeometry(380, 440);
  baseAsphaltGeo.rotateX(-Math.PI / 2);
  const baseAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    roughness: 0.88,
    metalness: 0.05,
  });
  disposables.push(baseAsphaltGeo, baseAsphaltMat);
  const baseAsphalt = new THREE.Mesh(baseAsphaltGeo, baseAsphaltMat);
  baseAsphalt.position.y = 0;
  baseAsphalt.receiveShadow = true;
  root.add(baseAsphalt);

  // 2. Main 6-Lane N-S Manila Urban Highway (18.6m wide)
  const mainStripGeo = new THREE.PlaneGeometry(ALLEYCAT_MAIN_HALF_W * 2, ALLEYCAT_TILE_SIZE);
  mainStripGeo.rotateX(-Math.PI / 2);
  const mainRoadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.manilaRoadColorMap,
    bumpMap: textures.roadBumpMap,
    bumpScale: 0.015,
    roughness: 0.74,
    metalness: 0.08,
  });
  disposables.push(mainStripGeo, mainRoadMat);

  const mainRoadMesh = new THREE.InstancedMesh(mainStripGeo, mainRoadMat, TILE_COUNT);
  mainRoadMesh.receiveShadow = true;
  mainRoadMesh.frustumCulled = false;
  root.add(mainRoadMesh);

  // Jersey Concrete Barriers bordering left & right sides of the 6-lane highway
  const barrierGeo = new THREE.BoxGeometry(0.55, 0.72, ALLEYCAT_TILE_SIZE);
  barrierGeo.translate(0, 0.36, 0);
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.84,
    metalness: 0.06,
  });
  disposables.push(barrierGeo, barrierMat);
  const barrierMesh = new THREE.InstancedMesh(barrierGeo, barrierMat, TILE_COUNT * 2);
  barrierMesh.receiveShadow = true;
  barrierMesh.frustumCulled = false;
  root.add(barrierMesh);

  // Overhead Highway Sign Gantry (spans across all 6 lanes every 2 tiles)
  const gantryCount = 3;
  const gantryBeamGeo = new THREE.BoxGeometry(ALLEYCAT_MAIN_HALF_W * 2 + 2.4, 0.42, 0.42);
  const gantryPillarGeo = new THREE.BoxGeometry(0.46, 6.2, 0.46);
  gantryPillarGeo.translate(0, 3.1, 0);
  const gantryBoardGeo = new THREE.BoxGeometry(7.6, 1.55, 0.16);
  const gantrySteelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.75,
  });
  const gantryBoardMat = new THREE.MeshStandardMaterial({
    color: 0x065f46,
    emissive: 0x064e3b,
    emissiveIntensity: 0.4,
    roughness: 0.5,
  });
  disposables.push(gantryBeamGeo, gantryPillarGeo, gantryBoardGeo, gantrySteelMat, gantryBoardMat);
  const gantryBeamMesh = new THREE.InstancedMesh(gantryBeamGeo, gantrySteelMat, gantryCount);
  const gantryPillarMesh = new THREE.InstancedMesh(gantryPillarGeo, gantrySteelMat, gantryCount * 2);
  const gantryBoardMesh = new THREE.InstancedMesh(gantryBoardGeo, gantryBoardMat, gantryCount * 2);
  gantryBeamMesh.frustumCulled = false;
  gantryPillarMesh.frustumCulled = false;
  gantryBoardMesh.frustumCulled = false;
  root.add(gantryBeamMesh, gantryPillarMesh, gantryBoardMesh);

  // 3. Raised Concrete Sidewalk Aprons flanking the 6-lane highway
  const sidewalkGeo = new THREE.BoxGeometry(BLOCK_SPAN, 0.14, ALLEYCAT_TILE_SIZE);
  sidewalkGeo.translate(0, 0.07, 0);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x3b404c,
    roughness: 0.88,
    metalness: 0.04,
  });
  disposables.push(sidewalkGeo, sidewalkMat);
  const sidewalkMesh = new THREE.InstancedMesh(sidewalkGeo, sidewalkMat, TILE_COUNT * 2);
  sidewalkMesh.receiveShadow = true;
  sidewalkMesh.frustumCulled = false;
  root.add(sidewalkMesh);

  // 4. Multi-story Manila High-Rises flanking both sides of the highway (2 sides * 3 Z-rows = 6 per tile)
  const BLDGS_PER_TILE = 12;
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const bldgMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.manilaFacadeMap,
    roughness: 0.72,
    metalness: 0.14,
    emissive: 0x3b2c1a,
    emissiveMap: textures.manilaFacadeMap,
    emissiveIntensity: 0.32,
  });
  disposables.push(bldgGeo, bldgMat);
  const bldgMesh = new THREE.InstancedMesh(bldgGeo, bldgMat, TILE_COUNT * BLDGS_PER_TILE);
  bldgMesh.frustumCulled = false;
  bldgMesh.castShadow = quality === 'high';
  bldgMesh.receiveShadow = true;
  root.add(bldgMesh);

  // 5. Manila Neon Signs + Streetlamps + Utility Poles + Hanging Lanterns + Kiosks
  const SIGN_PER_TILE = 4;
  const signGeo = new THREE.BoxGeometry(0.16, 2.25, 0.68);
  const signTex1 = createManilaSignTexture('MANILA', '#0f172a', '#22d3ee');
  const signTex2 = createManilaSignTexture('EDSA', '#1f1024', '#f59e0b');
  const signMat1 = new THREE.MeshStandardMaterial({
    map: signTex1,
    emissiveMap: signTex1,
    emissive: 0xffffff,
    emissiveIntensity: 0.8,
    roughness: 0.3,
  });
  const signMat2 = new THREE.MeshStandardMaterial({
    map: signTex2,
    emissiveMap: signTex2,
    emissive: 0xffffff,
    emissiveIntensity: 0.8,
    roughness: 0.3,
  });
  disposables.push(signGeo, signTex1, signTex2, signMat1, signMat2);
  const signMeshA = new THREE.InstancedMesh(signGeo, signMat1, (TILE_COUNT * SIGN_PER_TILE) / 2);
  const signMeshB = new THREE.InstancedMesh(signGeo, signMat2, (TILE_COUNT * SIGN_PER_TILE) / 2);
  signMeshA.frustumCulled = false;
  signMeshB.frustumCulled = false;
  root.add(signMeshA, signMeshB);

  const PROPS_PER_TILE = 4;
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 7.2, 8);
  poleGeo.translate(0, 3.6, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
  const lampGeo = new THREE.BoxGeometry(0.95, 0.12, 0.24);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
  const lanternGeo = new THREE.SphereGeometry(0.21, 8, 8);
  lanternGeo.scale(0.85, 1.3, 0.85);
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const vendGeo = new THREE.BoxGeometry(0.74, 1.82, 1.04);
  vendGeo.translate(0, 0.91, 0);
  const vendMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  disposables.push(poleGeo, poleMat, lampGeo, lampMat, lanternGeo, lanternMat, vendGeo, vendMat);

  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, TILE_COUNT * PROPS_PER_TILE);
  const lampMesh = new THREE.InstancedMesh(lampGeo, lampMat, TILE_COUNT * PROPS_PER_TILE);
  const lanternMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, TILE_COUNT * PROPS_PER_TILE);
  const vendMesh = new THREE.InstancedMesh(vendGeo, vendMat, TILE_COUNT * PROPS_PER_TILE);
  poleMesh.frustumCulled = false;
  lampMesh.frustumCulled = false;
  lanternMesh.frustumCulled = false;
  vendMesh.frustumCulled = false;
  root.add(poleMesh, lampMesh, lanternMesh, vendMesh);

  // Landmark Communication Spire overlooking skyline
  const spireGroup = new THREE.Group();
  const spireBaseGeo = new THREE.CylinderGeometry(1.1, 3.6, 44, 4);
  spireBaseGeo.translate(0, 22, 0);
  const spireTopGeo = new THREE.CylinderGeometry(0.18, 0.9, 32, 6);
  spireTopGeo.translate(0, 58, 0);
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.45,
    roughness: 0.45,
    metalness: 0.6,
  });
  const beaconGeo = new THREE.SphereGeometry(0.75, 10, 10);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  disposables.push(spireBaseGeo, spireTopGeo, spireMat, beaconGeo, beaconMat);
  const spireBase = new THREE.Mesh(spireBaseGeo, spireMat);
  const spireTop = new THREE.Mesh(spireTopGeo, spireMat);
  const spireBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  spireBeacon.position.y = 74.5;
  spireGroup.add(spireBase, spireTop, spireBeacon);
  spireGroup.position.set(24.5, 14, -62);
  root.add(spireGroup);

  // 6. Dense 6-Lane Bumper-to-Bumper Highway Traffic (mix of stopped jam cars + moving forward/creeping vehicles)
  const assetBank = new PhVehicleAssetBank(textures);
  disposables.push(assetBank);
  const alleyTrafficSpecs: Array<{
    arch: PhVehicleArchetype;
    color: number;
    laneIdx: number;
    offsetZ: number;
    speedMps: number;
    isStoppedJam: boolean;
    jamWaveOffset: number;
  }> = [
    // Oncoming Left 3 Lanes (laneIdx 0: -7.5, 1: -4.8, 2: -2.1) -> travel +Z (speedMps <= 0)
    // Lane 0: heavy jam with stopped queue + slow crawlers
    { arch: 'ph-jeepney', color: 0xdc2626, laneIdx: 0, offsetZ: -16, speedMps: 0, isStoppedJam: true, jamWaveOffset: 0.4 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 0, offsetZ: -25, speedMps: 0, isStoppedJam: true, jamWaveOffset: 1.1 },
    { arch: 'ph-sedan', color: 0x475569, laneIdx: 0, offsetZ: -33, speedMps: -2.2, isStoppedJam: false, jamWaveOffset: 2.0 },
    { arch: 'ph-uv-van', color: 0xf1f5f9, laneIdx: 0, offsetZ: -54, speedMps: -4.5, isStoppedJam: false, jamWaveOffset: 2.7 },
    { arch: 'ph-tricycle', color: 0x3b82f6, laneIdx: 0, offsetZ: -86, speedMps: -3.2, isStoppedJam: false, jamWaveOffset: 3.4 },
    { arch: 'ph-suv', color: 0x1e293b, laneIdx: 0, offsetZ: -116, speedMps: -5.4, isStoppedJam: false, jamWaveOffset: 4.1 },

    // Lane 1: creeping stop-and-go oncoming traffic
    { arch: 'ph-suv', color: 0x334155, laneIdx: 1, offsetZ: -22, speedMps: -2.6, isStoppedJam: false, jamWaveOffset: 0.9 },
    { arch: 'ph-sedan', color: 0xdc2626, laneIdx: 1, offsetZ: -31, speedMps: -2.6, isStoppedJam: false, jamWaveOffset: 1.7 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 1, offsetZ: -44, speedMps: 0, isStoppedJam: true, jamWaveOffset: 2.5 },
    { arch: 'ph-uv-van', color: 0xe2e8f0, laneIdx: 1, offsetZ: -53, speedMps: 0, isStoppedJam: true, jamWaveOffset: 3.2 },
    { arch: 'ph-jeepney', color: 0x2563eb, laneIdx: 1, offsetZ: -80, speedMps: -5.8, isStoppedJam: false, jamWaveOffset: 4.0 },
    { arch: 'ph-elf-truck', color: 0x1d4ed8, laneIdx: 1, offsetZ: -112, speedMps: -4.8, isStoppedJam: false, jamWaveOffset: 4.8 },

    // Lane 2 (inner fast oncoming lane): flowing + pockets of slowing behind trucks
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 2, offsetZ: -14, speedMps: -7.2, isStoppedJam: false, jamWaveOffset: 0.3 },
    { arch: 'ph-sedan', color: 0x0f172a, laneIdx: 2, offsetZ: -34, speedMps: -6.8, isStoppedJam: false, jamWaveOffset: 1.4 },
    { arch: 'ph-suv', color: 0x475569, laneIdx: 2, offsetZ: -56, speedMps: -7.4, isStoppedJam: false, jamWaveOffset: 2.3 },
    { arch: 'ph-uv-van', color: 0xf8fafc, laneIdx: 2, offsetZ: -78, speedMps: -3.2, isStoppedJam: false, jamWaveOffset: 3.1 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 2, offsetZ: -102, speedMps: -8.0, isStoppedJam: false, jamWaveOffset: 4.2 },

    // Forward Right 3 Lanes (laneIdx 3: +2.1, 4: +4.8, 5: +7.5) -> travel -Z (speedMps >= 0)
    // Lane 3 (inner lane): moving traffic + sudden stalled bottleneck pocket
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 3, offsetZ: -18, speedMps: 6.2, isStoppedJam: false, jamWaveOffset: 0.6 },
    { arch: 'ph-sedan', color: 0x334155, laneIdx: 3, offsetZ: -31, speedMps: 5.4, isStoppedJam: false, jamWaveOffset: 1.5 },
    { arch: 'ph-suv', color: 0x1e293b, laneIdx: 3, offsetZ: -48, speedMps: 0, isStoppedJam: true, jamWaveOffset: 2.2 },
    { arch: 'ph-uv-van', color: 0xe2e8f0, laneIdx: 3, offsetZ: -57, speedMps: 0, isStoppedJam: true, jamWaveOffset: 2.9 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 3, offsetZ: -86, speedMps: 7.4, isStoppedJam: false, jamWaveOffset: 3.8 },
    { arch: 'ph-sedan', color: 0xb91c1c, laneIdx: 3, offsetZ: -115, speedMps: 6.8, isStoppedJam: false, jamWaveOffset: 4.7 },

    // Lane 4 (middle lane): classic Manila bumper-to-bumper crawl & stopped cluster
    { arch: 'ph-jeepney', color: 0xdc2626, laneIdx: 4, offsetZ: -12, speedMps: 0, isStoppedJam: true, jamWaveOffset: 0.2 },
    { arch: 'ph-sedan', color: 0x475569, laneIdx: 4, offsetZ: -20, speedMps: 0, isStoppedJam: true, jamWaveOffset: 1.0 },
    { arch: 'ph-uv-van', color: 0xf1f5f9, laneIdx: 4, offsetZ: -29, speedMps: 2.4, isStoppedJam: false, jamWaveOffset: 1.8 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 4, offsetZ: -46, speedMps: 3.2, isStoppedJam: false, jamWaveOffset: 2.6 },
    { arch: 'ph-elf-truck', color: 0x1d4ed8, laneIdx: 4, offsetZ: -64, speedMps: 0, isStoppedJam: true, jamWaveOffset: 3.5 },
    { arch: 'ph-suv', color: 0x334155, laneIdx: 4, offsetZ: -74, speedMps: 2.8, isStoppedJam: false, jamWaveOffset: 4.2 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 4, offsetZ: -105, speedMps: 4.4, isStoppedJam: false, jamWaveOffset: 5.0 },

    // Lane 5 (outer lane): jeepneys, tricycles, stalled trucks + slow forward crawl
    { arch: 'ph-tricycle', color: 0x2563eb, laneIdx: 5, offsetZ: -15, speedMps: 3.8, isStoppedJam: false, jamWaveOffset: 0.5 },
    { arch: 'ph-jeepney', color: 0x16a34a, laneIdx: 5, offsetZ: -28, speedMps: 0, isStoppedJam: true, jamWaveOffset: 1.3 },
    { arch: 'ph-taxi', color: 0xf8fafc, laneIdx: 5, offsetZ: -37, speedMps: 0, isStoppedJam: true, jamWaveOffset: 2.1 },
    { arch: 'ph-sedan', color: 0x1e293b, laneIdx: 5, offsetZ: -55, speedMps: 4.1, isStoppedJam: false, jamWaveOffset: 2.9 },
    { arch: 'ph-jeepney', color: 0xdc2626, laneIdx: 5, offsetZ: -79, speedMps: 0, isStoppedJam: true, jamWaveOffset: 3.7 },
    { arch: 'ph-uv-van', color: 0xe2e8f0, laneIdx: 5, offsetZ: -102, speedMps: 4.6, isStoppedJam: false, jamWaveOffset: 4.5 },
  ];

  const alleycatVehicles: AlleycatTrafficVehicle[] = alleyTrafficSpecs.map((spec) => {
    const built =
      spec.arch === 'ph-tricycle'
        ? assetBank.buildTricycle(spec.color)
        : spec.arch === 'ph-jeepney' || spec.arch === 'ph-elf-truck' || spec.arch === 'ph-wing-van'
        ? assetBank.buildTruck(spec.arch)
        : assetBank.buildCar(spec.arch, spec.color);
    root.add(built.group);
    const lodEntry = lodManager.register({
      category: 'vehicle',
      root: built.group,
      lod0: built.lod0,
      lod1: built.lod1,
      lod2: built.lod2,
      shadow: built.shadow,
      boundingRadius: Math.max(built.halfLength, built.height) + 1.2,
      centerOffsetY: built.height * 0.5,
      occlusionHeight: built.height,
    });
    const laneX = ALLEYCAT_LANE_CENTERS_X[spec.laneIdx];
    const isOncoming = spec.laneIdx < 3;
    built.group.position.set(laneX, 0.014, spec.offsetZ);
    built.group.rotation.set(0, isOncoming ? Math.PI : 0, 0, 'YXZ');
    return {
      built,
      lodEntry,
      laneIdx: spec.laneIdx,
      x: laneX,
      z: spec.offsetZ,
      speedMps: spec.speedMps,
      targetSpeedMps: spec.speedMps,
      baseTargetSpeedMps: spec.speedMps,
      isStoppedJam: spec.isStoppedJam,
      jamWaveOffset: spec.jamWaveOffset,
      bumpCooldown: 0,
      nearMissed: false,
      wheelAngle: 0,
    };
  });

  // Pre-allocated zero-GC collision solver array
  const highwayBodies: HighwayTrafficBody[] = alleycatVehicles.map((v) => ({
    laneIdx: v.laneIdx,
    x: v.x,
    z: v.z,
    speedMps: v.speedMps,
    targetSpeedMps: v.targetSpeedMps,
    halfLength: v.built.halfLength,
    halfWidth: v.built.halfWidth,
    isStoppedJam: v.isStoppedJam,
  }));

  // Pooled Detailed Skid Smoke Particles
  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  root.add(skidSmoke.mesh);
  disposables.push(skidSmoke);

  const spawnSkidParticle = (x: number, y: number, z: number, kickVx = 0, kickVz = 0) => {
    skidSmoke.spawn(x, y, z, kickVx, kickVz);
  };

  const updateParticles = (dt: number) => {
    skidSmoke.update(dt);
  };

  // Continuous world-anchored Tire Skid Ribbon (single unbroken road-drawn line)
  const skidRibbon = createSkidMarkRibbon(disposables);
  root.add(skidRibbon.mesh);
  const clearSkidMarks = () => skidRibbon.clear();
  const addSkidMarkPoint = (x: number, y: number, z: number) => skidRibbon.addPoint(x, y, z);
  const endSkidMark = () => skidRibbon.endStroke();

  const quadIdent = new THREE.Quaternion();
  let lastSnapZ = Number.NaN;
  let trafficClockSec = 0;

  const syncGrid = (_focusX: number, focusZ: number) => {
    const snapZ = Math.round(focusZ / ALLEYCAT_TILE_SIZE) * ALLEYCAT_TILE_SIZE;
    if (snapZ === lastSnapZ) return;
    lastSnapZ = snapZ;

    baseAsphalt.position.set(0, 0, snapZ);
    spireGroup.position.set(24.5, 14, snapZ - 64);

    let roadIdx = 0;
    let barrierIdx = 0;
    let swIdx = 0;
    let bldgIdx = 0;
    let signAIdx = 0;
    let signBIdx = 0;
    let propIdx = 0;
    let gantryIdx = 0;

    for (let tz = Z_TILE_MIN; tz <= Z_TILE_MAX; tz++) {
      const cz = snapZ + tz * ALLEYCAT_TILE_SIZE;

      // 1. Main 6-lane N-S highway segment
      _instPos.set(0, 0.014, cz);
      _instScale.set(1, 1, 1);
      _instMat.compose(_instPos, quadIdent, _instScale);
      mainRoadMesh.setMatrixAt(roadIdx++, _instMat);

      // 2. Left & right jersey concrete barriers
      _instPos.set(-(ALLEYCAT_MAIN_HALF_W + 0.3), 0, cz);
      _instMat.compose(_instPos, quadIdent, _instScale);
      barrierMesh.setMatrixAt(barrierIdx++, _instMat);
      _instPos.set(ALLEYCAT_MAIN_HALF_W + 0.3, 0, cz);
      _instMat.compose(_instPos, quadIdent, _instScale);
      barrierMesh.setMatrixAt(barrierIdx++, _instMat);

      // 3. Raised sidewalks on left & right flanks
      _instPos.set(-BLOCK_MID, 0, cz);
      _instMat.compose(_instPos, quadIdent, _instScale);
      sidewalkMesh.setMatrixAt(swIdx++, _instMat);
      _instPos.set(BLOCK_MID, 0, cz);
      _instMat.compose(_instPos, quadIdent, _instScale);
      sidewalkMesh.setMatrixAt(swIdx++, _instMat);

      const tileSeed = Math.abs(Math.imul(cz / 64 + 17, 73856093) ^ 19349663);

      // 4. 12 high-rise buildings per highway tile (2 depth rows x 3 Z-columns on each side)
      let subId = 0;
      for (const sx of [-1, 1]) {
        for (const depthIdx of [0, 1]) {
          for (const zSub of [-21, 0, 21]) {
            const h = 11.5 + ((tileSeed + subId * 37) % 26);
            const w = 8.4 + ((tileSeed + subId * 13) % 12) / 10;
            const d = 14.5 + ((tileSeed + subId * 29) % 14) / 10;
            const px = sx * (ALLEYCAT_BLOCK_MIN + 4.8 + depthIdx * 9.8);
            const pz = cz + zSub;

            _instPos.set(px, 0.14, pz);
            _instScale.set(w, h, d);
            _instMat.compose(_instPos, quadIdent, _instScale);
            bldgMesh.setMatrixAt(bldgIdx, _instMat);

            const tint = 0.74 + ((tileSeed + subId * 19) % 26) / 100;
            _instColor.setRGB(tint, tint * 0.98, tint * 1.03);
            bldgMesh.setColorAt(bldgIdx, _instColor);
            bldgIdx++;
            subId++;
          }
        }
      }

      // 5. Neon Signs overhanging sidewalks
      const signCoords: Array<[number, number, number]> = [
        [ALLEYCAT_BLOCK_MIN + 0.15, -18, 4.2],
        [-ALLEYCAT_BLOCK_MIN - 0.15, -4, 4.8],
        [ALLEYCAT_BLOCK_MIN + 0.15, 12, 3.8],
        [-ALLEYCAT_BLOCK_MIN - 0.15, 22, 4.5],
      ];
      for (let si = 0; si < signCoords.length; si++) {
        const [ox, oz, yOff] = signCoords[si];
        _instPos.set(ox, yOff, cz + oz);
        _instScale.set(1, 1, 1);
        _instMat.compose(_instPos, quadIdent, _instScale);
        if (si % 2 === 0) signMeshA.setMatrixAt(signAIdx++, _instMat);
        else signMeshB.setMatrixAt(signBIdx++, _instMat);
      }

      // 6. Highway Street Lamps & Utility Poles along both shoulders
      const propCoords: Array<[number, number, number]> = [
        [-ALLEYCAT_BLOCK_MIN + 0.4, -22, 1],
        [ALLEYCAT_BLOCK_MIN - 0.4, -22, -1],
        [-ALLEYCAT_BLOCK_MIN + 0.4, 10, 1],
        [ALLEYCAT_BLOCK_MIN - 0.4, 10, -1],
      ];
      for (const [ox, oz, sideSign] of propCoords) {
        _instPos.set(ox, 0.14, cz + oz);
        _instScale.set(1, 1, 1);
        _instMat.compose(_instPos, quadIdent, _instScale);
        poleMesh.setMatrixAt(propIdx, _instMat);

        _instPos.set(ox + sideSign * 0.55, 6.9, cz + oz);
        _instMat.compose(_instPos, quadIdent, _instScale);
        lampMesh.setMatrixAt(propIdx, _instMat);

        _instPos.set(ox + sideSign * 0.4, 2.45, cz + oz + 2.4);
        _instMat.compose(_instPos, quadIdent, _instScale);
        lanternMesh.setMatrixAt(propIdx, _instMat);

        _instPos.set(ox - sideSign * 0.25, 0.14, cz + oz - 2.2);
        _instMat.compose(_instPos, quadIdent, _instScale);
        vendMesh.setMatrixAt(propIdx, _instMat);
        propIdx++;
      }

      // 7. Overhead Highway Gantry every 2 tiles
      if ((Math.round(cz / ALLEYCAT_TILE_SIZE) & 1) === 0 && gantryIdx < gantryCount) {
        _instPos.set(0, 6.1, cz);
        _instScale.set(1, 1, 1);
        _instMat.compose(_instPos, quadIdent, _instScale);
        gantryBeamMesh.setMatrixAt(gantryIdx, _instMat);

        _instPos.set(-(ALLEYCAT_MAIN_HALF_W + 0.7), 0, cz);
        _instMat.compose(_instPos, quadIdent, _instScale);
        gantryPillarMesh.setMatrixAt(gantryIdx * 2, _instMat);
        _instPos.set(ALLEYCAT_MAIN_HALF_W + 0.7, 0, cz);
        _instMat.compose(_instPos, quadIdent, _instScale);
        gantryPillarMesh.setMatrixAt(gantryIdx * 2 + 1, _instMat);

        _instPos.set(-4.8, 6.2, cz);
        _instMat.compose(_instPos, quadIdent, _instScale);
        gantryBoardMesh.setMatrixAt(gantryIdx * 2, _instMat);
        _instPos.set(4.8, 6.2, cz);
        _instMat.compose(_instPos, quadIdent, _instScale);
        gantryBoardMesh.setMatrixAt(gantryIdx * 2 + 1, _instMat);
        gantryIdx++;
      }
    }

    mainRoadMesh.instanceMatrix.needsUpdate = true;
    barrierMesh.instanceMatrix.needsUpdate = true;
    sidewalkMesh.instanceMatrix.needsUpdate = true;
    bldgMesh.instanceMatrix.needsUpdate = true;
    if (bldgMesh.instanceColor) bldgMesh.instanceColor.needsUpdate = true;
    signMeshA.instanceMatrix.needsUpdate = true;
    signMeshB.instanceMatrix.needsUpdate = true;
    poleMesh.instanceMatrix.needsUpdate = true;
    lampMesh.instanceMatrix.needsUpdate = true;
    lanternMesh.instanceMatrix.needsUpdate = true;
    vendMesh.instanceMatrix.needsUpdate = true;
    gantryBeamMesh.instanceMatrix.needsUpdate = true;
    gantryPillarMesh.instanceMatrix.needsUpdate = true;
    gantryBoardMesh.instanceMatrix.needsUpdate = true;
  };

  const resetWorld = (startZ: number, startX = 0) => {
    lastSnapZ = Number.NaN;
    trafficClockSec = 0;
    syncGrid(startX, startZ);
    for (let i = 0; i < alleycatVehicles.length; i++) {
      const v = alleycatVehicles[i];
      const spec = alleyTrafficSpecs[i];
      v.x = ALLEYCAT_LANE_CENTERS_X[spec.laneIdx];
      v.z = startZ + spec.offsetZ;
      v.speedMps = spec.speedMps;
      v.targetSpeedMps = spec.speedMps;
      v.baseTargetSpeedMps = spec.speedMps;
      v.isStoppedJam = spec.isStoppedJam;
      v.bumpCooldown = 0;
      v.nearMissed = false;
      v.built.group.position.set(v.x, 0.014, v.z);
    }
    skidSmoke.clear();
    clearSkidMarks();
  };

  let trafficEnabled = true;

  const setTrafficEnabled = (enabled: boolean) => {
    trafficEnabled = enabled;
    for (let i = 0; i < alleycatVehicles.length; i++) {
      const v = alleycatVehicles[i];
      lodManager.setEntryHidden(v.lodEntry, !enabled);
      v.built.group.visible = enabled;
    }
  };

  const updateAroundPlayer = (
    _playerZ: number,
    dt: number,
    isPlaying: boolean,
    focusX = 0,
    focusZ = _playerZ
  ) => {
    syncGrid(focusX, focusZ);
    if (!trafficEnabled) return;
    const minZ = focusZ - 140;
    const maxZ = focusZ + 44;

    if (isPlaying) {
      trafficClockSec += dt;
      // Sync target speeds into zero-GC collision bodies
      for (let i = 0; i < alleycatVehicles.length; i++) {
        const v = alleycatVehicles[i];
        const b = highwayBodies[i];
        if (v.bumpCooldown > 0) v.bumpCooldown = Math.max(0, v.bumpCooldown - dt);

        // Realistic stop-and-go Manila highway waves while some jam clusters remain stopped
        let jamStop = v.isStoppedJam;
        if (v.isStoppedJam) {
          const wave = Math.sin(trafficClockSec * 0.35 + v.jamWaveOffset);
          jamStop = wave < 0.72; // Mostly stopped in gridlock, brief crawl release
          v.targetSpeedMps = jamStop ? 0 : v.laneIdx < 3 ? -1.9 : 1.9;
        } else {
          v.targetSpeedMps = v.baseTargetSpeedMps;
        }
        b.laneIdx = v.laneIdx;
        b.x = v.x;
        b.z = v.z;
        b.halfLength = v.built.halfLength;
        b.halfWidth = v.built.halfWidth;
        b.speedMps = v.speedMps;
        b.targetSpeedMps = v.targetSpeedMps;
        b.isStoppedJam = jamStop;
      }

      // Enforce car-to-car collision & bumper-to-bumper queueing across all 6 lanes
      stepHighwayTrafficCollisions(highwayBodies, dt, 0.9);

      for (let i = 0; i < alleycatVehicles.length; i++) {
        const v = alleycatVehicles[i];
        const b = highwayBodies[i];
        v.z = b.z;
        v.speedMps = b.speedMps;
        v.wheelAngle += (Math.abs(v.speedMps) * dt) / 0.34;
        if (!v.lodEntry || v.lodEntry.currentTier === 0) {
          for (const w of v.built.wheels) {
            w.rotation.x = -v.wheelAngle;
          }
        }
      }
    }

    // Safely recycle vehicles out of range behind the farthest tail of their same lane (zero overlap!)
    if (isPlaying) {
      for (let i = 0; i < alleycatVehicles.length; i++) {
        const v = alleycatVehicles[i];
        if (v.z > maxZ) {
          let laneMinZ = minZ + 8;
          for (let j = 0; j < alleycatVehicles.length; j++) {
            if (j !== i && alleycatVehicles[j].laneIdx === v.laneIdx) {
              const candZ = alleycatVehicles[j].z - (alleycatVehicles[j].built.halfLength + v.built.halfLength + 4.8);
              if (candZ < laneMinZ) laneMinZ = candZ;
            }
          }
          v.z = Math.min(focusZ - 125, laneMinZ);
          v.nearMissed = false;
        } else if (v.z < minZ) {
          let laneMaxZ = maxZ - 6;
          for (let j = 0; j < alleycatVehicles.length; j++) {
            if (j !== i && alleycatVehicles[j].laneIdx === v.laneIdx) {
              const candZ = alleycatVehicles[j].z + (alleycatVehicles[j].built.halfLength + v.built.halfLength + 4.8);
              if (candZ > laneMaxZ) laneMaxZ = candZ;
            }
          }
          v.z = Math.max(focusZ + 32, laneMaxZ);
          v.nearMissed = false;
        }
        v.x = ALLEYCAT_LANE_CENTERS_X[v.laneIdx];
        v.built.group.position.set(v.x, 0.014, v.z);
      }
    }
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    const nightBoost = env.nightLights ? 1 : 0;
    mainRoadMat.roughness = 0.74 - env.wetRoad01 * 0.5;
    mainRoadMat.metalness = 0.08 + env.wetRoad01 * 0.28;
    bldgMat.emissiveIntensity = nightBoost ? 0.68 : 0.14;
    signMat1.emissiveIntensity = nightBoost ? 1.65 : 0.35;
    signMat2.emissiveIntensity = nightBoost ? 1.65 : 0.35;
    vendMat.emissiveIntensity = nightBoost ? 0.82 : 0.18;
    lampMat.color.setHex(nightBoost ? 0xfef08a : 0x64748b);
    lanternMat.color.setHex(nightBoost ? 0xfbbf24 : 0x78716c);
  };

  const syncCameraOcclusion = (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl = false
  ) => {
    lodManager.update(camera, frameDtSec, isSoftwareGl);
    const scale = lodManager.getAdaptiveScale();
    const highDensity = quality !== 'low' && scale >= 0.78;
    lanternMesh.visible = highDensity;
    vendMesh.visible = scale >= 0.72;
    bldgMesh.castShadow = quality === 'high' && scale >= 0.88;
    spireGroup.visible =
      Math.hypot(spireGroup.position.x - camera.position.x, spireGroup.position.z - camera.position.z) < 340 * scale;
  };

  const captureReplaySnapshot = (): WorldReplaySnapshot => ({
    alleycatVehicles: alleycatVehicles.map((v) => ({
      laneIdx: v.laneIdx,
      x: v.x,
      z: v.z,
      speedMps: v.speedMps,
      wheelAngle: v.wheelAngle,
    })),
  });

  const applyReplaySnapshot = (snap: WorldReplaySnapshot) => {
    const items = snap.alleycatVehicles;
    if (!items) return;
    for (let i = 0; i < Math.min(alleycatVehicles.length, items.length); i++) {
      const v = alleycatVehicles[i];
      const s = items[i];
      v.laneIdx = s.laneIdx;
      v.x = s.x;
      v.z = s.z;
      v.speedMps = s.speedMps;
      v.wheelAngle = s.wheelAngle;
      v.built.group.position.set(v.x, 0.014, v.z);
      for (const w of v.built.wheels) {
        w.rotation.x = -v.wheelAngle;
      }
    }
  };

  resetWorld(0, 0);
  applySmoothShading(root);

  return {
    mapId: 'alleycat',
    root,
    chunks: [],
    cars: [],
    alleycatVehicles,
    getLodStats: () => lodManager.getStats(),
    setRenderOptions: (opts) => {
      lodManager.setRenderOptions(opts);
      if (opts.particlesQuality) skidSmoke.setQuality(opts.particlesQuality);
    },
    syncCameraOcclusion,
    setEnvironment,
    setTrafficEnabled,
    captureReplaySnapshot,
    applyReplaySnapshot,
    updateAroundPlayer,
    resetWorld,
    spawnSkidParticle,
    addSkidMarkPoint,
    endSkidMark,
    updateParticles,
    dispose: () => {
      lodManager.clear();
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildWorld(
  mapId: MapId,
  textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high',
  renderOptions?: Partial<Lcg3RenderOptions> & { isSoftwareGl?: boolean }
): MountainWorld {
  if (mapId === 'swiss-alps') {
    return buildSwissAlpsWorld(textures, quality, renderOptions);
  }
  if (mapId === 'alleycat') {
    return buildAlleycatWorld(textures, quality, renderOptions);
  }
  if (mapId === 'philippines' || mapId === 'philippines-race') {
    return buildPhilippinesWorld(
      textures,
      quality,
      mapId === 'philippines-race',
      renderOptions
    );
  }
  if (mapId === 'drag-sprint') {
    const seasideDrag = createSeasideDragWorld(textures, quality);
    return {
      mapId: 'drag-sprint',
      root: seasideDrag.root,
      chunks: [],
      cars: [],
      seasideDrag,
      setEnvironment: seasideDrag.setEnvironment,
      updateAroundPlayer: () => {},
      resetWorld: () => {},
      spawnSkidParticle: () => {},
      updateParticles: () => {},
      dispose: seasideDrag.dispose,
    };
  }
  if (mapId === 'lcg3') {
    return buildLcg3World(textures, quality, renderOptions);
  }
  if (mapId === 'city') {
    return buildCityWorld(quality, renderOptions);
  }

  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const lodManager = new LODManager(quality, undefined, renderOptions);
  const dims = getRoadDims(mapId);

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roadColorMap,
    bumpMap: textures.roadBumpMap,
    bumpScale: 0.025,
    roughness: 0.84,
    metalness: 0.04,
  });
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.4,
    metalness: 0.78,
    side: THREE.DoubleSide,
  });
  disposables.push(roadMat, terrainMat, railMat);

  const chunks: RoadChunk[] = [];
  for (let i = 0; i < CHUNK_COUNT; i++) {
    const roadGeo = buildRoadChunkGeometry();
    const terrainGeo = buildTerrainChunkGeometry();
    const railLGeo = buildRailGeometry();
    const railRGeo = buildRailGeometry();
    disposables.push(roadGeo, terrainGeo, railLGeo, railRGeo);

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;

    const railLMesh = new THREE.Mesh(railLGeo, railMat);
    railLMesh.castShadow = true;
    const railRMesh = new THREE.Mesh(railRGeo, railMat);
    railRMesh.castShadow = true;

    root.add(terrainMesh, roadMesh, railLMesh, railRMesh);
    chunks.push({
      startZ: 0,
      midZ: 0,
      midX: 0,
      midY: 0,
      roadGeo,
      roadMesh,
      terrainGeo,
      terrainMesh,
      railLGeo,
      railLMesh,
      railRGeo,
      railRMesh,
    });
  }

  // Instanced Pine Trees along mountain slopes
  const treeCount = quality === 'low' ? 75 : quality === 'balanced' ? 120 : 165;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.4, 6);
  trunkGeo.translate(0, 1.2, 0);
  const canopyGeo = new THREE.ConeGeometry(1.75, 5.6, 7);
  canopyGeo.translate(0, 4.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
  });
  disposables.push(trunkGeo, canopyGeo, trunkMat, canopyMat);

  const treeTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const treeCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  treeTrunks.frustumCulled = false;
  treeCanopies.frustumCulled = false;
  treeCanopies.castShadow = quality === 'high';
  root.add(treeTrunks, treeCanopies);

  const totalSpan = CHUNK_COUNT * CHUNK_LENGTH;
  const treeSlots = Array.from({ length: treeCount }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const dist = dims.roadHalfWidth + 4.5 + ((i * 37) % 34);
    const scale = 0.78 + ((i * 19) % 45) / 100;
    const baseZ = -((i / treeCount) * totalSpan);
    return { side, dist, scale, z: baseZ };
  });

  // Distant Alpine Mountain Ridge Ring
  const ridgeGroup = new THREE.Group();
  const peakGeo = new THREE.ConeGeometry(75, 130, 6);
  const peakMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.9,
  });
  const snowCapGeo = new THREE.ConeGeometry(34, 52, 6);
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.7,
  });
  disposables.push(peakGeo, peakMat, snowCapGeo, snowMat);

  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const radius = 240 + (i % 3) * 45;
    const peak = new THREE.Mesh(peakGeo, peakMat);
    const scaleY = 0.75 + (i % 4) * 0.28;
    peak.scale.set(1.1 + (i % 3) * 0.2, scaleY, 1.1);
    peak.position.set(Math.cos(angle) * radius, 12, Math.sin(angle) * radius);
    peak.rotation.y = i * 0.7;

    const snow = new THREE.Mesh(snowCapGeo, snowMat);
    snow.position.y = 42;
    peak.add(snow);
    ridgeGroup.add(peak);
  }
  root.add(ridgeGroup);

  const syncSceneryAround = (playerZ: number) => {
    ridgeGroup.position.set(getRoadCenterX(playerZ), getRoadElevationY(playerZ) - 18, playerZ - 30);
    for (let i = 0; i < treeCount; i++) {
      const slot = treeSlots[i];
      while (slot.z > playerZ + 36) slot.z -= totalSpan;
      while (slot.z < playerZ - totalSpan + 36) slot.z += totalSpan;
      const wx = getRoadCenterX(slot.z) + slot.side * slot.dist;
      const wy = getMountainTerrainY(wx, slot.z) - 0.25;
      _instPos.set(wx, wy, slot.z);
      _instQuat.setFromAxisAngle(_upAxis, (i * 1.7) % (Math.PI * 2));
      _instScale.setScalar(slot.scale);
      _instMat.compose(_instPos, _instQuat, _instScale);
      treeTrunks.setMatrixAt(i, _instMat);
      treeCanopies.setMatrixAt(i, _instMat);

      const g = 0.24 + ((i * 13) % 18) / 100;
      _instColor.setRGB(g * 0.45, g * 1.05, g * 0.52);
      treeCanopies.setColorAt(i, _instColor);
    }
    treeTrunks.instanceMatrix.needsUpdate = true;
    treeCanopies.instanceMatrix.needsUpdate = true;
    if (treeCanopies.instanceColor) treeCanopies.instanceColor.needsUpdate = true;
  };

  const resetScenery = (startZ: number) => {
    for (let i = 0; i < treeCount; i++) {
      treeSlots[i].z = startZ + 24 - (i / treeCount) * totalSpan;
    }
    syncSceneryAround(startZ);
  };

  // Traffic Car Pool (Alpine Pass) — MediaFire GLB non-bus vehicles with car-only 3-tier LOD
  void loadTrafficCarGlbTemplates();
  const carCount = 14;
  const archetypes: CarArchetype[] = ['coupe', 'sedan', 'suv', 'van'];
  const carColors = [0xdc2626, 0xf5f5f4, 0x2563eb, 0x475569, 0xd97706, 0x0f766e, 0x18181b];
  const cars: TrafficCar[] = [];

  for (let i = 0; i < carCount; i++) {
    const arch = archetypes[i % archetypes.length];
    const color = carColors[i % carColors.length];
    const isDownhill = i % 2 === 0;
    const carRecord: TrafficCar = {
      group: new THREE.Group(),
      wheels: [],
      archetype: arch,
      z: -105 - i * 26,
      laneOffsetX: isDownhill ? dims.downhillLaneCenter : dims.oncomingLaneCenter,
      speedMps: isDownhill ? 13 + (i % 4) * 1.3 : -(11 + (i % 3) * 1.8),
      halfWidth: 0.9,
      halfLength: 2.15,
      nearMissed: false,
      wheelAngle: 0,
    };
    const built = createTrafficCarMesh(arch, color, textures, disposables, i, (updated) => {
      carRecord.halfWidth = updated.halfWidth;
      carRecord.halfLength = updated.halfLength;
    });
    carRecord.group = built.group;
    carRecord.wheels = built.wheels;
    carRecord.halfWidth = built.halfWidth;
    carRecord.halfLength = built.halfLength;
    root.add(built.group);
    const lodEntry = lodManager.register({
      category: 'vehicle',
      root: built.group,
      lod0: built.lod0,
      lod1: built.lod1,
      lod2: built.lod2,
      shadow: built.shadow,
      boundingRadius: Math.max(built.halfLength, built.height) + 1.2,
      centerOffsetY: built.height * 0.5,
      occlusionHeight: built.height,
    });
    carRecord.lodEntry = lodEntry;
    cars.push(carRecord);
  }

  // Pooled Detailed Skid Smoke Particles
  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  root.add(skidSmoke.mesh);
  disposables.push(skidSmoke);

  const spawnSkidParticle = (x: number, y: number, z: number, kickVx = 0, kickVz = 0) => {
    skidSmoke.spawn(x, y, z, kickVx, kickVz);
  };

  const updateParticles = (dt: number) => {
    skidSmoke.update(dt);
  };

  // Continuous world-anchored Tire Skid Ribbon for Alpine Pass
  const skidRibbon = createSkidMarkRibbon(disposables);
  root.add(skidRibbon.mesh);
  const clearSkidMarks = () => skidRibbon.clear();
  const addSkidMarkPoint = (x: number, y: number, z: number) => skidRibbon.addPoint(x, y, z);
  const endSkidMark = () => skidRibbon.endStroke();

  const positionCarMesh = (car: TrafficCar) => {
    const roadX = getRoadCenterX(car.z);
    const roadY = getRoadElevationY(car.z);
    const yaw = getRoadYawAngle(car.z);
    const pitch = getRoadPitchAngle(car.z);
    const isOncoming = car.speedMps < 0;

    car.group.position.set(roadX + car.laneOffsetX, roadY, car.z);
    car.group.rotation.set(
      isOncoming ? -pitch : pitch,
      yaw + (isOncoming ? Math.PI : 0),
      0,
      'YXZ'
    );
  };

  const laneJitter = 0.55;
  const resetWorld = (startZ: number) => {
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunkStartZ = startZ + CHUNK_LENGTH - i * CHUNK_LENGTH;
      updateChunkVertices(chunks[i], chunkStartZ, mapId);
    }

    resetScenery(startZ);

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const isDownhill = i % 2 === 0;
      car.laneOffsetX = isDownhill
        ? dims.downhillLaneCenter + (Math.random() - 0.5) * laneJitter
        : dims.oncomingLaneCenter + (Math.random() - 0.5) * laneJitter;
      car.z = startZ - 88 - i * 25;
      car.nearMissed = false;
      positionCarMesh(car);
    }

    skidSmoke.clear();
    clearSkidMarks();
  };

  let trafficEnabled = true;
  const chunkStartZs = new Array<number>(CHUNK_COUNT).fill(0);

  const setTrafficEnabled = (enabled: boolean) => {
    trafficEnabled = enabled;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      lodManager.setEntryHidden(car.lodEntry, !enabled);
      car.group.visible = enabled;
    }
  };

  const updateAroundPlayer = (
    playerZ: number,
    dt: number,
    isPlaying: boolean,
    _focusX = 0,
    focusZ = playerZ
  ) => {
    for (let i = 0; i < CHUNK_COUNT; i++) {
      chunkStartZs[i] = chunks[i].startZ;
    }
    const { anchorZ, updates } = computeRoadChunkWindowUpdates({
      chunkStartZs,
      chunkLength: CHUNK_LENGTH,
      playerZ,
      focusZ,
    });
    for (let i = 0; i < updates.length; i++) {
      const u = updates[i];
      updateChunkVertices(chunks[u.index], u.startZ, mapId);
    }

    syncSceneryAround(anchorZ);
    if (!trafficEnabled) return;

    const recycleBehindZ = playerZ + 35;
    const recycleAheadZ = playerZ - 295;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (isPlaying) {
        car.z -= car.speedMps * dt;
        car.wheelAngle += (Math.abs(car.speedMps) * dt) / 0.34;
        if (!car.lodEntry || car.lodEntry.currentTier === 0) {
          for (const w of car.wheels) {
            w.rotation.x = -car.wheelAngle;
          }
        }
        if (car.z > recycleBehindZ || car.z < recycleAheadZ - 40) {
          const isDownhill = car.speedMps > 0;
          car.z = playerZ - (245 + Math.random() * 55);
          car.laneOffsetX = isDownhill
            ? dims.downhillLaneCenter + (Math.random() - 0.5) * laneJitter
            : dims.oncomingLaneCenter + (Math.random() - 0.5) * laneJitter;
          car.nearMissed = false;
        }
      }

      positionCarMesh(car);
    }
  };

  const syncCameraOcclusion = (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl = false
  ) => {
    lodManager.update(camera, frameDtSec, isSoftwareGl);
    const scale = lodManager.getAdaptiveScale();
    const chunkThresholds = lodManager.getThresholds('chunk');
    const maxChunkDist = chunkThresholds.cullMeters * scale;
    const railDetailDist = chunkThresholds.lod1Meters * scale;
    const camZ = camera.position.z;

    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const dist = Math.abs(c.midZ - camZ);
      const vis =
        dist < maxChunkDist &&
        (dist < 46 || lodManager.evaluateFrustumSphere(c.midX, c.midY + 1.5, c.midZ, 54));
      c.roadMesh.visible = vis;
      c.terrainMesh.visible = vis;
      const showRails = vis && dist < railDetailDist;
      c.railLMesh.visible = showRails;
      c.railRMesh.visible = showRails;
    }
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    roadMat.roughness = 0.84 - env.wetRoad01 * 0.56;
    roadMat.metalness = 0.04 + env.wetRoad01 * 0.28;
  };

  const captureReplaySnapshot = (): WorldReplaySnapshot => ({
    cars: cars.map((c) => ({
      z: c.z,
      laneOffsetX: c.laneOffsetX,
      speedMps: c.speedMps,
      wheelAngle: c.wheelAngle,
    })),
  });

  const applyReplaySnapshot = (snap: WorldReplaySnapshot) => {
    const items = snap.cars;
    if (!items) return;
    for (let i = 0; i < Math.min(cars.length, items.length); i++) {
      const car = cars[i];
      const s = items[i];
      car.z = s.z;
      car.laneOffsetX = s.laneOffsetX;
      car.speedMps = s.speedMps;
      car.wheelAngle = s.wheelAngle;
      positionCarMesh(car);
      for (const w of car.wheels) {
        w.rotation.x = -car.wheelAngle;
      }
    }
  };

  resetWorld(0);
  applySmoothShading(root);

  return {
    mapId,
    root,
    chunks,
    cars,
    getLodStats: () => lodManager.getStats(),
    setRenderOptions: (opts) => {
      lodManager.setRenderOptions(opts);
      if (opts.particlesQuality) skidSmoke.setQuality(opts.particlesQuality);
    },
    syncCameraOcclusion,
    setEnvironment,
    setTrafficEnabled,
    captureReplaySnapshot,
    applyReplaySnapshot,
    updateAroundPlayer,
    resetWorld,
    spawnSkidParticle,
    addSkidMarkPoint,
    endSkidMark,
    updateParticles,
    dispose: () => {
      lodManager.clear();
      for (const d of disposables) d.dispose();
    },
  };
}

function buildLcg3World(
  _textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high',
  renderOptions?: Partial<Lcg3RenderOptions>
): MountainWorld {
  const lcg3 = createLcg3WorldInstance(quality, renderOptions);
  const skidDisposables: Array<{ dispose: () => void }> = [];
  const skidRibbon = createSkidMarkRibbon(skidDisposables);
  lcg3.root.add(skidRibbon.mesh);

  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  lcg3.root.add(skidSmoke.mesh);

  return {
    mapId: 'lcg3',
    root: lcg3.root,
    chunks: [],
    cars: [],
    getLodStats: lcg3.getLodStats,
    getGroundHeightAt: lcg3.getGroundHeightAt,
    getCollisionIndex: lcg3.getCollisionIndex,
    getLoadProgress: lcg3.getLoadProgress,
    hasPendingStreamingReveals: lcg3.hasPendingStreamingReveals,
    waitUntilReady: lcg3.waitUntilReady,
    setRenderOptions: (opts) => {
      lcg3.setRenderOptions(opts);
      if (opts.particlesQuality) skidSmoke.setQuality(opts.particlesQuality);
    },
    syncCameraOcclusion: lcg3.syncCameraOcclusion,
    setEnvironment: lcg3.setEnvironment,
    updateAroundPlayer: lcg3.updateAroundPlayer,
    resetWorld: (startZ: number, startX = 0) => {
      skidSmoke.clear();
      skidRibbon.clear();
      lcg3.resetWorld(startZ, startX);
    },
    spawnSkidParticle: (x, y, z, kickVx = 0, kickVz = 0) =>
      skidSmoke.spawn(x, y, z, kickVx, kickVz),
    addSkidMarkPoint: (x: number, y: number, z: number) => skidRibbon.addPoint(x, y, z),
    endSkidMark: () => skidRibbon.endStroke(),
    updateParticles: (dt: number) => skidSmoke.update(dt),
    dispose: () => {
      for (const d of skidDisposables) d.dispose();
      skidSmoke.dispose();
      lcg3.dispose();
    },
  };
}

function buildCityWorld(
  quality: 'low' | 'balanced' | 'high',
  renderOptions?: Partial<Lcg3RenderOptions> & { isSoftwareGl?: boolean }
): MountainWorld {
  const city = createCityWorldInstance(quality, renderOptions);
  const skidDisposables: Array<{ dispose: () => void }> = [];
  const skidRibbon = createSkidMarkRibbon(skidDisposables);
  city.root.add(skidRibbon.mesh);

  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  city.root.add(skidSmoke.mesh);

  return {
    mapId: 'city',
    root: city.root,
    chunks: [],
    cars: [],
    getLodStats: city.getLodStats,
    getGroundHeightAt: city.getGroundHeightAt,
    getCollisionIndex: city.getCollisionIndex,
    getLoadProgress: city.getLoadProgress,
    hasPendingStreamingReveals: city.hasPendingStreamingReveals,
    waitUntilReady: city.waitUntilReady,
    setRenderOptions: (opts) => {
      city.setRenderOptions(opts);
      if (opts.particlesQuality) skidSmoke.setQuality(opts.particlesQuality);
    },
    syncCameraOcclusion: city.syncCameraOcclusion,
    setEnvironment: city.setEnvironment,
    updateAroundPlayer: city.updateAroundPlayer,
    resetWorld: (startZ: number, startX = 0) => {
      skidSmoke.clear();
      skidRibbon.clear();
      city.resetWorld(startZ, startX);
    },
    spawnSkidParticle: (x, y, z, kickVx = 0, kickVz = 0) =>
      skidSmoke.spawn(x, y, z, kickVx, kickVz),
    addSkidMarkPoint: (x: number, y: number, z: number) => skidRibbon.addPoint(x, y, z),
    endSkidMark: () => skidRibbon.endStroke(),
    updateParticles: (dt: number) => skidSmoke.update(dt),
    dispose: () => {
      for (const d of skidDisposables) d.dispose();
      skidSmoke.dispose();
      city.dispose();
    },
  };
}

export function createStandbyWorld(mapId: MapId): MountainWorld {
  const root = new THREE.Group();
  root.visible = false;
  return {
    mapId,
    root,
    chunks: [],
    cars: [],
    updateAroundPlayer: () => {},
    resetWorld: () => {},
    spawnSkidParticle: () => {},
    updateParticles: () => {},
    dispose: () => {},
  };
}

export function buildMountainWorld(
  textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high',
  renderOptions?: Partial<Lcg3RenderOptions> & { isSoftwareGl?: boolean }
): MountainWorld {
  return buildWorld('mountain', textures, quality, renderOptions);
}
